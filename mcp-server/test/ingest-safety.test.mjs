import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { LifeSimulationService } from '../src/service.mjs';
import { proposeCutShares } from '../src/cut-shares.mjs';
import { ingestSituation, ingestSchema } from '../src/situation-ingest.mjs';
import { rebindNarrativeGraph } from '../src/narrative-rebind.mjs';

const modelHash = 'a'.repeat(64), nextModel = 'b'.repeat(64), graphHash = 'c'.repeat(64), nextGraph = 'd'.repeat(64);
const question = { question: 'Which account best describes the event?', answers: [{ key: 'activity', meaning: 'Protocol activity.' }] };
const cutRequest = { ...question, modelHash, events: [{ eventId: 'world' }] };
const ingestRequest = { requestId: 'ingest', modelHash, events: [{ eventId: 'new', parentEventId: 'world', boundary: 'Protocol release observation.', description: 'A new protocol release is observed and discussed.' }], questions: [{ id: 'theme', ...question }] };
function fixture() {
  const calls = { estimates: 0, revisions: 0, rebinds: 0, notes: 0 };
  const definition = { id: 'test', revision: { number: 0 }, meaning_model: { events: [{ id: 'world', boundary: 'Protocol activity.', description: 'Protocol development and discussion over the observed period.' }], event_relations: [], normalized_cuts: [], referents: [] } };
  const view = { graph_hash: graphHash, content_included: true, graph: { id: 'graph', node_count: 1, edge_count: 0, root_count: 1, revision: { number: 0 }, source: { kind: 'model', model_hash: modelHash } }, roots: ['report'], nodes: [{ id: 'report', role: 'document_root', text: '# Report' }], edges: [] };
  const service = {
    async inspectModel({ modelHash: requested }) { return { model: structuredClone(definition), summary: { revision: { previous_model_hash: requested === nextModel ? modelHash : null } } }; },
    async reviseModel(input) { calls.revisions += 1; calls.revised = input; return { modelHash: nextModel, stored: true }; },
    async queryNarrativeGraph({ graphHash: requested }) { const result = structuredClone(view); result.graph_hash = requested; if (requested === nextGraph) { result.graph.source.model_hash = nextModel; result.graph.revision.number = 1; } return result; },
    async reviseNarrativeGraphByDelta() { calls.rebinds += 1; return { graphHash: nextGraph, stored: true }; },
    async applyNarrativeBatch(input) { calls.notes += 1; calls.batch = input; return { graphHash: 'e'.repeat(64), stored: true }; },
  };
  const estimator = { backend: 'typesafe', model: 'jev-test', async estimate() {
    calls.estimates += 1;
    const activity = calls.estimates * 0.2;
    return { answers: { shares: { type: 'choice', probabilities: { activity, remainder: 1 - activity }, confidence: 0.8 } }, usage: { input_tokens: 5, output_tokens: 1 } };
  } };
  return { calls, definition, view, service, estimator };
}

test('Cut proposal adoption and identical concurrent retries never re-estimate accepted values', async () => {
  const f = fixture();
  const proposed = await proposeCutShares(cutRequest, f.estimator, f.service);
  assert.equal(f.calls.revisions, 0);
  const apply = { ...cutRequest, apply: true, requestId: 'apply', proposalId: proposed.proposalId };
  const [first, concurrent] = await Promise.all([proposeCutShares(apply, f.estimator, f.service), proposeCutShares(apply, f.estimator, f.service)]);
  const repeated = await proposeCutShares(apply, f.estimator, f.service);
  assert.deepEqual(first.proposals, proposed.proposals);
  assert.equal(proposed.estimatorCallsThisRequest, 1);
  assert.equal(first.estimatorCallsThisRequest, 0, 'adopting a saved proposal makes no provider call, though it reports the estimate\'s usage');
  assert.deepEqual(first, concurrent);
  assert.deepEqual(first, repeated);
  assert.equal(f.calls.estimates, 1);
  assert.equal(f.calls.revisions, 1);
  assert.equal(f.calls.revised.model.meaning_model.normalized_cuts[0].answers.find((answer) => answer.key === 'activity').meaning, question.answers[0].meaning);
  assert.equal(f.calls.revised.model.meaning_model.normalized_cuts[0].answers.find((answer) => answer.key === 'remainder').meaning, 'Something else, or no single named answer dominates.');
  await assert.rejects(proposeCutShares({ ...apply, question: 'Changed meaning.' }, f.estimator, f.service), /different cut-shares payload/);
  await assert.rejects(proposeCutShares({ ...apply, requestId: 'changed', question: 'Changed meaning.' }, f.estimator, f.service), /different modeling inputs/);
});

test('ingest proposals use their exact reviewed values even with the provider subsequently disabled', async () => {
  const f = fixture();
  const preview = await ingestSituation(ingestRequest, f.estimator, f.service);
  const input = { ...ingestRequest, apply: true, proposalId: preview.proposalId };
  const applied = await ingestSituation(input, null, f.service);
  assert.deepEqual(applied.proposals, preview.proposals);
  assert.equal(preview.estimatorCallsThisRequest > 0, true);
  assert.equal(applied.estimatorCallsThisRequest, 0);
  assert.deepEqual(applied.usage, preview.usage, 'usage belongs to the estimate');
  const cut = f.calls.revised.model.meaning_model.normalized_cuts[0];
  assert.equal(cut.answers.find((answer) => answer.key === 'activity').meaning, question.answers[0].meaning);
  assert.equal(cut.answers.find((answer) => answer.key === 'remainder').meaning, 'Something else, or no single named answer dominates.');
  assert.deepEqual(await ingestSituation(input, null, f.service), applied);
  assert.equal(f.calls.estimates, 1);
  assert.equal(f.calls.revisions, 1);
});

test('direct ingest apply freezes estimates for retries and reports partial graph failures honestly', async () => {
  const f = fixture();
  const ordinaryRebind = f.service.reviseNarrativeGraphByDelta;
  let fail = true;
  f.service.reviseNarrativeGraphByDelta = async (input) => { if (fail) { fail = false; throw new Error('Temporary storage outage.'); } return ordinaryRebind(input); };
  const input = { ...ingestRequest, apply: true, graph: { graphHash, accessScopes: ['modeler'] } };
  const partial = await ingestSituation(input, f.estimator, f.service);
  assert.equal(partial.partial, true);
  assert.equal(partial.applied.modelHash, nextModel);
  assert.equal(partial.failure.stage, 'rebind');
  const resumed = await ingestSituation(input, f.estimator, f.service);
  assert.equal(resumed.partial, undefined);
  assert.equal(resumed.rebound.graphHash, nextGraph);
  assert.equal(f.calls.estimates, 1);
  assert.equal(f.calls.revisions, 1);
});

test('refused applies hold no more memory than their estimates, so correct ones still go through, and a retry keeps what was paid for', async () => {
  const f = fixture();
  const supplied = { distributions: [{ questionId: 'theme', eventId: 'new', probabilities: { activity: 0.6 }, suppliedBy: 'modeler' }] };
  // No estimator and no distributions: nothing was estimated, so nothing is kept and the request can be corrected.
  for (let index = 0; index < 20; index += 1) await assert.rejects(ingestSituation({ ...ingestRequest, apply: true, requestId: `pending.${index}` }, null, f.service), /apply needs a distribution/u);
  assert.ok((await ingestSituation({ ...ingestRequest, ...supplied, apply: true, requestId: 'pending.0' }, null, f.service)).applied);
  // Refused by the engine after the estimate was paid for.
  const revise = f.service.reviseModel;
  f.service.reviseModel = async () => { throw new Error('The engine refuses this revision.'); };
  const paid = (index) => ({ ...ingestRequest, apply: true, requestId: `paid.${index}` });
  for (let index = 0; index < 20; index += 1) await assert.rejects(ingestSituation(paid(index), { ...f.estimator, estimate: async () => { f.calls.estimates += 1; return { answers: { shares: { type: 'choice', probabilities: { activity: 0.4, remainder: 0.6 }, confidence: 0.8 } } }; } }, f.service), /engine refuses/u);
  f.service.reviseModel = revise;
  assert.equal(f.calls.estimates, 20);
  const retried = await ingestSituation(paid(3), f.estimator, f.service);
  assert.equal(retried.proposals[0].answers.find((answer) => answer.key === 'activity').weight, 0.4);
  assert.equal(f.calls.estimates, 20, 'the retry pays for nothing');
});

test('ingest checks note targets and complete scopes before spending provider calls or revising a model', async () => {
  const f = fixture();
  await assert.rejects(ingestSituation({ ...ingestRequest, apply: true, graph: { graphHash, accessScopes: ['modeler'], notes: [{ nodeId: 'note', text: 'Review.', holder: 'modeler', links: [{ relation: 'about', targetNodeId: 'missing' }] }] } }, f.estimator, f.service), /unknown node/);
  f.view.graph.node_count = 2;
  await assert.rejects(ingestSituation({ ...ingestRequest, apply: true, graph: { graphHash, accessScopes: ['modeler'] } }, f.estimator, f.service), /complete graph/);
  assert.equal(f.calls.revisions, 0);
  assert.equal(f.calls.estimates, 0);
});

test('notes cannot anchor a newly created event to a predecessor graph when rebind is disabled', async () => {
  const f = fixture();
  await assert.rejects(ingestSituation({ ...ingestRequest, apply: true, graph: { graphHash, rebind: false, accessScopes: ['modeler'], notes: [{ nodeId: 'note', text: 'Review.', holder: 'modeler', aboutEventIds: ['new'] }] } }, f.estimator, f.service), /unknown event new/);
  assert.equal(f.calls.revisions, 0);
});

test('malformed distributions fail closed and duplicates cannot silently overwrite one another', async () => {
  for (const probabilities of [{ activity: -0.1, remainder: 1.1 }, { activity: 0.2 }, { activity: 0.2, remainder: 0.8, invented: 0 }, { activity: '0.2', remainder: 0.8 }, { activity: 0.2, remainder: 0.2 }]) {
    const f = fixture();
    f.estimator.estimate = async () => ({ answers: { shares: { type: 'choice', probabilities } } });
    await assert.rejects(proposeCutShares({ ...cutRequest, apply: true, requestId: 'invalid' }, f.estimator, f.service), /Probability|probability/);
    assert.equal(f.calls.revisions, 0);
  }
  const distribution = { questionId: 'theme', eventId: 'new', probabilities: { activity: 0.2, remainder: 0.8 } };
  assert.throws(() => ingestSchema.parse({ ...ingestRequest, distributions: [distribution, distribution] }), /unique/);
  assert.throws(() => ingestSchema.parse({ ...ingestRequest, distributions: [{ ...distribution, probabilities: { made_up: 1 } }] }), /Unknown answer key/);
  assert.throws(() => ingestSchema.parse({ ...ingestRequest, questions: [{ id: 'theme', ...question, eventIds: ['new', 'new'] }] }), /unique/);
});

async function engineFixture(t) {
  const blocks = [...(await readFile(new URL('../../docs/examples/MINIMAL-MODEL-AND-GRAPH.md', import.meta.url), 'utf8')).matchAll(/```json\n([\s\S]*?)\n```/g)].map((match) => JSON.parse(match[1]));
  const service = new LifeSimulationService();
  t.after(() => service.close());
  await service.initialize();
  const registered = await service.registerModel(blocks[1]);
  const graphInput = JSON.parse(JSON.stringify(blocks[2]).replaceAll('MODEL_HASH', registered.modelHash));
  const graph = graphInput.narrativeGraph;
  graph.roots.push('private.root');
  graph.nodes.push({ id: 'private.root', node_type: 'understanding_process_root', role: 'metadata', text: 'Private model review process.', authority: { source: 'reviewer', weight: 1 }, epistemic_status: 'authored_proposal', evidence_type: 'creative_hypothesis', access_scopes: ['secret'], render: 'exclude', training: 'exclude', provenance: ['regression'] },
    { id: 'private.note', node_type: 'note', role: 'externalized_reflection', holder: 'reviewer', text: 'Keep this assessment.', authority: { source: 'reviewer', weight: 1 }, epistemic_status: 'authored_proposal', evidence_type: 'creative_hypothesis', access_scopes: ['secret'], render: 'exclude', training: 'exclude', provenance: ['regression'] });
  graph.edges.push({ id: 'private.placement', source: { kind: 'node', node_id: 'private.root' }, target: { kind: 'node', node_id: 'private.note' }, family: 'structural', relation: 'contains', order: 0, access_scopes: ['secret'], provenance: ['regression'] });
  const stored = await service.registerNarrativeGraph(graphInput);
  return { service, registered, stored, definition: blocks[1].model };
}

test('real Rust rebind refuses a filtered projection and preserves all private nodes, edges, roots and old history', async (t) => {
  const f = await engineFixture(t);
  const successor = structuredClone(f.definition);
  successor.revision = { number: 1, previous_model_hash: f.registered.modelHash, reason: 'Rebind preservation test.', provenance: ['regression'] };
  const model = await f.service.reviseModel({ requestId: 'next-model', previousModelHash: f.registered.modelHash, model: successor });
  const input = { requestId: 'rebind', graphHash: f.stored.graphHash, modelHash: model.modelHash };
  const publicView = await f.service.queryNarrativeGraph({ graphHash: f.stored.graphHash, mode: 'full', includeContent: true });
  assert.equal(publicView.returned_node_count, publicView.total_node_count, 'visible counts misleadingly agree');
  assert.ok(publicView.returned_node_count < publicView.graph.node_count);
  await assert.rejects(rebindNarrativeGraph(f.service, input), /complete graph/);
  const rebound = await rebindNarrativeGraph(f.service, { ...input, accessScopes: ['secret'] });
  const read = (hash) => f.service.queryNarrativeGraph({ graphHash: hash, mode: 'full', includeContent: true, accessScopes: ['secret'] });
  const old = await read(f.stored.graphHash), current = await read(rebound.graphHash);
  assert.deepEqual(current.roots, old.roots);
  assert.deepEqual(current.nodes.map((node) => [node.id, node.text]), old.nodes.map((node) => [node.id, node.text]));
  assert.deepEqual(current.edges.map((edge) => edge.id), old.edges.map((edge) => edge.id));
});

test('real Rust ingest registers a new event, exact supplied Cut and actual Understanding Node in the rebound graph', async (t) => {
  const f = await engineFixture(t);
  const input = { requestId: 'real-ingest', modelHash: f.registered.modelHash, apply: true,
    events: [{ eventId: 'event.followup', parentEventId: 'event.world', boundary: 'Follow-up observation.', description: 'A follow-up observation of the same activity.', interval: { start: 7, end: 8 } }],
    questions: [{ id: 'theme', ...question }], distributions: [{ questionId: 'theme', eventId: 'event.followup', probabilities: { activity: 0.7, remainder: 0.3 } }],
    graph: { graphHash: f.stored.graphHash, accessScopes: ['secret'], notes: [{ nodeId: 'followup.note', text: 'The category remains uncertain; compare the next observation before adopting a causal explanation.', holder: 'modeler', aboutEventIds: ['event.followup'] }] } };
  const result = await ingestSituation(input, null, f.service);
  assert.equal(result.partial, undefined, JSON.stringify(result.failure));
  const view = await f.service.queryNarrativeGraph({ graphHash: result.notes.graphHash, mode: 'full', includeContent: true, accessScopes: ['secret'] });
  assert.equal(view.nodes.find((node) => node.id === 'followup.note').role, 'externalized_reflection');
  assert.equal(view.graph.source.model_hash, result.applied.modelHash);
  assert.ok(view.nodes.some((node) => node.id === 'private.note'));
  assert.deepEqual(await ingestSituation(input, null, f.service), result);
});

test('an ingest that replaces Cuts leaves a settled forecast with the weights it was issued with, and says so', async () => {
  const f = fixture();
  const issued = { id: 'cut.world.theme', parent_event_id: 'world', question: question.question, unit: 'share of one budget', answers: [{ key: 'activity', weight: 0.7, meaning: question.answers[0].meaning }, { key: 'remainder', weight: 0.3 }], provenance: ['issued'] };
  f.definition.meaning_model.normalized_cuts.push(issued, { ...issued, id: 'cut.world.open' });
  f.definition.meaning_model.events.push({ id: 'outcome', boundary: 'The release shipped.', description: 'The protocol was active that week.' });
  f.definition.meaning_model.event_relations.push({ id: 'settled', kind: 'realizes_forecast', source_event_id: 'outcome', target_event_id: 'world', forecast_answer: { cut_id: issued.id, answer_key: 'activity' } });
  const result = await ingestSituation({ requestId: 'again', modelHash, events: [{ eventId: 'world' }], questions: ['theme', 'open'].map((id) => ({ id, ...question })), replaceExisting: true, apply: true }, f.estimator, f.service);
  const stored = new Map(f.calls.revised.model.meaning_model.normalized_cuts.map((cut) => [cut.id, cut]));
  assert.deepEqual(stored.get('cut.world.theme'), issued);
  assert.equal(stored.get('cut.world.open').answers[0].weight, 0.4, 'the rest of the call is stored');
  assert.deepEqual(result.applied.cutIds, ['cut.world.open']);
  assert.equal(result.warnings.length, 1);
  assert.match(result.warnings[0], /cut\.world\.theme .*outcome is recorded.*theme\.recheck/);
});

test('a Cut that divides one answer of another still divides it when it is estimated again, unless conditionedOn is null', async () => {
  const f = fixture();
  const stored = (id, extra) => ({ id, parent_event_id: 'world', question: question.question, unit: 'share of one budget', answers: [{ key: 'activity', weight: 0.7 }, { key: 'remainder', weight: 0.3 }], provenance: ['earlier'], ...extra });
  const conditioning = { cut_id: 'cut.world.whole', answer_key: 'shipping' };
  f.definition.meaning_model.normalized_cuts.push(stored('cut.world.whole', { question: 'What fills the week?', answers: [{ key: 'shipping', weight: 0.5, meaning: 'Work on the release.' }, { key: 'remainder', weight: 0.5 }] }), stored('cut.world.theme', { conditioning }));
  const told = [];
  const estimator = { ...f.estimator, estimate: (...asked) => { told.push(JSON.stringify(asked)); return f.estimator.estimate(); } };
  const again = { modelHash, replaceExisting: true, apply: true };
  for (const [tool, estimate] of [
    ['shares', (extra) => proposeCutShares({ ...again, ...question, requestId: `shares.${told.length}`, events: [{ eventId: 'world', cutId: 'cut.world.theme', ...extra }] }, estimator, f.service)],
    ['ingest', (extra) => ingestSituation({ ...again, requestId: `ingest.${told.length}`, events: [{ eventId: 'world' }], questions: [{ id: 'theme', ...question, ...extra }] }, estimator, f.service)],
  ]) {
    const written = () => f.calls.revised.model.meaning_model.normalized_cuts.find((cut) => cut.id === 'cut.world.theme');
    const kept = await estimate({});
    assert.deepEqual(written().conditioning, conditioning, tool);
    assert.match(told.at(-1), /What fills the week\?/, 'the estimator is told which part it divides');
    assert.match(kept.warnings.join(' '), /cut\.world\.theme still divides answer shipping of cut\.world\.whole.*conditionedOn: null/);
    await estimate({ conditionedOn: null });
    assert.equal(written().conditioning, undefined, `${tool}: null makes it divide the whole`);
  }
});

test('a reviewed proposal can still be adopted when the apply has to set replaceExisting', async () => {
  const f = fixture();
  f.definition.meaning_model.normalized_cuts.push(...['cut.estimated.world', 'cut.world.theme'].map((id) => ({ id, parent_event_id: 'world', question: question.question, unit: 'explanatory share, relative weights not probabilities',
    answers: [{ key: 'activity', weight: 0.9 }, { key: 'remainder', weight: 0.1 }], provenance: ['modeler'] })));
  for (const [name, run, request] of [['cut-shares', proposeCutShares, cutRequest], ['ingest', ingestSituation, { ...ingestRequest, events: [{ eventId: 'world' }] }]]) {
    const before = f.calls.estimates;
    const preview = await run({ ...request, requestId: `${name}.preview` }, f.estimator, f.service);
    const apply = { ...request, apply: true, proposalId: preview.proposalId };
    await assert.rejects(run({ ...apply, requestId: `${name}.1` }, f.estimator, f.service), /set replaceExisting/u);
    const applied = await run({ ...apply, requestId: `${name}.2`, replaceExisting: true }, f.estimator, f.service);
    assert.deepEqual([applied.proposals, applied.applied.cutIds.length, f.calls.estimates - before], [preview.proposals, 1, 1], name);
  }
});

test('a second question about an Event is not advised to replace the first one\'s answer', async () => {
  const f = fixture();
  f.definition.meaning_model.normalized_cuts.push(...['cut.estimated.world', 'cut.world.theme'].map((id) => ({ id, parent_event_id: 'world', question: 'What does the world feel?', unit: 'share of feeling',
    answers: [{ key: 'calm', weight: 0.7 }, { key: 'remainder', weight: 0.3 }], provenance: ['modeler'] })));
  for (const [run, request, id, own, changed] of [[proposeCutShares, cutRequest, 'cut.estimated.world', 'a cutId of its own', { events: [{ eventId: 'world', cutId: 'cut.account' }] }],
    [ingestSituation, { ...ingestRequest, events: [{ eventId: 'world' }] }, 'cut.world.theme', 'an id of its own', { questions: [{ id: 'account', ...question }] }]]) {
    const apply = { ...request, apply: true };
    await assert.rejects(run({ ...apply, requestId: `${id}.1` }, f.estimator, f.service),
      (error) => error.message === `Cut ${id} already exists and asks another question ("What does the world feel?"). Give this one ${own} to keep both, or set replaceExisting to supersede it.`);
    const both = await run({ ...apply, ...changed, requestId: `${id}.2` }, f.estimator, f.service);
    assert.ok(!both.applied.cutIds.includes(id) && f.calls.revised.model.meaning_model.normalized_cuts.some((cut) => cut.id === id && cut.answers[0].key === 'calm'));
    const replaced = await run({ ...apply, requestId: `${id}.3`, replaceExisting: true }, f.estimator, f.service);
    assert.deepEqual(replaced.applied.cutIds, [id]);
    assert.ok(replaced.warnings.some((warning) => warning.startsWith(`${id} asked another question before ("What does the world feel?")`)), 'replaced as asked, and said');
  }
});

test('a question or a boundary longer than the model keeps is named before an estimate is paid for, and a preview only warns', async () => {
  const f = fixture();
  const long = 'Она снова считает кассу. '.repeat(24).trim();
  const [named, bound] = [{ ...question, question: long }, { ...ingestRequest.events[0], boundary: long }];
  for (const [run, request, what] of [[proposeCutShares, { ...cutRequest, ...named }, 'The question'],
    [ingestSituation, { ...ingestRequest, questions: [{ id: 'theme', ...named }] }, 'The question theme'], [ingestSituation, { ...ingestRequest, events: [bound] }, 'The boundary of new']]) {
    const said = new RegExp(`^${what} is ${Buffer.byteLength(long)} bytes and the model keeps at most 1024`, 'u');
    const before = f.calls.estimates;
    await assert.rejects(run({ ...request, requestId: `${what}.apply`, apply: true }, f.estimator, f.service), (error) => said.test(error.message));
    assert.equal(f.calls.estimates, before, 'nothing was estimated');
    assert.ok((await run({ ...request, requestId: `${what}.look` }, f.estimator, f.service)).warnings.some((warning) => said.test(warning)), what);
  }
  const free = await proposeCutShares({ ...named, situations: [{ id: 'free', text: 'Ada stands at the till and counts the coins a second time while the shop fills behind her.' }] }, f.estimator, f.service);
  assert.ok(!(free.warnings ?? []).some((warning) => /the model keeps/u.test(warning)), 'a situation that is no Event is stored nowhere');
  const fits = await proposeCutShares({ ...cutRequest, question: 'x'.repeat(1_024), requestId: 'fits', apply: true }, f.estimator, f.service);
  assert.equal(fits.applied.cutIds.length, 1);
});

test('both estimator tools warn about a part that carries almost nothing, also a small part of a part', async () => {
  const cut = (id, small, conditioning = null) => ({ id, parent_event_id: 'world', question: `What is ${id}?`, unit: 'share', answers: [{ key: 'most', weight: 0.95 - small }, { key: 'small', weight: small }, { key: 'remainder', weight: 0.05 }],
    ...(conditioning ? { conditioning: { cut_id: conditioning, answer_key: 'small' } } : {}), provenance: ['modeler'] });
  const f = fixture();
  f.definition.meaning_model.normalized_cuts.push(cut('cut.tiny', 0.03), cut('cut.world.outer', 0.2), cut('cut.world.inner', 0.2, 'cut.world.outer'));
  const shares = { activity: 0.6 };
  const small = async (result) => ((await result).warnings ?? []).filter((warning) => /carries only/u.test(warning));
  const estimate = (cutId, estimator = f.estimator) => small(proposeCutShares({ ...cutRequest, events: [{ eventId: 'world', cutId: 'cut.part', conditionedOn: { cutId, answerKey: 'small' } }],
    ...(estimator ? { distributions: [{ situationId: 'world', probabilities: shares }] } : {}) }, estimator, f.service));
  const single = ['cut.part divides answer small of cut.tiny, which carries only 0.03; its shares describe that small part, not the whole event.'];
  const nested = 'divides answer small of cut.world.inner, which is itself part of a part and carries only 0.04 of the whole; its shares describe that small part, not the whole event.';
  assert.deepEqual(await estimate('cut.tiny'), single);
  assert.deepEqual(await estimate('cut.tiny', null), single, 'said with the task too, before anybody judges it');
  assert.deepEqual(await estimate('cut.world.outer'), []);
  assert.deepEqual(await estimate('cut.world.inner'), [`cut.part ${nested}`]);
  assert.deepEqual(await small(ingestSituation({ requestId: 'inner', modelHash, events: [{ eventId: 'world' }], questions: [{ id: 'part', ...question, conditionedOn: { questionId: 'inner', answerKey: 'small' } }],
    distributions: [{ questionId: 'part', eventId: 'world', probabilities: shares }] }, f.estimator, f.service)), [`cut.world.part ${nested}`]);
});

test('a lens reading answered again as its lens now asks is replaced under its own id, without advice to keep both', async () => {
  const f = fixture();
  f.definition.meaning_model.normalized_cuts.push({ id: 'lens.motive.world', parent_event_id: 'world', question: 'What moved it, in the lens\'s first words?', unit: 'share', answers: [{ key: 'love', weight: 0.7 }, { key: 'remainder', weight: 0.3 }], provenance: ['modeler'] });
  const again = { ...cutRequest, events: [{ eventId: 'world', cutId: 'lens.motive.world' }], apply: true };
  await assert.rejects(proposeCutShares({ ...again, requestId: 'lens.1' }, f.estimator, f.service), (error) => error.message === 'Cut lens.motive.world already exists; set replaceExisting to supersede it.');
  const replaced = await proposeCutShares({ ...again, requestId: 'lens.2', replaceExisting: true }, f.estimator, f.service);
  assert.deepEqual([replaced.applied.cutIds, (replaced.warnings ?? []).filter((warning) => /another question/u.test(warning))], [['lens.motive.world'], []]);
});
