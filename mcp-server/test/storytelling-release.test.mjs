// Releasing a story's prose to readers: readers see what the render shows and nothing the author cut or kept
// back (cases from the review of the fixes branch, 2026-09-24).
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { LifeSimulationService } from '../src/service.mjs';
import { releaseStory } from '../src/storytelling-release.mjs';
import { direct, directorPrinciples } from '../src/storytelling-director.mjs';
import { editNarrativeGraph } from '../src/narrative-editing.mjs';
import { storeAuthorRecord } from '../src/storytelling-authoring.mjs';
import { noEventLinkDeclaration, NARRATIVE_HISTORY_REPLAY } from '../src/narrative-grounding.mjs';

const provenance = ['release test'];
const author = ['story-author'];
const noLinkReason = 'This rendering fixture uses placeholder prose outside its modeled bakery Events.';
const scene = (id, text, scopes, extra = {}) => ({ id, node_type: 'storytelling.scene', role: 'story_passage', text, epistemic_status: 'authored_scene', evidence_type: 'fictional_canon',
  authority: { source: 'author', weight: 1 }, access_scopes: scopes, render: 'include', training: 'exclude',
  provenance: [...provenance, noEventLinkDeclaration(text, noLinkReason, 'fixture-author')], ...extra });
const contains = (id, from, to, order, scopes) => ({ id, source: { kind: 'node', node_id: from }, target: { kind: 'node', node_id: to }, family: 'structural', relation: 'contains', order, access_scopes: scopes, provenance });
const release = (service, graphHash, extra = {}) => releaseStory(service, { graphHash, requestId: `release-${Math.random()}`, nodeId: `author.release.${Math.random().toString(36).slice(2, 8)}`,
  storyRootId: 'story', authorId: 'author', accessScopes: author, releaseTo: ['reader'], reason: 'The human approved publishing.', ...extra });

// A release needs a draft direction first; this one finds the ending failing unless told otherwise.
const directed = async (service, graphHash, { failing = false, proseOnly = false, changes = {}, nodeId = `direction.${Math.random().toString(36).slice(2, 8)}` } = {}) => (await direct(service, { graphHash, requestId: `direct-${Math.random()}`,
  storyRootId: 'story', accessScopes: author, stage: 'draft', directorId: 'fresh-reader', independent: true, nodeId,
  summary: 'The director read the draft.', findings: directorPrinciples.filter((item) => item.stage === 'draft').map((item) => ({ principleId: item.id,
    verdict: failing && item.id === 'draft.ending' ? 'fails' : 'holds', evidence: 'The test draft was read against this principle.',
    modelChange: failing && !proseOnly && item.id === 'draft.ending' ? 'Model what each principal pays for the ending.' : null,
    proseChange: failing && proseOnly && item.id === 'draft.ending' ? 'Remove the redundant explanation after the action.' : null, ...(changes[item.id] ?? {}) })),
  ownFindings: [{ name: 'The door as witness', verdict: 'holds', evidence: 'The test draft keeps the door present.', modelChange: null }] })).graphHash;

async function setup(t, nodes, edges, legacy = false) {
  const markdown = await readFile(new URL('../../docs/examples/MINIMAL-MODEL-AND-GRAPH.md', import.meta.url), 'utf8');
  const [, registerRequest] = [...markdown.matchAll(/```json\n([\s\S]*?)```/g)].map((match) => JSON.parse(match[1]));
  const service = new LifeSimulationService();
  t.after(() => service.close());
  await service.initialize();
  const registered = await service.registerModel({ requestId: 'model', model: registerRequest.model });
  const stored = await service.registerNarrativeGraph({ requestId: 'graph', [NARRATIVE_HISTORY_REPLAY]: legacy, narrativeGraph: { schema: 'life-sim-rust-narrative-graph/v1', id: 'release-test',
    revision: { number: 0, reason: 'Release test.', provenance }, source: { kind: 'model', model_hash: registered.modelHash }, roots: ['story'],
    nodes: [{ ...scene('story', '# Title', []), node_type: 'story', role: 'document_root' }, ...nodes], edges } });
  const read = async (graphHash, accessScopes) => service.queryNarrativeGraph({ graphHash, mode: 'full', includeContent: true, accessScopes });
  const render = async (graphHash, accessScopes) => (await service.renderNarrativeGraph({ graphHash, rootIds: ['story'], accessScopes })).text;
  return { service, graphHash: stored.graphHash, read, render };
}

test('text the author cut from a split scene never reaches readers', async (t) => {
  const f = await setup(t, [scene('scene.1', 'She reached the door.\n\nThe killer was her brother all along.', author)], [contains('story.s1', 'story', 'scene.1', 0, author)]);
  const split = await editNarrativeGraph(f.service, { requestId: 'split', graphHash: f.graphHash, accessScopes: author, reason: 'Split into beats.',
    operations: [{ kind: 'split', nodeId: 'scene.1', parts: [{ id: 'scene.1.a', text: 'She reached the door.', noLinkReason }, { id: 'scene.1.b', text: 'The killer was her brother all along.', noLinkReason }] }] });
  const cut = await editNarrativeGraph(f.service, { requestId: 'cut', graphHash: split.graphHash, accessScopes: author, reason: 'Keep the reveal for the last chapter.',
    operations: [{ kind: 'replace_text', nodeId: 'scene.1.b', expectedText: 'The killer was her brother all along.', text: 'Nobody answered.', noLinkReason }] });
  const ready = await directed(f.service, cut.graphHash);
  await assert.rejects(release(f.service, ready), /Containers scene\.1 hold text the render does not show/);
  const released = await release(f.service, ready, { clearHiddenText: true });
  assert.deepEqual(released.clearedHiddenTextNodeIds, ['scene.1']);
  assert.equal(await f.render(released.graphHash, ['reader']), await f.render(cut.graphHash, author), 'a reader sees exactly what the author renders');
  const asReader = await f.read(released.graphHash, ['reader']);
  assert.ok(!asReader.nodes.some((node) => String(node.text ?? '').includes('brother')), 'the cut line is nowhere a reader can query');
});

test('a release never narrows prose that is already public, and reaches scenes inside chapters', async (t) => {
  const chapter = { id: 'chapter.1', node_type: 'section', role: 'metadata', text: '', epistemic_status: 'fictional_artifact', evidence_type: 'fictional_canon',
    authority: { source: 'author', weight: 1 }, access_scopes: author, render: 'exclude', training: 'exclude', provenance };
  const f = await setup(t, [
    scene('scene.1', 'The first scene, released to everyone earlier.', []),
    chapter,
    scene('scene.2', 'The second scene, inside a chapter.', author),
    scene('scene.cut', 'A scene the author dropped.', author, { render: 'exclude' }),
  ], [contains('story.s1', 'story', 'scene.1', 0, []), contains('story.c1', 'story', 'chapter.1', 1, author),
    contains('chapter.s2', 'chapter.1', 'scene.2', 0, author), contains('chapter.cut', 'chapter.1', 'scene.cut', 1, author)]);
  const released = await release(f.service, await directed(f.service, f.graphHash));
  assert.deepEqual(released.releasedNodeIds, ['chapter.1', 'scene.2'], 'the public scene is left alone and the dropped scene is not released');
  const after = await f.read(released.graphHash, [...author, 'reader']);
  assert.deepEqual(after.nodes.find((node) => node.id === 'scene.1').access_scopes, []);
  assert.deepEqual(after.nodes.find((node) => node.id === 'scene.cut').access_scopes, author);
  assert.equal(await f.render(released.graphHash, []), '# Title\n\nThe first scene, released to everyone earlier.', 'public readers keep what they had');
  assert.match(await f.render(released.graphHash, ['reader']), /The second scene, inside a chapter\./);
  await assert.rejects(releaseStory(f.service, { graphHash: f.graphHash, requestId: 'r', nodeId: 'n', storyRootId: 'story', authorId: 'author', accessScopes: author, reason: 'x' }), /releaseTo/,
    'publishing to everyone is always explicit');
});

test('a story is released only after the director has read the draft and its failures were answered in the model', async (t) => {
  const f = await setup(t, [scene('scene.1', 'She reached the door.', author)], [contains('story.s1', 'story', 'scene.1', 0, author)]);
  await assert.rejects(release(f.service, f.graphHash), /Run the director on the draft before release/);
  const failing = await directed(f.service, f.graphHash, { failing: true });
  await assert.rejects(release(f.service, failing), /not yet answered: .*draft\.ending.*the bound model has not changed since/);
  const passing = await directed(f.service, failing);
  await assert.rejects(release(f.service, passing), /draft\.ending/, 'a later passing direction does not answer the earlier failure');
});

test('a prose-only repair releases without changing the world only after an answer and a fresh review of the exact prose', async (t) => {
  const original = 'She closed the door. This meant she wanted it closed.';
  const repaired = 'She closed the door.';
  const f = await setup(t, [scene('scene.1', original, author)], [contains('story.s1', 'story', 'scene.1', 0, author)]);
  const modelHash = (await f.read(f.graphHash, author)).graph.source.model_hash;
  const failing = await directed(f.service, f.graphHash, { failing: true, proseOnly: true, nodeId: 'direction.prose' });
  await assert.rejects(release(f.service, failing), /changed prose needs a fresh passing draft direction/);
  const answer = await storeAuthorRecord(f.service, { graphHash: failing, requestId: 'repair-answer', nodeId: 'repair.answer',
    storyRootId: 'story', authorId: 'author', accessScopes: author, kind: 'revision',
    text: 'The repetitive explanation is to be removed; the action and modeled facts remain unchanged.',
    links: [{ relation: 'answers', targetNodeId: 'direction.prose' }] });
  await assert.rejects(release(f.service, answer.graphHash), /changed prose needs a fresh passing draft direction/, 'the answer alone cannot approve an unchanged failed draft');
  const unchanged = await directed(f.service, answer.graphHash);
  await assert.rejects(release(f.service, unchanged), /changed prose needs a fresh passing draft direction/, 'a new passing verdict on unchanged prose does not perform the planned repair');
  const edited = await editNarrativeGraph(f.service, { requestId: 'prose-repair', graphHash: unchanged, accessScopes: author,
    reason: 'Remove repeated explanation.', operations: [{ kind: 'replace_text', nodeId: 'scene.1', expectedText: original, text: repaired, noLinkReason }] });
  await assert.rejects(release(f.service, edited.graphHash), /changed prose needs a fresh passing draft direction/, 'the edit also needs a fresh read');
  const reviewed = await directed(f.service, edited.graphHash);
  const afterReview = await editNarrativeGraph(f.service, { requestId: 'unread-repair', graphHash: reviewed, accessScopes: author,
    reason: 'Make one more wording change.', operations: [{ kind: 'replace_text', nodeId: 'scene.1', expectedText: repaired, text: 'She quietly closed the door.', noLinkReason }] });
  await assert.rejects(release(f.service, afterReview.graphHash), /prose has changed since the director read it/, 'approval stays bound to the exact text and sequence');
  const current = await directed(f.service, afterReview.graphHash);
  const released = await release(f.service, current);
  const final = await f.read(released.graphHash, author);
  assert.equal(final.graph.source.model_hash, modelHash, 'no artificial world revision was needed');
  assert.equal(await f.render(released.graphHash, ['reader']), '# Title\n\nShe quietly closed the door.');
  assert.equal(JSON.parse(final.nodes.find((node) => node.id === 'direction.prose').text).data.findings.find((finding) => finding.principleId === 'draft.ending').verdict, 'fails', 'the original finding remains as evidence');
  assert.ok(final.edges.some((edge) => edge.relation === 'answers' && edge.source.node_id === 'repair.answer' && edge.target.node_id === 'direction.prose'));
});

test('shared voices and a quiet scene can be explicitly assessed and kept without a fabricated defect', async (t) => {
  const f = await setup(t, [scene('scene.1', 'Together they said good night. The room became still.', author)], [contains('story.s1', 'story', 'scene.1', 0, author)]);
  const changes = {
    'draft.voice': { verdict: 'holds', evidence: 'Their shared ritual language expresses a long common history; forcing a contrast would weaken it.' },
    'draft.character-test': { verdict: 'not-this-story', evidence: 'This quiet coda supplies breathing room after the prior turn; it does not need an additional character test.' },
  };
  const reviewed = await directed(f.service, f.graphHash, { nodeId: 'direction.keep', changes });
  const released = await release(f.service, reviewed);
  assert.match(await f.render(released.graphHash, ['reader']), /Together they said good night/);
  const record = JSON.parse((await f.read(released.graphHash, author)).nodes.find((node) => node.id === 'direction.keep').text).data;
  for (const [principleId, finding] of Object.entries(changes)) {
    assert.equal(record.findings.find((item) => item.principleId === principleId).verdict, finding.verdict);
    assert.equal(record.findings.find((item) => item.principleId === principleId).evidence, finding.evidence);
  }
});

test('release refuses legacy unlinked prose and records an explicit per-passage waiver after repair', async (t) => {
  const f = await setup(t, [scene('legacy', 'An unmodeled textual transition.', author, { provenance })], [contains('story.legacy', 'story', 'legacy', 0, author)], true);
  const ready = await directed(f.service, f.graphHash);
  const before = (await f.service.listNarrativeRevisions({})).revisions.length;
  await assert.rejects(release(f.service, ready), /legacy.*Nothing was written/);
  assert.equal((await f.service.listNarrativeRevisions({})).revisions.length, before);
  const repaired = await editNarrativeGraph(f.service, { graphHash: ready, requestId: 'declare-transition', author: 'calling-agent', accessScopes: author,
    reason: 'Declare why this transition does not depict a modeled Event.', operations: [{ kind: 'replace_text', nodeId: 'legacy',
      expectedText: 'An unmodeled textual transition.', text: 'An unmodeled textual transition.', noLinkReason: 'This is an editorial transition, without a depicted Event in the fictional world.' }] });
  const released = await release(f.service, repaired.graphHash);
  assert.equal(released.intentionallyUnlinked.length, 1);
  assert.equal(released.intentionallyUnlinked[0].nodeId, 'legacy');
  assert.equal(released.intentionallyUnlinked[0].author, 'calling-agent');
  assert.match(released.intentionallyUnlinked[0].reason, /editorial transition/);
});

test('reader release preserves visible Event depiction links without exposing author reviews', async (t) => {
  const f = await setup(t, [scene('scene.1', 'The offer lay beside the ovens.', author, { provenance })], [contains('story.s1', 'story', 'scene.1', 0, author),
    { id: 'scene.event', source: { kind: 'node', node_id: 'scene.1' }, target: { kind: 'anchor', anchor_kind: 'event', anchor_id: 'event.offer' }, family: 'grounding', relation: 'renders', access_scopes: author, provenance }]);
  const released = await release(f.service, await directed(f.service, f.graphHash));
  const read = await f.read(released.graphHash, ['reader']);
  assert.ok(read.edges.some((edge) => edge.id === 'scene.event'));
  assert.ok(!read.nodes.some((node) => node.role === 'externalized_reflection'));
  assert.deepEqual(released.intentionallyUnlinked, []);
  assert.deepEqual(released.tellingPhasesNeedingReview, []);
});

test('a release names telling phases whose passages changed since they were read, without refusing it', async (t) => {
  const span = { id: 'span.offer', node_type: 'document.span', role: 'metadata', title: 'span.offer', epistemic_status: 'authored', evidence_type: 'fictional_canon',
    authority: { source: 'author', weight: 1 }, access_scopes: author, render: 'exclude', training: 'exclude', provenance,
    text: JSON.stringify({ schema: 'meaning-model-document-span/v1', documentId: 'story', start: { nodeId: 'scene.1', boundary: 'start' }, end: { nodeId: 'scene.1', boundary: 'end' } }) };
  const f = await setup(t, [scene('scene.1', 'The offer lay beside the ovens.', author), span], [contains('story.s1', 'story', 'scene.1', 0, author),
    { id: 'span.offer.document', source: { kind: 'node', node_id: 'span.offer' }, target: { kind: 'node', node_id: 'story' }, family: 'semantic', relation: 'about', access_scopes: author, provenance }]);
  const recorded = await storeAuthorRecord(f.service, { graphHash: f.graphHash, exactRevision: true, requestId: 'telling', nodeId: 'telling.offer', storyRootId: 'story',
    authorId: 'author', accessScopes: author, kind: 'assessment', text: 'How the offer is held back.',
    data: { schema: 'meaning-model-document-process/v1', documentId: 'story', label: 'The offer', question: 'When does the reader see the offer?',
      summary: 'It is shown before it is explained.', states: [{ label: 'Shown', spanId: 'span.offer', description: 'The offer is visible.',
        evidence: [{ nodeId: 'scene.1', excerpt: 'The offer lay' }] }] } });
  // The quoted excerpt survives the edit; the passage it was read in does not.
  const edited = await editNarrativeGraph(f.service, { requestId: 'edit', graphHash: recorded.graphHash, accessScopes: author, reason: 'Tighten the line.',
    operations: [{ kind: 'replace_text', nodeId: 'scene.1', expectedText: 'The offer lay beside the ovens.', text: 'The offer lay beside the cooling ovens.', noLinkReason }] });
  const released = await release(f.service, await directed(f.service, edited.graphHash));
  assert.deepEqual(released.tellingPhasesNeedingReview.map(({ processNodeId, phase, reason }) => ({ processNodeId, phase, reason })),
    [{ processNodeId: recorded.recordNodeId, phase: 'Shown', reason: 'passages_changed' }]);
  assert.match(released.nextStep, /1 telling phase was not current at release/u);
  const decision = (await f.read(released.graphHash, author)).nodes.find((node) => node.id === released.decisionNodeId);
  assert.deepEqual(JSON.parse(decision.text).data.release.tellingPhasesNeedingReview.map((phase) => phase.processNodeId), [recorded.recordNodeId]);
});

test('release grounding checks native next-chain prose beyond containment children', async (t) => {
  const f = await setup(t, [scene('first', 'An introductory transition.', author), scene('next', 'A second unlinked passage.', author, { provenance })],
    [contains('story.first', 'story', 'first', 0, author), { ...contains('first.next', 'first', 'next', 0, author), relation: 'next' }], true);
  const ready = await directed(f.service, f.graphHash);
  assert.match(await f.render(ready, author), /A second unlinked passage/);
  await assert.rejects(release(f.service, ready), /noLinkReason: next/);
});

test('a release opens the passages joined by next, as the render shows them', async (t) => {
  const next = (id, from, to) => ({ ...contains(id, from, to, 0, author), relation: 'next' });
  const f = await setup(t, [scene('one', 'She opened the letter.', author), scene('two', 'It was from her mother.', author), scene('three', 'She burned it.', author)],
    [contains('story.one', 'story', 'one', 0, author), next('one.two', 'one', 'two'), next('two.three', 'two', 'three')]);
  const released = await release(f.service, await directed(f.service, f.graphHash));
  assert.deepEqual(released.releasedNodeIds, ['one', 'three', 'two']);
  assert.match(await f.render(released.graphHash, ['reader']), /letter\.\n\nIt was from her mother\.\n\nShe burned it\./u);
  assert.equal(await f.render(released.graphHash, ['reader']), await f.render(released.graphHash, author));
  // A passage that a chapter holds is opened with its chapter, also when a chain leads to it sooner.
  const chapter = (id) => scene(id, '', author, { render: 'exclude' });
  const h = await setup(t, [scene('one', 'She opened the letter.', author), chapter('chapter'), chapter('section'), scene('two', 'It was from her mother.', author)],
    [contains('story.one', 'story', 'one', 0, author), next('one.two', 'one', 'two'), contains('story.chapter', 'story', 'chapter', 1, author), contains('chapter.section', 'chapter', 'section', 0, author), contains('section.two', 'section', 'two', 0, author)]);
  assert.deepEqual((await release(h.service, await directed(h.service, h.graphHash))).releasedNodeIds, ['chapter', 'one', 'section', 'two']);
  // A chain through text the render does not show opens up to that text, as it did, and the reply says what stays closed.
  const g = await setup(t, [scene('one', 'She opened the letter.', author), scene('aside', 'A note to myself.', author, { render: 'exclude' }), scene('three', 'She burned it.', author)],
    [contains('story.one', 'story', 'one', 0, author), next('one.aside', 'one', 'aside'), next('aside.three', 'aside', 'three')]);
  const ready = await directed(g.service, g.graphHash);
  const part = await release(g.service, ready);
  assert.deepEqual(part.releasedNodeIds, ['one']);
  assert.match(part.nextStep, /1 rendered passage stays closed \(three\)/u);
  const whole = await release(g.service, ready, { clearHiddenText: true });
  assert.deepEqual([whole.releasedNodeIds, whole.clearedHiddenTextNodeIds], [['aside', 'one', 'three'], ['aside']]);
  assert.doesNotMatch(whole.nextStep, /stays closed/u);
});

// Reproduces a review finding of 29 September: the decision record is visible to every scope the release was given,
// so it must not copy a telling phase that some of those scopes cannot read.
test('a release decision never shows an author-only telling phase to a wider scope, while the caller still hears of it', async (t) => {
  const both = ['editor', 'story-author'];
  const span = { id: 'span.offer', node_type: 'document.span', role: 'metadata', title: 'span.offer', epistemic_status: 'authored', evidence_type: 'fictional_canon',
    authority: { source: 'author', weight: 1 }, access_scopes: both, render: 'exclude', training: 'exclude', provenance,
    text: JSON.stringify({ schema: 'meaning-model-document-span/v1', documentId: 'story', start: { nodeId: 'scene.1', boundary: 'start' }, end: { nodeId: 'scene.1', boundary: 'end' } }) };
  const f = await setup(t, [scene('scene.1', 'The offer lay beside the ovens.', both), span], [contains('story.s1', 'story', 'scene.1', 0, both),
    { id: 'span.offer.document', source: { kind: 'node', node_id: 'span.offer' }, target: { kind: 'node', node_id: 'story' }, family: 'semantic', relation: 'about', access_scopes: both, provenance }]);
  // A record both scopes can read comes first, so the author understanding root is shared with the editor.
  const shared = await storeAuthorRecord(f.service, { graphHash: f.graphHash, exactRevision: true, requestId: 'shared', nodeId: 'note.shared', storyRootId: 'story',
    authorId: 'author', accessScopes: both, kind: 'idea', text: 'The editor may read this idea.', data: {}, about: [{ nodeId: 'story' }] });
  const secret = await storeAuthorRecord(f.service, { graphHash: shared.graphHash, exactRevision: true, requestId: 'telling', nodeId: 'telling.private', storyRootId: 'story',
    authorId: 'author', accessScopes: author, kind: 'assessment', text: 'Only the author reads this telling process.',
    data: { schema: 'meaning-model-document-process/v1', documentId: 'story', label: 'Private telling', question: 'When does the reader see the offer?',
      summary: 'It is shown before it is explained.', states: [{ label: 'Author-only telling phase', spanId: 'span.offer', description: 'The offer is visible.',
        evidence: [{ nodeId: 'scene.1', excerpt: 'The offer lay' }] }] } });
  const edited = await editNarrativeGraph(f.service, { requestId: 'edit', graphHash: secret.graphHash, accessScopes: both, reason: 'Tighten the line.',
    operations: [{ kind: 'replace_text', nodeId: 'scene.1', expectedText: 'The offer lay beside the ovens.', text: 'The offer lay beside the cooling ovens.', noLinkReason }] });
  const released = await releaseStory(f.service, { graphHash: await directed(f.service, edited.graphHash), requestId: 'release-both', nodeId: 'author.release.both',
    storyRootId: 'story', authorId: 'author', accessScopes: both, releaseTo: ['reader'], reason: 'The human approved publishing.' });
  assert.deepEqual(released.tellingPhasesNeedingReview.map((phase) => phase.phase), ['Author-only telling phase'], 'the caller, who holds both scopes, is told');
  const asEditor = await f.read(released.graphHash, ['editor']);
  const decision = asEditor.nodes.find((node) => node.id === released.decisionNodeId);
  assert.ok(decision, 'the editor can read the release decision, so the test would see a leak');
  assert.deepEqual(JSON.parse(decision.text).data.release.tellingPhasesNeedingReview, []);
  assert.ok(!JSON.stringify(asEditor).includes('Author-only telling phase'), 'nothing the editor can read names the private phase');
});
