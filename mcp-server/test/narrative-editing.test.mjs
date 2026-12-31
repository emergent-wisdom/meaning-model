import assert from 'node:assert/strict';
import test from 'node:test';
import { LifeSimulationService } from '../src/service.mjs';
import { editNarrativeGraph, narrativeEditSchema } from '../src/narrative-editing.mjs';
import { checkProseDrift } from '../src/construction-record.mjs';
import { checkRevision } from '../src/revision-check.mjs';
import { noEventLinkDeclaration } from '../src/narrative-grounding.mjs';

const provenance = ['native narrative editing integration test'];
const noLinkReason = 'Structural fixture prose has no modeled Event depiction.';
const endpoint = (nodeId) => ({ kind: 'node', node_id: nodeId });
const scopes = ['author', 'secret'];
const byId = (records, id) => records.find((record) => record.id === id);
const leaf = (id, text) => ({ id, node_type: 'paragraph', role: 'story_passage', text,
  epistemic_status: 'fictional_canon', evidence_type: 'fictional_canon',
  authority: { source: 'author', weight: 1 }, render: 'include', training: 'include',
  provenance: [...provenance, noEventLinkDeclaration(text, noLinkReason, 'fixture-author')] });
const container = (id, role = 'metadata') => ({ id, node_type: 'section', role,
  epistemic_status: 'fictional_artifact', evidence_type: 'fictional_canon',
  render: 'exclude', training: 'exclude', provenance });
const edge = (id, from, to, relation, order, access_scopes = []) => ({ id, source: endpoint(from), target: endpoint(to),
  family: relation === 'contains' || relation === 'next' ? 'structural' : 'semantic', relation,
  ...(order === undefined ? {} : { order }), access_scopes, provenance });

async function fixture(t, alter = () => {}, alterModel = () => {}) {
  const service = new LifeSimulationService();
  t.after(() => service.close());
  await service.initialize();
  const modelDefinition = {
    schema: 'life-sim-rust-model/v1', id: 'narrative-editing-model', time_unit: 'day',
    revision: { number: 0, reason: 'Test graph edits over one fixed model.', provenance },
    processes: [{ id: 'signal', value_type: { kind: 'scalar', bounds: { minimum: 0, maximum: 1 } },
      initial_value: { kind: 'scalar', value: 0.5 }, uncertainty: { kind: 'exact' },
      unit: 'fraction', provenance, support: ['world'], access_scopes: [] }],
    decomposition: [], dependencies: [], laws: [], initial_claims: [],
  };
  alterModel(modelDefinition);
  const model = await service.registerModel({ requestId: 'model', model: modelDefinition });
  const definition = { schema: 'life-sim-rust-narrative-graph/v1', id: 'editable-graph',
    revision: { number: 0, reason: 'Test immutable narrative editing.', provenance },
    source: { kind: 'model', model_hash: model.modelHash }, roots: ['book'],
    nodes: [container('book', 'document_root'), container('chapter.one'), container('chapter.two'),
      leaf('p1', 'First.\n\nSecond.'), leaf('p2', 'Third.'), leaf('p3', 'Fourth.'), leaf('q1', 'Elsewhere.'),
      { ...container('private.note'), text: 'Keep this unrelated private note.',
        authority: { source: 'author', weight: 1 }, access_scopes: ['secret'] },
      ...['review.scene', 'review.about'].map((id) => ({ ...container(id, 'externalized_reflection'),
        text: 'A scoped assessment of the previous version.', holder: 'author', subject: 'chapter.one',
        authority: { source: 'author', weight: 1 }, access_scopes: ['author'] }))],
    edges: [edge('book.one', 'book', 'chapter.one', 'contains', 0), edge('book.two', 'book', 'chapter.two', 'contains', 1),
      edge('book.private', 'book', 'private.note', 'contains', 2, ['secret']),
      edge('one.p1', 'chapter.one', 'p1', 'contains', 0), edge('one.p2', 'chapter.one', 'p2', 'contains', 1),
      edge('one.p3', 'chapter.one', 'p3', 'contains', 2), edge('two.q1', 'chapter.two', 'q1', 'contains', 0),
      edge('one.review', 'chapter.one', 'review.scene', 'reviewed_by', undefined, ['author']),
      edge('book.review', 'book', 'review.about', 'reviewed_by', undefined, ['author']),
      edge('review.about.p2', 'review.about', 'p2', 'about', undefined, ['author']),
      { id: 'p1.anchor', source: endpoint('p1'), target: { kind: 'anchor', anchor_kind: 'model', anchor_id: model.modelHash, path: '/id' },
        family: 'grounding', relation: 'grounded_in', explanation: 'Keep this exact model reference.', provenance }],
  };
  alter(definition);
  // Fixture variants can change plain prose before registration. Declare that
  // final fixture text explicitly; production never renews an old declaration.
  for (const node of definition.nodes) if (node.provenance?.some((item) => item.startsWith('meaning-model:no-event-link/v1:'))) {
    node.provenance = node.provenance.filter((item) => !item.startsWith('meaning-model:no-event-link/v1:'));
    node.provenance.push(noEventLinkDeclaration(node.text, noLinkReason, 'fixture-author'));
  }
  const registered = await service.registerNarrativeGraph({ requestId: 'graph', narrativeGraph: definition });
  const read = (graphHash = registered.graphHash, accessScopes = scopes) => service.queryNarrativeGraph({
    graphHash, expectedGraphHash: graphHash, mode: 'full', includeContent: true, accessScopes });
  const render = (graphHash = registered.graphHash, accessScopes = scopes) => service.renderNarrativeGraph({
    graphHash, expectedGraphHash: graphHash, rootIds: ['book'], accessScopes });
  const history = () => service.backend.call('list_narrative_revisions', { narrative_history: { graph_id: definition.id } });
  const input = (operations, overrides = {}) => ({ requestId: 'edit', graphHash: registered.graphHash,
    accessScopes: scopes, reason: 'Make an explicit structural edit.',
    operations: operations.map((operation) => {
      const originals = operation.nodeIds ?? [operation.nodeId];
      const hasEventLinks = definition.edges.some((item) => originals.includes(item.source?.node_id)
        && item.relation === 'renders' && item.target?.anchor_kind === 'event');
      if (modelDefinition.meaning_model && (hasEventLinks || originals.every((id) => !byId(definition.nodes, id)))) return operation;
      if (operation.kind === 'split') return { ...operation, parts: operation.parts.map((part) => ({ noLinkReason, ...part })) };
      if (['merge', 'replace_text'].includes(operation.kind)) return { noLinkReason, ...operation };
      return operation;
    }), ...overrides });
  return { service, registered, model, definition, read, render, history, input };
}

test('split preserves exact prose, native next traversal, anchors, scopes, and immutable history', async (t) => {
  const f = await fixture(t, (graph) => {
    graph.nodes.push(leaf('continuation', 'A continuation.'));
    graph.edges.push(edge('p1.next', 'p1', 'continuation', 'next', 0));
  });
  const before = await f.read();
  const renderedBefore = await f.render();
  assert.ok(['', null].includes(byId(before.nodes, 'book').text), 'normalized textless containers are editable');
  const input = f.input([{ kind: 'split', nodeId: 'p1', parts: [{ id: 'p1.a', text: 'First.' }, { id: 'p1.b', text: 'Second.' }] }]);
  const result = await editNarrativeGraph(f.service, input);
  const after = await f.read(result.graphHash);
  assert.equal(result.snapshotHash, f.registered.snapshotHash);
  assert.equal(after.graph.revision.number, 1);
  assert.equal(after.graph.revision.previous_graph_hash, f.registered.graphHash);
  assert.equal((await f.render(result.graphHash)).text, renderedBefore.text);
  assert.equal(byId(after.nodes, 'p1').render, 'exclude');
  assert.equal(byId(after.nodes, 'p1').training, 'exclude');
  assert.equal(byId(after.nodes, 'p1').text, byId(before.nodes, 'p1').text);
  assert.deepEqual(byId(after.nodes, 'p1.a').authority, byId(before.nodes, 'p1').authority);
  assert.deepEqual(byId(after.nodes, 'p1.a').access_scopes, byId(before.nodes, 'p1').access_scopes);
  assert.deepEqual(byId(after.edges, 'p1.anchor'), byId(before.edges, 'p1.anchor'));
  assert.equal(byId(after.edges, 'p1.next').source.node_id, 'p1.b');
  assert.equal(after.edges.filter((item) => item.relation === 'split_from').length, 2);
  assert.ok(result.affectedReviewNodeIds.includes('review.scene'), 'ancestor scene review needs refreshing');
  assert.ok(result.affectedReviewNodeIds.includes('review.about'), 'whole-document review also needs refreshing');
  assert.equal(result.semanticVerification, false);
  assert.equal(result.semanticLinkReassignment, false);
  assert.deepEqual(await f.read(), before);
  assert.deepEqual(await editNarrativeGraph(f.service, input), result, 'identical retry reuses the same receipt');
  await assert.rejects(editNarrativeGraph(f.service, { ...input, reason: 'A changed reason with the same request ID.' }), /already bound to a different/);
  assert.equal((await f.history()).revisions.length, 2);

  const revised = await editNarrativeGraph(f.service, f.input([
    { kind: 'replace_text', nodeId: 'p1.a', expectedText: 'First.', text: 'Changed first.' },
  ], { requestId: 'edit-one-child', graphHash: result.graphHash }));
  const revisedView = await f.read(revised.graphHash);
  assert.equal((await f.render(revised.graphHash)).text, renderedBefore.text.replace('First.', 'Changed first.'));
  assert.deepEqual(byId(revisedView.nodes, 'p1.b'), byId(after.nodes, 'p1.b'));
  assert.deepEqual(byId(revisedView.nodes, 'review.scene'), byId(after.nodes, 'review.scene'));
  assert.ok(revised.affectedReviewNodeIds.includes('review.scene'));
  assert.equal((await f.render(result.graphHash)).text, renderedBefore.text);
});

test('merge retains original IDs and semantic evidence as history without rendering duplicate prose', async (t) => {
  const f = await fixture(t, (graph) => {
    for (const id of ['one.p1', 'one.p2']) {
      const item = byId(graph.edges, id);
      item.access_scopes = ['author'];
      item.explanation = 'A private ordering choice.';
    }
  });
  const before = await f.read();
  const publicBefore = await f.render(undefined, []);
  const result = await editNarrativeGraph(f.service, f.input([{ kind: 'merge', nodeIds: ['p1', 'p2'], mergedNodeId: 'merged' }]));
  const after = await f.read(result.graphHash);
  assert.equal((await f.render(result.graphHash)).text, (await f.render()).text);
  assert.equal((await f.render(result.graphHash, [])).text, publicBefore.text, 'private placements stay private');
  assert.equal(byId(after.nodes, 'merged').text, 'First.\n\nSecond.\n\nThird.');
  assert.deepEqual(byId(after.nodes, 'merged').access_scopes, ['author'], 'combined text inherits private ordering access');
  assert.equal(byId((await f.read(result.graphHash, [])).nodes, 'merged'), undefined, 'public queries cannot expose the private combination');
  await assert.rejects(f.service.renderNarrativeGraph({ graphHash: result.graphHash, rootIds: ['merged'], accessScopes: [] }),
    /unknown or inaccessible/, 'explicit-root rendering cannot bypass private ordering access');
  for (const id of ['p1', 'p2']) {
    assert.equal(byId(after.nodes, id).text, byId(before.nodes, id).text);
    assert.equal(byId(after.nodes, id).render, 'exclude');
    assert.equal(byId(after.nodes, id).training, 'exclude');
    assert.ok(after.edges.some((item) => item.relation === 'merged_from' && item.source.node_id === 'merged' && item.target.node_id === id));
  }
  const placement = after.edges.find((item) => item.relation === 'contains' && item.source.node_id === 'chapter.one' && item.target.node_id === 'merged');
  assert.deepEqual(placement.access_scopes, ['author']);
  assert.equal(placement.explanation, 'A private ordering choice.');
  assert.deepEqual(byId(after.edges, 'p1.anchor'), byId(before.edges, 'p1.anchor'));
  assert.deepEqual(byId(after.edges, 'review.about.p2'), byId(before.edges, 'review.about.p2'));
  assert.deepEqual(byId(after.nodes, 'private.note'), byId(before.nodes, 'private.note'));
  assert.deepEqual(byId(after.edges, 'book.private'), byId(before.edges, 'book.private'));
  assert.deepEqual(result.affectedReviewNodeIds, ['review.about', 'review.scene']);
  assert.deepEqual([...result.directlyAffectedReviewNodeIds, ...result.ancestorReviewNodeIds].sort(), result.affectedReviewNodeIds, 'direct and ancestor review lists partition the affected reviews');
  assert.ok(result.directlyAffectedReviewNodeIds.every((id) => !result.ancestorReviewNodeIds.includes(id)));
  assert.ok(result.changedEdgeIds.includes('one.p1'), 'removed placements are explicit in the receipt');
  assert.deepEqual(await f.read(), before);
  assert.ok(!after.edges.some((item) => item.source.node_id === 'merged' && item.relation === 'contains'),
    'merged history uses lineage links so the new node remains an editable leaf');
  const split = await editNarrativeGraph(f.service, f.input([
    { kind: 'split', nodeId: 'merged', parts: [{ id: 'merged.a', text: 'First.\n\nSecond.' }, { id: 'merged.b', text: 'Third.' }] },
  ], { requestId: 'split-merged', graphHash: result.graphHash }));
  assert.equal((await f.render(split.graphHash)).text, (await f.render()).text);
  assert.equal((await f.render(split.graphHash, [])).text, publicBefore.text);
});

test('passages written into different parts merge once they lie side by side; records about different subjects do not', async (t) => {
  // life_passage_write gives a passage the part it was written into as its subject, and a move leaves it.
  const wrote = (node_type) => (graph) => { for (const [id, subject] of [['p2', 'chapter.one'], ['q1', 'chapter.two']]) Object.assign(byId(graph.nodes, id), { node_type, subject }); };
  const operations = [{ kind: 'move', nodeId: 'q1', parentNodeId: 'chapter.one', index: 2 }, { kind: 'merge', nodeIds: ['p2', 'q1'], mergedNodeId: 'p2.q1' }];
  const f = await fixture(t, wrote('document.passage'));
  const result = await editNarrativeGraph(f.service, f.input(operations));
  const merged = byId((await f.read(result.graphHash)).nodes, 'p2.q1');
  assert.deepEqual([merged.text, merged.subject], ['Third.\n\nElsewhere.', 'chapter.one']);
  assert.equal((await f.render(result.graphHash)).text, 'First.\n\nSecond.\n\nThird.\n\nElsewhere.\n\nFourth.');
  const other = await fixture(t, wrote('paragraph'));
  await assert.rejects(editNarrativeGraph(other.service, other.input(operations)), /Merge requires compatible roles/u);
});

test('move, reorder and replacement compose into one successor while preserving IDs and subtrees', async (t) => {
  const f = await fixture(t, (graph) => {
    graph.nodes.push(leaf('nested.a', 'Nested A.'), leaf('nested.b', 'Nested B.'));
    byId(graph.nodes, 'p3').render = 'exclude';
    graph.edges.push(edge('p3.a', 'p3', 'nested.a', 'contains', 0), edge('a.next.b', 'nested.a', 'nested.b', 'next', 0));
    // Both nodes are in the moved contains subtree; the internal next edge is retained.
    graph.edges.push(edge('p3.b', 'p3', 'nested.b', 'contains', 1));
  });
  const before = await f.read();
  const result = await editNarrativeGraph(f.service, f.input([
    { kind: 'move', nodeId: 'p3', parentNodeId: 'chapter.two', index: 1 },
    { kind: 'reorder', parentNodeId: 'chapter.one', nodeIds: ['p2', 'p1'] },
    { kind: 'replace_text', nodeId: 'p2', expectedText: 'Third.', text: 'Third, revised.' },
  ]));
  const after = await f.read(result.graphHash);
  assert.equal(after.graph.revision.number, 1);
  assert.equal((await f.history()).revisions.length, 2, 'no intermediate partial graphs are stored');
  assert.deepEqual(after.nodes.map((item) => item.id), before.nodes.map((item) => item.id));
  assert.equal(byId(after.edges, 'one.p3').source.node_id, 'chapter.two');
  assert.equal(byId(after.edges, 'one.p3').order, 1);
  assert.equal(byId(after.edges, 'one.p2').order, 0);
  assert.equal(byId(after.edges, 'one.p1').order, 1);
  assert.deepEqual(byId(after.edges, 'p3.a'), byId(before.edges, 'p3.a'));
  assert.deepEqual(byId(after.edges, 'a.next.b'), byId(before.edges, 'a.next.b'));
  assert.equal((await f.render(result.graphHash)).text, 'Third, revised.\n\nFirst.\n\nSecond.\n\nElsewhere.\n\nNested A.\n\nNested B.');
  assert.deepEqual(await f.read(), before);
});

test('explicit split mappings preserve selected Event, process and incoming cognitive links through edits and revision checks', async (t) => {
  const anchor = (id, nodeId, kind, recordId, relation = 'renders', access_scopes = []) => ({
    id, source: endpoint(nodeId), target: { kind: 'anchor', anchor_kind: kind, anchor_id: recordId },
    family: 'grounding', relation, access_scopes, explanation: 'An authored connection.', provenance,
  });
  const f = await fixture(t, (graph) => {
    graph.edges.push(anchor('p1.first', 'p1', 'event', 'first'), anchor('p1.second', 'p1', 'event', 'second'),
      anchor('p1.process', 'p1', 'process', 'signal', 'expresses', ['author']),
      edge('understanding.interprets', 'review.scene', 'p1', 'interprets', undefined, ['author']));
  }, (model) => {
    model.meaning_model = { schema: 'life-sim-rust-meaning-model/v1', events: ['first', 'second'].map((id, index) => ({
      id, boundary: `The ${id} event.`, interval: { start: index, end: index + 0.5 }, process_ids: ['signal'], provenance,
    })) };
  });
  const before = await f.read();
  const assignments = [
    { edgeId: 'p1.first', successorNodeIds: ['p1.a'] },
    { edgeId: 'p1.second', successorNodeIds: ['p1.b'] },
    { edgeId: 'p1.process', successorNodeIds: ['p1.a', 'p1.b'] },
    { edgeId: 'understanding.interprets', successorNodeIds: ['p1.b'] },
    { edgeId: 'p1.anchor', successorNodeIds: [] },
  ];
  const input = f.input([{ kind: 'split', nodeId: 'p1',
    parts: [{ id: 'p1.a', text: 'First.' }, { id: 'p1.b', text: 'Second.' }], linkAssignments: assignments }]);
  const split = await editNarrativeGraph(f.service, input);
  const after = await f.read(split.graphHash);
  assert.equal(split.semanticLinkReassignment, true);
  assert.deepEqual(split.unresolvedSemanticLinks, []);
  assert.equal(split.semanticLinksNextStep, undefined);
  assert.deepEqual(split.semanticLinkAssignments.map(({ edgeId, successorNodeIds }) => ({ edgeId, successorNodeIds }))
    .sort((a, b) => a.edgeId.localeCompare(b.edgeId)), assignments.toSorted((a, b) => a.edgeId.localeCompare(b.edgeId)));
  for (const assignment of split.semanticLinkAssignments) {
    const original = byId(before.edges, assignment.edgeId);
    assert.equal(assignment.keptOriginal, true, 'omitting keepOriginal preserves the existing copy behavior');
    assert.deepEqual(byId(after.edges, assignment.edgeId), original, 'original testimony stays untouched');
    for (const [index, edgeId] of assignment.successorEdgeIds.entries()) {
      const copied = byId(after.edges, edgeId);
      const side = assignment.editedEndpoints[0];
      assert.deepEqual(copied[side], endpoint(assignment.successorNodeIds[index]));
      assert.deepEqual(copied[side === 'source' ? 'target' : 'source'], original[side === 'source' ? 'target' : 'source']);
      for (const field of ['family', 'relation', 'explanation', 'access_scopes']) assert.deepEqual(copied[field], original[field], field);
      assert.ok(original.provenance.every((item) => copied.provenance.includes(item)));
      assert.ok(copied.provenance.includes(`link-assignment:${original.id}`));
    }
  }
  assert.deepEqual(after.edges.filter((item) => item.relation === 'renders' && item.source.node_id === 'p1.a').map((item) => item.target.anchor_id), ['first']);
  assert.deepEqual(after.edges.filter((item) => item.relation === 'renders' && item.source.node_id === 'p1.b').map((item) => item.target.anchor_id), ['second']);
  const privateCopies = split.semanticLinkAssignments.filter((item) => ['p1.process', 'understanding.interprets'].includes(item.edgeId)).flatMap((item) => item.successorEdgeIds);
  const publicView = await f.read(split.graphHash, []);
  assert.ok(privateCopies.every((edgeId) => !byId(publicView.edges, edgeId)), 'copying cannot broaden the link audience');
  assert.deepEqual(await f.read(), before);
  assert.deepEqual(await editNarrativeGraph(f.service, input), split, 'assignment receipts remain idempotent');

  const revised = await editNarrativeGraph(f.service, f.input([
    { kind: 'replace_text', nodeId: 'p1.a', expectedText: 'First.', text: 'First, told in more detail.' },
    { kind: 'reorder', parentNodeId: 'p1', nodeIds: ['p1.b', 'p1.a'] },
  ], { requestId: 'revise-split', graphHash: split.graphHash }));
  const revisedView = await f.read(revised.graphHash);
  for (const edgeId of split.semanticLinkAssignments.flatMap((item) => item.successorEdgeIds)) {
    assert.deepEqual(byId(revisedView.edges, edgeId), byId(after.edges, edgeId), 'length and order do not detach identity');
  }
  const { model } = await f.service.inspectModel({ modelHash: f.model.modelHash, includeDefinition: true });
  model.revision = { number: 1, previous_model_hash: f.model.modelHash, reason: 'Revise only the first Event.', provenance };
  model.meaning_model.events.find((event) => event.id === 'first').description = 'The first event is now described differently.';
  const changed = await f.service.reviseModel({ requestId: 'model-revision', previousModelHash: f.model.modelHash, model });
  const check = await checkRevision(f.service, { graphHash: revised.graphHash, fromModelHash: f.model.modelHash,
    toModelHash: changed.modelHash, accessScopes: scopes });
  assert.deepEqual(check.passages.map((item) => item.nodeId), ['p1.a'], 'only the selected successor depicts the changed Event');
  assert.ok(!(check.unlinkedPassages?.nodeIds ?? []).some((id) => ['p1.a', 'p1.b'].includes(id)));
});

test('merge can assign incoming and outgoing semantic links without broadening private placement', async (t) => {
  const f = await fixture(t, (graph) => {
    for (const id of ['one.p1', 'one.p2']) byId(graph.edges, id).access_scopes = ['author'];
    graph.edges.push(edge('p2.echo', 'p2', 'q1', 'echoes', undefined, ['author']));
  });
  const before = await f.read();
  const result = await editNarrativeGraph(f.service, f.input([{ kind: 'merge', nodeIds: ['p1', 'p2'], mergedNodeId: 'merged',
    linkAssignments: ['p1.anchor', 'review.about.p2', 'p2.echo'].map((edgeId) => ({ edgeId, successorNodeIds: ['merged'] })) }]));
  const after = await f.read(result.graphHash);
  assert.deepEqual(result.unresolvedSemanticLinks, []);
  assert.deepEqual(byId(after.nodes, 'merged').access_scopes, ['author']);
  const incoming = result.semanticLinkAssignments.find((item) => item.edgeId === 'review.about.p2');
  assert.deepEqual(incoming.editedEndpoints, ['target']);
  assert.equal(byId(after.edges, incoming.successorEdgeIds[0]).source.node_id, 'review.about');
  assert.equal(byId(after.edges, incoming.successorEdgeIds[0]).target.node_id, 'merged');
  assert.ok(result.affectedReviewNodeIds.includes('review.about'));
  for (const assignment of result.semanticLinkAssignments) assert.deepEqual(byId(after.edges, assignment.edgeId), byId(before.edges, assignment.edgeId));
  const publicView = await f.read(result.graphHash, []);
  assert.ok(result.semanticLinkAssignments.flatMap((item) => item.successorEdgeIds).every((id) => !byId(publicView.edges, id)));
  assert.equal((await f.render(result.graphHash)).text, (await f.render()).text);
});

test('omitted link mappings remain unresolved while an explicit empty mapping keeps the current parent link', async (t) => {
  const f = await fixture(t);
  const split = { kind: 'split', nodeId: 'p1', parts: [{ id: 'p1.a', text: 'First.' }, { id: 'p1.b', text: 'Second.' }] };
  const omitted = await editNarrativeGraph(f.service, f.input([split]));
  assert.deepEqual(omitted.unresolvedSemanticLinks.map(({ edgeId, reason, successorNodeIds }) => ({ edgeId, reason, successorNodeIds })),
    [{ edgeId: 'p1.anchor', reason: 'unassigned', successorNodeIds: ['p1.a', 'p1.b'] }]);
  assert.deepEqual(omitted.semanticLinkAssignments, []);
  assert.match(omitted.semanticLinksNextStep, /current containers after a split/);
  const intentional = await editNarrativeGraph(f.service, f.input([{ ...split, linkAssignments: [{ edgeId: 'p1.anchor', successorNodeIds: [] }] }], { requestId: 'intentional' }));
  assert.deepEqual(intentional.unresolvedSemanticLinks, []);
  assert.equal(intentional.semanticLinkReassignment, false);
  assert.deepEqual(intentional.semanticLinkAssignments[0].successorEdgeIds, []);
  assert.equal(intentional.semanticLinkAssignments[0].keptOriginal, true);
  assert.ok((await f.read(intentional.graphHash)).edges.some((edge) => edge.id === 'p1.anchor'), '[] keeps the connection on the current parent');
});

test('explicit link moves preserve predecessor evidence and support repeated nested splits with links kept at either level', async (t) => {
  const originalText = 'First.\n\nSecond.\n\nThird detail.';
  const f = await fixture(t, (graph) => {
    byId(graph.nodes, 'p1').text = originalText;
    graph.edges.push(edge('p1.explains', 'p1', 'q1', 'explains', undefined, ['author']),
      edge('review.interprets.p1', 'review.scene', 'p1', 'interprets', undefined, ['author']));
  });
  const before = await f.read();
  const renderedBefore = (await f.render()).text;
  const input = f.input([{ kind: 'split', nodeId: 'p1',
    parts: [{ id: 'p1.a', text: 'First.' }, { id: 'p1.b', text: 'Second.\n\nThird detail.' }],
    linkAssignments: [
      { edgeId: 'p1.anchor', successorNodeIds: [], keepOriginal: true },
      { edgeId: 'p1.explains', successorNodeIds: ['p1.b'], keepOriginal: false },
      { edgeId: 'review.interprets.p1', successorNodeIds: ['p1.b'], keepOriginal: false },
    ] }]);
  const first = await editNarrativeGraph(f.service, input);
  const afterFirst = await f.read(first.graphHash);
  assert.deepEqual(first.unresolvedSemanticLinks, []);
  const moved = first.semanticLinkAssignments.filter((assignment) => !assignment.keptOriginal);
  assert.equal(moved.length, 2);
  for (const assignment of moved) {
    const original = byId(before.edges, assignment.edgeId);
    const replacement = byId(afterFirst.edges, assignment.successorEdgeIds[0]);
    assert.equal(byId(afterFirst.edges, assignment.edgeId), undefined, 'the current graph has only the selected replacement');
    assert.ok(first.changedEdgeIds.includes(assignment.edgeId), 'the receipt includes removed original edge IDs');
    assert.equal(replacement[assignment.editedEndpoints[0]].node_id, 'p1.b');
    for (const field of ['family', 'relation', 'explanation', 'access_scopes']) assert.deepEqual(replacement[field], original[field]);
    const otherSide = assignment.editedEndpoints[0] === 'source' ? 'target' : 'source';
    assert.deepEqual(replacement[otherSide], original[otherSide]);
    assert.ok(original.provenance.every((item) => replacement.provenance.includes(item)));
    assert.ok(replacement.provenance.includes(`link-assignment:${original.id}`));
  }
  assert.deepEqual(byId(afterFirst.edges, 'p1.anchor'), byId(before.edges, 'p1.anchor'));
  assert.equal((await f.render(first.graphHash)).text, renderedBefore);
  assert.deepEqual(await f.read(), before, 'moving links leaves the immutable predecessor intact');
  assert.deepEqual(await editNarrativeGraph(f.service, input), first, 'link moves are idempotent');
  const publicView = await f.read(first.graphHash, []);
  assert.ok(moved.every((assignment) => !byId(publicView.edges, assignment.successorEdgeIds[0])), 'moves preserve private scopes');

  const outgoingId = moved.find((assignment) => assignment.edgeId === 'p1.explains').successorEdgeIds[0];
  const incomingId = moved.find((assignment) => assignment.edgeId === 'review.interprets.p1').successorEdgeIds[0];
  const second = await editNarrativeGraph(f.service, f.input([{ kind: 'split', nodeId: 'p1.b',
    parts: [{ id: 'p1.b.i', text: 'Second.' }, { id: 'p1.b.ii', text: 'Third detail.' }],
    linkAssignments: [{ edgeId: outgoingId, successorNodeIds: ['p1.b.i'], keepOriginal: false }],
  }], { requestId: 'nested-split', graphHash: first.graphHash }));
  const afterSecond = await f.read(second.graphHash);
  assert.equal(byId(afterSecond.nodes, 'p1').text, originalText);
  assert.equal(byId(afterSecond.nodes, 'p1.b').text, 'Second.\n\nThird detail.');
  for (const nodeId of ['p1', 'p1.b']) assert.equal(byId(afterSecond.nodes, nodeId).render, 'exclude');
  for (const nodeId of ['p1.a', 'p1.b.i', 'p1.b.ii']) assert.equal(byId(afterSecond.nodes, nodeId).render, 'include');
  assert.ok(afterSecond.edges.some((item) => item.relation === 'contains' && item.source.node_id === 'p1' && item.target.node_id === 'p1.b'));
  assert.ok(afterSecond.edges.some((item) => item.relation === 'contains' && item.source.node_id === 'p1.b' && item.target.node_id === 'p1.b.i'));
  assert.deepEqual(byId(afterSecond.edges, 'p1.anchor'), byId(before.edges, 'p1.anchor'));
  assert.deepEqual(byId(afterSecond.edges, incomingId), byId(afterFirst.edges, incomingId), 'an omitted incoming link stays on the nested parent');
  assert.deepEqual(second.unresolvedSemanticLinks.map((item) => item.edgeId), [incomingId]);
  assert.equal(byId(afterSecond.edges, outgoingId), undefined);
  const nestedOutgoing = byId(afterSecond.edges, second.semanticLinkAssignments[0].successorEdgeIds[0]);
  assert.equal(nestedOutgoing.source.node_id, 'p1.b.i');
  assert.equal((await f.render(second.graphHash)).text, renderedBefore, 'retained parent text is not rendered twice');
  assert.deepEqual(await f.read(first.graphHash), afterFirst);

  const extended = await editNarrativeGraph(f.service, f.input([
    { kind: 'replace_text', nodeId: 'p1.b.i', expectedText: 'Second.', text: 'Second, with more detail.' },
    { kind: 'reorder', parentNodeId: 'p1.b', nodeIds: ['p1.b.ii', 'p1.b.i'] },
  ], { requestId: 'grow-and-reorder-nested-part', graphHash: second.graphHash }));
  const afterExtended = await f.read(extended.graphHash);
  assert.equal((await f.render(extended.graphHash)).text,
    renderedBefore.replace('Second.\n\nThird detail.', 'Third detail.\n\nSecond, with more detail.'));
  for (const edgeId of ['p1.anchor', incomingId, nestedOutgoing.id]) assert.deepEqual(byId(afterExtended.edges, edgeId), byId(afterSecond.edges, edgeId));
  assert.equal((await f.render()).text, renderedBefore);
});

test('invalid mappings cannot partly edit the graph or assign unrelated, structural, or lineage edges', async (t) => {
  const f = await fixture(t, (graph) => {
    graph.edges.push({ ...edge('p1.lineage', 'p1', 'q1', 'derived_from'), family: 'revision' });
  });
  const before = await f.read();
  const mapping = { edgeId: 'p1.anchor', successorNodeIds: ['p1.a'] };
  const invalid = [
    [{ ...mapping, edgeId: 'missing' }], [{ ...mapping, edgeId: 'book.review' }],
    [{ ...mapping, edgeId: 'one.p1' }], [{ ...mapping, edgeId: 'p1.lineage' }],
    [mapping, mapping], [{ ...mapping, successorNodeIds: ['p1.a', 'p1.a'] }],
    [{ ...mapping, successorNodeIds: ['p2'] }], [{ ...mapping, successorNodeIds: ['p1'] }],
    [{ ...mapping, successorNodeIds: [], keepOriginal: false }],
  ];
  for (const linkAssignments of invalid) await assert.rejects(editNarrativeGraph(f.service, f.input([
    { kind: 'replace_text', nodeId: 'q1', expectedText: 'Elsewhere.', text: 'Must not be stored.' },
    { kind: 'split', nodeId: 'p1', parts: [{ id: 'p1.a', text: 'First.' }, { id: 'p1.b', text: 'Second.' }], linkAssignments },
  ])), /Link assignment|Assigned edge IDs/);
  assert.deepEqual(await f.read(), before);
  assert.equal((await f.history()).revisions.length, 1);
});

test('links between merged originals require an explicit graph revision instead of guessing both endpoints', async (t) => {
  const f = await fixture(t, (graph) => graph.edges.push(edge('p1.p2', 'p1', 'p2', 'contrasts_with')));
  const merge = { kind: 'merge', nodeIds: ['p1', 'p2'], mergedNodeId: 'merged' };
  await assert.rejects(editNarrativeGraph(f.service, f.input([{ ...merge,
    linkAssignments: [{ edgeId: 'p1.p2', successorNodeIds: ['merged'] }] }])), /both endpoints/);
  assert.equal((await f.history()).revisions.length, 1);
  const omitted = await editNarrativeGraph(f.service, f.input([merge]));
  assert.equal(omitted.unresolvedSemanticLinks.find((item) => item.edgeId === 'p1.p2').reason, 'both_endpoints_edited');
  const intentional = await editNarrativeGraph(f.service, f.input([{ ...merge,
    linkAssignments: [{ edgeId: 'p1.p2', successorNodeIds: [] }] }], { requestId: 'retire-contrast' }));
  assert.ok(!intentional.unresolvedSemanticLinks.some((item) => item.edgeId === 'p1.p2'));
  const after = await f.read(intentional.graphHash);
  assert.equal(after.edges.filter((edge) => edge.relation === 'contrasts_with').length, 1);
  assert.deepEqual(byId(after.edges, 'p1.p2'), byId((await f.read()).edges, 'p1.p2'));
});

test('partial scopes, stale text, conflicting requests and a late invalid operation cannot erase or partly update a graph', async (t) => {
  const f = await fixture(t);
  const before = await f.read();
  const replace = { kind: 'replace_text', nodeId: 'p2', expectedText: 'Third.', text: 'New.' };
  for (const accessScopes of [[], ['author'], ['secret']]) {
    await assert.rejects(editNarrativeGraph(f.service, f.input([replace], { accessScopes })), /incomplete scoped view/);
  }
  await assert.rejects(editNarrativeGraph(f.service, f.input([{ ...replace, expectedText: 'An obsolete sentence.' }])), /Text changed/);
  await assert.rejects(editNarrativeGraph(f.service, f.input([replace,
    { kind: 'move', nodeId: 'chapter.one', parentNodeId: 'p1', index: 0 },
  ])), /own subtree/);
  assert.deepEqual(await f.read(), before);
  assert.equal((await f.history()).revisions.length, 1);
  const result = await editNarrativeGraph(f.service, f.input([replace]));
  await assert.rejects(editNarrativeGraph(f.service, f.input([
    { ...replace, text: 'Temporary.' }, { ...replace, expectedText: 'Temporary.' },
  ])), /already bound to a different/, 'request identity includes operations even if final prose is identical');
  const after = await f.read(result.graphHash);
  assert.deepEqual(byId(after.nodes, 'private.note'), byId(before.nodes, 'private.note'));
  assert.deepEqual(byId(after.edges, 'book.private'), byId(before.edges, 'book.private'));
  assert.equal((await f.history()).revisions.length, 2);
});

test('ambiguous structural edits are refused before an immutable successor is stored', async (t) => {
  const f = await fixture(t);
  const cases = [
    [{ kind: 'split', nodeId: 'p1', parts: [{ id: 'a', text: 'First.' }, { id: 'b', text: 'Changed.' }] }],
    [{ kind: 'split', nodeId: 'p1', parts: [{ id: 'p2', text: 'First.' }, { id: 'b', text: 'Second.' }] }],
    [{ kind: 'split', nodeId: 'chapter.one', parts: [{ id: 'a', text: 'First.' }, { id: 'b', text: 'Second.' }] }],
    [{ kind: 'merge', nodeIds: ['p1', 'p3'], mergedNodeId: 'merged' }],
    [{ kind: 'merge', nodeIds: ['p2', 'p1'], mergedNodeId: 'merged' }],
    [{ kind: 'reorder', parentNodeId: 'chapter.one', nodeIds: ['p1', 'p2'] }],
    [{ kind: 'move', nodeId: 'book', parentNodeId: 'chapter.one', index: 0 }],
    [{ kind: 'move', nodeId: 'p1', parentNodeId: 'chapter.two', index: 99 }],
  ];
  for (const operations of cases) await assert.rejects(editNarrativeGraph(f.service, f.input(operations)));
  assert.equal((await f.history()).revisions.length, 1);
  assert.throws(() => narrativeEditSchema.parse(f.input([{ kind: 'replace_text', nodeId: 'p1', text: 'Missing read guard.' }])));
});

test('merge refuses unequal scopes and reorder/move refuse shared or crossing-next topology', async (t) => {
  const scoped = await fixture(t, (graph) => { byId(graph.edges, 'one.p1').access_scopes = ['author']; });
  await assert.rejects(editNarrativeGraph(scoped.service, scoped.input([
    { kind: 'merge', nodeIds: ['p1', 'p2'], mergedNodeId: 'merged' },
  ])), /placement scopes/);
  const disjoint = await fixture(t, (graph) => {
    for (const id of ['p1', 'p2']) byId(graph.nodes, id).access_scopes = ['writer'];
    for (const id of ['one.p1', 'one.p2']) byId(graph.edges, id).access_scopes = ['editor'];
  });
  await assert.rejects(editNarrativeGraph(disjoint.service, disjoint.input([
    { kind: 'merge', nodeIds: ['p1', 'p2'], mergedNodeId: 'merged' },
  ], { accessScopes: [...scopes, 'writer', 'editor'] })), /disjoint node and placement audiences/);
  const linked = await fixture(t, (graph) => { graph.edges.push(edge('p1.next', 'p1', 'q1', 'next', 0)); });
  await assert.rejects(editNarrativeGraph(linked.service, linked.input([
    { kind: 'merge', nodeIds: ['p1', 'p2'], mergedNodeId: 'merged' },
  ])), /incident next/);
  await assert.rejects(editNarrativeGraph(linked.service, linked.input([
    { kind: 'reorder', parentNodeId: 'book', nodeIds: ['chapter.two', 'chapter.one', 'private.note'] },
  ])), /subtree boundary/);
  await assert.rejects(editNarrativeGraph(linked.service, linked.input([
    { kind: 'move', nodeId: 'chapter.one', parentNodeId: 'chapter.two', index: 0 },
  ])), /subtree boundary/);
  const shared = await fixture(t, (graph) => { graph.edges.push(edge('two.p1', 'chapter.two', 'p1', 'contains', 1)); });
  await assert.rejects(editNarrativeGraph(shared.service, shared.input([
    { kind: 'move', nodeId: 'chapter.one', parentNodeId: 'chapter.two', index: 0 },
  ])), /shared/);
  await assert.rejects(editNarrativeGraph(shared.service, shared.input([
    { kind: 'reorder', parentNodeId: 'chapter.one', nodeIds: ['p3', 'p2', 'p1'] },
  ])), /one contains parent/);
  for (const f of [scoped, disjoint, linked, shared]) assert.equal((await f.history()).revisions.length, 1);
});

test('the edit helper rejects a mismatched full projection before requesting any mutation', async (t) => {
  const f = await fixture(t);
  const view = await f.read();
  let writes = 0;
  const proxy = { queryNarrativeGraph: async () => ({ ...view, graph_hash: 'f'.repeat(64) }),
    reviseNarrativeGraph: async () => { writes++; throw new Error('Unexpected mutation.'); },
    reviseNarrativeGraphByDelta: async () => { writes++; throw new Error('Unexpected mutation.'); } };
  await assert.rejects(editNarrativeGraph(proxy, f.input([
    { kind: 'replace_text', nodeId: 'p2', expectedText: 'Third.', text: 'New.' },
  ])), /exact full graph/);
  const unsafe = structuredClone(view);
  byId(unsafe.edges, 'book.private').order = Number.MAX_SAFE_INTEGER + 1;
  proxy.queryNarrativeGraph = async () => unsafe;
  await assert.rejects(editNarrativeGraph(proxy, f.input([
    { kind: 'replace_text', nodeId: 'p2', expectedText: 'Third.', text: 'New.' },
  ])), /exact safe integers/, 'an unrelated native u64 order must never be silently rounded during full reconstruction');
  assert.equal(writes, 0);
});

test('move rejects destination sequencing that would bypass its requested insertion position', async (t) => {
  const f = await fixture(t, (graph) => { graph.edges.push(edge('p1.next.p2', 'p1', 'p2', 'next', 0)); });
  const before = await f.read();
  const renderedBefore = await f.render();
  await assert.rejects(editNarrativeGraph(f.service, f.input([
    { kind: 'move', nodeId: 'q1', parentNodeId: 'chapter.one', index: 1 },
  ])), /subtree boundary/);
  assert.deepEqual(await f.read(), before);
  assert.equal((await f.render()).text, renderedBefore.text);
  assert.equal((await f.history()).revisions.length, 1);
});

test('a hidden edge alone prevents full replacement, and complete access preserves it', async (t) => {
  const f = await fixture(t, (graph) => { graph.edges.push(edge('private.semantic', 'p1', 'p2', 'supports', undefined, ['editor'])); });
  const partial = await f.read();
  assert.equal(partial.nodes.length, partial.graph.node_count);
  assert.equal(partial.edges.length, partial.graph.edge_count - 1);
  const operations = [{ kind: 'replace_text', nodeId: 'p2', expectedText: 'Third.', text: 'New.' }];
  await assert.rejects(editNarrativeGraph(f.service, f.input(operations)), /incomplete scoped view/);
  assert.equal((await f.history()).revisions.length, 1);
  const fullScopes = [...scopes, 'editor'];
  const before = await f.read(undefined, fullScopes);
  const result = await editNarrativeGraph(f.service, f.input(operations, { accessScopes: fullScopes }));
  const after = await f.read(result.graphHash, fullScopes);
  assert.deepEqual(byId(after.edges, 'private.semantic'), byId(before.edges, 'private.semantic'));
});

test('merging under a private parent keeps its previously private ordering out of public queries', async (t) => {
  const f = await fixture(t, (graph) => { byId(graph.nodes, 'chapter.one').access_scopes = ['author']; });
  const before = await f.render(undefined, []);
  const result = await editNarrativeGraph(f.service, f.input([
    { kind: 'merge', nodeIds: ['p1', 'p2'], mergedNodeId: 'merged' },
  ]));
  assert.deepEqual(byId((await f.read(result.graphHash)).nodes, 'merged').access_scopes, ['author']);
  assert.equal(byId((await f.read(result.graphHash, [])).nodes, 'merged'), undefined);
  assert.equal((await f.render(result.graphHash, [])).text, before.text);
  await assert.rejects(f.service.renderNarrativeGraph({ graphHash: result.graphHash, rootIds: ['merged'], accessScopes: [] }),
    /unknown or inaccessible/);
});

test('editing only the document root lists whole-document reviews as ancestor reviews', async (t) => {
  const f = await fixture(t, (definition) => {
    definition.nodes.find((node) => node.id === 'book').text = '# Old title';
    definition.nodes.find((node) => node.id === 'book').authority = { source: 'author', weight: 1 };
    definition.edges.push(edge('review.scene.book', 'review.scene', 'book', 'about', undefined, ['author']));
  });
  const result = await editNarrativeGraph(f.service, f.input([{ kind: 'replace_text', nodeId: 'book', expectedText: '# Old title', text: '# New title' }]));
  assert.deepEqual(result.changedNodeIds, ['book']);
  assert.deepEqual(result.directlyAffectedReviewNodeIds, [], 'a title edit is not direct evidence for whole-document reviews');
  assert.ok(result.ancestorReviewNodeIds.includes('review.about'), 'reviewed_by from the root needs the lighter check');
  assert.ok(result.ancestorReviewNodeIds.includes('review.scene'), 'about the root needs the lighter check');
});

test('an edit names the records that still quote the text it removed', async (t) => {
  // Found by the 2026-09-23 instruction test: notes and plans kept quoting sentences a revision had cut.
  const f = await fixture(t, (graph) => {
    byId(graph.nodes, 'p2').text = 'The door was new to him that night.';
    graph.nodes.push({ ...container('plan.note', 'externalized_reflection'), node_type: 'understanding.plan', holder: 'author', access_scopes: ['author'],
      authority: { source: 'author', weight: 1 }, text: 'The turn rests on "The door was new to him that night."' });
    graph.edges.push(edge('plan.about', 'plan.note', 'p2', 'about', undefined, ['author']));
  });
  const result = await editNarrativeGraph(f.service, f.input([
    { kind: 'replace_text', nodeId: 'p2', expectedText: 'The door was new to him that night.', text: 'He had never had to lock it.' }]));
  assert.deepEqual(result.recordsQuotingRemovedText.map((record) => record.id), ['plan.note']);
  assert.match(result.recordsNextStep, /still quote text the prose no longer has/);
  // The same drift is found later from the history alone.
  const drift = await checkProseDrift(f.service, { graphHash: result.graphHash, accessScopes: scopes });
  assert.deepEqual(drift.recordsQuotingRemovedText.map((record) => record.id), ['plan.note']);
  assert.equal(drift.revisionsRead, 2);
  const unrelated = await editNarrativeGraph(f.service, f.input([{ kind: 'replace_text', nodeId: 'p3', expectedText: 'Fourth.', text: 'Fourth, again.' }],
    { requestId: 'edit-2', graphHash: result.graphHash }));
  assert.deepEqual(unrelated.recordsQuotingRemovedText, []);
});

test('drift is found after a split too: split containers keep old text that is not prose', async (t) => {
  // From the branch review: containers left by a split still held the cut sentence, so the cut went unseen.
  const f = await fixture(t, (graph) => {
    byId(graph.nodes, 'p2').text = 'The door was new to him that night.\n\nHe had never had to lock it before.';
    graph.nodes.push({ ...container('plan.note', 'externalized_reflection'), node_type: 'understanding.plan', holder: 'author', access_scopes: ['author'],
      authority: { source: 'author', weight: 1 }, text: 'The turn rests on "He had never had to lock it before."' });
    graph.edges.push(edge('plan.about', 'plan.note', 'p2', 'about', undefined, ['author']));
  });
  const split = await editNarrativeGraph(f.service, f.input([{ kind: 'split', nodeId: 'p2', parts: [{ id: 'p2.a', text: 'The door was new to him that night.' }, { id: 'p2.b', text: 'He had never had to lock it before.' }] }]));
  const cut = await editNarrativeGraph(f.service, f.input([{ kind: 'replace_text', nodeId: 'p2.b', expectedText: 'He had never had to lock it before.', text: 'He stood there.' }],
    { requestId: 'cut', graphHash: split.graphHash }));
  assert.deepEqual(cut.recordsQuotingRemovedText.map((record) => record.id), ['plan.note']);
  const drift = await checkProseDrift(f.service, { graphHash: cut.graphHash, accessScopes: scopes });
  assert.deepEqual(drift.recordsQuotingRemovedText.map((record) => record.id), ['plan.note']);
});

test('a small edit above 8 MiB preserves the complete graph and still bounds the request and its change', async (t) => {
  const block = 'x'.repeat(1_048_576);
  const large = Array.from({ length: 8 }, (_, i) => leaf('long.' + i, block));
  const links = large.map(({ id }, i) => edge('in.' + id, 'chapter.two', id, 'contains', i + 1));
  const f = await fixture(t, (graph) => {
    graph.nodes.push(...large.slice(0, 4));
    graph.edges.push(...links.slice(0, 4));
  });
  const { graphHash } = await f.service.applyNarrativeBatch({ requestId: 'extend', previousGraphHash: f.registered.graphHash,
    narrativeBatch: { schema: 'life-sim-rust-narrative-batch/v1', previous_graph_hash: f.registered.graphHash,
      reason: 'Finish the chapter in a second batch.', provenance, add_nodes: large.slice(4), add_edges: links.slice(4) } });
  const before = await f.read(graphHash);
  assert.ok(Buffer.byteLength(JSON.stringify(before.nodes)) > 8 * 1024 * 1024);
  const edit = f.input([{ kind: 'replace_text', nodeId: 'p2', expectedText: 'Third.', text: 'Three.' }], { graphHash });
  await assert.rejects(editNarrativeGraph(f.service, { ...edit, accessScopes: ['author'] }), /incomplete scoped view/);
  const result = await editNarrativeGraph(f.service, edit);
  assert.equal(result.snapshotHash, f.registered.snapshotHash);
  assert.deepEqual(result.changedNodeIds, ['p2']);
  const after = await f.read(result.graphHash);
  assert.equal(byId(after.nodes, 'p2').text, 'Three.');
  assert.deepEqual(after.edges, before.edges);
  assert.deepEqual(after.nodes.filter((v) => v.id !== 'p2'), before.nodes.filter((v) => v.id !== 'p2'));
  assert.deepEqual(await f.read(graphHash), before);
  assert.deepEqual(await editNarrativeGraph(f.service, edit), result);

  // A short merge request can expand into a large change by copying text from existing nodes.
  const merge = f.input([{ kind: 'merge', nodeIds: large.map((v) => v.id), mergedNodeId: 'combined' }],
    { graphHash: result.graphHash, requestId: 'oversized-merge' });
  await assert.rejects(editNarrativeGraph(f.service, merge), /exceeds 8 MiB/);
  assert.equal(f.service.narrativeRevisionReceipt(merge.requestId), null);
  const replacements = large.map(({ id, text }) => ({ kind: 'replace_text', nodeId: id, expectedText: text, text: 'Short.' }));
  await assert.rejects(editNarrativeGraph({}, f.input(replacements)), /exceeds 8 MiB/);
});
