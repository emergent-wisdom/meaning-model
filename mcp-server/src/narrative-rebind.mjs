// Rebind a model-bound narrative graph to a successor model as one complete immutable
// revision: keep every node, drop only edges anchored to predecessor model hashes.
import * as z from 'zod/v4';
import { descendantHeads, headWhenSent, inTurn } from './graph-head.mjs';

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

// The lists inside a record whose items have a key of their own. The engine stores most of them in the order of their
// keys, so a new item moves the others: the answers of a Cut, the levels of an Event, the children of the other cuts.
// An anchor into one of them means its item, not the place it stood at. Of two keys the second is tried when the first
// finds nothing: a part whose dates were corrected is still that part.
const ids = { marker: 'part-removed', keys: [(id) => id], nameOf: (id) => id };
const KEYED_LISTS = Object.freeze({
  normalized_cut: { answers: { marker: 'answer-removed', keys: [(answer) => answer.key], nameOf: (answer) => answer.key } },
  event: { levels: { marker: 'level-removed', keys: [(level) => JSON.stringify([level.process_id, level.holder])], nameOf: (level) => `${level.process_id} held by ${level.holder}` },
    process_ids: ids, observation_process_ids: ids },
  abstract_cut: { child_concept_ids: ids },
  physical_cut: { child_event_ids: ids },
  encapsulation_cut: { children: { marker: 'part-removed', nameOf: (child) => child.referent_id,
    keys: [(child) => JSON.stringify([child.referent_id, child.relation, child.interval ?? null]), (child) => JSON.stringify([child.referent_id, child.relation])] } },
});
function keyedItemPath(endpoint) {
  const lists = endpoint?.kind === 'anchor' ? KEYED_LISTS[endpoint.anchor_kind] : undefined;
  const match = lists ? /^\/([a-z_]+)\/(\d+)(\/.*)?$/u.exec(endpoint.path ?? '') : null;
  return match && Object.hasOwn(lists, match[1]) ? { list: match[1], keyed: lists[match[1]], index: Number(match[2]), suffix: match[3] ?? '' } : null;
}
// The place of an item in a later form of its list, or -1. The second key is tried among the items that the first finds
// nothing for. One there in both is the same item. Of as many in both, as when the border between two stays was corrected,
// two belong together where each shares more time with the other than with any of the rest.
function placeOfItem([keyOf, looseKeyOf], items, index, after) {
  const key = keyOf(items[index]); const places = after.flatMap((item, place) => (keyOf(item) === key ? [place] : []));
  if (places.length) return places.includes(index) ? index : places[0];
  if (!looseKeyOf) return -1;
  const left = (list, other) => { const found = new Set(other.map(keyOf)); return list.flatMap((item, place) => (!found.has(keyOf(item)) && looseKeyOf(item) === looseKeyOf(items[index]) ? [place] : [])); };
  const before = left(items, after); const now = left(after, items);
  if (before.length !== now.length) return -1;
  if (now.length === 1) return now[0];
  const shared = (a, b) => Math.min(a.interval?.end, b.interval?.end) - Math.max(a.interval?.start, b.interval?.start);
  const most = (item, list, among) => among.reduce((best, place) => (shared(item, list[place]) > shared(item, list[best]) ? place : best));
  const place = most(items[index], after, now);
  return shared(items[index], after[place]) > 0 && most(after[place], items, before) === index ? place : -1;
}
function remapKeyedItemEndpoint(endpoint, edge, previousModel, successorModel, remapped, removed) {
  const unchanged = { endpoint, extraProvenance: [] };
  const parsed = successorModel ? keyedItemPath(endpoint) : null;
  if (!parsed) return unchanged;
  const { list, keyed, index, suffix } = parsed;
  const record = (model) => (model ? anchoredModelRecord(model, endpoint.anchor_kind, endpoint.anchor_id) : null);
  const items = record(previousModel)?.[list]; const item = items?.[index];
  const successorRecord = record(successorModel);
  if (item === undefined || !successorRecord) return unchanged;
  const about = { edgeId: edge.id, record: `${endpoint.anchor_kind}:${endpoint.anchor_id}`, item: keyed.nameOf(item) };
  const newIndex = placeOfItem(keyed.keys, items, index, successorRecord[list] ?? []);
  if (newIndex === index) return unchanged;
  if (newIndex >= 0) {
    const newPath = `/${list}/${newIndex}${suffix}`;
    remapped.push({ ...about, fromPath: endpoint.path, toPath: newPath });
    return { endpoint: { ...endpoint, path: newPath }, extraProvenance: [] };
  }
  // The item is gone while its record stands: the anchor stays on the record and the removal is marked, as for a dated value.
  removed.push({ ...about, formerPath: endpoint.path });
  const { path: _dropped, ...withoutPath } = endpoint;
  return { endpoint: withoutPath, extraProvenance: [`${keyed.marker}:${endpoint.anchor_id}=${about.item}`] };
}

// Where a rebind from one revision to another leaves an endpoint, for a reader that compares a link with what it was.
export const rebindMark = /^(?:value-at|value-point-removed|answer-removed|level-removed|part-removed):/u;
export function reboundEndpoint(endpoint, edge, previousModel, successorModel) {
  const remap = KEYED_LISTS[endpoint?.anchor_kind] ? remapKeyedItemEndpoint : remapValueSeriesEndpoint;
  return remap(endpoint, edge, previousModel, successorModel, [], []).endpoint;
}

// Of these edges, the ones without which a node would reach neither a root nor an anchor.
function edgesHoldingNodes(view, edges) {
  if (!edges.length) return new Set();
  const without = new Set(edges); const neighbours = new Map(); const reached = new Set(view.roots);
  const nodeOf = (endpoint) => (endpoint?.kind === 'node' ? endpoint.node_id : null);
  const join = (from, to) => { if (neighbours.has(from)) neighbours.get(from).push(to); else neighbours.set(from, [to]); };
  for (const edge of view.edges) if (!without.has(edge)) {
    const [source, target] = [nodeOf(edge.source), nodeOf(edge.target)];
    if (source !== null && target !== null) { join(source, target); join(target, source); } else reached.add(source ?? target);
  }
  for (const nodeId of reached) for (const next of neighbours.get(nodeId) ?? []) reached.add(next);
  return new Set(edges.filter((edge) => [edge.source, edge.target].map(nodeOf).some((nodeId) => nodeId !== null && !reached.has(nodeId))));
}

export function buildRebindSuccessor(view, { graphHash, modelHash, modelId = null, previousModel = null, successorModel = null, reason, provenance }) {
  if (view.graph_hash !== graphHash) throw new Error('Rebind must read the exact requested graph revision.');
  if (!view.content_included) throw new Error('Rebind requires a content-included full graph read.');
  assertCompleteNarrativeView(view, graphHash);
  const source = view.graph?.source;
  if (source?.kind !== 'model') throw new Error(`Rebind supports model-bound graphs only; this graph is bound to a ${source?.kind ?? 'missing'} source.`);
  // A model anchor may name the model by hash or by its stable id; only anchors to a predecessor hash are dropped.
  const toPredecessor = (endpoint) => endpoint?.kind === 'anchor' && endpoint.anchor_kind === 'model'
    && endpoint.anchor_id !== modelHash && (modelId === null || endpoint.anchor_id !== modelId);
  const predecessorEdges = view.edges.filter((edge) => toPredecessor(edge.source) || toPredecessor(edge.target));
  // Where such a link alone ties a node to the graph it stays, now to the model by its id: the engine stores no graph
  // with a loose node. Its provenance keeps the revision, and the part of it, that it was written about.
  const onlyTies = modelId === null ? new Set() : edgesHoldingNodes(view, predecessorEdges);
  const dropped = predecessorEdges.filter((edge) => !onlyTies.has(edge)).map((edge) => edge.id);
  const droppedSet = new Set(dropped);
  const remappedModelAnchors = [];
  const anchorById = (endpoint, edge) => {
    const from = `${source.model_hash}${endpoint.path ?? ''}`;
    remappedModelAnchors.push({ edgeId: edge.id, from: `model:${from}`, to: `model:${modelId}` });
    return { endpoint: { kind: 'anchor', anchor_kind: 'model', anchor_id: modelId }, extraProvenance: [`linked-at-model:${from}`] };
  };
  const remappedValueSeriesAnchors = [];
  const removedValuePointAnchors = [];
  const remappedItemAnchors = [];
  const removedItemAnchors = [];
  const remap = (endpoint, edge) => (toPredecessor(endpoint) ? anchorById(endpoint, edge) : KEYED_LISTS[endpoint?.anchor_kind]
    ? remapKeyedItemEndpoint(endpoint, edge, previousModel, successorModel, remappedItemAnchors, removedItemAnchors)
    : remapValueSeriesEndpoint(endpoint, edge, previousModel, successorModel, remappedValueSeriesAnchors, removedValuePointAnchors));
  const edges = view.edges.filter((edge) => !droppedSet.has(edge.id)).map((rawEdge) => {
    const edge = stripEdgeForRevision(rawEdge);
    const src = remap(edge.source, edge);
    const tgt = remap(edge.target, edge);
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
  return { successor, droppedModelAnchorEdgeIds: dropped, remappedValueSeriesAnchors, removedValuePointAnchors, remappedItemAnchors, removedItemAnchors, remappedModelAnchors, previousModelHash: source.model_hash };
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

// The revision a public rebind starts from. It names an exact revision. Never
// advance it behind the caller's back: one that was no head when the call was sent
// is refused. A write sent together with the call and stored before it is no such
// case: the rebind goes on from the one head it left, so that both stand in one line.
// A retry starts where its first attempt did. Successful retries go through the
// engine's full payload equality check.
async function rebindStart(service, input, view) {
  const prior = service.narrativeRevisionReceipt(input.requestId);
  if (prior) return prior.sourceModelHash === input.modelHash ? prior.previousGraphHash : input.graphHash;
  const listing = await service.listNarrativeRevisions({ graphId: view.graph.id });
  const { self, heads } = descendantHeads(listing, input.graphHash);
  if (self?.is_head) return input.graphHash;
  if (headWhenSent(input.graphHash)) return heads.length === 1 ? heads[0] : input.graphHash;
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

export function rebindNarrativeGraph(service, raw, options) {
  return inTurn(service, raw?.graphHash, () => storeRebind(service, raw, options));
}

// The answers that say more than a receipt: that nothing was stored, because the graph was bound already, or that the graph
// has two heads now. The same call sent again gets the same one.
const boundAnswers = new WeakMap(); // service -> request id -> { call, answer }

async function storeRebind(service, raw, { requireHead = false } = {}) {
  const input = narrativeRebindSchema.parse(raw);
  const accessScopes = [...new Set(input.accessScopes)].sort();
  const call = JSON.stringify([input.graphHash, input.modelHash, input.reason, accessScopes]);
  const given = requireHead ? boundAnswers.get(service)?.get(input.requestId) : null;
  if (given?.call === call) return structuredClone(given.answer);
  const kept = (answer) => {
    if (!boundAnswers.has(service)) boundAnswers.set(service, new Map());
    boundAnswers.get(service).set(input.requestId, { call, answer: structuredClone(answer) });
    return answer;
  };
  let beside = null;
  const read = (graphHash) => service.queryNarrativeGraph({ graphHash, expectedGraphHash: graphHash, mode: 'full', includeContent: true, accessScopes });
  const view = await read(input.graphHash);
  if (requireHead) {
    assertCompleteNarrativeView(view, input.graphHash);
    const start = await rebindStart(service, input, view);
    if (start !== input.graphHash) {
      try {
        const current = await read(start);
        assertCompleteNarrativeView(current, start);
        const answer = await boundBySentWrite(service, input, accessScopes, view, current);
        if (!answer) return await storeRebindFrom(service, { ...input, graphHash: start }, accessScopes, current, input.graphHash);
        return kept(answer);
      } catch (error) {
        // What was stored first can rule this rebind out, as when it took the graph to another branch of the model, or
        // when it is about a record that the model asked for no longer has. The call is then stored from the revision it
        // named, and says that the graph has two heads.
        if (error?.indeterminate) throw error;
        beside = { graphHash: start, why: error.message.replaceAll(' Nothing was written.', '') };
      }
    }
  }
  const stored = await storeRebindFrom(service, input, accessScopes, view);
  return beside ? kept({ ...stored, warnings: [`The graph has two heads now. A write sent together with this call was stored first, as ${beside.graphHash}, and this rebind could not go on from it, so it was made from the revision you named and does not hold what that write added. The reason: ${beside.why}`] }) : stored;
}

// A write sent together with the rebind may have bound the graph to the model asked for, or to a later revision of it.
// There is nothing left to store: the answer is that head, in the shape of a rebind's reply.
async function boundBySentWrite(service, input, accessScopes, named, current) {
  const modelHash = current.graph.source?.model_hash;
  if (service.narrativeRevisionReceipt(input.requestId) || !modelHash) return null;
  const beyond = await modelLineageSteps(service, input.modelHash, modelHash);
  if (beyond === null) return null;
  const previousModelHash = named.graph.source.model_hash;
  const kept = new Set(current.edges.map((edge) => edge.id));
  const { revisions } = await service.listNarrativeRevisions({ graphId: current.graph.id });
  return { schema: 'meaning-model-narrative-rebind/v1', graphHash: current.graph_hash, previousGraphHash: input.graphHash, snapshotHash: revisions.find((revision) => revision.graph_hash === current.graph_hash)?.snapshot_hash,
    stored: true, reusedExisting: true, immutableRevision: true, alreadyBound: true, summary: current.graph,
    previousModelHash, modelHash, lineageSteps: await modelLineageSteps(service, previousModelHash, modelHash),
    droppedModelAnchorEdgeIds: named.edges.filter((edge) => edge.target?.anchor_kind === 'model' && !kept.has(edge.id)).map((edge) => edge.id),
    retainedNodeCount: current.nodes.length, historicalAssessmentsRetained: true, worldMutation: false,
    revisionCheck: { tool: 'life_revision_check', arguments: { graphHash: current.graph_hash, fromModelHash: previousModelHash, toModelHash: modelHash, accessScopes } },
    nextStep: `The graph is already bound to ${beyond ? 'a later revision of this model' : 'this model'}: a write sent together with this call bound it, and nothing more was stored. Continue from this graphHash and modelHash, and run life_revision_check with revisionCheck.arguments to find affected records and notes.` };
}

// Rebind from exactly input.graphHash, which view holds. named is the revision the caller gave where that is an earlier
// one; it goes into the stored revision, so the same request id given for another revision is still refused.
async function storeRebindFrom(service, input, accessScopes, view, named = null) {
  const provenance = ['Meaning Model narrative rebind v1', `rebind:${input.graphHash.slice(0, 12)}->model:${input.modelHash.slice(0, 12)}`, ...(named ? [`sent-for:${named}`] : [])];
  const prevHash = view.graph?.source?.model_hash ?? null;
  const needsPreviousModel = Boolean(prevHash) && (view.edges ?? []).some((edge) => [edge.source, edge.target].some((ep) => keyedItemPath(ep) !== null
    || (ep?.kind === 'anchor' && ep.anchor_kind === 'value_series' && parseValueSeriesPointPath(ep.path) !== null
      && valueAtFromProvenance(edge, ep.anchor_id) === null)));
  const [previousInspected, successorModel] = await Promise.all([
    needsPreviousModel
      ? service.inspectModel({ modelHash: prevHash, includeDefinition: true }).then((res) => {
        if (!res?.model) throw new Error(`Rebind requires predecessor model ${prevHash.slice(0, 12)} to keep the anchors to its dated values, answers and levels on the same ones.`);
        return res;
      })
      : Promise.resolve(null),
    service.inspectModel({ modelHash: input.modelHash, includeDefinition: true }),
  ]);
  const modelId = typeof successorModel?.model?.id === 'string' ? successorModel.model.id : null;
  const { successor, droppedModelAnchorEdgeIds, remappedValueSeriesAnchors, removedValuePointAnchors, remappedItemAnchors, removedItemAnchors, remappedModelAnchors, previousModelHash } = buildRebindSuccessor(view, {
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
  return { ...stored, schema: 'meaning-model-narrative-rebind/v1', previousGraphHash: input.graphHash, ...(named ? { advancedFrom: named } : {}), previousModelHash, modelHash: input.modelHash, lineageSteps, droppedModelAnchorEdgeIds,
    ...(remappedValueSeriesAnchors.length ? { remappedValueSeriesAnchors } : {}),
    ...(removedValuePointAnchors.length ? { removedValuePointAnchors } : {}),
    ...(remappedItemAnchors.length ? { remappedItemAnchors } : {}),
    ...(removedItemAnchors.length ? { removedItemAnchors } : {}),
    ...(remappedModelAnchors.length ? { remappedModelAnchors } : {}),
    retainedNodeCount: successor.nodes.length, historicalAssessmentsRetained: true, worldMutation: false, revisionCheck,
    nextStep: `Run life_revision_check with revisionCheck.arguments to compare the exact previous and successor models and find affected records and notes. Retained notes keep the model basis they were written against; a different basis alone does not establish invalidity. ${droppedModelAnchorEdgeIds.length ? 'Predecessor-model anchors were removed. A depth assessment keeps holding while the model records it read are still in the successor; check which other review assessments need renewal.' : 'No model anchors were dropped.'} Ask the model's questions of it (life_model_questions) before committing further prose.` };
}
