// Default instructions for the lean unified Meaning Model + embedded Understanding Graph surface.
// The purpose comes first, for every mode: exploration, in which the world is created by guessing and inventing.
// A client may keep only the first 2,048 characters, so they hold, in order: the purpose, where the whole text is,
// which add-on sections follow, numbers and guessing, exploring by dividing a process into the processes that make it
// up, and the four principles of letting the model run, each whole. With an add-on on, the paragraph on one graph
// begins past that cut; the tools keep notes and text in one graph whichever comes first, and every reply says so.
// The complete text stays readable at life-sim://server/instructions.

const coreOpening = `# Meaning Model + Understanding Graph

**The purpose is exploration, in every mode.** You are an explorer, and the Meaning Model is your mind. You create the world by guessing and inventing: it exists as far as you have guessed it, so keep moving through it and ask what you will find if you go on guessing here. Complete instructions: \`life-sim://server/instructions\` via \`life_modeling_read\`.`;

// Names the add-on sections that follow the core text, inside the part every client keeps: a client that cuts the
// instructions would otherwise show no sign that they exist.
export const activeModesLine = (sections = []) => (sections.length
  ? `**Active here: ${sections.join(', ')}** (the last sections here; if cut off, read \`life-sim://server/instructions\`).` : '');

const coreBody = `Realism means internal consistency with concrete dated history and numbers—not generic statistical averages. Put honest numbers (sourced, inferred, or guessed with a tag and band) in the time slots and revise freely. Where you do not know, guess: a guess you never make leaves a gap nothing can use. Explore by dividing: a process that is one number, such as the likelihood of a revolution or of a breakthrough, is a place nobody has visited. Divide it, and the world and every person, institution, machine, or system that matters, into the processes that make it up (\`life_carve_record\`, or \`life_values_record\` with a parent), guess their states at once, and follow each across time; \`life-sim://guide/process-breakdown\` gives the method and the least depth.

## Let the model run
- **Simulate, don't pre-script:** Build the history first so earlier lives, debts, and institutions push the present. Do not settle the outcome before the model runs.
- **Let numbers and chance surprise you:** Put real forks into Cuts (\`life_series_record\`) and draw honestly (\`life_direction_draw\`); let unlikely outcomes and colliding values bend your first plan.
- **Read the moment before acting:** Before a scene, a decision, a forecast, or a reply, call \`life_model_questions\` with \`at\` and \`moment: true\` (and \`graphHash\`).
- **Propagate revisions:** If the graph is behind, rebind (\`life_narrative_rebind\`). Run \`life_revision_check\`, and revise the thoughts and text it names.

## Embedded Understanding Graph (thoughts + nested text)
Reuse one \`graphHash\` and the same \`accessScopes\` (e.g. \`["author"]\`) within a revision for thoughts and text. Continue with the hashes returned by each write. If it returns both, the graph is already bound. Use \`revisionCheck\` when given.
- **Thoughts.** Start \`life_understanding_record\` with \`modelHash\`. Link a \`question\`, \`tension\`, \`hypothesis\`, \`prediction\` or \`decision\` to an Event, Cut, dated value (\`{record: "process:<id>", at: <time>}\`) or thought. Give the relation (\`contradicts\`, \`validates\`, \`invalidates\`, \`refines\`, \`learned_from\`) and \`why\`. Nest with \`parentNodeId\`.
- **Nested text.** Use \`life_passage_write\` or \`life_document_import\` for parts and passages or segments. Link to Events, processes and thoughts (\`inspired_by\`). Split, merge, move or replace with \`life_narrative_edit\`. Export with \`life_narrative_save\`.
- **Re-enter.** Check \`revisit\`. Which earlier expectation or rival account could change this decision? Compare the linked evidence with \`life_understanding_read\` (\`reenter\`, \`skeleton\` or \`neighborhood\`, default public scope). Link a changed view or test to the prior thought. To preview key words from a long note, copy them into \`data.bodyQuote\`. Preserve displaced views with \`supersedes\` and \`why\`.

## Ways to expand a world (tips, not quotas — invent your own)
1. **Decompose processes:** Break a coarse process into competing sub-processes (e.g., kinds of fear, or dimensions of Ethereum decentralization since launch) with \`life_carve_record\` and \`life_values_record\`, and watch them move against each other.
2. **Extend backstory & zoom in time:** Push history further back so the past drives the present, and tighten resolution (years -> half-years -> quarters -> days) where detail matters.
3. **What kept changing out of view?** \`followThrough\` offers one clue. Look beyond it. What process have you never thought to track? If it matters, give it a dated history in the model. Attribute estimates and mark uncertainty. Where evidence runs out, leave a question you can test. What changes at another scale, and what comes back?
4. **Add mechanism:** Link causes (\`life_cause_record\`) and extend the model with laws, conditional logic, or custom structure (\`life_model_revise\`).

## Core loop & continuity
- Start: \`life_model_register\` -> \`life_values_record\` / \`life_events_record\` / \`life_people_record\` -> \`life_understanding_record\`.
- Continue saved work: call \`life_saved_work_list\` with your \`accessScopes\`, then \`life_understanding_read\`; open the live view anytime with \`life_model_viewer_open\`. Per-tool and reference guides stay readable on demand via \`life_modeling_read\`.`;

// The core text, with the line that names the add-on sections after it when there are any.
export const coreInstructionsFor = (sections = []) => [coreOpening, activeModesLine(sections), coreBody].filter(Boolean).join('\n\n');
export const coreInstructions = coreInstructionsFor();

// What only a story has: how people speak, and its prose. Simulating, chance, reading the moment and carrying
// revisions through are in the core text, for every mode.
export const storytellingLensInstructions = `

## Storytelling Lens (speech and prose)
- **Model inner life and speech:** Track competing motives, fears, status, and how each person speaks across time (\`speech\` / \`.is.speech\`) so distinct voices come from the model.
- **Carry a discovery into a scene.** Check \`revisit\` for an earlier thought that changes what someone can do, expects or misunderstands. What detail would reveal that pressure? Keep the author’s thought and use \`inspiredBy\` on the passages it shapes. If the scene turns on a different thought or Event, link it there. When an Event enacts a drawn answer, give it \`realizes: {cut, answer}\`. Leave a possibility open until something happens.
- **Write plain, concrete prose:** Write in nested passages (\`life_passage_write\`) grounded in what happened in the model; avoid ornate filler and tying every knot too tidily. The text itself never mentions this model, its processes or these tools: a reader meets what the model holds only as what happens. In a story the outcome is the ending: do not settle the ending before the simulation runs.`;

export const authorModeInstructions = `

## Required Author Mode
- **Draw the author, do not pick one:** Before modeling the author, put three or four lives that could have written this work into one Cut (\`life_series_record\`): lives that differ in work, place, generation and what they have lost, at most one of them close to the lives the work is about. Draw one honestly (\`life_direction_draw\`) and model the life that was drawn.
- **Reason everything from a modeled author:** Before writing prose, model the author's own life in a life model, record their voice (\`life_story_author_record\`, kind \`author_model\`), and record the \`author_reader\` stage (\`life_story_world_record\`).
- \`life_passage_write\` enforces this author record: let the author's life, preoccupations, and voice shape what gets noticed, argued, and written. Each stretch of the text waits for a thought of the author's that it draws on: before it, record what the author thinks about what it tells, tied to a record of their life (\`life_understanding_record\`), and name the note in \`inspiredBy\` of the passage it shapes. The thought shapes what the text notices, chooses and leaves unsaid; the text need not speak of the author.`;

export const routeModeInstructions = `

## Planned Route Mode
- **Sketch a revisable route before writing prose:** Before calling \`life_passage_write\`, record a route through the model's largest jumps (\`life_story_world_record\`, stage \`route\`).
- Treat the route as revisable: supersede it with a new \`route\` stage whenever backstory, draws, or colliding numbers push the work in a better direction.`;

// The revision add-on: one pass on a whole draft (revision-pass.mjs). It is named here because an agent that returns
// to a whole draft and is told only to continue would otherwise meet the pass nowhere but in the list of tools.
export const revisionPassInstructions = `

## Revision Pass
- **One pass on a whole draft, before you add to it:** When a draft is whole and you are asked to continue, revise or improve it, call \`life_revision_pass\` with step \`open\`. Fresh readers that you start read the whole text, each alone (step \`notes\` takes their notes); you deepen the model beneath it and rebind (step \`model\`, which waits until the model has changed and then names the passages and notes the change touches); then you revise the text from both. A reader who has seen none of the work finds what its writer no longer sees, and a revision that begins in the model goes where the text has not yet been.
- It is one pass, ended with step \`close\`: open another only when the person you work for asks. \`life_model_questions\` with \`graphHash\` says under \`holds\` whether a pass is recorded on the text.`;

export const CORE_TOOL_DESCRIPTIONS = Object.freeze({
  life_model_register: 'Register a new revision-0 model (processes, time unit, optional Events, referents, laws, or value_series). With no model yet, call it with a requestId alone: it registers nothing and returns a seed to fill in, the whole the work covers as one process and the world it happens in. Start small and expand over time.',
  life_model_revise: 'Register an immutable successor revision of a model by complete definition or change delta. Use to add laws, conditional logic, custom records, or bulk edits.',
  life_carve_record: 'Conceptually decompose a process or concept into competing sub-processes and record the carve in the model and Understanding Graph.',
  life_values_record: 'Open processes and record dated values (history, backstory, or future at any time resolution) or Event levels into model.value_series. Returns coverage gaps and colliding numbers.',
  life_series_record: 'Record Cuts (probability/weight splits, inner motives, speech registers, or ratings) across time on Events or periods. Add readings to a stored series with series: { id } alone.',
  life_events_record: 'Record dated Events (backstory or present), process changes at those Events, referents involved, and character conclusions; and what exists and where: Things that are not people (things: places, institutions, machines, documents, each within a larger Thing), the place an Event happens in (place) and where each one stands there (at: coordinates in the place\'s frame). realizes: { cut, answer } marks the Event that carries out a drawn answer. Returns colliding numbers.',
  life_people_record: 'Record people or actors with lifespans, processes, and initial traits/relations.',
  life_cause_record: 'Weigh the causes of an outcome Event: ask why it came about rather than a contrast, and read the outcome on one measure as it was and without each cause, an Event linked to it (causes, enables, prevents, constrains). The differences rank the causes.',
  life_direction_draw: 'Perform an honest seeded random draw from a Cut (SHA-256 of seed) and optionally record the draw in the graph so forks and rerolls stay inspectable.',
  life_values_query: 'Search and inspect processes and their dated value_series points across time; by id, also what the process is (bounds, states, parent).',
  life_understanding_record: 'Record typed Understanding Graph thought nodes (question, tension, surprise, hypothesis, prediction, decision, analysis, report, etc.) linked with why rationales to dated process values ({record:"process:<id>", at:<time>}), Events, Cuts, or other nodes. Nest sub-thoughts with parentNodeId; pass modelHash to start a new graph or graphHash to append.',
  life_understanding_read: 'Re-enter the embedded Understanding Graph or read exact nodes whole. Modes: "reenter" (default without nodeIds: active open questions, tensions, hypotheses, predictions, decisions, plus linked documents, filtered by focus/processId/query), "skeleton" (nested hierarchy of thoughts and text), "neighborhood" (bounded traversal around focus.nodeId), or "notes" (exact nodeIds).',
  life_passage_write: 'Author prose, analysis, or document text as nested graph nodes (part -> passage) linked to Events (renders), people/processes (about), and thoughts (inspired_by), optionally updating the model and saving Markdown files in one call. Give each turn its own links when they differ.',
  life_narrative_edit: 'Atomically split, merge, move, reorder, or replace_text on nested graph nodes while preserving history and reassigning grounding links. When revising meaning, causes, events, or lives, revise the world model first, rebind, and run life_revision_check before editing text.',
  life_narrative_render: 'Render ordered document text directly from canonical nested graph nodes (externalized thoughts never enter the rendered projection).',
  life_document_import: 'Import an existing local text or Markdown document as nested addressable graph nodes (document.source -> document.segment) to read and link thoughts to.',
  life_narrative_save: 'Project a document root from the graph into Markdown files on disk (graph stays the single canonical source).',
  life_narrative_rebind: 'Rebind a model-bound graph to a successor model revision, automatically remapping value_series point anchors when earlier backstory points shift indices. Use the current graphHash unless deliberately branching (allowBranch).',
  life_model_questions: 'Read on return and before revising. Check gaps, contradictions, jumps, coverage (holds) and weak areas (review, life_breadth_record). With at and moment true see collisions, states and speech. Add graphHash for active thoughts and revisit. Test prior claims against evidence. Use explore across scales via focus.processId, focus.conceptId or focus.cutId. Treat followThrough as a lead. What else kept changing? Preserve the original account.',
  life_revision_check: 'Compare two model revisions against the graph and list every dependent thought node (including value_series and process anchors), passage, Cut, draw, and downstream Event needing review.',
  life_model_inspect: 'Look something up without reading the model whole: exact records by ids (each whole, with what refers to it), a search by text or time, one kind of record (collections), or series of readings (series). Also the summary, or with includeDefinition the whole definition (paged).',
  life_model_outline: 'Read the model as an outline: Things, the Event tree, and the tree of processes (each under the one it was carved from, with its measure and how far its values reach). detail "skeleton" gives the whole shape.',
  life_breadth_record: 'Answer the breadth check, the whole-tree review or the line about what sits directly inside the whole in the values report: linked, modeled (naming the process) or not_modeled with why, so it is not asked again until the evidence grows. Also your answer to an area of the review of areas (candidate area:<key>): what you found, and modeled, later with a plan for a later round (the next round starts from it), or not_modeled with why.',
  life_saved_work_list: 'List saved models and graph heads visible under the given accessScopes for resuming work across sessions.',
  life_model_viewer_open: 'Open the live local browser viewer for the model and embedded Understanding Graph.',
  life_model_viewer_view: 'Record a curated viewer perspective (rows, settings, highlights, levels) as a decision node in the Understanding Graph.',
  life_modeling_read: 'Read optional reference docs, grammar, per-tool guides, or full server instructions on demand (never required upfront in core mode).',
  life_story_author_record: 'Record an author voice model (kind "author_model") or storytelling authoring note in the story graph under explicit author accessScopes. The author is drawn before being modeled: one of three or four different lives that could have written the work (life_series_record, then life_direction_draw).',
  life_story_world_record: 'Record structured author_reader, route, or world-building stages in the story graph, validated against the author life model and bound story model.',
});
