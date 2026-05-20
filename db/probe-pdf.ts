import { spawn } from 'node:child_process';
import { PDFParse } from 'pdf-parse';

function curl(url: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const child = spawn('curl', ['-s', '-L', '-A', 'Mozilla/5.0 (compatible; labor-ph-ingest/0.1)', url]);
    const chunks: Buffer[] = [];
    child.stdout.on('data', (c) => chunks.push(c));
    child.on('close', (code) => {
      if (code !== 0) reject(new Error(`curl exit ${code}`));
      else resolve(Buffer.concat(chunks));
    });
  });
}

async function run() {
  const url = process.argv[2];
  console.log(`fetching ${url}`);
  const bytes = await curl(url);
  console.log(`PDF size: ${bytes.length} bytes`);

  const parser = new PDFParse({ data: new Uint8Array(bytes) });
  try {
    const info = await parser.getInfo();
    console.log(`pages: ${(info as { numPages?: number }).numPages}, info:`, info.info ?? {});

    const text = await parser.getText();
    console.log(`text result keys:`, Object.keys(text));
    console.log(`total text length: ${text.text?.length ?? 0}`);
    if (text.pages) {
      console.log(`pages array length: ${text.pages.length}`);
      for (let i = 0; i < Math.min(3, text.pages.length); i++) {
        const p = text.pages[i];
        console.log(`  page ${i + 1}: ${p.text?.length ?? 0} chars`);
        if (p.text) console.log(`    preview: ${p.text.slice(0, 120)}`);
      }
    }
    console.log(`first 400 of joined text: ${(text.text ?? '').slice(0, 400)}`);
  } finally {
    await parser.destroy();
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
