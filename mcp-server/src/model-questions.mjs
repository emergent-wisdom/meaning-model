// The Meaning Model is where the work is thought, in every mode: a story, a market, a life, an alien world. This
// module reads a model's structure and returns its open questions: what the structure itself shows is missing,
// inconsistent in time, undecided or unexplained, each phrased as a question the agent answers by adding
// structure, with the tool to use. The questions go down the ladder (open what is coarse, give people whole lives,
// follow shocks into their adaptations) and up it (which longer development explains this, which concept does it
// instantiate, which regularity links these Events). It also reads a person's state at a moment, which is the
// agent's sense of time: the period of their life, what the latest Cuts say about them, which shock they are still
// adapting to, and what is undecided. The questions never run out: every answer adds structure, and new structure
// raises the next questions.
//
// Conventions read here, all ordinary model records: a person has a lifecycle Event containing the processes
// their life runs through and the periods of the life, each period an Event with an interval. The person template
// (person_scaffold, the Book's nine slow processes) is one suggestion for those processes; processes invented for
// this person, or subcategories of either, may understand them better; shocks are change arcs (change_arc_scaffold) bound to the person they affect; the kind of a Cut is
// read from its unit, as in the Book of Conditions (motivational attention for what a person wants, emotional
// attention for what they feel, decision allocation for a decision between continuations); decisions are drawn
// with life_direction_draw, and estimates carry estimator or supplied provenance.

import { importanceRanks } from './importance-rank.mjs';
import { createHash } from 'node:crypto';
import { changeQuestions, followedSubjects, innerHolders } from './development-gaps.mjs';
import { spatialDiagnostics } from './spatial-diagnostics.mjs';
import { isSeriesReadingEvent } from './series-mark.mjs';
import { projectNumerics } from './viewer-numerics.mjs';
import { cutTrajectories } from '../viewer/public/cut-trajectories.js';
import { minOf, maxOf, pushAll } from './arrays.mjs';
import { surfaceModes } from './addon-config.mjs';
import { BRIEF_QUESTIONS, briefRepliesEnabled } from './lean-results.mjs';
import { cutFamily } from './cut-family.mjs';
import { birthOfLife, filedByDefault, isLife } from './process-root.mjs';
import { BREADTH_ANSWER_LINE, BREADTH_CANDIDATE_LINE, BREADTH_SIGNALS_LINE, KEPT_WHOLE_LINE, processOfLine } from './carve-lines.mjs';
import { textStart } from './paging.mjs';

export const SLOW_PROCESSES = Object.freeze(['body', 'kin', 'partnership', 'work', 'place', 'means', 'knowledge', 'standing', 'meaning']);
// How a person responds, followed across the life: the starting carve life_people_record opens (people-record.mjs).
export const INNER_PROCESSES = Object.freeze(['trust', 'safety', 'worth', 'agency', 'feeling', 'self-image']);
// The shared first-run comparison vocabulary of the Book; a person's own wants replace it.
const SHARED_WANTS = new Set(['belonging', 'competence', 'autonomy', 'understanding', 'well_being', 'wellbeing', 'well-being', 'remainder']);
// A larger shift prompts a causal review; the recognizer cannot establish that no explanation exists.
export const MAX_UNCAUSED_SHIFT = 0.2;

const push = (map, key, value) => { if (!map.has(key)) map.set(key, []); map.get(key).push(value); };
const start = (event) => event?.interval?.start ?? null;
const end = (event) => event?.interval?.end ?? null;
const span = (event) => (start(event) !== null && end(event) !== null ? end(event) - start(event) : null);
export const cutKind = (cut) => {
  const unit = String(cut.unit ?? '').toLowerCase();
  if (/decision|continuation/u.test(unit) || /\.direction\./u.test(cut.parent_event_id ?? '')) return 'decision';
  if (unit.includes('motivational')) return 'wants';
  if (unit.includes('emotional')) return 'feels';
  if (unit.includes('fulfillment') || unit.includes('fulfilment')) return 'outlook';
  if (/deciding|framing|problem-solving/u.test(unit)) return 'how';
  if (unit.includes('health')) return 'health';
  return 'other';
};
const questionOf = (cut) => String(cut.question ?? cut.id ?? '');
const answersOf = (cut) => cut.answers ?? [];
// A Cut's weights are someone's estimate when its provenance says whose: the estimator's, supplied by someone, or the
// recorder's own, tagged with why (as life_series_record writes every reading).
const estimated = (cut) => (cut.provenance ?? []).some((item) => /^(?:estimator|supplied):|^(?:source|inferred|invented|exploring|sketch):\s*\S/u.test(String(item)));

// Administrative model inspection returns every native process and claim. Questions are a scoped reading:
// remove inaccessible records and their typed process links before deriving counts, hints or person values. The
// values and coverage reports read the same scoped model, so no hint names a record the reader may not see.
export function questionModel(model, accessScopes) {
  const visible = (record) => !(record.access_scopes ?? []).length || record.access_scopes.some((scope) => accessScopes.includes(scope));
  const processes = (model?.processes ?? []).filter(visible);
  const processIds = new Set(processes.map((process) => process.id));
  const hidden = new Set((model?.processes ?? []).filter((process) => !visible(process)).map((process) => process.id));
  const referencesHidden = (value) => typeof value === 'string' ? hidden.has(value)
    : value && typeof value === 'object' ? Object.values(value).some(referencesHidden) : false;
  const scopedContent = (value) => value && typeof value === 'object'
    && (!visible(value) || Object.values(value).some((item) => item && typeof item === 'object' && scopedContent(item)));
  const initial_claims = (model?.initial_claims ?? []).filter((claim) => visible(claim) && !hidden.has(claim.subject));
  const mm = model?.meaning_model;
  return { ...model, processes, initial_claims,
    value_series: (model?.value_series ?? []).filter((series) => processIds.has(series.process_id)),
    dependencies: (model?.dependencies ?? []).filter((edge) => !referencesHidden(edge)),
    decomposition: (model?.decomposition ?? model?.decompositions ?? []).filter((edge) => !referencesHidden(edge)),
    laws: (model?.laws ?? []).filter((law) => !referencesHidden(law) && !scopedContent(law)),
    ...(mm ? { meaning_model: { ...mm,
      events: (mm.events ?? []).map((event) => ({ ...event,
        process_ids: (event.process_ids ?? []).filter((id) => processIds.has(id)),
        observation_process_ids: (event.observation_process_ids ?? []).filter((id) => processIds.has(id)),
        // A level reads its process, so a reader who cannot see the process does not see its levels.
        ...(event.levels ? { levels: event.levels.filter((level) => processIds.has(level.process_id)) } : {}) })),
      event_referent_bindings: (mm.event_referent_bindings ?? []).filter((binding) => binding.target?.kind !== 'process' || !hidden.has(binding.target.process_id)),
      // A carve's links to a hidden process, and a decision to keep a hidden process whole, are not read in this scope:
      // the carve keeps its other parts, and nothing reports the hidden one as missing.
      ...(hidden.size ? { abstract_cuts: (mm.abstract_cuts ?? []).map((cut) => (cut.provenance ?? []).some((line) => hidden.has(processOfLine(line)))
        ? { ...cut, provenance: cut.provenance.filter((line) => !hidden.has(processOfLine(line))) } : cut),
      abstract_relations: (mm.abstract_relations ?? []).filter((relation) => !(relation.provenance ?? []).some((line) => hidden.has(processOfLine(line)))),
      // An answer to the breadth check followed by a hidden process stays answered, but says nothing else: its name,
      // boundary and reason are the answerer's own words and may name the process.
      concepts: (mm.concepts ?? []).map((concept) => ((concept.provenance ?? []).some((line) => hidden.has(processOfLine(line)))
        ? { ...concept, label: 'An answer to the breadth check', boundary: null, differentia: [],
          provenance: concept.provenance.filter((line, index) => index === 0 || [BREADTH_CANDIDATE_LINE, BREADTH_SIGNALS_LINE, BREADTH_ANSWER_LINE].some((head) => String(line).startsWith(head))) }
        : concept)) } : {}),
    } } : {}),
  };
}

// Whether the storytelling profile is adopted. Optional motive lenses, whole lives and drawn decisions belong to it: general
// modeling works on subjects, processes, constraints, observations, dependencies and alternatives, and a draw
// constructs fiction, it does not settle an observed fact.
export const storyProfile = (environment = process.env) => String(environment.MEANING_MODEL_ADDONS ?? '').split(',').map((item) => item.trim()).includes('storytelling');
// The questions that give people whole lives (a life, its periods and processes, wants, shocks and choices) are asked
// wherever the model holds people, in any mode: a person modeled for a story, for a model of oneself or of a user, or
// for a decision about them is a person. A model with no person in it, such as a market or a protocol, is asked about
// causes, processes and structure only. The storytelling profile asks them from the start, before anyone is modeled.
const LIFE_KINDS = new Set(['life-missing', 'life-untimed', 'processes-few', 'process-empty', 'periods-missing', 'period-gap', 'period-uncut', 'wants-missing',
  'wants-generic', 'shocks-few', 'adaptation-open', 'moment-unmodeled', 'why-local', 'choices-missing', 'life-thin', 'secondary-without-life',
  'stage-unexplored', 'life-after-story']);
const asked = (kind, wholeLives = storyProfile()) => wholeLives || !LIFE_KINDS.has(kind);
// The provenance a reading Event made by life_lens_place carries.
export const READING_MARK = 'Meaning Model lens placement v1';
// The kind of context an Event sits in: its nearest declared root, following containment up; null in a model without roots.
export function contextKindOf(index, eventId) {
  let at = eventId;
  for (let step = 0; step < 256 && at; step += 1) { if (index.rootKinds?.has(at)) return index.rootKinds.get(at); at = [...(index.parents.get(at) ?? [])][0]; }
  return null;
}
// A reading's Cut is not a person's state: lens answers, and any Cut on a reading Event.
export const readingCut = (index, cut) => String(cut.id ?? '').startsWith('lens.') || Boolean(index.readings?.has(cut.parent_event_id));

export function indexModel(model) {
  const mm = model?.meaning_model ?? {};
  const events = new Map((mm.events ?? []).map((event) => [event.id, event]));
  const children = new Map();
  const parents = new Map();
  for (const relation of mm.event_relations ?? []) {
    if (relation.kind !== 'contains') continue;
    push(children, relation.source_event_id, relation.target_event_id);
    push(parents, relation.target_event_id, relation.source_event_id);
  }
  const cuts = (mm.normalized_cuts ?? []).filter((cut) => !cut.withdrawn);
  const cutsByEvent = new Map();
  for (const cut of cuts) push(cutsByEvent, cut.parent_event_id, cut);
  const referents = new Map((mm.referents ?? []).map((referent) => [referent.id, referent]));
  const settingEvents = new Set((mm.event_referent_bindings ?? []).filter((binding) => binding.target?.kind === 'event'
    && events.has(binding.target.event_id) && referents.has(binding.referent_id)
    && ['located_in', 'spatial_setting'].includes(binding.binding_type)).map((binding) => binding.target.event_id));
  const eventsOf = new Map();
  for (const event of events.values()) {
    for (const value of Object.values(event.participants ?? {})) for (const referentId of [value].flat()) push(eventsOf, referentId, event.id);
  }
  for (const binding of mm.event_referent_bindings ?? []) {
    if (binding.target?.event_id && binding.binding_type !== 'change_arc_subject') push(eventsOf, binding.referent_id, binding.target.event_id);
  }
  const arcsOf = new Map();
  for (const binding of mm.event_referent_bindings ?? []) {
    if (binding.binding_type === 'change_arc_subject' && binding.target?.event_id) push(arcsOf, binding.referent_id, binding.target.event_id);
  }
  const relations = mm.event_relations ?? [];
  // A regularity is a current relation between concepts other than a kind-of, such as constrains or opposition; a
  // decision to keep a process whole is a relation too, and not a regularity.
  const regularities = (mm.abstract_relations ?? []).filter((relation) => !relation.withdrawn && relation.kind !== 'specialization'
    && !(relation.provenance ?? []).some((line) => String(line).startsWith(KEPT_WHOLE_LINE))).length;
  const filedEdges = filedByDefault(model?.processes ?? [], model?.decomposition ?? model?.decompositions ?? []);
  // An answer to the breadth check or the review of areas is kept as a concept (breadth.mjs). It says what was looked at,
  // and counts among the model's concepts only once something realizes it.
  const realized = new Set((mm.realizations ?? []).map((item) => item.concept_id));
  const concepts = (mm.concepts ?? []).filter((concept) => realized.has(concept.id) || !(concept.provenance ?? []).some((line) => String(line).startsWith(BREADTH_CANDIDATE_LINE))).length;
  const abstractions = { concepts, abstractRelations: (mm.abstract_relations ?? []).length, regularities, abstractCuts: (mm.abstract_cuts ?? []).length,
    laws: (model?.laws ?? []).length, claims: (model?.initial_claims ?? []).length, realizations: (mm.realizations ?? []).length,
    dependencies: (model?.dependencies ?? []).length, decompositions: (model?.decomposition ?? model?.decompositions ?? []).length,
    // The edges the modeler chose: not what the quick tools file on their own under a life or under the whole.
    divisions: (model?.decomposition ?? model?.decompositions ?? []).filter((edge) => !filedEdges.either(edge)).length };
  // Readings are held apart from the world, and what is a reading is decided by where an Event sits, not by what it
  // refers to: Events under an understanding root, and the reading Events life_lens_place makes. A world Event may be
  // about another (a letter about a death) and is still the world's.
  const rootKinds = new Map((mm.context_roots ?? []).map((root) => [root.event_id, root.kind]));
  const readings = new Set();
  for (const [root, kind] of rootKinds) if (kind === 'understanding') { readings.add(root); for (const id of walk(children, root)) readings.add(id); }
  for (const event of events.values()) if ((event.provenance ?? []).includes(READING_MARK)) readings.add(event.id);
  return { model, events, children, parents, cuts, cutsByEvent, referents, settingEvents, eventsOf, arcsOf, abstractions, relations, readings, rootKinds, processes: (model?.processes ?? []).length, processList: model?.processes ?? [], timeUnit: String(model?.time_unit ?? '') };
}

function walk(map, eventId) {
  const found = new Set();
  const queue = [eventId];
  while (queue.length) {
    const id = queue.shift();
    for (const next of map.get(id) ?? []) if (!found.has(next)) { found.add(next); queue.push(next); }
  }
  return found;
}
const descendants = (index, eventId) => walk(index.children, eventId);
export const eventDescendants = descendants;
const ancestors = (index, eventId) => walk(index.parents, eventId);
const phaseEvent = (index, arcEventId, phase) => index.events.get(`${arcEventId}.${phase}`) ?? null;

// A readable name for a referent: the last segment of its id, as words.
export function displayName(referentId) {
  const last = String(referentId).split(/\.person\.|\./u).filter(Boolean).at(-1) ?? String(referentId);
  return last.replace(/[_-]+/gu, ' ').replace(/\b\p{L}/gu, (letter) => letter.toUpperCase());
}

// Modeled people: referents with a lifecycle Event that holds the processes of a life, from the person template or
// the modeler's own, or whose moments carry what they want or feel. Those the model says most about come first and
// count as principals.
// A substrate identifies what carries an Event, not necessarily where it occurs.
// Follow a declared host only to a region or setting binding; a person/life id alone is no place.
export function unplacedEvents(index, eventIds) {
  const hasPlace = (eventId, seen = new Set()) => {
    if (seen.has(eventId)) return false;
    seen.add(eventId);
    const event = index.events.get(eventId);
    if (!event) return false;
    if ((typeof event.region === 'string' && event.region.trim()) || index.settingEvents?.has(event.id)) return true;
    const host = index.events.has(event.substrate) ? event.substrate
      : index.referents.get(event.substrate)?.lifecycle_event_id;
    return (host && hasPlace(host, seen))
      || [...(index.parents.get(eventId) ?? [])].some((parentId) => hasPlace(parentId, seen));
  };
  // A reading of a process over a stretch (life_series_record) is not a happening and has no place of its own: it is
  // where the process's subject is. Asking where it happens sent a fresh agent after places for attribution readings.
  return eventIds.map((eventId) => index.events.get(eventId))
    .filter((event) => event && !index.readings?.has(event.id) && !isSeriesReadingEvent(event) && !hasPlace(event.id));
}

// The traditional life scaffold supports questions about phases of a life and missing
// inner readings. A life process alone does not establish that the scaffold is in use.
function scaffoldedPeople(index) {
  const feelsOrWants = (referentId) => (index.eventsOf.get(referentId) ?? []).some((eventId) => (index.cutsByEvent.get(eventId) ?? []).some((cut) => ['wants', 'feels'].includes(cutKind(cut))));
  return [...index.referents.values()].filter((referent) => referent.lifecycle_event_id
    && ((index.children.get(referent.lifecycle_event_id) ?? []).some((id) => /\.is\.[a-z]+$/u.test(id)) || feelsOrWants(referent.id)))
    .map((referent) => ({ id: referent.id, name: displayName(referent.id), cuts: readPerson(index, referent.id).cuts.length }))
    .sort((a, b) => b.cuts - a.cuts).map(({ id, name, cuts }) => ({ id, name, principal: cuts > 0 }));
}

function additionalLives(index, known) {
  if (storyProfile() || surfaceModes().pipeline) return [];
  const seen = new Set(known.map(person => person.id));
  const result = [];
  for (const process of index.processList) {
    if (!isLife(process)) continue;
    const id = process.scale.subject_referent_id;
    const life = index.referents.get(id)?.lifecycle_event_id;
    if (!id || seen.has(id) || !index.events.has(life) || index.readings.has(life)) continue;
    seen.add(id);
    result.push({ id, name: displayName(id), principal: false });
  }
  return result;
}

export function modeledPeople(index) {
  const people = scaffoldedPeople(index);
  return people.concat(additionalLives(index, people));
}

// How many Events move or observe each process, leaving out the Events that only carry it: a life, the Events that hold
// a life's processes (.is.<name>), roots and readings. Counted once for an index and kept on it, since every person
// read from the index asks for it.
export function movesOutsideFrames(index) {
  if (index.movedOutsideFrames) return index.movedOutsideFrames;
  const lives = new Set([...(index.referents?.values() ?? [])].map((referent) => referent.lifecycle_event_id).filter(Boolean));
  const moved = new Map();
  for (const event of index.events.values()) {
    if (lives.has(event.id) || /\.is\.[a-z_-]+$/u.test(event.id) || index.rootKinds?.has(event.id) || index.readings?.has(event.id) || isSeriesReadingEvent(event)) continue;
    for (const processId of new Set([...(event.process_ids ?? []), ...(event.observation_process_ids ?? []), ...(event.levels ?? []).map((level) => level.process_id)])) {
      moved.set(processId, (moved.get(processId) ?? 0) + 1);
    }
  }
  index.movedOutsideFrames = moved;
  return moved;
}

// Everything the model holds about one person: their life Event, slow processes, periods, the moments of their
// life that carry Cuts, and their shocks.
export function readPerson(index, personId) {
  const referent = index.referents.get(personId) ?? null;
  const life = referent?.lifecycle_event_id ? index.events.get(referent.lifecycle_event_id) ?? null : null;
  const inLife = life ? descendants(index, life.id) : new Set();
  const own = new Set([...inLife, ...(index.eventsOf.get(personId) ?? [])]);
  if (life) own.add(life.id);
  const nonFrameMoved = movesOutsideFrames(index);
  const openedOf = (event) => {
    if (!event) return 0;
    const direct = descendants(index, event.id).size + (index.cutsByEvent.get(event.id) ?? []).length;
    const moved = (event.process_ids ?? []).reduce((sum, pid) => sum + (nonFrameMoved.get(pid) ?? 0), 0);
    return direct + moved;
  };
  const slow = Object.fromEntries(SLOW_PROCESSES.map((key) => {
    const event = [...(index.children.get(life?.id) ?? [])].map((id) => index.events.get(id)).find((item) => item?.id.endsWith(`.is.${key}`)) ?? null;
    return [key, { eventId: event?.id ?? null, opened: openedOf(event) }];
  }));
  // The processes the life runs through, template or invented: contained Events that span the life, or most of it.
  const lifeSpan = span(life);
  const processes = life ? (index.children.get(life.id) ?? []).map((id) => index.events.get(id)).filter((event) => event
    && (/\.is\.[a-z]+$/u.test(event.id) || span(event) === null || (lifeSpan && span(event) >= lifeSpan * 0.8)))
    .map((event) => ({ eventId: event.id, what: describe(event), opened: openedOf(event) })) : [];
  const periods = life ? (index.children.get(life.id) ?? []).map((id) => index.events.get(id))
    .filter((event) => event && !/\.is\.[a-z]+$/u.test(event.id) && span(event) !== null
      && !(start(event) <= start(life) && end(event) >= end(life)))
    .sort((a, b) => start(a) - start(b)) : [];
  const cuts = [...own].flatMap((eventId) => (index.cutsByEvent.get(eventId) ?? []).map((cut) => ({ cut, event: index.events.get(eventId) })));
  const arcs = (index.arcsOf.get(personId) ?? []).map((arcEventId) => ({
    arcEventId, arc: index.events.get(arcEventId) ?? null,
    anticipation: phaseEvent(index, arcEventId, 'anticipation'), focal: phaseEvent(index, arcEventId, 'focal_change'), adaptation: phaseEvent(index, arcEventId, 'adaptation'),
  }));
  return { personId, referent, life, lifeLength: span(life), slow, processes, periods, cuts, arcs, own };
}

const describe = (event) => textStart((event?.description ?? event?.boundary ?? event?.id ?? '').toString(), 160);
const title = (event) => textStart((event?.boundary ?? event?.id ?? '').toString(), 160).replace(/\.$/u, '');
const when = (event) => (start(event) === null ? 'at an untimed moment' : end(event) !== null && end(event) !== start(event) ? `from ${start(event)} to ${end(event)}` : `at ${start(event)}`);

// Whose account a person's reading belongs to: a belief or an inner view lies in a root of its own, and what lies in
// the accepted world's, or in none, is what the world holds. Two accounts are never read as one line.
const accountOf = (index, eventId) => { const root = contextRootOf(index, eventId); return root && index.rootKinds.get(root) !== 'accepted_world' ? root : ''; };
// The readings of one question level by level, each level in order of time: a reading over a stretch is the average
// over it and those inside it are its detail, so a reading is compared with others of its level, never with either.
function readingLevels(list) {
  const levels = new Map();
  const inside = (item, other) => other !== item && start(other.event) <= start(item.event) && start(item.event) < end(other.event)
    && end(other.event) >= (end(item.event) ?? start(item.event)) && span(other.event) > (span(item.event) ?? 0);
  for (const item of list) push(levels, list.filter((other) => inside(item, other)).length, item);
  return [...levels.values()].map((level) => level.sort((a, b) => start(a.event) - start(b.event)));
}

// Consecutive Cuts asking the same question can prompt a review of a large shift and its explanation.
function uncausedShifts(series, causes, subjectLabel, causedBy = () => false) {
  const found = [];
  for (const list of [...series.values()].flatMap(readingLevels)) {
    for (let i = 1; i < list.length; i += 1) {
      const [before, after] = [list[i - 1], list[i]];
      const weights = (cut) => Object.fromEntries(answersOf(cut).map((answer) => [answer.key, answer.weight]));
      const [a, b] = [weights(before.cut), weights(after.cut)];
      const moved = Object.keys({ ...a, ...b }).filter((key) => Math.abs((b[key] ?? 0) - (a[key] ?? 0)) > MAX_UNCAUSED_SHIFT + 1e-9);
      if (!moved.length || causes.some((time) => time > start(before.event) && time <= start(after.event)) || causedBy(before, after)) continue;
      const key = moved[0];
      found.push({ at: [start(before.event), start(after.event)], cuts: [before.cut.id, after.cut.id],
        question: `${subjectLabel}"${before.cut.question}" moves ${key} from ${(a[key] ?? 0).toFixed(2)} to ${(b[key] ?? 0).toFixed(2)} between ${start(before.event)} and ${start(after.event)}. This recognizer found no intervening change arc or matching causal relation; an explanation may already be present in descriptions or other model structure. Read that evidence first. Is this a changed situation, a changed assessment, or a genuinely unexplained transition? Link or refine the relevant explanation if needed; do not invent a cause or smooth the recorded values merely to remove this question.` });
    }
  }
  return found;
}

// The formative stretches of a life, in years from its start, and what to ask of each when little is modeled there.
const LIFE_STAGES = Object.freeze([
  ['childhood', 0, 12, 'Who raised them, where and in what circumstances; what were they taught, and what did they learn on their own; which moment still shapes them?'],
  ['youth', 12, 20, 'What did they want to become, whom did they love, and what did they break away from?'],
]);
const UNITS_PER_YEAR = Object.freeze({ year: 1, years: 1, month: 12, months: 12, week: 52.1775, weeks: 52.1775, day: 365.25, days: 365.25 });
const unitsPerYear = (unit) => UNITS_PER_YEAR[String(unit ?? '').trim().toLowerCase()] ?? null;
const timeText = (t) => String(Number(Number(t).toFixed(1)));
// How many modeled lives end at a time. Several lives that end at the same moment have been cut off there, as by the
// end of a story; a life extended past it no longer shares that cut-off, so the question does not follow it forward.
const lifeEnds = new WeakMap();
function livesEndingAt(index, t) {
  if (!lifeEnds.has(index)) lifeEnds.set(index, [...index.referents.values()].map((referent) => end(index.events.get(referent.lifecycle_event_id))).filter((value) => value !== null));
  return lifeEnds.get(index).filter((value) => Math.abs(value - t) <= 1e-6 * Math.max(1, Math.abs(t))).length;
}
// The nearest declared context root above an Event: whose account a reading is, so accounts are never compared as one.
function contextRootOf(index, eventId) {
  let at = eventId;
  for (let step = 0; step < 256 && at; step += 1) { if (index.rootKinds?.has(at)) return at; at = [...(index.parents.get(at) ?? [])][0]; }
  return null;
}

// The tools a question names, chosen from what the surface offers (surfaceModes), so that a question does not send
// anyone to a tool that is not there. Asked without a server, where no surface is known, a question names them all.
const everyTool = () => true;
const inspectThenRevise = (offered) => `${offered('life_meaning_query') ? 'life_meaning_query or ' : ''}life_model_inspect, then life_model_revise if needed`;
const inspectOrRevise = (offered) => `${offered('life_meaning_query') ? 'life_meaning_query' : 'life_model_inspect'} or life_model_revise`;
const giveLife = (offered) => (offered('life_profile_compile') ? 'life_people_record, or life_profile_compile (person_scaffold) or life_model_revise' : 'life_people_record or life_model_revise');

// A person's open questions, most structural first.
function personQuestions(index, person, name, principal, wholeLives = storyProfile(), drawn = null, offered = everyTool, sufficient = null) {
  const questions = [];
  const ask = (kind, question, tool, extra = {}) => { if (asked(kind, wholeLives)) questions.push({ kind, subject: person.personId, principal, question, tool, ...extra }); };
  if (!person.referent) {
    ask('life-missing', `${name} is not in the model. Who are they? Give them a referent and a whole life: life_people_record in one call, or from the person template (person_scaffold) or from processes of your own.`, giveLife(offered));
    return questions;
  }
  if (!person.life) {
    ask('life-missing', `${name} has no life in the model, only a name. Give them a lifecycle Event over their whole life, from birth to death or to now, holding the processes their life runs through: life_people_record does this in one call, the person template (person_scaffold) is another starting point, processes of your own another.`, giveLife(offered));
    return questions;
  }
  if (person.lifeLength === null) ask('life-untimed', `${name}'s life has no interval. When were they born, and when does the life end or the work leave it? Without time the model cannot keep their states consistent.`, 'life_model_revise');
  if (person.processes.length < 3) ask('processes-few', `This recognizer found ${person.processes.length} long-running process${person.processes.length === 1 ? '' : 'es'} directly within ${name}'s life Event. Read the existing descriptions and other model structure before concluding that a process is missing. What would explain this life better? The person template suggests body, kin, partnership, work, place, means, knowledge, standing and meaning; use these, your own processes or fewer of them where relevant. A recognized process count is not a depth requirement.`, inspectThenRevise(offered));
  // A note about one of them, its Event or a number it holds, answers the question for that one. With every one of them
  // noted the question names their Events, so that it counts as answered (modelQuestions).
  const unopened = person.processes.filter((item) => item.opened === 0), idsIn = (item) => [item.eventId, ...(index.events.get(item.eventId)?.process_ids ?? [])];
  const left = unopened.filter((item) => !sufficient?.covers({ kind: 'process-empty', eventIds: idsIn(item) }));
  const empty = (left.length ? left : unopened).map((item) => item.eventId.match(/\.is\.([a-z]+)$/u)?.[1] ?? item.what);
  if (empty.length) ask('process-empty', `${name}'s ${empty.join(', ')} ${empty.length === 1 ? 'has' : 'have'} no recognized child Events or Cuts. Read their descriptions and other related records before treating them as unexplained. Which episodes or changes matter to the current question? Open a process where the causality needs it; a useful qualitative account does not require numerical Cuts.`, inspectThenRevise(offered), { processes: empty, ...(left.length ? {} : { eventIds: unopened.flatMap(idsIn) }) });
  if (!person.periods.length) {
    ask('periods-missing', `No bounded life periods were recognized directly within ${name}'s life Event. Read the existing life descriptions, dossier and other model structure first. Which periods explain the current choices, and is any relevant history still unresolved? Add or link the needed periods; a complete partition of the life is optional, not a requirement to invent its unneeded remainder.`, inspectThenRevise(offered));
  } else if (start(person.life) !== null) {
    let cursor = start(person.life);
    const tolerance = (person.lifeLength ?? 0) * 0.02;
    for (const period of person.periods) {
      // The first gap is the person's beginning: what formed them is their starting state, what they were taught and what
      // else they lived through (the three components Turing named for how a mind comes to be as it is).
      if (start(period) - cursor > tolerance) ask('period-gap', cursor === birthOfLife(person.life)
        ? `${name}'s life has no period from ${cursor} to ${start(period)}: their beginning. Where did their processes start, what were they taught, and what else did they live through? Model what explains who they became, and leave unknown years unknown.`
        : `${name}'s life has no period from ${cursor} to ${start(period)}. What was their life then?`, 'life_events_record', { at: [cursor, start(period)] });
      cursor = Math.max(cursor, end(period));
    }
    if (end(person.life) !== null && end(person.life) - cursor > tolerance) ask('period-gap', `${name}'s life has no period from ${cursor} to ${end(person.life)}. What was their life then?`, 'life_events_record', { at: [cursor, end(person.life)] });
    // A person's own states belong under their inner root, so a period is also cut by the inner Events within it.
    const innerWithin = (period) => [...person.own].some((eventId) => {
      if (contextKindOf(index, eventId) !== 'inner' || index.readings?.has(eventId)) return false;
      const t = start(index.events.get(eventId)); return t !== null && t >= start(period) && t <= end(period) && (index.cutsByEvent.get(eventId) ?? []).some((cut) => !readingCut(index, cut));
    });
    for (const period of person.periods) {
      const inside = [period.id, ...descendants(index, period.id)];
      if (!inside.some((eventId) => (index.cutsByEvent.get(eventId) ?? []).some((cut) => !readingCut(index, cut))) && !innerWithin(period)) {
        ask('period-uncut', `No Cut was recognized in ${name}'s period "${describe(period)}" (${when(period)}). Their outlook may already be described qualitatively; read it first. What did they expect, what was at risk, and does this explain the relevant choices? Add an outlook or conditional threat Cut only if a meaningful comparison and declared unit call for numerical shares.`, inspectThenRevise(offered), { at: [start(period), end(period)] });
      }
    }
  }
  // What has been explored of each formative stretch. A period that frames the whole stretch is its frame, not something
  // that happened in it, and a sentence in a description is a start, not an explored life.
  const perYear = unitsPerYear(index.timeUnit);
  const born = birthOfLife(person.life);
  if (perYear && born !== null) {
    const lifeEnd = end(person.life);
    const frames = new Set([person.life.id, ...person.processes.map((item) => item.eventId)]);
    for (const [stage, from, to, asks] of LIFE_STAGES) {
      const a = born + from * perYear; const b = Math.min(born + to * perYear, lifeEnd ?? born + to * perYear);
      if (!(b > a)) continue;
      const happened = [...person.own].filter((eventId) => {
        const event = index.events.get(eventId); const t = start(event);
        if (frames.has(eventId) || index.readings?.has(eventId) || isSeriesReadingEvent(event) || t === null || t < a || t >= b) return false;
        return !(span(event) !== null && start(event) <= a && end(event) >= b);
      });
      if (!happened.length) ask('stage-unexplored', `Nothing happens in ${name}'s ${stage} (${timeText(a)} to ${timeText(b)}) beyond what frames it. ${asks} In a story, sketch it: a period with a description, a few Events, a reading where something changed. If it does not matter to this work, record why.`, 'life_events_record', { at: [a, b] });
    }
  }
  const lifeEnd = end(person.life);
  if (lifeEnd !== null && livesEndingAt(index, lifeEnd) >= 2) {
    ask('life-after-story', `${name}'s life is modeled only up to ${timeText(lifeEnd)}, where other modeled lives stop too. If this is a story, what became of them afterwards, through later life and old age? Sketch it, and tag it sketch or invented; if their life ends there, record how. If they are a real person, leave the future open or record a forecast.`, 'life_events_record', { at: [lifeEnd] });
  }
  // A reading of wants in the modeler's own words ("share of one budget of her wanting") is one, as the people check
  // reads it: the question must not say that none was recognized.
  const wantCuts = person.cuts.filter((item) => cutKind(item.cut) === 'wants' || cutFamily(item.cut) === 'wants');
  if (!wantCuts.length) {
    ask('wants-missing', `No motivational-attention Cut was recognized for ${name}. Their wants may already be expressed in descriptions or other records. Read those first: what do they most deeply want, which learned wants serve it, and how do these explain their choices? Refine a missing distinction where useful; add a Cut only when a declared comparison and unit call for one.`, inspectThenRevise(offered));
  } else if (wantCuts.every((item) => answersOf(item.cut).every((answer) => SHARED_WANTS.has(answer.key)))) {
    ask('wants-generic', `${name}'s recognized motivational-attention Cuts use only the shared vocabulary (belonging, competence, autonomy, understanding, well-being). Their particular wants may already be described elsewhere. What does ${name} most deeply want, which learned want serves or displaces it, and where do two conflict? Inspect that account before adding categories.`, inspectOrRevise(offered));
  }
  if (person.arcs.length < 2) {
    ask('shocks-few', `This recognizer found ${person.arcs.length} change arcs for ${name}; changes may already be described elsewhere. Read those records first. Which changes, if any, explain their anticipation, adaptation and current choices? Use a change arc or another structure where it clarifies the account. Do not invent shocks to meet a count; a stable process can also explain a life.`, inspectThenRevise(offered));
  }
  for (const item of person.arcs) {
    if (!item.adaptation) continue;
    if (!(descendants(index, item.adaptation.id).size + (index.cutsByEvent.get(item.adaptation.id) ?? []).length)) {
      ask('adaptation-open', `How did ${name} adapt after "${describe(item.arc)}" (${when(item.focal ?? item.arc)})? What changed in their other processes, what they want, believe and do, and did it recover or become a new baseline? Open the adaptation.`, 'life_events_record', { at: [start(item.focal ?? item.arc), end(item.adaptation)] });
    }
  }
  const series = new Map();
  for (const item of person.cuts) {
    if (start(item.event) === null || cutKind(item.cut) === 'decision' || readingCut(index, item.cut)) continue;
    push(series, `${accountOf(index, item.event.id)}|${questionOf(item.cut).toLowerCase().trim()}|${item.cut.unit}`, item);
  }
  // Nothing about this person followed over time: no question about them read at two dated times. The series checks
  // see only series that exist, so a person with none needs asking here.
  if (![...series.values()].some((list) => list.length >= 2)) {
    ask('development-missing', `Nothing about ${name} is followed over time as shares (dated values do not count). Which of their processes does the work lean on: an outlook, a belief about themselves, a relationship, their work? Carve it into its exclusive categories and record its readings across their life with life_series_record, one for each stretch it holds steady. ${changeQuestions}`, 'life_series_record');
  }
  // Two questions of a principal, not part of the least a life needs: a life with values and nothing that happened in
  // it, and a life whose way of responding nothing follows.
  if (principal) {
    const base = person.personId.replace(/^referent\./u, '');
    const mine = new Set(index.processList.filter((process) => !isLife(process) && (process.scale?.subject_referent_id === person.personId || String(process.id).startsWith(`${base}.`))).map((process) => process.id));
    const valued = new Map();
    for (const series of index.model?.value_series ?? []) {
      if (!mine.has(series.process_id)) continue;
      const times = valued.get(series.process_id) ?? new Set();
      for (const point of series.points ?? []) times.add(point.time);
      valued.set(series.process_id, times);
    }
    // The life, the Events that hold its processes, roots and readings carry processes without moving them.
    const frame = (event) => event.id === person.life.id || /\.is\.[a-z_-]+$/u.test(event.id) || index.rootKinds?.has(event.id) || index.readings?.has(event.id) || isSeriesReadingEvent(event);
    if (valued.size && ![...index.events.values()].some((event) => !frame(event) && (event.process_ids ?? []).some((id) => mine.has(id)))) {
      ask('formative-missing', `${name}'s processes have values, and no Event in the model moves any of them: a life with nothing that happened in it. Which handful of Events made ${name} who they are? Record each with life_events_record, naming the processes it moved with a value before and after, and what ${name} concluded from it in their own terms. A long absence is not an Event: record it as a low value held for years.`, 'life_events_record');
    }
    const inner = index.processList.filter((process) => mine.has(process.id) && (process.scale?.person_part === 'inner' || INNER_PROCESSES.includes(String(process.id).split('.').at(-1))));
    if (!inner.some((process) => (valued.get(process.id)?.size ?? 0) >= 2)) {
      ask('inner-missing', `Nothing follows how ${name} responds across their life. What do they expect of other people, how safe does the world feel to them, what do they believe they deserve, does their effort change anything, how do they carry what they feel, and how close is the story they tell about themselves to what happened? Open these with life_people_record (the inner starting carve) or as processes of their own, and guess each one's value at the start, at every turn and now.`, 'life_people_record');
    }
  }
  const shocksAt = person.arcs.map((item) => start(item.focal ?? item.arc)).filter((value) => value !== null);
  // A modeled cause: a causal relation into the later record or what contains it, or into any of the person's own
  // Events from an Event that starts between the two readings.
  const causal = new Set(['causes', 'enables', 'prevents', 'constrains']);
  const causedBy = (before, after) => { const within = new Set([after.event.id, ...ancestors(index, after.event.id)]);
    return index.relations.some((relation) => causal.has(relation.kind) && (within.has(relation.target_event_id)
      || (person.own.has(relation.target_event_id) && start(index.events.get(relation.source_event_id)) > start(before.event) && start(index.events.get(relation.source_event_id)) <= start(after.event)))); };
  for (const shift of uncausedShifts(series, shocksAt, `${name}'s `, causedBy)) ask('shift-uncaused', shift.question, 'life_model_revise', { at: shift.at, cuts: shift.cuts });
  // A decision is a moment: what the person wants, feels and how they decide should be modeled there first. The moment
  // is the decision Event, give or take its own length, a twentieth of the Event that contains it or a thousandth of
  // the life, whichever is longest; a fixed unit would be a year in a model counted in years.
  for (const item of person.cuts.filter((entry) => cutKind(entry.cut) === 'decision')) {
    const t = start(item.event);
    const length = t === null ? 0 : Math.max(0, (end(item.event) ?? t) - t);
    const container = Math.max(0, ...[...(index.parents.get(item.event.id) ?? [])].map((eventId) => span(index.events.get(eventId)) ?? 0));
    const tolerance = Math.max(length, container / 20, (person.lifeLength ?? 0) / 1_000);
    const around = person.cuts.filter((entry) => entry !== item && ['wants', 'feels', 'how'].includes(cutKind(entry.cut))
      && start(entry.event) !== null && t !== null && start(entry.event) >= t - tolerance && start(entry.event) <= (end(item.event) ?? t) + tolerance);
    if (!around.length) ask('moment-unmodeled', `At "${describe(item.event)}" (${when(item.event)}), before ${name} decides "${item.cut.question}", no nearby wants, feelings or problem-solving Cuts were recognized. What circumstances, wants, knowledge, feelings and constraints explain this choice? Read existing descriptions and other records first; refine the causal account if needed. Numerical Cuts are useful only for declared comparisons, not required scores for a choice.`, inspectOrRevise(offered), { at: [t, end(item.event)], cuts: [item.cut.id] });
    const outside = [...ancestors(index, item.event.id)].filter((eventId) => !person.own.has(eventId));
    if (!outside.length) ask('why-local', `Why does "${item.cut.question}" arise for ${name}? No enclosing Event outside this person's recognized life was found through contains links. That does not rule out causes in other relations or descriptions. Inspect those first, then model any relevant wider developments (institutions, money, technology, family history or place) that the explanation still needs, at their own resolution.`, inspectOrRevise(offered), { cuts: [item.cut.id] });
  }
  // Lack of a recognized decision Cut does not mean that a person makes no choices. A choice set up through the small
  // tools has no unit that names it a decision: it is a Cut a draw is recorded on, or a weighed question asked once
  // about the person, with two or more named answers, that is none of the readings a life is followed through.
  const askedOnce = (item) => person.cuts.filter((other) => questionOf(other.cut) === questionOf(item.cut)).length === 1;
  const fork = (item) => cutKind(item.cut) === 'other' && cutFamily(item.cut) === null && !readingCut(index, item.cut) && !item.cut.conditioning
    && answersOf(item.cut).filter((answer) => answer.key !== 'remainder').length >= 2 && askedOnce(item);
  if (principal && !person.cuts.some((entry) => cutKind(entry.cut) === 'decision' || drawn?.has(entry.cut.id) || fork(entry))) {
    ask('choices-missing', `No decision Cut was recognized for ${name}; their choices may already be recorded as Events or in descriptions. What do they choose, between which options, and why? Read and preserve accepted outcomes, then refine any missing causal account. A decision Cut and recorded draw are optional for a still-open fictional choice whose quantitative question and uncertainty are delegated to you; never redraw retrospective history.`, inspectOrRevise(offered));
  }
  return questions;
}

// Readings of one series: the same question in the same words, unit and answers, within the same life (or outside
// any life). Decisions, conditional shares and readings of the text are other series.
export function readingSeries(index) {
  const lifeOwners = new Map([...index.referents.values()].filter((referent) => referent.lifecycle_event_id).map((referent) => [referent.lifecycle_event_id, referent.id]));
  const lifeOf = (eventId) => (lifeOwners.has(eventId) ? eventId : [...ancestors(index, eventId)].find((id) => lifeOwners.has(id)) ?? null);
  const series = new Map();
  for (const cut of index.cuts) {
    if (cutKind(cut) === 'decision' || readingCut(index, cut) || cut.conditioning) continue;
    const event = index.events.get(cut.parent_event_id);
    if (!event || start(event) === null) continue;
    const life = lifeOf(event.id);
    const answers = answersOf(cut).map((answer) => answer.key).sort().join(', ');
    const root = contextRootOf(index, event.id);
    push(series, JSON.stringify([life, root, questionOf(cut).trim().toLowerCase(), cut.unit ?? null, answers]), { cut, event, life, root, owner: lifeOwners.get(life) ?? null, answers });
  }
  return series;
}
const weightsOf = (cut) => Object.fromEntries(answersOf(cut).map((answer) => [answer.key, answer.weight]));
// Stretches of a life read once though Events happen inside them, where most happens first: a story's present read
// once outweighs a childhood read once. A stretch counts when it is a tenth of the life or more and two or more of the
// Events inside it lie in no finer reading: an Event a finer reading contains has been read more closely, and the rest
// are still read only here. A reading contains an Event that begins at or after its start and before its end, as the
// grammar's half-open intervals say: a reading ending where an Event begins says nothing of it, and a reading
// elsewhere in the stretch opens nothing at that Event, however fine the detail around it. With world, only
// accepted-world readings count, and only the accepted world's Events inside them: a character's inner view is a
// question of its own, not a gap in the world.
function unopenedStretches(index, series, { subject = null, world = false } = {}) {
  const found = [];
  const inWorld = (eventId) => { const kind = contextKindOf(index, eventId); return !kind || kind === 'accepted_world'; };
  for (const list of series.values()) {
    for (const item of list) {
      if (subject && item.owner !== subject) continue;
      if (world && item.root && index.rootKinds.get(item.root) !== 'accepted_world') continue;
      const length = span(item.event); const lifeLength = span(index.events.get(item.life));
      if (!item.life || !(length > 0) || !(lifeLength > 0) || length < lifeLength * 0.1) continue;
      const [a, b] = [start(item.event), end(item.event)];
      const finer = list.filter((other) => other !== item && start(other.event) >= a && end(other.event) <= b && span(other.event) < length);
      const happenings = [...descendants(index, item.life)].map((id) => index.events.get(id)).filter((event) => event && event.id !== item.event.id
        && !index.readings?.has(event.id) && !isSeriesReadingEvent(event) && !/\.is\.[a-z]+$/u.test(event.id) && start(event) !== null && start(event) > a && start(event) < b
        && !(span(event) !== null && start(event) <= a && end(event) >= b) && (!world || inWorld(event.id))
        && !finer.some((other) => start(other.event) <= start(event) && start(event) < end(other.event)));
      if (happenings.length >= 2) found.push({ item, a, b, happenings });
    }
  }
  return found.sort((x, y) => y.happenings.length - x.happenings.length || (y.b - y.a) - (x.b - x.a));
}
// One question about one subject whose readings the viewer splits into separate curves, as cut-trajectories groups them.
function splitSeries(index, series) {
  if (!index.model) return [];
  const drawnCuts = new Set(cutTrajectories({ inspection: { model: index.model }, numerics: projectNumerics(index.model) }).flatMap((row) => row.points.map((point) => point.cutId)));
  const found = [];
  for (const list of series.values()) {
    const drawn = list.filter((item) => drawnCuts.has(item.cut.id)), apart = list.filter((item) => !drawnCuts.has(item.cut.id) && (span(item.event) ?? 0) > 0);
    if (drawn.length >= 2 && apart.length) found.push({ owner: list[0].owner, question: questionOf(list[0].cut), drawn: drawn.length, apart });
  }
  return found;
}
// The stretches still read once in a subject's life, for a series tool to report after a change.
export function flatStretches(model, subject, limit = 3, { world = false } = {}) {
  const index = indexModel(model);
  // The Events a stretch passes over, the most important first and then the shortest, so the agent sees what it skips.
  const rank = importanceRanks(model?.meaning_model);
  const order = (x, y) => (rank.get(x.id) ?? Infinity) - (rank.get(y.id) ?? Infinity) || (span(x) ?? 0) - (span(y) ?? 0);
  return unopenedStretches(index, readingSeries(index), { subject, world }).slice(0, limit)
    .map(({ item, a, b, happenings }) => ({ question: questionOf(item.cut), from: a, to: b, events: happenings.length,
      examples: [...happenings].sort(order).slice(0, 3).map((event) => textStart(String(event.boundary ?? event.id).replace(/\s+/gu, ' '), 60)), cut: item.cut.id }));
}
const sharesText = (values) => Object.entries(values).filter(([key, value]) => key !== 'remainder' || Math.abs(value) > 1e-9)
  .map(([key, value]) => `${key} ${(Math.round(value * 100) / 100).toFixed(2)}`).join(', ');
// A reading across an interval is the average over it, so the readings opened inside it must average to it. Where they
// cover only part of it, the rest of the stretch must make up the difference: that implied average is what to check.
function nestedAverages(series) {
  const found = [];
  for (const list of series.values()) {
    const timed = list.filter((item) => (span(item.event) ?? 0) > 0);
    for (const parent of timed) {
      const [a, b] = [start(parent.event), end(parent.event)];
      const inside = timed.filter((item) => item !== parent && start(item.event) >= a && end(item.event) <= b && span(item.event) < span(parent.event));
      const outer = inside.filter((item) => !inside.some((other) => other !== item && start(other.event) <= start(item.event)
        && end(other.event) >= end(item.event) && span(other.event) > span(item.event)));
      if (!outer.length) continue;
      outer.sort((x, y) => start(x.event) - start(y.event));
      if (outer.some((item, i) => i && start(item.event) < end(outer[i - 1].event))) continue;
      const shares = outer.map((item) => span(item.event) / span(parent.event));
      const coverage = shares.reduce((sum, share) => sum + share, 0);
      const p = weightsOf(parent.cut);
      const used = Object.fromEntries(Object.keys(p).map((key) => [key, outer.reduce((sum, item, i) => sum + shares[i] * (weightsOf(item.cut)[key] ?? 0), 0)]));
      found.push({ parent, outer, coverage, p, used, residual: Object.fromEntries(Object.keys(p).map((key) => [key, p[key] - used[key]])) });
    }
  }
  return found;
}

// Questions of the whole model, in any mode: time, causes, the abstraction ladder, decisions and estimates.
// What the read carries of the spatial inventory: every count, and the few declarations that need attention (a position
// with a gap, a place history left empty), or the first few when none does. A model with a hundred positions would
// otherwise list them on every read; any of them is looked up by id.
const SPATIAL_SHOWN = 3;
function spatialInRead(spatial) {
  const few = (all, needing) => { const first = all.filter(needing); return (first.length ? first : all).slice(0, SPATIAL_SHOWN); };
  const positions = few(spatial.positions, (position) => position.gaps.length > 0);
  const subjects = few(spatial.placeHistory.subjects, (item) => item.emptyPlaceIndex && !item.coarseLocationProcesses);
  const left = spatial.positions.length - positions.length + spatial.placeHistory.subjects.length - subjects.length;
  return { ...spatial, positions, positionsOmitted: spatial.positions.length - positions.length,
    placeHistory: { ...spatial.placeHistory, subjects, subjectsOmitted: spatial.placeHistory.subjects.length - subjects.length },
    namedRegionEventIds: spatial.namedRegionEventIds.slice(0, SPATIAL_SHOWN),
    ...(left > 0 ? { shown: 'The declarations that need attention come first; the rest are not listed. Look one up by id with life_model_inspect (ids), or list them with text "position".' } : {}) };
}

// A review is local to the evidence named by a single question. Hash the scoped
// records, never the entire model revision or the generated wording of the prompt.
const REVIEW_SCHEMA = 'meaning-model-evidence-review/v1';
function evidenceHash(kind, records) {
  const json = JSON.stringify([REVIEW_SCHEMA, kind, records], (_, value) =>
    value && typeof value === 'object' && !Array.isArray(value)
      ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, value[key]])) : value);
  return createHash('sha256').update(json).digest('hex');
}

function processEvidence(index, id) {
  const children = new Map();
  for (const edge of index.model.decomposition ?? []) push(children, edge.parent, edge.child);
  const related = walk(children, id).add(id);
  return [index.processList.filter((item) => related.has(item.id)),
    (index.model.decomposition ?? []).filter((edge) => related.has(edge.parent)),
    (index.model.value_series ?? []).filter((item) => related.has(item.process_id))];
}

function worldQuestions(index, lives, draws, spatial, wholeLives = storyProfile(), shown = null, sufficient = null, offered = everyTool) {
  const questions = [];
  const ask = (kind, question, tool, extra = {}) => { if (asked(kind, wholeLives)) questions.push({ kind, subject: null, principal: false, question, tool, ...extra }); };
  // A question that lists records, each of them answerable alone, is asked about those that no note answers. With every
  // one of them noted the list stays whole, and the question counts as answered (modelQuestions).
  const left = (kind, field, list) => { const open = sufficient ? list.filter((item) => !sufficient.covers({ kind, [field]: [item.id] })) : list; return open.length ? open : list; };
  const timed = [...index.events.values()].filter((event) => span(event) !== null);
  if (index.events.size && !timed.length) ask('time-missing', 'No explicit Event interval was found. Does this model need to answer temporal questions? Inspect any ordering, descriptions and declared clock first; add intervals at the supported resolution where needed. A timeless conceptual model need not acquire invented dates.', inspectOrRevise(offered));
  if (timed.length) {
    const first = minOf(timed.map(start));
    const last = maxOf(timed.map(end));
    const longest = maxOf(timed.map(span));
    const longestLife = Math.max(0, ...lives.map((item) => item.read.lifeLength ?? 0));
    // A containing world need not be dated, nor extend beyond the declared scope of its contents.
    const enclosureTargets = lives.length ? lives.map((item) => item.read.life?.id).filter(Boolean) : timed.map((event) => event.id);
    const targetAncestors = enclosureTargets.map((eventId) => ancestors(index, eventId));
    const hasEnclosure = targetAncestors.length > 0 && [...targetAncestors[0]].some((eventId) =>
      targetAncestors.every((parents) => parents.has(eventId)));
    if (!hasEnclosure && (longest < (last - first) * 0.8 || (lives.length && longest <= longestLife * 1.2))) {
      ask('macro-missing', `Recorded intervals span ${first} to ${last}, and no shared enclosing Event was recognized through contains links. Bounded intervals do not establish that a wider world or its explanation is absent. Read the existing context, relations and descriptions: which longer or wider developments actually explain this situation, and does any consequential gap remain? Model only the relevant missing context at its own resolution.`, inspectOrRevise(offered));
    }
  }
  // A driver nobody has opened: a process that is one number, with nothing beneath it, that the Events keep moving. It
  // is named, in any mode, because a world is explored by dividing what moves it: what happens to an engine, a market
  // or a state then comes out of its parts, and a draw on it rests on something. A part counts as much as a process at
  // the top: a part the Events keep moving is the next place to open, and so the tree grows past one level. A person's
  // own processes are left to the questions about that person.
  // A process that sits under the whole only for now is not one of its parts, so the whole still has nothing beneath it.
  const divided = new Set();
  const forNow = filedByDefault(index.model?.processes ?? [], index.model?.decomposition ?? index.model?.decompositions ?? []);
  for (const edge of index.model?.decomposition ?? index.model?.decompositions ?? []) if (!forNow.underWhole(edge)) divided.add(edge.parent);
  const lifeIds = lives.map((item) => item.id);
  const ofPerson = (process) => lifeIds.includes(process.scale?.subject_referent_id) || lifeIds.some((lifeId) => String(process.id).startsWith(`${lifeId}.`));
  const movedBy = new Map();
  for (const event of index.events.values()) {
    for (const processId of new Set([...(event.levels ?? []).map((level) => level.process_id), ...(event.process_ids ?? [])])) movedBy.set(processId, (movedBy.get(processId) ?? 0) + 1);
  }
  const drivers = left('driver-undivided', 'processes', (index.processList ?? []).filter((process) => !divided.has(process.id) && !ofPerson(process)
    && !String(process.id).startsWith('concept-index.') && (movedBy.get(process.id) ?? 0) >= 2))
    .sort((a, b) => movedBy.get(b.id) - movedBy.get(a.id) || String(a.id).localeCompare(String(b.id)));
  // In the replies to writes (shown), a driver is named a few times and then left to the full read: the least named
  // come first, so the names change from one reply to the next, and a driver passed over DRIVER_SHOWINGS times is not
  // named again by this server process. The full read names them all, the most moved first.
  const toName = shown ? drivers.filter((process) => (shown.get(process.id) ?? 0) < DRIVER_SHOWINGS)
    .sort((a, b) => (shown.get(a.id) ?? 0) - (shown.get(b.id) ?? 0)) : drivers;
  if (toName.length) {
    const named = toName.slice(0, 3); const [first] = named; const one = named.length === 1;
    ask('driver-undivided', `${named.map((process) => `${process.id} (moved by ${movedBy.get(process.id)} Events)`).join(', ')}${drivers.length > named.length ? `, and ${drivers.length - named.length} more,` : ''} ${one ? 'is one number that your Events keep moving, with nothing beneath it' : 'are single numbers that your Events keep moving, with nothing beneath them'}: a place nobody has visited. What makes ${one ? 'it' : 'each'} rise or fall? Divide ${one ? 'it' : 'the one the work leans on most'} into the processes that make it up, open each under it (life_values_record with process {label, unit, parent: "${first.id}"}), and guess their states across the whole span, so that what happens to it comes out of its parts and a draw on it rests on something.`,
      'life_values_record (process.parent), or life_carve_record for a tested carve', { processes: named.map((process) => process.id) });
  }
  // Structures on top of structures: processes that drive one another, compose higher ones and open into finer ones.
  const { dependencies, divisions: decompositions } = index.abstractions;
  if (index.processes >= 10 && dependencies + decompositions === 0) {
    ask('structure-flat', `This model has ${index.processes} processes, and none is recorded as depending on another or decomposed into others. Build structures on top of them: which process drives which, and through what? Which higher-level process do several of them compose, and which consequential process should open into sub-processes? Record the dependencies and decompositions, and use each new structure to find the next.`, 'life_model_revise', { processes: index.processes });
  } else if (index.processes >= 10 && dependencies === 0) {
    // Dividing a process says what it is made of, not what drives it: the question about what drives what stays open
    // until a dependency is recorded, whatever has been divided.
    ask('dependencies-missing', `This model has ${index.processes} processes and none is recorded as driving another. Which process drives which, and through what: what rises or falls because another does, and what limits what? Record each as a dependency between the two (life_model_revise, change.upsert.dependencies: {id, source, target, kind} with kind causes, constrains, derives or observes), and use each one to find the next.`, 'life_model_revise', { processes: index.processes });
  }
  // Readings show where something changes; they do not deepen the account. When they outgrow the processes, open processes.
  const readingCount = index.cuts.filter((cut) => readingCut(index, cut)).length;
  if (readingCount > Math.max(20, 2 * index.processes)) {
    ask('readings-over-processes', `This model holds ${readingCount} readings and ${index.processes} process${index.processes === 1 ? '' : 'es'}. Readings show where something changes; they do not deepen the account. Before reading more, open the processes behind the largest changes the readings show: their phases, causes and sub-processes, and the values they take over time.`, 'life_model_revise', { readings: readingCount, processes: index.processes });
  }
  // Containment is one route to context, not an exhaustive causal account.
  const people = new Set(lives.flatMap((item) => [...item.read.own]));
  for (const cut of index.cuts.filter((item) => cutKind(item) === 'decision')) {
    if (people.has(cut.parent_event_id)) continue;
    if (!ancestors(index, cut.parent_event_id).size) ask('why-local', `Why does "${cut.question}" arise? No contains ancestor was found for its Event. Causes or context may be expressed through other relations or descriptions; inspect them before adding anything. Which relevant circumstances explain the choice, and is that account sufficient?`, inspectOrRevise(offered), { cuts: [cut.id] });
  }
  // Up the ladder: the model's Events should instantiate concepts, and regularities should link them.
  const { concepts, abstractRelations, laws, claims, regularities } = index.abstractions;
  if (index.events.size >= 8 && concepts < Math.max(3, Math.floor(index.events.size / 20))) {
    ask('concepts-thin', `The model has ${index.events.size} Events and ${concepts} concept${concepts === 1 ? '' : 's'}. What are these Events instances of? Climb up: name the concepts they realize, how the concepts specialize, oppose or express one another, and which one explains several of them at once.`, 'life_model_revise');
  }
  // Regularities stated as laws, claims or relations between concepts all answer it.
  if (index.events.size >= 8 && laws + claims + regularities === 0) {
    ask('laws-missing', `What regularities hold across these Events: when one thing happens, what tends to follow, for whom, and why? State them as laws, claims or abstract relations (constrains, opposition, analogy or other), and test them against what the model shows. If the work needs none, say why once, in ${sufficientNote('laws-missing')}.`, 'life_model_revise');
  }
  const byQuestion = new Map();
  for (const cut of index.cuts) if (!index.readings?.has(cut.parent_event_id)) push(byQuestion, questionOf(cut).toLowerCase().trim(), cut);
  for (const [question, list] of byQuestion) {
    if (list.length >= 3 && concepts < 3) ask('recurring-question', `"${list[0].question}" is asked at ${list.length} moments. What general pattern do the answers show across them, and which concept or law is it? Climb up.`, 'life_model_revise', { cuts: list.slice(0, 8).map((cut) => cut.id), key: question });
  }
  // Where things happen: the physical coordinates of the moments that carry the work. A moment is an Event that
  // carries Cuts or that someone takes part in, so a model built with the small tools is asked too.
  const taken = (index.model?.meaning_model?.event_referent_bindings ?? []).filter((binding) => binding.binding_type === 'participant' && binding.target?.kind === 'event' && !binding.withdrawn)
    .map((binding) => binding.target.event_id);
  const unplaced = left('place-missing', 'eventIds', unplacedEvents(index, [...new Set([...index.cutsByEvent.keys(), ...taken])]));
  if (unplaced.length) ask('place-missing', `${unplaced.length} moment${unplaced.length === 1 ? '' : 's'} that ${unplaced.length === 1 ? 'carries' : 'carry'} Cuts or that someone takes part in ${unplaced.length === 1 ? 'has' : 'have'} no place (for example ${unplaced.slice(0, 3).map((event) => event.id).join(', ')}). Where does each happen, where is each person and Thing in it, and in what physical state? Record the places (life_events_record: things with kind place, each within the larger place), give each Event its place, and model the physical processes of the Things taking part. Where reach, movement, sightlines or access matter, say where each one stands (at, in the frame its place declares). Use numerical coordinates only when they help answer the question; a named place alone does not establish those relations.`, 'life_events_record', { eventIds: unplaced.slice(0, 12).map((event) => event.id) });
  if (spatial.incompletePositionProcesses) ask('spatial-declaration-incomplete', `${spatial.incompletePositionProcesses} declared position processes lack a recognized valid value, frame, units, subject binding or native spatial_entity support, or provenance. Inspect depth.spatial for the specific gaps and the original records for other conventions before changing anything. Complete declarations needed for the intended physical reasoning or view; do not invent measurements or call the presence of a number complete geometry.`, 'life_model_inspect, then life_model_revise if needed');
  else if (spatial.status === 'qualitative_locations_only') ask('spatial-resolution', `Named regions or setting bindings are present, but no usable native numerical positions were recognized. Does the intended physical view or reasoning need distances, drawable placement or motion? If so, declare useful positions with frame, axes, units, stable subjects, evidence and precision. Sourced geographical representative points and explicitly authored fictional local layouts are both valid; distinguish them. Otherwise keep the qualitative account and say why it is sufficient once, in ${sufficientNote('spatial-resolution')}. Do not report qualitative placement as coordinates, or infer geography from names.`, 'life_model_inspect, life_understanding_record; life_model_revise when useful');
  if (spatial.placeHistory.withoutCoarseHistory) ask('spatial-history-unopened', `${spatial.placeHistory.withoutCoarseHistory} declared place-process indexes are empty and have no recognized coarse location episodes. Town markers and isolated room positions do not establish a subject's location history. Inspect linked Events and other conventions first. When movement through a life or process matters, connect dated home bases, workplaces, visits and transitions to that same subject; keep unknown periods visible and use one compatible frame for a drawable sequence. Distinguish a base from continuous bodily presence. Explore how access, privacy, distance or material conditions affect the subject's actions and understanding, linking the relevant thoughts to the actual places and Events. Do not manufacture journeys, memories, numerical precision or extra thought nodes merely to satisfy this question; record when the current resolution is sufficient.`, 'life_model_inspect, life_model_revise, life_understanding_record');
  // Draws are recorded in the graph, not the model. Without the graph the tool cannot tell which decisions are drawn,
  // so it names them together rather than claiming each is undrawn. A draw settles what is open: a choice in a story,
  // a scenario, a forecast or a counterfactual. In a model of what happened a decision is observed, not drawn. So
  // outside the storytelling profile the decisions are named once, together, with that said first, and a Cut that
  // already has a continuation conditioned on one of its answers is not open and is left out.
  const fiction = storyProfile();
  const surface = surfaceModes();
  const outcomeReaders = surface.has('life_narrative_query') ? 'life_narrative_query or life_meaning_query' : 'life_model_inspect or life_understanding_read';
  const continued = new Set(index.cuts.map((cut) => cut.conditioning?.cut_id).filter(Boolean));
  const decisionCuts = index.cuts.filter((item) => cutKind(item) === 'decision' && (fiction || !continued.has(item.id)));
  const drawnCuts = new Set((draws ?? []).map((item) => item.cutId));
  const undrawnCuts = decisionCuts.filter((cut) => !drawnCuts.has(cut.id));
  const cutList = (cuts) => `${cuts.length} decision Cut${cuts.length === 1 ? '' : 's'} (${cuts.slice(0, 4).map((cut) => cut.id).join(', ')}${cuts.length > 4 ? ', and more' : ''})`;
  const openOnly = 'In a model of what happened a decision is observed, not drawn: an outcome that is recorded or known is kept, not drawn again. Where a choice is still open, in a scenario, a forecast or a counterfactual, with a meaningful quantitative question and an uncertainty that is yours to settle, life_direction_draw draws it from its weights and records the draw.';
  if (draws === null) {
    const decisions = decisionCuts;
    if (decisions.length) ask('decision-undrawn', fiction ? `The model holds ${decisions.length} decision Cut${decisions.length === 1 ? '' : 's'} (${decisions.slice(0, 4).map((cut) => cut.id).join(', ')}${decisions.length > 4 ? ', and more' : ''}); their draw history is unknown without the story graph. Read life_model_questions with graphHash and the accepted outcome records. Preserve accepted or retrospective outcomes: absence of a draw receipt does not make them undecided. Sample only a still-open fictional choice when its quantitative question and uncertainty are delegated to you.`
      : `The model holds ${cutList(decisions)}; whether any was drawn is unknown without the graph that records draws: read life_model_questions with graphHash. ${openOnly}`, 'life_model_questions (graphHash)', { cuts: decisions.map((cut) => cut.id) });
  } else if (fiction) {
    for (const cut of undrawnCuts) {
      ask('decision-undrawn', `No recorded draw was found for "${cut.question}" in the supplied graph. Inspect its accepted outcome and provenance before treating it as open; retrospective or already authored outcomes must be preserved, not redrawn. Only for a still-open fictional choice with a meaningful quantitative question and delegated uncertainty may you choose a recorded draw.`, `${outcomeReaders}; life_direction_draw only for delegated open choices`, { cuts: [cut.id] });
    }
  } else if (undrawnCuts.length) {
    const open = left('decision-undrawn', 'cuts', undrawnCuts);
    ask('decision-undrawn', `No recorded draw was found for ${cutList(open)}. ${openOnly}`, `${outcomeReaders}; life_direction_draw only for open choices`, { cuts: open.slice(0, 12).map((cut) => cut.id) });
  }
  // A drawn remainder may need an opening; its later resolution can also be recorded in another form.
  for (const draw of (draws ?? []).filter((item) => item.realized === 'remainder')) {
    const cut = index.cuts.find((item) => item.id === draw.cutId);
    if (!cut || index.cuts.some((item) => item.conditioning?.cut_id === draw.cutId && item.conditioning?.answer_key === 'remainder')) continue;
    ask('remainder-unopened', `The draw on "${cut.question}" landed on the remainder, and no Cut conditioned on that answer was recognized. Read any subsequent Events and accepted outcome first. If it remains unresolved, model the admissible continuations; a conditioned Cut and further draw are optional when their quantitative question and uncertainty are delegated. Preserve a resolution already recorded in another form.`, `${inspectOrRevise(offered)}; optional conditioned Cut and recorded draw`, { cuts: [cut.id] });
  }
  // An explicitly static process already declares intentional constancy; do not demand manufactured movement.
  // A process with a dated value trajectory (>= 2 points) or Event levels does not hold "only a starting value".
  const observed = new Set([...index.events.values()].flatMap((event) => [
    ...(event.process_ids ?? []), ...(event.observation_process_ids ?? []), ...(event.levels ?? []).map((level) => level.process_id),
  ]));
  const valuedSeries = new Set((index.model?.value_series ?? []).filter((series) => (series.points?.length ?? 0) >= 2).map((series) => series.process_id));
  const still = left('process-unobserved', 'processes', (index.processList ?? []).filter((process) => process.update_mode !== 'static' && !observed.has(process.id) && !valuedSeries.has(process.id) && !String(process.id).startsWith('concept-index.')));
  if (still.length) ask('process-unobserved', `${still.length} process${still.length === 1 ? ' holds' : 'es hold'} only a starting value, and no Event observes ${still.length === 1 ? 'it' : 'them'} (for example ${still.slice(0, 4).map((process) => `${process.id}${typeof process.initial_value?.value === 'number' ? ` ${process.initial_value.value}` : ''}`).join(', ')}). Give each a dated trajectory, observed at the Events where it matters, and the thresholds at which what depends on it fails.`, 'life_values_record, life_events_record', { processes: still.map((process) => process.id) });
  // A process whose recorded values change while no Event moves or observes it: the number moved, and nothing in the
  // model happened to move it. It is asked apart from process-unobserved, which is for a process with no trajectory at
  // all. A value held level needs no Event, and a process that another is recorded as causing or deriving has its
  // mover, so neither is asked about.
  const movedByEvents = movesOutsideFrames(index);
  const driven = new Set((index.model?.dependencies ?? []).filter((dependency) => ['causes', 'derives'].includes(dependency.kind)).map((dependency) => dependency.target));
  // Each process's sharpest change between two neighbouring values, measured as the jumps are (numberJumps below): as a
  // share of a defined scale, or of everything the value is recorded as doing, floored at half its peak.
  const processById = new Map((index.processList ?? []).map((process) => [process.id, process]));
  const largestStep = new Map();
  for (const series of index.model?.value_series ?? []) {
    const points = (series.points ?? []).filter((point) => Number.isFinite(point.time) && Number.isFinite(point.value)).sort((a, b) => a.time - b.time);
    if (points.length < 2) continue;
    const process = processById.get(series.process_id); const bounds = process?.value_type?.bounds;
    const anchored = (ANCHORED_UNIT.test(String(process?.unit ?? '')) || process?.scale?.kind === 'defined-scale')
      && Number.isFinite(bounds?.minimum) && Number.isFinite(bounds?.maximum) && bounds.maximum > bounds.minimum;
    const values = points.map((point) => point.value); const [low, high] = [minOf(values), maxOf(values)];
    const span = anchored ? bounds.maximum - bounds.minimum : Math.max(high - low, 0.5 * Math.max(Math.abs(low), Math.abs(high)));
    for (let at = 1; at < points.length; at += 1) {
      const [from, to] = [points[at - 1], points[at]];
      const size = span > 0 ? Math.abs(to.value - from.value) / span : 0; const took = to.time - from.time;
      const best = largestStep.get(series.process_id);
      if (size > 0 && (!best || size > best.size || (size === best.size && took < best.took))) largestStep.set(series.process_id, { size, took, from, to });
    }
  }
  const unmoved = left('process-unmoved', 'processes', (index.processList ?? []).filter((process) => process.update_mode !== 'static' && largestStep.has(process.id) && !movedByEvents.has(process.id)
    && !driven.has(process.id) && !isLife(process) && !String(process.id).startsWith('concept-index.'))
    .sort((a, b) => largestStep.get(b.id).size - largestStep.get(a.id).size || largestStep.get(a.id).took - largestStep.get(b.id).took || String(a.id).localeCompare(String(b.id))));
  if (unmoved.length) {
    // Two decimals, and for the two times as many more as it takes to tell them apart: two values a day apart are
    // otherwise shown at the same time.
    const amount = (value, decimals = 2) => String(Number(Number(value).toFixed(decimals)));
    const step = (process) => {
      const { from, to } = largestStep.get(process.id);
      const decimals = [2, 3, 4, 5].find((places) => amount(from.time, places) !== amount(to.time, places)) ?? 6;
      return `${process.id} ${amount(from.value)} at ${amount(from.time, decimals)} to ${amount(to.value)} at ${amount(to.time, decimals)}`;
    };
    const one = unmoved.length === 1;
    ask('process-unmoved', `${unmoved.length} process${one ? ' changes' : 'es change'} value over time, and no Event moves ${one ? 'it' : 'them'} (for example ${unmoved.slice(0, 4).map(step).join('; ')}). A number that moves has something moving it. For each: what happened between those two values, to whom, and what else did it change? Record that with life_events_record, naming the process with its value before and after. Where another process drives it, record a dependency between the two.`, 'life_events_record', { processes: unmoved.map((process) => process.id) });
  }
  // A life that is one Event with nothing inside is a name with dates.
  const principalIds = new Set(lives.filter((item) => item.principal !== false).map((item) => item.id));
  const thin = left('life-thin', 'referents', [...index.referents.values()].filter((referent) => referent.lifecycle_event_id && !principalIds.has(referent.id)
    && !(index.children.get(referent.lifecycle_event_id) ?? []).length && !(index.cutsByEvent.get(referent.lifecycle_event_id) ?? []).length));
  if (thin.length) ask('life-thin', `${thin.length} li${thin.length === 1 ? 'fe is' : 'ves are'} one Event with nothing inside (${thin.slice(0, 8).map((referent) => displayName(referent.id)).join(', ')}${thin.length > 8 ? ', and more' : ''}). For a person: a want, a shock and the periods their part in the world needs. For a Thing (a machine, a document, an institution): its parts, capacities, limits and failure modes, and its history.`, offered('life_profile_compile') ? 'life_profile_compile (person_scaffold or thing_scaffold) or life_model_revise' : 'life_people_record for a person; life_model_revise for a thing', { referents: thin.map((referent) => referent.id) });
  const unestimated = left('weights-unestimated', 'cuts', index.cuts.filter((cut) => !estimated(cut) && cutKind(cut) !== 'other'));
  if (unestimated.length) ask('weights-unestimated', `${unestimated.length} Cut${unestimated.length === 1 ? '' : 's'} carry weights nobody estimated (for example ${unestimated.slice(0, 3).map((cut) => cut.id).join(', ')}). Estimate them from their described situations, or record whose distribution they are: begin each Cut\'s provenance with estimator:, supplied: or a tag and why (sketch: …), as life_series_record does.`, offered('life_estimate_cut_shares') ? 'life_estimate_cut_shares or life_process_estimate' : 'life_model_revise', { cuts: unestimated.slice(0, 12).map((cut) => cut.id) });
  const undescribed = left('event-undescribed', 'eventIds', [...index.cutsByEvent.keys()].map((eventId) => index.events.get(eventId)).filter((event) => event && !index.readings?.has(event.id) && !String(event.description ?? '').trim()));
  if (undescribed.length) ask('event-undescribed', `${undescribed.length} Event${undescribed.length === 1 ? '' : 's'} carrying Cuts ${undescribed.length === 1 ? 'has' : 'have'} no description (for example ${undescribed.slice(0, 3).map((event) => event.id).join(', ')}). What happens in each? Describe it, so its numbers mean something.`, 'life_model_revise', { eventIds: undescribed.slice(0, 12).map((event) => event.id) });
  if (lives.length) {
    const personIds = new Set(lives.map((item) => item.id));
    for (const [referentId, eventIds] of index.eventsOf) {
      const referent = index.referents.get(referentId);
      if (personIds.has(referentId) || eventIds.length < 2 || !referent || referent.lifecycle_event_id) continue;
      ask('secondary-without-life', `${referentId} takes part in ${eventIds.length} Events but has no life. If it is a person: who are they, what do they want, and what happened to them? Give them a life. If it is a thing (a machine, a house, an institution, a document), how does it work: its parts, capacities, limits and failure modes, its history, and how does it constrain what people can do?`, offered('life_profile_compile') ? 'life_people_record for a person; life_profile_compile (thing_scaffold), then life_model_revise, for a thing' : 'life_people_record for a person; life_model_revise for a thing', { referents: [referentId] });
    }
  }
  // Readings over time: the long view and the detail must agree, a long stretch in which things happen needs readings
  // after them, and one question asked in different words splits a series apart.
  const series = readingSeries(index);
  const capped = (kind, cap) => {
    let n = 0;
    return (question, tool, extra, evidence) => {
      if (n >= cap) return;
      const fields = evidence ? { ...extra, evidenceHash: evidenceHash(kind, evidence()) } : extra;
      ask(kind, question, tool, fields);
      // An answered candidate still counts as answered in the report. Leave room for the next open one.
      if (!sufficient?.covers({ kind, ...fields })) n += 1;
    };
  };
  const average = capped('reading-average', 8);
  for (const { parent, outer, coverage, p, used, residual } of nestedAverages(series)) {
    const q = questionOf(parent.cut); const at = [start(parent.event), end(parent.event)]; const cuts = [parent.cut.id, ...outer.map((item) => item.cut.id)];
    if (coverage >= 1 - 1e-6) {
      if (Object.keys(p).some((key) => Math.abs(residual[key]) > 0.02)) average(`If "${q}" asks for the average over each stretch, the readings inside the one ${when(parent.event)} average ${sharesText(used)}, but it says ${sharesText(p)}. Does that make sense? If not, revise the long reading or the detail and record why; if these readings are not time-averages of one question, record that instead.`, 'life_model_revise', { at, cuts });
    } else if (Object.values(residual).some((value) => value < -0.005)) {
      average(`If "${q}" asks for the average over each stretch, the one ${when(parent.event)} cannot hold as recorded: the finer readings inside it already take more ${Object.keys(residual).filter((key) => residual[key] < -0.005).join(' and ')} than it allows for the whole stretch. Revise the long reading or the detail and record why; if these readings are not time-averages of one question, record that instead.`, 'life_model_revise', { at, cuts });
    } else {
      const rest = Object.fromEntries(Object.entries(residual).map(([key, value]) => [key, value / (1 - coverage)]));
      if (Object.keys(p).some((key) => Math.abs(rest[key] - p[key]) >= 0.1)) average(`If "${q}" asks for the average over each stretch, the finer readings cover ${Math.round(coverage * 100)}% of the one ${when(parent.event)}. For it (${sharesText(p)}) to hold, the rest of that stretch must average ${sharesText(rest)}: a constraint on the average over those years, not their shape. Does that make sense? If not, revise the long reading or the detail and record why.`, 'life_model_revise', { at, cuts });
    }
  }
  const stretch = capped('reading-stretch-unopened', 8);
  const planned = offered('life_series_plan');
  for (const { item, a, b, happenings } of unopenedStretches(index, series)) {
    stretch(`${item.owner ? `${displayName(item.owner)}: ` : ''}"${questionOf(item.cut)}" is read once ${when(item.event)}: one average for the whole stretch, though ${happenings.length} Events happen inside it (for example "${textStart(describe(happenings[0]), 90)}"). Open the stretch at those Events: what was it like after each? ${planned ? 'life_series_plan lays out the readings at a step you choose (quarterly where the work needs detail), each nested in this reading with the average it must keep.' : 'Record finer readings inside this one with life_series_record, at a step you choose (quarterly where the work needs detail), so that together they keep its average.'} One reading per stretch is a sketch, not a life.`,
      planned ? 'life_series_plan' : 'life_series_record', { at: [a, b], cuts: [item.cut.id], ...(item.owner ? { subject: item.owner } : {}) }, () => [item.cut, item.event, happenings]);
  }
  // One question about one subject the viewer cannot draw as one curve: some of its readings sit in Events that name
  // processes the others do not, so they count as a separate series and drop out of the curve.
  const split = capped('series-split', 4);
  for (const { owner, question, drawn, apart } of splitSeries(index, series)) {
    split(`${owner ? `${displayName(owner)}: ` : ''}"${question}" is read ${drawn + apart.length} times, but ${apart.length} of the readings (${apart.slice(0, 3).map((item) => `${when(item.event)}`).join('; ')}) sit in Events that name processes the others do not (${[...new Set(apart.flatMap((item) => item.event.process_ids ?? []))].slice(0, 4).join(', ') || 'a different process scope'}), so the viewer draws them apart from the curve. Record those stretches again with life_series_record under the life, or move the readings so they share one process scope.`,
      'life_series_record', { cuts: apart.slice(0, 8).map((item) => item.cut.id), ...(owner ? { subject: owner } : {}) });
  }
  // What every change means. When a reading moves by more than MAX_UNCAUSED_SHIFT from the one before it, ask what that
  // means, why then, and what it changes in turn. People's series are asked by shift-uncaused; this asks it of every
  // other subject (a company, a protocol, a market). A causal relation into the later reading answers it.
  const personIds = new Set(lives.map((item) => item.id));
  const personEvents = new Set(lives.flatMap((item) => [...(item.read?.own ?? [])]));
  const causalKinds = new Set(['causes', 'enables', 'prevents', 'constrains']);
  const changeMeaning = capped('change-unexplored', 6);
  for (const list of series.values()) {
    if (personIds.has(list[0].owner) || list.some((item) => personEvents.has(item.event.id))) continue;
    const top = list.filter((item) => (span(item.event) ?? 0) > 0 && !list.some((other) => other !== item && start(other.event) <= start(item.event)
      && end(other.event) >= end(item.event) && span(other.event) > span(item.event))).sort((a, b) => start(a.event) - start(b.event));
    for (let i = 1; i < top.length; i += 1) {
      const [before, after] = [top[i - 1], top[i]];
      const [a, b] = [weightsOf(before.cut), weightsOf(after.cut)];
      const moved = Object.keys({ ...a, ...b }).filter((key) => key !== 'remainder' && Math.abs((b[key] ?? 0) - (a[key] ?? 0)) > MAX_UNCAUSED_SHIFT + 1e-9);
      if (!moved.length) continue;
      const within = new Set([after.event.id, ...ancestors(index, after.event.id)]);
      if (index.relations.some((relation) => causalKinds.has(relation.kind) && within.has(relation.target_event_id))) continue;
      const [key] = moved;
      changeMeaning(`${list[0].owner ? `${displayName(list[0].owner)}: ` : ''}"${questionOf(after.cut)}" moves ${key} from ${(a[key] ?? 0).toFixed(2)} to ${(b[key] ?? 0).toFixed(2)} between ${timeText(start(before.event))} and ${timeText(start(after.event))}. What does that mean: what is changing, why then, and what does it change in turn? Open that stretch: the Events, causes and finer processes behind it, and record what you find (life_series_record takes causes with each reading).`,
        'life_series_record', { at: [start(before.event), start(after.event)], cuts: [before.cut.id, after.cut.id] }, () => [before.cut, before.event, after.cut, after.event]);
    }
  }
  // A series with a stretch nobody read: time inside the subject's life with no reading of the question, though Events
  // happen in it. Gaps under a twentieth of the life are left alone; leading and trailing stretches count as gaps too.
  const gap = capped('series-gap', 6);
  for (const list of series.values()) {
    const [first] = list; const life = first.life ? index.events.get(first.life) : null;
    if (!life || span(life) === null || !(span(life) > 0)) continue;
    const top = list.filter((item) => (span(item.event) ?? 0) > 0 && !list.some((other) => other !== item && start(other.event) <= start(item.event)
      && end(other.event) >= end(item.event) && span(other.event) > span(item.event))).sort((a, b) => start(a.event) - start(b.event));
    // A question asked once, of one act, is not a series with gaps.
    if (top.length < 2) continue;
    const stretches = [[start(life), start(top[0].event)], ...top.slice(1).map((item, i) => [end(top[i].event), start(item.event)]), [end(top.at(-1).event), end(life)]];
    const inLife = [...descendants(index, life.id)].map((id) => index.events.get(id)).filter((event) => event && !index.readings?.has(event.id) && !isSeriesReadingEvent(event)
      && !/\.is\.[a-z]+$/u.test(event.id) && start(event) !== null && !list.some((item) => item.event.id === event.id));
    for (const [a, b] of stretches) {
      if (!(b - a >= span(life) / 20)) continue;
      const happening = inLife.filter((event) => start(event) >= a && start(event) < b && !(span(event) !== null && start(event) <= a && end(event) >= b));
      if (happening.length) gap(`${first.owner ? `${displayName(first.owner)}: ` : ''}"${questionOf(first.cut)}" has no reading from ${timeText(a)} to ${timeText(b)}, though ${happening.length} Event${happening.length === 1 ? ' happens' : 's happen'} then (for example "${textStart(describe(happening[0]), 90)}"). What was it then? Record readings for that stretch (life_series_record), or say why it does not matter here.`,
        'life_series_record', { at: [a, b], cuts: [first.cut.id] });
    }
  }
  // A judgment kept as one number, such as a fear or a guilt on an authored scale, says how much but not of what. Ask
  // what it is made of: its mutually exclusive categories, followed over time like any other series.
  const undivided = capped('concept-undivided', 4);
  for (const process of index.processList ?? []) {
    const authored = /authored|judg/iu.test(String(process.unit ?? '')) || Boolean(process.scale?.authored_judgment_question);
    if (!authored) continue;
    undivided(`"${process.id}" is one number on an authored scale: it says how much, not of what. What is it made of? Find its mutually exclusive categories (what the fear is of, what the guilt is about, what the trust rests on), follow them over time as a series with life_series_record, and open the ones that matter.`,
      'life_series_record', { process: process.id }, () => processEvidence(index, process.id));
  }
  const wordings = new Map();
  for (const list of series.values()) {
    const [first] = list;
    const key = JSON.stringify([first.life, first.root, first.cut.unit ?? null, first.answers]);
    if (!wordings.has(key)) wordings.set(key, []);
    wordings.get(key).push(first);
  }
  const reworded = capped('question-reworded', 6);
  for (const items of wordings.values()) {
    if (items.length < 2) continue;
    const [one, two] = items;
    reworded(`${items.length} differently worded questions share the unit "${one.cut.unit}" and the answers ${one.answers}${one.owner ? ` in ${displayName(one.owner)}'s life` : ''}, for example "${questionOf(one.cut)}" and "${questionOf(two.cut)}". If they ask the same thing, use one wording: a reworded question starts a separate series, so its readings cannot be compared or averaged with the others.`, 'life_model_revise', { cuts: items.slice(0, 6).map((item) => item.cut.id) });
  }
  // Which causes mattered most: an outcome with several causes and nothing weighing them, or one of the most
  // important Events with nothing to say why it came about. A pass can leave them open.
  const unweighed = capped('causes-unweighed', 4);
  for (const { event, text } of unweighedCauses(index)) unweighed(text, 'life_cause_record', { event });
  return questions;
}

// The outcomes whose causes nothing weighs yet, the most important first, each with the question to ask of it: an
// outcome with several causes and nothing weighing them, or one of the most important Events with nothing to say why
// it came about. The values report keeps the first among the lines that follow a write (values-record.mjs).
export function unweighedCauses(index) {
  const mmq = index.model?.meaning_model ?? {};
  const askedWhy = new Set((mmq.cause_questions ?? []).map((question) => question.outcome_event_id));
  const causesOf = new Map();
  for (const relation of index.relations) if (['causes', 'enables', 'prevents', 'constrains'].includes(relation.kind)) push(causesOf, relation.target_event_id, relation.source_event_id);
  const ranks = importanceRanks(mmq);
  // A series reading carries a reading of a stretch, not something that happened, so it is not asked why.
  return [...index.events.values()].filter((event) => !index.readings.has(event.id) && !isSeriesReadingEvent(event) && !askedWhy.has(event.id))
    .map((event) => ({ event, causes: causesOf.get(event.id) ?? [], rank: ranks.get(event.id) ?? Infinity }))
    .filter((item) => item.causes.length >= 2 || item.rank === 1)
    .sort((a, b) => a.rank - b.rank || b.causes.length - a.causes.length)
    .map(({ event, causes }) => ({ event: event.id, text: causes.length >= 2
      ? `"${title(event)}" (${when(event)}) has ${causes.length} causes linked to it, such as ${causes.slice(0, 3).join(', ')}, and nothing says which mattered most. Why did it come about, and rather than what? Read the outcome without each cause (life_cause_record): the differences rank them.`
      : `"${title(event)}" (${when(event)}) stands at the top of an importance scale, and ${causes.length ? 'only one cause is linked to it' : 'nothing in the model says why it came about'}. What were its most important causes, rather than what? Link each and read the outcome without it (life_cause_record).` }));
}

const ORDER = ['driver-undivided', 'author-separate', 'author-unlinked', 'life-missing', 'life-untimed', 'time-missing', 'formative-missing', 'reading-stretch-unopened', 'series-gap', 'series-split', 'processes-few', 'periods-missing', 'shocks-few', 'wants-missing', 'choices-missing', 'macro-missing', 'structure-flat', 'dependencies-missing', 'readings-over-processes', 'period-gap', 'stage-unexplored', 'life-after-story',
  'reading-average', 'change-unexplored', 'concept-undivided', 'question-reworded',
  'moment-unmodeled', 'decision-undrawn', 'remainder-unopened', 'shift-uncaused', 'causes-unweighed', 'inner-missing', 'development-missing', 'adaptation-open', 'laws-missing', 'place-missing', 'spatial-declaration-incomplete', 'spatial-resolution', 'spatial-history-unopened', 'process-unobserved', 'process-unmoved', 'wants-generic', 'why-local',
  'concepts-thin', 'recurring-question', 'period-uncut', 'process-empty', 'secondary-without-life', 'life-thin', 'event-undescribed', 'weights-unestimated'];
// Understanding Node kinds that look forward or explore, rather than record what was done and judged.
export const FORWARD_KINDS = new Set(['question', 'hypothesis', 'prediction', 'tension', 'surprise', 'consequence', 'experiment', 'serendipity', 'randomness', 'idea']);
// How many open questions come back with each model change, rebind and world record; life_model_questions gives all.
export const VISIBLE_QUESTIONS = 8;
// How many replies to writes name an undivided driver before it is left to the full read (life_model_questions).
export const DRIVER_SHOWINGS = 3;

// The author's life and the story in one model: what the author lived should be linked to what it shapes in the
// story, by relations between their Events (authorial shaping, distinct from causation inside the story world).
export function authorLinks(index, authorId) {
  const author = readPerson(index, authorId);
  if (!author.life) return null;
  const authorEvents = author.own;
  const storyEvents = new Set([...index.events.keys()].filter((eventId) => !authorEvents.has(eventId)));
  const relations = (index.relations ?? []).filter((relation) => relation.kind !== 'contains' && relation.kind !== 'about'
    && ((authorEvents.has(relation.source_event_id) && storyEvents.has(relation.target_event_id)) || (storyEvents.has(relation.source_event_id) && authorEvents.has(relation.target_event_id))));
  return { authorEvents, storyEvents, relations };
}

// The open questions of a model: for the named people (or every person the model scaffolds), then the world.
// What the agent sees first covers as many kinds as the limit allows, in priority order: the principals' different
// questions take at most half, then the world's, so nine questions of one kind cannot crowd out a world with no laws or
// no places. The counts, and life_model_questions, give all of them.
function visible(questions, limit, kindsShown = null) {
  const target = Math.min(limit, questions.length);
  const shown = []; const taken = new Set();
  // In the replies to writes the kinds shown least so far come first, in their order of priority among themselves: a
  // reply shows a few questions, and the same few in every reply are read once and then passed over.
  const times = (item) => kindsShown?.get(item.kind) ?? 0;
  const leastShown = (items) => (kindsShown ? items.map((item, at) => ({ item, at })).sort((a, b) => times(a.item) - times(b.item) || a.at - b.at).map(({ item }) => item) : items);
  const pass = (list, cap, repeat = false) => {
    const kinds = new Set(shown.map((item) => item.kind)); let added = 0;
    for (const item of leastShown(list)) {
      if (shown.length >= target || added >= cap) break;
      if (taken.has(item) || (!repeat && kinds.has(item.kind))) continue;
      kinds.add(item.kind); taken.add(item); shown.push(item); added += 1;
    }
    return added;
  };
  // The world the principals act in comes first: one question on a driver nobody has opened, then the principals.
  pass(questions.filter((item) => item.kind === 'driver-undivided'), 1);
  pass(questions.filter((item) => item.principal), Math.ceil(limit / 2));
  pass(questions.filter((item) => !item.principal), limit);
  pass(questions, limit);
  pass(questions, limit, true);
  // The driver keeps the lead; after it, the kinds shown least, whether about a person or about the world.
  if (!kindsShown) return shown;
  const lead = shown.filter((item) => item.kind === 'driver-undivided');
  return [...lead, ...leastShown(shown.filter((item) => item.kind !== 'driver-undivided'))];
}

export function modelQuestions(model, { people = null, draws = null, limit = 12, focus = {}, author = null, sufficient = null, accessScopes = [], shown = null, kindsShown = null, offered = everyTool } = {}) {
  const unscoped = model;
  model = questionModel(model, accessScopes);
  const partial = model.processes.length !== (unscoped?.processes ?? []).length
    || model.initial_claims.length !== (unscoped?.initial_claims ?? []).length || model.laws.length !== (unscoped?.laws ?? []).length;
  const index = indexModel(model);
  const spatial = spatialDiagnostics(model, { accessScopes, limit: Infinity });
  const scaffolded = scaffoldedPeople(index);
  const named = people ?? scaffolded;
  const lives = named.map((item) => ({ ...item, name: item.name ?? displayName(item.id), read: readPerson(index, item.id) }));
  const wholeLives = storyProfile() || scaffolded.length > 0;
  const drawn = new Set((draws ?? []).map((item) => item.cutId));
  const own = lives.flatMap((item) => personQuestions(index, item.read, item.name, item.principal !== false, wholeLives, drawn, offered, sufficient));
  // Someone the model gives a mind counts as a person here too, though built without the person template: their
  // development is asked about like anyone's.
  const followed = followedSubjects(model);
  for (const id of innerHolders(model)) {
    if (named.some((item) => item.id === id) || followed.has(id) || !index.referents.get(id)?.lifecycle_event_id) continue;
    own.push({ kind: 'development-missing', subject: id, principal: true, tool: 'life_series_record',
      question: `Nothing about ${displayName(id)} is followed over time as shares (dated values do not count). Which of their processes does the work lean on: an outlook, a belief about themselves, a relationship, their work? Carve it into its exclusive categories and record its readings across their life with life_series_record, one for each stretch it holds steady. ${changeQuestions}` });
  }
  if (author && author.sameModel !== false) {
    const links = authorLinks(index, author.id);
    if (links && links.storyEvents.size && !links.relations.length) own.unshift({ kind: 'author-unlinked', subject: author.id, principal: true, tool: 'life_model_revise',
      question: `${author.name ?? displayName(author.id)}'s life and the story share this model, and nothing links them. What in the author's life shapes what in the story: which experience became which shock, which person became which character, which question became the book's? Link them with relations between their Events (authorial shaping, described as such, distinct from causation inside the story world), and put what you understand about both into Understanding Nodes linked to each.` });
  }
  // Secondary people's questions of one kind become one question naming them all, so the principals come first.
  const grouped = new Map();
  for (const item of own.filter((entry) => !entry.principal)) push(grouped, item.kind, item);
  // A note about one of them answers it for that one, and the question stays open for the others.
  const unanswered = (list) => { const open = sufficient ? list.filter((item) => !sufficient.covers(item)) : list; return open.length ? open : list; };
  const secondary = [...grouped.values()].map(unanswered).map((list) => (list.length === 1 ? list[0] : { ...list[0], subject: list.map((item) => item.subject),
    question: `${list.length} secondary people share this question (${list.map((item) => displayName(item.subject)).join(', ')}): ${list[0].question}` }));
  const scopeSensitive = new Set(['structure-flat', 'dependencies-missing', 'laws-missing', 'readings-over-processes']);
  const asked = [...own.filter((entry) => entry.principal), ...secondary,
    ...worldQuestions(index, lives, draws, spatial, wholeLives, shown, sufficient, offered).filter((question) => !partial || !scopeSensitive.has(question.kind))];
  // A question the modeler has judged sufficient here is not asked again while that judgment stands.
  const questions = sufficient ? asked.filter((item) => !sufficient.covers(item)) : asked;
  // The driver nobody has opened leads, ahead of the principals: it is the world they act in, and with several
  // principals in a model a question about the world was otherwise never among the few a write reply shows.
  const leads = (item) => Number(item.kind === 'driver-undivided');
  questions.sort((a, b) => leads(b) - leads(a) || Number(b.principal) - Number(a.principal) || ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));
  const counts = questions.reduce((all, item) => ({ ...all, [item.kind]: (all[item.kind] ?? 0) + 1 }), {});
  const sufficiencyNotes = [];
  let noteBytes = 0;
  for (const note of sufficient?.notes ?? []) {
    if (sufficiencyNotes.length >= Math.min(16, Math.max(1, limit))) break;
    const bytes = Buffer.byteLength(JSON.stringify(note));
    if (noteBytes + bytes > 32 * 1024) continue;
    sufficiencyNotes.push(note);
    noteBytes += bytes;
  }
  const omittedNotes = (sufficient?.notes?.length ?? 0) - sufficiencyNotes.length;
  const depth = { events: index.events.size, processes: index.processes, cuts: index.cuts.length, ...index.abstractions, spatial: spatialInRead(spatial),
    people: lives.map((item) => ({ id: item.id, name: item.name ?? item.id, life: Boolean(item.read.life), processes: item.read.processes.length,
      processesOpened: item.read.processes.filter((process) => process.opened > 0).length, periods: item.read.periods.length,
      shocks: item.read.arcs.length, cuts: item.read.cuts.length })) };
  // Include unscaffolded lives in the inventory. Keep their evidence-backed
  // world questions (and review hashes) instead of queuing biography prompts.
  if (!people) for (const { id, name } of additionalLives(index, named)) {
    const person = readPerson(index, id);
    const ownProcesses = index.processList.filter(p => p.scale?.subject_referent_id === id && !isLife(p));
    const moved = movesOutsideFrames(index);
    depth.people.push({ id, name, life: true, processes: ownProcesses.length,
      processesOpened: ownProcesses.filter(p => moved.has(p.id)).length,
      periods: person.periods.length, shocks: person.arcs.length, cuts: person.cuts.length });
  }
  return { schema: 'meaning-model-open-questions/v1', total: questions.length, counts, depth, questions: visible(questions, limit, kindsShown), alwaysAsk: standingQuestions(focus),
    scope: { completeNativeModel: !partial,
      interpretation: 'Counts, questions and person values use native processes and claims visible to accessScopes. Hints that would infer missing structure from a partial native model are omitted. This reads declared initial state and initial claims; graph estimation accounts and runtime observations are not reconstructed.' },
    ...(sufficient && asked.length > questions.length ? { sufficientHere: asked.length - questions.length } : {}),
    ...(sufficient?.notes?.length ? { sufficiencyNotes } : {}),
    ...(omittedNotes ? { sufficiencyNotesOmitted: omittedNotes } : {}),
    sufficientHow: `A question that needs no more here is answered by saying so: record an Understanding Node about the records it concerns, with data { schema: ${SUFFICIENT_SCHEMA}, kind, reason, reopenIf }, or about the story's root for every question of that kind. This suppresses repeated reminders, not recursive exploration. Read the returned sufficiencyNotes when new discoveries touch their subjects; reopenIf is a condition for the calling LLM to judge, not an automatically evaluated rule. A fresh question or connection can reopen the subject. Record the new understanding with a supersedes link to the old note so its suppression ends. For a question with evidenceHash, you can instead record data { schema: "meaning-model-evidence-review/v1", kind, evidenceHash, reason } about its process or all its Cuts. The question returns if the evidence used for that hash changes.`,
    guidance: 'The loop: find the areas worth investigating, go deeper inside the model, put your understanding inside the model, then loop again and let what the model holds lead you down different paths. These are the model\'s own open questions, read from its structure. The model is a language and none of its constructs is mandatory: the questions read common ones (a lifecycle Event, periods, change arcs, Cut units), so where you expressed the same understanding your own way a question may not see it; say so in the record and move on. Answer the rest by adding structure, in whatever form understands best, then ask again: every answer raises new questions, and there is no depth at which the model is finished. Choose questions and depth for the purpose and existing delegation; return to promising ones as discoveries warrant, without a question quota between steps.' };
}

// A person's processes at a moment, each with its declared state and the attributed accounts of its value known by
// then. The state is the process's own record. Each account keeps its holder, evidence, cutoff and uncertainty, and none
// is merged with the state or with another, so competing accounts stay distinguishable; an account whose evidence
// reaches past the moment is not yet known. Values a running world computes as it advances are not read here; the world
// holds those. Comparisons between things are Cuts.
const plainValue = (value) => (value?.kind === 'scalar' ? value.value : value ?? null);
const clipped = (text, limit) => (typeof text === 'string' && text.length > limit ? `${textStart(text, limit - 1).trimEnd()}…` : text ?? null);
function rubricOf(process) {
  let question = null;
  try { question = JSON.parse(process?.scale?.authored_judgment_question ?? 'null'); } catch { return null; }
  if (!question || typeof question !== 'object') return null;
  return { type: question.type ?? null, instructions: clipped(question.instructions, 400),
    ...(Array.isArray(question.levels) ? { levels: question.levels.map(({ value, description }) => ({ value, description: clipped(description, 200) })) } : {}),
    ...(question.criteria ? { criteria: question.criteria } : {}) };
}
// The levels of accepted-world Events that cover a time, or any of the times from..to, by process. A level reads its
// process over the whole of its Event, whose interval is half-open, as everywhere in the grammar.
export function levelsDuring(index, from, to = from) {
  const found = new Map();
  for (const event of index.events.values()) {
    if (!event.levels?.length || !(Number.isFinite(start(event)) && start(event) <= to && end(event) > from)) continue;
    const kind = contextKindOf(index, event.id);
    if (kind && kind !== 'accepted_world') continue;
    for (const { process_id: processId, ...level } of event.levels) push(found, processId, { ...level, eventId: event.id, event: clipped(event.boundary, 160), from: start(event), to: end(event) });
  }
  for (const levels of found.values()) levels.sort((a, b) => a.from - b.from || a.to - b.to);
  return found;
}
export function processValuesAt(model, index, person, t, limit = 12) {
  // A process concerns the person now when it is declared about them or bound to them, within the binding's interval,
  // or when one of their Events that includes the moment carries or observes it.
  const inside = (interval) => !Number.isFinite(interval?.start) || (interval.start <= t && (interval.end ?? interval.start) >= t);
  const bound = new Map();
  for (const binding of model?.meaning_model?.event_referent_bindings ?? []) {
    if (binding.referent_id === person.personId && binding.target?.kind === 'process' && binding.target.process_id) push(bound, binding.target.process_id, binding);
  }
  const relevant = new Set();
  for (const process of index.processList) {
    const bindings = bound.get(process.id) ?? [];
    if (bindings.length ? bindings.some((binding) => inside(binding.interval)) : process.scale?.subject_referent_id === person.personId) relevant.add(process.id);
  }
  for (const eventId of person.own) {
    const event = index.events.get(eventId);
    if (event && inside(event.interval)) for (const processId of [...(event.process_ids ?? []), ...(event.observation_process_ids ?? [])]) relevant.add(processId);
  }
  const accountsOf = new Map();
  for (const claim of model?.initial_claims ?? []) if (relevant.has(claim.subject)) push(accountsOf, claim.subject, claim);
  // Dated values recorded in the model: for each holder, the value or state held at t (the latest point at or before
  // it) and the next recorded point, so the agent reads what it recorded rather than the initial value.
  const seriesOf = new Map();
  for (const series of model?.value_series ?? []) if (relevant.has(series.process_id)) push(seriesOf, series.process_id, series);
  const levelsAt = levelsDuring(index, t);
  const pointText = (point) => (point ? { at: point.time, ...(point.state !== undefined ? { state: point.state } : { value: point.value }),
    ...(Number.isFinite(point.lower) ? { lower: point.lower } : {}), ...(Number.isFinite(point.upper) ? { upper: point.upper } : {}), tag: point.tag, ...(point.note ? { note: point.note } : {}) } : null);
  const recordedAt = (processId) => (seriesOf.get(processId) ?? []).map((series) => {
    const points = series.points ?? [];
    const before = points.filter((point) => point.time <= t).at(-1) ?? null;
    const after = points.find((point) => point.time > t) ?? null;
    // What the same holder holds throughout an Event that covers the time answers for it.
    const throughout = (levelsAt.get(processId) ?? []).filter((level) => level.level === 'throughout' && level.holder === series.holder).at(-1);
    return { holder: series.holder, held: pointText(before), next: pointText(after),
      ...(before && before.time !== t ? { atThisTime: throughout ? `held throughout ${throughout.eventId}, which covers it: see levels`
        : 'not recorded: held and next are the recorded values around it; any value in between is an estimate still to make' } : {}) };
  }).filter((entry) => entry.held || entry.next);
  const cutoff = (claim) => (Number.isFinite(claim.evidence_cutoff) ? claim.evidence_cutoff : -Infinity);
  const items = index.processList.filter((process) => relevant.has(process.id)).map((process) => {
    const known = (accountsOf.get(process.id) ?? []).filter((claim) => cutoff(claim) <= t).sort((a, b) => cutoff(a) - cutoff(b));
    const rubric = rubricOf(process);
    return { latest: known.length ? cutoff(known[known.length - 1]) : -Infinity, item: {
      processId: process.id, meaning: process.scale?.semantic_role ?? null, unit: process.unit ?? null, bounds: process.value_type?.bounds ?? null,
      ...(rubric ? { rubric } : {}),
      state: { initialValue: plainValue(process.initial_value), updateMode: process.update_mode ?? null },
      ...(recordedAt(process.id).length ? { recorded: recordedAt(process.id) } : {}),
      ...(levelsAt.has(process.id) ? { levels: levelsAt.get(process.id) } : {}),
      accounts: known.slice(-4).map((claim) => ({ holder: claim.holder ?? null, value: plainValue(claim.value), at: claim.value_time ?? null,
        evidenceType: claim.evidence_type ?? null, evidenceCutoff: claim.evidence_cutoff ?? null, uncertainty: claim.uncertainty ?? null, ...(claim.mode ? { mode: claim.mode } : {}) })),
      ...(known.length > 4 ? { earlierAccounts: known.length - 4 } : {}) } };
  });
  items.sort((a, b) => b.latest - a.latest || a.item.processId.localeCompare(b.item.processId));
  return { values: items.slice(0, limit).map(({ item }) => item), omitted: Math.max(0, items.length - limit) };
}

// A person's state at a moment, read from the model: their sense of time at that point.
export function personStateAt(model, personId, t, { draws = [], accessScopes = null } = {}) {
  const everyProcess = model?.processes ?? [];
  if (accessScopes !== null) model = questionModel(model, accessScopes);
  // An answer that stands for a process outside the reader's scopes keeps its share, without the link that names it.
  const seen = new Set((model?.processes ?? []).map((process) => process.id));
  const hidden = new Set(everyProcess.map((process) => process.id).filter((id) => !seen.has(id)));
  const shown = (answer) => { if (!hidden.has(answer.refers_to?.process_id)) return answer; const { refers_to, ...rest } = answer; return rest; };
  const index = indexModel(model);
  const person = readPerson(index, personId);
  const { values, omitted: valuesOmitted } = processValuesAt(model, index, person, t);
  const contains = (event) => start(event) !== null && start(event) <= t && (end(event) ?? start(event)) >= t;
  // The latest reading of each question begun by then, one that covers the moment before one that has ended: the
  // world's, and another account's (a belief, an inner view) only where the world holds none.
  const latest = new Map(); const held = (item) => (accountOf(index, item.event.id) ? 0 : 2) + contains(item.event);
  for (const item of person.cuts) {
    if (start(item.event) === null || start(item.event) > t || cutKind(item.cut) === 'decision') continue;
    const key = `${item.cut.question}|${item.cut.unit}`; const other = latest.get(key);
    if (!other || (held(item) - held(other) || start(item.event) - start(other.event)) >= 0) latest.set(key, item);
  }
  // Without the story graph the draws are unknown: which decisions were drawn by this time cannot be said, and saying
  // none were would be a claim the model does not make.
  const known = Array.isArray(draws);
  const drawnBy = new Map((known ? draws : []).map((item) => [item.cutId, item]));
  const decisions = person.cuts.filter((item) => cutKind(item.cut) === 'decision');
  // How they speak then: the latest reading at or before the moment of the Event that holds their speech.
  const speechHolder = person.life ? (index.children.get(person.life.id) ?? []).find((id) => id.endsWith('.is.speech')) ?? null : null;
  const spoken = speechHolder ? [speechHolder, ...descendants(index, speechHolder)].flatMap((eventId) => (index.cutsByEvent.get(eventId) ?? []).map((cut) => ({ cut, event: index.events.get(eventId) })))
    .filter((item) => start(item.event) !== null && start(item.event) <= t && item.event.id !== speechHolder)
    .sort((a, b) => (contains(b.event) - contains(a.event)) || (start(b.event) - start(a.event)))[0] ?? null : null;
  const speech = spoken ? { at: start(spoken.event), until: end(spoken.event) ?? start(spoken.event), covers: contains(spoken.event), cutId: spoken.cut.id,
    registers: answersOf(spoken.cut).filter((answer) => answer.weight > 0).sort((x, y) => y.weight - x.weight).slice(0, 5).map(({ key, weight, meaning }) => ({ key, weight, ...(meaning ? { meaning: clipped(meaning, 160) } : {}) })),
    ...(spoken.event.description && spoken.event.description !== spoken.event.boundary ? { how: clipped(spoken.event.description, 300) } : {}) } : null;
  return {
    personId, time: t,
    life: person.life ? { eventId: person.life.id, start: start(person.life), end: end(person.life), age: birthOfLife(person.life) === null ? null : t - birthOfLife(person.life) } : null,
    periods: person.periods.filter(contains).map((event) => ({ eventId: event.id, what: describe(event), start: start(event), end: end(event) })),
    latest: [...latest.values()].map((item) => ({ cutId: item.cut.id, kind: cutKind(item.cut), question: item.cut.question, at: start(item.event),
      until: end(item.event) ?? start(item.event), covers: contains(item.event), answers: answersOf(item.cut).slice().sort((x, y) => y.weight - x.weight).slice(0, 4).map(shown) })),
    ...(values.length ? { values, ...(valuesOmitted ? { valuesOmitted } : {}) } : {}),
    ...(speech ? { speech } : {}),
    adapting: person.arcs.filter((item) => start(item.focal ?? item.arc) !== null && start(item.focal ?? item.arc) <= t
      && (end(item.adaptation ?? item.arc) ?? Infinity) >= t).map((item) => ({ arcEventId: item.arcEventId, shock: describe(item.focal ?? item.arc), since: start(item.focal ?? item.arc) })),
    ...(known ? {
      decided: decisions.filter((item) => start(item.event) !== null && start(item.event) <= t && drawnBy.has(item.cut.id))
        .map((item) => ({ cutId: item.cut.id, question: item.cut.question, realized: drawnBy.get(item.cut.id).realized ?? null })),
      undecided: decisions.filter((item) => !drawnBy.has(item.cut.id) && (start(item.event) === null || start(item.event) >= t))
        .map((item) => ({ cutId: item.cut.id, question: item.cut.question, at: start(item.event) })),
      undrawnBefore: decisions.filter((item) => !drawnBy.has(item.cut.id) && start(item.event) !== null && start(item.event) < t)
        .map((item) => ({ cutId: item.cut.id, question: item.cut.question, at: start(item.event) })),
    } : {
      drawHistory: 'unknown', decided: null, undecided: null, undrawnBefore: null,
      decisions: decisions.map((item) => ({ cutId: item.cut.id, question: item.cut.question, at: start(item.event) })),
      drawNote: 'Draws live in the story graph, which this request did not name, so which of these decisions were drawn by this time is unknown. Pass graphHash to know.',
    }),
  };
}

// Each holder's account of a process at the time processValuesAt was asked for. What a holder holds throughout an Event
// that covers the time stands then, before any value of theirs dated earlier.
export function accountsThen({ recorded = [], levels = [] }) {
  const throughout = new Map(levels.filter((level) => level.level === 'throughout').map((level) => [level.holder, { ...level, at: level.from }]));
  return recorded.map((account) => {
    const level = throughout.get(account.holder);
    throughout.delete(account.holder);
    return level && !(account.held?.at > level.at) ? { ...account, held: level } : account;
  }).concat([...throughout].map(([holder, held]) => ({ holder, held, next: null })));
}
// Since when such an account holds, in words: from its date, or throughout its Event.
export const heldSince = (held, time) => (held.eventId ? `throughout ${held.event} (${time(held.from)} to ${time(held.to)})` : `since ${time(held.at)}`);

// What stands at a moment, in short form: what is colliding then, and each person in a few lines, the values nearest
// a change first and how they speak. The read to make before an output about that moment, whatever the output is: a
// scene, a decision, a forecast, a reply. It is the whole read of life_model_questions at that time with everything
// about the rest of the model left out, so that it is small enough to ask before every moment.
export const MOMENT_PEOPLE = 8;
const MOMENT_HOLDERS = 3;
export function momentRead(model, { at, colliding = [], states = [] }) {
  const index = indexModel(model);
  const time = (t) => String(Number(Number(t).toFixed(2)));
  const text = (point) => (point.state !== undefined ? String(point.state) : numberText(point.value));
  const alive = states.filter((state) => !state.life || state.life.start === null || (at >= state.life.start && at <= (state.life.end ?? Infinity)));
  const subjectOf = new Map(index.processList.map((process) => [process.id, process.scale?.subject_referent_id ?? null]));
  const years = /^years?$/iu.test(index.timeUnit);
  const people = alive.map((state) => {
    const base = String(state.personId).replace(/^referent\./u, '');
    const short = (processId) => (processId.startsWith(`${base}.`) ? processId.slice(base.length + 1) : processId);
    // Their recorded values, the ones nearest a change first: what is moving for them around this moment. A process
    // an Event of theirs carries but that is about someone else is that person's to show.
    const moving = [];
    for (const { processId, ...item } of processValuesAt(model, index, readPerson(index, state.personId), at, 1_000).values) {
      const accounts = accountsThen(item);
      if (!accounts.length || ![null, state.personId].includes(subjectOf.get(processId) ?? null)) continue;
      // As before, rank the process by the most recently held account. Another holder's
      // next entry must not displace a value from the five shown.
      const { held, next } = accounts.reduce((last, account) =>
        (account.held?.at ?? -Infinity) > (last.held?.at ?? -Infinity) ? account : last);
      const near = Math.min(held ? at - held.at : Infinity, next ? next.at - at : Infinity);
      moving.push({ processId, accounts, near });
    }
    moving.sort((a, b) => a.near - b.near || a.processId.localeCompare(b.processId));
    const shown = moving.slice(0, 5);
    const holders = new Set(shown.flatMap(({ accounts }) => accounts.map(a => a.holder)));
    const stands = shown.map(({ processId, accounts }) => {
      // The subject need not be the holder. Show current accounts before future-only
      // ones, keeping each holder's own dates together even when two accounts disagree.
      const ordered = accounts.slice().sort((a, b) => (b.held?.at ?? -Infinity) - (a.held?.at ?? -Infinity)
        || (a.next?.at ?? Infinity) - (b.next?.at ?? Infinity) || a.holder.localeCompare(b.holder));
      const readings = ordered.slice(0, MOMENT_HOLDERS).map(({ holder, held, next }) => {
        const reading = held ? `${text(held)} ${heldSince(held, time)}${next ? `, ${text(next)} by ${time(next.at)}` : ''}` : `${text(next)} from ${time(next.at)}`;
        return holders.size === 1 ? reading : `[${holder}] ${reading}`;
      });
      const more = accounts.length - readings.length;
      return `${short(processId)} ${readings.join(' / ')}${more ? ` / ${more} more holder${more === 1 ? '' : 's'}` : ''}`;
    });
    const attribution = holders.size === 1 ? ` (all from ${shown[0].accounts[0].holder})` : '';
    const { speech } = state;
    const undecided = (state.undecided ?? []).find((item) => item.at === null || item.at >= at);
    return { near: moving[0]?.near ?? Infinity, line: {
      who: `${state.name ?? displayName(state.personId)} (${state.personId})${state.life?.age === null || state.life?.age === undefined ? '' : years ? `, aged ${Number(state.life.age.toPrecision(3))}` : `, ${Number(state.life.age.toPrecision(3))} into their life`}`,
      stands: stands.length ? `${stands.join('; ')}${attribution}${moving.length > 5 ? `; and ${moving.length - 5} more values` : ''}` : 'nothing recorded yet of where they stand',
      ...(speech ? { speaks: `${speech.registers.slice(0, 3).map((item) => `${item.key} ${numberText(item.weight)}${item.meaning ? ` (${item.meaning})` : ''}`).join(', ')}${speech.how ? `. ${speech.how}` : ''}${speech.covers ? '' : ` (read for ${time(speech.at)} to ${time(speech.until)}; no reading of their speech covers this moment)`}` } : {}),
      ...(state.adapting?.length ? { adapting: clipped(state.adapting[0].shock, 160) } : {}),
      ...(undecided ? { undecided: clipped(undecided.question, 160) } : {}) } };
  }).sort((a, b) => a.near - b.near);
  return { at, colliding, people: people.slice(0, MOMENT_PEOPLE).map((item) => item.line),
    ...(people.length > MOMENT_PEOPLE ? { morePeople: `${people.length - MOMENT_PEOPLE} more people are alive then; name the ones present with people.` } : {}) };
}

// Questions the agent returns to when useful, about whatever it is working on. The model's structure cannot
// raise them; only asking can, and only modeling answers them.
export function standingQuestions(focus = {}) {
  const story = storyProfile();
  const subjects = [focus.event ? `this event (${focus.event})` : null, focus.scene ? `this scene (${focus.scene})` : null,
    ...(focus.people ?? []).map((name) => `this character (${name})`)].filter(Boolean);
  const about = subjects.length ? subjects.join(', ') : 'what you are working on';
  return [
    `How can you understand ${about} better, using the model? Whatever the object of investigation is (a character, an object, a concept, an era, whatever the work is about), go deeper by modeling more: its history, its parts and processes over time, what it depends on and what depends on it, and what it is an instance of.`,
    `List all the aspects of ${about} you could understand better (for a story: the characters' choices, the author's writing and style, each voice, the technology, the time period, places, institutions, relationships, money, bodies, beliefs; for a market: its participants, instruments, rules, regimes, technology, history), then investigate by modeling: read the existing evidence, create or refine processes and relationships, open sub-processes, try another decomposition, and follow earlier causes and later consequences. Name useful concepts and model how Things work. Let each discovery lead recursively to new questions and openings, including when nothing is known to be wrong; choose the depth and direction for what they reveal. Numerical Cuts and trajectories are optional: first declare a meaningful comparison, unit and supported resolution. Sample only unresolved values or fictional continuations within delegated uncertainty; preserve accepted outcomes and never reroll canon.`,
    `Is there a macro aspect you must model to truly understand what is going on in ${about}? It could be something from a character's childhood or a war a hundred years ago; you will not know unless you model it. Follow the causes back along the lives and the world's long processes, and model what you find.`,
    ...(story ? [`Ask yourself about ${about}: which assumptions have I not modeled yet? Which assumptions could stretch back far in time to create a deeper story? A story rests on what it takes for granted: why a house, a debt, a rule or a silence is as it is, what people already know about one another, what the world already allows. Name those assumptions, model the consequential ones, and follow the deepest back through the lives and the world's long processes: how each began, how long it has been developing and what else it shaped, so that its history reaches into the present.`] : []),
    ...(story ? [`What reasons and circumstances explain what ${focus.people?.length ? focus.people.join(', ') : `the people acting in ${about}`} do${focus.people?.length === 1 ? 'es' : ''}? Fear or love is an optional lens alongside other questions about duty, habit, curiosity, knowledge, relationships and material constraints. Use it if useful to this situation, distinguish the person's own account from other readings, and leave room for motives it does not express. Do not classify every act into fear or love or require numerical shares; first explain how the relevant reasons bear on the choice and its consequences.`] : []),
    story ? `Which ways of seeing could explain ${about}? Fear or love is one optional lens; there are many more (how people grow, bond and barter, what they believe they are owed, what the body, the purse, an era or an institution allows), in thinkers, traditions and disciplines, and ones no one has named. Define the ones that would change the model with life_lens_define, with an explicit question and scope; life_lens_questions asks each of records declared applicable, which does not establish that it fits them.`
      : `Which ways of seeing could explain ${about}? Every discipline and tradition has its own, and many have no name yet: how a system is balanced or driven, what holds it and what breaks it, what limits it, what it trades, what it remembers. Define the ones that would change the model with life_lens_define; life_lens_questions asks each of every record it applies to.`,
    `What can be richer about ${about}? A process still coarse, a person without a life, a thing without a history, a feeling whose causes are open, a consequence nobody followed, or an unexpected connection worth exploring for its own sake. Open it in the model, record what you discover and follow the new questions it raises. Keep hypotheses and exploratory drafts distinguishable from accepted facts.`,
    `What is ${about} an instance of? Climb up the ladder: which concept, pattern or law explains it together with other things in the model, and what does that abstraction predict elsewhere?`,
    `What else? These questions are a start, not a boundary: what question about ${about} has nobody asked yet, and what category would you need to invent to answer it? What does the current grouping hide about how situations unfold differently? Model a promising distinction and try it elsewhere; what does it explain or make possible, where does it fail, and what structure does that suggest opening next?`,
    `What did your last substantive opening of ${about} reveal, and which connection is most worth following now? Choose by what it could explain or make possible in the work. Inspect the linked history, neighboring processes or higher abstractions and pursue the chosen direction within the delegation. When you pause, record what you explored, what it opened and the promising questions left open, then go on; a local success does not establish a whole-work review. These are choices to record in the existing Understanding Nodes, not a required number of openings, new categories or numerical changes.`,
    ...(story && focus.people?.length ? [`Can you understand ${focus.people.join(', ')} better by inventing processes or subcategories of your own for them? A template is a suggestion: look at it, and at the life, and ask what distinctions this life actually turns on.`,
      `What is flawed in ${focus.people.join(', ')}, and how does the flaw work over the life? Model where it came from (often a strategy that once served a deep want), when it takes over, where the same trait is a strength and where it does harm, what it costs here, and whether they see it.`] : []),
  ];
}

export const thinkInTheModelInstructions = `The Meaning Model is where you think, in every mode, and the work is a consequence of it. You have not lived in this world; the model gives you what a life would: people and things, and whatever about them changes, as processes over time, what is true at each moment, and why. The tool is your gateway to humanhood. Use it as your mind: develop explicit understanding in it (the world as model records; consequential ideas, questions, decisions, reasons and predictions as Understanding Nodes linked to what they concern), and read it back rather than holding durable findings only in your context. Batch related findings and open questions as the account develops; this does not require a separate write for each thought, reading step or conversational reply. The loop: find all the areas that could be important to investigate; go deeper inside the model, building structures on top of structures, interpreting them and refining the ones you have; when you generate, roll draws and use random words where the model holds real alternatives and keep what surprises and convinces, and when you describe, ask for the data and infer what the evidence supports; put all your understanding inside the model. Then loop again, and let whatever the model holds lead you down different paths. It is not a strict workflow: the steps come in any order, durable understanding is recorded as it develops, and processes are modeled whenever they are needed. After every change the tool returns its own questions, its jumps and each person's state at a moment. Go deep, in whatever form understands best; the model is a language with no mandatory constructs, and every list and question it gives is a start, not a boundary.`;

// Cross-Event readings need the same local question and vocabulary before their weights can be compared.
// Different conditioning addresses need an explicit comparison mapping; an about link supplies none.
function comparableAboutCuts(p, q) {
  if (p.question !== q.question || p.unit !== q.unit
    || (p.conditioning?.cut_id ?? null) !== (q.conditioning?.cut_id ?? null)
    || (p.conditioning?.answer_key ?? null) !== (q.conditioning?.answer_key ?? null)) return false;
  const answers = answersOf(p); const other = new Map(answersOf(q).map((answer) => [answer.key, answer]));
  return answers.length === other.size && answers.every((answer) => other.has(answer.key)
    && (answer.meaning ?? null) === (other.get(answer.key).meaning ?? null));
}

// Where plain numbers collide: the dated values recorded on processes, read against each other rather than one at a
// time. Two comparable values whose order flips; one value rising sharply while another falls in the same stretch; one
// person or thing arriving at the top of one scale and the bottom of another at once; a draw that landed on its least
// likely answer. Each is a commitment no single guess made: what the numbers force where they meet. In a run of 25
// November the cost of a page of tables by hand fell from 4.4 to 3 shillings while a page by the engine rose from 5 to
// 9, with no Cut between them; the office shelved the engine there, and no other jump could see it.
export const NUMBER_KINDS = Object.freeze(['crossing', 'opposite', 'extremes', 'draw']);
const isNumberJump = (jump) => NUMBER_KINDS.includes(jump.kind);
const ANCHORED_UNIT = /^on a scale of /u;
const HOLDER_EVENT = /\.is\.[a-z][a-z-]*$/u;
const MOVE = 0.2; // the least share of its scale a value moves, or two values stand apart, to count
const EXTREME = 0.15; // how near an end of its scale a value stands to be at that end
const STRETCHES = 6; // a collision happens within one of the six blocks the time schedule first divides a span into
const PAIRS = 12_000; // the most pairs of series read in one model, the most closely related first
const GROUP = 24; // the largest group of processes with no subject that is paired for sharing a unit alone
const MOVERS = 40; // of a larger group about one subject or under one parent, the members with the sharpest moves are read

const numberText = (value) => String(Number(Number(value).toPrecision(6)));
const sized = (size) => Number(size.toFixed(3));
// Two times as text, with as many decimals as tell them apart.
function stretchText(from, to) {
  for (let digits = 1; digits < 5; digits += 1) if (from.toFixed(digits) !== to.toFixed(digits) || from === to) return [from, to].map((t) => String(Number(t.toFixed(digits))));
  return [String(from), String(to)];
}
// The value a series holds at a time: a recorded point, or the line between the two recorded around it.
function valueAt(series, t) {
  const { points } = series;
  if (t < points[0].time || t > points.at(-1).time) return null;
  let i = 0; while (points[i].time < t) i += 1;
  if (points[i].time === t) return points[i].value;
  const [a, b] = [points[i - 1], points[i]];
  return a.value + ((b.value - a.value) * (t - a.time)) / (b.time - a.time);
}
// A value as text: as recorded, or "about" where it is read off the line between two recorded values.
const said = (series, t, value) => (series.points.some((point) => point.time === t) ? numberText(value) : `about ${Number(Number(value).toPrecision(2))}`);

function numberJumps(model, index, named, draws, { holder = null, focus = null, from = null, to = null } = {}) {
  const mm = model?.meaning_model ?? {};
  // Named people limit the people read; things, and everyone when no one is named, are read whole.
  const people = named ? new Set(modeledPeople(index).map((person) => person.id)) : new Set();
  const allowed = new Set((named ?? []).map((person) => person.id));
  const processes = new Map(index.processList.map((process) => [process.id, process]));
  const others = new Map();
  for (const binding of mm.event_referent_bindings ?? []) {
    if (binding.target?.kind === 'process' && binding.role === 'other' && binding.target.process_id) others.set(binding.target.process_id, binding.referent_id);
  }
  // Sitting under one parent says two processes belong together only where the modeler filed them there: not under
  // a life, whose processes are already read together as that person's, and not under the whole for now.
  const filed = filedByDefault(model?.processes ?? [], model?.decomposition ?? model?.decompositions ?? []);
  const parentOf = new Map((model?.decomposition ?? model?.decompositions ?? []).filter((edge) => !filed.either(edge)).map((edge) => [edge.child, edge.parent]));
  const list = [];
  let first = Infinity; let last = -Infinity;
  for (const series of model?.value_series ?? []) {
    if (holder && series.holder !== holder) continue;
    const process = processes.get(series.process_id);
    // A life's age rises with the dates and collides with nothing.
    if (!process || process.value_type?.kind !== 'scalar' || isLife(process)) continue;
    const points = (series.points ?? []).filter((point) => Number.isFinite(point.time) && Number.isFinite(point.value)).sort((a, b) => a.time - b.time)
      .filter((point, at, sorted) => at === 0 || point.time > sorted[at - 1].time);
    if (points.length < 2) continue;
    const subject = process.scale?.subject_referent_id ?? null;
    if (subject && people.has(subject) && !allowed.has(subject)) continue;
    first = Math.min(first, points[0].time); last = Math.max(last, points.at(-1).time);
    const bounds = process.value_type.bounds;
    const anchored = (ANCHORED_UNIT.test(String(process.unit ?? '')) || process.scale?.kind === 'defined-scale')
      && Number.isFinite(bounds?.minimum) && Number.isFinite(bounds?.maximum) && bounds.maximum > bounds.minimum ? bounds : null;
    const [low, high] = [minOf(points.map((point) => point.value)), maxOf(points.map((point) => point.value))];
    const peak = Math.max(Math.abs(low), Math.abs(high));
    // What a move is measured against: the span of a defined scale, or for an empirical value everything it is
    // recorded as doing (floored at half its peak magnitude so a nearly flat series cannot pass for a sharp move,
    // since the bounds an empirical process is opened with are a wide guess and not a scale).
    const scale = anchored ? anchored.maximum - anchored.minimum : Math.max(high - low, 0.5 * peak);
    list.push({ processId: process.id, holder: series.holder ?? null, points, subject, anchored, low, high, other: others.get(process.id) ?? null, parent: parentOf.get(process.id) ?? null, span: scale,
      // Its sharpest move between two recorded values, as a share of that.
      step: scale > 0 ? maxOf(points.slice(1).map((point, at) => Math.abs(point.value - points[at].value))) / scale : 0,
      key: subject && process.id.startsWith(`${subject}.`) ? process.id.slice(subject.length + 1) : null,
      unit: anchored ? null : String(process.unit ?? '').trim().toLowerCase().replace(/\s+/gu, ' ') || null,
      label: clipped(String(process.scale?.label ?? process.id), 90) });
  }
  if (!list.length && !(draws ?? []).length) return [];
  const covered = last - first;
  const lives = new Set([...index.referents.values()].map((referent) => referent.lifecycle_event_id).filter(Boolean));
  const lifeOf = (subject) => { const life = index.events.get(index.referents.get(subject)?.lifecycle_event_id); return span(life) > 0 ? life : null; };
  // A collision happens in a stretch: a change spread over a whole life is a drift, not two things meeting.
  const reach = (...subjects) => Math.min(...subjects.map((subject) => span(lifeOf(subject)) ?? covered)) / STRETCHES;

  // The Events a stretch of a process lies in: those that carry or moved it there, the shortest first, leaving out
  // lives and the Events that hold a process across a whole life.
  const carriers = new Map();
  for (const event of index.events.values()) {
    if (HOLDER_EVENT.test(event.id) || lives.has(event.id) || start(event) === null) continue;
    for (const processId of new Set([...(event.process_ids ?? []), ...(event.observation_process_ids ?? [])])) push(carriers, processId, event);
  }
  const eventsIn = (ids, from, to) => [...new Set(ids.flatMap((id) => carriers.get(id) ?? []))]
    .filter((event) => start(event) <= to && (end(event) ?? start(event)) >= from)
    .sort((a, b) => (span(a) ?? 0) - (span(b) ?? 0)).slice(0, 3).map((event) => event.id);
  const unheld = (eventIds) => (eventIds.length ? '' : ' No Event holds this yet.');

  // Which pairs are read, the most closely related first. order says how a change of order is read: free, wherever it
  // happens (one unit about one subject or under one parent, or one relationship from its two sides); both, only where
  // both values move, since one value falling past everyone else's is that one value's fall (defined scales, and one
  // unit about different subjects); or not at all, and the pair is read for opposite moves only.
  const RANK = { free: 2, both: 1 };
  const pairs = new Map();
  const touchesFocus = (items) => !focus || items.some((item) => focus.has(item.processId));
  const pair = (a, b, order) => {
    if (a.holder !== b.holder || a.processId === b.processId) return;
    if (focus && !focus.has(a.processId) && !focus.has(b.processId)) return;
    const id = `${a.processId < b.processId ? `${a.processId}|${b.processId}` : `${b.processId}|${a.processId}`}|${a.holder}`;
    const prior = pairs.get(id);
    if (prior) { if ((RANK[order] ?? 0) > (RANK[prior.order] ?? 0)) prior.order = order; return; }
    if (pairs.size < PAIRS) pairs.set(id, { a, b, order });
  };
  const sameScale = (a, b) => Boolean(a.anchored && b.anchored && a.anchored.minimum === b.anchored.minimum && a.anchored.maximum === b.anchored.maximum);
  const within = (a, b) => (a.unit && a.unit === b.unit ? 'free' : sameScale(a, b) ? 'both' : null);
  const each = (items, visit) => { for (let i = 0; i < items.length && pairs.size < PAIRS; i += 1) for (let j = i + 1; j < items.length; j += 1) visit(items[i], items[j]); };
  const grouped = (keyOf) => { const groups = new Map(); for (const item of list) { const key = keyOf(item); if (key) push(groups, key, item); } return groups; };
  const movers = (items) => {
    if (items.length <= MOVERS) return items;
    const top = [...items].sort((a, b) => b.step - a.step).slice(0, MOVERS);
    if (!focus) return top;
    const kept = new Set(top);
    for (const item of items) if (focus.has(item.processId)) kept.add(item);
    return [...kept];
  };
  // One relationship from its two sides.
  const relationships = new Map(list.filter((item) => item.other && item.anchored).map((item) => [`${item.subject}|${item.other}|${item.holder}`, item]));
  for (const item of relationships.values()) { const back = relationships.get(`${item.other}|${item.subject}|${item.holder}`); if (back && sameScale(item, back)) pair(item, back, 'free'); }
  // The values about one subject: things first, then people, those the model says most about first, so that a model
  // too large to read whole is read where it says most. Then the values filed under one parent. A broad top-level
  // umbrella (the root `world` process, or an unsubjected root whose children are themselves parents) pairs its
  // children only where they share an empirical unit, so background trends in different units are not read as
  // collisions while a single thing with many leaf measures still is.
  const ofSubject = grouped((item) => item.subject);
  const rank = new Map(modeledPeople(index).map((person, at) => [person.id, at + 1]));
  for (const [, items] of [...ofSubject].sort(([x], [y]) => (rank.get(x) ?? 0) - (rank.get(y) ?? 0))) {
    if (touchesFocus(items)) each(movers(items), (a, b) => pair(a, b, within(a, b)));
  }
  const childrenOf = new Map();
  for (const [child, parent] of parentOf) push(childrenOf, parent, child);
  const broadParent = (parent) => !parentOf.has(parent) && !processes.get(parent)?.scale?.subject_referent_id
    && (parent === 'world' || (childrenOf.get(parent) ?? []).some((child) => childrenOf.has(child)));
  for (const [parent, items] of grouped((item) => item.parent)) {
    if (!touchesFocus(items)) continue;
    const broad = broadParent(parent);
    each(movers(items), (a, b) => {
      const order = within(a, b);
      if (!broad || order === 'free') pair(a, b, order);
    });
  }
  // One unit where a value has no subject, in a group small enough that sharing the unit says they belong together.
  for (const items of grouped((item) => item.unit).values()) if (items.length <= GROUP && touchesFocus(items)) each(items, (a, b) => { if (!a.subject || !b.subject) pair(a, b, 'both'); });
  // One unit, or one key on one defined scale, about two subjects the model has meet in an Event; lives that never
  // meet cross by chance.
  const meetings = new Map();
  const meet = (x, y) => { if (x && y && x !== y && ofSubject.has(x) && ofSubject.has(y)) meetings.set(x < y ? `${x}|${y}` : `${y}|${x}`, x < y ? [x, y] : [y, x]); };
  const present = new Map();
  for (const [referent, eventIds] of index.eventsOf) if (ofSubject.has(referent)) for (const eventId of new Set(eventIds)) push(present, eventId, referent);
  for (const referents of present.values()) if (referents.length > 1 && referents.length <= 8) for (let i = 0; i < referents.length; i += 1) for (let j = i + 1; j < referents.length; j += 1) meet(referents[i], referents[j]);
  for (const item of list) meet(item.subject, item.other);
  for (const [x, y] of meetings.values()) {
    if (pairs.size >= PAIRS) break;
    const [xs, ys] = [ofSubject.get(x), ofSubject.get(y)];
    if (focus && !touchesFocus(xs) && !touchesFocus(ys)) continue;
    for (const a of xs) for (const b of ys) if (a.unit ? a.unit === b.unit : Boolean(a.key) && a.key === b.key && sameScale(a, b)) pair(a, b, 'both');
  }

  const met = [];
  for (const { a, b, order } of pairs.values()) {
    if (focus && !focus.has(a.processId) && !focus.has(b.processId)) continue;
    const from = Math.max(a.points[0].time, b.points[0].time); const to = Math.min(a.points.at(-1).time, b.points.at(-1).time);
    if (!(to > from)) continue;
    // A pair read for opposite moves alone needs both to move: most first guesses of a life's scales do not.
    if (!order && (a.step < MOVE / 4 || b.step < MOVE / 4)) continue;
    const at = [...new Set([from, to, ...a.points.map((point) => point.time), ...b.points.map((point) => point.time)])].filter((t) => t >= from && t <= to)
      .sort((x, y) => x - y).map((t) => ({ t, a: valueAt(a, t), b: valueAt(b, t) }));
    const limit = reach(a.subject, b.subject);
    // The sharper of two equal moves is the larger: one that fills its whole stretch counts half.
    const sharp = (p, q) => 1 - (0.5 * (q.t - p.t)) / limit;
    const found = [];
    if (order) {
      const scale = a.anchored ? a.span : Math.max(Math.max(a.high, b.high) - Math.min(a.low, b.low), 0.5 * Math.max(Math.abs(a.low), Math.abs(a.high), Math.abs(b.low), Math.abs(b.high)));
      let prior = null;
      for (const point of at) {
        const gap = point.a - point.b;
        if (gap === 0) continue;
        if (prior && Math.sign(gap) !== Math.sign(prior.a - prior.b) && point.t - prior.t <= limit) {
          const [x, y] = [Math.abs(point.a - prior.a), Math.abs(point.b - prior.b)];
          const both = (point.a - prior.a) * (point.b - prior.b) < 0 && Math.min(x, y) >= 0.25 * Math.max(x, y);
          const apart = Math.min(1, (Math.abs(prior.a - prior.b) + Math.abs(gap)) / scale);
          if (apart >= MOVE && (order === 'free' || both)) found.push({ kind: 'crossing', size: sized(0.8 * apart * sharp(prior, point)), p: prior, q: point });
        }
        prior = point;
      }
    }
    let best = null;
    if (a.span > 0 && b.span > 0) for (let i = 0; i < at.length; i += 1) for (let j = i + 1; j < at.length && at[j].t - at[i].t <= limit; j += 1) {
      const [p, q] = [at[i], at[j]];
      const [x, y] = [(q.a - p.a) / a.span, (q.b - p.b) / b.span];
      if (x * y >= 0 || Math.min(Math.abs(x), Math.abs(y)) < MOVE) continue;
      const score = Math.min(1, (Math.abs(x) + Math.abs(y)) / 2) * sharp(p, q);
      if (!best || score > best.score + 1e-9) best = { p, q, score };
    }
    if (best && !found.some((item) => item.p.t <= best.q.t && item.q.t >= best.p.t)) found.push({ kind: 'opposite', size: sized(0.8 * best.score), p: best.p, q: best.q });
    for (const item of found) met.push({ ...item, a, b });
  }
  // One falling value read against every other gives the same collision many times: each process is in at most two.
  // When reading for a focused set of newly written processes and time window, narrow before the per-process cap so
  // an earlier collision on a partner process cannot crowd out a fresh collision in the stretch just written.
  const inFocus = (ids, pTime, qTime) => (!focus || ids.some((id) => focus.has(id)))
    && (from === null || to === null || (pTime <= to && qTime >= from));
  const uses = new Map();
  const jumps = met.filter(({ p, q, a, b }) => inFocus([a.processId, b.processId], p.t, q.t))
    .sort((x, y) => y.size - x.size).filter(({ a, b }) => {
    if ([a, b].some((item) => (uses.get(item.processId) ?? 0) >= 2)) return false;
    for (const item of [a, b]) uses.set(item.processId, (uses.get(item.processId) ?? 0) + 1);
    return true;
  }).map(({ kind, size, p, q, a, b }) => {
    const [times, eventIds] = [stretchText(p.t, q.t), eventsIn([a.processId, b.processId], p.t, q.t)];
    const course = (series, verb) => { const name = series === a ? 'a' : 'b'; return `${series.label} ${verb} from ${said(series, p.t, p[name])} to ${said(series, q.t, q[name])}`; };
    const [first, second] = (kind === 'crossing' ? q.a > q.b : q.a > p.a) ? [a, b] : [b, a];
    const what = kind === 'crossing'
      ? `Between ${times[0]} and ${times[1]}, ${first.label} passes ${second.label}: ${course(first, 'goes')} while ${course(second, 'goes')}${a.unit ? ` (${a.unit})` : ''}.`
      : `From ${times[0]} to ${times[1]}, ${course(first, 'rises')} while ${course(second, 'falls')}.`;
    return { kind, size, subject: a.subject ?? b.subject ?? a.processId, at: [p.t, q.t], eventIds, processes: [a.processId, b.processId], what: `${what}${unheld(eventIds)}` };
  });

  // One person or thing arriving at the top of one defined scale and the bottom of another at once: the stretch the
  // two hold together, where both moved there within the stretch before it. A value that has stood at an end of its
  // scale for most of a life is how the life stands, and meets nothing.
  const bySubject = new Map();
  for (const item of list) if (item.subject && item.anchored) push(bySubject, `${item.subject}|${item.holder}`, item);
  for (const items of bySubject.values()) {
    if (items.length < 2 || (focus && !items.some((item) => focus.has(item.processId)))) continue;
    const { subject } = items[0];
    const life = lifeOf(subject);
    const [from, to] = life ? [start(life) + span(life) * 0.05, end(life) - span(life) * 0.05] : [-Infinity, Infinity];
    const limit = reach(subject);
    const times = [...new Set(items.flatMap((item) => item.points.map((point) => point.time)))].filter((t) => t >= from && t <= to).sort((x, y) => x - y);
    const place = (item, t) => { const value = valueAt(item, t); return value === null ? null : (value - item.anchored.minimum) / item.span; };
    const arrived = (item, t, now) => { const before = place(item, Math.max(t - limit, item.points[0].time)); return before !== null && Math.abs(now - before) >= MOVE; };
    // At each time, the scales at their top and those at their bottom; a pair holds for as long as both stay there.
    let best = null;
    let open = new Map();
    const close = (run) => {
      const size = sized(0.6 * run.spread * (1 - (0.5 * (run.to - run.from)) / limit));
      if (run.arrived && run.to - run.from <= limit && inFocus([run.high.processId, run.low.processId], run.from, run.to) && (!best || size > best.size + 1e-9)) best = { ...run, size };
    };
    for (const t of times) {
      const placed = items.map((item) => ({ item, at: place(item, t) })).filter((entry) => entry.at !== null);
      const [tops, bottoms] = [placed.filter((entry) => entry.at >= 1 - EXTREME), placed.filter((entry) => entry.at <= EXTREME)];
      const still = new Map();
      for (const top of tops) for (const bottom of bottoms) {
        const key = `${top.item.processId}|${bottom.item.processId}`;
        const run = open.get(key) ?? { from: t, spread: 0, high: top.item, low: bottom.item, arrived: arrived(top.item, t, top.at) && arrived(bottom.item, t, bottom.at) };
        still.set(key, { ...run, to: t, spread: Math.max(run.spread, top.at - bottom.at) });
      }
      for (const [key, run] of open) if (!still.has(key)) close(run);
      open = still;
    }
    for (const run of open.values()) close(run);
    if (!best) continue;
    const eventIds = eventsIn([best.high.processId, best.low.processId], best.from, best.to);
    const times2 = stretchText(best.from, best.to);
    const [top, bottom] = [valueAt(best.high, best.from), valueAt(best.low, best.from)];
    jumps.push({ kind: 'extremes', size: best.size, subject, at: [best.from, best.to], eventIds, processes: [best.high.processId, best.low.processId],
      what: `${best.from === best.to ? `At ${times2[0]}` : `From ${times2[0]} to ${times2[1]}`}, ${best.high.label} stands at ${said(best.high, best.from, top)} and ${best.low.label} at ${said(best.low, best.from, bottom)}: the top of one scale and the bottom of another at once.${unheld(eventIds)}` });
  }

  // A draw that landed on its least likely answer, where that answer had at most half the weight of the likeliest.
  const cuts = new Map(index.cuts.map((cut) => [cut.id, cut]));
  for (const { cutId, realized } of new Map((draws ?? []).map((draw) => [draw.cutId, draw])).values()) {
    const cut = cuts.get(cutId);
    const answers = answersOf(cut ?? {}).filter((answer) => answer.weight > 0).sort((x, y) => y.weight - x.weight);
    const drawn = answers.find((answer) => answer.key === realized);
    if (!drawn || answers.length < 2 || drawn.weight > answers.at(-1).weight || drawn.weight > answers[0].weight / 2) continue;
    const event = index.events.get(cut.parent_event_id);
    jumps.push({ kind: 'draw', size: sized(0.8 * (answers[0].weight - drawn.weight)), subject: cut.id, at: [start(event), end(event)], eventIds: [cut.parent_event_id],
      what: `"${cut.question}" was drawn to ${drawn.key} (${drawn.weight.toFixed(2)}), its least likely answer, against ${answers[0].key} (${answers[0].weight.toFixed(2)}).` });
  }
  return jumps;
}

// Plain-number collisions involving any of the named processes, largest first, optionally narrowed to a holder and to
// collisions whose stretch overlaps [from, to]. Used on write replies so newly recorded values surface what they
// collide with right away without an extra read.
export function processCollisions(model, { processIds = [], holder = null, from = null, to = null, limit = 2 } = {}) {
  const focus = new Set(processIds);
  if (!focus.size || !(model?.value_series ?? []).length) return [];
  return numberJumps(model, indexModel(model), null, null, { holder, focus, from, to })
    .sort((a, b) => b.size - a.size)
    .slice(0, limit);
}

// The largest of a list of jumps, largest first. Sizes of different kinds are not on one scale, so a third of the
// places are kept for the collisions of plain numbers, where the model has that many.
export function largestJumps(jumps, limit) {
  if (!(limit < jumps.length)) return jumps;
  const top = jumps.slice(0, limit);
  const more = jumps.slice(limit).filter(isNumberJump).slice(0, Math.max(0, Math.ceil(limit / 3) - top.filter(isNumberJump).length));
  if (!more.length) return top;
  const others = top.filter((jump) => !isNumberJump(jump));
  return [...others.slice(0, others.length - more.length), ...top.filter(isNumberJump), ...more].sort((a, b) => b.size - a.size);
}

// Where the interesting story is: the model's largest jumps. A story is a small part of a world, and the model
// shows where that part should be: the largest shifts in what a person wants, expects or feels, the shocks that
// change the most, the decisions whose outcome is least certain, the moments where two people read the same
// Event most differently, and where plain numbers collide. Given the graph's draws, a draw that landed on its least
// likely answer is one. numbers false leaves the collisions of plain numbers out.
export function modelJumps(model, { people = null, limit = 12, draws = null, numbers = true, oneLine = false } = {}) {
  const index = indexModel(model);
  const named = people ?? modeledPeople(index);
  const jumps = [];
  for (const item of named) {
    const person = readPerson(index, item.id);
    const name = item.name ?? displayName(item.id);
    const series = new Map();
    for (const entry of person.cuts) {
      if (start(entry.event) === null || cutKind(entry.cut) === 'decision' || readingCut(index, entry.cut)) continue;
      push(series, `${oneLine ? '' : accountOf(index, entry.event.id)}|${questionOf(entry.cut).toLowerCase().trim()}|${entry.cut.unit}`, entry);
    }
    // With oneLine, every reading of a question in one line by date, whatever its account and level (routeJumps).
    for (const list of oneLine ? [...series.values()].map((all) => all.sort((a, b) => start(a.event) - start(b.event))) : [...series.values()].flatMap(readingLevels)) {
      for (let i = 1; i < list.length; i += 1) {
        const [a, b] = [list[i - 1], list[i]];
        const weights = (cut) => Object.fromEntries(answersOf(cut).map((answer) => [answer.key, answer.weight]));
        const [x, y] = [weights(a.cut), weights(b.cut)];
        const keys = Object.keys({ ...x, ...y }).filter((key) => key !== 'remainder');
        const moved = keys.map((key) => ({ key, from: x[key] ?? 0, to: y[key] ?? 0 })).sort((p, q) => Math.abs(q.to - q.from) - Math.abs(p.to - p.from))[0];
        if (!moved || Math.abs(moved.to - moved.from) < 0.1) continue;
        jumps.push({ kind: 'shift', size: Math.abs(moved.to - moved.from), subject: item.id, at: [start(a.event), start(b.event)], eventIds: [a.event.id, b.event.id],
          what: `${name}'s "${a.cut.question}" moves ${moved.key} from ${moved.from.toFixed(2)} to ${moved.to.toFixed(2)}.` });
      }
    }
    for (const arc of person.arcs) {
      const reach = arc.adaptation ? descendants(index, arc.adaptation.id).size + (index.cutsByEvent.get(arc.adaptation.id) ?? []).length : 0;
      jumps.push({ kind: 'shock', size: 0.3 + Math.min(0.6, reach * 0.05), subject: item.id, at: [start(arc.focal ?? arc.arc), end(arc.adaptation ?? arc.arc)],
        eventIds: [arc.arcEventId], what: `${name}'s shock: ${describe(arc.focal ?? arc.arc)} (its adaptation reaches ${reach} records).` });
    }
  }
  for (const cut of index.cuts.filter((item) => cutKind(item) === 'decision')) {
    const named = answersOf(cut).filter((answer) => answer.key !== 'remainder').sort((a, b) => b.weight - a.weight);
    if (named.length < 2) continue;
    const closeness = 1 - (named[0].weight - named[1].weight);
    jumps.push({ kind: 'decision', size: closeness * 0.8, subject: cut.id, at: [start(index.events.get(cut.parent_event_id)), end(index.events.get(cut.parent_event_id))],
      eventIds: [cut.parent_event_id], what: `"${cut.question}": ${named[0].key} ${named[0].weight.toFixed(2)} against ${named[1].key} ${named[1].weight.toFixed(2)}.` });
  }
  // Divergent readings: the same question asked of different people at one Event.
  const distance = (p, q) => Object.keys(Object.fromEntries([...answersOf(p), ...answersOf(q)].map((answer) => [answer.key, 1])))
    .reduce((sum, key) => sum + Math.abs((answersOf(p).find((answer) => answer.key === key)?.weight ?? 0) - (answersOf(q).find((answer) => answer.key === key)?.weight ?? 0)), 0) / 2;
  for (const [eventId, cuts] of index.cutsByEvent) {
    const byQuestion = new Map();
    for (const cut of cuts) push(byQuestion, `${cut.question}|${cut.unit}`, cut);
    for (const list of byQuestion.values()) {
      if (list.length < 2) continue;
      const pairs = list.flatMap((p, i) => list.slice(i + 1).map((q) => [p, q, distance(p, q)])).sort((a, b) => b[2] - a[2]);
      if (pairs[0][2] >= 0.2) jumps.push({ kind: 'divergence', size: pairs[0][2], subject: eventId, at: [start(index.events.get(eventId)), end(index.events.get(eventId))],
        eventIds: [eventId], what: `At ${describe(index.events.get(eventId))}, "${pairs[0][0].question}" is read differently (${pairs[0][0].id} against ${pairs[0][1].id}).` });
    }
  }
  // One person's reading of another: an Event under its holder's own root, linked about the Event it reads, with a Cut
  // asking the same question in the same unit. The gap between the reading and what the read Event holds is where a
  // misunderstanding acts.
  for (const relation of index.relations.filter((item) => item.kind === 'about')) {
    const [reader, read] = [index.events.get(relation.source_event_id), index.events.get(relation.target_event_id)];
    if (!reader || !read) continue;
    for (const p of index.cutsByEvent.get(reader.id) ?? []) for (const q of index.cutsByEvent.get(read.id) ?? []) {
      if (!comparableAboutCuts(p, q)) continue;
      const size = distance(p, q);
      if (size >= 0.2) jumps.push({ kind: 'divergence', size, subject: read.id, at: [start(read), end(read)], eventIds: [reader.id, read.id],
        what: `${title(reader)} answers "${q.question}" differently from ${title(read)} (${p.id} against ${q.id}).` });
    }
  }
  if (numbers) jumps.push(...numberJumps(model, index, people, draws));
  jumps.sort((a, b) => b.size - a.size);
  return { schema: 'meaning-model-jumps/v1', total: jumps.length, jumps: largestJumps(jumps, limit),
    guidance: 'The story is a consequence of the model: render the parts of the world where the model jumps. A route that misses the largest jumps should say why the story is elsewhere.' };
}

// Decisions drawn and recorded in a graph, as { cutId, realized }.
export function readDraws(view) {
  return (view?.nodes ?? []).filter((node) => node.node_type === 'direction_draw').map((node) => {
    try { const draw = JSON.parse(node.text); return draw?.cutId ? { cutId: draw.cutId, realized: draw.realized ?? null } : null; } catch { return null; }
  }).filter(Boolean);
}

// Everything a caller needs to keep thinking in the model: its open questions, its jumps, and, at a moment, the
// state of each person.
// A question answered "sufficient here": an Understanding Node with data { schema: meaning-model-sufficient/v1, kind,
// reason, reopenIf }, about the records the question concerns, or about a document root for every question of the kind.
export const SUFFICIENT_SCHEMA = 'meaning-model-sufficient/v1';
// How a question that needs no more is answered, named in the questions an agent most often answers that way.
const sufficientNote = (kind) => `a note about the document root with data { schema: "${SUFFICIENT_SCHEMA}", kind: "${kind}", reason } (sufficientHow), and it is not asked again`;
export function readSufficientHere(view) {
  // A note covers every question of its kind only when it says so, by being about a document root. A note about records
  // covers questions about those records, and lapses when they are gone rather than spreading to the whole kind.
  const roots = new Set([...(view?.roots ?? []), ...(view?.nodes ?? []).filter((node) => node.role === 'document_root').map((node) => node.id)]);
  const visible = new Set((view?.nodes ?? []).map((node) => node.id));
  const superseded = new Set((view?.edges ?? []).filter((edge) => edge.relation === 'supersedes'
    && edge.source?.kind === 'node' && visible.has(edge.source.node_id) && edge.target?.kind === 'node')
    .map((edge) => edge.target.node_id));
  const about = new Map();
  for (const edge of view?.edges ?? []) if (edge.source?.kind === 'node' && edge.relation === 'about') {
    if (!about.has(edge.source.node_id)) about.set(edge.source.node_id, { records: [], nodes: [], typed: [] });
    const entry = about.get(edge.source.node_id);
    if (edge.target?.kind === 'anchor') {
      entry.records.push(edge.target.anchor_id);
      entry.typed.push(edge.target.anchor_kind + ':' + edge.target.anchor_id);
    } else if (edge.target?.kind === 'node') entry.nodes.push(edge.target.node_id);
  }
  const stops = [];
  for (const node of view?.nodes ?? []) {
    if (superseded.has(node.id) || !String(node.node_type ?? '').startsWith('understanding.')) continue;
    let data = null; try { data = JSON.parse(node.text)?.data; } catch { continue; }
    if (!data?.kind || ![SUFFICIENT_SCHEMA, REVIEW_SCHEMA].includes(data.schema)) continue;
    const review = data.schema === REVIEW_SCHEMA;
    if (review && (!/^[a-f0-9]{64}$/u.test(data.evidenceHash ?? '') || typeof data.reason !== 'string' || !data.reason.trim())) continue;
    const { records = [], nodes = [], typed = [] } = about.get(node.id) ?? {};
    stops.push({ nodeId: node.id, kind: data.kind, records: new Set(records), typed: new Set(typed), aboutNodeIds: nodes,
      ...(review ? { evidenceHash: data.evidenceHash } : {}),
      reason: data.reason ?? null, reopenIf: data.reopenIf ?? null,
      writtenAgainstModel: (node.provenance ?? []).find((item) => String(item).startsWith('written-against-model:'))?.slice(22) ?? null,
      everywhere: !review && nodes.some((nodeId) => roots.has(nodeId)) });
  }
  // A question that only counts the processes names none of them: its `processes` is a number.
  const idsOf = (item) => [item.subject, item.cutId, item.eventId, item.event, ...(item.cuts ?? []), ...(item.eventIds ?? []), ...(Array.isArray(item.processes) ? item.processes : []), ...(item.referents ?? [])].flat().filter((value) => typeof value === 'string');
  return { count: stops.length,
    notes: stops.map(({ records, typed, ...note }) => ({ ...note, records: [...records] })),
    covers: (item) => stops.some((stop) => {
      if (stop.kind !== item.kind) return false;
      if (stop.evidenceHash) {
        const ids = item.process ? [item.process] : item.cuts ?? [];
        const prefix = item.process ? 'process:' : 'normalized_cut:';
        return stop.evidenceHash === item.evidenceHash && ids.length > 0 && ids.every((id) => stop.typed.has(prefix + id));
      }
      return (stop.everywhere && (!item.storyRootId || stop.aboutNodeIds.includes(item.storyRootId)))
        || (Boolean(item.process) && stop.typed.has('process:' + item.process))
        || idsOf(item).some((value) => stop.records.has(value));
    }) };
}

// Document roots can hold metadata (including a transferred life model) as well
// as stories. Follow visible structural prose, stopping at another document root,
// so one work's author declaration cannot silently cover its sibling work.
function visibleStoryRoots(view) {
  const nodes = new Map((view?.nodes ?? []).map((node) => [node.id, node]));
  const roots = [...nodes.values()].filter((node) => node.role === 'document_root').map((node) => node.id);
  const rootIds = new Set(roots); const children = new Map();
  for (const edge of view?.edges ?? []) if (edge.family === 'structural' && ['contains', 'next'].includes(edge.relation)
    && edge.source?.kind === 'node' && edge.target?.kind === 'node' && nodes.has(edge.source.node_id) && nodes.has(edge.target.node_id)) {
    push(children, edge.source.node_id, edge.target.node_id);
  }
  const stories = new Set();
  for (const root of roots) {
    const pending = [root]; const seen = new Set();
    for (let index = 0; index < pending.length; index++) {
      const nodeId = pending[index]; if (seen.has(nodeId) || (nodeId !== root && rootIds.has(nodeId))) continue;
      seen.add(nodeId);
      if (nodes.get(nodeId)?.role === 'story_passage') { stories.add(root); break; }
      pushAll(pending, children.get(nodeId) ?? []);
    }
  }
  return stories;
}

export async function readOpenQuestions(service, input) {
  return (await readQuestionsWithView(service, input)).open;
}

// The public question read also needs the exact scoped view checked here. Never read a second head for recall.
export async function readQuestionsWithView(service, { modelHash, model: read = null, people = null, at = null, focus = {}, graphHash = null, accessScopes = [], limit = 16, author = null, withJumps = true, shown = null, kindsShown = null }) {
  // A caller that has already read the model passes it, so it is read once.
  const model = read ?? (await service.inspectModel({ modelHash, includeDefinition: true })).model;
  let draws = null;
  let view = null;
  if (graphHash) {
    view = await service.queryNarrativeGraph({ graphHash, expectedGraphHash: graphHash, mode: 'full', includeContent: true, accessScopes: [...new Set(accessScopes)].sort() });
    const boundModel = view.graph?.source?.model_hash ?? view.graph?.source_snapshot?.model_hash;
    if (boundModel !== modelHash) {
      throw new Error(`Graph ${graphHash.slice(0, 12)} must be bound to the supplied model ${modelHash.slice(0, 12)}; read the graph's bound model or omit graphHash to read this model alone.`);
    }
    draws = readDraws(view);
  }
  const named = people ?? modeledPeople(indexModel(questionModel(model, accessScopes)));
  const sufficient = view ? readSufficientHere(view) : null;
  // Reopening saved work must discover its declared author, not rely on the
  // calling agent remembering to resupply that author as an optional argument.
  const storyRoots = visibleStoryRoots(view);
  const declaredAuthors = new Map();
  // The author is asked about, and shown, where the surface has the tools that record one: with the author add-on or
  // the storytelling pipeline. Storytelling alone has no such tool, so it asks for nothing it cannot take.
  const surface = surfaceModes();
  const authored = Boolean(view) && surface.author;
  if (authored) {
    const { readWorldState } = await import('./storytelling-world.mjs');
    const roots = new Set(view.nodes.filter((node) => node.role === 'document_root').map((node) => node.id));
    for (const root of roots) {
      const record = readWorldState(view, root).authorReader;
      const value = record?.data?.author;
      if (value) declaredAuthors.set(root, { id: value.personId, name: value.name, lifeModelHash: value.lifeModelHash,
        storyRootId: root, nodeId: record.node.id });
    }
  }
  const matchedRoots = author ? [...declaredAuthors].filter(([, declared]) => declared.id === author.id
    && (!author.lifeModelHash || declared.lifeModelHash === author.lifeModelHash)).map(([root]) => root) : [];
  const explicitRoots = matchedRoots.length ? matchedRoots : storyRoots.size === 1 ? [...storyRoots] : [];
  const authors = author ? (explicitRoots.length ? explicitRoots.map((root) => ({ ...author, storyRootId: root })) : [author]) : [...declaredAuthors.values()];
  const declaredRootIds = new Set([...declaredAuthors.keys(), ...(author ? explicitRoots : [])]);
  const soleAuthor = authors.length === 1 && storyRoots.size <= 1 ? authors[0] : null;
  const questions = modelQuestions(model, { people, draws, limit, focus, accessScopes, shown, kindsShown, offered: surface.has,
    author: soleAuthor ? { ...soleAuthor, sameModel: soleAuthor.lifeModelHash ? soleAuthor.lifeModelHash === modelHash : soleAuthor.sameModel } : null, sufficient });
  const addQuestion = (item) => {
    if (sufficient?.covers(item)) return;
    questions.questions.unshift(item);
    questions.total += 1;
    questions.counts[item.kind] = (questions.counts[item.kind] ?? 0) + 1;
    questions.questions.length = Math.min(questions.questions.length, limit);
  };
  if (authored) for (const root of storyRoots) if (!declaredRootIds.has(root)) {
    addQuestion({ kind: 'author-life-unrecorded', subject: null, storyRootId: root, principal: true,
      tool: `${surface.has('life_narrative_query') ? 'life_narrative_query' : 'life_understanding_read'}, life_story_world_record`,
      question: `No author-and-life declaration is visible for story ${root}. Read its existing authoring notes and complete authorized graph before deciding what is absent. Who is writing it, at what point in their life, and why now? Reuse an established author model or develop a clearly fictional persona when delegated; never invent the real user's life. Connect relevant experience to actual writing choices through Understanding Nodes. An explicitly omitted author model or a bounded edit can be sufficient here; record that limit and when to revisit it.` });
  }
  // Each visible record of thoughts, read for the kinds it uses: understanding notes and a story's author reflections
  // alike. Each record is its own scope (a story's reflections by the story they belong to, other notes by the root that
  // holds them), so a note that one record suffices cannot silence another. Kinds are only labels: forward thought may
  // sit under any kind, so the question asks for a reading, not a missing label. Asked after the others.
  if (view) {
    const parent = new Map();
    for (const edge of view.edges ?? []) if (edge.family === 'structural' && edge.relation === 'contains' && edge.source?.kind === 'node' && edge.target?.kind === 'node') parent.set(edge.target.node_id, edge.source.node_id);
    const rootOf = (nodeId) => { let current = nodeId; const seen = new Set([current]); while (parent.has(current) && !seen.has(parent.get(current))) { current = parent.get(current); seen.add(current); } return current; };
    const records = new Map();
    for (const node of view.nodes) {
      const type = String(node.node_type ?? '');
      const story = type.startsWith('storytelling.') && node.role === 'externalized_reflection';
      if (!type.startsWith('understanding.') && !story) continue;
      push(records, story && node.subject ? node.subject : rootOf(node.id), type.slice(type.indexOf('.') + 1));
    }
    for (const [scope, kinds] of records) {
      if (kinds.length < 12 || kinds.some((kind) => FORWARD_KINDS.has(kind))) continue;
      const item = { kind: 'understanding-forward-missing', subject: null, storyRootId: scope, principal: false, tool: 'life_understanding_record', notes: kinds.length,
        question: `The ${kinds.length} thought records visible under ${scope} use none of the recognized exploration kinds (question, hypothesis, prediction, tension, surprise, consequence, experiment, serendipity, randomness, idea). Kinds are only labels: read the records before deciding anything is missing, since an analysis may already propose an experiment. A maintenance pass can rightly be all revisions; if so, say that it is sufficient here, about ${scope}. Otherwise, think ahead in the graph: what do you expect, what surprised you, what is in tension, and what would validate or invalidate each hypothesis? Record those about the records they concern. This reads only what is visible in these scopes, and a validates or invalidates link is your judgment, not a verification.` };
      if (sufficient?.covers(item)) continue;
      if (questions.questions.length < limit) questions.questions.push(item);
      questions.total += 1;
      questions.counts[item.kind] = (questions.counts[item.kind] ?? 0) + 1;
    }
  }
  if (questions.sufficiencyNotesOmitted) questions.sufficiencyNotesRead = {
    tool: 'life_narrative_query', arguments: { graphHash, expectedGraphHash: graphHash, mode: 'skeleton', includeContent: false, accessScopes: [...new Set(accessScopes)].sort() },
    next: 'Inspect visible understanding.* nodes with life_narrative_query, mode neighborhood, centerNodeId set to the chosen node, depth 0 and includeContent true, keeping the same graphHash and accessScopes. Sufficiency payloads use data.schema meaning-model-sufficient/v1; read their complete reasons, reopenIf conditions and about/supersedes links. Inline notes are limited by count and bytes, never excerpted.',
  };
  // Lenses keep up to two places among the questions asked: readings still on their records first, then records unanswered.
  if (view) {
    const { lensOpenQuestions } = await import('./lenses.mjs');
    const asked = lensOpenQuestions(view, model).slice(0, 2);
    if (asked.length) {
      questions.total += asked.length; questions.counts = { ...(questions.counts ?? {}) };
      for (const item of asked) questions.counts[item.kind] = (questions.counts[item.kind] ?? 0) + 1;
      questions.questions = [...questions.questions.slice(0, Math.max(0, limit - asked.length)), ...asked];
    }
  }
  // Understanding that holds the author and the story together: a note linked to a record of the author's life and to
  // a record of the story. The author's life may share this model or be a model of its own, reached through reference
  // nodes to any revision of it (matched by model id, since the life keeps being revised).
  const authorLives = [];
  for (const author of view ? authors : []) {
    const separate = author.lifeModelHash && author.lifeModelHash !== modelHash;
    const authorEvents = separate ? new Set() : (authorLinks(indexModel(model), author.id)?.authorEvents ?? new Set());
    let authorModelId = null;
    if (separate) {
      const inspected = await service.inspectModel({ modelHash: author.lifeModelHash, includeDefinition: true }).catch(() => null);
      authorModelId = inspected?.model?.id ?? null;
      authorLives.push({ ...author, available: Boolean(inspected?.model),
        ...(inspected?.model ? { inspect: { tool: 'life_model_inspect', arguments: { modelHash: author.lifeModelHash, includeDefinition: true } } } : {}) });
      if (!inspected?.model) {
        addQuestion({ kind: 'author-life-unavailable', subject: author.id, storyRootId: author.storyRootId, principal: true, tool: 'life_construction_import',
          question: `${author.name ?? author.id}'s declared life model (${author.lifeModelHash}) cannot be read in this installation. Recover or import that exact model and its history before assessing how the life shapes the story. A voice summary or reference is not the life itself; do not silently replace it with a new invented biography.` });
        continue;
      }
    } else authorLives.push({ ...author, available: Boolean(indexModel(model).referents.has(author.id)), lifeModelHash: modelHash });
    const authorReferenceIds = new Set(separate ? (view.nodes ?? []).filter((node) => node.node_type === 'model_reference' && (() => {
      try { const data = JSON.parse(node.text); return data.modelHash === author.lifeModelHash || (authorModelId && data.modelId === authorModelId); } catch { return false; } })()).map((node) => node.id) : []);
    const isAuthorAnchor = (target) => !separate && ((target.anchor_kind === 'event' && authorEvents.has(target.anchor_id)) || (target.anchor_kind === 'referent' && target.anchor_id === author.id));
    const anchored = new Map();
    const mark = (nodeId, side) => anchored.set(nodeId, new Set([...(anchored.get(nodeId) ?? []), side]));
    for (const edge of view.edges ?? []) {
      if (edge.source?.kind !== 'node') continue;
      if (edge.target?.kind === 'node' && authorReferenceIds.has(edge.target.node_id)) mark(edge.source.node_id, 'author');
      else if (edge.target?.kind === 'anchor') mark(edge.source.node_id, isAuthorAnchor(edge.target) ? 'author' : 'story');
    }
    if (![...anchored.values()].some((sides) => sides.size === 2)) {
      addQuestion({ kind: 'understanding-unjoined', subject: author.id, storyRootId: author.storyRootId, principal: true, tool: 'life_understanding_record, life_story_author_record',
        question: `No note yet holds the author and the story together. Where does the author's life meet the story? A note does when it is about a record of the author's life${separate ? ' (an about target with the life model\'s modelHash)' : ''} and a record of the story: a character, an Event, a process or a Cut.` });
    }
  }
  // A low note count prompts inspection of recorded understanding; it cannot establish
  // what the agent understood or how many notes the work needs.
  if (view) {
    const thoughts = view.nodes.filter((node) => node.role === 'externalized_reflection').length;
    const revisions = model?.revision?.number ?? 0;
    if (revisions >= 1 && thoughts < revisions * 2 && !sufficient?.covers({ kind: 'understanding-outside' })) {
      questions.questions.unshift({ kind: 'understanding-outside', subject: null, principal: false, tool: `life_understanding_record, ${surface.has('life_story_author_record') ? 'life_story_author_record, ' : ''}life_understanding_read`,
        question: `The model has changed ${revisions} time${revisions === 1 ? '' : 's'} and its record holds ${thoughts} thought${thoughts === 1 ? '' : 's'}${accessScopes.length ? '' : ' visible without access scopes: if your notes were recorded under a scope, read the questions with that accessScopes'}. Where is your understanding? Use the model as your mind: inspect whether consequential ideas, findings, decisions and their reasons, predictions and open questions are recorded and linked to what they concern, then build on that understanding. Batch related durable findings rather than writing a separate note for each thought or reply. The count is a prompt to inspect, not a semantic test or a quota for notes.` });
      questions.total += 1;
      questions.counts['understanding-outside'] = 1;
      questions.questions.length = Math.min(questions.questions.length, limit);
    }
  }
  // Plain numbers are read in the caller's scope, so no collision names a value the reader may not see.
  const everyJump = withJumps ? modelJumps(questionModel(model, accessScopes), { people: named, limit: Infinity, draws }).jumps : [];
  const jumps = { jumps: largestJumps(everyJump, 8) };
  // What is colliding at the moment asked about: the jumps in whose stretch it lies, the largest first.
  const colliding = at === null ? null : largestJumps(everyJump.filter((jump) => jump.at[0] !== null && jump.at[0] <= at && (jump.at[1] ?? jump.at[0]) >= at), 6);
  // Everyone the work is about, and whoever the call names in its focus: by id, by the name made from it, or by the name
  // that leads the model's line about them ("Åsa Öberg, a clerk").
  const spelled = (text) => String(text ?? '').normalize('NFC').trim().toLowerCase();
  const inFocus = (focus?.people ?? []).map(spelled).filter(Boolean);
  const lineAbout = new Map(inFocus.length ? (model?.meaning_model?.referents ?? []).map((item) => [item.id, spelled(item.boundary)]) : []);
  const leads = (line, who) => line.startsWith(who) && /^(?:$|\s*[,;(.]|\s+[-–—]\s)/u.test(line.slice(who.length));
  const shownThen = (person) => person.principal !== false || inFocus.some((who) => who === spelled(person.id) || who === spelled(person.name ?? displayName(person.id)) || leads(lineAbout.get(person.id) ?? '', who));
  const states = at === null ? [] : named.filter(shownThen).map((person) => ({ name: person.name ?? displayName(person.id), ...personStateAt(model, person.id, at, { draws, accessScopes }) }));
  // Before a scene at this moment: a person whose readings all ended earlier, or who has none, is written from memory of
  // an older state. Ask for a reading of this stretch first.
  // Only a reading of their inner life answers it: what they want, how they see their wants' fulfilment, what they see
  // as threatened, what they feel (the families of people-check.mjs). A reading of how they speak or of their health
  // covers the moment and says none of that.
  const cutsById = states.length ? new Map((model?.meaning_model?.normalized_cuts ?? []).map((cut) => [cut.id, cut])) : null;
  for (const state of states) {
    if (state.life && (at < state.life.start || at > (state.life.end ?? Infinity))) continue;
    const inner = (state.latest ?? []).filter((item) => cutFamily(cutsById.get(item.cutId)) !== null);
    if (inner.some((item) => item.covers)) continue;
    const last = inner.slice().sort((x, y) => y.until - x.until)[0];
    addQuestion({ kind: 'moment-unread', subject: state.personId, principal: true, tool: 'life_series_record', at: [at],
      question: `Before you write ${state.name} at ${timeText(at)}: no reading of theirs covers that moment${last ? ` (the latest, "${last.question}", ends at ${timeText(last.until)})` : ''}. What do they want, fear and expect then, and what has happened to them since? Record a reading for this stretch first (life_series_record), or say why the last one still holds.` });
  }
  const open = { ...questions, modelHash, jumps: jumps.jumps, ...(colliding ? { colliding } : {}), states, ...(authored ? { authorLives } : {}) };
  return { open, view };
}

// What this server process has shown in its replies to writes: how often each undivided driver has been named, and
// which models it has already answered about.
export const driversShown = new Map();
export function countDriversShown(questions, shown = driversShown) {
  for (const item of questions ?? []) if (item?.kind === 'driver-undivided') for (const id of item.processes ?? []) shown.set(id, (shown.get(id) ?? 0) + 1);
}
// How often each kind of question has been among those a reply to a write shows. The driver is left out: it leads, and
// its own names are counted above.
export const kindsShown = new Map();
export function countKindsShown(questions, shown = kindsShown, { limit = Infinity } = {}) {
  for (const item of (questions ?? []).slice(0, limit)) if (item?.kind && item.kind !== 'driver-undivided') shown.set(item.kind, (shown.get(item.kind) ?? 0) + 1);
}
const modelsAnswered = new Set();
// A model at this revision or later, when this process first answers about it, was there before the process started.
export const RETURNING_REVISION = 2;
// Hashes, of models and of graphs, on lines this process has already answered about: a later write on such a line
// is known without being looked up.
const linesAnswered = new Set();
const LINES_KEPT = 4096;
export const forgetShown = () => { driversShown.clear(); kindsShown.clear(); modelsAnswered.clear(); linesAnswered.clear(); };
const HOLDS_ONCE = 'Given once, on your return to this work. life_model_questions returns it whenever asked and, with graphHash, adds the draws, the notes and each part of a text against the time it tells.';
const isHash = (value) => typeof value === 'string' && /^[0-9a-f]{64}$/u.test(value);

// This process has now said what the model holds: a full read of its questions begins with it (life_model_questions).
export const answeredAbout = (model) => { if (model?.id) modelsAnswered.add(model.id); };

// On return to saved work: the first reply this process gives about a model that was already there says what it holds,
// once (work-holds.mjs). A model begun in this process is not told what it has just been given. With no model at hand
// its header says which model the hash belongs to, and the model is read only when there is something to give: the
// newest revision made from that hash, since a graph may be bound to an earlier revision than the model has reached.
export async function holdsOnReturn(service, modelHash, model = null) {
  let known = model ? model.id ?? modelHash : null;
  let number = model?.revision?.number ?? null;
  if (!model) {
    const newest = (await service.modelHeads({ descendingFrom: modelHash }).catch(() => []))
      .slice().sort((a, b) => b.number - a.number)[0] ?? null;
    const header = newest ?? (await service.modelLineage({ modelHash, limit: 1 })).revisions[0];
    known = header?.modelId ?? modelHash; number = header?.number ?? 0;
    if (isHash(header?.modelHash)) modelHash = header.modelHash;
  }
  if (modelsAnswered.has(known)) return null;
  modelsAnswered.add(known);
  if ((number ?? 0) < RETURNING_REVISION) {
    // Nothing to give yet. A model with no revision after its first is begun in this process, so its round (areas.mjs)
    // starts here, and not at the first write that asks about the round.
    const heads = number ? null : await service.modelHeads?.({ descendingFrom: modelHash }).catch(() => null);
    if (heads?.every((head) => !head.number)) (await import('./areas.mjs')).roundStart({ id: known, revision: { number: 0 } });
    return null;
  }
  model ??= (await service.inspectModel({ modelHash, includeDefinition: true })).model;
  const { workHolds } = await import('./work-holds.mjs');
  const counted = workHolds(questionModel(model, []));
  // What an earlier round left for a later one (areas.mjs): the plan this round starts from.
  let plan = [];
  try { const areas = await import('./areas.mjs'); areas.roundStart(model); plan = areas.planLines(model); } catch { plan = []; }
  if (counted && plan.length) counted.leftForALaterRound = plan;
  const passNote = surfaceModes().has('life_revision_pass')
    ? ' If this work has a whole draft to revise, life_revision_pass opens a model-first revision pass (open -> notes -> model -> close).'
    : '';
  return counted ? { ...counted, more: `${HOLDS_ONCE}${passNote}` } : null;
}

// The same for the reply of any tool that writes, whichever comes first on return: a write to the model, to its text
// or to its notes. The work is found from the hashes the call gave and the reply returns; a reply that names a graph
// and no model is answered from the model that graph is bound to.
export async function holdsForReply(service, input, value) {
  const hashes = [value?.modelHash, input?.modelHash, input?.previousModelHash, value?.graphHash, input?.graphHash, input?.previousGraphHash].filter(isHash);
  if (!hashes.length) return null;
  const known = hashes.some((hash) => linesAnswered.has(hash));
  if (linesAnswered.size > LINES_KEPT) linesAnswered.clear();
  for (const hash of hashes) linesAnswered.add(hash);
  if (known) return null;
  let modelHash = [value?.modelHash, input?.modelHash].find(isHash) ?? null;
  if (!modelHash) {
    const view = await service.queryNarrativeGraph({ graphHash: [value?.graphHash, input?.graphHash].find(isHash), mode: 'skeleton' });
    modelHash = [view?.graph?.source?.model_hash, view?.graph?.source_snapshot?.model_hash, view?.source_snapshot?.model_hash].find(isHash) ?? null;
  }
  return modelHash ? holdsOnReturn(service, modelHash) : null;
}

// A compact copy of the open questions for the result of any tool that changed a model.
export async function withOpenQuestions(service, result, { modelHash = result?.modelHash ?? null, limit = VISIBLE_QUESTIONS, focus = {} } = {}) {
  if (!modelHash) return result;
  try {
    const { model } = await service.inspectModel({ modelHash, includeDefinition: true });
    // The reply to a write carries the questions and not the jumps, so the jumps are not read for it.
    const { total, counts, depth, scope, questions, alwaysAsk, guidance } = await readOpenQuestions(service, { modelHash, model, limit, focus, withJumps: false, shown: driversShown, kindsShown });
    countDriversShown(questions);
    // Counted as shown: what the reply shows of them, which in its short form is the first few (lean-results.mjs).
    countKindsShown(questions, kindsShown, { limit: briefRepliesEnabled() ? BRIEF_QUESTIONS : Infinity });
    const holds = await holdsOnReturn(service, modelHash, model);
    return { ...result, ...(holds ? { holds } : {}), openQuestions: { total, counts, depth, scope, questions, alwaysAsk, guidance, more: 'life_model_questions returns all of them, the model\'s jumps, each person\'s state at a moment, and what the saved work holds: counts of where the world has been visited and where not.' } };
  } catch {
    return result;
  }
}
