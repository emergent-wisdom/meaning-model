// Something on the page early: the context's seed registers as given, a rough model of the whole opens beneath it
// through the checked tools, and the required reading says when each text is due.
import test from 'node:test';
import assert from 'node:assert/strict';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { buildModelingContext } from '../src/modeling-guidance.mjs';
import { firstWrite } from '../src/first-write.mjs';
import { grammarReadingInstructions, processDevelopmentInstructions, readingTiming, sessionReadingInstructions } from '../src/construction-principles.mjs';

test('the context gives a seed for the first write, and each required text says when it is due', async () => {
  const context = await buildModelingContext({ purpose: 'observation', sessionMode: 'first_use' });
  assert.equal(context.firstWrite.tool, 'life_model_register');
  assert.deepEqual(context.firstWrite.arguments, firstWrite().arguments);
  const due = Object.fromEntries(context.orderedResources.filter((resource) => resource.required).map((resource) => [resource.uri, resource.due]));
  assert.deepEqual(due, { 'life-sim://guide/start-here': 'start', 'life-sim://guide/process-breakdown': 'start', 'life-sim://protocol/grammar': 'before-depth',
    'life-sim://protocol/modeling': 'before-depth', 'life-sim://guide/general-modeling': 'before-depth', 'life-sim://example/minimal-model-and-graph': 'before-depth' });
  assert.equal(context.readingTiming, readingTiming);
  assert.equal(context.grammarInstructions, sessionReadingInstructions);
  assert.match(readingTiming, /before you write records by hand \(life_model_revise, or a life_model_register beyond the seed\), before you assess or review a model, and when a deeper pass begins/u);
  assert.match(processDevelopmentInstructions, /a rough model of the whole within your first few writes, before depth/u);
  // A delegated role keeps reading the grammar before it constructs, revises or assesses.
  assert.match(grammarReadingInstructions, /Before constructing, revising or assessing a Meaning Model, it then reads the complete current grammar/u);
  // Continuing recorded work starts from that work, not from a seed.
  assert.equal((await buildModelingContext({ purpose: 'observation', sessionMode: 'continuation' })).firstWrite, undefined);
  // A fresh copy each time.
  const seed = firstWrite(); seed.arguments.model.id = 'changed';
  assert.equal(firstWrite().arguments.model.id, 'my-world');
});

test('through the real server: the seed registers as given, and a rough model of the whole opens beneath it', async (t) => {
  const here = dirname(fileURLToPath(import.meta.url));
  const client = new Client({ name: 'first-write-test', version: '0.1.0' });
  // This test reads the schedule in a write's reply, so it asks for the long form.
  const env = { ...process.env, MEANING_MODEL_ADDONS: '', MEANING_MODEL_REPLIES: 'full' };
  delete env.LIFE_SIM_STATE_FILE;
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [join(here, '..', 'src', 'server.ts')], env }));
  t.after(() => client.close());
  const { tool, arguments: args } = firstWrite();
  const registered = await client.callTool({ name: tool, arguments: args });
  assert.ok(!registered.isError, JSON.stringify(registered.content).slice(0, 400));
  const opened = await client.callTool({ name: 'life_values_record', arguments: { requestId: 'rough', previousModelHash: registered.structuredContent.modelHash, holder: 'test', reason: 'A rough model of the whole.',
    values: [
      { processId: 'world', points: [{ time: 2000, value: 5, tag: 'sketch' }, { time: 2025, value: 6, tag: 'sketch' }] },
      { processId: 'world.people', process: { label: 'People', unit: 'million people', parent: 'world' }, points: [{ time: 2000, value: 5.3, tag: 'sketch' }, { time: 2025, value: 5.9, tag: 'sketch' }] },
      { processId: 'world.wealth', process: { label: 'Wealth', unit: 'billion euros', parent: 'world' }, points: [{ time: 2000, value: 160, tag: 'sketch' }, { time: 2025, value: 380, tag: 'sketch' }] },
    ] } });
  assert.ok(!opened.isError, JSON.stringify(opened.content).slice(0, 400));
  const report = opened.structuredContent.values;
  assert.deepEqual([report.processes, report.valued, report.stillEmptyCount], [3, 3, 0]);
  assert.equal(report.schedule.reached, 1);
});

test('through the real server: with the request id its note asks for, the seed can begin more than one model in a store', async (t) => {
  assert.match(firstWrite().note, /give the request and the model an id of their own/u);
  const here = dirname(fileURLToPath(import.meta.url));
  const client = new Client({ name: 'first-write-test', version: '0.1.0' });
  const env = { ...process.env, MEANING_MODEL_ADDONS: '' };
  delete env.LIFE_SIM_STATE_FILE;
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [join(here, '..', 'src', 'server.ts')], env }));
  t.after(() => client.close());
  const begin = async (id) => {
    const { firstWrite: seed } = (await client.callTool({ name: 'life_model_register', arguments: { requestId: `ask-${id}` } })).structuredContent;
    // Both ids are given, as the note says; the seed itself is the same each time.
    assert.deepEqual(seed, firstWrite());
    seed.arguments.requestId = `begin-${id}`; seed.arguments.model.id = id;
    return client.callTool({ name: seed.tool, arguments: seed.arguments });
  };
  const town = await begin('town');
  assert.ok(!town.isError);
  const village = await begin('village');
  assert.ok(!village.isError, village.content[0].text);
  assert.notEqual(village.structuredContent.modelHash, town.structuredContent.modelHash);
  // The same request again answers with the same model.
  assert.equal((await begin('town')).structuredContent.modelHash, town.structuredContent.modelHash);
});
