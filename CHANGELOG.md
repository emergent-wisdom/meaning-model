# Changelog

User-facing changes to the Meaning Model engine, MCP package, and bundled
artifacts. Released entries use package versions and UTC publication dates;
unpublished work stays under Unreleased. This is not a development transcript.

## 0.26.0 — 2026-12-31

Install the matching 0.26.0 engine and MCP package together. The existing MCP tool list is unchanged. Earlier constructions retain their original records and hashes.

### Checking earlier work

- Run `meaning-model-mcp --check-model` on a frozen JSON export or request `integrity` in `life_model_inspect` for one stored model. The report separates broken references, differences worth reviewing and questions the record leaves open. It writes no changes.
- On a construction export the command checks the bundle checksum, follows the model bound to the selected graph and can trace one copied starting value. It also flags disjoint dates under the same Event id and changes to a Cut with a recorded forecast outcome.
- The checker distinguishes arithmetic tolerance from membership in an uncertainty interval. The guides explain when to revise a whole, change a part or reconsider the division.

### What may look different

- A second person or Thing whose name shortens to an id that is already taken gets an id of its own, with six characters added, instead of replacing the first. Ids already stored stay as they are.
- Leaving out a cutoff, a reason, a role, a tag or who someone is when a record is written again no longer clears it. A new name for a person replaces the old one in their own line.
- A copied starting value follows a correction to its original holder's point at the exact recorded time, provided the old value and tag still match the copy marker. A different holder's matching estimate cannot move it. Independently set uncertainty is preserved. Earlier copies with ambiguous origins are left alone.
- A Cut that divides one answer of another still does so when it is estimated again. Pass `conditionedOn: null` to make it divide the whole.
- A new roll with interventions can end otherwise than the same query did before, because one at its end is no longer lost and one in the middle no longer a step late. Rolls already stored stay as they are.
- A person's state at a moment is the reading that covers that moment, and what the world holds comes before what someone else believes. Shifts are compared within one account and one level.
- A reading sent again at the moment the replies show is kept as a second reading when that moment has four decimals or fewer, as with 2017.0121 for 2017.012100456621. Before, it replaced the first, but so did a reading a few seconds away. To replace a reading, give the moment as it was first sent.
- Replies say in more places what they leave out, and the slots of a series plan carry their dates exactly as stored.
- In a branch, the premise is shown as `assumed`. Its forecast has no outcome there.
- A note that one record is sufficient closes a question for that record, not for the others the question lists.
- The starting prompts, the guides and the open questions name only tools that the server offers, or say which are missing. Without `construction-archive`, some starting prompts are much shorter.
- In the viewer, names are shown whole and as recorded, years before year 1 are written as BCE, and Events have the colour of their owner's curves.
- A request sent before the upgrade and repeated after it under the same `requestId` can be answered as different in four cases: a prepared story chat, a trajectory explored without a seed, an answer to the review of areas that names a process, and supplied shares that name their remainder and sum to less than one. Send it with a new `requestId`. In two cases of the alien add-on it is stored a second time beside the first, and the search then has two heads: an import of worlds that hold an alias, and a builder task that had drawn the same word as another slot. Go on from the graph you have instead of repeating these.

### The engine and the store

- A graph revision that only turns 0 into -0, for example in a note's time or an interval, no longer makes the store impossible to open. A file that an earlier version has closed this way stays closed; `life-sim-engine --audit` names the revision.
- If the engine is stopped during the very first write to a new state file, the next start opens the file instead of refusing it, also when an earlier version left it.
- When two servers are started on the same new state file, the one whose first write is refused no longer deletes what the other has stored.
- A deeply nested expression that the engine accepts no longer makes the store impossible to open. A store that an earlier version can no longer open for this reason opens again.
- An intervention at the end of a roll is no longer lost when the duration and the step do not divide evenly in binary, as with 3.9 in steps of 0.1. One in the middle is no longer applied a step late. One whose step has another intervention that sets the same process is treated as before, and so is the whole roll where a law sets it in that step or the intervention fails there.
- An observation at the very end of a roll is accepted for every duration and step, for example 0.9 in steps of 0.3.
- `life-sim-engine --audit` works on a file that the engine refuses to open, and names the revision that does not match. It reports missing seals instead of filling them in first. `--reseal` still fills them in.
- `life_trajectory_summarize` over a whole roll is no longer refused when the duration and the step do not divide evenly in binary, as with 3.9 in steps of 0.1.
- The model bytes in `life_engine_status` are the bytes in the file, also before a restart.
- A threshold law with `enabled: false` no longer stops a roll when its trigger cannot be worked out.
- Rendering or exporting a graph with tens of thousands of nodes in one chain of `next` links no longer stops the engine.
- `describe`, and with it the engine's part of `life_engine_status`, lists the relation kinds `realizes_forecast` and `about` and states the whole rule for `define`.
- A decision profile gives each option the attraction and avoidance that its values, habits and motives come to, from the start. They were 0.5 for every option until the first step. Models compiled earlier stay as they are.
- A call that the engine cannot read, such as one with a value nested more than 128 levels deep, is refused by itself. It used to end the session: every later call failed until the server was restarted.
- A long session on a model with thousands of undescribed Events no longer ends with every model write refused, and thirty-two model writes at once are taken, as `life_engine_status` says.
- The guides state the engine's real storage limits, how a store is opened and read, and that a gated law runs only in a step in which an occurrence activates it.
- The descriptions of a thought's `data` and a realization's `parameters` say to write whole numbers beyond 2^53, such as the id of a post, as text.

### Saved work and long sessions

- Notes, reviews, passages, Events and other writes sent together to one graph no longer split it: each is added after the one before.
- `life_saved_work_list` says when a model was written to after the graph it belongs to was last bound, with the hash and number of the newer revision.
- `life_understanding_read` in its re-entry mode sorts notes by when they were written, newest first, and says how many of each kind it left out and how to read them.
- A computer that sleeps or stalls for more than a minute during a call no longer makes the server stop a healthy engine.
- `life_narrative_rebind` sent together with notes no longer splits the graph: it goes on from what was stored before it, or says that the graph is already bound. Where it cannot go on from it, for example because the new model no longer has a record that such a note is about, the graph keeps two heads as before, and the reply now says so and why.
- When a `requestId` is used again with other content, the message says to send the correction with a new one, and carves, Events and passages no longer advise repeating a call whose notes are stored already.
- After the engine has stopped, every reply says to restart the server and whether what was stored is kept.
- When the results folder cannot be written, a write that was stored is answered as stored, with the reason why its whole result is not in a file, instead of with a file error.

### Thoughts, reviews and history

- A note linked to one answer of a Cut (`/answers/2`) or one level of an Event (`/levels/0`) now keeps to that answer or level when the graph is bound to a newer model, as notes on dated values do. If it has been taken out, the note stays on the Cut or the Event, and `life_narrative_rebind` lists it under `removedItemAnchors`.
- Notes, reviews, memory entries and author records about records of another stored model are each linked to the record they name, also when two ids differ only in letters outside A-Z, and to the right part of a record or the right holder's value at a date. References already stored keep their ids and go on being used.
- The notes, reviews and memory entries of two people whose names are not in Latin letters are kept under two roots, each under its own holder; before, the second person's notes were filed under the first one's name, and memory refused them. Roots already in a graph keep their ids and go on being used by their holders.
- A holder can write notes and reviews for different audiences (`accessScopes`) in one graph, and an ordinary note after one about something private; both were refused with a message about a colliding node or a reused order. Where the holder's root is hidden from those scopes, the notes go under a second root, named in the reply.
- `life_memory_record` and `life_story_author_record` store the `relation` and the `why` given for what an entry is about; before, every such link was stored as `about` without its reason. `life_memory_query` shows the reason with the link.
- `life_understanding_record` can be sent again unchanged once the record it names is in the model. When the graph could not be bound to the newest revision of its model, the refusal says why; when it was, the reply names links that were dropped (`droppedModelAnchorEdgeIds`, `removedValuePointAnchors`, `removedItemAnchors`), as `life_narrative_rebind` does.
- `life_model_inspect` with `ids` gives what each record refers to and what refers to it for all of them, not only for the first twelve, and lists each of those records once.
- `life_model_inspect` keeps to `limit` when it lists the series of a model (`series: []`), as it does for every other lookup.
- `life_construction_export` without a `destinationPath`, called first after a restart, returned a history that `life_construction_import` refused as altered. It now returns the history alone, and a history saved that way by an earlier version imports.
- `life_construction_replay` with a `modelHash` skipped the revisions that `maxChars` left out of a page; `nextOffset` now leads to the first of them. A step that is longer than `maxChars` on its own is reported with `truncated`.
- `life_construction_replay` names changes to dated values, dependencies and the parts of a process. Its `focus` on `process:<id>`, with or without `at`, finds the steps and notes that touched that process's values, and a focus on a record also finds the step that removed it.
- A step of `life_construction_replay` that adopts more than 64 model revisions lists every reason that fits, and names the earlier revisions it leaves out (`earlierRevisions`), whose reasons a replay by `modelHash` gives.
- `life_model_outline` lists each document with its own number of rendered passages and words, no longer with those of the whole graph, and does not count a chapter's heading as a passage.
- `life_understanding_read` returns a note's data whole, also when that data has a field named `data`.
- `life_memory_record` recognises an identical retry of an entry about a dated value, an answer of a Cut or a level of an Event after `life_narrative_rebind`, where it was refused as changed after capture.
- `life_understanding_read` applies `holder`, `kinds` and the record, process or text in `focus` in the modes `skeleton` and `neighborhood` too, keeping the thoughts that lead to a match, and a skeleton follows the `textLimit` it is given.
- A guide that names tools this server runs without says so in one line at its head, with the add-on that holds them and what to use here instead.
- A holder's first note, and a reviewer's first review, can be about records of another stored model alone; until now it was refused as unconnected unless the holder already had a note in the graph.
- `life_narrative_rebind` also moves a graph with nodes that only a link to the model ties to it: the link stays, names the model by its id and keeps the revision it was written about in its provenance (`remappedModelAnchors` in the reply). A link that starts at the older model is dropped like one that ends there, instead of stopping the rebind.
- A link to a dated value that `life_narrative_revise` moves to another date stays there; the next `life_narrative_rebind` used to move it back to the first one.
- A holder's first note or review about records of another stored model alone is also accepted in a graph whose other notes its access scopes hide.
- `life_memory_record` no longer refuses an entry because of a holder's root, a reference or a neighbouring record that the context's access scopes hide.
- `life_memory_record` recognises an identical retry of an entry linked to the model itself after `life_narrative_rebind`.
- `life_memory_record` accepts a holder whose name is already in the graph with other punctuation or spacing, and files the entry under the same root.
- `life_lens_place` holds the lens readings of two people whose names are not in Latin letters beneath two roots, each under its own holder; before, the second person's readings went beneath the first one's root. Readings placed by an earlier version stay where they are.
- `life_story_author_record` no longer refuses a record because another audience already has a reference to the same record of another model.
- `life_story_author_record` stores a record also when the story's author records so far belong to an audience that the caller's access scopes hide.
- A note linked to one process of an Event (`/process_ids/0`) or to one part of an abstract, physical or encapsulation cut (`/children/1`) keeps to it when the graph is bound to a newer model. If the part has been taken out, the note stays on the record, and `life_narrative_rebind` lists it under `removedItemAnchors`.

### People, Things and Events

- Two people whose names shorten to the same id stay two people: the second gets an id of its own instead of replacing the first, and each is found by their name.
- Two places or Things whose labels shorten to the same id stay two: the second gets an id of its own, and what happened in the first stays there.
- An Event with a place can be moved, narrowed or widened, and a Thing given another end: its place and the positions in it take the new dates. An Event that reaches past the span of its place, or of someone standing in it, is recorded too.
- An Event keeps its written description when it is recorded again, and a life keeps the label and description written for it when something is added to the person.
- Several people who share their dates, such as a household, can be recorded again in one call instead of being refused because a binding "comes twice".
- Recording a person again keeps the band, note and source of a value it only repeats; another value, or the same one with a tag, still replaces it.
- One person's relationships with two people whose ids end alike, such as lancaster.henry and tudor.henry, stay two relationships with their own values.
- Ages recorded on a person's life stay when the person is recorded again, and an age can be given in that call (values: {life: [[1840, 25]]}).
- A question about causes keeps its evidence cutoff, its reason and what its reading rests on when it is given again to add a cause.
- Someone named again in an Event without a role keeps the role they had there, and an Event recorded again without a tag keeps what it rests on first.
- A relationship named by part of a name goes to the one person who fits, also when a place or a Thing bears that name.
- In `life_events_record` a person or a Thing can be named by name or label in any alphabet, and a Thing by its label also when it was given an id of its own.
- A place or Thing whose kind has the word human or person in it, such as a human settlement or a legal person, can be recorded again and used as a place, and is no longer asked for what a person's life needs.
- A person recorded again by id with a new name takes it, in their own line and in their life's, and is found by it; a shorter form of their name changes nothing.
- A Thing's kind given in one's own word is stored as given in any alphabet, such as "château" or "кафе".
- `life_cause_record` reports the ranked causes of every question in the call, also when it asks more than 24.
- The reply of `life_people_record` says how many more it left out when it names only the first ten.
- `life_people_record` names in leftOut a label, meaning, unit, scale or states given for a process the person already has when it differs from what is stored, instead of dropping it silently.
- `life_people_record` stores a who of any length it allows in any alphabet: a line too long for the engine is shortened, and stands whole in the description of the person's life.
- The people check no longer takes a word of someone's name, such as Place, Work or Body, for one of the nine slow processes.
- The note with the seed for a first write says to give the request an id of its own, so that one store can hold several models begun from it.

### Values, series and Cuts

- A value recorded in a series that names its source keeps that source. The tool's own mark is added beside it.
- When two people hold different values of one process, the report no longer counts the difference between them as turns or jumps, and one person's account no longer hides an unexplained jump in the other's.
- A second attempt at a carve that records no carve no longer hides the notes of the carve that stands. `life_understanding_read` shows them beside the notes of the attempt, until a new carve replaces both.
- A `life_values_record` call that loads more than about 120,000 values returns its revision and report. It was stored before too, but answered with an error, so the caller never learned the revision's hash.
- `life_values_query` and `life_model_questions` with a time also give the levels of the Events that cover the time asked for, where there are any. The short read of a moment says what is held throughout such an Event, not the value dated before it.
- `life_carve_record` reports a part that sits under the carved whole only for now as "to file", with the `life_values_record` entry that makes it a part, instead of as already open.
- `life_values_record` with process {bounds} or {scale} widens the bounds of a process the model already has, as the refusal of `life_events_record` advises. Narrower ones change nothing, so what is recorded stays within them.
- When the value a process's initial value was copied from is recorded again, by `life_values_record` or by an Event or a person's record, the initial value follows it. One that has been set another way since stays as it is.
- `life_series_plan` counts the finer readings already inside a long one, so the shares it gives are what the slots still open must average to. The long reading's own shares stand beside them as `readingShares`, and `cannotHold` says where the finer readings already take more than it allows.
- `life_series_plan` by month labels every slot with its own month; February, May, August and November no longer carry the label of the month before.
- After a values write, a whole or part with values below zero is named under `notCompared` instead of being reported as a contradiction or a remainder; a declared mean that its parts do not give is described as a mean.
- The breadth check no longer asks what is in a remainder once a conditioned series divides it in every reading. An answer to it can be recorded as before.
- `life_breadth_record` accepts the key of a group, remainder or carve whose id has a space in it, as the breadth check gives it.
- `life_values_record` takes values for a process the model already has under any id, and `life_breadth_record` can name such a process. A new process still needs a plain id, and the message now says which characters it takes.
- The `life_series_record` template that a carve of form cut gives back now writes the parts' keys the way a series takes them, for example well_being for well-being.
- `life_values_query` with maxPoints 2 or 3 now says which of the first, last, lowest and highest values are shown and which did not fit.
- In one `life_values_record` call, a process can be filed under a parent that a later entry of the same call opens.
- Recording a series reading again keeps the levels, place, processes and participants that other tools wrote to its Event, and replaces only what the reading itself said.
- When a reading that opens an answer of another series is given a label, steady or causes, which it has no Event to carry, the reply of `life_series_record` now names each of them under `notStored` and says why.
- Readings of one series that lie less than a millionth of the time unit apart, such as seconds in a model counted in years, are now kept as separate readings. A moment written with five to seven decimals, as the replies show it, still stands for every moment that rounds to it. When a reading replaces a stored one whose dates differ only past the sixth decimal, the reply names the dates it replaced.
- `life_series_record` now also corrects shares that miss one by less than a millionth, such as three of 0.3333333.
- `life_series_plan` keeps the edges of existing readings, and of the life they sit in, exactly as they are stored, so a slot at such an edge is no longer refused when it is recorded. `life_series_record` takes a date that differs from another reading's edge by less than a millionth as that edge, where it would otherwise refuse the reading as partly overlapping.
- Where a short reading lies across the edge of a month, quarter or year, the slots of `life_series_plan` end and begin where that reading does, so they can be recorded.
- The lines about people in the reply of `life_passage_write` say what is held throughout an Event that covers the moment told, as the short read of a moment in `life_model_questions` does, not the value dated before it.
- The initial value of a process also follows the value it was copied from when that date is told again by `life_passage_write`.

### Open questions and reviews of the model

- A note that says "sufficient here" about one record, for a question that only counts the model's processes, no longer stops `life_model_questions` and `life_revision_pass` from reading the questions. A note about the document root answers such a question for the whole model, as before.
- A "sufficient here" note now also answers the questions about unweighed causes, missing places, undescribed Events and participants without a life when it is about the records they concern, and the question where your understanding is kept when it is about the document root.
- A sufficient-here note about one record of a question that lists several (processes nothing moves, Events with no place, decisions not drawn, secondary people who share a question, and others) no longer closes it for the rest. A note about one of a person's processes with nothing in them now answers the question for that one.
- Answered questions no longer use up the places of a kind that is asked a few at a time (stretches nobody read, causes nothing weighs, reworded questions), so the next open one is asked.
- A model registered in this server process is no longer called one that was here before the round began when its first write is a carve; adding to it waits after 20 revisions with no area looked at, as documented, and not 10.
- Shifts in a person's readings (the jumps and the question what caused them) are read within one account and between readings of the same level, and a person's state at a moment is what the world holds; another's belief about them stands there only where the world holds no reading of the question.
- A person's state at a moment (`life_model_questions` with at, the scene context and the lines after a passage) gives the reading that covers the moment before a finer one that has ended.
- A process given a subject (`life_values_record` process.subject) is counted as that person's in what the work holds, and is no longer asked about as a driver of the world that nobody opened.
- `life_model_questions` no longer asks which Events move a person's age, so the processes it names under "no Event moves them" are those that need one.
- Answers to the breadth check and the review of areas no longer count as concepts, in what the saved work holds and for the question what the Events are instances of, until something in the model realizes one.
- When `life_breadth_record` refuses "modeled" for area:world, it says that no dependency, law or weighed cause is there and names only the tools that record them; when it refuses is unchanged.
- `life_model_questions` with at also shows the state of each person named in focus.people, by id or by name, when no reading of theirs is recorded yet.
- The review of areas counts a pair followed both ways whatever the ids of the two look like, and recognises a person who holds a number by id or by name, in any case; area:minds can then be answered as modeled.
- `life_breadth_record` stores the process given with an answer to an area of the review, as it does for other candidates; one the model lacks is still accepted, and the reply now says that the answer is recorded without it.

### Estimates, forecasts and the search through invented worlds

- `life_model_ingest` with `replaceExisting` no longer rewrites the weights of a forecast whose outcome is recorded; the reply names it and says how to store the later estimate beside it.
- Estimating a conditioned Cut again with `life_estimate_cut_shares` or `life_model_ingest` keeps the part it divides and says so; pass `conditionedOn: null` to make it divide the whole.
- `life_future_fork` respects a conditional forecast: its probabilities carry where the answer it is conditioned on holds, and elsewhere the branches fork without them and say why.
- With several accepted worlds in one model, `life_future_fork` places a premise in the world whose time it lies in, as `life_events_record` does, and extends only that world.
- `life_alien_worlds_import` takes more than sixteen worlds (or eight with models) with their regimes, and the search accepts its next step afterwards.
- `life_alien_worlds_import` classifies all the worlds a library may hold, also when that takes more than two hundred steps.
- `life_estimate_cut_shares` no longer shows the estimator the earlier answer to the same question on the same Event, nor the weight of the answer a conditioned question divides.
- `life_future_fork`, `life_future_list`, `life_future_load` and `life_future_compare` count every branch a forecast stage has when they give the unnamed mass, also when its answers were forked in separate calls, and the fork no longer says that only one answer is followed when the stage already holds another.
- A scenario's `eventCount` counts every event of its counter, also when several fall in the same step of the run.
- `life_estimation_response_submit` lists a contradicted observation under `strongerClaimConflicts` also when its stored time differs from the estimate's by a rounding step; `acknowledged` says whether the caller named it.
- The alien add-on finds a listed target term that has a hyphen, an apostrophe or another sign, or is written in a script without spaces; a task or world that names one is marked as not target-blind, as the guide says.
- `life_alien_worlds_import` takes a library whose export left out a world for naming many target terms.
- The frozen form of a forecast (`meaning-model-forecast/v1`) may shorten long meanings to their first words, ending in `…`, so that it fits in the 1,024 bytes of a provenance entry; the guide names that limit, and a longer entry is refused with its Cut, its length and the way to shorten it.
- `life_future_compare` counts the values, processes and series it does not show (`morePoints`, `moreProcesses`, `moreSeries`) and looks for what only some siblings follow among all of them; `life_future_load` counts the processes and series it leaves out (`moreValues`, `moreSeries`).
- `life_future_compare` and the sibling questions of `life_future_load` measure each branch from its own trunk revision, and the comparison names the trunk of each branch when they differ.
- Applies that are refused no longer add up to "Estimator receipt memory quota reached"; `life_model_ingest` without the needed distributions can be corrected under the same `requestId`.
- `life_alien_task` gives each builder slot of a search a seed word that no other slot holds.
- `merge` in the alien ontologies keeps a subject that was a member of one family and an alias of the other as a member.
- `merge` in the alien ontologies folds relations that become identical, so two families that stand in the same relation to a third can be merged without removing one first.
- `life_alien_worlds_import` keeps the classification of worlds recorded as aliases of a regime.
- `life_estimate_cut_shares` and `life_model_ingest` adopt a reviewed `proposalId` also when `replaceExisting` is added at apply.
- `life_estimate_cut_shares` and `life_model_ingest` say when the Cut in the way asks another question and advise an id of its own; a replaced question is named in `warnings`.
- Values recorded with `life_process_estimation_record` keep the evidence type (forecast for a later time), holder and uncertainty of the provider's claim; records already stored stay as they are.
- The provenance of a supplied distribution says when its own remainder was raised because the shares summed to less than one.
- World runs with more than about 125,000 samples are no longer lost, neither while they run nor when their summary or their `peak` or `minimum` is taken.
- `life_model_questions` inside a branch shows the answer the branch takes as `assumed`, no longer as the forecast's `outcome`.
- The plan for an approved observation more than 30 time units ahead no longer says `ready`; it gives the reason and the steps that reach it.
- `life_future_fork` accepts one more option for a decision stage that already has options, such as the waiting one it asks for, and `life_future_load` stops asking for a waiting option once the stage has one.
- `life_estimate_cut_shares` and `life_model_ingest` name a question or boundary over 1,024 bytes before the estimate is asked for, and warn about it in a preview.
- `life_estimate_cut_shares` warns, like `life_model_ingest`, when a Cut divides a part that carries under 0.05, and both see a small part of a part.
- `life_narrative_alignment_audit` gives `recordsLeftOut` and a warning when the graph holds more records than the 60 it checks.

### Texts and documents

- Several texts can be saved into one folder: each keeps its own files, and a part whose file name is taken by another text gets the next free one. `life_passage_write` now names the files it removed, and a repeated call saves the text as it is now.
- After a split or a merge only the text that is there now counts: the next passage is no longer held back as the start of a new stretch, and an Event told only by the old text is named as untold again.
- When `life_passage_write` names a document but a part that lies in another, the reply now names the document the text went into and says so under `leftOut`. No empty document is made.
- The counts of the text that `life_model_questions` gives for a saved work now follow a split passage into its parts.
- `life_revision_check` now gives the number found of each kind under `counts`, whatever `limit` leaves out of the lists, and a revision pass states those numbers.
- Closing a revision pass now names only the parts whose text changed. A part that moved or was renumbered counts as unchanged.
- After an edit, the records that still quote a removed sentence are now also found when the sentence stood after a heading, a blank line or a closing quotation mark.
- `life_narrative_save`, `saveTo`, the folder of a revision pass and the destination of a history export accept a folder reached through a symbolic link, such as `/tmp` on a Mac.
- `life_narrative_edit` merges a passage that was moved from another part with its new neighbour.
- `life_revision_check` now lists Events in which someone was added, left out or given another role, under `changed.participantsChanged`, with the passages, notes and later Events to review.
- After the import of a text with Windows line ends, `life_document_import` no longer advises a split at blank lines, which is refused there. It points to a smaller `targetBytes` instead.
- `after` in `life_passage_write` can now name a passage that came from a split; the new passage is placed right after it.
- When the first passages of a new document are refused, `life_passage_write` no longer leaves an empty document in the saved work, except where the refusal names that document so that the author or the route can be recorded in it. The same call, put right, can be sent again with the same `requestId`.

### Storytelling

- A thought recorded with `life_story_author_record` about a record of the author's life now lets a stretch of the text begin, as a note of `life_understanding_record` does. Drafts, contexts and world records still do not count.
- `life_story_chat_prepare` lists an undrawn decision under `openChoices` until its Event has ended, not only until it begins.
- `life_story_release` opens every passage the author's render shows, also those joined by `next` links. Where such a chain runs through text the render does not show, the reply says which passages stay closed and how to open them.
- In a graph with several stories, `life_story_world_record` and `life_story_scene_prepare` now go by the direction of the story they are asked about when they say that decisions were drawn after the director last held the world.
- `life_story_author_record` counts only the links the caller sends against its limit of 128, so a telling process can follow a long text. A phase can cover at most 1,000 passages, and the message for a longer one says so.
- `life_story_chat_prepare` puts a person's recorded values before those with only a starting value, gives `valuesOmitted`, `innerOmitted` and `courseOmitted` where something is left out, and shows what a process holds throughout an Event at any time inside that Event.
- `life_story_direct` without findings always reads the newest head of the graph you name, whatever its request id has recorded before, and gives that graph's `graphHash`, with `advancedFrom` when it differs from the one you named.
- Where the points of a life are in the model's own time, `life_story_trajectory_explore` warns about a missing beginning only when the first point comes after the person's birth in the model, also before year zero. Points counted from birth are compared with 0 as before.
- Story chat calls a person by the name `life_people_record` stored, or by the lead of the line that says who they are where it reads as a name ("Ana Berg, a nurse"; in a script without capitals, only where the line goes on after it). A name made from the id is used only where the model holds none.
- The `life_series_record` calls that `life_story_life_trends` prepares no longer share a series id between two people. With more than six people to follow, the reply says how many there are and names those without a prepared call (`development.withoutCall`).
- `life_story_chat_prepare` with `recent: 0` returns no earlier turns.
- `life_story_chat_prepare` takes a process as how someone speaks only where a word such as speech, voice or dialect begins, so an addiction or unpaid invoices are values again, and a person without a process for their speech is asked about.
- In `life_story_chat_prepare` a character's packet also hides later years written with a minus sign, in a model that has times before year zero.
- The record that `life_story_trajectory_explore` stores now gives `sampling.source` as `request_derived` where no seed was given, as the reply already did.
- The question about a route without a shock now says whether the model's shocks for each person are earlier, later, at other times, or not there at all.
- The question about a person's development now says that nothing about them is followed over time as shares, and that dated values are not counted there.
- The description of `life_story_revision_diagnose` and the modeling protocol now say that it names the first insufficient layer in the order model, cut, trajectory, then rendering, as it always did.
- After a route `life_story_world_record` points to the scene tools only where the server offers them; otherwise it says to write the parts with `life_passage_write`.

### The viewer

- In the viewer a process belongs to the person or thing its record names, so **Showing … ✕** keeps all of their processes. Before, a first name decided, and many processes were shown under someone else or under nobody.
- In the time views an Event longer than 30 years is named by the years its dates fall in, as in the Chart: August 1983 to mid-2026 reads "1983 – 2026" (was "1984 – 2027"). The Space view names the same month as the time views, and years before 1 CE as BCE.
- In the Graph a note about a dated value of a process is linked to that process, instead of to a red mark saying the record is absent.
- **Read full story** shows all of a document that is kept whole in its root: only its opening heading gives way to the title, where every first-level heading did. A line directly under a heading is shown as a paragraph, not as part of the heading.
- The colour key under the title holds for Events and decisions too: they are drawn in the colour of their owner's curves. Before, a person's Events could have the colour that the key gives to someone else.
- The address keeps the Event chosen under **Parts of** and the choice of Globe or Map while Processes, Tree or Terrain is shown, so the Chart and Space open with them, also from a view the model chose.
- When the viewer refreshes for a new revision, the Chart keeps the scale chosen under **Ranked for**, also in the control, and the parts across its top no longer appear a second time among the Events.
- The caption under the time views also follows **Focus** and the level of detail: it names only an Event they show. Before, with Focus on one life, it could name an Event of another.
- Before year 1 the clock, the axis, an Event's dates, the card of a chosen view, the Chart and Space name one and the same year, the one the date falls in, and write it as BCE: 2 September 44 BCE is "44 BCE" (the clock said "September 45", the axis "-44", the Chart "43 BCE").
- The details of a position in Space give its coordinates and its uncertainty with up to six decimals: a standard deviation of 0.002 degrees reads "± 0.002" (was "± 0"). A place that motion has carried along x, y and z keeps two.
- Choosing another model under **Model** also keeps the text on or off, big names, every row, the world above or below, the smoothing and the legend. Before, these six went back to their defaults.
- Names with a full stop in them, such as "Mt. Gox halts withdrawals", "Dr. Grey opens the clinic" or "St. Helena", are shown whole in the card of a chosen view, beside highlighted Events and in Space's list of places. Before, they were cut to "Mt", "Dr" and "St".
- Where two people share a first name, a link or a reload opens the life that was open, not the first one with that name, and the Tree and the time button give the whole name ("Joseph Clement's life"). So does a name that begins with a title ("Mrs Dalloway's life"). Older links open what they opened. The exception is a link with a word that 0.25.0 made from an id, where somebody else's name begins with that word.
- The viewer shows a person's name as `life_people_record` stored it, whatever its script or length ("Лев Толстой", "李白", "Ludwig Mies van der Rohe"), and any other record's name when it begins with a capital letter of any alphabet ("Øystein Dahl"). Before, such names were made up from the id. A person who was in the model before that tool named them is shown so where their life is called after them ("Ana's life").
- The viewer opens models with more than about 120,000 dated values. Before, making or opening the view of one failed with "Maximum call stack size exceeded".
- In the Chart, a part that is not stacked because it has a single dated value says so ("one dated value, so no line"; it said "no dated values"), and the guide's count of processes without dated values leaves such processes out.
- The short piece of text beside a search result shows the match also in texts with many "…", ligatures or fractions, and in Korean. Before, it could show another part of the text, or nothing.
- Typed into search, "30,000 to 10,000 years ago", "between 30,000 and 10,000 years ago" and "10-20 thousand years ago" open the stretch they name. Before, the first number was taken for a calendar year.
- In the reading panel, italics and bold also hold over a line that the source wraps, as in "_The Times / of London_", and stars with spaces around them, as in "2 * 3 * 4" or a scene break "* * *", are shown as they are.
- The search and the cards call a process without a curve by the name recorded with it ("Price of grain"), where they showed its id as words ("town p17"). A stored position is called by who or what stands there and in which Event ("Where Ada Lovelace is: …"). A name set in `viewer.json` still comes first.

### Reading a model back

- A long reason, label or title with an emoji or another rare character where the tool shortens it no longer ends the session. Shortened texts end on a whole character, and half of a character in a given text is stored as the replacement character.
- Reading a series counts its current readings only. Withdrawn ones are listed apart under `withdrawn`, with their stretch and reason, and a reading withdrawn for its wrong dates can be recorded again with dates that overlap the old ones.
- `life_series_record` records a `why` of up to 2,000 characters in any script; one over about 1,000 Latin or 500 Cyrillic letters used to refuse the whole call. A question longer than the engine's 1,024 bytes is refused with the field, its length and the limit named.
- `life_model_questions` no longer names a process outside the given access scopes through the record an answer of a Cut stands for. The answer and its share are shown without the link.

### Guides, commands and scripts

- `compact-snapshot.mjs` refuses the snapshot's own folder however its path is written. Through a link or in other letter case it used to overwrite the original. The sizes it reports are now in bytes.
- The open questions about a model name only tools that the server offers. With the default tools they used to point to some that come with add-ons, such as `life_meaning_query` and `life_series_plan`.
- The first reply of `life_memory_start` names only tools that the server has. Without the add-on `construction-archive` it used to name two that were missing.
- The starting prompts lead through tools the server has. With `estimation` alone, `life_general_modeling_start` gives the core text and the estimation tools; the storytelling and alien prompts say in one line which of the tools they name are missing, and with which add-on they come.
- The next step in a reply of `life_process_estimate` names `life_estimation_response_submit`, the tool that takes the claims, and no longer a name that does not exist.
- The scripts for the six forms, the release export, the npm package, the progressive-authoring example and the import of two Books also run when they are started through a link. They used to end without a word and with exit code 0.
- The guides say which add-on brings the world, candidate and trajectory tools (`legacy-world`) and the other low-level tools that the default core leaves out. They used to read as if every server had them.
- The link in the README on picking up earlier work leads to its section again.
- The guides give the right numbers for the records a model may hold (2,000,000), the collections of the Meaning Model layer (seventeen) and the PDFs of the release (four), and say which narrative tools the default core has.
- When a passage has no link to an Event, a refused edit and `life_revision_check` name a tool the server has: `life_narrative_edit` in the default core, the grounding tools with `construction-archive`.

### Known and not repaired

- A roll whose duration is a whole number of steps can take one step too many: 2.1 in steps of 0.7 takes four.
- A law that fires once, on crossing a threshold, does not fire when the crossing falls on the last step of an accepted roll. In the example `alien-search-loneliness` two planned events never happen for this reason.
- A world rolled back in time keeps a value observed later.

Repairing these would change rolls that are already stored, or the format of a query, so they wait for a later version.

## 0.25.0 — 2026-12-20

- Install the matching 0.25.0 engine and MCP package together. The viewer opens existing constructions and snapshots without a data migration.
- Select a record on the timeline and choose **Connections** to follow its links. Filter by type, search the links, inspect the evidence and use **Back** to retrace a path. **Every record** shows individual Cut answers and relation records.
- In the reader, choose **Trace passage** and select a paragraph to see the records behind it. **Read this passage** returns to the same part of the text.
- The timeline reuses work within a snapshot. Charts draw rows near the screen as you scroll. A paused scene can rest while the full reader covers it.
- Process details show the units and score definitions supplied by the model. Day counts with a declared calendar origin display as dates. A location linked to an Event no longer hides a time series for its subject.
- The opening view fits deep timelines more closely. Large colour keys fold away and the chart leaves more room for rows on small screens.

## 0.24.0 — 2026-12-15

- Install the matching engine and MCP package together. The server opens with 27 tools. Use the same add-ons as before for an existing construction.
- The paper now follows the December Market Mind forecast through a change in the evidence. The separate research edition keeps the issued forecast alongside the later assessment.
- Astra 6.3 at Persistent effort wrote the fourth *Book of Conditions* in one session on a development build of 0.23. The paper describes the writer’s own corrections to the 92,989-word draft and the three tool defects the run exposed. The separate construction corrects the event references and preserves the prose.
- The question replay script now finds the model at the exported graph head when the last edits are deltas. The source distribution includes the script, its tests and the replay guide.
- The native installer check now enables `construction-archive` for its engine status call. With the default tools, use `life_saved_work_list` to check persistence. The installation guides list the add-ons for memory, feedback, replay and estimation.
- Links to the manuscript now open the reader in the requested side or full view. Closing the reader removes the reading setting from the link.
- The two Book import checks now pass the five-minute request timeout to the installed MCP client. Large imports could previously stop after one minute.
- A short edit in a long manuscript no longer fails. The editor measured a request against the whole stored graph and refused any change once the graph passed 8 MiB. It now measures the request and the change it must store.
- The viewer can open the history of a long construction. It used to hold every intermediate world in full and crossed its limit. The engine now supplies the stored changes and the viewer plays them forward. A single snapshot is still limited to 64 MiB stored and 128 MiB decoded.
- `life_events_record` refuses an Event id that already names an Event at other dates. Use a new id for another occurrence, or give the existing start and end in `revises` to move the same Event with its links. Before this, the later Event silently replaced the earlier one.
- A link with `read=full` opens the reader in the Space view as it does on the timeline, and long words wrap in the reader on a narrow screen.

### Continuing a construction

- When an Event, breadth review or carve revises a model and successfully rebinds its graph, the reply puts the two hashes first. The graph includes any notes written by the call. A supplied revision check uses that final graph.
- The MCP tool `life_narrative_rebind` now asks before branching from a past graph revision. Use the current head to continue. Pass `allowBranch: true` for a deliberate fork. A retry of a successful request still uses its original receipt.
- A compact note can show exact words selected in `data.bodyQuote`. In an unfocused return without a time, linked interpretations can fill unused space after the existing reminders. Full notes and stored histories stay intact.
- In author mode, a long stretch in which all passages have identical links prompts a check for a change of scene or viewpoint. Shared links remain valid.

### Reading a recorded history

- In every mode, full and short `life_model_questions` reads can offer one optional `followThrough` question. It can point to an older reading at another scale, a possible consequence of a change, or shared words or dates worth checking. It leaves the model, open questions and revision requirements unchanged.
- Across modes, `life_model_questions` can bring earlier thoughts back alongside current evidence, including changes in the same holder’s observations. Follow `focus.processId`, `focus.conceptId` or `focus.cutId` to explore wider processes, kinds, examples and recorded alternatives. The read uses the supplied revision and leaves the original questions, direct thoughts and stored records intact.
- In a short `life_model_questions` read, each value now names its holder. When accounts disagree, the person a value describes and the person who believes it stay distinct. This is a display change. Existing histories need no conversion.
- `life_model_questions` includes people with a visible life process in the general inventory even if they have no standard character template. This adds no biography questions and leaves storytelling discovery unchanged.
- `life_people_record` takes either `born` or `observedFrom`. Use the latter when the history starts at a known time but birth is unknown. The life process then measures elapsed coverage. A separately attested age can be recorded on its own process.
- Linking an Event to the same observation preserves its uncertainty, attribution and note. Correct a bounded estimate with `life_values_record` before connecting the Event. A passage can attach an existing observation without replacing it.

### Reviewing evidence and settling forecasts

- A review can now follow the evidence behind one question. When a reading, its events, or a component of a reviewed judgment changes, the question becomes eligible for review again.
- A note about a single process now answers that process’s question. Other processes remain open.
- In `life_events_record`, a forecast with a declared settlement rule takes an observed or inferred result. A correction names the previous result, the previous answer and the reason. The earlier event stays in the model.

The third *Book of Conditions* was made with the 0.20.0 tool. The evidence review and forecast correction features came later. Their evaluation is separate from the construction of the book.

### Prepared as 0.20.0

**After a stretch of work the modeler asks itself where the model is weak: one wait, in every mode**
- The review of areas and the checklist of the two trees waited in one place only: in a story, where a new
  top-level part of the text began. A part can be any length, and a text may have none. In every other mode the
  review was shown and nothing waited, so work that was going well passed it by.
- The wait is now measured by the work done since the modeler last asked itself, and it is the same in every mode.
  A stretch of text is 2,000 words, counted in the order the text was written, whatever parts it has. A stretch of
  work on the model is ten revisions of it. The numbers set how often the modeler asks itself, never how deep it
  goes: an area is answered with what was found, and `later` with a plan or `not_modeled` with the reason is an
  answer as before.
- **Text** (`life_passage_write`). The first passages of a text wait for every area of the review answered once,
  for the checklist's additions to the model and, with the author add-on, for a thought of the author's. The
  passages that begin each later stretch wait for one area answered since the newest stretch began, for the
  checklist's additions since then and for the thought. A long chapter holds several stretches, and a text with no
  chapters has them too. Stretches are read from the stored text, with no new stored mark: its passages are grouped
  by the model revision each was written against, and the group that would take a stretch past 2,000 words begins
  the next. One call writes 3,000 words at most. The reply says ahead of time what the next stretch waits for
  (`stretch`, which was `nextPart`).
- **Work on a model, with or without a text.** After ten revisions with no area answered, the next area of the
  review leads every report, straight after where the pass stands (`leads` gives its place in `next`), and says how
  many revisions are left. After ten more, what adds to the model waits until one area has been answered:
  `life_values_record`, `life_events_record`, `life_people_record`, `life_series_record`,
  `life_importance_record` and `life_model_revise` with `change`. Every read passes meanwhile, and so do
  `life_carve_record`, `life_cause_record` and `life_breadth_record`, so an area can always be looked at and
  answered. A write that changes what the model holds of the area the wait names passes too, whichever tool makes
  it: it is the work the wait asks for. Without it an area the model holds nothing of could not be answered
  `modeled`, and one that an earlier round left for later, with nothing added since, could be answered only as not
  followed after all. So the order is the natural one: look, add there, then answer. One such write does not lift
  the wait; the answer does. Here only the asking waits: the step down the tree stays a line of the report,
  because holding the adding tools for it would refuse the calls that make it. A reply that carries no report
  gives the line as `askYourself`.
- **A return to work that is already there.** A round is the work of one server process on a model. For a model
  that was here before the round began, the next area leads from the first report, and adding waits after ten
  revisions in the round with no area answered. A text that was here before the round takes new passages or an
  edit once every area has been answered in this round: this held in a story and holds in every mode now.
  `life_revision_pass` step `model` waits for the review in every mode.
- **Done.** A report's `done` is false, and its first line says that the pass is not done yet, while an area of the
  review has not been answered in this round. What an earlier round left for a later one is named there as due.
- The short form of a write reply keeps the leading line besides its first three lines, so the review never takes
  the place of what the new values show.
- The instructions, the storytelling guide and the refusals say "stretch" where they said "part". The review's
  questions on the text and on the author ask about the latest passages and the text across its length, so they
  read the same for a text with no parts.
- **Could refuse where it did not before.** In every mode, also without the storytelling add-on: the first
  passages of a text, until every area is answered once (three to eight areas, by what the model and the graph
  hold); the passages that begin each 2,000-word stretch; a call of more than 3,000 words; new passages or an edit
  of a text that was here before the server process started, until the whole review has been answered again; the
  six adding tools after 20 revisions with no area answered, or 10 after a restart; the model step of a revision
  pass. In a story, a chapter longer than a stretch now waits inside itself.
- **Upgrading.** Stored models and texts need nothing. A client that read `nextPart` reads `stretch`. Work made
  before this release meets the review as a new round on its first return.

**Looking things up without reading the model whole**
- An agent that needs something it recorded earlier had three reads: the outline, a process's values, or the whole
  definition. None returned one record. In a whole first draft of 10 December the writer searched its own session
  record 60 times instead: for the wording and answers of a series it wanted to extend, for the fields of a
  relation it had to write by hand, and for an Event and a Cut by id.
- `life_model_inspect` now looks things up. `ids` returns exact records whole, as the model stores them, each under
  the name of its collection, with what it refers to and what refers to it; an id the model does not hold comes back
  under `notFound` with the nearest ids. `text` searches every record by words and returns one line per match;
  `from` and `to` keep the records of a span of time; `collections` lists one kind of record. These read every
  collection of the definition: Events, Things, Cuts, relations, bindings, concepts, cause questions, and beside them
  processes, what each is part of, dependencies and laws. A reply holds at most 36,000 characters and says how to
  get the rest. The Events, Cuts and links that make up the readings of a series are counted in a search and not
  listed; `series` reads them.
- `series` reads the series of readings (`life_series_record`): whom each follows, its question, unit and answers,
  every reading with its stretch of time and shares, and the stretches no reading covers. An empty list lists every
  series, which `text` narrows.
- The summary and the whole definition (`includeDefinition`, paged) are unchanged, for when all of it is wanted.
- `life_series_record` extends a series the model holds by `series: { id }` alone: its question, unit, answers,
  remainder and the answer it opens are taken from the model. A series the model does not hold still needs them, and
  a reworded question under the same id is still refused, now saying that the id alone is enough.
- `life_events_record` takes `realizes: { cut, answer }` on an Event: it is the drawn answer carried out, linked
  from the Cut's Event as the realized continuation. This relation used to be written by hand with
  `life_model_revise`. A Cut has one realized continuation, so an Event given later for the same Cut takes its
  place, and the reply says which Event it replaced. `life_direction_draw` names the field in its next step.
- `life_values_query` with `processIds` adds `about`: what each process is (its meaning, bounds, named states or
  scale anchors, whom it is about, what it is part of).
- Where an engine refusal names a missing or unknown field, it now says how to see a stored record of that kind.
- `life_model_questions` lists a few positions and place histories, those that need attention first, and no longer
  every one: a model with a hundred positions made one read 60,000 characters. `holds` gains `lookUp` (how to find a
  part of the work again) and, with an author whose life is a model of its own, `author` with that model's hash.
- `life_model_outline` listed, beside its text, the model basis of every note it showed: two hashes and a sentence
  each, which on a long work doubled the reply past what one message holds (104,000 characters where the text was
  45,000). It lists the first 12 and counts the rest; each note's line in the text still says its basis.
- A repeated text's pointer named `life_context_reset`, which the lean core does not offer. It now names a read the
  surface has.
- The short tool descriptions of the lean core grew from 5,945 to 6,339 characters, to name these forms.
- **Upgrading.** Stored models need nothing. Nothing here refuses what was accepted before.

**The viewer on saved work**
- `meaning-model-mcp --viewer` opens the viewer on saved work with no assistant connected. It copies the store
  named by `LIFE_SIM_STATE_FILE`, reads the copy, prints a local link and stays until it is stopped; the store
  itself is never opened, so it can run beside a server that is working. `--scopes=a,b` gives the scopes to read
  with (default `author`) and `--graph=<graphHash>` one exact revision in place of the newest saved work.
- A note about records of the model (`life_understanding_record`) is recorded against the model as it is now: where
  the model was written to after the graph was bound, the graph is bound to the newest revision first, and the
  reply says so under `rebound`. `exactRevision` keeps the graph given.

**One tree of processes**
- A person recorded with `life_people_record` has their life as a process too: `<person>.life`, the person's age,
  with each of their processes filed under it by a decomposition edge. What the person template lays out (the slow
  processes, the inner carve, the relationships) is filed as parts of the life; a process of the person's own sits
  there by a membership view.
- A process opened by `life_values_record` with no parent named is filed for now, by a membership view, under its
  subject's life, or else under the whole: the seed's root process, or the one process with nothing above it that
  already has parts. Where a model has no such whole, nothing is filed, and the report's line about processes with
  nothing above them asks for it as before.
- A membership view says where a process sits for now. Naming a parent for it (`process {parent}`) files it there
  under the same edge id, where that used to be refused; an edge that divides a whole into its parts is still
  moved only by `life_model_revise`. Filing the whole under a process that sat under it for now makes that process
  the new whole.
- The values report names what sits directly inside the whole for now and asks what each is part of, or which
  whole between connects several of them. The line is shown when the list changes and on every third revision.
  Where they belong directly inside the whole, `life_breadth_record` with the candidate `tree:loose` records why,
  and the line stays away until half as many again sit there, and at least two more.
- The seed's root is known as the whole by its reference frame as well as by its id, so the id can be changed.
- `life_model_register` called with a `requestId` alone registers nothing and returns the seed to fill in, so a
  model in the lean core has its one root from the first write.
- The line about processes with nothing above them is shown from two such processes, where it took four.
- A process filed by a membership view is not added up with its parent's parts. `life_carve_record` gives it back
  as a part to file, where it used to say to move it by a revision. A life's age is left out of the time schedule,
  the Events passed over, the colliding numbers and the least a person needs.
- **Upgrading.** Stored models need nothing and are changed only when written to: a person recorded again gets
  the life process and the links then.

**What exists and where: Things, places and positions with the small Event tool**
- A whole first draft of 10 December held 19 people and nothing else that exists: no other Thing, no place,
  nothing with coordinates, and no Event that happened anywhere. The grammar had all of it, and only a whole-model
  revision could write it: `life_events_record` gave every Event no region.
- `life_events_record` takes `things`: what exists that is not a person, each with a `label` and a `kind` (place,
  institution, household, machine, document, object, or your own word), an optional `start` and `end`, and `within`
  for the larger Thing it is part of. A Thing is a referent with a lifecycle Event; a Thing within a Thing is the
  containment of those Events. With no span of its own a Thing lasts as long as what it lies within, or as the
  world. A call may give Things alone.
- A place is a Thing of kind place. It may declare a `frame`, in words (where the origin is and which way x and y
  run), with a `unit` (default m). An Event takes `place`: it is bound to the place (`located_in`) and carries the
  place's name as its region.
- `at` says where someone or something stands, as `[x, y]` or `[x, y, z]`: on a Thing, in the frame of the place it
  lies within; on an entry of an Event's `people` (which may name Things too), in the frame of the Event's place. It
  is stored as a position that does not move, bound to who stands there for that interval. Coordinates with no frame
  to measure them in are refused, with what to give. An Event in a place with a frame, and nobody placed, gets one
  pointer asking where each one stands.
- The open question about moments with no place asked only about Events that carry Cuts, and readings made with
  `life_series_record` are not such Events, so it never came up. It now also asks about every Event someone takes
  part in, and names the fields that record a place.
- A position is a placement, not a process followed over time: the tree of processes, the outline and the count of
  what a saved work holds leave positions out and say how many there are. In the viewer's space view a position is
  named by who stands there and carries its place.
- In the review of areas, a person who weighs causes of their own (`life_cause_record` with the person as holder)
  counts as holding a view of their own, and the area names the tools that record one. An area read from the
  Understanding Graph says that its answer needs `graph`.
- **Upgrading.** Stored models need nothing. The reply of `life_events_record` adds `things` and `positions` only
  when a call records them.

**The review of areas, and what is left for a later round**
- The checks after a write each look at one thing: one process, what no process follows, the tree read whole. None
  asks whether a whole kind of thing is missing. The draft above passed them all.
- The review of areas asks that, of the whole model: places and where everything is; Things that are not people;
  people across their whole lives; what each person believes and what lies between them; the world beneath; and,
  read from the Understanding Graph, your own thinking, the text against the model, and with the author add-on the
  author. For each it says what the model holds, counted, asks what a count cannot show, and names the tool to look
  with and the tool that records it. The modeler looks into it; the counts answer nothing by themselves.
- `life_model_questions` returns the review whole (`review`). The report of a write names the next area, one write
  in three, while any area is unanswered or was answered in an earlier round.
- An area is answered with `life_breadth_record`, candidate `area:<key>`: `reason` says what was found, and the
  answer is `modeled` (the model now holds it; refused while it holds none of it), `later` with `plan` (what will be
  added there in a later round), or `not_modeled` with why it is not followed. With `graph`, an answer left for
  later is also a question note there. Nothing is counted towards a quota.
- What is left for a later round is the plan the next round starts from. A round is the work of one server process
  on a model. On return, `life_model_questions` lists the plan under `holds.leftForALaterRound`, the review marks
  each earlier answer as an earlier round's, and what was left comes first. Leaving the same area for later again
  with nothing added there is refused, with the two ways on: add to the model there, or say why it is not followed
  after all.
- **In a story these wait** (the storytelling add-on; in every other mode the review is shown and nothing waits).
  The first top-level part of a text waits for every area answered once. Each later part waits for one area looked
  at and answered since the part before. A text from an earlier round takes new passages or an edit once every
  area has been answered in this round. `life_revision_pass` step `model` waits for the same, and its steps name
  the areas and what was left.
- **Upgrading.** Stored models need nothing. A story draft made before this release meets the review as a new
  round on its first return: every area is unanswered, and its text waits for them.

**In a story, the people are held to the least a life needs**
- In a story the report said in every reply how many people lacked the least a life needs, and that they come
  first. Nothing waited on it. In a whole first draft of 9 December the line was shown 58 times and all 16 people
  still lacked it at the end: for fourteen, what they want, expect, fear and feel was read once and never followed
  over the life. The text was thin in the same places.
- While any person lacks the least a life needs, the first passages of a new top-level part (`life_passage_write`)
  now wait until one person has been given it since the newest part was opened. A carve no longer stands in for a
  life while a person lacks it. So that the lives do not crowd out the world, two parts in a row do not open
  without an addition to the tree that is not a life, while the checklist asks for one. When every person has the
  least, the earlier rule holds again. The reply to a passage write says it ahead of time (`nextPart`).
- In a revision pass (`life_revision_pass`), step `model` used to pass as soon as the model had changed at all: one
  value was enough. In a story it now also waits until every person has the least a life needs, by the coverage
  report's own count, and a `modelUnchangedReason` does not stand in for them. Step `notes` says so ahead of time,
  with the count (`simulationGaps.peopleLacking`).
- Outside the storytelling add-on nothing changes: the people check names who lacks what and holds nothing.
- **Could refuse where it did not before.** A story whose model holds people who lack the least a life needs: its
  next chapter, and the model step of its revision pass. A referent recorded as a person that is not one (an
  institution, a machine) is counted among the people; record such a thing as a Thing.

**With an author, a new part of a text waits for a thought of the author's**
- With the author add-on, the author was joined to a text once, before any of it was written (the `author_reader`
  stage). After that nothing tied what the author thinks to what was written: in the stored graph of a whole draft
  of 8 December no passage named a note, and no note of the author's was joined to any part of the text.
- The first passages of a new top-level part now wait until one of them draws on (`inspiredBy`) a note that is tied
  to a record of the author's life and that no passage has drawn on before. A note is tied to the author's life when
  it is about (in any relation) a record of the life model the author's record names, in any revision of that
  model; or, when the author is a person of the model the graph is bound to, about a process of theirs, its values,
  an Event of their life or one they take part in, or a Cut read on such an Event. The author as a referent and the
  life model as a whole tie nothing. Who holds the note is not asked.
- Each part then has one path from its text, through what the author thought, to the life the thought came from.
  Nothing is judged but whether that path exists: not what the thought says, and no number of thoughts. Where the
  author's life cannot be read and the author is no person of the bound model, nothing waits.
- The refusal is the same one that names what the part waits for from the model, and says how such a note is
  recorded. The reply that records the `author_reader` stage says it ahead of the first part, `nextPart` says it
  ahead of each later one, and the author instructions say that the thought shapes what a part notices, chooses and
  leaves unsaid: the text itself need not speak of the author.
- This refuses text that was accepted before, with the author add-on only.

**A new part of a text waits for the model's checklist**
- The first passages of a new top-level part (`life_passage_write`) wait until the model has gained an addition in
  answer to the questions its values report asks, since the newest part of the text was opened. While the report
  asks about the tree of processes, the addition is to the tree. A division is a carve with two or more parts
  followed over time (or, carved as the answers of one Cut, a series with those answers read over two or more
  stretches), or a person given the least a life needs. The other additions to the tree are a process followed over
  time under which two or more processes are filed that had nothing between them and the top, when it is a process
  of something that exists in the world (its subject) or a part of a recorded carve; a new whole opened with parts
  that are followed over time; and a process named by a `modeled` answer to the breadth check or the whole-tree
  review that has come to be followed since. A count or a list of what is filed under it connects nothing.
- While the report asks where something can be divided (in a story, who lacks the least a life needs; the deepen
  check; the divisions with no recorded carve), two parts in a row do not open without a division. A process
  already divided by filing processes under it counts once that carve is recorded. Followed over time means values
  at two or more dates, or levels in two or more Events.
- While the report names an Event whose causes nothing weighs (the cause check), a part waits as well for the causes
  of an Event weighed with `life_cause_record` since the newest part was opened. Neither stands in for the other: an
  addition to the tree does not answer the cause check, and causes weighed do not answer what is asked about the
  tree. A dependency between processes answers neither.
- A reason to add nothing (`keepWhole`, `not_modeled`) settles its question and opens no part, and more dates,
  Events or readings are no addition. Nothing is counted but whether one addition exists: no depth, no number of
  processes. When the report asks nothing, nothing waits. The refusal comes before anything is written, names what
  opens the part and quotes the questions as the report words them. A part that waits for more than one thing is
  refused once, with all of them named.
- This holds for every text written with `life_passage_write`, not only stories. A text with one top-level part, or
  with its passages directly under the document, is never held. In a run of 8 December a writer was asked the
  deepen check 26 times and the breadth check 31 times while writing twelve chapters, and answered with one carve.
- The reply to a passage write says ahead of time what the next top-level part would wait for (`nextPart`), all of
  it in one line.
- The storytelling instructions say that the text itself never mentions the model, its processes or the tools.
- The short description of `life_cause_record` on the core surface said it records causal links between Events or
  processes. It now says what the tool does: it weighs the causes of an outcome Event against a contrast, by reading
  the outcome as it was and without each cause.
- The values report has a cause check among the lines the short form of a reply keeps: the most important outcome
  whose causes nothing weighs, in the words `life_model_questions` already asked it in.
- The whole-tree review and the refusal say where a gain is often missed: a person's whole life before the work
  begins, how an ordinary person spent an ordinary day at that time and place, what led to an Event the work takes
  as given.
- Required Author Mode asks that the author be drawn, not picked: three or four different lives that could have
  written the work go into one Cut (`life_series_record`), one is drawn (`life_direction_draw`), and that life is
  modeled. The description of `life_story_author_record` says so too. Nothing refuses an author who was not drawn.

**A lean core by default**
- The server starts with 27 tools where it started with every tool. They register and revise a model; record
  values, series, Events, people, carves, causes and draws; keep notes and your own text in the graph; answer the
  breadth check and the whole-tree review (`life_breadth_record`); and read the model back (`life_model_questions`,
  `life_model_inspect`, `life_model_outline`, `life_values_query`, the viewer). The complete
  instructions are read with `life_modeling_read`. No tool was removed: the others come with an add-on named in
  `MEANING_MODEL_ADDONS`. `MEANING_MODEL_SURFACE=full` offers them at once, with the story, alien and forecasting
  tools still named as add-ons, as in 0.19.0.
- The add-ons, each off on the core unless named:
  - `storytelling` adds no tool on the core. It makes `life_passage_write` wait for the author and the route and
    show the model's largest jumps, as described below.
  - `author` adds `life_story_author_record` and `life_story_world_record`, and `route` adds
    `life_story_world_record`. Each can be named alone.
  - `storytelling-pipeline` adds the story tools of earlier releases (`life_story_*`): the staged way that holds
    the prose until the lives are deep, scene review, story chat and `life_story_feedback`.
  - `construction-archive` adds `life_modeling_context`, `life_engine_status`, the validation and export of a
    model, the graph's register, revise, batch and query tools, grounding, reviews, and the export, import and
    replay of a whole construction.
  - `memory` adds the `life_memory_*` tools, `lenses` the `life_lens_*` tools, `estimation` the estimation and
    writer-contract tools, and `legacy-world` the world, candidate and trajectory tools.
  - `alien` and `forecasting` are as before. `revision` is new and described below.
- **Upgrading.** A client set up for 0.19.0 that calls a tool outside the core finds it missing. Name the add-on
  that holds the tool, or set `MEANING_MODEL_SURFACE=full`. Stored models and graphs need nothing.

**Notes tied to dated values**
- A note in the graph can be tied to a dated value of a process (a `value_series` anchor) with the reason why, and
  a note can be nested under another (`parentNodeId`). `life_revision_check` names the notes whose value has since
  changed, and `life_understanding_read` comes back into a graph by its open questions, tensions, hypotheses,
  predictions and decisions. A graph that uses such an anchor needs version 0.20.0 or later. Models and graphs made
  before keep their hashes.

**A third Book and a revision pass**
- A third *Book of Conditions* is included as `examples/book-of-conditions-third/` and
  `output/pdf/the-book-of-conditions-third.pdf`: the PDF, the manuscript, the complete
  construction (275 graph revisions, 195 model definitions), the task, a publication manifest and an import check.
  Claude Opus 5.5 made it on this release, on one commit, in three turns: the task, `Continue.`, and `Continue.` In
  the second and third turns the writer opened the revision pass below by itself, with two and then three readers
  it started. The second Book stays published beside it.
- New revision passes attribute reports to the readers named by the caller and preserve the submitted text.
  The tool counts submissions without claiming that it verified a reading or a word-for-word transcription.
  Existing constructions, including the third Book, retain their original citations and hashes.
- The second Book's import check starts the server with the full tool surface. On the lean core it asked for tools
  the default surface no longer offers and failed at its first call.
- A simulation-first revision pass can be run from the tool. `MEANING_MODEL_ADDONS=revision` adds
  `life_revision_pass`, off unless named, in four steps (`open`, `notes`, `model`, `close`). `open` writes one file
  for fresh readers that the caller's own harness starts. `notes` keeps the reports as submitted in the graph and
  returns the open questions and the task to deepen the world model before editing text. `model` waits for the
  review of areas and, in a story, for every person to have the least a life needs. On a changed model it runs
  `life_revision_check` and returns up to 20 affected passages and 12 affected notes. On an unchanged model it
  records a required `modelUnchangedReason` and skips the check. Where a note conflicts with the model, the model
  decides. `close` counts what changed in both the model and the text. The tool starts no
  reader and judges nothing; with no way to start a reader the pass is recorded as having had none. One pass is open in
  a folder at a time. With the add-on on, the server's instructions and first-return `holds` note name the pass, and
  `life_model_questions` says under `holds` whether a pass is recorded on a text.
- **A revision begins in the model, and the questions about processes say what is there.** The opening instructions
  are those of the lean core, unchanged. `life_model_questions` asks early about a person whose processes no Event
  moves (`formative-missing`). It no longer says that a process with dated values holds only a starting value
  (`process-unobserved`), and asks apart about a process whose values change while no Event moves it
  (`process-unmoved`), naming the largest change of each. It no longer calls a `life_people_record` process empty when
  Events move it (`process-empty`). The people check requires at least one Event that moves a person's processes, so a
  life of values with nothing that happened in it is not complete. `life_narrative_edit` says once, at the third text
  edit in a row with no change to the model, that a change of meaning begins in the model (`simulationCheck`); it says
  so again only after the model has changed.
- `life_values_record` is described whole again. Its description passed the 2,048 characters a client keeps in
  0.19.0 and was shortened by rule, and the rule took the `?` of an optional field, as in `{time, value, lower?}`,
  for the end of a sentence and dropped the text before it, so the shapes of a dated value and of a level were
  missing from what an agent was shown. A description shortened by rule is now the opening of the complete one, word
  for word, and a test holds it to that.

**Work goes in passes**
- The one statement of when to stop, given in the server's instructions, start-here, the modelling protocol and the
  storytelling guide, now says to work in passes and rest between them. A pass is one stretch of work with one aim,
  small enough to go deep in; a large work is many passes, and no pass aims at the whole of it. A story's first
  passes write no prose (the author as a whole life, then the world and every person in it as a whole life); after
  them a pass is a scene or a chapter. When a pass is done the agent stops, reports, and leaves the rest for another
  pass, which begins by reading what the saved work holds (`life_model_questions`). Before, a story's pass was done
  when "the agreed prose" was delivered, so a whole book could be one pass. What a pass is measured by is unchanged.

**An author is a whole life before the first page**
- With the `author` add-on, `life_passage_write` waits until the recorded author is a whole life; before, it waited
  only until an author was recorded. The author is measured in the life model their record names, by the least every
  person in a story must have: the nine slow processes with values over time, a process of their own, an Event that
  moves their processes, and readings across the life of what they want, how they see its fulfilment, what they see
  as threatened and what they feel. The refusal comes before anything is written and names what the life lacks, the
  model it is in and what to do: deepen the life, record the `author_reader` stage again with the new
  `lifeModelHash`, and send the passages again. The author's line in every reply to a passage then says how many
  questions that life leaves open, with the hash to read them by (`life_model_questions`). Without the add-on nothing
  changes.
- **Upgrading.** The next passage written into a document whose recorded author is below that measure is refused
  until the life meets it. Edits of text already written (`life_narrative_edit`) are not held.

**A short reply to a write**
- A write used to come back with the whole coverage report and eight open questions, 12,000 to 22,000 characters
  each time. In a story run of 24 November a writer on Opus 5.5 answered that by batching its work into a few very
  large calls of raw model changes. A write now replies in short form: every count, the report's first two
  directions whole (where the pass stands, and what the new values show), every contradiction, and three of the open
  questions; the same values write came to 3,700 characters where it had been 22,000. Nothing is dropped from the
  model. `life_model_questions` returns the whole report and every question, and `MEANING_MODEL_REPLIES=full`
  restores the long replies.
- The short form also keeps every line of the report that points down the two trees, wherever it stands: the
  processes with nothing above them, what sits under the whole for now, the deepen check, the breadth check, the
  whole-tree review, the divisions with no recorded carve, and the coarsest stretches of time. The replies of
  `life_events_record`, `life_people_record` and `life_series_record` carry the line about divisions with no
  recorded carve as well.

**A thought goes in as small as it is**
- `life_events_record` says what happened: many Events in one call and one model revision, each with a label, a
  start and an end, who took part, the processes it moved (a value at its start and at its end), the Events it
  follows from, and what a person concluded from it, stored as a note in the graph. No model records by hand.
- `life_series_record` takes several series in one call (`many`), each with its own subject, as one revision, so the
  inner lives of a whole cast go in at once. The single-series form is unchanged.
- `life_people_record` says who someone is, across their whole life: many people in one call and one model
  revision, each a referent with a life from birth to death or to the end of what is modelled. By default each gets
  the nine slow processes of a life as 0 to 10 scales held inside the life, an Event for the Cuts of their speech,
  and a starting carve of how they respond (trust, safety, worth, agency, feeling, self-image), with first guesses of
  their values in compact pairs and the relationships that mattered as processes of their own. Recording a person
  again adds to them. Five people come back in under 5,000 characters; a scaffold of fifteen people had come to
  316 KB. A person recorded this way, given values, counts in the coverage report's people check as a scaffolded
  person does.
- The open questions ask of a principal whose processes have values and whom no Event moves which Events made them,
  and of a principal whose way of responding nothing follows how they respond. Neither changes when a pass is done.
- `life_passage_write` puts your own text into the narrative graph in small passages, each linked to what it tells.
  In the story run of 24 November the writer kept each chapter in a file and brought it in with
  `life_document_import`, which is for a text someone else wrote: the chapters became source segments cut by byte
  count, left out of the manuscript, with eight links for one chapter and none for the next. A passage (one to three
  paragraphs that do one job) now goes under its part (a chapter, a section, a scene; a part may hold parts), linked
  to the Events it tells, the people and processes it shows and the notes it draws on, in one graph revision. The
  passages render in order, `life_revision_check` names them when an Event they tell changes, and
  `life_narrative_edit` splits and moves them. The reply gives the passage ids, their word counts and a few
  questions from the model. `life_document_import` now says it is for a text you did not write.
- Text can start its own graph: `life_passage_write` takes `modelHash` with `document {id, title}` in place of a
  graph, so no graph is registered by hand. A part's title renders as a heading before its passages. Its reply asks
  one question for each Event and person about what the passage changed. `life_events_record` takes a person by the
  name `life_people_record` made their id from.

**Writing and modelling alternate**
- Going back into the model between scenes costs no review. A depth review recorded with
  `life_story_model_depth_record` keeps authorizing scenes on later revisions of its model while every model record it
  read is still there. Before, any change to the model made it stale, so a writer who guessed one new value had to
  review again before the next scene, and writing on a model that stood still was the cheapest path. What the review
  read in the story (the plan, the dossier and the context) is held exactly as before, and a review that cited a model
  path outside any record still holds for its exact model only.
- A scene commit's reminder asks what the scene changed: a value at that moment for the processes of everyone
  present and of what the scene touched, with `life_values_record` and `life_series_record`, guessed where it is not
  known; a new process for anything the scene showed changing that none follows; and, for a person, a place or a thing
  the model holds only as a sketch, the whole of it sketched first.
- The storytelling guide says at the scene step that writing and modelling alternate: the large lines and every
  person's whole life are sketched first, a scene is written from the model's state, what it changed is guessed back
  into the model, and the next scene is read from the world as it then stands.
- A passage can carry what its Event changed and what someone concluded from it: `changes` and `concluded` on
  `life_passage_write`, with the meaning of `moves` and `concluded` in `life_events_record`. One call then stores one
  model revision for all of them, binds the graph to it, writes the conclusions as notes and then the passages, and
  replies with the new `modelHash`. In a story run of 25 November a writer wrote seven chapters as passages and went
  back into the model once; every reply asked what each scene had changed, and it never answered.
- The reply to `life_passage_write` shows the world at the moment just written instead of asking: where each person of
  the passages stands then (a few processes with the value held and since when, and a decision still open), the
  Events nearby that no passage tells yet, and how many passages were written since the model last changed.
- A link that cannot be written no longer costs the prose. An unknown person, process, note or Event among others, a
  value outside a process's bounds or a state it does not have is left out and named under `leftOut`, with the fix,
  and the passages are written. A passage that tells only unknown Events and gives no reason is still refused. In the
  same run one unknown process id sent a 2,500-word chapter back to be written again.
- `life_passage_write` writes against the model as it now stands. Values, people or Events recorded without a graph
  move the model and leave the graph bound to the revision before them; the passage tool then binds the graph to the
  newest revision on that line first. A passage can tell an Event recorded a moment ago without a rebind, and what it
  changes is a revision of the newest model, so it no longer starts a second line of the model behind work recorded
  since. Every reply names the `modelHash` the graph is bound to, which is the hash the next model write builds on,
  and says in one line when the graph was behind. Editing a graph without the scope its notes are under now says which
  `accessScopes` to give.
- The opening instructions and the opening of the start-here guide are as released again: the process breakdown sets
  the least depth every model must reach, with conceptual decomposition recorded by `life_carve_record`. An earlier
  wording on this branch had replaced that with "this is not a procedure to follow"; a writer given it made no author
  and used decomposition once in a whole novel.
- With the storytelling add-on on, `life_passage_write` also waits for the story's route (the `route` stage of
  `life_story_world_record`), which the tool already ties to the model's largest jumps: the largest shifts in what a
  person wants, expects or feels, the shocks that change the most, the least certain decisions. Each reply then shows
  the largest jumps no passage tells yet, and names a passage that tells an Event no part of the route renders. A
  story is a consequence of the model; in two runs of 25 November the writer decided each chapter, wrote it, and
  recorded what moved afterwards, because the passage tool let it.
- With the storytelling add-on on, `life_passage_write` writes no text until the document's author is recorded (the
  `author_reader` stage of `life_story_world_record`), and each reply leads with the author beside the people of the
  passages: who they are, why they write this story and what they are figuring out by writing it. A call with
  `modelHash` and `document` and no passages only starts the document, so the author can be recorded first. Without
  the add-on nothing changes. In a story run of 25 November the writer put a whole novel in through
  `life_passage_write` and never made an author; the story steps would have asked for one, and this tool did not.
- `life_direction_draw` records a draw without a rebind by hand. A graph bound to an earlier revision of the model is
  bound to the drawn one first; a graph already bound to a later revision that holds the same Cut records the draw
  against that revision; `record.graphHash` may be an earlier revision of the graph; `record.rootId` defaults to the
  graph's one document root; and draws sent together are recorded one after the other. In a story run of 25 November
  the writer rebound the graph by hand 19 times before draws, and two draws sent together split the graph.
- `life_people_record` no longer refuses a whole call for one thing it cannot write. A relationship that names no one
  person, a value outside its scale, a second value at one time and a value for a process the person does not have
  are left out and named under `leftOut`, and the people are recorded. A person is found by their recorded name, and
  by part of it when only one person fits. In the same run one relationship that named a person by her name, where
  her id was her own, sent a 21,000-character call back to be written again.
- `life_narrative_save` writes a document's text from the graph to Markdown files: the whole document and one file
  for each top-level part, numbered in reading order. `saveTo` on `life_passage_write` does it in the same call. A
  later save replaces only files it wrote that were not changed since, and leaves any other file as it is. In the same
  run every chapter was sent twice, once as passages and once as a file.
- `life_people_record` shows the inner layer in its own shape: its description carries a complete example call whose
  values guess two or three inner processes beside the slow ones, and the reply says, once for each person and only
  when it is true, that nothing yet says how they meet what happens to them. The questions about values that start
  late in a life are gone.

**The numbers come before the text**
- The model's jumps now read plain numbers. They were read from Cuts alone (shifts in what a person wants or feels,
  shocks, close decisions, divergent readings), so two recorded values meeting were seen by nothing. In a story run
  of 25 November the cost of a page of tables by hand fell from 4.5 to 3 shillings while the cost by the engine rose
  from 5 to 9; the office shelved the engine there, the book got one of its best lines, and no jump named it. Four
  collisions are jumps now, each in the shape every jump has: two values whose order changes (`crossing`); one value
  rising while another falls in the same stretch (`opposite`); one person or thing arriving at the top of one defined
  scale and the bottom of another at once (`extremes`); and, where the graph's draws are given, a draw that landed on
  its least likely answer (`draw`).
- Values are read against each other only where the model relates them: about one subject, filed under one parent,
  one relationship from its two sides, or one measure about two subjects the model has meet in an Event. A change of
  order between two subjects counts only where both values move, so one person's loss is not told once for everyone
  it passes. A value read off the line between two recorded values is given as "about". A collision no Event carries
  says "No Event holds this yet", so it can be recorded as something that happened.
- The largest jumps keep a third of their places for these collisions, since the sizes of different kinds of jump
  are not on one scale. `life_model_questions`, the story route and the passage replies show them as they show the
  others. A route that was accepted before is accepted now: it is asked why only where it renders none of the
  largest jumps and none of the largest read from Cuts.
- `life_model_questions` with `at` returns what is colliding at that moment (`colliding`), and each person's state
  there now carries how they speak then (`speech`): the latest reading of the registers under the Event that holds
  their speech, with the note recorded on it. With `moment: true` the reply is only that, in short form: what is
  colliding, and each person in a few lines (the values nearest a change first, and how they speak). For two people
  of that run's model the whole read is 65,000 characters and the short one 3,200, small enough to ask before each
  moment is written. In that run the registers of four people were recorded and none reached the page.
- The reply to a write no longer computes the jumps it does not show.
- Collisions reach the writer cleanly when numbers are recorded and while passages are written:
  - A broad top-level umbrella parent (the root `world` process, or an unsubjected root whose children are themselves
    parents) now pairs its children only where they share an empirical unit, so background trends in different units
    (such as cholera deaths against the bank rate) are no longer reported as collisions while a single thing with many
    leaf measures, same-unit siblings, focused sub-parents and same-subject pairs still are.
  - Empirical value series now floor their move scale at half their peak magnitude, so a nearly flat series (such as
    1.10 to 1.13) cannot pass for a sharp move.
  - `life_passage_write` looks past the top five jumps before filtering out told ones, drops Event-less collisions
    whose stretch ended before the story's current horizon so pre-story backdrop cannot sit in every chapter's reply,
    and prefers untold jumps within or ahead of the route's start over earlier backstory.
  - `life_values_record` (in its second direction, keeping the guess cue and dropping to one collision when needed to
    stay whole in short form) and `life_events_record` (under `events.colliding`) now surface up to two plain-number
    collisions involving the processes and stretch just recorded, narrowing to the written processes before the pair
    cap so large casts are never cut off.

## 0.19.0 — 2026-11-11

**The grammar's six forms in the tool**
- `scripts/six-forms.mjs` writes a construction's head model as the grammar's six record forms, rebuilds the model
  from them and reports whether the rebuild is identical; the Book and the November 9 World History both are.
  It selects the model bound to the chosen graph, including when the export also holds newer or unrelated models.
- A realization may name processes in `process_roles`, and `life_carve_record` writes one that pairs each part's
  concept with its process (and the divided process as `whole`), beside the provenance lines it already wrote.
  `life_values_record` completes that realization when it opens a part the carve names, and a carve that replaces
  another removes the replaced carve's pairing.
- A semantic event may hold `levels`: one holder's reading of a process over the event's interval, as a mean, a total
  or a value or state that holds throughout, checked by the rules of a value series point. A mean or a total over a
  span is now told apart from a value on one day. An event without them keeps its hash.
- `life_values_record` takes a level as a point on an Event, `{ eventId, level, value | state, … }`, beside dated
  values, and writes it to that Event, replacing the level the process and holder had there.
- The values report counts a level as a reading: a process with one is no longer called empty, and a model with only
  levels is not told that nothing is followed. In the time schedule a level meets the required times its Event holds
  when it fits the blocks around them, as a series reading does, and a process with only levels is held to the schedule.
  Levels in other contexts, such as a character's imagining, do not fill accepted-world coverage or extend its dates.
- A process may carry an optional `interval` of its own, the span it is followed over; it must end after it starts,
  and a model without one keeps its hash.

**The paper and its data**
- The grammar document says what it left unsaid. An Event always has a duration: a moment is a short
  interval, and an instant is a time at which a value is dated. Opening an Event-process without a divided unit
  covers component processes that run alongside one another as well as shorter happenings, and `contains` may say
  which. A Concept's decomposition, with its question and frame, belongs to its concept model, and a Realization
  pairs each component with its component process. A level of a quantity held over an interval is opened under a
  declared operator, as shares are under the mixture law. A law belongs to the Event whose state it sets. The four
  causal links enter the table of typed links. The engine's conformance note gains a table of how each host
  record reads in the grammar.
- The paper tells its World History section from the state of November 9, 2026 (model revision 746: 861 processes,
  2,102 Events, 21 laws), which six passes on the released 0.18.1 added to the October 28 state. The table of states
  has a column for it, the figure follows the current line, and the paper identifies the state by its commit in the
  world-history repository and its content hashes. The account of the passes of October 19 and 20, and of the tests
  made on them, moves word for word to the appendix on passes.
- The paper's Introduction gives its reasons before its mechanics, and the section on Cuts, Event-processes, and world
  data follows the five kinds of value. The section on Life Simulation and the wider program opens with the program's
  hypothesis and with the one model that the companion papers describe from different sides, and reports the reading
  that Entangled Alignment's November 2026 edition made with the tool, with what went wrong in it. No argument was
  removed.
- Corrections to the paper: the abstract counts three constructions; the two constructions of *The Book of Conditions*
  are called the first Book and the second Book throughout; terms are explained where they first appear; and the
  companion papers are cited by their all-versions DOIs.
- The paper introduces *The Book of Conditions* whole in its Introduction, with its premise, its people and the way
  its Events are numbered, and puts each worked case before the text it explains: the half-period arithmetic, the
  help example, the unfunded successor, the geyser world, and Babbage's trajectory. Its World History section prints
  three series of the account with their bands and tags, and counts how the values changed and how the values read
  from a source compared with the guesses they replaced.
- The paper gives each term a plain meaning where it is first used (a process, a remainder, direction, a running
  world, the estimator, the two senses of a roll), names the tool's five value tags once and uses them the same way
  throughout, and adds ten entries to its glossary. Its conclusion states the two results the paper has: relations
  written into the World History found its errors twice, and ideas from invented worlds that were run were rated more
  likely to work than ideas from worlds only written.
- Smaller corrections to the paper: sentences that were broken or used a word before explaining it; the account of
  how the first Book was built, in plainer words; pointers from each method to the place where the paper shows it at
  work; and five passages moved so that an example stands before its explanation and a claim beside its evidence.
- The paper's first example of a Cut now divides a pool that can be counted, a person's waking hours, taken from the
  World History. It says that the first Book's outlook Cut and the World History's fit Cuts divide a unit that the
  tool's number test asks to be restated, and that the first Book's profile predates that test.
- The description of the interface's entry points and the detail of the evaluation protocol move from the body of the
  paper to its appendices, and the grammar section now ends with its inventory of operations, named conveniences and
  cross-record rules.
- The Introduction opens on the paper's central idea. It says why the caution about letting a model guess belongs to
  earlier models, what the three constructions already show and what they do not, and what changes if works come to be
  built this way.
- Every World History state the paper reports is now published in the world-history repository: the passes of
  October 19 and 20, exported with 0.18.1 after a rebind that changed no model content, beside the 15, 18 and 28
  October states; the side lines those passes left, such as the third pass's own four cities and three
  counterfactual branches; and the structure construction, in a redacted rebuild whose file links are repository
  paths, whose author's notes are paraphrased as directions, and which does not use the author's name. The records of
  October 20 cite the construction that supplied some values for money and finance by its working name; the published
  files call it "the second construction" and were rebuilt with that wording. The world-history README and manifest
  say so; the paper identifies the October 20 file by its content hashes and says that some values came from a
  construction that is not published.
- The paper gives the cause of the graph limit the October 20 passes reached, rebinds that stored every graph
  identifier again, and its fix from 0.16.0.
- The paper states that a declared average is the plain mean of the parts, so the tool cannot yet check a rate given
  by place against the world's.
- `examples/alien-search-loneliness/search.construction.json` adds the search's construction history: its graph,
  with every world's model and the scenarios, seeds and draws each run replays from.

## 0.18.1 — 2026-11-01

**Add-ons kept outside the package**
- `MEANING_MODEL_ADDONS` also takes the absolute path of an add-on module (`.mjs` or `.js`) that exports
  `register(server, service, { toolResult, z })`. It is loaded only when named, after the bundled add-ons. Nothing
  changes when no path is named. The engine and stored formats are unchanged apart from the version number.

**The paper**
- The paper reports the separate October 28 World History continuation: places,
  checks of recorded values through explicit laws, corrections and unresolved gaps.
  It distinguishes this branch from the October 20 account and identifies the
  snapshot by commit and content hashes. None of the ten reviewed findings is a
  discovery.
- The alien-search comparison now states that its text-distance measure uses
  twenty content words per idea, matching the published analysis.

## 0.18.0 — 2026-10-30

**Large constructions**
- Durable stores keep revision headers in memory and load saved model and narrative rows when needed. Bounded caches
  retain recent rows; the session can address more revisions without holding every stored revision in memory.
- Opening an older store validates and seals each revision once. Later opens check the seals; each saved row is
  checked against its digest when loaded. An explicit store audit validates the revisions again. Content hashes and portable history formats remain
  unchanged.
- History files are imported and exported one revision at a time. Their checksums are verified before import writes
  begin, and each reread is checked against the inspected entries. Existing whole-file and inline paths retain their
  size limits; individual revisions and session resources remain bounded.
- Exports stay pinned to the selected graph and the model revisions it requires. `includeModelHeads: true` also
  includes newer revisions on that model's line, if the supplied scopes reveal them, and names them in the receipt.
- Large process outlines and model definitions can be read in pages. Definition pages carry a checksum and a cursor;
  JSON escaping and Unicode boundaries are included in their size checks. Complete definition files remain available.
- Engine calls use execution ceilings appropriate to reads, writes and expensive computations. A queued read cannot
  exhaust its execution allowance while a healthy earlier computation is running. Heartbeats identify silent engines,
  and a closed input pipe returns an error instead of terminating the MCP server.
- Streaming imports reject malformed delimiters, duplicate metadata and inconsistent history headers before writes.
  Metadata keys such as `__proto__` remain ordinary data.

**The viewer: going to a time, an Event, a place or a person**
- The time views have **−** and **+** beside **Time**, which zoom out and in around the playhead.
- Search takes a time in the model's own clock and opens the time view across it: a year, a range, a decade, a century
  or a millennium, or "years ago" counted back from the model's present, in a calendar; plain numbers in any other
  unit, never called years. An Event found by search opens across its own interval, and a whole-name match ranks first.
  A referent whose name is the whole query comes before anything else, so typing a place or a person and pressing Enter
  shows it.
- A referent found by search, such as a place or a person, keeps Processes and Tree to what the model declares about it:
  the Events bound to it or to the referents its encapsulation Cuts contain, those whose owner, region or participants
  name one of them, the Events containing those, and the processes they own. Nothing is read from names or words. The
  address keeps it as `about`, a view the model chooses can set it, and **Showing … ✕** shows everything again.
  Terrain and the Chart draw every Event, so a referent picked there opens in Tree; a time typed in the Chart opens
  that stretch on the Chart's own axis.
- The caption under the time views names only an Event the filters show; before, it could name one the importance
  filter hid.

**The Chart: zooming down the tree of processes, and parts that add up**
- A process with parts can be opened as the top of the rows (**Open** on its row or in its reading card): only it and
  what it holds through the decomposition are drawn, with the path from the top of its branch above them; each step
  opens that level and **All processes** draws the whole tree again. The address keeps it as `within`, and a view the
  model chooses can set it. Without a decomposition nothing can be opened.
- A process whose record declares `scale.aggregate: "sum"` shows its parts as layers beneath its curve, in its own
  unit, on a straight scale from zero. What the whole holds beyond its parts is a plain remainder layer; where the parts
  add up to more than the whole, the excess is hatched, flagged at each date and listed in the reading card. Parts that
  cannot be stacked (another unit, another holder, values below zero) are listed with why. Means and other aggregates
  are never stacked, and nothing is inferred from shared units.

**Space: a globe for positions on the Earth**
- A frame whose positions are declared as latitude and longitude, and span more than 30 degrees, opens on a globe:
  positions at their declared latitude, longitude and altitude, trails and links along great circles, a grid that grows
  finer as you descend. Drag turns it and the wheel zooms toward the point under the pointer, down to about 600 m.
  **Globe** and **Map** switch drawings; the address keeps the choice as `earth`. No coastline, border or name is drawn
  that the model does not declare, and a projected or local frame is drawn as before.

**The viewer on phones and with big models**
- The model's chosen view opens at its fullest level, Everything, so a big model first shows all it holds: the world
  history opened on 7 of its 239 curves and now opens on all of them. The view and its levels are steps on its card,
  which keeps the model's What to notice at every level. Everything now keeps how the view presents its records (its
  window, moment, time mode, the Chart's whole and the Earth's drawing) and lifts only what leaves records out. A
  view recorded with a later level opens there, and `life_model_viewer_view` describes `level` so.
- A model of many rows opens in Processes and Tree as big as it is: the camera looks from the side of its present, so
  the rows run back along the free part of the screen's diagonal (across a laptop's screen, up a phone's), and it comes
  in until the field fills three quarters of that space, the rows running on into the distance. Framed whole from the
  front, the world history filled a fifth of it. A model no deeper than it is long still opens whole, from higher up
  on a tall screen, and a small one is never enlarged. The camera follows only from the size of what is drawn and of
  the screen; an address that names a camera keeps it. A camera goes in the address only once the reader has moved it, so
  a reloaded or shared address opens framed for the screen it lands on.
- While a finger drags or pinches the scene its labels step aside, and return a moment after the last finger lifts:
  placing them was most of what a frame cost on a phone. A tap never hides them, and a mouse never does.
- A drag that starts on a row's name or a lens card moves the view, as one beside it does. A press that stays put stays
  theirs: a card still opens on a tap and a name keeps its tooltip.
- No label in Processes and Tree covers another label, a panel (the model's card and the controls among them) or the
  edge of the screen; where they cannot all fit, fewer show, in a fixed order: the model's highlights, the time marks,
  the names of groups and rows, lens cards, values, then the Events' names. Labels have a darker edge, so a value
  standing on a bright light stays readable.
- On a phone (up to 760 px wide) the viewer opens on the model: the controls start hidden behind **Show controls**, and
  the model's card starts folded to its title and its levels, which scroll sideways as one row of steps. Before, the
  controls and the card covered the whole screen and the time bar's buttons. The Chart, Structure and Space start
  below the card, the scene frames itself beneath it, small print is at least 11 px, and the card's fold button and
  the Chart's fold triangles answer a finger around them.
- Processes, Tree and Terrain draw only when something changes (a camera move, an input, playback, an animation or a
  call from another view) and once a second besides. Left still, the world history kept an emulated phone's processor
  (a laptop's slowed four times) busy almost all the time, and a laptop's about a quarter; now both are nearly idle.
- While a finger or a mouse button drags or pinches the scene, nothing under it is tested for hovering, and the
  scene's positions are worked out once per frame instead of twice. The thousands of lights and short lines are drawn
  in a few batches (the world history's 6,000 draw calls a frame became about 1,000), each curtain of light in one
  pass instead of two, and the labels are measured and placed with less work. At its opening, with all its curves,
  dragging and pinching the world history runs at about 29 frames a second, up from 7, and the Book of Conditions and
  Twelve Words at about 59, up from 25 and 21. Those were measured on a phone-sized screen with a laptop's processor
  slowed four times and its own graphics chip, not on a phone. On a laptop the world history runs at 37, up from 25.
- In the measured desktop scene, Twelve Words ran at 42 frames a second, compared with 58 before, with the larger
  opening framing. The rendering changes do not improve frame rate in every model and view.
- An optional compact snapshot for hosting (`meaning-model-viewer/3`, written by `viewer/compact-snapshot.mjs`): the
  same data, with each dated series' points as columns and the graph's full records in a file the viewer fetches when
  a view first needs them. What the viewer must download before it draws is 36–66% smaller (the world history 3.49 to
  2.25 MB gzipped). The whole one-file snapshot is still what the MCP serves, and it opens as before.

## 0.17.0 — 2026-10-29

The engine is reorganized into smaller modules for models, sessions, persistence and the numerical registry.
Models, graphs, histories and their hashes keep the same format. Install the matching 0.17.0 engine;
no data migration is required.

- Each command and law kind is handled explicitly, so the compiler checks that the engine covers every kind.
  Shared code now handles content hashing, access scopes and narrative anchor checks. The engine architecture
  guide describes the module boundaries and their invariants.
- A failed reload after a persistence error is reported, rather than silently discarded.
- If the engine connection is interrupted during a project checkpoint write, the MCP server reports the outcome
  as indeterminate. The caller must check the stored state before deciding whether to retry.
- Alien world validation reports an unsupported `laws` field with its correct spelling.

## 0.16.1 — 2026-10-29

**A search through modelled worlds, in the paper and in examples**
- The paper's section on mechanism search says that from 0.16.0 a world is modelled and run. It gives the geyser
  world's runs as an example, and what one search of ten modelled worlds showed, with its confounds. The closing
  sentence no longer calls a world "not a simulation".
- `examples/alien-search-loneliness/` documents that search: the atlas, the diagnoses, the variety measure, the
  blind jury and recorded replay results for every run. Solver excerpts are abbreviated; the executable construction
  graph is not included. The search used code identical to 0.16.0's.
- The tool is unchanged.

## 0.16.0 — 2026-10-29

**No result is refused or cut short for its size**
- A result larger than one message holds (9 MiB, below the 10 MiB an MCP SDK stdio client reads by default) is
  written whole to a local JSON file, and the result names it: `resultFile` gives its `path`, `bytes` and `sha256`.
  Before, such a result was an error with nothing returned, and a write that produced it had already happened.
- A result that shows only the first entries of its long lists, to fit a write's receipt or the size a tool declares,
  names the file holding the complete value in `listsComplete`. `listsCut` still counts each list.
- `life_model_inspect` with `includeDefinition` writes a definition too large for one message to the file
  `definitionFile` names, in place of only its size.
- The files go into `<LIFE_SIM_STATE_FILE>.results/` beside the store, or `meaning-model-results/` in the system's
  temporary directory when the work is not saved; `MEANING_MODEL_RESULTS_DIR` names another folder. Each is named by
  the sha256 of its text, so reading the same large value again writes nothing new, and each can be deleted at any
  time.

**Mechanism search follows the original method more closely**
- Compiler and explorer tasks carry the rest of the original runner's opening: a familiar solution has lost the signal, mechanisms must be concrete, and counterintuitive solutions are welcome when their value can be argued. Every population state gets it, so conditions differ only in what the proposer sees.
- Each candidate field comes with guidance, following MechanisticDesignProposal#930a: `what_is_new` names the practice it is compared with, `core_mechanism` states a causal chain, `why_it_fails` names specific conditions, and the two horizons are 1–3 years and 10+ years.
- A transfer keeps the mechanism's strangest element, or states the change as a disanalogy.
- Curator tasks ask for `operations` in exactly the forms `life_alien_ontology_revise` takes, in place of `newConcepts` and "other operations in words", so a script can pass a curator's restructuring on unchanged. The guide says so after the search loop. A caller that read `newConcepts` from a curator's answer reads `operations` instead.
- The guide recommends compiling openly first and then with the map in view (H), with curator redirects as retries. It notes the paper's Unique (independence) beside the add-on's novelty check, the original meaning of "inverse", and how the seed bank relates to the original's random words.
- The Fractal Intelligence card is pinned at its current version, FractalIntelligence#1dca.

**Worlds are modelled and run by default**
- In the alien add-on, each world is now also written as a model that the engine runs. A new `world_modeller`
  role, target-blind like the builder, writes the world's laws as processes and laws, or declines with a reason.
  The server registers the model, runs it and records a summary as a `world_model` record. A model the engine
  refuses is refused with the engine's message, for a retry with `feedback`. The modeller and frame tasks state the
  limits the server checks, such as a run of at most 400 time units and rule-map entries that name a world rule, and
  a run that records more than one run may hold is refused with what to change.
- A new `solver_frame` role sets the problem inside the world's model before solving. It adds the problem's actors
  as processes under the world's laws, fixes one measure before any run (`final`, `mean`, `peak`, `minimum`,
  `eventCount`, `meanInterval`, or `cooccurrence` of counters within a window), and proposes up to three
  interventions of up to three parts each. The server runs the scenario, each intervention, and each intervention
  without each part, from the same start, and records them as a `scenario`. Each run is drawn five times with its
  own seeds; the measure is the mean of the draws, and tasks show their range, so a small difference can be told
  from chance. A run's draws depend only on its model, plan and seed, so any run can be replayed.
- The solver task with `scenarioNodeId` shows the runs, and a solution cites the runs it relies on as `runIds`. The
  compiler and transfer tasks see the runs and are asked to keep the part that does the work.
- The atlas shows each world's model and scenarios, and the diagnosis lists modelled, declined and text-only
  worlds. World libraries carry each world's model, and an imported model is run again.
- `life_alien_search_start` takes `worldModelling`: `on` (the default) or `off`. With modelling on, the solver task
  is refused until the problem has been set in the world's model, unless the modeller declined the world. With it
  off, and for searches started before 0.16.0, worlds stay text and every task reads as it would without world
  modelling.
- Runs show what follows from a world's laws as modelled, not what works in our world.

**Graph rebinds stay small**
- A narrative revision written as its change (`revise_narrative_graph_by_change`, which `life_narrative_rebind` and
  history imports use) now records as its insertion provenance only the records the change adds, as a batch does.
  Before, it named every root, node and edge in the graph, so each rebind stored the whole graph's identifiers again:
  about 260 KB a rebind on a world history of 3,400 links, 84% of its stored graph. A rebind now stores about 1 KB.
- Graph hashes, receipts and exports are unchanged, since the insertion order is provenance only, and 0.15.0 opens a
  store written this way. A complete revision (`register_narrative_graph`, `revise_narrative_graph`) still records
  its caller's whole order.

**Larger models in the viewer**
- `life_model_viewer_open` takes a snapshot of up to 64 MiB, up from 32 MiB. A world history with its places, laws
  and derived values had reached 31.96 MB. The viewer still holds at most 16 snapshots at a time.

## 0.15.0 — 2026-10-25

0.14.0 was prepared but never published. 0.15.0 is the first release with its changes, listed after this release's own.

**The self model**
- The `person_reflection` purpose is described as the self model: a real person's life, modeled with them. Its method
  asks the agent to build the model with the person coarse first and let the model's gaps decide what to ask next,
  looking for what kinds of gaps there are and asking about the one that matters most to them, one question at a time;
  to understand the person through the model, holding hypotheses about them as its own notes, offering them as
  questions and testing them by prediction; and to treat the person as the authority on their own life, where a gap
  can stay open. What the person reports is source, what the agent infers is inferred, and a guess stays the agent's
  until the person confirms it.
- The third view of a person, beside the external history and the AI's candidate models, is now called the person's
  own account. The purpose id `person_reflection` and every field name are unchanged.

**The tree of processes, read whole**
- `life_model_outline` shows the processes as their tree: each under the one it was carved from, with its measure, how
  many values it holds and the first and last date they reach, how many parts it has or whether it is kept whole by a
  recorded decision. A line above the tree gives its size level by level from the top. With detail `"skeleton"` the
  whole tree of a large model fits one result: 239 processes in about 21,000 characters.
- A whole-tree review: once the tree has eight processes, the values report asks the modeler to read the whole tree and
  ask where more could be added (a part one branch has that its siblings lack, a place, group or period the rest of
  the tree covers that one branch leaves out, a measure the whole implies that no process follows). The review is
  recorded with `life_breadth_record` under the candidate `tree:whole`, answered `modeled` with a process it opened or
  `not_modeled` with why, and it comes back when the tree has grown by a quarter (and by at least three processes) or
  fifty revisions have passed. Its line is shown when there is no earlier report to compare with and on every third
  revision, so it is not repeated on every write; the report's `tree` gives the size of the tree and when it was last
  read.
- The outline shows a process filed under two parents in full under the first and names it as a shared part under each
  other, so every process shows all its parts and the count of processes without parts is right.

**Trying a mechanism in our world**
- The alien add-on's guide suggests, as one option, trying a found mechanism against our world: bind a model of it as
  the transfer's target (an existing world history, that history opened deeper where the mechanism would act, or a new
  model built for the purpose) and follow the mechanism there with fit Cuts over time. The paper's mechanism-search
  section says the same, and that this tests a candidate against the account, not yet the world.

**The paper, the grammar and the companion**
- The paper reports a third construction: a world history from about 300,000 years ago to 2025, carved before any
  values were recorded and then built and extended in passes, most of them by a fresh agent. It is counted at three
  states, 15, 18 and 20 October, with a figure of its growth along 843 model revisions, and its latest state is
  tested without changing it. The states of 15 and 18 October are published in its own repository; the passes of 19
  and 20 October are not.
- The paper says why the method asks the model to guess: a guess makes implicit knowledge explicit, as a best
  estimate with an honest band and a tag saying what it rests on, and stays addressable, so later evidence can revise
  it. The paper and the grammar replace the stopping rule with an order of opening whose aim is the totality over
  time: detail not yet opened is postponed, not excluded, as a distant city may first exist only as its coarse
  processes.
- The paper describes how a carve is chosen as well as how it is kept: candidate parts tested for necessity, the
  accepted set tested for completeness, best against an independent list, and a number test for each part. The
  grammar states cause assessments: one holder, one outcome Event and a stated contrast, with the difference each
  cause made on one declared measure; differences do not sum and are not Cut shares. The ranking of processes never
  divided is called the construction heuristic; learning when opening detail pays is left to Life Simulation.
- Two tests are published with the paper, each in an appendix with its records under `paper/supplements`. The first
  asks whether every concept can be followed as a process: seventeen concepts, most chosen because they seemed unable
  to be processes (a prime number, negation, a square circle, a moment), were predicted, attempted in the grammar and
  attempted again by a second model that saw neither the predictions nor the first attempt. Every concept could be
  followed once something was attached to it; only some are processes themselves. The second gives a process by a
  program instead of numbers: the Book's calculation office as engine laws, rolled forward in three runs (two jobs a
  month, four, and four with a second checker), with a rule and threshold invented to show the form.
- A section on patterns over time records fit Cuts for eight Dynamics patterns and for long-cycle theorists, so how well
  a mechanism fits a place and period is itself a value that changes over time.
- The proposed evaluation begins with the elicitation's reliability: scored Cuts are elicited again by the model that
  wrote them and by models of other families, each in a fresh context, and their spread sets the finest grid a weight
  may claim.
- A shorter abstract leads with the method and the tool. The method and the tool come before the constructions, and
  the Book and the world history form one section, Constructions, closed by the evaluation. A reader's map in the
  introduction and a glossary of the coined terms are added. Provenance and implementation detail moved word for word
  from the main text to the appendices, and repeated disclaimers were cut where the limit is stated in its own place.
- Related work relates the method to POMDPs and active inference, and learning and self modeling are named among the
  uses. Storytelling names the realism levels a story's world may take, from our world as it is to an invented world
  with its own laws. Mechanism search reaches near worlds as well as far ones, including branches of our own world's
  history under its laws, which suggest hypotheses rather than give evidence.
- Corrections: the world history's sum check says why wholes and parts agree, since they were recorded to agree, so it
  shows agreement, not that either is right; the Book's model readers are named as from the writer's own model
  family; and the Brier score cites Brier (1950). The paper's revised date is the date it is built, in UTC. The paper
  states that a recorded carve does not show whether its routing sample was chosen first or its verdicts reached
  independently, and that agents on releases before 0.13.0 may not have read all the guidance the tool sent them.
- The Life Simulation companion the server serves is its revision of October 25, 2026, bound to its file digests, in
  place of the September 5 copy bundled since the first release. The READMEs and the forecasting add-on guide name
  that revision.

### Prepared as 0.14.0, first released in 0.15.0

The engine gains one optional field: a relation between concepts can be withdrawn (`withdrawn`, as Events, Cuts and
concepts already can). Models and histories open as before, with the same hashes.

This release is about getting agents to fill the model with data and keep breaking it down, instead of reading,
bookkeeping or stalling on what the reports ask.

**A model on the page early**
- `life_modeling_context` gives a seed for the first write (`firstWrite`): a `life_model_register` call with one root
  process and the world it happens in, to rename and register. Each required text now says when it is due (`due`,
  and `readingTiming`): start-here and the process breakdown at the start; the grammar, the operational protocol,
  the guide or profile for the purpose and its example before writing records by hand, before assessing or reviewing
  a model, and when a deeper pass begins. Until then an agent's first writes are the seed and a rough model of the
  whole through `life_values_record`, `life_series_record` and `life_carve_record`, which check what they are given.
  Delegated roles still read the grammar before they construct, revise or assess.
- A pass is done when its aim is met. A pass that builds or extends a world still aims at what the coverage report
  measures. A pass with a narrower aim, such as one region or what an earlier pass left, is not held back by the
  report, and what the report still names goes in its closing note. The coverage report says so after its count of
  what is left.
- A schedule boundary is met at its printed date or at the exact point it was rounded from, and a reading is counted
  for a block beside a rounded boundary only when it fits that block. On one 544-process model, what the
  schedule asked for fell from 1,334 values and readings to 917.

**Breaking it down further**
- A breadth check beside the deepen check: is something changing that no process follows? It groups the Events that
  name no process by the importance scale they are judged on, or by the Event that holds them, and names the group
  that weighs most, with any that state a quantity. It also asks what is in a remainder share of 15% or more, and what
  a carve whose completeness did not pass left without a home. Where other Events of the group name processes, it asks
  to link them first. The values report carries its line and its top five (`breadth`); it never blocks.
- `life_breadth_record` answers it: linked (every Event of the group now names a process), modeled (naming the process
  that now follows it) or not modeled, with why. The answer is one concept in the model, so the check leaves the
  candidate out until its evidence grows by half, and by at least two Events or quantities; given the graph, it is
  also a decision note. A reading in a scope that hides the process following an answer sees only that the candidate
  was answered, not the answer's words.
- The deepen and breadth lines show when what they name changes, and every third revision, not on every write.
- A kind-of relation can be withdrawn. Carving again under a new climb withdraws the earlier climb's relations it no
  longer uses, and a climb that would close a loop among the concepts is refused with the relation that closes it.
- A carve whose candidates are kinds, kept whole, points to following them as shares over time with
  `life_series_record`.

**Fewer refusals and repeats**
- `life_series_record` takes shares that miss one by a rounding step (at most 0.005): the difference goes to the
  largest share, and the result names each reading it adjusted (`rounded`).
- A process named twice in one `life_values_record` call has its points and its specs merged, as when one entry opens
  it and another files it under a parent; only two values for the same field are refused, by name.
- `life_values_record` and `life_series_record` declare a result of 100,000 characters, as the other reports do, and a
  larger one keeps the first entries of its long lists.
- A `meaning` given for a process that exists replaces the description it has.
- `composition` given as a relation kind is answered with where a concept's parts belong (an abstract cut).
- Questions that came back after they were answered now clear:
  - `laws-missing` counts regularities stated as relations between concepts;
  - a Cut whose provenance starts with a tag and a why, as every series reading does, counts as estimated;
  - the question on recorded understanding says when notes recorded under an access scope were not counted, because
    the questions were read without it;
  - `laws-missing` and `spatial-resolution` say how to decline them once, with a sufficiency note.

## 0.13.1 — 2026-10-15

The engine and the model format are unchanged: models and histories open as before.

- A `life_carve_record` result stays within the 500,000 characters the tool declares, measured as the text the client
  is sent, also on a large model whose revision receipt lists thousands of records. A result over that size first gives up the notes to send by hand,
  keeping the instruction to replay the call, then shows the first entries of each long list it carries, with how
  many each has in all.
- A carve's routing sample is recorded in notes of its own, as many as it needs, so a long sample no longer makes one
  note too large to write. The synthesis note gives the number of cases routed (`routingCases`) in place of the cases
  themselves, which are in the routing notes.
- A carve revised without a routing sample supersedes the notes of the sample it had before, so they no longer read as
  current.
- The Chart draws nested Cut readings quickly. Each Cut series works out how its readings nest once per zoom, shared
  by its answers, in place of again for every stretch drawn; a long reading holding 800 finer ones took seconds to
  draw. What the Chart shows, and the reading at the pointer, are unchanged.

## 0.13.0 — 2026-10-15

The engine and the model format are unchanged: models and histories open as before.

What the Meaning Model asks an agent to read now reaches it. Claude Code keeps 2,048 characters of each tool
description and of the server's instructions, and saves a tool result over 50,000 characters to a file the agent may
not open. A fresh agent on 0.12.1 got only previews of `life_modeling_context`, the process breakdown and the grammar,
and any agent with the storytelling add-on got only the first 2,048 characters of eleven story tools' descriptions,
where most of the story workflow is written. This release changes how the guidance is delivered, not what it asks:
long descriptions moved into guides, not removed, and nothing is relaxed. Because more of it now arrives, sessions use
more input tokens, not fewer.

- Tools whose results are long text declare a larger result size (`_meta["anthropic/maxResultSizeChars"]`), so Claude
  Code shows their results whole: 100,000 characters for `life_modeling_context` (77-83 KB), `life_modeling_read`,
  `life_model_outline`, `life_meaning_query`, `life_model_inspect`, `life_model_questions`, `life_construction_replay`
  and `life_narrative_query`, and 200,000 for the story tasks, which grow with the model (`life_profile_compile`,
  `life_story_model_depth_review`, `life_story_scene_prepare`, `life_story_deepen`, `life_story_purpose_review`,
  `life_story_feedback`, `life_story_chat_prepare`; a fresh agent's came to 65,000-92,000 characters). Other clients
  ignore the setting, and no result changes. A result larger still is saved to a file, so the reads keep paging.
- Every tool description fits in 2,048 characters. Sixteen were longer (5 base tools, and 11 of the storytelling
  add-on's): each now says in short what the tool does, what it requires and refuses, and where its complete
  instructions are. The complete text is unchanged at `life-sim://tool/<name>`, and for `life_understanding_record` at
  `life-sim://guide/construction-record`. `life_modeling_context` names each of these guides (`toolGuides`). Under our
  instructions the description and the context both say to read a tool's guide before your first call to that tool
  and to reuse it while it stays unchanged; in simple and custom modes they are reference. Clients that showed the
  whole descriptions now read those guides for the rest.
- The first 2,048 characters of the instructions say how to read the rest: read the other required guides in the
  context's order, reusing any you still hold unchanged; and all of the instructions are at
  `life-sim://server/instructions`. With `MEANING_MODEL_INSTRUCTIONS=full+<file>`, the user's file, which came after 44
  KB, now ends the instructions under the heading Configured instructions and is readable alone at
  `life-sim://server/configured-instructions`. The instructions now open by saying to read it whole before anything
  else, and that where it differs from the Meaning Model's guidance it holds; `life_modeling_context` lists it as the
  first required reading. In that mode the opening sentence on a story's people follows the start-here guide, so the
  opening questions still fall inside the 2,048 characters a client keeps.
- A user's file that replaces ours is given as written. When it is longer than 2,048 characters, one line before it,
  outside the user's Markdown, says to read it whole before acting, at `life-sim://server/configured-instructions`.
  The context then lists it as the one required reading. Simple and custom modes still require none of our guides and
  ask no questions.
- A scoped values report never names a process its reader cannot see. A carve's link to a hidden process, or a
  decision to keep a hidden process whole, is left out of the scoped reading, so a hidden part is not reported as a
  part still to open.
- An exact retry of `life_carve_record` returns its first result, even after later carves moved the graph on: the
  rebind and the notes it supersedes are recovered from what the first attempt was written against. Note ids name the attempt as well as the revision, so a second attempt that
  changes nothing in the model records notes of its own. Notes left by an attempt that recorded no cut are superseded
  like a cut's.
- The forecasting purpose is described as "what may happen".
- `life_carve_record` declares a result size of 500,000 characters, so Claude Code shows a large carve's result whole
  (32 parts came to 55,000 characters). A climb whose text is longer than one note holds (64,000 characters) is
  recorded across as many frame notes as it needs, and a carve's notes too large for one write (512 KiB) are written in
  batches. The notes' data names the climb's steps without repeating their text. When the notes fail to write, the
  result says to replay the same call unchanged, which returns the stored revision and writes what is missing; it also
  carries the notes to send by hand only while they fit in the declared size.
- A `life_modeling_read` page may be 90,000 characters (was 64,000), which holds the 81,000-character process
  breakdown whole, and a page that is not the last says in words where to read on: fresh agents read a first page and
  stopped.
- The purpose parameter of `life_modeling_context` says what each purpose is for. Fresh agents asked about history took
  `source_reconstruction`, which models the world of an existing text, for research from sources; that is
  `observation`.
- The open questions no longer ask where a series reading happens: a reading of a process over a stretch has no place
  of its own.
- `life_modeling_read` opens every guide the server names: the enabled add-ons' guides (storytelling, forecasting and
  alien, with the alien paper), the tools' complete instructions and the server's own instructions. Before, it could
  not open the forecasting guide that the context lists as required, nor the storytelling guide the story tools name.
- The viewer has a seventh representation, **Chart**: the whole model on one time axis. Across the top, the parts of
  one Event as the model contains them (the view's focus, chosen under **Parts of** or by the model's recorded view);
  under them its Events, in rows by an importance scale, with their causal links; then a row for every process in the
  decomposition, read at the moment under the pointer with how each value is known. Opening a part, or dragging
  across the chart, widens that stretch. Its reading card says how to read the chart, follows the tour the model
  recorded with `life_model_viewer_view`, and shows an Event's weighed causes. It draws only declared records.
- `life_carve_record` records one carve, a conceptual decomposition, in one call: the claim frame, the climb to the
  root, every candidate part with its verdicts and reasons, completeness, the routing sample and the synthesis. It
  adds the concepts, the *kind of* relations and the abstract cut to the model and, given the graph, the frame, the
  tests and the synthesis as Understanding Nodes linked to them. It never edits an existing concept or process, and it
  does not open the parts: it returns each as a `life_values_record` entry still needing its measure and values.
  Carving the same concept again under the same id revises the carve and supersedes its notes. Once the model
  revision is stored it does not fail: a failed rebind or note comes back as partial, with the next call to make. The
  values report names, in one line that never blocks, every process divided without a recorded carve.
- **A deepen check after every write.** The values report used to list the processes never divided, highest in the tree
  first. It now ranks the processes that have values and no parts by what makes a carve worth examining: the Events
  that move each one, weighted by their importance; turns and jumps nothing explains; values sketched, exploring or
  wider than themselves; height in the tree; and whether it was ever examined. It names the first, with its reasons,
  and the next two. The report's data gains `deepen` (the top ten, with their signals) and `keptWhole`; `undivided`
  stays.
- **`life_carve_record` can record that a process stays whole** (`keepWhole`, with `concept.process` and at least one
  step of the climb). This adds a *kept whole* relation from the concept to the next broader kind, never an edit. The
  deepen check leaves the process out until the Events that move it, or its unexplained moves, grow by half (the
  relation keeps the counts it was taken with). `keepWhole` is refused when two or more candidates pass, since that
  makes a carve.
- **The carve's checks warn where the record disagrees with itself.** None of these refuses.
  - Routing is counted against the accepted parts: a case whose only home was set aside has no home.
  - The result warns when a case has no home while completeness passes, or belongs to two parts whose independence
    passed. It also names a carve with no routing sample, one where every candidate became a part, the frame of the
    carve the concept is a part of, and a climb step that adds a concept the model already holds under another id.
  - The cut records `no-climb` and its routing counts. Without a graph, it also keeps the synthesis in the model.
- Causes that stood in the way. A cause linked with `prevents` or `constrains` is read as what it held back, a
  positive amount, as `life_cause_record` computes it. What pulled against a change does not go into the remainder:
  for a quantity that adds up, record the gross gain and the gross loss as amounts of their own, each divided by its
  own Cut, with the net their difference. The process breakdown and the number test gain these cases.

## 0.12.1 — 2026-10-13

Install the matching 0.12.1 engine. The model format is unchanged: models and histories written by 0.12.0 open
unchanged. A model grown past 0.12.0's limits does not open in 0.12.0 or earlier; keep a copy if you may need to go back.

- Large models are read and revised much faster. The server read each response from the engine in time that grew with
  the square of its size, and now reads it in time that grows with it. Measured on the world history: at its current
  2.8 MB a revision by change takes 0.44 s instead of 1.0 s and a read 0.05 s instead of 0.13 s; grown to 41 MB, a
  revision takes 5.8 s instead of 41 s and a read 0.4 s instead of 9.3 s.
- Larger models, with limits set from measurement on the world history grown to 81 MB (a revision by change about
  0.15 s per megabyte of model, peak memory about 60 MB per megabyte): a model of up to 128 MiB (was 8 MiB), 4 million
  dated values (was 100,000), 2 million records (was 50,000), 200,000 processes (was 10,000) and 2 million
  decomposition edges (was 50,000). A store keeps up to 4,096 model revisions (was 512); reopening it rebuilds each one,
  about 0.01 s per megabyte of model each. History files and project exports may be 480 MiB (were 256 and 64 MiB).
  The limits on Understanding Graphs, children per Cut and processes per Event are unchanged.
- Whole models by file, for models larger than one message holds (clients cap a message at about 10 MiB).
  `life_model_register` reads a revision-0 model from a local JSON file (`sourcePath`), and the new `life_model_export`
  writes a snapshot of one stored revision to a new file, never over an existing one. A later revision's file does not
  register on its own; a model's history, with its graph, moves through `life_construction_export` and
  `life_construction_import`. Before writing, the export checks that the file's text validates to the model's hash;
  JavaScript cannot keep every number the engine can (an integer above 2^53, or 1.0 against 1 in a parameter), and
  such a model is refused with no file left behind. Its result gives the model's counts, not its id lists, so it fits
  for any model.
- Results that fit in one message are unchanged; those that do not now come back shortened instead of failing.
  `life_model_inspect` leaves out a definition that does not fit with its summary and gives its size and where to
  read it, and a summary too large on its own lists the first ids of each list, with `listsCut` counting them all.
  Model writes do the same for their receipts (undescribed Events, changes a world could not adopt) and for the open
  questions they return, which can list every process, and so does `life_model_questions`. Such a write used to store
  the model and then fail: at 65,000 undescribed Events, for example, or 50,000 processes with long ids and no values.
- Long series of dated values: 150,000 values no longer overflow the stack in the values directory, in the report
  after `life_values_record`, or in the coverage summary. That report also no longer takes time growing with the
  square of the number of values: 0.6 s at 150,000 values, from 12 s.
- `life_construction_replay` and `life_construction_export` reach revision 0 of a history as long as a store keeps
  (4,096 revisions; they stopped at 1,024), and a replay that cannot reach it says so. The walk holds only each
  revision's record in memory, but it still reads every revision's whole model from the engine.
- Opening a store rebuilds every stored model revision before the engine answers, about 0.01 s per megabyte of each:
  30 s is about 3,000 revision-megabytes, such as 1,000 revisions of the world history at its current 2.8 MB, or 75
  revisions of a 40 MB model. Each engine call was limited to 30 s, so a store that took longer could not be opened at
  all. Starting the engine now has its own limit of 10 minutes, about 60,000 revision-megabytes; every other call keeps
  30 s. The server still waits for the rebuild before a client can connect, so the client's own limit on server
  start-up applies too: Claude Code waits 30 s by default, and `MCP_TIMEOUT` (in milliseconds) raises it.
- `life_modeling_read` reads the grammar and the two papers a section at a time, as it does the guides. Only Markdown
  headings were recognized, so their `section: "contents"` came back empty; it now lists their LaTeX sections (13 in
  the grammar, 51 and 67 in the papers). The Markdown guides read as before.
- A read-cost test on the frozen Book of Conditions checks, through the real server, that each targeted read agrees
  with the full read and costs a bounded share of its characters (characters, not billed tokens, which are not
  measured): one process's values, exactly as stored, 0.12% of the whole model; one guide section, exactly as in the
  guide, 2.2% of it; 100 Events as one-line summaries, the same records in the same order, 40% of their full records;
  the outline's skeleton, the same Events in the same order, 23% of the full outline; six revisions with shorter
  results 85% of complete ones.

## 0.12.0 — 2026-10-12

Install the matching 0.12.0 engine. The engine and the model format are unchanged since
0.10.0: models and histories open unchanged, and nothing needs migrating.

Agents spent most of their tokens reading their own context again: every step re-reads everything before it. This
release lets them read what they need without exporting whole models, and stops results from repeating what they
already sent, without withholding anything: each shortened part says where the whole is, and the agent can ask for it
again at any time.

- `life_values_query` reads dated values without reading the model: a directory of its measures, or the points of
  chosen processes over a stretch of time, each exactly as stored (a number with its band, or a named state, with its
  tag and note). A long series is thinned only to `maxPoints`, keeping the first and last, then a number's lowest and
  highest or every change of a state, and the result says what it left out.
- `life_meaning_query` filters records by words (`text`) and by time (`from`/`to`; an interval is half-open, so one that
  ends at `from` is left out). `fields: "summary"` returns one line per record. Without the new options a query returns
  what it did before.
- `life_model_outline` reads the whole shape in little room with `detail: "skeleton"`. A read narrowed to one Event
  starts with where it sits: the path down from the top, the Events beside it and the top of the tree. A cut outline
  names the sections it left out. The default `maxChars` is 45,000 (was 60,000), under the size at which clients save a
  result to a file instead of showing it; outlines longer than about 50,000 characters already went to a file.
- `life_modeling_read` reads a guide by section: `section: "contents"` lists its headings.
- Write results send the standing questions, the scope note and the guidance in full once, then point to them; each
  pointer says how far back the full text was sent, in results and characters. The full text goes out again after four
  pointers, after a read that starts the work over (the method context, saved work, replay, import or the whole
  outline), and after a result that could not be delivered with its text. The importance report keeps the scales a call
  touched in full and the others as counts. `MEANING_MODEL_LEAN_RESULTS=off` restores complete results.
- `life_context_reset`, read-only, is for an agent whose context was compacted or summarized, or that is unsure what it
  still holds: it returns the most recent standing questions, scope note and guidance in full, with the models they
  came with, and lists what to read again to see the work whole.

## 0.11.0 — 2026-10-12

Install the matching 0.11.0 engine. The engine and the model format are unchanged since 0.10.0: models and histories
written by 0.10.0 open unchanged, and nothing needs migrating.

- Forecasting is a mode any purpose can pull in. `life_modeling_context` and the `life_modeling_start` prompt take
  `modes: ["forecasting"]` beside the purpose and say what forecasting means there: in a story, a person's life, a
  market or a memory of a user. A forecast is issued before its outcome and never revised; one issued from a model
  that already holds records dated after its cutoff is hindsight, not a prediction. Prediction notes in the graph stay
  the quickest record of what an agent expects, beside forecasts with probabilities.
- The opt-in forecasting add-on (`MEANING_MODEL_ADDONS=forecasting`) adds branches of a model. `life_future_fork`
  forks siblings from one trunk revision and information cutoff: the answers of a forecast (each premise spanning the
  forecast's whole window, a narrower timing recorded without probability, the remainder never branched), the options
  of a decision with waiting or doing nothing among them, one or more assumptions, or a change to the past, which can
  realize another answer of a choice already made. Each branch has its own graph and is continued with the ordinary
  tools. `life_future_load` gives a branch's digest and its open consequence questions; `life_future_compare` sets
  siblings side by side per process and per person, without a total. These readings honor the requested access scopes
  without hiding public Events under a life or world that also names a private process. They include dated Cut series
  and retain each holder's account and uncertainty.
  A branch carries a forecast's probability for the cutoff and window it was issued for. A forecast declares its
  probabilities in the documented words or its own; where a probability no longer means what was forecast, the
  branches still fork without it and say why, and unknown probability mass stays unknown. A stage inside a branch is
  conditional on it.
- Guides for modeling a real person and their voice, served by the tool. `life-sim://guide/person-and-voice` starts
  the set: it asks for a voice model, a person model, both, or ideas for pieces, and whether to infer the person (the
  default: filling in the blanks is where a model's value comes from) or record only what is known.
  `life-sim://guide/voice-modeling` follows how someone writes, per register and over time.
  `life-sim://guide/modeling-a-person` models a real person like a principal character for any work, inferred to
  the process breakdown's depth with every guess labeled, or recorded only as far as the material shows; nothing they
  lived is invented. `life-sim://guide/piece-ideas` proposes what they
  could publish next. The voice and the person share one graph and can be read apart.
- Forecast branches keep guesses labeled in the viewer, including joint probabilities that contain a guess.
  Changed forecast windows stay assumptions without realizing the original answer, and a timing at the excluded
  end of a window carries no probability. Forecast dates preserve signed decimals and scientific notation;
  ordinary apostrophes do not change a probability denial into a declaration. Conditional series comparisons retain
  ancestor meanings, flag rewording and keep different record references separate. Decision horizons also reach
  the decision time when no premise interval is supplied.
- Branches stay hypothetical: a live view of the trunk never follows into one, a graph is not rebound into one, and the
  viewer marks a branch "A possible future, not what happened" with the premise it assumes. The same source guard
  applies to ordinary graph revisions, and editing a premise does not remove the branch's identity or change its
  issued probability. After restarting, routine rebinds to the next revision avoid rereading the shared history.
- Story chat (storytelling add-on): the user plays a character inside a story's world and the agent plays the world
  and everyone else, in a chat graph of its own bound to the story's model. Each character is played from a packet
  holding only their own state and what they know by then; drawn outcomes stay drawn and time moves forward. A book
  can be written from the play.
- Fantasy and science-fiction worlds: `life_story_structure_explore` can draw a world law at a declared level of
  realism (one departure, several, or laws of its own), recorded with the exploration it came from. A story whose
  records already settle how far its world departs keeps those premises.
- The alien add-on works in three parts: invented worlds; a curated graph of kinds, whose empty kinds commissions can
  force explorers and worlds into; and PURE verification, one axis per verifier task, each axis composed by its own
  rule and opened as deep as it needs. Transfer novelty considers candidates found before the transfer, and current
  verification warnings omit superseded findings. The paper describes the method.
- Viewer: a search field finds every record and row by name, shown name and full text, including what structured notes
  store. A result opens in place: a row at its nearest reading, with the time window and the playhead brought to it; a
  note at its moments, even where the chosen view hides it; and each holder's series of a process as its own result.
  The bare address lists the open views only to the browser they were opened in.

## 0.10.0 — 2026-10-11

Install the matching 0.10.0 engine. Models without cause questions, cause assessments or answer references keep
their content and hashes. Older engines refuse models that contain these new records.

- `life_cause_record` records an outcome, a stated contrast, its actual probability or amount, and estimates with
  named causes absent. It ranks the recorded differences and identifies causes that still lack an estimate.
  Joint removals are recorded explicitly. These are revisable causal hypotheses, not experimentally established
  effects or additive shares of a fixed pool.
- Different measured processes retain distinct cause questions even when they use the same unit. One cause is
  ranked once per question; duplicate links or readings are refused, and older duplicate records can be removed
  through `life_model_revise` before re-reading the survivor.
- A Cut answer can refer to the Event, Thing or process it represents. Re-estimating a Cut or re-reading a series
  retains that reference while the answer's meaning is unchanged. Model history export and import preserve it.
- A number-test guide checks the meaning, comparison, estimability and expected changes of proposed scales and
  Cuts. The process breakdown includes worked examples of inner life and causes, and current conceptual
  decomposition references. Feeling intensities, want strengths and cause differences remain optional.
- `MEANING_MODEL_INSTRUCTIONS` chooses the default full instructions, simple instructions, an absolute path to
  replacement Markdown, or `full+<path>` to append it. `MEANING_MODEL_SIMPLE=1` remains supported. Custom and simple
  sessions offer guides as optional reference and omit the opening questions; tool validation remains unchanged.
  Unreadable, empty, non-file or oversized custom files stop startup with an explanation.
- The conformance notes and modeling guides describe the optional new host records. The character-development
  checks and prompt-versus-tool workflow guidance released in 0.9.1 remain in place.

## 0.9.1 — 2026-10-11

Install the matching 0.9.1 engine. Existing models and construction histories retain their content and hashes.

- A required process breakdown guide explains conceptual decomposition and shows progressively detailed models of
  people, institutions, machines, places and the wider world. The guide is included in the npm package and source
  release, and a compact instruction points to it before the longer server guidance.
- Story coverage now names each person's missing slow life processes, individual process, and comparable readings
  of wants, outlook, threat and feelings through their life. Outlook and threat are distinguished by their answers.
  One-off readings do not count as development over time. Other modes retain their existing coverage rules.
- Values reports ask for explanations of significant turns, jumps and state changes, and flag processes whose
  numerical meaning is still unspecified. These explanation prompts are advisory.
- A process about a specific subject is checked against that subject's Events and Events explicitly naming the
  process, rather than unrelated happenings. Person-scaffold process Events are excluded from that check.
- Workflow entries identify MCP prompts separately from tools and provide a reading route for clients that cannot
  retrieve prompts.

The viewer's full-story action still requires prose in the narrative graph; importing chapters as document nodes
alone does not populate that action.

## 0.9.0 — 2026-10-09

Install the matching 0.9.0 engine. Models without value series or importance records keep their hashes; a model
that has them needs 0.9.0 or later. The instructions now ask agents to keep working until the coverage report says
their pass is done, which can mean a long session; the user can stop it at any time, and another pass can always go
deeper.

- START_HERE points to Sema when it is connected: its Dynamics patterns are candidate mechanisms for processes and
  laws, checked against the recorded values, and the patterns used are cited by short reference in Understanding
  Nodes. Before building, the agent asks the user whether to open the live viewer and whether to use Sema (saying
  where to add Sema if it is not connected); with nobody to answer, it opens the viewer and uses Sema when available.
  The two questions open START_HERE and lead the `life_modeling_context` result, and say to ask them even when the
  agent otherwise works without stopping.
- START_HERE says to open each dimension of a carve as a process under the process it divides, with a measure and
  values of its own, before its parts; a carve kept only as concepts gives the world no processes.
  `life_values_record` files an existing process that has no parent under one (`process {parent}`, without points),
  and refuses a second parent or a cycle. Its report points out when more than three processes have nothing above
  them, and processes with no value across a stretch where three or more of the model's own Events happen, naming the
  most important of them. `life_series_record`'s `stillFlat`, the same check for a reading that spans a stretch of a
  life, now names the Events it passes over in the same order.
- One coverage report keeps a time schedule for dated values and series of Cuts together, and `life_values_record`,
  `life_series_record` and `life_model_questions` all return it, so work told in Cuts reaches it as well as work told
  in values. The schedule divides the model's span coarse to fine into 1, 6, 18 and 54 blocks (in log time, finer
  toward the latest date, for spans over ten thousand years by the model's time unit, civil days since 1970 included;
  evenly otherwise). The span comes from the accepted world's Events, values and series readings; an Event under
  another root, such as a character's imagined future, does not stretch it. A process or series about nothing in
  particular is held to the whole span. One about a Thing (`process.subject`, which can now be given to an existing
  process too, or a series' subject) is held to that Thing's life: its two ends, the schedule's boundaries inside it
  and, at the finest level, its own Events, so a short life is not done with one value. Values go in at the
  boundaries. A series reads a block when its readings, each no more than half again as long as the block, cover all
  of it together (a hundredth is forgiven for rounded boundaries); a reading that only touches a block, or a sliver
  inside it, does not read it. A reading marked steady, with its reason, where its shares truly hold across a longer
  stretch covers every finer block inside it; a stretch of a life where the subject's own Events happen is still asked
  about. A reading over such a stretch counts as flat, in the report and in the model's questions, while two or more
  of its Events lie in no finer reading. A reading contains an Event that begins at or after its start and before its
  end, as the grammar's half-open intervals say, so a reading that ends where an Event begins, or one elsewhere in the
  stretch, does not open it, while complete finer detail of any grain does. A series is a question recorded with
  `life_series_record`, held to its Thing's life, or one recorded otherwise whose readings join end to end into one
  stretch, held to that stretch; the same question asked of separate episodes, such as a cause asked of two incidents,
  is not a series and is not held to the schedule. The span also takes in the dates of the accepted world's own root
  and the dated lives of the Things a record is about, when they are lived in the accepted world. A reading in a
  character's inner view, or one passing over only that view's Events, does not keep the accepted world from being
  done; the series tool still asks about it. Values are judged as the model's one account, every holder's together, by
  all three tools, and a holder's whole is compared only with that holder's parts. Every report opens with the pass's
  standing in plain words: done by this measure, or not done with one count of all the schedule still lacks, counted
  at its finest level, and of the processes passing over Events, readings left flat, empty processes and
  contradictions; in a story it names these, and the schedule's next level, as gaps to fill where the story depends on
  them rather than a gate. The report says which level every record has reached and what the next level still lacks;
  while a level is unfilled it replaces the coarsest-stretch hint, and with nothing to divide it says why. Like the
  model's questions, the values and coverage reports read only what the caller's access scopes reveal, so a private
  process neither appears in them nor counts toward done in a public reading.
- The instructions agree on two rules. The opening questions (live viewer, Sema) are asked and waited for, together
  with any other opening questions, in one message; the older "offer the viewer once, do not hold up modeling" is
  gone. Pausing to report is not stopping, and nothing is ever finished: the model can always learn more and grow its
  understanding, and a story can always gain backstory. What ends is a pass. A pass is done when the coverage report
  says done (a `done` flag: every level of the time schedule filled by values and series readings, no process empty,
  none passing over the model's own Events, no contradictions and no reading left flat); a story's pass when the
  agreed prose is delivered and every gap in the world the story depends on is filled in the model and reflected in
  the prose (stating a gap does not fill it); a narrow task's when it has what it needs. If the user, time or budget
  ends a pass sooner, the agent says the pass is unfinished and what is left undone; budget not yet spent is no reason
  to end it. When a pass is done, it says it is done for this pass, reports what changed and records what it leaves
  for another pass, each with why it can wait; another pass can always go deeper. Pausing to report inside a pass no
  longer reads as taking the next pass. START_HERE, the protocol and the modeling context state this definition word
  for word, the storytelling profile points to it, and a report that says not done says why. The wording that asked
  agents to say why their scope was sufficient, or not to add "arbitrary depth", now says a guess with an honest band
  is not filler. `life_modeling_read` now says to begin with START_HERE, as the modeling context does. START_HERE asks
  for each Event's process_ids, the processes it changes, with a value of each at it. The method at the top of the
  modeling context sends shares that compete for a unit to series of Cuts and quantities, scale readings and states to
  dated values, as START_HERE does.
- START_HERE says the agent generates the world by guessing, each guess a step into it, and should keep moving to see
  what more guesses show rather than stop after a first sketch. The value report answers each call with what the
  values just recorded show: where a curve peaks or bottoms out and where it changes most, against its own range.
- Event importance: a model can say how much its Events matter, and to whom. An importance scale names an audience,
  such as everyone who lives in the world or those who follow one category (optionally its Concept), and 2 to 12
  levels from the most important down, each with an anchor; `event_importance` places an Event at one level, once per
  Event, scale and holder. `life_importance_record` declares scales (with the go-to preset `rarity`: top_10, top_100,
  top_1000, noted) and records judgments in batches; judging again replaces the level while the revision history keeps
  the earlier one, and the result points to Events without a level and to a crowded top level. `life_model_revise`
  can upsert both collections. The viewer's Importance picker, and the address settings `importance` and
  `importanceTop` that a chosen view can set, keep to a scale's top level, then the top two, and so on. Importance is
  kept apart from containment, Cut shares and process values in the grammar, the protocol and the paper. Models
  without importance keep their hashes.
- A model can hold the dated states of its processes directly, as `value_series`: one series per process and holder,
  each point a time with a value and an optional band given by both ends, or one of the process's defined states, and
  a tag (source, inferred, invented, exploring, sketch). A series' id is derived from its process and holder, and an
  importance judgment's from its scale, Event and holder (digests, so ids never collide and any holder fits). The
  values are the account's, not a running world's: the engine does not bind them to time zero or copy them into
  worlds. A process opened by `life_values_record` takes its initial value from its value nearest time zero, and its
  support names that value. Models without value series keep their hashes; a model with them needs this release or
  later.
- `life_values_record` records values, scale readings and states for many processes in one call, and opens new
  processes under a parent as it goes: with a unit, with a defined scale and its anchors, or with defined states, a
  process's own or a go-to set (phase, intensity, direction, presence). Recording a time again replaces its value;
  the revision history keeps the earlier one. A number needs a unit or a declared scale. Each result points to the
  next steps down the tree of processes and the tree of time: contradictions (parts in the parent's unit exceeding a
  parent that declares a sum, or disagreeing with a mean; parts in other units are named, not added), processes with
  no state (not counting one a law computes or one with dated claims), processes never divided, processes with only
  one date, and the coarsest stretches. For the processes about the asked referent, `life_model_questions` reads the
  recorded values at the asked time: the value held then and the next one, and between two recorded values it says
  the value at that time is not recorded and is an estimate still to make, not a number bounded by its neighbours.
- The viewer draws value series as curves labelled by name, states as held steps named by state (when a view holds
  more changes than it can draw exactly, the briefest states, each lasting until a different state, keep their exact
  steps and the row says how many changes are drawn approximately until you zoom in), a defined scale over its
  declared range with its anchors in the details, and shows each value from the revision that recorded it in the
  construction replay. Over long calendar spans it no longer pads the time window thousands of years into the future,
  which had labelled ticks with future years and counted "years ago" from the wrong present.
- The instructions say how a world is generated: by guessing, down the tree of processes and the tree of time, each
  level within the one above. Every opened process carries its state over time in one of five forms (a value with a
  unit, defined states, a defined scale, a Cut, or a law), guessed where unknown; the work moves between populating,
  deepening and correctness; and the understanding graph keeps the reasons, not the values. Dated history no longer
  goes through the estimation exchange into the graph. The paper and the grammar say the same.

## 0.8.0 — 2026-10-07

- Model exports and engine commands preserve the sign of zero, including through the MCP response and history
  round trip. Export verifies each model's hash before writing; if JavaScript cannot preserve another numeric
  representation exactly, export refuses with an explanation instead of writing a bundle that cannot be restored.
- The shared viewer snapshot builder and Book example reader accept both v1 and v2 history files, expanding models
  within the same memory limits as import. Model deltas preserve JSON properties named `__proto__` as ordinary data.
- A dated construction replay now captions the latest step by its playback time even when timestamps and stored
  construction order disagree. Replays by step keep their existing order.
- The npm package page and package metadata link to [meaningmodel.ai](https://meaningmodel.ai/).

- The engine keeps each model revision as its changes from the revision it was made from, in memory and on disk,
  instead of a full copy of the whole model per revision. A whole definition is kept when it has no stored predecessor
  or when the changes would be larger.
  A full model is rebuilt when it is asked for and checked against its hash, and the most recently used ones stay
  ready. The session's 256 MiB model bound now counts what is stored, so a long history of small revisions no longer
  exhausts it, and checking it no longer re-serializes every revision. On Twelve Words (232 model revisions) the
  models table goes from 242.9 MB to 3.8 MB, the state file from 265 MB to 28 MB, the engine's memory from about
  960 MB to about 170–340 MB, and a one-Event revision from 163 ms to 71 ms; every revision rebuilds identically.
- The session state file is now `life-sim-rust-session-state/v3`. A v2 file is read as it is, and is migrated on its
  first write (its whole revisions rewritten as changes, then compacted). **After that first write, earlier engines
  can no longer open it**; keep a copy of a v2 file if you may need to open it with an older release.
- A construction history file written by `life_construction_export` is now `meaning-model-construction-history/v2`:
  each model revision whose previous revision the file holds is written as its changes from it, in the engine's delta
  format. Reading expands them, so the history and its `bundleSha256` are the same however the file was written, and
  v1 files, including the published story bundles, still import. The 256 MiB file limit applies to what the file
  holds. Twelve Words exports as 12.2 MB instead of 248.2 MB, with the same `bundleSha256`. Earlier releases refuse a
  v2 file with a schema error.
- `life_construction_import` checks a history file before expanding any model in it: a portable file must carry its
  `bundleSha256`, may hold at most 512 models, each with a 64-hex `modelHash`, and each change must follow the model
  it is written from. It then expands one model at a time, each at most 8 MiB, keeps a model only while a later one is
  written as changes from it, never more than 64 MiB of them at once, and stores nothing until the checksum holds.
  These limits apply to v1 files too; the published Twelve Words and Book of Conditions bundles are within them. An
  export never writes a file that would need more kept: a revision whose previous one a reader could not keep is
  written whole. Importing Twelve Words' 12.2 MB v2 file peaks at about 500 MB.

## 0.7.2 — 2026-10-06

- Big names: with many processes on screen, the small group labels at the left no longer say at a glance whose
  processes these are. A Big names switch under Layers writes each group's name, each character's and the world's,
  large behind its own processes in the Processes view, in the group's colour, with every curve, card and link drawn
  over it. It is off by default; `names=big` in the address or in a view the model chooses
  (`life_model_viewer_view`) turns it on, and Everything keeps the choice. A name behind a nearer one fades where
  they overlap, a name stays readable however far the camera pulls back, and the names fade out as the view turns
  to Tree and are not drawn in Terrain.

## 0.7.1 — 2026-10-06

- Changing the chosen view’s detail keeps the reader’s camera mode. Series plans with numeric steps
  correctly convert calendar-year bounds into the model’s time unit.

- Notes stand at their moments: a note about a series reading is dated by that reading, so it no longer falls back to
  where it was written, and meets the reading's row in every note layout (a note still attaches only to what it
  declares). Picking a highlight on the model's card frames it: the card folds to its title, the camera turns to
  the link, note or moment and keeps it lit, and the panel opens with the model's reason first and the link in words.
  The camera is still by default (Camera Spin turns it), and a fresh still camera frames the whole view in the room
  the panels leave.
- A view the model chose keeps the reasons in view: the links it highlights are drawn bright and the other links of
  the rows on show faintly, instead of every other link disappearing; the start-here guide and the view tool ask
  for the causal links, the agent's own notes beside what they are about, and a story's pages over the moments
  they tell, and say the camera is the reader's.
- One detail control at a time: on a view the model chose, its levels are the detail and the card's slider steps
  through them, so the toolbar's subprocess stepper and Coarse hide until the reader turns to their own settings.
- The camera is the reader's: a view the model chooses says what to look at, not how the reader moves through it.
  `life_model_viewer_view` refuses a camera setting, a view recorded with one opens without it, and turning the
  camera no longer counts as leaving the model's view.
- The one thing every agent is told first, in the start-here guide and in simple mode: build a richer model
  underneath whatever you are doing. A richer world beneath a story makes a better story; a richer model beneath
  a question gives better understanding; never hold back because a part seems irrelevant. Sentences that capped
  how far an agent builds are rewritten: an existing story's unknown periods are built (tagged invented) rather
  than left unknown; deepening is limited in what may change in the story, not in how far the world beneath it
  is explored; categories open as deep as curiosity leads; a flat process where things happen is a question,
  not an answer; the depth review asks where a richer world would make the story better; and detail that shows
  a coarse reading was wrong revises the reading instead of bending to fit it.
- The viewer's default rows are the processes that change over time: a row shows when its values change and its
  readings cover at least a quarter of its own stretch, from first reading to last. Lines that never change and rows
  of single moments, such as a scene's reading among years, stay in the model and return with Show every row
  (rows=all) or Everything. The stretch is the row's own, so a model reaching into deep time does not hide a life's
  series. When the automatic row selection would leave the current view empty, available rows return within the
  selected scope and depth, respecting the reader's explicit filters. A notice appears only when rows are restored;
  it describes the display choice without treating stable values or sparse readings as missing modeling.
- `life_model_viewer_view` lets the modeler choose what the viewer shows a reader: settings in the viewer's own
  address vocabulary, the rows to show, the links, moments, readings and notes to highlight with why each matters,
  and up to six levels of detail, each labelled with what it adds. The view is recorded as the modeler's decision, an
  Understanding Node about the model and every record it names, and a new view supersedes the previous one. Viewer
  snapshots list the views and name the current one; views are not drawn as notes, and links carry their ids.
- The viewer opens the model's chosen view when the address names no settings of its own, and says so: a card beside
  the scene, Chosen by the model, gives the view's title and caption, a Detail slider through the model's levels to
  Everything, and what to notice, each highlight with why it matters. Rows, links and notes narrow to the model's
  choice until Show every row or Everything, and a highlighted link is named on the curve it moves. A reader who
  changes a setting has adjusted the model's view, and the card offers the way back; Your own settings leaves it. An
  address that followed an earlier view unchanged opens the current one and marks that the model just changed it; one
  the reader adjusted keeps the reader's settings and offers the new view.
- Links that move a series reading are drawn: they end on the reading's point of its row, where before they were
  dropped because a reading is not drawn as an Event of its own. If the first answer is hidden, the link and the
  series question use a visible answer of that series.
- Chosen process rows include their recorded scalar values. Existing Everything links show every available row.
  Live updates apply the model's new display mode while keeping compatible reader context; ordinary refreshes keep
  the reader's time position. Highlighted records can also be opened in models without a time axis.
- Chosen views reject record qualifiers they cannot resolve and relation highlights the viewer does not display,
  instead of silently selecting a different record or describing an existing relation as removed.
- START_HERE puts the method at its centre: build an account of how the present came to be, model the processes and
  relationships that could have produced it, including those not observed directly, follow their consequences to
  predict what else should be found, and revise the account with new evidence. A hypothesis is tagged exploring until
  it is settled, what it predicts is recorded before looking, and a failed prediction revises the explanation behind
  it. START_HERE also says when to choose the viewer's view with `life_model_viewer_view`.

- The tool now says when a life does not move, and lays out what would open it. Open questions put a question read
  once across years in which things happen near the top, the stretch where most happens first (a story's present
  read once outweighs a childhood read once), and name readings the viewer draws apart from their curve because
  their Event names other processes. `life_series_plan` lays out the readings that would follow a subject at a step
  the agent chooses (a quarter where the work needs detail, a year or a life stage before it), each nested in one
  existing reading with the shares it must keep on average, and `life_series_record` reports the stretches still
  read once (`stillFlat`).

- A long reading opens into its detail when any reading inside it is wide enough to see, so a few weeks read on
  their own where a period ends mid-quarter no longer hide the quarters around them, and the detail opens at a
  sixty-sixth of the window instead of a fiftieth: quarters show across the thirteen years of a story's present and
  fold back into their periods across a whole life. Share labels round to two decimals; the details keep what was
  recorded.

## 0.7.0 — 2026-10-05

- `life_model_revise` changes can add, replace and remove context roots (keyed by the Event they declare) and temporal
  Cut recompositions (keyed by their parent Cut), as the service already keys them, so a new person's inner root or
  the modeler's understanding root no longer needs the complete model resent.
- The minimal example gains two test-verified sections: issued forecasts kept beside a later one and settled by
  `realizes_forecast`, each scored as issued (section 6), and one person's mistaken reading of another, held under
  their own inner root, linked `about` the state it reads and causing their act (section 7). `life_model_questions`
  jumps now include such a reading where it answers the read Event's question differently with compatible answer
  meanings, and start-here asks what each person believes about the others and whether they are wrong.
- The start-here guide's "Do not" list adds three checks: consistent numbers can still describe the wrong thing, so
  check the question, categories and evidence; when a group is said to expect or want something, say whose expectation
  it is or how views are combined; and after a failed prediction, reconsider the explanation (assumptions, categories,
  Event boundaries, concept grounding), not only the record of the miss.
- The start-here guide hands an agent on: if it has not yet called `life_modeling_context`, it calls it with its
  purpose (all nine listed) to get the workflow for that purpose, adding `sessionMode` continuation to continue
  recorded work, so an agent whose client never shows the server instructions still finds the storytelling workflow.
  The loop asks agents to keep the deliverable of the project they were given in the model (the story, report or
  forecast, not every conversational answer), each passage linked to the Events it renders: the storytelling tools do
  this; other text is registered once with `life_narrative_register`, then revised with `life_narrative_edit` or
  `life_narrative_batch` and moved onto a new model revision with `life_narrative_rebind`, so that
  `life_revision_check` can list the passages a change affects.
- Development in the workflow, not only the guide: a new open question, `development-missing`, asks about each person
  with nothing followed over time (no question about them read at two dated times), which the series checks could not
  see when no series existed. After a life dossier, `life_story_life_trends` returns `development.missing`: for each
  character the model does not yet follow, a `life_series_record` call prepared with one reading per dossier phase and
  the dossier's reasons, and its next step puts recording that first. Both carry the paper's questions about change:
  what was developing, who anticipated it (unknown without a record), what changed for whom, and how each affected
  process responded over the relevant later timescales.
- The minimal example now records a concept carve in the host's fields (concepts with label and differentia,
  a specialization, an abstract Cut), test-verified; the start-here guide points to it and warns that the
  grammar's notation is not the tool's field names and that the Book profile's vocabularies are not defaults.
- `life_series_record`: a series id holds one subject (reusing it for another subject is refused rather than
  replacing that subject's readings), and recording an interval again replaces the whole reading, unlinking causes it
  no longer names. The decomposition guidance makes a carve a Cut only when a question divides a declared unit.
- Every concept an agent divides is carved by Fractal Intelligence's conceptual decomposition: the
  start-here guide and the per-mode method now ask for the frame, the ascent through broader concepts,
  the four tests, kinds kept apart from dimensions, and recursion as deep as it pays.
- `life_document_import` notes when a text or its label names Project Gutenberg, whose license
  applies while its name is attached; the start-here guide asks agents to strip a distributor's
  matter and name and describe the source by author, title and first publication.
- Record early, then revise, and keep forecasts as issued. The start-here guide asks agents to put rough readings in
  at once, tagged sketch or exploring with the reason they rest on, open the viewer live so the user watches the model
  fill, and record the same intervals again with the better value, the tag that now fits and the reason for the
  change; new evidence can make a reading less certain as well as more. A `life_series_record` reading takes an
  optional confidence from 0 to 1, the modeler's own uncalibrated note, kept in its provenance and shown on hover.
  Forecasts are different: each is issued once, as its own forecast Event and Cut with its horizon, evidence cutoff
  and what settles it, and a changed view is a new forecast beside the old one; each is scored as issued. The minimal
  example's section 6 shows the records, test-verified.
- A live viewer link now fills as the model grows: it follows each model revision the server records after the one it
  shows (every `life_series_record` among them), as well as saved graph revisions, so a user can watch an agent's data
  arrive. It follows the newest revision without a child of its own, found through parent links, so submitting an
  older revision again never takes the view back. Live mode also works for a modelHash alone. A live view reads each
  new revision once and replays at most the last 60, so following a large model does not slow the agent's own calls.
- A model built from an existing text reads that text: when a graph holds an
  imported source document and no rendered prose, the reader shows its pages in
  order, each placed in time by its `grounded_in` links. Paragraphs survive CRLF
  line endings, and `_word_` reads as italics.
- The processes view puts the characters (principals, and subjects the model
  gives an inner perspective) in one band and the world in another, beneath
  them by default; Show offers "Above them" (`world=above`).
- In Tree, an opened category's rows sit one level below the answer they
  divide, ordered right after it, and its question is captioned with the answer
  it opens. The Events `life_series_record` makes to carry readings are marked;
  views draw them as the curve rather than as Events, and open questions do not
  count them among what happens in a life.
- Draw every document and note attachment by default (`noteLinks=some` shows only the layout's usual links).
- Add a Smooth slider to the viewer's Time panel, set a little above zero by default (also `smooth=` in the link; `smooth=0`
  draws the readings exactly as recorded).
  It blends the steps between readings within each recorded stretch, never across
  a gap, and changes only the drawing: pointing still shows each recorded reading.
- Carry the method into every mode. The modeling context and session prompt
  now give each purpose its own reading of it (creative work, reconstructing a
  source, person reflection, observation, forecasting, counterfactuals, memory
  and feedback on a human author's work), and the storytelling add-on's
  delegated tasks carry a five-line core: categories first, series over time,
  open what matters, ask what each change means, tag every record.
- New open questions: a series with a stretch nobody read while Events happen
  in it; a judgment kept as one number on an authored scale, asked what it is
  made of; and, when questions are read at a moment, each person with no
  reading covering it, asked for one before the scene is written.
- Resting on a reading in Processes now shows what moved it first: the
  reading's own tagged reason (as `life_series_record` writes it) or else its
  Event's description, then its period and tag, before the question and unit.
- Add `life_series_record`: one call records a whole series of readings of one
  question about one subject, each a dated Event with its shares, reason, tag
  and optional causes, as one model revision through the ordinary change path.
  Readings may nest; a second series can open one answer into its own exclusive
  categories on the same Events. It refuses what could not draw as one series (a
  reworded question under the same id, partly overlapping readings, an opened
  category without a matching reading) and reports how many readings will draw
  as a curve and why any will not.
- Show the book's own processes. With the reading position on, Story
  processes opens with every process as a row of phases across the text, in
  reading order rather than world time; selecting a phase opens its process,
  description and passage evidence.
- Ask what the model has explored. Open questions now name a childhood or
  youth in which nothing happens, and lives cut off at the same moment as other
  lives (in a story, what became of them afterwards?). For questions that ask
  for an average over each stretch, finer readings inside a long one must
  average to it, and where they cover part of it the tool states what the rest
  of the stretch must average and asks whether that makes sense; readings held
  in different perspectives are never compared. For a company, protocol or other
  non-person subject, a reading that moves sharply from the one before asks what
  that change means, until a cause is modeled. They also ask to open a long reading that
  spans Events with no reading after them, and to use one wording when the same
  question is asked in different words.
- Serve the point of the tool first. A new start-here guide says what the
  Meaning Model is for (an explorer's mind that holds a world across whole
  lives), how long readings and the finer readings inside them relate, the
  working loop between the world and the writing, a checklist for living with
  each character, and tags for what is sourced, inferred, invented, explored
  or sketched. It opens the server instructions, the modeling context and the
  session prompt, and is the first required resource before the grammar. It
  asks agents to find a concept's mutually exclusive categories before putting
  numbers on it, follow them over time and open the ones that matter, and to ask
  what each change means.
- Turn the Cut remainder off by default. A Cut whose answers sum to one is
  stored with an explicit zero remainder; a Cut that names no remainder and
  does not sum to one is refused with the reason, never padded. Name a
  remainder only for a share that is genuinely unresolved. Stored models and
  the engine contract are unchanged.
- Draw each Cut reading as a level across its whole interval, the average it
  records, instead of a point at the interval's start joined to the next
  reading by a straight line. Readings opened inside a longer reading stay in
  its series: zoomed out, the longer reading stands for them; zoomed in, they
  show. Once a reading is opened, the time its finer readings leave uncovered
  shows, dimmer, the level that time must average for the reading to hold, so
  what is drawn keeps the reading's average; where no level can hold, nothing is
  drawn. Readings that partly overlap are a conflict and stay in the independent
  Cut view. Time that no reading covers stays empty, the last interval is drawn
  to its end, older authored series are no longer held after their last sample,
  and a remainder row appears only when some reading leaves a share open.
- Require each fresh agent to read the current grammar before modeling in any
  mode. Add a paginated guide-reading tool for MCP clients without resource
  access, while keeping comprehension and agent behavior explicitly unverified.
- Import UTF-8 books and documents as ordered source nodes with automatic
  paragraph grouping and word-boundary splitting for long passages. Preserve
  exact text, byte positions, source hashes and access scopes without treating
  imported statements as accepted facts or adding them to a manuscript.
- Before presenting a temporal demonstration, guide agents to read back changing
  processes and inspect the viewer. Separate missing modeling from unsupported
  display data, time settings and filters; a map or Event span alone is not a
  changing account.
- Show dated scalar claims and approved process estimates in Processes and Tree,
  retaining units, native time, source, uncertainty and construction history.
  Keep incompatible accounts separate, stop curves at their last sample, and
  retain isolated or conflicting values in Numbers. Explain when Event bars have
  no compatible numerical curves to display.

## 0.6.9 — 2026-10-04

- Agent guidance asks for the user's goal when unclear and offers the local
  viewer, reusing prior choices on continuation. It prioritizes broad coverage
  of changing processes and their trajectories, beyond a starter model or notes,
  while preserving uncertainty and the agreed scope.
- Guide agents to show several processes through their represented time in the
  viewer, distinguish time playback from live revision updates, and avoid
  invented motion or values added only for display.
- Explicitly encourage inventing process definitions, scales, mechanisms and
  candidate trajectories. Missing measurements permit labeled hypotheses and
  estimates; proposed models remain distinct from observations and fabricated
  evidence. Candidate laws can be explored before their predictions are validated.
- Favor an early batch of coarse, inspectable processes over prolonged planning
  or per-process review. Extrapolate into overlooked relationships and histories,
  then revise these proposals and dependent work as evidence or canon changes.

## 0.6.8 — 2026-10-04

- Alien second-judge checks can record validated human or caller-supplied answers
  without an estimator, retaining declared isolation and provenance. Diagnosis
  counts these checks without claiming verified independence.
- Alien follow-up guidance names pending solver, compiler and curator work.
  Redirected retries retain their original population state and explorer cue
  unless explicitly overridden, and show the curator's alternatives.
- Commission avoidance reaches the appropriate roles without exposing mechanism
  families to target-blind builders or world curators. Diagnosis shows returns
  to avoided concepts. The atlas includes assessments and preservation reasons.
- Explorer outputs accept `isolation.explorer` as well as the legacy key. Clarify
  isolation warnings, oracle premises, automatic assignment and signature
  coverage; render Alien payload validation failures as readable field messages.
- The viewer shows the Meaning Model's logo beside the model's name, linking to
  meaningmodel.ai, and uses it as the page icon.
- Link the paper to meaningmodel.ai for installation instructions and interactive
  examples.

## 0.6.7 — 2026-10-03

- Terrain notes follow the recorded owner or the containing life, including
  moments outside process rows. Unassigned notes use a separate lane instead
  of gathering over the last person; models without terrain rows remain valid.
- Notes outside the visible time window stay hidden during story and
  construction playback. An explicitly selected note remains available for
  inspection.
- Clarify the README's two architectural contributions, comparative numbers,
  workflow entry points and memory persistence. Explain that optional transcript
  capture stores only caller-supplied messages and that paper reading is optional.
- Make the package guide's links to repository files absolute GitHub URLs. The
  npm page resolved the relative links to missing paths under `mcp-server/`,
  and they also broke when the guide was viewed on GitHub.

## 0.6.6 — 2026-10-03

- The Book publication copy omits private coordination from non-rendered notes
  while retaining its construction sequence, native models and October 2 prose.
  The publication mapping distinguishes changed graph hashes from the original
  evidence identities used by historical reviews.
- Memory guidance calls for bounded re-entry after relevant new reports and
  corrections, not only at startup. It makes stale derived accounts explicit:
  source changes do not automatically invalidate or revise their dependents.
- Revision checks explicitly identify concept, abstract-Cut and relation changes
  as requiring manual review of linked notes and other dependents.
- Cut answers retain their declared meanings, including the remainder, through
  estimation, storage, rereading, draws and portable history export. Legacy
  records keep their identities; missing definitions are reported rather than
  reconstructed from answer keys. Definition changes now flag dependent work
  even when the numerical shares stay unchanged.
- Understanding outlines distinguish a note's recorded model basis from the
  currently bound revision. Rebinding supplies the exact revision-check call;
  a different basis alone does not establish that a note is wrong. Modeling
  guidance now demonstrates historical reports with separate value and
  evidence dates, and the engine conformance account covers current-time world
  revision as well as genesis refinement.
- Model questions and scene preparation respect native process and account
  access scopes and identify partial summaries. Graph evidence must match the
  supplied model. Whole-note reads retain report sources and evidence metadata.
- Shared exploration guidance allows agents to try new categories before their
  usefulness is known and build on them to discover their consequences.
  Curiosity may guide inquiry in descriptive work; factual outcomes still
  follow evidence. Speculative structure remains explicitly provisional.
- Ideation agents can retrieve the accepted payload schema for each record
  kind on demand, directly from its runtime validator. The normal guide stays
  compact, and task-text hashes are distinguished from review-prompt hashes.

- Optional memory transcript capture retains visible user messages and agent
  responses as scoped, linkable source nodes. Stable IDs preserve exact text
  across retries. A per-context switch stops future capture without erasing
  existing sources; paginated retrieval keeps transcripts separate from
  derived memory and modeled state. Capture requires messages supplied by the
  caller or chat integration, not background access to conversations. Transcript
  reads and capture validate stored settings and source integrity; generic graph
  edits that leave inconsistent capture settings, message text or placement are
  rejected instead of being presented as intact sources.
- Agents start from operational guidance and purpose-specific instructions;
  full-paper reading is optional in every workflow. Profile compilation and
  mechanism search no longer require paper-access records. Shared instructions
  state the Cut, perspective, concept-application and refinement contracts and
  require consulting relevant recorded states before consequential use.
- Shared instructions explicitly frame construction as making the agent's
  learned world knowledge into an inspectable world model, using that structure
  for further discovery without requiring prior measurement. Inferred accounts
  remain distinct from observations and are checked against evidence.

- Core agent/user memory maintains attributed records and the ongoing processes
  of work and personal context through the existing model and Understanding
  Graph. Scoped start, record and query tools preserve evidence, temporal
  context, revisions and explicit branch selection. Durable storage remains
  opt-in; capture within a chosen scope is performed by the calling agent.
  Retries reconcile entries against the current chosen branch, and changed
  context declarations cannot silently expand the original delegated scope.
- Human-author feedback is a selectable workflow. The storytelling add-on can
  prepare a read-only feedback task from exact graph material or supplied text;
  the human retains authorship and creative decisions. All entry routes share
  recursive exploration, macro-to-micro modeling and attributed understanding.
- The paper explains continuing process-based memory, cumulative distinctions,
  re-entry after corrections, and human-led writing with LLM feedback. Its
  world-model construction framing and citations are preserved, and its
  UnderstandingNode examples include tension and surprise.
- Conversation guidance reuses known revision history and batches durable
  findings. Controlled read-back targets substantial deliverables or specific
  fidelity questions rather than every reply. Recursive construction remains
  common to all modes. Guidance distinguishes uncertain occurrence dates from
  Event duration, requires native subject links for process queries, and states
  the limits of memory recall and historical/runtime state projections.

## 0.6.5 — 2026-10-02

- The viewer can replay retained construction history in revision order when
  clock times are absent. It labels those steps by order without inventing
  timestamps; fully dated histories retain clock-based playback.

## 0.6.4 — 2026-10-02 (source candidate; not published to npm)

- The repository's Book example and paper inventory now describe the reviewed
  2 October construction. The portable example preserves its public revision
  history, and its importer verifies that history and exact manuscript rendering.

- Shared guidance gives agents a concrete route to discovering categories:
  examine differences the current grouping hides, model a useful distinction,
  try it in other contexts and follow what it reveals. The agent chooses the
  categories and depth; no taxonomy, quota or new validation gate is imposed.

- Author records append after existing visible sibling positions even when an
  imported graph starts a new revision chain or edits retain higher positions.
  The authoring clock stays separate. A collision with an inaccessible sibling
  is refused atomically with guidance for an authorized read; scopes are never
  widened automatically.
- Deepening returns a compact recording basis with exact preparation arguments
  and evidence identities, so findings need not duplicate large nested review
  packets. Oversized preparations identify coherent child units and a read
  route while preserving the whole-work question. Existing size limits and
  complete-evidence requirements remain.
- Shared exploration guidance asks agents to follow what each substantive
  discovery opens up next and explain the scope and remaining questions when
  stopping. A local improvement does not establish a whole-work review. The
  guidance adds no required depth, numerical changes or review rounds.

## 0.6.3 — 2026-10-01

- `life_understanding_record` takes the node kinds and relations of the
  Understanding Graph paper as well as the construction record's own: kinds
  foundation, surprise, repetition, consequence, tension, serendipity,
  experiment, analysis, model, randomness, library and evaluation; relations
  questions, validates, invalidates, contextualizes, abstracts_from and
  diverse_from. A validates or invalidates link is the holder's judgment, not a
  verification. A passage records the thought behind it with an `inspired_by`
  edge through `life_narrative_batch`. A story's author reflections take the
  same kinds and relations.
- Model questions ask a record of thoughts to read itself when it uses none of
  the recognized exploration kinds, since kinds are only labels. Each record is
  its own scope: a story's author reflections by their story, other notes by the
  root that holds them. A maintenance pass can say that its record is sufficient
  here, and that does not silence another record.
- The viewer names each note and each story-author reflection by its own kind
  beside its category, instead of showing most only as "Thought" or "Author
  record".

## 0.6.2 — 2026-10-01

- `life_revision_check` follows numbers as well as text. A Cut whose weights
  alone change changes the modeled state of its Event. For a value on a defined
  scale, such as a rating, a process's declared state and the attributed
  accounts of its value (claims) are kept apart: a changed state reaches every
  Event that carries the process or that its subject takes part in, and a
  changed account reaches the Events at the moment it is about. The scenes and
  notes of those Events and the Events they cause are listed, with what changed
  them. Before, a scene linked to the Event of a reweighted Cut was not named.
- Scene preparation gives each person's values on a defined scale, where the
  model keeps them: each process's declared state and rubric, and the accounts
  of it known by the scene, each with its holder, evidence, cutoff and
  uncertainty. Competing accounts stay apart, and a process with only an initial
  value is included. These are what the model declares; values a running world
  computes as it advances come from `life_view_query`, checked against its
  projection time, not from this summary. A state makes a choice more or less
  plausible; it does not dictate it.

## 0.6.1 — 2026-09-30

- Construction is the work in every mode. The shared instructions ask the agent
  to start from the macro-processes, build structures on the existing ones and
  open their trajectories and sub-processes; reviews and readings show where the
  model is thin instead of being the next step after every change. Model
  questions ask when processes stand unrelated or readings outgrow processes.
- Generating and describing share one construction loop but not its strategy.
  Generative work lets draws and random words propose alternatives and keeps the
  most interesting with a recorded reason; descriptive work asks for the data the
  model lacks and infers what the evidence supports. There an outcome is realized
  from the evidence, not from a draw: a draw samples a hypothetical scenario, and
  `life_direction_draw` says so.
- A review that exposes an unmodeled assumption or an inadequate process is
  answered by developing the model; otherwise the agent records why the model
  stands. Each review record keeps apart the model revision of the version it
  read and the one current when it was recorded, and reads from the revision
  chain whether the first is an ancestor, a descendant or on another branch,
  or says the relation is unknown when the chain cannot be read.
  Without `reviewed.graphHash`, the version read is the `graphHash` given, not
  the newer head the record goes to. Earlier reviews of the current revision are
  named as a signal that the work may be circling, and the guidance treats
  independent reviewers reading one version together as one round, not a
  repetition.
- Storytelling asks which assumptions have not been modeled yet and which could
  stretch back far in time to create a deeper story.
- The paper states the believability question and its working hypothesis,
  distinguishes generative from descriptive work, and draws the construction
  loop the agent is asked to perform.
- The viewer has a **Default** button (and the `0` key) that forgets this tab's saved view, camera, time and reading
  position and reopens the model as it first opens. Event names and level labels keep clear of the love-or-fear
  cards, and in a window smaller than 1500 by 950 a card with no room waits instead of covering the scene.
  Resetting also keeps an explicitly selected story in standalone `?data=` links.
- In Tree, documents and notes stand on the floor of what they belong to (the new **On floors** layout, the default
  there): at its moment when a note is about a dated Event, else where its process or home Event begins, else beside
  the note it links to. Only the first kind's place along the floor is a date, and each tooltip says which it is.
  Processes keeps the Original band; a chosen layout is kept in the address. Decisions and love-or-fear cards in
  Tree stand over the Event they decide or read.
- **Hide undated notes** (off by default) hides documents and notes that are about no dated Event.
- **Hide unopened processes** keeps life periods visible even when their duration also puts them in a person's process inventory.
- The reading position strip is off until asked for (Layers, or `reading=on`). A colour key under the title names
  whose colour is whose, with grey for what a Cut's answers leave open. A person or the world without curves is named
  only where its Events are drawn, so its name no longer stands among another person's rows.
- A causal link that crosses other processes arcs over their curtains instead of running through them, so the long
  links of a broad model stand above it. Links within one row keep their arc. The document layout choices wrap to fit
  their menu.
- The play sweep stands from the lowest floor or Event drawn to above the highest curtain, so in Tree and beneath
  the curves it passes through everything as the years play.
- While the years play, nothing stands past the playhead: a document whose place lies ahead (in the Original band a
  note stands at the middle of its moments) waits for it, and every process's readout follows the playhead.

## 0.6.0 — 2026-09-29

- Modeling guidance encourages discovering implicit trackable concepts, opening
  their processes and building further abstractions on the explicit structure.
  Storytelling remains an optional, open-ended use of the general grammar.
- Story direction includes the author's recorded ideas, relevant model evidence
  and attributed reviews. Recorded readings and telling phases identify when
  their source text changes, so revisions can be reviewed in context.
- Large MCP replies retain their complete structured result without duplicating
  it in text. Oversized results fail explicitly with smaller-query and file-export
  guidance instead of silently truncating the graph.
- Book and author-life choices remain grouped in the shared viewer. Standalone
  exports preserve telling processes and the rendered manuscript.
- The paper and grammar clarify the construction method and its evidence limits.
  The revised Book of Conditions example and both downloadable stories include
  attributed review and revision records; full stories remain separate from the
  npm package.

## 0.5.2 — 2026-09-28

- Shining starts off; an explicit choice to enable it survives shared links.
  Public viewers can retain readable model addresses when switching models.
- The time views can lay Events side by side or nested by declared containment,
  and place documents and notes as originally, nearby, overhead or centered
  above, optionally with every attachment shown without hovering.
- The viewer's controls give the scene the window. The model's name, which is
  also its picker, and its counts share one row with the controls; time has one
  row at the bottom, with the caption and reading position just above it.
  Rarer switches sit in the Layers, Camera and ? menus, the description, links
  and keys in the last. Graph and Space controls join the same row, and panels
  on the right end above the time bar.

## 0.5.1 — 2026-09-27

GitHub release; not published to npm. Its changes are included in 0.5.2.

- MCP graph viewers can follow saved revisions with `mode: "live"`, including
  bound model changes and prose. Guarded refreshes retain reading and camera
  context, wait during interaction or playback, and pause at ambiguous branches
  or inaccessible revisions. Exact snapshots remain the default.
- The story reader keeps an opaque toolbar and contains scrolling within its
  own painted panel, without elastic scroll overshoot into the background.
  Passage navigation leaves room for the toolbar, and the reader opens in Graph.
- A selection is easy to let go in every representation: a click on nothing,
  on the same record again, or Escape clears it everywhere. Turning, panning or
  pinching a 3D view never selects, and neither does another mouse button or a
  modifier key. With an inspector open in the time views, a click on a curtain
  or the ground closes it instead of pinning the next reading.
- Structure selects a row when it opens and lets it go when that row closes. The
  selected row is marked, and Selected has a Clear selection button.
- Selecting a Graph record no longer moves the camera. Graph and Space
  inspectors end inside the window and scroll, so every connection can be reached.
- The viewer describes a model in its own terms. Counts, legend lines and
  controls appear only for records the snapshot has; story wording, the reader
  and the love-or-fear count appear only for a model that has them. Levels name
  lifecycles and parts in the singular or plural they count, a local frame is
  not called geography, and a position shows its own declared label.
- Terrain opens for a model with few functions instead of falling back to
  Structure.

## 0.5.0 — 2026-09-27

- Modeling guidance now distinguishes qualitative places, declared coordinates,
  and dated location histories. Spatial questions identify incomplete declarations
  without inventing geometry or making every model use coordinates.
- Story depth review can inspect disclosure plans attached to stable passages and
  document spans. Reader knowledge remains distinct from what a passage depicts;
  missing plans prompt exploration without imposing a numerical reader model.
- All three workflows share controlled read-back guidance: compare independent
  readers with and without the selected material, and report absolute fidelity
  separately from additional information recovered. The paper and MCP guides
  describe the current workflows, viewer and evaluation limits.
- Space and Graph support the same keyboard movement as the time views:
  W/A/S/D along the ground, Q/E vertically, arrow keys to look and Shift for speed.
  Typing in a field does not move the camera.
- Grouped static snapshots can use the same viewer below a website path;
  switching models remains within that collection and origin.

- Returning to a model in the same browser tab restores its own view, time and
  record selection. First visits fit the new model’s time range. Model switching
  still loads the selected snapshot; representation changes stay on one page.

- Processes, Tree, Terrain, Graph, Structure and Space share one page and
  retain the selected record and time when switching representation. Detail and
  focus choose among the kinds of record Show includes and never switch the
  representation; Coarse returns the current view to its broadest level.
  Recenter (Home) fits the current view. The top controls can be hidden and sit
  in rows by purpose: Model and Focus are compact choices, and Focus lists each
  whole under whose it is. How to read it opens on request (H), and Text hides
  the names, values, dates and cards in the view (N).
- Space draws only declared coordinates, to scale and one reference frame at a
  time: poses, position vectors and scalar position coordinates, with declared
  precision, positions held for an interval, exact timed moves and latitude and
  longitude as a map. Coarse life locations show home, work and visits as role
  lanes with unrecorded gaps; successive locations are joined as a sequence,
  never as a route. Places without coordinates are listed with their Events,
  and presence is shown only where it is declared.
- Graph opens on an overview that draws Cut answers within their Cut, Cuts
  within their Event and relation records as their links; every record is one
  switch away, and choosing a record the overview holds opens it.
- Lens readings are drawn once per act: a deeper reading divides the answer it
  reads within instead of covering the act's reading. The love-or-fear cards and
  their count come from the built-in lens's readings. Cut curves are named by
  their answer, with the question once per series and the remainder last.
- New or changed prose must declare the Events it renders or an explicit,
  text-bound reason for having no such links. Scene defaults, narrative edits,
  splitting and merging preserve these declarations. Grounding proposals require
  author confirmation; story release checks reject unresolved passages.

- Comparable dated Cut answers now shape numerical curtains in the original
  3D viewer. Exact recorded shares remain inspectable; connecting segments are
  explicitly visual interpolation, with no extrapolation beyond the readings.
  Hide flat lines temporarily removes Event interval bars and constant numerical
  rows so changing profiles are easier to see.
- The viewer can hide unopened process branches while retaining recorded
  developments and stable values. The Book of Conditions import also restores
  its source's qualitative process developments instead of leaving them only
  in the accompanying character notes.
- The viewer displays recorded numerical Cuts directly from the model, with
  their complete answer shares, units, conditioning and provenance. Dated
  readings appear in the original time view; Numbers also exposes undated
  readings and scalar initial values without inventing continuous trajectories.
  Tree defaults and model switching preserve the same hierarchy controls for
  models with and without numeric process paths.
- Story modeling preserves recursive exploration: discoveries can lead to new
  processes, relationships and questions even when no defect is known.
  Provisional ideas and drafts can develop while explanations remain open;
  depth review applies before scene commitment. Numerical sampling is optional.
  Fear/love is an available lens rather than an automatic backlog for new stories.
  The bundled Book of Conditions example illustrates life, institutional and
  emotional modeling without imposing its categories on other stories.
- Open-question responses retain local sufficiency reasons and reopening
  conditions for the caller to reconsider. Explicitly superseded sufficiency
  notes no longer suppress questions; unrelated model changes do not discard
  those judgments automatically.
- Depth reviews can select exact model records alongside a life dossier and
  include records anchored by selected graph context, even when the full model
  exceeds the inline budget. Omitted and frozen-runtime evidence is explicit;
  readiness remains the calling reviewer's assessment. Changes to story-root
  text now invalidate reviews when that text supplies the actual plan.
- Saved work can be found through `life_saved_work_list` without remembering a
  graph hash. It lists visible branch heads under the supplied scopes for replay
  and continuation. Setup examples now retain work in a private SQLite file, and
  startup warns when no state path is configured; MCP session records remain
  process-local.
- Existing books can use their native model records for deepening and depth
  review with `lifeTrendsNodeId: null` and `modelEvidenceRefs`. Findings still
  require actual evidence; this mode does not replace the life-trends dossier
  required for committing a new scene.
- Construction history can be exported to `destinationPath` and imported from
  `sourcePath`, keeping substantial books out of chat/tool payloads. Local JSON
  files are capped at 256 MiB; exports never overwrite files and return compact
  checksum receipts. Inline exports remain available up to 1 MiB. File imports
  check the bundle checksum before registering revisions.
- Long histories no longer hit a 32-model MCP registration limit. Node keeps
  32 recent model summaries and permits up to 32 concurrent model writes;
  immutable revisions remain subject to the Rust storage limits reported by
  `life_engine_status.engine.nativeLimits`. Model mutation receipts retain a payload
  hash and byte count instead of duplicate model text, preserving same-process
  retry checks without exhausting receipt storage on large histories.

- The browser’s Structure view opens Event containment, process decomposition and
  conditional Cuts as separate expandable structures. Shared references, local
  answer weights and native clocks are preserved; the complete manuscript and
  raw records remain available.

- Playback reveals dated paths, Event bars, labels, and links only as their time
  is reached. Process paths start at their first sample, and rewinding hides
  future content again while keeping the complete manuscript readable.

- The reading-position panel can be hidden and restored, with its visibility
  retained in the URL.
- Subdivided parts stay as expandable parents in the reading track. Nested
  passages keep their own links, and opening a parent reads its current children
  within the complete manuscript without repeating retained historical prose.
- Split and merge link assignments can move selected links with
  `keepOriginal: false`, preserving their predecessors in earlier revisions.
  Split originals remain current containers; whole-part links can stay there.

## 0.4.0 — unpublished candidate

The v0.4.0 tag has a draft GitHub release; this version was not published to npm.
The changes below are included in the 0.5.0 candidate.

- The MCP bundles its browser viewer. Ask the assistant to open a model or
  model-bound graph; `life_model_viewer_open` returns a local link to the exact
  revision without requiring a separate viewer checkout or run transcript.
  Calendar-based stories with numeric paths use the visual timeline; other
  models use a record inspector that preserves their units. Views are read-only
  snapshots, require complete scope access, and last while the MCP runs (up to
  sixteen open snapshots). Nothing is published by opening a view.
- The reading-position track selects passages independently of world time, with
  proportional prose lengths and Previous/Next controls. Selection highlights
  documents and their explicit Event links; reading opens separately and retains
  the entire manuscript. Document roots and their links remain visible.
- `life_document_project` derives UTF-8 byte coordinates from one exact native
  render. Optional `document.span` records follow stable passage boundaries and
  retained split containers through length edits; missing or reversed endpoints
  remain unresolved. World intervals and process values are unchanged.
- Split and merge operations accept explicit incoming or outgoing semantic-link
  assignments, preserve originals as history, and report omitted assignments.
  New leaves do not silently inherit every claim from the old passage.
- The Book of Conditions importer now records reviewed depiction links separately
  from general route associations, including the publication scene in Chapter IX.
- Source and npm exports reject local model databases and scratch artifacts;
  viewer packages exclude generated datasets. Legend and span labels render as
  literal text.
- Revision checks do not ask for Event links on title-only document roots.
  Prose-drift checks match whole words, so removed phrases beginning with "he"
  no longer match current text beginning with "she".
- Director findings distinguish model repairs from prose repairs. Contextual
  evidence can make any principle inapplicable, and shared voices or quiet scenes
  need not be defects. A prose-only repair requires an answer and a fresh passing
  review of the exact changed prose, without forcing a world-model change.

- Lenses: ways of seeing that the modeler finds, defines and asks of the model.
  `life_lens_define` records a lens (a question such as whether an act comes
  from fear or from love, or whether a person is wanting, bartering or standing
  for something; the kinds of record it is asked of; and its answers, or none
  when they are to be found case by case) as an Understanding Node of kind
  `lens`, linked to who or what it looks at. `life_lens_questions` asks every
  lens of every act, period, life or Event it applies to, lists the records
  still without an answer with the Cut id to answer each, follows where a
  person's answer changes over their life and where it never does, and keeps
  asking which other lenses would see what these cannot. Answers are ordinary
  Cuts whose ids begin `lens.<id>.`, so they are weighted, keep a remainder, and
  can be estimated and drawn; the engine is unchanged. Fear or love is built in,
  and its answers recorded before lenses existed still count. A lens on acts asks
  of every drawn decision through what was then done (the realized
  continuation), of the acts its `about` names, and of any moment answered
  under it; the other moments a person is the subject of are listed as
  candidates, since the model does not say which are acts and which merely
  happen to them, and answering one makes it a record. Change arcs are not
  periods, and a lens's Cut id keeps the Event id unchanged. Moments inside a
  person's change arcs are candidates too; an act lists the other principals
  who take part, whose own act is asked of them once it is modeled as its own
  Event; a record whose description reads like a note to the modeler is
  flagged; and defining a lens again revises it, the new version superseding
  the old while its answers keep their Cut ids.
- `life_estimate_cut_shares` no longer tells the estimator the lens readings of
  a person (lens answers, and fear-or-love answers in their own words) as part
  of their modeled state, so an estimate cannot read its own lens's answer for
  the period around it. It warns when a situation text reads like a note to
  the modeler, and it normalizes and records an estimator's rounding drift of
  up to two hundredths instead of refusing it; a caller's distribution must
  still sum to one.
- The estimator is told whose act it judges, the Event's subject by the name the
  model gives them, so a situation that centres someone else is still read as
  the subject's. A lens reading of an act that has happened is not warned about
  for being lopsided, and defining a lens warns when an answer shares a word
  with the model's own Cuts (wants, feelings, expectations, decisions).
- From an independent review (26 September): a lens version has a signature
  (its question, records and answers), which its answers carry in their unit;
  answers given to an earlier version are listed as stale, to be answered again
  under the same Cut id. Trajectories compare readings as distributions: a
  reading that puts most weight on none of the answers is unclear and asserts
  nothing, a close difference is a possible change to look into, a clear move a
  change whose cause is missing, and a large move under one answer a shift.
  Revising a lens from a stale graph hash writes at the newest head. Timed
  model questions without a story graph say the draw history is unknown rather
  than failing. A draft direction records the prose it read, and release
  refuses prose changed since; the director's draft task renders only the
  story it directs. An estimator's complete shares are scaled to one in both
  directions.
- Lens trajectories follow the theory's rules for comparing readings: only
  compatible readings (one person, one kind of record, one lens version with a
  fixed vocabulary; fear or love compares by its love and fear families), with
  the remainder kept in the distance, each labeled an attributed account, and a
  change placed in the estimate, the situation or the person before a cause is
  sought. A lens whose answers are found case by case is exploratory and has no
  trajectories. A record a lens does not fit is declined with a note, not a
  number; old not_applicable answers count as declined.
- An estimate records a signature of its Event's text, and a lens reading of an
  Event rewritten since it was read is listed as stale. Every Event answered
  under a lens is one of its records, change arcs included. `life_lens_questions`
  takes an optional `modelHash` to read a model the graph is not yet bound to.
  A lens reading that fits none of the answers is warned about in the lens's
  terms, and a rebind names dropped anchors only when there are some.
- A withdrawn record leaves the current account in the engine: a withdrawn
  abstract cut no longer takes part in the hierarchy's acyclicity check, so a
  replacement may reverse it, and a realization of a withdrawn concept no longer
  covers its Events in semantic coverage.
- The engine keeps up to 512 model revisions (256 MB) in a state file, up from
  64 (64 MB). A story model is revised often, every applied estimate being a
  revision, and a construction replays through every one, so 64 was reached in
  three rounds of lens estimates on one story.
  `life_model_questions` gives lenses with unanswered records up to two places,
  and its standing questions now ask which ways of seeing could explain what is
  being modeled.
- A lens reading is held by someone, so it now sits beneath its holder instead
  of on the record it reads, where it carried the world's authority. The engine
  has an `about` Event relation: the source is about the target without taking
  part in it, and it carries no causal meaning and no context.
  `life_lens_place` adds the holder's understanding root (a context root of
  kind `understanding`) and one reading Event per record, contained by that
  root and linked `about` the record, and moves the lens's Cuts that sit on the
  record onto it with the same ids, questions, units and weights. A lens has a
  `perspective`: the modeler's reading (the default), or the actor's own
  reasons as canon, which go on an inner Event under the actor's inner root at
  the decision. A lens keeps its perspective across its versions: a different
  holder is a different lens. It also has a reading type (allocation or
  support, by default support), the divided unit in words and a status.
  A model that declared no context roots gets its world's top Events declared
  as accepted world, and placement refuses to split Cuts that condition across
  them. A Cut that merely matches a lens's question is reported and left in
  place, since it may be canon, and Cuts in a conditioning or recomposition
  chain are not moved alone. The tool lists the estimates to recheck: those
  made without an Event-text signature, which may have read lens readings as
  part of a person's state. The estimator reads a reading Event through its
  `about` link: the record's text, subject and signature, and the record as the
  model holds it for the modeler's reading, and the actor at the decision, from
  the decision's text, for an inner Event. `life_lens_questions` shows where each open
  record's and candidate's reading goes, and the model's open questions ask for
  readings still on their records to be placed; declined records no longer
  count as open there.
- From the fifth round on the published story: a reading of an Event rewritten
  since it was read is stale even when it answers the lens's current version
  (the check was skipped for signed readings). Readings of Events that overlap
  in time are compared as concurrent, two stances held at once, not as a change
  from one to the other. An Event beneath an inner root is what a person thinks
  or feels, not an act, and is no longer offered as an act candidate. The
  estimator names each person in the modeled state by the name the model gives
  them, as it already named the subject. A record that names no person says
  so, since a lens about people would otherwise be asked of no one in
  particular.
- From a theory review of the placement:
  - What is a reading is decided by where an Event sits (under an
    understanding root, or made by `life_lens_place`), not by an `about` link,
    which world Events use too.
  - A model without context roots stays one world. `life_lens_place` first
    lists its top Events. Given `worldRoot`, it contains them under one untimed
    History Event, declared accepted world, and gives any that are not this
    world a root of their own; it refuses where that would split a
    conditioning chain.
  - A Cut that only asks a lens's question in its own words no longer counts as
    the lens's answer until the modeler says whose it is, with `resolve`: canon,
    reading or direction. Direction Cuts (decisions, forecasts a relation names,
    drawn Cuts) never count.
  - Trajectories check every pair of records. Overlapping records are a split.
    A record nested in another is a finer record of the same stretch, neither
    a change nor a split. Only disjoint neighbours are compared for a change. Families are
    total, so an answer in no family compares as other, and a defined lens may
    declare families.
  - A lens can be asked of inner records (what a person thinks, feels or tells
    themselves), compared only with other inner records. Events under inner,
    understanding, document or candidate roots are not offered as acts. Lens
    Cuts and Cuts on reading Events stay out of the model's uncaused-shift
    questions and its jumps.
- From the sixth round: a shift in a person's state that the model gives a
  cause for (a causal relation into the later record or what contains it, or
  into the person's Events from an Event between the two) is no longer asked
  about. An estimate signs the situation text it read, and the estimator warns
  when that text is too short to judge, as a decision Event's description that
  defers to its Cut often is. The placement's lists say when they are cut short,
  and its recheck says how to recheck: with the situation an estimate was made
  from.
- A lens reading opens deeper, level by level, as the theory's Cut hierarchy
  does: fear, then fear of what. A lens's answers may have children, the kinds
  they open into, and a level may also be found case by case. Each opening is a Cut on the same reading Event, conditioned on the
  answer it divides, with its own remainder, and a remainder can itself be
  opened ("what else"). Each level is versioned by itself, so opening deeper
  leaves the levels above valid. `life_lens_questions` shows each reading's
  joint shares down every path, so answers at different depths are measured
  against each other. Its openings name, for each answer or remainder that
  carries at least 0.3 of a reading and for an answer that holds while its
  reading shifts, the Cut id, question, unit, conditioning and kinds to estimate,
  and why to open it. A stop is recorded as a sufficiency note and is not asked
  again. Kinds found case by case that recur in three readings ask for their
  level to be fixed. A trajectory's new kind, composition, finds an answer that
  holds while what it is made of changes. The estimator is told which answer a
  level divides but never its weight, and a lens reading's levels stay on one
  reading Event. Placement moves a reading's deeper levels with it.
- A drawn Cut keeps the weights it was drawn from: the estimator refuses to replace one, before any estimate is paid for
  when a realized forecast names it, and at apply when the graph records its
  draw. An estimate is not told the answer it is estimating again. A period is
  also cut by the person's own inner states within it.
- It is always possible to revise, and a revision keeps the whole consistent.
  `life_revision_check` takes the model before a revision and after it, names
  what changed (Events rewritten, retimed or removed; Cuts reweighted,
  withdrawn, removed or moved) and everything that depended on it: Cuts
  conditioned on a changed Cut, draws made from weights that have changed,
  readings and estimates whose Event text changed, later Events a changed one
  causes, and the passages and notes anchored to changed records. A passage
  that renders no Event is reported as unchecked, not as unaffected.
- A committed scene links each segmented passage by `renders` only to the
  Events that passage explicitly names. Omitted mappings remain unchecked;
  route and scene Event lists apply only to an unsegmented scene leaf. Selections
  are validated against the bound model and included in its review hash. That link is
  the passage's declared dependency, which is how a revision finds the prose to
  regenerate or mark, and how a view places a passage in world time as well as
  in reading order.
  `life_lens_reread` reads every stale lens reading of the records named again,
  across lenses, with the same questions, answers and units, in one model
  revision, and reports how far each moved.
- From the seventh round: a decision followed by a long stretch (months of a
  rebuild after one evening's choice) no longer lends the moment's readings to
  the stretch: the stretch is its own record, read as a stretch. Wants that last
  most of a life are not inner records, since they are what an account is
  about, and inner records are not checked for fit like world stretches. A
  lens's about list is optional again.
- From a theoretical review of generality, and the rule that only what a model
  needs is added:
  - General modeling assumes no human narrative. Fear or love is built in only
    when the storytelling profile is adopted, and so are the questions that give
    people whole lives (a life, its periods, wants, shocks and choices), the
    standing question about the reasons behind acts, and the suggestion to draw
    undrawn decisions:
    a draw constructs fiction, and in a model of what happened a decision is
    observed. The lens survey and the general guide ask about processes,
    dependencies, thresholds and observers instead.
  - Nothing holds a stretch to what it contains unless the model declares how
    it composes, as a temporal recomposition the engine checks: meaning,
    evidence and success do not average (two stages that each succeed at 0.9
    succeed together at 0.81). A record nested in another is neither a change
    nor a split.
  - A lens's reading is an allocation or support. Answers that co-occur (an act
    can be a quarrel and a farewell at once) are a joint answer or separate
    lenses; a fit reading type will be added when a model needs one.
  - Opening has no ceiling. The questions suggest openings down to a default
    depth of four, report the ones beyond it as beyond the limit, and take
    maxDepth to go further.
  - A model question can be answered "sufficient here": an Understanding Node
    about the records it concerns, with data { schema:
    meaning-model-sufficient/v1, kind, reason, reopenIf }. It is not asked
    again while the note stands. A note covers every question of its kind only
    when it is about the document root; a note whose records are gone lapses.
  - A lens offers only what a model needs: the reader perspective, the text
    and prose evidence policies, and placing readings by an earlier version's
    perspective are gone. A character's estimate of another person is an
    ordinary inner estimate Event with its Cut.
  - A lens reading depends on the text it read, and is stale when that text is
    rewritten. Its dependence on the modeled state is not tracked until a model
    needs it.
- From the eighth round: the revision check counts a draw whose Cut carries its
  own drawn weights again as consistent. The bulk re-read also answers readings
  given to an earlier version of a lens, under this one, and can read each
  several times, applying the mean and reporting the spread and the estimator's
  confidence, so a move within its noise shows as noise. A lens defined with a
  built-in's id keeps the families and matching the built-in declared, and an
  answer given under the same question to the exploratory version, in keys the
  fixed vocabulary has, carries over. A note may be an assessment, and a lens
  that names no one is about the whole work.

## 0.3.0 — 2026-09-25

- A refused `life_profile_compile` request returns a complete valid example of
  the scaffold kind it asked for, from the engine's own example command, rather
  than one missing field at a time. The tool presents the scaffolds as starting
  structures to adapt: a whole life, a shock with its anticipation and
  adaptation, a Thing, a relationship or a concept.
- Learn from the novel run of 2026-09-24:
  - The questions shown after a model change cover as many kinds as they can,
    the principals taking at most half, and eight are shown instead of six.
    In that run four undrawn decisions filled the list for over an hour while
    the missing laws and places were counted but never shown. Missing laws and
    places now rank before thin concepts.
  - Draws live in the story graph, not the model, so a model change names its
    decision Cuts together instead of claiming each is undrawn; every drawn
    decision had been asked about again. A rebind returns the questions read
    with the graph, which names the ones truly undrawn.
  - A principal who never chooses is asked what they choose. A route part
    whose Events hold no decision is asked who chooses in it, when the route
    is recorded and in each scene's preparation, and a scene's unplaced Events
    are asked where they happen.
  - The estimator reads the model: for an Event target it sends the modeled
    state of the people taking part (their period, latest Cuts and the shock
    they are adapting to). It warns when 0.3 or more falls on none of the
    options, which means the options miss what the person would do, and when
    the model holds no laws, claims or abstract relations, which means the
    situation text is carrying rules that belong in the model.
  - Decisions drawn after the author and the buttons were recorded, or after
    the director last held the world, bring both back as questions.
  - The catalog's secrets element asks for the secret's social life: a
    knowledge or belief process for everyone who could know or suspect it.
  - A decision's moment is its own time. A motive Cut counts for it within
    the decision Event, give or take the longest of its own length, a
    twentieth of the Event containing it, or a thousandth of the life. Before,
    one unit of the model's clock counted, which is a year in a model counted
    in years, so the question never fired.
  - A drawn remainder that nothing opens, a process with only a starting value
    that no Event observes, and a life that is one Event with nothing inside
    are asked about.
  - The route's record returns the route's questions:
    - parts with no decision;
    - decisions it renders that the model has since withdrawn;
    - principals with no shock inside the story's present, which runs from the
      first part's moment to the last one's;
    - the largest jumps it leaves out without saying why;
    - aspects still open.

    Scene preparation asks the story-wide ones.
- Hold a real era to its sources. The opening stage takes an optional `era`:
  real, alternate or invented, with a documentary cutoff, where the modeler's
  own knowledge ends, and the invented people and companies that take the
  place of living ones. What it leaves unstated comes back as questions when
  the opening is recorded and in every scene's preparation. Understanding
  notes gain the kind `report`, which carries its source (citation, url,
  published, reportsOn) and is stored as a report rather than a belief, so a
  documented fact stays distinct from what the modeler supposed or invented.
  The director gains `world.documented`, and `draft.documented` keeps living
  people and real organizations out of the story.
- Ask where acts come from. A standing question, asked at every step in every
  mode, asks what kinds of reasons lie behind what the people in focus do,
  whether they are primarily out of fear or out of love, and what that fear or
  love asks of them. The same act can come from either, and what it does to
  the person depends on which. The story catalog gains the element *Fear or
  love*: the reasons as Cuts whose shares shift over a life with shocks and
  with being seen, what the person believes the reason is against what others
  read, and what the act does afterwards. A choice and the author's reason for
  writing are asked the same.
- Make the model the place where the work is thought, in every mode. Every model
  registration and revision now returns the model's own open questions, and the
  new `life_model_questions` tool returns all of them. They are read from its
  structure, and each names the tool that answers it:
  - a person with a name and no life, or a life with no periods;
  - a shift in a Cut with nothing modeled between to cause it;
  - a shock whose adaptation was never opened;
  - a decision nobody drew, or weights nobody estimated;
  - a world in which nothing lasts longer than one life;
  - Events that instantiate no concept, and no law linking what recurs.

  The same tool returns the model's jumps, where it changes most, and each
  person's state at a moment: their period, latest Cuts, the shock they are
  adapting to, and what is decided and undecided. Standing questions ask at
  every step how the thing in focus could be understood better, which macro
  aspect is missing, what could be richer and what it is an instance of. The
  modeling prompts no longer say "model only what the application needs" or
  that a person model is optional. Templates are presented as suggestions: the
  model is a language and none of its constructs is mandatory.
- Storytelling now follows a written-down process before any scene:
  - the author's life as its own life model, then why they write this story,
    what they are figuring out, and the buttons it presses in a reader;
  - candidate worlds, an opening in successive accounts, and a list of every
    aspect of the story to understand better, each investigated by modeling;
  - implications traced into the model, and a route through the model's jumps.

  All six stages are recorded with `life_story_world_record`. Scene
  preparation gives each present person's state at that moment from the
  model, together with the model's questions for the scene, and every scene
  commit returns the open questions before the next scene. The stages are
  investigations in any order, not a sequence.
- Add a catalog of what makes a story interesting, from flaws, conflicting
  wants and choices to the era, mechanisms, objects that return, theme and the
  ending. Each element says why it makes a story interesting and how to
  investigate it by modeling. The aspects stage records every element and a
  flaw for each principal, modeled as a process over the life. It also records
  at least one element of the agent's own: the catalog is a beginning, not a
  boundary.
- It is not a strict workflow. The world stages can be recorded in any order
  and revised whenever the model leads back to them, and each checks only
  against whichever related stages exist. Scene preparation reports missing
  stages, the route part and the director's findings as questions, not
  blockers. Only correctness checks block a scene, and release still waits for
  an answered draft direction.
- Stop chaining graph hashes by hand for add-only records. Notes, reviews,
  author records, world stages, directions and life dossiers may name any
  earlier revision and go to the graph's newest head. A retry keeps its
  receipt, a branched graph names its heads, and `exactRevision` branches on
  purpose. Before this, a stale hash silently forked the graph.
- Let notes and reviews be about records of any stored model. An `about`
  target with a `modelHash` names a record of another model: an author's life,
  a concept definition, another world. The tool checks it and keeps a reference
  node showing the record's description, so one note can hold the author's life
  and the story together.
- Ask whether the author lives in the story's world or a separate one. If this
  one, the author stage records when they write the book and what they know
  then. The questions ask for understanding that joins the author and the
  story, in either layout.
- Engine refusals from the person and change-arc templates, and an empty first
  model, now say what they expect.
- Keep instructions short and open-ended. The specifics reach the agent where
  they are used: in the model's questions, its jumps, each person's state at a
  moment, the schema descriptions and the validation messages.
- Add the director, `life_story_direct`. It holds the world, before the first
  scene, and the draft, after each part and before release, to principles of a
  good story. The principles come from the Book of Conditions' own record of
  how it was made. Each failure must be answered in the model first: scene
  preparation and `life_story_release` stop until the bound model has changed
  and a record answers the direction. Every direction also records at least one
  finding of the director's own.

Together these changes make one server cover three kinds of work: general-purpose
modeling with an optional Jev estimator, narration through the storytelling
add-on, and ideation through the new alien add-on. Both add-ons are opt-in with
`MEANING_MODEL_ADDONS`; without it the server exposes the base tools only.

- Add the opt-in alien add-on (`MEANING_MODEL_ADDONS=alien`), following *Ontology
  of the Alien*, whose paper is bundled and must be read before a search. The
  add-on:
  - builds target-blind worlds from seed words or commissions, solves the problem
    inside them, and compiles the operative mechanisms, under any cell of the
    paper's condition matrix;
  - curates the results in three revisable ontologies: mechanism families, claimed
    outcomes and causal world regimes;
  - transfers promising mechanisms onto the target model.

  The server stores every role task and checks each recorded output against the
  task it cites. It admits a new family only when the equivalence test records a
  changed primary operator, and it diagnoses gaps, uncombined family and outcome
  pairs, saturation, redirect chains and world coverage. Fits and weighted
  selections are Cuts with a remainder. Every record is an Understanding Node in
  the narrative graph, and each ontology can be exported as Meaning Model concepts
  and specialization relations.
- Label estimator results with `epistemicStatus: "ai_inference"` and
  `evidenceType: "estimate"`, the pair the graph records they produce already
  use, instead of reporting the inference status as an evidence type.
- Name the prose size, the bound model size and the largest context records
  when a story deepening task exceeds its size limit.
- Add a second judge for alien curator decisions, `life_alien_decision_check`.
  With the Jev estimator configured it answers the curator's comparison as
  bounded questions (nearest earlier concept, whether the primary operator
  changed, fit) without seeing the curator's reasons, can record the result,
  and the diagnosis lists disagreements.
- Add world libraries: `life_alien_worlds_export` writes target-blind worlds with
  their regime classification and signature codes as a content-addressed bundle,
  and `life_alien_worlds_import` records them in another search, checked against
  that search's target terms, so it starts at the solver.
- Let an alien candidate carry a graded membership, a Cut over the families it
  draws on with a remainder, beside its categorical assignment; the diagnosis
  lists hybrids.
- Split long concept operators, boundaries and lenses in the alien atlas's Meaning
  Model fragments into several entries within the engine's 1,024-byte bound per
  text, instead of exporting concepts the engine refuses to register.
- Keep model anchors that name the model by its stable id when
  `life_narrative_rebind` moves a graph to a successor model; only anchors that
  name the predecessor hash are dropped.
- Add the construction record: the model and its Understanding Graph are the
  modeler's understanding, so what is done and why is recorded where a later agent
  can read it.
  - `life_understanding_record` records choices, ideas, predictions, questions,
    voice decisions and reasons as Understanding Nodes held by a named holder,
    each linked to the model records or nodes it concerns and stamped with the
    model revision it was written against.
  - `life_review_record` records a review under its actual reviewer (another
    model, a blind reader, an estimator or a person), with what it was given, how
    independent it was, the exact revision and text hash it read, and its findings.
  - `life_model_outline` reads the present state as an outline with the linked
    notes at a chosen depth.
  - `life_construction_replay` replays the graph and model revisions from the
    first, each step with its reasons, changes and notes, each note beside the
    records as they were when it was written. It pages, focuses on records, and
    replays a model revision chain alone.
  - `life_construction_export` writes the whole construction of a model-bound
    graph as a portable history with a bundle hash, and
    `life_construction_import` rebuilds it on another engine, checking that every
    model and graph hash is reproduced. Steps that only added records go in as
    additive batches and the others as revisions by change.
  - In the outline and the replay, a review leads with its verdict, and a note
    linked to several records is shown once and named at the later ones.
    Structured records, such as alien worlds, mechanisms and ontology decisions,
    show their title and their most readable field. The replay names titled
    records at outline level and gives each readable record a line at the
    reasoning level.
  - The modeling, storytelling and alien prompts ask for this record, and for a
    replay before continuing existing work. Story author records gain the kinds
    `idea`, `prediction`, `question`, `decision`, `reference` and `voice`, and
    `about` links to model records.
- Require descriptions where numbers live. Model registration and revision report
  `descriptionCoverage`, the Events that carry a Cut without a description, and
  `requireDescribedNumbers` refuses them. `life_model_ingest` refuses to place a
  Cut on an undescribed Event before asking for any estimate, and can now add a
  missing description without `replaceExisting`. `life_estimate_cut_shares`
  records the situation text it judged as a missing description. Story scene
  preparation reports an `undescribed-numbers` blocker.
- Let narrative graph edges anchor to a normalized Cut (`normalized_cut`), and with
  a path to one of its answers.
- Revise a narrative graph by its change. The engine operation
  `revise_narrative_graph_by_change` applies upserts and removals to the stored
  predecessor, refuses a caller whose scopes hide any of it, and validates the
  successor as a complete revision. `life_narrative_rebind`, `life_narrative_edit`
  and `life_construction_import` use it, and `life_narrative_revise` accepts a
  `change` instead of the complete graph, so neither the call nor the idempotency
  receipt carries the whole graph. A 147-revision story now imports with about
  3 MB of retained receipts instead of exceeding the 64 MiB budget.
- Keep every narrative revision materialized in the engine as persistent maps
  (the `rpds` crate) that share each unchanged node and edge with the parent
  revision. A read no longer replays the history from the first revision or
  recompiles the graph, and change records are built by a linear merge instead
  of a quadratic search. On a 147-revision story, reading the newest revision
  takes 1 ms instead of 57 ms and importing the history 0.9 s instead of 7.3 s.
  A session may now keep 4,096 revisions instead of 512.
- Check structural acyclicity with `petgraph` instead of three hand-written
  copies, and name one cycle in the error, for example
  `decomposition graph must be acyclic; this cycle must be broken: a -> b -> a`.
- Keep edge explanations through rebinds, history exports and revision reads.
  The list of revision fields had left out the stored `explanation` of an edge, so
  a rebind silently dropped every explanation in the graph.
- Fix friction found when fresh agents used the tool with no coaching
  (2026-09-23):
  - `life_model_ingest` files each note under its holder's own understanding
    root, the one `life_understanding_record` uses. It used to take the first
    root in the graph, so a modeler's notes could land under an estimator
    review. The ingest's question definitions and situation texts go under
    `understanding.ingest`, and notes may carry a kind and a title.
  - A `continuation` session mode for continuing recorded work. Its prompt starts
    with the construction replay and the outline, and asks for the reading and
    the plan as notes before the first change.
  - The recording instruction shared by prompts and tools asks the agent to put
    every reason it gives the user into the graph before replying. A later agent
    reads the graph, not the reply.
  - `life_model_outline` shows each Cut's unit, so a share of a change and a
    credence no longer look alike, and accepts a graph and a model hash together
    when the graph is bound to that model.
  - `life_direction_draw` now says that its intervals run in the stored order,
    which sorts a Cut's answers by key, and refuses a withdrawn Cut.
  - Withdraw a Cut, a concept or an abstract cut instead of deleting it:
    `withdrawn: {reason, superseded_by?}` keeps the record as history, so the
    notes anchored to it keep their links, and the outline marks it withdrawn.
    The engine refuses a current Cut conditioned on a withdrawn one and a
    current abstract cut that names a withdrawn concept; existing model hashes
    are unchanged. `life_narrative_rebind` now refuses a successor that removes
    a record notes are anchored to, names the links, and points to withdrawal,
    instead of failing inside the engine.
  - `life_model_revise` takes a `change` instead of the whole model: records to
    add or replace and ids to remove, per collection. The server applies it to
    the stored predecessor and the engine validates the complete successor.
    Agents had fetched, scripted and resent definitions of 170 to 321 KB to
    change a few records.
  - A world outlives the server process that created it. The engine kept world
    heads in its state file, but the server held world handles only in memory,
    so after a restart the world a graph named was "unknown". The server now
    reopens a persisted world by its id.
  - The replay and the outline show each review's findings and which later
    notes answered, contradicted, refined or superseded it; a replay focused on
    a review also finds the steps that responded to it; and model changes now
    include abstract relations and encapsulation cuts.
  - A distribution the caller supplies to `life_estimate_cut_shares` or
    `life_model_ingest` is recorded as the caller's (`suppliedBy`, such as the
    modeler), not labelled as estimator output.
  - Estimate results carry `estimatorCallsThisRequest`; an apply that adopts a
    saved proposal reports the estimate's usage but makes no provider call.
  - The start prompts list their allowed purposes and session modes, and the
    general guide says what Jev's weights are and are not: uncalibrated on
    "main driver" questions, led by the supplied text and prior knowledge,
    anchored by current values in dated estimates, and answered one question at
    a time.
  - `life_understanding_read` reads named notes or reviews whole, with their
    data and the links into and out of them. The replay now cuts reasoning-level
    notes at 8,000 characters instead of 4,000 and says where it cut and how to
    read the rest; probes had pulled graph neighborhoods of 231 KB and 809 KB to
    read one review.
  - A node read back from a query can be written again as it came. Narrative
    registration, revision, revision by change and batches drop the fields a
    query adds for display (`boundary`, `content_included`), which batches had
    refused; a node read without its content is refused, because writing it
    back would blank its text.
  - A review of material outside the graph names it in its revision reason,
    provenance and data instead of claiming a graph revision the reviewer never
    saw, and a first review that is about nothing in the graph is refused with
    the fields that would link it.
  - `life_understanding_record` asks for one holder id per agent for the whole
    session, with roles named in the note; a continuation had written under three
    spellings of itself.
  - `life_narrative_edit` lists the records that still quote text the edit
    removed from the prose (`recordsQuotingRemovedText`): the model's Event
    descriptions, plans, disclosure records and writer's notes, but not reviews,
    drafts, assessments, revision notes or superseded notes, which quote old text
    as history. A probe had found Events and notes still quoting sentences that
    revisions had cut, with no tool saying so. The match is textual: it finds
    copied or quoted sentences, not paraphrases. `life_narrative_drift_check`
    finds drift that already exists, from the graph's history: on the
    45-revision test story it named the plan, a writer's note and an Event that
    the probe had found by hand, and nothing else.
  - `life_narrative_alignment_audit` takes `unnarratedNodeIds` for records the
    prose leaves out on purpose: they are still checked for contradiction but no
    longer flagged as not narrated. Narration flags are reported for the whole
    unit only, not for every passage that does not carry the fact.
  - `life_story_life_trends` takes `links`, so a revised dossier can supersede
    the one it replaces.
  - `life_story_release` in the storytelling add-on releases a story's
    committed prose to readers. Prose inherits the author-only scope of the
    records it was built from, so a reader's render showed only the title. The
    release records the author's decision and widens the scopes of the rendered
    passages and the containers on their way from the root, with their
    structural edges; excluded passages, canon, the dossier, drafts, reviews and
    the author model keep theirs, and prose that is already public stays public.
    A container the render does not show but that still holds text, such as a
    passage later split into parts, stops the release unless `clearHiddenText`
    clears it in the released revision. `releaseTo` is required, so publishing
    to everyone is always explicit.
- Add a guides-first reading mode, `MEANING_MODEL_READING=guides`. The start
  prompts, `life_modeling_context`, the served protocol and the storytelling guide
  then make the guides, the protocol and an example the entry, and the two papers
  a reference to open where a rule needs its reason; the paper gate on
  `life_profile_compile` is lifted. The default stays paper-first. The mode exists
  to test whether the tool's own guidance is enough.
- Accept Jev Score answers whose score differs from its two-decimal probabilities
  by rounding, and decline an answer that fails validation on its own coordinate
  in `life_process_estimate` instead of discarding the whole batch. Declined
  answers are kept, and usage is always returned. A malformed provider response
  now returns a diagnostic with the response and usage instead of a bare error.
- Store a Score estimate with the standard deviation of Jev's distribution over
  the declared levels as its uncertainty, or, with `summary: "median"` for an
  ordinal rubric, the median level with its interquartile levels. The world
  builder's preview shows each answer's probabilities and confidence.
- Let `life_process_estimation_record` record a data-only proposal submitted
  through the estimation exchange, such as the caller's own dated history. Each
  value keeps its holder, evidence type, cutoff and uncertainty. Add
  `validateOnly` to `life_world_model_build`, which checks a scaffold without
  calling the estimator, and a per-process `updateMode`, so a measured series
  whose starting value is only an estimate can still take observed reports.
- Report in `life_model_revise` which changes a world on the parent revision
  cannot adopt: a removed process, or a changed value type, axes, unit, reference
  frame or scale. `requireWorldAdoptable` refuses such a revision before it is
  registered. `life_world_revise` names claims that disagree with the revised
  state and new processes with no claim.
- Let `life_model_ingest` and `life_estimate_cut_shares` declare a conditioned
  question, whose Cut divides one answer of another Cut, and warn when that
  answer carries under 0.05. With a graph, the ingest records each question's
  answer and remainder meanings and the exact situation text judged, and its
  notes can link to each other.
- Serve the Meaning Model and Ontology of the Alien papers with their included
  files inline, so the resource carries the core schema box, the figures and the
  decision trees. State the default purpose in `life_general_modeling_start`, and
  name the owning tool when an estimator preview id is passed to the estimation
  inspector. The general modeling guide gains a worked recipe for recording dated
  history.
- Add the `realizes_forecast` event relation. Its `forecast_answer` names a
  normalized Cut on the source event and the answer key, remainder included, that
  the target continuation realized; the engine checks the Cut, its parent event and
  the answer, and allows one realized continuation per Cut. Models without the
  field serialize and hash as before.
- Let model-depth evidence cite model records by `kind:id` (for example
  `process:bakery.debt_nok`) instead of array-index JSON pointers; the server
  resolves the reference and rejects unknown ones.
- Keep model-depth reviews fresh when only the story root's text changes, such
  as a retitle, and name the changed nodes and edges when a review is stale.
  Reviews recorded before this change keep their original freshness rule.
- Report reviews linked to a document root as ancestor reviews when only that
  root is edited, instead of listing every whole-document record as directly
  affected.
- Add a `life_narrative_batch` request to the minimal model-and-graph example and
  state the batch payload shape in the tool description.
- Shorten the `life_story_structure_explore` generator task for names and
  structures: it keeps the target instructions and graph-authoring rules and
  points to the author-model guidance instead of repeating it.
- In chunked alignment audits, attach the whole-unit score for the same record to
  each passage contradiction flag and report the arbitration as upheld, cleared
  or close.

- Add `life_direction_draw`: the server computes a seeded draw over a registered
  model's normalized Cut and can record it in a graph bound to that model. An
  earlier draw over the same Cut is reported and linked, so a second draw is a
  visible reroll rather than a silent replacement.
- Keep the paper-first access record when `life_modeling_context` is called again
  for the same purpose, so the gate can be checked after reading; a different
  purpose, `new_domain` or `consequential` still begins a new record. The tool is
  no longer annotated read-only.
- Return the successor graph as `graphHash` from a recorded alignment audit, with
  the audited revision as `auditedGraphHash`, so later writes do not branch from
  the pre-audit graph.
- Name the finding and the node when a model-depth record cites evidence outside
  the reviewed context, listing every such node at once.
- Warn at exploration time when a life trajectory's first point is after birth,
  before a life-trends dossier would reject it.
- Lead each storytelling tool description with what the tool does and include the
  intake rule once; the scene-start prompt no longer repeats it.
- Prompt every modeling purpose to consider authored numerical judgment scales,
  useful conceptual decomposition, and variation across dates or perspectives.
  Require these considerations before general world construction, with actual
  record references or reasons for uncertainty and scope exclusions; ingest
  declared native concepts and abstract cuts and preserve the reviews as
  Understanding Nodes. No fixed vocabulary or quota of scores or cuts is required.
- Return inspectable cached diagnostics for rejected initial-estimation answers,
  preserving the received questions, answers, source context and usage without
  creating a proposal or writing a model, graph or world. Identical retries do
  not repeat the provider call; numerical validation policy is unchanged.
- Require a broader-context and longer-term review before compact world-model
  construction, including its Jev initial estimates. Validate processes, sources and
  temporal coverage; preserve represented context, unknowns and justified
  exclusions as Understanding Nodes. Guide agents from enclosing systems and
  history toward focal processes, and revisit context during later deepening.
- Add a general-purpose modeling workflow alongside the opt-in storytelling
  add-on: compact world/model/graph construction, optional batched Jev process
  estimation, exact proposal review, and durable numerical records with
  Understanding Nodes. Process definitions, units, evidence, scope and depth
  remain application-defined; estimates are not promoted to runtime observations.
- Bind estimator previews to exact apply proposals and retain bounded retry
  receipts. Preflight graph completeness and note references; report partial
  multi-step results. Preserve hidden graph records during rebind. Validate audit
  answers, preserve evidence audiences, distinguish disclosure audiences, and
  exclude earlier diagnostics from default audit evidence.
- Add estimator tools to the default surface: `life_estimate_cut_shares`,
  `life_model_ingest` and `life_narrative_alignment_audit`, plus `life_narrative_rebind`.
  Without configuration the estimator tools return their mechanically generated
  questions as a task for the calling LLM. With `MEANING_MODEL_ESTIMATOR=typesafe` and
  `TYPESAFE_API_KEY`, TypeSafe's Jev scores them. Cut-share proposals carry estimator
  provenance and an automatic remainder and can be placed as one model revision with
  `apply`; ingest creates described events, estimates several Cuts each, registers the
  revision, rebinds a bound graph and stores notes as Understanding Nodes in one call;
  the audit checks rendered prose against the graph's records per passage and can
  record its scores as a derived-diagnostic node. Rebind moves a model-bound graph to a
  successor model, keeping every node and dropping only predecessor model anchors.
  Weights and scores are AI inference; nothing enters the model or graph without an
  explicit `apply` or `record`.
- Reduce authoring friction found in the 2026-09-22 dogfood run. Serve
  `life-sim://example/minimal-model-and-graph` with complete, test-verified compile,
  model and graph payloads, and point the registration tools at it. Say in the
  paper-first gate message that the access record starts at `life_modeling_context`.
  Add `forRevision` to `life_narrative_query` so a full read can be resubmitted as a
  successor. Accept an optional scene `worldTimeEnd` so knowledge acquired during a
  scene can be declared. Accept `compensateAxisId` in trajectory revisions. Name the
  changed component in stale depth-assessment errors, distinguish a missing draft
  node from a text mismatch in review errors, and report directly affected reviews
  separately from container reviews in edit receipts. Document field types and the
  allocation `id` in the add-on guide.

- Add the shared `life_narrative_edit` tool for atomic passage splitting,
  merging, moving, reordering and local text changes through immutable Rust
  graph revisions. Preserve unrelated records, predecessor versions, the
  frozen source snapshot and explicit model grounding; reject incomplete scoped views and ambiguous
  topology. Report affected review evidence for reassessment.
- Allow the storytelling add-on to commit a reviewed scene as a container
  with independently editable passage nodes. Passage boundaries and IDs bind
  to the exact reviewed draft, and creation remains one atomic graph write.
  Choose units by what can change independently, without a paragraph quota.

- Add the read-only `life_story_deepen` tool and prompt to the storytelling
  add-on, bringing it to twelve tools and four prompts. Bind an existing
  work's exact graph, model and rendered baseline, with depth and purpose
  review tasks, for a later revision round. Default local scope preserves
  premise, cast and ending; structural scope permits justified larger changes
  within the agreed brief. Preserve baseline and revision evidence in the
  graph, re-review affected work, and check final narrative placement when
  replacing append-only scene commits. There is no reroll or length quota.
- Require the calling LLM to assess actual-prose author and principal-character
  voices after drafts and substantive revisions, with character speech and
  behavior grounded in modeled processes. Save individual evidenced findings,
  uncertainty and repair-or-keep conclusions as Understanding Nodes. Model
  depth review now inspects these explanatory connections; literary success
  remains advisory.

- Add typed `author_model` records to the storytelling add-on's existing
  `life_story_author_record` tool. Model a real author from supported evidence
  or an explicitly fictional author persona; distinguish the modeled author
  from the recorder, narrator, viewpoint, and cast. Connect outlook and habits
  to writing consequences, useful contexts, and restraint, with optional
  dimensions defined for meaningful comparisons. Automatically build or reuse
  the model for new generation within the human's delegated scope, including
  life stage at composition, writing history, and reasons for this work now.
  Store these in existing evidence and dispositions; keep unknown real-author
  context unknown and invented choices explicit. Allow mixed, evolving motives
  and exploratory work without imposing a thesis. Scene
  preparation and purpose review can bind the exact author profile; scenes
  record its application and `shaped_by` provenance. Profiles and revisions
  stay author-only, and style judgments remain advisory. No new tool or
  shared-model semantics are introduced.

- Distinguish initial story settings from the human author's ongoing
  involvement. When unknown, ask whether they want to supply all, some, or
  receive proposed settings, and whether work should be autonomous, checked
  at selected milestones, or collaborative throughout, with custom
  checkpoints allowed. Reuse explicit preferences and delegation, accept
  partial briefs, and record choices in scoped graph records. Automatic
  modeling and reviews stay within the agreed scope; standalone reviews and
  edits do not trigger a full intake.

- Add `life_story_model_depth_review` and `life_story_model_depth_record` to
  the optional storytelling add-on. Review the actual bound model and stored
  story evidence before prose and after consequential revisions, then save
  coverage explanations and findings as linked Understanding Nodes. Require
  a fresh assessment during scene preparation and block commitment on
  unresolved findings; save those findings and drafts while their smallest
  useful repairs are developed.
  Bind evidence to the frozen source and relevant graph records, allowing
  unrelated author notes or drafts without invalidating the assessment.
  The LLM chooses relevant explanatory subjects; no fixed taxonomy, depth
  quota, or story-quality score is imposed.

- Review whether principal-character flaws affect choices and consequences,
  and prefer local repairs. Request independent readings at substantial
  milestones when available; otherwise label self-review. Randomness alone
  does not establish characterization or review quality.

- Keep authoring in the existing graph: add `life_story_author_record` for
  drafts, candidates, decisions and scoped Understanding Nodes under a named
  author-process root and authoring clock. Numerical exploration/revision
  persist their records; revisions read their predecessor from the graph.
  Scene review requires the exact stored draft, and commit writes its review
  as a linked Understanding Node. Files and PDFs are graph exports.

- Add a bundled storytelling workflow, enabled explicitly with
  `MEANING_MODEL_ADDONS=storytelling`, for preparing graph-bound scenes,
  reviewing exact drafts with authored findings and excerpts, and committing
  prose with a linked Understanding Node review in one Rust narrative batch.
- Require principal-character life trends in that scene workflow. Add
  `life_story_life_trends` to validate and store author-supplied overall lives
  as ordered phases, trend summaries, and explanations of change or
  continuity. Scene preparation requires the dossier and explicit character
  connections; life-trend and cast-coverage review findings can block
  commitment. An open future is valid, and the dossier remains author context
  rather than automatic character knowledge or reader disclosure.
  Direct the calling LLM to construct or reuse these life models automatically
  before drafting, without requiring the user to request or fill them in.
- Add `life_story_trajectory_explore` and `life_story_trajectory_revise` to the
  optional add-on. Explore actual bounded numerical points for events or whole
  lives on explicitly defined axes, including emotional dimensions. Separate
  the amount of randomness from the candidate budget, support seeded replay,
  and preserve declared fixed values and disjoint allocation totals. Candidates
  are unaccepted creative hypotheses, not physical simulations or calibrated
  psychology. Local revisions preserve unlisted values and bind the parent
  candidate hash and reasons; category or time changes require a new proposal.
  Direct the LLM to evaluate coherence and storytelling potential and prefer
  useful local repairs over discarding an entire promising character. Optional
  life-dossier `trajectoryProposal` evidence retains the numerical candidate.
- Direct the storytelling LLM to store concise candidate assessments and
  revision reasons as genuine Understanding Nodes, using a named author root,
  `externalized_reflection`, explicit holders and author scopes, and specific
  `about`, `refines`, or `supports` links. These are deliberately authored
  explanations, not hidden model reasoning or automatically verified judgments.
- Add an optional `life_story_purpose_review` tool and prompt for the calling
  LLM to assess a chapter or section's purpose and fulfillment in context.
  Review distinguishes authored from inferred goals and allows atmosphere,
  ambiguity, and delayed payoff. It is advisory, writes no graph data, and
  cannot block saving.
  Direct the calling LLM to review automatically at completed chapters,
  significant turning points, completed parts or works, and consequential
  revisions. Scene commit receipts include a conditional review reminder.
  Review considers expectations, causality, aftermath, life trajectories, and
  authored disclosure when supported by context, with keep-as-is as a valid
  outcome and no rewrite quota.
- Add an optional `life_story_structure_explore` tool and prompt that prepare
  random-word inspiration tasks for the calling LLM. A bounded bank of common
  English words supplies seeds independently of the story brief; callers can
  also supply a word. The preparation call writes no model data and
  keeps candidate structures separate from accepted story facts.
  Add a `name` target and direct the LLM to use random-word inspiration for new
  principal-character, place, and organization names that fit the story's
  culture, language, tone, and existing names. Preserve established canon names
  unless a change is requested. The existing 160-word bank is unchanged.
- Connect storytelling guidance to the core's optional `change_arc_scaffold`
  for anticipation, focal change, and adaptation. Keep character experience
  separate from author processes for intended reader response, without
  requiring a fixed plot pattern or claiming to measure reader reactions.
- Add the `life-sim://addon/storytelling` resource and
  `life_story_scene_start` prompt for the scene workflow. Default tools,
  shared record schemas, executable laws, and general-purpose modeling remain
  unchanged; existing low-level tools remain available.

Install or build the matching 0.3.0 engine when upgrading the MCP package.
The engine gains the `realizes_forecast` event relation, a source-preserving
narrative revision flag, withdrawn Cuts and native narrative revision by
change, and keeps narrative revisions materialized, holding at most 4,096
graph revisions in a session. The new fields are optional: models without
them serialize and hash as before, and models and graphs written by 0.2.x load
unchanged, so no data migration is required. A storytelling project begun on
0.2.x needs the director's draft review (`life_story_direct`, stage `draft`),
with every failure answered in the model, before `life_story_release`. The
alien add-on is a first release; its worlds are textual thought experiments and
its transfers are ideas, not evidence. Jev estimates remain AI inference and
never enter a model or graph without an explicit apply or record. The matched
comparison with ordinary writing and the independent read-back study remain
prospective.

## 0.2.1 — 2026-09-12

- Make application-selected processes, categories, depth, and optional layers
  explicit in the MCP modeling context, starter prompt, and user guides.
- Distinguish structural starters from experimental Story/Decision models;
  preserve existing template defaults, wire formats, and engine behaviour.
- Add a runnable category-revision example and a bundled guide to developing
  application-specific vocabularies.
- Clarify the paper's general-purpose scope, continuity of understanding, and
  linked world, understanding, and artifact surfaces while retaining its
  storytelling examples and preservation contracts.

Install or build the matching 0.2.1 engine when upgrading the MCP package.
Compared with 0.2.0, this release changes guidance and examples, not the engine's
modeling behavior or stored-data format; no data migration is required. Users
upgrading from 0.1.x should also read the 0.2.0 compatibility and limits below.

## 0.2.0 — 2026-09-06

### Added

- Refine an existing world after accepted history, or explicitly revise its
  commitments. Both operations check the expected world head and preserve
  immutable before-and-after receipts with a reason and provenance.
- Native temporal Cut recomposition checks: complete duration-weighted
  partitions must reproduce their parent; partial detail must leave a feasible
  remainder. Compatible partial partitions can be completed without rewriting
  earlier children.
- An explicit `--install-engine` command for version-matched prebuilt engines,
  with SHA-256 verification and safe replacement. The release workflow builds
  and checks macOS arm64/x64, Linux x64, and Windows x64 binaries before preparing
  a draft release.
- A runnable progressive-authoring example, including rejection of detail that
  normalizes locally but contradicts its parent.

### Fixed

- Invalid uncertainty values on narrative nodes are rejected.
- MCP command payloads cannot replace reserved operation, schema, or request-ID
  fields.
- Meaning Model queries and estimation-change validation include normalized
  Cuts, context roots, and temporal recomposition contracts, using each
  collection's correct record identifier.

### Changed

- Exclude internal manuscript-maintenance files from future source exports;
  functional engine, model, and example tests remain included.

### Compatibility and limits

- Install or build the matching engine when upgrading the MCP package. Existing
  wire names are retained; models without the new optional temporal contracts
  keep their previous hashes. No automatic data conversion is performed.
- New processes need explicit values at the current world time. Existing process
  shapes and units cannot be changed by a world revision.
- Revision-spanning histories persist in SQLite, and their narrative graphs can
  still be rendered. Portable project/checkpoint and accepted-history training
  exports across those revision boundaries remain unsupported.
- Prebuilt installation supports macOS 14+ arm64/x64, Linux x64 with glibc 2.35+,
  and Windows x64. It needs matching published assets; normal startup never
  downloads or builds an engine. Other platforms can build from source.
- The Book text and paper PDFs are unchanged by these engine improvements.

## 0.1.1 — 2026-09-05

- Added official MCP Registry metadata and the listing
  `io.github.emergent-wisdom/meaning-model`.
- Clarified `npx` setup and the required path to an explicitly built engine.
- Updated package/version reporting. Rust behavior and bundled model resources
  were unchanged from 0.1.0.

## 0.1.0 — 2026-09-05

- Initial npm release of `@emergent-wisdom/meaning-model-mcp`, providing a
  stdio MCP interface to the Rust engine with 36 tools and eight resources.
- Bundled Rust sources, modeling resources, presets, and an explicit
  `--build-engine` command. Ordinary installation and startup did not build
  an engine automatically.
