import { readFile } from 'node:fs/promises';
import { decodeNand, evaluate, hex, inputsFor, pack, unpack } from '../js/engine/netlist.mjs';
import { XLayerClient } from '../js/engine/xlayer.mjs';

const course = JSON.parse(await readFile(new URL('../lessons/lessons.json', import.meta.url), 'utf8'));
const lessonKeys = ['nand', 'not', 'and', 'or', 'xor', 'half_adder', 'full_adder', 'adder_2bit'];
if (course.lessons.map(lesson => lesson.key).join(',') !== lessonKeys.join(',')) {
  throw new Error('Expected all eight lessons in course order');
}
for (const lesson of course.lessons) {
  if (lesson.circuits.length !== 2) throw new Error(lesson.key + ' must include two circuits');
}
if (course.lessons.at(-1).circuits.some(({ nIn, nOut }) => nIn !== 4 || nOut !== 3)) {
  throw new Error('The 2-bit adder must have four inputs and three outputs');
}
const rpc = new XLayerClient(course.chain.rpc);
const chainId = await rpc.chainId();
if (chainId !== course.chain.chainId) throw new Error('Unexpected chain ID ' + chainId);

const totals = { Circuits: 0, Rows: 0, Mismatches: 0, Errors: 0 };
const table = {};
for (const lesson of course.lessons) {
  const stats = { Circuits: lesson.circuits.length, Rows: 0, Mismatches: 0, Errors: 0 };
  for (const entry of lesson.circuits) {
    const { processor, circuit_id: id, nIn, nOut, gates, truth_table_lsb_first: expected } = entry;
    const name = lesson.title + ' ' + processor + ' #' + id;
    try {
      const circuit = decodeNand(await rpc.netlist(processor, id), nIn, nOut);
      if (circuit.gates.length !== gates) throw new Error('Unexpected gate count');
      if (expected.length !== 2 ** nIn) throw new Error('Unexpected truth table length');
      for (let row = 0; row < 2 ** nIn; row++) {
        const input = pack(inputsFor(row, nIn));
        try {
          const local = evaluate(circuit, input);
          const chain = await rpc.eval(processor, id, input);
          const observed = unpack(chain, nOut).join('');
          stats.Rows++;
          if (hex(local.outputs) !== hex(chain) || observed !== expected[row]) {
            stats.Mismatches++;
            console.error(name, 'row', row, { local: local.outputBits.join(''), chain: observed, expected: expected[row] });
          }
        } catch (error) {
          stats.Errors++;
          console.error(name, 'row', row, error.message);
        }
      }
    } catch (error) {
      stats.Errors++;
      console.error(name, error.message);
    }
  }
  table[lesson.title] = stats;
  for (const field of Object.keys(totals)) totals[field] += stats[field];
}
table.Total = totals;
console.log('X Layer chain ID ' + chainId + ' | ' + course.lessons.length + ' lessons');
console.table(table);
if (totals.Mismatches || totals.Errors) process.exitCode = 1;
