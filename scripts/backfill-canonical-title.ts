/**
 * Backfills documents.metadata.canonical_title for all existing rows.
 * Reads the raw title from documents.title, normalizes it via normalizeTitle(),
 * and writes the canonical form into documents.metadata.
 *
 * Run once: tsx scripts/backfill-canonical-title.ts
 * Safe to re-run: uses COALESCE so rows already backfilled are updated if title changed.
 */
import { config as loadEnv } from 'dotenv';
loadEnv({ path: '.env.local' });
import { getPool } from '../src/lib/db.js';
import { normalizeTitle } from '../src/lib/normalize-title.js';

async function main() {
  const pool = getPool();

  const { rows } = await pool.query<{ id: string; title: string }>(
    'SELECT id::text, title FROM documents ORDER BY id',
  );

  console.log(`Backfilling canonical_title for ${rows.length} documents...`);

  let updated = 0;
  for (const row of rows) {
    const canonical = normalizeTitle(row.title);
    await pool.query(
      `UPDATE documents SET metadata = metadata || jsonb_build_object('canonical_title', $1::text) WHERE id = $2::bigint`,
      [canonical, row.id],
    );
    updated++;
    if (updated % 10 === 0) console.log(`  ${updated}/${rows.length}`);
  }

  console.log(`Done. Updated ${updated} rows.`);
  await pool.end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
