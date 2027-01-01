import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { setImmediate } from 'node:timers/promises';
import { openPage } from './page.mjs';
import { XLayerClient } from '../js/engine/xlayer.mjs';

const course = JSON.parse(await readFile(new URL('../lessons/lessons.json', import.meta.url), 'utf8'));
const nand = course.lessons[0].circuits[0];
const rowKey = row => nand.processor + '/' + nand.circuit_id + '/' + row;

async function openNand(t) {
  t.mock.method(XLayerClient.prototype, 'chainId', async () => course.chain.chainId);
  t.mock.method(XLayerClient.prototype, 'netlist', async () => Uint8Array.of(0, 0, 0, 2, 0, 0, 3));
  const evaluate = t.mock.method(XLayerClient.prototype, 'eval', async () => Uint8Array.of(1));
  const { at, saved } = await openPage(t, 'course', course, '?lesson=nand&predict=0');
  return {
    at, saved, evaluate,
    check: () => at('check').dispatchEvent(new Event('click')),
    predict: bit => at('prediction-bits').querySelectorAll('input')[bit].dispatchEvent(new Event('change')),
    verdict: () => at('check-result').children.find(node => node.className.startsWith('verdict'))?.textContent,
    records: () => JSON.parse(saved.get('gate-school:progress'))
  };
}

test('editing a checked prediction clears its verdict and keeps the checked row', async t => {
  const { at, check, predict, verdict } = await openNand(t);
  check();
  await setImmediate();
  assert.equal(verdict(), '○ Prediction differed');

  predict(1);
  assert.equal(verdict(), undefined);
  assert.equal(at('row-count').textContent, '1 / 4 checked');

  check();
  await setImmediate();
  assert.equal(verdict(), '✓ Prediction matched');
});

test('a delayed check records the submitted prediction without grading an edit', async t => {
  const { check, predict, verdict, records } = await openNand(t);
  check();
  predict(1);
  await setImmediate();

  assert.equal(records()[rowKey(0)].prediction, '0');
  assert.equal(verdict(), undefined);
});

test('an older check that finishes last does not replace a newer answer', async t => {
  const { check, evaluate, predict, records } = await openNand(t);
  let finishFirst;
  evaluate.mock.mockImplementationOnce(() => new Promise(resolve => { finishFirst = resolve; }));
  check();
  predict(1);
  check();
  await setImmediate();
  assert.equal(records()[rowKey(0)].prediction, '1');

  finishFirst(Uint8Array.of(1));
  await setImmediate();
  assert.equal(records()[rowKey(0)].prediction, '1');
});

test('a failed recheck clears the old verdict and keeps the checked row', async t => {
  const { at, check, evaluate, verdict } = await openNand(t);
  check();
  await setImmediate();
  assert.equal(verdict(), '○ Prediction differed');

  t.mock.method(console, 'warn', () => {});
  evaluate.mock.mockImplementationOnce(async () => { throw new Error('Read failed'); });
  check();
  await setImmediate();

  assert.ok(at('check-result').children.some(node => node.className === 'error'));
  assert.equal(verdict(), undefined);
  assert.equal(at('row-count').textContent, '1 / 4 checked');
});

test('saving a check keeps a row another tab saved since this page opened', async t => {
  const { at, saved, check, records } = await openNand(t);
  const other = { row: 1, prediction: '1', local: '1', chain: '1', time: 1700000000000 };
  saved.set('gate-school:progress', JSON.stringify({ [rowKey(1)]: other }));
  check();
  await setImmediate();

  assert.deepEqual(records()[rowKey(1)], other);
  assert.equal(at('row-count').textContent, '2 / 4 checked');
});

test('simultaneous checks wait for the other tab before reading its saved rows', async t => {
  const { saved, check, records, at } = await openNand(t);
  let release;
  const writing = new Promise(resolve => { release = resolve; });
  navigator.locks = { request: (_, save) => writing.then(save) };

  check();
  await setImmediate();
  assert.equal(at('row-count').textContent, '0 / 4 checked');
  saved.set('gate-school:progress', JSON.stringify({
    [rowKey(1)]: { row: 1, prediction: '1', local: '1', chain: '1', time: 1700000000000 }
  }));
  release();
  await setImmediate();

  assert.deepEqual(Object.keys(records()).sort(), [rowKey(0), rowKey(1)]);
  assert.equal(at('row-count').textContent, '2 / 4 checked');
});
