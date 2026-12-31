// The least a story's people must have, read from ordinary model records (docs/PROCESS-BREAKDOWN.md, Part 8). Every
// person in the accepted world needs the nine slow processes of a life, each with values over time, at least one
// process of their own, and Cuts read over their life for what they want, how they see their wants' fulfilment, what
// they see as threatened and what they feel. A person is a referent from the person template (`.person.` in its id)
// or one whose continuity is a human life or a person; institutions, objects and relationships are Things, and are
// not held to this. The coverage report names each person's gaps, and in a story the pass is not done while any
// remain. Anyone can do more, or carve a life differently; this is the floor.
import { SLOW_PROCESSES, contextKindOf, eventDescendants, indexModel, readPerson, readingCut } from './model-questions.mjs';
import { PERSON_CUT_FAMILIES, cutFamily } from './cut-family.mjs';
import { isLife } from './process-root.mjs';
import { thingKind } from './thing-lines.mjs';

const HUMAN = /\b(human|person)\b/iu;
const TEMPLATE_PARTS = new Set(['inner', 'speech']);
// The Cut families a life is read through, and which one a Cut is, are in cut-family.mjs: the open questions read
// them the same way.
export { PERSON_CUT_FAMILIES, cutFamily };

const words = (text) => String(text ?? '').toLowerCase().split(/[^a-z0-9]+/u).filter(Boolean);
// The slow process a process stands for: one of its id's last segments, or its label's words, without the name of the
// person where the label begins with it (Francis Place).
export function slowKeyOf(process, person = null) {
  const segments = String(process.id).toLowerCase().split('.');
  const fromId = SLOW_PROCESSES.find((key) => segments.slice(-2).includes(key));
  if (fromId) return fromId;
  const label = String(process.scale?.label ?? ''); const [name, ...rest] = label.split(': ');
  const said = words(rest.length && String(person?.boundary ?? '').startsWith(name) ? rest.join(': ') : label);
  return words(label).length <= 3 ? SLOW_PROCESSES.find((key) => said.includes(key)) ?? null : null;
}

export function peopleOf(index) {
  return [...index.referents.values()].filter((referent) => {
    if (!referent.lifecycle_event_id || thingKind(referent)) return false;
    const kind = contextKindOf(index, referent.lifecycle_event_id);
    if (kind && kind !== 'accepted_world') return false;
    return /\.person\./u.test(referent.id) || HUMAN.test(referent.continuity_criterion ?? '');
  });
}

// Compare only the same question, unit, answers and perspective. An inner perspective's readings can follow a
// person's life too; they need not appear among the coverage report's accepted-world tracks. Conditioned threat
// readings retain the parent question and opened answer, rather than the parent's changing per-interval Cut id.
function comparableKey(index, cut) {
  let root = cut.parent_event_id;
  for (let step = 0; step < 256 && root && !index.rootKinds.has(root); step += 1) root = [...(index.parents.get(root) ?? [])][0];
  const signature = (item) => [String(item?.question ?? '').trim().toLowerCase(), item?.unit ?? null,
    (item?.answers ?? []).map((answer) => answer.key).sort()];
  const parent = cut.conditioning ? index.cuts.find((item) => item.id === cut.conditioning.cut_id) : null;
  return JSON.stringify([root ?? null, ...signature(cut), cut.conditioning ? [signature(parent), cut.conditioning.answer_key] : null]);
}

function followsLife(readings, life) {
  if (!Number.isFinite(life?.start) || !Number.isFinite(life?.end) || !(life.end > life.start)) return false;
  const intervals = readings.map(({ event }) => event?.interval)
    .filter((interval) => Number.isFinite(interval?.start) && Number.isFinite(interval?.end) && interval.end > interval.start);
  if (new Set(intervals.map((interval) => interval.start)).size < 2) return false;
  const pieces = intervals.map(({ start, end }) => [Math.max(start, life.start), Math.min(end, life.end)])
    .filter(([start, end]) => end > start).sort((a, b) => a[0] - b[0]);
  let at = life.start, covered = 0;
  for (const [start, end] of pieces) if (end > at) { covered += end - Math.max(start, at); at = end; }
  // Match the time schedule's rounding allowance; isolated moments cannot stand for the rest of a life.
  return covered >= 0.99 * (life.end - life.start);
}

// What one person has and lacks. `tracks` are the coverage report's records, which carry their subject.
export function personGaps(model, index, tracks, person) {
  const scaffoldPrefix = person.id.replace(/^referent\./u, '');
  // The life as a process (the person's age) is the root of their processes, not one of them.
  const own = (model.processes ?? []).filter((process) => !isLife(process) && (process.scale?.subject_referent_id === person.id
    || String(process.id).startsWith(`${scaffoldPrefix}.`)));
  const valued = new Map(tracks.filter((track) => track.kind === 'values').map((track) => [track.id, track.times.length]));
  const read = readPerson(index, person.id);
  // The Event-based person template remains supported, but opening one child is not development over time.
  // It needs finer dated Events at two distinct starts; structural holders and lens readings do not count.
  const opened = (key) => {
    const root = read.slow?.[key]?.eventId;
    if (!root) return false;
    const times = [...eventDescendants(index, root)].map((id) => index.events.get(id))
      .filter((event) => event && !/\.is\.[a-z_-]+$/u.test(event.id) && !index.readings.has(event.id)
        && Number.isFinite(event.interval?.start)).map((event) => event.interval.start);
    return new Set(times).size >= 2;
  };
  const lifeEvent = (id) => index.events.get(`event.${id}`) ?? null;
  const slow = new Map(SLOW_PROCESSES.map((key) => [key, own.filter((process) => slowKeyOf(process, person) === key)]));
  const missingSlow = SLOW_PROCESSES.filter((key) => !slow.get(key).length && !read.slow?.[key]?.eventId);
  const unvaluedSlow = SLOW_PROCESSES.filter((key) => !missingSlow.includes(key) && !opened(key)
    && !slow.get(key).some((process) => (valued.get(process.id) ?? 0) >= 2));
  const followed = (process) => (valued.get(process.id) ?? 0) >= 1
    || [...(index.children.get(lifeEvent(process.id)?.id) ?? [])].length > 0 || (index.cutsByEvent.get(`event.${process.id}`) ?? []).length > 0;
  // The starting carve life_people_record opens for everyone (how they respond, speech) is not yet theirs alone.
  const ownProcesses = own.filter((process) => !slowKeyOf(process, person) && !/\.life\.index$/u.test(process.id) && !TEMPLATE_PARTS.has(process.scale?.person_part) && followed(process));
  const readings = read.cuts.filter(({ cut }) => !readingCut(index, cut));
  const cuts = readings.map(({ cut }) => cut);
  const families = new Set(cuts.map(cutFamily).filter(Boolean));
  const missingFamilies = PERSON_CUT_FAMILIES.map(([family]) => family).filter((family) => !families.has(family));
  const life = person.interval ?? read.life?.interval;
  const lifeSpanUnresolved = !Number.isFinite(life?.start) || !Number.isFinite(life?.end) || !(life.end > life.start);
  const ownIds = new Set(own.map((process) => process.id));
  const frameEvent = (event) => !event || event.id === read.life?.id || /\.is\.[a-z_-]+$/u.test(event.id) || index.readings.has(event.id);
  const hasMovingEvent = [...index.events.values()].some((event) => !frameEvent(event)
    && ((event.process_ids ?? []).some((id) => ownIds.has(id))
      || (event.observation_process_ids ?? []).some((id) => ownIds.has(id))
      || (event.levels ?? []).some((level) => ownIds.has(level.process_id))))
    || SLOW_PROCESSES.some((key) => opened(key));
  const noEventsMovingProcesses = ownIds.size > 0 && !hasMovingEvent;
  const unfollowedFamilies = PERSON_CUT_FAMILIES.map(([family]) => family).filter((family) => {
    if (!families.has(family)) return false;
    const groups = new Map();
    for (const reading of readings.filter(({ cut }) => cutFamily(cut) === family)) {
      const key = comparableKey(index, reading.cut);
      groups.set(key, [...(groups.get(key) ?? []), reading]);
    }
    return ![...groups.values()].some((group) => followsLife(group, life));
  });
  return { id: person.id, name: person.boundary ? String(person.boundary).split(/[,(]/u)[0].trim() : person.id, missingSlow, unvaluedSlow,
    ownProcesses: ownProcesses.length, missingFamilies, unfollowedFamilies,
    ...(noEventsMovingProcesses ? { noEventsMovingProcesses: true } : {}),
    ...(lifeSpanUnresolved ? { lifeSpanUnresolved: true } : {}),
    complete: !missingSlow.length && !unvaluedSlow.length && ownProcesses.length > 0 && !missingFamilies.length && !unfollowedFamilies.length && !noEventsMovingProcesses && !lifeSpanUnresolved };
}

export function peopleCheck(model, index, tracks) {
  const people = peopleOf(index).map((person) => personGaps(model, index, tracks, person));
  return { people: people.length, incomplete: people.filter((person) => !person.complete) };
}

// One named person in the model that holds their life, by the same measure: an author in a life model of their own,
// say. Null when the model holds no such referent. A process's dated values count together, every holder's, as in the
// coverage report.
export function personGapsIn(model, personId) {
  const index = indexModel(model);
  const person = index.referents.get(personId);
  if (!person) return null;
  const times = new Map();
  for (const series of model?.value_series ?? []) times.set(series.process_id, [...(times.get(series.process_id) ?? []), ...(series.points ?? []).map((point) => point.time)]);
  return personGaps(model, index, [...times].map(([id, list]) => ({ kind: 'values', id, times: [...new Set(list)] })), person);
}

// What a person lacks, each gap named, in the order the work should go.
export function personGapParts(person) {
  const parts = [];
  if (person.missingSlow.length) parts.push(`no ${person.missingSlow.join(', ')}`);
  if (person.unvaluedSlow.length) parts.push(`no values over time for ${person.unvaluedSlow.join(', ')}`);
  if (!person.ownProcesses) parts.push('no process of their own');
  if (person.missingFamilies.length) {
    const names = person.missingFamilies.map((family) => PERSON_CUT_FAMILIES.find(([key]) => key === family)[2]);
    parts.push(`no Cuts for ${names.join(', ')}`);
  }
  if (person.unfollowedFamilies.length) parts.push(`no comparable readings across the life for ${person.unfollowedFamilies.join(', ')}`);
  if (person.noEventsMovingProcesses) parts.push('no Events moving their processes');
  if (person.lifeSpanUnresolved) parts.push('life span undated or unresolved');
  return parts;
}

// What the least is, in the words a refusal uses (checklist-hold.mjs, revision-pass.mjs).
export const LEAST_A_LIFE_NEEDS = 'the nine slow processes with values across the life, a process of their own, Events that move them, and Cuts read across the life for what they want, how they see their wants\' fulfilment, what they see as threatened and what they feel';

// One line naming what a person lacks.
export function personGapText(person) {
  // In brackets, so that a list of people cut short for a reply ends on a whole person and not on a name.
  return `${person.name} (${personGapParts(person).join('; ')})`;
}
