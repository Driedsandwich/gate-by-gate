import { element, explorer, format, getCourse, initShell, inputNames, language, outputNames, store, stored, showPageStatus, t } from './common.mjs';
import { drawDiagram, textbookSymbol } from './diagram.mjs';
import { decodeNand, evaluate, hex, inputsFor, pack, unpack } from './engine/netlist.mjs';
import { XLayerClient } from './engine/xlayer.mjs';

const at = id => document.getElementById(id);
let course;
let rpc;
let checkedChain;
let active;
const cache = new Map();
const progress = readProgress();
let switchHintSeen = stored('switch-hint-seen') === '1';
let outlineButtons = [];
let rowButtons = [];

function readProgress() {
  try {
    const saved = JSON.parse(stored('progress') ?? '{}');
    return Object.assign(Object.create(null), saved);
  } catch {
    return Object.create(null);
  }
}

function circuitKey(entry) {
  return entry.processor + '/' + entry.circuit_id;
}

function rowKey(entry, row) {
  return circuitKey(entry) + '/' + row;
}

function validRecord(entry, record) {
  const validBits = value => typeof value === 'string' && value.length === entry.nOut && /^[01]+$/.test(value);
  return record && validBits(record.chain) && validBits(record.local) && validBits(record.prediction) &&
    Number.isFinite(record.time) && Math.abs(record.time) <= 8.64e15;
}

function recordFor(entry, row) {
  const record = progress[rowKey(entry, row)];
  return validRecord(entry, record) ? record : null;
}

let submissions = 0;
const savedSubmission = new Map();

async function saveCheck(entry, record, submission) {
  const key = rowKey(entry, record.row);
  function save() {
    // Checks can finish out of order. An older one must not replace a newer answer for the same row.
    if (savedSubmission.get(key) > submission) return;
    const entries = new Map(course.lessons.map(lesson => [circuitKey(lesson.circuits[0]), lesson.circuits[0]]));
    for (const [key, saved] of Object.entries(readProgress())) {
      const circuit = entries.get(key.slice(0, key.lastIndexOf('/')));
      const current = progress[key];
      if (circuit && !validRecord(circuit, saved)) continue;
      if (!current || (circuit && !validRecord(circuit, current)) || saved?.time > current.time) progress[key] = saved;
    }
    progress[key] = record;
    savedSubmission.set(key, submission);
    store('progress', JSON.stringify(progress));
  }

  try {
    if (navigator.locks) return await navigator.locks.request('gate-school:progress', save);
  } catch { /* Storage can still work where Web Locks are unavailable. */ }
  save();
}

function checkedCount(entry) {
  return Array.from({ length: 2 ** entry.nIn }, (_, row) => recordFor(entry, row)).filter(Boolean).length;
}

function isComplete(lesson) {
  const entry = lesson.circuits[0];
  return checkedCount(entry) === 2 ** entry.nIn;
}

function renderOutline() {
  outlineButtons = course.lessons.map((lesson, index) => {
    const li = element('li');
    const button = element('button', 'lesson-item');
    button.type = 'button';
    const number = element('span', 'lesson-index', String(index + 1).padStart(2, '0'));
    button.append(number, ' ', element('span', 'lesson-name', t.lessonNames[lesson.key]), ' ',
      element('span', 'lesson-done'));
    button.addEventListener('click', () => {
      if (active.index !== index) selectLesson(index);
    });
    li.append(button);
    return { li, button };
  });
  at('lessons').replaceChildren(...outlineButtons.map(({ li }) => li));
  updateProgress();
}

function updateProgress() {
  const done = course.lessons.filter(isComplete).length;
  at('progress').max = course.lessons.length;
  at('progress').value = done;
  at('progress-caption').textContent = format('lessonProgress', { done, total: course.lessons.length });
  outlineButtons.forEach(({ button }, i) => {
    const lesson = course.lessons[i];
    const complete = isComplete(lesson);
    if (i === active.index) button.setAttribute('aria-current', 'step');
    else button.removeAttribute('aria-current');
    button.lastElementChild.textContent = complete ? '✓' : '○';
    button.lastElementChild.setAttribute('aria-hidden', 'true');
    if (complete) button.setAttribute('aria-description', t.finish);
    else button.removeAttribute('aria-description');
  });
}

function setInputs(inputs) {
  active.inputs = inputs;
  active.prediction.fill(null);
  resetCheck();
}

function resetCheck() {
  active.pending = false;
  active.checkError = false;
  active.revealed = null;
  active.receipt = null;
  active.autoCheck = false;
  active.request++;
  updateInputs();
  updatePrediction();
  updateResult();
}

function inputRow(inputs) {
  return inputs.reduce((row, bit, i) => row | bit << i, 0);
}

function updateInputs() {
  const row = inputRow(active.inputs);
  rowButtons.forEach((button, i) => button.setAttribute('aria-pressed', String(row === i)));
  at('current-inputs').replaceChildren(...inputNames(active.entry).map((name, i) =>
    element('span', '', name + '=' + active.inputs[i])));
  active.draw?.(active.inputs, active.revealed?.signals);
}

function updatePrediction() {
  at('prediction-bits').querySelectorAll('input').forEach(input => {
    input.checked = active.prediction[Number(input.name)] === Number(input.value);
    input.disabled = !active.circuit;
  });
  at('check').setAttribute('aria-disabled', String(!active.circuit || active.pending || active.prediction.includes(null)));
  at('check-text').textContent = active.pending ? t.checking : t.check;
}

function renderPrediction() {
  const groups = outputNames(active.entry).map((name, i) => {
    const fieldset = element('fieldset', 'bit-group');
    fieldset.append(element('legend', '', active.entry.nOut === 1 ? t.output + ' ' + name : name));
    const choices = element('div', 'bit-choices');
    for (const bit of [0, 1]) {
      const label = element('label', 'bit-choice');
      const input = element('input', 'sr-only');
      input.type = 'radio';
      input.name = String(i);
      input.value = String(bit);
      input.addEventListener('change', () => {
        active.prediction[i] = bit;
        resetCheck();
      });
      label.append(input, element('span', '', bit));
      choices.append(label);
    }
    fieldset.append(choices);
    return fieldset;
  });
  at('prediction-bits').replaceChildren(...groups);
  updatePrediction();
}

function receiptLine(receipt, title, value) {
  const line = element('div', 'receipt-line');
  const term = element('dt', '', title);
  const description = element('dd');
  description.append(value);
  line.append(term, description);
  receipt.append(line);
}

function updateResult() {
  const result = at('check-result');
  const record = active.receipt;
  const parts = [];
  if (active.checkError) parts.push(element('p', 'error', t.checkError));
  if (!record || record.row !== inputRow(active.inputs)) {
    parts.push(element('div', 'waiting', t.awaiting));
    result.replaceChildren(...parts);
    return;
  }

  const match = record.chain === record.prediction;
  const agreement = record.chain === record.local;
  const status = element('p', 'verdict ' + (match && agreement ? 'verdict-good' : 'verdict-warn'),
    (match ? '✓ ' : '○ ') + (match ? t.correct : t.incorrect));
  const receipt = element('dl', 'receipt');
  const { circuit_id: id, processor } = active.entry;
  const pins = outputNames(active.entry);
  const outputs = bits => pins.map((pin, i) => pin + ' = ' + bits[i]).join(', ');
  const summary = element('p', 'chain-result', format('chainResult', { id, outputs: outputs(record.chain) }));
  if (!agreement) {
    parts.push(element('p', 'error', t.mismatch));
    receiptLine(receipt, t.localOutput, outputs(record.local));
  }
  const link = element('a', '', processor + ' ');
  const arrow = element('span', '', '↗');
  arrow.setAttribute('aria-hidden', 'true');
  link.append(arrow);
  link.href = explorer(processor);
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.setAttribute('aria-label', format('explorerLink', { address: processor }));
  receiptLine(receipt, t.contractAddress, link);
  const time = element('time', '', new Intl.DateTimeFormat(language === 'zh' ? 'zh-CN' : 'en', {
    dateStyle: 'medium', timeStyle: 'medium'
  }).format(record.time));
  time.dateTime = new Date(record.time).toISOString();
  receiptLine(receipt, t.checkedAt, time);
  result.replaceChildren(status, summary, ...parts, receipt);
}

function renderTruth() {
  const focusedRow = rowButtons.indexOf(document.activeElement);
  const entry = active.entry;
  const total = 2 ** entry.nIn;
  at('row-count').textContent = format('rowsChecked', { done: checkedCount(entry), total });
  const table = element('table', 'truth-table');
  table.setAttribute('aria-labelledby', 'truth-title');
  const pins = inputNames(entry);
  const pinLabels = pins.join(' ');
  const inputHeader = element('th', 'truth-row-label', pinLabels);
  inputHeader.scope = 'row';
  const outputHeader = element('th', 'truth-row-label', outputNames(entry).join(' · '));
  outputHeader.scope = 'row';
  const inRow = element('tr');
  const outRow = element('tr');
  inRow.append(inputHeader);
  outRow.append(outputHeader);
  rowButtons = [];
  for (let row = 0; row < total; row++) {
    const inputs = inputsFor(row, entry.nIn);
    const record = recordFor(entry, row);
    const inputCell = element('td');
    const button = element('button', 'row-button', inputs.join(' '));
    button.type = 'button';
    button.setAttribute('aria-label', format('inputRow', {
      bits: inputs.join(' '), inputs: pins.map((pin, i) => pin + '=' + inputs[i]).join(', ')
    }));
    button.addEventListener('click', () => {
      if (row !== inputRow(active.inputs)) setInputs(inputs);
    });
    rowButtons.push(button);
    inputCell.append(button);
    inRow.append(inputCell);
    const cell = element('td', 'truth-output');
    if (record) {
      const status = record.chain !== record.local ? t.rowMismatch : record.chain === record.prediction ? t.rowMatches : t.rowMissed;
      cell.dataset.state = record.chain === record.local && record.chain === record.prediction ? 'correct' : 'review';
      cell.title = status + ' · ' + format('predictedAs', { bits: record.prediction });
      cell.append(element('span', 'sr-only', status + '. '), element('span', '', [...record.chain].join(' ')));
    } else {
      cell.append(element('span', 'sr-only', t.rowUnchecked), element('span', '', '·'));
      cell.lastElementChild.setAttribute('aria-hidden', 'true');
    }
    outRow.append(cell);
  }
  const body = element('tbody');
  body.append(inRow, outRow);
  table.append(body);
  at('truth-table').replaceChildren(table);
  rowButtons[focusedRow]?.focus({ preventScroll: true });
  updateInputs();
}

function renderAdvance() {
  const area = at('advance');
  area.replaceChildren();
  if (!isComplete(active.lesson)) return;
  const hasNext = active.index < course.lessons.length - 1;
  const complete = course.lessons.every(isComplete);
  area.append(element('p', 'completion', '✓ ' + (complete ? t.finishCourse : t.finish)));
  if (hasNext) {
    const next = element('button', 'button secondary', t.next + ' →');
    next.type = 'button';
    next.addEventListener('click', () => {
      selectLesson(active.index + 1);
      at('lesson-title').focus();
    });
    area.append(next);
  } else {
    const link = element('a', 'button secondary', t.openBuilder + ' →');
    link.href = './build.html';
    const daily = element('a', 'button secondary', t.openDaily + ' →');
    daily.href = './daily.html';
    area.append(link, daily);
  }
}

function renderDiagram() {
  at('gate-count').textContent = format('gateCount', { count: active.circuit?.gates.length ?? active.entry.gates });
  const host = at('diagram');
  at('connections').hidden = !active.circuit;
  at('switch-hint').hidden = !active.circuit || switchHintSeen;
  if (active.circuit) {
    active.draw = drawDiagram(host, active.circuit, t.lessonNames[active.lesson.key], i => {
      if (!switchHintSeen) {
        switchHintSeen = true;
        store('switch-hint-seen', '1');
        at('switch-hint').hidden = true;
      }
      const inputs = active.inputs.slice();
      inputs[i] ^= 1;
      setInputs(inputs);
    }, at('connection-list'));
  } else {
    host.removeAttribute('tabindex');
    host.removeAttribute('role');
    host.removeAttribute('aria-label');
    const status = element('div', 'board-status', active.loadError ? t.loadError : t.loadCircuit);
    status.setAttribute('role', 'status');
    if (active.loadError) {
      const retry = element('button', 'button board-button', t.retry);
      retry.type = 'button';
      retry.addEventListener('click', () => loadCircuit(active));
      status.append(retry);
    }
    host.replaceChildren(status);
  }
  updateInputs();
  updatePrediction();
}

function renderLesson() {
  const { lesson, index } = active;
  at('lesson-position').textContent = format('lessonNumber', { index: index + 1, total: course.lessons.length });
  at('lesson-title').textContent = t.lessonNames[lesson.key];
  at('explanation').textContent = t.explanations[lesson.key];
  textbookSymbol(at('symbol'), lesson.key);
  renderPrediction();
  renderTruth();
  renderDiagram();
  updateResult();
  renderAdvance();
}

async function loadCircuit(state) {
  state.loadError = false;
  if (state === active) renderDiagram();
  const { entry } = state;
  try {
    checkedChain ??= rpc.chainId().then(id => {
      if (id !== course.chain.chainId) throw new Error('Unexpected chain ID');
    }).catch(error => {
      checkedChain = null;
      throw error;
    });
    await checkedChain;
    const data = await rpc.netlist(entry.processor, entry.circuit_id);
    if (data.length !== entry.gates * 7) throw new Error('Unexpected netlist size');
    state.circuit = decodeNand(data, entry.nIn, entry.nOut);
    cache.set(circuitKey(entry), state.circuit);
  } catch (error) {
    state.loadError = true;
    console.warn(error);
  }
  if (state === active) {
    renderDiagram();
    if (state.circuit && state.autoCheck) {
      state.autoCheck = false;
      void check();
    }
  }
}

function parseBits(value, count) {
  return value?.length === count && /^[01]+$/.test(value) ? [...value].map(Number) : null;
}

function selectLesson(index, params) {
  const lesson = course.lessons[index];
  const entry = lesson.circuits[0];
  const inputParam = params?.get('inputs');
  const inputs = parseBits(inputParam, entry.nIn);
  const prediction = parseBits(params?.get('predict'), entry.nOut);
  active = {
    lesson, index, entry, inputs: inputs ?? Array(entry.nIn).fill(0),
    prediction: prediction ?? Array(entry.nOut).fill(null),
    circuit: cache.get(circuitKey(entry)), request: 0, pending: false,
    autoCheck: params?.get('check') === '1' && prediction !== null && (inputParam === null || inputs !== null)
  };
  store('lesson', lesson.key);
  updateProgress();
  renderLesson();
  if (!active.circuit) loadCircuit(active);
}

async function check(userInitiated = false) {
  if (at('check').getAttribute('aria-disabled') === 'true') return;
  if (userInitiated && !at('xlayer-intro').hidden) {
    at('xlayer-intro').hidden = true;
    store('xlayer-intro-seen', '1');
  }
  const state = active;
  const { entry } = state;
  const request = ++state.request;
  const submission = ++submissions;
  const input = pack(state.inputs);
  const row = inputRow(state.inputs);
  const prediction = state.prediction.join('');
  const local = evaluate(state.circuit, input);
  state.pending = true;
  state.checkError = false;
  state.receipt = null;
  state.revealed = local;
  updateInputs();
  updatePrediction();
  updateResult();
  try {
    const chain = await rpc.eval(entry.processor, entry.circuit_id, input);
    const chainBits = unpack(chain, entry.nOut);
    if (hex(chain) !== hex(pack(chainBits))) throw new Error('Invalid packed output');
    const record = { row, prediction, chain: chainBits.join(''), local: local.outputBits.join(''), time: Date.now() };
    await saveCheck(entry, record, submission);
    updateProgress();
    renderTruth();
    renderAdvance();
    if (state === active && request === state.request) state.receipt = record;
  } catch (error) {
    if (state === active && request === state.request) state.checkError = true;
    console.warn(error);
  } finally {
    if (state === active && request === state.request) {
      state.pending = false;
      updatePrediction();
      updateResult();
    }
  }
}

let loading = true;
async function load() {
  loading = true;
  showPageStatus(at('course-status'), 'loadCourse');
  try {
    course = await getCourse();
    rpc = new XLayerClient(course.chain.rpc);
    at('course-grid').hidden = false;
    at('course-status').hidden = true;
    const params = new URLSearchParams(location.search);
    const requested = params.get('lesson');
    const requestedIndex = course.lessons.findIndex(lesson => lesson.key === requested);
    const savedIndex = course.lessons.findIndex(lesson => lesson.key === stored('lesson'));
    const index = requestedIndex >= 0 ? requestedIndex : Math.max(0, savedIndex);
    selectLesson(index, requested === null || requestedIndex >= 0 ? params : undefined);
    renderOutline();
  } catch (error) {
    course = null;
    at('course-grid').hidden = true;
    showPageStatus(at('course-status'), 'courseError', load);
    console.warn(error);
  } finally {
    loading = false;
  }
}

initShell('course', () => {
  if (active && course) {
    renderOutline();
    renderLesson();
  } else {
    showPageStatus(at('course-status'), loading ? 'loadCourse' : 'courseError', loading ? null : load);
  }
});
at('xlayer-intro').hidden = stored('xlayer-intro-seen') === '1';
at('check').addEventListener('click', () => check(true));
load();
