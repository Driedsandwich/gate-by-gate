// Online check for the daily puzzles: every "par" circuit is read from X Layer (read-only eth_call),
// decoded, and evaluated on every input row; the outputs must equal the puzzle's truth table, the gate
// count must equal par.gates, and the on-chain eval() must agree with the local evaluation.
import { readFile } from 'node:fs/promises';
import { decodeNand, evaluate, hex, inputsFor, pack, unpack } from '../js/engine/netlist.mjs';
import { XLayerClient } from '../js/engine/xlayer.mjs';

const daily = JSON.parse(await readFile(new URL('../data/daily_puzzles.json', import.meta.url), 'utf8'));
const course = JSON.parse(await readFile(new URL('../lessons/lessons.json', import.meta.url), 'utf8'));
const rpc = new XLayerClient(course.chain.rpc);
const chainId = await rpc.chainId();
if (chainId !== daily.chain.chainId) throw new Error('Unexpected chain ID ' + chainId);

const totals = { Puzzles: 0, Rows: 0, Mismatches: 0, Errors: 0 };
for (const puzzle of daily.puzzles) {
  const { nIn, nOut, truth_table_lsb_first: expected, par } = puzzle;
  totals.Puzzles++;
  try {
    if (expected.length !== 2 ** nIn) throw new Error('Unexpected truth table length');
    const circuit = decodeNand(await rpc.netlist(par.processor, par.circuit_id), nIn, nOut);
    if (circuit.gates.length !== par.gates) throw new Error('Unexpected gate count ' + circuit.gates.length);
    for (let row = 0; row < 2 ** nIn; row++) {
      const input = pack(inputsFor(row, nIn));
      const local = evaluate(circuit, input);
      const chain = await rpc.eval(par.processor, par.circuit_id, input);
      totals.Rows++;
      if (hex(local.outputs) !== hex(chain) || unpack(chain, nOut).join('') !== expected[row]) {
        totals.Mismatches++;
        console.error(puzzle.key, 'row', row, { local: local.outputBits.join(''), chain: unpack(chain, nOut).join(''), expected: expected[row] });
      }
    }
  } catch (error) {
    totals.Errors++;
    console.error(puzzle.key, error.message);
  }
}
console.log('X Layer chain ID ' + chainId + ' | daily puzzles');
console.table({ Total: totals });
if (totals.Mismatches || totals.Errors) process.exitCode = 1;
