import { config as loadEnv } from 'dotenv';
loadEnv({ path: '.env.local' });
loadEnv({ path: '.env' });
import { getPool, closePool } from '../src/lib/db.js';

async function main() {
  const pool = getPool();

  const labelSummary = await pool.query<{
    title: string;
    label: string | null;
    n: string;
  }>(
    `SELECT d.title, c.metadata->>'citation_label' AS label, COUNT(*)::text AS n
       FROM chunks c
       JOIN documents d ON d.id = c.document_id
      WHERE d.source_url LIKE '%lawphil%'
      GROUP BY d.title, label
      ORDER BY d.title, label NULLS LAST`,
  );

  console.log('--- citation labels per document ---');
  for (const r of labelSummary.rows) {
    console.log(`  ${r.title.padEnd(28)} ${(r.label ?? '<null>').padEnd(18)} ${r.n}`);
  }

  const totals = await pool.query<{
    title: string;
    chunks: string;
    chars: string;
    null_labels: string;
    origin: string | null;
  }>(
    `SELECT d.title,
            COUNT(c.id)::text AS chunks,
            COALESCE(SUM(LENGTH(c.content)), 0)::text AS chars,
            COUNT(*) FILTER (WHERE c.metadata->>'citation_label' IS NULL)::text AS null_labels,
            d.metadata->>'source_origin' AS origin
       FROM documents d
       LEFT JOIN chunks c ON c.document_id = d.id
      WHERE d.source_url LIKE '%lawphil%'
      GROUP BY d.title, origin
      ORDER BY d.title`,
  );

  console.log('\n--- per-document totals ---');
  for (const r of totals.rows) {
    console.log(
      `  ${r.title.padEnd(28)} chunks=${r.chunks.padStart(3)}  chars=${r.chars.padStart(6)}  null_labels=${r.null_labels.padStart(3)}  origin=${r.origin}`,
    );
  }

  const paternity = await pool.query<{ title: string; preview: string }>(
    `SELECT d.title, LEFT(c.content, 200) AS preview
       FROM chunks c
       JOIN documents d ON d.id = c.document_id
      WHERE d.source_url LIKE '%lawphil%11210%'
        AND c.content ILIKE '%paternity%'
      ORDER BY c.ord
      LIMIT 3`,
  );

  console.log('\n--- RA 11210 chunks containing "paternity" ---');
  if (paternity.rowCount === 0) {
    console.log('  none found (q-019 will likely still fail)');
  } else {
    for (const r of paternity.rows) {
      console.log(`  ${r.preview.replace(/\s+/g, ' ')}...`);
    }
  }

  await closePool();
}

main().catch(async (err) => {
  console.error(err);
  await closePool();
  process.exit(1);
});
