import { config as loadEnv } from 'dotenv';
loadEnv({ path: '.env.local' });
loadEnv({ path: '.env' });
import { getPool, closePool } from '../src/lib/db.js';
import { embedTexts, vectorLiteral } from '../src/lib/embed.js';

async function run() {
  const pool = getPool();

  console.log('\n=== source_type distribution ===');
  const dist = await pool.query(
    `SELECT source_type, count(*)::int AS n_docs,
            (SELECT count(*)::int FROM chunks c
             WHERE c.document_id IN (SELECT id FROM documents d2 WHERE d2.source_type = d.source_type)) AS n_chunks
     FROM documents d
     GROUP BY source_type
     ORDER BY source_type`,
  );
  console.table(dist.rows);

  for (const q of ['paternity leave', 'Article 297', 'maternity leave']) {
    console.log(`\n=== top-5 vector ranking: "${q}" ===`);
    const [vec] = await embedTexts([q]);
    const r = await pool.query(
      `SELECT d.title AS source,
              c.metadata->>'citation_label' AS cite,
              (c.embedding <=> $1::halfvec)::numeric(10,4) AS dist,
              left(c.content, 80) AS preview
       FROM chunks c JOIN documents d ON d.id = c.document_id
       ORDER BY c.embedding <=> $1::halfvec
       LIMIT 5`,
      [vectorLiteral(vec)],
    );
    console.table(r.rows);
  }

  console.log(`\n=== tsvector 'maternity:*' matches ===`);
  const tsv = await pool.query(
    `SELECT d.title AS source, c.ord, c.metadata->>'citation_label' AS cite, left(c.content, 80) AS preview
     FROM chunks c JOIN documents d ON d.id = c.document_id
     WHERE c.content_tsv @@ to_tsquery('simple', 'maternity:*')
     ORDER BY d.id, c.ord
     LIMIT 5`,
  );
  console.table(tsv.rows);

  await closePool();
}

run().catch(async (err) => {
  console.error(err);
  await closePool();
  process.exit(1);
});
