import { copyText, format, getCourse, initShell, outputNames, showPageStatus, store, stored, t } from './common.mjs';
import { MAX_GATES, puzzleForDate, scoreDesign } from './daily.mjs';
import { hex, inputsFor, pack, unpack } from './engine/netlist.mjs';
import { XLayerClient } from './engine/xlayer.mjs';
import { createNandEditor, renderDesignTable, updateBlifLink } from './nand-editor.mjs';

const at = id => document.getElementById(id);
const resultText = at('result-text');
let date;
let puzzle;
let chainId;
let design;
let referenceRows = [];
let readStatus = '';
let loading = true;

function puzzleName() {
  if (!puzzle.name) return t.dailyMystery;
  const name = puzzle.name.split('(')[0].toLowerCase();
  return t.lessonNames[name] ?? t.dailyNames[name] ?? puzzle.name;
}

const editor = createNandEditor(at('daily-grid'), {
  limit: MAX_GATES,
  title: puzzleName,
  gateUse: (count, limit) => format('dailyGateUse', { count, limit }),
  onChange: renderDesign
});

function renderPuzzle() {
  at('daily-puzzle').textContent = format('dailyPuzzleDate', { date, puzzle: puzzleName() });
  at('daily-par').textContent = format('dailyPar', puzzle.par);
  at('daily-ports').textContent = format('dailyOutputOrder', { pins: outputNames(puzzle).join(' · ') });
}

function renderTable() {
  renderDesignTable(at('target-table'), puzzle, design, referenceRows.length ? referenceRows : undefined);
}

function renderBest(score) {
  const key = 'daily-best:' + puzzle.key;
  let best = Number(stored(key));
  if (!Number.isInteger(best) || best < puzzle.nOut || best > MAX_GATES) best = null;
  if (score.correct && (best === null || score.gates < best)) {
    best = score.gates;
    store(key, best);
  }
  const host = at('daily-best');
  host.hidden = best === null;
  host.textContent = best === null ? '' : format('dailyBest', { count: best });
}

function renderDesign(gates, circuit) {
  design = circuit;
  renderTable();
  const score = scoreDesign(gates, puzzle);
  at('target-match').textContent = format('dailyGateScore', score);
  const verdict = at('daily-verdict');
  verdict.className = 'verdict' + (score.correct ? ' verdict-good' : '');
  if (score.correct) {
    const extra = score.gates - score.par;
    const key = score.beatsPar ? 'dailyFewer' : (extra === 0 ? 'dailyEqual' : 'dailyMore');
    verdict.textContent = format(key, { count: extra });
  } else if (score.firstMismatchRow !== null) {
    const row = score.firstMismatchRow;
    verdict.textContent = format('dailyWrongRow', { row, inputs: inputsFor(row, puzzle.nIn).join(' ') });
  } else {
    verdict.textContent = format('dailyIncomplete', { count: puzzle.nOut });
  }

  renderBest(score);
  at('daily-actions').hidden = !score.correct;
  updateBlifLink(at('export-blif'), score.correct ? circuit : null, puzzle);
  resultText.hidden = true;
  at('copy-status').textContent = '';
  if (score.correct) {
    const url = new URL('./daily.html', location.href);
    url.searchParams.set('date', date);
    resultText.value = format('dailyShare', { ...score, date, puzzle: puzzleName(), key: puzzle.key, url });
  } else {
    resultText.value = '';
  }
}

function renderReadStatus() {
  const checking = readStatus === 'checking';
  const button = at('check-par');
  button.disabled = checking;
  button.textContent = checking ? t.checking : t.dailyCheckPar;
  at('chain-status').textContent = readStatus ? t[readStatus] : '';
}

async function checkPar() {
  if (readStatus === 'checking') return;
  const { par, nIn, nOut, truth_table_lsb_first: expected } = puzzle;
  referenceRows = [];
  readStatus = 'checking';
  renderReadStatus();
  renderTable();
  try {
    const course = await getCourse();
    const client = new XLayerClient(course.chain.rpc);
    if (await client.chainId() !== chainId) throw new Error('Unexpected chain ID');
    for (let row = 0; row < expected.length; row++) {
      const data = await client.eval(par.processor, par.circuit_id, pack(inputsFor(row, nIn)));
      const bits = unpack(data, nOut);
      if (hex(data) !== hex(pack(bits))) throw new Error('Invalid packed output');
      referenceRows.push(bits.join(''));
    }
    readStatus = referenceRows.every((bits, row) => bits === expected[row]) ? 'dailyReadMatches' : 'dailyReadDiffers';
  } catch (error) {
    readStatus = 'dailyReadError';
    console.warn(error);
  }
  renderTable();
  renderReadStatus();
}

async function load() {
  loading = true;
  showPageStatus(at('daily-status'), 'dailyLoading');
  try {
    const response = await fetch(new URL('../data/daily_puzzles.json', import.meta.url));
    if (!response.ok) throw new Error('Daily puzzle data unavailable');
    const daily = await response.json();
    const requestedDate = new URLSearchParams(location.search).get('date');
    const requestedPuzzle = puzzleForDate(requestedDate, daily.puzzles);
    date = requestedPuzzle ? requestedDate : new Date().toISOString().slice(0, 10);
    const selected = requestedPuzzle ?? puzzleForDate(date, daily.puzzles);
    if (!selected) throw new Error('No daily puzzle found');
    chainId = daily.chain.chainId;
    puzzle = {
      ...selected,
      inputLabels: t.dailyInputPins.slice(0, selected.nIn),
      outputLabels: selected.nOut === 1 ? [t.y] :
        Array.from({ length: selected.nOut }, (_, index) => format('dailyOutputPin', { index }))
    };
    renderPuzzle();
    renderReadStatus();
    editor.setTarget(puzzle);
    at('daily-puzzle').hidden = false;
    at('daily-grid').hidden = false;
    at('daily-status').hidden = true;
  } catch (error) {
    puzzle = null;
    showPageStatus(at('daily-status'), 'dailyLoadError', load);
    console.warn(error);
  } finally {
    loading = false;
  }
}

initShell('daily', () => {
  if (puzzle) {
    renderPuzzle();
    renderReadStatus();
    editor.render();
  } else {
    showPageStatus(at('daily-status'), loading ? 'dailyLoading' : 'dailyLoadError', loading ? null : load);
  }
});
at('check-par').addEventListener('click', checkPar);
at('copy-result').addEventListener('click', async () => {
  const value = resultText.value;
  const copied = await copyText(resultText);
  if (value !== resultText.value) {
    resultText.hidden = true;
    return;
  }
  resultText.hidden = copied;
  at('copy-status').textContent = copied ? t.copied : t.dailyCopyFallback;
});
load();
