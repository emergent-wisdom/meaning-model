import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkModel } from '../src/model-integrity.mjs';
import { checkFile } from '../src/check-file.mjs';
import { seededFrom } from '../src/copied-start.mjs';
import { encodeHistoryModels, expandedHistoryDigest, HISTORY_FILE_SCHEMA_V2, HISTORY_SCHEMA } from '../src/construction-files.mjs';

const first = { time: 12, value: 5, lower: 4, upper: 6, tag: 'source' };
const dated = (id, value, holder = 'census') => ({ id: id + '-' + holder, process_id: id, holder, points: [{ ...first, value }] });
const scalar = (id) => ({
  id, value_type: { kind: 'scalar' }, unit: 'people', initial_value: { kind: 'scalar', value: 5 },
  uncertainty: { kind: 'interval', lower: 4, upper: 6 }, support: [seededFrom(first)],
  provenance: ['source: opened by life_values_record for census'],
});
const model = () => ({
  id: 'm', schema: 'life-sim-rust-model/v1', revision: { number: 0 },
  processes: [scalar('p')], value_series: [dated('p', 5)], meaning_model: {},
});
const event = (id, start, end) => ({ id, interval: { start, end } });
const link = (id, kind, from, to) => ({ id, kind, source_event_id: from, target_event_id: to });
const cut = (id) => ({ id, parent_event_id: 'issue', question: 'Which?', answers: [{ key: 'a', weight: 0.3 }, { key: 'remainder', weight: 0.7 }] });

test('copied starts compare holder, value, tag and band once per process, without mutating any data', () => {
  const m = model();
  m.value_series[0].points = [{ ...first, value: 3, tag: 'inferred', lower: 0, note: 'private explanation' }];
  m.value_series.unshift(dated('p', 5, 'mayor'));
  m.meaning_model.events = [{ id: 'e', process_ids: ['p'], levels: [{ process_id: 'p' }] }];
  const saved = structuredClone(m);
  const a = checkModel(m, { start: 'p' });
  assert.equal(a.total, 1);
  assert.deepEqual(a.preview.differences, ['value', 'tag', 'band']);
  assert.equal(a.preview.references.events.count, 1);
  assert.equal(a.preview.current.value, 5);
  assert.equal(a.preview.dated.value, 3);
  assert.equal(a.preview.holder, 'census');
  assert.equal(a.summary.starts.bandOnly, 0);
  assert.equal(JSON.stringify(a).includes('private explanation'), false);
  assert.deepEqual(m, saved);
  assert.throws(() => checkModel(m, { start: 'unwritten' }), /exact id/);
  m.value_series[1].points = [{ ...first, time: 12.00000000001 }];
  assert.equal(checkModel(m).summary.starts.unresolved, 1);
  m.value_series[1].points = [first];
  m.processes[0].uncertainty = { kind: 'unknown' };
  const b = checkModel(m).summary.starts;
  assert.equal(b.unknownToIntervalOnly, 1);
  assert.equal(b.bandOnly, 1);
  m.processes[0].provenance.push('source: opened by life_people_record for mayor');
  const c = checkModel(m, { start: 'p' });
  assert.equal(c.counts.unknown, 1);
  assert.equal(c.preview.dated, undefined);
});

test('same-unit same-holder arithmetic distinguishes tolerance, interval, residual, and incomplete coverage', () => {
  const m = model();
  m.processes[0].scale = { aggregate: 'sum' };
  m.processes.push(scalar('a'), scalar('b'), scalar('view'), { ...scalar('other'), unit: 'km' });
  m.decomposition = m.processes.slice(1).map(({ id }) => ({ id: 'd.' + id, parent: 'p', child: id, kind: id === 'view' ? 'membership_view' : 'physical_part' }));
  const point = (time, value) => ({ time, value, tag: 'sketch' });
  const series = (p, points, holder = 'census') => ({ ...dated(p, 0, holder), points });
  m.value_series = [
    series('p', [{ ...first, upper: 5.2 }, point(13, 6), point(14, 6), point(15, 5)]),
    series('a', [point(12, 3), point(13, 2), point(14, 2), point(15, 3)]),
    series('b', [point(12, 2.5), point(14, 2), point(15, 2)]),
    series('b', [point(13, 4)], 'mayor'), series('view', [point(12, 700)]), series('other', [point(12, 600)]),
  ];
  const a = checkModel(m, { section: 'totals' }), t = a.summary.totals;
  assert.equal(t.complete, 3);
  assert.equal(t.withinTolerance, 2);
  assert.equal(t.outsideInterval, 1);
  assert.equal(t.withoutInterval, 2);
  assert.equal(t.unresolvedDates, 1);
  assert.equal(t.omittedEdges, 1);
  assert.deepEqual(a.findings.map((f) => f.reason), ['outside-interval', 'possible-remainder']);
  assert.equal(a.findings[0].expected, 5.5);
  assert.equal(t.outsideWithinFloor, 0);
  m.value_series[2].points[0].value = 2.20000000002;
  const tiny = checkModel(m, { section: 'totals' });
  assert.equal(tiny.summary.totals.outsideWithinFloor, 1);
  assert.equal(tiny.summary.totals.outsideInterval, 1);
  assert.equal(tiny.findings[0].inBand, false);
  assert.ok(tiny.findings[0].distanceOutside > 0 && tiny.findings[0].distanceOutside < 1e-9);
  m.value_series[2].points[0].value = -1;
  assert.equal(checkModel(m).summary.totals.signedComparisons, 3);
  m.processes[0].scale.aggregate = 'mean';
  assert.equal(checkModel(m).summary.totals.signedComparisons, 0);
});

test('undated participation is different from disjoint spans or a point at the boundary, and binding and label count once', () => {
  const m = model(), z = m.meaning_model;
  z.referents = [{ id: 'guest', lifecycle_event_id: 'span' }, { id: 'unknown' }];
  z.events = [event('span', 0, 10), event('trip', 9, 15), event('return', 15, 16), event('meet', 10, 11), event('end', 10, 10)];
  for (const e of z.events) e.participants = { visitor: 'guest' };
  z.event_referent_bindings = [{ id: 'b', target: { event_id: 'return' }, role: 'visitor', referent_id: 'guest', interval: { start: 15, end: 15.5 } }];
  const a = checkModel(m, { section: 'lifetimes' });
  assert.equal(a.summary.lifetimes.roles, 4);
  assert.equal(a.summary.lifetimes.dated, 1);
  assert.equal(a.summary.lifetimes.within, 1);
  assert.equal(a.summary.lifetimes.noLifeLink, 1);
  assert.deepEqual(a.findings.map((r) => r.reason), ['apart', 'undatedOverlap', 'touching']);
  assert.deepEqual(a.counts, { invalid: 0, review: 1, unknown: 2 });
});

test('a late source carries its assessments and does not imply a replacement', () => {
  const m = model(), z = m.meaning_model;
  z.events = [event('later', 20, 40), event('before', 10, 14), event('boundary', 14, 14), { id: 'undated' }];
  z.cause_questions = [{ id: 'q', outcome_event_id: 'before' }];
  z.event_relations = [link('r', 'causes', 'later', 'before'), link('s', 'prevents', 'boundary', 'before'),
    link('unknown', 'enables', 'undated', 'before'), link('gone', 'constrains', 'missing', 'before')];
  z.cause_assessments = [{ id: 'weight', relation_id: 'r', question_id: 'q' }];
  const a = checkModel(m, { section: 'causes' });
  assert.equal(a.summary.causes.dated, 2);
  assert.equal(a.summary.causes.undated, 1);
  assert.equal(a.summary.causes.backward, 1);
  assert.equal(a.total, 1);
  assert.equal(a.counts.invalid, 1);
  assert.deepEqual(a.findings[0].assessments, [{ assessment: 'weight', question: 'q' }]);
  assert.equal(checkModel(m, { section: 'references' }).findings[0].reason, 'missing-event');
});

test('one finding per bad Cut and a distinct count for shared outcomes', () => {
  const m = model(), z = m.meaning_model;
  z.events = [event('issue', 0, 0), event('result', 1, 1)];
  z.normalized_cuts = [cut('one'), { ...cut('two'), conditioning: { cut_id: 'one', answer_key: 'a' } },
    { ...cut('bad'), answers: [{ key: 'a', weight: 2 }, { key: 'a', weight: -0.5 }] }];
  z.event_relations = ['one', 'two'].map((id) => ({
    ...link('r.' + id, 'realizes_forecast', 'issue', 'result'), forecast_answer: { cut_id: id, answer_key: 'a' },
  }));
  const report = checkModel(m, { section: 'cuts' });
  assert.equal(report.total, 1);
  assert.equal(report.findings[0].problems.length, 3);
  assert.equal(report.summary.cuts.resolvedCuts, 2);
  assert.equal(report.summary.cuts.sharedOutcomes, 1);
  z.normalized_cuts[1].conditioning.cut_id = 'missing';
  z.event_relations[0].forecast_answer.answer_key = 'missing';
  const page = checkModel(m, { section: 'cuts', limit: 1 });
  assert.equal(page.total, 3);
  assert.equal(page.nextOffset, 1);
  const rest = checkModel(m, { section: 'cuts', offset: page.nextOffset });
  assert.equal(rest.findings.length, 2);
  assert.equal(rest.nextOffset, null);
  assert.deepEqual(rest.summary, page.summary);
});

test('cyclic Cut conditions flag only the cycle, once per Cut', () => {
  const m = model(), z = m.meaning_model;
  z.events = [event('issue', 0, 0)];
  z.normalized_cuts = [['leaf', 'a'], ['a', 'b'], ['b', 'a'], ['itself', 'itself']].map(([id, parent]) => ({
    ...cut(id), conditioning: { cut_id: parent, answer_key: 'a' },
  }));
  const a = checkModel(m, { section: 'cuts' });
  assert.equal(a.summary.cuts.invalid, 3);
  assert.deepEqual(a.findings.map((row) => row.id), ['a', 'b', 'itself']);
  assert.ok(a.findings.every((row) => row.problems[0] === 'cyclic conditioning'));
});

const temporary = (t) => {
  const dir = fs.mkdtempSync(join(tmpdir(), 'mm-integrity-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
};
const hash = (n) => n.toString(16).padStart(64, '0');
function history() {
  const a = model();
  a.meaning_model.events = [event('issue', 1, 2), event('result', 11, 12)];
  a.meaning_model.normalized_cuts = [cut('forecast')];
  const b = structuredClone(a);
  b.revision = { number: 1, previous_model_hash: hash(1) };
  b.value_series[0].points[0].value = 6;
  b.meaning_model.events[0].interval = { start: 5, end: 6 };
  b.meaning_model.normalized_cuts[0].answers = [{ key: 'a', weight: 0.6 }, { key: 'remainder', weight: 0.4 }];
  b.meaning_model.event_relations = [{ ...link('r', 'realizes_forecast', 'issue', 'result'), forecast_answer: { cut_id: 'forecast', answer_key: 'a' } }];
  const other = { ...a, id: 'sibling' };
  const doc = { schema: HISTORY_SCHEMA, graphId: 'g', headGraphHash: hash(6), revisionCount: 3,
    revisions: [{ graphHash: hash(4), definition: { source: { kind: 'model', model_hash: hash(2) } } },
      { graphHash: hash(5), definition: { source: { kind: 'model', model_hash: hash(3) } } },
      { graphHash: hash(6), delta: { revision: { previous_graph_hash: hash(4) } } }],
    models: [a, b, other].map((definition, i) => ({ definition, modelHash: hash(i + 1) })) };
  doc.bundleSha256 = expandedHistoryDigest(doc);
  return doc;
}

test('the bound ancestry, changes of date, resolved forecasts, and exact start trace survive both history encodings', async (t) => {
  const dir = temporary(t), file = join(dir, 'history.json'), doc = history();
  for (const candidate of [doc, { ...doc, schema: HISTORY_FILE_SCHEMA_V2, models: encodeHistoryModels(doc.models) }]) {
    fs.writeFileSync(file, JSON.stringify(candidate));
    const a = await checkFile(file, ['--section=history', '--start=p']);
    assert.equal(a.modelHash, hash(2));
    assert.equal(a.graphHash, hash(6));
    assert.equal(a.summary.history.revisionsChecked, 2);
    assert.deepEqual(a.findings.map((f) => f.reason), ['event-moved', 'resolved-cut-changed']);
    assert.equal(a.preview.history.changes, 2);
    assert.equal(a.preview.history.samples[1].state.dated.value, 6);
    assert.equal(a.preview.history.samples[1].state.initial, 5);
  }
  const words = structuredClone(doc);
  const revised = words.models[1].definition.meaning_model.normalized_cuts[0];
  revised.answers = cut('forecast').answers;
  revised.answers[0].meaning = 'Same weight, different meaning';
  words.bundleSha256 = expandedHistoryDigest(words);
  fs.writeFileSync(file, JSON.stringify(words));
  assert.equal((await checkFile(file)).summary.history.forecastChanges, 1);
  doc.models[1].definition.id = 'tampered';
  fs.writeFileSync(file, JSON.stringify(doc));
  await assert.rejects(checkFile(file), /checksum/);
  doc.revisions[2].delta.revision.previous_graph_hash = hash(6);
  fs.writeFileSync(file, JSON.stringify(doc));
  await assert.rejects(checkFile(file), /head graph/);
});

test('the local check command creates no store, rejects unknown options, and accepts only exported data', async (t) => {
  const dir = temporary(t), file = join(dir, 'model.json'), database = join(dir, 'should-not-open.sqlite');
  const data = JSON.stringify(model());
  fs.writeFileSync(file, data);
  const command = fileURLToPath(new URL('../bin/meaning-model-mcp.mjs', import.meta.url));
  const result = spawnSync(process.execPath, [command, '--check-model', file, '--start=p'], {
    env: { ...process.env, LIFE_SIM_STATE_FILE: database, LIFE_SIM_ENGINE_BIN: join(dir, 'no-engine') }, encoding: 'utf8',
  });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(JSON.parse(result.stdout).preview.id, 'p');
  assert.equal(fs.readFileSync(file, 'utf8'), data);
  assert.deepEqual(fs.readdirSync(dir), ['model.json']);
  await assert.rejects(checkFile(file, ['--apply']), /Unknown/);
  await assert.rejects(checkFile(file, ['--section=history']), /unavailable/);
  await assert.rejects(checkFile(file, ['--limit=0']), /limit/);
  await assert.rejects(checkFile(file, ['--offset=12.1']), /numeric/);
  fs.writeFileSync(file, 'SQLite format 3\0');
  await assert.rejects(checkFile(file), /database/);
  fs.writeFileSync(file, 'not JSON');
  await assert.rejects(checkFile(file), /UTF-8/);
  assert.throws(() => checkModel({}), /typed model/);
  const m = model();
  m.value_series.push({ ...m.value_series[0], id: 'second' });
  assert.throws(() => checkModel(m), /duplicate series/);
});
