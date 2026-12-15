// The whole loop through the real server, with the small tools only and no hand-written engine records: people with
// whole lives, what happened to them, text in the graph as linked passages, the world moving on, and the check that
// names the passages a change touches. A writer in a run of 24 November sent 319,000 characters of raw model changes
// for the first two steps and kept its chapters in files.
import assert from 'node:assert/strict';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { takenFurther } from './helpers/taken-further.mjs';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { firstWrite } from '../src/first-write.mjs';
import { eventsChange } from '../src/events-record.mjs';
import { peopleChange } from '../src/people-record.mjs';
import { applyModelChange } from '../src/model-change.mjs';
import { answerAreas } from './areas-helper.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const HASH = 'a'.repeat(64);

test('a person named by their name is found, and one with an inner value is asked nothing', () => {
  const seed = firstWrite().arguments.model;
  seed.meaning_model.events[0].interval = { start: 1790, end: 1860 };
  const { change, receipt: { pointers = [] } } = peopleChange(seed, { holder: 'test', people: [{ name: 'Ada Lovelace', born: 1815.94, until: 1852.9,
    values: { body: [[1816, 7], [1852, 1]], trust: [[1820, 6], [1843, 5]] } }] });
  assert.deepEqual(pointers, [], `a person with an inner value is asked nothing: ${JSON.stringify(pointers)}`);
  const model = applyModelChange(seed, HASH, change).successor;
  const { change: events, entries } = eventsChange(model, { holder: 'test', events: [{ id: 'event.ill', label: 'She is ill for three years', start: 1829.4, end: 1832.5,
    people: [{ id: 'Ada Lovelace' }], moves: [{ process: 'person.ada-lovelace.body', before: 7, after: 3 }], concluded: [{ who: 'Ada Lovelace', text: 'My body can stop me.' }] }] });
  assert.deepEqual(events.upsert.event_referent_bindings.map((binding) => binding.referent_id), ['person.ada-lovelace']);
  assert.equal(entries[0].concluded[0].who, 'person.ada-lovelace');
  assert.throws(() => eventsChange(model, { holder: 'test', events: [{ label: 'x happens', start: 1830, end: 1831, people: [{ id: 'Nobody Known' }] }] }), /record them first with life_people_record/u);
});

test('through the real server: lives, what happened, passages in the graph, the world moving on, and the passages a change touches', async (t) => {
  const client = new Client({ name: 'whole-loop-test', version: '1' });
  const env = { ...process.env, MEANING_MODEL_ADDONS: '' }; delete env.LIFE_SIM_STATE_FILE; delete env.MEANING_MODEL_REPLIES;
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [join(here, '..', 'src', 'server.ts')], env }));
  t.after(() => client.close());
  let sent = 0;
  const call = async (name, args) => { sent += JSON.stringify(args).length; const result = await client.callTool({ name, arguments: args });
    assert.ok(!result.isError, `${name}: ${JSON.stringify(result.content).slice(0, 500)}`); return result.structuredContent; };
  const seed = firstWrite().arguments; seed.model.meaning_model.events[0].interval = { start: 1790, end: 1860 };
  let modelHash = (await call('life_model_register', seed)).modelHash;
  sent = 0;
  modelHash = (await call('life_people_record', { requestId: 'people', previousModelHash: modelHash, holder: 'writer', people: [
    { name: 'Ada Lovelace', who: 'a mathematician', born: 1815.94, until: 1852.9, values: { body: [[1816, 7], [1843, 5]], trust: [[1816, 6], [1843, 5]], worth: [[1816, 5], [1843, 8]] },
      relationships: [{ with: 'Annabella Milbanke', values: [[1820, 7], [1843, 4]] }] },
    { name: 'Annabella Milbanke', who: 'her mother', born: 1792.37, until: 1860, values: { standing: [[1815, 8], [1840, 7]] } }] })).modelHash;
  modelHash = (await call('life_events_record', { requestId: 'events', previousModelHash: modelHash, holder: 'writer', events: [
    { id: 'event.ill', label: 'Ada is bedridden for most of three years', start: 1829.4, end: 1832.5, people: [{ id: 'Ada Lovelace' }], moves: [{ process: 'person.ada-lovelace.body', before: 7, after: 3 }] },
    { id: 'event.engine', label: 'Ada sees the calculating engine', start: 1833.43, end: 1833.45, people: [{ id: 'Ada Lovelace' }], causedBy: ['event.ill'] }] })).modelHash;

  // A first chapter waits for the model to be taken further than its people and what happened (checklist-hold.mjs).
  modelHash = (await call('life_values_record', takenFurther(modelHash, 'household', { times: [1816, 1843] }))).modelHash;
  // And for the review of areas, in every mode (areas.mjs): each of the five areas looked at once and answered. What
  // that costs the writer to say is counted apart from the rest of the loop.
  const beforeReview = sent;
  modelHash = (await answerAreas(call, { modelHash, holder: 'writer' })).modelHash;
  const review = sent - beforeReview;
  // Text starts its own graph: no graph is registered by hand.
  const both = await client.callTool({ name: 'life_passage_write', arguments: { requestId: 'x', modelHash, graphHash: HASH, holder: 'writer', part: { id: 'c' }, passages: [{ text: 'x', tells: ['event.ill'] }] } });
  assert.match(JSON.stringify(both.content), /graphHash to write into a graph, or modelHash/u);
  const rootless = await client.callTool({ name: 'life_passage_write', arguments: { requestId: 'y', modelHash, holder: 'writer', part: { id: 'c' }, passages: [{ text: 'x', tells: ['event.ill'] }] } });
  assert.match(JSON.stringify(rootless.content), /needs document/u);
  const first = await call('life_passage_write', { requestId: 'ch1', modelHash, holder: 'writer', document: { id: 'book', title: 'A Book', evidence: 'fictional_canon' },
    part: { id: 'ch1', title: 'The Sickroom', kind: 'chapter' }, passages: [
      { text: 'For three years the ceiling was her country.', tells: ['event.ill'], people: ['person.ada-lovelace'] },
      { text: 'The engine did not care who watched it.', tells: ['event.engine'], people: ['person.ada-lovelace'] }] });
  assert.equal(first.document, 'book');
  assert.deepEqual(first.passages.map((passage) => passage.id), ['ch1.p1', 'ch1.p2']);
  t.diagnostic(`world: ${JSON.stringify(first.world)}`);
  assert.equal(first.pointers, undefined, 'a linked passage asks nothing');
  assert.match(first.world[0], /^person\.ada-lovelace at 1833\.45: /u, 'the reply shows where she stands at the last moment told');
  const rendered = await call('life_narrative_render', { graphHash: first.graphHash });
  assert.equal(rendered.text, '# A Book\n\n## The Sickroom\n\nFor three years the ceiling was her country.\n\nThe engine did not care who watched it.');

  // The world moves on: what the engine changed for her, and what she concluded, with the graph rebound in the same call.
  const moved = await call('life_events_record', { requestId: 'engine', previousModelHash: modelHash, holder: 'writer', graph: { graphHash: first.graphHash, accessScopes: ['author'] }, events: [
    { id: 'event.engine', label: 'Ada sees the calculating engine and understands it', start: 1833.43, end: 1833.45, moves: [{ process: 'person.ada-lovelace.worth', before: 5, after: 7 }],
      concluded: [{ who: 'Ada Lovelace', text: 'There is a thing I can see that the others cannot.' }] }] });
  assert.equal(moved.events.notes, 1);
  assert.equal(moved.graph.rebound, true);
  const check = await call('life_revision_check', { fromModelHash: modelHash, toModelHash: moved.modelHash, graphHash: moved.graph.graphHash, accessScopes: ['author'] });
  assert.deepEqual(check.passages.map((passage) => passage.nodeId), ['ch1.p2'], 'the one passage that tells the changed Event is named, and no other');
  t.diagnostic(`the whole loop cost the writer ${sent} characters to say, ${review} of them the review of areas`);
  assert.ok(sent - review < 4_500, `the whole loop without the review cost the writer ${sent - review} characters to say`);
  assert.ok(review < 2_000, `the review of five areas cost the writer ${review} characters to say`);
});
