// Plain numbers colliding. The model's jumps were read from Cuts alone, so two recorded values meeting were seen by
// nothing: in a story run of 25 November the cost of a page of tables by hand fell while the cost by the engine rose,
// the office shelved the engine there, and no jump named it. These hold the reading of dated values against each
// other, the read of one moment before it is written, and that a route passes no less easily for it.
import assert from 'node:assert/strict';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { firstWrite } from '../src/first-write.mjs';
import { eventsChange } from '../src/events-record.mjs';
import { peopleChange } from '../src/people-record.mjs';
import { valuesChange, valuesReport } from '../src/values-record.mjs';
import { applyModelChange } from '../src/model-change.mjs';
import { begunHere } from './areas-helper.mjs';
import { largestJumps, modelJumps, momentRead, NUMBER_KINDS, personStateAt, processCollisions, questionModel } from '../src/model-questions.mjs';
import { routeJumps } from '../src/storytelling-world.mjs';
import { selectUntoldJumps, untoldJumpsLine } from '../src/passage-write.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const HASH = 'a'.repeat(64);
const seedModel = () => { const seed = firstWrite().arguments.model; seed.meaning_model.events[0].interval = { start: 1800, end: 1900 }; return seed; };
const apply = (model, change) => applyModelChange(model, HASH, change.change ?? change).successor;
const points = (list) => list.map(([time, value]) => ({ time, value, tag: 'sketch' }));
const numbers = (model, options = {}) => modelJumps(model, { limit: Infinity, ...options }).jumps.filter((jump) => NUMBER_KINDS.includes(jump.kind));

// An office, and what a page of its tables costs by hand and by engine.
function office() {
  let model = seedModel();
  model.meaning_model.referents = [...(model.meaning_model.referents ?? []), { id: 'thing.office', boundary: 'An assurance office', continuity_criterion: 'the same company', interval: { start: 1800, end: 1900 },
    lifecycle_event_id: null, authority: null, uncertainty: { kind: 'unknown' }, provenance: ['sketch'] }];
  const cost = (processId, label, list) => ({ processId, process: { label, unit: 'shillings a page', subject: 'thing.office' }, points: points(list) });
  model = apply(model, valuesChange(model, { holder: 'writer', reason: 'costs', values: [
    cost('office.cost.hand', 'Cost of a page by hand', [[1840, 6], [1850, 4.5], [1855, 3.5], [1858, 3]]),
    cost('office.cost.engine', 'Cost of a page by the engine', [[1850, 4], [1853, 5], [1857, 9]])] }));
  return model;
}

test('two values in one unit about one thing that change order are a jump, in the shape every jump has', () => {
  const model = office();
  assert.deepEqual(modelJumps(model, { numbers: false }).jumps, [], 'Cuts alone see nothing here');
  const [jump, ...rest] = numbers(model);
  assert.deepEqual(rest, [], 'one collision, told once');
  assert.equal(jump.kind, 'crossing');
  assert.deepEqual(jump.at, [1850, 1853]);
  assert.deepEqual(jump.eventIds, []);
  assert.deepEqual(jump.processes, ['office.cost.hand', 'office.cost.engine']);
  assert.equal(jump.subject, 'thing.office');
  assert.ok(jump.size > 0 && jump.size <= 0.8);
  assert.equal(jump.what, 'Between 1850 and 1853, Cost of a page by the engine passes Cost of a page by hand: Cost of a page by the engine goes from 4 to 5 while Cost of a page by hand goes from 4.5 to about 3.9 (shillings a page). No Event holds this yet.');
  // An Event that moves one of them in that stretch holds the collision, and a route can then render it.
  const held = apply(model, eventsChange(model, { holder: 'writer', events: [{ id: 'event.shelved', label: 'The actuary lays the engine aside', start: 1852, end: 1852.5,
    moves: [{ process: 'office.cost.engine', after: 4.9 }] }] }));
  const [told] = numbers(held);
  assert.deepEqual(told.eventIds, ['event.shelved']);
  assert.doesNotMatch(told.what, /No Event holds this yet/u);
});

test('one value rising while another falls in the same stretch is a jump, where the two are about one thing', () => {
  let model = seedModel();
  model = apply(model, valuesChange(model, { holder: 'writer', reason: 'the book', values: [
    { processId: 'book', process: { label: 'The book of conditions', unit: 'clauses' }, points: points([[1840, 0], [1860, 20]]) },
    { processId: 'book.written', process: { label: 'Clauses written', unit: 'clauses (cumulative)', parent: 'book' }, points: points([[1843, 8], [1850, 12], [1852, 17]]) },
    { processId: 'book.kept', process: { label: 'Clauses kept', unit: 'clauses both keep', parent: 'book' }, points: points([[1843, 5], [1850, 5], [1852, 1]]) },
    // A value under another parent moves the other way in those years and is not read against them.
    { processId: 'weather', process: { label: 'Rain', unit: 'inches a year' }, points: points([[1843, 30], [1850, 30], [1852, 10]]) }] }));
  const found = numbers(model);
  assert.deepEqual(found.map((jump) => [jump.kind, jump.processes]), [['opposite', ['book.written', 'book.kept']]], JSON.stringify(found));
  assert.equal(found[0].what, 'From 1850 to 1852, Clauses written rises from 12 to 17 while Clauses kept falls from 5 to 1. No Event holds this yet.');
  assert.deepEqual(found[0].at, [1850, 1852]);
});

// Two people who meet, with first guesses on the default scales of a life.
function pair(values = {}) {
  let model = seedModel();
  model = apply(model, peopleChange(model, { holder: 'writer', people: [
    { name: 'Mara Voss', born: 1810, until: 1880, values: values.mara ?? {} },
    { name: 'Jon Hale', born: 1812, until: 1885, values: values.jon ?? {} }] }));
  return apply(model, eventsChange(model, { holder: 'writer', events: [{ id: 'event.meet', label: 'They meet at the works', start: 1840, end: 1840.1, people: [{ id: 'Mara Voss' }, { id: 'Jon Hale' }] }] }));
}

test('a change of order between two people is read only where both values move', () => {
  // Jon's standing collapses past Mara's, which does not move: that is his fall, not a meeting of the two.
  const oneSided = pair({ mara: { standing: [[1830, 5], [1860, 5]] }, jon: { standing: [[1830, 8], [1845, 8], [1846, 1], [1860, 1]] } });
  assert.deepEqual(numbers(oneSided), []);
  // Hers rises as his falls and they change order: a crossing between the two.
  const both = pair({ mara: { standing: [[1830, 3], [1845, 3], [1848, 8], [1860, 8]] }, jon: { standing: [[1830, 8], [1845, 8], [1848, 2], [1860, 2]] } });
  const [jump] = numbers(both);
  assert.equal(jump.kind, 'crossing');
  assert.deepEqual(jump.at, [1845, 1848]);
  assert.equal(jump.what, 'Between 1845 and 1848, Mara Voss: standing passes Jon Hale: standing: Mara Voss: standing goes from 3 to 8 while Jon Hale: standing goes from 8 to 2. No Event holds this yet.');
  // Named people limit the people read.
  assert.deepEqual(numbers(both, { people: [{ id: 'person.mara-voss' }] }), []);
  // Two people the model never brings together are not read against each other.
  const apart = structuredClone(both);
  apart.meaning_model.events = apart.meaning_model.events.filter((event) => event.id !== 'event.meet');
  apart.meaning_model.event_referent_bindings = apart.meaning_model.event_referent_bindings.filter((binding) => binding.target?.event_id !== 'event.meet');
  assert.deepEqual(numbers(apart), []);
});

test('one person arriving at the top of one scale and the bottom of another at once is a jump; a value that has always stood there is not', () => {
  const arriving = pair({ mara: { standing: [[1830, 4], [1850, 5], [1856, 10], [1870, 6]], worth: [[1830, 6], [1850, 6], [1856, 1], [1870, 5]] } });
  const found = numbers(arriving);
  const extremes = found.find((jump) => jump.kind === 'extremes');
  assert.ok(extremes, JSON.stringify(found));
  assert.equal(extremes.subject, 'person.mara-voss');
  assert.equal(extremes.what, 'At 1856, Mara Voss: standing stands at 10 and Mara Voss: worth at 1: the top of one scale and the bottom of another at once. No Event holds this yet.');
  // The two moves that brought her there change the order of the two, and are told once, as that.
  assert.deepEqual(found.filter((jump) => jump.kind !== 'extremes').map((jump) => [jump.kind, jump.at]), [['crossing', [1850, 1856]]], JSON.stringify(found));
  // Partnership at nothing for a whole life, with standing reaching its top: how the life stands, and no collision.
  const standing = pair({ mara: { standing: [[1830, 4], [1850, 5], [1856, 10], [1870, 6]], partnership: [[1830, 0], [1870, 0]] } });
  assert.deepEqual(numbers(standing).filter((jump) => jump.kind === 'extremes'), []);
});

test('a draw that landed on its least likely answer is a jump, where the draws are given', () => {
  const model = seedModel();
  model.meaning_model.events.push({ id: 'event.choice', boundary: 'The choice', description: 'She chooses.', interval: { start: 1850, end: 1850.1 }, participants: {}, process_ids: [], observation_process_ids: [], region: null, substrate: null, provenance: [] });
  model.meaning_model.normalized_cuts = [{ id: 'cut.choice', parent_event_id: 'event.choice', question: 'What does she decide to do with the letters?', unit: 'one decision',
    answers: [{ key: 'keep', weight: 0.7 }, { key: 'burn', weight: 0.2 }, { key: 'send', weight: 0.1 }, { key: 'remainder', weight: 0 }] }];
  assert.deepEqual(numbers(model), [], 'without the graph the draws are unknown');
  assert.deepEqual(numbers(model, { draws: [{ cutId: 'cut.choice', realized: 'keep' }] }), [], 'the likeliest answer is no surprise');
  const [jump] = numbers(model, { draws: [{ cutId: 'cut.choice', realized: 'send' }] });
  assert.deepEqual([jump.kind, jump.subject, jump.eventIds, jump.at], ['draw', 'cut.choice', ['event.choice'], [1850, 1850.1]]);
  assert.equal(jump.what, '"What does she decide to do with the letters?" was drawn to send (0.10), its least likely answer, against keep (0.70).');
});

test('the largest jumps keep a third of their places for collisions of plain numbers, largest first', () => {
  const cut = (size) => ({ kind: 'decision', size });
  const number = (size) => ({ kind: 'opposite', size });
  const all = [cut(0.8), cut(0.8), cut(0.7), cut(0.7), cut(0.6), cut(0.6), number(0.5), number(0.4), number(0.3)];
  assert.deepEqual(largestJumps(all, 5), [cut(0.8), cut(0.8), cut(0.7), number(0.5), number(0.4)]);
  assert.deepEqual(largestJumps(all, 6).filter((jump) => jump.kind === 'opposite').length, 2);
  assert.deepEqual(largestJumps(all, Infinity), all);
  assert.deepEqual(largestJumps(all.filter((jump) => jump.kind === 'decision'), 3), [cut(0.8), cut(0.8), cut(0.7)], 'nothing is kept back where there are none');
  const ahead = [number(0.9), number(0.85), number(0.82), cut(0.8), cut(0.7), cut(0.6)];
  assert.deepEqual(largestJumps(ahead, 3), [number(0.9), number(0.85), number(0.82)], 'and nothing is held down where they lead');
});

test('a passage reply shows the largest untold jump and, beside it, the largest of the other family', () => {
  const [decision, shift, crossing] = [{ kind: 'decision', size: 0.8, what: 'A close decision.' }, { kind: 'shift', size: 0.7, what: 'A shift.' }, { kind: 'crossing', size: 0.4, what: 'Two costs change order.' }];
  assert.equal(untoldJumpsLine([decision, shift, crossing]), 'the model\'s largest jumps no passage tells yet: A close decision. Two costs change order.');
  assert.equal(untoldJumpsLine([decision, shift]), 'the model\'s largest jumps no passage tells yet: A close decision. A shift.', 'as before where the model has one family');
  assert.equal(untoldJumpsLine([crossing]), 'the model\'s largest jumps no passage tells yet: Two costs change order.');
  assert.equal(untoldJumpsLine([]), null);
});

test('a route passes no less easily for plain numbers being read', () => {
  // A decision at an Event, and two costs that cross where no Event holds them.
  const model = office();
  model.meaning_model.events.push({ id: 'event.choice', boundary: 'The choice', description: 'The board chooses.', interval: { start: 1845, end: 1845.1 }, participants: {}, process_ids: [], observation_process_ids: [], region: null, substrate: null, provenance: [] },
    { id: 'event.elsewhere', boundary: 'Elsewhere', description: 'A dinner.', interval: { start: 1846, end: 1846.1 }, participants: {}, process_ids: [], observation_process_ids: [], region: null, substrate: null, provenance: [] });
  model.meaning_model.normalized_cuts = [{ id: 'cut.choice', parent_event_id: 'event.choice', question: 'What does the board decide to do?', unit: 'one decision',
    answers: [{ key: 'buy', weight: 0.5 }, { key: 'wait', weight: 0.5 }, { key: 'remainder', weight: 0 }] }];
  const through = routeJumps(model, [{ id: 'part.1', eventIds: ['event.choice'] }]);
  assert.deepEqual(through.jumps.map((jump) => jump.kind), ['decision', 'crossing'], 'the collision is shown beside the decision');
  assert.deepEqual([through.rendered, through.unanswered], [1, false], 'a route through the decision passes as before, the collision unrendered');
  assert.equal(routeJumps(model, [{ id: 'part.1', eventIds: ['event.elsewhere'] }]).unanswered, true, 'a route through neither is asked why, as before');
  // Numbers alone ask nothing of a route: before they were read this model had no jumps and every route passed.
  const plain = office();
  plain.meaning_model.events.push({ id: 'event.elsewhere', boundary: 'Elsewhere', description: 'A dinner.', interval: { start: 1846, end: 1846.1 }, participants: {}, process_ids: [], observation_process_ids: [], region: null, substrate: null, provenance: [] });
  const only = routeJumps(plain, [{ id: 'part.1', eventIds: ['event.elsewhere'] }]);
  assert.deepEqual([only.jumps.length, only.rendered, only.unanswered], [1, 0, false]);
  // A route through an Event that holds the collision renders it, and that counts.
  const held = apply(model, eventsChange(model, { holder: 'writer', events: [{ id: 'event.shelved', label: 'The actuary lays the engine aside', start: 1852, end: 1852.5, moves: [{ process: 'office.cost.engine', after: 4.9 }] }] }));
  assert.deepEqual([routeJumps(held, [{ id: 'part.1', eventIds: ['event.shelved'] }]).rendered, routeJumps(held, [{ id: 'part.1', eventIds: ['event.shelved'] }]).unanswered], [1, false]);
});

test('through the real server: before a moment is written, one small read shows what is colliding then and how each person speaks', async (t) => {
  const client = new Client({ name: 'number-jumps-test', version: '1' });
  const env = { ...process.env, MEANING_MODEL_ADDONS: '' }; delete env.LIFE_SIM_STATE_FILE; delete env.MEANING_MODEL_REPLIES;
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [join(here, '..', 'src', 'server.ts')], env }));
  t.after(() => client.close());
  const call = async (name, args) => { const result = await client.callTool({ name, arguments: args });
    assert.ok(!result.isError, `${name}: ${JSON.stringify(result.content).slice(0, 600)}`); return result.structuredContent; };
  const seed = firstWrite().arguments; seed.model.meaning_model.events[0].interval = { start: 1800, end: 1900 };
  let modelHash = (await call('life_model_register', seed)).modelHash;
  modelHash = (await call('life_people_record', { requestId: 'people', previousModelHash: modelHash, holder: 'writer', people: [
    { name: 'Mara Voss', who: 'an actuary', born: 1810, until: 1880, values: { standing: [[1830, 3], [1845, 3], [1848, 8], [1860, 8]], trust: [[1830, 6], [1847, 6], [1848, 2]] } },
    { name: 'Jon Hale', who: 'an engineer', born: 1812, until: 1885, values: { standing: [[1830, 8], [1845, 8], [1848, 2], [1860, 2]] } }] })).modelHash;
  modelHash = (await call('life_events_record', { requestId: 'events', previousModelHash: modelHash, holder: 'writer', events: [
    { id: 'event.meet', label: 'They meet at the works', start: 1840, end: 1840.1, people: [{ id: 'Mara Voss' }, { id: 'Jon Hale' }] }] })).modelHash;
  modelHash = (await call('life_series_record', { requestId: 'speech', previousModelHash: modelHash, reason: 'How she speaks.', subject: 'person.mara-voss', parentEventId: 'event.person.mara-voss.is.speech',
    series: { id: 'speech-mara', question: 'Which register carries her speech in the period?', unit: 'the words she speaks in the period',
      answers: [{ key: 'exact', meaning: 'Exact and dry, figures first.' }, { key: 'warm', meaning: 'Warm and loose, to family.' }] },
    readings: [{ start: 1830, end: 1845, why: 'Careful, and she apologises for her figures.', weights: { exact: 0.4, warm: 0.6 }, tag: 'sketch' },
      { start: 1845, end: 1860, why: 'Short sentences; she no longer explains herself.', weights: { exact: 0.8, warm: 0.2 }, tag: 'sketch' }] })).modelHash;

  const moment = await call('life_model_questions', { modelHash, at: 1847, moment: true, people: [{ id: 'person.mara-voss' }, { id: 'person.jon-hale' }] });
  assert.deepEqual(Object.keys(moment), ['modelHash', 'at', 'colliding', 'people', 'more']);
  assert.ok(JSON.stringify(moment).length < 3_000, `the read of a moment is small: ${JSON.stringify(moment).length} characters`);
  assert.ok(moment.colliding.some((jump) => jump.kind === 'crossing' && /Mara Voss: standing passes Jon Hale: standing/u.test(jump.what)), JSON.stringify(moment.colliding));
  const [mara, jon] = moment.people;
  assert.equal(mara.who, 'Mara Voss (person.mara-voss), aged 37');
  assert.match(mara.stands, /^trust 6 since 1847, 2 by 1848; standing 3 since 1845, 8 by 1848/u, 'what is about to move for her comes first');
  assert.equal(mara.speaks, 'exact 0.8 (Exact and dry, figures first.), warm 0.2 (Warm and loose, to family.). Short sentences; she no longer explains herself.');
  assert.equal(jon.speaks, undefined, 'a person whose speech was never read says nothing of it');
  assert.match(jon.stands, /^standing 8 since 1845, 2 by 1848/u);
  // Where nothing collides the read says so with an empty list.
  assert.deepEqual((await call('life_model_questions', { modelHash, at: 1820, moment: true, people: [{ id: 'person.mara-voss' }] })).colliding, []);
  // The whole read carries the same, beside everything it returned before; moment without a time is the whole read.
  const whole = await call('life_model_questions', { modelHash, at: 1847, people: [{ id: 'person.mara-voss' }] });
  assert.ok(whole.questions && whole.coverage && whole.states.length === 1);
  assert.deepEqual(whole.states[0].speech.registers.map((item) => [item.key, item.weight]), [['exact', 0.8], ['warm', 0.2]]);
  assert.equal(whole.states[0].speech.covers, true);
  assert.ok(Array.isArray(whole.colliding));
  const timeless = await call('life_model_questions', { modelHash, moment: true });
  assert.ok(timeless.questions && timeless.coverage && timeless.colliding === undefined, 'asked without a time it refuses nothing and returns the whole read');

  // A future observer's reading of standing must not displace the nearer record of trust.
  modelHash = (await call('life_values_record', { requestId: 'other-account', previousModelHash: modelHash,
    holder: 'person.jon-hale', reason: 'His first estimate.', values: [
      { processId: 'person.mara-voss.standing', points: points([[1846.6, 9]]) }] })).modelHash;
  const mixed = await call('life_model_questions', { modelHash, at: 1846.5, moment: true, people: [{ id: 'person.mara-voss' }] });
  assert.match(mixed.people[0].stands, /^trust \[writer\] 6 since 1830, 6 by 1847; standing \[writer\] 3 since 1845, 8 by 1848 \/ \[person\.jon-hale\] 9 from 1846\.6/u);
});

test('the short read distinguishes the account from what another person believes about it', () => {
  const who = 'person.mara-voss';
  let model = pair();
  const processId = who + '.balance';
  model = apply(model, valuesChange(model, { holder: 'ledger', reason: 'Books closed.', values: [
    { processId, process: { label: 'Balance', unit: 'pounds', subject: who }, points: points([[1851, 1000]]) }] }));
  model = apply(model, valuesChange(model, { holder: 'person.jon-hale', reason: 'He learns of it later.', values: [
    { processId, points: points([[1852, 0], [1853, 1000]]) }] }));
  const at = 1852;
  const read = m => momentRead(m, { at, states: [personStateAt(m, who, at)] }).people[0].stands;
  const before = structuredClone(model.value_series);
  const line = read(model);
  assert.match(line, /\[ledger\] 1000 since 1851/u);
  assert.match(line, /\[person\.jon-hale\] 0 since 1852, 1000 by 1853/u);
  assert.doesNotMatch(line, /balance 0/u);
  assert.deepEqual(model.value_series, before);
  model.processes.find(p => p.id === processId).access_scopes = ['private'];
  assert.doesNotMatch(read(questionModel(model, [])), /balance|ledger|jon-hale|1000/u);
  assert.equal(read(questionModel(model, ['private'])), line);
});

test('same-day disagreement survives reordered series and the compact limit names omitted accounts', () => {
  const who = 'person.mara-voss';
  const processId = who + '.promise';
  let model = pair();
  const record = (holder, state, time) => {
    const process = { label: 'Promise', subject: who, states: [['standing', 'Still stands'], ['broken', 'Broken']] };
    model = apply(model, valuesChange(model, { holder, reason: 'Their reading.', values: [
      { processId, ...(holder === 'record' ? { process } : {}), points: [{ time, state, tag: 'inferred' }] }] }));
  };
  const read = () => momentRead(model, { at: 1851, states: [personStateAt(model, who, 1851)] }).people[0].stands;
  record('record', 'broken', 1850);
  record('person.jon-hale', 'broken', 1851);
  record(who, 'standing', 1851);
  const line = read();
  assert.match(line, /\[record\] broken since 1850/u);
  assert.match(line, /\[person\.mara-voss\] standing since 1851/u);
  assert.match(line, /\[person\.jon-hale\] broken since 1851/u);
  model.value_series.reverse();
  assert.equal(read(), line);
  record('later', 'standing', 1852);
  assert.match(read(), /1 more holder\b/u);
  assert.doesNotMatch(read(), /later/u);
});

test('a lone observer is still named and a future point is dated as such', () => {
  const who = 'person.mara-voss';
  const model = pair({ mara: { standing: [[1845, 3], [1848, 8]] } });
  const line = momentRead(model, { at: 1840, states: [personStateAt(model, who, 1840)] }).people[0].stands;
  assert.match(line, /standing 3 from 1845/u);
  assert.match(line, /writer/u);
});

test('a reading of speech from before the moment is shown as such', () => {
  const model = pair();
  const life = model.meaning_model.events.find((event) => event.id === 'event.person.mara-voss.life');
  model.meaning_model.events.push({ id: 'event.speech.early', boundary: 'speech 1830 to 1840', description: 'She apologises for her figures.', interval: { start: 1830, end: 1840 }, participants: { subject: 'person.mara-voss' },
    process_ids: [], observation_process_ids: [], region: null, substrate: life.id, provenance: [] });
  model.meaning_model.event_relations.push({ id: 'relation.speech.early', kind: 'contains', source_event_id: 'event.person.mara-voss.is.speech', target_event_id: 'event.speech.early', description: null, authority: null, uncertainty: { kind: 'unknown' }, provenance: [] });
  model.meaning_model.normalized_cuts = [...(model.meaning_model.normalized_cuts ?? []), { id: 'cut.speech.early', parent_event_id: 'event.speech.early', question: 'Which register carries her speech?', unit: 'her words',
    answers: [{ key: 'warm', weight: 0.6, meaning: 'Warm and loose.' }, { key: 'exact', weight: 0.4 }, { key: 'remainder', weight: 0 }] }];
  assert.equal(personStateAt(model, 'person.mara-voss', 1825).speech, undefined, 'nothing is read before the first reading');
  const state = personStateAt(model, 'person.mara-voss', 1850);
  assert.deepEqual([state.speech.at, state.speech.until, state.speech.covers, state.speech.how], [1830, 1840, false, 'She apologises for her figures.']);
  const read = momentRead(model, { at: 1850, states: [{ name: 'Mara Voss', ...state }] });
  assert.equal(read.people[0].speaks, 'warm 0.6 (Warm and loose.), exact 0.4. She apologises for her figures. (read for 1830 to 1840; no reading of their speech covers this moment)');
});

test('a broad umbrella parent does not pair unrelated macro units, while same-unit siblings, sub-parents and same-subject pairs still collide', () => {
  let model = seedModel();
  model = apply(model, valuesChange(model, { holder: 'writer', reason: 'macro backdrop and engines', values: [
    // Span 1830 to 1860 (30 years -> 5-year stretch limit), so every 2-3 year move below is well within reach.
    { processId: 'world', points: points([[1830, 5], [1860, 5]]) },
    // Unrelated macro background trends directly under world: must NOT pair against each other.
    { processId: 'world.cholera', process: { label: 'Cholera deaths', unit: 'deaths a year', parent: 'world' }, points: points([[1847, 500], [1849, 14000]]) },
    { processId: 'world.bankrate', process: { label: 'Bank rate', unit: 'percent a year', parent: 'world' }, points: points([[1847, 8], [1849, 2.5]]) },
    { processId: 'world.letters', process: { label: 'Letters posted', unit: 'millions a year', parent: 'world' }, points: points([[1847, 76], [1849, 220]]) },
    // Unrelated generic defined scales directly under world: must NOT pair against each other.
    { processId: 'world.threads', process: { label: 'Thread standard', scale: { minimum: 0, maximum: 10, anchors: [[0, 'none'], [10, 'universal']], meaning: 'standard' }, parent: 'world' }, points: points([[1847, 2], [1849, 8]]) },
    { processId: 'world.rail_mood', process: { label: 'Railway mania', scale: { minimum: 0, maximum: 10, anchors: [[0, 'calm'], [10, 'fever']], meaning: 'fever' }, parent: 'world' }, points: points([[1847, 9], [1849, 2]]) },
    // Same empirical unit directly under world: SHOULD still cross.
    { processId: 'ae.design', process: { label: 'Analytical Engine design', unit: 'share drawn (%)', parent: 'world' }, points: points([[1848, 70], [1849.5, 55]]) },
    { processId: 'de2.design', process: { label: 'Second Engine design', unit: 'share drawn (%)', parent: 'world' }, points: points([[1848, 40], [1849.5, 85]]) },
    // Focused sub-parent under world: SHOULD still pair different-unit aspects of the same thing.
    { processId: 'business', process: { label: 'The business', scale: { minimum: 0, maximum: 10, anchors: [[0, 'closed'], [10, 'thriving']], meaning: 'health' }, parent: 'world' }, points: points([[1844, 5], [1850, 5]]) },
    { processId: 'business.orders', process: { label: 'Written orders', unit: 'customers', parent: 'business' }, points: points([[1845, 1], [1848, 6]]) },
    { processId: 'business.cash', process: { label: 'Cash remaining', unit: 'pounds', parent: 'business' }, points: points([[1845, 3000], [1848, 400]]) }] }));
  const found = numbers(model);
  const pairs = found.map((jump) => `${jump.kind}:${jump.processes.join('|')}`);
  assert.ok(pairs.includes('crossing:ae.design|de2.design'), `same-unit siblings under world cross: ${JSON.stringify(pairs)}`);
  assert.ok(pairs.includes('opposite:business.cash|business.orders') || pairs.includes('opposite:business.orders|business.cash'), `sub-parent aspects collide: ${JSON.stringify(pairs)}`);
  assert.ok(!found.some((jump) => jump.processes.includes('world.cholera') || jump.processes.includes('world.bankrate') || jump.processes.includes('world.letters')),
    `unrelated macro units under world must not collide: ${JSON.stringify(pairs)}`);
  assert.ok(!found.some((jump) => jump.processes.includes('world.threads') && jump.processes.includes('world.rail_mood')),
    `unrelated 0-10 scales under world must not collide: ${JSON.stringify(pairs)}`);
});

test('selectUntoldJumps drops pre-story and already-passed Event-less backdrop and prefers in-story jumps over earlier backstory', () => {
  let model = pair({
    mara: { standing: [[1820, 3], [1827, 3], [1829, 9], [1860, 9]], trust: [[1820, 8], [1827, 8], [1829, 2], [1860, 2]] },
    jon: { standing: [[1820, 8], [1845, 8], [1848, 2], [1860, 2]] },
  });
  // Add an Event holding Mara's 1827-1829 backstory, plus an Event-less 1844-1845 collision and an in-story 1850 collision.
  model = apply(model, valuesChange(model, { holder: 'writer', reason: 'costs', values: [
    { processId: 'office', process: { label: 'Office', unit: 'pounds' }, points: points([[1840, 100], [1855, 100]]) },
    { processId: 'office.early_a', process: { label: 'Early A', unit: 'shillings', parent: 'office' }, points: points([[1840, 2], [1842, 8], [1855, 8]]) },
    { processId: 'office.early_b', process: { label: 'Early B', unit: 'shillings', parent: 'office' }, points: points([[1840, 8], [1842, 2], [1855, 2]]) },
    { processId: 'office.mid_a', process: { label: 'Mid A', unit: 'pence', parent: 'office' }, points: points([[1844, 2], [1845, 9], [1855, 9]]) },
    { processId: 'office.mid_b', process: { label: 'Mid B', unit: 'pence', parent: 'office' }, points: points([[1844, 9], [1845, 2], [1855, 2]]) },
    { processId: 'office.late_a', process: { label: 'Late A', unit: 'farthings', parent: 'office' }, points: points([[1849, 2], [1851, 9], [1855, 9]]) },
    { processId: 'office.late_b', process: { label: 'Late B', unit: 'farthings', parent: 'office' }, points: points([[1849, 9], [1851, 2], [1855, 2]]) }] }));
  model = apply(model, eventsChange(model, { holder: 'writer', events: [
    { id: 'event.backstory', label: 'Mara breaks with her mentor', start: 1828, end: 1828.5, moves: [{ process: 'person.mara-voss.trust', after: 3 }] },
    { id: 'event.ch1', label: 'The story begins', start: 1843.6, end: 1843.7, people: [{ id: 'Mara Voss' }] },
    { id: 'event.ch5', label: 'The reckoning', start: 1850, end: 1850.5, moves: [{ process: 'office.late_a', after: 6 }] }] }));

  // At Ch1 (1843.6): pre-story 1840-1842 unheld backdrop is dropped, and 1827-1829 backstory yields to in-story 1844-1845 & 1849-1851 jumps.
  const atCh1 = selectUntoldJumps(model, { told: new Set(['event.ch1']), routeEventIds: ['event.ch1', 'event.ch5'], currentTimes: [1843.6] });
  assert.ok(!atCh1.some((jump) => jump.processes?.includes('office.early_a')), `pre-story backdrop dropped: ${JSON.stringify(atCh1.map((j) => j.what))}`);
  assert.ok(!atCh1.some((jump) => jump.eventIds.includes('event.backstory')), `backstory yields while in-story jumps remain: ${JSON.stringify(atCh1.map((j) => j.what))}`);
  assert.ok(atCh1.some((jump) => jump.processes?.includes('office.mid_a')), 'upcoming unheld in-story jump is shown');
  assert.ok(atCh1.some((jump) => jump.processes?.includes('office.late_a')), 'upcoming held in-story jump is shown');

  // Once the writer reaches 1848: the already-passed Event-less 1844-1845 jump drops off instead of squatting, leaving 1849-1851.
  const at1848 = selectUntoldJumps(model, { told: new Set(['event.ch1']), routeEventIds: ['event.ch1', 'event.ch5'], currentTimes: [1848] });
  assert.ok(!at1848.some((jump) => jump.processes?.includes('office.mid_a')), `passed Event-less jump drops off: ${JSON.stringify(at1848.map((j) => j.what))}`);
  assert.ok(at1848.some((jump) => jump.processes?.includes('office.late_a')), 'remaining in-story jump is surfaced');

  // Once every in-story jump is told, an untold Event-backed earlier jump is still returned as fallback.
  const allInStoryTold = selectUntoldJumps(model, { told: new Set(['event.ch1', 'event.ch5']), routeEventIds: ['event.ch1', 'event.ch5'], currentTimes: [1850] });
  assert.ok(allInStoryTold.some((jump) => jump.eventIds.includes('event.backstory')), 'fallback keeps untold Event-backed jumps when none remain in-story');
});

test('valuesReport and processCollisions surface collisions for newly recorded processes, including 2-point series and short-form length limits', () => {
  let model = office();
  const report = valuesReport(begunHere(model), { holder: 'writer', focus: ['office.cost.engine'], focusWindow: [1850, 1857] });
  assert.equal(report.colliding.length, 1);
  assert.match(report.next[1], /Numbers colliding here: Between 1850 and 1853, Cost of a page by the engine passes Cost of a page by hand/u);
  assert.ok(report.next[1].length <= 880, `fits inside brief reply 900-char limit: ${report.next[1].length}`);
  // A 2-point series has no `shows` (which needs >=3 points), yet still surfaces its collision in next[1].
  let twoPoint = seedModel();
  twoPoint = apply(twoPoint, valuesChange(twoPoint, { holder: 'writer', reason: 'two points', values: [
    { processId: 'book', process: { label: 'Book', unit: 'clauses' }, points: points([[1840, 0], [1860, 20]]) },
    { processId: 'book.written', process: { label: 'Written', unit: 'clauses written', parent: 'book' }, points: points([[1850, 10], [1852, 18]]) },
    { processId: 'book.kept', process: { label: 'Kept', unit: 'clauses kept', parent: 'book' }, points: points([[1850, 8], [1852, 1]]) }] }));
  const twoReport = valuesReport(begunHere(twoPoint), { holder: 'writer', focus: ['book.kept'], focusWindow: [1850, 1852] });
  assert.equal(twoReport.shows, undefined);
  assert.match(twoReport.next[1], /^Numbers colliding in what you just recorded: From 1850 to 1852, Written rises from 10 to 18 while Kept falls from 8 to 1\./u);
  // Outside the written time window, or for another holder, nothing unrelated is reported.
  assert.deepEqual(processCollisions(model, { processIds: ['office.cost.engine'], holder: 'writer', from: 1830, to: 1840 }), []);
  assert.deepEqual(processCollisions(model, { processIds: ['office.cost.engine'], holder: 'someone-else', from: 1850, to: 1857 }), []);
});

test('through the real server in brief-reply mode: life_values_record and life_events_record surface collisions on the write reply', async (t) => {
  const client = new Client({ name: 'collision-write-reply-test', version: '1' });
  const env = { ...process.env, MEANING_MODEL_ADDONS: '' }; delete env.LIFE_SIM_STATE_FILE; delete env.MEANING_MODEL_REPLIES;
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [join(here, '..', 'src', 'server.ts')], env }));
  t.after(() => client.close());
  const call = async (name, args) => { const result = await client.callTool({ name, arguments: args });
    assert.ok(!result.isError, `${name}: ${JSON.stringify(result.content).slice(0, 600)}`); return result.structuredContent; };
  const seed = firstWrite().arguments; seed.model.meaning_model.events[0].interval = { start: 1800, end: 1900 };
  let modelHash = (await call('life_model_register', seed)).modelHash;
  modelHash = (await call('life_values_record', { requestId: 'v1', previousModelHash: modelHash, holder: 'writer', reason: 'hand cost', values: [
    { processId: 'office.cost.hand', process: { label: 'Cost by hand', unit: 'shillings a page', parent: 'world' }, points: points([[1840, 6], [1850, 4.5], [1855, 3.5], [1858, 3]]) }] })).modelHash;
  // Recording the competing engine cost triggers the crossing right inside the short life_values_record reply.
  const v2 = await call('life_values_record', { requestId: 'v2', previousModelHash: modelHash, holder: 'writer', reason: 'engine cost', values: [
    { processId: 'office.cost.engine', process: { label: 'Cost by engine', unit: 'shillings a page', parent: 'world' }, points: points([[1850, 4], [1853, 5], [1857, 9]]) }] });
  assert.ok(v2.shortForm, 'default reply is in short form');
  assert.match(v2.values.next[1], /Numbers colliding here: Between 1850 and 1853, Cost by engine passes Cost by hand/u);
  // Recording an Event that moves one of the colliding processes surfaces the collision right inside events.colliding.
  const ev = await call('life_events_record', { requestId: 'e1', previousModelHash: v2.modelHash, holder: 'writer', events: [
    { id: 'event.shelved', label: 'The actuary lays the engine aside', start: 1852, end: 1852.5, moves: [{ process: 'office.cost.engine', after: 4.9 }] }] });
  assert.ok(ev.shortForm, 'default reply is in short form');
  assert.ok(Array.isArray(ev.events.colliding) && ev.events.colliding.length >= 1, JSON.stringify(ev.events));
  assert.match(ev.events.colliding[0], /Cost by engine passes Cost by hand/u);
});

test('a single top-level thing with six differently measured leaf children keeps its collisions, while a nearly flat empirical series is ignored', () => {
  let model = seedModel();
  model = apply(model, valuesChange(model, { holder: 'writer', reason: 'company with six measures', values: [
    { processId: 'company', process: { label: 'Acme Co', scale: { minimum: 0, maximum: 10, anchors: [[0, 'failed'], [10, 'thriving']], meaning: 'overall health' } }, points: points([[2000, 5], [2030, 5]]) },
    { processId: 'company.revenue', process: { label: 'Revenue', unit: 'millions USD', parent: 'company' }, points: points([[2010, 20], [2013, 60], [2030, 60]]) },
    { processId: 'company.morale', process: { label: 'Morale', scale: { minimum: 0, maximum: 10, anchors: [[0, 'broken'], [10, 'high']], meaning: 'morale' }, parent: 'company' }, points: points([[2010, 8], [2013, 2], [2030, 2]]) },
    { processId: 'company.offices', process: { label: 'Offices', unit: 'offices', parent: 'company' }, points: points([[2010, 1.1], [2011.5, 1.11], [2013, 1.13], [2030, 1.13]]) },
    { processId: 'company.headcount', process: { label: 'Headcount', unit: 'employees', parent: 'company' }, points: points([[2010, 100], [2030, 100]]) },
    { processId: 'company.churn', process: { label: 'Churn', unit: 'percent a year', parent: 'company' }, points: points([[2010, 5], [2030, 5]]) },
    { processId: 'company.patents', process: { label: 'Patents', unit: 'filings', parent: 'company' }, points: points([[2010, 3], [2030, 3]]) }] }));
  const found = numbers(model);
  assert.ok(found.some((jump) => jump.kind === 'opposite' && jump.processes.includes('company.revenue') && jump.processes.includes('company.morale')),
    `six-measure company still collides: ${JSON.stringify(found.map((j) => j.what))}`);
  assert.ok(!found.some((jump) => jump.processes.includes('company.offices')),
    `nearly flat empirical series (1.10 to 1.13) must not count as moving: ${JSON.stringify(found.map((j) => j.what))}`);
});

test('in a large cast past the global pair cap, focused processCollisions still finds collisions for the last person written', () => {
  const model = seedModel();
  model.value_series ??= [];
  const scale = { minimum: 0, maximum: 10 };
  // 140 people x 15 scales = 140 * 105 = 14,700 intra-person pairs (> PAIRS = 12,000).
  for (let i = 1; i <= 140; i += 1) {
    const id = `person.p${String(i).padStart(3, '0')}`;
    model.meaning_model.referents.push({ id, boundary: id, continuity_criterion: id, interval: { start: 1800, end: 1880 }, lifecycle_event_id: null, authority: null, uncertainty: { kind: 'unknown' }, provenance: ['sketch'] });
    for (let k = 0; k < 15; k += 1) {
      const pid = `${id}.s${k}`;
      model.processes.push({ id: pid, value_type: { kind: 'scalar', bounds: scale }, initial_value: { kind: 'scalar', value: 5 },
        unit: 'on a scale of 0 to 10', update_mode: 'observed', reference_frame: null, scale: { label: pid, kind: 'defined-scale', subject_referent_id: id },
        support: [], uncertainty: { kind: 'unknown' }, axes: [], access_scopes: [], provenance: ['sketch'] });
      const vals = i === 140 && k === 0 ? [[1820, 2], [1845, 2], [1848, 9], [1870, 9]]
        : i === 140 && k === 1 ? [[1820, 8], [1845, 8], [1848, 1], [1870, 1]]
        : [[1820, 5], [1870, 5]];
      model.value_series.push({ id: `values.${pid}`, process_id: pid, holder: 'writer', points: points(vals) });
    }
  }
  const hits = processCollisions(model, { processIds: ['person.p140.s0'], holder: 'writer', from: 1845, to: 1848 });
  assert.equal(hits.length, 1);
  assert.equal(hits[0].kind, 'crossing');
  assert.deepEqual(hits[0].processes.sort(), ['person.p140.s0', 'person.p140.s1']);
});

test('valuesReport preserves the guess sentence by dropping from two collisions to one before dropping the cue', () => {
  let model = seedModel();
  const longLabel = (prefix) => `${prefix} across the metropolitan ledger and parliamentary accounts of the business`;
  model = apply(model, valuesChange(model, { holder: 'writer', reason: 'long labels', values: [
    { processId: 'ledger', process: { label: 'Ledger', unit: 'pounds' }, points: points([[1830, 0], [1870, 0]]) },
    { processId: 'ledger.a', process: { label: longLabel('Private borrowings'), unit: 'pounds owed', parent: 'ledger' }, points: points([[1840, 100], [1845, 200], [1848, 1200], [1852, 900]]) },
    { processId: 'ledger.b', process: { label: longLabel('Public subscriptions'), unit: 'pounds pledged', parent: 'ledger' }, points: points([[1840, 1000], [1845, 1100], [1848, 200], [1852, 300]]) },
    { processId: 'ledger.c', process: { label: longLabel('Workshop staffing'), unit: 'hands employed', parent: 'ledger' }, points: points([[1840, 40], [1845, 42], [1848, 8], [1852, 10]]) }] }));
  const report = valuesReport(begunHere(model), { holder: 'writer', focus: ['ledger.a', 'ledger.b', 'ledger.c'], focusWindow: [1845, 1848] });
  assert.equal(report.colliding.length, 2, 'structured report still keeps both collisions');
  assert.ok(report.next[1].length <= 880, `fits inside brief reply 900-char limit: ${report.next[1].length}`);
  assert.match(report.next[1], /Numbers colliding here:/u);
  assert.match(report.next[1], /Ask why each happens.*each guess you add is another test of the rest\.$/u, 'keeps the guess sentence');
});
