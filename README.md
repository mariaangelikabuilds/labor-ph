# labor-ph

Retrieval over the Philippine Labor Code that cites the section it answered from, and
refuses when the corpus does not cover the question.

The refusal is the interesting half. A retrieval system that always answers is not
grounded, it is confident, and on legal text a confident wrong answer is the worst
possible output.

## State, stated plainly

Built May 2026 and stopped there. It is not a product and there is no live demo.
Read it as a worked example of hybrid retrieval with a calibrated refusal threshold.

What runs today, verified 17 August 2026:

- The index is live on Neon Postgres: **1,199 chunks across 6 documents**, embeddings
  at 3,072 dimensions, HNSW over `halfvec` plus a generated `tsvector` on the same row.
- `npm run db:verify` passes and exercises both halves of the retrieval.
- `npm run test:chunk-quality` and `npm run test:normalize-title` pass.

What does not run today: the end-to-end `ask` path. Answering embeds the question with
`text-embedding-3-large`, and that OpenAI account is out of credit. The stored vectors
are from the same model, so swapping to another provider is not a fix, it would put the
query in a different space from the index. Add credit and `npm run ask` works.

## Corpus

| Document | Chunks |
|---|---|
| Presidential Decree No. 442, s. 1974 (the Labor Code) | 1,080 |
| Republic Act No. 11210 (expanded maternity leave) | 51 |
| R.A. 8972 (solo parents) | 37 |
| Republic Act No. 10361 (domestic workers) | 14 |
| R.A. 7641 (retirement pay) | 13 |
| Presidential Decree No. 851, s. 1975 (13th month pay) | 4 |

Pulled from the Official Gazette. 6 documents, 1,199 chunks, 346 distinct citation
labels.

## Retrieval

Hybrid, because neither half is enough on legal text. Dense vector search finds
paraphrase, and lexical search finds the citation someone typed verbatim. Both run
against the same row and are combined with reciprocal rank fusion.

- Dense: `text-embedding-3-large` into `halfvec(3072)`, HNSW with `halfvec_cosine_ops`.
- Lexical: `content_tsv`, a generated `tsvector` column, so the two are never out of
  sync with each other.
- `halfvec` rather than `vector` because 3,072 dimensions at full precision exceeds
  pgvector's HNSW index limit. Half precision fits and the recall cost is not visible
  at this corpus size.

## The refusal threshold

Set by measurement, not by taste. `npm run calibrate-threshold` runs a labelled probe
set through the retriever at a sweep of thresholds and reports where refusals and
answers separate.

Committed run, 20 May 2026, 20 probes:

| | |
|---|---|
| threshold chosen | 0.58, up from a hand-picked 0.4 |
| correct refusals | 4 |
| false refusals | 0 |
| correct answers | 16 |
| missed refusals | 0 |
| precision / recall | 1.00 / 1.00 |

Full sweep in `evals/calibration-results.json`, written up in
`evals/calibration-report.md`.

A perfect score on 20 probes means the probe set is small, not that the threshold is
proven. It is a starting point with its working shown, which is the honest claim.

## Also here

- `evals/promptfooconfig.yaml`, the promptfoo suite.
- `src/cli/probe-tagalog-bias.ts` and `evals/reports/tagalog-bias-baseline.md`: whether
  the retriever degrades on Taglish questions, which is how people actually ask.
- `DECISIONS.md` and `CASE_STUDY.md`, written during the build rather than after.

## Running it

Needs Postgres with pgvector 0.7 or later, an OpenAI key for embeddings, and an
Anthropic key for synthesis.

```
npm install
cp .env.example .env.local     # fill in DATABASE_URL, OPENAI_API_KEY, ANTHROPIC_API_KEY
npm run db:migrate
npm run ingest                 # embeds the corpus, costs OpenAI credit
npm run db:verify              # checks both halves of the index
npm run ask "how many days of maternity leave is a covered worker entitled to?"
npm run calibrate-threshold
```

## Stack

TypeScript, Next.js, Postgres with pgvector on Neon, OpenAI embeddings, Anthropic for
synthesis, promptfoo for evals.

## License

MIT.
