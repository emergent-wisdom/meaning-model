// What a saved work holds, counted for whoever comes back to it, in any mode: how far the tree of processes goes down,
// which numbers the Events keep moving and nobody has opened, how many values lie on each process, whether anything
// depends on anything, how the draws fell, how much time each part of a text tells, and what the notes left open.
//
// Every line is a count from the model and its graph. Nothing here reads or judges the work: it is a map of where the
// world has been visited and where it has not, so that a modeler returning to its own work, or revising it, starts from
// what is there and not from what it remembers. life_model_questions returns it ahead of the open questions.
import { surfaceModes } from './addon-config.mjs';
import { FORWARD_KINDS, indexModel, modeledPeople, readDraws } from './model-questions.mjs';
import { processTree, valueReach } from './process-tree.mjs';
import { isPositionProcess } from './thing-lines.mjs';
import { textStart } from './paging.mjs';

export const WORK_HOLDS_SCHEMA = 'meaning-model-work-holds/v1';
// How many names a line gives before it says how many more there are.
const LISTED = 6;
// How many parents the tree lists with their parts, and how many parts of a text are set against time.
const PARENTS = 8;
const PARTS = 40;
// A draw that came up on an answer weighted this or less went against what was thought likely.
const UNLIKELY = 0.2;

const count = (value) => Number(value).toLocaleString('en-US');
const plural = (value, one, many = `${one}s`) => `${count(value)} ${value === 1 ? one : many}`;
const names = (items, limit = LISTED) => {
  const list = [...items];
  return `${list.slice(0, limit).join(', ')}${list.length > limit ? `, and ${count(list.length - limit)} more` : ''}`;
};
const median = (values) => {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b); const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};
const timeText = (time) => String(Number(Number(time).toFixed(1)));
const words = (text) => (String(text ?? '').trim().match(/\S+/gu) ?? []).length;

// The tree, the Events that move it and the values on it.
function world(model, lines, counts) {
  const index = indexModel(model);
  const people = modeledPeople(index).map((person) => person.id);
  const ofPerson = (process) => people.includes(process.scale?.subject_referent_id) || people.some((id) => String(process.id).startsWith(`${id}.`));
  // Where something stands is counted on its own line, not among the processes followed over time.
  const processes = (model.processes ?? []).filter((process) => !isPositionProcess(process));
  const positions = (model.processes ?? []).length - processes.length;
  const own = processes.filter(ofPerson);
  const rest = processes.filter((process) => !ofPerson(process));
  const tree = processTree(model);
  const deepest = Math.max(0, tree.levels.length - 1);
  Object.assign(counts, { processes: processes.length, ofPeople: own.length, ofWorld: rest.length, people: people.length,
    underAnother: tree.parentOf.size, deepest, ...(positions ? { positions } : {}) });
  lines.push(people.length
    ? `${plural(processes.length, 'process', 'processes')}: ${count(own.length)} belong to one of ${plural(people.length, 'person', 'people')}, ${count(rest.length)} to the world they act in.`
    : `${plural(processes.length, 'process', 'processes')}.`);
  if (positions) lines.push(`${plural(positions, 'position')} with coordinates: where a person or a Thing stands in the frame of its place.`);
  if (!tree.parentOf.size) lines.push('None stands under another: every process is one number, with no parts.');
  else {
    lines.push(`${count(tree.parentOf.size)} ${tree.parentOf.size === 1 ? 'stands' : 'stand'} under another; the deepest is ${plural(deepest, 'level')} down (${tree.levels.map(count).join(', ')} from the top).`);
    const parents = [...tree.parts].sort((a, b) => b[1].length - a[1].length || String(a[0]).localeCompare(String(b[0])));
    for (const [parent, parts] of parents.slice(0, PARENTS)) lines.push(`  ${parent}: ${plural(parts.length, 'part')} (${names(parts)})`);
    if (parents.length > PARENTS) lines.push(`  and ${plural(parents.length - PARENTS, 'more process', 'more processes')} with parts.`);
  }
  // Which numbers the Events keep moving, as the question about an undivided driver counts them.
  const moved = new Map();
  for (const event of index.events.values()) {
    for (const processId of new Set([...(event.levels ?? []).map((level) => level.process_id), ...(event.process_ids ?? [])])) moved.set(processId, (moved.get(processId) ?? 0) + 1);
  }
  const events = index.events.size;
  const followed = rest.filter((process) => !String(process.id).startsWith('concept-index.'));
  const noParts = (process) => !(tree.parts.get(process.id) ?? []).length;
  const byMoves = (a, b) => (moved.get(b.id) ?? 0) - (moved.get(a.id) ?? 0) || String(a.id).localeCompare(String(b.id));
  const withMoves = (process) => `${process.id} (${plural(moved.get(process.id), 'Event')})`;
  const movedParts = followed.filter((process) => tree.parentOf.has(process.id) && noParts(process) && (moved.get(process.id) ?? 0) >= 2).sort(byMoves);
  const movedWhole = followed.filter((process) => !tree.parentOf.has(process.id) && noParts(process) && (moved.get(process.id) ?? 0) >= 2).sort(byMoves);
  const unmoved = events ? followed.filter((process) => !moved.has(process.id)) : [];
  Object.assign(counts, { events, movedPartsStillOneNumber: movedParts.length, movedWithNothingAboveOrBeneath: movedWhole.length, movedByNoEvent: unmoved.length });
  const scope = people.length ? 'of the world ' : '';
  if (movedParts.length) lines.push(`Parts ${scope}that the Events keep moving and that are still one number: ${names(movedParts.map(withMoves))}.`);
  if (movedWhole.length) lines.push(`Processes ${scope}with nothing above or beneath them that the Events keep moving: ${names(movedWhole.map(withMoves))}.`);
  if (unmoved.length) lines.push(`Processes ${scope}that no Event moves: ${names(unmoved.map((process) => process.id))}.`);
  // How many values lie on each process.
  const reach = valueReach(model);
  const per = processes.map((process) => reach.get(process.id)?.values ?? 0);
  const total = per.reduce((sum, value) => sum + value, 0);
  const none = per.filter((value) => value === 0).length; const few = per.filter((value) => value === 1 || value === 2).length; const many = per.filter((value) => value >= 10).length;
  Object.assign(counts, { values: total, medianValuesPerProcess: median(per), processesWithNoValue: none, processesWithOneOrTwoValues: few, processesWithTenOrMoreValues: many });
  lines.push(`${plural(total, 'dated value')}. Half the processes have ${count(median(per))} or fewer; ${count(few)} have one or two, ${count(none)} have none, ${count(many)} have ten or more.`);
  const thin = followed.filter((process) => (reach.get(process.id)?.values ?? 0) <= 3)
    .sort((a, b) => (reach.get(a.id)?.values ?? 0) - (reach.get(b.id)?.values ?? 0) || String(a.id).localeCompare(String(b.id)));
  if (thin.length && thin.length < followed.length) lines.push(`Processes ${scope}with three values or fewer over their whole span: ${names(thin.map((process) => `${process.id} (${reach.get(process.id)?.values ?? 0})`))}.`);
  // Whether anything depends on anything, and whether anyone holds a different number.
  const laws = (model.laws ?? []).length; const dependencies = (model.dependencies ?? []).length; const { concepts } = index.abstractions;
  const holders = [...new Set((model.value_series ?? []).map((series) => series.holder).filter(Boolean))].sort();
  Object.assign(counts, { laws, dependencies, concepts, holders: holders.length });
  lines.push(laws + dependencies + concepts === 0
    ? 'Nothing in the model depends on anything else: no laws, no dependencies between processes, no concepts.'
    : `${plural(laws, 'law')}, ${plural(dependencies, 'dependency between processes', 'dependencies between processes')}, ${plural(concepts, 'concept')}.`);
  if (holders.length === 1) lines.push(`Every value has one holder (${holders[0]}): no one is recorded as holding a different number.`);
  else if (holders.length > 1) lines.push(`${plural(holders.length, 'holder')} have values (${names(holders)}).`);
  return index;
}

// How the draws fell against the weights given before them.
function decisions(model, view, counts) {
  const draws = readDraws(view);
  if (!draws.length) return null;
  const cuts = new Map((model.meaning_model?.normalized_cuts ?? []).map((cut) => [cut.id, cut]));
  let likeliest = 0; let unlikely = 0; let weighed = 0;
  for (const draw of draws) {
    const answers = (cuts.get(draw.cutId)?.answers ?? []).filter((answer) => Number.isFinite(answer.weight));
    const drawn = answers.find((answer) => answer.key === draw.realized);
    if (!drawn) continue;
    weighed += 1;
    if (drawn.weight >= Math.max(...answers.map((answer) => answer.weight))) likeliest += 1;
    if (drawn.weight <= UNLIKELY) unlikely += 1;
  }
  Object.assign(counts, { draws: draws.length, drawsOnTheLikeliest: likeliest, drawsOnAnUnlikelyAnswer: unlikely });
  return [`${plural(draws.length, 'draw')} recorded.${weighed ? ` ${count(likeliest)} came up on the answer weighted likeliest (a tie counts), ${count(unlikely)} on an answer weighted ${UNLIKELY} or less.` : ''}`];
}

// Each part of a text against the time it tells: its words, the Events its passages render, and their span.
function text(model, view, index, counts) {
  const nodes = new Map((view.nodes ?? []).map((node) => [node.id, node]));
  const children = new Map(); const renders = new Map();
  for (const edge of view.edges ?? []) {
    if (edge.source?.kind !== 'node') continue;
    if (edge.family === 'structural' && edge.relation === 'contains' && edge.target?.kind === 'node') {
      const list = children.get(edge.source.node_id) ?? []; list.push([edge.order ?? 0, edge.target.node_id]); children.set(edge.source.node_id, list);
    } else if (edge.relation === 'renders' && edge.target?.kind === 'anchor' && edge.target.anchor_kind === 'event') {
      const list = renders.get(edge.source.node_id) ?? []; list.push(edge.target.anchor_id); renders.set(edge.source.node_id, list);
    }
  }
  const ordered = (nodeId) => (children.get(nodeId) ?? []).slice().sort((a, b) => a[0] - b[0]).map(([, id]) => id).filter((id) => nodes.has(id));
  const isPassage = (node) => node.role === 'story_passage' && node.node_type === 'document.passage' && String(node.text ?? '').trim();
  // A passage that was split stays as a hidden container, with the text and the links it had: what it holds now stands
  // in its place.
  const standing = (node) => (isPassage(node) && node.render === 'exclude' ? ordered(node.id).flatMap((id) => standing(nodes.get(id))) : [node]);
  const rows = []; let passages = 0; let unlinked = 0; let total = 0;
  // A part is whatever directly holds passages: a part of a document, or the document itself.
  const visit = (nodeId, seen) => {
    if (seen.has(nodeId)) return; seen.add(nodeId);
    const kids = ordered(nodeId).flatMap((id) => standing(nodes.get(id)));
    const own = kids.filter(isPassage);
    if (own.length) {
      const told = new Set(); let size = 0;
      for (const passage of own) {
        passages += 1; size += words(passage.text);
        const events = (renders.get(passage.id) ?? []).filter((eventId) => index.events.has(eventId));
        if (!events.length) unlinked += 1;
        for (const eventId of events) told.add(eventId);
      }
      total += size;
      const spans = [...told].map((eventId) => index.events.get(eventId).interval).filter((interval) => Number.isFinite(interval?.start));
      const from = spans.length ? Math.min(...spans.map((interval) => interval.start)) : null;
      const to = spans.length ? Math.max(...spans.map((interval) => interval.end ?? interval.start)) : null;
      const node = nodes.get(nodeId);
      rows.push({ title: textStart(String(node.title ?? node.text ?? nodeId).trim().split('\n')[0], 80) || nodeId, words: size, events: told.size, from, to });
    }
    for (const kid of kids) if (!isPassage(kid)) visit(kid.id, seen);
  };
  const seen = new Set();
  for (const root of (view.nodes ?? []).filter((node) => node.role === 'document_root')) visit(root.id, seen);
  if (!passages) return null;
  const unit = String(model.time_unit ?? 'year');
  Object.assign(counts, { passages, words: total, textParts: rows.length, passagesLinkedToNoEvent: unlinked });
  const lines = [`${plural(passages, 'passage')}, ${plural(total, 'word')}, in ${plural(rows.length, 'part')}. Each part against the time it tells:`];
  for (const row of rows.slice(0, PARTS)) {
    const span = row.from === null ? 'no Event told' : `${timeText(row.from)} to ${timeText(row.to)}`;
    const rate = row.from === null ? '' : row.to - row.from >= 1 ? `, ${count(Math.round(row.words / (row.to - row.from)))} words a ${unit}` : `, under a ${unit}`;
    lines.push(`  ${row.title}: ${plural(row.words, 'word')}, ${plural(row.events, 'Event')}, ${span}${rate}`);
  }
  if (rows.length > PARTS) lines.push(`  and ${plural(rows.length - PARTS, 'more part')}.`);
  if (unlinked) lines.push(`${plural(unlinked, 'passage is', 'passages are')} linked to no Event of the model.`);
  lines.push('If the text says anything about how it was made, these counts are what it can be checked against.');
  return lines;
}

// What the notes left open: thoughts recorded, and how many of them look ahead.
function notes(view, counts) {
  const kinds = (view.nodes ?? []).filter((node) => node.role === 'externalized_reflection').map((node) => String(node.node_type ?? '')).map((type) => type.slice(type.indexOf('.') + 1));
  if (!kinds.length) return null;
  const forward = kinds.filter((kind) => FORWARD_KINDS.has(kind)).length;
  Object.assign(counts, { thoughts: kinds.length, thoughtsLookingAhead: forward });
  return [`${plural(kinds.length, 'thought')} recorded. ${forward
    ? `${count(forward)} ${forward === 1 ? 'is' : 'are'} recorded as looking ahead (a question, hypothesis, prediction, tension, surprise or the like).`
    : 'None is recorded as a question, hypothesis, prediction or tension, so a re-entry read finds nothing left open.'}`];
}

// The revision passes recorded on a text (revision-pass.mjs), by the notes each leaves in the graph: revision-pass.<id>
// when it opens, .reader-<n> for each fresh reader's notes, .closed when it ends. Given only where the tool is offered.
const PASS_NODE = /^revision-pass\.([a-z0-9]+)(?:\.(.+))?$/u;
function revision(view, counts) {
  const passes = new Map();
  for (const node of view.nodes ?? []) {
    const match = PASS_NODE.exec(String(node.id ?? ''));
    if (!match) continue;
    const pass = passes.get(match[1]) ?? { readers: 0, closed: false };
    if (match[2]?.startsWith('reader-')) pass.readers += 1;
    if (match[2] === 'closed') pass.closed = true;
    passes.set(match[1], pass);
  }
  const all = [...passes.values()]; const closed = all.filter((pass) => pass.closed).length; const open = all.length - closed;
  const readers = all.reduce((sum, pass) => sum + pass.readers, 0);
  // Keep the public count key. Each report is a caller's attribution, not proof of an independent reading.
  Object.assign(counts, { revisionPasses: all.length, revisionPassesOpen: open, freshReaders: readers });
  if (!all.length) return ['No revision pass is recorded on this text. When the draft is whole, life_revision_pass opens one: fresh readers read it, the model is deepened, then the text is revised.'];
  return [`${plural(all.length, 'revision pass', 'revision passes')} recorded on this text, ${count(closed)} closed, ${plural(readers, 'reader report')} submitted.${open ? ' One is open: go on with life_revision_pass.' : ''}`];
}

// How to find something again: by asking for that part. Said where a modeler returns to its work, since what it wrote
// earlier is in the model and not in its own memory of the session.
export const LOOK_UP = 'To look something up, ask for the part you need: life_model_inspect returns exact records by ids, a search by text or by time, or a series of readings whole; '
  + 'life_model_outline the trees of Events and processes; life_values_query a process and its values over time; life_understanding_read notes and text. '
  + 'Read the whole model (life_model_inspect with includeDefinition) only when you want all of it, to find your bearings again.';

// Whose work it is and where their life is modeled. A life kept as a model of its own is reached only by its hash,
// which a modeler coming back to the work no longer has.
function author(model, view) {
  for (const node of [...(view?.nodes ?? [])].reverse()) {
    if (node.node_type !== 'storytelling.world' || !String(node.text ?? '').includes('lifeModelHash')) continue;
    let value = null; try { value = JSON.parse(node.text)?.data?.author ?? null; } catch { value = null; }
    if (!value?.lifeModelHash) continue;
    const here = (model.meaning_model?.referents ?? []).some((referent) => referent.id === value.personId);
    return [`The author is ${value.name ?? value.personId} (${value.personId}). ${here ? 'Their life is in this model.'
      : `Their life is a model of its own, recorded as ${value.lifeModelHash}: read it with that modelHash (life_model_outline, life_model_questions, life_model_inspect).`}`];
  }
  return null;
}

// session: what this server process has counted since it started, { passageWrites, momentReads }. It is lost when the
// process stops, so it is given only while the process that wrote the passages is the one being asked.
export function workHolds(model, view = null, { session = null } = {}) {
  if (!(model?.processes ?? []).length) return null;
  const counts = {}; const worldLines = [];
  const index = world(model, worldLines, counts);
  const holds = { schema: WORK_HOLDS_SCHEMA,
    about: 'What this saved work holds, counted from the model and its graph. Nobody has read or judged the work. The purpose is exploration: these counts show where the world has been visited and where it has not.',
    world: worldLines };
  if (view) {
    const drawn = decisions(model, view, counts); if (drawn) holds.decisions = drawn;
    const told = text(model, view, index, counts); if (told) holds.text = told;
    if (told && surfaceModes().has('life_revision_pass')) holds.revision = revision(view, counts);
    const thought = notes(view, counts); if (thought) holds.notes = thought;
    const whose = author(model, view); if (whose) holds.author = whose;
  }
  holds.lookUp = [LOOK_UP];
  if (session?.passageWrites > 0) {
    holds.session = [`Since this server started: ${plural(session.passageWrites, 'passage write')}; the model was read at the moment of a scene ${plural(session.momentReads ?? 0, 'time')} (life_model_questions with at and moment).`];
    Object.assign(counts, { passageWritesThisSession: session.passageWrites, momentReadsThisSession: session.momentReads ?? 0 });
  }
  return { ...holds, counts };
}
