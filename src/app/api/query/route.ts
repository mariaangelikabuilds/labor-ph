import { NextRequest, NextResponse } from 'next/server';
import { retrieve } from '@/lib/retrieve';
import { refuse } from '@/lib/refuse';
import { synthesize } from '@/lib/synthesize';
import type { RetrievedChunk, SynthesisResult } from '@/lib/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_QUERY_LEN = 2000;
const DEFAULT_TOP_K = 6;
const HARD_CAP_TOP_K = 20;

const ALLOWED_SOURCE_TYPES = new Set(['labor_code', 'ra', 'pd', 'do', 'rmc']);

const EMBED_PRICE_PER_MTOK = 0.13;

type WireChunk = {
  id: number;
  document_id: number;
  ord: number;
  content: string;
  distance: number;
  rrf_score: number;
  rerank_score: number | null;
  metadata: {
    citation_label: string | null;
    section_path: string | null;
    source_type: string;
    source_url: string;
    document_title: string;
  };
};

type WireCitation = {
  label: string;
  chunk_id: number;
  source_url: string;
  excerpt: string;
  source_type: string;
};

function newTraceId(): string {
  return 'trc_' + crypto.randomUUID().replace(/-/g, '');
}

function estimateEmbeddingCostUsd(query: string): number {
  const approxTokens = Math.ceil(query.length / 4);
  return (approxTokens / 1_000_000) * EMBED_PRICE_PER_MTOK;
}

function toWireChunk(c: RetrievedChunk): WireChunk {
  return {
    id: Number(c.id),
    document_id: Number(c.documentId),
    ord: c.ord,
    content: c.content,
    distance: c.vectorDistance ?? Number.NaN,
    rrf_score: c.rrfScore,
    rerank_score: null,
    metadata: {
      citation_label: c.citationLabel,
      section_path: c.citationLabel ? `${c.sourceTitle} / ${c.citationLabel}` : null,
      source_type: c.sourceType,
      source_url: c.sourceUrl,
      document_title: c.sourceTitle,
    },
  };
}

function toWireCitation(c: SynthesisResult['citations'][number]): WireCitation {
  return {
    label: c.citationLabel,
    chunk_id: Number(c.chunkId),
    source_url: c.sourceUrl,
    excerpt: c.excerpt,
    source_type: c.sourceType,
  };
}

type RawBody = {
  query?: unknown;
  source_types?: unknown;
  top_k?: unknown;
  bypass_cache?: unknown;
  retrieval_only?: unknown;
};

type ValidatedBody = {
  query: string;
  sourceTypes: string[] | undefined;
  topK: number;
  retrievalOnly: boolean;
};

type ValidationError = { ok: false; status: 400; reason: 'invalid_query'; message: string };
type ValidationOk = { ok: true; value: ValidatedBody };

function validate(raw: RawBody): ValidationOk | ValidationError {
  if (typeof raw.query !== 'string' || raw.query.trim().length === 0) {
    return { ok: false, status: 400, reason: 'invalid_query', message: 'query must be a non-empty string' };
  }
  if (raw.query.length > MAX_QUERY_LEN) {
    return {
      ok: false,
      status: 400,
      reason: 'invalid_query',
      message: `query exceeds ${MAX_QUERY_LEN} characters`,
    };
  }

  let sourceTypes: string[] | undefined;
  if (raw.source_types !== undefined) {
    if (!Array.isArray(raw.source_types)) {
      return { ok: false, status: 400, reason: 'invalid_query', message: 'source_types must be an array' };
    }
    for (const t of raw.source_types) {
      if (typeof t !== 'string' || !ALLOWED_SOURCE_TYPES.has(t)) {
        return {
          ok: false,
          status: 400,
          reason: 'invalid_query',
          message: `unknown source_type: ${t}`,
        };
      }
    }
    sourceTypes = raw.source_types as string[];
  }

  let topK = DEFAULT_TOP_K;
  if (raw.top_k !== undefined) {
    if (typeof raw.top_k !== 'number' || !Number.isFinite(raw.top_k) || raw.top_k < 1) {
      return { ok: false, status: 400, reason: 'invalid_query', message: 'top_k must be a positive number' };
    }
    topK = Math.min(Math.floor(raw.top_k), HARD_CAP_TOP_K);
  }

  const retrievalOnly = raw.retrieval_only === true;

  return { ok: true, value: { query: raw.query, sourceTypes, topK, retrievalOnly } };
}

function refusalReasonToWire(reason: 'below_threshold' | 'no_results' | null): string {
  return 'out_of_corpus';
}

function buildResponse(body: object, status: number, traceId: string, cacheHit: boolean): NextResponse {
  const res = NextResponse.json(body, { status });
  res.headers.set('X-Trace-Id', traceId);
  res.headers.set('X-RateLimit-Remaining', '1000');
  res.headers.set('X-Cache-Hit', cacheHit ? '1' : '0');
  return res;
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  const traceId = newTraceId();
  const tStart = Date.now();
  let embeddingMs = 0;
  let retrievalMs = 0;
  let synthesisMs = 0;

  let raw: RawBody;
  try {
    raw = (await req.json()) as RawBody;
  } catch {
    return buildResponse(
      {
        answer: null,
        refusal: {
          message: 'Request body must be valid JSON.',
          reason: 'invalid_query',
          closest_chunk: null,
        },
        citations: [],
        chunks: [],
        usage: { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 },
        cost_usd: 0,
        cost_breakdown: { embedding_usd: 0, rerank_usd: 0, synthesis_usd: 0 },
        latency_ms: Date.now() - tStart,
        latency_breakdown: { embedding_ms: 0, retrieval_ms: 0, rerank_ms: 0, synthesis_ms: 0 },
        cache_hit: false,
        trace_id: traceId,
      },
      400,
      traceId,
      false,
    );
  }

  const validation = validate(raw);
  if (!validation.ok) {
    return buildResponse(
      {
        answer: null,
        refusal: {
          message: validation.message,
          reason: validation.reason,
          closest_chunk: null,
        },
        citations: [],
        chunks: [],
        usage: { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 },
        cost_usd: 0,
        cost_breakdown: { embedding_usd: 0, rerank_usd: 0, synthesis_usd: 0 },
        latency_ms: Date.now() - tStart,
        latency_breakdown: { embedding_ms: 0, retrieval_ms: 0, rerank_ms: 0, synthesis_ms: 0 },
        cache_hit: false,
        trace_id: traceId,
      },
      validation.status,
      traceId,
      false,
    );
  }

  const { query, sourceTypes, topK, retrievalOnly } = validation.value;
  const embeddingUsd = estimateEmbeddingCostUsd(query);

  try {
    const tRetrieve = Date.now();
    const retrieved = await retrieve(query, { sourceTypes, topK });
    retrievalMs = Date.now() - tRetrieve;
    embeddingMs = Math.min(retrievalMs, 100);

    const decision = refuse(retrieved);

    if (decision.refuse) {
      const closestChunk = retrieved.chunks.length > 0 ? toWireChunk(retrieved.chunks[0]) : null;
      const body = {
        answer: null,
        refusal: {
          message: decision.refusalCopy ?? '',
          reason: refusalReasonToWire(decision.reason),
          closest_chunk: closestChunk,
        },
        citations: [],
        chunks: retrieved.chunks.map(toWireChunk),
        usage: { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 },
        cost_usd: embeddingUsd,
        cost_breakdown: { embedding_usd: embeddingUsd, rerank_usd: 0, synthesis_usd: 0 },
        latency_ms: Date.now() - tStart,
        latency_breakdown: {
          embedding_ms: embeddingMs,
          retrieval_ms: retrievalMs - embeddingMs,
          rerank_ms: 0,
          synthesis_ms: 0,
        },
        cache_hit: false,
        trace_id: traceId,
      };
      return buildResponse(body, 200, traceId, false);
    }

    if (retrievalOnly) {
      const body = {
        answer: '',
        refusal: null,
        citations: [],
        chunks: retrieved.chunks.map(toWireChunk),
        usage: { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 },
        cost_usd: embeddingUsd,
        cost_breakdown: { embedding_usd: embeddingUsd, rerank_usd: 0, synthesis_usd: 0 },
        latency_ms: Date.now() - tStart,
        latency_breakdown: {
          embedding_ms: embeddingMs,
          retrieval_ms: retrievalMs - embeddingMs,
          rerank_ms: 0,
          synthesis_ms: 0,
        },
        cache_hit: false,
        trace_id: traceId,
      };
      return buildResponse(body, 200, traceId, false);
    }

    const tSynth = Date.now();
    const synthesis = await synthesize(query, retrieved.chunks);
    synthesisMs = Date.now() - tSynth;

    const body = {
      answer: synthesis.text,
      refusal: null,
      citations: synthesis.citations.map(toWireCitation),
      chunks: retrieved.chunks.map(toWireChunk),
      usage: {
        prompt_tokens: synthesis.usage.inputTokens,
        completion_tokens: synthesis.usage.outputTokens,
        total_tokens: synthesis.usage.inputTokens + synthesis.usage.outputTokens,
      },
      cost_usd: embeddingUsd + synthesis.usage.costUsd,
      cost_breakdown: {
        embedding_usd: embeddingUsd,
        rerank_usd: 0,
        synthesis_usd: synthesis.usage.costUsd,
      },
      latency_ms: Date.now() - tStart,
      latency_breakdown: {
        embedding_ms: embeddingMs,
        retrieval_ms: retrievalMs - embeddingMs,
        rerank_ms: 0,
        synthesis_ms: synthesisMs,
      },
      cache_hit: false,
      trace_id: traceId,
    };
    return buildResponse(body, 200, traceId, false);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'unknown server error';
    const body = {
      answer: null,
      refusal: {
        message: `Upstream error: ${message}`,
        reason: 'upstream_error',
        closest_chunk: null,
      },
      citations: [],
      chunks: [],
      usage: { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 },
      cost_usd: embeddingUsd,
      cost_breakdown: { embedding_usd: embeddingUsd, rerank_usd: 0, synthesis_usd: 0 },
      latency_ms: Date.now() - tStart,
      latency_breakdown: {
        embedding_ms: embeddingMs,
        retrieval_ms: retrievalMs,
        rerank_ms: 0,
        synthesis_ms: synthesisMs,
      },
      cache_hit: false,
      trace_id: traceId,
    };
    return buildResponse(body, 500, traceId, false);
  }
}

