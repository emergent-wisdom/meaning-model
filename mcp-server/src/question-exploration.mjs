// A small, traversable view of the records around one question. Every step has an explicit link.
// A division, filing a process in a group and specializing a kind answer different questions.
import { forecastMetadata } from './forecast-metadata.mjs';
import { FILED_FOR_NOW } from './process-root.mjs';
import { carvesOf, dividesWhole } from './carve-index.mjs';
import { textStart } from './paging.mjs';
import { PREMISE_MARK } from './model-lineage.mjs';

export const compact = (s, n) => {
  const text = String(s ?? '').replace(/\s+/gu, ' ').trim();
  return text.length <= n ? text : textStart(text, n - 1).trimEnd() + '…';
};
const unique = ids => [...new Set(ids)].sort();
const byId = (a, b) => a.id.localeCompare(b.id);
const named = record => ({ id: record.id, ...(record.label ? { label: compact(record.label, 100) } : {}) });
const unitOf = process => process?.unit ? { unit: process.unit } : {};

// Last two dated points in one account. Never interpolate from a later observation.
export function recentPoints(series, at) {
  let now, then;
  for (const point of series.points ?? []) {
    if (!Number.isFinite(point.time) || point.time > (at ?? Infinity)) continue;
    if (!now || now.time < point.time) {
      then = now;
      now = point;
    } else if (point.time < now.time && (!then || point.time > then.time)) then = point;
  }
  return { now, then };
}
export function reading(point) {
  const result = { at: point.time };
  for (const k of ['value', 'state', 'lower', 'upper', 'tag']) if (point[k] != null) result[k] = point[k];
  return result;
}

// A changed basis invites a review. It does not settle a prediction or merge anyone's accounts.
export function changedBasis(records, point, at) {
  if (!Number.isFinite(point?.at)) return null;
  const series = records.value_series.get(point.seriesId);
  const now = recentPoints(series, at).now;
  if (!now || now.time <= point.at) return null;
  const then = series.points.find(p => p.time === point.at);
  if (!then || ['value', 'state', 'lower', 'upper', 'tag'].every(k => then[k] === now[k])) return null;
  return { processId: series.process_id, holder: series.holder, ...unitOf(records.process.get(series.process_id)), then: reading(then), now: reading(now) };
}

function measure(records, id, at) {
  const process = records.process.get(id);
  const result = { ...named({ id, label: process.scale?.label }), ...unitOf(process) };
  const readings = [];
  for (const series of records.value_series.values()) {
    if (series.process_id !== id) continue;
    const point = recentPoints(series, at).now;
    if (point) readings.push({ holder: series.holder, ...reading(point) });
  }
  if (readings.length) {
    readings.sort((a, b) => b.at - a.at || a.holder.localeCompare(b.holder));
    result.readings = readings.slice(0, 3);
    if (readings.length > 3) result.otherReadings = readings.length - 3;
  }
  return result;
}

function processView(model, records, id, at) {
  const process = records.process.get(id);
  const edges = (model.decomposition ?? []).filter(e => !e.withdrawn && records.process.has(e.parent) && records.process.has(e.child));
  const result = measure(records, id, at);
  if (['sum', 'mean'].includes(process.scale?.aggregate)) result.aggregate = process.scale.aggregate;
  // Follow one path, preferring actual parts. Keep the alternative parents addressable.
  const seen = new Set([id]), within = [], alternatives = [];
  let child = id;
  while (within.length < 5) {
    const [first, ...others] = edges.filter(e => e.child === child && !seen.has(e.parent))
      .sort((a, b) => dividesWhole(b.kind) - dividesWhole(a.kind) || a.parent.localeCompare(b.parent) || a.kind.localeCompare(b.kind));
    if (!first) break;
    for (const e of others) if (alternatives.length < 3) alternatives.push({ child, parent: e.parent, kind: e.kind });
    within.push({ id: first.parent, kind: first.kind });
    child = first.parent;
    seen.add(child);
  }
  if (within.length) {
    if (dividesWhole(within[0].kind)) Object.assign(within[0], measure(records, within[0].id, at));
    result.within = within;
    const siblings = edges.filter(e => e.parent === within[0].id && e.kind === within[0].kind && !seen.has(e.child));
    if (within[0].kind !== FILED_FOR_NOW && siblings.length) result.alongside = unique(siblings.map(e => e.child)).slice(0, 4);
  }
  if (alternatives.length) result.otherParents = alternatives;
  const parts = edges.filter(e => e.parent === id && dividesWhole(e.kind) && !seen.has(e.child))
    .map(e => ({ id: e.child, kind: e.kind })).sort(byId);
  if (parts.length) result.parts = parts.slice(0, 4);
  const near = new Set([id, within[0]?.id]);
  const links = (model.dependencies ?? []).filter(e => !e.withdrawn && (near.has(e.source) || near.has(e.target))
    && records.process.has(e.source) && records.process.has(e.target))
    .sort((a, b) => Number(b.source === id || b.target === id) - Number(a.source === id || a.target === id)
      || a.source.localeCompare(b.source) || a.target.localeCompare(b.target) || a.kind.localeCompare(b.kind));
  if (links.length) result.dependencies = links.slice(0, 3).map(({ source, kind, target }) => ({ source, kind, target }));
  return result;
}

// Expose roles as roles. The same episode can figure in several readings with different viewpoints.
function casesOf(mm, records, at) {
  const cases = [];
  for (const r of mm.realizations ?? []) {
    if (r.withdrawn || !records.concept.has(r.concept_id) || (r.abstract_cut_id && !records.abstract_cut.has(r.abstract_cut_id))) continue;
    if (Object.values(r.process_roles ?? {}).some(id => !records.process.has(id))) continue;
    const roles = Object.entries(r.roles ?? {});
    if (roles.some(([, id]) => !records.event.has(id) || records.event.get(id).interval?.start > at)) continue;
    cases.push(r);
  }
  return cases.sort(byId);
}

function conceptView(mm, records, cases, id) {
  const concept = records.concept.get(id);
  const result = named(concept);
  if (concept.differentia?.length) result.differentia = concept.differentia.slice(0, 2).map(text => compact(text, 160));
  if (concept.boundary) result.boundary = compact(concept.boundary, 140);
  const relations = (mm.abstract_relations ?? []).filter(r => !r.withdrawn
    && records.concept.has(r.source_concept_id) && records.concept.has(r.target_concept_id));
  const links = relations.filter(r => r.kind === 'specialization');
  const broader = unique(links.filter(r => r.target_concept_id === id).map(r => r.source_concept_id)).slice(0, 3);
  if (broader.length) {
    result.broaderKinds = broader;
    const other = links.filter(r => broader.includes(r.source_concept_id) && r.target_concept_id !== id);
    if (other.length) result.otherKinds = unique(other.map(r => r.target_concept_id)).slice(0, 4);
  }
  const narrower = links.filter(r => r.source_concept_id === id);
  if (narrower.length) result.narrowerKinds = unique(narrower.map(r => r.target_concept_id)).slice(0, 4);
  const opposite = relations.filter(r => r.kind === 'opposition' && [r.source_concept_id, r.target_concept_id].includes(id));
  if (opposite.length) result.opposed = unique(opposite.map(r => r.source_concept_id === id ? r.target_concept_id : r.source_concept_id)).slice(0, 2);
  const cuts = [...records.abstract_cut.values()].filter(c => c.parent_concept_id === id).sort(byId);
  const wholes = [...records.abstract_cut.values()].filter(c => records.concept.has(c.parent_concept_id) && c.child_concept_ids.includes(id)).sort(byId);
  if (wholes.length) result.partOf = wholes.slice(0, 3).map(c => ({ conceptId: c.parent_concept_id, cutId: c.id }));
  if (cuts.length) result.carves = cuts.slice(0, 2).map(c => ({ id: c.id, lens: compact(c.lens, 100),
    parts: c.child_concept_ids.filter(part => records.concept.has(part)).slice(0, 6) }));
  const own = cases.filter(r => r.concept_id === id);
  const definitions = own.filter(r => r.purpose === 'define').map(r => r.id);
  if (definitions.length) result.definitions = definitions.slice(0, 3);
  const examples = [];
  for (const r of own) {
    if (r.purpose !== 'describe') continue;
    const roles = Object.keys(r.roles ?? {}).sort();
    const role = ['episode', 'instance'].find(k => roles.includes(k)) ?? roles[0];
    if (!role) continue;
    const eventId = r.roles[role];
    const start = records.event.get(eventId).interval?.start;
    examples.push({ eventId, role, realizationId: r.id, ...(Number.isFinite(start) ? { start } : {}),
      ...(r.viewpoint ? { viewpoint: r.viewpoint } : {}), ...(r.degree != null ? { degree: r.degree } : {}) });
  }
  if (examples.length) result.examples = examples.sort((a, b) => (b.start ?? -Infinity) - (a.start ?? -Infinity)).slice(0, 3);
  return result;
}

// A distribution is indivisible for access purposes. Dropping one answer would still disclose its weight.
export function visibleCuts(mm, records, at) {
  const visible = new Map();
  const eventSeen = id => records.event.has(id) && !(records.event.get(id).interval?.start > (at ?? Infinity));
  for (const cut of mm.normalized_cuts ?? []) {
    if (cut.withdrawn || !eventSeen(cut.parent_event_id)) continue;
    if (Number.isFinite(at) && forecastMetadata(cut).binding?.cutoff > at) continue;
    if (cut.answers?.some(({ refers_to: ref }) => ref && (
      (ref.kind === 'process' && !records.process.has(ref.process_id)) || (ref.kind === 'referent' && !records.referent.has(ref.referent_id))
      || (ref.kind === 'event' && !eventSeen(ref.event_id))))) continue;
    visible.set(cut.id, cut);
  }
  for (const cut of visible.values()) {
    if (!cut.conditioning) continue;
    const visited = new Set([cut.id]);
    for (let parent = cut.conditioning; parent; parent = visible.get(parent.cut_id).conditioning) {
      if (!visible.has(parent.cut_id) || visited.has(parent.cut_id)) { visible.delete(cut.id); break; }
      visited.add(parent.cut_id);
    }
  }
  return visible;
}

function cutView(records, cut, at) {
  const start = records.event.get(cut.parent_event_id).interval?.start;
  const result = { id: cut.id, eventId: cut.parent_event_id, ...(Number.isFinite(start) ? { at: start } : {}),
    question: compact(cut.question, 180), unit: cut.unit };
  // Large distributions must be opened whole. Never display a truncated set as if it were the distribution.
  if (cut.answers.length <= 8 && JSON.stringify(cut.answers).length <= 1200) result.answers = cut.answers;
  else result.answerCount = cut.answers.length;
  if (cut.conditioning) result.conditioning = cut.conditioning;
  const { binding, problem } = forecastMetadata(cut);
  if (binding && !problem) result.forecast = { cutoff: binding.cutoff, window: binding.window, settledBy: compact(binding.settledBy, 120) };
  // A hypothetical branch takes one answer as its premise. That is assumed there; nothing has been observed.
  const outcomes = [], premises = [];
  for (const e of records.model.meaning_model.event_relations ?? []) {
    if (e.kind !== 'realizes_forecast' || e.withdrawn || e.forecast_answer?.cut_id !== cut.id || e.source_event_id !== cut.parent_event_id) continue;
    const interval = records.event.get(e.target_event_id)?.interval;
    const when = interval?.end ?? interval?.start;
    const answer = e.forecast_answer.answer_key;
    if (Number.isFinite(when) && when <= (at ?? Infinity) && cut.answers.some(a => a.key === answer)) {
      ((e.provenance ?? []).includes(PREMISE_MARK) ? premises : outcomes).push({ eventId: e.target_event_id, answer, at: when });
    }
  }
  if (outcomes.length === 1) result.outcome = outcomes[0];
  else if (!outcomes.length && premises.length === 1) result.assumed = premises[0];
  return result;
}

// Only a recorded pairing crosses from a process to its abstract concept. A shared name is insufficient.
// Prefer a whole's own carve. If two concepts compete, leave the choice to the caller.
function pairing(model, records, cases, processId, conceptId) {
  const links = [];
  function add(p, c, whole) {
    if (!records.process.has(p) || !records.concept.has(c)) return;
    if (p === processId || c === conceptId) links.push({ processId: p, conceptId: c, whole });
  }
  for (const carve of carvesOf(model)) {
    const cut = records.abstract_cut.get(carve.cutId);
    if (!cut || !records.concept.has(cut.parent_concept_id)) continue;
    add(carve.process, carve.conceptId, true);
    for (const part of carve.parts) if (cut.child_concept_ids.includes(part.conceptId)) add(part.processId, part.conceptId, false);
  }
  for (const r of cases) {
    if (!r.process_roles) continue;
    add(r.process_roles.whole, r.concept_id, true);
    const cut = records.abstract_cut.get(r.abstract_cut_id);
    for (const part of cut?.child_concept_ids ?? []) add(r.process_roles[part], part, false);
  }
  const whole = links.filter(link => link.whole);
  const candidates = whole.length ? whole : links;
  if (candidates.length && candidates.every(c => c.processId === candidates[0].processId && c.conceptId === candidates[0].conceptId)) return candidates[0];
}

export function explore(model, records, { at, processId, conceptId, eventId, cutId }) {
  const mm = model.meaning_model ?? {};
  if (!cutId && (processId || eventId)) {
    const linked = [...records.normalized_cut.values()].filter(c => c.parent_event_id === eventId
      || (processId && c.answers.some(a => a.refers_to?.process_id === processId)));
    if (linked.length === 1) cutId = linked[0].id;
  }
  const cut = cutId && cutView(records, records.normalized_cut.get(cutId), at);
  const event = records.event.get(eventId ?? cut?.eventId);
  processId ??= [...(event?.process_ids ?? []), ...(event?.observation_process_ids ?? [])].find(id => records.process.has(id));
  if (!processId && !conceptId && !event && !cut) return;
  const cases = casesOf(mm, records, at ?? Infinity);
  if (!conceptId && event) conceptId = cases.find(r => r.purpose === 'describe' && Object.values(r.roles ?? {}).includes(event.id))?.concept_id;
  if (Boolean(conceptId) !== Boolean(processId)) {
    const linked = pairing(model, records, cases, processId, conceptId);
    processId ??= linked?.processId;
    conceptId ??= linked?.conceptId;
  }
  const process = processId && processView(model, records, processId, at);
  const concept = conceptId && conceptView(mm, records, cases, conceptId);
  if (!concept && !process && !cut) return;
  let ask = 'What larger process constrains this one, and what change here could reach it? Follow the part or competing explanation that would change the answer.';
  const parent = process?.within?.[0];
  if (parent) {
    const here = compact(process.label ?? process.id, 65), wider = compact(parent.label ?? parent.id, 65);
    if (dividesWhole(parent.kind)) ask = 'What change in ' + here + ' would affect ' + wider + ', and what could flow back? Check a part that could move independently.';
    else if (parent.kind === 'semantic_subtype') ask = 'Which properties of ' + here + ' hold across ' + wider + '? Try another kind and a counterexample.';
    else if (parent.kind === FILED_FOR_NOW) ask = here + ' is grouped under ' + wider + '. Which intermediate process, if any, could explain a change here?';
  }
  if (concept) ask = 'Which distinction survives a different case? Look for a boundary case that would change the concept. Keep kinds separate from parts.';
  if (cut) ask = 'Which alternative or missing share would change the decision? Compare new evidence with the original weights. Record any new estimate separately.';
  if (cut?.outcome) ask = 'What did the outcome test? Compare the original alternatives and a rival account. What should change next time?';
  return { ...(process ? { process } : {}), ...(concept ? { concept } : {}), ...(cut ? { cut } : {}), ask };
}
