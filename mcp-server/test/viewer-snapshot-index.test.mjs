import test from 'node:test';
import assert from 'node:assert/strict';
import { snapshotGraph, snapshotRows, searchableNodes } from '../viewer/public/snapshot-index.js';
import { buildSearchIndex } from '../viewer/public/search.js';
import { buildModelGraph } from '../viewer/public/model-graph.js';

function fixture() {
  const events = [{ id: 'a', label: 'Meeting' }, { id: 'b' }];
  const model = { id: 'm', time_unit: 'year', processes: [{ id: 'work' }], meaning_model: {
    events, event_relations: [{ id: 'r', kind: 'causes', source_event_id: 'a', target_event_id: 'b' }],
    normalized_cuts: [{ id: 'c', parent_event_id: 'a', question: 'Result', answers: [{ key: 'win', weight: 1 }] }],
  } };
  const graph = { nodes: [{ id: 'n', text: 'Whose move?' }], edges: [
    { source: { kind: 'node', node_id: 'n' }, target: { kind: 'anchor', anchor_kind: 'event', anchor_id: 'a' }, relation: 'about' },
    { source: { kind: 'node', node_id: 'n' }, target: { kind: 'node', node_id: 'missing' }, relation: 'contains' },
  ] };
  return { model, graph };
}

test('the first search and later searches find the very same native records with and without a linked graph', () => {
  const inspection = fixture(), data = { inspection };
  const records = searchableNodes(inspection);
  assert.ok(!records.some((n) => n.unresolved || n.kind === 'normalized_cut_answer'));
  const all = buildModelGraph(inspection);
  const index = buildSearchIndex(data, all);
  assert.ok(index.some((i) => i.id === 'n'));
  assert.deepEqual(buildSearchIndex(data), index);
  const cached = snapshotGraph(inspection);
  assert.deepEqual(cached, all);
  assert.equal(searchableNodes(inspection), cached.nodes);
  assert.equal(snapshotGraph(inspection), cached);
  assert.deepEqual(buildSearchIndex(data), index);
});

test('a later compact part and different models with identical ids cannot share stale notes', () => {
  const inspection = fixture(), { graph, model } = inspection;
  delete inspection.graph;
  const before = snapshotGraph(inspection);
  inspection.graph = graph;
  assert.ok(searchableNodes(inspection).some((n) => n.nativeId === 'n'));
  assert.notEqual(snapshotGraph(inspection), before);
  const other = { model, graph: { nodes: [] } };
  assert.ok(!snapshotGraph(other).nodes.some((n) => n.nativeId === 'n'));
  assert.notEqual(snapshotRows(other), snapshotRows(inspection));
  assert.equal(snapshotRows(inspection), snapshotRows(inspection));
});
