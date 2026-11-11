#!/usr/bin/env node
// The six-form view of a construction: its head model written as the grammar's record forms, and back.
//
//     node scripts/six-forms.mjs <file.construction.json | model.json> <out-dir>
//
// The head model (a `life-sim-rust-model/v1` definition with its optional `meaning_model` layer) is placed into a
// store that holds only Concepts, Things, Events, Bindings, Cuts, Realizations, typed links and Understanding Nodes,
// each with the slots the grammar document gives it (paper/meaning-model-grammar.tex, "Record forms"). What the grammar
// gives no slot sits under a key `ext` on the record. The script then rebuilds the host model from that store alone
// and reports whether the rebuild is identical to the original. The mapping is the one in
// rust-engine/MEANING_MODEL_CONFORMANCE.md, "How the host's records read in the grammar".
//
// Writes <out-dir>/six-forms.json (the store), <out-dir>/tool-redundancy.json (the few flags that say which of two
// host spellings a record used) and <out-dir>/report.md. Exits 1 when the rebuild differs.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { pathToFileURL } from 'node:url';
import { expandHistoryModels } from '../mcp-server/src/construction-files.mjs';

const TABLE_LINKS = new Set(['contains', 'occurs-within', 'context-parent', 'updates', 'about', 'supersedes', 'realizes-forecast',
  'causes', 'enables', 'prevents', 'constrains']);
const UNKNOWN = { kind: 'unknown' };
const BINDING_TYPE = { place: 'located_in', subject: 'lifecycle_subject', position: 'coordinate' };
const SLOTS = {
  concept: ['id', 'N', 'Rel', 'Constr', 'G', 'p'],
  thing: ['id', 'kind', 'boundary', 'continuity', 'L', 'p'],
  event: ['id', 'kind', 'I', 'S', 'd', 'D', 'L', 'p'],
  binding: ['id', 'e', 'r', 'x', 'I', 'p'],
  cut: ['id', 'P', 'q', 'pi', 'u', 'answers', 'remainder', 'h', 'Constr', 'p'],
  realization: ['id', 'purpose', 'P', 'tau', 'c', 'g', 'sigma', 'ev', 'p'],
};

const isEmpty = (v) => v === null || v === undefined || (Array.isArray(v) && !v.length)
  || (typeof v === 'object' && !Array.isArray(v) && !Object.keys(v).length);
const list = (o, k) => o?.[k] ?? [];
const fail = (what) => { throw new Error(`six-forms: unexpected ${what}`); };

/// A record whose fields must each be taken once; anything left over is an error, so no field is dropped unseen.
class Rec {
  constructor(where, record) { this.where = where; this.r = { ...record }; }
  take(field) { const v = this.r[field]; delete this.r[field]; return v ?? null; }
  /// A field this mapping expects to be empty or constant; any other value is refused, never silently lost.
  constant(field, allowed) {
    const v = this.take(field);
    if (!allowed.some((a) => isDeepStrictEqual(v, a))) fail(`${this.where}.${field} = ${JSON.stringify(v)}`);
  }
  done() { const left = Object.keys(this.r); if (left.length) fail(`fields in ${this.where}: ${left.join(', ')}`); }
}

/// The model bound to a construction's head graph, or a model file as it is. Other included models may be newer
/// revisions or separate constructions; their position in the models list does not make them this graph's model.
export function headModel(document) {
  if (!Array.isArray(document?.models)) return document;
  let source = null;
  let found = false;
  for (const revision of document.revisions ?? []) {
    source = revision.definition?.source ?? revision.delta?.source ?? source;
    if (revision.graphHash === document.headGraphHash) { found = true; break; }
  }
  if (!found) fail('construction without its head graph revision');
  if (source?.kind !== 'model' || !source.model_hash) fail('head graph without a bound model');
  for (const { modelHash, definition } of expandHistoryModels(document)) {
    if (modelHash === source.model_hash) return definition;
  }
  fail(`head graph's model ${source.model_hash} is absent from the construction`);
}

export function toSixForms(m) {
  const mm = m.meaning_model ?? {};
  const st = { model: {}, concept: {}, thing: {}, event: {}, binding: {}, cut: {}, realization: {}, link: [], understanding: {} };
  const ser = {};
  const flag = (id, key, value = true) => { (ser[id] ??= {})[key] = value; };
  const add = (form, rec) => { if (st[form][rec.id]) fail(`duplicate ${form} ${rec.id}`); st[form][rec.id] = rec; };
  const link = (kind, src, dst, extra = {}) => st.link.push({ kind, src, dst, ...extra });
  const note = (rid, field, text) => { if (text !== null) add('understanding', { id: `u.${field}.${rid}`, type: field, text, about: rid }); };

  const top = new Rec('(model)', Object.fromEntries(Object.entries(m).filter(([k, v]) => !Array.isArray(v) && k !== 'meaning_model')));
  st.model = { id: top.take('id'), format: [top.take('schema')], clock: top.take('time_unit'), commit: top.take('revision') };
  top.done();
  const mtop = new Rec('meaning_model', Object.fromEntries(Object.entries(mm).filter(([, v]) => !Array.isArray(v))));
  st.model.format.push(mtop.take('schema'));
  mtop.done();

  const lifecycle = new Map(list(mm, 'referents').filter((x) => x.lifecycle_event_id).map((x) => [x.lifecycle_event_id, x.id]));
  const lifeOf = new Map([...lifecycle].map(([e, x]) => [x, e]));
  const bindings = list(mm, 'event_referent_bindings');
  const position = new Map(bindings.filter((b) => b.target.kind === 'process').map((b) => [b.target.process_id, b.referent_id]));
  const subjectBound = new Set(bindings.filter((b) => b.role === 'subject').map((b) => `${b.target.event_id}\u0000${b.referent_id}`));

  // Each process becomes an Event that carries one state.
  for (const p of list(m, 'processes')) {
    const r = new Rec('processes', p);
    const pid = r.take('id');
    const sc = new Rec('processes.scale', r.take('scale') ?? {});
    const group = (prefix) => {
      const g = {};
      for (const k of Object.keys(sc.r).filter((k) => k.startsWith(prefix))) g[k.slice(prefix.length)] = sc.take(k);
      return g;
    };
    const protocol = { question: sc.take('semantic_role') };
    const anchors = group('anchor:'), states = group('state:'), kind = sc.take('kind');
    const spatial = {};
    for (const k of ['extent', 'point_rule', 'precision_interpretation', 'spatial_extent', 'spatial_interpretation', 'spatial_status']) {
      const v = sc.take(k);
      if (v !== null) spatial[k] = v;
    }
    for (const [k, v] of [['anchors', anchors], ['states', states], ['kind', kind], ['spatial', spatial]]) if (!isEmpty(v)) protocol[k] = v;
    const label = sc.take('label');
    const subj = sc.take('subject_referent_id');
    if (subj) add('binding', { id: `b.state-of.${pid}`, e: pid, r: 'subject', x: subj, I: null, p: null });
    if (sc.take('place_ref') !== (position.get(pid) ?? null)) fail(`place_ref on ${pid} that no binding gives`);
    if (sc.take('derived_by')) flag(pid, 'derived_by');
    const cw = sc.take('compares_with');
    if (cw) link('about', pid, cw);
    const agg = sc.take('aggregate'), bound = sc.take('bound'), profile = sc.take('profile_version');
    const pkey = sc.take('process_key');
    if (pkey) add('realization', { id: `r.profile.${pid}`, purpose: 'describe', P: null, tau: [pid], c: pkey, g: null, sigma: null, ev: null, p: null });
    const relsh = sc.take('relationship');
    sc.done();
    const datum = { type: r.take('value_type'), unit: r.take('unit'), axes: r.take('axes'), frame: r.take('reference_frame'),
      uncertainty: r.take('uncertainty'), initial: r.take('initial_value'), protocol, bound, series: null };
    const ev = { id: pid, kind: 'process', I: r.take('interval'), S: { value: datum }, d: label, D: { mode: r.take('update_mode') }, L: [],
      p: { evidence: r.take('support'), notes: r.take('provenance') } };
    const ext = Object.fromEntries([['aggregate', agg], ['relationship', relsh]].filter(([, v]) => v));
    if (Object.keys(ext).length) ev.ext = ext;
    if (profile) ev.p.profile = profile;
    r.constant('access_scopes', [[]]);
    r.done();
    add('event', ev);
  }

  for (const v of list(m, 'value_series')) {
    const r = new Rec('value_series', v);
    const sid = r.take('id'), pid = r.take('process_id');
    const s = { id: sid, holder: r.take('holder'), points: r.take('points'), p: r.take('provenance') };
    note(sid, 'reason', r.take('reason'));
    r.done();
    const value = st.event[pid].S.value;
    if (value.series !== null) fail(`second series for ${pid}`);
    value.series = s;
  }

  for (const law of list(m, 'laws')) {
    const r = new Rec('laws', law);
    const { target, ...operator } = r.take('operator');
    const D = st.event[target].D;
    if (D.law) fail(`second law for ${target}`);
    D.law = { id: r.take('id'), operator, activation: r.take('activation'), enabled: r.take('enabled'), p: r.take('provenance') };
    r.done();
  }

  for (const dep of list(m, 'dependencies')) {
    const r = new Rec('dependencies', dep);
    if ((dep.law_id ?? null) === null) {
      st.link.push({ id: r.take('id'), kind: r.take('kind'), src: r.take('source'), dst: r.take('target'), p: null });
      r.take('law_id');
    } else {
      // Which Events a law reads is in its expression; these edges are rebuilt from it.
      for (const f of ['id', 'source', 'target', 'kind', 'law_id']) r.take(f);
    }
    r.done();
  }

  for (const e of list(m, 'decomposition')) {
    const r = new Rec('decomposition', e);
    const id = r.take('id'), par = r.take('parent'), ch = r.take('child'), how = r.take('kind');
    if (id !== `d.${ch}`) fail(`decomposition id ${id}`);
    link('contains', par, ch, { ext: { how } });
    r.done();
  }

  // The semantic layer.
  for (const e of list(mm, 'events')) {
    const r = new Rec('events', e);
    const eid = r.take('id');
    const ev = { id: eid, kind: lifecycle.has(eid) ? 'lifecycle' : 'occurrence', I: r.take('interval'), S: {}, d: r.take('description'),
      D: null, L: [], p: { notes: r.take('provenance') } };
    ev.ext = Object.fromEntries([['boundary', r.take('boundary')], ['region', r.take('region')]].filter(([, v]) => v !== null));
    // A level of a process held over this Event's interval is a datum of the Event's state.
    const levels = r.take('levels') ?? [];
    if (levels.length) ev.S.levels = levels;
    for (const [role, who] of Object.entries(r.take('participants') ?? {})) {
      if (typeof who !== 'string') fail(`participant ${eid}.${role}`);
      if (role === 'subject' && subjectBound.has(`${eid}\u0000${who}`)) flag(eid, 'subject_field_repeats_binding');
      else add('binding', { id: `b.participant.${eid}.${role}`, e: eid, r: role, x: who, I: null, p: null });
    }
    for (const pid of r.take('process_ids') ?? []) link('updates', eid, pid);
    for (const pid of r.take('observation_process_ids') ?? []) link('about', eid, pid);
    r.constant('substrate', [null]);
    r.done();
    add('event', ev);
  }

  for (const rel of list(mm, 'event_relations')) {
    const r = new Rec('event_relations', rel);
    const kind = r.take('kind').replace('realizes_forecast', 'realizes-forecast');
    const slot = r.take('forecast_answer');
    const lk = { id: r.take('id'), kind, src: r.take('source_event_id'), dst: r.take('target_event_id'), p: r.take('provenance') };
    if (slot !== null) lk.slot = slot;
    note(lk.id, 'description', r.take('description'));
    r.constant('authority', [null]);
    r.constant('uncertainty', [UNKNOWN]);
    r.done();
    st.link.push(lk);
  }

  for (const b of bindings) {
    const r = new Rec('event_referent_bindings', b);
    const t = r.take('target');
    const role = r.take('role');
    if (BINDING_TYPE[role] !== r.take('binding_type')) fail(`binding type on ${b.id}`);
    add('binding', { id: r.take('id'), e: t.event_id ?? t.process_id, r: role, x: r.take('referent_id'), I: null, p: r.take('provenance') });
    r.constant('interval', [null]);
    r.constant('authority', [null]);
    r.constant('uncertainty', [UNKNOWN]);
    r.done();
  }

  for (const xr of list(mm, 'referents')) {
    const r = new Rec('referents', xr);
    const xid = r.take('id');
    const th = { id: xid, kind: null, boundary: r.take('boundary'), continuity: r.take('continuity_criterion'), L: [], p: r.take('provenance') };
    const lc = r.take('lifecycle_event_id');
    if (lc !== (lifeOf.get(xid) ?? null) || (lc !== null && !subjectBound.has(`${lc}\u0000${xid}`))) fail(`lifecycle of ${xid}`);
    const iv = r.take('interval');
    if (iv !== null && lc) {
      if (!isDeepStrictEqual(st.event[lc].I, iv)) fail(`interval of ${xid}`);
      flag(xid, 'repeats_interval');
    } else if (iv !== null) th.ext = { interval: iv };
    r.constant('authority', [null]);
    r.constant('uncertainty', [UNKNOWN]);
    r.done();
    add('thing', th);
  }

  for (const c of list(mm, 'concepts')) {
    const r = new Rec('concepts', c);
    const con = { id: r.take('id'), N: [r.take('label')], Rel: [], Constr: r.take('boundary'),
      G: [{ kind: 'relational', differentia: r.take('differentia') }], p: { notes: r.take('provenance') } };
    const w = r.take('withdrawn');
    if (w !== null) con.p.withdrawn = w;
    r.constant('direction_families', [[]]);
    r.constant('observation_methods', [[]]);
    r.constant('state_schema', [{}]);
    r.done();
    add('concept', con);
  }

  for (const a of list(mm, 'abstract_relations')) {
    const r = new Rec('abstract_relations', a);
    const src = r.take('source_concept_id');
    const rel = { id: r.take('id'), kind: r.take('kind'), target: r.take('target_concept_id'), label: r.take('label'), p: r.take('provenance') };
    const w = r.take('withdrawn');
    if (w !== null) rel.withdrawn = w;
    r.done();
    st.concept[src].Rel.push(rel);
  }

  for (const a of list(mm, 'abstract_cuts')) {
    const r = new Rec('abstract_cuts', a);
    const par = r.take('parent_concept_id');
    st.concept[par].G.push({ kind: 'concept model', id: r.take('id'), question: r.take('query'), lens: r.take('lens'),
      parts: r.take('child_concept_ids'), p: r.take('provenance') });
    r.done();
  }

  for (const c of list(mm, 'encapsulation_cuts')) {
    const r = new Rec('encapsulation_cuts', c);
    const cid = r.take('id'), par = r.take('parent_referent_id');
    const answers = [];
    for (const child of r.take('children')) {
      const k = new Rec('encapsulation_cuts.children', child);
      const part = k.take('referent_id');
      const eid = `${cid}::${part}`;
      add('event', { id: eid, kind: 'physical-part', I: null, S: { relation: k.take('relation') }, d: null, D: null, L: [], p: { notes: k.take('provenance') } });
      add('binding', { id: `${eid}::whole`, e: eid, r: 'whole', x: par, I: null, p: null });
      add('binding', { id: `${eid}::part`, e: eid, r: 'part', x: part, I: null, p: null });
      k.constant('interval', [null]);
      k.constant('authority', [null]);
      k.constant('uncertainty', [UNKNOWN]);
      k.done();
      answers.push({ k: part, a: eid, w: null });
    }
    add('cut', { id: cid, P: lifeOf.get(par) ?? null, q: r.take('query'), pi: 'encapsulation', u: null, answers,
      remainder: { k: 'remainder', w: null, a: r.take('residual') }, h: null, Constr: r.take('lens'),
      p: { notes: r.take('provenance') }, ext: { unweighted: true, resolution: r.take('resolution') } });
    r.constant('authority', [null]);
    r.constant('uncertainty', [UNKNOWN]);
    r.done();
  }

  for (const z of list(mm, 'realizations')) {
    const r = new Rec('realizations', z);
    const roles = r.take('roles') ?? {}, rroles = r.take('referent_roles') ?? {}, proles = r.take('process_roles') ?? {};
    const { principal = null, ...params } = r.take('parameters') ?? {};
    if (Object.keys(params).length) fail(`realization parameters on ${z.id}`);
    r.constant('degree', [1]);
    const rz = { id: r.take('id'), purpose: r.take('purpose'), P: r.take('viewpoint'),
      tau: [...new Set([...Object.values(roles), ...Object.values(rroles), ...Object.values(proles)])].sort(),
      c: r.take('concept_id'), g: r.take('abstract_cut_id'), sigma: { events: roles, things: rroles }, ev: null, p: { notes: r.take('provenance') } };
    // A process is an Event-process in the grammar; its roles stay apart only so the host's two namespaces rebuild.
    if (Object.keys(proles).length) rz.sigma.processes = proles;
    if (principal !== null) rz.ext = { principal };
    for (const f of ['physical_cut_id', 'authority']) r.constant(f, [null]);
    r.constant('uncertainty', [UNKNOWN]);
    r.done();
    add('realization', rz);
  }

  for (const c of list(mm, 'normalized_cuts')) {
    const r = new Rec('normalized_cuts', c);
    const cid = r.take('id');
    const named = [];
    let rem = null;
    r.take('answers').forEach((answer, i, all) => {
      const { key, weight, ...a } = answer;
      if (Object.keys(a).some((k) => k !== 'meaning' && k !== 'refers_to')) fail(`answer fields in ${cid}`);
      const item = { k: key, w: weight, a };
      if (key === 'remainder') { rem = item; if (i !== all.length - 1) flag(cid, 'remainder_at', i); } else named.push(item);
    });
    add('cut', { id: cid, P: r.take('parent_event_id'), q: r.take('question'), pi: null, u: r.take('unit'), answers: named,
      remainder: rem, h: r.take('conditioning'), Constr: null, p: { notes: r.take('provenance') } });
    r.done();
  }

  for (const c of list(mm, 'context_roots')) {
    const r = new Rec('context_roots', c);
    st.event[r.take('event_id')].L.push({ root: r.take('kind'), p: r.take('provenance') });
    r.done();
  }

  for (const s of list(mm, 'importance_scales')) {
    const r = new Rec('importance_scales', s);
    const con = { id: r.take('id'), N: [r.take('audience')], Rel: [], Constr: null,
      G: [{ kind: 'scale', levels: r.take('levels') }], p: { notes: r.take('provenance') } };
    const cat = r.take('concept_id');
    if (cat) con.Rel.push({ kind: 'follows', target: cat });
    r.done();
    add('concept', con);
  }

  for (const j of list(mm, 'event_importance')) {
    const r = new Rec('event_importance', j);
    const jid = r.take('id');
    add('event', { id: jid, kind: 'assessment', I: null, d: null, D: null, L: [],
      S: { importance: { scale: r.take('scale_id'), level: r.take('level'), holder: r.take('holder') } }, p: { notes: r.take('provenance') } });
    link('about', jid, r.take('event_id'));
    note(jid, 'reason', r.take('reason'));
    r.done();
  }

  for (const q of list(mm, 'cause_questions')) {
    const r = new Rec('cause_questions', q);
    const qid = r.take('id');
    const p = { notes: r.take('provenance') };
    const cutoff = r.take('evidence_cutoff');
    if (cutoff !== null) p.evidence_cutoff = cutoff;
    add('event', { id: qid, kind: 'assessment', I: null, d: null, D: null, L: [], p,
      S: { cause: { contrast: r.take('contrast'), measure: r.take('measure'), actual: r.take('actual'), holder: r.take('holder'), without: [] } } });
    link('about', qid, r.take('outcome_event_id'));
    note(qid, 'reason', r.take('reason'));
    r.done();
  }

  for (const a of list(mm, 'cause_assessments')) {
    const r = new Rec('cause_assessments', a);
    const aid = r.take('id');
    const item = { id: aid, link: r.take('relation_id'), value: r.take('without'), band: r.take('without_band'), p: r.take('provenance') };
    const role = r.take('role');
    if (role !== null) item.role = role;
    note(aid, 'reason', r.take('reason'));
    st.event[r.take('question_id')].S.cause.without.push(item);
    r.done();
  }

  if (list(m, 'initial_claims').length) fail('initial claims');
  for (const name of ['physical_cuts', 'temporal_cut_recompositions']) if (list(mm, name).length) fail(name);
  return { store: st, redundancy: ser };
}

function reads(x, acc) {
  if (Array.isArray(x)) for (const v of x) reads(v, acc);
  else if (x && typeof x === 'object') {
    if (x.op === 'process') acc.add(x.process);
    for (const v of Object.values(x)) reads(v, acc);
  }
  return acc;
}

export function fromSixForms(st, ser) {
  const E = st.event, B = st.binding, U = st.understanding;
  const out = {}, mm = {};
  const push = (o, k, v) => (o[k] ??= []).push(v);
  const text = (rid, field) => U[`u.${field}.${rid}`]?.text ?? null;
  const flags = (id) => ser[id] ?? {};
  const byE = new Map(), linksFrom = new Map();
  for (const b of Object.values(B)) { if (!byE.has(b.e)) byE.set(b.e, []); byE.get(b.e).push(b); }
  for (const lk of st.link) { if (!linksFrom.has(lk.src)) linksFrom.set(lk.src, []); linksFrom.get(lk.src).push(lk); }
  const bindingsOf = (id) => byE.get(id) ?? [];
  const linksOf = (id) => linksFrom.get(id) ?? [];
  const isProcess = new Set(Object.values(E).filter((e) => e.kind === 'process').map((e) => e.id));

  for (const e of Object.values(E)) {
    if (e.kind !== 'process') continue;
    const pid = e.id, dt = e.S.value, pr = dt.protocol;
    const scale = { label: e.d, semantic_role: pr.question };
    for (const [k, v] of Object.entries(pr.anchors ?? {})) scale[`anchor:${k}`] = v;
    for (const [k, v] of Object.entries(pr.states ?? {})) scale[`state:${k}`] = v;
    Object.assign(scale, pr.spatial ?? {});
    if ('kind' in pr) scale.kind = pr.kind;
    for (const b of bindingsOf(pid)) {
      if (b.r === 'subject') scale.subject_referent_id = b.x;
      else if (b.r === 'position') scale.place_ref = b.x;
    }
    const law = e.D.law;
    if (flags(pid).derived_by) scale.derived_by = law.id;
    for (const lk of linksOf(pid)) if (lk.kind === 'about' && !('id' in lk)) scale.compares_with = lk.dst;
    Object.assign(scale, e.ext ?? {});
    if (e.p.profile) scale.profile_version = e.p.profile;
    const profile = st.realization[`r.profile.${pid}`];
    if (profile) scale.process_key = profile.c;
    if (dt.bound !== null) scale.bound = dt.bound;
    push(out, 'processes', { access_scopes: [], axes: dt.axes, id: pid, initial_value: dt.initial, interval: e.I, provenance: e.p.notes,
      reference_frame: dt.frame, scale, support: e.p.evidence, uncertainty: dt.uncertainty, unit: dt.unit,
      update_mode: e.D.mode, value_type: dt.type });
    const s = dt.series;
    if (s) push(out, 'value_series', { holder: s.holder, id: s.id, points: s.points, process_id: pid, provenance: s.p, reason: text(s.id, 'reason') });
    if (law) {
      push(out, 'laws', { activation: law.activation, enabled: law.enabled, id: law.id, operator: { ...law.operator, target: pid }, provenance: law.p });
      for (const src of [...reads(law.operator, new Set())].sort()) {
        push(out, 'dependencies', { id: `dep.${law.id}.${src}`, law_id: law.id, source: src, target: pid,
          kind: law.operator.role === 'relation' ? 'derives' : 'causes' });
      }
    }
  }

  for (const lk of st.link) {
    if (lk.kind === 'contains' && !('id' in lk)) push(out, 'decomposition', { id: `d.${lk.dst}`, parent: lk.src, child: lk.dst, kind: lk.ext.how });
    else if ('id' in lk && isProcess.has(lk.src)) push(out, 'dependencies', { id: lk.id, kind: lk.kind, law_id: null, source: lk.src, target: lk.dst });
    else if ('id' in lk) {
      push(mm, 'event_relations', { authority: null, description: text(lk.id, 'description'), id: lk.id, forecast_answer: lk.slot ?? null,
        kind: lk.kind.replace('realizes-forecast', 'realizes_forecast'), provenance: lk.p, source_event_id: lk.src,
        target_event_id: lk.dst, uncertainty: UNKNOWN });
    }
  }

  const lifeOf = new Map();
  for (const b of Object.values(B)) {
    if (b.r === 'subject' && E[b.e]?.kind === 'lifecycle') lifeOf.set(b.x, b.e);
    if (b.p !== null) {
      const target = isProcess.has(b.e) ? { kind: 'process', process_id: b.e } : { kind: 'event', event_id: b.e };
      push(mm, 'event_referent_bindings', { authority: null, binding_type: BINDING_TYPE[b.r], id: b.id, interval: null,
        provenance: b.p, referent_id: b.x, role: b.r, target, uncertainty: UNKNOWN });
    }
  }

  for (const e of Object.values(E)) {
    const eid = e.id;
    if (e.kind === 'occurrence' || e.kind === 'lifecycle') {
      const parts = Object.fromEntries(bindingsOf(eid).filter((b) => b.p === null).map((b) => [b.r, b.x]));
      if (flags(eid).subject_field_repeats_binding) parts.subject = bindingsOf(eid).find((b) => b.r === 'subject').x;
      push(mm, 'events', { boundary: e.ext.boundary ?? null, description: e.d, id: eid, interval: e.I,
        observation_process_ids: linksOf(eid).filter((lk) => lk.kind === 'about' && !('id' in lk)).map((lk) => lk.dst).sort(),
        participants: parts, process_ids: linksOf(eid).filter((lk) => lk.kind === 'updates').map((lk) => lk.dst).sort(),
        provenance: e.p.notes, region: e.ext.region ?? null, substrate: null, levels: e.S.levels });
      for (const root of e.L) push(mm, 'context_roots', { event_id: eid, kind: root.root, provenance: root.p });
    } else if (e.kind === 'assessment' && 'importance' in e.S) {
      const s = e.S.importance;
      push(mm, 'event_importance', { event_id: linksOf(eid)[0].dst, holder: s.holder, id: eid, level: s.level,
        provenance: e.p.notes, reason: text(eid, 'reason'), scale_id: s.scale });
    } else if (e.kind === 'assessment') {
      const s = e.S.cause;
      push(mm, 'cause_questions', { actual: s.actual, contrast: s.contrast, evidence_cutoff: e.p.evidence_cutoff ?? null,
        holder: s.holder, id: eid, measure: s.measure, outcome_event_id: linksOf(eid)[0].dst, provenance: e.p.notes, reason: text(eid, 'reason') });
      for (const a of s.without) {
        push(mm, 'cause_assessments', { id: a.id, provenance: a.p, question_id: eid, reason: text(a.id, 'reason'),
          relation_id: a.link, role: a.role ?? null, without: a.value, without_band: a.band });
      }
    }
  }

  for (const th of Object.values(st.thing)) {
    const lc = lifeOf.get(th.id) ?? null;
    const iv = flags(th.id).repeats_interval ? E[lc].I : th.ext?.interval ?? null;
    push(mm, 'referents', { authority: null, boundary: th.boundary, continuity_criterion: th.continuity, id: th.id, interval: iv,
      lifecycle_event_id: lc, provenance: th.p, uncertainty: UNKNOWN });
  }

  for (const c of Object.values(st.concept)) {
    if (c.G[0].kind === 'scale') {
      push(mm, 'importance_scales', { audience: c.N[0], concept_id: c.Rel[0]?.target ?? null, id: c.id, levels: c.G[0].levels, provenance: c.p.notes });
      continue;
    }
    push(mm, 'concepts', { boundary: c.Constr, differentia: c.G[0].differentia, direction_families: [], id: c.id, label: c.N[0],
      observation_methods: [], provenance: c.p.notes, state_schema: {}, withdrawn: c.p.withdrawn ?? null });
    for (const rel of c.Rel) {
      push(mm, 'abstract_relations', { id: rel.id, kind: rel.kind, label: rel.label, provenance: rel.p, source_concept_id: c.id,
        target_concept_id: rel.target, withdrawn: rel.withdrawn ?? null });
    }
    for (const g of c.G.slice(1)) {
      push(mm, 'abstract_cuts', { child_concept_ids: g.parts, id: g.id, lens: g.lens, parent_concept_id: c.id, provenance: g.p, query: g.question });
    }
  }

  for (const c of Object.values(st.cut)) {
    if (c.pi === 'encapsulation') {
      const children = c.answers.map((a) => ({ authority: null, interval: null, provenance: E[a.a].p.notes, referent_id: a.k,
        relation: E[a.a].S.relation, uncertainty: UNKNOWN }));
      push(mm, 'encapsulation_cuts', { authority: null, children, id: c.id, lens: c.Constr, parent_referent_id: B[`${c.answers[0].a}::whole`].x,
        provenance: c.p.notes, query: c.q, residual: c.remainder.a, resolution: c.ext.resolution, uncertainty: UNKNOWN });
    } else {
      const answers = c.answers.map((a) => ({ key: a.k, weight: a.w, ...a.a }));
      answers.splice(flags(c.id).remainder_at ?? answers.length, 0, { key: c.remainder.k, weight: c.remainder.w, ...c.remainder.a });
      push(mm, 'normalized_cuts', { answers, id: c.id, parent_event_id: c.P, provenance: c.p.notes, question: c.q, unit: c.u, conditioning: c.h });
    }
  }

  for (const z of Object.values(st.realization)) {
    if (z.p === null) continue;
    push(mm, 'realizations', { abstract_cut_id: z.g, authority: null, concept_id: z.c, degree: 1, id: z.id, process_roles: z.sigma.processes,
      parameters: z.ext ? { principal: z.ext.principal } : {}, physical_cut_id: null, provenance: z.p.notes, purpose: z.purpose,
      referent_roles: z.sigma.things, roles: z.sigma.events, uncertainty: UNKNOWN, viewpoint: z.P });
  }

  return { id: st.model.id, schema: st.model.format[0], time_unit: st.model.clock, revision: st.model.commit, initial_claims: [], ...out,
    meaning_model: { schema: st.model.format[1], physical_cuts: [], ...mm } };
}

/// A missing key and a null are the same thing in the host's files.
function norm(v) {
  if (Array.isArray(v)) return v.map(norm);
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).filter(([, x]) => x !== null && x !== undefined).map(([k, x]) => [k, norm(x)]));
  return v;
}

/// Compares two host models collection by collection (records matched by id), and returns one row per collection.
export function compareModels(a, b) {
  const rows = [];
  const pairs = [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => k !== 'meaning_model').sort().map((k) => [k, a[k], b[k]]);
  const am = a.meaning_model ?? {}, bm = b.meaning_model ?? {};
  for (const k of [...new Set([...Object.keys(am), ...Object.keys(bm)])].sort()) pairs.push([`mm.${k}`, am[k], bm[k]]);
  for (const [k, x, y] of pairs) {
    if (Array.isArray(x) || Array.isArray(y)) {
      const key = k === 'mm.context_roots' ? 'event_id' : 'id';
      const dx = new Map((x ?? []).map((r) => [r[key], norm(r)])), dy = new Map((y ?? []).map((r) => [r[key], norm(r)]));
      const ok = [...dx].filter(([id, r]) => isDeepStrictEqual(r, dy.get(id))).length;
      const differ = [...dx].filter(([id, r]) => !isDeepStrictEqual(r, dy.get(id))).map(([id]) => id);
      rows.push({ collection: k, records: (x ?? []).length, rebuilt: (y ?? []).length, identical: ok,
        same: ok === dx.size && dx.size === dy.size && dx.size === (x ?? []).length, differ: differ.slice(0, 3) });
    } else {
      const same = isDeepStrictEqual(norm(x ?? null), norm(y ?? null));
      rows.push({ collection: k, records: 1, rebuilt: 1, identical: same ? 1 : 0, same, differ: [] });
    }
  }
  return { rows, identical: rows.every((r) => r.same) };
}

/// Checks that the store holds only the grammar's slots (anything else under `ext`) and counts what sits under ext.
export function storeCounts(st) {
  const ext = {};
  for (const [form, slots] of Object.entries(SLOTS)) {
    for (const rec of Object.values(st[form])) {
      const extra = Object.keys(rec).filter((k) => !slots.includes(k) && k !== 'ext');
      if (extra.length) fail(`slots ${extra.join(', ')} on ${form} ${rec.id}`);
      for (const k of Object.keys(rec.ext ?? {})) ext[`${form}.${k}`] = (ext[`${form}.${k}`] ?? 0) + 1;
    }
  }
  const links = {};
  for (const lk of st.link) {
    links[lk.kind] = (links[lk.kind] ?? 0) + 1;
    for (const k of Object.keys(lk.ext ?? {})) ext[`link.${k}`] = (ext[`link.${k}`] ?? 0) + 1;
  }
  const forms = Object.fromEntries(['concept', 'thing', 'event', 'binding', 'cut', 'realization', 'understanding'].map((f) => [f, Object.keys(st[f]).length]));
  forms.link = st.link.length;
  return { forms, links, ext, offTable: Object.keys(links).filter((k) => !TABLE_LINKS.has(k)) };
}

/// The whole round trip on one host model.
export function roundTrip(model) {
  const { store, redundancy } = toSixForms(model);
  const counts = storeCounts(store);
  const rebuilt = fromSixForms(structuredClone(store), structuredClone(redundancy));
  return { store, redundancy, counts, ...compareModels(model, rebuilt) };
}

function report(source, result) {
  const { rows, identical, counts } = result;
  return [`# Six-form view`, '', `Source: \`${source}\``, '', '| Collection | Records | Rebuilt | Identical |', '|---|---|---|---|',
    ...rows.map((r) => `| ${r.collection} | ${r.records} | ${r.rebuilt} | ${r.identical}${r.same ? '' : ' **NO**'} |`),
    '', `**Rebuilt model identical to the original: ${identical ? 'yes' : 'NO'}**`, '',
    '| Form | Records |', '|---|---|', ...Object.entries(counts.forms).map(([f, n]) => `| ${f} | ${n} |`), '',
    `Links by kind: ${Object.entries(counts.links).map(([k, n]) => `${k} ${n}`).join('; ')}`,
    `Link kinds outside the grammar's table: ${counts.offTable.join(', ') || 'none'}`,
    `Values held under "ext" (no slot in the grammar): ${Object.entries(counts.ext).map(([k, n]) => `${k} ${n}`).join('; ') || 'none'}`, ''].join('\n');
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [source, outdir] = process.argv.slice(2);
  if (!source || !outdir) { console.error('usage: node scripts/six-forms.mjs <file.construction.json | model.json> <out-dir>'); process.exit(2); }
  const result = roundTrip(headModel(JSON.parse(readFileSync(source, 'utf8'))));
  mkdirSync(outdir, { recursive: true });
  writeFileSync(join(outdir, 'six-forms.json'), JSON.stringify(result.store));
  writeFileSync(join(outdir, 'tool-redundancy.json'), JSON.stringify(result.redundancy, null, 1));
  const text = report(source, result);
  writeFileSync(join(outdir, 'report.md'), text);
  console.log(text);
  for (const r of result.rows.filter((r) => !r.same)) console.log(`DIFFERS ${r.collection}: ${r.differ.join(', ')}`);
  process.exit(result.identical ? 0 : 1);
}
