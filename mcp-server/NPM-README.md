# Meaning Model MCP server

[Meaning Model](https://meaningmodel.ai/) — explore the tool, watch the demonstration, and open the example worlds.

`@emergent-wisdom/meaning-model-mcp` exposes the Meaning Model's Rust engine
through MCP over stdio. The package includes JavaScript, Rust source and its
lockfile, modeling profiles, versioned paper resources, and checked presets.
It contains no prebuilt engine or build cache.

The calling LLM builds an explicit world model from its learned knowledge and
available evidence. It develops processes, relationships and concepts, then
uses those structures for further inference and abstraction. **Progressive
resolution** opens detail under existing commitments; the **shared construction
medium** connects the world, its interpretations and documents for coordinated
revision. Inferred accounts remain distinct from observations.

Comparative judgments can be made explicit through a Cut: one declared unit is
divided under a question among exclusive answers and an explicit remainder.
Measurements retain their external units.

Start with [installation](#install), connect the server to your assistant, and
ask it to begin. The server supplies instructions for the active tools.
Use the `life_modeling_start` prompt for guidance on a particular purpose. Reading the papers is optional.

See the [changelog](https://github.com/emergent-wisdom/meaning-model/blob/main/CHANGELOG.md) for release changes and upgrade notes.

## Reviewing new evidence

The third *Book of Conditions* was written on Meaning Model 0.20.0 (commit `3bf5095`). Version 0.26.0 can import its saved history and render the same manuscript. The later review features played no part in writing that Book.

With `at` and `moment: true`, `life_model_questions` shows whose readings appear under each person. A shared holder is named once. If several holders record the same process, the short view shows up to three accounts side by side and counts any others. Use `life_values_query` for the fuller history.

When resuming work, pass the saved `modelHash` and its bound `graphHash` to `life_model_questions`. The optional `revisit` field brings back up to three thoughts with their holders and anchors. It can follow a recorded cause, enabling event, constraint or prevention back one step from a moment. A `change` compares the point a thought cited with a later point in the same holder’s series. Inspect the full thought and the competing evidence before adopting it. Link a correction or a test to the earlier thought with `life_understanding_record`. Reading changes no record and answers no question.

When a long note begins with a repeated introduction, select the key words in `data.bodyQuote`. A single assessment nested directly in `data` may also supply the quote. Compact views check the selected words against the note, ignoring whitespace. Ambiguous or absent quotations leave the opening in place. Use `life_understanding_read` with `nodeIds` for the full text.

An unfocused, untimed `revisit` can fill spare places with recent interpretations that have such a quote and a visible link to a passage or segment. Where the assessment supplies `sourceQuote`, the linked text must contain those words. If the quotation is on a linked question instead, the tool looks for a single matching passage linked from both notes. Check the original context before drawing a conclusion.

The optional `explore` field gives a few related records to follow. Use `focus.processId` to move from a process to its wider setting, dependencies and parts. Use `focus.conceptId` to test a distinction against neighboring kinds, a recorded division or a concrete example. Use `focus.cutId` to reopen a distribution and any recorded outcome. A later estimate belongs in a separate record. Divide one quantity at one time into exclusive shares with a remainder. Keep overlapping influences separate. A hierarchy alone says nothing about how values add up.

Full and short reads can offer one optional `followThrough` question, even without a graph. The lookup writes nothing and requires no response.

- At a moment, a completed Event leading into it can bring back an earlier reading. The Event may name the process explicitly. Otherwise, `words` shows a possible connection to its label. Check the original Event. Shared words can be coincidental.
- A `change` compares one holder’s latest two dated readings. A `via` shows a recorded dependency or a division into parts where the same holder’s reading for the other process is older. A fresh reading can retire the question even if the value stays the same. With `at`, the tool skips checks on subjects whose recorded intervals have ended. An earlier change can still matter to a subject active at that time.
- With no such link to follow, `alongside` can show a second change for that holder over the same dates in the same declared unit. Shared dates establish no causal relationship. Use `focus.processId` to investigate either process.

What kept changing outside your focus? You can set the clue aside and name a process of your own. If it matters, follow it across dates and scales. Give estimates a holder, a basis and an uncertainty band where meaningful. If you cannot tell, link a testable question to the evidence. Keep observations, hypotheses and imagined continuations distinct.

For example, a rise in rent might change a household’s options. Check the household budget, the competing demands on it and the earlier estimate. Does the conclusion change if income moved too? Follow the part that would decide between those accounts. Use `at` to bound dated observations and use a revision available at the time to avoid hindsight in later notes.

For a judgment, an interval spanning several events, or a change between two readings, `life_model_questions` can return an `evidenceHash`. After investigating, use `life_understanding_record` to store a note. Link it to the process or every named Cut using `about`. Set `data` to the following shape, copying `kind` and `evidenceHash` from the question.

```json
{
  "schema": "meaning-model-evidence-review/v1",
  "kind": "concept-undivided",
  "evidenceHash": "<the hash returned with the question>",
  "reason": "We checked all four parts of this judgment on the same dates."
}
```

Read questions again using the bound graph and the same access scopes. The note covers only matching evidence. A process review includes visible descendants, their definitions and their value series. An interval review includes the reading and events inside it. A comparison includes both Cuts and their parent events. Changes outside these records, including new external information, need a fresh investigation by the modeler. A `supersedes` link can reopen a question at any time. Older clients ignore this new review form.

For a declared forecast with a settlement rule, `life_events_record` accepts `source` or `inferred`. Verify the source and time window yourself. To correct a result, keep its event and supply a new event with `realizes.corrects` holding the old `event` id, old `answer` key and `reason`. An ordinary story draw keeps its prior behavior. Direct low-level model revisions remain possible.

## Keeping notes on the same graph

When `life_events_record`, `life_breadth_record` or `life_carve_record` revises the model and writes its graph, continue with the returned `modelHash` and `graphHash`. Those hashes already go together. Use `revisionCheck.arguments` when supplied. If a call reports a partial result, follow its recovery instructions before continuing.

If a later change revises only the model, use `life_narrative_rebind` with the current graph head. A new rebind from a past revision would put subsequent notes on a different branch. The tool now stops before creating that branch. Check `life_saved_work_list` with the same scopes, then select the intended head. To branch from the earlier revision deliberately, pass `allowBranch: true`. The scope and model ancestry checks still apply.

## Upgrading to 0.26.0

Version 0.26.0 adds a read-only check and repairs errors in 0.25.0. The MCP tool list is unchanged. Earlier constructions keep their hashes. Opening a store leaves earlier starting values as recorded. See the changelog for changes to future writes and simulations.

**Numerical simulations.** Check the step count when using decimal intervals. A duration of 2.1 with a step of 0.7 takes four steps. If a one-time threshold crossing falls on the last step of an accepted roll, the next roll can miss the event. When possible, simulate across the crossing in one roll. A backward roll can retain later observations. To inspect an earlier state, open a snapshot saved at that time.

Run `meaning-model-mcp --check-model model.json` on a frozen model or construction export. Use `--section=starts --start=population` to compare a process called `population` with the dated observation it was copied from. Use `--help` for other sections. No engine is needed for this command. On a stored model, pass `integrity: {}` alongside `modelHash` to `life_model_inspect`. A difference needs review before anyone edits a copy. The report can contain private values and ids.

Install or rebuild the matching 0.26.0 engine with this package. The default `core` surface exposes 27 tools. Add `storytelling`, `author`, `route` or `revision` as needed, or set `MEANING_MODEL_SURFACE=full` for the legacy surface. When continuing a construction, use the model and graph hashes returned by the latest write. Set `allowBranch: true` only if you mean to branch from an earlier graph.

The viewer works with existing snapshots and saved constructions. Since 0.25.0 you can trace a passage to its graph record and follow its connections without converting the model.

Existing 0.19.0 models and graphs keep their hashes. The 0.20.0 engine introduced `value_series` anchors for thoughts about dated process values. Older engines cannot read graphs that use those anchors. The evidence and forecast review changes followed in 0.21. The 0.22 and 0.23 changes let the modeler revisit evidence and explore possible consequences in any mode. Earlier histories need no conversion for these reads. Since 0.24.0, `life_events_record` refuses an Event id that already names an Event at other dates. Use a new id for another occurrence, or give the existing start and end in `revises` to move the same Event with its links. An update within the same or an overlapping interval works as before.

## Upgrading to 0.19.0

0.19.0 adds three optional fields to the stored format: `levels` on a semantic event, `process_roles` on a realization,
and `interval` on a process. A model that uses none of them is stored exactly as before and keeps its hash, so existing
files need nothing. A model that uses one of them cannot be opened by 0.18.1 or earlier. Install the matching 0.19.0
engine. A level is written with `life_values_record` and counted by the values and coverage reports;
`life_values_query`, the model questions at a date, the storytelling trajectories and the viewer do not show levels
yet. Coming from an earlier version, the 0.18.1 notes below apply as well.

## Upgrading to 0.18.1

0.18.1 changes no stored format. It adds one thing: `MEANING_MODEL_ADDONS` also takes the absolute path of an add-on
module kept outside this package. Install the matching 0.18.1 engine. Coming from an earlier version, the 0.18.0 notes
below apply as well.

## Upgrading to 0.18.0

Install the matching 0.18.0 engine. Back up your saved store before upgrading. Its first open validates and seals
older revisions and may take longer; later opens check the seals and load revisions as needed. Model and graph hashes
and portable history formats stay the same. Exports remain pinned to the selected graph unless you set
`includeModelHeads: true`. Large history files stream one revision at a time, and large definitions can be read in
pages or through their complete local files. The first open and a full audit still retain unsealed rows during
validation; the lower-memory startup applies to later sealed opens. Older engines retain their earlier revision
limits even though the storage format is unchanged.

## Upgrading to 0.17.0

Install the matching 0.17.0 engine. Models, graphs, histories and their hashes keep the same format; no data
migration is required. The engine's internal modules are reorganized. An interrupted project checkpoint write
now reports an indeterminate outcome: check the stored state before deciding whether to retry. The paper and
examples are unchanged from 0.16.1.

## Upgrading to 0.16.1

0.16.1 changes no tool and no stored format. Its paper describes modelled worlds in mechanism search, and the
repository adds a recorded search through ten modelled worlds as an example. Install the matching 0.16.1 engine.
Coming from 0.15.0, the 0.16.0 notes below apply as well.

## Upgrading to 0.16.0

Install the matching 0.16.0 engine. Models, graphs and histories keep their hashes, and nothing needs migrating; a
store 0.16.0 writes opens in 0.15.0. Four things change for callers:

- No result is refused or cut short for its size. A result larger than one message holds is written whole to a local
  JSON file that `resultFile` names, and a result that shows the first entries of its long lists names the file of the
  complete value in `listsComplete`. The files go beside the store, in `<LIFE_SIM_STATE_FILE>.results/`.
- A graph rebind stores about 1 KB instead of the whole graph's identifiers again.
- The alien add-on's curator tasks return `operations` in the forms `life_alien_ontology_revise` takes, in place of
  `newConcepts`.
- The alien add-on models every world by default. `life_alien_search_start` takes `worldModelling`, `on` unless set:
  a world's solver task then waits until the world has a model the engine runs and the problem has been set in it.
  Pass `worldModelling: "off"` for the earlier flow. Searches started before 0.16.0 read as off.

## Upgrading to 0.15.0

0.14.0 was prepared but never published, so 0.15.0 is the first release with its changes. Install the matching 0.15.0
engine. It gains one optional field: a relation between concepts can be withdrawn. Models and histories from 0.13.x
open with the same hashes, and nothing needs migrating; a model that withdraws a relation, as carving again under a new
climb does, needs the 0.15.0 engine.

`life_model_outline` shows the processes as their tree, and the values report asks for a review of the whole tree as it
grows. The `person_reflection` purpose is described as the self model: the agent builds a person's model with them,
coarse first, and lets its gaps choose the next question.

Agents put a model on the page sooner and keep breaking it down. `life_modeling_context` gives a seed for the first
write (`firstWrite`) and says when each required text is due, and a pass is done when its aim is met. Beside the
deepen check, a breadth check asks what is changing that no process follows; `life_breadth_record`
answers it. `life_values_record` and `life_series_record` declare a result of 100,000 characters. The changelog has
the rest.

## Upgrading to 0.13.1

Install the matching 0.13.1 engine. The engine and the model format are unchanged since 0.13.0: models and histories
open unchanged, and nothing needs migrating.

A `life_carve_record` result stays within the size the tool declares on a large model: one that would be larger gives
up the notes to send by hand first, keeping the instruction to replay the call, then shows the first entries of each
long list, with how many it has in all. A carve's routing sample is recorded in notes of its own, so a long sample
writes; the synthesis note gives the number of cases routed (`routingCases`). The Chart draws nested Cut readings
quickly, and shows the same.

## Upgrading to 0.13.0

Install the matching 0.13.0 engine. The engine and the model format are unchanged since 0.12.1: models and histories
open unchanged, and nothing needs migrating.

The viewer has a seventh representation, **Chart**: the whole model on one time axis, with the parts of one Event
across the top, its Events in rows by importance with their causal links, and a row for every process read at the
moment under the pointer. `life_carve_record` records a conceptual decomposition, a carve, in one call, or that a
process stays whole (`keepWhole`). After every write the values report now runs a deepen check: it names the process
with values and no parts most worth a carve, with its reasons, and the next two. A cause linked with `prevents` or
`constrains` is read as what it held back, a positive amount, and is never netted into the remainder. What the server
asks an agent to read now reaches it: every tool description fits the 2,048 characters a client keeps, with complete
instructions in guides that `life_modeling_read` opens, and long-text results declare a size that lets Claude Code show
them whole. More of the guidance arrives, so sessions use more input tokens.

## Upgrading to 0.12.1

Install the matching 0.12.1 engine. Models and histories written by 0.12.0 open unchanged; a model grown past 0.12.0's
limits does not open in 0.12.0 again. Large models are read and revised much faster, and a model may now be up to
128 MiB, with 4 million dated values; a store keeps 4,096 revisions. A model larger than one message moves by file:
`life_model_export` writes a snapshot of one revision, and `life_model_register` with `sourcePath` reads a revision-0
model back. A model's history, with its graph, moves through `life_construction_export` and `life_construction_import`.

## Upgrading to 0.12.0

Install the matching 0.12.0 engine. The engine and the model format are unchanged since
0.10.0: models and histories open unchanged, and nothing needs migrating.

Results repeat less, and agents can read just what they need. A write result sends the standing
questions, the scope note and the guidance in full once, then points to them; each pointer
says how far back the full text was sent, the full text goes out again after four pointers
and after a read that starts the work over, and `life_context_reset` returns it whenever
the agent's context was compacted or it is unsure what it still holds.
A write replies in short form (every count, what to do first, every contradiction and three
of the open questions); `life_model_questions` returns the whole report, and
`MEANING_MODEL_REPLIES=full` restores the long replies.
`MEANING_MODEL_LEAN_RESULTS=off` restores complete results. New reads answer what agents
used to export whole models for: `life_values_query` for dated values, word and time
filters and one-line summaries in `life_meaning_query`, the outline's skeleton and reads of
one region that start from the top of the tree, and guides read by section. The outline's
default size is now 45,000 characters, under the size at which clients save a result to a
file instead of showing it.

## Upgrading to 0.10.0

Install the matching 0.10.0 engine. The model can now record why an outcome
happened rather than a stated alternative, and compare its probability or
amount with and without named causes. These readings are revisable estimates;
a ranked difference is not proof of causation or a share of a fixed causal pool.
Cause weights, feeling intensities and want strengths are optional.

Models and histories without the new cause records or answer references keep
their content and hashes. Older engines cannot open models containing those
records. Keep a compatible copy if you need to return to an older engine.

The number-test guide helps check what a proposed scale or Cut means before
recording values. The story coverage and workflow guidance from 0.9.1 remain.

## Upgrading to 0.9.1

The process breakdown guide is now required before modeling. Story coverage also
checks each person for developed life processes and wants, outlook, threat and
feelings. The values report asks for explanations of meaningful changes and
checks a subject-specific process against that subject’s Events.

Install the matching 0.9.1 engine. This release lets a model hold the dated values
of its processes (`value_series`, recorded with `life_values_record`) and say how much
its Events matter to an audience (`importance_scales` and `event_importance`,
recorded with `life_importance_record`). Models without these records keep their
hashes and open in 0.9.0 as before; a model that has them needs 0.9.0 or later.
Keep a copy of your database before upgrading if you need to return to 0.8.0.

## Upgrading to 0.8.0

Install the matching 0.8.0 engine. This release stores model revisions as changes,
so long construction histories take less space. Existing databases upgrade on
the first write; older engines cannot open them afterward. Keep a copy of your
database before upgrading if you need to return to an earlier version.

New history files use v2. Version 0.8.0 imports both v1 and v2, including the
published example books. Use 0.8.0 or later to read a new export.

## Open your model

Version 0.10.0 includes the browser viewer in the MCP package.

After installing this MCP and its matching engine, connect it to your assistant as
usual. Ask **“Open the model we are working on”** or **“Show me this story.”** The
assistant calls `life_model_viewer_open` with the model or graph revision and returns
a local link. Open that link in your browser. No separate viewer installation,
GitHub checkout, run transcript or website account is needed.

While writing, ask **“Keep the viewer following as we work.”** The assistant
uses `mode: "live"` with the story's `graphHash`. Saved revisions update the
bound model and prose at the same URL through guarded page refreshes, retaining
reading position, view, record, time and camera. Updates wait while you interact
or play; branches or insufficient access pause following. This follows saved
revisions, not unfinished tokens. Exact snapshots remain the default, and
model-only links stay fixed. Opening a local live viewer does not update the
public website or publish private drafts.

The same **Processes / Tree / Terrain** viewer opens models with recorded time
positions. Events can be displayed without numeric curves; curves appear only
where the model supplies them. Models without time positions remain inspectable
in Graph mode without an invented clock.

Ask **“Open these models together”** to get a **Model** selector in the viewer.
The assistant supplies the other selections through `additionalModels`, each
with its own scopes. First visits keep the view and fit the selected model’s
time range. Returning to a snapshot in the same tab restores its own view, time
and selection. Switching models loads that snapshot. Only models explicitly
opened together appear in this selector.

The search field on the toolbar (press **/**) finds any record by name, ID or
what it says: Events, processes and rows under the names the views show,
people, Cuts, notes with everything they store, and passages, in full. A result
opens in the view you are in, at its moment in a time view.

Choose **Connections** on the timeline to open **Graph** at the selected record.
In the overview, select a name to explore its direct links. **Neighbors only**
keeps these records and the links between them together. Use **Back** to retrace
a path, **Show all** for the overview, and **Recenter** to fit the visible records.
The positions show graph structure. Use the timeline for dates and values.

Filter the connections by record type or search for a name or relationship.
Each link shows its direction and opens its evidence under **Link details**.
The overview groups Cut answers with their Cut and relation records with their
links. **Every record** draws these separately. The inspector keeps the local
answer weights and the full native record.

A process shows its scale name and unit when provided. **What the values mean**
lists the definitions the model gives for particular scores. For processes with
a plottable series, **Open in Chart** follows the selected process through time.

When prose is available, **Read full document** opens the manuscript. Choose
**Trace passage** and select a paragraph to open the record it belongs to.
**Read this passage** returns to the manuscript there. **Close the story**
returns to exploration.
Exact snapshot links stay fixed. Live graph links follow saved revisions.

**Structure** offers an
expandable record view. **Show it as** switches among Processes, Tree, Terrain,
Chart, Graph, Structure and Space on the same page, retaining the record selection and time.
**Chart** puts the whole model on one time axis: the declared parts of one Event, its Events in rows by
importance with their causal links, and a row for every process it follows, each
read at the moment under the pointer.
**Coarse view** returns to a broad overview; more detail opens subprocesses.
**Recenter** (or Home outside text fields) fits the current representation.
**Documents & notes** sits with the top controls. **Hide controls** clears that
toolbar while **Show controls** remains available.
**Space** draws declared coordinates in their reference frame, lists qualitative
settings, and distinguishes dated home or work bases from continuous presence
and observed travel. Graph and Space use the same movement keys as the time
views: W/A/S/D along the ground, Q/E vertically, arrows to look, and Shift for
speed. Text fields keep their normal typing behavior.
The original viewer's reading-position track highlights document links without changing world time;
its reading buttons also open the complete manuscript. Optional Document spans
follow authored passage boundaries after edits and display unresolved boundaries.

The browser and MCP must run on the same computer. The link lasts while that MCP
process runs; its sixteen most recently opened views remain available. This is a
complete author view, requiring the supplied `accessScopes` to cover every scoped
record in the exported model and graph. Partial access is refused rather than
presented as a complete model. Opening a viewer does not publish the model.

## Workflows over one model

One MCP server supports these workflows over the same engine and graph:

- **Modeling.** General-purpose, revisable world models of whatever you choose
  to model, such as a market, an institution or a technology, with an optional
  Jev estimator for cheap first estimates. See
  [general-purpose modeling](#general-purpose-modeling-and-optional-jev-estimation).
- **Narration.** Use `storytelling` for fiction guidance on the shared tools.
  Add `author` for an author model and `revision` for revision passes.
  Choose `storytelling-pipeline` for dedicated scene tools, whole-life
  character trends, story chat and deepening passes. See the
  [storytelling add-on guide](https://github.com/emergent-wisdom/meaning-model/blob/main/profiles/STORYTELLING_ADDON.md).
- **Human authorship with feedback.** The human writes and decides; the LLM
  supplies feedback. Enable `MEANING_MODEL_ADDONS=storytelling-pipeline` to use
  `life_story_feedback`, which prepares a read-only task from supplied text or
  an exact project revision. No existing world or fictional
  author persona is required for feedback on an excerpt. See the
  [feedback guide](https://github.com/emergent-wisdom/meaning-model/blob/main/docs/HUMAN_AUTHOR_FEEDBACK.md).
- **Agent and user memory.** Model ongoing work and reported personal history,
  with preferences, goals, decisions, beliefs and learning linked across time.
  Capture useful records within the chosen scope and recover them across sessions
  when durable storage is configured. See the [memory guide](https://github.com/emergent-wisdom/meaning-model/blob/main/docs/MEMORY.md).
- **Ideation.** The alien add-on searches for solution mechanisms through
  invented worlds, following *Ontology of the Alien*, and curates them into a
  revisable map of idea families. See the [alien add-on guide](https://github.com/emergent-wisdom/meaning-model/blob/main/profiles/ALIEN_ADDON.md).

The core has 27 tools. Set `MEANING_MODEL_ADDONS` to a comma-separated
list of the additional workflows you need. For example, `memory` adds
`life_memory_start`, while `construction-archive` adds import, export,
replay and engine diagnostics. The `estimation` add-on includes
`life_world_model_build`. Each workflow keeps what it does as revisable,
inspectable structure. No workflow turns an estimate into an observation, a review
into an accepted fact, or an idea into evidence that it works. All share
macro-to-micro exploration, recursive discovery and attributed Understanding
Nodes. Their purpose and the human's delegation determine what the agent may
infer, record or change.

In memory work, the assistant begins with the project or life context and connects
reports to the processes they describe. As new evidence arrives, it returns to
the earlier interpretations and decisions that evidence may change. In writing
feedback, the assistant reads the whole before diagnosing a passage, distinguishes
what the text says from an interpretation or artistic alternative, and follows
the consequences of the human's chosen revisions. Both workflows use the same
method: the assistant starts with a coarse account, develops the parts that
matter, and reconsiders the whole in light of what it finds.

The `life_modeling_start` prompt accepts these purposes for memory and feedback.
Choose `agent_memory` for the agent's own work, `user_memory` for what a user reports,
or `human_author_feedback` for writing feedback. For memory that survives a
restart, configure a private `LIFE_SIM_STATE_FILE`; use one server process per
database. A correction keeps the earlier account and is distinct from a real
change over time. Dependent interpretations need review; they do not update
automatically. Transcript capture is optional and off by default;
`life_memory_transcript_configure` turns it on for one memory context. It stores
only the visible messages that the caller or chat integration supplies, separately
from the process model and its interpretations. The server never observes a
conversation itself.

## The construction record

The model and its Understanding Graph are the modeler's understanding, not a report
about it: what is done and not recorded cannot be picked up by the next agent. Every
Event that carries a Cut has a description of what happens in it, so its numbers mean
something. Choices, ideas, predictions and voice decisions are recorded as
Understanding Nodes linked to the events, Cuts and passages they concern, and outside
reviews are recorded under their actual reviewers. `life_model_outline` shows the
present state with its notes at a chosen depth, and `life_construction_replay` replays
the whole development step by step, each note beside the records as they were when it
was written. An agent continuing unfamiliar work recovers its history through
replay and an outline before changing it. When the exact previously read revision
and context are retained, the agent reads subsequent changes and the records
relevant to the current task.
With `construction-archive`, `life_construction_export` and `life_construction_import` carry the whole history to
another engine with the same hashes, so the worked examples can be replayed anywhere.

## Model what your application needs

Choose your own processes, categories, relationships, and depth. Begin with
one process, use a supplied starter, or author a model directly. A complete
person model, the Book's vocabulary, and the optional semantic, narrative,
and decision layers are not prerequisites for every application.

The AI modeler can use this external model to connect evidence, compare
explanations, explore possibilities, and guide further inquiry. It also chooses
when to replace or refine its categories. The engine checks supported structure
and preserves explicit revisions; it does not choose a universal psychology.
Some templates load structure, while Story and Decision compile particular
experimental behavioural assumptions. Choose them deliberately. See the
[application guide and revision example](https://github.com/emergent-wisdom/meaning-model/blob/main/docs/examples/APPLICATION-CATEGORIES.md).

## General-purpose modeling and optional Jev estimation

Start with `life_general_modeling_start`. The general workflow supports
domain-defined processes across technology, adoption, institutions, markets,
physical systems and other applications. The `estimation` add-on provides
`life_world_model_build`, which constructs
the initial model and graph from a compact scaffold. Its required context review
starts with the enclosing system and longer-term developments before focal
processes; represented context, unknowns and justified exclusions become
Understanding Nodes. It also requires consideration of authored numerical
judgments, useful native conceptual decomposition, and meanings across dates or
perspectives. The agent may explain why a dimension is unnecessary or unresolved;
the tool does not demand arbitrary scores or depth. These checks do not prove
completeness or causal relevance.
The builder's preview can evaluate Jev
`initialEstimate` questions; applying that exact proposal adopts the initial
values as estimates without another provider call. `life_process_estimate`
uses bounded questions to create typed process-value proposals;
`life_process_estimation_record` saves the exact proposal, process records and
review in the graph. Estimates retain their status and evidence, and do not
silently become observations in accepted runtime history.

Set `MEANING_MODEL_ESTIMATOR=typesafe` and `TYPESAFE_API_KEY` to use Jev for
batched structured judgments. This is independent of the storytelling add-on
and is off by default. The LLM chooses the scope and questions; tool code
handles repetitive record construction. Reduced end-to-end cost and latency
require measurement, including setup and review work.

Every fresh agent begins with `life-sim://guide/start-here` (what the tool is for
and how to work in it) and the process breakdown, puts a rough model of the whole
on the page, and reads `life-sim://protocol/grammar`, the operational protocol and
its purpose guide before it writes records by hand or goes deeper. `life_modeling_read` serves these resources to
clients that expose only tools. Read `life-sim://guide/general-modeling` for the
complete workflow and limits.

## Install

Install the package and matching engine together. Prebuilt installation needs
the matching published GitHub release assets; a candidate without those assets
can use the explicit source build below.

In a directory where you want to keep the installation, run:

```sh
npm install @emergent-wisdom/meaning-model-mcp@0.26.0
npx meaning-model-mcp --install-engine
```

Node.js 22.18 or later is required. The explicit `--install-engine` command
downloads the executable for this package's exact version from the official
[`emergent-wisdom/meaning-model` GitHub release](https://github.com/emergent-wisdom/meaning-model/releases).
It supports macOS 14+ on Apple Silicon or Intel, Linux x64 with glibc 2.35+
(for example Ubuntu 22.04+), and Windows x64. It needs no Rust compiler.
Other platforms can use the source build or an existing compatible engine.

The installer checks the exact release tag, target, size and SHA-256 digest
reported by GitHub's release API before replacing the package's default
`rust-engine/target/release/life-sim-engine` executable (`.exe` on Windows).
Downloads are bounded and use GitHub HTTPS URLs; replacement is atomic, and a
failed download or checksum check preserves the previous executable. The
installer never writes to the `LIFE_SIM_ENGINE_BIN` override. Close a running
engine before reinstalling on Windows, where a process can lock its executable.

This verifies integrity against the official GitHub release channel. It trusts
GitHub and the repository's release maintainers; it is not independent author
signing, OS code signing, notarization, or proof of reproducible builds. A SHA-256
file is also published with each executable for manual checking. The automated
installer requires GitHub's own asset digest instead of trusting only that file.

npm installation and ordinary MCP startup never download or build an engine.
Run `--install-engine` again after installing a new package version. If the
matching release is unavailable, the installer fails explicitly. To build the
included source instead, run:

```sh
npx meaning-model-mcp --build-engine
```

The source build requires Cargo, a C compiler, and native build tools. It may
fetch dependencies pinned by `Cargo.lock`; Rust dependencies include bundled
SQLite. Alternatively, set `LIFE_SIM_ENGINE_BIN` to a compatible engine already
built for this machine.
For a release-candidate test, replace the package name with the path to the
reviewed `.tgz`; use `--build-engine` until that candidate's release assets exist.

## Connect

After installing or building the engine, choose a private data directory outside
`node_modules` and create that directory. Replace both example paths below with
absolute paths on your computer, then point an MCP client at the installed launcher:

```json
{
  "mcpServers": {
    "meaning-model": {
      "command": "node",
      "args": ["/absolute/path/to/node_modules/@emergent-wisdom/meaning-model-mcp/mcp-server/bin/meaning-model-mcp.mjs"],
      "env": {
        "LIFE_SIM_STATE_FILE": "/absolute/private/path/meaning-model.sqlite"
      }
    }
  }
}
```

The default command serves only MCP on stdio. Run `meaning-model-mcp --help`
for setup options. Existing `life_*` tools, `life-sim://` resource URIs,
serialized schemas, `LIFE_SIM_ENGINE_BIN`, and the `life-sim-engine` binary
retain their compatibility names.

### Keep and continue your work

**Keep `LIFE_SIM_STATE_FILE` set to the same absolute path across sessions and
package upgrades.** The engine creates the SQLite database on the first successful
write, but its parent directory must already exist. Run only one MCP server
process per database; stop the previous process before another client uses that
file. Without a state file, models, stories and memory are lost when the process ends.
Ask the assistant to call `life_saved_work_list` with `{"limit": 1}`. Confirm that
`persistence.durableGraphRecords` is `true`. An empty list is normal in a fresh store.

The database retains Rust-owned models and their revisions, narrative and
Understanding Graphs and their recorded history, worlds, and candidates. MCP
world handles/index, request receipts, annotations, pending writer plans, and
estimation exchange records remain process-local and are not restored on restart.
Save authoring decisions and results in the graph to retain them; a pending tool
proposal or chat conversation alone is not a saved construction record.

The 32-entry Node model-summary cache does not limit saved history to 32
revisions. Rust enforces storage limits, currently 262,144 model revisions and
2 GiB of model rows held in memory; `life_engine_status.engine.nativeLimits` (with the `construction-archive` add-on) reports the
running engine's limits.

To continue, ask **“Find my saved work and continue this story.”** The assistant
should:

1. Call `life_saved_work_list` with the same `accessScopes` used for the work, page
   through the results, and select the intended exact graph revision. Alternative
   branch heads remain separate choices. The list covers graph-backed work only;
   it does not enumerate models without a graph or work hidden by those scopes.
2. Use `life_understanding_read` in `reenter` mode and `life_model_questions`
   with the selected graph hash. For a full replay, enable `construction-archive`
   and use `life_construction_replay`. When the exact prior revision and context are retained, read subsequent
   changes and the records relevant now before deepening or reviewing it. Reuse those
   scopes in subsequent calls; an empty or different scope may hide private work.
3. Develop and review through the MCP tools, saving model revisions, story text,
   and reasoning in the graph. With `storytelling-pipeline`, `life_story_deepen`
   helps choose useful depth, and scene review checks the proposed continuation.
4. Use `life_model_viewer_open` on the resulting revision to read and inspect it.
   The local viewer link ends with the MCP process; opening it does not publish.
5. Enable `construction-archive` for portable backups. Call `life_construction_export` with
   `destinationPath` for an absolute private JSON path outside the installation,
   such as `/absolute/private/path/backups/story-2026-09-27.json`. Create its
   parent directory first and choose a new filename: exports never overwrite.
   For books, prefer this file route; the assistant gets a compact receipt rather
   than the whole history in chat. To restore it, use `life_construction_import`
   with `sourcePath` and `requestId` on the destination engine.

Portable files contain the selected model-bound graph's retained model and graph
history, with no size limit. Export requires scopes covering the complete retained
graph history. Import checks the bundle checksum before registering revisions;
it leaves the source file unchanged. It is a sequence of registrations, so a
later failure may leave earlier imported revisions in the destination. Worlds,
candidates, process-local MCP work, and other models mentioned only through
external references are not included. Manuscript files are exports, not a
second authoring record to edit separately. Construction history includes old
drafts and reviews: keep it as a private backup or transfer, not a publication
artifact. A published manuscript comes from `life_narrative_render`, with only
deliberately reviewed model or companion material selected for publication.
Advanced callers can omit `destinationPath` for inline export, limited to 1 MiB,
and supply that result as `history` on import instead of `sourcePath`.

### Import a source book

Ask the agent to import a plain-text or Markdown book with `life_document_import`.
It can read a local UTF-8 file of up to 4 MiB and automatically group its
paragraphs into linked source nodes. Long passages split at word boundaries.
The exact text, order, byte positions and source hashes are kept. No AI call
is needed for segmentation. Supply a stored model, or attach the book to an
existing graph. Read the segments in the Graph view or with
`life_narrative_query`, then link the model's interpretations to them.
Source nodes do not enter the manuscript or training export and do not make
the book's statements accepted facts. See the
[source import guide](https://github.com/emergent-wisdom/meaning-model/blob/main/docs/NARRATIVE_UNDERSTANDING_GRAPH.md#import-a-book-or-source-document).

### Optional storytelling add-on

Use `storytelling` for fiction guidance on the core tools. Add `author` to
model the writer, `route` to plan jumps, or `revision` to review the draft.
The dedicated scene tools described below use `storytelling-pipeline`.

The authoring workflow below describes delegated story generation. For a human
writing their own work, use [human-author feedback](https://github.com/emergent-wisdom/meaning-model/blob/main/docs/HUMAN_AUTHOR_FEEDBACK.md)
instead; feedback alone does not create a project or rewrite the manuscript.

Scenes can contain ordered, independently editable passage nodes. The shared
`life_narrative_edit` tool supports split, merge, move, reorder, and exact text
replacement while preserving earlier graph revisions and the frozen source.
It reports affected reviews for reassessment and is available without the
storytelling add-on as well.

The package includes opt-in structure exploration, overall character life
trends, model-depth review, scene preparation, review, and commitment, plus advisory chapter or
section purpose review. To enable
them, add `MEANING_MODEL_ADDONS` to the server configuration:

```json
{
  "mcpServers": {
    "meaning-model": {
      "command": "node",
      "args": ["/absolute/path/to/node_modules/@emergent-wisdom/meaning-model-mcp/mcp-server/bin/meaning-model-mcp.mjs"],
      "env": {
        "LIFE_SIM_STATE_FILE": "/absolute/private/path/meaning-model.sqlite",
        "MEANING_MODEL_ADDONS": "storytelling-pipeline"
      }
    }
  }
}
```

Use `"storytelling-pipeline,alien"` to enable the alien ideation add-on as well, or
`"alien"` alone. Keep the same `LIFE_SIM_STATE_FILE` and any existing
`LIFE_SIM_ENGINE_BIN` in the `env` object, and restart the MCP server. To let
TypeSafe's Jev score the tools in the `estimation` add-on
(`life_estimate_cut_shares`, `life_model_ingest`, `life_narrative_alignment_audit`) instead of
returning their questions to you, add `MEANING_MODEL_ESTIMATOR: "typesafe"` and
`TYPESAFE_API_KEY` to the same `env`; with that setting the text given to those
tools is sent to TypeSafe. Everything else stays local. The `storytelling-pipeline` add-on includes
`life_story_revision_diagnose`, `life_story_structure_explore`,
`life_story_trajectory_explore`, `life_story_trajectory_revise`,
`life_story_author_record`, `life_story_life_trends`,
`life_story_model_depth_review`, `life_story_model_depth_record`,
`life_story_world_record`, `life_story_direct`,
`life_story_scene_prepare`, `life_story_scene_review`,
`life_story_scene_commit`, `life_story_release`, `life_story_purpose_review`,
`life_story_deepen`, `life_story_feedback`, and the story chat tools
`life_story_chat_open`, `life_story_chat_prepare` and `life_story_chat_record`, plus the
`life-sim://addon/storytelling` resource and the `life_story_scene_start`,
`life_story_structure_explore`, `life_story_purpose_review`, `life_story_deepen`,
`life_story_feedback` and `life_story_chat_start` prompts. In story chat the user plays one
modeled character and the agent plays the world and everyone else, each from what they
could know at that moment, with or without a book.
It uses the existing engine and narrative store. No extra package is needed.

The instructions the server gives the calling agent are the user's choice. Set
`MEANING_MODEL_INSTRUCTIONS` to `full` (the default: the Meaning Model's own), `simple` (the
method in a few sentences and where the documentation lives; `MEANING_MODEL_SIMPLE=1` is its
older name), the absolute path of a Markdown file whose text replaces ours, or `full+` followed
by such a path to add the file after ours. Only what the agent is told changes: the tools,
their checks and the guides stay the same. In simple and replacement-file modes, guides
are offered as reference, with none required and no opening questions asked. Full and
`full+` keep the default guides and questions. The user's own file is required reading:
with `full+`, the instructions open by saying to read it whole first; a replacement file
longer than 2,048 characters opens with one line saying so. A file that cannot be read
stops the server with the reason. For example, add
`"MEANING_MODEL_INSTRUCTIONS": "/absolute/path/to/our-instructions.md"` to the same `env`.

The narrative graph is the authoritative authoring record. Create the model
and graph before developing story material; store candidates, seed draws and
alternatives, drafts, assessments, selections, local revisions, and disclosure
plans through the tool. Files and PDFs are exports of graph content, not a
parallel manuscript or model. Use `life_story_author_record` for authoring
material and concise Understanding Nodes. Numerical exploration and revision
persist their results directly; neither accepts them as world facts.

For new work the LLM develops or reuses an author model, using supported real
material or an explicitly invented persona within the human's delegation.
The author at composition time, their writing history and reasons for this
work inform concrete writing choices. The author, narrator and characters
remain distinct. After drafts and substantive revisions, the LLM assesses the
author's voice and each relevant principal character using actual passages
and model process evidence. It records intended versus observed effects,
uncertainty, and the smallest repair or a reason to keep the text through
`life_story_author_record`, `kind: "assessment"`, as actual Understanding Nodes
with reviewed hashes and evidence links. An external review alone is
insufficient; literary effectiveness remains advisory.

`life_story_deepen` prepares a later revision round of an existing work. It
binds the baseline graph, model, rendered text and selected author model, with
depth and purpose-review tasks. Default `revisionScope: "local"` preserves
premise, cast and ending; `structural` permits justified larger changes within
the agreed brief. The LLM saves before-analysis, a revision plan and
after-analysis as Understanding Nodes and uses existing tools to revise.
Keeping successful work is valid; there is no reroll or length quota. The
tool and same-named prompt are read-only and do not certify improvement.

For an existing book whose lives and causes are already modeled, the assistant
can set `lifeTrendsNodeId: null` and supply `modelEvidenceRefs` to
`life_story_deepen` or `life_story_model_depth_review`. References such as
`event:<id>` or `process:<id>` select actual records from the bound model;
they do not certify sufficient life coverage. Inspect the evidence, record
unknowns, and refine only what the selected passage needs. This mode supports
reviewing and revising existing work; new-scene commitment still requires its
life-trends dossier and matching depth assessment.

Use `life_narrative_edit` to replace or subdivide existing passages while keeping
their earlier revisions. Inspect the retained links and review affected prose.
Scene commitment appends new material; an append-based replacement requires
explicitly retiring and rewiring the superseded passage. Review the exact final
rendered topology for duplicates, gaps and changed order, preserve the baseline,
and never export an intermediate gap as the finished revision.


The calling LLM automatically constructs or reuses the principal cast's overall
life trends during exploration and before preparing scenes for commitment; the user need not request the step or
fill in a dossier. Store a new dossier with `life_story_life_trends` when
needed. It validates and stores authored coarse life
phases, trends across those phases, and explanations for their
developments. The scene workflow requires this dossier and connections from
each present or affected principal character to relevant trends; review findings address
their continuity with the prose. Missing dossiers and incomplete structures
are rejected. The LLM must still create a substantive model and interpret the
draft. A brief character sketch or the immediate crisis is not the intended
scope, and an undecided later life can remain open. Exploratory drafts and
candidates can precede a resolved depth review. Follow the questions they reveal
back into the model, open further processes and relationships, and repeat.

Before prose and after consequential model, trajectory, causal, or disclosure
revisions, the LLM automatically reviews whether the model explains the
story's consequential choices and outcomes. `life_story_model_depth_review`
reads the actual bound model and stored focus, life dossier, and selected
context. `life_story_model_depth_record` saves a coverage explanation and
findings as a scoped Understanding Node, with validated references to graph
nodes or model JSON Pointers. Relevant lives and flaws, concepts, constraints,
institutions, causes, and disclosure processes can be examined without a
fixed taxonomy or depth quota. Preserve adequate detail; repair the smallest
explanatory gap and reassess.

Supply `modelEvidenceRefs` alongside the dossier to read the actual records
behind the chosen focus. The packet also resolves model anchors from selected
graph context, preserving full records with their questions and units. These
remain available when the whole model is too large to include. Omitted records
and unavailable frozen-runtime evidence are identified explicitly; follow the
relevant dependencies before calling an account sufficient. The bundled
`life-sim://example/book-of-conditions-modeling` shows this method without a
compulsory category list.

Scene preparation requires `modelDepthReviewNodeId` for a current
assessment covering its source, life dossier, and context. Changed evidence
requires reassessment; unrelated author notes or drafts do not. Missing or
stale records fail preparation; unresolved findings produce a packet with a
commitment blocker. Assessments and drafts can be saved while gaps are
resolved. This is a check on
the authored explanation, not a literary-quality score. The model read is
administrative, not filtered by narrative scopes, and its initial values are
not current world values. The LLM must identify missing evidence honestly.

When rebinding the narrative graph after a model revision, retain old depth
assessments as historical records but remove their predecessor-model anchor
edges from the successor through `life_narrative_revise`. Prior immutable
graphs retain the exact evidence. Never retarget old findings to new values;
record a fresh review with new model anchors before affected scene commitment.

Numerical trajectory exploration is optional when a declared quantitative
question benefits from sampling; a new life or Event needs no sampled scores.
Fear/love is likewise an available lens, selected explicitly or retained from
existing authored readings, rather than an automatic backlog for every new story.
Numerical exploration samples actual candidate values at selected
event or whole-life points, including emotional dimensions. The LLM defines
axes with explicit meanings, comparison questions, units, and bounds, then
supplies expected baselines and fixed values. Optional disjoint allocation
groups retain their declared totals. `randomness` (0–1, default 0.5) controls
variation; `candidateCount` (default 3, maximum 8) separately controls how many
possibilities to explore. A seed enables replay.

The LLM reviews coherence and storytelling potential and can repair a promising
candidate with `life_story_trajectory_revise` rather than discard the character.
Local revisions bind the parent hash and reasons, preserve unlisted and fixed
values, and check bounds and allocation totals. Retain original samples and
revision history. Category or point-time changes require an explicit new
proposal. Character dossiers can retain `trajectoryProposal: {definition,
candidate}` with `trajectoryRecordNodeId` as numerical evidence, with prose
summaries explaining the values. Storage verifies the exact candidate against
that graph record and preserves its access scopes.
Candidates are unaccepted creative hypotheses, not physical simulations or
calibrated psychological measures.

Record concise assessments and revision reasons as Understanding Nodes through
`life_story_author_record`, under its named author-understanding root. Use
`externalized_reflection`, a holder, author scopes, excluded rendering, and
specific `about`, `refines`, or `supports` links to the relevant evidence.
These are authored explanations, not hidden model reasoning or accepted world
facts. Numerical revisions persist their reasons automatically; the LLM records its
evaluations separately. The tools do not make literary judgments.

Structure exploration draws from a bounded bank of common English words, or
uses a caller-supplied word, to help the calling LLM propose possible events,
characters, relationships, storylines, or names. For new principal-character,
place, or organization names, the LLM automatically uses `targetKind: "name"`
and omits `seedWord` to draw a random inspiration. Supply culture, language,
genre, tone, and existing names as context; use sound, rhythm, or associations
to develop names that fit. Preserve established names unless a change is
requested, and distinguish invented etymologies from real linguistic facts.
The bank remains 160 reviewed words, not the STLM vocabulary. Record the seed task and proposed alternatives with `life_story_author_record`;
proposals remain unaccepted.

The calling LLM automatically performs purpose review after completed chapters,
significant turning points, completed parts or works, and consequential
revisions. A scene commit's `nextStep` reminder is conditional: the LLM decides
whether the relevant unit has finished. Supply context for life trajectories,
expectations, causes, aftermath, and authored disclosure. Review remains
qualitative and advisory; keeping the text unchanged is valid, and missing
context may leave the result unclear. There is no rewrite quota or review
timer. Random-word exploration and purpose review return tasks for the calling
LLM rather than invoking another model. Numerical exploration persists actual
samples for that LLM to interpret. Depth-recording persists the LLM's findings;
depth preparation does not invoke another model or produce its own verdict.

Optional anticipation, focal change, and adaptation Events already exist in
the core `change_arc_scaffold`. Their use does not impose a three-beat story:
shock can be welcome or expected, and adaptation can begin beforehand, overlap,
or remain incomplete. Model character experience separately from author
processes for intended reader anticipation and surprise.

With the variable unset, the server's default surface is unchanged. The shared
model and laws remain general-purpose. Other low-level tools come with add-ons
of their own: the graph's register and batch tools with `construction-archive`,
the writer tools with `estimation`, and the world, candidate and trajectory
tools with `legacy-world`. See the [storytelling add-on guide](https://github.com/emergent-wisdom/meaning-model/blob/main/profiles/STORYTELLING_ADDON.md)
for the workflow and the distinction between mechanical checks and authored
prose-review findings.

### Optional alien add-on

Set `MEANING_MODEL_ADDONS=alien` (or `storytelling,alien`) to add world-diversity
ideation from *Ontology of the Alien*. The server writes each role's task with
only what that role may see:

- a target-blind builder turns a seed word into an invented world;
- a purpose-blind solver solves the problem inside that world;
- a compiler brings the operative mechanism back into the problem's domain.

The add-on guide and generated role tasks supply the search procedure; its
bundled paper is an optional reference. Every cell of the paper's condition
matrix can be run, from direct proposals with a Semantic Tabu archive or the
curated map to map-conditioned compilation.

Curators keep three revisable ontologies: mechanism families, claimed outcomes
and causal world regimes. A new family is admitted only when the recorded
equivalence test says the primary causal operator changed. Diagnosis of those
ontologies informs which world to commission next, including family and outcome
combinations no candidate has yet; the choice stays with the caller. Promising mechanisms are transferred onto a
target model, with every role mapped and every disanalogy stated.

A second judge can check each curator decision: with the Jev estimator
configured it answers the same comparison without seeing the curator's reasons,
and disagreements appear in the diagnosis. A candidate between families can carry
a graded membership, shares with a remainder, beside its category. Target-blind
worlds can be exported as a content-addressed library and imported into another
search, which then starts at the solver.

Everything lives in the narrative graph as Understanding Nodes. Every task text
is stored, so each output cites what its role actually saw. Graded fits and
weighted selections follow the Meaning Model's Cut rule. Each ontology can be
exported as Meaning Model concepts and specialization relations. Worlds are
textual thought experiments and transfers are ideas, not evidence. See the
[alien add-on guide](https://github.com/emergent-wisdom/meaning-model/blob/main/profiles/ALIEN_ADDON.md). It exposes nine tools:

- `life_alien_search_start`
- `life_alien_task`
- `life_alien_record`
- `life_alien_ontology_revise`
- `life_alien_decision_check`, the second judge
- `life_alien_search_diagnose`
- `life_alien_atlas`
- `life_alien_worlds_export`
- `life_alien_worlds_import`

It also adds the `life-sim://addon/alien` guide, the bundled paper as
`life-sim://theory/ontology-of-the-alien`, and the `life_alien_start` prompt.

### Optional forecasting add-on

Forecasting can be part of any work. With `construction-archive`, pass `modes: ["forecasting"]` to
`life_modeling_context` with your purpose, and the context says what forecasting
means there: in a story, a person's life, a market or a memory of a user.
Forecasts themselves need no add-on.

Set `MEANING_MODEL_ADDONS=forecasting` for branches. `life_future_fork` forks a
stage of sibling continuations of the model from one trunk revision and one
information cutoff:

- one per answer of a forecast, each premise spanning the forecast's window, with
  the forecast's probability where it was declared for that window, and otherwise
  without one and the reason;
- one per option of a decision, with waiting or doing nothing among them;
- one per assumption, or one from a change to the past.

Each branch is its own model line with its own graph, continued with the
ordinary tools. `life_future_load` gives a branch's digest and its open
consequence questions, for switching between branches; `life_future_compare`
sets siblings side by side, per process and per person, without a total.
Branches stay hypothetical: a live view of the trunk never follows into one, and
a graph on the trunk is not rebound into one. This builds a first part of the
Life Simulation paper's sections on simulating implementation and following its
effects, in its revision of October 25, 2026, which is the companion copy the server
serves. See the [forecasting add-on guide](https://github.com/emergent-wisdom/meaning-model/blob/main/profiles/FORECASTING_ADDON.md).

### Registry clients using npx

The official MCP Registry name is `io.github.emergent-wisdom/meaning-model`.
Its `npx` configuration requires `LIFE_SIM_ENGINE_BIN`: an absolute path to
the engine installed or built above. This avoids assuming that the package
instance in an `npx` cache is the same installation you prepared. Registration
does not download or build the engine for you.

From your installation directory, print the engine path:

```sh
node -p 'require("node:path").resolve("node_modules/@emergent-wisdom/meaning-model-mcp/rust-engine/target/release", process.platform === "win32" ? "life-sim-engine.exe" : "life-sim-engine")'
```

Use that path when a Registry client asks for `LIFE_SIM_ENGINE_BIN`. Also set
`LIFE_SIM_STATE_FILE` in that client's server environment to your existing private
database path, even if the client only prompts for the engine path. A manual
configuration looks like this:

```json
{
  "mcpServers": {
    "meaning-model": {
      "command": "npx",
      "args": ["--yes", "@emergent-wisdom/meaning-model-mcp@0.26.0"],
      "env": {
        "LIFE_SIM_ENGINE_BIN": "/absolute/path/to/life-sim-engine",
        "LIFE_SIM_STATE_FILE": "/absolute/private/path/meaning-model.sqlite"
      }
    }
  }
}
```

The override is not required when directly starting the same installed
launcher whose engine you installed, as in the first configuration. Install or
build the matching engine when upgrading the package. On Windows its filename
ends in `.exe`.

The [complete server guide](https://github.com/emergent-wisdom/meaning-model/blob/main/mcp-server/README.md) describes modeling, the
operational guidance, tools, quotas, persistence limits, and the boundary between
implemented mechanisms and research proposals. This remains experimental
software; a released package does not establish the papers' learning claims.

### Optional revision add-on

Set `MEANING_MODEL_ADDONS=revision` (for a story, `storytelling,author,revision`)
to add one tool, `life_revision_pass`: one simulation-first revision pass on a
whole draft, in four steps.

- `open` writes one file for readers, holding the whole text between two short
  instructions, and says how to have it read: by fresh readers that the caller
  starts with whatever its harness offers (another instance, another model, a
  person), each alone, each as strong a reader as can be started. The tool starts
  no reader itself.
- `notes` takes what each reader wrote, word for word, keeps it in the graph and
  in a file, and returns Phase 1 only: the open simulation gaps from
  `life_model_questions` and the task to deepen the world model before editing
  text. With no way to start a reader, the caller says so (`withoutReaders`), and
  the pass goes on from the model alone.
- `model` is required after deepening the world model and rebinding with
  `life_narrative_rebind`. It verifies that the model changed (unless an explicit
  `modelUnchangedReason` is recorded), automatically runs `life_revision_check`,
  and returns the affected passages and notes for Phase 2 text revision. Where a
  reader's note conflicts with the revised model, the model decides.
- `close` counts what changed in both the model and the text, and ends the pass.

It is one pass; another is opened only when the person the work is for asks.
With the add-on on, `life_model_questions` says under `holds` whether a pass is
recorded on the text. Every figure the tool returns is a count: nothing in it
judges the text.

## Prepare platform engines

The source repository includes `.github/workflows/engine-release.yml`. It builds
from an existing `v<package-version>` tag using a pinned Rust toolchain and
`Cargo.lock`. GitHub Actions run native builds on macOS arm64, macOS x64, Linux
x64 and Windows x64. Each job checks packaging and offline installation behavior,
starts the real Rust engine, then checks an MCP connection and engine status.
Only passing jobs upload the version-named executable and its `.sha256` file.

Pushing a new `v*` tag starts **Build engine release** and prepares a draft
after all four platform checks pass. To repeat the checks manually, select
the workflow in the repository's Actions tab, enter the exact release tag
in `tag` and leave `create_draft` false. Set it to true to prepare a draft.
The workflow never overwrites an existing release. Only the final draft job
receives `contents: write`. Build jobs have read access and action revisions
are pinned to full commit IDs.

Review the four platform jobs, all eight release assets and checksums. Publish
the reviewed GitHub draft before publishing the matching npm package. Drafts
are unavailable to the installer. Then install the exact candidate tarball and
run its `--install-engine` command on each supported platform to check public
download and execution. A local macOS check cannot establish Linux or Windows
compatibility; the four jobs and public-download checks are release gates.

The **Verify public engine release** workflow runs those real public
downloads and Rust/MCP checks on all four platforms. It runs when a release is
published or can be dispatched with the exact release tag, and never publishes
or modifies release assets.

The release assets are raw executables named
`life-sim-engine-v<version>-<Rust target>` (`.exe` on Windows), plus an adjacent
`.sha256` file. They contain no archive paths or extraction step. The package
and Rust engine versions, Git tag, and MCP metadata must agree. Review OS code
signing separately if you need it; this workflow does not sign or notarize.

## Prepare and publish the npm release

After the repository checks pass, create the complete tarball from the repository
root:

```sh
npm --prefix mcp-server run pack:release
```

Use the exact `tarball` path reported by that command. Direct packing or
publication of the `mcp-server` source directory is blocked because it omits
the Rust engine and required reading resources. Install that tarball and test
the explicit engine installation/build and MCP connection before approving it
for release.

Record the reviewed tarball's checksum and inspect the publication preview:

```sh
release_tarball="/absolute/path/to/emergent-wisdom-meaning-model-mcp-0.26.0.tgz"
shasum -a 256 "$release_tarball"
npm publish "$release_tarball" --dry-run --access public --ignore-scripts --registry=https://registry.npmjs.org/
```

Publication remains a separate release-owner decision. After approval of that
exact tarball, authenticate with an npm account that can publish to
`@emergent-wisdom` (`npm login` if needed), verify its identity, then publish:

```sh
npm whoami --registry=https://registry.npmjs.org/
npm publish "$release_tarball" --access public --ignore-scripts --registry=https://registry.npmjs.org/
npm view @emergent-wisdom/meaning-model-mcp@0.26.0 version dist.integrity --registry=https://registry.npmjs.org/
```

A dry run does not establish registry authentication or scope access. Any change
to the package requires a new tarball and review. See the
[npm publication documentation](https://docs.npmjs.com/cli/v11/commands/npm-publish/)
for tarball publication and registry behavior.

Publish the official MCP Registry metadata only after the referenced npm
version is available. The root `server.json` name must match the package's
`mcpName`; both version fields must match the reviewed release. With release
approval, run the following from the repository root:

```sh
mcp-publisher login github
mcp-publisher publish server.json
```

Verify the entry through the
[official Registry API](https://registry.modelcontextprotocol.io/v0.1/servers?search=io.github.emergent-wisdom/meaning-model).
Publisher credentials are local authentication material, never release files.

## Licensing

Code is MIT licensed; authored papers and documentation are CC BY 4.0.
See [LICENSE](https://github.com/emergent-wisdom/meaning-model/blob/main/LICENSE), [LICENSE-CONTENT](https://github.com/emergent-wisdom/meaning-model/blob/main/LICENSE-CONTENT), and [NOTICE](https://github.com/emergent-wisdom/meaning-model/blob/main/NOTICE)
for scope, attribution, and third-party material.
