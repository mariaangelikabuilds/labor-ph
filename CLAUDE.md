# cs1-labor-ph — CLAUDE.md

Inherits all rules from `..\CLAUDE.md`. Only the case-study-specific layer here.

## What this repo is

RAG over the Philippine Labor Code, Department of Labor and Employment (DOLE) department orders, and the Republic Acts most queried by working Filipinos. Sub-1-second grounded answers. Citation hover on every claim. Hallucination refusal when retrieval distance exceeds the calibrated threshold.

Public face: `labor.ph` or similar. GitHub public.

Audience: every Filipino who has googled "13th month pay BPO" or "paternity leave RA 11210" and bounced off a PDF. Plus the AI engineering hiring managers who scan portfolios for production RAG instincts.

## Data sources (real, not synthetic)

- `data.gov.ph` — labor force and employment datasets
- `officialgazette.gov.ph` — every Republic Act, the Labor Code, DOLE Department Orders
- `dole.gov.ph/issuances` — current administrative issuances
- PSA Public Use Files where labor-relevant

Pull, chunk (sliding window 600 tokens, 50 overlap), embed with `text-embedding-3-large`, store in Postgres + pgvector. Source registry with content checksums for incremental re-ingest.

## Eval thresholds (must hit before W2 ship)

- Faithfulness: ≥ 0.87 on 100-query labelled set
- Answer relevance: ≥ 0.90
- Context precision: ≥ 0.80
- P95 first-token latency: ≤ 800ms
- Hallucination guard: cosine distance > 0.4 → refusal copy, not generated answer

## Stack (inherits root, overrides noted)

| Layer | Choice | Reason |
|-------|--------|--------|
| Backend | Next.js 15 App Router | inherits root |
| Storage | Neon Postgres + pgvector | inherits root |
| Retrieval | hybrid (vector + BM25 via tsvector), fused by RRF k=60 | recall lift on proper-noun queries (RA numbers, agency names) |
| Re-ranker | Cohere rerank-3 on top 30 candidates, keep top 6 | recall@5 lift on long-tail queries, 80-200ms latency budget |
| LLM | Claude Sonnet 4.6 for answer synthesis | best instruction-following on cited context |
| Cache | Semantic cache on queries via Redis | target 60%+ hit rate, cuts cost |

## What ships in W2

- Public Vercel deploy at the chosen domain
- Public GitHub repo with `docker compose up` setup
- Eval suite running nightly in GitHub Actions
- README answers the three questions in 30 seconds
- DECISIONS.md filled in
- 90-second Loom video walking through one failure and fix
- Launch tweet drafted: one query, one number, one link

## Launch tweet template

> Shipped the Philippine Labor Code as a sub-1s RAG.
> 100-query eval set, faithfulness [X], P95 [Y]ms, semantic cache cuts cost [Z]%.
> Open source, BYOK, runs on $40/mo.
> github.com/[handle]/labor-ph

Fill the three numbers from the eval run, not the prototype.

## Anti-patterns specific to this repo

- Do not use synthetic legal text. The whole point is real PH government corpus. Citing a fake clause kills the case study.
- Do not provide legal advice in answer copy. Answers cite the Code; they don't interpret it. Add a footer disclaimer: "This is retrieval over the official text. For legal advice, consult a lawyer."
- Do not scrape data.gov.ph aggressively. Honor robots.txt, rate limit 1 req per 2s, identify the scraper in User-Agent.

## Downstream dependencies

- cs2 calls this as a tool via internal API
- cs4 evaluates this nightly
- cs5 renders the UI
