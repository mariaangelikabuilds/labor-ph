const RA_RE = /(?:republic\s+act|r\.?a\.?)\s*(?:no\.?)?\s*(\d+)/i;
const PD_RE = /(?:presidential\s+decree|p\.?d\.?)\s*(?:no\.?)?\s*(\d+)/i;
const DO_RE = /(?:department\s+order|d\.?o\.?)\s*(?:no\.?)?\s*(\d+)/i;

export function normalizeTitle(raw: string): string {
  if (!raw || !raw.trim()) return raw;

  const s = raw.trim();

  const ra = s.match(RA_RE);
  if (ra) return `Republic Act No. ${ra[1]}`;

  const pd = s.match(PD_RE);
  if (pd) return `Presidential Decree No. ${pd[1]}`;

  const doMatch = s.match(DO_RE);
  if (doMatch) return `Department Order No. ${doMatch[1]}`;

  return s;
}
