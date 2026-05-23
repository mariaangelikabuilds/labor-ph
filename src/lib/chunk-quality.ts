/**
 * Detects chunks whose text was extracted badly from a scanned PDF.
 * Fires on any one of three signals: high symbol ratio, very short
 * average word length, or a high fraction of 1-2 char "words" from
 * OCR fragmentation. Tuned against the RA 8972 garbage chunk.
 *
 * Pure string ops, no deps — safe to import from client components.
 *
 * Threshold: >25% non-alphanumeric symbols (non_alphanum_ratio > 0.25)
 * OR average word length < 3 chars OR short-word ratio > 45%.
 */
export function isCorruptedChunk(text: string): boolean {
  if (!text || text.length < 40) return false;

  const symbolMatches = text.match(/[^A-Za-z0-9\s]/g);
  const symbolRatio = (symbolMatches?.length ?? 0) / text.length;

  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;

  const avgWordLen = words.reduce((sum, w) => sum + w.length, 0) / words.length;
  const shortWordRatio = words.filter((w) => w.length <= 2).length / words.length;

  return symbolRatio > 0.25 || avgWordLen < 3 || shortWordRatio > 0.45;
}

export const isLowQuality = isCorruptedChunk;
