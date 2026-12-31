// Retrieval must use the visible model, the selected graph revision and the records that connect them.
import assert from 'node:assert/strict';
import test from 'node:test';
import { questionContext } from '../src/question-context.mjs';
import { activeThoughtsForMoment, readNotes } from '../src/construction-record.mjs';
import { questionModel } from '../src/model-questions.mjs';
import { PREMISE_MARK } from '../src/model-lineage.mjs';

const event = (id, start, end = start) => ({ id, interval: { start, end } });
const anchor = (anchor_kind, anchor_id, path) => ({ kind: 'anchor', anchor_kind, anchor_id, path });
const ref = (node_id) => ({ kind: 'node', node_id });
const link = (source, relation, target) => ({ source: ref(source), relation, target });

function caseFile() {
  const view = { nodes: [], edges: [] };
  const model = {
    processes: [{ id: 'rent' }, { id: 'secret', access_scopes: ['private'] }],
    value_series: [
      { id: 'paid', process_id: 'rent', holder: 'tenant', points: [{ time: 1, value: 3 }, { time: 6, value: 7 }] },
      { id: 'other', process_id: 'secret', holder: 'tenant', points: [{ time: 2, value: 4 }] },
    ],
    meaning_model: {
      events: [event('offer', 1, 2), event('review', 3, 5), event('later', 6), event('before', 0)],
      event_relations: [
        { id: 'choice', kind: 'causes', source_event_id: 'offer', target_event_id: 'review' },
        { id: 'indirect', kind: 'causes', source_event_id: 'before', target_event_id: 'offer' },
      ],
    },
  };
  function add(id, kind, target, { holder = 'tenant', time = 10, extra = [], clock = 'authoring_step' } = {}) {
    view.nodes.push({ id, node_type: 'understanding.' + kind, holder, value_time: time, text: JSON.stringify({ kind, text: 'Recorded ' + id }),
      provenance: ['clock:' + clock, 'written-at-graph-revision:' + time] });
    for (const to of [target, ...extra]) if (to) view.edges.push(link(id, 'about', to));
  }
  const read = (input = {}) => questionContext(questionModel(model, []), view, input);
  return { model, view, read, add };
}
const moment = { at: 3, moment: true };
const cause = anchor('event', 'offer');
const prior = (read) => (read.revisit?.thoughts ?? []).map(t => t.id);

test('one recorded step back leaves all direct thoughts in place, even when their list is full', () => {
  const { model, view, add, read } = caseFile();
  for (let i = 0; i < 12; i++) add('direct-' + i, 'hypothesis', anchor('event', 'review'));
  add('rent-due', 'prediction', cause);
  add('terms', 'decision', cause, { holder: 'owner' });
  add('indirect', 'tension', anchor('event', 'before'));
  add('future', 'tension', anchor('event', 'later'));
  const original = structuredClone({ model, view });
  const result = read(moment);
  assert.deepEqual(result.activeThoughts, activeThoughtsForMoment(view, model, moment));
  assert.equal(result.activeThoughts.length, 8);
  assert.deepEqual(prior(result), ['rent-due', 'terms']);
  assert.deepEqual(result.revisit.thoughts[0].via, { id: 'choice', kind: 'causes', from: 'offer', to: 'review' });
  assert.equal(result.revisit.thoughts[1].holder, 'owner');
  assert.match(result.revisit.ask, /\?/u);
  assert.deepEqual({ model, view }, original);
  assert.equal(read({ ...moment, at: 5 }).revisit, undefined, 'the target has ended');
  model.meaning_model.event_relations[0].kind = 'contains';
  assert.equal(read(moment).revisit, undefined, 'containment cannot justify a cause');
});

test('scopes, clocks, future evidence and withdrawn ideas also constrain indirect recall', () => {
  const { view, add, read } = caseFile();
  add('author', 'hypothesis', cause, { time: 400 });
  add('late', 'hypothesis', cause, { clock: 'story_time', time: 4 });
  add('leaks-future', 'prediction', cause, { extra: [anchor('value_series', 'paid', '/points/1')] });
  add('looks-ahead', 'decision', cause, { extra: [anchor('event', 'later')] });
  add('secret-point', 'observation', cause, { extra: [anchor('value_series', 'other')] });
  add('secret-process', 'observation', cause, { extra: [anchor('process', 'secret')] });
  add('boundary', 'analysis', cause);
  view.nodes.at(-1).boundary = true;
  add('replaced', 'hypothesis', cause);
  add('disproved', 'prediction', cause);
  add('settled', 'question', cause);
  add('update', 'assessment');
  view.edges.push(link('update', 'supersedes', ref('replaced')), link('update', 'invalidates', ref('disproved')),
    link('update', 'answers', ref('settled')));
  assert.deepEqual(prior(read(moment)), ['author']);
  assert.ok(prior(read({ ...moment, at: 4 })).includes('late'));
});

test('without a time, carry a live prediction across reads and retire it on resolution', () => {
  const { view, read, add } = caseFile();
  add('expect', 'prediction', anchor('process', 'rent'), { time: 15 });
  add('outside', 'analysis', anchor('process', 'secret'), { time: 16 });
  add('correction', 'assessment', null, { holder: 'other' });
  view.edges.push(link('correction', 'invalidates', ref('expect')));
  assert.deepEqual(prior(read()), ['expect'], 'a different holder cannot delete this prediction');
  add('checked', 'assessment');
  view.edges.push(link('checked', 'validates', ref('expect')));
  assert.deepEqual(prior(read()), []);
  add('gone', 'revision');
  view.edges.push(link('gone', 'supersedes', ref('checked')));
  assert.deepEqual(prior(read()), ['expect']);
  assert.deepEqual(read().revisit.thoughts[0].priorCheck, {
    id: 'checked', relation: 'validates', replacedBy: 'gone', holder: 'tenant', text: 'Recorded gone',
  });
  assert.match(read().revisit.ask, /check.*replaced/iu);
  assert.equal(read({ focus: { processId: 'secret' } }).revisit, undefined);
});

test('a process in an open question recalls evidence without a story, explicit prompt or person', () => {
  const { read, add } = caseFile();
  add('basis', 'decision', anchor('process', 'rent'));
  add('private', 'decision', anchor('process', 'secret'));
  const result = read({ questions: [{ kind: 'driver-undivided', processes: ['rent'] }] });
  assert.deepEqual(prior(result), ['basis']);
  assert.equal(result.revisit.thoughts[0].about, 'process:rent');
  assert.equal(result.explore.process.id, 'rent');
});

test('a process can be read in its wider context, with the original relation types and dated accounts', () => {
  const { model, read, add } = caseFile();
  model.processes.push(...['budget', 'city', 'food', 'income'].map(id => ({ id })));
  model.decomposition = [
    { child: 'rent', parent: 'budget', kind: 'functional_refinement' },
    { child: 'food', parent: 'budget', kind: 'functional_refinement' },
    { child: 'secret', parent: 'budget', kind: 'functional_refinement' },
    { child: 'budget', parent: 'city', kind: 'membership_view' },
  ];
  model.dependencies = [{ source: 'income', target: 'budget', kind: 'constrains' }];
  add('tradeoff', 'hypothesis', anchor('process', 'budget'));
  add('unrelated', 'prediction', anchor('process', 'income'));
  model.value_series[0].points[0] = { time: 1, value: 3, lower: 2, upper: 5, tag: 'inferred' };
  const result = read({ ...moment, focus: { processId: 'rent' } });
  assert.deepEqual(prior(result), ['tradeoff']);
  const p = result.explore.process;
  assert.deepEqual(p.within, [{ id: 'budget', kind: 'functional_refinement' }, { id: 'city', kind: 'membership_view' }]);
  assert.deepEqual(p.alongside, ['food']);
  assert.deepEqual(p.readings, [{ holder: 'tenant', at: 1, value: 3, lower: 2, upper: 5, tag: 'inferred' }]);
  assert.doesNotMatch(JSON.stringify(result), /secret/u);
  assert.ok(result.explore.ask.includes('?'));
  assert.equal(read({ focus: { processId: 'secret' } }).explore, undefined);
});

test('a broader kind, a component and a dated example are different routes through a concept', () => {
  const { model, view, read, add } = caseFile();
  const mm = model.meaning_model;
  mm.concepts = ['attachment', 'care', 'friendship', 'attention', 'support', 'discarded'].map(id => ({ id, label: id }));
  const kind = (from, to) => ({ source_concept_id: from, target_concept_id: to, kind: 'specialization' });
  mm.abstract_relations = [kind('attachment', 'care'), kind('attachment', 'friendship'), { ...kind('discarded', 'care'), withdrawn: {} }];
  mm.abstract_cuts = [{ id: 'carve', parent_concept_id: 'care', child_concept_ids: ['attention', 'support'], lens: 'What care involves.',
    provenance: ['divides-process:rent', 'part:support=secret'] }];
  mm.realizations = [
    { id: 'help', purpose: 'describe', concept_id: 'care', roles: { instance: 'offer' } },
    { id: 'hindsight', purpose: 'describe', concept_id: 'care', roles: { instance: 'later' } },
  ];
  add('scope', 'decision', anchor('concept', 'attachment'));
  add('boundary', 'analysis', anchor('event', 'offer'));
  const input = { ...moment, focus: { conceptId: 'care' } };
  const result = read(input);
  const c = result.explore.concept;
  assert.equal(c.id, 'care');
  assert.deepEqual(c.broaderKinds, ['attachment']);
  assert.deepEqual(c.otherKinds, ['friendship']);
  assert.deepEqual(c.carves[0].parts, ['attention', 'support']);
  assert.deepEqual(c.examples.map(x => x.eventId), ['offer']);
  assert.deepEqual(new Set(prior(result)), new Set(['scope', 'boundary']));
  assert.doesNotMatch(JSON.stringify(result.explore), /secret|discarded|hindsight/u);
  assert.equal(read({ focus: { processId: 'rent' } }).explore.concept.id, 'care');
  view.nodes.reverse(); view.edges.reverse(); mm.realizations.reverse();
  assert.deepEqual(read(input), result, 'storage order cannot favor an example or a voice');
});

test('on returning, an outstanding prediction survives competing topics until its own holder checks it', () => {
  const { read, add, view } = caseFile();
  add('due', 'prediction', cause, { time: 1 });
  for (let i = 0; i < 12; i++) add('other-' + i, 'interpretation', anchor('process', 'rent'), { time: i + 2 });
  const input = { questions: [{ process: 'rent' }] };
  assert.equal(prior(read(input))[0], 'due');
  assert.equal(prior(read(input)).length, 3);
  assert.ok(!prior(read({ ...input, focus: { processId: 'rent' } })).includes('due'));
  add('resolution', 'review', cause);
  view.edges.push(link('resolution', 'validates', ref('due')));
  assert.ok(!prior(read(input)).includes('due'));
});

test('read back the dated basis of a claim against the same holder, excluding hindsight and other units', () => {
  const { model, read, add } = caseFile();
  const focus = { processId: 'rent' };
  const rent = model.processes[0];
  rent.scale = { label: 'Estimated rent' };
  rent.unit = 'pounds';
  model.value_series[0].points.push({ time: 9, value: 10, tag: 'sketch' });
  model.value_series.push({ id: 'asked', process_id: rent.id, holder: 'owner', points: [{ time: 5, value: 5, tag: 'inferred' }] });
  add('claim', 'hypothesis', anchor('value_series', 'paid', '/points/0'));
  assert.equal(read({ focus, at: 5 }).revisit.thoughts[0].change, undefined);
  const result = read({ focus, at: 6 });
  const p = result.explore.process;
  assert.equal(p.unit, 'pounds');
  assert.equal(p.label, 'Estimated rent');
  assert.deepEqual(p.readings.map(entry => [entry.holder, entry.value]), [['tenant', 7], ['owner', 5]]);
  assert.deepEqual(result.revisit.thoughts[0].change,
    { processId: 'rent', holder: 'tenant', then: { at: 1, value: 3 }, now: { at: 6, value: 7 }, unit: 'pounds' });
  assert.equal(read({ focus, at: 0 }).revisit, undefined);
});


function allocation() {
  const fixture = caseFile();
  const { model, add } = fixture;
  model.processes.push({ id: 'food' });
  const shares = { id: 'split', parent_event_id: 'offer', question: 'Where did attention go?', unit: 'share of attention',
    answers: [
      { key: 'rent', weight: 0.6, refers_to: { kind: 'process', process_id: 'rent' } },
      { key: 'food', weight: 0.3, refers_to: { kind: 'process', process_id: 'food' } },
      { key: 'remainder', weight: 0.1, meaning: 'Everything else' },
    ] };
  model.meaning_model.normalized_cuts = [shares];
  const target = anchor('normalized_cut', shares.id);
  add('test', 'question', target);
  add('compare', 'experiment', target, { extra: [anchor('event', 'review')] });
  add('keep', 'decision', target);
  return { ...fixture, shares };
}

test('reopen the alternatives and decision together, without confusing a later calculation with the original weights', () => {
  const { model, read, shares } = allocation();
  const original = structuredClone(model);
  const check = read();
  assert.deepEqual(new Set(prior(check)), new Set(['test', 'keep', 'compare']));
  assert.equal(check.revisit.thoughts[0].about, 'cut:split');
  assert.equal(check.explore.cut.id, shares.id);
  assert.equal(check.explore.cut.unit, shares.unit);
  assert.deepEqual(check.explore.cut.answers, shares.answers);
  assert.equal(check.explore.cut.outcome, undefined, 'no settlement can be inferred from a review');
  const focus = { cutId: 'split' };
  assert.deepEqual(prior(read({ at: 2, focus })), ['test', 'keep']);
  assert.deepEqual(read({ at: 0, focus }), {});
  assert.equal(read({ focus: { processId: 'rent' } }).explore.cut.id, 'split');
  assert.deepEqual(model, original);
  shares.answers[1].refers_to.process_id = 'secret';
  assert.deepEqual(read({ focus }), {}, 'a partial distribution would leak by subtraction');
  assert.ok(!read().revisit);
});

test('settlement is a dated link to an actual answer, kept separate from a competing interpretation', () => {
  const { model, read, shares } = allocation();
  const focus = { cutId: 'split' };
  model.meaning_model.event_relations.push({ id: 'settles', kind: 'realizes_forecast', source_event_id: 'offer', target_event_id: 'later',
    forecast_answer: { cut_id: 'split', answer_key: 'food' } });
  assert.equal(read({ focus, at: 5 }).explore.cut.outcome, undefined);
  assert.deepEqual(read({ focus, at: 6 }).explore.cut.outcome, { eventId: 'later', answer: 'food', at: 6 });
  assert.equal(read({ focus, at: 6 }).explore.cut.answers[0].weight, 0.6);
  shares.withdrawn = {};
  assert.deepEqual(read({ focus }), {});
});

test('membership in the same default folder alone is no reason to compare two processes', () => {
  const { model, read } = caseFile();
  model.processes.push({ id: 'world' }, { id: 'rain' });
  model.decomposition = ['rain', 'rent'].map(child => ({ child, parent: 'world', kind: 'membership_view' }));
  const p = read({ focus: { processId: 'rent' } }).explore.process;
  assert.equal(p.alongside, undefined);
  assert.equal(p.aggregate, undefined);
  assert.equal(p.parts, undefined);
  assert.doesNotMatch(JSON.stringify(p), /rain/u);
});


test('use the question to climb to a wider account and check the parts, even without an explicit focus', () => {
  const { model, add, read } = caseFile();
  model.processes.push({ id: 'budget' }, { id: 'deposit' }, { id: 'income' });
  model.decomposition = [
    { child: 'rent', parent: 'budget', kind: 'functional_refinement' },
    { child: 'deposit', parent: 'rent', kind: 'physical_part' },
  ];
  model.dependencies = [{ source: 'income', target: 'budget', kind: 'constrains' }];
  add('old-plan', 'decision', anchor('process', 'budget'));
  add('fine-print', 'analysis', anchor('process', 'deposit'));
  add('nearby', 'interpretation', anchor('process', 'income'));
  const result = read({ questions: [{ process: 'rent' }] });
  assert.equal(result.explore.process.id, 'rent');
  assert.deepEqual(new Set(prior(result)), new Set(['old-plan', 'fine-print']));
  assert.deepEqual(result.explore.process.dependencies, model.dependencies);
  assert.deepEqual(result.explore.process.parts, [{ id: 'deposit', kind: 'physical_part' }]);
  assert.ok(result.explore.ask.includes('budget') && result.explore.ask.includes('rent'));
});

test('a change can call back a prior conclusion even with no open question and a competing static anchor', () => {
  const { view, read, add } = caseFile();
  add('consider', 'assessment', anchor('process', 'rent'), { extra: [anchor('value_series', 'paid', '/points/0')] });
  const result = read();
  assert.equal(result.revisit.thoughts[0].change.now.value, 7);
  assert.equal(result.explore.process.id, 'rent');
  view.edges.reverse();
  assert.deepEqual(read(), result);
  view.edges.find(e => e.target.path).provenance = ['value-at:paid=6'];
  assert.equal(read().revisit, undefined, 'an inconsistent time and index cannot support the comparison');
});

test('an incidental parent or a cycle cannot invent a cause, a sum or an endless climb', () => {
  const { model, read } = caseFile();
  model.processes.push(...['ledger', 'housing', 'town'].map(id => ({ id })));
  model.decomposition = [
    { child: 'rent', parent: 'ledger', kind: 'membership_view' },
    { child: 'rent', parent: 'housing', kind: 'functional_refinement' },
    { child: 'housing', parent: 'town', kind: 'physical_part' },
    { child: 'town', parent: 'rent', kind: 'contains' },
  ];
  const focus = { processId: 'rent' };
  const result = read({ focus });
  assert.deepEqual(result.explore.process.within.map(p => p.id), ['housing', 'town']);
  assert.deepEqual(result.explore.process.otherParents, [model.decomposition[0]]);
  assert.equal(result.explore.process.aggregate, undefined);
  model.decomposition.reverse();
  assert.deepEqual(read({ focus }), result);
});

test('a concept can use a definition, rival, and example without turning all roles or all kinds into examples', () => {
  const { model, read } = caseFile();
  const mm = model.meaning_model;
  mm.concepts = ['generosity', 'exchange', 'favor'].map(id => ({ id }));
  mm.abstract_relations = [
    { kind: 'specialization', source_concept_id: 'generosity', target_concept_id: 'favor' },
    { kind: 'opposition', source_concept_id: 'exchange', target_concept_id: 'generosity' },
  ];
  mm.realizations = [
    { id: 'def', concept_id: 'generosity', purpose: 'define', roles: { instance: 'before' } },
    { id: 'example', concept_id: 'generosity', purpose: 'describe', roles: { episode: 'offer', part: 'before' }, degree: 0.4, viewpoint: 'neighbor' },
    { id: 'hindsight', concept_id: 'generosity', purpose: 'describe', roles: { episode: 'offer', part: 'later' } },
    { id: 'private', concept_id: 'generosity', purpose: 'describe', roles: { episode: 'offer' }, process_roles: { whole: 'secret' } },
  ];
  const c = read({ at: 2, focus: { conceptId: 'generosity' } }).explore.concept;
  assert.deepEqual(c.definitions, ['def']);
  assert.deepEqual(c.opposed, ['exchange']);
  assert.deepEqual(c.narrowerKinds, ['favor']);
  assert.deepEqual(c.examples, [{ eventId: 'offer', role: 'episode', realizationId: 'example', start: 1, degree: 0.4, viewpoint: 'neighbor' }]);
  assert.doesNotMatch(JSON.stringify(c), /private|hindsight|secret/u);
});


test('from a questioned measure read the next scale in its own unit, without guessing a total or needing a graph', () => {
  const { model } = caseFile();
  model.processes.push({ id: 'budget', scale: { label: 'Household resources' }, unit: 'hours' });
  model.processes[0].unit = 'pounds';
  model.decomposition = [{ child: 'rent', parent: 'budget', kind: 'functional_refinement' }];
  model.value_series.push({ id: 'hours', holder: 'owner', process_id: 'budget', points: [{ time: 2, value: 8, tag: 'sketch' }] });
  const result = questionContext(questionModel(model, []), null, { questions: [{ process: 'rent' }] });
  assert.equal(result.revisit, undefined);
  const p = result.explore.process;
  assert.equal(p.within[0].label, 'Household resources');
  assert.equal(p.within[0].unit, 'hours');
  assert.deepEqual(p.within[0].readings, [{ at: 2, holder: 'owner', value: 8, tag: 'sketch' }]);
  assert.equal(p.aggregate, undefined);
  assert.equal(p.unit, 'pounds');
});

test('a process can be one part of a concept without being a narrower kind of that concept', () => {
  const { model, read } = caseFile();
  model.meaning_model.concepts = ['expenses', 'housing', 'food'].map(id => ({ id }));
  model.meaning_model.abstract_cuts = [{ id: 'division', parent_concept_id: 'expenses', child_concept_ids: ['housing', 'food'],
    lens: 'What spending covers', provenance: ['part:housing=rent', 'part:food=secret'] }];
  const c = read({ focus: { processId: 'rent' } }).explore.concept;
  assert.equal(c.id, 'housing');
  assert.deepEqual(c.partOf, [{ conceptId: 'expenses', cutId: 'division' }]);
  assert.equal(c.broaderKinds, undefined);
  assert.equal(read({ focus: { conceptId: 'housing' } }).explore.process.id, 'rent');
  assert.equal(read({ focus: { conceptId: 'food' } }).explore.process, undefined);
});

test('an answer that a hypothetical branch assumes is not the outcome of the forecast', () => {
  const { model, read } = allocation();
  const focus = { cutId: 'split' };
  const settles = { kind: 'realizes_forecast', source_event_id: 'offer', target_event_id: 'later', forecast_answer: { cut_id: 'split', answer_key: 'food' } };
  model.meaning_model.event_relations.push({ ...settles, id: 'premise', provenance: [PREMISE_MARK, 'assumed in branch food'] });
  const { cut, ask } = read({ focus, at: 6 }).explore;
  assert.equal(cut.outcome, undefined);
  assert.deepEqual(cut.assumed, { eventId: 'later', answer: 'food', at: 6 });
  assert.doesNotMatch(ask, /outcome/u);
  model.meaning_model.event_relations.push({ ...settles, id: 'settled' });
  assert.equal(read({ focus, at: 6 }).explore.cut.outcome.answer, 'food', 'an observed outcome is one');
});

test('a declared evidence cutoff and completion of an outcome both constrain a timed forecast read', () => {
  const { model, read, shares } = allocation();
  shares.provenance = ['forecast: these weights are probabilities', 'evidence cutoff: 3', 'horizon: 6', 'settled by: the register'];
  const focus = { cutId: shares.id };
  model.meaning_model.events.push(event('resolve', 5, 6));
  model.meaning_model.event_relations.push({ id: 'answer', kind: 'realizes_forecast', source_event_id: 'offer', target_event_id: 'resolve',
    forecast_answer: { cut_id: shares.id, answer_key: 'rent' } });
  assert.deepEqual(read({ focus, at: 2 }), {});
  assert.equal(read({ focus, at: 3 }).explore.cut.forecast.cutoff, 3);
  assert.equal(read({ focus, at: 5.5 }).explore.cut.outcome, undefined);
  assert.equal(read({ focus, at: 6 }).explore.cut.outcome.at, 6);
  model.meaning_model.normalized_cuts.push({ ...shares, id: 'private', answers: [{ key: 'rent', weight: 1, refers_to: { kind: 'process', process_id: 'secret' } }] });
  shares.conditioning = { cut_id: 'private', answer_key: 'rent' };
  assert.deepEqual(read({ focus, at: 6 }), {});
});

test('an untimed prediction can point back to a visible source segment without returning its prose', () => {
  const { view, read, add } = caseFile();
  view.nodes.push({ id: 'paragraph.3', node_type: 'document.segment', text: 'Do not quote the passage.' });
  add('door', 'prediction', ref('paragraph.3'));
  const check = read();
  assert.equal(check.revisit.thoughts[0].sourceNodeId, 'paragraph.3');
  assert.doesNotMatch(JSON.stringify(check), /Do not quote/u);
  assert.equal(read(moment).revisit, undefined, 'the source on its own has no date in this world');
  view.nodes[0].content_included = false;
  assert.equal(read().revisit, undefined);
});


test('do not let a run of notes from one holder bury a different account of the same event', () => {
  const { read, add, view } = caseFile();
  add('due', 'prediction', cause, { time: 23 });
  for (let i = 0; i < 6; i++) add('terms-' + i, 'interpretation', cause, { time: i + 10 });
  add('owner', 'interpretation', cause, { holder: 'owner', time: 3 });
  const result = read(moment);
  assert.equal(prior(result)[0], 'due');
  assert.equal(prior(result).length, 3);
  assert.ok(prior(result).includes('owner'));
  assert.ok(!result.revisit.thoughts.some(t => t.contradicts), 'different holders alone do not prove disagreement');
  view.edges.push(link('terms-0', 'contradicts', ref('due')));
  const next = read(moment);
  assert.equal(next.revisit.thoughts.find(t => t.id === 'terms-0')?.contradicts, 'due');
  add('withdrawn', 'revision');
  view.edges.push(link('withdrawn', 'supersedes', ref('terms-0')));
  assert.deepEqual(read(moment), result);
});

test('one author can record distinct in-world conclusions without acquiring either belief', () => {
  const { model, view, read, add } = caseFile();
  model.meaning_model.referents = [{ id: 'guest' }, { id: 'host' }];
  add('plan', 'hypothesis', cause, { holder: 'writer' });
  for (const [i, who] of ['host', 'guest', 'guest', 'guest'].entries()) {
    add('thought-' + i, 'interpretation', cause, { holder: 'writer', time: i + 1, extra: [anchor('referent', who)] });
    view.nodes.at(-1).text = JSON.stringify({ kind: 'interpretation', text: 'My account', data: { schema: 'meaning-model-event-conclusion/v1', who, eventId: 'offer' } });
  }
  const thoughts = read(moment).revisit.thoughts;
  assert.ok(thoughts.every(t => t.holder === 'writer'));
  assert.deepEqual(new Set(thoughts.map(t => t.concludedBy).filter(Boolean)), new Set(['guest', 'host']));
});

test('a passage-linked judgment fills spare room on return and retains its exact evidence', async () => {
  const { view, model, read, add } = caseFile();
  const opener = 'The same preamble, kept verbatim for each entry. '.repeat(8);
  const excerpt = 'Room on board says nothing about permission to board.';
  const text = opener + excerpt + ' The gate is still fastened.';
  view.nodes.push({ id: 'a', node_type: 'document.segment', text: 'a row of seats' },
    { id: 'b', node_type: 'document.segment', text: 'the gate was locked' });
  add('choice', 'interpretation', ref('a'), { extra: [ref('b'), anchor('process', 'rent')] });
  const put = data => { view.nodes.at(-1).text = JSON.stringify({ kind: 'interpretation', text, data }); };
  view.edges[1].relation = 'learned_from';
  put({ bodyQuote: 'These words were never written in the body.' });
  assert.equal(read().revisit, undefined);
  const focus = { processId: 'rent' };
  assert.ok(read({ focus }).revisit.thoughts[0].text.startsWith('The same preamble'));
  put({ assessment: { bodyQuote: excerpt, sourceQuote: 'gate was locked' } });
  assert.deepEqual(prior(read()), ['choice']);
  const thought = read().revisit.thoughts[0];
  assert.ok(thought.text.includes(excerpt));
  assert.equal(thought.sourceNodeId, 'b');
  assert.match(read({ focus }).revisit.thoughts[0].text, /permission/u);
  assert.doesNotMatch(JSON.stringify(thought), /the gate was locked|a row of seats/u);
  assert.equal(read({ at: 7 }).revisit, undefined, 'an undated passage gives no license for hindsight');
  const hash = 'a'.repeat(64);
  const full = { ...view, graph_hash: hash, graph: { revision: { number: 12 }, source: { kind: 'model', model_hash: hash } }, content_included: true };
  const service = { async queryNarrativeGraph() { return full; }, async inspectModel() { return { model }; } };
  const get = args => readNotes(service, { graphHash: hash, accessScopes: ['reader'], ...args });
  const whole = await get({ nodeIds: ['choice'] });
  assert.equal(whole.notes[0].text, text);
  const near = textLimit => get({ mode: 'neighborhood', focus: { nodeId: 'choice' }, textLimit });
  assert.ok(JSON.stringify(await near(200)).includes(excerpt));
  assert.ok(JSON.stringify(await near(1000)).includes('The same preamble'));
  put({ bodyQuote: excerpt });
  assert.ok(read().revisit.thoughts[0].text.includes(excerpt));
  put({ assessment: { bodyQuote: excerpt }, second: { bodyQuote: 'The gate is still fastened.' } });
  assert.equal(read().revisit, undefined, 'two selections do not imply a preferred one');
  put({ assessment: { bodyQuote: excerpt } });
  add('due', 'prediction', ref('a'), { time: 1 });
  assert.deepEqual(prior(read()), ['due', 'choice']);
  for (const id of ['one', 'two']) add(id, 'prediction', ref('b'));
  assert.deepEqual(prior(read()), ['one', 'two', 'due']);
  view.nodes[1].content_included = false;
  assert.deepEqual(prior(read()), ['due', 'choice']);
  view.nodes[0].boundary = true;
  assert.equal(read().revisit, undefined);
});

test('a compact excerpt never overrides scope, withdrawal or the original review verdict', () => {
  const { view, read, add } = caseFile();
  const quote = 'A judgment distinct from the opening.';
  const payload = JSON.stringify({ kind: 'interpretation', text: 'Repeated introduction. '.repeat(14) + quote, data: { bodyQuote: quote } });
  view.nodes.push({ id: 'p', node_type: 'document.segment', text: 'visible' });
  add('gone', 'interpretation', ref('p'));
  view.nodes.at(-1).text = payload;
  add('inaccessible', 'interpretation', ref('p'), { extra: [anchor('process', 'secret')] });
  view.nodes.at(-1).text = payload;
  add('correction', 'observation', null);
  view.edges.push(link('correction', 'supersedes', ref('gone')));
  assert.equal(read().revisit, undefined);
  add('review', 'review', cause);
  view.nodes.at(-1).text = JSON.stringify({ kind: 'review', text: 'Long explanation. '.repeat(20) + quote,
    data: { bodyQuote: quote, verdict: 'Retain the uncertainty' } });
  assert.match(read(moment).revisit.thoughts[0].text, /^Verdict: Retain the uncertainty/u);
});

test('a linked question can locate the exact support among several passages without exposing the words', () => {
  const { view, read, add } = caseFile();
  view.nodes.push({ id: 'a', node_type: 'document.passage', text: 'Seats by the window.' },
    { id: 'z', node_type: 'document.segment', text: 'The gate stayed\nclosed.' });
  add('permission', 'question', ref('z'));
  const q = view.nodes.at(-1);
  const question = data => { q.text = JSON.stringify({ kind: 'question', text: 'Who can board?', data }); };
  question({ check: { sourceQuote: 'gate stayed closed' } });
  add('choice', 'interpretation', ref('a'), { extra: [ref('z'), ref('permission')] });
  const result = () => read().revisit?.thoughts.find(t => t.id === 'choice');
  const bodyQuote = 'Capacity and permission are different.';
  const thought = view.nodes.at(-1);
  const write = data => { thought.text = JSON.stringify({ kind: 'interpretation', text: 'Opening. '.repeat(35) + bodyQuote, data }); };
  write({ check: { bodyQuote } });
  assert.equal(result()?.sourceNodeId, 'z', 'document order does not select the evidence');
  assert.doesNotMatch(JSON.stringify(result()), /gate stayed|Seats by/);
  view.edges.at(-1).relation = 'answers';
  assert.equal(result().sourceNodeId, 'z', 'an answered question retains its evidence');
  question({ sourceQuote: 'gate stayed closed' });
  assert.equal(result().sourceNodeId, 'z');
  question({ sourceQuote: 'Seats by the window' });
  assert.equal(result(), undefined, 'both records must link directly to the quoted words');
  question({ sourceQuote: 'gate stayed closed' });
  view.nodes[1].content_included = false;
  assert.equal(result(), undefined, 'a visible but unrelated passage cannot take the place of hidden evidence');
  delete view.nodes[1].content_included;
  add('other', 'question', ref('a'));
  view.nodes.at(-1).text = JSON.stringify({ kind: 'question', text: 'What was visible?', data: { sourceQuote: 'Seats by the window' } });
  view.edges.push(link('choice', 'about', ref('other')));
  assert.equal(result(), undefined, 'two different quotations do not specify a preferred passage');
  write({ bodyQuote, sourceQuote: 'Seats by the window' });
  assert.equal(result().sourceNodeId, 'a', 'explicit evidence on the interpretation takes precedence');
});
