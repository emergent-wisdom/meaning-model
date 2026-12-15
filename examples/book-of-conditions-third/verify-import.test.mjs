import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { countProseWords } from '../../mcp-server/viewer/public/story-time.js';
import { readEdition, runImport } from './verify-import.mjs';

test('the published manuscript and construction file match the manifest', () => {
  const { manifest, prose } = readEdition();
  for (const key of ['graphHash', 'modelHash', 'proseSha256', 'fileSha256', 'bundleSha256']) assert.match(manifest[key], /^[0-9a-f]{64}$/);
  assert.equal(prose.split('\n')[0], '# The Book of Conditions');
  assert.equal(prose.split('\n').filter(line => line.startsWith('## ')).length, 12);
  assert.equal(countProseWords(prose), manifest.holds.wordsOfProse);
});

test('a fresh import through the public tools rebuilds the third Book as published', { timeout: 600_000 }, async () => {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'third-book-'));
  try {
    const { receipt, manifest, graph } = await runImport(path.join(scratch, 'construction'));
    assert.equal(receipt.verified, true);
    assert.equal(receipt.graphHash, manifest.graphHash);
    assert.equal(receipt.graphRevisions, 275);
    assert.equal(receipt.modelDefinitions, 195);
    assert.deepEqual(receipt.inventory, manifest.inventory);
    assert.equal(manifest.revisionPass.passes, 2);
    assert.deepEqual(manifest.revisionPass.readers, Array(5).fill('claude-opus-5-5'));
    assert.equal(receipt.inventory.revisionPassReaders, manifest.revisionPass.readers.length);
    const passes = graph.nodes.filter(node => /^revision-pass\.[^.]+$/.test(node.id))
      .sort((a, b) => a.value_time - b.value_time);
    assert.equal(passes.length, manifest.revisionPass.passes);
    const counts = passes.map(pass => {
      const reports = graph.nodes.filter(node => node.id.startsWith(`${pass.id}.reader-`));
      const notesWords = reports.reduce((sum, node) => sum + countProseWords(JSON.parse(node.text).text), 0);
      return { readers: reports.length, notesWords };
    });
    assert.deepEqual(counts, manifest.revisionPass.byPass.map(({ readers, notesWords }) => ({ readers, notesWords })));
    assert.equal(counts.reduce((sum, pass) => sum + pass.notesWords, 0), manifest.revisionPass.notesWords);
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
});
