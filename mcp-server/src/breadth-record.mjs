// An answer to the breadth check (breadth.mjs) as one recorded step: what was considered, whether a process now follows
// it, and why.
//
// The answer is a concept of the model, so every write's report reads it: its label names what was considered, such as
// "Independent states", its boundary holds the reason, and its provenance the candidate it answers, the signals it was
// given with, the answer and, when one does, the process that follows it. The tool adds that one concept and never
// edits a process or another record, so a world on the parent revision can adopt the revision. Given the graph, one
// decision note held by the modeler records the same answer, linked to the concept.
//
// It refuses only an answer that contradicts the model: a process that does not exist, or Events said to be linked
// while none of them names a process. It never asks for more before the answer can be recorded.
import * as z from 'zod/v4';
import { applyModelChange } from './model-change.mjs';
import { notesStored, recordUnderstanding, requestIdTaken } from './construction-record.mjs';
import { boundGraphResult, rebindNarrativeGraph } from './narrative-rebind.mjs';
import { headWhenSent, inTurn, resolveAppendHead } from './graph-head.mjs';
import { PROCESS_ID, VALUE_TAGS } from './values-record.mjs';
import { questionModel } from './model-questions.mjs';
import { BREADTH_ANSWERS, breadthAnswers, breadthCheck, breadthLine, signalsLine } from './breadth.mjs';
import { BREADTH_ANSWER_LINE, BREADTH_CANDIDATE_LINE, FOLLOWED_LINE } from './carve-lines.mjs';
import { TREE_CANDIDATE, treeSignals } from './process-tree.mjs';
import { LOOSE_CANDIDATE, looseSignals } from './process-root.mjs';
import { AREA_ANSWERS, AREA_PREFIX, PLAN_LINE, areaSignalsLine, areasLine, areasReview, headed, roundStart } from './areas.mjs';

const MARK = 'life_breadth_record';
const MEANING_SCHEMA = 'life-sim-rust-meaning-model/v1';
const id = z.string().trim().min(1).max(256);
const hash = z.string().regex(/^[a-f0-9]{64}$/u);
const text = (max) => z.string().trim().min(1).max(max);
// The keys the check gives: a group of Events, a remainder of a series or Cut, or a carve's open completeness; and the
// whole-tree review, tree:whole, which reads the tree of processes as a whole; and tree:loose, the answer that what
// sits directly inside the whole belongs there; and area:<key>, an area of the review of areas (areas.mjs). The ids in
// them are the model's own, which may hold spaces.
const CANDIDATE = /^(?:events:.+|remainder:.+:[a-z0-9_]+|gap:.+|tree:whole|tree:loose|area:[a-z]+)$/u;
// The engine holds a text field to 1,024 bytes: a field is clipped by bytes, and the whole reason is kept across as many
// provenance lines as it needs.
const FIELD_BYTES = 1_000;
const clip = (value, max = FIELD_BYTES) => {
  const flat = String(value ?? '').replace(/\s+/gu, ' ').trim();
  if (Buffer.byteLength(flat, 'utf8') <= max) return flat;
  let out = ''; for (const character of flat) { if (Buffer.byteLength(`${out}${character}…`, 'utf8') > max) break; out += character; }
  return `${out}…`;
};
const chunks = (value, head, max = FIELD_BYTES) => {
  const lines = []; let line = head;
  for (const character of String(value ?? '').replace(/\s+/gu, ' ').trim()) {
    if (Buffer.byteLength(`${line}${character}`, 'utf8') > max) { lines.push(line); line = 'why, continued: '; }
    line += character;
  }
  return [...lines, line];
};

export const breadthRecordSchema = z.object({
  requestId: id,
  previousModelHash: hash,
  holder: id.describe('Whose answer this is, such as the model you are.'),
  tag: z.enum(VALUE_TAGS).describe('What the answer rests on: source, inferred, invented, exploring or sketch.'),
  candidate: z.string().trim().min(1).max(600).regex(CANDIDATE, 'A candidate is a key the breadth check gives, such as events:importance.dim.politics, remainder:<series>:<answer> or gap:<carve>, tree:whole for a whole-tree review, tree:loose for what sits directly inside the whole, or area:<key> for an area of the review of areas.')
    .describe('The candidate the breadth check named, by its key, tree:whole for a whole-tree review, tree:loose for what sits directly inside the whole, or area:<key> for an area of the review of areas.'),
  answer: z.enum([...BREADTH_ANSWERS, 'later']).describe('linked: its Events now name processes the model has; modeled: a process now follows it (name it in process), or for an area the model now holds it; not_modeled: considered and not followed, for the reason given; later, for an area only: left for a later round, with plan.'),
  concept: z.object({
    id: z.string().regex(PROCESS_ID).optional().describe('An id for the answer; one is made from the candidate when left out.'),
    label: text(300).describe('What was considered, in a few words, such as Independent states or Army size.'),
  }).strict(),
  process: id.optional().describe('For modeled: the process that now follows it, which the model has.'),
  reason: text(4_000).describe('Why: what the candidate showed, and for not_modeled why it is not worth following for what this model is for. For an area: what you found when you looked, what is there and what is missing.'),
  plan: text(4_000).optional().describe('For an area answered later: what you will add there in a later round, concretely enough to start from.'),
  graph: z.object({ graphHash: hash, accessScopes: z.array(id).min(1).max(64) }).strict().optional()
    .describe('The Understanding Graph bound to this model or an earlier revision of it: it is rebound to the new revision, and the answer recorded as a decision note.'),
}).strict();

// The model change: one concept for the answer, and the earlier answer to the same candidate withdrawn. Read against the
// scoped model, so a hidden process is neither named nor counted.
export function breadthChange(model, input, { view = null } = {}) {
  if (input.candidate.startsWith(AREA_PREFIX)) return areaChange(model, input, view);
  if (input.answer === 'later') throw new Error('later answers an area of the review of areas (candidate area:<key>). Answer this candidate linked, modeled or not_modeled.');
  const mm = model.meaning_model ?? {};
  const scoped = questionModel(model, []);
  const processes = new Map((model.processes ?? []).map((process) => [process.id, process]));
  const label = (processId) => processes.get(processId)?.scale?.label ?? processId;
  const check = breadthCheck(scoped, { label });
  const tree = input.candidate === TREE_CANDIDATE;
  const loose = input.candidate === LOOSE_CANDIDATE;
  const item = tree ? treeSignals(scoped) : loose ? looseSignals(scoped) : check.all.get(input.candidate) ?? null;
  if (tree && input.answer === 'linked') throw new Error('linked answers a group of Events. A whole-tree review is answered modeled, naming a process you opened, or not_modeled, saying why nothing more is worth following now.');
  if (loose && input.answer === 'linked') throw new Error('linked answers a group of Events. What sits directly inside the whole is answered modeled, naming the whole you opened between, or not_modeled, saying why they belong directly inside it.');
  if (input.answer === 'modeled' && (input.candidate.startsWith('events:') || tree || loose) && !input.process) throw new Error(`modeled says ${tree ? 'the review opened a process' : loose ? 'a whole was opened between' : 'a process now follows it'}: name that process in process.`);
  if (input.process && !processes.has(input.process)) throw new Error(`process names ${input.process}, which the model does not have: open it first (life_values_record with a measure and dated values), then record the answer.`);
  if (input.answer === 'linked') {
    if (!input.candidate.startsWith('events:')) throw new Error(`linked answers a group of Events. ${input.candidate.startsWith('remainder:') ? 'A remainder is opened with a conditioned series (modeled) or kept as one share (not_modeled).' : 'A carve\'s open completeness is answered by carving again (modeled) or by saying why it stays as it is (not_modeled).'}`);
    // The Events it answers for are the group's loose ones: while any still names no process, they are not linked.
    if (item && item.events > 0) throw new Error(`linked says the group's Events now name processes, but ${item.events} Event(s) ${item.where} still name none, such as ${item.examples.map((example) => example.label).join('; ')}: name in each the process it changes (life_model_revise), or answer not_modeled for those not worth following.`);
  }
  const conceptId = input.concept.id ?? `breadth.${input.candidate.replace(/[^A-Za-z0-9._-]+/gu, '.').replace(/^\.+|\.+$/gu, '')}`.slice(0, 200);
  const concepts = new Map((mm.concepts ?? []).map((concept) => [concept.id, concept]));
  const answers = breadthAnswers(model);
  const existing = concepts.get(conceptId);
  if (existing && !existing.withdrawn) {
    const answered = [...answers.values()].find((answer) => answer.concept === conceptId);
    if (!answered) throw new Error(`concept.id names ${conceptId}, a concept of the model that is not an answer to the breadth check: give the answer an id of its own.`);
    if (answered.candidate !== input.candidate) throw new Error(`concept.id names ${conceptId}, the answer to ${answered.candidate}: give the answer to ${input.candidate} an id of its own.`);
  }
  const earlier = answers.get(input.candidate);
  const signals = item ?? { events: 0, quantities: 0, share: 0 };
  const concept = {
    id: conceptId, label: clip(input.concept.label), differentia: [], boundary: clip(input.reason), state_schema: {}, direction_families: [], observation_methods: [],
    provenance: [`${input.tag}: ${MARK} by ${input.holder}`, `${BREADTH_CANDIDATE_LINE}${input.candidate}`, signalsLine(signals), `${BREADTH_ANSWER_LINE}${input.answer}`,
      ...(input.process ? [`${FOLLOWED_LINE}${input.process}`] : []), ...chunks(input.reason, 'why: ')],
  };
  const withdrawn = earlier && earlier.concept !== conceptId && concepts.get(earlier.concept)
    ? [{ ...structuredClone(concepts.get(earlier.concept)), withdrawn: { reason: clip(`Answered again as ${conceptId}: ${input.reason}`), superseded_by: [conceptId] } }] : [];
  const change = { reason: input.reason, provenance: [MARK, `holder:${input.holder}`], upsert: { concepts: [concept, ...withdrawn] } };
  return { change, plan: { conceptId, item, earlier, check } };
}

// The process an answer names, when the model has it. Another candidate is refused with one it lacks (breadthChange); an
// area is answered without it.
const followedBy = (model, input) => (input.process && (model.processes ?? []).some((process) => process.id === input.process) ? input.process : null);

// An answer to one area of the review of areas (areas.mjs): what was found there, and whether the model now holds it,
// it is left for a later round with a plan, or it is not followed here. Refused only where it contradicts the model:
// modeled for an area the model holds nothing of, and later again for an area left for a later round in an earlier
// round with nothing changed there since.
function areaChange(model, input, view) {
  const round = roundStart(model);
  const review = areasReview(questionModel(model, []), { view, round });
  const area = review.areas.find((item) => item.candidate === input.candidate);
  if (!area) {
    throw new Error(`${input.candidate} is not an area of the review on this model. Its areas: ${review.areas.map((item) => item.candidate).join(', ')}${view ? '' : '; with graph given, the areas read from the Understanding Graph are answered too (area:thinking; with a text, area:text; with the author add-on, area:author)'}.`);
  }
  if (!AREA_ANSWERS.includes(input.answer)) throw new Error('An area is answered modeled (the model now holds it), later (with plan: what you will add in a later round) or not_modeled (why it is not followed here).');
  if (input.answer === 'later' && !input.plan) throw new Error('later says the area is left for a later round: say in plan what you will add there then, concretely enough to start from.');
  if (input.answer === 'modeled' && area.empty) throw new Error(`modeled says the model now holds it, and it holds none of it: ${area.missing?.what ?? area.holds[0]} Record it first (${area.missing?.write ?? area.write}), or answer later with a plan, or not_modeled with why it is not followed here.`);
  if (input.answer === 'later' && area.answer?.answer === 'later' && area.answer.earlierRound && !area.answer.moved) {
    throw new Error(`You left ${area.title} for a later round at revision ${area.answer.revision} (${area.answer.plan ?? area.answer.found}), and nothing there has changed since. This is that later round: add to the model there now (${area.write}), or answer not_modeled and say why it is not followed after all.`);
  }
  const mm = model.meaning_model ?? {};
  const conceptId = input.concept.id ?? `breadth.area.${input.candidate.slice(AREA_PREFIX.length)}`;
  const concepts = new Map((mm.concepts ?? []).map((concept) => [concept.id, concept]));
  const answers = breadthAnswers(model);
  const existing = concepts.get(conceptId);
  if (existing && !existing.withdrawn) {
    const answered = [...answers.values()].find((answer) => answer.concept === conceptId);
    if (!answered || answered.candidate !== input.candidate) throw new Error(`concept.id names ${conceptId}, which is not the answer to ${input.candidate}: give the answer an id of its own, or leave concept.id out.`);
  }
  const earlier = answers.get(input.candidate);
  const revision = (model.revision?.number ?? 0) + 1;
  const concept = {
    id: conceptId, label: clip(input.concept.label), differentia: [], boundary: clip(input.reason), state_schema: {}, direction_families: [], observation_methods: [],
    provenance: [`${input.tag}: ${MARK} by ${input.holder}`, `${BREADTH_CANDIDATE_LINE}${input.candidate}`, areaSignalsLine(area.signals, revision), `${BREADTH_ANSWER_LINE}${input.answer}`,
      ...(followedBy(model, input) ? [`${FOLLOWED_LINE}${input.process}`] : []), ...(input.answer === 'later' ? headed(input.plan, PLAN_LINE) : []), ...chunks(input.reason, 'why: ')],
  };
  const withdrawn = earlier && earlier.concept !== conceptId && concepts.get(earlier.concept)
    ? [{ ...structuredClone(concepts.get(earlier.concept)), withdrawn: { reason: clip(`Answered again as ${conceptId}: ${input.reason}`), superseded_by: [conceptId] } }] : [];
  const change = { reason: input.reason, provenance: [MARK, `holder:${input.holder}`], upsert: { concepts: [concept, ...withdrawn] } };
  return { change, plan: { conceptId, item: { kind: 'area', ...area.signals, revision }, earlier, check: null, area } };
}

export function recordBreadth(service, raw) {
  return inTurn(service, raw?.graph?.graphHash, () => storeBreadth(service, raw));
}

async function storeBreadth(service, raw) {
  const input = breadthRecordSchema.parse(raw);
  const { model: stored } = await service.inspectModel({ modelHash: input.previousModelHash, includeDefinition: true });
  const previous = stored.meaning_model ? stored : { ...stored, meaning_model: { schema: MEANING_SCHEMA } };
  // An area may be read from the Understanding Graph (the thinking, a text): with graph given, it is read with it.
  const areaView = input.candidate.startsWith(AREA_PREFIX) && input.graph
    ? await service.queryNarrativeGraph({ graphHash: input.graph.graphHash, mode: 'full', includeContent: true, accessScopes: [...new Set(input.graph.accessScopes)].sort() }).catch(() => null) : null;
  const { change, plan } = breadthChange(previous, input, { view: areaView });
  const { successor, summary } = applyModelChange(previous, input.previousModelHash, change);
  const revised = await service.reviseModel({ requestId: input.requestId, previousModelHash: input.previousModelHash, model: successor });
  const modelHash = revised.modelHash;
  const follows = followedBy(previous, input);
  const next = [];
  if (plan.area) {
    if (input.answer === 'later') next.push(`Left for a later round: ${plan.area.title}. The next round starts from it: ${input.plan}`);
    const line = areasLine(areasReview(questionModel(successor, []), { view: areaView, round: roundStart(previous) }));
    if (line) next.push(line);
  } else if (!plan.item) next.push(`The breadth check does not name ${input.candidate} on this model now; the answer is recorded with no evidence, so the candidate comes back only once it has at least two Events or quantities, or a share of 0.05 or more.`);
  if (input.process && !follows) next.push(`The model has no process ${input.process}, so the answer is recorded without it: open it (life_values_record with a measure and dated values) and answer the area again, naming it.`);
  if (input.answer === 'modeled' && follows) next.push(`${follows} follows it now: give it a measure and at least two dated values if it has not got them (the number test), and name it in the process_ids of the Events that change it.`);
  if (input.answer === 'modeled' && input.candidate.startsWith('remainder:')) next.push('Open the remainder with a conditioned series: life_series_record with conditionedOn naming the series and its remainder answer.');
  const after = plan.area ? null : breadthLine(breadthCheck(questionModel(successor, []), { label: (processId) => successor.processes.find((process) => process.id === processId)?.scale?.label ?? processId }));
  if (after) next.push(after);
  const result = { ...revised, schema: 'meaning-model-breadth-record/v1', previousModelHash: input.previousModelHash, modelHash, revisedByChange: true, change: summary,
    breadth: { candidate: input.candidate, answer: input.answer, conceptId: plan.conceptId, ...(follows ? { process: follows } : {}),
      signals: plan.area ? { ...plan.area.signals, revision: plan.item.revision } : plan.item?.kind === 'tree' || plan.item?.kind === 'loose' ? { processes: plan.item.processes, revision: plan.item.revision } : { events: plan.item?.events ?? 0, quantities: plan.item?.quantities ?? 0, share: plan.item?.share ?? 0 },
      ...(plan.area && input.answer === 'later' ? { plan: input.plan } : {}), ...(plan.earlier && plan.earlier.concept !== plan.conceptId ? { replaced: plan.earlier.concept } : {}) },
    graph: null, next };
  if (!input.graph) return result;
  // The graph: rebound to the revision first, so the note can name the concept it added; each step has its own request
  // id, and a failed step says what to call next.
  const scopes = [...new Set(input.graph.accessScopes)].sort();
  try {
    const prior = service.narrativeRevisionReceipt?.(`${input.requestId}:rebind`) ?? null;
    const head = prior ? { graphHash: prior.previousGraphHash } : await resolveAppendHead(service, input.graph.graphHash, `${input.requestId}:rebind`);
    const bind = (at) => rebindNarrativeGraph(service, { requestId: `${input.requestId}:rebind`, graphHash: at, modelHash, accessScopes: scopes, reason: clip(`Breadth check answered: ${input.reason}`, 4_000) })
      .catch((error) => { if (/already bound to this model/u.test(error.message)) return { graphHash: at }; throw error; });
    // Sent together with a call that has since bound the graph to another branch of the model: this branch keeps its
    // graph from the revision named, as the model keeps both, and the note is stored.
    const rebound = await bind(head.graphHash).catch((error) => { if (head.graphHash === input.graph.graphHash || !headWhenSent(input.graph.graphHash)) throw error; return bind(input.graph.graphHash); });
    const base = await resolveAppendHead(service, rebound.graphHash, `${input.requestId}:note`);
    const written = await recordUnderstanding(service, { graphHash: base.graphHash, requestId: `${input.requestId}:note`, accessScopes: scopes, holder: input.holder, notes: [{
      nodeId: `note.${plan.conceptId}.r${successor.revision.number}`, kind: plan.area && input.answer === 'later' ? 'question' : 'decision',
      title: clip(plan.area ? `${input.answer === 'later' ? 'Left for a later round' : 'Review of areas'}: ${plan.area.title}: ${input.concept.label}` : plan.item?.kind === 'tree' ? `Whole-tree review: ${input.concept.label}` : plan.item?.kind === 'loose' ? `Directly inside the whole: ${input.concept.label}` : `Breadth check: ${input.concept.label} ${input.answer === 'not_modeled' ? 'is not followed' : input.answer === 'linked' ? 'is linked' : 'is followed'}`, 300),
      text: [plan.area ? `The review of areas, ${plan.area.title}. The model held then: ${plan.area.holds.join(' ')}${input.answer === 'later' ? ` Left for a later round: ${input.plan}` : ''}` : plan.item?.kind === 'tree' ? `The whole-tree review read the tree of processes, ${plan.item.processes} processes at revision ${plan.item.revision}.`
        : plan.item?.kind === 'loose' ? `${plan.item.processes} processes sat directly inside the whole at revision ${plan.item.revision}.` : `The breadth check named ${input.candidate}${plan.item?.where ? ` (Events ${plan.item.where})` : ''}.`,
        `Answer: ${input.answer.replace('_', ' ')}${follows ? `, followed by ${follows}` : ''}.`, '', input.reason].join('\n'),
      about: [{ record: `concept:${plan.conceptId}` }, ...(follows ? [{ record: `process:${follows}` }] : [])],
      data: { schema: 'meaning-model-breadth-record/v1', candidate: input.candidate, answer: input.answer, conceptId: plan.conceptId, ...(follows ? { process: follows } : {}), ...(plan.area && input.answer === 'later' ? { plan: input.plan } : {}) } }] });
    return boundGraphResult({ ...result, graph: { graphHash: written.graphHash, previousGraphHash: input.graph.graphHash,
      noteIds: written.nodeIds } }, rebound.revisionCheck);
  } catch (error) {
    return { ...result, partial: true, failure: { message: error.message },
      next: [requestIdTaken(error) ? `The model revision is registered (${modelHash}). The decision note that requestId ${input.requestId} recorded before stands, and that of this call, which says something else, was not recorded: record it with life_understanding_record under a new requestId.` : notesStored(error) ? `The model revision is registered (${modelHash}). The decision note recorded for it before stands, and this call added none: if it says something else, record that with life_understanding_record under a new requestId.` : `The model revision is registered (${modelHash}), but the decision note was not recorded: call life_breadth_record again with exactly the same input, requestId included, or record the note with life_understanding_record.`, ...next] };
  }
}

export const breadthRecordDescription = 'Answer the breadth check in the values report: is something changing that no process follows? Name the candidate by the key the check gives (a group of Events, a remainder, a carve\'s open completeness, or tree:whole for the whole-tree review, after reading the tree of processes whole) and answer linked (its Events now name processes the model has), modeled (a process now follows it, named in process) or not_modeled (considered and not followed, with why). The answer is recorded in the model as one concept for what was considered, so the check leaves the candidate out until its evidence grows by half, and by at least two (tree:whole comes back when the tree has grown by a quarter, and by at least three processes, or fifty revisions have passed); given the graph, it is also recorded as a decision note. It edits no process: link Events with life_model_revise and open processes with life_values_record, before or after. It also takes your answer to one area of the review of areas (candidate area:<key>, as life_model_questions and the report\'s Review of areas line name it): reason says what you found when you looked, what is there and what is missing; answer modeled when the model now holds it, later with plan (what you will add there in a later round: the next round starts from it and finds it due), or not_modeled with why it is not followed here. Give graph for the areas read from the Understanding Graph (your own thinking, the text, the author); a later answer is then also recorded as a question note.';

export function registerBreadthTools(server, service, { toolResult }) {
  server.registerTool(MARK, {
    description: breadthRecordDescription,
    inputSchema: breadthRecordSchema,
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async (input) => toolResult(await recordBreadth(service, input)));
}
