// Looking things up in a model without reading it whole: exact records by id, a search by words or by time, or one kind
// of record listed. An agent that needs what it recorded earlier (the wording of a Cut, the fields of a relation, the
// span of an Event) asks here, and reads the model whole only when it wants to find its bearings again.
//
// It reads every collection of the stored definition: the meaning layer (Events, Things, Cuts, relations, bindings,
// concepts, cause questions) and, beside it, the processes, what each is part of, dependencies, laws and initial claims
// (dated values are read with life_values_query). A record comes back as the model
// stores it, under the name of its collection, which is also where it goes in a change (upsert.<collection>). Asked by
// id, a record also says what it refers to and what refers to it, so the records around it are one more call away.
import { meaningModelCollections, meaningRecordId, recordInTime, recordSummary, recordWords } from './service.mjs';
import { storedSeries } from './series-record.mjs';
import { textStart } from './paging.mjs';

const BESIDE = Object.freeze(['processes', 'decomposition', 'dependencies', 'laws', 'initial_claims']);
export const LOOKUP_COLLECTIONS = Object.freeze([...meaningModelCollections, ...BESIDE]);
// What one result holds at most, so that it is read in the reply and not written to a file.
const RESULT_CHARACTERS = 36_000;
const REFERRED = 12;
const REFERS = 30;
const CLOSEST = 5;
const READINGS = 120;
const SERIES_LISTED = 300;

const count = (value) => Number(value).toLocaleString('en-US');
const strings = (value, into = new Set()) => {
  if (typeof value === 'string') { into.add(value); return into; }
  if (Array.isArray(value)) { for (const item of value) strings(item, into); return into; }
  if (value && typeof value === 'object') for (const item of Object.values(value)) strings(item, into);
  return into;
};

// Every record of the definition with the collection it is stored in.
function everyRecord(model) {
  const meaning = model?.meaning_model ?? {};
  const out = [];
  for (const collection of LOOKUP_COLLECTIONS) {
    const records = BESIDE.includes(collection) ? model?.[collection] : meaning[collection];
    for (const definition of Array.isArray(records) ? records : []) {
      if (!definition || typeof definition !== 'object') continue;
      const id = BESIDE.includes(collection) ? definition.id : meaningRecordId(collection, definition);
      if (typeof id === 'string' && id) out.push({ collection, id, definition });
    }
  }
  return out;
}

// One line for a record. A process is named by its scale, as the directory of measures names it.
function line({ collection, definition }) {
  if (collection !== 'processes') return recordSummary(collection, definition);
  const name = definition.scale?.label ?? null; const meaning = definition.scale?.semantic_role ?? null;
  return { collection, id: definition.id, ...(name ? { name } : {}), ...(definition.unit ? { unit: definition.unit } : {}),
    ...(meaning && meaning !== name ? { snippet: meaning.length > 160 ? `${textStart(meaning, 159)}…` : meaning } : {}) };
}

// What a process is part of and how far its values reach: what its own record does not say.
function aboutProcess(model, processId) {
  const edges = model?.decomposition ?? [];
  const parents = edges.filter((edge) => edge.child === processId).map((edge) => edge.parent);
  const parts = edges.filter((edge) => edge.parent === processId).map((edge) => edge.child);
  const series = (model?.value_series ?? []).filter((item) => item.process_id === processId);
  const times = series.flatMap((item) => (item.points ?? []).map((point) => point.time)).filter(Number.isFinite);
  return { ...(parents.length ? { partOf: parents } : {}), ...(parts.length ? { parts: parts.slice(0, REFERS), ...(parts.length > REFERS ? { moreParts: parts.length - REFERS } : {}) } : {}),
    values: times.length, ...(times.length ? { span: [Math.min(...times), Math.max(...times)] } : {}),
    holders: [...new Set(series.map((item) => item.holder).filter(Boolean))], readValuesWith: 'life_values_query processIds' };
}

// The series of readings a model holds (life_series_record): for each, whom it follows, its question, unit and answers,
// and every reading's stretch of time and shares, with the stretches between readings that none covers. A withdrawn
// reading is history: it counts in none of these and is listed apart, with its reason. With no ids it is a directory:
// one line per series, which text narrows by id, subject or question.
const clip = (text, length) => { const flat = String(text ?? '').replace(/\s+/gu, ' ').trim(); return flat.length > length ? `${textStart(flat, length - 1)}…` : flat; };
const number = (value) => Number(Number(value).toFixed(6));
export function readSeries(model, { ids = [], text, from, to, offset = 0, limit = SERIES_LISTED } = {}) {
  const mm = model?.meaning_model ?? {};
  const events = new Map((mm.events ?? []).map((event) => [event.id, event]));
  const bySeries = new Map();
  for (const cut of mm.normalized_cuts ?? []) {
    const seriesId = /^cut\.series\.([a-z0-9_-]+)\./u.exec(cut.id ?? '')?.[1];
    if (!seriesId) continue;
    if (!bySeries.has(seriesId)) bySeries.set(seriesId, []);
    bySeries.get(seriesId).push(cut);
  }
  const subjectOf = (cuts) => cuts.map((cut) => [events.get(cut.parent_event_id)?.participants?.subject].flat().find((id) => typeof id === 'string')).find(Boolean) ?? null;
  const stretches = (cuts) => cuts.map((cut) => ({ cut, interval: events.get(cut.parent_event_id)?.interval })).filter((item) => item.interval)
    .sort((a, b) => a.interval.start - b.interval.start || b.interval.end - a.interval.end);
  const spanOf = (list) => (list.length ? [number(Math.min(...list.map((item) => item.interval.start))), number(Math.max(...list.map((item) => item.interval.end)))] : null);
  if (!ids.length) {
    const wanted = typeof text === 'string' ? text.toLowerCase().split(/\s+/u).filter(Boolean) : [];
    const rows = [...bySeries].map(([id, cuts]) => { const current = cuts.filter((cut) => !cut.withdrawn); const span = spanOf(stretches(current));
      return { id, subject: subjectOf(cuts), question: clip(cuts[0].question, 140), readings: current.length, ...(span ? { span } : {}),
        ...(current.length < cuts.length ? { withdrawn: cuts.length - current.length } : {}) }; })
      .filter((row) => wanted.every((word) => `${row.id} ${row.subject ?? ''} ${row.question}`.toLowerCase().includes(word)))
      .sort((a, b) => String(a.subject).localeCompare(String(b.subject)) || a.id.localeCompare(b.id));
    const shown = rows.slice(offset, offset + limit);
    const nextOffset = offset + shown.length < rows.length ? offset + shown.length : null;
    return { schema: 'meaning-model-lookup/v1', revision: model?.revision?.number ?? null, seriesInModel: bySeries.size, matched: rows.length, series: shown, nextOffset,
      next: `Read a series whole with series: [its id]: its answers, every reading's stretch and shares, and the gaps. Add readings with life_series_record and series: { id } alone.${nextOffset !== null ? ` More: pass offset ${nextOffset}, or narrow with text.` : ''}` };
  }
  const asked = [...new Set(ids)];
  const within = ({ start, end }) => (from === undefined || end >= from) && (to === undefined || start <= to);
  const out = []; let characters = 0; let cut = 0;
  for (const id of asked.filter((item) => bySeries.has(item))) {
    const cuts = bySeries.get(id);
    const definition = storedSeries(model, id);
    const all = stretches(cuts.filter((item) => !item.withdrawn));
    const withdrawn = stretches(cuts.filter((item) => item.withdrawn)).filter((item) => within(item.interval));
    // The stretches no reading covers, between the first reading's start and the last one's end.
    const gaps = []; let covered = all[0]?.interval.end ?? null;
    for (const { interval } of all) { if (interval.start > covered) gaps.push([number(covered), number(interval.start)]); covered = Math.max(covered, interval.end); }
    const chosen = all.filter((item) => within(item.interval));
    const under = [...new Set((mm.event_relations ?? []).filter((relation) => relation.id.startsWith(`relation.series.${id}.`) && relation.kind === 'contains').map((relation) => relation.source_event_id))];
    const row = { id, subject: subjectOf(cuts), ...(under.length ? { under: under.length === 1 ? under[0] : under } : {}), question: definition.question, unit: definition.unit,
      answers: definition.answers.map((answer) => ({ key: answer.key, meaning: answer.meaning, ...(answer.refersTo ? { refersTo: answer.refersTo } : {}) })),
      ...(definition.remainder ? { remainder: definition.remainder.meaning } : {}), ...(definition.conditionedOn ? { opens: definition.conditionedOn } : {}),
      readings: all.length, ...(spanOf(all) ? { span: spanOf(all) } : {}), gaps,
      intervals: chosen.slice(0, READINGS).map(({ cut: reading, interval }) => ({ start: number(interval.start), end: number(interval.end),
        shares: Object.fromEntries((reading.answers ?? []).filter((answer) => answer.weight).map((answer) => [answer.key, number(answer.weight)])),
        tag: String(reading.provenance?.[0] ?? '').split(':')[0], why: clip(String(reading.provenance?.[0] ?? '').split(': ').slice(1).join(': '), 100) })),
      ...(chosen.length > READINGS ? { moreIntervals: chosen.length - READINGS } : {}),
      ...(withdrawn.length ? { withdrawn: withdrawn.slice(0, READINGS).map(({ cut: reading, interval }) => ({ start: number(interval.start), end: number(interval.end), reason: clip(reading.withdrawn.reason, 100) })) } : {}),
      ...(withdrawn.length > READINGS ? { moreWithdrawn: withdrawn.length - READINGS } : {}) };
    const size = JSON.stringify(row).length;
    if (out.length && characters + size > RESULT_CHARACTERS) { cut += 1; continue; }
    out.push(row); characters += size;
  }
  const notFound = asked.filter((item) => !bySeries.has(item));
  const closest = Object.fromEntries(notFound.map((item) => [item, [...bySeries.keys()].filter((id) => item.split(/[-_]/u).some((part) => part.length >= 3 && id.includes(part))).slice(0, CLOSEST)]).filter(([, list]) => list.length));
  return { schema: 'meaning-model-lookup/v1', revision: model?.revision?.number ?? null, series: out,
    ...(cut ? { notShown: cut, notShownReason: 'More than one reply holds: ask for fewer series at a time, or narrow with from and to.' } : {}),
    ...(notFound.length ? { notFound, ...(Object.keys(closest).length ? { closest } : {}) } : {}),
    next: 'Add readings with life_series_record and series: { id } alone (the question, unit and answers are taken from the model); recording a stretch again replaces that reading.' };
}

export async function lookupModel(service, input) {
  const ids = [...new Set(input.ids ?? [])];
  const fields = input.fields ?? (ids.length ? 'full' : 'summary');
  const offset = input.offset ?? 0;
  const limit = input.limit ?? (fields === 'full' ? 20 : 60);
  const chosen = new Set(input.collections?.length ? input.collections : LOOKUP_COLLECTIONS);
  const wanted = typeof input.text === 'string' ? input.text.toLowerCase().split(/\s+/u).filter(Boolean) : [];
  const timed = input.from !== undefined || input.to !== undefined;
  const { model } = await service.inspectModel({ modelHash: input.modelHash, includeDefinition: true });
  if (input.series !== undefined) return { modelHash: input.modelHash, ...readSeries(model, { ids: input.series, text: input.text, from: input.from, to: input.to, offset, limit: input.limit }) };
  const all = everyRecord(model);
  const asked = new Set(ids);
  // A reading of a series is an Event, a Cut and a link of its own. In a search they would crowd out everything else
  // (a life read at sixteen stretches is forty-eight records), so a search counts them and the series read shows them.
  const ofReading = (record) => /^(?:event|cut|relation)\.series\./u.test(record.id);
  let readings = 0;
  const matches = all.filter((record) => chosen.has(record.collection)
    && (!asked.size || asked.has(record.id))
    && (!wanted.length || wanted.every((word) => recordWords(record.definition).includes(word) || record.id.toLowerCase().includes(word)))
    && (!timed || recordInTime(record.definition, input.from, input.to))
    && (asked.size || !ofReading(record) || (readings += 1, false)));
  // Records asked for by id come in the order they were asked for.
  if (asked.size) matches.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
  // Records of a span of time come in the order they begin, the longer first.
  else if (timed) matches.sort((a, b) => (a.definition.interval?.start ?? Infinity) - (b.definition.interval?.start ?? Infinity) || (b.definition.interval?.end ?? 0) - (a.definition.interval?.end ?? 0));

  // What refers to a record asked for by id, and what it refers to: the records around it, by id.
  const page = matches.slice(offset, offset + limit);
  const around = new Map();
  if (asked.size && fields === 'full') {
    const known = new Map(); for (const record of all) if (!known.has(record.id)) known.set(record.id, record.collection);
    const targets = [...new Set(page.map((record) => record.id))];
    const referred = new Map(targets.map((id) => [id, new Map()]));
    for (const record of all) {
      const held = strings(record.definition);
      for (const id of targets) {
        if (record.id === id || !held.has(id)) continue;
        const by = referred.get(id); by.set(record.collection, [...(by.get(record.collection) ?? []), record.id]);
      }
    }
    for (const record of page) {
      const refers = [...strings(record.definition)].filter((value) => value !== record.id && known.has(value));
      const by = [...referred.get(record.id)].map(([collection, list]) => [collection, { ids: list.slice(0, REFERRED), ...(list.length > REFERRED ? { more: list.length - REFERRED } : {}) }]);
      around.set(record.id, { ...(refers.length ? { refersTo: refers.slice(0, REFERS), ...(refers.length > REFERS ? { moreRefersTo: refers.length - REFERS } : {}) } : {}),
        ...(by.length ? { referredBy: Object.fromEntries(by) } : {}) });
    }
  }

  const items = []; let characters = 0;
  for (const record of page) {
    const item = fields === 'summary' ? line(record)
      : { collection: record.collection, id: record.id, definition: record.definition,
        ...(record.collection === 'processes' ? { about: aboutProcess(model, record.id) } : {}), ...(around.get(record.id) ?? {}) };
    const size = JSON.stringify(item).length;
    if (items.length && characters + size > RESULT_CHARACTERS) break;
    items.push(item); characters += size;
  }
  const nextOffset = offset + items.length < matches.length ? offset + items.length : null;
  const found = new Set(matches.map((record) => record.id));
  const notFound = ids.filter((id) => !found.has(id));
  // For an id the model does not hold: the ids nearest to it, by its last part.
  const closest = Object.fromEntries(notFound.map((id) => {
    const tail = id.split('.').filter(Boolean).at(-1)?.toLowerCase() ?? '';
    return [id, tail.length >= 3 ? all.filter((record) => record.id.toLowerCase().includes(tail)).slice(0, CLOSEST).map((record) => record.id) : []];
  }).filter(([, list]) => list.length));
  const byCollection = {};
  for (const record of matches) byCollection[record.collection] = (byCollection[record.collection] ?? 0) + 1;
  return { schema: 'meaning-model-lookup/v1', modelHash: input.modelHash, revision: model?.revision?.number ?? null,
    matched: matches.length, shown: items.length, ...(Object.keys(byCollection).length > 1 ? { matchedIn: byCollection } : {}), nextOffset, fields, items,
    ...(notFound.length ? { notFound, ...(Object.keys(closest).length ? { closest } : {}) } : {}),
    ...(readings ? { seriesReadings: `Also matching, and not listed: ${count(readings)} record${readings === 1 ? '' : 's'} of series readings. Read a series with series (an empty list lists them all).` } : {}),
    next: fields === 'summary'
      ? `${matches.length ? 'Read the ones you need whole with ids.' : 'Nothing matched: try fewer words, or leave collections out.'}${nextOffset !== null ? ` ${count(matches.length - offset - items.length)} more: pass offset ${nextOffset}, or narrow with text, from and to, or collections.` : ''}`
      : `A record is shown as the model stores it, under its collection, which is where it goes in a change (upsert.<collection>).${nextOffset !== null ? ` ${count(matches.length - offset - items.length)} more: pass offset ${nextOffset}.` : ''}` };
}
