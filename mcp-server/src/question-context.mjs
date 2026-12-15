// Evidence to reconsider, alongside (never instead of) the open questions and thoughts active now.
// Read only the scoped model and the corresponding visible graph. Nothing is written or marked answered.
import { activeAt, activeThoughtsForMoment, analyzeUnderstandingGraph, anchoredModelRecord, isThoughtNode, notePreview, selectedQuote,
  notePayload, parseValueSeriesPointPath, thoughtAfter, valueAtFromProvenance } from './construction-record.mjs';
import { followThrough } from './question-follow-through.mjs';
import { changedBasis, compact, explore, visibleCuts } from './question-exploration.mjs';

const index = rows => new Map((rows ?? []).filter(row => !row.withdrawn).map(row => [row.id, row]));
const byId = (a, b) => a.id.localeCompare(b.id);
const consequence = new Set(['causes', 'enables', 'constrains', 'prevents']);
const forward = new Set(['prediction', 'hypothesis', 'tension', 'question']);

// At most one step back. Containment, proximity and the order in which the graph was written are not causes.
function predecessors(mm, events, at, eventId) {
  const earlier = new Map();
  for (const edge of mm.event_relations ?? []) {
    if (!consequence.has(edge.kind) || edge.withdrawn) continue;
    const from = events.get(edge.source_event_id), to = events.get(edge.target_event_id);
    if (!from || !to || from === to || (eventId && to.id !== eventId)) continue;
    if (Number.isFinite(at) ? !activeAt(to, at) : !eventId) continue;
    const cutoff = at ?? to.interval?.start;
    const end = from.interval?.end ?? from.interval?.start;
    if (!Number.isFinite(cutoff) || !Number.isFinite(end) || end > cutoff || activeAt(from, cutoff)) continue;
    const via = { id: edge.id, kind: edge.kind, from: from.id, to: to.id };
    const seen = earlier.get(from.id);
    if (!seen || byId(via, seen.via) < 0) earlier.set(from.id, { via, end });
  }
  return earlier;
}

// A second anchor can date the evidence later than the first. Check the whole note before quoting it.
function available(edge, graph, records, at) {
  const { anchor_kind: kind, anchor_id: id } = edge.target;
  const row = records[kind] instanceof Map ? records[kind].get(id) : anchoredModelRecord(records.model, kind, id, records.modelHash);
  if (!row || row.withdrawn) return false;
  if (kind === 'realization' && Object.values(row.process_roles ?? {}).some(p => !records.process.has(p))) return false;
  if (kind === 'event_referent_binding' && row.target?.kind === 'process' && !records.process.has(row.target.process_id)) return false;
  if (kind === 'value_series') {
    const time = valueAtFromProvenance(edge, id);
    if (time !== null || parseValueSeriesPointPath(edge.target.path)) {
      const point = graph.resolveValuePoint(edge.target, edge);
      return Number.isFinite(point?.at) && (time === null || time === point.at) && (!Number.isFinite(at) || point.at <= at);
    }
  }
  if (!Number.isFinite(at)) return true;
  if (row.interval?.start > at || row.evidence_cutoff > at || (kind === 'claim' && row.value_time > at)) return false;
  const events = [row.parent_event_id, row.source_event_id, row.target_event_id, row.event_id,
    ...Object.values(row.roles ?? {})].filter(Boolean);
  return events.every(key => records.event.has(key) && !(records.event.get(key).interval?.start > at));
}

// A superseded assessment no longer settles a prediction. On re-entry, show why it came
// back. Leave the holder to decide whether the correction changed the answer or only a detail.
function replacedCheck(graph, records, id) {
  const checks = (graph.inEdges.get(id) ?? []).filter(e => ['answers', 'validates', 'invalidates'].includes(e.relation)
    && graph.supersededBy.has(e.source.node_id)).sort((a, b) => a.source.node_id.localeCompare(b.source.node_id));
  for (const check of checks) {
    const old = check.source.node_id;
    for (const successor of [...graph.supersededBy.get(old)].sort()) {
      const current = graph.nodes.get(successor);
      if (!isThoughtNode(current) || graph.statusOf(current) !== 'open') continue;
      const edges = graph.outEdges.get(successor) ?? [];
      if (edges.some(e => e.target?.kind === 'anchor' && !available(e, graph, records))) continue;
      const why = edges.find(e => e.relation === 'supersedes' && e.target?.node_id === old)?.explanation;
      return { id: old, relation: check.relation, replacedBy: successor,
        ...(current.holder ? { holder: current.holder } : {}), ...(why ? { why: compact(why, 100) } : {}),
        text: notePreview(notePayload(current), 160) };
    }
  }
}

// Distinguish the holder of a thought, its subject and the person who recorded it.
// Observation and validity dates in memory are calendar dates, separate from the model clock.
function summarize({ node, kind, payload, about, via, change, sourceNodeId, concludedBy, contradicts }) {
  const result = { id: node.id, kind, ...(node.holder ? { holder: node.holder } : {}),
    ...(node.subject ? { subject: node.subject } : {}), ...(node.title ? { title: compact(node.title, 120) } : {}),
    text: notePreview(payload, 200), ...(sourceNodeId ? { sourceNodeId } : {}),
    ...(about ? { about: about.replace(/^normalized_cut:/u, 'cut:').replace(/^event_referent_binding:/u, 'binding:') } : {}),
    ...(via ? { via } : {}), ...(change ? { change } : {}) };
  if (concludedBy) result.concludedBy = concludedBy;
  if (contradicts) result.contradicts = contradicts;
  const memory = payload.data?.memory;
  if (memory) for (const key of ['recordedBy', 'observedAt', 'validFrom', 'validUntil']) {
    if (typeof memory[key] === 'string') result[key] = memory[key];
  }
  return result;
}

const byAnchor = (a, b) => a.rank - b.rank || b.end - a.end || Number(Boolean(b.change)) - Number(Boolean(a.change))
  || a.about.localeCompare(b.about) || (b.change?.then.at ?? 0) - (a.change?.then.at ?? 0);

const passageLink = edge => edge.target?.kind === 'node' && ['about', 'learned_from'].includes(edge.relation);

// The observation and the words that prompted it can live on different notes.
// A quoted question can select only a passage linked from both visible notes.
// Keep the text itself in the source. Never break a tie by sorting the IDs.
function supportingPassage(graph, edges, sources, excerpt) {
  if (!excerpt) return sources[0];
  const contains = (id, quote) => graph.nodes.get(id).text?.replace(/\s+/gu, ' ').includes(quote);
  if (excerpt.sourceQuote) return sources.find(id => contains(id, excerpt.sourceQuote));
  const matches = new Set();
  let quoted = false;
  for (const edge of edges) {
    if (edge.target?.kind !== 'node' || !['about', 'answers'].includes(edge.relation)) continue;
    const question = graph.nodes.get(edge.target.node_id);
    if (question?.node_type !== 'understanding.question' || graph.supersededBy.has(question.id)) continue;
    const { data } = notePayload(question);
    if (!data || typeof data !== 'object' || Array.isArray(data)) continue;
    for (const field of [data, ...Object.values(data)]) {
      if (typeof field?.sourceQuote !== 'string') continue;
      const quote = field.sourceQuote.replace(/\s+/gu, ' ').trim();
      if (!quote) continue;
      quoted = true;
      for (const link of graph.outEdges.get(question.id) ?? []) {
        if (!passageLink(link)) continue;
        const id = link.target.node_id;
        if (sources.includes(id) && contains(id, quote)) matches.add(id);
      }
    }
  }
  if (!quoted) return sources[0];
  if (matches.size === 1) return matches.values().next().value;
}

function recall(graph, records, { at, current, people, earlier, targets, allowOpen }) {
  const matches = [], excerpts = [], related = new Map();
  for (const node of graph.nodes.values()) {
    if (!isThoughtNode(node) || current.has(node.id) || thoughtAfter(node, graph, at) || graph.statusOf(node) !== 'open') continue;
    const edges = graph.outEdges.get(node.id) ?? [];
    const links = edges.filter(e => e.target?.kind === 'anchor');
    if (!links.every(e => available(e, graph, records, at))) continue;
    const payload = notePayload(node);
    const kind = payload.kind ?? String(node.node_type ?? '').replace(/^understanding\./u, '');
    const revision = (node.provenance ?? []).find(line => line.startsWith('written-at-graph-revision:'));
    const step = Number(revision?.split(':').at(-1)) || 0;
    const personal = links.some(({ target: t }) => t.anchor_kind === 'referent' && people.has(t.anchor_id));
    const sources = Number.isFinite(at) ? [] : edges.filter(passageLink)
      .map(e => e.target.node_id).filter(id => ['document.segment', 'document.passage'].includes(graph.nodes.get(id)?.node_type)).sort();
    const excerpt = sources.length && kind === 'interpretation' ? selectedQuote(payload) : null;
    const sourceNodeId = supportingPassage(graph, edges, sources, excerpt);
    const data = payload.data;
    const concludedBy = data?.schema === 'meaning-model-event-conclusion/v1'
      && links.some(({ target: t }) => t.anchor_kind === 'referent' && t.anchor_id === data.who)
      && links.some(({ target: t }) => t.anchor_kind === 'event' && t.anchor_id === data.eventId) ? data.who : null;
    const note = { id: node.id, node, kind, payload, step, personal, sourceNodeId, concludedBy };
    if (!links.length && allowOpen && sourceNodeId && kind === 'prediction') {
      matches.push({ ...note, rank: 1, end: -Infinity });
    }
    let best;
    for (const edge of links) {
      const { anchor_kind: type, anchor_id: id } = edge.target;
      const direct = type === 'event' && earlier.get(id);
      const about = type + ':' + id;
      const processId = type === 'value_series' ? records.value_series.get(id).process_id : null;
      const anchor = { about, type, anchorId: id, processId };
      if (allowOpen && type === 'normalized_cut' && ['decision', 'experiment', 'review'].includes(kind)) {
        if (!related.has(id)) related.set(id, []);
        related.get(id).push({ ...note, ...anchor });
      }
      const change = processId && changedBasis(records, graph.resolveValuePoint(edge.target, edge), at);
      // Exact focus and recorded causes take precedence. A return without a focus can also bring
      // back a pending test, a changed premise or a previous account from this memory context.
      let rank = targets.get(about) ?? (processId ? targets.get('process:' + processId) : null);
      if (direct) rank = 0;
      else if (allowOpen) {
        if (kind === 'prediction' || (type === 'normalized_cut' && forward.has(kind))) rank = 1;
        else if (change) rank = 2;
        else if (forward.has(kind) || payload.data?.memory) rank ??= 4;
      }
      if (rank == null) continue;
      const candidate = { ...anchor, rank, end: direct?.end ?? -Infinity, via: direct?.via, change };
      if (!best || byAnchor(candidate, best) < 0) best = candidate;
    }
    if (best) matches.push({ ...note, ...best });
    else if (allowOpen && excerpt && sourceNodeId) excerpts.push(note);
  }
  matches.sort((a, b) => a.rank - b.rank || b.end - a.end || forward.has(b.kind) - forward.has(a.kind)
    || b.personal - a.personal || b.step - a.step || byId(a, b));
  // Bring the decision and its check back with the original alternatives.
  const first = matches[0];
  const companions = first?.rank === 1 && first.type === 'normalized_cut' && related.get(first.anchorId);
  if (companions?.length) {
    companions.sort((a, b) => b.step - a.step || byId(a, b));
    const i = matches.findIndex(item => item.rank > 1);
    matches.splice(i < 0 ? matches.length : i, 0, ...companions);
  }
  const thoughts = selectThoughts(matches, graph);
  // Fill spare room only. An excerpt must never displace a pending test,
  // contradiction or different holder, nor imply a date in the modeled world.
  if (thoughts.length < 3 && excerpts.length) {
    excerpts.sort((a, b) => b.step - a.step || byId(a, b));
    thoughts.push(...excerpts.slice(0, 3 - thoughts.length).map(summarize));
  }
  if (!Number.isFinite(at)) for (const t of thoughts) {
    if (!forward.has(t.kind)) continue;
    const previous = replacedCheck(graph, records, t.id);
    if (previous) t.priorCheck = previous;
  }
  return { first, thoughts };
}

// Keep the leading thought. A recorded contradiction matters even when older. If the third slot
// repeats a voice, prefer a different account of the same record without assuming it disagrees.
function selectThoughts(matches, graph) {
  const first = matches[0];
  if (!first) return [];
  const contrary = new Set((graph.inEdges.get(first.id) ?? []).filter(e => e.relation === 'contradicts').map(e => e.source.node_id));
  const rival = matches.find(m => contrary.has(m.id) && m.id !== first.id);
  const selected = [first];
  if (rival) selected.push({ ...rival, contradicts: first.id });
  for (const match of matches) {
    if (!selected.some(t => t.id === match.id)) selected.push(match);
    if (selected.length === 3) break;
  }
  const voice = m => m.concludedBy ?? m.node.holder;
  if (selected.length === 3 && first.about && !forward.has(selected[2].kind)) {
    const heard = new Set(selected.slice(0, 2).map(voice));
    if (heard.has(voice(selected[2]))) {
      const other = matches.find(m => m.about === first.about && voice(m) && !heard.has(voice(m)));
      if (other) selected[2] = other;
    }
  }
  return selected.map(summarize);
}

function anchorFocus(type, id, processId) {
  if (processId) return { processId };
  if (type === 'process') return { processId: id };
  if (type === 'normalized_cut') return { cutId: id };
  if (type === 'event') return { eventId: id };
  if (type === 'concept') return { conceptId: id };
}

function addContext(target, context) {
  target('normalized_cut', context?.cut?.id, 2);
  target('process', context?.process?.id, 2);
  target('concept', context?.concept?.id, 2);
  for (const parent of context?.process?.within ?? []) {
    if (parent.kind === 'membership_view') break;
    target('process', parent.id, 3);
  }
  for (const part of context?.process?.parts ?? []) target('process', part.id, 3);
  for (const part of context?.concept?.partOf ?? []) target('concept', part.conceptId, 3);
  for (const id of context?.concept?.broaderKinds ?? []) target('concept', id, 3);
  for (const c of context?.concept?.carves ?? []) target('abstract_cut', c.id, 3);
  for (const example of context?.concept?.examples ?? []) target('event', example.eventId, 3);
}

export function questionContext(model, view, { modelHash, at, moment, colliding = [], questions = [], focus = {}, people = [] } = {}) {
  const timed = Number.isFinite(at);
  const named = Boolean(focus.processId || focus.conceptId || focus.cutId);
  const graph = view && analyzeUnderstandingGraph(view, model);
  const active = graph && timed && moment ? activeThoughtsForMoment(view, model, { at, colliding }, graph) : [];
  const result = active.length ? { activeThoughts: active } : {};
  const mm = model.meaning_model ?? {};
  const records = {
    model, modelHash, event: index(mm.events), process: index(model.processes), value_series: graph?.seriesById ?? index(model.value_series),
    concept: index(mm.concepts), abstract_cut: index(mm.abstract_cuts), referent: index(mm.referents),
  };
  records.normalized_cut = visibleCuts(mm, records, at);
  if (focus.cutId && !records.normalized_cut.has(focus.cutId)) return result;
  if ((focus.processId && !records.process.has(focus.processId)) || (focus.conceptId && !records.concept.has(focus.conceptId))) return result;
  const eventId = records.event.has(focus.event) ? focus.event : null;
  if (timed && records.event.get(eventId)?.interval?.start > at) return result;
  const earlier = !named && (timed || eventId) ? predecessors(mm, records.event, at, eventId) : new Map();
  const lead = followThrough(records, earlier, { at, focus, eventId });
  if (lead) result.followThrough = lead;
  if (!view && !named && !focus.event && (timed || !questions.length)) return result;
  const targets = new Map();
  let primary;
  const target = (kind, id, rank = 1) => {
    const key = kind + ':' + id;
    if (!id || !records[kind].has(id) || targets.has(key)) return;
    targets.set(key, rank);
    primary ??= anchorFocus(kind, id);
  };
  const addressed = named || Boolean(eventId);
  if (addressed) {
    target('event', eventId);
    target('process', focus.processId);
    target('concept', focus.conceptId);
    target('normalized_cut', focus.cutId);
    if (eventId) for (const cut of records.normalized_cut.values()) {
      if (cut.parent_event_id === eventId) target('normalized_cut', cut.id);
    }
  } else {
    for (const item of (timed ? colliding : questions) ?? []) {
      for (const id of [item.process, item.processId, item.otherProcessId, ...(Array.isArray(item.processes) ? item.processes : [])]) target('process', id, 2);
      for (const id of Array.isArray(item.cuts) ? item.cuts : []) target('normalized_cut', id, 2);
    }
  }
  const route = subject => subject && explore(model, records, { at, ...subject });
  let context = route(addressed ? { ...focus, eventId } : primary);
  addContext(target, context);
  if (graph) {
    const interested = new Set([...(focus.people ?? []), ...(people ?? []).map(p => p.id)]);
    const { thoughts, first } = recall(graph, records, { at, current: new Set(active.map(n => n.id)), people: interested,
      targets, earlier, allowOpen: !timed && !addressed });
    if (thoughts.length) {
      let ask = 'Which earlier view could change the next decision? Check its evidence and record what still holds, what changed or what would settle it.';
      if (thoughts.some(t => t.priorCheck)) ask = 'An earlier check was replaced. Did the correction change the answer or only a detail? Link the new check to the original question or prediction.';
      else if (thoughts.some(t => t.change)) ask = 'The recorded basis changed. Does the earlier conclusion still follow? Check the evidence and link your review to the original thought.';
      else if (thoughts.some(t => t.contradicts)) ask = 'These accounts disagree. Which observation would distinguish them, and would it change the decision?';
      else if (thoughts.some(t => t.validFrom || t.validUntil)) ask = 'Whose account is this, which dates apply and what still holds? Check before relying on it.';
      result.revisit = { thoughts, ask };
      if (first && !addressed && (!context || first.rank < 3)) {
        const subject = anchorFocus(first.type, first.anchorId, first.processId);
        context = (first.via && route({ eventId: first.via.to })) || route(subject) || context;
      }
    }
  }
  if (context) result.explore = context;
  return result;
}
