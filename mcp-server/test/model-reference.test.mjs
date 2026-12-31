import assert from 'node:assert/strict';
import test from 'node:test';
import { LifeSimulationService } from '../src/service.mjs';
import { recordReview, recordUnderstanding } from '../src/construction-record.mjs';
import { readOpenQuestions } from '../src/model-questions.mjs';
import { rebindNarrativeGraph } from '../src/narrative-rebind.mjs';
import { storeAuthorRecord } from '../src/storytelling-authoring.mjs';

const provenance = ['model reference test'];
const model = (id, events, referents = []) => ({ schema: 'life-sim-rust-model/v1', id, time_unit: 'year', revision: { number: 0, reason: 'Reference test.', provenance },
  processes: [{ id: `${id}.clock`, value_type: { kind: 'scalar', bounds: { minimum: 0, maximum: 1 } }, initial_value: { kind: 'scalar', value: 0 },
    uncertainty: { kind: 'exact' }, unit: 'fraction', provenance, support: ['world'], access_scopes: [] }],
  decomposition: [], dependencies: [], laws: [], initial_claims: [],
  meaning_model: { schema: 'life-sim-rust-meaning-model/v1', concepts: [], referents, event_referent_bindings: [],
    events: events.map(([eventId, description]) => ({ id: eventId, boundary: eventId, description, interval: { start: 0, end: 1 },
      process_ids: [], observation_process_ids: [], participants: {}, substrate: null, region: null, provenance })) } });

test('a note can be about records of several models: the author\'s life and the story world', async (t) => {
  const service = new LifeSimulationService();
  t.after(() => service.close());
  await service.initialize();
  const life = await service.registerModel({ requestId: 'life', model: model('elspeth-life', [['ev.footbridge', 'The footbridge she judged stable is closed.']],
    [{ id: 'elspeth', boundary: 'Elspeth Rowan, the invented author.', continuity_criterion: 'The same person.', provenance }]) });
  const story = await service.registerModel({ requestId: 'story', model: model('story-world', [['ev.crack', 'The widow finds the paper strip torn.']]) });
  const graph = await service.registerNarrativeGraph({ requestId: 'graph', narrativeGraph: { schema: 'life-sim-rust-narrative-graph/v1', id: 'story-graph',
    revision: { number: 0, reason: 'Reference test.', provenance }, source: { kind: 'model', model_hash: story.modelHash }, roots: ['book'],
    nodes: [{ id: 'book', node_type: 'story', role: 'document_root', epistemic_status: 'fictional_artifact', evidence_type: 'fictional_canon', access_scopes: [], provenance }], edges: [] } });
  const author = { id: 'elspeth', name: 'Elspeth Rowan', lifeModelHash: life.modelHash };
  const before = await readOpenQuestions(service, { modelHash: story.modelHash, graphHash: graph.graphHash, accessScopes: ['author'], author, limit: 20 });
  assert.ok(before.questions.some((item) => item.kind === 'understanding-unjoined'), 'nothing yet holds the author and the story together');
  await assert.rejects(recordUnderstanding(service, { graphHash: graph.graphHash, requestId: 'bad', accessScopes: ['author'], holder: 'writer',
    notes: [{ nodeId: 'note.bad', kind: 'idea', text: 'A record the life does not have.', about: [{ record: 'event:ev.missing', modelHash: life.modelHash }] }] }), /is not a record of model/);
  const noted = await recordUnderstanding(service, { graphHash: graph.graphHash, requestId: 'note', accessScopes: ['author'], holder: 'writer',
    notes: [{ nodeId: 'note.origin', kind: 'idea', text: 'The torn strip in the widow\'s house is where the closed footbridge enters the book.',
      about: [{ record: 'event:ev.footbridge', modelHash: life.modelHash }, { record: 'event:ev.crack' }] }] });
  const view = await service.queryNarrativeGraph({ graphHash: noted.graphHash, mode: 'full', includeContent: true, accessScopes: ['author'] });
  const reference = view.nodes.find((node) => node.node_type === 'model_reference');
  assert.equal(JSON.parse(reference.text).modelHash, life.modelHash);
  assert.match(JSON.parse(reference.text).summary, /footbridge she judged stable/);
  const about = view.edges.filter((edge) => edge.source.node_id === 'note.origin' && edge.relation === 'about');
  assert.ok(about.some((edge) => edge.target.kind === 'node' && edge.target.node_id === reference.id), 'the note reaches the author\'s life through the reference');
  assert.ok(about.some((edge) => edge.target.kind === 'anchor' && edge.target.anchor_id === 'ev.crack'), 'and the story world directly');
  const after = await readOpenQuestions(service, { modelHash: story.modelHash, graphHash: noted.graphHash, accessScopes: ['author'], author, limit: 20 });
  assert.ok(!after.questions.some((item) => item.kind === 'understanding-unjoined'), 'the note holds them together');
});

test('author records can name records of another model, again and again, without order clashes', async (t) => {
  const service = new LifeSimulationService();
  t.after(() => service.close());
  await service.initialize();
  const life = await service.registerModel({ requestId: 'life', model: model('asa-life', [['ev.bridge-condemned', 'The bridge she helped design is condemned.']],
    [{ id: 'asa', boundary: 'Åsa Kvarnström, the invented author.', continuity_criterion: 'The same person.', provenance }]) });
  const story = await service.registerModel({ requestId: 'story', model: model('ferry-world', [['ev.last-crossing', 'The ferry makes its last crossing.']]) });
  const graph = await service.registerNarrativeGraph({ requestId: 'graph', narrativeGraph: { schema: 'life-sim-rust-narrative-graph/v1', id: 'ferry-graph',
    revision: { number: 0, reason: 'Reference test.', provenance }, source: { kind: 'model', model_hash: story.modelHash }, roots: ['story'],
    nodes: [{ id: 'story', node_type: 'story', role: 'document_root', epistemic_status: 'fictional_artifact', evidence_type: 'fictional_canon', access_scopes: [], provenance }], edges: [] } });
  const record = (graphHash, nodeId, text) => storeAuthorRecord(service, { graphHash, requestId: nodeId, nodeId, storyRootId: 'story', authorId: 'writer', accessScopes: ['author'],
    kind: 'idea', text, about: [{ record: 'event:ev.bridge-condemned', modelHash: life.modelHash }, { record: 'event:ev.last-crossing' }] });
  const first = await record(graph.graphHash, 'idea.origin', 'The condemned bridge is why the last crossing matters to her.');
  const second = await record(first.graphHash, 'idea.echo', 'The ferry closes the way her bridge will: someone signs that it is safe.');
  const view = await service.queryNarrativeGraph({ graphHash: second.graphHash, mode: 'full', includeContent: true, accessScopes: ['author'] });
  assert.equal(view.nodes.filter((node) => node.node_type === 'model_reference').length, 1, 'the second record reuses the first reference');
  for (const nodeId of ['idea.origin', 'idea.echo']) {
    const about = view.edges.filter((edge) => edge.source.node_id === nodeId && edge.relation === 'about');
    assert.ok(about.some((edge) => edge.target.kind === 'node' && edge.target.node_id.startsWith('ref.')), `${nodeId} reaches the author's life`);
    assert.ok(about.some((edge) => edge.target.kind === 'anchor' && edge.target.anchor_id === 'ev.last-crossing'), `${nodeId} reaches the story`);
  }
});

test('a note about the author\'s life and the story\'s characters joins them, no Event needed', async (t) => {
  const service = new LifeSimulationService();
  t.after(() => service.close());
  await service.initialize();
  const life = await service.registerModel({ requestId: 'life', model: model('asa-life', [['ev.wheel', 'She first steers her father\'s ferry.']],
    [{ id: 'asa', boundary: 'Åsa, the invented author.', continuity_criterion: 'The same person.', provenance }]) });
  const story = await service.registerModel({ requestId: 'story', model: model('ferry-world', [['ev.season', 'The last ferry season.']],
    [{ id: 'skipper', boundary: 'Brita, the skipper.', continuity_criterion: 'The same person.', provenance }]) });
  const graph = await service.registerNarrativeGraph({ requestId: 'graph', narrativeGraph: { schema: 'life-sim-rust-narrative-graph/v1', id: 'ferry-graph',
    revision: { number: 0, reason: 'Join test.', provenance }, source: { kind: 'model', model_hash: story.modelHash }, roots: ['story'],
    nodes: [{ id: 'story', node_type: 'story', role: 'document_root', epistemic_status: 'fictional_artifact', evidence_type: 'fictional_canon', access_scopes: [], provenance }], edges: [] } });
  const author = { id: 'asa', name: 'Åsa', lifeModelHash: life.modelHash };
  const noted = await storeAuthorRecord(service, { graphHash: graph.graphHash, requestId: 'join', nodeId: 'note.join', storyRootId: 'story', authorId: 'writer', accessScopes: ['author'],
    kind: 'idea', text: 'Brita stands where Åsa\'s father stood.', about: [{ record: 'referent:asa', modelHash: life.modelHash }, { record: 'referent:skipper' }] });
  const open = await readOpenQuestions(service, { modelHash: story.modelHash, graphHash: noted.graphHash, accessScopes: ['author'], author, limit: 30 });
  assert.ok(!open.questions.some((item) => item.kind === 'understanding-unjoined'), 'the author\'s referent and a character are enough');
});

test('records, parts and readings whose reference ids would meet stay apart, and each is named by one reference', async (t) => {
  const service = new LifeSimulationService();
  t.after(() => service.close());
  await service.initialize();
  const readings = [['Анна', 0.9], ['Борис', 0.1]].map(([holder, value], index) => ({ id: `home.${index}`, process_id: 'life.clock', holder,
    points: [{ time: 0.5, value, tag: 'sketch' }], provenance }));
  const life = await service.registerModel({ requestId: 'life', model: { ...model('life', [['ev.смерть', 'Her father dies.'], ['ev.победа', 'The war is won.']]), value_series: readings } });
  const story = await service.registerModel({ requestId: 'story', model: model('story-world', [['ev.crack', 'The strip is torn.']]) });
  const targets = [{ record: 'event:ev.смерть' }, { record: 'event:ev.победа' }, { record: 'event:ev.смерть', path: '/interval/start' }, { record: 'event:ev.смерть', path: '/boundary' },
    { record: 'process:life.clock', at: 0.5, holder: 'Анна' }, { record: 'process:life.clock', at: 0.5, holder: 'Борис' }];
  const note = (round) => ({ requestId: round, accessScopes: ['author'], holder: 'writer', notes: targets.map((target, index) => ({ nodeId: `${round}.${index}`, kind: 'idea', text: 'It enters the book.', about: [{ ...target, modelHash: life.modelHash }] })) });
  const first = await recordUnderstanding(service, { ...note('first'), modelHash: story.modelHash });
  const second = await recordUnderstanding(service, { ...note('second'), graphHash: first.graphHash });
  const view = await service.queryNarrativeGraph({ graphHash: second.graphHash, mode: 'full', includeContent: true, accessScopes: ['author'] });
  const references = new Map(view.nodes.filter((node) => node.node_type === 'model_reference').map((node) => [node.id, JSON.parse(node.text)]));
  for (const round of ['first', 'second']) {
    assert.deepEqual(targets.map((_, index) => {
      const { record, path, valuePoint } = references.get(view.edges.find((edge) => edge.id === `${round}.${index}.about.0`).target.node_id);
      return { record, ...(path ? { path } : {}), ...(valuePoint ? { at: valuePoint.at, holder: valuePoint.holder } : {}) };
    }), targets, `each note of the ${round} round is linked to what it named`);
  }
  assert.equal(references.size, targets.length, 'a target named again keeps its reference');
  assert.ok(references.has(`ref.${life.modelHash.slice(0, 16)}.event_ev.______`), 'the first of those that meet keeps the id it always had');
});

test('the first note and the first review of a holder can be about another model alone', async (t) => {
  const service = new LifeSimulationService();
  t.after(() => service.close());
  await service.initialize();
  const life = await service.registerModel({ requestId: 'life', model: model('siv-life', [['ev.train', 'She takes the night train.'], ['ev.letter', 'She writes home.']]) });
  const story = await service.registerModel({ requestId: 'story', model: model('harbor-world', [['ev.debt', 'The debt is called in.']]) });
  const graph = await service.registerNarrativeGraph({ requestId: 'graph', narrativeGraph: { schema: 'life-sim-rust-narrative-graph/v1', id: 'harbor-graph',
    revision: { number: 0, reason: 'Reference test.', provenance }, source: { kind: 'model', model_hash: story.modelHash }, roots: ['book'],
    nodes: [{ id: 'book', node_type: 'story', role: 'document_root', epistemic_status: 'fictional_artifact', evidence_type: 'fictional_canon', access_scopes: [], provenance }], edges: [] } });
  const about = [{ record: 'event:ev.train', modelHash: life.modelHash }]; const accessScopes = ['author'];
  const author = { id: 'siv', name: 'Siv', lifeModelHash: life.modelHash };
  const unjoined = async (graphHash) => (await readOpenQuestions(service, { modelHash: story.modelHash, graphHash, accessScopes, author, limit: 20 })).questions.some((item) => item.kind === 'understanding-unjoined');
  const note = (graphHash, nodeId) => recordUnderstanding(service, { graphHash, requestId: nodeId, accessScopes, holder: 'siv', notes: [{ nodeId, kind: 'idea', text: 'Leaving is quieter than people think.', about }] });
  const first = await note(graph.graphHash, 'note.first');
  assert.ok(await unjoined(first.graphHash), 'a note about the life alone does not hold it and the story together');
  const second = await note(first.graphHash, 'note.second');
  const review = await recordReview(service, { graphHash: second.graphHash, requestId: 'review', accessScopes, nodeId: 'review.life', reviewer: { id: 'reader', kind: 'human' }, recordedBy: 'siv',
    independence: 'informed', reviewed: { materials: 'external', description: 'The life of the author.' }, review: { text: 'The letter comes too early.' }, about: [{ record: 'event:ev.letter', modelHash: life.modelHash }] });
  const view = await service.queryNarrativeGraph({ graphHash: review.graphHash, mode: 'full', includeContent: true, accessScopes });
  const toBook = view.edges.filter((edge) => edge.target.node_id === 'book').map((edge) => edge.source.node_id);
  assert.deepEqual(toBook.sort(), [first.understandingRootId, review.reviewerRootId].sort(), 'each new root is linked to the graph once');

  // The same where the scopes show nothing of the graph, and the graph still follows its model.
  const { graphHash } = await recordUnderstanding(service, { modelHash: story.modelHash, graphId: 'notes', requestId: 'notes', accessScopes, holder: 'writer', notes: [{ nodeId: 'note.debt', kind: 'idea', text: 'Who called it in?', about: [{ record: 'event:ev.debt' }] }] });
  const apart = await recordUnderstanding(service, { graphHash, requestId: 'apart', accessScopes: ['editor'], holder: 'siv', notes: [{ nodeId: 'note.apart', kind: 'idea', text: 'Leaving is quieter than people think.', about }] });
  const next = { ...model('harbor-world', [['ev.debt', 'The debt is called in at last.']]), revision: { number: 1, previous_model_hash: story.modelHash, reason: 'Reference test.', provenance } };
  const { modelHash } = await service.reviseModel({ requestId: 'next', previousModelHash: story.modelHash, model: next });
  assert.equal((await rebindNarrativeGraph(service, { requestId: 'rebind', graphHash: apart.graphHash, modelHash, accessScopes: ['author', 'editor'] })).retainedNodeCount, 5);
});
