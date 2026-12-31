import assert from 'node:assert/strict';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';

import { applyModelChange } from '../src/model-change.mjs';
import { seriesChange, seriesReplaced } from '../src/series-record.mjs';
import { valuesChange } from '../src/values-record.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const serverPath = join(here, '..', 'src', 'server.ts');

// A subject with a life inside an accepted world: the smallest model a series can be recorded in and drawn from.
const unknown = { kind: 'unknown' };
const model = {
  schema: 'life-sim-rust-model/v1', id: 'protocol-history', time_unit: 'year', laws: [], initial_claims: [], decomposition: [], dependencies: [],
  processes: [{ id: 'protocol.validators', value_type: { kind: 'scalar', bounds: { minimum: 0, maximum: 10000000 } }, initial_value: { kind: 'scalar', value: 0 },
    unit: 'validators', update_mode: 'observed', reference_frame: 'chain', scale: { semantic_role: 'active validators' }, support: ['series test'],
    uncertainty: { kind: 'unknown' }, axes: [], access_scopes: [], provenance: ['series test'] }],
  revision: { number: 0, previous_model_hash: null, provenance: ['series test'], reason: 'A protocol and its world.' },
  meaning_model: {
    schema: 'life-sim-rust-meaning-model/v1',
    referents: [{ id: 'referent.protocol', boundary: 'A public blockchain protocol and its developer community', continuity_criterion: 'The same chain and its continuing community',
      lifecycle_event_id: 'event.protocol.life', interval: null, authority: null, uncertainty: unknown, provenance: ['series test'] },
      { id: 'referent.rival', boundary: 'A rival protocol and its community', continuity_criterion: 'The same chain and its continuing community',
        lifecycle_event_id: 'event.rival.life', interval: null, authority: null, uncertainty: unknown, provenance: ['series test'] }],
    events: [
      { id: 'event.world', boundary: 'The accepted world', description: 'The world the protocol lives in.', interval: { start: 2010, end: 2030 },
        participants: {}, process_ids: [], observation_process_ids: [], region: null, substrate: null, provenance: ['series test'] },
      { id: 'event.protocol.life', boundary: 'The protocol from its whitepaper to now', description: 'Its life so far.', interval: { start: 2014, end: 2026 },
        participants: { subject: 'referent.protocol' }, process_ids: [], observation_process_ids: [], region: null, substrate: null, provenance: ['series test'] },
      { id: 'event.rival.life', boundary: 'The rival from its launch to now', description: 'Its life so far.', interval: { start: 2015, end: 2026 },
        participants: { subject: 'referent.rival' }, process_ids: [], observation_process_ids: [], region: null, substrate: null, provenance: ['series test'] },
      { id: 'event.fork', boundary: 'A contested emergency fork', description: 'The community forks to undo a hack.', interval: { start: 2016.5, end: 2016.6 },
        participants: { subject: 'referent.protocol' }, process_ids: [], observation_process_ids: [], region: null, substrate: null, provenance: ['series test'] },
    ],
    event_referent_bindings: [],
    event_relations: [
      { id: 'world.contains.life', kind: 'contains', source_event_id: 'event.world', target_event_id: 'event.protocol.life', description: null, authority: null, uncertainty: unknown, provenance: ['series test'] },
      { id: 'world.contains.rival', kind: 'contains', source_event_id: 'event.world', target_event_id: 'event.rival.life', description: null, authority: null, uncertainty: unknown, provenance: ['series test'] },
      { id: 'life.contains.fork', kind: 'contains', source_event_id: 'event.protocol.life', target_event_id: 'event.fork', description: null, authority: null, uncertainty: unknown, provenance: ['series test'] },
    ],
    normalized_cuts: [], context_roots: [{ event_id: 'event.world', kind: 'accepted_world', provenance: ['series test'] }],
    concepts: [], abstract_cuts: [], abstract_relations: [], encapsulation_cuts: [], physical_cuts: [], realizations: [],
  },
};
const priorities = { id: 'protocol-priorities', question: 'How does the protocol community\'s core priority divide among decentralization, efficiency and security?',
  unit: 'share of core development priority',
  answers: [{ key: 'decentralization', meaning: 'Who can validate, build, verify and govern.' }, { key: 'efficiency', meaning: 'Throughput, cost and speed.' },
    { key: 'security', meaning: 'Resistance to attacks and failures.' }] };
const reading = (start, end, d, e, s, extra = {}) => ({ start, end, why: `The stretch from ${start} to ${end}.`, tag: 'inferred', weights: { decentralization: d, efficiency: e, security: s }, ...extra });

test('re-reading a series retains answer references only while their meaning is unchanged', async (t) => {
  const client = new Client({ name: 'series-references-test', version: '0.1.0' });
  const env = { ...process.env, MEANING_MODEL_ADDONS: '' }; delete env.LIFE_SIM_STATE_FILE;
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [serverPath], env }));
  t.after(() => client.close());
  const ok = async (name, args) => {
    const result = await client.callTool({ name, arguments: args });
    assert.ok(!result.isError, JSON.stringify(result.content)); return result.structuredContent;
  };
  let { modelHash } = await ok('life_model_register', { requestId: 'references-base', model });
  const referenced = { ...priorities, answers: priorities.answers.map((answer) => answer.key === 'security'
    ? { ...answer, refersTo: { kind: 'process', id: 'protocol.validators' } } : answer) };
  const record = async (requestId, series) => {
    ({ modelHash } = await ok('life_series_record', { requestId, previousModelHash: modelHash,
      subject: 'referent.protocol', series, reason: 'Revise the reading.', readings: [reading(2014, 2016, 0.5, 0.2, 0.3)] }));
    return (await ok('life_model_inspect', { modelHash, includeDefinition: true })).model.meaning_model.normalized_cuts
      .find((cut) => cut.id === 'cut.series.protocol-priorities.2014-2016').answers.find((answer) => answer.key === 'security');
  };
  assert.deepEqual((await record('references-first', referenced)).refers_to, { kind: 'process', process_id: 'protocol.validators' });
  assert.deepEqual((await record('references-omitted', priorities)).refers_to, { kind: 'process', process_id: 'protocol.validators' });
  const changed = { ...priorities, answers: priorities.answers.map((answer) => answer.key === 'security'
    ? { ...answer, meaning: 'A different kind of security.' } : answer) };
  assert.equal((await record('references-meaning-changed', changed)).refers_to, undefined);
});

test('a whole series is one call: dated readings with reasons draw as a curve, nest, open a category, and refuse what could not draw', async (t) => {
  const client = new Client({ name: 'series-record-test', version: '0.1.0' });
  const env = { ...process.env, MEANING_MODEL_ADDONS: '' }; delete env.LIFE_SIM_STATE_FILE;
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [serverPath], env }));
  t.after(() => client.close());
  const call = async (name, args) => client.callTool({ name, arguments: args });
  const ok = async (name, args) => { const result = await call(name, args); assert.ok(!result.isError, JSON.stringify(result.content)); return result.structuredContent; };

  const base = await ok('life_model_register', { requestId: 'base', model });
  // The user watches it arrive: a live viewer opened on the registered model follows each series as it is recorded.
  const watching = await ok('life_model_viewer_open', { modelHash: base.modelHash, mode: 'live' });
  const first = await ok('life_series_record', { requestId: 'first', previousModelHash: base.modelHash, subject: 'referent.protocol', series: priorities,
    reason: 'Ethereum-like priorities across four stretches.',
    readings: [reading(2014, 2016.5, 0.6, 0.1, 0.3), reading(2016.5, 2018, 0.35, 0.35, 0.3, { causes: ['event.fork'] }), reading(2018, 2022, 0.5, 0.3, 0.2), reading(2022, 2026, 0.6, 0.25, 0.15)] });
  assert.deepEqual(first.series, { id: 'protocol-priorities', readings: 4, drawnAsCurve: 4 });
  const live = await (await fetch(new URL('data/live.json', watching.url))).json();
  assert.equal(live.status, 'following'); assert.equal(live.modelHash, first.modelHash, 'the live link has moved to the recorded series');
  const shown = await (await fetch(new URL('data/model.json', watching.url))).json();
  assert.ok(shown.numerics.cuts.some((cut) => cut.id === 'cut.series.protocol-priorities.2016.5-2018'), 'and shows its readings');
  const stored = (await ok('life_model_inspect', { modelHash: first.modelHash, includeDefinition: true })).model.meaning_model;
  const cut = stored.normalized_cuts.find((item) => item.id === 'cut.series.protocol-priorities.2016.5-2018');
  assert.deepEqual(cut.answers.map(({ key, weight }) => [key, weight]).sort(), [['decentralization', 0.35], ['efficiency', 0.35], ['remainder', 0], ['security', 0.3]]);
  assert.deepEqual(cut.provenance, ['inferred: The stretch from 2016.5 to 2018.']);
  assert.deepEqual(stored.events.find((event) => event.id === cut.parent_event_id).provenance, ['inferred: The stretch from 2016.5 to 2018.', 'Meaning Model series reading v1'],
    'the Event carrying a reading is marked as such, so views draw it as the curve and questions do not count it as a happening');
  assert.ok(stored.event_relations.some((relation) => relation.kind === 'causes' && relation.source_event_id === 'event.fork' && relation.target_event_id === cut.parent_event_id));

  // Record early, then revise: a first estimate, recorded again with a better value, replaces the reading; an optional
  // confidence note travels in its provenance.
  const early = await ok('life_series_record', { requestId: 'early', previousModelHash: first.modelHash, subject: 'referent.protocol', series: priorities,
    reason: 'A first estimate.', readings: [reading(2018, 2022, 0.5, 0.3, 0.2, { tag: 'sketch', confidence: 0.3 })] });
  const surer = await ok('life_series_record', { requestId: 'surer', previousModelHash: early.modelHash, subject: 'referent.protocol', series: priorities,
    reason: 'Checked against the roadmap posts.', readings: [reading(2018, 2022, 0.45, 0.35, 0.2, { tag: 'source', confidence: 0.8 })] });
  const revised = (await ok('life_model_inspect', { modelHash: surer.modelHash, includeDefinition: true })).model.meaning_model.normalized_cuts
    .filter((item) => item.id === 'cut.series.protocol-priorities.2018-2022');
  assert.equal(revised.length, 1, 'recording an interval again replaces its reading');
  assert.deepEqual(revised[0].provenance, ['source: The stretch from 2018 to 2022.', 'confidence 0.8']);
  assert.equal(surer.series.readings, 4);
  const sure = await call('life_series_record', { requestId: 'too-sure', previousModelHash: surer.modelHash, subject: 'referent.protocol', series: priorities,
    reason: 'refusal', readings: [reading(2018, 2022, 0.45, 0.35, 0.2, { confidence: 1.5 })] });
  assert.ok(sure.isError, 'a confidence above 1 is refused');

  // Recording an interval again replaces the whole reading: a cause it no longer names is unlinked.
  const uncaused = await ok('life_series_record', { requestId: 'uncaused', previousModelHash: surer.modelHash, subject: 'referent.protocol', series: priorities,
    reason: 'The fork did not move this stretch after all.', readings: [reading(2016.5, 2018, 0.35, 0.35, 0.3, { causes: [] })] });
  const relationsAfter = (await ok('life_model_inspect', { modelHash: uncaused.modelHash, includeDefinition: true })).model.meaning_model.event_relations;
  assert.ok(!relationsAfter.some((relation) => relation.kind === 'causes' && relation.source_event_id === 'event.fork'), 'the dropped cause is unlinked');
  // A series id holds one subject: another subject's readings get their own id rather than replacing these.
  const rivalSame = await call('life_series_record', { requestId: 'rival-same', previousModelHash: uncaused.modelHash, subject: 'referent.rival', series: priorities,
    reason: 'refusal', readings: [reading(2018, 2022, 0.2, 0.5, 0.3)] });
  assert.ok(rivalSame.isError); assert.match(JSON.stringify(rivalSame.content), /already follows referent\.protocol/);

  // Finer readings nest inside a long one; recording the same interval again replaces it rather than adding another.
  const nested = await ok('life_series_record', { requestId: 'nested', previousModelHash: uncaused.modelHash, subject: 'referent.protocol', series: priorities,
    reason: 'Open the last stretch.', readings: [reading(2022, 2023, 0.75, 0.1, 0.15), reading(2022, 2026, 0.62, 0.23, 0.15)] });
  assert.deepEqual(nested.series, { id: 'protocol-priorities', readings: 5, drawnAsCurve: 5 });

  // Opening a category: a second series divides decentralization on the same Events, interval by interval.
  const opened = await ok('life_series_record', { requestId: 'opened', previousModelHash: nested.modelHash, subject: 'referent.protocol',
    series: { id: 'protocol-decentralization', question: 'Within decentralization, how does the priority divide among validation, block building and verification?',
      unit: 'share of the decentralization priority', conditionedOn: { seriesId: 'protocol-priorities', answerKey: 'decentralization' },
      answers: [{ key: 'validation', meaning: 'Who validates.' }, { key: 'block_building', meaning: 'Who builds blocks.' }, { key: 'verification', meaning: 'Who can check the chain.' }] },
    reason: 'Open decentralization in two stretches.',
    readings: [{ start: 2014, end: 2016.5, why: 'Mining and running nodes.', tag: 'exploring', weights: { validation: 0.5, block_building: 0.1, verification: 0.4 } },
      { start: 2022, end: 2026, why: 'Censorship and staking concentration.', tag: 'exploring', weights: { validation: 0.3, block_building: 0.5, verification: 0.2 } }] });
  const openedCuts = (await ok('life_model_inspect', { modelHash: opened.modelHash, includeDefinition: true })).model.meaning_model.normalized_cuts
    .filter((item) => item.id.startsWith('cut.series.protocol-decentralization.'));
  assert.deepEqual(openedCuts.map((item) => [item.parent_event_id, item.conditioning]), [
    ['event.series.protocol-priorities.2014-2016.5', { cut_id: 'cut.series.protocol-priorities.2014-2016.5', answer_key: 'decentralization' }],
    ['event.series.protocol-priorities.2022-2026', { cut_id: 'cut.series.protocol-priorities.2022-2026', answer_key: 'decentralization' }]]);

  // What would not draw as one series is refused, with the reason.
  const refused = async (args, pattern) => {
    const result = await call('life_series_record', { requestId: `refused-${Math.random()}`, previousModelHash: opened.modelHash, subject: 'referent.protocol', reason: 'refusal', ...args });
    assert.ok(result.isError, 'expected a refusal'); assert.match(JSON.stringify(result.content), pattern);
  };
  await refused({ series: { ...priorities, question: 'How does the community\'s core priority divide?' }, readings: [reading(2020, 2021, 0.5, 0.3, 0.2)] }, /already asks .*a reworded question would start a separate series/);
  await refused({ series: priorities, readings: [reading(2021, 2024, 0.5, 0.3, 0.2)] }, /partly overlaps the reading 2018 to 2022; nest one inside the other/);
  await refused({ series: priorities, readings: [reading(2019, 2020, 0.5, 0.3, 0.1)] }, /must be nonnegative and sum to 1; they sum to 0\.9/);
  await refused({ series: priorities, readings: [{ ...reading(2019, 2020, 0.5, 0.3, 0.2), tag: 'guessed' }] }, /tag|Invalid/);
  await refused({ series: { id: 'protocol-decentralization', question: 'Within decentralization, how does the priority divide among validation, block building and verification?',
    unit: 'share of the decentralization priority', conditionedOn: { seriesId: 'protocol-priorities', answerKey: 'decentralization' },
    answers: [{ key: 'validation', meaning: 'v' }, { key: 'block_building', meaning: 'b' }, { key: 'verification', meaning: 'c' }] },
  readings: [{ start: 2016.5, end: 2017, why: 'No parent reading of this interval.', tag: 'exploring', weights: { validation: 1 } }] }, /no reading of exactly that interval to divide/);
});

test('a withdrawn reading no longer holds its stretch, so the corrected dates can be recorded', () => {
  const change = (previous, ...readings) => seriesChange(previous, { subject: 'referent.protocol', series: priorities, reason: 'Read it.', readings });
  const revised = (previous, given) => applyModelChange(previous, 'a'.repeat(64), given).successor;
  const wrong = revised(model, change(model, reading(2016, 2020, 0.5, 0.2, 0.3)));
  assert.throws(() => change(wrong, reading(2015, 2018, 0.5, 0.2, 0.3)), /partly overlaps the reading 2016 to 2020/u, 'a current reading holds its stretch');
  const [cut] = wrong.meaning_model.normalized_cuts;
  const withdrawn = revised(wrong, { reason: 'The dates were wrong.', upsert: { normalized_cuts: [{ ...cut, withdrawn: { reason: 'It ran from 2015 to 2018.' } }] } });
  const corrected = revised(withdrawn, change(withdrawn, reading(2015, 2018, 0.5, 0.2, 0.3)));
  assert.deepEqual(corrected.meaning_model.normalized_cuts.map((item) => [item.id, Boolean(item.withdrawn)]).sort(),
    [['cut.series.protocol-priorities.2015-2018', false], ['cut.series.protocol-priorities.2016-2020', true]]);
  assert.throws(() => change(corrected, reading(2016, 2020, 0.5, 0.2, 0.3)), /partly overlaps the reading 2015 to 2018/u, 'the corrected one now holds its own');
});

test('a why of any length the tool takes is kept whole, and a question too long for the engine is named', async (t) => {
  const client = new Client({ name: 'series-long-texts-test', version: '0.1.0' });
  const env = { ...process.env, MEANING_MODEL_ADDONS: '' }; delete env.LIFE_SIM_STATE_FILE;
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [serverPath], env }));
  t.after(() => client.close());
  const record = (requestId, previousModelHash, series, readings) => client.callTool({ name: 'life_series_record',
    arguments: { requestId, previousModelHash, subject: 'referent.protocol', series, reason: 'Long texts.', readings } });
  const ok = (result) => { assert.ok(!result.isError, JSON.stringify(result.content)); return result.structuredContent; };
  const stored = async (modelHash) => ok(await client.callTool({ name: 'life_model_inspect', arguments: { modelHash, includeDefinition: true } })).model.meaning_model;
  const bytes = (text) => Buffer.byteLength(text, 'utf8');
  const base = ok(await client.callTool({ name: 'life_model_register', arguments: { requestId: 'long-base', model } })).modelHash;

  // A text that fits one line of 1,024 bytes stays that line; a longer one is whole on the reading's Event, and its line is shortened.
  const whys = { 2014: 'Long. '.repeat(333).trim(), 2015: '😀'.repeat(1_000), 2016: 'A short one.', 2017: 'w'.repeat(1_014) };
  const readings = (extra) => Object.entries(whys).map(([year, why]) => reading(Number(year), Number(year) + 1, 0.5, 0.2, 0.3, { why, ...extra }));
  const [first, ...rest] = readings({}).reverse();
  let { modelHash } = ok(await record('long-why', base, priorities, [{ ...first, causes: ['event.fork'] }, ...rest]));
  let meaning = await stored(modelHash);
  for (const [year, why] of Object.entries(whys)) {
    const id = `protocol-priorities.${year}-${Number(year) + 1}`;
    const event = meaning.events.find((item) => item.id === `event.series.${id}`);
    assert.equal(event.description, why);
    for (const record of [event, meaning.normalized_cuts.find((item) => item.id === `cut.series.${id}`), ...meaning.event_relations.filter((item) => item.id.startsWith(`relation.series.${id}`))]) {
      const [line] = record.provenance;
      if (bytes(`inferred: ${why}`) <= 1_024) { assert.equal(line, `inferred: ${why}`); continue; }
      assert.ok(line.isWellFormed() && line.endsWith('…') && bytes(line) <= 1_024 && bytes(line) > 1_015, line);
      assert.ok(`inferred: ${why}`.startsWith(line.slice(0, -1)));
    }
  }

  // An opened category has no Event of its own, so its why goes on over as many lines as it needs.
  const kinds = { id: 'kinds-of-decentralization', question: 'Of the decentralization, how much is about who validates?', unit: 'share of that priority',
    answers: [{ key: 'validating', meaning: 'Who validates.' }, { key: 'governing', meaning: 'Who governs.' }], conditionedOn: { seriesId: 'protocol-priorities', answerKey: 'decentralization' } };
  ({ modelHash } = ok(await record('long-opened', modelHash, kinds, readings({ confidence: 0.4 }).map((item) => ({ ...item, weights: { validating: 0.6, governing: 0.4 } })))));
  meaning = await stored(modelHash);
  for (const [year, why] of Object.entries(whys)) {
    const lines = [...meaning.normalized_cuts.find((item) => item.id === `cut.series.kinds-of-decentralization.${year}-${Number(year) + 1}`).provenance];
    assert.equal(lines.pop(), 'confidence 0.4');
    assert.ok(lines.every((line) => line.isWellFormed() && bytes(line) <= 1_024));
    assert.equal(lines.length, Math.ceil(bytes(`inferred: ${why}`) / 1_024));
    assert.equal(lines.map((line, at) => (at ? line.replace(/^why, continued: /u, '') : line)).join(''), `inferred: ${why}`);
  }

  // The engine holds a question to the same 1,024 bytes: one that fits is taken, also with a cause; a longer one is named.
  const asked = (id, letters) => ({ ...priorities, id, question: 'ж'.repeat(letters) });
  ok(await record('question-fits', base, asked('fits', 512), [{ ...first, causes: ['event.fork'] }]));
  const refused = await record('question-long', base, asked('long', 600), [first]);
  assert.ok(refused.isError);
  assert.match(refused.content[0].text, /series\.question is 1200 bytes; the limit is 1024 bytes/u);
});

test('recording a reading again leaves what others wrote to its Event, and replaces what the reading said itself', () => {
  const change = (previous, given) => seriesChange(previous, { subject: 'referent.protocol', series: priorities, reason: 'Read it.', readings: [given] });
  const revised = (previous, given) => applyModelChange(previous, 'a'.repeat(64), given).successor;
  const eventOf = (from) => from.meaning_model.events.find((event) => event.id === 'event.series.protocol-priorities.2016-2018');
  const first = revised(model, change(model, reading(2016, 2018, 0.5, 0.2, 0.3, { label: 'After the fork', steady: true, confidence: 0.3 })));
  // Another tool puts a level on the Event; a revision adds who took part, where it was and a process it moves.
  const levelled = revised(first, valuesChange(first, { holder: 'claude', reason: 'r', values: [{ processId: 'protocol.validators', points: [{ eventId: eventOf(first).id, level: 'mean', value: 900, tag: 'source' }] }] }));
  const wider = { ...eventOf(levelled), participants: { subject: 'referent.protocol', rival: 'referent.rival' }, region: 'Zug', process_ids: ['protocol.validators'], provenance: [...eventOf(levelled).provenance, 'source: the minutes of 2017'] };
  const held = revised(levelled, { reason: 'Who and where.', upsert: { events: [wider] } });
  const again = eventOf(revised(held, change(held, reading(2016, 2018, 0.4, 0.3, 0.3, { tag: 'source' }))));
  const { levels, participants, region, process_ids } = again;
  assert.deepEqual({ levels, participants, region, process_ids }, { levels: eventOf(held).levels, participants: wider.participants, region: 'Zug', process_ids: ['protocol.validators'] });
  assert.equal(levels[0].value, 900);
  assert.deepEqual([again.boundary, again.provenance], ['protocol-priorities 2016 to 2018', ['source: The stretch from 2016 to 2018.', 'Meaning Model series reading v1', 'source: the minutes of 2017']],
    'its own label, reason, confidence and steadiness are those of the new reading');
});

test('a date written with fewer decimals than the edge it means is that edge; stretches that really overlap are refused', () => {
  const change = (previous, ...readings) => seriesChange(previous, { subject: 'referent.protocol', series: priorities, reason: 'Read it.', readings });
  const third = 2016 + 1 / 3;
  const long = applyModelChange(model, 'a'.repeat(64), change(model, reading(third, 2018, 0.5, 0.2, 0.3))).successor;
  const intervals = (...given) => change(long, ...given.map(([start, end]) => reading(start, end, 0.5, 0.2, 0.3))).upsert.events.map(({ id, interval }) => [id.slice('event.series.protocol-priorities.'.length), interval.start, interval.end]);
  assert.deepEqual(intervals([2016.333333, 2017]), [['2016.333333-2017', third, 2017]], 'it nests in the long one');
  assert.deepEqual(intervals([2016, 2016.333334]), [['2016-2016.333333', 2016, third]], 'and one before it ends where the long one starts');
  assert.deepEqual(intervals([2015, 2015 + 2 / 3], [2015.666666, 2016]), [['2015-2015.666667', 2015, 2015 + 2 / 3], ['2015.666667-2016', 2015 + 2 / 3, 2016]], 'also within one call');
  assert.deepEqual(intervals([2016.333333, 2018]), [['2016.333333-2018', 2016.333333, 2018]], 'a reading that is refused by none keeps the dates it was given');
  assert.throws(() => intervals([2016.33, 2017]), /partly overlaps the reading 2016\.333333 to 2018/u);
  const seconds = (from, to) => [2016 + from / 31_556_952, 2016 + to / 31_556_952];
  assert.throws(() => intervals(seconds(0, 8), seconds(4, 12)), /share the interval|partly overlaps/u);
  const talk = applyModelChange(model, 'a'.repeat(64), change(model, reading(...seconds(0, 8), 0.5, 0.2, 0.3))).successor;
  assert.throws(() => change(talk, reading(...seconds(4, 12), 0.5, 0.2, 0.3)), /partly overlaps/u, 'half of a turn of eight seconds is no matter of decimals');
});

test('two stretches that share no time are two readings, however close they are; the same stretch keeps its id', () => {
  const second = 1 / (365.2425 * 86_400), at = 2016.5;
  const turn = (from, to, d, extra) => reading(at + from * second, at + to * second, d, 0.6 - d, 0.4, extra);
  const change = (previous, series, readings) => seriesChange(previous, { subject: 'referent.protocol', series, reason: 'Read it.', readings });
  const revised = (previous, given) => applyModelChange(previous, 'a'.repeat(64), given).successor;
  const read = (from, id = 'protocol-priorities') => from.meaning_model.normalized_cuts.filter((cut) => cut.id.startsWith(`cut.series.${id}.`))
    .map((cut) => [cut.id.slice(`cut.series.${id}.`.length), cut.answers[0].weight, from.meaning_model.events.find((event) => event.id === cut.parent_event_id).interval.start]);
  const [first, next] = [turn(0, 8, 0.5), turn(8, 15, 0.2)];
  const long = `${next.start}-${next.end}`;
  // Recorded one after the other, or in one call: each is kept, and the first has the id it always had.
  const one = revised(model, change(model, priorities, [first]));
  const both = revised(one, change(one, priorities, [next]));
  assert.deepEqual(read(both), [['2016.5-2016.5', 0.5, first.start], [long, 0.2, next.start]]);
  assert.deepEqual(read(revised(model, change(model, priorities, [first, next]))), read(both));
  const events = both.meaning_model.events.filter((event) => event.id.startsWith('event.series.'));
  assert.deepEqual(events.map((event) => event.boundary), ['protocol-priorities 2016.5 to 2016.5', `protocol-priorities ${next.start} to ${next.end}`]);
  // Each is found again by its own stretch, in any order, with its causes; one that opens an answer finds the reading it divides.
  const again = change(both, priorities, [turn(8, 15, 0.3, { causes: ['event.fork'] }), turn(0, 8, 0.4)]);
  assert.equal(seriesReplaced.get(again), undefined);
  assert.ok(again.upsert.event_relations.some((relation) => relation.id === `relation.series.protocol-priorities.${long}.cause.event.fork`));
  const later = revised(both, again);
  assert.deepEqual(read(later), [['2016.5-2016.5', 0.4, first.start], [long, 0.3, next.start]]);
  const opening = { id: 'inside', question: 'What fills it?', unit: 'share of decentralization', conditionedOn: { seriesId: 'protocol-priorities', answerKey: 'decentralization' }, answers: [{ key: 'all', meaning: 'All of it.' }] };
  const open = (previous, ...stretches) => revised(previous, change(previous, opening, stretches.map(([start, end]) => ({ start, end, why: 'w', tag: 'sketch', weights: { all: 1 } }))));
  const opens = (from) => from.meaning_model.normalized_cuts.filter((cut) => cut.conditioning).map((cut) => [cut.id, cut.conditioning.cut_id]);
  const [whole, inner] = [first, next].map(({ start, end }) => [start, end]);
  const each = [['cut.series.inside.2016.5-2016.5', 'cut.series.protocol-priorities.2016.5-2016.5'], [`cut.series.inside.${long}`, `cut.series.protocol-priorities.${long}`]];
  assert.deepEqual(opens(open(later, whole, inner)), each);
  assert.deepEqual(opens(open(open(later, whole), [2016.50000025, 2016.50000048])), each, 'also when its dates are written with fewer decimals');
  // Dates that differ only past the sixth decimal and share time are the same reading, as before; the change says what gave way.
  const third = revised(model, change(model, priorities, [reading(2016 + 1 / 3, 2017, 0.5, 0.2, 0.3)]));
  const shorter = change(third, priorities, [reading(2016.333333, 2017, 0.4, 0.3, 0.3)]);
  assert.deepEqual(read(revised(third, shorter)), [['2016.333333-2017', 0.4, 2016.333333]]);
  assert.deepEqual(seriesReplaced.get(shorter), [{ reading: 'protocol-priorities 2016.333333 to 2017', before: { start: 2016 + 1 / 3, end: 2017 } }]);
  assert.throws(() => change(model, priorities, [first, turn(2, 5, 0.1)]), /Two readings in this call share the interval/u);
});

test('a moment recorded again with more or fewer decimals is the same reading; two seconds of a year are two', () => {
  const change = (previous, at, d) => seriesChange(previous, { subject: 'referent.protocol', series: priorities, reason: 'Read it.', readings: [reading(at, at, d, 0.6 - d, 0.4)] });
  const revised = (previous, given) => applyModelChange(previous, 'a'.repeat(64), given).successor;
  const read = (from) => from.meaning_model.normalized_cuts.filter((cut) => cut.id.startsWith('cut.series.protocol-priorities.'))
    .map((cut) => [from.meaning_model.events.find((event) => event.id === cut.parent_event_id).interval.start, cut.answers[0].weight]);
  const both = (first, second) => { const once = revised(model, change(model, first, 0.5)); const again = change(once, second, 0.2); return { read: read(revised(once, again)), replaced: seriesReplaced.get(again)?.[0].before.start }; };
  // As worked out, as typed to seven decimals, and as the replies show it.
  const exact = 2016 + 5 / 12;
  // 37 days into a year is 2016.1013698630…: its sixth decimal is a 0, which the replies do not write.
  const day = 2016 + 37 / 365;
  for (const [first, second] of [[2016.4166667, exact], [exact, 2016.4166667], [exact, 2016.416667], [2016.4166667, 2016.416667], [day, 2016.10137], [2016.10137, day], [2016.3, 2016 + 0.1 + 0.1 + 0.1], [2016 + 0.1 + 0.1 + 0.1, 2016.3]]) {
    assert.deepEqual(both(first, second), { read: [[second, 0.2]], replaced: first }, `${first}, then ${second}`);
  }
  const second = 1 / (365.2425 * 86_400);
  for (const [first, next] of [[exact, exact + second], [2016, 2016 + second], [2016.4167, 2016.4167 + second], [2016.4167 + second, 2016.4167], [2016 + second, 2016], [2016.41666667, 2016.4166667]]) {
    const { read: kept, replaced } = both(first, next);
    assert.deepEqual([kept.toSorted(([a], [b]) => (a === first ? -1 : b === first ? 1 : 0)), replaced], [[[first, 0.5], [next, 0.2]], undefined], `${first} and ${next}`);
  }
  // The one written shorter, recorded second, is found again by its own moment as well.
  const later = 2016.4167 + second; const two = revised(revised(model, change(model, later, 0.5)), change(revised(model, change(model, later, 0.5)), 2016.4167, 0.2));
  assert.deepEqual(read(revised(two, change(two, 2016.4167, 0.1))).toSorted(([a], [b]) => a - b), [[2016.4167, 0.1], [later, 0.5]]);
  assert.deepEqual(read(revised(two, change(two, later, 0.1))).toSorted(([a], [b]) => a - b), [[2016.4167, 0.2], [later, 0.1]]);
});

test('a reading that opens an answer has no Event of its own, and the reply names the label, steadiness and causes it could not keep', async (t) => {
  const client = new Client({ name: 'series-not-stored-test', version: '0.1.0' });
  const env = { ...process.env, MEANING_MODEL_ADDONS: '' }; delete env.LIFE_SIM_STATE_FILE;
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [serverPath], env }));
  t.after(() => client.close());
  const ok = async (name, args) => { const result = await client.callTool({ name, arguments: args }); assert.ok(!result.isError, JSON.stringify(result.content)); return result.structuredContent; };
  const base = await ok('life_model_register', { requestId: 'base', model });
  const subject = 'referent.protocol';
  const first = await ok('life_series_record', { requestId: 'first', previousModelHash: base.modelHash, subject, series: priorities, reason: 'r',
    readings: [reading(2016, 2018, 0.5, 0.2, 0.3, { label: 'After the fork', steady: true, causes: ['event.fork'] }), reading(2018, 2020, 0.4, 0.3, 0.3)] });
  assert.equal(first.notStored, undefined, 'an ordinary reading keeps them');
  const who = { id: 'who-validates', question: 'Within decentralization, who validates?', unit: 'share of validation', conditionedOn: { seriesId: 'protocol-priorities', answerKey: 'decentralization' },
    answers: [{ key: 'miners', meaning: 'Miners.' }, { key: 'stakers', meaning: 'Stakers.' }] };
  const part = (start, extra) => ({ start, end: start + 2, why: 'w', tag: 'sketch', weights: { miners: 0.6, stakers: 0.4 }, ...extra });
  const readings = [part(2016, { label: 'Miners rule', steady: true, causes: ['event.fork', 'event.none'] }), part(2018, { label: ' ', steady: false, causes: [] })];
  const named = [{ reading: 'who-validates 2016 to 2018', label: 'Miners rule', steady: true, causes: ['event.fork'], unknownCauses: ['event.none'] }];
  const opened = await ok('life_series_record', { requestId: 'opened', previousModelHash: first.modelHash, subject, series: who, reason: 'r', readings });
  assert.deepEqual(opened.notStored.readings, named);
  assert.match(opened.notStored.note, /no Event of its own/u);
  const many = await ok('life_series_record', { requestId: 'many', previousModelHash: first.modelHash, reason: 'r', many: [{ subject, series: who, readings }] });
  assert.deepEqual(many.notStored, opened.notStored);
  // Nothing is said in the model that the call did not say: no cause is moved to the reading it opens.
  const { event_relations: relations } = (await ok('life_model_inspect', { modelHash: opened.modelHash, includeDefinition: true })).model.meaning_model;
  assert.deepEqual(relations.filter((relation) => relation.kind === 'causes').map((relation) => relation.id), ['relation.series.protocol-priorities.2016-2018.cause.event.fork']);
});

test('shares that miss one by a rounding step are taken, with the difference on the largest share and the result saying so', async (t) => {
  const client = new Client({ name: 'series-rounding-test', version: '0.1.0' });
  const env = { ...process.env, MEANING_MODEL_ADDONS: '' }; delete env.LIFE_SIM_STATE_FILE;
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [serverPath], env }));
  t.after(() => client.close());
  const base = (await client.callTool({ name: 'life_model_register', arguments: { requestId: 'base', model } })).structuredContent;
  const result = await client.callTool({ name: 'life_series_record', arguments: { requestId: 'rounded', previousModelHash: base.modelHash, subject: 'referent.protocol', series: priorities,
    reason: 'Shares written to three decimals.', readings: [reading(2014, 2018, 0.333, 0.333, 0.333), reading(2018, 2022, 0.5, 0.3, 0.2)] } });
  assert.ok(!result.isError, JSON.stringify(result.content));
  assert.deepEqual(result.structuredContent.rounded.readings, [{ reading: 'protocol-priorities 2014 to 2018', sum: 0.999, adjusted: 'decentralization' }]);
  const stored = (await client.callTool({ name: 'life_model_inspect', arguments: { modelHash: result.structuredContent.modelHash, includeDefinition: true } })).structuredContent.model.meaning_model;
  const cut = stored.normalized_cuts.find((item) => item.id === 'cut.series.protocol-priorities.2014-2018');
  assert.deepEqual(Object.fromEntries(cut.answers.map(({ key, weight }) => [key, weight])), { decentralization: 0.334, efficiency: 0.333, security: 0.333, remainder: 0 });
  // Shares written to more decimals miss it by less, and are taken the same way.
  const finer = await client.callTool({ name: 'life_series_record', arguments: { requestId: 'finer', previousModelHash: base.modelHash, subject: 'referent.protocol', series: priorities,
    reason: 'Shares written to seven decimals and more.', readings: [reading(2014, 2016, 0.3333333, 0.3333333, 0.3333333), reading(2016, 2018, 0.1666667, 0.1666667, 0.6666667), reading(2018, 2020, 0.33333333, 0.33333333, 0.33333333), reading(2020, 2021, 0.1, 0.2, 0.7)] } });
  assert.ok(!finer.isError, JSON.stringify(finer.content));
  assert.deepEqual(finer.structuredContent.rounded.readings.map((item) => [item.sum, item.adjusted]), [[0.9999999, 'decentralization'], [1.0000001, 'security'], [0.99999999, 'decentralization']]);
  // Further off than a rounding step is still refused.
  const refused = await client.callTool({ name: 'life_series_record', arguments: { requestId: 'off', previousModelHash: base.modelHash, subject: 'referent.protocol', series: priorities,
    reason: 'Off by more than rounding.', readings: [reading(2014, 2018, 0.33, 0.33, 0.33)] } });
  assert.ok(refused.isError); assert.match(JSON.stringify(refused.content), /they sum to 0\.99/);
  // Recorded again with dates that differ past the sixth decimal, it takes the place of the first, and the result says so.
  const redated = await client.callTool({ name: 'life_series_record', arguments: { requestId: 'redated', previousModelHash: result.structuredContent.modelHash, subject: 'referent.protocol', series: { id: priorities.id },
    reason: 'A shorter date.', readings: [reading(2014.0000001, 2018, 0.4, 0.3, 0.3)] } });
  assert.ok(!redated.isError, JSON.stringify(redated.content));
  assert.deepEqual(redated.structuredContent.replaced.readings, [{ reading: 'protocol-priorities 2014 to 2018', before: { start: 2014, end: 2018 } }]);
  assert.equal(result.structuredContent.replaced, undefined);
  // Exactly one rounding step off, where floating point puts the difference a hair over 0.005, is taken.
  const edge = await client.callTool({ name: 'life_series_record', arguments: { requestId: 'edge', previousModelHash: base.modelHash, subject: 'referent.protocol', series: priorities,
    reason: 'Exactly a rounding step off.', readings: [reading(2014, 2018, 0.495, 0.5, 0)] } });
  assert.ok(!edge.isError, JSON.stringify(edge.content));
});
