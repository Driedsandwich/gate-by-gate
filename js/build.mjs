import { copyText, element, format, getCourse, initShell, outputNames, showPageStatus, t } from './common.mjs';
import { hex } from './engine/netlist.mjs';
import { createNandEditor, renderDesignTable, updateBlifLink } from './nand-editor.mjs';

const at = id => document.getElementById(id);
const limit = 6;
let targets;
let target;
let copyStatus = '';
let loading = true;

const editor = createNandEditor(at('build-grid'), {
  limit,
  title: () => t.lessonNames[target.key],
  gateUse: count => format('gateUse', { count }),
  onChange: (_, circuit, data) => {
    const entry = target.circuits[0];
    at('build-ports').textContent = outputNames(entry).join(' · ');
    const matches = renderDesignTable(at('target-table'), entry, circuit);
    at('target-match').textContent = circuit
      ? format('targetMatch', { done: matches, total: entry.truth_table_lsb_first.length })
      : format('buildIncomplete', { count: entry.nOut });

    at('dimensions').textContent = format('dimensions', { inputs: entry.nIn, outputs: entry.nOut });
    at('hex').value = data ? hex(data) : '';
    at('copy-hex').disabled = !data;
    updateBlifLink(at('export-blif'), circuit);
    copyStatus = '';
    at('copy-status').textContent = '';
  }
});

function chooseTarget(key) {
  target = targets.find(lesson => lesson.key === key);
  renderTargets();
  editor.setTarget(target.circuits[0]);
}

function renderTargets() {
  const options = targets.map(lesson => {
    const option = element('option', '', t.lessonNames[lesson.key]);
    option.value = lesson.key;
    return option;
  });
  at('target').replaceChildren(...options);
  at('target').value = target.key;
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
    renderTargets();
    editor.render();
    copyStatus = previousStatus;
    at('copy-status').textContent = copyStatus ? t[copyStatus] : '';
  } else {
    showPageStatus(at('build-status'), loading ? 'loadCourse' : 'courseError', loading ? null : load);
  }
});
at('target').addEventListener('change', event => chooseTarget(event.target.value));
at('copy-hex').addEventListener('click', async () => {
  copyStatus = await copyText(at('hex')) ? 'copied' : 'selectCopy';
  at('copy-status').textContent = t[copyStatus];
});
load();
