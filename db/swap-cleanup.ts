import { config as loadEnv } from 'dotenv';
loadEnv({ path: '.env.local' });
loadEnv({ path: '.env' });
import { getPool, closePool } from '../src/lib/db.js';

async function main() {
  const pool = getPool();

  const found = await pool.query<{
    id: string;
    source_url: string;
    title: string;
    chunk_count: string;
  }>(
    `SELECT d.id, d.source_url, d.title, COUNT(c.id)::text AS chunk_count
       FROM documents d
       LEFT JOIN chunks c ON c.document_id = d.id
      WHERE d.source_url LIKE '%officialgazette%'
        AND (
          d.source_url LIKE '%11210%'
          OR d.source_url LIKE '%8972%'
          OR d.source_url LIKE '%7641%'
        )
      GROUP BY d.id, d.source_url, d.title
      ORDER BY d.id`,
  );

  if (found.rowCount === 0) {
    console.log('no matching officialgazette rows for RA 11210/8972/7641 — nothing to clean');
    await closePool();
    return;
  }

  console.log(`found ${found.rowCount} matching document(s):`);
  for (const row of found.rows) {
    console.log(`  [${row.id}] ${row.title} (${row.chunk_count} chunks)`);
    console.log(`         ${row.source_url}`);
  }

  const ids = found.rows.map((r) => r.id);
  const del = await pool.query('DELETE FROM documents WHERE id = ANY($1::bigint[])', [ids]);
  console.log(`deleted ${del.rowCount} document row(s); chunks cascaded`);

  await closePool();
}

main().catch(async (err) => {
  console.error(err);
  await closePool();
  process.exit(1);
});
