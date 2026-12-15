import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { VIEWER_USAGE, copyStore, parseViewerArguments, startViewer } from '../src/viewer-command.mjs';
import { answerAreas } from './areas-helper.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const SERVER = join(HERE, '..', 'src', 'server.ts');
const LAUNCHER = join(HERE, '..', 'bin', 'meaning-model-mcp.mjs');
const unknown = { kind: 'unknown' };
const provenance = ['viewer command test'];
const harborModel = () => ({
  schema: 'life-sim-rust-model/v1', id: 'viewer-harbor', time_unit: 'year', laws: [], initial_claims: [], decomposition: [], dependencies: [],
  processes: [{ id: 'harbor.debt', value_type: { kind: 'scalar', bounds: { minimum: 0, maximum: 100 } }, initial_value: { kind: 'scalar', value: 40 },
    unit: 'pounds', update_mode: 'observed', reference_frame: 'harbor', scale: { semantic_role: 'debt' }, support: ['viewer command test'], uncertainty: unknown,
    axes: [], access_scopes: [], provenance }],
  revision: { number: 0, previous_model_hash: null, provenance, reason: 'A harbor.' },
  meaning_model: {
    schema: 'life-sim-rust-meaning-model/v1', referents: [],
    events: [
      { id: 'event.world', boundary: 'The accepted world', description: 'The harbor world.', interval: { start: 1800, end: 1900 }, participants: {}, process_ids: [],
        observation_process_ids: [], region: null, substrate: null, provenance },
      { id: 'ev.ledger', boundary: 'The factor checks the winter ledger', description: 'Debts exceed expected herring tonnage.', interval: { start: 1846, end: 1846.1 },
        participants: {}, process_ids: ['harbor.debt'], observation_process_ids: [], region: null, substrate: null, provenance },
    ],
    event_referent_bindings: [],
    event_relations: [{ id: 'world.contains.ledger', kind: 'contains', source_event_id: 'event.world', target_event_id: 'ev.ledger', description: null, authority: null, uncertainty: unknown, provenance }],
    normalized_cuts: [], context_roots: [{ event_id: 'event.world', kind: 'accepted_world', provenance }],
    concepts: [], abstract_cuts: [], abstract_relations: [], encapsulation_cuts: [], physical_cuts: [], realizations: [],
  },
});

const cleanEnvironment = (extra = {}) => {
  const env = { ...process.env, ...extra };
  for (const key of ['MEANING_MODEL_SURFACE', 'MEANING_MODEL_INSTRUCTIONS', 'MEANING_MODEL_SIMPLE', 'MEANING_MODEL_ADDONS']) delete env[key];
  if (!('LIFE_SIM_STATE_FILE' in extra)) delete env.LIFE_SIM_STATE_FILE;
  return env;
};
// The bytes of every file in a folder, by name: what a store is, to anything that only looks.
const bytesOf = (folder) => Object.fromEntries(readdirSync(folder).sort().map((name) => [name, createHash('sha256').update(readFileSync(join(folder, name))).digest('hex')]));

// A store on disk with one model and one document with a chapter, written through the server, which is then closed.
async function savedStore(t) {
  const folder = mkdtempSync(join(tmpdir(), 'meaning-model-viewer-test-'));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const home = join(folder, 'store');
  const store = join(home, 'meaning-model.sqlite');
  mkdirSync(home);
  const client = new Client({ name: 'viewer-command-test', version: '1' });
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [SERVER], env: cleanEnvironment({ LIFE_SIM_STATE_FILE: store }), stderr: 'ignore' }));
  // Closed whatever happens: a step that fails here must fail the test, not leave the server running under it.
  t.after(() => client.close().catch(() => {}));
  const ok = async (name, args) => {
    const result = await client.callTool({ name, arguments: args });
    assert.ok(!result.isError, `${name} failed: ${JSON.stringify(result.content)}`);
    return result.structuredContent;
  };
  const { modelHash: registered } = await ok('life_model_register', { requestId: 'reg', model: harborModel() });
  const document = { id: 'doc', title: 'Winter Ledger', evidence: 'fictional_canon' };
  const started = await ok('life_passage_write', { requestId: 'start', modelHash: registered, holder: 'writer', document });
  // A note under the author scope, so the saved work has a record that another scope does not see.
  const noted = await ok('life_understanding_record', { requestId: 'note', graphHash: started.graphHash, holder: 'writer',
    notes: [{ nodeId: 'note.first', kind: 'analysis', text: 'Before any text: where the model is thinnest.', about: [{ record: 'process:harbor.debt' }] }] });
  // The first passages of a text wait for the review of areas, in every mode (areas.mjs): answered in the same graph.
  const reviewed = await answerAreas(ok, { modelHash: registered, graph: { graphHash: noted.graphHash, accessScopes: ['author'] }, holder: 'writer' });
  const modelHash = reviewed.modelHash;
  const written = await ok('life_passage_write', { requestId: 'w1', graphHash: reviewed.graphHash, holder: 'writer', document, part: { id: 'ch1', title: 'One', kind: 'chapter' },
    passages: [{ text: 'The factor laid his thumb on the column of salt debts.', tells: ['ev.ledger'], processes: ['harbor.debt'] }] });
  await client.close();
  // The engine has let go of the store before anything compares its bytes.
  await new Promise((done) => setTimeout(done, 300));
  return { folder, home, store, modelHash, graphHash: written.graphHash };
}

test('the viewer command reads its arguments: scopes, one exact graph, and nothing else', () => {
  assert.deepEqual(parseViewerArguments([]), { accessScopes: ['author'], graphHash: null });
  assert.deepEqual(parseViewerArguments(['--scopes=reader, author,reader']), { accessScopes: ['author', 'reader'], graphHash: null });
  const hash = 'a'.repeat(64);
  assert.deepEqual(parseViewerArguments([`--graph=${hash}`, '--scopes=writer']), { accessScopes: ['writer'], graphHash: hash });
  assert.throws(() => parseViewerArguments(['--live']), (error) => error.message.includes('Unknown argument --live') && error.message.includes(VIEWER_USAGE));
  assert.throws(() => parseViewerArguments(['--graph=short']), /Unknown argument --graph=short/u);
});

test('the store is copied into a folder of its own, with the files kept beside it, and a store that is not there is said', (t) => {
  assert.throws(() => copyStore(''), /LIFE_SIM_STATE_FILE is not set/u);
  const folder = mkdtempSync(join(tmpdir(), 'meaning-model-viewer-copy-'));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  assert.throws(() => copyStore(join(folder, 'none.sqlite')), /which is not a file/u);
  assert.throws(() => copyStore(folder), /which is not a file/u);
  const store = join(folder, 'work.sqlite');
  writeFileSync(store, 'main'); writeFileSync(`${store}-wal`, 'ahead');
  const made = copyStore(store);
  t.after(() => rmSync(made.folder, { recursive: true, force: true }));
  assert.notEqual(made.folder, folder);
  assert.equal(made.copy, join(made.folder, 'work.sqlite'));
  assert.deepEqual(readdirSync(made.folder).sort(), ['work.sqlite', 'work.sqlite-wal']);
  assert.equal(readFileSync(made.copy, 'utf8'), 'main');
  assert.equal(readFileSync(`${made.copy}-wal`, 'utf8'), 'ahead');
});

test('the viewer opens on the newest saved work from a copy: the store keeps every byte, and the copy goes when it stops', async (t) => {
  const { home, store, modelHash, graphHash } = await savedStore(t);
  const before = bytesOf(home);
  const said = [];
  const setting = process.env.LIFE_SIM_STATE_FILE;
  const viewer = await startViewer({ store, log: (line) => said.push(line) });
  let stopped = false;
  t.after(async () => { if (!stopped) await viewer.stop(); });
  // The setting of this process is as it was: only the engine that reads the copy was pointed at it.
  assert.equal(process.env.LIFE_SIM_STATE_FILE, setting);
  assert.equal(viewer.graphHash, graphHash);
  assert.equal(viewer.modelHash, modelHash);
  assert.notEqual(dirname(viewer.copy), home);
  assert.ok(existsSync(viewer.copy));
  assert.equal(said[0], 'Meaning Model viewer: Winter Ledger');
  assert.equal(said[1], `Open: ${viewer.url}`);
  assert.match(said[3], new RegExp(`^Read from a copy of ${store.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')}, taken now\\. The store itself is not opened\\.`, 'u'));

  const page = await fetch(viewer.url);
  assert.equal(page.status, 200);
  assert.match(await page.text(), /<html/iu);
  const data = await (await fetch(new URL('data/model.json', viewer.url))).text();
  assert.ok(data.includes('Winter Ledger') && data.includes('The factor laid his thumb on the column of salt debts.') && data.includes('harbor.debt'));
  // The viewer is read-only.
  assert.equal((await fetch(viewer.url, { method: 'POST' })).status, 405);

  // One exact graph in place of the newest; scopes that show nothing are said, and leave no copy behind.
  const exact = await startViewer({ store, args: [`--graph=${graphHash}`], log: () => {} });
  assert.equal(exact.graphHash, graphHash);
  await exact.stop();
  assert.ok(!existsSync(dirname(exact.copy)));

  await viewer.stop(); stopped = true;
  assert.ok(!existsSync(dirname(viewer.copy)));
  await assert.rejects(fetch(viewer.url));
  assert.deepEqual(bytesOf(home), before);
});

test('meaning-model-mcp --viewer prints the link, serves it until it is stopped, and leaves the store and the temporary folder as they were', async (t) => {
  const { folder, home, store } = await savedStore(t);
  const before = bytesOf(home);
  const temporary = join(folder, 'tmp');
  mkdirSync(temporary);
  const env = cleanEnvironment({ LIFE_SIM_STATE_FILE: store, TMPDIR: temporary, TEMP: temporary, TMP: temporary });

  const child = spawn(process.execPath, [LAUNCHER, '--viewer'], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  t.after(() => { if (child.exitCode === null) child.kill('SIGKILL'); });
  let out = ''; let err = '';
  child.stderr.on('data', (chunk) => { err += chunk; });
  const url = await new Promise((done, fail) => {
    const timer = setTimeout(() => fail(new Error(`No link within 60 seconds. stdout: ${out} stderr: ${err}`)), 60_000);
    child.stdout.on('data', (chunk) => {
      out += chunk;
      const found = /^Open: (http:\/\/127\.0\.0\.1:\d+\/[a-f0-9]+\/)$/mu.exec(out);
      if (found && /Ctrl-C\.\n/u.test(out)) { clearTimeout(timer); done(found[1]); }
    });
    child.once('exit', (code) => { clearTimeout(timer); fail(new Error(`The command ended with ${code} before a link. stderr: ${err}`)); });
  });
  child.removeAllListeners('exit');
  assert.match(out, /^Meaning Model viewer: Winter Ledger\n/u);
  assert.equal((await fetch(url)).status, 200);
  assert.ok((await (await fetch(new URL('data/model.json', url))).text()).includes('Winter Ledger'));
  // While it serves, its copy is the one thing in the temporary folder, and the store is untouched.
  assert.equal(readdirSync(temporary).length, 1);
  assert.match(readdirSync(temporary)[0], /^meaning-model-viewer-/u);
  assert.deepEqual(bytesOf(home), before);

  // It is still there after a while with nothing asked of it, and goes when told to.
  await new Promise((done) => setTimeout(done, 500));
  assert.equal(child.exitCode, null);
  const exit = new Promise((done) => child.once('exit', (code, signal) => done({ code, signal })));
  child.kill('SIGTERM');
  assert.deepEqual(await exit, { code: 0, signal: null });
  assert.deepEqual(readdirSync(temporary), []);
  assert.deepEqual(bytesOf(home), before);
  assert.equal(err, '');

  // No store named, a store that is not there, and an argument it does not know: said on stderr, with exit code 1.
  const run = (args, extra) => spawnSync(process.execPath, [LAUNCHER, ...args], { env: cleanEnvironment({ TMPDIR: temporary, TEMP: temporary, TMP: temporary, ...extra }), encoding: 'utf8', timeout: 30_000 });
  const none = run(['--viewer'], {});
  assert.equal(none.status, 1);
  assert.match(none.stderr, /^Cannot open the viewer: LIFE_SIM_STATE_FILE is not set/u);
  const missing = run(['--viewer'], { LIFE_SIM_STATE_FILE: join(folder, 'none.sqlite') });
  assert.equal(missing.status, 1);
  assert.match(missing.stderr, /which is not a file/u);
  const odd = run(['--viewer', '--live'], { LIFE_SIM_STATE_FILE: store });
  assert.equal(odd.status, 1);
  assert.match(odd.stderr, /Unknown argument --live\. Usage: meaning-model-mcp --viewer/u);
  const hidden = run(['--viewer', '--scopes=nobody'], { LIFE_SIM_STATE_FILE: store });
  // The note lies under the author scope, so another scope shows only a part of the work, and the viewer shows a work whole or not at all.
  assert.equal(hidden.status, 1);
  assert.match(hidden.stderr, /^Cannot open the viewer: .*these accessScopes hide some of them\. The viewer shows a work whole or not at all: give every scope it was written under with --scopes=a,b \(given: nobody\)\.\n$/u);
  assert.equal(hidden.stdout, '');
  assert.deepEqual(readdirSync(temporary), []);
  assert.deepEqual(bytesOf(home), before);
});
