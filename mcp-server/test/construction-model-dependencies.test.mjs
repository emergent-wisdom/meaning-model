import test from 'node:test';
import assert from 'node:assert/strict';
import { LifeSimulationService } from '../src/service.mjs';
import { exportConstructionHistory, importConstructionHistory, MODEL_REFERENCE_SCHEMA, viewerGraphHistory } from '../src/construction-record.mjs';
import { buildViewerData } from '../src/viewer-data.mjs';

const provenance = ['portable declared-model dependencies fixture'];
const model = (id, accessScopes = []) => ({ schema: 'life-sim-rust-model/v1', id, time_unit: 'year',
  revision: { number: 0, reason: 'A separate life model.', provenance },
  processes: [{ id: 'signal', value_type: { kind: 'scalar', bounds: { minimum: 0, maximum: 1 } },
    initial_value: { kind: 'scalar', value: 0 }, uncertainty: { kind: 'exact' }, unit: 'fraction', support: ['world'], access_scopes: accessScopes, provenance }],
  decomposition: [], dependencies: [], laws: [], initial_claims: [] });
const record = (id, nodeType, payload) => ({ id, node_type: nodeType, role: 'metadata', text: JSON.stringify(payload),
  render: 'exclude', training: 'exclude', epistemic_status: 'authored', evidence_type: 'report', authority: { source: 'fixture-agent', weight: 1 }, provenance });
const reference = (modelHash) => record('external.reference', 'model_reference', { schema: MODEL_REFERENCE_SCHEMA, modelHash, record: 'process:signal' });
const authorReader = (authorModelHash, readerModelHash = null) => record('world.author_reader', 'storytelling.world', {
  schema: 'meaning-model-story-author-record/v1', kind: 'world',
  data: { schema: 'meaning-model-story-world/v1', stage: 'author_reader',
    author: { personId: 'author', lifeModelHash: authorModelHash }, reader: readerModelHash ? { personId: 'reader', lifeModelHash: readerModelHash } : null } });
async function serviceFor(t) { const service = new LifeSimulationService(); await service.initialize(); t.after(() => service.close()); return service; }
async function graphFor(service, nodes = [], world = model('story-world')) {
  const source = await service.registerModel({ requestId: 'story-model', model: world });
  return service.registerNarrativeGraph({ requestId: 'graph', narrativeGraph: { schema: 'life-sim-rust-narrative-graph/v1', id: 'portable-work',
    revision: { number: 0, reason: 'Record declared external life dependencies.', provenance }, source: { kind: 'model', model_hash: source.modelHash }, roots: ['book'],
    nodes: [{ ...record('book', 'book', {}), role: 'document_root', text: '' }, ...nodes],
    edges: nodes.map((node, order) => ({ id: `book.${order}`, source: { kind: 'node', node_id: 'book' }, target: { kind: 'node', node_id: node.id }, family: 'structural', relation: 'contains', order, provenance })) } });
}

test('portable history includes explicit external author/reader lives and reference ancestry once, and restores them exactly', async (t) => {
  const source = await serviceFor(t), target = await serviceFor(t);
  const author = await source.registerModel({ requestId: 'author', model: model('author-life') });
  const successor = model('author-life'); successor.processes[0].initial_value.value = 0.6;
  successor.revision = { number: 1, previous_model_hash: author.modelHash, reason: 'The author life develops.', provenance };
  const later = await source.reviseModel({ requestId: 'author-later', previousModelHash: author.modelHash, model: successor });
  const reader = await source.registerModel({ requestId: 'reader', model: model('reader-life') });
  const graph = await graphFor(source, [reference(later.modelHash), authorReader(later.modelHash, reader.modelHash)]);
  const history = await exportConstructionHistory(source, { graphHash: graph.graphHash });
  assert.equal(history.models.length, 4, 'main world, author parent, author successor and reader are portable');
  assert.equal(history.models.filter((entry) => entry.modelHash === later.modelHash).length, 1);
  assert.ok(history.models.findIndex((entry) => entry.modelHash === author.modelHash) < history.models.findIndex((entry) => entry.modelHash === later.modelHash));
  const imported = await importConstructionHistory(target, { requestId: 'restore', history });
  assert.equal(imported.headGraphHash, graph.graphHash);
  for (const modelHash of [author.modelHash, later.modelHash, reader.modelHash]) {
    assert.deepEqual((await target.inspectModel({ modelHash, includeDefinition: true })).model,
      (await source.inspectModel({ modelHash, includeDefinition: true })).model);
  }
  assert.equal((await exportConstructionHistory(target, { graphHash: imported.headGraphHash })).bundleSha256, history.bundleSha256);
});

test('an external life with private records cannot be exported using public graph scopes', async (t) => {
  const service = await serviceFor(t);
  const life = await service.registerModel({ requestId: 'private-life', model: model('private-author-life', ['private-life']) });
  const graph = await graphFor(service, [authorReader(life.modelHash)]);
  await assert.rejects(exportConstructionHistory(service, { graphHash: graph.graphHash }), /scoped model record.*accessScopes/);
  const allowed = await exportConstructionHistory(service, { graphHash: graph.graphHash, accessScopes: ['private-life'] });
  assert.equal(allowed.models.length, 2);
  const view = await viewerGraphHistory(service, { graphHash: graph.graphHash, accessScopes: [] });
  await assert.rejects(buildViewerData(view), /scoped model record.*accessScopes/);
});

// Enough unchanged records that the engine keeps the smaller delta.
function changingWorld(scopes = []) {
  const world = model('story-world');
  for (let i = 0; i < 6; i++) world.processes.push({ ...structuredClone(world.processes[0]), id: 'other.' + i });
  world.processes[0].access_scopes = scopes;
  return world;
}
const revise = (service, previousGraphHash, number, change, accessScopes = []) => service.reviseNarrativeGraphByDelta({
  requestId: 'change-' + number, previousGraphHash, accessScopes,
  delta: { revision: { number, previous_graph_hash: previousGraphHash, reason: 'Edit ' + number, provenance }, ...change },
});
const nativeHistory = async (service, input) => (await service.queryNarrativeGraph({
  ...input, mode: 'full', includeContent: true, includeViewerHistory: true,
})).viewer_history;

test('a live history built from native changes agrees with a full portable replay, including model steps between graph writes', async (t) => {
  const service = await serviceFor(t);
  const life = await service.registerModel({ requestId: 'life', model: model('author') });
  const first = await graphFor(service, [authorReader(life.modelHash), record('draft', 'question', 'initial')], changingWorld());
  const initial = await service.queryNarrativeGraph({ graphHash: first.graphHash, mode: 'full', includeContent: true });
  let modelHash = initial.graph.source.model_hash;
  for (let number = 1; number <= 4; number++) {
    const next = changingWorld();
    next.processes[0].initial_value.value = number / 10;
    next.revision = { number, previous_model_hash: modelHash, reason: 'Change ' + number, provenance };
    ({ modelHash } = await service.reviseModel({ requestId: 'model-' + number, previousModelHash: modelHash, model: next }));
  }
  const changed = await revise(service, first.graphHash, 1, {
    source: { kind: 'model', model_hash: modelHash }, upsertNodes: [record('draft', 'question', 'revised')],
  });
  const removed = await revise(service, changed.graphHash, 2, { removeNodeIds: ['draft'], removeEdgeIds: ['book.1'] });
  const input = { graphHash: removed.graphHash, accessScopes: [] };
  const generatedAt = '2026-01-01T00:00:00Z';
  const history = await exportConstructionHistory(service, input);
  const expected = await buildViewerData({ history, generatedAt });
  assert.deepEqual(expected.steps.filter(s => s.kind === 'model').map(s => s.rev), [0, 1, 2, 3, 4]);
  const compact = await nativeHistory(service, input);
  assert.equal(compact.graphs.length, 3);
  assert.equal(compact.models.length, 5);
  assert.ok(compact.models.some(row => row.delta));
  assert.equal((await service.queryNarrativeGraph({ ...input, mode: 'full', includeContent: true })).viewer_history, undefined);
  assert.equal((await service.backend.call('query_narrative_graph', { narrative_graph_hash: input.graphHash,
    narrative_query: { mode: 'full', include_content: false, include_viewer_history: true } })).viewer_history, undefined);
  await assert.rejects(nativeHistory(service, { ...input, expectedGraphHash: first.graphHash }), /graph changed/);
  const plan = await viewerGraphHistory(service, input);
  const retained = [];
  for (const row of plan.history.models) {
    const original = history.models.find(m => m.modelHash === row.modelHash);
    const definition = await plan.readModel(row.modelHash);
    assert.deepEqual(definition, original.definition);
    retained.push({ definition, expected: original.definition });
  }
  for (const { definition, expected } of retained) assert.deepEqual(definition, expected);
  assert.deepEqual(await buildViewerData({ ...plan, generatedAt }), expected);
  const initialize = service.initialize.bind(service);
  service.initialize = async () => ({ ...await initialize(), narrative_understanding_graph: {} });
  assert.deepEqual(await buildViewerData({ ...await viewerGraphHistory(service, input), generatedAt }), expected);
});

test('a removed private note or link still prevents a public history, and later private changes do not affect earlier reads', async (t) => {
  const service = await serviceFor(t);
  const hidden = { ...record('private', 'question', 'Secret'), access_scopes: ['editor'] };
  const first = await graphFor(service, [hidden]);
  const removed = await revise(service, first.graphHash, 1, { removeNodeIds: ['private'], removeEdgeIds: ['book.0'] }, ['editor']);
  const link = { id: 'hidden-link', source: { kind: 'node', node_id: 'book' }, target: { kind: 'node', node_id: 'public' },
    family: 'structural', relation: 'contains', order: 0, provenance, access_scopes: ['reader'] };
  const both = await revise(service, removed.graphHash, 2, { upsertNodes: [record('public', 'question', 'ok')], upsertEdges: [link] });
  const final = await revise(service, both.graphHash, 3, { removeNodeIds: ['public'], removeEdgeIds: ['hidden-link'] }, ['reader']);
  for (const scopes of [[], ['editor'], ['reader']]) {
    const input = { graphHash: final.graphHash, accessScopes: scopes };
    assert.equal(await nativeHistory(service, input), null);
    await assert.rejects(viewerGraphHistory(service, input), /accessScopes|hide some/);
  }
  assert.equal((await nativeHistory(service, { graphHash: final.graphHash, accessScopes: ['editor', 'reader'] })).graphs.length, 4);
  assert.equal((await nativeHistory(service, { graphHash: removed.graphHash, accessScopes: ['editor'] })).graphs.length, 2);
});

test('a private process present only between graph writes is checked before returning any native changes', async (t) => {
  const service = await serviceFor(t);
  const first = await graphFor(service, [], changingWorld());
  const initial = await service.queryNarrativeGraph({ graphHash: first.graphHash, mode: 'full', includeContent: true });
  let modelHash = initial.graph.source.model_hash;
  for (let number = 1; number <= 2; number++) {
    const next = changingWorld(number === 1 ? ['author', 'private'] : []);
    next.revision = { number, previous_model_hash: modelHash, reason: 'Revision ' + number, provenance };
    ({ modelHash } = await service.reviseModel({ requestId: 'model-' + number, previousModelHash: modelHash, model: next }));
  }
  const { graphHash } = await revise(service, first.graphHash, 1, { source: { kind: 'model', model_hash: modelHash } });
  const partial = { graphHash, accessScopes: ['author'] };
  assert.equal(await nativeHistory(service, partial), null);
  await assert.rejects(buildViewerData(await viewerGraphHistory(service, partial)), /accessScopes are insufficient/);
  const allowed = { graphHash, accessScopes: ['private', 'author'] };
  assert.equal((await nativeHistory(service, allowed)).models.length, 3);
  assert.equal((await buildViewerData(await viewerGraphHistory(service, allowed))).modelHash, modelHash);
});

test('missing explicitly referenced models refuse export with the declaring node and repair instruction', async (t) => {
  for (const node of [reference('a'.repeat(64)), authorReader('b'.repeat(64))]) {
    const service = await serviceFor(t); const graph = await graphFor(service, [node]);
    await assert.rejects(exportConstructionHistory(service, { graphHash: graph.graphHash }), (error) => {
      assert.match(error.message, new RegExp(node.id.replaceAll('.', '\\.')));
      assert.match(error.message, /Import or restore that declared model and its ancestry/);
      assert.match(error.message, /no incomplete bundle was exported/); return true;
    });
  }
});

test('standalone exports remain one model and arbitrary JSON hashes do not create dependencies', async (t) => {
  const service = await serviceFor(t);
  const graph = await graphFor(service, [record('ordinary.note', 'understanding.note', {
    schema: 'arbitrary-notes/v1', lifeModelHash: 'a'.repeat(64), modelHash: 'b'.repeat(64), quoted: { schema: MODEL_REFERENCE_SCHEMA, modelHash: 'c'.repeat(64) } })]);
  const history = await exportConstructionHistory(service, { graphHash: graph.graphHash });
  assert.equal(history.models.length, 1);
  const target = await serviceFor(t);
  assert.equal((await importConstructionHistory(target, { requestId: 'restore-standalone', history })).headGraphHash, graph.graphHash);
});
