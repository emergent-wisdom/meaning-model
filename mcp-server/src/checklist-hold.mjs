// A stretch of text waits for the model's own checklist.
//
// After every write the values report asks where the model can be taken further: in a story, who lacks the least a
// life needs; what has nothing above it, what sits directly inside the whole with nothing between, the deepen check,
// the breadth check, the whole-tree review, the divisions with no recorded carve, the Event whose causes nothing
// weighs. Those lines refuse nothing, and a writer who is producing text passes them by. So the text is counted in
// stretches (work-stretch.mjs), and the passages that begin a stretch wait until one of those questions has been
// answered with an addition to the model, since the newest stretch of the text began.
//
// A stretch is a measure of work, not a part of the text: STRETCH_WORDS words, in the order the text was written. A
// text has stretches whether it has chapters, sections or no parts at all, and a long chapter holds several. The
// stretches are read from the text itself (textStretches): every passage names the model revision it was written
// against, the passages are taken in the order of those revisions, and the passages of one revision that would take
// a stretch past its size begin the next.
//
// An addition to the tree of processes is a division or one of two other steps. A division is one of:
// - a carve with two or more of its parts open as processes followed over time, or, for a carve into the answers of
//   one Cut, a series with those answers read over two or more stretches;
// - a person given the least a life needs (people-check.mjs): a life divided into its slow processes and followed
//   across the whole of it, with what moves it and what the person wants, expects, fears and feels.
// The other steps are:
// - a process followed over time under which two or more processes are filed by name that had nothing above them
//   before, or sat under the whole or a life only for now (the parent that connects them). It counts when it is a
//   process of something that exists in the world (its subject is a referent of the model) or is itself a part of a
//   recorded carve: a count or a list of what is filed under it connects nothing. When that process is itself new,
//   processes that are new and followed over time count under it without that (a whole opened with its parts),
//   unless one of them is a life;
// - an answer to the breadth check, the whole-tree review or the line about what sits inside the whole that says
//   modeled and names a process that has come to be followed over time since.
// The other addition is to what the model says of why: the causes of an Event weighed with life_cause_record.
//
// A stretch waits for each kind the checklist asks for. While it asks about the tree, a stretch begins with an
// addition to the tree; while it asks where something can be divided (in a story the people line; the deepen check;
// the divisions with no recorded carve), two stretches in a row do not begin without a division. While it names an
// Event whose causes nothing weighs, a stretch begins with the causes of an Event weighed as well: neither stands in
// for the other.
//
// In a story, while any person lacks the least a life needs, a stretch begins with one of them given it: the people
// line was shown in every reply of a whole draft and answered with carves alone, and the text went thin where the
// lives were. So that the lives do not crowd out the world in turn, two stretches in a row do not begin without an
// addition to the tree that is not a life, while the checklist asks for one. When every person has the least, the
// rule above holds again.
//
// A stretch that waits for more than one thing is refused once, with all of them named, and with them what the other
// checks ask of it (the review of areas, areas.mjs; the author's thought, author-thought.mjs).
//
// Followed over time means values at two or more dates, or levels in two or more Events. A reason to add nothing
// (keepWhole, not_modeled) settles its question and is no addition. Nothing is counted but whether an addition
// exists: no depth, no number of processes, no share. When the checklist asks nothing, nothing waits.
import { AREA_PREFIX } from './areas.mjs';
import { breadthAnswers } from './breadth.mjs';
import { carvesOf } from './carve-index.mjs';
import { revisionHeader } from './model-lineage.mjs';
import { indexModel } from './model-questions.mjs';
import { LEAST_A_LIFE_NEEDS, peopleOf, personGaps } from './people-check.mjs';
import { FILED_FOR_NOW, isLife, rootProcess } from './process-root.mjs';
import { STRETCH_WORDS } from './work-stretch.mjs';
import { countProseWords } from '../viewer/public/story-time.js';

// The line of a passage's provenance that names the model revision it was written against.
export const MODEL_MARK = 'passage-model:';
// The line of a carve whose parts are the answers of one Cut (life_carve_record with form cut).
const CUT_FORM = 'form:cut';
const HASH = /^[0-9a-f]{64}$/u;
const isPassage = (node) => node?.node_type === 'document.passage';
const modelOf = (node) => {
  const hash = (node?.provenance ?? []).find((line) => typeof line === 'string' && line.startsWith(MODEL_MARK))?.slice(MODEL_MARK.length);
  return typeof hash === 'string' && HASH.test(hash) ? hash : null;
};

// The stretches of a text, read from the text: its passages grouped by the model revision each was written against,
// taken in the order of those revisions and counted in words. A stretch holds STRETCH_WORDS at most: the passages of
// one revision that would take it past that begin the next. Gives the models the two newest stretches began against,
// as hashes (null where the text has no such stretch), the revision number of the newest of them, the words the
// newest stretch holds, and the revision the newest passages of all were written against. A passage that names no
// model revision is not counted, and neither is the old text that a split or a merge keeps out of the render.
export async function textStretches(service, definition) {
  const numbers = new Map();
  const numberOf = async (hash) => {
    if (!numbers.has(hash)) numbers.set(hash, (await revisionHeader(service, hash).catch(() => null))?.number ?? null);
    return numbers.get(hash);
  };
  const written = new Map();
  for (const node of definition?.nodes ?? []) {
    if (!isPassage(node) || node.render === 'exclude') continue;
    const hash = modelOf(node);
    if (!hash) continue;
    const number = await numberOf(hash);
    if (!Number.isFinite(number)) continue;
    const group = written.get(hash) ?? { hash, number, words: 0 };
    group.words += countProseWords(node.text ?? node.content ?? '');
    written.set(hash, group);
  }
  const groups = [...written.values()].sort((a, b) => a.number - b.number || a.hash.localeCompare(b.hash));
  const stretches = [];
  for (const group of groups) {
    const current = stretches.at(-1);
    if (!current || current.words + group.words > STRETCH_WORDS) stretches.push({ ...group });
    else current.words += group.words;
  }
  const newest = stretches.at(-1) ?? null; const before = stretches.at(-2) ?? null;
  return { newest: newest?.hash ?? null, before: before?.hash ?? null, newestNumber: newest?.number ?? null, words: newest?.words ?? 0, writtenAt: groups.at(-1)?.number ?? null };
}

// Whether passages of `incoming` words begin a stretch: the first passages of a text do, and so do passages that
// would take the newest stretch past its size.
export const beginsStretch = (stretches, incoming) => !stretches?.newest || (stretches.words ?? 0) + incoming > STRETCH_WORDS;

// When each process is told of: the dates of its values, and the Events that hold a level of it.
const toldOf = (model) => {
  const told = new Map();
  const add = (processId, mark) => { const marks = told.get(processId) ?? new Set(); marks.add(mark); told.set(processId, marks); };
  for (const series of model?.value_series ?? []) for (const point of series.points ?? []) add(series.process_id, point.time);
  for (const event of model?.meaning_model?.events ?? []) {
    if (!event.withdrawn) for (const level of event.levels ?? []) add(level.process_id, `level:${event.id}`);
  }
  return told;
};

// The people of a model who have the least a life needs (people-check.mjs), read as the coverage report reads them: a
// process's dated values count together, every holder's. A model too bare to index has none.
function wholeLives(model) {
  try {
    const index = indexModel(model);
    const times = new Map();
    for (const series of model?.value_series ?? []) times.set(series.process_id, [...(times.get(series.process_id) ?? []), ...(series.points ?? []).map((point) => point.time)]);
    const tracks = [...times].map(([id, list]) => ({ kind: 'values', id, times: [...new Set(list)] }));
    return peopleOf(index).map((person) => personGaps(model, index, tracks, person)).filter((person) => person.complete);
  } catch { return []; }
}

// What a model holds of each kind of addition, under a key that stays the same from one revision to the next.
function additions(model) {
  const told = toldOf(model);
  const followed = (processId) => (told.get(processId)?.size ?? 0) >= 2;
  const processes = new Map((model?.processes ?? []).map((process) => [process.id, process]));
  const label = (processId) => processes.get(processId)?.scale?.label ?? processId;
  const mm = model?.meaning_model ?? {};
  const found = new Map();
  for (const carve of carvesOf(model)) {
    const parts = carve.parts.filter((part) => processes.has(part.processId) && followed(part.processId));
    if (parts.length >= 2) found.set(`carve:${carve.cutId}`, { kind: 'tree', division: true, text: `the carve of ${carve.process ? label(carve.process) : carve.conceptId}, ${parts.length} of its parts followed over time` });
  }
  // A carve into the answers of one Cut: followed when a series with those answers is read over two or more stretches.
  const read = new Map();
  for (const cut of mm.normalized_cuts ?? []) {
    if (cut.withdrawn) continue;
    const key = `${String(cut.question ?? '').trim().toLowerCase()}|${cut.unit ?? ''}`;
    const entry = read.get(key) ?? { answers: new Set(), stretches: 0 };
    for (const answer of cut.answers ?? []) entry.answers.add(answer.key);
    entry.stretches += 1;
    read.set(key, entry);
  }
  const answers = (conceptId, entry) => [...entry.answers].some((key) => conceptId === key || String(conceptId).endsWith(`.${key}`));
  for (const cut of mm.abstract_cuts ?? []) {
    if (cut.withdrawn || !(cut.provenance ?? []).some((line) => typeof line === 'string' && line.startsWith(CUT_FORM))) continue;
    const parts = cut.child_concept_ids ?? [];
    if ([...read.values()].some((entry) => entry.stretches >= 2 && parts.filter((conceptId) => answers(conceptId, entry)).length >= 2)) {
      found.set(`carve:${cut.id}`, { kind: 'tree', division: true, text: `the carve of ${cut.parent_concept_id} into the answers of one Cut, read over time` });
    }
  }
  for (const person of wholeLives(model)) found.set(`life:${person.id}`, { kind: 'tree', division: true, life: true, text: `${person.name}, given the least a life needs` });
  // An answer to the breadth check, for the process it names. An area of the review is waited for on its own (areas.mjs).
  for (const answer of breadthAnswers(model).values()) {
    if (answer.answer !== 'modeled' || answer.candidate.startsWith(AREA_PREFIX) || !answer.followedBy || !processes.has(answer.followedBy) || !followed(answer.followedBy)) continue;
    found.set(`answer:${answer.candidate}:${answer.followedBy}`, { kind: 'tree', process: answer.followedBy, text: `${label(answer.followedBy)}, opened in answer to ${answer.candidate}` });
  }
  const weighed = new Set((mm.cause_assessments ?? []).filter((item) => !item.withdrawn).map((item) => item.question_id));
  for (const question of mm.cause_questions ?? []) {
    if (!question.withdrawn && weighed.has(question.id)) found.set(`cause:${question.id}`, { kind: 'why', text: `the causes of ${question.outcome_event_id ?? question.id}, read one by one` });
  }
  // What a parent that connects is a process of: a referent of the model. And the parts of the model's carves.
  const referents = new Set((mm.referents ?? []).map((referent) => referent.id));
  const ofSomething = (processId) => referents.has(processes.get(processId)?.scale?.subject_referent_id);
  const carvedParts = new Set(carvesOf(model).flatMap((carve) => carve.parts.map((part) => part.processId)));
  return { found, followed, label, processes, ofSomething, carvedParts };
}

// The parents that connect: a process followed over time, not the whole itself and not a life, under which two or
// more processes are filed by name that had nothing above them before, or only a filing for now. Under a parent that
// is itself new, a new process counts too when it is followed over time: a whole opened together with its parts. For a
// model with nothing before it, every process is new. A parent over processes the model already had, or over lives, is
// one only when it is a process of something that exists in the world or a part of a recorded carve: the people of a
// work or its objects filed under a count of themselves are a list, and a list connects nothing.
function connecting(model, then, { followed, label, processes, ofSomething, carvedParts }) {
  const root = rootProcess(model?.processes ?? [], model?.decomposition ?? [])?.id ?? null;
  const rootBefore = then ? rootProcess(then.processes ?? [], then.decomposition ?? [])?.id ?? null : root;
  const had = new Set((then?.processes ?? []).map((process) => process.id));
  const filedBefore = new Map((then?.decomposition ?? []).map((edge) => [edge.child, edge]));
  const under = new Map();
  for (const edge of model?.decomposition ?? []) {
    if (edge.kind === FILED_FOR_NOW || !processes.has(edge.child)) continue;
    if (had.has(edge.child)) {
      const was = filedBefore.get(edge.child);
      if (was && was.kind !== FILED_FOR_NOW) continue;
    } else if (had.has(edge.parent) || !followed(edge.child)) continue;
    under.set(edge.parent, [...(under.get(edge.parent) ?? []), edge.child]);
  }
  const list = [];
  for (const [parent, children] of under) {
    if (children.length < 2 || !processes.has(parent) || isLife(processes.get(parent)) || !followed(parent)) continue;
    if (parent === root && rootBefore === root) continue;
    if (children.some((child) => had.has(child) || isLife(processes.get(child))) && !ofSomething(parent) && !carvedParts.has(parent)) continue;
    list.push({ kind: 'tree', text: `${label(parent)}, the whole that now connects ${children.slice(0, 3).map(label).join(', ')}${children.length > 3 ? ` and ${children.length - 3} more` : ''}` });
  }
  return list;
}

// What has been added to the model in answer to its checklist since `then`, the model the newest stretch of the text
// began against; with no such model, what the model holds of it at all. Each addition is to the tree of processes
// (kind tree) or to what the model says of why (kind why): the causes of an Event, weighed.
export function additionsSince(model, then = null) {
  const now = additions(model);
  const before = then ? additions(then) : null;
  const list = [];
  for (const [key, item] of now.found) {
    if (before?.found.has(key)) continue;
    // A modeled answer counts for the process it names when that process has come to be followed over time since.
    if (item.process && before?.followed(item.process)) continue;
    list.push({ kind: item.kind, text: item.text, ...(item.division ? { division: true } : {}), ...(item.life ? { life: true } : {}) });
  }
  list.push(...connecting(model, then, now));
  return list;
}

// Whether a stretch began without a division: none of what was added before it divides anything.
export const withoutDivision = (made) => !made.some((item) => item.division);
// Whether a stretch began with nothing added to the tree but lives.
const ofWorld = (item) => item.kind === 'tree' && !item.life;
export const withoutWorld = (made) => !made.some(ofWorld);

export const INDIRECT_GAINS = 'The largest gain is often not where the text is: a person\'s whole life before the work begins, how an ordinary person spent an ordinary day at that time and place, what led to an Event the work takes as given.';
const CARVE_WAY = 'carve a process into its parts (life_carve_record) and open at least two of the parts with values at two or more dates (life_values_record): a process you have already divided by filing processes under it counts once that carve is recorded';
const DIVISION_WAYS = `${CARVE_WAY}; or give a person who lacks it the least a life needs, which the report names for each: ${LEAST_A_LIFE_NEEDS}`;
const OTHER_TREE_WAYS = 'open the whole that connects two or more processes or lives that have nothing between them and the top, as a process of something that exists in the world (an institution, a household, a workshop, a place, a machine: name it as the subject), with values at two or more dates, and file them under it (process {parent, subject} in life_values_record): a count or a list of what is filed under it connects nothing; '
  + 'or open a process the breadth check or the whole-tree review asks for, with values at two or more dates, and record the answer as modeled (life_breadth_record)';
const NO_REASONS = 'A reason to add nothing (keepWhole, not_modeled) settles its question and does not let the text go on.';

// Where the passages that begin a stretch stand. `questions` are the checklist's lines as the values report words them now
// ({ tree, why, divide, people }, checklistLines in values-record.mjs: divide are the lines of tree that ask where
// something can be divided, people the line of tree that says who lacks the least a life needs, in a story);
// `lastWithoutDivision` says the newest stretch began without a division, `lastWithoutWorld` that it began with
// nothing added to the tree but lives.
function standing({ model, then = null, questions = {}, lastWithoutDivision = false, lastWithoutWorld = false }) {
  const tree = questions.tree ?? []; const why = questions.why ?? []; const divide = questions.divide ?? []; const people = questions.people ?? [];
  if (!tree.length && !why.length) return { waits: [], made: [] };
  const made = additionsSince(model, then);
  const waits = [];
  if (people.length) {
    // A life given the least is an addition to the tree and a division, so the two waits below are met with it.
    if (!made.some((item) => item.life)) waits.push('person');
    if (lastWithoutWorld && tree.some((text) => !people.includes(text)) && !made.some(ofWorld)) waits.push('world');
  } else if (tree.length) {
    if (lastWithoutDivision && divide.length && !made.some((item) => item.division)) waits.push('division');
    else if (!made.some((item) => item.kind === 'tree')) waits.push('tree');
  }
  if (why.length && !made.some((item) => item.kind === 'why')) waits.push('causes');
  return { waits, made };
}

// What a stretch waits for from the model, in the order it is said: a 'division' or an addition to the 'tree', and the
// 'causes' of an Event weighed. Empty when the model holds nothing back.
export const stretchWaitsFor = (input) => standing(input).waits;

const COUNTS = ['', 'one thing', 'two things', 'three things', 'four things', 'five things', 'six things', 'seven things'];
const ORDINALS = ['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh'];

// The refusal, or null when the text may go on. `words` is what the newest stretch holds, left out for the first
// passages of a text (no `then`). `also` is what the stretch waits for besides the model, each as { label, text }
// from the check that asks for it: one refusal names everything that is missing.
export function checklistHold({ model, then = null, words = null, questions = {}, lastWithoutDivision = false, lastWithoutWorld = false, also = [] }) {
  const { waits } = standing({ model, then, questions, lastWithoutDivision, lastWithoutWorld });
  const tree = questions.tree ?? []; const why = questions.why ?? []; const divide = questions.divide ?? []; const people = questions.people ?? [];
  const since = then ? 'since the newest stretch of the text began' : 'so far';
  const several = waits.length + also.length > 1;
  const items = [];
  if (waits.includes('person')) {
    items.push({ label: 'a person', text: `${since}, no person has been given the least a life needs, and the model names people who lack it. The text goes on when one of them has it: ${LEAST_A_LIFE_NEEDS}. `
      + `The report names what each lacks. While any person lacks it, nothing else stands in for a life. The question now: ${people[0]}` });
  }
  if (waits.includes('world')) {
    items.push({ label: 'the world', text: `the stretch before this one began with nothing added to the tree of processes but a life, and the model still asks where the world can be taken further. This one begins with such an addition beside the person. `
      + `Any one of these: ${CARVE_WAY}; ${OTHER_TREE_WAYS}. ${NO_REASONS} ${INDIRECT_GAINS} The questions now: ${tree.filter((text) => !people.includes(text)).slice(0, 3).join(' ')}` });
  }
  if (waits.includes('division')) {
    items.push({ label: 'the model', text: `the stretch before this one began without dividing anything, and the model still asks where it can be divided. This one begins with a division. `
      + `Either of these: ${DIVISION_WAYS}. ${NO_REASONS} ${INDIRECT_GAINS} The questions now: ${divide.slice(0, 3).join(' ')}` });
  }
  if (waits.includes('tree')) {
    items.push({ label: 'the model', text: `${since}, nothing has been added to its tree of processes in answer to its own questions. Go back to them and act on the one that would give this work the most. `
      + `Any one of these ${several ? 'is such an addition' : 'lets the text go on'}: ${DIVISION_WAYS}; ${OTHER_TREE_WAYS}. ${NO_REASONS} ${INDIRECT_GAINS} The questions now: ${tree.slice(0, 3).join(' ')}` });
  }
  if (waits.includes('causes')) {
    items.push({ label: 'the causes of an Event', text: `${since}, the causes of no Event have been weighed, and the model names one whose causes nothing weighs. `
      + `Ask why it came about, rather than what, and read the outcome without each of its causes (life_cause_record). The question now: ${why.slice(0, 3).join(' ')}` });
  }
  items.push(...also);
  if (!items.length) return null;
  const head = then
    ? `These passages begin a new stretch of the text (the newest holds ${Number(words ?? 0).toLocaleString('en-US')} words; a stretch is ${STRETCH_WORDS.toLocaleString('en-US')}, whatever parts the text has), and it waits for `
    : 'The first passages of a text wait for ';
  if (items.length === 1) return `${head}${items[0].label}: ${items[0].text} Then send the passages again.`;
  return `${head}${COUNTS[items.length]}, and ${then ? 'begins' : 'the text begins'} when it has ${items.length === 2 ? 'both' : 'all of them'}. ${items.map((item, index) => `${ORDINALS[index]}, ${item.label}: ${item.text}`).join(' ')} Then send the passages again.`;
}

const NEXT = Object.freeze({
  person: 'a person given the least a life needs: none has been since this stretch began, and the model names people who lack it',
  world: 'an addition to the tree of processes that is not a life (a carve with its parts followed over time, a whole that connects, or a process the breadth check or the whole-tree review asks for): this stretch began with none',
  division: 'a division (a carve with its parts followed over time, or a person given the least a life needs): this stretch began without one, and the model still asks where it can be divided',
  tree: 'an addition to the tree of processes (a carve with its parts followed over time, a person given the least a life needs, a whole that connects, or a process the breadth check or the whole-tree review asks for): none has been made since this stretch began',
  causes: 'the causes of an Event weighed (life_cause_record): none have been since this stretch began, and the model names an Event whose causes nothing weighs',
});

// The line of a passage reply that says ahead of time what the next stretch of the text waits for, or null. `also` is
// what it waits for besides the model, each a phrase from the check that asks for it.
export function nextStretchLine(waits, also = []) {
  const pieces = [...(waits ?? []).map((key) => NEXT[key]).filter(Boolean), ...also];
  if (!pieces.length) return null;
  if (pieces.length === 1) return `The next stretch of the text waits for ${pieces[0]}.`;
  return `The next stretch of the text waits for ${COUNTS[pieces.length]}: ${pieces.map((piece, index) => `(${index + 1}) ${piece}`).join('; ')}.`;
}

// How far the newest stretch has run, said before that line: the room left in it.
export function stretchRoom(words) {
  const size = STRETCH_WORDS.toLocaleString('en-US');
  const left = STRETCH_WORDS - (words ?? 0);
  return left > 0
    ? `The newest stretch of the text holds ${Number(words ?? 0).toLocaleString('en-US')} of ${size} words: passages that take it past that begin the next stretch.`
    : `The newest stretch of the text is full (${Number(words ?? 0).toLocaleString('en-US')} words; a stretch is ${size}): the next passages begin a new one.`;
}
