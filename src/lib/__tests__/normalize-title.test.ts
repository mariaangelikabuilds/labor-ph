import assert from 'node:assert/strict';
import { normalizeTitle } from '../normalize-title.js';

let failed = 0;

function test(label: string, fn: () => void) {
  try {
    fn();
    console.log('  PASS', label);
  } catch (err) {
    console.error('  FAIL', label, '-', (err as Error).message);
    failed++;
  }
}

// RA variants
test('full Republic Act form', () => {
  assert.equal(normalizeTitle('Republic Act No. 11210'), 'Republic Act No. 11210');
});
test('r.a. dotted abbreviation', () => {
  assert.equal(normalizeTitle('R.A. 11210'), 'Republic Act No. 11210');
});
test('ra without dots', () => {
  assert.equal(normalizeTitle('RA 11210'), 'Republic Act No. 11210');
});
test('republic act no space before number', () => {
  assert.equal(normalizeTitle('Republic Act No.11210'), 'Republic Act No. 11210');
});

// PD variants
test('Presidential Decree long form', () => {
  assert.equal(normalizeTitle('Presidential Decree No. 442'), 'Presidential Decree No. 442');
});
test('PD abbreviation', () => {
  assert.equal(normalizeTitle('PD 442'), 'Presidential Decree No. 442');
});
test('p.d. dotted', () => {
  assert.equal(normalizeTitle('P.D. No. 851'), 'Presidential Decree No. 851');
});

// DO variants
test('Department Order long form', () => {
  assert.equal(normalizeTitle('Department Order No. 174'), 'Department Order No. 174');
});
test('D.O. dotted', () => {
  assert.equal(normalizeTitle('D.O. No. 174'), 'Department Order No. 174');
});

// Passthrough
test('unrecognized title passes through unchanged', () => {
  assert.equal(normalizeTitle('Batas Pambansa Blg. 22'), 'Batas Pambansa Blg. 22');
});
test('empty string passthrough', () => {
  assert.equal(normalizeTitle(''), '');
});

// Case sensitivity
test('lowercase ra 11210', () => {
  assert.equal(normalizeTitle('ra 11210'), 'Republic Act No. 11210');
});

if (failed > 0) {
  console.error(`\n${failed} test(s) failed`);
  process.exitCode = 1;
} else {
  console.log('\nAll tests passed');
}
