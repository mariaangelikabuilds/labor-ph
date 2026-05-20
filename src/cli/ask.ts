import { config as loadEnv } from 'dotenv';
loadEnv({ path: '.env.local' });
loadEnv({ path: '.env' });
import { retrieve } from '../lib/retrieve.js';
import { refuse } from '../lib/refuse.js';
import { synthesize } from '../lib/synthesize.js';
import { closePool } from '../lib/db.js';

type ParsedArgs = {
  query: string;
  sourceTypes: string[] | undefined;
  callLlm: boolean;
};

function parseArgs(argv: string[]): ParsedArgs {
  const args = argv.slice(2);
  let query: string | undefined;
  let sourceTypes: string[] | undefined;
  let callLlm = false;

  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--source-types') {
      const next = args[i + 1];
      if (!next) {
        console.error('--source-types requires a comma-separated value');
        process.exit(1);
      }
      sourceTypes = next.split(',').map((s) => s.trim()).filter(Boolean);
      i += 1;
    } else if (a === '--call-llm') {
      callLlm = true;
    } else if (a.startsWith('--')) {
      console.error(`unknown flag: ${a}`);
      process.exit(1);
    } else if (!query) {
      query = a;
    } else {
      console.error('only one query string is supported (quote it if it has spaces)');
      process.exit(1);
    }
  }

  if (!query) {
    console.error('usage: npm run ask -- "<query>" [--source-types t1,t2] [--call-llm]');
    process.exit(1);
  }

  return { query, sourceTypes, callLlm };
}

function fmt(n: number | null, digits = 4): string {
  if (n === null) return '-';
  return n.toFixed(digits);
}

async function main() {
  const { query, sourceTypes, callLlm } = parseArgs(process.argv);

  console.log(`\n=== retrieve ===`);
  console.log(`query: ${query}`);
  if (sourceTypes) console.log(`source_types: ${sourceTypes.join(', ')}`);

  const result = await retrieve(query, { sourceTypes });
  if (result.rewrittenQuery !== result.query) {
    console.log(`rewritten: ${result.rewrittenQuery}`);
  }
  console.log(`topDistance: ${fmt(result.topDistance)}`);
  console.log(`chunks (top ${result.chunks.length}):`);
  for (let i = 0; i < result.chunks.length; i++) {
    const c = result.chunks[i];
    const cite = c.citationLabel ?? '(no label)';
    console.log(
      `  [${i + 1}] ${c.sourceType} | ${cite} | dist=${fmt(c.vectorDistance)} | bm25=${
        c.bm25Rank ?? '-'
      } | rrf=${fmt(c.rrfScore, 6)}`,
    );
    console.log(`      ${c.content.replace(/\s+/g, ' ').slice(0, 110)}`);
  }

  console.log(`\n=== refuse ===`);
  const decision = refuse(result);
  if (decision.refuse) {
    console.log(`refused: yes (${decision.reason})`);
    console.log(`copy: ${decision.refusalCopy}`);
    await closePool();
    return;
  }
  console.log(`refused: no`);

  if (!callLlm) {
    console.log(`\nskipping synthesis (pass --call-llm to run the Anthropic call).`);
    await closePool();
    return;
  }

  console.log(`\n=== synthesize ===`);
  const answer = await synthesize(query, result.chunks);
  console.log(`model: ${answer.model}`);
  console.log(
    `usage: ${answer.usage.inputTokens} in / ${answer.usage.outputTokens} out / $${answer.usage.costUsd.toFixed(
      4,
    )}`,
  );
  console.log(`citations: ${answer.citations.map((c) => c.citationLabel).join(', ') || '(none)'}`);
  console.log(`\n--- answer ---\n${answer.text}\n--- end ---\n`);

  await closePool();
}

main().catch(async (err) => {
  console.error(err);
  await closePool();
  process.exit(1);
});
