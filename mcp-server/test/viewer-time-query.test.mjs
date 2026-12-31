import test from 'node:test';
import assert from 'node:assert/strict';
import { parseTimeQuery } from '../viewer/public/time-query.js';

const years = { unit: 'year', present: 2025 };
const span = (query, clock = years) => { const found = parseTimeQuery(query, clock); return found && [found.start, found.end, found.label]; };

test('calendar years, ranges and eras read as the views label them', () => {
  assert.deepEqual(span('1914'), [1914, 1915, '1914']);
  assert.deepEqual(span('1914-1945'), [1914, 1946, '1914 to 1945']);
  assert.deepEqual(span('1914–1945'), [1914, 1946, '1914 to 1945']);
  assert.deepEqual(span('from 1914 to 1945'), [1914, 1946, '1914 to 1945']);
  assert.deepEqual(span('1945 to 1914'), [1914, 1946, '1914 to 1945']);
  assert.deepEqual(span('500 BCE'), [-500, -499, '500 BCE']);
  assert.deepEqual(span('300 BCE to 100 CE'), [-300, 101, '300 BCE to 100']);
  assert.deepEqual(span('500-300 bce'), [-500, -299, '500 BCE to 300 BCE']);
  assert.deepEqual(span('AD 800'), [800, 801, '800']);
  assert.deepEqual(span('10,000 BCE'), [-10000, -9999, '10,000 BCE']);
});

test('decades, centuries and millennia', () => {
  assert.deepEqual(span('the 1990s'), [1990, 2000, 'the 1990s']);
  assert.deepEqual(span('1800s'), [1800, 1900, 'the 1800s']);
  assert.deepEqual(span('19th century'), [1800, 1900, 'the 19th century']);
  assert.deepEqual(span('the 5th century BCE'), [-500, -400, 'the 5th century BCE']);
  assert.deepEqual(span('2nd millennium'), [1000, 2000, 'the 2nd millennium']);
});

test('"years ago" counts back from the model\'s present', () => {
  assert.deepEqual(span('30,000 years ago'), [-27975 - 3000, -27975 + 3000, 'about 30,000 years ago']);
  assert.deepEqual(span('2.5 million years ago'), [2025 - 2.75e6, 2025 - 2.25e6, 'about 2.5 million years ago']);
  assert.deepEqual(span('30,000 years ago to 10,000 years ago'), [-27975, -7975, '30,000 years ago to 10,000 years ago']);
  assert.equal(parseTimeQuery('30,000 years ago', { unit: 'year' }), null, 'no present, no "ago"');
});

test('"years ago" said once, after the second number, belongs to both', () => {
  assert.deepEqual(span('30,000 to 10,000 years ago'), span('30,000 years ago to 10,000 years ago'));
  assert.deepEqual(span('30,000 to 10,000 years ago'), [-27975, -7975, '30,000 years ago to 10,000 years ago']);
  for (const same of ['30,000-10,000 years ago', 'between 30,000 and 10,000 years ago', '30-10 thousand years ago', '30,000 to 10 thousand years ago']) assert.deepEqual(span(same).slice(0, 2), [-27975, -7975], same);
  assert.deepEqual(span('2 million to 500,000 years ago').slice(0, 2), [2025 - 2e6, 2025 - 5e5]);
  assert.deepEqual(span('200 to 100 years ago').slice(0, 2), [1825, 1925]); assert.deepEqual(span('2000 to 1000 years ago').slice(0, 2), [25, 1025]);
  assert.deepEqual(span('1990 to 5 years ago'), [1990, 2020, '1990 to 5 years ago'], 'a year beside a few years stays a year');
  assert.deepEqual(span('2010 to 20 years ago'), [2005, 2011, '20 years ago to 2010'], 'also when it is the later of the two');
  // So does one that is no round count, or far above the second number, where that puts the two in order.
  for (const [typed, from, to] of [['1492 to 500 years ago', 1492, 1525], ['between 1776 and 200 years ago', 1776, 1825], ['1800 to 150 years ago', 1800, 1875]]) assert.deepEqual(span(typed).slice(0, 2), [from, to], typed);
  for (const [typed, from, to] of [['1420 to 1350 years ago', 605, 675], ['1200 to 800 years ago', 825, 1225], ['1000 to 100 years ago', 1025, 1925], ['1,492 to 500 years ago', 533, 1525]]) assert.deepEqual(span(typed).slice(0, 2), [from, to], typed);
  // Its thousand or million belongs to both too, unless the first number is written in full.
  for (const [typed, from, to] of [['500,000 to 1 million years ago', 1e6, 5e5], ['500,000 to 1.5 million years ago', 1.5e6, 5e5], ['12,000 to 1 million years ago', 1e6, 12000], ['800 to 1 thousand years ago', 1000, 800], ['500 to 2 thousand years ago', 2000, 500],
    ['2,500 to 540 million years ago', 25e8, 54e7], ['500 to 1 million years ago', 5e8, 1e6], ['10 to 0 thousand years ago', 10000, 0],
    // A first number written in full keeps its size; one that stands bare shares the word, however far it lies from the second.
    ['12,000 to 66 million years ago', 66e6, 12000], ['1,000 to 1 million years ago', 1e6, 1000], ['100,000 to 500 million years ago', 5e8, 1e5], ['1,500 to 100 thousand years ago', 1e5, 1500],
    ['300-5 thousand years ago', 3e5, 5000], ['50 to 1 thousand years ago', 5e4, 1000], ['300 to 2 million years ago', 3e8, 2e6]]) assert.deepEqual(span(typed).slice(0, 2), [2025 - from, 2025 - to], typed);
});

test('anything that is not wholly a time is left to the record search', () => {
  for (const query of ['World War II', 'the 1914 crisis', 'Alexander\'s conquests, 334 to 323 BCE', 'rome', '', 'Europe 1500']) {
    assert.equal(parseTimeQuery(query, years), null, query);
  }
});

test('a clock that is not a calendar takes numbers of its own unit and never says years', () => {
  const clock = { unit: 'step', present: 100 };
  assert.deepEqual(span('12', clock), [12, 12, '12 step']);
  assert.deepEqual(span('12-40', clock), [12, 40, '12 to 40 step']);
  assert.deepEqual(span('40 to 12', clock), [12, 40, '12 to 40 step']);
  assert.equal(parseTimeQuery('19th century', clock), null);
  assert.equal(parseTimeQuery('30 years ago', clock), null);
});

test('civil days convert through the calendar the views draw with', () => {
  const found = parseTimeQuery('2001', { unit: 'civil_day_since_1970', present: 2025 });
  assert.ok(Math.abs(found.start - 2001) < 0.01 && Math.abs(found.end - 2002) < 0.01, JSON.stringify(found));
  assert.equal(found.label, '2001');
});
