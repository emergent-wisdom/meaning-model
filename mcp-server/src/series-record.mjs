import { SERIES_EVENT_MARK, STEADY_MARK } from './series-mark.mjs';
import { projectNumerics } from './viewer-numerics.mjs';
import { cutTrajectories } from '../viewer/public/cut-trajectories.js';
import { keepAnswerReferences } from './answer-references.mjs';
import { applyModelChange } from './model-change.mjs';

// A series of readings in one call: one question, asked of one subject at many dated intervals, each reading with its
// reason. The series becomes an ordinary model change (a dated Event per reading inside the subject's life, its Cut,
// and the links that place it), so it passes the same validation, remainder default and immutable revision as any
// other change. A series can also open one answer of another series into its own exclusive categories: its readings
// then divide that answer's share on the same Events, as conditional Cuts.
//
// Ids follow the series and the interval, not the position in the call, so recording an interval again replaces that
// reading and adding readings never renames the others. What the viewer could not draw as one series is refused here
// rather than silently dropped later: a reworded question under the same series id, readings that partly overlap,
// and an opened category without a reading of the same interval to divide.

export const SERIES_TAGS = Object.freeze(['source', 'inferred', 'invented', 'exploring', 'sketch']);
const REMAINDER = 'remainder';
const SUM_TOLERANCE = 1e-6;
// Shares written to two or three decimals can miss one by a rounding step: within this, the difference goes to the
// largest share and the result says so; anything further off is still refused.
const ROUNDING = 0.005;
// What was rounded in a change, read by the caller for its result.
export const seriesRounding = new WeakMap();
const SERIES_ID = /^[a-z0-9][a-z0-9_-]{0,79}$/u;
const KEY = /^[a-z][a-z0-9_]{0,63}$/u;

const stamp = (value) => String(Number(value.toFixed(6))).replace('-', 'm');
const intervalId = ({ start, end }) => `${stamp(start)}-${stamp(end)}`;
export const seriesEventId = (seriesId, reading) => `event.series.${seriesId}.${intervalId(reading)}`;
export const seriesCutId = (seriesId, reading) => `cut.series.${seriesId}.${intervalId(reading)}`;
const seriesOfCut = (cut) => /^cut\.series\.([a-z0-9_-]+)\./u.exec(cut.id ?? '')?.[1] ?? null;
const keysOf = (cut) => (cut.answers ?? []).map((answer) => answer.key).filter((key) => key !== REMAINDER).sort();
const sameKeys = (a, b) => a.length === b.length && a.every((key, i) => key === b[i]);
const partlyOverlap = (a, b) => (a.start < b.start && b.start < a.end && a.end < b.end) || (b.start < a.start && a.start < b.end && b.end < a.end);

// The engine's form of an answer's record: { kind, event_id | referent_id | process_id }.
const referenceOf = ({ kind, id }) => ({ kind, [`${kind}_id`]: id });

// A series the model already holds, read back from its readings: its question, unit, answers, remainder and the answer
// it opens, in the form a call gives them. Null for a series the model does not hold.
export function storedSeries(model, seriesId) {
  const cut = (model?.meaning_model?.normalized_cuts ?? []).find((item) => seriesOfCut(item) === seriesId);
  if (!cut) return null;
  const answers = (cut.answers ?? []).filter((answer) => answer.key !== REMAINDER).map((answer) => ({ key: answer.key, meaning: answer.meaning,
    ...(answer.refers_to?.kind ? { refersTo: { kind: answer.refers_to.kind, id: answer.refers_to[`${answer.refers_to.kind}_id`] } } : {}) }));
  const remainder = (cut.answers ?? []).find((answer) => answer.key === REMAINDER);
  const opened = cut.conditioning ? seriesOfCut({ id: cut.conditioning.cut_id }) : null;
  return { id: seriesId, question: cut.question, unit: cut.unit, answers, ...(remainder ? { remainder: { meaning: remainder.meaning } } : {}),
    ...(opened ? { conditionedOn: { seriesId: opened, answerKey: cut.conditioning.answer_key } } : {}) };
}

export function seriesChange(previous, input) {
  const mm = previous?.meaning_model;
  if (!mm) throw new Error('The model has no meaning_model to record a series in.');
  const { readings, subject } = input;
  // A series the model holds is extended by its id alone: what the call leaves out is taken from the model, so adding
  // readings never means finding and retyping the question and its answers.
  const given = Object.fromEntries(Object.entries(input.series).filter(([, value]) => value !== undefined));
  const series = { ...(storedSeries(previous, input.series.id) ?? {}), ...given };
  if (!series.question || !series.unit || !series.answers?.length) {
    throw new Error(`Series ${series.id} is not in the model yet, so it needs its question, unit and answers. (A series the model holds is extended by its id alone.)`);
  }
  if (!SERIES_ID.test(series.id)) throw new Error(`series.id ${series.id} must be lowercase letters, digits, - or _, starting with a letter or digit.`);
  const keys = series.answers.map((answer) => answer.key);
  // An answer may stand for a record of the model: the cause Event, the Thing or the process it names.
  const known = { event: new Set((mm.events ?? []).map((item) => item.id)), referent: new Set((mm.referents ?? []).map((item) => item.id)),
    process: new Set((previous.processes ?? []).map((item) => item.id)) };
  const named = new Set();
  for (const answer of series.answers.filter((item) => item.refersTo)) {
    const { kind, id } = answer.refersTo;
    if (!known[kind]?.has(id)) throw new Error(`Answer ${answer.key} refers to ${kind} ${id}, which the model does not hold.`);
    if (named.has(`${kind}:${id}`)) throw new Error(`Two answers refer to ${kind} ${id}; give it one answer, or its share is counted twice.`);
    named.add(`${kind}:${id}`);
  }
  if (keys.some((key) => !KEY.test(key) || key === REMAINDER)) throw new Error('Answer keys are lowercase identifiers; name a remainder with series.remainder, not as an answer.');
  if (new Set(keys).size !== keys.length) throw new Error('Answer keys must be distinct.');
  if (!series.conditionedOn && keys.length < 2) throw new Error('A series divides one unit among at least two exclusive answers.');
  const events = new Map((mm.events ?? []).map((event) => [event.id, event]));
  const cuts = mm.normalized_cuts ?? [];
  const referent = (mm.referents ?? []).find((item) => item.id === subject);
  if (!referent) throw new Error(`No referent ${subject} in the model; register the subject first.`);
  const parentEventId = input.parentEventId ?? referent.lifecycle_event_id;
  if (!parentEventId || !events.has(parentEventId)) throw new Error(`The readings need a parent Event inside ${subject}'s life: pass parentEventId, or give ${subject} a lifecycle Event.`);
  const parentInterval = events.get(parentEventId).interval;

  // A series id keeps one question in one wording, with one unit and one set of answers, about one subject.
  const sortedKeys = [...keys].sort();
  const existing = cuts.filter((cut) => seriesOfCut(cut) === series.id);
  const subjectOf = (cut) => [events.get(cut.parent_event_id)?.participants?.subject].flat().find((id) => typeof id === 'string') ?? null;
  const other = existing.map(subjectOf).find((id) => id && id !== subject);
  if (other) throw new Error(`Series ${series.id} already follows ${other}. Give ${subject}'s readings their own series id: a series id holds one question about one subject, and reusing it would replace ${other}'s readings.`);
  const mismatch = existing.find((cut) => cut.question !== series.question || cut.unit !== series.unit || !sameKeys(keysOf(cut), sortedKeys));
  if (mismatch) {
    throw new Error(`Series ${series.id} already asks "${mismatch.question}" in unit "${mismatch.unit}" with answers ${keysOf(mismatch).join(', ')}. `
      + 'Leave question, unit and answers out to add readings to it as it stands (the id alone is enough), or use a new series id: a reworded question would start a separate series that cannot be compared or averaged with this one.');
  }

  // An opened category divides one answer of another series, reading by reading, on the same Events.
  let enclosing = null;
  if (series.conditionedOn) {
    const parentCuts = cuts.filter((cut) => seriesOfCut(cut) === series.conditionedOn.seriesId);
    if (!parentCuts.length) throw new Error(`No series ${series.conditionedOn.seriesId} to open; record it first.`);
    if (!(parentCuts[0].answers ?? []).some((answer) => answer.key === series.conditionedOn.answerKey)) {
      throw new Error(`Series ${series.conditionedOn.seriesId} has no answer ${series.conditionedOn.answerKey}.`);
    }
    const parentSubject = parentCuts.map(subjectOf).find(Boolean);
    if (parentSubject && parentSubject !== subject) throw new Error(`Series ${series.conditionedOn.seriesId} follows ${parentSubject}, not ${subject}; an opened category divides a series about the same subject.`);
    enclosing = new Map(parentCuts.map((cut) => [intervalId(events.get(cut.parent_event_id)?.interval ?? { start: NaN, end: NaN }), cut]));
  }

  const allowed = new Set([...keys, ...(series.remainder ? [REMAINDER] : [])]);
  const intervals = existing.map((cut) => events.get(cut.parent_event_id)?.interval).filter(Boolean);
  const upsertEvents = []; const upsertRelations = []; const upsertCuts = []; const removeRelations = []; const seen = new Set();
  const relationIds = new Set((mm.event_relations ?? []).map((relation) => relation.id));
  const rounded = [];
  for (const reading of readings) {
    const { start, end } = reading;
    const label = `${series.id} ${stamp(start)} to ${stamp(end)}`;
    if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) throw new Error(`Reading ${label} needs a finite start no later than its end.`);
    if (!SERIES_TAGS.includes(reading.tag)) throw new Error(`Reading ${label} needs a tag: one of ${SERIES_TAGS.join(', ')}.`);
    if (!reading.why?.trim()) throw new Error(`Reading ${label} needs a why: what happens in this stretch that gives these shares.`);
    const id = intervalId(reading);
    if (seen.has(id)) throw new Error(`Two readings in this call share the interval ${stamp(start)} to ${stamp(end)}.`);
    seen.add(id);
    const unknown = Object.keys(reading.weights).filter((key) => !allowed.has(key));
    if (unknown.length) throw new Error(`Reading ${label} weighs ${unknown.join(', ')}, which ${unknown.length === 1 ? 'is not an answer' : 'are not answers'} of this series${unknown.includes(REMAINDER) ? '; declare series.remainder to name a remainder' : ''}.`);
    const weights = { ...reading.weights };
    const total = Object.values(weights).reduce((sum, weight) => sum + weight, 0);
    const valid = Object.values(weights).every((weight) => Number.isFinite(weight) && weight >= 0);
    if (valid && Math.abs(total - 1) > SUM_TOLERANCE && Math.abs(total - 1) <= ROUNDING + SUM_TOLERANCE) {
      const largest = Object.keys(weights).reduce((best, key) => (weights[key] > weights[best] ? key : best));
      weights[largest] = Number((weights[largest] + (1 - total)).toFixed(12));
      rounded.push({ reading: label, sum: Number(total.toPrecision(12)), adjusted: largest });
    } else if (!valid || Math.abs(total - 1) > SUM_TOLERANCE) {
      throw new Error(`Reading ${label}: the shares must be nonnegative and sum to 1; they sum to ${Number(total.toPrecision(12))}.`);
    }
    // How sure the reading is, when the agent says: a first estimate low, raised as the interval is recorded again.
    const provenance = [`${reading.tag}: ${reading.why.trim()}`, ...(reading.confidence === undefined ? [] : [`confidence ${Number(reading.confidence.toFixed(3))}`])];
    const answers = [...keys.map((key) => { const answer = series.answers.find((item) => item.key === key);
      return { key, weight: weights[key] ?? 0, meaning: answer.meaning, ...(answer.refersTo ? { refers_to: referenceOf(answer.refersTo) } : {}) }; }),
      ...(series.remainder ? [{ key: REMAINDER, weight: weights[REMAINDER] ?? 0, meaning: series.remainder.meaning }] : [])];
    if (enclosing) {
      const parentCut = enclosing.get(id);
      if (!parentCut) throw new Error(`Reading ${label} opens ${series.conditionedOn.seriesId}, which has no reading of exactly that interval to divide.`);
      upsertCuts.push({ id: seriesCutId(series.id, reading), parent_event_id: parentCut.parent_event_id, question: series.question, unit: series.unit, answers,
        provenance, conditioning: { cut_id: parentCut.id, answer_key: series.conditionedOn.answerKey } });
      continue;
    }
    if (parentInterval && (start < parentInterval.start || end > parentInterval.end)) {
      throw new Error(`Reading ${label} lies outside its parent Event ${parentEventId} (${parentInterval.start} to ${parentInterval.end}).`);
    }
    const clash = [...intervals, ...readings.filter((other) => other !== reading)].find((other) => partlyOverlap(other, reading));
    if (clash) throw new Error(`Reading ${label} partly overlaps the reading ${stamp(clash.start)} to ${stamp(clash.end)}; nest one inside the other or make them disjoint.`);
    const eventId = seriesEventId(series.id, reading);
    upsertEvents.push({ id: eventId, boundary: reading.label?.trim() || label, description: reading.why.trim(), interval: { start, end },
      participants: { subject }, process_ids: [], observation_process_ids: [], region: null, substrate: null, provenance: [...provenance, SERIES_EVENT_MARK, ...(reading.steady ? [STEADY_MARK] : [])] });
    upsertRelations.push({ id: `relation.series.${series.id}.${id}`, kind: 'contains', source_event_id: parentEventId, target_event_id: eventId,
      description: null, authority: null, uncertainty: { kind: 'unknown' }, provenance });
    // Recording an interval again replaces the whole reading, its causes included: links it no longer names go.
    const causePrefix = `relation.series.${series.id}.${id}.cause.`;
    const causeIds = new Set((reading.causes ?? []).map((cause) => `${causePrefix}${cause}`));
    for (const relationId of relationIds) if (relationId.startsWith(causePrefix) && !causeIds.has(relationId)) removeRelations.push(relationId);
    for (const cause of reading.causes ?? []) {
      if (!events.has(cause)) throw new Error(`Reading ${label} names cause ${cause}, which is not an Event in the model.`);
      upsertRelations.push({ id: `${causePrefix}${cause}`, kind: 'causes', source_event_id: cause, target_event_id: eventId,
        description: `Moves "${series.question}" in this stretch.`, authority: null, uncertainty: { kind: 'unknown' }, provenance });
    }
    upsertCuts.push({ id: seriesCutId(series.id, reading), parent_event_id: eventId, question: series.question, unit: series.unit, answers, provenance });
  }
  const upsert = { normalized_cuts: upsertCuts.map((cut) => keepAnswerReferences(cut, cuts.find((old) => old.id === cut.id))) };
  if (upsertEvents.length) upsert.events = upsertEvents;
  if (upsertRelations.length) upsert.event_relations = upsertRelations;
  const change = { reason: input.reason, provenance: ['life_series_record'], upsert, ...(removeRelations.length ? { remove: { event_relations: removeRelations } } : {}) };
  if (rounded.length) seriesRounding.set(change, rounded);
  return change;
}

// Several series in one change, such as one question for each person of a cast. Each is built on the model as the
// entries before it leave it, so one may open an answer of a series recorded earlier in the call, and together they are
// one revision. An error names the entry.
export function seriesChangeMany(previous, items, reason) {
  const seen = new Set();
  const upserts = new Map();
  const removes = new Map();
  const rounded = [];
  const had = (collection, id) => [...(previous[collection] ?? []), ...(previous.meaning_model?.[collection] ?? [])].some((record) => record.id === id);
  let working = previous;
  for (const [index, item] of items.entries()) {
    const where = `many[${index}] (${item.series.id})`;
    if (seen.has(item.series.id)) throw new Error(`${where}: series ${item.series.id} is given twice in this call; put all its readings in one entry.`);
    seen.add(item.series.id);
    let change;
    try { change = seriesChange(working, { ...item, reason }); } catch (error) { throw new Error(`${where}: ${error.message}`); }
    rounded.push(...(seriesRounding.get(change) ?? []));
    for (const [collection, records] of Object.entries(change.upsert)) {
      const map = upserts.get(collection) ?? new Map();
      for (const record of records) { map.set(record.id, record); removes.get(collection)?.delete(record.id); }
      upserts.set(collection, map);
    }
    for (const [collection, ids] of Object.entries(change.remove ?? {})) {
      for (const id of ids) {
        upserts.get(collection)?.delete(id);
        if (had(collection, id)) removes.set(collection, (removes.get(collection) ?? new Set()).add(id));
      }
    }
    working = applyModelChange(working, '0'.repeat(64), change).successor;
  }
  const upsert = Object.fromEntries([...upserts].filter(([, map]) => map.size).map(([collection, map]) => [collection, [...map.values()]]));
  const remove = Object.fromEntries([...removes].filter(([, ids]) => ids.size).map(([collection, ids]) => [collection, [...ids]]));
  const change = { reason, provenance: ['life_series_record'], upsert, ...(Object.keys(remove).length ? { remove } : {}) };
  if (rounded.length) seriesRounding.set(change, rounded);
  return change;
}

// How a recorded series will draw in the viewer: how many of its readings join a curve, and if none do, why. This is
// the read-back an agent would otherwise have to do by opening the viewer.

export function seriesDrawing(model, seriesId) {
  const prefix = `cut.series.${seriesId}.`;
  const numerics = projectNumerics(model);
  const records = (numerics.cuts ?? []).filter((cut) => cut.id.startsWith(prefix));
  const drawn = new Set(cutTrajectories({ inspection: { model }, numerics }).flatMap((row) => row.points.map((point) => point.cutId)).filter((id) => id.startsWith(prefix)));
  const why = drawn.size ? null
    : records.length < 2 ? 'A curve needs at least two readings of the series.'
      : records.some((cut) => cut.contextStatus !== 'declared') ? 'The readings sit under no declared context root: give the model an accepted-world root (context_roots) that contains the subject\'s life.'
        : 'The readings\' owner or perspective could not be resolved to one subject; check that they sit inside one life and one context.';
  return { readings: records.length, drawnAsCurve: drawn.size, ...(why ? { notDrawn: why } : {}) };
}
