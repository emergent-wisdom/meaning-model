# Meaning Model MCP server

## Checking a saved model

The local command reads one frozen UTF-8 JSON file, up to 480 MiB. It neither connects to a server nor opens a store. Use a model definition, a model export, or a v1 or v2 construction export. Keep the output private when the values or record ids are private.

```sh
meaning-model-mcp --check-model model.json --section=totals
meaning-model-mcp --check-model history.json --section=starts --start=population
meaning-model-mcp --check-model history.json --section=history --offset=0 --limit=30
```

For one stored definition, call `life_model_inspect` with the model's hash and `integrity: {}`. For a particular process use `integrity: {section: "starts", start: "population"}`. Pass `offset` and `limit` beside `integrity` and use the returned `nextOffset`. Request lookups and full definitions separately. The default is 30 findings, up to 200 per page. The summary and status counts cover all sections. The page and its total cover the selected section.

| Section | What to look for |
| --- | --- |
| `starts` | Compare a marked copy with its original holder's exact dated value or state, tag and interval. The preview names up to eight direct links of each kind. It cannot infer an intentional override, recover a missing source or find references in prose. |
| `totals` | Compare at least two same-unit parts on the same date for one holder. Missing parts, signed sums and membership views need care. The checker includes signed sums separately from the writing report. It reports interval membership and numerical tolerance separately. A gap of at most the arithmetic floor (1e-9) still counts as outside if it crosses a bound. Agreement alone says nothing about independent evidence. |
| `lifetimes` | Distinguish a dated role from an undated role in a longer Event. An overlap, a shared endpoint or a reporting cutoff can leave participation undecided. |
| `causes` | Identify a cause or constraint starting after its target ended and list attached assessments for review. |
| `cuts` | Check weights, the remainder, conditioning and outcome references. Several forecasts can share one outcome. |
| `references` | Check selected links between processes, life records, Events and cause assessments. |
| `history` | Construction files only. Check the expanded bundle checksum and follow the ancestry of the model bound to the graph head. Flag disjoint intervals under one Event id and changes of question, parent, unit, answer meanings or weights for Cuts with a recorded forecast outcome. A move can be a legitimate correction. The optional start trace retains the first and last four changes when there are more than eight. |

Use `all` for the whole report. A construction check can take several minutes because it verifies expanded history. For repeated queries on the same head, inspect a stored model or its single-definition export. The file hash identifies the bytes checked. A supplied model hash on a standalone export is a label. Only a native audit checks the seals in a store. The checker does not verify sources, prove a forecast was issued before its outcome or replace the engine's full validation.

For example, the census and the mayor both enter 500. The census record supplied the starting value. A later correction by the mayor to 600 leaves the start at 500. A correction by the census to 510 can move the copy to 510. An independently chosen starting value stays independent when it differs from the original point. A matching number alone cannot reveal an override. A fully specified dated point replaces the earlier point at that date, so include its bounds and note when retaining them.

Before correcting an older account, keep the original and a consistent backup. Check the holder, time, source, full revision history and dependent text. On an isolated copy, append a reviewed successor with the original parent hash. Compare complete records and renderings and reopen the original to verify rollback. A new simulation can start from the corrected version. Running worlds and earlier results keep their own history.

## Reviewing new evidence

The third *Book of Conditions* was written on Meaning Model 0.20.0 (commit `3bf5095`). Version 0.26.0 can import its saved history and render the same manuscript. The later review features played no part in writing that Book.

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

## Find the right entry

MCP **resources** are readings (`life-sim://…`); **prompts** prepare instructions
for the calling LLM; **tools** inspect or change records. A start prompt does not
run a model by itself.

The default core offers 27 tools for modeling, writing, recording thoughts,
checking changes and viewing the result. Add workflows with
`MEANING_MODEL_ADDONS`, separating names with commas.

| Task | Add-on |
| --- | --- |
| Write fiction using the core tools | `storytelling` |
| Develop an author, plan jumps or review a draft | `author`, `route`, `revision` respectively |
| Use dedicated scene tools, story chat or human-author feedback | `storytelling-pipeline` |
| Record agent or user memory | `memory` |
| Import, export or replay a construction, check engine status or call `life_modeling_context` | `construction-archive` |
| Use estimation tools or `life_world_model_build` | `estimation` |
| Create a world, roll and compare candidates or read trajectories | `legacy-world` |
| Explore branches of a forecast, use lenses or search for mechanisms | `forecasting`, `lenses`, `alien` respectively |

`MEANING_MODEL_SURFACE=full` offers the tools of `construction-archive`, `estimation`
and `legacy-world` together.

Name an external add-on by the absolute path of its module, as in
`MEANING_MODEL_ADDONS=storytelling,/absolute/path/my-addon.mjs`. The module
exports `register(server, service, { toolResult, z })`, and is loaded only when named.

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
stops the server with the reason.

Choose a **purpose** within the work: `observation`, `forecasting`,
`counterfactual`, `creative_story`, `source_reconstruction`, `person_reflection`,
`agent_memory`, `user_memory`, or `human_author_feedback`.
Purposes select evidence and authority guidance; they do not enable add-ons.
`sessionMode` describes first use, repeat work, a new domain, consequential work,
or continuation, rather than another modeling workflow.

1. Call `life_saved_work_list` with `{"limit": 1}` and check that
   `persistence.durableGraphRecords` is `true` for work you intend to keep.
   See [Keep and continue your work](#keep-and-continue-your-work).
2. Start with the `life_general_modeling_start` prompt for general work or
   `life_modeling_start` for other purposes.
3. For new work, register a model with `life_model_register`. To continue
   existing work, select a branch with `life_saved_work_list` and return to it
   with `life_understanding_read` in `reenter` mode. Reuse its access scopes.
4. Inspect `life_model_questions`, record decisions and revisions, then open the
   resulting exact revision with `life_model_viewer_open`.

## Memory and human-led feedback

All modes receive the shared recursive construction instructions: assess the
longer, enclosing processes, deepen where a useful question leads, discover and
revise categories, and keep the reasoning in linked, attributed Understanding
Nodes. Mode-specific guidance changes authority and purpose, not the grammar.

For **agent/user memory**, enable `memory` and begin with `life_memory_start`. Record and retrieve with `life_memory_record`
and `life_memory_query`; develop ongoing processes through the ordinary model
revision tools. Useful memories are captured within the chosen scope, without
approval for each entry. Persisting across restart requires `LIFE_SIM_STATE_FILE`.
See [the memory guide](../docs/MEMORY.md) for attribution, temporal context,
correction and scope boundaries.

For **human authorship**, choose purpose `human_author_feedback`, with the
`storytelling-pipeline` add-on enabled. `life_story_feedback` prepares a read-only task
from supplied text or an exact graph/root. The human writes and decides; the
LLM explains its feedback without taking over or rewriting unless asked. See
[the feedback guide](../docs/HUMAN_AUTHOR_FEEDBACK.md).

## Browser viewer

With version 0.6.6, ask the connected assistant to **“Open this model.”**
The core `life_model_viewer_open` tool accepts exactly one `modelHash` or
`graphHash`, optional `title`, `accessScopes`, and `mode` (`snapshot` or `live`).
It returns a local browser URL; the default is an immutable, read-only snapshot. The viewer is bundled with the MCP package;
it needs no separate download, web hosting, call transcript or storytelling add-on.

Use a graph hash to include its prose and construction record, or a model hash for
the model alone. The graph must be model-bound. This complete author view refuses
access unless all exported scoped records are accessible; it is not a filtered
model projection. Ask **“Keep the viewer following as we work”** while writing.
The assistant uses `mode: "live"` with `graphHash` to follow saved descendants,
including their bound model and prose, through guarded page refreshes. The viewer
retains the reading position, active view, record, time and camera; updates wait
while you interact or play. It stops at a fork or insufficient access instead of
choosing a branch or widening scopes. This follows saved revisions, not unfinished
tokens. Model-only and default links remain exact snapshots. See the
[live-view guide](viewer/README.md) for the refresh behavior. The browser
must be on the MCP server's computer, and links expire when that process stops or
when they fall outside its sixteen most recent snapshots.

To switch between models in the same viewer, ask **“Open these models together.”**
Pass the first selection as usual and the others in `additionalModels` (up to 15),
each with its own model or graph hash, title, and scopes. The **Model** selector
lists only this explicitly opened group. First visits keep the view and display
controls and fit the new model’s own time range. Returning to an exact snapshot
in the same tab restores its view, time, camera and record selection. Switching
models loads that snapshot; switching representations stays on the same page.

The original **Processes / Tree / Terrain** viewer is the main view for models
with recorded time positions. It uses dated Events when numeric paths are absent;
process curves appear only where the model supplies them. A model without declared
time positions remains inspectable in Graph mode without inventing a clock.

The search field on the toolbar (press **/**) finds any record by name, ID or
what it says: Events, processes and rows under the names the views show,
people, Cuts, notes with everything they store, and passages, in full. Every word must
match, ignoring case and accents. A result opens in the view you are in: at its
moment in a time view, selected in Graph, Structure and Space. In a time view an
Event opens across its own interval, and a time typed in the model's own clock
opens that stretch: `1914–1945`, `500 BCE`, `the 19th century` or `30,000 years
ago` in a calendar, plain numbers in any other unit. A referent, such as a place
or a person, keeps Processes and Tree to what the model binds to it or to the
referents its encapsulation Cuts contain, the Events containing those, and the
processes they own (address setting `about`); **Showing … ✕** shows everything
again. Terrain and the Chart draw every Event, so a referent picked there opens
in Tree; a time typed in the Chart opens that stretch on its own axis. The **−** and **+** beside **Time** zoom out and in around the playhead.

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

The optional **Structure** view expands declared Event containment, process
decomposition and conditional Cut answers. Shared nodes remain references and
answer weights remain local to each question. Use **Show it as** to switch among
Processes, Tree, Terrain, Chart, Graph, Structure and Space on the same page. **Chart** puts the whole
model on one time axis: the declared parts of one Event, its Events in rows by importance with their causal links, and a row for every
process it follows, each read at the moment under the pointer. **Open** on a row
makes that process the top of the rows, with the path to it above them (address
setting `within`), and a process that declares its parts add up to it
(`scale.aggregate: "sum"`) shows them stacked beneath its curve. The selected
record and time position remain available across these representations. **Coarse view**
returns to the broadest process overview; expose subprocesses with more detail.
**Recenter** (or Home outside text fields) fits the current representation.
**Documents & notes** is with the other top controls. **Hide controls** clears
the toolbar for exploration; **Show controls** restores it.

**Space** uses declared positions and units in one explicit reference frame at a
time. It distinguishes coarse home bases, workplaces, visits and presence from
selected scene layouts; a home base does not imply uninterrupted presence, and
sequence connectors do not assert travel routes or speeds. Unlocated periods stay
unplaced, while qualitative settings remain inspectable. Space shares the bottom
Play, time cursor and full-story reader. **Coarse view** stays in Space and returns
to its broad overview; the selected record and world-time cursor carry across
representation switches. A frame of latitude and longitude that spans a wide part
of the Earth opens on a globe you can turn and zoom into, down to about 600 m;
**Globe** and **Map** switch drawings (address setting `earth`). The globe has a
latitude and longitude grid and nothing else: no coastline, border or name is drawn
that the model does not declare. The other layouts do not represent physical
geography.

In the original viewer, the reading-position track follows document order, with
segment widths based on prose words. Click a part or use Previous/Next to highlight
its document node and linked Events without moving world time. **Read this part**
and **Read full story** open the complete selected manuscript. Linked date ranges
remain separate and may have gaps.

Optional **Document spans** show authored passage-boundary attachments using their
own UTF-8 byte coordinate. `life_document_project` resolves those positions from an
exact render after edits; missing or reversed endpoints remain unresolved. See
[document coordinates](../docs/NARRATIVE_UNDERSTANDING_GRAPH.md#document-coordinates-and-optional-spans).

When the model contains telling-process assessments, **Reading position → Story
processes** shows their phases, questions and exact passage evidence. These are
authored interpretations, not measured reader responses or a required dramatic
formula. Locate or read a passage without moving world time. Attachments follow
the text; changed passages or reading order are marked for review. The
[storytelling guide](../profiles/STORYTELLING_ADDON.md) explains how an LLM records
these optional qualitative processes through the existing authoring tools.

`@emergent-wisdom/meaning-model-mcp` is the stdio interface and control plane for the
authoritative Rust machine in the Meaning Model repository. It is not a second simulation
engine. A single long-lived `life-sim-engine --ndjson` process validates and
hashes typed models, owns accepted world heads and candidate lineage, performs
every transition and reroll, and commits one complete candidate atomically.
The Node layer supplies MCP schemas, quotas, opaque handles, bounded views,
annotations, and writer-planning policy. It never silently executes a
JavaScript simulation when Rust is unavailable.

The `life-sim-engine` binary, `LIFE_SIM_ENGINE_BIN` override,
`life_*` tools, `life-sim://` resource URIs, and serialized schema identifiers
retain their existing names for compatibility.

The built-in `north-harbor/12` and `north-harbor/48` profiles are conveniences,
not the product boundary. They are immutable precompiled Rust model definitions
whose extraction identity is checked in
[`resources/presets/SOURCE.json`](resources/presets/SOURCE.json). The former
JavaScript simulator is neither a runtime dependency nor part of this release.

## Optional expressiveness

Choose the processes, categories, relationships, and resolution that serve your
application. The supplied profiles are starting programs, not required world or
person categories. An AI modeler may develop a different vocabulary, use only a
single process, and leave unnecessary layers absent. The external model is for
use as well as retention: the modeler can compare explanations, propose
developments, and choose further questions using the process accounts it builds.

The invariant is that the smallest useful machine remains a set of typed
process values changing through time under declared laws. Everything else is
an optional articulation of that same machine. A caller may use no Meaning
Model records, no Decision profile, no causal-graph projection, no candidate
routing, and no writer or revision-diagnostic layer. Enabling one of those
layers does not create a second world, simulation engine, or source of canon:

- Meaning Model records add semantic identity, reference, and grounding;
- Story, Person, and Decision profiles compile reusable authoring conventions
  into ordinary processes, laws, edges, and claims;
- graph queries derive navigable views from the registered Rust model and a
  selected model, world, or candidate snapshot;
- narrative/understanding graphs optionally make story passages and explicit
  testimony canonical, snapshot-bound Rust records whose edges can address
  stable model objects and nested subpaths;
- candidate routing compares already rolled alternatives without accepting
  one;
- writer contracts constrain a projection of committed history; and
- story-revision diagnosis localizes a cited problem without changing any
  model, trajectory, or prose.

This permits progressive addition of detail without requiring every domain to
pay for every representational layer.

### Choose a starter deliberately

- **Structural starters** load identities, Events, and optional detail without
  inventing semantic scores. The person starter's explicit `lifecycle` level
  creates only a person and life Event; `processes` adds the Book's nine
  concurrent life processes. Omitting the level retains that existing
  `processes` default. These processes can overlap and are not a single Cut.
- **Experimental behaviour models** add substantive assumptions. The `story`
  profile includes authored tension/coherence/progress values and a progress
  law, even at its minimal tier. The `decision` profile uses authored motives
  and deliberative/habitual/impulsive weights; options are independent unless
  another law makes them exclusive. They are examples to inspect and test,
  not neutral defaults or validated theories of people.
- **Direct modeling** uses the same ordinary model forms without compiling a
  profile. You may also adapt a compiled model before registration, or submit
  a complete explicit successor after registration. Template parameter fields
  do not limit the vocabulary of models authored this way.

Choose and document the template's meanings and laws before using its numbers.
Revise the vocabulary when a different account explains or predicts better;
preserve earlier versions rather than silently relabeling their values. The
[application guide](../docs/examples/APPLICATION-CATEGORIES.md) demonstrates
that workflow and distinguishes model revision from applying it to a live world.

## Tools

### Modeling entry

The server exposes the canonical Meaning Model paper source at
[`paper/meaning-model.tex`](../paper/meaning-model.tex) and the frozen Life
Simulation companion paper source at
[`docs/companions/life-simulation/life-simulation.tex`](../docs/companions/life-simulation/life-simulation.tex)
as optional reference resources, alongside the operational
[`MODELING_PROTOCOL.md`](../docs/MODELING_PROTOCOL.md), Story and Person profiles,
the Decision compilation convention, the optional
[`Narrative Understanding Graph`](../docs/NARRATIVE_UNDERSTANDING_GRAPH.md)
protocol, and checked examples.
With `construction-archive`, `life_modeling_context` returns their SHA-256 digests and
an operational entry for creative story, source reconstruction,
person-reflection, observation, forecasting, counterfactual work, memory, and
human-author feedback. The
`life_modeling_start` MCP prompt provides the same entry point.

The Life Simulation snapshot is bound to its source file digests in
[`SOURCE.json`](../docs/companions/life-simulation/SOURCE.json); its canonical
manuscript remains in the separate Life Simulation repository. Run
`node scripts/verify-resources.mjs` from the Meaning Model repository root to
check the companion snapshot, precompiled presets, and resource availability.

Results do not repeat what this server already sent. A write result sends the standing
questions, the scope note and the guidance in full once, then points to them and says how
far back the full text was sent; the full text goes out again after four pointers and after
a read that starts the work over, and `life_context_reset` returns it at any time. The
importance report keeps the scales a call touched in full and the others as counts.

A write replies in short form: every count, the report's first two directions whole (where
the pass stands, and what the new values show), every contradiction, and three of the open
questions. Nothing is dropped from the model, and `life_model_questions` returns the whole
report and every question at any time. `MEANING_MODEL_REPLIES=full` restores the long
replies, and `MEANING_MODEL_LEAN_RESULTS=off` restores complete results.

Every fresh agent, including a delegated agent, begins with
`life-sim://guide/start-here` (what the tool is for and how to work in it) and the
process breakdown. Its first writes can be the seed in `life_modeling_context`'s
`firstWrite` and a rough model of the whole through `life_values_record`,
`life_series_record` and `life_carve_record`. Before it writes records by hand,
assesses a model or goes deeper, it reads the complete grammar at
`life-sim://protocol/grammar`, the operational protocol, the purpose-specific guide
or profile, and a relevant worked example. These explain the construction method and the
contracts needed to use the tools. `life_modeling_read` serves these resources
to clients that expose only tools; follow its pages to the end, or read a guide by
sections (`section: "contents"` lists its headings). Reuse unchanged
guidance while its contents remain in context. Full research papers are optional;
the grammar remains required guidance for profile compilation and the alien add-on. The former
`MEANING_MODEL_READING` setting is no longer needed. Papers remain available for
the arguments, evidence and broader research program. Resource digests identify
content; neither reading a resource nor passing validation proves understanding
or model quality.

The protocol deliberately does not hardcode an interview. The intelligent
agent selects questions and interpretations; the server preserves model,
claim, viewpoint, revision, candidate, and persistence boundaries. Sampled
values can be submitted as data-only provisional claims. A generating function
requires a separately reviewed complete successor model and explicit
registration.

The model tools expose immutable typed profiles:

- `life_profile_compile` asks Rust to compile one or more optional Story,
  Person, Decision, `concept_scaffold`,
  `change_arc_scaffold`, `person_scaffold`, `thing_scaffold`, or
  `relationship_scaffold` authoring profiles
  into one ordinary complete revision-0
  `ModelDefinition`. It is read-only: the returned model is neither registered
  nor persisted until a caller separately invokes `life_model_register`.
  Person compilation preserves one shared evidence history, one external
  description, one or more candidate actor-local views, and one self-reported
  view; none may claim access to latent operative truth.
  `person_scaffold` is the simpler construction template. Level `lifecycle`
  loads only one Thing and its complete coarse life Event. Level `processes`
  also loads the nine concurrent `IS` process addresses and, when requested,
  a health-condition Cut beneath `body`. The process addresses carry no
  default semantic numbers; a separately named Cut must supply a comparison
  question and unit. WHAT, HOW, FEELS, periods, episodes, and scenes remain
  unopened.
  `thing_scaffold` loads any other Thing and its lifecycle;
  `relationship_scaffold` loads one joint Event between two Things;
  `concept_scaffold` loads a shallow definition; and `change_arc_scaffold`
  loads an invention or paradigm shift with optional anticipation, focal
  change, and adaptation Events. These are structural and unweighted by
  default.
  Decision compilation turns authored wants, fears or drives, perceived
  options, habits, impulses, and deliberative weights into explicit attraction,
  avoidance, commitment, feedback, and occurrence state. It remains optional
  and hypothetical. Options are independent by default, so mutual exclusion or
  winner selection must be supplied as an additional ordinary law when the
  domain requires it.
- `life_model_validate` validates and hashes a complete model without storing
  it.
- `life_model_register` validates and stores a complete revision-0 model, given
  inline (`model`) or in a local JSON file (`sourcePath`) for a model larger than
  one message holds (clients cap a message at about 10 MiB).
- `life_model_inspect` accepts [read-only integrity checks](#checking-a-saved-model). By default it returns a model summary and, when requested, its
  complete definition. Whatever fits in one result comes back whole. A
  definition that does not fit with its summary is written whole to a local
  file that `definitionFile` names, and a summary too large on its own lists the
  first ids of each list, with `listsCut` counting them all and the whole
  summary in the file `listsComplete` names.
  It also looks things up without reading the model whole: `ids` returns exact
  records as the model stores them, with what each refers to and what refers to
  it; `text` searches every record by words, one line per match; `from` and `to`
  keep the records of a span of time; `collections` lists one kind of record;
  `series` reads a series of readings whole (question, answers, every reading
  and the gaps, with withdrawn readings listed apart), or lists them all when
  empty.
- `life_model_export` writes a snapshot of one stored model revision, its
  complete definition, to a new local JSON file (never over an existing one). It
  first checks that the file's text validates to the model's hash, and writes
  nothing if not. `life_model_register` reads the file of a revision-0 model back
  with `sourcePath` and refuses a later revision; a model's history, with its
  graph, moves through `life_construction_export` and `life_construction_import`.
  A model may be up to 128 MiB; a revision of one that large takes about 15 s,
  and a model of a few megabytes under a second.
- `life_model_revise` stores a complete hash-linked successor revision. Adding
  a dimension or law is an atomic schema revision, never an in-place patch. Its
  `worldAdoption` names changes a world on the parent revision cannot adopt,
  and `requireWorldAdoptable` refuses such a revision before storing it.
- `life_values_record` records the dated states of processes straight into the
  model as value series, one per process and holder: values with a unit,
  readings on a defined scale with anchors, or defined states (a process's own
  set or a go-to set: phase, intensity, direction, presence). One call takes many
  processes, can open new ones under a parent, and files an existing process
  that has no parent under one; recording a time again
  replaces its value while the revision history keeps the earlier one. The result
  points to the next steps down the tree of processes and the tree of time:
  contradictions, processes with no state, many processes with nothing above
  them, processes never divided, processes with no value across stretches
  where the model's own Events happen, and a time schedule dividing the span
  coarse to fine, with the boundaries each process still lacks.
- `life_values_query` reads dated values without reading the whole model: a
  directory of the model's measures (how many values each holds and over what
  span), or the points of chosen processes over a stretch of time, each exactly
  as stored (a number with its band, or a named state, with its tag and note).
  A long series is thinned only to `maxPoints`, keeping the first and last, then
  a number's lowest and highest or every change of a state, and the result says
  what it left out.
- `life_importance_record` records how much Events matter, and to whom: scales
  for an audience (a world's inhabitants, or those who follow one category,
  optionally naming its Concept), with levels from the most important down and
  an anchor for each (preset `rarity`), and one level per Event, scale and
  holder; judging again replaces it while the revision history keeps the
  earlier one. The result counts each level and points to Events without one.
  The viewer keeps to a scale's top levels (`importance`, `importanceTop`).
- `life_meaning_query` pages authored records from an optional Meaning Model
  layer without returning the full model: by collection and exact id, by words
  (`text`) and by time (`from`/`to`; an interval is half-open, so one that ends at
  `from` is left out). `fields: "summary"` gives one line per record, to scan many
  and read the ones needed in full.
- `life_world_refine_genesis` applies an already registered direct-next
  revision to one untouched genesis world, but only when the revision preserves
  every existing model record and makes at most monotonic authored additions.
- `life_world_revise` applies a registered direct-next model at an exact accepted
  world hash, including after history has begun. `refine` preserves prior commitments;
  `revise` permits explicit compatible changes. Both retain an immutable receipt,
  require a reason and provenance, and require current values for new processes.
  The result's `claimConsistency` names claims that disagree with the revised
  state and new processes with no claim, because a revision writes no claims.
- `life_world_revision_inspect` reads that receipt by hash, with explicit state
  projection. Empty requested observables return no state values.

### Construction record

The model and its graph are the modeler's understanding; these tools keep what is
done and why where a later agent can read it.

- `life_understanding_record` records choices, ideas, predictions, questions, voice
  decisions and reasons as Understanding Nodes held by a named holder, each linked to
  the model records (`event:`, `cut:`, `process:` and the other kinds) or nodes it
  concerns, and stamped with the model revision it was written against.
- `life_review_record` records a review under its actual reviewer, with what it was
  given, its independence, the exact revision and text hash it read, and its findings.
- `life_model_outline` reads the present state as an outline: description coverage,
  the Event tree with descriptions and Cuts, processes, concepts and understanding
  roots, with linked notes at a chosen depth. `detail: "skeleton"` gives the whole
  shape (ids, times, names and counts) in little room. A read narrowed to one Event
  (`focusEventId`) starts with where it sits: the path down from the top, the Events
  beside it and the top of the tree. An outline longer than `maxChars` (45,000 by
  default, under the size at which clients save a result to a file) is cut, and the
  cut names the sections it left out.
- `life_context_reset` is for an agent whose context was compacted or summarized,
  or that is unsure what it still holds: it returns the standing questions, the
  scope note and the guidance in full, with what to read again to see the work
  whole.
- `life_construction_replay` replays the graph and model revisions from the first,
  each step with its reasons, changes and notes, at outline, reasoning or full level.
- `life_construction_export` writes the whole construction as a portable history, and
  `life_construction_import` rebuilds it on another engine with the same hashes.
- `life_model_register` and `life_model_revise` report `descriptionCoverage`: Events
  that carry a Cut without a description. `requireDescribedNumbers` refuses them.

### Lenses and review after a revision

Lenses are reusable, attributed questions about records, available in every
workflow. `life_lens_define` stores or versions a lens in the understanding graph;
`life_lens_place` creates its holder's reading Events and can move existing
reading Cuts there without changing their weights. A reading is about its target,
not automatically a fact of that target. `life_lens_questions` reports unanswered
or stale readings, changes across records and useful openings. Estimate answers
on the reading Events with `life_estimate_cut_shares`. Built-in templates such as
fear/love are optional: explicit `lensIds` selection lasts for one call, while a
graph-defined lens persists.

After text or lens changes, `life_lens_reread` reassesses eligible stale readings
through the configured estimator and applies them in one model revision. Optional
repeated samples report variability; a changed estimate is not proof that the
world changed. Without an estimator, inspect the questions and supply reviewed
answers through `life_estimate_cut_shares`. Rebind the graph to the resulting model
revision, either explicitly or with the tool's `rebind` option.

`life_revision_check` compares two model revisions using a scoped graph. It lists
changed Events and normalized Cuts, conditioned Cuts, affected draws, stale text readings,
Cuts whose Event is about a changed Event (until a recorded read covers the
change), directly related later Events, passages with `renders` dependencies and
anchored notes. A Cut may record the Events or the life account it read; those
reads are compared on every check. Telling phases whose reviewed passages or
reading order changed are listed on every check until they are renewed, since
they depend on the text rather than on the models compared. It also identifies
passages lacking Event grounding or a current no-link reason. It does not repair them or verify prose meaning, complete dependency
coverage or character knowledge. Concept definition or withdrawal changes,
abstract-Cut changes and relation changes are not compared; inspect their linked
notes and other dependents manually. Its spatial change detection currently covers
Event `region`/`substrate` edits, not coordinate-process or location-binding changes;
review their dependent passages and notes explicitly. This is distinct from the
[story-revision diagnosis](#optional-story-revision-diagnosis), which organizes
caller-supplied evidence about the layer needing repair.

## Optional Meaning Model layer

A model may opt in with a nested
`meaning_model: { schema: "life-sim-rust-meaning-model/v1", ... }` block. Models
without that block keep their existing representation and behavior. The block
stores seventeen collections within the bounded nested layer: `concepts`,
`abstract_relations`, `abstract_cuts`, `referents`, `encapsulation_cuts`,
`events`, `event_relations`, `event_referent_bindings`, `physical_cuts`,
`realizations`, `importance_scales`, `event_importance`, `cause_questions`,
`cause_assessments`, `normalized_cuts`, `context_roots`, and
`temporal_cut_recompositions`. The last three provide sibling-relative weights
with explicit remainder, typed perspective roots, and opt-in duration-weighted
recomposition contracts. Complete partitions must reproduce their parent Cut;
partial partitions must leave a feasible nonnegative residual. Referents give bounded entities stable authored identities,
encapsulation cuts record their optional parent/child organization, and event-referent bindings
record optional typed participation by targeting either a semantic event or an
executable state-bearing process. None of those collections is a prerequisite
for ordinary event/process modeling. Physical cuts distinguish parallel from
sequential decomposition, and realization records retain the `define` versus
`describe` purpose, role bindings, parameters, degree, uncertainty,
  provenance, viewpoint, and optional authority. Write a whole number beyond 2^53 in
`parameters`, such as the id of a post, as text: numbers are read as 64-bit floats,
and its last digits would change. Events refer to the existing
process ids; their records add explicit boundaries, optional intervals,
observation-process membership, participants, substrate, and region. Processes
and laws remain the one physical execution substrate.

Event relations are read-only authored causal claims between declared events.
They use `causes`, `enables`, `prevents`, `constrains`, or an explicitly
described `other` kind and retain uncertainty, provenance, and optional
authority. They neither prove causal chronology nor create executable laws.
A `realizes_forecast` relation links a direction Cut's parent event to the
continuation that was built; its `forecast_answer` names the Cut and the
realized answer key, remainder included, and each Cut has at most one.
`life_events_record` writes it from `realizes: { cut, answer }` on the Event that
carries out the drawn answer.
The collection is omitted by Rust when empty, preserving pre-extension model
hashes when no event relations are supplied.

`life_meaning_query` is a read-only projection over the complete definition
returned by the Rust model store. It supports exact-id filtering and stable
offset pagination because a `modelHash` names an immutable revision. A page is
limited to 250 definitions and 512 KiB of encoded definition data; at most 256
ids and 2,000,000 total Meaning Model records are accepted by this MCP control
plane. The response reports whether the layer is enabled, per-collection
counts, truncation, and the next offset. It preserves Rust-stored canonical
collection order and the meaningful child-event order of sequential cuts.

The query surface exposes static administrative semantic data. It does not
infer realization or referent links, expand or aggregate cuts, discover
concepts, or execute or apply any Meaning Model collection in Node. The
separate `life_world_refine_genesis` tool exposes one deliberately narrow Rust
lifecycle operation: an authored successor revision may replace a world only
at version 0, time 0, with no accepted lineage, and only when every old process,
edge, law, initial claim, and Meaning Model record remains exact. The target
must already be registered and directly linked to the current revision. This
is not automatic discovery, adaptive cut opening, or migration after history
has begun.

For explicit post-history authoring, use `life_world_revise` instead. The model
identity, time unit, and existing process shapes/units must remain compatible.
Refinement preserves existing state and records, allowing new detail and a
compatible partial temporal partition to be completed. Revision may change
existing values or descriptions explicitly; neither mode resets the world to
the new model's genesis. Old candidates cannot commit against the revised head,
and existing narrative graphs remain bound to their old snapshots. Portable
project/checkpoint exports and accepted-history training exports spanning a
world revision currently return `unsupported_history`; SQLite persistence and
continued world construction are supported. See the
[progressive authoring example](../examples/progressive-authoring/README.md).

## Provider-neutral estimation exchange

Four tools let an intelligent AI estimate state or propose a richer model
without becoming a second simulation authority:

- `life_estimation_request_create` freezes an immutable request against one
  model hash, model revision, accepted world-head hash/version/time, evidence
  cutoff, and Rust-enforced coordinate projection. It distinguishes
  `assimilate`, `estimate`, `predict`, `infer`, `counterfactual`, and `simulate`,
  and keeps `reality` separate from `creative` intent.
- `life_estimation_response_submit` requires exactly one `known`, `unknown`, or
  `unmodeled` disposition for every coordinate. A known result requires one
  typed provisional Rust claim with uncertainty, evidence kind and cutoff,
  provenance, holder, authority, and access scopes. Outputs additionally say
  whether they are `observed`, `estimated`, `simulated`, or `derived` and carry
  the exact time of the value. A data-only response does not need to invent a
  successor model revision.
- `life_estimation_proposal_inspect` reads the resulting immutable proposal and
  can administratively return its complete proposed model when the proposal
  contains one.
- `life_estimation_proposal_review` records an explicit review and rejects
  approval when the bound world head is stale. For proposals containing a
  model, it revalidates that model in Rust and names `life_model_revise` as a
  separate explicit registration step. A data-only proposal has no model
  registration step. If the approved response contains observed outputs, the
  review also returns an exact Rust observation query fragment; it does not
  execute that fragment.

The response may contain only provisional claims, or it may additionally
propose explicitly declared additions, replacements, or removals in any
Meaning Model collection. When `semanticChanges` is empty, `proposedModel` and
`proposalReason` may be omitted. A nonempty `semanticChanges` list requires
both: every change must exactly match the complete successor
`ModelDefinition`, and undeclared semantic changes are rejected. That proposed
model must be the next hash-linked revision, preserve model identity, time
unit, and genesis claims, and pass Rust's `validate_model`. A supplied model is
not accepted without a reason. Submission and review never call
`register_model`, `revise_model`, or a world transition.

Observed or reported accepted-head claims are never silently overwritten. A
conflicting provisional claim must name every stronger conflict explicitly;
both remain visible and the response records `overwritePerformed: false`.
Reality requests reject fictional evidence types and every evidence cutoff must
be no later than the request cutoff. A cutoff before the accepted-head time is
rejected because Rust does not retain a historical state-and-evidence
projection for this exchange. Operations other than `assimilate` use the
accepted-head cutoff. `assimilate` may declare later external evidence, but its
Rust projection remains the explicitly bound accepted head; the external
evidence must therefore be present in the bounded request context or provider
input rather than silently borrowed from a later world projection.

An AI may return a time-stamped output for a process whose `update_mode` is
`observed` without inventing a transition law. Rust now accepts such values as
typed `ModelTransitionSpec.observations`: each value must have observation or
report evidence, exact process type, unit and scopes, and a strictly positive
forward offset from the frozen parent. On approval, MCP maps every observed
claim into that exact provider-neutral fragment with
`offset = valueTime - acceptedHeadTime`.

The caller still chooses `delta_time`, `step_size`, path retention, seed, and
request id. The chosen numerical grid must make every observation offset an
exact reachable step boundary. The caller then invokes `life_candidate_roll`,
inspects the resulting pending candidate, and separately invokes
`life_candidate_accept`. Only acceptance makes the values canonical. The
accepted candidate carries observed state, claims, marks, path, and lineage;
Rust state-file mode makes the accepted world durable. Submission and review
perform none of those mutations.

This forward transition is not a zero-time or historical append API. An
observed value at or before the accepted-head time remains a valid provisional
record but produces a blocked materialization plan, because excluding it from a
partial query would silently change the approved proposal. Estimation requests,
proposals, reviews, and their raw values remain bounded process-local
control-plane records until a returned forward plan is explicitly rolled and
committed.

The state-machine tools are listed below. The default core has five of them:
`life_narrative_edit`, `life_narrative_render`, `life_document_import`,
`life_narrative_rebind` and `life_direction_draw`. The add-on `legacy-world`
brings the world, view, graph, candidate and trajectory tools; `estimation`
brings `life_narrative_alignment_audit`, `life_estimate_cut_shares` and
`life_model_ingest`; `construction-archive` brings `life_engine_status` and the
remaining narrative tools.

- `life_engine_status`
- `life_world_create`
- `life_world_refine_genesis`
- `life_world_inspect`
- `life_view_query`
- `life_graph_query`
- `life_narrative_register`
- `life_narrative_revise`
- `life_narrative_batch`
- `life_narrative_edit`
- `life_narrative_query`
- `life_narrative_render`
- `life_document_import`
- `life_narrative_training_export`
- `life_narrative_rebind`
- `life_narrative_alignment_audit`
- `life_direction_draw`
- `life_estimate_cut_shares`
- `life_model_ingest`
- `life_candidate_roll`
- `life_candidate_reroll`
- `life_candidate_reject`
- `life_candidate_observe`
- `life_candidate_compare`
- `life_trajectory_query`
- `life_trajectory_summarize`
- `life_candidate_annotate`
- `life_candidate_accept`

`roll` creates a complete pending Rust candidate without changing the accepted
world. `reroll` replaces that whole roll from the same frozen parent and fixed
query, increments `roll_index`, and marks the source superseded. Use two
independent rolls when both alternatives must remain pending. Superseded and
rejected candidates remain inspectable, but only a pending candidate can be
committed. `accept` delegates the compare-and-swap and whole-head replacement
to Rust; pending siblings from the same parent become superseded.

`life_view_query` asks Rust for an explicit world or candidate projection.
Requested process ids are checked against their model-declared access scopes;
an empty observable list returns metadata and no state. The supplied scopes are
an access context, not authentication. A production host must derive them from
an authenticated principal rather than accepting arbitrary caller assertions.
Global candidate/world hashes and aggregate activity counts remain visible.
`life_model_inspect` is an administrative surface that can return complete
definitions and initial values, and `life_meaning_query` is an administrative
semantic-data surface that can return definitions, provenance, authority, and
viewpoints. It does not execute those records. The current view mechanism is
therefore value projection, not a complete confidentiality or traffic-analysis
boundary.

`life_graph_query` is a separate read-only navigation surface over the causal
factor graph derived by Rust. It does not add graph state to Node and is not a
replacement for the optional Meaning Model collections. Process and law nodes
are connected by expression-derived `reads`, direct `writes`, occurrence
`activates`, authored `decomposition`, and declared-dependency edges. A source
is exactly one immutable model revision, accepted world head, or complete
candidate. Three modes support resolution-aware use:

- `skeleton` returns whole-graph counts, edge-kind counts, decomposition roots,
  and high-degree hubs without returning node or edge payloads;
- `neighborhood` traverses from a process or law in the requested direction and
  depth, then includes every edge incident to the selected core and both of its
  endpoints so the crossing boundary is explicit; and
- `full` returns every scope-visible process and law node and edge, including
  complete process metadata and executable law definitions.

In `full` and `neighborhood` mode, values are omitted unless `includeValues` is
requested. A candidate source can also expose bounded occurrence marks on its
law nodes. All modes return a `snapshotHash`; passing it back as
`expectedSnapshotHash` rejects a view if the source snapshot changed between
queries. Scope filtering removes inaccessible processes and any law or edge
that would expose them. As with `life_view_query`, supplied scopes are caller
context rather than authentication, and “full” means full within that context.

The `life_narrative_*` tools expose an optional graph-native artifact
owned and persisted by the same Rust session. The default core has
`life_narrative_edit`, `life_narrative_render`, `life_narrative_save` and
`life_narrative_rebind`; `construction-archive` adds the others, and
`estimation` adds `life_narrative_alignment_audit`. Register and revise accept a
complete graph. `life_narrative_batch` accepts one or many additive roots,
nodes, and edges and lets Rust construct the complete immutable successor. On
a nonempty graph, every newly added node component must bridge in the same
transaction to an existing node or stable anchor. A one-node batch is valid
when it includes such an edge; the first declared root is the only standalone
bootstrap. Rust validates references, structural order, acyclicity, scopes,
revision lineage, object anchors, nested RFC 6901 paths, and connectivity
before storing anything atomically.

`life_narrative_edit` is a shared editing surface available without the
storytelling add-on. Supply `requestId`, an exact `graphHash`, `accessScopes`,
`reason`, and an ordered `operations` list to split or merge text leaves, move
a subtree, reorder all children of a parent, or replace text with an exact
`expectedText` guard. It reads the complete graph and submits one atomic
successor through the existing Rust revision operation, preserving untouched
records and the source binding. An incomplete scoped view is refused. Splits
preserve the exact joined text and keep the original node as a current parent
container. Children can later be split again. Links stay on the parent by default;
explicit link assignments can copy them to selected children or move them with
`keepOriginal: false`. Merges retain source nodes as history. Choose useful independently changeable units, without a required
subdivision count or word quota.

Edits do not automatically reinterpret semantic links or update earlier
reviews. Inspect changed meaning and evidence, render the new result, and
refresh affected reviews after content or order changes. The receipt identifies
changed records and affected reviews. Complete revision and additive batch
tools come with `construction-archive`. See the
[local graph editing contract](../docs/NARRATIVE_UNDERSTANDING_GRAPH.md#local-graph-editing)
for operation fields and topology restrictions.

Read operations remain granular. `life_narrative_query` returns a full graph,
skeleton, or bounded neighborhood. `life_narrative_render` projects ordered
prose from the canonical story nodes with contributing hashes.
`life_narrative_training_export` returns deterministic records binding exact
text to an exact model/world/candidate snapshot and any explicitly linked
process values. These are single-snapshot alignments; causal chronological use
still requires cutoff-safe snapshots or a downstream mask. Export does not
train a model. Externalized reflections are authored
testimony, never hidden chain-of-thought; they require a holder and scope and
cannot render into the story. The scopes are projection labels rather than
authenticated confidentiality.

`observe`, `compare`, and `trajectory_query` work only over the projection Rust
retained for the candidate's original query; they cannot recover hidden fields
in JavaScript. `life_trajectory_summarize` delegates bounded subinterval
statistics to Rust and binds the result to the candidate, canonical trajectory,
retained path, and summary query hashes. It requires a full or decimated path;
for decimated retention it summarizes that coarser piecewise-linear curve and
does not claim knowledge of discarded samples. `annotate` writes only to an MCP-owned evaluation ledger and
cannot mutate canon. `life_candidate_roll` retains the convenient North Harbor
arguments and also accepts a complete Rust `life-sim-rust-model-query/v1` for
generic support, resolution, access, intervention, observable, direction, and
precedence metadata.

Every mutating tool binds its `requestId` to a SHA-256 hash of a canonicalized
payload. An exact retry returns the original receipt, including the bound hash;
reusing that id with different arguments is rejected. In-flight identical
retries also share one operation rather than creating duplicate state. These
receipts live only in the Node process. A timeout after a durable Rust mutation
or an MCP restart can therefore leave the caller to reconcile by inspecting
lineage; cross-restart exactly-once delivery is not claimed.

`reroll`, `reject`, and `accept` are marked destructive in MCP metadata because
they irreversibly change candidate status; `accept` also advances canon and
supersedes siblings. Rust independently preserves committed status under
deterministic retries and refuses stale-parent commits.

## Optional candidate routing

`life_candidate_route` is a read-only Director aid for two or more pending
candidates produced from the same model, frozen parent, interval, and dynamics.
It reads only the scope-checked scalar projections named by the caller, which
declares endpoint or interval-change terms, a `maximize`, `minimize`, or
`target` preference, and explicit positive weights. The tool returns a
deterministic ranking and the contribution of every term.
Change terms require a retained path containing the interval start; an
endpoint-only candidate can still be routed by its endpoint but not by change.

The route can use authored wants, fears, relationships, finances, or any other
declared scalar actor/world state; it does not require a Decision profile. It
does not claim to discover an actor's true utility, choose an in-world action,
mutate a candidate, or accept its recommendation into canon. Acceptance remains
the separate consequential `life_candidate_accept` operation.

## Writer constraint negotiation

Two post-acceptance control-plane tools help an intelligent writer decide how
to use state without pretending that every coordinate belongs in prose. The
entire writer layer is optional:

- `life_writer_contract_create` classifies up to 100 scalar fields as `hard`,
  `soft`, `optional`, or `renegotiable`. Its source must be a Rust-committed
  candidate whose retained path includes the interval start. With `graph: null`
  it returns the original field-only v1 contract. Supplying `graph` returns a
  v2 contract containing a compact whole-graph skeleton, one value-bearing
  causal neighborhood focused on a requested field, the complete crossing
  boundary, a shared Rust snapshot hash, and an exact `life_graph_query` route
  back to the full graph.
- `life_writer_plan_evaluate` requires exactly one disposition per field:
  `explicit_dramatization`, `implicit_adherence`, `omit_surface_prose`,
  `conflict_detected`, or `request_profile_revision`.

A causally relevant hard field may only be explicitly dramatized or implicitly
obeyed. A conflict blocks rendering. A profile-revision request is valid only
for a renegotiable field and returns a `revise-model-and-rerun-from-source-parent`
request; it never edits the accepted candidate. Every plan includes the five
remediation classes:

- bad wording: rerender the same canon;
- excessive state: hide redundant soft fields;
- implausible dynamics: revise the profile and rerun;
- an uninteresting random future: wholly reroll from the same frozen parent;
- conflict with accepted history: fork before the conflict and resimulate.

This negotiates structured intent. It does not yet read finished prose and
prove that every sentence adheres to the plan.

## Optional story-revision diagnosis

`life_story_revision_diagnose` accepts cited reader or mechanical observations,
caller-supplied hashes identifying the model, cut, trajectory, writer packet,
and story, and an explicit adequacy finding for each layer. It tests the layers
in foundational order—model, cut, trajectory, then rendering—and recommends
the smallest supported repair. An unresolved earlier layer yields
`undetermined` rather than allowing a convenient later-layer rewrite to hide
the uncertainty.

This is an evidence-organizing diagnostic, not an automatic critic. It neither
inspects canon by itself nor establishes that supplied findings are true. It
does not score literary quality, rewrite prose, revise a model, reroll a
trajectory, or mutate accepted history.

## Optional external estimator

The optional estimator supplies bounded judgments; the LLM frames and reviews
them. Set `MEANING_MODEL_ESTIMATOR=typesafe` with `TYPESAFE_API_KEY`
(optionally `TYPESAFE_MODEL`, default `jev-latest`) to have TypeSafe's Jev score the
questions. Configured calls send their supplied evidence and questions to that
service. The setting serves Cut estimation, situation ingestion, alignment audits,
initial builder estimates, process estimation, lens rereading and the alien
add-on's decision checks. Without it, question-producing tools return tasks or
accept supplied answers; automated lens rereading requires a configured estimator.
Model validation, storage and candidate acceptance remain separate operations.

`life_estimate_cut_shares` takes one comparison question, its answer keys with
meanings, and targets: free-text situations, or event IDs in a bound model whose
boundary and description supply the situation text. Each target returns a normalized
Cut proposal, the estimator's distribution over the answers plus an automatic
`remainder`, with provenance naming the estimator and its confidence. With `apply`
and a `requestId` the tool registers the Cuts as one complete immutable model revision
itself, under their parent events; `rebind` moves a model-bound story graph to that
revision in the same call; `distributions` lets you place your own numbers without an
estimator. Proposals are AI inference, not canon: a large remainder usually means a
missing answer category.

`life_model_ingest` adds situations to an existing model, identified by `modelHash`;
use `life_world_model_build` for compact initial construction. You write the event's
boundary and description once, list the questions to ask about it, and optionally add
notes; the tool creates the events under their declared parent, asks every question
for every event, writes the distributions as Cuts, registers the revision, rebinds the
bound graph, and stores the notes as Understanding Nodes anchored to the events. It also
records each question's answer meanings and the exact situation text judged, and a
question with `conditionedOn` divides only one answer of another question's Cut. Text
is yours; weights are the estimator's; both carry provenance and can be revised.

`life_narrative_rebind` rebinds a model-bound narrative graph to a successor model as
one complete graph revision. It refuses partial projections and unrelated models, keeps
every node including historical assessments, and drops only edges anchored to
predecessor model hashes. Record fresh depth assessments afterwards.

`life_narrative_alignment_audit` renders a prose unit from an exact graph revision and
audits it against the graph's records, per passage and as a whole. Questions are
generated mechanically from each record (narrated? contradicted?) and from declared
withheld nodes (leaked to the viewpoint or reader?), plus one advisory holistic
question. Passage-level flags at or above 0.5 are the actionable signal; whole-unit
scores arbitrate proposals and reported speech, which score high at passage scope.

`life_direction_draw` draws one answer from a registered model's normalized Cut, usually a
direction Cut over mutually exclusive continuations, with a caller-supplied seed. The server
computes the draw (the first 32 bits of SHA-256 of the seed, divided by 2^32, against the
answers' cumulative weights in model order), so anyone can recompute it. With `record`, the
draw is stored in a graph bound to that model; an earlier draw over the same Cut is reported
and linked, so a second draw shows up as a reroll. A drawn remainder asks for a new admissible
continuation, never a renormalization of the named answers.
List `knowledgeStateNodeIds` for records phrased as transient knowledge states so they
are checked only for narration and leaks. With `record` the tool stores the scores and
flags itself as a derived-diagnostic metadata node under the document root. The audit
is advisory and does not verify meaning or literary quality; resolve flags by revising
prose, revising a record with justification, or recording an ambiguity.

## Opt-in storytelling add-on

The narrative graph is the authoritative authoring record. Create the model
and graph before developing story material; store candidates, seed draws and
alternatives, drafts, assessments, selections, local revisions, and disclosure
plans through the tool. Files and PDFs are exports of graph content, not a
parallel manuscript or model. Use `life_story_author_record` for authoring
material and concise Understanding Nodes. Numerical exploration and revision
persist their results directly; neither accepts them as world facts.

Start the server with `MEANING_MODEL_ADDONS=storytelling-pipeline` to enable the
bundled tools, the `life-sim://addon/storytelling` resource, and the
`life_story_scene_start`, `life_story_structure_explore`,
`life_story_purpose_review`, `life_story_deepen`, `life_story_feedback` and
`life_story_chat_start` prompts:

- `life_story_author_record` saves candidates, drafts, context, and scoped
  Understanding Nodes for assessments, selection, revision and disclosure,
  with typed links and an authoring clock separate from story time.
- `life_story_structure_explore` prepares a task for the calling LLM to use an
  ordinary word's meanings and relationships to suggest alternative events,
  characters, relationships, or storylines, or its sounds and associations to
  develop fitting names. For fantasy or science fiction, `targetKind: "world_law"`
  with the realism level the user chose draws an uncommon word and asks for
  candidate laws of the world grown from it. The LLM records its seed task and alternatives with `life_story_author_record`; suggestions remain unaccepted.
- `life_story_trajectory_explore` samples bounded numerical candidate points
  for events or whole lives on caller-defined axes. It preserves explicit
  fixed values and allocation totals. Randomness and candidate count are
  separate controls; candidates remain unaccepted creative hypotheses.
- `life_story_trajectory_revise` changes selected candidate values with reasons
  and a parent hash. It preserves unlisted and fixed values and checks bounds
  and allocation totals, allowing local repair of a promising character or event.
- `life_story_life_trends` validates and stores the principal cast's overall
  life trends in the narrative graph. Each character needs at least three
  ordered coarse life phases, two chosen dimensions carried across every
  phase, explanations for adjacent developments, and an open or planned future.
  The calling LLM must construct or reuse this model automatically before
  drafting, without asking the user to fill in the dossier.
- `life_story_model_depth_review` prepares the actual bound model, stored story
  focus, life dossier, and selected context for the LLM to judge whether they
  explain the story's consequential choices and outcomes.
- `life_story_model_depth_record` validates that task and its cited graph/model
  evidence, then saves the LLM's coverage explanation and findings as a scoped
  Understanding Node. Save gaps as well as sufficient assessments.
- `life_story_scene_prepare` creates an immutable scene packet bound to a
  narrative graph revision, a required life-trend dossier, a current
  model-depth assessment, explicitly selected
  context nodes, and authored character and reader knowledge timings. Present
  or affected principal characters need explicit connections to the dossier's
  trends.
- `life_story_scene_review` checks an exact draft against that packet using
  caller-provided findings and exact supporting excerpts for each check. It
  requires `draftNodeId` matching a stored draft exactly; save the draft first
  and re-prepare using the returned graph revision. Optional `passages` supplies
  ordered `{id, text, renders?}` leaves whose text joined with `"\n\n"` must exactly match
  that draft. Segmentation and each leaf's explicit `renders` Event IDs are bound
  to the review hash. Unmapped leaves remain unchecked; scene-wide Event lists
  are not copied onto every passage.
- `life_story_chat_open`, `life_story_chat_prepare` and `life_story_chat_record`
  run story chat: the user plays one modeled character and the LLM plays the
  world and everyone else, in a separate chat graph bound to the story's model.
  Prepare gives each character only what they could know at the turn's world
  time, read by allowlist, and gives the narrator the course ahead and the open
  choices. Record stores the user's exact words as theirs and the reply as the
  LLM's, with the Events, draws and learned facts of the exchange; it refuses
  time running backwards and rerolls. A book from the play is optional.
- `life_story_scene_commit` reruns the same checks and uses Rust's narrative
  batch operation to atomically append canonical story text and nonrendered
  Understanding Node reviews. It preserves previous graph revisions and leaves the world
  unchanged. With `passages`, it creates a nonrendered scene container and
  individually linked, renderable children; omitting them preserves the
  original single-leaf scene form. Its `nextStep` receipt reminds the LLM to perform a purpose review
  if a meaningful unit or turning point has finished; the LLM decides whether
  that condition applies.
- `life_story_purpose_review` prepares the exact rendered chapter or section
  for the calling LLM to answer: what is its purpose, and is that purpose
  fulfilled in context? Its instructions distinguish inferred goals, allow
  multiple purposes and delayed payoff, and caution against mechanical
  judgments. The LLM records its advisory assessment with `life_story_author_record`;
  the preparation tool itself is read-only and the judgment cannot block saving. The calling LLM performs it automatically at completed
  chapters, significant turning points, completed parts or works, and
  consequential revisions.
- `life_story_deepen` prepares a later revision of an existing work against
  an exact graph, model and rendered-text baseline, with depth and purpose
  review tasks. The tool is read-only; the LLM records its before/after voice
  findings and revision plan as Understanding Nodes and uses existing tools
  to make and review justified changes. Default local scope preserves premise,
  cast and ending; structural scope allows larger changes within the brief.

After a draft and substantive revision, the LLM reviews the author's voice
and each relevant principal character separately. Character speech and
behavior need explanations in their actual modeled processes, including
meaningful changes by situation. Save each finding's prose citations, relevant
process IDs or model paths, intended versus observed effects, uncertainty and
smallest repair or keep decision through `life_story_author_record`,
`kind: "assessment"`. These are actual `externalized_reflection` Understanding
Nodes linked to the exact prose and selected author model, with reviewed
hashes in `data`; an external review alone does not complete the step. Literary
effectiveness is advisory, with no trait quota or universal voice scale.

Structure exploration takes `brief`, optional `targetKind` (default `event`;
also `character`, `relationship`, `storyline`, or `name`), `context`, `constraints`,
and `seedWord`. Omit `seedWord` for a uniform draw from a fixed bank of common
English words, independent of the brief, or supply one to reuse an inspiration.
The bank is deliberately bounded; it is not a statistical top-5,000 list. The
tool returns a task with `generator: "calling_llm"` and `candidates: null`.
The same-named prompt uses a JSON string for `constraints`, while the tool
accepts an array. The LLM answers in the brief's language, explores two or three
possible structures, and may reject the seed when none fits. Novelty is not a
quality score, and quieter structures are valid.

For new principal-character, place, or organization names, the LLM automatically
calls with `targetKind: "name"` and omits `seedWord`. Supply culture, language,
genre, tone, and existing names in `context` and `constraints`; use the random
word's sound, rhythm, or associations to develop distinct names that fit. Do
not force the seed into the spelling or make names explain the plot. Preserve
established names unless the user requests a change, and label any invented
etymology as fictional. The bank remains 160 reviewed common English words;
the STLM vocabulary has not replaced it.

Numerical exploration defines each axis by its `meaning`, `comparisonQuestion`,
`unit`, `minimum`, and `maximum`, alongside expected baseline points and
explicitly fixed axis values. Event candidates have at least two ordered points;
whole-life candidates have at least three. Optional disjoint allocation groups
specify a `question`, `axisIds`, and `total`; the sampler preserves that total.
`randomness` (0–1, default 0.5) mixes the baseline with bounded random proposals.
`candidateCount` (default 3, maximum 8) separately limits exploration, and a seed
permits replay. Emotional states use meaningful numerical dimensions as well.
These samples are not physical simulations or calibrated psychology.

The calling LLM assesses coherence and storytelling potential. Prefer a local
repair of a promising candidate to discarding the whole person: revise selected
values or causal explanations, retain the original evidence and revision
history, and record reasons. Category or point-time changes need an explicit
new proposal or numerical-model revision. The sampler checks only declared
fixed values and constraints; it does not infer all canon from prose context.

Review principal-character flaws for their effect on decisions and consequences,
not merely a label in a biography. Randomness cannot establish this. At major
milestones, seek an independent reading when available and record its findings;
otherwise identify the assessment as self-review.

Keep concise candidate assessments and revision reasons as genuine
Understanding Nodes in the existing narrative graph. Use a named
author-understanding root and `externalized_reflection` nodes with explicit
holders, author scopes, provenance, authority, and rendering excluded. Connect
them to candidate evidence or model entities with specific `about`, `refines`,
and `supports` links as appropriate. These are deliberate authored explanations,
not hidden model reasoning or world facts. `life_story_author_record` stores them under the named root and an authoring
clock. Numerical revisions automatically store their reasons as linked
Understanding Nodes; the LLM records its evaluations and selections separately.

Life-trend storage takes `graphHash`, `requestId`, `nodeId`, `accessScopes`, and
`dossier`. The dossier's schema is `meaning-model-story-life-trends/v1`; it
identifies `storyRootId`, `storyInterval`, and the principal `characters` by
stable model anchors. Each character's phases span `lifeBeginning` through
`storyEntry` in a declared `lifeTimeUnit`. Model the overall life before the
narrated interval, rather than dividing a short crisis into phases. The tool
stores content constructed by the calling LLM; it does not invoke a separate
remote LLM. For new fiction, author and label the needed details. For existing
canon, reuse established facts and identify inferences or unknown origins.
Ask only about gaps that require the user's choice. A character's optional
`trajectoryProposal: {definition, candidate}` with `trajectoryRecordNodeId` retains numerical evidence; phase
and trend summaries explain those values instead of replacing them.

Before prose and after consequential model, trajectory, causal, or disclosure
revisions, automatically call `life_story_model_depth_review`. Its preparation
fields are `graphHash`, `storyRootId`, `lifeTrendsNodeId`, `focusNodeId`,
`contextNodeIds`, and `accessScopes`. Store the focus's outline, goals, choices,
and outcomes in the graph first. The model hash comes from the graph's frozen
source snapshot. Review actual evidence, choosing relevant subjects rather
than filling a fixed taxonomy or meeting a depth quota.

`modelEvidenceRefs` can also select exact records alongside a life dossier.
The packet includes records reached by the selected graph nodes' model anchors,
preserving questions, units and provenance rather than showing isolated weights.
Large-model summaries retain this focused evidence; omissions and unavailable
frozen-runtime anchors are explicit. Follow relevant dependencies before judging
adequacy. Readiness is the caller's assessment, not independent semantic proof.
The worked method is available at `life-sim://example/book-of-conditions-modeling`.
Numerical sampling is optional for meaningful quantitative questions; new lives
need no sampled scores. Fear/love is an optional lens selected explicitly or
retained from existing authored readings, not a new story's automatic backlog.

For existing work with lives and causes already represented in native model
records, set `lifeTrendsNodeId: null` and provide `modelEvidenceRefs`, such as
`event:<id>`, `process:<id>`, or `referent:<id>`. This mode reads the selected
records from the bound model without requiring a duplicate life-trends dossier.
Inspect further evidence when needed and report inadequate coverage honestly.
A sufficient assessment supports the reviewed existing-work revision; it cannot
authorize new-scene commitment, which still needs a life dossier and matching
depth review.

Save the assessment with `life_story_model_depth_record`: supply
`preparation`, `expectedTaskHash`, `requestId`, `nodeId`, `reviewer`, a
`coverage` explanation, and `findings`. Each finding supplies `subject`,
`status` (`sufficient`, `needs_opening`, or `unclear`), `explanation`,
`evidence`, and `smallestRepair` (nullable for sufficient findings). Evidence
uses `{kind: "node", nodeId}`, `{kind: "model", ref: "event:<id>"}`, or
`{kind: "model", path}` with a JSON Pointer into the bound model; the assessment
must cite actual model evidence, not only narrative summaries. Follow the task's
explicit read-more route if a large definition is not included inline. Inspect
relevant lives and flaws, concepts, physical or institutional constraints, causes,
and author disclosure processes. If an
explanation is inadequate, make the smallest useful refinement and reassess.
The tool validates bindings and references, not the LLM's semantic judgment.

The model read is administrative and is not filtered by narrative scopes.
Its initial values describe the static model, not current world or candidate
values. Identify missing runtime evidence instead of silently reading a newer
world. Review freshness binds the source and selected story evidence;
unrelated appended drafts or author notes do not invalidate the assessment.
All findings are saveable. Missing or stale records fail scene preparation;
unresolved gaps produce a packet with a blocker that prevents commitment
until repaired and reassessed. They do not block saving drafts or general
authoring, and do not grade prose.

Depth-review model anchors name the exact reviewed model hash. After a model
revision, `life_narrative_revise` must rebind the story while retaining old
review nodes as historical records and removing their predecessor-model
anchor edges from the successor graph. The prior immutable graph retains
the exact evidence; never retarget an old finding to revised values. Record
a new depth review and its new anchors before committing affected scenes.

Scene preparation requires `lifeTrendsNodeId`, `modelDepthReviewNodeId`, and
`scene.characterConnections`, whose entries supply `characterId`, `trendIds`,
and `connection`. The dossier must cover the scene's story root and world
time. Life-trend and cast-coverage checks require review findings and can block
commitment. Dossier content is author context: it grants no character knowledge
or reader disclosure, and is excluded from rendered prose and training
projection. Select granular source facts separately when they are disclosed.

Purpose review takes `graphHash`, `rootId`, optional `unit` (default `chapter`;
also `section`, `part`, or `whole_work`), `authorGoal`, `context`, and
`accessScopes`. It returns a text-bound task with `taskHash` and
`assessment: null`; the calling LLM supplies its answer with textual evidence.
The same-named prompt uses a JSON string for `accessScopes`. No external LLM is
called by the server. Record the returned task and your assessment with
`life_story_author_record`, linked to the reviewed passages.
Use `context` to supply relevant life trajectories, prior expectations,
consequences, and authored disclosure processes; the renderer does not collect
all of this evidence. Review causal continuity and aftermath where relevant,
including how intended reader anticipation or surprise differs from character
knowledge. Qualify missing context as unclear. Keeping the text unchanged is
valid, and there is no rewrite quota, required acceptance of suggestions, or
timer that grades each paragraph.

Deepening takes `graphHash`, `storyRootId`, `rootId`, `lifeTrendsNodeId`,
`focusNodeId`, `contextNodeIds`, and `accessScopes`, plus optional
`authorModelNodeId`, `unit` (default `whole_work`), `revisionScope` (`local` or
`structural`, default `local`), and `brief`. The same-named prompt encodes arrays
as JSON strings. The task preserves exact baseline identities and hashes,
rendered prose and node IDs, selected author model, and model-depth and purpose
review preparations. Save the diagnosis and plan before revising, then save
the after-analysis within the combined task's returned `accessScopes`, even
when a nested task permits broader scopes. Evidence limits and justified keep decisions are valid;
there is no reroll, rewrite or length quota.

Deepening also accepts `lifeTrendsNodeId: null` with `modelEvidenceRefs` for the
existing-work review mode described above. In the same-named prompt, use the
string `"null"` and a JSON-encoded array of references. The tool uses JSON null
and an ordinary array. Neither mode bypasses the new-scene dossier requirement.

Scene commit appends new material. Use shared `life_narrative_edit` operations
for targeted text replacement or structural changes to existing passages,
then inspect retained semantic links and refresh reviews whose text, order,
or other evidence changed. The optional scene `passages` form makes its leaves
independently addressable from commitment. `life_narrative_revise`, with a
complete definition or its `change`, remains available for unsupported topology
or source changes; manually
constructed successors require a full graph read with verified node, edge,
and root counts, never a scope-filtered projection. An append-based replacement
can still use fresh scene IDs and the preparation/draft/review/commit workflow
while explicitly retiring and rewiring the superseded prose. Render and review
the exact final topology for missing, duplicate, or reordered passages. Preserve
the immutable baseline and do not export an intermediate gap. Neither
preparation nor editing verifies literary improvement. See the [add-on guide](../profiles/STORYTELLING_ADDON.md#deepen-an-existing-work).

The core `change_arc_scaffold` already offers optional anticipation, focal
change, and adaptation Events. Use these to model character experience when
helpful, and separately model author processes for intended reader response.
Shock can be welcome, unwelcome, or expected but consequential; adaptation can
begin beforehand, overlap, remain partial, or fail. No fixed three-beat pattern
is required, and an intended reader response is not a measured outcome.

The writer or reviewer interprets the draft and chooses sufficient context.
The tool checks the life-trend structure and supplied review record; it does
not automatically infer everything the prose implies, prove the life model's
substance, or prove that every relevant fact was selected.
The add-on introduces no required psychology, numerical story scores, or
dependency on the experimental `story` compiler.

With the variable unset, the default MCP surface is unchanged. Of the low-level
tools, `storytelling-pipeline` also brings `life_narrative_query`,
`life_narrative_revise` and `life_story_revision_diagnose`.
`life_narrative_register` and `life_narrative_batch` come with
`construction-archive`, and the writer tools with `estimation`. Shared record
schemas and executable laws are unchanged, so company valuation processes,
physical processes, and other domains retain their application-defined models.

Read the [storytelling add-on guide](../profiles/STORYTELLING_ADDON.md) for
the workflow and client configuration. To enable it from a source checkout:

```sh
LIFE_SIM_STATE_FILE=/absolute/private/path/meaning-model.sqlite MEANING_MODEL_ADDONS=storytelling-pipeline npm start
```

Restart the MCP server after changing its environment. The add-on is bundled
with the server and uses the existing Rust narrative store. Reuse your existing
database path; see [keep and continue your work](#keep-and-continue-your-work).

## Opt-in alien add-on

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
[alien add-on guide](../profiles/ALIEN_ADDON.md).

Start the server with `MEANING_MODEL_ADDONS=alien` to enable nine tools:

- `life_alien_search_start`
- `life_alien_task`, which stores each task it writes
- `life_alien_record`
- `life_alien_ontology_revise`
- `life_alien_decision_check`, a second judge for curator decisions (Jev when an
  estimator is configured), which can record its result
- `life_alien_search_diagnose`, which is read-only
- `life_alien_atlas`, which is read-only
- `life_alien_worlds_export`, which writes a world library and is read-only
- `life_alien_worlds_import`, which records library worlds in another search

It also enables the `life-sim://addon/alien` guide, the bundled paper as
`life-sim://theory/ontology-of-the-alien`, and the `life_alien_start` prompt.
No paper-reading gate applies to these tools.

Each recorded output cites the stored task it answers (`taskNodeId`); the
server checks that task's role and text hash and binds each world's seed and
target blindness from it. Records made before tasks were stored cite a
`taskRef`, which is still verified by recomputation. The server also checks:

- rule and role bindings;
- ontology structure and the admission guard;
- model refs in transfers;
- Cut sums in fit Cuts and weighted allocations, and candidate field limits;
- diagnosis hashes;
- target terms in target-blind tasks.

Coherence, equivalence and whether an idea works remain the caller's judgments.

## Opt-in forecasting add-on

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
serves. See the [forecasting add-on guide](../profiles/FORECASTING_ADDON.md).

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
uses bounded questions to create typed process-value proposals, declining an
invalid answer on its own coordinate; `life_process_estimation_record` saves the
exact proposal, process records and review in the graph. The modeler's own dated
values belong in the model instead, through `life_values_record`. `validateOnly` checks a
scaffold without an estimator call. Estimates retain their status and evidence,
and do not silently become observations in accepted runtime history.

Set `MEANING_MODEL_ESTIMATOR=typesafe` and `TYPESAFE_API_KEY` to use Jev for
batched structured judgments. This is independent of the storytelling add-on
and is off by default. The LLM chooses the scope and questions; tool code
handles repetitive record construction. Reduced end-to-end cost and latency
require measurement, including setup and review work.

Read `life-sim://guide/general-modeling` for the complete workflow and limits.

## Install the npm package

The generated package includes its Rust sources, lockfile, reading resources,
profiles, and presets. It requires Node.js 22.18 or later, Cargo, a C compiler,
and native build tools. Build the engine explicitly after installing a release:

```sh
npm install @emergent-wisdom/meaning-model-mcp
npx meaning-model-mcp --build-engine
```

During release preparation, install the generated local `.tgz` in place of the
registry package name. See the [npm package guide](NPM-README.md) for a client
configuration using the installed launcher. The build may fetch dependencies
pinned by Cargo.lock; it does not download a prebuilt engine. No build runs
automatically during npm installation. Rebuild after upgrading, or provide an
existing compatible engine through `LIFE_SIM_ENGINE_BIN`.

## Build and run from source

Build the Rust machine before starting MCP. Create a private data directory
outside the installation and replace the example database path with its absolute
path:

```sh
cd mcp-server
npm ci
npm run build:engine
npm test
LIFE_SIM_STATE_FILE=/absolute/private/path/meaning-model.sqlite npm start
```

By default the adapter checks the deterministic repository-relative release
path and then the debug path. Set `LIFE_SIM_ENGINE_BIN` to an explicit executable
when the binary lives elsewhere:

```sh
LIFE_SIM_ENGINE_BIN=/absolute/path/to/life-sim-engine LIFE_SIM_STATE_FILE=/absolute/private/path/meaning-model.sqlite npm start
```

An unavailable, malformed, oversized, timed-out, or unexpectedly terminated
Rust process fails explicitly. The adapter bounds each command to 256 MiB, each
response line to 256 MiB, aggregate pending command bytes to 512 MiB, and pending
calls to 32. A call may run 10 minutes when it reads, 30 when it writes and 60
when it computes (validation, rolls, graph queries, training export, audits).
The engine beats on stderr every 2 seconds while it runs, with what it is doing
and a progress count; a call fails within a minute of the beats stopping, and a
call that runs out of time says whether the engine was still making progress.
Opening a store has a limit of 60 minutes: each model and graph revision is
validated once and sealed (the sha256 of its stored row, its header and its
parent's seal), so an open checks the seals and validates only what is
unsealed. The first open of a store written before seals validates everything
once; later opens check the stored seals instead of rebuilding every revision. First validation and full audits
still hold unsealed rows during validation and may need substantial memory. `audit_store` (or `life-sim-engine --audit --state-file PATH`)
validates everything again. Node caches only 32 recent model summaries and
permits up to 32 concurrent model writes; cache eviction leaves immutable
revisions in Rust available for inspection and continuation. A durable session
keeps its revisions in the file and holds in memory every revision's header,
the rows not yet written and bounded caches of what it read; it allows 262,144
model revisions and 2 GiB of model rows held in memory. Revisions are stored as
changes when smaller than a whole definition; each expanded model is limited to
128 MiB. Read the live native storage limits from
`life_engine_status.engine.nativeLimits`.

The adapter also caps world/candidate handles, receipts and retained receipt
bytes, trajectory fields/samples,
annotations, evaluations, and writer inputs within the current Node lifetime;
capacity is reserved before concurrent mutations. Rust separately rejects
queries whose step count, law/process work, retained-state or activity-byte
estimate, or cumulative restart-replay work exceeds its machine-described
limits. The exact live limits are returned by `life_engine_status`; hosted
tenant isolation still needs authenticated principals and a scheduler.

Model registration and revision receipts retain the payload's SHA-256 and byte
count instead of its complete text. Same request IDs with the same payload return
the recorded result; changed payloads are refused. These receipts are still
process-local and do not provide a retry record after restart.

Example client configuration:

```json
{
  "mcpServers": {
    "meaning-model": {
      "command": "node",
      "args": ["/absolute/path/to/meaning-model/mcp-server/bin/meaning-model-mcp.mjs"],
      "env": {
        "LIFE_SIM_ENGINE_BIN": "/absolute/path/to/life-sim-engine",
        "LIFE_SIM_STATE_FILE": "/absolute/private/path/meaning-model.sqlite"
      }
    }
  }
}
```

## Keep and continue your work

Set `LIFE_SIM_STATE_FILE` in every client configuration to the same private
absolute database path, outside `node_modules`. Its parent directory must exist;
the engine creates the database on its first successful write. Keep that path
when upgrading and run only one server process per database. Check
`persistence.durableGraphRecords` in the reply from `life_saved_work_list`
before creating work you want to keep. It must be `true` for durable storage. Starting without the variable is an in-memory session that ends with the
process.

Ask the assistant to call `life_saved_work_list` with the work's original
`accessScopes`, page through visible graph-backed branch heads, and select the
intended exact revision. Use `life_understanding_read` in `reenter` mode and `life_model_outline`
before continuing. The catalog does not enumerate models without a graph or work
hidden by those scopes; reuse the same scopes on subsequent reads and edits.
Develop and review through MCP, including `life_story_deepen` with
`storytelling-pipeline`. Save text, model refinements, and reasoning in the graph, then
open the resulting revision with `life_model_viewer_open`. Opening a local viewer
does not publish the model, and its link lasts only for that MCP process.

For a portable backup, enable `construction-archive` and call `life_construction_export`
with its exact `graphHash`, scopes covering the complete retained graph history,
and `destinationPath`, for example
`/absolute/private/path/backups/story-2026-09-27.json`. The destination must be an
absolute path without `..`, its parent must exist, and the file must be new.
Export writes private JSON one revision at a time, with no size limit, and
returns its path, byte count, checksums and revision counts instead of echoing
the bundle through MCP; import reads it the same way. By default the export stays pinned to the selected graph and the model revisions
it requires. Set `includeModelHeads: true` to also carry newer revisions on the
bound model's line, with their ancestry. The receipt identifies them in
`modelLineage`, and the file names them in `modelHeadHashes`. All included
revisions must be visible under the supplied access scopes.

Version 0.8.0 writes history files in `meaning-model-construction-history/v2`.
Model revisions use changes from earlier models where this reduces file size;
whole definitions are used when needed to keep reading memory bounded. Both v1
and v2 files import, but older packages cannot read v2. The checksum describes the
expanded history, so changing the encoding does not change its identity.

Export checks that each transported model still has its original engine hash.
Negative zero is preserved. If another numeric representation cannot survive
JavaScript's number handling exactly, export refuses before writing a file;
retain the native database in that case. Clients that re-serialize inline JSON
can also change numbers, so use a file export for exact transfer.

The database format is now `life-sim-rust-session-state/v3`. An existing v2 file
is upgraded on its first write, after which older engines cannot open it. Keep a
copy before upgrading if you need to return to an older engine.

Restore it with `life_construction_import`, supplying `requestId` and
`sourcePath` on the destination machine. Import requires a regular JSON file
(not a symbolic link), checks its bundle checksum before any mutation, and
leaves it unchanged. Revisions are registered sequentially, not as one atomic
transaction; a later engine refusal can leave earlier successful registrations.
Replay the returned exact revision before continuing.

The bundle retains the selected model-bound graph and its model/graph history.
It does not back up worlds, candidates, process-local MCP records, or other models
mentioned only through external references. Keep exports private and outside the
installation; they are exports of the authoring record, not a parallel manuscript
to edit separately. Construction history includes historical drafts and reviews
and is a private backup/transfer, not a publication-ready artifact. Publish the
manuscript rendered by `life_narrative_render` and only deliberately reviewed
model or companion material. Advanced callers may omit `destinationPath` for
inline export (maximum 1 MiB) and pass that result to import as `history`; supply
exactly one of `history` or `sourcePath`. See [persistence limits](#honest-boundary)
below.

No result is refused or cut short because of its size. Large tool replies keep
the complete result in `structuredContent`. Small replies also include the
existing formatted JSON text; when duplicating it would exceed 9 MiB, the text
instead explains where the complete structured result is. This leaves room below
the MCP SDK's default 10 MiB stdio buffer. Clients should read
`structuredContent` when present. Text-only clients can request a narrative
`skeleton` or bounded `neighborhood`, omit content, or export construction
history with `destinationPath` as above.

A result whose structured value alone is larger than one message holds is
written whole to a local JSON file, and the reply's `resultFile` gives its
`path`, `bytes` and `sha256`. A result that shows only the first entries of its
long lists, to fit a write's receipt or the size a tool declares, names the file
holding the complete value in `listsComplete`. Files go into
`<LIFE_SIM_STATE_FILE>.results/` beside the store, or `meaning-model-results/`
in the system's temporary directory when the work is not saved;
`MEANING_MODEL_RESULTS_DIR` names another folder. Each file is named by the
sha256 of its text, so reading the same large value again writes nothing new.
The files are copies of what a read returned and can be deleted at any time.

## Prepare an npm tarball

From `mcp-server`, run:

```sh
npm run pack:release -- --dry-run
npm run pack:release
```

The command creates a fresh generated package under the repository's `build/`
directory and reports the tarball path. It preserves the resource layout,
converts the server entry point to JavaScript, and includes only runtime code,
Rust sources, reading resources, and licensing notices. It excludes compiled
binaries, dependencies, Git history, PDFs, and the development Book artifacts.
Source changes require a new package. Runtime sources remain maintained in
their existing locations; the staged copies are generated release artifacts.

Direct `npm pack` or `npm publish` from `mcp-server` is blocked because that
subdirectory alone is not a complete runtime. The generated stage has public
package metadata and no install/build lifecycle hook. Packaging never publishes
to npm. Publication and ownership of the npm scope require a separate release
decision; no registry availability is implied by the package name.

## Honest boundary

This is an experimental local process. Without the Rust machine's optional
single-writer SQLite state file, Rust-held models and revisions, worlds,
candidates, narrative/Understanding Graphs and their recorded history disappear
on restart. Even with that file, the present MCP-owned world handles/index,
request receipts, annotations, writer plans, and estimation exchange are
process-local and are not recovered after restart. Store authoring decisions and
results in the graph to retain them; pending proposals are not restored. Durable
multi-user use still needs authentication and authorization, principal-scoped
handles, and resource endpoints for large paths.

The Rust database contains complete model and world data and commits changes in
SQLite transactions using WAL journaling. On Unix the database and present WAL/SHM
sidecars use mode `0600`; operators must still place them in a trusted directory,
protect backups, and treat `persistence_uncertain` as an indeterminate
acknowledgement requiring lineage inspection rather than a safe blind retry.

The typed IR represents scalar, vector, categorical, distributional, graph,
object-pose, and regime values; distinct decomposition and dependency edges;
claims; and evolution, relation, occurrence, epistemic, and resolution roles.
Current numerical execution is narrower: scalar expressions evolve, derived
scalar order is checked, occurrences and keyed named randomness execute, and
non-scalar values are validated and carried but not numerically updated.

The project inventory contains 33 normalized semantic families: 12 have
dedicated reusable implementations, 22 have at least partial or fixture
coverage, 11 remain paper-only, and validated learned coverage is 0. Generic IR
representability is not evidence that MCP has a validated implementation of
every family. The status tool reports both that inventory and the Rust
machine's own executable boundary. It separately reports the current MCP-facing
semantic estimate as approximately 10 of 33 families; that count must not be
conflated with generic structural encodability.
