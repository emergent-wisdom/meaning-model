// End-to-end tests for the embedded Understanding Graph inside Meaning Model:
// 1. Direct modelHash bootstrap (no boilerplate life_narrative_register needed)
// 2. Dated value_series point anchors ({record: "process:<id>", at: <time>}) + private-scope isolation
// 3. Recursive nesting of thoughts inside thoughts (parentNodeId) + structural edits (life_narrative_edit)
// 4. Edge why rationales (Semantic Diff), typed record links, same-holder vs. plural-holder supersession
// 5. Compact re-entry (reenter, skeleton, neighborhood) + activeThoughts on life_model_questions(moment: true)
// 6. Backstory insertion remapping value_series indices on rebind + value_series revision propagation
import assert from 'node:assert/strict';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { wholeWithParts } from './helpers/taken-further.mjs';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { firstWrite } from '../src/first-write.mjs';
import { LifeSimulationService } from '../src/service.mjs';
import { applyModelChange } from '../src/model-change.mjs';
import { valuesChange } from '../src/values-record.mjs';
import { readNotes, recordReview, recordUnderstanding, activeThoughtsForMoment } from '../src/construction-record.mjs';
import { rebindNarrativeGraph } from '../src/narrative-rebind.mjs';
import { checkRevision } from '../src/revision-check.mjs';
import { editNarrativeGraph } from '../src/narrative-editing.mjs';
import { writePassages } from '../src/passage-write.mjs';
import { recordBreadth } from '../src/breadth-record.mjs';
import { reviewedIn } from './areas-helper.mjs';

const SERVER = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'server.ts');

async function startService(t) {
  const service = new LifeSimulationService();
  await service.initialize();
  t.after(() => service.close());
  return service;
}

function ethereumModel() {
  return {
    schema: 'life-sim-rust-model/v1',
    id: 'ethereum-decentralization',
    time_unit: 'year',
    revision: { number: 0, reason: 'initial ethereum decentralization simulation', provenance: ['test'] },
    processes: [
      {
        id: 'eth.decentralization',
        value_type: { kind: 'scalar', bounds: { minimum: 0, maximum: 1 } },
        initial_value: { kind: 'scalar', value: 0.7 },
        unit: 'on a scale of 0 to 1',
        provenance: ['test'],
        support: ['umbrella'],
      },
      {
        id: 'eth.decentralization.clients',
        value_type: { kind: 'scalar', bounds: { minimum: 0, maximum: 1 } },
        initial_value: { kind: 'scalar', value: 0.2 },
        unit: 'on a scale of 0 to 1',
        provenance: ['test'],
        support: ['execution client diversity'],
      },
      {
        id: 'eth.decentralization.relays',
        value_type: { kind: 'scalar', bounds: { minimum: 0, maximum: 1 } },
        initial_value: { kind: 'scalar', value: 0.9 },
        unit: 'on a scale of 0 to 1',
        provenance: ['test'],
        support: ['block-building relay diversity'],
      },
      {
        id: 'eth.private.risk',
        value_type: { kind: 'scalar', bounds: { minimum: 0, maximum: 1 } },
        initial_value: { kind: 'scalar', value: 0.4 },
        unit: 'on a scale of 0 to 1',
        access_scopes: ['private'],
        provenance: ['test'],
        support: ['internal risk estimate'],
      },
    ],
    decomposition: [
      { id: 'decomp.eth.clients', parent: 'eth.decentralization', child: 'eth.decentralization.clients', kind: 'functional_refinement' },
      { id: 'decomp.eth.relays', parent: 'eth.decentralization', child: 'eth.decentralization.relays', kind: 'functional_refinement' },
    ],
    dependencies: [],
    laws: [],
    initial_claims: [],
    meaning_model: {
      schema: 'life-sim-rust-meaning-model/v1',
      events: [
        {
          id: 'ev.merge',
          boundary: 'The Merge switches Ethereum to proof-of-stake',
          description: 'Consensus migrates to PoS while client diversity improves and MEV relay concentration spikes.',
          interval: { start: 2022.5, end: 2023.0 },
          process_ids: ['eth.decentralization.clients', 'eth.decentralization.relays'],
          provenance: ['test'],
        },
        {
          id: 'ev.censorship_debate',
          boundary: 'OFAC-compliant relays dominate block production',
          description: 'High relay concentration triggers protocol-level censorship-resistance proposals.',
          interval: { start: 2023.0, end: 2023.5 },
          process_ids: ['eth.decentralization.relays'],
          provenance: ['test'],
        },
      ],
      event_relations: [
        {
          id: 'rel.merge.to.debate',
          source_event_id: 'ev.merge',
          target_event_id: 'ev.censorship_debate',
          kind: 'causes',
          provenance: ['test'],
        },
      ],
    },
  };
}

test('embedded Understanding Graph: value_series point anchors, thought nesting, why rationales, rebind remapping, and revision propagation', async (t) => {
  const service = await startService(t);
  const reg = await service.registerModel({ requestId: 'eth-reg', model: ethereumModel() });

  // 1. Populate dated values (including competing directions at 2022.5 and a private process).
  const regModel = (await service.inspectModel({ modelHash: reg.modelHash, includeDefinition: true })).model;
  const v1Def = applyModelChange(regModel, reg.modelHash, valuesChange(regModel, {
    holder: 'analyst',
    reason: 'Record 2021-2023 client and relay diversity series.',
    values: [
      {
        processId: 'eth.decentralization.clients',
        points: [
          { time: 2021.5, value: 0.2, tag: 'source' },
          { time: 2022.5, value: 0.45, tag: 'source' },
          { time: 2023.5, value: 0.72, tag: 'source' },
        ],
      },
      {
        processId: 'eth.decentralization.relays',
        points: [
          { time: 2021.5, value: 0.85, tag: 'inferred' },
          { time: 2022.5, value: 0.35, tag: 'source' },
          { time: 2023.5, value: 0.22, tag: 'source' },
        ],
      },
      {
        processId: 'eth.private.risk',
        points: [{ time: 2022.5, value: 0.75, tag: 'inferred' }],
      },
      // A whole opened with two parts below the top: the first section of a text waits for the model to have been
      // taken further in answer to its checklist (checklist-hold.mjs).
      ...wholeWithParts('custody', { under: 'eth.decentralization', times: [2021.5, 2023.5] }),
    ],
  })).successor;
  const valued = await service.reviseModel({ requestId: 'eth-val-1', previousModelHash: reg.modelHash, model: v1Def });
  // The first passages of a text wait for the review of areas, in every mode (areas.mjs): the analyst looks at each
  // area of the model here, before the notes, and at their own thinking once the graph holds some (step 4).
  const looked = await reviewedIn(service, valued.modelHash, { holder: 'analyst' });

  // 2. Bootstrap the Understanding Graph directly from modelHash with nested thoughts,
  //    exact value_series point anchors, specific epistemic relations, and edge `why` rationales.
  const firstNotes = await recordUnderstanding(service, {
    modelHash: looked,
    requestId: 'eth-ug-1',
    accessScopes: ['author'],
    holder: 'analyst',
    notes: [
      {
        nodeId: 'tension.merge_split',
        kind: 'tension',
        title: 'Client diversity rises while relay diversity collapses',
        text: 'At 2022.5 execution client diversity improves to 0.45 even as relay diversity drops to 0.35.',
        about: [
          {
            record: 'process:eth.decentralization.clients',
            at: 2022.5,
            relation: 'learned_from',
            why: 'Execution client diversity jumped after pre-Merge outreach.',
          },
          {
            record: 'process:eth.decentralization.relays',
            at: 2022.5,
            relation: 'contradicts',
            why: 'Relay centralization undermines the decentralization gain from client diversity.',
          },
        ],
      },
      {
        nodeId: 'hyp.mev_bottleneck',
        kind: 'hypothesis',
        parentNodeId: 'tension.merge_split',
        title: 'PBS shifts concentration from clients to builders/relays',
        text: 'Out-of-protocol MEV-Boost creates a new bottleneck even when consensus/execution clients diversify.',
        about: [{ record: 'event:ev.merge', relation: 'refines', why: 'Explains why the Merge moved the bottleneck.' }],
        links: [{ relation: 'abstracts_from', targetNodeId: 'tension.merge_split', why: 'Generalizes the 2022.5 divergence.' }],
      },
      {
        nodeId: 'q.builder_capture',
        kind: 'question',
        parentNodeId: 'hyp.mev_bottleneck',
        text: 'Does relay concentration in 2022.5 persist into 2023.5 or self-correct?',
        about: [{ record: 'process:eth.decentralization.relays', at: 2023.5, relation: 'questions', why: 'Tests whether 0.22 is structural.' }],
      },
    ],
  });
  assert.equal(firstNotes.previousGraphHash, null);
  assert.deepEqual(firstNotes.nodeIds, ['tension.merge_split', 'hyp.mev_bottleneck', 'q.builder_capture']);

  // 3. Private process value_series anchor enforces access scopes on write and read.
  await assert.rejects(
    () => recordUnderstanding(service, {
      graphHash: firstNotes.graphHash,
      requestId: 'eth-ug-priv-fail',
      accessScopes: ['author'],
      holder: 'analyst',
      notes: [{
        nodeId: 'note.priv.leak',
        kind: 'observation',
        text: 'Trying to anchor a private series with only author scope.',
        about: [{ record: 'process:eth.private.risk', at: 2022.5 }],
      }],
    }),
    /private ValueSeries anchor/u,
  );

  // 4. Write a text passage linked to ev.merge and inspired_by hyp.mev_bottleneck. With thoughts in the graph, the
  //    analyst's own thinking is an area of the review too: answered with the graph, which is bound to the new revision.
  const thinking = await recordBreadth(service, { requestId: 'eth-area-thinking', previousModelHash: looked, holder: 'analyst', tag: 'inferred', candidate: 'area:thinking', answer: 'modeled',
    concept: { label: 'The open questions on builders and relays' }, reason: 'A tension, a hypothesis and a question are on record, each about the values it concerns.',
    graph: { graphHash: firstNotes.graphHash, accessScopes: ['author'] } });
  assert.equal(thinking.partial, undefined, JSON.stringify(thinking.failure ?? null));
  assert.equal(thinking.graphHash, thinking.graph.graphHash);
  assert.equal(thinking.revisionCheck.arguments.graphHash, thinking.graphHash);
  assert.equal(thinking.revisionCheck.arguments.toModelHash, thinking.modelHash);
  assert.equal(thinking.revisionCheck.arguments.fromModelHash, firstNotes.writtenAgainstModel);
  const v1 = { modelHash: thinking.modelHash };
  const written = await writePassages(service, {
    requestId: 'eth-passage-1',
    graphHash: thinking.graph.graphHash,
    accessScopes: ['author'],
    holder: 'analyst',
    document: { id: 'doc.eth', title: 'Ethereum Decentralization Notes', evidence: 'report' },
    part: { id: 'part.merge', title: 'Post-Merge Bottlenecks', kind: 'section' },
    passages: [{
      id: 'p.merge.1',
      text: 'Client diversity climbed past 0.45 during the Merge, yet block-building relays concentrated sharply at 0.35.',
      tells: ['ev.merge'],
      processes: ['eth.decentralization.clients', 'eth.decentralization.relays'],
      inspiredBy: ['hyp.mev_bottleneck'],
    }],
  });

  // 5. Same-holder supersession retires the old hypothesis; foreign-holder supersedes does NOT retire it.
  const revisedThought = await recordUnderstanding(service, {
    graphHash: written.graphHash,
    requestId: 'eth-ug-2',
    accessScopes: ['author'],
    holder: 'analyst',
    notes: [
      {
        nodeId: 'hyp.mev_bottleneck.v2',
        kind: 'hypothesis',
        parentNodeId: 'tension.merge_split',
        text: 'MEV-Boost concentration is driven by latency-sensitive orderflow, not just relay software.',
        about: [{ record: 'process:eth.decentralization.relays', at: 2022.5, relation: 'refines', why: 'Narrows mechanism to exclusive orderflow.' }],
        links: [{ relation: 'supersedes', targetNodeId: 'hyp.mev_bottleneck', why: 'Orderflow exclusivity explains persistence better than software inertia.' }],
      },
      {
        nodeId: 'ans.builder_capture',
        kind: 'analysis',
        parentNodeId: 'q.builder_capture',
        text: 'Relay diversity dropped further to 0.22 in 2023.5, confirming structural persistence.',
        links: [{ relation: 'answers', targetNodeId: 'q.builder_capture', why: '2023.5 data confirms no self-correction.' }],
      },
    ],
  });
  const rival = await recordUnderstanding(service, {
    graphHash: revisedThought.graphHash,
    requestId: 'eth-ug-rival',
    accessScopes: ['author'],
    holder: 'skeptic',
    notes: [{
      nodeId: 'skeptic.override',
      kind: 'criticism',
      text: 'I disagree with v2.',
      links: [{ relation: 'supersedes', targetNodeId: 'hyp.mev_bottleneck.v2', why: 'Competing perspective.' }],
    }],
  });

  // 6. Test life_understanding_read in all 4 modes: notes, reenter, skeleton, neighborhood.
  const exact = await readNotes(service, {
    graphHash: rival.graphHash,
    accessScopes: ['author'],
    nodeIds: ['tension.merge_split', 'hyp.mev_bottleneck', 'hyp.mev_bottleneck.v2', 'q.builder_capture'],
  });
  assert.equal(exact.notes[0].childNodeIds.includes('hyp.mev_bottleneck'), true);
  assert.equal(exact.notes[0].linksOut[0].why, 'Execution client diversity jumped after pre-Merge outreach.');
  assert.equal(exact.notes[0].linksOut[0].valuePoint.processId, 'eth.decentralization.clients');
  assert.equal(exact.notes[0].linksOut[0].valuePoint.at, 2022.5);
  assert.equal(exact.notes[0].linksOut[0].valuePoint.value, 0.45);
  assert.equal(exact.notes[1].superseded, true);
  assert.deepEqual(exact.notes[1].supersededBy, ['hyp.mev_bottleneck.v2']);
  assert.equal(exact.notes[2].superseded, false, 'a foreign holder supersedes edge does not suppress analyst v2');
  assert.equal(exact.notes[3].status, 'resolved');

  const reentered = await readNotes(service, {
    graphHash: rival.graphHash,
    accessScopes: ['author'],
    mode: 'reenter',
    focus: { processId: 'eth.decentralization.relays' },
  });
  assert.equal(reentered.counts.supersededThoughts, 1);
  assert.ok(reentered.openTensions.some((item) => item.id === 'tension.merge_split'));
  assert.ok(reentered.activeHypotheses.some((item) => item.id === 'hyp.mev_bottleneck.v2'));
  assert.ok(!reentered.activeHypotheses.some((item) => item.id === 'hyp.mev_bottleneck'), 'superseded v1 excluded by default');

  const skeleton = await readNotes(service, {
    graphHash: rival.graphHash,
    accessScopes: ['author'],
    mode: 'skeleton',
    depth: 4,
  });
  assert.ok(skeleton.understandingRoots.length >= 1);
  assert.ok(skeleton.documentRoots.some((root) => root.id === 'doc.eth'));
  const analystRoot = skeleton.understandingRoots.find((root) => root.id === 'understanding.analyst');
  const tensionNode = analystRoot.children.find((child) => child.id === 'tension.merge_split');
  assert.ok(tensionNode.children.some((child) => child.id === 'hyp.mev_bottleneck.v2'));

  const hood = await readNotes(service, {
    graphHash: rival.graphHash,
    accessScopes: ['author'],
    mode: 'neighborhood',
    focus: { nodeId: 'hyp.mev_bottleneck.v2' },
    depth: 2,
  });
  assert.equal(hood.found, true);
  assert.ok(hood.nodes.some((node) => node.id === 'tension.merge_split'));
  assert.ok(hood.edges.some((edge) => edge.why === 'Narrows mechanism to exclusive orderflow.'));

  // 7. Reorganize nested thought subtree with life_narrative_edit (move).
  const moved = await editNarrativeGraph(service, {
    requestId: 'eth-move-thought',
    graphHash: rival.graphHash,
    accessScopes: ['author'],
    reason: 'Move resolved question under the active v2 hypothesis.',
    operations: [{ kind: 'move', nodeId: 'q.builder_capture', parentNodeId: 'hyp.mev_bottleneck.v2', index: 0 }],
  });
  const afterMove = await readNotes(service, {
    graphHash: moved.graphHash,
    accessScopes: ['author'],
    nodeIds: ['q.builder_capture'],
  });
  assert.equal(afterMove.notes[0].parentNodeId, 'hyp.mev_bottleneck.v2');

  // 8. Insert earlier backstory (2016.0) shifting array indices, AND revise 2022.5 relay diversity (0.35 -> 0.18).
  const v1Model = (await service.inspectModel({ modelHash: v1.modelHash, includeDefinition: true })).model;
  const v2Def = applyModelChange(v1Model, v1.modelHash, valuesChange(v1Model, {
    holder: 'analyst',
    reason: 'Add 2016 backstory point (shifting indices) and revise 2022.5 relay diversity.',
    values: [
      {
        processId: 'eth.decentralization.clients',
        points: [{ time: 2016.0, value: 0.3, tag: 'source' }],
      },
      {
        processId: 'eth.decentralization.relays',
        points: [
          { time: 2016.0, value: 1.0, tag: 'inferred' },
          { time: 2022.5, value: 0.18, tag: 'source', note: 'Revised lower after Flashbots data audit' },
        ],
      },
    ],
  })).successor;
  const v2 = await service.reviseModel({ requestId: 'eth-val-backstory-revise', previousModelHash: v1.modelHash, model: v2Def });

  // Rebind automatically remaps `/points/1` -> `/points/2` (2022.5) and `/points/2` -> `/points/3` (2023.5)
  // because adding 2016.0 backstory shifted every later point's index by +1!
  const rebound = await rebindNarrativeGraph(service, {
    requestId: 'eth-rebind-1',
    graphHash: moved.graphHash,
    modelHash: v2.modelHash,
    accessScopes: ['author'],
  });
  assert.equal(rebound.remappedValueSeriesAnchors.length, 4, 'backstory insertion remapped all 4 value_series point paths');
  assert.ok(rebound.remappedValueSeriesAnchors.some((item) => item.time === 2022.5 && item.fromPath === '/points/1' && item.toPath === '/points/2'));
  assert.ok(rebound.remappedValueSeriesAnchors.some((item) => item.time === 2023.5 && item.fromPath === '/points/2' && item.toPath === '/points/3'));

  // Verify remapped point still reads the exact 2022.5 revised value (0.18), not 2021.5!
  const afterRebindRead = await readNotes(service, {
    graphHash: rebound.graphHash,
    accessScopes: ['author'],
    nodeIds: ['hyp.mev_bottleneck.v2'],
  });
  assert.equal(afterRebindRead.notes[0].linksOut[0].valuePoint.at, 2022.5);
  assert.equal(afterRebindRead.notes[0].linksOut[0].valuePoint.value, 0.18);

  // 9. life_revision_check detects the changed value_series points, flags active anchored thoughts,
  //    skips superseded v1, and propagates through ev.merge to p.merge.1 and downstream ev.censorship_debate!
  const revCheck = await checkRevision(service, {
    graphHash: rebound.graphHash,
    accessScopes: ['author'],
    fromModelHash: v1.modelHash,
    toModelHash: v2.modelHash,
  });
  assert.ok(revCheck.changed.valueSeries.some((item) => item.processId === 'eth.decentralization.relays' && item.at === 2022.5 && item.change === 'changed' && item.before === 0.35 && item.after === 0.18));
  assert.ok(revCheck.notes.some((item) => item.nodeId === 'tension.merge_split'));
  assert.ok(revCheck.notes.some((item) => item.nodeId === 'hyp.mev_bottleneck.v2'));
  assert.ok(!revCheck.notes.some((item) => item.nodeId === 'hyp.mev_bottleneck'), 'superseded thought is not surfaced as active review debt');
  assert.ok(revCheck.passages.some((item) => item.nodeId === 'p.merge.1'), 'rendered passage on ev.merge flagged by value_series change');
  assert.ok(revCheck.later.some((item) => item.eventId === 'ev.censorship_debate'), 'causal descendant Event flagged by value_series change');
});

test('life_model_questions with moment: true and graphHash surfaces activeThoughts beside collisions', async (t) => {
  const client = new Client({ name: 'embedded-ug-moment-test', version: '1' });
  const env = { ...process.env, MEANING_MODEL_ADDONS: '' };
  delete env.LIFE_SIM_STATE_FILE;
  delete env.MEANING_MODEL_SURFACE;
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [SERVER], env, stderr: 'ignore' }));
  t.after(() => client.close());

  const call = async (name, args) => {
    const res = await client.callTool({ name, arguments: args });
    assert.ok(!res.isError, `${name}: ${JSON.stringify(res.content)}`);
    return res.structuredContent;
  };

  const reg = await call('life_model_register', { requestId: 'm-reg', model: ethereumModel() });
  const val = await call('life_values_record', {
    requestId: 'm-val',
    previousModelHash: reg.modelHash,
    holder: 'analyst',
    reason: 'Record colliding client and relay diversity at the Merge.',
    values: [
      { processId: 'eth.decentralization.clients', points: [{ time: 2016.0, value: 0.2, tag: 'source' }, { time: 2021.5, value: 0.15, tag: 'source' }, { time: 2022.5, value: 0.85, tag: 'source' }, { time: 2025.0, value: 0.82, tag: 'source' }] },
      { processId: 'eth.decentralization.relays', points: [{ time: 2016.0, value: 0.9, tag: 'source' }, { time: 2021.5, value: 0.9, tag: 'source' }, { time: 2022.5, value: 0.15, tag: 'source' }, { time: 2025.0, value: 0.18, tag: 'source' }] },
    ],
  });
  const ug = await call('life_understanding_record', {
    modelHash: val.modelHash,
    requestId: 'm-ug',
    holder: 'analyst',
    notes: [{
      nodeId: 'tension.live',
      kind: 'tension',
      text: 'Client diversity and relay diversity are moving sharply in opposite directions at the Merge.',
      about: [{ record: 'process:eth.decentralization.relays', at: 2022.5, relation: 'questions', why: 'Major opposite collision at 2022.5.' }],
    }],
  });
  const moment = await call('life_model_questions', {
    modelHash: val.modelHash,
    graphHash: ug.graphHash,
    accessScopes: ['author'],
    at: 2022.5,
    moment: true,
  });
  assert.ok((moment.colliding?.length ?? 0) >= 1, 'moment surfaces colliding numbers');
  assert.ok(moment.activeThoughts?.some((item) => item.id === 'tension.live'), 'moment surfaces active Understanding Graph thought touching colliding process');
});

test('field-subpath /points/1/value remaps on backstory insertion, drops cleanly on deletion, and fails loudly if predecessor is unreadable', async (t) => {
  const service = await startService(t);
  const reg = await service.registerModel({ requestId: 'fp-reg', model: ethereumModel() });
  const regModel = (await service.inspectModel({ modelHash: reg.modelHash, includeDefinition: true })).model;
  const v1Def = applyModelChange(regModel, reg.modelHash, valuesChange(regModel, {
    holder: 'analyst',
    reason: 'Record 2021.5 and 2022.5 relay series.',
    values: [{
      processId: 'eth.decentralization.relays',
      points: [
        { time: 2021.5, value: 0.85, tag: 'source' },
        { time: 2022.5, value: 0.35, tag: 'source' },
      ],
    }],
  })).successor;
  const v1 = await service.reviseModel({ requestId: 'fp-v1', previousModelHash: reg.modelHash, model: v1Def });
  const seriesId = v1Def.value_series.find((s) => s.process_id === 'eth.decentralization.relays').id;

  // Manually register a graph with an UNSTAMPED field-subpath anchor `/points/1/value` (simulating a direct path anchor).
  const g0 = await service.registerNarrativeGraph({
    requestId: 'fp-g0',
    narrativeGraph: {
      schema: 'life-sim-rust-narrative-graph/v1',
      id: 'fp-graph',
      revision: { number: 0, reason: 'seed graph with field-subpath anchor', provenance: ['test'] },
      source: { kind: 'model', model_hash: v1.modelHash },
      roots: ['understanding.analyst'],
      nodes: [
        {
          id: 'understanding.analyst', node_type: 'understanding_root', role: 'document_root',
          epistemic_status: 'authored_understanding', evidence_type: 'belief', holder: 'analyst',
          access_scopes: ['author'], render: 'exclude', training: 'exclude', provenance: ['test'],
        },
        {
          id: 'note.field_anchor', node_type: 'understanding.analysis', role: 'externalized_reflection',
          text: JSON.stringify({ schema: 'meaning-model-understanding-note/v1', kind: 'analysis', text: '2022.5 relay value is 0.35.' }),
          epistemic_status: 'authored_understanding', evidence_type: 'belief', holder: 'analyst',
          authority: { source: 'analyst', weight: 1 },
          access_scopes: ['author'], render: 'exclude', training: 'exclude', provenance: ['test'],
        },
      ],
      edges: [
        {
          id: 'e.contain', source: { kind: 'node', node_id: 'understanding.analyst' }, target: { kind: 'node', node_id: 'note.field_anchor' },
          family: 'structural', relation: 'contains', order: 0, access_scopes: ['author'], provenance: ['test'],
        },
        {
          id: 'e.field', source: { kind: 'node', node_id: 'note.field_anchor' },
          target: { kind: 'anchor', anchor_kind: 'value_series', anchor_id: seriesId, path: '/points/1/value' },
          family: 'grounding', relation: 'about', access_scopes: ['author'], provenance: ['test'],
        },
      ],
    },
  });

  // Insert 2016.0 backstory shifting index 1 -> 2, and change 2022.5 value 0.35 -> 0.18.
  const v1Model = (await service.inspectModel({ modelHash: v1.modelHash, includeDefinition: true })).model;
  const v2Def = applyModelChange(v1Model, v1.modelHash, valuesChange(v1Model, {
    holder: 'analyst',
    reason: 'Insert 2016.0 backstory and update 2022.5 relay value.',
    values: [{
      processId: 'eth.decentralization.relays',
      points: [
        { time: 2016.0, value: 0.95, tag: 'inferred' },
        { time: 2022.5, value: 0.18, tag: 'source' },
      ],
    }],
  })).successor;
  const v2 = await service.reviseModel({ requestId: 'fp-v2', previousModelHash: v1.modelHash, model: v2Def });

  // Unreadable predecessor model on unstamped point anchor MUST fail loudly (never save stale index).
  const brokenInspect = Object.create(service);
  brokenInspect.inspectModel = async (req) => {
    if (req.modelHash === v1.modelHash) throw new Error('simulated predecessor read failure');
    return service.inspectModel(req);
  };
  await assert.rejects(
    () => rebindNarrativeGraph(brokenInspect, { requestId: 'fp-rebind-fail', graphHash: g0.graphHash, modelHash: v2.modelHash, accessScopes: ['author'] }),
    /simulated predecessor read failure/u,
  );

  // Real rebind remaps `/points/1/value` -> `/points/2/value` preserving the `/value` suffix.
  const rebound = await rebindNarrativeGraph(service, { requestId: 'fp-rebind-1', graphHash: g0.graphHash, modelHash: v2.modelHash, accessScopes: ['author'] });
  assert.equal(rebound.remappedValueSeriesAnchors.length, 1);
  assert.equal(rebound.remappedValueSeriesAnchors[0].fromPath, '/points/1/value');
  assert.equal(rebound.remappedValueSeriesAnchors[0].toPath, '/points/2/value');
  assert.equal(rebound.remappedValueSeriesAnchors[0].time, 2022.5);

  const readBack = await readNotes(service, { graphHash: rebound.graphHash, accessScopes: ['author'], nodeIds: ['note.field_anchor'] });
  assert.equal(readBack.notes[0].linksOut[0].valuePoint.at, 2022.5);
  assert.equal(readBack.notes[0].linksOut[0].valuePoint.value, 0.18);
  assert.equal(readBack.notes[0].linksOut[0].valuePoint.field, '/value');

  // Revision check recognizes field-subpath anchor and flags the note with dependencyScope 'value_point'.
  const rev = await checkRevision(service, { graphHash: rebound.graphHash, accessScopes: ['author'], fromModelHash: v1.modelHash, toModelHash: v2.modelHash });
  const flagged = rev.notes.find((n) => n.nodeId === 'note.field_anchor');
  assert.ok(flagged, 'field-subpath note is flagged on value change');
  assert.equal(flagged.dependencyScope, 'value_point');

  // Deleting the 2022.5 point drops the anchor cleanly on rebind rather than landing on a neighbor date.
  const v3Def = structuredClone(v2Def);
  v3Def.revision = { number: 3, previous_model_hash: v2.modelHash, reason: 'Remove 2022.5 point.', provenance: ['test'] };
  const s3 = v3Def.value_series.find((s) => s.id === seriesId);
  s3.points = s3.points.filter((p) => p.time !== 2022.5);
  const v3 = await service.reviseModel({ requestId: 'fp-v3', previousModelHash: v2.modelHash, model: v3Def });
  const reboundAfterDelete = await rebindNarrativeGraph(service, { requestId: 'fp-rebind-2', graphHash: rebound.graphHash, modelHash: v3.modelHash, accessScopes: ['author'] });
  assert.equal(reboundAfterDelete.removedValuePointAnchors.length, 1);
  assert.equal(reboundAfterDelete.removedValuePointAnchors[0].time, 2022.5);
  assert.equal(reboundAfterDelete.removedValuePointAnchors[0].formerPath, '/points/2/value');
  const afterDrop = await readNotes(service, { graphHash: reboundAfterDelete.graphHash, accessScopes: ['author'], nodeIds: ['note.field_anchor'] });
  assert.equal(afterDrop.notes[0].linksOut.length, 1, 'series anchor retained without stale point index');
  assert.ok(!afterDrop.notes[0].linksOut[0].target.includes('/points/'), 'stale /points/2/value path removed so anchor never lands on a neighbor date');
  const revAfterDelete = await checkRevision(service, { graphHash: reboundAfterDelete.graphHash, accessScopes: ['author'], fromModelHash: v2.modelHash, toModelHash: v3.modelHash });
  assert.ok(revAfterDelete.notes.some((n) => n.nodeId === 'note.field_anchor'), 'removed-point note still flagged by revision check');
});

test('activeThoughtsForMoment excludes future value_series evidence, invalidated thoughts, and respects half-open Event intervals', async (t) => {
  const service = await startService(t);
  const base = ethereumModel();
  base.meaning_model.events.push({
    id: 'ev.instant',
    boundary: 'Instantaneous Merge slot activation',
    description: 'Exact point-in-time transition.',
    interval: { start: 2022.5, end: 2022.5 },
    process_ids: ['eth.decentralization.clients'],
    provenance: ['test'],
  });
  const reg = await service.registerModel({ requestId: 'mom-reg', model: base });
  const regModel = (await service.inspectModel({ modelHash: reg.modelHash, includeDefinition: true })).model;
  const v1Def = applyModelChange(regModel, reg.modelHash, valuesChange(regModel, {
    holder: 'analyst',
    reason: 'Record 2022.5 and 2025.0 relay points.',
    values: [{
      processId: 'eth.decentralization.relays',
      points: [
        { time: 2022.5, value: 0.35, tag: 'source' },
        { time: 2025.0, value: 0.12, tag: 'source' },
      ],
    }],
  })).successor;
  const v1 = await service.reviseModel({ requestId: 'mom-v1', previousModelHash: reg.modelHash, model: v1Def });

  const ug = await recordUnderstanding(service, {
    modelHash: v1.modelHash,
    requestId: 'mom-ug',
    accessScopes: ['author'],
    holder: 'analyst',
    notes: [
      {
        nodeId: 'note.future_2025',
        kind: 'analysis',
        text: 'Supported solely by a 2025.0 measurement (0.12).',
        about: [{ record: 'process:eth.decentralization.relays', at: 2025.0 }],
      },
      {
        nodeId: 'note.present_2022',
        kind: 'tension',
        text: 'Relay concentration at 2022.5.',
        about: [{ record: 'process:eth.decentralization.relays', at: 2022.5 }],
      },
      {
        nodeId: 'note.whole_process',
        kind: 'question',
        text: 'Ongoing question about relay decentralization.',
        about: [{ record: 'process:eth.decentralization.relays' }],
      },
      {
        nodeId: 'note.merge_interval',
        kind: 'hypothesis',
        text: 'Active during [2022.5, 2023.0).',
        about: [{ record: 'event:ev.merge' }],
      },
      {
        nodeId: 'note.instant_event',
        kind: 'observation',
        text: 'Active at exact point 2022.5.',
        about: [{ record: 'event:ev.instant' }],
      },
      {
        nodeId: 'note.debate_2023',
        kind: 'hypothesis',
        text: 'Active during [2023.0, 2023.5).',
        about: [{ record: 'event:ev.censorship_debate' }],
      },
      {
        nodeId: 'note.invalidated_hyp',
        kind: 'hypothesis',
        text: 'Refuted hypothesis at 2022.5.',
        about: [{ record: 'process:eth.decentralization.relays', at: 2022.5 }],
      },
      {
        nodeId: 'note.refutation',
        kind: 'analysis',
        text: 'Invalidates note.invalidated_hyp.',
        links: [{ relation: 'invalidates', targetNodeId: 'note.invalidated_hyp', why: 'Disproved by data.' }],
      },
    ],
  });

  const ugView = await service.queryNarrativeGraph({ graphHash: ug.graphHash, mode: 'full', includeContent: true, accessScopes: ['author'] });
  const at2022 = activeThoughtsForMoment(ugView, v1Def, {
    at: 2022.5,
    colliding: [{ processId: 'eth.decentralization.relays' }],
  });
  const ids2022 = new Set(at2022.map((item) => item.id));
  assert.ok(!ids2022.has('note.future_2025'), '2025.0 evidence MUST NOT leak into a 2022.5 moment view');
  assert.ok(!ids2022.has('note.invalidated_hyp'), 'invalidated hypothesis is excluded from active thoughts');
  assert.ok(ids2022.has('note.present_2022'));
  assert.ok(ids2022.has('note.whole_process'));
  assert.ok(ids2022.has('note.merge_interval'));
  assert.ok(ids2022.has('note.instant_event'));
  assert.ok(!ids2022.has('note.debate_2023'));

  // Half-open interval [2022.5, 2023.0): at 2023.0 ev.merge is ended and ev.censorship_debate has begun.
  const at2023 = activeThoughtsForMoment(ugView, v1Def, {
    at: 2023.0,
    colliding: [],
  });
  const ids2023 = new Set(at2023.map((item) => item.id));
  assert.ok(!ids2023.has('note.merge_interval'), 'half-open [2022.5, 2023.0) excludes end boundary 2023.0');
  assert.ok(!ids2023.has('note.instant_event'));
  assert.ok(ids2023.has('note.debate_2023'), 'half-open [2023.0, 2023.5) includes start boundary 2023.0');
});

test('revision-check enforces accessScopes on both revisions, catches Event level kind changes, catches value_series reassignments, and separates point vs process dependency scopes', async (t) => {
  const service = await startService(t);
  const reg = await service.registerModel({ requestId: 'rc-reg', model: ethereumModel() });
  const m0 = (await service.inspectModel({ modelHash: reg.modelHash, includeDefinition: true })).model;

  // v1: public series + private series + Event level (mean)
  const v1Def = applyModelChange(m0, reg.modelHash, valuesChange(m0, {
    holder: 'analyst',
    reason: 'Initial values and Event mean level.',
    values: [
      {
        processId: 'eth.decentralization.relays',
        points: [
          { time: 2022.5, value: 0.35, tag: 'source' },
          { time: 2023.5, value: 0.22, tag: 'source' },
        ],
      },
      {
        processId: 'eth.decentralization.clients',
        points: [{ eventId: 'ev.merge', level: 'mean', value: 0.5, tag: 'source' }],
      },
      {
        processId: 'eth.private.risk',
        points: [{ time: 2022.5, value: 0.4, tag: 'inferred' }],
      },
    ],
  })).successor;
  const v1 = await service.reviseModel({ requestId: 'rc-v1', previousModelHash: reg.modelHash, model: v1Def });

  const ug = await recordUnderstanding(service, {
    modelHash: v1.modelHash,
    requestId: 'rc-ug',
    accessScopes: ['author'],
    holder: 'analyst',
    notes: [
      {
        nodeId: 'note.point_2022',
        kind: 'analysis',
        text: 'Anchored specifically to 2022.5 relay value.',
        about: [{ record: 'process:eth.decentralization.relays', at: 2022.5 }],
      },
      {
        nodeId: 'note.whole_relays',
        kind: 'analysis',
        text: 'Anchored to whole relay process.',
        about: [{ record: 'process:eth.decentralization.relays' }],
      },
      {
        nodeId: 'note.merge_level',
        kind: 'analysis',
        text: 'Depends on ev.merge mean client diversity.',
        about: [{ record: 'event:ev.merge' }],
      },
    ],
  });

  // 1. Scope isolation: change ONLY private process `eth.private.risk`.
  const vPrivDef = applyModelChange(v1Def, v1.modelHash, valuesChange(v1Def, {
    holder: 'analyst',
    reason: 'Revise private risk only.',
    values: [{ processId: 'eth.private.risk', points: [{ time: 2022.5, value: 0.9, tag: 'inferred' }] }],
  })).successor;
  const vPriv = await service.reviseModel({ requestId: 'rc-vpriv', previousModelHash: v1.modelHash, model: vPrivDef });
  const publicReport = await checkRevision(service, { graphHash: ug.graphHash, accessScopes: ['author'], fromModelHash: v1.modelHash, toModelHash: vPriv.modelHash });
  assert.equal(publicReport.changed.valueSeries.length, 0, 'private value_series change MUST NOT leak to non-private scopes');
  assert.ok(!JSON.stringify(publicReport).includes('eth.private.risk'), 'private process id never appears in scoped report');
  const privateReport = await checkRevision(service, { graphHash: ug.graphHash, accessScopes: ['author', 'private'], fromModelHash: v1.modelHash, toModelHash: vPriv.modelHash });
  assert.ok(privateReport.changed.valueSeries.some((item) => item.processId === 'eth.private.risk' && item.after === 0.9));

  // 2. Event level kind change (`mean` -> `total`) with identical numeric value 0.5!
  const vLevelDef = structuredClone(v1Def);
  vLevelDef.revision = { number: 2, previous_model_hash: v1.modelHash, reason: 'Change Event level from mean to total.', provenance: ['test'] };
  const mergeEv = vLevelDef.meaning_model.events.find((e) => e.id === 'ev.merge');
  mergeEv.levels[0].level = 'total';
  const vLevel = await service.reviseModel({ requestId: 'rc-vlevel', previousModelHash: v1.modelHash, model: vLevelDef });
  const levelReport = await checkRevision(service, { graphHash: ug.graphHash, accessScopes: ['author'], fromModelHash: v1.modelHash, toModelHash: vLevel.modelHash });
  assert.ok(levelReport.changed.stateChanged.some((item) => item.eventId === 'ev.merge'), 'mean -> total level change flags ev.merge');
  assert.ok(levelReport.notes.some((item) => item.nodeId === 'note.merge_level'), 'note anchored to ev.merge is flagged');

  // 3. value_series holder & process_id reassignment with identical points!
  const vReassignDef = structuredClone(v1Def);
  vReassignDef.revision = { number: 2, previous_model_hash: v1.modelHash, reason: 'Reassign series holder and process.', provenance: ['test'] };
  const relaySeries = vReassignDef.value_series.find((s) => s.process_id === 'eth.decentralization.relays');
  relaySeries.holder = 'external_auditor';
  relaySeries.process_id = 'eth.decentralization.clients';
  const vReassign = await service.reviseModel({ requestId: 'rc-vreassign', previousModelHash: v1.modelHash, model: vReassignDef });
  const reassignReport = await checkRevision(service, { graphHash: ug.graphHash, accessScopes: ['author'], fromModelHash: v1.modelHash, toModelHash: vReassign.modelHash });
  const reassigned = reassignReport.changed.valueSeries.find((item) => item.change === 'reassigned');
  assert.ok(reassigned, 'holder/process reassignment is detected');
  assert.equal(reassigned.formerHolder, 'analyst');
  assert.equal(reassigned.holder, 'external_auditor');
  assert.equal(reassigned.formerProcessId, 'eth.decentralization.relays');
  assert.equal(reassigned.processId, 'eth.decentralization.clients');
  assert.ok(reassignReport.notes.some((item) => item.nodeId === 'note.point_2022'), 'point-anchored note on reassigned series is flagged');
  assert.ok(reassignReport.notes.some((item) => item.nodeId === 'note.whole_relays'), 'former process note is flagged');

  // 4. Precision: changing ONLY 2023.5 does NOT flag a note anchored strictly to 2022.5, while flagging the whole-process note with dependencyScope 'process'.
  const v2023Def = applyModelChange(v1Def, v1.modelHash, valuesChange(v1Def, {
    holder: 'analyst',
    reason: 'Revise 2023.5 only.',
    values: [{ processId: 'eth.decentralization.relays', points: [{ time: 2023.5, value: 0.11, tag: 'source' }] }],
  })).successor;
  const v2023 = await service.reviseModel({ requestId: 'rc-v2023', previousModelHash: v1.modelHash, model: v2023Def });
  const preciseReport = await checkRevision(service, { graphHash: ug.graphHash, accessScopes: ['author'], fromModelHash: v1.modelHash, toModelHash: v2023.modelHash });
  assert.ok(!preciseReport.notes.some((item) => item.nodeId === 'note.point_2022'), '2022.5 point anchor is unaffected by 2023.5 change');
  const wholeFlag = preciseReport.notes.find((item) => item.nodeId === 'note.whole_relays');
  assert.ok(wholeFlag);
  assert.equal(wholeFlag.dependencyScope, 'process');
  assert.match(wholeFlag.why, /2023\.5/u);
});

test('intra-batch scope convergence, receipt metadata, cross-holder nesting, external model @at, bootstrap conflict hint, recordReview why/relation, answer retraction, invalidation, skeleton bridges, and non-leaking scopeHint', async (t) => {
  const service = await startService(t);
  const regA = await service.registerModel({ requestId: 'sem-reg-a', model: ethereumModel() });
  const mA0 = (await service.inspectModel({ modelHash: regA.modelHash, includeDefinition: true })).model;
  const mA1Def = applyModelChange(mA0, regA.modelHash, valuesChange(mA0, {
    holder: 'analyst',
    reason: 'Populate series including private risk.',
    values: [
      { processId: 'eth.decentralization.relays', points: [{ time: 2022.5, value: 0.35, tag: 'source' }, { time: 2023.5, value: 0.22, tag: 'source' }] },
      { processId: 'eth.private.risk', points: [{ time: 2022.5, value: 0.8, tag: 'inferred' }] },
    ],
  })).successor;
  const vA1 = await service.reviseModel({ requestId: 'sem-va1', previousModelHash: regA.modelHash, model: mA1Def });

  // Second separate model for external-model `at` testing.
  const otherBase = ethereumModel();
  otherBase.id = 'external-reference-model';
  const regB = await service.registerModel({ requestId: 'sem-reg-b', model: otherBase });
  const mB0 = (await service.inspectModel({ modelHash: regB.modelHash, includeDefinition: true })).model;
  const mB1Def = applyModelChange(mB0, regB.modelHash, valuesChange(mB0, {
    holder: 'external',
    reason: 'External model values.',
    values: [{ processId: 'eth.decentralization.relays', points: [{ time: 2022.5, value: 0.61, tag: 'source' }, { time: 2023.5, value: 0.55, tag: 'source' }] }],
  })).successor;
  const vB1 = await service.reviseModel({ requestId: 'sem-vb1', previousModelHash: regB.modelHash, model: mB1Def });

  // 1. Bootstrap with explicit graphId + verify receipt accessScopes & nextStep + revision-0 conflict hint.
  const boot = await recordUnderstanding(service, {
    modelHash: vA1.modelHash,
    graphId: 'eth-shared-ug',
    requestId: 'sem-ug-boot',
    accessScopes: ['author'],
    holder: 'analyst',
    notes: [
      { nodeId: 'q.open_1', kind: 'question', text: 'Will relay share drop below 0.2?', about: [{ record: 'process:eth.decentralization.relays', at: 2022.5 }] },
      { nodeId: 'a.sole', kind: 'analysis', parentNodeId: 'q.open_1', text: 'Yes, likely below 0.2.', links: [{ relation: 'answers', targetNodeId: 'q.open_1', why: 'Early forecast.' }] },
      { nodeId: 'h.test', kind: 'hypothesis', text: 'Orderflow drives concentration.', about: [{ record: 'event:ev.merge' }] },
      { nodeId: 'p.parent', kind: 'analysis', text: 'Old parent wrapper.', about: [{ record: 'event:ev.merge' }] },
      { nodeId: 'p.live_child', kind: 'question', parentNodeId: 'p.parent', text: 'Live sub-question under parent.', about: [{ record: 'event:ev.merge' }] },
    ],
  });
  assert.deepEqual(boot.accessScopes, ['author']);
  assert.ok(boot.nextStep.includes(boot.graphHash));
  assert.ok(boot.nextStep.includes('["author"]'));

  // Revision-0 conflict hint when bootstrapping the same graphId again!
  await assert.rejects(
    () => recordUnderstanding(service, {
      modelHash: vA1.modelHash,
      graphId: 'eth-shared-ug',
      requestId: 'sem-ug-dup',
      accessScopes: ['author'],
      holder: 'analyst',
      notes: [{ nodeId: 'n.dup', kind: 'question', text: 'Duplicate bootstrap.', about: [{ record: 'event:ev.merge' }] }],
    }),
    new RegExp(boot.graphHash, 'u'),
  );

  // 2. Non-leaking scopeHint when reading with default empty accessScopes vs genuinely empty graph.
  const emptyView = await readNotes(service, { graphHash: boot.graphHash, accessScopes: [], mode: 'reenter' });
  assert.equal(emptyView.counts.totalThoughts, 0);
  assert.ok(emptyView.scopeHint, 'unscoped empty reenter returns helpful scopeHint');
  const trulyEmptyGraph = await service.registerNarrativeGraph({
    requestId: 'sem-truly-empty',
    narrativeGraph: {
      schema: 'life-sim-rust-narrative-graph/v1', id: 'empty-g', revision: { number: 0, reason: 'empty', provenance: ['test'] },
      source: { kind: 'model', model_hash: vA1.modelHash }, roots: [], nodes: [], edges: [],
    },
  });
  const trulyEmptyView = await readNotes(service, { graphHash: trulyEmptyGraph.graphHash, accessScopes: [], mode: 'reenter' });
  assert.equal(trulyEmptyView.scopeHint, emptyView.scopeHint, 'scopeHint reveals zero information about hidden scoped notes');

  // 3. Retracting (superseding) sole answer reopens q.open_1; superseding p.parent keeps live p.live_child visible in skeleton;
  //    foreign-holder invalidates does NOT silence h.test, while same-holder invalidates DOES mark h.test invalidated!
  const step2 = await recordUnderstanding(service, {
    graphHash: boot.graphHash,
    requestId: 'sem-ug-2',
    accessScopes: ['author'],
    holder: 'analyst',
    notes: [
      { nodeId: 'a.retract', kind: 'analysis', text: 'Retracting premature answer.', links: [{ relation: 'supersedes', targetNodeId: 'a.sole', why: 'Insufficient evidence.' }] },
      { nodeId: 'p.parent.v2', kind: 'analysis', text: 'Replacement parent summary.', links: [{ relation: 'supersedes', targetNodeId: 'p.parent', why: 'Refined framing.' }] },
    ],
  });
  const foreignInv = await recordUnderstanding(service, {
    graphHash: step2.graphHash,
    requestId: 'sem-ug-foreign',
    accessScopes: ['author'],
    holder: 'skeptic',
    notes: [{
      nodeId: 'skeptic.inv',
      kind: 'criticism',
      parentNodeId: 'h.test', // Cross-holder nesting!
      text: 'Skeptic disputes h.test.',
      links: [{ relation: 'invalidates', targetNodeId: 'h.test', why: 'Alternative model.' }],
    }],
  });
  assert.equal(foreignInv.understandingRootId, null, 'cross-holder nesting creates no empty understanding.skeptic root');
  assert.deepEqual(foreignInv.placementParents, ['h.test']);

  const afterForeign = await readNotes(service, { graphHash: foreignInv.graphHash, accessScopes: ['author'], mode: 'reenter' });
  assert.ok(afterForeign.openQuestions.some((q) => q.id === 'q.open_1'), 'retracting sole answer reopened q.open_1');
  assert.ok(afterForeign.activeHypotheses.some((h) => h.id === 'h.test'), 'foreign-holder invalidates does not silence h.test');

  const skeleton = await readNotes(service, { graphHash: foreignInv.graphHash, accessScopes: ['author'], mode: 'skeleton', depth: 5 });
  const analystRoot = skeleton.understandingRoots.find((r) => r.id === 'understanding.analyst');
  const bridgedParent = analystRoot.children.find((c) => c.id === 'p.parent');
  assert.ok(bridgedParent, 'superseded parent kept as structural bridge for live child');
  assert.equal(bridgedParent.status, 'superseded');
  assert.ok(bridgedParent.children.some((c) => c.id === 'p.live_child'), 'live descendant remains reachable through superseded parent');

  // Same-holder invalidates moves h.test out of activeHypotheses into invalidated.
  const sameInv = await recordUnderstanding(service, {
    graphHash: foreignInv.graphHash,
    requestId: 'sem-ug-same-inv',
    accessScopes: ['author'],
    holder: 'analyst',
    notes: [{
      nodeId: 'analyst.inv',
      kind: 'evaluation',
      text: 'Own test falsified h.test.',
      links: [{ relation: 'invalidates', targetNodeId: 'h.test', why: 'Experiment refuted mechanism.' }],
    }],
  });
  const afterSameInv = await readNotes(service, { graphHash: sameInv.graphHash, accessScopes: ['author'], mode: 'reenter', includeSuperseded: true });
  assert.ok(!afterSameInv.activeHypotheses.some((h) => h.id === 'h.test'), 'same-holder invalidates removes h.test from activeHypotheses');
  assert.equal(afterSameInv.counts.invalidatedThoughts, 1);
  assert.ok(afterSameInv.invalidated.some((h) => h.id === 'h.test' && h.status === 'invalidated'));

  // 4. Order-independent intra-batch scope convergence: child/linking note listed BEFORE private-anchored target still inherits ['author', 'private']!
  const scopedBatch = await recordUnderstanding(service, {
    graphHash: sameInv.graphHash,
    requestId: 'sem-ug-scope-order',
    accessScopes: ['author', 'private'],
    holder: 'analyst',
    notes: [
      {
        nodeId: 'note.child_first',
        kind: 'analysis',
        parentNodeId: 'note.priv_second',
        text: 'Listed before its private parent in the same batch.',
        links: [{ relation: 'refines', targetNodeId: 'note.priv_second', why: 'Refines private note.' }],
      },
      {
        nodeId: 'note.priv_second',
        kind: 'observation',
        text: 'Anchored to private risk series.',
        about: [{ record: 'process:eth.private.risk', at: 2022.5 }],
      },
    ],
  });
  // Verify author-only reader CANNOT see note.child_first or note.priv_second (both converged to ['private'])!
  const authorOnlyCheck = await readNotes(service, { graphHash: scopedBatch.graphHash, accessScopes: ['author'], nodeIds: ['note.child_first', 'note.priv_second'] });
  assert.ok(authorOnlyCheck.notes.every((n) => n.found === false), 'intra-batch child/linker inherited private scope regardless of note order');
  const privCheck = await readNotes(service, { graphHash: scopedBatch.graphHash, accessScopes: ['author', 'private'], nodeIds: ['note.child_first', 'note.priv_second'] });
  assert.ok(privCheck.notes.every((n) => n.found === true));

  // 5. External model target with `at`: distinguishes 2022.5 vs 2023.5 and rejects missing `at`.
  await assert.rejects(
    () => recordUnderstanding(service, {
      graphHash: scopedBatch.graphHash,
      requestId: 'sem-ext-bad',
      accessScopes: ['author', 'private'],
      holder: 'analyst',
      notes: [{ nodeId: 'ext.bad', kind: 'analysis', text: 'Invalid date.', about: [{ record: 'process:eth.decentralization.relays', modelHash: vB1.modelHash, at: 2099 }] }],
    }),
    /no value_series point exists at that exact time/u,
  );
  const extGood = await recordUnderstanding(service, {
    graphHash: scopedBatch.graphHash,
    requestId: 'sem-ext-good',
    accessScopes: ['author', 'private'],
    holder: 'analyst',
    notes: [{
      nodeId: 'ext.compare',
      kind: 'analysis',
      text: 'Compare two dates in external model.',
      about: [
        { record: 'process:eth.decentralization.relays', modelHash: vB1.modelHash, at: 2022.5, relation: 'learned_from', why: 'External 2022.5 baseline.' },
        { record: 'process:eth.decentralization.relays', modelHash: vB1.modelHash, at: 2023.5, relation: 'contradicts', why: 'External 2023.5 divergence.' },
      ],
    }],
  });
  const extView = await service.queryNarrativeGraph({ graphHash: extGood.graphHash, mode: 'full', includeContent: true, accessScopes: ['author', 'private'] });
  const extRefs = extView.nodes.filter((n) => n.node_type === 'model_reference');
  assert.equal(extRefs.length, 2, 'distinct external @at points produce distinct model_reference nodes');
  assert.ok(extRefs.some((n) => JSON.parse(n.text).valuePoint?.at === 2022.5 && JSON.parse(n.text).valuePoint?.value === 0.61));
  assert.ok(extRefs.some((n) => JSON.parse(n.text).valuePoint?.at === 2023.5 && JSON.parse(n.text).valuePoint?.value === 0.55));

  // 6. recordReview persists `relation` and `why` on `about` (including dated `at`) and `links`.
  const revSaved = await recordReview(service, {
    graphHash: extGood.graphHash,
    requestId: 'sem-review',
    accessScopes: ['author', 'private'],
    nodeId: 'rev.audit.1',
    reviewer: { id: 'auditor', kind: 'human' },
    recordedBy: 'analyst',
    independence: 'informed',
    reviewed: { materials: 'records', nodeIds: ['q.open_1'] },
    review: { text: 'Checked 2022.5 relay point and question.' },
    about: [{ record: 'process:eth.decentralization.relays', at: 2022.5, relation: 'contradicts', why: 'Independent audit finds lower concentration.' }],
    links: [{ relation: 'refines', targetNodeId: 'q.open_1', why: 'Narrows scope of question.' }],
  });
  const revView = await service.queryNarrativeGraph({ graphHash: revSaved.graphHash, mode: 'full', includeContent: true, accessScopes: ['author', 'private'] });
  const revAboutEdge = revView.edges.find((e) => e.source?.node_id === 'rev.audit.1' && e.target?.anchor_kind === 'value_series');
  assert.ok(revAboutEdge);
  assert.equal(revAboutEdge.relation, 'contradicts');
  assert.equal(revAboutEdge.explanation, 'Independent audit finds lower concentration.');
  const revLinkEdge = revView.edges.find((e) => e.source?.node_id === 'rev.audit.1' && e.target?.node_id === 'q.open_1');
  assert.ok(revLinkEdge);
  assert.equal(revLinkEdge.relation, 'refines');
  assert.equal(revLinkEdge.explanation, 'Narrows scope of question.');
});

test('re-entry gives the notes written last first, whatever time they are about, and counts what the limit leaves out', async (t) => {
  const service = new LifeSimulationService();
  t.after(() => service.close());
  await service.initialize();
  const { modelHash } = await service.registerModel(firstWrite().arguments);
  const about = [{ record: 'event:event.world' }];
  const scopes = { accessScopes: ['author'] };
  // Thirty thoughts of a person, dated in the world the work covers, and then the writer's own newest notes.
  const ada = await recordUnderstanding(service, { ...scopes, modelHash, requestId: 'ada', holder: 'ada', clock: 'story_time',
    notes: Array.from({ length: 30 }, (_, index) => ({ nodeId: `ada.${index}`, kind: 'idea', valueTime: 2000 + index / 2, text: `What Ada thought, ${index}.`, about })) });
  const first = await recordUnderstanding(service, { ...scopes, graphHash: ada.graphHash, requestId: 'first', holder: 'writer', notes: [{ nodeId: 'q.first', kind: 'question', text: 'Who paid?', about }] });
  const { graphHash } = await recordUnderstanding(service, { ...scopes, graphHash: first.graphHash, requestId: 'last', holder: 'writer', notes: [
    { nodeId: 'q.last', kind: 'question', text: 'Who paid the debt?', about }, { nodeId: 'p.last', kind: 'prediction', text: 'She writes within a year.', about },
    { nodeId: 'h.last', kind: 'hypothesis', text: 'She left because of the debt.', about }, { nodeId: 'd.last', kind: 'decision', text: 'The debt is never named.', about }] });

  const back = await readNotes(service, { ...scopes, graphHash });
  assert.deepEqual(back.openQuestions.map((item) => item.id), ['q.last', 'q.first'], 'newest first');
  assert.deepEqual([back.openPredictions, back.activeHypotheses, back.activeDecisions].map((list) => list[0]?.id), ['p.last', 'h.last', 'd.last']);
  assert.equal(back.otherActive.length, 20);
  assert.deepEqual(back.notShown.counts, { otherActive: 10 });
  assert.match(back.notShown.note, /kinds.*limit/u);
  // Each kind left out is counted, and nothing is said when nothing is left out.
  const few = await readNotes(service, { ...scopes, graphHash, limit: 4 });
  assert.deepEqual(few.notShown.counts, { openQuestions: 1, otherActive: 30 });
  assert.ok(!('notShown' in await readNotes(service, { ...scopes, graphHash, kinds: ['question'] })));
});
