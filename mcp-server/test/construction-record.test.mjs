// The construction record on the real engine: descriptions, understanding notes linked to model
// records (including Cuts), reviews held by their reviewers, the outline and the replay.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { LifeSimulationService } from '../src/service.mjs';
import { exportConstructionHistory, importConstructionHistory, outlineModel, readNotes, recordReview, recordUnderstanding, replayConstruction, understandingRecordSchema } from '../src/construction-record.mjs';
import { rebindNarrativeGraph } from '../src/narrative-rebind.mjs';
import { applyNarrativeDefinitionDelta } from '../src/narrative-delta.mjs';
import { passageWriteSuccessor } from '../src/passage-write.mjs';

const sha256 = (text) => createHash('sha256').update(text).digest('hex');
const scopes = ['author'];

async function setup(t) {
  const markdown = await readFile(new URL('../../docs/examples/MINIMAL-MODEL-AND-GRAPH.md', import.meta.url), 'utf8');
  const [, registerRequest, graphRequest] = [...markdown.matchAll(/```json\n([\s\S]*?)```/g)].map((match) => JSON.parse(match[1]));
  const service = new LifeSimulationService();
  t.after(() => service.close());
  await service.initialize();
  // Start from a model whose Cut-bearing state Event is not yet described.
  const model = structuredClone(registerRequest.model);
  delete model.meaning_model.events.find((event) => event.id === 'event.ada.state.h06').description;
  await assert.rejects(service.registerModel({ requestId: 'strict', model, requireDescribedNumbers: true }), /Undescribed: event\.ada\.state\.h06 \(cut:cut\.ada\.h06\.attention\)/);
  const registered = await service.registerModel({ requestId: 'model', model });
  assert.deepEqual(registered.descriptionCoverage.undescribedNumbers, [{ eventId: 'event.ada.state.h06', carries: ['cut:cut.ada.h06.attention'] }]);
  const graph = structuredClone(graphRequest.narrativeGraph);
  graph.source.model_hash = registered.modelHash;
  graph.nodes.push({ id: 'passage.1', node_type: 'passage', role: 'story_passage', text: 'The offer came at six. Ada read it twice before the first customers.',
    render: 'include', training: 'exclude', epistemic_status: 'fictional_artifact', evidence_type: 'fictional_canon', authority: { source: 'example-author', weight: 1 }, provenance: ['test'] });
  graph.edges.push({ id: 'story.contains.passage.1', source: { kind: 'node', node_id: 'story' }, target: { kind: 'node', node_id: 'passage.1' }, family: 'structural', relation: 'contains', order: 0,
    explanation: 'The offer opens the story.', provenance: ['test'] });
  graph.edges.push({ id: 'passage.1.renders.offer', source: { kind: 'node', node_id: 'passage.1' }, target: { kind: 'anchor', anchor_kind: 'event', anchor_id: 'event.offer' }, family: 'grounding', relation: 'renders', provenance: ['test'] });
  graph.nodes = graph.nodes.map((node) => ({ ...node, access_scopes: scopes }));
  graph.edges = graph.edges.map((edge) => ({ ...edge, access_scopes: scopes }));
  const stored = await service.registerNarrativeGraph({ requestId: 'graph', narrativeGraph: graph });
  return { service, model, modelHash: registered.modelHash, graphHash: stored.graphHash };
}

test('a thought is recorded against what it concerns, a review under its reviewer, and the replay shows each as it was', async (t) => {
  const { service, model, modelHash, graphHash } = await setup(t);
  assert.throws(() => understandingRecordSchema.parse({ graphHash, requestId: 'r', accessScopes: scopes, holder: 'modeler', notes: [{ nodeId: 'n', kind: 'idea', text: 'Floating.' }] }), /must be about something/);

  // 1. The modeler records a decision about the undescribed state Event and an idea about one Cut answer.
  const noted = await recordUnderstanding(service, { graphHash, requestId: 'notes-1', accessScopes: scopes, holder: 'modeler:claude-opus-5-5', notes: [
    { nodeId: 'note.attention', kind: 'decision', text: 'Money leads her attention at hour six; the ovens come second because the offer names the loan first.', about: [{ record: 'event:event.ada.state.h06' }, { record: 'cut:cut.ada.h06.attention', path: '/answers/0' }] },
    { nodeId: 'note.later', kind: 'idea', text: 'Pay this off in the last scene: she lights the ovens before answering.', about: [{ record: 'event:event.offer' }], links: [{ relation: 'refines', targetNodeId: 'note.attention' }] },
  ] });
  assert.equal(noted.understandingRootId, 'understanding.modeler-claude-opus-5-5');
  assert.equal(noted.writtenAgainstModel, modelHash);
  let view = await service.queryNarrativeGraph({ graphHash: noted.graphHash, mode: 'full', includeContent: true, accessScopes: scopes });
  const cutAnchor = view.edges.find((edge) => edge.source.node_id === 'note.attention' && edge.target.anchor_kind === 'normalized_cut');
  assert.deepEqual([cutAnchor.target.anchor_id, cutAnchor.target.path], ['cut.ada.h06.attention', '/answers/0'], 'the engine anchors a note to one Cut answer');
  assert.equal(view.nodes.find((node) => node.id === 'note.attention').holder, 'modeler:claude-opus-5-5');

  // 2. A blind reader's review, recorded under the reader with the exact text it saw.
  const rendered = await service.renderNarrativeGraph({ graphHash: noted.graphHash, rootIds: ['story'], accessScopes: scopes });
  const reviewed = await recordReview(service, { graphHash: noted.graphHash, requestId: 'review-1', accessScopes: scopes, nodeId: 'review.reader.1',
    reviewer: { id: 'reader:gpt-6-astra:fresh-1', kind: 'model', model: 'gpt-6-astra', family: 'openai', label: 'blind reader 1' }, recordedBy: 'modeler:claude-opus-5-5',
    independence: 'blind', reviewed: { rootId: 'story', materials: 'rendered_text', textSha256: sha256(rendered.text) }, prompt: { text: 'Read this and say what does not hold.' },
    review: { text: 'We never learn why the money matters to her more than the ovens.', verdict: 'revise', findings: [{ text: 'Motive for the attention split is missing.', quote: 'Ada read it twice', severity: 'major' }] },
    about: [{ record: 'event:event.ada.state.h06' }] });
  assert.equal(reviewed.textMatchesRender, true);
  assert.equal(reviewed.reviewerRootId, 'review.reader-gpt-6-astra-fresh-1');
  view = await service.queryNarrativeGraph({ graphHash: reviewed.graphHash, mode: 'full', includeContent: true, accessScopes: scopes });
  const reviewNode = view.nodes.find((node) => node.id === 'review.reader.1');
  assert.equal(reviewNode.holder, 'reader:gpt-6-astra:fresh-1');
  assert.equal(JSON.parse(reviewNode.text).data.independence, 'blind');
  await assert.rejects(recordReview(service, { graphHash: reviewed.graphHash, requestId: 'review-bad', accessScopes: scopes, nodeId: 'review.bad', reviewer: { id: 'x', kind: 'model' }, recordedBy: 'm',
    independence: 'blind', reviewed: { materials: 'records' }, review: { text: 'r' } }), /blind review sees only the text/);

  // 3. The review is answered: the Event gets a description in a model revision, the graph follows, and a note says why.
  const successor = structuredClone(model);
  successor.revision = { number: 1, previous_model_hash: modelHash, reason: 'Describe the attention state the reader could not explain.', provenance: ['test'] };
  successor.meaning_model.events.find((event) => event.id === 'event.ada.state.h06').description = 'The offer has just arrived. Ada reads it at the counter, thinking first of the loan and then of the ovens her grandmother lit.';
  const revised = await service.reviseModel({ requestId: 'revise-1', previousModelHash: modelHash, model: successor });
  assert.deepEqual(revised.descriptionCoverage.undescribedNumbers, []);
  const rebound = await rebindNarrativeGraph(service, { requestId: 'rebind-1', graphHash: reviewed.graphHash, modelHash: revised.modelHash, accessScopes: scopes, reason: 'Follow model revision 1.' });
  assert.equal(rebound.revisedByDelta, true);
  const reboundView = await service.queryNarrativeGraph({ graphHash: rebound.graphHash, mode: 'full', includeContent: true, accessScopes: scopes });
  assert.equal(reboundView.edges.find((edge) => edge.id === 'story.contains.passage.1').explanation, 'The offer opens the story.', 'a rebind keeps edge explanations');
  const answered = await recordUnderstanding(service, { graphHash: rebound.graphHash, requestId: 'notes-2', accessScopes: scopes, holder: 'modeler:claude-opus-5-5', notes: [
    { nodeId: 'note.answer', kind: 'revision', text: 'Described the hour-six state so the attention split has a reason.', about: [{ record: 'event:event.ada.state.h06' }], links: [{ relation: 'answers', targetNodeId: 'review.reader.1' }] }] });

  // The outline shows the present state with its notes; nothing is left undescribed.
  const outline = await outlineModel(service, { graphHash: answered.graphHash, accessScopes: scopes });
  assert.match(outline.text, /event\.ada\.state\.h06 \[6, 6\.25\]: Ada's attributed attention state/);
  assert.match(outline.text, /thinking first of the loan/);
  assert.match(outline.text, /cut\.ada\.h06\.attention \[unit: share of one attention budget\]: .* → continuity 0\.35, money 0\.55, remainder 0\.10/, 'the unit says what the weights are');
  assert.match(outline.text, /✎ note\.attention \[understanding\.decision by modeler:claude-opus-5-5\]: Money leads her attention/);
  assert.match(outline.text, /✎ also note\.attention \(shown above\)/, 'a note linked to a Cut and its Event is shown once');
  assert.match(outline.text, /✎ review\.reader\.1 \[review by reader:gpt-6-astra:fresh-1\]: Verdict: revise\..* \[1 finding; later: 1 answers\]/, 'a review names its findings and what answered it');
  assert.match(outline.text, /review\.reader-gpt-6-astra-fresh-1 \(reader:gpt-6-astra:fresh-1\): 1 reflection, 1 record/);
  assert.equal(outline.coverage.undescribedNumbers.length, 0);
  // Both hashes are accepted when the graph is bound to that model, and refused with a way out when it is not.
  const both = await outlineModel(service, { graphHash: answered.graphHash, modelHash: revised.modelHash, accessScopes: scopes });
  assert.equal(both.text, outline.text);
  await assert.rejects(outlineModel(service, { graphHash: answered.graphHash, modelHash, accessScopes: scopes }), /is bound to model .*pass graphHash alone/);
  const counts = await outlineModel(service, { graphHash: answered.graphHash, accessScopes: scopes, understanding: 'count', sections: ['events'] });
  assert.doesNotMatch(counts.text, /✎/);

  // The replay walks every step; a note is shown beside the Event as it was when the note was written.
  const replay = await replayConstruction(service, { graphHash: answered.graphHash, accessScopes: scopes, level: 'reasoning' });
  if (process.env.SHOW_REPLAY) console.log(replay.text, '\n=== outline level ===\n', (await replayConstruction(service, { graphHash: answered.graphHash, accessScopes: scopes })).text);
  assert.equal(replay.revisionCount, 5);
  assert.match(replay.text, /## r1 · Record 2 understanding notes held by modeler:claude-opus-5-5/);
  assert.match(replay.text, /about event:event\.ada\.state\.h06 "Ada's attributed attention state[^"]*" \(no description\)/, 'the note was written against the undescribed Event');
  assert.match(replay.text, /✎ review\.reader\.1 \[review by reader:gpt-6-astra:fresh-1\]: Verdict: revise\. We never learn why/, 'a review leads with its verdict');
  assert.match(replay.text, /model → r1 \([0-9a-f]{12}\): r1 Describe the attention state the reader could not explain\./);
  assert.match(replay.text, /model changes: events ~1 \(event\.ada\.state\.h06: description\)/);
  assert.match(replay.text, /answers review\.reader\.1/);
  // A review is shown with its findings and, where it first appears, the notes that later answered it.
  assert.match(replay.text, /✎ review\.reader\.1 \[review by reader:gpt-6-astra:fresh-1\]: .*\[1 finding; later: 1 answers\]/);
  assert.match(replay.text, /   finding 1 \[major\]: Motive for the attention split is missing\./);
  assert.match(replay.text, /   later responses: note\.answer answers/);
  // A note or review is read whole, with the links into and out of it, without its neighborhood.
  const read = await readNotes(service, { graphHash: answered.graphHash, accessScopes: scopes, nodeIds: ['review.reader.1', 'note.nope'] });
  assert.equal(read.notes[0].kind, 'review');
  assert.equal(read.notes[0].data.verdict, 'revise');
  assert.equal(read.notes[0].data.findings[0].text, 'Motive for the attention split is missing.');
  assert.ok(read.notes[0].linksIn.some((link) => link.relation === 'answers' && link.source === 'note.answer'));
  assert.ok(read.notes[0].linksOut.some((link) => link.relation === 'about' && link.target === 'event:event.ada.state.h06'));
  assert.equal(read.notes[1].found, false);
  const onReview = await replayConstruction(service, { graphHash: answered.graphHash, accessScopes: scopes, focus: [{ nodeId: 'review.reader.1' }] });
  assert.match(onReview.text, /## r2 · Record a review/, 'the step that added the review');
  assert.match(onReview.text, /✎ note\.answer /, 'and the later step whose note answers it');
  const focused = await replayConstruction(service, { graphHash: answered.graphHash, accessScopes: scopes, focus: [{ record: 'event:event.offer' }] });
  assert.match(focused.text, /note\.later/);
  assert.doesNotMatch(focused.text, /review\.reader\.1/);
  const paged = await replayConstruction(service, { graphHash: answered.graphHash, accessScopes: scopes, limit: 2, format: 'json' });
  assert.deepEqual(paged.steps.map((step) => step.revision), [0, 1]);
  assert.equal(paged.window.nextOffset, 2);
  const models = await replayConstruction(service, { modelHash: revised.modelHash, level: 'reasoning' });
  assert.equal(models.revisionCount, 2);
  assert.match(models.text, /model r1 .*: Describe the attention state/);

  // The whole construction travels: another engine rebuilds every hash and replays the same history.
  const history = await exportConstructionHistory(service, { graphHash: answered.graphHash, accessScopes: scopes });
  assert.equal(history.revisionCount, 5);
  assert.deepEqual(history.models.map((entry) => entry.definition.revision.number), [0, 1]);
  const elsewhere = new LifeSimulationService();
  t.after(() => elsewhere.close());
  await elsewhere.initialize();
  const imported = await importConstructionHistory(elsewhere, { requestId: 'import', history: JSON.parse(JSON.stringify(history)) });
  assert.equal(imported.headGraphHash, answered.graphHash);
  assert.equal(imported.verified, true);
  const replayedThere = await replayConstruction(elsewhere, { graphHash: imported.headGraphHash, accessScopes: scopes, level: 'reasoning' });
  assert.equal(replayedThere.text, replay.text, 'the imported history replays exactly as the original');
  const tampered = structuredClone(history); tampered.revisions[1].delta.upsertNodes[0].text = 'changed';
  await assert.rejects(importConstructionHistory(elsewhere, { requestId: 'tampered', history: tampered }), /does not match its bundleSha256/);

  // Withdraw rather than remove: a successor that drops a Cut the notes are anchored to is refused with the way out,
  // and one that marks the Cut withdrawn keeps every link and shows the withdrawal (found by the 2026-09-23 instruction test).
  const next = (reason) => { const definition = structuredClone(successor); definition.revision = { number: 2, previous_model_hash: revised.modelHash, reason, provenance: ['test'] }; return definition; };
  const dropped = next('Drop the attention Cut.');
  dropped.meaning_model.normalized_cuts = dropped.meaning_model.normalized_cuts.filter((cut) => cut.id !== 'cut.ada.h06.attention');
  const droppedModel = await service.reviseModel({ requestId: 'revise-drop', previousModelHash: revised.modelHash, model: dropped });
  await assert.rejects(rebindNarrativeGraph(service, { requestId: 'rebind-drop', graphHash: answered.graphHash, modelHash: droppedModel.modelHash, accessScopes: scopes }),
    /removes 1 record\(s\) that \d+ graph link\(s\) are anchored to: .*normalized_cut:cut\.ada\.h06\.attention.*marked withdrawn instead of removed/);
  const withdrawing = next('Withdraw the attention Cut.');
  withdrawing.meaning_model.normalized_cuts.find((cut) => cut.id === 'cut.ada.h06.attention').withdrawn = { reason: 'The split was a guess, not a reading of her.' };
  const withdrawnModel = await service.reviseModel({ requestId: 'revise-withdraw', previousModelHash: revised.modelHash, model: withdrawing });
  const kept = await rebindNarrativeGraph(service, { requestId: 'rebind-withdraw', graphHash: answered.graphHash, modelHash: withdrawnModel.modelHash, accessScopes: scopes });
  const afterWithdrawal = await outlineModel(service, { graphHash: kept.graphHash, accessScopes: scopes });
  assert.match(afterWithdrawal.text, /· cut\.ada\.h06\.attention \[unit: share of one attention budget\] \[withdrawn: The split was a guess, not a reading of her\.\]: /);
  assert.match(afterWithdrawal.text, /✎ note\.attention \[understanding\.decision/, 'the note keeps its link to the withdrawn Cut');
  const withdrawalStep = await replayConstruction(service, { modelHash: withdrawnModel.modelHash, level: 'reasoning' });
  assert.match(withdrawalStep.text, /cuts ~1 \(cut\.ada\.h06\.attention: withdrawn\)/, 'the replay names the withdrawal as a change');

  // A review of material outside the graph says so, instead of claiming the reviewer read a graph revision.
  const externalReview = { graphHash: kept.graphHash, requestId: 'review-external', accessScopes: scopes, nodeId: 'review.packet.1',
    reviewer: { id: 'typesafe:jev-1.13.0', kind: 'estimator' }, recordedBy: 'modeler:claude-opus-5-5', independence: 'blind',
    reviewed: { materials: 'external', description: 'a balanced evidence packet written by a separate context' }, review: { text: 'Pattern shares over the packet.', verdict: 'recorded' } };
  await assert.rejects(recordReview(service, externalReview), /is about nothing in the graph; give about/);
  const external = await recordReview(service, { ...externalReview, about: [{ record: 'event:event.ada.state.h06' }] });
  const externalView = await service.queryNarrativeGraph({ graphHash: external.graphHash, mode: 'full', includeContent: false, accessScopes: scopes });
  assert.match(externalView.graph.revision.reason, /of external material \(a balanced evidence packet written by a separate context\), recorded at graph revision \d+\./);
  const externalNode = (await service.queryNarrativeGraph({ graphHash: external.graphHash, mode: 'full', includeContent: true, accessScopes: scopes })).nodes.find((node) => node.id === 'review.packet.1');
  assert.ok(externalNode.provenance.includes('reviewed-material:external') && !externalNode.provenance.some((entry) => entry.startsWith('reviewed-graph:')));
  assert.equal(JSON.parse(externalNode.text).data.reviewed.graphHash, undefined, 'no claim that the reviewer read a graph revision');
  assert.equal(external.reviewedGraphHash, null);
});

test('reviews that read the current model revision are named as a signal, and each keeps the model it read apart from the one it was recorded at', async (t) => {
  const { service, model, modelHash, graphHash } = await setup(t);
  const review = (hash, n, reviewedGraphHash) => recordReview(service, { graphHash: hash, requestId: `loop-${n}`, accessScopes: scopes, nodeId: `review.loop.${n}`,
    reviewer: { id: `reader:loop-${n}`, kind: 'model' }, recordedBy: 'modeler', independence: 'blind',
    reviewed: { rootId: 'story', materials: 'rendered_text', ...(reviewedGraphHash ? { graphHash: reviewedGraphHash } : {}) },
    review: { text: 'The money matters to her, and we never learn why.' }, about: [{ record: 'event:event.ada.state.h06' }] });
  const first = await review(graphHash, 1);
  assert.equal(first.sameModelReviews, undefined);
  assert.deepEqual([first.reviewedModelHash, first.recordedAtModelHash], [modelHash, modelHash]);
  assert.match(first.nextStep, /^When a review exposes an unmodeled assumption or an inadequate process, answer it by developing the model and bringing the dependent prose into line; otherwise record why the existing model stands/);
  const second = await review(first.graphHash, 2);
  assert.deepEqual(second.sameModelReviews, { count: 2, modelHash, earlier: ['review.loop.1'] });
  assert.match(second.nextStep, /^2 reviews have now read versions of the current model revision/);
  assert.match(second.nextStep, /That can be right, as when independent reviewers read one version or a review confirms the account, but it can also mean the work is circling/);
  assert.match(second.nextStep, /If all you do is review and revise the prose while the model never changes, you are not using the tool, only revising a text endlessly/);
  // The model changes as a consequence, the graph follows it, and the next review of the current version starts a new round.
  const successor = structuredClone(model);
  successor.revision = { number: 1, previous_model_hash: modelHash, reason: 'Say why the money matters.', provenance: ['test'] };
  successor.meaning_model.events.find((event) => event.id === 'event.ada.state.h06').description = 'The loan falls due before the ovens can pay it back, and Ada knows it.';
  const revised = await service.reviseModel({ requestId: 'loop-revise', previousModelHash: modelHash, model: successor });
  const rebound = await rebindNarrativeGraph(service, { requestId: 'loop-rebind', graphHash: second.graphHash, modelHash: revised.modelHash, accessScopes: scopes, reason: 'Follow model revision 1.' });
  const third = await review(rebound.graphHash, 3);
  assert.equal(third.sameModelReviews, undefined);
  // A review of an older version, recorded now, keeps the model it read: it is not counted as reading the current one.
  const older = await review(third.graphHash, 4, first.graphHash);
  assert.deepEqual([older.reviewedModelHash, older.recordedAtModelHash, older.reviewedModelRelation], [modelHash, revised.modelHash, 'ancestor']);
  assert.equal(older.sameModelReviews, undefined);
  assert.match(older.nextStep, /This review read a version bound to an earlier revision of the current model \([0-9a-f]{12}, 1 revision back\): check which of its findings the current model already answers/);
  const view = await service.queryNarrativeGraph({ graphHash: older.graphHash, mode: 'full', includeContent: true, accessScopes: scopes });
  const olderNode = view.nodes.find((node) => node.id === 'review.loop.4');
  assert.ok(olderNode.provenance.includes(`reviewed-model:${modelHash}`) && olderNode.provenance.includes(`recorded-at-model:${revised.modelHash}`));
  assert.deepEqual([JSON.parse(olderNode.text).data.reviewed.modelHash, JSON.parse(olderNode.text).data.recordedAtModelHash], [modelHash, revised.modelHash]);
  const fifth = await review(older.graphHash, 5);
  assert.deepEqual(fifth.sameModelReviews, { count: 2, modelHash: revised.modelHash, earlier: ['review.loop.3'] });
});

// One successor of the setup's model, with the graph rebound to it from the setup's revision.
async function successorLine(service, { model, modelHash, graphHash }, label, description) {
  const successor = structuredClone(model);
  successor.revision = { number: 1, previous_model_hash: modelHash, reason: `Line ${label}.`, provenance: ['test'] };
  successor.meaning_model.events.find((event) => event.id === 'event.ada.state.h06').description = description;
  const revised = await service.reviseModel({ requestId: `line-revise-${label}`, previousModelHash: modelHash, model: successor });
  const rebound = await rebindNarrativeGraph(service, { requestId: `line-rebind-${label}`, graphHash, modelHash: revised.modelHash, accessScopes: scopes, reason: `Follow line ${label}.` });
  return { modelHash: revised.modelHash, graphHash: rebound.graphHash };
}
const reviewOf = (service, n, graphHash, reviewed, exactRevision = false) => recordReview(service, { exactRevision, graphHash, requestId: `review-${n}`, accessScopes: scopes, nodeId: `review.${n}`,
  reviewer: { id: `reader:${n}`, kind: 'model' }, recordedBy: 'modeler', independence: 'blind', reviewed: { rootId: 'story', materials: 'rendered_text', ...reviewed },
  review: { text: 'Why does the money come before the ovens?' }, about: [{ record: 'event:event.ada.state.h06' }] });

test('a delayed review without reviewed.graphHash read the revision it names, not the newer head it is recorded at', async (t) => {
  const start = await setup(t);
  const { service, modelHash, graphHash } = start;
  const line = await successorLine(service, start, 'a', 'The loan falls due before the ovens can pay it back.');
  // The reviewer read the setup's revision; the review is recorded after the graph moved on to a new model.
  const delayed = await reviewOf(service, 'delayed', graphHash, {});
  assert.equal(delayed.advancedFrom, graphHash, 'the record goes to the newest head');
  assert.equal(delayed.previousGraphHash, line.graphHash);
  assert.equal(delayed.reviewedGraphHash, graphHash, 'the review read the revision it named');
  assert.deepEqual([delayed.reviewedModelHash, delayed.recordedAtModelHash, delayed.reviewedModelRelation], [modelHash, line.modelHash, 'ancestor']);
  assert.equal(delayed.sameModelReviews, undefined, 'it is not counted as a review of the current model');
  assert.match(delayed.nextStep, /No reviewed\.graphHash was given, so the review is taken to have read the revision you named \(0\), not the newer head it is recorded at \(1\)/);
  // Written at the older revision instead, a review of the newer one read a descendant, not an earlier model.
  const behind = await reviewOf(service, 'behind', graphHash, { graphHash: line.graphHash }, true);
  assert.deepEqual([behind.reviewedModelHash, behind.recordedAtModelHash, behind.reviewedModelRelation], [line.modelHash, modelHash, 'descendant']);
  assert.match(behind.nextStep, /read a version bound to a later revision \([0-9a-f]{12}\) than the model this graph line is bound to/);
});

test('a review of a sibling branch is neither earlier nor later, and reviews on another branch are not counted here', async (t) => {
  const start = await setup(t);
  const { service } = start;
  const a = await successorLine(service, start, 'a', 'The loan falls due first.');
  const b = await successorLine(service, start, 'b', 'The ovens her grandmother lit come first.');
  const onB = await reviewOf(service, 'on-b', b.graphHash, { graphHash: b.graphHash }, true);
  assert.equal(onB.reviewedModelRelation, 'current');
  const across = await reviewOf(service, 'across', a.graphHash, { graphHash: b.graphHash }, true);
  assert.deepEqual([across.reviewedModelHash, across.recordedAtModelHash, across.reviewedModelRelation], [b.modelHash, a.modelHash, 'other']);
  assert.match(across.nextStep, /neither an ancestor nor a descendant of the current [0-9a-f]{12} within 255 revisions back: it may come from another branch/);
  assert.doesNotMatch(across.nextStep, /earlier revision|later revision/);
  const onA = await reviewOf(service, 'on-a', across.graphHash, { graphHash: across.graphHash }, true);
  assert.equal(onA.sameModelReviews, undefined, 'the review on branch b read another model and is not in this line');
  const again = await reviewOf(service, 'again', onA.graphHash, { graphHash: onA.graphHash }, true);
  assert.deepEqual(again.sameModelReviews, { count: 2, modelHash: a.modelHash, earlier: ['review.on-a'] });
});

test('an ancestry lookup that fails is reported as unknown, not as another branch, and the review is still recorded', async (t) => {
  const start = await setup(t);
  const { service, graphHash } = start;
  const line = await successorLine(service, start, 'a', 'The loan falls due first.');
  // The revision-chain walk reads model headers (or, without them, summaries); here those time out, while everything
  // else answers.
  const timingOut = new Proxy(service, { get(target, key) {
    if (key === 'modelLineage') return () => Promise.reject(new Error('Timed out inspecting the model.'));
    if (key === 'inspectModel') return (args) => (args?.includeDefinition ? target.inspectModel(args) : Promise.reject(new Error('Timed out inspecting the model.')));
    const value = target[key];
    return typeof value === 'function' ? value.bind(target) : value;
  } });
  const unsure = await reviewOf(timingOut, 'unsure', line.graphHash, { graphHash });
  assert.equal(unsure.reviewedModelRelation, 'unknown');
  assert.match(unsure.nextStep, /The review is recorded, but how the model it read \([0-9a-f]{12}\) relates to the current [0-9a-f]{12} could not be established \(Timed out inspecting the model\.\)/);
  assert.doesNotMatch(unsure.nextStep, /it may come from another branch|earlier revision|later revision/);
  const view = await service.queryNarrativeGraph({ graphHash: unsure.graphHash, mode: 'full', includeContent: true, accessScopes: scopes });
  assert.ok(view.nodes.some((node) => node.id === 'review.unsure'), 'the review is kept');
  // Asked again once the lookup answers, the same two models are an ancestor and its successor.
  const retried = await reviewOf(service, 'retried', unsure.graphHash, { graphHash });
  assert.equal(retried.reviewedModelRelation, 'ancestor');
});

test('the revision-chain walk follows at most 255 links back', async () => {
  const { MAX_LINEAGE_LINKS, modelLineageSteps } = await import('../src/model-lineage.mjs');
  assert.equal(MAX_LINEAGE_LINKS, 255);
  // A chain m0 <- m1 <- ... <- m300, each revision naming its predecessor.
  const name = (index) => index.toString(16).padStart(64, '0');
  let lookups = 0;
  const service = { inspectModel: async ({ modelHash }) => {
    lookups += 1;
    const index = Number.parseInt(modelHash, 16);
    return { summary: { revision: { previous_model_hash: index > 0 ? name(index - 1) : null } } };
  } };
  assert.equal(await modelLineageSteps(service, name(45), name(300)), 255, 'an ancestor 255 links back is found');
  lookups = 0;
  assert.equal(await modelLineageSteps(service, name(44), name(300)), null, 'one 256 links back is beyond the bound');
  assert.equal(lookups, 255, 'and no lookup is made past the bound');
  assert.equal(await modelLineageSteps(service, name(7), name(7)), 0);
  await assert.rejects(modelLineageSteps({ inspectModel: async () => { throw new Error('timeout'); } }, name(1), name(2)), /timeout/, 'a failed lookup is thrown, not read as the end of the chain');
});

test('a long history travels as changes: each revision by change keeps only its change in the receipt', async (t) => {
  const { service, graphHash } = await setup(t);
  // A long passage makes any receipt that keeps the whole graph expensive.
  const longText = 'The ovens were lit before dawn. '.repeat(15_000);
  let head = (await service.applyNarrativeBatch({ requestId: 'long', previousGraphHash: graphHash, narrativeBatch: { schema: 'life-sim-rust-narrative-batch/v1',
    previous_graph_hash: graphHash, reason: 'Add a long passage.', provenance: ['test'],
    add_nodes: [{ id: 'passage.long', node_type: 'passage', role: 'story_passage', text: longText, render: 'include', training: 'exclude', epistemic_status: 'fictional_artifact',
      evidence_type: 'fictional_canon', authority: { source: 'example-author', weight: 1 }, access_scopes: scopes, provenance: ['test'] }],
    add_edges: [{ id: 'story.contains.passage.long', source: { kind: 'node', node_id: 'story' }, target: { kind: 'node', node_id: 'passage.long' }, family: 'structural',
      relation: 'contains', order: 1, access_scopes: scopes, provenance: ['test'] }, { id: 'passage.long.renders.life', source: { kind: 'node', node_id: 'passage.long' }, target: { kind: 'anchor', anchor_kind: 'event', anchor_id: 'event.ada.life' }, family: 'grounding', relation: 'renders', access_scopes: scopes, provenance: ['test'] }] } })).graphHash;
  const retainedBefore = service.receiptBytes;
  for (let step = 1; step <= 12; step += 1) {
    const view = await service.queryNarrativeGraph({ graphHash: head, mode: 'full', includeContent: true, accessScopes: scopes, forRevision: true });
    const passage = view.nodes.find((node) => node.id === 'passage.1');
    const revised = await service.reviseNarrativeGraphByDelta({ requestId: `edit-${step}`, previousGraphHash: head, accessScopes: scopes, delta: {
      revision: { number: view.graph.revision.number + 1, previous_graph_hash: head, reason: `Edit the first passage (${step}).`, provenance: ['test'] },
      upsertNodes: [{ ...passage, text: `${passage.text} (${step})` }] } });
    assert.equal(revised.revisedByDelta, true);
    head = revised.graphHash;
  }
  assert.ok(service.receiptBytes - retainedBefore < 12 * 64 * 1_024, `twelve revisions by change retained ${service.receiptBytes - retainedBefore} bytes; a whole-graph receipt alone is ${longText.length}`);
  const view = await service.queryNarrativeGraph({ graphHash: head, mode: 'full', includeContent: true, accessScopes: scopes, forRevision: true });
  const next = { number: view.graph.revision.number + 1, previous_graph_hash: head, reason: 'Check the refusals.', provenance: ['test'] };
  await assert.rejects(service.reviseNarrativeGraphByDelta({ requestId: 'missing', previousGraphHash: head, accessScopes: scopes, delta: { revision: next, removeNodeIds: ['missing'] } }), /removes node missing, which the predecessor does not have/);
  await assert.rejects(service.reviseNarrativeGraphByDelta({ requestId: 'hidden', previousGraphHash: head, accessScopes: [], delta: { revision: next, removeEdgeIds: [] } }), /these accessScopes hide some of them/);
  await assert.rejects(service.reviseNarrativeGraphByDelta({ requestId: 'shape', previousGraphHash: head, accessScopes: scopes, delta: { revision: next, nodes: [] } }), /unknown field\(s\) nodes/);

  // The history imports under a receipt budget that whole-graph revisions exceed.
  const history = await exportConstructionHistory(service, { graphHash: head, accessScopes: scopes });
  const budget = 5 * 1_024 * 1_024;
  const small = new LifeSimulationService({ maxReceiptBytes: budget });
  t.after(() => small.close());
  await small.initialize();
  const imported = await importConstructionHistory(small, { requestId: 'import', history });
  assert.equal(imported.headGraphHash, head);
  assert.deepEqual(imported.applied, { registered: 1, additiveBatches: 1, revisionsByChange: 12 });
  const whole = new LifeSimulationService({ maxReceiptBytes: budget });
  t.after(() => whole.close());
  await whole.initialize();
  await assert.rejects((async () => {
    for (const [index, entry] of history.models.entries()) await whole.registerModel({ requestId: `m${index}`, model: entry.definition });
    let definition = history.revisions[0].definition;
    let previous = (await whole.registerNarrativeGraph({ requestId: 'g0', narrativeGraph: definition })).graphHash;
    for (const [index, entry] of history.revisions.slice(1).entries()) {
      definition = applyNarrativeDefinitionDelta(definition, entry.delta);
      previous = (await whole.reviseNarrativeGraph({ requestId: `g${index + 1}`, previousGraphHash: previous, narrativeGraph: definition })).graphHash;
    }
  })(), /global retained-and-pending budget/, 'the same history as whole-graph revisions does not fit');
});

test('notes take the Understanding Graph paper\'s kinds and relations; a passage records what inspired it itself', async (t) => {
  const { service, graphHash } = await setup(t);
  const noted = await recordUnderstanding(service, { graphHash, requestId: 'ug-kinds', accessScopes: scopes, holder: 'modeler', notes: [
    { nodeId: 'note.hypothesis', kind: 'hypothesis', text: 'Ada will take the loan for the ovens her grandmother lit.', about: [{ record: 'event:event.offer' }] },
    { nodeId: 'note.surprise', kind: 'surprise', text: 'She reads the loan first, not the ovens.', about: [{ record: 'event:event.ada.state.h06' }],
      links: [{ relation: 'invalidates', targetNodeId: 'note.hypothesis' }] },
  ] });
  const view = await service.queryNarrativeGraph({ graphHash: noted.graphHash, mode: 'full', includeContent: true, accessScopes: scopes });
  assert.deepEqual(['note.hypothesis', 'note.surprise'].map((id) => view.nodes.find((node) => node.id === id).node_type), ['understanding.hypothesis', 'understanding.surprise']);
  assert.ok(view.edges.some((edge) => edge.source.node_id === 'note.surprise' && edge.target.node_id === 'note.hypothesis' && edge.relation === 'invalidates'));
  // inspired_by runs from a passage to the thought behind it, so a note does not declare it.
  assert.throws(() => understandingRecordSchema.parse({ graphHash, requestId: 'r', accessScopes: scopes, holder: 'modeler',
    notes: [{ nodeId: 'n', kind: 'idea', text: 'Drawn from the passage.', about: [{ record: 'event:event.offer' }], links: [{ relation: 'inspired_by', targetNodeId: 'note.hypothesis' }] }] }));
});

test('holders and reviewers whose names shorten to the same id each have a root of their own', async (t) => {
  const { service, graphHash } = await setup(t);
  const about = [{ record: 'event:event.offer' }];
  const note = (head, nodeId, holder) => recordUnderstanding(service, { graphHash: head.graphHash, requestId: nodeId, accessScopes: scopes, holder, notes: [{ nodeId, kind: 'interpretation', text: 'She will take the offer.', about }] });
  const review = (head, nodeId, reviewer) => recordReview(service, { graphHash: head.graphHash, requestId: nodeId, accessScopes: scopes, nodeId, reviewer: { id: reviewer, kind: 'human' }, recordedBy: 'modeler',
    independence: 'informed', reviewed: { materials: 'records' }, review: { text: 'The offer comes too early.' }, about });
  let head = await note({ graphHash }, 'li.1', '李清照');
  assert.equal(head.understandingRootId, 'understanding.-', 'the first keeps the id it always had');
  for (const [nodeId, holder] of [['anna.1', 'Анна'], ['anna.2', 'Анна'], ['li.2', '李清照']]) head = await note(head, nodeId, holder);
  for (const [nodeId, reviewer] of [['li.review', '李清照'], ['anna.review', 'Анна']]) head = await review(head, nodeId, reviewer);
  const view = await service.queryNarrativeGraph({ graphHash: head.graphHash, mode: 'full', includeContent: true, accessScopes: scopes });
  const rootOf = (nodeId) => view.nodes.find((node) => node.id === view.edges.find((edge) => edge.id === `${nodeId}.placement`).source.node_id);
  assert.deepEqual(['li.1', 'li.2', 'li.review'].map((nodeId) => rootOf(nodeId).holder), ['李清照', '李清照', '李清照']);
  assert.deepEqual(['anna.1', 'anna.2', 'anna.review'].map((nodeId) => rootOf(nodeId).holder), ['Анна', 'Анна', 'Анна']);
  assert.equal(rootOf('anna.2').id, rootOf('anna.1').id, 'a second note goes under the root the first one made');
});

test('what a caller\'s access scopes hide does not stand in the way of its notes and reviews', async (t) => {
  const { service, model, graphHash } = await setup(t);
  const other = await service.registerModel({ requestId: 'other', model: { ...model, id: 'another-model' } });
  const own = { record: 'event:event.offer' }; const outside = { ...own, modelHash: other.modelHash };
  const write = (head, nodeId, holder, accessScopes, about = [own]) => recordUnderstanding(service, { graphHash: head.graphHash, requestId: nodeId, accessScopes, holder, notes: [{ nodeId, kind: 'idea', text: 'She will take it.', about }] });
  const review = (head, nodeId, accessScopes) => recordReview(service, { graphHash: head.graphHash, requestId: nodeId, accessScopes, nodeId, reviewer: { id: 'reader', kind: 'human' }, recordedBy: 'modeler',
    independence: 'informed', reviewed: { materials: 'records' }, review: { text: 'It comes too early.' }, about: [own] });

  // A note the next caller cannot see holds the next place under a root that both can see.
  let head = await write({ graphHash }, 'open.1', 'reader', ['author', 'private']);
  head = await write(head, 'private.1', 'reader', ['private']);
  head = await write(head, 'open.2', 'reader', ['author']);
  assert.equal(head.understandingRootId, 'understanding.reader');

  // The holder's root, the reviewer's root and a reference were all made for another audience.
  head = await review(await write(head, 'author.1', 'writer', ['author'], [own, outside]), 'review.1', ['author']);
  const first = await write(head, 'editor.1', 'reader', ['editor'], [own, outside]);
  const second = await write(first, 'editor.2', 'reader', ['editor'], [own, outside]);
  assert.notEqual(first.understandingRootId, 'understanding.reader');
  assert.equal(second.understandingRootId, first.understandingRootId, 'later notes for that audience go under the same root');
  assert.deepEqual(await write(head, 'editor.1', 'reader', ['editor'], [own, outside]), first, 'an identical retry receives the same reply');
  const reviewed = await review(second, 'review.2', ['editor']);
  const view = await service.queryNarrativeGraph({ graphHash: reviewed.graphHash, mode: 'full', includeContent: true, accessScopes: ['editor'] });
  const edge = (id) => view.edges.find((item) => item.id === id);
  assert.equal(edge('editor.2.placement').source.node_id, first.understandingRootId);
  assert.equal(edge('review.2.placement').source.node_id, reviewed.reviewerRootId);
  assert.equal(edge('editor.1.about.1').target.node_id, edge('editor.2.about.1').target.node_id, 'both name the outside record by one reference');
  assert.equal(JSON.parse(view.nodes.find((node) => node.id === edge('editor.1.about.1').target.node_id).text).modelHash, other.modelHash);
});

test('a replay read page by page shows every revision once, and says so when it had to cut one', async (t) => {
  const { service, model, modelHash, graphHash } = await setup(t);
  const noted = await recordUnderstanding(service, { graphHash, requestId: 'long', accessScopes: scopes, holder: 'modeler', notes: [
    { nodeId: 'note.long', kind: 'idea', text: 'She counts the loaves. '.repeat(120), about: [{ record: 'event:event.offer' }] },
    { nodeId: 'note.after', kind: 'idea', text: 'She counts them twice.', about: [{ record: 'event:event.offer' }] }] });
  const step = (maxChars, format = 'text') => replayConstruction(service, { graphHash: noted.graphHash, accessScopes: scopes, level: 'full', offset: 1, maxChars, format });
  assert.deepEqual([(await step(2_000)).truncated, (await step(20_000)).truncated], [true, false]);
  const whole = await step(2_000, 'json');
  assert.equal(whole.steps[0].notes.length, 2); assert.equal(whole.truncated, false, 'a step returned as data is not cut');

  let head = modelHash;
  for (const number of [1, 2, 3, 4, 5]) {
    const next = structuredClone(model);
    next.revision = { number, previous_model_hash: head, reason: `Change ${number}. ${'The reason is told at some length. '.repeat(number === 5 ? 70 : 18)}`, provenance: ['test'] };
    head = (await service.reviseModel({ requestId: `long.${number}`, previousModelHash: head, model: next })).modelHash;
  }
  const seen = []; let page;
  for (let offset = 0; offset !== null; offset = page.window.nextOffset) {
    page = await replayConstruction(service, { modelHash: head, level: 'reasoning', maxChars: 2_000, offset });
    seen.push(...[...page.text.matchAll(/^- model r(\d+) /gmu)].map((match) => Number(match[1])));
  }
  assert.deepEqual(seen, [0, 1, 2, 3, 4, 5]);
  assert.equal(page.truncated, true, 'the last reason is longer than the page');
});

test('the replay shows what a revision changed in dated values, dependencies and parts, and a focus finds each step that touched a record', async (t) => {
  const { service, model, modelHash, graphHash } = await setup(t);
  const provenance = ['test']; const steps = [
    ['Give her a trust.', (next) => { next.processes.push({ ...structuredClone(next.processes[0]), id: 'ada.trust' }); next.value_series = [{ id: 'values.ada.trust', process_id: 'ada.trust', holder: 'writer', points: [{ time: 1, value: 0.2, tag: 'sketch' }], provenance }]; }],
    ['Her trust at two.', (next) => { next.value_series[0].points.push({ time: 2, value: 0.6, tag: 'sketch' }); }],
    ['A part of it.', (next) => { next.processes.push({ ...structuredClone(next.processes[0]), id: 'ada.trust.bank' }); next.decomposition = [{ id: 'part.bank', parent: 'ada.trust', child: 'ada.trust.bank', kind: 'contains' }]; }],
    ['Take the Cut out.', (next) => { next.meaning_model.normalized_cuts = next.meaning_model.normalized_cuts.filter((cut) => cut.id !== 'cut.ada.h06.attention'); }],
  ];
  let head = modelHash; let next = structuredClone(model); const hashes = [];
  for (const [index, [reason, change]] of steps.entries()) {
    next = structuredClone(next); next.revision = { number: index + 1, previous_model_hash: head, reason, provenance }; change(next);
    head = (await service.reviseModel({ requestId: `focus.${index}`, previousModelHash: head, model: next })).modelHash; hashes.push(head);
  }
  const revisions = async (focus) => (await replayConstruction(service, { modelHash: head, format: 'json', focus: focus ? [focus] : [] })).steps;
  const changed = (await revisions()).map((step) => step.changes.map((change) => change.collection));
  assert.deepEqual(changed.slice(1), [['processes', 'value series'], ['value series'], ['processes', 'decomposition'], ['cuts']]);
  const numbers = async (focus) => (await revisions(focus)).map((step) => step.modelRevision);
  assert.deepEqual(await numbers({ record: 'process:ada.trust' }), [1, 2]);
  assert.deepEqual(await numbers({ record: 'process:ada.trust', at: 2 }), [1, 2], 'the step that made the process, and the one that gave it this value');
  assert.deepEqual(await numbers({ record: 'value_series:values.ada.trust' }), [1, 2]);
  assert.deepEqual(await numbers({ record: 'decomposition:part.bank' }), [3]);
  assert.deepEqual((await numbers({ record: 'cut:cut.ada.h06.attention' })).at(-1), 4, 'the step that removed the Cut touched it');

  // In a graph, a note about the value at one time is found by the same target, and by no other time.
  const bound = await rebindNarrativeGraph(service, { requestId: 'bind', graphHash, modelHash: hashes[1], accessScopes: scopes });
  const note = (graph, nodeId, at) => recordUnderstanding(service, { graphHash: graph.graphHash, requestId: nodeId, accessScopes: scopes, holder: 'modeler', notes: [{ nodeId, kind: 'idea', text: 'She trusts the bank more.', about: [{ record: 'process:ada.trust', at }] }] });
  const noted = await note(await note(bound, 'note.one', 1), 'note.two', 2);
  const found = async (focus) => (await replayConstruction(service, { graphHash: noted.graphHash, accessScopes: scopes, format: 'json', focus: [focus] })).steps.flatMap((step) => step.notes.map((item) => item.id));
  assert.deepEqual(await found({ record: 'process:ada.trust', at: 2 }), ['note.two']);
  assert.deepEqual(await found({ record: 'process:ada.trust', at: 2, holder: 'someone else' }), []);
  assert.deepEqual(await found({ record: 'process:ada.trust' }), ['note.one', 'note.two']);
});

test('a step that adopts many model revisions lists each reason, or says which it leaves out and where they are', async (t) => {
  const { service, model, modelHash, graphHash } = await setup(t);
  let head = modelHash;
  for (let number = 1; number <= 70; number += 1) {
    const next = structuredClone(model); next.revision = { number, previous_model_hash: head, reason: `Reason ${number}. ${'It is told at some length. '.repeat(number > 5 ? 1 : 4)}`, provenance: ['test'] };
    head = (await service.reviseModel({ requestId: `many.${number}`, previousModelHash: head, model: next })).modelHash;
  }
  const bound = await rebindNarrativeGraph(service, { requestId: 'many', graphHash, modelHash: head, accessScopes: scopes });
  const replay = (format, maxChars) => replayConstruction(service, { graphHash: bound.graphHash, accessScopes: scopes, level: 'reasoning', offset: 1, format, maxChars });
  const whole = (await replay('json', 60_000)).steps[0].model;
  assert.deepEqual(whole.reasons.map((entry) => entry.revision), Array.from({ length: 70 }, (_, index) => index + 1)); assert.equal(whole.earlierRevisions, undefined);
  const short = (await replay('json', 4_000)).steps[0].model;
  assert.deepEqual([short.reasons.length, short.earlierRevisions], [64, { count: 6, first: 1, last: 6 }]);
  assert.match((await replay('text', 4_000)).text, new RegExp(`6 earlier: r1 to r6, with their reasons in a replay of modelHash ${head}`, 'u'));
});

test('the outline gives each document its own passages and words, and counts no heading as a passage', async (t) => {
  const { service, model, modelHash } = await setup(t);
  let graph = { schema: 'life-sim-rust-narrative-graph/v1', id: 'books', revision: { number: 0, reason: 'Start.', provenance: ['test'] }, source: { kind: 'model', model_hash: modelHash }, roots: [], nodes: [], edges: [] };
  let { graphHash } = await service.registerNarrativeGraph({ requestId: 'books', narrativeGraph: graph });
  for (const [id, title, texts] of [['one', 'The first book', ['One two three.', 'Four five.']], ['two', 'The second book', ['Seven words stand in this one passage.']]]) {
    graph = passageWriteSuccessor(graph, model, { holder: 'writer', document: { id, title }, part: { id: `${id}.ch`, title: 'A chapter', kind: 'chapter' },
      passages: texts.map((text, index) => ({ id: `${id}.${index}`, text, tells: ['event.offer'] })) }, { graphHash, modelHash }).successor;
    ({ graphHash } = await service.reviseNarrativeGraph({ requestId: id, previousGraphHash: graphHash, narrativeGraph: graph }));
  }
  const { text } = await outlineModel(service, { graphHash, accessScopes: scopes, sections: ['documents'] });
  assert.match(text, /^- one: # The first book \(2 rendered passages, 5 words\)$/mu);
  assert.match(text, /^- two: # The second book \(1 rendered passage, 7 words\)$/mu);
});

test('a note is read back with its data as given, whatever the data calls its fields', async (t) => {
  const { service, graphHash } = await setup(t);
  const data = { unit: 'loaves', data: [40, 42] };
  const noted = await recordUnderstanding(service, { graphHash, requestId: 'data', accessScopes: scopes, holder: 'modeler', notes: [{ nodeId: 'note.data', kind: 'observation', text: 'Two mornings.', data, about: [{ record: 'event:event.offer' }] }] });
  const { notes } = await readNotes(service, { graphHash: noted.graphHash, accessScopes: scopes, nodeIds: ['note.data'] });
  assert.deepEqual(notes[0].data, data);
});

test('holder, kinds and focus filter the thoughts in every mode of the read, and textLimit holds when it is given', async (t) => {
  const { service, graphHash } = await setup(t);
  const offer = [{ record: 'event:event.offer' }]; const state = [{ record: 'event:event.ada.state.h06' }]; const long = 'She counts the loaves. '.repeat(20).trim();
  const note = (head, holder, notes) => recordUnderstanding(service, { graphHash: head.graphHash, requestId: notes[0].nodeId, accessScopes: scopes, holder, notes });
  let head = await note({ graphHash }, 'anna', [{ nodeId: 'anna.question', kind: 'question', text: 'Will she sign?', about: offer }, { nodeId: 'anna.idea', kind: 'idea', text: long, about: state }]);
  head = await note(head, 'boris', [{ nodeId: 'boris.idea', kind: 'idea', text: 'Out of fear.', about: offer, links: [{ relation: 'answers', targetNodeId: 'anna.question' }] },
    { nodeId: 'boris.decision', kind: 'decision', parentNodeId: 'boris.idea', text: 'She signs.', about: state }]);
  const read = (args) => readNotes(service, { graphHash: head.graphHash, accessScopes: scopes, ...args });
  const listed = (nodes) => (nodes ?? []).flatMap((node) => [node, ...listed(node.children)]);
  const skeleton = async (args) => { const result = await read({ mode: 'skeleton', ...args }); assert.deepEqual(result.documentRoots.map((root) => root.id), ['story']); return listed(result.understandingRoots); };
  const ids = (nodes) => nodes.map((node) => node.id).sort();
  assert.deepEqual(ids(await skeleton({})), ['anna.idea', 'anna.question', 'boris.decision', 'boris.idea', 'understanding.anna', 'understanding.boris']);
  assert.deepEqual(ids(await skeleton({ holder: 'boris' })), ['boris.decision', 'boris.idea', 'understanding.boris']);
  assert.deepEqual(ids(await skeleton({ kinds: ['decision'] })), ['boris.decision', 'boris.idea', 'understanding.boris'], 'with the thought it stands under');
  assert.deepEqual(ids(await skeleton({ focus: { record: 'event:event.offer' } })), ['anna.question', 'boris.idea', 'understanding.anna', 'understanding.boris']);
  const gist = async (args) => (await skeleton(args)).find((node) => node.id === 'anna.idea').gist.length;
  assert.deepEqual([await gist({}) <= 160, await gist({ textLimit: 600 })], [true, long.length]);

  const near = async (args) => ids((await read({ mode: 'neighborhood', focus: { nodeId: 'anna.question' }, ...args })).nodes);
  assert.deepEqual(await near({}), ['anna.idea', 'anna.question', 'boris.decision', 'boris.idea', 'understanding.anna', 'understanding.boris']);
  assert.deepEqual(await near({ holder: 'anna' }), ['anna.idea', 'anna.question', 'understanding.anna']);
  assert.deepEqual(await near({ kinds: ['decision'] }), ['anna.question', 'boris.decision', 'boris.idea', 'understanding.anna'], 'with the centre and the way to the match');
  assert.deepEqual(await near({ kinds: ['decision'], limit: 3 }), ['anna.question', 'understanding.anna'], 'within the limit');
});
