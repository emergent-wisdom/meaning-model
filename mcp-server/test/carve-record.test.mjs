// The conceptual decomposition as one recorded step: the change it makes, the notes it records on the real engine, and
// the values report's line about divisions that rest on no recorded carve.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { LifeSimulationService } from '../src/service.mjs';
import { applyModelChange } from '../src/model-change.mjs';
import { carveChange, carveRecordSchema, clipBytes, openTemplates, outcomeOf, recordCarve } from '../src/carve-record.mjs';
import { carveReport, carvesOf } from '../src/carve-index.mjs';
import { seriesChange } from '../src/series-record.mjs';
import { valuesChange, valuesReport } from '../src/values-record.mjs';
import { toolResult } from '../src/tool-result.mjs';

// The text an MCP client is given for a result: indented JSON, as the server sends it.
const deliveredText = (result) => toolResult(result).content[0].text.length;

const HASH = 'a'.repeat(64);
const pass = (reason = 'It holds.') => ({ verdict: 'pass', reason });
const fail = (reason = 'It does not hold.') => ({ verdict: 'fail', reason });
const unsure = (reason = 'Not yet known.') => ({ verdict: 'uncertain', reason });
const candidate = (key, label, tests = {}, extra = {}) => ({ key, label, meaning: `What ${label.toLowerCase()} covers.`,
  necessity: pass(), independence: pass(), universality: pass(), ...tests, ...extra });

// A bakery's survival, carved: three parts, a kind under one of them and a frontier alternative.
const carveInput = (overrides = {}) => carveRecordSchema.parse({
  requestId: 'carve-1', previousModelHash: HASH, holder: 'modeler', tag: 'exploring',
  concept: { id: 'concept.bakery-survival', label: 'A bakery\'s survival', process: 'bakery.standing' },
  frame: { concept: 'A small bakery staying open', purpose: 'To follow what keeps the bakery open through a hard year.', range: 'Every week of the bakery\'s life, from opening to the present.' },
  ascent: [
    { label: 'A small firm\'s survival', differentia: 'it bakes and sells fresh food each day, so it lives on daily cash', siblings: ['a workshop\'s survival', 'a shop\'s survival'] },
    { label: 'An organisation\'s survival', differentia: 'it sells to customers for money' },
  ],
  candidates: [
    candidate('cash', 'Cash on hand'),
    candidate('debt', 'Debt', {}, { processId: 'bakery.debt_nok' }),
    candidate('customers', 'Customers', {}, { measure: { unit: 'customers a week', meaning: 'Distinct paying customers in a week.' } }),
    candidate('bank-loan', 'A bank loan', { universality: fail('Not every bakery borrows from a bank.') }, { kindOf: 'debt' }),
    candidate('reputation', 'Reputation', { independence: unsure('It may only follow the customers.') }),
  ],
  completeness: { verdict: 'pass', reason: 'Every way the bakery could close runs through one of the parts.', checkedAgainst: 'a small-business failure checklist' },
  routing: [{ case: 'The oven breaks', homes: ['cash'] }, { case: 'A rival opens next door', homes: ['customers', 'reputation'] }],
  synthesis: 'Customers bring cash, cash pays the debt, and the bakery stays open while cash covers what falls due.',
  sema: ['ConceptualDecomposition#f1f4'],
  reason: 'Carve what keeps the bakery open.',
  // Cases are routed to these candidates; a test that changes the candidates routes its own cases.
  ...(overrides.candidates ? { routing: [] } : {}),
  ...overrides,
});
const baseModel = () => ({
  schema: 'life-sim-rust-model/v1', id: 'm', time_unit: 'week', revision: { number: 0, previous_model_hash: null, reason: 'r', provenance: ['p'] },
  processes: [{ id: 'bakery.debt_nok', value_type: { kind: 'scalar', bounds: { minimum: 0, maximum: 1e7 } }, initial_value: { kind: 'scalar', value: 400000 }, provenance: ['sketch'], support: ['s'],
    unit: 'NOK', scale: { semantic_role: 'Debt: NOK owed', label: 'Debt' } }],
  decomposition: [], dependencies: [], laws: [], initial_claims: [],
  meaning_model: { schema: 'life-sim-rust-meaning-model/v1', concepts: [{ id: 'concept.old', label: 'Old', differentia: [], boundary: null, state_schema: {}, direction_families: [], observation_methods: [], provenance: ['p'] }] },
});

test('a candidate is a part only when the three tests pass; a kind fails universality alone; the rest stay frontier', () => {
  assert.equal(outcomeOf(candidate('a', 'A')), 'part');
  assert.equal(outcomeOf(candidate('a', 'A', { universality: fail() })), 'kind');
  assert.equal(outcomeOf(candidate('a', 'A', { universality: unsure() })), 'frontier');
  assert.equal(outcomeOf(candidate('a', 'A', { necessity: fail(), universality: fail() })), 'frontier');
  assert.equal(outcomeOf(candidate('a', 'A', { independence: fail() }, { outcome: 'merged' })), 'merged');
  assert.throws(() => outcomeOf(candidate('a', 'A', { independence: unsure() }, { outcome: 'part' })), /kept as a part, but independence is uncertain/);
});

test('the change adds the concepts it lacks, the climb as kind-of relations, and the cut naming its processes', () => {
  const { change, plan } = carveChange(baseModel(), carveInput());
  const concepts = new Map(change.upsert.concepts.map((concept) => [concept.id, concept]));
  assert.deepEqual([...concepts.keys()].sort(), ['concept.small-firms-survival', 'concept.organisations-survival', 'concept.bakery-survival',
    'concept.bakery-survival.cash', 'concept.bakery-survival.customers', 'concept.bakery-survival.debt', 'concept.bakery-survival.debt.bank-loan'].sort());
  // Each concept's differentia is what sets it apart within the kind above it.
  assert.deepEqual(concepts.get('concept.bakery-survival').differentia, ['it bakes and sells fresh food each day, so it lives on daily cash']);
  assert.deepEqual(concepts.get('concept.small-firms-survival').differentia, ['it sells to customers for money']);
  // Specialization runs from the general to the specific.
  const relations = change.upsert.abstract_relations.map((relation) => [relation.source_concept_id, relation.target_concept_id]);
  assert.deepEqual(relations, [['concept.small-firms-survival', 'concept.bakery-survival'], ['concept.organisations-survival', 'concept.small-firms-survival'],
    ['concept.bakery-survival.debt', 'concept.bakery-survival.debt.bank-loan']]);
  const [cut] = change.upsert.abstract_cuts;
  assert.equal(cut.id, 'carve.concept.bakery-survival');
  assert.deepEqual(cut.child_concept_ids, ['concept.bakery-survival.cash', 'concept.bakery-survival.debt', 'concept.bakery-survival.customers']);
  assert.ok(cut.provenance.includes('divides-process:bakery.standing'));
  assert.ok(cut.provenance.includes('part:concept.bakery-survival.debt=bakery.debt_nok'));
  assert.ok(cut.provenance.includes('tested reputation: necessity pass, independence uncertain, universality pass; frontier'));
  assert.ok(cut.provenance.includes('sema:ConceptualDecomposition#f1f4'));
  // The pairing of parts with processes is also a record, for the processes the model has.
  assert.deepEqual(change.upsert.realizations, [{ id: 'pairing.carve.concept.bakery-survival', concept_id: 'concept.bakery-survival',
    purpose: 'describe', abstract_cut_id: 'carve.concept.bakery-survival', process_roles: { 'concept.bakery-survival.debt': 'bakery.debt_nok' },
    degree: 1, provenance: [cut.provenance[0], 'divides-process:bakery.standing', 'part:concept.bakery-survival.cash=bakery.standing.cash',
      'part:concept.bakery-survival.debt=bakery.debt_nok', 'part:concept.bakery-survival.customers=bakery.standing.customers'], viewpoint: 'modeler' }]);
  assert.deepEqual(plan.frontier.map((item) => [item.key, item.open]), [['reputation', ['independence']]]);
  // The change applies, and the index reads the carve back from the cut alone.
  const successor = applyModelChange(baseModel(), HASH, change).successor;
  assert.deepEqual(carvesOf(successor).map((carve) => [carve.process, carve.parts.map((part) => part.processId)]),
    [['bakery.standing', ['bakery.standing.cash', 'bakery.debt_nok', 'bakery.standing.customers']]]);
});

test('the parts are not opened: each comes back as a template that says what it still needs', () => {
  const input = carveInput();
  const { plan } = carveChange(baseModel(), input);
  const templates = openTemplates(plan, input);
  assert.deepEqual(templates.map((item) => item.processId), ['bakery.standing', 'bakery.standing.cash', 'bakery.debt_nok', 'bakery.standing.customers']);
  assert.ok(templates[0].needs.some((need) => /number test/.test(need)), 'the whole needs a measure too');
  assert.equal(templates[1].process.parent, 'bakery.standing');
  assert.ok(!('unit' in templates[1].process), 'no unit is invented');
  assert.deepEqual(templates[2], { processId: 'bakery.debt_nok', process: { parent: 'bakery.standing' }, needs: [] }, 'an existing process is filed under the whole as it is');
  assert.equal(templates[3].process.unit, 'customers a week', 'a measure given in the carve is carried');
  // A template cannot be sent as it is: life_values_record refuses a new process without a value.
  assert.throws(() => valuesChange(baseModel(), { holder: 'modeler', reason: 'r', values: [templates[1]] }), /unit|value/);
  const cut = carveInput({ form: 'cut' });
  const [series] = openTemplates(carveChange(baseModel(), cut).plan, cut);
  assert.equal(series.tool, 'life_series_record');
  assert.deepEqual(series.series.answers.map((answer) => answer.key), ['cash', 'debt', 'customers']);
});

test('the series a carve gives back can be completed and sent, whatever keys its candidates had', () => {
  const input = carveInput({ form: 'cut', routing: undefined, candidates: ['Work', 'well-being', 'work', 'work_2', '1840s', 'remainder', `h-${'o'.repeat(62)}`].map((key) => candidate(key, `Part ${key}`)) });
  const model = baseModel(); model.meaning_model = { ...model.meaning_model, referents: [{ id: 'ada', label: 'Ada', kind: 'person', provenance: ['sketch: test'] }],
    events: [{ id: 'ada.life', boundary: 'Ada\'s life', interval: { start: 1815, end: 1852 }, participants: { subject: ['ada'] }, process_ids: [], provenance: ['sketch: test'] }] };
  const [{ series }] = openTemplates(carveChange(model, input).plan, input);
  const keys = series.answers.map((answer) => answer.key);
  assert.deepEqual(keys, ['work_3', 'well_being', 'work', 'work_2', 'part_1840s', 'remainder_2', `h_${'o'.repeat(62)}`], 'a key a series takes stays as it is');
  assert.deepEqual(series.answers.map((answer) => answer.meaning), input.candidates.map((item) => item.meaning));
  const readings = [{ start: 1840, end: 1841, weights: Object.fromEntries(keys.map((key, i) => [key, i ? 0.1 : 0.4])), tag: 'sketch', why: 'a working year' }];
  assert.doesNotThrow(() => seriesChange(model, { subject: 'ada', parentEventId: 'ada.life', reason: 'r', series: { ...series, id: 'wants', question: 'How do her waking hours divide?', unit: 'waking hours' }, readings }));
});

test('a part that sits somewhere only for now is filed under the whole; a part of another process is moved by a revision', () => {
  const input = carveInput();
  const whole = { id: 'town', value_type: { kind: 'scalar', bounds: { minimum: 0, maximum: 10 } }, initial_value: { kind: 'scalar', value: 5 }, provenance: ['sketch'], support: ['s'],
    unit: '0 to 10', scale: { semantic_role: 'The town: how it fares', label: 'The town' } };
  const filed = (kind) => ({ ...baseModel(), processes: [...baseModel().processes, whole], decomposition: [{ id: 'd.bakery.debt_nok', parent: 'town', child: 'bakery.debt_nok', kind }] });
  // Filed by a membership view, as a process opened with no parent named is: life_values_record takes it from there.
  const forNow = carveChange(filed('membership_view'), input).plan;
  assert.deepEqual(forNow.parts.map((part) => [part.key, part.process]), [['cash', 'to open'], ['debt', 'to file'], ['customers', 'to open']]);
  assert.deepEqual(openTemplates(forNow, input)[2], { processId: 'bakery.debt_nok', process: { parent: 'bakery.standing' }, needs: [] });
  // The same when the place it sits in for now is the whole being carved: it is not yet a part of it.
  const under = { ...baseModel(), processes: [...baseModel().processes, { ...whole, id: 'bakery.standing' }], decomposition: [{ id: 'd.bakery.debt_nok', parent: 'bakery.standing', child: 'bakery.debt_nok', kind: 'membership_view' }] };
  const inWhole = carveChange(under, input).plan;
  assert.deepEqual(inWhole.parts.map((item) => [item.key, item.process]), [['cash', 'to open'], ['debt', 'to file'], ['customers', 'to open']]);
  const filing = openTemplates(inWhole, input).find((item) => item.processId === 'bakery.debt_nok');
  assert.deepEqual(filing, { processId: 'bakery.debt_nok', process: { parent: 'bakery.standing' }, needs: [] });
  const { decomposition } = valuesChange(under, { holder: 'modeler', reason: 'File the part.', values: [{ processId: filing.processId, process: filing.process }] }).upsert;
  assert.deepEqual(decomposition.map((edge) => [edge.parent, edge.child, edge.kind]), [['bakery.standing', 'bakery.debt_nok', 'functional_refinement']], 'sending the template makes it a part');
  // Filed as a part of another process, it is moved only by a revision, as before.
  const part = carveChange(filed('functional_refinement'), input).plan;
  assert.equal(part.parts[1].process, 'to move');
  assert.match(openTemplates(part, input)[2].needs[0], /it is part of town now: move its decomposition edge to bakery\.standing with life_model_revise/u);
});

test('existing concepts are never edited, fewer than two parts records no cut, and a carve can withdraw the one it replaces', () => {
  const model = baseModel();
  const { change } = carveChange(model, carveInput({ concept: { id: 'concept.old', label: 'New label', process: 'bakery.standing' } }));
  assert.ok(!change.upsert.concepts.some((concept) => concept.id === 'concept.old'), 'the existing concept is left as it is');
  const one = carveChange(model, carveInput({ candidates: [candidate('cash', 'Cash'), candidate('luck', 'Luck', { necessity: fail() })] }));
  assert.equal(one.plan.cutRecorded, false);
  assert.ok(!one.change.upsert.abstract_cuts, 'no cut with a single part');
  assert.ok(one.change.upsert.concepts.some((concept) => concept.id === 'concept.bakery-survival.cash'), 'the concepts are still recorded');
  const first = applyModelChange(model, HASH, carveChange(model, carveInput()).change).successor;
  const replaced = carveChange(first, carveInput({ cutId: 'carve.bakery.v2', supersedes: 'carve.concept.bakery-survival' })).change;
  const old = replaced.upsert.abstract_cuts.find((cut) => cut.id === 'carve.concept.bakery-survival');
  assert.deepEqual(old.withdrawn.superseded_by, ['carve.bakery.v2']);
  // The pairing of the carve it replaces goes with it, and the new carve writes its own.
  assert.deepEqual(replaced.remove, { realizations: ['pairing.carve.concept.bakery-survival'] });
  assert.deepEqual(replaced.upsert.realizations.map((item) => [item.id, item.abstract_cut_id]), [['pairing.carve.bakery.v2', 'carve.bakery.v2']]);
  assert.deepEqual(applyModelChange(first, HASH, replaced).successor.meaning_model.realizations.map((item) => item.id), ['pairing.carve.bakery.v2']);
  // A part opened later completes the pairing; values for a process no carve names leave it alone.
  const opens = (processId) => valuesChange(first, { holder: 'm', reason: 'r', values: [
    { processId, process: { label: 'Cash on hand', unit: 'NOK' }, points: [{ time: 0, value: 1, tag: 'sketch' }] }] });
  assert.deepEqual(opens('bakery.standing.cash').upsert.realizations.map((item) => [item.id, item.process_roles]), [['pairing.carve.concept.bakery-survival',
    { 'concept.bakery-survival.cash': 'bakery.standing.cash', 'concept.bakery-survival.debt': 'bakery.debt_nok' }]]);
  assert.equal(opens('bakery.till').upsert.realizations, undefined);
  // A carve made before any of its processes existed has no pairing yet; the first part opened writes it, in the carve's name.
  const bare = { ...baseModel(), processes: [] };
  const early = applyModelChange(bare, HASH, carveChange(bare, carveInput()).change).successor;
  assert.equal(early.meaning_model.realizations, undefined);
  const [written] = valuesChange(early, { holder: 'm', reason: 'r', values: [
    { processId: 'bakery.standing', process: { label: 'Standing', unit: 'index' }, points: [{ time: 0, value: 1, tag: 'sketch' }] }] }).upsert.realizations;
  assert.deepEqual([written.id, written.process_roles, written.viewpoint, written.provenance[0], written.provenance[1]],
    ['pairing.carve.concept.bakery-survival', { whole: 'bakery.standing' }, 'modeler', 'exploring: life_carve_record by modeler', 'divides-process:bakery.standing']);
  assert.throws(() => carveChange(first, carveInput({ supersedes: 'carve.concept.bakery-survival' })), /same id already revises it/);
  assert.equal(carveChange(first, carveInput({ cutId: 'carve.bakery.v2' })).plan.besides[0], 'carve.concept.bakery-survival', 'another current carve is named, not withdrawn');
  assert.throws(() => carveInput({ routing: [{ case: 'x', homes: ['nowhere'] }] }), /not a candidate key/);
});

test('long texts are clipped at a character boundary to the 1,024-byte fields; the reasons stay whole in the notes', () => {
  assert.equal(clipBytes('short'), 'short');
  const long = 'å'.repeat(800);
  const clipped = clipBytes(long);
  assert.ok(Buffer.byteLength(clipped, 'utf8') <= 1_000);
  assert.ok(clipped.endsWith('…') && !clipped.includes('�'));
  const { change } = carveChange(baseModel(), carveInput({ frame: { concept: 'A bakery', purpose: 'p'.repeat(1_900), range: 'r'.repeat(1_900) } }));
  const [cut] = change.upsert.abstract_cuts;
  assert.ok(Buffer.byteLength(cut.lens, 'utf8') <= 1_024);
  for (const line of cut.provenance) assert.ok(Buffer.byteLength(line, 'utf8') <= 1_024, line.slice(0, 40));
});

test('the values report names divisions without a recorded carve, parts not yet opened and parts never tested', () => {
  let model = baseModel();
  model = applyModelChange(model, HASH, valuesChange(model, { holder: 'm', reason: 'r', values: [
    { processId: 'world', process: { label: 'The world', unit: 'index' }, points: [{ time: 0, value: 1, tag: 'sketch' }] },
    { processId: 'world.a', process: { label: 'A', unit: 'index', parent: 'world' }, points: [{ time: 0, value: 1, tag: 'sketch' }] },
    { processId: 'world.b', process: { label: 'B', unit: 'index', parent: 'world' }, points: [{ time: 0, value: 1, tag: 'sketch' }] },
    // A person's nine slow processes are the method's fixed top of a life, not a carve.
    ...['body', 'kin', 'work', 'place', 'means'].map((key) => ({ processId: `ada.${key}`, process: { label: key, unit: 'index', parent: 'world.a' }, points: [{ time: 0, value: 1, tag: 'sketch' }] })),
  ] })).successor;
  let report = carveReport(model);
  assert.deepEqual(report.uncarved.map((item) => item.process), ['world']);
  // A world whose parts happen to share names with slow processes is still asked for its carve.
  const economy = applyModelChange(model, HASH, valuesChange(model, { holder: 'm', reason: 'r', values: [
    { processId: 'h', process: { label: 'Humanity', unit: 'index' }, points: [{ time: 0, value: 1, tag: 'sketch' }] },
    ...['means', 'meaning', 'standing', 'work', 'place', 'war', 'trade', 'law', 'art', 'faith', 'farms', 'towns'].map((key) => ({ processId: `h.${key}`, process: { label: key, unit: 'index', parent: 'h' }, points: [{ time: 0, value: 1, tag: 'sketch' }] })),
  ] })).successor;
  assert.ok(carveReport(economy).uncarved.some((item) => item.process === 'h' && item.parts === 12));
  assert.match(valuesReport(model).next.join('\n'), /1 process\(es\) are divided without a recorded carve, beginning with The world \(2 parts\): record why these are the parts with life_carve_record/);
  assert.equal(valuesReport(model).uncarvedCount, 1);
  // Carved: the division is accounted for, the part still to open is named, and a part filed later without a test too.
  const input = carveInput({ concept: { id: 'concept.world', label: 'The world', process: 'world' },
    candidates: [candidate('a', 'A', {}, { processId: 'world.a' }), candidate('b', 'B', {}, { processId: 'world.b' }), candidate('c', 'C')] });
  model = applyModelChange(model, HASH, carveChange(model, input).change).successor;
  report = carveReport(model);
  assert.deepEqual(report.uncarved, []);
  assert.deepEqual(report.unopened.map((item) => item.processId), ['world.c']);
  model = applyModelChange(model, HASH, valuesChange(model, { holder: 'm', reason: 'r', values: [
    { processId: 'world.c', process: { label: 'C', unit: 'index', parent: 'world' }, points: [{ time: 0, value: 1, tag: 'sketch' }] },
    { processId: 'world.d', process: { label: 'D', unit: 'index', parent: 'world' }, points: [{ time: 0, value: 1, tag: 'sketch' }] },
  ] })).successor;
  report = carveReport(model);
  assert.deepEqual(report.unopened, []);
  assert.deepEqual(report.outside.map((item) => item.child), ['world.d']);
  assert.match(valuesReport(model).next.join('\n'), /1 part\(s\) sit under a carved process without being tested in its carve, such as D under The world/);
  assert.ok(!valuesReport(model).next.some((line) => /divided without a recorded carve/.test(line)));
});

async function setup(t, options) {
  const markdown = await readFile(new URL('../../docs/examples/MINIMAL-MODEL-AND-GRAPH.md', import.meta.url), 'utf8');
  const [, registerRequest, graphRequest] = [...markdown.matchAll(/```json\n([\s\S]*?)```/g)].map((match) => JSON.parse(match[1]));
  const service = new LifeSimulationService(options);
  t.after(() => service.close());
  await service.initialize();
  const registered = await service.registerModel({ requestId: 'model', model: registerRequest.model });
  const graph = structuredClone(graphRequest.narrativeGraph);
  graph.source.model_hash = registered.modelHash;
  graph.nodes = graph.nodes.map((node) => ({ ...node, access_scopes: ['author'] }));
  graph.edges = graph.edges.map((edge) => ({ ...edge, access_scopes: ['author'] }));
  const stored = await service.registerNarrativeGraph({ requestId: 'graph', narrativeGraph: graph });
  return { service, modelHash: registered.modelHash, graphHash: stored.graphHash };
}

test('on the engine: one call revises the model, rebinds the graph and records the frame, the tests and the synthesis', async (t) => {
  const { service, modelHash, graphHash } = await setup(t);
  const long = 'Because '.repeat(240).trim();
  const input = { ...carveInput(), previousModelHash: modelHash, graph: { graphHash, accessScopes: ['author'] },
    frame: { concept: 'A small bakery staying open', purpose: `To follow what keeps the bakery open. ${'p'.repeat(1_900)}`, range: 'Every week of its life.' } };
  input.candidates[0] = { ...input.candidates[0], necessity: pass(long.slice(0, 2_000)) };
  const result = await recordCarve(service, input);
  assert.ok(!result.partial, JSON.stringify(result.failure));
  assert.equal(result.schema, 'meaning-model-carve-record/v1');
  assert.equal(result.graphHash, result.graph.graphHash);
  assert.equal(result.revisionCheck.arguments.graphHash, result.graphHash);
  assert.equal(result.revisionCheck.arguments.toModelHash, result.modelHash);
  assert.equal(result.revisionCheck.arguments.fromModelHash, modelHash);
  assert.notEqual(result.modelHash, modelHash);
  assert.equal(result.carve.recorded, true);
  assert.deepEqual(result.carve.parts.map((part) => [part.key, part.process]), [['cash', 'to open'], ['debt', 'to file'], ['customers', 'to open']]);
  const { model } = await service.inspectModel({ modelHash: result.modelHash, includeDefinition: true });
  const cut = model.meaning_model.abstract_cuts.find((item) => item.id === 'carve.concept.bakery-survival');
  assert.equal(cut.child_concept_ids.length, 3);
  assert.deepEqual(model.meaning_model.realizations.map((item) => [item.id, item.process_roles]),
    [['pairing.carve.concept.bakery-survival', { 'concept.bakery-survival.debt': 'bakery.debt_nok' }]], 'the engine accepts a process role');
  assert.deepEqual(model.processes.map((process) => process.id), ['bakery.debt_nok'], 'no process is opened or edited');
  // The notes: held by the modeler, about the concept, the cut and the climb, with every reason whole.
  const attempt = (requestId) => createHash('sha256').update(requestId).digest('hex').slice(0, 10);
  const prefix = `note.carve.concept.bakery-survival.r${model.revision.number}.${attempt('carve-1')}`;
  assert.deepEqual(result.graph.noteIds, [`${prefix}.frame`, `${prefix}.tests`, `${prefix}.routing`, `${prefix}.synthesis`]);
  const view = await service.queryNarrativeGraph({ graphHash: result.graph.graphHash, mode: 'full', includeContent: true, accessScopes: ['author'] });
  assert.equal(view.graph.source.model_hash, result.modelHash, 'the graph is rebound to the revision');
  const anchors = (nodeId) => view.edges.filter((edge) => edge.source?.node_id === nodeId && edge.target?.kind === 'anchor').map((edge) => `${edge.target.anchor_kind}:${edge.target.anchor_id}`);
  assert.ok(anchors(`${prefix}.frame`).includes('abstract_relation:spec.concept.small-firms-survival.concept.bakery-survival'));
  assert.ok(anchors(`${prefix}.tests`).includes('abstract_cut:carve.concept.bakery-survival'));
  const testsNote = JSON.parse(view.nodes.find((node) => node.id === `${prefix}.tests`).text);
  assert.ok(testsNote.text.includes(long.slice(0, 2_000)), 'the whole reason is in the note');
  assert.deepEqual(testsNote.data.candidates.find((item) => item.key === 'reputation'), { key: 'reputation', label: 'Reputation', outcome: 'frontier', necessity: 'pass', independence: 'uncertain', universality: 'pass' });
  assert.match(testsNote.text, /Reputation \(reputation\): frontier\.\n/);
  assert.match(testsNote.text, /A bank loan \(bank-loan\): a kind of debt\./);
  const frameNote = JSON.parse(view.nodes.find((node) => node.id === `${prefix}.frame`).text);
  assert.match(frameNote.text, /Every week of its life\.\n\nThe climb before the carve/);
  assert.match(frameNote.text, /daily cash\. Other kinds within it: a workshop's survival/);
  const synthesis = JSON.parse(view.nodes.find((node) => node.id === `${prefix}.synthesis`).text);
  assert.match(synthesis.text, /Routing sample: 2 case\(s\); 0 with no home among the parts; 0 with two or more parts as homes\./);

  // Carving again under the same id revises the carve, and its notes supersede the earlier ones.
  const again = await recordCarve(service, { ...carveInput({ requestId: 'carve-2' }), previousModelHash: result.modelHash, graph: { graphHash: result.graph.graphHash, accessScopes: ['author'] },
    candidates: [...carveInput().candidates.slice(0, 4), candidate('reputation', 'Reputation', { independence: pass('Word of mouth outlasts a bad month of customers.') })] });
  assert.ok(!again.partial, JSON.stringify(again.failure));
  assert.equal(again.carve.revised, true);
  assert.deepEqual(again.carve.parts.map((part) => part.key), ['cash', 'debt', 'customers', 'reputation']);
  const later = await service.queryNarrativeGraph({ graphHash: again.graph.graphHash, mode: 'full', includeContent: true, accessScopes: ['author'] });
  const supersedes = later.edges.filter((edge) => edge.relation === 'supersedes').map((edge) => [edge.source.node_id, edge.target.node_id]);
  assert.ok(supersedes.some(([from, to]) => from.endsWith('.synthesis') && to === `${prefix}.synthesis`), JSON.stringify(supersedes));
  assert.ok(supersedes.some(([from, to]) => from.endsWith('.tests') && to === `${prefix}.tests`));

  // Without a graph the model still carries one line per verdict, and the result says the reasons are missing.
  const bare = await recordCarve(service, { ...carveInput({ requestId: 'carve-3', cutId: 'carve.bakery.alt' }), previousModelHash: again.modelHash });
  assert.equal(bare.graph, null);
  assert.match(bare.next[0], /No graph was given/);
  assert.ok(bare.next.some((line) => /other current carves: carve\.concept\.bakery-survival/.test(line)));
});

test('a rebind that fails leaves the registered revision standing and says what to call next', async (t) => {
  const { service, modelHash, graphHash } = await setup(t);
  const result = await recordCarve(service, { ...carveInput(), previousModelHash: modelHash, graph: { graphHash, accessScopes: ['nobody'] } });
  assert.equal(result.partial, true);
  assert.equal(result.failure.stage, 'rebind');
  assert.equal(result.graphHash, undefined, 'a failed rebind must never supply a pair to continue on');
  assert.equal(result.revisionCheck, undefined);
  assert.notEqual(result.modelHash, modelHash);
  assert.match(result.next[0], /The model revision is registered/);
  await service.inspectModel({ modelHash: result.modelHash });
});

test('through the real server: the tool is offered with its schema and records a carve', async (t) => {
  const here = dirname(fileURLToPath(import.meta.url));
  const client = new Client({ name: 'carve-test', version: '0.1.0' });
  const env = { ...process.env, MEANING_MODEL_ADDONS: '' };
  delete env.LIFE_SIM_STATE_FILE;
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [join(here, '..', 'src', 'server.ts')], env }));
  t.after(() => client.close());
  const tool = (await client.listTools()).tools.find((item) => item.name === 'life_carve_record');
  assert.ok(tool.inputSchema.properties.candidates && tool.inputSchema.properties.frame, 'the schema reaches the client');
  const markdown = await readFile(new URL('../../docs/examples/MINIMAL-MODEL-AND-GRAPH.md', import.meta.url), 'utf8');
  const [, registerRequest] = [...markdown.matchAll(/```json\n([\s\S]*?)```/g)].map((match) => JSON.parse(match[1]));
  const registered = await client.callTool({ name: 'life_model_register', arguments: { requestId: 'model', model: registerRequest.model } });
  assert.ok(!registered.isError, JSON.stringify(registered).slice(0, 400));
  const { requestId: _requestId, previousModelHash: _hash, ...rest } = carveInput();
  const carved = await client.callTool({ name: 'life_carve_record', arguments: { ...rest, requestId: 'carve', previousModelHash: registered.structuredContent.modelHash } });
  assert.ok(!carved.isError, JSON.stringify(carved).slice(0, 600));
  assert.equal(carved.structuredContent.carve.recorded, true);
  assert.deepEqual(carved.structuredContent.open.map((item) => item.processId), ['bakery.standing', 'bakery.standing.cash', 'bakery.debt_nok', 'bakery.standing.customers']);
  const refused = await client.callTool({ name: 'life_carve_record', arguments: { ...rest, requestId: 'carve-bad', previousModelHash: registered.structuredContent.modelHash,
    routing: [], candidates: [{ ...rest.candidates[0], outcome: 'part', universality: { verdict: 'uncertain', reason: 'Not known.' } }, rest.candidates[1]] } });
  assert.ok(refused.isError);
  assert.match(JSON.stringify(refused.content), /kept as a part, but universality is uncertain/);
});

// ---- The deepen check and its answers (0.12.2) -----------------------------------------------------------------------------------
const fakeService = (model) => ({
  inspectModel: async () => ({ model: structuredClone(model) }),
  reviseModel: async () => ({ modelHash: 'b'.repeat(64) }),
});
const noParts = () => [
  candidate('rate', 'The interest rate', { universality: unsure('Some debt carries no interest.') }),
  candidate('lender', 'Who lends', { necessity: fail('The debt works the same whoever holds it.') }),
];

test('routing is read against the accepted parts: a case whose only home was set aside has none', () => {
  const input = carveInput({ routing: [{ case: 'The oven breaks', homes: ['cash'] }, { case: 'A bad review', homes: ['reputation'] }, { case: 'A loan is called in', homes: ['cash', 'debt'] }] });
  const { change, plan } = carveChange(baseModel(), input);
  assert.deepEqual(plan.noHome.map((item) => item.case), ['A bad review']);
  assert.deepEqual(plan.twoHomes.map((item) => item.case), ['A loan is called in']);
  const [cut] = change.upsert.abstract_cuts;
  assert.ok(cut.provenance.includes('routing: 3 case(s), 1 with no home among the parts, 1 with two or more'));
  // Without a graph the synthesis stays in the model, on the cut.
  assert.ok(cut.provenance.some((line) => line.startsWith('synthesis: Customers bring cash')));
});

test('the result warns where the verdicts and the routing sample disagree, and never refuses for it', async () => {
  const input = carveInput({ routing: [{ case: 'A bad review', homes: ['reputation'] }, { case: 'A loan is called in', homes: ['cash', 'debt'] }] });
  const result = await recordCarve(fakeService(baseModel()), input);
  assert.ok(result.next.some((line) => /^Completeness is recorded as pass, but 1 routed case\(s\) have no home among the parts, such as A bad review/.test(line)));
  assert.ok(result.next.some((line) => /belong to two parts whose independence passed, such as A loan is called in \(cash, debt\)/.test(line)));
  // A carve with no routing sample, and one where every candidate passed, are named.
  const bare = await recordCarve(fakeService(baseModel()), carveInput({ candidates: [candidate('cash', 'Cash on hand'), candidate('customers', 'Customers')] }));
  assert.ok(bare.next.some((line) => /^No routing sample was recorded/.test(line)));
  assert.ok(bare.next.some((line) => /^Every candidate became a part/.test(line)));
});

test('a carve without a climb says so on its cut', () => {
  const { change } = carveChange(baseModel(), carveInput({ ascent: [] }));
  assert.ok(change.upsert.abstract_cuts[0].provenance.includes('no-climb: carved before it was located among broader kinds'));
});

test('a climb step named only by a label the model already holds under another id is pointed out, not merged', () => {
  const model = baseModel();
  model.meaning_model.concepts.push({ ...model.meaning_model.concepts[0], id: 'concept.dim.firms', label: 'A small firm\'s survival' });
  const { plan } = carveChange(model, carveInput());
  assert.deepEqual(plan.sameLabel, [{ step: 'A small firm\'s survival', added: 'concept.small-firms-survival', existing: 'concept.dim.firms' }]);
});

test('carving a part of an earlier carve shows the frame it must serve', () => {
  const first = applyModelChange(baseModel(), HASH, carveChange(baseModel(), carveInput()).change).successor;
  const { plan } = carveChange(first, carveInput({ concept: { id: 'concept.bakery-survival.cash', process: 'bakery.cash' }, cutId: undefined }));
  assert.equal(plan.parentCarve.id, 'carve.concept.bakery-survival');
  assert.match(plan.parentCarve.lens, /To follow what keeps the bakery open/);
});

test('keepWhole records that a process stays whole, as a relation to its next broader kind, and edits nothing', () => {
  const input = carveInput({ concept: { id: 'concept.bakery-debt', label: 'The bakery\'s debt', process: 'bakery.debt_nok' }, candidates: noParts(),
    completeness: { verdict: 'uncertain', reason: 'No two parts hold.' }, keepWhole: { reason: 'One loan, one lender: nothing in it moves apart. Reopen if a second loan is taken.' } });
  const { change, plan } = carveChange(baseModel(), input);
  const relation = change.upsert.abstract_relations.find((item) => item.id === 'kept-whole.bakery.debt_nok');
  assert.deepEqual([relation.source_concept_id, relation.target_concept_id, relation.kind, relation.label], ['concept.bakery-debt', 'concept.small-firms-survival', 'other', 'kept whole']);
  assert.ok(relation.provenance.includes('kept-whole-process:bakery.debt_nok'));
  assert.ok(relation.provenance.includes('kept-whole-signals:events=0;unexplained=0'));
  assert.ok(!change.upsert.processes && !change.upsert.abstract_cuts);
  assert.equal(plan.kept.process, 'bakery.debt_nok');
  // The engine accepts it.
  applyModelChange(baseModel(), HASH, change);
});

test('keepWhole is refused when it contradicts the verdicts or cannot say what it stays whole as', () => {
  const kept = { keepWhole: { reason: 'Nothing to carve.' } };
  assert.throws(() => carveChange(baseModel(), carveInput({ ...kept, candidates: [candidate('cash', 'Cash on hand'), candidate('customers', 'Customers')], concept: { id: 'concept.bakery-debt', process: 'bakery.debt_nok' } })), /keepWhole contradicts the verdicts: cash, customers pass/);
  assert.throws(() => carveChange(baseModel(), carveInput({ ...kept, candidates: noParts(), concept: { id: 'concept.bakery-debt', process: 'bakery.none' } })), /name it in concept.process, a process the model has/);
  assert.throws(() => carveChange(baseModel(), carveInput({ ...kept, candidates: noParts(), ascent: [], concept: { id: 'concept.bakery-debt', process: 'bakery.debt_nok' } })), /keepWhole needs the climb/);
});

test('the deepen check ranks by what moves a process, leaves out what was kept whole, and brings it back when the evidence grows', async () => {
  const { deepenCheck, deepenLine } = await import('../src/deepen.mjs');
  const valued = new Map([['a', new Map([[0, { time: 0, value: 1, tag: 'inferred' }], [1, { time: 1, value: 2, tag: 'inferred' }]])],
    ['b', new Map([[0, { time: 0, value: 1, tag: 'sketch' }], [1, { time: 1, value: 2, tag: 'sketch' }]])]]);
  const event = (id, rank, names) => ({ id, rank, names: new Set(names) });
  const inputs = (events) => ({ candidates: [{ process: 'a', label: 'A', depth: 2 }, { process: 'b', label: 'B', depth: 2 }], happenings: events, unexplained: [], valued });
  const model = { meaning_model: { abstract_relations: [] } };
  // A moved by three Events at the top of a scale outranks B, rough but moved by nothing.
  const three = [event('e1', 1, ['a']), event('e2', 1, ['a']), event('e3', 2, ['a'])];
  let check = deepenCheck(model, inputs(three));
  assert.deepEqual(check.ranked.map((item) => item.process), ['a', 'b']);
  assert.match(deepenLine(check), /^Deepen check: is A made of parts worth following\? 3 Event\(s\) move it, 2 of them at the top/);
  // Kept whole with those three Events, A leaves the check; with two more it comes back, marked.
  model.meaning_model.abstract_relations.push({ id: 'kept-whole.a', provenance: ['x', 'kept-whole-process:a', 'kept-whole-signals:events=3;unexplained=0'] });
  check = deepenCheck(model, inputs(three));
  assert.deepEqual([check.ranked.map((item) => item.process), check.keptWhole], [['b'], ['a']]);
  check = deepenCheck(model, inputs([...three, event('e4', 3, ['a']), event('e5', 3, ['a'])]));
  assert.equal(check.ranked.find((item) => item.process === 'a').keptWholeBefore, true);
});

test('on the engine: a decision to keep a process whole is stored and leaves it out of the deepen check', async (t) => {
  const { service, modelHash } = await setup(t);
  const { model } = await service.inspectModel({ modelHash, includeDefinition: true });
  const process = model.processes[0].id;
  const result = await recordCarve(service, carveRecordSchema.parse({ requestId: 'keep', previousModelHash: modelHash, holder: 'modeler', tag: 'exploring',
    concept: { id: 'concept.kept', label: 'Kept', process }, frame: { concept: 'One quantity', purpose: 'To see whether it has parts worth following.', range: 'Its whole span.' },
    ascent: [{ label: 'A broader kind' }], candidates: noParts(), completeness: { verdict: 'uncertain', reason: 'No two parts hold.' },
    synthesis: 'It works as one.', keepWhole: { reason: 'Nothing in it moves apart.' }, reason: 'Examine it for a carve.' }));
  assert.equal(result.revisedByChange, true);
  assert.match(result.next[1], /^Kept is kept whole: the deepen check leaves .* out until the Events that move it \(\d+ now\)/);
  const { model: after } = await service.inspectModel({ modelHash: result.modelHash, includeDefinition: true });
  const relation = after.meaning_model.abstract_relations.find((item) => item.id === `kept-whole.${process}`);
  assert.deepEqual([relation.kind, relation.label, relation.target_concept_id], ['other', 'kept whole', 'concept.broader-kind']);
  assert.ok(!(valuesReport(after).deepen ?? []).some((item) => item.process === process));
});

// ---- Scoped readings, retries and repeated attempts -----------------------------------------------------------------
test('a scoped values report never names a carve part the reader cannot see, and still names one that is missing', async () => {
  const { questionModel } = await import('../src/model-questions.mjs');
  const model = baseModel();
  model.processes[0].access_scopes = ['private'];
  const carved = applyModelChange(model, HASH, carveChange(model, carveInput()).change).successor;
  const outside = valuesReport(questionModel(carved, []));
  assert.ok(!JSON.stringify(outside).includes('bakery.debt_nok'), 'the hidden process is not named');
  assert.ok(outside.unopenedParts.some((item) => item.processId === 'bakery.standing.cash'), 'a part that is missing is still named');
  const inside = valuesReport(questionModel(carved, ['private']));
  assert.ok(!inside.unopenedParts.some((item) => item.processId === 'bakery.debt_nok'), 'in its scope the process exists, so it is not missing');
  assert.ok(inside.unopenedParts.some((item) => item.processId === 'bakery.standing.cash'));
});

test('on the engine: an exact retry of a carve that revised an earlier one records the same notes', async (t) => {
  const { service, modelHash, graphHash } = await setup(t);
  const first = await recordCarve(service, { ...carveInput(), previousModelHash: modelHash, graph: { graphHash, accessScopes: ['author'] } });
  assert.ok(!first.partial, JSON.stringify(first.failure));
  const second = { ...carveInput({ requestId: 'carve-2' }), previousModelHash: first.modelHash, graph: { graphHash: first.graph.graphHash, accessScopes: ['author'] },
    candidates: [...carveInput().candidates.slice(0, 4), candidate('reputation', 'Reputation', { independence: pass('Word of mouth outlasts a bad month.') })] };
  const once = await recordCarve(service, structuredClone(second));
  assert.ok(!once.partial, JSON.stringify(once.failure));
  const retry = await recordCarve(service, structuredClone(second));
  assert.ok(!retry.partial, JSON.stringify(retry.failure));
  assert.deepEqual([retry.modelHash, retry.graph.graphHash, retry.graph.noteIds], [once.modelHash, once.graph.graphHash, once.graph.noteIds]);
});

test('on the engine: a second attempt that changes nothing in the model records its own notes and supersedes the first', async (t) => {
  const { service, modelHash, graphHash } = await setup(t);
  const attemptInput = (requestId, synthesis, previous, graph) => ({ ...carveInput({ requestId, candidates: noParts(), concept: { id: 'concept.test', label: 'Test' },
    completeness: { verdict: 'uncertain', reason: 'No two parts hold.' }, synthesis }), previousModelHash: previous, graph: { graphHash: graph, accessScopes: ['author'] } });
  const first = await recordCarve(service, attemptInput('try-1', 'Not yet a carve.', modelHash, graphHash));
  assert.ok(!first.partial, JSON.stringify(first.failure));
  assert.equal(first.carve.recorded, false);
  const second = await recordCarve(service, attemptInput('try-2', 'Still not a carve, for a new reason.', first.modelHash, first.graph.graphHash));
  assert.ok(!second.partial, JSON.stringify(second.failure));
  assert.equal(second.revisedByChange, false, 'nothing new in the model');
  assert.notDeepEqual(second.graph.noteIds, first.graph.noteIds);
  const view = await service.queryNarrativeGraph({ graphHash: second.graph.graphHash, mode: 'full', includeContent: true, accessScopes: ['author'] });
  const supersedes = view.edges.filter((edge) => edge.relation === 'supersedes').map((edge) => [edge.source.node_id, edge.target.node_id]);
  for (const part of ['frame', 'tests', 'synthesis']) {
    assert.ok(supersedes.some(([from, to]) => from === second.graph.noteIds.find((id) => id.endsWith(`.${part}`)) && to === first.graph.noteIds.find((id) => id.endsWith(`.${part}`))), `${part}: ${JSON.stringify(supersedes)}`);
  }
});

test('on the engine: a carve sent again under its request id with a text corrected is told to take a new one, and with it is stored', async (t) => {
  const { service, modelHash, graphHash } = await setup(t);
  const carve = (requestId, synthesis) => recordCarve(service, { ...carveInput(), requestId, synthesis, previousModelHash: modelHash, graph: { graphHash, accessScopes: ['author'] } });
  const first = await carve('carve', 'Cash and debt decide it.');
  const again = await carve('carve', 'Customers decide it.');
  assert.equal(again.partial, true);
  assert.match(again.next[0], /new requestId/u);
  assert.doesNotMatch(again.next[0], /exactly the same input/u);
  assert.equal(again.retry, undefined, 'the notes to send by hand have the ids of the stored ones');
  const corrected = await carve('carve-2', 'Customers decide it.');
  assert.ok(!corrected.partial, JSON.stringify(corrected.failure));
  assert.equal(corrected.modelHash, first.modelHash, 'no second branch of the model');
});

test('on the engine: an attempt that records no carve leaves the notes of the carve that stands; the next carve supersedes both', async (t) => {
  const { service, modelHash, graphHash } = await setup(t);
  const superseded = async (result) => {
    assert.ok(!result.partial, JSON.stringify(result.failure));
    const view = await service.queryNarrativeGraph({ graphHash: result.graph.graphHash, mode: 'full', includeContent: true, accessScopes: ['author'] });
    return new Set(view.edges.filter((edge) => edge.relation === 'supersedes').map((edge) => edge.target.node_id));
  };
  const after = (result, input) => recordCarve(service, { ...input, previousModelHash: result.modelHash, graph: { graphHash: result.graph.graphHash, accessScopes: ['author'] } });
  const standing = await recordCarve(service, { ...carveInput(), previousModelHash: modelHash, graph: { graphHash, accessScopes: ['author'] } });
  const tried = await after(standing, carveInput({ requestId: 'try-1', candidates: noParts() }));
  assert.deepEqual([tried.carve.recorded, tried.next.some((line) => /stands unchanged/u.test(line))], [false, true]);
  assert.deepEqual([...await superseded(tried)], [], 'the carve stands, and so do its reasons');
  // The same when the attempt has an id of its own and names the carve it would have replaced: nothing was replaced.
  const elsewhere = await after(tried, { ...carveInput({ requestId: 'try-2', candidates: noParts() }), cutId: 'carve.elsewhere', supersedes: standing.carve.cutId });
  assert.deepEqual([...await superseded(elsewhere)].sort(), [...tried.graph.noteIds].sort(), 'only the attempt before it');
  const next = await after(elsewhere, carveInput({ requestId: 'carve-2' }));
  const gone = await superseded(next);
  assert.deepEqual([...standing.graph.noteIds, ...tried.graph.noteIds].filter((id) => !gone.has(id)), [], 'a carve recorded later replaces the carve and the attempt after it');
});

test('on the engine: a long climb is recorded across as many frame notes as it needs, each within a note\'s limit', async (t) => {
  const { service, modelHash, graphHash } = await setup(t);
  const sibling = (step, n) => `a sibling kind ${step}.${n} ${'with a long name '.repeat(16)}`.slice(0, 300);
  const ascent = Array.from({ length: 8 }, (_, step) => ({ label: `Broader kind ${step + 1}`, differentia: 'd'.repeat(1_000), siblings: Array.from({ length: 32 }, (_, n) => sibling(step, n)) }));
  const result = await recordCarve(service, { ...carveInput({ requestId: 'long-climb', ascent }), previousModelHash: modelHash, graph: { graphHash, accessScopes: ['author'] } });
  assert.ok(!result.partial, JSON.stringify(result.failure));
  const frames = result.graph.noteIds.filter((id) => /\.frame(-\d+)?$/u.test(id));
  assert.ok(frames.length > 1, 'more than one frame note');
  const view = await service.queryNarrativeGraph({ graphHash: result.graph.graphHash, mode: 'full', includeContent: true, accessScopes: ['author'] });
  const texts = frames.map((id) => JSON.parse(view.nodes.find((node) => node.id === id).text).text);
  assert.ok(texts.every((text) => text.length <= 64_000), texts.map((text) => text.length).join(', '));
  for (let step = 1; step <= 8; step += 1) assert.equal(texts.filter((text) => text.includes(`is a kind of Broader kind ${step}`)).length, 1, `step ${step} is in one note`);
});

test('a carve of many parts returns its result within the size it declares', async () => {
  const many = Array.from({ length: 32 }, (_, n) => candidate(`part-${n}`, `Part ${n}`, { necessity: pass('r'.repeat(1_200)), independence: pass('r'.repeat(1_200)), universality: pass('r'.repeat(1_200)) }));
  const result = await recordCarve(fakeService(baseModel()), carveInput({ candidates: many }));
  const size = JSON.stringify(result).length;
  assert.ok(size > 0 && size < 500_000, `${size}`);
});

test('on the engine: an exact retry made after later carves moved the graph on returns its first result', async (t) => {
  const { service, modelHash, graphHash } = await setup(t);
  const variant = (_requestId, reason) => [...carveInput().candidates.slice(0, 4), candidate('reputation', 'Reputation', { independence: pass(reason) })];
  const c1 = await recordCarve(service, { ...carveInput(), previousModelHash: modelHash, graph: { graphHash, accessScopes: ['author'] } });
  const c2input = { ...carveInput({ requestId: 'carve-2' }), previousModelHash: c1.modelHash, graph: { graphHash: c1.graph.graphHash, accessScopes: ['author'] }, candidates: variant('carve-2', 'Word of mouth outlasts a bad month.') };
  const c2 = await recordCarve(service, structuredClone(c2input));
  const c3 = await recordCarve(service, { ...carveInput({ requestId: 'carve-3', candidates: [...carveInput().candidates.slice(0, 4)] }), previousModelHash: c2.modelHash,
    graph: { graphHash: c2.graph.graphHash, accessScopes: ['author'] } });
  for (const result of [c1, c2, c3]) assert.ok(!result.partial, JSON.stringify(result.failure));
  const before = (await service.listNarrativeRevisions({})).revisions.length;
  const retry = await recordCarve(service, structuredClone(c2input));
  assert.ok(!retry.partial, JSON.stringify(retry.failure));
  assert.deepEqual([retry.modelHash, retry.graph.graphHash, retry.graph.noteIds], [c2.modelHash, c2.graph.graphHash, c2.graph.noteIds]);
  assert.equal((await service.listNarrativeRevisions({})).revisions.length, before, 'no new graph revision');
});

// A very large carve: 32 candidates with 2,000-character reasons and a long climb with many sibling kinds.
const largeCarve = (requestId, steps, count = 32) => carveInput({ requestId,
  candidates: Array.from({ length: count }, (_, n) => candidate(`part-${n}`, `Part ${n}`, { necessity: pass('n'.repeat(2_000)), independence: pass('i'.repeat(2_000)), universality: pass('u'.repeat(2_000)) })),
  ascent: Array.from({ length: steps }, (_, step) => ({ label: `Broader kind ${step + 1}`, differentia: 'd'.repeat(1_000),
    siblings: Array.from({ length: 32 }, (_, n) => `sibling ${step}.${n} ${'s'.repeat(300)}`.slice(0, 300)) })) });
// The real engine with one note write that fails, the first time it is asked for.
const failingOnce = (service, suffix) => {
  let failed = false;
  return new Proxy(service, { get(target, property) {
    if (property === 'applyNarrativeBatch') return async (args) => { if (!failed && args.requestId.endsWith(suffix)) { failed = true; throw new Error('injected note-write failure'); } return target.applyNarrativeBatch(args); };
    const value = target[property]; return typeof value === 'function' ? value.bind(target) : value;
  } });
};

test('on the engine: a large carve whose notes fail to write returns a result within its declared size, and replaying the call records them', async (t) => {
  const { service, modelHash, graphHash } = await setup(t);
  // The 14-step, 32-candidate carve now fits with the notes to send by hand; the largest carve the schema allows does not.
  const fourteen = await recordCarve(failingOnce(service, ':notes'), { ...largeCarve('fourteen', 14), previousModelHash: modelHash, graph: { graphHash, accessScopes: ['author'] } });
  assert.equal(fourteen.failure.stage, 'notes');
  assert.ok(JSON.stringify(fourteen).length < 500_000, `${JSON.stringify(fourteen).length}`);
  const fresh = await setup(t);
  const input = { ...largeCarve('large', 16, 48), previousModelHash: fresh.modelHash, graph: { graphHash: fresh.graphHash, accessScopes: ['author'] } };
  const failed = await recordCarve(failingOnce(fresh.service, ':notes'), structuredClone(input));
  assert.equal(failed.partial, true);
  assert.equal(failed.failure.stage, 'notes');
  assert.ok(JSON.stringify(failed).length < 500_000, `${JSON.stringify(failed).length}`);
  assert.equal(failed.retry, undefined, 'too large to carry the notes: the replay instead');
  assert.match(failed.next[0], /call life_carve_record again with exactly the same input, requestId large included/u);
  const replayed = await recordCarve(fresh.service, structuredClone(input));
  assert.ok(!replayed.partial, JSON.stringify(replayed.failure));
  assert.equal(replayed.modelHash, failed.modelHash, 'the stored revision');
  assert.ok(replayed.graph.noteIds.some((id) => id.endsWith('.synthesis')));
});

test('on the engine: after a restart, a carve cut off between its two writes of notes says what is missing, and a new request records it whole', async (t) => {
  const { RustEngineProcess } = await import('../src/rust-engine-process.mjs');
  const directory = await mkdtemp(join(tmpdir(), 'carve-two-writes-')); t.after(() => rm(directory, { recursive: true, force: true }));
  const options = () => { const backend = new RustEngineProcess(); backend.childEnvironment = { ...process.env, LIFE_SIM_STATE_FILE: join(directory, 'state.sqlite') }; return { backend }; };
  const { service, modelHash, graphHash } = await setup(t, options());
  const earlier = await recordCarve(service, { ...carveInput({ requestId: 'earlier' }), previousModelHash: modelHash, graph: { graphHash, accessScopes: ['author'] } });
  const input = { ...largeCarve('cut-off', 16, 48), previousModelHash: earlier.modelHash, graph: { graphHash: earlier.graph.graphHash, accessScopes: ['author'] } };
  const cut = await recordCarve(failingOnce(service, ':notes-2'), structuredClone(input));
  assert.deepEqual([cut.partial, cut.failure.stage], [true, 'notes']);
  await service.close();
  const later = new LifeSimulationService(options()); t.after(() => later.close()); await later.initialize();
  const again = await recordCarve(later, structuredClone(input));
  assert.deepEqual([again.partial, again.graph.graphHash, again.graph.noteIds], [true, cut.graph.graphHash, []], 'nothing is added');
  // The new request writes every note, with one time of its own, and leaves none of the two before it current.
  const whole = await recordCarve(later, { ...largeCarve('once-more', 16, 48), previousModelHash: again.modelHash, graph: { graphHash: again.graph.graphHash, accessScopes: ['author'] } });
  assert.ok(!whole.partial, JSON.stringify(whole.failure));
  assert.ok(cut.graph.noteIds.length < whole.graph.noteIds.length);
  assert.ok(again.next[0].includes(`But ${whole.graph.noteIds.length - cut.graph.noteIds.length} of its ${whole.graph.noteIds.length} notes were never recorded: call life_carve_record again with a new requestId`), again.next[0]);
  const view = await later.queryNarrativeGraph({ graphHash: whole.graph.graphHash, mode: 'full', includeContent: true, accessScopes: ['author'] });
  assert.equal(new Set(view.nodes.filter((node) => whole.graph.noteIds.includes(node.id)).map((node) => node.value_time)).size, 1);
  const superseded = new Set(view.edges.filter((edge) => edge.relation === 'supersedes').map((edge) => edge.target.node_id));
  assert.deepEqual([...earlier.graph.noteIds, ...cut.graph.noteIds, ...whole.graph.noteIds].filter((id) => !superseded.has(id)).sort(), [...whole.graph.noteIds].sort());
});

test('on the engine: a carve too large for one note write is written in batches that the next carve supersedes whole', async (t) => {
  const { service, modelHash, graphHash } = await setup(t);
  const writes = [];
  const counting = new Proxy(service, { get(target, property) {
    if (property === 'applyNarrativeBatch') return async (args) => { writes.push(args.requestId); return target.applyNarrativeBatch(args); };
    const value = target[property]; return typeof value === 'function' ? value.bind(target) : value;
  } });
  const first = await recordCarve(counting, { ...largeCarve('batches', 16, 48), previousModelHash: modelHash, graph: { graphHash, accessScopes: ['author'] } });
  assert.ok(!first.partial, JSON.stringify(first.failure));
  assert.deepEqual(writes.filter((id) => id.startsWith('batches:notes')), ['batches:notes', 'batches:notes-2'], 'two batches');
  const revisions = (await service.listNarrativeRevisions({})).revisions.length;
  // A replay writes nothing new.
  const again = await recordCarve(service, { ...largeCarve('batches', 16, 48), previousModelHash: modelHash, graph: { graphHash, accessScopes: ['author'] } });
  assert.deepEqual([again.graph.graphHash, again.graph.noteIds], [first.graph.graphHash, first.graph.noteIds]);
  assert.equal((await service.listNarrativeRevisions({})).revisions.length, revisions);
  // The next carve of the same concept supersedes every note of the first, whichever batch held it.
  const next = await recordCarve(service, { ...carveInput({ requestId: 'after-batches' }), previousModelHash: first.modelHash, graph: { graphHash: first.graph.graphHash, accessScopes: ['author'] } });
  assert.ok(!next.partial, JSON.stringify(next.failure));
  const view = await service.queryNarrativeGraph({ graphHash: next.graph.graphHash, mode: 'full', includeContent: true, accessScopes: ['author'] });
  const superseded = new Set(view.edges.filter((edge) => edge.relation === 'supersedes').map((edge) => edge.target.node_id));
  assert.deepEqual(first.graph.noteIds.filter((id) => !superseded.has(id)), [], 'no note of the first carve is left current');
});

test('on the engine: a small carve whose notes fail still carries them to send by hand', async (t) => {
  const { service, modelHash, graphHash } = await setup(t);
  const failed = await recordCarve(failingOnce(service, ':notes'), { ...carveInput({ requestId: 'small' }), previousModelHash: modelHash, graph: { graphHash, accessScopes: ['author'] } });
  assert.equal(failed.failure.stage, 'notes');
  assert.equal(failed.retry.tool, 'life_understanding_record');
  assert.equal(failed.retry.arguments.notes.length, 4, 'the frame, the tests, the routing sample and the synthesis');
});

test('a carve result over its declared size gives up the notes to send by hand first, then cuts the receipt\'s long lists', async () => {
  const { fitCarveResult } = await import('../src/carve-record.mjs');
  const big = { schema: 'meaning-model-carve-record/v1', modelHash: 'b'.repeat(64), partial: true, failure: { stage: 'notes', message: 'm' }, next: ['call life_carve_record again'],
    descriptionCoverage: { undescribedProcessEvents: Array.from({ length: 3_000 }, (_, n) => `event.${'x'.repeat(190)}.${n}`) },
    retry: { tool: 'life_understanding_record', arguments: { notes: [{ text: 'n'.repeat(1_000) }] } } };
  const fitted = fitCarveResult(big);
  assert.ok(deliveredText(fitted) <= 500_000, `${deliveredText(fitted)}`);
  assert.equal(fitted.retry, undefined);
  assert.deepEqual([fitted.modelHash, fitted.failure, fitted.next], [big.modelHash, big.failure, big.next], 'what to do next stays whole');
  assert.equal(fitted.listsCut['descriptionCoverage.undescribedProcessEvents'].of, 3_000);
  const small = { ...big, descriptionCoverage: { undescribedProcessEvents: ['e'] } };
  assert.deepEqual(fitCarveResult(small), small, 'a result that fits is unchanged, its notes to send included');
});

test('on the engine: a carve on a model with thousands of undescribed Events fails its notes within its declared size, and replaying it records them', async (t) => {
  const { service, modelHash, graphHash } = await setup(t);
  const { model } = await service.inspectModel({ modelHash, includeDefinition: true });
  const events = Array.from({ length: 3_000 }, (_, n) => ({ id: `event.${'long-id-'.repeat(24)}${n}`, boundary: `Event ${n}`, interval: null, participants: {},
    process_ids: ['bakery.debt_nok'], observation_process_ids: [], region: null, substrate: null, provenance: ['test'] }));
  const event_relations = events.map((event, n) => ({ id: `world.contains.many.${n}`, kind: 'contains', source_event_id: 'event.world', target_event_id: event.id,
    description: null, authority: null, uncertainty: { kind: 'unknown' }, provenance: ['test'] }));
  const { successor } = applyModelChange(model, modelHash, { reason: 'Many Events.', provenance: ['test'], upsert: { events, event_relations } });
  const busy = await service.reviseModel({ requestId: 'many-events', previousModelHash: modelHash, model: successor });
  const input = { ...carveInput({ requestId: 'busy', candidates: [candidate('cash', 'Cash on hand'), candidate('customers', 'Customers')] }), previousModelHash: busy.modelHash, graph: { graphHash, accessScopes: ['author'] } };
  const failed = await recordCarve(failingOnce(service, ':notes'), structuredClone(input));
  assert.equal(failed.failure.stage, 'notes');
  assert.ok(deliveredText(failed) <= 500_000, `${deliveredText(failed)}`);
  assert.match(failed.next[0], /call life_carve_record again with exactly the same input, requestId busy included/u);
  const replayed = await recordCarve(service, structuredClone(input));
  assert.ok(!replayed.partial, JSON.stringify(replayed.failure));
  assert.ok(deliveredText(replayed) <= 500_000, `${deliveredText(replayed)}`);
  assert.ok(replayed.graph.noteIds.some((id) => id.endsWith('.synthesis')));
});

test('on the engine: a routing sample too long for one note or one write is recorded in notes of its own', async (t) => {
  const { service, modelHash, graphHash } = await setup(t);
  const routing = Array.from({ length: 200 }, (_, n) => ({ case: `事例${n}${'東京の小さなパン屋'.repeat(110)}`.slice(0, 1_000), homes: [n % 2 ? 'cash' : 'customers'] }));
  const result = await recordCarve(service, { ...carveInput({ requestId: 'routing', routing }), previousModelHash: modelHash, graph: { graphHash, accessScopes: ['author'] } });
  assert.ok(!result.partial, JSON.stringify(result.failure));
  const routed = result.graph.noteIds.filter((id) => /\.routing(-\d+)?$/u.test(id));
  assert.ok(routed.length > 1, routed.join(', '));
  const view = await service.queryNarrativeGraph({ graphHash: result.graph.graphHash, mode: 'full', includeContent: true, accessScopes: ['author'] });
  const notes = routed.map((id) => JSON.parse(view.nodes.find((node) => node.id === id).text));
  assert.equal(notes.reduce((n, note) => n + note.data.homes.length, 0), 200, 'every case, once');
  assert.ok(notes.every((note) => note.text.length <= 64_000));
});

test('on the engine: on a model of 20,000 Events, a failed carve and its replay are delivered within the declared size', async (t) => {
  const { service, modelHash, graphHash } = await setup(t);
  const { model } = await service.inspectModel({ modelHash, includeDefinition: true });
  const events = Array.from({ length: 20_000 }, (_, n) => ({ id: `event.n${String(n).padStart(12, '0')}`, boundary: `Event ${n}`, interval: null, participants: {},
    process_ids: ['bakery.debt_nok'], observation_process_ids: [], region: null, substrate: null, provenance: ['test'] }));
  const event_relations = events.map((event, n) => ({ id: `world.contains.n${n}`, kind: 'contains', source_event_id: 'event.world', target_event_id: event.id,
    description: null, authority: null, uncertainty: { kind: 'unknown' }, provenance: ['test'] }));
  const { successor } = applyModelChange(model, modelHash, { reason: 'Many short Events.', provenance: ['test'], upsert: { events, event_relations } });
  const busy = await service.reviseModel({ requestId: 'twenty-thousand', previousModelHash: modelHash, model: successor });
  const input = { ...carveInput({ requestId: 'twenty', candidates: [candidate('cash', 'Cash on hand'), candidate('customers', 'Customers')] }), previousModelHash: busy.modelHash, graph: { graphHash, accessScopes: ['author'] } };
  const failed = await recordCarve(failingOnce(service, ':notes'), structuredClone(input));
  assert.equal(failed.failure.stage, 'notes');
  assert.ok(deliveredText(failed) <= 500_000, `${deliveredText(failed)}`);
  const replayed = await recordCarve(service, structuredClone(input));
  assert.ok(!replayed.partial, JSON.stringify(replayed.failure));
  assert.ok(deliveredText(replayed) <= 500_000, `${deliveredText(replayed)}`);
});

test('on the engine: a carve revised without a routing sample supersedes the old sample\'s notes', async (t) => {
  for (const without of [{ routing: [] }, {}]) {
    const { service, modelHash, graphHash } = await setup(t);
    const first = await recordCarve(service, { ...carveInput({ requestId: 'with-routing' }), previousModelHash: modelHash, graph: { graphHash, accessScopes: ['author'] } });
    const routed = first.graph.noteIds.filter((id) => /\.routing(-\d+)?$/u.test(id));
    assert.equal(routed.length, 1);
    const base = carveInput({ requestId: 'without-routing', candidates: [...carveInput().candidates.slice(0, 4)] });
    delete base.routing;
    const input = { ...base, ...without, previousModelHash: first.modelHash, graph: { graphHash: first.graph.graphHash, accessScopes: ['author'] } };
    const second = await recordCarve(service, structuredClone(input));
    assert.ok(!second.partial, JSON.stringify(second.failure));
    assert.ok(!second.graph.noteIds.some((id) => /\.routing(-\d+)?$/u.test(id)), 'no new sample');
    const view = await service.queryNarrativeGraph({ graphHash: second.graph.graphHash, mode: 'full', includeContent: true, accessScopes: ['author'] });
    const superseded = view.edges.filter((edge) => edge.relation === 'supersedes').map((edge) => [edge.source.node_id, edge.target.node_id]);
    const synthesis = second.graph.noteIds.find((id) => id.endsWith('.synthesis'));
    assert.ok(superseded.some(([from, to]) => from === synthesis && to === routed[0]), `${JSON.stringify(without)}: ${JSON.stringify(superseded)}`);
    // An exact replay returns the same notes.
    const replayed = await recordCarve(service, structuredClone(input));
    assert.deepEqual([replayed.graph.graphHash, replayed.graph.noteIds], [second.graph.graphHash, second.graph.noteIds]);
  }
});

// ---- Re-carving, loops and kinds (0.14.0) ---------------------------------------------------------------------------------------
test('on the engine: carving again with a different climb withdraws the earlier climb and keeps it as history', async (t) => {
  const { service, modelHash } = await setup(t);
  const first = await recordCarve(service, { ...carveInput({ requestId: 'climb-1' }), previousModelHash: modelHash });
  assert.ok(!first.partial, JSON.stringify(first.failure));
  const again = await recordCarve(service, { ...carveInput({ requestId: 'climb-2', ascent: [{ label: 'A shop\'s survival', differentia: 'it sells what it makes on the premises' }] }), previousModelHash: first.modelHash });
  assert.ok(!again.partial, JSON.stringify(again.failure));
  assert.deepEqual([...again.carve.relationsWithdrawn].sort(), ['spec.concept.organisations-survival.concept.small-firms-survival', 'spec.concept.small-firms-survival.concept.bakery-survival'], 'the kind it still uses stays');
  assert.ok(again.next.some((line) => /kind-of relation\(s\) that this climb does not repeat are withdrawn/u.test(line)));
  const { model } = await service.inspectModel({ modelHash: again.modelHash, includeDefinition: true });
  const relations = new Map(model.meaning_model.abstract_relations.map((relation) => [relation.id, relation]));
  assert.ok(relations.get('spec.concept.small-firms-survival.concept.bakery-survival').withdrawn, 'kept, withdrawn');
  assert.ok(!relations.get('spec.concept.shops-survival.concept.bakery-survival').withdrawn, 'the new climb is current');
  // Carving with no climb leaves the current one alone.
  const bare = await recordCarve(service, { ...carveInput({ requestId: 'climb-3', ascent: [] }), previousModelHash: again.modelHash });
  assert.equal(bare.carve.relationsWithdrawn, undefined);
});

test('a climb that would make the concept graph a loop is named before the engine refuses it', () => {
  const first = applyModelChange(baseModel(), HASH, carveChange(baseModel(), carveInput()).change).successor;
  // Carve the broader kind now, climbing to the bakery's survival: a loop through the first climb.
  const input = carveInput({ concept: { id: 'concept.small-firms-survival', process: 'firm.standing' }, cutId: 'carve.firms',
    ascent: [{ id: 'concept.bakery-survival', label: 'A bakery\'s survival' }] });
  assert.throws(() => carveChange(first, input), /would put concept\.bakery-survival above concept\.small-firms-survival, but the model already has concept\.small-firms-survival above concept\.bakery-survival/u);
});

test('keeping a process whole because its candidates are kinds points to following the kinds as shares', async () => {
  const kinds = [candidate('orthodox', 'Orthodox', { universality: fail('Not every adherent is Orthodox.') }), candidate('reform', 'Reform', { universality: fail('Found only since the nineteenth century.') })];
  const result = await recordCarve(fakeService(baseModel()), carveInput({ requestId: 'kinds', concept: { id: 'concept.bakery-debt', label: 'The bakery\'s debt', process: 'bakery.debt_nok' },
    candidates: kinds, completeness: { verdict: 'uncertain', reason: 'Kinds, not parts.' }, keepWhole: { reason: 'Its divisions are kinds.' } }));
  assert.ok(result.next.some((line) => /Its candidates Orthodox, Reform are kinds, not parts: .* life_series_record/u.test(line)), JSON.stringify(result.next));
});

test('a withdrawn decision to keep a process whole no longer keeps it out of the deepen check', async () => {
  const { deepenCheck } = await import('../src/deepen.mjs');
  const valued = new Map([['a', new Map([[0, { time: 0, value: 1, tag: 'inferred' }], [1, { time: 1, value: 2, tag: 'inferred' }]])]]);
  const inputs = { candidates: [{ process: 'a', label: 'A', depth: 2 }], happenings: [], unexplained: [], valued };
  const relation = { id: 'kept-whole.a', provenance: ['x', 'kept-whole-process:a', 'kept-whole-signals:events=0;unexplained=0'] };
  assert.deepEqual(deepenCheck({ meaning_model: { abstract_relations: [relation] } }, inputs).keptWhole, ['a']);
  assert.deepEqual(deepenCheck({ meaning_model: { abstract_relations: [{ ...relation, withdrawn: { reason: 'Reopened.' } }] } }, inputs).keptWhole, []);
});

test('through the real server: an unknown composition kind says where composition lives', async (t) => {
  const here = dirname(fileURLToPath(import.meta.url));
  const client = new Client({ name: 'carve-test', version: '0.1.0' });
  const env = { ...process.env, MEANING_MODEL_ADDONS: '' };
  delete env.LIFE_SIM_STATE_FILE;
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [join(here, '..', 'src', 'server.ts')], env }));
  t.after(() => client.close());
  const markdown = await readFile(new URL('../../docs/examples/MINIMAL-MODEL-AND-GRAPH.md', import.meta.url), 'utf8');
  const [, registerRequest] = [...markdown.matchAll(/```json\n([\s\S]*?)```/g)].map((match) => JSON.parse(match[1]));
  const registered = await client.callTool({ name: 'life_model_register', arguments: { requestId: 'model', model: registerRequest.model } });
  const concepts = registerRequest.model.meaning_model.concepts.slice(0, 2).map((concept) => concept.id);
  const refused = await client.callTool({ name: 'life_model_revise', arguments: { requestId: 'composition', previousModelHash: registered.structuredContent.modelHash,
    change: { reason: 'Try a composition relation.', provenance: ['test'], upsert: { abstract_relations: [{ id: 'comp.a.b', source_concept_id: concepts[0], target_concept_id: concepts[1], kind: 'composition', provenance: ['test'] }] } } } });
  assert.ok(refused.isError);
  assert.match(JSON.stringify(refused.content), /Composition is not a relation kind: the parts of a concept are an abstract cut/u);
});

test('carving again under a new climb withdraws only the earlier climb above the concept, never a kind found below its parts', () => {
  const first = applyModelChange(baseModel(), HASH, carveChange(baseModel(), carveInput()).change).successor;
  const kindRelation = first.meaning_model.abstract_relations.find((relation) => relation.target_concept_id.endsWith('.bank-loan'));
  assert.ok(kindRelation && kindRelation.provenance.includes('a kind found while carving concept.bakery-survival'));
  const without = carveInput({ requestId: 'carve-2', ascent: [{ label: 'A shop\'s survival', differentia: 'it sells what it makes on the premises' }],
    candidates: carveInput().candidates.filter((item) => item.key !== 'bank-loan') });
  const { plan } = carveChange(first, without);
  assert.deepEqual([...plan.retiredClimb].sort(), ['spec.concept.organisations-survival.concept.small-firms-survival', 'spec.concept.small-firms-survival.concept.bakery-survival']);
  // A kind recorded by 0.13.x carried the climb's line; it is still not on the chain above the concept.
  const legacy = structuredClone(first);
  legacy.meaning_model.abstract_relations.find((relation) => relation.id === kindRelation.id).provenance = [kindRelation.provenance[0], 'the climb before carving concept.bakery-survival'];
  assert.ok(!carveChange(legacy, without).plan.retiredClimb.includes(kindRelation.id));
});

test('the loop check counts the carve\'s own earlier cut while this change leaves it standing', () => {
  const first = applyModelChange(baseModel(), HASH, carveChange(baseModel(), carveInput()).change).successor;
  // One candidate passes, so the earlier cut (with cash among its parts) stands; a climb putting cash above the bakery
  // would then close a loop.
  const input = carveInput({ requestId: 'carve-3', ascent: [{ id: 'concept.bakery-survival.cash', label: 'Cash on hand' }],
    candidates: [candidate('cash', 'Cash on hand'), candidate('luck', 'Luck', { necessity: fail('A bakery can stay open without it.') })] });
  assert.throws(() => carveChange(first, input), /would make the concept graph a loop/u);
});

test('the climb is followed through a kind-of relation the model held before, which is reused and never retired', () => {
  const concept = (id) => ({ id, label: id, differentia: [], boundary: null, state_schema: {}, direction_families: [], observation_methods: [], provenance: ['p'] });
  const base = baseModel();
  base.meaning_model.concepts.push(concept('c.upper'), concept('c.middle'), concept('c.top'));
  base.meaning_model.abstract_relations = [{ id: 'held.upper.middle', source_concept_id: 'c.upper', target_concept_id: 'c.middle', kind: 'specialization', provenance: ['p'] }];
  const first = applyModelChange(base, HASH, carveChange(base, carveInput({ ascent: [{ id: 'c.middle', label: 'c.middle' }, { id: 'c.upper', label: 'c.upper' }, { id: 'c.top', label: 'c.top' }] })).change).successor;
  // Climbing to the top first and the upper kind above it retires the earlier climb on both sides of the relation the
  // model held, so the reversed step is no loop.
  const { plan } = carveChange(first, carveInput({ requestId: 'carve-2', ascent: [{ id: 'c.top', label: 'c.top' }, { id: 'c.upper', label: 'c.upper' }] }));
  assert.deepEqual([...plan.retiredClimb].sort(), ['spec.c.middle.concept.bakery-survival', 'spec.c.top.c.upper']);
  assert.ok(!plan.retiredClimb.includes('held.upper.middle'));
});

test('a changed climb with fewer than two passing candidates still says that no carve was recorded', async () => {
  const first = applyModelChange(baseModel(), HASH, carveChange(baseModel(), carveInput()).change).successor;
  const result = await recordCarve(fakeService(first), carveInput({ requestId: 'carve-4', ascent: [{ label: 'A shop\'s survival', differentia: 'it sells what it makes' }],
    candidates: [candidate('cash', 'Cash on hand'), candidate('luck', 'Luck', { necessity: fail('Not needed.') })] }));
  assert.ok(result.next.some((line) => /kind-of relation\(s\) that this climb does not repeat are withdrawn/u.test(line)));
  assert.ok(result.next.some((line) => /^Fewer than two candidates passed the tests, so no carve was recorded and the earlier carve under .* stands unchanged/u.test(line)), JSON.stringify(result.next));
});
