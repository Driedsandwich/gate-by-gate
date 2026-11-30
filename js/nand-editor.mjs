import { element, format, inputNames, t } from './common.mjs';
import { APP_NAME } from './config.mjs';
import { drawDiagram } from './diagram.mjs';
import { decodeNand, encodeNand, evaluate, inputsFor, pack } from './engine/netlist.mjs';

function sourceLabel(signal, pins) {
  if (signal < 2) return format('constant', { bit: signal });
  if (signal < 2 + pins.length) return pins[signal - 2];
  return format('gateName', { index: signal - 1 - pins.length });
}

export function createNandEditor(root, { limit, title, gateUse, onChange }) {
  const at = id => root.querySelector('#' + id);
  const add = at('add-gate');
  const remove = at('remove-gate');
  const wiring = at('wiring');
  const host = at('diagram');
  let entry;
  let gates = [];
  let inputs = [];

  function renderWiring() {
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
    wiring.replaceChildren(...rows);
    at('output-rule').textContent = format('outputRule', { count: nOut });
    add.disabled = gates.length === limit;
    remove.disabled = gates.length === 0;
    at('gate-use').textContent = gateUse(gates.length, limit);
  }

  function updateDesign() {
    const { nIn, nOut } = entry;
    const data = gates.length >= nOut ? encodeNand(gates, nIn, nOut) : null;
    const circuit = data ? decodeNand(data, nIn, nOut) : null;
    if (gates.length) {
      const schematic = circuit ?? { nIn, nOut: 0, gates, outputs: [] };
      const draw = drawDiagram(host, schematic, title(), pin => {
        inputs[pin] ^= 1;
        draw(inputs, evaluate(schematic, pack(inputs)).signals);
      }, null, entry);
      draw(inputs, evaluate(schematic, pack(inputs)).signals);
    } else {
      host.removeAttribute('tabindex');
      host.removeAttribute('role');
      host.removeAttribute('aria-label');
      host.replaceChildren(element('p', 'board-status', t.buildEmpty));
    }
    onChange(gates, circuit, data);
  }

  function render() {
    renderWiring();
    updateDesign();
  }

  add.addEventListener('click', () => {
    if (gates.length >= limit) return;
    gates.push([2, entry.nIn > 1 ? 3 : 2]);
    render();
    if (gates.length === limit) wiring.lastElementChild.querySelector('select').focus();
  });
  remove.addEventListener('click', () => {
    gates.pop();
    render();
    if (!gates.length) add.focus();
  });

  return {
    setTarget(next) {
      entry = next;
      gates = [];
      inputs = Array(entry.nIn).fill(0);
      render();
    },
    render
  };
}

function resultCell(bits, expected) {
  const cell = element('td');
  if (bits === undefined) {
    cell.append(element('span', 'sr-only', t.unknown), element('span', '', '·'));
    cell.lastElementChild.setAttribute('aria-hidden', 'true');
  } else {
    const match = bits === expected;
    cell.dataset.state = match ? 'correct' : 'review';
    cell.append(element('span', 'sr-only', (match ? t.buildMatchesRow : t.buildMissesRow) + '. '),
      element('span', '', [...bits].join(' ')));
  }
  return cell;
}

export function renderDesignTable(host, expected, circuit, referenceRows) {
  const table = element('table', 'standard-table');
  table.setAttribute('aria-labelledby', 'target-title');
  const header = element('thead');
  const headings = element('tr');
  const labels = [...inputNames(expected), t.target, t.observed];
  if (referenceRows) labels.push(t.xlayer);
  for (const name of labels) {
    const th = element('th', '', name);
    th.scope = 'col';
    headings.append(th);
  }
  header.append(headings);
  const body = element('tbody');
  let matches = 0;
  expected.truth_table_lsb_first.forEach((expectedBits, index) => {
    const tr = element('tr');
    const row = inputsFor(index, expected.nIn);
    row.forEach(bit => tr.append(element('td', '', bit)));
    tr.append(element('td', '', [...expectedBits].join(' ')));
    const bits = circuit ? evaluate(circuit, pack(row)).outputBits.join('') : undefined;
    if (bits === expectedBits) matches++;
    tr.append(resultCell(bits, expectedBits));
    if (referenceRows) tr.append(resultCell(referenceRows[index], expectedBits));
    body.append(tr);
  });
  table.append(header, body);
  host.replaceChildren(table);
  return matches;
}

function toBlif(circuit, ports, out) {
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

export function updateBlifLink(download, circuit, ports = circuit) {
  download.hidden = !circuit;
  if (circuit) {
    const out = ports.outputLabels ?? (circuit.nOut === 1 ? ['Y'] : ['SUM', 'CARRY']);
    download.href = 'data:text/plain;charset=utf-8,' + encodeURIComponent(toBlif(circuit, inputNames(ports), out));
  } else {
    download.removeAttribute('href');
  }
}
