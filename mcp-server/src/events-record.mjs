// Saying that something happened, in one small call.
//
// An Event is what happened over an interval: who took part, which processes it moved and from what to what, which
// earlier Events led to it, and what someone took from it. One call records many Events as one model revision: each
// Event inside the Event that contains it (by default the accepted world), a binding for each person taking part, the
// processes it moved named in its process_ids with a value at its start and its end, and a causal link from each Event
// it follows from. The values are written by the same code as life_values_record. What a person concluded is a note in
// the Understanding Graph, held by the modeler, about the Event and that person, so it needs the graph.
//
//
// The same call says what exists and where: Things that are not people (an institution, a household, a machine, a
// document, a place), each a referent with a lifecycle Event, lying within a larger Thing by the containment of those
// Events; the place an Event happens in, as a located_in binding and the Event's region; and where a person or Thing
// stands, as a static position process in the frame its place declares (thing-lines.mjs).
//
// Refused only what makes a record invalid: an unknown process, person, place or containing Event, an end not after
// the start, an Event outside the one that contains it, an unconfirmed move to a separate interval, a move that puts
// a cause after its effect, two values of one process at one time, or coordinates with no frame to measure them in.
import { createHash } from 'node:crypto';
import * as z from 'zod/v4';
import { forecastMetadata } from './forecast-metadata.mjs';
import { applyModelChange } from './model-change.mjs';
import { addedNow, notesStored, recordUnderstanding, requestIdTaken, storeMissing } from './construction-record.mjs';
import { boundGraphResult, rebindNarrativeGraph } from './narrative-rebind.mjs';
import { headWhenSent, inTurn, resolveAppendHead } from './graph-head.mjs';
import { VALUE_TAGS, valuesChange } from './values-record.mjs';
import { CAUSE_KINDS, causeRelationId } from './cause-record.mjs';
import { processCollisions, questionModel } from './model-questions.mjs';
import { minOf, maxOf } from './arrays.mjs';
import { FRAME_LINE, FRAME_UNIT_LINE, LOCATED, THING_KIND_LINE, frameOf, isPersonReferent, positionRecords, thingKind } from './thing-lines.mjs';
import { textStart } from './paging.mjs';

const TEXT_BYTES = 1_000;
const NOTES_PER_WRITE = 32;
const POINTERS = 3;
const digest = (parts, length = 8) => createHash('sha256').update(JSON.stringify(parts)).digest('hex').slice(0, length);
const bytes = (text) => Buffer.byteLength(String(text), 'utf8');
const clip = (text, max) => { const value = String(text).replace(/\s+/gu, ' ').trim(); return value.length > max ? `${textStart(value, max - 1)}…` : value; };
export const slug = (text) => String(text).normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/gu, '-').replace(/^-+|-+$/gu, '').split('-').slice(0, 6).join('-').slice(0, 48).replace(/-+$/u, '');

// A name by its letters and digits alone, in any alphabet; an accent on a letter does not make another name.
export const plainName = (text) => String(text ?? '').normalize('NFKD').replace(/[\u0300-\u036f]+/gu, '').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();
// The names whoever has an id goes by: the name this call gives, or the stored line up to each comma or bracket and the
// name the life was given; null when nobody has the id.
export const namesIn = (referents, events, claimed = new Map()) => (id) => {
  if (claimed.has(id)) return [claimed.get(id)];
  if (!referents.has(id)) return null;
  const line = String(referents.get(id).boundary ?? '');
  const life = String(events.get(referents.get(id).lifecycle_event_id)?.boundary ?? '').replace(/(?:'s life|: while it exists)$/u, '');
  return [line, ...[...line.matchAll(/[,(]/gu)].map((mark) => line.slice(0, mark.index)), life];
};
// The id made from a name. slug keeps six words, and only a to z and digits, so two names can shorten to one id: the first
// keeps it, and the other gets one of its own.
export function idFromName(prefix, name, namesAt) {
  const short = slug(name); const plain = plainName(name);
  if (!short) return `${prefix}.${digest([name])}`;
  const id = `${prefix}.${short}`; const own = `${id}-${digest([plain], 6)}`;
  const held = namesAt(id) ?? [];
  return namesAt(own) || (!held.some((one) => plainName(one) === plain) && held.some((one) => slug(one) === short)) ? own : id;
}
// A person is named by their id, or by the name life_people_record made the id from.
export function personFinder(mm) {
  const [referents, events] = [mm?.referents, mm?.events].map((records) => new Map((records ?? []).map((record) => [record.id, record])));
  return (name) => [name, idFromName('person', name, namesIn(referents, events)), `person.${slug(name)}`].find((id) => referents.has(id)) ?? null;
}

// Where a record lies by default, shared with life_people_record: the accepted-world root whose interval holds it.
export const acceptedWorldRoots = (mm, has) => (mm.context_roots ?? []).filter((root) => root.kind === 'accepted_world' && has(root.event_id)).map((root) => root.event_id);
export const fitsWithin = (outer, inner) => !outer || !Number.isFinite(outer.start) || !Number.isFinite(outer.end) || (outer.start <= inner.start && inner.end <= outer.end);
export const outsideWorld = (where, inner, root, span, widen) => `${where} (${inner.start} to ${inner.end}) lies outside the world ${root} (${span.start} to ${span.end}): widen the world by ${widen}, or give within an Event that covers it.`;

const hash = z.string().regex(/^[a-f0-9]{64}$/u);
const recordId = z.string().trim().min(1).max(512);
const reading = z.union([z.number().finite(), z.string().trim().min(1).max(64)]);
const coordinates = z.array(z.number().finite()).min(2).max(3);
const thingSchema = z.object({
  id: recordId.optional().describe('Made from the kind and the label when left out (place.<label> or thing.<label>); a Thing the model has is updated.'),
  label: z.string().trim().min(1).max(1_000).describe('What it is, in a phrase.'),
  kind: z.string().trim().min(1).max(64).describe('What kind of Thing: place, institution, household, machine, document, object, group, or your own word. A place holds Events and other Things, and gives the frame their coordinates are measured in.'),
  start: z.number().finite().optional().describe('When it begins to exist. Default, with end: the span of the Thing it lies within, or of the world.'),
  end: z.number().finite().optional(),
  within: recordId.optional().describe('The larger Thing it lies in or is part of, in the model or this call: a room within a house, a house within a town, an office within an institution.'),
  frame: z.string().trim().min(1).max(600).optional().describe('For a place: how coordinates inside it are measured, in words: where the origin is and which way x and y run, such as "south-west corner of the room, x east, y north".'),
  unit: z.string().trim().min(1).max(32).optional().describe('The unit of that frame; default m.'),
  at: coordinates.optional().describe('Where it stands: [x, y] or [x, y, z] in the frame of the place it lies within.'),
  tag: z.enum(VALUE_TAGS).optional(),
}).strict();
export const eventsRecordSchema = z.object({
  requestId: z.string().min(1).max(256),
  previousModelHash: hash,
  holder: z.string().trim().min(1).max(200).describe('Whose account this is, such as the model you are. Conclusions are notes held by this holder.'),
  reason: z.string().trim().min(1).max(4_000).optional().describe('Why these Events are recorded; made from the first label when left out.'),
  graph: z.object({ graphHash: hash, accessScopes: z.array(z.string().trim().min(1).max(256)).min(1).max(64) }).strict().optional()
    .describe('The Understanding Graph bound to this model or an earlier revision of it: rebound to the new revision, and each conclusion is written to it as a note. Needed only for concluded.'),
  things: z.array(thingSchema).max(200).optional()
    .describe('What exists that is not a person: places, institutions, households, machines, documents, objects. Recorded before the Events of the call, so an Event can happen in a place given here.'),
  events: z.array(z.object({
    id: recordId.optional().describe('Omit to make an id from the label and interval. Reuse an id only for the same Event. Its links stay with it. Give another occurrence a new id.'),
    revises: z.object({ start: z.number().finite(), end: z.number().finite() }).strict().optional()
      .describe('To move the same Event to a non-overlapping interval, give its id and its previous start and end here. An old cause cannot move past its effect.'),
    label: z.string().trim().min(1).max(1_000).describe('What happened, in a sentence.'),
    start: z.number().finite(),
    end: z.number().finite().describe('After start: an Event always lasts.'),
    within: recordId.optional().describe('The Event it lies inside, in the model or this call. Default: the accepted-world root Event.'),
    place: recordId.optional().describe('The place it happens in: a Thing of kind place, in the model or in things of this call, by id or label.'),
    people: z.array(z.object({ id: recordId.describe('A referent of the model: its id, or the name life_people_record made it from; a Thing by its id or label.'), role: z.string().trim().min(1).max(200).optional(),
      at: coordinates.optional().describe('Where they stand in the Event: [x, y] or [x, y, z] in the frame of the Event\'s place.') }).strict()).max(32).optional()
      .describe('Who and what takes part, people and Things, each with an optional role (default participant) and where they stand (at).'),
    moves: z.array(z.object({
      process: z.string().trim().min(1).max(200).describe('An existing process; life_values_record opens processes.'),
      before: reading.optional().describe('Its value or state at start.'),
      after: reading.describe('Its value or state at end.'),
      tag: z.enum(VALUE_TAGS).optional(),
      note: z.string().trim().min(1).max(1_000).optional().describe('Why it moved so; default "moved by <event id>".'),
    }).strict()).max(64).optional().describe('Give numeric values or state keys. Reusing an observation for this holder at the same time preserves its note and uncertainty. To correct a bounded observation, use life_values_record first.'),
    causedBy: z.array(recordId).max(16).optional().describe('Events, in the model or this call, it follows from.'),
    realizes: z.object({
      cut: recordId, answer: z.string().trim().min(1).max(64),
      corrects: z.object({ event: recordId, answer: z.string().trim().min(1).max(64), reason: z.string().trim().min(1).max(2000) }).strict().optional()
        .describe('For a correction, give the previous outcome Event, its answer key and why a new observation replaces it. Use a new Event id.'),
    }).strict().optional().describe('Carry out a drawn answer, or record the outcome of a declared forecast. A forecast with a settlement rule requires source or inferred evidence. A replacement needs corrects.'),
    concluded: z.array(z.object({ who: recordId.describe('A referent of the model: its id or name.'), text: z.string().trim().min(1).max(4_000).describe('What they took from it, in their own terms.') }).strict()).max(16).optional()
      .describe('What a person concluded from it. Stored as a note in graph; without graph, the reply says how to store it.'),
    tag: z.enum(VALUE_TAGS).optional().describe('What the Event rests on: source, inferred, invented, exploring or sketch (default).'),
  }).strict()).max(200).optional(),
}).strict();

const describeEntry = (index, event) => `events[${index}] (${event.id})`;
const readingOf = (process, raw, where) => {
  const kind = process.value_type?.kind;
  if (kind === 'scalar') {
    if (typeof raw !== 'number') throw new Error(`${where}: ${process.id} is a number; give before and after as numbers, not "${raw}".`);
    // The engine refuses a value outside the process's declared bounds without saying which Event gave it.
    const { minimum, maximum } = process.value_type.bounds ?? {};
    if ((Number.isFinite(minimum) && raw < minimum) || (Number.isFinite(maximum) && raw > maximum)) {
      throw new Error(`${where}: ${raw} is outside the bounds of ${process.id} (${minimum} to ${maximum}); give a value within them, or widen the scale with life_values_record (process.bounds or process.scale).`);
    }
    return { value: raw };
  }
  if (kind === 'category' || kind === 'regime') {
    if (typeof raw !== 'string') throw new Error(`${where}: ${process.id} has defined states (${(process.value_type.variants ?? []).join(', ')}); give before and after as one of them, not ${raw}.`);
    return { state: raw };
  }
  throw new Error(`${where}: ${process.id} is a ${kind} process; an Event moves a number or a state. Record a Cut with life_series_record.`);
};

// A reused id also moves the target of every old passage, conclusion and causal link.
// Ordinary refinements, including widening the world, keep an overlap with the old interval.
function checkRetiming(entries, existing, settled, relations, intervalOf) {
  const moved = new Set();
  for (const entry of entries) {
    const where = describeEntry(entry.index, entry);
    if (settled.has(entry.id)) throw new Error(where + ': this Event settles a forecast. Preserve it and record a new Event with realizes.corrects.');
    const old = existing.get(entry.id)?.interval;
    if (entry.revises && (old?.start !== entry.revises.start || old?.end !== entry.revises.end)) {
      throw new Error(`${where}: revises must match the existing Event's interval. Check the id and its previous start and end.`);
    }
    if (!old || (old.start === entry.start && old.end === entry.end)) continue;
    if (!entry.revises && old.start < old.end && (entry.start >= old.end || entry.end <= old.start)) {
      throw new Error(`${where}: this id already names an Event from ${old.start} to ${old.end}. Use a new id for another occurrence. To move that same Event with its links, give revises: {start: ${old.start}, end: ${old.end}}.`);
    }
    moved.add(entry.id);
  }
  if (!moved.size) return;
  // Compare both ends of each old link after all moves, independent of the order in this call.
  for (const { kind, source_event_id: cause, target_event_id: effect } of relations) {
    if (kind !== 'causes' || !(moved.has(cause) || moved.has(effect))) continue;
    if (existing.get(cause)?.interval?.start <= existing.get(effect)?.interval?.end
        && intervalOf(cause)?.start > intervalOf(effect)?.end) {
      throw new Error(`Moving these dates would put cause ${cause} after the end of ${effect}. Use a new id for a different Event, or correct the linked dates together.`);
    }
  }
}

// The change for one call: the Events, their containment, bindings and causal links, and the values they moved.
export function eventsChange(previous, input) {
  const mm = previous?.meaning_model;
  if (!mm) throw new Error('The model has no meaning_model to hold Events; register a model with one (the first write\'s seed has one).');
  const existing = new Map((mm.events ?? []).map((event) => [event.id, event]));
  if (!(input.events ?? []).length && !(input.things ?? []).length) throw new Error('Give events (what happened), things (what exists), or both.');
  const stored = new Map((mm.referents ?? []).map((referent) => [referent.id, referent]));
  // The Things of this call, ids first, so one may lie within another and an Event may happen in one.
  const claimed = new Map();
  const thingEntries = (input.things ?? []).map((thing, index) => {
    const kind = slug(thing.kind) || 'thing';
    const head = `things[${index}] "${clip(thing.label, 80)}"`;
    if (kind === 'person' || kind === 'human') throw new Error(`${head}: a person is recorded with life_people_record, which gives them a life; things holds what is not a person.`);
    if (bytes(thing.label) > TEXT_BYTES) throw new Error(`${head}: the label is ${bytes(thing.label)} bytes; keep it under ${TEXT_BYTES} (a phrase for what it is).`);
    if (thing.frame && bytes(thing.frame) > 900) throw new Error(`${head}: the frame is ${bytes(thing.frame)} bytes; keep it under 900 (where the origin is and which way the axes run).`);
    const id = thing.id ?? idFromName(kind === 'place' ? 'place' : 'thing', thing.label, namesIn(stored, existing, claimed));
    claimed.set(id, thing.label);
    // The word for its kind is stored as given; slug, which reads place and person, holds it only in plain letters.
    const word = thing.kind.toLowerCase();
    return { ...thing, kind, word: word.replace(/[^\p{L}\p{M}\p{N}]+/gu, '-').replace(/^-+|-+$/gu, '') === kind ? kind : word, id, index, tag: thing.tag ?? 'sketch' };
  });
  const thingIndex = new Map();
  for (const thing of thingEntries) {
    if (thingIndex.has(thing.id)) throw new Error(`things[${thing.index}] (${thing.id}) has the id of things[${thingIndex.get(thing.id).index}]; give each Thing of one call its own id or label.`);
    if (stored.has(thing.id) && isPersonReferent(stored.get(thing.id))) throw new Error(`things[${thing.index}] (${thing.id}) is a person of the model; life_people_record records people.`);
    thingIndex.set(thing.id, thing);
  }
  const referents = new Set([...stored.keys(), ...thingIndex.keys()]);
  // A Thing is named by its id, by the label its id was made from, or by the label it has when no other Thing has it.
  const thingId = (name) => {
    const made = [name, ...['place', 'thing'].map((prefix) => idFromName(prefix, name, namesIn(stored, existing, claimed)))].find((id) => referents.has(id));
    if (made) return made;
    const called = plainName(name) ? [...referents].filter((id) => plainName(claimed.get(id) ?? stored.get(id)?.boundary) === plainName(name) && !(stored.has(id) && isPersonReferent(stored.get(id)))) : [];
    return called.length === 1 ? called[0] : [`place.${slug(name)}`, `thing.${slug(name)}`].find((id) => referents.has(id)) ?? null;
  };
  const findPerson = personFinder(mm);
  const personId = (name) => (referents.has(name) ? name : findPerson(name));
  const processes = new Map((previous.processes ?? []).map((process) => [process.id, process]));
  const relations = mm.event_relations ?? [];
  // A draw in a story remains revisable. Only a declared prediction with a
  // settlement rule represents an empirical outcome on this writing path.
  const forecasts = new Set((mm.normalized_cuts ?? []).filter((cut) => forecastMetadata(cut).binding?.settledBy).map((cut) => cut.id));
  const settled = new Set(relations.filter((edge) => edge.kind === 'realizes_forecast' && forecasts.has(edge.forecast_answer?.cut_id))
    .map((edge) => edge.target_event_id));
  const holder = input.holder;

  // Ids first, so an Event may sit in or follow from another Event of the same call.
  const entries = (input.events ?? []).map((event, index) => {
    if (!(event.end > event.start)) throw new Error(`events[${index}] "${clip(event.label, 80)}": end ${event.end} is not after start ${event.start}; an Event lasts, so give an end after its start.`);
    if (bytes(event.label) > TEXT_BYTES) throw new Error(`events[${index}] "${clip(event.label, 80)}": the label is ${bytes(event.label)} bytes; keep it under ${TEXT_BYTES} (one sentence of what happened).`);
    let id = event.id;
    if (!id) {
      if (event.revises) throw new Error(`events[${index}]: revises needs the id of the existing Event.`);
      const base = slug(event.label);
      id = `event.${base ? `${base}.` : ''}${digest([event.label, event.start, event.end], 6)}`;
    }
    return { ...event, id, index, tag: event.tag ?? 'sketch' };
  });
  const ids = new Map();
  for (const entry of entries) {
    if (ids.has(entry.id)) throw new Error(`${describeEntry(entry.index, entry)} has the id of events[${ids.get(entry.id)}]; give each Event of one call its own id or label.`);
    ids.set(entry.id, entry.index);
  }
  const intervalOf = (eventId) => {
    const own = ids.has(eventId) ? entries[ids.get(eventId)] : null;
    return own ? { start: own.start, end: own.end } : existing.get(eventId)?.interval ?? null;
  };
  const known = (eventId) => ids.has(eventId) || existing.has(eventId);
  checkRetiming(entries, existing, settled, relations, intervalOf);

  // The default container: the accepted-world root, or, with several, the one whose interval holds the Event.
  const worldRoots = acceptedWorldRoots(mm, (id) => existing.has(id));
  // A root lies in nothing: recording one again, for example to widen the world, gives it no containing Event.
  const rootIds = new Set((mm.context_roots ?? []).map((root) => root.event_id));
  const fits = fitsWithin;
  const containsInto = new Map();
  for (const relation of relations) if (relation.kind === 'contains') containsInto.set(relation.target_event_id, [...(containsInto.get(relation.target_event_id) ?? []), relation]);

  const provenanceOf = (tag) => [`${tag}: life_events_record by ${holder}`];
  const upsert = { referents: [], events: [], event_relations: [], event_referent_bindings: [], processes: [] };
  const removeRelations = [];
  const realized = new Map(); const realizations = [];
  const pointers = [];
  let free = 0;
  let positions = 0;

  // What each Thing is, in the model or this call: its span, its lifecycle Event, the larger Thing it lies within and,
  // for a place, the frame it gives. A Thing of the call takes its span from what it lies within, or from the world.
  const lifeOwner = new Map((mm.referents ?? []).filter((referent) => referent.lifecycle_event_id).map((referent) => [referent.lifecycle_event_id, referent.id]));
  const bindings = mm.event_referent_bindings ?? [];
  const infos = new Map();
  const thingInfo = (id, trail = []) => {
    if (infos.has(id)) return infos.get(id);
    if (trail.includes(id)) throw new Error(`${id} would lie within itself (${[...trail, id].join(', within ')}); name the larger Thing each lies in.`);
    const entry = thingIndex.get(id) ?? null; const record = stored.get(id) ?? null;
    if (!entry && !record) return null;
    const lifeId = record?.lifecycle_event_id ?? (entry ? `event.${id}.life` : null);
    let containerId = null;
    if (entry?.within) {
      containerId = thingId(entry.within);
      if (!containerId) throw new Error(`things[${entry.index}] (${id}): within names ${entry.within}, which is not a Thing of the model or of this call; record the larger Thing in things too, or leave within out.`);
    } else if (lifeId) {
      containerId = (containsInto.get(lifeId) ?? []).map((relation) => lifeOwner.get(relation.source_event_id)).find(Boolean) ?? null;
    }
    const container = containerId ? thingInfo(containerId, [...trail, id]) : null;
    const before = record?.interval ?? (lifeId ? existing.get(lifeId)?.interval : null) ?? null;
    let interval = before;
    if (entry) {
      const base = before ?? container?.interval ?? (worldRoots.length ? intervalOf(worldRoots[0]) : null);
      const start = entry.start ?? base?.start; const end = entry.end ?? base?.end;
      if (!Number.isFinite(start) || !Number.isFinite(end)) throw new Error(`things[${entry.index}] (${id}): give start and end; the model has no world Event to take them from.`);
      if (!(end > start)) throw new Error(`things[${entry.index}] (${id}): end ${end} is not after start ${start}; a Thing lasts.`);
      interval = { start, end };
    }
    const kept = frameOf(record);
    const frame = entry?.frame ? { text: entry.frame, unit: entry.unit ?? kept?.unit ?? 'm' } : kept ? { ...kept, unit: entry?.unit ?? kept.unit } : null;
    const info = { id, kind: entry?.kind ?? thingKind(record), label: entry?.label ?? String(record?.boundary ?? id), interval, lifeId, containerId, frame };
    infos.set(id, info);
    return info;
  };
  const spanOf = (eventId) => { const owner = lifeOwner.get(eventId) ?? [...infos.values()].find((info) => info.lifeId === eventId)?.id; return (owner && infos.get(owner)?.interval) || intervalOf(eventId); };
  const positionId = (processId) => (processId.length <= 200 ? processId : `position.${digest([processId], 16)}`);
  // What was bound to an Event or a Thing over its old dates is bound over the new ones, within the span of whoever is bound.
  const inSpan = (interval, span) => {
    if (!span) return interval;
    const start = Math.max(interval.start, span.start); const end = Math.min(interval.end, span.end);
    return end > start ? { start, end } : interval;
  };
  const followed = new Map();
  const follow = (eventId, positions, from, to) => {
    if (!from || (from.start === to.start && from.end === to.end)) return;
    for (const binding of bindings) {
      if (!binding.interval || binding.withdrawn || !(binding.target?.event_id === eventId || positions.includes(binding.target?.process_id))) continue;
      const whole = binding.interval.start === from.start && binding.interval.end === from.end;
      followed.set(binding.id, { ...structuredClone(binding), interval: inSpan(whole ? to : inSpan(binding.interval, to), thingInfo(binding.referent_id)?.interval) });
    }
  };
  const place = (processId, { subject, subjectLabel, inPlace, at, interval, tag, eventId }) => {
    const records = positionRecords({ processId: positionId(processId), subject, subjectLabel, place: inPlace.id, frame: inPlace.frame, at, interval, provenance: provenanceOf(tag), eventId });
    upsert.processes.push(records.process); upsert.event_referent_bindings.push(records.binding); positions += 1;
  };
  const noFrame = (where, inPlace) => `${where}: ${inPlace.id} has no frame to measure coordinates in. Give it one in things (frame: where its origin is and which way x and y run; unit, default m), in this call or before, or leave at out.`;
  for (const thing of thingEntries) {
    const where = `things[${thing.index}] (${thing.id})`;
    const info = thingInfo(thing.id);
    const record = stored.get(thing.id) ?? null;
    const provenance = provenanceOf(thing.tag);
    const kept = (record?.provenance ?? []).filter((line) => typeof line === 'string' && ![THING_KIND_LINE, FRAME_LINE, FRAME_UNIT_LINE].some((head) => line.startsWith(head)));
    upsert.referents.push({ ...(record ? structuredClone(record) : { uncertainty: { kind: 'unknown' }, authority: null }), id: thing.id, boundary: thing.label,
      continuity_criterion: record?.continuity_criterion ?? `the same ${thing.word.replace(/-/gu, ' ')}`, interval: info.interval, lifecycle_event_id: info.lifeId,
      provenance: [...new Set([...provenance, `${THING_KIND_LINE}${thing.word}`, ...(info.frame ? [`${FRAME_LINE}${info.frame.text}`, `${FRAME_UNIT_LINE}${info.frame.unit}`] : []), ...kept])] });
    // Its existence is an Event: a place's carries the place as its region, so what lies within it is somewhere.
    const life = existing.get(info.lifeId) ?? null;
    const region = thing.kind === 'place' ? clip(thing.label, 200) : life?.region ?? null;
    upsert.events.push(life
      ? { ...structuredClone(life), interval: info.interval, region, provenance: [...new Set([...provenance, ...(life.provenance ?? [])])] }
      : { id: info.lifeId, boundary: clip(`${thing.label}: while it exists`, TEXT_BYTES), description: clip(`The span over which ${thing.label} exists.`, TEXT_BYTES), interval: info.interval,
        participants: { subject: thing.id }, process_ids: [], observation_process_ids: [], region, substrate: null, provenance });
    follow(info.lifeId, [positionId(`position.${thing.id}`)], life?.interval, info.interval);
    if (!life) {
      upsert.event_referent_bindings.push({ id: `binding.${thing.id}.life.subject`, target: { kind: 'event', event_id: info.lifeId }, role: 'subject', referent_id: thing.id,
        binding_type: 'lifecycle_subject', interval: info.interval, uncertainty: { kind: 'unknown' }, authority: null, provenance });
    }
    // Where its existence lies: within the larger Thing's, or else in the world.
    let parent = null;
    const current = containsInto.get(info.lifeId) ?? [];
    if (thing.within) {
      const container = thingInfo(info.containerId);
      if (!container.lifeId || !(thingIndex.has(container.id) || existing.has(container.lifeId))) throw new Error(`${where}: ${container.id} has no span of existence in the model, so nothing can lie within it yet: record it in things too (its label and kind), then this.`);
      if (!fits(container.interval, info.interval)) throw new Error(`${where} (${info.interval.start} to ${info.interval.end}) would lie outside ${container.id} (${container.interval.start} to ${container.interval.end}), which it lies within: give it a start and end inside that span, or widen ${container.id}.`);
      parent = container.lifeId;
    } else if (current.length) {
      for (const relation of current) {
        const span = spanOf(relation.source_event_id);
        if (!fits(span, info.interval)) throw new Error(`${where} (${info.interval.start} to ${info.interval.end}) would lie outside ${relation.source_event_id} (${span.start} to ${span.end}), which contains it: give within a Thing that covers the new span, or keep the span.`);
      }
    } else {
      const holding = worldRoots.filter((rootId) => fits(intervalOf(rootId), info.interval));
      if (holding.length) parent = holding[0];
      else if (worldRoots.length) {
        const root = worldRoots[0];
        throw new Error(outsideWorld(where, info.interval, root, intervalOf(root), `recording ${root} again in this call with a wider start or end (its id, its label and the new interval)`));
      } else free += 1;
    }
    if (parent && !current.some((relation) => relation.source_event_id === parent)) {
      removeRelations.push(...current.map((relation) => relation.id).filter((id) => id !== `relation.within.${info.lifeId}`));
      upsert.event_relations.push({ id: `relation.within.${info.lifeId}`, kind: 'contains', source_event_id: parent, target_event_id: info.lifeId,
        description: null, authority: null, uncertainty: { kind: 'unknown' }, provenance });
    }
    // Where it stands, in the frame of the place it lies within.
    if (thing.at) {
      const inPlace = info.containerId ? thingInfo(info.containerId) : null;
      if (!inPlace) throw new Error(`${where}: at is measured in the frame of the place it lies within; give within (a place with a frame), or leave at out.`);
      if (!inPlace.frame) throw new Error(noFrame(where, inPlace));
      place(`position.${thing.id}`, { subject: thing.id, subjectLabel: thing.label, inPlace, at: thing.at, interval: info.interval, tag: thing.tag, eventId: null });
    }
  }
  const moved = new Map();
  for (const entry of entries) {
    const where = describeEntry(entry.index, entry);
    const interval = { start: entry.start, end: entry.end };
    // The Event, merged into the one with its id when the model has it, so its levels and other fields stay.
    const before = existing.get(entry.id);
    const processIds = [...new Set([...(before?.process_ids ?? []), ...(entry.moves ?? []).map((move) => move.process)])];
    // What a record of the model rests on stays first, unless this call says what it rests on.
    const restsOn = (record) => [...new Set(input.events[entry.index].tag ? [...provenanceOf(entry.tag), ...(record?.provenance ?? [])] : [...(record?.provenance ?? []), ...provenanceOf(entry.tag)])];
    const record = before
      ? { ...structuredClone(before), boundary: entry.label, description: before.description && before.description !== before.boundary ? before.description : entry.label, interval, process_ids: processIds,
        provenance: restsOn(before) }
      : { id: entry.id, boundary: entry.label, description: entry.label, interval, process_ids: processIds, observation_process_ids: [],
        region: null, substrate: null, provenance: provenanceOf(entry.tag) };
    upsert.events.push(record);
    follow(entry.id, (previous.processes ?? []).filter((process) => process.scale?.semantic_role === 'position' && process.support?.includes(`event:${entry.id}`)).map((process) => process.id), before?.interval, interval);

    // Where it happens: one place, replaced when the Event is recorded again with another.
    let setting = null;
    if (entry.place) {
      const placeId = thingId(entry.place);
      if (!placeId) throw new Error(`${where}: place names ${entry.place}, which is not a Thing of the model or of this call; record it in things (kind place), in this call or before.`);
      if (stored.has(placeId) && isPersonReferent(stored.get(placeId))) throw new Error(`${where}: place names ${placeId}, a person; an Event happens in a place (things, kind place).`);
      setting = thingInfo(placeId);
      upsert.event_referent_bindings.push({ id: `binding.${entry.id}.place`, target: { kind: 'event', event_id: entry.id }, role: 'setting', referent_id: placeId, binding_type: 'located_in', interval: inSpan(interval, setting.interval),
        uncertainty: { kind: 'unknown' }, authority: null, provenance: provenanceOf(entry.tag) });
      record.region = clip(setting.label, 200);
    } else if (before) {
      const held = bindings.find((binding) => binding.target?.kind === 'event' && binding.target.event_id === entry.id && LOCATED.has(binding.binding_type) && !binding.withdrawn);
      setting = held ? thingInfo(held.referent_id) : null;
    }

    // Where it lies.
    let parent = entry.within ?? null;
    if (rootIds.has(entry.id)) {
      if (parent) throw new Error(`${where} is a root of the model, so it lies within no other Event; leave within out.`);
    } else if (parent) {
      if (parent === entry.id) throw new Error(`${where}: an Event cannot lie within itself; name the Event that contains it.`);
      if (!known(parent)) throw new Error(`${where}: within names ${parent}, which is not an Event of the model or of this call; name an Event that contains it, or leave within out for the accepted world.`);
    } else if (before && containsInto.get(entry.id)?.length) {
      // It keeps the Event it lies in, which must still cover it.
      for (const relation of containsInto.get(entry.id)) {
        const span = intervalOf(relation.source_event_id);
        if (!fits(span, interval)) throw new Error(`${where} (${entry.start} to ${entry.end}) would lie outside ${relation.source_event_id} (${span.start} to ${span.end}), which contains it: give within an Event that covers the new interval, or keep the interval.`);
      }
    } else {
      const holding = worldRoots.filter((rootId) => fits(intervalOf(rootId), interval));
      if (holding.length) parent = holding[0];
      else if (worldRoots.length) {
        const root = worldRoots[0]; const span = intervalOf(root);
        throw new Error(outsideWorld(where, interval, root, span, `recording ${root} again in this call with a wider start or end (its id, its label and the new interval)`));
      } else free += 1;
    }
    if (parent) {
      const span = intervalOf(parent);
      if (!fits(span, interval)) throw new Error(`${where} (${entry.start} to ${entry.end}) lies outside ${parent} (${span.start} to ${span.end}), which contains it: give within an Event whose interval covers it, or change the interval.`);
      const current = containsInto.get(entry.id) ?? [];
      if (!current.some((relation) => relation.source_event_id === parent)) {
        removeRelations.push(...current.map((relation) => relation.id).filter((id) => id !== `relation.within.${entry.id}`));
        upsert.event_relations.push({ id: `relation.within.${entry.id}`, kind: 'contains', source_event_id: parent, target_event_id: entry.id,
          description: null, authority: null, uncertainty: { kind: 'unknown' }, provenance: provenanceOf(entry.tag) });
      }
    }

    // Who takes part.
    const named = (name) => personId(name) ?? thingId(name) ?? name;
    const taking = [...new Map((entry.people ?? []).map((item) => [named(item.id), { ...item, id: named(item.id) }])).values()];
    for (const person of taking) {
      if (!referents.has(person.id)) throw new Error(`${where}: people names ${person.id}, which is not a referent of the model; record them first with life_people_record, or a Thing in things, or leave them out.`);
      const held = bindings.find((binding) => binding.id === `binding.${entry.id}.${person.id}`);
      upsert.event_referent_bindings.push({ id: `binding.${entry.id}.${person.id}`, target: { kind: 'event', event_id: entry.id }, role: person.role ?? held?.role ?? 'participant',
        referent_id: person.id, binding_type: 'participant', uncertainty: { kind: 'unknown' }, provenance: restsOn(held) });
      if (!person.at) continue;
      if (!setting) throw new Error(`${where}: at says where ${person.id} stands, measured in the frame of the Event's place; give place (a Thing of kind place with a frame), or leave at out.`);
      if (!setting.frame) throw new Error(noFrame(where, setting));
      place(`position.${entry.id.replace(/^event\./u, '')}.${person.id}`, { subject: person.id, subjectLabel: thingInfo(person.id)?.label ?? person.id, inPlace: setting, at: person.at, interval: inSpan(interval, thingInfo(person.id)?.interval), tag: entry.tag, eventId: entry.id });
    }
    if (setting?.frame && taking.length && !taking.some((person) => person.at) && pointers.length < POINTERS && !pointers.some((line) => line.includes('stand'))) {
      pointers.push(`${entry.id} happens in ${setting.id}: where does each one stand there (people[].at, in its frame)?`);
    }

    // What it follows from: one causal link without a weight, unless one already joins the two.
    for (const cause of new Set(entry.causedBy ?? [])) {
      if (cause === entry.id) throw new Error(`${where}: an Event cannot follow from itself; name the earlier Event it follows from.`);
      if (!known(cause)) throw new Error(`${where}: causedBy names ${cause}, which is not an Event of the model or of this call; record that Event first, or in this call.`);
      if (relations.some((relation) => CAUSE_KINDS.includes(relation.kind) && relation.source_event_id === cause && relation.target_event_id === entry.id)) continue;
      upsert.event_relations.push({ id: causeRelationId(cause, entry.id, 'causes'), kind: 'causes', source_event_id: cause, target_event_id: entry.id,
        description: null, authority: null, uncertainty: { kind: 'unknown' }, provenance: provenanceOf(entry.tag) });
    }

    // The drawn answer it carries out: the one realized continuation of that Cut.
    if (entry.realizes) {
      const cut = (mm.normalized_cuts ?? []).find((item) => item.id === entry.realizes.cut);
      if (!cut) throw new Error(`${where}: realizes names Cut ${entry.realizes.cut}, which the model does not hold; give the id of the Cut that was drawn.`);
      const keys = (cut.answers ?? []).map((answer) => answer.key);
      if (!keys.includes(entry.realizes.answer)) throw new Error(`${where}: Cut ${cut.id} has no answer ${entry.realizes.answer}; its answers are ${keys.join(', ')}.`);
      if (realized.has(cut.id)) throw new Error(`${where}: ${realized.get(cut.id)} already carries out Cut ${cut.id} in this call; a Cut has one realized continuation.`);
      realized.set(cut.id, entry.id);
      const relationId = `relation.realizes.${cut.id}`;
      const before = relations.filter((relation) => relation.kind === 'realizes_forecast' && relation.forecast_answer?.cut_id === cut.id);
      const correction = entry.realizes.corrects;
      if (correction && (!forecasts.has(cut.id) || before.length !== 1)) {
        throw new Error(where + ': corrects requires exactly one existing outcome of a forecast with a settlement rule.');
      }
      if (forecasts.has(cut.id)) {
        if (!['source', 'inferred'].includes(entry.tag)) {
          throw new Error(where + ': use source or inferred evidence to settle a forecast. Keep hypothetical outcomes in a separate branch.');
        }
        if (before.length && (before.length !== 1 || correction?.event !== before[0].target_event_id
            || correction?.answer !== before[0].forecast_answer.answer_key || existing.has(entry.id))) {
          throw new Error(where + ': preserve the forecast outcome. Use a new Event and realizes.corrects with the previous event, answer and reason.');
        }
      }
      removeRelations.push(...before.map((relation) => relation.id).filter((id) => id !== relationId));
      const replaced = before.map((relation) => relation.target_event_id).find((id) => id !== entry.id);
      const provenance = provenanceOf(entry.tag);
      if (correction) provenance.push('corrects: ' + JSON.stringify(correction));
      upsert.event_relations.push({ id: relationId, kind: 'realizes_forecast', source_event_id: cut.parent_event_id, target_event_id: entry.id,
        description: forecasts.has(cut.id) ? 'Observed forecast outcome ' + entry.realizes.answer + '.' : `The drawn ${entry.realizes.answer} of ${cut.id}, carried out.`, authority: null, uncertainty: { kind: 'unknown' }, provenance,
        forecast_answer: { cut_id: cut.id, answer_key: entry.realizes.answer } });
      realizations.push({ event: entry.id, cut: cut.id, answer: entry.realizes.answer, ...(replaced ? { inPlaceOf: replaced } : {}) });
    }

    // Who concluded what: checked now, written to the graph after the model.
    for (const item of entry.concluded ?? []) {
      item.who = personId(item.who) ?? item.who;
      if (!referents.has(item.who)) throw new Error(`${where}: concluded names ${item.who}, which is not a referent of the model; a conclusion is held by a person the model has (life_people_record records people).`);
    }

    // What it moved: a value at its start (before) and at its end (after), checked one Event at a time so an error names it.
    const own = [];
    for (const move of entry.moves ?? []) {
      const process = processes.get(move.process);
      if (!process) throw new Error(`${where}: moves names ${move.process}, which is not a process of the model. Open it first with life_values_record (process {label, unit, scale or states}), then record the Event.`);
      const tag = move.tag ?? entry.tag;
      const points = [...(move.before === undefined ? [] : [{ time: entry.start, ...readingOf(process, move.before, where), tag }]),
        { time: entry.end, ...readingOf(process, move.after, where), tag, note: move.note ?? `moved by ${entry.id}` }];
      own.push({ processId: move.process, points });
      for (const point of points) {
        const key = `${move.process}@${point.time}`;
        const prior = moved.get(key);
        const same = prior && prior.point.value === point.value && prior.point.state === point.state;
        if (prior && !same) {
          throw new Error(`${where} puts ${move.process} at ${point.value ?? point.state} at ${point.time}, and ${prior.where} puts it at ${prior.point.value ?? prior.point.state} then: one process has one value at a time; make them agree, or leave before out of the later Event.`);
        }
        if (prior) { if (point.note && !prior.point.note) prior.point.note = point.note; continue; }
        moved.set(key, { where, point: { ...point }, processId: move.process });
      }
    }
    if (own.length) {
      try { valuesChange(previous, { holder, values: own }); } catch (error) { throw new Error(`${where}: ${error.message}`); }
    }
    if ((entry.people ?? []).length && !(entry.moves ?? []).length && pointers.length < POINTERS) pointers.push(`${entry.id} names people but moves no process: what did it change for them?`);
  }

  // The values of every Event in one series write, by the code of life_values_record.
  const byProcess = new Map();
  // An Event can connect observations already recorded by this holder. The
  // shorter moves format cannot express a point's uncertainty or provenance.
  const recorded = new Map();
  if (moved.size) for (const series of previous.value_series ?? []) {
    if (series.holder !== holder) continue;
    for (const point of series.points) {
      const key = `${series.process_id}@${point.time}`;
      if (moved.has(key)) recorded.set(key, point);
    }
  }
  for (const [key, { processId, point, where }] of moved) {
    const existing = recorded.get(key);
    if (existing && existing.value === point.value && existing.state === point.state) continue;
    // A changed value is an intentional revision (also used by passage writes).
    // For an estimate with a band the caller must specify the revised uncertainty.
    if (existing?.lower != null || existing?.upper != null) {
      throw new Error(`${where}: ${holder} has a bounded estimate for ${processId} at ${point.time}. Check the time and holder. For a correction use life_values_record first.`);
    }
    if (!byProcess.has(processId)) byProcess.set(processId, []);
    byProcess.get(processId).push(point);
  }
  const written = new Set(upsert.event_referent_bindings.map((binding) => binding.id));
  upsert.event_referent_bindings.push(...[...followed.values()].filter((binding) => !written.has(binding.id)));
  let points = 0;
  if (byProcess.size) {
    const values = [...byProcess].map(([processId, list]) => { points += list.length; return { processId, points: list }; });
    const written = valuesChange(previous, { holder, values }).upsert;
    upsert.value_series = written.value_series;
    // An initial value copied from a date given again here follows it.
    upsert.processes.push(...(written.processes ?? []));
    // A value after an Event whose process had no value before it: its line starts at the Event.
    const series = previous.value_series ?? [];
    for (const entry of entries) for (const move of entry.moves ?? []) {
      if (pointers.length >= POINTERS || move.before !== undefined) continue;
      const earlier = series.some((s) => s.process_id === move.process && s.points.some((p) => p.time <= entry.start)) || [...moved.values()].some((item) => item.processId === move.process && item.point.time <= entry.start);
      if (!earlier) pointers.push(`${move.process} has no value at or before ${entry.start}, where ${entry.id} begins: what was it before?`);
    }
  }
  if (free && pointers.length < POINTERS) pointers.unshift(`${free} Event(s) lie in no larger Event, since the model has no accepted-world root: give within, or declare the world Event in context_roots.`);
  for (const key of Object.keys(upsert)) if (Array.isArray(upsert[key]) && !upsert[key].length) delete upsert[key];
  const reason = input.reason ?? clip(entries.length ? `Record ${entries.length} Event(s): ${entries[0].label}` : `Record ${thingEntries.length} Thing(s): ${thingEntries[0].label}`, 4_000);
  const change = { reason, provenance: ['life_events_record'], upsert, ...(removeRelations.length ? { remove: { event_relations: [...new Set(removeRelations)] } } : {}) };
  return { change, entries, things: thingEntries.map((thing) => thing.id), counts: { events: entries.length, updated: entries.filter((entry) => existing.has(entry.id)).length, values: points,
    causes: (upsert.event_relations ?? []).filter((relation) => relation.kind === 'causes').length, ...(thingEntries.length ? { things: thingEntries.length } : {}), ...(positions ? { positions } : {}) }, pointers: pointers.slice(0, POINTERS), realizations };
}

// Each conclusion as a note held by the holder, about the Event and the person; ids from the request, so a replay
// rebuilds the same ones.
export function conclusionNotes(entries, input) {
  return entries.flatMap((entry) => (entry.concluded ?? []).map((item, index) => ({
    nodeId: `note.${entry.id}.concluded.${digest([input.requestId, entry.id, item.who, index], 10)}`, kind: 'interpretation',
    title: clip(`${item.who} concluded from ${entry.id}: ${item.text}`, 300),
    text: `${item.who}'s own conclusion from "${entry.label}" (${entry.start} to ${entry.end}), in their terms, not the modeler's judgment: ${item.text}`,
    about: [{ record: `event:${entry.id}` }, { record: `referent:${item.who}` }],
    data: { schema: 'meaning-model-event-conclusion/v1', eventId: entry.id, who: item.who },
  })));
}

const unstoredLine = (count) => `${count} conclusion(s) were not stored, because no graph was given; the Events and values were. Store them with life_understanding_record: kind interpretation, about event:<id> and referent:<who>, the text saying it is that person's own conclusion. Give graph next time to store them in this call.`;

// The model revision, then, with a graph, its rebind and the notes. Nothing is thrown once the revision is stored: a
// failed graph step says what to call next.
export function recordEvents(service, raw, options) {
  return inTurn(service, raw?.graph?.graphHash, () => storeEvents(service, raw, options));
}

async function storeEvents(service, raw, { coverage, withQuestions, hold = null }) {
  const input = eventsRecordSchema.parse(raw);
  const { model: previous } = await service.inspectModel({ modelHash: input.previousModelHash, includeDefinition: true });
  const { change, entries, things, counts, pointers, realizations } = eventsChange(previous, input);
  const { successor, summary } = applyModelChange(previous, input.previousModelHash, change);
  // What adds to the model waits after two stretches of work with no area of the review looked at, unless it adds to
  // the area the wait names (work-stretch.mjs).
  hold?.(previous, successor);
  const revised = await service.reviseModel({ requestId: input.requestId, previousModelHash: input.previousModelHash, model: successor });
  const { modelHash } = revised;
  const { model: stored } = await service.inspectModel({ modelHash, includeDefinition: true });
  const notes = conclusionNotes(entries, input);
  const movedEntries = entries.filter((entry) => (entry.moves ?? []).length);
  const movedProcesses = [...new Set(movedEntries.flatMap((entry) => entry.moves.map((move) => move.process)))];
  const colliding = movedProcesses.length
    ? processCollisions(questionModel(stored, input.graph?.accessScopes ?? []), {
      processIds: movedProcesses, holder: input.holder,
      from: minOf(movedEntries.map((entry) => entry.start)), to: maxOf(movedEntries.map((entry) => entry.end)), limit: 2,
    }).map((jump) => clip(jump.what, 200))
    : [];
  const receipt = { ids: entries.map((entry) => entry.id), ...(things.length ? { things } : {}), ...(counts.positions ? { positions: counts.positions } : {}), ...(counts.updated ? { updated: counts.updated } : {}), values: counts.values, causes: counts.causes, notes: 0,
    ...(realizations.length ? { realizes: realizations } : {}), ...(colliding.length ? { colliding } : {}), ...(pointers.length ? { pointers } : {}) };
  const result = (extra = {}) => withQuestions({ ...revised, revisedByChange: true, change: summary, events: { ...receipt, ...extra.events }, coverage: coverage(stored, previous),
    ...(extra.graph ? { graph: extra.graph } : {}), ...(extra.failure ? { partial: true, failure: extra.failure } : {}) });
  if (!notes.length && !input.graph) return result();
  if (!input.graph) return result({ events: { conclusions: unstoredLine(notes.length) } });
  // The graph: rebound to the revision first, so the notes can name the Events it added.
  const scopes = [...new Set(input.graph.accessScopes)].sort();
  let graphHash = input.graph.graphHash;
  let check;
  try {
    const prior = service.narrativeRevisionReceipt?.(`${input.requestId}:rebind`) ?? null;
    const head = prior ? { graphHash: prior.previousGraphHash } : await resolveAppendHead(service, graphHash, `${input.requestId}:rebind`);
    const bind = (at) => rebindNarrativeGraph(service, { requestId: `${input.requestId}:rebind`, graphHash: at, modelHash, accessScopes: scopes,
      reason: clip(`Events recorded: ${change.reason}`, 4_000) })
      .catch((error) => { if (/already bound to this model/u.test(error.message)) return { graphHash: at }; throw error; });
    // Sent together with a call that has since bound the graph to another branch of the model: this branch keeps its
    // graph from the revision named, as the model keeps both, and the conclusions are stored.
    const rebound = await bind(head.graphHash).catch((error) => { if (head.graphHash === graphHash || !headWhenSent(graphHash)) throw error; return bind(graphHash); });
    graphHash = rebound.graphHash;
    check = rebound.revisionCheck;
  } catch (error) {
    return result({ graph: { graphHash, rebound: false }, failure: { stage: 'rebind', message: error.message },
      events: { conclusions: `The model revision is stored (${modelHash}), but the graph was not rebound: rebind it with life_narrative_rebind to ${modelHash}${notes.length ? `, then store the ${notes.length} conclusion(s) with life_understanding_record (kind interpretation, about event:<id> and referent:<who>)` : ''}.` } });
  }
  if (!notes.length) return boundGraphResult(await result({ graph: { graphHash, rebound: true } }), check);
  let written = 0;
  try {
    const batches = Array.from({ length: Math.ceil(notes.length / NOTES_PER_WRITE) }, (_, index) => notes.slice(index * NOTES_PER_WRITE, (index + 1) * NOTES_PER_WRITE));
    await storeMissing(batches, async (batch, index) => {
      const done = await recordUnderstanding(service, { graphHash, requestId: index ? `${input.requestId}:notes-${index + 1}` : `${input.requestId}:notes`, accessScopes: scopes,
        holder: input.holder, notes: batch });
      graphHash = done.graphHash; written += batch.length;
    });
    return boundGraphResult(await result({ graph: { graphHash, rebound: true, noteIds: notes.map((note) => note.nodeId) }, events: { notes: written } }), check);
  } catch (error) {
    const missing = notes.length - written - (error.standing ?? 0);
    return result({ graph: { graphHash, rebound: true }, failure: { stage: 'notes', message: error.message },
      events: { notes: written, conclusions: requestIdTaken(error)
        ? `The model revision is stored and the graph rebound. The conclusions that requestId ${input.requestId} recorded before stand, and ${missing} of this call, among them one that says something else, were not recorded: send what is new with a new requestId, or with life_understanding_record, where a note can supersede the one it corrects.`
        : notesStored(error) ? `The model revision is stored and the graph rebound. The conclusions that requestId ${input.requestId} recorded before stand, and this call added ${addedNow(written)}: send one that says something else with a new requestId, or with life_understanding_record, where a note can supersede the one it corrects.`
        : `The model revision is stored and the graph rebound, but ${missing} conclusion(s) were not: call life_events_record again with exactly the same input, requestId included, or store them with life_understanding_record.` } });
  }
}

export const eventsRecordDescription = 'Say what happened, what exists and where: record Events, each with what it moved, who took part, where it happened, what led to it and what someone concluded, many in one call and one model revision. Each Event has a label (what happened, in a sentence), a start and an end after it, and lies within another Event (within, default the accepted-world root). people names who and what takes part, each with an optional role. things records what exists that is not a person (a place, an institution, a household, a machine, a document, an object): a label and a kind, the larger Thing it lies within (a room within a house, a house within a town), and when it exists (default the span of what it lies within, or of the world); a place may give a frame, saying in words where its origin is and which way x and y run (unit, default m), and anything within a place with a frame may give at, its coordinates there. place on an Event names the place it happens in; at on a person or Thing taking part says where they stand in that place, as [x, y] or [x, y, z] in its frame. A call may give things alone. life_values_record opens a process of a Thing with process {subject}. moves names the processes it changed: before is recorded as a value at start and after as a value at end, a number for a quantity or scale and a state key for a set of states, the same as a life_values_record point; the process must exist (life_values_record opens processes). causedBy names earlier Events, in the model or this call, it follows from, as a causal link without a weight; life_cause_record weighs causes. concluded is what a person took from it, in their own terms ("people leave"): with graph {graphHash, accessScopes} it is stored as an interpretation note held by holder, about the Event and the person, and the graph is rebound to the new revision; without graph the Events and values are still written and the reply says how to store it. tag (source, inferred, invented, exploring, sketch; default sketch) says what the Event rests on. Omit the Event id or use a new one for a different occurrence. An existing id updates the same Event or Thing. To move an Event to a separate interval give revises {start, end} with its previous dates. The reply is short: the Event ids, how many values and notes were written, a few pointers, and the coverage report shared with life_values_record. Serves any world: a life, a company, a market, a war.';
