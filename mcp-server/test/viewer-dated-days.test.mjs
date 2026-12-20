import test from 'node:test';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { timeAxis } from '../viewer/public/time-axis.js';
import assert from 'node:assert/strict';
import { nativeTimeText, nativeDurationText, datedDay, dayOrigin } from '../viewer/public/temporal-layout.js';
import { formatModelInterval } from '../viewer/public/structure-model.js';
import { timeLabel, lengthLabel } from '../viewer/public/chart-model.js';
import { parseTimeQuery } from '../viewer/public/time-query.js';

const unit = 'day since 1750-01-01';

test('a declared day origin labels instants, while models, links and durations keep their units', () => {
  assert.equal(nativeTimeText(34188, unit), '10 Aug 1843');
  assert.equal(nativeTimeText(34188.5, unit), '10 Aug 1843, 12:00');
  assert.equal(nativeTimeText(-1, unit), '31 Dec 1749');
  assert.equal(nativeDurationText(110, unit), '110 days');
  assert.equal(nativeDurationText(1, unit), '1 day');
  assert.equal(timeLabel(34188, { unit, span: 110 }), '10 Aug 1843');
  assert.equal(lengthLabel(34188, 34298, unit), '110 days');
  assert.equal(formatModelInterval({ start: 34188, end: 34189 }, unit), '1843-08-10 → 1843-08-11 · 34188 → 34189 day since 1750-01-01');
});

test('date search resolves to exact native offsets, including leap days and reverse ranges', () => {
  assert.deepEqual(parseTimeQuery('1843-08-10', { unit }), { start: 34188, end: 34189, label: '1843-08-10' });
  assert.equal(parseTimeQuery('34188', { unit }).start, 34188);
  assert.deepEqual(parseTimeQuery('1843-08-18 to 1843-08-10', { unit }), { start: 34188, end: 34196, label: '1843-08-10 to 1843-08-18' });
  const leap = parseTimeQuery('1844-02-29', { unit });
  assert.equal(datedDay(leap.start, unit), '1844-02-29');
  assert.equal(datedDay(leap.end, unit), '1844-03-01');
  assert.equal(datedDay(0, 'days since 1970-01-01'), '1970-01-01');
  assert.equal(parseTimeQuery('1843-02-29', { unit }), null);
  assert.equal(datedDay(1e300, unit), null);
});

test('other clocks and invalid origins retain numeric labels', () => {
  for (const other of ['day', 'day since 2001-02-29', 'days since purchase', 'hour since 1750-01-01', 'turn']) {
    assert.equal(dayOrigin(other), null);
    assert.equal(nativeTimeText(12, other), '12 ' + other);
    assert.equal(parseTimeQuery('1843-08-10', { unit: other }), null);
  }
});

test('a date search opens the exact day even in a model covering centuries', () => {
  const source = readFileSync(new URL('../viewer/public/view.js', import.meta.url), 'utf8');
  const start = source.indexOf('function showSpan(');
  const fn = source.slice(start, source.indexOf('\n}', start) + 2);
  const frames = [];
  const context = vm.createContext({ ...timeAxis({ earliest: 0, present: 73000, calendar: false }), dayOrigin, data: { timeUnit: unit },
    calendarTime: false, playing: false, building: () => false, apply() {}, syncPanel() {}, syncURL() {}, setView(a, b) { frames.push([a, b]); } });
  vm.runInContext(fn, context);
  const date = parseTimeQuery('1843-08-10', { unit });
  assert.equal(context.showSpan(date.start, date.end), true);
  assert.deepEqual(frames.pop(), [34188, 34189]);
  assert.ok(context.now >= date.start && context.now < date.end);
  context.showSpan(34189, 34188); assert.deepEqual(frames.pop(), [34188, 34189]);
  context.data.timeUnit = 'ticks';
  context.showSpan(34188, 34189); const [a, b] = frames.pop(); assert.ok(b - a > 1, 'numeric searches retain a surrounding window');
});
