// What a reply asks for and names follows what the model holds and what the surface has, not one mode's flag: the
// author is asked about only where a tool can record one, and after the author stage a writer who was not asked for a
// route is sent on into the world, not to an outline. (People and draws in any mode: test/general-profile.test.mjs.)
import assert from 'node:assert/strict';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { surfaceModes } from '../src/addon-config.mjs';
import { readOpenQuestions } from '../src/model-questions.mjs';
import { fictionalAuthorModel } from './storytelling-author-model-fixture.mjs';
import { worldStagesFor } from './world-process-fixture.mjs';
import { answerAreas } from './areas-helper.mjs';

const SERVER = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'server.ts');

// One environment at a time, put back afterwards.
async function within(environment, work) {
  const keys = ['MEANING_MODEL_ADDONS', 'MEANING_MODEL_SURFACE'];
  const before = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  try {
    for (const key of keys) { if (environment[key] === undefined) delete process.env[key]; else process.env[key] = environment[key]; }
    return await work();
  } finally {
    for (const key of keys) { if (before[key] === undefined) delete process.env[key]; else process.env[key] = before[key]; }
  }
}

test('the surface is read from the environment in one way: which add-ons ask for an author or a route, and which tools are there', () => {
  const read = (MEANING_MODEL_ADDONS, MEANING_MODEL_SURFACE) => surfaceModes({ MEANING_MODEL_ADDONS, MEANING_MODEL_SURFACE });
  const pick = ({ surface, pipeline, author, route }) => ({ surface, pipeline, author, route });
  assert.deepEqual(pick(read()), { surface: 'core', pipeline: false, author: false, route: false });
  assert.deepEqual(pick(read('storytelling')), { surface: 'core', pipeline: false, author: false, route: false });
  assert.deepEqual(pick(read('storytelling, author')), { surface: 'core', pipeline: false, author: true, route: false });
  assert.deepEqual(pick(read('route')), { surface: 'core', pipeline: false, author: false, route: true });
  assert.deepEqual(pick(read('storytelling-pipeline')), { surface: 'core', pipeline: true, author: true, route: true });
  assert.deepEqual(pick(read('storytelling', 'full')), { surface: 'full', pipeline: true, author: true, route: true });
  assert.deepEqual(pick(read('', 'full')), { surface: 'full', pipeline: false, author: false, route: false });
  assert.equal(read('storytelling').has('life_story_world_record'), false);
  assert.equal(read('storytelling,author').has('life_story_world_record'), true);
  assert.equal(read('storytelling,author').has('life_narrative_query'), false);
  assert.equal(read('storytelling', 'full').has('life_narrative_query'), true);
  assert.equal(read().has('life_direction_draw'), true);
});

test('a story with no recorded author is asked for one only where a tool can record it, and the question names tools that are there', async () => {
  const model = { meaning_model: { referents: [], events: [], event_relations: [], normalized_cuts: [] } };
  const view = { graph: { source: { kind: 'model', model_hash: 'a'.repeat(64) } }, nodes: [{ id: 'book', role: 'document_root' }, { id: 'passage', role: 'story_passage' }],
    edges: [{ source: { kind: 'node', node_id: 'book' }, target: { kind: 'node', node_id: 'passage' }, family: 'structural', relation: 'contains' }] };
  const service = { inspectModel: async () => ({ model }), queryNarrativeGraph: async () => view };
  const asked = (environment) => within(environment, async () => {
    const result = await readOpenQuestions(service, { modelHash: 'a'.repeat(64), graphHash: 'c'.repeat(64), limit: 20 });
    return { question: result.questions.find((item) => item.kind === 'author-life-unrecorded') ?? null, authorLives: 'authorLives' in result };
  });
  // Storytelling alone has no tool that records an author: nothing is asked that could not be answered.
  assert.deepEqual(await asked({ MEANING_MODEL_ADDONS: 'storytelling' }), { question: null, authorLives: false });
  assert.deepEqual(await asked({}), { question: null, authorLives: false });
  // With the author add-on the question is asked, naming the default surface's reader.
  for (const addons of ['storytelling,author', 'author']) {
    const core = await asked({ MEANING_MODEL_ADDONS: addons });
    assert.equal(core.question.tool, 'life_understanding_read, life_story_world_record', addons);
    assert.equal(core.question.storyRootId, 'book');
    assert.equal(core.authorLives, true);
    for (const tool of core.question.tool.split(', ')) assert.equal(surfaceModes({ MEANING_MODEL_ADDONS: addons }).has(tool), true, tool);
  }
  // On the full surface the storytelling add-on brings the author's tools, and the graph reader is there.
  const full = await asked({ MEANING_MODEL_ADDONS: 'storytelling', MEANING_MODEL_SURFACE: 'full' });
  assert.equal(full.question.tool, 'life_narrative_query, life_story_world_record');
});

const unknown = { kind: 'unknown' };
const provenance = ['any-mode test'];
const storyModel = (id) => ({
  schema: 'life-sim-rust-model/v1', id, time_unit: 'year', laws: [], initial_claims: [], decomposition: [], dependencies: [],
  processes: [{ id: 'harbor.debt', value_type: { kind: 'scalar', bounds: { minimum: 0, maximum: 100 } }, initial_value: { kind: 'scalar', value: 40 },
    unit: 'pounds', update_mode: 'observed', reference_frame: 'harbor', scale: { semantic_role: 'debt' }, support: ['any-mode test'], uncertainty: unknown,
    axes: [], access_scopes: [], provenance }],
  revision: { number: 0, previous_model_hash: null, provenance, reason: 'A harbor.' },
  meaning_model: {
    schema: 'life-sim-rust-meaning-model/v1',
    referents: [{ id: 'author', boundary: 'The modeled author.', continuity_criterion: 'One person.', lifecycle_event_id: null, interval: null, authority: null, uncertainty: unknown, provenance }],
    events: [
      { id: 'event.world', boundary: 'The accepted world', description: 'The harbor world.', interval: { start: 1800, end: 1900 }, participants: {}, process_ids: [],
        observation_process_ids: [], region: null, substrate: null, provenance },
      { id: 'ev.ledger', boundary: 'The factor checks the winter ledger', description: 'Debts exceed expected herring tonnage.', interval: { start: 1846, end: 1846.1 },
        participants: {}, process_ids: ['harbor.debt'], observation_process_ids: [], region: null, substrate: null, provenance },
    ],
    event_referent_bindings: [],
    event_relations: [{ id: 'world.contains.ledger', kind: 'contains', source_event_id: 'event.world', target_event_id: 'ev.ledger', description: null, authority: null, uncertainty: unknown, provenance }],
    normalized_cuts: [], context_roots: [{ event_id: 'event.world', kind: 'accepted_world', provenance }],
    concepts: [], abstract_cuts: [], abstract_relations: [], encapsulation_cuts: [], physical_cuts: [], realizations: [],
  },
});
const document = { id: 'doc.ledger', title: 'Winter Ledger', evidence: 'fictional_canon' };

async function connect(t, addons) {
  const client = new Client({ name: 'any-mode-test', version: '1' });
  const env = { ...process.env, MEANING_MODEL_ADDONS: addons };
  for (const key of ['LIFE_SIM_STATE_FILE', 'MEANING_MODEL_SURFACE', 'MEANING_MODEL_INSTRUCTIONS', 'MEANING_MODEL_SIMPLE']) delete env[key];
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [SERVER], env, stderr: 'ignore' }));
  t.after(() => client.close());
  const ok = async (name, args) => {
    const result = await client.callTool({ name, arguments: args });
    assert.ok(!result.isError, `${name} failed: ${JSON.stringify(result.content)}`);
    return result.structuredContent;
  };
  return { ok, tools: new Set((await client.listTools()).tools.map((tool) => tool.name)) };
}

test('through the real server with storytelling alone: a first passage is followed by no question about an author', async (t) => {
  const { ok, tools } = await connect(t, 'storytelling');
  const registered = await ok('life_model_register', { requestId: 'reg', model: storyModel('any-mode-storytelling') });
  // In a story a first chapter waits for the review of areas (areas.mjs): each area looked at and answered.
  const { modelHash } = await answerAreas(ok, { modelHash: registered.modelHash });
  const written = await ok('life_passage_write', { requestId: 'write', modelHash, holder: 'writer', document, part: { id: 'ch.1', title: 'Chapter 1', kind: 'chapter' },
    passages: [{ id: 'ch.1.p1', text: 'The factor laid his thumb on the column of salt debts.', tells: ['ev.ledger'] }] });
  const open = await ok('life_model_questions', { modelHash, graphHash: written.graphHash, accessScopes: ['author'] });
  assert.equal(open.questions.some((item) => item.kind === 'author-life-unrecorded'), false);
  assert.equal('authorLives' in open, false);
  assert.equal(tools.has('life_story_world_record'), false);
});

test('through the real server: after the author stage a writer not asked for a route is sent on into the world, and one asked for a route to its candidates', async (t) => {
  const afterAuthorStage = async (addons) => {
    const { ok } = await connect(t, addons);
    const { modelHash } = await ok('life_model_register', { requestId: 'reg', model: storyModel(`any-mode-${addons.replace(/,/gu, '-')}`) });
    const started = await ok('life_passage_write', { requestId: 'start', modelHash, holder: 'writer', document, passages: [] });
    const voice = await ok('life_story_author_record', { graphHash: started.graphHash, requestId: 'voice', nodeId: 'w.voice', storyRootId: 'doc.ledger', authorId: 'writer',
      accessScopes: ['author'], kind: 'author_model', text: 'Author voice.', data: { ...fictionalAuthorModel(), modeledAuthorId: 'author' } });
    const [authorReader] = worldStagesFor({ routeEventId: 'ev.ledger', authorModelNodeId: 'w.voice', lifeModelHash: modelHash, authorPersonId: 'author' });
    return (await ok('life_story_world_record', { graphHash: voice.graphHash, requestId: 'author-reader', nodeId: 'w.author', storyRootId: 'doc.ledger', authorId: 'writer',
      accessScopes: ['author'], summary: 'Author and reader stage.', world: authorReader })).nextStep;
  };
  for (const addons of ['storytelling,author', 'author']) {
    const next = await afterAuthorStage(addons);
    assert.match(next, /^Go on with the world itself: guess more of its processes and lives, read the moment before each scene/u, addons);
    assert.match(next, /no outline is needed first/u);
    assert.doesNotMatch(next, /candidate/u);
  }
  assert.match(await afterAuthorStage('storytelling,author,route'), /candidate worlds .*\(stage candidates\)/u);
});

// A world is explored by dividing what moves it. A process that is one number, with nothing above or beneath it, that
// the Events keep moving is named first, in any mode, with the call that opens its parts.
const span = (start, end = start + 0.1) => ({ start, end });
const worldOf = ({ parts = false } = {}) => ({
  processes: [{ id: 'engine.built_share' }, { id: 'engine.cost' }, { id: 'works.precision' }, { id: 'person.ana.work', subject: 'person.ana' },
    ...(parts ? [{ id: 'engine.built_share.tolerances' }] : [])],
  decomposition: parts ? [{ id: 'd1', parent: 'engine.built_share', child: 'engine.built_share.tolerances', kind: 'functional_refinement' }] : [],
  meaning_model: {
    referents: [{ id: 'person.ana', boundary: 'Ana Berg, an engineer', lifecycle_event_id: 'ana.life' }],
    events: [{ id: 'ana.life', boundary: 'Ana\'s life', interval: span(1980, 2030), participants: { subject: 'person.ana' } },
      { id: 'ana.life.is.work', boundary: 'Ana\'s work', interval: span(1980, 2030) },
      { id: 'e1', boundary: 'The first column is cut', description: 'It runs true.', interval: span(2004), process_ids: ['engine.built_share', 'engine.cost', 'person.ana.work'] },
      { id: 'e2', boundary: 'The carriage is cut', description: 'It carries.', interval: span(2006), process_ids: ['engine.built_share', 'person.ana.work'] },
      { id: 'e3', boundary: 'The money runs short', description: 'Work slows.', interval: span(2008), levels: [{ process_id: 'engine.built_share', level: 'mean', value: 0.2 }] }],
    event_relations: [{ kind: 'contains', source_event_id: 'ana.life', target_event_id: 'ana.life.is.work' }],
    normalized_cuts: [],
  },
});

test('a driver that is one number is named first, with how to open its parts, in any mode; a person\'s own process and a number moved once are not', async () => {
  const ask = (model, environment = {}) => within(environment, () => readOpenQuestions({ inspectModel: async () => ({ model }) }, { modelHash: 'a'.repeat(64), limit: 8 }));
  for (const environment of [{}, { MEANING_MODEL_ADDONS: 'storytelling,author' }]) {
    const open = await ask(worldOf(), environment);
    assert.equal(open.questions[0].kind, 'driver-undivided', 'the world comes before the people who act in it');
    assert.deepEqual(open.questions[0].processes, ['engine.built_share'], 'only the number that two or more Events move; not engine.cost (moved once), not works.precision (never), not a person\'s own');
    assert.match(open.questions[0].question, /^engine\.built_share \(moved by 3 Events\) is one number that your Events keep moving, with nothing beneath it: a place nobody has visited\./u);
    assert.match(open.questions[0].question, /life_values_record with process \{label, unit, parent: "engine\.built_share"\}/u);
    assert.match(open.questions[0].question, /guess their states across the whole span/u);
    assert.equal(open.questions[0].tool, 'life_values_record (process.parent), or life_carve_record for a tested carve');
    assert.equal(open.counts['driver-undivided'], 1);
  }
  // Once it has a part beneath it, it is no longer a place nobody has visited.
  const opened = await ask(worldOf({ parts: true }));
  assert.equal(opened.questions.some((item) => item.kind === 'driver-undivided'), false);
});

test('through the real server: a write reply shows the undivided driver first, and opening a part beneath it answers it', async (t) => {
  const { ok } = await connect(t, 'storytelling');
  const model = storyModel('any-mode-driver');
  model.meaning_model.events.push({ id: 'ev.audit', boundary: 'The spring audit', description: 'The debts are counted again.', interval: { start: 1847, end: 1847.1 },
    participants: {}, process_ids: ['harbor.debt'], observation_process_ids: [], region: null, substrate: null, provenance });
  model.meaning_model.event_relations.push({ id: 'world.contains.audit', kind: 'contains', source_event_id: 'event.world', target_event_id: 'ev.audit', description: null, authority: null, uncertainty: unknown, provenance });
  // The reply to the write that registers the model carries the questions; the first it shows is the world's.
  const registered = await ok('life_model_register', { requestId: 'reg', model });
  assert.equal(registered.openQuestions.questions[0].kind, 'driver-undivided');
  assert.match(registered.openQuestions.questions[0].question, /^harbor\.debt \(moved by 2 Events\) is one number/u);
  // Dividing it the light way: two parts opened under it, with guessed states, in one values call.
  const divided = await ok('life_values_record', { requestId: 'v2', previousModelHash: registered.modelHash, holder: 'writer', reason: 'What the debt is made of.',
    values: [{ processId: 'harbor.debt.salt', process: { label: 'Debt for salt', unit: 'pounds', parent: 'harbor.debt' }, points: [{ time: 1840, value: 12, tag: 'inferred' }, { time: 1847, value: 30, tag: 'inferred' }] },
      { processId: 'harbor.debt.boats', process: { label: 'Debt on the boats', unit: 'pounds', parent: 'harbor.debt' }, points: [{ time: 1840, value: 8, tag: 'inferred' }, { time: 1847, value: 25, tag: 'inferred' }] }] });
  const after = await ok('life_model_questions', { modelHash: divided.modelHash });
  assert.equal(after.questions.some((item) => item.kind === 'driver-undivided'), false, 'the debt now has parts beneath it');
});
