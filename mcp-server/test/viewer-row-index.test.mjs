import test from 'node:test';
import assert from 'node:assert/strict';
import { indexTemporalRows } from '../viewer/public/row-index.js';

const ada = { id: 'ada' }, group = { id: 'household' };
const rows = [
  { measure: { id: 'x.1', processId: 'balance', owner: ada }, group, z: 1 },
  { measure: { id: 'y' }, group: { id: 'world' }, z: 2 },
  { measure: { id: 'balance', processId: 'balance', owner: ada }, group: ada, z: 3 },
  { measure: { id: 'x.2', processId: 'balance', owner: ada }, group, z: 4 },
  { measure: { id: 'other', owner: ada }, group: ada, z: 5 },
];
const ownerOf = (measure) => measure.owner ?? null;
const index = indexTemporalRows(rows, ownerOf);

test('event threads respect process ids, one row per curve in display order even when ids repeat', () => {
  for (const processIds of [[], ['y', 'balance', 'y'], ['unknown', 'x.1'], ['other', 'balance'], ['balance']]) {
    const expected = rows.filter(({ measure }) => processIds.includes(measure.processId ?? measure.id));
    assert.deepEqual(index.touched(processIds), expected);
  }
  assert.deepEqual(index.touched(), []);
});

test('attachments accept either measure or process and either group or owner without double counting', () => {
  for (const id of ['balance', 'x.1', 'x.2', 'other', 'y', 'missing', 'ada', 'household', 'world']) {
    assert.deepEqual(index.attached('process', id), rows.filter(({ measure }) => measure.id === id || measure.processId === id));
    assert.deepEqual(index.attached('referent', id), rows.filter((row) => row.group.id === id || ownerOf(row.measure)?.id === id));
    assert.deepEqual(index.attached('event', id), []);
  }
});

test('only membership is indexed, layout, sample visibility and playhead remain live', () => {
  const match = index.owned(ada);
  assert.deepEqual(match, rows.filter((row) => ownerOf(row.measure) === ada));
  assert.deepEqual(index.owned(null), [rows[1]]);
  assert.deepEqual(index.owned(undefined), []);
  assert.equal(match[0], rows[0]);
  rows[0].visible = false;
  assert.equal(index.attached('process', 'balance')[0].visible, false);
  delete rows[0].visible;
});
