// Saying what happened in one small call (life_events_record), and many series in one call (life_series_record many).
import assert from 'node:assert/strict';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { firstWrite } from '../src/first-write.mjs';
import { applyModelChange } from '../src/model-change.mjs';
import { eventsChange } from '../src/events-record.mjs';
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

async function connect(t) {
  const client = new Client({ name: 'events-record-test', version: '1' });
  const env = { ...process.env, MEANING_MODEL_SURFACE: 'full', MEANING_MODEL_ADDONS: '' };
  delete env.LIFE_SIM_STATE_FILE; delete env.MEANING_MODEL_REPLIES; delete env.MEANING_MODEL_LEAN_RESULTS;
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
