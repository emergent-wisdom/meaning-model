import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { constructionRecordInstructions } from '../src/construction-principles.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const serverPath = join(here, '..', 'src', 'server.ts');
const alienTools = ['life_alien_atlas', 'life_alien_decision_check', 'life_alien_ontology_revise', 'life_alien_record', 'life_alien_search_diagnose', 'life_alien_search_start', 'life_alien_task', 'life_alien_worlds_export', 'life_alien_worlds_import'];
const addonUri = 'life-sim://addon/alien';
const paperUri = 'life-sim://theory/ontology-of-the-alien';

async function connectClient(t, addons) {
  const client = new Client({ name: 'alien-addon-protocol-test', version: '0.1.0' });
  const env = { ...process.env, MEANING_MODEL_SURFACE: 'full' };
  delete env.MEANING_MODEL_ADDONS;
  if (addons) env.MEANING_MODEL_ADDONS = addons;
  const transport = new StdioClientTransport({ command: process.execPath, args: [serverPath], env });
  t.after(() => client.close());
  await client.connect(transport);
  return client;
}

async function call(client, name, args = {}) {
  const result = await client.callTool({ name, arguments: args });
  assert.equal(result.isError, undefined, `${name}: ${JSON.stringify(result)}`);
  return result.structuredContent;
}

test('the alien add-on is opt-in and adds only its tools, resources and prompt', async (t) => {
  const [base, enabled, both] = await Promise.all([connectClient(t, null), connectClient(t, 'alien'), connectClient(t, 'storytelling,alien')]);
  const [baseTools, enabledTools, bothTools] = await Promise.all([base.listTools(), enabled.listTools(), both.listTools()]);
  const baseNames = new Set(baseTools.tools.map(({ name }) => name));
  assert.deepEqual(enabledTools.tools.filter(({ name }) => !baseNames.has(name)).map(({ name }) => name).sort(), alienTools);
  // life_modeling_read can also open the add-on's guide and paper; every other existing tool is unchanged.
  const readerUris = (tools) => tools.find(({ name }) => name === 'life_modeling_read').inputSchema.properties.uri.enum;
  const notReader = ({ name }) => name !== 'life_modeling_read';
  assert.deepEqual(enabledTools.tools.filter(({ name }) => !alienTools.includes(name)).filter(notReader), baseTools.tools.filter(notReader), 'existing tool definitions are unchanged');
  assert.deepEqual(readerUris(enabledTools.tools).filter((uri) => !readerUris(baseTools.tools).includes(uri)).sort(), [addonUri, paperUri].sort(),
    'the reader also opens the alien guide and paper');
  const bothNames = bothTools.tools.map(({ name }) => name);
  assert.ok(alienTools.every((name) => bothNames.includes(name)) && bothNames.includes('life_story_scene_prepare'), 'the add-ons combine');
  const readOnly = Object.fromEntries(enabledTools.tools.filter(({ name }) => alienTools.includes(name)).map(({ name, annotations }) => [name, annotations.readOnlyHint]));
  assert.deepEqual(readOnly, { life_alien_atlas: true, life_alien_decision_check: false, life_alien_ontology_revise: false, life_alien_record: false,
    life_alien_search_diagnose: true, life_alien_search_start: false, life_alien_task: false, life_alien_worlds_export: true, life_alien_worlds_import: false },
  'tasks are stored, so preparing one writes; a decision check can record; export is read-only');
  const [baseResources, enabledResources] = await Promise.all([base.listResources(), enabled.listResources()]);
  assert.ok(!baseResources.resources.some(({ uri }) => [addonUri, paperUri].includes(uri)));
  assert.deepEqual(enabledResources.resources.filter(({ uri }) => ![addonUri, paperUri].includes(uri)), baseResources.resources);
  const guide = await enabled.readResource({ uri: addonUri });
  assert.match(guide.contents[0].text, /^# Alien add-on/u);
  assert.match(guide.contents[0].text, /optional background/u);
  assert.match(guide.contents[0].text, /compiler, explorer, world-curator and verifier tasks in fresh\s+contexts/u);
  assert.match(guide.contents[0].text, /record `same_context`/u);
  assert.doesNotMatch(guide.contents[0].text, /Paper first|write tools refuse|paper-first gate|paper has been read/u);
  assert.match(enabledResources.resources.find(({ uri }) => uri === paperUri).description, /Optional background/u);
  const prompts = await enabled.listPrompts();
  assert.ok(prompts.prompts.some(({ name }) => name === 'life_alien_start'));
  const start = await enabled.getPrompt({ name: 'life_alien_start', arguments: {} });
  assert.ok(start.messages[0].content.text.includes(constructionRecordInstructions), 'ideation receives the same macro-to-micro and Understanding Graph instructions');
  assert.match(start.messages[0].content.text, /builder, world_modeller, solver_frame, solver, compiler, explorer, world_curator and verifier tasks in fresh contexts/u);
  assert.match(start.messages[0].content.text, /record same_context honestly/u);
  assert.match(start.messages[0].content.text, /life-sim:\/\/theory\/ontology-of-the-alien/u);
  assert.match(start.messages[0].content.text, /optional background/u);
  assert.doesNotMatch(start.messages[0].content.text, /First read .* completely|write tools refuse|after reading the modeling papers/u);
});

test('a search starts and stores a target-blind builder task without reading the optional paper', async (t) => {
  const client = await connectClient(t, 'alien');
  const markdown = await readFile(new URL('../../docs/examples/MINIMAL-MODEL-AND-GRAPH.md', import.meta.url), 'utf8');
  const [, registerRequest] = [...markdown.matchAll(/```json\n([\s\S]*?)```/g)].map((match) => JSON.parse(match[1]));
  const { modelHash } = await call(client, 'life_model_register', registerRequest);
  const start = { requestId: 'mcp-start', modelHash, graphId: 'alien-mcp', searchId: 'search.mcp',
    title: 'Carrying the loan', problem: { statement: 'How can a family bakery carry its loan through a bad year?', targetTerms: ['bakery'] },
    authorId: 'tester', accessScopes: ['author'] };
  const started = await call(client, 'life_alien_search_start', start);
  const builder = await call(client, 'life_alien_task', { graphHash: started.graphHash, requestId: 'mcp-builder', searchRootId: 'search.mcp', authorId: 'tester', accessScopes: ['author'], role: 'builder' });
  assert.equal(builder.targetBlind, true);
  assert.ok(!builder.text.toLowerCase().includes('bakery'));
  assert.equal(builder.taskNodeId, 'task.mcp-builder');
  const refused = await client.callTool({ name: 'life_alien_task', arguments: { graphHash: builder.graphHash, requestId: 'mcp-bad', searchRootId: 'search.mcp', authorId: 'tester', accessScopes: ['author'],
    role: 'builder', inputs: { worldNodeId: 'world.x' } } });
  assert.equal(refused.isError, true, 'inputs that belong to another role are refused');
  const paper = await client.readResource({ uri: paperUri });
  assert.match(paper.contents[0].text, /World-Diversity Search and Evolving Solution Ontologies/u);
});
