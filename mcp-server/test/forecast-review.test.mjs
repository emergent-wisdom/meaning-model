import assert from 'node:assert/strict';
import test from 'node:test';
import { eventsChange, eventsRecordSchema } from '../src/events-record.mjs';
import { modelQuestions, readSufficientHere } from '../src/model-questions.mjs';

const review = (data, anchors, superseded = false) => readSufficientHere({
  nodes: [{ id: 'check', node_type: 'understanding.note', text: JSON.stringify({ data }) }, { id: 'later' }],
  edges: [...anchors.map(([anchor_kind, anchor_id]) => ({ source: { kind: 'node', node_id: 'check' }, relation: 'about',
    target: { kind: 'anchor', anchor_kind, anchor_id } })),
  ...(superseded ? [{ source: { kind: 'node', node_id: 'later' }, relation: 'supersedes', target: { kind: 'node', node_id: 'check' } }] : [])],
});
const model = () => ({
  processes: ['risk', 'other', 'part', 'hidden', 'four', 'five', 'six'].map((id) => ({
    id, unit: 'authored judgment', access_scopes: id === 'hidden' ? ['private'] : [],
  })),
  decomposition: [{ parent: 'risk', child: 'part' }, { parent: 'risk', child: 'hidden' }],
  value_series: [{ id: 'v', process_id: 'part', points: [{ time: 1, value: 3 }] }],
  meaning_model: {},
});
const items = (m, sufficient) => modelQuestions(m, { sufficient, limit: 80 }).questions.filter((q) => q.kind === 'concept-undivided');
const data = { schema: 'meaning-model-evidence-review/v1', kind: 'concept-undivided', reason: 'Reviewed the components.' };

test('a process review expires on changed evidence, including corrections and new components', () => {
  const m = model();
  const first = items(m)[0];
  assert.equal(first.process, 'risk');
  assert.match(first.evidenceHash, /^[a-f0-9]{64}$/u);
  const note = { ...data, evidenceHash: first.evidenceHash };
  const links = [['process', 'risk']];
  const active = review(note, links);
  const before = items(m, active);
  assert.deepEqual(before.map((q) => q.process), ['other', 'part', 'four', 'five']);
  m.value_series.push({ id: 'other', process_id: 'other', points: [{ time: 2, value: 5 }] });
  m.value_series.push({ id: 'hidden', process_id: 'hidden', points: [{ time: 3, value: 8 }] });
  assert.equal(items(m, active)[0].process, 'other');
  assert.equal(items(m, review(note, links, true))[0].process, 'risk');
  assert.equal(items(m, review(note, []))[0].process, 'risk');
  assert.equal(items(m, review(note, [['event', 'risk']]))[0].process, 'risk');
  assert.equal(items(m, review({ ...note, evidenceHash: 'invalid' }, links))[0].process, 'risk');
  assert.equal(items(m, review({ ...note, reason: ' ' }, links))[0].process, 'risk');
  m.value_series[0].points[0].value = 4;
  assert.equal(items(m, active)[0].process, 'risk');
  m.value_series[0].points[0].value = 3;
  m.decomposition.push({ parent: 'part', child: 'other' });
  assert.equal(items(m, active)[0].process, 'risk');
});

test('legacy process notes can name the single authored process in a question', () => {
  const legacy = review({ ...data, schema: 'meaning-model-sufficient/v1' }, [['process', 'risk']]);
  assert.equal(items(model(), legacy)[0].process, 'other');
});

test('a comparison review needs both readings and the exact evidence', () => {
  const note = { ...data, kind: 'change-unexplored', evidenceHash: 'b'.repeat(64) };
  const item = { kind: note.kind, cuts: ['a', 'b'], evidenceHash: note.evidenceHash };
  const anchors = [['normalized_cut', 'a'], ['normalized_cut', 'b']];
  assert.equal(review(note, anchors).covers(item), true);
  assert.equal(review(note, anchors.slice(1)).covers(item), false);
  assert.equal(review(note, anchors).covers({ ...item, evidenceHash: 'c'.repeat(64) }), false);
  assert.equal(review(note, anchors).covers({ ...item, kind: 'reading-stretch-unopened' }), false);
});

function prediction() {
  const cut = { id: 'c', parent_event_id: 'forecast', question: 'Will it rain?', unit: 'belief',
    answers: [{ key: 'yes', weight: 0.3 }, { key: 'no', weight: 0.7 }],
    provenance: ['forecast: these weights are probabilities', 'evidence cutoff: 2025', 'horizon: 2026', 'settled by: weather station'] };
  return { meaning_model: { normalized_cuts: [cut], events: [{ id: 'forecast' }, { id: 'first' }], event_relations: [
    { id: 'old', kind: 'realizes_forecast', source_event_id: 'forecast', target_event_id: 'first', forecast_answer: { cut_id: 'c', answer_key: 'no' } },
  ] } };
}
const correction = { event: 'first', answer: 'no', reason: 'The station corrected its report.' };
const recorded = (m, corrects, changes = {}) => eventsChange(m, eventsRecordSchema.parse({
  requestId: 'update', previousModelHash: '0'.repeat(64), holder: 'tester',
  events: [{ id: 'second', label: 'The station reported rain.', start: 2026, end: 2026.1,
    tag: 'source', realizes: { cut: 'c', answer: 'yes', corrects }, ...changes }],
}));

test('a measured result cannot be silently changed or replaced by an imagined observation', () => {
  const m = prediction();
  assert.throws(() => recorded(m), /corrects/u);
  assert.throws(() => recorded(m, { ...correction, answer: 'yes' }), /corrects/u);
  assert.throws(() => recorded(m, { ...correction, event: 'later' }), /corrects/u);
  assert.throws(() => recorded(m, correction, { id: 'first' }), /preserve/iu);
  assert.throws(() => recorded(m, undefined, { id: 'first', realizes: undefined }), /preserve/iu);
  assert.throws(() => recorded(m, correction, { tag: 'invented' }), /evidence/u);
  const result = recorded(m, correction);
  const edge = result.change.upsert.event_relations.find((r) => r.kind === 'realizes_forecast');
  assert.equal(edge.target_event_id, 'second');
  assert.deepEqual(JSON.parse(edge.provenance.at(-1).slice('corrects: '.length)), correction);
  assert.deepEqual(m, prediction());
});

test('a first observation needs evidence, and a story draw is still revisable', () => {
  const m = prediction();
  m.meaning_model.event_relations = [];
  assert.throws(() => recorded(m, correction), /exactly one/u);
  assert.throws(() => recorded(m, undefined, { tag: 'sketch' }), /evidence/u);
  assert.doesNotThrow(() => recorded(m));
  const story = prediction();
  story.meaning_model.normalized_cuts[0].provenance = ['invented: the choice'];
  assert.doesNotThrow(() => recorded(story, undefined, { tag: 'invented' }));
});
