// A stretch of work, and what waits when one has been done (work-stretch.mjs), in every mode: after a stretch of work
// on a model the next area of the review leads every report, after two what adds to the model waits until one area has
// been looked at, and work that was here before the round began starts with the review. The wait on a text, by
// stretches of words, is tested with the text (checklist-hold.test.mjs, areas.test.mjs, passage-write.test.mjs).
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { forgetRounds, roundStart } from '../src/areas.mjs';
import { breadthChange } from '../src/breadth-record.mjs';
import { eventsChange } from '../src/events-record.mjs';
import { firstWrite } from '../src/first-write.mjs';
import { briefWriteReply } from '../src/lean-results.mjs';
import { applyModelChange } from '../src/model-change.mjs';
import { valuesChange, valuesReport } from '../src/values-record.mjs';
import { CALL_WORDS, STRETCH_WORDS, STRETCH_WRITES, askedAt, modelStretch, modelWorkLine, modelWorkWait } from '../src/work-stretch.mjs';
import { begunHere } from './areas-helper.mjs';
import { carved, takenFurther } from './helpers/taken-further.mjs';

const SERVER = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'server.ts');
const HASH = 'a'.repeat(64);
const scale = { minimum: 0, maximum: 10, anchors: [[0, 'none'], [10, 'full']] };
const harvest = (time, value = 5) => ({ holder: 'modeler', reason: 'One more year of the harvest.',
  values: [{ processId: 'harvest', process: { label: 'The harvest', scale, parent: 'world' }, points: [{ time, value, tag: 'sketch' }] }] });
const seed = () => { const model = firstWrite().arguments.model; model.meaning_model.events[0].interval = { start: 1800, end: 1900 }; return model; };
// The model after `count` more writes, each one revision of it.
const worked = (model, count, from = 1800) => {
  let current = model;
  for (let step = 0; step < count; step += 1) current = applyModelChange(current, HASH, valuesChange(current, harvest(from + current.revision.number + step / 100))).successor;
  return current;
};
const answered = (model, key, extra = {}) => applyModelChange(model, HASH, breadthChange(model, { holder: 'modeler', tag: 'sketch', candidate: `area:${key}`, answer: 'not_modeled',
  concept: { label: `Looked at: ${key}` }, reason: 'Looked at, and not followed in this small world.', ...extra }).change).successor;

test('the sizes of a stretch: of text in words, of one call, and of work on the model in revisions', () => {
  assert.deepEqual([STRETCH_WORDS, CALL_WORDS, STRETCH_WRITES], [2_000, 3_000, 10]);
});

test('work on a model begun here: after one stretch the next area leads, after two adding waits, and an area looked at starts the count again', () => {
  const start = begunHere(seed());
  assert.equal(askedAt(start), null);
  assert.deepEqual(modelStretch(start), { writes: 0, asked: null, round: 0, returned: false, lead: false, waits: false, left: 20 });
  // Nine revisions: nothing leads and nothing waits.
  const nine = worked(start, 9);
  assert.deepEqual([modelStretch(nine).writes, modelStretch(nine).lead, modelStretch(nine).waits, modelStretch(nine).left], [9, false, false, 11]);
  assert.equal(modelWorkLine(nine), null); assert.equal(modelWorkWait(nine), null);
  // Ten: the next area leads, and says how soon adding waits before it names the area.
  const ten = worked(nine, 1);
  assert.deepEqual([modelStretch(ten).lead, modelStretch(ten).waits, modelStretch(ten).left], [true, false, 10]);
  assert.match(modelWorkLine(ten), /^Review of areas: 10 revisions of the model since it was begun, and you have not yet asked yourself where it is weak\. Look at one area now: after 10 more revisions, adding to the model waits until you have\. Next: Places, and where everything is\. The model holds no place\. /u);
  assert.match(modelWorkLine(ten), /Then write down what you found \(life_breadth_record, candidate "area:places"\): modeled when the model now holds it, later with a plan of what you will add in a later round, or not_modeled with why it is not followed here\.$/u);
  assert.equal(modelWorkWait(ten), null, 'after one stretch nothing is refused');
  // Nineteen: one revision is left. Twenty: adding waits, and the refusal says what passes meanwhile.
  assert.match(modelWorkLine(worked(ten, 9)), /Look at one area now: after 1 more revision, adding to the model waits until you have\. Next: /u);
  const twenty = worked(ten, 10);
  assert.deepEqual([modelStretch(twenty).writes, modelStretch(twenty).waits, modelStretch(twenty).left], [20, true, 0]);
  assert.match(modelWorkLine(twenty), /^Review of areas: 20 revisions of the model since it was begun, and you have not yet asked yourself where it is weak\. Look at one area now: adding to the model waits until you have\. Next: /u);
  const wait = modelWorkWait(twenty);
  assert.match(wait, /^Adding to the model waits until you have asked yourself where it is weak\. 20 revisions have been made to this model, and no area of the review has been looked at yet\. Look at one area now and write down what you found: Places, and where everything is\. /u);
  assert.match(wait, / Then send this again\. A write that changes what the model holds of this area, as counted here, passes meanwhile, and so does what reads the model, divides a process \(life_carve_record\), weighs the causes of an Event \(life_cause_record\) or answers a question of the report \(life_breadth_record\)\.$/u);
  // One area looked at: the count starts again from that answer, whatever the answer was.
  const looked = answered(twenty, 'places');
  assert.equal(askedAt(looked), 21);
  assert.deepEqual(modelStretch(looked), { writes: 0, asked: 21, round: 0, returned: false, lead: false, waits: false, left: 20 });
  assert.equal(modelWorkWait(looked), null); assert.equal(modelWorkLine(looked), null);
  // A stretch later the next area leads again: one not looked at yet, and when all have been, the one looked at
  // longest ago, so the review comes back for as long as the work goes on.
  const later = worked(looked, 10);
  assert.match(modelWorkLine(later), /^Review of areas: 10 revisions of the model since you last asked yourself where it is weak\. Look at one area now: after 10 more revisions, adding to the model waits until you have\. Next: Things that are not people\. /u);
  const all = answered(answered(later, 'things'), 'world');
  const again = worked(all, 20);
  assert.match(modelWorkWait(again), /^Adding to the model waits until you have asked yourself where it is weak\. 20 revisions have been made since you last looked at an area of the review\. Look at one area now and write down what you found: Places, and where everything is\. /u);
  assert.equal(modelWorkWait(answered(again, 'places', { answer: 'later', plan: 'The fields and the road to the mill, with where each stands.' })), null, 'left for a later round, with a plan, is an answer too');
});

test('work that was here before the round began starts with the review: the next area leads at once, and adding waits after one stretch', () => {
  // A model with thirty revisions and one area answered, met by a new server process.
  const earlier = worked(answered(worked(begunHere(seed()), 12), 'places'), 17);
  forgetRounds();
  assert.deepEqual(modelStretch(earlier), { writes: 0, asked: 13, round: 30, returned: true, lead: true, waits: false, left: 10 });
  assert.match(modelWorkLine(earlier), /^Review of areas: this model was here before this round began, and a round starts with the review: 3 of 3 areas not looked at in this round\. Look at one area now: after 10 more revisions, adding to the model waits until you have\. Next: Things that are not people\. /u);
  assert.equal(modelWorkWait(earlier), null);
  const nine = worked(earlier, 9);
  assert.equal(modelWorkWait(nine), null);
  const ten = worked(nine, 1);
  assert.match(modelWorkWait(ten), /^Adding to the model waits until you have asked yourself where it is weak\. This model was here before this round began, a round starts with the review of areas, and 10 revisions have been made in this round with no area looked at\. Look at one area now and write down what you found: Things that are not people\. /u);
  // An area looked at in this round: the work goes on as it does on a model begun here.
  const looked = answered(ten, 'things');
  assert.deepEqual([modelStretch(looked).returned, modelStretch(looked).lead, modelStretch(looked).waits, modelStretch(looked).left], [false, false, false, 20]);
  // What an earlier round left for a later one is due, and comes first.
  forgetRounds();
  const planned = answered(worked(begunHere(seed()), 3), 'world', { answer: 'later', plan: 'What the harvest depends on: the frost and the price of seed.' });
  forgetRounds();
  assert.match(modelWorkLine(planned), /Next: The world beneath: what depends on what, and why\. .* You left this for a later round: What the harvest depends on: the frost and the price of seed\. It is due now\. Then write down what you found/u);
});

// A place, as life_events_record adds it.
const withPlace = (model, label = 'The parish road') => applyModelChange(model, HASH, eventsChange(model, { holder: 'modeler', things: [{ label, kind: 'place' }] }).change).successor;

test('while adding waits, a write that adds to the area the wait names passes, so that area can be answered with what the model holds', () => {
  // A model begun here, twenty revisions, no area looked at: the wait names places, and the model holds no place.
  const twenty = worked(begunHere(seed()), 20);
  assert.match(modelWorkWait(twenty), /write down what you found: Places, and where everything is\. The model holds no place\./u);
  // The work the wait asks for: a place. Judged on the model as the write would leave it, it passes; a write that
  // adds elsewhere still waits, and so does one judged without what it would leave.
  const placed = withPlace(twenty);
  assert.equal(modelWorkWait(twenty, placed), null, 'a place added to a model with no place');
  assert.match(modelWorkWait(twenty, worked(twenty, 1)), /^Adding to the model waits until you have asked yourself where it is weak\./u, 'one more year of the harvest is not that');
  assert.match(modelWorkWait(twenty), /^Adding to the model waits/u);
  // Before it, the area could not be answered as modeled; after it, it can, and the answer starts the count again.
  assert.throws(() => breadthChange(twenty, { holder: 'modeler', tag: 'sketch', candidate: 'area:places', answer: 'modeled', concept: { label: 'Where it happens' }, reason: 'The road is there now.' }),
    /^Error: modeled says the model now holds it, and it holds none of it: The model holds no place\. Record it first \(life_events_record: /u);
  // One such write does not lift the wait: the next write waits again, now for the next area that holds nothing.
  assert.match(modelWorkWait(placed, worked(placed, 1)), /write down what you found: Things that are not people\. The model holds no Thing but its people/u);
  const looked = answered(placed, 'places', { answer: 'modeled' });
  assert.equal(modelWorkWait(looked, worked(looked, 1)), null);

  // The second round of a model whose first round left places for later, with a plan, and added none. Ten revisions
  // into the round the wait names that area, since what an earlier round left comes first.
  forgetRounds();
  const first = worked(answered(worked(begunHere(seed()), 3), 'places', { answer: 'later', plan: 'The road, the mill and the fields, with where the harvest is brought in.' }), 2);
  forgetRounds(); roundStart(first);
  const back = worked(first, 10);
  assert.match(modelWorkWait(back), /write down what you found: Places, and where everything is\. The model holds no place\..* You left this for a later round: The road, the mill and the fields, with where the harvest is brought in\. It is due now\./u);
  // Neither modeled nor later is an answer the model allows there yet: it holds no place, and nothing has changed
  // since the plan was written. Without the write below, only "not followed after all" would be left.
  const answer = (model, extra) => breadthChange(model, { holder: 'modeler', tag: 'sketch', candidate: 'area:places', concept: { label: 'Where it happens' }, reason: 'Looked at again.', ...extra });
  assert.throws(() => answer(back, { answer: 'modeled' }), /it holds none of it/u);
  assert.throws(() => answer(back, { answer: 'later', plan: 'The same, later still.' }), /nothing there has changed since\. This is that later round: add to the model there now \(life_events_record: /u);
  // The planned places pass while everything else waits, and then the area is answered as modeled.
  const road = withPlace(back);
  assert.equal(modelWorkWait(back, road), null);
  assert.match(modelWorkWait(back, worked(back, 1)), /^Adding to the model waits/u);
  // What an earlier round left stays the area named until it is answered, so the rest of the plan passes too.
  assert.equal(modelWorkWait(road, withPlace(road, 'The mill')), null);
  const done = applyModelChange(road, HASH, answer(road, { answer: 'modeled' }).change).successor;
  assert.equal(modelWorkWait(done, worked(done, 1)), null);
});

test('once the review leads, the report carries it straight after where the pass stands, and the short form of a reply keeps it besides its three lines', () => {
  const ten = worked(begunHere(seed()), 10);
  const report = valuesReport(ten, { focus: ['harvest'] });
  assert.equal(report.leads, 1);
  assert.match(report.next[1], /^Review of areas: 10 revisions of the model since it was begun/u);
  assert.ok(report.down.includes(1), 'it is one of the lines down the trees');
  // The short form: where the pass stands, the review, and the next two lines of the report, none of them pushed out.
  const brief = briefWriteReply({ stored: true, values: report }).values;
  assert.equal(brief.next[0], report.next[0]);
  assert.match(brief.next[1], /^Review of areas: 10 revisions of the model since it was begun, and you have not yet asked yourself where it is weak\. Look at one area now: after 10 more revisions, adding to the model waits until you have\. Next: Places/u);
  assert.equal(brief.next[2].slice(0, 60), report.next[2].slice(0, 60)); assert.equal(brief.next[3].slice(0, 60), report.next[3].slice(0, 60));
  assert.equal('leads' in brief, false); assert.equal('down' in brief, false);
  // Before a stretch has been done the review is one line among the others, and nothing leads.
  const three = valuesReport(worked(begunHere(seed()), 3), { focus: ['harvest'] });
  assert.equal('leads' in three, false);
  assert.ok(!three.next[1].startsWith('Review of areas: '));
});

async function connect(t, stateFile = null, addons = '') {
  const client = new Client({ name: 'work-stretch-test', version: '1' });
  const env = { ...process.env, MEANING_MODEL_SURFACE: 'full', MEANING_MODEL_ADDONS: addons };
  delete env.LIFE_SIM_STATE_FILE; delete env.MEANING_MODEL_REPLIES; delete env.MEANING_MODEL_LEAN_RESULTS;
  if (stateFile) env.LIFE_SIM_STATE_FILE = stateFile;
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [SERVER], env, stderr: 'ignore' }));
  t.after(() => client.close().catch(() => {}));
  const raw = (name, args) => client.callTool({ name, arguments: args });
  const call = async (name, args) => { const result = await raw(name, args); assert.ok(!result.isError, `${name}: ${JSON.stringify(result.content).slice(0, 700)}`); return result.structuredContent; };
  const refused = async (name, args) => { const result = await raw(name, args); assert.equal(result.isError, true, `${name} should wait: ${JSON.stringify(result.structuredContent ?? result.content).slice(0, 300)}`); return result.content[0].text; };
  return { call, refused, close: () => client.close() };
}

test('through the real server, with no add-on: every tool that adds to the model waits after two stretches; what looks, divides, weighs causes, answers or adds to the area named passes; and one area answered lets the work go on', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'work-stretch-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const stateFile = join(directory, 'state.sqlite');
  const { call, refused, close } = await connect(t, stateFile);
  const first = firstWrite().arguments;
  first.model.meaning_model.events[0].interval = { start: 1800, end: 1900 };
  let modelHash = (await call('life_model_register', first)).modelHash;
  // A whole with its parts, two Events, and then the harvest year by year: twenty revisions, and no area looked at.
  modelHash = (await call('life_values_record', takenFurther(modelHash, 'household', { holder: 'modeler', times: [1805, 1845] }))).modelHash;
  modelHash = (await call('life_events_record', { requestId: 'events', previousModelHash: modelHash, holder: 'modeler',
    events: [{ id: 'event.frost', label: 'A late frost', start: 1815.3, end: 1815.4 }, { id: 'event.hunger', label: 'The hungry winter', start: 1815.9, end: 1816.3 }] })).modelHash;
  const value = (step) => ({ requestId: `v${step}`, previousModelHash: modelHash, ...harvest(1800 + step) });
  let reply = null;
  for (let step = 3; step <= 9; step += 1) { reply = await call('life_values_record', value(step)); modelHash = reply.modelHash; }
  assert.ok(!reply.values.next.some((line) => line.startsWith('Review of areas: 9 revisions')), 'before a stretch has been done nothing leads');
  reply = await call('life_values_record', value(10)); modelHash = reply.modelHash;
  assert.match(reply.values.next[1], /^Review of areas: 10 revisions of the model since it was begun, and you have not yet asked yourself where it is weak\. Look at one area now: after 10 more revisions, adding to the model waits until you have\. Next: /u, 'the reply to the tenth write leads with the review');
  for (let step = 11; step <= 20; step += 1) { reply = await call('life_values_record', value(step)); modelHash = reply.modelHash; }
  assert.match(reply.values.next[1], /^Review of areas: 20 revisions of the model since it was begun, and you have not yet asked yourself where it is weak\. Look at one area now: adding to the model waits until you have\. /u);

  // Every tool that adds to the model waits now, and each refusal names the area to look at.
  const WAITS = /^Adding to the model waits until you have asked yourself where it is weak\. 20 revisions have been made to this model, and no area of the review has been looked at yet\. Look at one area now and write down what you found: /u;
  assert.match(await refused('life_values_record', value(21)), WAITS);
  assert.match(await refused('life_events_record', { requestId: 'more-events', previousModelHash: modelHash, holder: 'modeler', events: [{ id: 'event.thaw', label: 'The thaw', start: 1816.3, end: 1816.4 }] }), WAITS);
  assert.match(await refused('life_people_record', { requestId: 'people', previousModelHash: modelHash, holder: 'modeler', people: [{ name: 'Ada Field', born: 1810, until: 1880, values: { body: [[1820, 7], [1870, 3]] } }] }), WAITS);
  assert.match(await refused('life_importance_record', { requestId: 'importance', previousModelHash: modelHash, holder: 'modeler', tag: 'sketch', reason: 'How much the winter mattered.',
    scales: [{ id: 'village', audience: 'Everyone in the village', preset: 'rarity' }] }), WAITS);
  assert.match(await refused('life_model_revise', { requestId: 'revise', previousModelHash: modelHash, change: { reason: 'The world, described again.',
    upsert: { events: [{ ...first.model.meaning_model.events[0], description: 'The parish and its harvests, 1800 to 1900.' }] } } }), WAITS);

  // Looking passes, and so does what the review asks for: a division, the causes of an Event weighed.
  const read = await call('life_model_questions', { modelHash });
  assert.deepEqual(read.review.areas.map((area) => area.answer), ['not looked at yet', 'not looked at yet', 'not looked at yet']);
  await call('life_model_inspect', { modelHash });
  modelHash = (await call('life_carve_record', carved(modelHash, 'household', { holder: 'modeler' }))).modelHash;
  modelHash = (await call('life_cause_record', { requestId: 'why', previousModelHash: modelHash, holder: 'modeler', tag: 'sketch', reason: 'Why the winter was hungry.',
    questions: [{ outcomeEventId: 'event.hunger', contrast: 'rather than a winter with enough', measure: 'probability', actual: 0.8, causes: [{ eventId: 'event.frost', without: 0.2, reason: 'With no frost the harvest is whole.' }] }] })).modelHash;
  assert.match(await refused('life_values_record', value(22)), /^Adding to the model waits until you have asked yourself where it is weak\. 22 revisions have been made to this model/u, 'neither is an area looked at');
  // The area the wait names holds nothing, so it cannot be answered as modeled yet; the write that adds to it passes.
  const WHERE = { requestId: 'area', previousModelHash: modelHash, holder: 'modeler', tag: 'sketch', candidate: 'area:places', answer: 'modeled',
    concept: { label: 'Where the harvest happens' }, reason: 'The village and its fields are in the model now; nothing yet says where each Event happens.' };
  assert.match(await refused('life_breadth_record', WHERE), /^modeled says the model now holds it, and it holds none of it: The model holds no place\. Record it first \(life_events_record: /u);
  modelHash = (await call('life_events_record', { requestId: 'places', previousModelHash: modelHash, holder: 'modeler',
    things: [{ id: 'place.village', label: 'The village', kind: 'place' }, { label: 'The fields above the village', kind: 'place', within: 'place.village' }] })).modelHash;
  // One such write does not lift the wait: what adds elsewhere still waits, now for the next area that holds nothing.
  assert.match(await refused('life_values_record', value(22)), /^Adding to the model waits until you have asked yourself where it is weak\. 23 revisions have been made to this model, and no area of the review has been looked at yet\. Look at one area now and write down what you found: Things that are not people\. /u);
  // A series needs something to follow, and the model holds the village now: it waits like the rest.
  assert.match(await refused('life_series_record', { requestId: 'series', previousModelHash: modelHash, subject: 'place.village', reason: 'How the village lives.',
    series: { id: 'work', question: 'How do the people of the village earn their living?', unit: 'share of people', answers: [{ key: 'land', meaning: 'Farming.' }, { key: 'wage', meaning: 'Wages.' }] },
    readings: [{ start: 1800, end: 1850, weights: { land: 0.8, wage: 0.2 }, tag: 'sketch', why: 'Almost all on the land.' }] }),
    /^Adding to the model waits until you have asked yourself where it is weak\. 23 revisions have been made to this model/u);
  // One area looked at and answered: the same write goes through, and nothing leads its reply.
  const looked = await call('life_breadth_record', { ...WHERE, previousModelHash: modelHash });
  modelHash = looked.modelHash;
  reply = await call('life_values_record', value(22)); modelHash = reply.modelHash;
  assert.ok(!reply.values.next.some((line) => /^Review of areas: \d+ revisions/u.test(line)), 'the count has started again');
  assert.equal(reply.values.done, false);
  await close();

  // A second process on the same work: a round starts with the review, so the next area leads from the first reply,
  // and adding waits after one stretch in this round with no area looked at.
  const back = await connect(t, stateFile);
  reply = await back.call('life_values_record', value(30)); modelHash = reply.modelHash;
  assert.match(reply.values.next[1], /^Review of areas: this model was here before this round began, and a round starts with the review: 3 of 3 areas not looked at in this round\. Look at one area now: after 9 more revisions, adding to the model waits until you have\. Next: /u);
  for (let step = 31; step <= 39; step += 1) { reply = await back.call('life_values_record', { ...value(step) }); modelHash = reply.modelHash; }
  assert.match(await back.refused('life_values_record', value(40)), /^Adding to the model waits until you have asked yourself where it is weak\. This model was here before this round began, a round starts with the review of areas, and 10 revisions have been made in this round with no area looked at\. /u);
  modelHash = (await back.call('life_breadth_record', { requestId: 'area-back', previousModelHash: modelHash, holder: 'modeler', tag: 'sketch', candidate: 'area:places', answer: 'later',
    plan: 'The fields, the mill and the road between them, with where the harvest is brought in.', concept: { label: 'Where the harvest happens' }, reason: 'Nothing in the model has a place yet.' })).modelHash;
  reply = await back.call('life_values_record', value(40));
  assert.equal(reply.stored, true);
});

test('through the real server: the round on a model registered here starts with its registration, whatever is written first, and a model an earlier process took further was here before', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'work-stretch-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const stateFile = join(directory, 'state.sqlite');
  const { call, close } = await connect(t, stateFile);
  const first = firstWrite().arguments;
  first.model.meaning_model.events[0].interval = { start: 1800, end: 1900 };
  let modelHash = (await call('life_model_register', first)).modelHash;
  // A division is written first, then the harvest year by year: one stretch, and nothing waits.
  const { concept: { process, ...concept }, candidates, ...division } = carved(modelHash);
  modelHash = (await call('life_carve_record', { ...division, concept, candidates: candidates.map(({ processId, ...candidate }) => candidate) })).modelHash;
  const value = (step) => ({ requestId: `v${step}`, previousModelHash: modelHash, ...harvest(1800 + step) });
  let reply = await call('life_values_record', value(1)); modelHash = reply.modelHash;
  assert.doesNotMatch(JSON.stringify(reply.values), /here before this round began/u);
  for (let step = 2; step <= 11; step += 1) { reply = await call('life_values_record', value(step)); modelHash = reply.modelHash; }
  assert.match(reply.values.next[1], /^Review of areas: 12 revisions of the model since it was begun, .* after 8 more revisions, adding to the model waits until you have\. /u);
  await close();

  // Another process registers the same model again, finds its newest revision and goes on: the model was here before.
  const back = await connect(t, stateFile);
  await back.call('life_model_register', first);
  reply = await back.call('life_values_record', value(12));
  assert.match(reply.values.next[1], /^Review of areas: this model was here before this round began, .* after 9 more revisions, adding to the model waits until you have\. /u);
});
