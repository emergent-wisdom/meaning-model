// One tree of processes (process-root.mjs): a life is a process with the person's processes under it, a process opened
// with no parent named is filed for now under its person's life or under the whole, and a parent named later takes it.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { firstWrite } from '../src/first-write.mjs';
import { applyModelChange } from '../src/model-change.mjs';
import { peopleChange } from '../src/people-record.mjs';
import { coverageSummary, reportTops, valuesChange, valuesReport } from '../src/values-record.mjs';
import { carveReport } from '../src/carve-index.mjs';
import { peopleCheck } from '../src/people-check.mjs';
import { indexModel } from '../src/model-questions.mjs';
import { rootProcess } from '../src/process-root.mjs';
import { breadthChange } from '../src/breadth-record.mjs';
import { roundTrip } from '../../scripts/six-forms.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const HASH = 'a'.repeat(64);
const apply = (model, change) => applyModelChange(model, HASH, change).successor;
function world(start = 1780, end = 1900) {
  const seed = firstWrite().arguments.model;
  seed.meaning_model.events[0].interval = { start, end };
  return seed;
}
const people = (model, list) => apply(model, peopleChange(model, { holder: 'test', people: list }).change);
const values = (model, list) => apply(model, valuesChange(model, { holder: 'test', reason: 'A test.', values: list }));
const edgesOf = (model, child) => model.decomposition.filter((edge) => edge.child === child);
const edgeOf = (model, child) => { const [edge, ...more] = edgesOf(model, child); assert.equal(more.length, 0, `${child} is filed once`); return edge ?? null; };
const points = (...pairs) => pairs.map(([time, value]) => ({ time, value, tag: 'sketch' }));
const ADA = 'person.ada-lovelace', BABBAGE = 'person.charles-babbage';
const twoPeople = () => people(world(), [
  { name: 'Ada Lovelace', born: 1815, until: 1852, processes: [{ key: 'body' }, { key: 'debt', label: 'Her betting debt', unit: 'pounds' }],
    values: { debt: [[1849, 500], [1852, 3200]] }, relationships: [{ with: 'Charles Babbage' }] },
  { name: 'Charles Babbage', born: 1791, until: 1871, processes: false, inner: false },
]);

test('a life is a process: the person\'s age, with their processes filed under it and the life under the whole', () => {
  const model = twoPeople();
  const life = model.processes.find((process) => process.id === `${ADA}.life`);
  assert.equal(life.unit, 'age (years)');
  assert.equal(life.scale.person_part, 'life');
  assert.equal(life.scale.subject_referent_id, ADA);
  assert.equal(life.scale.label, 'Ada Lovelace: life');
  assert.deepEqual(model.value_series.find((series) => series.process_id === life.id).points.map((point) => [point.time, point.value]), [[1815, 0], [1852, 37]]);
  // What the person template lays out is a part of the life; a process of the person's own sits there for now.
  assert.deepEqual(edgeOf(model, `${ADA}.body`), { id: `d.${ADA}.body`, parent: life.id, child: `${ADA}.body`, kind: 'functional_refinement' });
  assert.equal(edgeOf(model, `${ADA}.trust`).kind, 'functional_refinement');
  assert.equal(edgeOf(model, `${ADA}.with.charles-babbage`).kind, 'functional_refinement');
  assert.deepEqual(edgeOf(model, `${ADA}.debt`), { id: `d.${ADA}.debt`, parent: life.id, child: `${ADA}.debt`, kind: 'membership_view' });
  // Each life sits under the whole, and nothing but the whole has nothing above it.
  assert.deepEqual(edgeOf(model, life.id), { id: `d.${life.id}`, parent: 'world', child: life.id, kind: 'membership_view' });
  assert.equal(edgeOf(model, `${BABBAGE}.life`).parent, 'world');
  const filed = new Set(model.decomposition.map((edge) => edge.child));
  assert.deepEqual(model.processes.filter((process) => !filed.has(process.id)).map((process) => process.id), ['world']);
});

test('a person recorded again has the age written anew and nothing filed twice', () => {
  const model = twoPeople();
  const again = people(model, [{ id: ADA, name: 'Ada Lovelace', born: 1815, until: 1860 }]);
  assert.deepEqual(again.value_series.find((series) => series.process_id === `${ADA}.life`).points.map((point) => [point.time, point.value]), [[1815, 0], [1860, 45]]);
  assert.equal(again.processes.filter((process) => process.id === `${ADA}.life`).length, 1);
  const ids = again.decomposition.map((edge) => edge.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const edge of model.decomposition) assert.deepEqual(edgeOf(again, edge.child), edge, `${edge.child} stays where it was`);
  // The slow processes this call opens by default are parts of the same life.
  assert.equal(edgeOf(again, `${ADA}.kin`).parent, `${ADA}.life`);
});

test('a process opened with no parent named is filed for now: under its person\'s life, or else under the whole', () => {
  const model = values(twoPeople(), [
    { processId: 'harvest', process: { label: 'Harvest', unit: 'tons' }, points: points([1800, 5], [1850, 9]) },
    { processId: 'ada.letters', process: { label: 'Ada: letters written', unit: 'letters a year', subject: ADA }, points: points([1830, 40], [1850, 90]) },
  ]);
  assert.deepEqual(edgeOf(model, 'harvest'), { id: 'd.harvest', parent: 'world', child: 'harvest', kind: 'membership_view' });
  assert.deepEqual(edgeOf(model, 'ada.letters'), { id: 'd.ada.letters', parent: `${ADA}.life`, child: 'ada.letters', kind: 'membership_view' });
});

test('a parent named later takes a process from where it sat for now; a part is still moved only by a revision', () => {
  const start = values(twoPeople(), [
    { processId: 'harvest', process: { label: 'Harvest', unit: 'tons' }, points: points([1800, 5], [1850, 9]) },
    { processId: 'farming', process: { label: 'Farming', unit: 'farms' }, points: points([1800, 300], [1850, 240]) },
    { processId: 'household', process: { label: 'The Lovelace household', unit: 'people' }, points: points([1835, 2], [1850, 12]) },
  ]);
  const model = values(start, [{ processId: 'harvest', process: { parent: 'farming' } }, { processId: `${ADA}.debt`, process: { parent: `${ADA}.body` } },
    { processId: `${ADA}.life`, process: { parent: 'household' } }]);
  assert.deepEqual(edgeOf(model, 'harvest'), { id: 'd.harvest', parent: 'farming', child: 'harvest', kind: 'functional_refinement' });
  assert.equal(edgeOf(model, `${ADA}.debt`).parent, `${ADA}.body`);
  assert.equal(edgeOf(model, `${ADA}.life`).parent, 'household', 'the people of a household are filed under it once it is found');
  // Naming the same parent again changes nothing, and a part is not moved by naming another.
  assert.deepEqual(valuesChange(model, { holder: 'test', reason: 'r', values: [{ processId: 'harvest', process: { parent: 'farming' }, points: points([1825, 7]) }] }).upsert.decomposition, undefined);
  assert.throws(() => valuesChange(model, { holder: 'test', reason: 'r', values: [{ processId: 'harvest', process: { parent: 'household' } }] }),
    /harvest is already part of farming; change its decomposition edge with life_model_revise to move it\./u);
  // A person recorded again keeps the parent that was found for their life.
  const again = people(model, [{ id: ADA, name: 'Ada Lovelace', born: 1815, until: 1852 }]);
  assert.equal(edgeOf(again, `${ADA}.life`).parent, 'household');
});

test('a whole found above the whole: where the new parent sat for now gives way', () => {
  const above = { processId: 'universe', process: { label: 'Everything there is', unit: 'worlds' }, points: points([1780, 1], [1900, 1]) };
  const first = values(world(), [above]);
  assert.equal(edgeOf(first, 'universe').parent, 'world');
  const change = valuesChange(first, { holder: 'test', reason: 'r', values: [{ processId: 'world', process: { parent: 'universe' } }] });
  assert.deepEqual(change.remove, { decomposition: ['d.universe'] });
  const model = apply(first, change);
  assert.deepEqual(model.decomposition, [{ id: 'd.world', parent: 'universe', child: 'world', kind: 'functional_refinement' }]);
  assert.equal(rootProcess(model.processes, model.decomposition).id, 'universe');
  // The edges are real records: the six-form reading holds them, a filing for now among them, and gives the model back.
  assert.equal(roundTrip(first).identical, true);
  assert.equal(roundTrip(model).identical, true);
  // In one call nothing needs taking away.
  const once = valuesChange(world(), { holder: 'test', reason: 'r', values: [above, { processId: 'world', process: { parent: 'universe' } }] });
  assert.equal(once.remove, undefined);
  assert.deepEqual(once.upsert.decomposition, model.decomposition);
  // A real part above is still a cycle.
  assert.throws(() => valuesChange(model, { holder: 'test', reason: 'r', values: [{ processId: 'universe', process: { parent: 'world' } }] }), /universe cannot be filed under world, which is part of it\./u);
});

test('the seed\'s root is the whole under any id; a process that is only the first one opened is not', () => {
  const renamed = world(); renamed.processes[0].id = 'history';
  const first = values(renamed, [{ processId: 'harvest', process: { label: 'Harvest', unit: 'tons' }, points: points([1800, 5], [1850, 9]) }]);
  assert.deepEqual(edgeOf(first, 'harvest'), { id: 'd.harvest', parent: 'history', child: 'harvest', kind: 'membership_view' });
  // With no seed there is no whole until one process holds the others: nothing is filed inside the first one opened.
  const bare = world(); bare.processes = [];
  const loose = values(bare, [{ processId: 'a', process: { label: 'A', unit: 'tons' }, points: points([1800, 1], [1850, 2]) },
    { processId: 'b', process: { label: 'B', unit: 'tons' }, points: points([1800, 3], [1850, 4]) }]);
  assert.deepEqual(loose.decomposition, []);
  assert.equal(rootProcess(loose.processes, loose.decomposition), null);
  assert.ok(valuesReport(loose).next.some((line) => line.startsWith('2 processes have nothing above them, among them A, B. Open the whole they are parts of')));
  const whole = values(loose, [{ processId: 'w', process: { label: 'The valley', unit: 'tons' }, points: points([1800, 4], [1850, 6]) },
    { processId: 'a', process: { parent: 'w' } }, { processId: 'b', process: { parent: 'w' } }]);
  assert.equal(rootProcess(whole.processes, whole.decomposition).id, 'w');
  const more = values(whole, [{ processId: 'c', process: { label: 'C', unit: 'carts' }, points: points([1800, 9], [1850, 9]) }]);
  assert.deepEqual(edgeOf(more, 'c'), { id: 'd.c', parent: 'w', child: 'c', kind: 'membership_view' });
});

test('two processes with nothing above them are no single whole: nothing is filed, and the report asks for the whole', () => {
  const model = world();
  model.processes.push({ ...structuredClone(model.processes[0]), id: 'other', scale: { label: 'Another whole', semantic_role: 'Another whole: 0 to 10' } });
  assert.equal(rootProcess(model.processes, model.decomposition), null);
  const opened = values(model, [{ processId: 'harvest', process: { label: 'Harvest', unit: 'tons' }, points: points([1800, 5], [1850, 9]) }]);
  assert.deepEqual(opened.decomposition, []);
  const line = valuesReport(opened).next.find((text) => text.startsWith('3 processes have nothing above them, among them The whole, Another whole, Harvest.'));
  assert.ok(line);
  assert.ok(valuesReport(model).next.some((text) => text.startsWith('2 processes have nothing above them')));
});

test('an answer that they belong there settles what sits directly inside the whole, until more sit there', () => {
  const model = values(twoPeople(), [{ processId: 'harvest', process: { label: 'Harvest', unit: 'tons' }, points: points([1800, 5], [1850, 9]) }]);
  const shown = (m) => valuesReport(m).next.find((line) => line.includes('sit directly inside')) ?? null;
  assert.match(shown(model), /Where they belong directly inside The whole, record why with life_breadth_record \(candidate "tree:loose", not_modeled\), so it is not asked again until more sit there\.$/u);
  const answer = { requestId: 'loose', previousModelHash: HASH, holder: 'test', tag: 'inferred', candidate: 'tree:loose', answer: 'not_modeled',
    concept: { label: 'Two people and the harvest, directly in the whole' }, reason: 'They are people inside the history, and nothing between connects them yet.' };
  const settled = apply(model, breadthChange(model, answer).change);
  assert.equal(shown(settled), null);
  // One more leaves it settled; at five, two more than the three it was answered with, it is asked again.
  const open = (m, id) => values(m, [{ processId: id, process: { label: id, unit: 'tons' }, points: points([1800, 1], [1850, 2]) }]);
  const four = open(settled, 'rain');
  assert.equal(shown(four), null);
  const five = open(four, 'frost');
  assert.match(shown(five), /^5 processes sit directly inside The whole/u);
  assert.throws(() => breadthChange(model, { ...answer, answer: 'linked' }), /What sits directly inside the whole is answered modeled, naming the whole you opened between, or not_modeled/u);
});

test('what sits under the whole for now is not a part it adds up, and leaves the whole undivided', () => {
  const seed = world(); seed.processes[0].scale.aggregate = 'sum';
  const open = [{ processId: 'world', points: points([1800, 5], [1850, 5]) }, { processId: 'x', process: { label: 'X', unit: '0 to 10' }, points: points([1800, 9], [1850, 9]) }];
  const model = values(seed, open);
  assert.equal(edgeOf(model, 'x').kind, 'membership_view');
  const report = valuesReport(model);
  assert.equal(report.contradictionCount, 0);
  assert.equal(report.notCompared, undefined);
  assert.ok(report.undivided.some((item) => item.process === 'world'), 'the whole still has no parts of its own');
  // Filed as a part, it is added up.
  const part = values(model, [{ processId: 'x', process: { parent: 'world' } }]);
  assert.ok(valuesReport(part).contradictionCount > 0);
});

test('the report names what sits directly inside the whole, and keeps the line in a short reply', () => {
  const model = values(twoPeople(), [{ processId: 'harvest', process: { label: 'Harvest', unit: 'tons' }, points: points([1800, 5], [1850, 9]) }]);
  const report = valuesReport(model);
  const at = report.next.findIndex((line) => line.startsWith('3 processes sit directly inside The whole with nothing between, among them Ada Lovelace: life, Charles Babbage: life, Harvest. Ask what each is part of.'));
  assert.ok(at >= 0, report.next.join('\n'));
  assert.ok(report.down.includes(at), 'the short form of a reply keeps the line');
  const summary = coverageSummary(model);
  assert.ok(summary.down.some((index) => summary.next[index].startsWith('3 processes sit directly inside The whole')));
  // Like the deepen line, it is shown when the list changes and on every third revision, not with every write.
  assert.equal(model.revision.number % 3, 2);
  const quiet = valuesReport(model, { previousTop: null, previousBreadth: null, previousLoose: reportTops(model).loose });
  assert.equal(quiet.next.some((line) => line.includes('sit directly inside')), false);
  const changed = valuesReport(model, { previousTop: null, previousBreadth: null, previousLoose: '' });
  assert.ok(changed.next.some((line) => line.includes('sit directly inside')));
});

test('a life is not asked for a carve, held to no schedule, and not a process of the person\'s own', () => {
  const model = twoPeople();
  assert.deepEqual(carveReport(model).uncarved, []);
  const report = valuesReport(model);
  assert.equal(report.stillEmpty.includes(`${ADA}.life`), false);
  assert.equal((report.passedOver ?? []).some((item) => item.process.endsWith('.life')), false);
  assert.equal((report.unexplained ?? []).some((item) => item.process.endsWith('.life')), false);
  const byId = new Map(model.processes.map((process) => [process.id, process]));
  const tracks = model.value_series.map((series) => ({ kind: 'values', id: series.process_id, subject: byId.get(series.process_id)?.scale?.subject_referent_id ?? null,
    times: [...new Set(series.points.map((point) => point.time))] }));
  const check = peopleCheck(model, indexModel(model), tracks);
  assert.equal(check.incomplete.find((person) => person.id === BABBAGE).ownProcesses, 0);
});

test('through the real server: the store takes the edges, and a short reply says what sits under the whole', async (t) => {
  const client = new Client({ name: 'process-root-test', version: '1' });
  const env = { ...process.env, MEANING_MODEL_ADDONS: '' };
  for (const key of ['LIFE_SIM_STATE_FILE', 'MEANING_MODEL_SURFACE', 'MEANING_MODEL_INSTRUCTIONS', 'MEANING_MODEL_SIMPLE', 'MEANING_MODEL_REPLIES', 'MEANING_MODEL_LEAN_RESULTS']) delete env[key];
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [join(here, '..', 'src', 'server.ts')], env, stderr: 'ignore' }));
  t.after(() => client.close());
  const ok = async (name, args) => {
    const result = await client.callTool({ name, arguments: args });
    assert.ok(!result.isError, `${name} failed: ${JSON.stringify(result.content).slice(0, 600)}`);
    return result.structuredContent;
  };
  // The seed comes from the register tool itself: with no model given, nothing is registered and the seed is returned.
  const handed = await ok('life_model_register', { requestId: 'first' });
  assert.equal(handed.registered, false);
  assert.deepEqual(handed.firstWrite, firstWrite());
  const seed = handed.firstWrite.arguments;
  seed.model.meaning_model.events[0].interval = { start: 1780, end: 1900 };
  seed.model.processes[0].id = 'history';
  const registered = await ok('life_model_register', seed);
  const recorded = await ok('life_people_record', { requestId: 'people', previousModelHash: registered.modelHash, holder: 'test', people: [
    { name: 'Ada Lovelace', born: 1815, until: 1852 }, { name: 'Charles Babbage', born: 1791, until: 1871 }] });
  const opened = await ok('life_values_record', { requestId: 'v1', previousModelHash: recorded.modelHash, holder: 'test', reason: 'What the land gives.',
    values: [{ processId: 'harvest', process: { label: 'Harvest', unit: 'tons' }, points: points([1800, 5], [1850, 9]) },
      { processId: 'farming', process: { label: 'Farming', unit: 'farms' }, points: points([1800, 300], [1850, 240]) }] });
  assert.equal(typeof opened.shortForm, 'string');
  assert.ok(opened.values.next.some((line) => line.startsWith('4 processes sit directly inside The whole with nothing between')), opened.values.next.join('\n'));
  // A parent named later, and a whole found above the whole, are both taken by the store.
  const filed = await ok('life_values_record', { requestId: 'v2', previousModelHash: opened.modelHash, holder: 'test', reason: 'The harvest is part of farming.',
    values: [{ processId: 'harvest', process: { parent: 'farming' } }] });
  const above = await ok('life_values_record', { requestId: 'v3', previousModelHash: filed.modelHash, holder: 'test', reason: 'Farming holds the rest.',
    values: [{ processId: 'history', process: { parent: 'farming' } }] });
  // A definition too long for one reply is written to a file the reply names.
  const inspected = await ok('life_model_inspect', { modelHash: above.modelHash, includeDefinition: true });
  const model = inspected.model ?? JSON.parse(await readFile(inspected.definitionFile.path, 'utf8'));
  assert.deepEqual(edgeOf(model, 'harvest'), { id: 'd.harvest', parent: 'farming', child: 'harvest', kind: 'functional_refinement' });
  assert.deepEqual(edgeOf(model, 'history'), { id: 'd.history', parent: 'farming', child: 'history', kind: 'functional_refinement' });
  assert.equal(edgeOf(model, 'farming'), null);
  assert.equal(edgeOf(model, `${ADA}.trust`).parent, `${ADA}.life`);
  assert.equal(edgeOf(model, `${ADA}.life`).parent, 'history');
});
