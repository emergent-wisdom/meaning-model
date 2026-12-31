// A read-only second look at a frozen definition. A stale copy, two different estimates and a
// deliberate initial condition can look the same in a single snapshot. Never infer a repair here.
import { copiedStart, startingBand } from './copied-start.mjs';
import { ARITHMETIC_FLOOR, comparedTotals, valuesByHolder } from './value-totals.mjs';
import { stringifyJson } from './exact-json.mjs';

export const CHECKS = Object.freeze(['all', 'starts', 'totals', 'lifetimes', 'causes', 'cuts', 'references']);
const EPS = 1e-8;
const finite = Number.isFinite;
const span = (i) => finite(i?.start) && finite(i?.end) && i.start <= i.end;
const inside = (a, b) => a.start >= b.start - EPS && a.end <= b.end + EPS;
export const disjoint = (a, b) => span(a) && span(b) && (a.start > b.end + EPS || b.start > a.end + EPS);
const someIds = (ids) => ({ count: ids.length, ids: ids.slice(0, 8) });

// Direct, typed links only. Text and references in a separately stored graph need their own review.
function references(model, id) {
  const z = model.meaning_model ?? {};
  const ids = (rows, match) => someIds((rows ?? []).filter(match).map((r) => r.id));
  return {
    dependencies: ids(model.dependencies, (d) => d.source === id || d.target === id),
    decomposition: ids(model.decomposition, (d) => d.parent === id || d.child === id),
    claims: ids(model.initial_claims, (c) => c.subject === id),
    series: ids(model.value_series, (s) => s.process_id === id),
    events: ids(z.events, (e) => e.process_ids?.includes(id) || e.observation_process_ids?.includes(id) || e.levels?.some((l) => l.process_id === id)),
  };
}

function checkStarts(model, accounts, add, start) {
  const totals = { marked: 0, matched: 0, unresolved: 0, legacy: 0, value: 0, tag: 0, band: 0, bandOnly: 0, unknownToIntervalOnly: 0 };
  const lookup = new Map();
  for (const series of model.value_series ?? []) {
    if (!lookup.has(series.process_id)) lookup.set(series.process_id, new Map());
    const owners = lookup.get(series.process_id);
    owners.set(series.holder, owners.has(series.holder) ? null : series);
  }
  let preview;
  for (const p of model.processes) {
    const origin = copiedStart(p);
    if (!origin) {
      if (p.id === start) preview = { id: start, unresolved: 'no copy marker' };
      continue;
    }
    totals.marked++;
    const { holder, time, tag, legacy } = origin;
    const series = lookup.get(p.id)?.get(holder);
    const q = accounts.get(holder)?.get(p.id)?.get(time);
    const unresolved = origin.unresolved ?? (!series ? 'missing or ambiguous series'
      : !q || series.points.filter((pt) => pt.time === time).length !== 1 ? 'missing or ambiguous exact date' : null);
    if (unresolved) {
      totals.unresolved++;
      const detail = { id: p.id, holder, time, unresolved };
      add('starts', 'unknown', 'origin', detail);
      if (p.id === start) preview = detail;
      continue;
    }
    totals.matched++;
    if (legacy) totals.legacy++;
    const band = startingBand(q);
    const current = { value: p.initial_value?.value, tag, uncertainty: p.uncertainty };
    const dated = { value: q.state ?? q.value, tag: q.tag, uncertainty: band };
    const differences = [];
    if (current.value !== dated.value) differences.push('value');
    if (tag !== q.tag) differences.push('tag');
    if (Object.entries(band).some(([k, v]) => current.uncertainty?.[k] !== v)) {
      if (!differences.length) {
        totals.bandOnly++;
        if (current.uncertainty?.kind === 'unknown' && band.kind === 'interval') totals.unknownToIntervalOnly++;
      }
      differences.push('band');
    }
    for (const field of differences) totals[field]++;
    const detail = { id: p.id, holder, time, series: series.id, legacy, differences, current, dated };
    if (differences.length) add('starts', 'review', 'different-start', detail);
    if (p.id === start) preview = { ...detail, unit: p.unit ?? null, references: references(model, start),
      guidance: 'Compare the copy with its exact source from creation onward. Check independent overrides, bounds, and linked text before editing a copy. The tag belongs to the copy marker. Up to eight IDs per reference group.' };
  }
  if (start && !preview) throw new Error('No process with that exact id in this model.');
  return { totals, preview };
}

function checkTotals(model, processes, accounts, add) {
  const counts = { complete: 0, withinTolerance: 0, withInterval: 0, insideInterval: 0, outsideInterval: 0, withoutInterval: 0,
    outsideWithinFloor: 0, arithmeticFloor: ARITHMETIC_FLOOR, unresolvedDates: 0, singlePart: 0, omittedEdges: 0, signedGroups: 0, signedComparisons: 0 };
  const excluded = [];
  const skipped = (_id, _who, _time, children) => { if (children >= 2) counts.unresolvedDates++; };
  for (const { parent, kids, how, who, time, p, expected, tolerance, signed } of comparedTotals(model, processes, accounts, excluded, { skipped, includeSigned: true })) {
    if (kids.length < 2) { counts.singlePart++; continue; }
    const identity = { id: parent.id, holder: who, time, aggregate: how, signed, children: someIds(kids) };
    if (![expected, p.value, tolerance].every(finite)) {
      add('totals', 'unknown', 'non-finite-total', identity);
      continue;
    }
    counts.complete++;
    if (signed) counts.signedComparisons++;
    const withinTolerance = Math.abs(expected - p.value) <= tolerance;
    if (withinTolerance) counts.withinTolerance++;
    const bounded = finite(p.lower) && finite(p.upper);
    const distanceOutside = bounded ? Math.max(0, p.lower - expected, expected - p.upper) : null;
    const inBand = bounded ? distanceOutside === 0 : null;
    if (bounded) {
      counts.withInterval++;
      counts[inBand ? 'insideInterval' : 'outsideInterval']++;
      if (!inBand && distanceOutside <= ARITHMETIC_FLOOR) counts.outsideWithinFloor++;
    } else counts.withoutInterval++;
    if (!withinTolerance || inBand === false) {
      const reason = withinTolerance ? 'outside-interval' : how === 'sum' && (signed || expected < p.value) ? 'possible-remainder' : 'outside-tolerance';
      add('totals', 'review', reason, { ...identity, value: p.value, expected, tolerance, withinTolerance, inBand, distanceOutside, lower: p.lower, upper: p.upper });
    }
  }
  for (const row of excluded) counts[row.child === undefined ? 'signedGroups' : 'omittedEdges']++;
  return counts;
}

// Participant labels may be free text. Only compare an exact referent. Prefer the typed binding over
// the same role label on the same event. An undated role may have lasted for only a moment.
function checkLifetimes(z, events, people, add) {
  const counts = { referents: people.size, noLifeLink: 0, roles: 0, dated: 0, within: 0, apart: 0, touching: 0,
    partial: 0, undatedOverlap: 0, unknown: 0, outsideEvent: 0, skippedLabels: 0 };
  for (const t of people.values()) {
    if (!t.lifecycle_event_id) counts.noLifeLink++;
    else if (!events.has(t.lifecycle_event_id)) add('references', 'invalid', 'missing-life', { id: t.id, event: t.lifecycle_event_id });
  }
  const seen = new Set(), typed = new Set();
  function compare(event, role, who, dates, binding) {
    const person = people.get(who);
    if (!person || event.id === person.lifecycle_event_id) return;
    const key = JSON.stringify([event.id, role, who]);
    if (binding) typed.add(key);
    else if (typed.has(key)) return;
    const point = JSON.stringify([key, dates?.start, dates?.end]);
    if (seen.has(point)) return;
    seen.add(point);
    counts.roles++;
    if (dates) counts.dated++;
    const life = person.lifecycle_event_id ? events.get(person.lifecycle_event_id)?.interval : person.interval;
    const when = dates ?? event.interval;
    const detail = { id: event.id, role, referent: who, binding, dated: !!dates, when, recordedSpan: life, life: person.lifecycle_event_id };
    const outsideEvent = !!dates && span(dates) && span(event.interval) && !inside(dates, event.interval);
    if (outsideEvent) counts.outsideEvent++;
    let reason = 'within';
    if (!span(life) || !span(when)) reason = 'unknown';
    else if (!inside(when, life)) {
      if (disjoint(when, life)) reason = 'apart';
      else if (Math.abs(when.end - life.start) <= EPS || Math.abs(when.start - life.end) <= EPS) reason = 'touching';
      else reason = dates ? 'partial' : 'undatedOverlap';
    }
    counts[reason]++;
    if (reason !== 'within' || outsideEvent) {
      const review = outsideEvent || reason === 'apart' || reason === 'partial';
      add('lifetimes', review ? 'review' : 'unknown', outsideEvent ? 'outside-event' : reason, { ...detail, relationToSpan: reason });
    }
  }
  for (const b of z.event_referent_bindings ?? []) {
    const id = b.target?.event_id;
    if (!people.has(b.referent_id) || (id && !events.has(id))) {
      add('references', 'invalid', 'broken-binding', { id: b.id, event: id, referent: b.referent_id });
    } else if (id) compare(events.get(id), b.role, b.referent_id, b.interval, b.id);
  }
  for (const e of events.values()) for (const [role, who] of Object.entries(e.participants ?? {})) {
    if (people.has(who)) compare(e, role, who);
    else counts.skippedLabels++;
  }
  return counts;
}

function checkLinks(z, events, relations, questions, add) {
  const counts = { dated: 0, undated: 0, backward: 0, assessments: 0, outsideParent: 0 };
  const attached = new Map();
  for (const q of questions.values()) if (!events.has(q.outcome_event_id)) {
    add('references', 'invalid', 'missing-outcome', { id: q.id, event: q.outcome_event_id });
  }
  for (const a of z.cause_assessments ?? []) {
    const r = relations.get(a.relation_id), q = questions.get(a.question_id);
    counts.assessments++;
    if (!r || !q || r.target_event_id !== q.outcome_event_id) {
      add('references', 'invalid', 'assessment-target', { id: a.id, question: a.question_id, relation: a.relation_id });
    }
    if (!attached.has(a.relation_id)) attached.set(a.relation_id, []);
    attached.get(a.relation_id).push({ assessment: a.id, question: a.question_id });
  }
  for (const r of relations.values()) {
    const source = events.get(r.source_event_id), target = events.get(r.target_event_id);
    const row = { id: r.id, kind: r.kind, source: r.source_event_id, target: r.target_event_id };
    if (!source || !target) { add('references', 'invalid', 'missing-event', row); continue; }
    const a = source.interval, b = target.interval;
    if (r.kind === 'contains' && span(a) && span(b) && !inside(b, a)) {
      counts.outsideParent++;
      add('references', 'review', 'outside-parent', { ...row, parent: a, child: b });
    }
    if (!['causes', 'enables', 'constrains', 'prevents'].includes(r.kind)) continue;
    if (!span(a) || !span(b)) { counts.undated++; continue; }
    counts.dated++;
    if (a.start > b.end + EPS) {
      const linked = attached.get(r.id) ?? [];
      counts.backward++;
      add('causes', 'review', 'source-after-target', { ...row, start: a.start, end: b.end, assessments: linked.slice(0, 8), assessmentCount: linked.length });
    }
  }
  return counts;
}

function checkCuts(cuts, events, relations, add) {
  const counts = { total: cuts.size, invalid: 0, resolutionLinks: 0, resolvedCuts: 0, sharedOutcomes: 0 };
  // A Cut can have only one conditioning parent. Flag the cycle itself, leaving its descendants out.
  const visited = new Set(), cyclic = new Set();
  for (const id of cuts.keys()) {
    if (visited.has(id)) continue;
    const path = new Set();
    let at = id;
    while (cuts.has(at) && !visited.has(at)) {
      visited.add(at);
      path.add(at);
      at = cuts.get(at).conditioning?.cut_id;
    }
    while (path.delete(at)) {
      cyclic.add(at);
      at = cuts.get(at).conditioning.cut_id;
    }
  }
  const answers = (c, a) => c?.answers?.some((x) => x.key === a?.answer_key);
  for (const c of cuts.values()) {
    const problems = [];
    if (!events.has(c.parent_event_id)) problems.push('missing parent');
    const list = c.answers ?? [], keys = new Set(list.map((a) => a.key));
    if (keys.size !== list.length) problems.push('duplicate answer');
    if (!keys.has('remainder')) problems.push('missing remainder');
    const total = list.reduce((sum, a) => sum + a.weight, 0);
    if (list.some((a) => !finite(a.weight) || a.weight < 0) || !finite(total) || Math.abs(total - 1) > 1e-9) problems.push('invalid weights');
    if (c.conditioning) {
      const parent = cuts.get(c.conditioning.cut_id);
      if (cyclic.has(c.id)) problems.push('cyclic conditioning');
      if (!answers(parent, c.conditioning) || (!c.withdrawn && parent.withdrawn)) problems.push('unavailable condition');
    }
    if (!problems.length) continue;
    counts.invalid++;
    add('cuts', 'invalid', 'cut', { id: c.id, parent: c.parent_event_id, total, problems });
  }
  const outcomes = new Map(), resolved = new Set();
  for (const r of relations.values()) {
    if (r.kind !== 'realizes_forecast') continue;
    counts.resolutionLinks++;
    const a = r.forecast_answer, c = cuts.get(a?.cut_id);
    if (!answers(c, a) || c.parent_event_id !== r.source_event_id || !events.has(r.target_event_id) || !events.has(r.source_event_id)) {
      add('cuts', 'invalid', 'missing-forecast-answer', { id: r.id, cut: a?.cut_id, answer: a?.answer_key });
      continue;
    }
    if (resolved.has(c.id)) add('cuts', 'review', 'multiple-resolutions', { id: r.id, cut: c.id });
    resolved.add(c.id);
    if (!outcomes.has(r.target_event_id)) outcomes.set(r.target_event_id, new Set());
    outcomes.get(r.target_event_id).add(c.id);
  }
  counts.resolvedCuts = resolved.size;
  counts.sharedOutcomes = [...outcomes.values()].filter((ids) => ids.size > 1).length;
  return counts;
}

// The same result is used by the local file command and model inspection. Offset counts findings,
// not input records. Keep totals across all pages, including when a section is empty.
export function checkModel(model, { modelHash, graphHash, section = 'all', start, offset = 0, limit = 30, history } = {}) {
  const validSections = history ? [...CHECKS, 'history'] : CHECKS;
  if (!validSections.includes(section)) throw new Error('Unknown or unavailable check section. History requires a construction file.');
  if (!Number.isSafeInteger(offset) || offset < 0 || !Number.isInteger(limit) || limit < 1 || limit > 200) throw new Error('Use a nonnegative offset and a limit of 1 to 200.');
  if (model?.schema !== 'life-sim-rust-model/v1' || !Array.isArray(model.processes) || !model.processes.length) {
    throw new Error('Expected a typed model definition with processes.');
  }
  const findings = [], counts = { invalid: 0, review: 0, unknown: 0 };
  let total = 0, room = 60000, full = false;
  function add(area, status, reason, detail) {
    counts[status]++;
    if (section !== 'all' && section !== area) return;
    if (total++ < offset || findings.length === limit || full) return;
    const row = { section: area, status, reason, ...detail };
    room -= stringifyJson(row, null, 2).length;
    if (room < 0) {
      if (!findings.length) throw new Error('A single finding exceeds the response limit.');
      full = true;
    } else findings.push(row);
  }
  function index(collection, rows = []) {
    const byId = new Map();
    for (const row of rows) {
      if (typeof row?.id !== 'string' || !row.id || byId.has(row.id)) throw new Error('Missing or duplicate id in ' + collection + '. A check needs an unambiguous definition.');
      byId.set(row.id, row);
    }
    return byId;
  }
  const z = model.meaning_model ?? {};
  const processes = index('processes', model.processes);
  const events = index('events', z.events), people = index('referents', z.referents);
  const relations = index('event_relations', z.event_relations), questions = index('cause_questions', z.cause_questions);
  const cuts = index('normalized_cuts', z.normalized_cuts);
  const series = index('value_series', model.value_series);
  const accounts = valuesByHolder(model);
  const seen = new Set();
  for (const s of series.values()) {
    const key = JSON.stringify([s.process_id, s.holder]);
    if (seen.has(key) || !processes.has(s.process_id) || new Set(s.points.map((q) => q.time)).size !== s.points.length) {
      throw new Error('Missing process, duplicate series or duplicate date in ' + s.id + '. Resolve the ambiguous input before comparing totals.');
    }
    seen.add(key);
    for (const p of s.points) {
      if (!finite(p.time) || (!finite(p.value) && typeof p.state !== 'string')) throw new Error('Invalid dated point in ' + s.id + '.');
      if ((p.lower != null && (!finite(p.lower) || p.value < p.lower)) || (p.upper != null && (!finite(p.upper) || p.value > p.upper))) {
        add('references', 'invalid', 'point-outside-band', { id: s.id, time: p.time });
      }
    }
  }
  for (const d of model.decomposition ?? []) if (!processes.has(d.parent) || !processes.has(d.child)) {
    add('references', 'invalid', 'broken-decomposition', { id: d.id, parent: d.parent, child: d.child });
  }
  for (const d of model.dependencies ?? []) if (!processes.has(d.source) || !processes.has(d.target)) {
    add('references', 'invalid', 'broken-dependency', { id: d.id, source: d.source, target: d.target });
  }
  for (const e of events.values()) {
    if (e.interval && !span(e.interval)) add('references', 'invalid', 'invalid-interval', { id: e.id });
    const referenced = new Set([...(e.process_ids ?? []), ...(e.observation_process_ids ?? []), ...(e.levels ?? []).map((p) => p.process_id)]);
    for (const id of referenced) if (!processes.has(id)) add('references', 'invalid', 'missing-process', { id: e.id, process: id });
  }
  const starts = checkStarts(model, accounts, add, start);
  const summary = {
    starts: starts.totals,
    causes: checkLinks(z, events, relations, questions, add),
    lifetimes: checkLifetimes(z, events, people, add),
    cuts: checkCuts(cuts, events, relations, add),
    totals: checkTotals(model, processes, accounts, add),
  };
  if (history) {
    summary.history = history.summary;
    for (const row of history.findings) add('history', 'review', row.reason, row);
    if (starts.preview) starts.preview.history = history.trace;
  }
  const next = offset + findings.length;
  return { schema: 'meaning-model-check/v1', modelHash, graphHash, modelId: model.id, revision: model.revision?.number,
    scope: 'Read-only checks on selected records. Differences may be intentional. A recorded span can end at a reporting cutoff. Agreement tests arithmetic only. Review sources and history separately.',
    summary, counts, preview: starts.preview, section, offset, total, nextOffset: next < total ? next : null, findings };
}
