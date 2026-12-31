// Writing one's own text into the narrative graph in small linked passages (life_passage_write).
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { carved, dividedFurther, takenFurther, wholeWithParts } from './helpers/taken-further.mjs';
import { answerAreas, reviewedIn } from './areas-helper.mjs';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { firstWrite } from '../src/first-write.mjs';
import { applyModelChange } from '../src/model-change.mjs';
import { eventsChange } from '../src/events-record.mjs';
import { valuesChange } from '../src/values-record.mjs';
import { recordCarve } from '../src/carve-record.mjs';
import { momentRead, personStateAt } from '../src/model-questions.mjs';
import { passageModelChange, passagePointers, passageWorld, passageWriteSchema, passageWriteSuccessor } from '../src/passage-write.mjs';
import { assertPassageGrounding, isEventRenderEdge } from '../src/narrative-grounding.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const HASH = 'a'.repeat(64);
const lifeOf = (id, start, end) => ({ id: `event.${id}.life`, boundary: `${id}'s life`, interval: { start, end }, participants: {}, process_ids: [], observation_process_ids: [], region: null, substrate: null, provenance: ['sketch: a life'] });
const personOf = (id, start, end) => ({ id, boundary: `${id}, one person`, continuity_criterion: 'one continuous life', interval: { start, end }, lifecycle_event_id: `event.${id}.life`, provenance: ['sketch: a person'] });
// What a person's line ends with when no reading of theirs covers the moment written.
const UNREAD = '; no reading of what they want, fear and feel covers this moment: life_series_record';
const within = (id) => ({ id: `relation.world.${id}`, kind: 'contains', source_event_id: 'event.world', target_event_id: `event.${id}.life`, uncertainty: { kind: 'unknown' }, provenance: ['sketch'] });
const peopleChange = { reason: 'Two people.', upsert: { events: [lifeOf('ada', 1810, 1860), lifeOf('mother', 1800, 1850)], referents: [personOf('ada', 1810, 1860), personOf('mother', 1800, 1850)],
  event_relations: [within('ada'), within('mother')] } };
const valuesInput = { holder: 'test', reason: 'Open the processes.', values: [
  { processId: 'ada.trust', process: { label: 'Ada\'s trust in her mother', scale: { minimum: 0, maximum: 10, anchors: [[0, 'none'], [10, 'complete']] }, subject: 'ada', parent: 'world' }, points: [{ time: 1815, value: 7, tag: 'sketch' }] },
  // A whole opened with two parts, so the first chapter of a text finds the model taken further (checklist-hold.mjs).
  ...wholeWithParts('household'),
] };
const eventsInput = { holder: 'test', events: [
  { id: 'event.letters', label: 'Her mother burns her letters', start: 1835, end: 1836, people: [{ id: 'ada' }, { id: 'mother' }], moves: [{ process: 'ada.trust', before: 6, after: 2 }] },
  { id: 'event.leaves', label: 'She leaves home', start: 1836, end: 1837, people: [{ id: 'ada' }] },
] };

function world() {
  const seed = firstWrite().arguments.model;
  seed.meaning_model.events[0].interval = { start: 1800, end: 1860 };
  let model = applyModelChange(seed, HASH, peopleChange).successor;
  model = applyModelChange(model, HASH, valuesChange(model, valuesInput)).successor;
  return applyModelChange(model, HASH, eventsChange(model, eventsInput).change).successor;
}
const common = { epistemic_status: 'fictional_artifact', evidence_type: 'fictional_canon', authority: { source: 'test', weight: 1 }, render: 'include', training: 'exclude', provenance: ['test'] };
function graph() {
  return { schema: 'life-sim-rust-narrative-graph/v1', id: 'book', revision: { number: 0, reason: 'A document.', provenance: ['test'] }, source: { kind: 'model', model_hash: HASH },
    roots: ['book'], nodes: [{ id: 'book', node_type: 'story', role: 'document_root', text: '# The Letters', ...common },
      { id: 'note.idea', node_type: 'understanding.idea', role: 'metadata', text: 'The letters stand for what she cannot say.', ...common, render: 'exclude' }],
    edges: [{ id: 'book.note', source: { kind: 'node', node_id: 'book' }, target: { kind: 'node', node_id: 'note.idea' }, family: 'semantic', relation: 'about', provenance: ['test'] }] };
}
const input = (extra) => passageWriteSchema.parse({ requestId: 'r', graphHash: HASH, holder: 'writer', ...extra });
const children = (definition, parentId) => definition.edges.filter((edge) => edge.relation === 'contains' && edge.source.node_id === parentId).sort((a, b) => a.order - b.order).map((edge) => edge.target.node_id);

test('a new part under the document root and a part within it, each passage linked to what it tells', () => {
  const model = world();
  const first = passageWriteSuccessor(graph(), model, input({ part: { id: 'ch1', title: 'The Letters', kind: 'Chapter' }, passages: [
    { text: 'The fire took the letters one by one.', tells: ['event.letters'], people: ['ada', 'mother'], processes: ['ada.trust'], inspiredBy: ['note.idea'], worldTime: 1835.5 },
    { text: 'She did not cry.', tells: ['event.letters'] },
  ] }), { graphHash: HASH });
  const g = first.successor;
  assert.deepEqual(first.part, { id: 'ch1', created: true });
  const part = g.nodes.find((node) => node.id === 'ch1');
  assert.deepEqual([part.node_type, part.role, part.render, part.text, part.title, part.evidence_type], ['document.part.chapter', 'story_passage', 'include', '## The Letters', 'The Letters', 'fictional_canon']);
  assert.ok(part.provenance.some((line) => /tells no Event/u.test(line)), 'a part\'s title renders as a heading, which says why it tells no Event');
  assert.deepEqual(children(g, 'book'), ['ch1']);
  assert.deepEqual(children(g, 'ch1'), ['ch1.p1', 'ch1.p2'], 'ids are made from the part');
  const p1 = g.nodes.find((node) => node.id === 'ch1.p1');
  assert.deepEqual([p1.node_type, p1.role, p1.render, p1.training, p1.epistemic_status, p1.evidence_type, p1.holder, p1.subject, p1.value_time],
    ['document.passage', 'story_passage', 'include', 'exclude', 'authored_passage', 'fictional_canon', 'writer', 'ch1', 1835.5]);
  const from = (nodeId) => g.edges.filter((edge) => edge.source.node_id === nodeId && edge.relation !== 'contains').map((edge) => [edge.family, edge.relation, edge.target.anchor_kind ?? 'node', edge.target.anchor_id ?? edge.target.node_id]);
  assert.deepEqual(from('ch1.p1'), [['grounding', 'renders', 'event', 'event.letters'], ['grounding', 'about', 'referent', 'ada'], ['grounding', 'about', 'referent', 'mother'],
    ['grounding', 'about', 'process', 'ada.trust'], ['semantic', 'inspired_by', 'node', 'note.idea']]);
  assert.ok(g.edges.some((edge) => isEventRenderEdge(edge) && edge.source.node_id === 'ch1.p2'));
  assertPassageGrounding(g);
  assert.equal(g.revision.number, 1);
  assert.equal(g.revision.previous_graph_hash, HASH);

  // A part within that part, and a second call appending to the first part.
  const second = passageWriteSuccessor(g, model, input({ part: { id: 'ch1.s1', title: 'Afterwards', kind: 'scene', within: 'ch1' }, passages: [{ text: 'Morning came.', tells: ['event.leaves'] }] }), { graphHash: HASH });
  assert.deepEqual(children(second.successor, 'ch1'), ['ch1.p1', 'ch1.p2', 'ch1.s1']);
  assert.deepEqual(children(second.successor, 'ch1.s1'), ['ch1.s1.p1']);
  const third = passageWriteSuccessor(second.successor, model, input({ part: { id: 'ch1' }, passages: [{ text: 'Later.', tells: ['event.leaves'] }] }), { graphHash: HASH });
  assert.deepEqual(children(third.successor, 'ch1'), ['ch1.p1', 'ch1.p2', 'ch1.s1', 'ch1.p4']);
  assert.equal(third.inserted, false, 'an append keeps the existing orders');
  // after: into the middle, the passages of one call in their order, the part numbered afresh.
  const fourth = passageWriteSuccessor(third.successor, model, input({ part: { id: 'ch1' }, passages: [
    { id: 'ch1.between', text: 'Between.', tells: ['event.letters'], after: 'ch1.p1' }, { id: 'ch1.next', text: 'Next.', tells: ['event.letters'] }] }), { graphHash: HASH });
  assert.deepEqual(children(fourth.successor, 'ch1'), ['ch1.p1', 'ch1.between', 'ch1.next', 'ch1.p2', 'ch1.s1', 'ch1.p4']);
  assert.deepEqual(fourth.successor.edges.filter((edge) => edge.relation === 'contains' && edge.source.node_id === 'ch1').map((edge) => edge.order).sort(), [0, 1, 2, 3, 4, 5]);
  assert.equal(fourth.inserted, true);
});

test('a part that exists stays in its document: the passages go there, no empty document is made, and the reply names the one it is', () => {
  const model = world();
  const essay = { id: 'essay', title: 'How it was made' };
  const about = { text: 'The model came first.', noLinkReason: 'An account of the work, which tells no Event.' };
  const book = passageWriteSuccessor(graph(), model, input({ part: { id: 'ch1', title: 'The Letters' }, passages: [{ text: 'The fire took the letters.', tells: ['event.letters'] }] }), { graphHash: HASH }).successor;
  const into = (definition, part) => passageWriteSuccessor(definition, model, input({ document: essay, part, passages: [about] }), { graphHash: HASH });
  // The second text names its first part as the book named its own.
  const taken = into(book, { id: 'ch1', title: 'The model' });
  assert.deepEqual(children(taken.successor, 'ch1'), ['ch1.p1', 'ch1.p2']);
  assert.deepEqual(taken.successor.roots, ['book']);
  assert.equal(taken.documentId, 'book');
  assert.deepEqual(taken.leftOut, ['document essay: part ch1 lies in the document book, so the passages were written there. To write into essay, give the part an id that is not in use.']);
  // A new part within a part of the book lies in the book as well.
  const inside = into(book, { id: 'essay.ch1', title: 'The model', within: 'ch1' });
  assert.deepEqual([inside.documentId, inside.successor.roots, children(inside.successor, 'ch1')], ['book', ['book'], ['ch1.p1', 'essay.ch1']]);
  assert.match(inside.leftOut[0], /^document essay: part ch1 lies in the document book, .* leave part\.within out, or name a part of essay in it\.$/u);
  // With an id of its own the part goes into the new document, and the same holds once that document is there.
  const own = into(book, { id: 'essay.ch1', title: 'The model' });
  assert.deepEqual([own.documentId, children(own.successor, 'essay'), own.leftOut], ['essay', ['essay.ch1'], []]);
  const again = into(own.successor, { id: 'ch1' });
  assert.deepEqual([again.documentId, again.leftOut.length, children(again.successor, 'essay.ch1')], ['book', 1, ['essay.ch1.p1']]);
  const right = into(own.successor, { id: 'essay.ch1' });
  assert.deepEqual([right.documentId, right.leftOut, children(right.successor, 'essay.ch1')], [undefined, [], ['essay.ch1.p1', 'essay.ch1.p2']]);
});

test('what is refused, and the links left out while the passage is written', () => {
  const model = world();
  const write = (part, passages, extra = {}) => () => passageWriteSuccessor(graph(), model, input({ part, passages, ...extra }), { graphHash: HASH, modelHash: HASH });
  const ok = { text: 'Text.', tells: ['event.letters'] };
  assert.throws(write({ id: 'ch1', within: 'nowhere' }, [ok]), /part\.within names nowhere, which is not a node of the graph/u);
  assert.throws(write({ id: 'ch1', within: 'note.idea' }, [ok]), /part\.within names note\.idea, which is a metadata node, not a part/u);
  assert.throws(write({ id: 'ch1' }, [{ text: 'x', tells: ['event.none'] }]), /passages\[0\] \(ch1\.p1\): tells names event\.none, which is not an Event of the model this graph is bound to \(aaaaaaaaaaaa\), and it tells no other: record it with life_events_record; if you recorded it since, rebind.*or give noLinkReason/u);
  assert.throws(write({ id: 'ch1' }, [{ ...ok, after: 'ch9.p1' }]), /passages\[0\] \(ch1\.p1\): after names ch9\.p1, which is not in part ch1/u);
  assert.throws(write({ id: 'ch1' }, [{ text: '  \n ', tells: ['event.letters'] }]), /passages\[0\] \(ch1\.p1\): the text is empty; give the passage its text/u);
  assert.throws(write({ id: 'ch1' }, [{ text: 'A thought.' }]), /passages\[0\] \(ch1\.p1\): it tells no Event\. Give tells .* or noLinkReason/u);
  assert.throws(write({ id: 'ch1' }, [ok, { ...ok, id: 'ch1.p1' }]), /passages\[1\] \(ch1\.p1\): this call gives ch1\.p1 twice/u);

  // An unknown person, process, note or Event among others is left out and named; the passage keeps the rest.
  const written = write({ id: 'ch1' }, [
    { ...ok, tells: ['event.none', 'event.letters'], people: ['nobody', 'ada'], processes: ['ada.courage', 'ada.trust'], inspiredBy: ['note.none', 'note.idea'] },
    { text: 'Only a thought, with a stray Event.', tells: ['event.gone'], noLinkReason: 'A reflection by the narrator, not a scene.' },
  ])();
  const p1 = written.entries[0];
  assert.deepEqual([p1.tells, p1.people, p1.processes, p1.inspiredBy], [['event.letters'], ['ada'], ['ada.trust'], ['note.idea']]);
  assert.ok(written.successor.nodes.some((node) => node.id === 'ch1.p2'), 'a passage whose only Event is unknown is written with its reason');
  assertPassageGrounding(written.successor);
  assert.equal(written.leftOut.length, 5);
  assert.match(written.leftOut[0], /^passages\[0\] \(ch1\.p1\): tells names event\.none, which is not an Event of the model this graph is bound to \(aaaaaaaaaaaa\): left out\. Record it with life_events_record, then link the passage to it with life_narrative_edit/u);
  assert.match(written.leftOut[1], /people names nobody, which is not a referent .*: left out\. Record them with life_people_record/u);
  assert.match(written.leftOut[2], /processes names ada\.courage, which is not a process .*: left out\. Open it with life_values_record/u);
  assert.match(written.leftOut[3], /inspiredBy names note\.none, which is not a node of the graph: left out/u);
  assert.match(written.leftOut[4], /^passages\[1\] \(ch1\.p2\): tells names event\.gone/u);
  // A person may be named by the name the id was made from.
  const named = passageWriteSuccessor(graph(), { ...model, meaning_model: { ...model.meaning_model, referents: [...model.meaning_model.referents, { id: 'person.ada-byron', boundary: 'Ada Byron' }] } },
    input({ part: { id: 'ch1' }, passages: [{ ...ok, people: ['Ada Byron'] }] }), { graphHash: HASH });
  assert.deepEqual(named.entries[0].people, ['person.ada-byron']);
  // A graph with no document root, or with several, asks for the one to write into.
  const bare = { ...graph(), roots: [], nodes: [], edges: [] };
  assert.throws(() => passageWriteSuccessor(bare, model, input({ part: { id: 'ch1' }, passages: [ok] }), { graphHash: HASH }), /no document root to write into: give document \{id, title\}/u);
  const made = passageWriteSuccessor(bare, model, input({ document: { id: 'report', title: 'Market report', evidence: 'report' }, part: { id: 's1', kind: 'section' }, passages: [ok] }), { graphHash: HASH });
  assert.deepEqual(made.successor.roots, ['report']);
  assert.equal(made.successor.nodes.find((node) => node.id === 'report').text, '# Market report');
  assert.equal(made.successor.nodes.find((node) => node.id === 's1.p1').evidence_type, 'report', 'passages inherit the document\'s evidence type');
  // A passage is not a part.
  const one = passageWriteSuccessor(graph(), model, input({ part: { id: 'ch1' }, passages: [ok] }), { graphHash: HASH }).successor;
  assert.throws(() => passageWriteSuccessor(one, model, input({ part: { id: 'ch1.p1' }, passages: [ok] }), { graphHash: HASH }), /part ch1\.p1 is a passage, not a part/u);
  assert.throws(() => passageWriteSuccessor(one, model, input({ part: { id: 'ch1', within: 'other' }, passages: [ok] }), { graphHash: HASH }), /part ch1 lies in book, not other.*life_narrative_edit \(move\)/u);
});

test('a passage can attach a prior bounded observation and repeat that link without another revision', () => {
  const initial = world();
  const model = applyModelChange(initial, HASH, valuesChange(initial, { holder: 'writer', reason: 'Prior estimate.',
    values: [{ processId: 'ada.trust', points: [{ time: 1837, value: 1, lower: 0, upper: 2, tag: 'inferred', note: 'Still uncertain.' }] }] })).successor;
  const raw = input({ part: { id: 'ch1' }, passages: [
    { text: 'She goes.', tells: ['event.leaves'], changes: [{ process: 'ada.trust', after: 1 }] },
  ] });
  const plan = m => passageModelChange(m, raw, passageWriteSuccessor(graph(), m, raw, { graphHash: HASH }).entries);
  const first = plan(model);
  assert.deepEqual(first.leftOut, []);
  const after = applyModelChange(model, HASH, first.change).successor;
  assert.deepEqual(after.value_series, model.value_series);
  assert.deepEqual(after.meaning_model.events.find(e => e.id === 'event.leaves').process_ids, ['ada.trust']);
  assert.equal(plan(after).change, null);
});

test('what passages changed is one model change; what cannot be recorded is left out and named', () => {
  const model = world();
  const raw = input({ part: { id: 'ch1' }, passages: [
    { text: 'She reads what is left of the letters.', tells: ['event.letters'], changes: [{ process: 'ada.trust', before: 6, after: 3 }], concluded: [{ who: 'ada', text: 'What I love is taken if it is seen.' }] },
    { text: 'She goes.', tells: ['event.leaves'], changes: [{ process: 'ada.trust', after: 1, note: 'leaving costs her the last of it' }, { process: 'ada.trust', after: 11 }, { process: 'ada.courage', after: 4 }],
      concluded: [{ who: 'nobody', text: 'x' }, { who: 'ada', text: 'No one will follow.' }] },
    { text: 'Elsewhere.', noLinkReason: 'A reflection by the narrator, not a scene.', changes: [{ process: 'ada.trust', after: 5 }] },
  ] });
  const { entries } = passageWriteSuccessor(graph(), model, raw, { graphHash: HASH });
  const plan = passageModelChange(model, raw, entries);
  assert.deepEqual(plan.changed, [{ processId: 'ada.trust', eventId: 'event.letters' }, { processId: 'ada.trust', eventId: 'event.leaves' }]);
  const after = applyModelChange(model, HASH, plan.change).successor;
  assert.equal(after.revision.number, model.revision.number + 1, 'one revision for every change');
  // The values are the writer's own account, beside the one the model had.
  const trust = after.value_series.find((series) => series.process_id === 'ada.trust' && series.holder === 'writer');
  assert.deepEqual(trust.points.map((point) => [point.time, point.value]), [[1835, 6], [1836, 3], [1837, 1]]);
  // The Events told keep their text, interval and place; only the processes they name grow.
  const leaves = after.meaning_model.events.find((event) => event.id === 'event.leaves');
  const before = model.meaning_model.events.find((event) => event.id === 'event.leaves');
  assert.deepEqual({ ...leaves, process_ids: [] }, { ...before, process_ids: [] });
  assert.deepEqual(leaves.process_ids, ['ada.trust']);
  assert.deepEqual(after.meaning_model.event_relations, model.meaning_model.event_relations);
  assert.deepEqual(plan.notes.map((note) => [note.about, note.data.who]), [[[{ record: 'event:event.letters' }, { record: 'referent:ada' }], 'ada'], [[{ record: 'event:event.leaves' }, { record: 'referent:ada' }], 'ada']]);
  assert.equal(plan.leftOut.length, 4);
  assert.match(plan.leftOut[0], /^passages\[1\] \(ch1\.p2\) changes\[1\] \(ada\.trust\): left out: event\.leaves: 11 is outside the bounds of ada\.trust \(0 to 10\); give a value within them/u);
  assert.match(plan.leftOut[1], /changes\[2\] \(ada\.courage\): left out: event\.leaves: moves names ada\.courage, which is not a process of the model\. Open it first with life_values_record/u);
  assert.match(plan.leftOut[2], /concluded\[0\]: names nobody, which is not a referent of the model: left out/u);
  assert.match(plan.leftOut[3], /^passages\[2\] \(ch1\.p3\) changes\[0\] \(ada\.trust\): left out, since the passage tells no Event of the model/u);
  // Two passages that put one process at two values at one time: the later one is left out.
  const clash = input({ part: { id: 'ch1' }, passages: [{ text: 'a', tells: ['event.leaves'], changes: [{ process: 'ada.trust', after: 1 }] }, { text: 'b', tells: ['event.leaves'], changes: [{ process: 'ada.trust', after: 4 }] }] });
  const second = passageModelChange(model, clash, passageWriteSuccessor(graph(), model, clash, { graphHash: HASH }).entries);
  assert.equal(second.changed.length, 1);
  assert.match(second.leftOut[0], /^passages\[1\] \(ch1\.p2\) changes\[0\] \(ada\.trust\): left out: event\.leaves puts ada\.trust at 4 at 1837, and event\.leaves puts it at 1 then/u);
});

test('an initial value copied from a recorded value follows it when a passage tells that date again', () => {
  // Ada's trust was opened with 7 at 1815, the date nearest time 0; an Event that begins then is told with another value.
  const opened = world();
  const model = applyModelChange(opened, HASH, eventsChange(opened, { holder: 'test', events: [{ id: 'event.song', label: 'Her mother sings to her', start: 1815, end: 1816, people: [{ id: 'ada' }] }] }).change).successor;
  const told = (holder) => {
    const raw = input({ holder, part: { id: 'ch1' }, passages: [{ text: 'A song.', tells: ['event.song'], changes: [{ process: 'ada.trust', before: 8, after: 9 }] }] });
    const { change, leftOut } = passageModelChange(model, raw, passageWriteSuccessor(graph(), model, raw, { graphHash: HASH }).entries);
    assert.deepEqual(leftOut, []);
    return applyModelChange(model, HASH, change).successor.processes.find((process) => process.id === 'ada.trust').initial_value.value;
  };
  assert.deepEqual([told('test'), told('writer')], [8, 7], 'only where the holder of the value it was copied from records it again');
});

// A person written at a moment that no reading of theirs covers was written from an older state, or from none. The
// reply says so on that person's line and names the tool, so that "after the scene, go back into the model" has a place
// to start; a reading that covers the moment leaves the line as it was.
test('the reply says which of its people no reading covers at the moment written, and stops saying it once one does', () => {
  const model = world();
  const mm = model.meaning_model;
  const reading = (id, start, end) => {
    mm.events.push({ id: `event.ada.${id}`, boundary: `Ada, ${start} to ${end}`, description: 'A stretch of her life.', interval: { start, end }, participants: {}, process_ids: [],
      observation_process_ids: [], region: null, substrate: null, provenance: ['test'] });
    mm.event_relations.push({ id: `relation.ada.${id}`, kind: 'contains', source_event_id: 'event.ada.life', target_event_id: `event.ada.${id}`, uncertainty: { kind: 'unknown' }, provenance: ['test'] });
    mm.normalized_cuts.push({ id: `cut.ada.wants.${id}`, parent_event_id: `event.ada.${id}`, question: 'Which of her wants do Ada\'s choices serve?', unit: 'the choices she makes in this stretch',
      answers: [{ key: 'her_mother', weight: 0.6 }, { key: 'her_own_road', weight: 0.4 }], provenance: ['test'] });
  };
  const entries = [{ id: 'x', tells: [], people: ['ada'], worldTime: 1836 }];
  assert.equal(passageWorld(model, graph(), entries, {})[0], `ada at 1836: trust 2 since 1836${UNREAD}`, 'no reading at all');
  // A reading that ended before the moment: the line says when the latest one ends.
  reading('girlhood', 1820, 1830);
  assert.equal(passageWorld(model, graph(), entries, {})[0], 'ada at 1836: trust 2 since 1836; no reading of what they want, fear and feel covers this moment (the latest ends at 1830): life_series_record');
  // A reading of how she speaks covers the moment and says nothing of what she wants or fears: the line still asks.
  mm.events.push({ id: 'event.ada.speech.1836', boundary: 'How Ada speaks, 1834 to 1838', description: 'Short sentences.', interval: { start: 1834, end: 1838 }, participants: {}, process_ids: [],
    observation_process_ids: [], region: null, substrate: null, provenance: ['test'] });
  mm.event_relations.push({ id: 'relation.ada.speech', kind: 'contains', source_event_id: 'event.ada.life', target_event_id: 'event.ada.speech.1836', uncertainty: { kind: 'unknown' }, provenance: ['test'] });
  mm.normalized_cuts.push({ id: 'cut.ada.speech', parent_event_id: 'event.ada.speech.1836', question: 'In which register does Ada speak?', unit: 'the sentences she says in this stretch',
    answers: [{ key: 'plain', weight: 0.7 }, { key: 'formal', weight: 0.3 }], provenance: ['test'] });
  assert.equal(passageWorld(model, graph(), entries, {})[0], 'ada at 1836: trust 2 since 1836; no reading of what they want, fear and feel covers this moment (the latest ends at 1830): life_series_record');
  // A reading of her wants whose stretch holds the moment: nothing is said.
  reading('leaving', 1834, 1838);
  assert.equal(passageWorld(model, graph(), entries, {})[0], 'ada at 1836: trust 2 since 1836');
});

test('a long authored stretch with identical links invites a check without demanding extra records', () => {
  const opening = { tells: ['letter'], people: ['mother', 'ada'], processes: ['trust'], inspiredBy: ['author.1'] };
  const last = { ...opening, people: ['ada', 'mother'] };
  const entries = [opening, last];
  const before = structuredClone(entries);
  const scope = { author: true, words: 1200 };
  const [hint] = passagePointers(entries, scope);
  assert.match(hint, /same.*links/u);
  assert.match(hint, /inspiredBy/u);
  assert.deepEqual(entries, before);
  assert.deepEqual(passagePointers(entries), [], 'ordinary reports keep the existing behavior');
  assert.deepEqual(passagePointers(entries, { ...scope, words: 75 }), [], 'a short exchange can share one thought');
  assert.deepEqual(passagePointers([opening], scope), []);
  for (const key of ['tells', 'people', 'processes', 'inspiredBy']) {
    assert.deepEqual(passagePointers([opening, { ...last, [key]: ['other'] }], scope), [], key);
  }
  assert.deepEqual(passagePointers([{ id: 'a' }, { id: 'b' }], scope).length, 2, 'still identify passages without links');
});

test('the reply shows the world at the moment told: where its people stand, what nearby is untold, how far the text has run', () => {
  const model = world();
  // ada.trust: 7 at 1815, 6 at 1835, 2 at 1836; the mother has no value at all.
  const first = passageWriteSuccessor(graph(), model, input({ part: { id: 'ch1' }, passages: [
    { text: 'The fire took the letters.', tells: ['event.letters'], people: ['ada', 'mother'] },
    { text: 'A thought.', noLinkReason: 'A reflection by the narrator, not a scene.' },
  ] }), { graphHash: HASH, modelHash: HASH });
  const lines = passageWorld(model, first.successor, first.entries, { boundModelHash: HASH });
  assert.deepEqual(lines, [`ada at 1836: trust 2 since 1836${UNREAD}`, `mother at 1836: nothing recorded yet of where they stand${UNREAD}`, 'untold nearby: event.leaves (1836)']);
  // A moment before a recorded value: the value held then, and the one coming next.
  const early = passageWorld(model, first.successor, [{ id: 'x', tells: [], people: ['ada'], worldTime: 1830 }], {});
  assert.equal(early[0], `ada at 1830: trust 7 since 1815, 6 by 1835${UNREAD}`);
  // Once every Event nearby is told, nothing is listed; the text running on past the model is.
  const second = passageWriteSuccessor(first.successor, model, input({ part: { id: 'ch1' }, passages: [{ text: 'She left.', tells: ['event.leaves'] }, { text: 'The road.', tells: ['event.leaves'] }] }), { graphHash: HASH, modelHash: HASH });
  assert.deepEqual(passageWorld(model, second.successor, second.entries, { boundModelHash: HASH }), ['4 passages written since the model last changed']);
  assert.deepEqual(passageWorld(model, second.successor, second.entries, { boundModelHash: HASH, modelChanged: true }), [], 'not when this call changed the model');
  // Only a passage linked to nothing still asks.
  assert.deepEqual(passagePointers(first.entries), ['ch1.p2 tells no Event and names no one: what in the model does it show?']);
});

test('what is held throughout an Event stands in the reply at any time inside the Event, in the words of the short read of a moment', () => {
  const recorded = (model, holder, points) => applyModelChange(model, HASH, valuesChange(model, { holder, reason: 'What holds that year.', values: [{ processId: 'ada.trust', points }] })).successor;
  const throughout = (value) => ({ eventId: 'event.leaves', level: 'throughout', value, tag: 'sketch' });
  const line = (model, at, options = {}) => passageWorld(model, graph(), [{ id: 'x', tells: [], people: ['ada'], worldTime: at }], options)[0];
  // ada.trust: 6 at 1835, 2 at 1836; and 4 throughout the year in which she leaves home, 1836 to 1837.
  const model = recorded(world(), 'test', [throughout(4)]);
  assert.equal(line(model, 1836.5), `ada at 1836.5: trust 4 throughout She leaves home (1836 to 1837)${UNREAD}`);
  assert.equal(line(model, 1835.5), `ada at 1835.5: trust 6 since 1835, 2 by 1836${UNREAD}`, 'not before the Event');
  assert.equal(line(model, 1837), `ada at 1837: trust 2 since 1836${UNREAD}`, 'nor from its end');
  assert.match(momentRead(model, { at: 1836.5, states: [personStateAt(model, 'ada', 1836.5)] }).people[0].stands, /^trust 4 throughout She leaves home \(1836 to 1837\)/u);
  // A value dated inside the Event is the later word, and a holder's own account is theirs also when it is only a level.
  assert.equal(line(recorded(model, 'test', [{ time: 1836.4, value: 3, tag: 'sketch' }]), 1836.5), `ada at 1836.5: trust 3 since 1836.4${UNREAD}`);
  assert.equal(line(recorded(model, 'writer', [throughout(5)]), 1836.5, { holder: 'writer' }), `ada at 1836.5: trust 5 throughout She leaves home (1836 to 1837)${UNREAD}`);
});

// The first passages of a text wait for the review of areas in every mode (areas.mjs): answered here as a writer
// that looked at each area and does not follow it in this small world.
const reviewed = async (call, modelHash) => (await answerAreas(call, { modelHash })).modelHash;

async function connect(t) {
  const client = new Client({ name: 'passage-write-test', version: '1' });
  const env = { ...process.env, MEANING_MODEL_SURFACE: 'full', MEANING_MODEL_ADDONS: '' };
  delete env.LIFE_SIM_STATE_FILE; delete env.MEANING_MODEL_REPLIES; delete env.MEANING_MODEL_LEAN_RESULTS;
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [join(here, '..', 'src', 'server.ts')], env }));
  t.after(() => client.close());
  const call = async (name, args) => {
    const result = await client.callTool({ name, arguments: args });
    assert.ok(!result.isError, `${name}: ${JSON.stringify(result.content).slice(0, 800)}`);
    return result.structuredContent;
  };
  return { client, call };
}

test('through the real server: written, rendered in order, followed by life_revision_check, split and moved', async (t) => {
  const { client, call } = await connect(t);
  const seed = firstWrite().arguments;
  seed.model.meaning_model.events[0].interval = { start: 1800, end: 1860 };
  const registered = await call('life_model_register', seed);
  const people = await call('life_model_revise', { requestId: 'people', previousModelHash: registered.modelHash, change: peopleChange });
  const values = await call('life_values_record', { requestId: 'values', previousModelHash: people.modelHash, ...valuesInput });
  const recorded = await call('life_events_record', { requestId: 'events', previousModelHash: values.modelHash, ...eventsInput });
  const modelHash = await reviewed(call, recorded.modelHash);
  const definition = { ...graph(), source: { kind: 'model', model_hash: modelHash } };
  let graphHash = (await call('life_narrative_register', { requestId: 'graph', narrativeGraph: definition })).graphHash;

  // Five passages into a new chapter: the reply is short.
  const words = (n) => Array.from({ length: n }, (_, i) => `word${i}`).join(' ');
  const five = await client.callTool({ name: 'life_passage_write', arguments: { requestId: 'write-1', graphHash, holder: 'writer', part: { id: 'ch1', title: 'The Letters', kind: 'chapter' }, passages: [
    { text: 'The fire took the letters one by one.', tells: ['event.letters'], people: ['ada', 'mother'], inspiredBy: ['note.idea'] },
    { text: 'She did not cry.', tells: ['event.letters'], people: ['ada'] },
    { text: `She left before the light. ${words(80)}`, tells: ['event.leaves'], people: ['ada'] },
    { text: 'What is a letter that no one reads?', noLinkReason: 'A reflection by the narrator, not a scene of the world.' },
    { text: `The road was long. ${words(1_879)}`, tells: ['event.leaves'], processes: ['ada.trust'] },
  ] } });
  assert.ok(!five.isError, JSON.stringify(five.content).slice(0, 800));
  const reply = five.structuredContent;
  const size = JSON.stringify(reply).length;
  t.diagnostic(`reply for five passages: ${size} characters`);
  assert.ok(size < 2_500, `reply ${size} characters`);
  assert.deepEqual(reply.passages.map((passage) => passage.id), ['ch1.p1', 'ch1.p2', 'ch1.p3', 'ch1.p4', 'ch1.p5']);
  assert.deepEqual(reply.passages.map((passage) => passage.words), [8, 4, 85, 8, 1_883]);
  assert.deepEqual(reply.long, ['ch1.p5 is 1883 words, which is long: if more than one thing happens in it, split it (life_narrative_edit splits at blank lines).']);
  assert.deepEqual(reply.pointers, ['ch1.p4 tells no Event and names no one: what in the model does it show?']);
  t.diagnostic(`world: ${JSON.stringify(reply.world)}`);
  assert.deepEqual(reply.world, [`ada at 1837: trust 2 since 1836${UNREAD}`, `mother at 1836: nothing recorded yet of where they stand${UNREAD}`]);
  graphHash = reply.graphHash;

  // A second call appends to the same part; a part within it; after inserts.
  graphHash = (await call('life_passage_write', { requestId: 'write-2', graphHash, holder: 'writer', part: { id: 'ch1' }, passages: [{ id: 'ch1.end', text: 'The end of the chapter.', tells: ['event.leaves'] }] })).graphHash;
  graphHash = (await call('life_passage_write', { requestId: 'write-3', graphHash, holder: 'writer', part: { id: 'ch1.between', within: 'ch1', kind: 'scene' }, passages: [{ text: 'A scene inside.', tells: ['event.leaves'] }] })).graphHash;
  graphHash = (await call('life_passage_write', { requestId: 'write-4', graphHash, holder: 'writer', part: { id: 'ch1' }, passages: [{ id: 'ch1.after1', text: 'Inserted after the first.', tells: ['event.letters'], after: 'ch1.p1' }] })).graphHash;
  // The text is counted in stretches of 2,000 words, whatever parts it has (work-stretch.mjs), and each new stretch
  // waits for the model's checklist (checklist-hold.mjs) and for one area of the review looked at again (areas.mjs).
  // The reply to the first passages said so ahead of time, with how far the stretch had run: it began on a whole with
  // its parts and no division, so the next waits for a division.
  assert.equal(reply.stretch, 'The newest stretch of the text holds 1,988 of 2,000 words: passages that take it past that begin the next stretch. '
    + 'The next stretch of the text waits for two things: (1) a division (a carve with its parts followed over time, or a person given the least a life needs): this stretch began without one, and the model still asks where it can be divided; '
    + '(2) one area of the review looked at again and answered with life_breadth_record (next: Your own thinking, where it can be read back, candidate "area:thinking").');
  // The three calls after it filled the stretch: 2,000 words. A new chapter is no part of the measure: its passages
  // are refused because they take the text past the stretch, while nothing has been added to the model since it began.
  const waits = await client.callTool({ name: 'life_passage_write', arguments: { requestId: 'write-early', graphHash, holder: 'writer', part: { id: 'ch2', title: 'Away' }, passages: [{ text: 'Chapter two begins.', tells: ['event.leaves'] }] } });
  assert.ok(waits.isError && /^These passages begin a new stretch of the text \(the newest holds 2,000 words; a stretch is 2,000, whatever parts the text has\), and it waits for two things, and begins when it has both\. First, the model: the stretch before this one began without dividing anything, and the model still asks where it can be divided\. This one begins with a division\./u.test(waits.content[0].text), JSON.stringify(waits.content).slice(0, 400));
  assert.match(waits.content[0].text, /keepWhole, not_modeled\) settles its question and does not let the text go on\..*The questions now: Deepen check: .* Second, one area of the review: since the newest stretch of the text began, no area has been looked at again\. .*Then send the passages again\.$/su);
  // The same passages in the chapter that is open are refused as well: the wait is on the words, not on the chapter.
  const inside = await client.callTool({ name: 'life_passage_write', arguments: { requestId: 'write-inside', graphHash, holder: 'writer', part: { id: 'ch1' }, passages: [{ text: 'Chapter one goes on.', tells: ['event.leaves'] }] } });
  assert.ok(inside.isError && /^These passages begin a new stretch of the text \(the newest holds 2,000 words/u.test(inside.content[0].text), JSON.stringify(inside.content).slice(0, 400));
  // One call writes 3,000 words at most, so no call passes a stretch by its size.
  const large = await client.callTool({ name: 'life_passage_write', arguments: { requestId: 'write-large', graphHash, holder: 'writer', part: { id: 'ch2', title: 'Away' }, passages: [{ text: words(3_001), tells: ['event.leaves'] }] } });
  assert.ok(large.isError && /^These passages hold 3,001 words, and one call writes 3,000 at most: send the first of them now and the rest in a call of their own\. /u.test(large.content[0].text), JSON.stringify(large.content).slice(0, 400));
  // A division, and one area looked at again, let the text go on.
  const divided = await dividedFurther(call, modelHash, 'parish');
  const further = (await call('life_breadth_record', { requestId: 'area-again', previousModelHash: divided, holder: 'test', tag: 'sketch', candidate: 'area:world', answer: 'not_modeled',
    concept: { label: 'The world beneath: looked at again' }, reason: 'Looked at again after the first stretch: nothing in this small world depends on anything yet.' })).modelHash;
  // An earlier revision goes to the newest head.
  const advanced = await call('life_passage_write', { requestId: 'write-5', graphHash: reply.graphHash, holder: 'writer', part: { id: 'ch2', title: 'Away' }, passages: [{ text: 'Chapter two begins.', tells: ['event.leaves'] }] });
  assert.equal(advanced.advancedFrom, reply.graphHash);
  graphHash = advanced.graphHash;
  const rendered = await call('life_narrative_render', { graphHash });
  const sequence = rendered.sequence.filter((id) => id !== 'book');
  assert.deepEqual(sequence, ['ch1', 'ch1.p1', 'ch1.after1', 'ch1.p2', 'ch1.p3', 'ch1.p4', 'ch1.p5', 'ch1.end', 'ch1.between.p1', 'ch2', 'ch2.p1'], 'a titled part renders before its passages; an untitled one renders nothing of its own');
  assert.ok(rendered.text.startsWith('# The Letters\n\n## The Letters\n\nThe fire took the letters one by one.\n\nInserted after the first.'), rendered.text.slice(0, 160));
  assert.ok(rendered.text.includes('\n\n## Away\n\nChapter two begins.'), 'each part\'s title is a heading before its passages');

  // A refusal through the server names the entry.
  const refused = await client.callTool({ name: 'life_passage_write', arguments: { requestId: 'write-bad', graphHash, holder: 'writer', part: { id: 'ch1' }, passages: [{ text: 'x', tells: ['event.none'] }] } });
  assert.equal(refused.isError, true);
  assert.match(JSON.stringify(refused.content), /tells names event\.none, which is not an Event of the model this graph is bound to/u);

  // life_revision_check names a passage whose Event changed.
  const revised = await call('life_events_record', { requestId: 'events-2', previousModelHash: further, holder: 'test',
    events: [{ id: 'event.letters', label: 'Her mother burns every letter she wrote', start: 1835, end: 1836 }] });
  graphHash = (await call('life_narrative_rebind', { requestId: 'rebind', graphHash, modelHash: revised.modelHash })).graphHash;
  const check = await call('life_revision_check', { graphHash, fromModelHash: further });
  const named = check.passages.map((passage) => passage.nodeId);
  for (const passageId of ['ch1.p1', 'ch1.p2', 'ch1.after1']) assert.ok(named.includes(passageId), `${passageId} in ${JSON.stringify(named)}`);
  assert.ok(!named.includes('ch1.p3'), 'a passage telling another Event is not named');

  // life_narrative_edit: a split at a blank line, then a move into the other chapter.
  graphHash = (await call('life_passage_write', { requestId: 'write-6', graphHash, holder: 'writer', part: { id: 'ch2' }, passages: [{ id: 'ch2.two', text: 'First half.\n\nSecond half.', tells: ['event.leaves'] }] })).graphHash;
  const split = await call('life_narrative_edit', { requestId: 'edit-split', graphHash, reason: 'Two things happen.', author: 'writer', operations: [
    { kind: 'split', nodeId: 'ch2.two', parts: [{ id: 'ch2.two.a', text: 'First half.', renders: ['event.leaves'] }, { id: 'ch2.two.b', text: 'Second half.', renders: ['event.leaves'] }] }] });
  const moved = await call('life_narrative_edit', { requestId: 'edit-move', graphHash: split.graphHash, reason: 'It belongs first.', author: 'writer', operations: [
    { kind: 'move', nodeId: 'ch1.end', parentNodeId: 'ch2', index: 0 }] });
  const after = await call('life_narrative_render', { graphHash: moved.graphHash });
  assert.deepEqual(after.sequence.filter((id) => id !== 'book').slice(-4), ['ch1.end', 'ch2.p1', 'ch2.two.a', 'ch2.two.b']);
  // A passage written after the move goes to the end of the renumbered part.
  const appended = await call('life_passage_write', { requestId: 'write-7', graphHash: moved.graphHash, holder: 'writer', part: { id: 'ch2' }, passages: [{ text: 'The last word.', tells: ['event.leaves'] }] });
  const last = await call('life_narrative_render', { graphHash: appended.graphHash });
  assert.equal(last.sequence.at(-1), appended.passages[0].id);
});

test('through the real server: a passage carries what it changed and what someone concluded, in one call', async (t) => {
  const { client, call } = await connect(t);
  const seed = firstWrite().arguments;
  seed.model.meaning_model.events[0].interval = { start: 1800, end: 1860 };
  const registered = await call('life_model_register', seed);
  const people = await call('life_model_revise', { requestId: 'people', previousModelHash: registered.modelHash, change: peopleChange });
  const values = await call('life_values_record', { requestId: 'values', previousModelHash: people.modelHash, ...valuesInput });
  const recorded = await call('life_events_record', { requestId: 'events', previousModelHash: values.modelHash, holder: 'test', events: [...eventsInput.events,
    { id: 'event.fever', label: 'A fever in the village', start: 1836.2, end: 1836.5 }, { id: 'event.wedding', label: 'Her cousin marries', start: 1837.5, end: 1837.6 }] });
  const modelHash = await reviewed(call, recorded.modelHash);
  let graphHash = (await call('life_narrative_register', { requestId: 'graph', narrativeGraph: { ...graph(), source: { kind: 'model', model_hash: modelHash } } })).graphHash;
  const revisionOf = async (hash) => (await call('life_narrative_query', { graphHash: hash, mode: 'skeleton', accessScopes: ['author'] })).graph.revision.number;
  const before = await revisionOf(graphHash);

  const args = { requestId: 'beat', graphHash, holder: 'writer', part: { id: 'ch1', title: 'The Letters', kind: 'chapter' }, passages: [
    { text: 'She finds the grate full of ash and the ribbon that tied them.', tells: ['event.letters'], people: ['ada', 'mother'],
      changes: [{ process: 'ada.trust', before: 6, after: 3 }], concluded: [{ who: 'ada', text: 'What I love is taken if it is seen.' }] },
    { text: 'She says nothing at supper.', tells: ['event.letters'], people: ['ada'] },
    { text: 'At dawn she takes the coach.', tells: ['event.leaves'], people: ['ada', 'nobody'], processes: ['ada.courage'], changes: [{ process: 'ada.trust', after: 2 }] },
    { text: 'The coach is cold.', tells: ['event.none', 'event.leaves'], changes: [{ process: 'ada.trust', after: 11 }] },
    { text: 'What is a letter no one reads?', noLinkReason: 'A reflection by the narrator, not a scene of the world.' },
  ] };
  const result = await client.callTool({ name: 'life_passage_write', arguments: args });
  assert.ok(!result.isError, JSON.stringify(result.content).slice(0, 800));
  const reply = result.structuredContent;
  const size = JSON.stringify(reply).length;
  t.diagnostic(`reply for five passages with changes: ${size} characters: ${JSON.stringify(reply)}`);
  assert.ok(size < 2_500, `reply ${size} characters`);
  assert.match(reply.modelHash, /^[a-f0-9]{64}$/u);
  assert.notEqual(reply.modelHash, modelHash);
  assert.deepEqual(reply.recorded, { changes: 2, conclusions: 1 });
  assert.deepEqual(reply.passages.map((passage) => passage.id), ['ch1.p1', 'ch1.p2', 'ch1.p3', 'ch1.p4', 'ch1.p5'], 'every passage is written');
  assert.equal(reply.leftOut.length, 4, JSON.stringify(reply.leftOut));
  assert.ok(reply.leftOut.some((line) => /^passages\[2\] \(ch1\.p3\): people names nobody/u.test(line)));
  assert.ok(reply.leftOut.some((line) => /^passages\[2\] \(ch1\.p3\): processes names ada\.courage/u.test(line)));
  assert.ok(reply.leftOut.some((line) => /^passages\[3\] \(ch1\.p4\): tells names event\.none/u.test(line)));
  assert.ok(reply.leftOut.some((line) => /^passages\[3\] \(ch1\.p4\) changes\[0\] \(ada\.trust\): left out: event\.leaves: 11 is outside the bounds of ada\.trust/u.test(line)));
  assert.deepEqual(reply.pointers, ['ch1.p5 tells no Event and names no one: what in the model does it show?'], 'only a passage linked to nothing asks');

  // One model revision, then the graph bound to it, the note, and the passages: three graph revisions.
  const model = (await call('life_model_inspect', { modelHash: reply.modelHash, includeDefinition: true })).model;
  assert.equal(model.revision.number, (await call('life_model_inspect', { modelHash, includeDefinition: true })).model.revision.number + 1);
  assert.equal(await revisionOf(reply.graphHash), before + 3);
  const view = await call('life_narrative_query', { graphHash: reply.graphHash, mode: 'full', includeContent: true, accessScopes: ['author'] });
  assert.equal(view.graph.source.model_hash, reply.modelHash, 'the graph is bound to the new revision');
  const note = view.nodes.find((node) => /^note\.event\.letters\.concluded\./u.test(node.id));
  assert.ok(note, 'the conclusion is a note');
  assert.match(note.text, /What I love is taken if it is seen/u);
  t.diagnostic(`world: ${JSON.stringify(reply.world)}`);
  assert.equal(reply.world[0], `ada at 1837: trust 2 since 1837${UNREAD}`);
  assert.equal(reply.world[1], `mother at 1836: nothing recorded yet of where they stand${UNREAD}`);
  assert.ok(reply.world.includes('untold nearby: event.fever (1836.2)'), JSON.stringify(reply.world));
  assert.ok(reply.world.includes('untold just ahead: event.wedding (1837.5)'), JSON.stringify(reply.world));

  // The check finds no Event rewritten, retimed or moved: only numbers changed, and the passages that tell those Events.
  const check = await call('life_revision_check', { graphHash: reply.graphHash, fromModelHash: modelHash, toModelHash: reply.modelHash, accessScopes: ['author'] });
  t.diagnostic(`revision check: ${JSON.stringify({ changed: check.changed, passages: check.passages?.map((passage) => passage.nodeId) })}`);
  for (const kind of ['rewritten', 'retimed', 'relocated', 'removedEvents']) assert.deepEqual(check.changed[kind] ?? [], [], kind);
  const telling = new Set(['ch1.p1', 'ch1.p2', 'ch1.p3', 'ch1.p4']);
  for (const passage of check.passages ?? []) assert.ok(telling.has(passage.nodeId), `${passage.nodeId} tells an Event whose numbers changed`);

  // The same call again repeats nothing.
  const again = await call('life_passage_write', args);
  assert.deepEqual([again.graphHash, again.modelHash], [reply.graphHash, reply.modelHash]);

  // Writing on without changing the model: the reply says how far the text has run.
  const on = await call('life_passage_write', { requestId: 'on', graphHash: reply.graphHash, holder: 'writer', part: { id: 'ch1' }, passages: [
    { text: 'The fever reaches the inn.', tells: ['event.fever'], people: ['ada'] }, { text: 'She keeps to her room.', tells: ['event.fever'], people: ['ada'] }] });
  t.diagnostic(`world: ${JSON.stringify(on.world)}`);
  assert.equal(on.modelHash, reply.modelHash, 'the model did not change, and the reply still names it');
  assert.equal(on.recorded, undefined);
  assert.equal(on.world.at(-1), '7 passages written since the model last changed');
  assert.ok(!on.world.some((line) => line.includes('event.fever')), 'an Event told is no longer untold');
});

test('through the real server: a change by the holder who recorded the value replaces it', async (t) => {
  const { client, call } = await connect(t);
  const seed = firstWrite().arguments;
  seed.model.meaning_model.events[0].interval = { start: 1800, end: 1860 };
  const registered = await call('life_model_register', seed);
  const people = await call('life_model_revise', { requestId: 'people', previousModelHash: registered.modelHash, change: peopleChange });
  const values = await call('life_values_record', { requestId: 'values', previousModelHash: people.modelHash, ...valuesInput, holder: 'writer' });
  const modelHash = await reviewed(call, (await call('life_events_record', { requestId: 'events', previousModelHash: values.modelHash, ...eventsInput, holder: 'writer' })).modelHash);
  const graphHash = (await call('life_narrative_register', { requestId: 'graph', narrativeGraph: { ...graph(), source: { kind: 'model', model_hash: modelHash } } })).graphHash;
  const reply = await call('life_passage_write', { requestId: 'beat', graphHash, holder: 'writer', part: { id: 'ch1' }, passages: [
    { text: 'She reads what is left.', tells: ['event.letters'], people: ['ada'], changes: [{ process: 'ada.trust', before: 6, after: 3 }], concluded: [{ who: 'ada', text: 'What I love is taken if it is seen.' }] }] });
  const model = (await call('life_model_inspect', { modelHash: reply.modelHash, includeDefinition: true })).model;
  const series = model.value_series.filter((item) => item.process_id === 'ada.trust');
  assert.equal(series.length, 1, 'one holder, one series');
  assert.deepEqual(series[0].points.map((point) => [point.time, point.value]), [[1815, 7], [1835, 6], [1836, 3]]);
  assert.equal(reply.world[0], `ada at 1836: trust 3 since 1836${UNREAD}`);
  const check = await call('life_revision_check', { graphHash: reply.graphHash, fromModelHash: modelHash, toModelHash: reply.modelHash, accessScopes: ['author'] });
  for (const kind of ['rewritten', 'retimed', 'relocated', 'removedEvents']) assert.deepEqual(check.changed[kind] ?? [], [], kind);
  // The note is under the default scope author: an edit sees the whole graph with it, and not without.
  const edit = await client.callTool({ name: 'life_narrative_edit', arguments: { requestId: 'edit', graphHash: reply.graphHash, reason: 'Relink.', author: 'writer',
    operations: [{ kind: 'replace_text', nodeId: 'ch1.p1', expectedText: 'She reads what is left.', text: 'She reads what is left of them.', renders: ['event.letters'] }] } });
  assert.equal(edit.isError, true);
  assert.match(JSON.stringify(edit.content), /incomplete scoped view/u);
  await call('life_narrative_edit', { requestId: 'edit', graphHash: reply.graphHash, reason: 'Relink.', author: 'writer', accessScopes: ['author'],
    operations: [{ kind: 'replace_text', nodeId: 'ch1.p1', expectedText: 'She reads what is left.', text: 'She reads what is left of them.', renders: ['event.letters'] }] });
});

test('through the real server: a passage goes to the model as it now stands, and what it changes builds on what was recorded since', async (t) => {
  const { call } = await connect(t);
  const seed = firstWrite().arguments;
  seed.model.meaning_model.events[0].interval = { start: 1800, end: 1860 };
  const registered = await call('life_model_register', seed);
  const people = await call('life_model_revise', { requestId: 'people', previousModelHash: registered.modelHash, change: peopleChange });
  const values = await call('life_values_record', { requestId: 'values', previousModelHash: people.modelHash, ...valuesInput, holder: 'writer' });
  const bound = await reviewed(call, (await call('life_events_record', { requestId: 'events', previousModelHash: values.modelHash, ...eventsInput, holder: 'writer' })).modelHash);
  const graphHash = (await call('life_narrative_register', { requestId: 'graph', narrativeGraph: { ...graph(), source: { kind: 'model', model_hash: bound } } })).graphHash;

  // The model moves on and the graph does not: an Event and a value recorded with no graph given.
  const later = await call('life_events_record', { requestId: 'events-2', previousModelHash: bound, holder: 'writer',
    events: [{ id: 'event.returns', label: 'She comes back for the box', start: 1838, end: 1839, people: [{ id: 'ada' }] }] });
  const newest = (await call('life_values_record', { requestId: 'values-2', previousModelHash: later.modelHash, holder: 'writer', reason: 'A later guess.',
    values: [{ processId: 'ada.trust', points: [{ time: 1850, value: 4, tag: 'sketch' }] }] })).modelHash;

  // A passage tells the Event recorded since: it is written, and the graph is bound to the newest revision first.
  const first = { requestId: 'told', graphHash, holder: 'writer', part: { id: 'ch1', title: 'The Box' }, passages: [{ text: 'The box was where she had left it.', tells: ['event.returns'], people: ['ada'] }] };
  const told = await call('life_passage_write', first);
  assert.equal(told.modelHash, newest, 'the reply names the model the graph is now bound to');
  assert.match(told.rebound, /behind its model; it is now bound to the newest revision/u);
  assert.ok(told.rebound.includes(bound), 'and the revision it was bound to, for life_revision_check');
  assert.equal(told.leftOut, undefined, `nothing is left out: ${JSON.stringify(told.leftOut)}`);
  const view = await call('life_narrative_query', { graphHash: told.graphHash, mode: 'full', includeContent: true, accessScopes: ['author'] });
  assert.equal(view.graph.source.model_hash, newest);
  assert.ok(view.edges.some((edge) => edge.id === 'ch1.p1.tells.0' && edge.target.anchor_id === 'event.returns'));
  const toldAgain = await call('life_passage_write', first);
  assert.deepEqual([toldAgain.graphHash, toldAgain.modelHash], [told.graphHash, told.modelHash], 'a retry repeats nothing');

  // The model moves on again; a passage that changes it builds on that, and starts no second line of the model.
  const moved = (await call('life_values_record', { requestId: 'values-3', previousModelHash: newest, holder: 'writer', reason: 'Another guess.',
    values: [{ processId: 'ada.trust', points: [{ time: 1855, value: 5, tag: 'sketch' }] }] })).modelHash;
  const second = { requestId: 'beat', graphHash: told.graphHash, holder: 'writer', part: { id: 'ch1' }, passages: [
    { text: 'She took it and did not look back.', tells: ['event.returns'], people: ['ada'], changes: [{ process: 'ada.trust', before: 2, after: 1 }] }] };
  const beat = await call('life_passage_write', second);
  assert.deepEqual(beat.recorded, { changes: 1 });
  assert.match(beat.rebound, /it is now bound to the revision these passages made/u);
  const model = (await call('life_model_inspect', { modelHash: beat.modelHash, includeDefinition: true })).model;
  assert.equal(model.revision.previous_model_hash, moved, 'the change is a revision of the newest model, not of the one the graph was bound to');
  const points = model.value_series.filter((item) => item.process_id === 'ada.trust').flatMap((item) => item.points.map((point) => `${point.time}:${point.value}`));
  for (const point of ['1839:1', '1850:4', '1855:5']) assert.ok(points.includes(point), `${point} is held: ${points.join(' ')}`);
  const beatAgain = await call('life_passage_write', second);
  assert.deepEqual([beatAgain.graphHash, beatAgain.modelHash], [beat.graphHash, beat.modelHash], 'a retry repeats nothing');

  // Nothing recorded since: the reply still names the model, the hash the next model write builds on.
  const plain = await call('life_passage_write', { requestId: 'plain', graphHash: beat.graphHash, holder: 'writer', part: { id: 'ch1' }, passages: [{ text: 'The road was empty.', tells: ['event.returns'] }] });
  assert.equal(plain.modelHash, beat.modelHash);
  assert.equal(plain.rebound, undefined);
});

test('through the real server: the files come from the graph, so the text is sent once; a file changed by hand is left as it is', async (t) => {
  const { mkdtemp, readFile, readdir, rm, writeFile } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { call } = await connect(t);
  const folder = join(await mkdtemp(join(tmpdir(), 'passage-save-')), 'book');
  t.after(() => rm(dirname(folder), { recursive: true, force: true }));
  const seed = firstWrite().arguments;
  seed.model.meaning_model.events[0].interval = { start: 1800, end: 1860 };
  const registered = await call('life_model_register', seed);
  const people = await call('life_model_revise', { requestId: 'people', previousModelHash: registered.modelHash, change: peopleChange });
  const values = await call('life_values_record', { requestId: 'values', previousModelHash: people.modelHash, ...valuesInput, holder: 'writer' });
  const modelHash = await reviewed(call, (await call('life_events_record', { requestId: 'events', previousModelHash: values.modelHash, ...eventsInput, holder: 'writer' })).modelHash);

  // Two chapters, each written with saveTo: the folder is made, and holds the whole and one file for each chapter.
  const one = await call('life_passage_write', { requestId: 'one', modelHash, document: { id: 'book', title: 'The Letters' }, holder: 'writer', saveTo: folder,
    part: { id: 'ch1', title: 'The Fire', kind: 'chapter' }, passages: [{ text: 'The fire took the letters one by one.', tells: ['event.letters'] }, { text: 'She did not cry.', tells: ['event.letters'] }] });
  assert.deepEqual(one.saved, { files: `2 in ${folder}` });
  // A new chapter waits for the model to be taken further since the last one was opened (checklist-hold.mjs).
  const parish = await dividedFurther(call, modelHash, 'parish');
  const two = await call('life_passage_write', { requestId: 'two', graphHash: one.graphHash, holder: 'writer', saveTo: folder,
    part: { id: 'ch2', title: 'Away', kind: 'chapter' }, passages: [{ text: 'She left by the kitchen door.', tells: ['event.leaves'] }] });
  assert.deepEqual(two.saved, { files: `3 in ${folder}` });
  assert.deepEqual((await readdir(folder)).sort(), ['01-the-fire.md', '02-away.md', 'life-narrative-save.json', 'the-letters.md']);
  assert.equal(await readFile(join(folder, '01-the-fire.md'), 'utf8'), '## The Fire\n\nThe fire took the letters one by one.\n\nShe did not cry.\n');
  assert.equal(await readFile(join(folder, 'the-letters.md'), 'utf8'),
    '# The Letters\n\n## The Fire\n\nThe fire took the letters one by one.\n\nShe did not cry.\n\n## Away\n\nShe left by the kitchen door.\n');

  // A file someone edits by hand is not overwritten; the others follow the graph.
  await writeFile(join(folder, '02-away.md'), '## Away\n\nShe left by the front door, as I would have it.\n');
  const edited = await call('life_narrative_edit', { requestId: 'edit', graphHash: two.graphHash, reason: 'A better verb.', author: 'writer',
    operations: [{ kind: 'replace_text', nodeId: 'ch1.p2', expectedText: 'She did not cry.', text: 'She did not weep.', renders: ['event.letters'] }] });
  const saved = await call('life_narrative_save', { graphHash: edited.graphHash, folder });
  assert.match(saved.kept[0], /^02-away\.md was changed since it was saved: left as it is/u);
  assert.equal(saved.saved.length, 2);
  assert.equal(await readFile(join(folder, '01-the-fire.md'), 'utf8'), '## The Fire\n\nThe fire took the letters one by one.\n\nShe did not weep.\n');
  assert.match(await readFile(join(folder, '02-away.md'), 'utf8'), /as I would have it/u);

  // A chapter put in front renumbers the files: the old ones this tool wrote go, the hand-edited one stays.
  await dividedFurther(call, parish, 'town');
  const front = await call('life_passage_write', { requestId: 'front', graphHash: edited.graphHash, holder: 'writer', part: { id: 'ch0', title: 'Before', kind: 'chapter' },
    passages: [{ text: 'There had been a time before the letters.', noLinkReason: 'A reflection that tells no single Event.' }] });
  const moved = await call('life_narrative_edit', { requestId: 'move', graphHash: front.graphHash, reason: 'It comes first.', author: 'writer',
    operations: [{ kind: 'move', nodeId: 'ch0', parentNodeId: 'book', index: 0 }] });
  const again = await call('life_narrative_save', { graphHash: moved.graphHash, folder });
  assert.deepEqual(again.removed, ['01-the-fire.md']);
  const names = (await readdir(folder)).sort();
  assert.deepEqual(names, ['01-before.md', '02-away.md', '02-the-fire.md', '03-away.md', 'life-narrative-save.json', 'the-letters.md']);
  assert.match(again.kept.join('\n'), /02-away\.md belongs to no part now and was changed since it was saved: left as it is/u);
});

// The same small world stored by a service of this process, its review of areas answered.
async function storedWorld(t, options) {
  const { LifeSimulationService } = await import('../src/service.mjs');
  const service = new LifeSimulationService(options);
  t.after(() => service.close());
  await service.initialize();
  const seed = firstWrite().arguments.model;
  seed.meaning_model.events[0].interval = { start: 1800, end: 1860 };
  let { modelHash } = await service.registerModel({ requestId: 'seed', model: seed });
  for (const [index, change] of [() => peopleChange, (model) => valuesChange(model, valuesInput), (model) => eventsChange(model, eventsInput).change].entries()) {
    const { model } = await service.inspectModel({ modelHash, includeDefinition: true });
    const { successor } = applyModelChange(model, modelHash, change(model));
    modelHash = (await service.reviseModel({ requestId: `revision-${index}`, previousModelHash: modelHash, model: successor })).modelHash;
  }
  return { service, modelHash: await reviewedIn(service, modelHash) };
}

test('a refused first passage leaves no empty document behind, unless the refusal names it to record something against', async (t) => {
  const { writePassages } = await import('../src/passage-write.mjs');
  const { service, modelHash } = await storedWorld(t);
  const stored = async () => (await service.listNarrativeRevisions()).revisions.map((revision) => revision.graph_hash);
  const book = { modelHash, document: { id: 'book', title: 'The Letters' }, holder: 'writer' };
  const first = (requestId, passage, options) => writePassages(service, { requestId, ...book, part: { id: 'ch1', title: 'The Fire' }, passages: [{ text: 'The fire took the letters.', tells: ['event.letters'], ...passage }] }, options);
  await assert.rejects(first('first', { text: 'word '.repeat(3_001) }), /one call writes 3,000 at most/u);
  const unknown = await first('first', { tells: ['event.returns'] }).catch((error) => error.message);
  assert.deepEqual(await stored(), []);
  // There is no graph to rebind: the call itself names the model.
  assert.match(unknown, /tells names event\.returns, which is not an Event .*; if you recorded it since, give the modelHash of that revision and write again, or give noLinkReason\.$/u);
  // The same request, put right, is written: into the graph that a document started without text has.
  const written = await first('first');
  const started = await writePassages(service, { requestId: 'start', ...book });
  assert.equal(service.narrativeRevisionReceipt('first').previousGraphHash, started.graphHash);
  assert.deepEqual(await stored(), [started.graphHash, written.graphHash]);
  assert.equal((await first('first')).graphHash, written.graphHash);
  // The author is recorded against the graph that the refusal names: there the document is started.
  const essay = () => writePassages(service, { requestId: 'essay', ...book, document: { id: 'essay', title: 'How it was made' }, part: { id: 's1' }, passages: [{ text: 'The fire came first.', tells: ['event.letters'] }] }, { authorOf: () => null });
  const refused = await essay().catch((error) => error.message);
  const [, named] = /^No one is recorded as the author of essay.* graphHash ([a-f0-9]{64})/u.exec(refused);
  assert.deepEqual(await stored(), [started.graphHash, written.graphHash, named]);
  assert.equal(await essay().catch((error) => error.message), refused);
});

test('two texts saved into one folder keep their own files, and an earlier call sent again does not put the older text back', async (t) => {
  const { mkdtemp, readFile, readdir, rm, writeFile } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { writePassages } = await import('../src/passage-write.mjs');
  const { editNarrativeGraph } = await import('../src/narrative-editing.mjs');
  const { saveNarrative } = await import('../src/narrative-save.mjs');
  const { service, modelHash } = await storedWorld(t);
  const folder = await mkdtemp(join(tmpdir(), 'passage-save-two-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const names = async () => (await readdir(folder)).filter((name) => name.endsWith('.md')).sort();
  const write = (extra) => writePassages(service, { holder: 'writer', saveTo: folder, ...extra });

  const first = { requestId: 'book-1', modelHash, document: { id: 'book', title: 'The Letters' }, part: { id: 'ch1', title: 'The Fire' }, passages: [{ text: 'The fire took the letters.', tells: ['event.letters'] }] };
  const one = await write(first);
  const two = await write({ requestId: 'book-2', graphHash: one.graphHash, part: { id: 'ch2', title: 'Away' }, passages: [{ text: 'She left by the kitchen door.', tells: ['event.leaves'] }] });
  assert.deepEqual(await names(), ['01-the-fire.md', '02-away.md', 'the-letters.md']);

  // Another text, in a graph of its own: the parts of the book are neither gone nor renumbered, and a part of the same
  // name takes the next free one, at every later save too.
  const essay = await write({ requestId: 'essay', modelHash, document: { id: 'essay', title: 'How it was made' }, part: { id: 's1', title: 'The Fire' }, passages: [{ text: 'The fire came first.', noLinkReason: 'An account of the work, which tells no Event.' }] });
  const all = ['01-the-fire-2.md', '01-the-fire.md', '02-away.md', 'how-it-was-made.md', 'the-letters.md'];
  assert.deepEqual(await names(), all);
  assert.deepEqual(essay.saved, { files: `2 in ${folder}` });
  assert.match(await readFile(join(folder, '01-the-fire.md'), 'utf8'), /The fire took the letters\./u);
  assert.deepEqual((await saveNarrative(service, { graphHash: essay.graphHash, folder })).saved, ['how-it-was-made.md (4 words, unchanged)', '01-the-fire-2.md (4 words, unchanged)']);

  // The first call sent again returns its receipt; the text has gone on since, and the files hold the text as it is now.
  const again = await write(first);
  assert.equal(again.graphHash, one.graphHash);
  assert.deepEqual(await names(), all);
  assert.match(await readFile(join(folder, 'the-letters.md'), 'utf8'), /She left by the kitchen door\./u);

  // A record of an earlier version names no document: a part renumbered since still takes its old file with it, and the reply says so.
  const path = join(folder, 'life-narrative-save.json');
  const record = JSON.parse(await readFile(path, 'utf8'));
  for (const file of ['01-the-fire.md', '02-away.md', 'the-letters.md']) delete record.files[file].documentId;
  await writeFile(path, JSON.stringify(record));
  const moved = await editNarrativeGraph(service, { requestId: 'move', graphHash: two.graphHash, accessScopes: ['author'], reason: 'It comes first.', author: 'writer', operations: [{ kind: 'move', nodeId: 'ch2', parentNodeId: 'book', index: 0 }] });
  const three = await write({ requestId: 'book-3', graphHash: moved.graphHash, part: { id: 'ch1' }, passages: [{ text: 'She did not cry.', tells: ['event.letters'] }] });
  assert.deepEqual(three.saved, { files: `3 in ${folder}`, removed: ['01-the-fire.md', '02-away.md'] });
  const last = ['01-away.md', '01-the-fire-2.md', '02-the-fire.md', 'how-it-was-made.md', 'the-letters.md'];
  assert.deepEqual(await names(), last);

  // With two lines of the text after that first call there is no newest one: the files are left alone, and the reply says so.
  await editNarrativeGraph(service, { requestId: 'other-line', graphHash: two.graphHash, accessScopes: ['author'], reason: 'Another line.', author: 'writer', operations: [{ kind: 'move', nodeId: 'ch2', parentNodeId: 'book', index: 0 }] });
  const between = await write(first);
  assert.equal(between.graphHash, one.graphHash);
  assert.match(between.failures[0].message, /has branched after/u);
  assert.deepEqual(await names(), last);
});

test('a folder reached through a link is saved into like any other; a file, or a link that leads nowhere, is refused', async (t) => {
  const { mkdir, mkdtemp, readdir, rm, symlink, writeFile } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { saveNarrative } = await import('../src/narrative-save.mjs');
  const root = await mkdtemp(join(tmpdir(), 'passage-save-link-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, 'real'));
  try { await symlink(join(root, 'real'), join(root, 'link'), 'dir'); await symlink(join(root, 'nowhere'), join(root, 'dangling'), 'dir'); }
  catch (error) { if (process.platform === 'win32' && error.code === 'EPERM') return; throw error; }
  await writeFile(join(root, 'file'), '');
  const view = { roots: ['book'], nodes: [{ id: 'book', role: 'document_root', title: 'The Letters' }, { id: 'p1', role: 'story_passage', render: 'include', text: 'The fire.' }],
    edges: [{ id: 'e1', relation: 'contains', source: { kind: 'node', node_id: 'book' }, target: { kind: 'node', node_id: 'p1' }, order: 0 }] };
  const service = { queryNarrativeGraph: async () => view, renderNarrativeGraph: async () => ({ text: 'The fire.' }) };
  const save = (...folder) => saveNarrative(service, { graphHash: HASH, folder: join(root, ...folder) });
  assert.deepEqual((await save('link')).saved, ['the-letters.md (2 words)']);
  assert.deepEqual((await save('link', 'new')).saved, ['the-letters.md (2 words)']);
  assert.deepEqual((await readdir(join(root, 'real'))).sort(), ['life-narrative-save.json', 'new', 'the-letters.md']);
  await assert.rejects(save('file'), /is a file, not a folder/u);
  await assert.rejects(save('file', 'new'), /is not a folder: name a folder whose parent exists/u);
  await assert.rejects(save('dangling'), /is a file, not a folder/u);
});

test('a passage split in two counts once: in its stretch, among the passages written, and in what the text tells', async (t) => {
  const { writePassages } = await import('../src/passage-write.mjs');
  const { editNarrativeGraph } = await import('../src/narrative-editing.mjs');
  const { service, modelHash } = await storedWorld(t);
  const words = (count, word) => Array.from({ length: count }, (_, index) => `${word}${index}`).join(' ');
  const [fire, thought] = [words(550, 'fire'), words(550, 'thought')];
  const one = await writePassages(service, { requestId: 'one', modelHash, document: { id: 'book', title: 'The Letters' }, holder: 'writer', part: { id: 'ch1', title: 'The Fire' },
    passages: [{ id: 'long', text: `${fire}\n\n${thought}`, tells: ['event.letters', 'event.leaves'] }] });
  assert.match(one.long[0], /^long is 1100 words, which is long: if more than one thing happens in it, split it/u);
  const split = await editNarrativeGraph(service, { requestId: 'split', graphHash: one.graphHash, accessScopes: ['author'], reason: 'Two things happen in it.', author: 'writer', operations: [{ kind: 'split', nodeId: 'long',
    parts: [{ id: 'long.a', text: fire, renders: ['event.letters'] }, { id: 'long.b', text: thought, noLinkReason: 'A reflection by the narrator.' }] }] });
  // The text still holds 1,100 words, so its stretch of 2,000 has room for 800 more. Neither half tells event.leaves.
  const next = await writePassages(service, { requestId: 'next', graphHash: split.graphHash, holder: 'writer', part: { id: 'ch1' }, passages: [{ text: words(800, 'ash'), tells: ['event.letters'] }] });
  assert.match(next.stretch, /^The newest stretch of the text holds 1,900 of 2,000 words/u);
  assert.deepEqual(next.world, ['untold nearby: event.leaves (1836)', '3 passages written since the model last changed']);
});

test('a passage can follow one of the passages that another was split into', async (t) => {
  const { writePassages } = await import('../src/passage-write.mjs');
  const { editNarrativeGraph } = await import('../src/narrative-editing.mjs');
  const { service, modelHash } = await storedWorld(t);
  const tells = ['event.letters'];
  const text = async (graphHash) => (await service.renderNarrativeGraph({ graphHash, accessScopes: ['author'] })).text.split('\n\n').slice(2).join(' ');
  const write = (requestId, graphHash, passages) => writePassages(service, { requestId, graphHash, holder: 'writer', part: { id: 'ch1' }, passages });
  const one = await writePassages(service, { requestId: 'one', modelHash, document: { id: 'book', title: 'The Letters' }, holder: 'writer', part: { id: 'ch1', title: 'The Fire' },
    passages: [{ id: 'p1', text: 'One.\n\nFour.', tells }, { id: 'p2', text: 'Seven.', tells }] });
  const split = await editNarrativeGraph(service, { requestId: 'split', graphHash: one.graphHash, accessScopes: ['author'], reason: 'Two things happen in it.', author: 'writer',
    operations: [{ kind: 'split', nodeId: 'p1', parts: [{ id: 'p1.a', text: 'One.', renders: tells }, { id: 'p1.b', text: 'Four.', renders: tells }] }] });
  const between = await write('between', split.graphHash, [{ text: 'Two.', tells, after: 'p1.a' }, { text: 'Three.', tells }]);
  assert.equal(await text(between.graphHash), 'One. Two. Three. Four. Seven.');
  // After the last of them, and after the one that was split: at the end of what it became.
  const after = await write('after', between.graphHash, [{ text: 'Five.', tells, after: 'p1.b' }, { text: 'Six.', tells, after: 'p1' }, { text: 'Eight.', tells, after: 'p2' }]);
  assert.equal(await text(after.graphHash), 'One. Two. Three. Four. Five. Six. Seven. Eight.');
});

test('with an author enabled, no text is written until the author is recorded, and the reply shows the author beside the people', async (t) => {
  const { LifeSimulationService } = await import('../src/service.mjs');
  const { writePassages } = await import('../src/passage-write.mjs');
  const { documentAuthor, WORLD_SCHEMA } = await import('../src/storytelling-world.mjs');
  const service = new LifeSimulationService();
  t.after(() => service.close());
  await service.initialize();
  const seed = firstWrite().arguments.model;
  seed.meaning_model.events[0].interval = { start: 1800, end: 1860 };
  let { modelHash } = await service.registerModel({ requestId: 'seed', model: seed });
  for (const [index, change] of [() => peopleChange, (model) => valuesChange(model, valuesInput), (model) => eventsChange(model, eventsInput).change].entries()) {
    const { model } = await service.inspectModel({ modelHash, includeDefinition: true });
    const { successor } = applyModelChange(model, modelHash, change(model));
    modelHash = (await service.reviseModel({ requestId: `revision-${index}`, previousModelHash: modelHash, model: successor })).modelHash;
  }
  // The first passages wait for the review of areas as well: answered here, so that what the author asks is read alone.
  modelHash = await reviewedIn(service, modelHash);
  const passages = [{ text: 'The fire took the letters one by one.', tells: ['event.letters'], people: ['ada'] }];
  const start = { requestId: 'start', modelHash, document: { id: 'book', title: 'The Letters' }, holder: 'writer' };

  // The document is started without text, and says no author is recorded yet.
  const started = await writePassages(service, start, { authorOf: documentAuthor });
  assert.equal(started.started, true);
  assert.match(started.author, /^none recorded yet\. With the storytelling add-on a book comes out of a life, its author's/u);
  assert.match(started.author, /life_story_world_record, storyRootId book/u);

  // Text sent before the author is refused, naming what to record and where.
  await assert.rejects(writePassages(service, { requestId: 'early', graphHash: started.graphHash, holder: 'writer', part: { id: 'ch1', title: 'The Fire' }, passages }, { authorOf: documentAuthor }),
    (error) => /^No one is recorded as the author of book, so no text is written yet/u.test(error.message) && error.message.includes(started.graphHash) && /Then send the passages again\.$/u.test(error.message));
  const untouched = await service.queryNarrativeGraph({ graphHash: started.graphHash, mode: 'full', includeContent: true, accessScopes: ['author'] });
  assert.ok(!untouched.nodes.some((node) => node.id === 'ch1'), 'nothing was written');

  // The author stage as the story tools store it is what the passage tool reads.
  const stage = { schema: WORLD_SCHEMA, stage: 'author_reader', author: { personId: 'person.mara', name: 'Mara Voss', mode: 'invented', lifeModelHash: modelHash, authorModelNodeId: 'author.voice',
    livesIn: 'separate_world', writing: null, whyThisStory: 'Her mother burned her own letters the winter she left home.', teach: 'Nothing settled.',
    figuringOut: 'Whether a thing destroyed out of love is still a theft.', lifeRecords: ['event:event.world', 'process:ada.trust'] } };
  const view = { nodes: [{ id: 'world.author', node_type: 'storytelling.world', subject: 'book', value_time: 1, text: JSON.stringify({ data: stage }) }], edges: [] };
  assert.deepEqual(documentAuthor(view, 'book'), { personId: 'person.mara', name: 'Mara Voss', mode: 'invented', lifeModelHash: modelHash, whyThisStory: stage.author.whyThisStory, figuringOut: stage.author.figuringOut, writing: null });
  assert.equal(documentAuthor(view, 'another-book'), null, 'an author is the author of their own document');

  // With the author recorded, the text is written and the reply leads with the author.
  const written = await writePassages(service, { requestId: 'written', graphHash: started.graphHash, holder: 'writer', part: { id: 'ch1', title: 'The Fire' }, passages },
    { authorOf: (definition, rootId) => (rootId === 'book' ? documentAuthor(view, 'book') : null) });
  assert.equal(written.world[0], 'author Mara Voss (person.mara): why this story: Her mother burned her own letters the winter she left home.; figuring out: Whether a thing destroyed out of love is still a theft.');
  assert.match(written.world[1], /^ada at /u);

  // Without an author enabled nothing changes: text is written at once and no author line is shown.
  const plain = await writePassages(service, { requestId: 'plain', modelHash, document: { id: 'report', title: 'A Report' }, holder: 'writer', part: { id: 's1' }, passages });
  assert.ok(!plain.world.some((line) => line.startsWith('author ')));

  // The route. A story is a consequence of the model: with the author recorded and no route, text still waits.
  const { documentRoute } = await import('../src/storytelling-world.mjs');
  const authorOf = (definition, rootId) => (rootId === 'book' ? documentAuthor(view, 'book') : null);
  await assert.rejects(writePassages(service, { requestId: 'no-route', graphHash: written.graphHash, holder: 'writer', part: { id: 'ch2', title: 'Away' }, passages: [{ text: 'She left by the kitchen door.', tells: ['event.leaves'] }] },
    { authorOf, routeOf: () => null }),
    (error) => /^No route is recorded for book, so no text is written yet/u.test(error.message) && /where what a person wants, expects or feels shifts most/u.test(error.message) && /stage route, storyRootId book/u.test(error.message));
  // The route stage as the story tools store it is what the passage tool reads.
  const routeStage = { schema: WORLD_SCHEMA, stage: 'route', implicationsNodeId: null, parts: [{ id: 'part.fire', title: 'The fire', eventIds: ['event.letters'], focal: 'Ada', change: 'She no longer trusts her mother.', ends: 'With the grate cold.' }],
    renderedOrder: 'One part, in the order it happened.', whyNotJumps: null, risks: [{ risk: 'The fire is only told.', repair: 'Stay in the room.' }] };
  const routeView = { nodes: [{ id: 'world.route', node_type: 'storytelling.world', subject: 'book', value_time: 2, text: JSON.stringify({ data: routeStage }) }], edges: [] };
  assert.deepEqual(documentRoute(routeView, 'book'), { parts: [{ id: 'part.fire', title: 'The fire', eventIds: ['event.letters'] }] });
  assert.equal(documentRoute(routeView, 'another-book'), null);
  // With the route recorded the text is written; a passage that tells an Event no part renders is named. The new
  // chapter also waits for the model to be taken further since the last one was opened (checklist-hold.mjs).
  {
    const { model } = await service.inspectModel({ modelHash, includeDefinition: true });
    const { successor } = applyModelChange(model, modelHash, valuesChange(model, takenFurther(modelHash, 'parish')));
    modelHash = (await service.reviseModel({ requestId: 'further', previousModelHash: modelHash, model: successor })).modelHash;
    modelHash = (await recordCarve(service, carved(modelHash, 'parish'))).modelHash;
  }
  const routed = await writePassages(service, { requestId: 'routed', graphHash: written.graphHash, holder: 'writer', part: { id: 'ch2', title: 'Away' },
    passages: [{ text: 'The grate was cold by morning.', tells: ['event.letters'] }, { text: 'She left by the kitchen door.', tells: ['event.leaves'] }] },
    { authorOf, routeOf: (definition, rootId) => (rootId === 'book' ? documentRoute(routeView, 'book') : null) });
  assert.deepEqual(routed.passages.map((passage) => passage.id), ['ch2.p1', 'ch2.p2']);
  assert.ok(routed.pointers.some((line) => /^ch2\.p2 \(event\.leaves\) tells Events no part of the route renders/u.test(line)), JSON.stringify(routed.pointers));
  assert.ok(!routed.pointers.some((line) => line.startsWith('ch2.p1')), 'a passage inside the route is not named');
});

test('with an author enabled, text waits until the author is a whole life, and every reply says how many questions that life leaves open', async (t) => {
  const { LifeSimulationService } = await import('../src/service.mjs');
  const { writePassages } = await import('../src/passage-write.mjs');
  const { documentAuthor, WORLD_SCHEMA } = await import('../src/storytelling-world.mjs');
  const { peopleChange: recordPeople } = await import('../src/people-record.mjs');
  const { SLOW_PROCESSES } = await import('../src/model-questions.mjs');
  const { personGapsIn } = await import('../src/people-check.mjs');
  const service = new LifeSimulationService();
  t.after(() => service.close());
  await service.initialize();
  // The story's world.
  const seed = firstWrite().arguments.model;
  seed.meaning_model.events[0].interval = { start: 1800, end: 1860 };
  let { modelHash } = await service.registerModel({ requestId: 'seed', model: seed });
  for (const [index, change] of [() => peopleChange, (model) => valuesChange(model, valuesInput), (model) => eventsChange(model, eventsInput).change].entries()) {
    const { model } = await service.inspectModel({ modelHash, includeDefinition: true });
    const { successor } = applyModelChange(model, modelHash, change(model));
    modelHash = (await service.reviseModel({ requestId: `revision-${index}`, previousModelHash: modelHash, model: successor })).modelHash;
  }
  // The first passages wait for the review of areas as well: answered here, so that what the author asks is read alone.
  modelHash = await reviewedIn(service, modelHash);
  // The author in a life model of her own: at first a name, a span and two values for each slow process.
  const lifeSeed = firstWrite().arguments.model;
  lifeSeed.id = 'model.mara-voss-life';
  lifeSeed.meaning_model.events[0].interval = { start: 1780, end: 1900 };
  const lifeStart = (await service.registerModel({ requestId: 'life', model: lifeSeed })).modelHash;
  const thin = applyModelChange(lifeSeed, lifeStart, recordPeople(lifeSeed, { holder: 'test', people: [{ name: 'Mara Voss', born: 1790, until: 1860,
    values: Object.fromEntries(SLOW_PROCESSES.map((key, index) => [key, [[1790, 4 + (index % 5)], [1860, 3]]])) }] }).change).successor;
  const thinHash = (await service.reviseModel({ requestId: 'life-1', previousModelHash: lifeStart, model: thin })).modelHash;
  const mara = 'person.mara-voss';
  assert.equal(personGapsIn(thin, mara).complete, false);
  assert.equal(personGapsIn(thin, 'person.nobody'), null, 'a model that does not hold the person measures nothing');

  const stageOf = (lifeModelHash) => ({ schema: WORLD_SCHEMA, stage: 'author_reader', author: { personId: mara, name: 'Mara Voss', mode: 'invented', lifeModelHash, authorModelNodeId: 'author.voice',
    livesIn: 'separate_world', writing: null, whyThisStory: 'Her mother burned her own letters the winter she left home.', teach: 'Nothing settled.',
    figuringOut: 'Whether a thing destroyed out of love is still a theft.', lifeRecords: [] } });
  const authorAt = (lifeModelHash) => { const view = { nodes: [{ id: 'world.author', node_type: 'storytelling.world', subject: 'book', value_time: 1, text: JSON.stringify({ data: stageOf(lifeModelHash) }) }], edges: [] };
    return (definition, rootId) => (rootId === 'book' ? documentAuthor(view, 'book') : null); };
  const passages = [{ text: 'The fire took the letters one by one.', tells: ['event.letters'], people: ['ada'] }];
  const started = await writePassages(service, { requestId: 'start', modelHash, document: { id: 'book', title: 'The Letters' }, holder: 'writer' }, { authorOf: authorAt(thinHash) });

  // An author who is recorded and is not yet a whole life: the text waits, and the refusal names what the life lacks,
  // the model it is in and what to do, before anything is written.
  let refusal = null;
  await assert.rejects(writePassages(service, { requestId: 'thin', graphHash: started.graphHash, holder: 'writer', part: { id: 'ch1', title: 'The Fire' }, passages }, { authorOf: authorAt(thinHash) }),
    (error) => { refusal = error.message; return true; });
  assert.match(refusal, /^Mara Voss is recorded as the author of book, but their life is not yet a whole life, so no text is written yet: /u);
  assert.match(refusal, /no process of their own; no Cuts for /u);
  assert.match(refusal, /\. Every passage is held against the author's life, which is to be as detailed as any character's\. Deepen it in the author's own life model \([a-f0-9]{64}\) with life_values_record, life_events_record and life_series_record, record the author_reader stage again with the new lifeModelHash \(life_story_world_record\), then send the passages again\.$/u);
  assert.ok(refusal.includes(thinHash));
  const untouched = await service.queryNarrativeGraph({ graphHash: started.graphHash, mode: 'full', includeContent: true, accessScopes: ['author'] });
  assert.ok(!untouched.nodes.some((node) => node.id === 'ch1'), 'nothing was written');

  // The life deepened in her own model: two periods with the four kinds of reading, an Event that moves her work,
  // and a process of her own. The story's world is as it was.
  const { model: stored } = await service.inspectModel({ modelHash: thinHash, includeDefinition: true });
  const whole = structuredClone(stored);
  whole.meaning_model.normalized_cuts ??= [];
  for (const [period, start, end] of [['early', 1790, 1830], ['late', 1830, 1860]]) {
    const id = `event.mara.${period}`;
    whole.meaning_model.events.push({ id, boundary: `Mara ${period}`, description: `Mara's ${period} years.`, interval: { start, end }, participants: {}, process_ids: period === 'early' ? [`${mara}.work`] : [], observation_process_ids: [], region: null, substrate: null, provenance: ['test'] });
    whole.meaning_model.event_relations.push({ id: `relation.mara.${period}`, kind: 'contains', source_event_id: `event.${mara}.life`, target_event_id: id, uncertainty: { kind: 'unknown' }, provenance: ['test'] });
    for (const [family, unit] of [['wants', 'motivational attention'], ['outlook', 'represented fulfillment outlook'], ['threat', 'share of what is seen as threatened'], ['feels', 'emotional attention']]) {
      whole.meaning_model.normalized_cuts.push({ id: `cut.mara.${family}.${period}`, parent_event_id: id, question: `${family}?`, unit, answers: [{ key: 'a', weight: 0.6 }, { key: 'b', weight: 0.4 }], provenance: ['authored'] });
    }
  }
  const deepened = applyModelChange(whole, thinHash, valuesChange(whole, { holder: 'test', reason: 'What she owes.', values: [{ processId: 'mara.debt', process: { label: 'Mara: debt', unit: 'pounds', subject: mara }, points: [{ time: 1840, value: 100, tag: 'sketch' }] }] })).successor;
  assert.equal(personGapsIn(deepened, mara).complete, true, JSON.stringify(personGapsIn(deepened, mara)));
  const wholeHash = (await service.reviseModel({ requestId: 'life-2', previousModelHash: thinHash, model: deepened })).modelHash;

  // The record still names the thin life: the text waits until the author is recorded again with the deeper one.
  await assert.rejects(writePassages(service, { requestId: 'stale', graphHash: started.graphHash, holder: 'writer', part: { id: 'ch1', title: 'The Fire' }, passages }, { authorOf: authorAt(thinHash) }),
    (error) => /^Mara Voss is recorded as the author of book, but their life is not yet a whole life/u.test(error.message) && error.message.includes(thinHash) && !error.message.includes(wholeHash));
  // Recorded with the whole life, the first passages still wait for a thought of the author's that they draw on
  // (author-thought.mjs): a note tied to a record of her life, named by one of the passages. The refusal says how
  // such a note is recorded.
  const { recordUnderstanding } = await import('../src/construction-record.mjs');
  const writing = (requestId, graphHash, part, inspiredBy) => writePassages(service, { requestId, graphHash, holder: 'writer', part, passages: [{ ...passages[0], ...(inspiredBy ? { inspiredBy } : {}) }] }, { authorOf: authorAt(wholeHash) });
  let noThought = null;
  await assert.rejects(writing('no-thought', started.graphHash, { id: 'ch1', title: 'The Fire' }), (error) => { noThought = error.message; return true; });
  assert.equal(noThought, `The first passages of a text wait for a thought of the author's: none of these passages draws on (inspiredBy) a note that is tied to Mara Voss's life and that no earlier passage has drawn on. Before them, write down what Mara Voss, with the life they have had, thinks about what these passages tell (life_understanding_record), about a record of their life model ({record: "event:<id>", modelHash: "${wholeHash}"}: an Event, a process or a Cut of that life, not the person or the model as a whole), and about what the passages tell; then name the note in inspiredBy of the passage it shapes. The thought shapes what the text notices, chooses and leaves unsaid: the text itself need not speak of the author. Then send the passages again.`);
  const noted = async (requestId, graphHash, nodeId, about) => (await recordUnderstanding(service, { requestId, graphHash, accessScopes: ['author'], holder: 'writer',
    notes: [{ nodeId, kind: 'interpretation', text: 'She would not let the fire be forgiven: she had watched her own mother do the same.', about: [about, { record: 'event:event.letters' }] }] })).graphHash;
  // A note about the author as a person, or about the story alone, is tied to nothing she lived: naming it opens nothing.
  let graphHash = await noted('note-person', started.graphHash, 'note.mara.person', { record: `referent:${mara}`, modelHash: wholeHash });
  graphHash = await noted('note-model', graphHash, 'note.mara.model', { record: 'model:model.mara-voss-life', modelHash: wholeHash }).catch(() => graphHash);
  await assert.rejects(writing('person-note', graphHash, { id: 'ch1', title: 'The Fire' }, ['note.mara.person', 'note.mara.model']), /a thought of the author's: none of these passages draws on \(inspiredBy\) a note that is tied to Mara Voss's life/u);
  // A note about an Event of her life, read in an earlier revision of her life model, is tied to it: the life may be
  // deepened without losing what was thought about it. The text still waits until a passage names the note.
  graphHash = await noted('note-life', graphHash, 'note.mara.left-home', { record: `event:event.${mara}.life`, modelHash: thinHash, relation: 'shaped_by', why: 'What she saw burned is what she writes toward.' });
  // With notes in the graph the writer's own thinking is an area of the review as well (areas.mjs), and the first
  // passages wait for it too: answered here, so that what the author asks is read alone.
  const { recordBreadth } = await import('../src/breadth-record.mjs');
  graphHash = (await recordBreadth(service, { requestId: 'area-thinking', previousModelHash: modelHash, holder: 'writer', tag: 'sketch', candidate: 'area:thinking', answer: 'not_modeled',
    concept: { label: 'The thinking: not followed here' }, reason: 'Looked at: the notes are about the author alone, and nothing is left open in this small test world.', graph: { graphHash, accessScopes: ['author'] } })).graph.graphHash;
  await assert.rejects(writing('unnamed', graphHash, { id: 'ch1', title: 'The Fire' }),
    /^Error: The first passages of a text wait for a thought of the author's: none of these passages draws on one that no earlier passage has drawn on\. Mara Voss has one on record that no passage has drawn on yet \(note\.mara\.left-home\): name it in inspiredBy of the passage it shapes, or record a new one\. The thought shapes what the text notices, chooses and leaves unsaid: the text itself need not speak of the author\. Then send the passages again\.$/u);
  // Named by the passage, the text is written, and the author's line says how much of her life is still open.
  const written = await writing('written', graphHash, { id: 'ch1', title: 'The Fire' }, ['note.mara.left-home']);
  const joined = await service.queryNarrativeGraph({ graphHash: written.graphHash, mode: 'full', includeContent: true, accessScopes: ['author'] });
  assert.ok(joined.edges.some((edge) => edge.relation === 'inspired_by' && edge.source?.node_id === 'ch1.p1' && edge.target?.node_id === 'note.mara.left-home'), 'the passage is joined to the thought');
  // The reply says ahead of time how far the stretch has run, and that the next stretch waits for a thought of its own.
  assert.match(written.stretch, /^The newest stretch of the text holds 8 of 2,000 words: passages that take it past that begin the next stretch\. The next stretch of the text waits for .*a thought of the author's that it draws on: a note \(life_understanding_record\) about a record of their life model \(\{record: "event:<id>", modelHash: "[a-f0-9]{64}"\}: an Event, a process or a Cut of that life, not the person or the model as a whole\), which no passage has drawn on yet, named in inspiredBy of one of its first passages/u);
  // While the stretch has room a passage more waits for nothing, in the chapter that is open or in a new one.
  const more = await writing('more', written.graphHash, { id: 'ch1' });
  assert.deepEqual(more.passages.map((passage) => passage.id), ['ch1.p2']);
  assert.deepEqual(written.passages.map((passage) => passage.id), ['ch1.p1']);
  const early = await writing('early-chapter', more.graphHash, { id: 'ch2', title: 'After' });
  assert.deepEqual(early.passages.map((passage) => passage.id), ['ch2.p1']);
  // With the stretch full (2,000 words), the passages that begin the next one wait for a thought of their own: the
  // one the first passages drew on does not let them in.
  const filled = await writePassages(service, { requestId: 'fill', graphHash: early.graphHash, holder: 'writer', part: { id: 'ch2' },
    passages: [{ ...passages[0], text: Array.from({ length: 1_976 }, () => 'on').join(' ') }] }, { authorOf: authorAt(wholeHash) });
  await assert.rejects(writing('same-thought', filled.graphHash, { id: 'ch2' }, ['note.mara.left-home']),
    /^Error: These passages begin a new stretch of the text \(the newest holds 2,000 words; a stretch is 2,000, whatever parts the text has\), and it waits for .*a thought of the author's: none of these passages draws on \(inspiredBy\) a note that is tied to Mara Voss's life and that no earlier passage has drawn on\./u);
  const line = new RegExp(`^author Mara Voss \\(person\\.mara-voss\\): why this story: Her mother burned her own letters the winter she left home\\.; figuring out: Whether a thing destroyed out of love is still a theft\\.; their life has \\d+ open questions? \\(life_model_questions, modelHash ${wholeHash}\\)$`, 'u');
  assert.match(written.world[0], line);
  assert.match(written.world[1], /^ada at /u);
  // So does the reply that starts a document and writes nothing.
  const again = await writePassages(service, { requestId: 'again', graphHash: written.graphHash, document: { id: 'book', title: 'The Letters' }, holder: 'writer' }, { authorOf: authorAt(wholeHash) });
  assert.match(again.author, line);
  // Without an author enabled the life is not read: text is written at once.
  const plain = await writePassages(service, { requestId: 'plain', modelHash, document: { id: 'report', title: 'A Report' }, holder: 'writer', part: { id: 's1' }, passages });
  assert.ok(!plain.world.some((entry) => entry.startsWith('author ')));
});

test('through the real server with the storytelling add-on on: the document starts without text, and text is refused until its author is recorded', async (t) => {
  const client = new Client({ name: 'passage-author-test', version: '1' });
  const env = { ...process.env, MEANING_MODEL_SURFACE: 'full', MEANING_MODEL_ADDONS: 'storytelling' };
  delete env.LIFE_SIM_STATE_FILE; delete env.MEANING_MODEL_REPLIES; delete env.MEANING_MODEL_LEAN_RESULTS;
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [join(here, '..', 'src', 'server.ts')], env }));
  t.after(() => client.close());
  const call = async (name, args) => client.callTool({ name, arguments: args });
  const seed = firstWrite().arguments;
  seed.model.meaning_model.events[0].interval = { start: 1800, end: 1860 };
  const modelHash = (await call('life_model_register', seed)).structuredContent.modelHash;
  const started = await call('life_passage_write', { requestId: 'start', modelHash, document: { id: 'book', title: 'The Letters' }, holder: 'writer' });
  assert.ok(!started.isError, JSON.stringify(started.content).slice(0, 600));
  assert.equal(started.structuredContent.started, true);
  assert.match(started.structuredContent.author, /^none recorded yet/u);
  assert.match(started.structuredContent.route, /^none recorded yet\. With the storytelling add-on a story is a consequence of the model/u);
  const early = await call('life_passage_write', { requestId: 'early', graphHash: started.structuredContent.graphHash, holder: 'writer', part: { id: 'ch1', title: 'The Fire' },
    passages: [{ text: 'The fire took the letters one by one.', noLinkReason: 'An opening image that tells no single Event.' }] });
  assert.equal(early.isError, true);
  assert.match(JSON.stringify(early.content), /No one is recorded as the author of book, so no text is written yet/u);
});

test('passages sent again under their request id with the text corrected are told how to change them', async (t) => {
  const { writePassages } = await import('../src/passage-write.mjs');
  const { service, modelHash } = await storedWorld(t);
  const { graphHash } = await writePassages(service, { requestId: 'start', modelHash, document: { id: 'book', title: 'The Letters' }, holder: 'writer' });
  const write = (requestId, text, extra = {}) => writePassages(service, { requestId, graphHash, holder: 'writer', document: { id: 'book', title: 'The Letters' }, part: { id: 'ch1', title: 'The Fire' },
    passages: [{ id: 'fire', text, tells: ['event.letters'], people: ['ada'], ...extra }] });
  await write('plain', 'The fire took the letters.');
  await assert.rejects(write('plain', 'The fire took them all.'), /already bound to a different .*new requestId/u);
  // With what the passage changed and what someone concluded, the text is the last step, and its refusal is in the reply.
  const more = { id: 'after', changes: [{ process: 'ada.trust', before: 6, after: 3 }], concluded: [{ who: 'ada', text: 'What I love is taken.' }] };
  const stored = await write('more', 'She reads what is left.', more);
  assert.ok(!stored.partial, JSON.stringify(stored.failures));
  const text = (await write('more', 'She reads nothing.', more)).failures.at(-1);
  assert.deepEqual([text.stage, /life_narrative_edit/u.test(text.fix), /new requestId/u.test(text.fix), /exactly the same input/u.test(text.fix)], ['passages', true, true, false], text.fix);
  const thought = (await write('more', 'She reads what is left.', { ...more, concluded: [{ who: 'ada', text: 'It is over.' }] })).failures[0];
  assert.deepEqual([thought.stage, /new requestId/u.test(thought.fix), /exactly the same input/u.test(thought.fix)], ['notes', true, false], thought.fix);
});

test('a write cut off between its conclusions and its text is finished after a restart, and says that the conclusions stand', async (t) => {
  const { writePassages } = await import('../src/passage-write.mjs');
  const { LifeSimulationService } = await import('../src/service.mjs');
  const { RustEngineProcess } = await import('../src/rust-engine-process.mjs');
  const directory = await mkdtemp(join(tmpdir(), 'passages-again-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const options = () => { const backend = new RustEngineProcess(); backend.childEnvironment = { ...process.env, LIFE_SIM_STATE_FILE: join(directory, 'state.sqlite') }; return { backend }; };
  const { service, modelHash } = await storedWorld(t, options());
  const { graphHash } = await writePassages(service, { requestId: 'start', modelHash, document: { id: 'book', title: 'The Letters' }, holder: 'writer' });
  const send = (to, requestId, passage) => writePassages(to, { requestId, graphHash, holder: 'writer', document: { id: 'book', title: 'The Letters' }, part: { id: 'ch1', title: 'The Fire' }, passages: [{ tells: ['event.letters'], people: ['ada'], ...passage }] });
  await send(service, 'before', { id: 'fire', text: 'The fire took the letters.' });
  const after = { id: 'after', text: 'She reads what is left.', concluded: [{ who: 'ada', text: 'What I love is taken.' }] };
  const revise = service.reviseNarrativeGraphByDelta.bind(service);
  service.reviseNarrativeGraphByDelta = async (input) => { if (input.requestId === 'once') throw new Error('The engine stopped.'); return revise(input); };
  const cut = await send(service, 'once', after);
  assert.deepEqual([cut.partial, cut.failures.map((failure) => failure.stage), cut.recorded.conclusions], [true, ['passages'], 1]);
  await service.close();
  const later = new LifeSimulationService(options());
  t.after(() => later.close());
  await later.initialize();
  const again = await send(later, 'once', after);
  assert.deepEqual([again.failures.map((failure) => failure.stage), again.passages.map((passage) => passage.id)], [['notes'], ['after']]);
  assert.match(again.failures[0].fix, /requestId once recorded before stand, and this call added none.*new requestId/u);
  assert.doesNotMatch(again.failures[0].fix, /exactly the same input/u);
  const { nodes } = await later.queryNarrativeGraph({ graphHash: again.graphHash, mode: 'full', includeContent: true, accessScopes: ['author'] });
  assert.equal(nodes.filter((node) => node.id.includes('.concluded.')).length, 1, 'once');
});

test('conclusions that go in two writes are completed after a restart between the two', async (t) => {
  const { writePassages } = await import('../src/passage-write.mjs'); const { recordEvents } = await import('../src/events-record.mjs');
  const { LifeSimulationService } = await import('../src/service.mjs'); const { RustEngineProcess } = await import('../src/rust-engine-process.mjs');
  const directory = await mkdtemp(join(tmpdir(), 'two-writes-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const five = [1, 2, 3, 4, 5]; const concluded = (what) => Array.from({ length: 8 }, (_, i) => ({ who: 'ada', text: `Thought ${i + 1} of ${what}.` }));
  const events = (graphHash, modelHash) => ({ requestId: 'once', previousModelHash: modelHash, holder: 'writer', graph: { graphHash, accessScopes: ['author'] },
    events: five.map((n) => ({ id: `day-${n}`, label: `Day ${n} after`, start: 1835 + n / 10, end: 1835.05 + n / 10, people: [{ id: 'ada' }], concluded: concluded(`day ${n}`) })) });
  const calls = {
    events: { send: (to, graphHash, modelHash) => recordEvents(to, events(graphHash, modelHash), { coverage: () => null, withQuestions: (value) => value }), graphOf: (reply) => reply.graph.graphHash, said: (reply) => reply.events.conclusions },
    passages: { send: (to, graphHash) => writePassages(to, { requestId: 'once', graphHash, holder: 'writer', document: { id: 'book', title: 'The Letters' }, part: { id: 'ch1', title: 'The Fire' }, passages: five.map((n) => ({ id: `after-${n}`, tells: ['event.letters'], people: ['ada'], text: `She reads what is left, ${n}.`, concluded: concluded(`page ${n}`) })) }),
      graphOf: (reply) => reply.graphHash, said: (reply) => reply.failures.find((failure) => failure.stage === 'notes').fix },
  };
  for (const [name, { send, graphOf, said }] of Object.entries(calls)) {
    const options = () => { const backend = new RustEngineProcess(); backend.childEnvironment = { ...process.env, LIFE_SIM_STATE_FILE: join(directory, `${name}.sqlite`) }; return { backend }; };
    const { service, modelHash } = await storedWorld(t, options());
    const { graphHash: started } = await writePassages(service, { requestId: 'start', modelHash, document: { id: 'book', title: 'The Letters' }, holder: 'writer' });
    const { graphHash } = await writePassages(service, { requestId: 'before', graphHash: started, holder: 'writer', document: { id: 'book', title: 'The Letters' }, part: { id: 'ch1', title: 'The Fire' }, passages: [{ id: 'fire', tells: ['event.letters'], people: ['ada'], text: 'The fire took the letters.' }] });
    const count = async (to, hash) => (await to.queryNarrativeGraph({ graphHash: hash, mode: 'full', includeContent: true, accessScopes: ['author'] })).nodes.filter((node) => node.id.includes('.concluded.')).length;
    // The engine stops before the second write of notes, and so before the text of the passages.
    for (const [method, stops] of [['applyNarrativeBatch', 'once:notes-2'], ['reviseNarrativeGraphByDelta', 'once']]) {
      const run = service[method].bind(service); service[method] = async (input) => { if (input.requestId === stops) throw new Error('The engine stopped.'); return run(input); };
    }
    const cut = await send(service, graphHash, modelHash);
    assert.deepEqual([await count(service, graphOf(cut)), /\b8 conclusion\(s\) were not/u.test(said(cut))], [32, true], `${name}: ${said(cut)}`);
    await service.close();
    const later = new LifeSimulationService(options()); t.after(() => later.close()); await later.initialize();
    const again = await send(later, graphHash, modelHash);
    assert.equal(await count(later, graphOf(again)), 40, `${name}: the missing ones are stored`);
    assert.match(said(again), /recorded before stand, and this call added the 8 that were missing/u);
  }
});
