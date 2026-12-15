// Rebind a model-bound narrative graph to a successor model as one complete immutable
// revision: keep every node, drop only edges anchored to predecessor model hashes.
import * as z from 'zod/v4';
import { descendantHeads } from './graph-head.mjs';

const id = z.string().trim().min(1).max(1_024);
const hash = z.string().length(64);
import { stripEdgeForRevision, stripNodeForRevision } from './narrative-fields.mjs';
import { definitionFromCompleteView, narrativeDefinitionDelta } from './narrative-delta.mjs';
import { anchoredModelRecord, parseValueSeriesPointPath, valueAtFromProvenance } from './construction-record.mjs';
import { branchesAlong, modelLineageSteps } from './model-lineage.mjs';
export { NODE_FIELDS, EDGE_FIELDS, stripNodeForRevision, stripEdgeForRevision } from './narrative-fields.mjs';

export const narrativeRebindSchema = z.object({
  requestId: z.string().trim().min(1).max(256),
  graphHash: hash,
  modelHash: hash,
  accessScopes: z.array(id).max(32).default([]),
  reason: z.string().trim().min(1).max(4_000).default('Rebind the narrative graph to a successor model revision.'),
}).strict();

export async function assertModelSuccessor(service, previousModelHash, modelHash) {
  const steps = await modelLineageSteps(service, previousModelHash, modelHash);
  if (steps === null) throw new Error(`Model ${modelHash} is not a successor of the graph's bound model ${previousModelHash}; rebinding to an unrelated model is refused.`);
  // A branch is hypothetical and has its own graph: moving a graph across a fork revision would make the branch's
  // assumed records the graph's history.
  const transition = await branchesAlong(service, modelHash, { stopAt: previousModelHash });
  if (transition.truncated) throw new Error('The model ancestry could not be checked completely; rebinding across an uncertain branch is refused.');
  const entered = transition.branches;
  if (entered.length) {
    const branch = entered.at(-1);
    throw new Error(`Model ${modelHash.slice(0, 12)} lies in branch ${branch.branch} of stage ${branch.stageId}, forked at ${branch.forkModelHash.slice(0, 12)}. A branch is hypothetical and keeps its own graph (future.${branch.stageId}.${branch.branch}); this graph stays on its own line. Rebind it to a revision outside the branch, or record the work in the branch's graph.`);
  }
  return steps;
}

export function assertCompleteNarrativeView(view, graphHash) {
  if (view.graph_hash !== graphHash || view.content_included !== true) throw new Error('The exact content-included graph revision is required.');
  for (const [field, count] of [['nodes', 'node_count'], ['edges', 'edge_count'], ['roots', 'root_count']]) {
    if (!Array.isArray(view[field]) || !Number.isSafeInteger(view.graph?.[count]) || view[field].length !== view.graph[count]) {
      throw new Error('Rebind and ingest require the complete graph; include every existing node, edge, and root in accessScopes.');
    }
  }
  if ((view.returned_node_count !== undefined && view.returned_node_count !== view.nodes.length)
    || (view.returned_edge_count !== undefined && view.returned_edge_count !== view.edges.length)) throw new Error('Rebind requires the complete graph, not a truncated projection.');
  if (!Number.isSafeInteger(view.graph?.revision?.number) || view.graph.revision.number < 0 || view.graph.revision.number >= Number.MAX_SAFE_INTEGER) throw new Error('The graph requires an exact safe revision clock.');
  if (view.nodes.some((node) => node.content_included === false || node.boundary === true)) throw new Error('The complete graph requires all node content.');
}

// Validate the immutable predecessor before a compound operation writes its model.
export async function preflightNarrativeRebind(service, { graphHash, modelHash, accessScopes }) {
  const view = await service.queryNarrativeGraph({ graphHash, expectedGraphHash: graphHash, mode: 'full', includeContent: true, accessScopes: [...new Set(accessScopes)].sort() });
  buildRebindSuccessor(view, { graphHash, modelHash, reason: 'Preflight only.', provenance: [] });
  await assertModelSuccessor(service, view.graph.source.model_hash, modelHash);
  return view;
}

function remapValueSeriesEndpoint(endpoint, edge, previousModel, successorModel, remapped, removed) {
  if (endpoint?.kind !== 'anchor' || endpoint.anchor_kind !== 'value_series' || !successorModel) {
    return { endpoint, extraProvenance: [] };
  }
  const parsedPath = parseValueSeriesPointPath(endpoint.path);
  if (!parsedPath) return { endpoint, extraProvenance: [] };
  const { index: oldIndex, suffix } = parsedPath;
  const seriesId = endpoint.anchor_id;
  const previousSeries = (previousModel?.value_series ?? []).find((series) => series.id === seriesId);
  const successorSeries = (successorModel?.value_series ?? []).find((series) => series.id === seriesId);
  if (!successorSeries) return { endpoint, extraProvenance: [] };
  const targetTime = valueAtFromProvenance(edge, seriesId) ?? previousSeries?.points?.[oldIndex]?.time ?? null;
  if (targetTime === null || !Number.isFinite(targetTime)) return { endpoint, extraProvenance: [] };
  const newIndex = (successorSeries.points ?? []).findIndex((point) => point.time === targetTime);
  if (newIndex >= 0) {
    const newPath = `/points/${newIndex}${suffix}`;
    const marker = `value-at:${seriesId}=${targetTime}`;
    const missingMarker = !(edge.provenance ?? []).includes(marker);
    if (newIndex === oldIndex && !missingMarker) return { endpoint, extraProvenance: [] };
    if (newIndex !== oldIndex) {
      remapped.push({ edgeId: edge.id, seriesId, time: targetTime, fromPath: endpoint.path, toPath: newPath });
    }
    return {
      endpoint: newIndex === oldIndex ? endpoint : { ...endpoint, path: newPath },
      extraProvenance: missingMarker ? [marker] : [],
    };
  }
  // The anchored point was removed while the series still exists: keep the series anchor without a stale index
  // and mark the removal so life_revision_check flags dependent thoughts.
  removed.push({ edgeId: edge.id, seriesId, time: targetTime, formerPath: endpoint.path });
  const { path: _dropped, ...withoutPath } = endpoint;
  return {
    endpoint: withoutPath,
    extraProvenance: [`value-point-removed:${seriesId}@${targetTime}`],
  };
}

export function buildRebindSuccessor(view, { graphHash, modelHash, modelId = null, previousModel = null, successorModel = null, reason, provenance }) {
  if (view.graph_hash !== graphHash) throw new Error('Rebind must read the exact requested graph revision.');
  if (!view.content_included) throw new Error('Rebind requires a content-included full graph read.');
  assertCompleteNarrativeView(view, graphHash);
  const source = view.graph?.source;
  if (source?.kind !== 'model') throw new Error(`Rebind supports model-bound graphs only; this graph is bound to a ${source?.kind ?? 'missing'} source.`);
  // A model anchor may name the model by hash or by its stable id; only anchors to a predecessor hash are dropped.
  const dropped = view.edges.filter((edge) => edge.target?.kind === 'anchor' && edge.target?.anchor_kind === 'model'
    && edge.target?.anchor_id !== modelHash && (modelId === null || edge.target?.anchor_id !== modelId)).map((edge) => edge.id);
  const droppedSet = new Set(dropped);
  const remappedValueSeriesAnchors = [];
  const removedValuePointAnchors = [];
  const edges = view.edges.filter((edge) => !droppedSet.has(edge.id)).map((rawEdge) => {
    const edge = stripEdgeForRevision(rawEdge);
    const src = remapValueSeriesEndpoint(edge.source, edge, previousModel, successorModel, remappedValueSeriesAnchors, removedValuePointAnchors);
    const tgt = remapValueSeriesEndpoint(edge.target, edge, previousModel, successorModel, remappedValueSeriesAnchors, removedValuePointAnchors);
    const extra = [...src.extraProvenance, ...tgt.extraProvenance];
    if (!extra.length && src.endpoint === edge.source && tgt.endpoint === edge.target) return edge;
    return { ...edge, source: src.endpoint, target: tgt.endpoint, provenance: [...new Set([...(edge.provenance ?? []), ...extra])] };
  });
  const successor = {
    schema: 'life-sim-rust-narrative-graph/v1',
    id: view.graph.id,
    revision: { number: view.graph.revision.number + 1, previous_graph_hash: graphHash, reason, provenance },
    source: { kind: 'model', model_hash: modelHash },
    roots: view.roots,
    nodes: view.nodes.map(stripNodeForRevision),
    edges,
  };
  return { successor, droppedModelAnchorEdgeIds: dropped, remappedValueSeriesAnchors, removedValuePointAnchors, previousModelHash: source.model_hash };
}

// A compound write first rebinds and can then add several batches of notes. Only
// the last graph includes them all. Keep the original receipt under graph.
export function boundGraphResult(result, check) {
  const { modelHash, graph: { graphHash } } = result;
  return { modelHash, graphHash,
    nextStep: 'Continue with this graphHash and modelHash. They are already bound.' + (check ? ' Run life_revision_check with revisionCheck.arguments.' : ''),
    ...(check ? { revisionCheck: { ...check, arguments: { ...check.arguments, graphHash } } } : {}),
    ...result };
}

// A public rebind names an exact revision. Never advance it behind the caller's
// back. Successful retries go through the engine's full payload equality check.
async function checkRebindHead(service, input, view) {
  if (service.narrativeRevisionReceipt(input.requestId)) return;
  const listing = await service.listNarrativeRevisions({ graphId: view.graph.id });
  const { self, heads } = descendantHeads(listing, input.graphHash);
  if (self?.is_head) return;
  let hint = 'Check life_saved_work_list with the same accessScopes and select the intended head.';
  if (heads.length === 1) {
    const current = await service.queryNarrativeGraph({ graphHash: heads[0], expectedGraphHash: heads[0],
      mode: 'skeleton', includeContent: false, accessScopes: input.accessScopes });
    if (current.visible_node_count > 0) {
      hint = `Check graphHash ${heads[0]}. ` + (current.graph.source?.model_hash === input.modelHash
        ? 'It is already bound to this model. Continue from it and run life_revision_check.'
        : 'If that is the work to keep, rebind from it.');
    }
  }
  const why = heads.length > 1 ? 'The graph has branched.' : 'This graph revision is no longer a head.';
  throw new Error(`${why} Rebinding it would fork the graph. Nothing was written. ${hint} To branch deliberately from this earlier revision, set allowBranch: true.`);
}

export async function rebindNarrativeGraph(service, raw, { requireHead = false } = {}) {
  const input = narrativeRebindSchema.parse(raw);
  const accessScopes = [...new Set(input.accessScopes)].sort();
  const view = await service.queryNarrativeGraph({ graphHash: input.graphHash, expectedGraphHash: input.graphHash, mode: 'full', includeContent: true, accessScopes });
  if (requireHead) {
    assertCompleteNarrativeView(view, input.graphHash);
    await checkRebindHead(service, input, view);
  }
  const provenance = ['Meaning Model narrative rebind v1', `rebind:${input.graphHash.slice(0, 12)}->model:${input.modelHash.slice(0, 12)}`];
  const prevHash = view.graph?.source?.model_hash ?? null;
  const needsPreviousModel = Boolean(prevHash) && (view.edges ?? []).some((edge) => [edge.source, edge.target].some((ep) => ep?.kind === 'anchor'
    && ep.anchor_kind === 'value_series' && parseValueSeriesPointPath(ep.path) !== null
    && valueAtFromProvenance(edge, ep.anchor_id) === null));
  const [previousInspected, successorModel] = await Promise.all([
    needsPreviousModel
      ? service.inspectModel({ modelHash: prevHash, includeDefinition: true }).then((res) => {
        if (!res?.model) throw new Error(`Rebind requires predecessor model ${prevHash.slice(0, 12)} to remap unstamped value_series point anchors safely.`);
        return res;
      })
      : Promise.resolve(null),
    service.inspectModel({ modelHash: input.modelHash, includeDefinition: true }),
  ]);
  const modelId = typeof successorModel?.model?.id === 'string' ? successorModel.model.id : null;
  const { successor, droppedModelAnchorEdgeIds, remappedValueSeriesAnchors, removedValuePointAnchors, previousModelHash } = buildRebindSuccessor(view, {
    graphHash: input.graphHash, modelHash: input.modelHash, modelId,
    previousModel: previousInspected?.model ?? null, successorModel: successorModel?.model ?? null,
    reason: input.reason, provenance,
  });
  if (previousModelHash === input.modelHash) throw new Error('The graph is already bound to this model.');
  // A successor that removes a record the graph anchors to would orphan those notes; say which, and what to do instead.
  const orphaned = successor.edges.filter((edge) => edge.target?.kind === 'anchor' && edge.target.anchor_kind !== 'model'
    && successorModel?.model && anchoredModelRecord(successorModel.model, edge.target.anchor_kind, edge.target.anchor_id, input.modelHash) === null);
  if (orphaned.length) {
    const listed = orphaned.slice(0, 10).map((edge) => `${edge.source?.node_id ?? edge.id} → ${edge.target.anchor_kind}:${edge.target.anchor_id}`).join('; ');
    throw new Error(`The successor model removes ${new Set(orphaned.map((edge) => `${edge.target.anchor_kind}:${edge.target.anchor_id}`)).size} record(s) that ${orphaned.length} graph link(s) are anchored to: ${listed}${orphaned.length > 10 ? '; …' : ''}. Keep those records in the successor so the notes keep their links; a Cut, concept or abstract cut that no longer holds can be marked withdrawn instead of removed ({"withdrawn": {"reason": "…", "superseded_by": ["…"]}}). Nothing was written.`);
  }
  const lineageSteps = await assertModelSuccessor(service, previousModelHash, input.modelHash);
  // Stored as its change (the new source and the dropped anchors), so the receipt keeps no copy of the graph.
  const stored = await service.reviseNarrativeGraphByDelta({ requestId: input.requestId, previousGraphHash: input.graphHash,
    delta: narrativeDefinitionDelta(definitionFromCompleteView(view, 'Rebind'), successor), accessScopes });
  const revisionCheck = { tool: 'life_revision_check', arguments: { graphHash: stored.graphHash, fromModelHash: previousModelHash, toModelHash: input.modelHash, accessScopes } };
  return { ...stored, schema: 'meaning-model-narrative-rebind/v1', previousGraphHash: input.graphHash, previousModelHash, modelHash: input.modelHash, lineageSteps, droppedModelAnchorEdgeIds,
    ...(remappedValueSeriesAnchors.length ? { remappedValueSeriesAnchors } : {}),
    ...(removedValuePointAnchors.length ? { removedValuePointAnchors } : {}),
    retainedNodeCount: successor.nodes.length, historicalAssessmentsRetained: true, worldMutation: false, revisionCheck,
    nextStep: `Run life_revision_check with revisionCheck.arguments to compare the exact previous and successor models and find affected records and notes. Retained notes keep the model basis they were written against; a different basis alone does not establish invalidity. ${droppedModelAnchorEdgeIds.length ? 'Predecessor-model anchors were removed. A depth assessment keeps holding while the model records it read are still in the successor; check which other review assessments need renewal.' : 'No model anchors were dropped.'} Ask the model's questions of it (life_model_questions) before committing further prose.` };
}
