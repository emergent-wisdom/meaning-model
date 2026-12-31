import { inTurn, resolveAppendHead } from './graph-head.mjs';
import { createHash } from 'node:crypto';
import * as z from 'zod/v4';
import { authorModelSchema, authorModelSourceIds, validateAuthorModelSources } from './storytelling-author-model.mjs';
import { trajectoryExploreSchema, trajectoryReviseSchema, prepareTrajectoryExplore, reviseTrajectory } from './storytelling-trajectories.mjs';
import { externalRecordNode, isExternalTarget, knownModelReferences, linkRelations, recordAnchorEndpoint, targetSchema } from './construction-record.mjs';
import { constructionRecordInstructions } from './construction-principles.mjs';
import { disclosureInstructions } from './storytelling-disclosure.mjs';
import { prepareDocumentProcess } from './document-processes.mjs';
import { projectNarrativeDocument } from './document-projection.mjs';
import { minOf } from './arrays.mjs';
import { birthOfLife } from './process-root.mjs';
import { unitOf } from './development-gaps.mjs';

const id = z.string().trim().min(1).max(256);
const prose = z.string().min(1).max(64_000).refine((text) => text.trim().length > 0, 'Authored text must not be blank.');
export const authorRecordContextSchema = z.object({
  exactRevision: z.boolean().default(false).describe('Write against graphHash exactly, creating a branch if it is not the newest revision. By default an add-only record goes to the newest head.'),
  graphHash: z.string().regex(/^[a-f0-9]{64}$/u), requestId: id, nodeId: id,
  storyRootId: id, authorId: id,
  accessScopes: z.array(id).min(1).max(64),
}).strict();
// An author's reflections, with the node kinds of the Understanding Graph paper, as life_understanding_record takes them.
const reflectionKinds = ['assessment', 'selection', 'revision', 'disclosure', 'idea', 'prediction', 'question', 'voice', 'decision', 'reference',
  'hypothesis', 'foundation', 'surprise', 'repetition', 'consequence', 'tension', 'serendipity', 'experiment', 'analysis', 'model', 'randomness', 'library', 'evaluation'];
export const authorRecordSchema = authorRecordContextSchema.extend({
  kind: z.enum(['candidate', 'draft', 'context', 'author_model', 'world', 'direction', ...reflectionKinds]),
  text: prose,
  data: z.json().optional(),
  links: z.array(z.object({
    relation: z.enum(linkRelations),
    targetNodeId: id,
  }).strict()).max(128).default([]),
  // Model records the note concerns, by kind:id, such as event:ev.arrival or cut:cut.d09.attention.
  about: z.array(targetSchema).max(32).default([]),
}).strict().superRefine((record, context) => {
  if (record.kind !== 'author_model') return;
  const parsed = authorModelSchema.safeParse(record.data);
  if (!parsed.success) for (const issue of parsed.error.issues) context.addIssue({ ...issue, path: ['data', ...issue.path] });
});
export const storedTrajectoryExploreSchema = z.object({
  record: authorRecordContextSchema, exploration: trajectoryExploreSchema,
}).strict();
export const storedTrajectoryReviseSchema = z.object({
  record: authorRecordContextSchema,
  sourceNodeId: id,
  candidateId: id,
  reason: trajectoryReviseSchema.shape.reason,
  changes: trajectoryReviseSchema.shape.changes,
}).strict();

export const graphAuthoringInstructions = `Let the work choose its form. A book may be fiction, nonfiction, poetry, letters, a field guide or an unfamiliar form; these examples are not a taxonomy. Do not require a protagonist, conflict, climax, resolution or a tension curve. Use the scene workflow for scenes and its existing checks when that workflow fits; the shared narrative graph and editing tools also support other forms. Do not invent a cast or fictional author merely to satisfy a scene template. Explore processes of language, attention, explanation, arrangement or other discoveries when useful, with the same evidence and revision discipline.
Keep the complete authoring record inside Meaning Model. Once the initial brief and human involvement are settled, store them through life_story_author_record with explicit author-only scopes (context for the brief, selection for the agreement); record later changes with supersedes links. Distinguish human decisions from LLM choices made under delegation. The narrative graph is authoritative for story text, draft alternatives, numerical proposals, seed draws and naming alternatives, assessments, selection decisions, revision reasons, context and disclosure plans. Create the model and story graph before developing them. Files, chat summaries and PDFs are exports, never a parallel source of story facts or decisions.
Use life_story_author_record to save draft/seed alternatives and author-process material, and concise assessments or decisions as actual Understanding Nodes. Save the exact task identity and result in data when reviewing or exploring. If a tool returns recordingBasis, save it with your findings; recover the full evidence by re-preparing from its immutable inputs and verifying the resulting taskHash. Otherwise save the exact returned task and result. Link the result to the relevant candidate, draft or passage. Use the current graphHash returned by each write. Reuse/query those graph records as context; do not continue from an unrecorded external plan. The author understanding root and its authoring_step clock are distinct from world time and reader order. Record authored explanations, not hidden internal reasoning.
When a scene contains independently changeable beats, images, exchanges or paragraphs, pass ordered passages to scene review and commit. Their exact blank-line join is the stored draft; review binds their IDs and text as well as the whole scene. Keep naturally coupled prose together; there is no quota. Use the shared life_narrative_edit operation for later splitting, merging, movement, reordering and local text replacement. Preserve the returned predecessor identity, inspect affected review IDs, and review the newly rendered scene and its context after substantive changes; existing review text does not certify a changed passage.
life_story_trajectory_explore and life_story_trajectory_revise persist their numerical results directly; revise reads an existing graph record and preserves its predecessor. Then record your keep/revise/discard assessment with life_story_author_record. A promising character should usually receive the smallest useful repair, preserving identity and unaffected points. Keep proposals distinct from accepted model facts. Store scene drafts before review, including rejected alternatives; scene_commit stores the reviewed story text. Record purpose-review outcomes and deliberate suspense/disclosure processes in the graph. After narrative revision, update the graph and export the rendered text again; never patch the exported manuscript independently. Tool validation checks structure and references, not whether every unwritten thought was recorded or every literary judgment is correct.
Record as you write, not only at milestones: ideas for later scenes, predictions, questions, decisions, references back and voice or phrasing choices (why a line sounds like its speaker) are life_story_author_record kinds idea, prediction, question, decision, reference and voice. Link each to the passages it concerns and, with about, to the model records it concerns (event:, cut:, process:, referent:), so a later agent sees the thought beside its subject. Record every outside review, from a blind reader, another model, an estimator or a person, with life_review_record under its actual reviewer, and link the changes that answer it with answers. Give every Event that carries a Cut a description; scene preparation blocks commits until it has one. ${disclosureInstructions} ${constructionRecordInstructions}`;

function bounded(value, why = '') {
  if (Buffer.byteLength(JSON.stringify(value)) > 512 * 1024) throw new Error(`Author record exceeds 512 KiB.${why}`);
}
export async function readAuthorGraph(service, record) {
  const view = await service.queryNarrativeGraph({ graphHash: record.graphHash,
    expectedGraphHash: record.graphHash, mode: 'full', includeContent: true,
    accessScopes: [...new Set(record.accessScopes)].sort() });
  if (view.graph_hash !== record.graphHash || !view.content_included) throw new Error('Authoring requires the exact graph with content.');
  const source = view.graph.source_snapshot;
  if (source.source_kind === 'candidate' && source.candidate_status !== 'committed') throw new Error('Authoring requires a model, world or committed-candidate source.');
  if (!view.nodes.some((node) => node.id === record.storyRootId && node.role === 'document_root')) {
    throw new Error('Authoring story root is unknown, inaccessible or not a document root. If the document is not started in this graph yet, start it there with life_passage_write (graphHash, document {id, title}, no passages), then record against that id.');
  }
  return view;
}

// Uses only the existing immutable narrative graph; no side store or new world semantics.
export async function prepareAuthorRecord(service, raw) {
  bounded(raw);
  const input = authorRecordSchema.parse(raw);
  const view = await readAuthorGraph(service, input);
  const authorModel = input.kind === 'author_model' ? authorModelSchema.parse(input.data) : null;
  let scopeBasisIds = [];
  // The passages a telling process covers are linked for the caller, however many there are; the limit is for what the caller sends.
  let tellingLinks = 0;
  if (input.data?.schema === 'meaning-model-document-process/v1') {
    if (input.data.documentId !== input.storyRootId) throw new Error('The document process must belong to this story root.');
    const projection = await projectNarrativeDocument(service, { graphHash: input.graphHash,
      rootId: input.storyRootId, accessScopes: input.accessScopes });
    const process = prepareDocumentProcess(input.data, projection, view.nodes);
    input.data = process.data;
    scopeBasisIds = process.scopeBasisIds;
    for (const targetNodeId of process.targetIds) {
      if (!input.links.some((link) => link.relation === 'about' && link.targetNodeId === targetNodeId)) {
        input.links.push({ relation: 'about', targetNodeId });
        tellingLinks++;
      }
    }
  }
  if (authorModel) {
    validateAuthorModelSources(view, authorModel);
    input.data = authorModel;
    for (const sourceNodeId of authorModelSourceIds(authorModel)) {
      if (!input.links.some((link) => link.relation === 'learned_from' && link.targetNodeId === sourceNodeId)) {
        input.links.push({ relation: 'learned_from', targetNodeId: sourceNodeId });
      }
    }
  }
  if (input.links.length - tellingLinks > 128) throw new Error('Author record links and cited evidence exceed 128 targets.');
  bounded(input, tellingLinks ? ` This telling process links ${tellingLinks} records, the passages it covers among them: divide it into several telling processes.` : '');
  const firstRootId = `story.understanding.${createHash('sha256').update(input.storyRootId).digest('hex').slice(0, 24)}`;
  // The reading-order basis can mention passages outside the selected spans.
  // Their visibility constrains the record without making them semantic links.
  const linked = [input.storyRootId, ...scopeBasisIds, ...input.links.map((link) => link.targetNodeId), ...input.about.filter((target) => target.nodeId).map((target) => target.nodeId)];
  const nodesById = new Map(view.nodes.map((node) => [node.id, node]));
  const shared = (scopes, id) => (nodesById.get(id)?.access_scopes?.length ? scopes.filter((scope) => nodesById.get(id).access_scopes.includes(scope)) : scopes);
  // The first root of this story's records, or the one another audience has beside it: the first of those these scopes
  // see whose audience can also see what the record links.
  const roots = view.nodes.filter((node) => node.id === firstRootId || (node.node_type === 'understanding_process_root' && node.subject === input.storyRootId && node.id.startsWith(`${firstRootId}.`)))
    .sort((left, right) => Number(right.id === firstRootId) - Number(left.id === firstRootId));
  const audience = linked.reduce(shared, input.accessScopes);
  const root = roots.find((node) => shared(audience, node.id).length) ?? roots[0];
  const rootId = root?.id ?? firstRootId;
  if (root && (root.node_type !== 'understanding_process_root' || root.subject !== input.storyRootId
    || root.render !== 'exclude' || root.training !== 'exclude')) throw new Error('Author understanding root has incompatible semantics.');
  if (input.nodeId === rootId || view.nodes.some((node) => node.id === input.nodeId)) throw new Error('Author record already exists; use a new node ID for an explicit revision.');
  let scopes = [...new Set(input.accessScopes)].sort();
  for (const targetId of new Set([...linked, ...(root ? [rootId] : [])])) {
    if (!nodesById.has(targetId)) throw new Error(`Author record target is unknown or inaccessible: ${targetId}.`);
    scopes = shared(scopes, targetId);
  }
  if (!scopes.length) throw new Error('Author record and targets require a common explicit access scope.');
  // The authoring clock follows graph revisions. Containment order is separate:
  // imported roots and narrative edits can retain sibling ordinals above that clock.
  const step = view.graph.revision?.number;
  if (!Number.isSafeInteger(step) || step < 0) throw new Error('Authoring requires a safe graph-revision clock.');
  let placementOrder = step;
  for (const sibling of view.edges ?? []) {
    if (sibling.family !== 'structural' || sibling.relation !== 'contains'
      || sibling.source?.kind !== 'node' || sibling.source.node_id !== rootId) continue;
    if (!Number.isSafeInteger(sibling.order) || sibling.order < 0 || sibling.order === Number.MAX_SAFE_INTEGER) {
      throw new Error('Author understanding sibling order cannot be safely advanced. Inspect its ordering with authorized access before appending.');
    }
    placementOrder = Math.max(placementOrder, sibling.order + 1);
  }
  // Keep the revision floor for ordinary scoped appends. Hidden siblings can still
  // conflict; Rust refuses the whole batch, without guessing orders or widening scopes.
  const provenance = ['Meaning Model storytelling add-on v1', `author:${input.authorId}`, 'Authoring clock: authoring_step, not world time.'];
  const common = { authority: { source: input.authorId, weight: 1 }, uncertainty: { kind: 'unknown' },
    access_scopes: scopes, render: 'exclude', training: 'exclude', provenance };
  const payload = { schema: 'meaning-model-story-author-record/v1', kind: input.kind,
    text: input.text, ...(input.data === undefined ? {} : { data: input.data }),
    authoringClock: { rootId, unit: 'authoring_step', at: step } };
  const reflection = reflectionKinds.includes(input.kind);
  const graphModelHash = view.graph.source?.model_hash ?? view.graph.source_snapshot?.model_hash ?? null;
  const recordTargets = input.about.filter((target) => target.record && !isExternalTarget(target, graphModelHash));
  let bound = null;
  if (recordTargets.length) {
    const modelHash = graphModelHash;
    if (!modelHash) throw new Error('Author record model targets need a model-bound story graph.');
    bound = { modelHash, model: (await service.inspectModel({ modelHash, includeDefinition: true })).model };
    provenance.push(`written-against-model:${modelHash}`);
  }

  // Records of other models (an author's life, a concept definition) are held by reference nodes under this root.
  const knownReferences = knownModelReferences(view);
  const externalIds = {}; const externalNodes = []; const externalEdges = [];
  for (const [index, target] of input.about.entries()) {
    if (!isExternalTarget(target, graphModelHash)) continue;
    // Held under the record that first names it, so its order never meets the root's own records.
    const reference = await externalRecordNode(service, target, { scopes, provenance, placeUnder: input.nodeId, order: index, known: knownReferences });
    externalIds[index] = reference.nodeId; externalNodes.push(...reference.nodes); externalEdges.push(...reference.edges);
  }
  const nodes = [{ ...common, id: input.nodeId, node_type: `storytelling.${input.kind}`,
    role: reflection ? 'externalized_reflection' : 'metadata', text: JSON.stringify(payload),
    epistemic_status: 'authored_proposal', evidence_type: 'creative_hypothesis',
    holder: input.authorId, subject: input.storyRootId, value_time: step }];
  if (!root) nodes.unshift({ ...common, id: rootId, node_type: 'understanding_process_root', role: 'metadata',
    title: `Author understanding for ${input.storyRootId}`, subject: input.storyRootId,
    text: JSON.stringify({ name: `Author understanding for ${input.storyRootId}`, clock: 'authoring_step',
      purpose: 'Development, evaluation, selection and revision of this story; separate from its world chronology.' }),
    epistemic_status: 'authored_process', evidence_type: 'creative_hypothesis' });
  const endpoint = (nodeId) => ({ kind: 'node', node_id: nodeId });
  const edge = (suffix, source, target, family, relation, extra = {}) => ({
    id: `${input.nodeId}.${suffix}`, source: endpoint(source), target: endpoint(target),
    family, relation, access_scopes: scopes, provenance, ...extra });
  const edges = [edge('placement', rootId, input.nodeId, 'structural', 'contains', { order: placementOrder }),
    edge('story', input.nodeId, input.storyRootId, 'semantic', 'about'),
    ...input.links.map((link, index) => edge(`link.${index}`, input.nodeId, link.targetNodeId, 'semantic', link.relation)),
    ...input.about.map((target, index) => {
      const relation = target.relation ?? 'about'; const why = target.why ? { explanation: target.why } : {};
      return isExternalTarget(target, graphModelHash)
      ? edge(`about.${index}`, input.nodeId, externalIds[index], 'semantic', relation, why)
      : target.record
      ? { id: `${input.nodeId}.about.${index}`, source: endpoint(input.nodeId), target: recordAnchorEndpoint(bound.model, target, `Author record ${input.nodeId}`, bound.modelHash), family: 'grounding', relation, ...why, access_scopes: scopes, provenance }
      : edge(`about.${index}`, input.nodeId, target.nodeId, 'semantic', relation, why);
    })];
  return { input, narrativeBatch: { schema: 'life-sim-rust-narrative-batch/v1', previous_graph_hash: input.graphHash,
      reason: `Record ${input.kind} ${input.nodeId}.`, provenance,
      add_roots: root ? [] : [rootId], add_nodes: [...nodes, ...externalNodes], add_edges: [...edges, ...externalEdges] },
    receipt: { recordNodeId: input.nodeId, ...(authorModel ? { authorModelNodeId: input.nodeId } : {}), understandingRootId: rootId, authoringStep: step,
      understandingNode: reflection, graphMutation: true, worldMutation: false, semanticVerification: false } };
}

export function storeAuthorRecord(service, raw) {
  return inTurn(service, raw?.graphHash, () => writeAuthorRecord(service, raw));
}

async function writeAuthorRecord(service, raw) {
  const head = await resolveAppendHead(service, raw?.graphHash, raw?.requestId, raw?.exactRevision === true);
  const { input, narrativeBatch, receipt } = await prepareAuthorRecord(service, { ...raw, graphHash: head.graphHash });
  let stored;
  try {
    stored = await service.applyNarrativeBatch({ requestId: input.requestId,
      previousGraphHash: input.graphHash, narrativeBatch, appendScopes: narrativeBatch.add_nodes[0].access_scopes, keepOrders: true });
  } catch (error) {
    const placement = narrativeBatch.add_edges[0];
    if (error?.code === 'invalid_request' && error?.operation === 'apply_narrative_batch'
      && error.message.includes(`contains siblings under ${receipt.understandingRootId} reuse order ${placement.order}`)) {
      throw new Error('The author record could not be appended because its placement conflicts with an existing sibling hidden from this read. Nothing was written. Re-read the current graph with the same scopes; if siblings remain hidden, obtain a complete authorized view of the author record before retrying. Do not guess orders or add scopes you are not authorized to use.', { cause: error });
    }
    throw error;
  }
  return { ...stored, ...receipt, understandingRootId: stored.ownIds?.[receipt.understandingRootId] ?? receipt.understandingRootId,
    ...(head.advancedFrom ? { advancedFrom: head.advancedFrom } : {}) };
}

// Where a life's points begin: its birth in the model, where they are in the model's own time; otherwise 0, as for
// points counted from birth.
async function lifeBegins(service, record, { subjectId, timeUnit }, earliest) {
  if (/birth|age/iu.test(timeUnit)) return 0;
  try {
    const { graph } = await readAuthorGraph(service, record);
    const { model } = await service.inspectModel({ modelHash: graph.source?.model_hash ?? graph.source_snapshot.model_hash, includeDefinition: true });
    const lifeId = model.meaning_model.referents.find((referent) => referent.id === subjectId).lifecycle_event_id;
    const born = birthOfLife(model.meaning_model.events.find((event) => event.id === lifeId));
    const same = timeUnit === model.time_unit || (unitOf(timeUnit) && unitOf(timeUnit) === unitOf(model.time_unit));
    return same && Number.isFinite(born) && earliest >= born ? born : 0;
  } catch { return 0; }
}

export async function exploreStoredTrajectory(service, raw) {
  bounded(raw);
  const input = storedTrajectoryExploreSchema.parse(raw);
  // A request-bound seed keeps retries stable; a new request ID draws new points.
  const seed = input.exploration.seed ?? createHash('sha256').update(JSON.stringify([
    'story-trajectory-request/v1', input.record.graphHash, input.record.requestId, input.record.nodeId,
  ])).digest('hex');
  const seedSource = input.exploration.seed === null ? 'request_derived' : 'caller_supplied';
  const task = prepareTrajectoryExplore({ ...input.exploration, seed }, { seedSource });
  const receipt = await storeAuthorRecord(service, { ...input.record, kind: 'candidate',
    text: 'Numerical trajectory alternatives, unaccepted and awaiting authored assessment.', data: task });
  // A life-trends dossier later requires numerical points from lifeBeginning; say so now, before the
  // candidates are assessed, repaired and adopted.
  const earliest = minOf(task.baseline.points.map((point) => point.at));
  const warnings = task.definition.targetKind === 'life' && earliest !== 0 && earliest > await lifeBegins(service, { ...input.record, graphHash: receipt.graphHash }, task.definition, earliest)
    ? [`The earliest life point is at ${earliest} (${task.definition.timeUnit}). A life-trends dossier requires numerical points from its lifeBeginning: that may be this point only if it is the earliest established phase of an unknown origin; if the dossier starts at birth, life_story_life_trends will reject this candidate. In that case add a point at lifeBeginning now, fixing any axis that does not yet apply at a stated conventional value. Points are sampled independently, so re-exploring with the same seed and one added point leaves every other point's values unchanged.`]
    : [];
  return { ...task, ...receipt, warnings, seedSource,
    nextStep: 'Assess the stored candidates through life_story_author_record, linked about this record. Keep, locally revise, or discard; no automatic acceptance.' };
}

export async function reviseStoredTrajectory(service, raw) {
  bounded(raw);
  const input = storedTrajectoryReviseSchema.parse(raw);
  const view = await readAuthorGraph(service, input.record);
  const node = view.nodes.find((item) => item.id === input.sourceNodeId);
  if (!node || node.subject !== input.record.storyRootId || !['storytelling.candidate', 'storytelling.revision'].includes(node.node_type)) {
    throw new Error('Trajectory source must be an accessible stored candidate or revision for this story.');
  }
  let data;
  try { data = JSON.parse(node.text).data; } catch { throw new Error('Invalid stored trajectory record.'); }
  const candidates = data?.schema === 'meaning-model-story-trajectory-exploration/v1' ? [data.baseline, ...data.candidates]
    : data?.schema === 'meaning-model-story-trajectory-revision/v1' ? [data.candidate] : [];
  const candidate = candidates.find((item) => item.id === input.candidateId);
  if (!candidate) throw new Error('Candidate ID is not in the stored trajectory record.');
  const task = reviseTrajectory({ proposal: { definition: data.definition, candidate }, reason: input.reason, changes: input.changes });
  const receipt = await storeAuthorRecord(service, { ...input.record, kind: 'revision', text: input.reason,
    data: task, links: [{ relation: 'refines', targetNodeId: input.sourceNodeId }] });
  return { ...task, ...receipt, nextStep: 'Reassess this stored local revision and record the decision linked to this node. Original values remain in the predecessor graph record.' };
}
