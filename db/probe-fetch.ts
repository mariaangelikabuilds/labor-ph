import { config as loadEnv } from 'dotenv';
loadEnv({ path: '.env.local' });
import { fetchDocument } from '../src/lib/fetch-source.js';

async function run() {
  const url = process.argv[2];
  if (!url) {
    console.error('usage: tsx db/probe-fetch.ts <url>');
    process.exit(1);
  }
  console.log(`probing ${url}`);
  const d = await fetchDocument(url);
  console.log(`title: ${d.title}`);
  console.log(`bodyText length: ${d.bodyText.length}`);
  console.log(`first 300 chars: ${d.bodyText.slice(0, 300)}`);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
