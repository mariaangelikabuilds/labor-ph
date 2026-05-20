import { config as loadEnv } from 'dotenv';
loadEnv({ path: '.env.local' });
loadEnv({ path: '.env' });
import { getPool, closePool } from '../src/lib/db.js';

async function run() {
  const pool = getPool();
  const c0 = await pool.query<{ content: string }>(
    "SELECT content FROM chunks WHERE ord = 0 LIMIT 1",
  );
  console.log('=== chunk 0 full content ===');
  console.log(c0.rows[0].content);
  console.log('=== chunk 0 length:', c0.rows[0].content.length, 'chars ===');

  const distinct = await pool.query<{ label: string; n: number }>(`
    SELECT metadata->>'citation_label' AS label, count(*)::int AS n
    FROM chunks
    WHERE metadata->>'citation_label' IS NOT NULL
    GROUP BY label
    ORDER BY MIN(ord)
    LIMIT 15
  `);
  console.log('=== first 15 distinct citation labels by chunk order ===');
  console.table(distinct.rows);

  await closePool();
}

run().catch(async (err) => {
  console.error(err);
  await closePool();
  process.exit(1);
});
