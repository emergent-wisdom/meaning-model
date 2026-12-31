import * as z from 'zod/v4';
import { CONCEPT_LIMITS, renderOntologyTree } from './alien-ontology.mjs';
import { digest, drawSeed, findTargetLeaks, readSearch, requireProblem, targetTerms } from './alien-search.mjs';
import { ontologyGaps, uncombinedPairs } from './alien-diagnose.mjs';
import { grammarReadingInstructions } from './construction-principles.mjs';
import { AXIS_TEXT, PURE_AXES, PURE_CARDS, probeAt } from './alien-verify.mjs';
import { describeModel, runTable, RUN_LIMITS, summaryText } from './alien-runs.mjs';
import { textStart } from './paging.mjs';

// Role tasks with information partitioned by construction, following Ontology of the
// Alien: a target-blind Builder, a purpose-blind but target-aware Solver, a compiler
// that sees world, solve and target, and curators that own the ontologies. The server
// writes every task text and stores it in the graph; the caller executes it, ideally in
// a fresh context, and records which isolation it actually used.

const id = z.string().trim().min(1).max(256);
export const WORLD_OPERATOR_KINDS = Object.freeze(['stipulated_constraint', 'ecological_history', 'technological_path', 'historical_branch',
  'institutional_inversion', 'capability_removal', 'capability_substitution', 'oracle_premise']);
export const worldOperatorSchema = z.object({
  kind: z.enum(WORLD_OPERATOR_KINDS),
  statement: z.string().trim().min(1).max(1_000),
}).strict();
export const SIGNATURE_AXES = Object.freeze(['temporality', 'conservation', 'agency', 'identity', 'scarcity', 'information_flow',
  'boundary_structure', 'permitted_transformations', 'enforcement']);

// The population state a proposal sees, as in the paper's design matrix: none, a flat Semantic
// Tabu archive of earlier candidates, or the curated map.
export const POPULATION_STATES = Object.freeze(['none', 'tabu', 'map']);
const populationState = (fallback) => z.enum(POPULATION_STATES).default(fallback);

export const taskInputSchemas = {
  builder: z.object({ slot: z.number().int().min(0).max(100_000).nullable().default(null), seedWord: id.nullable().default(null), seedSalt: id.nullable().default(null),
    operators: z.array(worldOperatorSchema).max(6).default([]), commissionNodeId: id.nullable().default(null) }).strict(),
  // scenarioNodeId has no default, so a solver task without it keeps its 0.16.0 inputs and hash.
  solver: z.object({ worldNodeId: id, scenarioNodeId: id.optional() }).strict(),
  compiler: z.object({ worldNodeId: id, solutionNodeId: id, commissionNodeId: id.nullable().default(null), populationState: populationState('none') }).strict(),
  explorer: z.object({ commissionNodeId: id.nullable().default(null), populationState: populationState('map'),
    cueWord: id.nullable().default(null), drawCue: z.boolean().default(false) }).strict(),
  curator: z.object({ subjectNodeId: id, ontology: z.enum(['mechanisms', 'outcomes']).default('mechanisms') }).strict(),
  world_curator: z.object({ subjectNodeId: id }).strict(),
  // World modelling, on by default for new searches: a target-blind modeller writes the world's laws as a model the engine
  // runs, then the solver sets the problem inside it and the engine runs its interventions before it solves.
  world_modeller: z.object({ worldNodeId: id, feedback: z.string().trim().min(1).max(16_000).optional() }).strict(),
  solver_frame: z.object({ worldNodeId: id, worldModelNodeId: id, feedback: z.string().trim().min(1).max(16_000).optional() }).strict(),
  transfer: z.object({ mechanismNodeId: id }).strict(),
  // PURE (PURECheck#574b): one task per axis, each for its own context, so no axis sees another's verdict.
  // deepen opens one probe of an earlier verification as its own sub-solver task, recursively (Fractal Intelligence).
  verifier: z.object({ subjectNodeId: id, axis: z.enum(PURE_AXES),
    deepen: z.object({ verificationNodeId: id, probePath: z.array(z.number().int().min(0).max(23)).min(1).max(12) }).strict().nullable().default(null) }).strict(),
};
export const TASK_ROLES = Object.freeze(Object.keys(taskInputSchemas));

// The paper's workflow cells: the source frame (target only, target plus a random cue, or a world
// and its in-world solve) crossed with the population state. The target-only cell without state
// was not run in the paper.
export function conditionLabel(role, inputs, cued) {
  if (role === 'compiler') return { none: 'F', tabu: 'G', map: 'H' }[inputs.populationState];
  if (role !== 'explorer') return null;
  return cued ? { none: 'C', tabu: 'D', map: 'E' }[inputs.populationState] : { none: 'target_only', tabu: 'A', map: 'B' }[inputs.populationState];
}

const operatorText = {
  stipulated_constraint: 'Stipulate this constraint as a law of the world',
  ecological_history: 'Give the world this ecological or evolutionary history',
  technological_path: 'Let the world\'s technology have followed this path',
  historical_branch: 'Let the world\'s history have branched here',
  institutional_inversion: 'Invert this institution or custom',
  capability_removal: 'Remove this capability from the world entirely',
  capability_substitution: 'Replace this capability with a different one',
  oracle_premise: 'Treat this as already and simply true, as a law',
};

export const CANDIDATE_LIMITS = Object.freeze({ label: 40, design_principles: 200, core_mechanism: 200, how_it_works: 500, what_is_new: 200,
  why_it_works: 300, why_it_fails: 300, medium_term: 200, long_term_vision: 300 });
// The original runner's guidance for each field, merged with the rules of the card the candidate follows.
const CANDIDATE_GUIDANCE = Object.freeze({
  label: 'a short name',
  design_principles: 'the guiding principles, especially unconventional ones',
  core_mechanism: 'the causal chain, how A causes B, not that A and B move together',
  how_it_works: 'clear enough to start implementing, or the research needed to get there',
  what_is_new: 'the existing solutions or practice you compare it with, and what they cannot do',
  why_it_works: 'steelman why the counterintuitive element is valuable',
  why_it_fails: 'steelman the criticism: the specific conditions under which it breaks, not a generic caveat',
  medium_term: 'the implementation path over the next 1–3 years',
  long_term_vision: 'what the world looks like in 10+ years if it fully succeeds',
});
const candidateSpec = `following ${PURE_CARDS.proposal}:\n${Object.entries(CANDIDATE_LIMITS)
  .map(([field, limit]) => `  - ${field} (at most ${limit} characters): ${CANDIDATE_GUIDANCE[field]}`).join('\n')}`;
// The rest of the original runner's opening for every proposal prompt, after "Please think deeply" and the problem.
const PROPOSAL_OPENING = `If your solution feels familiar, you've lost the signal. Find something genuinely new.

CRITICAL: Your solution must describe concrete mechanisms—what specifically happens when X occurs.
New laws or technology are fine. Metaphors that sound meaningful but lack mechanical specificity are not.

Counterintuitive solutions are welcome—even preferred—as long as you can argue why the counterintuitive element is valuable, not just strange.`;
const candidateKeys = Object.keys(CANDIDATE_LIMITS).join(', ');
const mechanismJson = (world) => `End your answer with the mechanism as one JSON object with the keys operator, roles (each with id, description${world ? ' and worldRuleIds' : ''}), ${world ? 'magicalElements (each with element and fix {kind, text}), ' : ''}strangest {element, preserved}, candidate {${candidateKeys}}${world ? ' and selfAudit {bottleneckRelief, fiat, capabilityProvenance, rationale} or null' : ''}.`;
// A curator returns its changes in exactly the forms life_alien_ontology_revise takes, so a script can pass them on
// unchanged; a test keeps this list and operationSchema in step. World regimes carry no roles or graded membership.
const operationForms = (worlds) => [
  `{op: "add_concept", concept: {id, label, operator, differentia [...], boundary${worlds ? '' : ', roles [{id, description}]'}}}`,
  `{op: "revise_concept", conceptId, and any of label, operator, differentia, boundary${worlds ? '' : ', roles'}}`,
  '{op: "add_partition", partition: {id, parentConceptId, childConceptIds (two or more), lens, query}}: more specific kinds of the parent, under a named lens',
  '{op: "revise_partition", partitionId, and any of childConceptIds, lens, query}',
  '{op: "remove_partition", partitionId}',
  '{op: "add_relation", relation: {id, kind (specialization, analogy, opposition, constrains, or other with a label), sourceConceptId, targetConceptId, label}}',
  '{op: "remove_relation", relationId}',
  '{op: "merge", keepConceptId, mergeConceptId}',
  '{op: "split", conceptId, partitionId, lens, query, children: two or more concepts, each with instanceSubjectNodeIds}',
  `{op: "assign_instance", subjectNodeId, conceptId, fit} or {op: "unassign_instance", subjectNodeId, conceptId}, for other ${worlds ? 'worlds' : 'candidates'}`,
  ...(worlds ? [] : ['{op: "set_membership", subjectNodeId, question, unit, shares [{conceptId, share}] (two or more), remainder}, with shares and remainder summing to 1, or {op: "clear_membership", subjectNodeId}']),
].map((form) => `- ${form}`).join('\n');
const decisionJson = (worlds) => `End your answer with the decision as one JSON object: verdict; conceptId; nearestConceptId; equivalence {nameChanged, actorChanged, parameterChanged, inputSignalChanged, primaryOperatorChanged, explanation} or null; fit (clear, partial, borderline or null); ${worlds ? 'signature with every axis as {code, note} or null; ' : ''}operations; redirect {addressedTo, relationToChange, alternatives, worldAsk} or null; rationale (up to 4,000 characters).

operations lists every change to the ontology, and is empty when nothing changes. The verdict places the ${worlds ? 'world' : 'candidate'} under review, so don't assign it yourself. admit_new needs an operation that creates its conceptId. Each operation is one of:
${operationForms(worlds)}

Labels take up to ${CONCEPT_LIMITS.label.toLocaleString('en-US')} characters, operators ${CONCEPT_LIMITS.operator.toLocaleString('en-US')}, each differentia ${CONCEPT_LIMITS.differentia.toLocaleString('en-US')}, boundaries ${CONCEPT_LIMITS.boundary.toLocaleString('en-US')} and lenses 400. Ids use letters, digits, dot, underscore, colon or hyphen.`;

// The engine's model vocabulary, for the roles that write model parts. The worked example is the paper's calculation
// office (paper/supplements/process-as-program), from another domain so that worlds are not all written alike.
const ENGINE_VOCABULARY = `THE ENGINE'S VOCABULARY
A model is a set of processes and laws.
- A process: {id, unit, value_type: {kind: "scalar", bounds: {minimum, maximum}}, initial_value: {kind: "scalar", value}, provenance: [short strings], support: [short strings]}. A fixed input also has update_mode: "static". Ids use letters, digits, dot, underscore and hyphen.
- A law: {id, operator, provenance: [short strings]}, optionally activation: "gated" (it runs only in a step in which an occurrence activates it; one that should keep running needs an occurrence that fires "while_true").
  - evolution: {role: "evolution", target: <process id>, derivative: <expression>}: the target changes at that rate per time unit.
  - relation: {role: "relation", target: <process id>, value: <expression>}: the target is computed from other processes.
  - occurrence: {role: "occurrence", trigger, effects: [{target, mode: "set" or "add", value: <expression>}], activates: [gated law ids]}. Triggers: {kind: "threshold", expression, comparison: "greater_or_equal", "greater_than", "less_or_equal" or "less_than", threshold: <number>, firing: "on_enter" (once, on crossing) or "while_true" (at every step)}, {kind: "hazard", rate: <expression>} (at random, at that rate), or {kind: "always"}. Occurrence laws cannot be gated.
- Expressions: {op: "constant", value}, {op: "process", process}, {op: "time"}, {op: "add", terms}, {op: "multiply", factors}, {op: "subtract", left, right}, {op: "divide", numerator, denominator}, {op: "negate", value}, {op: "minimum", values}, {op: "maximum", values}, {op: "clamp", value, minimum, maximum}, {op: "absolute", value}, {op: "exponential", value}, {op: "logistic", value}. There is no if: write a switch with clamp. For example clamp(1000 × x, 0, 1) is 1 while x is above 0.001 and 0 once x reaches 0.
- Plain numbers, never expressions: a trigger's threshold, clamp's minimum and maximum, a constant's value, and a process's bounds and starting value.
- Two laws must not set the same process in the same step: the engine refuses conflicting set effects. Give one law the set, use add instead, or merge the effects into one law.

A worked example from another domain, a calculation office, in words:
- backlog-flow: evolution of office.backlog at the rate office.ordered_hours − office.check_capacity
- queue: relation, office.queue_months = office.backlog / office.check_capacity
- delivery-rule: occurrence, when office.queue_months ≥ 3 (at every step while true): add 1 to office.unchecked_jobs; add −40 to office.backlog
- successor-funded: occurrence, when time ≥ 7 (once, on crossing): activate second-checker
- second-checker: gated relation, office.check_capacity = 160`;

// A check the writer runs before answering: the slips the engine most often refuses.
const modelChecklist = (scenario) => `Before you answer, check your JSON:
- every trigger threshold, clamp minimum and maximum, constant value, starting value and bound is a plain number;
- every comparison is greater_or_equal, greater_than, less_or_equal or less_than;
- no two laws set the same process in the same step: where two events can reset one process, give one of them add, or merge them into one law;
- every process a law reads or changes is declared${scenario ? ', in the model above or in your additions' : ''}, and every id is distinct;
- a run plan lasts at most ${RUN_LIMITS.horizon} time units, with a stepSize of at most 1;${scenario
    ? '\n- the measure uses the scenario\'s own processes, not ones that only an intervention adds;\n- each part\'s laws can be removed without breaking another part\'s.'
    : '\n- the rule map names only laws you wrote, and the observables name only processes you declared;\n- each rule map entry names one of the world\'s rules by its recorded id (R1, R2, ...) and lists at most 20 laws; what the world says that no rule covers goes in simplifications.'}`;

const feedbackText = (feedback) => (feedback ? `\n\nA previous attempt was refused:\n${feedback}\n\nCorrect it.` : '');

function rulesIndex(world) {
  return world.data.rules.map((rule) => `${rule.id}: ${rule.statement}`).join('\n');
}

function commissionFor(search, commissionNodeId, addressedTo) {
  if (commissionNodeId === null) return null;
  const commission = search.record(commissionNodeId, 'commission');
  if (!addressedTo.includes(commission.data.addressedTo)) {
    throw new Error(`Commission ${commissionNodeId} is addressed to ${commission.data.addressedTo}, not to ${addressedTo.join(' or ')}.`);
  }
  return commission;
}

function mechanismCard(mechanism) {
  const data = mechanism.data;
  return [
    `Operator: ${data.operator}`,
    `Roles: ${data.roles.map((item) => `${item.id} (${item.description})`).join('; ')}`,
    `Strangest element: ${data.strangest.element}. Kept as: ${data.strangest.preserved}`,
    data.magicalElements?.length ? `Magical elements: ${data.magicalElements.map((item) => `${item.element} -> ${item.fix.kind}: ${item.fix.text}`).join('; ')}` : null,
    'Candidate:',
    ...Object.keys(CANDIDATE_LIMITS).map((field) => `  ${field}: ${data.candidate[field]}`),
  ].filter(Boolean).join('\n');
}

export const modellingOn = (search) => search.problem?.data.worldModelling === 'on';
export const latestWorldModel = (search, worldNodeId) => search.worldModels.filter((item) => item.data.worldNodeId === worldNodeId).at(-1) ?? null;

// The runs behind a solution, for the roles after the solver. Empty for a solution solved without a model.
function modelBlock(search, solution, role) {
  if (!solution.data.scenarioNodeId) return '';
  const scenario = search.record(solution.data.scenarioNodeId, 'scenario');
  const keep = role === 'compiler' ? 'Keep the part the runs show doing the work, as well as what is strangest.'
    : 'Keep the part the world\'s runs show doing the work, or state the change as a disanalogy. The runs show what follows from the world\'s laws, not what works in our world.';
  return `\n\nWHAT THE WORLD'S MODEL SHOWED (the solver set the problem in a model of the world's laws and ran it):\n${runTable(scenario.data)}\n${keep}`;
}

export function mechanismLabel(search) {
  const labels = new Map(search.mechanisms.map((record) => [record.nodeId, `${record.data.candidate.label} [${record.nodeId}]`]));
  for (const world of search.worlds) labels.set(world.nodeId, `${world.data.title} [${world.nodeId}]`);
  return (subjectNodeId) => labels.get(subjectNodeId) ?? subjectNodeId;
}

// The solver sees only the statement and constraints, as in the original method: background
// context can disclose why the world exists, which would end the solver's purpose blindness.
function problemText(problem, { context = true } = {}) {
  return [problem.statement, context && problem.context ? `Context: ${problem.context}` : null,
    problem.constraints?.length ? `Constraints:\n${problem.constraints.map((item) => `- ${item}`).join('\n')}` : null].filter(Boolean).join('\n\n');
}

function tabuBank(search) {
  const bank = search.mechanisms.map((item) => item.data.candidate);
  return [
    'EXISTING SOLUTIONS:',
    bank.length ? JSON.stringify(bank, null, 2) : 'None yet',
    '',
    'Before proposing your solution, first list the core mechanism of each existing solution above.',
    'Then explicitly state which structural approaches you are AVOIDING because they already exist.',
  ].join('\n');
}

function mapText(search) {
  const state = search.ontologyState('mechanisms');
  const outcomes = search.ontologyState('outcomes');
  const gaps = ontologyGaps(state);
  const pairs = uncombinedPairs(search).slice(0, 12);
  // Ids alone do not tell a fresh context what a family or an outcome class is, so each is named.
  const named = (ontology, id) => { const concept = ontology.concepts.find((item) => item.id === id); return concept ? `${id} (${concept.label})` : id; };
  const outcomeClasses = outcomes.concepts.filter((concept) => concept.status === 'active');
  return [
    'The current map of candidate mechanisms (families, their operators and instances):',
    renderOntologyTree(state, { labelFor: mechanismLabel(search) }),
    ...(outcomeClasses.length ? ['', 'The claimed-outcome classes (what a candidate claims to achieve):',
      ...outcomeClasses.map((concept) => `- [${concept.id}] ${concept.label}: ${concept.operator}`)] : []),
    '',
    `Thin or unoccupied branches: ${gaps.thin.length ? gaps.thin.map((id) => named(state, id)).join(', ') : 'none yet'}`,
    ...(pairs.length ? [`Family and claimed-outcome combinations no candidate has yet: ${pairs.map((pair) => `${named(state, pair.familyId)} with ${named(outcomes, pair.outcomeId)}`).join('; ')}`] : []),
  ].join('\n');
}

async function modelSummary(service, modelHash) {
  const { model } = await service.inspectModel({ modelHash, includeDefinition: true });
  const meaning = model.meaning_model ?? {};
  const cap = (items, render) => items.slice(0, 200).map(render).join('\n') || '(none)';
  const short = (value) => (value && value.length > 240 ? `${textStart(value, 237)}...` : value ?? '');
  return { modelId: model.id, text: [
    `Model ${model.id} (time unit ${model.time_unit}). Cite records as kind:id.`,
    `Processes:\n${cap(model.processes ?? [], (item) => `- process:${item.id}${item.unit ? ` [${item.unit}]` : ''}${item.scale?.semantic_role ? `: ${short(item.scale.semantic_role)}` : ''}`)}`,
    `Referents:\n${cap(meaning.referents ?? [], (item) => `- referent:${item.id}: ${short(item.boundary)}`)}`,
    `Events:\n${cap(meaning.events ?? [], (item) => `- event:${item.id}: ${short(item.boundary)}`)}`,
    (model.laws ?? []).length ? `Laws:\n${cap(model.laws, (item) => `- law:${item.id}`)}` : null,
    (meaning.concepts ?? []).length ? `Concepts:\n${cap(meaning.concepts, (item) => `- concept:${item.id}${item.label ? `: ${item.label}` : ''}`)}` : null,
  ].filter(Boolean).join('\n\n') };
}

// The kinds a commission asks the next world or explorer to fill: active concepts of the named ontologies, each with
// whether it is still empty when the task is written.
function targetConcepts(search, commission, ontologies) {
  const ids = new Set(commission?.data.targetConceptIds ?? []);
  if (!ids.size) return [];
  return ontologies.flatMap((ontology) => {
    const state = search.ontologyState(ontology);
    const empty = new Set(ontologyGaps(state).empty);
    return state.concepts.filter((item) => ids.has(item.id) && item.status === 'active').map((item) => ({ ...item, ontology, empty: empty.has(item.id) }));
  });
}
const kindNoun = { mechanisms: 'mechanism family', outcomes: 'claimed outcome', worlds: 'world regime' };
const kindLine = (item, none) => `- ${item.label} (${kindNoun[item.ontology]}${item.empty ? `, ${none}` : ''}): ${item.operator}${item.boundary ? ` Boundary: ${item.boundary}` : ''}`;

// A transfer as a verifier reads it: the candidate in the target domain and how its roles map onto the model.
function transferCard(transfer) {
  const data = transfer.data;
  return [
    ...data.roleMap.map((item) => `- role ${item.roleId}: ${item.binding.kind === 'model' ? `${item.binding.ref} (${item.binding.how})` : item.binding.kind === 'new_component' ? `new component: ${item.binding.description}` : `unfilled: ${item.binding.reason}`}`),
    data.proxies?.length ? `Proxies: ${data.proxies.map((item) => `${item.element}: ${item.label}, ${item.proxy}`).join('; ')}` : null,
    data.disanalogies?.length ? `Where the analogy breaks: ${data.disanalogies.join(' ')}` : null,
    'Candidate:',
    ...Object.keys(CANDIDATE_LIMITS).map((field) => `  ${field}: ${data.candidate[field]}`),
  ].filter(Boolean).join('\n');
}

function avoidedConcepts(search, commissions, ontology) {
  const ids = new Set(commissions.flatMap((item) => item?.data.avoidConceptIds ?? []));
  return search.ontologyState(ontology).concepts.filter((item) => ids.has(item.id));
}

function avoidConceptText(search, commissions, ontology) {
  const concepts = avoidedConcepts(search, commissions, ontology);
  if (!concepts.length) return '';
  return `\n\nCommissioned avoidance (${ontology === 'worlds' ? 'world regimes' : 'mechanism families'}):\n${concepts.map((item) => `- ${item.id}: ${item.label}; ${item.operator}`).join('\n')}\n${ontology === 'worlds' ? 'Classify the world honestly. If it returns to an avoided regime, report that fact; do not invent a different classification to satisfy the commission.' : 'Seek a different operative relation; an avoid list is a direction to explore, not evidence of novelty.'}`;
}

// The words the search's other draw slots hold, in a world or in a prepared builder task.
const wordsOfOtherSlots = (search, slot) => new Set([...search.worlds.map((world) => world.data.seed),
  ...search.tasks.filter((task) => task.data.role === 'builder').map((task) => task.data.material.seed)]
  .filter((seed) => seed.drawIndex !== null && seed.drawIndex !== slot).map((seed) => seed.word.toLowerCase()));

export async function buildTask(service, { role, graphHash, searchRootId, accessScopes, inputs: rawInputs = {}, search: provided = null, plainDraw = false }) {
  const schema = taskInputSchemas[role];
  if (!schema) throw new Error(`Unknown alien task role ${role}. Roles: ${TASK_ROLES.join(', ')}.`);
  const search = provided ?? await readSearch(service, { graphHash, searchRootId, accessScopes });
  let preparedInputs = rawInputs;
  let inheritedCue = null;
  if (['compiler', 'explorer'].includes(role) && rawInputs.commissionNodeId) {
    const commission = search.record(rawInputs.commissionNodeId, 'commission');
    if (commission.data.addressedTo === 'retry') {
      const original = search.record(commission.data.retryOfNodeId, 'mechanism');
      const originalRole = original.data.source.kind === 'world' ? 'compiler' : 'explorer';
      if (role !== originalRole) throw new Error(`Commission ${commission.nodeId} retries a ${originalRole} task, not an ${role} task.`);
      if (role === 'compiler' && (rawInputs.worldNodeId !== original.data.source.worldNodeId || rawInputs.solutionNodeId !== original.data.source.solutionNodeId)) {
        throw new Error(`Commission ${commission.nodeId} retries world ${original.data.source.worldNodeId} and solution ${original.data.source.solutionNodeId}.`);
      }
      const originalTask = original.task?.taskNodeId ? storedTask(search, original.task.taskNodeId, [role]) : null;
      const originalPopulation = originalTask?.inputs.populationState
        ?? ({ target_only: 'none', A: 'tabu', B: 'map', C: 'none', D: 'tabu', E: 'map', F: 'none', G: 'tabu', H: 'map' }[original.data.condition]);
      preparedInputs = { ...(originalPopulation ? { populationState: originalPopulation } : {}), ...rawInputs };
      if (role === 'explorer' && !Object.hasOwn(rawInputs, 'cueWord') && rawInputs.drawCue !== true) {
        inheritedCue = originalTask?.material.cue ?? original.data.cue ?? null;
        if (inheritedCue) preparedInputs = { ...preparedInputs, cueWord: inheritedCue.word, drawCue: false };
      }
    }
  }
  const inputs = schema.parse(preparedInputs);
  const problem = requireProblem(search);
  const terms = targetTerms(problem);
  let text; let material = {}; let targetBlind = false; let purposeBlind = false; let targetLeaks = [];
  let recordAs;
  if (role === 'builder') {
    const commission = commissionFor(search, inputs.commissionNodeId, ['new_world']);
    // Each world holds one draw slot, and a prepared builder task reserves its slot, so tasks
    // prepared one after another for a fan-out draw distinct words. The default is the lowest
    // slot neither held nor reserved; an explicit slot must not be held by a world.
    const used = new Map(search.worlds.map((world) => [world.data.seed.drawIndex, world.nodeId]));
    const reserved = new Set(search.tasks.filter((task) => task.data.role === 'builder').map((task) => task.data.material.seed.drawIndex));
    let slot = inputs.slot;
    if (slot === null) { slot = 0; while (used.has(slot) || reserved.has(slot)) slot += 1; }
    if (used.has(slot)) throw new Error(`Draw slot ${slot} already holds world ${used.get(slot)}; choose a free slot or omit it.`);
    const seed = inputs.seedWord ? { word: inputs.seedWord, source: 'caller', bankId: null, bankSize: null, position: null, drawIndex: slot, salt: null }
      : drawSeed(searchRootId, slot, inputs.seedSalt, plainDraw ? undefined : wordsOfOtherSlots(search, slot));
    const operators = [...(commission?.data.operators ?? []), ...inputs.operators];
    const oracle = operators.some((item) => item.kind === 'oracle_premise');
    const departures = operators.length ? `\n\nAlso build these departures into the world:\n${operators.map((item) => `- ${operatorText[item.kind]}: ${item.statement}`).join('\n')}` : '';
    const ask = commission?.data.worldAsk ? `\n\nThe world should also make this relation ordinary and easy to reason about: ${commission.data.worldAsk}` : '';
    const regimes = targetConcepts(search, commission, ['worlds']);
    const kinds = regimes.length ? `\n\nThe world should be of one of these kinds:\n${regimes.map((item) => kindLine(item, 'no world yet')).join('\n')}` : '';
    text = `Please think deeply about this world-building task.

You are a world-builder. Describe a world where this concept is the FUNDAMENTAL LAW of physics:

SEED: ${seed.word}${departures}${ask}${kinds}

Describe:
1. The core principle - how does ${seed.word} govern everything?
2. 3-5 specific rules/laws that emerge from this principle
3. How people live, work, and organize society under these rules
4. What is easy in this world? What is hard?

Be specific and internally consistent. Do NOT try to solve any problems yet.

Begin with a title of at most twelve words, and number the rules R1, R2, ... so they can be cited.`;
    targetLeaks = findTargetLeaks([seed.word, ...operators.map((item) => item.statement), commission?.data.worldAsk ?? '', ...regimes.map((item) => kindLine(item, ''))].join('\n'), terms);
    targetBlind = !oracle && targetLeaks.length === 0;
    purposeBlind = true;
    material = { seed, operators, commissionNodeId: inputs.commissionNodeId, oraclePremise: oracle, ...(regimes.length ? { targetConceptIds: regimes.map((item) => item.id) } : {}) };
    recordAs = 'world';
  } else if (role === 'world_modeller') {
    const world = search.record(inputs.worldNodeId, 'world');
    text = `Please think deeply about this modelling task.

You are given an invented world. Write its laws as a model that a simulation engine can run, so that what follows from the laws can be seen by running them rather than by reading the description.

WORLD:
${world.data.text}

Rules as recorded:
${rulesIndex(world)}

${ENGINE_VOCABULARY}

Model the world's own laws: its physics, the rules above. Keep its oddity: write each rule as the world states it, not as our physics would have it. Model only what the rules say, and leave people and institutions out. If the world cannot be written with these laws, decline and say why.${feedbackText(inputs.feedback)}

${modelChecklist(false)}

End your answer with one JSON object: timeUnit (for example day); processes (at most ${RUN_LIMITS.processes}); laws (at most ${RUN_LIMITS.laws}); observables (the process ids to record, at most ${RUN_LIMITS.observables}); run {horizon (time units, at most ${RUN_LIMITS.horizon}), stepSize (for example 0.05)}; ruleMap (each {ruleId: one of the rule ids recorded above, lawIds: at most 20, how}: which laws express which rule); simplifications (what the world says that the model leaves out or changes); decline: null, or {reason} in place of processes and laws.`;
    targetLeaks = findTargetLeaks([world.data.text, ...world.data.rules.map((rule) => rule.statement)].join('\n'), terms);
    targetBlind = world.data.targetBlind !== false && targetLeaks.length === 0;
    purposeBlind = true;
    material = { worldNodeId: world.nodeId };
    recordAs = 'world_model';
  } else if (role === 'solver_frame') {
    const world = search.record(inputs.worldNodeId, 'world');
    const worldModel = search.record(inputs.worldModelNodeId, 'world_model');
    if (worldModel.data.worldNodeId !== world.nodeId) throw new Error(`World model ${worldModel.nodeId} models ${worldModel.data.worldNodeId}, not ${world.nodeId}.`);
    if (worldModel.data.decline) throw new Error(`The modeller declined ${world.nodeId}; prepare the solver task with worldNodeId ${world.nodeId} instead.`);
    text = `Please think deeply about this problem.

You live in a world with different physics:

WORLD RULES:
${world.data.text}

Rules as recorded:
${rulesIndex(world)}

The world's laws are written as a model that a simulation engine runs.

THE MODEL:
${describeModel(worldModel.data)}

A RUN OF THE WORLD, ${worldModel.data.run.horizon} ${worldModel.data.timeUnit}s:
${summaryText(worldModel.data.baseline.summary)}

PROBLEM: ${problemText(problem, { context: false })}

Before solving it, set the problem inside this world, so the engine can show what would happen:
1. Scenario: the problem's actors as processes that obey the world's laws, with the laws that act on them. Reuse the model's processes and laws by their ids, and add only what the problem needs. You may change starting values with overrides.
2. Measure: one measure of the problem, fixed now, before any run: final, mean, peak or minimum of a process; eventCount or meanInterval of a counter (a process that rises by one at each event); or cooccurrence of two or more counters within a time window (the share of their events that have another event that close). Give a warm-up time to ignore, whether higher or lower is better, and what the measure means here. The runs last as long as the world's run above unless you give a run plan of your own.
3. Interventions: up to ${RUN_LIMITS.interventions} ways to solve the problem, each made of named parts, at most ${RUN_LIMITS.parts} per intervention. Put each part in laws of its own, for example a second occurrence law on the same threshold, so that a part can be removed by itself: the engine runs each intervention whole and once without each part, to show which part does the work. A part's processes stay when it is removed. A part may add processes and observe them; the measure itself must use processes the scenario already has, so every run can be measured.

Requirements:
- The scenario and the interventions must USE the world's physics, not fight against them
- Do not reference our world or "normal" physics

${ENGINE_VOCABULARY}${feedbackText(inputs.feedback)}

${modelChecklist(true)}

End your answer with one JSON object: description (the problem inside the world, in a paragraph); processes and laws (the scenario's additions, in the JSON form above); overrides (each {processId, value}); observables (process ids to record); measure {kind, process, or counters and window, after, better, meaning}; run {horizon (time units, at most ${RUN_LIMITS.horizon}), stepSize (at most 1)} or null; interventions (each {id, label, parts: [{id, label, processes, laws, overrides}]}).`;
    purposeBlind = true;
    material = { worldNodeId: world.nodeId, worldModelNodeId: worldModel.nodeId };
    recordAs = 'scenario';
  } else if (role === 'solver') {
    const world = search.record(inputs.worldNodeId, 'world');
    const scenario = inputs.scenarioNodeId ? search.record(inputs.scenarioNodeId, 'scenario') : null;
    if (scenario && search.record(scenario.data.worldModelNodeId, 'world_model').data.worldNodeId !== world.nodeId) {
      throw new Error(`Scenario ${scenario.nodeId} is set in another world than ${world.nodeId}.`);
    }
    if (!scenario && modellingOn(search)) {
      const worldModel = latestWorldModel(search, world.nodeId);
      if (!worldModel) throw new Error(`World modelling is on for this search: prepare a world_modeller task with worldNodeId ${world.nodeId} first.`);
      if (!worldModel.data.decline) throw new Error(`World modelling is on for this search: prepare a solver_frame task with worldNodeId ${world.nodeId} and worldModelNodeId ${worldModel.nodeId}, record its scenario, then prepare the solver with scenarioNodeId.`);
    }
    text = `Please think deeply about solving this problem.

You live in a world with different physics:

WORLD RULES:
${world.data.text}

Rules as recorded:
${rulesIndex(world)}

PROBLEM: ${problemText(problem, { context: false })}

How would you solve this problem?

Requirements:
- Your solution must USE the world's physics, not fight against them
- Be specific about HOW the solution leverages the world's rules, citing them as R1, R2, ...
- Do not reference our world or "normal" physics`;
    if (scenario) text += `

WHAT THE WORLD'S MODEL SHOWED
You set the problem inside the world's model as: ${scenario.data.description}
The engine ran it, and each way to solve it, from the same start, several times each:
${runTable(scenario.data)}

Use what the runs showed. Cite the runs you rely on by their ids, for example intervention:a or ablation:a/b, as well as the rules.`;
    purposeBlind = true;
    material = { worldNodeId: world.nodeId, ...(scenario ? { scenarioNodeId: scenario.nodeId } : {}) };
    recordAs = 'solution';
  } else if (role === 'compiler') {
    const world = search.record(inputs.worldNodeId, 'world');
    const solution = search.record(inputs.solutionNodeId, 'solution');
    if (solution.data.worldNodeId !== world.nodeId) throw new Error(`Solution ${solution.nodeId} solves ${solution.data.worldNodeId}, not ${world.nodeId}.`);
    const commission = commissionFor(search, inputs.commissionNodeId, ['retry']);
    if (commission && !search.mechanisms.some((item) => item.nodeId === commission.data.retryOfNodeId && item.data.source.worldNodeId === world.nodeId)) {
      throw new Error(`Commission ${commission.nodeId} redirects a compilation of another world.`);
    }
    const population = inputs.populationState === 'tabu' ? `\n\n${tabuBank(search)}`
      : inputs.populationState === 'map' ? `\n\n${mapText(search)}\n\nUse the map to avoid rephrasing an occupied family while keeping this world's operative relation.` : '';
    const redirect = commission ? `\n\nA curator redirected an earlier compilation of this world. The retry must change this causal relation: ${commission.data.relationToChange}${commission.data.alternatives?.length ? `\nAlternatives the curator named (choosing one of them shows responsiveness, not discovery): ${commission.data.alternatives.join('; ')}` : ''}` : '';
    const worldCommission = world.data.commissionNodeId ? search.record(world.data.commissionNodeId, 'commission') : null;
    const avoidance = avoidConceptText(search, [worldCommission, commission], 'mechanisms');
    text = `Please think deeply about this problem.

PROBLEM:
${problemText(problem)}

${PROPOSAL_OPENING}

WORLD:
${world.data.text}

Rules as recorded:
${rulesIndex(world)}

SOLUTION:
${solution.data.text}${modelBlock(search, solution, 'compiler')}

Your task is to adapt this solution to our world:
1. First, imagine implementing this solution exactly as described. What would it look like?
2. Identify the "magical" elements—things that work in this world's physics but not ours.
3. For each magical element, iteratively fix it by either:
   - Inventing technology that could achieve the same effect
   - Finding existing technology/structures that approximate it
4. Preserve what's strangest—that's the leverage point. Don't sand it down to something familiar.${population}${redirect}${avoidance}

Then state the compiled mechanism:
- operator: the operative causal relation in one or two sentences, without the world's proper names and without the problem's domain terms
- roles: the two to eight parts the relation needs, each with the world rules (R1, ...) that supply it in this world
- magicalElements: each with its fix, as invented_technology, existing_approximation, institutional_substitute or unresolved
- strangest: the strangest element, and how the candidate keeps it
- candidate, ${candidateSpec}
- selfAudit, optional: bottleneck relief (clear, partial or none: does a world rule make a problem function automatic by assumption?), final-outcome fiat (pass, borderline or fail: does the principal operation simply assert the desired end?), and capability provenance (direct, amplified or mixed)

${mechanismJson(true)}`;
    material = { worldNodeId: world.nodeId, solutionNodeId: solution.nodeId, commissionNodeId: inputs.commissionNodeId, populationState: inputs.populationState,
      avoidConceptIds: avoidedConcepts(search, [worldCommission, commission], 'mechanisms').map((item) => item.id) };
    recordAs = 'mechanism';
  } else if (role === 'explorer') {
    const commission = commissionFor(search, inputs.commissionNodeId, ['explorer', 'retry']);
    const gaps = ontologyGaps(search.ontologyState('mechanisms'));
    // Cue draws have their own sequence, one per cued explorer task already prepared.
    const cueIndex = search.tasks.filter((task) => task.data.material?.cue).length;
    const cue = inheritedCue ?? (inputs.cueWord ? { word: inputs.cueWord, source: 'caller', drawIndex: null }
      : inputs.drawCue ? { ...drawSeed(`${searchRootId}:cue`, cueIndex), drawIndex: cueIndex } : null);
    const population = inputs.populationState === 'map' ? `\n\n${mapText(search)}` : inputs.populationState === 'tabu' ? `\n\n${tabuBank(search)}` : '';
    const cueText = cue ? `\n\nA random word for inspiration: ${cue.word}. Do not force a literal connection; it may become any metaphor, structure, process or principle.` : '';
    const direction = commission ? `\n\nDirection from the curator: ${commission.data.relationToChange ?? commission.data.rationale}${commission.data.alternatives?.length ? `\nAlternatives the curator named (choosing one of them shows responsiveness, not discovery): ${commission.data.alternatives.join('; ')}` : ''}${avoidConceptText(search, [commission], 'mechanisms')}` : '';
    const kinds = targetConcepts(search, commission, ['mechanisms', 'outcomes']);
    const fill = kinds.length ? `\n\nCommissioned kinds to fill:\n${kinds.map((item) => kindLine(item, 'no candidate yet')).join('\n')}` : '';
    const aim = kinds.length ? 'Propose one candidate of one of the commissioned kinds, and say which kind. Be genuinely novel: do not rephrase an existing family.'
      : inputs.populationState === 'map'
      ? 'Propose one candidate aimed at a thin or unoccupied branch, or at a mechanism the map lacks. Be genuinely novel: do not rephrase an existing family. First name the structures you are avoiding and why.'
      : inputs.populationState === 'tabu' ? 'Propose one new candidate outside the approaches you listed as avoided.' : 'Propose one candidate.';
    text = `Please think deeply about this problem.

PROBLEM:
${problemText(problem)}

${PROPOSAL_OPENING}${population}${cueText}${direction}${fill}

${aim} Then state:
- operator: the operative causal relation in one or two sentences
- roles: the two to eight parts it needs
- strangest: its strangest element, and how the candidate keeps it
- candidate, ${candidateSpec}

${mechanismJson(false)}`;
    text += '\n\nWhen recording this explorer output, use isolation.explorer (the legacy isolation.compiler key is also accepted).';
    material = { commissionNodeId: inputs.commissionNodeId, thin: gaps.thin, cue, populationState: inputs.populationState,
      avoidConceptIds: avoidedConcepts(search, [commission], 'mechanisms').map((item) => item.id),
      ...(kinds.length ? { targetConceptIds: kinds.map((item) => item.id) } : {}) };
    recordAs = 'mechanism';
  } else if (role === 'curator' || role === 'world_curator') {
    const worlds = role === 'world_curator';
    const outcomes = !worlds && inputs.ontology === 'outcomes';
    const ontology = worlds ? 'worlds' : inputs.ontology;
    const noun = worlds ? 'regime' : outcomes ? 'outcome class' : 'family';
    const nouns = worlds ? 'regimes' : outcomes ? 'outcome classes' : 'families';
    const operator = outcomes ? 'primary claimed outcome' : 'primary causal operator';
    const subject = search.record(inputs.subjectNodeId, worlds ? 'world' : 'mechanism');
    const state = search.ontologyState(ontology);
    const tree = renderOntologyTree(state, { labelFor: mechanismLabel(search) });
    // Fresh contexts do not have the server's tools, so tasks describe the decision, not the tool that records it.
    const verdicts = `Decide one verdict:
- admit_new: a new ${noun}, only when the ${operator} differs from the nearest one, not only its name, actor, parameter or input signal
- admit_instance: an instance of an existing ${noun}
- equivalent: an alias of an existing ${noun}; only name, actor, parameter or input signal changed
- reject_redirect: ${worlds ? 'a shallow restatement of a covered regime' : `an occupied ${noun}`}; name the causal relation the next ${worlds ? 'world' : 'proposal'} must change
State the equivalence test against the nearest ${noun}${outcomes ? ', recording a changed primary claimed outcome as primaryOperatorChanged' : ''}. Restructure when the ${worlds ? 'world' : 'candidate'} reveals a better distinction: add concepts, partitions (more specific kinds under a named lens), specializations, analogies or oppositions; merge aliases; split conflated ${nouns}. The ontology is a revisable hypothesis, not a neutral map. Do not prune an unusual branch because it feels unfamiliar.${worlds ? '' : ` When the ${worlds ? 'world' : 'candidate'} sits between ${nouns}, you may also give a graded membership: a question, a unit, shares over the ${nouns} it draws on and a remainder, summing to 1, beside its categorical assignment.`}`;
    if (worlds) {
      // Show the codes in use so a curator can reuse them; coverage compares codes.
      const used = {};
      for (const record of search.revisions) {
        if (record.data.ontology !== 'worlds' || !record.data.decision.signature) continue;
        for (const [axis, value] of Object.entries(record.data.decision.signature)) if (value) { used[axis] ??= {}; used[axis][value.code] = (used[axis][value.code] ?? 0) + 1; }
      }
      const codes = SIGNATURE_AXES.map((axis) => `- ${axis}: ${used[axis] ? Object.entries(used[axis]).map(([code, count]) => `${code} (${count})`).join('; ') : 'none yet'}`).join('\n');
      text = `You curate a population of invented worlds by their causal regimes. You do not know, and must not guess, what the worlds will be used for.

Current regime ontology:
${tree}

Signature codes already in use:
${codes}

World under review (${subject.nodeId}):
${subject.data.text}

Rules as recorded:
${rulesIndex(subject)}

${avoidConceptText(search, [subject.data.commissionNodeId ? search.record(subject.data.commissionNodeId, 'commission') : null], 'worlds')}

Code its causal signature on these axes: ${SIGNATURE_AXES.join(', ')}. For each axis give a code of at most 80 characters, reusing an existing world's code when the world agrees with it, and an optional note of at most 600 characters; use null when the world does not settle the axis.

${verdicts}

${decisionJson(true)}`;
      targetBlind = true;
    } else if (outcomes) {
      text = `You curate the claimed outcomes of candidate interventions: what each claims to achieve for the people it serves, not the mechanism by which it does so.

PROBLEM:
${problemText(problem)}

Current outcome ontology (each class's operator states the outcome that defines it):
${tree}

Candidate under review (${subject.nodeId}):
${mechanismCard(subject)}

Classify its principal claimed outcome. ${verdicts}

${decisionJson(false)}`;
    } else {
      const source = subject.data.source.kind === 'world'
        ? `compiled from world ${subject.data.source.worldNodeId} (seed ${search.record(subject.data.source.worldNodeId, 'world').data.seed.word})`
        : 'proposed directly by an explorer';
      text = `You are the curator of this search's mechanism ontology. You own admission and every change to it.

PROBLEM:
${problemText(problem)}

Current mechanism ontology:
${tree}

Candidate under review (${subject.nodeId}, ${source}):
${mechanismCard(subject)}

${verdicts} A retry that picks one of your named alternatives shows responsiveness, not discovery.

${decisionJson(false)}`;
    }
    material = { subjectNodeId: subject.nodeId, ontology, headNodeId: search.heads[ontology]?.nodeId ?? null };
    if (worlds) material.avoidConceptIds = avoidedConcepts(search,
      [subject.data.commissionNodeId ? search.record(subject.data.commissionNodeId, 'commission') : null], 'worlds').map((item) => item.id);
    recordAs = 'ontology_revision';
  } else if (role === 'transfer') {
    const mechanism = search.record(inputs.mechanismNodeId, 'mechanism');
    const state = search.ontologyState('mechanisms');
    const families = state.instances.filter((item) => item.subjectNodeId === mechanism.nodeId)
      .map((item) => state.concepts.find((concept) => concept.id === item.conceptId))
      .map((concept) => `${concept.id}: ${concept.label}. Operator: ${concept.operator}`);
    const model = await modelSummary(service, search.modelHash);
    text = `Transfer one compiled mechanism into the target domain, for ideation.

PROBLEM:
${problemText(problem)}

TARGET MODEL:
${model.text}

MECHANISM (${mechanism.nodeId}):
${mechanismCard(mechanism)}
${families.length ? `\nFamily: ${families.join('; ')}` : '\nFamily: not yet curated'}${mechanism.data.source.solutionNodeId ? modelBlock(search, search.record(mechanism.data.source.solutionNodeId, 'solution'), 'transfer') : ''}

1. Map every role: bind it to a model record (kind:id), describe the new component the domain would need, or leave it unfilled with the reason.
2. Label each magical element's proxy as portable (achievable with present means), inverse (the domain needs the opposite effect) or magical (no present means), and date the judgment.
3. List where the analogy breaks: at least one disanalogy.
4. Keep the mechanism's strangest element, as its card above states it. If the domain forces a change to it, say what changed and why, as a disanalogy.
5. Write the candidate in the domain's own terms, ${candidateSpec}
6. State the evidence needed before anyone relies on it.
7. If you grade how well the role alignment fits, do it as a fit Cut: name the comparison question and unit, and divide that one unit among matches, does not match and an unresolved remainder. Otherwise leave fit unscored.
A transfer records an idea and its mapping, not a finding. Do not claim efficacy.

End your answer with one JSON object: roleMap (each {roleId, binding} where binding is {kind: model, ref, how}, {kind: new_component, description} or {kind: unfilled, reason}), proxies (each {element, label, proxy, asOf}), disanalogies, candidate {${candidateKeys}}, fitCut ({question, unit, matches, doesNotMatch, remainder} summing to 1, or null) and evidenceNeeded.`;
    material = { mechanismNodeId: mechanism.nodeId, modelId: model.modelId, families };
    recordAs = 'transfer';
  } else if (role === 'verifier') {
    const subject = search.record(inputs.subjectNodeId);
    if (!['mechanism', 'transfer'].includes(subject.kind)) throw new Error(`A verifier checks a mechanism or a transfer; ${subject.nodeId} is a ${subject.kind}.`);
    const axis = AXIS_TEXT[inputs.axis];
    const card = subject.kind === 'mechanism' ? mechanismCard(subject) : transferCard(subject);
    // Novelty's incumbents from this search: the candidates found before this one. Never the candidate itself or, for a
    // transfer, the mechanism it carries; a later duplicate does not make the first finding unoriginal.
    // readSearch orders records by their creation clock. A transfer is a new candidate at its own step, even when
    // the mechanism it carries was found much earlier; compare both mechanisms and transfers already found then.
    const candidates = search.records.filter((item) => ['mechanism', 'transfer'].includes(item.kind));
    const at = candidates.findIndex((item) => item.nodeId === subject.nodeId);
    const earlier = at > 0 ? candidates.slice(0, at).filter((item) => item.nodeId !== subject.data.mechanismNodeId) : [];
    const reference = inputs.axis === 'novelty' && earlier.length
      ? `\n\nCANDIDATES THIS SEARCH FOUND BEFORE THIS ONE:\n${earlier.map((item) => `- ${item.data.candidate.label} [${item.nodeId}]: ${item.data.operator ?? item.data.candidate.core_mechanism}`).join('\n')}` : '';
    let opened = '';
    let probes = axis.probes; let rule = axis.rule;
    if (inputs.deepen) {
      const parent = search.record(inputs.deepen.verificationNodeId, 'verification');
      if (parent.data.subjectNodeId !== subject.nodeId || parent.data.axis !== inputs.axis) {
        throw new Error(`${parent.nodeId} checks ${parent.data.subjectNodeId} on ${parent.data.axis}; a deeper check keeps its subject and axis.`);
      }
      const probe = probeAt(parent.data.probes, inputs.deepen.probePath);
      if (!probe) throw new Error(`${parent.nodeId} has no probe at [${inputs.deepen.probePath.join(', ')}].`);
      opened = `\n\nTHE PROBE TO OPEN, on its own: ${probe.probe}\nJudge this probe only. Your status stands in for it in the check it came from.`;
      probes = 'the parts of the probe you are opening, each phrased so that the probe holds exactly when all of them hold: verified when the part holds, falsified when it does not.';
      rule = 'verified when every probe is verified, falsified when any probe is falsified, unknown otherwise.';
    }
    const cards = [PURE_CARDS.check, PURE_CARDS.framework, PURE_CARDS[inputs.axis], PURE_CARDS.fractal, PURE_CARDS.depth];
    text = `Please think carefully about one question only.

You are checking one candidate on one axis of a viability check, ${axis.name}. Other axes are judged elsewhere: you do not see their verdicts and should not guess them, because each axis must be judged on its own and no axis can make up for another.

PROBLEM:
${problemText(problem)}

CANDIDATE (${subject.nodeId}, a ${subject.kind === 'mechanism' ? 'mechanism' : 'transfer onto the target domain'}; its fields follow the nine-field proposal schema):
${card}${reference}

QUESTION: ${axis.question}
HOW TO WORK IT: ${axis.method}
PROBES: ${probes}
THE STATUS FOLLOWS FROM THE PROBES: ${rule}
CRITERION: ${axis.criterion}${opened}

How deep to go is Fractal Intelligence's call, by its marginal-value rule: open the question into probes, the sub-questions it depends on, where an answer is uncertain and would change the verdict, and answer each the same way, opening a probe further when it needs it. Stop where another level would change nothing. A probe that needs a fresh look can be opened later as its own check. Write any doubt that remains as a probe, so the probes carry the verdict.

Cards: ${cards.join(', ')}; the candidate follows ${PURE_CARDS.proposal}.

End your answer with one JSON object: status (verified, falsified or unknown: what the probes compose to, or by the criterion when you open none), reason, nearest (the nearest existing mechanism or practice, for novelty; otherwise null), probes (each {probe, finding, status, probes}).`;
    material = { subjectNodeId: subject.nodeId, subjectKind: subject.kind, axis: inputs.axis, cards: [PURE_CARDS.check, PURE_CARDS.framework, PURE_CARDS[inputs.axis]],
      ...(inputs.axis === 'novelty' ? { earlierNodeIds: earlier.map((item) => item.nodeId) } : {}),
      ...(inputs.deepen ? { deepens: inputs.deepen } : {}) };
    recordAs = 'verification';
  }
  // Fresh role contexts may have no MCP tools. Carry the reading requirement in
  // the stored task without introducing the private context the role excludes.
  text = `${grammarReadingInstructions}\n\nFor this isolated role, required reading is neutral method only and must not disclose the task's wider purpose. The caller must supply the complete unchanged grammar separately, or enable grammar resource reads or life_modeling_read. If an operational guide or example would reveal material beyond this packet, obtain neutral representation guidance from the caller instead. Do not seek additional project context, other tasks or prior outputs. Reading does not authorize additional model changes; perform only the role task below.\n\n${text}`;
  const condition = conditionLabel(role, inputs, Boolean(material.cue));
  const taskHash = digest({ schema: 'meaning-model-alien-task/v1', role, graphHash, searchRootId, inputs, text });
  const isolation = role === 'builder'
    ? (targetBlind ? 'Give this task and only the permitted neutral reading to a fresh context that has never seen the problem. Record the output as a world with the returned taskNodeId, and state the isolation you used.'
      : `This builder task is not target-blind (${targetLeaks.length ? `target terms: ${targetLeaks.join(', ')}` : 'oracle premise'}); the world record will say so. ${material.oraclePremise ? 'An oracle premise is target-aware by design; continue with that label if intentional.' : 'For a target-blind world, prepare a revised commission or operators without the listed target terms.'}`)
    : role === 'solver' ? 'Give this task to a fresh context that has not seen the builder task or the search\'s purpose. Record its answer as a solution with the returned taskNodeId.'
      : role === 'world_modeller' ? (targetBlind ? 'Give this task and only the permitted neutral reading to a fresh context that has never seen the problem. Record its JSON as a world_model with the returned taskNodeId; the server runs the model and refuses one the engine cannot run, with the engine\'s message for a retry (feedback).'
        : `This world is not target-blind (${targetLeaks.length ? `target terms: ${targetLeaks.join(', ')}` : 'its world record says so'}); the world model inherits that. Record its JSON as a world_model with the returned taskNodeId.`)
      : role === 'solver_frame' ? 'Give this task to a fresh context that has not seen the builder or modeller tasks or the search\'s purpose. Record its JSON as a scenario with the returned taskNodeId; the server runs the scenario and every intervention.'
      : role === 'world_curator' ? 'The world curator stays target-blind: a fresh context should see only this task and the permitted neutral reading.'
      : role === 'verifier' ? 'Give each axis its own fresh context that sees only this task: PURE judges the axes in isolation, so no verifier sees another axis\'s verdict. Record the answer as a verification with the returned taskNodeId, and state the isolation you used.'
        : 'A fresh context is preferred; record the isolation you used.';
  return { role, graphHash, searchRootId, inputs, text, material, condition, targetBlind, purposeBlind, targetLeaks, taskHash,
    taskRef: { role, graphHash, inputs, taskHash }, recordAs,
    isolationGuidance: `${isolation} The only permitted reading outside this task is the complete unchanged grammar and neutral operational representation guidance. Supply it separately or enable grammar reading; do not add target-specific context or other role outputs beyond what this task already includes.` };
}

// Tasks stored before task records existed were verified by recomputing them at their own graph
// revision. That survives only while the task wording is unchanged, so it is kept for such
// records and new records cite a stored task instead.
export async function verifyTaskRef(service, { taskRef, searchRootId, accessScopes, roles }) {
  if (!taskRef || !roles.includes(taskRef.role)) throw new Error(`This record needs a task from life_alien_task with role ${roles.join(' or ')}.`);
  const prepared = { role: taskRef.role, graphHash: taskRef.graphHash, searchRootId, accessScopes, inputs: taskRef.inputs };
  let task = await buildTask(service, prepared);
  // A builder task prepared when two slots could draw the same word holds its slot's plain draw.
  if (task.taskHash !== taskRef.taskHash && taskRef.role === 'builder') task = await buildTask(service, { ...prepared, plainDraw: true });
  if (task.taskHash !== taskRef.taskHash) throw new Error('taskRef does not match the task the server prepared at that graph revision; cite the stored task with taskNodeId instead.');
  return task;
}

// A stored task record is the authoritative text a role saw, so provenance survives later
// changes to the task wording.
export function storedTask(search, taskNodeId, roles) {
  const record = search.record(taskNodeId, 'task');
  if (!roles.includes(record.data.role)) throw new Error(`Task ${taskNodeId} is a ${record.data.role} task; this record needs a ${roles.join(' or ')} task.`);
  if (digest({ text: record.data.text }) !== record.data.textHash) throw new Error(`Task ${taskNodeId} does not match its recorded text hash.`);
  return { ...record.data, taskNodeId, taskHash: record.data.textHash };
}
