import { config as loadEnv } from 'dotenv';
loadEnv({ path: '.env.local' });
loadEnv({ path: '.env' });
import { getPool, closePool } from '../src/lib/db.js';

async function run() {
  const pool = getPool();
  await pool.query('TRUNCATE chunks, documents RESTART IDENTITY CASCADE');
  console.log('truncated chunks + documents, restarted identity');
  await closePool();
}

run().catch(async (err) => {
  console.error(err);
  await closePool();
  process.exit(1);
});
