import { copyText, element, explorer, getCourse, initShell, inputNames, outputNames, showPageStatus, t } from './common.mjs';
import { inputsFor } from './engine/netlist.mjs';

const at = id => document.getElementById(id);
let course;
let loading = true;
let copyStatus = '';
const courseUrl = new URL('./', document.URL).href;
at('share-url').value = courseUrl;
at('share').href = courseUrl;

function worksheetLesson(lesson, index) {
  const entry = lesson.circuits[0];
  const { nIn, nOut } = entry;
  const section = element('section', 'worksheet-lesson');
  const title = element('h3', '', (index + 1) + '. ' + t.lessonNames[lesson.key]);
  title.id = 'worksheet-title-' + index;
  const meta = element('div', 'worksheet-address');
  const addr = element('a', '', entry.processor);
  addr.href = explorer(entry.processor);
  addr.target = '_blank';
  addr.rel = 'noopener noreferrer';
  meta.append(addr, element('span', '', t.circuitId + ' #' + entry.circuit_id));
  const table = element('table', 'standard-table');
  table.setAttribute('aria-labelledby', title.id);
  const head = element('thead');
  const heading = element('tr');
  for (const name of [...inputNames(entry), ...outputNames(entry)]) {
    const th = element('th', '', name);
    th.scope = 'col';
    heading.append(th);
  }
  head.append(heading);
  const body = element('tbody');
  for (let row = 0; row < 2 ** nIn; row++) {
    const line = element('tr');
    inputsFor(row, nIn).forEach(bit => line.append(element('td', '', bit)));
    for (let i = 0; i < nOut; i++) line.append(element('td'));
    body.append(line);
  }
  table.append(head, body);
  section.append(title, meta, table);
  return section;
}

function render() {
  at('worksheet-lessons').replaceChildren(...course.lessons.map(worksheetLesson));
}

async function load() {
  loading = true;
  showPageStatus(at('worksheet-status'), 'loadCourse');
  try {
    course = await getCourse();
    render();
    at('worksheet-status').hidden = true;
    at('worksheet').hidden = false;
    at('print').disabled = false;
  } catch (error) {
    course = null;
    showPageStatus(at('worksheet-status'), 'courseError', load);
    console.warn(error);
  } finally {
    loading = false;
  }
}

initShell('teacher', () => {
  at('copy-status').textContent = copyStatus ? t[copyStatus] : '';
  if (course) render();
  else showPageStatus(at('worksheet-status'), loading ? 'loadCourse' : 'courseError', loading ? null : load);
});
at('copy-link').addEventListener('click', async () => {
  copyStatus = await copyText(at('share-url')) ? 'copied' : 'copyLinkFailed';
  at('copy-status').textContent = t[copyStatus];
});
at('print').addEventListener('click', () => window.print());
load();
