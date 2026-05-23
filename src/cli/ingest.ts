import { config as loadEnv } from 'dotenv';
loadEnv({ path: '.env.local' });
loadEnv({ path: '.env' });
import { getPool, closePool } from '../lib/db.js';
import { fetchDocument } from '../lib/fetch-source.js';
import { chunkText } from '../lib/chunk.js';
import { embedTexts, vectorLiteral } from '../lib/embed.js';
import { sha256Hex } from '../lib/checksum.js';

function inferSourceType(url: string): string {
  const lower = url.toLowerCase();
  if (lower.includes('lawphil.net/statutes/repacts/')) return 'ra';
  if (lower.includes('lawphil.net/statutes/presdecs/')) return 'pd';
  if (lower.includes('presidential-decree-no-442')) return 'labor_code';
  if (lower.includes('presidential-decree')) return 'pd';
  if (lower.includes('republic-act')) return 'ra';
  if (lower.includes('department-order')) return 'do';
  if (lower.includes('rmc') || lower.includes('revenue-memorandum-circular')) return 'rmc';
  return 'unknown';
}

function inferSourceOrigin(url: string): string {
  const lower = url.toLowerCase();
  if (lower.includes('lawphil.net')) return 'lawphil';
  if (lower.includes('officialgazette.gov.ph')) return 'officialgazette';
  if (lower.includes('dole.gov.ph')) return 'dole';
  return 'unknown';
}

function requireEnv(name: string): string {
  const v = process.env[name];
  if (!v) {
    console.error(`${name} is not set. Add it to cs1-labor-ph/.env.local.`);
    process.exit(1);
  }
  return v;
}

async function main() {
  requireEnv('DATABASE_URL');
  requireEnv('OPENAI_API_KEY');

  const url = process.argv[2];
  if (!url) {
    console.error('usage: npm run ingest -- <url>');
    process.exit(1);
  }

  const t0 = Date.now();
  console.log(`fetching ${url}`);
  const fetched = await fetchDocument(url);
  const documentChecksum = sha256Hex(fetched.rawBytes);
  const sourceType = inferSourceType(url);
  const sourceOrigin = inferSourceOrigin(url);
  const documentMetadata = { source_origin: sourceOrigin };

  const pool = getPool();
  const existing = await pool.query<{ id: string; content_checksum: string }>(
    'SELECT id, content_checksum FROM documents WHERE source_url = $1',
    [url],
  );
  if (existing.rowCount && existing.rows[0].content_checksum === documentChecksum) {
    console.log(`unchanged, skipping (document ${existing.rows[0].id})`);
    await closePool();
    return;
  }

  let documentId: string;
  if (existing.rowCount) {
    const r = await pool.query<{ id: string }>(
      `UPDATE documents
         SET title = $1, source_type = $2, content_checksum = $3,
             metadata = metadata || $4::jsonb,
             fetched_at = NOW(), last_indexed_at = NULL
       WHERE source_url = $5
       RETURNING id`,
      [fetched.title, sourceType, documentChecksum, documentMetadata, url],
    );
    documentId = r.rows[0].id;
    await pool.query('DELETE FROM chunks WHERE document_id = $1', [documentId]);
  } else {
    const r = await pool.query<{ id: string }>(
      `INSERT INTO documents (source_url, title, source_type, content_checksum, metadata)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id`,
      [url, fetched.title, sourceType, documentChecksum, documentMetadata],
    );
    documentId = r.rows[0].id;
  }

  const chunks = chunkText(fetched.bodyText);
  if (chunks.length === 0) {
    console.error('chunker produced 0 chunks; aborting');
    await pool.query('DELETE FROM documents WHERE id = $1', [documentId]);
    await closePool();
    process.exit(1);
  }

  console.log(`chunked into ${chunks.length} pieces, embedding`);
  const vectors = await embedTexts(chunks.map((c) => c.content));
  if (vectors.length !== chunks.length) {
    throw new Error(`vector count ${vectors.length} != chunk count ${chunks.length}`);
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    for (let i = 0; i < chunks.length; i++) {
      const c = chunks[i];
      const chunkChecksum = sha256Hex(c.content);
      const metadata = c.citationLabel ? { citation_label: c.citationLabel } : {};
      await client.query(
        `INSERT INTO chunks
           (document_id, ord, content, embedding, tokens, content_checksum, metadata)
         VALUES ($1, $2, $3, $4::halfvec, $5, $6, $7)`,
        [documentId, c.ord, c.content, vectorLiteral(vectors[i]), c.tokens, chunkChecksum, metadata],
      );
    }
    await client.query(
      'UPDATE documents SET last_indexed_at = NOW() WHERE id = $1',
      [documentId],
    );
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }

  const totalTokens = chunks.reduce((sum, c) => sum + c.tokens, 0);
  const elapsedSec = ((Date.now() - t0) / 1000).toFixed(1);
  const estCost = (totalTokens / 1_000_000) * 0.13;
  console.log(
    `[doc ${documentId}] ${fetched.title} | ${chunks.length} chunks | ${totalTokens} tokens | ${elapsedSec}s | ~$${estCost.toFixed(4)}`,
  );

  await closePool();
}

main().catch(async (err) => {
  console.error(err);
  await closePool();
  process.exit(1);
});
