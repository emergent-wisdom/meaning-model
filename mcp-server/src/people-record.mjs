// Saying who someone is, across their whole life, in one small call.
//
// A person has a lifecycle Event from birth or the start of observed history to the end of what is modelled. One
// call records many people as one model revision. Each gets, by default, what a life needs (the process breakdown,
// Part 3 and Part 8): the nine slow processes, each a 0 to 10 scale about the person held by an Event `.is.<key>`
// inside the life, as the person template lays them out, and an Event `.is.speech` for the Cuts of their register; and
// the inner starting carve, six slow processes about how the person responds. The caller may name their own processes
// instead, and the relationships that mattered, each a process of this person about another. First guesses of the
// values go through the code of life_values_record, so the same rules apply.
//
// The life is a process too, as the world history stores one: the person's age, with each of the person's processes
// filed under it by a decomposition edge, and the life itself under the whole when the model has one (process-root.mjs).
//
// Recording a person again adds to them: a process the model has is kept and takes the new values, and nothing is
// duplicated. Refused only what makes a record invalid: an end not after the birth, an unknown containing Event or
// other person, a life outside the world, a value outside its scale or not one of its states.
import { createHash } from 'node:crypto';
import * as z from 'zod/v4';
import { applyModelChange } from './model-change.mjs';
import { newProcess, seriesIdOf, valuesChange, VALUE_TAGS } from './values-record.mjs';
import { COVERAGE_START, FILED_FOR_NOW, LIFE_PART, birthOfLife, edgeId, isLife, rootProcess } from './process-root.mjs';
import { acceptedWorldRoots, fitsWithin, idFromName, namesIn, outsideWorld, plainName, slug } from './events-record.mjs';
import { INNER_PROCESSES, SLOW_PROCESSES } from './model-questions.mjs';
import { textStart } from './paging.mjs';
import { isPersonReferent } from './thing-lines.mjs';
import { clipBytes } from './carve-record.mjs';

const POINTERS = 3;
const HASH = '0'.repeat(64);
const digest = (parts, length = 8) => createHash('sha256').update(JSON.stringify(parts)).digest('hex').slice(0, length);
const clip = (text, max) => { const value = String(text).replace(/\s+/gu, ' ').trim(); return value.length > max ? `${textStart(value, max - 1)}…` : value; };

// The nine slow processes, each a starting scale: what it covers (the person template's words), and its two ends.
export const SLOW_SCALES = Object.freeze({
  body: ['growth, embodiment, physical capacity, disability, aging and mortality', 'gravely ill, disabled or dying', 'in full health and strength'],
  kin: ['family, household, dependency, support and rupture', 'no family to rely on, or a family that harms', 'held by close, supportive kin'],
  partnership: ['joint relationships and their reading of them', 'no partner, or a partnership that harms', 'a close, secure partnership'],
  work: ['roles, projects, labour, duties and institutional work', 'no work, or work that crushes', 'secure work that is their own'],
  place: ['residence, presence, access, travel and spatial constraint', 'uprooted, unsafe or with nowhere to live', 'settled in a place that is theirs'],
  means: ['money, time, tools, capacity, debt and runway', 'destitute, in debt beyond reach', 'more than enough, with reserves'],
  knowledge: ['perception, belief, learning, correction and capability', 'without schooling or skill', 'learned and highly skilled'],
  standing: ['office, audience, recognition and reputation', 'outcast or disgraced', 'esteemed and recognised'],
  meaning: ['aims, commitments and self-understanding', 'no purpose; life feels empty', 'a clear purpose they live by'],
});
// The inner starting carve: how the person responds, each a slow process about them.
export const INNER_SCALES = Object.freeze({
  trust: ['what they expect of other people', 'expects betrayal', 'expects good faith'],
  safety: ['how safe the world feels to them', 'in danger everywhere', 'at ease'],
  worth: ['what they believe they deserve', 'nothing', 'the best there is'],
  agency: ['whether they believe their effort changes anything', 'nothing they do matters', 'they shape what happens'],
  feeling: ['how they carry what they feel', 'hides everything and stays down long', 'shows it and recovers fast'],
  'self-image': ['how close the story they tell about themselves is to what happened', 'far from it', 'the same'],
});
const SPEECH = 'speech';
const RELATIONSHIP = ['how close and how trusting', 'distant, and expects harm from them', 'close, and expects good faith from them'];
const scaleOf = ([, low, high]) => ({ minimum: 0, maximum: 10, anchors: [[0, low], [10, high]] });

const hash = z.string().regex(/^[a-f0-9]{64}$/u);
const recordId = z.string().trim().min(1).max(512);
const key = z.string().regex(/^[a-z][a-z0-9_-]{0,63}$/u);
const reading = z.union([z.number().finite(), z.string().trim().min(1).max(64)]);
const pairs = z.array(z.union([z.tuple([z.number().finite(), reading]), z.tuple([z.number().finite(), reading, z.enum(VALUE_TAGS)])])).min(1).max(500)
  .describe('[time, value] pairs, a number for a scale or a state key for a set of states; a third element tags it (default sketch).');
export const peopleRecordSchema = z.object({
  requestId: z.string().min(1).max(256),
  previousModelHash: hash,
  holder: z.string().trim().min(1).max(200).describe('Whose account this is, such as the model you are. The values are held by this holder.'),
  reason: z.string().trim().min(1).max(4_000).optional().describe('Why these people are recorded; made from their names when left out.'),
  people: z.array(z.object({
    id: recordId.optional().describe('The referent id. Made from the name when left out (person.<name>); a person the model has is added to.'),
    name: z.string().trim().min(1).max(200),
    who: z.string().trim().min(1).max(500).optional().describe('One line: who they are.'),
    born: z.number().finite().optional().describe('Birth time. Use observedFrom instead if birth is unknown.'),
    observedFrom: z.number().finite().optional().describe('First time covered when birth is unknown. No age is inferred.'),
    until: z.number().finite().describe('End of the modeled life, after born or observedFrom.'),
    within: recordId.optional().describe('The Event the life lies in. Default: the accepted-world root.'),
    processes: z.union([z.boolean(), z.array(z.object({
      key: key.describe('Short key; the process id is <person id>.<key>.'),
      label: z.string().trim().min(1).max(200).optional(),
      meaning: z.string().trim().min(1).max(1_000).optional(),
      unit: z.string().trim().min(1).max(300).optional().describe('For an empirical number; needs values in this call.'),
      scale: z.object({ minimum: z.number().finite(), maximum: z.number().finite(),
        anchors: z.array(z.tuple([z.number().finite(), z.string().trim().min(1).max(300)])).min(2).max(16) }).strict().optional(),
      states: z.array(z.tuple([z.string().regex(/^[a-z][a-z0-9_]{0,63}$/u), z.string().trim().min(1).max(500)])).min(2).max(32).optional(),
    }).strict()).max(64)]).optional().describe('Default: what a life needs. false for none, or a list of your own; a key of the default (body, kin, ..., speech, trust, ...) without a measure takes the default.'),
    inner: z.boolean().optional().describe('Default true: also open the inner starting carve (trust, safety, worth, agency, feeling, self-image).'),
    values: z.record(z.string().trim().min(1).max(512), pairs).optional().describe('First guesses by process: a short key (body, trust, ...) or a full process id.'),
    relationships: z.array(z.object({
      with: recordId.describe('A person of the model or of this call: their id, or the name it was made from.'),
      label: z.string().trim().min(1).max(200).optional(),
      values: pairs.optional(),
    }).strict()).max(32).optional().describe('A process of this person about another: how close and how trusting, as this person feels it, 0 to 10.'),
  }).strict().refine(p => (p.born === undefined) !== (p.observedFrom === undefined), 'Supply exactly one of born or observedFrom.')).min(1).max(100),
}).strict();

const lastSegment = (id) => String(id).split('.').filter(Boolean).at(-1).toLowerCase().replace(/[^a-z0-9_-]+/gu, '-').replace(/^-+|-+$/gu, '') || digest([id], 6);
const nameOf = (referent) => String(referent?.boundary ?? referent?.id ?? '').split(/[,(]/u)[0].trim() || referent?.id;
const ours = (record) => (record?.provenance ?? []).some((line) => / life_people_record by /u.test(String(line)));
// The label and description this tool gave a life, which follow what is recorded; ones written since stay.
const LIFE_TEXT = /^The life of (.+), (?:birth unknown, observed )?from \S+ to \S+\.$/su;
// The engine takes 1,024 bytes for the line that says who someone is. A longer one is cut, and is whole in the description
// of their life, where it is read again when nothing new is said about them.
const LINE_BYTES = 1_024;
const asLine = (text) => (Buffer.byteLength(text, 'utf8') > LINE_BYTES ? clipBytes(text, LINE_BYTES) : text);
const wholeLine = (person, life) => {
  const told = LIFE_TEXT.exec(life?.description ?? '')?.[1];
  return told && told !== person.boundary && asLine(told) === person.boundary ? told : person.boundary;
};
const nameInLabel = (life) => /^(.+)'s life$/su.exec(life?.boundary ?? '')?.[1];
const ourLabel = (life, person) => {
  const name = nameInLabel(life);
  return !life.boundary || (name !== undefined && (String(person?.boundary ?? '').startsWith(name) || (LIFE_TEXT.test(life.description ?? '') && life.description.startsWith(`The life of ${name},`))));
};

// The change for one call: the people, their lives and holder Events, their processes and values, in one revision.
export function peopleChange(previous, input) {
  const mm = previous?.meaning_model;
  if (!mm) throw new Error('The model has no meaning_model to hold people; register a model with one (the first write\'s seed has one).');
  const events = new Map((mm.events ?? []).map((event) => [event.id, event]));
  const referents = new Map((mm.referents ?? []).map((referent) => [referent.id, referent]));
  const processes = new Map((previous.processes ?? []).map((process) => [process.id, process]));
  const bindingIds = new Set((mm.event_referent_bindings ?? []).map((binding) => binding.id));
  const relations = mm.event_relations ?? [];
  const holder = input.holder;
  const provenance = [`sketch: life_people_record by ${holder}`];

  // Ids first, so a relationship may name a person of the same call.
  const claimed = new Map();
  const madeId = (name) => idFromName('person', name, namesIn(referents, events, claimed));
  const entries = input.people.map((person, index) => {
    const id = person.id ?? madeId(person.name);
    claimed.set(id, person.name);
    const where = `people[${index}] (${id})`;
    if ((person.born === undefined) === (person.observedFrom === undefined)) throw new Error(`${where}: supply exactly one of born or observedFrom.`);
    const start = person.born ?? person.observedFrom;
    const field = person.born === undefined ? 'observedFrom' : 'born';
    if (!(person.until > start)) throw new Error(`${where}: until ${person.until} is not after ${field} ${start}; a life lasts, so give until after ${field} (the death, or the end of what is modelled).`);
    return { ...person, id, index, where, base: id.replace(/^referent\./u, ''), interval: { start, end: person.until },
      relationships: (person.relationships ?? []).map((relationship) => ({ ...relationship })) };
  });
  const byId = new Map();
  for (const entry of entries) {
    if (byId.has(entry.id)) throw new Error(`${entry.where} has the id of people[${byId.get(entry.id).index}]; give each person of one call their own id${entry.id === madeId(entry.name) ? ' (two people with one name need an id each)' : ''}.`);
    byId.set(entry.id, entry);
  }
  // A person is named by their id, by the name an id is made from, by their name as recorded, or by part of it when
  // only one person fits ("Ada Lovelace" for "Augusta Ada King, Countess of Lovelace").
  const words = (text) => String(text ?? '').normalize('NFKD').toLowerCase().split(/[^a-z0-9]+/u).filter(Boolean);
  const known = [...entries.map((entry) => ({ id: entry.id, name: entry.name })),
    ...[...referents.values()].filter((referent) => !byId.has(referent.id)).map((referent) => ({ id: referent.id, name: nameOf(referent) }))];
  const resolvePerson = (name) => {
    if (byId.has(name) || referents.has(name)) return name;
    const made = madeId(name);
    if (byId.has(made) || referents.has(made)) return made;
    const asked = words(name);
    if (!asked.length) return null;
    const fitting = (list) => {
      const same = list.filter((person) => words(person.name).join(' ') === asked.join(' '));
      return same.length === 1 ? same : list.filter((person) => { const have = new Set([...words(person.name), ...words(person.id)]); return asked.every((word) => have.has(word)); });
    };
    // The people first: a place or a Thing may bear the same name.
    const people = fitting(known.filter((one) => byId.has(one.id) || isPersonReferent(referents.get(one.id))));
    const fits = people.length ? people : fitting(known);
    return (fits.length === 1 ? fits[0] : fits.find((person) => person.id === `person.${slug(name)}`))?.id ?? null;
  };
  // A relationship that cannot be written is left out and named; the people are recorded.
  const leftOut = [];
  // So is what is given for a process the model has, which stays as it is, when it differs from what is stored.
  const notTaken = (at, processId, { label, meaning, unit, scale, states }) => {
    const held = processes.get(processId); const bounds = held.value_type?.bounds; const says = (key, text) => held.scale?.[key] === text;
    const differs = [label && !says('label', label) && 'label', meaning && !String(held.scale?.semantic_role ?? '').includes(meaning) && 'meaning', unit && unit !== held.unit && 'unit',
      scale && (scale.minimum !== bounds?.minimum || scale.maximum !== bounds?.maximum || (scale.anchors ?? []).some(([value, text]) => !says(`anchor:${value}`, text))) && 'scale',
      states && states.some(([state, text]) => !says(`state:${state}`, text)) && 'states'].filter(Boolean);
    if (differs.length) leftOut.push(`${at}: the model has ${processId} already, so its ${differs.join(', ')} as given here ${differs.length > 1 || states ? 'are' : 'is'} left out. life_model_revise changes a process that is open${scale ? ', and life_values_record widens its scale (process: {scale})' : ''}.`);
  };
  const personName = (id) => byId.get(id)?.name ?? nameOf(referents.get(id));

  const containsInto = new Map(); const containsFrom = new Map();
  for (const relation of relations) if (relation.kind === 'contains') {
    containsInto.set(relation.target_event_id, [...(containsInto.get(relation.target_event_id) ?? []), relation]);
    containsFrom.set(relation.source_event_id, [...(containsFrom.get(relation.source_event_id) ?? []), relation]);
  }
  const worldRoots = acceptedWorldRoots(mm, (id) => events.has(id));
  const upsert = { referents: [], events: [], event_relations: [], event_referent_bindings: [], processes: [], decomposition: [] };
  const upsertedEvents = new Map();
  const putEvent = (record) => { upsertedEvents.set(record.id, record); };
  const removeRelations = [];
  const plans = new Map(); // process id -> { entry, key, spec, part, about }
  let free = 0;

  for (const entry of entries) {
    const { where, base, interval, name } = entry;
    const ofOthers = new Set(upsertedEvents.keys());
    const before = referents.get(entry.id);
    const lifeId = before?.lifecycle_event_id ?? `event.${base}.life`;
    const oldLife = events.get(lifeId);
    // A new name takes the place of the old one in the line that says who they are, and in their life. A name whose words
    // are all in that line, such as the first name alone, changes neither.
    const stored = before ? wholeLine(before, oldLife) : null;
    const oldName = stored === null ? null : [nameInLabel(oldLife), nameOf(before)].find((item) => item && stored.startsWith(item)) ?? null;
    const sameName = !entry.who && oldName !== null && plainName(name).split(' ').every((word) => plainName(stored).split(' ').includes(word));
    const line = entry.who ? `${name}, ${entry.who}` : stored === null ? name : sameName || oldName === null || !ours(oldLife) ? stored : `${name}${stored.slice(oldName.length)}`;
    upsert.referents.push(before
      ? { ...structuredClone(before), boundary: asLine(line), interval, lifecycle_event_id: lifeId, provenance: [...new Set([...provenance, ...(before.provenance ?? [])])] }
      : { id: entry.id, boundary: asLine(line), continuity_criterion: 'one continuous human life', interval, lifecycle_event_id: lifeId,
        uncertainty: { kind: 'unknown' }, authority: null, provenance });

    // The life, merged into the one the model has so its other fields stay.
    const observed = entry.observedFrom !== undefined;
    if (!observed && oldLife?.provenance?.includes(COVERAGE_START) && entry.born > oldLife.interval?.start) {
      throw new Error(`${where}: birth cannot follow the first observation at ${oldLife.interval.start}. Check the dates or correct observedFrom first.`);
    }
    if (observed && birthOfLife(oldLife) !== null) {
      throw new Error(`${where}: the existing life already has a birth. Keep born when updating it.`);
    }
    const lifeText = `The life of ${line}, ${observed ? 'birth unknown, observed ' : ''}from ${interval.start} to ${entry.until}.`;
    const lifeSources = new Set([...provenance, ...(oldLife?.provenance ?? [])]);
    if (observed) lifeSources.add(COVERAGE_START);
    else lifeSources.delete(COVERAGE_START);
    putEvent(oldLife
      ? { ...structuredClone(oldLife), interval, ...(ours(oldLife) && ourLabel(oldLife, before) ? { boundary: `${sameName ? oldName : name}'s life` } : {}),
        ...(ours(oldLife) && (!oldLife.description || LIFE_TEXT.test(oldLife.description)) ? { description: lifeText } : {}), provenance: [...lifeSources] }
      : { id: lifeId, boundary: `${name}'s life`, description: lifeText, interval, participants: { subject: entry.id }, process_ids: [], observation_process_ids: [],
        region: null, substrate: null, provenance: [...lifeSources] });
    const lifeBinding = `binding.${base}.life.subject`;
    if (!oldLife && !bindingIds.has(lifeBinding)) {
      upsert.event_referent_bindings.push({ id: lifeBinding, target: { kind: 'event', event_id: lifeId }, role: 'subject', referent_id: entry.id,
        binding_type: 'lifecycle_subject', interval, uncertainty: { kind: 'unknown' }, authority: null, provenance });
    }

    // Where the life lies, by the rule of life_events_record.
    let parent = entry.within ?? null;
    if (parent) {
      if (parent === lifeId) throw new Error(`${where}: a life cannot lie within itself; name the Event that contains it.`);
      if (!events.has(parent)) throw new Error(`${where}: within names ${parent}, which is not an Event of the model; name an Event that contains the life, or leave within out for the accepted world.`);
    } else if (oldLife && containsInto.get(lifeId)?.length) {
      for (const relation of containsInto.get(lifeId)) {
        const span = events.get(relation.source_event_id)?.interval;
        if (!fitsWithin(span, interval)) throw new Error(`${where} (${entry.interval.start} to ${entry.until}) would lie outside ${relation.source_event_id} (${span.start} to ${span.end}), which contains the life: give within an Event that covers it, or keep the dates.`);
      }
    } else {
      const holding = worldRoots.filter((rootId) => fitsWithin(events.get(rootId)?.interval, interval));
      if (holding.length) parent = holding[0];
      else if (worldRoots.length) {
        const root = worldRoots[0];
        throw new Error(outsideWorld(where, interval, root, events.get(root).interval, `recording ${root} again with life_events_record (its id, its label and a wider start or end) before this call`));
      } else free += 1;
    }
    if (parent) {
      const span = events.get(parent).interval;
      if (!fitsWithin(span, interval)) throw new Error(`${where} (${entry.interval.start} to ${entry.until}) lies outside ${parent} (${span.start} to ${span.end}), which contains the life: give within an Event whose interval covers it, or change the dates.`);
      const current = containsInto.get(lifeId) ?? [];
      if (!current.some((relation) => relation.source_event_id === parent)) {
        removeRelations.push(...current.map((relation) => relation.id).filter((id) => id !== `relation.within.${lifeId}`));
        upsert.event_relations.push({ id: `relation.within.${lifeId}`, kind: 'contains', source_event_id: parent, target_event_id: lifeId,
          description: null, authority: null, uncertainty: { kind: 'unknown' }, provenance });
      }
    }

    // What the life already holds keeps fitting it: a holder spanning the old life spans the new one, anything else must
    // still lie inside.
    const spansOld = (event) => oldLife?.interval && event.interval?.start === oldLife.interval.start && event.interval?.end === oldLife.interval.end;
    for (const relation of containsFrom.get(lifeId) ?? []) {
      const inner = events.get(relation.target_event_id);
      if (!inner?.interval) continue;
      if (/\.is\.[a-z_-]+$/u.test(inner.id) && spansOld(inner)) { putEvent({ ...structuredClone(upsertedEvents.get(inner.id) ?? inner), interval }); continue; }
      if (!fitsWithin(interval, inner.interval)) throw new Error(`${where}: ${inner.id} (${inner.interval.start} to ${inner.interval.end}) lies in this life and would fall outside ${entry.interval.start} to ${entry.until}: give a start and until that cover it, or move that Event first.`);
    }
    if (oldLife?.interval) {
      for (const binding of mm.event_referent_bindings ?? []) {
        const target = binding.target?.event_id;
        if (!binding.interval || !target || !upsertedEvents.has(target) || ofOthers.has(target) || binding.interval.start !== oldLife.interval.start || binding.interval.end !== oldLife.interval.end) continue;
        upsert.event_referent_bindings.push({ ...structuredClone(binding), interval });
      }
    }

    // Which processes: what a life needs by default, or the caller's own; the inner carve unless left out.
    const listed = entry.processes === false ? [] : Array.isArray(entry.processes) ? entry.processes : [...SLOW_PROCESSES, SPEECH].map((item) => ({ key: item }));
    const items = [...listed];
    if (entry.inner !== false) for (const item of INNER_PROCESSES) if (!items.some((other) => other.key === item)) items.push({ key: item });
    const seen = new Set();
    for (const item of items) {
      if (seen.has(item.key)) throw new Error(`${where}: processes names ${item.key} twice; give each key once.`);
      seen.add(item.key);
      const measured = item.unit || item.scale || item.states;
      const holds = SLOW_PROCESSES.includes(item.key) || item.key === SPEECH;
      const part = SLOW_PROCESSES.includes(item.key) ? 'slow' : INNER_PROCESSES.includes(item.key) ? 'inner' : item.key === SPEECH ? 'speech' : 'own';
      if ([item.unit, item.scale, item.states].filter(Boolean).length > 1) throw new Error(`${where}: processes.${item.key} gives more than one of unit, scale and states; give one.`);
      const processId = item.key === SPEECH && !measured ? null : `${base}.${item.key}`;
      if (processId && !processes.has(processId) && !plans.has(processId)) {
        let spec;
        if (measured) spec = { label: item.label ?? `${name}: ${item.key}`, ...(item.unit ? { unit: item.unit } : {}), ...(item.scale ? { scale: item.scale } : {}), ...(item.states ? { states: item.states } : {}), meaning: item.meaning };
        else if (part === 'slow') spec = { label: item.label ?? `${name}: ${item.key}`, scale: scaleOf(SLOW_SCALES[item.key]),
          meaning: item.meaning ?? `${SLOW_SCALES[item.key][0]}; a starting scale for how this part of their life stands, to open into its parts where the life turns on it` };
        else if (part === 'inner') spec = { label: item.label ?? `${name}: ${item.key}`, scale: scaleOf(INNER_SCALES[item.key]),
          meaning: item.meaning ?? `${INNER_SCALES[item.key][0]}; a starting carve of how they respond, to replace with their own where the person calls for it` };
        else throw new Error(`${where}: processes.${item.key} has no scale, states or unit; give one, such as scale {minimum: 0, maximum: 10, anchors: [[0, "..."], [10, "..."]]}.`);
        plans.set(processId, { entry, key: item.key, spec: { ...spec, subject: entry.id }, part });
      } else if (processes.has(processId)) notTaken(`${where}: processes.${item.key}`, processId, item);
      if (!holds) continue;
      // The holder Event inside the life, as the person template lays it out; one the model has takes the process.
      const holderId = `event.${base}.is.${item.key}`;
      const existing = upsertedEvents.get(holderId) ?? events.get(holderId);
      if (existing) {
        if (processId && !(existing.process_ids ?? []).includes(processId)) putEvent({ ...structuredClone(existing), process_ids: [...(existing.process_ids ?? []), processId] });
        continue;
      }
      const text = item.key === SPEECH
        ? `${name}'s speech across the life: the registers that carry it, read with a Cut per episode (life_series_record).`
        : `${name}'s ${item.key} across the life${SLOW_SCALES[item.key] ? `: ${SLOW_SCALES[item.key][0]}` : ''}.`;
      putEvent({ id: holderId, boundary: `${item.key} process for ${name}`, description: text, interval, participants: { subject: entry.id },
        process_ids: processId ? [processId] : [], observation_process_ids: [], region: null, substrate: lifeId, provenance });
      upsert.event_relations.push({ id: `relation.${base}.life.contains.${item.key}`, kind: 'contains', source_event_id: lifeId, target_event_id: holderId,
        description: null, authority: null, uncertainty: { kind: 'unknown' }, provenance });
      upsert.event_referent_bindings.push({ id: `binding.${base}.is.${item.key}.subject`, target: { kind: 'event', event_id: holderId }, role: 'subject', referent_id: entry.id,
        binding_type: 'person_process_subject', interval, uncertainty: { kind: 'unknown' }, authority: null, provenance });
    }

    // The relationships that mattered: a process of this person about another.
    for (const [at, relationship] of (entry.relationships ?? []).entries()) {
      const other = resolvePerson(relationship.with);
      if (!other) { leftOut.push(`${where}: relationships[${at}] names ${relationship.with}, which fits no one person of the model or of this call: left out. Record it with life_people_record again, naming them by id: {id: "${entry.id}", name, ${entry.born === undefined ? 'observedFrom' : 'born'}, until, relationships: [{with: "<their id>"}]}.`); continue; }
      if (other === entry.id) { leftOut.push(`${where}: relationships[${at}] names this person: left out, since a relationship is with someone else.`); continue; }
      // Named by the end of the other's id; by the whole id when that process is about someone else.
      const processId = [lastSegment(other), lastSegment(other.replace(/\./gu, '-')), `${lastSegment(other)}-${digest([other], 6)}`].map((end) => `${base}.with.${end}`)
        .find((id) => (plans.get(id)?.about ?? processes.get(id)?.scale?.about_referent_id ?? other) === other);
      relationship.processId = processId;
      if (processes.has(processId)) notTaken(`${where}: relationships[${at}]`, processId, relationship);
      if (processes.has(processId) || plans.has(processId)) continue;
      plans.set(processId, { entry, key: processId.slice(base.length + 1), part: 'relationship', about: other,
        spec: { label: relationship.label ?? `${name}: closeness and trust toward ${personName(other)}`, scale: scaleOf(RELATIONSHIP), subject: entry.id,
          meaning: `how close and how trusting ${name} feels toward ${personName(other)}, as ${name} feels it` } });
      const binding = `binding.${processId}.other`;
      if (!bindingIds.has(binding)) upsert.event_referent_bindings.push({ id: binding, target: { kind: 'process', process_id: processId }, role: 'other', referent_id: other,
        binding_type: 'relationship_other', uncertainty: { kind: 'unknown' }, authority: null, provenance });
    }
  }

  // The values: each key resolved for its person, each reading checked against the process it goes to, so an error
  // names the person and the key.
  const typeOf = (processId) => {
    const plan = plans.get(processId);
    if (!plan) return processes.get(processId)?.value_type ?? null;
    if (plan.spec.states) return { kind: 'category', variants: plan.spec.states.map(([state]) => state) };
    if (plan.spec.scale) return { kind: 'scalar', bounds: { minimum: plan.spec.scale.minimum, maximum: plan.spec.scale.maximum } };
    return { kind: 'scalar', bounds: null };
  };
  const points = new Map(); // process id -> points
  const byEntry = new Map();
  for (const entry of entries) {
    const own = [];
    const put = (label, processId, list) => {
      const type = typeOf(processId);
      const at = `${entry.where} values.${label}`;
      const kind = type?.kind;
      // A value that cannot be written is left out and named; the rest of the call is recorded.
      if (kind !== 'scalar' && kind !== 'category' && kind !== 'regime') { leftOut.push(`${at}: ${processId} is a ${kind} process, which takes no values here: left out. Record a Cut with life_series_record.`); return; }
      const seen = new Set();
      // A value this holder already has there, given without a tag, says nothing new: its band, note and source stay.
      const held = new Map((previous.value_series ?? []).filter((series) => series.process_id === processId && series.holder === holder).flatMap((series) => series.points.map((point) => [point.time, point.value ?? point.state])));
      const converted = list.map(([time, raw, given]) => {
        const tag = given ?? 'sketch';
        if (given === undefined && !seen.has(time) && held.get(time) === raw) { seen.add(time); return null; }
        if (seen.has(time)) { leftOut.push(`${at} at ${time}: a second value at one time: left out. Give each time once.`); return null; }
        seen.add(time);
        if (kind === 'scalar') {
          if (typeof raw !== 'number') { leftOut.push(`${at} at ${time}: ${processId} is a number, and "${raw}" is not: left out. Give [time, number].`); return null; }
          const { minimum, maximum } = type.bounds ?? {};
          if (Number.isFinite(minimum) && Number.isFinite(maximum) && (raw < minimum || raw > maximum)) { leftOut.push(`${at} at ${time}: ${raw} lies outside its scale, ${minimum} to ${maximum}: left out. Give a value within it with life_values_record, or open the process with a scale of its own (processes: [{key, scale}]).`); return null; }
          return { time, value: raw, tag };
        }
        if (typeof raw !== 'string' || !type.variants.includes(raw)) { leftOut.push(`${at} at ${time}: ${raw} is not one of its states (${type.variants.join(', ')}): left out.`); return null; }
        return { time, state: raw, tag };
      }).filter(Boolean);
      if (converted.length) own.push({ processId, points: converted });
    };
    for (const [label, list] of Object.entries(entry.values ?? {})) {
      if (label === SPEECH && !plans.has(`${entry.base}.${SPEECH}`) && !processes.has(`${entry.base}.${SPEECH}`)) {
        leftOut.push(`${entry.where} values.speech: speech is read as Cuts, not values: left out. Record which register carries their speech with life_series_record, parentEventId event.${entry.base}.is.speech.`);
        continue;
      }
      const short = `${entry.base}.${label}`;
      const processId = plans.has(short) || processes.has(short) ? short : plans.has(label) || processes.has(label) ? label : null;
      if (!processId) { leftOut.push(`${entry.where} values.${label}: ${label} is not a process of this person or of the model: left out. Open it in a call of its own (people: [{id: "${entry.id}", name, ${entry.born === undefined ? 'observedFrom' : 'born'}, until, processes: [{key: "${label}", label}], values: {"${label}": [...]}}]), or use a key this call opens (${[...plans.values()].filter((plan) => plan.entry === entry).map((plan) => plan.key).slice(0, 16).join(', ') || 'none'}).`); continue; }
      put(label, processId, list);
    }
    for (const relationship of entry.relationships ?? []) if (relationship.values && relationship.processId) put(relationship.processId.slice(entry.base.length + 1), relationship.processId, relationship.values);
    byEntry.set(entry, own);
    for (const { processId, points: list } of own) {
      const all = points.get(processId) ?? [];
      for (const point of list) {
        const prior = all.find((item) => item.time === point.time);
        if (prior && (prior.value !== point.value || prior.state !== point.state)) throw new Error(`${entry.where}: ${processId} has two values at ${point.time} in this call; give one.`);
        if (!prior) all.push(point);
      }
      points.set(processId, all);
    }
  }

  // The processes, opened as life_values_record opens them; one with no value yet starts at the middle of its scale,
  // with the whole scale as its band, and says so.
  for (const [processId, plan] of plans) {
    const valued = points.get(processId) ?? [];
    if (!valued.length && plan.spec.unit) throw new Error(`${plan.entry.where}: processes.${plan.key} is an empirical number (${plan.spec.unit}); give it values in this call, or a scale.`);
    const synthetic = valued.length ? null : plan.spec.states ? { time: 0, state: plan.spec.states[0][0], tag: 'sketch' }
      : { time: 0, value: (plan.spec.scale.minimum + plan.spec.scale.maximum) / 2, tag: 'sketch' };
    const record = newProcess({ processId, process: plan.spec, points: valued.length ? valued : [synthetic] }, holder);
    record.provenance = [`${(valued[0] ?? synthetic).tag}: opened by life_people_record for ${holder}`];
    record.scale = { ...record.scale, process_key: plan.key, person_part: plan.part, ...(plan.about ? { about_referent_id: plan.about } : {}) };
    if (!valued.length) {
      record.support = [record.support[0], 'no value recorded yet: the initial value is a placeholder, and the band is the whole range'];
      if (plan.spec.scale) record.uncertainty = { kind: 'interval', lower: plan.spec.scale.minimum, upper: plan.spec.scale.maximum };
    }
    upsert.processes.push(record);
  }

  // A life process tracks age, or elapsed coverage if birth is unknown. It is the root of the person's processes. What the person template
  // lays out (the slow processes, the inner carve, the relationships) is filed under it as its parts; a process of
  // the person's own sits there by a membership view, which a parent named later replaces. A process about the
  // person that the model already holds with nothing above it, or directly under the whole for now, is filed the
  // same way. The life itself sits under the whole when the model has one, until a parent is named for it.
  const edges = [...(previous.decomposition ?? [])];
  const edgeOf = (processId) => edges.find((edge) => edge.child === processId) ?? null;
  const link = (parent, child, kind) => {
    const current = edgeOf(child);
    const edge = { id: current?.id ?? edgeId(edges, child), parent, child, kind };
    if (current) edges[edges.indexOf(current)] = edge; else edges.push(edge);
    upsert.decomposition.push(edge);
  };
  const TEMPLATE = new Set(['slow', 'inner', 'speech', 'relationship']);
  const kindOf = (part) => (TEMPLATE.has(part) ? 'functional_refinement' : FILED_FOR_NOW);
  const unit = String(previous.time_unit ?? '').trim();
  const ageUnit = unit ? `age (${/s$/u.test(unit) ? unit : `${unit}s`})` : 'age';
  const lifeSeries = [];
  const wholeBefore = rootProcess(previous.processes ?? [], edges)?.id ?? null;
  for (const entry of entries) {
    const lifeProcessId = `${entry.base}.${LIFE_PART}`;
    const held = processes.get(lifeProcessId);
    // The id is a process of the person's own: their life is then not a process, and nothing is filed.
    if (plans.has(lifeProcessId) || (held && !isLife(held))) continue;
    const observed = entry.observedFrom !== undefined;
    const previousLife = events.get(referents.get(entry.id)?.lifecycle_event_id);
    const learnedBirth = !observed && previousLife?.provenance?.includes(COVERAGE_START);
    const age = entry.until - entry.interval.start;
    const agePoints = [{ time: entry.interval.start, value: 0, tag: 'inferred' },
      { time: entry.until, value: age, tag: 'inferred', note: observed ? 'elapsed time since first observation' : 'the age at the end of the life as recorded' }];
    if (!held || learnedBirth) {
      const record = newProcess({ processId: lifeProcessId, points: agePoints,
        process: { label: `${entry.name}: life`, unit: observed ? ageUnit.replace('age', 'elapsed time') : ageUnit,
          meaning: observed ? 'Elapsed time in the recorded history. Birth and age are unknown.' : `${entry.name}'s age; the root of the processes of their life`, subject: entry.id } }, holder);
      if (learnedBirth && previous.value_series?.some(s => s.process_id === lifeProcessId && s.holder !== holder)) {
        throw new Error(`${entry.where}: another holder has elapsed values for ${lifeProcessId}. Resolve those observations before converting the process to age.`);
      }
      record.provenance = held?.provenance ?? [`inferred: opened by life_people_record for ${holder}`];
      record.scale = { ...held?.scale, ...record.scale, process_key: LIFE_PART, person_part: LIFE_PART };
      upsert.processes.push(held ? { ...structuredClone(held), unit: record.unit, scale: record.scale,
        value_type: record.value_type, initial_value: record.initial_value, support: record.support, uncertainty: record.uncertainty } : record);
    } else if (Number.isFinite(held.value_type?.bounds?.maximum) && held.value_type.bounds.maximum < age) {
      upsert.processes.push({ ...structuredClone(held), value_type: { ...held.value_type, bounds: { ...held.value_type.bounds, maximum: age } } });
    }
    // Rebuild the endpoints when the dates or the meaning of the clock change. While the birth is the same, the ages
    // recorded between them stay.
    const before = (previous.value_series ?? []).find((series) => series.process_id === lifeProcessId);
    const has = (point) => (before?.points ?? []).some((item) => item.time === point.time && item.value === point.value);
    const between = learnedBirth || !has(agePoints[0]) ? [] : before.points.filter((point) => point.time > entry.interval.start && point.time < entry.until && point.time !== previousLife?.interval?.end);
    const same = !learnedBirth && before && agePoints.every(has) && before.points.length === between.length + agePoints.length;
    if (!same) lifeSeries.push(before ? { ...structuredClone(before), points: [agePoints[0], ...between, agePoints[1]] }
      : { id: seriesIdOf(lifeProcessId, holder), process_id: lifeProcessId, holder, points: agePoints, provenance: ['life_people_record'] });
    for (const [processId, plan] of plans) if (plan.entry === entry) link(lifeProcessId, processId, kindOf(plan.part));
    for (const process of previous.processes ?? []) {
      if (process.id === lifeProcessId || process.scale?.subject_referent_id !== entry.id || !['scalar', 'category', 'regime'].includes(process.value_type?.kind)) continue;
      const current = edgeOf(process.id);
      if (!current || (current.kind === FILED_FOR_NOW && current.parent === wholeBefore)) link(lifeProcessId, process.id, kindOf(process.scale?.person_part));
    }
  }
  // The whole is looked for once every life of the call is a process, so one life is never taken for it.
  const whole = rootProcess([...(previous.processes ?? []).filter((process) => !upsert.processes.some((record) => record.id === process.id)), ...upsert.processes], edges)?.id ?? null;
  if (whole) {
    for (const entry of entries) {
      const lifeProcessId = `${entry.base}.${LIFE_PART}`;
      const record = upsert.processes.find((process) => process.id === lifeProcessId) ?? processes.get(lifeProcessId);
      if (isLife(record) && !edgeOf(lifeProcessId)) link(whole, lifeProcessId, FILED_FOR_NOW);
    }
  }
  upsert.events = [...upsertedEvents.values()];
  for (const collection of Object.keys(upsert)) if (!upsert[collection].length) delete upsert[collection];

  // The values, by the code of life_values_record: checked one person at a time so an error names them, then written
  // as one series per process.
  let written = 0;
  if (points.size) {
    const structural = applyModelChange(previous, HASH, { reason: 'people', upsert, ...(removeRelations.length ? { remove: { event_relations: [...new Set(removeRelations)] } } : {}) }).successor;
    for (const [entry, own] of byEntry) {
      if (!own.length) continue;
      try { valuesChange(structural, { holder, values: own }); } catch (error) { throw new Error(`${entry.where}: ${error.message}`); }
    }
    const values = [...points].map(([processId, list]) => { written += list.length; return { processId, points: list }; });
    const recorded = valuesChange(structural, { holder, values }).upsert;
    upsert.value_series = recorded.value_series;
    // An initial value copied from a date given again here follows it.
    for (const process of recorded.processes ?? []) upsert.processes = [...(upsert.processes ?? []).filter((item) => item.id !== process.id), process];
  }
  for (const series of lifeSeries) {
    // An age given in this call belongs to the same series.
    const given = series.holder === holder ? points.get(series.process_id) ?? [] : [];
    const all = new Map([...series.points, ...given].map((point) => [point.time, point]));
    upsert.value_series = [...(upsert.value_series ?? []).filter((other) => other.id !== series.id), { ...series, points: [...all.values()].sort((one, other) => one.time - other.time) }];
  }

  // At most one line for each person, and only when it is true: nothing yet says how they respond. The slow processes
  // say where a life stands; the inner ones say how the person meets it, and a writer leaves them for last.
  const pointers = [];
  const valued = (processId) => points.has(processId) || (previous.value_series ?? []).some((series) => series.process_id === processId && (series.points ?? []).length);
  for (const entry of entries) {
    const inner = [...[...plans].filter(([, plan]) => plan.entry === entry && plan.part === 'inner').map(([processId]) => processId),
      ...(previous.processes ?? []).filter((process) => process.scale?.subject_referent_id === entry.id && (process.scale?.person_part === 'inner' || INNER_PROCESSES.includes(String(process.id).slice(entry.base.length + 1)))).map((process) => process.id)];
    if (!inner.length || inner.some(valued)) continue;
    const keys = [...new Set(inner.map((processId) => processId.slice(entry.base.length + 1)))];
    pointers.push(`${entry.name}: nothing yet says how they meet what happens to them (${keys.join(', ')}); a first guess at ${entry.interval.start}, one at each turn and one at ${entry.until} would.`);
  }
  if (free) pointers.unshift(`${free} life or lives lie in no larger Event, since the model has no accepted-world root: give within, or declare the world Event in context_roots.`);

  const reason = input.reason ?? clip(`Record ${entries.length} person(s): ${entries.map((entry) => entry.name).join(', ')}`, 4_000);
  const change = { reason, provenance: ['life_people_record'], upsert, ...(removeRelations.length ? { remove: { event_relations: [...new Set(removeRelations)] } } : {}) };
  const first = entries[0].base;
  const receipt = { ids: entries.map((entry) => entry.id), ...(entries.some((entry) => referents.has(entry.id)) ? { updated: entries.filter((entry) => referents.has(entry.id)).length } : {}),
    processes: plans.size, values: written,
    ids_follow: `${first}.trust is a process, ${first}.life the life as a process (${entries[0].observedFrom === undefined ? 'their age' : 'elapsed time since first observation'}, with their processes filed under it), event.${first}.life the life, event.${first}.is.<key> the Event holding a slow process (Cuts of their register go under event.${first}.is.speech), ${first}.with.<other> a relationship.`,
    ...(leftOut.length ? { leftOut: [...leftOut.slice(0, 10), ...(leftOut.length > 10 ? [`and ${leftOut.length - 10} more, each left out for the same kinds of reason`] : [])] } : {}), ...(pointers.length ? { pointers: pointers.slice(0, POINTERS) } : {}) };
  return { change, entries, receipt };
}

// The model revision, with the coverage report and the open questions in the short form of a write.
export async function recordPeople(service, raw, { coverage, withQuestions, hold = null }) {
  const input = peopleRecordSchema.parse(raw);
  const { model: previous } = await service.inspectModel({ modelHash: input.previousModelHash, includeDefinition: true });
  const { change, receipt } = peopleChange(previous, input);
  const { successor, summary } = applyModelChange(previous, input.previousModelHash, change);
  // What adds to the model waits after two stretches of work with no area of the review looked at, unless it adds to
  // the area the wait names (work-stretch.mjs).
  hold?.(previous, successor);
  const revised = await service.reviseModel({ requestId: input.requestId, previousModelHash: input.previousModelHash, model: successor });
  const { model: stored } = await service.inspectModel({ modelHash: revised.modelHash, includeDefinition: true });
  return withQuestions({ ...revised, revisedByChange: true, change: summary, people: receipt, coverage: coverage(stored, previous) });
}

export const peopleRecordDescription = 'Say who someone is, across their whole life: record people, each with a life from birth or first observation to the end of what is modelled, the processes a life needs and first guesses of their values, many in one call and one model revision. Each person has a name, born (or observedFrom when birth is unknown), until (after the start) and optionally who (one line), id (made from the name when left out) and within (the Event the life lies in, default the accepted-world root; a life outside the world is refused until the world is widened by recording its root again with life_events_record). By default each gets the nine slow processes of a life (body, kin, partnership, work, place, means, knowledge, standing, meaning), each a 0 to 10 scale held by an Event inside the life, an Event for speech, whose register is read with Cuts, and the inner starting carve, six 0 to 10 processes of how they respond (trust, safety, worth, agency, feeling, self-image), to replace with their own where the person calls for it. processes false opens none, or a list [{key, label?, meaning?, unit | scale | states}] opens your own; inner false leaves the carve out. values gives first guesses by short key or full process id as [time, value] pairs, a third element for the tag (default sketch). For example: {"requestId": "people-1", "previousModelHash": "<hash>", "holder": "writer", "people": [{"name": "Mara Voss", "who": "a ferry pilot", "born": 1960, "until": 2020, "values": {"work": [[1982, 6], [2008, 3]], "trust": [[1960, 7], [1991, 3]], "worth": [[1960, 5], [2008, 6]], "agency": [[1991, 4]]}}]}. relationships [{with, label?, values?}] opens a process of this person about another person of the model or this call: how close and how trusting, as this person feels it. Recording a person again adds to them and duplicates nothing. What cannot be written is left out and named. The reply is short: the ids, counts, a pointer and the coverage report. Then say what happened to them with life_events_record. Serves any person: in a story, a simulation, a self-model, a customer, a figure from history.';
