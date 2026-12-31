import assert from 'node:assert/strict';
import test from 'node:test';
import { LifeSimulationService } from '../src/service.mjs';
import { recordReview, recordUnderstanding } from '../src/construction-record.mjs';
import { recordEvents } from '../src/events-record.mjs';
import { firstWrite } from '../src/first-write.mjs';
import { defineLens } from '../src/lenses.mjs';
import { rebindNarrativeGraph } from '../src/narrative-rebind.mjs';
import { writePassages } from '../src/passage-write.mjs';
import { recordViewerView } from '../src/viewer-view.mjs';
import { StorytellingAddon } from '../src/storytelling-addon.mjs';
import { lifeTrendsDossier } from './storytelling-life-fixture.mjs';

const provenance = ['graph head test'];

test('add-only records need not chain graph hashes: a stale hash goes to the newest head, a retry keeps its receipt, a branch is named', async (t) => {
  const service = new LifeSimulationService();
  t.after(() => service.close());
  await service.initialize();
  const model = await service.registerModel({ requestId: 'm', model: { schema: 'life-sim-rust-model/v1', id: 'head-model', time_unit: 'hour', revision: { number: 0, reason: 'Head test.', provenance },
    processes: [{ id: 'p', value_type: { kind: 'scalar', bounds: { minimum: 0, maximum: 1 } }, initial_value: { kind: 'scalar', value: 0 }, uncertainty: { kind: 'exact' }, unit: 'fraction', provenance, support: ['w'], access_scopes: [] }],
    decomposition: [], dependencies: [], laws: [], initial_claims: [],
    meaning_model: { schema: 'life-sim-rust-meaning-model/v1',
      referents: [{ id: 'Leo', boundary: 'Leo, the fictional character.', continuity_criterion: 'One continuous life.', provenance }] } } });
  const graph = await service.registerNarrativeGraph({ requestId: 'g', narrativeGraph: { schema: 'life-sim-rust-narrative-graph/v1', id: 'head-graph', revision: { number: 0, reason: 'Head test.', provenance },
    source: { kind: 'model', model_hash: model.modelHash }, roots: ['book'], nodes: [{ id: 'book', node_type: 'story', role: 'document_root', epistemic_status: 'fictional_artifact', evidence_type: 'fictional_canon', access_scopes: [], provenance }], edges: [] } });
  const note = (requestId, nodeId, graphHash) => recordUnderstanding(service, { graphHash, requestId, accessScopes: ['author'], holder: 'writer',
    notes: [{ nodeId, kind: 'idea', text: `The thought ${nodeId}.`, about: [{ nodeId: 'book' }] }] });
  const first = await note('r1', 'note.1', graph.graphHash);
  const second = await note('r2', 'note.2', graph.graphHash);
  assert.equal(second.advancedFrom, graph.graphHash, 'the stale hash was advanced');
  assert.equal(second.previousGraphHash, first.graphHash, 'to the newest head');
  assert.deepEqual(await note('r2', 'note.2', graph.graphHash), second, 'a retry of a finished request returns its receipt');
  const addon = new StorytellingAddon(service);
  const lifeInput = { graphHash: graph.graphHash, requestId: 'lives', nodeId: 'life.trends',
    accessScopes: ['author'], dossier: lifeTrendsDossier() };
  const lives = await addon.storeLifeTrends(lifeInput);
  assert.equal(lives.advancedFrom, graph.graphHash, 'life-trends writes report the caller’s stale starting hash');
  assert.equal(lives.previousGraphHash, second.graphHash, 'the dossier is appended after the preceding notes');
  const afterLives = await note('r3', 'note.3', lives.graphHash);
  assert.deepEqual(await addon.storeLifeTrends(lifeInput), lives, 'retry keeps the same advancement metadata even after a later write');
  // A branch: two strict batches from the same parent.
  const branch = (requestId, nodeId) => service.applyNarrativeBatch({ requestId, previousGraphHash: afterLives.graphHash, narrativeBatch: { schema: 'life-sim-rust-narrative-batch/v1',
    previous_graph_hash: afterLives.graphHash, reason: 'Branch.', provenance, add_roots: [], add_nodes: [{ id: nodeId, node_type: 'note', role: 'metadata', text: nodeId, epistemic_status: 'x',
      evidence_type: 'belief', authority: { source: 'a', weight: 1 }, uncertainty: { kind: 'unknown' }, access_scopes: [], render: 'exclude', training: 'exclude', provenance }],
    add_edges: [{ id: `e.${nodeId}`, source: { kind: 'node', node_id: 'book' }, target: { kind: 'node', node_id: nodeId }, family: 'structural', relation: 'contains', order: 9, access_scopes: [], provenance }] } });
  await branch('b1', 'branch.a'); await branch('b2', 'branch.b');
  await assert.rejects(note('r4', 'note.4', graph.graphHash), /has branched after .*its heads are .*Pass the head to add to/);
});

async function startedWork(t) {
  const service = new LifeSimulationService();
  t.after(() => service.close());
  await service.initialize();
  const { modelHash } = await service.registerModel(firstWrite().arguments);
  const note = (requestId, graph, extra = {}) => recordUnderstanding(service, { ...graph, requestId, accessScopes: ['author'], holder: 'writer',
    notes: [{ nodeId: `note.${requestId}`, kind: 'idea', text: `The thought ${requestId}.`, about: [{ record: 'event:event.world' }], ...extra }] });
  const { graphHash } = await note('first', { modelHash });
  const heads = async () => (await service.listNarrativeRevisions({})).revisions.filter((revision) => revision.is_head).map((revision) => revision.graph_hash);
  const nodes = async (hash) => (await service.queryNarrativeGraph({ graphHash: hash, mode: 'full', includeContent: true, accessScopes: ['author'] })).nodes.map((node) => node.id);
  return { service, modelHash, graphHash, note, heads, nodes };
}

test('ten writes sent at once to one graph end in one head, and a refused one in the middle does not stop the others', async (t) => {
  const { service, modelHash, graphHash, note, heads, nodes } = await startedWork(t);
  const world = { record: 'event:event.world' };
  const sent = await Promise.allSettled([
    note('a', { graphHash }),
    // Writers that call another writer within their own turn.
    defineLens(service, { graphHash, requestId: 'lens', accessScopes: ['author'], holder: 'writer', about: [world],
      lens: { id: 'mood', name: 'Mood', question: 'What mood is {subject} in?', appliesTo: ['event'], why: 'Moods carry the work.' } }),
    recordViewerView(service, { graphHash, requestId: 'view', accessScopes: ['author'], holder: 'writer', title: 'The world', caption: 'What a reader sees first.', settings: { focus: 'event.world' } }),
    note('b', { graphHash }),
    note('refused', { graphHash }, { links: [{ relation: 'supports', targetNodeId: 'no.such.note' }] }),
    recordReview(service, { graphHash, requestId: 'review', nodeId: 'review.1', accessScopes: ['author'], reviewer: { id: 'reader', kind: 'human' }, recordedBy: 'writer', independence: 'informed', reviewed: { materials: 'records' }, review: { text: 'It holds so far.' }, about: [world] }),
    writePassages(service, { graphHash, requestId: 'document', holder: 'writer', document: { id: 'book', title: 'The Book' } }),
    note('c', { graphHash }), note('d', { graphHash }), note('e', { graphHash }),
  ]);
  assert.deepEqual(sent.map((item) => item.status), sent.map((_, index) => (index === 4 ? 'rejected' : 'fulfilled')), sent.map((item) => item.reason?.message ?? 'stored').join(' | '));
  assert.match(sent[4].reason.message, /no\.such\.note/u);
  const [head, ...others] = await heads();
  assert.equal(others.length, 0, 'the graph has one head');
  const held = await nodes(head);
  for (const id of ['note.a', 'lens.mood', 'understanding.view.view', 'note.b', 'review.1', 'book', 'note.c', 'note.d', 'note.e']) assert.ok(held.includes(id), id);
  // A retry of one of them returns its receipt; a write that names an exact revision still branches when asked.
  assert.equal((await note('b', { graphHash })).graphHash, sent[3].value.graphHash);
  await recordUnderstanding(service, { graphHash, requestId: 'exact', accessScopes: ['author'], holder: 'writer', exactRevision: true, notes: [{ nodeId: 'note.exact', kind: 'idea', text: 'Aside.', about: [world] }] });
  assert.equal((await heads()).length, 2, `a branch on purpose from ${modelHash.slice(0, 4)}`);
});

test('two Event calls sent together from one model revision both keep their conclusions, and a note sent with them is stored', async (t) => {
  const { service, modelHash, graphHash, note, nodes } = await startedWork(t);
  await service.initialize();
  const { model } = await service.inspectModel({ modelHash, includeDefinition: true });
  model.meaning_model.referents.push({ id: 'ada', boundary: 'Ada', continuity_criterion: 'one continuous human life', provenance: ['sketch: a person'] });
  model.revision = { number: 1, previous_model_hash: modelHash, reason: 'Ada.', provenance: ['sketch: a person'] };
  const { modelHash: base } = await service.reviseModel({ requestId: 'ada', previousModelHash: modelHash, model });
  const events = (key) => recordEvents(service, { requestId: `events-${key}`, previousModelHash: base, holder: 'writer', graph: { graphHash, accessScopes: ['author'] },
    events: [{ id: `event.${key}`, label: `Something happens, ${key}.`, start: 2001, end: 2002, concluded: [{ who: 'ada', text: `What ${key} meant.` }] }] }, { coverage: () => null, withQuestions: (value) => value });
  const [one, two, aside] = await Promise.all([events('one'), events('two'), note('aside', { graphHash })]);
  for (const [key, result] of [['one', one], ['two', two]]) {
    assert.equal(result.partial, undefined, result.failure?.message);
    const held = await nodes(result.graph.graphHash);
    assert.ok(result.graph.noteIds.length === 1 && held.includes(result.graph.noteIds[0]), `the conclusion of ${key}`);
  }
  assert.ok((await nodes(aside.graphHash)).includes('note.aside'));
});

test('a rebind sent together with a note stands in one line with it, whichever is stored first', async (t) => {
  const { service, modelHash: old, graphHash, note, heads, nodes } = await startedWork(t);
  const revise = async (requestId, previousModelHash, referent) => {
    const { model } = await service.inspectModel({ modelHash: previousModelHash, includeDefinition: true });
    model.meaning_model.referents.push({ id: referent, boundary: referent, continuity_criterion: 'one continuous human life', provenance: ['sketch: a person'] });
    model.revision = { number: model.revision.number + 1, previous_model_hash: previousModelHash, reason: referent, provenance: ['sketch: a person'] };
    return (await service.reviseModel({ requestId, previousModelHash, model })).modelHash;
  };
  // As life_narrative_rebind asks for it, and as it does with allowBranch: true.
  const rebind = (requestId, from, modelHash, options = { requireHead: true }) => rebindNarrativeGraph(service, { requestId, graphHash: from, modelHash, accessScopes: ['author'], reason: 'Follow the model.' }, options);
  const linked = (requestId, from) => recordUnderstanding(service, { graphHash: from, requestId, accessScopes: ['author'], holder: 'writer',
    notes: [{ nodeId: `note.${requestId}`, kind: 'idea', text: `The thought ${requestId}.`, links: [{ relation: 'refines', targetNodeId: 'note.first', why: 'It says more.' }] }] });

  // A note that leaves the model alone: the rebind goes on from it. A retry gets the same receipt, and the same id for
  // another revision is refused, as is a revision that was no head when it was named.
  const second = await revise('second', old, 'ada');
  const [thought, moved] = await Promise.all([linked('b', graphHash), rebind('to-second', graphHash, second)]);
  assert.deepEqual(await heads(), [moved.graphHash]);
  assert.deepEqual([moved.previousGraphHash, moved.advancedFrom, moved.previousModelHash, moved.modelHash], [thought.graphHash, graphHash, old, second]);
  assert.ok((await nodes(moved.graphHash)).includes('note.b'));
  assert.equal((await rebind('to-second', graphHash, second)).graphHash, moved.graphHash, 'a retry');
  await assert.rejects(rebind('to-second', thought.graphHash, second), /already bound to a different/u);
  await assert.rejects(rebind('late', graphHash, second), /no longer a head/u);

  // A note about a record binds the graph to the newest model itself: the rebind finds that done and says so.
  const third = await revise('third', second, 'ben');
  const [about, done] = await Promise.all([note('c', { graphHash: moved.graphHash }), rebind('to-third', moved.graphHash, third)]);
  assert.deepEqual(await heads(), [about.graphHash]);
  assert.deepEqual([done.graphHash, done.modelHash, done.previousGraphHash, done.previousModelHash, done.alreadyBound], [about.graphHash, third, moved.graphHash, second, true]);
  assert.match(done.nextStep, /already bound/u);
  assert.deepEqual(done.revisionCheck.arguments, { graphHash: about.graphHash, fromModelHash: second, toModelHash: third, accessScopes: ['author'] });
  for (const field of Object.keys(moved).filter((key) => !['advancedFrom', 'requestPayloadHash', 'revisedByDelta'].includes(key))) assert.equal(typeof done[field], typeof moved[field], field);

  // Nothing was stored for it, and the same call sent again gets the same answer; another one is looked at anew.
  assert.deepEqual(await rebind('to-third', moved.graphHash, third), done);
  await assert.rejects(rebind('to-third-late', moved.graphHash, third), /already bound to this model/u);

  // It may have gone further than the revision asked for: the graph is not taken back.
  const fourth = await revise('fourth', third, 'cleo'); const fifth = await revise('fifth', fourth, 'dov');
  const [further, asked] = await Promise.all([note('d', { graphHash: about.graphHash }), rebind('to-fourth', about.graphHash, fourth)]);
  assert.deepEqual([await heads(), asked.graphHash, asked.modelHash], [[further.graphHash], further.graphHash, fifth]);

  // A branch on purpose is made from exactly the revision named.
  const sixth = await revise('sixth', fifth, 'eli');
  const [, branch] = await Promise.all([linked('e', further.graphHash), rebind('branch', further.graphHash, sixth, {})]);
  assert.deepEqual([branch.previousGraphHash, (await heads()).length], [further.graphHash, 2]);
  // Two rebinds sent together to two branches of the model keep a graph each, as they did.
  const [left, right] = await Promise.all((await Promise.all([revise('left', sixth, 'fay'), revise('right', sixth, 'gil')])).map((model, index) => rebind(`side-${index}`, branch.graphHash, model)));
  assert.deepEqual([left.previousGraphHash, right.previousGraphHash, right.advancedFrom], [branch.graphHash, branch.graphHash, undefined]);
  assert.equal(left.warnings, undefined);
  assert.match(right.warnings[0], new RegExp(`two heads now.*stored first, as ${left.graphHash}, and this rebind could not go on from it`, 'u'));
  // So does one whose model no longer has the record that the note sent with it is about: the reply says which.
  const { model: fewer } = await service.inspectModel({ modelHash: left.modelHash, includeDefinition: true });
  fewer.meaning_model.referents = fewer.meaning_model.referents.filter((item) => item.id !== 'fay');
  fewer.revision = { number: fewer.revision.number + 1, previous_model_hash: left.modelHash, reason: 'Without her.', provenance: ['sketch: a person'] };
  const without = (await service.reviseModel({ requestId: 'without', previousModelHash: left.modelHash, model: fewer })).modelHash;
  await revise('beside', left.modelHash, 'hal');
  const [kept, apart] = await Promise.all([recordUnderstanding(service, { graphHash: left.graphHash, requestId: 'of-fay', accessScopes: ['author'], holder: 'writer', notes: [{ nodeId: 'note.of-fay', kind: 'idea', text: 'She comes back.', about: [{ record: 'referent:fay' }] }] }),
    rebind('without-fay', left.graphHash, without)]);
  assert.deepEqual([apart.previousGraphHash, apart.modelHash], [left.graphHash, without]);
  assert.ok(apart.warnings[0].includes(kept.graphHash) && apart.warnings[0].includes('note.of-fay → referent:fay'), apart.warnings[0]);
  assert.doesNotMatch(apart.warnings[0], /Nothing was written/u, 'this call has written');
  assert.deepEqual(await rebind('without-fay', left.graphHash, without), apart, 'and the same call sent again is told so too');
});
