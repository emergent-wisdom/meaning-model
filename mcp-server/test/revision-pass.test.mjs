// One revision pass on a whole draft (src/revision-pass.mjs, the add-on named revision): the tool prepares what fresh
// readers get, keeps the notes as submitted, sets the revision from its own counts, and closes the round. It starts
// no reader and judges nothing.
import assert from 'node:assert/strict';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { dividedFurther, wholeWithParts } from './helpers/taken-further.mjs';
import { answerAreas } from './areas-helper.mjs';
import { mkdir, mkdtemp, readFile, readdir, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { availableAddons, toolAllowedOnSurface } from '../src/addon-config.mjs';
import { firstWrite } from '../src/first-write.mjs';
import { checkSummary, flaggedLine, partsCompared, peopleWait, readerPacket, revisionPass, revisionPassDescription, revisionPassSchema } from '../src/revision-pass.mjs';
import { peopleStanding } from '../src/coverage.mjs';
import { completeLife, lifeModel } from './helpers/a-life.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const lifeOf = (id, start, end) => ({ id: `event.${id}.life`, boundary: `${id}'s life`, interval: { start, end }, participants: {}, process_ids: [], observation_process_ids: [], region: null, substrate: null, provenance: ['sketch: a life'] });
const personOf = (id, start, end) => ({ id, boundary: `${id}, one person`, continuity_criterion: 'one continuous life', interval: { start, end }, lifecycle_event_id: `event.${id}.life`, provenance: ['sketch: a person'] });
const within = (id) => ({ id: `relation.world.${id}`, kind: 'contains', source_event_id: 'event.world', target_event_id: `event.${id}.life`, uncertainty: { kind: 'unknown' }, provenance: ['sketch'] });
const peopleChange = { reason: 'Two people.', upsert: { events: [lifeOf('ada', 1810, 1860), lifeOf('mother', 1800, 1850)], referents: [personOf('ada', 1810, 1860), personOf('mother', 1800, 1850)],
  event_relations: [within('ada'), within('mother')] } };
const valuesInput = { holder: 'writer', reason: 'Open the processes.', values: [
  { processId: 'ada.trust', process: { label: 'Ada\'s trust in her mother', scale: { minimum: 0, maximum: 10, anchors: [[0, 'none'], [10, 'complete']] }, subject: 'ada', parent: 'world' }, points: [{ time: 1815, value: 7, tag: 'sketch' }] },
  // A whole opened with two parts, so the first chapter of a text finds the model taken further (checklist-hold.mjs).
  ...wholeWithParts('household'),
] };
const eventsInput = { holder: 'writer', events: [
  { id: 'event.letters', label: 'Her mother burns her letters', start: 1835, end: 1836, people: [{ id: 'ada' }, { id: 'mother' }], moves: [{ process: 'ada.trust', before: 6, after: 2 }] },
  { id: 'event.leaves', label: 'She leaves home', start: 1836, end: 1837, people: [{ id: 'ada' }] },
] };

async function connect(t, addons, stateFile = null) {
  const client = new Client({ name: 'revision-pass-test', version: '1' });
  const env = { ...process.env, MEANING_MODEL_SURFACE: '', MEANING_MODEL_ADDONS: addons };
  delete env.LIFE_SIM_STATE_FILE; delete env.MEANING_MODEL_REPLIES; delete env.MEANING_MODEL_LEAN_RESULTS;
  if (stateFile) env.LIFE_SIM_STATE_FILE = stateFile;
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [join(here, '..', 'src', 'server.ts')], env }));
  t.after(() => client.close());
  const raw = (name, args) => client.callTool({ name, arguments: args });
  const call = async (name, args) => {
    const result = await raw(name, args);
    assert.ok(!result.isError, `${name}: ${JSON.stringify(result.content).slice(0, 800)}`);
    return result.structuredContent;
  };
  return { client, call, raw };
}

// A two-chapter text on a small model, written through the tools.
async function draft(call, change = peopleChange) {
  const seed = firstWrite().arguments;
  seed.model.meaning_model.events[0].interval = { start: 1800, end: 1860 };
  const registered = await call('life_model_register', seed);
  const people = await call('life_model_revise', { requestId: 'people', previousModelHash: registered.modelHash, change });
  const values = await call('life_values_record', { requestId: 'values', previousModelHash: people.modelHash, ...valuesInput });
  // The first passages of a text wait for the review of areas, in every mode (areas.mjs): answered as a writer that
  // looked at each area and does not follow it here.
  const modelHash = (await answerAreas(call, { modelHash: (await call('life_events_record', { requestId: 'events', previousModelHash: values.modelHash, ...eventsInput })).modelHash })).modelHash;
  const one = await call('life_passage_write', { requestId: 'one', modelHash, document: { id: 'book', title: 'The Letters' }, holder: 'writer',
    part: { id: 'ch1', title: 'The Fire', kind: 'chapter' }, passages: [{ text: 'The fire took the letters one by one.', tells: ['event.letters'] }, { text: 'She did not cry.', tells: ['event.letters'] }] });
  // The model is taken further before the second chapter, as a writer would between two chapters.
  const further = await dividedFurther(call, modelHash, 'parish');
  const two = await call('life_passage_write', { requestId: 'two', graphHash: one.graphHash, holder: 'writer',
    part: { id: 'ch2', title: 'Away', kind: 'chapter' }, passages: [{ text: 'She left by the kitchen door.', tells: ['event.leaves'] }] });
  // With passages in the graph, the text and the writer's own thinking are areas of the review as well. They are
  // answered here too, so a pass on this draft finds the review done for this round (step model waits for it).
  const done = await answerAreas(call, { modelHash: further, graph: { graphHash: two.graphHash, accessScopes: ['author'] }, tag: 'text' });
  return { modelHash: done.modelHash, graphHash: done.graphHash, earlierGraphHash: one.graphHash };
}

test('the add-on is off unless named, and the tool belongs to it alone', () => {
  assert.ok(availableAddons.includes('revision'));
  assert.equal(toolAllowedOnSurface('life_revision_pass', { surface: 'core', addons: [] }), false);
  assert.equal(toolAllowedOnSurface('life_revision_pass', { surface: 'core', addons: ['storytelling', 'author'] }), false);
  assert.equal(toolAllowedOnSurface('life_revision_pass', { surface: 'core', addons: ['revision'] }), true);
  assert.equal(toolAllowedOnSurface('life_revision_pass', { surface: 'full', addons: [] }), true);
});

test('what a reader is given: the whole text between two short instructions, and nothing about how it was made', () => {
  const packet = readerPacket({ text: '# The Letters\n\n## The Fire\n\nThe fire took the letters.\n', kind: 'story', about: 'a short story in two chapters.' });
  assert.match(packet, /^You are asked to read one complete text and write notes for its author, who will revise it\. It is a short story in two chapters\. This file is all you have\./u);
  assert.ok(packet.indexOf('THE TEXT BEGINS') < packet.indexOf('The fire took the letters.') && packet.indexOf('The fire took the letters.') < packet.indexOf('THE TEXT ENDS'));
  assert.match(packet, /4\. Every place where the text disagrees with itself: two statements that cannot both be true \(a sum, a date, a weekday, an age, a count/u);
  assert.match(packet, /anything told as new that an earlier passage has already told/u);
  assert.match(packet, /can the speakers be told apart without tags\?/u);
  assert.match(readerPacket({ text: 'A claim.', kind: 'exposition' }), /whether each claim is supported where it is made/u);
  for (const word of ['model', 'graph', 'Meaning Model', 'tool', 'process']) assert.ok(!new RegExp(`\\b${word}\\b`, 'u').test(packet.replace(/# The Letters[\s\S]*THE TEXT ENDS/u, '')), `the instructions say nothing of ${word}`);
});

test('the notes step needs the readers\' notes or the reason there were none, and never both', () => {
  const base = { step: 'notes', graphHash: 'a'.repeat(64), folder: '/tmp/revision-pass', requestId: 'r', holder: 'writer' };
  assert.throws(() => revisionPassSchema.parse(base), /Give each reader's notes word for word, or say in withoutReaders/u);
  assert.throws(() => revisionPassSchema.parse({ ...base, notes: [{ reader: 'Reader 1', text: 'Notes.' }], withoutReaders: 'none here' }), /not both/u);
  assert.throws(() => revisionPassSchema.parse({ ...base, notes: [{ reader: 'R', text: 'One.' }, { reader: 'R', text: 'Two.' }] }), /label of their own/u);
  assert.equal(revisionPassSchema.parse({ ...base, withoutReaders: 'This harness starts no other instance.' }).notes.length, 0);
  // Opening, model, and closing ask for nothing beyond the graph, the folder and who is revising.
  assert.equal(revisionPassSchema.parse({ ...base, step: 'open' }).readers, 3);
  assert.equal(revisionPassSchema.parse({ ...base, step: 'model' }).step, 'model');
  assert.equal(revisionPassSchema.parse({ ...base, step: 'close' }).step, 'close');
  assert.throws(() => revisionPassSchema.parse({ ...base, step: 'open', modelUnchangedReason: 'no change needed' }), /belongs only on step model/u);
});

test('the description opens with what the pass is and says the tool starts no reader', () => {
  assert.match(revisionPassDescription, /^Run one simulation-first revision pass on a whole draft: fresh readers read it, the world model beneath it is deepened first and checked against the graph, then the text is revised from both\./u);
  assert.match(revisionPassDescription, /The tool starts no reader itself and judges nothing/u);
  assert.ok(revisionPassDescription.length <= 2048, `the description is ${revisionPassDescription.length} characters, within what a client keeps`);
});

test('what the check found is said in full, though the reply lists only the first of each kind', () => {
  const list = (count, id) => Array.from({ length: count }, (_, index) => ({ nodeId: `${id}.${index}` }));
  const summary = checkSummary({ toCheck: 77, changed: { retimed: list(40, 'event') }, passages: list(40, 'passage'), notes: list(15, 'note'), draws: [], later: [],
    counts: { retimed: 60, passages: 62, notes: 15 }, nextStep: 'Next.' });
  assert.deepEqual([summary.affectedPassages.length, summary.affectedNotes.length], [20, 12]);
  assert.deepEqual(summary.affected, { passages: 62, notes: 15, draws: 0, laterEvents: 0 });
  assert.equal(summary.changed.events, 60);
  assert.equal(flaggedLine(summary, 'a'.repeat(64)), `Start with the first 20 of 62 passages and the first 12 of 15 notes that life_revision_check flagged from your model changes. life_revision_check with fromModelHash ${'a'.repeat(64)} and limit 200 lists more of them.`);
  // With nothing left out the line is as short as it was.
  const few = checkSummary({ toCheck: 3, passages: list(2, 'passage'), notes: list(1, 'note'), counts: { passages: 2, notes: 1 } });
  assert.equal(flaggedLine(few, 'a'.repeat(64)), 'Start with the 2 passages and 1 note that life_revision_check flagged from your model changes.');
});

test('a part that only moved, or took another number, is neither changed nor gone', () => {
  const parts = (...items) => items.map(([part, sha256]) => ({ part, words: 1, sha256 }));
  const before = parts(['01-fire', 'f'], ['02-away', 'a'], ['03-home', 'h']);
  // The last part comes first now, and its text is the same.
  assert.deepEqual(partsCompared(before, parts(['01-home', 'h'], ['02-fire', 'f'], ['03-away', 'a'])), { changed: [], gone: [] });
  // A new part before the others renumbers them: it alone is a change.
  assert.deepEqual(partsCompared(before, parts(['01-road', 'r'], ['02-fire', 'f'], ['03-away', 'a'], ['04-home', 'h'])), { changed: ['01-road'], gone: [] });
  // One part edited where it stands, one gone, one moved up.
  assert.deepEqual(partsCompared(before, parts(['01-fire', 'f2'], ['02-home', 'h'])), { changed: ['01-fire'], gone: ['02-away'] });
  // Two parts with the same text are two parts: a third is new, and one of two can go.
  const twins = parts(['01-letter', 'l'], ['02-letter', 'l']);
  assert.deepEqual(partsCompared(twins, parts(['01-letter', 'l'], ['02-letter', 'l'], ['03-letter', 'l'])), { changed: ['03-letter'], gone: [] });
  assert.deepEqual(partsCompared(twins, parts(['01-letter', 'l'])), { changed: [], gone: ['02-letter'] });
});

test('the folder of a pass can be reached through a link', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'revision-pass-link-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, 'real'));
  try { await symlink(join(root, 'real'), join(root, 'link'), 'dir'); }
  catch (error) { if (process.platform === 'win32' && error.code === 'EPERM') return; throw error; }
  const service = { queryNarrativeGraph: async () => { throw new Error('the graph is read next'); } };
  const open = (...folder) => revisionPass(service, { step: 'open', graphHash: 'a'.repeat(64), folder: join(root, ...folder), requestId: 'pass', holder: 'writer' });
  await assert.rejects(open('link'), /the graph is read next/u);
  await assert.rejects(open('link', 'pass'), /the graph is read next/u);
  assert.deepEqual(await readdir(join(root, 'real')), ['pass']);
});

test('through the real server: without the add-on the tool is not offered and the saved work says nothing of revision passes', async (t) => {
  const { client, call } = await connect(t, '');
  assert.ok(!(await client.listTools()).tools.some((tool) => tool.name === 'life_revision_pass'));
  assert.doesNotMatch(client.getInstructions(), /Revision Pass|life_revision_pass/u, 'the instructions say nothing of it either');
  const { modelHash, graphHash } = await draft(call);
  const asked = await call('life_model_questions', { modelHash, graphHash, accessScopes: ['author'] });
  assert.ok(asked.holds.text, 'the text is counted');
  assert.equal(asked.holds.revision, undefined);
  assert.equal(asked.holds.counts.revisionPasses, undefined);
});

test('through the real server: a pass preserves submitted notes without certifying what the readers wrote', async (t) => {
  const { client, call, raw } = await connect(t, 'revision');
  assert.ok((await client.listTools()).tools.some((tool) => tool.name === 'life_revision_pass'));
  const folder = join(await mkdtemp(join(tmpdir(), 'revision-pass-')), 'pass');
  t.after(() => rm(dirname(folder), { recursive: true, force: true }));
  const { modelHash, graphHash, earlierGraphHash } = await draft(call);
  assert.match(client.getInstructions(), /\*\*Active here: Revision Pass\*\*/u, 'the instructions say the pass is here');
  assert.match(client.getInstructions(), /## Revision Pass\n- \*\*One pass on a whole draft, before you add to it:\*\* When a draft is whole and you are asked to continue, revise or improve it, call `life_revision_pass` with step `open`\./u);

  // Before any pass, the saved work says there has been none and names the tool.
  const before = await call('life_model_questions', { modelHash, graphHash, accessScopes: ['author'] });
  assert.match(before.holds.revision[0], /^No revision pass is recorded on this text\. When the draft is whole, life_revision_pass opens one/u);
  assert.deepEqual([before.holds.counts.revisionPasses, before.holds.counts.freshReaders], [0, 0]);

  // Steps out of order say what comes first.
  const early = await raw('life_revision_pass', { step: 'close', graphHash, folder, requestId: 'early', holder: 'writer' });
  assert.ok(early.isError);
  assert.match(JSON.stringify(early.content), /No revision pass is open in this folder: call step open first/u);

  // Open: one file for the readers, holding the whole text, and how to have it read.
  const opened = await call('life_revision_pass', { step: 'open', graphHash, folder, requestId: 'pass', holder: 'writer', readers: 2, about: 'a short story in two chapters' });
  assert.match(opened.passId, /^p[a-f0-9]{10}$/u);
  assert.equal(opened.modelHash, modelHash, 'the model is the one the graph is bound to');
  assert.equal(opened.parts, 2);
  const packet = await readFile(opened.readersFile, 'utf8');
  assert.ok(packet.includes('# The Letters\n\n## The Fire\n\nThe fire took the letters one by one.\n\nShe did not cry.\n\n## Away\n\nShe left by the kitchen door.'));
  assert.match(opened.readers, /^Start 2 fresh readers and give each only the file /u);
  assert.match(opened.readers, /Choose the strongest reader you can start, at least as strong as you are, since a weaker reader finds less/u);
  assert.match(opened.readers, /say which model each reader was/u);
  assert.match(opened.nextStep, /Never write a reader's notes yourself/u);
  assert.notEqual(opened.graphHash, graphHash, 'the opening is recorded in the graph');

  // Opening the same text again returns the same pass and records nothing twice.
  const again = await call('life_revision_pass', { step: 'open', graphHash, folder, requestId: 'pass-again', holder: 'writer', readers: 2, about: 'a short story in two chapters' });
  assert.deepEqual([again.passId, again.resumed, again.graphHash], [opened.passId, true, opened.graphHash]);
  // So does opening with the graph the opening itself returned, whatever else the call says: the hash changes with
  // every write, and one pass is open in a folder at a time.
  const onward = await call('life_revision_pass', { step: 'open', graphHash: opened.graphHash, folder, requestId: 'pass-onward', holder: 'writer', readers: 4, about: 'a story' });
  assert.deepEqual([onward.passId, onward.resumed, onward.graphHash, onward.readersFile], [opened.passId, true, opened.graphHash, opened.readersFile]);
  assert.match(onward.readers, /^Start 2 fresh readers /u, 'the readers asked for are those of the open pass');
  assert.equal(JSON.parse(await readFile(join(folder, 'life-revision-pass.json'), 'utf8')).passes.length, 1, 'no second pass was opened');
  const still = await call('life_model_questions', { modelHash, graphHash: opened.graphHash, accessScopes: ['author'] });
  assert.deepEqual([still.holds.counts.revisionPasses, still.holds.counts.revisionPassesOpen], [1, 1]);
  // A graph that does not hold the open pass is told where the pass is, at every step.
  const elsewhere = await raw('life_revision_pass', { step: 'open', graphHash: earlierGraphHash, folder, requestId: 'elsewhere', holder: 'writer' });
  assert.ok(elsewhere.isError);
  assert.match(JSON.stringify(elsewhere.content), new RegExp(`does not hold the revision pass that is open in this folder \\(${opened.passId}\\)\\. If this is the same work, go on from graph ${opened.graphHash}.*If it is another work, name another folder\\.`, 'u'));
  const stale = await raw('life_revision_pass', { step: 'notes', graphHash, folder, requestId: 'stale', holder: 'writer', notes: [{ reader: 'Reader 1', text: 'Notes.' }] });
  assert.ok(stale.isError);
  assert.match(JSON.stringify(stale.content), new RegExp(`does not hold the revision pass that is open in this folder.*go on from graph ${opened.graphHash}`, 'u'));

  // Closing before the notes are in says what is missing.
  const tooSoon = await raw('life_revision_pass', { step: 'close', graphHash: opened.graphHash, folder, requestId: 'soon', holder: 'writer' });
  assert.match(JSON.stringify(tooSoon.content), /This pass has not had step notes/u);

  // The caller supplies both the text and its attribution. The tool has no original to compare it with.
  const first = 'The fire is the best thing here.\n\n1. Chapter two is one sentence: "She left by the kitchen door". It tells and does not show.';
  const second = '  "She did not cry" and nothing after it: we never learn why not.\n';
  const noted = await call('life_revision_pass', { step: 'notes', graphHash: opened.graphHash, folder, requestId: 'pass', holder: 'writer',
    notes: [{ reader: 'Reader 1', model: 'a stronger model', text: first }, { reader: 'Reader 2', text: second }] });
  assert.equal(noted.readers, 2);
  assert.equal(noted.phase, 'model');
  const file = await readFile(noted.notesFile, 'utf8');
  assert.match(file, /2 reader reports submitted by writer\./u);
  assert.doesNotMatch(file, /word for word|read the whole text alone/u);
  assert.ok(file.includes(`## Reader 1 (a stronger model)\n\n${first}\n`) && file.includes(`## Reader 2\n\n${second}\n`));
  const reports = await call('life_understanding_read', { graphHash: noted.graphHash, accessScopes: ['author'],
    nodeIds: [1, 2].map(n => `revision-pass.${opened.passId}.reader-${n}`) });
  assert.deepEqual(reports.notes.map(note => note.text), [first, second]);
  assert.deepEqual(reports.notes.map(note => note.source.citation), [
    'Notes submitted by writer and attributed to Reader 1 (a stronger model).',
    'Notes submitted by writer and attributed to Reader 2.',
  ]);
  assert.match(noted.purpose, /^The purpose is exploration/u);
  assert.ok(Array.isArray(noted.worldHolds) && noted.worldHolds.length > 0, 'notes surfaces live workHolds lines');
  assert.ok(noted.simulationGaps && noted.simulationGaps.openQuestions > 0 && Array.isArray(noted.simulationGaps.topQuestions));
  assert.match(noted.task[0], /^Phase 1 — Deepen the world model first \(do not edit passages yet\)\./u);
  assert.match(noted.task[1], /life_model_questions lists \d+ open questions? now/u);
  assert.match(noted.nextStep, /step model \(before revising text\)/u);
  const read = await call('life_understanding_read', { graphHash: noted.graphHash, accessScopes: ['author'] });
  assert.ok(JSON.stringify(read).includes('revision-pass.'), 'the pass is in the graph the writer reads on return');
  const twice = await raw('life_revision_pass', { step: 'notes', graphHash: noted.graphHash, folder, requestId: 'pass-2', holder: 'writer', withoutReaders: 'none' });
  assert.match(JSON.stringify(twice.content), /This pass already holds its readers' notes/u);

  // Closing before step model is refused, and calling step model without changing the model (and no explicit reason) is refused!
  const closeBeforeModel = await raw('life_revision_pass', { step: 'close', graphHash: noted.graphHash, folder, requestId: 'close-early', holder: 'writer' });
  assert.equal(closeBeforeModel.isError, true);
  assert.match(JSON.stringify(closeBeforeModel.content), /This pass has not had step model/u);
  const unchangedRefused = await raw('life_revision_pass', { step: 'model', graphHash: noted.graphHash, folder, requestId: 'model-unchanged', holder: 'writer' });
  assert.equal(unchangedRefused.isError, true);
  assert.match(JSON.stringify(unchangedRefused.content), /still bound to the opening model/u);

  // While it is open, the saved work says so.
  const during = await call('life_model_questions', { modelHash, graphHash: noted.graphHash, accessScopes: ['author'] });
  assert.match(during.holds.revision[0], /^1 revision pass recorded on this text, 0 closed, 2 reader reports submitted\. One is open: go on with life_revision_pass\.$/u);

  // Phase 1: deepen the model first (a value over time + revised Event), rebind, then call step model.
  const deeper = await call('life_events_record', { requestId: 'deeper-event', previousModelHash: modelHash, holder: 'writer',
    events: [{ id: 'event.leaves', label: 'She leaves home with the ashes on her sleeve', start: 1836, end: 1837, people: [{ id: 'ada' }], moves: [{ process: 'ada.trust', before: 2, after: 1 }] }] });
  const rebound = await call('life_narrative_rebind', { requestId: 'rebind', graphHash: noted.graphHash, modelHash: deeper.modelHash, accessScopes: ['author'], reason: 'The model was deepened in the revision pass.' });
  const modeled = await call('life_revision_pass', { step: 'model', graphHash: rebound.graphHash, folder, requestId: 'pass', holder: 'writer' });
  assert.equal(modeled.phase, 'text');
  assert.equal(modeled.modelHash, deeper.modelHash);
  assert.ok(modeled.revisionCheck && modeled.revisionCheck.affectedPassages.some((p) => p.nodeId === 'ch2.p1'), `expected ch2.p1 flagged by revisionCheck: ${JSON.stringify(modeled.revisionCheck)}`);
  assert.match(modeled.task[0], /^Phase 2 — Now revise the text from the deepened world model and the readers' notes/u);
  assert.ok(modeled.task.some((line) => line === 'Where a reader\'s note conflicts with the revised model, the model decides. Record that it did, and which note.'));
  assert.ok(modeled.task.some((line) => /read the passages on either side of it/u.test(line)));

  // Phase 2: now edit the flagged passage from the deepened model, then close.
  const edited = await call('life_narrative_edit', { requestId: 'edit', graphHash: modeled.graphHash, reason: 'Show the leaving.', author: 'writer', accessScopes: ['author'],
    operations: [{ kind: 'replace_text', nodeId: 'ch2.p1', expectedText: 'She left by the kitchen door.', text: 'She left by the kitchen door, with the ash still on her sleeve.', renders: ['event.leaves'] }] });

  // Close: counts of what changed, nothing judged, and the pass is one pass.
  const closed = await call('life_revision_pass', { step: 'close', graphHash: edited.graphHash, folder, requestId: 'pass', holder: 'writer' });
  assert.deepEqual(closed.partsChanged, ['02-away']);
  assert.equal(closed.partsUnchanged, 1);
  assert.match(closed.words, /^words: \d+ then, \d+ now$/u);
  assert.ok(closed.model.some((line) => /^values: \d+ then, \d+ now$/u.test(line)), closed.model.join(' | '));
  assert.equal(closed.modelHash, deeper.modelHash);
  assert.equal(closed.modelUnchanged, undefined);
  assert.equal(closed.readers, '2 reader reports submitted.');
  assert.equal(closed.about, 'These are counts of what changed. Nobody has judged whether the text is better.');
  assert.match(closed.done, /It was one pass: open another only when the person you work for asks for one\.$/u);
  assert.match(closed.nextStep, new RegExp(`life_revision_check with fromModelHash ${modelHash} and toModelHash ${deeper.modelHash}`, 'u'));
  const after = await call('life_model_questions', { modelHash: deeper.modelHash, graphHash: closed.graphHash, accessScopes: ['author'] });
  assert.equal(after.holds.revision[0], '1 revision pass recorded on this text, 1 closed, 2 reader reports submitted.');
  assert.deepEqual([after.holds.counts.revisionPasses, after.holds.counts.revisionPassesOpen, after.holds.counts.freshReaders], [1, 0, 2]);
  assert.deepEqual((await readdir(folder)).sort(), ['life-revision-pass.json', `revision-pass-${opened.passId}-notes.md`, `revision-pass-${opened.passId}-readers.md`]);
  const record = JSON.parse(await readFile(join(folder, 'life-revision-pass.json'), 'utf8'));
  assert.deepEqual([record.passes.length, record.passes[0].notes.readers.map((reader) => reader.model ?? null), Boolean(record.passes[0].closed)], [1, ['a stronger model', null], true]);

  // The readers' notes do not enter the rendered text.
  const rendered = await call('life_narrative_render', { graphHash: closed.graphHash, rootIds: ['book'], accessScopes: ['author'] });
  assert.ok(!rendered.text.includes('The fire is the best thing here'));

  // A further pass is not refused: the tool says how many were closed and leaves the call to the caller.
  const further = await call('life_revision_pass', { step: 'open', graphHash: closed.graphHash, folder, requestId: 'pass-b', holder: 'writer' });
  assert.equal(further.earlierPasses, '1 revision pass already closed on this text.');
  assert.notEqual(further.passId, opened.passId);
});

test('in a story, step model waits for the people by the coverage report\'s count, and no reason stands in for them', () => {
  assert.deepEqual([peopleStanding(lifeModel()).people, peopleStanding(lifeModel()).incomplete.length], [1, 1]);
  assert.deepEqual([peopleStanding(completeLife(lifeModel())).people, peopleStanding(completeLife(lifeModel())).incomplete.length], [1, 0]);
  const lacking = ['Ada (no kin)', 'William (no Cuts for what they want)', 'Hester (no process of their own)', 'Ivory (no body)'];
  const wait = peopleWait({ story: true, people: { count: 16, lacking: 14 }, lacking });
  assert.match(wait, /^Step model waits for the people: 14 of 16 still lack the least a life needs\. Give each of them the nine slow processes with values across the life, a process of their own, Events that move them, and Cuts read across the life for /u);
  assert.ok(wait.includes('Among them: Ada (no kin); William (no Cuts for what they want); Hester (no process of their own). The coverage report in each reply names who lacks what.') && !wait.includes('Ivory'));
  assert.ok(wait.endsWith('Then rebind the graph with life_narrative_rebind and call step model again.'));
  assert.ok(peopleWait({ story: true, people: { count: 16, lacking: 1 }, lacking, reasonGiven: true }).endsWith('A reason to leave the model as it is does not stand in for them.'));
  // When every person has the least, and outside a story, nothing waits.
  assert.equal(peopleWait({ story: true, people: { count: 16, lacking: 0 } }), null);
  assert.equal(peopleWait({ story: true, people: { count: 0, lacking: 0 } }), null);
  assert.equal(peopleWait({ story: false, people: { count: 16, lacking: 16 }, lacking }), null);
  assert.match(revisionPassDescription, /waits in a story until every person has the least a life needs/u);
});

test('through the real server: the same draft passes step model outside a story with a changed model, and in a story waits until its people have the least a life needs', async (t) => {
  const temporary = await mkdtemp(join(tmpdir(), 'revision-people-'));
  t.after(() => rm(temporary, { recursive: true, force: true }));
  const store = join(temporary, 'store.sqlite');
  const human = (id, start, end) => ({ ...personOf(id, start, end), continuity_criterion: 'one continuous human life' });
  const humans = { ...peopleChange, upsert: { ...peopleChange.upsert, referents: [human('ada', 1810, 1860), human('mother', 1800, 1850)] } };
  const deepen = (call, requestId, previousModelHash, after) => call('life_events_record', { requestId, previousModelHash, holder: 'writer',
    events: [{ id: 'event.leaves', label: 'She leaves home with the ashes on her sleeve', start: 1836, end: 1837, people: [{ id: 'ada' }], moves: [{ process: 'ada.trust', before: 2, after }] }] });
  // Outside a story the people check names who lacks what and holds nothing: a changed model passes.
  const plain = await connect(t, 'revision', store);
  const { modelHash, graphHash } = await draft(plain.call, humans);
  const first = await plain.call('life_revision_pass', { step: 'open', graphHash, folder: join(temporary, 'plain'), requestId: 'plain', holder: 'writer' });
  const firstNotes = await plain.call('life_revision_pass', { step: 'notes', graphHash: first.graphHash, folder: join(temporary, 'plain'), requestId: 'plain', holder: 'writer', withoutReaders: 'No reader can be started in a test.' });
  assert.equal(firstNotes.simulationGaps.peopleLacking, '2 of 2');
  assert.ok(!firstNotes.task.some((line) => line.startsWith('In a story, step model waits')));
  const one = await deepen(plain.call, 'deeper-plain', modelHash, 1);
  const boundOne = await plain.call('life_narrative_rebind', { requestId: 'rebind-plain', graphHash: firstNotes.graphHash, modelHash: one.modelHash, accessScopes: ['author'], reason: 'Deepened.' });
  assert.equal((await plain.call('life_revision_pass', { step: 'model', graphHash: boundOne.graphHash, folder: join(temporary, 'plain'), requestId: 'plain', holder: 'writer' })).phase, 'text');
  await plain.client.close();

  // In a story, on the same store: the notes step says so ahead of time, and step model is refused with the model
  // unchanged, with a reason to leave it unchanged, and with a model changed by one value.
  const story = await connect(t, 'storytelling,revision', store);
  const folder = join(temporary, 'story');
  const opened = await story.call('life_revision_pass', { step: 'open', graphHash: boundOne.graphHash, folder, requestId: 'story', holder: 'writer' });
  const noted = await story.call('life_revision_pass', { step: 'notes', graphHash: opened.graphHash, folder, requestId: 'story', holder: 'writer', withoutReaders: 'No reader can be started in a test.' });
  assert.equal(noted.simulationGaps.peopleLacking, '2 of 2');
  assert.match(noted.task[1], /^In a story, step model waits until every person has the least a life needs: 2 of 2 lack it now\. Give each of them the nine slow processes/u);
  const refused = async (args) => {
    const result = await story.raw('life_revision_pass', { step: 'model', folder, holder: 'writer', ...args });
    assert.equal(result.isError, true, JSON.stringify(result.content).slice(0, 300));
    return JSON.stringify(result.content);
  };
  assert.match(await refused({ graphHash: noted.graphHash, requestId: 'unchanged' }), /Step model waits for the people: 2 of 2 still lack the least a life needs\. .*Among them: ada \(no body, kin, /u);
  assert.match(await refused({ graphHash: noted.graphHash, requestId: 'reason', modelUnchangedReason: 'The world needed nothing.' }), /A reason to leave the model as it is does not stand in for them\./u);
  const two = await deepen(story.call, 'deeper-story', one.modelHash, 0);
  const boundTwo = await story.call('life_narrative_rebind', { requestId: 'rebind-story', graphHash: noted.graphHash, modelHash: two.modelHash, accessScopes: ['author'], reason: 'One value moved.' });
  assert.match(await refused({ graphHash: boundTwo.graphHash, requestId: 'one-value' }), /Step model waits for the people: 2 of 2 still lack/u);
  const record = JSON.parse(await readFile(join(folder, 'life-revision-pass.json'), 'utf8'));
  assert.ok(!record.passes[0].modelPhase, 'the pass is still before its model step');
});

test('through the real server: with no way to start a reader the pass says so in its record and goes on from the model alone', async (t) => {
  const { call } = await connect(t, 'revision');
  const folder = join(await mkdtemp(join(tmpdir(), 'revision-pass-')), 'pass');
  t.after(() => rm(dirname(folder), { recursive: true, force: true }));
  const { modelHash, graphHash } = await draft(call);
  const opened = await call('life_revision_pass', { step: 'open', graphHash, folder, requestId: 'pass', holder: 'writer', kind: 'exposition' });
  const noted = await call('life_revision_pass', { step: 'notes', graphHash: opened.graphHash, folder, requestId: 'pass', holder: 'writer', withoutReaders: 'This harness starts no other instance.' });
  assert.equal(noted.readers, 0);
  assert.equal(noted.notesFile, undefined);
  assert.match(noted.withoutReaders, /^Recorded the reason for proceeding without readers\./u);
  assert.equal(noted.phase, 'model');
  assert.match(noted.task[0], /in what the text is about, the underlying mechanisms, actors, constraints, and evidence its claims rest on/u);
  const modeled = await call('life_revision_pass', { step: 'model', graphHash: noted.graphHash, folder, requestId: 'pass', holder: 'writer', modelUnchangedReason: 'Copy-only exposition pass: model checked and no missing mechanism found.' });
  assert.equal(modeled.phase, 'text');
  assert.match(modeled.modelUnchanged, /Copy-only exposition pass/u);
  assert.match(modeled.task[0], /^Phase 2 — Now revise the text from the current model/u);
  const closed = await call('life_revision_pass', { step: 'close', graphHash: modeled.graphHash, folder, requestId: 'pass', holder: 'writer' });
  assert.equal(closed.readers, 'No reader reports submitted.');
  assert.deepEqual(closed.partsChanged, []);
  assert.match(closed.modelUnchanged, /the world beneath the text was not deepened in this pass/u);
  const after = await call('life_model_questions', { modelHash, graphHash: closed.graphHash, accessScopes: ['author'] });
  assert.equal(after.holds.revision[0], '1 revision pass recorded on this text, 1 closed, 0 reader reports submitted.');
});

test('through the real server (in any mode): three consecutive text edits without a model change surface simulationCheck, and advancing the model clears it', async (t) => {
  const { call } = await connect(t, '');
  const { modelHash, graphHash } = await draft(call);
  let head = graphHash;
  const e1 = await call('life_narrative_edit', { requestId: 'ed-1', graphHash: head, reason: 'Wording 1.', author: 'writer', accessScopes: ['author'],
    operations: [{ kind: 'replace_text', nodeId: 'ch2.p1', expectedText: 'She left by the kitchen door.', text: 'She went out by the kitchen door.' }] });
  assert.equal(e1.simulationCheck, undefined);
  const e2 = await call('life_narrative_edit', { requestId: 'ed-2', graphHash: e1.graphHash, reason: 'Wording 2.', author: 'writer', accessScopes: ['author'],
    operations: [{ kind: 'replace_text', nodeId: 'ch2.p1', expectedText: 'She went out by the kitchen door.', text: 'She slipped out by the kitchen door.' }] });
  assert.equal(e2.simulationCheck, undefined);
  const e3 = await call('life_narrative_edit', { requestId: 'ed-3', graphHash: e2.graphHash, reason: 'Wording 3.', author: 'writer', accessScopes: ['author'],
    operations: [{ kind: 'replace_text', nodeId: 'ch2.p1', expectedText: 'She slipped out by the kitchen door.', text: 'She walked out by the kitchen door.' }] });
  assert.ok(e3.simulationCheck && e3.simulationCheck.editsWithoutModelChange === 3 && e3.simulationCheck.openSimulationQuestions > 0, JSON.stringify(e3.simulationCheck));
  assert.match(e3.simulationCheck.note, /deepen the world model first, rebind with life_narrative_rebind, and run life_revision_check/u);
  // Advancing the model and rebinding resets the streak.
  const deeper = await call('life_values_record', { requestId: 'deep-reset', previousModelHash: modelHash, holder: 'writer', reason: 'Trust drops.',
    values: [{ processId: 'ada.trust', points: [{ time: 1837, value: 1, tag: 'sketch' }] }] });
  const rebound = await call('life_narrative_rebind', { requestId: 'rebind-reset', graphHash: e3.graphHash, modelHash: deeper.modelHash, accessScopes: ['author'], reason: 'Rebind after model change.' });
  const e4 = await call('life_narrative_edit', { requestId: 'ed-4', graphHash: rebound.graphHash, reason: 'Reflect model change.', author: 'writer', accessScopes: ['author'],
    operations: [{ kind: 'replace_text', nodeId: 'ch2.p1', expectedText: 'She walked out by the kitchen door.', text: 'She left by the kitchen door without looking back.' }] });
  assert.equal(e4.simulationCheck, undefined, 'model update reset consecutive text-only edit streak');
  // It is said once in a stretch: at the third edit, and not at the fourth or fifth.
  const edit = (requestId, from, expectedText, text) => call('life_narrative_edit', { requestId, graphHash: from, reason: 'Wording.', author: 'writer', accessScopes: ['author'],
    operations: [{ kind: 'replace_text', nodeId: 'ch2.p1', expectedText, text }] });
  const e5 = await edit('ed-5', e4.graphHash, 'She left by the kitchen door without looking back.', 'She left by the kitchen door and did not look back.');
  const e6 = await edit('ed-6', e5.graphHash, 'She left by the kitchen door and did not look back.', 'She left by the kitchen door. She did not look back.');
  assert.deepEqual([e5.simulationCheck, e6.simulationCheck?.editsWithoutModelChange], [undefined, 3], 'the third edit after the model change says it again');
  assert.match(e6.simulationCheck.note, /This is said once: it comes again only after the model has changed\.$/u);
  const e7 = await edit('ed-7', e6.graphHash, 'She left by the kitchen door. She did not look back.', 'She left by the kitchen door. She never looked back.');
  const e8 = await edit('ed-8', e7.graphHash, 'She left by the kitchen door. She never looked back.', 'She left by the kitchen door and never looked back.');
  assert.deepEqual([e7.simulationCheck, e8.simulationCheck], [undefined, undefined], 'the fourth and fifth edits of the stretch say nothing');
  // A passage that carries a change to the model starts the count again, as any other write to the model does.
  const moved = await call('life_passage_write', { requestId: 'pw-reset', graphHash: e8.graphHash, holder: 'writer', accessScopes: ['author'], part: { id: 'ch2' },
    passages: [{ id: 'ch2.p2', text: 'On the road she counted what she still believed.', tells: ['event.leaves'], changes: [{ process: 'ada.trust', after: 0.5 }] }] });
  assert.ok(moved.recorded?.changes >= 1, JSON.stringify(moved));
  const e9 = await edit('ed-9', moved.graphHash, 'She left by the kitchen door and never looked back.', 'She left by the kitchen door.');
  const e10 = await edit('ed-10', e9.graphHash, 'She left by the kitchen door.', 'She left by the back door.');
  const e11 = await edit('ed-11', e10.graphHash, 'She left by the back door.', 'She left by the kitchen door.');
  assert.deepEqual([e9.simulationCheck, e10.simulationCheck, e11.simulationCheck?.editsWithoutModelChange], [undefined, undefined, 3], 'the passage write reset the count');
});
