// The file checker has no engine or store connection. Only follow the selected graph's model
// ancestry. A later model in the file may be an author, another world, or a sibling branch.
import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { open } from 'node:fs/promises';
import { isDeepStrictEqual } from 'node:util';
import { planHistoryModels, expandHistoryModels, expandedHistoryDigest, MAX_HISTORY_FILE_BYTES } from './construction-files.mjs';
import { copiedStart, startingBand } from './copied-start.mjs';
import { checkModel, disjoint } from './model-integrity.mjs';

function binding(doc) {
  if (!Array.isArray(doc.revisions) || doc.revisions.length !== doc.revisionCount) throw new Error('Missing graph revisions.');
  const graphs = new Map();
  for (const entry of doc.revisions) {
    if (!entry.graphHash || graphs.has(entry.graphHash) || !!entry.definition === !!entry.delta) throw new Error('Ambiguous graph revision.');
    graphs.set(entry.graphHash, entry.definition ?? entry.delta);
  }
  let hash = doc.headGraphHash;
  const seen = new Set();
  while (hash && !seen.has(hash)) {
    seen.add(hash);
    const graph = graphs.get(hash);
    if (!graph) break;
    if (graph.source) {
      if (graph.source.kind !== 'model') break;
      return graph.source.model_hash;
    }
    hash = graph.revision?.previous_graph_hash;
  }
  throw new Error('Cannot determine the model bound to this head graph.');
}

// Only the selected process is followed through time. Omit notes and unrelated text.
function startAt(model, id) {
  const p = model.processes.find((p) => p.id === id);
  if (!p) return null;
  const source = copiedStart(p);
  const series = source && !source.unresolved
    ? model.value_series?.find((s) => s.process_id === id && s.holder === source.holder) : null;
  const q = series?.points.find((p) => p.time === source.time);
  return { unit: p.unit, source, initial: p.initial_value?.value, uncertainty: p.uncertainty,
    dated: q ? { series: series.id, value: q.state ?? q.value, tag: q.tag, uncertainty: startingBand(q) } : null };
}

function checkHistory(doc, options) {
  const plan = planHistoryModels(doc);
  const modelHash = binding(doc), graphHash = doc.headGraphHash;
  const index = new Map(doc.models.map((m, i) => [m.modelHash, i]));
  const ancestry = new Set();
  let hash = modelHash;
  while (hash && index.has(hash)) {
    if (ancestry.has(hash)) throw new Error('Cycle in model ancestry.');
    ancestry.add(hash);
    const entry = doc.models[index.get(hash)];
    hash = entry.delta ? entry.baseModelHash : entry.definition.revision?.previous_model_hash;
  }
  if (!ancestry.size) throw new Error('History lacks its bound model.');
  const summary = { revisionsChecked: 0, earlierParentMissing: !!hash, disjointMoves: 0, forecastChanges: 0 };
  const history = { summary, findings: [], trace: { changes: 0, samples: [] } };
  let head, prior, last = null;
  const events = new Map();
  const forecasts = new Map();
  // Compare only identified forecast Cuts. The model may hold other perfectly revisable questions.
  function* walk() {
    for (const item of expandHistoryModels(doc, plan)) {
      if (ancestry.has(item.modelHash)) {
        const m = item.definition, parent = m.revision?.previous_model_hash;
        if ((prior ?? hash ?? null) !== (parent ?? null)) throw new Error('Model history does not follow its declared parents.');
        prior = item.modelHash;
        const revision = m.revision?.number, z = m.meaning_model ?? {};
        summary.revisionsChecked++;
        for (const e of z.events ?? []) {
          const earlier = events.get(e.id);
          if (earlier && disjoint(earlier.interval, e.interval)) {
            summary.disjointMoves++;
            history.findings.push({ reason: 'event-moved', id: e.id, revision, previousRevision: earlier.revision,
              previous: earlier.interval, current: e.interval });
          }
          if (!earlier || !isDeepStrictEqual(earlier.interval, e.interval)) events.set(e.id, { revision, interval: e.interval });
        }
        const settled = new Set((z.event_relations ?? []).filter((r) => r.kind === 'realizes_forecast').map((r) => r.forecast_answer?.cut_id));
        for (const c of z.normalized_cuts ?? []) {
          const previous = forecasts.get(c.id);
          const answers = new Map(c.answers.map((a) => [a.key, { weight: a.weight, meaning: a.meaning }]));
          if (!previous) forecasts.set(c.id, { revision, answers, unit: c.unit, question: c.question, parent: c.parent_event_id, changed: null, flagged: false });
          const first = forecasts.get(c.id);
          if (first.changed === null && (c.question !== first.question || c.unit !== first.unit || c.parent_event_id !== first.parent || !isDeepStrictEqual(first.answers, answers))) first.changed = revision;
          if (!first.flagged && first.changed !== null && settled.has(c.id)) {
            first.flagged = true;
            summary.forecastChanges++;
            history.findings.push({ reason: 'resolved-cut-changed', id: c.id, firstRevision: first.revision, revision: first.changed });
          }
        }
        if (options.start) {
          const state = startAt(m, options.start);
          if (!isDeepStrictEqual(last, state)) {
            const trace = history.trace;
            trace.changes++;
            if (trace.samples.length >= 8) trace.samples.splice(4, 1);
            trace.samples.push({ revision, state });
            last = state;
          }
        }
        if (item.modelHash === modelHash) head = m;
      }
      yield item;
    }
  }
  const digest = expandedHistoryDigest(doc, plan, walk());
  if (!doc.bundleSha256 || digest !== doc.bundleSha256) throw new Error('History bundle checksum missing or different. Check the original export.');
  if (!head || prior !== modelHash) throw new Error('Missing or unordered model ancestry.');
  return { bundleSha256: digest, ...checkModel(head, { ...options, modelHash, graphHash, history }) };
}

export async function checkFile(path, args = []) {
  if (!path || path.startsWith('--')) throw new Error('Give the path to a frozen model or construction JSON file.');
  const options = {};
  for (const arg of args) {
    const [, key, value] = arg.match(/^--(offset|limit|start|section)=(.+)$/u) ?? [];
    if (!key || Object.hasOwn(options, key)) throw new Error('Unknown or repeated check option. See --help.');
    if (key === 'offset' || key === 'limit') {
      if (!/^\d+$/u.test(value)) throw new Error('Invalid numeric check option.');
      options[key] = Number(value);
    } else options[key] = value;
  }
  // Opening a pipe for a blocking read would hang before we could reject it.
  const file = await open(path, constants.O_RDONLY | constants.O_NONBLOCK);
  let bytes;
  try {
    const stat = await file.stat();
    if (!stat.isFile() || stat.size > MAX_HISTORY_FILE_BYTES) throw new Error('Check a regular JSON file up to 480 MiB. For larger constructions inspect the stored model.');
    const header = Buffer.alloc(16);
    await file.read(header, 0, header.length, 0);
    if (header.toString('ascii').startsWith('SQLite format')) throw new Error('Use an exported JSON model or construction. A database is not an export.');
    bytes = await file.readFile();
    const after = await file.stat();
    if (stat.size !== bytes.length || stat.mtimeMs !== after.mtimeMs || stat.ctimeMs !== after.ctimeMs) throw new Error('The input changed during the check. Use a frozen export.');
  } finally { await file.close(); }
  let doc;
  try { doc = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)); }
  catch { throw new Error('Expected a UTF-8 JSON export.'); }
  const fileSha256 = createHash('sha256').update(bytes).digest('hex');
  if (doc?.models) return { fileSha256, ...checkHistory(doc, options) };
  return { fileSha256, ...checkModel(doc?.model ?? doc, { ...options, modelHash: doc?.modelHash }) };
}
