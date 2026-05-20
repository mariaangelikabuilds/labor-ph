import { config as loadEnv } from 'dotenv';
loadEnv({ path: '.env.local' });
loadEnv({ path: '.env' });
import { getPool, closePool } from '../src/lib/db.js';

const TARGETS = [
  'Article 281', 'Article 282', 'Article 283', 'Article 284', 'Article 285', 'Article 286', 'Article 287',
];

async function run() {
  const pool = getPool();
  for (const t of TARGETS) {
    const r = await pool.query<{ n: string; sample_ord: number }>(
      `SELECT count(*)::text AS n, min(ord) AS sample_ord
       FROM chunks
       WHERE metadata->>'citation_label' = $1`,
      [t],
    );
    const n = r.rows[0].n;
    if (n === '0') {
      console.log(`MISS  ${t}`);
    } else {
      const c = await pool.query<{ content: string }>(
        `SELECT left(content, 250) AS content FROM chunks
         WHERE metadata->>'citation_label' = $1 ORDER BY ord LIMIT 1`,
        [t],
      );
      console.log(`HIT   ${t}  (n=${n})`);
      console.log(`      ${c.rows[0].content.replace(/\n+/g, ' ').slice(0, 220)}`);
    }
  }
  await closePool();
}

run().catch(async (err) => {
  console.error(err);
  await closePool();
  process.exit(1);
});
