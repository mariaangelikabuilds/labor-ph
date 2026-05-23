export type InlineSpan =
  | { kind: 'plain'; text: string }
  | { kind: 'bold'; text: string }
  | { kind: 'italic'; text: string };

export type AnswerSpan =
  | { type: 'text'; parts: InlineSpan[] }
  | { type: 'citation'; label: string; index: number };

type CitationLike = { label: string };

const CITATION_RE = /\[([^\]\n]+?)\]/g;
const INLINE_RE = /\*\*([^*\n]+?)\*\*|\*([^*\n]+?)\*/g;

function parseInline(text: string): InlineSpan[] {
  const out: InlineSpan[] = [];
  let lastIndex = 0;
  let m: RegExpExecArray | null;
  INLINE_RE.lastIndex = 0;
  while ((m = INLINE_RE.exec(text)) !== null) {
    if (m.index > lastIndex) {
      out.push({ kind: 'plain', text: text.slice(lastIndex, m.index) });
    }
    if (m[1] !== undefined) {
      out.push({ kind: 'bold', text: m[1] });
    } else if (m[2] !== undefined) {
      out.push({ kind: 'italic', text: m[2] });
    }
    lastIndex = m.index + m[0].length;
  }
  if (lastIndex < text.length) {
    out.push({ kind: 'plain', text: text.slice(lastIndex) });
  }
  return out;
}

export function formatAnswer(answer: string, citations: CitationLike[]): AnswerSpan[] {
  const labelToIndex = new Map<string, number>();
  citations.forEach((c, i) => {
    labelToIndex.set(c.label, i + 1);
  });

  const spans: AnswerSpan[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  CITATION_RE.lastIndex = 0;

  while ((match = CITATION_RE.exec(answer)) !== null) {
    const label = match[1].trim();
    const idx = labelToIndex.get(label);
    if (idx === undefined) continue;

    if (match.index > lastIndex) {
      spans.push({ type: 'text', parts: parseInline(answer.slice(lastIndex, match.index)) });
    }
    spans.push({ type: 'citation', label, index: idx });
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < answer.length) {
    spans.push({ type: 'text', parts: parseInline(answer.slice(lastIndex)) });
  }

  return spans;
}
