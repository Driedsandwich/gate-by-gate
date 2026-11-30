import { decodeNand, encodeNand, evaluate, inputsFor, pack } from './engine/netlist.mjs';

export const MAX_GATES = 16;

export function puzzleForDate(isoDate, puzzles) {
  if (!puzzles.length || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return undefined;
  const date = new Date(isoDate + 'T00:00:00Z');
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== isoDate) return undefined;
  const day = date.getTime() / 86_400_000;
  return puzzles[(day % puzzles.length + puzzles.length) % puzzles.length];
}

export function scoreDesign(gates, puzzle) {
  const { nIn, nOut, truth_table_lsb_first: expected, par } = puzzle;
  const result = { correct: false, gates: gates.length, par: par.gates, beatsPar: false, firstMismatchRow: null };
  if (gates.length < nOut || gates.length > MAX_GATES) return result;

  const circuit = decodeNand(encodeNand(gates, nIn, nOut), nIn, nOut);
  for (const [row, bits] of expected.entries()) {
    if (evaluate(circuit, pack(inputsFor(row, nIn))).outputBits.join('') !== bits) {
      result.firstMismatchRow = row;
      return result;
    }
  }
  result.correct = true;
  result.beatsPar = gates.length < par.gates;
  return result;
}
