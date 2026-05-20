import { config as loadEnv } from 'dotenv';
loadEnv({ path: '.env.local' });
loadEnv({ path: '.env' });
import { getPool, closePool } from '../src/lib/db.js';

type Query = { label: string; sql: string };

const queries: Query[] = [
  {
    label: '1. document row',
    sql: `SELECT id, source_type, title, length(content_checksum) AS cks_len, last_indexed_at
          FROM documents`,
  },
  {
    label: '2. chunk token shape',
    sql: `SELECT count(*)::int AS n, avg(tokens)::int AS avg_tok,
                 min(tokens) AS min_tok, max(tokens) AS max_tok
          FROM chunks`,
  },
  {
    label: '3. first three chunks',
    sql: `SELECT ord, metadata->>'citation_label' AS cite, left(content, 100) AS preview
          FROM chunks ORDER BY ord LIMIT 3`,
  },
  {
    label: '4a. embedding storage type',
    sql: `SELECT pg_typeof(embedding)::text AS type FROM chunks LIMIT 1`,
  },
  {
    label: '4b. chunk indexes',
    sql: `SELECT indexname FROM pg_indexes WHERE tablename = 'chunks' ORDER BY indexname`,
  },
  {
    label: '5. vector nearest-neighbour sanity',
    sql: `WITH q AS (SELECT embedding FROM chunks WHERE ord = 0 LIMIT 1)
          SELECT c.ord, left(c.content, 80) AS preview,
                 (c.embedding <=> q.embedding)::numeric(10,6) AS dist
          FROM chunks c, q
          ORDER BY c.embedding <=> q.embedding
          LIMIT 5`,
  },
  {
    label: '6a. tsvector prefix match (employee:*)',
    sql: `SELECT count(*)::int AS n FROM chunks WHERE content_tsv @@ to_tsquery('simple', 'employee:*')`,
  },
  {
    label: "6b. tsvector identifier tokens (pd & 442)",
    sql: `SELECT count(*)::int AS n FROM chunks WHERE content_tsv @@ to_tsquery('simple', 'pd & 442')`,
  },
  {
    label: 'citation labels distribution',
    sql: `SELECT
            count(*) FILTER (WHERE metadata->>'citation_label' IS NOT NULL)::int AS with_label,
            count(*) FILTER (WHERE metadata->>'citation_label' IS NULL)::int AS without_label,
            count(DISTINCT metadata->>'citation_label')::int AS distinct_labels
          FROM chunks`,
  },
];

async function run() {
  const pool = getPool();
  for (const q of queries) {
    console.log(`\n=== ${q.label} ===`);
    const res = await pool.query(q.sql);
    if (res.rows.length === 0) {
      console.log('(no rows)');
    } else {
      console.table(res.rows);
    }
  }
  await closePool();
}

run().catch((err) => {
  console.error(err);
  closePool().then(() => process.exit(1));
});
