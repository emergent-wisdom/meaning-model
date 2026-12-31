import { thinkInTheModelInstructions } from './model-questions.mjs';
import { constructionRecordInstructions } from './construction-principles.mjs';
import { readFile } from 'node:fs/promises';
import { ResourceTemplate } from '@modelcontextprotocol/server';
import * as z from 'zod/v4';
import { applyOperations, equivalenceSchema, FIT_LABELS, meaningModelFragment, normalizeOntology, ONTOLOGY_KINDS, operationSchema, renderOntologyTree, validateOntology } from './alien-ontology.mjs';
import { digest, findTargetLeaks, ISOLATION, PROVENANCE, readSearch, RECORD_SCHEMA, requireProblem, SEARCH_NODE_TYPE, sortedScopes, storeRecords, targetTerms, understandingRootId } from './alien-search.mjs';
import { buildTask, CANDIDATE_LIMITS, latestWorldModel, mechanismLabel, modellingOn, POPULATION_STATES, SIGNATURE_AXES, storedTask, TASK_ROLES, verifyTaskRef, worldOperatorSchema } from './alien-tasks.mjs';
import { checkConflicts, checkModelParts, drawnValue, drawSeeds, measureValue, RUN_LIMITS, runModel, runTable, scenarioData, scenarioVariants, summarise, summaryText, variantDefinition, withRunEngine, worldDefinition, worldModelData } from './alien-runs.mjs';
import { diagnoseSearch, mechanismCondition, ontologyGaps } from './alien-diagnose.mjs';
import { runEstimatorRequest } from './estimator-receipts.mjs';
import { expandTexInputs, serveReadableResource } from './modeling-guidance.mjs';
import { PURE_AXES, PURE_STATUSES, cardsFor, checkVerification, levelOf, probeAt, pureResult } from './alien-verify.mjs';
import { textStart } from './paging.mjs';
import { withAbsentTools } from './tool-guides.mjs';

const RESOURCE_URI = 'life-sim://addon/alien';
const RECORD_SCHEMA_URI = `${RESOURCE_URI}/record-schema/{kind}`;
export const ALIEN_PAPER_URI = 'life-sim://theory/ontology-of-the-alien';
const id = z.string().trim().min(1).max(256).regex(/^[A-Za-z0-9][A-Za-z0-9._:-]*$/u, 'Use letters, digits, dot, underscore, colon or hyphen.');
const hash = z.string().regex(/^[a-f0-9]{64}$/u);
const scopes = z.array(id).min(1).max(64);
const prose = (max) => z.string().trim().min(1).max(max);
const share = z.number().min(0).max(1);
const isolation = z.enum(ISOLATION);
const ruleId = z.string().regex(/^R[1-9][0-9]?$/u, 'Rule ids are R1, R2, ...');
const modelRefKinds = { process: ['processes', 'process'], law: ['laws', 'law'], claim: ['initial_claims', 'claim'],
  referent: ['meaning_model.referents', 'referent'], event: ['meaning_model.events', 'event'], cut: ['meaning_model.normalized_cuts', null],
  concept: ['meaning_model.concepts', 'concept'], abstract_cut: ['meaning_model.abstract_cuts', 'abstract_cut'],
  event_relation: ['meaning_model.event_relations', 'event_relation'], binding: ['meaning_model.event_referent_bindings', 'event_referent_binding'],
  realization: ['meaning_model.realizations', 'realization'] };
const modelRef = z.string().max(1_024).regex(new RegExp(`^(${Object.keys(modelRefKinds).join('|')}):\\S+$`, 'u'), 'Use kind:id, for example process:<id> or referent:<id>.');
const sumsToOne = (values) => Math.abs(values.reduce((total, value) => total + value, 0) - 1) <= 1e-9;

export const alienInstructions = `Every role output is a graph record; also record your own curation reasons, plans and doubts with life_understanding_record, linked to the records they concern, and replay a search with life_construction_replay before continuing it. The alien add-on runs world-diversity search from Ontology of the Alien inside Meaning Model. It builds invented worlds, solves the problem inside them, compiles the operative mechanisms back into the problem's domain, and curates what it finds in revisable ontologies that steer the next world.
The method has three parts. (1) Invented worlds find kinds of solutions nobody has thought of. (2) The curated ontologies categorize every candidate in a graph: a curator can carve kinds under a lens before any candidate fills them, the diagnosis names the kinds no candidate realizes yet, and a commission with targetConceptIds forces the next explorer or world into one. (3) PURE with Fractal Intelligence verifies a candidate: Parsimony, Novelty, Realizable and Expansive, each judged by its own verifier task in its own context, each decomposed into probes as deep as Fractal Intelligence's marginal-value rule says, and a probe can be opened as its own verifier task. The server computes the PURE result: verified only when every axis is.
Read ${RESOURCE_URI} and follow the returned role task instructions. ${ALIEN_PAPER_URI} is optional background for the method and its evidence boundary.
Roles and what each may see. The server writes and stores every task with life_alien_task; the partition is in the task text itself:
- builder: a seed word and optional departures or a commission; never the problem
- world_modeller (world modelling on, the default): the recorded world and the engine's model vocabulary; never the problem. It writes the world's laws as processes and laws, which the server runs
- solver_frame (world modelling on): the world, its model in words, a run of it and the problem statement. It sets the problem inside the model, with a measure and up to three interventions, which the server runs whole and without each part
- solver: the recorded world, the problem statement and its constraints, and with world modelling its scenario's runs, but not the problem's context, why the world exists or what happens next
- compiler: world, solution and problem; it keeps the strangest element. Its population state is none (the paper's condition F), a Semantic Tabu archive (G) or the curated map (H)
- explorer: the problem with no world, optionally with a random-word cue, and population state none, tabu or map (uncued conditions target_only, A, B; with a cue C, D, E)
- curator: owns the mechanism ontology and the claimed-outcome ontology and decides admission
- world_curator: codes each world's causal signature and owns the regime ontology, still without the problem
- transfer: maps a mechanism's roles onto the bound target model. Optionally, to try a mechanism against our world, bind a model of it as the target: an existing world history, that history opened deeper where the mechanism would act, or a new model built for the purpose; then follow the mechanism there with fit Cuts over time
- verifier: one PURE axis of one mechanism or transfer, with the problem but never another axis's verdict; with deepen it opens one probe of an earlier check as its own question
Run builder, world_modeller, solver_frame, solver, compiler, explorer, world_curator and verifier tasks in fresh contexts that see only the task and the complete unchanged Meaning Model grammar, for example separate subagents. Supply the grammar separately or provide grammar-only reader access; do not include the target, workflow guide, other role packets or population records beyond what that task permits. For compiler and explorer this preserves the selected none, tabu or map population state without prior candidates leaking through caller memory. When you cannot, do the step yourself and record same_context honestly; context isolation is then not established, and target blindness remains procedural.
Loop: life_alien_search_start (problem and target model) -> builder task -> record world with its taskNodeId -> (world modelling on: world_modeller task -> record world_model -> solver_frame task -> record scenario ->) solver task -> record solution -> world_curator task -> life_alien_ontology_revise (worlds) -> compiler task -> record mechanism -> curator tasks (mechanisms, outcomes) -> life_alien_ontology_revise -> life_alien_search_diagnose -> record a commission for the gap you judge most useful -> the next builder task takes commissionNodeId. Transfer the mechanisms you want to develop, verify each with four verifier tasks (parsimony, novelty, realizable, expansive), opening probes deeper where the marginal-value rule says, record assessments, and record a selection when the user wants a single idea, a diverse portfolio or a weighted set. Read the whole search with life_alien_atlas.
Check curator decisions with life_alien_decision_check, a second judge that sees the candidate and the concepts but not the curator's reasons (Jev when MEANING_MODEL_ESTIMATOR is set). Reuse target-blind worlds from another search with life_alien_worlds_export and life_alien_worlds_import; the importing search starts at the solver.\nNumbers follow the Meaning Model rule: a graded fit is a fit Cut with a question, unit and remainder; a weighted selection is an allocation with a remainder; ontology fit is categorical, and a candidate between families may also carry a graded membership Cut.
The server checks structure: stored task provenance, rule and role bindings, ontology references and acyclicity, the admission guard, model references, Cut sums, and target terms in target-blind tasks. It does not judge whether a world is coherent, whether two mechanisms are equivalent, or whether an idea works; a PURE verdict is a model-judged screening of an idea, not evidence that it works. Worlds are textual thought experiments, not simulations; a transfer records an idea and its mapping, not evidence. Develop an unusual branch before judging it on familiarity.`;

const searchStartSchema = z.object({
  requestId: id,
  modelHash: hash.nullable().default(null).describe('Target model for a new search graph. Build or register it first; transfers bind roles to its records.'),
  graphId: id.nullable().default(null).describe('Identifier of the new graph when modelHash is given.'),
  graphHash: hash.nullable().default(null).describe('Instead of modelHash: add the search to this existing graph, bound to its model.'),
  searchId: id.describe('Node ID of the search root.'),
  title: prose(200),
  problem: z.object({
    statement: prose(4_000), context: z.string().max(12_000).default(''), constraints: z.array(prose(1_000)).max(20).default([]),
    targetTerms: z.array(prose(120)).max(100).default([]).describe('Words or phrases that would disclose the target to a builder. Always checked.'),
    deriveTargetTerms: z.boolean().default(true).describe('Also derive content words from the statement. Context words are not derived; list them in targetTerms.'),
  }).strict(),
  authorId: id,
  accessScopes: scopes.describe('Author scope for the problem and every record of this search.'),
  worldModelling: z.enum(['on', 'off']).default('on').describe('on (default): every world is also written as a model the engine runs, and the solver sets the problem inside it and runs its interventions before solving. off: worlds stay text, as in searches started before 0.16.0.'),
}).strict().superRefine((input, context) => {
  if ((input.modelHash === null) === (input.graphHash === null)) context.addIssue({ code: 'custom', path: ['modelHash'], message: 'Give exactly one of modelHash (new graph) or graphHash (existing graph).' });
  if (input.modelHash !== null && input.graphId === null) context.addIssue({ code: 'custom', path: ['graphId'], message: 'A new search graph needs graphId.' });
});

const taskSchema = z.object({
  graphHash: hash, requestId: id, nodeId: id.nullable().default(null).describe('Node ID for the stored task; defaults to task.<requestId>.'),
  searchRootId: id, authorId: id, accessScopes: scopes,
  role: z.enum(TASK_ROLES),
  inputs: z.object({
    slot: z.number().int().min(0).max(100_000).nullable().optional().describe('builder: draw slot; omit for the lowest slot neither held by a world nor reserved by a prepared builder task.'),
    seedWord: id.nullable().optional().describe('builder: a supplied seed; omit to draw from the bank.'),
    seedSalt: id.nullable().optional().describe('builder: draw again with this salt; the world records it.'),
    operators: z.array(worldOperatorSchema).max(6).optional().describe('builder: departures composed with the seed.'),
    commissionNodeId: id.nullable().optional().describe('builder (new_world), compiler (retry) or explorer commission.'),
    populationState: z.enum(POPULATION_STATES).optional().describe('compiler (default none) or explorer (default map): none, tabu or map. Retries inherit the original task unless explicitly overridden.'),
    cueWord: id.nullable().optional().describe('explorer: a cue word to use; null explicitly removes an inherited retry cue.'), drawCue: z.boolean().optional().describe('explorer: draw a new cue word from the bank, including on a retry.'),
    ontology: z.enum(['mechanisms', 'outcomes']).optional().describe('curator: which ontology the decision concerns (default mechanisms).'),
    worldNodeId: id.optional(), solutionNodeId: id.optional(), subjectNodeId: id.optional(), mechanismNodeId: id.optional(),
    worldModelNodeId: id.optional().describe('solver_frame: the world model the problem is set in.'),
    scenarioNodeId: id.optional().describe('solver: the scenario whose runs the solver reads. Required while world modelling is on, unless the modeller declined the world.'),
    feedback: z.string().trim().min(1).max(16_000).optional().describe('world_modeller or solver_frame: why earlier attempts were refused (every refusal so far, so a fix is not undone), with the latest attempt, so the retry can correct them.'),
    axis: z.enum(PURE_AXES).optional().describe('verifier: the PURE axis this task checks, one per task: parsimony, novelty, realizable or expansive.'),
    deepen: z.object({ verificationNodeId: id, probePath: z.array(z.number().int().min(0).max(23)).min(1).max(12) }).strict().nullable().optional()
      .describe('verifier: open one probe of an earlier verification of the same subject and axis as its own check, as deep as Fractal Intelligence\'s marginal-value rule says.'),
  }).strict().default({}),
}).strict();

const taskRefSchema = z.object({ role: z.enum(TASK_ROLES), graphHash: hash, inputs: z.record(z.string(), z.json()), taskHash: hash }).strict();
const candidateSchema = z.object(Object.fromEntries(Object.entries(CANDIDATE_LIMITS).map(([field, limit]) => [field, prose(limit)]))).strict();
// A graded fit is a Cut: one declared comparison unit divided among matches, does not match and an unresolved remainder.
const fitCutSchema = z.object({
  question: prose(400).describe('The comparison question, for example how the comparison budget of this role alignment divides.'),
  unit: prose(200).describe('The one divided unit, for example one comparison budget over the mechanism roles.'),
  matches: share, doesNotMatch: share, remainder: share,
}).strict().refine((cut) => sumsToOne([cut.matches, cut.doesNotMatch, cut.remainder]), 'A fit Cut divides one unit: matches, doesNotMatch and remainder sum to 1.')
  .describe('matches, doesNotMatch and remainder must sum to 1 (tolerance 1e-9).');

// A probe: one sub-question an axis opened, its finding and status, and the probes it opened in turn.
const probeSchema = z.lazy(() => z.object({ probe: prose(600), finding: prose(2_000), status: z.enum(PURE_STATUSES),
  probes: z.array(probeSchema).max(12).default([]) }).strict());

const recordData = {
  world: z.object({
    title: prose(200), text: prose(64_000).describe('The builder output, verbatim.'), principle: prose(4_000),
    rules: z.array(z.object({ id: ruleId, statement: prose(2_000) }).strict()).min(1).max(12),
    society: z.string().max(8_000).default(''), easy: z.array(prose(1_000)).max(12).default([]), hard: z.array(prose(1_000)).max(12).default([]),
    isolation: z.object({ builder: isolation }).strict(),
  }).strict(),
  solution: z.object({
    worldNodeId: id, text: prose(64_000).describe('The solver output, verbatim.'), citedRuleIds: z.array(ruleId).max(24).default([]),
    scenarioNodeId: id.optional().describe('The scenario the solver read; taken from the solver task when omitted.'),
    runIds: z.array(z.string().min(1).max(200)).max(16).optional().describe('The scenario runs the solution relies on, for example intervention:a.'),
    isolation: z.object({ solver: isolation }).strict(),
  }).strict(),
  // World modelling: the modeller's model of a world's laws (or its decline), and the solver's scenario with every run.
  world_model: worldModelData,
  scenario: scenarioData,
  mechanism: z.object({
    operator: prose(600),
    roles: z.array(z.object({ id, description: prose(400), worldRuleIds: z.array(ruleId).max(12).default([]) }).strict()).min(2).max(8),
    magicalElements: z.array(z.object({ element: prose(400), fix: z.object({
      kind: z.enum(['invented_technology', 'existing_approximation', 'institutional_substitute', 'unresolved']), text: prose(1_000) }).strict() }).strict()).max(24).default([]),
    strangest: z.object({ element: prose(400), preserved: prose(1_000) }).strict(),
    candidate: candidateSchema,
    selfAudit: z.object({ bottleneckRelief: z.enum(['clear', 'partial', 'none']), fiat: z.enum(['pass', 'borderline', 'fail']),
      capabilityProvenance: z.enum(['direct', 'amplified', 'mixed']), rationale: prose(2_000) }).strict().nullable().default(null),
    isolation: z.object({ compiler: isolation.optional(), explorer: isolation.optional() }).strict().superRefine((value, context) => {
      if (!value.compiler && !value.explorer) context.addIssue({ code: 'custom', path: ['compiler'], message: 'Record compiler isolation, or explorer isolation for an explorer task.' });
      if (value.compiler && value.explorer && value.compiler !== value.explorer) context.addIssue({ code: 'custom', path: ['explorer'], message: 'compiler and explorer isolation must agree when both are supplied.' });
    }).describe('Explorer outputs may use explorer or the legacy compiler key. Both keys must agree if supplied together.'),
  }).strict(),
  commission: z.object({
    addressedTo: z.enum(['new_world', 'explorer']),
    relationToChange: prose(1_000).nullable().default(null), worldAsk: prose(1_000).nullable().default(null),
    operators: z.array(worldOperatorSchema).max(6).default([]), avoidConceptIds: z.array(id).max(32).default([]),
    targetConceptIds: z.array(id).max(16).default([]).describe('Kinds to fill, usually the diagnosis\'s empty kinds: mechanism families or claimed outcomes for an explorer, world regimes for a new world.'),
    rationale: prose(4_000), diagnosis: z.object({ graphHash: hash, diagnosisHash: hash }).strict().nullable().default(null)
      .describe('Optional reference to life_alien_search_diagnose: both hashes identify the diagnosis at that graph revision; the server recomputes it.'),
  }).strict().superRefine((value, context) => {
    // Kinds to fill are an ask of their own: a commission may name only them.
    if (value.addressedTo === 'new_world' && value.worldAsk === null && !value.operators.length && !value.targetConceptIds.length) context.addIssue({ code: 'custom', path: ['worldAsk'], message: 'A new-world commission needs a worldAsk, operators or targetConceptIds.' });
    if (value.addressedTo === 'explorer' && value.relationToChange === null && !value.targetConceptIds.length) context.addIssue({ code: 'custom', path: ['relationToChange'], message: 'An explorer commission needs relationToChange or targetConceptIds.' });
    if (value.addressedTo === 'explorer' && (value.worldAsk !== null || value.operators.length)) context.addIssue({ code: 'custom', path: ['worldAsk'], message: 'worldAsk and operators belong to new-world commissions.' });
  }).describe('new_world requires worldAsk, at least one operator, or targetConceptIds. explorer requires relationToChange or targetConceptIds, with worldAsk null or omitted and operators empty or omitted.'),
  transfer: z.object({
    mechanismNodeId: id,
    roleMap: z.array(z.object({ roleId: id, binding: z.discriminatedUnion('kind', [
      z.object({ kind: z.literal('model'), ref: modelRef, how: prose(1_000) }).strict(),
      z.object({ kind: z.literal('new_component'), description: prose(1_000) }).strict(),
      z.object({ kind: z.literal('unfilled'), reason: prose(1_000) }).strict(),
    ]) }).strict()).min(1).max(8),
    proxies: z.array(z.object({ element: prose(400), label: z.enum(['portable', 'inverse', 'magical']), proxy: prose(1_000),
      asOf: z.string().regex(/^\d{4}-\d{2}-\d{2}$/u, 'Date the judgment as YYYY-MM-DD.') }).strict()).max(24).default([]),
    disanalogies: z.array(prose(1_000)).min(1).max(12),
    candidate: candidateSchema,
    fitCut: fitCutSchema.nullable().default(null),
    evidenceNeeded: z.array(prose(1_000)).min(1).max(12),
  }).strict(),
  assessment: z.object({ subjectNodeIds: z.array(id).min(1).max(32), verdict: prose(120).nullable().default(null), text: prose(8_000) }).strict(),
  // One PURE axis of one candidate, from a verifier task: its status by the axis criterion, and the probes it opened.
  verification: z.object({
    subjectNodeId: id, axis: z.enum(PURE_AXES), status: z.enum(PURE_STATUSES), reason: prose(4_000),
    nearest: prose(1_000).nullable().default(null).describe('novelty: the nearest existing mechanism or practice.'),
    probes: z.array(probeSchema).max(24).default([]),
    isolation: z.object({ verifier: isolation }).strict(),
  }).strict(),
  selection: z.object({
    format: z.enum(['single', 'portfolio', 'weighted']),
    items: z.array(z.object({ nodeId: id, weight: share.nullable().default(null), reason: prose(2_000) }).strict()).min(1).max(50),
    // A weighted selection is an allocation Cut: a declared question and unit, item shares and an explicit remainder.
    allocation: z.object({ question: prose(400), unit: prose(200), remainder: share }).strict().nullable().default(null),
    rationale: prose(4_000),
    preserved: z.array(z.object({ conceptId: id, reason: prose(1_000) }).strict()).max(32).default([]),
  }).strict().superRefine((value, context) => {
    if (value.format === 'single' && value.items.length !== 1) context.addIssue({ code: 'custom', path: ['items'], message: 'A single selection has exactly one item.' });
    const weights = value.items.map((item) => item.weight);
    if (value.format === 'weighted') {
      if (!value.allocation) context.addIssue({ code: 'custom', path: ['allocation'], message: 'A weighted selection is an allocation: give its question, unit and remainder.' });
      else if (weights.some((weight) => weight === null) || !sumsToOne([...weights, value.allocation.remainder])) {
        context.addIssue({ code: 'custom', path: ['items'], message: 'Every item carries a share, and the shares plus the remainder sum to 1. They divide the declared unit; they are not calibrated probabilities.' });
      }
    } else {
      if (weights.some((weight) => weight !== null) || value.allocation) context.addIssue({ code: 'custom', path: ['items'], message: 'Only weighted selections carry shares and an allocation.' });
    }
  }).describe('single requires exactly one item. weighted requires every item weight and allocation; weights plus remainder must sum to 1 (tolerance 1e-9). single and portfolio require weights and allocation to be null or omitted.'),
};
export const RECORD_KINDS = Object.freeze(Object.keys(recordData));

const recordSchema = z.object({
  graphHash: hash, requestId: id, nodeId: id, searchRootId: id, authorId: id, accessScopes: scopes,
  kind: z.enum(RECORD_KINDS),
  taskNodeId: id.nullable().default(null).describe('The stored task this output answers. Required for world (builder), solution (solver) and mechanism (compiler or explorer); optional for transfer.'),
  taskRef: taskRefSchema.nullable().default(null).describe('Earlier form of task provenance, verified by recomputation; use taskNodeId.'),
  data: z.json().describe(`Kind-specific fields. Read ${RECORD_SCHEMA_URI} with kind set to this record's kind for its input JSON Schema and cross-field rules; ${RESOURCE_URI} gives the operational guide.`),
  note: z.string().trim().max(4_000).nullable().default(null),
}).strict();

const reviseSchema = z.object({
  graphHash: hash, requestId: id, nodeId: id, searchRootId: id, authorId: id, accessScopes: scopes,
  ontology: z.enum(ONTOLOGY_KINDS),
  expectedHeadNodeId: id.nullable().describe('The current head revision of this ontology, or null for the first revision.'),
  decision: z.object({
    verdict: z.enum(['admit_new', 'admit_instance', 'equivalent', 'reject_redirect', 'restructure_only']),
    subjectNodeId: id.nullable().default(null), conceptId: id.nullable().default(null), nearestConceptId: id.nullable().default(null),
    equivalence: equivalenceSchema.nullable().default(null),
    fit: z.enum(FIT_LABELS).nullable().default(null).describe('Categorical fit of the subject to its concept, or null.'),
    signature: z.object(Object.fromEntries(SIGNATURE_AXES.map((axis) => [axis, z.object({
      code: z.string().trim().min(1).max(80).describe('A short code that later worlds reuse when they agree on this axis.'),
      note: z.string().trim().min(1).max(600).nullable().default(null) }).strict().nullable()]))).strict().nullable().default(null),
    redirect: z.object({ addressedTo: z.enum(['retry', 'new_world']), relationToChange: prose(1_000), alternatives: z.array(prose(400)).max(8).default([]),
      worldAsk: prose(1_000).nullable().default(null), commissionNodeId: id }).strict().nullable().default(null),
    rationale: prose(4_000),
  }).strict(),
  operations: z.array(operationSchema).max(200).default([]),
  taskNodeId: id.nullable().default(null),
  taskRef: taskRefSchema.nullable().default(null),
  isolation: z.object({ curator: isolation }).strict().default({ curator: 'same_context' }),
}).strict();

// An import records a library's regimes and the classification of all its worlds as one revision, however many they are.
const importedRegimesSchema = reviseSchema.extend({ operations: z.array(operationSchema) });

const readSchema = z.object({ graphHash: hash, searchRootId: id, accessScopes: scopes }).strict();
const atlasSchema = readSchema.extend({ includeWorldTexts: z.boolean().default(false) }).strict();
const checkSchema = readSchema.extend({
  revisionNodeId: id.describe('The ontology revision whose curator decision is checked.'),
  submission: z.object({
    questionHash: hash.describe('questionHash returned by a prior call for this revision and search.'),
    answers: z.record(z.string(), z.object({ choice: id }).strict()).describe('Exactly one answer per returned question, using a key from that question\'s criteria.'),
    evaluator: z.enum(['calling_llm', 'human']),
    isolation: z.enum(['fresh_context', 'same_context', 'human']),
    provenance: prose(4_000).describe('Who answered, how they received the questions, and what context they saw. A caller declaration, not verified independence.'),
  }).strict().superRefine((value, context) => {
    if ((value.evaluator === 'human') !== (value.isolation === 'human')) context.addIssue({ code: 'custom', path: ['isolation'], message: 'A human evaluator uses human isolation; a calling_llm uses fresh_context or same_context.' });
  }).nullable().default(null).describe('Caller-supplied answers, available with or without an estimator. No estimator call is made when supplied.'),
  record: z.object({ requestId: id, nodeId: id, authorId: id }).strict().nullable().default(null)
    .describe('Store the check as a decision_check record linked to the revision. Supply answers or configure an estimator.'),
}).strict();
const exportSchema = readSchema.extend({
  worldNodeIds: z.array(id).max(200).nullable().default(null).describe('Worlds to export; omit for every target-blind world of the search.'),
}).strict();
export const WORLD_LIBRARY_SCHEMA = 'meaning-model-alien-world-library/v1';
const libraryWorld = z.object({
  sourceNodeId: id, title: prose(200), text: prose(64_000), principle: prose(4_000),
  rules: z.array(z.object({ id: ruleId, statement: prose(2_000) }).strict()).min(1).max(12),
  society: z.string().max(8_000).default(''), easy: z.array(prose(1_000)).max(12).default([]), hard: z.array(prose(1_000)).max(12).default([]),
  seed: z.object({ word: z.string().max(120), source: z.string().max(40), salt: z.string().max(256).nullable().default(null) }).strict(),
  operators: z.array(worldOperatorSchema).max(6).default([]),
  isolation: z.object({ builder: isolation }).strict(), textHash: hash,
  regimes: z.array(z.object({ conceptId: id, relation: z.enum(['instance', 'alias']), fit: z.enum(FIT_LABELS).nullable() }).strict()).max(32).default([]),
  signature: z.record(z.string(), z.object({ code: z.string().max(80), note: z.string().max(600).nullable() }).strict().nullable()).nullable().default(null),
  // A world exported with its model brings it along; no default, so libraries without models keep their bundle hashes.
  model: z.object({ timeUnit: prose(80), processes: worldModelData.shape.processes, laws: worldModelData.shape.laws, observables: worldModelData.shape.observables,
    run: worldModelData.shape.run, ruleMap: worldModelData.shape.ruleMap, simplifications: worldModelData.shape.simplifications, modelHash: hash }).strict().optional(),
}).strict();
const librarySchema = z.object({
  schema: z.literal(WORLD_LIBRARY_SCHEMA),
  source: z.object({ searchRootId: id, graphHash: hash, provenance: z.string().max(400) }).strict(),
  worlds: z.array(libraryWorld).min(1).max(200),
  regimes: z.object({ concepts: z.array(z.json()).max(500), partitions: z.array(z.json()).max(500), relations: z.array(z.json()).max(2_000) }).strict(),
  // The export names every target term a world's task gave away, so a reason is as long as those terms together.
  excluded: z.array(z.object({ worldNodeId: id, reason: prose(20_000) }).strict()).max(200).default([]),
  bundleHash: hash,
}).strict();
const importSchema = z.object({
  graphHash: hash, requestId: id, searchRootId: id, authorId: id, accessScopes: scopes,
  library: z.json().describe(`A ${WORLD_LIBRARY_SCHEMA} bundle from life_alien_worlds_export, unchanged: its bundleHash is checked.`),
  worldIds: z.array(id).max(200).nullable().default(null).describe('Source world ids to import; omit for all.'),
  nodeIdPrefix: id.default('lib').describe('Imported worlds become <prefix>.<source world id>.'),
  includeRegimes: z.boolean().default(true).describe('Also import the regime ontology and the worlds\' classification when this search has no regimes yet.'),
}).strict();

function resolveModelRef(model, ref) {
  const split = ref.indexOf(':'); const kind = ref.slice(0, split); const recordId = ref.slice(split + 1);
  const [path, anchorKind] = modelRefKinds[kind];
  let records = model;
  for (const key of path.split('.')) records = records?.[key];
  if (!Array.isArray(records) || !records.some((record) => record?.id === recordId)) throw new Error(`Transfer ref ${ref} does not name a ${kind} in the target model.`);
  return { kind, recordId, anchorKind };
}

const diagnoseNext = 'Diagnose the search with life_alien_search_diagnose before commissioning the next world.';

// A world's model and its scenarios, for the atlas.
function worldModelLines(search, worldModel) {
  const data = worldModel.data;
  if (data.decline) return [`World model (${worldModel.nodeId}): declined. ${data.decline.reason}`];
  const lines = [`World model (${worldModel.nodeId}${data.imported ? `, imported from library ${data.imported.bundleHash.slice(0, 12)}` : ''}): ${data.processes.length} processes and ${data.laws.length} laws, model ${data.modelHash.slice(0, 12)}. Rules modelled: ${data.ruleMap.map((item) => `${item.ruleId} (${item.lawIds.join(', ')})`).join('; ')}.`,
    ...(data.simplifications.length ? [`Left out: ${data.simplifications.join(' ')}`] : []), '', `A run of ${data.run.horizon} ${data.timeUnit}s:`, summaryText(data.baseline.summary)];
  for (const scenario of search.scenarios.filter((item) => item.data.worldModelNodeId === worldModel.nodeId)) lines.push('', `Scenario (${scenario.nodeId}): ${scenario.data.description}`, runTable(scenario.data));
  return lines;
}

function pendingSubjectStep(search, subject, current = null) {
  const decisionFor = (ontology, nodeId) => current?.ontology === ontology && current.decision.subjectNodeId === nodeId
    ? current.decision : search.revisions.filter((item) => item.data.ontology === ontology && item.data.decision.subjectNodeId === nodeId).at(-1)?.data.decision;
  const mechanismStep = (mechanism) => {
    const pending = ['mechanisms', 'outcomes'].filter((ontology) => !decisionFor(ontology, mechanism.nodeId));
    return pending.length ? `Prepare curator tasks with subjectNodeId ${mechanism.nodeId} for the ${pending.join(' and ')} ontologies, then record the decisions with life_alien_ontology_revise.` : null;
  };
  if (subject?.kind === 'mechanism') return mechanismStep(subject) ?? diagnoseNext;
  if (subject?.kind !== 'world') return diagnoseNext;
  const solution = search.solutions.filter((item) => item.data.worldNodeId === subject.nodeId).at(-1);
  if (!solution && modellingOn(search)) {
    const worldModel = latestWorldModel(search, subject.nodeId);
    if (!worldModel) return `Prepare a world_modeller task with worldNodeId ${subject.nodeId}.`;
    if (!worldModel.data.decline) {
      const scenario = search.scenarios.filter((item) => item.data.worldModelNodeId === worldModel.nodeId).at(-1);
      return scenario ? `Prepare the solver task with worldNodeId ${subject.nodeId} and scenarioNodeId ${scenario.nodeId}.`
        : `Prepare a solver_frame task with worldNodeId ${subject.nodeId} and worldModelNodeId ${worldModel.nodeId}.`;
    }
  }
  if (!solution) return `Prepare the solver task with worldNodeId ${subject.nodeId}.`;
  const worldDecision = decisionFor('worlds', subject.nodeId);
  if (!worldDecision) return `Prepare a world_curator task with subjectNodeId ${subject.nodeId}, then record the worlds ontology decision.`;
  if (worldDecision.redirect) return `Prepare a builder task with commissionNodeId ${worldDecision.redirect.commissionNodeId}.`;
  const mechanisms = search.mechanisms.filter((item) => item.data.source.worldNodeId === subject.nodeId && item.data.source.solutionNodeId === solution.nodeId);
  if (!mechanisms.length) return `Prepare the compiler task with worldNodeId ${subject.nodeId} and solutionNodeId ${solution.nodeId}.`;
  return mechanisms.map(mechanismStep).find(Boolean) ?? diagnoseNext;
}

export class AlienAddon {
  constructor(service, { estimator = null } = {}) { this.service = service; this.estimator = estimator; }

  async startSearch(raw) {
    const input = searchStartSchema.parse(raw);
    const accessScopes = sortedScopes(input.accessScopes);
    let view = null; let modelHash = input.modelHash;
    if (input.graphHash) {
      view = await this.service.queryNarrativeGraph({ graphHash: input.graphHash, expectedGraphHash: input.graphHash, mode: 'full', includeContent: false, accessScopes });
      modelHash = view.graph.source_snapshot?.model_hash;
      if (typeof modelHash !== 'string') throw new Error('The existing graph must be bound to a registered target model.');
    }
    const { model } = await this.service.inspectModel({ modelHash, includeDefinition: true });
    const uroot = understandingRootId(input.searchId);
    const problemNodeId = `${input.searchId}.problem`;
    const ids = [input.searchId, uroot, problemNodeId];
    if (view) for (const nodeId of ids) if (view.nodes.some((node) => node.id === nodeId)) throw new Error(`Node ${nodeId} already exists in this graph; choose another searchId.`);
    const provenance = [PROVENANCE, `author:${input.authorId}`, 'Search clock: search_step, not world time.'];
    const step = view ? view.graph.revision.number : 0;
    const terms = targetTerms(input.problem);
    const common = { authority: { source: input.authorId, weight: 1 }, uncertainty: { kind: 'unknown' }, access_scopes: accessScopes, training: 'exclude', provenance };
    const nodes = [
      { ...common, id: input.searchId, node_type: SEARCH_NODE_TYPE, role: 'document_root', title: input.title, text: `# ${input.title}`,
        render: 'include', epistemic_status: 'ideation_search', evidence_type: 'creative_hypothesis' },
      { ...common, id: uroot, node_type: 'understanding_process_root', role: 'metadata', title: `Search understanding for ${input.searchId}`, subject: input.searchId,
        text: JSON.stringify({ name: `Search understanding for ${input.searchId}`, clock: 'search_step',
          purpose: 'Tasks, worlds, solves, compiled mechanisms, ontology revisions, commissions and transfers of this search.' }),
        render: 'exclude', epistemic_status: 'authored_process', evidence_type: 'creative_hypothesis' },
      { ...common, id: problemNodeId, node_type: 'alien.problem', role: 'metadata', title: 'Problem', subject: input.searchId, holder: input.authorId, value_time: step,
        // A search started before world modelling has no worldModelling field and reads as off.
        text: JSON.stringify({ schema: RECORD_SCHEMA, kind: 'problem', data: { ...input.problem, derivedTerms: terms, ...(input.worldModelling === 'on' ? { worldModelling: 'on' } : {}) },
          searchClock: { rootId: uroot, unit: 'search_step', at: step, index: 0 } }),
        render: 'exclude', epistemic_status: 'authored_brief', evidence_type: 'creative_hypothesis' },
    ];
    const endpoint = (nodeId) => ({ kind: 'node', node_id: nodeId });
    const edges = [
      { id: `${input.searchId}.targets`, source: endpoint(input.searchId), target: { kind: 'anchor', anchor_kind: 'model', anchor_id: model.id },
        family: 'grounding', relation: 'targets', access_scopes: accessScopes, provenance },
      { id: `${uroot}.search`, source: endpoint(uroot), target: endpoint(input.searchId), family: 'semantic', relation: 'about', access_scopes: accessScopes, provenance },
      { id: `${problemNodeId}.placement`, source: endpoint(uroot), target: endpoint(problemNodeId), family: 'structural', relation: 'contains', order: view ? (step + 1) * 16 : 0, access_scopes: accessScopes, provenance },
      { id: `${problemNodeId}.search`, source: endpoint(problemNodeId), target: endpoint(input.searchId), family: 'semantic', relation: 'about', access_scopes: accessScopes, provenance },
    ];
    const stored = view
      ? await this.service.applyNarrativeBatch({ requestId: input.requestId, previousGraphHash: input.graphHash, narrativeBatch: {
        schema: 'life-sim-rust-narrative-batch/v1', previous_graph_hash: input.graphHash, reason: `Start alien search ${input.searchId}.`, provenance,
        add_roots: [input.searchId, uroot], add_nodes: nodes, add_edges: edges } })
      : await this.service.registerNarrativeGraph({ requestId: input.requestId, narrativeGraph: {
        schema: 'life-sim-rust-narrative-graph/v1', id: input.graphId, revision: { number: 0, reason: `Start alien search ${input.searchId}.`, provenance },
        source: { kind: 'model', model_hash: modelHash }, roots: [input.searchId, uroot], nodes, edges } });
    return { graphHash: stored.graphHash, searchRootId: input.searchId, understandingRootId: uroot, problemNodeId, modelHash, modelId: model.id,
      targetTerms: terms, worldModelling: input.worldModelling, graphMutation: true, worldMutation: false,
      nextStep: 'Prepare the first world with life_alien_task role builder, and run it in a fresh context that has not seen the problem.' };
  }

  // Prepare a role task and store its exact text as a record, so later outputs cite the text their
  // role actually saw and provenance survives later changes to task wording.
  async task(raw) {
    const input = taskSchema.parse(raw);
    const search = await readSearch(this.service, input);
    const task = await buildTask(this.service, { ...input, search });
    const nodeId = input.nodeId ?? `task.${input.requestId}`;
    const links = [...new Set([task.material.worldNodeId, task.material.solutionNodeId, task.material.subjectNodeId, task.material.mechanismNodeId,
      task.material.commissionNodeId, task.material.worldModelNodeId, task.material.scenarioNodeId].filter(Boolean))].map((targetNodeId) => ({ relation: 'uses', targetNodeId }));
    const data = { role: task.role, inputs: task.inputs, text: task.text, textHash: digest({ text: task.text }), material: task.material,
      condition: task.condition, targetBlind: task.targetBlind, purposeBlind: task.purposeBlind, targetLeaks: task.targetLeaks, preparedAtGraphHash: input.graphHash };
    const { stored } = await storeRecords(this.service, search, { requestId: input.requestId, authorId: input.authorId, accessScopes: input.accessScopes,
      reason: `Prepare alien ${task.role} task ${nodeId}.`, records: [{ nodeId, kind: 'task', title: `${task.role} task`, data, links,
        epistemicStatus: 'server_task', evidenceType: 'creative_hypothesis' }] });
    return { ...stored, taskNodeId: nodeId, role: task.role, inputs: task.inputs, text: task.text, textHash: data.textHash, material: task.material,
      condition: task.condition, targetBlind: task.targetBlind, purposeBlind: task.purposeBlind, targetLeaks: task.targetLeaks,
      recordAs: task.recordAs, isolationGuidance: task.isolationGuidance, graphMutation: true, worldMutation: false };
  }

  async resolveTask(input, search, roles, { required = true } = {}) {
    if (input.taskNodeId) return storedTask(search, input.taskNodeId, roles);
    if (input.taskRef) return verifyTaskRef(this.service, { taskRef: input.taskRef, searchRootId: input.searchRootId, accessScopes: input.accessScopes, roles });
    if (required) throw new Error(`This record cites the task it answers: pass taskNodeId from life_alien_task with role ${roles.join(' or ')}.`);
    return null;
  }

  async record(raw) {
    const input = recordSchema.parse(raw);
    const schema = recordData[input.kind];
    const data = schema.parse(input.data);
    const search = await readSearch(this.service, input);
    const links = []; const anchors = []; let stored; let title = null; let epistemicStatus; let evidenceType; let task = null;
    const warnings = [];
    if (input.kind === 'world') {
      task = await this.resolveTask(input, search, ['builder']);
      if (search.worlds.some((world) => (task.taskNodeId && world.task?.taskNodeId === task.taskNodeId) || world.task?.taskHash === task.taskHash)) {
        throw new Error('This builder task already produced a world; prepare a new task so each world keeps its own seed draw.');
      }
      const occupant = search.worlds.find((world) => world.data.seed.drawIndex === task.material.seed.drawIndex);
      if (occupant) throw new Error(`Draw slot ${task.material.seed.drawIndex} already holds world ${occupant.nodeId}; prepare the builder task again for a free slot.`);
      if (new Set(data.rules.map((rule) => rule.id)).size !== data.rules.length) throw new Error('World rule ids must be distinct.');
      Object.assign(data, { seed: task.material.seed, operators: task.material.operators, commissionNodeId: task.material.commissionNodeId,
        oraclePremise: task.material.oraclePremise, targetBlind: task.targetBlind, targetLeaks: task.targetLeaks });
      if (data.commissionNodeId) links.push({ relation: 'learned_from', targetNodeId: data.commissionNodeId });
      title = data.title; epistemicStatus = 'fictional_artifact'; evidenceType = 'fictional_canon';
      if (!task.targetBlind) warnings.push('This world is not target-blind; its record says so.');
      if (data.isolation.builder !== 'fresh_context') warnings.push(task.targetBlind
        ? 'The builder did not run in a fresh context; target blindness is procedural here.'
        : 'The builder did not run in a fresh context; context isolation is not established. This task is already marked target-aware.');
    } else if (input.kind === 'solution') {
      task = await this.resolveTask(input, search, ['solver']);
      if (task.inputs.worldNodeId !== data.worldNodeId) throw new Error(`The solver task solves ${task.inputs.worldNodeId}, not ${data.worldNodeId}.`);
      const world = search.record(data.worldNodeId, 'world');
      const known = new Set(world.data.rules.map((rule) => rule.id));
      const unknown = data.citedRuleIds.filter((rule) => !known.has(rule));
      if (unknown.length) throw new Error(`Cited rules ${unknown.join(', ')} are not rules of ${world.nodeId}.`);
      links.push({ relation: 'solves', targetNodeId: world.nodeId });
      const scenarioNodeId = data.scenarioNodeId ?? task.inputs.scenarioNodeId;
      if (task.inputs.scenarioNodeId && scenarioNodeId !== task.inputs.scenarioNodeId) throw new Error(`The solver task read scenario ${task.inputs.scenarioNodeId}, not ${scenarioNodeId}.`);
      if (scenarioNodeId) {
        const scenario = search.record(scenarioNodeId, 'scenario');
        if (search.record(scenario.data.worldModelNodeId, 'world_model').data.worldNodeId !== world.nodeId) throw new Error(`Scenario ${scenario.nodeId} is set in another world than ${world.nodeId}.`);
        const runs = new Set(scenario.data.runs.map((run) => run.runId));
        const unknownRuns = (data.runIds ?? []).filter((runId) => !runs.has(runId));
        if (unknownRuns.length) throw new Error(`Cited runs ${unknownRuns.join(', ')} are not runs of ${scenario.nodeId}.`);
        data.scenarioNodeId = scenarioNodeId;
        links.push({ relation: 'uses', targetNodeId: scenario.nodeId });
      } else if (data.runIds?.length) throw new Error('runIds cite a scenario: solve with a solver task that has scenarioNodeId.');
      title = `Solve of ${world.data.title}`; epistemicStatus = 'fictional_artifact'; evidenceType = 'fictional_canon';
      if (data.isolation.solver !== 'fresh_context') warnings.push('The solver did not run in a fresh context; purpose blindness is procedural here.');
    } else if (input.kind === 'world_model') {
      task = await this.resolveTask(input, search, ['world_modeller']);
      if (task.inputs.worldNodeId !== data.worldNodeId) throw new Error(`The modeller task models ${task.inputs.worldNodeId}, not ${data.worldNodeId}.`);
      const world = search.record(data.worldNodeId, 'world');
      links.push({ relation: 'models', targetNodeId: world.nodeId });
      title = `Model of ${world.data.title}${data.decline ? ': declined' : ''}`; epistemicStatus = 'fictional_artifact'; evidenceType = 'fictional_canon';
      if (!data.decline) {
        const unknown = data.ruleMap.map((item) => item.ruleId).filter((rule) => !world.data.rules.some((item) => item.id === rule));
        if (unknown.length) throw new Error(`The rule map names ${[...new Set(unknown)].join(', ')}, which are not rules of ${world.nodeId}.`);
        const lawIds = new Set(data.laws.map((law) => law.id));
        const missingLaws = data.ruleMap.flatMap((item) => item.lawIds).filter((lawId) => !lawIds.has(lawId));
        if (missingLaws.length) throw new Error(`The rule map names laws the model does not have: ${[...new Set(missingLaws)].join(', ')}.`);
        const processIds = new Set(data.processes.map((process) => process.id));
        const missing = data.observables.filter((processId) => !processIds.has(processId));
        if (missing.length) throw new Error(`Observables name processes the model does not have: ${missing.join(', ')}.`);
        const unmapped = world.data.rules.map((rule) => rule.id).filter((rule) => !data.ruleMap.some((item) => item.ruleId === rule));
        if (unmapped.length && !data.simplifications.length) warnings.push(`Rules ${unmapped.join(', ')} have no laws, and no simplification says why.`);
        checkModelParts(data);
        checkConflicts(data.laws);
        // The engine checks the model in full when it is registered, and runs it; a refusal carries the engine's message.
        const { modelHash, samples } = await withRunEngine((engine) => runModel(engine, { definition: worldDefinition(data, world.nodeId, `World model of ${world.data.title}`),
          observables: data.observables, plan: data.run, seed: input.nodeId, requestPrefix: `${input.requestId}.baseline` }));
        Object.assign(data, { modelHash, baseline: { summary: summarise(samples, data.observables) } });
      }
      if (data.isolation.modeller !== 'fresh_context') warnings.push('The modeller did not run in a fresh context; target blindness is procedural here.');
    } else if (input.kind === 'scenario') {
      task = await this.resolveTask(input, search, ['solver_frame']);
      if (task.inputs.worldModelNodeId !== data.worldModelNodeId) throw new Error(`The solver_frame task uses ${task.inputs.worldModelNodeId}, not ${data.worldModelNodeId}.`);
      const worldModel = search.record(data.worldModelNodeId, 'world_model');
      if (worldModel.data.decline) throw new Error(`${worldModel.nodeId} records a decline; a scenario needs a model to run.`);
      const world = search.record(worldModel.data.worldNodeId, 'world');
      if (new Set(data.interventions.map((item) => item.id)).size !== data.interventions.length) throw new Error('Intervention ids must be distinct.');
      for (const intervention of data.interventions) {
        if (new Set(intervention.parts.map((part) => part.id)).size !== intervention.parts.length) throw new Error(`Part ids within ${intervention.id} must be distinct.`);
      }
      const measured = data.measure.kind === 'cooccurrence' ? data.measure.counters : [data.measure.process];
      const observables = [...new Set([...(data.observables.length ? data.observables : worldModel.data.observables), ...measured])];
      if (observables.length > RUN_LIMITS.observables) throw new Error(`Record at most ${RUN_LIMITS.observables} observables, including the measure's.`);
      checkModelParts(data, 'scenario.');
      data.interventions.forEach((intervention, index) => intervention.parts.forEach((part, partIndex) => checkModelParts(part, `interventions[${index}].parts[${partIndex}].`)));
      const base = worldDefinition(worldModel.data, world.nodeId, `Scenario ${input.nodeId} in ${world.data.title}`);
      const variants = scenarioVariants(data).map((variant, index) => ({ ...variant, definition: variantDefinition(base, data, { intervention: variant.intervention, without: variant.without, suffix: `-run${index}` }) }));
      for (const variant of variants) checkConflicts(variant.definition.laws, `Run ${variant.runId}`);
      // The measure must be readable in every run, so it uses the scenario's own processes; other observables may come
      // from an intervention's parts, and each run records the ones its model has.
      const inScenario = new Set(variants[0].definition.processes.map((process) => process.id));
      const unmeasurable = measured.filter((processId) => !inScenario.has(processId));
      if (unmeasurable.length) throw new Error(`The measure names processes the scenario does not have: ${unmeasurable.join(', ')}. Measure with the scenario's own processes, so every run can be measured.`);
      const anywhere = new Set(variants.flatMap((variant) => variant.definition.processes.map((process) => process.id)));
      const unknown = observables.filter((processId) => !anywhere.has(processId));
      if (unknown.length) throw new Error(`The observables name processes neither the scenario nor any intervention has: ${unknown.join(', ')}.`);
      const runs = [];
      for (const [index, variant] of variants.entries()) {
        const present = new Set(variant.definition.processes.map((process) => process.id));
        const observed = observables.filter((processId) => present.has(processId));
        // Every variant starts from the same state and is drawn with the same seeds, each draw in an engine of its own.
        // Different models still draw differently, so runs differ by the intervention and by chance: the draws' range shows how much.
        const drawn = await Promise.all(drawSeeds(input.nodeId).map((seed, draw) => withRunEngine((engine) => runModel(engine, { definition: variant.definition, observables: observed,
          plan: data.run ?? worldModel.data.run, seed, requestPrefix: `${input.requestId}.run${index}.draw${draw}` }))));
        const draws = drawn.map(({ samples }) => measureValue(samples, data.measure));
        runs.push({ runId: variant.runId, label: variant.label, modelHash: drawn[0].modelHash, measureValue: drawnValue(draws), draws, summary: summarise(drawn[0].samples, observed) });
      }
      if (runs.some((run) => run.measureValue === null)) warnings.push('Some runs give no measure value: check the measure, its warm-up and the run length.');
      Object.assign(data, { observables, runs });
      links.push({ relation: 'extends', targetNodeId: worldModel.nodeId });
      title = `Scenario in ${world.data.title}`; epistemicStatus = 'fictional_artifact'; evidenceType = 'fictional_canon';
      if (data.isolation.solver !== 'fresh_context') warnings.push('The solver did not run in a fresh context; purpose blindness is procedural here.');
    } else if (input.kind === 'mechanism') {
      task = await this.resolveTask(input, search, ['compiler', 'explorer']);
      if (task.role === 'compiler' && data.isolation.explorer !== undefined) throw new Error('A compiler task records isolation.compiler; isolation.explorer belongs to an explorer task.');
      // Keep the stored key used by existing graph readers; accept the role name at the input boundary.
      data.isolation = { compiler: data.isolation.compiler ?? data.isolation.explorer };
      if (data.isolation.compiler !== 'fresh_context') warnings.push(`The ${task.role} did not run in a fresh context; isolation of the selected population state is procedural here.`);
      const commission = task.inputs.commissionNodeId ? search.record(task.inputs.commissionNodeId, 'commission') : null;
      const source = task.role === 'compiler'
        ? { kind: 'world', worldNodeId: task.inputs.worldNodeId, solutionNodeId: task.inputs.solutionNodeId, commissionNodeId: commission?.nodeId ?? null, retryOfNodeId: commission?.data.retryOfNodeId ?? null }
        : { kind: 'explorer', worldNodeId: null, solutionNodeId: null, commissionNodeId: commission?.nodeId ?? null, retryOfNodeId: commission?.data.retryOfNodeId ?? null };
      if (new Set(data.roles.map((item) => item.id)).size !== data.roles.length) throw new Error('Mechanism role ids must be distinct.');
      if (source.kind === 'world') {
        const world = search.record(source.worldNodeId, 'world');
        const known = new Set(world.data.rules.map((rule) => rule.id));
        const unknown = data.roles.flatMap((item) => item.worldRuleIds).filter((rule) => !known.has(rule));
        if (unknown.length) throw new Error(`Role bindings name ${[...new Set(unknown)].join(', ')}, which are not rules of ${world.nodeId}.`);
        if (!data.roles.some((item) => item.worldRuleIds.length)) throw new Error('A compiled mechanism binds at least one role to the world rules that supply it.');
        const leaks = findTargetLeaks(data.operator, targetTerms(requireProblem(search)));
        if (leaks.length) warnings.push(`The operator uses target terms (${leaks.join(', ')}); state it without the problem's domain so it can be compared across targets.`);
        data.operatorTargetTerms = leaks;
        links.push({ relation: 'compiled_from', targetNodeId: source.worldNodeId }, { relation: 'compiled_from', targetNodeId: source.solutionNodeId });
      } else {
        if (data.roles.some((item) => item.worldRuleIds.length)) throw new Error('An explorer proposal has no world, so its roles carry no world rule bindings.');
        if (data.selfAudit) throw new Error('The world self-audit applies to compiled mechanisms, not explorer proposals.');
        data.operatorTargetTerms = [];
        if (task.material.cue) data.cue = task.material.cue;
      }
      if (commission) links.push({ relation: 'answers', targetNodeId: commission.nodeId });
      if (source.retryOfNodeId) links.push({ relation: 'retries', targetNodeId: source.retryOfNodeId });
      data.source = source;
      data.condition = task.condition;
      title = data.candidate.label;
    } else if (input.kind === 'commission') {
      if (data.diagnosis) {
        const past = await readSearch(this.service, { graphHash: data.diagnosis.graphHash, searchRootId: input.searchRootId, accessScopes: input.accessScopes });
        if (diagnoseSearch(past).diagnosisHash !== data.diagnosis.diagnosisHash) throw new Error('diagnosisHash does not match the diagnosis at that graph revision.');
      }
      const concepts = [...search.ontologyState('mechanisms').concepts,
        ...(data.addressedTo === 'new_world' ? search.ontologyState('worlds').concepts : [])];
      for (const conceptId of data.avoidConceptIds) if (!concepts.some((concept) => concept.id === conceptId && concept.status === 'active')) {
        throw new Error(`avoidConceptIds names ${conceptId}, which is not an active mechanism family${data.addressedTo === 'new_world' ? ' or world regime' : ''}.`);
      }
      // Kinds to fill: what an explorer may see (mechanism families, claimed outcomes), or a world regime for a builder.
      const kinds = data.addressedTo === 'new_world' ? ['worlds'] : ['mechanisms', 'outcomes'];
      const targets = data.targetConceptIds.map((conceptId) => {
        const found = kinds.map((ontology) => ({ ontology, concept: search.ontologyState(ontology).concepts.find((concept) => concept.id === conceptId && concept.status === 'active') }))
          .find((item) => item.concept);
        if (!found) throw new Error(`targetConceptIds names ${conceptId}, which is not an active ${data.addressedTo === 'new_world' ? 'world regime: a new world fills a regime' : 'mechanism family or claimed outcome: an explorer fills those'}.`);
        return found;
      });
      for (const { ontology, concept } of targets) {
        if (!ontologyGaps(search.ontologyState(ontology)).empty.includes(concept.id)) warnings.push(`${concept.id} already holds candidates; forcing works on the kinds no candidate realizes yet.`);
      }
      data.retryOfNodeId = null; data.alternatives = [];
      data.targetLeaks = findTargetLeaks([data.worldAsk ?? '', ...data.operators.map((item) => item.statement),
        ...(data.addressedTo === 'new_world' ? targets.map(({ concept }) => `${concept.label} ${concept.operator} ${concept.boundary ?? ''}`) : [])].join('\n'), targetTerms(requireProblem(search)));
      if (!data.targetConceptIds.length) delete data.targetConceptIds;
      if (data.addressedTo === 'new_world' && data.targetLeaks.length) warnings.push(`The world ask${targets.length ? ' or the kinds to fill' : ''} uses target terms (${data.targetLeaks.join(', ')}); a world built from it will not be target-blind.`);
      if (search.heads.mechanisms) links.push({ relation: 'learned_from', targetNodeId: search.heads.mechanisms.nodeId });
      title = `Commission (${data.addressedTo})`;
    } else if (input.kind === 'transfer') {
      task = await this.resolveTask(input, search, ['transfer'], { required: false });
      if (task && task.inputs.mechanismNodeId !== data.mechanismNodeId) throw new Error(`The transfer task is for ${task.inputs.mechanismNodeId}, not ${data.mechanismNodeId}.`);
      const mechanism = search.record(data.mechanismNodeId, 'mechanism');
      const expected = mechanism.data.roles.map((item) => item.id).sort();
      const mapped = data.roleMap.map((item) => item.roleId).sort();
      if (JSON.stringify(expected) !== JSON.stringify(mapped)) throw new Error(`The role map must cover each mechanism role exactly once: expected ${expected.join(', ')}, got ${mapped.join(', ')}.`);
      if (data.roleMap.every((item) => item.binding.kind === 'unfilled')) throw new Error('A transfer binds at least one role to a model record or a new component.');
      const { model } = await this.service.inspectModel({ modelHash: search.modelHash, includeDefinition: true });
      for (const item of data.roleMap) {
        if (item.binding.kind !== 'model') continue;
        const resolved = resolveModelRef(model, item.binding.ref);
        if (resolved.anchorKind) anchors.push({ relation: 'maps_role', anchorKind: resolved.anchorKind, anchorId: resolved.recordId,
          explanation: textStart(`Role ${item.roleId}: ${item.binding.how}`, 8_000) });
      }
      data.families = search.ontologyState('mechanisms').instances.filter((item) => item.subjectNodeId === mechanism.nodeId).map((item) => item.conceptId);
      links.push({ relation: 'transfers', targetNodeId: mechanism.nodeId });
      title = data.candidate.label;
      if (data.roleMap.some((item) => item.binding.kind === 'unfilled')) warnings.push('Some roles are unfilled: the analogy is partial there, which the record keeps.');
    } else if (input.kind === 'assessment') {
      for (const subject of data.subjectNodeIds) links.push({ relation: 'assesses', targetNodeId: subject });
      title = data.verdict ?? 'Assessment'; epistemicStatus = 'authored_assessment';
    } else if (input.kind === 'verification') {
      task = await this.resolveTask(input, search, ['verifier']);
      if (task.inputs.subjectNodeId !== data.subjectNodeId || task.inputs.axis !== data.axis) {
        throw new Error(`The verifier task checks ${task.inputs.subjectNodeId} on ${task.inputs.axis}, not ${data.subjectNodeId} on ${data.axis}.`);
      }
      const subject = search.record(data.subjectNodeId);
      if (!['mechanism', 'transfer'].includes(subject.kind)) throw new Error(`A verification checks a mechanism or a transfer; ${data.subjectNodeId} is a ${subject.kind}.`);
      // A deeper check's probes sit below the probe it opened, which decides how Expansive composes them.
      let level = 0;
      if (task.inputs.deepen) {
        const parent = search.record(task.inputs.deepen.verificationNodeId, 'verification');
        if (!probeAt(parent.data.probes, task.inputs.deepen.probePath)) throw new Error(`${parent.nodeId} has no probe at [${task.inputs.deepen.probePath.join(', ')}].`);
        level = levelOf(parent, new Map(search.verifications.map((item) => [item.nodeId, item]))) + task.inputs.deepen.probePath.length;
        data.deepens = { verificationNodeId: parent.nodeId, probePath: task.inputs.deepen.probePath };
        links.push({ relation: 'deepens', targetNodeId: parent.nodeId });
      }
      checkVerification(data, level);
      data.cards = cardsFor(data);
      links.push({ relation: 'verifies', targetNodeId: subject.nodeId });
      title = `PURE ${data.axis}${data.deepens ? ' (deeper)' : ''}: ${data.status}`; epistemicStatus = 'authored_assessment';
      if (data.isolation.verifier !== 'fresh_context') warnings.push('The verifier did not run in a fresh context; PURE\'s isolation between axes is procedural here.');
    } else if (input.kind === 'selection') {
      for (const item of data.items) {
        const record = search.record(item.nodeId);
        if (!['mechanism', 'transfer'].includes(record.kind)) throw new Error(`Selection items are mechanisms or transfers; ${item.nodeId} is a ${record.kind}.`);
        links.push({ relation: 'selects', targetNodeId: item.nodeId });
      }
      const state = search.ontologyState('mechanisms');
      for (const item of data.preserved) if (!state.concepts.some((concept) => concept.id === item.conceptId && concept.status === 'active')) {
        throw new Error(`preserved names ${item.conceptId}, which is not an active mechanism family.`);
      }
      title = `Selection (${data.format})`;
    }
    if (input.note) data.note = input.note;
    if (task?.taskNodeId) links.push({ relation: 'answers', targetNodeId: task.taskNodeId });
    ({ stored } = await storeRecords(this.service, search, { requestId: input.requestId, authorId: input.authorId, accessScopes: input.accessScopes,
      reason: `Record alien ${input.kind} ${input.nodeId}.`, records: [{ nodeId: input.nodeId, kind: input.kind, data, title, links, anchors,
        epistemicStatus, evidenceType, task: task ? { taskNodeId: task.taskNodeId ?? null, role: task.role, graphHash: task.graphHash ?? task.preparedAtGraphHash,
          taskHash: task.taskHash, targetBlind: task.targetBlind, purposeBlind: task.purposeBlind } : null }] }));
    const next = {
      world: modellingOn(search) ? `World modelling is on for this search: prepare a world_modeller task with worldNodeId ${input.nodeId}, then code the world's causal signature with a world_curator task.`
        : `Prepare the solver task for ${input.nodeId}, then code its causal signature with a world_curator task.`,
      world_model: input.kind === 'world_model' ? (data.decline ? `The modeller declined: prepare the solver task with worldNodeId ${data.worldNodeId}; the world stays text only.`
        : `Prepare a solver_frame task with worldNodeId ${data.worldNodeId} and worldModelNodeId ${input.nodeId}.`) : null,
      scenario: input.kind === 'scenario' ? `Prepare the solver task with worldNodeId ${search.record(data.worldModelNodeId, 'world_model').data.worldNodeId} and scenarioNodeId ${input.nodeId}.` : null,
      solution: input.kind === 'solution' ? pendingSubjectStep({ ...search, solutions: [...search.solutions, { nodeId: input.nodeId, data }] }, search.record(data.worldNodeId, 'world')) : null,
      mechanism: `Prepare curator tasks with subjectNodeId ${input.nodeId} for the mechanisms and outcomes ontologies, then record the decisions with life_alien_ontology_revise.`,
      commission: data.addressedTo === 'new_world'
        ? `${data.targetLeaks.length ? 'This commission is target-aware. To keep the next world target-blind, record a revised commission without the listed target terms; otherwise continue as an explicitly target-aware run. ' : ''}Prepare the next builder task with commissionNodeId ${input.nodeId}.`
        : `Prepare an explorer task with commissionNodeId ${input.nodeId}.`,
      transfer: 'Verify it with PURE: one verifier task per axis (parsimony, novelty, realizable, expansive), each for its own fresh context. Then assess it, or develop it further in the target model with the general modeling tools.',
      verification: input.kind === 'verification' ? (() => {
        const result = pureResult({ ...search, verifications: [...(search.verifications ?? []), { nodeId: input.nodeId, data }] }, data.subjectNodeId);
        return result.missing.length ? `PURE so far for ${data.subjectNodeId}: ${result.status}. Still to check, each in its own context: ${result.missing.join(', ')}.`
          : `PURE for ${data.subjectNodeId}: ${result.status}. Open a probe further with a verifier task (deepen) where its answer is uncertain and would change the verdict.`;
      })() : null,
      assessment: 'Continue the loop, or record a selection when the user wants one.',
      selection: 'Export the search with life_alien_atlas when the user wants to read it.',
    }[input.kind];
    return { ...stored, recordNodeId: input.nodeId, kind: input.kind, warnings, graphMutation: true, worldMutation: false, semanticVerification: false, nextStep: next };
  }

  async reviseOntology(raw) {
    return this.applyOntologyRevision(reviseSchema.parse(raw));
  }

  // An import also brings aliases, which a curator records with the verdict equivalent, one subject a revision.
  async applyOntologyRevision(input, { aliases = [] } = {}) {
    const search = await readSearch(this.service, input);
    const worlds = input.ontology === 'worlds';
    const decision = input.decision;
    const task = await this.resolveTask(input, search, [worlds ? 'world_curator' : 'curator'], { required: false });
    if (task) {
      if (task.inputs.subjectNodeId !== decision.subjectNodeId) throw new Error(`The curator task reviews ${task.inputs.subjectNodeId}, not ${decision.subjectNodeId}.`);
      if (!worlds && (task.inputs.ontology ?? 'mechanisms') !== input.ontology) throw new Error(`The curator task concerns the ${task.inputs.ontology} ontology, not ${input.ontology}.`);
    }
    const head = search.heads[input.ontology];
    if ((head?.nodeId ?? null) !== input.expectedHeadNodeId) {
      throw new Error(`The ${input.ontology} ontology head is ${head?.nodeId ?? 'empty'}, not ${input.expectedHeadNodeId ?? 'empty'}. Read the current head (life_alien_search_diagnose or life_alien_atlas) and revise from it.`);
    }
    const subjectKind = worlds ? 'world' : 'mechanism';
    const previous = normalizeOntology(head?.data.state);
    const { state, createdConceptIds } = applyOperations(previous, input.operations, { step: search.step,
      subjectExists: (nodeId) => search.records.some((record) => record.nodeId === nodeId && record.kind === subjectKind) });
    for (const alias of aliases) state.instances.push({ ...alias, relation: 'alias', assignedAt: search.step });
    const verdict = decision.verdict;
    const noun = worlds ? 'regime' : input.ontology === 'outcomes' ? 'outcome class' : 'family';
    if (verdict === 'restructure_only') {
      if (decision.subjectNodeId || decision.conceptId || decision.redirect || decision.signature) throw new Error('restructure_only takes no subject, concept, redirect or signature.');
      if (!input.operations.length) throw new Error('restructure_only needs at least one operation.');
    } else {
      if (!decision.subjectNodeId) throw new Error(`${verdict} needs subjectNodeId.`);
      search.record(decision.subjectNodeId, subjectKind);
    }
    if (decision.signature && !worlds) throw new Error('A causal signature belongs to the worlds ontology.');
    const priorActive = previous.concepts.filter((concept) => concept.status === 'active').map((concept) => concept.id);
    const isActive = (conceptId, within = state) => within.concepts.some((concept) => concept.id === conceptId && concept.status === 'active');
    const assigned = (relation) => {
      const existing = state.instances.find((item) => item.subjectNodeId === decision.subjectNodeId && item.conceptId === decision.conceptId);
      if (existing && existing.relation !== relation) throw new Error(`${decision.subjectNodeId} is assigned to ${decision.conceptId} as ${existing.relation}; this verdict records it as ${relation}.`);
      if (!existing) state.instances.push({ subjectNodeId: decision.subjectNodeId, conceptId: decision.conceptId, relation, fit: decision.fit, assignedAt: search.step });
    };
    const needEquivalence = (operatorChanged) => {
      if (!decision.nearestConceptId || !isActive(decision.nearestConceptId, previous)) throw new Error(`${verdict} compares the subject with nearestConceptId, an active concept of the previous revision.`);
      if (!decision.equivalence) throw new Error(`${verdict} records the equivalence test against the nearest concept.`);
      if (operatorChanged !== undefined && decision.equivalence.primaryOperatorChanged !== operatorChanged) {
        throw new Error(operatorChanged
          ? `Admit a new ${noun} only when the primary operator changes. When only the name, actor, parameter or input signal changed, record admit_instance or equivalent.`
          : 'An equivalent subject leaves the primary operator unchanged; if the operator changed, it is not an alias.');
      }
    };
    if (verdict === 'admit_new') {
      if (!decision.conceptId || !createdConceptIds.includes(decision.conceptId)) throw new Error('admit_new names a conceptId created in this revision\'s operations.');
      if (priorActive.length) needEquivalence(true);
      assigned('instance');
    } else if (verdict === 'admit_instance') {
      if (!decision.conceptId || !isActive(decision.conceptId)) throw new Error('admit_instance names an active conceptId.');
      assigned('instance');
    } else if (verdict === 'equivalent') {
      if (!decision.conceptId || !isActive(decision.conceptId)) throw new Error('equivalent names the active conceptId the subject repeats.');
      needEquivalence(false);
      assigned('alias');
    } else if (verdict === 'reject_redirect') {
      if (!decision.redirect) throw new Error('reject_redirect names the causal relation the next proposal must change, in redirect.');
      needEquivalence();
      if (state.instances.some((item) => item.subjectNodeId === decision.subjectNodeId)) throw new Error('A rejected subject cannot also be assigned in this revision.');
      if (worlds && decision.redirect.addressedTo !== 'new_world') throw new Error('A rejected world is redirected to a new world.');
      if ((decision.redirect.addressedTo === 'new_world') !== (decision.redirect.worldAsk !== null)) throw new Error('A new-world redirect carries a worldAsk; a retry does not.');
    }
    if (verdict !== 'reject_redirect' && decision.redirect) throw new Error('Only reject_redirect carries a redirect.');
    validateOntology(state);
    const records = [{ nodeId: input.nodeId, kind: 'ontology_revision', title: `${input.ontology} ontology: ${verdict}`, data: {
      ontology: input.ontology, previousRevisionNodeId: head?.nodeId ?? null, decision, operations: input.operations, createdConceptIds,
      state, stateChanged: digest(state) !== digest(previous), commissionNodeId: decision.redirect?.commissionNodeId ?? null, isolation: input.isolation,
      stats: { concepts: state.concepts.filter((concept) => concept.status === 'active').length, partitions: state.partitions.length, relations: state.relations.length, instances: state.instances.length },
    }, links: [
      ...(head ? [{ relation: 'supersedes', family: 'revision', targetNodeId: head.nodeId }] : []),
      ...(decision.subjectNodeId ? [{ relation: 'decides', targetNodeId: decision.subjectNodeId }] : []),
      ...(task?.taskNodeId ? [{ relation: 'answers', targetNodeId: task.taskNodeId }] : []),
    ], task: task ? { taskNodeId: task.taskNodeId ?? null, role: task.role, graphHash: task.graphHash ?? task.preparedAtGraphHash, taskHash: task.taskHash } : null }];
    const warnings = [];
    if (decision.redirect) {
      const leaks = findTargetLeaks(decision.redirect.worldAsk ?? '', targetTerms(requireProblem(search)));
      if (leaks.length) warnings.push(`The world ask uses target terms (${leaks.join(', ')}); a world built from it will not be target-blind.`);
      records.push({ nodeId: decision.redirect.commissionNodeId, kind: 'commission', title: `Commission (${decision.redirect.addressedTo})`, data: {
        addressedTo: decision.redirect.addressedTo, retryOfNodeId: decision.redirect.addressedTo === 'retry' ? decision.subjectNodeId : null,
        relationToChange: decision.redirect.relationToChange, alternatives: decision.redirect.alternatives, worldAsk: decision.redirect.worldAsk,
        operators: [], avoidConceptIds: [decision.nearestConceptId], rationale: decision.rationale, diagnosis: null, targetLeaks: leaks, fromRevisionNodeId: input.nodeId,
      }, links: [{ relation: 'learned_from', targetNodeId: input.nodeId }, { relation: 'redirects', targetNodeId: decision.subjectNodeId }] });
    }
    const { stored } = await storeRecords(this.service, search, { requestId: input.requestId, authorId: input.authorId, accessScopes: input.accessScopes,
      reason: `Revise the ${input.ontology} ontology (${verdict}).`, records });
    const subject = decision.subjectNodeId ? search.record(decision.subjectNodeId) : null;
    const retry = subject?.kind === 'mechanism' && subject.data.source.kind === 'world'
      ? `a compiler task with worldNodeId ${subject.data.source.worldNodeId}, solutionNodeId ${subject.data.source.solutionNodeId} and`
      : 'an explorer task with';
    return { ...stored, revisionNodeId: input.nodeId, headNodeId: input.nodeId, commissionNodeId: decision.redirect?.commissionNodeId ?? null,
      createdConceptIds, tree: renderOntologyTree(state, { labelFor: mechanismLabel(search) }), warnings,
      graphMutation: true, worldMutation: false, semanticVerification: false,
      nextStep: decision.redirect
        ? (decision.redirect.addressedTo === 'retry' ? `Prepare ${retry} commissionNodeId ${decision.redirect.commissionNodeId}.` : `Prepare a builder task with commissionNodeId ${decision.redirect.commissionNodeId}.`)
        : pendingSubjectStep(search, subject, { ontology: input.ontology, decision }) };
  }

  async diagnose(raw) {
    const input = readSchema.parse(raw);
    const search = await readSearch(this.service, input);
    const result = diagnoseSearch(search);
    return { graphHash: input.graphHash, searchRootId: input.searchRootId, ...result,
      heads: Object.fromEntries(ONTOLOGY_KINDS.map((ontology) => [ontology, search.heads[ontology]?.nodeId ?? null])),
      graphMutation: false, worldMutation: false,
      nextStep: 'Choose the gap you judge most useful and record a commission (kind commission, with this diagnosisHash) for a new world or an explorer, or transfer a family worth developing.' };
  }

  // A second judge for a recorded curator decision. The estimator answers bounded questions about the
  // same comparison the curator made (nearest concept, whether the primary operator changed, fit), and
  // the result reports agreement. It audits a decision; it never changes the ontology.
  async checkDecision(raw) {
    const input = checkSchema.parse(raw);
    const search = await readSearch(this.service, input);
    const revision = search.record(input.revisionNodeId, 'ontology_revision');
    const { decision, ontology } = revision.data;
    if (!decision.subjectNodeId || decision.verdict === 'restructure_only') throw new Error('Only a decision about a subject can be checked; restructure_only revisions have none.');
    const worlds = ontology === 'worlds';
    const noun = worlds ? 'regime' : ontology === 'outcomes' ? 'outcome class' : 'family';
    const operatorPhrase = worlds ? 'primary causal operator of the world' : ontology === 'outcomes' ? 'primary claimed outcome' : 'primary causal operator';
    const previous = normalizeOntology(revision.data.previousRevisionNodeId ? search.record(revision.data.previousRevisionNodeId, 'ontology_revision').data.state : null);
    const after = normalizeOntology(revision.data.state);
    const describe = (concept) => `${concept.label}. ${ontology === 'outcomes' ? 'Outcome' : 'Operator'}: ${textStart(concept.operator, 700)}${concept.boundary ? ` Boundary: ${textStart(concept.boundary, 500)}` : ''}`;
    const candidates = previous.concepts.filter((concept) => concept.status === 'active');
    const subject = search.record(decision.subjectNodeId, worlds ? 'world' : 'mechanism');
    const subjectText = worlds
      ? [`Principle: ${subject.data.principle}`, ...subject.data.rules.map((rule) => `${rule.id}: ${rule.statement}`)].join('\n')
      : [`Operator: ${subject.data.operator}`, `Core mechanism: ${subject.data.candidate.core_mechanism}`, `How it works: ${subject.data.candidate.how_it_works}`,
        `What is new: ${subject.data.candidate.what_is_new}`, ...(ontology === 'outcomes' ? [`Why it works: ${subject.data.candidate.why_it_works}`, `Long-term vision: ${subject.data.candidate.long_term_vision}`] : [])].join('\n');
    const options = new Map(candidates.map((concept, index) => [`c${index + 1}`, concept.id]));
    const questions = {};
    if (candidates.length) {
      questions.nearest = { type: 'choice', instructions: `Which existing ${noun} is nearest to the candidate's ${operatorPhrase}? Compare that, not names, actors, parameters or input signals.`,
        criteria: { ...Object.fromEntries(candidates.map((concept, index) => [`c${index + 1}`, `${concept.id}: ${describe(concept)}`])), none: `None of these ${noun === 'family' ? 'families' : `${noun}s`} is close.` } };
    }
    const comparedId = decision.nearestConceptId ?? (['admit_instance', 'equivalent'].includes(decision.verdict) ? decision.conceptId : null);
    const compared = comparedId ? (previous.concepts.find((concept) => concept.id === comparedId) ?? after.concepts.find((concept) => concept.id === comparedId)) : null;
    if (compared) {
      questions.operator = { type: 'choice', instructions: `Compare the candidate with ${compared.id}: ${describe(compared)} Does the candidate change the ${operatorPhrase}, or only its name, actor, parameter or input signal?`,
        criteria: { changed: `The ${operatorPhrase} is different.`, surface_only: 'Only the name, actor, parameter or input signal differs.', unclear: 'The texts do not settle it.' } };
    }
    const assigned = ['admit_new', 'admit_instance', 'equivalent'].includes(decision.verdict) ? after.concepts.find((concept) => concept.id === decision.conceptId) : null;
    if (assigned) {
      questions.fit = { type: 'choice', instructions: `How well does the candidate fit ${assigned.id}: ${describe(assigned)}`,
        criteria: { clear: 'It fits clearly.', partial: 'It fits in part.', borderline: 'It is a borderline case.', no_fit: 'It does not fit.' } };
    }
    if (!Object.keys(questions).length) throw new Error('This decision has nothing to compare: no earlier concepts and no assigned concept.');
    const state = { task: `Second judge for a curator decision in the ${ontology} ontology of an ideation search.`, candidate: subjectText };
    const questionHash = digest({ searchRootId: input.searchRootId, revisionNodeId: revision.nodeId,
      revision: revision.data, state, questions, options: [...options] });
    const base = { schema: 'meaning-model-alien-decision-check/v1', graphHash: input.graphHash, searchRootId: input.searchRootId, revisionNodeId: revision.nodeId,
      ontology, verdict: decision.verdict, subjectNodeId: decision.subjectNodeId, questions, questionHash, state, semanticVerification: false, worldMutation: false };
    if (!this.estimator && !input.submission) {
      if (input.record) throw new Error('Recording a decision check needs the configured estimator (MEANING_MODEL_ESTIMATOR) or a submission with answers and the questionHash from a prior call.');
      return { ...base, evaluator: 'calling_llm', answers: null, agreement: null, graphMutation: false,
        instructions: 'No external estimator is configured. Give only state and questions to a fresh judge, not this response envelope or the curator\'s decision. Submit exactly one {choice} per question, using its criteria keys, with questionHash, evaluator, isolation and provenance; add record to store the check. Isolation and provenance are caller declarations, not verified independence.' };
    }
    let submitted = null;
    if (input.submission) {
      if (input.submission.questionHash !== questionHash) throw new Error('submission.questionHash does not match this search, revision and question set. Prepare the decision check again and answer those questions.');
      const keys = Object.keys(input.submission.answers).sort();
      if (JSON.stringify(keys) !== JSON.stringify(Object.keys(questions).sort())) throw new Error(`submission.answers must contain exactly these questions: ${Object.keys(questions).join(', ')}.`);
      const answers = {};
      for (const [key, question] of Object.entries(questions)) {
        const { choice } = input.submission.answers[key];
        if (!Object.hasOwn(question.criteria, choice)) throw new Error(`submission.answers.${key}.choice must be one of ${Object.keys(question.criteria).join(', ')}.`);
        answers[key] = { choice: key === 'nearest' ? (options.get(choice) ?? choice) : choice,
          ...(key === 'nearest' ? { optionKey: choice } : {}), confidence: null, probabilities: null };
      }
      submitted = { answers, usage: null, model: null };
    }
    const produce = async () => {
      const result = await this.estimator.estimate(state, questions);
      const answers = {};
      for (const [key, question] of Object.entries(questions)) {
        const answer = result.answers?.[key];
        if (answer?.type !== 'choice' || !Object.hasOwn(question.criteria, answer.choice)) throw new Error(`Estimator returned no valid choice for ${key}.`);
        answers[key] = { choice: key === 'nearest' ? (options.get(answer.choice) ?? answer.choice) : answer.choice,
          ...(key === 'nearest' ? { optionKey: answer.choice } : {}),
          confidence: typeof answer.confidence === 'number' ? answer.confidence : null, probabilities: answer.probabilities ?? null };
      }
      return { answers, usage: result.usage ?? null, model: result.model ?? this.estimator.model };
    };
    const estimated = submitted ?? (input.record ? await runEstimatorRequest(this.service, 'alien-decision-check', input.record.requestId, input, produce) : await produce());
    const curatorOperator = decision.equivalence ? decision.equivalence.primaryOperatorChanged : null;
    const judgeOperator = estimated.answers.operator ? { changed: true, surface_only: false, unclear: null }[estimated.answers.operator.choice] : undefined;
    const agreement = {
      nearest: estimated.answers.nearest && comparedId ? estimated.answers.nearest.optionKey !== 'none' && estimated.answers.nearest.choice === comparedId : null,
      operator: judgeOperator === undefined || judgeOperator === null || curatorOperator === null ? null : judgeOperator === curatorOperator,
      fit: estimated.answers.fit && decision.fit ? estimated.answers.fit.choice === decision.fit : null,
    };
    const disagreements = Object.entries(agreement).filter(([, value]) => value === false).map(([aspect]) => aspect);
    const evaluator = input.submission?.evaluator ?? `${this.estimator.backend}:${estimated.model}`;
    const evaluation = input.submission
      ? { source: 'caller_submission', isolation: input.submission.isolation, provenance: input.submission.provenance, independenceVerified: false }
      : { source: 'configured_estimator', isolation: null, provenance: evaluator, independenceVerified: false };
    const result = { ...base, evaluator, evaluation, answers: estimated.answers, agreement, disagreements, usage: estimated.usage };
    if (!input.record) return { ...result, graphMutation: false, nextStep: disagreements.length ? 'Reread the decision where the judges disagree; revise the ontology if the curator was wrong, or record why the decision stands.' : 'No disagreement on the checked aspects.' };
    const { stored } = await storeRecords(this.service, search, { requestId: input.record.requestId, authorId: input.record.authorId, accessScopes: input.accessScopes,
      reason: `Check the curator decision ${revision.nodeId}.`, records: [{ nodeId: input.record.nodeId, kind: 'decision_check', title: `Second judge: ${revision.nodeId}`,
        data: { revisionNodeId: revision.nodeId, ontology, verdict: decision.verdict, subjectNodeId: decision.subjectNodeId, evaluator, evaluation, questionHash, questions, answers: estimated.answers, agreement, disagreements, usage: estimated.usage },
        links: [{ relation: 'checks', targetNodeId: revision.nodeId }, { relation: 'about', targetNodeId: decision.subjectNodeId }],
        epistemicStatus: evaluator === 'human' ? 'human_judgment' : 'ai_inference', evidenceType: input.submission ? 'report' : 'estimate' }] });
    return { ...result, ...stored, recordNodeId: input.record.nodeId, graphMutation: true,
      nextStep: disagreements.length ? 'Reread the decision where the judges disagree; revise the ontology if the curator was wrong, or record why the decision stands.' : 'No disagreement on the checked aspects.' };
  }

  // Worlds are built without the problem, so a target-blind world is reusable by any other search.
  // A library carries each world with its seed, isolation, regime classification and signature codes.
  async exportWorlds(raw) {
    const input = exportSchema.parse(raw);
    const search = await readSearch(this.service, input);
    const wanted = input.worldNodeIds ? new Set(input.worldNodeIds) : null;
    if (wanted) for (const worldNodeId of wanted) search.record(worldNodeId, 'world');
    const state = search.ontologyState('worlds');
    const signatures = new Map();
    for (const record of search.revisions) if (record.data.ontology === 'worlds' && record.data.decision.signature) signatures.set(record.data.decision.subjectNodeId, record.data.decision.signature);
    const worldsOut = []; const excluded = [];
    for (const world of search.worlds) {
      if (wanted && !wanted.has(world.nodeId)) continue;
      if (!world.data.targetBlind) { excluded.push({ worldNodeId: world.nodeId, reason: world.data.oraclePremise ? 'built from an oracle premise, which carries the problem' : `its task named target terms (${world.data.targetLeaks.join(', ')})` }); continue; }
      worldsOut.push({ sourceNodeId: world.nodeId, title: world.data.title, text: world.data.text, principle: world.data.principle, rules: world.data.rules,
        society: world.data.society ?? '', easy: world.data.easy ?? [], hard: world.data.hard ?? [],
        seed: { word: world.data.seed.word, source: world.data.seed.source, salt: world.data.seed.salt ?? null }, operators: world.data.operators ?? [],
        isolation: world.data.isolation, textHash: digest({ text: world.data.text }),
        regimes: state.instances.filter((item) => item.subjectNodeId === world.nodeId).map((item) => ({ conceptId: item.conceptId, relation: item.relation, fit: item.fit ?? null })),
        signature: signatures.get(world.nodeId) ?? world.data.imported?.signature ?? null,
        ...(() => {
          const model = latestWorldModel(search, world.nodeId);
          if (!model || model.data.decline) return {};
          const { timeUnit, processes, laws, observables, run, ruleMap, simplifications, modelHash } = model.data;
          return { model: { timeUnit, processes, laws, observables, run, ruleMap, simplifications, modelHash } };
        })() });
    }
    if (!worldsOut.length) throw new Error('No target-blind world to export.');
    const active = state.concepts.filter((concept) => concept.status === 'active');
    const activeIds = new Set(active.map((concept) => concept.id));
    const library = { schema: WORLD_LIBRARY_SCHEMA, source: { searchRootId: search.searchRootId, graphHash: input.graphHash, provenance: PROVENANCE },
      worlds: worldsOut, regimes: { concepts: active.map(({ id: conceptId, label, operator, differentia, boundary, roles }) => ({ id: conceptId, label, operator, differentia, boundary, roles })),
        partitions: state.partitions.filter((item) => activeIds.has(item.parentConceptId)).map(({ id: partitionId, parentConceptId, childConceptIds, lens, query }) => ({ id: partitionId, parentConceptId, childConceptIds, lens, query })),
        relations: state.relations.filter((item) => activeIds.has(item.sourceConceptId) && activeIds.has(item.targetConceptId)) },
      excluded };
    library.bundleHash = digest(library);
    return { library, counts: { worlds: worldsOut.length, excluded: excluded.length, regimes: active.length }, graphMutation: false, worldMutation: false,
      nextStep: 'Save the library; another search imports it with life_alien_worlds_import and starts at the solver.' };
  }

  async importWorlds(raw) {
    const input = importSchema.parse(raw);
    const library = librarySchema.parse(input.library);
    const { bundleHash, ...content } = library;
    if (digest(content) !== bundleHash) throw new Error('The library bundleHash does not match its contents; import the bundle exactly as exported.');
    const search = await readSearch(this.service, input);
    const terms = targetTerms(requireProblem(search));
    const chosen = input.worldIds ? library.worlds.filter((world) => input.worldIds.includes(world.sourceNodeId)) : library.worlds;
    if (input.worldIds && chosen.length !== input.worldIds.length) throw new Error('worldIds names worlds the library does not contain.');
    const warnings = []; const imported = []; const records = [];
    for (const world of chosen) {
      const nodeId = `${input.nodeIdPrefix}.${world.sourceNodeId}`;
      if (search.records.some((record) => record.nodeId === nodeId) || search.view.nodes.some((node) => node.id === nodeId)) throw new Error(`Node ${nodeId} already exists; choose another nodeIdPrefix.`);
      if (digest({ text: world.text }) !== world.textHash) throw new Error(`World ${world.sourceNodeId} text does not match its textHash.`);
      // Built blind to another problem, a world can still happen to name this one's target terms.
      const leaks = findTargetLeaks([world.title, world.principle, world.text, ...world.rules.map((rule) => rule.statement)].join('\n'), terms);
      const data = recordData.world.parse({ title: world.title, text: world.text, principle: world.principle, rules: world.rules, society: world.society, easy: world.easy, hard: world.hard, isolation: world.isolation });
      Object.assign(data, { seed: { word: world.seed.word, source: 'library', salt: world.seed.salt, drawIndex: null }, operators: world.operators, commissionNodeId: null,
        oraclePremise: false, targetBlind: leaks.length === 0, targetLeaks: leaks,
        imported: { bundleHash, sourceSearchRootId: library.source.searchRootId, sourceGraphHash: library.source.graphHash, sourceWorldNodeId: world.sourceNodeId, textHash: world.textHash, signature: world.signature, regimes: world.regimes } });
      if (leaks.length) warnings.push(`${nodeId} names this search's target terms (${leaks.join(', ')}); it is recorded as not target-blind.`);
      records.push({ nodeId, kind: 'world', title: world.title, data, links: [], epistemicStatus: 'fictional_artifact', evidenceType: 'fictional_canon' });
      imported.push({ nodeId, sourceWorldNodeId: world.sourceNodeId, targetBlind: leaks.length === 0, targetLeaks: leaks, ...(world.model ? { modelled: true } : {}) });
      if (world.model) {
        const { modelHash: sourceModelHash, ...model } = world.model;
        const modelData = worldModelData.parse({ ...model, worldNodeId: nodeId, decline: null, isolation: { modeller: 'imported' } });
        // The model is run again here, so the record holds what this engine computes from it.
        const run = await withRunEngine((engine) => runModel(engine, { definition: worldDefinition(modelData, nodeId, `World model of ${world.title}`), observables: modelData.observables,
          plan: modelData.run, seed: `${nodeId}.model`, requestPrefix: `${input.requestId}.${nodeId}.model` }));
        Object.assign(modelData, { modelHash: run.modelHash, baseline: { summary: summarise(run.samples, modelData.observables) },
          imported: { bundleHash, sourceWorldNodeId: world.sourceNodeId, sourceModelHash } });
        records.push({ nodeId: `${nodeId}.model`, kind: 'world_model', title: `Model of ${world.title}`, data: modelData, links: [{ relation: 'models', targetNodeId: nodeId }],
          epistemicStatus: 'fictional_artifact', evidenceType: 'fictional_canon' });
      }
    }
    let { stored } = await storeRecords(this.service, search, { requestId: input.requestId, authorId: input.authorId, accessScopes: input.accessScopes,
      reason: `Import ${records.length} worlds from library ${bundleHash.slice(0, 12)}.`, records });
    let regimesImported = false;
    if (input.includeRegimes && library.regimes.concepts.length) {
      if (search.heads.worlds) warnings.push('This search already has a regime ontology, so the library\'s regimes were not imported; classify the imported worlds with world_curator tasks.');
      else {
        const classified = (relation) => chosen.flatMap((world) => world.regimes.filter((item) => item.relation === relation)
          .map((item) => ({ subjectNodeId: `${input.nodeIdPrefix}.${world.sourceNodeId}`, conceptId: item.conceptId, fit: item.fit })));
        const assignments = classified('instance').map((item) => ({ op: 'assign_instance', ...item }));
        const revised = await this.applyOntologyRevision(importedRegimesSchema.parse({ graphHash: stored.graphHash, requestId: `${input.requestId}.regimes`, nodeId: `${input.nodeIdPrefix}.regimes.${bundleHash.slice(0, 12)}`,
          searchRootId: input.searchRootId, authorId: input.authorId, accessScopes: input.accessScopes, ontology: 'worlds', expectedHeadNodeId: null,
          decision: { verdict: 'restructure_only', rationale: `Imported the regime ontology of world library ${bundleHash} (search ${library.source.searchRootId}) with the imported worlds' classification; its curators' isolation is recorded with the source search.` },
          operations: [...library.regimes.concepts.map((concept) => ({ op: 'add_concept', concept })), ...library.regimes.partitions.map((partition) => ({ op: 'add_partition', partition })),
            ...library.regimes.relations.map((relation) => ({ op: 'add_relation', relation })), ...assignments], isolation: { curator: 'imported' } }), { aliases: classified('alias') });
        stored = { ...stored, graphHash: revised.graphHash, previousGraphHash: stored.previousGraphHash };
        regimesImported = true;
      }
    }
    return { ...stored, imported, regimesImported, bundleHash, warnings, graphMutation: true, worldMutation: false,
      nextStep: modellingOn(search)
        ? `World modelling is on: prepare solver_frame tasks for the imported worlds that brought a model (worldModelNodeId <world>.model) and world_modeller tasks for the others; they need no builder.`
        : `Prepare solver tasks for the imported worlds (life_alien_task role solver with worldNodeId ${imported[0].nodeId}, ...); they need no builder.` };
  }

  async atlas(raw) {
    const input = atlasSchema.parse(raw);
    const search = await readSearch(this.service, input);
    const label = mechanismLabel(search);
    const problem = search.problem?.data ?? null;
    const decisionsOf = new Map();
    for (const record of search.revisions) {
      const subject = record.data.decision.subjectNodeId;
      if (!subject) continue;
      decisionsOf.set(subject, { ...(decisionsOf.get(subject) ?? {}), [record.data.ontology]: record.data.decision });
    }
    const lines = [`# ${search.root.title ?? search.searchRootId}`, ''];
    if (problem) lines.push('## Problem', '', problem.statement, ...(problem.context ? ['', problem.context] : []), '');
    lines.push('## Mechanism ontology', '', renderOntologyTree(search.ontologyState('mechanisms'), { labelFor: label }), '');
    lines.push('## Claimed-outcome ontology', '', renderOntologyTree(search.ontologyState('outcomes'), { labelFor: label }), '');
    lines.push('## World regimes', '', renderOntologyTree(search.ontologyState('worlds'), { labelFor: label }), '');
    lines.push('## Worlds', '');
    for (const world of search.worlds) {
      const solutions = search.solutions.filter((item) => item.data.worldNodeId === world.nodeId);
      lines.push(`### ${world.data.title} (${world.nodeId})`, '',
        `Seed: ${world.data.seed.word} (${world.data.seed.source}${world.data.seed.salt ? `, salt ${world.data.seed.salt}` : ''}). Builder isolation: ${world.data.isolation.builder}. Target-blind task: ${world.data.targetBlind ? 'yes' : `no${world.data.targetLeaks.length ? ` (${world.data.targetLeaks.join(', ')})` : ' (oracle premise)'}`}.`,
        ...(world.data.operators.length ? [`Departures: ${world.data.operators.map((item) => `${item.kind}: ${item.statement}`).join('; ')}`] : []),
        ...(world.data.commissionNodeId ? [`Commissioned by ${world.data.commissionNodeId}.`] : []),
        ...(world.data.imported ? [`Imported from world library ${world.data.imported.bundleHash.slice(0, 12)} (search ${world.data.imported.sourceSearchRootId}, world ${world.data.imported.sourceWorldNodeId}).`] : []),
        '', `Principle: ${world.data.principle}`, '', ...world.data.rules.map((rule) => `- ${rule.id}: ${rule.statement}`), '');
      const worldModel = latestWorldModel(search, world.nodeId);
      if (worldModel) lines.push(...worldModelLines(search, worldModel), '');
      if (input.includeWorldTexts) lines.push(world.data.text, '');
      for (const solution of solutions) lines.push(`Solve (${solution.nodeId}, solver isolation ${solution.data.isolation.solver}${solution.data.runIds?.length ? `, runs cited: ${solution.data.runIds.join(', ')}` : ''}):`, '',
        input.includeWorldTexts ? solution.data.text : `${textStart(solution.data.text, 600)}${solution.data.text.length > 600 ? '...' : ''}`, '');
    }
    lines.push('## Mechanisms', '');
    for (const mechanism of search.mechanisms) {
      const decisions = decisionsOf.get(mechanism.nodeId) ?? {};
      const source = mechanism.data.source.kind === 'world' ? `from ${mechanism.data.source.worldNodeId}` : 'explorer proposal';
      const verdict = (ontology) => (decisions[ontology] ? `${decisions[ontology].verdict}${decisions[ontology].conceptId ? ` (${decisions[ontology].conceptId})` : ''}` : 'not yet decided');
      lines.push(`### ${mechanism.data.candidate.label} (${mechanism.nodeId}, ${source}, condition ${mechanismCondition(mechanism)}${mechanism.data.source.retryOfNodeId ? `, retry of ${mechanism.data.source.retryOfNodeId}` : ''})`, '',
        `Operator: ${mechanism.data.operator}`, '', `Strangest element: ${mechanism.data.strangest.element}. Kept as: ${mechanism.data.strangest.preserved}`, '',
        `Core mechanism: ${mechanism.data.candidate.core_mechanism}`, '', `How it works: ${mechanism.data.candidate.how_it_works}`, '',
        `Why it fails: ${mechanism.data.candidate.why_it_fails}`, '',
        `Curator: family ${verdict('mechanisms')}; claimed outcome ${verdict('outcomes')}`, '');
    }
    lines.push('## Transfers', '');
    for (const transfer of search.transfers) {
      const fitCut = transfer.data.fitCut;
      lines.push(`### ${transfer.data.candidate.label} (${transfer.nodeId}, of ${transfer.data.mechanismNodeId})`, '',
        ...transfer.data.roleMap.map((item) => `- ${item.roleId}: ${item.binding.kind === 'model' ? `${item.binding.ref} (${item.binding.how})` : item.binding.kind === 'new_component' ? `new component: ${item.binding.description}` : `unfilled: ${item.binding.reason}`}`),
        '', `Candidate: ${transfer.data.candidate.core_mechanism}`, '', `How it works: ${transfer.data.candidate.how_it_works}`, '',
        `Where the analogy breaks: ${transfer.data.disanalogies.join(' ')}`, '',
        ...(transfer.data.proxies.length ? [`Proxies: ${transfer.data.proxies.map((item) => `${item.element}: ${item.label} (${item.asOf}), ${item.proxy}`).join('; ')}`, ''] : []),
        ...(fitCut ? [`Fit Cut (${fitCut.question}; unit: ${fitCut.unit}): matches ${fitCut.matches}, does not match ${fitCut.doesNotMatch}, remainder ${fitCut.remainder}`, ''] : []),
        `Evidence needed: ${transfer.data.evidenceNeeded.join(' ')}`, '');
    }
    if (search.commissions.length) {
      lines.push('## Commissions', '');
      for (const commission of search.commissions) lines.push(`- ${commission.nodeId} (${commission.data.addressedTo}): ${commission.data.relationToChange ?? commission.data.worldAsk ?? commission.data.rationale}${commission.data.avoidConceptIds?.length ? ` Avoid concepts: ${commission.data.avoidConceptIds.join(', ')}.` : ''}${commission.data.targetConceptIds?.length ? ` Kinds to fill: ${commission.data.targetConceptIds.join(', ')}.` : ''}`);
      lines.push('');
    }
    if ((search.verifications ?? []).length) {
      // PURE: four axes, each judged in its own context; the result is computed, verified only when every axis is.
      const probeLines = (probes, depth = 0) => probes.flatMap((probe) => [`${'  '.repeat(depth + 1)}- ${probe.probe}: ${probe.status}. ${probe.finding}`, ...probeLines(probe.probes ?? [], depth + 1)]);
      lines.push('## Verification (PURE and Fractal Intelligence)', '');
      for (const subjectNodeId of [...new Set(search.verifications.map((item) => item.data.subjectNodeId))]) {
        const result = pureResult(search, subjectNodeId);
        const axes = PURE_AXES.filter((axis) => result.axes[axis]).map((axis) => `${axis} ${result.axes[axis].status}${result.axes[axis].status !== result.axes[axis].stated ? ` (stated ${result.axes[axis].stated}, changed by deeper checks)` : ''}`);
        lines.push(`### ${label(subjectNodeId)}`, '', `PURE: ${result.status}${axes.length ? `; ${axes.join(', ')}` : ''}${result.missing.length ? ` (not yet checked: ${result.missing.join(', ')})` : ''}.`, '');
        for (const record of search.verifications.filter((item) => item.data.subjectNodeId === subjectNodeId)) {
          lines.push(`- ${record.data.axis}${record.data.deepens ? ` (deeper, from ${record.data.deepens.verificationNodeId} probe [${record.data.deepens.probePath.join(', ')}])` : ''}: ${record.data.status}. ${record.data.reason}${record.data.nearest ? ` Nearest: ${record.data.nearest}.` : ''} Isolation: ${record.data.isolation.verifier}. Cards: ${record.data.cards.join(', ')}.`,
            ...probeLines(record.data.probes));
        }
        lines.push('');
      }
    }
    if (search.assessments.length) {
      lines.push('## Assessments', '');
      for (const assessment of search.assessments) lines.push(`### ${assessment.nodeId}`, '',
        `Subjects: ${assessment.data.subjectNodeIds.map(label).join('; ')}. Verdict: ${assessment.data.verdict ?? 'not specified'}.`, '', assessment.data.text, '');
    }
    if (search.decisionChecks.length) {
      lines.push('## Second-judge checks', '');
      for (const check of search.decisionChecks) lines.push(`- ${check.nodeId}, revision ${check.data.revisionNodeId}: ${check.data.evaluator}; disagreements: ${check.data.disagreements.join(', ') || 'none on compared aspects'}.${check.data.evaluation ? ` Source: ${check.data.evaluation.source}; declared isolation: ${check.data.evaluation.isolation ?? 'not specified'}; independence not verified. Provenance: ${check.data.evaluation.provenance}` : ''}`);
      lines.push('');
    }
    if (search.selections.length) {
      lines.push('## Selections', '');
      for (const selection of search.selections) {
        const allocation = selection.data.allocation;
        lines.push(`- ${selection.nodeId} (${selection.data.format}${allocation ? `; ${allocation.question}; unit: ${allocation.unit}; remainder ${allocation.remainder}` : ''}): ${selection.data.items.map((item) => `${label(item.nodeId)}${item.weight !== null ? ` ${item.weight}` : ''}`).join('; ')}. ${selection.data.rationale}`);
        for (const item of selection.data.preserved ?? []) lines.push(`  - Preserved family ${item.conceptId}: ${item.reason}`);
      }
      lines.push('');
    }
    lines.push(search.worldModels.length || modellingOn(search)
      ? `Tasks prepared: ${search.tasks.length}. Worlds are thought experiments: where a world has a model, its runs show what follows from its laws as modelled, not what works in our world. Transfers are ideas with their mappings; nothing here is evidence that an idea works.`
      : `Tasks prepared: ${search.tasks.length}. Worlds are textual thought experiments and transfers are ideas with their mappings; nothing here is evidence that an idea works.`);
    const markdown = lines.join('\n');
    const provenance = [PROVENANCE, `search:${search.searchRootId}`, `graph:${input.graphHash}`];
    const fragments = Object.fromEntries(ONTOLOGY_KINDS.map((ontology) => [ontology,
      meaningModelFragment(search.ontologyState(ontology), { ontology, searchRootId: search.searchRootId, provenance })]));
    return { graphHash: input.graphHash, searchRootId: input.searchRootId, markdown, atlasHash: digest({ markdown }),
      meaningModelFragments: fragments,
      counts: { tasks: search.tasks.length, worlds: search.worlds.length, solutions: search.solutions.length, mechanisms: search.mechanisms.length, transfers: search.transfers.length,
        revisions: search.revisions.length, commissions: search.commissions.length, selections: search.selections.length,
        assessments: search.assessments.length, decisionChecks: search.decisionChecks.length },
      graphMutation: false, worldMutation: false,
      fragmentUse: 'Each fragment holds Meaning Model concepts and abstract relations for one active ontology: partitions become specialization relations without labels, because the engine admits relation labels only on kind other; each partition\'s lens is kept in the relation\'s provenance and in the child concept\'s differentia. Merge it into a successor of the target model and register that model to make the ontology part of the model.' };
  }
}

export function registerAlienAddon(server, service, { estimator = null } = {}) {
  const addon = new AlienAddon(service, { estimator });
  const result = (value) => ({ content: [{ type: 'text', text: JSON.stringify(value, null, 2) }], structuredContent: value });
  // The guide and the paper are also readable with life_modeling_read, which clients without resource reads use.
  const alienGuide = { uri: RESOURCE_URI, id: 'alien-addon', title: 'Optional Ontology of the Alien workflows', category: 'addon',
    description: 'Opt-in world-diversity ideation: target-blind world building, in-world solving, mechanism compilation under the paper\'s conditions, curated mechanism, outcome and world-regime ontologies, diagnostic commissioning, and transfer onto a target model.',
    load: () => readFile(new URL('../../profiles/ALIEN_ADDON.md', import.meta.url), 'utf8') };
  serveReadableResource(alienGuide);
  server.registerResource('alien-addon', RESOURCE_URI, {
    title: alienGuide.title,
    description: alienGuide.description,
    mimeType: 'text/markdown',
  }, async () => ({ contents: [{ uri: RESOURCE_URI, mimeType: 'text/markdown', text: await alienGuide.load() }] }));
  server.registerResource('alien-record-schema', new ResourceTemplate(RECORD_SCHEMA_URI, { list: undefined }), {
    title: 'Alien record payload schema by kind',
    description: `Input JSON Schema for life_alien_record.data, generated from its runtime validator. Kinds: ${RECORD_KINDS.join(', ')}. Cross-field refinements are described in the schema; task and graph-reference checks still apply.`,
    mimeType: 'application/schema+json',
  }, async (uri, { kind }) => {
    if (!Object.hasOwn(recordData, kind)) throw new Error(`Unknown alien record kind: ${kind}. Use ${RECORD_KINDS.join(', ')}.`);
    return { contents: [{ uri: uri.href, mimeType: 'application/schema+json',
      text: JSON.stringify(z.toJSONSchema(recordData[kind], { io: 'input' }), null, 2) }] };
  });
  const alienPaper = { uri: ALIEN_PAPER_URI, id: 'ontology-of-the-alien', title: 'Ontology of the Alien (paper)', category: 'addon', mimeType: 'text/x-tex',
    description: 'Optional background: the complete Ontology of the Alien manuscript on world-diversity search, ontology-governed intervention search, the study, its evidence boundary and the proposals this add-on implements. Its decision trees are expanded inline, and source digests are recorded in docs/companions/ontology-of-the-alien/SOURCE.json.',
    load: async () => { const file = new URL('../../docs/companions/ontology-of-the-alien/ontology_of_the_alien.tex', import.meta.url); return expandTexInputs(await readFile(file, 'utf8'), file); } };
  serveReadableResource(alienPaper);
  server.registerResource('ontology-of-the-alien', ALIEN_PAPER_URI, {
    title: alienPaper.title,
    description: alienPaper.description,
    mimeType: 'text/x-tex',
  }, async () => ({ contents: [{ uri: ALIEN_PAPER_URI, mimeType: 'text/x-tex', text: await alienPaper.load() }] }));
  server.registerPrompt('life_alien_start', {
    title: 'Search for mechanisms through invented worlds',
    description: 'Read the operational guide, settle the problem, the target model and the human role, then build target-blind worlds, solve and compile them, curate the mechanisms and outcomes found, commission the next world or explorer into the gaps, transfer promising mechanisms onto the target model, and verify them with PURE.',
    argsSchema: z.object({}),
  }, async () => ({ messages: [{ role: 'user', content: { type: 'text', text: withAbsentTools(`${thinkInTheModelInstructions}\n\n${constructionRecordInstructions}\n\nRead ${RESOURCE_URI} and follow the returned role task instructions. Then settle with the user: the problem statement and any context; the target model the ideas should land in (build it with the general modeling workflow if none exists); terms that would disclose the target; how many worlds to try; and who curates, the user or you under delegation. Record the problem with life_alien_search_start.\n\n${alienInstructions}`) } }] }));
  for (const [name, method, schema, description, readOnly, idempotent] of [
    ['life_alien_search_start', 'startSearch', searchStartSchema,
      'Start an alien search: record the problem as an author-scoped record and create a search root, either in a new graph bound to the target model or in an existing graph. Returns the derived target terms that builder tasks are checked against. worldModelling: on (default) writes every world as a model the engine runs, and the solver sets the problem in it before solving; off keeps worlds as text.', false, false],
    ['life_alien_task', 'task', taskSchema,
      'Prepare a role task written by the server with the information that role may see, and store its exact text in the graph: builder (seed word, departures and commission; never the problem), world_modeller (the world and the engine\'s model vocabulary; never the problem), solver_frame (the world\'s model, a run of it and the problem: set the problem in the model with a measure and up to three interventions), solver (world, problem statement and constraints, and with world modelling the scenario\'s runs; not the purpose), compiler (population state none, tabu or map: the paper\'s F, G, H), explorer (population state none, tabu or map: uncued target_only, A, B; with a random-word cue C, D, E), curator (mechanisms or outcomes), world_curator (target-blind), transfer, or verifier (one PURE axis of one candidate; deepen opens a probe of an earlier check as its own task). Run builder, world_modeller, solver_frame, solver, compiler, explorer, world_curator and verifier tasks in fresh contexts that see only the task; if unavailable, record same_context honestly. A prepared builder task reserves its draw slot. Returns the task text and the taskNodeId that records of its output must cite. textHash is SHA-256 of the UTF-8 JSON.stringify({text}) wrapper; life_review_record.prompt.sha256 hashes the UTF-8 prompt text itself.', false, false],
    ['life_alien_record', 'record', recordSchema,
      `Record one output of the search as an Understanding Node in the graph, citing the stored task it answers. Kinds: world, world_model (the modeller's model, which the server runs, or its decline), scenario (the problem set in the model; the server runs every intervention whole and without each part), solution, mechanism (compiled from a world or proposed by an explorer), commission (new_world or explorer; targetConceptIds forces kinds no candidate realizes yet), transfer (role map onto the target model, with an optional fit Cut), assessment, verification (one PURE axis of a mechanism or transfer from a verifier task, with the probes it opened; realizable holds only when every part does), selection (single, portfolio, or a weighted allocation with question, unit and remainder). The server binds the world's seed and target blindness from its task and checks rule bindings, role coverage, model references, Cut sums and candidate field limits (${Object.entries(CANDIDATE_LIMITS).map(([field, limit]) => `${field} ${limit}`).join(', ')} characters).`, false, false],
    ['life_alien_ontology_revise', 'reviseOntology', reviseSchema,
      'Record a curator decision on the mechanism, claimed-outcome or world-regime ontology as a new immutable revision: admit_new, admit_instance, equivalent (alias), reject_redirect (writes a retry or new-world commission) or restructure_only, with operations (add, revise, merge or split concepts; partitions, meaning more specific kinds under a named lens; relations; instance assignments with categorical fit). The server applies the operations, checks references, acyclicity and at least two children per partition, and admits a new concept only when the equivalence test says the primary operator changed. It does not judge equivalence itself.', false, false],
    ['life_alien_search_diagnose', 'diagnose', readSchema,
      'Diagnose the search from its records: crowded, thin and empty kinds (carved but realized by no candidate yet), whether each forcing commission was filled, PURE results and unverified candidates, saturation since the last new family, redirect chains, undecided mechanisms, uncombined family and claimed-outcome pairs, yield per condition and per world, isolation used, world signature coverage, regime-family combinations, fiat failures, open commissions, unused tasks and undeveloped branches. Returns a diagnosisHash to cite in a commission. Read-only.', true, true],
    ['life_alien_decision_check', 'checkDecision', checkSchema,
      'Check a recorded curator decision with a second judge. With MEANING_MODEL_ESTIMATOR set, the estimator answers bounded questions about nearest concept, changed primary operator and fit. Without an estimator, prepare state, questions and questionHash, then provide a submission with exact answers, evaluator, declared isolation and provenance. A submission bypasses the estimator. Add record to store either kind of check for diagnosis. Send only state and questions to the judge; declared isolation is not verified independence. It never changes the ontology.', false, false],
    ['life_alien_worlds_export', 'exportWorlds', exportSchema,
      'Export target-blind worlds as a content-addressed world library: texts, rules, seeds, builder isolation, regime classification, causal signature codes and the regime ontology. Worlds built from an oracle premise or with target terms are excluded. Read-only.', true, true],
    ['life_alien_worlds_import', 'importWorlds', importSchema,
      'Import worlds from a world library into this search, so it starts at the solver without building them again. The bundle hash and each world\'s text hash are checked; each world is checked against this search\'s target terms and recorded as not target-blind when it names them. With includeRegimes, an empty regime ontology receives the library\'s regimes and the worlds\' classification as an imported revision.', false, false],
    ['life_alien_atlas', 'atlas', atlasSchema,
      'Render the search as Markdown (problem, all three ontologies, worlds with seeds and isolation, mechanisms with conditions, transfers, commissions and avoidance, PURE verification, assessments, second-judge checks, selections and preservation reasons) and return each ontology as Meaning Model concepts and specialization relations ready to merge into a successor model. Read-only.', true, true],
  ]) {
    server.registerTool(name, { description, inputSchema: schema,
      annotations: { readOnlyHint: readOnly, destructiveHint: false, idempotentHint: idempotent, openWorldHint: false } },
    async (input) => {
      try { return result(await addon[method](input)); }
      catch (error) {
        if (!(error instanceof z.ZodError)) throw error;
        return { isError: true, content: [{ type: 'text', text: error.issues.map((issue) => `${issue.path.length ? `${issue.path.join('.')}: ` : ''}${issue.message}`).join('\n') }] };
      }
    });
  }
}
