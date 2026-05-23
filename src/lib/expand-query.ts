import Anthropic from '@anthropic-ai/sdk';

const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY! });

const HAIKU_MODEL = 'claude-haiku-4-5-20251001';

const HAIKU_INPUT_PRICE_PER_MTOK = 0.80;
const HAIKU_OUTPUT_PRICE_PER_MTOK = 4.00;

const SYSTEM_PROMPT =
  'You are a query expansion assistant for a Philippine labor law retrieval system. ' +
  'When given a short or ambiguous query, produce 2 alternative phrasings that cover ' +
  'different ways a Filipino worker or HR manager might ask the same question. ' +
  'Return exactly 2 lines, one variant per line, no numbering, no explanations. ' +
  'Keep variants in the same language as the input (Tagalog queries get Tagalog variants).';

export const SHORT_QUERY_TOKEN_THRESHOLD = 3;

export type ExpandResult = {
  variants: string[];
  cost_usd: number;
  latency_ms: number;
};

export async function expandQuery(raw: string): Promise<ExpandResult> {
  const tokenCount = raw.trim().split(/\s+/).length;
  if (tokenCount > SHORT_QUERY_TOKEN_THRESHOLD) {
    return { variants: [raw], cost_usd: 0, latency_ms: 0 };
  }

  const tStart = Date.now();
  const response = await client.messages.create({
    model: HAIKU_MODEL,
    max_tokens: 200,
    temperature: 0,
    system: SYSTEM_PROMPT,
    messages: [{ role: 'user', content: `Expand this Philippine labor law query: "${raw}"` }],
  });

  const latency_ms = Date.now() - tStart;
  const text = response.content[0].type === 'text' ? response.content[0].text : '';
  const newVariants = text
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && l.length < 500)
    .slice(0, 2);

  const cost_usd =
    (response.usage.input_tokens / 1_000_000) * HAIKU_INPUT_PRICE_PER_MTOK +
    (response.usage.output_tokens / 1_000_000) * HAIKU_OUTPUT_PRICE_PER_MTOK;

  return {
    variants: [raw, ...newVariants],
    cost_usd,
    latency_ms,
  };
}
