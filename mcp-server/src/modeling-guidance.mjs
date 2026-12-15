import { thinkInTheModelInstructions } from './model-questions.mjs';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { askTheUserFirst, constructionRecordInstructions, modelingSessionInstructions, readingTiming, sessionReadingInstructions } from './construction-principles.mjs';
import { firstWrite } from './first-write.mjs';
import { followsOurInstructions } from './agent-instructions.mjs';
import { toolGuideUri, toolsWithGuides } from './tool-guides.mjs';

export { askTheUserFirst };
import { forecastingMode, methodCoreInstructions, modelingWorkflows, pullableModes, purposeInstructions, purposeMethod, workflowForPurpose } from './workflow-guidance.mjs';

export { pullableModes };

export const modelingPurposes = Object.freeze([
  'creative_story',
  'source_reconstruction',
  'person_reflection',
  'observation',
  'forecasting',
  'counterfactual',
  'agent_memory',
  'user_memory',
  'human_author_feedback',
]);
// What each purpose is for, said where an agent chooses one: fresh agents asked about history took
// source_reconstruction, which models the world of an existing text, for research from sources.
export const purposeMeanings = Object.freeze({
  creative_story: 'a new story or other creative work, written from a model of its world',
  source_reconstruction: 'the world of an existing text, such as a novel or a play, rebuilt from the text; history or research from sources is observation',
  person_reflection: 'a self model: a real person\'s life, modeled with them, their own account beside the model\'s',
  observation: 'an account of what happened or what is the case, from evidence, sources or recalled knowledge: history, research, a situation',
  forecasting: 'what may happen, as forecasts issued before the outcome and scored after it',
  counterfactual: 'what would have happened had something gone differently',
  agent_memory: 'your own memory of the work across sessions',
  user_memory: 'a memory of the user: what they said, prefer and committed to',
  human_author_feedback: 'feedback on a human author\'s own work, which they write and direct',
});
export const purposeChoice = `Choose by what the work is. ${modelingPurposes.map((purpose) => `${purpose}: ${purposeMeanings[purpose]}`).join('. ')}.`;

export const modelingSessionModes = Object.freeze([
  'first_use',
  'repeat_same_domain',
  'new_domain',
  'consequential',
  'continuation',
]);

// Continuing someone's recorded work: read the record before changing it, then keep recording.
export const continuationSteps = Object.freeze([
  'Read life_construction_replay for history you have not already read, at outline level. When you retain the relevant history and exact known graph head, reuse that reading and inspect only subsequent revisions and relevant records. If saved work may have advanced, establish the intended head and lineage before acting. For unfamiliar history, lost context or an ambiguous branch, read from the start: every model and graph revision with the first line of each note.',
  'Read life_model_outline on the intended graph when its current structure is unfamiliar or has changed; reuse a retained outline at the same exact head.',
  'Open reasoning or full detail, life_narrative_query or life_model_inspect only where you need it, before your first change.',
  'Record consequential findings, changed plans and open questions under your own holder, batching related notes and linking those that build on, answer or replace earlier ones with refines, answers or supersedes. Routine continuation needs no separate reading-plan or compliance record.',
]);

// Compatibility helpers: operational guides are always the entry. Legacy environment or
// caller settings cannot reinstate a paper-reading requirement, and resources are canonical.
export function readingMode() {
  return 'guides';
}

export function servedText(_uri, text) {
  return text;
}

export const modelingTheoryUris = Object.freeze([
  'life-sim://theory/meaning-model',
  'life-sim://theory/life-simulation',
]);

export const modelingFreedom =
  `The modeler chooses the form: processes, categories, relationships and vocabulary fitted to the application, whether adapted from a template or authored directly. The freedom is over form, not over depth. ${thinkInTheModelInstructions} Use the account to compare explanations, explore developments and guide inquiry; develop and revise its categories as part of that work, preserving earlier versions and the applicable validation and authority rules.`;

export const starterSelection =
  'Templates are suggestions: person_scaffold (the Book\'s nine slow processes), change_arc_scaffold and the other starters load structure without semantic scores. Look at them and ask whether what you model is understood better through them, through processes of your own, or through subcategories of either. Story and Decision compilers carry authored numerical meanings and behavioural laws; inspect those assumptions before choosing them.';

export const scaleReview =
  'Start macro to micro: assess the enclosing system and its longer-term developments before selecting local detail. State the focal interval and a useful broader horizon; connect large-scale processes and enduring events to the focal processes through evidenced relationships or explicit hypotheses. Record the assessment in Understanding Nodes, with missing evidence and deliberate scope exclusions. Choose depth and timescales for the question, without a fixed ontology or horizon. A long event alone is not a numerical trend: retain dated process values, their evidence cutoffs and uncertainty. Revisit the broader account when local findings change it.';

export const conceptualReview =
  'Within the agreed delegation, review numerical meaning and conceptual depth without waiting for the user to suggest them. Consider authored judgment scales for relevant meanings, motives, capacities or process changes that are not directly measured; define their comparison, units, anchors and uncertainty, and preserve source measurements separately. Open important concepts into useful parts or alternative lenses using native concepts and abstract cuts, then deepen a child when its label does not explain the relevant behavior or distinction. Assess how meanings differ across dates, actors or contexts; distinguish a changing world from a changed estimate, viewpoint or rubric. Store these assessments as Understanding Nodes linked to the actual definitions and evidence. Revisit them after consequential findings or revisions. Explain adequate boundaries, missing evidence or deliberate exclusions; do not invent scores, change or detail just to fill a checklist. A guess with an honest band, a tag and a reason is not filler: it is how the world is generated.';

const START_HERE_FILE = new URL('../../docs/START_HERE.md', import.meta.url);
// What the Meaning Model is for and how to work in it: served first, in the server instructions, at the head of
// life_modeling_context and as the first required resource, so every agent meets the point before any procedure.
export const startHereText = readFileSync(START_HERE_FILE, 'utf8');

const resourceDefinitions = Object.freeze([
  {
    id: 'start-here',
    uri: 'life-sim://guide/start-here',
    title: 'What the Meaning Model is for, and how to work in it',
    description: 'Read first: the point of the tool, the grammar in brief, how long readings and finer readings relate, the working loop between the world and the writing, and how to tag what is sourced, inferred or invented.',
    mimeType: 'text/markdown',
    file: START_HERE_FILE,
    category: 'protocol',
  },
  {
    id: 'process-breakdown',
    uri: 'life-sim://guide/process-breakdown',
    title: 'Breaking reality down into processes: the minimum depth',
    description: 'Required before building, in every mode: the conceptual decomposition algorithm, and process trees from the Universe down to one moment of one life, for the world, people, institutions, machines and places. It sets the least depth every model is expected to reach.',
    mimeType: 'text/markdown',
    file: new URL('../../docs/PROCESS-BREAKDOWN.md', import.meta.url),
    category: 'protocol',
  },
  {
    id: 'meaning-model-grammar',
    uri: 'life-sim://protocol/grammar',
    title: 'Meaning Model Minimized Grammar',
    description: 'Complete current grammar appendix, with included definitions expanded. Read before writing records by hand, assessing a model or beginning a deeper pass; the operational guides map this target contract to the current Rust host.',
    mimeType: 'text/x-tex',
    file: new URL('../../paper/meaning-model-grammar.tex', import.meta.url),
    category: 'protocol',
  },
  {
    id: 'meaning-model-paper',
    uri: 'life-sim://theory/meaning-model',
    title: 'The Meaning Model: Constructing Worlds and Stories at Progressive Resolution',
    description:
      'Canonical theory and construction manuscript for progressively resolved worlds, concepts, perspective-separated understanding, and stories. Its included files are expanded inline.',
    mimeType: 'text/x-tex',
    file: new URL('../../paper/meaning-model.tex', import.meta.url),
    category: 'theory',
  },
  {
    id: 'life-simulation-paper',
    uri: 'life-sim://theory/life-simulation',
    title: 'Life Simulation - frozen companion paper source',
    description:
      'Frozen companion theory of temporal trajectories, candidate worlds, learning, accepted chronology, and projections; source file digests are recorded in docs/companions/life-simulation/SOURCE.json.',
    mimeType: 'text/x-tex',
    file: new URL('../../docs/companions/life-simulation/life-simulation.tex', import.meta.url),
    category: 'theory',
  },
  {
    id: 'modeling-protocol',
    uri: 'life-sim://protocol/modeling',
    title: 'Meaning Model Modeling Protocol',
    description:
      'Operational modeling contract and entry procedure; the papers are optional references.',
    mimeType: 'text/markdown',
    file: new URL('../../docs/MODELING_PROTOCOL.md', import.meta.url),
    category: 'protocol',
  },
  {
    id: 'number-test',
    uri: 'life-sim://guide/number-test',
    title: 'The number test: does a number over time make sense here?',
    description: 'Why the process breakdown\'s categories make sense: six questions every category must answer before it is valued (its form, what each value means, what it is compared against, whether it can be guessed, what moves it, the verdict), applied with actual numbers to every example in the breakdown, from the world since 10,000 BCE to one person\'s fear and love. Use it when a scale, a Cut or a category is in doubt.',
    mimeType: 'text/markdown',
    file: new URL('../../docs/NUMBER-TEST.md', import.meta.url),
    category: 'protocol',
  },
  {
    id: 'general-modeling-guide',
    uri: 'life-sim://guide/general-modeling',
    title: 'General-purpose World Modeling with Jev',
    description: 'Macro-to-micro modeling, long-term context, domain-defined processes, compact world construction, optional Jev estimation and graph-backed review without storytelling requirements.',
    mimeType: 'text/markdown',
    file: new URL('../../docs/GENERAL_MODELING.md', import.meta.url),
    category: 'protocol',
  },
  {
    id: 'memory-guide',
    uri: 'life-sim://guide/memory',
    title: 'Agent and User Memory as Continuing Process Models',
    description: 'Scoped, attributed memory that develops ongoing processes through the shared model and Understanding Graph.',
    mimeType: 'text/markdown',
    file: new URL('../../docs/MEMORY.md', import.meta.url),
    category: 'protocol',
  },
  {
    id: 'human-author-feedback-guide',
    uri: 'life-sim://guide/human-author-feedback',
    title: 'Human Authorship with Model-based Feedback',
    description: 'Read-only feedback and human-directed revision using the common construction method without taking over authorship.',
    mimeType: 'text/markdown',
    file: new URL('../../docs/HUMAN_AUTHOR_FEEDBACK.md', import.meta.url),
    category: 'protocol',
  },
  {
    id: 'narrative-understanding-graph-protocol',
    uri: 'life-sim://protocol/narrative-understanding-graph',
    title: 'Narrative Understanding Graph Protocol',
    description:
      'Exact optional Rust graph schema, atomic batch workflow, projections, anchors, and limitations.',
    mimeType: 'text/markdown',
    file: new URL('../../docs/NARRATIVE_UNDERSTANDING_GRAPH.md', import.meta.url),
    category: 'protocol',
  },
  {
    id: 'person-and-voice-guide',
    uri: 'life-sim://guide/person-and-voice',
    title: 'Modeling a person and their voice: start here',
    description: 'Start here to model a real person so as to write in their voice: choose a voice model, a person model, both, or ideas for pieces; infer the person (the default) or record only what is known; and read the voice and the person apart in one graph.',
    mimeType: 'text/markdown',
    file: new URL('../../docs/PERSON-AND-VOICE.md', import.meta.url),
    category: 'protocol',
  },
  {
    id: 'voice-modeling-guide',
    uri: 'life-sim://guide/voice-modeling',
    title: 'Modeling a voice',
    description: 'How someone writes or speaks, per register and over time: samples with their authorship, counts and qualities, the person\'s own account, briefs that cite the model, corrections that supersede, and forecasts of their verdict.',
    mimeType: 'text/markdown',
    file: new URL('../../docs/VOICE-MODELING.md', import.meta.url),
    category: 'protocol',
  },
  {
    id: 'modeling-a-person-guide',
    uri: 'life-sim://guide/modeling-a-person',
    title: 'Modeling a person',
    description: 'A real person modeled like a principal character, to the process breakdown\'s depth: a life from birth in periods, the nine slow processes, their own processes, wants, outlook, threat, framing and deciding, feelings, shocks, causes, relationships and lenses, for any work that models a real person: inferred from their material with every guess labeled (the default), or recorded only as far as the material shows.',
    mimeType: 'text/markdown',
    file: new URL('../../docs/MODELING-A-PERSON.md', import.meta.url),
    category: 'protocol',
  },
  {
    id: 'piece-ideas-guide',
    uri: 'life-sim://guide/piece-ideas',
    title: 'Ideas for pieces in their voice',
    description: 'What a person could publish next, from a model of them: each idea with its audience, its angle, why it is theirs, what it would use and what is missing, checked against what they have already published.',
    mimeType: 'text/markdown',
    file: new URL('../../docs/PIECE-IDEAS.md', import.meta.url),
    category: 'protocol',
  },
  {
    id: 'story-profile',
    uri: 'life-sim://profile/story',
    title: 'Story Modeling Profile',
    description: 'Purpose-specific instructions and output contract for fiction and source reconstruction.',
    mimeType: 'text/markdown',
    file: new URL('../../profiles/STORY_MODELING.md', import.meta.url),
    category: 'profile',
  },
  {
    id: 'person-profile',
    uri: 'life-sim://profile/person',
    title: 'Self Model Profile',
    description: 'Consent-bounded three-view instructions for a self model: reflective modeling of a life interval.',
    mimeType: 'text/markdown',
    file: new URL('../../profiles/PERSON_MODELING.md', import.meta.url),
    category: 'profile',
  },
  {
    id: 'everest-meaning-example',
    uri: 'life-sim://example/everest-meaning-model',
    title: 'Everest Meaning Model Example',
    description: 'Checked authored example connecting semantic records to an executed Everest world.',
    mimeType: 'text/markdown',
    file: new URL(
      '../../docs/examples/EVEREST-MEANING-MODEL.md',
      import.meta.url,
    ),
    category: 'example',
  },
  {
    id: 'fearless-care-example',
    uri: 'life-sim://example/fearless-care',
    title: 'Fearless Care Matched Experiment',
    description:
      'Rust-backed fictional comparison separating threat knowledge, fear, concern, attachment, and action consequences.',
    mimeType: 'text/markdown',
    file: new URL('../../docs/examples/FEARLESS-CARE.md', import.meta.url),
    category: 'example',
  },
  {
    id: 'book-of-conditions-modeling-example',
    uri: 'life-sim://example/book-of-conditions-modeling',
    title: 'The Book of Conditions: Modeling Lives, Constraints, and Voice',
    description: 'Worked modeling judgments from the Book: concurrent life processes, distinct wants/outlook/appraisal Cuts, independent checking capacity, process-grounded voice, and useful opening or sufficient-here decisions. Its categories are optional.',
    mimeType: 'text/markdown',
    file: new URL('../../docs/examples/BOOK-OF-CONDITIONS-MODELING.md', import.meta.url),
    category: 'example',
  },
  {
    id: 'minimal-model-and-graph-example',
    uri: 'life-sim://example/minimal-model-and-graph',
    title: 'Minimal Model and Graph: complete valid payloads',
    description: 'Copyable, test-verified payloads for life_profile_compile, life_model_register (one referent, events, a scalar process and a normalized Cut) and life_narrative_register (one document root and one dated canon record with anchors).',
    mimeType: 'text/markdown',
    file: new URL('../../docs/examples/MINIMAL-MODEL-AND-GRAPH.md', import.meta.url),
    category: 'example',
  },
  {
    id: 'application-categories-example',
    uri: 'life-sim://example/application-categories',
    title: 'Application-Specific Categories and Revision',
    description: 'Choose optional starters, use a model for inquiry, and revise application categories with an executable Rust example.',
    mimeType: 'text/markdown',
    file: new URL('../../docs/examples/APPLICATION-CATEGORIES.md', import.meta.url),
    category: 'example',
  },
]);

const byUri = new Map(resourceDefinitions.map((definition) => [definition.uri, definition]));
// Texts served at run time, read with life_modeling_read like the guides above: an enabled add-on's guide, the complete
// instructions of a tool whose description is longer than clients keep, and this server's own instructions. Each is
// loaded when read; registering a URI again replaces it.
const servedDefinitions = new Map();
export function serveReadableResource({ uri, id, title, description, mimeType = 'text/markdown', category, load }) {
  if (byUri.has(uri)) throw new Error(`${uri} is a fixed guide and cannot be served again.`);
  servedDefinitions.set(uri, { uri, id, title, description, mimeType, category, load });
}
// Every text life_modeling_read can open: the fixed guides, then what this server serves.
export function listReadableResources() {
  return [...listModelingResources(), ...[...servedDefinitions.values()].map(({ load: _load, ...definition }) => definition)];
}

function sha256(text) {
  return createHash('sha256').update(text).digest('hex');
}

// A served LaTeX paper includes its \input files inline, so a reader of the resource sees the
// definitions, boxes and figures the text relies on. Only plain relative names are expanded.
export async function expandTexInputs(text, file) {
  const pattern = /^[ \t]*\\input\{([A-Za-z0-9_\-]+(?:\/[A-Za-z0-9_\-]+)*)(\.tex)?\}[ \t]*$/gm;
  const names = [...new Set([...text.matchAll(pattern)].map((match) => match[1]))];
  const included = new Map(await Promise.all(names.map(async (name) => [name, await readFile(new URL(`${name}.tex`, file), 'utf8')])));
  return text.replace(pattern, (_line, name) => `% ---- Begin included file ${name}.tex, expanded inline for this resource ----\n${included.get(name).replace(/\n$/, '')}\n% ---- End included file ${name}.tex ----`);
}

async function loadDefinition(definition) {
  const raw = definition.load ? await definition.load() : await readFile(definition.file, 'utf8');
  const text = definition.mimeType === 'text/x-tex' && definition.file ? await expandTexInputs(raw, definition.file) : raw;
  return {
    id: definition.id,
    uri: definition.uri,
    title: definition.title,
    description: definition.description,
    mimeType: definition.mimeType,
    category: definition.category,
    sha256: sha256(text),
    bytes: Buffer.byteLength(text),
    text,
  };
}

export function listModelingResources() {
  return [...resourceDefinitions.filter(({ category }) => category !== 'theory'),
    ...resourceDefinitions.filter(({ category }) => category === 'theory')]
    .map(({ file: _file, ...definition }) => definition);
}

export async function readModelingResource(uri) {
  const definition = byUri.get(uri) ?? servedDefinitions.get(uri);
  if (!definition) throw new Error(`Unknown modeling resource ${uri}.`);
  return loadDefinition(definition);
}

// Tool-only MCP hosts can read the same canonical resources without a second
// document copy. Offsets are UTF-16 string positions in the digest-bound text.
// The headings of a guide, outside code blocks, each with where it starts and how long its section runs (up to the next
// heading at the same or a higher level). The guides are Markdown; the grammar and the two papers are LaTeX, so their
// \section, \subsection, \subsubsection and \paragraph lines are headings too, outside verbatim and listings.
const LATEX_LEVELS = { section: 1, subsection: 2, subsubsection: 3, paragraph: 4 };
// A LaTeX title as plain words: escaped characters kept, commands such as \texttt{...} reduced to their text.
const plainLatex = (title) => title.replace(/\\([_&%$#])/gu, '$1').replace(/\\[A-Za-z]+\*?\{([^{}]*)\}/gu, '$1')
  .replace(/\\[A-Za-z]+\*?/gu, '').replace(/[{}]/gu, '').replace(/~/gu, ' ').replace(/\s+/gu, ' ').trim();
function latexHeading(line) {
  const match = /^\s*\\(section|subsection|subsubsection|paragraph)\*?(?:\[[^\]]*\])?\{/u.exec(line);
  if (!match) return null;
  let depth = 1, title = '';
  for (const character of line.slice(match[0].length)) {
    if (character === '{') depth += 1; else if (character === '}') depth -= 1;
    if (depth === 0) return { level: LATEX_LEVELS[match[1]], title: plainLatex(title) };
    title += character;
  }
  return null;
}
export function guideHeadings(text) {
  const headings = [];
  let fenced = false, verbatim = false, at = 0;
  for (const line of text.split('\n')) {
    if (/^\s*(```|~~~)/u.test(line)) fenced = !fenced;
    if (/\\begin\{(verbatim|lstlisting|minted)\}/u.test(line)) verbatim = true;
    const match = !fenced && !verbatim && /^(#{1,6})\s+(.+?)\s*#*\s*$/u.exec(line);
    const latex = !fenced && !verbatim && !match ? latexHeading(line) : null;
    if (match) headings.push({ level: match[1].length, title: match[2], offset: at });
    else if (latex?.title) headings.push({ ...latex, offset: at });
    if (/\\end\{(verbatim|lstlisting|minted)\}/u.test(line)) verbatim = false;
    at += line.length + 1;
  }
  for (const [index, heading] of headings.entries()) {
    const next = headings.slice(index + 1).find((later) => later.level <= heading.level);
    heading.characters = (next ? next.offset : text.length) - heading.offset;
  }
  return headings;
}

// The largest page: enough for the 81,000-character process breakdown in one read, and with its JSON escaping still
// under the 100,000 characters life_modeling_read declares for its results.
export const MAX_PAGE_CHARACTERS = 90_000;
// The sections of a guide that begin after a character offset, by their titles: the chapters, not their subsections.
const SECTIONS_AHEAD = 24;
function sectionsAhead(text, from) {
  const headings = guideHeadings(text);
  const top = Math.min(2, ...headings.filter((heading) => heading.level > 1).map((heading) => heading.level));
  const ahead = headings.filter((heading) => heading.offset >= from && heading.level <= top).map((heading) => heading.title);
  if (!ahead.length) return '';
  return ` Still ahead: ${ahead.slice(0, SECTIONS_AHEAD).join('; ')}${ahead.length > SECTIONS_AHEAD ? `; and ${ahead.length - SECTIONS_AHEAD} more` : ''}.`;
}

export async function readModelingResourcePage({ uri, offset = 0, maxCharacters = 24_000, expectedSha256, section }) {
  if (!Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(maxCharacters)
    || maxCharacters < 1 || maxCharacters > MAX_PAGE_CHARACTERS) throw new Error('Invalid resource page range.');
  const resource = await readModelingResource(uri);
  if (expectedSha256 && expectedSha256 !== resource.sha256) throw new Error('The resource changed; restart reading from offset 0.');
  // A guide can be read a section at a time: its contents first, then the sections the work needs.
  let text = resource.text, sectionTitle = null;
  if (section !== undefined) {
    const headings = guideHeadings(resource.text);
    if (section === 'contents') {
      const { text: _whole, ...meta } = resource;
      return { ...meta, contents: headings.map(({ level, title, offset: at, characters }) => ({ level, title, offset: at, characters })),
        totalCharacters: resource.text.length, next: 'Read a section with section set to its title.', readingVerified: false };
    }
    const wanted = section.trim().toLowerCase();
    const heading = headings.find((item) => item.title.toLowerCase() === wanted) ?? headings.find((item) => item.title.toLowerCase().startsWith(wanted));
    if (!heading) throw new Error(`${uri} has no section "${section}"; read section "contents" for its headings.`);
    text = resource.text.slice(heading.offset, heading.offset + heading.characters);
    sectionTitle = heading.title;
  }
  if (offset > text.length) throw new Error('Resource page offset is past the end.');
  let end = Math.min(text.length, offset + maxCharacters);
  // Keep surrogate pairs intact when pages are concatenated by clients.
  if (end < text.length && /[\uDC00-\uDFFF]/u.test(text[end]) && /[\uD800-\uDBFF]/u.test(text[end - 1])) end += 1;
  return { ...resource, text: text.slice(offset, end), offset,
    ...(sectionTitle !== null ? { section: sectionTitle } : {}),
    nextOffset: end < text.length ? end : null, totalCharacters: text.length,
    // Agents read a first page and stopped; a page that is not the last says so in words, and names the sections that
    // lie ahead, so that what the reader has not seen is known by name: a guide's least depth may be its last table.
    ...(end < text.length ? { continues: `This page ends at character ${end} of ${text.length}${sectionTitle !== null ? ' of this section' : ''}: read on with offset ${end}.${sectionTitle === null ? sectionsAhead(resource.text, end) : ''}` } : {}),
    readingVerified: false };
}

function profileUri(purpose) {
  if (purpose === 'agent_memory' || purpose === 'user_memory') return 'life-sim://guide/memory';
  if (purpose === 'human_author_feedback') return 'life-sim://guide/human-author-feedback';
  if (purpose === 'creative_story' || purpose === 'source_reconstruction') {
    return 'life-sim://profile/story';
  }
  if (purpose === 'person_reflection') return 'life-sim://profile/person';
  return null;
}

function exampleUri(purpose) {
  if (purpose === 'person_reflection') return 'life-sim://example/fearless-care';
  if (purpose === 'creative_story' || purpose === 'source_reconstruction') {
    return 'life-sim://example/everest-meaning-model';
  }
  return 'life-sim://example/minimal-model-and-graph';
}

function ensurePurpose(purpose) {
  if (!modelingPurposes.includes(purpose)) {
    throw new Error(`Unsupported modeling purpose ${purpose}.`);
  }
}

function ensureMode(sessionMode) {
  if (!modelingSessionModes.includes(sessionMode)) {
    throw new Error(`Unsupported modeling session mode ${sessionMode}.`);
  }
}

export async function buildModelingContext({
  purpose,
  sessionMode,
  instructionsMode = 'full',
  modes = [],
  addons = [],
  configured = null,
}) {
  ensurePurpose(purpose);
  ensureMode(sessionMode);
  for (const mode of modes) if (!pullableModes.includes(mode)) throw new Error(`Unsupported mode ${mode}; modes that can be pulled into any purpose: ${pullableModes.join(', ')}.`);
  // The forecasting purpose is the forecasting mode as the whole work, so it always carries the mode.
  const forecasting = modes.includes('forecasting') || purpose === 'forecasting';
  const [startHere, breakdown, grammar, meaning, life, protocol] = await Promise.all([
    readModelingResource('life-sim://guide/start-here'),
    readModelingResource('life-sim://guide/process-breakdown'),
    readModelingResource('life-sim://protocol/grammar'),
    readModelingResource('life-sim://theory/meaning-model'),
    readModelingResource('life-sim://theory/life-simulation'),
    readModelingResource('life-sim://protocol/modeling'),
  ]);
  const theoryDigests = {
    meaningModel: meaning.sha256,
    lifeSimulation: life.sha256,
  };
  const theoryReference = 'Optional theory reference: open the relevant section when a rule or distinction needs a fuller explanation. Reading the paper is not a prerequisite for modeling.';
  const selectedProfile = profileUri(purpose);
  const selectedExample = exampleUri(purpose);
  const orderedResources = [
    { uri: startHere.uri, sha256: startHere.sha256, required: true, due: 'start',
      reason: 'Read first, before the grammar: what the tool is for, how long and finer readings relate, and the working loop. Its text also opens this context as startHere. Reuse it while you retain it unchanged.' },
    { uri: breakdown.uri, sha256: breakdown.sha256, required: true, due: 'start',
      reason: 'Read second, before you build anything: the conceptual decomposition algorithm and the least depth every model must reach, with process trees from the Universe down to one moment of one life. Carve differently and go further if you like, never shallower. Reuse it while you retain it unchanged.' },
    { uri: grammar.uri, sha256: grammar.sha256, required: true, due: 'before-depth',
      reason: 'Every fresh agent reads the complete grammar, including delegated agents: before writing records by hand, assessing a model or beginning a deeper pass. Reuse only while the unchanged contents are retained; refresh after changes or loss of context.' },
    {
      uri: protocol.uri,
      sha256: protocol.sha256,
      required: true,
      due: 'before-depth',
      reason: 'The operational modeling contract and entry procedure. Read with the grammar, and again when changed; reuse unchanged guidance that you retain.',
    },
    ...(!selectedProfile ? [{ uri: 'life-sim://guide/general-modeling', required: true, due: 'before-depth', reason: 'General modeling workflow, compact construction, optional Jev estimation and exact review/record boundaries. Reuse unchanged guidance that you retain.' }] : []),
    ...(selectedProfile
      ? [{ uri: selectedProfile, required: true, due: 'before-depth', reason: 'Purpose-specific modeling and output contract: read with the grammar, and before writing what the purpose delivers. Reuse unchanged guidance that you retain.' }]
      : []),
    { uri: selectedExample, required: true, due: 'before-depth', reason: 'Inspect one worked representation before writing records by hand or expanding the model past its rough first account; reuse that reading while it remains applicable and unchanged.' },
    ...(purpose === 'creative_story' ? [{ uri: 'life-sim://example/book-of-conditions-modeling', required: false,
      reason: 'Recommended alongside the representation example: how the Book connects coexisting life processes, wants, outlook, material constraints, and voice, then chooses what to open or leave sufficient.' }] : []),
    ...(forecasting && addons.includes('forecasting') ? [{ uri: 'life-sim://addon/forecasting', required: true,
      reason: 'Forecasting is pulled into this work and its add-on is enabled: how to issue forecasts, fork branches per answer, option or assumption, load and compare them. Reuse unchanged guidance that you retain.' }] : []),
    { uri: 'life-sim://example/application-categories', required: false, reason: 'Use when choosing a starter or developing and revising application-specific categories.' },
    { uri: 'life-sim://guide/modeling-a-person', required: false, reason: 'Use when the work models a real person, for any purpose: their life to a principal character\'s depth, and the choice between inferring the person (the default) and recording only what is known.' },
    { uri: 'life-sim://guide/person-and-voice', required: false, reason: 'Use when the work models a real person\'s voice, or models a person in order to write as them: it chooses between a voice model, a person model, both and ideas for pieces.' },
    { uri: 'life-sim://guide/number-test', required: false, reason: 'Use when a category, a scale or a Cut is in doubt: the number test, with actual numbers and a verdict for every example in the process breakdown.' },
    {
      uri: 'life-sim://protocol/narrative-understanding-graph',
      required: false,
      reason: 'Read before first use of the optional graph-native story, testimony, rendering, or training-export tools.',
    },
    { uri: meaning.uri, sha256: meaning.sha256, required: false, reason: theoryReference },
    { uri: life.uri, sha256: life.sha256, required: false, reason: theoryReference },
  ];
  // A session on the user's own instructions, or on simple ones, is not held to ours: the guides are reference, none is
  // required, and the opening questions are the user's to ask or not.
  const ours = followsOurInstructions(instructionsMode);
  if (!ours) for (const resource of orderedResources) resource.required = false;
  // The instructions this server's user configured are read first, and whole, in every mode that has them: they are the
  // user's, not ours, so even a session free of our guides is held to them.
  if (configured) orderedResources.unshift({ uri: configured.uri, sha256: configured.sha256, required: true,
    reason: 'Read first, whole, before anything else: the instructions this server\'s user configured. Where they differ from the Meaning Model\'s guidance, follow them.' });
  return {
    // First, so a client that previews only the start of a long result still shows it to an agent that works without stopping.
    ...(ours ? { askTheUserFirst } : { instructions: { mode: instructionsMode,
      note: 'This session follows the instructions the user configured. What follows is the Meaning Model\'s own guidance, offered as reference: where it differs from the user\'s instructions, follow the user\'s. None of our guides below is required; the user\'s own instructions, listed first, are.' } }),
    schema: 'life-sim-modeling-context/v2',
    startHere: startHere.text,
    // Something on the page early: a seed to register before the rest of the reading (first-write.mjs).
    ...(sessionMode !== 'continuation' ? { firstWrite: firstWrite() } : {}),
    method: { core: methodCoreInstructions, inThisMode: purposeMethod(purpose),
      ...(forecasting ? { forecasting: forecastingMode(purpose, { branchesEnabled: addons.includes('forecasting') }) } : {}) },
    purpose,
    ...(modes.length ? { modes } : {}),
    workflow: workflowForPurpose(purpose).id,
    availableWorkflows: modelingWorkflows,
    workflowEntry: workflowForPurpose(purpose),
    workflowEntryInstructions: workflowForPurpose(purpose).entryType === 'prompt'
      ? `Retrieve ${workflowForPurpose(purpose).entry} with MCP prompts/get; it is a prompt, not a callable tool. If your client cannot retrieve prompts, read ${workflowForPurpose(purpose).guideUri} and follow its workflow. For an add-on resource, enable the named add-on first.`
      : `Call the ${workflowForPurpose(purpose).entry} tool within the agreed scope.`,
    purposeInstructions: purposeInstructions(purpose),
    sessionMode,
    sessionGuidance: modelingSessionInstructions,
    grammarInstructions: sessionReadingInstructions,
    modelingFreedom,
    starterSelection,
    scaleReview,
    conceptualReview,
    constructionRecord: constructionRecordInstructions,
    ...(sessionMode === 'continuation' ? { continuation: { steps: continuationSteps, note: 'The record is the earlier agent\'s understanding. Build on it; where you disagree, record why and link it with contradicts or supersedes rather than silently replacing it.' } } : {}),
    paperFirst: false,
    readingMode: readingMode(),
    requiresFullTheoryRead: false,
    theoryDigests,
    theoryAccessGate: {
      requiredUris: [],
      readUris: [],
      satisfied: true,
      enforced: false,
      durableAcrossServerRestart: false,
    },
    // A tool whose description is longer than clients keep is described in short, and its complete instructions are a
    // guide. Under our instructions it is read before the tool's first call, not before the work starts.
    toolGuides: toolsWithGuides.filter((name) => !name.startsWith('life_story_') || addons.includes('storytelling'))
      .map((name) => ({ tool: name, uri: toolGuideUri(name) })),
    toolGuideRule: ours
      ? 'Read a tool\'s guide (toolGuides) before your first call to that tool, and reuse it while it stays unchanged. Its description holds only what fits in 2,048 characters.'
      : 'Each guide in toolGuides holds the complete instructions of a tool whose description is short; read one when you want it.',
    readingTiming,
    comprehensionBoundary: 'The grammar and operational guides are required reading, each when it is due (readingTiming; due: start or before-depth); the full research papers are optional references. Required resources need reading on first use, when changed or when their relevant guidance is no longer retained, not before every reply. The server does not track reading and cannot verify comprehension. Resource digests identify exact bytes, not reading or understanding.',
    orderedResources,
    minimumChecklist: [
      'declare purpose, interval, scope, resolution, and authority',
      'assess the enclosing system and longer-term trends before local detail; link supporting processes/events or record unknowns and justified exclusions in Understanding Nodes',
      'choose application-specific processes and categories; inspect any starter assumptions and omit unnecessary layers',
      'consider authored numerical judgment scales as well as measured values, with explicit meanings and comparison anchors',
      'open important concepts into their dimensions, each a process under the one it divides with values of its own, and record the carve as concepts and abstract cuts; guessed values with honest bands are depth, not filler',
      'fill the coverage report\'s time schedule level by level, with values and series readings, name in each Event\'s process_ids the processes it changes, and give each a value at it',
      'compare dated or perspective-specific meanings and preserve the difference between conceptual change, revised estimates and changed rubrics',
      'identify continuing referents and accepted event history',
      'separate observations, reports, estimates, completions, forecasts, and creative premises',
      'connect earlier and later states through supporting events, reports, or declared laws; distinguish world changes from revised estimates and leave unexplained transitions open',
      'represent observed and estimated trajectories; explore candidate transition laws as explicit hypotheses and test them before relying on their predictions',
      'preserve competing interpretations, uncertainty, provenance, viewpoint, and residuals',
      'test causal use and irrelevant-input stability when causal laws or predictions are introduced, and coarse-fine conservation when a conservative refinement is claimed; apply checks only to the constructs and commitments present',
      'compare alternative decompositions and revise categories when a different account better serves the task',
      'revise explicitly and project only the requested view',
      'describe every Event that carries a Cut, and most other Events, so their numbers mean something',
      'record consequential choices, ideas, predictions and reasons as Understanding Nodes linked to what they concern, and outside reviews under their actual reviewers; recover unfamiliar construction history or changes since the exact head already read before continuing existing work',
    ],
    valueAndFunctionSupport: {
      sampledValues:
        'Submit time-stamped provisional claims; an observed forward value can be materialized only through a separate candidate roll and atomic acceptance.',
      functions:
        'Propose a complete successor ModelDefinition with declared semantic changes and laws, review it, then register the immutable revision separately.',
      rule: 'A value series does not require an invented generating function.',
    },
    personalModelViews:
      purpose === 'person_reflection'
        ? [
            'external event history',
            'alternative AI-inferred actor-local models',
            'the person\'s own account',
          ]
        : [],
    safetyBoundary:
      purpose === 'person_reflection'
        ? 'Revisable, consent-bounded, non-diagnostic hypothesis; never privileged mind reading.'
        : 'Preserve the declared reality, source-reconstruction, counterfactual, or creative authority boundary.',
  };
}

export async function buildModelingPrompt({ purpose, sessionMode, modes = [], addons = [] }) {
  const context = await buildModelingContext({
    purpose,
    sessionMode,
    modes,
    addons,
  });
  const ordered = context.orderedResources
    .map((resource, index) => `${index + 1}. ${resource.uri} (${resource.required ? 'required when new, changed or no longer retained' : 'optional reference'})`)
    .join('\n');
  return [
    `Begin a Meaning Model modeling session. Purpose: ${purpose}. Session mode: ${sessionMode}.`,
    '',
    context.startHere,
    '',
    context.method.core,
    ...(context.method.inThisMode ? ['', `In this mode: ${context.method.inThisMode}`] : []),
    ...(context.method.forecasting ? ['', context.method.forecasting.core, ...(context.method.forecasting.inThisPurpose ? [context.method.forecasting.inThisPurpose] : []), context.method.forecasting.branches] : []),
    '',
    ...(context.continuation ? ['You are continuing recorded work. Before any change:', ...context.continuation.steps.map((step, index) => `${index + 1}. ${step}`), context.continuation.note, ''] : []),
    context.sessionGuidance,
    '',
    context.modelingFreedom,
    '',
    context.starterSelection,
    '',
    context.scaleReview,
    '',
    context.conceptualReview,
    '',
    context.grammarInstructions,
    'Call life_modeling_context, then read the start-here guide (its text opens this prompt), the process breakdown, the grammar, the operational protocol, the guide or profile for your purpose, and a worked example in that order. Use life_modeling_read with nextOffset to finish each resource if direct MCP resource reads are unavailable. Reuse unchanged guidance that you retain; a new conversational reply does not require rereading it or recording that you did so. Refresh guidance when its content changes, your purpose needs an unfamiliar guide, or relevant context has been lost. The full research papers remain optional references for fuller explanations.',
    ordered,
    '',
    'Declare purpose, interval, scope, resolution, authority, and evidence classes. Preserve alternative interpretations; use sampled trajectories where they suffice and label proposed transition functions as hypotheses to explore and test.',
    '',
    constructionRecordInstructions,
    ...(context.purposeInstructions ? ['', 'Apply the shared method within this authority boundary:', context.purposeInstructions] : []),
  ].join('\n');
}
