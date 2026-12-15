import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { access, chmod, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';

import { isAddonPath, parseEnabledAddons } from '../src/addon-config.mjs';

const SERVER = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'server.ts');

test('addons are opt-in and comma-separated settings are normalized once', () => {
  assert.deepEqual(parseEnabledAddons(), []);
  assert.deepEqual(parseEnabledAddons(''), []);
  assert.deepEqual(parseEnabledAddons('  '), []);
  assert.deepEqual(parseEnabledAddons(' storytelling, storytelling, '), ['storytelling']);
  assert.deepEqual(parseEnabledAddons('alien, storytelling'), ['alien', 'storytelling']);
});

test('unknown addons and non-string settings reject the whole configuration', () => {
  assert.throws(() => parseEnabledAddons('storytelling,missing'), /Unknown Meaning Model addon "missing"/);
  assert.throws(() => parseEnabledAddons('Storytelling'), /Unknown Meaning Model addon/);
  assert.throws(() => parseEnabledAddons(null), /must be a comma-separated string/);
});

test('an add-on outside the package is named by the absolute path of its module', () => {
  assert.deepEqual(parseEnabledAddons('storytelling, /opt/modes/reading.mjs'), ['storytelling', '/opt/modes/reading.mjs']);
  assert.ok(isAddonPath('/opt/modes/reading.js'));
  assert.ok(!isAddonPath('storytelling'));
  assert.throws(() => parseEnabledAddons('modes/reading.mjs'), /Unknown Meaning Model addon "modes\/reading.mjs".*absolute path/u);
  assert.throws(() => parseEnabledAddons('/opt/modes/reading.json'), /Unknown Meaning Model addon/);
});

test('a named add-on module registers its tools with the server and its helpers, and is absent when not named', async (t) => {
  const temporary = await mkdtemp(join(tmpdir(), 'meaning-model-addon-path-test-'));
  t.after(() => rm(temporary, { recursive: true, force: true }));
  const module = join(temporary, 'echo-addon.mjs');
  await writeFile(module, 'export function register(server, service, { toolResult, z }) {\n' +
    '  server.registerTool("life_echo_test", { description: "Echo.", inputSchema: z.object({ word: z.string() }) },\n' +
    '    async ({ word }) => toolResult({ word, service: typeof service.initialize }));\n' +
    '}\n');
  const connect = async (addons) => {
    const client = new Client({ name: 'addon-path-test', version: '0.1.0' });
    const env = { ...process.env, MEANING_MODEL_SURFACE: 'full', MEANING_MODEL_ADDONS: addons, LIFE_SIM_STATE_FILE: join(temporary, `${addons ? 'with' : 'without'}.sqlite`) };
    await client.connect(new StdioClientTransport({ command: process.execPath, args: [SERVER], env, stderr: 'ignore' }));
    t.after(() => client.close());
    return client;
  };
  const named = await connect(`storytelling,${module}`);
  const names = (await named.listTools()).tools.map((tool) => tool.name);
  assert.ok(names.includes('life_echo_test'));
  assert.ok(names.some((name) => name.startsWith('life_story_')), 'the bundled add-ons still load beside it');
  const reply = await named.callTool({ name: 'life_echo_test', arguments: { word: 'hello' } });
  assert.match(reply.content[0].text, /"word": "hello"/u);
  assert.match(reply.content[0].text, /"service": "function"/u);
  const unnamed = await connect('');
  assert.ok(!(await unnamed.listTools()).tools.some((tool) => tool.name === 'life_echo_test'));
});

test('invalid addon configuration rejects before starting the engine', async (t) => {
  const temporary = await mkdtemp(join(tmpdir(), 'meaning-model-addons-test-'));
  t.after(() => rm(temporary, { recursive: true, force: true }));
  const marker = join(temporary, 'engine-started');
  const engine = join(temporary, 'fake-engine.mjs');
  await writeFile(engine, '#!/usr/bin/env node\n' +
    'import { writeFileSync } from "node:fs";\n' +
    'writeFileSync(process.env.MEANING_MODEL_TEST_ENGINE_MARKER, "started");\n');
  await chmod(engine, 0o755);
  const launcher = fileURLToPath(new URL('../bin/meaning-model-mcp.mjs', import.meta.url));
  const result = spawnSync(process.execPath, [launcher], {
    encoding: 'utf8',
    timeout: 10_000,
    env: {
      ...process.env,
      MEANING_MODEL_ADDONS: 'storytelling,missing',
      LIFE_SIM_ENGINE_BIN: engine,
      MEANING_MODEL_TEST_ENGINE_MARKER: marker,
    },
  });
  assert.equal(result.error, undefined);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Unknown Meaning Model addon "missing"/);
  await assert.rejects(access(marker), { code: 'ENOENT' });
});
