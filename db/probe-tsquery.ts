import { config as loadEnv } from 'dotenv';
loadEnv({ path: '.env.local' });
import { getPool, closePool } from '../src/lib/db.js';

async function run() {
  const q = process.argv[2] ?? 'meal break';
  const pool = getPool();
  const t1 = await pool.query(
    `SELECT websearch_to_tsquery('simple', $1)::text AS websearch,
            plainto_tsquery('simple', $1)::text AS plainto`,
    [q],
  );
  console.log(t1.rows[0]);

  const t2 = await pool.query(
    `SELECT count(*)::int AS n
     FROM chunks WHERE content_tsv @@ websearch_to_tsquery('simple', $1)`,
    [q],
  );
  console.log(`websearch matches: ${t2.rows[0].n}`);

  const t3 = await pool.query(
    `SELECT count(*)::int AS n
     FROM chunks WHERE content_tsv @@ plainto_tsquery('simple', $1)`,
    [q],
  );
  console.log(`plainto matches: ${t3.rows[0].n}`);

  await closePool();
}

run().catch(async (e) => { console.error(e); await closePool(); process.exit(1); });
