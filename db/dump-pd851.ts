import { config as loadEnv } from 'dotenv';
loadEnv({ path: '.env.local' });
import { getPool, closePool } from '../src/lib/db.js';
async function main() {
  const pool = getPool();
  const r = await pool.query("SELECT c.ord, c.metadata->>'citation_label' AS cite, c.content FROM chunks c JOIN documents d ON d.id=c.document_id WHERE d.source_url ILIKE '%presidential-decree-no-851%' ORDER BY c.ord");
  for (const row of r.rows) console.log(`--- ord ${row.ord} | ${row.cite} ---\n${row.content}\n`);
  await closePool();
}
main();
