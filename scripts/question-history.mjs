// Replay model-only question generation against frozen construction histories.
// No model calls, database writes, graph reviews or simulated user responses.
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, resolve } from 'node:path';
import { expandHistoryModels } from '../mcp-server/src/construction-files.mjs';
import { historyHeadModelHash } from './history-head.mjs';
import { modelQuestions } from '../mcp-server/src/model-questions.mjs';

const read = file => JSON.parse(readFileSync(file, 'utf8'));
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');

function replay({ name, file, head, revisions, addons = [], scopes = [], limit = 24 }, folder) {
  const bundle = read(resolve(folder, file));
  const models = new Map(bundle.models.map(m => [m.modelHash, m]));
  const chain = new Set();
  for (let hash = head ?? historyHeadModelHash(bundle); hash;) {
    if (chain.has(hash) || !models.has(hash)) throw new Error(name + ' has a missing or circular model lineage');
    chain.add(hash);
    const m = models.get(hash);
    hash = m.baseModelHash ?? m.definition?.revision.previous_model_hash;
  }
  process.env.MEANING_MODEL_ADDONS = addons.join(',');
  const rows = [];
  for (const { modelHash, definition } of expandHistoryModels(bundle)) {
    const revision = definition.revision.number;
    if (!chain.has(modelHash) || (revisions && !revisions.includes(revision))) continue;
    const result = modelQuestions(definition, { accessScopes: scopes, limit });
    const first = result.questions;
    const { people, ...depth } = result.depth;
    rows.push({ revision, modelHash, people: people.length, total: result.total,
      inventory: people.map(digest), outsideInventory: digest({ ...result, depth }),
      slots: first.length, leading: first.slice(0, 3).map(q => q.kind),
      questions: digest(first), report: digest(result) });
  }
  if (!rows.length || rows.length !== (revisions?.length ?? chain.size)) throw new Error(name + ' has missing checkpoints');
  return { name, rows };
}

const [, , config, reference] = process.argv;
if (!config) throw new Error('Usage: node scripts/question-history.mjs SUITE.json [BASELINE.json]');
const suite = read(config);
const before = reference && read(reference);
if (!suite.length || (before && before.length !== suite.length)) throw new Error('Unexpected suite size');
const results = suite.map((entry, i) => {
  const current = replay(entry, dirname(resolve(config)));
  const { name, rows } = current;
  const prior = before?.[i];
  const slots = rows.reduce((n, row) => n + row.slots, 0);
  console.error(name, rows.length, 'revisions,', slots, 'visible questions');
  if (before) {
    if (prior.name !== name || prior.rows.length !== rows.length) throw new Error('Different cases or checkpoint count');
    for (const [j, row] of rows.entries()) {
      const was = prior.rows[j];
      if (row.modelHash !== was.modelHash || row.revision !== was.revision) throw new Error(name + ' input changed');
      if (row.report === was.report) continue;
      const changed = row.questions !== was.questions;
      const onlyAddedPeople = row.outsideInventory === was.outsideInventory && row.people > was.people
        && was.inventory.every((person, i) => row.inventory[i] === person);
      console.error(name, row.revision, changed ? 'visible questions changed'
        : onlyAddedPeople ? 'additional people discovered' : 'other report fields changed');
      if (!entry.allowDiscovery || !onlyAddedPeople) process.exitCode = 1;
    }
  }
  return current;
});
process.stdout.write(JSON.stringify(results, null, 2) + '\n');
