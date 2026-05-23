import { getPool } from './db';
import { embedTexts, vectorLiteral } from './embed';
import { expandQuery } from './expand-query';
import RENUMBERING_MAP from './renumbering.json' with { type: 'json' };
import type {
  RetrievalOptions,
  RetrievalResult,
  RetrievedChunk,
} from './types';

const DEFAULT_TOP_K = 6;
const DEFAULT_POOL = 30;
const RRF_K = 60;

const HYBRID_SQL = `
WITH
  q_emb AS (SELECT $1::halfvec AS v),
  q_ts  AS (SELECT to_tsquery('simple', $2) AS t),
  vector_hits AS (
    SELECT c.id,
           ROW_NUMBER() OVER (ORDER BY c.embedding <=> (SELECT v FROM q_emb)) AS rank,
           (c.embedding <=> (SELECT v FROM q_emb))::float AS dist
    FROM chunks c
    JOIN documents d ON d.id = c.document_id
    WHERE ($3::text[] IS NULL OR d.source_type = ANY($3::text[]))
    ORDER BY c.embedding <=> (SELECT v FROM q_emb)
    LIMIT $4
  ),
  bm25_hits AS (
    SELECT c.id,
           ROW_NUMBER() OVER (ORDER BY ts_rank_cd(c.content_tsv, (SELECT t FROM q_ts)) DESC) AS rank
    FROM chunks c
    JOIN documents d ON d.id = c.document_id
    WHERE c.content_tsv @@ (SELECT t FROM q_ts)
      AND ($3::text[] IS NULL OR d.source_type = ANY($3::text[]))
    ORDER BY ts_rank_cd(c.content_tsv, (SELECT t FROM q_ts)) DESC
    LIMIT $4
  ),
  fused AS (
    SELECT
      c.id,
      COALESCE(1.0 / (${RRF_K} + v.rank), 0) + COALESCE(1.0 / (${RRF_K} + b.rank), 0) AS rrf_score,
      v.dist AS vector_distance,
      b.rank AS bm25_rank
    FROM chunks c
    LEFT JOIN vector_hits v ON v.id = c.id
    LEFT JOIN bm25_hits   b ON b.id = c.id
    WHERE v.id IS NOT NULL OR b.id IS NOT NULL
  )
SELECT
  c.id::text                          AS "id",
  c.document_id::text                 AS "documentId",
  c.ord                               AS "ord",
  c.content                           AS "content",
  c.tokens                            AS "tokens",
  c.metadata->>'citation_label'       AS "citationLabel",
  d.title                             AS "sourceTitle",
  d.source_type                       AS "sourceType",
  d.source_url                        AS "sourceUrl",
  f.vector_distance                   AS "vectorDistance",
  f.bm25_rank                         AS "bm25Rank",
  f.rrf_score::float                  AS "rrfScore"
FROM fused f
JOIN chunks c    ON c.id = f.id
JOIN documents d ON d.id = c.document_id
ORDER BY f.rrf_score DESC
LIMIT $5;
`;

const RENUMBER_RE = /\bArticle\s+(\d+)/gi;

function rewriteForRenumbering(query: string): string {
  return query.replace(RENUMBER_RE, (match, n) => {
    const original = (RENUMBERING_MAP as Record<string, string>)[`Article ${n}`];
    return original ?? match;
  });
}

const STOPWORDS = new Set([
  'the', 'a', 'an', 'and', 'or', 'but', 'is', 'are', 'was', 'were', 'be', 'been', 'being',
  'have', 'has', 'had', 'do', 'does', 'did', 'will', 'would', 'should', 'could', 'can',
  'may', 'might', 'must', 'shall', 'of', 'in', 'on', 'at', 'to', 'for', 'with', 'by',
  'from', 'about', 'as', 'into', 'through', 'during', 'before', 'after', 'above', 'below',
  'up', 'down', 'under', 'over', 'how', 'what', 'when', 'where', 'why', 'who', 'whom',
  'which', 'this', 'that', 'these', 'those', 'i', 'me', 'my', 'we', 'our', 'you', 'your',
  'he', 'him', 'his', 'she', 'her', 'it', 'its', 'they', 'them', 'their', 'long', 'much',
  'many', 'some', 'any', 'all', 'each', 'every', 'no', 'not', 'so', 'than', 'then',
  'there', 'here', 'if', 'else', 'because',
  'labor', 'code', 'law', 'philippine', 'philippines',
]);

function buildOrTsQuery(text: string): string {
  const tokens = text.toLowerCase().match(/[a-z0-9]+/g) ?? [];
  const meaningful = tokens.filter((t) => t.length > 2 && !STOPWORDS.has(t));
  const pool = meaningful.length > 0 ? meaningful : tokens.filter((t) => t.length > 2);
  if (pool.length === 0) return 'invalidquerynohits';
  return Array.from(new Set(pool)).join(' | ');
}

async function retrieveSingle(
  query: string,
  topK: number,
  poolSize: number,
  sourceTypes: string[] | null,
): Promise<RetrievedChunk[]> {
  const rewrittenQuery = rewriteForRenumbering(query);
  const [vec] = await embedTexts([rewrittenQuery]);
  const vecLit = vectorLiteral(vec);
  const tsQuery = buildOrTsQuery(rewrittenQuery);

  const pool = getPool();
  const res = await pool.query<RetrievedChunk>(HYBRID_SQL, [
    vecLit,
    tsQuery,
    sourceTypes,
    poolSize,
    topK,
  ]);
  return res.rows;
}

function mergeChunks(allChunks: RetrievedChunk[][]): RetrievedChunk[] {
  const best = new Map<string, RetrievedChunk>();
  for (const chunks of allChunks) {
    for (const chunk of chunks) {
      const existing = best.get(chunk.id);
      if (!existing || chunk.rrfScore > existing.rrfScore) {
        best.set(chunk.id, chunk);
      }
    }
  }
  return Array.from(best.values()).sort((a, b) => b.rrfScore - a.rrfScore);
}

export async function retrieve(
  query: string,
  opts: RetrievalOptions = {},
): Promise<RetrievalResult> {
  if (opts.rerank) {
    console.warn('retrieve: opts.rerank=true requested but not implemented this session (see D-002)');
  }

  const topK = opts.topK ?? DEFAULT_TOP_K;
  const poolSize = opts.candidatePoolSize ?? DEFAULT_POOL;
  const sourceTypes = opts.sourceTypes && opts.sourceTypes.length > 0 ? opts.sourceTypes : null;

  const rewrittenQuery = rewriteForRenumbering(query);

  let variants = [query];
  try {
    const expanded = await expandQuery(query);
    if (expanded.variants.length > 1) {
      variants = expanded.variants;
    }
  } catch {
    // expandQuery failure is non-fatal; fall back to single-query retrieval
  }

  const allChunkSets = await Promise.all(
    variants.map((v) => retrieveSingle(v, topK, poolSize, sourceTypes)),
  );

  const chunks = variants.length === 1
    ? allChunkSets[0]
    : mergeChunks(allChunkSets).slice(0, topK);

  // Use the minimum vector distance across all returned chunks, not the RRF-top chunk's distance.
  // BM25 can boost a chunk to the RRF top despite high semantic distance; the refusal check
  // should ask "is there ANY semantically close chunk" rather than "is the BM25-top chunk close."
  const minVectorDistance = chunks.reduce<number | null>((best, c) => {
    if (c.vectorDistance === null) return best;
    return best === null || c.vectorDistance < best ? c.vectorDistance : best;
  }, null);

  return {
    query,
    rewrittenQuery,
    chunks,
    topDistance: minVectorDistance,
  };
}
