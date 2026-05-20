import Anthropic from '@anthropic-ai/sdk';
import type {
  Citation,
  RetrievedChunk,
  SynthesisOptions,
  SynthesisResult,
} from './types';

const DEFAULT_MODEL = 'claude-sonnet-4-6';
const DEFAULT_MAX_TOKENS = 800;

const PRICE_INPUT_PER_MTOK = 3.0;
const PRICE_OUTPUT_PER_MTOK = 15.0;

const SYSTEM_PROMPT = `You are a retrieval-augmented Q&A system for Philippine labor law.

Rules:
1. Answer ONLY using the retrieved sections below. Do NOT use outside knowledge.
2. After every factual claim, append the citation in brackets, e.g. [Article 87] or [Section 1].
   Use the exact citation_label provided in the <retrieved> block.
3. If the retrieved sections do not contain enough information, say so plainly. Do not guess.
4. Do not give legal advice. State what the law says; let the reader interpret.
5. End every response with a footer line, on its own line, verbatim:
   "This is retrieval over the official text. For legal advice, consult a lawyer."`;

let client: Anthropic | null = null;

function getClient(): Anthropic {
  if (client) return client;
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) throw new Error('ANTHROPIC_API_KEY is not set');
  client = new Anthropic({ apiKey: key });
  return client;
}

function buildUserPrompt(query: string, chunks: RetrievedChunk[]): string {
  const blocks = chunks
    .map((c, i) => {
      const cite = c.citationLabel ?? 'unlabeled';
      return `<chunk index="${i + 1}" citation="${cite}" source="${c.sourceTitle}">\n${c.content}\n</chunk>`;
    })
    .join('\n\n');
  return `<retrieved>\n${blocks}\n</retrieved>\n\nUser question: ${query}`;
}

const EXCERPT_MAX = 400;

function buildExcerpt(content: string): string {
  const trimmed = content.replace(/\s+/g, ' ').trim();
  if (trimmed.length <= EXCERPT_MAX) return trimmed;
  return trimmed.slice(0, EXCERPT_MAX - 1) + '…';
}

function parseCitations(text: string, chunks: RetrievedChunk[]): Citation[] {
  const labelToChunk = new Map<string, RetrievedChunk>();
  for (const c of chunks) {
    if (c.citationLabel) labelToChunk.set(c.citationLabel, c);
  }

  const found = new Set<string>();
  const out: Citation[] = [];
  const re = /\[([^\]]+)\]/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    const label = m[1].trim();
    if (found.has(label)) continue;
    const chunk = labelToChunk.get(label);
    if (!chunk) continue;
    found.add(label);
    out.push({
      citationLabel: label,
      sourceTitle: chunk.sourceTitle,
      sourceType: chunk.sourceType,
      sourceUrl: chunk.sourceUrl,
      chunkId: chunk.id,
      excerpt: buildExcerpt(chunk.content),
    });
  }
  return out;
}

function computeCostUsd(inputTokens: number, outputTokens: number): number {
  return (
    (inputTokens * PRICE_INPUT_PER_MTOK) / 1_000_000 +
    (outputTokens * PRICE_OUTPUT_PER_MTOK) / 1_000_000
  );
}

export async function synthesize(
  query: string,
  chunks: RetrievedChunk[],
  opts: SynthesisOptions = {},
): Promise<SynthesisResult> {
  if (chunks.length === 0) {
    throw new Error('synthesize: chunks is empty; refuse() should have caught this');
  }

  const model = opts.model ?? DEFAULT_MODEL;
  const maxTokens = opts.maxTokens ?? DEFAULT_MAX_TOKENS;

  const userPrompt = buildUserPrompt(query, chunks);

  const res = await getClient().messages.create({
    model,
    max_tokens: maxTokens,
    temperature: 0,
    system: SYSTEM_PROMPT,
    messages: [{ role: 'user', content: userPrompt }],
  });

  const textBlock = res.content.find((b) => b.type === 'text');
  const text = textBlock && textBlock.type === 'text' ? textBlock.text : '';

  const citations = parseCitations(text, chunks);
  const inputTokens = res.usage.input_tokens;
  const outputTokens = res.usage.output_tokens;

  return {
    text,
    citations,
    model,
    usage: {
      inputTokens,
      outputTokens,
      costUsd: computeCostUsd(inputTokens, outputTokens),
    },
  };
}
