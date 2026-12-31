// The construction record. The model and its Understanding Graph are the modeler's understanding,
// so what is done and why must be recorded where a later agent can read it: descriptions give an
// Event's numbers their meaning, notes are linked to the records they concern, reviews are held by
// their actual reviewers, and the whole development can be read back as an outline or replayed.
import { inTurn, resolveAppendHead } from './graph-head.mjs';
import { branchesAlong, MAX_LINEAGE_LINKS, modelLineageSteps } from './model-lineage.mjs';
import { HistoryFileWriter, openHistoryFile } from './history-stream.mjs';
import { pagedText, readKey, textStart } from './paging.mjs';
import { NARRATIVE_HISTORY_REPLAY } from './narrative-grounding.mjs';
import { createHash } from 'node:crypto';
import * as z from 'zod/v4';
import { assertDescribedEvents, descriptionCoverage } from './description-coverage.mjs';
import { constructionRecordInstructions } from './construction-principles.mjs';
import { additiveNarrativeBatch, applyNarrativeDefinitionDelta, definitionFromCompleteView, narrativeDefinitionDelta } from './narrative-delta.mjs';
import { recordsQuoting, removedFragments, textRecords } from './prose-drift.mjs';
import { absoluteHistoryPath, expandedHistoryDigest, expandedHistoryDigestStream, expandHistoryEntries, expandHistoryModels, HISTORY_FILE_SCHEMA_V2, HISTORY_SCHEMA, historyDigest, MAX_HISTORY_FILE_BYTES, MAX_HISTORY_MODELS, MAX_INLINE_HISTORY_BYTES, planHistoryEntries, planHistoryModels } from './construction-files.mjs';
import { requireCompleteModelScopes } from './construction-scope.mjs';
import { applyModelDelta } from './model-delta.mjs';
import { stripEdgeForRevision, stripNodeForRevision } from './narrative-fields.mjs';
import { maxOf, pushAll } from './arrays.mjs';
import { keptWholeLeaves, processTree, treeHeadline, valueReach } from './process-tree.mjs';
import { keptWhole } from './deepen.mjs';
import { rebindNarrativeGraph } from './narrative-rebind.mjs';

const id = z.string().trim().min(1).max(256);
const longId = z.string().trim().min(1).max(1_024);
const hash = z.string().regex(/^[a-f0-9]{64}$/u);
const scopeList = z.array(id).min(1).max(64);
const prose = z.string().min(1).max(64_000).refine((text) => text.trim().length > 0, 'Text must not be blank.');
const sha256 = (value) => createHash('sha256').update(typeof value === 'string' ? value : JSON.stringify(value)).digest('hex');
const nonblank = (value) => typeof value === 'string' && value.trim().length > 0;
const canonical = (value) => JSON.stringify(value, (_key, item) => (item && typeof item === 'object' && !Array.isArray(item)
  ? Object.fromEntries(Object.keys(item).sort().map((key) => [key, item[key]])) : item));
const slug = (value) => value.replace(/[^A-Za-z0-9._-]+/gu, '-').slice(0, 80);
const clip = (text, limit) => (typeof text !== 'string' ? '' : text.length <= limit ? text : `${textStart(text, limit - 1).trimEnd()}…`);
const oneLine = (text) => (typeof text === 'string' ? text.replace(/\s+/gu, ' ').trim() : '');

// ---------------------------------------------------------------------------------------------
// Descriptions give numbers meaning.

export { assertDescribedEvents, constructionRecordInstructions, descriptionCoverage };

// ---------------------------------------------------------------------------------------------
// Targets: model records by kind and id, or graph nodes.

export const recordKinds = Object.freeze({
  model: 'model', process: 'process', claim: 'claim', value_series: 'value_series', law: 'law', dependency: 'dependency', decomposition: 'decomposition',
  concept: 'concept', abstract_relation: 'abstract_relation', abstract_cut: 'abstract_cut', referent: 'referent',
  encapsulation_cut: 'encapsulation_cut', event: 'event', event_relation: 'event_relation', binding: 'event_referent_binding',
  physical_cut: 'physical_cut', realization: 'realization', cut: 'normalized_cut',
});
const recordCollections = Object.freeze({
  process: (model) => model.processes, claim: (model) => model.initial_claims, value_series: (model) => model.value_series, law: (model) => model.laws,
  dependency: (model) => model.dependencies, decomposition: (model) => model.decomposition,
  concept: (model) => model.meaning_model?.concepts, abstract_relation: (model) => model.meaning_model?.abstract_relations,
  abstract_cut: (model) => model.meaning_model?.abstract_cuts, referent: (model) => model.meaning_model?.referents,
  encapsulation_cut: (model) => model.meaning_model?.encapsulation_cuts, event: (model) => model.meaning_model?.events,
  event_relation: (model) => model.meaning_model?.event_relations, binding: (model) => model.meaning_model?.event_referent_bindings,
  physical_cut: (model) => model.meaning_model?.physical_cuts, realization: (model) => model.meaning_model?.realizations,
  cut: (model) => model.meaning_model?.normalized_cuts,
});
// The Understanding Graph paper's epistemic and cross-surface relations, with the construction record's own.
// validates and invalidates are the holder's judgment, not a verification. A passage records inspired_by itself
// via life_passage_write or life_narrative_batch, since the passage, not the thought, is the source.
export const linkRelations = Object.freeze(['about', 'supports', 'contradicts', 'refines', 'answers', 'learned_from', 'supersedes', 'shaped_by',
  'questions', 'validates', 'invalidates', 'contextualizes', 'abstracts_from', 'diverse_from', 'implements', 'expresses']);
const whyText = z.string().trim().min(1).max(2_000).optional()
  .describe('Natural-language rationale (Semantic Diff) explaining why this link holds.');
export const targetSchema = z.union([
  z.object({
    record: z.string().trim().regex(new RegExp(`^(${Object.keys(recordKinds).join('|')}):.+$`, 'u'), 'A record target is kind:id, for example event:ev.launch, process:ada.fear, cut:cut.q1, or value_series:<id>.'),
    path: z.string().max(1_024).regex(/^\//u, 'A path is a JSON Pointer into the record.').optional(),
    at: z.number().finite().optional().describe('With process:<id>, anchor the exact dated point in its value_series at this model time.'),
    holder: id.optional().describe('With process:<id> and at, select this holder\'s value_series when more than one holder records that process.'),
    modelHash: z.string().regex(/^[a-f0-9]{64}$/u).optional().describe('A record of another stored model (an author\'s life, a concept definition, another world); omit for the graph\'s own model.'),
    relation: z.enum(linkRelations).optional().describe('Specific epistemic or grounding relation to this target; defaults to "about".'),
    why: whyText,
  }).strict(),
  z.object({
    nodeId: longId,
    relation: z.enum(linkRelations).optional().describe('Specific relation to this node; defaults to "about".'),
    why: whyText,
  }).strict(),
]);
// A record of another stored model, held in this graph by a reference node, so a note can be about records of several
// models together: an author's life, a concept definition and the story world. Models can be started and referenced
// however the work needs.
export const MODEL_REFERENCE_SCHEMA = 'meaning-model-model-reference/v1';
export const isExternalTarget = (target, boundHash) => Boolean(target?.record && target.modelHash && target.modelHash !== boundHash);
export const modelReferenceNodeId = (modelHash, record, qualifier = '') => `ref.${modelHash.slice(0, 16)}.${record.replace(/[^A-Za-z0-9._-]/gu, '_')}${qualifier ? `.${qualifier.replace(/[^A-Za-z0-9._-]/gu, '_')}` : ''}`.slice(0, 250);
export function parseValueSeriesPointPath(path) {
  if (typeof path !== 'string') return null;
  const match = /^\/points\/(\d+)(\/.*)?$/u.exec(path);
  if (!match) return null;
  return { index: Number(match[1]), suffix: match[2] ?? '' };
}
// What a reference stands for exactly: one record of one model, a part of it, or one series' value at a date.
const referenceTarget = ({ modelHash, record, path, valuePoint }) => JSON.stringify([modelHash, record, path ?? null, valuePoint?.valueSeriesId ?? null, valuePoint?.at ?? null]);
// The references a graph already holds, by id, each with what it stands for.
export const knownModelReferences = (view) => new Map(view.nodes.filter((node) => node.node_type === 'model_reference').map((node) => {
  try { return [node.id, referenceTarget(JSON.parse(node.text))]; } catch { return [node.id, null]; }
}));
// The id of a target's reference. It is shortened from the target, so two records whose ids differ only in letters it
// replaces, two parts of one record, or two holders' readings can arrive at the same id: the second gets one of its own.
export function resolveModelReference(model, target, known) {
  let datedDetail = null;
  let qualifier = '';
  if (target.at !== undefined) {
    const resolved = resolveRecordAnchor(model, target, `External target ${target.record}`, target.modelHash);
    const series = (model.value_series ?? []).find((item) => item.id === resolved.endpoint.anchor_id);
    const parsedPath = parseValueSeriesPointPath(resolved.endpoint.path);
    const point = parsedPath ? (series?.points ?? [])[parsedPath.index] ?? null : null;
    datedDetail = {
      valueSeriesId: resolved.endpoint.anchor_id,
      at: target.at,
      holder: series?.holder ?? target.holder ?? null,
      ...(point ? {
        ...(point.value !== undefined && point.value !== null ? { value: point.value } : {}),
        ...(point.state !== undefined && point.state !== null ? { state: point.state } : {}),
        tag: point.tag,
      } : {}),
    };
    qualifier = `at_${target.at}_${slug(datedDetail.holder ?? 'default')}`;
  }
  const standsFor = referenceTarget({ modelHash: target.modelHash, record: target.record, path: target.path, valuePoint: datedDetail });
  const shortened = modelReferenceNodeId(target.modelHash, target.record, qualifier);
  const standing = [...known].find(([, target]) => target === standsFor)?.[0];
  const nodeId = standing ?? (known.has(shortened) ? `${shortened.slice(0, 237)}.${sha256(standsFor).slice(0, 12)}` : shortened);
  return { nodeId, standsFor, datedDetail };
}
export async function externalRecordNode(service, target, { scopes, provenance, placeUnder = null, order = 0, known }) {
  const inspected = await service.inspectModel({ modelHash: target.modelHash, includeDefinition: true }).catch(() => null);
  if (!inspected?.model) throw new Error(`Model ${target.modelHash.slice(0, 12)} is not a stored model; register it before referencing its records.`);
  const { kind, recordId } = splitRecord(target.record);
  const found = findRecord(inspected.model, kind, recordId, target.modelHash);
  if (!found) throw new Error(`${target.record} is not a record of model ${target.modelHash.slice(0, 12)}.`);
  const { nodeId, standsFor, datedDetail } = resolveModelReference(inspected.model, target, known);
  if (known.has(nodeId)) return { nodeId, nodes: [], edges: [] };
  known.set(nodeId, standsFor);
  const baseSummary = textStart(String(found.description ?? found.boundary ?? found.question ?? found.id ?? ''), 400);
  const summary = datedDetail
    ? `${recordId} at ${datedDetail.at} (${datedDetail.holder ?? 'unknown'}): ${datedDetail.state ?? datedDetail.value ?? 'no value'}${datedDetail.tag ? ` [${datedDetail.tag}]` : ''}`
    : baseSummary;
  const node = { id: nodeId, node_type: 'model_reference', role: 'metadata',
    title: `${target.record}${datedDetail ? `@${datedDetail.at}` : ''} in model ${inspected.model.id ?? target.modelHash.slice(0, 12)}`,
    text: JSON.stringify({ schema: MODEL_REFERENCE_SCHEMA, modelHash: target.modelHash, modelId: inspected.model.id ?? null, record: target.record,
      ...(target.path ? { path: target.path } : {}), ...(datedDetail ? { valuePoint: datedDetail } : {}), summary }),
    epistemic_status: 'model_reference', evidence_type: 'report', authority: { source: `model:${target.modelHash}`, weight: 1 }, uncertainty: { kind: 'unknown' },
    access_scopes: scopes, render: 'exclude', training: 'exclude', provenance };
  const edges = placeUnder ? [{ id: `${nodeId}.placement`, source: { kind: 'node', node_id: placeUnder }, target: { kind: 'node', node_id: nodeId },
    family: 'structural', relation: 'contains', order, access_scopes: scopes, provenance }] : [];
  return { nodeId, nodes: [node], edges };
}

function splitRecord(record) {
  const index = record.indexOf(':');
  return { kind: record.slice(0, index), recordId: record.slice(index + 1) };
}
function findRecord(model, kind, recordId, modelHash = null) {
  if (kind === 'model') return recordId === model.id || recordId === modelHash ? model : null;
  return (recordCollections[kind]?.(model) ?? []).find((record) => record.id === recordId) ?? null;
}
export function recordAnchorEndpoint(model, target, label, modelHash = null) { return recordEndpoint(model, target, label, modelHash); }
// The model record an anchor names, or null; undefined when the anchor kind is not a model record (worlds, candidates).
export function anchoredModelRecord(model, anchorKind, anchorId, modelHash = null) {
  const kind = Object.entries(recordKinds).find(([, value]) => value === anchorKind)?.[0];
  if (!kind) return undefined;
  return findRecord(model, kind, anchorId, modelHash);
}
export function resolveRecordAnchor(model, target, label, modelHash = null) {
  if (target.at !== undefined && !target.record.startsWith('process:')) {
    throw new Error(`${label}: at can only be combined with a process:<id> target to anchor a dated value_series point.`);
  }
  if (target.at !== undefined && target.path !== undefined) {
    throw new Error(`${label}: give either at (for a dated value_series point) or path, not both.`);
  }
  if (target.holder !== undefined && target.at === undefined) {
    throw new Error(`${label}: holder is only used together with at to choose among multiple value_series holders.`);
  }
  const { kind, recordId } = splitRecord(target.record);
  const found = findRecord(model, kind, recordId, modelHash);
  if (!found) throw new Error(`${label} names ${target.record}, which is not a record of the bound model.${kind === 'process' ? ' If it is a part you have just carved, open it first (life_values_record), rebind the graph to that revision, then record the note.' : ''}`);
  if (kind === 'process' && target.at !== undefined) {
    const seriesList = (model.value_series ?? []).filter((series) => series.process_id === recordId
      && (target.holder === undefined || series.holder === target.holder));
    const matches = seriesList.filter((series) => (series.points ?? []).some((point) => point.time === target.at));
    if (!matches.length) {
      throw new Error(`${label} targets process ${recordId} at time ${target.at}${target.holder ? ` (holder ${target.holder})` : ''}, but no value_series point exists at that exact time.`);
    }
    if (matches.length > 1) {
      throw new Error(`${label} targets process ${recordId} at time ${target.at}, which has value_series points from multiple holders (${matches.map((series) => series.holder).join(', ')}); pass holder to select one.`);
    }
    const series = matches[0];
    const index = series.points.findIndex((point) => point.time === target.at);
    return {
      endpoint: { kind: 'anchor', anchor_kind: 'value_series', anchor_id: series.id, path: `/points/${index}` },
      extraProvenance: [`value-at:${series.id}=${target.at}`],
    };
  }
  const extraProvenance = [];
  if (kind === 'value_series' && target.path) {
    const parsedPath = parseValueSeriesPointPath(target.path);
    if (parsedPath) {
      const point = (found.points ?? [])[parsedPath.index];
      if (point && Number.isFinite(point.time)) extraProvenance.push(`value-at:${found.id}=${point.time}`);
    }
  }
  return {
    endpoint: { kind: 'anchor', anchor_kind: recordKinds[kind], anchor_id: recordId, ...(target.path ? { path: target.path } : {}) },
    extraProvenance,
  };
}
function recordEndpoint(model, target, label, modelHash = null) {
  return resolveRecordAnchor(model, target, label, modelHash).endpoint;
}

// ---------------------------------------------------------------------------------------------
// Shared graph reading and writing.

export async function readGraph(service, graphHash, accessScopes, { viewer = false } = {}) {
  const view = await service.queryNarrativeGraph({ graphHash, expectedGraphHash: graphHash, mode: 'full', includeContent: true,
    ...(viewer ? { includeViewerHistory: true } : {}),
    accessScopes: [...new Set(accessScopes)].sort() });
  if (view.graph_hash !== graphHash || !view.content_included) throw new Error('The construction record requires the exact graph with content.');
  if (!Number.isSafeInteger(view.graph.revision?.number) || view.graph.revision.number < 0) throw new Error('The graph needs a safe revision clock.');
  return view;
}
export const boundModelHash = (view) => view.graph?.source?.model_hash ?? view.graph?.source_snapshot?.model_hash ?? null;
async function boundModel(service, view) {
  const modelHash = boundModelHash(view);
  if (!modelHash) throw new Error('The graph is not bound to a model, so model records cannot be linked.');
  const { model } = await service.inspectModel({ modelHash, includeDefinition: true });
  return { modelHash, model };
}
function nextOrder(view, parentId) {
  const orders = view.edges.filter((edge) => edge.relation === 'contains' && edge.source?.node_id === parentId).map((edge) => edge.order);
  const valid = orders.filter((order) => Number.isSafeInteger(order) && order >= 0);
  return valid.length ? maxOf(valid) + 1 : 0;
}
function bounded(value, label) {
  if (Buffer.byteLength(JSON.stringify(value)) > 512 * 1024) throw new Error(`${label} exceeds 512 KiB; split it into several records.`);
}
function ensureRoot(view, { rootId, holder, clock, label, purpose, scopes, provenance }) {
  const existing = view.nodes.find((node) => node.id === rootId);
  if (existing) {
    if (existing.node_type !== 'understanding_process_root') throw new Error(`${rootId} exists but is not an understanding root.`);
    let declared = null;
    try { declared = JSON.parse(existing.text); } catch { declared = null; }
    if (declared?.clock && declared.clock !== clock) throw new Error(`${rootId} uses the ${declared.clock} clock, not ${clock}.`);
    return { rootId, nodes: [], roots: [] };
  }
  return { rootId, roots: [rootId], nodes: [{ id: rootId, node_type: 'understanding_process_root', role: 'metadata', title: label,
    text: JSON.stringify({ name: label, holder, clock, purpose }), holder, epistemic_status: 'authored_process', evidence_type: 'belief',
    authority: { source: holder, weight: 1 }, uncertainty: { kind: 'unknown' }, access_scopes: scopes, render: 'exclude', training: 'exclude', provenance }] };
}

// A root's id is shortened from its holder's name, so two names can arrive at the same one: names in other alphabets, or
// long names that begin alike. A root that stands there for someone else stays theirs, and this holder's gets an id made
// from the whole name. Spellings that differ only in punctuation or spacing are one holder.
const nameLetters = (name) => name.normalize('NFC').replace(/[^\p{L}\p{M}\p{N}\p{So}]+/gu, ' ').trim();
function ownRootId(view, rootId, holder) {
  const letters = nameLetters(holder);
  const standing = view.nodes.find((node) => node.id === rootId);
  if (standing && (!standing.holder || nameLetters(standing.holder) === letters)) return rootId;
  // One this holder already has: made beside another holder's, or beside one that these access scopes hide.
  const own = view.nodes.find((node) => node.node_type === 'understanding_process_root' && node.holder && nameLetters(node.holder) === letters
    && node.id.startsWith(`${rootId}.`) && /^[0-9a-f]{12}$/u.test(node.id.slice(rootId.length + 1)));
  return own ? own.id : standing ? `${rootId}.${sha256(letters).slice(0, 12)}` : rootId;
}
// A holder's own understanding root: every note a holder records lands here, whichever tool records it.
export function holderRootId(view, holder, clock = 'authoring_step') {
  return ownRootId(view, `understanding.${slug(holder)}${clock === 'story_time' ? '.story-time' : ''}`, holder);
}
export function ensureHolderRoot(view, { holder, clock = 'authoring_step', label = null, scopes, provenance }) {
  return ensureRoot(view, { rootId: holderRootId(view, holder, clock), holder, clock, scopes, provenance,
    label: label ?? `Understanding held by ${holder}`,
    purpose: clock === 'story_time' ? `What ${holder} thinks within the story, in world time.` : `The reasoning of ${holder} while constructing and revising this model and graph.` });
}
// The engine takes new nodes only when something joins them to the graph, and a new holder's first note or review can be
// about records of other models alone. Its root is then linked to the graph's first root, as an author record is, or to
// the model where the caller can read no root.
function joinNewRoot(view, root, rootId, edges, { firstId, scopes, provenance }) {
  const readable = new Map(view.nodes.map((node) => [node.id, node]));
  const first = readable.get(view.roots.find((id) => readable.has(id)));
  const modelHash = boundModelHash(view);
  if (!root.nodes.length || !view.graph.node_count || !(first || modelHash)) return;
  const joined = new Set([rootId]);
  for (const nodeId of joined) for (const { source, target } of edges) if (source.node_id === nodeId || target.node_id === nodeId) for (const end of [source, target]) {
    if (end.kind !== 'node' || readable.has(end.node_id)) return;
    joined.add(end.node_id);
  }
  edges.push({ id: `${firstId}.graph`, source: { kind: 'node', node_id: rootId }, relation: 'about',
    ...(first ? { target: { kind: 'node', node_id: first.id }, family: 'semantic' } : { target: { kind: 'anchor', anchor_kind: 'model', anchor_id: modelHash }, family: 'grounding' }),
    access_scopes: first?.access_scopes?.length ? scopes.filter((scope) => first.access_scopes.includes(scope)) : scopes, provenance });
}
export { nextOrder as nextPlacementOrder };

// ---------------------------------------------------------------------------------------------
// Understanding records: a thought, linked to what it is about.

// The construction record's kinds, with the node families of the Understanding Graph paper: foundation, surprise and
// repetition; consequence, tension, question and hypothesis; serendipity, decision and experiment; analysis, model,
// randomness, reference and library; prediction and evaluation.
export const noteKinds = Object.freeze(['question', 'hypothesis', 'prediction', 'interpretation', 'reason', 'criticism', 'revision',
  'decision', 'idea', 'reference', 'voice', 'plan', 'observation', 'estimate', 'assessment', 'report', 'lens',
  'foundation', 'surprise', 'repetition', 'consequence', 'tension', 'serendipity', 'experiment', 'analysis', 'model', 'randomness', 'library', 'evaluation']);
// What a report rests on. A documented fact is recorded as a report of its source, dated, so the world up to a
// documentary cutoff stays distinguishable from what the modeler supposed or invented.
const sourceSchema = z.object({
  citation: z.string().trim().min(3).max(1_000).describe('Who published what: author or organization, title, outlet.'),
  url: z.string().trim().url().max(2_000).optional(),
  published: z.string().trim().min(4).max(40).optional().describe('When the source was published, as a date.'),
  reportsOn: z.string().trim().min(4).max(80).optional().describe('The date or period the reported fact holds for.'),
}).strict();
export const understandingRecordSchema = z.object({
  graphHash: hash.optional().describe('The graph to append to (or an earlier revision of it: an add-only record advances to its newest head).'),
  modelHash: hash.optional().describe('Instead of graphHash, to start a brand-new model-bound Understanding Graph at revision 0.'),
  graphId: id.optional().describe('With modelHash: optional stable id for the new Understanding Graph.'),
  requestId: id, accessScopes: scopeList.default(['author']), exactRevision: z.boolean().default(false).describe('Write against graphHash exactly, creating a branch if it is not the newest revision. By default an add-only record goes to the newest head.'),
  holder: id, recordedBy: id.optional(),
  clock: z.enum(['authoring_step', 'story_time']).default('authoring_step'),
  rootLabel: z.string().trim().min(1).max(200).optional(),
  notes: z.array(z.object({
    nodeId: longId, kind: z.enum(noteKinds), text: prose, title: z.string().trim().min(1).max(300).optional(),
    parentNodeId: longId.optional().describe('Optional parent understanding node or root to nest this thought inside (nodes within nodes). Omit to place under the holder root.'),
    about: z.array(targetSchema).max(32).default([]),
    links: z.array(z.object({ relation: z.enum(linkRelations), targetNodeId: longId, why: whyText }).strict()).max(64).default([]),
    valueTime: z.number().finite().optional(),
    source: sourceSchema.optional().describe('For a report: the source it rests on. A report records what a source documents, not what you suppose.'),
    data: z.json().optional().describe('Any JSON. Write a whole number beyond 2^53, such as the id of a post, as text; as a number it loses its last digits.'),
  }).strict()).min(1).max(32),
}).strict().superRefine((input, context) => {
  if (Boolean(input.graphHash) === Boolean(input.modelHash)) {
    context.addIssue({ code: 'custom', path: ['graphHash'], message: 'Supply either graphHash (to append to an existing graph) or modelHash (to start a new model-bound graph), not both.' });
  }
  const ids = input.notes.map((note) => note.nodeId);
  if (new Set(ids).size !== ids.length) context.addIssue({ code: 'custom', path: ['notes'], message: 'Note IDs must be unique.' });
  for (const [index, note] of input.notes.entries()) {
    if (note.parentNodeId === note.nodeId) context.addIssue({ code: 'custom', path: ['notes', index, 'parentNodeId'], message: 'A note cannot be its own parent.' });
    if (!note.about.length && !note.links.length && !note.parentNodeId) context.addIssue({ code: 'custom', path: ['notes', index], message: 'A note must be about something: give at least one about target, link, or parentNodeId.' });
    if (input.clock === 'story_time' && note.valueTime === undefined) context.addIssue({ code: 'custom', path: ['notes', index, 'valueTime'], message: 'A story-time note needs its valueTime in world time.' });
    if (note.kind === 'report' && !note.source) context.addIssue({ code: 'custom', path: ['notes', index, 'source'], message: 'A report needs the source it rests on (source.citation, and a url and dates where there are any).' });
    if (note.source && note.kind !== 'report') context.addIssue({ code: 'custom', path: ['notes', index, 'source'], message: 'Only a report carries a source; use kind report for what a source documents.' });
    for (const [targetIndex, target] of note.about.entries()) {
      if (!target.record) continue;
      if (target.at !== undefined && !target.record.startsWith('process:')) context.addIssue({ code: 'custom', path: ['notes', index, 'about', targetIndex, 'at'], message: 'at can only be combined with a process:<id> target to anchor a dated value_series point.' });
      if (target.at !== undefined && target.path !== undefined) context.addIssue({ code: 'custom', path: ['notes', index, 'about', targetIndex, 'path'], message: 'Give either at (for a dated value_series point) or path, not both.' });
      if (target.holder !== undefined && target.at === undefined) context.addIssue({ code: 'custom', path: ['notes', index, 'about', targetIndex, 'holder'], message: 'holder is only used together with at to choose among multiple value_series holders.' });
    }
  }
});

const isUnderstandingContainer = (node) => node?.node_type === 'understanding_process_root'
  || node?.role === 'externalized_reflection'
  || String(node?.node_type ?? '').startsWith('understanding.');

// Whether a write was refused because its request id has stored something else. Sending the same call again is then
// refused again; a corrected call needs an id of its own.
export const requestIdTaken = (error) => /is already bound to a different [\w-]+ payload/u.test(error?.message ?? '');
// What a request stored is known by its id only until the server is started anew. Its notes are then met by theirs, which
// are made from the request's: sending the same call again finds them again.
export const notesStored = (error) => /^Node .+ already exists; use a new ID/su.test(error?.message ?? '');
// Of notes that go in several writes, the first ones may stand already and the rest be missing. So every write is tried, and
// one whose notes stand is passed over. What is thrown for it at the end, or for another refusal, says how many stand.
export async function storeMissing(batches, store) {
  let standing = 0; let refusal = null;
  for (const [index, batch] of batches.entries()) {
    try { await store(batch, index); } catch (error) {
      if (!notesStored(error)) throw Object.assign(error, { standing });
      standing += batch.length; refusal ??= error;
    }
  }
  if (refusal) throw Object.assign(refusal, { standing });
}
export const addedNow = (count) => (count ? `the ${count} that were missing` : 'none');

export function recordUnderstanding(service, raw) {
  return inTurn(service, raw?.graphHash, () => storeUnderstanding(service, raw));
}

async function storeUnderstanding(service, raw) {
  bounded(raw, 'An understanding record');
  const input = understandingRecordSchema.parse(raw);
  const scopes = [...new Set(input.accessScopes)].sort();
  const bootstrap = Boolean(input.modelHash && !input.graphHash);
  let head = { graphHash: null, advancedFrom: null };
  let view;
  let modelHash;
  let model;
  let reboundFrom = null; let takenLinks = {}; let bindingRefusal = null;
  if (bootstrap) {
    const inspected = await service.inspectModel({ modelHash: input.modelHash, includeDefinition: true });
    if (!inspected?.model) throw new Error(`Model ${input.modelHash.slice(0, 12)} is not a stored model; register it first.`);
    modelHash = input.modelHash;
    model = inspected.model;
    view = {
      nodes: [],
      edges: [],
      roots: [],
      graph: {
        id: input.graphId ?? `understanding.${slug(model.id ?? modelHash.slice(0, 12))}`,
        revision: { number: 0 },
        source: { kind: 'model', model_hash: modelHash },
      },
    };
  } else {
    head = await resolveAppendHead(service, input.graphHash, input.requestId, input.exactRevision);
    input.graphHash = head.graphHash;
    view = await readGraph(service, input.graphHash, scopes);
    const graphModelHash = boundModelHash(view);
    const needsModel = input.notes.some((note) => note.about.some((target) => target.record && !isExternalTarget(target, graphModelHash)));
    // A note about records of the model is about the model as it is now. Where the model was written to after the graph
    // was bound, the graph is bound first to the newest revision on its line (as life_passage_write and
    // life_direction_draw do), so a note can name what was just built with no rebind by hand. A retry writes where its
    // first attempt wrote, and exactRevision keeps the graph given. A rebind that is refused changes nothing: the
    // records are then looked up in the bound model, as they were before, and a record not found there is refused with
    // the reason the graph stayed behind.
    if (needsModel && graphModelHash && !input.exactRevision && !service.narrativeBatchReceipt?.(input.requestId)) {
      const heads = await modelHeadsAfter(service, graphModelHash).catch(() => []);
      if (heads.length === 1) {
        try {
          const moved = await rebindNarrativeGraph(service, { requestId: `rebind.${sha256([input.requestId, heads[0].modelHash]).slice(0, 32)}`, graphHash: input.graphHash, modelHash: heads[0].modelHash, accessScopes: scopes,
            reason: 'Bind the graph to the newest revision of its model before recording a note about its records.' });
          const movedView = await readGraph(service, moved.graphHash, scopes);
          reboundFrom = graphModelHash; input.graphHash = moved.graphHash; view = movedView;
          takenLinks = { ...(moved.droppedModelAnchorEdgeIds.length ? { droppedModelAnchorEdgeIds: moved.droppedModelAnchorEdgeIds } : {}),
            ...(moved.removedValuePointAnchors ? { removedValuePointAnchors: moved.removedValuePointAnchors } : {}), ...(moved.removedItemAnchors ? { removedItemAnchors: moved.removedItemAnchors } : {}) };
        } catch (error) { // the bound model stands
          bindingRefusal = `The model has a newer revision (${heads[0].modelHash.slice(0, 12)}), but the graph could not be bound to it: ${error.message}`;
        }
      }
    }
    ({ modelHash, model } = needsModel ? await boundModel(service, view) : { modelHash: boundModelHash(view), model: null });
  }
  const nodesById = new Map(view.nodes.map((node) => [node.id, node]));
  const batchNotesById = new Map(input.notes.map((note) => [note.nodeId, note]));
  const knownReferences = knownModelReferences(view);
  const step = view.graph.revision.number;
  const recordedBy = input.recordedBy ?? input.holder;
  const provenance = ['Meaning Model understanding record v1', `holder:${input.holder}`, `recorded-by:${recordedBy}`, `clock:${input.clock}`,
    ...(modelHash ? [`written-against-model:${modelHash}`] : []), `written-at-graph-revision:${step}`];
  const rootId = holderRootId(view, input.holder, input.clock);
  const needsHolderRoot = bootstrap || input.notes.some((note) => !note.parentNodeId || note.parentNodeId === rootId
    || note.about.some((target) => isExternalTarget(target, modelHash)));
  const root = needsHolderRoot
    ? ensureHolderRoot(view, { holder: input.holder, clock: input.clock, label: input.rootLabel ?? null, scopes, provenance })
    : { rootId, nodes: [], roots: [] };

  // Validate parentNodeId targets and detect cycles within the batch before mutating.
  for (const note of input.notes) {
    if (nodesById.has(note.nodeId)) throw new Error(`Node ${note.nodeId} already exists; use a new ID and link it with supersedes.`);
    if (!note.parentNodeId) continue;
    const seen = new Set([note.nodeId]);
    let cursor = note.parentNodeId;
    while (cursor && batchNotesById.has(cursor)) {
      if (seen.has(cursor)) throw new Error(`Note ${note.nodeId} has a parentNodeId cycle through ${cursor}.`);
      seen.add(cursor);
      cursor = batchNotesById.get(cursor).parentNodeId ?? null;
    }
    if (note.parentNodeId !== rootId && !batchNotesById.has(note.parentNodeId)) {
      const parent = nodesById.get(note.parentNodeId);
      if (!parent) throw new Error(`Note ${note.nodeId} nests under unknown or inaccessible parentNodeId ${note.parentNodeId}.`);
      if (!isUnderstandingContainer(parent)) {
        throw new Error(`Note ${note.nodeId} cannot nest inside non-understanding node ${note.parentNodeId} (${parent.role}/${parent.node_type}); link to document or passage nodes via about or links instead.`);
      }
    }
  }

  // Resolve access scopes across existing targets, bound model records (processes, value_series, claims),
  // parentNodeId chains, AND intra-batch semantic links via fixed-point convergence so note ordering
  // never widens a target's visibility.
  const modelRecordScopeGroups = (target) => {
    if (!model || !target.record || isExternalTarget(target, modelHash)) return [];
    const { kind, recordId } = splitRecord(target.record);
    const found = findRecord(model, kind, recordId, modelHash);
    if (!found) return [];
    const groups = [];
    if (kind === 'process' && found.access_scopes?.length) {
      groups.push({ label: target.at !== undefined ? `private ValueSeries anchor (${target.record})` : `private process (${target.record})`, scopes: found.access_scopes });
    } else if (kind === 'value_series') {
      const subject = (model.processes ?? []).find((proc) => proc.id === found.process_id);
      if (subject?.access_scopes?.length) groups.push({ label: `private ValueSeries anchor (${target.record})`, scopes: subject.access_scopes });
    } else if (kind === 'claim') {
      if (found.access_scopes?.length) groups.push({ label: `private claim (${target.record})`, scopes: found.access_scopes });
      const subject = (model.processes ?? []).find((proc) => proc.id === found.subject);
      if (subject?.access_scopes?.length) groups.push({ label: `private process (${found.subject})`, scopes: subject.access_scopes });
    }
    return groups;
  };
  const resolvedScopes = new Map();
  const batchTargetDeps = new Map();
  for (const note of input.notes) {
    let noteScopes = [...scopes];
    const deps = [];
    const intersect = (otherScopes, label = null) => {
      if (!otherScopes?.length) return;
      const next = noteScopes.filter((scope) => otherScopes.includes(scope));
      if (!next.length && label) {
        throw new Error(`Note ${note.nodeId} targets ${label} requiring scope [${otherScopes.join(', ')}], which shares no access scope with [${noteScopes.join(', ')}].`);
      }
      noteScopes = next;
    };
    if (note.parentNodeId && note.parentNodeId !== rootId) {
      if (nodesById.has(note.parentNodeId)) intersect(nodesById.get(note.parentNodeId).access_scopes);
      else if (batchNotesById.has(note.parentNodeId)) deps.push(note.parentNodeId);
    }
    for (const target of note.about) {
      if (target.record) {
        for (const group of modelRecordScopeGroups(target)) intersect(group.scopes, group.label);
      }
    }
    for (const targetNodeId of [...note.about.filter((target) => target.nodeId).map((target) => target.nodeId), ...note.links.map((link) => link.targetNodeId)]) {
      const existing = nodesById.get(targetNodeId) ?? root.nodes.find((node) => node.id === targetNodeId);
      if (existing) intersect(existing.access_scopes);
      else if (batchNotesById.has(targetNodeId)) deps.push(targetNodeId);
      else throw new Error(`Note ${note.nodeId} links to unknown or inaccessible node ${targetNodeId}.`);
    }
    resolvedScopes.set(note.nodeId, noteScopes);
    batchTargetDeps.set(note.nodeId, deps);
  }
  let changedScopes = true;
  while (changedScopes) {
    changedScopes = false;
    for (const note of input.notes) {
      const current = resolvedScopes.get(note.nodeId);
      let next = current;
      for (const depId of batchTargetDeps.get(note.nodeId) ?? []) {
        const depScopes = resolvedScopes.get(depId);
        if (depScopes?.length) next = next.filter((scope) => depScopes.includes(scope));
      }
      if (next.length !== current.length) {
        resolvedScopes.set(note.nodeId, next);
        changedScopes = true;
      }
    }
  }
  for (const note of input.notes) {
    if (!(resolvedScopes.get(note.nodeId)?.length)) {
      throw new Error(`Note ${note.nodeId} and its parent or targets share no access scope.`);
    }
  }

  const orderByParent = new Map();
  const takeOrder = (parentId) => {
    if (!orderByParent.has(parentId)) orderByParent.set(parentId, nextOrder(view, parentId));
    const current = orderByParent.get(parentId);
    orderByParent.set(parentId, current + 1);
    return current;
  };
  const nodes = [...root.nodes]; const edges = [];
  const endpoint = (nodeId) => ({ kind: 'node', node_id: nodeId });
  for (const note of input.notes) {
    const noteScopes = resolvedScopes.get(note.nodeId);
    const parentId = note.parentNodeId ?? rootId;
    const payload = { schema: 'meaning-model-understanding-note/v1', kind: note.kind, text: note.text, ...(note.source ? { source: note.source } : {}), ...(note.data === undefined ? {} : { data: note.data }) };
    const reported = note.kind === 'report';
    nodes.push({ id: note.nodeId, node_type: `understanding.${note.kind}`, role: 'externalized_reflection', ...(note.title ? { title: note.title } : {}),
      text: JSON.stringify(payload), holder: input.holder, epistemic_status: 'externalized_reflection', evidence_type: reported ? 'report' : 'belief',
      authority: { source: reported ? note.source.citation : input.holder, weight: 1 }, uncertainty: { kind: 'unknown' }, access_scopes: noteScopes,
      render: 'exclude', training: 'exclude', value_time: note.valueTime ?? step,
      provenance: reported ? [...provenance, `source:${note.source.citation}`, ...(note.source.url ? [`source-url:${note.source.url}`] : []), ...(note.source.published ? [`source-published:${note.source.published}`] : [])] : provenance });
    const edge = (suffix, target, family, relation, extra = {}) => {
      const { explanation, extraProvenance = [], ...rest } = extra;
      edges.push({ id: `${note.nodeId}.${suffix}`, source: endpoint(note.nodeId), target, family, relation,
        ...(explanation ? { explanation } : {}),
        access_scopes: noteScopes, provenance: extraProvenance.length ? [...provenance, ...extraProvenance] : provenance, ...rest });
    };
    edges.push({ id: `${note.nodeId}.placement`, source: endpoint(parentId), target: endpoint(note.nodeId), family: 'structural', relation: 'contains', order: takeOrder(parentId), access_scopes: noteScopes, provenance });
    for (const [index, target] of note.about.entries()) {
      const relation = target.relation ?? 'about';
      if (isExternalTarget(target, modelHash)) {
        const reference = await externalRecordNode(service, target, { scopes: noteScopes, provenance, placeUnder: rootId, order: takeOrder(rootId), known: knownReferences });
        nodes.push(...reference.nodes); edges.push(...reference.edges);
        edge(`about.${index}`, endpoint(reference.nodeId), 'semantic', relation, { explanation: target.why });
      } else if (target.record) {
        let resolved;
        try { resolved = resolveRecordAnchor(model, target, `Note ${note.nodeId}`, modelHash); } catch (error) {
          throw bindingRefusal ? new Error(`${error.message} ${bindingRefusal}`, { cause: error }) : error;
        }
        edge(`about.${index}`, resolved.endpoint, 'grounding', relation, { explanation: target.why, extraProvenance: resolved.extraProvenance });
      } else {
        edge(`about.${index}`, endpoint(target.nodeId), 'semantic', relation, { explanation: target.why });
      }
    }
    for (const [index, link] of note.links.entries()) {
      edge(`link.${index}`, endpoint(link.targetNodeId), 'semantic', link.relation, { explanation: link.why });
    }
  }
  joinNewRoot(view, root, rootId, edges, { firstId: input.notes[0].nodeId, scopes, provenance });
  const reason = `Record ${input.notes.length} understanding note${input.notes.length === 1 ? '' : 's'} held by ${input.holder}.`;
  let stored;
  try {
    stored = bootstrap
      ? await service.registerNarrativeGraph({
        requestId: input.requestId,
        narrativeGraph: {
          schema: 'life-sim-rust-narrative-graph/v1',
          id: view.graph.id,
          revision: { number: 0, reason, provenance },
          source: { kind: 'model', model_hash: modelHash },
          roots: root.roots,
          nodes,
          edges,
        },
      })
      : await service.applyNarrativeBatch({
        requestId: input.requestId,
        previousGraphHash: input.graphHash,
        appendScopes: scopes,
        narrativeBatch: {
          schema: 'life-sim-rust-narrative-batch/v1',
          previous_graph_hash: input.graphHash,
          reason,
          provenance,
          add_roots: root.roots,
          add_nodes: nodes,
          add_edges: edges,
        },
      });
  } catch (error) {
    const message = String(error?.message ?? error);
    if (/unknown variant `value_series`/u.test(message)) {
      throw new Error('The running life-sim-engine binary does not support value_series anchors (added in 0.20.0). Rebuild or install the engine binary for this server version.');
    }
    if (bootstrap && /already exists|already uses this id|duplicate|revision[- ]?(?:0|zero)/iu.test(message)) {
      let existingHint = '';
      if (typeof service.listNarrativeRevisions === 'function') {
        const listing = await service.listNarrativeRevisions({ graphId: view.graph.id }).catch(() => null);
        const heads = new Set(listing?.heads ?? []);
        const latest = (listing?.revisions ?? [])
          .filter((rev) => heads.has(rev.graph_hash))
          .sort((a, b) => b.operation_sequence - a.operation_sequence)[0];
        if (latest) {
          const check = await service.queryNarrativeGraph({ graphHash: latest.graph_hash, mode: 'skeleton', includeContent: false, accessScopes: scopes }).catch(() => null);
          if (check && check.visible_node_count > 0) {
            existingHint = ` Pass graphHash ${latest.graph_hash} instead of modelHash to append to that same graph, or pass a distinct graphId to start a separate graph.`;
          }
        }
      }
      throw new Error(`A graph with id "${view.graph.id}" already exists at revision 0.${existingHint || ' Pass the graphHash returned by your first write instead of modelHash to keep thoughts and text in one shared graph, or supply a distinct graphId.'}`);
    }
    throw error;
  }
  const holderRootExists = needsHolderRoot || nodesById.has(rootId);
  const storedRootId = stored.ownIds?.[rootId] ?? rootId;
  const placementParents = [...new Set(input.notes.map((note) => note.parentNodeId ?? rootId))];
  return { schema: 'meaning-model-understanding-record/v1', graphHash: stored.graphHash, previousGraphHash: bootstrap ? null : input.graphHash, ...(head.advancedFrom ? { advancedFrom: head.advancedFrom } : {}),
    understandingRootId: holderRootExists ? storedRootId : null,
    ...(!holderRootExists ? { placementParents } : {}),
    accessScopes: scopes,
    nodeIds: input.notes.map((note) => note.nodeId), authoringStep: step, writtenAgainstModel: modelHash,
    ...(reboundFrom ? { rebound: `The graph was bound to ${reboundFrom.slice(0, 12)}, behind its model; it is now bound to ${modelHash.slice(0, 12)}.`, ...takenLinks } : {}),
    graphMutation: true, worldMutation: false, semanticVerification: false,
    nextStep: `Pass graphHash ${stored.graphHash} and accessScopes ${JSON.stringify(scopes)} to life_understanding_read to re-enter, or to life_understanding_record / life_passage_write so thoughts and text stay in one shared graph.` };
}

// ---------------------------------------------------------------------------------------------
// Reviews, held by the actual reviewer.

export const reviewRecordSchema = z.object({
  exactRevision: z.boolean().default(false).describe('Write against graphHash exactly, creating a branch if it is not the newest revision. By default an add-only record goes to the newest head.'),
  graphHash: hash, requestId: id, accessScopes: scopeList, nodeId: longId,
  reviewer: z.object({ id, kind: z.enum(['model', 'human', 'estimator', 'tool']), model: id.optional(), family: id.optional(), label: z.string().trim().min(1).max(300).optional() }).strict(),
  recordedBy: id,
  independence: z.enum(['blind', 'informed', 'self']),
  reviewed: z.object({
    graphHash: hash.optional().describe('The graph revision the reviewer read. Omitted, it is the graphHash you give, even when the record itself goes to a newer head.'),
    rootId: longId.optional(), nodeIds: z.array(longId).max(64).default([]),
    materials: z.enum(['rendered_text', 'text_and_records', 'records', 'graph', 'external']),
    textSha256: hash.optional(), description: z.string().trim().min(1).max(4_000).optional(),
  }).strict(),
  prompt: z.object({ text: z.string().min(1).max(64_000).optional(), sha256: hash.optional() }).strict().optional(),
  review: z.object({
    text: prose, verdict: z.string().trim().min(1).max(2_000).optional(),
    findings: z.array(z.object({ text: z.string().trim().min(1).max(8_000), quote: z.string().max(4_000).optional(),
      severity: z.enum(['error', 'major', 'minor', 'note']).optional(), category: id.optional() }).strict()).max(200).default([]),
  }).strict(),
  about: z.array(targetSchema).max(32).default([]),
  links: z.array(z.object({ relation: z.enum(linkRelations), targetNodeId: longId, why: whyText }).strict()).max(64).default([]),
}).strict().superRefine((input, context) => {
  if (input.prompt?.text && input.prompt.sha256 && sha256(input.prompt.text) !== input.prompt.sha256) context.addIssue({ code: 'custom', path: ['prompt'], message: 'prompt.sha256 does not match prompt.text.' });
  if (input.independence === 'blind' && !['rendered_text', 'external'].includes(input.reviewed.materials)) context.addIssue({ code: 'custom', path: ['independence'], message: 'A blind review sees only the text; its materials are rendered_text or external.' });
  if (input.reviewed.materials === 'external' && (input.reviewed.graphHash || input.reviewed.rootId)) context.addIssue({ code: 'custom', path: ['reviewed'], message: 'A review of external material read no graph revision or root; describe the material in reviewed.description instead.' });
  for (const [targetIndex, target] of input.about.entries()) {
    if (!target.record) continue;
    if (target.at !== undefined && !target.record.startsWith('process:')) context.addIssue({ code: 'custom', path: ['about', targetIndex, 'at'], message: 'at can only be combined with a process:<id> target to anchor a dated value_series point.' });
    if (target.at !== undefined && target.path !== undefined) context.addIssue({ code: 'custom', path: ['about', targetIndex, 'path'], message: 'Give either at (for a dated value_series point) or path, not both.' });
    if (target.holder !== undefined && target.at === undefined) context.addIssue({ code: 'custom', path: ['about', targetIndex, 'holder'], message: 'holder is only used together with at to choose among multiple value_series holders.' });
  }
});

// Where the model a review read stands relative to the current one, walking the revision chain in both directions.
// A lookup that fails establishes nothing: the relation is unknown, not another branch, and the review is still kept.
async function modelRelation(service, reviewedModelHash, currentModelHash) {
  try {
    const back = await modelLineageSteps(service, reviewedModelHash, currentModelHash);
    if (back !== null) return { relation: 'ancestor', steps: back };
    const ahead = await modelLineageSteps(service, currentModelHash, reviewedModelHash);
    if (ahead !== null) return { relation: 'descendant', steps: ahead };
    return { relation: 'other', steps: null };
  } catch (error) {
    return { relation: 'unknown', steps: null, error: clip(oneLine(String(error?.message ?? error)), 300) };
  }
}

export function recordReview(service, raw) {
  return inTurn(service, raw?.graphHash, () => storeReview(service, raw));
}

async function storeReview(service, raw) {
  bounded(raw, 'A review record');
  const input = reviewRecordSchema.parse(raw);
  // Without reviewed.graphHash, the reviewer read the revision the caller names, not the newer head the record goes to.
  const givenGraphHash = input.graphHash;
  const head = await resolveAppendHead(service, input.graphHash, input.requestId, input.exactRevision);
  input.graphHash = head.graphHash;
  const scopes = [...new Set(input.accessScopes)].sort();
  const view = await readGraph(service, input.graphHash, scopes);
  const nodesById = new Map(view.nodes.map((node) => [node.id, node]));
  if (nodesById.has(input.nodeId)) throw new Error(`Node ${input.nodeId} already exists; use a new ID and link it with supersedes.`);
  // A review of material outside the graph read no graph revision; it only was recorded at one.
  const external = input.reviewed.materials === 'external';
  const reviewedGraphHash = external ? null : input.reviewed.graphHash ?? givenGraphHash;
  const reviewedView = external ? null : reviewedGraphHash === input.graphHash ? view : await readGraph(service, reviewedGraphHash, scopes);
  let render = null;
  if (input.reviewed.rootId) {
    if (!reviewedView.nodes.some((node) => node.id === input.reviewed.rootId)) throw new Error(`Reviewed root ${input.reviewed.rootId} is not in the reviewed graph revision.`);
    const rendered = await service.renderNarrativeGraph({ graphHash: reviewedGraphHash, expectedGraphHash: reviewedGraphHash, rootIds: [input.reviewed.rootId], accessScopes: scopes });
    render = { sha256: sha256(rendered.text), words: rendered.text.split(/\s+/u).filter(Boolean).length };
  }
  const textMatchesRender = render && input.reviewed.textSha256 ? render.sha256 === input.reviewed.textSha256 : null;
  const graphModelHash = boundModelHash(view);
  const bound = input.about.some((target) => target.record && !isExternalTarget(target, graphModelHash)) ? await boundModel(service, view) : { model: null, modelHash: graphModelHash };
  const model = bound.model;
  const knownReferences = knownModelReferences(view);
  const step = view.graph.revision.number;
  // The model of the version the reviewer read stays apart from the model current when the review is recorded: a review
  // of an older version is recorded at a newer head.
  const reviewedModelHash = external ? null : boundModelHash(reviewedView);
  // Which of the two came first is read from the revision chain, not from the hashes: the model read may be the current
  // one, an ancestor, a descendant, or neither within the bound (another branch).
  const lineage = reviewedModelHash && graphModelHash && reviewedModelHash !== graphModelHash ? await modelRelation(service, reviewedModelHash, graphModelHash) : null;
  const reviewedModelRelation = !reviewedModelHash || !graphModelHash ? null : lineage?.relation ?? 'current';
  // Earlier reviews that also read a version of the current model. Several can belong together, as a panel reading one
  // version; many can also mean the work is circling. A signal to look, not proof that nothing else changed.
  const sameModelReviews = reviewedModelRelation === 'current'
    ? view.nodes.filter((node) => node.node_type === 'review' && (node.provenance ?? []).includes(`reviewed-model:${reviewedModelHash}`))
      .sort((a, b) => (a.value_time ?? 0) - (b.value_time ?? 0)).map((node) => node.id) : [];
  const provenance = ['Meaning Model review record v1', `reviewer:${input.reviewer.id}`, `recorded-by:${input.recordedBy}`,
    `independence:${input.independence}`, external ? 'reviewed-material:external' : `reviewed-graph:${reviewedGraphHash}`,
    ...(reviewedModelHash ? [`reviewed-model:${reviewedModelHash}`] : []), ...(graphModelHash ? [`recorded-at-model:${graphModelHash}`] : []), `written-at-graph-revision:${step}`];
  const rootId = ownRootId(view, `review.${slug(input.reviewer.id)}`, input.reviewer.id);
  const root = ensureRoot(view, { rootId, holder: input.reviewer.id, clock: 'authoring_step', scopes, provenance,
    label: `Reviews by ${input.reviewer.label ?? input.reviewer.id}`, purpose: `Reviews held by ${input.reviewer.id}, recorded with what it was given and which revision it read.` });
  const payload = { schema: 'meaning-model-review/v1', kind: 'review', text: input.review.text,
    data: { reviewer: input.reviewer, recordedBy: input.recordedBy, independence: input.independence,
      reviewed: external ? { ...input.reviewed, recordedAtGraphHash: input.graphHash, recordedAtRevision: step }
        : { ...input.reviewed, graphHash: reviewedGraphHash, revision: reviewedView.graph.revision.number, modelHash: reviewedModelHash, ...(render ? { renderSha256: render.sha256, renderWords: render.words } : {}), textMatchesRender },
      recordedAtModelHash: graphModelHash,
      prompt: input.prompt ? { sha256: input.prompt.sha256 ?? (input.prompt.text ? sha256(input.prompt.text) : null), ...(input.prompt.text ? { text: input.prompt.text } : {}) } : null,
      verdict: input.review.verdict ?? null, findings: input.review.findings } };
  const endpoint = (nodeId) => ({ kind: 'node', node_id: nodeId });
  const nodes = [...root.nodes, { id: input.nodeId, node_type: 'review', role: 'externalized_reflection', title: `Review by ${input.reviewer.label ?? input.reviewer.id}`,
    text: JSON.stringify(payload), holder: input.reviewer.id, epistemic_status: 'attributed_review', evidence_type: 'belief',
    authority: { source: input.reviewer.id, weight: 1 }, uncertainty: { kind: 'unknown' }, access_scopes: scopes,
    render: 'exclude', training: 'exclude', value_time: step, provenance }];
  const edges = [{ id: `${input.nodeId}.placement`, source: endpoint(rootId), target: endpoint(input.nodeId), family: 'structural', relation: 'contains', order: nextOrder(view, rootId), access_scopes: scopes, provenance }];
  const edge = (suffix, target, family, relation, extra = {}) => {
    const { explanation, extraProvenance = [] } = extra;
    edges.push({ id: `${input.nodeId}.${suffix}`, source: endpoint(input.nodeId), target, family, relation,
      ...(explanation ? { explanation } : {}),
      access_scopes: scopes, provenance: extraProvenance.length ? [...provenance, ...extraProvenance] : provenance });
  };
  // Link to the reviewed material that still exists in the current revision.
  const reviewedNodes = [...new Set([input.reviewed.rootId, ...input.reviewed.nodeIds].filter(Boolean))];
  for (const [index, nodeId] of reviewedNodes.entries()) if (nodesById.has(nodeId)) edge(`reviews.${index}`, endpoint(nodeId), 'semantic', 'about');
  for (const [index, target] of input.about.entries()) {
    const relation = target.relation ?? 'about';
    if (isExternalTarget(target, bound.modelHash)) {
      const reference = await externalRecordNode(service, target, { scopes, provenance, placeUnder: rootId, order: nextOrder(view, rootId) + 1 + index, known: knownReferences });
      nodes.push(...reference.nodes); edges.push(...reference.edges);
      edge(`about.${index}`, endpoint(reference.nodeId), 'semantic', relation, { explanation: target.why });
    } else if (target.record) {
      const resolved = resolveRecordAnchor(model, target, `Review ${input.nodeId}`, bound.modelHash);
      edge(`about.${index}`, resolved.endpoint, 'grounding', relation, { explanation: target.why, extraProvenance: resolved.extraProvenance });
    } else if (nodesById.has(target.nodeId)) {
      edge(`about.${index}`, endpoint(target.nodeId), 'semantic', relation, { explanation: target.why });
    } else throw new Error(`Review ${input.nodeId} is about unknown node ${target.nodeId}.`);
  }
  for (const [index, link] of input.links.entries()) {
    if (!nodesById.has(link.targetNodeId)) throw new Error(`Review ${input.nodeId} links to unknown node ${link.targetNodeId}.`);
    edge(`link.${index}`, endpoint(link.targetNodeId), 'semantic', link.relation, { explanation: link.why });
  }
  // A first review by a new reviewer connects to the graph only through what it is about.
  if (root.nodes.length && edges.length === 1) throw new Error(`Review ${input.nodeId} is about nothing in the graph; give about (model records or nodes), links, or reviewed.rootId or nodeIds, so it is linked to what it reviews.`);
  joinNewRoot(view, root, rootId, edges, { firstId: input.nodeId, scopes, provenance });
  const stored = await service.applyNarrativeBatch({ requestId: input.requestId, previousGraphHash: input.graphHash, appendScopes: scopes, narrativeBatch: {
    schema: 'life-sim-rust-narrative-batch/v1', previous_graph_hash: input.graphHash,
    // A review of material outside the graph (an evidence packet, a file) names what it read, not a graph revision it never saw.
    reason: input.reviewed.materials === 'external'
      ? `Record a review by ${input.reviewer.id} of external material${input.reviewed.description ? ` (${clip(oneLine(input.reviewed.description), 160)})` : ''}, recorded at graph revision ${view.graph.revision.number}.`
      : `Record a review by ${input.reviewer.id} of graph revision ${reviewedView.graph.revision.number}.`, provenance,
    add_roots: root.roots, add_nodes: nodes, add_edges: edges } });
  return { ...(head.advancedFrom ? { advancedFrom: head.advancedFrom } : {}), schema: 'meaning-model-review-record/v1', graphHash: stored.graphHash, previousGraphHash: input.graphHash, reviewNodeId: input.nodeId,
    reviewerRootId: stored.ownIds?.[rootId] ?? rootId, reviewedGraphHash: external ? null : reviewedGraphHash, reviewedRevision: external ? null : reviewedView.graph.revision.number, render, textMatchesRender,
    reviewedModelHash, recordedAtModelHash: graphModelHash, reviewedModelRelation, graphMutation: true, worldMutation: false,
    ...(sameModelReviews.length ? { sameModelReviews: { count: sameModelReviews.length + 1, modelHash: graphModelHash, earlier: sameModelReviews.slice(-8) } } : {}),
    nextStep: [
      !external && !input.reviewed.graphHash && head.advancedFrom ? `No reviewed.graphHash was given, so the review is taken to have read the revision you named (${reviewedView.graph.revision.number}), not the newer head it is recorded at (${step}); if the reviewer read another version, record that with reviewed.graphHash.` : null,
      sameModelReviews.length ? `${sameModelReviews.length + 1} reviews have now read versions of the current model revision (${graphModelHash.slice(0, 12)}). That can be right, as when independent reviewers read one version or a review confirms the account, but it can also mean the work is circling: check whether these reviews exposed unmodeled assumptions or inadequate processes, and if they did, develop the model before reviewing again. If all you do is review and revise the prose while the model never changes, you are not using the tool, only revising a text endlessly.` : null,
      reviewedModelRelation === 'ancestor' ? `This review read a version bound to an earlier revision of the current model (${reviewedModelHash.slice(0, 12)}, ${lineage.steps} revision${lineage.steps === 1 ? '' : 's'} back): check which of its findings the current model already answers.` : null,
      reviewedModelRelation === 'descendant' ? `This review read a version bound to a later revision (${reviewedModelHash.slice(0, 12)}) than the model this graph line is bound to (${graphModelHash.slice(0, 12)}): its findings may concern changes this line does not have.` : null,
      reviewedModelRelation === 'other' ? `This review read a version bound to model revision ${reviewedModelHash.slice(0, 12)}, which is neither an ancestor nor a descendant of the current ${graphModelHash.slice(0, 12)} within ${MAX_LINEAGE_LINKS} revisions back: it may come from another branch, so check whether its findings apply to this line at all.` : null,
      reviewedModelRelation === 'unknown' ? `The review is recorded, but how the model it read (${reviewedModelHash.slice(0, 12)}) relates to the current ${graphModelHash.slice(0, 12)} could not be established (${lineage.error}): read the revision chain, for example with life_construction_replay and the current modelHash, before acting on its findings.` : null,
      'When a review exposes an unmodeled assumption or an inadequate process, answer it by developing the model and bringing the dependent prose into line; otherwise record why the existing model stands. Either way, link the note that gives the reason to this review with answers, so the replay shows what the review changed.',
    ].filter(Boolean).join(' ') };
}

// ---------------------------------------------------------------------------------------------
// Reading notes back: payloads, summaries of the records they concern.

export function notePayload(node) {
  if (typeof node?.text !== 'string') return { kind: null, text: '' };
  let parsed = null;
  try { parsed = JSON.parse(node.text); } catch { return { kind: null, text: node.text }; }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return { kind: null, text: node.text };
  if (typeof parsed.text === 'string') return { kind: parsed.kind ?? null, text: parsed.text, data: parsed.data };
  // Records stored as JSON without prose (audits, depth reviews, alien records, bundles) show their title and their most
  // readable field, at the top level or in their data: a decision and its rationale, a world's principle, a mechanism's
  // operator, a candidate's design principles, a statement, a rationale or a text.
  const data = parsed.data && typeof parsed.data === 'object' && !Array.isArray(parsed.data) ? parsed.data : {};
  const title = nonblank(node.title) ? oneLine(node.title) : null;
  const verdict = nonblank(data.decision?.verdict) && !(title ?? '').includes(data.decision.verdict) ? `${data.decision.verdict}: ` : '';
  const decision = nonblank(data.decision?.rationale) ? `${verdict}${data.decision.rationale}` : null;
  const readable = [parsed.summary, parsed.coverage, parsed.rationale, parsed.assessment, parsed.explanation, parsed.verdict, parsed.reason, parsed.purpose,
    parsed.question, parsed.statement, data.summary, decision, data.principle, data.operator, data.candidate?.design_principles, data.statement,
    data.rationale, data.text, data.note].find(nonblank);
  const titled = (text) => (title && !text.startsWith(title) ? `${title}: ${text}` : text);
  return { kind: parsed.kind ?? null, readable: Boolean(readable), data: parsed,
    text: readable ? titled(readable) : titled(`${parsed.schema ?? 'structured record'} (${Object.keys(parsed).slice(0, 8).join(', ')})`) };
}
// What a note says first: a review leads with its verdict, any other note with its text.
export function noteGist(payload) {
  const verdict = payload.kind === 'review' && nonblank(payload.data?.verdict) ? oneLine(payload.data.verdict) : null;
  if (!verdict) return payload.text;
  return `Verdict: ${/[.!?]$/u.test(verdict) ? verdict : `${verdict}.`} ${payload.text}`;
}
// An author can mark the relevant words of a long note with bodyQuote on
// data or one contained assessment. Return only words in this note. With
// multiple choices or no match, leave the ordinary preview alone.
export function selectedQuote(payload) {
  const { data } = payload;
  if (!data || typeof data !== 'object' || Array.isArray(data) || payload.kind === 'review') return null;
  const fields = [data, ...Object.values(data)].filter(item => typeof item?.bodyQuote === 'string');
  if (fields.length !== 1) return null;
  const bodyQuote = oneLine(fields[0].bodyQuote);
  if (!bodyQuote || !oneLine(payload.text).includes(bodyQuote)) return null;
  return { bodyQuote, sourceQuote: oneLine(fields[0].sourceQuote) };
}

export function notePreview(payload, limit) {
  const text = oneLine(noteGist(payload));
  if (text.length <= limit) return text;
  const opening = clip(text, limit);
  const quote = selectedQuote(payload)?.bodyQuote;
  if (!quote || opening.includes(quote)) return opening;
  const excerpt = (text.startsWith(quote) ? '' : '… ') + quote + (text.endsWith(quote) ? '' : ' …');
  return clip(excerpt, limit);
}

function recordSummary(model, anchorKind, anchorId, limit) {
  const kind = Object.entries(recordKinds).find(([, value]) => value === anchorKind)?.[0] ?? anchorKind;
  const record = model ? findRecord(model, kind === 'model' ? 'model' : kind, anchorId) : null;
  if (!record) return `${kind}:${anchorId}`;
  if (kind === 'event') return `event:${anchorId} "${clip(oneLine(record.boundary), limit)}"${nonblank(record.description) ? ` — ${clip(oneLine(record.description), limit)}` : ' (no description)'}`;
  if (kind === 'cut') return `cut:${anchorId} "${clip(oneLine(record.question), limit)}" ${cutAnswers(record)}`;
  if (kind === 'process') return `process:${anchorId} (${record.unit ?? 'no unit'}) ${clip(oneLine(record.scale?.semantic_role ?? ''), limit)}`;
  if (kind === 'value_series') return `value_series:${anchorId} (process ${record.process_id}, holder ${record.holder}, ${(record.points ?? []).length} pts)`;
  const text = record.boundary ?? record.label ?? record.description ?? record.lens ?? '';
  return `${kind}:${anchorId}${text ? ` "${clip(oneLine(text), limit)}"` : ''}`;
}
function cutAnswers(cut) {
  return `→ ${(cut.answers ?? []).map((answer) => `${answer.key} ${Number(answer.weight).toFixed(2)}`).join(', ')}${cut.conditioning ? ` [within ${cut.conditioning.cut_id}:${cut.conditioning.answer_key}]` : ''}`;
}

// ---------------------------------------------------------------------------------------------
// Outline: the present state at a chosen depth.

// The outline's section headings and the sections value that reads each.
const OUTLINE_SECTION_OF_HEADING = { Descriptions: 'coverage', Things: 'things', Events: 'events', Processes: 'processes', Concepts: 'concepts',
  Understanding: 'understanding', Documents: 'documents' };
// How many notes' model bases the outline also lists as records. Each is two hashes and a sentence; listed for every
// note of a long work they came to as much as the outline itself, which already says the basis on the note's line.
const NOTE_BASES_LISTED = 12;
export const outlineSchema = z.object({
  graphHash: hash.optional(), modelHash: hash.optional(),
  accessScopes: z.array(id).max(64).default([]),
  understanding: z.enum(['none', 'count', 'first_line', 'full']).default('first_line'),
  sections: z.array(z.enum(['coverage', 'things', 'events', 'processes', 'concepts', 'understanding', 'documents'])).min(1).max(7)
    .default(['coverage', 'things', 'events', 'processes', 'concepts', 'understanding', 'documents']),
  focusEventId: longId.optional(),
  textLimit: z.number().int().min(40).max(4_000).default(240),
  // Under the size at which clients save a result to a file instead of showing it (about 50,000 characters, with
  // the result's other fields and escaping on top of the outline).
  maxChars: z.number().int().min(2_000).max(400_000).default(45_000),
  detail: z.enum(['full', 'skeleton']).default('full'),
  cursor: z.string().max(1_024).optional().describe('Continue a cut outline where its last part ended: the nextCursor of the previous read with the same arguments.'),
}).strict().refine((input) => Boolean(input.graphHash || input.modelHash), 'Supply graphHash (the graph and its bound model, with notes) or modelHash (a model alone); both only when the graph is bound to that model.');

function anchoredNotes(view) {
  const nodes = new Map(view.nodes.map((node) => [node.id, node]));
  const byRecord = new Map();
  for (const edge of view.edges) {
    if (edge.source?.kind !== 'node' || edge.target?.kind !== 'anchor') continue;
    const node = nodes.get(edge.source.node_id);
    if (!node || node.boundary === true || node.content_included === false || node.role === 'story_passage') continue;
    const key = `${edge.target.anchor_kind}:${edge.target.anchor_id}`;
    if (!byRecord.has(key)) byRecord.set(key, []);
    if (!byRecord.get(key).includes(node)) byRecord.get(key).push(node);
  }
  return byRecord;
}
// A withdrawn record stays in the model as history; the outline says so where it lists it.
function withdrawnMark(record, limit) {
  if (!record?.withdrawn) return '';
  const replaced = (record.withdrawn.superseded_by ?? []).length ? `; superseded by ${record.withdrawn.superseded_by.join(', ')}` : '';
  return ` [withdrawn: ${clip(oneLine(record.withdrawn.reason ?? ''), limit)}${replaced}]`;
}

// Links from later notes to a note or review, by relation, counted from one graph revision.
function responsesTo(view) {
  const responses = new Map();
  for (const edge of view?.edges ?? []) if (edge.source?.kind === 'node' && edge.target?.kind === 'node' && ['answers', 'contradicts', 'supersedes', 'refines'].includes(edge.relation)) {
    if (!responses.has(edge.target.node_id)) responses.set(edge.target.node_id, {});
    const counts = responses.get(edge.target.node_id); counts[edge.relation] = (counts[edge.relation] ?? 0) + 1;
  }
  return responses;
}
// A writing stamp records the model the note was written against, not a dependency or a validity judgment.
// Different hashes do not establish ancestry: the note may have come from another branch.
function noteModelBasis(node, currentModel) {
  const stamps = (node.provenance ?? []).filter((item) => typeof item === 'string' && item.startsWith('written-against-model:'));
  const models = stamps.map((item) => /^written-against-model:([a-f0-9]{64})$/u.exec(item)?.[1] ?? null);
  const writtenAgainstModel = models.length && models.every(Boolean) && new Set(models).size === 1 ? models[0] : null;
  const modelBasis = !writtenAgainstModel || !currentModel ? 'unknown' : writtenAgainstModel === currentModel ? 'current' : 'different';
  const modelBasisAnnotation = modelBasis === 'different'
    ? `different model basis: written against ${writtenAgainstModel.slice(0, 12)}; current ${currentModel.slice(0, 12)}; applicability unchecked`
    : modelBasis === 'unknown' ? `model basis unknown: ${writtenAgainstModel ? 'no current bound model' : 'no unambiguous written-against-model stamp'}` : null;
  return { writtenAgainstModel, currentModel, modelBasis, modelBasisAnnotation };
}
function noteLine(node, level, limit, responses = null, basis = null) {
  const payload = notePayload(node);
  const text = level === 'full' ? noteGist(payload) : notePreview(payload, limit);
  const label = `${node.node_type}${node.holder ? ` by ${node.holder}` : ''}`;
  const findings = payload.kind === 'review' && Array.isArray(payload.data?.findings) ? payload.data.findings.length : 0;
  const counts = responses?.get(node.id);
  const extra = [findings ? `${findings} finding${findings === 1 ? '' : 's'}` : null,
    counts ? `later: ${Object.entries(counts).map(([relation, count]) => `${count} ${relation}`).join(', ')}` : null].filter(Boolean);
  const suffix = extra.length ? ` [${extra.join('; ')}]` : '';
  const basisMark = basis?.modelBasisAnnotation ? ` [${basis.modelBasisAnnotation}]` : '';
  return `${node.id} [${label}]: ${text}${suffix}${basisMark}`;
}

// ---------------------------------------------------------------------------------------------
// Embedded Understanding Graph analysis & re-entry: nesting, active vs. superseded state,
// edge rationales (why), value_series point resolution, skeleton, and neighborhood traversal.

export const isThoughtNode = (node) => Boolean(node) && (node.role === 'externalized_reflection' || String(node.node_type ?? '').startsWith('understanding.'));
const isDocumentNode = (node) => Boolean(node) && (node.role === 'story_passage' || node.role === 'document_root'
  || ['document.part', 'document.passage', 'document.source', 'document.segment'].includes(node.node_type));

export function valueAtFromProvenance(edge, seriesId) {
  const prefix = `value-at:${seriesId}=`;
  const found = (edge?.provenance ?? []).find((entry) => typeof entry === 'string' && entry.startsWith(prefix));
  if (!found) return null;
  const parsed = Number(found.slice(prefix.length));
  return Number.isFinite(parsed) ? parsed : null;
}

export function analyzeUnderstandingGraph(view, model = null) {
  const nodes = new Map();
  for (const node of view?.nodes ?? []) {
    if (!node || node.boundary === true || node.content_included === false) continue;
    nodes.set(node.id, node);
  }
  const edges = (view?.edges ?? []).filter((edge) => {
    if (edge.source?.kind === 'node' && !nodes.has(edge.source.node_id)) return false;
    if (edge.target?.kind === 'node' && !nodes.has(edge.target.node_id)) return false;
    return true;
  });
  const parentOf = new Map();
  const childrenByParent = new Map();
  const supersededBy = new Map();
  const resolvedBy = new Map();
  const invalidatedBy = new Map();
  const outEdges = new Map();
  const inEdges = new Map();
  const push = (map, key, value) => {
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(value);
  };
  for (const edge of edges) {
    if (edge.relation === 'contains' && edge.source?.kind === 'node' && edge.target?.kind === 'node') {
      parentOf.set(edge.target.node_id, edge.source.node_id);
      push(childrenByParent, edge.source.node_id, { id: edge.target.node_id, order: edge.order ?? 0 });
      continue;
    }
    if (edge.source?.kind === 'node') push(outEdges, edge.source.node_id, edge);
    if (edge.target?.kind === 'node') push(inEdges, edge.target.node_id, edge);
    if (edge.relation === 'supersedes' && edge.source?.kind === 'node' && edge.target?.kind === 'node') {
      const src = nodes.get(edge.source.node_id);
      const tgt = nodes.get(edge.target.node_id);
      // Same-holder supersession preserves plural accounts: one holder cannot silently suppress another's node.
      if (!src?.holder || !tgt?.holder || src.holder === tgt.holder) {
        push(supersededBy, edge.target.node_id, edge.source.node_id);
      }
    }
  }
  // Compute resolution and invalidation only from currently live (non-superseded) edges:
  // retracting (superseding) the sole answer reopens the question, and same-holder invalidation retires a hypothesis.
  for (const edge of edges) {
    if (!['answers', 'validates', 'invalidates'].includes(edge.relation)) continue;
    if (edge.source?.kind !== 'node' || edge.target?.kind !== 'node') continue;
    if (supersededBy.has(edge.source.node_id)) continue;
    push(resolvedBy, edge.target.node_id, { relation: edge.relation, by: edge.source.node_id });
    if (edge.relation === 'invalidates') {
      const src = nodes.get(edge.source.node_id);
      const tgt = nodes.get(edge.target.node_id);
      if (!src?.holder || !tgt?.holder || src.holder === tgt.holder) {
        push(invalidatedBy, edge.target.node_id, edge.source.node_id);
      }
    }
  }
  const childrenOf = new Map();
  for (const [parentId, list] of childrenByParent) {
    list.sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
    childrenOf.set(parentId, list.map((item) => item.id));
  }
  const seriesById = new Map((model?.value_series ?? []).map((series) => [series.id, series]));
  const resolveValuePoint = (endpoint, edge) => {
    if (endpoint?.kind !== 'anchor' || endpoint.anchor_kind !== 'value_series') return null;
    const series = seriesById.get(endpoint.anchor_id);
    if (!series) return null;
    let point = null;
    const parsedPath = parseValueSeriesPointPath(endpoint.path);
    if (parsedPath) point = (series.points ?? [])[parsedPath.index] ?? null;
    if (!point) {
      const at = valueAtFromProvenance(edge, series.id);
      if (at !== null) point = (series.points ?? []).find((item) => item.time === at) ?? null;
    }
    return {
      seriesId: series.id,
      processId: series.process_id,
      holder: series.holder,
      ...(point ? {
        at: point.time,
        ...(point.value !== undefined && point.value !== null ? { value: point.value } : {}),
        ...(point.state !== undefined && point.state !== null ? { state: point.state } : {}),
        tag: point.tag,
        ...(parsedPath?.suffix ? { field: parsedPath.suffix } : {}),
      } : {}),
    };
  };
  const describeEndpoint = (endpoint) => (endpoint?.kind === 'node' ? endpoint.node_id : `${endpoint?.anchor_kind}:${endpoint?.anchor_id}${endpoint?.path ?? ''}`);
  const formatLink = (edge, side) => {
    const endpoint = edge[side];
    const valuePoint = resolveValuePoint(endpoint, edge);
    return {
      relation: edge.relation,
      [side === 'target' ? 'target' : 'source']: describeEndpoint(endpoint),
      ...(edge.explanation ? { why: edge.explanation } : {}),
      ...(valuePoint ? { valuePoint } : {}),
    };
  };
  const statusOf = (node) => {
    if (supersededBy.has(node.id)) return 'superseded';
    const payload = notePayload(node);
    const kind = payload.kind ?? (String(node.node_type ?? '').startsWith('understanding.') ? String(node.node_type).slice('understanding.'.length) : null);
    if (['hypothesis', 'prediction'].includes(kind) && invalidatedBy.has(node.id)) return 'invalidated';
    const resolvers = resolvedBy.get(node.id) ?? [];
    if (['question', 'tension'].includes(kind) && resolvers.some((item) => item.relation === 'answers')) return 'resolved';
    if (kind === 'prediction' && resolvers.some((item) => item.relation === 'validates')) return 'resolved';
    return 'open';
  };
  return { nodes, edges, parentOf, childrenOf, supersededBy, resolvedBy, invalidatedBy, outEdges, inEdges, seriesById, resolveValuePoint, describeEndpoint, formatLink, statusOf };
}

// Engine intervals are half-open. A point Event is present at its exact instant.
export function activeAt(event, at) {
  const start = event?.interval?.start;
  const end = event?.interval?.end ?? start;
  return Number.isFinite(start) && (end > start ? (start <= at && at < end) : at === start);
}

// A writer's step is not a date in the world. Older nested notes may declare their clock only at the root.
export function thoughtAfter(node, analyzed, at) {
  if (!Number.isFinite(at) || !Number.isFinite(node.value_time) || node.value_time <= at) return false;
  if ((node.provenance ?? []).includes('clock:story_time')) return true;
  let rootId = node.id;
  for (let step = 0; step < 4_096 && analyzed.parentOf.has(rootId); step += 1) rootId = analyzed.parentOf.get(rootId);
  try { return JSON.parse(analyzed.nodes.get(rootId)?.text ?? 'null')?.clock === 'story_time'; } catch { return false; }
}

export function activeThoughtsForMoment(view, model, { at, colliding = [], activeEventIds = [], limit = 8 } = {}, analysis = null) {
  if (!view || !model) return [];
  const analyzed = analysis ?? analyzeUnderstandingGraph(view, model);
  const focusProcesses = new Set();
  for (const jump of colliding ?? []) {
    if (jump?.processId) focusProcesses.add(jump.processId);
    if (jump?.otherProcessId) focusProcesses.add(jump.otherProcessId);
    for (const pid of jump?.processes ?? []) focusProcesses.add(pid);
  }
  const focusEvents = new Set(activeEventIds ?? []);
  if (Number.isFinite(at)) {
    for (const event of model.meaning_model?.events ?? []) if (activeAt(event, at)) focusEvents.add(event.id);
  }
  const hits = [];
  for (const node of analyzed.nodes.values()) {
    if (!isThoughtNode(node)) continue;
    const status = analyzed.statusOf(node);
    if (status === 'superseded' || status === 'invalidated') continue;
    if (thoughtAfter(node, analyzed, at)) continue;
    const links = analyzed.outEdges.get(node.id) ?? [];
    let best = null;
    for (const edge of links) {
      const target = edge.target;
      if (target?.kind !== 'anchor') continue;
      let score = 0;
      let valuePoint = null;
      if (target.anchor_kind === 'value_series') {
        valuePoint = analyzed.resolveValuePoint(target, edge);
        const series = analyzed.seriesById.get(target.anchor_id);
        const pid = series?.process_id;
        const isPointAnchor = Boolean(parseValueSeriesPointPath(target.path)) || valueAtFromProvenance(edge, target.anchor_id) !== null;
        if (isPointAnchor) {
          // Never surface future measurements (point.at > at) when reconstructing an earlier moment.
          if (valuePoint?.at === undefined || (Number.isFinite(at) && valuePoint.at > at)) continue;
          const lag = Number.isFinite(at) ? at - valuePoint.at : Infinity;
          if (pid && focusProcesses.has(pid)) {
            score = lag <= 1 ? 5 : 2;
          } else if (lag <= 0.5) {
            score = 3;
          }
        } else if (pid && focusProcesses.has(pid)) {
          score = 3;
        }
      } else if (target.anchor_kind === 'process' && focusProcesses.has(target.anchor_id)) {
        score = 3;
      } else if (target.anchor_kind === 'event' && focusEvents.has(target.anchor_id)) {
        score = 2;
      }
      if (score > (best?.score ?? 0)) best = { score, edge, valuePoint };
    }
    if (!best) continue;
    const payload = notePayload(node);
    const kind = payload.kind ?? String(node.node_type ?? '').replace(/^understanding\./u, '');
    const openBoost = ['tension', 'question', 'hypothesis', 'prediction'].includes(kind) && status === 'open' ? 2 : 0;
    hits.push({
      rank: best.score + openBoost,
      item: {
        id: node.id,
        kind,
        status,
        ...(node.holder ? { holder: node.holder } : {}),
        ...(node.title ? { title: node.title } : {}),
        text: notePreview(payload, 200),
        link: analyzed.formatLink(best.edge, 'target'),
      },
    });
  }
  hits.sort((a, b) => b.rank - a.rank || a.item.id.localeCompare(b.item.id));
  return hits.slice(0, limit).map((entry) => entry.item);
}

// Reading notes whole, or re-entering the embedded Understanding Graph (open tensions/questions/hypotheses,
// nested skeleton, or local neighborhood around a focus node or model record).
export const noteReadSchema = z.object({
  graphHash: hash,
  accessScopes: z.array(id).max(64).default([]),
  nodeIds: z.array(z.string().trim().min(1).max(1_024)).min(1).max(32).optional(),
  mode: z.enum(['notes', 'reenter', 'skeleton', 'neighborhood']).optional()
    .describe('notes (default when nodeIds given): read exact nodes whole; reenter (default when nodeIds omitted): active thoughts grouped by status/kind plus linked documents; skeleton: nested hierarchy map of understanding and document roots; neighborhood: bounded traversal around focus.nodeId.'),
  focus: z.object({
    nodeId: longId.optional().describe('Focus around one graph node (required for neighborhood; optional for reenter).'),
    record: z.string().trim().min(1).max(1_024).optional().describe('Focus on thoughts anchored to this model record, e.g. process:ada.fear, event:ev.1, or value_series:<id>.'),
    processId: longId.optional().describe('Focus on thoughts anchored to this process or any of its value_series points.'),
    query: z.string().trim().min(1).max(300).optional().describe('Case-insensitive text filter on node id, title, text, or edge why.'),
  }).strict().optional(),
  holder: id.optional().describe('Filter thoughts to one holder.'),
  kinds: z.array(z.enum(noteKinds)).min(1).max(32).optional().describe('Filter thoughts to these kinds.'),
  includeSuperseded: z.boolean().default(false).describe('Include superseded history nodes alongside live active nodes.'),
  direction: z.enum(['both', 'ancestors', 'descendants']).default('both').describe('Traversal direction for mode "neighborhood".'),
  depth: z.number().int().min(1).max(6).default(2).describe('Traversal depth for mode "skeleton" or "neighborhood".'),
  limit: z.number().int().min(1).max(100).default(25).describe('Maximum nodes returned in reenter or neighborhood modes.'),
  textLimit: z.number().int().min(40).max(4_000).optional().meta({ default: 280 }).describe('Clip length for note previews in reenter, skeleton, and neighborhood modes.'),
}).strict().superRefine((input, ctx) => {
  const mode = input.mode ?? (input.nodeIds?.length ? 'notes' : 'reenter');
  if (mode === 'notes' && !input.nodeIds?.length) {
    ctx.addIssue({ code: 'custom', path: ['nodeIds'], message: 'mode "notes" requires nodeIds; omit mode or use "reenter", "skeleton", or "neighborhood" to explore without knowing nodeIds.' });
  }
  if (mode === 'neighborhood' && !input.focus?.nodeId) {
    ctx.addIssue({ code: 'custom', path: ['focus', 'nodeId'], message: 'mode "neighborhood" requires focus.nodeId.' });
  }
});

export async function readNotes(service, raw) {
  const input = noteReadSchema.parse(raw);
  const textLimit = input.textLimit ?? 280;
  const mode = input.mode ?? (input.nodeIds?.length ? 'notes' : 'reenter');
  const view = await readGraph(service, input.graphHash, input.accessScopes);
  const graphModelHash = boundModelHash(view);
  const hasValueSeriesAnchor = (view.edges ?? []).some((edge) => edge.target?.anchor_kind === 'value_series' || edge.source?.anchor_kind === 'value_series');
  let model = null;
  if (graphModelHash && hasValueSeriesAnchor) {
    try {
      const inspected = await service.inspectModel({ modelHash: graphModelHash, includeDefinition: true });
      model = inspected?.model ?? null;
    } catch { model = null; }
  }
  const analyzed = analyzeUnderstandingGraph(view, model);

  if (mode === 'notes') {
    const notes = input.nodeIds.map((nodeId) => {
      const node = analyzed.nodes.get(nodeId);
      if (!node) return { id: nodeId, found: false, reason: 'unknown, or hidden by these access scopes' };
      const payload = notePayload(node);
      let completePayload = null;
      try { completePayload = JSON.parse(node.text); } catch { /* A plain-text review has no JSON payload. */ }
      const superseded = analyzed.supersededBy.has(nodeId);
      const supersededByIds = analyzed.supersededBy.get(nodeId) ?? [];
      return {
        id: node.id, found: true, nodeType: node.node_type, role: node.role, holder: node.holder ?? null, subject: node.subject ?? null, title: node.title ?? null,
        kind: payload.kind, text: payload.text, data: (payload.readable === undefined ? null : payload.data.data) ?? payload.data ?? null, valueTime: node.value_time ?? null,
        source: completePayload?.source ?? null, epistemicStatus: node.epistemic_status ?? null, evidenceType: node.evidence_type ?? null,
        evidenceCutoff: node.evidence_cutoff ?? null, authority: node.authority ?? null, uncertainty: node.uncertainty ?? null,
        provenance: node.provenance ?? [], accessScopes: node.access_scopes ?? [], ...noteModelBasis(node, graphModelHash),
        parentNodeId: analyzed.parentOf.get(nodeId) ?? null,
        childNodeIds: analyzed.childrenOf.get(nodeId) ?? [],
        status: analyzed.statusOf(node),
        superseded,
        ...(supersededByIds.length ? { supersededBy: supersededByIds } : {}),
        linksOut: (analyzed.outEdges.get(nodeId) ?? []).map((edge) => analyzed.formatLink(edge, 'target')),
        linksIn: (analyzed.inEdges.get(nodeId) ?? []).map((edge) => analyzed.formatLink(edge, 'source')),
      };
    });
    return { schema: 'meaning-model-note-read/v1', graphHash: input.graphHash, notes };
  }

  const compactNode = (node) => {
    const payload = notePayload(node);
    const kind = payload.kind ?? (String(node.node_type ?? '').startsWith('understanding.') ? String(node.node_type).slice('understanding.'.length) : node.node_type);
    const supersededByIds = analyzed.supersededBy.get(node.id) ?? [];
    return {
      id: node.id,
      kind,
      nodeType: node.node_type,
      role: node.role,
      ...(node.holder ? { holder: node.holder } : {}),
      ...(node.title ? { title: node.title } : {}),
      status: analyzed.statusOf(node),
      ...(supersededByIds.length ? { supersededBy: supersededByIds } : {}),
      parentNodeId: analyzed.parentOf.get(node.id) ?? null,
      childNodeIds: analyzed.childrenOf.get(node.id) ?? [],
      text: notePreview(payload, textLimit),
      linksOut: (analyzed.outEdges.get(node.id) ?? []).map((edge) => analyzed.formatLink(edge, 'target')),
      linksIn: (analyzed.inEdges.get(node.id) ?? []).map((edge) => analyzed.formatLink(edge, 'source')),
    };
  };

  // What holder, kinds and focus ask for, in every mode: they filter thoughts, and leave documents as they are.
  const rawFocusRecord = input.focus?.record ?? null;
  let focusRecord = rawFocusRecord;
  if (rawFocusRecord) {
    const colon = rawFocusRecord.indexOf(':');
    if (colon > 0) {
      const prefix = rawFocusRecord.slice(0, colon);
      if (prefix in recordKinds) focusRecord = `${recordKinds[prefix]}:${rawFocusRecord.slice(colon + 1)}`;
    }
  }
  const focusProcess = input.focus?.processId ?? (focusRecord?.startsWith('process:') ? focusRecord.slice('process:'.length) : null);
  const focusQuery = input.focus?.query?.toLowerCase() ?? null;
  const kindSet = input.kinds ? new Set(input.kinds) : null;

  const filtered = Boolean(input.holder || kindSet || focusRecord || focusProcess || focusQuery);
  const passesFilters = (node) => {
    if (input.holder && node.holder !== input.holder) return false;
    const kind = notePayload(node).kind ?? String(node.node_type ?? '').replace(/^understanding\./u, '');
    if (kindSet && !kindSet.has(kind)) return false;
    if (focusRecord || focusProcess) {
      const links = [...(analyzed.outEdges.get(node.id) ?? []), ...(analyzed.inEdges.get(node.id) ?? [])];
      const hit = links.some((edge) => {
        for (const ep of [edge.source, edge.target]) {
          if (ep?.kind !== 'anchor') continue;
          const exact = `${ep.anchor_kind}:${ep.anchor_id}`;
          if (focusRecord && exact === focusRecord) return true;
          if (focusProcess && ep.anchor_kind === 'process' && ep.anchor_id === focusProcess) return true;
          if (focusProcess && ep.anchor_kind === 'value_series' && analyzed.seriesById.get(ep.anchor_id)?.process_id === focusProcess) return true;
        }
        return false;
      });
      if (!hit) return false;
    }
    if (focusQuery) {
      const payload = notePayload(node);
      const hay = [node.id, node.title ?? '', payload.text ?? '', ...(analyzed.outEdges.get(node.id) ?? []).map((e) => e.explanation ?? '')].join(' ').toLowerCase();
      if (!hay.includes(focusQuery)) return false;
    }
    return true;
  };

  const wanted = (node) => isThoughtNode(node) && (input.includeSuperseded || !analyzed.supersededBy.has(node.id)) && passesFilters(node);

  if (mode === 'skeleton') {
    const inSubtree = (test, memo = new Map()) => function found(nodeId, trail = new Set()) {
      if (memo.has(nodeId)) return memo.get(nodeId);
      if (trail.has(nodeId)) return false;
      const node = analyzed.nodes.get(nodeId);
      if (!node) return false;
      if (test(node)) {
        memo.set(nodeId, true);
        return true;
      }
      trail.add(nodeId);
      const any = (analyzed.childrenOf.get(nodeId) ?? []).some((childId) => found(childId, trail));
      trail.delete(nodeId);
      memo.set(nodeId, any);
      return any;
    };
    const hasLiveInSubtree = inSubtree((node) => !isThoughtNode(node) || !analyzed.supersededBy.has(node.id));
    // With a filter, a thought or a holder's root stays when it matches or something under it does.
    const hasWantedInSubtree = inSubtree(wanted);
    const leftOut = (node) => filtered && (isThoughtNode(node) || node.node_type === 'understanding_process_root') && !hasWantedInSubtree(node.id);
    const buildTree = (nodeId, remainingDepth, visited = new Set()) => {
      const node = analyzed.nodes.get(nodeId);
      if (!node || visited.has(nodeId)) return null;
      visited.add(nodeId);
      const childrenIds = analyzed.childrenOf.get(nodeId) ?? [];
      const payload = notePayload(node);
      const outCount = (analyzed.outEdges.get(nodeId) ?? []).length;
      const inCount = (analyzed.inEdges.get(nodeId) ?? []).length;
      const entry = {
        id: node.id,
        nodeType: node.node_type,
        role: node.role,
        ...(node.holder ? { holder: node.holder } : {}),
        ...(node.title ? { title: node.title } : {}),
        ...(isThoughtNode(node) ? { status: analyzed.statusOf(node) } : {}),
        gist: notePreview(payload, input.textLimit ?? 160),
        childCount: childrenIds.length,
        linkCount: outCount + inCount,
      };
      if (remainingDepth > 0 && childrenIds.length) {
        const children = [];
        for (const childId of childrenIds) {
          const childNode = analyzed.nodes.get(childId);
          if (!childNode) continue;
          if (!input.includeSuperseded && isThoughtNode(childNode) && analyzed.supersededBy.has(childId) && !hasLiveInSubtree(childId)) continue;
          if (leftOut(childNode)) continue;
          const built = buildTree(childId, remainingDepth - 1, new Set(visited));
          if (built) children.push(built);
        }
        if (children.length) entry.children = children;
      }
      return entry;
    };
    const rootIds = (view.roots ?? []).filter((rootId) => analyzed.nodes.has(rootId));
    const understandingRoots = [];
    const documentRoots = [];
    const otherRoots = [];
    for (const rootId of rootIds) {
      const rootNode = analyzed.nodes.get(rootId);
      if (leftOut(rootNode)) continue;
      const tree = buildTree(rootId, input.depth);
      if (!tree) continue;
      if (rootNode.node_type === 'understanding_process_root' || isThoughtNode(rootNode)) understandingRoots.push(tree);
      else if (isDocumentNode(rootNode)) documentRoots.push(tree);
      else otherRoots.push(tree);
    }
    return {
      schema: 'meaning-model-understanding-skeleton/v1',
      graphHash: input.graphHash,
      boundModelHash: graphModelHash,
      depth: input.depth,
      understandingRoots,
      documentRoots,
      ...(otherRoots.length ? { otherRoots } : {}),
      ...(input.accessScopes.length === 0 && !understandingRoots.length ? { scopeHint: 'No accessScopes were passed (public read only). Notes recorded with accessScopes (default ["author"]) require matching accessScopes to be visible.' } : {}),
    };
  }

  if (mode === 'neighborhood') {
    const startId = input.focus.nodeId;
    if (!analyzed.nodes.has(startId)) {
      return { schema: 'meaning-model-understanding-neighborhood/v1', graphHash: input.graphHash, focusNodeId: startId, found: false, reason: 'unknown, or hidden by these access scopes' };
    }
    // Each node reached, with the one it was reached from.
    const walk = (enters, most) => {
      const visited = new Map([[startId, null]]);
      let frontier = [startId];
      for (let step = 0; step < input.depth && frontier.length && visited.size < most; step++) {
        const next = [];
        for (const current of frontier) {
          const neighbors = [];
          if (input.direction !== 'descendants') {
            const parent = analyzed.parentOf.get(current);
            if (parent) neighbors.push(parent);
            for (const edge of analyzed.inEdges.get(current) ?? []) if (edge.source?.kind === 'node') neighbors.push(edge.source.node_id);
          }
          if (input.direction !== 'ancestors') {
            for (const child of analyzed.childrenOf.get(current) ?? []) neighbors.push(child);
            for (const edge of analyzed.outEdges.get(current) ?? []) if (edge.target?.kind === 'node') neighbors.push(edge.target.node_id);
          }
          for (const neighbor of neighbors) {
            if (visited.has(neighbor) || !analyzed.nodes.has(neighbor)) continue;
            const neighborNode = analyzed.nodes.get(neighbor);
            if (!input.includeSuperseded && isThoughtNode(neighborNode) && analyzed.supersededBy.has(neighbor)) continue;
            if (!enters(neighborNode)) continue;
            visited.set(neighbor, current);
            next.push(neighbor);
            if (visited.size >= most) break;
          }
          if (visited.size >= most) break;
        }
        frontier = next;
      }
      return visited;
    };
    const visited = new Set(walk((node) => !filtered || !isThoughtNode(node) || wanted(node), input.limit).keys());
    // A match that stands behind a thought of another kind or holder comes with the way to it.
    if (filtered) {
      const all = walk(() => true, Infinity);
      for (const nodeId of all.keys()) if (!visited.has(nodeId) && wanted(analyzed.nodes.get(nodeId))) {
        const way = []; for (let at = nodeId; at !== null && !visited.has(at); at = all.get(at)) way.push(at);
        if (visited.size + way.length <= input.limit) for (const at of way.reverse()) visited.add(at);
      }
    }
    const nodesList = [...visited].map((nodeId) => compactNode(analyzed.nodes.get(nodeId)));
    const edgesList = analyzed.edges
      .filter((edge) => (edge.source?.kind === 'node' && visited.has(edge.source.node_id))
        && (edge.target?.kind !== 'node' || visited.has(edge.target.node_id)))
      .map((edge) => ({
        id: edge.id,
        family: edge.family,
        relation: edge.relation,
        source: analyzed.describeEndpoint(edge.source),
        target: analyzed.describeEndpoint(edge.target),
        ...(edge.explanation ? { why: edge.explanation } : {}),
        ...(edge.target?.kind === 'anchor' && edge.target.anchor_kind === 'value_series' ? { valuePoint: analyzed.resolveValuePoint(edge.target, edge) } : {}),
      }));
    return {
      schema: 'meaning-model-understanding-neighborhood/v1',
      graphHash: input.graphHash,
      boundModelHash: graphModelHash,
      focusNodeId: startId,
      found: true,
      direction: input.direction,
      depth: input.depth,
      nodes: nodesList,
      edges: edgesList,
    };
  }

  // mode === 'reenter': active cognitive surface + linked document units.
  const allThoughts = [...analyzed.nodes.values()].filter(isThoughtNode);
  const totalThoughts = allThoughts.length;
  const supersededThoughts = allThoughts.filter((node) => analyzed.supersededBy.has(node.id)).length;
  const invalidatedThoughts = allThoughts.filter((node) => !analyzed.supersededBy.has(node.id) && analyzed.statusOf(node) === 'invalidated').length;
  const activeThoughts = totalThoughts - supersededThoughts - invalidatedThoughts;
  const documentUnits = [...analyzed.nodes.values()].filter(isDocumentNode).length;

  let focusNodeSet = null;
  if (input.focus?.nodeId) {
    focusNodeSet = new Set([input.focus.nodeId]);
    const queue = [input.focus.nodeId];
    for (let i = 0; i < queue.length; i++) {
      const cur = queue[i];
      for (const child of analyzed.childrenOf.get(cur) ?? []) if (!focusNodeSet.has(child)) { focusNodeSet.add(child); queue.push(child); }
    }
    let anc = analyzed.parentOf.get(input.focus.nodeId);
    while (anc) { focusNodeSet.add(anc); anc = analyzed.parentOf.get(anc); }
    for (const edge of [...(analyzed.outEdges.get(input.focus.nodeId) ?? []), ...(analyzed.inEdges.get(input.focus.nodeId) ?? [])]) {
      if (edge.source?.kind === 'node') focusNodeSet.add(edge.source.node_id);
      if (edge.target?.kind === 'node') focusNodeSet.add(edge.target.node_id);
    }
  }
  const matched = allThoughts.filter((node) => {
    const status = analyzed.statusOf(node);
    if (!input.includeSuperseded && (status === 'superseded' || status === 'invalidated')) return false;
    return (!focusNodeSet || focusNodeSet.has(node.id)) && passesFilters(node);
  });

  // Written last comes first, capped at limit. The step is the graph revision a note was written at, from its stamp: its
  // value_time may be a time in the world the work covers. A record without a stamp has its step in value_time, unless
  // that lies beyond the graph's own revision. At one step, notes dated in that world come after the others.
  const writtenAt = (node) => {
    const stamp = (node.provenance ?? []).find((line) => line.startsWith('written-at-graph-revision:'));
    const step = stamp ? Number(stamp.split(':').at(-1)) : node.value_time;
    return step <= view.graph.revision.number ? step : -1;
  };
  const inStory = (node) => Number((node.provenance ?? []).includes('clock:story_time'));
  matched.sort((a, b) => writtenAt(b) - writtenAt(a) || inStory(a) - inStory(b) || (b.value_time ?? -Infinity) - (a.value_time ?? -Infinity) || a.id.localeCompare(b.id));
  const selected = matched.slice(0, input.limit).map(compactNode);

  const openQuestions = [];
  const openTensions = [];
  const activeHypotheses = [];
  const openPredictions = [];
  const activeDecisions = [];
  const otherActive = [];
  const superseded = [];
  const invalidated = [];
  const linkedDocIds = new Set();
  const lists = { openQuestions, openTensions, activeHypotheses, openPredictions, activeDecisions, otherActive, superseded, invalidated };
  const listOf = ({ status, kind }) => {
    if (status === 'superseded' || status === 'invalidated') return status;
    if (kind === 'question' && status === 'open') return 'openQuestions';
    if (kind === 'tension' && status === 'open') return 'openTensions';
    if (kind === 'hypothesis') return 'activeHypotheses';
    if (kind === 'prediction' && status === 'open') return 'openPredictions';
    return kind === 'decision' ? 'activeDecisions' : 'otherActive';
  };

  for (const item of selected) {
    for (const link of [...item.linksOut, ...item.linksIn]) {
      const otherId = link.target ?? link.source;
      if (otherId && isDocumentNode(analyzed.nodes.get(otherId))) linkedDocIds.add(otherId);
    }
    lists[listOf(item)].push(item);
  }
  const leftOut = {};
  for (const node of matched.slice(input.limit)) {
    const list = listOf({ status: analyzed.statusOf(node), kind: notePayload(node).kind ?? String(node.node_type ?? '').replace(/^understanding\./u, '') });
    leftOut[list] = (leftOut[list] ?? 0) + 1;
  }
  const linkedDocuments = [...linkedDocIds].slice(0, input.limit).map((docId) => {
    const doc = analyzed.nodes.get(docId);
    return {
      id: doc.id,
      nodeType: doc.node_type,
      ...(doc.title ? { title: doc.title } : {}),
      parentNodeId: analyzed.parentOf.get(doc.id) ?? null,
      childNodeIds: analyzed.childrenOf.get(doc.id) ?? [],
      text: clip(oneLine(doc.text ?? ''), Math.min(textLimit, 180)),
    };
  });

  return {
    schema: 'meaning-model-understanding-reenter/v1',
    graphHash: input.graphHash,
    boundModelHash: graphModelHash,
    counts: { totalThoughts, activeThoughts, supersededThoughts, invalidatedThoughts, documentUnits, matched: matched.length, returned: selected.length },
    ...(matched.length > selected.length ? { notShown: { counts: leftOut, note: `The ${selected.length} written last are given. Read the earlier ones with kinds, such as ["question"], or a higher limit (up to 100).` } } : {}),
    openQuestions,
    openTensions,
    activeHypotheses,
    openPredictions,
    activeDecisions,
    otherActive,
    ...(input.includeSuperseded ? { superseded, invalidated } : {}),
    linkedDocuments,
    ...(input.accessScopes.length === 0 && totalThoughts === 0 ? { scopeHint: 'No accessScopes were passed (public read only). Notes recorded with accessScopes (default ["author"]) require matching accessScopes to be visible.' } : {}),
  };
}

export async function outlineModel(service, raw) {
  const input = outlineSchema.parse(raw);
  const view = input.graphHash ? await readGraph(service, input.graphHash, input.accessScopes) : null;
  if (view && input.modelHash && boundModelHash(view) !== input.modelHash) {
    throw new Error(`Graph ${input.graphHash.slice(0, 12)} is bound to model ${String(boundModelHash(view)).slice(0, 12)}, not ${input.modelHash.slice(0, 12)}; pass graphHash alone to outline its bound model with its notes, or modelHash alone.`);
  }
  const modelHash = input.modelHash ?? boundModelHash(view);
  if (!modelHash) throw new Error('The graph is not bound to a model; outline a model by modelHash instead.');
  const { model } = await service.inspectModel({ modelHash, includeDefinition: true });
  const layer = model.meaning_model ?? {};
  const want = new Set(input.sections);
  const lines = [];
  // The skeleton is the same tree with ids, times, names and counts only: the whole shape in little room.
  const skeleton = input.detail === 'skeleton';
  const notes = view && input.understanding !== 'none' ? anchoredNotes(view) : new Map();
  const responses = responsesTo(view);
  // A note linked to several records is shown once; the later records name it.
  const shown = new Set();
  const noteModelBases = [];
  const noteLines = (list, indent) => {
    const again = [];
    for (const node of list) {
      if (shown.has(node.id)) { again.push(node.id); continue; }
      shown.add(node.id);
      const basis = noteModelBasis(node, modelHash);
      noteModelBases.push({ nodeId: node.id, ...basis });
      lines.push(`${indent}✎ ${noteLine(node, input.understanding, input.textLimit, responses, basis)}`);
    }
    if (again.length) lines.push(`${indent}✎ also ${again.join(', ')} (shown above)`);
  };
  const attach = (anchorKind, recordId, indent) => {
    const list = notes.get(`${anchorKind}:${recordId}`) ?? [];
    if (!list.length) return;
    if (skeleton) return;
    if (input.understanding === 'count') { lines.push(`${indent}  (${list.length} note${list.length === 1 ? '' : 's'})`); return; }
    noteLines(list, `${indent}  `);
  };
  lines.push(`# Model ${model.id}, revision ${model.revision?.number ?? '?'} (${modelHash.slice(0, 12)})`);
  if (model.revision?.reason) lines.push(`Revision reason: ${clip(oneLine(model.revision.reason), input.textLimit * 2)}`);
  if (view) lines.push(`Graph ${view.graph.id}, revision ${view.graph.revision.number} (${view.graph_hash.slice(0, 12)}): ${view.nodes.length} nodes, ${view.edges.length} edges.`);
  const coverage = descriptionCoverage(model);
  if (want.has('coverage')) {
    lines.push('', '## Descriptions', `${coverage.described} of ${coverage.events} Events are described; ${coverage.eventsWithCuts} ${coverage.eventsWithCuts === 1 ? 'carries' : 'carry'} Cuts.`);
    if (coverage.undescribedNumbers.length) lines.push(`Undescribed Events that carry numbers: ${coverage.undescribedNumbers.map((entry) => entry.eventId).join(', ')}.`);
  }
  if (want.has('things') && (layer.referents ?? []).length) {
    lines.push('', '## Things');
    for (const referent of layer.referents) { lines.push(`- ${referent.id}: ${clip(oneLine(referent.boundary), skeleton ? 80 : input.textLimit)}`); attach('referent', referent.id, ''); }
  }
  if (want.has('events') && (layer.events ?? []).length) {
    lines.push('', '## Events');
    const events = new Map(layer.events.map((event) => [event.id, event]));
    const children = new Map(); const parents = new Map();
    for (const relation of layer.event_relations ?? []) if (relation.kind === 'contains') {
      if (!children.has(relation.source_event_id)) children.set(relation.source_event_id, []);
      children.get(relation.source_event_id).push(relation.target_event_id);
      parents.set(relation.target_event_id, relation.source_event_id);
    }
    const cutsByEvent = new Map();
    for (const cut of layer.normalized_cuts ?? []) { if (!cutsByEvent.has(cut.parent_event_id)) cutsByEvent.set(cut.parent_event_id, []); cutsByEvent.get(cut.parent_event_id).push(cut); }
    const seen = new Set();
    const walk = (eventId, depth) => {
      const event = events.get(eventId); if (!event) return;
      const indent = '  '.repeat(depth);
      if (seen.has(eventId)) { lines.push(`${indent}- ${eventId} (shown above)`); return; }
      seen.add(eventId);
      const interval = event.interval ? ` [${event.interval.start}, ${event.interval.end}]` : '';
      if (skeleton) {
        const cuts = (cutsByEvent.get(eventId) ?? []).length;
        const noted = (notes.get(`event:${eventId}`) ?? []).length;
        lines.push(`${indent}- ${eventId}${interval}: ${clip(oneLine(event.boundary), 80)}${cuts ? ` · ${cuts} Cut${cuts === 1 ? '' : 's'}` : ''}${noted ? ` · ${noted} note${noted === 1 ? '' : 's'}` : ''}`);
        for (const child of children.get(eventId) ?? []) walk(child, depth + 1);
        return;
      }
      lines.push(`${indent}- ${eventId}${interval}: ${clip(oneLine(event.boundary), input.textLimit)}`);
      if (nonblank(event.description)) lines.push(`${indent}  ${clip(oneLine(event.description), input.textLimit * 3)}`);
      else if (cutsByEvent.has(eventId)) lines.push(`${indent}  (no description, although this Event carries numbers)`);
      for (const cut of cutsByEvent.get(eventId) ?? []) {
        // The unit says what the weights are (credence, share of a change, allocation), which the numbers alone do not.
        const unit = nonblank(cut.unit) ? ` [unit: ${clip(oneLine(cut.unit), 80)}]` : '';
        lines.push(`${indent}  · ${cut.id}${unit}${withdrawnMark(cut, input.textLimit)}: ${clip(oneLine(cut.question), input.textLimit)} ${cutAnswers(cut)}`);
        attach('normalized_cut', cut.id, `${indent}  `);
      }
      attach('event', eventId, indent);
      for (const child of children.get(eventId) ?? []) walk(child, depth + 1);
    };
    const roots = [...new Set([...(layer.context_roots ?? []).map((root) => root.event_id), ...layer.events.map((event) => event.id).filter((eventId) => !parents.has(eventId))])];
    if (input.focusEventId) {
      // A region is read with the bird's-eye view first: the path down from the top, what sits beside it and the top of
      // the whole tree, so no reader works inside one part without seeing where it sits. It comes with every region, so
      // it is kept compact: long lists give ids and times, and detail "skeleton" names every Event.
      const inside = (eventId) => {
        const found = new Set();
        const pending = [...(children.get(eventId) ?? [])];
        while (pending.length) {
          const next = pending.pop();
          if (next === eventId || found.has(next)) continue;
          found.add(next);
          pushAll(pending, children.get(next) ?? []);
        }
        return found.size;
      };
      const span = (eventId) => { const interval = events.get(eventId)?.interval; return interval ? ` [${interval.start}, ${interval.end}]` : ''; };
      const brief = (eventId) => { const count = inside(eventId); return `${eventId}${span(eventId)}${count ? ` (${count} inside)` : ''}`; };
      const named = (eventId) => `${brief(eventId)}: ${clip(oneLine(events.get(eventId)?.boundary ?? ''), 80)}`;
      const listed = (ids, indent) => {
        if (ids.length <= 24) return ids.map((eventId) => `${indent}- ${named(eventId)}`);
        const packed = [];
        for (let i = 0; i < ids.length; i += 6) packed.push(`${indent}${ids.slice(i, i + 6).map(brief).join(' · ')}`);
        return packed;
      };
      const focus = input.focusEventId;
      lines.push('### Where this sits');
      if (!events.has(focus)) lines.push(`(no Event ${focus} in this model; the top of the tree is below)`);
      else {
        const path = [];
        for (let at = focus; at && !path.includes(at); at = parents.get(at)) path.unshift(at);
        path.forEach((eventId, depth) => lines.push(`${'  '.repeat(depth)}- ${eventId === focus ? `${eventId}${span(eventId)} (read below)` : named(eventId)}`));
        const parent = parents.get(focus);
        const beside = parent && !roots.includes(parent) ? (children.get(parent) ?? []).filter((eventId) => eventId !== focus) : [];
        if (beside.length) lines.push(`Beside it under ${parent}:`, ...listed(beside.slice(0, 48), '  '), ...(beside.length > 48 ? [`  … and ${beside.length - 48} more`] : []));
      }
      lines.push('Top of the tree:');
      let room = 150;
      for (const [index, root] of roots.entries()) {
        if (room <= 0) { lines.push(`… and ${roots.length - index} more top-level Events; detail "skeleton" shows every Event`); break; }
        room -= 1;
        if (root === focus) { lines.push(`- ${root}${span(root)} (read below)`); continue; }
        lines.push(`- ${named(root)}`);
        const all = children.get(root) ?? [];
        const kids = all.slice(0, room);
        room -= kids.length;
        lines.push(...listed(kids, '  '), ...(kids.length < all.length ? [`  … and ${all.length - kids.length} more; detail "skeleton" shows every Event`] : []));
      }
      lines.push('', `### ${focus}`);
    }
    const starts = input.focusEventId ? [input.focusEventId] : roots;
    for (const eventId of starts) walk(eventId, 0);
  }
  if (want.has('processes') && (model.processes ?? []).length) {
    // The processes as their tree: each under the one it was carved from, with how far its values reach, so the whole
    // can be read at once and a reader can ask where more could be added.
    lines.push('', '## Processes');
    const tree = processTree(model);
    const kept = keptWhole(model);
    const reach = valueReach(model);
    const byId = new Map(model.processes.map((process) => [process.id, process]));
    lines.push(treeHeadline(tree, keptWholeLeaves(tree, kept)));
    if (tree.positions) lines.push(`${tree.positions} position${tree.positions === 1 ? '' : 's'} with coordinates (where a person or a Thing stands in the frame of its place) ${tree.positions === 1 ? 'is' : 'are'} not listed here: a position is a placement, not a process followed over time. The viewer's space view shows them.`);
    const reached = (processId) => { const item = reach.get(processId); return item?.values ? ` · ${item.values} value${item.values === 1 ? '' : 's'}${Number.isFinite(item.from) ? `, ${item.from} to ${item.to}` : ''}` : ' · no values'; };
    const line = (processId, depth) => {
      const process = byId.get(processId);
      const indent = '  '.repeat(depth);
      const parts = (tree.parts.get(processId) ?? []).length;
      const shape = parts ? ` · ${parts} part${parts === 1 ? '' : 's'}` : kept.has(processId) ? ' · kept whole' : '';
      if (skeleton) { lines.push(`${indent}- ${process.id} (${process.unit ?? 'no unit'})${process.scale?.label ? `: ${clip(oneLine(process.scale.label), 80)}` : ''}${shape}`); return; }
      const value = process.initial_value?.value;
      lines.push(`${indent}- ${process.id} (${process.unit ?? 'no unit'}, ${process.update_mode ?? 'unspecified'}): ${clip(oneLine(process.scale?.semantic_role ?? ''), input.textLimit)}${value === undefined ? '' : `; initial ${Array.isArray(value) ? JSON.stringify(value) : value}`}${reached(processId)}${shape}`);
      attach('process', process.id, indent);
    };
    // Each process with its parts in the order they were filed: a part expanded here is listed with its own parts, and a
    // part expanded elsewhere (one with an earlier parent) is named where it falls, so every process shows all its parts
    // in order. The walk keeps its own stack and adds one line at a time, so any depth and any number of parts is read.
    const stack = [...tree.roots].reverse().map((id) => ({ id, depth: 0 }));
    const listed = new Set();
    while (stack.length) {
      const entry = stack.pop();
      if (entry.shared) {
        lines.push(`${'  '.repeat(entry.depth)}- ${entry.id}: shared part, shown ${tree.depth.get(entry.id) === 0 ? 'at the top level' : `under ${tree.parentOf.get(entry.id)}`}`);
        continue;
      }
      if (listed.has(entry.id)) continue;
      listed.add(entry.id);
      line(entry.id, entry.depth);
      const parts = tree.parts.get(entry.id) ?? [];
      for (let index = parts.length - 1; index >= 0; index -= 1) {
        const child = parts[index];
        const here = tree.parentOf.get(child) === entry.id && tree.depth.get(child) === entry.depth + 1 && !listed.has(child);
        stack.push(here ? { id: child, depth: entry.depth + 1 } : { id: child, depth: entry.depth + 1, shared: true });
      }
    }
  }
  if (want.has('concepts') && ((layer.concepts ?? []).length || (layer.abstract_cuts ?? []).length)) {
    lines.push('', '## Concepts');
    for (const concept of layer.concepts ?? []) { lines.push(`- ${concept.id}${concept.label ? ` (${concept.label})` : ''}${withdrawnMark(concept, input.textLimit)}${skeleton ? '' : `: ${clip(oneLine(concept.boundary ?? ''), input.textLimit)}`}`); attach('concept', concept.id, ''); }
    for (const cut of layer.abstract_cuts ?? []) lines.push(`- opening ${cut.id}${withdrawnMark(cut, input.textLimit)}: ${cut.parent_concept_id} → ${(cut.child_concept_ids ?? []).join(', ')} (${clip(oneLine(cut.lens ?? ''), input.textLimit)})`);
  }
  if (view && want.has('understanding')) {
    const roots = view.nodes.filter((node) => node.node_type === 'understanding_process_root');
    lines.push('', '## Understanding');
    const contains = new Map();
    for (const edge of view.edges) if (edge.relation === 'contains' && edge.source?.kind === 'node') {
      if (!contains.has(edge.source.node_id)) contains.set(edge.source.node_id, []);
      contains.get(edge.source.node_id).push(edge.target.node_id);
    }
    const nodes = new Map(view.nodes.map((node) => [node.id, node]));
    for (const root of roots) {
      const members = []; const pending = [...(contains.get(root.id) ?? [])];
      while (pending.length) { const next = pending.shift(); const node = nodes.get(next); if (!node || members.includes(node)) continue; members.push(node); pending.push(...(contains.get(next) ?? [])); }
      const reflections = members.filter((node) => node.role === 'externalized_reflection' && node.boundary !== true && node.content_included !== false);
      lines.push(`- ${root.id} (${root.holder ?? root.subject ?? 'unattributed'}): ${reflections.length} reflection${reflections.length === 1 ? '' : 's'}, ${members.length} record${members.length === 1 ? '' : 's'}`);
      if (!skeleton && input.understanding !== 'none' && input.understanding !== 'count') {
        const recent = [...reflections].sort((a, b) => (b.value_time ?? 0) - (a.value_time ?? 0)).slice(0, input.understanding === 'full' ? reflections.length : 5);
        noteLines(recent, '  ');
      }
    }
  }
  if (view && want.has('documents')) {
    const documents = view.nodes.filter((node) => node.role === 'document_root');
    if (documents.length) lines.push('', '## Documents');
    // Each document's own passages: what stands under it and renders, without the headings of its parts.
    const nodes = new Map(view.nodes.map((node) => [node.id, node])); const within = new Map();
    for (const edge of view.edges) if (edge.relation === 'contains' && edge.source?.kind === 'node' && edge.target?.kind === 'node') {
      if (!within.has(edge.source.node_id)) within.set(edge.source.node_id, []);
      within.get(edge.source.node_id).push(edge.target.node_id);
    }
    const isPassage = (node) => node?.role === 'story_passage' && node.render !== 'exclude' && !/^document\.part(?:\.|$)/u.test(node.node_type ?? '');
    const size = (passages) => `${passages.length} rendered passage${passages.length === 1 ? '' : 's'}, ${passages.reduce((sum, node) => sum + (node.text ?? '').split(/\s+/u).filter(Boolean).length, 0)} words`;
    const placed = new Set();
    for (const document of documents) {
      const under = new Set([document.id]);
      for (const nodeId of under) for (const childId of within.get(nodeId) ?? []) under.add(childId);
      const passages = [...under].map((nodeId) => nodes.get(nodeId)).filter(isPassage);
      for (const passage of passages) placed.add(passage);
      lines.push(`- ${document.id}: ${clip(oneLine(notePayload(document).text), input.textLimit)} (${size(passages)})`);
    }
    const loose = documents.length ? view.nodes.filter((node) => isPassage(node) && !placed.has(node)) : [];
    if (loose.length) lines.push(`- under no document: ${size(loose)}`);
  }
  const whole = lines.join('\n');
  // A cut outline is read on in parts: each part ends where maxChars ends it, and nextCursor starts the next one.
  const { cursor: _cursor, maxChars: _maxChars, ...asked } = input;
  const page = pagedText(whole, { kind: 'outline', key: readKey({ ...asked, modelHash, graphHash: view?.graph_hash ?? null }), cursor: input.cursor ?? null, size: input.maxChars });
  let text = page.text;
  const truncated = page.nextCursor !== null;
  let truncatedIn = null; let notShown = [];
  if (truncated) {
    // Name what the cut left out, as the sections to ask for, so a reader knows what it has not seen.
    const headings = [...whole.matchAll(/^## (\S+)/gmu)].map((match) => ({ section: OUTLINE_SECTION_OF_HEADING[match[1]], at: match.index }))
      .filter((heading) => heading.section);
    truncatedIn = headings.filter((heading) => heading.at < page.end).at(-1)?.section ?? null;
    notShown = headings.filter((heading) => heading.at >= page.end).map((heading) => heading.section);
    text = `${text}\n… (outline ${page.start ? `part from character ${page.start} ` : ''}truncated at ${input.maxChars} characters${truncatedIn ? `, part way through ${truncatedIn}` : ''}`
      + `${notShown.length ? `; not shown: ${notShown.join(', ')}. Read those with sections ${JSON.stringify(notShown)}` : ''}`
      + `; narrow it with sections or focusEventId, read the whole shape with detail "skeleton", or read on with cursor set to nextCursor)`;
  }
  const part = page.start || truncated ? { part: { start: page.start, end: page.end, totalChars: page.totalChars, sha256: page.sha256 }, nextCursor: page.nextCursor } : {};
  return { schema: 'meaning-model-outline/v1', modelHash, graphHash: view?.graph_hash ?? null, coverage, understanding: input.understanding,
    ...(skeleton ? { detail: 'skeleton' } : {}), noteModelBases: noteModelBases.slice(0, NOTE_BASES_LISTED),
    ...(noteModelBases.length > NOTE_BASES_LISTED ? { noteModelBasesNotListed: noteModelBases.length - NOTE_BASES_LISTED,
      noteModelBasesNote: 'Each note\'s line in text says which model it was written against where that differs; life_understanding_read with nodeIds returns a note with its basis.' } : {}),
    truncated, ...(truncated ? { truncatedIn, notShown } : {}), ...part, text };
}

// ---------------------------------------------------------------------------------------------
// Replay: how the model and graph reached their present state, step by step.

export const replaySchema = z.object({
  graphHash: hash.optional(), modelHash: hash.optional(),
  accessScopes: z.array(id).max(64).default([]),
  level: z.enum(['outline', 'reasoning', 'full']).default('outline'),
  offset: z.number().int().min(0).default(0),
  limit: z.number().int().min(1).max(80).default(25),
  focus: z.array(targetSchema).max(16).default([]),
  format: z.enum(['text', 'json']).default('text'),
  maxChars: z.number().int().min(2_000).max(400_000).default(60_000),
}).strict().refine((input) => Boolean(input.graphHash) !== Boolean(input.modelHash), 'Supply exactly one: graphHash replays the graph with the model revisions it was bound to; modelHash replays a model lineage alone.');

const graphCaches = new WeakMap();
async function cachedGraph(service, graphHash, accessScopes) {
  if (!graphCaches.has(service)) graphCaches.set(service, new Map());
  const cache = graphCaches.get(service);
  const key = `${graphHash}|${[...accessScopes].sort().join(',')}`;
  if (cache.has(key)) { const value = cache.get(key); cache.delete(key); cache.set(key, value); return value; }
  const view = await service.queryNarrativeGraph({ graphHash, expectedGraphHash: graphHash, mode: 'full', includeContent: true, accessScopes: [...new Set(accessScopes)].sort() });
  cache.set(key, view);
  while (cache.size > 24) cache.delete(cache.keys().next().value);
  return view;
}
const modelCaches = new WeakMap();
// Recently read definitions: at most 48, and at most 256 MiB of JSON in all, since one model may now be 128 MiB (held
// in memory, a definition takes a few times its JSON). Measuring a definition costs a fraction of reading it.
const MODEL_CACHE_BYTES = 256 * 1024 * 1024;
async function cachedModel(service, modelHash) {
  if (!modelHash) return null;
  if (!modelCaches.has(service)) modelCaches.set(service, new Map());
  const cache = modelCaches.get(service);
  if (!cache.has(modelHash)) {
    const model = (await service.inspectModel({ modelHash, includeDefinition: true })).model;
    const bytes = JSON.stringify(model).length;
    cache.set(modelHash, { model, bytes });
    let total = 0;
    for (const entry of cache.values()) total += entry.bytes;
    while (cache.size > 1 && (cache.size > 48 || total > MODEL_CACHE_BYTES)) {
      const [oldest, entry] = cache.entries().next().value;
      if (oldest === modelHash) break;
      cache.delete(oldest);
      total -= entry.bytes;
    }
  }
  return cache.get(modelHash).model;
}

const modelCollections = [
  ['processes', (model) => model.processes], ['value series', (model) => model.value_series], ['initial claims', (model) => model.initial_claims],
  ['laws', (model) => model.laws], ['dependencies', (model) => model.dependencies], ['decomposition', (model) => model.decomposition],
  ['concepts', (model) => model.meaning_model?.concepts], ['abstract cuts', (model) => model.meaning_model?.abstract_cuts],
  ['abstract relations', (model) => model.meaning_model?.abstract_relations],
  ['referents', (model) => model.meaning_model?.referents], ['encapsulation cuts', (model) => model.meaning_model?.encapsulation_cuts],
  ['events', (model) => model.meaning_model?.events],
  ['event relations', (model) => model.meaning_model?.event_relations], ['bindings', (model) => model.meaning_model?.event_referent_bindings],
  ['physical cuts', (model) => model.meaning_model?.physical_cuts], ['realizations', (model) => model.meaning_model?.realizations],
  ['cuts', (model) => model.meaning_model?.normalized_cuts],
];
export function modelDiff(previous, next) {
  const changes = [];
  for (const [label, read] of modelCollections) {
    const before = new Map((previous ? read(previous) ?? [] : []).map((record) => [record.id, record]));
    const after = new Map((read(next) ?? []).map((record) => [record.id, record]));
    const added = [...after.keys()].filter((key) => !before.has(key));
    const removed = [...before.keys()].filter((key) => !after.has(key));
    const changed = [...after.keys()].filter((key) => before.has(key) && canonical(before.get(key)) !== canonical(after.get(key)))
      .map((key) => ({ id: key, fields: [...new Set([...Object.keys(before.get(key)), ...Object.keys(after.get(key))])]
        .filter((field) => canonical(before.get(key)[field]) !== canonical(after.get(key)[field])) }));
    if (added.length || removed.length || changed.length) changes.push({ collection: label, added, removed, changed });
  }
  return changes;
}
function graphDiff(previous, next) {
  const before = new Map((previous?.nodes ?? []).map((node) => [node.id, node]));
  const after = new Map(next.nodes.map((node) => [node.id, node]));
  const strip = ({ content_included, boundary, ...node }) => node;
  const added = next.nodes.filter((node) => !before.has(node.id));
  const removed = [...before.values()].filter((node) => !after.has(node.id));
  const changed = next.nodes.filter((node) => before.has(node.id) && canonical(strip(before.get(node.id))) !== canonical(strip(node)));
  const edgesBefore = new Set((previous?.edges ?? []).map((edge) => edge.id));
  const edgesAfter = new Set(next.edges.map((edge) => edge.id));
  return { added, removed, changed, before,
    edgesAdded: next.edges.filter((edge) => !edgesBefore.has(edge.id)), edgesRemoved: [...edgesBefore].filter((edgeId) => !edgesAfter.has(edgeId)).length,
    rootsAdded: next.roots.filter((rootId) => !(previous?.roots ?? []).includes(rootId)) };
}
// The series of dated values a model change touched, each as it was and as it is.
function touchedSeries(changes, previous, next) {
  const change = changes.find((item) => item.collection === 'value series');
  const find = (model, seriesId) => (model?.value_series ?? []).find((series) => series.id === seriesId);
  return change ? [...change.added, ...change.removed, ...change.changed.map((item) => item.id)].map((seriesId) => [find(previous, seriesId), find(next, seriesId)]) : [];
}
// A process is touched by what happens to its record and to its dated values; with a time, to its value at that time.
function touches(step, focus) {
  if (!focus.length) return true;
  const pointAt = (series, at) => (series?.points ?? []).find((point) => point.time === at);
  const seriesTouched = ({ record, at, holder }) => step.series.some((sides) => sides.some((series) => series && `process:${series.process_id}` === record
    && (holder === undefined || series.holder === holder)) && (at === undefined || canonical(pointAt(sides[0], at) ?? null) !== canonical(pointAt(sides[1], at) ?? null)));
  return focus.some((target) => target.nodeId ? step.nodeIds.has(target.nodeId) : step.recordKeys.has(target.record) || seriesTouched(target));
}

async function graphLineage(service, head) {
  const history = await service.listNarrativeRevisions({ graphId: head.graph.id });
  const byHash = new Map(history.revisions.map((revision) => [revision.graph_hash, revision]));
  const path = []; let cursor = head.graph_hash;
  while (cursor) {
    const revision = byHash.get(cursor);
    if (!revision) break;
    path.unshift(revision); cursor = revision.previous_graph_hash;
  }
  const onPath = new Set(path.map((revision) => revision.graph_hash));
  return { path, branchPoints: path.filter((revision) => revision.is_branch_point).map((revision) => ({ revision: revision.revision_number, graphHash: revision.graph_hash, children: revision.child_count })),
    otherHeads: history.heads.filter((headHash) => headHash !== head.graph_hash && !onPath.has(headHash)), revisionCount: history.revision_count };
}
// The chain of model revisions back from fromHash, each as its hash and its revision record (number, reason,
// provenance, previous hash). Definitions are not kept: a long history of a large model need not fit in memory, and a
// step that needs a whole definition reads it with cachedModel.
async function modelChain(service, fromHash, untilHash, limit = 64) {
  if (typeof service.modelLineage === 'function') {
    // Headers from the engine, in one call and without rebuilding a revision.
    const { revisions } = await service.modelLineage({ modelHash: fromHash, stopAt: untilHash, limit: limit + (untilHash ? 1 : 0) });
    return revisions.filter((header) => header.modelHash !== untilHash).slice(0, limit).reverse()
      .map((header) => ({ hash: header.modelHash, model: { revision: { number: header.number, previous_model_hash: header.previous, reason: header.reason, provenance: header.provenance } } }));
  }
  const chain = []; let cursor = fromHash;
  while (cursor && cursor !== untilHash && chain.length < limit) {
    const revision = modelCaches.get(service)?.get(cursor)?.model?.revision ?? (await service.inspectModel({ modelHash: cursor })).summary?.revision ?? null;
    chain.unshift({ hash: cursor, model: { revision } });
    cursor = revision?.previous_model_hash ?? null;
  }
  return chain;
}

function describeModelChanges(changes, level) {
  return changes.map((change) => {
    const parts = [];
    if (change.added.length) parts.push(`+${change.added.length}${level === 'outline' ? '' : ` (${clip(change.added.join(', '), 400)})`}`);
    if (change.removed.length) parts.push(`−${change.removed.length}${level === 'outline' ? '' : ` (${clip(change.removed.join(', '), 400)})`}`);
    if (change.changed.length) parts.push(`~${change.changed.length}${level === 'outline' ? '' : ` (${clip(change.changed.map((item) => `${item.id}: ${item.fields.join('/')}`).join('; '), 600)})`}`);
    return `${change.collection} ${parts.join(' ')}`;
  }).join('; ');
}

// Drift that already exists: sentences some earlier revision's prose had and the current prose lacks, and the
// present-tense records (Events, plans, writer's notes) that still quote them.
export const driftCheckSchema = z.object({ graphHash: hash, accessScopes: z.array(id).max(64).default([]) }).strict();
export async function checkProseDrift(service, raw) {
  const input = driftCheckSchema.parse(raw);
  const head = await readGraph(service, input.graphHash, input.accessScopes);
  const { path } = await graphLineage(service, head);
  const prose = (view) => view.nodes.filter((node) => node.role === 'story_passage' && node.render !== 'exclude').map((node) => node.text ?? '');
  const earlier = [];
  for (const revision of path.slice(0, -1)) pushAll(earlier, prose(await cachedGraph(service, revision.graph_hash, input.accessScopes)));
  const removed = removedFragments([...new Set(earlier)], prose(head));
  const model = await cachedModel(service, boundModelHash(head));
  const records = recordsQuoting(textRecords(head, model), removed, { limit: 80 });
  return { schema: 'meaning-model-prose-drift/v1', graphHash: input.graphHash, revisionsRead: path.length, removedFragmentCount: removed.length,
    recordsQuotingRemovedText: records, textMatchOnly: true,
    nextStep: records.length ? 'Each record still quotes text the prose no longer has. Update it (a model revision for Events) or supersede it with a note, so a later reader does not take the old wording as current.' : 'No present-tense record quotes removed prose. Paraphrases are not checked.' };
}

export async function replayConstruction(service, raw) {
  const input = replaySchema.parse(raw);
  const limits = { outline: 160, reasoning: 8_000, full: 40_000 }[input.level];
  const out = []; let used = 0; let truncated = false;
  const emit = (line) => { if (truncated) return false; if (used + line.length + 1 > input.maxChars) { truncated = true; return false; } out.push(line); used += line.length + 1; return true; };
  // A step that no longer fits starts the next page whole. Only the first of a page is cut, and the reply says so.
  let cut = false;
  const emitStep = (text, first) => {
    const fits = used + text.length + 1 <= input.maxChars;
    if (!fits && !first) { truncated = true; return false; }
    if (!fits && input.format === 'text') cut = true;
    return emit(fits ? text : clip(text, input.maxChars - used - 1));
  };
  if (input.modelHash) {
    // As far back as a store keeps revisions, so the replay reaches revision 0; if it ever cannot, it says so.
    const chain = await modelChain(service, input.modelHash, null, MAX_HISTORY_MODELS);
    const fromStart = !chain[0]?.model?.revision?.previous_model_hash;
    const page = chain.slice(input.offset, input.offset + input.limit);
    const steps = []; let lastCompleted = input.offset - 1;
    for (const [index, entry] of page.entries()) {
      const model = await cachedModel(service, entry.hash);
      const previous = input.offset + index > 0 ? await cachedModel(service, chain[input.offset + index - 1].hash) : null;
      const changes = modelDiff(previous, model);
      const recordKeys = new Set(changes.flatMap((change) => [...change.added, ...change.removed, ...change.changed.map((item) => item.id)]));
      const step = { modelRevision: model.revision?.number, modelHash: entry.hash, reason: model.revision?.reason ?? null, provenance: model.revision?.provenance ?? [], changes, recordKeys: new Set([...recordKeys].flatMap((key) => Object.keys(recordKinds).map((kind) => `${kind}:${key}`))), nodeIds: new Set(), series: touchedSeries(changes, previous, model) };
      if (!touches(step, input.focus)) { lastCompleted = input.offset + index; continue; }
      const line = `- model r${step.modelRevision} (${entry.hash.slice(0, 12)}): ${clip(oneLine(step.reason ?? ''), limits)}`;
      if (!emitStep(changes.length ? `${line}\n  changes: ${describeModelChanges(changes, input.level)}` : line, steps.length === 0)) break;
      steps.push(step); lastCompleted = input.offset + index;
    }
    const nextOffset = lastCompleted + 1 < chain.length ? lastCompleted + 1 : null;
    return { schema: 'meaning-model-construction-replay/v1', kind: 'model', level: input.level, headModelHash: input.modelHash, revisionCount: chain.length,
      window: { offset: input.offset, limit: input.limit, nextOffset }, truncated: truncated || cut || !fromStart,
      ...(fromStart ? {} : { startsAfterRevisionZero: true, earliestRevision: chain[0]?.model?.revision?.number ?? null }),
      ...(input.format === 'json' ? { steps: steps.map(({ recordKeys, nodeIds, series, ...step }) => step) } : { text: out.join('\n') }) };
  }
  const head = await readGraph(service, input.graphHash, input.accessScopes);
  const lineage = await graphLineage(service, head);
  const path = lineage.path;
  const page = path.slice(input.offset, input.offset + input.limit);
  emit(`# Construction of ${head.graph.id}: ${path.length} graph revisions${lineage.otherHeads.length ? `, ${lineage.otherHeads.length} other heads` : ''}${lineage.branchPoints.length ? `, ${lineage.branchPoints.length} branch points` : ''}`);
  // What later answered each review or note, read from the head, so a review shows its responses where it appears.
  const responses = new Map();
  for (const edge of head.edges) if (edge.source?.kind === 'node' && edge.target?.kind === 'node' && ['answers', 'contradicts', 'supersedes', 'refines'].includes(edge.relation)) {
    if (!responses.has(edge.target.node_id)) responses.set(edge.target.node_id, []);
    responses.get(edge.target.node_id).push({ relation: edge.relation, nodeId: edge.source.node_id });
  }
  const responseSummary = (nodeId) => {
    const list = responses.get(nodeId) ?? [];
    if (!list.length) return null;
    const counts = {}; for (const item of list) counts[item.relation] = (counts[item.relation] ?? 0) + 1;
    return Object.entries(counts).map(([relation, count]) => `${count} ${relation}`).join(', ');
  };
  const steps = []; let lastCompleted = input.offset - 1;
  for (const [index, revision] of page.entries()) {
    const position = input.offset + index;
    const view = await cachedGraph(service, revision.graph_hash, input.accessScopes);
    const previousView = position > 0 ? await cachedGraph(service, path[position - 1].graph_hash, input.accessScopes) : null;
    const diff = graphDiff(previousView, view);
    const modelHash = boundModelHash(view); const previousModelHash = previousView ? boundModelHash(previousView) : null;
    const model = await cachedModel(service, modelHash);
    let modelStep = null; let series = [];
    if (modelHash !== previousModelHash) {
      const chain = await modelChain(service, modelHash, previousModelHash, MAX_HISTORY_MODELS);
      // Every reason while they fill no more than half the page, and at least the newest 64; the rest are counted.
      let from = chain.length;
      for (let size = 0; from > 0 && (chain.length - from < 64 || size < input.maxChars / 2); from -= 1) size += clip(oneLine(chain[from - 1].model.revision?.reason ?? ''), input.level === 'outline' ? 120 : 800).length + 8;
      const previousModel = previousModelHash ? await cachedModel(service, previousModelHash) : null;
      modelStep = { hash: modelHash, revision: model?.revision?.number ?? null, reasons: chain.slice(from).map((entry) => ({ revision: entry.model.revision?.number, reason: entry.model.revision?.reason ?? null })),
        ...(from ? { earlierRevisions: { count: from, first: chain[0].model.revision?.number ?? null, last: chain[from - 1].model.revision?.number ?? null } } : {}),
        changes: previousModel ? modelDiff(previousModel, model) : [] };
      series = touchedSeries(modelStep.changes, previousModel, model);
    }
    const edgesFrom = new Map();
    for (const edge of view.edges) if (edge.source?.kind === 'node') { if (!edgesFrom.has(edge.source.node_id)) edgesFrom.set(edge.source.node_id, []); edgesFrom.get(edge.source.node_id).push(edge); }
    const isReflection = (node) => node.role === 'externalized_reflection' || node.node_type === 'review';
    const notes = [...diff.added, ...diff.changed].filter(isReflection).map((node) => ({
      id: node.id, change: diff.before.has(node.id) ? 'changed' : 'added', holder: node.holder ?? null, type: node.node_type, ...notePayload(node),
      about: (edgesFrom.get(node.id) ?? []).filter((edge) => edge.relation !== 'contains').map((edge) => edge.target.kind === 'anchor'
        ? `${edge.relation} ${recordSummary(model, edge.target.anchor_kind, edge.target.anchor_id, input.level === 'outline' ? 60 : 200)}`
        : `${edge.relation} ${edge.target.node_id}`),
    }));
    const prose = [...diff.added, ...diff.changed, ...diff.removed].filter((node) => node.role === 'story_passage').map((node) => ({
      id: node.id, change: diff.removed.includes(node) ? 'removed' : diff.before.has(node.id) ? 'changed' : 'added', words: (node.text ?? '').split(/\s+/u).filter(Boolean).length, text: node.text ?? '' }));
    const other = [...diff.added, ...diff.changed].filter((node) => !isReflection(node) && node.role !== 'story_passage');
    const recordKeys = new Set();
    for (const node of [...diff.added, ...diff.changed]) for (const edge of edgesFrom.get(node.id) ?? []) if (edge.target.kind === 'anchor') {
      const kind = Object.entries(recordKinds).find(([, value]) => value === edge.target.anchor_kind)?.[0] ?? edge.target.anchor_kind;
      recordKeys.add(`${kind}:${edge.target.anchor_id}`);
      if (kind === 'value_series') {
        const held = findRecord(model, kind, edge.target.anchor_id); const point = parseValueSeriesPointPath(edge.target.path ?? '');
        if (held) series.push([null, { ...held, points: point && held.points?.[point.index] ? [held.points[point.index]] : [] }]);
      }
    }
    for (const change of modelStep?.changes ?? []) for (const key of [...change.added, ...change.removed, ...change.changed.map((item) => item.id)]) for (const kind of Object.keys(recordKinds)) recordKeys.add(`${kind}:${key}`);
    const step = { revision: revision.revision_number, graphHash: revision.graph_hash, reason: view.graph.revision.reason ?? null, provenance: view.graph.revision.provenance ?? [],
      model: modelStep, counts: { nodesAdded: diff.added.length, nodesChanged: diff.changed.length, nodesRemoved: diff.removed.length, edgesAdded: diff.edgesAdded.length, edgesRemoved: diff.edgesRemoved },
      notes, prose, records: other.map((node) => ({ id: node.id, type: node.node_type, change: diff.before.has(node.id) ? 'changed' : 'added', holder: node.holder ?? null })),
      nodeIds: new Set([...[...diff.added, ...diff.changed, ...diff.removed].map((node) => node.id),
        ...diff.edgesAdded.filter((edge) => edge.target?.kind === 'node' && edge.relation !== 'contains').map((edge) => edge.target.node_id)]), recordKeys, series };
    if (!touches(step, input.focus)) { lastCompleted = position; continue; }
    const lines = [`\n## r${step.revision} · ${clip(oneLine(step.reason ?? '(no reason recorded)'), input.level === 'outline' ? 140 : 1_000)}`];
    if (modelStep) {
      lines.push(`model → r${modelStep.revision} (${modelHash.slice(0, 12)})${modelStep.reasons.length ? `: ${modelStep.reasons.map((entry) => `r${entry.revision} ${clip(oneLine(entry.reason ?? ''), input.level === 'outline' ? 120 : 800)}`).join(' | ')}` : ''}`);
      if (modelStep.earlierRevisions) lines.push(`  ${modelStep.earlierRevisions.count} earlier: r${modelStep.earlierRevisions.first} to r${modelStep.earlierRevisions.last}, with their reasons in a replay of modelHash ${modelHash}`);
      if (modelStep.changes.length) lines.push(`  model changes: ${describeModelChanges(modelStep.changes, input.level)}`);
    }
    const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;
    const countLine = [step.counts.nodesAdded && `+${plural(step.counts.nodesAdded, 'node')}`, step.counts.nodesChanged && `~${step.counts.nodesChanged} changed`, step.counts.nodesRemoved && `−${step.counts.nodesRemoved} removed`, step.counts.edgesAdded && `+${plural(step.counts.edgesAdded, 'edge')}`, step.counts.edgesRemoved && `−${plural(step.counts.edgesRemoved, 'edge')}`].filter(Boolean).join(', ');
    if (countLine) lines.push(countLine);
    for (const note of notes) {
      const answers = input.level === 'outline' ? note.about.filter((item) => /^(answers|supersedes) /u.test(item)) : [];
      const gist = noteGist(note);
      const isReview = note.kind === 'review';
      const findings = isReview && Array.isArray(note.data?.findings) ? note.data.findings : [];
      const later = responseSummary(note.id);
      const extra = [isReview && findings.length ? `${findings.length} finding${findings.length === 1 ? '' : 's'}` : null, later ? `later: ${later}` : null].filter(Boolean);
      // A review is read whole at the deeper levels: its text is what the answers refer to.
      const limit = isReview ? limits * 4 : limits;
      const shown = input.level === 'outline' ? clip(oneLine(gist), limits) : clip(gist, limit);
      const cut = input.level !== 'outline' && gist.length > limit ? ` [cut at ${limit} of ${gist.length} characters; read it whole with life_understanding_read]` : '';
      lines.push(`✎ ${note.id} [${note.type}${note.holder ? ` by ${note.holder}` : ''}${note.change === 'changed' ? ', changed' : ''}]: ${shown}${answers.length ? ` (${answers.join('; ')})` : ''}${extra.length ? ` [${extra.join('; ')}]` : ''}${cut}`);
      if (input.level !== 'outline' && note.about.length) lines.push(`   ${clip(note.about.join('; '), 1_200)}`);
      if (input.level !== 'outline') for (const [findingIndex, finding] of findings.entries()) {
        const text = typeof finding === 'string' ? finding : finding?.text ?? JSON.stringify(finding);
        lines.push(`   finding ${findingIndex + 1}${finding?.severity ? ` [${finding.severity}]` : ''}: ${clip(oneLine(text), input.level === 'full' ? 2_000 : 400)}`);
      }
      if (input.level !== 'outline' && later) lines.push(`   later responses: ${clip((responses.get(note.id) ?? []).map((item) => `${item.nodeId} ${item.relation}`).join('; '), 1_500)}`);
      if (input.level === 'full' && note.data !== undefined) lines.push(`   data: ${clip(JSON.stringify(note.data), 4_000)}`);
    }
    // Links added between records that already existed, such as a plan that answers a review.
    const addedIds = new Set(diff.added.map((node) => node.id));
    const linked = diff.edgesAdded.filter((edge) => edge.source?.kind === 'node' && !addedIds.has(edge.source.node_id) && edge.relation !== 'contains'
      && (input.level !== 'outline' || ['answers', 'supersedes', 'refines', 'contradicts'].includes(edge.relation)));
    if (linked.length) lines.push(`links: ${clip(linked.map((edge) => `${edge.source.node_id} ${edge.relation} ${edge.target.kind === 'node' ? edge.target.node_id : `${edge.target.anchor_kind}:${edge.target.anchor_id}`}`).join('; '), 1_200)}`);
    if (prose.length) {
      lines.push(`prose: ${prose.map((item) => `${item.change} ${item.id} (${item.words} words)`).join(', ')}`);
      if (input.level === 'full') for (const item of prose.filter((entry) => entry.change !== 'removed')) lines.push(`   ${item.id}: ${clip(item.text, limits)}`);
    }
    // Other records: at outline level the titled ones by title; at the deeper levels each readable record on its line.
    if (other.length && input.level === 'outline') {
      const titled = other.filter((node) => nonblank(node.title) && node.node_type !== 'understanding_process_root');
      if (titled.length) lines.push(`records: ${titled.slice(0, 4).map((node) => `${diff.before.has(node.id) ? '~' : '+'}${node.id} "${clip(oneLine(node.title), 80)}"`).join('; ')}${titled.length > 4 ? `; ${titled.length - 4} more` : ''}`);
    } else if (other.length) {
      const readable = other.map((node) => ({ node, payload: notePayload(node) })).filter(({ payload }) => payload.readable !== false && nonblank(payload.text));
      for (const { node, payload } of readable.slice(0, 12)) lines.push(`  ${diff.before.has(node.id) ? '~' : '+'} ${node.id} [${node.node_type}]: ${clip(oneLine(payload.text), input.level === 'full' ? 4_000 : 300)}`);
      const listed = new Set(readable.slice(0, 12).map(({ node }) => node.id));
      const rest = step.records.filter((item) => !listed.has(item.id));
      if (rest.length) lines.push(`records: ${clip(rest.map((item) => `${item.change} ${item.id} (${item.type})`).join(', '), 1_500)}`);
    }
    if (!emitStep(lines.join('\n'), steps.length === 0)) break;
    steps.push(step); lastCompleted = position;
  }
  const nextOffset = lastCompleted + 1 < path.length ? lastCompleted + 1 : null;
  if (nextOffset !== null) emit(`\n… continue with offset ${nextOffset}`);
  return { schema: 'meaning-model-construction-replay/v1', kind: 'graph', level: input.level, graphId: head.graph.id, headGraphHash: head.graph_hash,
    revisionCount: path.length, branchPoints: lineage.branchPoints, otherHeads: lineage.otherHeads,
    window: { offset: input.offset, limit: input.limit, nextOffset }, truncated: truncated || cut,
    ...(input.format === 'json' ? { steps: steps.map(({ nodeIds, recordKeys, series, ...step }) => step) } : { text: out.join('\n').trim() }) };
}

// ---------------------------------------------------------------------------------------------
// Portable history: the model chain and every graph revision, so a construction can be rebuilt
// and replayed on another engine with the same hashes.

export const historyExportSchema = z.object({ graphHash: hash, accessScopes: z.array(id).max(64).default([]),
  includeModelHeads: z.boolean().default(false).describe('Also include newer revisions on the bound model lineage. By default export only the selected graph and the model revisions it requires.'),
  destinationPath: absoluteHistoryPath.optional().describe('Write a portable JSON file at this explicit absolute path instead of returning the bundle inline. Parent directory must exist; existing files are never overwritten. Written one revision at a time, with no size limit.'),
}).strict();
export const historyImportSchema = z.object({
  requestId: id,
  history: z.object({ schema: z.literal('meaning-model-construction-history/v1') }).passthrough().optional(),
  sourcePath: absoluteHistoryPath.optional().describe('Read a regular local JSON bundle instead of echoing history through MCP, one revision at a time and with no size limit. Its bundle hash is checked before any model or graph mutation.'),
}).strict().refine((input) => Boolean(input.history) !== Boolean(input.sourcePath), 'Supply exactly one of history or sourcePath.');

async function definitionAt(service, graphHash, accessScopes) {
  const view = await service.queryNarrativeGraph({ graphHash, expectedGraphHash: graphHash, mode: 'full', includeContent: true,
    accessScopes: [...new Set(accessScopes)].sort(), forRevision: true });
  return definitionFromCompleteView(view, 'A history export');
}
// Every access scope the history uses, in its graph records and its models (anchors to scoped claims
// and processes are visible only with their scopes), so the importer can read each complete predecessor.
function scopesIn(value, into = new Set()) {
  if (Array.isArray(value)) {
    for (const item of value) scopesIn(item, into);
  } else if (value && typeof value === 'object') {
    for (const [key, item] of Object.entries(value)) {
      if (key === 'access_scopes' && Array.isArray(item)) {
        for (const scope of item) if (typeof scope === 'string') into.add(scope);
      } else {
        scopesIn(item, into);
      }
    }
  }
  return into;
}

// Only typed, versioned declarations introduce portable model dependencies.
// A hash quoted in prose, an old review packet or arbitrary JSON is not a reference.
function declaredExternalModels(definition) {
  const references = [];
  const add = (modelHash, nodeId, field) => {
    if (typeof modelHash !== 'string' || !/^[a-f0-9]{64}$/u.test(modelHash)) {
      throw new Error(`Construction export: ${nodeId} declares an invalid ${field}; repair that explicit model reference before exporting.`);
    }
    references.push({ modelHash, nodeId, field });
  };
  for (const node of definition.nodes ?? []) {
    if (!['model_reference', 'storytelling.world'].includes(node.node_type)) continue;
    let payload; try { payload = JSON.parse(node.text); } catch { continue; }
    if (node.node_type === 'model_reference' && payload?.schema === MODEL_REFERENCE_SCHEMA) {
      add(payload.modelHash, node.id, 'modelHash');
    }
    if (node.node_type === 'storytelling.world' && payload?.schema === 'meaning-model-story-author-record/v1'
      && payload.kind === 'world' && payload.data?.schema === 'meaning-model-story-world/v1' && payload.data.stage === 'author_reader') {
      add(payload.data.author?.lifeModelHash, node.id, 'author.lifeModelHash');
      if (payload.data.reader !== null && payload.data.reader !== undefined) add(payload.data.reader.lifeModelHash, node.id, 'reader.lifeModelHash');
    }
  }
  return references;
}

// The newest revisions made after the model the graph's head is bound to, on its own line: the heads descending from it
// that enter no branch forked after it, the newest of them (each of them when several are equally new). None when the
// graph's model is itself the newest. An export includes them only when the caller requests includeModelHeads.
export async function modelHeadsAfter(service, graphModelHash) {
  if (!graphModelHash || typeof service.modelHeads !== 'function') return [];
  const trunk = [];
  for (const head of await service.modelHeads({ descendingFrom: graphModelHash })) {
    if (head.modelHash === graphModelHash) continue;
    const { branches } = await branchesAlong(service, head.modelHash, { stopAt: graphModelHash });
    if (!branches.length) trunk.push(head);
  }
  const newest = Math.max(...trunk.map((head) => head.number));
  return trunk.filter((head) => head.number === newest);
}

// A revision's ancestry that the export does not hold yet (known), newest first, as each one's hash and predecessor.
// Headers come from the engine in pieces, without rebuilding a revision; a service without them is read one summary at a
// time.
async function ancestryNotHeld(service, modelHash, known) {
  const pending = [];
  if (typeof service.modelLineage !== 'function') {
    for (let cursor = modelHash; cursor && !known.has(cursor);) {
      if (pending.length >= MAX_HISTORY_MODELS) throw new Error(`Construction export exceeds the supported model ancestry depth of ${MAX_HISTORY_MODELS} revisions.`);
      const inspected = await service.inspectModel({ modelHash: cursor });
      const revision = inspected?.summary?.revision ?? inspected?.model?.revision;
      if (!revision) throw new Error('The model is not stored.');
      const previous = revision.previous_model_hash ?? null;
      pending.push({ modelHash: cursor, previous });
      cursor = previous;
    }
    return pending;
  }
  for (let cursor = modelHash; cursor && !known.has(cursor);) {
    const { revisions } = await service.modelLineage({ modelHash: cursor, limit: 512 });
    let reached = false;
    for (const header of revisions) {
      if (known.has(header.modelHash)) { reached = true; break; }
      pending.push(header);
    }
    if (pending.length > MAX_HISTORY_MODELS) throw new Error(`Construction export exceeds the supported model ancestry depth of ${MAX_HISTORY_MODELS} revisions.`);
    if (reached || !revisions.length) break;
    cursor = revisions.at(-1).previous;
  }
  return pending;
}

// The models in file order: each after the revision it was made from, in the order they were found.
function modelOrder(parentOf) {
  const ordered = []; const placed = new Set();
  while (ordered.length < parentOf.size) {
    const before = ordered.length;
    for (const [modelHash, parent] of parentOf) {
      if (!placed.has(modelHash) && (!parent || placed.has(parent) || !parentOf.has(parent))) { ordered.push(modelHash); placed.add(modelHash); }
    }
    if (ordered.length === before) throw new Error('The model revisions do not form a chain.');
  }
  return ordered;
}

/// Exports a graph's lineage with the models it needs. Inline, the history is built whole within maximumBytes. To a
/// file, nothing is held whole: each graph revision and each model is read, checked and written in turn
/// (history-stream.mjs). With includeModelHeads, also include the model's own newer revisions when the graph lags it
/// and say so. progress(what, done, total) reports the work as it goes.
export async function exportConstructionHistory(service, raw, { maximumBytes = MAX_HISTORY_FILE_BYTES, progress = () => {} } = {}) {
  const input = historyExportSchema.parse(raw);
  const writer = input.destinationPath ? await HistoryFileWriter.create(input.destinationPath) : null;
  try {
    return await exportHistory(service, input, writer, { maximumBytes, includeModelHeads: input.includeModelHeads, progress });
  } catch (error) {
    await writer?.abort();
    throw error;
  }
}

// The local viewer needs the graph changes and model ancestry, but can inspect
// each model as it builds the timeline. This is not a portable export.
export async function viewerGraphHistory(service, { graphHash, accessScopes }, { maximumBytes = MAX_HISTORY_FILE_BYTES } = {}) {
  const input = historyExportSchema.parse({ graphHash, accessScopes });
  const { fields, ordered, parentOf, revisions, retain, readModel } = await historyPlan(service, input, null,
    { maximumBytes, includeModelHeads: false, progress: () => {}, viewer: true });
  const models = ordered.map((modelHash) => ({ modelHash, previousModelHash: parentOf.get(modelHash) }));
  retain(models);
  return { history: { ...fields, models, revisions }, readModel };
}

// The viewer tracks record births and edits by id. Vector moves are not births.
// The engine renders the document at the requested hash in its actual order.
function viewerRevision(row, graphId) {
  const { graph_hash: graphHash, payload, revision, source } = row;
  if (payload.kind === 'root') {
    return { graphHash, definition: { id: graphId, revision, source, roots: payload.roots,
      nodes: payload.nodes.map(stripNodeForRevision), edges: payload.edges.map(stripEdgeForRevision) } };
  }
  const { node_operations: nodes, edge_operations: edges } = payload.delta;
  return { graphHash, delta: { revision, source,
    upsertNodes: nodes.filter(op => op.node).map(op => stripNodeForRevision(op.node)),
    removeNodeIds: nodes.filter(op => op.operation === 'remove').map(op => op.node_id),
    upsertEdges: edges.filter(op => op.edge).map(op => stripEdgeForRevision(op.edge)),
    removeEdgeIds: edges.filter(op => op.operation === 'remove').map(op => op.edge_id) } };
}

async function historyPlan(service, input, writer, { maximumBytes, includeModelHeads, progress, viewer = false }) {
  const budget = maximumBytes;
  let retainedBytes = 0;
  const retain = (record) => {
    retainedBytes += historyDigest(record, budget).bytes;
    if (retainedBytes > budget) throw new Error(`Construction history exceeds ${budget} UTF-8 bytes. ${budget <= MAX_INLINE_HISTORY_BYTES ? 'Use destinationPath to export it to a local JSON file instead of an inline MCP response.' : `A history held whole is limited to ${MAX_HISTORY_FILE_BYTES} bytes; use destinationPath, which writes one revision at a time.`}`);
  };
  const head = await readGraph(service, input.graphHash, input.accessScopes, { viewer });
  const lineage = await graphLineage(service, head);
  const compact = viewer && head.viewer_history;
  if (compact && (compact.graphs.length !== lineage.path.length ||
      compact.graphs.some((row, i) => row.graph_hash !== lineage.path[i].graph_hash))) {
    throw new Error('The stored changes do not cover the requested graph ancestry.');
  }
  const revisions = []; let previous = null; const bound = []; const declared = new Map();
  for (const [index, entry] of lineage.path.entries()) {
    const definition = compact ? null : await definitionAt(service, entry.graph_hash, input.accessScopes);
    const revision = compact ? viewerRevision(compact.graphs[index], head.graph.id)
      : previous ? { graphHash: entry.graph_hash, delta: narrativeDefinitionDelta(previous, definition) } : { graphHash: entry.graph_hash, definition };
    const source = definition?.source ?? revision.definition?.source ?? revision.delta?.source;
    if (source?.kind !== 'model') throw new Error('A portable history currently covers model-bound graphs; this revision is bound to a world or candidate.');
    if (!bound.includes(source.model_hash)) bound.push(source.model_hash);
    const changed = definition ?? revision.definition ?? { nodes: revision.delta.upsertNodes };
    for (const reference of declaredExternalModels(changed)) if (!declared.has(reference.modelHash)) declared.set(reference.modelHash, reference);
    if (writer) await writer.addRevision(revision);
    else { retain(revision); revisions.push(revision); }
    previous = definition;
    progress('graph revisions', index + 1, lineage.path.length);
  }
  previous = null;
  // The graph's models, the explicitly referenced other worlds and lives, and the model's own newer revisions when the
  // graph lags it, each with its ancestry. Otherwise a successful round trip silently strands references or revisions.
  const graphModelHash = boundModelHash(head);
  const heads = includeModelHeads ? await modelHeadsAfter(service, graphModelHash) : [];
  const parentOf = new Map();
  const stored = new Map();
  if (compact) {
    for (const row of compact.models.toReversed()) {
      stored.set(row.model_hash, row);
      parentOf.set(row.model_hash, row.base_model_hash ?? row.definition?.revision?.previous_model_hash ?? null);
    }
    if (parentOf.size > MAX_HISTORY_MODELS) throw new Error(`The viewer exceeds ${MAX_HISTORY_MODELS} model revisions.`);
  }
  for (const modelHash of [...new Set([...bound, ...declared.keys(), ...heads.map((item) => item.modelHash)])]) {
    if (parentOf.has(modelHash)) continue;
    let pending;
    try {
      pending = await ancestryNotHeld(service, modelHash, parentOf);
    } catch (cause) {
      const reference = declared.get(modelHash);
      if (!reference) throw cause;
      throw new Error(`Construction export cannot include model ${modelHash}, required by ${reference.nodeId} (${reference.field}: ${modelHash}). Import or restore that declared model and its ancestry, or explicitly revise the reference; no incomplete bundle was exported.`, { cause });
    }
    if (parentOf.size + pending.length > MAX_HISTORY_MODELS) throw new Error(`Construction export exceeds the supported model ancestry depth of ${MAX_HISTORY_MODELS} revisions.`);
    for (const header of pending.reverse()) parentOf.set(header.modelHash, header.previous ?? null);
    progress('model ancestry', parentOf.size, null);
  }
  const ordered = modelOrder(parentOf);
  const modelHeadHashes = heads.map((item) => item.modelHash);
  const fields = { graphId: head.graph.id, headGraphHash: head.graph_hash, ...(modelHeadHashes.length ? { modelHeadHashes } : {}) };
  // JavaScript keeps a zero's sign, but cannot keep every Rust JSON number
  // (an integer above 2^53, or 1.0 against 1 in an untyped parameter), so each must still have its engine identity
  // after passing through JSON here: never export silently changed content under the original hash.
  let cursor = null;
  async function readModel(modelHash) {
    if (!parentOf.has(modelHash)) throw new Error('Model outside the selected history.');
    // The local cursor consumes native, seal-checked deltas. Only an immutable
    // predecessor in this stream can seed the next step. Read the actual head
    // through the normal validator, as well as any external life or branch gap.
    const row = stored.get(modelHash);
    if (row && modelHash !== graphModelHash && (row.definition || row.base_model_hash === cursor?.hash)) {
      const model = row.definition ? structuredClone(row.definition) : applyModelDelta(cursor.model, row.delta, { shareRecords: true });
      if ((model.revision?.previous_model_hash ?? null) !== parentOf.get(modelHash)) throw new Error('Stored viewer revision has a different predecessor.');
      cursor = { hash: modelHash, model };
      return model;
    }
    const definition = (await service.inspectModel({ modelHash, includeDefinition: true }))?.model;
    if (!definition) throw new Error(`Model ${modelHash} is not stored.`);
    requireCompleteModelScopes(definition, input.accessScopes);
    const rebuilt = await service.validateModel({ model: definition });
    if (rebuilt.modelHash !== modelHash) {
      throw new Error(`Construction export cannot preserve model ${modelHash} exactly through JavaScript JSON numbers (rebuilt as ${rebuilt.modelHash}). No history was exported; preserve the native session file instead.`);
    }
    if (row && modelHash !== graphModelHash) cursor = { hash: modelHash, model: definition };
    return definition;
  }
  return { fields, ordered, parentOf, revisions, readModel, retain, graphModelHash, heads, modelHeadHashes, revisionCount: lineage.path.length };
}

async function exportHistory(service, input, writer, { maximumBytes, includeModelHeads, progress }) {
  const { fields, ordered, parentOf, revisions, readModel, retain, graphModelHash, heads, modelHeadHashes, revisionCount } =
    await historyPlan(service, input, writer, { maximumBytes, includeModelHeads, progress });
  writer?.beginModels(fields, ordered, parentOf);
  const models = [];
  for (const [index, modelHash] of ordered.entries()) {
    const definition = await readModel(modelHash);
    if (writer) await writer.addModel(index, modelHash, definition);
    else { retain({ modelHash, definition }); models.push({ modelHash, definition }); }
    progress('models', index + 1, ordered.length);
  }
  const lag = heads.length ? {
    graphModelHash, modelHeadHashes, modelHeadRevision: heads[0].number,
    graphLagsModelBy: heads[0].stepsFrom ?? null,
    note: `The graph's head is bound to model ${graphModelHash.slice(0, 12)}, ${heads[0].stepsFrom ?? 'some'} revision(s) behind the model's newest revision ${heads[0].number} (${modelHeadHashes.map((hash) => hash.slice(0, 12)).join(', ')}). The export carries the model's lineage through ${modelHeadHashes.length === 1 ? 'it' : 'each of them'} as well as the graph's; rebind the graph to record the newer revisions in it.`,
  } : null;
  if (!writer) {
    const history = { schema: HISTORY_SCHEMA, ...fields, revisionCount: revisions.length, models, revisions };
    return { ...history, bundleSha256: historyDigest(history, maximumBytes).sha256 };
  }
  const file = await writer.finish();
  progress('file', 1, 1);
  return { schema: 'meaning-model-construction-file-export/v1', path: file.path, bytes: file.bytes, fileSha256: file.fileSha256, bundleSha256: file.bundleSha256,
    graphId: fields.graphId, headGraphHash: fields.headGraphHash, revisionCount, modelCount: ordered.length,
    ...(lag ? { modelLineage: lag } : {}),
    graphMutation: false, worldMutation: false,
    nextStep: `Import with life_construction_import using sourcePath and a requestId. The file contains complete history within this selected model-bound lineage${lag ? ', and the model\'s newer revisions' : ''}.` };
}

// Stores models in order, each checked to rebuild with its hash.
async function storeModels(service, requestId, models) {
  let index = -1;
  for await (const entry of models) {
    index += 1;
    const definition = entry.definition;
    const stored = definition.revision?.number === 0 || !definition.revision?.previous_model_hash
      ? await service.registerModel({ requestId: `${requestId}.model.${index}`, model: definition })
      : await service.reviseModel({ requestId: `${requestId}.model.${index}`, previousModelHash: definition.revision.previous_model_hash, model: definition });
    if (stored.modelHash !== entry.modelHash) throw new Error(`Model ${index} rebuilt as ${stored.modelHash}, not ${entry.modelHash}; the history cannot be reproduced.`);
  }
  return index + 1;
}

// Applies graph revisions in order: a step that only added records goes in as an additive batch, any other as a revision
// by change; neither keeps a copy of the whole graph in its receipt, so a long history fits the receipt budget.
async function storeRevisions(service, requestId, revisions, scopes) {
  let definition = null; let graphHash = null; let count = 0;
  const applied = { registered: 0, additiveBatches: 0, revisionsByChange: 0 };
  for await (const entry of revisions) {
    const index = count; count += 1;
    const stepId = `${requestId}.graph.${index}`;
    if (index === 0) {
      definition = entry.definition;
      graphHash = (await service.registerNarrativeGraph({ requestId: stepId, narrativeGraph: definition, [NARRATIVE_HISTORY_REPLAY]: true })).graphHash;
      applied.registered += 1;
    } else {
      const next = applyNarrativeDefinitionDelta(definition, entry.delta);
      const batch = additiveNarrativeBatch(definition, entry.delta, graphHash);
      let stored = null;
      if (batch) {
        try {
          stored = await service.applyNarrativeBatch({ requestId: stepId, previousGraphHash: graphHash, narrativeBatch: batch, [NARRATIVE_HISTORY_REPLAY]: true });
          applied.additiveBatches += 1;
        } catch (cause) {
          // A batch must connect every new part to what exists; a step that added a part the original
          // revision connected another way is stored as a revision by change instead.
          if (cause?.indeterminate === true) throw cause;
        }
      }
      if (!stored) {
        stored = await service.reviseNarrativeGraphByDelta({ requestId: stepId, previousGraphHash: graphHash, delta: entry.delta, accessScopes: scopes, [NARRATIVE_HISTORY_REPLAY]: true });
        applied.revisionsByChange += 1;
      }
      graphHash = stored.graphHash;
      definition = next;
    }
    if (graphHash !== entry.graphHash) throw new Error(`Graph revision ${index} rebuilt as ${graphHash}, not ${entry.graphHash}; the history cannot be reproduced.`);
  }
  return { graphHash, count, applied };
}

// The newer model heads a history carries beyond its graph, and whether this engine now holds each.
async function importedModelHeads(service, fields) {
  if (!Array.isArray(fields.modelHeadHashes) || !fields.modelHeadHashes.length) return {};
  const held = [];
  for (const modelHash of fields.modelHeadHashes) {
    try { held.push(Boolean((await service.inspectModel({ modelHash }))?.summary)); } catch { held.push(false); }
  }
  return { modelHeadHashes: fields.modelHeadHashes, modelHeadsStored: held.every(Boolean) };
}

// An export returned inline could carry the report that the server adds to a reply (work-holds.mjs), up to 0.25.0. It is
// no part of the history, and its checksum does not cover it.
const withoutReport = ({ holds, ...history }) => (holds === undefined || holds?.schema === 'meaning-model-work-holds/v1' ? history : { holds, ...history });

export async function importConstructionHistory(service, raw) {
  const input = historyImportSchema.parse(raw);
  if (input.sourcePath) return importHistoryFile(service, input);
  const history = withoutReport(input.history);
  const { bundleSha256 } = history;
  // Nothing is expanded before the history's structure is known to be sound, models are expanded one at a time, and
  // nothing is stored before the checksum holds: one pass checks it (collecting the models' access scopes), a second
  // stores the models.
  const plan = planHistoryModels(history);
  const modelScopes = new Set();
  const checked = function* () { for (const model of expandHistoryModels(history, plan)) { scopesIn(model, modelScopes); yield model; } };
  if (bundleSha256) {
    if (expandedHistoryDigest(history, plan, checked()) !== bundleSha256) throw new Error('The history bundle does not match its bundleSha256.');
  } else {
    for (const _ of checked());
  }
  await storeModels(service, input.requestId, expandHistoryModels(history, plan));
  const scopes = [...scopesIn(history.revisions, modelScopes)].sort();
  if (scopes.length > 64) throw new Error(`The history uses ${scopes.length} access scopes; an import can read at most 64 at once.`);
  const { graphHash, applied } = await storeRevisions(service, input.requestId, history.revisions ?? [], scopes);
  return { schema: 'meaning-model-construction-import/v1', graphId: history.graphId, headGraphHash: graphHash, revisions: history.revisions.length, models: plan.count,
    ...(await importedModelHeads(service, history)),
    applied, verified: graphHash === history.headGraphHash, graphMutation: true, worldMutation: false,
    nextStep: 'Replay it with life_construction_replay on headGraphHash.' };
}

// A file is read one entry at a time, three times over its models and twice over its revisions: to check its structure,
// to check its checksum (collecting access scopes), and to store it. Each later reading must meet the same bytes, entry
// by entry, so a file that changes meanwhile stops the import instead of storing content that was never checked.
const historyFileMetadataSchema = z.object({
  schema: z.enum([HISTORY_SCHEMA, HISTORY_FILE_SCHEMA_V2]),
  graphId: id,
  headGraphHash: hash,
  // Earlier callers could omit the count; when present it must describe the actual entries.
  revisionCount: z.number().int().min(1).optional(),
  modelHeadHashes: z.array(hash).optional(),
}).passthrough();

async function importHistoryFile(service, input) {
  const file = await openHistoryFile(input.sourcePath);
  try {
    const fields = withoutReport(file.fields);
    historyFileMetadataSchema.parse(fields);
    const { bundleSha256 } = fields;
    if (!/^[a-f0-9]{64}$/u.test(bundleSha256 ?? '')) throw new Error('A portable history file must include its bundleSha256 checksum.');
    if (!file.hasModels) throw new Error('A construction history lists its models.');
    if (!file.hasRevisions) throw new Error('A construction history lists its graph revisions.');
    const { plan, digests } = await planHistoryEntries(fields.schema, file.entries('models'));
    const scopes = new Set(); const revisionDigests = []; let lastGraphHash = null;
    const checkedRevisions = async function* () {
      for await (const { value, sha256 } of file.entries('revisions')) {
        const index = revisionDigests.length;
        if (!hash.safeParse(value.graphHash).success) throw new Error(`Graph revision ${index} lacks a valid graphHash.`);
        if (index === 0 && (!value.definition || typeof value.definition !== 'object' || Array.isArray(value.definition))) {
          throw new Error('The first graph revision must hold its complete definition.');
        }
        if (index === 0 && value.definition.id !== fields.graphId) throw new Error('The first graph revision does not match the history graphId.');
        revisionDigests.push(sha256);
        lastGraphHash = value.graphHash;
        yield value;
      }
    };
    const digest = await expandedHistoryDigestStream(fields, {
      models: expandHistoryEntries(file.entries('models'), plan, digests),
      revisions: checkedRevisions(),
      onModel: (model) => scopesIn(model, scopes), onRevision: (revision) => scopesIn(revision, scopes),
    });
    if (digest !== bundleSha256) throw new Error('The history bundle does not match its bundleSha256.');
    if (!revisionDigests.length) throw new Error('A construction history must hold at least one graph revision.');
    if (fields.revisionCount !== undefined && fields.revisionCount !== revisionDigests.length) throw new Error('The history revisionCount does not match its graph revisions.');
    if (lastGraphHash !== fields.headGraphHash) throw new Error('The history headGraphHash does not match its final graph revision.');
    const sortedScopes = [...scopes].sort();
    if (sortedScopes.length > 64) throw new Error(`The history uses ${sortedScopes.length} access scopes; an import can read at most 64 at once.`);
    await file.unchanged();
    await storeModels(service, input.requestId, expandHistoryEntries(file.entries('models'), plan, digests));
    let index = 0;
    const revisions = async function* () {
      for await (const { value, sha256 } of file.entries('revisions')) {
        if (revisionDigests[index] !== sha256) throw new Error(`Graph revision ${index} changed while the file was read.`);
        index += 1;
        yield value;
      }
      if (index !== revisionDigests.length) throw new Error('The graph revision list changed while the file was read.');
    };
    const { graphHash, count, applied } = await storeRevisions(service, input.requestId, revisions(), sortedScopes);
    return { schema: 'meaning-model-construction-import/v1', graphId: fields.graphId, headGraphHash: graphHash, revisions: count, models: plan.count,
      ...(await importedModelHeads(service, fields)),
      sourceFile: { path: file.path, bytes: file.bytes, fileSha256: file.fileSha256 }, bundleSha256,
      applied, verified: graphHash === fields.headGraphHash, graphMutation: true, worldMutation: false,
      nextStep: 'Replay it with life_construction_replay on headGraphHash.' };
  } finally {
    await file.close();
  }
}

// ---------------------------------------------------------------------------------------------

export function registerConstructionRecordTools(server, service, { toolResult }) {
  server.registerTool('life_understanding_record', {
    description: `Record one or more Understanding Nodes held by a named holder (the modeler, a writer, a character in story time), each linked to what it concerns: model records by kind:id (event, cut, process, claim, concept, referent and the other record kinds, optionally with a JSON Pointer path) or graph nodes. Kinds: ${noteKinds.join(', ')}. Links: ${linkRelations.join(', ')}. A validates or invalidates link is the holder's judgment about a hypothesis or prediction, not a verification, and a speculative connection (serendipity, randomness) stays speculative until it is examined. To record that a passage drew on a thought, add an inspired_by edge from the passage to that node with life_narrative_batch. A report records what a source documents, with the source (citation, and url, published and reportsOn where known), so a documented fact stays distinct from what you believe or invent. Notes are placed under the holder's understanding root with the graph-revision clock (or world time for story_time) and stamped with the model revision they were written against. Keep one holder id for yourself for the whole session, and a new one only for a different mind (a continuing agent, a character); say a role such as writer or self-review in the note, not in the holder. A note must be about something. ${constructionRecordInstructions} Add-only: graphHash may be any earlier revision of the graph; the record goes to its newest head, and advancedFrom says so.`,
    inputSchema: understandingRecordSchema,
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async (input) => toolResult(await recordUnderstanding(service, input)));
  server.registerTool('life_review_record', {
    description: 'Record a review as an Understanding Node held by its actual reviewer (another model, a blind reader, an estimator, a person or a tool), with what the reviewer was given, how independent it was, the exact graph revision it read, the prompt, a hash of the rendered text it reviewed (checked against a supplied text hash), its verdict and findings, and links to what it concerns. Later changes that answer the review link to it with answers. When a review exposes an unmodeled assumption or an inadequate process, answer it by developing the model and bringing the dependent prose into line; otherwise record why the existing model stands. Each review keeps two model revisions apart: the model bound to the graph revision actually reviewed (reviewedModelHash; for a graph review without reviewed.graphHash, that version is the graphHash you give) and the one current when it is recorded (recordedAtModelHash). For external text or a packet reviewed without the graph, set reviewed.description to identify the supplied material and omit reviewed.graphHash; reviewedModelHash is then null. The destination graphHash records the review, not what the reviewer read. reviewedModelRelation says, from the revision chain rather than the hashes, whether the model read is the current one, an ancestor, a descendant, or neither (another branch), and unknown when the chain could not be read. When earlier reviews also read the current model revision, the result names them (sameModelReviews) as a signal to check whether the work is circling: reviewing and revising the prose while the model never changes only revises a text. Add-only: graphHash may be any earlier revision of the graph; the record goes to its newest head, and advancedFrom says so.',
    inputSchema: reviewRecordSchema,
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async (input) => toolResult(await recordReview(service, input)));
  server.registerTool('life_narrative_drift_check', {
    description: 'Find drift between prose and the records about it: sentences that some earlier revision of the prose had and the current prose lacks, and the present-tense records (the bound model\'s Event descriptions, plans, disclosure records, writer\'s notes) that still quote them. Reviews, drafts, assessments, revision notes and superseded notes quote old text as history and are left out. A text match only: it finds copied or quoted sentences, not paraphrases. life_narrative_edit reports the same for the text it removes.',
    inputSchema: driftCheckSchema,
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async (input) => toolResult(await checkProseDrift(service, input)));
  server.registerTool('life_understanding_read', {
    description: 'Read named Understanding Nodes or reviews whole: each one\'s kind, holder, title, full text, data (a review\'s verdict and findings), provenance, parsed writtenAgainstModel and currentModel, and the links into and out of it (what it answers, what answered it). A different model basis leaves applicability unchecked; it does not establish ancestry or invalidity. A missing writing stamp is an unknown basis. Use it when the replay or the outline shows a note cut short; it reads up to 32 nodes without their neighborhoods.',
    inputSchema: noteReadSchema,
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async (input) => toolResult(await readNotes(service, input)));
  server.registerTool('life_model_outline', {
    description: 'Read the present state as a readable outline: description coverage (which Events carry numbers without a description), Things, the Event tree with descriptions and the Cuts under each Event, the tree of processes (each under the one it was carved from, with its measure and how far its values reach, headed by its size level by level), concepts, understanding roots and documents. With a graphHash it overlays the Understanding Nodes linked to each record, at the chosen depth: none, count, first_line or full. Shown notes mark different or unknown model bases, with parsed writtenAgainstModel/currentModel in noteModelBases; these marks do not establish ancestry or invalidity. Use life_revision_check with exact models to identify affected records and notes. Narrow it with sections or focusEventId; detail "skeleton" gives the whole shape (ids, times, names and counts) in little room, to choose what to read in full. An outline longer than maxChars comes in parts: pass its nextCursor as cursor, with the same arguments, to read the next part. A read narrowed to one Event starts with where it sits: the path down from the top and the top two levels of the tree.',
    inputSchema: outlineSchema,
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async (input) => toolResult(await outlineModel(service, input)));
  server.registerTool('life_construction_export', {
    description: 'Export a model-bound graph lineage as portable history: every bound model revision, explicitly declared external model_reference targets and author_reader life models with all their ancestors, optionally the model\'s own newer revisions when includeModelHeads is true (the receipt says so, under modelLineage), the first graph revision in full, and later graph changes, with a bundle hash. Missing declared dependencies refuse export with repair guidance. Prefer destinationPath for a local JSON file: explicit absolute path, existing parent directory, no overwrite, written one revision at a time with no size limit, compact receipt only. Without a path, inline output is capped at 1 MiB. Import rebuilds the same hashes. Needs accessScopes revealing every graph and model record, including external lives; arbitrary hashes quoted in prose do not introduce dependencies.',
    inputSchema: historyExportSchema,
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async (input) => toolResult(await exportConstructionHistory(service, input, { maximumBytes: MAX_INLINE_HISTORY_BYTES })));
  server.registerTool('life_construction_import', {
    description: 'Rebuild exported construction history on this engine. Supply exactly one of inline history or an explicit absolute sourcePath to a regular local JSON file, read one revision at a time with no size limit. File imports check the bundle checksum before any mutation. Register model and graph revisions in order, verifying each rebuilt hash, then replay with life_construction_replay. Source files are never modified; importing is a sequence of immutable registrations, not one all-or-nothing database transaction.',
    inputSchema: historyImportSchema,
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async (input) => toolResult(await importConstructionHistory(service, input)));
  server.registerTool('life_construction_replay', {
    description: 'Replay how a graph and its model reached their present state, one graph revision at a time from the first: each step\'s reason, the model revisions it adopted and what they changed, the notes, reviews and prose it added, and each note beside the records it concerned as they were at that step. Levels: outline (one line per step), reasoning (full notes and model changes) or full (with prose and data). Page with offset and limit; focus on records or nodes to see only the steps that touched them. A modelHash replays the model revision chain alone. Read this first when continuing someone else\'s work.',
    inputSchema: replaySchema,
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async (input) => toolResult(await replayConstruction(service, input)));
}
