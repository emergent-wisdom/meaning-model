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

test('a realization that pairs a carve with processes goes there and back', () => {
  const model = structuredClone(book);
  const [cut] = model.meaning_model.abstract_cuts;
  const [whole, part] = model.processes;
  model.meaning_model.realizations = [{ id: `pairing.${cut.id}`, concept_id: cut.parent_concept_id, purpose: 'describe', abstract_cut_id: cut.id,
    roles: {}, referent_roles: {}, process_roles: { whole: whole.id, [cut.child_concept_ids[0]]: part.id }, parameters: {}, degree: 1,
    uncertainty: { kind: 'unknown' }, provenance: ['test'], viewpoint: 'modeler' }];
  const result = roundTrip(model);
  assert.equal(result.identical, true);
  assert.deepEqual(result.store.realization[`pairing.${cut.id}`].tau, [whole.id, part.id].sort());
});

test('a process with an interval of its own carries it as its Event interval', () => {
  const model = structuredClone(book);
  model.processes[0].interval = { start: 1815.9, end: 1852.9 };
  const result = roundTrip(model);
  assert.equal(result.identical, true);
  assert.deepEqual(result.store.event[model.processes[0].id].I, { start: 1815.9, end: 1852.9 });
});

test('an event that holds levels carries them in its state, and they come back', () => {
  const model = structuredClone(book);
  const event = model.meaning_model.events.find((item) => item.interval && item.interval.end > item.interval.start);
  const [process] = model.processes;
  event.levels = [{ process_id: process.id, holder: 'modeler', level: 'mean', value: 4, lower: 3, upper: 5, tag: 'sketch', note: 'averaged over the period' }];
  const result = roundTrip(model);
  assert.equal(result.identical, true);
  assert.deepEqual(result.store.event[event.id].S.levels, event.levels);
  // An event without levels has none in its state.
  assert.equal(roundTrip(book).store.event[event.id].S.levels, undefined);
});
