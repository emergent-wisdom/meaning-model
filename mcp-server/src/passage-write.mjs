// Writing one's own text into the narrative graph, passage by passage.
//
// A document is held in the graph the way code is held in functions: in small addressable pieces. A passage is the
// smallest piece that does one job, usually one to three paragraphs; parts (a chapter, a section, a scene, any label)
// hold the order, a part may hold parts, and only passages hold text. One call writes passages into one part, each
// linked to what it tells, as one graph revision.
//
// The records are those the rest of the tool already reads. A passage is a story_passage node (the engine's one
// rendered-text role) of node_type document.passage, rendered and excluded from training, as the scene workflow's
// passages are; a part is a story_passage container of node_type document.part (document.part.<kind> with a kind),
// that holds the order of its passages. A part with a title renders that title as a heading before them, and declares
// why a heading tells no Event; a part without one renders nothing of its own, as a scene that holds passages does. The Events a passage
// tells are grounding/renders links to event anchors, which life_revision_check follows; the people and processes it
// shows or leans on are grounding/about links, as a note's are; a note it draws on is a semantic inspired_by link, the
// relation life_understanding_record names for a passage drawn from a thought.
//
// Every rendered passage needs an Event it tells or a reason it tells none (narrative-grounding.mjs), so a passage with
// neither is refused. A link that cannot be written (an unknown Event among others, person, process or note) is left
// out and named, and the passage is written: the prose is never lost to a link. The revision is written as its change
// from the graph it was read from (the order of a part's children may be renumbered when a passage is inserted), so it
// needs accessScopes that show the whole graph.
//
// A passage may also carry what its Event changed (changes, as moves in life_events_record) and what someone concluded
// from it. Then one call is, in order: one model revision for all of them, the graph rebound to it, the conclusion
// notes, and the passages. Once the model revision is stored nothing is thrown: the reply says what was written.
//
// The text is written against the world as it now stands. Values, people or Events recorded without a graph move the
// model and leave the graph bound to the revision before them; a passage then goes to the newest revision on that
// line, and the graph is bound to it first. So a passage can tell an Event recorded a moment ago, and what it changes
// builds on everything recorded since instead of starting a second line of the model behind it.
//
// The reply shows the world at the moment just written: where the people of the passages stand, the Events nearby no
// passage tells yet, and how many passages were written since the model last changed.
import { createHash } from 'node:crypto';
import * as z from 'zod/v4';
import { definitionFromCompleteView, narrativeDefinitionDelta } from './narrative-delta.mjs';
import { noEventLinkDeclaration } from './narrative-grounding.mjs';
import { inTurn, resolveAppendHead } from './graph-head.mjs';
import { processSubjects } from './revision-check.mjs';
import { applyModelChange } from './model-change.mjs';
import { conclusionNotes, eventsChange, personFinder } from './events-record.mjs';
import { rebindNarrativeGraph } from './narrative-rebind.mjs';
import { addedNow, modelHeadsAfter, notesStored, recordUnderstanding, requestIdTaken, storeMissing } from './construction-record.mjs';
import { importanceRanks } from './importance-rank.mjs';
import { saveFolder, saveNarrative } from './narrative-save.mjs';
import { accountsThen, eventDescendants, heldSince, indexModel, modelJumps, modelQuestions, NUMBER_KINDS, personStateAt, processValuesAt, readDraws, readPerson } from './model-questions.mjs';
import { cutFamily, personGapParts, personGapsIn } from './people-check.mjs';
import { countProseWords } from '../viewer/public/story-time.js';
import { MODEL_MARK, additionsSince, beginsStretch, checklistHold, nextStretchLine, stretchRoom, stretchWaitsFor, textStretches, withoutDivision, withoutWorld } from './checklist-hold.mjs';
import { checklistLines } from './values-record.mjs';
import { missingAuthorThought, nextAuthorThought } from './author-thought.mjs';
import { areasReview, nextStretchPiece, roundStart, stretchWait } from './areas.mjs';
import { CALL_WORDS, STRETCH_WORDS } from './work-stretch.mjs';
import { textRoundWait } from './round-hold.mjs';
import { textStart } from './paging.mjs';

export const LONG_PASSAGE_WORDS = 600;
const POINTERS = 3;
const NOTES_PER_WRITE = 32;
const DEFAULT_SCOPE = 'author';
const EVIDENCE_TYPES = Object.freeze(['fictional_canon', 'report', 'forecast', 'belief', 'estimate', 'observation', 'creative_hypothesis']);
const MARKER = 'life_passage_write';
const digest = (parts, length = 8) => createHash('sha256').update(JSON.stringify(parts)).digest('hex').slice(0, length);
const clip = (text, max) => { const value = String(text).replace(/\s+/gu, ' ').trim(); return value.length > max ? `${textStart(value, max - 1)}…` : value; };
const slug = (text) => String(text).normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/gu, '_').replace(/^_+|_+$/gu, '').slice(0, 40);
const endpoint = (nodeId) => ({ kind: 'node', node_id: nodeId });
const sourceId = (edge) => (edge.source?.kind === 'node' ? edge.source.node_id : null);
const targetId = (edge) => (edge.target?.kind === 'node' ? edge.target.node_id : null);
const isPartType = (type) => type === 'document.part' || String(type ?? '').startsWith('document.part.');
const headingOnly = (text) => String(text ?? '').split(/\r?\n/u).filter((line) => line.trim()).every((line) => /^ {0,3}#{1,6}(?:[ \t]+.*)?[ \t]*$/u.test(line));
// A node passages may be written into: a document root, or a container (a part, or a scene that holds passages) whose
// own text does not render.
const isContainer = (node) => node.role === 'document_root' || (node.role === 'story_passage' && (isPartType(node.node_type) || node.render !== 'include' || !String(node.text ?? '').trim()));

const id = z.string().trim().min(1).max(256);
const hash = z.string().regex(/^[a-f0-9]{64}$/u);
const reading = z.union([z.number().finite(), z.string().trim().min(1).max(64)]);
export const passageWriteSchema = z.object({
  requestId: z.string().min(1).max(256),
  graphHash: hash.optional().describe('The graph to write into, or an earlier revision of it: the passages go to its newest head.'),
  modelHash: hash.optional().describe('Instead of graphHash, to start: a new graph bound to this stored model is made, with document {id, title} as its root. When a graph already holds your notes, give its graphHash with document instead, so that notes and text stay in one graph.'),
  accessScopes: z.array(id).max(64).default([]).describe('Scopes that show the whole graph; default author.'),
  holder: z.string().trim().min(1).max(200).describe('Who writes the text, such as the model you are.'),
  reason: z.string().trim().min(1).max(4_000).optional().describe('Why these passages are written; made from the part when left out.'),
  saveTo: saveFolder.optional().describe('A folder: after writing, the whole document and each top-level part are also written there as Markdown files (as life_narrative_save does), so you never write a file yourself.'),
  document: z.object({
    id,
    title: z.string().trim().min(1).max(500),
    evidence: z.enum(EVIDENCE_TYPES).optional().describe('What the text is: fictional_canon for fiction, report, forecast, or creative_hypothesis (default) for other authored text. Its passages inherit it.'),
  }).strict().optional().describe('The document root, created with a heading of its title when the graph has none of this id. Needed only when the graph has no single document root.'),
  part: z.object({
    id: id.describe('An existing part (or document root) to write into, or the id of a new part.'),
    title: z.string().trim().min(1).max(500).optional().describe('A new part\'s title.'),
    kind: z.string().trim().min(1).max(64).optional().describe('A new part\'s label, such as chapter, section, scene.'),
    within: id.optional().describe('Where a new part goes: another part, or by default the document root. It goes at the end.'),
  }).strict().optional().describe('Where the passages go; needed whenever passages are given.'),
  passages: z.array(z.object({
    id: id.optional().describe('Made from the part id when left out, as <part>.p<n>.'),
    text: z.string().max(1_048_576).describe('The passage itself: one to three paragraphs, roughly 50 to 300 words.'),
    tells: z.array(id).max(64).optional().describe('Events of the bound model this passage renders.'),
    people: z.array(id).max(64).optional().describe('Referents it shows.'),
    processes: z.array(id).max(64).optional().describe('Processes it shows or leans on.'),
    inspiredBy: z.array(id).max(64).optional().describe('Notes this passage draws on. Keep shared ideas and link a distinct turn to the particular thought that shaped it.'),
    noLinkReason: z.string().trim().min(10).max(4_000).optional().describe('Why it tells no Event, such as an argument or a reflection; needed when tells is empty.'),
    worldTime: z.number().finite().optional().describe('When it happens in the world, if it has one moment.'),
    after: id.optional().describe('The passage or part in this part it follows; default: the passage before it in this call, the first at the end of the part.'),
    changes: z.array(z.object({
      process: z.string().trim().min(1).max(200).describe('A process of the model.'),
      after: reading.describe('Its value or state at the end of the Event: a number for a scale or quantity, a state key for a set of states.'),
      before: reading.optional().describe('Its value or state at the start of the Event.'),
      note: z.string().trim().min(1).max(1_000).optional().describe('Why it moved so.'),
      event: id.optional().describe('The Event that changed it; default the first Event of tells.'),
    }).strict()).max(64).optional().describe('What this passage\'s Event changed, as moves in life_events_record.'),
    concluded: z.array(z.object({
      who: id.describe('A referent of the model: its id or name.'),
      text: z.string().trim().min(1).max(4_000).describe('What they took from it, in their own terms.'),
      event: id.optional().describe('Default the first Event of tells.'),
    }).strict()).max(16).optional().describe('What a person concluded from this passage\'s Event: a note held by holder.'),
  }).strict()).max(200).default([]).describe('The passages. None, with document, only starts the document, so that its author can be recorded before its text: give graphHash to start it in the graph that already holds your notes, or modelHash when there is no graph yet.'),
}).strict().refine((input) => (input.passages.length ? Boolean(input.part) : Boolean(input.document)), 'Give part and passages to write, or document alone to start a document without text: with graphHash in the graph that already holds your notes, with modelHash in a new graph.')
  .refine((input) => Boolean(input.graphHash) !== Boolean(input.modelHash), 'Give graphHash to write into a graph, or modelHash (with document) to start one, not both.')
  .refine((input) => !input.modelHash || Boolean(input.document), 'Starting a graph from modelHash needs document {id, title} for its root.');

const documentRoot = (document, holder) => { const title = clip(document.title, 500);
  return { id: document.id, node_type: 'document', role: 'document_root', title, text: `# ${title}`, epistemic_status: 'authored_document',
    evidence_type: document.evidence ?? 'creative_hypothesis', authority: { source: holder, weight: 1 }, uncertainty: { kind: 'unknown' }, access_scopes: [], render: 'include', training: 'exclude',
    provenance: [MARKER, `author:${holder}`] }; };

// The successor definition, built from a complete read of the graph and its bound model.
export function passageWriteSuccessor(definition, model, input, { graphHash, modelHash = null } = {}) {
  const graph = structuredClone(definition);
  const nodes = new Map(graph.nodes.map((node) => [node.id, node]));
  const edgeIds = new Set(graph.edges.map((edge) => edge.id));
  const childEdges = (parentId) => graph.edges.filter((edge) => edge.relation === 'contains' && sourceId(edge) === parentId)
    .sort((a, b) => (a.order ?? Number.MAX_SAFE_INTEGER) - (b.order ?? Number.MAX_SAFE_INTEGER) || String(a.id).localeCompare(String(b.id)));
  const parentOf = (nodeId) => graph.edges.find((edge) => edge.relation === 'contains' && targetId(edge) === nodeId);
  const nextOrder = (parentId) => Math.max(-1, ...childEdges(parentId).map((edge) => edge.order ?? -1)) + 1;
  const provenance = [MARKER, `author:${input.holder}`];
  const authority = { source: input.holder, weight: 1 };
  const addEdge = (edge) => {
    if (edgeIds.has(edge.id)) throw new Error(`Edge ${edge.id} already exists in the graph; give the passage another id.`);
    edgeIds.add(edge.id); graph.edges.push(edge);
  };
  const bound = modelHash ? ` (${modelHash.slice(0, 12)})` : '';

  // The document: given, or the one document root passages can go under. A part that exists, or the part a new one goes
  // into, stays in the document it lies in: when the call names another, the passages go where the part is, and the
  // reply says so.
  let documentId = null; let createdDocument = false;
  const place = nodes.has(input.part.id) ? input.part.id : input.part.within;
  const lies = nodes.has(place) ? nodes.get(rootOf(graph, place)) : null;
  const elsewhere = input.document && lies?.role === 'document_root' && lies.id !== input.document.id ? lies.id : null;
  if (input.document) {
    const existing = nodes.get(input.document.id);
    if (existing && existing.role !== 'document_root') throw new Error(`document.id ${input.document.id} is a ${existing.node_type} node, not a document root; give a new id or the id of a document root.`);
    if (!existing && !elsewhere) {
      const root = documentRoot(input.document, input.holder);
      graph.nodes.push(root); nodes.set(root.id, root); graph.roots = [...graph.roots, root.id]; createdDocument = true;
    }
    documentId = elsewhere ?? input.document.id;
  }
  const defaultWithin = () => {
    if (documentId) return documentId;
    // A root whose own text renders as more than a heading (a scope record, a transcript) is not a document to write into.
    const roots = graph.nodes.filter((node) => node.role === 'document_root' && (node.render !== 'include' || headingOnly(node.text)));
    if (roots.length === 1) return roots[0].id;
    if (!roots.length) throw new Error('The graph has no document root to write into: give document {id, title} to create one, or part.within naming the part to write in.');
    throw new Error(`The graph has ${roots.length} document roots (${roots.slice(0, 6).map((node) => node.id).join(', ')}): name one in document.id or part.within.`);
  };

  // The part: an existing one, or a new one at the end of where it goes.
  const part = input.part;
  let partNode = nodes.get(part.id);
  let createdPart = false;
  if (partNode) {
    if (!isContainer(partNode)) throw new Error(`part ${part.id} is ${partNode.role === 'story_passage' ? 'a passage, not a part: write into the part that holds it, with after naming it' : `a ${partNode.role} node, not a part of a document`}.`);
    if (part.within) {
      const current = sourceId(parentOf(part.id) ?? {});
      if (current !== part.within) throw new Error(`part ${part.id} lies in ${current ?? 'no part'}, not ${part.within}: leave part.within out to write into it where it is, or move it with life_narrative_edit (move).`);
    }
  } else {
    const within = part.within ?? defaultWithin();
    const parent = nodes.get(within);
    if (!parent) throw new Error(`part.within names ${within}, which is not a node of the graph: name an existing part or document root, or leave it out for the document root.`);
    if (!isContainer(parent)) throw new Error(`part.within names ${within}, which is ${parent.role === 'story_passage' ? 'a passage' : `a ${parent.role} node`}, not a part: name the part or document root to put ${part.id} in.`);
    // A titled part renders its title as a heading before its passages: one # for the document, one more for each
    // part on the way down. A heading tells no Event, and says so, as every rendered node must.
    const title = part.title ? clip(part.title, 500) : null;
    let depth = 2;
    for (let at = parent, seen = 0; at && at.role !== 'document_root' && seen < 16; seen += 1) { depth += 1; at = nodes.get(sourceId(parentOf(at.id) ?? {})); }
    const heading = title ? `${'#'.repeat(Math.min(depth, 6))} ${title}` : '';
    partNode = { id: part.id, node_type: part.kind ? `document.part.${slug(part.kind) || 'part'}` : 'document.part', role: 'story_passage', title, text: heading,
      epistemic_status: 'authored_part', evidence_type: parent.evidence_type ?? 'creative_hypothesis', authority, uncertainty: { kind: 'unknown' },
      access_scopes: [...(parent.access_scopes ?? [])], render: title ? 'include' : 'exclude', training: 'exclude',
      provenance: title ? [...provenance, noEventLinkDeclaration(heading, 'A heading: the title of its part, which tells no Event.', input.holder)] : provenance };
    if (!partNode.title) delete partNode.title;
    graph.nodes.push(partNode); nodes.set(part.id, partNode); createdPart = true;
    addEdge({ id: `${part.id}.placement`, source: endpoint(within), target: endpoint(part.id), family: 'structural', relation: 'contains', order: nextOrder(within),
      access_scopes: [...partNode.access_scopes], provenance });
  }
  // What the passages inherit: the scopes of their part and the evidence type of their document.
  const scopes = [...(partNode.access_scopes ?? [])];
  let evidence = partNode.evidence_type;
  for (let at = partNode, seen = 0; at && seen < 256; seen += 1) {
    if (at.role === 'document_root') { evidence = at.evidence_type; break; }
    at = nodes.get(sourceId(parentOf(at.id) ?? {}));
  }
  evidence ??= 'creative_hypothesis';

  // The model the graph is bound to: links are checked against it, as the engine checks them.
  const mm = model?.meaning_model ?? {};
  const events = new Map((mm.events ?? []).map((event) => [event.id, event]));
  const processes = new Set((model?.processes ?? []).map((process) => process.id));
  const rebindHint = input.modelHash ? '; if you recorded it since, give the modelHash of that revision and write again'
    : '; if you recorded it since, rebind the graph to that revision (life_narrative_rebind, or graph on life_events_record) and write again';
  // What cannot be linked is left out and named; the passage is written.
  const leftOut = elsewhere ? [`document ${input.document.id}: ${place === elsewhere ? `${place} is a document of its own` : `part ${place} lies in the document ${elsewhere}`}, so the passages were written there. To write into ${input.document.id}, ${place === part.id ? 'give the part an id that is not in use' : `leave part.within out, or name a part of ${input.document.id} in it`}.`] : [];

  // Ids first, so after may name a passage of this call.
  const existingChildren = childEdges(part.id).map(targetId).filter(Boolean);
  let serial = existingChildren.length;
  const callIds = new Set();
  const entries = input.passages.map((passage, index) => {
    let passageId = passage.id;
    if (!passageId) {
      do { serial += 1; passageId = `${part.id}.p${serial}`; } while (nodes.has(passageId) || callIds.has(passageId));
    }
    const where = `passages[${index}] (${passageId})`;
    if (nodes.has(passageId)) throw new Error(`${where}: the graph already has ${passageId}; give a new id, or change that passage with life_narrative_edit (replace_text).`);
    if (callIds.has(passageId)) throw new Error(`${where}: this call gives ${passageId} twice; give each passage its own id.`);
    callIds.add(passageId);
    if (!passage.text.trim()) throw new Error(`${where}: the text is empty; give the passage its text.`);
    return { ...passage, id: passageId, index, where };
  });

  // Each passage's node and links.
  const personOf = personFinder(mm);
  for (const entry of entries) {
    const { where } = entry;
    const named = [...new Set(entry.tells ?? [])];
    const tells = named.filter((eventId) => events.has(eventId));
    const unknown = named.filter((eventId) => !events.has(eventId));
    // A passage needs an Event it tells or a reason it tells none: with neither it is refused, as the service would.
    if (!tells.length && !entry.noLinkReason) {
      if (unknown.length) throw new Error(`${where}: tells names ${unknown.join(', ')}, which ${unknown.length === 1 ? 'is not an Event' : 'are not Events'} of the model this graph is bound to${bound}, and it tells no other: record ${unknown.length === 1 ? 'it' : 'them'} with life_events_record${rebindHint}, or give noLinkReason.`);
      throw new Error(`${where}: it tells no Event. Give tells (the Events it renders), or noLinkReason (why it tells none, such as an argument, a reflection or a summary), so the graph knows what the text depends on.`);
    }
    for (const eventId of unknown) leftOut.push(`${where}: tells names ${eventId}, which is not an Event of the model this graph is bound to${bound}: left out. Record it with life_events_record, then link the passage to it with life_narrative_edit (replace_text with renders, and accessScopes that show the whole graph, such as ["author"]).`);
    let reason = entry.noLinkReason;
    if (tells.length && reason) { leftOut.push(`${where}: noLinkReason left out, since it tells ${tells.join(', ')}: a reason is for a passage that tells no Event.`); reason = undefined; }
    const people = [];
    for (const name of new Set(entry.people ?? [])) {
      const personId = personOf(name);
      if (personId) { if (!people.includes(personId)) people.push(personId); } else leftOut.push(`${where}: people names ${name}, which is not a referent of the model this graph is bound to${bound}: left out. Record them with life_people_record; later passages can name them.`);
    }
    const linked = [];
    for (const processId of new Set(entry.processes ?? [])) {
      if (processes.has(processId)) linked.push(processId); else leftOut.push(`${where}: processes names ${processId}, which is not a process of the model this graph is bound to${bound}: left out. Open it with life_values_record; later passages can name it.`);
    }
    const inspiredBy = [];
    for (const noteId of new Set(entry.inspiredBy ?? [])) {
      if (nodes.has(noteId) && !callIds.has(noteId)) inspiredBy.push(noteId); else leftOut.push(`${where}: inspiredBy names ${noteId}, which is not a node of the graph: left out. Give the id of a note (life_understanding_record returns it).`);
    }
    Object.assign(entry, { tells, people, processes: linked, inspiredBy, noLinkReason: reason });
    const node = { id: entry.id, node_type: 'document.passage', role: 'story_passage', text: entry.text, epistemic_status: 'authored_passage', evidence_type: evidence,
      holder: input.holder, subject: part.id, authority, uncertainty: { kind: 'unknown' }, access_scopes: [...scopes], render: 'include', training: 'exclude',
      provenance: [...provenance, ...(modelHash ? [`${MODEL_MARK}${modelHash}`] : []), ...(reason ? [noEventLinkDeclaration(entry.text, reason, input.holder)] : [])],
      ...(entry.worldTime === undefined ? {} : { value_time: entry.worldTime }) };
    graph.nodes.push(node); nodes.set(node.id, node);
    const link = (suffix, target, family, relation) => addEdge({ id: `${entry.id}.${suffix}`, source: endpoint(entry.id), target, family, relation, access_scopes: [...scopes], provenance });
    tells.forEach((eventId, index) => link(`tells.${index}`, { kind: 'anchor', anchor_kind: 'event', anchor_id: eventId }, 'grounding', 'renders'));
    people.forEach((personId, index) => link(`people.${index}`, { kind: 'anchor', anchor_kind: 'referent', anchor_id: personId }, 'grounding', 'about'));
    linked.forEach((processId, index) => link(`processes.${index}`, { kind: 'anchor', anchor_kind: 'process', anchor_id: processId }, 'grounding', 'about'));
    inspiredBy.forEach((noteId, index) => link(`inspired.${index}`, endpoint(noteId), 'semantic', 'inspired_by'));
  }

  // Where each passage goes: after the one it names, by default after the one before it in this call, the first at the end.
  // What a split passage became lies in its hidden original: a passage that follows one of those goes in there with them.
  const held = new Map([[part.id, existingChildren]]);
  for (const siblings of held.values()) {
    for (const nodeId of siblings) {
      const node = nodes.get(nodeId);
      if (node?.node_type === 'document.passage' && node.render === 'exclude') held.set(nodeId, childEdges(nodeId).map(targetId).filter(Boolean));
    }
  }
  const orders = new Map([...held].map(([parentId, siblings]) => [parentId, [...siblings]]));
  const parentIds = new Map();
  let previous = null;
  for (const entry of entries) {
    const anchor = entry.after ?? previous;
    const parentId = anchor === null ? part.id : [...orders.keys()].find((nodeId) => orders.get(nodeId).includes(anchor));
    if (!parentId) {
      throw new Error(`${entry.where}: after names ${entry.after}, which is not ${callIds.has(entry.after) ? 'a passage written before it in this call' : `in part ${part.id}`}: name a passage of that part, or leave after out to write at the end.`);
    }
    const order = orders.get(parentId);
    if (anchor === null) order.push(entry.id);
    else order.splice(order.indexOf(anchor) + 1, 0, entry.id);
    parentIds.set(entry.id, parentId);
    previous = entry.id;
  }
  const touched = [...held].filter(([parentId, siblings]) => orders.get(parentId).length > siblings.length)
    .map(([parentId, siblings]) => ({ siblings, order: orders.get(parentId), first: nextOrder(parentId), edges: childEdges(parentId) }));
  const placements = new Map(touched.flatMap(({ edges }) => edges).map((edge) => [targetId(edge), edge]));
  for (const entry of entries) {
    addEdge({ id: `${entry.id}.placement`, source: endpoint(parentIds.get(entry.id)), target: endpoint(entry.id), family: 'structural', relation: 'contains', order: 0,
      access_scopes: [...scopes], provenance });
    placements.set(entry.id, graph.edges.at(-1));
  }
  // Appended passages follow the part's last order; an insertion numbers the part's children afresh.
  for (const { siblings, order, first } of touched) {
    const appended = siblings.every((nodeId, index) => nodeId === order[index]);
    order.forEach((nodeId, index) => {
      const edge = placements.get(nodeId);
      const value = appended ? (callIds.has(nodeId) ? first + index - siblings.length : edge.order) : index;
      if (edge.order !== value) edge.order = value;
    });
  }
  const inserted = existingChildren.some((nodeId, index) => nodeId !== orders.get(part.id)[index]) || touched.some(({ siblings }) => siblings !== existingChildren);

  graph.revision = { number: definition.revision.number + 1, previous_graph_hash: graphHash,
    reason: input.reason ?? clip(`Write ${entries.length} passage(s) into ${part.id}.`, 4_000), provenance: [MARKER] };
  return { successor: graph, entries, leftOut, part: { id: part.id, created: createdPart }, ...(createdDocument || elsewhere ? { documentId } : {}), inserted };
}

// A long scene can legitimately draw on one thought. Ask once about the
// stretch, only when all four sets of links repeat. Never prescribe a count.
export function passagePointers(entries, { author = false, words = 0 } = {}) {
  const links = entry => JSON.stringify(['tells', 'people', 'processes', 'inspiredBy'].map(key => [...(entry[key] ?? [])].sort()));
  if (author && words > LONG_PASSAGE_WORDS && entries.length > 1 && entries[0].inspiredBy?.length) {
    const first = links(entries[0]);
    if (entries.every(entry => links(entry) === first)) {
      return [`All ${entries.length} passages have the same links. If a discovery or a change of view belongs to one moment, link that passage to its Event and thought (tells, inspiredBy). Keep shared links where they fit.`];
    }
  }
  return entries.filter((entry) => !(entry.tells ?? []).length && !(entry.people ?? []).length && !(entry.processes ?? []).length && !(entry.inspiredBy ?? []).length)
    .slice(0, POINTERS).map((entry) => `${entry.id} tells no Event and names no one: what in the model does it show?`);
}

// eventsChange names an Event by its place in the call; the reply names it by its id.
const byEventId = (message, ids) => String(message).replace(/events\[(\d+)\] (?:\(([^)]*)\)|"[^"]*")/gu, (match, index, eventId) => eventId ?? ids[Number(index)] ?? match);

// What the passages changed, as one model change. Each change and conclusion is checked on its own, so one that cannot
// be written is left out and named while the rest are recorded, by the code of life_events_record. Each Event told stays
// as it was but for the processes it now names: its text, interval and place are untouched.
export function passageModelChange(model, input, entries) {
  const mm = model?.meaning_model ?? {};
  const events = new Map((mm.events ?? []).map((event) => [event.id, event]));
  const personOf = personFinder(mm);
  // Without context roots eventsChange places nothing: an Event recorded again here keeps where it lies.
  const neutral = model?.meaning_model ? { ...model, meaning_model: { ...mm, context_roots: [] } } : model;
  const leftOut = [];
  const groups = new Map();
  const group = (eventId) => { if (!groups.has(eventId)) groups.set(eventId, { moves: [], concluded: [] }); return groups.get(eventId); };
  const recordOf = (eventId, moves) => { const event = events.get(eventId);
    return { id: eventId, label: clip(event.boundary ?? event.description ?? eventId, 200), start: event.interval?.start, end: event.interval?.end, ...(moves ? { moves } : {}) }; };
  const callFor = (pending = null) => {
    const byEvent = new Map([...groups].filter(([, item]) => item.moves.length).map(([eventId, item]) => [eventId, [...item.moves]]));
    if (pending) byEvent.set(pending.eventId, [...(byEvent.get(pending.eventId) ?? []), pending.move]);
    const ids = [...byEvent.keys()];
    return { ids, call: { holder: input.holder, events: ids.map((eventId) => recordOf(eventId, byEvent.get(eventId))) } };
  };
  const eventFor = (entry, named, at) => {
    const eventId = named ?? entry.tells?.[0];
    if (!eventId) { leftOut.push(`${at}: left out, since the passage tells no Event of the model: give it tells, or record this with life_events_record.`); return null; }
    if (!events.has(eventId)) { leftOut.push(`${at}: event names ${eventId}, which is not an Event of the model this graph is bound to: left out. Record it with life_events_record.`); return null; }
    return eventId;
  };
  for (const entry of entries) {
    for (const [index, change] of (entry.changes ?? []).entries()) {
      const at = `${entry.where} changes[${index}] (${change.process})`;
      const eventId = eventFor(entry, change.event, at);
      if (!eventId) continue;
      const { start, end } = events.get(eventId).interval ?? {};
      if (!(Number.isFinite(start) && Number.isFinite(end) && end > start)) {
        leftOut.push(`${at}: ${eventId} has no length (${start} to ${end}), so it has no before and after: left out. Give it an end after its start with life_events_record, with this change in moves.`);
        continue;
      }
      const move = { process: change.process, after: change.after, ...(change.before === undefined ? {} : { before: change.before }), note: change.note ?? `moved by ${eventId}, told in ${entry.id}` };
      const { ids, call } = callFor({ eventId, move });
      try { eventsChange(neutral, call); } catch (error) { leftOut.push(`${at}: left out: ${byEventId(error.message, ids)}`); continue; }
      group(eventId).moves.push(move);
    }
    for (const [index, item] of (entry.concluded ?? []).entries()) {
      const at = `${entry.where} concluded[${index}]`;
      const who = personOf(item.who);
      if (!who) { leftOut.push(`${at}: names ${item.who}, which is not a referent of the model: left out. A conclusion is held by a person the model has: record them with life_people_record, then the conclusion with life_events_record (concluded).`); continue; }
      const eventId = eventFor(entry, item.event, at);
      if (eventId) group(eventId).concluded.push({ who, text: item.text });
    }
  }
  const { ids, call } = callFor();
  let change = null;
  const changed = [];
  if (ids.length) {
    const reason = clip(`What the passages of ${input.part.id} changed: ${ids.join(', ')}.`, 4_000);
    const made = eventsChange(neutral, { ...call, reason }).change;
    const upsertEvents = (made.upsert.events ?? []).filter((record) => record.process_ids.some((processId) => !(events.get(record.id).process_ids ?? []).includes(processId)))
      .map((record) => ({ ...structuredClone(events.get(record.id)), process_ids: record.process_ids }));
    // A prior observation can need just the Event link, or already have it.
    const upsert = {};
    if (upsertEvents.length) upsert.events = upsertEvents;
    if (made.upsert.value_series?.length) upsert.value_series = made.upsert.value_series;
    // An initial value copied from a date given again here follows it.
    if (made.upsert.processes?.length) upsert.processes = made.upsert.processes;
    if (upsert.events || upsert.value_series) change = { reason, provenance: ['life_passage_write'], upsert };
    for (const [eventId, item] of groups) for (const move of item.moves) changed.push({ processId: move.process, eventId });
  }
  const notes = conclusionNotes([...groups].filter(([, item]) => item.concluded.length).map(([eventId, item]) => ({ ...recordOf(eventId), concluded: item.concluded })), input);
  return { change, notes, changed, leftOut };
}

const fmt = (n) => (Number.isFinite(n) ? String(Math.round(n * 100) / 100) : String(n));
const readingText = (point) => (point.state !== undefined ? point.state : fmt(point.value));
// The moment a passage tells: its worldTime, or the end of the latest Event it tells.
const momentOf = (events, entry) => (Number.isFinite(entry.worldTime) ? entry.worldTime
  : Math.max(-Infinity, ...(entry.tells ?? []).map((eventId) => events.get(eventId)?.interval).filter(Boolean).map((interval) => interval.end ?? interval.start).filter(Number.isFinite)));

// The Events that the passages of a graph tell. The links that a split or merged passage keeps beside its old text tell
// nothing any more.
const eventsTold = (definition) => {
  const old = new Set((definition?.nodes ?? []).filter((node) => node.node_type === 'document.passage' && node.render === 'exclude').map((node) => node.id));
  return (definition?.edges ?? []).filter((edge) => edge.relation === 'renders' && edge.target?.kind === 'anchor' && edge.target.anchor_kind === 'event' && !old.has(sourceId(edge)))
    .map((edge) => edge.target.anchor_id);
};

// The world at the moment just written, in a few lines of plain text: where the people of the passages stand then, the
// Events nearby that no passage tells yet, and how far the text has run since the model last changed. A view, not a
// list of what is missing, with one exception: a person written at a moment that no reading of theirs covers.
export function passageWorld(model, definition, entries, { changed = [], holder = null, modelChanged = false, boundModelHash = null } = {}) {
  const mm = model?.meaning_model;
  if (!mm) return [];
  const events = new Map((mm.events ?? []).map((event) => [event.id, event]));
  const personOf = personFinder(mm);
  const moments = entries.map((entry) => momentOf(events, entry));
  const latest = Math.max(-Infinity, ...moments);
  const lines = [];

  // The people of the passages, each at the latest moment told of them.
  const people = new Map();
  const add = (who, t) => { if (who && Number.isFinite(t)) people.set(who, Math.max(people.get(who) ?? -Infinity, t)); };
  entries.forEach((entry, index) => {
    const t = Number.isFinite(moments[index]) ? moments[index] : latest;
    for (const who of entry.people ?? []) add(personOf(who), t);
    for (const item of entry.concluded ?? []) add(personOf(item.who), t);
    for (const item of entry.changes ?? []) for (const who of processSubjects(model, item.process)) add(personOf(who), t);
  });
  const draws = readDraws(definition);
  const changedNow = new Set(changed.map((item) => item.processId));
  let index = null;
  let cutsById = null;
  for (const [who, t] of [...people].slice(0, 4)) {
    const state = personStateAt(model, who, t, { draws });
    let values = state.values ?? [];
    if (state.valuesOmitted) { index ??= indexModel(model); values = processValuesAt(model, index, readPerson(index, who), t, 1_000).values; }
    const base = String(who).replace(/^referent\./u, '');
    const short = (processId) => (processId.startsWith(`${base}.`) ? processId.slice(base.length + 1) : processId);
    // Their own processes: one an Event of theirs carries but that is about someone else is that person's to show.
    const recorded = values.filter((item) => processSubjects(model, item.processId).includes(who)).map((item) => {
      const accounts = accountsThen(item);
      const pick = accounts.find((entry) => entry.holder === holder) ?? [...accounts].sort((a, b) => (b.held?.at ?? -Infinity) - (a.held?.at ?? -Infinity))[0];
      return pick && (pick.held || pick.next) ? { processId: item.processId, held: pick.held, next: pick.next } : null;
    }).filter(Boolean);
    // Of what is missing the view says one thing: a person written at a moment that none of their readings covers was
    // written from an older state, or from none. The reading that would cover it is the next thing to record.
    // A reading of how they speak or decide, or of their health, says nothing of what they want or fear: only the
    // families the least a life needs is made of count here (people-check.mjs).
    cutsById ??= new Map((mm.normalized_cuts ?? []).map((cut) => [cut.id, cut]));
    const readings = (state.latest ?? []).filter((item) => cutFamily(cutsById.get(item.cutId)) !== null);
    const lastRead = readings.slice().sort((x, y) => y.until - x.until)[0];
    const unread = readings.some((item) => item.covers) ? ''
      : `; no reading of what they want, fear and feel covers this moment${lastRead ? ` (the latest ends at ${fmt(lastRead.until)})` : ''}: life_series_record`;
    if (!recorded.length) { lines.push(`${who} at ${fmt(t)}: nothing recorded yet of where they stand${unread}`); continue; }
    // What this call changed first, then what has a value coming next, then the latest held.
    recorded.sort((a, b) => (changedNow.has(b.processId) - changedNow.has(a.processId)) || (Boolean(b.next) - Boolean(a.next))
      || ((b.held?.at ?? -Infinity) - (a.held?.at ?? -Infinity)) || a.processId.localeCompare(b.processId));
    const parts = recorded.slice(0, 3).map(({ processId, held, next }) => `${short(processId)} ${held ? `${readingText(held)} ${heldSince(held, fmt)}${next ? `, ${readingText(next)} by ${fmt(next.at)}` : ''}` : `${readingText(next)} from ${fmt(next.at)}`}`);
    const open = (state.undecided ?? []).find((item) => item.at === null || item.at >= t);
    lines.push(`${who} at ${fmt(t)}: ${parts.join('; ')}${open ? `; undecided: ${clip(open.question, 80)}${Number.isFinite(open.at) ? ` (${fmt(open.at)})` : ''}` : ''}${unread}`);
  }

  // Events near the moments told that no passage of the graph tells yet, the most consequential first.
  const starts = entries.flatMap((entry, at) => [...(entry.tells ?? []).map((eventId) => events.get(eventId)?.interval?.start), Number.isFinite(entry.worldTime) ? entry.worldTime : moments[at]]).filter(Number.isFinite);
  const lo = Math.min(Infinity, ...starts); const hi = latest;
  if (Number.isFinite(lo) && Number.isFinite(hi)) {
    const told = new Set(eventsTold(definition));
    const roots = new Set((mm.context_roots ?? []).map((root) => root.event_id));
    const lives = new Set((mm.referents ?? []).map((referent) => referent.lifecycle_event_id).filter(Boolean));
    const world = [...roots].map((eventId) => events.get(eventId)?.interval).find((interval) => Number.isFinite(interval?.start) && Number.isFinite(interval?.end));
    const reach = Math.max(hi - lo, world ? (world.end - world.start) / 50 : 0);
    const ranks = importanceRanks(mm);
    const nearby = [...events.values()].filter((event) => {
      const start = event.interval?.start; const end = event.interval?.end ?? start;
      if (!Number.isFinite(start) || told.has(event.id) || roots.has(event.id) || lives.has(event.id) || /\.is\.[a-z0-9_-]+$/u.test(event.id)) return false;
      // An Event that holds the whole moment told, as an era or a life does, is where the text already is.
      if (start <= lo && end >= hi) return false;
      return start <= hi + reach && end >= lo - reach;
    });
    const order = (a, b) => ((ranks.get(a.id) ?? Infinity) - (ranks.get(b.id) ?? Infinity)) || ((b.process_ids?.length ?? 0) - (a.process_ids?.length ?? 0))
      || (Math.abs(a.interval.start - hi) - Math.abs(b.interval.start - hi)) || a.id.localeCompare(b.id);
    const show = (list) => [...list].sort(order).slice(0, 3).sort((a, b) => a.interval.start - b.interval.start).map((event) => `${event.id} (${fmt(event.interval.start)})`).join(', ');
    const behind = nearby.filter((event) => event.interval.start <= hi);
    const ahead = nearby.filter((event) => event.interval.start > hi);
    if (behind.length) lines.push(`untold nearby: ${show(behind)}`);
    if (ahead.length) lines.push(`untold just ahead: ${show(ahead)}`);
  }

  // How far the text has run since the model it is bound to last changed.
  if (!modelChanged && boundModelHash) {
    const count = (definition?.nodes ?? []).filter((node) => node.node_type === 'document.passage' && node.render !== 'exclude' && (node.provenance ?? []).includes(`${MODEL_MARK}${boundModelHash}`)).length;
    if (count > entries.length) lines.push(`${count} passages written since the model last changed`);
  }
  // Four people, two lines of Events and the run of the text make seven: the Events ahead give way.
  if (lines.length > 6) lines.splice(lines.findIndex((line) => line.startsWith('untold just ahead')), 1);
  return lines;
}

const LEFT_OUT = 10;
const scopesOf = (input) => { const given = [...new Set(input.accessScopes)].sort(); return given.length ? given : [DEFAULT_SCOPE]; };
const boundHashOf = (view) => view.graph?.source?.model_hash ?? view.graph?.source_snapshot?.model_hash ?? view.source_snapshot?.model_hash ?? null;

// With an author enabled (the storytelling add-on), a document's text is written by someone: no text is written until
// that author is recorded, and each reply shows them beside the people of the passages.
const noAuthor = (rootId, graphHash) => `No one is recorded as the author of ${rootId}, so no text is written yet: with the storytelling add-on a book comes out of a life, its author's, and every passage is held against that life. First model the author as a whole person, as detailed as any character, in a life model of their own; record the voice that life produces (life_story_author_record, kind author_model); then record the author_reader stage (life_story_world_record, storyRootId ${rootId}, graphHash ${graphHash}): who they are, why they write this now, and what they are figuring out by writing it. Then send the passages again.`;
const authorLine = (author, life = null) => `author ${author.name} (${author.personId}): why this story: ${clip(author.whyThisStory, 140)}; figuring out: ${clip(author.figuringOut, 140)}${author.writing ? `; writing: ${clip(author.writing, 90)}` : ''}${Number.isFinite(life?.open) ? `; their life has ${life.open} open question${life.open === 1 ? '' : 's'} (life_model_questions, modelHash ${life.modelHash})` : ''}`;
// A recorded author is not yet a life. The text also waits until the author is a whole person: they are measured in
// the life model their record names, by the least every person in a story must have (people-check.mjs), and every
// reply says how many questions that life still leaves open, so the author stays in front of the writer at each write
// and not only when they are recorded. A life model that cannot be read here, or that does not hold the person, holds
// nothing back: life_story_world_record checks both when the author is recorded.
async function authorLife(service, author) {
  if (!author?.lifeModelHash) return null;
  const model = (await service.inspectModel({ modelHash: author.lifeModelHash, includeDefinition: true }).catch(() => null))?.model;
  const gaps = model ? personGapsIn(model, author.personId) : null;
  if (!gaps) return null;
  let open = null;
  try { open = modelQuestions(model, { people: [{ id: author.personId, name: author.name, principal: true }], limit: 500 }).total; } catch { open = null; }
  return { modelHash: author.lifeModelHash, modelId: model.id ?? null, gaps, open };
}
const thinAuthor = (author, rootId, life) => `${author.name} is recorded as the author of ${rootId}, but their life is not yet a whole life, so no text is written yet: ${personGapParts(life.gaps).join('; ')}. Every passage is held against the author's life, which is to be as detailed as any character's. Deepen it in the author's own life model (${life.modelHash}) with life_values_record, life_events_record and life_series_record, record the author_reader stage again with the new lifeModelHash (life_story_world_record), then send the passages again.`;
// The story is a consequence of the model: with the add-on on, its text waits for a route, and the route goes through
// the model's largest jumps (life_story_world_record refuses a route that renders none of them without saying why).
const noRoute = (rootId, graphHash) => `No route is recorded for ${rootId}, so no text is written yet: with the storytelling add-on a story is a consequence of the model, not a plan the model is made to fit. Look at what the processes do: where what a person wants, expects or feels shifts most, which shocks change the most, which decisions are least certain, where two people read one Event most differently. Then record the route through those jumps (life_story_world_record, stage route, storyRootId ${rootId}, graphHash ${graphHash}): the parts, the Events each renders and what is different at its end. It names the jumps a route leaves out. Then send the passages again.`;
const renderedEvents = (model, eventIds) => { const index = indexModel(model); return new Set(eventIds.flatMap((eventId) => [eventId, ...eventDescendants(index, eventId)])); };
// Where the text stands for the checklist's hold (checklist-hold.mjs): the model its newest stretch began against,
// and whether that stretch began without a division, or with nothing added to the tree but lives. `at` is a model
// already in hand.
async function stretchState(service, definition, at) {
  const stretches = await textStretches(service, definition);
  const load = async (hash) => (!hash ? null : hash === at.modelHash ? at.model
    : (await service.inspectModel({ modelHash: hash, includeDefinition: true }).catch(() => null))?.model ?? null);
  const then = await load(stretches.newest);
  const made = then ? additionsSince(then, await load(stretches.before)) : null;
  return { then, stretches, lastWithoutDivision: made ? withoutDivision(made) : false, lastWithoutWorld: made ? withoutWorld(made) : false };
}

const rootOf = (definition, nodeId) => {
  const parents = new Map(definition.edges.filter((edge) => edge.relation === 'contains' && sourceId(edge) && targetId(edge)).map((edge) => [targetId(edge), sourceId(edge)]));
  let at = nodeId;
  for (let step = 0; step < 4_096 && parents.has(at); step += 1) at = parents.get(at);
  return at;
};

// The line of a passage reply that keeps the numbers in front of the writer: of the model's largest jumps no passage
// tells yet, the largest, and with it the largest of the other family, so a collision of plain numbers is seen beside
// a jump read from Cuts where the model has both.
export function untoldJumpsLine(untold) {
  if (!untold.length) return null;
  const numbered = (jump) => NUMBER_KINDS.includes(jump.kind);
  const shown = [untold[0], untold.slice(1).find((jump) => numbered(jump) !== numbered(untold[0])) ?? untold[1]].filter(Boolean).sort((a, b) => b.size - a.size);
  return `the model's largest jumps no passage tells yet: ${shown.map((jump) => clip(jump.what, 170)).join(' ')}`;
}

// Untold jumps relevant to the story being written: drops jumps already rendered by a passage, drops Event-less
// collisions whose stretch ended before the story's current horizon (so pre-story backdrop cannot squat on every
// chapter's reply), and prefers jumps within or ahead of the story's start over earlier backstory.
export function selectUntoldJumps(model, { told = new Set(), routeEventIds = [], currentTimes = [], draws = null } = {}) {
  const index = indexModel(model);
  const starts = [...routeEventIds, ...told].map((id) => index.events.get(id)?.interval?.start).filter(Number.isFinite);
  const storyStart = starts.length ? Math.min(...starts) : -Infinity;
  const written = currentTimes.filter(Number.isFinite);
  const currentStart = written.length ? Math.min(...written) : -Infinity;
  const horizon = Number.isFinite(storyStart) || Number.isFinite(currentStart) ? Math.max(storyStart, currentStart) : -Infinity;
  const raw = modelJumps(model, { limit: Infinity, draws }).jumps.filter((jump) => {
    if (jump.eventIds.some((eventId) => told.has(eventId))) return false;
    if (!jump.eventIds.length && Number.isFinite(jump.at?.[1])) {
      if (jump.at[1] < horizon) return false;
      if (Number.isFinite(storyStart) && jump.at[1] <= storyStart && jump.at[0] < storyStart) return false;
    }
    return true;
  });
  if (!Number.isFinite(storyStart)) return raw;
  const inStory = raw.filter((jump) => !Number.isFinite(jump.at?.[1]) || jump.at[1] >= storyStart);
  return inStory.length ? inStory : raw;
}

// A document started in a graph that already exists, such as the one that holds the writer's notes, so that notes and
// text stay in one graph: its root is added and nothing else. A document that is there already is left as it is.
async function startDocument(service, { graphHash, document, holder }, accessScopes, requestId) {
  const prior = service.narrativeRevisionReceipt?.(requestId) ?? null;
  const head = prior ? { graphHash: prior.previousGraphHash } : await resolveAppendHead(service, graphHash, requestId);
  const view = await service.queryNarrativeGraph({ graphHash: head.graphHash, expectedGraphHash: head.graphHash, mode: 'full', includeContent: true, accessScopes });
  const definition = definitionFromCompleteView(view, 'life_passage_write');
  const modelHash = boundHashOf(view);
  const existing = definition.nodes.find((node) => node.id === document.id);
  if (existing && existing.role !== 'document_root') throw new Error(`document.id ${document.id} is a ${existing.node_type} node, not a document root; give a new id or the id of a document root.`);
  if (existing) return { graphHash: head.graphHash, modelHash, definition, created: false };
  const successor = structuredClone(definition);
  successor.nodes.push(documentRoot(document, holder)); successor.roots = [...successor.roots, document.id];
  successor.revision = { number: definition.revision.number + 1, previous_graph_hash: head.graphHash,
    reason: clip(`Start the document ${document.title}.`, 4_000), provenance: [MARKER] };
  const stored = await service.reviseNarrativeGraphByDelta({ requestId, previousGraphHash: head.graphHash,
    delta: narrativeDefinitionDelta(definition, successor), accessScopes, preserveSourceSnapshot: true });
  return { graphHash: stored.graphHash, modelHash, definition: successor, created: true };
}

export function writePassages(service, raw, options) {
  return inTurn(service, raw?.graphHash, () => storePassages(service, raw, options));
}

async function storePassages(service, raw, { authorOf = null, routeOf = null } = {}) {
  const input = passageWriteSchema.parse(raw);
  const accessScopes = scopesOf(input);
  // A new graph for this model: its document root, then the passages as its first revision.
  const opening = input.modelHash ? {
    schema: 'life-sim-rust-narrative-graph/v1', id: `document.${digest([input.document.id, input.modelHash], 24)}`,
    revision: { number: 0, reason: clip(`Start the document ${input.document.title}.`, 4_000), provenance: [MARKER] },
    source: { kind: 'model', model_hash: input.modelHash }, roots: [input.document.id], nodes: [documentRoot(input.document, input.holder)], edges: [] } : null;
  const start = () => service.registerNarrativeGraph({ requestId: `${input.requestId}:graph`, narrativeGraph: opening });
  // No passages: the document is started and nothing else, so its author can be recorded before its text.
  if (!input.passages.length) {
    // With graphHash the document is started in that graph, beside whatever it already holds.
    const here = opening ? { graphHash: (await start()).graphHash, modelHash: input.modelHash, definition: null, created: true }
      : await startDocument(service, input, accessScopes, input.requestId);
    const author = authorOf && here.definition ? authorOf(here.definition, input.document.id) : null;
    const life = author ? await authorLife(service, author) : null;
    const route = routeOf && here.definition ? routeOf(here.definition, input.document.id) : null;
    return { graphHash: here.graphHash, ...(here.modelHash ? { modelHash: here.modelHash } : {}), document: input.document.id, started: here.created,
      ...(authorOf ? { author: author ? authorLine(author, life) : `none recorded yet. ${noAuthor(input.document.id, here.graphHash).replace(/^.*?: with the storytelling add-on /u, 'With the storytelling add-on ').replace(/ Then send the passages again\.$/u, '')}` } : {}),
      ...(routeOf ? { route: route ? `recorded: ${route.parts.length} part(s).` : `none recorded yet. ${noRoute(input.document.id, here.graphHash).replace(/^.*?: with the storytelling add-on /u, 'With the storytelling add-on ').replace(/ Then send the passages again\.$/u, ' Then write the passages.')}` } : {}) };
  }
  // A retry starts from the revision its first attempt read: the graph before its rebind, its notes or its passages.
  // Otherwise from the newest head of the graph.
  const prior = service.narrativeRevisionReceipt?.(`${input.requestId}:rebind`) ?? service.narrativeBatchReceipt?.(`${input.requestId}:notes`)
    ?? service.narrativeRevisionReceipt?.(input.requestId) ?? null;
  // A new graph is stored once nothing refuses its first passages: until then they are held against what it will be.
  const unstored = Boolean(opening && !prior);
  if (opening && prior) await start();
  let head = prior ? { graphHash: prior.previousGraphHash, advancedFrom: null }
    : unstored ? { graphHash: null, advancedFrom: null } : await resolveAppendHead(service, input.graphHash, input.requestId);
  const read = async (graphHash) => {
    const view = await service.queryNarrativeGraph({ graphHash, expectedGraphHash: graphHash, mode: 'full', includeContent: true, accessScopes });
    const definition = definitionFromCompleteView(view, 'life_passage_write');
    const modelHash = boundHashOf(view);
    return { definition, modelHash, model: modelHash ? (await service.inspectModel({ modelHash, includeDefinition: true })).model : null };
  };
  let base = unstored ? { definition: opening, modelHash: input.modelHash, model: (await service.inspectModel({ modelHash: input.modelHash, includeDefinition: true })).model }
    : await read(head.graphHash);
  // The model the text is written against: the newest revision on the line of the one the graph is bound to. A retry
  // takes the revision its first attempt took, so it repeats that attempt and writes nothing new.
  let against = base.modelHash; let branched = [];
  if (base.modelHash) {
    const firstModel = await service.modelRevisionReceipt?.(`${input.requestId}:model`) ?? null;
    const firstRebind = service.narrativeRevisionReceipt?.(`${input.requestId}:rebind`) ?? null;
    if (firstModel?.previousModelHash) against = firstModel.previousModelHash;
    else if (firstRebind?.sourceModelHash) against = firstRebind.sourceModelHash;
    else if (!prior) {
      const heads = await modelHeadsAfter(service, base.modelHash).catch(() => []);
      if (heads.length === 1) against = heads[0].modelHash;
      else branched = heads.map((item) => item.modelHash);
    }
  }
  const behind = against !== base.modelHash;
  const world = behind ? { modelHash: against, model: (await service.inspectModel({ modelHash: against, includeDefinition: true })).model } : base;
  // Every refusal comes before anything is written.
  let dry = passageWriteSuccessor(base.definition, world.model, input, { graphHash: head.graphHash, modelHash: world.modelHash });
  // A text that waits for its author or its route, in a graph where its document is not started yet: the document is
  // started there, so that what the refusal asks for can be recorded against it, in this same graph.
  const startedFor = async (rootId) => {
    if (unstored) return (await start()).graphHash;
    if (!input.document || input.document.id !== rootId || base.definition.nodes.some((node) => node.id === rootId)) return head.graphHash;
    try {
      return (await startDocument(service, { graphHash: head.graphHash, document: input.document, holder: input.holder }, accessScopes, `${input.requestId}:document`)).graphHash;
    } catch { return head.graphHash; }
  };
  let author = null; let life = null;
  if (authorOf) {
    const rootId = rootOf(dry.successor, input.part.id);
    author = authorOf(base.definition, rootId);
    if (!author) throw new Error(noAuthor(rootId, await startedFor(rootId)));
    life = await authorLife(service, author);
    if (life && !life.gaps.complete) throw new Error(thinAuthor(author, rootId, life));
  }
  let route = null;
  if (routeOf) {
    const rootId = rootOf(dry.successor, input.part.id);
    route = routeOf(base.definition, rootId);
    if (!route) throw new Error(noRoute(rootId, await startedFor(rootId)));
  }
  // Text is counted in stretches of work (work-stretch.mjs), whatever parts it has. The first passages of a text, and
  // the passages that begin each new stretch, wait for the model's own checklist (checklist-hold.mjs): its questions
  // answered with additions to the model since the newest stretch began. It is judged on the model as it stands
  // before this write, so what these passages carry into it is not that addition. They wait as well for the review of
  // areas (areas.mjs): the first for every area answered once, each later stretch for one area answered since the
  // newest began. With an author they wait for a thought of the author's that one of them draws on
  // (author-thought.mjs). One refusal names all of it. One call writes CALL_WORDS at most, so that no call passes a
  // stretch by its size.
  //
  // A text that was here before this round began changes only once the round has started with the review
  // (round-hold.mjs).
  if (world.model && dry.entries.length) {
    const wait = await textRoundWait(service, { definition: base.definition, model: world.model });
    if (wait) throw new Error(wait);
    const incoming = dry.entries.reduce((sum, entry) => sum + countProseWords(entry.text), 0);
    if (incoming > CALL_WORDS) {
      throw new Error(`These passages hold ${incoming.toLocaleString('en-US')} words, and one call writes ${CALL_WORDS.toLocaleString('en-US')} at most: send the first of them now and the rest in a call of their own. `
        + `Text is counted in stretches of ${STRETCH_WORDS.toLocaleString('en-US')} words, whatever parts it has, and each new stretch waits for the model's own questions; the reply names them under stretch.`);
    }
    const state = await stretchState(service, base.definition, world);
    if (beginsStretch(state.stretches, incoming)) {
      let questions = { tree: [], why: [] };
      try { questions = checklistLines(world.model); } catch { questions = { tree: [], why: [] }; }
      const thought = author ? missingAuthorThought({ definition: base.definition, entries: dry.entries, model: world.model, author, life }) : null;
      let area = null;
      try {
        area = stretchWait(areasReview(world.model, { view: base.definition, round: roundStart(world.model) }), { first: !state.then, since: state.then?.revision?.number ?? null });
      } catch { area = null; }
      const hold = checklistHold({ model: world.model, then: state.then, words: state.stretches.words, questions, lastWithoutDivision: state.lastWithoutDivision, lastWithoutWorld: state.lastWithoutWorld,
        also: [...(thought ? [thought] : []), ...(area ? [area] : [])] });
      if (hold) throw new Error(hold);
    }
  }
  // Nothing refuses them: the graph is stored, and the passages are built on it as it is read back.
  if (unstored) {
    head = { graphHash: (await start()).graphHash, advancedFrom: null };
    base = await read(head.graphHash);
    dry = passageWriteSuccessor(base.definition, world.model, input, { graphHash: head.graphHash, modelHash: world.modelHash });
  }
  const carries = input.passages.some((passage) => passage.changes?.length || passage.concluded?.length);
  const plan = carries ? passageModelChange(world.model, input, dry.entries) : { change: null, notes: [], changed: [], leftOut: [] };
  const leftOut = [...plan.leftOut];
  const failures = [];
  let graphHash = head.graphHash; let modelHash = world.modelHash; let model = world.model; let revised = false;

  // One model revision for every change, then the graph bound to it.
  if (plan.change) {
    try {
      const { successor } = applyModelChange(world.model, world.modelHash, plan.change);
      modelHash = (await service.reviseModel({ requestId: `${input.requestId}:model`, previousModelHash: world.modelHash, model: successor })).modelHash;
      model = (await service.inspectModel({ modelHash, includeDefinition: true })).model;
      revised = true;
    } catch (error) {
      leftOut.unshift(`changes: none was recorded, since the model refused them: ${clip(error.message, 600)} The passages are written; record the changes with life_events_record (moves).`);
    }
  }
  let rebound = false;
  if (modelHash !== base.modelHash) {
    try {
      graphHash = (await rebindNarrativeGraph(service, { requestId: `${input.requestId}:rebind`, graphHash, modelHash, accessScopes,
        reason: plan.change && revised ? plan.change.reason : 'Bind the graph to the newest revision of its model before writing into it.' })
        .catch((error) => { if (/already bound to this model/u.test(error.message)) return { graphHash }; throw error; })).graphHash;
      rebound = true;
    } catch (error) {
      failures.push({ stage: 'rebind', message: clip(error.message, 600), fix: `${revised ? `The model revision is stored (${modelHash})` : `The model has a newer revision (${modelHash})`}, but the graph was not rebound to it, so the passages are written against ${base.modelHash}: rebind the graph with life_narrative_rebind to ${modelHash}.` });
    }
  }
  // What someone concluded, as notes about the Event and the person.
  let notesWritten = 0;
  const batches = Array.from({ length: Math.ceil(plan.notes.length / NOTES_PER_WRITE) }, (_, index) => plan.notes.slice(index * NOTES_PER_WRITE, (index + 1) * NOTES_PER_WRITE));
  try {
    await storeMissing(batches, async (batch, index) => {
      graphHash = (await recordUnderstanding(service, { graphHash, requestId: index ? `${input.requestId}:notes-${index + 1}` : `${input.requestId}:notes`, accessScopes, holder: input.holder, notes: batch })).graphHash;
      notesWritten += batch.length;
    });
  } catch (error) {
    const missing = plan.notes.length - notesWritten - (error.standing ?? 0);
    failures.push({ stage: 'notes', message: clip(error.message, 600), fix: requestIdTaken(error)
      ? `The conclusions that requestId ${input.requestId} recorded before stand, and ${missing} of this call were not stored: send what is new with life_understanding_record under a new requestId, where a note can supersede the one it corrects.`
      : notesStored(error) ? `The conclusions that requestId ${input.requestId} recorded before stand, and this call added ${addedNow(notesWritten)}: send what is new with life_understanding_record under a new requestId, where a note can supersede the one it corrects.`
      : `${missing} conclusion(s) were not stored: call life_passage_write again with exactly the same input, requestId included, or store them with life_understanding_record (kind interpretation, about event:<id> and referent:<who>).` });
  }

  // Then the passages, on the graph as it now is.
  const recorded = { ...(revised ? { changes: plan.changed.length } : {}), ...(notesWritten ? { conclusions: notesWritten } : {}) };
  let built; let current; let stored;
  try {
    // The dry build stands when nothing was written before the passages and they go against the model it was built on.
    current = graphHash === head.graphHash ? base : await read(graphHash);
    built = graphHash === head.graphHash && !behind ? dry : passageWriteSuccessor(current.definition, current.model, input, { graphHash, modelHash: current.modelHash });
    stored = await service.reviseNarrativeGraphByDelta({ requestId: input.requestId, previousGraphHash: graphHash,
      delta: narrativeDefinitionDelta(current.definition, built.successor), accessScopes, preserveSourceSnapshot: true });
  } catch (error) {
    if (!revised && !notesWritten && !rebound) throw failures.length ? new Error(`${error.message} ${failures.map((failure) => `${failure.fix} (${failure.message})`).join(' ')}`) : error;
    return { graphHash, ...(revised || rebound ? { modelHash } : {}), recorded, partial: true,
      failures: [...failures, { stage: 'passages', message: clip(error.message, 600), fix: requestIdTaken(error)
        ? `The passages that requestId ${input.requestId} wrote before stand, and those of this call were not written: change a stored passage with life_narrative_edit, or write another one with a new requestId.`
        : `${revised ? 'The model revision and the graph before the passages are stored' : notesWritten ? 'The conclusions are stored' : 'The graph is bound to the newest revision of its model'}, but the passages were not: call life_passage_write again with exactly the same input, requestId included; it writes them and repeats nothing.` }] };
  }
  const passages = built.entries.map((entry) => ({ id: entry.id, words: countProseWords(entry.text) }));
  const long = passages.filter((passage) => passage.words > LONG_PASSAGE_WORDS)
    .map((passage) => `${passage.id} is ${passage.words} words, which is long: if more than one thing happens in it, split it (life_narrative_edit splits at blank lines).`);
  // The files, from the graph as it now is: an export that is never sent by the author.
  let saved = null;
  if (input.saveTo) {
    try {
      // A call sent again returns its first receipt, and the text may have gone on since: its newest revision is saved.
      const newest = prior ? (await resolveAppendHead(service, stored.graphHash, `${input.requestId}:save`)).graphHash : stored.graphHash;
      const result = await saveNarrative(service, { graphHash: newest, folder: input.saveTo, accessScopes });
      saved = { files: `${result.saved.length} in ${result.folder}`, ...(result.removed ? { removed: result.removed } : {}), ...(result.kept ? { kept: result.kept } : {}) };
    } catch (error) {
      failures.push({ stage: 'save', message: clip(error.message, 600), fix: 'The passages are written; the files were not. Save them with life_narrative_save (graphHash, folder).' });
    }
  }
  const shown = passageWorld(model, built.successor, built.entries, { changed: revised ? plan.changed : [], holder: input.holder, modelChanged: revised, boundModelHash: current.modelHash });
  const pointers = passagePointers(built.entries, { author: Boolean(author), words: passages.reduce((sum, p) => sum + p.words, 0) });
  // With a route: a passage that tells an Event no part renders is named, and the model's largest jumps that no
  // passage tells yet are shown, so the numbers stay in front of the writer at every write.
  let jumpsLine = null;
  if (route && model?.meaning_model) {
    const routeEventIds = route.parts.flatMap((part) => part.eventIds);
    const inRoute = renderedEvents(model, routeEventIds);
    const outside = built.entries.filter((entry) => (entry.tells ?? []).length && !entry.tells.some((eventId) => inRoute.has(eventId)));
    if (outside.length) pointers.push(`${outside.slice(0, 3).map((entry) => `${entry.id} (${entry.tells.join(', ')})`).join('; ')} ${outside.length === 1 ? 'tells' : 'tell'} Events no part of the route renders. If the story has moved, record the route again (life_story_world_record, stage route), so that it stays a consequence of the model.`);
    const told = renderedEvents(model, eventsTold(built.successor));
    const eventsById = new Map((model.meaning_model.events ?? []).map((event) => [event.id, event]));
    const currentTimes = built.entries.flatMap((entry) => [
      ...(Number.isFinite(entry.worldTime) ? [entry.worldTime] : []),
      ...(entry.tells ?? []).map((eventId) => eventsById.get(eventId)?.interval?.start),
    ]).filter(Number.isFinite);
    const untold = selectUntoldJumps(model, { told, routeEventIds, currentTimes, draws: readDraws(built.successor) });
    jumpsLine = untoldJumpsLine(untold);
  }
  if (branched.length > 1) pointers.push(`The model has ${branched.length} newest revisions after the one this graph is bound to (${branched.slice(0, 4).map((item) => item.slice(0, 12)).join(', ')}): the text is written against the bound one. Rebind the graph to the line you mean with life_narrative_rebind.`);
  // Ahead of time: how far the newest stretch has run and what the next one waits for, as the text and the model now
  // stand.
  let stretch = null;
  try {
    const state = model ? await stretchState(service, built.successor, { modelHash, model }) : null;
    const thought = state?.then && author ? nextAuthorThought({ definition: built.successor, model, author, life }) : null;
    const area = state?.then ? nextStretchPiece(areasReview(model, { view: built.successor, round: roundStart(model) }), state.then.revision?.number ?? null) : null;
    const line = state?.then ? nextStretchLine(stretchWaitsFor({ model, then: state.then, questions: checklistLines(model), lastWithoutDivision: state.lastWithoutDivision, lastWithoutWorld: state.lastWithoutWorld }),
      [...(thought ? [thought] : []), ...(area ? [area] : [])]) : null;
    stretch = line ? `${stretchRoom(state.stretches.words)} ${line}` : null;
  } catch { stretch = null; /* the line is a courtesy: a write never fails for it */ }
  const missed = [...built.leftOut, ...leftOut];
  // The model the graph is now bound to, in every reply: the hash the next model write builds on.
  return { graphHash: stored.graphHash, ...(current.modelHash ? { modelHash: current.modelHash } : {}), ...(head.advancedFrom ? { advancedFrom: head.advancedFrom } : {}),
    ...(behind && rebound ? { rebound: `The graph was bound to ${base.modelHash.slice(0, 12)}, behind its model; it is now bound to ${revised ? 'the revision these passages made' : 'the newest revision'}. life_revision_check with fromModelHash ${base.modelHash} names the passages that what was recorded since reaches.` } : {}),
    ...(built.documentId || opening ? { document: built.documentId ?? input.document.id } : {}), part: built.part, passages,
    ...(Object.keys(recorded).length ? { recorded } : {}), ...(saved ? { saved } : {}), ...(author || shown.length || jumpsLine ? { world: [...(author ? [authorLine(author, life)] : []), ...shown, ...(jumpsLine ? [jumpsLine] : [])] } : {}),
    ...(missed.length ? { leftOut: missed.length > LEFT_OUT ? [...missed.slice(0, LEFT_OUT - 1), `and ${missed.length - LEFT_OUT + 1} more, each left out for the same kinds of reason`] : missed } : {}),
    ...(failures.length ? { partial: true, failures } : {}), ...(long.length ? { long } : {}), ...(pointers.length ? { pointers } : {}), ...(stretch ? { stretch } : {}) };
}

export const passageWriteDescription = 'Write your own text into the narrative graph, passage by passage, each linked to what it tells. A passage is the smallest piece that does one job: one to three paragraphs, 50 to 300 words. Parts hold the order: a document has parts (chapter, section, scene, any kind), a part may hold parts; only passages hold text. part names an existing part, or a new one with title and kind, placed at the end of within (default the document root, made by document {id, title}). To start, give modelHash in place of graphHash, with document: a new graph bound to that model is made. With the storytelling add-on the author and the route come first: start with no passages, record the author and then the route through the model\'s largest jumps (life_story_world_record, stages author_reader and route), then write; text is refused until then, and each reply shows the author and the jumps not yet told. Text is counted in stretches of 2,000 words, whatever parts it has: the first passages, and those that begin each new stretch, wait for what the reply before them names under stretch: the review of areas looked at, an addition to the model in answer to its own questions and, with an author, a thought of the author\'s that one of the passages draws on (inspiredBy). One call writes 3,000 words at most. Each passage: text; tells, the Events of the bound model it renders, or noLinkReason when it tells none; people, processes and inspiredBy for what else it shows; worldTime; after, the passage it follows (default: the one before it in this call, the first at the end of the part). A passage can also carry what its Event changed and what someone took from it, so writing a beat and updating the model are one call: changes [{process, after, before?}] as moves in life_events_record, and concluded [{who, text}], as in "she reads the letter; her trust in her mother goes from 6 to 3; she concludes that what she loves is taken if it is seen". A link that cannot be written is left out and named; the passage is still written. Never write a file yourself: saveTo (a folder) writes the document and each part as Markdown in the same call. life_narrative_edit splits, merges, moves and rewrites passages. The reply is short: graphHash, the modelHash the next model write builds on, the passage ids and the world at the moment just written: where its people stand then, and what nearby no passage tells yet. For any text: a story, a report, a history, a forecast.';
