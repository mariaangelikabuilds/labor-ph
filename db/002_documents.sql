CREATE TABLE IF NOT EXISTS documents (
  id BIGSERIAL PRIMARY KEY,
  source_url TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  source_type TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}',
  content_checksum TEXT NOT NULL,
  fetched_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_indexed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS documents_source_type ON documents (source_type);
CREATE INDEX IF NOT EXISTS documents_metadata_gin ON documents USING gin (metadata jsonb_path_ops);
