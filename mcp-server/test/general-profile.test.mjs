import test from 'node:test';
import assert from 'node:assert/strict';
import { LENS_SCHEMA, lensQuestions, lensUnit } from '../src/lenses.mjs';
import { SUFFICIENT_SCHEMA, readOpenQuestions, standingQuestions } from '../src/model-questions.mjs';

// General modeling assumes no human narrative: fear or love belongs to the storytelling profile, which these tests do
// not adopt. What a model holds is asked about in any mode: a person in it is asked about as a whole life, and an open
// decision may be drawn, with the caveat that in a model of what happened a decision is observed.
delete process.env.MEANING_MODEL_ADDONS;
const at = (start, end = start + 0.1) => ({ start, end });
const model = { meaning_model: {
  referents: [{ id: 'person.ana', boundary: 'Ana Berg, an engineer', lifecycle_event_id: 'ana.life' }],
  events: [{ id: 'ana.life', boundary: 'Ana\'s life', interval: at(1980, 2030), participants: { subject: 'person.ana' } },
    { id: 'ana.life.is.work', boundary: 'Ana\'s work', interval: at(1980, 2030) },
    { id: 'ana.a', boundary: 'Ana at the plant, 2004', description: 'She runs the reactor test.', interval: at(2004), participants: { subject: 'person.ana' } },
    { id: 'ana.b', boundary: 'Ana at the plant, 2008', description: 'She runs it again.', interval: at(2008), participants: { subject: 'person.ana' } }],
  event_relations: [{ kind: 'contains', source_event_id: 'ana.life', target_event_id: 'ana.life.is.work' }],
  normalized_cuts: [
    { id: 'cut.choice', unit: 'decision', parent_event_id: 'ana.a', question: 'Does she shut it down?', answers: [{ key: 'yes', weight: 0.6 }, { key: 'remainder', weight: 0.4 }] },
    ...['a', 'b'].map((key, i) => ({ id: `feel.${key}`, parent_event_id: `ana.${key}`, unit: 'emotional attention', question: 'What does Ana feel at work?',
      answers: [{ key: 'calm', weight: i ? 0.2 : 0.8 }, { key: 'strain', weight: i ? 0.7 : 0.1 }, { key: 'remainder', weight: 0.1 }] }))],
} };
const graph = (nodes = [], edges = []) => ({ graph: { source: { model_hash: 'a'.repeat(64) } }, roots: ['doc'], nodes: [{ id: 'doc', node_type: 'document', role: 'document_root' }, ...nodes], edges });
const service = (view) => ({ inspectModel: async () => ({ model }), queryNarrativeGraph: async () => view });

test('without the story profile there is no built-in lens and no question of fear or love; a person in the model is asked about as a whole life, and open decisions are named once with the caveat', async () => {
  const lenses = await lensQuestions(service(graph()), { graphHash: 'b'.repeat(64) });
  assert.deepEqual(lenses.lenses, []);
  assert.doesNotMatch(lenses.survey.join(' '), /fear or love/u);
  const open = await readOpenQuestions(service(graph()), { modelHash: 'a'.repeat(64), graphHash: 'b'.repeat(64), limit: 60 });
  // The model holds a person, so her life is asked about as it would be in a story: periods, wants, shocks, processes.
  for (const kind of ['periods-missing', 'wants-missing', 'shocks-few', 'processes-few']) assert.equal(open.questions.some((item) => item.kind === kind), true, kind);
  // Its decision is named once, with what a draw is for said first, and only tools of the default surface are named.
  const undrawn = open.questions.filter((item) => item.kind === 'decision-undrawn');
  assert.equal(undrawn.length, 1);
  assert.deepEqual(undrawn[0].cuts, ['cut.choice']);
  assert.match(undrawn[0].question, /In a model of what happened a decision is observed, not drawn/u);
  assert.match(undrawn[0].question, /still open, in a scenario, a forecast or a counterfactual/u);
  assert.equal(undrawn[0].tool, 'life_model_inspect or life_understanding_read; life_direction_draw only for open choices');
  const unread = await readOpenQuestions(service(graph()), { modelHash: 'a'.repeat(64), limit: 60 });
  assert.match(unread.questions.find((item) => item.kind === 'decision-undrawn').question, /whether any was drawn is unknown without the graph that records draws/u);
  assert.equal(open.questions.some((item) => item.kind === 'shift-uncaused'), true);
  assert.doesNotMatch(standingQuestions().join(' '), /out of fear or out of love|Fear or love is one lens/u);
  assert.doesNotMatch(standingQuestions().join(' '), /deeper story/u, 'the story\'s question about its assumptions belongs to the story profile');
});

test('a model with no person in it is asked nothing about lives, and a decision that already has its continuation is not open', async () => {
  const plant = { meaning_model: {
    referents: [{ id: 'referent.plant', boundary: 'The plant', lifecycle_event_id: 'plant.life' }],
    events: [{ id: 'plant.life', boundary: 'The plant from commissioning', interval: at(1980, 2030), participants: { subject: 'referent.plant' } },
      { id: 'plant.test', boundary: 'The reactor test', description: 'A test is run.', interval: at(2004), participants: { subject: 'referent.plant' } }],
    event_relations: [{ kind: 'contains', source_event_id: 'plant.life', target_event_id: 'plant.test' }],
    normalized_cuts: [
      { id: 'cut.shutdown', unit: 'decision', parent_event_id: 'plant.test', question: 'Is the plant shut down?', answers: [{ key: 'yes', weight: 0.6 }, { key: 'remainder', weight: 0.4 }] },
      { id: 'cut.restart', unit: 'decision', parent_event_id: 'plant.test', question: 'Is it restarted?', conditioning: { cut_id: 'cut.shutdown', answer_key: 'yes' },
        answers: [{ key: 'yes', weight: 0.5 }, { key: 'remainder', weight: 0.5 }] }],
  } };
  const open = await readOpenQuestions({ inspectModel: async () => ({ model: plant }), queryNarrativeGraph: async () => graph() }, { modelHash: 'a'.repeat(64), graphHash: 'b'.repeat(64), limit: 60 });
  for (const kind of ['life-missing', 'periods-missing', 'wants-missing', 'shocks-few', 'choices-missing', 'processes-few', 'life-thin', 'secondary-without-life']) {
    assert.equal(open.questions.some((item) => item.kind === kind), false, kind);
  }
  assert.deepEqual(open.questions.filter((item) => item.kind === 'decision-undrawn').map((item) => item.cuts), [['cut.restart']]);
});

test('a question judged sufficient here is not asked again while the note stands', async () => {
  const asked = await readOpenQuestions(service(graph()), { modelHash: 'a'.repeat(64), graphHash: 'b'.repeat(64), limit: 60 });
  const shift = asked.questions.find((item) => item.kind === 'shift-uncaused');
  assert.ok(shift, 'the model asks why Ana\'s feeling at work shifts');
  const note = { id: 'note.enough', node_type: 'understanding.note', text: JSON.stringify({ data: { schema: SUFFICIENT_SCHEMA, kind: 'shift-uncaused', reason: 'The strain follows the plant\'s new rota, modeled elsewhere.', reopenIf: 'the rota changes' } }) };
  const view = graph([note], [{ source: { kind: 'node', node_id: 'note.enough' }, target: { kind: 'anchor', anchor_kind: 'normalized_cut', anchor_id: 'feel.b' }, relation: 'about' }]);
  const after = await readOpenQuestions(service(view), { modelHash: 'a'.repeat(64), graphHash: 'b'.repeat(64), limit: 60 });
  assert.equal(after.questions.some((item) => item.kind === 'shift-uncaused'), false);
  assert.equal(after.sufficientHere, 1); assert.match(after.sufficientHow, /meaning-model-sufficient\/v1/u);
  assert.deepEqual(after.sufficiencyNotes, [{ nodeId: 'note.enough', kind: 'shift-uncaused', aboutNodeIds: [],
    reason: "The strain follows the plant's new rota, modeled elsewhere.", reopenIf: 'the rota changes',
    writtenAgainstModel: null, everywhere: false, records: ['feel.b'] }]);
  assert.match(after.sufficientHow, /not an automatically evaluated rule/u);
});

test('a new understanding supersedes a sufficiency note and reopens its questions', async () => {
  const note = { id: 'note.enough', node_type: 'understanding.note', text: JSON.stringify({ data: {
    schema: SUFFICIENT_SCHEMA, kind: 'shift-uncaused', reason: 'The rota explains the change.', reopenIf: 'another process affects the response',
  } }) };
  const opening = { id: 'question.new', node_type: 'understanding.question', text: 'The changed reporting relationship may alter what the same shift means. Explore that process next.' };
  const edges = [{ source: { kind: 'node', node_id: note.id }, target: { kind: 'node', node_id: 'doc' }, relation: 'about' },
    { source: { kind: 'node', node_id: opening.id }, target: { kind: 'node', node_id: note.id }, relation: 'supersedes' }];
  const ask = async (nodes) => readOpenQuestions(service(graph(nodes, edges)), { modelHash: 'a'.repeat(64), graphHash: 'b'.repeat(64), limit: 60 });
  const reopened = await ask([note, opening]);
  assert.ok(reopened.questions.some((item) => item.kind === 'shift-uncaused'));
  assert.equal(reopened.sufficiencyNotes, undefined);
  const inaccessible = await ask([note]);
  assert.ok(!inaccessible.questions.some((item) => item.kind === 'shift-uncaused'), 'an absent or inaccessible source cannot silently supersede the visible judgment');
  assert.equal(inaccessible.sufficiencyNotes[0].nodeId, note.id);
});

test('an unrelated model revision preserves local sufficiency and exposes its original basis for reassessment', async () => {
  const beforeHash = 'a'.repeat(64);
  const afterHash = 'c'.repeat(64);
  const note = { id: 'note.local', node_type: 'understanding.note', provenance: [`written-against-model:${beforeHash}`],
    text: JSON.stringify({ data: { schema: SUFFICIENT_SCHEMA, kind: 'shift-uncaused', reason: 'The rota explains this shift.', reopenIf: 'the rota changes' } }) };
  const view = graph([note], [{ source: { kind: 'node', node_id: note.id }, target: { kind: 'anchor', anchor_kind: 'normalized_cut', anchor_id: 'feel.b' }, relation: 'about' }]);
  view.graph.source.model_hash = afterHash;
  const expanded = structuredClone(model);
  expanded.meaning_model.events.push({ id: 'unrelated', boundary: 'A distant survey with no change to the plant.' });
  const after = await readOpenQuestions({ inspectModel: async () => ({ model: expanded }), queryNarrativeGraph: async () => view },
    { modelHash: afterHash, graphHash: 'b'.repeat(64), limit: 60 });
  assert.ok(!after.questions.some((item) => item.kind === 'shift-uncaused'));
  assert.equal(after.sufficiencyNotes[0].writtenAgainstModel, beforeHash);
  assert.equal(after.sufficiencyNotes[0].reopenIf, 'the rota changes');
  assert.match(after.alwaysAsk.join(' '), /discovery lead recursively to new questions/u);
});

test('many or oversized sufficiency notes have bounded inline metadata and an explicit scoped read route', async () => {
  const nodes = Array.from({ length: 80 }, (_, i) => ({ id: `note.${i}`, node_type: 'understanding.note', text: JSON.stringify({ data: {
    schema: SUFFICIENT_SCHEMA, kind: 'shift-uncaused', reason: `Reason ${i}: ${'x'.repeat(i === 0 ? 40_000 : 4_000)}`, reopenIf: 'new relevant evidence',
  } }) }));
  const view = graph(nodes, nodes.map((node) => ({ source: { kind: 'node', node_id: node.id }, target: { kind: 'node', node_id: 'doc' }, relation: 'about' })));
  for (const limit of [1, 60]) {
    const result = await readOpenQuestions(service(view), { modelHash: 'a'.repeat(64), graphHash: 'b'.repeat(64), limit, accessScopes: ['author'] });
    assert.ok(result.sufficiencyNotes.length <= Math.min(limit, 16));
    assert.ok(Buffer.byteLength(JSON.stringify(result.sufficiencyNotes)) < 33 * 1024);
    assert.equal(result.sufficiencyNotesOmitted, nodes.length - result.sufficiencyNotes.length);
    assert.equal(result.sufficiencyNotes[0].nodeId, 'note.1', 'an oversized note is omitted, not excerpted');
    assert.equal(result.sufficiencyNotes[0].reason, JSON.parse(nodes[1].text).data.reason);
    assert.deepEqual(result.sufficiencyNotesRead.arguments, { graphHash: 'b'.repeat(64), expectedGraphHash: 'b'.repeat(64), mode: 'skeleton', includeContent: false, accessScopes: ['author'] });
    assert.match(result.sufficiencyNotesRead.next, /centerNodeId.*depth 0.*includeContent true/u);
  }
});

test('openings stop at the default depth, which is reported as a limit and can be raised', async () => {
  const lens = { schema: LENS_SCHEMA, id: 'strain', name: 'Where the strain comes from', appliesTo: ['act'], question: 'Where does the strain in {subject} come from?', why: 'It sets what fails next.',
    answers: [{ key: 'load', meaning: 'the work itself' }, { key: 'people', meaning: 'the people around it' }] };
  const reading = (id, parent, answers, conditioning = null) => ({ id, parent_event_id: parent, question: 'q', unit: 'u', answers, ...(conditioning ? { conditioning } : {}) });
  const deep = structuredClone(model);
  deep.meaning_model.normalized_cuts.push(
    reading('lens.strain.ana.a', 'ana.a', [{ key: 'load', weight: 0.9 }, { key: 'people', weight: 0.05 }, { key: 'remainder', weight: 0.05 }]),
    reading('lens.strain.ana.a.in.load', 'ana.a', [{ key: 'heat', weight: 0.9 }, { key: 'remainder', weight: 0.1 }], { cut_id: 'lens.strain.ana.a', answer_key: 'load' }));
  const view = graph([{ id: 'lens.strain', node_type: 'understanding.lens', holder: 'writer', text: JSON.stringify({ data: lens }) }]);
  const svc = { inspectModel: async () => ({ model: deep }), queryNarrativeGraph: async () => view };
  const [shallow] = (await lensQuestions(svc, { graphHash: 'b'.repeat(64), maxDepth: 1 })).lenses;
  assert.equal(shallow.openings.some((item) => item.path.length > 1), false);
  assert.equal(shallow.beyondDepthLimit.limit, 1); assert.ok(shallow.beyondDepthLimit.openings.some((item) => item.path.join('/') === 'load/heat'));
  const [raised] = (await lensQuestions(svc, { graphHash: 'b'.repeat(64), maxDepth: 3 })).lenses;
  assert.ok(raised.openings.some((item) => item.path.join('/') === 'load/heat'));
  assert.equal(lensUnit(lens).startsWith('lens:strain@'), true);
});

test('a sufficiency note covers its whole kind only when it is about a document root, and lapses when its records are gone', async () => {
  const note = (id) => ({ id, node_type: 'understanding.note', text: JSON.stringify({ data: { schema: SUFFICIENT_SCHEMA, kind: 'shift-uncaused', reason: 'Enough here.' } }) });
  const ask = async (view) => (await readOpenQuestions(service(view), { modelHash: 'a'.repeat(64), graphHash: 'b'.repeat(64), limit: 60 })).questions.some((item) => item.kind === 'shift-uncaused');
  // Its records gone, a note about them covers nothing.
  assert.equal(await ask(graph([note('note.orphan')])), true);
  // About the document root, it covers every question of its kind.
  assert.equal(await ask(graph([note('note.all')], [{ source: { kind: 'node', node_id: 'note.all' }, target: { kind: 'node', node_id: 'doc' }, relation: 'about' }])), false);
});

// The questions of a small model read with notes that each say "sufficient here" about records of it, or about the root.
const enoughAbout = (kind, records, id = `note.${kind}`) => ({ node: { id, node_type: 'understanding.note', text: JSON.stringify({ data: { schema: SUFFICIENT_SCHEMA, kind, reason: 'Enough here.' } }) },
  edges: records.map((record) => ({ source: { kind: 'node', node_id: id }, target: Array.isArray(record) ? { kind: 'anchor', anchor_kind: record[0], anchor_id: record[1] } : { kind: 'node', node_id: record }, relation: 'about' })) });
const readWith = (small, notes, more = {}) => readOpenQuestions({ inspectModel: async () => ({ model: small }), queryNarrativeGraph: async () => graph(notes.map(({ node }) => node), notes.flatMap(({ edges }) => edges)) },
  { modelHash: 'a'.repeat(64), graphHash: 'b'.repeat(64), limit: 60, ...more });
const askedOf = (small, ...notes) => readWith(small, notes);
const ofKind = (open, kind) => open.questions.filter((item) => item.kind === kind);

test('a note about one process leaves a question that only counts the processes standing, and the questions readable', async () => {
  const processes = Array.from({ length: 12 }, (_, i) => ({ id: `p.${i}` }));
  const reading = (i) => ({ id: `lens.gift.${i}`, parent_event_id: 'visit', question: 'What does this visit read as?', unit: 'reading allocation', answers: [{ key: 'gift', weight: 0.9 }, { key: 'remainder', weight: 0.1 }] });
  for (const [kind, small] of [['structure-flat', { processes, meaning_model: {} }],
    ['dependencies-missing', { processes, decomposition: [{ id: 'd.1', parent: 'p.0', child: 'p.1', kind: 'functional_refinement' }], meaning_model: {} }],
    ['readings-over-processes', { processes: processes.slice(0, 1), meaning_model: { events: [{ id: 'visit', boundary: 'A visit', interval: at(1840) }], normalized_cuts: Array.from({ length: 25 }, (_, i) => reading(i)) } }]]) {
    assert.equal(ofKind(await askedOf(small), kind).length, 1, kind);
    assert.equal(ofKind(await askedOf(small, enoughAbout(kind, [['process', 'p.0']])), kind).length, 1, kind);
  }
});

// Ana's model with a sale that two Events led to, a carter who takes part in both, and a Cut on the sale nobody described.
function sold() {
  const small = structuredClone(model); const mm = small.meaning_model;
  mm.referents.push({ id: 'carter', boundary: 'A carter' });
  mm.events.push(...[['flood', 2010], ['loan', 2011], ['sale', 2012]].map(([id, year]) => ({ id, boundary: `The ${id}`, interval: at(year) })));
  mm.event_relations.push(...['flood', 'loan'].map((id) => ({ kind: 'causes', source_event_id: id, target_event_id: 'sale' })));
  mm.event_referent_bindings = ['flood', 'loan'].map((id) => ({ binding_type: 'participant', referent_id: 'carter', target: { kind: 'event', event_id: id } }));
  mm.normalized_cuts.push({ id: 'cut.price', parent_event_id: 'sale', question: 'What does the price cover?', unit: 'share of the price', answers: [{ key: 'land', weight: 0.9 }, { key: 'remainder', weight: 0.1 }] });
  return small;
}

test('a note about the records a question concerns answers it, whichever way the question names them', async () => {
  const events = ['ana.a', 'ana.b', 'flood', 'loan', 'sale'].map((id) => ['event', id]);
  for (const [kind, records] of [['causes-unweighed', [['event', 'sale']]], ['event-undescribed', [['event', 'sale']]], ['secondary-without-life', [['referent', 'carter']]], ['place-missing', events]]) {
    assert.equal(ofKind(await askedOf(sold()), kind).length, 1, kind);
    const answered = await askedOf(sold(), enoughAbout(kind, records));
    assert.equal(ofKind(answered, kind).length, 0, kind);
    assert.equal(answered.sufficientHere, 1, kind);
    assert.equal(ofKind(await askedOf(sold(), enoughAbout(kind, [['event', 'ana.life']])), kind).length, 1, `${kind}: a note about another record leaves it open`);
  }
});

test('questions answered by a note make room for the next one of a kind that is asked a few at a time', async () => {
  const five = sold(); const mm = five.meaning_model; const kind = 'causes-unweighed';
  const sales = ['sale', 'sale.2', 'sale.3', 'sale.4', 'sale.5'];
  for (const id of sales.slice(1)) {
    mm.events.push({ id, boundary: `The ${id}`, interval: at(2012) });
    mm.event_relations.push(...['flood', 'loan'].map((source) => ({ kind: 'causes', source_event_id: source, target_event_id: id })));
  }
  assert.deepEqual(ofKind(await askedOf(five), kind).map((item) => item.event), sales.slice(0, 4));
  const answered = await askedOf(five, enoughAbout(kind, sales.slice(0, 4).map((id) => ['event', id])));
  assert.deepEqual([ofKind(answered, kind).map((item) => item.event), answered.sufficientHere], [['sale.5'], 4]);
});

test('the question where the understanding is kept stops for a note about the root, like every other kind', async () => {
  const changed = { ...sold(), revision: { number: 3 } }; const kind = 'understanding-outside';
  assert.equal((await askedOf(changed)).questions[0].kind, kind);
  const answered = await askedOf(changed, enoughAbout(kind, ['doc']));
  assert.equal(ofKind(answered, kind).length, 0);
  assert.equal(answered.counts[kind], undefined);
  assert.equal((await askedOf(changed, enoughAbout('place-missing', ['doc']))).questions[0].kind, kind, 'a note for another kind does not');
});

// A town where everything is wanting twice: two of each record that one question lists.
function town() {
  const event = (id, year, extra = {}) => ({ id, boundary: `The ${id}`, interval: at(year), ...extra });
  return { processes: ['price.coal', 'price.grain', 'road', 'well', 'mill', 'market'].map((id) => ({ id, value_type: { kind: 'scalar' } })),
    value_series: ['price.coal', 'price.grain'].map((process_id) => ({ process_id, points: [{ time: 1810, value: 1 }, { time: 1820, value: 5 }] })),
    meaning_model: { events: [event('vote', 1812), event('strike', 1814), ...[1, 2].map((n) => event(`fair.${n}`, 1814 + n, { process_ids: ['mill', 'market'] }))],
      normalized_cuts: ['vote', 'strike'].map((id) => ({ id: `cut.${id}`, unit: 'decision', parent_event_id: id, question: `What does the ${id} settle?`, answers: [{ key: 'yes', weight: 0.6 }, { key: 'remainder', weight: 0.4 }] })) } };
}

test('a note about one of the records a question lists leaves the question open for the others', async () => {
  for (const [kind, type, field, [noted, other]] of [['process-unmoved', 'process', 'processes', ['price.coal', 'price.grain']], ['process-unobserved', 'process', 'processes', ['road', 'well']],
    ['driver-undivided', 'process', 'processes', ['market', 'mill']], ['decision-undrawn', 'normalized_cut', 'cuts', ['cut.vote', 'cut.strike']], ['weights-unestimated', 'normalized_cut', 'cuts', ['cut.vote', 'cut.strike']],
    ['place-missing', 'event', 'eventIds', ['vote', 'strike']], ['event-undescribed', 'event', 'eventIds', ['vote', 'strike']]]) {
    assert.deepEqual(ofKind(await askedOf(town()), kind).map((item) => item[field]), [[noted, other]], kind);
    const [left] = ofKind(await askedOf(town(), enoughAbout(kind, [[type, noted]])), kind);
    assert.deepEqual(left?.[field], [other], kind);
    assert.ok(!left.question.includes(noted) && left.question.includes(other.replace('cut.', '')), `${kind}: ${left.question}`);
    // Every record noted, in one note or in several: the question is answered, and counted once as before.
    const answered = await askedOf(town(), enoughAbout(kind, [[type, noted]], 'note.one'), enoughAbout(kind, [[type, other]], 'note.other'));
    assert.deepEqual([ofKind(answered, kind).length, answered.sufficientHere], [0, 1], kind);
  }
});

test('a note about one of several secondary people leaves their shared question open for the others', async () => {
  const two = structuredClone(model); const mm = two.meaning_model;
  mm.referents.push({ id: 'person.bo', boundary: 'Bo Lind, a clerk', lifecycle_event_id: 'bo.life' });
  mm.events.push({ id: 'bo.life', boundary: 'Bo\'s life', interval: at(1975, 2030), participants: { subject: 'person.bo' } });
  const people = ['person.ana', 'person.bo'].map((id) => ({ id, principal: false })); const kind = 'periods-missing';
  assert.deepEqual(ofKind(await readWith(two, [], { people }), kind).map((item) => item.subject), [['person.ana', 'person.bo']]);
  const [left] = ofKind(await readWith(two, [enoughAbout(kind, [['referent', 'person.ana']])], { people }), kind);
  assert.equal(left?.subject, 'person.bo');
  const answered = await readWith(two, [enoughAbout(kind, [['referent', 'person.ana'], ['referent', 'person.bo']])], { people });
  assert.deepEqual([ofKind(answered, kind).length, answered.sufficientHere], [0, 1]);
});

test('a record of thoughts that uses no exploration kinds is asked to read itself, in its own scope', async () => {
  const ask = (nodes, edges = []) => readOpenQuestions(service(graph(nodes, edges)), { modelHash: 'a'.repeat(64), graphHash: 'b'.repeat(64), limit: 60 });
  const contained = (ids) => ids.map((id) => ({ source: { kind: 'node', node_id: 'doc' }, target: { kind: 'node', node_id: id }, family: 'structural', relation: 'contains' }));
  const revisions = Array.from({ length: 12 }, (_, index) => ({ id: `note.revision.${index}`, node_type: 'understanding.revision', text: 'Revised a passage.' }));
  const held = contained(revisions.map(({ id }) => id));
  const question = (await ask(revisions, held)).questions.find((item) => item.kind === 'understanding-forward-missing');
  assert.equal(question?.storyRootId, 'doc', 'the notes held under the document are one record');
  assert.match(question.question, /use none of the recognized exploration kinds/u);
  assert.match(question.question, /Kinds are only labels: read the records before deciding anything is missing/u);
  assert.match(question.question, /if so, say that it is sufficient here, about doc/u);
  assert.match(question.question, /a validates or invalidates link is your judgment, not a verification/u);
  const surprised = await ask([...revisions, { id: 'note.surprise', node_type: 'understanding.surprise', text: 'The owner believed her.' }], contained([...revisions.map(({ id }) => id), 'note.surprise']));
  assert.equal(surprised.counts['understanding-forward-missing'], undefined, 'one surprise is a look forward');
  assert.equal((await ask(revisions.slice(0, 5), held.slice(0, 5))).counts['understanding-forward-missing'], undefined, 'a short record is not asked');
  // A story's author reflections count as well, and each story is its own record.
  const book = (id) => ({ id, node_type: 'document', role: 'document_root' });
  const reflections = (story, kind = 'revision', count = 12) => Array.from({ length: count }, (_, index) => ({ id: `${story}.${kind}.${index}`, node_type: `storytelling.${kind}`,
    role: 'externalized_reflection', subject: story, text: 'A pass.' }));
  const predicted = await ask([book('book.a'), ...reflections('book.a'), ...reflections('book.a', 'prediction', 1)]);
  assert.equal(predicted.counts['understanding-forward-missing'], undefined, 'a story-author prediction is a look forward');
  const enough = { id: 'note.enough', node_type: 'understanding.reason', text: JSON.stringify({ data: { schema: SUFFICIENT_SCHEMA, kind: 'understanding-forward-missing', reason: 'A copy-editing pass on book A.', reopenIf: 'new construction begins' } }) };
  const two = await ask([book('book.a'), book('book.b'), ...reflections('book.a'), ...reflections('book.b'), enough],
    [{ source: { kind: 'node', node_id: 'note.enough' }, target: { kind: 'node', node_id: 'book.a' }, relation: 'about' }]);
  assert.deepEqual(two.questions.filter((item) => item.kind === 'understanding-forward-missing').map((item) => item.storyRootId), ['book.b'],
    'sufficient here about one book does not silence another');
});

test('a process recorded as a person\'s is left to the questions about them: no driver of the world, whatever its id', async () => {
  const small = structuredClone(model);
  small.processes = [{ id: 'debt', value_type: { kind: 'scalar' }, scale: { subject_referent_id: 'person.ana' } }, { id: 'mill', value_type: { kind: 'scalar' } }];
  small.meaning_model.events.push(...[2010, 2012].map((year) => ({ id: `fair.${year}`, boundary: `The fair of ${year}`, interval: at(year), process_ids: ['debt', 'mill'] })));
  assert.deepEqual(ofKind(await askedOf(small), 'driver-undivided').map((item) => item.processes), [['mill']]);
});

test('no Event is asked to move an age: the processes no Event moves are those that need one', async () => {
  const small = structuredClone(model); const points = [{ time: 1980, value: 0 }, { time: 2030, value: 50 }];
  small.processes = [{ id: 'person.ana.life', value_type: { kind: 'scalar' }, scale: { subject_referent_id: 'person.ana', person_part: 'life' } }, { id: 'price.grain', value_type: { kind: 'scalar' } }];
  small.value_series = small.processes.map(({ id }) => ({ process_id: id, points }));
  assert.deepEqual(ofKind(await askedOf(small), 'process-unmoved').map((item) => item.processes), [['price.grain']]);
});

test('what answers the review of areas is not a concept the Events are instances of, until something realizes it', async () => {
  const harvests = structuredClone(model); const mm = harvests.meaning_model; const kind = 'concepts-thin';
  mm.events.push(...[1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ id: `harvest.${n}`, boundary: `Harvest ${n} fails`, interval: at(2000 + n) })));
  const concepts = (open) => [ofKind(open, kind).length, open.depth.concepts];
  assert.deepEqual(concepts(await askedOf(harvests)), [1, 0]);
  mm.concepts = ['places', 'minds', 'world'].map((key) => ({ id: `breadth.area.${key}`, label: `Looked at: ${key}`, provenance: ['sketch: life_breadth_record by probe', `breadth-candidate:area:${key}`, 'breadth-answer:not_modeled'] }));
  assert.deepEqual(concepts(await askedOf(harvests)), [1, 0], 'three areas looked at');
  mm.concepts.push(...['famine', 'debt'].map((id) => ({ id, label: id, provenance: ['sketch: named'] })));
  mm.realizations = [{ id: 'r.1', concept_id: 'breadth.area.world' }];
  assert.deepEqual(concepts(await askedOf(harvests)), [0, 3], 'two concepts, and an answer that something realizes');
});

test('a person named in focus is among the states at a moment, also with no reading of their own yet', async () => {
  const two = structuredClone(model); const mm = two.meaning_model;
  mm.referents.push({ id: 'person.bo', boundary: 'Bo Lind, a clerk', lifecycle_event_id: 'bo.life' });
  two.processes = [{ id: 'person.bo.life', value_type: { kind: 'scalar' }, scale: { subject_referent_id: 'person.bo', person_part: 'life' } }];
  mm.events.push({ id: 'bo.life', boundary: 'Bo\'s life', interval: at(1975, 2030), participants: { subject: 'person.bo' } });
  const shown = async (...people) => (await readWith(two, [], { at: 2005, focus: { people } })).states.map((state) => state.personId);
  assert.deepEqual([await shown(), await shown('person.bo'), await shown('Bo')], [['person.ana'], ['person.ana', 'person.bo'], ['person.ana', 'person.bo']]);
  // By the name the model gives them too, which their id need not spell.
  mm.referents.push({ id: 'person.a-sa-o-berg', boundary: 'Åsa Öberg, Jr., a clerk', lifecycle_event_id: 'asa.life' });
  two.processes.push({ ...two.processes[0], id: 'person.a-sa-o-berg.life', scale: { subject_referent_id: 'person.a-sa-o-berg', person_part: 'life' } });
  mm.events.push({ id: 'asa.life', boundary: 'Åsa Öberg, Jr.\'s life', interval: at(1975, 2030), participants: { subject: 'person.a-sa-o-berg' } });
  assert.deepEqual([await shown('bo lind'), await shown('Åsa Öberg'), await shown('ÅSA ÖBERG, JR.'), await shown('Åsa')], [['person.ana', 'person.bo'], ['person.ana', 'person.a-sa-o-berg'], ['person.ana', 'person.a-sa-o-berg'], ['person.ana']]);
});
