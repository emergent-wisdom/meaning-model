// The review of areas (areas.mjs): where a model is weak, asked of the whole of it; its answers and the plan for a
// later round (life_breadth_record, candidate area:<key>); the waits it puts on a text and on work on the model, in
// every mode (passage-write.mjs, round-hold.mjs, revision-pass.mjs, work-stretch.mjs); and what exists and where on life_events_record (thing-lines.mjs): Things that
// are not people, places within places, the place of an Event and where each one stands in it.
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { areasLine, areasReview, forgetRounds, nextStretchPiece, stretchWait, planLines, reviewRead, roundStart, roundWait, sentence } from '../src/areas.mjs';
import { breadthAnswers } from '../src/breadth.mjs';
import { breadthChange, recordBreadth } from '../src/breadth-record.mjs';
import { eventsChange } from '../src/events-record.mjs';
import { firstWrite } from '../src/first-write.mjs';
import { applyModelChange } from '../src/model-change.mjs';
import { indexModel, modelQuestions } from '../src/model-questions.mjs';
import { peopleOf } from '../src/people-check.mjs';
import { processTree } from '../src/process-tree.mjs';
import { areasWait } from '../src/revision-pass.mjs';
import { frameOf, isPlace, thingKind } from '../src/thing-lines.mjs';
import { valuesChange } from '../src/values-record.mjs';
import { answerAreas } from './areas-helper.mjs';
import { dividedFurther } from './helpers/taken-further.mjs';
import { recordWholeLife } from './whole-life-fixture.mjs';

const SERVER = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'server.ts');
const HASH = 'a'.repeat(64);
const lifeOf = (id, start, end) => ({ id: `event.${id}.life`, boundary: `${id}'s life`, interval: { start, end }, participants: {}, process_ids: [], observation_process_ids: [], region: null, substrate: null, provenance: ['sketch: a life'] });
const personOf = (id, start, end) => ({ id, boundary: `${id}, one person`, continuity_criterion: 'one continuous human life', interval: { start, end }, lifecycle_event_id: `event.${id}.life`, provenance: ['sketch: a person'] });
const within = (id) => ({ id: `relation.world.${id}`, kind: 'contains', source_event_id: 'event.world', target_event_id: `event.${id}.life`, uncertainty: { kind: 'unknown' }, provenance: ['sketch'] });
const scale = { minimum: 0, maximum: 10, anchors: [[0, 'none'], [10, 'full']] };
// A world from 1800 to 1860 with two people, a process of one of them and a process of nobody's.
const peopleChange = { reason: 'Two people.', upsert: { events: [lifeOf('ada', 1810, 1860), lifeOf('mother', 1800, 1850)], referents: [personOf('ada', 1810, 1860), personOf('mother', 1800, 1850)],
  event_relations: [within('ada'), within('mother')] } };
const valuesInput = { holder: 'test', reason: 'Open the processes.', values: [
  { processId: 'ada.trust', process: { label: 'Ada\'s trust in her mother', scale, subject: 'ada', parent: 'world' }, points: [{ time: 1815, value: 7, tag: 'sketch' }] },
  { processId: 'harvest', process: { label: 'The harvest', scale, parent: 'world' }, points: [{ time: 1815, value: 5, tag: 'sketch' }] },
] };
const house = [
  { label: 'The house', kind: 'place', start: 1805, end: 1860, frame: 'south-west corner of the ground floor, x east, y north' },
  { label: 'The kitchen', kind: 'place', within: 'The house', frame: 'the door, x along the wall to the stove, y into the room', at: [2, 6] },
  { label: 'The letters', kind: 'document', start: 1830, end: 1836, within: 'place.the-kitchen', at: [3.5, 1] },
  { label: 'The parish', kind: 'institution' },
];
const happenings = [
  { id: 'event.burning', label: 'Her mother burns her letters', start: 1835, end: 1836, place: 'The kitchen',
    people: [{ id: 'ada', at: [1, 1] }, { id: 'mother', role: 'actor', at: [3.5, 1.2] }, { id: 'thing.the-letters' }] },
  { id: 'event.walk', label: 'She walks to the parish', start: 1837, end: 1838, people: [{ id: 'ada' }] },
];

function world() {
  const seed = firstWrite().arguments.model;
  seed.meaning_model.events[0].interval = { start: 1800, end: 1860 };
  let model = applyModelChange(seed, HASH, peopleChange).successor;
  model = applyModelChange(model, HASH, valuesChange(model, valuesInput)).successor;
  return model;
}
const housed = () => { const model = world(); return applyModelChange(model, HASH, eventsChange(model, { holder: 'test', things: house, events: happenings }).change).successor; };
const refusal = (work) => { try { work(); } catch (error) { return error.message; } return null; };
const answer = (extra) => ({ holder: 'test', tag: 'sketch', concept: { label: 'What was found' }, reason: 'Looked: the house and its kitchen are there; the road to the parish is not.', ...extra });

test('Things, places within places, the place of an Event and where each one stands become records of the model', () => {
  const model = world();
  const { change, things, counts, pointers } = eventsChange(model, { holder: 'test', things: house, events: happenings });
  assert.deepEqual(things, ['place.the-house', 'place.the-kitchen', 'thing.the-letters', 'thing.the-parish'], 'an id is made from the kind and the label');
  assert.deepEqual([counts.events, counts.things, counts.positions], [2, 4, 4]);
  const up = change.upsert;
  const referents = new Map(up.referents.map((referent) => [referent.id, referent]));
  // A Thing is a referent that lasts, of its kind, with a lifecycle Event; a place also says how it is measured.
  const kitchen = referents.get('place.the-kitchen');
  assert.equal(kitchen.continuity_criterion, 'the same place');
  assert.deepEqual(kitchen.interval, { start: 1805, end: 1860 }, 'with no span of its own it lasts as long as what it lies within');
  assert.equal(kitchen.lifecycle_event_id, 'event.place.the-kitchen.life');
  assert.deepEqual(kitchen.provenance, ['sketch: life_events_record by test', 'thing-kind: place', 'frame: the door, x along the wall to the stove, y into the room', 'frame-unit: m']);
  assert.ok(isPlace(kitchen)); assert.deepEqual(frameOf(kitchen), { text: 'the door, x along the wall to the stove, y into the room', unit: 'm' });
  assert.equal(thingKind(referents.get('thing.the-letters')), 'document'); assert.equal(isPlace(referents.get('thing.the-letters')), false);
  assert.deepEqual(referents.get('thing.the-parish').interval, { start: 1800, end: 1860 }, 'and with nothing around it, as long as the world');
  const events = new Map(up.events.map((event) => [event.id, event]));
  assert.equal(events.get('event.place.the-kitchen.life').region, 'The kitchen', 'the existence of a place carries the place as its region');
  assert.equal(events.get('event.thing.the-letters.life').region, null);
  assert.deepEqual(events.get('event.thing.the-letters.life').participants, { subject: 'thing.the-letters' });
  // A Thing within a Thing: its existence lies inside the other's.
  const contains = (source, target) => up.event_relations.some((relation) => relation.kind === 'contains' && relation.source_event_id === source && relation.target_event_id === target);
  assert.ok(contains('event.world', 'event.place.the-house.life'));
  assert.ok(contains('event.place.the-house.life', 'event.place.the-kitchen.life'));
  assert.ok(contains('event.place.the-kitchen.life', 'event.thing.the-letters.life'));
  // The Event happens in the kitchen: a binding of the place to the Event, and the Event's region.
  const bindings = new Map(up.event_referent_bindings.map((binding) => [binding.id, binding]));
  const setting = bindings.get('binding.event.burning.place');
  assert.deepEqual([setting.role, setting.binding_type, setting.referent_id, setting.target.event_id], ['setting', 'located_in', 'place.the-kitchen', 'event.burning']);
  assert.equal(events.get('event.burning').region, 'The kitchen'); assert.equal(events.get('event.walk').region, null);
  assert.equal(bindings.get('binding.event.burning.thing.the-letters').binding_type, 'participant', 'a Thing takes part as a person does');
  // Where each one stands: a position that does not move, in the frame of the place, bound to who stands there.
  assert.deepEqual(up.processes.map((process) => process.id), ['position.place.the-kitchen', 'position.thing.the-letters', 'position.burning.ada', 'position.burning.mother']);
  const stands = up.processes.find((process) => process.id === 'position.burning.mother');
  assert.deepEqual(stands.initial_value, { kind: 'vector', value: [3.5, 1.2] });
  assert.equal(stands.reference_frame, 'place.the-kitchen: the door, x along the wall to the stove, y into the room');
  assert.deepEqual([stands.scale.semantic_role, stands.unit, stands.update_mode], ['position', 'm', 'static']);
  assert.deepEqual(stands.axes, [{ id: 'x', unit: 'm' }, { id: 'y', unit: 'm' }]);
  assert.deepEqual([stands.scale.label, stands.scale.place_ref], ['mother', 'place.the-kitchen'], 'named by who stands there, with the place: what the space view shows');
  const bound = bindings.get('binding.position.burning.mother');
  assert.deepEqual([bound.binding_type, bound.role, bound.referent_id, bound.target.process_id, bound.interval], ['coordinate', 'position', 'mother', 'position.burning.mother', { start: 1835, end: 1836 }]);
  const kitchenStands = up.processes.find((process) => process.id === 'position.place.the-kitchen');
  assert.equal(kitchenStands.reference_frame, 'place.the-house: south-west corner of the ground floor, x east, y north', 'a Thing stands in the frame of the place it lies within');
  assert.ok(!pointers.some((line) => line.includes('stand')), 'nobody is asked where they stand when it was said');
  // The people of the model are the same two: a Thing is never taken for a person.
  const next = applyModelChange(model, HASH, change).successor;
  assert.deepEqual(peopleOf(indexModel(next)).map((person) => person.id).sort(), ['ada', 'mother']);
  // A position is a placement, not a process followed over time: it stands outside the tree and its counts.
  const tree = processTree(next);
  assert.deepEqual([tree.positions, tree.order.filter((id) => id.startsWith('position.')).length, tree.order.length], [4, 0, next.processes.length - 4]);
  // An Event in a place with a frame, and nobody placed in it: one pointer asks.
  const asked = eventsChange(next, { holder: 'test', events: [{ label: 'A quiet supper', start: 1840, end: 1841, place: 'place.the-kitchen', people: [{ id: 'ada' }] }] });
  assert.ok(asked.pointers.some((line) => /happens in place\.the-kitchen: where does each one stand there \(people\[\]\.at, in its frame\)\?$/u.test(line)));
  // Things alone are a call, and Events alone say nothing of Things.
  const alone = eventsChange(model, { holder: 'test', things: [{ label: 'The mill', kind: 'machine' }] });
  assert.deepEqual([alone.things, alone.counts.events, alone.counts.things], [['thing.the-mill'], 0, 1]);
  const plain = eventsChange(model, { holder: 'test', events: [{ label: 'A quiet year', start: 1840, end: 1841 }] });
  assert.equal('things' in plain.counts, false); assert.equal('positions' in plain.counts, false);
});

test('coordinates with nothing to measure them in, and a person among the Things, are refused with what to give', () => {
  const model = housed();
  const events = (list, things) => refusal(() => eventsChange(model, { holder: 'test', events: list, ...(things ? { things } : {}) }));
  assert.match(events([{ label: 'On the road', start: 1840, end: 1841, people: [{ id: 'ada', at: [1, 2] }] }]),
    /at says where ada stands, measured in the frame of the Event's place; give place \(a Thing of kind place with a frame\), or leave at out\.$/u);
  assert.match(events([{ label: 'In the yard', start: 1840, end: 1841, place: 'The yard', people: [{ id: 'ada', at: [1, 2] }] }], [{ label: 'The yard', kind: 'place' }]),
    /place\.the-yard has no frame to measure coordinates in\. Give it one in things \(frame: where its origin is and which way x and y run; unit, default m\), in this call or before, or leave at out\.$/u);
  assert.match(events([{ label: 'At the mill', start: 1840, end: 1841, place: 'The mill' }]), /place names The mill, which is not a Thing of the model or of this call; record it in things \(kind place\), in this call or before\.$/u);
  assert.match(events([{ label: 'A visit', start: 1840, end: 1841, people: [{ id: 'the-priest' }] }]), /people names the-priest, which is not a referent of the model; record them first with life_people_record, or a Thing in things, or leave them out\.$/u);
  const things = (list) => refusal(() => eventsChange(model, { holder: 'test', things: list }));
  assert.match(things([{ label: 'The priest', kind: 'person' }]), /a person is recorded with life_people_record, which gives them a life; things holds what is not a person\.$/u);
  assert.match(things([{ label: 'A chair', kind: 'object', at: [1, 1] }]), /at is measured in the frame of the place it lies within; give within \(a place with a frame\), or leave at out\.$/u);
  assert.match(things([{ label: 'A chair', kind: 'object', within: 'The barn' }]), /within names The barn, which is not a Thing of the model or of this call; record the larger Thing in things too, or leave within out\.$/u);
  assert.match(things([{ label: 'A chair', kind: 'object', start: 1700, end: 1750, within: 'The kitchen' }]), /would lie outside place\.the-kitchen \(1805 to 1860\), which it lies within/u);
  assert.equal(refusal(() => eventsChange(model, { holder: 'test' })), 'Give events (what happened), things (what exists), or both.');
});

test('the review says of each area what the model holds, counted, and asks what a count cannot show', () => {
  forgetRounds();
  const before = areasReview(world());
  assert.deepEqual(before.areas.map((area) => [area.key, area.empty]), [['places', true], ['things', true], ['lives', false], ['minds', true], ['world', true]]);
  const [places, things, lives, minds, beneath] = before.areas;
  assert.deepEqual(places.holds, ['The model holds no place.', 'No Event is recorded yet.', '0 of 2 people are in an Event that has a place.', 'Nothing has coordinates: no person or Thing stands anywhere.']);
  assert.deepEqual(things.holds, ['The model holds no Thing but its people: no institution, household, machine, document or object exists in it.',
    '0 of 1 process of the world is a process of something that exists; the other belongs to nothing.']);
  assert.match(lives.holds[0], /^2 people; /u);
  assert.deepEqual(minds.holds, ['No person holds a number or a weighing of causes of their own (the values are held by test): nobody in the model believes anything the world does not.', 'No process follows what one person is to another.']);
  assert.deepEqual(beneath.holds, ['1 process of the world, 1 of people.', '0 dependencies between processes, 0 laws, the causes of 0 Events weighed.']);
  for (const area of before.areas) {
    assert.ok(area.ask.length >= 2 && area.ask.every((question) => question.endsWith('?') || /\?/u.test(question)), `${area.key} asks what a count cannot show`);
    assert.match(area.look, /^life_/u); assert.ok(area.write.includes('life_'));
    assert.equal(area.candidate, `area:${area.key}`);
  }
  // Nothing answered: every area is open, and the line names an empty one first, with what to ask, look with and write.
  assert.equal(before.unanswered.length, 5); assert.equal(before.next.key, 'places');
  const line = areasLine(before);
  assert.match(line, /^Review of areas: 5 of 5 areas not looked at yet\. Next: Places, and where everything is\. The model holds no place\. /u);
  assert.match(line, / Ask yourself: Could you draw this world as a map, from its largest region down to the room where the next thing happens\? Divide the larger place first, then enter it\. Look with life_model_viewer_view \(its space view\) and life_model_inspect; record with life_events_record: things with kind place /u);
  assert.match(line, / Then write down what you found \(life_breadth_record, candidate "area:places"\): modeled when the model now holds it, later with a plan of what you will add in a later round, or not_modeled with why it is not followed here\.$/u);
  // With a house, a kitchen, letters and a parish, the same areas read otherwise.
  const after = areasReview(housed());
  assert.deepEqual(after.areas[0].holds, ['2 places (The house, The kitchen).', '1 of 2 Events happen somewhere.', '2 of 2 people are in an Event that has a place.', '4 positions with coordinates.']);
  assert.deepEqual(after.areas[0].signals, { places: 2, placed: 1, positions: 4 }); assert.equal(after.areas[0].empty, false);
  assert.equal(after.areas[1].holds[0], '2 Things that are not a person or a place (The letters, The parish).'); assert.equal(after.areas[1].empty, false);
  // The areas read from the Understanding Graph are there once it holds something to read.
  const thought = { role: 'externalized_reflection', node_type: 'understanding.decision', text: 'Open on the fire.' };
  const passage = { node_type: 'document.passage', text: 'The fire took the letters one by one.' };
  assert.deepEqual(areasReview(housed(), { view: { nodes: [] } }).areas.map((area) => area.key), ['places', 'things', 'lives', 'minds', 'world']);
  const withThought = areasReview(housed(), { view: { nodes: [thought] } });
  assert.deepEqual(withThought.areas.map((area) => area.key), ['places', 'things', 'lives', 'minds', 'world', 'thinking']);
  assert.deepEqual(withThought.areas.at(-1).holds, ['1 thought recorded; none looks ahead (a question, hypothesis, prediction or tension), so a later round finds nothing left open.']);
  const withText = areasReview(housed(), { view: { nodes: [thought, { ...thought, node_type: 'understanding.question' }, passage] } });
  assert.deepEqual(withText.areas.map((area) => area.key).slice(-2), ['thinking', 'text']);
  assert.equal(withText.areas.at(-2).holds[0], '2 thoughts recorded; 1 look ahead.');
  // The old text that a split or a merge keeps is no passage of the text.
  const split = areasReview(housed(), { view: { nodes: [{ ...passage, render: 'exclude' }, { ...passage, render: 'include' }, { ...passage, render: 'include' }] } });
  assert.equal(split.areas.at(-1).holds[0], '2 passages.');
  // A person who weighs the causes of an Event holds a view of their own, as one who holds a number does.
  const blamed = housed(); blamed.meaning_model.cause_questions = [{ id: 'cause.fire', holder: 'ada' }, { id: 'cause.unweighed', holder: 'mother' }];
  blamed.meaning_model.cause_assessments = [{ id: 'cause.fire.a', question_id: 'cause.fire' }];
  const blamedMinds = areasReview(blamed).areas.find((area) => area.key === 'minds');
  assert.deepEqual([blamedMinds.empty, blamedMinds.signals.holders, blamedMinds.holds[0]], [false, 1, '1 person holds a number or a weighing of causes of their own.']);
  assert.deepEqual(withText.areas.at(-1).holds, ['1 passage.', 'Nothing follows the text itself across its length: how tension runs, what the reader knows and when, its pace, whose eyes it sees through.']);
});

test('a pair is followed both ways whatever the ids of the two look like, and a person who holds a number is known by id or by name', () => {
  forgetRounds();
  const between = (people, values, holder = 'test') => {
    const seed = firstWrite().arguments.model; seed.meaning_model.events[0].interval = { start: 1800, end: 1860 };
    let model = applyModelChange(seed, HASH, { reason: 'The people.', upsert: { events: people.map(([id]) => lifeOf(id, 1800, 1860)), event_relations: people.map(([id]) => within(id)),
      referents: people.map(([id, name]) => ({ ...personOf(id, 1800, 1860), boundary: `${name}, one person` })) } }).successor;
    model = applyModelChange(model, HASH, valuesChange(model, { holder, reason: 'What each is to the other.', values: values.map(([processId, subject]) => (
      { processId, process: { label: processId, scale, subject, parent: 'world' }, points: [{ time: 1815, value: 7, tag: 'sketch' }] })) })).successor;
    return areasReview(model).areas.find((area) => area.key === 'minds');
  };
  for (const [ada, ben, ...ids] of [['ada', 'ben', 'ada.with.ben', 'ben.with.ada'], ['Ada', 'Ben', 'Ada.with.ben', 'Ben.with.ada'], ['town.ada', 'town.ben', 'town.ada.with.ben', 'town.ben.with.ada']]) {
    const people = [[ada, 'Ada'], [ben, 'Ben']];
    assert.equal(between(people, [[ids[0], ada], [ids[1], ben]]).holds[1], '2 processes of one person toward another; 1 pair is followed both ways.', ada);
    assert.equal(between(people, [[ids[0], ada]]).holds[1], '1 process of one person toward another; 0 pairs are followed both ways.', `${ada}, one way`);
  }
  // Ben's own number, with him as holder by id, by the end of it or by name.
  const people = [['person.ada', 'Ada'], ['person.ben-carter', 'Ben Carter']]; const trust = [['person.ada.trust', 'person.ada']];
  for (const holder of ['person.ben-carter', 'ben-carter', 'Ben Carter', 'Person.Ben-Carter']) {
    const minds = between(people, trust, holder);
    assert.deepEqual([minds.empty, minds.holds[0]], [false, '1 person holds a number or a weighing of causes of their own.'], holder);
  }
  assert.equal(between(people, trust).empty, true, 'the modeler is no person of the model');
  // Which area is next, and so which one a wait names, does not change with it.
  const model = housed(); const held = applyModelChange(model, HASH, valuesChange(model, { ...valuesInput, holder: 'Ada' })).successor;
  assert.deepEqual([areasReview(model).next, areasReview(held).next].map(({ key, empty }) => [key, empty]), [['minds', true], ['minds', false]]);
});

test('the place question asks about an Event someone takes part in, and stops when it has a place', () => {
  const asked = (model) => modelQuestions(model, { limit: 80 }).questions.find((item) => item.kind === 'place-missing')?.question ?? null;
  assert.equal(asked(world()), null, 'nothing happens yet');
  const model = housed();
  assert.match(asked(model), /^1 moment that carries Cuts or that someone takes part in has no place \(for example event\.walk\)\. Where does each happen, where is each person and Thing in it, and in what physical state\? Record the places \(life_events_record: things with kind place, each within the larger place\), give each Event its place/u);
  const placed = applyModelChange(model, HASH, eventsChange(model, { holder: 'test', things: [{ label: 'The parish road', kind: 'place' }],
    events: [{ id: 'event.walk', label: 'She walks to the parish', start: 1837, end: 1838, place: 'The parish road', people: [{ id: 'ada' }] }] }).change).successor;
  assert.equal(asked(placed), null);
});

test('an area is answered with what was found: later needs a plan, modeled needs something there, and the plan is kept for the next round', () => {
  forgetRounds();
  const model = housed();
  assert.match(refusal(() => breadthChange(model, answer({ candidate: 'area:rooms', answer: 'not_modeled' }))),
    /^area:rooms is not an area of the review on this model\. Its areas: area:places, area:things, area:lives, area:minds, area:world; with graph given, the areas read from the Understanding Graph are answered too/u);
  assert.equal(refusal(() => breadthChange(model, answer({ candidate: 'area:places', answer: 'later' }))),
    'later says the area is left for a later round: say in plan what you will add there then, concretely enough to start from.');
  assert.match(refusal(() => breadthChange(model, answer({ candidate: 'area:minds', answer: 'modeled' }))),
    /^modeled says the model now holds it, and it holds none of it: No person holds a number or a weighing of causes of their own \(the values are held by test\): nobody in the model believes anything the world does not\. Record it first \(life_values_record with the person as holder \(their number for the same process\); life_cause_record with the person as holder for what they blame\)/u);
  assert.match(refusal(() => breadthChange(model, answer({ candidate: 'area:places', answer: 'linked' }))), /^An area is answered modeled \(the model now holds it\), later \(with plan/u);
  // Left for a later round, with what will be added then.
  const plan = 'The road from the house to the parish, and where Ada stands on it in 1837.';
  const { change, plan: made } = breadthChange(model, answer({ candidate: 'area:places', answer: 'later', plan }));
  const [concept] = change.upsert.concepts;
  assert.equal(concept.id, 'breadth.area.places');
  assert.equal(concept.boundary, 'Looked: the house and its kitchen are there; the road to the parish is not.', 'what was found is the answer\'s own text');
  assert.deepEqual(concept.provenance, ['sketch: life_breadth_record by test', 'breadth-candidate:area:places', `breadth-signals:revision=${model.revision.number + 1};places=2;placed=1;positions=4`, 'breadth-answer:later',
    `left for a later round: ${plan}`, 'why: Looked: the house and its kitchen are there; the road to the parish is not.']);
  assert.equal(made.area.title, 'Places, and where everything is');
  const answered = applyModelChange(model, HASH, change).successor;
  assert.deepEqual(planLines(answered), [`Places, and where everything is: ${plan}`]);
  // In the round it was given in the answer stands: four areas are open, and the plan is listed.
  const review = areasReview(answered, { round: roundStart(model) });
  assert.deepEqual(review.unanswered.map((area) => area.key), ['things', 'lives', 'minds', 'world']); assert.deepEqual(review.earlier, []);
  assert.deepEqual(review.areas[0].answer, { answer: 'later', revision: answered.revision.number, found: concept.boundary, plan, moved: false });
  assert.match(areasLine(review), /^Review of areas: 4 of 5 areas not looked at yet\. Next: What each person believes, and what lies between them\. /u, 'an empty area comes first');
  const read = reviewRead(review);
  assert.equal(read.schema, 'meaning-model-areas-review/v1');
  assert.deepEqual(read.leftForALaterRound, [`Places, and where everything is: ${plan}`]);
  assert.equal(read.areas[1].answer, 'not looked at yet'); assert.equal(read.next, 'area:minds');
  assert.deepEqual(Object.keys(read.areas[0]), ['candidate', 'title', 'holds', 'ask', 'lookWith', 'recordWith', 'answer']);
  // Answered again, the earlier answer is replaced: one answer for an area.
  const again = applyModelChange(answered, HASH, breadthChange(answered, answer({ candidate: 'area:places', answer: 'not_modeled', reason: 'The road is not followed: nothing in the work turns on it.' })).change).successor;
  assert.deepEqual(planLines(again), []);
  assert.equal(areasReview(again).areas[0].answer.answer, 'not_modeled');
});

test('an area answered with the process that follows it keeps that in the answer, and a process the model lacks is said, not confirmed', async () => {
  forgetRounds();
  const model = housed(); let stored = null;
  const service = { inspectModel: async () => ({ model }), reviseModel: async ({ model: successor }) => { stored = successor; return { stored: true, modelHash: 'b'.repeat(64) }; } };
  const record = (process) => recordBreadth(service, { requestId: 'area', previousModelHash: HASH, ...answer({ candidate: 'area:things', answer: 'modeled', process }) });
  const followed = await record('harvest');
  assert.deepEqual([breadthAnswers(stored).get('area:things').followedBy, followed.breadth.process], ['harvest', 'harvest']);
  assert.ok(followed.next.some((line) => line.startsWith('harvest follows it now')));
  // One under an access scope is a process of the model too, for an area as for any other candidate.
  model.processes.find((process) => process.id === 'harvest').access_scopes = ['author'];
  const tree = await recordBreadth(service, { requestId: 'tree', previousModelHash: HASH, ...answer({ candidate: 'tree:whole', answer: 'modeled', process: 'harvest' }) });
  for (const scoped of [await record('harvest'), tree]) assert.deepEqual([scoped.breadth.process, scoped.next.some((line) => line.startsWith('The model has no process'))], ['harvest', false], scoped.breadth.candidate);
  const unknown = await record('nope');
  assert.deepEqual([breadthAnswers(stored).get('area:things').answer, breadthAnswers(stored).get('area:things').followedBy, unknown.breadth.process], ['modeled', undefined, undefined], 'answered all the same');
  assert.deepEqual(unknown.next.filter((line) => line.includes('nope')), ['The model has no process nope, so the answer is recorded without it: open it (life_values_record with a measure and dated values) and answer the area again, naming it.']);
});

test('refused as modeled, the world beneath names what is missing there and what records it, not the processes it holds', () => {
  forgetRounds();
  const say = (model) => refusal(() => breadthChange(model, answer({ candidate: 'area:world', answer: 'modeled' })));
  assert.match(say(housed()), /^modeled says the model now holds it, and it holds none of it: 0 dependencies between processes, 0 laws, the causes of 0 Events weighed\. Record it first \(life_cause_record; dependencies and laws with life_model_revise\), or answer later with a plan, or not_modeled with why it is not followed here\.$/u);
  const model = housed(); model.laws = [{ id: 'law.hunger' }];
  assert.equal(say(model), null, 'one law is enough, as before');
});

test('a later round finds what was left for it due, and leaving it again untouched is refused', () => {
  forgetRounds();
  const model = housed();
  const plan = 'The road from the house to the parish';
  let answered = applyModelChange(model, HASH, breadthChange(model, answer({ candidate: 'area:places', answer: 'later', plan })).change).successor;
  for (const key of ['things', 'lives', 'minds', 'world']) {
    answered = applyModelChange(answered, HASH, breadthChange(answered, answer({ candidate: `area:${key}`, answer: 'not_modeled', reason: `Looked at ${key}: not followed here.` })).change).successor;
  }
  // The same process: every area is answered in this round, and nothing is asked.
  const same = areasReview(answered, { round: roundStart(model) });
  assert.deepEqual([same.unanswered.length, same.earlier.length], [0, 0]);
  assert.equal(areasLine(same), null); assert.equal(roundWait(same), null);
  // Another process meets the model where it stands: all five answers are an earlier round's.
  forgetRounds();
  const later = areasReview(answered, { round: roundStart(answered) });
  assert.equal(later.round, answered.revision.number);
  assert.deepEqual(later.earlier.map((area) => area.key), ['places', 'things', 'lives', 'minds', 'world']);
  assert.deepEqual(later.due.map((area) => area.key), ['places']); assert.equal(later.next.key, 'places', 'what was left for later comes first');
  assert.equal(later.areas[0].answer.earlierRound, true);
  const line = areasLine(later);
  assert.match(line, /^Review of areas: 5 of 5 areas not looked at in this round\. Next: Places, and where everything is\. /u);
  assert.match(line, / You left this for a later round: The road from the house to the parish\. It is due now\. Then write down what you found /u);
  const wait = roundWait(later);
  assert.match(wait, /^This text was here before this round began\. A round starts with the review of areas, and 5 areas have not been looked at in this round: Places, and where everything is; Things that are not people; /u);
  assert.match(wait, / You left these for a later round, and they are due now: Places, and where everything is: The road from the house to the parish\. For each: read what the model holds of it now \(life_model_questions gives the review whole\), look, add to the model what you can, and write down what you found and what you leave for a later round\. Next: Places, and where everything is\. /u);
  assert.match(wait, / Then send the text again\.$/u);
  assert.equal(reviewRead(later).areas[0].answer.note, 'given in an earlier round: look again in this one');
  // Left again with nothing added there: refused, with the two honest ways on.
  assert.match(refusal(() => breadthChange(answered, answer({ candidate: 'area:places', answer: 'later', plan: 'The road, later still.' }))),
    /^You left Places, and where everything is for a later round at revision \d+ \(The road from the house to the parish\), and nothing there has changed since\. This is that later round: add to the model there now \(life_events_record: things with kind place .*\), or answer not_modeled and say why it is not followed after all\.$/u);
  // With a place added there, the rest may be left once more; and each answer given now belongs to this round.
  const road = applyModelChange(answered, HASH, eventsChange(answered, { holder: 'test', things: [{ label: 'The parish road', kind: 'place' }] }).change).successor;
  const moved = areasReview(road, { round: roundStart(answered) });
  assert.equal(moved.areas[0].answer.moved, true);
  const leftAgain = applyModelChange(road, HASH, breadthChange(road, answer({ candidate: 'area:places', answer: 'later', plan: 'Where Ada stands on the road in 1837.' })).change).successor;
  const now = areasReview(leftAgain, { round: roundStart(answered) });
  assert.equal(now.areas[0].answer.earlierRound, undefined); assert.deepEqual(now.earlier.map((area) => area.key), ['things', 'lives', 'minds', 'world']);
  // An area that came into being since is part of the round too.
  const grown = areasReview(leftAgain, { round: roundStart(answered), view: { nodes: [{ role: 'externalized_reflection', node_type: 'understanding.decision', text: 'x' }] } });
  assert.match(roundWait(grown), /and 5 areas have not been looked at in this round: Things that are not people; .*; Your own thinking, where it can be read back\./u);
});

test('the first passages of a text wait for every area answered once, each later stretch for one area answered since the stretch before', () => {
  forgetRounds();
  const model = housed();
  const open = areasReview(model, { round: roundStart(model) });
  const first = stretchWait(open, { first: true });
  assert.equal(first.label, 'the review of areas');
  assert.match(first.text, /^5 areas have not been looked at: Places, and where everything is; Things that are not people; People across their whole lives; What each person believes, and what lies between them; The world beneath: what depends on what, and why\. For each, read what the model holds, look, add to the model what you can now, and write down what you found: what is there, what is missing, and what you leave for a later round\. Next: What each person believes, and what lies between them\. /u);
  let answered = model;
  for (const key of ['places', 'things', 'lives', 'minds', 'world']) {
    answered = applyModelChange(answered, HASH, breadthChange(answered, answer({ candidate: `area:${key}`, answer: 'not_modeled', reason: `Looked at ${key}: not followed here.` })).change).successor;
  }
  const done = areasReview(answered, { round: roundStart(model) });
  assert.equal(stretchWait(done, { first: true }), null);
  // A later stretch: the newest began against the newest revision, and nothing has been looked at since.
  const since = answered.revision.number;
  const second = stretchWait(done, { since });
  assert.equal(second.label, 'one area of the review');
  assert.match(second.text, /^since the newest stretch of the text began, no area has been looked at again\. Places, and where everything is\. 2 places \(The house, The kitchen\)\. /u, 'the area answered longest ago is next');
  assert.equal(nextStretchPiece(done, since), 'one area of the review looked at again and answered with life_breadth_record (next: Places, and where everything is, candidate "area:places")');
  const looked = applyModelChange(answered, HASH, breadthChange(answered, answer({ candidate: 'area:places', answer: 'not_modeled', reason: 'Looked again: the kitchen is enough.' })).change).successor;
  const after = areasReview(looked, { round: roundStart(model) });
  assert.equal(stretchWait(after, { since }), null); assert.equal(nextStretchPiece(after, since), null);
  assert.equal(after.next.key, 'things', 'and the next one asked is the one now answered longest ago');
});

test('the revision pass waits at step model for the areas of this round, in every mode', () => {
  const areas = { open: [{ candidate: 'area:places', title: 'Places, and where everything is' }, { candidate: 'area:minds', title: 'What each person believes, and what lies between them' }], plan: ['Places, and where everything is: The road to the parish'] };
  assert.equal(areasWait({ areas: { open: [], plan: [] } }), null);
  const wait = areasWait({ areas });
  assert.match(wait, /^Step model waits for the review of areas: 2 areas have not been looked at in this round \(Places, and where everything is, area:places; What each person believes, and what lies between them, area:minds\)\. An earlier round left these for a later one, and they are due now: Places, and where everything is: The road to the parish\. For each: read what the model holds of it \(life_model_questions returns the review whole\)/u);
  assert.match(wait, / Then rebind the graph with life_narrative_rebind and call step model again\.$/u);
  const addons = process.env.MEANING_MODEL_ADDONS;
  try { process.env.MEANING_MODEL_ADDONS = ''; assert.equal(areasWait({ areas }), wait, 'the same with no add-on'); }
  finally { if (addons === undefined) delete process.env.MEANING_MODEL_ADDONS; else process.env.MEANING_MODEL_ADDONS = addons; }
  assert.equal(sentence('  The road\n to the parish '), 'The road to the parish.'); assert.equal(sentence('Is it there?'), 'Is it there?');
});

// The same through the real server and engine, as a writer meets it: one process writes a text, a second returns to it.
async function connect(t, addons, stateFile) {
  const client = new Client({ name: 'areas-test', version: '1' });
  const env = { ...process.env, MEANING_MODEL_ADDONS: addons, LIFE_SIM_STATE_FILE: stateFile };
  for (const key of ['MEANING_MODEL_SURFACE', 'MEANING_MODEL_INSTRUCTIONS', 'MEANING_MODEL_SIMPLE', 'MEANING_MODEL_REPLIES', 'MEANING_MODEL_LEAN_RESULTS']) delete env[key];
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [SERVER], env, stderr: 'ignore' }));
  let open = true;
  const close = async () => { if (open) { open = false; await client.close(); } };
  t.after(close);
  const raw = (name, args) => client.callTool({ name, arguments: args });
  const call = async (name, args) => {
    const result = await raw(name, args);
    assert.ok(!result.isError, `${name}: ${JSON.stringify(result.content).slice(0, 1200)}`);
    return result.structuredContent;
  };
  const refused = async (name, args) => { const result = await raw(name, args); assert.equal(result.isError, true, `${name} was expected to wait`); return result.content[0].text; };
  return { client, call, refused, close };
}

test('through the real server, in a story: the review in every read and report, the first passages and each later stretch wait for it, and a second process starts its round from what was left', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'areas-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const stateFile = join(directory, 'state.sqlite');
  const first = await connect(t, 'storytelling', stateFile);
  const { call, refused } = first;
  const seed = firstWrite().arguments;
  seed.model.meaning_model.events[0].interval = { start: 1800, end: 1860 };
  const registered = await call('life_model_register', seed);
  // The report of a write names the next area to look at (one write in three, values-record.mjs), an empty area first.
  const values = await call('life_values_record', { requestId: 'values', previousModelHash: registered.modelHash, holder: 'writer', reason: 'Open the harvest.', values: [valuesInput.values[1]] });
  const named = values.values.next.find((line) => line.startsWith('Review of areas: '));
  assert.match(named ?? JSON.stringify(values.values.next).slice(0, 900), /^Review of areas: 3 of 3 areas not looked at yet\. Next: Places, and where everything is\. The model holds no place\. No Event is recorded yet\. Nothing has coordinates: no person or Thing stands anywhere\. Ask yourself: /u);
  // In a story a part of the text waits for people with the least a life needs (people-check.mjs): here both have it.
  const ada = await recordWholeLife(call, { previousModelHash: values.modelHash, name: 'Ada', who: 'the daughter', born: 1810, until: 1860, prefix: 'ada' });
  const mother = await recordWholeLife(call, { previousModelHash: ada.modelHash, name: 'Mother', who: 'the mother', born: 1800, until: 1850, prefix: 'mother' });
  // Things, places and where each one stands, accepted by the engine.
  const events = happenings.map((event) => ({ ...event, people: event.people.map((person) => ({ ...person, id: person.id.startsWith('thing.') ? person.id : `person.${person.id}` })) }));
  const recorded = await call('life_events_record', { requestId: 'house', previousModelHash: mother.modelHash, holder: 'writer', things: house, events });
  assert.deepEqual(recorded.events.things, ['place.the-house', 'place.the-kitchen', 'thing.the-letters', 'thing.the-parish']);
  assert.equal(recorded.events.positions, 4);
  const lived = recorded;
  // The whole review, from life_model_questions.
  const read = await call('life_model_questions', { modelHash: lived.modelHash });
  assert.equal(read.review.schema, 'meaning-model-areas-review/v1');
  assert.deepEqual(read.review.areas.map((area) => area.candidate), ['area:places', 'area:things', 'area:lives', 'area:minds', 'area:world']);
  assert.deepEqual(read.review.areas[0].holds, ['2 places (The house, The kitchen).', '1 of 4 Events happen somewhere.', '2 of 2 people are in an Event that has a place.', '4 positions with coordinates.']);
  assert.equal(read.review.areas[2].holds[0], '2 people; each has the least a life needs.');
  assert.ok(read.review.areas.every((area) => area.answer === 'not looked at yet'));
  // The first passages wait for every area, and say which and how. The first chapter is 1,999 words, so the second
  // begins a new stretch of the text.
  const long = (text) => `${text} ${Array.from({ length: 1_991 }, () => 'on').join(' ')}`;
  const chapter = (requestId, from, id, text, tells) => ({ requestId, ...from, holder: 'writer', document: { id: 'book', title: 'The Letters', evidence: 'fictional_canon' },
    part: { id, title: id, kind: 'chapter' }, passages: [{ id: `${id}.p1`, text, tells }] });
  const waits = await refused('life_passage_write', chapter('one-early', { modelHash: lived.modelHash }, 'ch1', 'The fire took the letters one by one.', ['event.burning']));
  assert.match(waits, /^The first passages of a text wait for the review of areas: 5 areas have not been looked at: Places, and where everything is; Things that are not people; People across their whole lives; What each person believes, and what lies between them; The world beneath: what depends on what, and why\. /u);
  assert.match(waits, / Then send the passages again\.$/u);
  // Answered as a writer would: one held, one left for later with a plan, the rest not followed.
  const base = { holder: 'writer', tag: 'sketch' };
  const places = await call('life_breadth_record', { ...base, requestId: 'a-places', previousModelHash: lived.modelHash, candidate: 'area:places', answer: 'modeled',
    concept: { label: 'The house and its kitchen' }, reason: 'The house, the kitchen in it and where the three stand at the burning are in the model; the road to the parish is not.' });
  assert.equal(places.breadth.answer, 'modeled');
  const things = await call('life_breadth_record', { ...base, requestId: 'a-things', previousModelHash: places.modelHash, candidate: 'area:things', answer: 'later',
    plan: 'The parish as an institution with its own standing over the years, and the letters as a document with what they say.', concept: { label: 'The parish and the letters' },
    reason: 'The letters and the parish exist, with no process of their own.' });
  assert.equal(things.breadth.plan, 'The parish as an institution with its own standing over the years, and the letters as a document with what they say.');
  assert.ok(things.next.some((line) => line.startsWith('Left for a later round: Things that are not people. The next round starts from it: The parish as an institution')));
  const { modelHash: reviewed } = await answerAreas(call, { modelHash: things.modelHash, holder: 'writer', tag: 'one' });
  const one = await call('life_passage_write', chapter('one', { modelHash: reviewed }, 'ch1', long('The fire took the letters one by one.'), ['event.burning']));
  // With a passage in the graph, the text and the thinking are areas of the review as well.
  const withText = await call('life_model_questions', { modelHash: reviewed, graphHash: one.graphHash, accessScopes: ['author'] });
  assert.deepEqual(withText.review.areas.map((area) => area.candidate).slice(-2), ['area:thinking', 'area:text']);
  assert.deepEqual(withText.review.leftForALaterRound, ['Things that are not people: The parish as an institution with its own standing over the years, and the letters as a document with what they say.']);
  // The second chapter takes the text past a stretch: it waits for the model taken further (checklist-hold.mjs) and
  // for one area looked at since the stretch began.
  const further = await dividedFurther(call, reviewed, 'parish');
  const second = await refused('life_passage_write', chapter('two-early', { graphHash: one.graphHash, accessScopes: ['author'] }, 'ch2', 'She left by the kitchen door.', ['event.walk']));
  assert.match(second, /^These passages begin a new stretch of the text \(the newest holds 1,999 words; a stretch is 2,000, whatever parts the text has\), and it waits for one area of the review: since the newest stretch of the text began, no area has been looked at again\. /u);
  assert.match(second, /candidate "area:(?:thinking|text)", with graph, since this area is read from the Understanding Graph\)/u, 'an area read from the graph says it is answered with graph');
  const text = await call('life_breadth_record', { ...base, requestId: 'a-text', previousModelHash: further, candidate: 'area:text', answer: 'later', plan: 'How tension runs from the fire to the leaving, followed part by part.',
    concept: { label: 'The text against the model' }, reason: 'One passage, and it agrees with the Event it tells; nothing follows the text itself yet.', graph: { graphHash: one.graphHash, accessScopes: ['author'] } });
  assert.ok(text.graph.graphHash, 'an answer about the graph is recorded in it, and the graph is bound to the new revision');
  const notes = await call('life_understanding_read', { graphHash: text.graph.graphHash, accessScopes: ['author'], nodeIds: text.graph.noteIds });
  assert.match(JSON.stringify(notes), /understanding\.question/u, 'what is left for a later round is an open question in the graph');
  const two = await call('life_passage_write', chapter('two', { graphHash: text.graph.graphHash, accessScopes: ['author'] }, 'ch2', 'She left by the kitchen door.', ['event.walk']));
  await first.close();

  // A second process: the same store, a new round.
  const second2 = await connect(t, 'storytelling', stateFile);
  const back = await second2.call('life_model_questions', { modelHash: text.modelHash, graphHash: two.graphHash, accessScopes: ['author'] });
  assert.deepEqual(back.holds.leftForALaterRound, ['Things that are not people: The parish as an institution with its own standing over the years, and the letters as a document with what they say.',
    'The text against the model, and the text\'s own lines: How tension runs from the fire to the leaving, followed part by part.'], 'the return begins with what the round before left for this one');
  assert.ok(back.review.areas.every((area) => area.answer === 'not looked at yet' || area.answer.earlierRound === true), 'every answer is an earlier round\'s');
  assert.equal(back.review.next, 'area:things', 'what was left for this round comes first, the oldest first');
  // The text does not change, by a new passage or an edit, before the round has started with the review.
  const more = { requestId: 'more', graphHash: two.graphHash, accessScopes: ['author'], holder: 'writer', part: { id: 'ch2', title: 'ch2', kind: 'chapter' }, passages: [{ id: 'ch2.p2', text: 'The road was white with dust.', tells: ['event.walk'] }] };
  const held = await second2.refused('life_passage_write', more);
  assert.match(held, /^This text was here before this round began\. A round starts with the review of areas, and 7 areas have not been looked at in this round: /u);
  assert.match(held, / You left these for a later round, and they are due now: Things that are not people: The parish as an institution with its own standing over the years, and the letters as a document with what they say\. \| The text against the model, and the text's own lines: How tension runs from the fire to the leaving, followed part by part\. For each: /u);
  const edit = await second2.refused('life_narrative_edit', { requestId: 'edit', graphHash: two.graphHash, accessScopes: ['author'], author: 'writer', reason: 'A plainer verb.',
    operations: [{ kind: 'replace_text', nodeId: 'ch2.p1', expectedText: 'She left by the kitchen door.', text: 'She went out by the kitchen door.' }] });
  assert.match(edit, /^This text was here before this round began\. /u);
  // What was left for later cannot be left again untouched.
  const again = await second2.refused('life_breadth_record', { ...base, requestId: 'b-things', previousModelHash: text.modelHash, candidate: 'area:things', answer: 'later', plan: 'Later still.',
    concept: { label: 'The parish and the letters' }, reason: 'Not yet.' });
  assert.match(again, /You left Things that are not people for a later round at revision \d+ .*and nothing there has changed since\. This is that later round: add to the model there now /u);
  // Every area looked at and answered in this round: the text opens again.
  const round = await answerAreas(second2.call, { modelHash: text.modelHash, graph: { graphHash: two.graphHash, accessScopes: ['author'] }, holder: 'writer', tag: 'two' });
  const written = await second2.call('life_passage_write', { ...more, requestId: 'more-2', graphHash: round.graphHash });
  assert.ok(written.graphHash);
  await second2.close();

  // A third process, with the revision pass: the pass says what the round starts from, and its model step waits for it.
  const third = await connect(t, 'storytelling,revision', stateFile);
  const folder = join(directory, 'pass');
  const left = await third.call('life_breadth_record', { ...base, requestId: 'c-world', previousModelHash: round.modelHash, candidate: 'area:world', answer: 'later', plan: 'What the harvest depends on.',
    concept: { label: 'The world beneath' }, reason: 'One process of the world and no dependency.', graph: { graphHash: written.graphHash, accessScopes: ['author'] } });
  const opened = await third.call('life_revision_pass', { step: 'open', graphHash: left.graph.graphHash, folder, requestId: 'pass', holder: 'writer' });
  assert.deepEqual(opened.leftForALaterRound, ['The world beneath: what depends on what, and why: What the harvest depends on.']);
  const noted = await third.call('life_revision_pass', { step: 'notes', graphHash: opened.graphHash, folder, requestId: 'pass', holder: 'writer', withoutReaders: 'No reader can be started in a test.' });
  const task = noted.task.find((line) => line.startsWith('A round starts with the review of areas'));
  assert.match(task, /^A round starts with the review of areas, where the whole model is weak: 6 areas have not been looked at in this round \(Places, and where everything is; Things that are not people; .*\)\. For each: read what the model holds of it \(life_model_questions returns the review whole\), look, add to the model what you can, and write down what you found and what you leave for a later round \(life_breadth_record, candidate area:<key>; not_modeled with the reason is an answer\)\. Step model waits for it\.$/u,
    'what was left in this round is not due in it');
  const model = await third.refused('life_revision_pass', { step: 'model', graphHash: noted.graphHash, folder, requestId: 'pass', holder: 'writer', modelUnchangedReason: 'The world needed nothing.' });
  assert.match(model, /^Step model waits for the review of areas: 6 areas have not been looked at in this round \(Places, and where everything is, area:places; /u);
  const last = await answerAreas(third.call, { modelHash: left.modelHash, graph: { graphHash: noted.graphHash, accessScopes: ['author'] }, holder: 'writer', tag: 'three' });
  assert.equal((await third.call('life_revision_pass', { step: 'model', graphHash: last.graphHash, folder, requestId: 'pass', holder: 'writer' })).phase, 'text');
});
