// What a saved work holds, counted for whoever comes back to it (src/work-holds.mjs): every line is a count from the
// model and its graph, in any mode, and life_model_questions returns it ahead of what the model asks.
import assert from 'node:assert/strict';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { takenFurther } from './helpers/taken-further.mjs';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { countDriversShown, DRIVER_SHOWINGS, modelQuestions } from '../src/model-questions.mjs';
import { workHolds, WORK_HOLDS_SCHEMA } from '../src/work-holds.mjs';
import { answerAreas } from './areas-helper.mjs';

const SERVER = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'server.ts');
const span = (start, end = start + 0.1) => ({ start, end });
const node = (node_id) => ({ kind: 'node', node_id });
const event = (anchor_id) => ({ kind: 'anchor', anchor_kind: 'event', anchor_id });

// An engine with two parts, one of them moved by three Events and still one number; a funding gap nothing stands above
// or beneath; a number no Event moves; and one person with a process of her own.
const engineModel = () => ({
  time_unit: 'year', laws: [], dependencies: [],
  processes: [{ id: 'engine.state' }, { id: 'engine.mill' }, { id: 'engine.store' }, { id: 'venture.gap' }, { id: 'world.rate' },
    { id: 'person.ana.work', subject: 'person.ana' }],
  decomposition: [{ id: 'd1', parent: 'engine.state', child: 'engine.mill' }, { id: 'd2', parent: 'engine.state', child: 'engine.store' }],
  value_series: [
    { process_id: 'engine.state', holder: 'writer', points: [{ time: 1843, value: 0 }, { time: 1846, value: 0.3 }, { time: 1862, value: 1 }] },
    { process_id: 'engine.mill', holder: 'writer', points: [1843, 1844, 1845, 1846, 1847, 1848, 1849, 1850, 1851, 1852].map((time) => ({ time, value: 0.1 })) },
    { process_id: 'engine.store', holder: 'writer', points: [{ time: 1853, value: 0 }] },
    { process_id: 'venture.gap', holder: 'writer', points: [{ time: 1844, value: 1420 }, { time: 1845, value: 0 }] },
    { process_id: 'person.ana.work', holder: 'writer', points: [{ time: 1843, value: 0.5 }] },
  ],
  meaning_model: {
    referents: [{ id: 'person.ana', boundary: 'Ana Berg, an engineer', lifecycle_event_id: 'ana.life' }],
    events: [{ id: 'ana.life', boundary: 'Ana\'s life', interval: span(1815, 1852), participants: { subject: 'person.ana' } },
      { id: 'ana.life.is.work', boundary: 'Ana\'s work', interval: span(1815, 1852) },
      { id: 'e1', boundary: 'The first axis is cut', interval: span(1845), process_ids: ['engine.mill', 'venture.gap', 'person.ana.work'] },
      { id: 'e2', boundary: 'The axis is tried', interval: span(1846.3), process_ids: ['engine.mill', 'venture.gap'] },
      { id: 'e3', boundary: 'The gear goes in', interval: span(1849.4), levels: [{ process_id: 'engine.mill', level: 'mean', value: 0.6 }] },
      { id: 'e4', boundary: 'The store runs with the mill', interval: span(1862.4), process_ids: ['engine.store'] }],
    event_relations: [{ kind: 'contains', source_event_id: 'ana.life', target_event_id: 'ana.life.is.work' }],
    normalized_cuts: [
      { id: 'cut.trial', parent_event_id: 'e2', answers: [{ key: 'works', weight: 0.45 }, { key: 'springs', weight: 0.4 }, { key: 'jams', weight: 0.15 }, { key: 'remainder', weight: 0 }] },
      { id: 'cut.shown', parent_event_id: 'e3', answers: [{ key: 'shown', weight: 0.5 }, { key: 'unnamed', weight: 0.3 }, { key: 'not_shown', weight: 0.2 }] }],
    concepts: [],
  },
});

// Two parts of a text: one that tells a morning in thirty words, one that tells sixteen years in six.
const engineView = () => {
  const said = (count) => Array.from({ length: count }, (_, index) => `word${index}`).join(' ');
  return {
    nodes: [{ id: 'book', role: 'document_root', title: 'The Engine' },
      { id: 'ch.1', role: 'story_passage', node_type: 'document.part.chapter', title: 'One: The Trial', text: 'One: The Trial', render: 'heading' },
      { id: 'ch.2', role: 'story_passage', node_type: 'document.part.chapter', title: 'Two: Afterwards', text: 'Two: Afterwards', render: 'heading' },
      { id: 'p1', role: 'story_passage', node_type: 'document.passage', text: said(20), render: 'include' },
      { id: 'p2', role: 'story_passage', node_type: 'document.passage', text: said(10), render: 'include' },
      { id: 'p3', role: 'story_passage', node_type: 'document.passage', text: said(6), render: 'include' },
      { id: 'p4', role: 'story_passage', node_type: 'document.passage', text: said(4), render: 'include' },
      { id: 'draw.1', node_type: 'direction_draw', text: JSON.stringify({ cutId: 'cut.trial', realized: 'works' }) },
      { id: 'draw.2', node_type: 'direction_draw', text: JSON.stringify({ cutId: 'cut.shown', realized: 'not_shown' }) },
      { id: 'n1', role: 'externalized_reflection', node_type: 'understanding.decision', text: 'The ledger.' },
      { id: 'n2', role: 'externalized_reflection', node_type: 'understanding.insight', text: 'The money.' }],
    edges: [
      { family: 'structural', relation: 'contains', source: node('book'), target: node('ch.1'), order: 0 },
      { family: 'structural', relation: 'contains', source: node('book'), target: node('ch.2'), order: 1 },
      { family: 'structural', relation: 'contains', source: node('ch.1'), target: node('p2'), order: 1 },
      { family: 'structural', relation: 'contains', source: node('ch.1'), target: node('p1'), order: 0 },
      { family: 'structural', relation: 'contains', source: node('ch.2'), target: node('p3'), order: 0 },
      { family: 'structural', relation: 'contains', source: node('ch.2'), target: node('p4'), order: 1 },
      { family: 'grounding', relation: 'renders', source: node('p1'), target: event('e2') },
      { family: 'grounding', relation: 'renders', source: node('p2'), target: event('e2') },
      { family: 'grounding', relation: 'renders', source: node('p3'), target: event('e2') },
      { family: 'grounding', relation: 'renders', source: node('p3'), target: event('e4') }],
  };
};

test('the world is counted from the model alone: the tree, what the Events move that is still one number, the values, and what depends on what', () => {
  const holds = workHolds(engineModel());
  assert.equal(holds.schema, WORK_HOLDS_SCHEMA);
  assert.match(holds.about, /Nobody has read or judged the work\. The purpose is exploration/u);
  assert.deepEqual(holds.world, [
    '6 processes: 1 belong to one of 1 person, 5 to the world they act in.',
    '2 stand under another; the deepest is 1 level down (4, 2 from the top).',
    '  engine.state: 2 parts (engine.mill, engine.store)',
    'Parts of the world that the Events keep moving and that are still one number: engine.mill (3 Events).',
    'Processes of the world with nothing above or beneath them that the Events keep moving: venture.gap (2 Events).',
    'Processes of the world that no Event moves: engine.state, world.rate.',
    '17 dated values. Half the processes have 1.5 or fewer; 3 have one or two, 1 have none, 1 have ten or more.',
    'Processes of the world with three values or fewer over their whole span: world.rate (0), engine.store (1), venture.gap (2), engine.state (3).',
    'Nothing in the model depends on anything else: no laws, no dependencies between processes, no concepts.',
    'Every value has one holder (writer): no one is recorded as holding a different number.',
  ]);
  assert.deepEqual({ underAnother: holds.counts.underAnother, deepest: holds.counts.deepest, values: holds.counts.values, holders: holds.counts.holders },
    { underAnother: 2, deepest: 1, values: 17, holders: 1 });
  // Without a graph nothing is said of draws, text or notes; without a passage written here, nothing of the session.
  for (const key of ['decisions', 'text', 'notes', 'session']) assert.equal(key in holds, false, key);
  // A model with nothing in it has nothing to count.
  assert.equal(workHolds({ processes: [] }), null);
});

test('a process belongs to the person it is recorded as being about, whatever its id begins with', () => {
  const model = engineModel(); const before = workHolds(model).counts;
  // As life_values_record stores process.subject: on the scale.
  model.processes.push({ id: 'debt', scale: { subject_referent_id: 'person.ana' } });
  const { counts } = workHolds(model);
  assert.deepEqual([counts.ofPeople, counts.ofWorld], [before.ofPeople + 1, before.ofWorld]);
});

test('an answer to the review of areas is not counted among the concepts', () => {
  const model = engineModel();
  model.meaning_model.concepts = [{ id: 'breadth.area.places', label: 'Looked at: places', provenance: ['sketch: answered', 'breadth-candidate:area:places', 'breadth-answer:not_modeled'] }, { id: 'concept.engine', label: 'An engine', provenance: ['sketch: named'] }];
  assert.equal(workHolds(model).counts.concepts, 1);
});

test('a model with no people and no tree says so in the same words, for any mode', () => {
  const model = engineModel();
  model.meaning_model.referents = []; model.decomposition = [];
  model.processes = model.processes.filter((process) => !process.subject);
  model.laws = [{ id: 'law.1' }]; model.dependencies = [{ id: 'dep.1' }, { id: 'dep.2' }];
  model.value_series.push({ process_id: 'world.rate', holder: 'a bank', points: [{ time: 1847, value: 8 }] });
  const { world } = workHolds(model);
  assert.equal(world[0], '5 processes.');
  assert.equal(world[1], 'None stands under another: every process is one number, with no parts.');
  assert.match(world[2], /^Processes with nothing above or beneath them that the Events keep moving: engine\.mill \(3 Events\), venture\.gap \(2 Events\)\.$/u);
  assert.ok(world.includes('1 law, 2 dependencies between processes, 0 concepts.'));
  assert.ok(world.includes('2 holders have values (a bank, writer).'));
});

test('with the graph: how the draws fell, each part of the text against the time it tells, and what the notes left open', () => {
  const holds = workHolds(engineModel(), engineView());
  assert.deepEqual(holds.decisions, ['2 draws recorded. 1 came up on the answer weighted likeliest (a tie counts), 1 on an answer weighted 0.2 or less.']);
  assert.deepEqual(holds.text, [
    '4 passages, 40 words, in 2 parts. Each part against the time it tells:',
    '  One: The Trial: 30 words, 1 Event, 1846.3 to 1846.4, under a year',
    '  Two: Afterwards: 10 words, 2 Events, 1846.3 to 1862.5, 1 words a year',
    '1 passage is linked to no Event of the model.',
    'If the text says anything about how it was made, these counts are what it can be checked against.',
  ]);
  assert.deepEqual(holds.notes, ['2 thoughts recorded. None is recorded as a question, hypothesis, prediction or tension, so a re-entry read finds nothing left open.']);
  const view = engineView();
  view.nodes.push({ id: 'n3', role: 'externalized_reflection', node_type: 'understanding.question', text: 'Who pays?' });
  assert.match(workHolds(engineModel(), view).notes[0], /^3 thoughts recorded\. 1 is recorded as looking ahead/u);
});

test('a passage that was split counts as what it was split into, not as the text it had', () => {
  const view = engineView();
  const under = (parentId, id, order, count, eventId) => {
    view.nodes.push({ id, role: 'story_passage', node_type: 'document.passage', text: Array.from({ length: count }, (_, index) => `word${index}`).join(' '), render: 'include' });
    view.edges.push({ family: 'structural', relation: 'contains', source: node(parentId), target: node(id), order }, { family: 'grounding', relation: 'renders', source: node(id), target: event(eventId) });
  };
  // The 20 words of p1 are now 12, in three passages: it was split in two, and its second half was split again. Each
  // of the two stays as the hidden container of its parts, with the text and the links it had.
  under('p1', 'p1.a', 0, 5, 'e2'); under('p1', 'p1.b', 1, 15, 'e2'); under('p1.b', 'p1.b.a', 0, 4, 'e2'); under('p1.b', 'p1.b.b', 1, 3, 'e4');
  for (const id of ['p1', 'p1.b']) view.nodes.find((item) => item.id === id).render = 'exclude';
  const holds = workHolds(engineModel(), view);
  assert.deepEqual(holds.text.slice(0, 3), [
    '6 passages, 32 words, in 2 parts. Each part against the time it tells:',
    '  One: The Trial: 22 words, 2 Events, 1846.3 to 1862.5, 1 words a year',
    '  Two: Afterwards: 10 words, 2 Events, 1846.3 to 1862.5, 1 words a year',
  ]);
  assert.deepEqual({ passages: holds.counts.passages, words: holds.counts.words, textParts: holds.counts.textParts }, { passages: 6, words: 32, textParts: 2 });
});

test('what this server process did is given only once it has written passages', () => {
  assert.equal('session' in workHolds(engineModel(), null, { session: { passageWrites: 0, momentReads: 4 } }), false);
  const holds = workHolds(engineModel(), null, { session: { passageWrites: 31, momentReads: 3 } });
  assert.deepEqual(holds.session, ['Since this server started: 31 passage writes; the model was read at the moment of a scene 3 times (life_model_questions with at and moment).']);
});

const unknown = { kind: 'unknown' };
const provenance = ['work-holds test'];
const harborModel = () => ({
  schema: 'life-sim-rust-model/v1', id: 'work-holds-harbor', time_unit: 'year', laws: [], initial_claims: [], decomposition: [], dependencies: [],
  processes: [{ id: 'harbor.debt', value_type: { kind: 'scalar', bounds: { minimum: 0, maximum: 100 } }, initial_value: { kind: 'scalar', value: 40 },
    unit: 'pounds', update_mode: 'observed', reference_frame: 'harbor', scale: { semantic_role: 'debt' }, support: ['work-holds test'], uncertainty: unknown,
    axes: [], access_scopes: [], provenance }],
  revision: { number: 0, previous_model_hash: null, provenance, reason: 'A harbor.' },
  meaning_model: {
    schema: 'life-sim-rust-meaning-model/v1', referents: [],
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

test('through the real server, in the default mode and with storytelling: life_model_questions begins with what the saved work holds, and counts this process\'s writes and moment reads', async (t) => {
  for (const addons of ['', 'storytelling']) {
    const client = new Client({ name: 'work-holds-test', version: '1' });
    const env = { ...process.env, MEANING_MODEL_ADDONS: addons };
    for (const key of ['LIFE_SIM_STATE_FILE', 'MEANING_MODEL_SURFACE', 'MEANING_MODEL_INSTRUCTIONS', 'MEANING_MODEL_SIMPLE']) delete env[key];
    await client.connect(new StdioClientTransport({ command: process.execPath, args: [SERVER], env, stderr: 'ignore' }));
    t.after(() => client.close());
    const ok = async (name, args) => {
      const result = await client.callTool({ name, arguments: args });
      assert.ok(!result.isError, `${name} failed: ${JSON.stringify(result.content)}`);
      return result.structuredContent;
    };
    const { modelHash } = await ok('life_model_register', { requestId: 'reg', model: harborModel() });
    // The model alone: the world is counted, and nothing is said of a text or a session.
    const alone = await ok('life_model_questions', { modelHash });
    assert.equal(Object.keys(alone)[0], 'holds', 'what the work holds comes before what is asked of it');
    assert.equal(alone.holds.world[0], '1 process.');
    assert.equal('text' in alone.holds, false); assert.equal('session' in alone.holds, false);
    // The first passages of a text wait for the review of areas, in every mode (areas.mjs): each area looked at and
    // answered.
    const reviewed = await answerAreas(ok, { modelHash });
    // A passage is written, the moment is read once, and the same read now tells both.
    const written = await ok('life_passage_write', { requestId: 'write', modelHash: reviewed.modelHash, holder: 'writer', document: { id: 'doc.ledger', title: 'Winter Ledger', evidence: 'fictional_canon' },
      part: { id: 'ch.1', title: 'Chapter 1', kind: 'chapter' }, passages: [{ id: 'ch.1.p1', text: 'The factor laid his thumb on the column of salt debts.', tells: ['ev.ledger'] }] });
    const moment = await ok('life_model_questions', { modelHash: reviewed.modelHash, graphHash: written.graphHash, accessScopes: ['author'], at: 1846, moment: true });
    assert.equal('holds' in moment, false, 'the read of a moment stays compact');
    const back = await ok('life_model_questions', { modelHash: reviewed.modelHash, graphHash: written.graphHash, accessScopes: ['author'] });
    assert.equal(back.holds.text[0], '1 passage, 11 words, in 1 part. Each part against the time it tells:');
    assert.match(back.holds.text[1], /^ {2}Chapter 1: 11 words, 1 Event, 1846 to 1846\.1, under a year$/u);
    assert.deepEqual(back.holds.session, ['Since this server started: 1 passage write; the model was read at the moment of a scene 1 time (life_model_questions with at and moment).']);
    const next = await ok('life_events_record', { requestId: 'e', previousModelHash: reviewed.modelHash, holder: 'writer',
      events: [{ id: 'ev.audit', label: 'The spring audit', start: 1847, end: 1847.1, moves: [{ process: 'harbor.debt', after: 55 }] }] });
    assert.match(next.openQuestions.more, /what the saved work holds: counts of where the world has been visited and where not/u);
    assert.equal('holds' in next, false, 'a model begun in this process is not told what it has just been given');
  }
});

// The question about a driver nobody has opened (model-questions.mjs) reads the same tree: a part counts as much as a
// process at the top, and in the replies to writes a driver is named a few times and then left to the full read.
test('a part that the Events keep moving is named as the next place to open, so the tree can grow past one level', () => {
  const asked = modelQuestions(engineModel(), { limit: 8 }).questions.find((item) => item.kind === 'driver-undivided');
  assert.deepEqual(asked.processes, ['engine.mill', 'venture.gap'], 'the part moved by three Events first, then the process with nothing above it; not engine.state, which has parts');
  assert.match(asked.question, /^engine\.mill \(moved by 3 Events\), venture\.gap \(moved by 2 Events\) are single numbers that your Events keep moving, with nothing beneath them/u);
  assert.match(asked.question, /parent: "engine\.mill"/u);
});

test('in the replies to writes a driver is named a few times, the least named first, and then left to the full read', () => {
  const model = engineModel();
  for (const id of ['a.one', 'a.two', 'a.three']) {
    model.processes.push({ id });
    model.meaning_model.events.push({ id: `${id}.x`, boundary: 'x', interval: span(1850), process_ids: [id] }, { id: `${id}.y`, boundary: 'y', interval: span(1851), process_ids: [id] });
  }
  const shown = new Map();
  const named = () => {
    const { questions } = modelQuestions(model, { limit: 8, shown });
    countDriversShown(questions, shown);
    return questions.find((item) => item.kind === 'driver-undivided')?.processes ?? null;
  };
  // Five drivers, three names a reply: the two not yet named come first in the second reply.
  assert.deepEqual(named(), ['engine.mill', 'a.one', 'a.three']);
  assert.deepEqual(named(), ['a.two', 'venture.gap', 'engine.mill']);
  const replies = [named(), named(), named(), named()];
  assert.equal(DRIVER_SHOWINGS, 3);
  assert.deepEqual([...shown.values()].sort(), [3, 3, 3, 3, 3], 'each was named three times');
  assert.deepEqual(replies.at(-1), null, 'and then the replies stop naming them');
  assert.equal(named(), null);
  // The full read still names them all, the most moved first.
  const full = modelQuestions(model, { limit: 8 }).questions.find((item) => item.kind === 'driver-undivided');
  assert.match(full.question, /^engine\.mill \(moved by 3 Events\), a\.one \(moved by 2 Events\), a\.three \(moved by 2 Events\), and 2 more,/u);
});

test('through the real server: a process that starts on saved work says what it holds in its first reply to a write, once', async (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'work-holds-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const start = async () => {
    const client = new Client({ name: 'work-holds-return', version: '1' });
    const env = { ...process.env, MEANING_MODEL_ADDONS: '', LIFE_SIM_STATE_FILE: join(directory, 'state.sqlite') };
    for (const key of ['MEANING_MODEL_SURFACE', 'MEANING_MODEL_INSTRUCTIONS', 'MEANING_MODEL_SIMPLE']) delete env[key];
    await client.connect(new StdioClientTransport({ command: process.execPath, args: [SERVER], env, stderr: 'ignore' }));
    const ok = async (name, args) => {
      const result = await client.callTool({ name, arguments: args });
      assert.ok(!result.isError, `${name} failed: ${JSON.stringify(result.content)}`);
      return result.structuredContent;
    };
    return { ok, close: () => client.close() };
  };
  const happens = (id, start, after) => ({ id, label: `The ${id} count`, start, end: start + 0.1, moves: [{ process: 'harbor.debt', after }] });
  const first = await start();
  t.after(() => first.close().catch(() => {}));
  let { modelHash } = await first.ok('life_model_register', { requestId: 'reg', model: harborModel() });
  for (const [index, id] of ['ev.spring', 'ev.summer'].entries()) {
    const written = await first.ok('life_events_record', { requestId: id, previousModelHash: modelHash, holder: 'writer', events: [happens(id, 1847 + index, 50 + index)] });
    assert.equal('holds' in written, false, 'the process that made the work is not told what it holds');
    modelHash = written.modelHash;
  }
  await first.close();
  // Another process opens the same store: its first reply about the model says what was there.
  const second = await start();
  t.after(() => second.close().catch(() => {}));
  const back = await second.ok('life_events_record', { requestId: 'ev.autumn', previousModelHash: modelHash, holder: 'writer', events: [happens('ev.autumn', 1849, 60)] });
  assert.equal(back.holds.schema, WORK_HOLDS_SCHEMA);
  assert.equal(back.holds.world[0], '1 process.');
  assert.match(back.holds.world.join(' '), /Processes with nothing above or beneath them that the Events keep moving: harbor\.debt \(4 Events\)\./u);
  assert.match(back.holds.more, /^Given once, on your return to this work\. life_model_questions returns it whenever asked/u);
  const again = await second.ok('life_events_record', { requestId: 'ev.winter', previousModelHash: back.modelHash, holder: 'writer', events: [happens('ev.winter', 1850, 62)] });
  assert.equal('holds' in again, false, 'once');
});

// Whichever write comes first on return carries it: a writer who comes back to a text may write a passage, a note or a
// value before it changes anything else, and each of those replies is built by a different tool.
test('through the real server: on return the first write of any kind says what the work holds, a passage, a note or a value, and a full read first makes it unnecessary', async (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'work-holds-any-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const start = async () => {
    const client = new Client({ name: 'work-holds-any', version: '1' });
    const env = { ...process.env, MEANING_MODEL_ADDONS: '', LIFE_SIM_STATE_FILE: join(directory, 'state.sqlite') };
    for (const key of ['MEANING_MODEL_SURFACE', 'MEANING_MODEL_INSTRUCTIONS', 'MEANING_MODEL_SIMPLE']) delete env[key];
    await client.connect(new StdioClientTransport({ command: process.execPath, args: [SERVER], env, stderr: 'ignore' }));
    t.after(() => client.close().catch(() => {}));
    const call = async (name, args) => {
      const result = await client.callTool({ name, arguments: args });
      assert.ok(!result.isError, `${name} failed: ${JSON.stringify(result.content)}`);
      return result;
    };
    return { call, raw: (name, args) => client.callTool({ name, arguments: args }), ok: async (name, args) => (await call(name, args)).structuredContent, close: () => client.close() };
  };
  const passage = (id, graphHash) => ({ requestId: id, graphHash, holder: 'writer', part: { id: 'ch.1' }, passages: [{ id, text: `The factor turned to the page for ${id}.`, tells: ['ev.ledger'] }] });
  const note = (id, graphHash) => ({ requestId: id, graphHash, holder: 'writer', notes: [{ nodeId: id, kind: 'observation', text: 'The debt is the whole of the harbor so far.',
    about: [{ record: 'process:harbor.debt', at: 1848.41, relation: 'questions', why: 'Nothing else is modeled.' }] }] });
  const value = (id, previousModelHash, amount) => ({ requestId: id, previousModelHash, holder: 'writer', reason: 'A later count of the debt.',
    values: [{ processId: 'harbor.debt', points: [{ time: 1848 + amount / 100, value: amount, tag: 'inferred' }] }] });
  const given = (reply, what) => {
    assert.equal(reply.holds?.schema, WORK_HOLDS_SCHEMA, `${what} says what the work holds`);
    assert.equal(reply.holds.world[0], '4 processes.');
    assert.match(reply.holds.more, /^Given once, on your return to this work\. life_model_questions returns it whenever asked and, with graphHash, adds the draws, the notes and each part of a text against the time it tells\.$/u);
  };

  // The process that makes the work: a model, two revisions of it, and a text. None of its replies says what it holds.
  const maker = await start();
  // A first chapter waits for an addition to the model's tree of processes in answer to its checklist
  // (checklist-hold.mjs): a whole opened with its parts under the debt. The causes of the one thing that happens are
  // read too.
  const harbor = harborModel();
  harbor.meaning_model.events.push({ ...harbor.meaning_model.events[1], id: 'ev.catch', boundary: 'The herring catch fails', description: 'A third of the expected tonnage is landed.', interval: { start: 1845.7, end: 1845.9 }, process_ids: [] });
  harbor.meaning_model.event_relations.push({ ...harbor.meaning_model.event_relations[0], id: 'world.contains.catch', target_event_id: 'ev.catch' });
  let { modelHash } = await maker.ok('life_model_register', { requestId: 'reg', model: harbor });
  for (const amount of [41, 42]) {
    const moved = await maker.ok('life_values_record', value(`v.first.${amount}`, modelHash, amount));
    assert.equal('holds' in moved, false);
    modelHash = moved.modelHash;
  }
  modelHash = (await maker.ok('life_values_record', takenFurther(modelHash, 'household', { under: 'harbor.debt', times: [1846, 1848] }))).modelHash;
  modelHash = (await maker.ok('life_cause_record', { requestId: 'why', previousModelHash: modelHash, holder: 'writer', tag: 'sketch', reason: 'Why the debts outran the catch.',
    questions: [{ outcomeEventId: 'ev.ledger', contrast: 'rather than the debts being covered', measure: 'probability', actual: 0.9,
      causes: [{ eventId: 'ev.catch', without: 0.3, reason: 'With a full catch the debts are paid down by spring.' }] }] })).modelHash;
  // And for the review of areas (areas.mjs): each area looked at once.
  modelHash = (await answerAreas(maker.ok, { modelHash, holder: 'writer' })).modelHash;
  const begun = await maker.ok('life_passage_write', { requestId: 'begin', modelHash, holder: 'writer', document: { id: 'doc.ledger', title: 'Winter Ledger', evidence: 'fictional_canon' },
    part: { id: 'ch.1', title: 'Chapter 1', kind: 'chapter' }, passages: [{ id: 'ch.1.p1', text: 'The factor laid his thumb on the column of salt debts.', tells: ['ev.ledger'] }] });
  assert.equal('holds' in begun, false, 'the process that made the work is not told what it holds');
  let graphHash = begun.graphHash;
  await maker.close();

  // Return, and the first thing sent is a passage. A round starts with the review of areas, in every mode
  // (round-hold.mjs): the text was here before this round began, so the passage waits until every area has been
  // looked at again, and the refusal says which and how.
  const textFirst = await start();
  const early = await textFirst.raw('life_passage_write', passage('ch.1.p2', graphHash));
  assert.equal(early.isError, true, 'a text that was here before the round waits for the review');
  assert.match(early.content[0].text, /^This text was here before this round began\. A round starts with the review of areas, and 5 areas have not been looked at in this round: Places, and where everything is; Things that are not people; The world beneath: what depends on what, and why; Your own thinking, where it can be read back; The text against the model, and the text's own lines\. /u);
  // The first area answered is then the first write on return, and its reply says what the work holds.
  let result = null;
  for (const key of ['places', 'things', 'world', 'thinking', 'text']) {
    const answered = await textFirst.call('life_breadth_record', { requestId: `again-${key}`, previousModelHash: modelHash, holder: 'writer', tag: 'sketch', candidate: `area:${key}`, answer: 'not_modeled',
      concept: { label: `Looked at again: ${key}` }, reason: 'Looked at again on return, and not followed in this small harbor.',
      ...(key === 'thinking' || key === 'text' ? { graph: { graphHash, accessScopes: ['author'] } } : {}) });
    result ??= answered;
    modelHash = answered.structuredContent.modelHash; graphHash = answered.structuredContent.graph?.graphHash ?? graphHash;
  }
  given(result.structuredContent, 'the first area answered on return');
  const sent = JSON.parse(result.content[0].text);
  assert.deepEqual(sent.holds, result.structuredContent.holds, 'the text of the result carries the same report as its structured value');
  assert.deepEqual(Object.keys(sent), Object.keys(result.structuredContent));
  // The passage is written then, and is not told again.
  const second = await textFirst.ok('life_passage_write', passage('ch.1.p2', graphHash));
  assert.equal('holds' in second, false, 'once');
  graphHash = second.graphHash;
  graphHash = (await textFirst.ok('life_passage_write', passage('ch.1.p3', graphHash))).graphHash;
  const laterValue = await textFirst.ok('life_values_record', value('v.text', modelHash, 43));
  assert.equal('holds' in laterValue, false, 'and not again when the model is written after the text');
  modelHash = laterValue.modelHash;
  await textFirst.close();

  // Return, and the first thing written is a note.
  const noteFirst = await start();
  const noted = await noteFirst.ok('life_understanding_record', note('note.return', graphHash));
  given(noted, 'the first note recorded on return');
  graphHash = noted.graphHash;
  assert.equal('holds' in await noteFirst.ok('life_values_record', value('v.note', modelHash, 45)), false, 'once');
  await noteFirst.close();

  // Return, and the first thing written is a value: this reply carries no open questions, and still says it.
  const valueFirst = await start();
  const heads = await valueFirst.ok('life_saved_work_list', {});
  modelHash = JSON.stringify(heads).match(/"modelHash":\s*"([0-9a-f]{64})"/u)[1];
  const counted = await valueFirst.ok('life_values_record', value('v.return', modelHash, 47));
  given(counted, 'the first value recorded on return');
  assert.equal('openQuestions' in counted, false);
  modelHash = counted.modelHash;
  assert.equal('holds' in await valueFirst.ok('life_values_record', value('v.again', modelHash, 49)), false, 'once');
  await valueFirst.close();

  // Return, and the work is read whole first: the read begins with what it holds, so the first write does not repeat it.
  const readFirst = await start();
  const listed = await readFirst.ok('life_saved_work_list', {});
  modelHash = JSON.stringify(listed).match(/"modelHash":\s*"([0-9a-f]{64})"/u)[1];
  const read = await readFirst.ok('life_model_questions', { modelHash });
  assert.equal(Object.keys(read)[0], 'holds');
  assert.equal('holds' in await readFirst.ok('life_values_record', value('v.read', modelHash, 51)), false, 'it has been given already');
  await readFirst.close();
});

test('through the real server: a history exported first on return is the history alone, and imports as it came', async (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'work-holds-export-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const start = async (file) => {
    const client = new Client({ name: 'work-holds-export', version: '1' });
    const env = { ...process.env, MEANING_MODEL_ADDONS: 'construction-archive', LIFE_SIM_STATE_FILE: join(directory, file) };
    for (const key of ['MEANING_MODEL_SURFACE', 'MEANING_MODEL_INSTRUCTIONS', 'MEANING_MODEL_SIMPLE']) delete env[key];
    await client.connect(new StdioClientTransport({ command: process.execPath, args: [SERVER], env, stderr: 'ignore' }));
    t.after(() => client.close().catch(() => {}));
    return { close: () => client.close(), ok: async (name, args) => {
      const result = await client.callTool({ name, arguments: args });
      assert.ok(!result.isError, `${name} failed: ${JSON.stringify(result.content)}`);
      return result.structuredContent;
    } };
  };
  const note = (nodeId, of) => ({ requestId: nodeId, ...of, holder: 'writer', notes: [{ nodeId, kind: 'observation', text: 'The debt is the whole of the harbor so far.', about: [{ record: 'process:harbor.debt' }] }] });
  const maker = await start('here.sqlite');
  let { modelHash } = await maker.ok('life_model_register', { requestId: 'reg', model: harborModel() });
  for (const value of [41, 42]) ({ modelHash } = await maker.ok('life_values_record', { requestId: `v.${value}`, previousModelHash: modelHash, holder: 'writer', reason: 'A later count of the debt.', values: [{ processId: 'harbor.debt', points: [{ time: 1848 + value / 100, value, tag: 'inferred' }] }] }));
  const { graphHash } = await maker.ok('life_understanding_record', note('note.1', { modelHash }));
  await maker.close();
  const back = await start('here.sqlite');
  const history = await back.ok('life_construction_export', { graphHash, accessScopes: ['author'] });
  assert.equal('holds' in history, false);
  assert.equal((await back.ok('life_understanding_record', note('note.2', { graphHash }))).holds?.schema, WORK_HOLDS_SCHEMA, 'the first write that can carry the report does');
  assert.equal((await (await start('elsewhere.sqlite')).ok('life_construction_import', { requestId: 'moved', history })).verified, true);
});
