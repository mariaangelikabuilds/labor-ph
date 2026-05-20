import { getEncoding } from 'js-tiktoken';

const CHUNK_TOKENS = 600;
const OVERLAP_TOKENS = 50;
const HEADER_RE = /^(article|section|art\.?)\s+(\d+)/gim;

const enc = getEncoding('cl100k_base');

export type Chunk = {
  ord: number;
  content: string;
  tokens: number;
  citationLabel: string | null;
};

function normalizeHeader(raw: string): string {
  const m = raw.match(/^(article|section|art\.?)\s+(\d+)/i);
  if (!m) return raw;
  const word = m[1].toLowerCase();
  let titled: string;
  if (word === 'art.') titled = 'Art.';
  else if (word === 'art') titled = 'Art';
  else titled = word.charAt(0).toUpperCase() + word.slice(1);
  return `${titled} ${m[2]}`;
}

type Segment = { citationLabel: string | null; text: string };

function splitOnHeaders(text: string): Segment[] {
  const headers: { index: number; raw: string }[] = [];
  let m: RegExpExecArray | null;
  HEADER_RE.lastIndex = 0;
  while ((m = HEADER_RE.exec(text)) !== null) {
    headers.push({ index: m.index, raw: m[0] });
  }

  if (headers.length === 0) {
    return [{ citationLabel: null, text }];
  }

  const segments: Segment[] = [];
  if (headers[0].index > 0) {
    const preamble = text.slice(0, headers[0].index).trim();
    if (preamble.length > 0) segments.push({ citationLabel: null, text: preamble });
  }

  for (let i = 0; i < headers.length; i++) {
    const start = headers[i].index;
    const end = i + 1 < headers.length ? headers[i + 1].index : text.length;
    const body = text.slice(start, end).trim();
    if (body.length === 0) continue;
    segments.push({ citationLabel: normalizeHeader(headers[i].raw), text: body });
  }

  return segments;
}

function slideTokens(tokens: number[]): { start: number; end: number }[] {
  const windows: { start: number; end: number }[] = [];
  if (tokens.length === 0) return windows;

  let start = 0;
  while (start < tokens.length) {
    const end = Math.min(start + CHUNK_TOKENS, tokens.length);
    windows.push({ start, end });
    if (end === tokens.length) break;
    start = end - OVERLAP_TOKENS;
  }
  return windows;
}

export function chunkText(text: string): Chunk[] {
  const segments = splitOnHeaders(text);
  const chunks: Chunk[] = [];
  let ord = 0;

  for (const segment of segments) {
    const tokens = enc.encode(segment.text);
    const windows = slideTokens(tokens);
    for (const { start, end } of windows) {
      const slice = tokens.slice(start, end);
      const content = enc.decode(slice).trim();
      if (content.length === 0) continue;
      chunks.push({
        ord: ord++,
        content,
        tokens: slice.length,
        citationLabel: segment.citationLabel,
      });
    }
  }

  return chunks;
}

export function countTokens(text: string): number {
  return enc.encode(text).length;
}
