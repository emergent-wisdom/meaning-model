import test from 'node:test';
import assert from 'node:assert/strict';
import { firstWrite } from '../src/first-write.mjs';
import { applyModelChange } from '../src/model-change.mjs';
import { eventsChange } from '../src/events-record.mjs';
import { valuesChange } from '../src/values-record.mjs';
import { peopleChange, peopleRecordSchema } from '../src/people-record.mjs';
import { indexModel, modeledPeople, modelQuestions, personStateAt, readOpenQuestions } from '../src/model-questions.mjs';

const holder = 'reader';
const hash = 'a'.repeat(64);
const apply = (model, change) => applyModelChange(model, hash, change).successor;
function life(dates = { born: 2000 }, seed = firstWrite().arguments.model) {
  const people = [{ name: 'Jo', id: 'jo', until: 2020, processes: false, inner: false, ...dates }];
  const input = peopleRecordSchema.parse({ previousModelHash: hash, requestId: 'jo', holder, people });
  return apply(seed, peopleChange(seed, input).change);
}

test('a visible life without a scaffold is discoverable without fictional biography prompts', async (t) => {
  const previous = process.env.MEANING_MODEL_ADDONS;
  t.after(() => {
    if (previous === undefined) delete process.env.MEANING_MODEL_ADDONS;
    else process.env.MEANING_MODEL_ADDONS = previous;
  });
  const model = life();
  process.env.MEANING_MODEL_ADDONS = 'storytelling-pipeline';
  assert.deepEqual(modeledPeople(indexModel(model)), []);
  process.env.MEANING_MODEL_ADDONS = 'storytelling,author,revision';
  assert.deepEqual(modeledPeople(indexModel(model)), []);
  assert.equal(modelQuestions(model).depth.people.length, 0);
  process.env.MEANING_MODEL_ADDONS = '';
  assert.deepEqual(modeledPeople(indexModel(model)).map(p => p.id), ['jo']);
  const result = modelQuestions(model);
  assert.deepEqual(result.depth.people.map(p => p.id), ['jo']);
  assert.deepEqual(result.questions, modelQuestions(model, { people: [] }).questions);
  assert.ok(!result.questions.some(q => q.kind === 'formative-missing' || q.kind === 'periods-missing'));
  const root = model.processes.find(p => p.scale?.person_part === 'life');
  root.access_scopes = ['reader'];
  assert.equal(modelQuestions(model).depth.people.length, 0);
  const hidden = await readOpenQuestions(null, { modelHash: hash, model });
  assert.equal(hidden.depth.people.length, 0);
  const visible = await readOpenQuestions(null, { modelHash: hash, model, accessScopes: ['reader'] });
  assert.deepEqual(visible.depth.people.map(p => p.id), ['jo']);
  root.scale.person_part = 'other';
  assert.equal(modelQuestions(model, { accessScopes: ['reader'] }).depth.people.length, 0);
});

function withEvidence() {
  const seed = firstWrite().arguments.model;
  const points = [2010, 2011].map((time, i) => ({ time, value: 4 - 3 * i, lower: 2 - 2 * i,
    upper: 6 - 4 * i, tag: 'inferred', note: i ? 'Reconsiders the warning.' : 'Uncertain.' }));
  return apply(seed, valuesChange(seed, { holder, reason: 'Record observations.', values: [{ processId: 'trust', points,
    process: { parent: 'world', label: 'Trust', unit: 'points' } }] }));
}

const connect = (model, move, who = holder) => eventsChange(model, { holder: who,
  events: [{ id: 'meeting', label: 'A meeting', start: 2010, end: 2011, moves: [{ process: 'trust', ...move }] }] });

test('an Event can link existing observations without rewriting bounds, notes or attribution', () => {
  const model = withEvidence();
  const before = structuredClone(model.value_series);
  const { change, counts } = connect(model, { before: 4, after: 1 });
  const next = apply(model, change);
  assert.deepEqual(next.value_series, before);
  assert.equal(counts.values, 0);
  assert.deepEqual(next.meaning_model.events.find(e => e.id === 'meeting').process_ids, ['trust']);
  assert.deepEqual(model.value_series, before);
  assert.throws(() => connect(model, { after: 2 }), /life_values_record/);
  const other = apply(model, connect(model, { after: 2 }, 'other').change);
  assert.equal(other.value_series.find(s => s.holder === 'other').points[0].value, 2);
  assert.deepEqual(other.value_series.find(s => s.holder === holder), before[0]);
});

test('a move can reuse one bounded endpoint and revise a plain endpoint', () => {
  const model = withEvidence();
  const end = model.value_series[0].points[1];
  delete end.lower;
  delete end.upper;
  const { change, counts } = connect(model, { before: 4, after: 2 });
  const [first, last] = apply(model, change).value_series[0].points;
  assert.deepEqual(first, model.value_series[0].points[0]);
  assert.equal(last.value, 2);
  assert.equal(counts.values, 1);
});

test('an undated lifecycle accepts coverage and a sourced age stays separate from elapsed time', () => {
  const m = firstWrite().arguments.model;
  const mm = m.meaning_model;
  mm.events.find(e => e.id === 'event.world').interval.start = 1990;
  mm.referents.push({ id: 'jo', boundary: 'Jo', lifecycle_event_id: 'jo.legacy', continuity_criterion: 'Same person' });
  mm.events.push({ id: 'jo.legacy', boundary: 'Life of Jo', participants: { subject: 'jo' }, interval: null });
  const covered = life({ observedFrom: 2007 }, m);
  const dated = apply(covered, valuesChange(covered, { holder, reason: 'Age given at the meeting.',
    values: [{ processId: 'stated-age', process: { subject: 'jo', label: 'Age in text', unit: 'years' },
      points: [{ time: 2010, value: 17, tag: 'source' }] }] }));
  assert.equal(personStateAt(dated, 'jo', 2010).life.age, null);
  const sourced = dated.value_series.find(s => s.process_id === 'stated-age');
  assert.equal(sourced.points[0].value, 17);
  assert.deepEqual(life({ born: 1993 }, dated).value_series.find(s => s.process_id === 'stated-age'), sourced);
});

test('learning a birth respects coverage, attribution and access to the life process', () => {
  const m = life({ observedFrom: 2007 });
  const root = m.processes.find(p => p.id === 'jo.life');
  root.access_scopes = ['reader'];
  assert.throws(() => life({ born: 2011 }, m), /first observation/iu);
  const dated = life({ born: 2007 }, m);
  assert.deepEqual(dated.processes.find(p => p.id === root.id).access_scopes, ['reader']);
  assert.match(dated.value_series.find(s => s.process_id === root.id).points.at(-1).note, /age/);
  assert.equal(personStateAt(dated, 'jo', 2010).life.age, 3);
  const series = m.value_series.find(s => s.process_id === root.id);
  m.value_series.push({ ...structuredClone(series), holder: 'other', id: 'other-series' });
  assert.throws(() => life({ born: 2000 }, m), /holder/iu);
});

test('coverage starts do not manufacture a birth, age or childhood', () => {
  const m = life({ observedFrom: 2007 });
  const root = m.processes.find(p => p.id === 'jo.life');
  assert.match(root.unit, /elapsed|coverage/iu);
  assert.equal(personStateAt(m, 'jo', 2010).life.age, null);
  const report = modelQuestions(m, { people: [{ id: 'jo' }], limit: 80 });
  assert.doesNotMatch(JSON.stringify(report.questions), /childhood|since birth/iu);
  const stages = dates => modelQuestions(life({ ...dates, processes: true }), { limit: 100 })
    .questions.filter(q => q.kind === 'stage-unexplored');
  assert.ok(stages({ born: 2007 }).length > 0);
  assert.deepEqual(stages({ observedFrom: 2007 }), []);
  assert.throws(() => life({ born: 2000, observedFrom: 2007 }));
  assert.throws(() => life({}));
  assert.throws(() => life({ observedFrom: 2007 }, life()), /born|birth/iu);
  const corrected = life({ born: 2000 }, m);
  assert.equal(personStateAt(corrected, 'jo', 2010).life.age, 10);
  assert.match(corrected.processes.find(p => p.id === 'jo.life').unit, /age/);
  assert.equal(personStateAt(life(), 'jo', 2010).life.age, 10);
});
