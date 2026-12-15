// The open questions must not ask for what is recorded, nor fall silent about what is not. On 1 December a writer had
// recorded every person's wants as "share of one budget of her wanting" and forty drawn choices as "one unit of the
// writer's belief", and every reply still said that no reading of wants and no choice was recognized: the questions
// looked for the words "motivational" and "decision" in a unit. And the one question about what drives what stopped
// the moment a process was divided, though nothing was recorded as driving anything.
import assert from 'node:assert/strict';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { cutKind, modelQuestions } from '../src/model-questions.mjs';
import { cutFamily } from '../src/people-check.mjs';

const SERVER = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'server.ts');
const provenance = ['sketch: fixture'];
const event = (id, start, end) => ({ id, boundary: id, description: id, interval: { start, end }, process_ids: [], observation_process_ids: [], participants: {}, substrate: null, region: null, provenance });
const contains = (source, target) => ({ id: `c.${target}`, kind: 'contains', source_event_id: source, target_event_id: target, provenance });
const cut = (id, parent, unit, question, keys = ['a', 'b']) => ({ id, parent_event_id: parent, question, unit, provenance,
  answers: keys.map((key, index) => ({ key, weight: index ? 0.4 / (keys.length - 1) : 0.6 })) });
const WANTING = 'share of one budget of her wanting';
const BELIEF = 'one unit of the writer\'s belief, declared before the draw';
function life(cuts = []) {
  return { schema: 'life-sim-rust-model/v1', id: 'm', time_unit: 'year', revision: { number: 0, previous_model_hash: null, reason: 'r', provenance },
    processes: [], decomposition: [], dependencies: [], laws: [], initial_claims: [], value_series: [],
    meaning_model: { schema: 'life-sim-rust-meaning-model/v1', concepts: [],
      events: [event('world', 1800, 1900), event('ada.life', 1815, 1852), event('ada.early', 1815, 1843), event('ada.late', 1843, 1852), event('ada.1844', 1844.3, 1844.4)],
      referents: [{ id: 'ada', lifecycle_event_id: 'ada.life', continuity_criterion: 'one continuous human life', boundary: 'Ada Lovelace', provenance }],
      event_relations: [contains('ada.life', 'ada.early'), contains('ada.life', 'ada.late'), contains('ada.late', 'ada.1844')], normalized_cuts: cuts,
      context_roots: [{ event_id: 'world', kind: 'accepted_world', provenance }] } };
}
const wantsReadings = () => [cut('ada.wants.early', 'ada.early', WANTING, 'How is Ada\'s wanting divided among her deepest wants?'),
  cut('ada.wants.late', 'ada.late', WANTING, 'How is Ada\'s wanting divided among her deepest wants?')];
const asStory = (work) => {
  const previous = process.env.MEANING_MODEL_ADDONS; process.env.MEANING_MODEL_ADDONS = 'storytelling';
  try { return work(); } finally { if (previous === undefined) delete process.env.MEANING_MODEL_ADDONS; else process.env.MEANING_MODEL_ADDONS = previous; }
};
const kindsFor = (model, options = {}) => asStory(() => new Set(modelQuestions(model, { people: [{ id: 'ada', name: 'Ada' }], limit: 500, ...options }).questions.map((item) => item.kind)));

test('the kind the rest of the tool reads from a unit is unchanged; the people check reads a reading in the modeler\'s own words', () => {
  for (const [unit, question, kind] of [
    ['one unit of Ada\'s motivational attention', 'What does Ada want?', 'wants'],
    ['emotional attention', 'What does Ada feel?', 'feels'],
    ['represented fulfillment outlook', 'x', 'outlook'],
    ['decision attention', 'What does she choose?', 'decision'],
    ['one unit of deciding attention', 'x', 'how'],
    [WANTING, 'How is Ada\'s wanting divided among her deepest wants?', 'other'],
    [BELIEF, 'In May 1844, where does the business find the first payment?', 'other']]) assert.equal(cutKind({ unit, question }), kind, unit);
  assert.equal(cutFamily({ unit: WANTING, question: 'How is Ada\'s wanting divided among her deepest wants?' }), 'wants');
  assert.equal(cutFamily({ unit: 'share of one unit of her sense of threat', question: 'What does she see as threatened?' }), 'threat');
  assert.equal(cutFamily({ unit: BELIEF, question: 'In May 1844, where does the business find the first payment?' }), null);
});

test('a person whose wants are read in the modeler\'s words is not told that no reading of them was recognized', () => {
  assert.ok(kindsFor(life()).has('wants-missing'), 'with no reading of wants the question is asked');
  assert.ok(!kindsFor(life(wantsReadings())).has('wants-missing'));
  // The readings of a life are not choices: the question about choices is still asked.
  assert.ok(kindsFor(life(wantsReadings())).has('choices-missing'));
});

test('a choice set up as a weighed question asked once is a choice, whatever its unit says; a question read at several dates is not', () => {
  const choice = cut('ada.payment', 'ada.1844', BELIEF, 'In May 1844, where does the business find the first payment?', ['husband', 'mother', 'subscription']);
  assert.ok(!kindsFor(life([...wantsReadings(), choice])).has('choices-missing'));
  // Read at two dates, the same question is something followed over time.
  const register = [cut('ada.speech.early', 'ada.early', 'share of her speech', 'In which register does Ada speak?'), cut('ada.speech.late', 'ada.late', 'share of her speech', 'In which register does Ada speak?')];
  assert.ok(kindsFor(life([...wantsReadings(), ...register])).has('choices-missing'));
  // One named answer and a remainder is not a choice between options; nor is what is seen as threatened.
  assert.ok(kindsFor(life([cut('ada.one', 'ada.1844', BELIEF, 'Does she go?', ['goes', 'remainder'])])).has('choices-missing'));
  assert.ok(kindsFor(life([cut('ada.threat', 'ada.1844', 'share of one unit of her sense of threat', 'What does Ada see as threatened?')])).has('choices-missing'));
  // A Cut a draw is recorded on is a choice, when the graph that records the draws is read.
  assert.ok(!kindsFor(life([...wantsReadings(), ...register]), { draws: [{ cutId: 'ada.speech.late', realized: 'a' }] }).has('choices-missing'));
});

test('what drives what is asked until a dependency is recorded, whatever has been divided', () => {
  const model = life();
  model.processes = Array.from({ length: 12 }, (_, index) => ({ id: `p.${index}` }));
  const kinds = () => kindsFor(model);
  assert.ok(kinds().has('structure-flat') && !kinds().has('dependencies-missing'), 'nothing divided and nothing driving: the one question asks for both');
  model.decomposition = [{ id: 'd.1', parent: 'p.0', child: 'p.1', kind: 'functional_refinement' }];
  assert.ok(kinds().has('dependencies-missing') && !kinds().has('structure-flat'), 'a division does not answer what drives what');
  const asked = asStory(() => modelQuestions(model, { people: [{ id: 'ada', name: 'Ada' }], limit: 500 }).questions.find((item) => item.kind === 'dependencies-missing'));
  assert.match(asked.question, /^This model has 12 processes and none is recorded as driving another\./u);
  assert.match(asked.question, /change\.upsert\.dependencies: \{id, source, target, kind\} with kind causes, constrains, derives or observes/u);
  assert.ok(asked.question.length < 400, `${asked.question.length} characters`);
  model.dependencies = [{ id: 'dep.1', source: 'p.2', target: 'p.3', kind: 'causes' }];
  assert.ok(!kinds().has('dependencies-missing') && !kinds().has('structure-flat'));
  // Fewer than ten processes are not asked, as before.
  const small = life(); small.processes = Array.from({ length: 9 }, (_, index) => ({ id: `p.${index}` })); small.decomposition = [{ id: 'd.1', parent: 'p.0', child: 'p.1', kind: 'functional_refinement' }];
  assert.ok(!kindsFor(small).has('dependencies-missing'));
});

test('through the real server: the record the question names is the one the engine takes, and it answers the question', async (t) => {
  const unknown = { kind: 'unknown' };
  const scalar = (id) => ({ id, value_type: { kind: 'scalar', bounds: { minimum: 0, maximum: 100 } }, initial_value: { kind: 'scalar', value: 40 }, unit: 'pounds',
    update_mode: 'observed', reference_frame: 'harbor', scale: { semantic_role: 'state' }, support: provenance, uncertainty: unknown, axes: [], access_scopes: [], provenance });
  const harbor = { schema: 'life-sim-rust-model/v1', id: 'drives-harbor', time_unit: 'year', laws: [], initial_claims: [], decomposition: [], dependencies: [],
    processes: Array.from({ length: 10 }, (_, index) => scalar(`harbor.p${index}`)), revision: { number: 0, previous_model_hash: null, provenance, reason: 'A harbor.' },
    meaning_model: { schema: 'life-sim-rust-meaning-model/v1', referents: [],
      events: [{ id: 'event.world', boundary: 'The accepted world', description: 'The harbor world.', interval: { start: 1800, end: 1900 }, participants: {}, process_ids: [],
        observation_process_ids: [], region: null, substrate: null, provenance }],
      event_referent_bindings: [], event_relations: [], normalized_cuts: [], context_roots: [{ event_id: 'event.world', kind: 'accepted_world', provenance }],
      concepts: [], abstract_cuts: [], abstract_relations: [], encapsulation_cuts: [], physical_cuts: [], realizations: [] } };
  const client = new Client({ name: 'questions-recognise-records', version: '1' });
  const env = { ...process.env };
  for (const key of ['LIFE_SIM_STATE_FILE', 'MEANING_MODEL_ADDONS', 'MEANING_MODEL_SURFACE', 'MEANING_MODEL_INSTRUCTIONS', 'MEANING_MODEL_SIMPLE', 'MEANING_MODEL_REPLIES', 'MEANING_MODEL_LEAN_RESULTS']) delete env[key];
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [SERVER], env, stderr: 'ignore' }));
  t.after(() => client.close().catch(() => {}));
  const ok = async (name, args) => {
    const result = await client.callTool({ name, arguments: args });
    assert.ok(!result.isError, `${name} failed: ${JSON.stringify(result.content)}`);
    return result.structuredContent;
  };
  const registered = await ok('life_model_register', { requestId: 'reg', model: harbor });
  // A process opened under another divides it; nothing drives anything yet.
  const divided = await ok('life_values_record', { requestId: 'divide', previousModelHash: registered.modelHash, holder: 'writer', reason: 'Open what the first is made of.',
    values: [{ processId: 'harbor.p0.dues', process: { label: 'Harbour dues', unit: 'pounds', parent: 'harbor.p0' }, points: [{ time: 1810, value: 12, tag: 'sketch' }, { time: 1850, value: 30, tag: 'sketch' }] }] });
  const countsAt = async (modelHash) => { const read = await ok('life_model_questions', { modelHash }); return (read.openQuestions ?? read).counts; };
  const before = await countsAt(divided.modelHash);
  assert.equal(before['dependencies-missing'], 1, JSON.stringify(before));
  assert.equal(before['structure-flat'], undefined);
  // The record in the shape the question names, with each kind it names.
  const driven = await ok('life_model_revise', { requestId: 'drives', previousModelHash: divided.modelHash,
    change: { reason: 'The catch drives the debt, and the debt limits the fleet.', upsert: { dependencies: [
      { id: 'dep.p1.p2', source: 'harbor.p1', target: 'harbor.p2', kind: 'causes' }, { id: 'dep.p2.p3', source: 'harbor.p2', target: 'harbor.p3', kind: 'constrains' },
      { id: 'dep.p3.p4', source: 'harbor.p3', target: 'harbor.p4', kind: 'derives' }, { id: 'dep.p4.p5', source: 'harbor.p4', target: 'harbor.p5', kind: 'observes' }] } } });
  assert.equal(driven.summary.dependency_edge_count, 4);
  const after = await countsAt(driven.modelHash);
  assert.equal(after['dependencies-missing'], undefined, JSON.stringify(after));
});
