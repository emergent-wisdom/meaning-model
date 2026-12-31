import assert from 'node:assert/strict';
import test from 'node:test';
import { LifeSimulationService } from '../src/service.mjs';
import { StorytellingAddon } from '../src/storytelling-addon.mjs';
import { readWorldState } from '../src/storytelling-world.mjs';
import { storyInterest } from '../src/storytelling-interest.mjs';
import { worldStagesFor } from './world-process-fixture.mjs';
import { fictionalAuthorModel } from './storytelling-author-model-fixture.mjs';
import { direct, directorPrinciples } from '../src/storytelling-director.mjs';
import { drawDirection } from '../src/direction-draw.mjs';

const provenance = ['world stage order test'];

test('the world stages can be recorded in any order, each checked against whatever related stages exist', async (t) => {
  const service = new LifeSimulationService();
  t.after(() => service.close());
  await service.initialize();
  const addon = new StorytellingAddon(service);
  const model = await service.registerModel({ requestId: 'model', model: {
    schema: 'life-sim-rust-model/v1', id: 'order-story', time_unit: 'hour', revision: { number: 0, reason: 'Order test.', provenance },
    processes: [{ id: 'door.open', value_type: { kind: 'scalar', bounds: { minimum: 0, maximum: 1 } }, initial_value: { kind: 'scalar', value: 0 },
      uncertainty: { kind: 'exact' }, unit: 'fraction', provenance, support: ['world'], access_scopes: [] }],
    decomposition: [], dependencies: [], laws: [], initial_claims: [],
    meaning_model: { schema: 'life-sim-rust-meaning-model/v1', concepts: [],
      referents: [{ id: 'author', boundary: 'The invented author.', continuity_criterion: 'The same person.', provenance }],
      events: [{ id: 'ev.arrival', boundary: 'Leo comes home.', description: 'Leo comes home in the rain and forces the stuck door.', interval: { start: 3, end: 4 },
        process_ids: [], observation_process_ids: [], participants: {}, substrate: null, region: null, provenance }], event_referent_bindings: [] } } });
  const graph = await service.registerNarrativeGraph({ requestId: 'graph', narrativeGraph: { schema: 'life-sim-rust-narrative-graph/v1', id: 'order-graph',
    revision: { number: 0, reason: 'Order test.', provenance }, source: { kind: 'model', model_hash: model.modelHash }, roots: ['book'],
    nodes: [{ id: 'book', node_type: 'story', role: 'document_root', epistemic_status: 'fictional_artifact', evidence_type: 'fictional_canon', access_scopes: [], provenance }], edges: [] } });
  let hash = graph.graphHash;
  const record = async (nodeId, world) => { hash = (await addon.recordWorld({ graphHash: hash, requestId: nodeId, nodeId, storyRootId: 'book', authorId: 'editor', accessScopes: ['author'], summary: `The ${world.stage} record.`, world })).graphHash; };
  // What makes the story interesting comes first here, before any author, world or opening exists.
  await record('w.aspects', { stage: 'aspects', aspects: [
    ...storyInterest.map((element) => ({ id: `a.${element.id}`, kind: element.id, aspect: `Where ${element.element.toLowerCase()} lives.`, how: 'Model it over time.', status: 'open', records: [] })),
    { id: 'a.own', kind: 'other', category: 'The stuck door', why: 'The door is this story\'s own element.', aspect: 'What the door remembers.', how: 'Model the door as it wears.', status: 'open', records: [] }] });
  await record('w.implications', { stage: 'implications', commitments: ['c.1', 'c.2', 'c.3'].map((id) => ({ id, commitment: `Commitment ${id} of the house.`,
    implications: [{ about: 'Leo', consequence: 'It shapes what Leo can do at the door.', status: 'remainder', reason: 'The test leaves it coarse.' }] })) });
  const voice = await addon.storeAuthorRecord({ graphHash: hash, requestId: 'voice', nodeId: 'w.voice', storyRootId: 'book', authorId: 'editor', accessScopes: ['author'],
    kind: 'author_model', text: 'The invented author\'s voice.', data: { ...fictionalAuthorModel(), modeledAuthorId: 'author' } });
  hash = voice.graphHash;
  const [authorReader, candidates] = worldStagesFor({ routeEventId: 'ev.arrival', authorModelNodeId: 'w.voice', lifeModelHash: model.modelHash, authorPersonId: 'author' });
  await record('w.author', { ...authorReader });
  await record('w.route', { stage: 'route', parts: [{ id: 'part.1', title: 'The arrival', eventIds: ['ev.arrival'], focal: 'Leo', change: 'Leo asks aloud instead of checking.', ends: 'Unanswered.' }],
    renderedOrder: 'One part, in order.', whyNotJumps: 'The test world has no modeled jumps.', risks: [{ risk: 'The silence reads as a trick.', repair: 'Keep the house ordinary.' }] });
  await record('w.candidates', { ...candidates, authorReaderNodeId: null });
  await record('w.opening', { stage: 'opening', accounts: [`Leo comes home to a house he checks every night, and this night the door sticks. ${'The house is old and the street is quiet. '.repeat(2)}`,
    `Leo comes home to a house he checks every night. ${'The house is old. '.repeat(4)}\n\nThis night the door sticks, and nobody answers when he asks. ${'The street is quiet. '.repeat(3)}`], closedQuestions: ['Leo lives alone.', 'The door sticks.', 'Only Leo has a key.'] });
  const state = readWorldState(await service.queryNarrativeGraph({ graphHash: hash, mode: 'full', includeContent: true, accessScopes: ['author'] }), 'book');
  for (const stage of ['authorReader', 'candidates', 'opening', 'aspects', 'implications', 'route']) assert.ok(state[stage], stage);
});

test('aspects and implications may cite every record kind an Understanding Node may be about', async () => {
  const { modelReference } = await import('../src/storytelling-world.mjs');
  assert.deepEqual(modelReference('realization:realization.book.sole_carrier.1'), { anchorKind: 'realization', recordId: 'realization.book.sole_carrier.1' });
  assert.deepEqual(modelReference('binding:binding.1'), { anchorKind: 'event_referent_binding', recordId: 'binding.1' });
  assert.deepEqual(modelReference('cut:cut.1'), { anchorKind: 'normalized_cut', recordId: 'cut.1' });
  assert.deepEqual(modelReference('node.id'), { anchorKind: null, recordId: 'node.id' });
});

test('the world is opened from its macro-processes down, so what the story shows follows from a larger structure', async () => {
  const { worldInstructions } = await import('../src/storytelling-world.mjs');
  assert.match(worldInstructions, /successive accounts from its macro-processes down to the principals' lives, so that what the story shows follows from a larger structure/);
});

test('the implications stage asks which assumptions are unmodeled and which could stretch back far in time', async () => {
  const { worldInstructions } = await import('../src/storytelling-world.mjs');
  assert.match(worldInstructions, /ask yourself which assumptions you have not modeled yet and which of them could stretch back far in time to create a deeper story \(implications\)/);
});

test('the opening records how far the world departs from ours, with as many laws as the level says', async (t) => {
  const service = new LifeSimulationService();
  t.after(() => service.close());
  await service.initialize();
  const addon = new StorytellingAddon(service);
  const model = await service.registerModel({ requestId: 'model', model: {
    schema: 'life-sim-rust-model/v1', id: 'realism-story', time_unit: 'hour', revision: { number: 0, reason: 'Realism test.', provenance },
    processes: [{ id: 'river.level', value_type: { kind: 'scalar', bounds: { minimum: 0, maximum: 1 } }, initial_value: { kind: 'scalar', value: 0.5 },
      uncertainty: { kind: 'exact' }, unit: 'fraction', provenance, support: ['world'], access_scopes: [] }],
    decomposition: [], dependencies: [], laws: [], initial_claims: [],
    meaning_model: { schema: 'life-sim-rust-meaning-model/v1', concepts: [], referents: [], event_referent_bindings: [],
      events: [{ id: 'ev.crossing', boundary: 'Mira crosses the river.', description: 'Mira asks the river and is let across.', interval: { start: 1, end: 2 },
        process_ids: [], observation_process_ids: [], participants: {}, substrate: null, region: null, provenance }] } } });
  const graph = await service.registerNarrativeGraph({ requestId: 'graph', narrativeGraph: { schema: 'life-sim-rust-narrative-graph/v1', id: 'realism-graph',
    revision: { number: 0, reason: 'Realism test.', provenance }, source: { kind: 'model', model_hash: model.modelHash }, roots: ['book'],
    nodes: [{ id: 'book', node_type: 'story', role: 'document_root', epistemic_status: 'fictional_artifact', evidence_type: 'fictional_canon', access_scopes: [], provenance }], edges: [] } });
  let hash = graph.graphHash;
  const opening = (realism) => ({ stage: 'opening', closedQuestions: ['Mira lives by the river.', 'The river decides.', 'Only the ferry crosses.'],
    accounts: [`Mira keeps the ferry in a town where the river decides who may cross. ${'The water is wide and slow. '.repeat(3)}`,
      `Mira keeps the ferry. ${'The water is wide and slow. '.repeat(4)}\n\nThe river decides who may cross, and it has refused her brother. ${'The town waits. '.repeat(3)}`],
    ...(realism === undefined ? {} : { realism }) });
  const record = async (nodeId, world) => {
    const stored = await addon.recordWorld({ graphHash: hash, requestId: nodeId, nodeId, storyRootId: 'book', authorId: 'editor', accessScopes: ['author'], summary: 'The opening.', world });
    hash = stored.graphHash; return stored;
  };
  const law = (id) => ({ id, law: 'The river chooses who may cross it.', seedWord: 'ferry', rules: ['R1: A crossing is asked for aloud.'],
    reach: 'Trade, marriage and exile all wait on the river\'s answer.', unchanged: 'Bodies, weather and money are as ours.' });
  const unstated = await record('w.opening.1', opening());
  assert.deepEqual(unstated.realismQuestions.map((item) => item.kind), ['realism-unstated']);
  await assert.rejects(record('w.opening.2', opening({ level: 'as_ours', chosenBy: 'user', laws: [law('law.river')] })), /has no departures/u);
  await assert.rejects(record('w.opening.3', opening({ level: 'one_departure', chosenBy: 'user', laws: [law('law.river'), law('law.ferry')] })), /needs 1 law; this has 2/u);
  await assert.rejects(record('w.opening.4', opening({ level: 'several_departures', chosenBy: 'user', laws: [law('law.river')] })), /needs 2 to 12 laws/u);
  const stated = await record('w.opening.5', opening({ level: 'own_laws', chosenBy: 'delegated', laws: [law('law.river')] }));
  assert.deepEqual(stated.realismQuestions, []);
  const ours = await record('w.opening.6', opening({ level: 'as_ours', chosenBy: 'user' }));
  assert.deepEqual(ours.realismQuestions, []);
  // A drawn law keeps its draw: the stored exploration, with the same word and level.
  const task = await addon.prepareStructureExplore({ targetKind: 'world_law', brief: 'A ferry town.', realism: 'own_laws', seedWord: 'ferry' });
  hash = (await addon.storeAuthorRecord({ graphHash: hash, requestId: 'w.explore', nodeId: 'w.explore', storyRootId: 'book', authorId: 'editor',
    accessScopes: ['author'], kind: 'candidate', text: 'World-law candidates from the word ferry.', data: task })).graphHash;
  const drawn = (extra) => opening({ level: 'own_laws', chosenBy: 'user', laws: [{ ...law('law.river'), explorationNodeId: 'w.explore', ...extra }] });
  await assert.rejects(record('w.opening.7', drawn({ seedWord: 'river' })), /its exploration drew ferry/u);
  await assert.rejects(record('w.opening.8', { ...drawn(), realism: { ...drawn().realism, level: 'several_departures', laws: [
    { ...law('law.river'), explorationNodeId: 'w.explore' }, law('law.ferry')] } }), /explored at own_laws and is recorded at several_departures/u);
  await assert.rejects(record('w.opening.9', drawn({ explorationNodeId: 'w.opening.5' })), /not a stored world_law exploration/u);
  await record('w.opening.10', drawn());
  const view = await service.queryNarrativeGraph({ graphHash: hash, mode: 'full', includeContent: true, accessScopes: ['author'] });
  assert.ok(view.edges.some((edge) => edge.source.node_id === 'w.opening.10' && edge.target.node_id === 'w.explore' && edge.relation === 'learned_from'),
    'the opening links the law to the draw it came from');
  // An existing world keeps its premises: the level is read from its own records and cites them, with nothing drawn.
  assert.match(unstated.realismQuestions[0].question, /Read it first from what the story already establishes/u);
  assert.match(unstated.realismQuestions[0].question, /only for a departure nobody has established yet/u);
  const established = (extra) => opening({ level: 'one_departure', chosenBy: 'established', laws: [law('law.river')], ...extra });
  await assert.rejects(record('w.opening.11', established()), /cites the records it is read from/u);
  await assert.rejects(record('w.opening.12', established({ basisNodeIds: ['nowhere'] })), /nowhere is not a record of this story/u);
  const kept = await record('w.opening.13', established({ basisNodeIds: ['w.opening.1'] }));
  assert.deepEqual(kept.realismQuestions, []);
  const after = await service.queryNarrativeGraph({ graphHash: hash, mode: 'full', includeContent: true, accessScopes: ['author'] });
  assert.ok(after.edges.some((edge) => edge.source.node_id === 'w.opening.13' && edge.target.node_id === 'w.opening.1' && edge.relation === 'learned_from'),
    'where the level came from stays visible');
});

test('with two stories in one graph, a story is not told that its director held a world which only the other story\'s director read', async (t) => {
  const service = new LifeSimulationService();
  t.after(() => service.close());
  await service.initialize();
  const model = await service.registerModel({ requestId: 'model', model: {
    schema: 'life-sim-rust-model/v1', id: 'two-stories', time_unit: 'hour', revision: { number: 0, reason: 'Two stories.', provenance },
    processes: [{ id: 'door.open', value_type: { kind: 'scalar', bounds: { minimum: 0, maximum: 1 } }, initial_value: { kind: 'scalar', value: 0 },
      uncertainty: { kind: 'exact' }, unit: 'fraction', provenance, support: ['world'], access_scopes: [] }],
    decomposition: [], dependencies: [], laws: [], initial_claims: [],
    meaning_model: { schema: 'life-sim-rust-meaning-model/v1', concepts: [], referents: [],
      events: [{ id: 'ev.arrival', boundary: 'Leo comes home.', description: 'Leo comes home in the rain.', interval: { start: 3, end: 4 },
        process_ids: [], observation_process_ids: [], participants: {}, substrate: null, region: null, provenance }], event_referent_bindings: [],
      normalized_cuts: [{ id: 'cut.arrival', parent_event_id: 'ev.arrival', question: 'Does he knock?', unit: 'decision allocation', provenance,
        answers: [{ key: 'knock', weight: 0.6 }, { key: 'wait', weight: 0.3 }, { key: 'remainder', weight: 0.1 }] }] } } });
  const root = (id) => ({ id, node_type: 'story', role: 'document_root', epistemic_status: 'fictional_artifact', evidence_type: 'fictional_canon', access_scopes: [], provenance });
  let { graphHash } = await service.registerNarrativeGraph({ requestId: 'graph', narrativeGraph: { schema: 'life-sim-rust-narrative-graph/v1', id: 'two-graph',
    revision: { number: 0, reason: 'Two stories.', provenance }, source: { kind: 'model', model_hash: model.modelHash }, roots: ['book.a', 'book.b'], nodes: [root('book.a'), root('book.b')], edges: [] } });
  const accessScopes = ['author'];
  ({ graphHash } = await direct(service, { graphHash, requestId: 'direct.b', nodeId: 'direct.b', storyRootId: 'book.b', accessScopes, stage: 'world', directorId: 'reader', independent: false, summary: 'The world of book B holds.',
    findings: directorPrinciples.filter((item) => item.stage === 'world').map((item) => ({ principleId: item.id, verdict: 'holds', evidence: 'It holds in this small world.' })), ownFindings: [{ name: 'Size', verdict: 'holds', evidence: 'It is small.' }] }));
  ({ graphHash } = await drawDirection(service, { modelHash: model.modelHash, cutId: 'cut.arrival', seed: '1', record: { graphHash, requestId: 'draw.b', nodeId: 'draw.b', rootId: 'book.b', accessScopes, reason: 'Book B needs it.' } }));
  const route = async (storyRootId) => (await new StorytellingAddon(service).recordWorld({ graphHash, requestId: `route.${storyRootId}`, nodeId: `route.${storyRootId}`, storyRootId, authorId: 'editor', accessScopes, summary: 'The route.', world: {
    stage: 'route', parts: [{ id: 'part.1', title: 'The arrival', eventIds: ['ev.arrival'], focal: 'Leo', change: 'Leo asks aloud.', ends: 'Unanswered.' }], renderedOrder: 'One part, in order.',
    whyNotJumps: 'The test world has no modeled jumps.', risks: [{ risk: 'The silence reads as a trick.', repair: 'Keep the house ordinary.' }] } })).worldQuestions.map((item) => item.kind);
  assert.deepEqual(await route('book.b'), ['direction-after-draws']);
  assert.deepEqual(await route('book.a'), []);
});

test('the next step after a route names only tools this server offers', async (t) => {
  const { surfaceModes } = await import('../src/addon-config.mjs');
  const service = new LifeSimulationService();
  const before = { addons: process.env.MEANING_MODEL_ADDONS, surface: process.env.MEANING_MODEL_SURFACE };
  t.after(() => {
    service.close();
    for (const [key, value] of [['MEANING_MODEL_ADDONS', before.addons], ['MEANING_MODEL_SURFACE', before.surface]]) if (value === undefined) delete process.env[key]; else process.env[key] = value;
  });
  await service.initialize();
  const model = await service.registerModel({ requestId: 'model', model: {
    schema: 'life-sim-rust-model/v1', id: 'route-story', time_unit: 'hour', revision: { number: 0, reason: 'Route test.', provenance },
    processes: [{ id: 'door.open', value_type: { kind: 'scalar', bounds: { minimum: 0, maximum: 1 } }, initial_value: { kind: 'scalar', value: 0 },
      uncertainty: { kind: 'exact' }, unit: 'fraction', provenance, support: ['world'], access_scopes: [] }],
    decomposition: [], dependencies: [], laws: [], initial_claims: [],
    meaning_model: { schema: 'life-sim-rust-meaning-model/v1', concepts: [], referents: [],
      events: [{ id: 'ev.arrival', boundary: 'Leo comes home.', description: 'Leo comes home in the rain.', interval: { start: 3, end: 4 },
        process_ids: [], observation_process_ids: [], participants: {}, substrate: null, region: null, provenance }], event_referent_bindings: [] } } });
  const { graphHash } = await service.registerNarrativeGraph({ requestId: 'graph', narrativeGraph: { schema: 'life-sim-rust-narrative-graph/v1', id: 'route-graph',
    revision: { number: 0, reason: 'Route test.', provenance }, source: { kind: 'model', model_hash: model.modelHash }, roots: ['book'],
    nodes: [{ id: 'book', node_type: 'story', role: 'document_root', epistemic_status: 'fictional_artifact', evidence_type: 'fictional_canon', access_scopes: [], provenance }], edges: [] } });
  const nextStep = async (addons, surface) => {
    process.env.MEANING_MODEL_ADDONS = addons; process.env.MEANING_MODEL_SURFACE = surface;
    const nodeId = `route.${addons}.${surface}`;
    const step = (await new StorytellingAddon(service).recordWorld({ graphHash, exactRevision: true, requestId: nodeId, nodeId, storyRootId: 'book', authorId: 'editor', accessScopes: ['author'], summary: 'The route.', world: {
      stage: 'route', parts: [{ id: 'part.1', title: 'The arrival', eventIds: ['ev.arrival'], focal: 'Leo', change: 'Leo asks aloud.', ends: 'Unanswered.' }], renderedOrder: 'One part, in order.',
      whyNotJumps: 'The test world has no modeled jumps.', risks: [{ risk: 'The silence reads as a trick.', repair: 'Keep the house ordinary.' }] } })).nextStep;
    assert.deepEqual((step.match(/\blife_[a-z_]+[a-z]/gu) ?? []).filter((tool) => !surfaceModes().has(tool)), [], step);
    return step;
  };
  // With the route add-on alone there are no scene tools, and nothing takes a routePartId.
  const plain = await nextStep('storytelling,route', '');
  assert.match(plain, /life_passage_write/u);
  assert.doesNotMatch(plain, /scenes|routePartId/u);
  assert.equal(await nextStep('storytelling-pipeline', ''), 'Prepare scenes for the route parts; name each scene\'s routePartId.');
  assert.equal(await nextStep('storytelling', 'full'), 'Prepare scenes for the route parts; name each scene\'s routePartId.');
});
