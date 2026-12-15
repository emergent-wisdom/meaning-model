# The Book of Conditions: the third Book

On 14 August 1843 Ada Lovelace offered to conduct the business of the Analytical Engine so that Charles Babbage could
give his whole energy to the work. Historically he refused. In this novel he goes on negotiating with her.

This is the third published construction of *The Book of Conditions*, a twelve-chapter alternate-history novel,
made on Meaning Model 0.20.0. Read it as [PDF](../../output/pdf/the-book-of-conditions-third.pdf) or
[`BOOK-DRAFT.md`](BOOK-DRAFT.md). The graph is the source, and the
manuscript is its exact rendering. The [second Book](../book-of-conditions/README.md) starts from the same premise and
the same historical sources, is a different novel, and stays published beside this one.

## How it was made

Claude Opus 5.5, at extra-high effort, built the world model, wrote the novel and revised it twice from a
[human-supplied task](CONSTRUCTION-TASK.md) and the
[historical source package](../book-of-conditions/HISTORICAL-SOURCES.md) the second Book also started from. The run was
one command-line session on 11 December 2026 with three human messages: the task, `Continue.`, and `Continue.` No
human supplied prose, notes on the text, a list of faults or a request to revise. Automatic authorship here does not
mean an absence of human inputs: the premise, the sources, the tool settings and the decision to stop were human.

The writer used Meaning Model 0.20.0 (commit `3bf5095`) with the `storytelling`, `author` and `revision` add-ons, on
one frozen package from its first turn to its last. The paper, the earlier Book's modeling example and the Life
Simulation companion were withheld, and Sema was off. The run is an independent construction, not a continuation of an
earlier Book's graph.

Two things differ from how the second Book was made:

- **The model grew while the prose was written.** The task asked for the world first, every person as a whole life,
  and then for writing a little at a time: read the world before each scene, and record afterwards what the scene
  changed. The writer first submitted chapter one after 28 minutes. The tool refused it twice. About 33 minutes
  into the run it accepted all six passages with their wording unchanged. The model then held 234 normalized Cuts.
  The second Book's writer had recorded 538 by its first scene and kept the model fixed through the first draft.
- **The writer began its revisions itself.** The second Book's third turn was run by hand: a human started three
  readers, passed on their notes and wrote an instruction to deepen the model. Here the second and third messages
  were the one word `Continue.` Each time, the writer opened a revision pass and started fresh readers of its
  own model (two, then three). Each reader opened only the file containing the draft and the tool's requests.
  In both passes the writer waited for the tool to accept the model step before revising the text.

Dennis Holloway is an invented author. The tool refused the first submission of chapter one because his life was
incomplete. The construction file carries the model of his life.

## The published construction

- [`../../output/pdf/the-book-of-conditions-third.pdf`](../../output/pdf/the-book-of-conditions-third.pdf): typeset PDF built from `BOOK-DRAFT.md` via `story.tex` and `build-story-body.mjs`.
- [`BOOK-DRAFT.md`](BOOK-DRAFT.md): the manuscript, 22,111 words of prose in twelve chapters (22,161 with the
  headings).
- [`the-book-of-conditions-third.meaning-model.json`](the-book-of-conditions-third.meaning-model.json): the complete
  construction, 275 graph revisions and 195 model definitions, as the tool exported it.
- [`PUBLICATION-MANIFEST.json`](PUBLICATION-MANIFEST.json): hashes, counts, how it was made, and its limits.
- [`CONSTRUCTION-TASK.md`](CONSTRUCTION-TASK.md): the task and the messages of the run.
- [`verify-import.mjs`](verify-import.mjs) and its test: a fresh import checked against the manifest.

The model at the end holds 18 people and 422 processes (350 of the people, 72 of the world they act in), all but the
topmost standing under another in one tree four levels deep. It holds 1,961 dated values, 674 Events with 171 recorded
causes between them, 37 places and 79 positions with coordinates, 315 normalized Cuts, 72 Concepts, 19 drawn choices
and no laws. Cuts include readings of people and choices such as the choice of author. The import check counts
501 processes because the engine stores each of the 79 positions as one. These counts are inventory, not a
quality score.

The construction holds each pass's plan, the notes the writer submitted and the closing counts. The tool counts
6,361 words in the first two reports and 10,109 in the next three, or 16,470 in all, excluding Markdown headings.
The tool at `3bf5095` automatically labeled the notes “handed in word for word”. The writer omitted the last
point of one report in the first pass and shortened all three in the second. The export retains the original labels.

- **The first pass deepened the model before the text.** One more person was built as a whole life; processes went
  from 397 to 422, dated values from 1,758 to 1,937, and Events from 585 to 649. Every chapter changed, and the prose
  grew from 17,339 to 19,690 words.
- **The second pass moved the model little.** Dated values went from 1,937 to 1,961 and Events from 649 to 674, with
  no new person or process. Nine chapters changed, and the prose grew to 22,111 words.

## What readers preferred

The third Book was read blind beside two other texts: the second Book, and another writer's construction of the same
task on the same release. Six fresh Gemini 4 Carbon readers at high effort, one in each of the six reading orders,
read all three. Five placed the third Book first and the second Book second. One, who read the third Book last,
placed the second Book first. All six placed the other text third. The mean overall scores were 9.33 for the third
Book and 8.67 for the second.

Two fresh readers of a second model family, GPT-6.2 Astra at high effort, then read the third Book and the second
Book as a blind pair, one in each reading order. Both preferred the third Book, each at 9.0 against 8.5 overall, and
each called the margin narrow.

Across the two comparisons, seven of the eight readers placed the third Book above the second. The one who did not had
read the third Book last.

What limits this: all are model readers, not human ones; the second family's readings were quick, about three minutes
each; the texts differ in length. A preference between novels does not show that the model's records caused it.

## Limits

- The second revision pass changed the text more than the model.
- The third Book has fewer normalized Cuts than the second (315 against 540). The median number of dated values
  per process is three in the third Book and eight in the second.
- No laws and no telling processes.
- Readers found slips of arithmetic and continuity, among them a betting sum in chapter ten. None was corrected by
  hand.
- Two of the tool's answers were longer than the writer's client shows and were saved to files the writer never
  opened, one of them a revision check. The client's session summary kept the findings of a separate continuity
  reader in outline. The construction does not contain that reader's report.

## Open or continue

Install the tool from [meaningmodel.ai](https://meaningmodel.ai), turn on the `construction-archive` add-on, and import
the construction with `life_construction_import` (an absolute `sourcePath` and a new `requestId`). Open it with
`life_model_viewer_open` and `accessScopes: ["author"]`. To run a revision pass of your own on it, turn on the
`revision` add-on. Import needs release 0.20.0 or later. Order is preserved; no wall-clock construction times are
recorded or invented.

Every exported string was screened for local paths, account names, addresses, credentials and private coordination.
No replacement was needed. The run's database, conversation records and harness files are not included.

## Verify locally

```sh
make install build
node --test --test-concurrency=1 examples/book-of-conditions-third/verify-import.test.mjs
node examples/book-of-conditions-third/verify-import.mjs "$(mktemp -d)/construction"
```

The check imports the construction into a new local database through the public tools, renders the manuscript and
compares it with `BOOK-DRAFT.md` byte for byte, and recounts the manifest's inventory. The test also checks the
prose word count and the word counts of the notes stored for each pass.
