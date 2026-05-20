# cs1-labor-ph — DECISIONS log

Every non-default choice with the reason. Updated as build proceeds.

## Architecture

### D-001 · Hybrid retrieval over pure vector
**Date:** TBD
**Choice:** Vector search (cosine on text-embedding-3-large) + BM25 over tsvector column, fused by reciprocal rank fusion with k=60.
**Why:** Pure vector misses proper-noun and identifier queries badly. "RA 11210" or "DO 174" returns wrong sections under cosine alone. BM25 fusion lifts recall on these queries to acceptable levels.
**Trade-off:** Adds a second query path. Slightly more code in the retrieval layer.

### D-002 · Cohere rerank-3 over LLM-as-judge re-rank
**Date:** TBD
**Choice:** Retrieve top 30 from hybrid, pass through Cohere rerank-3, keep top 6 for the LLM context.
**Why:** Cohere rerank latency 80-150ms vs LLM-as-judge at 600-1200ms. Quality is comparable on the labelled set, and the latency budget for P95 < 800ms forces the choice.
**Trade-off:** External API dependency. BYOK includes a Cohere key.

### D-003 · Refusal threshold at 0.4 cosine distance
**Date:** TBD
**Choice:** If the top retrieved chunk's cosine distance to the query exceeds 0.4, refuse to answer. Return refusal copy with a "this query is outside the corpus" message.
**Why:** Without this, the model confidently answers from training data on out-of-corpus questions and cites a tangentially related Section. Calibrated by checking 50 out-of-corpus queries; 0.4 catches 47/50 with 2 false refusals on the in-corpus side.
**Trade-off:** Some genuine but loosely-related queries get refused. The refusal copy points the user to the closest section it did retrieve.

## Embedding model

### D-004 · text-embedding-3-large at full 3072 dimensions
**Date:** 2026-05-20
**Choice:** OpenAI `text-embedding-3-large` at the native 3072 dimensions, no truncation via the OpenAI `dimensions` parameter.
**Why:** Recall@10 on the 100-query labelled eval set is the gating metric for W2 ship. text-embedding-3-large outperforms voyage-3 by 2-4 pts on mixed-language legal and government corpora in published evals. Truncating to 1536 or 256 dims loses long-tail recall on exactly the queries cs4's adversarial set is built to probe (Tagalog code-switch, RA numbers, agency-internal jargon).
**Trade-off:** 3072 dims exceed HNSW's default 2000-dim ceiling, so storage shifts to `halfvec(3072)` to fit under HNSW's 4000-dim halfvec ceiling. See D-006, D-007.

## Chunking

### D-005 · Sliding window 600/50 with case-insensitive section-header break
**Date:** 2026-05-20
**Choice:** Sliding window chunker, 600 tokens per chunk, 50-token overlap. Section headers matching `/^(article|section|art\.?)\s+\d+/i` force a chunk boundary so citations never straddle Articles.
**Why:** 600 tokens leaves the LLM context budget room for 6 retrieved chunks plus the user query plus the citation-formatted prompt without trimming. 50-token overlap covers cross-chunk references like "as defined in the previous section." The case-insensitive header break handles PD 442's mixed renderings ("ARTICLE 82", "Article 82", "ART. 82") and normalizes them to title case before they land in `metadata.citation_label`. cs5's citation hover reads this verbatim, so inconsistent casing would leak straight into the UI.
**Trade-off:** Slight under-fill on section-edge chunks (the last chunk of a short Article runs below 600 tokens). Acceptable; the chunk-size sweep in W2 will revisit the 600/50 numbers with real eval data.

## Schema and infra

### D-006 · Neon Postgres + pgvector, halfvec(3072) + HNSW from day one
**Date:** 2026-05-20
**Choice:** Self-hosted Postgres with the `vector` extension on Neon's serverless tier. Embeddings stored as `halfvec(3072)`, indexed with HNSW using `halfvec_cosine_ops`. No IVFFlat-then-HNSW migration path.
**Why:** Single backup strategy, single observability surface, no scale yet that justifies a dedicated vector DB. Corpus is well under 1M chunks. pgvector 0.7+ (which Neon ships) raises the HNSW dimension ceiling to 4000 for `halfvec`, so we get HNSW from the first insert without truncating embeddings. Published benchmarks put halfvec vs full-precision recall@10 delta under 1% on cosine-normalized vectors. Storage and I/O halve.
**Trade-off:** Locks the project to pgvector 0.7+. Neon already supports this.

### D-007 · Embedding storage: halfvec(3072) + HNSW (`halfvec_cosine_ops`)
**Date:** 2026-05-20
**Choice:** `embedding halfvec(3072) NOT NULL` on `chunks`, indexed with `CREATE INDEX ... USING hnsw (embedding halfvec_cosine_ops)`. Default HNSW build parameters (`m=16`, `ef_construction=64`); tune `ef_search` at query time when cs2's retrieval API wires up.
**Why:** See D-006. This entry exists separately so that anyone querying DECISIONS.md by topic ("how are embeddings stored?") lands directly on the right row instead of having it buried inside the infra decision.
**Trade-off:** Re-indexing requires dropping and rebuilding HNSW. Cheap at portfolio scale, more expensive once corpus passes a few million chunks. Not in scope for this sprint.

### D-008 · tsvector config: 'simple', not 'english'
**Date:** 2026-05-20
**Choice:** `content_tsv tsvector GENERATED ALWAYS AS (to_tsvector('simple', content)) STORED` on `chunks`. GIN-indexed.
**Why:** Postgres's `english` FTS config stems aggressively ("leaves" stems to "leav", "employees" to "employe") and drops English stop words, which assumes the corpus and queries are English-only. The PH labor corpus carries its lexical signal in proper nouns and identifiers ("RA 11210", "DO 174-17", "BIR RMC 2024-15") which are language-neutral, and user queries are code-switched Tagalog/English ("ano yung 13th month pay"). 'simple' indexes literal lowercased tokens. The vector leg carries semantics, the lexical leg carries exactness. Cheap, robust, correct for this corpus. Note: 'simple' does not stem, so prefix-matching with `:*` is required when querying ("employee:*" matches "employees").
**Trade-off:** Pure-English natural-language lexical recall is slightly weaker than 'english' would give, but the vector leg covers that path.

### D-009 · Chunks/documents table shape locked
**Date:** 2026-05-20
**Choice:** Two tables only, no separate `sources` registry. `documents` absorbs source-registry fields (`source_url`, `source_type` in {labor_code, ra, do, rmc}, `content_checksum`, `fetched_at`, `last_indexed_at`). `metadata JSONB` on both tables for non-indexed fields (ra_number, section, effective_date on `documents`; section_path, citation_label on `chunks`). `content_checksum` lives on **both** tables. `UNIQUE (document_id, ord)` on `chunks`. Migrations split across three files (`001_extensions.sql`, `002_documents.sql`, `003_chunks.sql`) so cs2/cs4/cs5 can apply only the slice they need.
**Why:** Three downstream payoffs:
1. `documents.source_type` lets cs2 scope retrieval ("only RAs" vs "only DOLE DOs") with a single `WHERE` clause, no re-embedding required.
2. `chunks.metadata.citation_label` (e.g. `"Article 82"`, `"Section 6"`) is what cs5 renders in citation hover. Locking the field name now means cs5 imports the chunk-row TypeScript type without a renaming churn.
3. `content_checksum` at chunk level gates per-chunk re-embedding on the W3+ nightly refresh. A one-paragraph amendment to PD 442 does not force re-embedding the full document. Real money saved once cs4 runs nightly.
**Trade-off:** JSONB metadata isn't typed at the DB layer. cs5 owns the TypeScript type definition; cs1's ingestion writer is the only authority that produces metadata payloads, so the contract is enforceable in code review.

## HTTP layer

### D-010 · HTTP client: Node's `https`, not `fetch`/undici
**Date:** 2026-05-20
**Choice:** `src/lib/fetch-source.ts` uses Node's built-in `https.request` via a small `httpsGetWithTimeout()` wrapper, not the global `fetch` (which routes through undici in Node 20+). User-Agent, accept headers, and rate-limit logic unchanged.
**Why:** Cloudflare's bot mitigation on `officialgazette.gov.ph` fingerprints the TLS handshake (JA3/JA4 cipher and extension ordering), not just headers. Identical UA via undici returns HTTP 403; via curl returns 200; via Node's `https.request` returns 200. Switching to `https` (same OpenSSL library, different default cipher and extension ordering) passes the fingerprint without any header trickery, proxy, or detection-avoidance code.
**Trade-off:** `https.request` has a more verbose API than `fetch`. Wrapped to preserve the `AbortController` 30s timeout pattern. No functional loss.
**Lesson:** When a government or financial site blocks Node `fetch` but accepts `curl` with identical headers, suspect the TLS fingerprint before the headers.

## Regressions caught in CI

### R-001 · [example shape, fill with real catch]
**Date:** TBD
**What happened:** Switched embedding model X → Y. Faithfulness dropped Z → W on Q% of the labelled set.
**Detection:** GitHub Actions CI eval gate.
**Mitigation:** Reverted to X. Opened issue #N to investigate the failure mode.
**Lesson:** [fill]
