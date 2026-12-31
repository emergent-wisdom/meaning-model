// Saying what happened in one small call (life_events_record), and many series in one call (life_series_record many).
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { firstWrite } from '../src/first-write.mjs';
import { thingKind } from '../src/thing-lines.mjs';
import { applyModelChange } from '../src/model-change.mjs';
import { eventsChange } from '../src/events-record.mjs';
import { indexModel } from '../src/model-questions.mjs';
import { peopleOf } from '../src/people-check.mjs';
import { peopleChange as recordPeople } from '../src/people-record.mjs';
import { seriesChange, seriesChangeMany } from '../src/series-record.mjs';
import { valuesChange } from '../src/values-record.mjs';
import { causeRelationId } from '../src/cause-record.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const HASH = 'a'.repeat(64);
const lifeOf = (id, start, end) => ({ id: `event.${id}.life`, boundary: `${id}'s life`, interval: { start, end }, participants: {}, process_ids: [], observation_process_ids: [], region: null, substrate: null, provenance: ['sketch: a life'] });
const personOf = (id, start, end) => ({ id, boundary: `${id}, one person`, continuity_criterion: 'one continuous life', interval: { start, end }, lifecycle_event_id: `event.${id}.life`, provenance: ['sketch: a person'] });
const within = (id) => ({ id: `relation.world.${id}`, kind: 'contains', source_event_id: 'event.world', target_event_id: `event.${id}.life`, uncertainty: { kind: 'unknown' }, provenance: ['sketch'] });
// A world from 1800 to 1860 with two people and two processes: a trust on a scale, and a place as a set of states.
const peopleChange = { reason: 'Two people.', upsert: { events: [lifeOf('ada', 1810, 1860), lifeOf('mother', 1800, 1850)], referents: [personOf('ada', 1810, 1860), personOf('mother', 1800, 1850)],
  event_relations: [within('ada'), within('mother')] } };
const valuesInput = { holder: 'test', reason: 'Open the processes.', values: [
  { processId: 'ada.trust', process: { label: 'Ada\'s trust in her mother', scale: { minimum: 0, maximum: 10, anchors: [[0, 'none'], [10, 'complete']] }, subject: 'ada', parent: 'world' }, points: [{ time: 1815, value: 7, tag: 'sketch' }] },
  { processId: 'ada.home', process: { label: 'Where Ada lives', states: [['home', 'with her mother'], ['away', 'elsewhere']], subject: 'ada', parent: 'world' }, points: [{ time: 1815, state: 'home', tag: 'sketch' }] },
] };

function world() {
  const seed = firstWrite().arguments.model;
  seed.meaning_model.events[0].interval = { start: 1800, end: 1860 };
  let model = applyModelChange(seed, HASH, peopleChange).successor;
  model = applyModelChange(model, HASH, valuesChange(model, valuesInput)).successor;
  return model;
}

test('Events, their moves, people, causes and conclusions become one change', () => {
  const model = world();
  const burnedId = eventsChange(model, { holder: 'test', events: [{ label: 'Her mother burns her letters', start: 1835, end: 1836 }] }).entries[0].id;
  const { change, entries, counts, pointers } = eventsChange(model, { holder: 'test', events: [
    { label: 'Her mother burns her letters', start: 1835, end: 1836, people: [{ id: 'ada' }, { id: 'mother', role: 'actor' }],
      moves: [{ process: 'ada.trust', before: 6, after: 2 }], concluded: [{ who: 'ada', text: 'What I love is taken if it is seen.' }] },
    { id: 'event.leaves', label: 'She leaves home', start: 1836, end: 1837, people: [{ id: 'ada' }], moves: [{ process: 'ada.home', before: 'home', after: 'away' }, { process: 'ada.trust', before: 2, after: 2 }],
      causedBy: [burnedId] },
    { label: 'A quiet year', start: 1840, end: 1841, people: [{ id: 'mother' }] },
  ] });
  const [burned, left, quiet] = entries.map((entry) => entry.id);
  assert.match(burned, /^event\.her-mother-burns-her-letters\.[0-9a-f]{6}$/u, 'an id is made from the label');
  assert.equal(left, 'event.leaves');
  const events = new Map(change.upsert.events.map((event) => [event.id, event]));
  assert.deepEqual(events.get(burned).process_ids, ['ada.trust']);
  assert.deepEqual(events.get(left).process_ids, ['ada.home', 'ada.trust']);
  assert.deepEqual(events.get(burned).interval, { start: 1835, end: 1836 });
  assert.equal(events.get(burned).provenance[0], 'sketch: life_events_record by test');
  // Within the accepted world by default.
  assert.ok(change.upsert.event_relations.some((relation) => relation.kind === 'contains' && relation.source_event_id === 'event.world' && relation.target_event_id === quiet));
  // A causal link without a weight, under the id life_cause_record uses.
  const cause = change.upsert.event_relations.find((relation) => relation.kind === 'causes');
  assert.deepEqual([cause.id, cause.source_event_id, cause.target_event_id], [causeRelationId(burned, left, 'causes'), burned, left]);
  assert.equal(change.upsert.event_referent_bindings.length, 4);
  assert.equal(change.upsert.event_referent_bindings.find((binding) => binding.referent_id === 'mother' && binding.target.event_id === burned).role, 'actor');
  // Values at start and end, shared boundary values written once.
  const trust = change.upsert.value_series.find((series) => series.process_id === 'ada.trust');
  assert.deepEqual(trust.points.map((point) => [point.time, point.value]), [[1815, 7], [1835, 6], [1836, 2], [1837, 2]]);
  assert.equal(trust.points.find((point) => point.time === 1836).note, `moved by ${burned}`);
  const home = change.upsert.value_series.find((series) => series.process_id === 'ada.home');
  assert.deepEqual(home.points.map((point) => point.state), ['home', 'home', 'away']);
  assert.deepEqual(counts, { events: 3, updated: 0, values: 5, causes: 1 });
  assert.deepEqual(pointers, [`${quiet} names people but moves no process: what did it change for them?`]);
  // The whole change applies as one revision.
  const after = applyModelChange(model, HASH, change).successor;
  assert.equal(after.revision.number, model.revision.number + 1);
});

test('an initial value copied from the date an Event moves its process at follows the move', () => {
  const model = world();
  const moved = applyModelChange(model, HASH, eventsChange(model, { holder: 'test', events: [{ label: 'A happy year', start: 1814, end: 1815, people: [{ id: 'ada' }], moves: [{ process: 'ada.trust', after: 9 }] }] }).change).successor;
  const trust = moved.processes.find((process) => process.id === 'ada.trust');
  assert.deepEqual([moved.value_series.find((series) => series.process_id === 'ada.trust').points[0].value, trust.initial_value.value], [9, 9]);
});

test('the world is widened by recording its root again, in the same call as what lies outside it', () => {
  const { change } = eventsChange(world(), { holder: 'test', events: [
    { id: 'event.world', label: 'The world, from 1700', start: 1700, end: 1860 },
    { id: 'event.early', label: 'Something happens before the world began', start: 1700, end: 1701 }] });
  const root = change.upsert.events.find((event) => event.id === 'event.world');
  assert.deepEqual(root.interval, { start: 1700, end: 1860 });
  assert.deepEqual(change.upsert.event_relations.map((relation) => [relation.kind, relation.source_event_id, relation.target_event_id]),
    [['contains', 'event.world', 'event.early']], 'the root lies in nothing, and the early Event lies in the widened root');
});

test('what makes a record invalid is refused, naming the entry and the fix', () => {
  const model = world();
  const refuse = (event, pattern) => assert.throws(() => eventsChange(model, { holder: 'test', events: [{ label: 'Something happens', start: 1830, end: 1831, ...event }] }), pattern);
  refuse({ moves: [{ process: 'ada.courage', after: 3 }] }, /events\[0\] \(event\.something-happens\.[0-9a-f]+\): moves names ada\.courage, which is not a process of the model\. Open it first with life_values_record/u);
  refuse({ end: 1830 }, /end 1830 is not after start 1830/u);
  refuse({ people: [{ id: 'nobody' }] }, /people names nobody, which is not a referent of the model/u);
  refuse({ within: 'event.nowhere' }, /within names event\.nowhere, which is not an Event/u);
  refuse({ start: 1700, end: 1701 }, /lies outside the world event\.world \(1800 to 1860\): widen the world by recording event\.world again in this call/u);
  refuse({ id: 'event.world', within: 'event.world' }, /is a root of the model, so it lies within no other Event/u);
  refuse({ moves: [{ process: 'ada.trust', after: 'high' }] }, /ada\.trust is a number/u);
  refuse({ moves: [{ process: 'ada.trust', before: 6, after: 12 }] }, /events\[0\] \(event\.something-happens\.[0-9a-f]+\): 12 is outside the bounds of ada\.trust \(0 to 10\)/u);
  refuse({ moves: [{ process: 'ada.home', after: 'lost' }] }, /events\[0\].*lost is not one of its states/u);
  refuse({ concluded: [{ who: 'nobody', text: 'x' }] }, /concluded names nobody/u);
  assert.throws(() => eventsChange(model, { holder: 'test', events: [
    { id: 'a', label: 'A', start: 1830, end: 1831, moves: [{ process: 'ada.trust', after: 5 }] },
    { id: 'b', label: 'B', start: 1831, end: 1832, moves: [{ process: 'ada.trust', before: 4, after: 3 }] },
  ] }), /events\[1\] \(b\) puts ada\.trust at 4 at 1831, and events\[0\] \(a\) puts it at 5 then/u);
  // An Event recorded again under its id is updated, keeping what it had.
  const first = applyModelChange(model, HASH, eventsChange(model, { holder: 'test', events: [{ id: 'e', label: 'E', start: 1830, end: 1832, moves: [{ process: 'ada.trust', after: 5 }] }] }).change).successor;
  const again = eventsChange(first, { holder: 'test', events: [{ id: 'e', label: 'E, told better', start: 1830, end: 1832, moves: [{ process: 'ada.home', after: 'away' }] }] });
  assert.equal(again.counts.updated, 1);
  assert.deepEqual(again.change.upsert.events[0].process_ids, ['ada.trust', 'ada.home']);
  assert.equal(again.change.upsert.event_relations, undefined, 'its place in the world stays');
  // Moved into another Event, its link to the world is replaced; named twice, a person or a cause counts once.
  const withHome = applyModelChange(first, HASH, eventsChange(first, { holder: 'test', events: [{ id: 'years', label: 'Years at home', start: 1825, end: 1840 }] }).change).successor;
  const moved = eventsChange(withHome, { holder: 'test', events: [{ id: 'e', label: 'E', start: 1830, end: 1832, within: 'years', people: [{ id: 'ada' }, { id: 'ada', role: 'writer' }], causedBy: ['years', 'years'] }] });
  const after = applyModelChange(withHome, HASH, moved.change).successor;
  assert.deepEqual(after.meaning_model.event_relations.filter((relation) => relation.kind === 'contains' && relation.target_event_id === 'e').map((relation) => relation.source_event_id), ['years']);
  assert.equal(moved.change.upsert.event_referent_bindings.length, 1);
  assert.equal(moved.counts.causes, 1);
  assert.throws(() => eventsChange(withHome, { holder: 'test', events: [{ id: 'e', label: 'E', start: 1830, end: 1870 }] }), /\(e\) \(1830 to 1870\) would lie outside event\.world \(1800 to 1860\)/u);
});

test('a later occurrence needs its own id, moving the original needs its actual prior interval', () => {
  const first = { id: 'lesson', label: 'They meet for a lesson', start: 1830, end: 1832, people: [{ id: 'ada' }] };
  const base = world();
  const model = applyModelChange(base, HASH, eventsChange(base, { holder: 'test', events: [first] }).change).successor;
  const add = (...events) => eventsChange(model, { holder: 'test', events });
  const revises = { start: 1830, end: 1832 };
  const later = { id: 'lesson', label: 'They pay for another lesson', start: 1840, end: 1841 };
  assert.throws(() => add(later), /events\[0\] \(lesson\).*1830 to 1832.*new id.*revises/u);
  assert.throws(() => add({ ...first, start: 1832, end: 1833 }), /new id/u);
  assert.throws(() => add({ ...first, start: 1829, end: 1830 }), /new id/u);
  assert.throws(() => add({ ...later, revises: { start: 1830, end: 1831 } }), /revises/u);
  assert.throws(() => add({ ...first, revises: { start: 1831, end: 1832 } }), /revises/u);
  assert.throws(() => add({ ...later, id: 'absent', revises }), /absent.*revises/u);
  assert.throws(() => add({ ...later, id: undefined, revises }), /revises.*id/u);
  const moved = add({ ...later, label: first.label, revises });
  assert.equal(moved.counts.updated, 1);
  assert.deepEqual(moved.change.upsert.events[0].interval, { start: 1840, end: 1841 });
  assert.ok(!('revises' in moved.change.upsert.events[0]));
  assert.equal(add({ ...first, label: 'A longer lesson', start: 1831, end: 1833 }).counts.updated, 1);
  const newOne = add({ ...later, id: undefined });
  assert.notEqual(newOne.entries[0].id, first.id);
  assert.deepEqual(model.meaning_model.events.find(e => e.id === first.id).interval, revises);
});

test('a retiming cannot put an existing cause after its effect, even when confirmed', () => {
  const first = { id: 'lesson', label: 'They meet for a lesson', start: 1830, end: 1831 };
  const later = { id: 'letter', label: 'She sends the solution', start: 1832, end: 1833, causedBy: ['lesson'] };
  const base = world();
  const model = applyModelChange(base, HASH, eventsChange(base, { holder: 'test', events: [first, later] }).change).successor;
  const add = (...events) => eventsChange(model, { holder: 'test', events });
  const shifted = { ...first, start: 1840, end: 1841, revises: { start: 1830, end: 1831 } };
  const reply = { ...later, start: 1841, end: 1842, revises: { start: 1832, end: 1833 } };
  assert.throws(() => add(shifted), /lesson.*after.*letter/u);
  assert.throws(() => add({ ...reply, start: 1820, end: 1821 }), /lesson.*after.*letter/u);
  assert.equal(add(shifted, reply).counts.updated, 2);
  assert.equal(add(reply, shifted).counts.updated, 2);
  // Old inconsistencies are for the existing review tools. They cannot block unrelated work or their own repair.
  model.meaning_model.events.find(e => e.id === 'lesson').interval = { start: 1840, end: 1841 };
  assert.equal(add({ id: 'visit', label: 'They meet again', start: 1850, end: 1851 }).counts.updated, 0);
  assert.equal(add({ ...first, revises: { start: 1840, end: 1841 } }).counts.updated, 1);
});

test('many series in one call are one change, and the single form is unchanged', () => {
  const model = world();
  const ask = (subject) => ({ subject, series: { id: `${subject}-outlook`, question: `How does ${subject} see the future?`, unit: 'attention',
    answers: [{ key: 'hope', meaning: 'Expects it to go well.' }, { key: 'fear', meaning: 'Expects it to go badly.' }] },
  readings: [{ start: 1830, end: 1840, why: 'Before the letters burn.', weights: { hope: 0.6, fear: 0.4 }, tag: 'sketch' }, { start: 1840, end: 1850, why: 'After.', weights: { hope: 0.2, fear: 0.8 }, tag: 'sketch' }] });
  const many = seriesChangeMany(model, [ask('ada'), ask('mother')], 'A cast\'s outlook.');
  assert.equal(many.upsert.normalized_cuts.length, 4);
  assert.equal(many.upsert.events.length, 4);
  const after = applyModelChange(model, HASH, many).successor;
  assert.equal(after.revision.number, model.revision.number + 1);
  // The single form gives the same records for one series.
  assert.deepEqual(seriesChange(model, { ...ask('ada'), reason: 'One.' }).upsert.normalized_cuts, many.upsert.normalized_cuts.filter((cut) => cut.id.includes('ada-outlook')));
  assert.throws(() => seriesChangeMany(model, [ask('ada'), ask('ada')], 'Twice.'), /many\[1\] \(ada-outlook\): series ada-outlook is given twice/u);
  assert.throws(() => seriesChangeMany(model, [ask('ada'), ask('nobody')], 'Unknown.'), /many\[1\] \(nobody-outlook\): No referent nobody/u);
});

async function connect(t, state = null) {
  const client = new Client({ name: 'events-record-test', version: '1' });
  const env = { ...process.env, MEANING_MODEL_SURFACE: 'full', MEANING_MODEL_ADDONS: '' };
  delete env.LIFE_SIM_STATE_FILE; delete env.MEANING_MODEL_REPLIES; delete env.MEANING_MODEL_LEAN_RESULTS;
  if (state) env.LIFE_SIM_STATE_FILE = state;
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [join(here, '..', 'src', 'server.ts')], env }));
  t.after(() => client.close());
  const call = async (name, args) => {
    const result = await client.callTool({ name, arguments: args });
    assert.ok(!result.isError, `${name}: ${JSON.stringify(result.content).slice(0, 600)}`);
    return { value: result.structuredContent, text: result.content.map((item) => item.text ?? '').join('') };
  };
  return { client, call };
}

async function built(call) {
  const seed = firstWrite().arguments;
  seed.model.meaning_model.events[0].interval = { start: 1800, end: 1860 };
  const registered = (await call('life_model_register', seed)).value;
  const people = (await call('life_model_revise', { requestId: 'people', previousModelHash: registered.modelHash, change: peopleChange })).value;
  return (await call('life_values_record', { requestId: 'values', previousModelHash: people.modelHash, ...valuesInput })).value.modelHash;
}

test('through the real server: reusing an id in a batch fails before writing, with a safe retry', async (t) => {
  const { client, call } = await connect(t);
  const previousModelHash = await built(call);
  const first = { id: 'letter', label: 'She reads a letter', start: 1820, end: 1821, people: [{ id: 'ada' }] };
  const saved = (await call('life_events_record', { requestId: 'original', previousModelHash, holder: 'test', events: [first] })).value;
  const other = { id: 'walk', label: 'They walk home', start: 1821, end: 1822, causedBy: ['letter'] };
  const later = { id: 'letter', label: 'She pays the postman', start: 1840, end: 1841 };
  const input = { requestId: 'another', previousModelHash: saved.modelHash, holder: 'test', events: [other, later] };
  const bad = await client.callTool({ name: 'life_events_record', arguments: input });
  assert.equal(bad.isError, true);
  assert.match(bad.content[0].text, /events\[1\].*letter.*new id/u);
  const retried = { ...input, events: [other, { ...later, id: 'payment' }] };
  const accepted = (await call('life_events_record', retried)).value;
  assert.equal((await call('life_events_record', retried)).value.modelHash, accepted.modelHash);
  assert.equal(accepted.change.events.added, 2);
  const read = async modelHash => (await call('life_model_inspect', { modelHash, includeDefinition: true })).value.model;
  const before = await read(saved.modelHash);
  const after = await read(accepted.modelHash);
  assert.equal(after.revision.number, before.revision.number + 1);
  assert.ok(!before.meaning_model.events.some(e => e.id === 'walk'));
  assert.deepEqual(after.meaning_model.events.find(e => e.id === 'letter'), before.meaning_model.events.find(e => e.id === 'letter'));
  assert.ok(after.meaning_model.event_relations.some(r => r.kind === 'causes' && r.source_event_id === 'letter' && r.target_event_id === 'walk'));
  const correction = { requestId: 'retime', previousModelHash: accepted.modelHash, holder: 'test', events: [
    { ...later, id: 'payment', revises: { start: 1840, end: 1841 }, start: 1843, end: 1844 }] };
  const corrected = (await call('life_events_record', correction)).value;
  assert.equal((await call('life_events_record', correction)).value.modelHash, corrected.modelHash);
  assert.deepEqual((await read(corrected.modelHash)).meaning_model.events.find(e => e.id === 'payment').interval, { start: 1843, end: 1844 });
});

test('Events sent again under their request id with something corrected are told to take a new one', async (t) => {
  const { client, call } = await connect(t);
  const modelHash = await built(call);
  const accessScopes = ['author'];
  const { graphHash } = (await call('life_understanding_record', { requestId: 'first', modelHash, holder: 'test', accessScopes, notes: [{ nodeId: 'before', kind: 'question', text: 'Will she trust her?', about: [{ record: 'referent:ada' }] }] })).value;
  const events = (requestId, text, label = 'The letter is gone') => ({ requestId, previousModelHash: modelHash, holder: 'test', graph: { graphHash, accessScopes },
    events: [{ id: 'letter', label, start: 1835, end: 1836, people: [{ id: 'ada' }], concluded: [{ who: 'ada', text }] }] });
  const first = (await call('life_events_record', events('loss', 'My letters are read.'))).value;
  // Only a conclusion differs: the Events are stored, and the note cannot be under this id.
  const again = (await call('life_events_record', events('loss', 'My letters are burned.'))).value;
  assert.equal(again.partial, true);
  assert.match(again.events.conclusions, /new requestId/u);
  assert.doesNotMatch(again.events.conclusions, /exactly the same input/u);
  const corrected = (await call('life_events_record', events('loss-2', 'My letters are burned.'))).value;
  assert.deepEqual([corrected.partial, corrected.modelHash], [undefined, first.modelHash]);
  // The Event itself differs: a new id on the old revision would make a second branch of the model, and the message says which to use.
  const refused = await client.callTool({ name: 'life_events_record', arguments: events('loss', 'My letters are read.', 'The letters are gone') });
  assert.equal(refused.isError, true);
  assert.match(refused.content[0].text, /already bound to a different revise-model payload\. .*new requestId, on the revision that request made/u);
});

test('after a restart, a call sent again under its request id is told that what it recorded stands', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'sent-again-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const accessScopes = ['author']; const verdict = { verdict: 'pass', reason: 'Checked against the case.' };
  const calls = {
    life_events_record: (text) => ({ events: [{ id: 'the letter', label: 'The letter is gone', start: 1835, end: 1836, people: [{ id: 'ada' }], concluded: [{ who: 'ada', text }] }] }),
    life_carve_record: (synthesis) => ({ tag: 'sketch', reason: 'What a life consists of.', concept: { id: 'concept.life', label: 'A life' }, frame: { concept: 'a life', purpose: 'what follows', range: 'every life' }, ascent: [{ label: 'being', differentia: 'that lives' }],
      candidates: ['work', 'love', 'rest'].map((key) => ({ key, label: `The ${key}`, meaning: `The ${key} in it.`, necessity: verdict, independence: verdict, universality: verdict, outcome: 'part' })), completeness: verdict, synthesis }),
    life_breadth_record: (reason) => ({ tag: 'sketch', candidate: 'tree:whole', answer: 'modeled', process: 'ada.trust', concept: { label: 'Her trust' }, reason }),
  };
  for (const [name, input] of Object.entries(calls)) {
    const state = join(directory, `${name}.sqlite`);
    const { client, call } = await connect(t, state);
    const modelHash = await built(call);
    const { graphHash } = (await call('life_understanding_record', { requestId: 'first', modelHash, holder: 'test', accessScopes, notes: [{ nodeId: 'before', kind: 'question', text: 'Will she trust her?', about: [{ record: 'referent:ada' }] }] })).value;
    const send = async (to, text) => (await to(name, { requestId: 'once', previousModelHash: modelHash, holder: 'test', graph: { graphHash, accessScopes }, ...input(text) })).value;
    const first = await send(call, 'As it was.');
    assert.equal(first.partial, undefined, `${name}: ${JSON.stringify(first.next)}`);
    await client.close();
    const later = await connect(t, state);
    // Unchanged, and with something corrected that stands only in a note: another model revision is refused as such.
    for (const text of name === 'life_breadth_record' ? ['As it was.'] : ['As it was.', 'As it is.']) {
      const again = await send(later.call, text); const said = again.events?.conclusions ?? again.next[0];
      assert.deepEqual([again.partial, again.modelHash], [true, first.modelHash], name);
      assert.match(said, /recorded (for it )?before stands?.*this call added none.*new requestId/u);
      assert.doesNotMatch(said, /exactly the same input/u);
    }
    await later.client.close();
  }
});

test('a second rebind from before a conclusion needs an explicit branch, a retry still replays', async (t) => {
  const { client, call } = await connect(t);
  const modelHash = await built(call);
  const accessScopes = ['author'];
  const first = (await call('life_understanding_record', { requestId: 'first', modelHash, graphId: 'letters',
    holder: 'test', accessScopes, notes: [{ nodeId: 'before', kind: 'question', text: 'Will she trust her?', about: [{ record: 'referent:ada' }] }] })).value;
  const change = { requestId: 'loss', previousModelHash: modelHash, holder: 'test', graph: { graphHash: first.graphHash, accessScopes },
    events: [{ label: 'The letter is gone', start: 1835, end: 1836, people: [{ id: 'ada' }],
      concluded: [{ who: 'ada', text: 'My letters are read.' }] }] };
  const lost = (await call('life_events_record', change)).value;
  const stale = { requestId: 'again', graphHash: first.graphHash, modelHash: lost.modelHash, accessScopes };
  const refused = await client.callTool({ name: 'life_narrative_rebind', arguments: stale });
  assert.equal(refused.isError, true, 'the caller used the earlier hash for the same change');
  assert.ok(refused.content[0].text.includes(lost.graph.graphHash), refused.content[0].text);
  assert.match(refused.content[0].text, /allowBranch/u);
  const heads = async () => (await call('life_saved_work_list', { accessScopes })).value;
  assert.equal((await heads()).heads.length, 1);
  const checked = (await call(lost.revisionCheck.tool, lost.revisionCheck.arguments)).value;
  assert.ok(checked);
  const next = (await call('life_events_record', { requestId: 'reply', previousModelHash: lost.modelHash, holder: 'test',
    events: [{ label: 'The envelope is returned', start: 1837, end: 1838, people: [{ id: 'ada' }] }] })).value;
  const bind = { requestId: 'bind-next', graphHash: lost.graphHash, modelHash: next.modelHash, accessScopes };
  const rebound = (await call('life_narrative_rebind', bind)).value;
  assert.equal((await call('life_narrative_rebind', bind)).value.graphHash, rebound.graphHash);
  assert.equal((await call('life_events_record', change)).value.graphHash, lost.graphHash);
  const read = (await call('life_understanding_read', { graphHash: rebound.graphHash, accessScopes, nodeIds: lost.graph.noteIds })).value;
  assert.match(read.notes[0].text, /My letters are read/u);
  assert.equal((await heads()).heads.length, 1);
  const alternate = (await call('life_narrative_rebind', { ...stale, allowBranch: true })).value;
  assert.notEqual(alternate.graphHash, lost.graphHash);
  assert.equal((await heads()).heads.length, 2);
  const collision = await client.callTool({ name: 'life_narrative_rebind', arguments: { ...stale, requestId: 'ambiguous' } });
  assert.equal(collision.isError, true);
  assert.match(collision.content[0].text, /branched|multiple heads/u);
});

test('through the real server: Events in one revision, conclusions with and without a graph, many series in one call', async (t) => {
  const { client, call } = await connect(t);
  const modelHash = await built(call);
  const fiveEvents = [
    { label: 'Her mother burns her letters', start: 1835, end: 1836, people: [{ id: 'ada' }, { id: 'mother' }], moves: [{ process: 'ada.trust', before: 6, after: 2 }],
      concluded: [{ who: 'ada', text: 'What I love is taken if it is seen.' }] },
    { id: 'event.leaves', label: 'She leaves home', start: 1836, end: 1837, people: [{ id: 'ada' }], moves: [{ process: 'ada.home', before: 'home', after: 'away' }], causedBy: ['event.letters'] },
    { id: 'event.letters', label: 'She writes letters no one reads', start: 1830, end: 1835, people: [{ id: 'ada' }] },
    { label: 'Her mother falls ill', start: 1845, end: 1846, people: [{ id: 'mother' }], tag: 'invented' },
    { label: 'They meet again', start: 1846, end: 1847, people: [{ id: 'ada' }, { id: 'mother' }], moves: [{ process: 'ada.trust', after: 4, note: 'Seeing her ill softens her.' }],
      concluded: [{ who: 'mother', text: 'I was too afraid to let her be seen.' }] },
  ];
  // Without a graph: the Events and values are written, and the conclusions are named as not stored.
  const plain = await call('life_events_record', { requestId: 'events-1', previousModelHash: modelHash, holder: 'test', events: fiveEvents });
  const receipt = plain.value.events;
  assert.equal(plain.value.stored, true);
  assert.equal(plain.value.shortForm !== undefined, true, 'the reply gets the short form of a write');
  assert.equal(receipt.ids.length, 5);
  assert.deepEqual([receipt.values, receipt.causes, receipt.notes], [5, 1, 0]);
  assert.match(receipt.conclusions, /^2 conclusion\(s\) were not stored, because no graph was given; the Events and values were\. Store them with life_understanding_record/u);
  assert.ok(JSON.stringify(receipt).length < 1_500, `receipt ${JSON.stringify(receipt).length} characters`);
  assert.deepEqual(plain.value.change.events, { added: 5, replaced: 0, removed: 0 }, 'one revision holds every Event');
  const stored = (await call('life_model_inspect', { modelHash: plain.value.modelHash, includeDefinition: true })).value.model;
  assert.equal(stored.revision.number, 3);
  const leaves = stored.meaning_model.events.find((event) => event.id === 'event.leaves');
  assert.deepEqual(leaves.process_ids, ['ada.home']);
  const home = stored.value_series.find((series) => series.process_id === 'ada.home');
  assert.deepEqual(home.points.map((point) => [point.time, point.state]), [[1815, 'home'], [1836, 'home'], [1837, 'away']]);
  assert.ok(stored.meaning_model.event_relations.some((relation) => relation.kind === 'causes' && relation.source_event_id === 'event.letters' && relation.target_event_id === 'event.leaves'));

  // With a graph: rebound to the new revision, and each conclusion is a note held by the holder about the Event and the person.
  const graph = (await call('life_narrative_register', { requestId: 'graph', narrativeGraph: { schema: 'life-sim-rust-narrative-graph/v1', id: 'events-graph',
    revision: { number: 0, reason: 'A graph for the notes.', provenance: ['test'] }, source: { kind: 'model', model_hash: modelHash }, roots: [], nodes: [], edges: [] } })).value;
  const noted = await call('life_events_record', { requestId: 'events-2', previousModelHash: modelHash, holder: 'test', events: fiveEvents, graph: { graphHash: graph.graphHash, accessScopes: ['author'] } });
  assert.equal(noted.value.events.notes, 2);
  assert.equal(noted.value.events.conclusions, undefined);
  assert.equal(noted.value.graph.rebound, true);
  assert.equal(noted.value.graphHash, noted.value.graph.graphHash);
  assert.ok(noted.text.indexOf(noted.value.graphHash) < 200, 'the two hashes belong together, ahead of the long report');
  assert.match(noted.value.nextStep, /already bound/u);
  assert.deepEqual(noted.value.revisionCheck, { tool: 'life_revision_check', arguments: {
    graphHash: noted.value.graphHash, fromModelHash: modelHash, toModelHash: noted.value.modelHash, accessScopes: ['author'],
  } });
  assert.equal(plain.value.graphHash, undefined);
  assert.equal(plain.value.revisionCheck, undefined);
  const read = (await call('life_understanding_read', { graphHash: noted.value.graph.graphHash, accessScopes: ['author'], nodeIds: noted.value.graph.noteIds })).value;
  const conclusions = read.notes.filter((note) => note.kind === 'interpretation' && note.holder === 'test');
  assert.equal(conclusions.length, 2);
  assert.ok(conclusions.some((note) => /^ada's own conclusion from "Her mother burns her letters" \(1835 to 1836\), in their terms, not the modeler's judgment: What I love is taken if it is seen\.$/u.test(note.text)));

  // A missing process is reported by name.
  const missing = await client.callTool({ name: 'life_events_record', arguments: { requestId: 'events-3', previousModelHash: modelHash, holder: 'test',
    events: [{ label: 'Something', start: 1830, end: 1831, moves: [{ process: 'ada.courage', after: 3 }] }] } });
  assert.equal(missing.isError, true);
  assert.match(JSON.stringify(missing.content), /moves names ada\.courage, which is not a process of the model/u);

  // Many series in one call: one revision, one reply; the single form still works.
  const outlook = (subject) => ({ subject, series: { id: `${subject}-outlook`, question: `How does ${subject} see the future?`, unit: 'attention',
    answers: [{ key: 'hope', meaning: 'Expects it to go well.' }, { key: 'fear', meaning: 'Expects it to go badly.' }] },
  readings: [{ start: 1830, end: 1840, why: 'Before.', weights: { hope: 0.6, fear: 0.4 }, tag: 'sketch' }, { start: 1840, end: 1850, why: 'After.', weights: { hope: 0.2, fear: 0.8 }, tag: 'sketch' }] });
  const cast = await call('life_series_record', { requestId: 'cast', previousModelHash: plain.value.modelHash, reason: 'The cast\'s outlook.', many: [outlook('ada'), outlook('mother')] });
  assert.deepEqual(cast.value.series.map((item) => item.id), ['ada-outlook', 'mother-outlook']);
  assert.deepEqual(cast.value.change.normalized_cuts, { added: 4, replaced: 0, removed: 0 });
  const castModel = (await call('life_model_inspect', { modelHash: cast.value.modelHash, includeDefinition: true })).value.model;
  assert.equal(castModel.revision.number, 4);
  const single = await call('life_series_record', { requestId: 'single', previousModelHash: plain.value.modelHash, reason: 'One outlook.', ...outlook('ada') });
  assert.equal(single.value.series.id, 'ada-outlook');
  const both = await client.callTool({ name: 'life_series_record', arguments: { requestId: 'both', previousModelHash: plain.value.modelHash, reason: 'Both.', ...outlook('ada'), many: [outlook('mother')] } });
  assert.equal(both.isError, true);
});

test('two Things whose labels shorten to the same id stay two Things, and what happened in the first stays there', () => {
  const house = { label: 'The room on the first floor of the house', kind: 'place' };
  const school = { label: 'The room on the first floor of the school', kind: 'place' };
  const talk = { id: 'event.talk', label: 'They talk', start: 1835, end: 1836, place: house.label };
  const apply = (model, input) => { const recorded = eventsChange(model, { holder: 'test', ...input }); return [applyModelChange(model, HASH, recorded.change).successor, recorded.change]; };
  const [first] = apply(world(), { things: [house], events: [talk] });
  const [model] = apply(first, { things: [school] });
  const label = (id) => model.meaning_model.referents.find((referent) => referent.id === id)?.boundary;
  const where = model.meaning_model.event_referent_bindings.find((binding) => binding.id === 'binding.event.talk.place').referent_id;
  assert.equal(where, 'place.the-room-on-the-first-floor', 'whichever came first keeps the short id');
  assert.equal(label(where), house.label);
  assert.equal(model.meaning_model.referents.filter((referent) => referent.id.startsWith('place.')).length, 2);
  // Each is found by its label, and recorded again under it, in one call too.
  const placed = (input) => apply(model, input)[1].upsert.event_referent_bindings.find((binding) => binding.role === 'setting').referent_id;
  assert.equal(label(placed({ events: [{ ...talk, id: 'event.lesson', label: 'A lesson', place: school.label }] })), school.label);
  assert.equal(apply(model, { things: [school, house] })[0].meaning_model.referents.length, model.meaning_model.referents.length);
  assert.equal(apply(world(), { things: [school, house] })[0].meaning_model.referents.filter((referent) => referent.id.startsWith('place.')).length, 2);
});

test('through the real server: an Event with a place and a Thing can be given other dates, and what is bound to them follows', async (t) => {
  const { call } = await connect(t);
  let requests = 0;
  const record = async (previousModelHash, input) => (await call('life_events_record', { requestId: `dates-${requests += 1}`, previousModelHash, holder: 'test', ...input })).value.modelHash;
  const spans = async (modelHash, part) => (await call('life_model_inspect', { modelHash, includeDefinition: true })).value.model.meaning_model.event_referent_bindings
    .filter((binding) => binding.interval && binding.id.includes(part)).map((binding) => [binding.id, binding.interval.start, binding.interval.end]);
  const burn = { id: 'event.burn', label: 'The letters burn' };
  const house = { label: 'The house', kind: 'place', start: 1805, end: 1860, frame: 'the south-west corner' };
  const first = await record(await built(call), { things: [house, { label: 'The stove', kind: 'object', within: 'The house', at: [2, 6] }],
    events: [{ ...burn, start: 1835, end: 1836, place: 'The house', people: [{ id: 'ada', at: [1, 2] }] }] });
  const dated = (start, end) => [['binding.event.burn.place', start, end], ['binding.position.burn.ada', start, end]];
  assert.deepEqual(await spans(first, 'burn'), dated(1835, 1836));
  const moved = { ...burn, start: 1840, end: 1841, revises: { start: 1835, end: 1836 } };
  assert.deepEqual(await spans(await record(first, { events: [moved] }), 'burn'), dated(1840, 1841), 'moved');
  assert.deepEqual(await spans(await record(first, { events: [{ ...moved, place: 'The house' }] }), 'burn'), dated(1840, 1841), 'moved, with its place given again');
  assert.deepEqual(await spans(await record(first, { events: [{ ...burn, start: 1835.25, end: 1835.5 }] }), 'burn'), dated(1835.25, 1835.5), 'narrowed');
  assert.deepEqual(await spans(await record(first, { events: [{ ...burn, start: 1834, end: 1837 }] }), 'burn'), dated(1834, 1837), 'widened');
  // Within the span of the place and of the person, where the Event reaches past it.
  assert.deepEqual(await spans(await record(first, { events: [{ ...burn, start: 1804, end: 1837 }] }), 'burn'), [['binding.event.burn.place', 1805, 1837], ['binding.position.burn.ada', 1810, 1837]]);
  assert.deepEqual(await spans(await record(first, { events: [{ id: 'event.sale', label: 'The house is sold', start: 1804, end: 1806, place: 'The house' }] }), 'sale'), [['binding.event.sale.place', 1805, 1806]]);
  // A Thing until an earlier end, with where it stands.
  const shorter = await record(first, { things: [{ label: 'The stove', kind: 'object', end: 1850 }] });
  assert.deepEqual(await spans(shorter, 'stove'), [['binding.position.thing.the-stove', 1805, 1850], ['binding.thing.the-stove.life.subject', 1805, 1850]]);
});

test('an Event keeps its written description when it is recorded again, and one made from its label follows the label', () => {
  const model = world();
  const root = model.meaning_model.events.find((event) => event.id === 'event.world');
  root.boundary = 'A mill town'; root.description = 'The mill feeds the town. The river decides which years are good.';
  const again = (from, event) => eventsChange(from, { holder: 'test', events: [event] }).change.upsert.events.find((item) => item.id === event.id);
  assert.equal(again(model, { id: 'event.world', label: 'A mill town', start: 1790, end: 1870 }).description, root.description, 'widening the world, as the message on what lies outside it asks');
  assert.equal(again(model, { id: 'event.world', label: 'A mill town by a river', start: 1790, end: 1870 }).description, root.description);
  const fair = { id: 'event.fair', label: 'A fair', start: 1840, end: 1841 };
  const recorded = applyModelChange(model, HASH, eventsChange(model, { holder: 'test', events: [fair] }).change).successor;
  assert.equal(again(recorded, { ...fair, label: 'The spring fair' }).description, 'The spring fair');
});

test('someone keeps their role in an Event, and the Event what it rests on, when only their place in it is added', () => {
  const burn = { id: 'event.burn', label: 'The letters burn', start: 1835, end: 1836 };
  const recorded = eventsChange(world(), { holder: 'test', things: [{ label: 'The kitchen', kind: 'place', frame: 'the door' }],
    events: [{ ...burn, place: 'The kitchen', tag: 'source', people: [{ id: 'mother', role: 'the one who burns them' }] }] });
  assert.match(recorded.pointers.join('\n'), /where does each one stand there/u, 'the tool asks for the next call');
  const model = applyModelChange(world(), HASH, recorded.change).successor;
  const again = (event) => { const { change } = eventsChange(model, { holder: 'test', events: [{ ...burn, ...event }] });
    const mother = change.upsert.event_referent_bindings.find((binding) => binding.id === 'binding.event.burn.mother');
    return [mother.role, mother.provenance[0], change.upsert.events[0].provenance[0]]; };
  assert.deepEqual(again({ people: [{ id: 'mother', at: [1, 2] }] }), ['the one who burns them', 'source: life_events_record by test', 'source: life_events_record by test']);
  // What the call gives still counts.
  assert.deepEqual(again({ tag: 'invented', people: [{ id: 'mother', role: 'witness' }] }), ['witness', 'invented: life_events_record by test', 'invented: life_events_record by test']);
});

test('people and Things are found by their name or label in any alphabet, and a Thing also when it was given an id of its own', () => {
  const life = { born: 1820, until: 1860, processes: false, inner: false };
  const cast = recordPeople(world(), { holder: 'test', people: [{ name: 'Анна Каренина', ...life }, { name: 'Zoë', ...life }] });
  const model = applyModelChange(world(), HASH, cast.change).successor;
  const bound = (event, things) => { const { change } = eventsChange(model, { holder: 'test', things, events: [{ id: 'event.visit', label: 'A visit', start: 1850, end: 1851, ...event }] });
    return change.upsert.event_referent_bindings.filter((binding) => binding.id.startsWith('binding.event.visit.')).map((binding) => binding.referent_id); };
  assert.deepEqual(bound({ people: [{ id: 'Анна Каренина' }, { id: 'Zoë' }] }), cast.receipt.ids);
  assert.match(bound({ place: 'Вокзал' }, [{ label: 'Вокзал', kind: 'place' }])[0], /^place\.[0-9a-f]{8}$/u);
  assert.deepEqual(bound({ place: 'The old house' }, [{ id: 'house', label: 'The old house', kind: 'place' }]), ['house']);
  assert.deepEqual(bound({ place: 'house', people: [{ id: 'The bell' }] }, [{ id: 'house', label: 'The old house', kind: 'place' }, { id: 'bell.1', label: 'The bell', kind: 'object' }]), ['house', 'bell.1']);
  // Two Things with one label: neither is guessed.
  assert.throws(() => bound({ place: 'The inn' }, [{ id: 'inn.a', label: 'The inn', kind: 'place' }, { id: 'inn.b', label: 'The inn', kind: 'place' }]), /place names The inn, which is not a Thing/u);
});

test('a Thing whose kind has the word human or person in it stays a Thing', () => {
  const things = [{ label: 'Old Uppsala', kind: 'human settlement' }, { label: 'The mill company', kind: 'legal person' }];
  const cast = recordPeople(world(), { holder: 'test', people: [{ name: 'Zoë', born: 1820, until: 1860, processes: false, inner: false }] });
  let model = applyModelChange(world(), HASH, cast.change).successor;
  model = applyModelChange(model, HASH, eventsChange(model, { holder: 'test', things }).change).successor;
  // It can be recorded again, be a place and take part.
  const { change } = eventsChange(model, { holder: 'test', things, events: [{ id: 'event.market', label: 'A market', start: 1850, end: 1851, place: 'Old Uppsala', people: [{ id: 'The mill company' }] }] });
  assert.deepEqual(change.upsert.event_referent_bindings.map((binding) => binding.referent_id), ['thing.old-uppsala', 'thing.the-mill-company']);
  // The people check asks for the life of the person alone.
  assert.deepEqual(peopleOf(indexModel(model)).map((referent) => referent.id), cast.receipt.ids);
});

test('the word given for the kind of a Thing is stored as given, in any alphabet', () => {
  const kinds = ['château', 'кафе', '寺', 'Public House', 'place', 'a school for the children of the poor'];
  const { change } = eventsChange(world(), { holder: 'test', things: kinds.map((kind, index) => ({ label: `Thing ${index}`, kind })) });
  assert.deepEqual(change.upsert.referents.map((referent) => [thingKind(referent), referent.continuity_criterion]),
    ['château', 'кафе', '寺', 'public-house', 'place', 'a school for the children of the poor'].map((kind) => [kind, `the same ${kind.replace('-', ' ')}`]));
  assert.deepEqual(change.upsert.referents.map((referent) => referent.id.split('.')[0]), ['thing', 'thing', 'thing', 'thing', 'place', 'thing']);
  assert.throws(() => eventsChange(world(), { holder: 'test', things: [{ label: 'Ada', kind: 'Person' }] }), /a person is recorded with life_people_record/u);
});
