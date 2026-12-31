# <img src="mcp-server/viewer/public/logo.svg" width="36" height="36" align="center" alt=""> The Meaning Model

[Project website and getting started](https://meaningmodel.ai/) · [Try the story viewer](https://meaningmodel.ai/meaning-model/twelve-words/?reading=off)

**Let an AI build an explicit world model, then reason, create and remember
through it.** The Meaning Model lets a language model turn its learned knowledge
into processes, relationships and concepts that can be inspected, tested and
revised. Each explicit structure can anchor further inference and abstraction,
including categories the agent discovers as it works. Prior measurement is not
required to propose an account; inferred explanations remain distinct from
observations and can be tested against evidence.

Comparative judgments can be made explicit through a Cut: one declared unit is
divided under a question among exclusive answers and an explicit remainder.
Measurements retain their external units.

The Meaning Model's two linked architectural contributions are **progressive
resolution** and a **shared construction medium**. Progressive resolution builds
a world coarsely and opens the parts that matter; each opening preserves accepted
commitments or revises them explicitly. In the shared medium, world records,
concepts, interpretations and documents occupy one address space, so a reason or
a sentence can address the exact record it concerns, and a revision can be made
together with the accounts and passages that depend on it.

This repository brings together the theory, its compact grammar appendix, the
Rust engine and MCP interface, and two complete constructions of *The Book
of Conditions*. The [paper and examples](#papers-and-worked-examples) also
describe the separate novel and forecast archives.

See the [changelog](CHANGELOG.md) for release changes, upgrade notes, and
unreleased work.

To use the tool, follow the [package installation guide](mcp-server/NPM-README.md#install)
and connect it to your assistant. The server supplies instructions for the active tools.
Use the `life_modeling_start` prompt for guidance on a particular purpose. Reading the papers is optional.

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
  [storytelling add-on guide](profiles/STORYTELLING_ADDON.md).
- **Human authorship with feedback.** The human writes and decides; the LLM
  supplies feedback. Enable `MEANING_MODEL_ADDONS=storytelling-pipeline` to use
  `life_story_feedback`, which prepares a read-only task from supplied text or
  an exact project revision. No existing world or fictional
  author persona is required for feedback on an excerpt. See the
  [feedback guide](docs/HUMAN_AUTHOR_FEEDBACK.md).
- **Agent and user memory.** Model ongoing work and reported personal history,
  with preferences, goals, decisions, beliefs and learning linked across time.
  Capture useful records within the chosen scope and recover them across sessions
  when durable storage is configured. See the [memory guide](docs/MEMORY.md).
- **Ideation.** The alien add-on searches for solution mechanisms through
  invented worlds, following *Ontology of the Alien*, and curates them into a
  revisable map of idea families. See the [alien add-on guide](profiles/ALIEN_ADDON.md).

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

Version 0.10.0 bundles a browser viewer. Ask the connected assistant
to **“Open this model”**; `life_model_viewer_open` returns a local link to the chosen
model or graph revision. No separate viewer checkout or special run folder is
required. While writing, ask **“Keep the viewer following as we work.”** The
assistant uses `mode: "live"` with a graph hash to follow saved revisions and retain
your reading context. Exact read-only snapshots remain the default. The browser
must run on the same computer as the MCP. See the [viewer guide](mcp-server/README.md#browser-viewer)
for supported views and access requirements.

Reading position is independent of world time: selecting a passage highlights its
model links, while reading opens separately. Optional document spans stay attached
to stable passage boundaries as text changes. Concepts, world events, author
records and the telling can remain distinct while Understanding Nodes connect
them freely; a connection does not make their clocks or authority identical.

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

## Choose the model your application needs

Model only what serves your purpose. Choose the processes, categories,
relationships, and level of detail; use a supplied template, adapt its output,
or author a model directly. A single process is a valid starting point. A
browser, learning tool, or relationship application need not build the same
account of a person, or a complete person model at all.

The intended use is an external model an AI can work with: connect observations
across time, compare explanations, explore possible developments, and decide
what to investigate next. The modeler supplies those interpretations; the tool
preserves their structure and revisions and executes supported, declared laws.
Categories and decompositions are part of what the modeler develops and tests,
not a fixed inventory to fill in. Shared record and validation rules remain in
force as the application vocabulary changes.

See [application-specific categories](docs/examples/APPLICATION-CATEGORIES.md)
for template choices and a runnable vocabulary-revision example.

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
its purpose guide before it writes records by hand or goes deeper, unless the user
gives it other instructions with
`MEANING_MODEL_INSTRUCTIONS` (see the MCP server guide). `life_modeling_read` serves these resources to
clients that expose only tools. Read `life-sim://guide/general-modeling` for the
complete workflow and limits.

To bring in a book, use `life_document_import` with UTF-8 text or a local text
file. It automatically splits the source into ordered, linkable document nodes,
preserving exact text and source positions. Imported text stays separate from
accepted facts and the manuscript. See the
[source import guide](docs/NARRATIVE_UNDERSTANDING_GRAPH.md#import-a-book-or-source-document).

### Optional storytelling add-on

The authoring workflow below describes delegated story generation. For a human
writing their own work, use [human-author feedback](docs/HUMAN_AUTHOR_FEEDBACK.md)
instead; feedback alone does not create a project or rewrite the manuscript.

The narrative graph is the authoritative authoring record. Create the model
and graph before developing story material; store candidates, seed draws and
alternatives, drafts, assessments, selections, local revisions, and disclosure
plans through the tool. Files and PDFs are exports of graph content, not a
parallel manuscript or model. Use `life_story_author_record` for authoring
material and concise Understanding Nodes. Numerical exploration and revision
persist their results directly; neither accepts them as world facts.

Scenes can contain ordered, independently editable passage nodes. The shared
`life_narrative_edit` tool splits, merges, moves, reorders, or revises text in
one immutable graph revision. Splitting preserves the exact rendered prose;
editing reports affected reviews for reassessment. This tool is also available
without the storytelling add-on, for other graph-backed documents.

Set `MEANING_MODEL_ADDONS=storytelling-pipeline` when starting the MCP server to expose
life-trend modeling, numerical trajectory exploration and local revision,
model-depth review, scene preparation, draft review, prose commitment, and advisory chapter or
section purpose review. The scene workflow requires overall
life trends for the principal cast: coarse life phases, changes and
continuities across them, and connections between those trends and each
scene. The calling LLM develops or reuses them automatically before drafting;
the user need not supply a dossier or request this step. A snapshot of the
current crisis is insufficient. The LLM supplies the model and review
judgments; the tool validates the dossier's
structure and binds scene reviews to it.

The LLM also builds or reuses an author model within the agreed delegation:
supported real-author evidence or an explicitly fictional persona, connected
to writing choices, useful contexts, and restraint. It stores the profile
through `life_story_author_record`, binds the selected version in scene and
purpose-review packets, and links committed prose through `shaped_by`.
The author remains distinct from the narrator and characters; the profile
does not require uniform prose or establish literary quality.

After drafting and substantive revision, the LLM assesses the author's voice
and each relevant principal character using actual prose and the processes
behind their speech and behavior. It saves intended versus observed effects,
evidence, uncertainty and repair-or-keep conclusions as Understanding Nodes.
The read-only `life_story_deepen` tool and prompt prepare a later revision of
the same work against an exact baseline. Local revision preserves premise,
cast and ending by default; structural revision is available within the agreed
brief. More detail or length is not automatically an improvement.

Before prose and after consequential model or story-context revisions, the
LLM automatically reviews whether the model explains the important choices
and outcomes. `life_story_model_depth_review` reads the bound model and
selected graph evidence; `life_story_model_depth_record` saves its findings
as an Understanding Node. The LLM examines relevant lives and flaws, concepts,
physical or institutional constraints, causes, and disclosure processes,
opening detail only where needed. Scene preparation requires a current
assessment; unresolved findings block commitment. Gaps remain saveable; this is no fixed taxonomy,
depth quota, or literary-quality score.

For new trajectories, the LLM samples numerical points for events and whole
lives, including emotional states on dimensions with explicit meanings, comparisons, units,
and bounds. `randomness` controls variation around a baseline, while a separate
candidate count controls the exploration budget. It assesses the candidates
for coherence and storytelling potential, then keeps, locally revises, or
rejects them. A weak transition need not cost the whole character: local
revisions preserve other values, fixed facts supplied to the sampler, and
allocation totals. Concise assessments and revision reasons belong in
Understanding Nodes linked to the relevant evidence. These candidates remain
creative hypotheses until accepted; they are not calibrated psychology or
physical simulations.

Optional structure exploration uses an ordinary seed
word to inspire alternative events, characters, relationships, or storylines
within the graph authoring workflow. Its suggestions remain unaccepted until the author
chooses and models them. For new principal-character, place, and organization
names, the LLM automatically uses a random word's sound, rhythm, or associations
to develop names that fit the story's style and existing names.

The LLM automatically performs advisory purpose reviews at completed chapters,
significant turning points, completed parts or works, and consequential
revisions. It considers the text's purpose, expectations, causal changes,
aftermath, life trajectories, and authored disclosure, while allowing ambiguity,
atmosphere, and delayed payoff. Keeping the text unchanged is a valid outcome;
the review cannot block saving. Anticipation, focal change, and adaptation can
use the core's optional change-arc structure without imposing a fixed plot
pattern. The bundled add-on uses the existing
narrative graph and preserves earlier revisions. It leaves the shared model,
laws, and default tools unchanged: company valuation
processes, physical processes, and other applications keep choosing their own
vocabulary and depth. See the [storytelling add-on guide](profiles/STORYTELLING_ADDON.md)
for the workflow and configuration.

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
[alien add-on guide](profiles/ALIEN_ADDON.md).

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
serves. See the [forecasting add-on guide](profiles/FORECASTING_ADDON.md).

### Optional revision add-on

Set `MEANING_MODEL_ADDONS=revision` (for a story, `storytelling,author,revision`)
to add one tool, `life_revision_pass`: one simulation-first revision pass on a
whole draft, in four steps.

- `open` writes one file for readers, holding the whole text between two short
  instructions, and says how to have it read: by fresh readers that the caller
  starts with whatever its harness offers (another instance, another model, a
  person), each alone, each as strong a reader as can be started. The tool starts
  no reader itself.
- `notes` asks the caller to submit each reader's report word for word. It stores
  the submitted notes in the graph and in a file without checking them against
  the originals. It returns the open questions from `life_model_questions` and
  asks the writer to deepen the world model before editing the text. With no way
  to start a reader, the caller says so (`withoutReaders`), and the pass goes on
  from the model alone.
- `model` waits for a review of every area in the current round and, in a story,
  for every person to have the least a life needs. After a change to the model
  and a rebind with `life_narrative_rebind`, it runs `life_revision_check` and
  returns up to 20 affected passages and 12 affected notes for text revision.
  If the model is unchanged, it records a required `modelUnchangedReason` and
  skips that check. Where a reader's note conflicts with the model, the model decides.
- `close` counts what changed in both the model and the text, and ends the pass.

At the close the tool asks the caller to open another pass only on request.
The caller decides whether to do so.
With the add-on on, `life_model_questions` says under `holds` whether a pass is
recorded on the text. The `freshReaders` count is the number of submitted
reports across those passes. The tool cannot verify who read the text or
whether the reports are complete.

## Picking up earlier work

In any mode, give `life_model_questions` the saved `modelHash` and its bound
`graphHash`. An earlier thought can return with the observation it cited.
Check whose estimate it was and what has changed since. The optional
`followThrough` question can draw attention to a part or a whole that has
gone unexamined. The modeler decides what to investigate and what the
evidence supports. After a write that revises both model and graph, keep
both hashes from the reply. See
[keeping notes on the same graph](mcp-server/NPM-README.md#keeping-notes-on-the-same-graph).

To check an existing account, run `meaning-model-mcp --check-model model.json`
on a frozen export. Add `--section=starts --start=population` to compare a
process named `population` with the observation from which its starting value
was copied. The report leaves the file untouched. See
[checking a saved model](mcp-server/README.md#checking-a-saved-model)
for the checks, their limits, and the equivalent request on a stored model.

**Numerical simulations in 0.26.0.** Check the step count when using decimal
intervals. A duration of 2.1 with a step of 0.7 takes four steps. If a
one-time threshold crossing falls on the last step of an accepted roll,
the next roll can miss the event. When possible, simulate across the
crossing in one roll. A backward roll can retain later observations.
To inspect an earlier state, open a snapshot saved at that time.
See the [changelog](CHANGELOG.md) for the affected example.

## Papers and worked examples

The paper was revised on December 14, 2026, and the grammar appendix on November 29, 2026.
The [Zenodo series](https://doi.org/10.5281/zenodo.22313515) provides the
archived versions.

- [Meaning Model paper](output/pdf/meaning-model.pdf) - the argument, grammar,
  construction method, examples, and numerical portrait.
- [Grammar appendix](output/pdf/meaning-model-grammar.pdf) - a focused reference
  to the same rules, not a separate theory or additional set of requirements.
- **The Book of Conditions, fourth Book.** The accompanying novel PDF is
  `the-book-of-conditions-fourth.pdf`. Astra 6.3 at Persistent effort wrote
  its 92,989 words in one session on a development build of 0.23. A historical
  note follows. The separate `the-book-of-conditions-fourth.zip` holds the
  construction, a guide to the corrections and an offline restoration check.
  Three pairs of events were separated after the run. The prose is unchanged.
- [The Book of Conditions, second Book](output/pdf/the-book-of-conditions.pdf)
  - a construction whose world model and prose were automatically generated
  and revised by Claude Opus 5.5 from a human-supplied premise and historical
  sources, with model-reader feedback; [Markdown, the construction and verification](examples/book-of-conditions/README.md)
  are included. The [earlier construction](https://github.com/emergent-wisdom/meaning-model/tree/v0.9.1/examples/book-of-conditions)
  remains archived. The [story repository](https://github.com/emergent-wisdom/story#readme)
  also distributes the books; each edition has a publication manifest.
- [The Book of Conditions: the third Book](output/pdf/the-book-of-conditions-third.pdf)
  - a third construction from the same premise and sources, made on version 0.20.0 by
  Claude Opus 5.5 in three turns. After the task, each of two `Continue.` messages
  led the writer to open a revision pass and start fresh readers.
  [Markdown, the complete construction and verification](examples/book-of-conditions-third/README.md)
  are included.
- **Market Mind.** The paper follows an issued forecast through two reviews.
  The separate research edition, `market-mind-2026-12-12.zip`,
  preserves the issued distribution and the revised assessment
  so readers can compare them. It excludes the underlying price series.
  The paper gives the counts for both the full model and the selection.
- [World history](https://github.com/emergent-wisdom/world-history#readme) - an
  account of how the present came to be, built in the Meaning Model as processes,
  Events and concepts with the reasoning behind each choice. It is available at
  [emergent-wisdom/world-history](https://github.com/emergent-wisdom/world-history)
  under CC BY 4.0, and its README says how to load the construction record into
  an empty store with `life_construction_import` and replay it. The repository
  holds a continuation of the October 18, 2026 state, with places, explicit laws,
  source-based corrections and, from six passes on November 8 and 9, inner life,
  representative lives and cities, money, artificial intelligence, and values
  brought to 2025 from published data. Most of its values are still recalled by
  the model, and no test against reference data has been made. The paper pins
  this November 9 state to model revision 746, its commit and its content
  hashes; the October 28 snapshot is revision 566 on the same line and keeps a
  construction file of its own. The separate passes of October 19 and 20 that
  the paper reports are there too, in a construction file of their own, which
  the paper identifies by its content hashes. The November 9 account can be
  explored at
  [meaningmodel.ai/world-history](https://meaningmodel.ai/world-history/).

The six world-record forms are Concept, Thing, Event, Binding, Cut, and
Realization. A Cut divides one declared unit among exclusive sibling answers
and an explicit remainder; its weights sum to one. Ordinary process links are
unweighted. Dates, money, counts, and physical measurements keep their external
units. Understanding Nodes and Document Nodes share the address space without
acquiring the authority of accepted world facts.

## Try it

The smallest demonstration requires only Node.js:

```sh
node --test examples/refinement-trial/example.test.mjs
```

It shows a refinement that fits its parent, a locally valid refinement that
contradicts the parent, and an explicit revision. The example is synthetic,
not evidence that the full implementation or learning proposal is complete.

For the Rust engine and MCP tools, install Rust/Cargo, Node.js 22.18 or newer,
and npm, then run:

```sh
make install
make build
make test
```

For a native example, run `node examples/progressive-authoring/run.mjs` after
building. [Progressive authoring in Rust](examples/progressive-authoring/README.md)
opens a Cut after accepted history, rejects incompatible detail, completes a
partial temporal contract, and explicitly revises and continues the same world.

Start the MCP server after building. Create a private data directory outside the
installation and replace the example database path with its absolute path:

```sh
cd mcp-server
LIFE_SIM_STATE_FILE=/absolute/private/path/meaning-model.sqlite npm start
```

Reuse this path across sessions and upgrades, with only one server process per
database. Without it, models, stories and memory are lost when the process ends.
Ask the assistant to find saved work with `life_saved_work_list` and select the
intended branch. Use `life_understanding_read` with `mode: "reenter"` and
`life_model_questions` with the selected graph. The `construction-archive` add-on
also offers replay. Read subsequent changes and the records relevant now
before developing the model further. See
[keep and continue your work](mcp-server/NPM-README.md#keep-and-continue-your-work)
for scope handling, persistence limits, the local viewer, and portable backups.

See the [MCP guide](mcp-server/README.md), [engine guide](rust-engine/README.md),
and [modeling protocol](docs/MODELING_PROTOCOL.md). Existing `life-sim` command,
schema, resource, and binary identifiers are retained for compatibility with
saved artifacts. They do not identify a second engine.

The package name is
[`@emergent-wisdom/meaning-model-mcp`](https://www.npmjs.com/package/@emergent-wisdom/meaning-model-mcp).
Its official MCP Registry identity is `io.github.emergent-wisdom/meaning-model`,
described by [`server.json`](server.json). Registry-based clients must supply
the path to an explicitly installed or built engine. Install the engine matching
the package version. `meaning-model-mcp --install-engine` explicitly downloads
and verifies that version's published release engine. Alternatively, use
`meaning-model-mcp --build-engine` to build the included Rust source.
Neither npm installation nor normal server startup downloads or builds an
engine. To prepare a local npm tarball, run `make npm-package`. See the
[package installation guide](mcp-server/NPM-README.md). Creating a tarball does
not publish it or establish ownership of the npm scope.

## What is demonstrated

The Book is a bounded example of model-assisted authorship: macro accounts,
complete lives, local Cuts, event descriptions, linked construction rationales,
and prose were developed and revised together. Its accepted sources can be
imported into Rust and the manuscript rendered from document nodes. That
retrospective import is not a recovered transaction log of the original
authoring process.

The engine implements typed records, immutable revisions, persistence,
candidate acceptance, normalized Cuts, and bounded narrative graph operations.
Optional temporal Cut contracts check explicit answer projections and duration
mixtures, including whether partial detail leaves a feasible remainder.
An accepted world can move to its direct next model revision after time has
advanced, with an explicit refinement or revision, a compare-and-swap check,
and an immutable receipt preserving both heads. Portable narrative training
and project checkpoint exports across that revision boundary remain unsupported;
the session database retains the complete history.
It does **not** implement every contract in the paper. The
[implementation boundary](docs/IMPLEMENTATION.md) distinguishes implemented
checks, authoring conventions, and missing behavior. The preregistered matched
comparison and independent read-back study remain prospective. Neither a
passing validator nor an authored numerical portrait establishes historical
truth, psychological validity, or an advantage over ordinary writing.

## Repository map

| Path | Contents |
| --- | --- |
| `paper/` | Paper and appendix sources, shared style, figures, bibliography |
| `rust-engine/` | Shared Rust implementation, optional numerical simulation capabilities, tests and examples |
| `mcp-server/` | MCP interface to that engine |
| `profiles/` | Reusable authoring conventions, not mandatory human categories |
| `docs/` | Operational documentation and implementation limits |
| `examples/refinement-trial/` | Small standalone construction example |
| `examples/progressive-authoring/` | Native temporal refinement, explicit revision, and continued world history |
| `examples/book-of-conditions/` | Agent-generated Book, native construction history, task, historical sources, and reproducible import |
| `examples/book-of-conditions-third/` | The third Book, made on 0.20.0 with two revision passes the writer began by itself: manuscript, native construction history, task, and reproducible import |
| `output/pdf/` | Ready-to-read paper, grammar appendix, and Book PDFs |

Meaning Model owns the representation and joint construction method. The
separate **Life Simulation** project studies process-history generation,
inference, learning, and their empirical evaluation. It consumes this engine;
it does not maintain a second implementation. A digest-bound copy of its paper
is included only as a companion MCP reading resource under
`docs/companions/life-simulation/`.

## Build the documents

With `latexmk` and a LaTeX installation containing the imported packages:

```sh
make paper
make grammar
make book
```

To check the code, examples, resources, and documents together:

```sh
make check
```

## Release packaging

`make release` checks and builds the package, then exports an allowlisted clean
directory beneath `build/`. The export includes the four PDFs and their
sources and the Book's selected public construction history, including attributed
reviews and revisions. It excludes `.git`, build caches, private planning,
coordination notes, raw session transcripts and unpublished working copies.

See the [release guide](docs/RELEASE.md) for packaging and provenance details.
Exporting files does not push to GitHub or publish a package.

## License and citation

Original code is [MIT licensed](LICENSE). Original papers, documentation,
authored model data, and the Book are [CC BY 4.0](LICENSE-CONTENT).
[NOTICE](NOTICE) preserves the boundary for third-party material.
[CITATION.cff](CITATION.cff) identifies the author and preferred paper citation;
it includes the repository URL and the Meaning Model's Zenodo concept DOI.
The DOI identifies the paper's version series; the release manifest identifies
the exact files.
