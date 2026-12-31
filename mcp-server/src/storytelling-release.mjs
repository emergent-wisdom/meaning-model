// Releasing a story's prose to readers. Committed prose inherits the author-only scope of the records it was
// built from, so a reader's render shows only the title. A release is the author's explicit, recorded decision
// to let readers see the prose: it widens the scopes of the prose nodes and their structural edges only, and
// never those of the dossier, drafts, reviews or author model.
import { directionState, proseSignature } from './storytelling-director.mjs';
import * as z from 'zod/v4';
import { definitionFromCompleteView, narrativeDefinitionDelta } from './narrative-delta.mjs';
import { assertCompleteNarrativeView } from './narrative-rebind.mjs';
import { prepareAuthorRecord } from './storytelling-authoring.mjs';
import { assertPassageGrounding, passageGrounding, isEventRenderEdge } from './narrative-grounding.mjs';
import { projectDocument } from './document-projection.mjs';
import { phasesNeedingReview } from './document-processes.mjs';
import { pushAll } from './arrays.mjs';

const id = z.string().trim().min(1).max(256);
export const storyReleaseSchema = z.object({
  graphHash: z.string().regex(/^[a-f0-9]{64}$/u), requestId: id, nodeId: id,
  storyRootId: id, authorId: id,
  accessScopes: z.array(id).min(1).max(64).describe('Scopes that reveal the whole graph, as for any revision by change.'),
  releaseTo: z.array(id).max(8).describe('Reader scopes to add to the prose, such as ["reader"]; [] makes it readable by everyone. Required, so publishing to everyone is always explicit.'),
  clearHiddenText: z.boolean().default(false).describe('Clear the text of containers the render does not show (for example a passage later split into parts), which readers could otherwise read through a query. It stays in earlier revisions, which keep their scopes.'),
  reason: z.string().trim().min(1).max(4_000),
}).strict();

export async function releaseStory(service, raw) {
  const input = storyReleaseSchema.parse(raw);
  const scopes = [...new Set(input.accessScopes)].sort();
  const view = await service.queryNarrativeGraph({ graphHash: input.graphHash, expectedGraphHash: input.graphHash, mode: 'full', includeContent: true, accessScopes: scopes });
  assertCompleteNarrativeView(view, input.graphHash);
  const nodes = new Map(view.nodes.map((node) => [node.id, node]));
  const root = nodes.get(input.storyRootId);
  if (!root || root.role !== 'document_root') throw new Error(`${input.storyRootId} is not a story document root in this graph.`);
  // The director must read the draft, with explicit answers and the required model/prose repair evidence.
  const boundModelHash = view.graph?.source?.model_hash ?? view.graph?.source_snapshot?.model_hash ?? null;
  const direction = directionState(view, input.storyRootId, boundModelHash);
  if (!direction.draft) throw new Error('Run the director on the draft before release (life_story_direct, stage draft), applying its challenges to this work and recording the judgment.');
  if (direction.unanswered.length) throw new Error(`The director's failures are not yet answered: ${direction.unanswered.map((item) => `${item.nodeId} (${item.failing.join(', ')}${item.modelChangeRequired && item.modelUnchanged ? '; the bound model has not changed since' : ''}${item.proseChangeRequired && !item.proseReviewed ? '; changed prose needs a fresh passing draft direction' : ''}${item.answered ? '' : '; no record answers it'})`).join('; ')}.`);
  // The direction must have read this prose: a rewrite after it is unread, however the model changed since.
  const read = direction.draft.data.proseSignature;
  if (!read) throw new Error(`The draft direction ${direction.draft.node.id} does not record which prose it read (it was recorded before directions did); run the director on the current draft (life_story_direct, stage draft).`);
  if (read !== await proseSignature(service, input.graphHash, input.storyRootId, direction.draft.data.proseScopes ?? scopes)) {
    throw new Error(`The prose has changed since the director read it (${direction.draft.node.id}); run the director on the current draft (life_story_direct, stage draft) before release.`);
  }
  // Readers get what the render shows: the passages it includes, and the containers on their way from the root
  // (scenes, chapters), since the render reaches a passage only through visible containers. Excluded passages,
  // canon and other records under the root stay as they are.
  const parent = new Map(); const pending = [input.storyRootId]; const reached = new Set([input.storyRootId]);
  while (pending.length) {
    const from = pending.shift();
    for (const edge of view.edges) if (edge.relation === 'contains' && edge.source?.kind === 'node' && edge.source.node_id === from && edge.target?.kind === 'node' && !reached.has(edge.target.node_id)) {
      reached.add(edge.target.node_id); parent.set(edge.target.node_id, from); pending.push(edge.target.node_id);
    }
  }
  // Then, like the render, along `next` from each node that contains nothing.
  const linked = { contains: new Map(), next: new Map() }; const chained = new Set(); const walk = [...reached];
  for (const edge of view.edges) if (Object.hasOwn(linked, edge.relation) && edge.source?.kind === 'node' && edge.target?.kind === 'node') {
    linked[edge.relation].set(edge.source.node_id, [...(linked[edge.relation].get(edge.source.node_id) ?? []), edge.target.node_id]);
  }
  for (let step = 0; step < walk.length; step++) for (const to of linked.contains.get(walk[step]) ?? linked.next.get(walk[step]) ?? []) if (!reached.has(to)) {
    reached.add(to); chained.add(to); parent.set(to, walk[step]); walk.push(to);
  }
  const rendered = [...reached].filter((nodeId) => nodes.get(nodeId)?.role === 'story_passage' && nodes.get(nodeId)?.render !== 'exclude');
  if (!rendered.length) throw new Error(`No rendered prose under ${input.storyRootId}; commit a scene before releasing it.`);
  // Use the native rendering sequence, including next-chain continuations, for
  // the release check rather than guessing prose coverage from containment.
  const projection = await service.renderNarrativeGraph({ graphHash: input.graphHash, expectedGraphHash: input.graphHash,
    rootIds: [input.storyRootId], accessScopes: scopes });
  const renderedIds = new Set(projection.sequence);
  const groundingGraph = { nodes: view.nodes.filter((node) => renderedIds.has(node.id)), edges: view.edges };
  assertPassageGrounding(groundingGraph);
  const intentionallyUnlinked = passageGrounding(groundingGraph).filter((item) => !item.eventIds.length && item.noLink)
    .map(({ nodeId, noLink }) => ({ nodeId, ...noLink }));
  // Releasing prose does not widen telling-record scopes. A stale phase is advisory; report it only to
  // authorized scopes, including when the author has separately made a telling record readable.
  let tellingPhases = []; let tellingNotChecked = null;
  try {
    tellingPhases = phasesNeedingReview(projectDocument({ rendered: projection, nodes: view.nodes, edges: view.edges, rootId: input.storyRootId }).processes);
  } catch (error) { tellingNotChecked = error.message; }
  // The decision is stored under at most the supplied scopes, so it records a phase only when every one of them can
  // read the phase's own record: an author-only phase never reaches a wider audience through the decision. The
  // result, returned to the caller who supplied those scopes, lists every phase.
  const readableByAll = (phase) => {
    const own = nodes.get(phase.processNodeId)?.access_scopes ?? [];
    return !own.length || scopes.every((scope) => own.includes(scope));
  };
  const tellingResult = { tellingPhasesNeedingReview: tellingPhases, ...(tellingNotChecked ? { tellingNotChecked } : {}) };
  const tellingRecord = { tellingPhasesNeedingReview: tellingPhases.filter(readableByAll), ...(tellingNotChecked ? { tellingNotChecked } : {}) };
  const released = new Set(); const stillClosed = [];
  const holdsHiddenText = (nodeId) => nodes.get(nodeId)?.render === 'exclude' && nodeId !== root.id && String(nodes.get(nodeId)?.text ?? '').trim();
  for (const nodeId of rendered) {
    const path = []; for (let cursor = nodeId; cursor && cursor !== input.storyRootId; cursor = parent.get(cursor)) path.push(cursor);
    if (!input.clearHiddenText && path.some((step) => chained.has(step) && holdsHiddenText(step))) stillClosed.push(nodeId);
    else for (const step of path) released.add(step);
  }
  if (root.access_scopes?.length) released.add(root.id);
  // A container the render does not show can still hold text, such as a passage later split into parts.
  const hidden = [...released].filter(holdsHiddenText);
  if (hidden.length && !input.clearHiddenText) {
    throw new Error(`Containers ${hidden.slice(0, 8).join(', ')}${hidden.length > 8 ? ', …' : ''} hold text the render does not show; readers could read it through a query. Pass clearHiddenText true to clear it in the released revision (earlier revisions keep it, with their scopes), or edit it first. Nothing was written.`);
  }
  // Widening never narrows: a record already readable by everyone (no scopes) stays so.
  const widen = (current) => (!current?.length ? current ?? [] : input.releaseTo.length ? [...new Set([...current, ...input.releaseTo])].sort() : []);
  const before = definitionFromCompleteView(view, 'Story release');
  const graph = structuredClone(before);
  const releasedNodeIds = []; const releasedEdgeIds = []; const clearedHiddenTextNodeIds = [];
  for (const node of graph.nodes) if (released.has(node.id)) {
    const next = widen(node.access_scopes);
    if (JSON.stringify(next) !== JSON.stringify([...(node.access_scopes ?? [])].sort())) { node.access_scopes = next; releasedNodeIds.push(node.id); }
    if (hidden.includes(node.id)) { node.text = ''; clearedHiddenTextNodeIds.push(node.id); }
  }
  const within = new Set([input.storyRootId, ...released]);
  for (const edge of graph.edges) if ((edge.family === 'structural' && within.has(edge.source?.node_id) && within.has(edge.target?.node_id))
    || (isEventRenderEdge(edge) && within.has(edge.source.node_id))) {
    const next = widen(edge.access_scopes);
    if (JSON.stringify(next) !== JSON.stringify([...(edge.access_scopes ?? [])].sort())) { edge.access_scopes = next; releasedEdgeIds.push(edge.id); }
  }
  if (!releasedNodeIds.length && !releasedEdgeIds.length) throw new Error('The prose is already readable with these scopes; nothing to release.');
  const prose = released;
  // The decision itself stays with the author, under the author's scope, linked to what it released.
  const scenes = [...prose].filter((nodeId) => nodes.get(nodeId)?.node_type === 'storytelling.scene');
  const record = await prepareAuthorRecord(service, { graphHash: input.graphHash, requestId: `${input.requestId}.record`, nodeId: input.nodeId,
    storyRootId: input.storyRootId, authorId: input.authorId, accessScopes: scopes, kind: 'decision', text: input.reason,
    data: { release: { storyRootId: input.storyRootId, releaseTo: input.releaseTo.length ? input.releaseTo : 'everyone', nodeIds: releasedNodeIds.sort(), edgeIds: releasedEdgeIds.sort(), clearedHiddenTextNodeIds: clearedHiddenTextNodeIds.sort(), intentionallyUnlinked, ...tellingRecord } },
    links: scenes.slice(0, 64).map((nodeId) => ({ relation: 'about', targetNodeId: nodeId })) });
  graph.roots = [...graph.roots, ...record.narrativeBatch.add_roots];
  pushAll(graph.nodes, record.narrativeBatch.add_nodes);
  pushAll(graph.edges, record.narrativeBatch.add_edges);
  graph.revision = { number: before.revision.number + 1, previous_graph_hash: input.graphHash,
    reason: `Release the prose of ${input.storyRootId} to ${input.releaseTo.length ? input.releaseTo.join(', ') : 'every reader'}: ${input.reason}`,
    provenance: ['Meaning Model storytelling add-on v1', `release:${input.authorId}`] };
  const stored = await service.reviseNarrativeGraphByDelta({ requestId: input.requestId, previousGraphHash: input.graphHash,
    delta: narrativeDefinitionDelta(before, graph), accessScopes: scopes, preserveSourceSnapshot: true });
  return { ...stored, schema: 'meaning-model-story-release/v1', previousGraphHash: input.graphHash, storyRootId: input.storyRootId,
    releaseTo: input.releaseTo, releasedNodeIds: releasedNodeIds.sort(), releasedEdgeIds: releasedEdgeIds.sort(), clearedHiddenTextNodeIds: clearedHiddenTextNodeIds.sort(), decisionNodeId: input.nodeId,
    graphMutation: true, worldMutation: false,
    intentionallyUnlinked, ...tellingResult,
    nextStep: `Render with life_narrative_render and accessScopes ${JSON.stringify(input.releaseTo)} to read the story as a reader does. The dossier, drafts, reviews and author model keep their scopes; check that the prose itself reveals nothing the author meant to keep.${stillClosed.length ? ` ${stillClosed.length} rendered passage${stillClosed.length === 1 ? ' stays' : 's stay'} closed (${stillClosed.slice(0, 8).join(', ')}${stillClosed.length > 8 ? ', …' : ''}): the next links to ${stillClosed.length === 1 ? 'it' : 'them'} run through text the render does not show. clearHiddenText true clears that text in the released revision and opens ${stillClosed.length === 1 ? 'it' : 'them'}.` : ''}${tellingPhases.length ? ` ${tellingPhases.length} telling phase${tellingPhases.length === 1 ? ' was' : 's were'} not current at release: re-read ${tellingPhases.length === 1 ? 'it' : 'them'} and record a superseding assessment, or record why ${tellingPhases.length === 1 ? 'it stands' : 'they stand'}.` : ''}${tellingNotChecked ? ` Telling phases were not checked: ${tellingNotChecked}` : ''}` };
}
