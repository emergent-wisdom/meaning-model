import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { fromSixForms, compareModels, headModel, roundTrip, toSixForms } from './six-forms.mjs';

const book = headModel(JSON.parse(readFileSync(new URL('../examples/book-of-conditions/the-book-of-conditions.meaning-model.json', import.meta.url), 'utf8')));

test('the Book goes into the six forms and back with nothing lost', () => {
  const result = roundTrip(book);
  assert.equal(result.identical, true, result.rows.filter((r) => !r.same).map((r) => r.collection).join(', '));
  assert.equal(result.counts.forms.event, book.processes.length + book.meaning_model.events.length
    + book.meaning_model.cause_questions.length);
  assert.equal(result.counts.forms.cut, book.meaning_model.normalized_cuts.length);
});

test('a value lost in the store shows as a difference', () => {
  const { store, redundancy } = toSixForms(book);
  const [first] = Object.values(store.event).filter((e) => e.kind === 'occurrence');
  first.d = `${first.d} (changed)`;
  const { identical, rows } = compareModels(book, fromSixForms(store, redundancy));
  assert.equal(identical, false);
  assert.deepEqual(rows.find((r) => r.collection === 'mm.events').differ, [first.id]);
});

test('a field the mapping does not know is refused, not dropped', () => {
  const model = structuredClone(book);
  model.meaning_model.events[0].unexpected = 1;
  assert.throws(() => toSixForms(model), /fields in events: unexpected/);
});
