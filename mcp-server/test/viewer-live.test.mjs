import test from 'node:test';
import assert from 'node:assert/strict';
import { request } from 'node:http';
import { createModelViewer, modelViewerSchema } from '../src/viewer-server.mjs';
import { followedGraphHead, newestWrittenDescendant } from '../src/viewer-live.mjs';

const hash = (n) => n.toString(16).padStart(64, '0');
const modelHash = hash(1), rootHash = hash(101);
function fixture(t) {
  let now = 10_000; t.mock.method(Date, 'now', () => now);
  const models = new Map([[modelHash, { schema: 'life-sim-rust-model/v1', id: 'story-world',
    revision: { number: 0, reason: 'Start', provenance: [] }, time_unit: 'hour', processes: [],
    meaning_model: { events: [], referents: [], normalized_cuts: [] } }]]);
  const graphs = new Map(); const calls = [];
  function add(id, previous = null, { model = modelHash, scope = [], text = `Saved text ${id}` } = {}) {
    const graph = { schema: 'life-sim-rust-narrative-graph/v1', id: 'growing-story', source: { kind: 'model', model_hash: model },
      revision: { number: previous ? graphs.get(previous).revision.number + 1 : 0, ...(previous ? { previous_graph_hash: previous } : {}), reason: 'Saved', provenance: [] },
      roots: ['story'], nodes: [{ id: 'story', node_type: 'story', role: 'document_root', text, render: 'include', training: 'exclude', access_scopes: scope }], edges: [] };
    graphs.set(id, graph); now += 2_000; return graph;
  }
  add(rootHash);
  const service = {
    async inspectModel({ modelHash }) {
      const model = models.get(modelHash);
      return { modelHash, model, summary: model ? { id: model.id, revision: model.revision } : null };
    },
    async validateModel({ model }) { return { modelHash: [...models].find(([, definition]) => definition === model)?.[0] }; },
    async listNarrativeRevisions({ graphId }) {
      assert.equal(graphId, 'growing-story');
      const revisions = [...graphs].map(([graph_hash, graph]) => ({ graph_hash, previous_graph_hash: graph.revision.previous_graph_hash ?? null }));
      return { revisions, heads: revisions.filter((item) => !revisions.some((other) => other.previous_graph_hash === item.graph_hash)).map((item) => item.graph_hash) };
    },
    async queryNarrativeGraph(input) {
      calls.push(structuredClone(input)); const graph = graphs.get(input.graphHash);
      const visible = (node) => !node.access_scopes.length || node.access_scopes.some((scope) => input.accessScopes.includes(scope));
      return { graph_hash: input.graphHash, content_included: true,
        graph: { ...graph, node_count: graph.nodes.length, edge_count: 0, root_count: 1 },
        roots: graph.roots, nodes: graph.nodes.filter(visible), edges: [] };
    },
    async renderNarrativeGraph(input) {
      const graph = graphs.get(input.graphHash);
      return { roots: graph.roots, units: graph.nodes.map((node) => ({ node_id: node.id, node_type: node.node_type, role: node.role, text: node.text })) };
    },
  };
  const viewer = createModelViewer(service); t.after(() => viewer.close());
  const json = async (opened, path) => { const response = await fetch(new URL(`data/${path}.json`, opened.url)); assert.equal(response.status, 200); return response.json(); };
  // A model revision recorded through the server, as life_series_record or a revision records one.
  const writes = [];
  const record = (id, previous, events) => {
    models.set(id, { ...structuredClone(models.get(previous)), revision: { number: models.get(previous).revision.number + 1, previous_model_hash: previous, reason: 'Recorded', provenance: [] },
      meaning_model: { events, referents: [], normalized_cuts: [] } });
    writes.push({ modelHash: id, previousModelHash: previous }); now += 2_000;
  };
  service.newestModelDescendant = (anchor) => newestWrittenDescendant(writes, anchor);
  return { viewer, add, models, graphs, calls, json, record, service };
}

test('views are exact snapshots by default; live works for a graph or a model', () => {
  assert.equal(modelViewerSchema.parse({ modelHash }).mode, 'snapshot');
  assert.equal(modelViewerSchema.parse({ graphHash: rootHash, mode: 'live' }).mode, 'live');
  assert.equal(modelViewerSchema.parse({ modelHash, mode: 'live' }).mode, 'live');
  assert.equal(modelViewerSchema.safeParse({ graphHash: rootHash, modelHash, mode: 'live' }).success, false);
});

test('a live link fills as revisions are recorded: a model-only view and a graph view follow the model the server writes', async (t) => {
  const f = fixture(t);
  const byModel = await f.viewer.open({ modelHash, mode: 'live' }), byGraph = await f.viewer.open({ graphHash: rootHash, mode: 'live' });
  const exact = await f.viewer.open({ modelHash });
  assert.deepEqual((await f.json(byModel, 'model')).viewerLive, { mode: 'live', graphHash: null, modelHash });
  // A poll before anything changes must not stop the view from following what is recorded next.
  assert.equal((await f.json(byModel, 'live')).modelHash, modelHash);
  assert.equal((await f.json(byGraph, 'live')).modelHash, modelHash);
  f.record(hash(2), modelHash, [{ id: 'first', boundary: 'A first reading', interval: { start: 0, end: 1 } }]);
  f.record(hash(3), hash(2), [{ id: 'first', boundary: 'A first reading', interval: { start: 0, end: 1 } }, { id: 'second', boundary: 'A second reading', interval: { start: 1, end: 2 } }]);
  assert.deepEqual(await f.json(byModel, 'live'), { mode: 'live', status: 'following', graphHash: null, modelHash: hash(3), pollIntervalMs: 2000, message: 'Live · saved revisions' });
  const grown = await f.json(byModel, 'model');
  assert.equal(grown.modelHash, hash(3)); assert.equal(grown.viewerLive.modelHash, hash(3));
  assert.deepEqual(grown.inspection.model.meaning_model.events.map((event) => event.id), ['first', 'second']);
  assert.deepEqual(grown.steps.filter((step) => step.kind === 'model').map((step) => step.rev), [0, 1, 2], 'each recorded revision is its own construction step');
  // Each new revision is read once: the next rebuild reads only what was recorded since.
  const inspected = []; const inspect = f.service.inspectModel;
  f.service.inspectModel = async (input) => { inspected.push(input.modelHash); return inspect(input); };
  f.record(hash(4), hash(3), ['first', 'second', 'third'].map((id, i) => ({ id, boundary: `Reading ${id}`, interval: { start: i, end: i + 1 } })));
  assert.equal((await f.json(byModel, 'live')).modelHash, hash(4));
  assert.deepEqual(inspected.filter((id) => id !== modelHash), [hash(4)], 'only the new revision is read again');
  f.service.inspectModel = inspect;
  const underGraph = await f.json(byGraph, 'live');
  assert.equal(underGraph.graphHash, rootHash, 'the graph has not moved'); assert.equal(underGraph.modelHash, hash(4), 'its model has');
  assert.equal((await f.json(byGraph, 'model')).inspection.model.meaning_model.events.length, 3);
  assert.equal((await f.json(exact, 'live')).mode, 'snapshot');
  assert.equal((await f.json(exact, 'model')).modelHash, modelHash, 'an exact link keeps its revision');
});

test('one live URL advances saved prose and graph-bound model changes while an exact URL stays unchanged', async (t) => {
  const f = fixture(t), exact = await f.viewer.open({ graphHash: rootHash }), live = await f.viewer.open({ graphHash: rootHash, mode: 'live' });
  assert.equal(live.mode, 'live');
  const before = await f.json(exact, 'model');
  assert.equal((await f.json(live, 'model')).viewerLive.graphHash, rootHash);
  const nextModel = hash(2), next = hash(102);
  f.models.set(nextModel, { ...structuredClone(f.models.get(modelHash)), revision: { number: 1, previous_model_hash: modelHash, reason: 'New Event', provenance: [] },
    meaning_model: { events: [{ id: 'new', boundary: 'Newly saved event', interval: { start: 0, end: 1 } }], referents: [], normalized_cuts: [] } });
  assert.equal((await f.json(live, 'live')).graphHash, rootHash, 'a model the server did not record is not adopted');
  f.add(next, rootHash, { model: nextModel, text: '# The story has grown' });
  assert.deepEqual(await f.json(live, 'live'), { mode: 'live', status: 'following', graphHash: next, modelHash: nextModel, pollIntervalMs: 2000, message: 'Live · saved revisions' });
  const after = await f.json(live, 'model');
  assert.equal(after.modelHash, nextModel); assert.equal(after.headGraphHash, next);
  assert.equal(after.story.units[0].text, '# The story has grown');
  assert.equal(after.inspection.model.meaning_model.events[0].id, 'new');
  assert.deepEqual(await f.json(exact, 'model'), before);
  assert.equal((await f.json(exact, 'live')).mode, 'snapshot');
});

test('a later fork from an already passed ancestor pauses without choosing either branch', async (t) => {
  const f = fixture(t), live = await f.viewer.open({ graphHash: rootHash, mode: 'live' });
  f.add(hash(102), rootHash); assert.equal((await f.json(live, 'live')).graphHash, hash(102));
  const before = await f.json(live, 'model');
  f.add(hash(103), rootHash, { text: 'Other branch' }); f.add(hash(104), hash(102));
  const status = await f.json(live, 'live');
  assert.equal(status.status, 'branched'); assert.equal(status.graphHash, hash(102));
  assert.deepEqual(await f.json(live, 'model'), before);
  const chosen = await f.viewer.open({ graphHash: hash(102), mode: 'live' });
  assert.equal((await f.json(chosen, 'live')).graphHash, hash(104), 'opening an explicit branch defines a new unambiguous lineage');
});

test('live revision following retains declared book/life groups and exact life snapshots', async (t) => {
  const f = fixture(t), authorModel = hash(20);
  f.models.set(authorModel, { ...structuredClone(f.models.get(modelHash)), id: 'author-world' });
  const declaration = { id: 'author-life', node_type: 'storytelling.world', role: 'metadata', subject: 'story',
    render: 'exclude', training: 'exclude', access_scopes: [], text: JSON.stringify({
      schema: 'meaning-model-story-author-record/v1', kind: 'world',
      data: { schema: 'meaning-model-story-world/v1', stage: 'author_reader',
        author: { lifeModelHash: authorModel, personId: 'author', name: 'The writer', mode: 'invented' }, reader: null },
    }) };
  f.graphs.get(rootHash).nodes.push(declaration);
  const opened = await f.viewer.open({ graphHash: rootHash, mode: 'live' });
  const before = await f.json(opened, 'views');
  assert.deepEqual(before[0].relatedViews, [{ url: before[1].url, role: 'author' }]);
  const next = f.add(hash(102), rootHash, { text: 'A new saved passage' }); next.nodes.push(declaration);
  assert.equal((await f.json(opened, 'live')).graphHash, hash(102));
  const after = await f.json(opened, 'views');
  assert.equal(after[0].graphHash, hash(102));
  assert.deepEqual(after[0].relatedViews, before[0].relatedViews);
  assert.deepEqual(after[1], before[1]);
  assert.equal((await f.json(after[1], 'live')).mode, 'snapshot');
});

for (const hidden of ['graph', 'model']) test(`new private ${hidden} records retain the last authorized revision and never widen scopes`, async (t) => {
  const f = fixture(t), live = await f.viewer.open({ graphHash: rootHash, mode: 'live', accessScopes: ['author'] });
  const before = await f.json(live, 'model');
  const privateModel = hash(3);
  f.models.set(privateModel, { ...structuredClone(f.models.get(modelHash)), processes: [{ id: 'SECRET_PROCESS', access_scopes: ['new-private'] }] });
  f.add(hash(102), rootHash, hidden === 'graph' ? { scope: ['new-private'], text: 'SECRET_PROSE' } : { model: privateModel });
  const status = await f.json(live, 'live');
  assert.equal(status.status, 'unavailable'); assert.equal(status.graphHash, rootHash);
  assert.doesNotMatch(JSON.stringify(status), /SECRET/);
  assert.deepEqual(await f.json(live, 'model'), before);
  assert.ok(f.calls.every((input) => input.accessScopes.join() === 'author'));
});

test('live endpoint preserves token, method, Host and Origin guards', async (t) => {
  const f = fixture(t), live = await f.viewer.open({ graphHash: rootHash, mode: 'live' }), url = new URL('data/live.json', live.url);
  for (const options of [{ method: 'POST' }, { headers: { Origin: 'https://outside.example' } }, { headers: { Host: 'outside.example' } }]) {
    const response = await new Promise((resolve, reject) => {
      const req = request(url, options, (res) => { let body = ''; res.on('data', (chunk) => { body += chunk; }); res.on('end', () => resolve({ status: res.statusCode, body })); });
      req.on('error', reject); req.end();
    });
    assert.ok(response.status >= 400); assert.doesNotMatch(response.body, /graphHash/);
  }
  assert.equal((await fetch(new URL('/unissued/data/live.json', url))).status, 404);
});

test('lineage resolver ignores unrelated branches and refuses missing or cyclic ancestry', () => {
  const rows = (pairs) => ({ revisions: pairs.map(([graph_hash, previous_graph_hash]) => ({ graph_hash, previous_graph_hash })) });
  assert.deepEqual(followedGraphHead(rows([['a', null], ['b', 'a'], ['x', null], ['y', 'x'], ['z', 'x']]), 'a'), { status: 'following', graphHash: 'b' });
  assert.deepEqual(followedGraphHead(rows([['a', 'b'], ['b', 'a']]), 'a'), { status: 'unavailable' });
  assert.deepEqual(followedGraphHead(rows([['a', null]]), 'missing'), { status: 'unavailable' });
});

test('the graph viewer can replay more model history than it holds at once', async (t) => {
  const { exportConstructionHistory, viewerGraphHistory } = await import('../src/construction-record.mjs');
  const { buildViewerData } = await import('../src/viewer-data.mjs');
  const f = fixture(t);
  const initial = f.models.get(modelHash);
  initial.description = 'A long chapter. '.repeat(5_000);
  f.record(hash(2), modelHash, [{ id: 'later', boundary: 'Second step', interval: { start: 0, end: 1 } }]);
  f.record(hash(3), hash(2), [{ id: 'later', boundary: 'Third step', interval: { start: 0, end: 1 } }]);
  f.add(hash(102), rootHash, { model: hash(2) });
  f.add(hash(103), hash(102), { model: hash(3) });
  const input = { graphHash: hash(103), accessScopes: [] };
  const full = await exportConstructionHistory(f.service, input);
  const maximumBytes = 120_000;
  await assert.rejects(exportConstructionHistory(f.service, input, { maximumBytes }), /exceeds/);
  const streamed = await viewerGraphHistory(f.service, input, { maximumBytes });
  assert.equal(streamed.history.models.length, 3);
  assert.ok(streamed.history.models.every((m) => !m.definition));
  assert.ok(Buffer.byteLength(JSON.stringify(streamed.history)) < maximumBytes);
  const generatedAt = '2026-01-01T00:00:00.000Z';
  assert.deepEqual(await buildViewerData({ ...streamed, generatedAt }), await buildViewerData({ history: full, generatedAt }));
  const live = await f.viewer.open({ ...input, mode: 'live' });
  assert.equal(live.modelHash, hash(3));
  assert.equal((await f.json(live, 'model')).inspection.model.description, initial.description);
  f.record(hash(4), hash(3), [{ id: 'last', boundary: 'Fourth step', interval: { start: 3, end: 4 } }]);
  assert.equal((await f.json(live, 'live')).modelHash, hash(4));
  const next = await f.json(live, 'model');
  assert.deepEqual(next.steps.filter((step) => step.kind === 'model').map((step) => step.rev), [0, 1, 2, 3]);
  assert.equal(next.inspection.model.meaning_model.events[0].id, 'last');
});

test('scopes on earlier model revisions still apply when opening a later graph', async (t) => {
  const f = fixture(t);
  f.record(hash(2), modelHash, []);
  f.models.get(modelHash).processes = [{ id: 'old', access_scopes: ['earlier'] }];
  f.add(hash(102), rootHash, { model: hash(2) });
  await assert.rejects(f.viewer.open({ graphHash: hash(102), mode: 'live' }), /accessScopes are insufficient/);
  const live = await f.viewer.open({ graphHash: hash(102), mode: 'live', accessScopes: ['earlier'] });
  assert.equal(live.modelHash, hash(2));
});
