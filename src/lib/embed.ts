import OpenAI from 'openai';

const MODEL = 'text-embedding-3-large';
const BATCH = 8;
const MAX_RETRIES = 3;

let client: OpenAI | null = null;

function getClient(): OpenAI {
  if (client) return client;
  const key = process.env.OPENAI_API_KEY;
  if (!key) throw new Error('OPENAI_API_KEY is not set');
  client = new OpenAI({ apiKey: key });
  return client;
}

function isRetryable(err: unknown): boolean {
  const status = (err as { status?: number })?.status;
  if (status === 429) return true;
  if (status && status >= 500 && status < 600) return true;
  const code = (err as { code?: string })?.code;
  if (code && ['ECONNRESET', 'ETIMEDOUT', 'ECONNREFUSED', 'EAI_AGAIN'].includes(code)) return true;
  return false;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function embedBatch(inputs: string[]): Promise<number[][]> {
  let attempt = 0;
  while (true) {
    try {
      const res = await getClient().embeddings.create({ model: MODEL, input: inputs });
      return res.data.map((d) => d.embedding);
    } catch (err) {
      attempt += 1;
      if (attempt > MAX_RETRIES || !isRetryable(err)) throw err;
      const backoffMs = 1000 * Math.pow(2, attempt - 1);
      const jitter = Math.floor(Math.random() * 500) - 250;
      const wait = Math.max(0, backoffMs + jitter);
      console.warn(`embed: retry ${attempt}/${MAX_RETRIES} after ${wait}ms (${(err as Error).message})`);
      await sleep(wait);
    }
  }
}

export async function embedTexts(texts: string[]): Promise<number[][]> {
  const out: number[][] = [];
  for (let i = 0; i < texts.length; i += BATCH) {
    const slice = texts.slice(i, i + BATCH);
    const vectors = await embedBatch(slice);
    out.push(...vectors);
  }
  return out;
}

export function vectorLiteral(vec: number[]): string {
  return `[${vec.join(',')}]`;
}
