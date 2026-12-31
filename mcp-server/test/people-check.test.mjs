// Story coverage checks each person's slow processes, individual process and Cut families.
// Institutions and objects are not held to the person requirements.
import test from 'node:test';
import assert from 'node:assert/strict';
import { coverageReport, timeSchedule } from '../src/coverage.mjs';
import { indexModel, SLOW_PROCESSES } from '../src/model-questions.mjs';
import { cutFamily, peopleCheck, personGapText } from '../src/people-check.mjs';

const event = (id, start, end = start + 1) => ({ id, boundary: id, interval: { start, end }, process_ids: [], observation_process_ids: [], participants: {}, substrate: null, region: null, provenance: ['x'] });
const scalar = (id, subject) => ({ id, value_type: { kind: 'scalar', bounds: { minimum: 0, maximum: 10 } }, initial_value: { kind: 'scalar', value: 1 }, unit: 'u',
  update_mode: 'observed', uncertainty: { kind: 'unknown' }, support: ['s'], provenance: ['sketch: fixture'], access_scopes: [], scale: { label: id, subject_referent_id: subject } });
const values = (processId, times) => ({ id: `values.${processId}`, process_id: processId, holder: 'm', points: times.map((time) => ({ time, value: 5, tag: 'sketch' })) });
const contains = (id, source, target) => ({ id, kind: 'contains', source_event_id: source, target_event_id: target, provenance: ['x'] });
const cut = (id, parent, unit, question) => ({ id, parent_event_id: parent, question, unit, answers: [{ key: 'a', weight: 0.6 }, { key: 'b', weight: 0.4 }], provenance: ['authored'] });
const model = () => ({ schema: 'life-sim-rust-model/v1', id: 'm', time_unit: 'year', revision: { number: 0, previous_model_hash: null, reason: 'r', provenance: ['p'] },
  processes: [], decomposition: [], dependencies: [], laws: [], initial_claims: [], value_series: [],
  meaning_model: { schema: 'life-sim-rust-meaning-model/v1', concepts: [], events: [event('world', 1800, 1900), event('ada.life', 1815, 1852), event('guardian.life', 1821, 1900)],
    referents: [
      { id: 'ada', lifecycle_event_id: 'ada.life', continuity_criterion: 'one continuous human life', boundary: 'Ada Lovelace, mathematician', provenance: ['x'] },
      { id: 'guardian', lifecycle_event_id: 'guardian.life', continuity_criterion: 'same chartered company', boundary: 'The Guardian Assurance Company', provenance: ['x'] }],
    event_relations: [], normalized_cuts: [] } });
// The coverage report keeps its tracks internal, so the test builds the same ones the report judges: values by subject.
function tracksFor(m) {
  const byId = new Map(m.processes.map((p) => [p.id, p]));
  return m.value_series.map((series) => ({ kind: 'values', id: series.process_id, subject: byId.get(series.process_id)?.scale?.subject_referent_id ?? null,
    times: [...new Set(series.points.map((point) => point.time))] }));
}
function complete(m) {
  for (const key of SLOW_PROCESSES) { m.processes.push(scalar(`ada.${key}`, 'ada')); m.value_series.push(values(`ada.${key}`, [1815, 1852])); }
  m.processes.push(scalar('ada.betting_debt', 'ada')); m.value_series.push(values('ada.betting_debt', [1849, 1852]));
  for (const [period, start, end] of [['early', 1815, 1843], ['late', 1843, 1852]]) {
    const parent = `ada.${period}`;
    const ev = event(parent, start, end);
    if (period === 'early') ev.process_ids = ['ada.work'];
    m.meaning_model.events.push(ev);
    m.meaning_model.event_relations.push(contains(`c.${parent}`, 'ada.life', parent));
    m.meaning_model.normalized_cuts.push(
      cut(`ada.wants.${period}`, parent, 'one unit of Ada\'s motivational attention', 'What does Ada want?'),
      cut(`ada.outlook.${period}`, parent, 'represented fulfillment outlook', 'How does Ada see her wants\' fulfilment?'),
      cut(`ada.threat.${period}`, parent, 'share of what is seen as threatened', 'What does Ada see as threatened?'),
      cut(`ada.feels.${period}`, parent, 'emotional attention', 'What does Ada feel?'));
  }
  return m;
}

test('a person with only a life is named with everything a life lacks, and an institution is not a person', () => {
  const result = peopleCheck(model(), indexModel(model()), []);
  assert.equal(result.people, 1, 'Ada is a person; the Guardian is a company');
  const [ada] = result.incomplete;
  assert.deepEqual(ada.missingSlow, SLOW_PROCESSES);
  assert.equal(ada.ownProcesses, 0);
  assert.deepEqual(ada.missingFamilies.sort(), ['feelings', 'outlook', 'threat', 'wants']);
  assert.match(personGapText(ada), /^Ada Lovelace \(no body, kin, partnership, work, place, means, knowledge, standing, meaning; no process of their own; no Cuts for/u);
});

test('a person with the nine slow processes over time, one of their own and the four kinds of Cut is complete', () => {
  const m = complete(model());
  const result = peopleCheck(m, indexModel(m), tracksFor(m));
  assert.equal(result.incomplete.length, 0, JSON.stringify(result.incomplete));
});

test('a person whose processes have only static values and zero Events moving them is not complete', () => {
  const m = complete(model());
  for (const ev of m.meaning_model.events) ev.process_ids = [];
  const [ada] = peopleCheck(m, indexModel(m), tracksFor(m)).incomplete;
  assert.equal(ada.noEventsMovingProcesses, true);
  assert.match(personGapText(ada), /no Events moving their processes/u);
});

test('a slow process with one value is not yet followed over time, and a missing kind of Cut is named', () => {
  const m = complete(model());
  m.value_series.find((series) => series.process_id === 'ada.kin').points.splice(1);
  m.meaning_model.normalized_cuts = m.meaning_model.normalized_cuts.filter((c) => !c.id.startsWith('ada.feels.'));
  const [ada] = peopleCheck(m, indexModel(m), tracksFor(m)).incomplete;
  assert.deepEqual(ada.unvaluedSlow, ['kin']);
  assert.deepEqual(ada.missingFamilies, ['feelings']);
});

test('a threatened-fulfilment reading is what is threatened, not the outlook', () => {
  assert.equal(cutFamily({ unit: 'threatened fulfillment', question: 'Which wanted region is at risk, conditional on represented threat?' }), 'threat');
  assert.equal(cutFamily({ unit: 'represented fulfillment outlook', question: 'How is fulfillment anticipated?' }), 'outlook');
  assert.equal(cutFamily({ unit: 'motivational attention', question: 'Which wanted region receives motivational attention?' }), 'wants');
  assert.equal(cutFamily({ unit: 'emotional attention', question: 'Which emotional appraisals occupy this moment?' }), 'feelings');
});

test('in a story the pass is not done while a person lacks the least a life needs; other modes are told what each person lacks and are not held to it', () => {
  const before = process.env.MEANING_MODEL_ADDONS;
  try {
    const m = model();
    m.processes.push(scalar('world.population', null)); m.value_series.push(values('world.population', [1800, 1900]));
    process.env.MEANING_MODEL_ADDONS = 'storytelling';
    const story = coverageReport(m);
    assert.equal(story.done, false);
    assert.equal(story.people.incomplete, 1);
    assert.match(story.status, /1 of 1 people lack the least a life needs/u);
    assert.match(story.next[1], /^Every person in the story needs at least what the process breakdown/u);
    delete process.env.MEANING_MODEL_ADDONS;
    const general = coverageReport(m);
    assert.equal(general.people.count, 1);
    assert.equal(general.people.incomplete, 1);
    assert.match(general.next.join(' '), /Every person in the model needs at least what the process breakdown/u);
    assert.doesNotMatch(general.status, /Every person must have the least a life needs before this pass is done/u);
  } finally {
    if (before === undefined) delete process.env.MEANING_MODEL_ADDONS; else process.env.MEANING_MODEL_ADDONS = before;
  }
});

test('an outlook phrased as assured or at risk is an outlook, and only a division of what is at stake is a threat reading', () => {
  assert.equal(cutFamily({ unit: 'one unit of Whitworth\'s outlook on his wants', question: 'How does he anticipate the fulfilment of his wants: assured or at risk?',
    answers: [{ key: 'assured' }, { key: 'at_risk' }] }), 'outlook');
  assert.equal(cutFamily({ unit: 'the threatened share of Ada\'s outlook', question: 'Within her sense that her wants are threatened, what does she see as at stake?',
    answers: [{ key: 'body_health' }, { key: 'home_safety' }, { key: 'work_livelihood' }] }), 'threat');
  assert.equal(cutFamily({ unit: 'represented fulfillment outlook', question: 'How is fulfillment anticipated?', answers: [{ key: 'assured_fulfillment' }, { key: 'threatened_fulfillment' }, { key: 'remainder' }] }), 'outlook');
});

test('one moment or two isolated moments of a Cut family cannot report a person followed through life', () => {
  const before = process.env.MEANING_MODEL_ADDONS;
  try {
    process.env.MEANING_MODEL_ADDONS = 'storytelling';
    for (const sparse of [false, true]) {
      const m = complete(model());
      // Every numeric track fills its schedule, so only the Cut development can prevent a false done.
      const times = timeSchedule(1800, 1900).levels.at(-1).boundaries;
      for (const series of m.value_series) series.points = [1815, ...times.filter((t) => t > 1815 && t < 1852), 1840, 1845, 1852]
        .map((time) => ({ time, value: 5, tag: 'sketch' }));
      m.meaning_model.events.find((e) => e.id === 'ada.early').interval = { start: 1840, end: 1841 };
      m.meaning_model.events.find((e) => e.id === 'ada.late').interval = { start: sparse ? 1845 : 1840, end: sparse ? 1846 : 1841 };
      if (!sparse) m.meaning_model.normalized_cuts = m.meaning_model.normalized_cuts.filter((c) => c.parent_event_id === 'ada.early');
      const report = coverageReport(m);
      assert.equal(report.schedule.remaining, 0);
      assert.equal(report.done, false);
      assert.deepEqual(report.people.gaps[0].unfollowedFamilies.sort(), ['feelings', 'outlook', 'threat', 'wants']);
      assert.match(report.next.join('\n'), /no comparable readings across the life/u);
    }
  } finally {
    if (before === undefined) delete process.env.MEANING_MODEL_ADDONS; else process.env.MEANING_MODEL_ADDONS = before;
  }
});

test('people gaps are returned before any value track exists, and undated life spans stay unresolved', () => {
  const before = process.env.MEANING_MODEL_ADDONS;
  try {
    process.env.MEANING_MODEL_ADDONS = 'storytelling';
    const report = coverageReport(model());
    assert.equal(report.tracks, 0);
    assert.equal(report.people.incomplete, 1);
    assert.match(report.next.join('\n'), /Ada Lovelace \(no body/u);
    const m = complete(model());
    m.meaning_model.events.find((e) => e.id === 'ada.life').interval = null;
    const [ada] = peopleCheck(m, indexModel(m), tracksFor(m)).incomplete;
    assert.equal(ada.lifeSpanUnresolved, true);
    assert.match(personGapText(ada), /life span undated or unresolved/u);
  } finally {
    if (before === undefined) delete process.env.MEANING_MODEL_ADDONS; else process.env.MEANING_MODEL_ADDONS = before;
  }
});

test('comparable inner-perspective series count, including conditioned threat readings', () => {
  const m = complete(model());
  m.meaning_model.events.push(event('ada.inner', 1815, 1852));
  m.meaning_model.context_roots = [{ event_id: 'ada.inner', kind: 'inner' }];
  for (const relation of m.meaning_model.event_relations) relation.source_event_id = 'ada.inner';
  for (const e of m.meaning_model.events.filter((e) => ['ada.early', 'ada.late'].includes(e.id))) e.participants.subject = 'ada';
  for (const period of ['early', 'late']) {
    m.meaning_model.normalized_cuts.find((c) => c.id === `ada.threat.${period}`).conditioning = {
      cut_id: `ada.outlook.${period}`, answer_key: 'b' };
  }
  assert.deepEqual(peopleCheck(m, indexModel(m), tracksFor(m)).incomplete, []);
});

test('different perspectives or incompatible answers cannot be pooled to fill one family across a life', () => {
  for (const differentPerspective of [false, true]) {
    const m = complete(model());
    if (differentPerspective) {
      m.meaning_model.events.push(event('ada.other_view', 1815, 1852));
      m.meaning_model.context_roots = [{ event_id: 'ada.other_view', kind: 'inner' }];
      m.meaning_model.event_relations.find((r) => r.target_event_id === 'ada.late').source_event_id = 'ada.other_view';
      m.meaning_model.events.find((e) => e.id === 'ada.late').participants.subject = 'ada';
    } else {
      m.meaning_model.normalized_cuts.find((c) => c.id === 'ada.wants.late').answers[0].key = 'different';
    }
    const [ada] = peopleCheck(m, indexModel(m), tracksFor(m)).incomplete;
    assert.ok(ada.unfollowedFamilies.includes('wants'));
  }
});

test('one opened slow-process child or one Cut is not temporal development; dated finer Events are', () => {
  const m = complete(model());
  m.value_series = m.value_series.filter((series) => series.process_id !== 'ada.body');
  m.meaning_model.events.push(event('ada.is.body', 1815, 1852));
  m.meaning_model.event_relations.push(contains('body.life', 'ada.life', 'ada.is.body'));
  m.meaning_model.normalized_cuts.push(cut('body.assessment', 'ada.is.body', 'body state', 'How is her health?'));
  assert.deepEqual(peopleCheck(m, indexModel(m), tracksFor(m)).incomplete[0].unvaluedSlow, ['body']);
  m.meaning_model.events.push(event('body.child', 1820, 1821));
  m.meaning_model.event_relations.push(contains('body.one', 'ada.is.body', 'body.child'));
  assert.deepEqual(peopleCheck(m, indexModel(m), tracksFor(m)).incomplete[0].unvaluedSlow, ['body']);
  // A second record at the same start does not add a time.
  m.meaning_model.events.push(event('body.same_time', 1820, 1821));
  m.meaning_model.event_relations.push(contains('body.same', 'ada.is.body', 'body.same_time'));
  assert.deepEqual(peopleCheck(m, indexModel(m), tracksFor(m)).incomplete[0].unvaluedSlow, ['body']);
  m.meaning_model.events.find((e) => e.id === 'body.same_time').interval = { start: 1840, end: 1841 };
  assert.equal(peopleCheck(m, indexModel(m), tracksFor(m)).incomplete.length, 0);
});

// The status of a report can say "N of M people lack the least a life needs … fill those first". The line that says
// what the least is, how to record it and who lacks what must then be among the lines the short form of a reply keeps:
// on 30 November a writer was told in every reply that 21 of 21 people lacked it, and was never shown what it was.
test('where people lack the least a life needs, the short form of a reply keeps the line that says what that is and how to record it', async (t) => {
  const { coverageSummary } = await import('../src/values-record.mjs');
  const { BRIEF_DIRECTIONS, BRIEF_LINE, briefWriteReply } = await import('../src/lean-results.mjs');
  const before = { addons: process.env.MEANING_MODEL_ADDONS, replies: process.env.MEANING_MODEL_REPLIES, lean: process.env.MEANING_MODEL_LEAN_RESULTS };
  t.after(() => { for (const [key, value] of [['MEANING_MODEL_ADDONS', before.addons], ['MEANING_MODEL_REPLIES', before.replies], ['MEANING_MODEL_LEAN_RESULTS', before.lean]]) {
    if (value === undefined) delete process.env[key]; else process.env[key] = value; } });
  process.env.MEANING_MODEL_REPLIES = 'brief'; delete process.env.MEANING_MODEL_LEAN_RESULTS;
  const m = model();
  m.processes.push(scalar('world.population', null)); m.value_series.push(values('world.population', [1800, 1900]));
  // A process with no state as well, so the report also has a gap to guess.
  m.processes.push(scalar('world.harvest', null));
  for (const [addons, where] of [['storytelling', 'story'], ['', 'model']]) {
    process.env.MEANING_MODEL_ADDONS = addons;
    const whole = coverageSummary(m);
    assert.match(whole.next[0], /1 of 1 people lack the least a life needs/u);
    assert.match(whole.next[1], new RegExp(`^Every person in the ${where} needs at least what the process breakdown`, 'u'), 'straight after the status that points at it');
    const short = briefWriteReply({ stored: true, modelHash: 'a'.repeat(64), coverage: whole }).coverage;
    // The first three lines, and besides them the lines that point down the two trees.
    const lead = [...whole.next.keys()].slice(0, BRIEF_DIRECTIONS);
    assert.equal(short.next.length, new Set([...lead, ...(whole.down ?? [])]).size);
    // What the least is, and the tools that record it, are inside what the short form keeps of the line.
    assert.match(short.next[1], /comparable Cuts read across the life for what they want, how they see their wants' fulfilment, what they see as threatened and what they feel\./u);
    assert.match(short.next[1], /record the Cuts as series about the person \(life_series_record\)\./u);
    assert.match(short.next[1], /1 of 1 do not yet: Ada Lovelace \(no body, kin, [^)]*; no Cuts for [^)]*\)\.$/u, 'the first person comes whole, with what they lack');
    assert.ok(short.next[1].length <= BRIEF_LINE + 5, `${short.next[1].length} characters`);
    // The default surface offers neither life_profile_compile nor life_series_plan, so the report does not send anyone to them.
    assert.doesNotMatch(whole.next.join(' '), /life_profile_compile|life_series_plan/u);
    // The first gap to guess is still among the lines kept.
    assert.ok(short.next.some((line) => /^Guess the state of 1 process\(es\) that have none/u.test(line)), JSON.stringify(short.next.map((line) => line.slice(0, 60))));
  }
});

test('the report names a tool only where the surface offers it', (t) => {
  const before = { addons: process.env.MEANING_MODEL_ADDONS, surface: process.env.MEANING_MODEL_SURFACE };
  t.after(() => { for (const [key, value] of [['MEANING_MODEL_ADDONS', before.addons], ['MEANING_MODEL_SURFACE', before.surface]]) {
    if (value === undefined) delete process.env[key]; else process.env[key] = value; } });
  const m = model();
  m.processes.push(scalar('world.population', null)); m.value_series.push(values('world.population', [1800, 1900]));
  delete process.env.MEANING_MODEL_ADDONS; delete process.env.MEANING_MODEL_SURFACE;
  assert.match(coverageReport(m).next[1], /with life_people_record, give every process values \(life_values_record, with each process's subject\)/u);
  assert.doesNotMatch(coverageReport(m).next[1], /life_profile_compile/u);
  process.env.MEANING_MODEL_SURFACE = 'full';
  assert.match(coverageReport(m).next[1], /with life_people_record \(or compile person_scaffold with life_profile_compile\), give every process values/u);
  delete process.env.MEANING_MODEL_SURFACE; process.env.MEANING_MODEL_ADDONS = 'construction-archive';
  assert.match(coverageReport(m).next[1], /\(or compile person_scaffold with life_profile_compile\)/u, 'the add-on that holds the tool brings its name back');
});

test('a surname that is also the name of a slow process says nothing about the processes of that person', () => {
  const named = (name) => {
    const m = complete(model());
    m.meaning_model.referents[0].boundary = `${name}, a tailor`;
    m.processes = m.processes.filter((process) => process.id !== 'ada.place');
    m.value_series = m.value_series.filter((series) => series.process_id !== 'ada.place');
    for (const process of m.processes) process.scale.label = `${name}: ${process.id.split('.').at(-1).replace('_', ' ')}`;
    return peopleCheck(m, indexModel(m), tracksFor(m)).incomplete.map(({ name: _, ...gaps }) => gaps);
  };
  assert.deepEqual(named('Francis Place'), named('Francis Hall'));
  assert.deepEqual(named('Place')[0].missingSlow, ['place']);
});
