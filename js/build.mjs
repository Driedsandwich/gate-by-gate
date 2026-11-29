import { copyText, element, format, getCourse, initShell, inputNames, outputNames, showPageStatus, t } from './common.mjs';
import { APP_NAME } from './config.mjs';
import { drawDiagram } from './diagram.mjs';
import { decodeNand, encodeNand, evaluate, hex, inputsFor, pack } from './engine/netlist.mjs';

const at = id => document.getElementById(id);
const limit = 6;
let targets;
let target;
let gates = [];
let inputs = [];
let copyStatus = '';
let loading = true;
let draw;
let schematic;

function chooseTarget(key) {
  target = targets.find(lesson => lesson.key === key);
  gates = [];
  inputs = Array(target.circuits[0].nIn).fill(0);
  render();
}

function sourceLabel(signal, pins) {
  if (signal < 2) return format('constant', { bit: signal });
  if (signal < 2 + pins.length) return pins[signal - 2];
  return format('gateName', { index: signal - 1 - pins.length });
}

function renderWiring() {
  const entry = target.circuits[0];
  const { nIn, nOut } = entry;
  const pins = inputNames(entry);
  const rows = gates.map((gate, index) => {
    const row = element('div', 'wire-row');
    row.append(element('strong', '', format('gateName', { index: index + 1 })));
    gate.forEach((pin, which) => {
      const select = element('select', 'select-field');
      select.setAttribute('aria-label', format('gateSource', { gate: index + 1, pin: which + 1 }));
      for (let signal = 0; signal < 2 + nIn + index; signal++) {
        const option = element('option', '', sourceLabel(signal, pins));
        option.value = signal;
        select.append(option);
      }
      select.value = pin;
      select.addEventListener('change', () => {
        gates[index][which] = Number(select.value);
        updateDesign();
      });
      row.append(select);
    });
    return row;
  });
  at('wiring').replaceChildren(...rows);
  at('output-rule').textContent = format('outputRule', { count: nOut });
  at('add-gate').disabled = gates.length === limit;
  at('remove-gate').disabled = gates.length === 0;
  at('gate-use').textContent = format('gateUse', { count: gates.length });
}

function renderTable(expected, validCircuit) {
  at('build-ports').textContent = outputNames(expected).join(' · ');
  const table = element('table', 'standard-table');
  table.setAttribute('aria-labelledby', 'target-title');
  const header = element('thead');
  const headings = element('tr');
  const { nIn } = expected;
  for (const name of [...inputNames(expected), t.target, t.observed]) {
    const th = element('th', '', name);
    th.scope = 'col';
    headings.append(th);
  }
  header.append(headings);
  const body = element('tbody');
  const rows = expected.truth_table_lsb_first;
  let matches = 0;
  rows.forEach((expectedBits, index) => {
    const tr = element('tr');
    const row = inputsFor(index, nIn);
    row.forEach(bit => tr.append(element('td', '', bit)));
    tr.append(element('td', '', [...expectedBits].join(' ')));
    const actual = element('td');
    const bits = validCircuit ? evaluate(validCircuit, pack(row)).outputBits : null;
    if (bits) {
      const match = bits.join('') === expectedBits;
      if (match) matches++;
      actual.dataset.state = match ? 'correct' : 'review';
      actual.append(element('span', 'sr-only', (match ? t.buildMatchesRow : t.buildMissesRow) + '. '),
        element('span', '', bits.join(' ')));
    } else {
      actual.append(element('span', 'sr-only', t.unknown), element('span', '', '·'));
      actual.lastElementChild.setAttribute('aria-hidden', 'true');
    }
    tr.append(actual);
    body.append(tr);
  });
  table.append(header, body);
  at('target-table').replaceChildren(table);
  at('target-match').textContent = validCircuit
    ? format('targetMatch', { done: matches, total: rows.length })
    : format('buildIncomplete', { count: expected.nOut });
}

function toBlif(circuit) {
  const ports = inputNames(circuit);
  const out = circuit.nOut === 1 ? ['Y'] : ['SUM', 'CARRY'];
  const nets = ['const0', 'const1', ...ports];
  const model = APP_NAME.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'circuit';
  const lines = ['.model ' + model, '.inputs ' + ports.join(' '), '.outputs ' + out.join(' ')];
  for (const pin of new Set(circuit.gates.flat().filter(signal => signal < 2))) {
    lines.push('.names ' + nets[pin]);
    if (pin) lines.push('1');
  }
  circuit.gates.forEach(([a, b], i) => {
    const pin = nets.length;
    const outputIndex = circuit.outputs.indexOf(pin);
    const net = outputIndex < 0 ? 'nand' + (i + 1) : out[outputIndex];
    if (a === b) lines.push('.names ' + nets[a] + ' ' + net, '0 1');
    else lines.push('.names ' + nets[a] + ' ' + nets[b] + ' ' + net, '0- 1', '-0 1');
    nets.push(net);
  });
  lines.push('.end');
  return lines.join('\n') + '\n';
}

function updateExport(data, circuit) {
  const { nIn, nOut } = target.circuits[0];
  at('dimensions').textContent = format('dimensions', { inputs: nIn, outputs: nOut });
  at('hex').value = data ? hex(data) : '';
  at('copy-hex').disabled = !data;
  const download = at('export-blif');
  download.hidden = !circuit;
  if (circuit) {
    download.href = 'data:text/plain;charset=utf-8,' + encodeURIComponent(toBlif(circuit));
  } else {
    download.removeAttribute('href');
  }
  copyStatus = '';
  at('copy-status').textContent = '';
}

function updateDesign() {
  const expected = target.circuits[0];
  const { nIn, nOut } = expected;
  const enough = gates.length >= nOut;
  const data = enough ? encodeNand(gates, nIn, nOut) : null;
  const circuit = data ? decodeNand(data, nIn, nOut) : null;
  const host = at('diagram');
  if (gates.length) {
    schematic = circuit ?? { nIn, nOut: 0, gates, outputs: [] };
    draw = drawDiagram(host, schematic, t.lessonNames[target.key], pin => {
      inputs[pin] ^= 1;
      draw(inputs, evaluate(schematic, pack(inputs)).signals);
    });
    draw(inputs, evaluate(schematic, pack(inputs)).signals);
  } else {
    host.removeAttribute('tabindex');
    host.removeAttribute('role');
    host.removeAttribute('aria-label');
    host.replaceChildren(element('p', 'board-status', t.buildEmpty));
  }
  renderTable(expected, circuit);
  updateExport(data, circuit);
}

function render() {
  const options = targets.map(lesson => {
    const option = element('option', '', t.lessonNames[lesson.key]);
    option.value = lesson.key;
    return option;
  });
  at('target').replaceChildren(...options);
  at('target').value = target.key;
  renderWiring();
  updateDesign();
}

async function load() {
  loading = true;
  showPageStatus(at('build-status'), 'loadCourse');
  try {
    const course = await getCourse();
    targets = course.lessons.filter(lesson => lesson.circuits[0].gates <= limit);
    at('build-grid').hidden = false;
    at('build-status').hidden = true;
    chooseTarget(targets[0].key);
  } catch (error) {
    targets = null;
    at('build-grid').hidden = true;
    showPageStatus(at('build-status'), 'courseError', load);
    console.warn(error);
  } finally {
    loading = false;
  }
}

initShell('build', () => {
  if (target && targets) {
    const previousStatus = copyStatus;
    render();
    copyStatus = previousStatus;
    at('copy-status').textContent = copyStatus ? t[copyStatus] : '';
  } else {
    showPageStatus(at('build-status'), loading ? 'loadCourse' : 'courseError', loading ? null : load);
  }
});
at('target').addEventListener('change', event => chooseTarget(event.target.value));
at('add-gate').addEventListener('click', () => {
  const index = gates.length;
  gates.push([2, target.circuits[0].nIn > 1 ? 3 : 2]);
  renderWiring();
  updateDesign();
  if (gates.length === limit) at('wiring').children[index].querySelector('select').focus();
});
at('remove-gate').addEventListener('click', () => {
  gates.pop();
  renderWiring();
  updateDesign();
  if (!gates.length) at('add-gate').focus();
});
at('copy-hex').addEventListener('click', async () => {
  copyStatus = await copyText(at('hex')) ? 'copied' : 'selectCopy';
  at('copy-status').textContent = t[copyStatus];
});
load();
