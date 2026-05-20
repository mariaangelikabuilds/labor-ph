\echo === 1. document row ===
SELECT id, source_type, title, length(content_checksum) AS cks_len, last_indexed_at
FROM documents;

\echo === 2. chunk token shape ===
SELECT count(*) AS n, avg(tokens)::int AS avg_tok,
       min(tokens) AS min_tok, max(tokens) AS max_tok
FROM chunks;

\echo === 3. first three chunks ===
SELECT ord, metadata->>'citation_label' AS cite, left(content, 100) AS preview
FROM chunks ORDER BY ord LIMIT 3;

\echo === 4a. embedding storage type ===
SELECT pg_typeof(embedding)::text FROM chunks LIMIT 1;

\echo === 4b. chunk indexes ===
SELECT indexname FROM pg_indexes WHERE tablename = 'chunks' ORDER BY indexname;

\echo === 5. vector nearest-neighbour sanity ===
WITH q AS (SELECT embedding FROM chunks WHERE ord = 0 LIMIT 1)
SELECT c.ord, left(c.content, 80) AS preview,
       (c.embedding <=> q.embedding)::numeric(10,6) AS dist
FROM chunks c, q
ORDER BY c.embedding <=> q.embedding
LIMIT 5;

\echo === 6a. tsvector prefix match (employee:*) ===
SELECT count(*) FROM chunks WHERE content_tsv @@ to_tsquery('simple', 'employee:*');

\echo === 6b. tsvector identifier tokens (pd & 442) ===
SELECT count(*) FROM chunks WHERE content_tsv @@ to_tsquery('simple', 'pd & 442');

\echo === extra: citation labels distribution ===
SELECT
  count(*) FILTER (WHERE metadata->>'citation_label' IS NOT NULL) AS with_label,
  count(*) FILTER (WHERE metadata->>'citation_label' IS NULL) AS without_label,
  count(DISTINCT metadata->>'citation_label') AS distinct_labels
FROM chunks;
