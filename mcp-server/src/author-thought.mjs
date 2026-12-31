// With an author, each stretch of a text waits for a thought of the author's that it draws on.
//
// The author is joined to the text once, before any of it is written: the author_reader stage says who they are and
// why they write. After that nothing ties what the author thinks to what is written, and a writer who is producing
// text lets the author go: the notes stop, and no passage names one. So the passages that begin a stretch of the text
// (work-stretch.mjs; the first passages of a text among them) wait until one of them draws on (inspiredBy) a note that
// is tied to a record of the author's life and that no passage written before has drawn on. Each stretch then has one
// path from its text, through what the author thought, to the life that thought came from.
//
// A note is tied to the author's life when it is about (in any relation) a record of the life model the author's
// record names, in any revision of that model, held in this graph by a reference node (construction-record.mjs); or,
// when the author is a referent of the model the graph is bound to, about a record of theirs there: a process of
// theirs, its values, an Event of their life or one they take part in, a Cut read on such an Event. The life model as
// a whole and the author as a referent are no records of the life: a note about either says nothing of what was
// lived. Who holds the note is not asked.
//
// Nothing is judged but whether the path exists: not what the thought says, and no number of thoughts. Where no
// author's life can be read here and the author is no referent of the bound model, nothing waits.
import { MODEL_REFERENCE_SCHEMA } from './construction-record.mjs';

// A note of life_understanding_record, or a reflection of life_story_author_record; its drafts, contexts and world records are none.
const isNote = (node) => typeof node?.node_type === 'string' && (node.node_type.startsWith('understanding.')
  || (node.node_type.startsWith('storytelling.') && node.role === 'externalized_reflection'));
const isPassage = (node) => node?.node_type === 'document.passage';
const referenceOf = (node) => {
  if (node?.node_type !== 'model_reference') return null;
  try { const data = JSON.parse(node.text); return data?.schema === MODEL_REFERENCE_SCHEMA ? data : null; } catch { return null; }
};

// The records of the bound model that are the author's own, by anchor kind; null when the author is no referent of it.
// Their processes and the values of those; the Events they take part in and the Events of their life (the Event that
// is their life, and what lies inside it); the Cuts read on those Events.
function ownRecords(model, personId) {
  const mm = model?.meaning_model ?? {};
  const person = (mm.referents ?? []).find((referent) => referent.id === personId);
  if (!person) return null;
  const process = new Set((model.processes ?? []).filter((item) => item.scale?.subject_referent_id === personId).map((item) => item.id));
  const series = new Set((model.value_series ?? []).filter((item) => process.has(item.process_id)).map((item) => item.id));
  const event = new Set(person.lifecycle_event_id ? [person.lifecycle_event_id] : []);
  for (const item of mm.events ?? []) if (Object.values(item.participants ?? {}).flat().includes(personId)) event.add(item.id);
  for (const binding of mm.event_referent_bindings ?? []) if (binding.referent_id === personId && binding.target?.event_id) event.add(binding.target.event_id);
  const inside = new Map();
  for (const relation of mm.event_relations ?? []) {
    if (relation.kind === 'contains') inside.set(relation.source_event_id, [...(inside.get(relation.source_event_id) ?? []), relation.target_event_id]);
  }
  for (const stack = person.lifecycle_event_id ? [person.lifecycle_event_id] : []; stack.length;) {
    for (const child of inside.get(stack.pop()) ?? []) if (!event.has(child)) { event.add(child); stack.push(child); }
  }
  const cut = new Set((mm.normalized_cuts ?? []).filter((item) => event.has(item.parent_event_id)).map((item) => item.id));
  return { process, value_series: series, event, normalized_cut: cut };
}

// Where the author's thoughts stand in a graph: the notes tied to the author's life, and of those the ones no passage
// has drawn on yet. `life` is the author's life as passage-write.mjs reads it ({ modelHash, modelId }), or null when
// it cannot be read here. Null when nothing can be tied here at all.
export function authorThoughts({ definition, model, author, life = null }) {
  const own = ownRecords(model, author?.personId);
  if (!author || (!life && !own)) return null;
  const ofLife = (reference) => (reference.modelHash === author.lifeModelHash || reference.modelHash === life?.modelHash
      || (life?.modelId && reference.modelId === life.modelId))
    && typeof reference.record === 'string' && !reference.record.startsWith('model:') && reference.record !== `referent:${author.personId}`;
  const nodes = new Map((definition?.nodes ?? []).map((node) => [node.id, node]));
  const tied = new Set(); const used = new Set();
  for (const edge of definition?.edges ?? []) {
    const source = edge.source?.kind === 'node' ? nodes.get(edge.source.node_id) : null;
    if (!source) continue;
    if (isPassage(source)) { if (edge.relation === 'inspired_by' && edge.target?.kind === 'node') used.add(edge.target.node_id); continue; }
    if (!isNote(source) || edge.relation === 'contains') continue;
    if (edge.target?.kind === 'node') {
      const reference = life ? referenceOf(nodes.get(edge.target.node_id)) : null;
      if (reference && ofLife(reference)) tied.add(source.id);
    } else if (edge.target?.kind === 'anchor' && own?.[edge.target.anchor_kind]?.has(edge.target.anchor_id)) tied.add(source.id);
  }
  return { free: [...tied].filter((noteId) => !used.has(noteId)), inLifeModel: Boolean(life), inThisModel: Boolean(own) };
}

const SHAPES = 'The thought shapes what the text notices, chooses and leaves unsaid: the text itself need not speak of the author.';
// How a note is tied to the author's life, as the arguments of life_understanding_record.
function howTied(author, life, state) {
  const ways = [];
  if (state.inLifeModel) ways.push(`a record of their life model ({record: "event:<id>", modelHash: "${life.modelHash}"}: an Event, a process or a Cut of that life, not the person or the model as a whole)`);
  if (state.inThisModel) ways.push(`${state.inLifeModel ? 'since they are a person of this model, ' : ''}a record of theirs here ({record: "process:<id>"}, {record: "event:<id>"} or {record: "cut:<id>"}: a process of theirs, an Event of their life or one they take part in, or a Cut read on such an Event)`);
  return ways.join(', or, ');
}

// What the passages that begin a stretch wait for from the author, as { label, text } for the refusal that names
// everything the stretch waits for (checklistHold in checklist-hold.mjs); null when one of the passages draws on such a thought, or
// nothing waits. `entries` are the passages about to be written, each with the notes it names (inspiredBy).
export function missingAuthorThought({ definition, entries, model, author, life = null }) {
  const state = authorThoughts({ definition, model, author, life });
  if (!state) return null;
  const free = new Set(state.free);
  if (entries.some((entry) => (entry.inspiredBy ?? []).some((noteId) => free.has(noteId)))) return null;
  const label = 'a thought of the author\'s';
  if (state.free.length) {
    return { label, text: `none of these passages draws on one that no earlier passage has drawn on. ${author.name} has ${state.free.length === 1 ? 'one' : 'thoughts'} on record that no passage has drawn on yet (${state.free.slice(0, 3).join(', ')}): name ${state.free.length === 1 ? 'it' : 'one'} in inspiredBy of the passage it shapes, or record a new one. ${SHAPES}` };
  }
  return { label, text: `none of these passages draws on (inspiredBy) a note that is tied to ${author.name}'s life and that no earlier passage has drawn on. Before them, write down what ${author.name}, with the life they have had, thinks about what these passages tell (life_understanding_record), about ${howTied(author, life, state)}, and about what the passages tell; then name the note in inspiredBy of the passage it shapes. ${SHAPES}` };
}

// The same, said ahead of time in a passage reply: what the next stretch waits for from the author.
export function nextAuthorThought({ definition, model, author, life = null }) {
  const state = authorThoughts({ definition, model, author, life });
  if (!state) return null;
  if (state.free.length) return `a thought of the author's that it draws on: ${state.free.slice(0, 3).join(', ')} ${state.free.length === 1 ? 'is' : 'are'} on record and no passage has drawn on ${state.free.length === 1 ? 'it' : 'them'} yet, so name ${state.free.length === 1 ? 'it' : 'one'} in inspiredBy of one of its first passages`;
  return `a thought of the author's that it draws on: a note (life_understanding_record) about ${howTied(author, life, state)}, which no passage has drawn on yet, named in inspiredBy of one of its first passages`;
}
