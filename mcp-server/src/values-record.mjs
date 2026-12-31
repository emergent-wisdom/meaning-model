// The working surface of numbers: dated values of scalar processes, recorded straight into the model.
//
// One call records values for many processes at once, and can open new processes under a parent as it goes, so
// populating a decomposition and deepening it are each one call. A value is a guess until something better replaces
// it: every value carries a tag (source, inferred, invented, exploring, sketch) and may carry a band, and recording
// the same time again replaces that value, while the model's revision history keeps the earlier one. Values live in
// the model (`value_series`), one series per process and holder; the understanding graph is left to the reasons.
//
// Every process lies inside another (process-root.mjs): one opened with no parent named is filed for now under its
// person's life, or else under the whole, and a parent named later takes it from there.
//
// The result reports what to do next rather than refusing: processes that still have no values, and, where a
// parent declares how its children add up, the times at which they do not.

import { createHash } from 'node:crypto';
import { importanceRanks } from './importance-rank.mjs';
import { worldEvents } from './world-events.mjs';
import { coverageReport } from './coverage.mjs';
import { personGapText } from './people-check.mjs';
import { contextKindOf, eventDescendants, indexModel, processCollisions, unweighedCauses, storyProfile } from './model-questions.mjs';
import { minOf, maxOf } from './arrays.mjs';
import { carveLine, carveReport, carvesOf, pairingId, pairingRecord, pairingRoles, DIVIDES_LINE, PART_LINE } from './carve-index.mjs';
import { deepenCheck, deepenLine } from './deepen.mjs';
import { breadthAnswers, breadthCheck, breadthLine, breadthTop } from './breadth.mjs';
import { treeReview, treeReviewLine } from './process-tree.mjs';
import { FILED_FOR_NOW, LOOSE_CANDIDATE, edgeId, filedByDefault, isLife, lifeProcessOf, rootProcess } from './process-root.mjs';
import { areasLine, areasReview, stretchLine } from './areas.mjs';
import { modelStretch } from './work-stretch.mjs';
import { textStart } from './paging.mjs';
import { reseed, seededFrom } from './copied-start.mjs';
import { comparedTotals, valuesByHolder } from './value-totals.mjs';

export const VALUE_TAGS = Object.freeze(['source', 'inferred', 'invented', 'exploring', 'sketch']);
export const PROCESS_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$/u;
// How a level reads the interval of the Event that holds it: averaged over it, accrued over it, or holding throughout.
export const LEVEL_KINDS = Object.freeze(['mean', 'total', 'throughout']);
// The processes an accepted-world Event holds a level of, for any holder. Other contexts do not fill world gaps.
export const levelledProcesses = (model) => {
  const index = indexModel(model);
  return new Set((model?.meaning_model?.events ?? []).flatMap((event) => {
    const kind = contextKindOf(index, event.id);
    return kind && kind !== 'accepted_world' ? [] : (event.levels ?? []).map((level) => level.process_id);
  }));
};
// Where a point is: a value at a time, or a level on an Event.
const where = (p) => (p.time !== undefined ? `at ${p.time}` : `on ${p.eventId}`);

// A series is found by its process and holder, never by its id. A new id keeps the process readable and replaces the
// holder with a digest of the pair, so it is unambiguous (process ids cannot contain "~") and bounded however long or
// non-Latin the holder is. Ids made before this keep resolving, because lookup is by the pair.
const digest = (parts) => createHash('sha256').update(JSON.stringify(parts)).digest('hex').slice(0, 16);
export const seriesIdOf = (processId, holder) => `values.${processId}~${digest([processId, holder])}`;

// Go-to state sets that serve many processes; a process may also define its own.
export const STATE_PRESETS = Object.freeze({
  phase: [['absent', 'Not there yet, or no longer traceable.'], ['emerging', 'Appearing, small and unsettled.'], ['growing', 'Spreading or strengthening.'],
    ['established', 'Settled and holding its own.'], ['declining', 'Shrinking or weakening.'], ['gone', 'Ended.']],
  intensity: [['none', 'Not happening.'], ['low', 'Present but slight.'], ['moderate', 'Clearly present.'], ['high', 'Dominant or severe.'], ['extreme', 'At its worst or fullest.']],
  direction: [['falling', 'Going down.'], ['stable', 'Holding level.'], ['rising', 'Going up.']],
  presence: [['absent', 'Not present.'], ['present', 'Present.']],
});
const statesOf = (spec) => (spec.states ?? STATE_PRESETS[spec.preset] ?? null);

// The process a new node becomes: a scalar with wide bounds, its first value near time zero as its initial value.
export function newProcess(entry, holder) {
  const { processId, process: spec, points } = entry;
  const states = statesOf(spec);
  if (states) {
    const near = [...points].sort((a, b) => Math.abs(a.time) - Math.abs(b.time))[0];
    return { id: processId, value_type: { kind: 'category', variants: states.map(([key]) => key) }, initial_value: { kind: 'category', value: near.state },
      uncertainty: { kind: 'unknown' }, provenance: [`${near.tag}: opened by life_values_record for ${holder}`], axes: [], unit: null, reference_frame: spec.frame ?? null,
      scale: { semantic_role: `${spec.label}: ${spec.meaning ?? `one of ${states.length} states`}`, label: spec.label, ...(spec.preset ? { states: spec.preset } : {}),
        ...(spec.subject ? { subject_referent_id: spec.subject } : {}),
        ...Object.fromEntries(states.map(([key, meaning]) => [`state:${key}`, meaning])) },
      support: ['dated states in value_series', seededFrom(near)], access_scopes: [], update_mode: 'observed' };
  }
  if (spec.scale) {
    const { minimum, maximum, anchors } = spec.scale;
    if (!(minimum < maximum)) throw new Error(`${processId}: a scale needs minimum below maximum.`);
    if (anchors.some(([at]) => at < minimum || at > maximum)) throw new Error(`${processId}: scale anchors must lie within the scale.`);
    const near = [...points].sort((a, b) => Math.abs(a.time) - Math.abs(b.time))[0];
    const unit = `on a scale of ${minimum} to ${maximum}`;
    return { id: processId, value_type: { kind: 'scalar', bounds: { minimum, maximum } }, initial_value: { kind: 'scalar', value: near.value },
      uncertainty: near.lower !== undefined && near.upper !== undefined ? { kind: 'interval', lower: near.lower, upper: near.upper } : { kind: 'unknown' },
      provenance: [`${near.tag}: opened by life_values_record for ${holder}`], axes: [], unit, reference_frame: spec.frame ?? null,
      scale: { semantic_role: `${spec.label}: ${spec.meaning ?? 'a defined scale'}`, label: spec.label, kind: 'defined-scale', ...(spec.subject ? { subject_referent_id: spec.subject } : {}),
        ...Object.fromEntries(anchors.map(([at, meaning]) => [`anchor:${at}`, meaning])), ...(spec.aggregate ? { aggregate: spec.aggregate } : {}) },
      support: ['dated values on a defined scale in value_series', seededFrom(near)], access_scopes: [], update_mode: 'observed' };
  }
  if (!spec.unit) throw new Error(`${processId}: give a unit for an empirical value, a scale with anchors, or states or a preset for a set of states.`);
  if (points.some((p) => p.value === undefined)) throw new Error(`${processId} is a number; every point needs a value.`);
  // A level that is not a total is a reading the process can be at, so the bounds hold it too.
  const values = [...points, ...(entry.levels ?? []).filter((p) => p.level !== 'total')].flatMap((p) => [p.value, p.lower ?? p.value, p.upper ?? p.value]);
  const lo = minOf(values), hi = maxOf(values);
  const span = Math.max(hi - lo, Math.abs(hi), Math.abs(lo), 1);
  const bounds = spec.bounds ?? { minimum: lo >= 0 ? 0 : lo - 10 * span, maximum: hi + 10 * span };
  const near = [...points].sort((a, b) => Math.abs(a.time) - Math.abs(b.time))[0];
  return {
    id: processId,
    value_type: { kind: 'scalar', bounds },
    initial_value: { kind: 'scalar', value: near.value },
    uncertainty: near.lower !== undefined && near.upper !== undefined ? { kind: 'interval', lower: near.lower, upper: near.upper } : { kind: 'unknown' },
    provenance: [`${near.tag}: opened by life_values_record for ${holder}`],
    axes: [],
    unit: spec.unit,
    reference_frame: spec.frame ?? null,
    scale: { semantic_role: `${spec.label}: ${spec.meaning ?? spec.unit}`, label: spec.label, ...(spec.aggregate ? { aggregate: spec.aggregate } : {}),
      ...(spec.subject ? { subject_referent_id: spec.subject } : {}) },
    support: ['dated values in value_series', seededFrom(near)],
    access_scopes: [],
    update_mode: 'observed',
  };
}

export function valuesChange(previous, input) {
  const processes = new Map((previous.processes ?? []).map((p) => [p.id, p]));
  const series = new Map((previous.value_series ?? []).map((s) => [s.id, s]));
  const holder = input.holder;
  const upsert = { value_series: [] };
  const added = [];
  const levelWrites = [];
  // The tree so far, with the edges this call adds, so a process can be filed under a parent opened earlier in the call.
  const edges = [...(previous.decomposition ?? [])];
  const edgeOf = (id) => edges.find((edge) => edge.child === id) ?? null;
  const parentOf = (id) => edgeOf(id)?.parent ?? null;
  const before = new Set((previous.decomposition ?? []).map((edge) => edge.id));
  const removed = new Set();
  // The edge a process has is replaced in place, under its own id; a process with none gets `d.<process>`.
  const fileUnder = (processId, spec, kind = spec.edge ?? 'functional_refinement') => {
    if (!processes.has(spec.parent)) throw new Error(`${processId}: parent ${spec.parent} is not a process.`);
    for (let at = spec.parent, steps = 0; at && steps < 10_000; at = parentOf(at), steps += 1) {
      if (at === processId) throw new Error(`${processId} cannot be filed under ${spec.parent}, which is part of it.`);
      // A whole found above this process: where the new parent sat under it for now, that filing gives way.
      const above = edgeOf(at);
      if (above?.parent === processId && above.kind === FILED_FOR_NOW) {
        edges.splice(edges.indexOf(above), 1);
        if (upsert.decomposition) upsert.decomposition = upsert.decomposition.filter((item) => item.id !== above.id);
        if (before.has(above.id)) removed.add(above.id);
        break;
      }
    }
    const current = edgeOf(processId);
    const edge = { id: current?.id ?? edgeId(edges, processId), parent: spec.parent, child: processId, kind };
    if (current) edges[edges.indexOf(current)] = edge; else edges.push(edge);
    upsert.decomposition = [...(upsert.decomposition ?? []).filter((item) => item.id !== edge.id), edge];
    removed.delete(edge.id);
  };
  // A process opened with no parent named still lies inside something: its person's life, or else the whole. It is
  // filed there by a membership view, which says only where it sits for now.
  const fileForNow = (process) => {
    const life = lifeProcessOf(processes.values(), process.scale?.subject_referent_id);
    const home = life && life.id !== process.id ? life : rootProcess(processes.values(), edges, process.id);
    if (home) fileUnder(process.id, { parent: home.id }, FILED_FOR_NOW);
  };
  const referents = new Set((previous.meaning_model?.referents ?? []).map((referent) => referent.id));
  // A process about one Thing names it, and is then held only to that Thing's life in the time schedule.
  const checkSubject = (processId, subject) => { if (subject && !referents.has(subject)) throw new Error(`${processId}: ${subject} is not a referent of the model; register the Thing first, or leave subject out.`); };
  // One process named in several entries of one call: their points are merged, and so are their process specs, field by
  // field, as when one entry opens it and another files it under a parent; only two values for one field are refused.
  const byProcess = new Map();
  for (const entry of input.values) {
    const prior = byProcess.get(entry.processId);
    if (!prior) { byProcess.set(entry.processId, { ...entry, ...(entry.process ? { process: { ...entry.process } } : {}), points: [...(entry.points ?? [])] }); continue; }
    if (entry.process) {
      prior.process ??= {};
      for (const [field, value] of Object.entries(entry.process)) {
        if (prior.process[field] !== undefined && JSON.stringify(prior.process[field]) !== JSON.stringify(value)) {
          throw new Error(`${entry.processId} is named twice in this call with two values for process.${field}; give it one.`);
        }
        prior.process[field] = value;
      }
    }
    prior.points.push(...(entry.points ?? []));
    if (entry.reason) prior.reason = prior.reason ? `${prior.reason} ${entry.reason}` : entry.reason;
  }
  // A whole opened in this call comes before the parts filed under it, in whatever order the call names them.
  const ordered = new Set(); const placed = new Set();
  const place = (entry) => {
    if (!entry || placed.has(entry.processId)) return;
    placed.add(entry.processId);
    if (entry.process?.parent && !processes.has(entry.process.parent)) place(byProcess.get(entry.process.parent));
    ordered.add(entry);
  };
  for (const entry of byProcess.values()) place(entry);
  for (const entry of ordered) {
    // The rule is for ids made here: a process the model has, entered another way, is written to by the id it has.
    if (!processes.has(entry.processId) && !PROCESS_ID.test(entry.processId)) throw new Error(`${entry.processId} is not a usable process id: a new process takes the letters a to z, digits, ".", "_", ":" and "-", beginning with a letter or digit.`);
    if (entry.reason && Buffer.byteLength(entry.reason, 'utf8') > 4_000) throw new Error(`${entry.processId}: the reason is ${Buffer.byteLength(entry.reason, 'utf8')} bytes; keep it under 4,000 bytes.`);
    // A point is a value at a time, or a level over the interval of an Event (eventId): a mean, a total, or a value or
    // state that holds throughout. Levels are written to the Event; the series keeps the dated values.
    const all = entry.points ?? [];
    for (const p of all) {
      if ((p.time === undefined) === (p.eventId === undefined)) throw new Error(`${entry.processId}: each point has a time (a value on that date) or an eventId (a level over that Event's interval), not both and not neither.`);
      if (p.eventId !== undefined && !LEVEL_KINDS.includes(p.level)) throw new Error(`${entry.processId} on ${p.eventId}: a level says how it reads the Event's interval: give level mean, total or throughout.`);
      if (p.time !== undefined && p.level !== undefined) throw new Error(`${entry.processId} at ${p.time}: level belongs to a point on an Event (eventId); a point at a time is a value on that date.`);
    }
    const points = all.filter((p) => p.time !== undefined);
    const levels = all.filter((p) => p.eventId !== undefined);
    const times = points.map((p) => p.time);
    if (new Set(times).size !== times.length) throw new Error(`${entry.processId}: two values at the same time in one call.`);
    const onEvents = levels.map((p) => p.eventId);
    if (new Set(onEvents).size !== onEvents.length) throw new Error(`${entry.processId}: two levels on the same Event in one call.`);
    for (const p of all) {
      if ((p.lower === undefined) !== (p.upper === undefined)) throw new Error(`${entry.processId} ${where(p)}: give a band as both lower and upper, or leave both out.`);
      if ((p.lower !== undefined && p.lower > p.value) || (p.upper !== undefined && p.upper < p.value)) throw new Error(`${entry.processId} ${where(p)}: lower and upper must surround the value.`);
    }
    let widened = false;
    if (!processes.has(entry.processId)) {
      if (!entry.process?.label) throw new Error(`${entry.processId} is not a process of the model; give process {label, unit, parent?} to open it.`);
      if (!points.length) throw new Error(`${entry.processId}: a new process needs at least one value at a time${levels.length ? ' besides its levels' : ''}; guess one with an honest band.`);
      checkSubject(entry.processId, entry.process.subject);
      const process = newProcess({ ...entry, points, levels }, holder);
      (upsert.processes ??= []).push(process);
      added.push(process);
      processes.set(process.id, process);
      if (entry.process.parent) fileUnder(entry.processId, entry.process);
      else fileForNow(process);
    } else {
      if (entry.process?.parent) {
        // A process opened before its parent existed is filed under it here, and so is one that sits somewhere only for
        // now (a membership view); moving one already filed as a part is a revision.
        const current = edgeOf(entry.processId);
        if (current && current.parent !== entry.process.parent && current.kind !== FILED_FOR_NOW) throw new Error(`${entry.processId} is already part of ${current.parent}; change its decomposition edge with life_model_revise to move it.`);
        // Named as the parent, the process it sits under for now takes it as a part.
        const asPart = current?.kind === FILED_FOR_NOW && (entry.process.edge ?? 'functional_refinement') !== FILED_FOR_NOW;
        if (!current || current.parent !== entry.process.parent || asPart) fileUnder(entry.processId, entry.process);
      }
      // A new meaning for a process that has one already: it says what its numbers mean from now on.
      if (entry.process?.meaning) {
        const existing = processes.get(entry.processId);
        const label = existing.scale?.label ?? String(existing.scale?.semantic_role ?? entry.processId).split(': ')[0];
        const updated = { ...structuredClone(existing), scale: { ...(existing.scale ?? {}), semantic_role: `${label}: ${entry.process.meaning}` } };
        upsert.processes = [...(upsert.processes ?? []).filter((item) => item.id !== updated.id), updated];
        processes.set(updated.id, updated);
      }
      if (entry.process?.subject) {
        checkSubject(entry.processId, entry.process.subject);
        const existing = processes.get(entry.processId), current = existing.scale?.subject_referent_id;
        if (current && current !== entry.process.subject) throw new Error(`${entry.processId} is already about ${current}; change its scale with life_model_revise to move it.`);
        if (!current) {
          const updated = { ...structuredClone(existing), scale: { ...(existing.scale ?? {}), subject_referent_id: entry.process.subject } };
          upsert.processes = [...(upsert.processes ?? []).filter((item) => item.id !== updated.id), updated];
          processes.set(updated.id, updated);
        }
      }
      // Bounds, or the ends of a scale, widen the ones it has and never narrow them, so every value recorded stays
      // within them. A defined scale takes the anchors of the part it gains, and its unit names its new ends.
      const asked = [entry.process?.bounds, entry.process?.scale].filter(Boolean);
      const existing = processes.get(entry.processId), bounds = existing.value_type?.bounds;
      if (asked.length && bounds) {
        const minimum = minOf([bounds.minimum, ...asked.map((item) => item.minimum)]), maximum = maxOf([bounds.maximum, ...asked.map((item) => item.maximum)]);
        widened = minimum < bounds.minimum || maximum > bounds.maximum;
        if (widened) {
          const updated = { ...structuredClone(existing), value_type: { ...existing.value_type, bounds: { minimum, maximum } } };
          if (updated.unit === `on a scale of ${bounds.minimum} to ${bounds.maximum}`) updated.unit = `on a scale of ${minimum} to ${maximum}`;
          if (updated.scale?.kind === 'defined-scale') for (const [at, meaning] of entry.process.scale?.anchors ?? []) {
            if ((at < bounds.minimum && at >= minimum) || (at > bounds.maximum && at <= maximum)) updated.scale[`anchor:${at}`] = meaning;
          }
          upsert.processes = [...(upsert.processes ?? []).filter((item) => item.id !== updated.id), updated];
          processes.set(updated.id, updated);
        }
      }
    }
    if (!all.length) {
      const has = processes.get(entry.processId).value_type?.bounds;
      if (!entry.process?.parent && !entry.process?.subject && !entry.process?.meaning && !widened) throw new Error(`${entry.processId}: give points to record, process {parent} or {subject} to file it, ${has ? '' : 'or '}process {meaning} to say what its numbers mean${has ? `, or process {bounds} or {scale} wider than ${has.minimum} to ${has.maximum}` : ''}.`);
      continue;
    }
    const target = processes.get(entry.processId);
    const kind = target.value_type?.kind;
    if (kind === 'scalar') {
      if (!String(target.unit ?? '').trim()) throw new Error(`${entry.processId} has no unit: a number needs a unit or a declared scale before it can be recorded.`);
      if (all.some((p) => p.value === undefined || p.state !== undefined)) throw new Error(`${entry.processId} is a number: give each point a value, not a state.`);
    } else if (kind === 'category' || kind === 'regime') {
      const allowed = target.value_type.variants;
      for (const p of all) {
        if (p.state === undefined || p.value !== undefined || p.lower !== undefined || p.upper !== undefined) throw new Error(`${entry.processId} has defined states: give each point a state, not a number.`);
        if (!allowed.includes(p.state)) throw new Error(`${entry.processId} ${where(p)}: ${p.state} is not one of its states (${allowed.join(', ')}).`);
        if (p.eventId !== undefined && p.level !== 'throughout') throw new Error(`${entry.processId} on ${p.eventId}: a process with defined states holds a state throughout an Event; mean and total need a number.`);
      }
    } else throw new Error(`${entry.processId} is a ${kind} process; record numbers or defined states, a Cut with life_series_record, or a law with life_model_revise.`);
    for (const p of levels) levelWrites.push({ processId: entry.processId, p });
    if (!points.length) continue;
    const existing = [...series.values()].find((s) => s.process_id === entry.processId && s.holder === holder);
    const id = existing?.id ?? seriesIdOf(entry.processId, holder);
    const clash = series.get(id);
    if (!existing && clash) throw new Error(`Series id ${id} already belongs to ${clash.process_id} held by ${clash.holder}.`);
    const merged = new Map((existing?.points ?? []).map((p) => [p.time, p]));
    for (const p of points) merged.set(p.time, Object.fromEntries(Object.entries(p).filter(([, v]) => v !== undefined)));
    const reseeded = reseed(target, existing?.points ?? [], merged, holder);
    if (reseeded) {
      upsert.processes = [...(upsert.processes ?? []).filter((item) => item.id !== reseeded.id), reseeded];
      processes.set(reseeded.id, reseeded);
    }
    const record = { id, process_id: entry.processId, holder, points: [...merged.values()].sort((a, b) => a.time - b.time),
      ...(entry.reason ?? existing?.reason ? { reason: entry.reason ?? existing.reason } : {}),
      // What the series says it rests on stays: a source entered with it is the source of the values this call leaves.
      provenance: [...new Set([...(existing?.provenance ?? []), 'life_values_record'])] };
    upsert.value_series.push(record);
    series.set(id, record);
  }
  // Each level replaces the level its process and holder have on that Event; the Event is otherwise unchanged.
  const events = new Map((previous.meaning_model?.events ?? []).map((event) => [event.id, event]));
  const changedEvents = new Map();
  for (const { processId, p } of levelWrites) {
    const event = events.get(p.eventId);
    if (!event) throw new Error(`${processId}: ${p.eventId} is not an Event of the model; a level is held over the interval of an Event the model has.`);
    const { start, end } = event.interval ?? {};
    if (!Number.isFinite(start) || !Number.isFinite(end)) throw new Error(`${processId}: ${p.eventId} has no interval, so it cannot hold a level; give the Event its interval first, or record a value at a time.`);
    if (!(end > start)) throw new Error(`${processId}: ${p.eventId} starts and ends at ${start}; a level needs an Event whose interval ends after it starts.`);
    const record = changedEvents.get(p.eventId) ?? structuredClone(event);
    const level = Object.fromEntries(Object.entries({ process_id: processId, holder, level: p.level, value: p.value, state: p.state,
      lower: p.lower, upper: p.upper, tag: p.tag, note: p.note }).filter(([, v]) => v !== undefined));
    record.levels = [...(record.levels ?? []).filter((item) => !(item.process_id === processId && item.holder === holder)), level];
    changedEvents.set(p.eventId, record);
  }
  if (changedEvents.size) upsert.events = [...changedEvents.values()];
  // A carve pairs its parts with their processes as a record too. A process opened here that a carve names completes
  // that record, so it does not stay at what existed when the carve was made.
  const opened = new Set(added.map((process) => process.id));
  if (opened.size) {
    const have = new Set(processes.keys());
    const cuts = new Map((previous.meaning_model?.abstract_cuts ?? []).map((cut) => [cut.id, cut]));
    const pairings = new Map((previous.meaning_model?.realizations ?? []).map((item) => [item.id, item]));
    for (const carve of carvesOf(previous)) {
      if (![carve.process, ...carve.parts.map((part) => part.processId)].some((id) => opened.has(id))) continue;
      const roles = pairingRoles(carve, have);
      const before = pairings.get(pairingId(carve.cutId));
      if (before) { (upsert.realizations ??= []).push({ ...structuredClone(before), process_roles: roles }); continue; }
      const lines = (cuts.get(carve.cutId).provenance ?? []).filter((line) => typeof line === 'string');
      const by = lines[0]?.includes(' by ') ? lines[0].slice(lines[0].lastIndexOf(' by ') + 4) : holder;
      (upsert.realizations ??= []).push(pairingRecord({ cutId: carve.cutId, conceptId: carve.conceptId, roles, viewpoint: by,
        provenance: [lines[0] ?? `inferred: life_values_record for ${holder}`, ...lines.filter((line) => line.startsWith(DIVIDES_LINE) || line.startsWith(PART_LINE))] }));
    }
  }
  if (upsert.decomposition && !upsert.decomposition.length) delete upsert.decomposition;
  return { reason: input.reason, provenance: ['life_values_record'], upsert, ...(removed.size ? { remove: { decomposition: [...removed] } } : {}) };
}

// The time schedule and the coverage report are shared with the series of Cuts (coverage.mjs).
export { SCHEDULE_BLOCKS, timeSchedule } from './coverage.mjs';

// What the surface still lacks and where it contradicts itself. Never a refusal.
export function valuesReport(model, options = {}) {
  return valuesAccount(model, options).report;
}

// What the deepen check names first, for comparing one revision with the next.
export function deepenTop(model) {
  return valuesAccount(model).deepen.ranked[0]?.process ?? null;
}

// What the deepen and breadth checks name first, from one reading of the model, for comparing one revision with the next.
export function reportTops(model) {
  const { deepen, breadth, looseKey } = valuesAccount(model);
  return { deepen: deepen.ranked[0]?.process ?? null, breadth: breadthTop(breadth), loose: looseKey };
}

// The whole deepen check (deepen.mjs) of a model: every process with values and no parts, with its signals.
export function deepenOf(model) {
  return valuesAccount(model).deepen;
}

// The report, with the lines that keep this pass from being done and the coverage report they were judged with.
const clipText = (text, max) => { const value = String(text).replace(/\s+/gu, ' ').trim(); return value.length > max ? `${textStart(value, max - 1)}…` : value; };
function valuesAccount(model, { holder = null, focus = [], focusWindow = null, previousTop, previousBreadth, previousLoose } = {}) {
  const byHolder = valuesByHolder(model);
  // What the caller is shown about recording (what new values show, single dates, coarse stretches): one holder's
  // values when a holder is given, else every holder's.
  const valued = new Map();
  for (const [who, own] of byHolder) {
    if (holder && who !== holder) continue;
    for (const [id, m] of own) { const all = valued.get(id) ?? new Map(); for (const [t, point] of m) all.set(t, point); valued.set(id, all); }
  }
  // Whether this pass is done is judged on the model's one account, as the coverage report judges it: a process any
  // holder has valued is not empty, and its dates are every holder's dates.
  const accountTimes = new Map();
  for (const own of byHolder.values()) for (const [id, m] of own) { const times = accountTimes.get(id) ?? new Set(); for (const t of m.keys()) times.add(t); accountTimes.set(id, times); }
  const stated = (model.processes ?? []).filter((p) => ['scalar', 'category', 'regime'].includes(p.value_type?.kind));
  // A process a law computes from others has its state through the law, and one with dated claims through its
  // accounts, not through recorded points.
  const computed = new Set((model.dependencies ?? []).filter((d) => d.law_id).map((d) => d.target));
  const claimed = new Set((model.initial_claims ?? []).map((c) => c.subject));
  // A level reads its process over an Event's interval, so a process with one is not empty, though it has no dated value.
  const levelled = levelledProcesses(model);
  const stillEmpty = stated.filter((p) => !accountTimes.has(p.id) && !computed.has(p.id) && !claimed.has(p.id) && !levelled.has(p.id)).map((p) => p.id);
  // What the quick tools filed on their own (process-root.mjs). A process that sits under the whole only for now is
  // not one of its parts: the whole stays undivided until something is filed under it as a part.
  const defaults = filedByDefault(model.processes ?? [], model.decomposition ?? []);
  const children = new Map();
  for (const edge of model.decomposition ?? []) if (!defaults.underWhole(edge)) children.set(edge.parent, [...(children.get(edge.parent) ?? []), edge.child]);
  const contradictions = [], residuals = [], notCompared = [];
  const byId = new Map((model.processes ?? []).map((p) => [p.id, p]));
  for (const { parent, how, kids, who, time, p, expected, tolerance } of comparedTotals(model, byId, byHolder, notCompared)) {
    const over = how === 'sum' ? expected - p.value > tolerance : Math.abs(expected - p.value) > tolerance;
    if (over) contradictions.push({ process: parent.id, holder: who, time, value: p.value, [how]: Number(expected.toPrecision(6)), children: kids });
    else if (how === 'sum' && p.value - expected > tolerance) residuals.push({ process: parent.id, holder: who, time, unopened: Number((p.value - expected).toPrecision(6)) });
  }
  const points = [...valued.values()].reduce((n, m) => n + m.size, 0);

  // Where to go next, down the two trees. The tree of processes: processes never divided, highest first, so the world
  // opens from the top. The tree of time: the coarsest stretches, a gap between two dates measured against how far it
  // lies from the latest date (log time, with the model's median gap as its unit), and first of all a stretch where other
  // processes already hold dates inside it, so the world is filled where it is thinnest compared with itself.
  const parentOf = new Map((model.decomposition ?? []).map((edge) => [edge.child, edge.parent]));
  const depth = (id) => { let d = 0; for (let at = id; parentOf.has(at) && d < 64; at = parentOf.get(at)) d += 1; return d; };
  const label = (id) => byId.get(id)?.scale?.label ?? id;
  const undivided = stated.filter((p) => !(children.get(p.id) ?? []).length && valued.has(p.id))
    .map((p) => ({ process: p.id, label: label(p.id), depth: depth(p.id) })).sort((a, b) => a.depth - b.depth || a.process.localeCompare(b.process));
  const allTimes = [...new Set([...valued.values()].flatMap((m) => [...m.keys()]))].sort((a, b) => a - b);
  const latest = allTimes.at(-1) ?? 0;
  const spans = [];
  // A life's age has two dates, its birth and its end, and nothing between them to open.
  for (const [id, m] of valued) { if (isLife(byId.get(id))) continue; const t = [...m.keys()].sort((a, b) => a - b); for (let i = 1; i < t.length; i++) spans.push([id, t[i - 1], t[i]]); }
  const sortedGaps = spans.map(([, a, b]) => b - a).sort((a, b) => a - b);
  const unit = Math.max(sortedGaps[Math.floor(sortedGaps.length / 2)] ?? 1, 1e-9);
  // How many of the model's dates lie strictly between a and b. allTimes is sorted, so two binary searches find it;
  // counting them one by one for every gap took time growing with the square of the number of values.
  const firstWhere = (holds) => { let low = 0, high = allTimes.length; while (low < high) { const middle = (low + high) >> 1; if (holds(allTimes[middle])) high = middle; else low = middle + 1; } return low; };
  const inside = (a, b) => Math.max(0, firstWhere((t) => t >= b) - firstWhere((t) => t > a));
  const gaps = spans.map(([id, from, to]) => ({ process: id, label: label(id), from, to, finerElsewhere: inside(from, to),
    coarseness: Number(Math.log((latest - from + unit) / (latest - to + unit)).toPrecision(3)) }));
  const coarsest = gaps.sort((a, b) => b.finerElsewhere - a.finerElsewhere || b.coarseness - a.coarseness).slice(0, 10);
  // The model's own Events say where things happen. A process with no value across a stretch in which several of them
  // happen says nothing about what they changed: the stretches passing over the most Events, one per process. A process
  // about one Thing is held only to the Events of that Thing (in its life or taking part in them) and to Events that name
  // the process; a process about the world in general, to every Event. A person template's slow-process Events hold a
  // life's processes and are not happenings. Examples name the Events ranked most important first, then the shortest,
  // so a long era does not stand for its parts.
  const rankOf = importanceRanks(model.meaning_model);
  const happenings = worldEvents(model.meaning_model).filter((event) => Number.isFinite(event.interval?.start) && !/\.is\.[a-z_-]+$/u.test(event.id))
    .map((event) => ({ id: event.id, t: event.interval.start, rank: rankOf.get(event.id) ?? Infinity, span: (event.interval.end ?? event.interval.start) - event.interval.start,
      name: textStart(String(event.boundary ?? event.id).replace(/\s+/gu, ' '), 48), names: new Set([...(event.process_ids ?? []), ...(event.observation_process_ids ?? [])]) }))
    .sort((a, b) => a.rank - b.rank || a.span - b.span);
  const index = indexModel(model);
  const ownOf = new Map();
  const ownEvents = (subject) => {
    if (!ownOf.has(subject)) {
      const referent = index.referents.get(subject);
      const own = new Set(index.eventsOf.get(subject) ?? []);
      if (referent?.lifecycle_event_id) for (const id of eventDescendants(index, referent.lifecycle_event_id)) own.add(id);
      ownOf.set(subject, own);
    }
    return ownOf.get(subject);
  };
  const concerns = (id) => {
    const subject = byId.get(id)?.scale?.subject_referent_id;
    if (!subject || !index.referents.has(subject)) return () => true;
    const own = ownEvents(subject);
    return (event) => own.has(event.id) || event.names.has(id);
  };
  // How many of a sorted list fall strictly inside (a, b): two binary searches.
  const firstAbove = (times, x) => { let lo = 0, hi = times.length; while (lo < hi) { const mid = (lo + hi) >> 1; if (times[mid] <= x) lo = mid + 1; else hi = mid; } return lo; };
  const firstAtOrAbove = (times, x) => { let lo = 0, hi = times.length; while (lo < hi) { const mid = (lo + hi) >> 1; if (times[mid] < x) lo = mid + 1; else hi = mid; } return lo; };
  const between = (times, a, b) => Math.max(0, firstAtOrAbove(times, b) - firstAbove(times, a));
  const passedOver = [];
  for (const [id, times] of accountTimes) {
    // A life's age follows from its dates, so no Event leaves it without a value.
    if (isLife(byId.get(id))) continue;
    const relevant = concerns(id);
    const own = happenings.filter(relevant);
    const ownTimes = own.map((event) => event.t).sort((a, b) => a - b);
    const t = [...times].sort((a, b) => a - b); let widest = null;
    for (let i = 1; i < t.length; i += 1) {
      const count = between(ownTimes, t[i - 1], t[i]);
      if (count >= 3 && (!widest || count > widest.events)) widest = { process: id, label: label(id), from: t[i - 1], to: t[i], events: count };
    }
    if (widest) passedOver.push({ ...widest, examples: own.filter((event) => event.t > widest.from && event.t < widest.to).slice(0, 3).map((event) => event.name) });
  }
  passedOver.sort((a, b) => b.events - a.events || a.process.localeCompare(b.process));
  // What the values just recorded show: where a curve peaks or bottoms out, and where it changes most, measured against
  // its own range. Guesses taken together show what no single one could, and a shape nobody expected is a question.
  const shows = [];
  for (const id of new Set(focus)) {
    const points = [...(valued.get(id)?.values() ?? [])].filter((p) => Number.isFinite(p.value)).sort((a, b) => a.time - b.time);
    if (points.length < 3 || byId.get(id)?.value_type?.kind !== 'scalar') continue;
    const values = points.map((p) => p.value), range = maxOf(values) - minOf(values);
    if (!(range > 0)) continue;
    let steepest = null;
    for (let i = 1; i < points.length; i += 1) {
      const rise = points[i].value - points[i - 1].value;
      if (!steepest || Math.abs(rise) > Math.abs(steepest.rise)) steepest = { rise, from: points[i - 1], to: points[i] };
      if (i < points.length - 1) {
        const after = points[i + 1].value - points[i].value, turn = Math.min(Math.abs(rise), Math.abs(after)) / range;
        if (rise * after < 0 && turn >= 0.1) shows.push({ process: id, label: label(id), kind: rise > 0 ? 'peak' : 'trough', at: points[i].time, value: points[i].value, weight: turn });
      }
    }
    if (steepest) shows.push({ process: id, label: label(id), kind: steepest.rise > 0 ? 'rise' : 'fall', from: steepest.from.time, to: steepest.to.time,
      fromValue: steepest.from.value, toValue: steepest.to.value, weight: Math.abs(steepest.rise) / range });
  }
  shows.sort((a, b) => b.weight - a.weight);
  // Numbers that carry meaning and say nothing about it: a turn, a jump of a quarter of the process's range or more, or a
  // change of state, with no note on the value and no Event between it and the value before that names the process. A
  // value that only continues the line around it needs no note; explaining every date would be noise.
  const movedAt = new Map();
  for (const event of worldEvents(model.meaning_model)) {
    const t = event.interval?.start;
    if (!Number.isFinite(t)) continue;
    for (const id of new Set([...(event.process_ids ?? []), ...(event.observation_process_ids ?? [])])) movedAt.set(id, [...(movedAt.get(id) ?? []), t]);
  }
  const noted = (point) => typeof point?.note === 'string' && point.note.trim().length > 0;
  const unexplained = [];
  // Each holder's account by itself: where two accounts differ, nothing has moved in either.
  for (const [id, m] of [...byHolder].flatMap(([who, own]) => (holder && who !== holder ? [] : [...own]))) {
    const kind = byId.get(id)?.value_type?.kind;
    const points = [...m.values()].sort((a, b) => a.time - b.time);
    const eventBetween = (a, b) => (movedAt.get(id) ?? []).some((t) => t > a && t <= b);
    const range = kind === 'scalar' ? maxOf(points.map((x) => x.value)) - minOf(points.map((x) => x.value)) : 0;
    for (let i = 1; i < points.length; i += 1) {
      const [before, at] = [points[i - 1], points[i]];
      if (noted(at) || eventBetween(before.time, at.time)) continue;
      if (kind === 'scalar' && range > 0 && Number.isFinite(at.value) && Number.isFinite(before.value)) {
        const rise = at.value - before.value, after = i < points.length - 1 ? points[i + 1].value - at.value : 0;
        const turn = rise * after < 0 && Math.min(Math.abs(rise), Math.abs(after)) / range >= 0.1;
        if (turn || Math.abs(rise) / range >= 0.25) unexplained.push({ process: id, label: label(id), at: at.time, from: before.value, to: at.value, kind: turn ? 'turn' : 'jump', weight: Math.abs(rise) / range });
      } else if ((kind === 'category' || kind === 'regime') && at.state !== undefined && at.state !== before.state) {
        unexplained.push({ process: id, label: label(id), at: at.time, from: before.state, to: at.state, kind: 'change', weight: 1 });
      }
    }
  }
  unexplained.sort((a, b) => b.weight - a.weight || a.at - b.at);
  // A process that never says what its numbers mean: a scale or a set of states left at the default wording.
  const unmeant = stated.filter((process) => valued.has(process.id) && /: (?:a defined scale|one of \d+ states)$/u.test(String(process.scale?.semantic_role ?? '')));
  const describe = (item) => (item.kind === 'peak' || item.kind === 'trough'
    ? `${item.label} ${item.kind === 'peak' ? 'peaks' : 'bottoms out'} at ${item.at} (${item.value}) and turns`
    : `${item.label} ${item.kind === 'rise' ? 'rises' : 'falls'} most between ${item.from} and ${item.to} (${item.fromValue} to ${item.toValue})`);
  // A process with one date has a value but no line over time, and the viewer draws it only from its second date.
  const oneDate = [...valued].filter(([, m]) => m.size === 1).map(([id]) => id);
  // A world opens from one top. Many processes with nothing above them are a list, not a tree.
  const roots = stated.filter((p) => !parentOf.has(p.id)).map((p) => p.id);
  // The deepen check (deepen.mjs): of the processes with values and no parts, the one most worth examining for a carve,
  // by the Events that move it, its unexplained moves, how rough its values are and how high it sits; never blocking.
  const deepen = deepenCheck(model, { candidates: undivided, happenings, unexplained, valued });
  // Every division of a process into parts should rest on a recorded carve (carve-index.mjs): one line, never blocking.
  const carves = carveReport(model);
  const carveText = carveLine(carves);
  // Coverage in time, and done, are judged with the series of Cuts in one report.
  const coverage = coverageReport(model, { stillEmpty, passedOver, contradictions });
  // The review of areas (areas.mjs), and the stretch of work done since the modeler last asked itself
  // (work-stretch.mjs). A measure cannot say where a model is weak, so a pass the coverage report finds nothing missing
  // in is done only once every area of the review has been looked at in this round.
  let areas = null; let stretch = null;
  try { stretch = modelStretch(model); areas = areasReview(model, { round: stretch.round }); } catch { areas = null; stretch = null; }
  const reviewOpen = areas ? areas.unanswered.length + areas.earlier.length : 0;
  const done = coverage.done && !reviewOpen;
  const status = coverage.done && reviewOpen
    ? `By the coverage report's measure nothing is missing: every record fills the time schedule, no process is empty, none passes over the Events and no reading is left flat. This pass is not done yet: ${reviewOpen} area(s) of the review of areas ${reviewOpen === 1 ? 'has' : 'have'} not been looked at ${areas.earlier.length ? 'in this round' : 'yet'}${areas.due.length ? ', and what an earlier round left for a later one is due' : ''}. Look at each and write down what you found (life_breadth_record, candidate area:<key>; life_model_questions returns the review whole): a measure cannot say where the model is weak.`
    : coverage.status;
  // Once a stretch of work has been done, the next area leads the report, straight after where the pass stands, in
  // every reply until an area has been looked at; before that it is shown as the whole-tree review is, on the
  // revision after it, so a reply carries one of them at most. It counts what the model holds of the area and asks
  // what a count cannot show.
  const led = Boolean(stretch?.lead && areas?.next);
  let areasText = null;
  try {
    areasText = !areas ? null : led ? stretchLine(areas, stretch) : (previousTop === undefined || (model.revision?.number ?? 0) % 3 === 1) ? areasLine(areas) : null;
  } catch { areasText = null; }
  // What keeps this pass from being done besides the time schedule: contradictions, empty processes, passed-over Events.
  const resolveLine = contradictions.length ? `Resolve ${contradictions.length} contradiction(s) first: ${[contradictions.some((item) => item.sum !== undefined) ? 'parts that exceed the sum they belong to' : null, contradictions.some((item) => item.mean !== undefined) ? 'parts whose mean is not the whole they belong to' : null].filter(Boolean).join(', or ')}, beginning with ${label(contradictions[0].process)} at ${contradictions[0].time}${byHolder.size > 1 ? ` in the values held by ${contradictions[0].holder}` : ''}.` : null;
  const emptyLine = stillEmpty.length ? `Guess the state of ${stillEmpty.length} process(es) that have none, beginning with ${stillEmpty.slice(0, 3).map(label).join(', ')}.` : null;
  const passedLine = passedOver.length ? `${passedOver.length} process(es) pass over your own Events without a value, so they say nothing about what those Events changed: ${passedOver.slice(0, 3).map((g) => `${g.label} has none between ${g.from} and ${g.to}, where ${g.events} Events happen (${g.examples.join('; ')})`).join('. ')}. Give each process a value at the Events that change it, and between them where the record allows.` : null;
  const collisions = focus.length ? processCollisions(model, { processIds: focus, holder, from: focusWindow?.[0] ?? null, to: focusWindow?.[1] ?? null, limit: 2 }) : [];
  // Where people lack the least a life needs, the status says to fill those first; the line that says what the least
  // is and who lacks what comes straight after it, so the short form of a reply keeps it.
  const peopleLine = coverage.people?.incomplete ? coverage.next[1] : null;
  const next = [status, ...(led && areasText ? [areasText] : []), ...(peopleLine ? [peopleLine] : [])];
  if (shows.length || collisions.length) {
    const showsLead = shows.length ? `What your new values show: ${shows.slice(0, 3).map(describe).join('; ')}.` : '';
    const showsTail = ' Ask why each happens, check it against your Events and the patterns you expect, record what you learn as a note, and let it choose where to guess next: each guess you add is another test of the rest.';
    const collidingText = (items) => items.map((item) => clipText(item.what, 170)).join(' ');
    if (shows.length && !collisions.length) {
      next.push(`${showsLead}${showsTail}`);
    } else if (!shows.length) {
      next.push(`Numbers colliding in what you just recorded: ${collidingText(collisions)}`);
    } else {
      const twoWithTail = `${showsLead} Numbers colliding here: ${collidingText(collisions)}${showsTail}`;
      const oneWithTail = `${showsLead} Numbers colliding here: ${collidingText(collisions.slice(0, 1))}${showsTail}`;
      const one = `${showsLead} Numbers colliding here: ${collidingText(collisions.slice(0, 1))}`;
      next.push(twoWithTail.length <= 880 ? twoWithTail : oneWithTail.length <= 880 ? oneWithTail : one);
    }
  }
  if (unexplained.length || unmeant.length) {
    const parts = [unexplained.length ? `${unexplained.length} turn(s), jump(s) or change(s) of state say nothing about why, such as ${unexplained.slice(0, 3).map((u) => `${u.label} at ${u.at} (${u.from} to ${u.to})`).join('; ')}: give each of those values a note saying why (the point's note), or name the Event that moved it in that Event's process_ids` : null,
      unmeant.length ? `${unmeant.length} process(es) do not say what their numbers mean, such as ${unmeant.slice(0, 3).map((process) => label(process.id)).join(', ')}: say it in each one's meaning (process.meaning when you open one, its scale with life_model_revise after)` : null].filter(Boolean);
    next.push(`Explain the numbers that carry meaning. ${parts.join('. ')}. Values that only continue the line around them need no note.`);
  }
  if (resolveLine) next.push(resolveLine);
  if (emptyLine) next.push(emptyLine);
  const rootsLine = roots.length > 1 ? `${roots.length} processes have nothing above them, among them ${roots.slice(0, 5).map(label).join(', ')}. Open the whole they are parts of as one process with a measure of its own, open the dimensions of your carve under it, and file each of these under the dimension it belongs to (process {parent} in life_values_record).` : null;
  if (rootsLine) next.push(rootsLine);
  // What sits directly inside the whole only for now, filed there because no parent was named: the question is what
  // each is part of, and whether a whole between connects several of them. Shown when the list changes and every third
  // revision, as the deepen line is. An answer that they belong there (life_breadth_record, candidate tree:loose)
  // settles it until half as many again sit there, or two more, as an answer to the breadth check does.
  const loose = (model.decomposition ?? []).filter((edge) => defaults.underWhole(edge) && byId.has(edge.child)).map((edge) => edge.child);
  const looseKey = loose.join('\n');
  const looseShown = previousLoose === undefined || looseKey !== previousLoose || (model.revision?.number ?? 0) % 3 === 0;
  const settledAt = breadthAnswers(model).get(LOOSE_CANDIDATE)?.signals?.processes;
  const looseSettled = Number.isFinite(settledAt) && loose.length < Math.max(settledAt * 1.5, settledAt + 2);
  const looseLine = loose.length > 1 && looseShown && !looseSettled ? `${loose.length} processes sit directly inside ${label(defaults.root)} with nothing between, among them ${loose.slice(0, 5).map(label).join(', ')}. Ask what each is part of. File it under that process (process {parent} in life_values_record), or open the whole that connects several of them as one process with a measure of its own and file them under it. Where they belong directly inside ${label(defaults.root)}, record why with life_breadth_record (candidate "${LOOSE_CANDIDATE}", not_modeled), so it is not asked again until more sit there.` : null;
  if (looseLine) next.push(looseLine);
  // The deepen line is shown when what it names changes, and every third revision, so a question the agent is not
  // answering yet is not repeated with every write. Without a previous model to compare with, it is shown.
  const top = deepen.ranked[0]?.process ?? null;
  const deepenShown = previousTop === undefined || top !== previousTop || (model.revision?.number ?? 0) % 3 === 0;
  const deepenText = deepenShown ? deepenLine(deepen) : null;
  if (deepenText) next.push(deepenText);
  // The breadth check (breadth.mjs) asks the same of the whole model: is something changing that no process follows?
  // Shown on the same rule as the deepen line.
  const breadth = breadthCheck(model, { label });
  const breadthShown = previousBreadth === undefined || breadthTop(breadth) !== previousBreadth || (model.revision?.number ?? 0) % 3 === 0;
  const breadthText = breadthShown ? breadthLine(breadth) : null;
  if (breadthText) next.push(breadthText);
  // The whole-tree review (process-tree.mjs) asks for the tree to be read whole once it is large enough, and again when it
  // has grown by a quarter or fifty revisions have passed. Shown without a previous report to compare with and on every
  // third revision, so it is not repeated on every write.
  const review = treeReview(model);
  const treeText = review.due && (previousTop === undefined || (model.revision?.number ?? 0) % 3 === 0) ? treeReviewLine(review) : null;
  if (treeText) next.push(treeText);
  if (carveText) next.push(carveText);
  // The cause check asks why the most important thing that happened came about, where nothing in the model weighs
  // its causes (unweighedCauses in model-questions.mjs). Shown as the whole-tree review is.
  const unweighed = unweighedCauses(index)[0] ?? null;
  const causeText = unweighed && (previousTop === undefined || (model.revision?.number ?? 0) % 3 === 0) ? `Cause check: ${unweighed.text}` : null;
  if (causeText) next.push(causeText);
  // The review of areas, where it does not lead the report: one area at a time, while any has not been looked at in
  // this round.
  if (areasText && !led) next.push(areasText);
  if (oneDate.length) next.push(`Give a second date to ${oneDate.length} process(es) that have only one, so each shows as a line over time: ${oneDate.slice(0, 5).map(label).join(', ')}.`);
  next.push(...coverage.next.slice(peopleLine ? 2 : 1));
  if (passedLine) next.push(passedLine);
  const coarsestLine = coarsest.length && !coverage.schedule?.next ? `Open the coarsest stretches with dates inside them: ${coarsest.slice(0, 5).map((g) => `${g.label} ${g.from} to ${g.to}`).join('; ')}.` : null;
  if (coarsestLine) next.push(coarsestLine);
  // The lines that point down the two trees: what has nothing above it, what sits under the whole only for now, the
  // process most worth examining, what changes that no process follows, the tree read whole, the divisions with no
  // recorded carve, the Event whose causes nothing weighs, the next area of the review, and the coarsest stretches of
  // time. The report names them by their place in next, so the short form of a reply (lean-results.mjs) keeps them
  // whatever else it leaves out.
  const downLines = [rootsLine, looseLine, deepenText, breadthText, treeText, carveText, causeText, areasText, coarsestLine].filter(Boolean);
  const down = downLines.map((text) => next.indexOf(text)).filter((index) => index >= 0);
  // Where the review of areas leads the report, its place in next: the short form keeps it besides its first lines,
  // so it never takes the place of what the new values show.
  const leads = led && areasText ? next.indexOf(areasText) : -1;
  const report = { done, ...(coverage.people ? { people: coverage.people } : {}), processes: stated.length, valued: valued.size, points, stillEmpty: stillEmpty.slice(0, 50), stillEmptyCount: stillEmpty.length,
    contradictions: contradictions.slice(0, 50), contradictionCount: contradictions.length, residualCount: residuals.length, residuals: residuals.slice(0, 20),
    ...(notCompared.length ? { notCompared: notCompared.slice(0, 20) } : {}),
    ...(coverage.schedule ? { schedule: coverage.schedule } : {}), coverage: { tracks: coverage.tracks, holders: coverage.holders, flatCount: coverage.flatCount, steadyCount: coverage.steadyCount, ...(coverage.flat ? { flat: coverage.flat } : {}) },
    ...(shows.length ? { shows: shows.slice(0, 10).map(({ weight, ...item }) => item) } : {}),
    ...(collisions.length ? { colliding: collisions.map(({ kind, at, processes, eventIds, what }) => ({ kind, at, processes, eventIds, what })) } : {}),
    ...(unexplained.length ? { unexplained: unexplained.slice(0, 20).map(({ weight, ...item }) => item), unexplainedCount: unexplained.length } : {}), ...(unmeant.length ? { unmeantCount: unmeant.length } : {}),
    ...(passedOver.length ? { passedOver: passedOver.slice(0, 20), passedOverCount: passedOver.length } : {}), roots: roots.slice(0, 20), rootCount: roots.length, undivided: undivided.slice(0, 20), undividedCount: undivided.length,
    ...(deepen.ranked.length ? { deepen: deepen.ranked.slice(0, 10).map(({ depth: _depth, ...item }) => item) } : {}),
    ...(breadth.ranked.length ? { breadth: breadth.ranked.slice(0, 5), breadthCount: breadth.ranked.length } : {}),
    ...(breadth.considered.length ? { considered: breadth.considered.slice(0, 10), consideredCount: breadth.considered.length } : {}),
    tree: { processes: review.processes, levels: review.levels, due: review.due, ...(review.why ? { why: review.why } : {}), ...(review.last ? { lastRead: { processes: review.last.processes, revision: review.last.revision } } : {}) }, ...(deepen.keptWhole.length ? { keptWhole: deepen.keptWhole.slice(0, 20), keptWholeCount: deepen.keptWhole.length } : {}),
    ...(carves.uncarved.length ? { uncarved: carves.uncarved.slice(0, 20).map(({ depth: _depth, ...item }) => item), uncarvedCount: carves.uncarved.length } : {}),
    ...(carves.unopened.length ? { unopenedParts: carves.unopened.slice(0, 20), unopenedPartCount: carves.unopened.length } : {}),
    ...(carves.outside.length ? { untestedParts: carves.outside.slice(0, 20), untestedPartCount: carves.outside.length } : {}), ...(oneDate.length ? { oneDate: oneDate.slice(0, 50), oneDateCount: oneDate.length } : {}), coarsest, next, ...(down.length ? { down } : {}),
    ...(leads >= 0 ? { leads } : {}) };
  return { report, coverage, status, led, deepen, deepenText, breadth, breadthText, treeText, carveText, causeText, areasText, rootsLine, looseLine, looseKey, coarsestLine, blocking: [resolveLine, emptyLine, passedLine].filter(Boolean) };
}

// The checklist as the report words it now, every line shown: the questions that are answered by adding to the model,
// those about its tree of processes and the one about why. Each stretch of a text waits on them
// (checklist-hold.mjs). The coarsest stretches are left out: they ask for dates, not for an addition. `divide` are the
// lines of `tree` that ask where something can be divided: who lacks the least a life needs, the deepen check, the
// divisions with no recorded carve.
export function checklistLines(model) {
  const { rootsLine, looseLine, deepenText, breadthText, treeText, carveText, causeText, coverage } = valuesAccount(model);
  // Who lacks the least a life needs, in short: the report's own line says what the least is at full length. As in the
  // coverage report, the people check is named wherever a model holds people and holds work open only for a story.
  const people = coverage?.people;
  const peopleText = storyProfile() && people?.incomplete ? `People check: ${people.incomplete} of ${people.count} people lack the least a life needs, such as ${(people.gaps ?? []).slice(0, 2).map(personGapText).join(' and ')}.` : null;
  return { tree: [peopleText, deepenText, looseLine, rootsLine, breadthText, treeText, carveText].filter(Boolean), why: [causeText].filter(Boolean),
    divide: [peopleText, deepenText, carveText].filter(Boolean), people: [peopleText].filter(Boolean) };
}

// The coverage part of the report alone, for the series tool and the model's questions: whether this pass is done, how
// far the time schedule is filled, and every line that keeps it from being done, so done:false always says why.
export function coverageSummary(model, { previousTop, previousBreadth, previousLoose } = {}) {
  const { report, coverage, status, led, blocking, deepenText, breadthText, treeText, carveText, causeText, areasText, rootsLine, looseLine, coarsestLine } = valuesAccount(model, { previousTop, previousBreadth, previousLoose });
  const peopleLine = coverage.people?.incomplete ? coverage.next[1] : null;
  // Where it stands and what the people lack come first, as in the values report; then what keeps the pass from being
  // done, the lines down the two trees, and the rest of the coverage report.
  const next = [status, ...(led && areasText ? [areasText] : []), ...(peopleLine ? [peopleLine] : []), ...blocking, ...(rootsLine ? [rootsLine] : []), ...(looseLine ? [looseLine] : []), ...(deepenText ? [deepenText] : []), ...(breadthText ? [breadthText] : []),
    ...(treeText ? [treeText] : []), ...(carveText ? [carveText] : []), ...(causeText ? [causeText] : []), ...(areasText && !led ? [areasText] : []), ...coverage.next.slice(peopleLine ? 2 : 1), ...(coarsestLine ? [coarsestLine] : [])];
  const down = [rootsLine, looseLine, deepenText, breadthText, treeText, carveText, causeText, areasText, coarsestLine].filter(Boolean).map((text) => next.indexOf(text)).filter((index) => index >= 0);
  return { done: report.done, ...(report.schedule ? { schedule: report.schedule } : {}), tracks: coverage.tracks, holders: coverage.holders, flatCount: coverage.flatCount, steadyCount: coverage.steadyCount,
    ...(coverage.flat ? { flat: coverage.flat } : {}), ...(report.stillEmptyCount ? { stillEmptyCount: report.stillEmptyCount } : {}),
    ...(report.passedOverCount ? { passedOverCount: report.passedOverCount } : {}), ...(report.contradictionCount ? { contradictionCount: report.contradictionCount } : {}),
    ...(coverage.people ? { people: coverage.people } : {}),
    // Where people lack the least a life needs, the status says to fill those first; the line that says what the
    // least is and who lacks what comes straight after it, so the short form of a reply keeps it.
    next, ...(down.length ? { down } : {}), ...(led && areasText ? { leads: next.indexOf(areasText) } : {}) };
}
