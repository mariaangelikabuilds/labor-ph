import assert from 'node:assert/strict';
import { isCorruptedChunk, isLowQuality } from '../chunk-quality.js';

function pass(label: string) { console.log(`PASS  ${label}`); }
function fail(label: string, detail?: string) {
  console.error(`FAIL  ${label}${detail ? ` — ${detail}` : ''}`);
  process.exitCode = 1;
}

function test(label: string, fn: () => void) {
  try { fn(); pass(label); }
  catch (e) { fail(label, e instanceof Error ? e.message : String(e)); }
}

test('isLowQuality is aliased to isCorruptedChunk', () => {
  assert.equal(isLowQuality, isCorruptedChunk);
});

test('clean legal text returns false', () => {
  const clean = 'Under Article 95 of Presidential Decree 442, every employee who has rendered at least one year of service is entitled to five days of service incentive leave with pay.';
  assert.equal(isCorruptedChunk(clean), false);
});

test('high symbol ratio (OCR garbage) returns true', () => {
  const garbage = '§§§§§§§§§§§§§§§§§§§§§§§§§§§§§§§§§§§§§§§§§§§§§§§§§§§§§§§§§§§§§§§§';
  assert.equal(isCorruptedChunk(garbage), true);
});

test('very short average word length returns true', () => {
  const fragmented = 'a b c d e f g h i j k l m n o p q r s t u v w x y z a b c d e f g h i j';
  assert.equal(isCorruptedChunk(fragmented), true);
});

test('text shorter than 40 chars always returns false', () => {
  assert.equal(isCorruptedChunk('§§§§§§§§§§'), false);
  assert.equal(isCorruptedChunk(''), false);
});

test('RA 11210 excerpt (real lawphil text) returns false', () => {
  const real = 'Section 6. Paternity Leave. - In addition to the leave privileges under existing laws, a married male employee in the private and public sector shall be entitled to a paternity leave of seven (7) days.';
  assert.equal(isCorruptedChunk(real), false);
});

test('high short-word ratio returns true', () => {
  const shortWords = 'a b ab cd ef gh ij kl mn op qr st uv wx yz ab cd ef gh ij kl mn op qr st uv wx yz ab cd ef';
  assert.equal(isCorruptedChunk(shortWords), true);
});

if (process.exitCode !== 1) {
  console.log('\nAll chunk-quality tests passed.');
}
