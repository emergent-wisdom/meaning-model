// Notes and text in one graph, whichever comes first: a document is started in the graph that already holds the
// notes, a draw is filed under the one document of a graph that also holds notes, and a read of a moment leaves out
// what someone in the story thinks only later. All three are in the tools every mode uses.
import assert from 'node:assert/strict';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { takenFurther } from './helpers/taken-further.mjs';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { fictionalAuthorModel } from './storytelling-author-model-fixture.mjs';
import { worldStagesFor } from './world-process-fixture.mjs';
import { recordWholeLife } from './whole-life-fixture.mjs';
import { answerAreas } from './areas-helper.mjs';

const SERVER = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'server.ts');

async function connect(t, addons = '') {
  const client = new Client({ name: 'one-graph-test', version: '1' });
  const env = { ...process.env, MEANING_MODEL_ADDONS: addons };
  for (const key of ['LIFE_SIM_STATE_FILE', 'MEANING_MODEL_SURFACE', 'MEANING_MODEL_INSTRUCTIONS', 'MEANING_MODEL_SIMPLE']) delete env[key];
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [SERVER], env, stderr: 'ignore' }));
  t.after(() => client.close());
  const call = (name, args) => client.callTool({ name, arguments: args });
  const ok = async (name, args) => {
    const result = await call(name, args);
    assert.ok(!result.isError, `${name} failed: ${JSON.stringify(result.content)}`);
    return result.structuredContent;
  };
  return { call, ok };
}

const unknown = { kind: 'unknown' };
const provenance = ['one-graph test'];
const event = (id, boundary, start, end, extra = {}) => ({ id, boundary, description: boundary, interval: { start, end }, participants: {}, process_ids: [],
  observation_process_ids: [], region: null, substrate: null, provenance, ...extra });
const model = (id) => ({
  schema: 'life-sim-rust-model/v1', id, time_unit: 'year', laws: [], initial_claims: [], decomposition: [], dependencies: [],
  processes: [{ id: 'harbor.debt', value_type: { kind: 'scalar', bounds: { minimum: 0, maximum: 100 } }, initial_value: { kind: 'scalar', value: 40 },
    unit: 'pounds', update_mode: 'observed', reference_frame: 'harbor', scale: { semantic_role: 'debt' }, support: ['one-graph test'], uncertainty: unknown,
    axes: [], access_scopes: [], provenance }],
  revision: { number: 0, previous_model_hash: null, provenance, reason: 'A harbor and its factor.' },
  meaning_model: {
    schema: 'life-sim-rust-meaning-model/v1',
    referents: [
      { id: 'referent.factor', boundary: 'The harbor factor', continuity_criterion: 'One man', lifecycle_event_id: 'event.factor.life', interval: null, authority: null, uncertainty: unknown, provenance },
      { id: 'author', boundary: 'The modeled author.', continuity_criterion: 'One person.', lifecycle_event_id: null, interval: null, authority: null, uncertainty: unknown, provenance },
    ],
    events: [
      event('event.world', 'The accepted world', 1800, 1900),
      event('event.factor.life', 'The factor from birth to death', 1805, 1880, { participants: { subject: 'referent.factor' } }),
      event('ev.ledger', 'The factor checks the winter ledger', 1846, 1846.1, { participants: { subject: 'referent.factor' }, process_ids: ['harbor.debt'] }),
    ],
    event_referent_bindings: [],
    event_relations: [
      { id: 'world.contains.life', kind: 'contains', source_event_id: 'event.world', target_event_id: 'event.factor.life', description: null, authority: null, uncertainty: unknown, provenance },
      { id: 'life.contains.ledger', kind: 'contains', source_event_id: 'event.factor.life', target_event_id: 'ev.ledger', description: null, authority: null, uncertainty: unknown, provenance },
    ],
    normalized_cuts: [], context_roots: [{ event_id: 'event.world', kind: 'accepted_world', provenance }],
    concepts: [], abstract_cuts: [], abstract_relations: [], encapsulation_cuts: [], physical_cuts: [], realizations: [],
  },
});
const document = { id: 'doc.ledger', title: 'Winter Ledger', evidence: 'fictional_canon' };
const firstNote = (extra) => ({ holder: 'writer', notes: [{ nodeId: 'n.plan', kind: 'hypothesis', text: 'The factor will call in the debts before spring.',
  about: [{ record: 'event:ev.ledger', why: 'the ledger is where he learns it' }] }], ...extra });
const firstPassage = { part: { id: 'ch.1', title: 'Chapter 1', kind: 'chapter' },
  passages: [{ id: 'ch.1.p1', text: 'The factor laid his thumb on the column of salt debts.', tells: ['ev.ledger'], inspiredBy: ['n.plan'] }] };
const heads = async (ok) => (await ok('life_saved_work_list', { accessScopes: ['author'] })).heads;

test('a document is started in the graph that already holds the notes, and a second start of it changes nothing', async (t) => {
  const { call, ok } = await connect(t);
  const { modelHash } = await ok('life_model_register', { requestId: 'reg', model: model('one-graph-start') });
  const noted = await ok('life_understanding_record', firstNote({ requestId: 'note', modelHash }));
  const started = await ok('life_passage_write', { requestId: 'start', graphHash: noted.graphHash, accessScopes: ['author'], holder: 'writer', document, passages: [] });
  assert.equal(started.started, true);
  assert.equal(started.document, 'doc.ledger');
  assert.equal(started.modelHash, modelHash);
  assert.notEqual(started.graphHash, noted.graphHash, 'the document root is a new revision of the same graph');
  const again = await ok('life_passage_write', { requestId: 'start-again', graphHash: noted.graphHash, accessScopes: ['author'], holder: 'writer', document, passages: [] });
  assert.equal(again.started, false, 'a document that is there already is not started twice');
  assert.equal(again.graphHash, started.graphHash, 'an earlier revision of the graph reaches its newest head');
  const retried = await ok('life_passage_write', { requestId: 'start', graphHash: noted.graphHash, accessScopes: ['author'], holder: 'writer', document, passages: [] });
  assert.equal(retried.graphHash, started.graphHash, 'the same request again returns what it wrote');
  // The first passages of a text wait for the review of areas, in every mode (areas.mjs): answered in the same graph.
  const reviewed = await answerAreas(ok, { modelHash, graph: { graphHash: started.graphHash, accessScopes: ['author'] } });
  const written = await ok('life_passage_write', { requestId: 'write', graphHash: reviewed.graphHash, accessScopes: ['author'], holder: 'writer', ...firstPassage });
  assert.equal(written.leftOut, undefined, 'the passage links to the note recorded before the document was started');
  const listed = await heads(ok);
  assert.equal(listed.length, 1, 'notes and text are one graph');
  assert.equal(listed[0].graphId, 'understanding.one-graph-start');
  // Neither modelHash nor graphHash, or no document: still refused, with the two ways named.
  const neither = await call('life_passage_write', { requestId: 'none', graphHash: started.graphHash, accessScopes: ['author'], holder: 'writer', passages: [] });
  assert.equal(neither.isError, true);
  assert.match(JSON.stringify(neither.content), /with graphHash in the graph that already holds your notes, with modelHash in a new graph/u);
});

test('with the author required, a writer who thinks first still gets author and text into the graph of the notes', async (t) => {
  const { call, ok } = await connect(t, 'storytelling,author');
  const registered = await ok('life_model_register', { requestId: 'reg', model: model('one-graph-author') });
  // A first chapter also waits for the model to be taken further (checklist-hold.mjs): a whole opened with its parts.
  const further = await ok('life_values_record', takenFurther(registered.modelHash, 'household', { under: 'harbor.debt', times: [1846, 1848] }));
  // The author is in the model as a whole life before anything is noted or written: text waits for that.
  const { personId: author, modelHash } = await recordWholeLife(ok, { previousModelHash: further.modelHash });
  // What is noted first is a thought of the author's, tied to an Event of their life as well as to the story: the
  // first chapter waits for such a thought that it draws on (author-thought.mjs), and this is the one.
  const plan = firstNote({ requestId: 'note', modelHash });
  plan.notes[0].about.push({ record: 'event:event.life.dismissed', relation: 'shaped_by', why: 'dismissed over a ledger themselves, they watch the factor\'s hands' });
  const noted = await ok('life_understanding_record', plan);
  // The author's record needs a document; before one is started the refusal says how to start it in this graph.
  const early = await call('life_story_author_record', { graphHash: noted.graphHash, requestId: 'voice-early', nodeId: 'w.voice', storyRootId: 'doc.ledger', authorId: 'writer',
    accessScopes: ['author'], kind: 'author_model', text: 'Author voice.', data: { ...fictionalAuthorModel(), modeledAuthorId: author } });
  assert.equal(early.isError, true);
  assert.match(JSON.stringify(early.content), /start it there with life_passage_write \(graphHash, document \{id, title\}, no passages\)/u);
  // Text sent before the author: nothing is written, the document is started in the graph of the notes, and the
  // refusal names the revision that holds it.
  const refused = await call('life_passage_write', { requestId: 'write', graphHash: noted.graphHash, accessScopes: ['author'], holder: 'writer', document, ...firstPassage });
  assert.equal(refused.isError, true);
  const named = /storyRootId doc\.ledger, graphHash ([a-f0-9]{64})/u.exec(JSON.stringify(refused.content));
  assert.ok(named, `the refusal names the document and a graph: ${JSON.stringify(refused.content)}`);
  assert.notEqual(named[1], noted.graphHash, 'the graph named is the one in which the document is now started');
  const voice = await ok('life_story_author_record', { graphHash: named[1], requestId: 'voice', nodeId: 'w.voice', storyRootId: 'doc.ledger', authorId: 'writer',
    accessScopes: ['author'], kind: 'author_model', text: 'Author voice.', data: { ...fictionalAuthorModel(), modeledAuthorId: author } });
  const [authorReader] = worldStagesFor({ routeEventId: 'ev.ledger', authorModelNodeId: 'w.voice', lifeModelHash: modelHash, authorPersonId: author });
  const stage = await ok('life_story_world_record', { graphHash: voice.graphHash, requestId: 'author-reader', nodeId: 'w.author', storyRootId: 'doc.ledger', authorId: 'writer',
    accessScopes: ['author'], summary: 'Author and reader stage.', world: authorReader });
  // In a story a first chapter waits for the review of areas as well (areas.mjs): each area looked at and answered.
  await answerAreas(ok, { modelHash, graph: { graphHash: stage.graphHash, accessScopes: ['author'] } });
  // The same passages again, with the hash the writer first had: they go to the newest head and are written.
  const written = await ok('life_passage_write', { requestId: 'write', graphHash: noted.graphHash, accessScopes: ['author'], holder: 'writer', document, ...firstPassage });
  assert.equal(written.leftOut, undefined, 'the passage links to the note recorded before any document existed');
  assert.match(written.world[0], /^author /u);
  assert.ok(stage.graphHash);
  const listed = await heads(ok);
  assert.equal(listed.length, 1, 'notes, author and text are one graph');
  // A start with no text in a graph whose author is recorded shows the author, not a request for one.
  const shown = await ok('life_passage_write', { requestId: 'show', graphHash: written.graphHash, accessScopes: ['author'], holder: 'writer', document, passages: [] });
  assert.equal(shown.started, false);
  assert.match(shown.author, /^author /u);
});

test('a draw with no rootId is filed under the one document of a graph that also holds notes', async (t) => {
  const { call, ok } = await connect(t);
  const base = await ok('life_model_register', { requestId: 'reg', model: model('one-graph-draw') });
  const series = { id: 'factor-answer', question: 'What does the factor do about the deficit?', unit: 'share of likelihood',
    answers: [{ key: 'callin', meaning: 'Calls the debts in.' }, { key: 'wait', meaning: 'Waits for spring.' }, { key: 'hide', meaning: 'Hides the ledger.' }] };
  const { modelHash } = await ok('life_series_record', { requestId: 'series', previousModelHash: base.modelHash, subject: 'referent.factor', series, reason: 'His options at the ledger.',
    readings: [{ start: 1846, end: 1846.1, why: 'At the ledger.', tag: 'inferred', weights: { callin: 0.5, wait: 0.3, hide: 0.2 } }] });
  const cutId = 'cut.series.factor-answer.1846-1846.1';
  const draw = (graphHash, nodeId, rootId) => call('life_direction_draw', { modelHash, cutId, seed: 'one-graph',
    record: { graphHash, requestId: nodeId, nodeId, ...(rootId ? { rootId } : {}), accessScopes: ['author'], reason: 'What he does.' } });
  // Notes only, held by two: there is no document, so the draw asks where it belongs.
  const noted = await ok('life_understanding_record', firstNote({ requestId: 'note', modelHash }));
  const second = await ok('life_understanding_record', { requestId: 'note-2', graphHash: noted.graphHash, accessScopes: ['author'], holder: 'referent.factor', clock: 'story_time',
    notes: [{ nodeId: 'n.silent', kind: 'decision', text: 'He decides to say nothing yet.', valueTime: 1846.05, about: [{ record: 'event:ev.ledger', why: 'at the ledger' }] }] });
  const nowhere = await draw(second.graphHash, 'draw.nowhere');
  assert.equal(nowhere.isError, true);
  assert.match(JSON.stringify(nowhere.content), /2 roots and no document/u);
  // One document beside the two note roots: the draw goes under the document.
  const started = await ok('life_passage_write', { requestId: 'start', graphHash: second.graphHash, accessScopes: ['author'], holder: 'writer', document, passages: [] });
  const filed = await draw(started.graphHash, 'draw.filed');
  assert.ok(!filed.isError, `a draw in a graph with one document needs no rootId: ${JSON.stringify(filed.content)}`);
  assert.equal(filed.structuredContent.recorded.documentRootId, 'doc.ledger');
  // Two documents: the draw asks which, naming the documents and not the note roots.
  const two = await ok('life_passage_write', { requestId: 'start-2', graphHash: filed.structuredContent.graphHash, accessScopes: ['author'], holder: 'writer',
    document: { id: 'doc.other', title: 'Another Book' }, passages: [] });
  const which = await draw(two.graphHash, 'draw.which');
  assert.equal(which.isError, true);
  assert.match(JSON.stringify(which.content), /2 documents \(doc\.ledger, doc\.other\)/u);
  const chosen = await draw(two.graphHash, 'draw.chosen', 'doc.other');
  assert.ok(!chosen.isError, JSON.stringify(chosen.content));
});

test('a read of a moment leaves out what someone in the story thinks only later', async (t) => {
  const { ok } = await connect(t);
  const { modelHash } = await ok('life_model_register', { requestId: 'reg', model: model('one-graph-moment') });
  const started = await ok('life_passage_write', { requestId: 'start', modelHash, holder: 'writer', document, passages: [] });
  // The writer's own note, on the authoring clock: it carries no world time and is shown at every moment.
  const own = await ok('life_understanding_record', firstNote({ requestId: 'note', graphHash: started.graphHash, accessScopes: ['author'] }));
  // What the factor thinks within the story, in world time: at the ledger, and looking back on it in 1870.
  const story = await ok('life_understanding_record', { requestId: 'story', graphHash: own.graphHash, accessScopes: ['author'], holder: 'referent.factor', clock: 'story_time',
    notes: [
      { nodeId: 'n.1846', kind: 'decision', text: 'He decides to say nothing yet.', valueTime: 1846.02, about: [{ record: 'event:ev.ledger', why: 'at the ledger' }] },
      { nodeId: 'n.1870', kind: 'decision', text: 'Dying, he decides the ledger of 1846 was forged by his brother.', valueTime: 1870, about: [{ record: 'event:ev.ledger', why: 'looking back on it' }] },
      { nodeId: 'n.1870.detail', kind: 'analysis', text: 'The hand in the margin was his brother\'s.', valueTime: 1870, parentNodeId: 'n.1870', about: [{ record: 'event:ev.ledger', why: 'the margin' }] },
    ] });
  const at = async (time) => new Set(((await ok('life_model_questions', { modelHash, graphHash: story.graphHash, accessScopes: ['author'], at: time, moment: true })).activeThoughts ?? []).map((item) => item.id));
  const early = await at(1846.01);
  assert.ok(early.has('n.plan'), 'the writer\'s own note is shown');
  assert.ok(!early.has('n.1846') && !early.has('n.1870') && !early.has('n.1870.detail'), 'nothing the factor has not yet thought');
  const during = await at(1846.05);
  assert.ok(during.has('n.plan') && during.has('n.1846'), 'what he has thought by then is shown');
  assert.ok(!during.has('n.1870') && !during.has('n.1870.detail'), 'what he thinks in 1870 is not, though it is about this Event');
});

test('a later moment can revisit the account behind it, without changing direct attention or the saved graph', async (t) => {
  const { ok } = await connect(t);
  const guide = await ok('life_modeling_read', { uri: 'life-sim://tool/life_model_questions', maxCharacters: 12000 });
  assert.match(guide.text, /revisit.*focus\.processId.*focus\.conceptId.*focus\.cutId/u);
  const harbor = model('one-graph-recall');
  harbor.value_series = [{ id: 'harbor.ledger', holder: 'factor', process_id: 'harbor.debt', provenance,
    points: [{ time: 1845, value: 40, tag: 'source' }, { time: 1846, value: 50, tag: 'inferred', lower: 45, upper: 55 }] }];
  harbor.meaning_model.events.push(event('ev.sale', 'The factor sells in spring', 1846.2, 1846.3, { process_ids: ['harbor.debt'] }));
  harbor.meaning_model.event_relations.push(
    { id: 'life.contains.sale', kind: 'contains', source_event_id: 'event.factor.life', target_event_id: 'ev.sale', uncertainty: unknown, provenance },
    { id: 'ledger.sale', kind: 'causes', source_event_id: 'ev.ledger', target_event_id: 'ev.sale', uncertainty: unknown, provenance });
  const { modelHash } = await ok('life_model_register', { requestId: 'reg', model: harbor });
  const { graphHash } = await ok('life_understanding_record', firstNote({ requestId: 'note', modelHash }));
  const args = { modelHash, graphHash, accessScopes: ['author'] };
  const before = await heads(ok);
  const read = await ok('life_model_questions', { ...args, at: 1846.2, moment: true });
  assert.equal(read.activeThoughts?.some(item => item.id === 'n.plan') ?? false, false, 'the ledger is over');
  assert.equal(read.revisit?.thoughts[0].id, 'n.plan');
  assert.equal(read.followThrough?.change.holder, 'factor');
  assert.deepEqual(read.followThrough.change.now, { at: 1846, value: 50, lower: 45, upper: 55, tag: 'inferred' });
  assert.equal(read.revisit.thoughts[0].via.id, 'ledger.sale');
  assert.equal(read.revisit.thoughts[0].holder, 'writer');
  assert.equal(read.revisit.thoughts[0].kind, 'hypothesis');
  const current = await ok('life_model_questions', { ...args, at: 1846, moment: true });
  assert.ok(current.activeThoughts.some(item => item.id === 'n.plan'));
  assert.ok(!current.revisit?.thoughts.some(item => item.id === 'n.plan'));
  const earlier = await ok('life_model_questions', { ...args, at: 1845, moment: true });
  assert.doesNotMatch(JSON.stringify(earlier.revisit ?? {}), /n\.plan/u);
  const full = await ok('life_model_questions', { ...args, limit: 1 });
  assert.equal(full.revisit?.thoughts[0].id, 'n.plan');
  assert.deepEqual(full.followThrough, read.followThrough);
  assert.equal(earlier.followThrough, undefined);
  const focused = await ok('life_model_questions', { ...args, focus: { processId: 'harbor.debt' } });
  assert.equal(focused.explore?.process?.id, 'harbor.debt');
  assert.deepEqual(await heads(ok), before);
});
