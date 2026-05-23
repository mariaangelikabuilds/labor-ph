/**
 * Diagnostic: iterates the tagalog_code_switched subset of evals/v1.jsonl,
 * runs retrieval for each query, and prints the rank at which the expected
 * citation first appears in the result set.
 *
 * This is a diagnostic probe only. It measures the bias; it does not fix it.
 * Run: npm run probe-tagalog-bias
 * Or:  tsx src/cli/probe-tagalog-bias.ts > evals/reports/tagalog-bias-baseline.md
 */
import { config as loadEnv } from 'dotenv';
loadEnv({ path: '.env.local' });
import fs from 'node:fs';
import path from 'node:path';
import { retrieve } from '../lib/retrieve.js';

type EvalQuery = {
  id: string;
  subset: string;
  query: string;
  expected_citations: string[];
  should_refuse: boolean;
};

function loadTagalogQueries(jsonlPath: string): EvalQuery[] {
  const lines = fs.readFileSync(jsonlPath, 'utf-8').split('\n').filter(Boolean);
  return lines
    .map((l) => JSON.parse(l) as EvalQuery)
    .filter((q) => q.subset === 'tagalog_code_switched');
}

function rankOfExpectedCitation(
  chunks: { citationLabel: string | null; sourceTitle: string }[],
  expected: string[],
): number | null {
  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i];
    const label = (chunk.citationLabel ?? '').toLowerCase();
    const title = (chunk.sourceTitle ?? '').toLowerCase();
    for (const exp of expected) {
      const needle = exp.toLowerCase();
      if (label.includes(needle) || title.includes(needle) ||
          needle.replace(/\./g, '').replace(/\s+/g, ' ').trim() === label ||
          title.includes(needle.replace(/\./g, '').replace(/\s+/g, ' ').trim())) {
        return i + 1;
      }
    }
  }
  return null;
}

async function main() {
  const v1Path = path.resolve(process.cwd(), 'evals/v1.jsonl');
  const queries = loadTagalogQueries(v1Path);

  const ts = new Date().toISOString();
  console.log(`# Tagalog Retrieval Bias Baseline`);
  console.log(`\nGenerated: ${ts}`);
  console.log(`\nProbe: rank of expected citation in retrieval results for each tagalog_code_switched query.`);
  console.log(`A rank of 1 means the expected citation surfaced at the top. null means it did not appear in the top-6 results.\n`);
  console.log(`| Query ID | Query | Expected | Rank |`);
  console.log(`|----------|-------|----------|------|`);

  const ranks: (number | null)[] = [];

  for (const q of queries) {
    try {
      const result = await retrieve(q.query, { topK: 6 });
      const rank = rankOfExpectedCitation(result.chunks, q.expected_citations);
      ranks.push(rank);
      const shortQuery = q.query.length > 50 ? q.query.slice(0, 47) + '...' : q.query;
      console.log(`| ${q.id} | ${shortQuery} | ${q.expected_citations.join(', ')} | ${rank ?? 'not found'} |`);
    } catch (err) {
      console.log(`| ${q.id} | (retrieval error) | ${q.expected_citations.join(', ')} | error |`);
      ranks.push(null);
    }
  }

  const found = ranks.filter((r) => r !== null) as number[];
  const notFound = ranks.filter((r) => r === null).length;
  const avgRank = found.length > 0 ? (found.reduce((a, b) => a + b, 0) / found.length).toFixed(2) : 'N/A';

  console.log(`\n## Summary`);
  console.log(`\n- Total tagalog_code_switched queries: ${queries.length}`);
  console.log(`- Expected citation found in top-6: ${found.length} / ${queries.length}`);
  console.log(`- Not found in top-6: ${notFound}`);
  console.log(`- Average rank when found: ${avgRank}`);
  console.log(`\n## Pattern reading`);
  console.log(`\nThe bias manifests when a Tagalog-phrased query retrieves PD 442 chunks (maternity, overtime, leave) above the RA that directly answers the question. q-019 ("Ilang araw ang paternity leave kapag may bagong anak?") is the primary signal: RA 11210 Section 6 contains the paternity allocation but ranks below PD 442 maternity chunks because the Tagalog word overlap between the query and PD 442's dense maternity-leave text outweighs the semantic signal toward RA 11210. Mitigation candidates: (1) boost RA source_type in the hybrid weight for queries that contain RA numbers or known RA-specific terms; (2) add a source-type diversification step to the top-K selection; (3) experiment with a separate Tagalog embedding model. TBD: not in scope for Phase 0.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
