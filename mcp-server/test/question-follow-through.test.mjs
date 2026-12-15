// A lead is a question about visible records. It never writes the answer or occupies a recall slot.
import assert from 'node:assert/strict';
import test from 'node:test';
import { questionContext } from '../src/question-context.mjs';
import { questionModel } from '../src/model-questions.mjs';

const process = (id, label = id) => ({ id, scale: { label }, update_mode: 'observed' });
const point = (time, value) => ({ time, value, tag: 'inferred' });
const series = (process_id, points, holder = 'observer') => ({ id: process_id + '.' + holder, process_id, points, holder });
const read = (model, input, scopes = [], view) => questionContext(questionModel(model, scopes), view, input);
const lead = (...args) => read(...args).followThrough;
const now = { at: 4, moment: true };
const emptyView = { nodes: [], edges: [] };

function linked() {
  return {
    processes: [{ ...process('supply', 'Water supply'), unit: 'litres' }, process('waiting'), process('elsewhere')],
    value_series: [
      series('supply', [point(1, 8), { ...point(3, 0), lower: 0, upper: 1 }, point(6, 300)]),
      series('waiting', [{ time: 2, state: 'short', tag: 'source' }]),
      series('waiting', [point(3.5, 800)], 'visitor'),
    ],
    dependencies: [{ id: 'link', source: 'supply', target: 'waiting', kind: 'constrains' }],
  };
}

test('full and short reads can ask about one consequence before there is a graph, in the same account', () => {
  const model = linked(), before = structuredClone(model);
  const hint = lead(model, now);
  assert.deepEqual(hint?.change, { id: 'supply', label: 'Water supply', unit: 'litres', holder: 'observer',
    then: { at: 1, value: 8, tag: 'inferred' }, now: { at: 3, value: 0, lower: 0, upper: 1, tag: 'inferred' } });
  assert.deepEqual(hint.check, { id: 'waiting', label: 'waiting', holder: 'observer', last: { at: 2, state: 'short', tag: 'source' } });
  assert.deepEqual(hint.via, model.dependencies[0]);
  assert.match(hint.ask, /\?/u);
  assert.deepEqual(lead(model, { at: 4 }, [], emptyView), hint);
  assert.deepEqual(lead(model, { ...now, focus: { processId: 'waiting' } }), hint);
  assert.deepEqual(lead(model, { ...now, focus: { processId: 'elsewhere' } }), undefined);
  assert.deepEqual(lead(model, { at: 2 }), undefined);
  assert.deepEqual(model, before);
  model.value_series[0].points.pop();
  assert.deepEqual(lead(model), hint, 'an ordinary return to work has no moment or focus');
});

test('a later check retires the lead even when the value held, without erasing the earlier question', () => {
  const model = linked();
  const earlier = lead(model, now);
  assert.ok(earlier?.check);
  model.value_series[1].points.push({ time: 5, state: 'short', tag: 'source' });
  assert.equal(lead(model, { at: 5 }), undefined);
  assert.deepEqual(lead(model, now), earlier);
  model.value_series[1].points.pop();
  model.meaning_model = { events: [{ id: 'shift', interval: { start: 3, end: 5 },
    levels: [{ process_id: 'waiting', holder: 'observer', state: 'short', level: 'throughout', tag: 'source' }] }] };
  assert.equal(lead(model, { at: 5 })?.check, undefined, 'an interval can already cover the question');
  model.meaning_model.events[0].levels[0].holder = 'visitor';
  assert.deepEqual(lead(model, { at: 5 }), earlier);
});

test('follow across scales in either direction without treating membership or a subdivision as a cause', () => {
  for (const [parent, child] of [['supply', 'waiting'], ['waiting', 'supply']]) {
    const model = linked();
    delete model.dependencies;
    const edge = { id: 'part', parent, child, kind: 'functional_refinement' };
    model.decomposition = [edge];
    const hint = lead(model, now);
    assert.deepEqual(hint?.via, edge);
    assert.equal(hint.check.id, 'waiting');
    assert.doesNotMatch(hint.ask, /caused|must have/iu);
    for (const kind of ['membership_view', 'semantic_subtype', 'observational_partition']) {
      edge.kind = kind;
      assert.equal(lead(model, now)?.via, undefined);
    }
  }
});

test('a new distinction can start with one unconnected movement, including a change of state', () => {
  const model = { processes: [process('signal')], value_series: [series('signal', [
    { time: 2, state: 'amber', tag: 'exploring' }, { time: 1, state: 'blue', tag: 'sketch' },
  ])] };
  const hint = lead(model, now);
  assert.equal(hint?.change.then.state, 'blue');
  assert.equal(hint.change.now.state, 'amber');
  assert.equal(hint.check, undefined);
  assert.equal(hint.via, undefined);
  assert.match(hint.ask, /\?/u);
  model.value_series[0].points[0].state = 'blue';
  assert.equal(lead(model), undefined, 'a new evidence tag alone is not a movement');
});

test('a later point from another holder cannot become my change or fill my gap', () => {
  const model = linked();
  model.value_series[0].points.splice(1);
  model.value_series.push(series('supply', [point(3, 99)], 'visitor'));
  assert.equal(lead(model), undefined);
  model.value_series[0].points.push(point(3, 3));
  assert.equal(lead(model, now).check.holder, 'observer');
  model.value_series.splice(1, 1);
  assert.equal(lead(model, now)?.check, undefined);
});

test('only visible, nonstatic, live records can suggest a direction', () => {
  const model = linked();
  model.processes[1].access_scopes = ['team'];
  assert.equal(lead(model, now, ['team'])?.check.id, 'waiting');
  assert.doesNotMatch(JSON.stringify(read(model, now)), /waiting|visitor|800/u);
  assert.equal(lead(model, { ...now, focus: { processId: 'waiting' } }), undefined);
  delete model.processes[1].access_scopes;
  model.processes[1].update_mode = 'static';
  assert.equal(lead(model, now)?.check, undefined);
  model.processes[1].update_mode = 'observed';
  model.dependencies[0].withdrawn = true;
  assert.equal(lead(model, now)?.via, undefined);
  model.processes[0].scale.person_part = 'life';
  assert.equal(lead(model, now), undefined, 'automatically recorded age is not a discovery');
  delete model.processes[0].scale.person_part;
  model.processes[0].withdrawn = true;
  assert.equal(lead(model, now), undefined);
});

function crossing() {
  return {
    processes: [process('crossing', 'Färja till ön Linde'), process('elsewhere', 'Distant coast')],
    value_series: [series('crossing', [point(1, 2), point(10, 4)])],
    meaning_model: {
      events: [
        { id: 'notice', interval: { start: 2, end: 3 }, description: 'Linde får ingen FÄRJA under vintern.' },
        { id: 'decision', interval: { start: 3, end: 6 }, process_ids: ['elsewhere'] },
      ],
      event_relations: [{ id: 'thread', kind: 'enables', source_event_id: 'notice', target_event_id: 'decision' }],
    },
  };
}

test('a completed precursor can bring back a possible connection outside the listed processes', () => {
  const model = crossing(), before = structuredClone(model);
  const hint = lead(model, now);
  assert.deepEqual(hint?.event, { id: 'notice', end: 3 });
  assert.deepEqual(hint.words, ['färja', 'linde']);
  assert.equal(hint.via, undefined, 'shared wording is not an edge');
  assert.match(hint.ask, /words|wording/iu);
  assert.doesNotMatch(JSON.stringify(hint), /vintern/u);
  assert.deepEqual(hint.check.last, { at: 1, value: 2, tag: 'inferred' });
  assert.deepEqual(lead(model, now, [], emptyView), hint);
  assert.deepEqual(model, before);
  model.value_series[0].points.push(point(3, 2));
  assert.equal(lead(model, now), undefined);
});

test('one word, a future or private process, another possible world and mere containment give no such lead', () => {
  for (const change of [
    m => { m.meaning_model.events[0].description = 'Linde'; },
    m => { m.value_series[0].points.shift(); },
    m => { m.processes[0].access_scopes = ['team']; },
    m => { m.meaning_model.events[0].interval.end = 5; },
    m => { m.meaning_model.events[0].withdrawn = true; },
    m => { m.meaning_model.context_roots = [{ event_id: 'notice', kind: 'understanding' }]; },
    m => { m.meaning_model.event_relations[0].kind = 'contains'; },
  ]) {
    const model = crossing();
    change(model);
    assert.equal(lead(model, now), undefined, change.toString());
  }
});

test('an exact focus stays local and does not backfill a missing record from elsewhere', () => {
  const model = crossing();
  for (const focus of [{ event: 'unknown' }, { processId: 'elsewhere' }, { cutId: 'missing' }, { conceptId: 'missing' }]) {
    assert.equal(lead(model, { ...now, focus }), undefined);
  }
  assert.equal(lead(model, { ...now, focus: { event: 'decision' } })?.check.id, 'crossing');
  assert.equal(lead(model, { at: 7 }), undefined, 'the decision is over');
});

test('unrelated words, competing holders and two equally good readings cannot create a link', () => {
  for (const change of [
    m => m.value_series.push(series('crossing', [point(1, 0)], 'someone-else')),
    m => m.meaning_model.events.push({ id: 'other', interval: { start: 1 }, description: 'En färja.' }),
    m => {
      m.processes.push(process('winter', 'Ingen avgång under vintern'));
      m.value_series.push(series('winter', [point(1, 20)]));
      m.meaning_model.events[0].description = 'Linde får färja under vintern.';
    },
  ]) {
    const model = crossing();
    change(model);
    assert.equal(lead(model, now), undefined);
  }
});

test('one shared word can be the participant of the precursor, with a second, distinctive clue', () => {
  const model = crossing();
  const mm = model.meaning_model;
  mm.referents = [{ id: 'place.linde' }];
  mm.events.push({ id: 'other', interval: { start: 1 }, description: 'Linde' });
  assert.equal(lead(model, now), undefined);
  mm.event_referent_bindings = [{ target: { kind: 'event', event_id: 'notice' }, referent_id: 'place.linde', binding_type: 'participant' }];
  const hint = lead(model, now);
  assert.deepEqual(hint?.words, ['färja', 'linde']);
  mm.events.push({ id: 'after', interval: { start: 7 }, description: 'Färja till Linde' });
  model.processes.push({ ...process('copy', 'Färja'), access_scopes: ['team'] });
  model.value_series.push(series('copy', [point(1, 0)]));
  assert.deepEqual(lead(model, now), hint, 'future or inaccessible repetitions must not change the result');
  assert.equal(lead(model, now, ['team']), undefined);
  mm.event_referent_bindings[0].interval = { start: 7 };
  assert.equal(lead(model, now), undefined);
});

test('follow the direction of a recorded dependency and allow a fresh consequence to become the next question', () => {
  const model = linked();
  model.value_series.push(series('elsewhere', [point(2, 4)]));
  model.dependencies.push({ id: 'more', source: 'waiting', target: 'elsewhere', kind: 'causes' });
  const first = lead(model, now);
  assert.equal(first?.via.id, 'link');
  model.value_series[1].points.push({ time: 4, state: 'long', tag: 'inferred' });
  const next = lead(model, now);
  assert.equal(next?.via.id, 'more');
  assert.equal(next.check.id, 'elsewhere');
  assert.equal(next.change.now.state, 'long');
  model.value_series.reverse();
  model.dependencies.reverse();
  assert.deepEqual(lead(model, now), next);
  model.dependencies[0].kind = 'observes';
  assert.equal(lead(model, now)?.via, undefined, 'observation does not drive the observed process');
});

test('an interval in another context does not retire a question in the world', () => {
  const model = linked();
  model.meaning_model = {
    events: [{ id: 'idea', interval: { start: 2, end: 4 }, levels: [{ holder: 'observer', process_id: 'waiting' }] }],
    context_roots: [{ event_id: 'idea', kind: 'inner' }],
  };
  assert.equal(lead(model, now)?.check.id, 'waiting');
  model.meaning_model.context_roots[0].kind = 'accepted_world';
  assert.equal(lead(model, now), undefined);
});

test('a level ending as the change happens covers the time before it', () => {
  const model = linked();
  model.meaning_model = { events: [{ id: 'early', interval: { start: 1, end: 3 },
    levels: [{ holder: 'observer', process_id: 'waiting', state: 'short', level: 'throughout', tag: 'source' }] }] };
  assert.equal(lead(model, now)?.check?.id, 'waiting');
});

test('a recorded participant process takes priority over wording and can be checked without a new value', () => {
  const model = crossing();
  model.meaning_model.events[0].process_ids = ['elsewhere'];
  model.value_series.push(series('elsewhere', [point(1, 5)]));
  const leadIn = lead(model, now);
  assert.deepEqual(leadIn?.event, { id: 'notice', end: 3, field: 'process_ids' });
  assert.equal(leadIn.check.id, 'elsewhere');
  assert.equal(leadIn.words, undefined);
  assert.equal(leadIn.via, undefined);
  model.value_series[1].points.push(point(3, 5));
  assert.equal(lead(model, now).check.id, 'crossing', 'a check that confirms no change frees the slot');
});

test('two changes over the same interval invite a comparison without inferring any relationship', () => {
  const model = { processes: ['a', 'b', 'c'].map(id => process(id)), value_series: [
    series('a', [point(1, 3), point(3, 2)]), series('b', [point(1, 4), point(3, 5)]),
    series('c', [point(1, 8), point(3, 1)], 'another'),
  ] };
  for (const p of model.processes) p.unit = 'days';
  const hint = lead(model, now);
  assert.equal(hint?.change.id, 'a');
  assert.equal(hint.alongside?.id, 'b');
  assert.equal(hint.via, undefined);
  assert.match(hint.ask, /independent|coincidence/iu);
  assert.equal(lead(model, { ...now, focus: { processId: 'a' } }).alongside, undefined);
  model.value_series.reverse();
  assert.deepEqual(lead(model, now), hint);
  model.value_series[1].points[0].time = 2;
  assert.equal(lead(model, now).alongside, undefined, 'matching end dates alone are insufficient');
  model.value_series[1].points[0].time = 1;
  model.processes[1].unit = 'litres';
  assert.equal(lead(model, now).alongside, undefined, 'a shared calendar alone is a poor reason to juxtapose two unrelated series');
  model.processes[1].unit = 'days';
  model.processes[1].access_scopes = ['team'];
  assert.equal(lead(model, now).alongside, undefined, 'never fill in the second record with another holder or a hidden account');
});

test('an unrelated clock with much larger numbers cannot displace a recorded route', () => {
  const model = linked();
  const first = lead(model);
  assert.equal(first?.via.id, 'link');
  model.value_series.push(series('elsewhere', [point(10000, 1), point(10001, 2)]));
  assert.deepEqual(lead(model), first);
  const local = lead(model, { focus: { processId: 'elsewhere' } });
  assert.equal(local.change.id, 'elsewhere');
  assert.equal(local.check, undefined);
});

test('a timed read stops asking about the present of a finished subject, but its effects can outlast it', () => {
  const model = linked();
  const interval = { start: 0, end: 4 };
  model.meaning_model = {
    referents: [{ id: 'station', interval }, { id: 'crew', lifecycle_event_id: 'employment' }],
    events: [{ id: 'employment', interval }],
  };
  model.processes[0].scale.subject_referent_id = 'station';
  model.processes[1].scale.subject_referent_id = 'crew';
  assert.equal(lead(model, { at: 3 }).check.id, 'waiting');
  assert.equal(lead(model, now), undefined, 'both intervals have ended');
  assert.equal(lead(model, { at: 40 }), undefined);
  const local = read(model, { ...now, focus: { processId: 'supply' } });
  assert.equal(local.followThrough, undefined);
  assert.equal(local.explore.process.readings[0].value, 0, 'the evidence itself is still available');
  model.meaning_model.events[0].interval = { start: 0, end: 9 };
  assert.equal(lead(model, now).check.id, 'waiting', 'the crew can still be affected by the earlier constraint');
  model.meaning_model.events[0].interval = { start: 5, end: 9 };
  assert.equal(lead(model, now), undefined, 'another subject has yet to enter the model at this time');
});

test('a past reference cannot reopen a finished subject just because the words match', () => {
  const model = crossing();
  model.processes[0].scale.subject_referent_id = 'service';
  model.meaning_model.referents = [{ id: 'service', interval: { start: 0, end: 4 } }];
  assert.ok(lead(model, { at: 3 })?.words);
  assert.equal(lead(model, now), undefined);
  model.meaning_model.events[0].process_ids = ['crossing'];
  assert.equal(lead(model, now), undefined);
});
