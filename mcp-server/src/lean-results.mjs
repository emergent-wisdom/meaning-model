// Results of writes repeat parts that do not change from one call to the next. An agent's context carries every result
// to the end of its session, so a repeated part costs again at every later step. Two kinds are shortened here, at the
// tool layer, and nothing else in a result is touched:
//
// - Fixed guidance attached to the open questions (the standing questions, the scope note, the guidance): the first
//   time this server process sends a given text it goes in full; a later identical copy becomes a pointer to the read
//   that returns it. Changed text is always sent in full. The server cannot know whether the agent's context still
//   holds what it sent: a client can compact or summarize it at any time. So every pointer says how long ago the full
//   text was sent and names the read that returns it if the agent does not have it now (life_context_reset where the
//   surface offers it, life_model_questions always); and
//   the full text also goes out again after four pointers, and on the next write after any read with which an agent
//   starts its work over (REORIENTING_TOOLS).
// - The importance report: the scales a call touched keep their full report; the others keep their counts. Every hint
//   about what is still unjudged stays.
//
// - The reply to a write (since 0.19.1): a write used to come back with the whole coverage report and eight open
//   questions, 12,000 to 22,000 characters each time, so an agent paid for a small thought with a long reply and learned
//   to batch its work into a few very large calls. A write now comes back in short form: every count, the report's
//   first two directions whole (where the pass stands, and what the new values show), every contradiction, and three
//   of the open questions. Nothing is dropped from the model, and the reply says that life_model_questions returns
//   the report whole and every question. MEANING_MODEL_REPLIES=full restores the long replies.
//
// Warnings, contradictions, refusals, blocking changes, hashes and change counts are never shortened.
// MEANING_MODEL_LEAN_RESULTS=off restores the complete results.
import { createHash } from 'node:crypto';
import { surfaceModes } from './addon-config.mjs';
import { textStart } from './paging.mjs';

// What this server process has delivered: how many results and characters in all, and for each fixed text, where those
// counts stood when it last went in full and how many pointers have gone out since; and, for life_context_reset, the
// most recent copy of each part with the model it came with.
let resultsSent = 0;
let charactersSent = 0;
const sent = new Map();
const latest = new Map();
export const leanResultsEnabled = (environment = process.env) => String(environment.MEANING_MODEL_LEAN_RESULTS ?? 'on').trim().toLowerCase() !== 'off';
export const FIXED_OPEN_QUESTION_PARTS = Object.freeze(['alwaysAsk', 'scope', 'guidance']);
export const POINTERS_BEFORE_RESEND = 4;
export const REPEAT_POINTER_START = 'Sent in full by this server';
export const isRepeatPointer = (value) => typeof value === 'string' && value.startsWith(REPEAT_POINTER_START);
const keyOf = (part, value) => `${part}:${createHash('sha256').update(JSON.stringify(value)).digest('hex')}`;
const pointer = (since) => {
  const results = resultsSent - since.results;
  const thousands = Math.round((charactersSent - since.characters) / 1000);
  return `${REPEAT_POINTER_START} ${results} result${results === 1 ? '' : 's'} and about ${thousands}k characters ago, and unchanged since. `
    + `If it is not in your context now, for example because your context was compacted or summarized, ${surfaceModes().has('life_context_reset')
      ? 'call life_context_reset, which returns it; life_model_questions also returns it in full.' : 'read life_model_questions, which returns it in full.'}`;
};

// The short form of a write's reply.
export const briefRepliesEnabled = (environment = process.env) => leanResultsEnabled(environment)
  && String(environment.MEANING_MODEL_REPLIES ?? 'brief').trim().toLowerCase() !== 'full';
export const BRIEF_QUESTIONS = 3;
// Three lines of the report: where it stands, what the people lack where there are people, and the first gap to guess.
// The lines that point down the two trees (the report's down, places in next) are kept besides, whatever their place:
// what has nothing above it, the process most worth examining, the tree read whole, the coarsest stretches of time.
export const BRIEF_DIRECTIONS = 3;
// How much of one line is kept, in whole sentences: room for what the least a life needs is, how to record it, and
// the first person who lacks it with everything they lack.
export const BRIEF_LINE = 1_100;
export const BRIEF_NOTE = 'Short form: nothing is dropped from the model, and life_model_questions returns the whole report and every question.';
// What a short reply leaves out besides the long lists: flags and echoes of the request that say nothing new, and the
// two checks below when they found nothing. A check that found something is a warning and stays whole.
const BRIEF_DROPPED = Object.freeze(['schema', 'atomicCompleteModelRevision', 'inPlacePatchApplied', 'immutableRevision', 'requestPayloadHash', 'previousModelHash']);
const nothingFound = { worldAdoption: (value) => isRecord(value) && !(value.blockingChanges ?? []).length,
  descriptionCoverage: (value) => isRecord(value) && !(value.undescribedNumbers ?? []).length && !(value.undescribedProcessEvents ?? []).length };
const isRecord = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
// Whole sentences up to a length; a text that already fits is returned as it is.
function opening(text, limit) {
  if (typeof text !== 'string' || text.length <= limit) return text;
  const cut = textStart(text, limit);
  const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('? '), cut.lastIndexOf(': '));
  return `${end > limit / 3 ? cut.slice(0, end + 1) : cut} …`;
}
// Small values stay; lists and tables go, with how many entries they held; a list of warnings stays whole.
const KEPT_WHOLE = new Set(['contradictions', 'residuals', 'blockingChanges', 'warnings']);
// Which lines of next the short form keeps, in their order: the first three, and the lines down the two trees. The
// review of areas, once it leads the report (its place is the report's leads), is one of the lines down the trees and
// is kept as they are: it is not counted among the three, so it never takes the place of what the new values show.
function keptDirections(report) {
  const lead = Number.isInteger(report.leads) ? report.leads : -1;
  const kept = new Set([...report.next.keys()].filter((index) => index !== lead).slice(0, BRIEF_DIRECTIONS));
  for (const index of Array.isArray(report.down) ? report.down : []) if (Number.isInteger(index) && index >= 0 && index < report.next.length) kept.add(index);
  return [...kept].sort((a, b) => a - b);
}
function briefReport(report) {
  const brief = {};
  const left = {};
  for (const [key, value] of Object.entries(report)) {
    if (key === 'next' && Array.isArray(value)) brief.next = keptDirections(report).map((index) => opening(value[index], BRIEF_LINE));
    else if (key === 'down' || key === 'leads') continue;
    else if (KEPT_WHOLE.has(key)) brief[key] = value;
    else if (value === null || typeof value !== 'object') brief[key] = opening(value, 300);
    else if (key === 'people' && isRecord(value)) brief.people = { ...Object.fromEntries(Object.entries(value).filter(([, item]) => item === null || typeof item !== 'object')),
      ...(Array.isArray(value.gaps) ? { gapCount: value.gaps.length } : {}) };
    else if (Array.isArray(value)) { if (value.length) left[key] = value.length; else brief[key] = value; }
    else left[key] = Object.keys(value).length;
  }
  if (Array.isArray(report.next) && report.next.length > keptDirections(report).length) left.next = report.next.length - keptDirections(report).length;
  return Object.keys(left).length ? { ...brief, leftOut: left } : brief;
}
function briefQuestions(open) {
  const { questions, depth: _depth, ...rest } = open;
  const shown = questions.slice(0, BRIEF_QUESTIONS).map((item) => (isRecord(item)
    ? { ...(item.kind ? { kind: item.kind } : {}), question: opening(item.question, 420), ...(item.tool ? { tool: item.tool } : {}) } : item));
  return { ...rest, questions: shown, ...(questions.length > shown.length ? { questionsLeftOut: questions.length - shown.length } : {}) };
}
export function briefWriteReply(value) {
  if (!briefRepliesEnabled() || !isRecord(value) || value.stored !== true) return value;
  let reply = value;
  if (isRecord(value.openQuestions) && Array.isArray(value.openQuestions.questions)) reply = { ...reply, openQuestions: briefQuestions(value.openQuestions) };
  for (const key of ['values', 'coverage']) {
    if (isRecord(value[key]) && (Array.isArray(value[key].next) || typeof value[key].done === 'boolean')) reply = { ...reply, [key]: briefReport(value[key]) };
  }
  if (reply === value) return value;
  reply = Object.fromEntries(Object.entries(reply).filter(([key, item]) => !BRIEF_DROPPED.includes(key) && !nothingFound[key]?.(item)));
  return { ...reply, shortForm: BRIEF_NOTE };
}

// What a result will send, recording nothing: a result that is never delivered must not count as sent.
export function planLeanResult(value) {
  value = briefWriteReply(value);
  const plan = { value, steps: [], modelHash: typeof value?.modelHash === 'string' ? value.modelHash : null };
  if (!leanResultsEnabled() || !value || typeof value !== 'object' || Array.isArray(value)) return plan;
  const open = value.openQuestions;
  if (!open || typeof open !== 'object' || Array.isArray(open)) return plan;
  let shortened = null;
  for (const part of FIXED_OPEN_QUESTION_PARTS) {
    if (open[part] === undefined || isRepeatPointer(open[part])) continue;
    const key = keyOf(part, open[part]);
    const since = sent.get(key);
    const full = !since || since.pointers >= POINTERS_BEFORE_RESEND;
    plan.steps.push({ part, key, full, text: open[part] });
    if (full) continue;
    shortened ??= { ...open };
    shortened[part] = pointer(since);
  }
  if (shortened) plan.value = { ...value, openQuestions: shortened };
  return plan;
}

// Record a delivered result: its size, so that pointers can say how far back a full text is, and what it sent of each
// fixed text. With guidance false the result reached the client without its text, so its guidance is not counted as
// seen and goes in full next time.
export function commitLeanResult(plan, characters, { guidance = true } = {}) {
  if (guidance) {
    for (const step of plan.steps) {
      const since = sent.get(step.key);
      if (step.full || !since) sent.set(step.key, { pointers: 0, results: resultsSent, characters: charactersSent });
      else since.pointers += 1;
      latest.set(step.part, { text: step.text, modelHash: plan.modelHash });
    }
  }
  resultsSent += 1;
  charactersSent += Number.isFinite(characters) ? characters : 0;
}

// Plan and record at once, for a result known to be delivered with its text.
export function leanRepeats(value, characters = 0) {
  const plan = planLeanResult(value);
  commitLeanResult(plan, characters);
  return plan.value;
}

// The agent's own reset, for when its context was compacted or summarized or it is unsure what it still holds: the most
// recent copy of each fixed part comes back now, with the models it came with, and counts as sent now. Other copies go
// in full when next due.
export function resetContext() {
  const parts = {};
  const models = new Set();
  for (const part of FIXED_OPEN_QUESTION_PARTS) {
    const last = latest.get(part);
    if (!last) continue;
    parts[part] = last.text;
    if (last.modelHash) models.add(last.modelHash);
  }
  sent.clear();
  for (const [part, text] of Object.entries(parts)) sent.set(keyOf(part, text), { pointers: 0, results: resultsSent, characters: charactersSent });
  return { parts, modelHashes: [...models] };
}

// Reads with which an agent starts or resumes its work, often after its context was compacted: after one, the next
// write sends its fixed guidance in full. Reading one region of the outline is not a new start.
export const REORIENTING_TOOLS = Object.freeze({
  life_modeling_context: () => true,
  life_saved_work_list: () => true,
  life_construction_replay: () => true,
  life_construction_import: () => true,
  life_model_outline: (input) => !input?.focusEventId,
});
export function afterReorienting(name, input) {
  if (REORIENTING_TOOLS[name]?.(input)) sent.clear();
}

// Forget what this process has sent, so each fixed text goes in full next time.
export function forgetSentRepeats() { sent.clear(); latest.clear(); }

export function leanImportanceReport(report, touchedScaleIds) {
  if (!leanResultsEnabled() || !report || !Array.isArray(report.scales)) return report;
  const touched = new Set(touchedScaleIds);
  const others = report.scales.filter((scale) => !touched.has(scale.scale));
  if (!others.length) return report;
  return { ...report, scales: report.scales.filter((scale) => touched.has(scale.scale)),
    otherScales: others.map(({ scale, judged, unjudgedCount }) => ({ scale, judged, ...(unjudgedCount ? { unjudgedCount } : {}) })),
    otherScalesNote: 'Scales this call did not touch, with their counts; life_meaning_query with collections importance_scales and event_importance reads them whole.' };
}
