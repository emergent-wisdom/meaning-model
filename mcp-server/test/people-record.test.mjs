// Saying who someone is, across their whole life, in one small call (life_people_record).
import assert from 'node:assert/strict';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { firstWrite } from '../src/first-write.mjs';
import { applyModelChange } from '../src/model-change.mjs';
import { peopleChange, peopleRecordDescription, peopleRecordSchema } from '../src/people-record.mjs';
import { eventsChange } from '../src/events-record.mjs';
import { valuesChange } from '../src/values-record.mjs';
import { peopleCheck } from '../src/people-check.mjs';
import { indexModel, INNER_PROCESSES, modelQuestions, SLOW_PROCESSES } from '../src/model-questions.mjs';
import { LifeSimulationService } from '../src/service.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const HASH = 'a'.repeat(64);
const apply = (model, change) => applyModelChange(model, HASH, change).successor;
function world(start = 1780, end = 1900) {
  const seed = firstWrite().arguments.model;
  seed.meaning_model.events[0].interval = { start, end };
  return seed;
}
const record = (model, people, extra = {}) => peopleChange(model, { holder: 'test', people, ...extra });
// The tracks the coverage report judges the people check with: each process's values, with its subject.
function tracksFor(model) {
  const byId = new Map(model.processes.map((process) => [process.id, process]));
  return model.value_series.map((series) => ({ kind: 'values', id: series.process_id, subject: byId.get(series.process_id)?.scale?.subject_referent_id ?? null,
    times: [...new Set(series.points.map((point) => point.time))] }));
}
const gapsOf = (model, id) => peopleCheck(model, indexModel(model), tracksFor(model)).incomplete.find((person) => person.id === id) ?? { id, complete: true };
const slowValues = (born, until) => Object.fromEntries(SLOW_PROCESSES.map((key, index) => [key, [[born, 4 + (index % 5)], [until, 3]]]));

test('several people in one call are one change: each a life, the nine slow processes held inside it, speech and the inner carve', () => {
  const { change, receipt } = record(world(), [
    { name: 'Ada Lovelace', who: 'a mathematician', born: 1815, until: 1852, values: { body: [[1815, 6], [1852, 1, 'source']], trust: [[1815, 4], [1835, 2]] } },
    { name: 'Charles Babbage', born: 1791, until: 1871 },
    { id: 'person.mary', name: 'Mary Somerville', born: 1780, until: 1872, inner: false },
  ]);
  assert.deepEqual(receipt.ids, ['person.ada-lovelace', 'person.charles-babbage', 'person.mary']);
  assert.equal(receipt.processes, 9 + 6 + 9 + 6 + 9);
  assert.equal(receipt.values, 4);
  const after = apply(world(), change);
  assert.equal(after.revision.number, 1, 'one revision holds every person');
  const ada = after.meaning_model.referents.find((referent) => referent.id === 'person.ada-lovelace');
  assert.deepEqual([ada.boundary, ada.lifecycle_event_id, ada.interval], ['Ada Lovelace, a mathematician', 'event.person.ada-lovelace.life', { start: 1815, end: 1852 }]);
  const events = new Map(after.meaning_model.events.map((event) => [event.id, event]));
  assert.ok(after.meaning_model.event_relations.some((relation) => relation.kind === 'contains' && relation.source_event_id === 'event.world' && relation.target_event_id === 'event.person.ada-lovelace.life'));
  for (const key of [...SLOW_PROCESSES, 'speech']) {
    const holder = events.get(`event.person.ada-lovelace.is.${key}`);
    assert.ok(holder?.description, `${key} has a described holder Event`);
    assert.deepEqual(holder.interval, { start: 1815, end: 1852 });
    assert.ok(after.meaning_model.event_relations.some((relation) => relation.source_event_id === 'event.person.ada-lovelace.life' && relation.target_event_id === holder.id));
    assert.deepEqual(holder.process_ids, key === 'speech' ? [] : [`person.ada-lovelace.${key}`]);
  }
  const processes = new Map(after.processes.map((process) => [process.id, process]));
  for (const key of [...SLOW_PROCESSES, ...INNER_PROCESSES]) {
    const process = processes.get(`person.ada-lovelace.${key}`);
    assert.equal(process.scale.subject_referent_id, 'person.ada-lovelace');
    assert.deepEqual(process.value_type, { kind: 'scalar', bounds: { minimum: 0, maximum: 10 } });
    assert.ok(process.scale['anchor:0'] && process.scale['anchor:10'], `${key} is anchored`);
  }
  assert.match(processes.get('person.ada-lovelace.trust').scale.semantic_role, /^Ada Lovelace: trust: what they expect of other people; a starting carve of how they respond/u);
  assert.deepEqual([processes.get('person.ada-lovelace.trust').scale['anchor:0'], processes.get('person.ada-lovelace.trust').scale['anchor:10']], ['expects betrayal', 'expects good faith']);
  // A value recorded is the initial value; a process with none starts at the middle with the whole scale as its band.
  assert.equal(processes.get('person.ada-lovelace.body').initial_value.value, 6);
  assert.deepEqual(processes.get('person.ada-lovelace.kin').uncertainty, { kind: 'interval', lower: 0, upper: 10 });
  assert.match(processes.get('person.ada-lovelace.kin').support.join(' '), /no value recorded yet/u);
  assert.equal(processes.has('person.mary.trust'), false, 'inner false leaves the carve out');
  const trust = after.value_series.find((series) => series.process_id === 'person.ada-lovelace.trust');
  assert.deepEqual(trust.points.map((point) => [point.time, point.value, point.tag]), [[1815, 4, 'sketch'], [1835, 2, 'sketch']]);
  assert.equal(after.value_series.find((series) => series.process_id === 'person.ada-lovelace.body').points[1].tag, 'source');
  // One line for a person with no value on any inner process, none for a person with one, none for a person without the carve.
  assert.deepEqual(receipt.pointers, ['Charles Babbage: nothing yet says how they meet what happens to them (trust, safety, worth, agency, feeling, self-image); a first guess at 1791, one at each turn and one at 1871 would.']);
});

test('the inner line looks at what the model holds, not only at this call', () => {
  const model = apply(world(), record(world(), [{ name: 'Ada Lovelace', born: 1815, until: 1852, values: { worth: [[1815, 5]] } }, { name: 'Charles Babbage', born: 1791, until: 1871, values: { work: [[1820, 6]] } }]).change);
  const again = record(model, [{ name: 'Ada Lovelace', born: 1815, until: 1852, values: { work: [[1843, 9]] } }, { name: 'Charles Babbage', born: 1791, until: 1871, values: { body: [[1830, 6]] } }]);
  assert.deepEqual(again.receipt.pointers, ['Charles Babbage: nothing yet says how they meet what happens to them (trust, safety, worth, agency, feeling, self-image); a first guess at 1791, one at each turn and one at 1871 would.'],
    'a worth recorded earlier counts; slow values alone do not');
});

test('the description\'s example is a call the tool takes, with inner keys beside the slow ones', () => {
  const example = JSON.parse(/For example: (\{.*?\}\]\})\./u.exec(peopleRecordDescription)[1].replace('<hash>', 'a'.repeat(64)));
  const input = peopleRecordSchema.parse(example);
  const keys = Object.keys(input.people[0].values);
  assert.ok(keys.filter((key) => INNER_PROCESSES.includes(key)).length >= 2 && keys.some((key) => SLOW_PROCESSES.includes(key)), keys.join(', '));
  const { receipt } = peopleChange(world(1900, 2050), input);
  assert.equal(receipt.pointers, undefined, 'the example carries the inner layer, so nothing is asked');
});

test('the default structure, once given values, counts in the people check exactly as a scaffolded person does', async (t) => {
  const service = new LifeSimulationService();
  t.after(() => service.close());
  await service.initialize();
  // A scaffolded person, compiled by the engine and merged into the world, given the values coverage asks for: a scalar
  // about them for each slow process.
  const compiled = (await service.compileProfiles({ profileRequest: { schema: 'life-sim-rust-profile-compilation/v1',
    model: { id: 'p', time_unit: 'year', reason: 'A scaffolded person.', provenance: ['test'] },
    profiles: [{ kind: 'person_scaffold', profile: { id: 'scaffolded', subject_id: 'grace', person_boundary: 'Grace Hopper', continuity_criterion: 'one continuous human life',
      interval: { start: 1815, end: 1852 }, life_description: 'Her life.', level: 'processes', provenance: ['test'] } }] } })).model;
  const grace = 'referent.profile.scaffolded.person.grace';
  let model = apply(world(), { reason: 'Merge the scaffold.', upsert: { processes: compiled.processes, referents: compiled.meaning_model.referents, events: compiled.meaning_model.events,
    event_relations: [...compiled.meaning_model.event_relations, { id: 'relation.world.grace', kind: 'contains', source_event_id: 'event.world', target_event_id: 'event.profile.scaffolded.person.grace.life', uncertainty: { kind: 'unknown' }, provenance: ['test'] }],
    event_referent_bindings: compiled.meaning_model.event_referent_bindings } });
  const given = slowValues(1815, 1852);
  model = apply(model, valuesChange(model, { holder: 'test', reason: 'Values for the scaffold.', values: SLOW_PROCESSES.map((key) => ({ processId: `profile.scaffolded.person.grace.${key}`,
    process: { label: `Grace: ${key}`, scale: { minimum: 0, maximum: 10, anchors: [[0, 'low'], [10, 'high']] }, subject: grace }, points: given[key].map(([time, value]) => ({ time, value, tag: 'sketch' })) })) }));
  // The same life through life_people_record, with the same values and the inner carve given values too.
  model = apply(model, record(model, [{ name: 'Ada Lovelace', born: 1815, until: 1852, values: { ...given, trust: [[1815, 5], [1852, 2]], feeling: [[1815, 5], [1852, 3]] } }]).change);
  const strip = ({ id: _id, name: _name, ...rest }) => rest;
  const scaffolded = gapsOf(model, grace); const recorded = gapsOf(model, 'person.ada-lovelace');
  assert.deepEqual(strip(recorded), strip(scaffolded));
  assert.deepEqual([recorded.missingSlow, recorded.unvaluedSlow, recorded.ownProcesses], [[], [], 0], 'the inner carve is not a process of their own');
  // And with the same Cuts and one process of their own each, both are complete.
  for (const [person, life, base] of [[grace, 'event.profile.scaffolded.person.grace.life', 'grace'], ['person.ada-lovelace', 'event.person.ada-lovelace.life', 'ada']]) {
    const events = []; const relations = []; const cuts = [];
    for (const [period, start, end] of [['early', 1815, 1835], ['late', 1835, 1852]]) {
      const id = `event.${base}.${period}`;
      const workProc = person.startsWith('referent.profile.') ? 'profile.scaffolded.person.grace.work' : 'person.ada-lovelace.work';
      events.push({ id, boundary: `${base} ${period}`, description: `${base}'s ${period} years.`, interval: { start, end }, participants: {}, process_ids: period === 'early' ? [workProc] : [], observation_process_ids: [], region: null, substrate: null, provenance: ['test'] });
      relations.push({ id: `relation.${base}.${period}`, kind: 'contains', source_event_id: life, target_event_id: id, uncertainty: { kind: 'unknown' }, provenance: ['test'] });
      for (const [family, unit] of [['wants', 'motivational attention'], ['outlook', 'represented fulfillment outlook'], ['threat', 'share of what is seen as threatened'], ['feels', 'emotional attention']]) {
        cuts.push({ id: `cut.${base}.${family}.${period}`, parent_event_id: id, question: `${family}?`, unit, answers: [{ key: 'a', weight: 0.6 }, { key: 'b', weight: 0.4 }], provenance: ['authored'] });
      }
    }
    model.meaning_model.events.push(...events); model.meaning_model.event_relations.push(...relations); model.meaning_model.normalized_cuts.push(...cuts);
    model = apply(model, valuesChange(model, { holder: 'test', reason: 'A debt.', values: [{ processId: `${base}.debt`, process: { label: `${base}: debt`, unit: 'pounds', subject: person }, points: [{ time: 1840, value: 100, tag: 'sketch' }] }] }));
  }
  assert.equal(gapsOf(model, grace).complete, true, JSON.stringify(gapsOf(model, grace)));
  assert.equal(gapsOf(model, 'person.ada-lovelace').complete, true, JSON.stringify(gapsOf(model, 'person.ada-lovelace')));
});

test('a caller\'s own processes, values by short key and by id, and relationships', () => {
  const people = [
    { name: 'Ada Lovelace', born: 1815, until: 1852, inner: false,
      processes: [{ key: 'body' }, { key: 'debt', label: 'Her betting debt', unit: 'pounds' }, { key: 'home', states: [['with_mother', 'with her mother'], ['married', 'in her own house']] }],
      values: { body: [[1815, 7]], debt: [[1849, 500], [1852, 3200]], 'person.ada-lovelace.home': [[1815, 'with_mother'], [1835, 'married']] },
      relationships: [{ with: 'Anne Milbanke', values: [[1815, 6], [1830, 2]] }, { with: 'person.charles-babbage' }] },
    { name: 'Anne Milbanke', born: 1792, until: 1860, processes: false, inner: false },
    { name: 'Charles Babbage', born: 1791, until: 1871, processes: false, inner: false },
  ];
  const { change, receipt } = record(world(), people);
  const after = apply(world(), change);
  const ids = after.processes.map((process) => process.id).filter((id) => id.startsWith('person.'));
  // Each person's life is a process too (their age), whatever else they are given.
  assert.deepEqual(ids.sort(), ['person.ada-lovelace.body', 'person.ada-lovelace.debt', 'person.ada-lovelace.home', 'person.ada-lovelace.life',
    'person.ada-lovelace.with.anne-milbanke', 'person.ada-lovelace.with.charles-babbage', 'person.anne-milbanke.life', 'person.charles-babbage.life'].sort());
  const events = after.meaning_model.events.map((event) => event.id).filter((id) => id.includes('.is.'));
  assert.deepEqual(events, ['event.person.ada-lovelace.is.body'], 'a slow key keeps its holder Event; the caller\'s own processes need none');
  const home = after.value_series.find((series) => series.process_id === 'person.ada-lovelace.home');
  assert.deepEqual(home.points.map((point) => point.state), ['with_mother', 'married']);
  const bond = after.processes.find((process) => process.id === 'person.ada-lovelace.with.anne-milbanke');
  assert.equal(bond.scale.subject_referent_id, 'person.ada-lovelace');
  assert.equal(bond.scale.about_referent_id, 'person.anne-milbanke');
  assert.match(bond.scale.semantic_role, /how close and how trusting Ada Lovelace feels toward Anne Milbanke, as Ada Lovelace feels it/u);
  assert.ok(after.meaning_model.event_referent_bindings.some((binding) => binding.target.kind === 'process' && binding.target.process_id === bond.id && binding.referent_id === 'person.anne-milbanke'));
  assert.equal(receipt.values, 7);
  assert.equal(receipt.pointers, undefined, 'without the inner carve there is nothing to say of how they respond');
});

test('recording a person again adds to them and duplicates nothing', () => {
  let model = apply(world(), record(world(), [{ name: 'Ada Lovelace', born: 1815, until: 1852, values: { trust: [[1815, 5]] } }, { name: 'Charles Babbage', born: 1791, until: 1871 }]).change);
  const counts = (m) => ({ processes: m.processes.length, events: m.meaning_model.events.length, referents: m.meaning_model.referents.length,
    relations: m.meaning_model.event_relations.length, bindings: m.meaning_model.event_referent_bindings.length });
  const before = counts(model);
  const again = record(model, [{ name: 'Ada Lovelace', born: 1815, until: 1852, values: { trust: [[1835, 2]], work: [[1843, 9]] }, relationships: [{ with: 'Charles Babbage', values: [[1833, 7]] }] }]);
  assert.equal(again.receipt.updated, 1);
  assert.equal(again.receipt.processes, 1, 'only the relationship is new');
  model = apply(model, again.change);
  assert.deepEqual(counts(model), { ...before, processes: before.processes + 1, bindings: before.bindings + 1 });
  const trust = model.value_series.find((series) => series.process_id === 'person.ada-lovelace.trust');
  assert.deepEqual(trust.points.map((point) => [point.time, point.value]), [[1815, 5], [1835, 2]]);
  // New dates move the life and the Events that hold its processes, and the bindings with them.
  model = apply(model, record(model, [{ name: 'Ada Lovelace', born: 1815, until: 1860 }]).change);
  const index = new Map(model.meaning_model.events.map((event) => [event.id, event]));
  assert.deepEqual(index.get('event.person.ada-lovelace.life').interval, { start: 1815, end: 1860 });
  assert.deepEqual(index.get('event.person.ada-lovelace.is.kin').interval, { start: 1815, end: 1860 });
  assert.deepEqual(model.meaning_model.event_referent_bindings.find((binding) => binding.id === 'binding.person.ada-lovelace.is.kin.subject').interval, { start: 1815, end: 1860 });
});

test('what makes a record invalid is refused, naming the person and the fix', () => {
  const model = world(1800, 1900);
  assert.throws(() => record(model, [{ name: 'Charles Babbage', born: 1791, until: 1871 }]),
    /^Error: people\[0\] \(person\.charles-babbage\) \(1791 to 1871\) lies outside the world event\.world \(1800 to 1900\): widen the world by recording event\.world again with life_events_record \(its id, its label and a wider start or end\) before this call, or give within an Event that covers it\.$/u);
  assert.throws(() => record(model, [{ name: 'Ada', born: 1852, until: 1815 }]), /people\[0\] \(person\.ada\): until 1815 is not after born 1852/u);
  assert.throws(() => record(model, [{ name: 'Ada', born: 1815, until: 1852, within: 'event.nowhere' }]), /within names event\.nowhere, which is not an Event of the model/u);
  assert.throws(() => record(model, [{ name: 'Ada', born: 1815, until: 1852 }, { name: 'Ada', born: 1820, until: 1880 }]), /people\[1\] \(person\.ada\) has the id of people\[0\]; give each person of one call their own id \(two people with one name need an id each\)/u);
});

test('a principal is asked which Events made them and how they respond, until the model says', () => {
  let model = apply(world(), record(world(), [{ name: 'Ada Lovelace', born: 1815, until: 1852, inner: false, values: { body: [[1815, 6], [1852, 2]] } }]).change);
  // A Cut makes her a principal.
  model.meaning_model.events.push({ id: 'event.ada.youth', boundary: 'Youth', description: 'Her youth.', interval: { start: 1815, end: 1835 }, participants: {}, process_ids: [], observation_process_ids: [], region: null, substrate: null, provenance: ['test'] });
  model.meaning_model.event_relations.push({ id: 'relation.ada.youth', kind: 'contains', source_event_id: 'event.person.ada-lovelace.life', target_event_id: 'event.ada.youth', uncertainty: { kind: 'unknown' }, provenance: ['test'] });
  model.meaning_model.normalized_cuts.push({ id: 'cut.ada.wants', parent_event_id: 'event.ada.youth', question: 'What does she want?', unit: 'motivational attention', answers: [{ key: 'a', weight: 0.5 }, { key: 'b', weight: 0.5 }], provenance: ['authored'] });
  const asked = (m) => { const result = modelQuestions(m, { limit: 100 }); return { counts: result.counts, all: result.questions }; };
  let { counts, all } = asked(model);
  assert.equal(counts['formative-missing'], 1);
  assert.equal(counts['inner-missing'], 1);
  const formative = all.find((item) => item.kind === 'formative-missing');
  assert.deepEqual([formative.principal, formative.tool], [true, 'life_events_record']);
  assert.match(formative.question, /^Ada Lovelace's processes have values, and no Event in the model moves any of them/u);
  assert.equal(all.find((item) => item.kind === 'inner-missing').tool, 'life_people_record');
  // An Event that moves one of her processes answers the first; the inner carve with values over time answers the second.
  model = apply(model, eventsChange(model, { holder: 'test', events: [{ label: 'She falls ill', start: 1829, end: 1830, people: [{ id: 'person.ada-lovelace' }], moves: [{ process: 'person.ada-lovelace.body', before: 6, after: 2 }] }] }).change);
  model = apply(model, record(model, [{ name: 'Ada Lovelace', born: 1815, until: 1852, processes: false, values: { trust: [[1815, 5], [1830, 2]] } }]).change);
  ({ counts } = asked(model));
  assert.equal(counts['formative-missing'], undefined);
  assert.equal(counts['inner-missing'], undefined);
  // A secondary person is not asked.
  const secondary = apply(world(), record(world(), [{ name: 'Ada Lovelace', born: 1815, until: 1852, values: { body: [[1815, 6], [1852, 2]] } }]).change);
  assert.equal(asked(secondary).counts['formative-missing'], undefined);
});

test('through the real server: five people in one revision, with a short reply', async (t) => {
  const client = new Client({ name: 'people-record-test', version: '1' });
  const env = { ...process.env, MEANING_MODEL_ADDONS: '' };
  delete env.LIFE_SIM_STATE_FILE; delete env.MEANING_MODEL_REPLIES; delete env.MEANING_MODEL_LEAN_RESULTS;
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [join(here, '..', 'src', 'server.ts')], env }));
  t.after(() => client.close());
  const call = async (name, args) => {
    const result = await client.callTool({ name, arguments: args });
    assert.ok(!result.isError, `${name}: ${JSON.stringify(result.content).slice(0, 600)}`);
    return result.structuredContent;
  };
  const seed = firstWrite().arguments;
  seed.model.meaning_model.events[0].interval = { start: 1780, end: 1900 };
  const registered = await call('life_model_register', seed);
  const guess = (born, until, middle) => [[born, 5], [Math.round((born + until) / 2), middle], [until, 4]];
  const people = [['Ada Lovelace', 1815, 1852], ['Charles Babbage', 1791, 1871], ['Anne Milbanke', 1792, 1860], ['Mary Somerville', 1780, 1872], ['William King', 1805, 1893]]
    .map(([name, born, until]) => ({ name, born, until, values: { body: guess(born, until, 7), work: guess(born, until, 6), means: guess(born, until, 6), trust: guess(born, until, 3), worth: guess(born, until, 6) },
      ...(name === 'Ada Lovelace' ? { relationships: [{ with: 'Charles Babbage', values: [[1833, 6], [1843, 8]] }] } : {}) }));
  const reply = await call('life_people_record', { requestId: 'five', previousModelHash: registered.modelHash, holder: 'test', people });
  assert.equal(reply.stored, true);
  assert.ok(reply.shortForm, 'the reply gets the short form of a write');
  assert.equal(reply.people.ids.length, 5);
  assert.equal(reply.people.processes, 5 * 15 + 1);
  assert.equal(reply.people.values, 5 * 5 * 3 + 2);
  assert.deepEqual(reply.change.referents, { added: 5, replaced: 0, removed: 0 });
  const size = JSON.stringify(reply).length;
  // The same reply in every mode, now that people's lives are asked about wherever people are modeled. It was 5,075
  // characters here and 5,144 with the storytelling add-on; it is about 830 more since the short form keeps the line
  // that says what the least a life needs is, how to record it and who lacks what (coverage.mjs, peopleNext), and
  // about 1,100 more since it keeps the lines that point down the two trees (values-record.mjs, down), and about 650
  // more on the replies that carry the next area of the review of areas (areas.mjs), one write in three.
  assert.ok(size < 8_300, `the reply is ${size} characters`);
  assert.match(reply.coverage.next[1], /^Every person in the (story|model) needs at least what the process breakdown/u);
  assert.equal(reply.summary.revision_number, 1, 'one revision holds all five');
  assert.equal(reply.summary.meaning_model.referent_count, 5);
  // A value that cannot be written is left out and named in the short reply; the person is recorded.
  const partly = await call('life_people_record', { requestId: 'partly', previousModelHash: registered.modelHash, holder: 'test',
    people: [{ name: 'Ada Lovelace', born: 1815, until: 1852, values: { trust: [[1816, 6], [1820, 11]] } }] });
  assert.equal(partly.stored, true);
  assert.match(partly.people.leftOut[0], /people\[0\] \(person\.ada-lovelace\) values\.trust at 1820: 11 lies outside its scale, 0 to 10: left out/u);
  // What makes the person themself invalid is still refused, naming the person.
  const refused = await client.callTool({ name: 'life_people_record', arguments: { requestId: 'bad', previousModelHash: registered.modelHash, holder: 'test',
    people: [{ name: 'Ada Lovelace', born: 1852, until: 1815 }] } });
  assert.equal(refused.isError, true);
  assert.match(JSON.stringify(refused.content), /people\[0\] \(person\.ada-lovelace\): until 1815 is not after born 1852/u);
});

test('one thing that cannot be written does not cost the call: it is left out and named, and the people are recorded', () => {
  const model = world(1800, 1900);
  const { change, receipt } = record(model, [
    { id: 'person.ada', name: 'Augusta Ada King, Countess of Lovelace', born: 1815, until: 1852,
      values: { trust: [[1816, 6], [1820, 12], [1830, 4], [1830, 5]], courage: [[1820, 3]], speech: [[1820, 3]] },
      relationships: [{ with: 'Nobody' }, { with: 'person.ada' }, { with: 'Charles Babbage', values: [[1833, 7]] }] },
    { id: 'person.babbage', name: 'Charles Babbage', born: 1800, until: 1871, relationships: [{ with: 'Ada Lovelace', values: [[1833, 6]] }] },
  ]);
  // A person is found by their recorded name, and by part of it when only one person fits.
  const opened = change.upsert.processes.map((process) => process.id);
  assert.ok(opened.includes('person.ada.with.babbage'), 'her relationship names him by his name, though his id is his own');
  assert.ok(opened.includes('person.babbage.with.ada'), '"Ada Lovelace" fits one person of the call');
  assert.deepEqual(receipt.ids, ['person.ada', 'person.babbage']);
  const series = (processId) => change.upsert.value_series.filter((item) => item.process_id === processId).flatMap((item) => item.points.map((point) => [point.time, point.value]));
  assert.deepEqual(series('person.ada.trust'), [[1816, 6], [1830, 4]], 'the values that can be written are');
  assert.deepEqual(series('person.babbage.with.ada'), [[1833, 6]]);
  const left = receipt.leftOut.join('\n');
  for (const pattern of [/relationships\[0\] names Nobody, which fits no one person of the model or of this call: left out/u, /relationships\[1\] names this person: left out/u,
    /values\.trust at 1820: 12 lies outside its scale, 0 to 10: left out/u, /values\.trust at 1830: a second value at one time: left out/u,
    /values\.courage: courage is not a process of this person or of the model: left out\. Open it in a call of its own/u,
    /values\.speech: speech is read as Cuts, not values: left out/u]) assert.match(left, pattern);
  assert.equal(receipt.leftOut.length, 6);
});
