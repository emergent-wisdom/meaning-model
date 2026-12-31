// A stretch of a text waits for the model's own checklist (src/checklist-hold.mjs): the first passages of a text, and
// those that begin each stretch of 2,000 words after it, whatever parts the text has.
import assert from 'node:assert/strict';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { firstWrite } from '../src/first-write.mjs';
import { applyModelChange } from '../src/model-change.mjs';
import { eventsChange } from '../src/events-record.mjs';
import { checklistLines, valuesChange } from '../src/values-record.mjs';
import { INDIRECT_GAINS, MODEL_MARK, additionsSince, beginsStretch, checklistHold, nextStretchLine, stretchRoom, stretchWaitsFor, textStretches, withoutDivision, withoutWorld } from '../src/checklist-hold.mjs';
import { CALL_WORDS, STRETCH_WORDS } from '../src/work-stretch.mjs';
import { answerAreas } from './areas-helper.mjs';
import { FILED_FOR_NOW, WHOLE_FRAME } from '../src/process-root.mjs';
import { BREADTH_ANSWER_LINE, BREADTH_CANDIDATE_LINE, DIVIDES_LINE, FOLLOWED_LINE, KEPT_WHOLE_LINE, PART_LINE } from '../src/carve-lines.mjs';
import { carved, takenFurther, wholeWithParts } from './helpers/taken-further.mjs';
import { completeLife, lifeModel } from './helpers/a-life.mjs';

const proc = (id, extra = {}) => ({ id, value_type: { kind: 'scalar' }, scale: { label: id }, ...extra });
const dated = (process, times) => ({ id: `series.${process}`, process_id: process, holder: 'modeler', points: times.map((time, index) => ({ time, value: index })) });
const filed = (parent, child, kind = 'functional_refinement') => ({ id: `d.${child}`, parent, child, kind });
// A whole with three processes that sit under it only for now, each with values at two dates.
const loose = () => ({
  revision: { number: 1 },
  processes: [proc('world', { reference_frame: WHOLE_FRAME }), proc('mill'), proc('chapel'), proc('market')],
  decomposition: ['mill', 'chapel', 'market'].map((child) => filed('world', child, FILED_FOR_NOW)),
  value_series: ['world', 'mill', 'chapel', 'market'].map((process) => dated(process, [1800, 1850])),
  dependencies: [],
  meaning_model: { events: [], referents: [{ id: 'thing.parish' }], normalized_cuts: [], abstract_cuts: [], concepts: [], cause_questions: [], cause_assessments: [] },
});
const grown = (change) => { const model = structuredClone(loose()); model.revision.number = 2; change(model); return model; };
const kinds = (model, then) => additionsSince(model, then).map((item) => item.kind);
const QUESTIONS = { tree: ['Deepen check: is mill made of parts worth following?', 'The whole-tree review is due.'], why: ['Cause check: why did the mill close?'], divide: ['Deepen check: is mill made of parts worth following?'] };
const WHY_ONLY = { tree: [], why: QUESTIONS.why, divide: [] };
const TREE_ONLY = { ...QUESTIONS, why: [] };
const carveOf = (name, lines) => ({ id: `cut.${name}`, parent_concept_id: `concept.${name}`, child_concept_ids: [`concept.${name}.wheel`, `concept.${name}.hands`], provenance: lines });

test('more dates, more Events and a reason to add nothing are no addition; the part waits and says what would open it', () => {
  const then = loose();
  const model = grown((m) => {
    m.value_series[1].points.push({ time: 1870, value: 3 });
    m.meaning_model.events.push({ id: 'event.fire', interval: { start: 1840, end: 1840 }, process_ids: ['mill'] });
    // The mill kept whole, and the breadth check answered not_modeled: each settles its question and adds nothing.
    m.meaning_model.abstract_cuts.push({ id: 'cut.mill.whole', parent_concept_id: 'concept.mill', child_concept_ids: [], provenance: [`${KEPT_WHOLE_LINE}mill`] });
    m.meaning_model.concepts.push({ id: 'breadth.events.world', provenance: [`${BREADTH_CANDIDATE_LINE}events:world`, `${BREADTH_ANSWER_LINE}not_modeled`] });
  });
  assert.deepEqual(additionsSince(model, then), []);
  assert.deepEqual(additionsSince(then), [], 'a model whose processes only sit under the whole for now holds no addition at all');
  assert.deepEqual(stretchWaitsFor({ model, then, questions: TREE_ONLY }), ['tree']);
  const hold = checklistHold({ model, then, words: 1900, questions: TREE_ONLY });
  assert.match(hold, /^These passages begin a new stretch of the text \(the newest holds 1,900 words; a stretch is 2,000, whatever parts the text has\), and it waits for the model: since the newest stretch of the text began, nothing has been added to its tree of processes in answer to its own questions\. Go back to them and act on the one that would give this work the most\. Any one of these lets the text go on: carve a process into its parts \(life_carve_record\) and open at least two of the parts with values at two or more dates \(life_values_record\): a process you have already divided by filing processes under it counts once that carve is recorded; or give a person who lacks it the least a life needs/u);
  assert.ok(hold.includes('as a process of something that exists in the world (an institution, a household, a workshop, a place, a machine: name it as the subject)') && hold.includes('a count or a list of what is filed under it connects nothing'));
  assert.ok(hold.includes('A reason to add nothing (keepWhole, not_modeled) settles its question and does not let the text go on.'));
  assert.ok(hold.includes(INDIRECT_GAINS) && /an ordinary person spent an ordinary day/u.test(INDIRECT_GAINS));
  assert.ok(hold.endsWith(`The questions now: ${QUESTIONS.tree.join(' ')} Then send the passages again.`), hold.slice(-200));
  assert.match(checklistHold({ model: then, questions: TREE_ONLY }), /^The first passages of a text wait for the model: so far, nothing has been added to its tree of processes/u, 'before any text, the model as a whole is asked');
  // While the cause check names an Event whose causes nothing weighs, the part waits for causes weighed as well, and
  // one refusal names both.
  assert.deepEqual(stretchWaitsFor({ model, then, questions: QUESTIONS }), ['tree', 'causes']);
  const both = checklistHold({ model, then, words: 1900, questions: QUESTIONS });
  assert.match(both, /^These passages begin a new stretch of the text \(the newest holds 1,900 words; a stretch is 2,000, whatever parts the text has\), and it waits for two things, and begins when it has both\. First, the model: since the newest stretch of the text began, nothing has been added to its tree of processes in answer to its own questions\. Go back to them and act on the one that would give this work the most\. Any one of these is such an addition: carve a process into its parts \(life_carve_record\)/u);
  assert.ok(both.includes(`The questions now: ${QUESTIONS.tree.join(' ')} Second, the causes of an Event: since the newest stretch of the text began, the causes of no Event have been weighed, and the model names one whose causes nothing weighs. Ask why it came about, rather than what, and read the outcome without each of its causes (life_cause_record). The question now: ${QUESTIONS.why[0]} Then send the passages again.`), both.slice(-500));
  assert.equal(both.split(INDIRECT_GAINS).length, 2, 'said once');
  // With nothing asked about the tree, the part waits for the causes alone.
  assert.deepEqual(stretchWaitsFor({ model, then, questions: WHY_ONLY }), ['causes']);
  const causes = checklistHold({ model, then, words: 1900, questions: WHY_ONLY });
  assert.equal(causes, `These passages begin a new stretch of the text (the newest holds 1,900 words; a stretch is 2,000, whatever parts the text has), and it waits for the causes of an Event: since the newest stretch of the text began, the causes of no Event have been weighed, and the model names one whose causes nothing weighs. Ask why it came about, rather than what, and read the outcome without each of its causes (life_cause_record). The question now: ${QUESTIONS.why[0]} Then send the passages again.`);
  // What another check asks of the part is named in the same refusal, last; alone, it is the whole refusal.
  const thought = { label: 'a thought of the author\'s', text: 'none of these passages draws on one.' };
  assert.match(checklistHold({ model, then, words: 1900, questions: QUESTIONS, also: [thought] }), /^These passages begin a new stretch of the text \(the newest holds 1,900 words; a stretch is 2,000, whatever parts the text has\), and it waits for three things, and begins when it has all of them\. First, the model: .* Second, the causes of an Event: .* Third, a thought of the author's: none of these passages draws on one\. Then send the passages again\.$/u);
  assert.equal(checklistHold({ model: loose(), questions: { tree: [], why: [] }, also: [thought] }), 'The first passages of a text wait for a thought of the author\'s: none of these passages draws on one. Then send the passages again.');
  assert.equal(nextStretchLine(['causes']), 'The next stretch of the text waits for the causes of an Event weighed (life_cause_record): none have been since this stretch began, and the model names an Event whose causes nothing weighs.');
  assert.match(nextStretchLine(['tree']), /^The next stretch of the text waits for an addition to the tree of processes \(a carve with its parts followed over time, a person given the least a life needs, a whole that connects, or a process the breadth check or the whole-tree review asks for\): none has been made since this stretch began\.$/u);
  assert.match(nextStretchLine(['tree', 'causes'], ['a thought']), /^The next stretch of the text waits for three things: \(1\) an addition to the tree of processes .*: none has been made since this stretch began; \(2\) the causes of an Event weighed \(life_cause_record\): none have been since this stretch began, and the model names an Event whose causes nothing weighs; \(3\) a thought\.$/u);
  assert.equal(nextStretchLine([], ['a thought']), 'The next stretch of the text waits for a thought.');
  assert.equal(nextStretchLine([]), null);
  assert.equal(nextStretchLine(null), null);
});

test('when the checklist asks nothing, nothing waits', () => {
  assert.equal(checklistHold({ model: loose(), questions: { tree: [], why: [] } }), null);
});

test('the parent that connects: loose processes filed under a process of something in the world or a part of a carve, or a new whole opened with its parts; a list connects nothing', () => {
  const then = loose();
  // A whole opened between: two of the loose processes are filed under it by name.
  const between = (parent, extra, more = () => {}) => grown((m) => {
    m.processes.push(proc(parent, extra));
    m.value_series.push(dated(parent, [1800, 1850]));
    m.decomposition = [filed('world', 'market', FILED_FOR_NOW), filed('world', parent, FILED_FOR_NOW), filed(parent, 'mill'), filed(parent, 'chapel')];
    more(m);
  });
  const ofTheParish = { scale: { label: 'parish', subject_referent_id: 'thing.parish' } };
  const connected = between('parish', ofTheParish);
  assert.deepEqual(additionsSince(connected, then), [{ kind: 'tree', text: 'parish, the whole that now connects mill, chapel' }], 'an addition to the tree, and no division');
  assert.equal(checklistHold({ model: connected, then, words: 1900, questions: TREE_ONLY }), null);
  // The same processes filed under a count of themselves: a process of nothing in the model, so a list, not a whole.
  assert.deepEqual(kinds(between('things', {}), then), []);
  assert.deepEqual(kinds(between('things', { scale: { label: 'things', subject_referent_id: 'thing.nowhere' } }), then), [], 'a subject the model does not hold is none');
  // A parent that is itself a part of a recorded carve connects, whatever it is a process of.
  const asPart = between('mills', {}, (m) => {
    m.processes.push(proc('trade'), proc('fairs')); m.value_series.push(dated('trade', [1800, 1850]), dated('fairs', [1800, 1850]));
    m.meaning_model.abstract_cuts.push({ id: 'cut.trade', parent_concept_id: 'concept.trade', child_concept_ids: ['concept.trade.mills', 'concept.trade.fairs'],
      provenance: [`${DIVIDES_LINE}trade`, `${PART_LINE}concept.trade.mills=mills`, `${PART_LINE}concept.trade.fairs=fairs`] });
  });
  assert.deepEqual(additionsSince(asPart, then).map((item) => item.text), ['the carve of trade, 2 of its parts followed over time', 'mills, the whole that now connects mill, chapel']);
  // The same parent with one date only is not yet followed over time.
  const undated = grown((m) => {
    m.processes.push(proc('parish', ofTheParish));
    m.value_series.push(dated('parish', [1800]));
    m.decomposition = [filed('world', 'market', FILED_FOR_NOW), filed('parish', 'mill'), filed('parish', 'chapel')];
  });
  assert.deepEqual(kinds(undated, then), []);
  // Naming the whole itself as the parent adds nothing between the processes and the top.
  const named = grown((m) => { m.decomposition = [filed('world', 'mill'), filed('world', 'chapel'), filed('world', 'market', FILED_FOR_NOW)]; });
  assert.deepEqual(kinds(named, then), []);
  // A new whole opened together with new parts counts when the parts are followed over time, and not while they are not.
  const opened = (times) => grown((m) => {
    m.processes.push(proc('workshop'), proc('workshop.tools'), proc('workshop.hands'));
    m.value_series.push(dated('workshop', [1800, 1850]), dated('workshop.tools', times), dated('workshop.hands', times));
    m.decomposition.push(filed('mill', 'workshop'), filed('workshop', 'workshop.tools'), filed('workshop', 'workshop.hands'));
  });
  assert.deepEqual(kinds(opened([1800, 1850]), then), ['tree']);
  assert.deepEqual(kinds(opened([1800]), then), []);
  // New processes filed under a process the model already had are a division with no carve yet: the carve is what counts.
  const under = grown((m) => {
    m.processes.push(proc('mill.wheel'), proc('mill.hands'));
    m.value_series.push(dated('mill.wheel', [1800, 1850]), dated('mill.hands', [1800, 1850]));
    m.decomposition.push(filed('mill', 'mill.wheel'), filed('mill', 'mill.hands'));
  });
  assert.deepEqual(kinds(under, then), []);
  const carvedMill = structuredClone(under);
  carvedMill.meaning_model.abstract_cuts.push({ id: 'cut.mill', parent_concept_id: 'concept.mill', child_concept_ids: ['concept.mill.wheel', 'concept.mill.hands'],
    provenance: [`${DIVIDES_LINE}mill`, `${PART_LINE}concept.mill.wheel=mill.wheel`, `${PART_LINE}concept.mill.hands=mill.hands`] });
  assert.deepEqual(additionsSince(carvedMill, then), [{ kind: 'tree', division: true, text: 'the carve of mill, 2 of its parts followed over time' }]);
  // Before any text there is nothing before: a whole with its parts below the top is an addition the model holds.
  assert.deepEqual(kinds(opened([1800, 1850])), ['tree']);
});

test('a carve counts with two parts followed over time: by dated values or by levels in two Events, with or without the process it divides, or as the answers of one Cut read over time', () => {
  const then = loose();
  const carve = (lines) => ({ id: 'cut.trade', parent_concept_id: 'concept.trade', child_concept_ids: ['concept.trade.wool', 'concept.trade.grain'], provenance: lines });
  const parts = [`${PART_LINE}concept.trade.wool=trade.wool`, `${PART_LINE}concept.trade.grain=trade.grain`];
  // Parts named as processes, with no process the carve divides.
  const byValues = grown((m) => {
    m.processes.push(proc('trade.wool'), proc('trade.grain'));
    m.value_series.push(dated('trade.wool', [1800, 1850]), dated('trade.grain', [1800, 1850]));
    m.meaning_model.abstract_cuts.push(carve(parts));
  });
  assert.deepEqual(kinds(byValues, then), ['tree']);
  // One part followed is not yet a division followed over time.
  const half = grown((m) => {
    m.processes.push(proc('trade.wool'), proc('trade.grain'));
    m.value_series.push(dated('trade.wool', [1800, 1850]), dated('trade.grain', [1800]));
    m.meaning_model.abstract_cuts.push(carve(parts));
  });
  assert.deepEqual(kinds(half, then), []);
  // A process told through levels in two Events is followed over time, as one with two dated values is.
  const byLevels = grown((m) => {
    m.processes.push(proc('trade.wool'), proc('trade.grain'));
    m.value_series.push(dated('trade.wool', [1800, 1850]));
    m.meaning_model.events.push({ id: 'event.early', levels: [{ process_id: 'trade.grain', value: 2 }] }, { id: 'event.late', levels: [{ process_id: 'trade.grain', value: 5 }] });
    m.meaning_model.abstract_cuts.push(carve(parts));
  });
  assert.deepEqual(kinds(byLevels, then), ['tree']);
  // The parts opened after the carve was recorded: the addition is made when they come to be followed.
  assert.deepEqual(kinds(byValues, half), ['tree']);
  assert.deepEqual(kinds(byValues, byValues), []);
  // A carve into the answers of one Cut: a series with those answers, read over two stretches.
  const reading = (id, weights) => ({ id, question: 'What is the fear of?', unit: 'share of the fear', answers: Object.entries(weights).map(([key, weight]) => ({ key, weight })) });
  const asCut = (stretches) => grown((m) => {
    m.meaning_model.abstract_cuts.push({ id: 'cut.fear', parent_concept_id: 'concept.fear', child_concept_ids: ['concept.fear.ruin', 'concept.fear.shame'], provenance: ['form:cut, the parts are the answers of one Cut'] });
    m.meaning_model.normalized_cuts.push(...stretches.map((id) => reading(id, { ruin: 0.6, shame: 0.4 })));
  });
  assert.deepEqual(additionsSince(asCut(['fear.1800', 'fear.1850']), then), [{ kind: 'tree', division: true, text: 'the carve of concept.fear into the answers of one Cut, read over time' }]);
  assert.deepEqual(kinds(asCut(['fear.1800']), then), []);
});

test('an answer that says modeled counts for a process that has come to be followed since, and no other answer does', () => {
  const then = loose();
  const answer = (verdict, process) => ({ id: 'breadth.tree.whole', provenance: [`${BREADTH_CANDIDATE_LINE}tree:whole`, `${BREADTH_ANSWER_LINE}${verdict}`, ...(process ? [`${FOLLOWED_LINE}${process}`] : [])] });
  const modeled = grown((m) => {
    m.processes.push(proc('ordinary.day'));
    m.value_series.push(dated('ordinary.day', [1800, 1850]));
    m.decomposition.push(filed('world', 'ordinary.day', FILED_FOR_NOW));
    m.meaning_model.concepts.push(answer('modeled', 'ordinary.day'));
  });
  assert.deepEqual(kinds(modeled, then), ['tree']);
  assert.match(additionsSince(modeled, then)[0].text, /^ordinary\.day, opened in answer to tree:whole$/u);
  // A process the model already followed is no addition, whatever the answer names.
  assert.deepEqual(kinds(grown((m) => { m.meaning_model.concepts.push(answer('modeled', 'mill')); }), then), []);
  assert.deepEqual(kinds(grown((m) => { m.meaning_model.concepts.push(answer('not_modeled')); }), then), []);
  // The review of areas is waited for on its own: an area's answer names the process, and stands in for no addition to the tree.
  const area = structuredClone(modeled); const given = area.meaning_model.concepts.at(-1);
  given.provenance[0] = `${BREADTH_CANDIDATE_LINE}area:world`;
  assert.deepEqual(kinds(area, then), []);
});

test('the causes of an Event weighed answer the cause check: they stand in for no addition to the tree, and no addition to the tree for them', () => {
  const then = loose();
  const weighed = grown((m) => {
    m.meaning_model.cause_questions.push({ id: 'why.fire', outcome_event_id: 'event.fire' });
    m.meaning_model.cause_assessments.push({ id: 'cause.fire.drought', question_id: 'why.fire' });
  });
  assert.deepEqual(kinds(weighed, then), ['why']);
  // A question asked and not yet read is no addition, and neither is a dependency between processes: the cause check
  // asks for the causes of an Event, weighed.
  assert.deepEqual(kinds(grown((m) => { m.meaning_model.cause_questions.push({ id: 'why.fire', outcome_event_id: 'event.fire' }); }), then), []);
  assert.deepEqual(kinds(grown((m) => { m.dependencies.push({ id: 'dep.market.mill', source: 'mill', target: 'market' }); }), then), []);
  // While the tree is asked about, the part still waits for the tree, and the refusal names that alone.
  assert.deepEqual(stretchWaitsFor({ model: weighed, then, questions: QUESTIONS }), ['tree']);
  const hold = checklistHold({ model: weighed, then, words: 1900, questions: QUESTIONS });
  assert.match(hold, /^These passages begin a new stretch of the text \(the newest holds 1,900 words; a stretch is 2,000, whatever parts the text has\), and it waits for the model: since the newest stretch of the text began, nothing has been added to its tree of processes in answer to its own questions\. Go back to them/u);
  assert.ok(!hold.includes('life_cause_record') && hold.endsWith(`The questions now: ${QUESTIONS.tree.join(' ')} Then send the passages again.`));
  // With nothing asked about the tree, causes open the part.
  assert.deepEqual(stretchWaitsFor({ model: weighed, then, questions: WHY_ONLY }), []);
  assert.deepEqual(stretchWaitsFor({ model: weighed, then, questions: WHY_ONLY, lastWithoutDivision: true }), []);
  // An addition to the tree alone leaves the causes asked for; with both, the part opens.
  const connect = (model) => {
    model.processes.push(proc('parish', { scale: { label: 'parish', subject_referent_id: 'thing.parish' } })); model.value_series.push(dated('parish', [1800, 1850]));
    model.decomposition = [filed('world', 'market', FILED_FOR_NOW), filed('parish', 'mill'), filed('parish', 'chapel')];
    return model;
  };
  assert.deepEqual(stretchWaitsFor({ model: grown(connect), then, questions: QUESTIONS }), ['causes']);
  assert.deepEqual(stretchWaitsFor({ model: connect(structuredClone(weighed)), then, questions: QUESTIONS }), []);
});

test('two parts in a row do not open without a division while the checklist asks where something can be divided', () => {
  const then = loose();
  // An addition to the tree that divides nothing: a whole opened with its parts.
  const opened = grown((m) => {
    m.processes.push(proc('workshop'), proc('workshop.wheel'), proc('workshop.hands'));
    m.value_series.push(dated('workshop', [1800, 1850]), dated('workshop.wheel', [1800, 1850]), dated('workshop.hands', [1800, 1850]));
    m.decomposition.push(filed('mill', 'workshop'), filed('workshop', 'workshop.wheel'), filed('workshop', 'workshop.hands'));
  });
  const made = additionsSince(opened, then);
  assert.deepEqual(made.map((item) => item.kind), ['tree']);
  assert.ok(withoutDivision(made) && withoutDivision([]) && withoutDivision([{ kind: 'why' }]) && !withoutDivision([{ kind: 'tree' }, { kind: 'tree', division: true }]));
  // After a part opened with a division, it opens this one; after a part opened without one, this one waits.
  assert.deepEqual(stretchWaitsFor({ model: opened, then, questions: TREE_ONLY }), []);
  assert.deepEqual(stretchWaitsFor({ model: opened, then, questions: TREE_ONLY, lastWithoutDivision: true }), ['division']);
  assert.deepEqual(stretchWaitsFor({ model: then, then, questions: TREE_ONLY, lastWithoutDivision: true }), ['division']);
  assert.deepEqual(stretchWaitsFor({ model: opened, then, questions: QUESTIONS, lastWithoutDivision: true }), ['division', 'causes'], 'and the causes beside it, while the cause check asks');
  const hold = checklistHold({ model: opened, then, words: 1900, questions: TREE_ONLY, lastWithoutDivision: true });
  assert.match(hold, /^These passages begin a new stretch of the text \(the newest holds 1,900 words; a stretch is 2,000, whatever parts the text has\), and it waits for the model: the stretch before this one began without dividing anything, and the model still asks where it can be divided\. This one begins with a division\. Either of these: carve a process into its parts \(life_carve_record\)/u);
  assert.ok(!hold.includes('the whole that connects') && hold.includes(INDIRECT_GAINS) && hold.endsWith(`The questions now: ${QUESTIONS.divide[0]} Then send the passages again.`), hold.slice(-260));
  assert.match(nextStretchLine(['division']), /^The next stretch of the text waits for a division \(a carve with its parts followed over time, or a person given the least a life needs\): this stretch began without one, and the model still asks where it can be divided\.$/u);
  // The carve of what was opened is a division, and opens it.
  const divided = structuredClone(opened);
  divided.meaning_model.abstract_cuts.push(carveOf('workshop', [`${DIVIDES_LINE}workshop`, `${PART_LINE}concept.workshop.wheel=workshop.wheel`, `${PART_LINE}concept.workshop.hands=workshop.hands`]));
  assert.deepEqual(stretchWaitsFor({ model: divided, then, questions: TREE_ONLY, lastWithoutDivision: true }), []);
  // When no line asks where something can be divided, an addition to the tree is enough again.
  assert.deepEqual(stretchWaitsFor({ model: opened, then, questions: { ...TREE_ONLY, divide: [] }, lastWithoutDivision: true }), []);
});

test('a person given the least a life needs is a division, and a life that still lacks something is not', () => {
  const then = lifeModel();
  assert.deepEqual(additionsSince(then), []);
  const whole = completeLife(lifeModel());
  assert.deepEqual(additionsSince(whole, then), [{ kind: 'tree', division: true, life: true, text: 'Ada Lovelace, given the least a life needs' }]);
  assert.deepEqual(additionsSince(whole, whole), [], 'once');
  const lacking = completeLife(lifeModel());
  lacking.value_series = lacking.value_series.filter((series) => series.process_id !== 'ada.kin');
  assert.deepEqual(additionsSince(lacking, then), []);
  const asks = { tree: ['People check: 1 of 1 people lack the least a life needs, such as Ada Lovelace.'], why: [], divide: ['People check: 1 of 1 people lack the least a life needs, such as Ada Lovelace.'] };
  assert.deepEqual(stretchWaitsFor({ model: lacking, then, questions: asks, lastWithoutDivision: true }), ['division']);
  assert.deepEqual(stretchWaitsFor({ model: whole, then, questions: asks, lastWithoutDivision: true }), []);
});

test('in a story, while a person lacks the least a life needs, a part opens with a person given it, and every other part with an addition that is not a life beside it', () => {
  const PEOPLE = 'People check: 2 of 3 people lack the least a life needs, such as Ada Lovelace.';
  const asks = { tree: [PEOPLE, QUESTIONS.tree[0]], why: [], divide: [PEOPLE, QUESTIONS.tree[0]], people: [PEOPLE] };
  const then = lifeModel();
  const whole = completeLife(lifeModel());
  const lacking = completeLife(lifeModel());
  lacking.value_series = lacking.value_series.filter((series) => series.process_id !== 'ada.kin');
  // A life given the least since the newest part was opened opens this one; one that still lacks something does not,
  // and a life given the least before the newest part was opened opens no later part.
  assert.deepEqual(stretchWaitsFor({ model: whole, then, questions: asks }), []);
  assert.deepEqual(stretchWaitsFor({ model: whole, questions: asks }), [], 'for the first part, a life the model already holds');
  assert.deepEqual(stretchWaitsFor({ model: lacking, then, questions: asks }), ['person']);
  assert.deepEqual(stretchWaitsFor({ model: whole, then: whole, questions: asks }), ['person']);
  // Nothing else stands in for a life: a carve with its parts followed over time is a division, and the part waits.
  const before = loose();
  const divided = grown((m) => {
    m.processes.push(proc('workshop'), proc('workshop.wheel'), proc('workshop.hands'));
    m.value_series.push(dated('workshop', [1800, 1850]), dated('workshop.wheel', [1800, 1850]), dated('workshop.hands', [1800, 1850]));
    m.decomposition.push(filed('mill', 'workshop'), filed('workshop', 'workshop.wheel'), filed('workshop', 'workshop.hands'));
    m.meaning_model.abstract_cuts.push(carveOf('workshop', [`${DIVIDES_LINE}workshop`, `${PART_LINE}concept.workshop.wheel=workshop.wheel`, `${PART_LINE}concept.workshop.hands=workshop.hands`]));
  });
  assert.ok(additionsSince(divided, before).some((item) => item.division && !item.life));
  assert.deepEqual(stretchWaitsFor({ model: divided, then: before, questions: asks, lastWithoutDivision: true }), ['person']);
  // Where no line names people who lack it (outside a story, or when every person has the least), the carve opens it.
  assert.deepEqual(stretchWaitsFor({ model: divided, then: before, questions: { ...asks, people: [] }, lastWithoutDivision: true }), []);
  // After a part opened with nothing added to the tree but a life, this one waits for an addition that is not a life
  // as well, while a line other than the people line asks about the tree.
  assert.ok(withoutWorld(additionsSince(whole, then)) && withoutWorld([]) && withoutWorld([{ kind: 'why' }]) && !withoutWorld(additionsSince(divided, before)));
  assert.deepEqual(stretchWaitsFor({ model: whole, then, questions: asks, lastWithoutWorld: true }), ['world']);
  assert.deepEqual(stretchWaitsFor({ model: lacking, then, questions: asks, lastWithoutWorld: true }), ['person', 'world']);
  assert.deepEqual(stretchWaitsFor({ model: whole, then, questions: { tree: [PEOPLE], why: [], divide: [PEOPLE], people: [PEOPLE] }, lastWithoutWorld: true }), []);
  assert.deepEqual(stretchWaitsFor({ model: lacking, then, questions: { ...asks, why: QUESTIONS.why }, lastWithoutWorld: true }), ['person', 'world', 'causes']);
  const hold = checklistHold({ model: lacking, then, words: 1900, questions: asks });
  assert.match(hold, /^These passages begin a new stretch of the text \(the newest holds 1,900 words; a stretch is 2,000, whatever parts the text has\), and it waits for a person: since the newest stretch of the text began, no person has been given the least a life needs, and the model names people who lack it\. The text goes on when one of them has it: the nine slow processes with values across the life, a process of their own, Events that move them, and Cuts read across the life for /u);
  assert.ok(hold.includes('While any person lacks it, nothing else stands in for a life.') && hold.endsWith(`The question now: ${PEOPLE} Then send the passages again.`), hold.slice(-200));
  const both = checklistHold({ model: lacking, then, words: 1900, questions: asks, lastWithoutWorld: true, also: [{ label: 'the author', text: 'a thought.' }] });
  assert.match(both, /^These passages begin a new stretch of the text \(the newest holds 1,900 words; a stretch is 2,000, whatever parts the text has\), and it waits for three things, and begins when it has all of them\. First, a person: .* Second, the world: the stretch before this one began with nothing added to the tree of processes but a life, and the model still asks where the world can be taken further\. This one begins with such an addition beside the person\. Any one of these: carve a process into its parts \(life_carve_record\)/u);
  assert.ok(!both.includes('or give a person who lacks it') && both.includes(`The questions now: ${QUESTIONS.tree[0]} Third, the author: a thought. Then send the passages again.`), both.slice(-300));
  assert.equal(checklistHold({ model: whole, then, words: 1900, questions: asks }), null);
  assert.match(nextStretchLine(['person']), /^The next stretch of the text waits for a person given the least a life needs: none has been since this stretch began, and the model names people who lack it\.$/u);
  assert.match(nextStretchLine(['person', 'world']), /^The next stretch of the text waits for two things: \(1\) a person given the least a life needs: .*; \(2\) an addition to the tree of processes that is not a life \(a carve with its parts followed over time, a whole that connects, or a process the breadth check or the whole-tree review asks for\): this stretch began with none\.$/u);
});

test('the stretches of a text are read from the text itself: in the order it was written, by its words, whatever parts it has', async () => {
  const words = (count) => Array.from({ length: count }, () => 'word').join(' ');
  const passage = (id, hash, count) => ({ id, node_type: 'document.passage', text: words(count), provenance: hash ? [`${MODEL_MARK}${hash}`] : [] });
  const contains = (source, target) => ({ relation: 'contains', source: { kind: 'node', node_id: source }, target: { kind: 'node', node_id: target } });
  const [first, second, third] = ['a', 'b', 'c'].map((letter) => letter.repeat(64));
  const numbers = new Map([[first, 3], [second, 5], [third, 9]]);
  const service = { inspectModel: async ({ modelHash }) => ({ summary: { id: 'model', revision: { number: numbers.get(modelHash), previous_model_hash: null, provenance: [] } } }) };
  assert.equal(STRETCH_WORDS, 2_000); assert.equal(CALL_WORDS, 3_000);
  // A text with no parts at all: 1,200 words against revision 3, 700 against 5 and 500 against 9. The first two make
  // one stretch of 1,900 words; the last would take it past 2,000, so it began the next.
  const loose = { nodes: [{ id: 'book', role: 'document_root' }, passage('p4', third, 500), passage('p1', first, 700), passage('p3', second, 700), passage('p2', first, 500)],
    edges: ['p1', 'p2', 'p3', 'p4'].map((id) => contains('book', id)) };
  const stretches = await textStretches(service, loose);
  assert.deepEqual(stretches, { newest: third, before: first, newestNumber: 9, words: 500, writtenAt: 9 });
  assert.equal(beginsStretch(stretches, 1_500), false, 'passages that fit in the newest stretch wait for nothing');
  assert.equal(beginsStretch(stretches, 1_501), true, 'passages that would take it past its size begin the next');
  // The same passages in one long chapter, or in four chapters, are the same stretches: no part is asked about.
  const oneChapter = { nodes: [...loose.nodes, { id: 'ch1' }], edges: [contains('book', 'ch1'), ...['p1', 'p2', 'p3', 'p4'].map((id) => contains('ch1', id))] };
  const fourChapters = { nodes: [...loose.nodes, ...[1, 2, 3, 4].map((n) => ({ id: `ch${n}` }))], edges: [1, 2, 3, 4].flatMap((n) => [contains('book', `ch${n}`), contains(`ch${n}`, `p${n}`)]) };
  assert.deepEqual(await textStretches(service, oneChapter), stretches);
  assert.deepEqual(await textStretches(service, fourChapters), stretches);
  // No text yet, or only passages that name no model revision: nothing is counted, and the first passages begin the first stretch.
  const none = await textStretches(service, { nodes: [{ id: 'book', role: 'document_root' }, passage('old', null, 9_000)], edges: [contains('book', 'old')] });
  assert.deepEqual(none, { newest: null, before: null, newestNumber: null, words: 0, writtenAt: null });
  assert.equal(beginsStretch(none, 1), true);
  // A call that is larger than a stretch is a stretch of its own, and the passages after it begin the next.
  const big = await textStretches(service, { nodes: [{ id: 'book', role: 'document_root' }, passage('p1', first, 1_000), passage('p2', second, 2_600)], edges: [] });
  assert.deepEqual(big, { newest: second, before: first, newestNumber: 5, words: 2_600, writtenAt: 5 });
  assert.equal(beginsStretch(big, 1), true);
  assert.equal(stretchRoom(500), 'The newest stretch of the text holds 500 of 2,000 words: passages that take it past that begin the next stretch.');
  assert.equal(stretchRoom(2_600), 'The newest stretch of the text is full (2,600 words; a stretch is 2,000): the next passages begin a new one.');
});

test('the old text that a split or a merge keeps is no text of a stretch', async () => {
  const words = (count) => Array.from({ length: count }, () => 'word').join(' ');
  const passage = (id, count, render) => ({ id, node_type: 'document.passage', text: words(count), render, provenance: [`${MODEL_MARK}${'a'.repeat(64)}`] });
  const service = { inspectModel: async () => ({ summary: { id: 'model', revision: { number: 3, previous_model_hash: null, provenance: [] } } }) };
  // A passage of 1,100 words split in two: it stays as the hidden container of its halves, with the words it had.
  const stretches = await textStretches(service, { nodes: [passage('long', 1_100, 'exclude'), passage('long.a', 550, 'include'), passage('long.b', 550, 'include')], edges: [] });
  assert.equal(stretches.words, 1_100);
  assert.equal(beginsStretch(stretches, 900), false);
});

test('the checklist as the values report words it: the questions about the tree, and the cause check among the lines a write keeps', () => {
  const HASH = 'a'.repeat(64);
  const seed = firstWrite().arguments.model;
  seed.meaning_model.events[0].interval = { start: 1800, end: 1860 };
  let model = applyModelChange(seed, HASH, valuesChange(seed, { holder: 'test', reason: 'Open the processes.', values: wholeWithParts('household') })).successor;
  model = applyModelChange(model, HASH, eventsChange(model, { holder: 'test', events: [
    { id: 'event.frost', label: 'A late frost', start: 1810, end: 1810.1 }, { id: 'event.tax', label: 'A new tax on malt', start: 1811, end: 1811.1 },
    { id: 'event.sale', label: 'The household sells its second field', start: 1812, end: 1812.1, causedBy: ['event.frost', 'event.tax'], moves: [{ process: 'household.means', before: 5, after: 3 }] },
  ] }).change).successor;
  const lines = checklistLines(model);
  assert.ok(lines.tree.some((line) => line.startsWith('Deepen check: ')), JSON.stringify(lines.tree).slice(0, 400));
  assert.ok(lines.divide.length && lines.divide.every((line) => lines.tree.includes(line)) && lines.divide.some((line) => line.startsWith('Deepen check: ')), 'the lines that ask for a division are among those about the tree');
  assert.match(lines.why[0], /^Cause check: "The household sells its second field" \(.*\) has 2 causes linked to it, such as event\.frost, event\.tax, and nothing says which mattered most\./u);
  // The household opened with its two parts is what this model holds in answer to its checklist.
  assert.deepEqual(additionsSince(model).map((item) => item.kind), ['tree']);
  // With the tree answered, what the first part still waits for is the causes of that Event.
  assert.equal(checklistHold({ model, questions: { ...lines, why: [] } }), null);
  assert.ok(checklistHold({ model, questions: lines }).startsWith('The first passages of a text wait for the causes of an Event: so far, the causes of no Event have been weighed, and the model names one whose causes nothing weighs.'));
  // In a story the people line comes first and asks for a division; elsewhere the people check holds nothing open.
  const peopled = applyModelChange(model, HASH, { reason: 'One person.', upsert: {
    events: [{ id: 'event.ada.life', boundary: 'ada\'s life', interval: { start: 1810, end: 1860 }, participants: {}, process_ids: [], observation_process_ids: [], region: null, substrate: null, provenance: ['sketch: a life'] }],
    referents: [{ id: 'ada', boundary: 'ada, one person', continuity_criterion: 'one continuous human life', interval: { start: 1810, end: 1860 }, lifecycle_event_id: 'event.ada.life', provenance: ['sketch: a person'] }],
    event_relations: [{ id: 'relation.world.ada', kind: 'contains', source_event_id: 'event.world', target_event_id: 'event.ada.life', uncertainty: { kind: 'unknown' }, provenance: ['sketch'] }] } }).successor;
  const addons = process.env.MEANING_MODEL_ADDONS;
  try {
    process.env.MEANING_MODEL_ADDONS = 'storytelling';
    const story = checklistLines(peopled);
    assert.match(story.tree[0], /^People check: 1 of 1 people lack the least a life needs, such as ada \(no body, kin, partnership, work, place, means, knowledge, standing, meaning; /u);
    assert.equal(story.divide[0], story.tree[0]);
    assert.deepEqual(story.people, [story.tree[0]], 'the line a new part waits on a person for');
    assert.deepEqual(stretchWaitsFor({ model: peopled, questions: { ...story, why: [] } }), ['person'], 'the household opened with its parts does not stand in for a life');
    process.env.MEANING_MODEL_ADDONS = '';
    assert.ok(!checklistLines(peopled).tree.some((line) => line.startsWith('People check')));
    assert.deepEqual(checklistLines(peopled).people, []);
  } finally { if (addons === undefined) delete process.env.MEANING_MODEL_ADDONS; else process.env.MEANING_MODEL_ADDONS = addons; }
});

test('through the real server, with no add-on: the first passages wait for the tree, for causes weighed and for the review of areas, each on its own; each later stretch for them again, whatever parts the text has; and one refusal names all of it', async (t) => {
  const client = new Client({ name: 'checklist-hold-test', version: '1' });
  const env = { ...process.env, MEANING_MODEL_ADDONS: '' };
  for (const key of ['LIFE_SIM_STATE_FILE', 'MEANING_MODEL_REPLIES', 'MEANING_MODEL_LEAN_RESULTS', 'MEANING_MODEL_SURFACE']) delete env[key];
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'server.ts')], env }));
  t.after(() => client.close());
  const call = (name, args) => client.callTool({ name, arguments: args });
  const ok = async (name, args) => { const result = await call(name, args); assert.ok(!result.isError, `${name}: ${JSON.stringify(result.content).slice(0, 900)}`); return result.structuredContent; };
  const seed = firstWrite().arguments;
  seed.model.meaning_model.events[0].interval = { start: 1800, end: 1860 };
  let modelHash = (await ok('life_model_register', seed)).modelHash;
  const scale = { minimum: 0, maximum: 10, anchors: [[0, 'none'], [10, 'full']] };
  modelHash = (await ok('life_values_record', { requestId: 'values', previousModelHash: modelHash, holder: 'writer', reason: 'One process, so the tree is asked about.',
    values: [{ processId: 'harvest', process: { label: 'The harvest', scale, parent: 'world' }, points: [{ time: 1805, value: 6, tag: 'sketch' }, { time: 1812, value: 3, tag: 'sketch' }] }] })).modelHash;
  modelHash = (await ok('life_events_record', { requestId: 'events', previousModelHash: modelHash, holder: 'writer', events: [
    { id: 'event.frost', label: 'A late frost', start: 1810, end: 1810.1 }, { id: 'event.tax', label: 'A new tax on malt', start: 1811, end: 1811.1 },
    { id: 'event.sale', label: 'The household sells its second field', start: 1812, end: 1812.1, causedBy: ['event.frost', 'event.tax'] },
    { id: 'event.leaving', label: 'The eldest son leaves for the town', start: 1813, end: 1813.1, causedBy: ['event.sale', 'event.tax'] },
    { id: 'event.letter', label: 'A letter comes from the town', start: 1814, end: 1814.1, causedBy: ['event.leaving', 'event.sale'] }] })).modelHash;
  const why = (requestId, outcome, cause) => ({ requestId, previousModelHash: modelHash, holder: 'writer', tag: 'sketch', reason: 'Why it came about.',
    questions: [{ outcomeEventId: outcome, contrast: 'rather than not at all', measure: 'probability', actual: 0.9, causes: [{ eventId: cause, without: 0.3, reason: 'Without it the household holds on.' }] }] });
  // Each piece of text is 1,200 words, so two of them are more than a stretch: every piece after the first begins one.
  // The first two lie in one chapter and the third directly in a second part, so no chapter is what the text waits by.
  const prose = (id) => `The text of ${id}. ${Array.from({ length: 1_196 }, () => 'on').join(' ')}`;
  const piece = (requestId, part, id, where, tells) => ({ requestId, ...where, holder: 'writer', part: { id: part, title: part, kind: 'chapter' }, passages: [{ id, text: prose(id), tells: [tells] }] });
  const refusal = (result) => { assert.equal(result.isError, true, JSON.stringify(result.structuredContent ?? {}).slice(0, 300)); return result.content[0].text; };
  const looked = async (requestId, candidate) => { modelHash = (await ok('life_breadth_record', { requestId, previousModelHash: modelHash, holder: 'writer', tag: 'sketch', candidate, answer: 'not_modeled',
    concept: { label: 'Looked at again' }, reason: 'Looked again: nothing there this small world needs.' })).modelHash; };
  const CAUSES_NEXT = 'the causes of an Event weighed \\(life_cause_record\\): none have been since this stretch began, and the model names an Event whose causes nothing weighs';
  const AREA_NEXT = 'one area of the review looked at again and answered with life_breadth_record \\(next: [^)]+, candidate "area:[a-z]+"\\)';
  const BEGINS = 'These passages begin a new stretch of the text \\(the newest holds 1,200 words; a stretch is 2,000, whatever parts the text has\\), and it waits for';
  const first = { modelHash, document: { id: 'book', title: 'The Field' } };

  // Nothing added in answer to the checklist, three Events with two causes each and nothing weighing them, and no
  // area of the review looked at: the first passages wait for all three, and one refusal says so.
  assert.match(refusal(await call('life_passage_write', piece('early', 'ch1', 'ch1.p1', first, 'event.sale'))),
    /^The first passages of a text wait for three things, and the text begins when it has all of them\. First, the model: so far, nothing has been added to its tree of processes in answer to its own questions\. .* Second, the causes of an Event: so far, the causes of no Event have been weighed, and the model names one whose causes nothing weighs\. Ask why it came about, rather than what, and read the outcome without each of its causes \(life_cause_record\)\. The question now: Cause check: ".*" \(.*\) has 2 causes linked to it, .* Third, the review of areas: 3 areas have not been looked at: Places, and where everything is; Things that are not people; The world beneath: what depends on what, and why\. .* Then send the passages again\.$/u);
  // Causes weighed: that is answered, and stands in for nothing asked about the tree or of the review.
  modelHash = (await ok('life_cause_record', why('why-sale', 'event.sale', 'event.frost'))).modelHash;
  const twoLeft = refusal(await call('life_passage_write', piece('early-why', 'ch1', 'ch1.p1', { ...first, modelHash }, 'event.sale')));
  assert.match(twoLeft, /^The first passages of a text wait for two things, and the text begins when it has both\. First, the model: so far, nothing has been added to its tree of processes in answer to its own questions\. Go back to them.* Second, the review of areas: 3 areas have not been looked at: /u);
  assert.ok(!twoLeft.includes('the causes of an Event:'));
  // Every area looked at, each answered that it is not followed here: the tree alone is left.
  modelHash = (await answerAreas(ok, { modelHash, holder: 'writer', tag: 'first' })).modelHash;
  const treeOnly = refusal(await call('life_passage_write', piece('early-areas', 'ch1', 'ch1.p1', { ...first, modelHash }, 'event.sale')));
  assert.match(treeOnly, /^The first passages of a text wait for the model: so far, nothing has been added to its tree of processes in answer to its own questions\. Go back to them/u);
  // A whole opened with its parts: the text begins, and its reply says how far the stretch has run and that the next
  // waits for a division, for causes weighed (two Events still have causes nothing weighs) and for an area looked at.
  modelHash = (await ok('life_values_record', takenFurther(modelHash, 'household'))).modelHash;
  const one = await ok('life_passage_write', piece('one', 'ch1', 'ch1.p1', { ...first, modelHash }, 'event.sale'));
  assert.match(one.stretch, new RegExp(`^The newest stretch of the text holds 1,200 of 2,000 words: passages that take it past that begin the next stretch\\. The next stretch of the text waits for three things: \\(1\\) a division \\(a carve with its parts followed over time, or a person given the least a life needs\\): this stretch began without one, and the model still asks where it can be divided; \\(2\\) ${CAUSES_NEXT}; \\(3\\) ${AREA_NEXT}\\.$`, 'u'));
  // A short passage more fits in the stretch and waits for nothing, in the same chapter or outside it.
  const short = await ok('life_passage_write', { requestId: 'short', graphHash: one.graphHash, holder: 'writer', part: { id: 'ch1' }, passages: [{ id: 'ch1.p2', text: 'The field lay white.', tells: ['event.frost'] }] });
  assert.match(short.stretch, /^The newest stretch of the text holds 1,204 of 2,000 words: /u);
  // More of the same chapter, 1,200 words on: it begins a stretch, though no part of the text is new. Another whole
  // opened with its parts divides nothing and weighs nothing, and no area has been looked at since.
  modelHash = (await ok('life_values_record', takenFurther(modelHash, 'parish'))).modelHash;
  const second = (requestId) => piece(requestId, 'ch1', 'ch1.p3', { graphHash: short.graphHash }, 'event.leaving');
  assert.match(refusal(await call('life_passage_write', second('two-early'))),
    /^These passages begin a new stretch of the text \(the newest holds 1,204 words; a stretch is 2,000, whatever parts the text has\), and it waits for three things, and begins when it has all of them\. First, the model: the stretch before this one began without dividing anything, and the model still asks where it can be divided\. This one begins with a division\. Either of these: carve a process into its parts \(life_carve_record\).* Second, the causes of an Event: since the newest stretch of the text began, the causes of no Event have been weighed.* Third, one area of the review: since the newest stretch of the text began, no area has been looked at again\. /u);
  // The household carved into the parts it was opened with: the division is there.
  modelHash = (await ok('life_carve_record', carved(modelHash, 'household'))).modelHash;
  assert.match(refusal(await call('life_passage_write', second('two-carved'))),
    /^These passages begin a new stretch of the text \(the newest holds 1,204 words; a stretch is 2,000, whatever parts the text has\), and it waits for two things, and begins when it has both\. First, the causes of an Event: since the newest stretch of the text began, the causes of no Event have been weighed, and the model names one whose causes nothing weighs\..* Second, one area of the review: /u);
  // The causes of a second Event weighed: one area of the review is left.
  modelHash = (await ok('life_cause_record', why('why-leaving', 'event.leaving', 'event.sale'))).modelHash;
  assert.match(refusal(await call('life_passage_write', second('two-weighed'))),
    /^These passages begin a new stretch of the text \(the newest holds 1,204 words; a stretch is 2,000, whatever parts the text has\), and it waits for one area of the review: since the newest stretch of the text began, no area has been looked at again\. /u);
  await looked('look-2', 'area:places');
  const two = await ok('life_passage_write', second('two'));
  assert.match(two.stretch, new RegExp(`^The newest stretch of the text holds 1,200 of 2,000 words: .* The next stretch of the text waits for three things: \\(1\\) an addition to the tree of processes .*: none has been made since this stretch began; \\(2\\) ${CAUSES_NEXT}; \\(3\\) ${AREA_NEXT}\\.$`, 'u'));
  // The last Event's causes weighed and an area looked at: nothing is asked of why any more, and the third piece, in a
  // part of its own, waits for the tree alone.
  modelHash = (await ok('life_cause_record', why('why-letter', 'event.letter', 'event.leaving'))).modelHash;
  await looked('look-3', 'area:things');
  const third = (requestId) => piece(requestId, 'ch2', 'ch2.p1', { graphHash: two.graphHash }, 'event.letter');
  assert.match(refusal(await call('life_passage_write', third('three-early'))), new RegExp(`^${BEGINS} the model: since the newest stretch of the text began, nothing has been added to its tree of processes in answer to its own questions\\. Go back to them`, 'u'));
  modelHash = (await ok('life_values_record', takenFurther(modelHash, 'town'))).modelHash;
  const three = await ok('life_passage_write', third('three'));
  assert.deepEqual(three.passages.map((passage) => passage.id), ['ch2.p1']);
  assert.match(three.stretch, /^The newest stretch of the text holds 1,200 of 2,000 words: .* The next stretch of the text waits for two things: \(1\) a division /u);
  // One call writes 3,000 words at most, so no call passes a stretch by its size.
  const tooMuch = refusal(await call('life_passage_write', { requestId: 'too-much', graphHash: three.graphHash, holder: 'writer', part: { id: 'ch2' },
    passages: [{ id: 'ch2.p2', text: Array.from({ length: 3_001 }, () => 'on').join(' '), tells: ['event.letter'] }] }));
  assert.match(tooMuch, /^These passages hold 3,001 words, and one call writes 3,000 at most: send the first of them now and the rest in a call of their own\. Text is counted in stretches of 2,000 words, whatever parts it has, /u);
});
