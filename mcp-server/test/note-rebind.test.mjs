import assert from 'node:assert/strict';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';

const SERVER = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'server.ts');
const unknown = { kind: 'unknown' };
const provenance = ['note rebind test'];
// A harbor with one process, one Event that moves it, and nothing else.
const harborModel = () => ({
  schema: 'life-sim-rust-model/v1', id: 'note-harbor', time_unit: 'year', laws: [], initial_claims: [], decomposition: [], dependencies: [],
  processes: [{ id: 'harbor.debt', value_type: { kind: 'scalar', bounds: { minimum: 0, maximum: 100 } }, initial_value: { kind: 'scalar', value: 40 },
    unit: 'pounds', update_mode: 'observed', reference_frame: 'harbor', scale: { semantic_role: 'debt' }, support: ['note rebind test'], uncertainty: unknown,
    axes: [], access_scopes: [], provenance }],
  revision: { number: 0, previous_model_hash: null, provenance, reason: 'A harbor.' },
  meaning_model: {
    schema: 'life-sim-rust-meaning-model/v1', referents: [],
    events: [
      { id: 'event.world', boundary: 'The accepted world', description: 'The harbor world.', interval: { start: 1800, end: 1900 }, participants: {}, process_ids: [],
        observation_process_ids: [], region: null, substrate: null, provenance },
      { id: 'ev.ledger', boundary: 'The factor checks the winter ledger', description: 'Debts exceed expected herring tonnage.', interval: { start: 1846, end: 1846.1 },
        participants: {}, process_ids: ['harbor.debt'], observation_process_ids: [], region: null, substrate: null, provenance },
    ],
    event_referent_bindings: [],
    event_relations: [{ id: 'world.contains.ledger', kind: 'contains', source_event_id: 'event.world', target_event_id: 'ev.ledger', description: null, authority: null, uncertainty: unknown, provenance }],
    normalized_cuts: [], context_roots: [{ event_id: 'event.world', kind: 'accepted_world', provenance }],
    concepts: [], abstract_cuts: [], abstract_relations: [], encapsulation_cuts: [], physical_cuts: [], realizations: [],
  },
});

async function connect(t, addons = '') {
  const client = new Client({ name: 'note-rebind-test', version: '1' });
  const env = { ...process.env, MEANING_MODEL_ADDONS: addons };
  for (const key of ['LIFE_SIM_STATE_FILE', 'MEANING_MODEL_SURFACE', 'MEANING_MODEL_INSTRUCTIONS', 'MEANING_MODEL_SIMPLE']) delete env[key];
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [SERVER], env, stderr: 'ignore' }));
  t.after(() => client.close());
  const call = (name, args) => client.callTool({ name, arguments: args });
  const ok = async (name, args) => {
    const result = await call(name, args);
    assert.ok(!result.isError, `${name} failed: ${JSON.stringify(result.content)}`);
    return result.structuredContent;
  };
  return { call, ok };
}

const note = (nodeId, text, about) => ({ nodeId, kind: 'analysis', text, about });

test('a note can be about what was just built: the graph is bound to the newest revision of its model as the note is recorded', async (t) => {
  const { call, ok } = await connect(t);
  const { modelHash } = await ok('life_model_register', { requestId: 'reg', model: harborModel() });
  const first = await ok('life_understanding_record', { requestId: 'note-1', modelHash, holder: 'modeler', notes: [note('note.1', 'One number, one moment.', [{ record: 'process:harbor.debt' }])] });
  assert.equal('rebound' in first, false);
  // A part is opened after the graph was bound: the graph is behind the model.
  const carved = await ok('life_values_record', { requestId: 'v1', previousModelHash: modelHash, holder: 'modeler', reason: 'What the debt is made of.',
    values: [{ processId: 'harbor.debt.salt', process: { label: 'Debt for salt', unit: 'pounds', parent: 'harbor.debt' }, points: [{ time: 1840, value: 8, tag: 'inferred' }, { time: 1846, value: 30, tag: 'inferred' }] }] });
  const about = [{ record: 'process:harbor.debt.salt' }, { record: 'process:harbor.debt.salt', at: 1840 }];

  // Asked to write against the graph exactly as given, the tool binds nothing, and says as before what to do.
  const exact = await call('life_understanding_record', { requestId: 'exact', graphHash: first.graphHash, exactRevision: true, holder: 'modeler', notes: [note('note.exact', 'What is the debt for?', about)] });
  assert.equal(exact.isError, true);
  assert.match(JSON.stringify(exact.content), /names process:harbor\.debt\.salt, which is not a record of the bound model/u);

  // Otherwise the note is recorded in one step, about the new process and about one of its dated values.
  const second = await ok('life_understanding_record', { requestId: 'note-2', graphHash: first.graphHash, holder: 'modeler', notes: [note('note.2', 'What is the debt for? Salt, most of it.', about)] });
  assert.equal(second.writtenAgainstModel, carved.modelHash);
  assert.equal(second.rebound, `The graph was bound to ${modelHash.slice(0, 12)}, behind its model; it is now bound to ${carved.modelHash.slice(0, 12)}.`);
  // The same call again writes nothing new.
  const again = await ok('life_understanding_record', { requestId: 'note-2', graphHash: first.graphHash, holder: 'modeler', notes: [note('note.2', 'What is the debt for? Salt, most of it.', about)] });
  assert.equal(again.graphHash, second.graphHash);
});

test('a note that moves the graph along names the links it took, and one refused for a missing record says why and can be sent again', async (t) => {
  const { call, ok } = await connect(t);
  const { modelHash } = await ok('life_model_register', { requestId: 'reg', model: harborModel() });
  const open = (requestId, previousModelHash, part) => ok('life_values_record', { requestId, previousModelHash, holder: 'modeler', reason: 'What the debt is made of.',
    values: [{ processId: `harbor.debt.${part}`, process: { label: `Debt for ${part}`, unit: 'pounds', parent: 'harbor.debt' }, points: [{ time: 1846, value: 10, tag: 'inferred' }] }] });
  const record = (requestId, graphHash, part, extra = {}) => ({ requestId, graphHash, holder: 'modeler', notes: [note(`about.${part}`, `What is the ${part} for?`, [{ record: `process:harbor.debt.${part}` }])], ...extra });
  const first = await ok('life_understanding_record', { requestId: 'n1', modelHash, holder: 'reader', notes: [note('note.whole', 'Too thin on the ledger.', [{ record: `model:${modelHash}` }, { record: 'event:ev.ledger' }])] });

  const salt = await open('v1', modelHash, 'salt');
  const moved = await ok('life_understanding_record', record('n2', first.graphHash, 'salt'));
  assert.deepEqual(moved.droppedModelAnchorEdgeIds, ['note.whole.about.0'], 'as life_narrative_rebind names it');

  // The record is not there yet, though the model has moved on: refused. Once it is there, the same call is accepted.
  const nets = await open('v2', salt.modelHash, 'nets');
  assert.equal((await call('life_understanding_record', record('n3', moved.graphHash, 'boats'))).isError, true);
  const boats = await open('v3', nets.modelHash, 'boats');
  const accepted = await ok('life_understanding_record', record('n3', moved.graphHash, 'boats'));
  assert.equal(accepted.writtenAgainstModel, boats.modelHash);

  // A graph with a note these scopes do not show cannot be bound by this caller, and the refusal says so.
  const hidden = await ok('life_understanding_record', { ...record('n4', accepted.graphHash, 'salt', { accessScopes: ['private'], holder: 'reader' }), notes: [note('hidden', 'Not for all.', [{ record: 'event:ev.ledger' }])] });
  await open('v4', boats.modelHash, 'rope');
  const refused = await call('life_understanding_record', record('n5', hidden.graphHash, 'rope'));
  assert.match(JSON.stringify(refused.content), /names process:harbor\.debt\.rope, which is not a record of the bound model.*could not be bound to it.*complete graph/u);
});

// The engine stores a Cut's answers in the order of their keys and an Event's levels in the order of their processes, so
// each new one moves those after it.
const debtCut = (weights) => ({ id: 'cut.debt', parent_event_id: 'ev.ledger', question: 'What is the debt for?', unit: 'share of the pounds owed',
  answers: Object.entries({ ...weights, remainder: 0 }).map(([key, weight]) => ({ key, weight })), provenance });
const level = (processId, value) => ({ process_id: processId, holder: 'modeler', level: 'mean', value, tag: 'inferred' });

test('a note on one answer of a Cut, or on one level of an Event, stays on it as the model changes', async (t) => {
  const { ok } = await connect(t);
  const model = harborModel();
  model.processes.push({ ...model.processes[0], id: 'harbor.catch', unit: 'barrels', scale: { semantic_role: 'catch' } });
  const ledger = (levels) => ({ ...model.meaning_model.events[1], process_ids: ['harbor.catch', 'harbor.debt'], levels });
  const revise = (requestId, previousModelHash, weights, levels) => ok('life_model_revise', { requestId, previousModelHash,
    change: { reason: 'What the debt is made of.', upsert: { events: [ledger(levels)], normalized_cuts: [debtCut(weights)] } } });
  const linked = async (graphHash) => (await ok('life_understanding_read', { graphHash, accessScopes: ['author'], nodeIds: ['note.salt', 'note.level'] }))
    .notes.map((item) => item.linksOut[0].target);
  const { modelHash } = await ok('life_model_register', { requestId: 'reg', model });
  const first = await revise('m1', modelHash, { nets: 0.4, salt: 0.6 }, [level('harbor.debt', 40)]);
  const written = await ok('life_understanding_record', { requestId: 'n1', modelHash: first.modelHash, holder: 'modeler', notes: [
    note('note.salt', 'Salt is most of it.', [{ record: 'cut:cut.debt', path: '/answers/2' }]),
    note('note.level', 'Forty is more than the year can bear.', [{ record: 'event:ev.ledger', path: '/levels/0/value' }])] });

  // An answer and a level that sort before them: both notes stay on what they were written about.
  const more = await revise('m2', first.modelHash, { boats: 0.1, nets: 0.3, salt: 0.6 }, [level('harbor.catch', 12), level('harbor.debt', 40)]);
  const moved = await ok('life_narrative_rebind', { requestId: 'b1', graphHash: written.graphHash, modelHash: more.modelHash, accessScopes: ['author'] });
  assert.deepEqual(await linked(moved.graphHash), ['normalized_cut:cut.debt/answers/3', 'event:ev.ledger/levels/1/value']);
  assert.deepEqual(moved.remappedItemAnchors, [
    { edgeId: 'note.level.about.0', record: 'event:ev.ledger', item: 'harbor.debt held by modeler', fromPath: '/levels/0/value', toPath: '/levels/1/value' },
    { edgeId: 'note.salt.about.0', record: 'normalized_cut:cut.debt', item: 'salt', fromPath: '/answers/2', toPath: '/answers/3' }]);

  // Taken out of the model, they leave the notes on the Cut and on the Event, and the graph still follows its model.
  const fewer = await revise('m3', more.modelHash, { boats: 0.5, nets: 0.5 }, [level('harbor.catch', 12)]);
  const kept = await ok('life_narrative_rebind', { requestId: 'b2', graphHash: moved.graphHash, modelHash: fewer.modelHash, accessScopes: ['author'] });
  assert.deepEqual(await linked(kept.graphHash), ['normalized_cut:cut.debt', 'event:ev.ledger']);
  assert.deepEqual(kept.removedItemAnchors.map(({ edgeId, item, formerPath }) => [edgeId, item, formerPath]),
    [['note.level.about.0', 'harbor.debt held by modeler', '/levels/1/value'], ['note.salt.about.0', 'salt', '/answers/3']]);
  const check = await ok('life_revision_check', kept.revisionCheck.arguments);
  assert.deepEqual(check.notes.map((item) => item.nodeId).sort(), ['note.level', 'note.salt']);
});

test('a note on one child of a cut, or on one process of an Event, stays on it as the model changes', async (t) => {
  const { ok } = await connect(t);
  const model = harborModel(); const ledger = model.meaning_model.events[1];
  model.processes.push({ ...model.processes[0], id: 'harbor.catch', unit: 'barrels', scale: { semantic_role: 'catch' } });
  model.meaning_model.referents = ['house', 'attic', 'cellar', 'kitchen'].map((id) => ({ id, boundary: `The ${id}`, continuity_criterion: 'the same walls', provenance }));
  model.meaning_model.concepts = ['debt', 'favour', 'loan', 'wage'].map((id) => ({ id, provenance }));
  for (const id of ['ev.sum', 'ev.check', 'ev.sign']) {
    model.meaning_model.events.push({ id, boundary: `Step ${id}`, process_ids: [], provenance });
    model.meaning_model.event_relations.push({ ...model.meaning_model.event_relations[0], id: `ledger.contains.${id}`, source_event_id: 'ev.ledger', target_event_id: id });
  }
  const records = (rooms, kinds, steps, processes) => ({
    encapsulation_cuts: [{ id: 'house.rooms', parent_referent_id: 'house', lens: 'rooms', provenance, children: rooms.map(([referent_id, start]) => ({ relation: 'part', referent_id, interval: { start, end: 1900 }, provenance })) }],
    abstract_cuts: [{ id: 'debt.kinds', parent_concept_id: 'debt', child_concept_ids: kinds, lens: 'kinds', provenance }],
    physical_cuts: [{ id: 'ledger.steps', parent_event_id: 'ev.ledger', child_event_ids: steps, kind: 'sequential', lens: 'steps', provenance }],
    events: [{ ...ledger, process_ids: processes }] });
  const revise = (requestId, previousModelHash, upsert) => ok('life_model_revise', { requestId, previousModelHash, change: { reason: 'What there is.', upsert } });
  const { modelHash } = await ok('life_model_register', { requestId: 'reg', model });
  const first = await revise('m1', modelHash, records([['cellar', 1800], ['kitchen', 1800]], ['loan', 'wage'], ['ev.sum', 'ev.sign'], ['harbor.debt']));
  const about = { room: ['encapsulation_cut:house.rooms', '/children/1/referent_id'], kind: ['abstract_cut:debt.kinds', '/child_concept_ids/0'], step: ['physical_cut:ledger.steps', '/child_event_ids/1'], process: ['event:ev.ledger', '/process_ids/0'] };
  const written = await ok('life_understanding_record', { requestId: 'n1', modelHash: first.modelHash, holder: 'modeler', notes: Object.entries(about).map(([id, [record, path]]) => note(`note.${id}`, `About one ${id}.`, [{ record, path }])) });
  const linked = async (graphHash) => (await ok('life_understanding_read', { graphHash, accessScopes: ['author'], nodeIds: Object.keys(about).map((id) => `note.${id}`) })).notes.map((item) => item.linksOut[0].target);

  // Others come before them, and the kitchen turns out to be younger than the house.
  const more = await revise('m2', first.modelHash, records([['attic', 1800], ['cellar', 1800], ['kitchen', 1820]], ['favour', 'loan', 'wage'], ['ev.sum', 'ev.check', 'ev.sign'], ['harbor.catch', 'harbor.debt']));
  const moved = await ok('life_narrative_rebind', { requestId: 'b1', graphHash: written.graphHash, modelHash: more.modelHash, accessScopes: ['author'] });
  assert.deepEqual(await linked(moved.graphHash), ['encapsulation_cut:house.rooms/children/2/referent_id', 'abstract_cut:debt.kinds/child_concept_ids/1', 'physical_cut:ledger.steps/child_event_ids/2', 'event:ev.ledger/process_ids/1']);
  assert.deepEqual(moved.remappedItemAnchors.map((item) => item.item).sort(), ['ev.sign', 'harbor.debt', 'kitchen', 'loan']);

  const fewer = await revise('m3', more.modelHash, records([['attic', 1800], ['cellar', 1800]], ['favour', 'wage'], ['ev.sum', 'ev.check'], ['harbor.catch']));
  const kept = await ok('life_narrative_rebind', { requestId: 'b2', graphHash: moved.graphHash, modelHash: fewer.modelHash, accessScopes: ['author'] });
  assert.deepEqual(await linked(kept.graphHash), Object.values(about).map(([record]) => record));
  assert.deepEqual(kept.removedItemAnchors.map((item) => item.item).sort(), ['ev.sign', 'harbor.debt', 'kitchen', 'loan']);
});

test('a note on one of two stays of the same person stays on it when its dates are corrected', async (t) => {
  const { ok } = await connect(t);
  const model = harborModel();
  model.meaning_model.referents = ['house', 'anna', 'ben'].map((id) => ({ id, boundary: id, continuity_criterion: 'the same one', provenance }));
  const stays = (list) => ({ encapsulation_cuts: [{ id: 'house.people', parent_referent_id: 'house', lens: 'who lives there', provenance, children: list.map(([referent_id, start, end]) => ({ relation: 'contains', referent_id, interval: { start, end }, provenance })) }] });
  const { modelHash } = await ok('life_model_register', { requestId: 'reg', model });
  const revise = async (requestId, previousModelHash, list) => {
    const revised = await ok('life_model_revise', { requestId, previousModelHash, change: { reason: 'Who lives there.', upsert: stays(list) } });
    const { model: now } = await ok('life_model_inspect', { modelHash: revised.modelHash, includeDefinition: true });
    return { modelHash: revised.modelHash, children: now.meaning_model.encapsulation_cuts[0].children.map((child) => [child.referent_id, child.interval.start]) };
  };
  const first = await revise('m1', modelHash, [['anna', 1801, 1810], ['anna', 1815, 1820], ['ben', 1802, 1820]]);
  const written = await ok('life_understanding_record', { requestId: 'n1', modelHash: first.modelHash, holder: 'modeler',
    notes: first.children.map(([who, start], index) => note(`note.${who}.${start}`, 'About this stay.', [{ record: 'encapsulation_cut:house.people', path: `/children/${index}` }])) });
  const stayOf = async (graphHash, { children }) => Object.fromEntries((await ok('life_understanding_read', { graphHash, accessScopes: ['author'], nodeIds: first.children.map(([who, start]) => `note.${who}.${start}`) })).notes
    .map((item) => [item.id, children[/children\/(\d+)/u.exec(item.linksOut[0].target)?.[1]]?.join(' ') ?? 'the whole cut']));

  // Only the first stay's dates change: what the exact dates find is left out of the search for the one they do not.
  const second = await revise('m2', first.modelHash, [['anna', 1803, 1810], ['anna', 1815, 1820], ['ben', 1802, 1820]]);
  const moved = await ok('life_narrative_rebind', { requestId: 'b1', graphHash: written.graphHash, modelHash: second.modelHash, accessScopes: ['author'] });
  assert.deepEqual(await stayOf(moved.graphHash, second), { 'note.anna.1801': 'anna 1803', 'note.anna.1815': 'anna 1815', 'note.ben.1802': 'ben 1802' });
  assert.equal(moved.removedItemAnchors, undefined);

  // Both change, as when the border between them is corrected: each is the one it shares the most time with.
  const third = await revise('m3', second.modelHash, [['anna', 1804, 1812], ['anna', 1812, 1820], ['ben', 1802, 1820]]);
  const kept = await ok('life_narrative_rebind', { requestId: 'b2', graphHash: moved.graphHash, modelHash: third.modelHash, accessScopes: ['author'] });
  assert.deepEqual(await stayOf(kept.graphHash, third), { 'note.anna.1801': 'anna 1804', 'note.anna.1815': 'anna 1812', 'note.ben.1802': 'ben 1802' });
  assert.equal(kept.removedItemAnchors, undefined);
  // The first is taken out, the second corrected and a third added: as many as before, but not the same ones.
  const next = async (requestId, graphHash, before, list) => { const revised = await revise(`m-${requestId}`, before.modelHash, list); return { ...revised, ...await ok('life_narrative_rebind', { requestId, graphHash, modelHash: revised.modelHash, accessScopes: ['author'] }) }; };
  const fourth = await next('b3', kept.graphHash, third, [['anna', 1813, 1819], ['anna', 1822, 1825], ['ben', 1802, 1820]]);
  assert.deepEqual(await stayOf(fourth.graphHash, fourth), { 'note.anna.1801': 'the whole cut', 'note.anna.1815': 'anna 1813', 'note.ben.1802': 'ben 1802' });
  // Again so, and the corrected one now begins before the one that was taken out had ended.
  const fifth = await next('b4', fourth.graphHash, fourth, [['anna', 1818, 1826], ['anna', 1827, 1830], ['ben', 1802, 1820]]);
  assert.deepEqual(await stayOf(fifth.graphHash, fifth), { 'note.anna.1801': 'the whole cut', 'note.anna.1815': 'the whole cut', 'note.ben.1802': 'ben 1802' });
});

test('a graph follows its model with every node, also one that only a link to the model ties to it', async (t) => {
  const { ok } = await connect(t, 'construction-archive');
  const { modelHash } = await ok('life_model_register', { requestId: 'reg', model: harborModel() });
  const first = await ok('life_understanding_record', { requestId: 'n1', modelHash, holder: 'modeler', notes: [note('note.debt', 'One number, one moment.', [{ record: 'process:harbor.debt' }])] });
  const node = (node_id) => ({ kind: 'node', node_id }); const model = { kind: 'anchor', anchor_kind: 'model', anchor_id: modelHash };
  const link = (id, source, target, family = 'grounding') => ({ id, source, target, family, relation: 'about', provenance });
  const review = (id) => ({ id, node_type: 'modeling_review', role: 'metadata', text: 'Too thin on the ledger.', holder: 'reader', epistemic_status: 'externalized_assessment', evidence_type: 'estimate',
    authority: { source: 'reader', weight: 1 }, provenance });
  const { graphHash } = await ok('life_narrative_batch', { requestId: 'b1', previousGraphHash: first.graphHash, narrativeBatch: { schema: 'life-sim-rust-narrative-batch/v1', previous_graph_hash: first.graphHash,
    reason: 'Reviews of the whole model.', provenance, add_nodes: [review('review.1'), review('review.2')],
    add_edges: [link('about.model', node('review.1'), { ...model, path: '/processes/0' }), link('about.review', node('review.2'), node('review.1'), 'semantic'), link('from.model', model, node('note.debt'))] } });
  const revise = (requestId, previousModelHash, id) => ok('life_model_revise', { requestId, previousModelHash, change: { reason: `Name ${id}.`, upsert: { concepts: [{ id, label: id, differentia: [`what sets ${id} apart`], provenance }] } } });
  const links = async (hash) => Object.fromEntries((await ok('life_narrative_query', { graphHash: hash, mode: 'full', includeContent: true, accessScopes: ['author'] })).edges.map((edge) => [edge.id, edge]));

  // The link that alone holds the reviews in the graph names the model by its id from here on; the other one is dropped.
  const second = await revise('m2', modelHash, 'debt');
  const moved = await ok('life_narrative_rebind', { requestId: 'r1', graphHash, modelHash: second.modelHash, accessScopes: ['author'] });
  assert.deepEqual(moved.droppedModelAnchorEdgeIds, ['from.model']);
  assert.deepEqual(moved.remappedModelAnchors, [{ edgeId: 'about.model', from: `model:${modelHash}/processes/0`, to: 'model:note-harbor' }]);
  const kept = (await links(moved.graphHash))['about.model'];
  assert.deepEqual(kept.target, { kind: 'anchor', anchor_kind: 'model', anchor_id: 'note-harbor', path: null });
  assert.deepEqual(kept.provenance, [...provenance, `linked-at-model:${modelHash}/processes/0`], 'the revision it was written about is kept');

  const third = await revise('m3', second.modelHash, 'salt');
  const again = await ok('life_narrative_rebind', { requestId: 'r2', graphHash: moved.graphHash, modelHash: third.modelHash, accessScopes: ['author'] });
  assert.equal('remappedModelAnchors' in again, false);
  assert.deepEqual((await links(again.graphHash))['about.model'], kept);
});

test('a link moved by hand to another dated value stays on it as the model changes', async (t) => {
  const { ok } = await connect(t, 'construction-archive');
  const { modelHash } = await ok('life_model_register', { requestId: 'reg', model: harborModel() });
  const valued = await ok('life_values_record', { requestId: 'v1', previousModelHash: modelHash, holder: 'modeler', reason: 'What was owed.',
    values: [{ processId: 'harbor.debt', points: [1840, 1846, 1850].map((time, index) => ({ time, value: 10 * index, tag: 'inferred' })) }] });
  const noted = await ok('life_understanding_record', { requestId: 'n1', modelHash: valued.modelHash, holder: 'modeler', notes: [note('note.worst', 'The worst year.', [{ record: 'process:harbor.debt', at: 1840 }])] });
  const accessScopes = ['author'];
  const at = async (graphHash) => (await ok('life_understanding_read', { graphHash, accessScopes, nodeIds: ['note.worst'] })).notes[0].linksOut[0].valuePoint.at;
  const whole = async (graphHash) => ok('life_narrative_query', { graphHash, accessScopes, mode: 'full', includeContent: true, forRevision: true });
  const revision = (graph, previousGraphHash) => ({ number: graph.revision.number + 1, previous_graph_hash: previousGraphHash, reason: 'The note is about another year.', provenance });
  const follow = async (id, previousModelHash, graphHash) => {
    const { modelHash: next } = await ok('life_model_revise', { requestId: `m.${id}`, previousModelHash, change: { reason: `Name ${id}.`, upsert: { concepts: [{ id, label: id, differentia: [`what sets ${id} apart`], provenance }] } } });
    return ok('life_narrative_rebind', { requestId: `r.${id}`, graphHash, modelHash: next, accessScopes });
  };

  const { graph, edges } = await whole(noted.graphHash);
  const link = edges.find((edge) => edge.id === 'note.worst.about.0');
  const corrected = await ok('life_narrative_revise', { requestId: 'c1', previousGraphHash: noted.graphHash, accessScopes,
    change: { revision: revision(graph, noted.graphHash), upsertEdges: [{ ...link, target: { ...link.target, path: '/points/1' } }] } });
  assert.equal(await at(corrected.graphHash), 1846);
  const moved = await follow('debt', valued.modelHash, corrected.graphHash);
  assert.equal(await at(moved.graphHash), 1846);
  assert.equal('remappedValueSeriesAnchors' in moved, false, 'no value moved');

  // The same, with the graph given complete.
  const { graph: { id, revision: held, source }, roots, nodes, edges: now } = await whole(moved.graphHash);
  const again = await ok('life_narrative_revise', { requestId: 'c2', previousGraphHash: moved.graphHash, narrativeGraph: { schema: 'life-sim-rust-narrative-graph/v1', id, source, roots, nodes,
    revision: revision({ revision: held }, moved.graphHash), edges: now.map((edge) => (edge.id === link.id ? { ...edge, target: { ...edge.target, path: '/points/2' } } : edge)) } });
  assert.equal(await at((await follow('salt', moved.modelHash, again.graphHash)).graphHash), 1850);
});
