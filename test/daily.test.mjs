// Acceptance tests for the daily "fewest NAND gates" puzzle (offline, node:test).
// Written before the implementation. The implementation must not edit this file.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { MAX_GATES, puzzleForDate, scoreDesign } from '../js/daily.mjs';

const daily = JSON.parse(await readFile(new URL('../data/daily_puzzles.json', import.meta.url), 'utf8'));
const puzzles = daily.puzzles;
const find = (nIn, nOut, truth) =>
  puzzles.find(p => p.nIn === nIn && p.nOut === nOut && p.truth_table_lsb_first.join(',') === truth.join(','));
const day = (start, offset) => new Date(Date.UTC(...start) + offset * 86400000).toISOString().slice(0, 10);

test('data: every puzzle is well formed and fits the builder', () => {
  assert.ok(puzzles.length >= 30, 'at least 30 puzzles');
  assert.ok(Number.isInteger(MAX_GATES) && MAX_GATES >= 16, 'MAX_GATES is an integer of at least 16');
  for (const p of puzzles) {
    assert.equal(p.truth_table_lsb_first.length, 2 ** p.nIn, p.key);
    for (const row of p.truth_table_lsb_first) assert.match(row, new RegExp('^[01]{' + p.nOut + '}$'), p.key);
    assert.ok(p.par.gates >= 1 && p.par.gates <= MAX_GATES, p.key);
    assert.match(p.par.processor, /^0x[0-9a-f]{40}$/, p.key);
    assert.ok(Number.isInteger(p.par.circuit_id) && p.par.circuit_id >= 1, p.key);
  }
});

test('puzzleForDate: deterministic, one puzzle per UTC calendar day, every puzzle once per cycle', () => {
  assert.equal(puzzleForDate('2026-12-01', puzzles).key, puzzleForDate('2026-12-01', puzzles).key);
  assert.notEqual(puzzleForDate('2026-12-01', puzzles).key, puzzleForDate('2026-12-02', puzzles).key);
  const seen = new Set();
  for (let i = 0; i < puzzles.length; i++) seen.add(puzzleForDate(day([2026, 11, 1], i), puzzles).key);
  assert.equal(seen.size, puzzles.length, 'a full cycle shows every puzzle exactly once');
  assert.equal(
    puzzleForDate(day([2026, 11, 1], 0), puzzles).key,
    puzzleForDate(day([2026, 11, 1], puzzles.length), puzzles).key,
    'the cycle repeats after puzzles.length days'
  );
});

test('scoreDesign: a correct 4-gate XOR matches par; a single NAND is wrong at row 0', () => {
  const xor = find(2, 1, ['0', '1', '1', '0']);
  assert.ok(xor, 'XOR puzzle exists');
  // Signals: 0 and 1 are constants, 2 = a, 3 = b, then gates in order; outputs are the last nOut gates.
  const xorGates = [[2, 3], [2, 4], [3, 4], [5, 6]];
  const good = scoreDesign(xorGates, xor);
  assert.equal(good.correct, true);
  assert.equal(good.gates, 4);
  assert.equal(good.par, xor.par.gates);
  assert.equal(good.beatsPar, good.gates < xor.par.gates);
  assert.equal(good.firstMismatchRow, null);
  const bad = scoreDesign([[2, 3]], xor);
  assert.equal(bad.correct, false);
  assert.equal(bad.firstMismatchRow, 0);
});

test('scoreDesign: multi-output order and too few gates', () => {
  const half = find(2, 2, ['00', '10', '10', '01']);
  assert.ok(half, 'half adder puzzle exists (sum, carry)');
  // 5 gates: n = NAND(a,b); x1 = NAND(a,n); x2 = NAND(b,n); sum = NAND(x1,x2); carry = NAND(n,n)
  const result = scoreDesign([[2, 3], [2, 4], [3, 4], [5, 6], [4, 4]], half);
  assert.equal(result.correct, true);
  assert.equal(result.gates, 5);
  const swapped = scoreDesign([[2, 3], [2, 4], [3, 4], [4, 4], [5, 6]], half);
  assert.equal(swapped.correct, false, 'outputs are taken in gate order: sum first, then carry');
  const empty = scoreDesign([], half);
  assert.equal(empty.correct, false);
  assert.equal(empty.gates, 0);
});
