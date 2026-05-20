import { config as loadEnv } from 'dotenv';
loadEnv({ path: '.env.local' });
import { getPool, closePool } from '../src/lib/db.js';

const checks: { query: string; substrings: string[]; doc: string }[] = [
  { query: 'q-001 paternity', substrings: ['paternity', 'seven', '(7) days'], doc: '%republic-act-no-11210%' },
  { query: 'q-002 13th month', substrings: ['13th-MONTH', '13th month', 'rank-and-file'], doc: '%presidential-decree-no-851%' },
  { query: 'q-008 maternity', substrings: ['105 days', 'maternity'], doc: '%republic-act-no-11210%' },
  { query: 'q-011 solo parent', substrings: ['solo parent', 'seven (7)'], doc: '%republic-act-no-8972%' },
];

async function run() {
  const pool = getPool();
  console.log('=== documents present ===');
  const docs = await pool.query(`SELECT id, source_type, title FROM documents ORDER BY id`);
  console.table(docs.rows);

  for (const c of checks) {
    console.log(`\n--- ${c.query} (doc: ${c.doc}) ---`);
    for (const sub of c.substrings) {
      const r = await pool.query(
        `SELECT count(*)::int AS n
         FROM chunks c JOIN documents d ON d.id = c.document_id
         WHERE d.source_url ILIKE $1 AND c.content ILIKE $2`,
        [c.doc, `%${sub}%`],
      );
      console.log(`  "${sub}": ${r.rows[0].n} chunk(s)`);
    }
    const labels = await pool.query(
      `SELECT DISTINCT c.metadata->>'citation_label' AS label
       FROM chunks c JOIN documents d ON d.id = c.document_id
       WHERE d.source_url ILIKE $1`,
      [c.doc],
    );
    console.log(`  distinct citation_labels:`, labels.rows.map((r) => r.label));
  }

  await closePool();
}

run().catch(async (err) => {
  console.error(err);
  await closePool();
  process.exit(1);
});
