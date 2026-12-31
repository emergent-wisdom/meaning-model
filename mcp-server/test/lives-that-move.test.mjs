// A life read once across years in which things happen looks complete to a check that asks only whether records exist,
// and stays flat in the viewer. The tool says so itself, the worst stretch first, and lays out the readings that would
// open it, each nested in the reading it details with the average it must keep.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { surfaceModes } from '../src/addon-config.mjs';
import { flatStretches, modelQuestions, readOpenQuestions } from '../src/model-questions.mjs';
import { applyModelChange } from '../src/model-change.mjs';
import { seriesPlan } from '../src/series-plan.mjs';
import { seriesChange } from '../src/series-record.mjs';

const t = ['lives-test'];
const event = (id, start, end, extra = {}) => ({ id, boundary: id, description: `What happens in ${id}.`, interval: start === null ? null : { start, end }, participants: { subject: 'ref.kim' }, process_ids: [], provenance: t, ...extra });
const contains = (source, target) => ({ id: `${source}>${target}`, kind: 'contains', source_event_id: source, target_event_id: target, provenance: t });
const outlook = (id, eventId, assurance, threat) => ({ id, parent_event_id: eventId, question: 'Across this stretch, how does Kim expect what they want to turn out?', unit: 'share of outlook',
  answers: [{ key: 'assurance', weight: assurance }, { key: 'threat', weight: threat }, { key: 'remainder', weight: Number((1 - assurance - threat).toFixed(6)) }], provenance: t });
// Kim's life read in three long stretches: a childhood with one Event in it, working years with two, and the years a
// story covers with six; the working years' period names a process the others do not.
function lifeModel() {
  const happenings = [event('e.school', 2001, 2001.1), event('e.job', 2012, 2012.1), event('e.flat', 2016, 2016.1),
    ...[2020.2, 2020.6, 2021.1, 2021.7, 2022.4, 2022.9].map((at, i) => event(`e.story${i}`, at, at + 0.05))];
  const events = [
    { ...event('event.world', 1900, 2030), participants: {} },
    event('event.kim.life', 1990, 2023.25), event('p.childhood', 1990, 2010), event('p.work', 2010, 2019.8, { process_ids: ['kim.known_faces'] }),
    event('p.story', 2019.8, 2023.25), ...happenings,
  ];
  const relations = [contains('event.world', 'event.kim.life'), ...['p.childhood', 'p.work', 'p.story'].map((id) => contains('event.kim.life', id)),
    contains('p.childhood', 'e.school'), contains('p.work', 'e.job'), contains('p.work', 'e.flat'), ...happenings.slice(3).map((item) => contains('p.story', item.id))];
  return { id: 'kim', time_unit: 'year', processes: [{ id: 'kim.known_faces', unit: 'count', support: [] }],
    meaning_model: { context_roots: [{ event_id: 'event.world', kind: 'accepted_world', provenance: t }],
      referents: [{ id: 'ref.kim', boundary: 'Kim, born 1990', lifecycle_event_id: 'event.kim.life', provenance: t }], events, event_relations: relations,
      normalized_cuts: [outlook('cut.childhood', 'p.childhood', 0.6, 0.3), outlook('cut.work', 'p.work', 0.66, 0.2), outlook('cut.story', 'p.story', 0.55, 0.35)] } };
}

test('the stretches still read once come worst first: where most happens, then the longest', () => {
  const stretches = flatStretches(lifeModel(), 'ref.kim');
  assert.deepEqual(stretches.map((item) => [item.cut, item.events]), [['cut.story', 6], ['cut.work', 2]], 'a childhood with one Event in it is not yet a stretch to open');
  const { questions } = modelQuestions(lifeModel(), { limit: 40 });
  const stretch = questions.find((item) => item.kind === 'reading-stretch-unopened');
  assert.match(stretch.question, /^Kim: "Across this stretch, how does Kim expect what they want to turn out\?" is read once from 2019\.8 to 2023\.25/u);
  assert.match(stretch.question, /life_series_plan lays out the readings/u);
  assert.equal(stretch.tool, 'life_series_plan');
  assert.ok(questions.findIndex((item) => item.kind === 'reading-stretch-unopened') < 3, 'a life that does not move is among the first things asked');
});

// Kim's life again, held by no wider Event and with a choice in it, and beside it a person and a machine that are names
// with dates and a workshop that takes part in two Events and has no history.
function thinLives() {
  const model = { ...lifeModel(), revision: { number: 3 } }, native = model.meaning_model;
  native.events.push(event('event.kim.life.is.work', 1990, 2023.25), { ...event('event.lee.life', 1980, 2023), participants: {} },
    { ...event('event.press.life', 1985, 2023), participants: {} }, event('p.away', 2019.8, 2019.9), event('e.choice', 2021, 2021.5));
  native.context_roots = []; native.events = native.events.filter((item) => item.id !== 'event.world');
  native.event_relations = native.event_relations.filter((item) => item.source_event_id !== 'event.world');
  native.event_relations.push(contains('event.kim.life', 'event.kim.life.is.work'), contains('event.kim.life', 'p.away'), contains('p.story', 'e.choice'));
  native.referents.push({ id: 'ref.lee', boundary: 'Lee, born 1980', lifecycle_event_id: 'event.lee.life', provenance: t },
    { id: 'ref.press', boundary: 'The press, built in 1985', lifecycle_event_id: 'event.press.life', provenance: t }, { id: 'ref.workshop', boundary: 'The workshop', provenance: t });
  for (const id of ['e.job', 'e.flat']) native.events.find((item) => item.id === id).participants.place = 'ref.workshop';
  native.normalized_cuts.push({ id: 'cut.choice', parent_event_id: 'e.choice', question: 'Does Kim sell the press?', unit: 'decision',
    answers: [{ key: 'sell', weight: 0.6 }, { key: 'remainder', weight: 0.4 }], provenance: t });
  return model;
}

test('an open question names the tools the surface offers, and every one of them where it is there', async (t2) => {
  const before = { MEANING_MODEL_ADDONS: process.env.MEANING_MODEL_ADDONS, MEANING_MODEL_SURFACE: process.env.MEANING_MODEL_SURFACE };
  const set = (values) => { for (const [key, value] of Object.entries(values)) if (value === undefined) delete process.env[key]; else process.env[key] = value; };
  t2.after(() => set(before));
  const draw = { id: 'draw.choice', node_type: 'direction_draw', text: JSON.stringify({ kind: 'decision', cutId: 'cut.choice', realized: 'remainder' }) };
  const service = { inspectModel: async () => ({ model: thinLives() }),
    queryNarrativeGraph: async () => ({ graph: { source: { model_hash: 'a'.repeat(64) } }, roots: [], nodes: [draw], edges: [] }) };
  const people = [{ id: 'ref.kim' }, { id: 'ref.lee' }, { id: 'ref.nobody', name: 'Mo' }];
  const ask = async (values) => { set({ MEANING_MODEL_ADDONS: undefined, MEANING_MODEL_SURFACE: undefined, ...values });
    return (await readOpenQuestions(service, { modelHash: 'a'.repeat(64), graphHash: 'b'.repeat(64), people, limit: 200 })).questions; };
  const named = (text) => String(text).match(/\blife_[a-z_]+[a-z]/gu) ?? [];
  const depend = ['life-missing', 'processes-few', 'process-empty', 'periods-missing', 'period-uncut', 'wants-missing', 'shocks-few', 'moment-unmodeled', 'why-local', 'choices-missing',
    'macro-missing', 'remainder-unopened', 'life-thin', 'weights-unestimated', 'secondary-without-life', 'reading-stretch-unopened', 'understanding-outside'];
  const all = await ask({ MEANING_MODEL_SURFACE: 'full' });
  assert.deepEqual(depend.filter((kind) => !all.some((item) => item.kind === kind)), [], 'the model raises the questions whose tools depend on the surface');
  assert.deepEqual([...new Set(all.flatMap((item) => named(item.tool)))].filter((tool) => ['life_meaning_query', 'life_profile_compile', 'life_estimate_cut_shares', 'life_series_plan'].includes(tool)).sort(),
    ['life_estimate_cut_shares', 'life_meaning_query', 'life_profile_compile', 'life_series_plan']);
  for (const values of [{}, { MEANING_MODEL_ADDONS: 'estimation' }, { MEANING_MODEL_ADDONS: 'construction-archive' }]) {
    const open = await ask(values), offered = surfaceModes().has;
    assert.deepEqual(open.map((item) => item.kind), all.map((item) => item.kind), 'the same questions, whatever is offered');
    assert.deepEqual(open.flatMap((item) => [item.tool, item.question].flatMap(named).filter((tool) => !offered(tool)).map((tool) => `${item.kind}: ${tool}`)), [], JSON.stringify(values));
    for (const [i, item] of open.entries()) if (named(all[i].tool).every(offered)) assert.deepEqual(item, all[i], 'a question whose tools are all there is unchanged');
  }
});

test('a reading the viewer would draw apart from its curve is named, with the process its Event names', () => {
  const { questions } = modelQuestions(lifeModel(), { limit: 40 });
  const split = questions.find((item) => item.kind === 'series-split');
  assert.ok(split, 'the working years sit in a period that names kim.known_faces');
  assert.match(split.question, /is read 3 times, but 1 of the readings \(from 2010 to 2019\.8\) sit in Events that name processes the others do not \(kim\.known_faces\)/u);
});

test('the plan lays out quarters nested in the readings they detail, with the shares those must keep', () => {
  const plan = seriesPlan(lifeModel(), { subject: 'ref.kim', from: 2013, to: 2023.25, step: 'quarter' });
  const [series] = plan.series;
  assert.equal(series.slots.length, 42, 'forty-one quarters from 2013 to the first of 2023, one of them cut where the working years end');
  assert.deepEqual(series.slots.slice(0, 2).map((slot) => [slot.start, slot.end, slot.label, slot.within]), [[2013, 2013.25, '2013 Q1', 'cut.work'], [2013.25, 2013.5, '2013 Q2', 'cut.work']]);
  // The working years end at 2019.8, inside a quarter: the slot stops there and the next one starts in the story's stretch.
  assert.deepEqual(series.slots.filter((slot) => slot.start >= 2019.5 && slot.start < 2020).map((slot) => [slot.start, slot.end, slot.within]),
    [[2019.5, 2019.75, 'cut.work'], [2019.75, 2019.8, 'cut.work'], [2019.8, 2020, 'cut.story']]);
  assert.deepEqual(series.keep.map((item) => [item.cut, item.shares.assurance, item.slots]), [['cut.work', 0.66, 28], ['cut.story', 0.55, 14]]);
  assert.match(plan.rule, /revise it with a recorded reason rather than bending the detail to fit/u);
  assert.throws(() => seriesPlan(lifeModel(), { subject: 'ref.kim', from: 2013, to: 2010 }), /from must come before to/u);
  assert.throws(() => seriesPlan(lifeModel(), { subject: 'ref.nobody', from: 2013, to: 2020 }), /has no series to plan/u);
  const yearly = seriesPlan(lifeModel(), { subject: 'ref.kim', from: 1990, to: 2013, step: 'year' }).series[0];
  assert.ok(yearly.slots.every((slot) => slot.end - slot.start <= 1 + 1e-9) && yearly.slots[0].label === '1990');
});

test('a plan by month names every month once, and by quarter every quarter, in any year', () => {
  for (const year of [1993, 2013, 2014]) {
    const model = lifeModel();
    const labels = (step) => seriesPlan(model, { subject: 'ref.kim', from: year, to: year + 1, step }).series[0].slots.map((slot) => slot.label);
    assert.deepEqual(labels('month'), Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`));
    assert.deepEqual(labels('quarter'), ['Q1', 'Q2', 'Q3', 'Q4'].map((quarter) => `${year} ${quarter}`));
  }
});

test('where finer readings already stand inside a long one, the plan gives what the open slots must average to', () => {
  const planned = (finer, step = 'year') => {
    const model = lifeModel();
    const mm = model.meaning_model;
    const add = (id, start, end, assurance, threat) => { mm.events.push(event(id, start, end)); mm.event_relations.push(contains('event.kim.life', id)); mm.normalized_cuts.push(outlook(`cut.${id}`, id, assurance, threat)); };
    add('p.turn', 2023.25, 2029.25, 0.7, 0.3);
    mm.events.find((item) => item.id === 'event.kim.life').interval.end = 2029.25;
    for (const item of finer) add(...item);
    return seriesPlan(model, { subject: 'ref.kim', from: 2023.25, to: 2029.25, step }).series[0].keep;
  };
  // Six years at 0.3 with two of them already read at 0.7: the four others average 0.1.
  const [turn] = planned([['p.crisis', 2024.25, 2026.25, 0.3, 0.7]], 0.25);
  assert.deepEqual([turn.shares, turn.readingShares.threat], [{ assurance: 0.9, threat: 0.1, remainder: 0 }, 0.3], 'the long reading\'s own shares stay beside them');
  assert.equal(planned([['p.crisis', 2024.25, 2026.25, 0.3, 0.7]], 0.25)[1].shares.threat, 0.7, 'the slots inside the finer reading keep that one');
  const [whole] = planned([['p.weeks', 2023.3, 2023.4, 0.1, 0.9]]);
  assert.deepEqual([whole.shares.threat, whole.readingShares], [0.3, undefined], 'a reading inside a slot is part of what the slot averages');
  const [over] = planned([['p.crisis', 2024.25, 2026.25, 0.05, 0.95]], 0.25);
  assert.deepEqual([over.shares.threat, over.cannotHold], [0.3, 'The finer readings inside it already take more threat than it allows for the whole stretch: revise it or them.'], 'no shares of the slots could keep it');
});

// A second question about Kim, whose readings a test records and whose plan it reads.
const question = 'How do Kim\'s waking hours divide?';
const record = (model, stretches) => applyModelChange(model, 'a'.repeat(64), seriesChange(model, { subject: 'ref.kim', reason: 'r',
  series: { id: 'hours', question, unit: 'waking hours', answers: [{ key: 'work', meaning: 'Work.' }, { key: 'home', meaning: 'Home.' }] },
  readings: stretches.map(({ start, end, work = 0.6 }) => ({ start, end, weights: { work, home: Number((1 - work).toFixed(6)) }, tag: 'sketch', why: 'w' })) })).successor;
const hours = (model, from, to, step) => seriesPlan(model, { subject: 'ref.kim', question, from, to, step }).series[0];
const slotsOf = (...asked) => hours(...asked).slots;
const recordable = () => ({ ...lifeModel(), revision: { number: 0, previous_model_hash: null, reason: 'r', provenance: t } });

test('where a step\'s edge falls inside a short reading, the slots beside it end and begin where the reading does', () => {
  const stretches = (slots) => slots.map((slot) => [slot.start, slot.end, slot.label]);
  // Mid-March to mid-April, across the edge of a quarter.
  const spring = record(recordable(), [{ start: 2012.2, end: 2012.3 }]);
  const year = slotsOf(spring, 2012, 2013, 'quarter');
  assert.deepEqual(stretches(year), [[2012, 2012.2, '2012 Q1'], [2012.3, 2012.5, '2012 Q2'], [2012.5, 2012.75, '2012 Q3'], [2012.75, 2013, '2012 Q4']]);
  assert.deepEqual(slotsOf(record(spring, year), 2012, 2013, 'quarter'), [], 'recorded as they are, the year is read');
  // Where the plan itself begins or ends inside the reading, no slot reaches into it or past what was asked for.
  assert.deepEqual(stretches(slotsOf(spring, 2012.25, 2012.5, 'quarter')), [[2012.3, 2012.5, '2012 Q2']]);
  assert.deepEqual(stretches(slotsOf(spring, 2012, 2012.25, 'quarter')), [[2012, 2012.2, '2012 Q1']]);
  // A finer reading inside the short one changes nothing, and inside a long one the open slots average to what is left of it.
  const nested = record(spring, [{ start: 2012.22, end: 2012.28 }]);
  assert.deepEqual(stretches(slotsOf(nested, 2012, 2012.5, 'quarter')), [[2012, 2012.2, '2012 Q1'], [2012.3, 2012.5, '2012 Q2']]);
  const long = hours(record(recordable(), [{ start: 2012, end: 2013 }, { start: 2012.2, end: 2012.3, work: 0.9 }]), 2012, 2013, 'quarter');
  assert.deepEqual([long.keep[0].slots, long.keep[0].shares, long.keep[0].readingShares], [4, { work: 0.566667, home: 0.433333 }, { work: 0.6, home: 0.4 }]);
  // A plan that lies inside the reading divides it, as before.
  assert.deepEqual(stretches(slotsOf(spring, 2012.2, 2012.3, 'quarter')), [[2012.2, 2012.25, '2012 Q1'], [2012.25, 2012.3, '2012 Q2']]);
});

test('a plan keeps the edges of the readings as they are stored, so its slots nest in them and can be recorded as given', () => {
  // A reading from May to April, whose edges are thirds of a year.
  const life = recordable();
  const long = record(life, [{ start: 2012 + 1 / 3, end: 2013 + 1 / 3 }]);
  for (const [from, to] of [[2012 + 1 / 3, 2013 + 1 / 3], [2012.333333, 2013.333333], [2012, 2014]]) {
    const inside = slotsOf(long, from, to, 'quarter').filter((slot) => slot.start > 2012.3 && slot.end < 2013.4);
    assert.deepEqual(inside.map((slot) => [slot.start, slot.end, slot.label, Boolean(slot.within)]), [[2012 + 1 / 3, 2012.5, '2012 Q2', true], [2012.5, 2012.75, '2012 Q3', true],
      [2012.75, 2013, '2012 Q4', true], [2013, 2013.25, '2013 Q1', true], [2013.25, 2013 + 1 / 3, '2013 Q2', true]]);
    assert.deepEqual(slotsOf(record(long, inside), 2012 + 1 / 3, 2013 + 1 / 3, 'quarter'), [], 'recorded as they are, they are read');
  }
  // From the start of a life that begins at a third, and to an end like it, no slot lies outside the life.
  const young = { ...life, meaning_model: { ...life.meaning_model, events: life.meaning_model.events.map((item) => (item.id === 'event.kim.life' ? { ...item, interval: { start: 1989 + 1 / 3, end: 2023 + 2 / 3 } } : item)) } };
  const later = record(young, [{ start: 2012, end: 2013 }]);
  const edges = slotsOf(later, 1989 + 1 / 3, 2023 + 2 / 3, 'year');
  assert.deepEqual([edges[0].start, edges.at(-1).end], [1989 + 1 / 3, 2023 + 2 / 3]);
  assert.ok(record(later, edges));
  // Months already read, at exact twelfths, are not laid out again.
  const months = Array.from({ length: 12 }, (_, i) => ({ start: 2014 + i / 12, end: 2014 + (i + 1) / 12 }));
  assert.deepEqual(slotsOf(record(life, months), 2014, 2015, 'month'), []);
});

test('numeric steps in a day calendar retain calendar-year inputs and nest in the existing readings', () => {
  const model = lifeModel();
  const day = (year) => (year - 1970) * 365.2425;
  model.time_unit = 'civil_day_since_1970';
  for (const item of model.meaning_model.events) {
    item.interval = { start: day(item.interval.start), end: day(item.interval.end) };
  }
  const plan = seriesPlan(model, { subject: 'ref.kim', from: 2013, to: 2014, step: 30 });
  const [series] = plan.series;
  assert.equal(series.slots[0].start, 15705.4275, '2013 is converted to days since 1970 even with a numeric step');
  assert.equal(series.slots.at(-1).end, 16070.67, 'the end remains the requested calendar year');
  assert.equal(series.slots[0].end, 15720, 'step boundaries are multiples of 30 model days');
  assert.ok(series.slots.every((slot) => slot.end - slot.start <= 30 + 1e-9 && slot.within === 'cut.work'));
  assert.ok(series.slots.every((slot) => slot.label === '2013'), 'labels use years rather than days since the epoch');
  assert.deepEqual(series.keep.map((item) => [item.cut, item.shares.assurance, item.slots]), [['cut.work', 0.66, series.slots.length]]);
  const named = seriesPlan(model, { subject: 'ref.kim', from: 2013, to: 2014, step: 'quarter' }).series[0];
  assert.equal(named.slots.length, 4);
  assert.equal(named.slots[0].start, series.slots[0].start);
  assert.equal(named.slots.at(-1).end, series.slots.at(-1).end);
  assert.equal(named.slots[0].label, '2013 Q1');
});

test('life_series_plan answers over MCP in a model\'s own units', async (t2) => {
  const client = new Client({ name: 'lives-test', version: '0.1.0' });
  const env = { ...process.env, MEANING_MODEL_SURFACE: 'full', MEANING_MODEL_ADDONS: '' }; delete env.LIFE_SIM_STATE_FILE;
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [fileURLToPath(new URL('../src/server.ts', import.meta.url))], env }));
  t2.after(() => client.close());
  const call = async (name, args) => { const result = await client.callTool({ name, arguments: args }); assert.ok(!result.isError, JSON.stringify(result)); return result.structuredContent; };
  const markdown = await readFile(new URL('../../docs/examples/MINIMAL-MODEL-AND-GRAPH.md', import.meta.url), 'utf8');
  const [, registerRequest] = [...markdown.matchAll(/```json\n([\s\S]*?)```/gu)].map((match) => JSON.parse(match[1]));
  const registered = await call('life_model_register', registerRequest);
  const recorded = await call('life_series_record', { requestId: 'mood', previousModelHash: registered.modelHash, subject: 'referent.ada', parentEventId: 'event.ada.inner', reason: 'Follow her evening.',
    series: { id: 'ada-mood', question: 'How does Ada expect the evening to turn out?', unit: 'one unit of outlook', answers: [{ key: 'calm', meaning: 'It will be fine.' }, { key: 'worry', meaning: 'It may go wrong.' }] },
    readings: [{ start: 0, end: 6, weights: { calm: 0.7, worry: 0.3 }, tag: 'invented', why: 'A quiet day.' }, { start: 6, end: 12, weights: { calm: 0.4, worry: 0.6 }, tag: 'invented', why: 'The offer arrives.' }] });
  const plan = await call('life_series_plan', { modelHash: recorded.modelHash, subject: 'referent.ada', question: 'How does Ada expect the evening to turn out?', from: 6, to: 12, step: 2 });
  assert.equal(plan.series.length, 1, 'one series by its question');
  assert.deepEqual(plan.series[0].slots.map((slot) => [slot.start, slot.end]), [[6, 8], [8, 10], [10, 12]]);
  assert.equal(plan.series[0].keep[0].shares.calm, 0.4);
  const refused = await client.callTool({ name: 'life_series_plan', arguments: { modelHash: recorded.modelHash, subject: 'referent.ada', from: 6, to: 12, step: 'quarter' } });
  assert.ok(refused.isError && /not a calendar/u.test(JSON.stringify(refused.content)));
});

test('a stretch read once names the Events it passes over, the most important first', () => {
  const model = lifeModel();
  // The fifth Event of the story's years is the one that matters most to Kim's world.
  model.meaning_model.importance_scales = [{ id: 'importance.kim', audience: 'Kim and those around her', levels: [{ key: 'turning', anchor: 'Changes her life.' }, { key: 'passing', anchor: 'A day among others.' }], provenance: t }];
  model.meaning_model.event_importance = [{ id: 'i.4', event_id: 'e.story4', scale_id: 'importance.kim', level: 'turning', holder: 'm', provenance: t },
    { id: 'i.0', event_id: 'e.story0', scale_id: 'importance.kim', level: 'passing', holder: 'm', provenance: t }];
  const [story] = flatStretches(model, 'ref.kim');
  assert.deepEqual(story.examples, ['e.story4', 'e.story0', 'e.story1']);
});
