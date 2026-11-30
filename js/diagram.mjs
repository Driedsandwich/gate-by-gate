import { element, format, inputNames, outputNames, t } from './common.mjs';

const ns = 'http://www.w3.org/2000/svg';
function svg(tag, attrs = {}, content) {
  const node = document.createElementNS(ns, tag);
  for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, value);
  if (content !== undefined) node.textContent = content;
  return node;
}

function nand(x, y, number) {
  const group = svg('g', { transform: 'translate(' + x + ' ' + y + ')' });
  group.append(
    svg('path', { d: 'M-34 -23H-7A23 23 0 0 1-7 23H-34Z', class: 'gate-body' }),
    svg('circle', { cx: 21, cy: 0, r: 5, class: 'gate-body' }),
    svg('text', { x: -11, y: 1, class: 'gate-label' }, 'NAND'),
    svg('text', { x: -9, y: 39, class: 'gate-number' }, String(number).padStart(2, '0'))
  );
  return group;
}

function spread(index, count, middle, step) {
  return middle + (index - (count - 1) / 2) * step;
}

export function drawDiagram(host, circuit, title, onInput, connectionList, ports = circuit) {
  const depthBySignal = Array(2 + circuit.nIn).fill(0);
  const columns = [[]];
  const usedConstants = new Set(circuit.gates.flat().filter(pin => pin < 2));
  circuit.gates.forEach((pins, index) => {
    const signal = 2 + circuit.nIn + index;
    const depth = 1 + Math.max(...pins.map(pin => depthBySignal[pin]));
    depthBySignal.push(depth);
    (columns[depth] ??= []).push({ pins, signal, index, depth });
  });

  // Route connections that skip a column above or below the gate rows.
  const depth = columns.length - 1;
  const endDepth = depth + 1;
  const skipCount = columns.flat().reduce((count, gate) =>
    count + gate.pins.filter(pin => gate.depth - depthBySignal[pin] > 1).length, 0) +
    circuit.outputs.filter(pin => endDepth - depthBySignal[pin] > 1).length;
  const padding = Math.ceil(skipCount / 2) * 9 + 11;
  const sourceCount = circuit.nIn + usedConstants.size;
  const gatePitch = 73;
  const maxGateStack = Math.max(...columns.map(gates => gates.length));
  const maxStack = Math.max(sourceCount, maxGateStack, circuit.nOut);
  const gateStackHeight = maxGateStack > 6 ? (maxGateStack - 1) * gatePitch + 88 : 0;
  const contentHeight = Math.max(177, 64 * maxStack + 30, gateStackHeight);
  const height = contentHeight + padding * 2;
  const width = Math.max(540, 200 + depth * 114);
  const middle = height / 2;
  const outputX = width - 54;
  const inputX = depth === 1 ? 121 : 95;
  const firstX = 190;
  const pitch = (width - firstX - 116) / Math.max(1, depth - 1);
  const sources = new Map();
  const wrapper = element('div', 'diagram-viewport');
  wrapper.style.setProperty('--diagram-ratio', width + ' / ' + height);
  wrapper.style.setProperty('--diagram-fit', (width / height * 365) + 'px');
  const compact = depth === 1 && sourceCount < 3 && maxGateStack <= 6;
  const minWidth = compact ? 0 : Math.max(375, Math.round(width * 0.81));
  wrapper.dataset.compact = String(compact);
  wrapper.style.setProperty('--diagram-min', minWidth + 'px');
  const drawing = svg('svg', { viewBox: '0 0 ' + width + ' ' + height, role: 'img', 'aria-label': format('diagramAlt', { title }) });
  const wires = svg('g');
  const nodes = svg('g');
  drawing.append(wires, nodes);
  wrapper.append(drawing);
  const inputButtons = [];
  const wireSignals = [];
  const lamps = [];
  const inputLabels = inputNames(ports);
  const outputLabels = outputNames(ports);
  const signalName = pin => {
    if (pin < 2) return format('constant', { bit: pin });
    if (pin < 2 + circuit.nIn) return inputLabels[pin - 2];
    return format('gateName', { index: pin - 1 - circuit.nIn });
  };
  let skipIndex = 0;

  function wire(pin, x, y, targetDepth, targetLane, targetIndex) {
    const source = sources.get(pin);
    let path;
    if (targetDepth - depthBySignal[pin] > 1) {
      const above = skipIndex % 2 === 0;
      const offset = 8 + Math.floor(skipIndex / 2) * 9;
      skipIndex++;
      const lane = above ? offset : height - offset;
      const outTurn = source.x + 8 + source.lane * 5;
      const inTurn = x - 8 - (targetLane + targetIndex * 2) * 4;
      path = 'M' + source.x + ' ' + source.y + 'H' + outTurn + 'V' + lane + 'H' + inTurn + 'V' + y + 'H' + x;
    } else {
      const offset = (source.lane + 0.35 * targetLane) / (source.count - 0.65);
      const bend = source.x + (x - source.x) * (0.25 + 0.5 * offset);
      path = 'M' + source.x + ' ' + source.y + 'H' + bend + 'V' + y + 'H' + x;
    }
    const node = svg('path', { d: path, class: 'signal-wire' });
    wires.append(node);
    wireSignals.push({ node, pin });
  }

  for (let i = 0; i < circuit.nIn; i++) {
    const y = spread(i, sourceCount, middle, 64);
    sources.set(i + 2, { x: inputX, y, lane: i, count: sourceCount });
    const button = element('button', 'input-toggle');
    button.type = 'button';
    button.setAttribute('role', 'switch');
    button.style.setProperty('--input-y', (y / height * 100) + '%');
    button.style.setProperty('--input-x', (inputX / width * 100) + '%');
    const track = element('span', 'switch-track');
    const bit = element('span', 'input-value');
    track.setAttribute('aria-hidden', 'true');
    track.append(bit);
    button.append(element('span', 'input-label', inputLabels[i]), track);
    button.setAttribute('aria-label', format('inputSwitch', { pin: inputLabels[i] }));
    button.addEventListener('click', () => onInput(i));
    wrapper.append(button);
    inputButtons.push({ button, bit });
  }
  [...usedConstants].sort().forEach((pin, i) => {
    const y = spread(circuit.nIn + i, sourceCount, middle, 64);
    sources.set(pin, { x: inputX, y, lane: circuit.nIn + i, count: sourceCount });
    nodes.append(svg('rect', { x: inputX - 38, y: y - 14, width: 38, height: 28, rx: 5, class: 'gate-body' }));
    nodes.append(svg('text', { x: inputX - 19, y, class: 'gate-label' }, String(pin)));
  });

  connectionList?.replaceChildren();
  for (const list of columns) {
    list.forEach((gate, index) => {
      const x = depth === 1 ? width / 2 : firstX + (gate.depth - 1) * pitch;
      const y = spread(index, list.length, middle, gatePitch);
      gate.pins.forEach((pin, i) => wire(pin, x - 34, y + (i ? 9 : -9), gate.depth, i, index));
      nodes.append(nand(x, y, gate.index + 1));
      sources.set(gate.signal, { x: x + 26, y, lane: index, count: list.length });
      connectionList?.append(element('li', '', format('connection', {
        target: signalName(gate.signal), sources: gate.pins.map(signalName).join(', ')
      })));
    });
  }
  circuit.outputs.forEach((pin, i) => {
    const y = spread(i, circuit.nOut, middle, 68);
    wire(pin, outputX - 16, y, endDepth, 0, i);
    const lamp = svg('g', { class: 'lamp' });
    const value = svg('text', { x: outputX, y, class: 'lamp-value' });
    lamp.append(svg('circle', { cx: outputX, cy: y, r: 16 }), value);
    nodes.append(lamp, svg('text', { x: outputX, y: y + 31, class: 'lamp-label' }, outputLabels[i]));
    lamps.push({ lamp, value, pin });
    connectionList?.append(element('li', '', format('connection', {
      target: outputLabels[i], sources: signalName(pin)
    })));
  });

  host.replaceChildren(wrapper);
  // Taller or deeper diagrams may need horizontal scrolling on narrow screens.
  if (minWidth) {
    host.tabIndex = 0;
    host.setAttribute('role', 'region');
    host.setAttribute('aria-label', format('diagramAlt', { title }));
  } else {
    host.removeAttribute('tabindex');
    host.removeAttribute('role');
    host.removeAttribute('aria-label');
  }

  return function update(inputs, signals) {
    inputButtons.forEach(({ button, bit }, i) => {
      button.setAttribute('aria-checked', String(Boolean(inputs[i])));
      bit.textContent = inputs[i];
    });
    for (const { node, pin } of wireSignals) {
      node.dataset.bit = signals?.[pin] ?? ([0, 1, ...inputs][pin] ?? '?');
    }
    for (const { lamp, value, pin } of lamps) {
      lamp.dataset.bit = signals?.[pin] ?? '?';
      value.textContent = lamp.dataset.bit;
    }
  };
}

export function textbookSymbol(host, key) {
  const isAdder = key.endsWith('_adder');
  const symbol = svg('svg', { viewBox: '0 0 86 49', 'aria-hidden': 'true' });
  let lines;
  if (key === 'adder_2bit') {
    lines = 'M5 9h18m-18 10h18m-18 11h18m-18 10h18M23 4h35v41H23Z M58 13h23m-23 12h23m-23 12h23';
    symbol.append(svg('text', { x: 40, y: 25 }, '+'));
  } else if (isAdder) {
    lines = 'M5 13h18m-18 12h18m35-7h23m-23 13h23M23 6h35v36H23Z';
    if (key === 'full_adder') lines += 'M5 37h18';
  } else if (key === 'not') {
    lines = 'M5 24h19m33 0h24M24 8l25 16-25 16Z';
    symbol.append(svg('circle', { cx: 53, cy: 24, r: 4 }));
  } else if (key === 'and' || key === 'nand') {
    lines = 'M5 17h15m-15 14h15M20 8h17a16 16 0 0 1 0 32H20Z';
    lines += key === 'nand' ? 'M61 24h20' : 'M53 24h28';
    if (key === 'nand') symbol.append(svg('circle', { cx: 57, cy: 24, r: 4 }));
  } else {
    lines = 'M61 24h20M23 8c18 0 31 5 38 16-7 11-20 16-38 16 7-9 7-23 0-32Z';
    lines += key === 'xor' ? 'M5 17h17m-17 14h17M17 8c7 9 7 23 0 32' : 'M5 17h23m-23 14h23';
  }
  symbol.prepend(svg('path', { d: lines }));
  if (isAdder) symbol.append(svg('text', { x: 40, y: 25 }, key === 'full_adder' ? 'FA' : 'HA'));
  host.replaceChildren(symbol, element('figcaption', '', t.symbol));
}
