# cs1-labor-ph — Query API Contract

The external interface cs2, cs4, and cs5 consume. Lock this contract before building the endpoint — downstream repos import these types.

> Status: contract drafted in advance of the implementation. The `/api/query` route does not yet exist in `src/app/api/`. When it ships, it MUST conform to this contract or downstream consumers break.

## Endpoint

```
POST /api/query
Content-Type: application/json
```

No GET. Query strings carry user PII risk in server logs.

## Request

```typescript
type QueryRequest = {
  /** The user's question, raw. No client-side preprocessing. */
  query: string;

  /** Optional filter on document source_type. cs2 uses this to scope
   *  retrieval (e.g., "only Republic Acts" or "only DOLE issuances").
   *  Omit for full-corpus search. */
  source_types?: Array<"labor_code" | "ra" | "pd" | "do" | "rmc">;

  /** Optional: override the default k=6 chunks-to-LLM. cs4 uses this
   *  for ablation experiments. Hard cap at 20. */
  top_k?: number;

  /** Optional: skip the semantic cache for this query. cs4 sets this
   *  during eval runs to measure cold-path latency honestly. */
  bypass_cache?: boolean;

  /** Optional: return chunks but skip the LLM synthesis step.
   *  cs4 uses this for retrieval-only evaluation. */
  retrieval_only?: boolean;
};
```

## Response — happy path

```typescript
type QueryResponseAnswer = {
  /** The synthesized answer with inline citations like [1], [2].
   *  Citation numbers map to the `citations` array by index+1. */
  answer: string;

  /** Set to null on the happy path. Mutually exclusive with `refusal`. */
  refusal: null;

  /** Ordered list of citations referenced in the answer, indexed from 1.
   *  Citation [1] in the answer corresponds to citations[0]. */
  citations: Citation[];

  /** Top retrieved chunks, in ranked order after RRF fusion + rerank.
   *  Length matches `top_k` (default 6). */
  chunks: ChunkResult[];

  /** Token usage from the synthesis LLM call only.
   *  Retrieval, embedding, and rerank costs accrue separately —
   *  see `cost_breakdown`. */
  usage: {
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
  };

  /** Total cost in USD for this single query, summing all upstream calls
   *  (embedding the query + rerank + synthesis LLM). Excludes infra. */
  cost_usd: number;

  cost_breakdown: {
    embedding_usd: number;
    rerank_usd: number;
    synthesis_usd: number;
  };

  /** End-to-end latency in milliseconds, measured server-side from
   *  request receipt to response serialization. */
  latency_ms: number;

  latency_breakdown: {
    embedding_ms: number;
    retrieval_ms: number;
    rerank_ms: number;
    synthesis_ms: number;
  };

  /** True if the response came from the semantic cache. cs4's eval
   *  filters on this to measure cold-path metrics honestly. */
  cache_hit: boolean;

  /** Server-generated trace ID. Echoes in the X-Trace-Id response
   *  header. Use this in bug reports. */
  trace_id: string;
};
```

## Response — refusal path

```typescript
type QueryResponseRefusal = {
  answer: null;

  refusal: {
    /** Human-readable refusal copy. cs5's UI renders this verbatim. */
    message: string;

    /** Why the system refused. Used for analytics, not user-facing. */
    reason:
      | "out_of_corpus"      // top chunk cosine distance > 0.4
      | "rate_limited"       // per-IP rate limit hit
      | "upstream_error"     // LLM or embedding API failed after retries
      | "invalid_query";     // empty / too long / banned input

    /** When `reason = "out_of_corpus"`, the closest chunk that did
     *  retrieve, surfaced so cs5 can hint "the closest section we
     *  have is..." to the user. Null for other refusal reasons. */
    closest_chunk: ChunkResult | null;
  };

  /** Empty for refusals. The UI should not render a citation list
   *  for a refusal — the refusal message stands alone. */
  citations: [];

  /** Empty for "out_of_corpus" (no chunks crossed the threshold).
   *  Other refusal reasons may include retrieval results for debug. */
  chunks: ChunkResult[];

  usage: {
    prompt_tokens: 0;
    completion_tokens: 0;
    total_tokens: 0;
  };

  cost_usd: number;        // Just the embedding cost; synthesis was skipped.
  cost_breakdown: { embedding_usd: number; rerank_usd: 0; synthesis_usd: 0 };

  latency_ms: number;
  latency_breakdown: {
    embedding_ms: number;
    retrieval_ms: number;
    rerank_ms: 0;
    synthesis_ms: 0;
  };

  cache_hit: false;        // Refusals are never cached.
  trace_id: string;
};
```

## The unified response type

```typescript
type QueryResponse = QueryResponseAnswer | QueryResponseRefusal;

// Discriminated union. Narrow on `refusal !== null`.
function isRefusal(r: QueryResponse): r is QueryResponseRefusal {
  return r.refusal !== null;
}
```

## Citation and Chunk types — exported, shared, locked

These two types are the contract cs2 and cs5 import. Locking their field names matters more than the rest of this file — renaming `citation_label` to `cite` later means a coordinated change across four repos.

```typescript
/** A single citation referenced inline in the answer.
 *  citations[i] maps to the inline marker [i+1] in `answer`. */
type Citation = {
  /** Display label, exactly as it appears in the corpus.
   *  Examples: "Article 297", "Section 6", "RA 11210 § 6".
   *  Sourced from chunks.metadata.citation_label per D-009. */
  label: string;

  /** Stable internal chunk ID. Used by cs5 to wire the citation hover
   *  state to the chunk preview. */
  chunk_id: number;

  /** Source URL of the original document (officialgazette.gov.ph/...).
   *  cs5's "see source" link target. */
  source_url: string;

  /** The exact passage from the corpus that grounds this citation.
   *  cs5 renders this in the hover state. Length capped server-side
   *  at ~400 chars; full chunk content is in `chunks[].content`. */
  excerpt: string;

  /** Source classification (D-009 + D-011). cs5's citation hover
   *  may color-code by source_type. */
  source_type: "labor_code" | "ra" | "pd" | "do" | "rmc";
};

/** A retrieved chunk with its score and metadata.
 *  Returned in `chunks` (full retrieval result) and as
 *  `closest_chunk` on refusal. */
type ChunkResult = {
  /** Primary key in the chunks table. */
  id: number;

  /** Foreign key to documents.id. cs2 uses this to scope follow-up
   *  queries to "more from this document". */
  document_id: number;

  /** Order within document. cs5 may show "Article 296 → Article 297
   *  → Article 298" navigation using ord ± 1. */
  ord: number;

  /** Full chunk content. May be long (up to 600 tokens of text). */
  content: string;

  /** Cosine distance from the query embedding (0 = identical, 2 = opposite).
   *  Used by the refusal gate: > 0.4 triggers refusal (D-003). */
  distance: number;

  /** RRF score after fusion of vector + BM25 legs. Higher = better.
   *  Useful for cs4 to ablate retrieval quality. */
  rrf_score: number;

  /** Reranker score from Cohere rerank-3 (or null if reranker bypassed
   *  via debug flag). */
  rerank_score: number | null;

  /** Embedded metadata: section_path, citation_label, source_type pulled
   *  from chunks.metadata + documents.source_type at retrieval time. */
  metadata: {
    citation_label: string | null;
    section_path: string | null;
    source_type: "labor_code" | "ra" | "pd" | "do" | "rmc";
    source_url: string;
    document_title: string;
  };
};
```

## Status codes

| Code | When | Body |
|------|------|------|
| `200` | Happy answer or in-corpus refusal | `QueryResponse` |
| `400` | `invalid_query` (empty, > 2000 chars, banned input) | `QueryResponseRefusal` with reason `invalid_query` |
| `429` | Rate limited (IP-based; per `D-Neon-Auth` decision, no user auth) | `QueryResponseRefusal` with reason `rate_limited` |
| `500` | Server error, all retries exhausted | `QueryResponseRefusal` with reason `upstream_error` |

`429` and `500` still return a JSON body in the refusal shape, so cs5's UI can render the message inline without special-casing HTTP error handling.

## Headers

| Header | Direction | Purpose |
|--------|-----------|---------|
| `X-Trace-Id` | Response | Echo of `trace_id` for log correlation |
| `X-RateLimit-Remaining` | Response | Per-IP remaining requests in the current window |
| `X-Cache-Hit` | Response | `1` or `0` mirror of `cache_hit` for cheap CDN-level filtering |
| `Retry-After` | Response (429 only) | Seconds until the rate limit window resets |

## Example: happy-path response

```json
{
  "answer": "Under RA 11210 (Expanded Maternity Leave Law), the qualified employed father is entitled to seven (7) days of paid paternity leave [1]. The leave may be taken before or after the birth of the child [1].",
  "refusal": null,
  "citations": [
    {
      "label": "RA 11210 § 6",
      "chunk_id": 814,
      "source_url": "https://www.officialgazette.gov.ph/2019/02/20/republic-act-no-11210/",
      "excerpt": "...any married male employee... shall be entitled to a paternity leave of seven (7) days...",
      "source_type": "ra"
    }
  ],
  "chunks": [
    {
      "id": 814,
      "document_id": 2,
      "ord": 6,
      "content": "SEC. 6. Paternity Leave. - Any married male employee in private or public sector, regardless of employment status...",
      "distance": 0.18,
      "rrf_score": 0.94,
      "rerank_score": 0.91,
      "metadata": {
        "citation_label": "Section 6",
        "section_path": "RA 11210 / Sec. 6",
        "source_type": "ra",
        "source_url": "https://www.officialgazette.gov.ph/2019/02/20/republic-act-no-11210/",
        "document_title": "Republic Act No. 11210"
      }
    }
  ],
  "usage": { "prompt_tokens": 1247, "completion_tokens": 73, "total_tokens": 1320 },
  "cost_usd": 0.0089,
  "cost_breakdown": { "embedding_usd": 0.0001, "rerank_usd": 0.002, "synthesis_usd": 0.0068 },
  "latency_ms": 712,
  "latency_breakdown": { "embedding_ms": 84, "retrieval_ms": 48, "rerank_ms": 132, "synthesis_ms": 448 },
  "cache_hit": false,
  "trace_id": "trc_01HXYZ..."
}
```

## Example: refusal response

```json
{
  "answer": null,
  "refusal": {
    "message": "This query appears to be outside the Philippine labour-law corpus. The closest section we have is Article 95 on Service Incentive Leave — try rephrasing if your question is about employee leaves.",
    "reason": "out_of_corpus",
    "closest_chunk": {
      "id": 142,
      "document_id": 1,
      "ord": 92,
      "content": "ART. 95. Right to Service Incentive Leave. - Every employee who has rendered at least one year of service shall be entitled...",
      "distance": 0.52,
      "rrf_score": 0.71,
      "rerank_score": null,
      "metadata": {
        "citation_label": "Article 95",
        "section_path": "PD 442 / Book III / Title I / Chapter III",
        "source_type": "labor_code",
        "source_url": "https://www.officialgazette.gov.ph/.../pd-442/",
        "document_title": "Presidential Decree No. 442 (Labor Code of the Philippines, as amended)"
      }
    }
  },
  "citations": [],
  "chunks": [],
  "usage": { "prompt_tokens": 0, "completion_tokens": 0, "total_tokens": 0 },
  "cost_usd": 0.0001,
  "cost_breakdown": { "embedding_usd": 0.0001, "rerank_usd": 0, "synthesis_usd": 0 },
  "latency_ms": 134,
  "latency_breakdown": { "embedding_ms": 82, "retrieval_ms": 52, "rerank_ms": 0, "synthesis_ms": 0 },
  "cache_hit": false,
  "trace_id": "trc_01HXYZ..."
}
```

## Shared types location

These types live at `src/types/api.ts` in cs1, exported as the package root for cs2, cs4, cs5 to import:

```typescript
// In cs1-labor-ph/src/types/api.ts
export type {
  QueryRequest,
  QueryResponse,
  QueryResponseAnswer,
  QueryResponseRefusal,
  Citation,
  ChunkResult,
};

export { isRefusal };
```

cs2's `package.json` should include cs1 as a workspace dependency (or vendor the types as a `.d.ts` snapshot if workspaces add complexity). cs5 imports the same.

## Downstream binding rules

- **cs2** consumes `QueryResponse` directly. Its agent state machine reads `citations` to render the draft reply's footnote pills, and reads `refusal` to know when to escalate to the human instead of drafting.
- **cs4** consumes `QueryResponse` plus all `latency_breakdown` / `cost_breakdown` fields for its eval dashboard's per-stage metric breakdowns.
- **cs5** consumes `Citation` and `ChunkResult` for the citation hover UI. The `excerpt` field is the user-visible hover content; `chunk_id` is the stable React key.

## Versioning

This contract is **v1**. Breaking changes (field renames, type narrowing, removed fields) require a `v2` endpoint at `/api/v2/query` and a documented migration window. Additive changes (new optional response fields, new union members on existing string enums) can land in v1 with a note in DECISIONS.md.

## What this contract does NOT specify

Streaming. The v1 contract is request-response only. If streaming becomes necessary for first-token latency (the synthesis step is the bulk of P95), a `/api/query/stream` endpoint will land separately, returning Server-Sent Events with the same payload shape decomposed into chunks. Not in scope for W2 ship.

Authentication. None. cs1 is BYOK at the operator level; the public demo at labor.ph is unauthenticated read-only. Per the earlier decision against Neon Auth, IP-based rate limiting handles abuse, not user accounts.
