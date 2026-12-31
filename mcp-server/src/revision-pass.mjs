// A simulation-first revision pass: fresh readers read a whole draft, the world model beneath it is deepened first
// (and checked against the graph with life_revision_check), and only then is the text revised from both.
//
// Why it is here. In any mode (story, exposition, history, forecast), a finished draft pulls: if readers' prose notes
// arrive in the same step as text editing, the model stops being where the work is thought and turns into a ledger of
// prose edits. Putting the pass in four steps (open -> notes -> model -> close) enforces the simulation-first order:
// notes returns only the model-deepening task with the live open simulation gaps. For a changed model, model runs
// life_revision_check so the changed simulation can guide revision. Otherwise it records a modelUnchangedReason.
// close counts both the model and text deltas.
//
// In a story the model step waits for the people as well. A change of one value is a changed model, and a first draft
// is thinnest in the lives beneath it: where nobody's wants, outlook, fears and feelings are followed past the page
// they first appear on, the text goes thin in the same places. So step model is refused while any person lacks the
// least a life needs (people-check.mjs), by the coverage report's own count, and no reason stands in for it.
//
// What the tool cannot do is start a reader. A reader is another instance, another model or a person, started with
// whatever the caller's harness offers. We can record who submitted the notes and whom they credit, but have no
// independent copy of the reader's reply. Where there is none, the caller records why and works from the model alone.
//
// Closing a pass asks the caller to open another only on request.
import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import * as z from 'zod/v4';
import { recordUnderstanding } from './construction-record.mjs';
import { peopleStanding } from './coverage.mjs';
import { questionModel, readOpenQuestions, storyProfile } from './model-questions.mjs';
import { narrativeFiles, saveFolder, whatIsAt } from './narrative-save.mjs';
import { LEAST_A_LIFE_NEEDS, personGapText } from './people-check.mjs';
import { checkRevision } from './revision-check.mjs';
import { workHolds } from './work-holds.mjs';
import { areasReview, dueLines, planLines, roundStart, sentence } from './areas.mjs';
import { countProseWords } from '../viewer/public/story-time.js';
import { textStart } from './paging.mjs';

export const REVISION_PASS_SCHEMA = 'meaning-model-revision-pass/v1';
const RECORD = 'life-revision-pass.json';
// The pass is recorded in the graph as notes named revision-pass.<id>, .reader-<n>, .no-reader, .model and .closed;
// the count of what a saved work holds (work-holds.mjs) reads those names.
const sha = (text) => createHash('sha256').update(text, 'utf8').digest('hex');
const hash = z.string().regex(/^[a-f0-9]{64}$/u);
const id = z.string().trim().min(1).max(256);
const count = (value) => Number(value).toLocaleString('en-US');
const plural = (value, one, many = `${one}s`) => `${count(value)} ${value === 1 ? one : many}`;

export const revisionPassSchema = z.object({
  step: z.enum(['open', 'notes', 'model', 'close']).describe('open: prepare what fresh readers get. notes: hand in what they wrote and receive the model-deepening task (do not edit text yet). model: after deepening the world model and rebinding, verify the simulation delta and run life_revision_check before revising text. close: after revising the text from the deepened model, count what changed and end the pass.'),
  graphHash: hash.describe('The graph as it stands now. Each step returns the graph hash to use next.'),
  folder: saveFolder.describe('An absolute path to a folder on the computer the server runs on, created when its parent exists. The readers\' file and their notes are written here; use the same folder in every step.'),
  requestId: id,
  holder: id.describe('Who is revising: the holder the pass and its notes are recorded under.'),
  accessScopes: z.array(id).min(1).max(64).default(['author']),
  readers: z.number().int().min(1).max(5).default(3).describe('open: how many fresh readers to ask.'),
  kind: z.enum(['story', 'exposition']).default('story').describe('open: what kind of text it is, which decides what the readers are asked to look at.'),
  about: z.string().trim().min(3).max(400).optional().describe('open: one line telling a reader what the text is, for example "a novel in twelve chapters, an alternate history set in the 1840s". Say nothing of how it was made.'),
  notes: z.array(z.object({
    reader: id.describe('A label for this reader, for example "Reader 1".'),
    model: z.string().trim().min(1).max(200).optional().describe('Which model the reader was, or "a person".'),
    text: z.string().min(1).max(64_000).refine((text) => text.trim().length > 0, 'Notes must not be blank.').describe('The reader\'s notes, word for word.'),
  }).strict()).max(5).default([]).describe('notes: what each fresh reader wrote.'),
  withoutReaders: z.string().trim().min(3).max(600).optional().describe('notes: when no fresh reader could be started, why. The pass records the reason and goes on from the model alone.'),
  modelUnchangedReason: z.string().trim().min(5).max(600).optional().describe('model: only when the world beneath the text genuinely needed no revision in this pass; recorded explicitly in the graph.'),
}).strict().superRefine((input, context) => {
  if (input.step === 'notes') {
    if (!input.notes.length && !input.withoutReaders) context.addIssue({ code: 'custom', path: ['notes'], message: 'Give each reader\'s notes word for word, or say in withoutReaders why no fresh reader could be started.' });
    if (input.notes.length && input.withoutReaders) context.addIssue({ code: 'custom', path: ['withoutReaders'], message: 'Give notes or withoutReaders, not both.' });
    const labels = input.notes.map((note) => note.reader);
    if (new Set(labels).size !== labels.length) context.addIssue({ code: 'custom', path: ['notes'], message: 'Each reader needs a label of their own.' });
  }
  if (input.step !== 'model' && input.modelUnchangedReason) {
    context.addIssue({ code: 'custom', path: ['modelUnchangedReason'], message: 'modelUnchangedReason belongs only on step model.' });
  }
});

const LOOK_AT = {
  story: 'where the world, characters\' lives, motives, or consequences feel thin, convenient, or unmotivated; the sentences, the narrative voice, the dialogue (can the speakers be told apart without tags?), scenes against summary, the characters\' inner lives, how the time and place are conveyed, clarity, structure and pacing, and the ending',
  exposition: 'where the underlying causes, mechanisms, actors, or counter-evidence feel thin or assumed; the sentences, the order of the argument, whether each claim is supported where it is made, what a reader new to the subject would not follow, repetition, structure and length, and the ending',
};
const WORLD = {
  story: 'in the world the text passes through, the forces, institutions, money, law, machines, ideas, and lives it has not yet simulated over time',
  exposition: 'in what the text is about, the underlying mechanisms, actors, constraints, and evidence its claims rest on and have not yet simulated over time',
};

// What a reader is given: the whole text between two short instructions, and nothing else. The fourth request catches
// self-contradictions; fresh readers are never capped in length so they can quote every concrete discrepancy they find.
export function readerPacket({ text, kind = 'story', about = null }) {
  return [
    `You are asked to read one complete text and write notes for its author, who will revise it.${about ? ` It is ${about.replace(/[.\s]+$/u, '')}.` : ''} This file is all you have. Read the whole text before you write anything.`,
    '', 'THE TEXT BEGINS', '', text.replace(/\s+$/u, ''), '', 'THE TEXT ENDS', '',
    'Write your notes as an experienced editor would. Judge the writing and the depth of the world behind it. Give:',
    '1. What works best, briefly, so that the revision keeps it.',
    `2. The ten most important problems, in order of importance. For each: where it is (the part or chapter), a quote of a few words that shows it, what is wrong, and what to do instead. Look at ${LOOK_AT[kind]}.`,
    '3. Any part that most needs rewriting, and why.',
    '4. Every place where the text disagrees with itself: two statements that cannot both be true (a sum, a date, a weekday, an age, a count, who is where or who knows what), and anything told as new that an earlier passage has already told. Quote both places.',
    'Be direct. Name problems and directions. Do not rewrite passages yourself.', '',
  ].join('\n');
}

async function readRecord(folder) {
  try {
    const record = JSON.parse(await readFile(join(folder, RECORD), 'utf8'));
    return record?.schema === REVISION_PASS_SCHEMA && Array.isArray(record.passes) ? record : { schema: REVISION_PASS_SCHEMA, passes: [] };
  } catch { return { schema: REVISION_PASS_SCHEMA, passes: [] }; }
}
async function writeText(path, body) { await writeFile(`${path}.saving`, body, { mode: 0o644 }); await rename(`${path}.saving`, path); }
const writeRecord = (folder, record) => writeText(join(folder, RECORD), `${JSON.stringify(record, null, 1)}\n`);
async function ensureFolder(folder) {
  const there = await whatIsAt(folder);
  if (there && !there.isDirectory()) throw new Error(`${folder} is a file, not a folder: name a folder for the revision pass.`);
  if (there) return;
  const parent = await whatIsAt(dirname(folder));
  if (!parent?.isDirectory()) throw new Error(`${folder} cannot be created, since ${dirname(folder)} is not a folder: name a folder whose parent exists.`);
  await mkdir(folder);
}

// The work as it stands, in counts: the text by part, what the model holds, and its top open simulation questions.
async function standing(service, { graphHash, accessScopes }) {
  const scopes = [...new Set(accessScopes)].sort();
  const view = await service.queryNarrativeGraph({ graphHash, expectedGraphHash: graphHash, mode: 'full', includeContent: true, accessScopes: scopes });
  const modelHash = view.graph?.source?.model_hash ?? view.graph?.source_snapshot?.model_hash ?? view.source_snapshot?.model_hash ?? null;
  if (!modelHash) throw new Error('This graph is bound to no model, so there is nothing beneath the text to deepen: bind it with life_narrative_rebind first.');
  const wholes = await narrativeFiles(service, { graphHash, accessScopes: scopes, parts: false });
  if (!wholes.length) throw new Error('The graph renders no text to revise: write passages with life_passage_write first.');
  const wholeIds = new Set(wholes.map((file) => file.nodeId));
  const parts = (await narrativeFiles(service, { graphHash, accessScopes: scopes, parts: true })).filter((file) => !wholeIds.has(file.nodeId))
    .map((file) => ({ part: file.file.replace(/\.md$/u, ''), words: countProseWords(file.text), sha256: sha(file.text) }));
  const text = wholes.map((file) => file.text.replace(/\s+$/u, '')).join('\n\n');
  const { model } = await service.inspectModel({ modelHash, includeDefinition: true });
  const scoped = questionModel(model, scopes);
  const holds = workHolds(scoped, view);
  const held = holds?.counts ?? {};
  const open = await readOpenQuestions(service, { modelHash, model, graphHash, accessScopes: scopes, limit: 8, withJumps: false });
  // The people as the coverage report counts them in every reply, so the count step model waits on is the one shown.
  const everyone = peopleStanding(model);
  const peopleIncomplete = everyone.incomplete.slice(0, 8).map(personGapText);
  const sparseProcesses = (held.processesWithNoValue ?? 0) + (held.processesWithOneOrTwoValues ?? 0);
  const modelCounts = {
    ...Object.fromEntries(['people', 'processes', 'values', 'events', 'draws', 'dependencies', 'concepts', 'laws', 'thoughts']
      .filter((key) => Number.isFinite(held[key])).map((key) => [key, held[key]])),
    ...(Number.isFinite(held.processes) ? { sparseProcesses } : {}),
  };
  // The review of areas (areas.mjs): what has not been looked at in this round, and what an earlier round left for it.
  const review = areasReview(scoped, { view, round: roundStart(model) });
  // `plan` is what an earlier round left, due in this one; `left` is everything left for a later round, this round's too.
  const areas = { open: [...review.unanswered, ...review.earlier].map((area) => ({ candidate: area.candidate, title: area.title })), plan: dueLines(review), left: planLines(scoped) };
  const top = (open.questions ?? []).slice(0, 6).map((item) => ({
    kind: item.kind,
    ...(item.subject ? { subject: item.subject } : {}),
    question: textStart(String(item.question ?? ''), 260),
    ...(item.tool ? { tool: item.tool } : {}),
  }));
  return { scopes, view, modelHash, rootId: wholes[0].nodeId, text, words: countProseWords(text), parts,
    model: modelCounts,
    worldHolds: holds?.world ?? [],
    peopleIncomplete,
    people: { count: everyone.people, lacking: everyone.incomplete.length },
    areas,
    open: { total: open.total ?? 0, counts: { ...(open.counts ?? {}) }, top } };
}

const kindsText = (counts) => Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([kind, n]) => `${kind} ${count(n)}`).join(', ');
const line = (key, a, b) => `${key}: ${count(a ?? 0)} then, ${count(b ?? 0)} now`;
const modelDeltaLines = (before, now) => [...new Set([...Object.keys(before), ...Object.keys(now)])].map((key) => line(key, before[key], now[key]));

// A pass is known by the note its opening left in the graph. A graph without that note is from before the pass was
// opened, was read with other access scopes, or belongs to another work: the caller is told where the pass is.
const holdsPass = (view, pass) => view.nodes.some((node) => node.id === `revision-pass.${pass.passId}`);
const notInGraph = (pass) => new Error(`The graph you gave does not hold the revision pass that is open in this folder (${pass.passId}). If this is the same work, go on from graph ${pass.graphHash}, which the pass returned last, or from a later one, with the accessScopes the pass was opened with. If it is another work, name another folder.`);
const howToRead = (readers, file) => `Start ${plural(readers, 'fresh reader')} and give each only the file ${file}. A fresh reader is another instance, another model or a person that has seen nothing of this work: not the model, the graph, your notes or this conversation. Each reads alone, with no tools beyond reading that file. Use whatever your harness offers for starting one. Choose the strongest reader you can start, at least as strong as you are, since a weaker reader finds less; a model other than your own reads differently from you, so use one where you can. Take back each reader's notes word for word, and say which model each reader was.`;
// In a story, what step model waits for from the people, or null: every person with the least a life needs.
export function peopleWait({ story = storyProfile(), people, lacking = [], reasonGiven = false }) {
  if (!story || !people?.lacking) return null;
  return `Step model waits for the people: ${count(people.lacking)} of ${count(people.count)} still lack the least a life needs. `
    + `Give each of them ${LEAST_A_LIFE_NEEDS}. ${lacking.length ? `Among them: ${lacking.slice(0, 3).join('; ')}. ` : ''}The coverage report in each reply names who lacks what. `
    + `Then rebind the graph with life_narrative_rebind and call step model again.${reasonGiven ? ' A reason to leave the model as it is does not stand in for them.' : ''}`;
}
const peopleTask = (now) => (storyProfile() && now.people.lacking
  ? [`In a story, step model waits until every person has the least a life needs: ${count(now.people.lacking)} of ${count(now.people.count)} lack it now. Give each of them ${LEAST_A_LIFE_NEEDS}. The coverage report in each reply names who lacks what.`]
  : []);
// What step model waits for from the review of areas, in every mode, or null: every area looked at in this round.
const AREAS_HOW = 'For each: read what the model holds of it (life_model_questions returns the review whole), look, add to the model what you can, and write down what you found and what you leave for a later round (life_breadth_record, candidate area:<key>; not_modeled with the reason is an answer).';
export function areasWait({ areas }) {
  if (!areas?.open?.length) return null;
  return `Step model waits for the review of areas: ${plural(areas.open.length, 'area has', 'areas have')} not been looked at in this round (${areas.open.map((area) => `${area.title}, ${area.candidate}`).join('; ')}). `
    + `${areas.plan.length ? `An earlier round left these for a later one, and they are due now: ${sentence(areas.plan.join(' | '))} ` : ''}${AREAS_HOW} Then rebind the graph with life_narrative_rebind and call step model again.`;
}
const areasTask = (now) => (now.areas.open.length || now.areas.plan.length
  ? [`A round starts with the review of areas, where the whole model is weak: ${now.areas.open.length ? `${plural(now.areas.open.length, 'area has', 'areas have')} not been looked at in this round (${now.areas.open.map((area) => area.title).join('; ')})` : 'every area has been looked at in this round'}. `
    + `${now.areas.plan.length ? `Left for a later round, and due now: ${sentence(now.areas.plan.join(' | '))} ` : ''}${AREAS_HOW} Step model waits for it.`]
  : []);
const NEXT_NOTES = 'Then call life_revision_pass with step notes and each reader\'s notes word for word. If you cannot start a fresh reader here, call step notes with withoutReaders saying why. The pass records the reason and goes on from the model alone. Never write a reader\'s notes yourself.';

// What life_revision_check found, in short: the first records of each kind, and the number of all of them.
export function checkSummary(checked) {
  const all = (...kinds) => kinds.reduce((sum, kind) => sum + (checked.counts?.[kind] ?? 0), 0);
  return {
    toCheck: checked.toCheck ?? 0,
    changed: {
      events: all('rewritten', 'retimed', 'relocated', 'participantsChanged', 'removedEvents', 'stateChanged'),
      cuts: all('reweighted', 'redefined', 'withdrawn', 'removedCuts', 'moved'),
      processes: all('processStates', 'accounts'),
      valueSeries: all('valueSeries'),
    },
    affected: { passages: all('passages'), notes: all('notes'), draws: all('draws'), laterEvents: all('later') },
    affectedPassages: (checked.passages ?? []).slice(0, 20),
    affectedNotes: (checked.notes ?? []).slice(0, 12),
    affectedDraws: (checked.draws ?? []).slice(0, 10),
    affectedLaterEvents: (checked.later ?? []).slice(0, 10),
    nextStep: checked.nextStep,
  };
}

// Where the text revision starts: the records just listed, and how many there are when the lists stop short.
export function flaggedLine(checked, fromModelHash) {
  const { passages, notes } = checked.affected; const [shown, shownNotes] = [checked.affectedPassages.length, checked.affectedNotes.length];
  const first = (some, all, word) => (some < all ? `first ${count(some)} of ${plural(all, word)}` : plural(all, word));
  const cut = shown < passages || shownNotes < notes;
  return `Start with the ${first(shown, passages, 'passage')} and ${shownNotes < notes ? 'the ' : ''}${first(shownNotes, notes, 'note')} that life_revision_check flagged from your model changes.${cut ? ` life_revision_check with fromModelHash ${fromModelHash} and limit 200 lists more of them.` : ''}`;
}

async function open(service, input, folder, record) {
  const now = await standing(service, input);
  const active = record.passes.find((pass) => !pass.closed);
  if (active) {
    const here = holdsPass(now.view, active);
    if (!here && input.graphHash !== active.opened.graphHash) throw notInGraph(active);
    const file = join(folder, active.opened.readersFile);
    const nextStep = active.modelPhase
      ? 'The model revision phase is recorded. Revise the text from the deepened model and revisionCheck findings, then call step close.'
      : active.notes
        ? 'The readers\' notes are in. Deepen the world model first, rebind with life_narrative_rebind, and call step model before revising text.'
        : NEXT_NOTES;
    return { schema: REVISION_PASS_SCHEMA, passId: active.passId, resumed: true, graphHash: here ? input.graphHash : active.graphHash, modelHash: now.modelHash, readersFile: file, words: active.opened.words,
      ...(active.notes ? { nextStep } : { readers: howToRead(active.readersAsked, file), nextStep }) };
  }
  const packet = readerPacket({ text: now.text, kind: input.kind, about: input.about ?? null });
  const passId = `p${sha(`${input.graphHash}:${packet}`).slice(0, 10)}`;
  const packetFile = `revision-pass-${passId}-readers.md`;
  const closedBefore = record.passes.find((pass) => pass.passId === passId);
  if (closedBefore) {
    return { schema: REVISION_PASS_SCHEMA, passId, resumed: true, closed: true, graphHash: closedBefore.graphHash, modelHash: now.modelHash, readersFile: join(folder, packetFile), words: now.words,
      nextStep: 'This pass on this text is closed. It was one pass: open another only when the person you work for asks for one, and only after the text has changed.' };
  }
  await writeText(join(folder, packetFile), packet);
  const earlier = record.passes.filter((pass) => pass.closed).length;
  const stored = await recordUnderstanding(service, { graphHash: input.graphHash, requestId: `${input.requestId}:open`, accessScopes: now.scopes, holder: input.holder,
    notes: [{ nodeId: `revision-pass.${passId}`, kind: 'plan', title: 'Revision pass opened',
      text: `A simulation-first revision pass on this text as it stands: ${plural(now.words, 'word')} in ${plural(now.parts.length, 'part')}. ${plural(input.readers, 'fresh reader')} asked for. The model holds ${Object.entries(now.model).map(([key, n]) => `${key} ${count(n)}`).join(', ')}, and asks ${plural(now.open.total, 'open question')}.`,
      about: [{ nodeId: now.rootId }] }] });
  record.passes.push({ passId, kind: input.kind, readersAsked: input.readers, graphHash: stored.graphHash,
    opened: { graphHash: input.graphHash, modelHash: now.modelHash, words: now.words, parts: now.parts, model: now.model, open: { total: now.open.total, counts: now.open.counts }, readersFile: packetFile, readersFileSha256: sha(packet) } });
  await writeRecord(folder, record);
  return { schema: REVISION_PASS_SCHEMA, passId, graphHash: stored.graphHash, modelHash: now.modelHash, readersFile: join(folder, packetFile), words: now.words, parts: now.parts.length,
    ...(earlier ? { earlierPasses: `${plural(earlier, 'revision pass', 'revision passes')} already closed on this text.` } : {}),
    ...(now.areas.left.length ? { leftForALaterRound: now.areas.left } : {}),
    readers: howToRead(input.readers, join(folder, packetFile)), nextStep: NEXT_NOTES, graphMutation: true, worldMutation: false };
}

async function notes(service, input, folder, record) {
  const pass = record.passes.filter((item) => !item.closed).at(-1);
  if (!pass) throw new Error('No revision pass is open in this folder: call step open first.');
  if (pass.notes) throw new Error('This pass already holds its readers\' notes. Deepen the world model, rebind, and call step model before revising text.');
  const now = await standing(service, input);
  if (!holdsPass(now.view, pass)) throw notInGraph(pass);
  const parent = `revision-pass.${pass.passId}`;
  const written = input.notes.length
    ? input.notes.map((note, index) => ({ nodeId: `${parent}.reader-${index + 1}`, kind: 'report', title: `Notes of ${note.reader}`, text: note.text, parentNodeId: parent,
      source: { citation: `Notes submitted by ${input.holder} and attributed to ${note.reader}${note.model ? ` (${note.model})` : ''}.` } }))
    : [{ nodeId: `${parent}.no-reader`, kind: 'observation', title: 'No reader reports', text: `${input.holder} gave this reason for proceeding without readers: ${input.withoutReaders}`, parentNodeId: parent }];
  const stored = await recordUnderstanding(service, { graphHash: input.graphHash, requestId: `${input.requestId}:notes`, accessScopes: now.scopes, holder: input.holder, notes: written });
  let notesFile = null;
  if (input.notes.length) {
    notesFile = `revision-pass-${pass.passId}-notes.md`;
    await writeText(join(folder, notesFile), [`# Readers' notes`, '', `${plural(input.notes.length, 'reader report')} submitted by ${input.holder}.`, '',
      ...input.notes.flatMap((note) => [`## ${note.reader}${note.model ? ` (${note.model})` : ''}`, '', note.text, '']), ''].join('\n'));
  }
  pass.graphHash = stored.graphHash;
  pass.notes = input.notes.length
    ? { readers: input.notes.map((note) => ({ reader: note.reader, ...(note.model ? { model: note.model } : {}), words: countProseWords(note.text), sha256: sha(note.text) })), notesFile }
    : { readers: [], withoutReaders: input.withoutReaders };
  await writeRecord(folder, record);
  const kind = pass.kind ?? 'story';
  return { schema: REVISION_PASS_SCHEMA, passId: pass.passId, phase: 'model', graphHash: stored.graphHash, modelHash: now.modelHash,
    ...(notesFile ? { notesFile: join(folder, notesFile), readers: input.notes.length } : { readers: 0, withoutReaders: 'Recorded the reason for proceeding without readers. What follows comes from the model alone.' }),
    purpose: 'The purpose is exploration, in every mode. The world exists as far as you have guessed it, so a revision begins there: keep moving through the world beneath this text and ask what you will find if you go on guessing here. Leave the text as it is until the model is deeper; the next step waits for that.',
    ...(now.worldHolds.length ? { worldHolds: now.worldHolds } : {}),
    simulationGaps: {
      openQuestions: now.open.total,
      ...(now.open.total ? { byKind: kindsText(now.open.counts) } : {}),
      ...(Number.isFinite(now.model.sparseProcesses) ? { sparseProcesses: now.model.sparseProcesses } : {}),
      ...(now.people.lacking ? { peopleLacking: `${count(now.people.lacking)} of ${count(now.people.count)}` } : {}),
      ...(now.peopleIncomplete.length ? { peopleIncomplete: now.peopleIncomplete } : {}),
      topQuestions: now.open.top,
    },
    task: [
      `Phase 1 — Deepen the world model first (do not edit passages yet). Explore what the simulation still lacks: in each person's whole life, the Events, change arcs, formative stretches, and continuous processes that move them across time; and ${WORLD[kind]}.`,
      ...peopleTask(now),
      `Give sparse or unobserved processes dated values and Events that move them (life_events_record, life_values_record), divide coarse drivers (life_carve_record), weigh causes of turning-point Events (life_cause_record), record Cuts and honest draws where outcomes fork (life_series_record, life_direction_draw), and name the Concepts and regularities behind what happens (life_model_revise). life_model_questions lists ${plural(now.open.total, 'open question')} now${now.open.total ? ` (${kindsText(now.open.counts)})` : ''}.`,
      ...areasTask(now),
      ...(input.notes.length ? ['Read the readers\' notes as clues to where the world, causes, or lives beneath the text are still thin or contradictory. Where a note conflicts with what the deeper model shows, the model decides; record that with life_understanding_record.'] : []),
      'When the model is genuinely deeper, rebind the graph with life_narrative_rebind and call life_revision_pass with step model. That step runs life_revision_check automatically and returns the passages and thoughts to revise in Phase 2.',
    ],
    nextStep: 'Deepen the world model, rebind the graph with life_narrative_rebind, then call life_revision_pass with step model (before revising text).',
    graphMutation: true, worldMutation: false };
}

async function modelPhase(service, input, folder, record) {
  const pass = record.passes.filter((item) => !item.closed).at(-1);
  if (!pass) throw new Error('No revision pass is open in this folder: call step open first.');
  if (!pass.notes) throw new Error('This pass has not had step notes: hand in the readers\' notes first, or say in withoutReaders why there was no reader.');
  if (pass.modelPhase) throw new Error('This pass already completed step model: revise the text from the deepened model and call step close.');
  const now = await standing(service, input);
  if (!holdsPass(now.view, pass)) throw notInGraph(pass);
  const before = pass.opened;
  const unchanged = now.modelHash === before.modelHash;
  const people = peopleWait({ people: now.people, lacking: now.peopleIncomplete, reasonGiven: Boolean(input.modelUnchangedReason) });
  if (people) throw new Error(people);
  const areas = areasWait({ areas: now.areas });
  if (areas) throw new Error(areas);
  if (unchanged && !input.modelUnchangedReason) {
    throw new Error(`The graph is still bound to the opening model (${before.modelHash.slice(0, 12)}): deepen the world model first (continuous processes, whole lives, Events, causes, Cuts, Concepts, or draws), rebind the graph with life_narrative_rebind, and call step model again. If this pass genuinely needs no model revision, pass modelUnchangedReason explaining why.`);
  }
  const deltaLines = modelDeltaLines(before.model, now.model);
  const openLine = line('open questions', before.open.total, now.open.total);
  let checked = null;
  if (!unchanged) {
    checked = checkSummary(await checkRevision(service, {
      graphHash: input.graphHash, accessScopes: now.scopes, fromModelHash: before.modelHash, toModelHash: now.modelHash,
    }));
  }
  const noteText = unchanged
    ? `Model phase recorded without a model revision. Stated reason: ${input.modelUnchangedReason}. ${deltaLines.join('; ')}; ${openLine}.`
    : `Model phase complete before prose revision. ${deltaLines.join('; ')}; ${openLine}. life_revision_check found ${plural(checked.toCheck, 'dependent record')} to review (${plural(checked.affected.passages, 'passage')}, ${plural(checked.affected.notes, 'note')}).`;
  const stored = await recordUnderstanding(service, { graphHash: input.graphHash, requestId: `${input.requestId}:model`, accessScopes: now.scopes, holder: input.holder,
    notes: [{ nodeId: `revision-pass.${pass.passId}.model`, kind: 'observation', title: unchanged ? 'Model phase (model unchanged)' : 'Model phase deepened before text revision',
      parentNodeId: `revision-pass.${pass.passId}`, text: noteText }] });
  pass.graphHash = stored.graphHash;
  pass.modelPhase = { graphHash: stored.graphHash, modelHash: now.modelHash, model: now.model, open: { total: now.open.total, counts: now.open.counts },
    unchanged, ...(input.modelUnchangedReason ? { modelUnchangedReason: input.modelUnchangedReason } : {}),
    ...(checked ? { toCheck: checked.toCheck, affectedPassages: checked.affected.passages } : {}) };
  await writeRecord(folder, record);
  const hasReaders = pass.notes.readers.length > 0;
  return { schema: REVISION_PASS_SCHEMA, passId: pass.passId, phase: 'text', graphHash: stored.graphHash, modelHash: now.modelHash,
    model: deltaLines, openQuestions: openLine,
    ...(now.worldHolds.length ? { worldHolds: now.worldHolds } : {}),
    ...(checked ? { revisionCheck: checked } : { modelUnchanged: `Recorded without a model revision: ${input.modelUnchangedReason}` }),
    task: [
      `Phase 2 — Now revise the text from the ${unchanged ? 'current model' : 'deepened world model'}${hasReaders ? ' and the readers\' notes' : ''}, with life_narrative_edit and life_passage_write, and record each change and its reason with life_understanding_record.`,
      ...(checked?.affectedPassages?.length ? [flaggedLine(checked, before.modelHash)] : []),
      ...(hasReaders ? ['Where a reader\'s note conflicts with the revised model, the model decides. Record that it did, and which note.'] : []),
      'Before you change or add a passage, read the passages on either side of it and any other that tells the same Event, so that nothing is told twice as new and no sum, date, age or count is left disagreeing with another.',
    ],
    nextStep: 'When the text revision is done, call life_revision_pass with step close and the graph as it then stands.',
    graphMutation: true, worldMutation: false };
}

// The parts whose text changed, and the names that are gone. A part is known by its name and text, and otherwise by its
// text alone: one that moved, or was numbered anew because another did, holds what it held.
export function partsCompared(before, now) {
  const same = (a) => (b) => a.part === b.part && a.sha256 === b.sha256;
  const left = before.filter((part) => !now.some(same(part)));
  const changed = now.filter((part) => !before.some(same(part))).filter((part) => {
    const at = left.findIndex((item) => item.sha256 === part.sha256);
    if (at >= 0) left.splice(at, 1);
    return at < 0;
  }).map((part) => part.part);
  return { changed, gone: left.filter((part) => !now.some((item) => item.part === part.part)).map((part) => part.part) };
}

async function close(service, input, folder, record) {
  const pass = record.passes.filter((item) => !item.closed).at(-1);
  if (!pass) throw new Error('No revision pass is open in this folder: call step open first.');
  if (!pass.notes) throw new Error('This pass has not had step notes: hand in the readers\' notes first, or say in withoutReaders why there was no reader.');
  if (!pass.modelPhase) throw new Error('This pass has not had step model: deepen the world model first, rebind with life_narrative_rebind, and call step model before revising text and closing.');
  const now = await standing(service, input);
  if (!holdsPass(now.view, pass)) throw notInGraph(pass);
  const before = pass.opened;
  const { changed, gone } = partsCompared(before.parts, now.parts);
  const modelLines = modelDeltaLines(before.model, now.model);
  const summary = { words: line('words', before.words, now.words), partsChanged: changed, partsUnchanged: now.parts.length - changed.length, ...(gone.length ? { partsGoneOrRenamed: gone } : {}),
    model: modelLines, openQuestions: line('open questions', before.open.total, now.open.total),
    readers: pass.notes.readers.length ? `${plural(pass.notes.readers.length, 'reader report')} submitted.` : 'No reader reports submitted.' };
  const stored = await recordUnderstanding(service, { graphHash: input.graphHash, requestId: `${input.requestId}:close`, accessScopes: now.scopes, holder: input.holder,
    notes: [{ nodeId: `revision-pass.${pass.passId}.closed`, kind: 'observation', title: 'Revision pass closed', parentNodeId: `revision-pass.${pass.passId}`,
      text: `The revision pass is closed. ${summary.readers} ${summary.words}. ${plural(changed.length, 'part')} changed of ${count(now.parts.length)}. ${modelLines.join('; ')}; ${summary.openQuestions}. These are counts: nobody has judged whether the text is better.` }] });
  pass.graphHash = stored.graphHash;
  pass.closed = { graphHash: stored.graphHash, modelHash: now.modelHash, words: now.words, parts: now.parts, model: now.model, open: { total: now.open.total, counts: now.open.counts } };
  await writeRecord(folder, record);
  const unchangedModel = now.modelHash === before.modelHash;
  return { schema: REVISION_PASS_SCHEMA, passId: pass.passId, graphHash: stored.graphHash, modelHash: now.modelHash, ...summary,
    ...(unchangedModel ? { modelUnchanged: 'The model is the one the pass opened on: the world beneath the text was not deepened in this pass.' } : {}),
    about: 'These are counts of what changed. Nobody has judged whether the text is better.',
    done: 'This revision pass is closed. It was one pass: open another only when the person you work for asks for one.',
    nextStep: `Save the text with life_narrative_save.${unchangedModel ? '' : ` life_revision_check with fromModelHash ${before.modelHash} and toModelHash ${now.modelHash} confirms any remaining records to review.`}`,
    graphMutation: true, worldMutation: false };
}

export async function revisionPass(service, raw) {
  const input = revisionPassSchema.parse(raw);
  const folder = resolve(input.folder);
  await ensureFolder(folder);
  const record = await readRecord(folder);
  if (input.step === 'open') return open(service, input, folder, record);
  if (input.step === 'notes') return notes(service, input, folder, record);
  if (input.step === 'model') return modelPhase(service, input, folder, record);
  return close(service, input, folder, record);
}

export const revisionPassDescription = 'Run one simulation-first revision pass on a whole draft: fresh readers read it, the world model beneath it is deepened first and checked against the graph, then the text is revised from both. Four steps, the same folder each time. open writes one file for fresh readers that you start yourself, each alone and at least as strong as you. notes asks for each report word for word, stores what you submit without verifying the original (or records why you proceeded withoutReaders), and returns Phase 1 only: the open simulation gaps and the task to deepen the world model before editing text. model waits for the review of areas and waits in a story until every person has the least a life needs. After a change and rebind with life_narrative_rebind it runs life_revision_check to return affected passages and notes for Phase 2 text revision. An unchanged model requires an explicit modelUnchangedReason and skips the check. close counts what changed in both the model and text and ends the pass. The tool starts no reader itself and judges nothing.';

export function registerRevisionPassTools(server, service, { toolResult }) {
  server.registerTool('life_revision_pass', {
    description: revisionPassDescription,
    inputSchema: revisionPassSchema,
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, async (input) => toolResult(await revisionPass(service, input)));
}
