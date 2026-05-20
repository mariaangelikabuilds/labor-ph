# labor.ph

Ask the Philippine Labor Code. Get cited answers in under a second.

[live demo](https://labor.ph) · [eval set](./evals/v1.jsonl) · [decisions](./DECISIONS.md)

## What it does

Retrieval-augmented Q&A over the actual Labor Code, RA series, and DOLE department orders pulled from the Official Gazette. Every claim cites the exact section. Refuses to answer when the corpus does not cover the question, instead of hallucinating.

## How to run

Bring your own keys. Local-first. One command.

```
git clone https://github.com/[handle]/labor-ph
cd labor-ph
cp .env.example .env  # add ANTHROPIC_API_KEY and OPENAI_API_KEY
docker compose up
```

Open http://localhost:3000.

Optional: pull a fresh corpus snapshot with `npm run ingest`.

## What I learned

[fill after build — the actual interesting engineering decisions]

- Why hybrid retrieval over pure vector
- Why Cohere rerank instead of LLM-as-judge re-rank
- Why the refusal threshold lives at 0.4 and not 0.35
- The Tagalog code-switched query regression caught in CI on [date]
- The chunk-size sweep results

## The numbers

| Metric | Value |
|--------|-------|
| P95 first-token latency | TBD |
| Faithfulness on 100-query set | TBD |
| Answer relevance | TBD |
| Cost per query | TBD |
| Semantic cache hit rate | TBD |

Fill from the W2 nightly eval run, not the prototype.

## Corpus

| Source | Volume | Last refresh |
|--------|--------|--------------|
| Labor Code (PD 442 as amended) | TBD chunks | TBD |
| DOLE Department Orders | TBD chunks | TBD |
| Relevant RAs (10361, 11210, 11058, etc.) | TBD chunks | TBD |

Refresh cadence: incremental, checksum-gated, nightly via GitHub Actions.

## License

[pick after review — MIT or Apache 2.0 most likely]

## Stack

Next.js 15, TypeScript, Postgres + pgvector on Neon, Claude Sonnet 4.6 + Haiku 4.5, OpenAI text-embedding-3-large, Cohere rerank-3, Promptfoo for evals, Vercel for deploy, Tailwind v4.
