CREATE TABLE IF NOT EXISTS chunks (
  id BIGSERIAL PRIMARY KEY,
  document_id BIGINT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  ord INT NOT NULL,
  content TEXT NOT NULL,
  content_tsv tsvector GENERATED ALWAYS AS (to_tsvector('simple', content)) STORED,
  embedding halfvec(3072) NOT NULL,
  tokens INT NOT NULL,
  content_checksum TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (document_id, ord)
);

CREATE INDEX IF NOT EXISTS chunks_embedding_hnsw
  ON chunks USING hnsw (embedding halfvec_cosine_ops);

CREATE INDEX IF NOT EXISTS chunks_tsv_gin
  ON chunks USING gin (content_tsv);

CREATE INDEX IF NOT EXISTS chunks_document_id
  ON chunks (document_id);

CREATE INDEX IF NOT EXISTS chunks_metadata_gin
  ON chunks USING gin (metadata jsonb_path_ops);
