// Looking things up in a model without reading it whole: exact records by id with the records around them, a search by
// words or by time, one kind of record listed, and a series of readings read whole. Also what makes looking up
// unnecessary: a series extended by its id alone, and the drawn answer of a Cut linked from an Event by the tool.
import assert from 'node:assert/strict';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';

const here = dirname(fileURLToPath(import.meta.url));
const serverPath = join(here, '..', 'src', 'server.ts');

const unknown = { kind: 'unknown' };
const event = (id, boundary, start, end, subject = null) => ({ id, boundary, description: `${boundary}.`, interval: { start, end },
  participants: subject ? { subject } : {}, process_ids: [], observation_process_ids: [], region: null, substrate: null, provenance: ['lookup test'] });
const contains = (id, source, target) => ({ id, kind: 'contains', source_event_id: source, target_event_id: target, description: null, authority: null, uncertainty: unknown, provenance: ['lookup test'] });
const model = {
  schema: 'life-sim-rust-model/v1', id: 'protocol-history', time_unit: 'year', laws: [], initial_claims: [], dependencies: [],
  decomposition: [{ id: 'd.validators', kind: 'functional_refinement', parent: 'protocol', child: 'protocol.validators' }],
  processes: [
    { id: 'protocol', value_type: { kind: 'scalar', bounds: { minimum: 0, maximum: 10 } }, initial_value: { kind: 'scalar', value: 5 }, unit: 'on a scale of 0 to 10',
      update_mode: 'observed', reference_frame: null, scale: { semantic_role: 'How the protocol fares: a defined scale', label: 'How the protocol fares', 'anchor:0': 'abandoned', 'anchor:10': 'thriving' },
      support: ['lookup test'], uncertainty: unknown, axes: [], access_scopes: [], provenance: ['lookup test'] },
    { id: 'protocol.validators', value_type: { kind: 'scalar', bounds: { minimum: 0, maximum: 10000000 } }, initial_value: { kind: 'scalar', value: 0 },
      unit: 'validators', update_mode: 'observed', reference_frame: 'chain', scale: { semantic_role: 'active validators', label: 'Active validators', subject_referent_id: 'referent.protocol' },
      support: ['lookup test'], uncertainty: unknown, axes: [], access_scopes: [], provenance: ['lookup test'] }],
  revision: { number: 0, previous_model_hash: null, provenance: ['lookup test'], reason: 'A protocol and its world.' },
  meaning_model: {
    schema: 'life-sim-rust-meaning-model/v1',
    referents: [{ id: 'referent.protocol', boundary: 'A public blockchain protocol and its developer community', continuity_criterion: 'The same chain and its continuing community',
      lifecycle_event_id: 'event.protocol.life', interval: null, authority: null, uncertainty: unknown, provenance: ['lookup test'] }],
    events: [event('event.world', 'The accepted world', 2010, 2030), event('event.protocol.life', 'The protocol from its whitepaper to now', 2014, 2026, 'referent.protocol'),
      event('event.fork', 'A contested emergency fork', 2016.5, 2016.6, 'referent.protocol')],
    event_referent_bindings: [],
    event_relations: [contains('world.contains.life', 'event.world', 'event.protocol.life'), contains('life.contains.fork', 'event.protocol.life', 'event.fork')],
    normalized_cuts: [], context_roots: [{ event_id: 'event.world', kind: 'accepted_world', provenance: ['lookup test'] }],
    concepts: [], abstract_cuts: [], abstract_relations: [], encapsulation_cuts: [], physical_cuts: [], realizations: [],
  },
};
const priorities = { id: 'protocol-priorities', question: 'How does the protocol community\'s core priority divide between decentralization and efficiency?',
  unit: 'share of core development priority',
  answers: [{ key: 'decentralization', meaning: 'Who can validate, build, verify and govern.' }, { key: 'efficiency', meaning: 'Throughput, cost and speed.' }] };
const reading = (start, end, d, e) => ({ start, end, why: `The stretch from ${start} to ${end}.`, tag: 'inferred', weights: { decentralization: d, efficiency: e } });

async function connect(t) {
  const client = new Client({ name: 'model-lookup-test', version: '0.1.0' });
  const env = { ...process.env, MEANING_MODEL_ADDONS: '' }; delete env.LIFE_SIM_STATE_FILE;
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [serverPath], env }));
  t.after(() => client.close());
  const call = async (name, args) => client.callTool({ name, arguments: args });
  const ok = async (name, args) => { const result = await call(name, args); assert.ok(!result.isError, JSON.stringify(result.content)); return result.structuredContent; };
  const refused = async (name, args) => { const result = await call(name, args); assert.ok(result.isError, `${name} should refuse`); return result.content.map((part) => part.text ?? '').join(' '); };
  return { ok, refused };
}

test('a record is looked up by id, by words, by time or by kind, and a series is read whole, without the whole model', async (t) => {
  const { ok } = await connect(t);
  let { modelHash } = await ok('life_model_register', { requestId: 'base', model });
  ({ modelHash } = await ok('life_series_record', { requestId: 'series', previousModelHash: modelHash, subject: 'referent.protocol', series: priorities,
    reason: 'Two stretches with a gap between them.', readings: [reading(2014, 2016, 0.7, 0.3), reading(2018, 2020, 0.4, 0.6)] }));
  const look = (args) => ok('life_model_inspect', { modelHash, ...args });

  // By id: the record whole, under its collection, with what it refers to and what refers to it; a miss names the nearest ids.
  const byId = await look({ ids: ['event.fork', 'nope.fork'] });
  assert.equal(byId.schema, 'meaning-model-lookup/v1');
  assert.deepEqual([byId.matched, byId.fields, byId.items[0].collection, byId.items[0].definition.boundary], [1, 'full', 'events', 'A contested emergency fork']);
  assert.deepEqual(byId.items[0].refersTo, ['referent.protocol']);
  assert.deepEqual(byId.items[0].referredBy, { event_relations: { ids: ['life.contains.fork'] } });
  assert.deepEqual([byId.notFound, byId.closest], [['nope.fork'], { 'nope.fork': ['event.fork', 'life.contains.fork'] }]);
  assert.equal(byId.model, undefined, 'a lookup does not carry the model');

  // By words: one line per match, every word required, in ids as well as in the record's own words.
  const byWords = await look({ text: 'emergency fork' });
  assert.deepEqual([byWords.fields, byWords.items.map((item) => item.id)], ['summary', ['event.fork']]);
  assert.deepEqual(Object.keys(byWords.items[0]).sort(), ['collection', 'id', 'interval', 'name', 'snippet']);
  assert.match(byWords.next, /^Read the ones you need whole with ids\./u);
  assert.equal((await look({ text: 'emergency unicorn' })).matched, 0);

  // By time, and one kind listed; a process is a record like any other, with what it is part of and how far its values reach.
  const inTime = await look({ collections: ['events'], from: 2015.5, to: 2016.7 });
  assert.deepEqual(inTime.items.map((item) => item.id), ['event.world', 'event.protocol.life', 'event.fork'], 'the Events of that time, without the readings of series');
  assert.match(inTime.seriesReadings, /^Also matching, and not listed: 1 record of series readings\. Read a series with series/u);
  assert.equal((await look({ ids: ['cut.series.protocol-priorities.2014-2016'] })).items[0].collection, 'normalized_cuts', 'by id a reading is a record like any other');
  const kinds = await look({ collections: ['processes'] });
  assert.deepEqual(kinds.items.map((item) => [item.id, item.name, item.unit]), [['protocol', 'How the protocol fares', 'on a scale of 0 to 10'], ['protocol.validators', 'Active validators', 'validators']]);
  const process = (await look({ ids: ['protocol.validators'] })).items[0];
  assert.deepEqual([process.collection, process.about.partOf, process.about.values, process.definition.value_type.bounds.maximum], ['processes', ['protocol'], 0, 10000000]);
  assert.ok(process.referredBy.decomposition.ids.includes('d.validators'));

  // A series: listed, then whole, with every reading's stretch and shares and the stretch no reading covers.
  const listed = await look({ series: [] });
  assert.deepEqual(listed.series, [{ id: 'protocol-priorities', subject: 'referent.protocol', question: priorities.question, readings: 2, span: [2014, 2020] }]);
  assert.equal((await look({ series: [], text: 'rival' })).matched, 0);
  const whole = await look({ series: ['protocol-priorities', 'protocol-priority'] });
  const [series] = whole.series;
  assert.deepEqual([series.subject, series.under, series.unit, series.answers.map((answer) => answer.key), series.gaps], ['referent.protocol', 'event.protocol.life', priorities.unit, ['decentralization', 'efficiency'], [[2016, 2018]]]);
  assert.deepEqual(series.intervals.map((item) => [item.start, item.end, item.shares, item.tag]), [[2014, 2016, { decentralization: 0.7, efficiency: 0.3 }, 'inferred'], [2018, 2020, { decentralization: 0.4, efficiency: 0.6 }, 'inferred']]);
  assert.deepEqual([whole.notFound, whole.closest], [['protocol-priority'], { 'protocol-priority': ['protocol-priorities'] }]);
  assert.match(whole.next, /series: \{ id \} alone/u);

  // The summary and the whole definition are still there for whoever wants them.
  const summary = await look({});
  assert.equal(summary.schema === 'meaning-model-lookup/v1', false);
  assert.equal((await look({ includeDefinition: true })).model.meaning_model.events.length >= 5, true);

  // The values read says what a process is, beside its values.
  const values = await ok('life_values_query', { modelHash, processIds: ['protocol', 'protocol.validators'] });
  assert.deepEqual(values.about.protocol, { meaning: 'How the protocol fares: a defined scale', kind: 'scalar', bounds: { minimum: 0, maximum: 10 }, anchors: { 0: 'abandoned', 10: 'thriving' }, parts: 1 });
  assert.deepEqual(values.about['protocol.validators'], { meaning: 'active validators', kind: 'scalar', bounds: { minimum: 0, maximum: 10000000 }, subject: 'referent.protocol', partOf: ['protocol'], frame: 'chain' });

  // Where a modeler returns to its work, it is told how to find a part of it again.
  const read = await ok('life_model_questions', { modelHash });
  assert.match(read.holds.lookUp[0], /^To look something up, ask for the part you need: life_model_inspect returns exact records by ids/u);
});

test('a series is read by its current readings, and the withdrawn ones are listed apart', async (t) => {
  const { ok } = await connect(t);
  let { modelHash } = await ok('life_model_register', { requestId: 'base', model });
  ({ modelHash } = await ok('life_series_record', { requestId: 'series', previousModelHash: modelHash, subject: 'referent.protocol', series: priorities,
    reason: 'Three stretches.', readings: [reading(2014, 2016, 0.7, 0.3), reading(2016, 2018, 0.5, 0.5), reading(2018, 2020, 0.4, 0.6)] }));
  const look = async (args) => (await ok('life_model_inspect', { modelHash, ...args })).series[0];
  const withdraw = async (requestId, stretches, reason) => {
    const items = (await ok('life_model_inspect', { modelHash, ids: stretches.map((stretch) => `cut.series.protocol-priorities.${stretch}`) })).items;
    ({ modelHash } = await ok('life_model_revise', { requestId, previousModelHash: modelHash,
      change: { reason, upsert: { normalized_cuts: items.map(({ definition }) => ({ ...definition, withdrawn: { reason } })) } } }));
  };
  assert.equal((await look({ series: ['protocol-priorities'] })).withdrawn, undefined, 'nothing is said while nothing is withdrawn');

  await withdraw('one', ['2016-2018'], 'The survey behind it was about another chain.');
  const series = await look({ series: ['protocol-priorities'] });
  assert.deepEqual([series.readings, series.span, series.gaps, series.intervals.map((item) => [item.start, item.end])], [2, [2014, 2020], [[2016, 2018]], [[2014, 2016], [2018, 2020]]]);
  assert.deepEqual(series.withdrawn, [{ start: 2016, end: 2018, reason: 'The survey behind it was about another chain.' }]);
  assert.equal((await look({ series: ['protocol-priorities'], from: 2019 })).withdrawn, undefined, 'a span narrows the withdrawn readings like the others');
  assert.deepEqual(await look({ series: [] }), { id: 'protocol-priorities', subject: 'referent.protocol', question: priorities.question, readings: 2, span: [2014, 2020], withdrawn: 1 });

  // A series with no current reading is still found, with its question and what was withdrawn.
  await withdraw('rest', ['2014-2016', '2018-2020'], 'The question was wrong.');
  const empty = await look({ series: ['protocol-priorities'] });
  assert.deepEqual([empty.subject, empty.question, empty.readings, empty.gaps, empty.intervals, empty.withdrawn.length], ['referent.protocol', priorities.question, 0, [], [], 3]);
});

test('a series the model holds is extended by its id alone, and a drawn answer is linked from the Event that carries it out', async (t) => {
  const { ok, refused } = await connect(t);
  let { modelHash } = await ok('life_model_register', { requestId: 'base', model });
  ({ modelHash } = await ok('life_series_record', { requestId: 'series', previousModelHash: modelHash, subject: 'referent.protocol', series: priorities,
    reason: 'Two stretches.', readings: [reading(2014, 2016, 0.7, 0.3), reading(2018, 2020, 0.4, 0.6)] }));
  const more = (requestId, series, readings) => ({ requestId, previousModelHash: modelHash, subject: 'referent.protocol', series, reason: 'Fill the stretch between.', readings });

  // The id alone: the question, unit and answers come from the model.
  const filled = await ok('life_series_record', more('fill', { id: 'protocol-priorities' }, [reading(2016, 2018, 0.5, 0.5)]));
  assert.equal(filled.series.readings, 3);
  modelHash = filled.modelHash;
  const [series] = (await ok('life_model_inspect', { modelHash, series: ['protocol-priorities'] })).series;
  assert.deepEqual([series.readings, series.gaps, series.question], [3, [], priorities.question]);
  // A series the model does not hold still needs its definition, and a reworded one is still a different series.
  assert.match(await refused('life_series_record', more('new', { id: 'protocol-mood' }, [reading(2014, 2016, 0.5, 0.5)])), /Series protocol-mood is not in the model yet, so it needs its question, unit and answers/u);
  assert.match(await refused('life_series_record', more('reworded', { ...priorities, question: 'What matters most?' }, [reading(2020, 2022, 0.5, 0.5)])),
    /already asks ".*" in unit ".*" with answers decentralization, efficiency\. Leave question, unit and answers out to add readings to it as it stands \(the id alone is enough\)/u);

  // A Cut over what the fork does, then the Event that carries out the drawn answer: one field on the Event.
  const cut = { id: 'cut.fork', parent_event_id: 'event.fork', question: 'What does the fork do?', unit: 'probability',
    answers: [{ key: 'undo', weight: 0.6, meaning: 'The hack is undone.' }, { key: 'keep', weight: 0.4, meaning: 'The chain keeps its history.' }], provenance: ['invented: lookup test'] };
  ({ modelHash } = await ok('life_model_revise', { requestId: 'cut', previousModelHash: modelHash, change: { reason: 'A fork with two ways out.', upsert: { normalized_cuts: [cut] } } }));
  const happens = (requestId, id, answer) => ({ requestId, previousModelHash: modelHash, holder: 'modeler',
    events: [{ id, label: `The fork goes the way of ${answer}`, start: 2016.6, end: 2016.7, within: 'event.protocol.life', tag: 'invented', realizes: { cut: 'cut.fork', answer } }] });
  const first = await ok('life_events_record', happens('undo', 'event.undone', 'undo'));
  assert.deepEqual(first.events.realizes, [{ event: 'event.undone', cut: 'cut.fork', answer: 'undo' }]);
  modelHash = first.modelHash;
  const link = (await ok('life_model_inspect', { modelHash, ids: ['relation.realizes.cut.fork'] })).items[0].definition;
  assert.deepEqual([link.kind, link.source_event_id, link.target_event_id, link.forecast_answer], ['realizes_forecast', 'event.fork', 'event.undone', { cut_id: 'cut.fork', answer_key: 'undo' }]);
  // A Cut has one realized continuation: an Event given later for the same Cut takes its place, and the reply says so.
  const second = await ok('life_events_record', happens('keep', 'event.kept', 'keep'));
  assert.deepEqual(second.events.realizes, [{ event: 'event.kept', cut: 'cut.fork', answer: 'keep', inPlaceOf: 'event.undone' }]);
  modelHash = second.modelHash;
  assert.match(await refused('life_events_record', happens('none', 'event.neither', 'neither')), /Cut cut\.fork has no answer neither; its answers are keep, remainder, undo\./u);
  assert.match(await refused('life_events_record', { ...happens('nocut', 'event.other', 'undo'), events: [{ ...happens('x', 'event.other', 'undo').events[0], realizes: { cut: 'cut.none', answer: 'undo' } }] }), /realizes names Cut cut\.none, which the model does not hold/u);

  // The same link written by hand with a field missing is refused by the engine; the refusal now says how to see the shape and names the field that writes it.
  const byHand = await refused('life_model_revise', { requestId: 'hand', previousModelHash: modelHash, change: { reason: 'By hand.',
    upsert: { event_relations: [{ id: 'by.hand', kind: 'realizes_forecast', source_event_id: 'event.fork', target_event_id: 'event.kept', description: null, authority: null, uncertainty: unknown, provenance: ['invented'] }] } } });
  assert.match(byHand, /life_events_record writes this link: give realizes: \{ cut, answer \}/u);
});

test('the read carries the spatial counts and a few declarations, not every position, and says how to look the rest up', async () => {
  const { modelQuestions } = await import('../src/model-questions.mjs');
  const position = (name) => ({ id: `position.${name}`, value_type: { kind: 'vector', dimensions: 2 }, initial_value: { kind: 'vector', value: [1, 2] }, unit: 'm',
    update_mode: 'observed', reference_frame: 'the room: door, x east, y north', scale: { semantic_role: 'position', label: name }, support: ['lookup test'],
    uncertainty: unknown, axes: [{ id: 'x', unit: 'm' }, { id: 'y', unit: 'm' }], access_scopes: [], provenance: ['lookup test'] });
  const placed = { ...model, processes: [...model.processes, ...['a', 'b', 'c', 'd', 'e'].map(position)] };
  const { spatial } = modelQuestions(placed, {}).depth;
  assert.deepEqual([spatial.declaredPositionProcesses, spatial.positions.length, spatial.positionsOmitted], [5, 3, 2]);
  assert.match(spatial.shown, /Look one up by id with life_model_inspect \(ids\)/u);
  // A model with few positions shows them all and says nothing more.
  const few = modelQuestions({ ...model, processes: [...model.processes, position('a')] }, {}).depth.spatial;
  assert.deepEqual([few.positions.length, few.positionsOmitted, few.shown], [1, 0, undefined]);
});

test('every record asked for by id comes with the records around it, each named once', async (t) => {
  const { ok } = await connect(t);
  const years = Array.from({ length: 13 }, (_, index) => `event.year.${String(index).padStart(2, '0')}`);
  const wide = structuredClone(model);
  wide.meaning_model.events.push(...years.map((id, index) => event(id, `Half-year ${index}`, 2014 + index / 2, 2014.5 + index / 2)));
  wide.meaning_model.event_relations.push(...years.map((id) => contains(`life.contains.${id}`, 'event.protocol.life', id)));
  const { modelHash } = await ok('life_model_register', { requestId: 'wide', model: wide });
  const { items } = await ok('life_model_inspect', { modelHash, ids: years });
  assert.deepEqual(items.map((item) => item.referredBy?.event_relations.ids), years.map((id) => [`life.contains.${id}`]));
  // The world is an Event and a context root under one id.
  const world = (await ok('life_model_inspect', { modelHash, ids: ['event.world'] })).items;
  assert.deepEqual(world.map((item) => item.referredBy.event_relations), Array(2).fill({ ids: ['world.contains.life'] }));
});

test('the list of series holds to the limit it is given, as every other lookup does', async (t) => {
  const { ok } = await connect(t);
  let { modelHash } = await ok('life_model_register', { requestId: 'base', model });
  for (const id of ['first', 'second', 'third']) ({ modelHash } = await ok('life_series_record', { requestId: id, previousModelHash: modelHash, subject: 'referent.protocol', series: { ...priorities, id }, reason: 'One stretch.', readings: [reading(2014, 2016, 0.7, 0.3)] }));
  const page = await ok('life_model_inspect', { modelHash, series: [], limit: 2 });
  assert.deepEqual([page.series.map((item) => item.id), page.matched, page.nextOffset], [['first', 'second'], 3, 2]);
  const rest = await ok('life_model_inspect', { modelHash, series: [], limit: 2, offset: page.nextOffset });
  assert.deepEqual([rest.series.map((item) => item.id), rest.nextOffset], [['third'], null]);
});
