// The views and search read the same snapshot. Keep the projections separate
// from the mutable state of each renderer and let the snapshot own their lifetime.
// A live update opens a new snapshot. A compact snapshot may also gain its graph
// after the time view has opened, so a change of graph invalidates the index.
import { buildModelGraph, declaredModelNodes } from './model-graph.js';
import { cutTrajectories } from './cut-trajectories.js';
import { typedScalarTrajectories } from './scalar-trajectories.js';

const graphs = new WeakMap(), rows = new WeakMap();

function existingGraph(inspection) {
  const prior = graphs.get(inspection);
  if (prior && prior.model === inspection.model && prior.graph === inspection.graph) return prior.projection;
}

export function snapshotGraph(inspection = {}) {
  const cached = existingGraph(inspection);
  if (cached) return cached;
  const projection = buildModelGraph(inspection);
  graphs.set(inspection, { model: inspection.model, graph: inspection.graph, projection });
  return projection;
}

export function searchableNodes(inspection = {}) {
  return existingGraph(inspection)?.nodes ?? declaredModelNodes(inspection);
}

export function snapshotRows(data) {
  if (!rows.has(data)) rows.set(data, { cuts: cutTrajectories(data), scalars: typedScalarTrajectories(data) });
  return rows.get(data);
}
