// An invitation to look beyond the current subject, never a new fact or a condition for continuing.
// Work from the already scoped model. A lead has to survive a fresh read of the same evidence.
import { activeAt } from './construction-record.mjs';
import { dividesWhole } from './carve-index.mjs';
import { contextKindOf, displayName, indexModel } from './model-questions.mjs';
import { isLife } from './process-root.mjs';
import { compact, reading, recentPoints } from './question-exploration.mjs';
import { isSeriesReadingEvent } from './series-mark.mjs';

function histories(records, at) {
  const byProcess = new Map();
  for (const series of records.value_series.values()) {
    const process = records.process.get(series.process_id);
    if (!process || isLife(process) || process.update_mode === 'static' || series.withdrawn) continue;
    const { now, then } = recentPoints(series, at);
    if (!now) continue;
    // A closed subject may still affect a live one. Do not ask for its current state.
    const subject = records.referent.get(process.scale?.subject_referent_id);
    const life = subject?.interval ? subject : records.event.get(subject?.lifecycle_event_id);
    if (life?.interval?.start > at) continue;
    const ended = Number.isFinite(at) && life?.interval && !activeAt(life, at);
    const { holder } = series;
    if (!byProcess.has(process.id)) byProcess.set(process.id, new Map());
    byProcess.get(process.id).set(holder, { process, holder, then, now, ended });
  }
  return byProcess;
}

function account({ process, holder }) {
  const { id, unit, scale } = process;
  return { id, ...(scale?.label ? { label: compact(scale.label, 100) } : {}), ...(unit ? { unit } : {}), holder };
}
const check = row => ({ ...account(row), last: reading(row.now) });
const change = row => ({ ...account(row), then: reading(row.then), now: reading(row.now) });
const changed = ({ then, now, coveredUntil }) => then && !(coveredUntil > now.time)
  && (then.value ?? then.state) !== (now.value ?? now.state);
const byId = (a, b) => a.process.id.localeCompare(b.process.id) || a.holder.localeCompare(b.holder);

const words = text => new Set(text?.normalize('NFC').toLowerCase().match(/\p{L}[\p{L}\p{M}]{2,}/gu));

// An Event can mention something absent from its process links. Look only at completed
// direct predecessors. Require two words in common. Each must be unique to this label
// and this Event, except that a named participant can supply a second word.
function wordingIndex(earlier, records, histories, world, cutoff) {
  const labels = new Map(), unique = new Map();
  for (const id of histories.keys()) {
    const label = words(compact(records.process.get(id).scale?.label, 100));
    labels.set(id, label);
    for (const w of label) unique.set(w, unique.has(w) ? null : id);
  }
  const seen = new Set();
  for (const e of records.event.values()) {
    const end = e.interval?.end ?? e.interval?.start;
    if (!Number.isFinite(end) || end > cutoff || !e.description || !world(e)) continue;
    for (const w of words(e.description)) {
      if (!unique.get(w)) continue;
      if (seen.has(w)) unique.delete(w);
      seen.add(w);
    }
  }
  const names = new Map();
  for (const b of records.model.meaning_model.event_referent_bindings ?? []) {
    const id = b.target?.event_id;
    if (!earlier.has(id) || b.withdrawn || b.binding_type !== 'participant' || !records.referent.has(b.referent_id)) continue;
    const end = earlier.get(id).end;
    if (b.interval?.start > end || records.referent.get(b.referent_id).interval?.start > end) continue;
    if (!names.has(id)) names.set(id, new Set());
    for (const word of words(displayName(b.referent_id))) names.get(id).add(word);
  }
  return { labels, unique, names };
}

function fromEvent(earlier, records, histories, world, cutoff) {
  let index;
  for (const [id, { via, end }] of [...earlier].sort((a, b) => b[1].end - a[1].end || a[0].localeCompare(b[0]))) {
    const e = records.event.get(id);
    if (!world(e) || !world(records.event.get(via.to))) continue;
    const prior = key => {
      const accounts = histories.get(key);
      if (accounts?.size !== 1) return;
      const row = accounts.values().next().value;
      if (!row.ended && row.now.time < e.interval.start && !(row.coveredUntil > e.interval.start)) return row;
    };
    for (const field of ['process_ids', 'observation_process_ids']) {
      const [row] = (e[field] ?? []).map(prior).filter(Boolean).sort((a, b) => a.now.time - b.now.time || byId(a, b));
      if (row) return { event: { id, end, field }, check: check(row),
        ask: 'This Event names the process. Did the earlier reading still hold? What might have changed elsewhere as a result, and how could you tell?' };
    }
    if (!e.description) continue;
    index ??= wordingIndex(earlier, records, histories, world, cutoff);
    const { labels, unique, names } = index;
    const terms = words(e.description);
    const named = word => names.get(id)?.has(word);
    const candidates = new Set([...terms].filter(w => !named(w)).map(w => unique.get(w)).filter(Boolean));
    let best, tied;
    for (const key of candidates) {
      const row = prior(key);
      if (!row) continue;
      const shared = [...labels.get(key)].filter(w => terms.has(w) && (named(w) || unique.get(w) === key));
      if (shared.length < 2) continue;
      const score = shared.filter(w => !named(w)).length;
      if (!best || score > best.score) { best = { row, shared, score }; tied = false; }
      else if (score === best.score) tied = true;
    }
    if (best && !tied) return { event: { id, end }, words: best.shared.sort().slice(0, 4), check: check(best.row),
      ask: 'Shared words may be a coincidence. Does the earlier reading still fit? What might have changed out of view, and what would that make possible now?' };
  }
}

function question(via, from) {
  if (via.parent === from) return 'Which part could have moved independently of the whole? What distinction might reveal it, and where would that matter next?';
  if (via.child === from) return 'Would this reach the whole, or could something else offset it? What would you need to track to tell, and what could feed back here?';
  return 'Did the other process change, hold steady or move for its own reasons? What might carry or absorb the effect, and where could you test that?';
}

export function followThrough(records, earlier, { at, focus, eventId }) {
  if (focus.cutId || focus.conceptId || (focus.event && !eventId)) return;
  const { model, event } = records;
  const cutoff = at ?? event.get(eventId)?.interval?.start ?? Infinity;
  const rows = histories(records, cutoff);
  if (!rows.size) return;
  let index;
  const world = e => {
    if (isSeriesReadingEvent(e)) return false;
    if (!model.meaning_model?.context_roots?.length) return true;
    index ??= indexModel(model);
    const kind = contextKindOf(index, e.id);
    return !kind || kind === 'accepted_world';
  };
  // A completed level can make a point obsolete. An interval ending at the instant of a
  // change describes what went before it. Never turn its mean or total into a point.
  for (const e of event.values()) {
    const end = e.interval?.end ?? e.interval?.start;
    if (!e.levels?.length || !Number.isFinite(end) || end > cutoff || !world(e)) continue;
    for (const level of e.levels) {
      const row = rows.get(level.process_id)?.get(level.holder);
      if (row) row.coveredUntil = Math.max(row.coveredUntil ?? -Infinity, end);
    }
  }
  if (earlier.size) {
    const lead = fromEvent(earlier, records, rows, world, cutoff);
    if (lead) return lead;
  }

  const focused = event.get(eventId);
  const local = focus.processId ? new Set([focus.processId]) : focused ? new Set([
    ...(focused.process_ids ?? []), ...(focused.observation_process_ids ?? []), ...(focused.levels ?? []).map(l => l.process_id),
  ]) : null;
  const near = id => !local || local.has(id);
  // Prefer a recorded route to an unrelated change, even if the latter has a
  // larger timestamp. Different subjects can be tracked on different clocks.
  let best;
  function consider(from, to, via) {
    if (from === to || (!near(from) && !near(to))) return;
    for (const row of rows.get(from)?.values() ?? []) {
      if (!changed(row)) continue;
      const other = rows.get(to)?.get(row.holder);
      if (!other) continue;
      row.connected = true;
      if (other.ended || other.now.time >= row.now.time || other.coveredUntil > row.now.time) continue;
      if (!best || row.now.time > best.row.now.time || (row.now.time === best.row.now.time
        && (byId(row, best.row) || byId(other, best.other) || String(via.id).localeCompare(best.via.id)) < 0)) best = { row, other, via };
    }
  }
  for (const { id, kind, source, target, withdrawn } of model.dependencies ?? []) {
    if (!withdrawn && ['causes', 'constrains', 'derives'].includes(kind)) consider(source, target, { id, kind, source, target });
  }
  for (const { id, kind, parent, child, withdrawn } of model.decomposition ?? []) {
    if (withdrawn || !dividesWhole(kind)) continue;
    consider(parent, child, { id, kind, parent, child });
    consider(child, parent, { id, kind, parent, child });
  }
  if (best) {
    const { row, other, via } = best;
    return { change: change(row), via, check: check(other), ask: question(via, row.process.id) };
  }

  // With no recorded route, show a second movement only for this holder over the same
  // interval in the same declared unit. The caller decides if there is any connection.
  const open = [];
  for (const [id, accounts] of rows) {
    if (!near(id)) continue;
    for (const row of accounts.values()) if (!row.ended && !row.connected && changed(row)) open.push(row);
  }
  open.sort((a, b) => b.now.time - a.now.time || byId(a, b));
  const first = open[0];
  if (!first) return;
  const other = !local && first.process.unit && open.find(r => r !== first && r.holder === first.holder
    && r.process.unit === first.process.unit && r.now.time === first.now.time && r.then.time === first.then.time);
  if (other) return { change: change(first), alongside: change(other),
    ask: 'These readings share dates. Could the changes be independent? What process, if any, would help explain both, and what would test it?' };
  return { change: change(first),
    ask: 'What could be moving independently that this measure hides? How would you recognize it, and what would it change elsewhere?' };
}
