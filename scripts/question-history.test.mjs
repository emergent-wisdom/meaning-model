import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { firstWrite } from '../mcp-server/src/first-write.mjs';
import { applyModelChange } from '../mcp-server/src/model-change.mjs';
import { peopleChange } from '../mcp-server/src/people-record.mjs';

test('history replay fails when questions change or a checkpoint is missing, even with discovery enabled', t => {
  const dir = mkdtempSync(join(tmpdir(), 'question-history-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const seed = firstWrite().arguments.model;
  const root = 'a'.repeat(64), head = 'b'.repeat(64);
  const { change } = peopleChange(seed, { holder: 'reader', people: [{ id: 'jo', name: 'Jo', born: 2001, until: 2020 }] });
  const { successor } = applyModelChange(seed, root, change);
  writeFileSync(join(dir, 'fixture.json'), JSON.stringify({ schema: 'meaning-model-construction-history/v2',
    models: [{ modelHash: root, definition: seed }, { modelHash: head, definition: successor }] }));
  const base = join(dir, 'base.json');
  function run(opts, ...args) {
    const suite = join(dir, 'suite.json');
    writeFileSync(suite, JSON.stringify([{ name: 'fixture', file: 'fixture.json', head, allowDiscovery: true, ...opts }]));
    return spawnSync(process.execPath, [join(import.meta.dirname, 'question-history.mjs'), suite, ...args], { encoding: 'utf8' });
  }
  const first = run({});
  assert.equal(first.status, 0, first.stderr);
  assert.deepEqual(JSON.parse(first.stdout)[0].rows.map(row => row.revision), [0, 1]);
  writeFileSync(base, first.stdout);
  assert.equal(run({}, base).status, 0);
  const changed = run({ limit: 1 }, base);
  assert.equal(changed.status, 1);
  assert.match(changed.stderr, /visible questions changed/);
  const missing = run({ revisions: [1, 2] }, base);
  assert.equal(missing.status, 1);
  assert.match(missing.stderr, /missing checkpoints/);
});

test('the default replay follows the graph binding through a rebind and an unchanged delta', t => {
  const dir = mkdtempSync(join(tmpdir(), 'question-head-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const root = '1'.repeat(64), head = '2'.repeat(64);
  const seed = firstWrite().arguments.model;
  const { change } = peopleChange(seed, { holder: 'reader', people: [{ id: 'jo', name: 'Jo', born: 2001, until: 2020 }] });
  const { successor } = applyModelChange(seed, root, change);
  const suite = join(dir, 'suite.json');
  writeFileSync(suite, JSON.stringify([{ name: 'default', file: 'history.json' }]));
  const history = {
    schema: 'meaning-model-construction-history/v2', headGraphHash: 'c'.repeat(64),
    models: [{ modelHash: root, definition: seed }, { modelHash: head, definition: successor }],
    revisions: [
      { graphHash: 'a'.repeat(64), definition: { source: { kind: 'model', model_hash: root } } },
      { graphHash: 'b'.repeat(64), delta: { source: { kind: 'model', model_hash: head } } },
      { graphHash: 'c'.repeat(64), delta: { revision: { number: 2 } } },
    ],
  };
  function run() {
    writeFileSync(join(dir, 'history.json'), JSON.stringify(history));
    return spawnSync(process.execPath, [join(import.meta.dirname, 'question-history.mjs'), suite], { encoding: 'utf8' });
  }
  const both = run();
  assert.equal(both.status, 0, both.stderr);
  assert.deepEqual(JSON.parse(both.stdout)[0].rows.map(r => r.modelHash), [root, head]);
  history.headGraphHash = history.revisions[0].graphHash;
  assert.deepEqual(JSON.parse(run().stdout)[0].rows.map(r => r.modelHash), [root]);
  history.headGraphHash = 'd'.repeat(64);
  const missing = run();
  assert.equal(missing.status, 1);
  assert.match(missing.stderr, /without its head graph revision/);
});
