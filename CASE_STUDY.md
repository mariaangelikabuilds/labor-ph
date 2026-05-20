# labor.ph — building a sub-1s RAG over the Philippine Labor Code

A long-form writeup. The repo is the artifact; this is the story behind it.

> Status: scaffold. Fill the `[TBD]` blocks as the build produces real numbers and surfaces real failures. Do not publish until every `[TBD]` is resolved.

---

## TL;DR

Three to five sentences. The single most important thing the reader should take away, then the second and third. Write this last, after the rest is filled in.

[TBD — example shape: "Shipped a production RAG over the Philippine Labor Code in two weeks. Faithfulness [X] on a 100-query labelled eval set, P95 first-token latency [Y]ms, hallucination guard refuses out-of-corpus questions instead of inventing them. Open source, BYOK, runs on $40/mo of infra. Built to be both the answer for one specific question — 'where does the Labor Code actually say what?' — and the first case study in a five-part portfolio sprint."]

---

## The gap I closed

PH labor law lives in PDFs on `officialgazette.gov.ph`. Every Filipino who has googled "13th month pay BPO" or "RA 11210 paternity leave" knows the experience: bounce off a 200-page PDF, give up, take Reddit's word for it. The official text is public, civic, free. The interface is the bottleneck.

Three sentences here about who specifically I built this for (HR managers at SMBs, working Filipinos with HR questions, paralegals doing first-pass research) and what they currently do instead.

[TBD — pull in 1-2 anecdotes or specific search patterns, if you have them]

## What I caught and fixed

A few hours into the first ingestion run, the fetcher returned HTTP 403 on every Official Gazette URL. Curl worked. Node's `fetch` did not, with the exact same User-Agent and headers. I went down two false paths first (added browser-standard `Accept` headers, then switched to a `Mozilla/5.0 (compatible; ...)` UA in the Googlebot polite-bot pattern) before isolating the variable: from inside the same Node process, `node:https.request(url, ...)` returned 200 while `fetch(url, ...)` returned 403 with headers byte-for-byte identical.

The block was on Node's TLS fingerprint, not the HTTP headers. Node 20+ ships `fetch` backed by undici, which presents a TLS ClientHello (cipher suite ordering, extension ordering, ALPN) that Cloudflare's bot heuristic flags. Node's older `https.request` uses the same OpenSSL library but a different default handshake shape that the gov-site WAF accepts. Same crypto, different fingerprint.

Fix: a 40-line `httpsGetWithTimeout()` wrapper around `node:https` that preserves the `AbortController` 30s timeout, the identifying User-Agent, and the rate-limit semantics. No proxy, no detection-avoidance. The site sees a polite, identified bot, exactly what the project committed to in CLAUDE.md. Logged as DECISIONS.md D-010 with the lesson: when a government or financial site blocks Node `fetch` but accepts `curl` with identical headers, suspect the TLS fingerprint before the headers.

## Architecture in five decisions

Each decision is in `DECISIONS.md` with the full rationale. Here, the narrative.

### Hybrid retrieval, not pure vector

Pure vector search misses identifier queries badly. "RA 11210" returns wrong sections under cosine alone because the section text talks about "maternity leave benefit" and "qualified employee" but rarely says the RA number itself. The vector match cares about meaning, but a Filipino HR manager searching "RA 11210" cares about the literal identifier.

The fix: vector search + BM25 lexical search on a `tsvector` column, fused by reciprocal rank fusion with k=60. Each leg carries what it's good at — semantics from the vectors, exactness from BM25.

The tsvector config: `'simple'`, not `'english'`. The corpus is officially English but the queries are code-switched Tagalog/English ("ano yung paternity leave under RA 11210"). The `'english'` config stems and drops stop words assuming English-only prose, which damages recall on the Tagalog half. `'simple'` indexes literal tokens, lets the vector layer carry the semantic load.

### halfvec(3072) + HNSW from day one

`text-embedding-3-large` is 3072 dimensions. Standard pgvector HNSW caps at 2000 dims per element. The default path here would be IVFFlat (slower, needs training data) with a planned future migration to HNSW.

I skipped that future migration by going to `halfvec(3072)` from the start. Pgvector 0.7+ supports 16-bit half-precision floats and lifts the HNSW dimension ceiling to 4000. Published benchmarks put halfvec vs. full-precision recall@10 delta under 1% on cosine-normalized embeddings. The win: half the storage, half the I/O per ANN probe, HNSW from day one.

Trade-off documented in `DECISIONS.md` D-006/D-007.

### Sliding window 600/50 with section-header break

600 tokens per chunk, 50-token overlap, with a forced chunk break at every "Article N" or "Section N" header.

The header break is the only chunker awareness of the corpus's structure. Without it, citation labels become ambiguous when a chunk spans Article 82 / Article 83 — and the citation hover UI shows "Art. 82-83" which reads as a model confusion to the user.

[TBD — drop in the chunk-size sweep results from W2 if you ran one. If 600 turned out to be wrong, document the change.]

### Cohere rerank-3 over LLM-as-judge re-rank

Retrieve top 30 from hybrid, pass through Cohere rerank-3, keep top 6 for the LLM context window.

Why not LLM-as-judge re-rank? Latency budget. Cohere rerank latency is 80-150ms on this corpus. LLM-as-judge runs 600-1200ms with comparable quality. The P95 < 800ms target forces the choice.

### Hallucination refusal at distance > 0.4

If the top retrieved chunk's cosine distance to the query exceeds 0.4, the system refuses to answer instead of generating. The refusal copy points the user to the closest section that did retrieve, plus an explicit "this query is outside the labour-law corpus."

The threshold is calibrated, not guessed. 50 out-of-corpus queries (random web questions, off-topic prompts) labelled, threshold sweep run, 0.4 catches 47/50 with 2 false refusals on in-corpus queries.

Without this guard, the system answers from training data on out-of-corpus questions and cites a tangentially related Section. That failure mode kills trust faster than any latency regression.

## The eval methodology

100 hand-labelled queries by W2. 150 by W4 when cs4 ships.

Composition:
- 60 queries the user expects to answer affirmatively, with labelled expected retrieval chunks and expected citation labels
- 20 queries that should refuse (out-of-corpus, off-topic, "what's the weather")
- 12 Tagalog code-switched queries that should answer correctly
- 8 adversarial queries (paraphrased, mis-spelled, obfuscated identifiers)

Each query has: expected answer shape (one-sentence ground truth), expected retrieval chunk IDs, expected citation label format.

Three metrics gated:
- Faithfulness ≥ 0.85 (CI-blocking)
- Answer relevance ≥ 0.90 (tracked, not gated)
- Context precision ≥ 0.80 (retrieval health)

Promptfoo runs nightly via GitHub Actions. PR triggers run the same eval against the touched code. Below-threshold faithfulness blocks the merge.

[TBD — drop in the regression catch story when one happens, see "One regression caught" below]

## The numbers

The W2 nightly eval, frozen for this writeup. Live numbers update on the live dashboard.

| Metric | Value | Threshold |
|--------|-------|-----------|
| Faithfulness | [TBD] | ≥ 0.85 |
| Answer relevance | [TBD] | ≥ 0.90 |
| Context precision | [TBD] | ≥ 0.80 |
| P95 first-token latency | [TBD]ms | ≤ 800ms |
| P50 first-token latency | [TBD]ms | — |
| Cost per query | $[TBD] | — |
| Semantic cache hit rate | [TBD]% | — |
| Refusal correctness (out-of-corpus subset) | [TBD]/20 | 20/20 |

Reproducible from the repo: `npm run eval -- --set evals/v1.jsonl`.

## One regression caught

The CI gate did its job on [TBD-DATE]. Here is the story.

[TBD — this is the section that converts the writeup from "another tutorial" to "this person ships production." Wait for the first real regression caught in CI, then write 200-300 words documenting:
- what changed (model, parameter, chunker, prompt)
- what the gate flagged (which metric, what numbers)
- the diagnosis (which subset of queries failed, why)
- the mitigation (rollback, fix, follow-up issue)
- the lesson (what the corpus's specific shape taught me)]

Example shape (replace when real):

> On [DATE] I swapped the embedding model from `text-embedding-3-large` to a newer model the team wanted to try. The PR triggered the nightly eval. Faithfulness dropped from 0.89 to 0.81. CI blocked the merge.
>
> Investigation: the regression was concentrated in the Tagalog code-switched subset. The new model handled clean English better on average but lost recall on the 12 code-switched queries (12% of the labelled set). Average faithfulness across the in-corpus English half actually rose slightly.
>
> Mitigation: reverted to text-embedding-3-large. Opened a follow-up issue tracking the Tagalog-specific evaluation, with a note that any future embedding-model change must run against the code-switched subset specifically before merge.
>
> The lesson: an aggregate metric can move in the wrong direction even when most of the distribution improves. The labelled set's subset structure is doing real work.

## What I'd do differently

Honest list. Three to five items.

[TBD — example seeds, fill from real build experience:]

- The chunk-size sweep should have happened in W1, not W2. Building on 600/50 because it's the recommended default lost time when the corpus revealed it wanted [different size]. Sweep first, lock second.
- The semantic cache should have shipped from day one, not day five. It cuts cost meaningfully and the implementation is a few lines on top of Redis. I built the rest of the stack and then noticed how much money I was leaving on the table.
- The Tagalog code-switched subset belongs in the eval set from the first 50 queries, not as a 12-query afterthought. The corpus's primary users speak that way; the eval should reflect it.

## Stack

Locked, with version pins:

- **Backend:** Next.js 15.x App Router, TypeScript 5.x, Node 20 LTS
- **Database:** Neon Postgres 16 with pgvector 0.7+
- **Storage:** halfvec(3072) for embeddings, GIN index on tsvector, HNSW on halfvec with halfvec_cosine_ops
- **LLM:** Claude Sonnet 4.6 for answer synthesis, Claude Haiku 4.5 for cheap classification calls, OpenAI gpt-4o-mini as fallback
- **Embeddings:** OpenAI text-embedding-3-large at full 3072 dims
- **Retrieval:** hybrid (vector + BM25), reciprocal rank fusion k=60
- **Reranker:** Cohere rerank-3
- **Cache:** Redis (Upstash) for semantic cache on queries
- **Frontend:** Tailwind v4 with custom design tokens (see cs5)
- **Eval:** Promptfoo
- **CI:** GitHub Actions
- **Hosting:** Vercel for the app, Neon for Postgres

## The corpus

[TBD — fill from the W2 ingest results]

| Source | Volume | Last refresh |
|--------|--------|--------------|
| PD 442 (Labor Code as amended) | [N] chunks | [DATE] |
| Republic Acts (RA 11210, 11058, 10361, others) | [N] chunks | [DATE] |
| DOLE Department Orders (selected) | [N] chunks | [DATE] |
| BIR Revenue Memorandum Circulars (labour-relevant) | [N] chunks | [DATE] |

Total: [N] chunks, [N] tokens, [N] MB of embeddings.

Refresh cadence: incremental, checksum-gated, nightly via GitHub Actions. A chunk is re-embedded only if its content_checksum changes.

## Try it

- Live demo: [labor.ph](https://labor.ph) (or whatever the final domain is)
- Source: [github.com/[handle]/labor-ph](https://github.com/[handle]/labor-ph)
- One-command run: `docker compose up` after `cp .env.example .env` with your own keys
- License: [TBD — MIT recommended]

## Cross-references in this sprint

- **cs2-backoffice-agent** calls labor.ph as a retrieval tool. The agent's draft replies cite Sections from labor.ph; without the citation, the draft refuses to send.
- **cs4-evals** runs the labelled eval set against labor.ph nightly. The CI gate that blocked the regression catch above is implemented in cs4's reusable workflow YAML.
- **cs5-design-system** owns the citation hover UI. The `metadata.citation_label` column on the chunks table is the contract between cs1's writer and cs5's renderer.

## Sources for engineering choices

- Pgvector 0.7+ halfvec support: [pgvector release notes](https://github.com/pgvector/pgvector/releases)
- text-embedding-3-large benchmarks: [OpenAI announcement](https://openai.com/index/new-embedding-models-and-api-updates/)
- RAG production playbook (30/60/90): [Digital Applied, May 2026](https://www.digitalapplied.com/blog/rag-system-production-30-60-90-day-plan-2026)
- Eval framework choice (Promptfoo vs DeepEval vs RAGAS): see `DECISIONS.md` D-001 in cs4-evals
- Reciprocal rank fusion: [Cormack et al. 2009 (original paper)](https://plg.uwaterloo.ca/~gvcormac/cormacksigir09-rrf.pdf)

## Author

[your name + role + Manila + link to portfolio + link to the rest of this sprint]
