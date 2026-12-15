import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { expandTexInputs, modelingSessionModes, modelingTheoryUris } from '../src/modeling-guidance.mjs';
import { noEventLinkDeclaration } from '../src/narrative-grounding.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const serverPath = join(here, '..', 'src', 'server.ts');

async function inspectCompleteDefinition(client, modelHash) {
  const inspected = await client.callTool({ name: 'life_model_inspect', arguments: { modelHash, includeDefinition: true } });
  assert.equal(inspected.isError, undefined);
  if (inspected.structuredContent.model) return inspected.structuredContent.model;
  const first = inspected.structuredContent.definitionPage;
  let page = first;
  let text = '';
  for (;;) {
    assert.equal(page.start, text.length, 'definition pages are contiguous');
    assert.equal(page.sha256, first.sha256);
    assert.equal(page.totalChars, first.totalChars);
    text += page.text;
    assert.equal(page.end, text.length);
    if (!page.nextCursor) break;
    const next = await client.callTool({ name: 'life_model_inspect', arguments: { modelHash, definitionCursor: page.nextCursor } });
    assert.equal(next.isError, undefined);
    page = next.structuredContent.definitionPage;
  }
  assert.equal(text.length, first.totalChars);
  assert.equal(createHash('sha256').update(text).digest('hex'), first.sha256);
  const definition = JSON.parse(text);
  assert.deepEqual(definition, JSON.parse(await readFile(inspected.structuredContent.definitionFile.path, 'utf8')),
    'the pages contain the same complete model as its file');
  return definition;
}

test('memory is usable through the core MCP and leads back to its modeled processes', async (t) => {
  const client = new Client({ name: 'memory-workflow-test', version: '0.1.0' });
  const env = { ...process.env, MEANING_MODEL_SURFACE: 'full', MEANING_MODEL_ADDONS: '' };
  delete env.LIFE_SIM_STATE_FILE;
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [serverPath], env }));
  t.after(() => client.close());
  const call = async (name, args) => {
    const result = await client.callTool({ name, arguments: args });
    assert.ok(!result.isError, JSON.stringify(result));
    return result.structuredContent;
  };
  const started = await call('life_memory_start', {
    requestId: 'memory-start', contextId: 'writing-feedback', title: 'Writing together',
    scope: 'The user’s stated feedback preferences in this test project, not a biography.',
    purpose: 'user_memory', holder: 'assistant', subjects: ['writer'], accessScopes: ['test-project'],
    time: { unit: 'day', origin: 'The first project session is day zero; earlier history is unknown.' },
  });
  assert.equal(started.persistence.durable, false);
  assert.match(started.instructions, /Start from the macro-processes/);
  assert.match(started.instructions, /not only a list of saved facts/);
  assert.ok(started.nativeTargets.some(({ record }) => record.startsWith('process:')));
  const stored = await call('life_memory_record', {
    requestId: 'record-user-report', contextId: 'writing-feedback', graphHash: started.graphHash,
    accessScopes: ['test-project'], holder: 'writer', recordedBy: 'assistant',
    entries: [{ nodeId: 'feedback.preference', subject: 'writer', kind: 'report',
      text: 'I want questions about motivation before suggested rewrites.', evidenceType: 'report',
      source: { citation: 'The user’s instruction in this synthetic test session.' },
      about: started.nativeTargets, observedAt: '2026-10-02T09:00:00Z', topic: 'feedback' }],
  });
  const result = await call('life_memory_query', { contextId: 'writing-feedback', accessScopes: ['test-project'] });
  assert.equal(result.graphHash, stored.graphHash);
  assert.equal(result.entries.length, 1);
  assert.equal(result.entries[0].holder, 'writer');
  assert.equal(result.entries[0].recordedBy, 'assistant');
  assert.equal(result.entries[0].evidenceType, 'report');
  assert.equal(result.entries[0].observedAt, '2026-10-02T09:00:00Z');
  assert.ok(result.entries[0].links.some(({ target }) => target.anchor_kind === 'process'));
  for (const route of [started.outline, started.replay]) {
    const projected = await call(route.tool, { ...route.arguments, graphHash: stored.graphHash });
    assert.match(projected.text, /feedback.preference/);
  }
});

function observedProtocolModel() {
  return {
    schema: 'life-sim-rust-model/v1',
    id: 'mcp-observation-materialization-test',
    time_unit: 'hour',
    revision: {
      number: 0,
      reason: 'Test forward observation materialization through MCP and Rust.',
      provenance: ['official MCP protocol integration test'],
    },
    processes: [{
      id: 'sensor.reading',
      value_type: { kind: 'scalar', bounds: { minimum: 0, maximum: 1 } },
      initial_value: { kind: 'scalar', value: 0.25 },
      uncertainty: { kind: 'unknown' },
      unit: 'normalized-reading',
      provenance: ['official MCP protocol integration test'],
      support: ['world'],
      access_scopes: ['world'],
      update_mode: 'observed',
    }],
    decomposition: [],
    dependencies: [],
    laws: [],
    initial_claims: [],
  };
}

function personProfileCompilationRequest() {
  return {
    schema: 'life-sim-rust-profile-compilation/v1',
    model: {
      id: 'mcp-person-profile-test',
      time_unit: 'day',
      reason: 'Verify the three-view Person profile through MCP without a paper-reading prerequisite.',
      provenance: ['official MCP protocol integration test'],
    },
    profiles: [{
      kind: 'person',
      profile: {
        id: 'bounded_year',
        subject_id: 'alex',
        person_boundary: 'Alex during one bounded year.',
        continuity_criterion: 'The same embodied person across the interval.',
        evidence_boundary: 'Observed and reported events in the bounded year.',
        evidence: [{
          id: 'release',
          value: 1,
          bounds: { minimum: 0, maximum: 1 },
          evidence_type: 'observation',
          holder: 'operator',
          authority: { source: 'release_record', weight: 1 },
        }],
        position_bounds: { minimum: -1, maximum: 1 },
        views: [{
          id: 'outside',
          kind: 'external_descriptive',
          holder: 'operator',
          estimator: 'research_agent',
          authority_weight: 0.6,
          nodes: [{ id: 'research_as_path', position: 0.4 }],
        }, {
          id: 'candidate',
          kind: 'candidate_actor',
          holder: 'operator',
          estimator: 'research_agent',
          authority_weight: 0.5,
          nodes: [{ id: 'research_as_path', position: 0.7 }],
        }, {
          id: 'self',
          kind: 'self_reported',
          holder: 'alex',
          estimator: 'alex',
          authority_weight: 1,
          nodes: [{ id: 'research_as_path', position: 0.9 }],
        }],
        provenance: ['official MCP protocol integration test'],
      },
    }],
  };
}

test('official MCP client discovers and calls the local stdio server', async () => {
  const client = new Client({ name: 'life-simulation-test-client', version: '0.1.0' });
  await client.connect(new StdioClientTransport({
    command: process.execPath,
    args: [serverPath],
    env: { ...process.env, MEANING_MODEL_SURFACE: 'full', MEANING_MODEL_READING: 'papers' },
  }));
  try {
    const startup = client.getInstructions();
    // Some clients show only the first two kilobytes of the instructions, so a short paragraph sends every agent to the
    // start-here guide and the process breakdown first; the point follows at once.
    assert.match(startup, /^Before you build anything, in every mode: call life_modeling_context, then read the start-here guide/u);
    const head = startup.slice(0, startup.indexOf('# What the Meaning Model is for, and how to work in it'));
    // The paragraph also carries the reading route (0.12.2); what must arrive in a client's first 2,048 characters is
    // held by delivery.test.mjs.
    assert.ok(head.length > 0 && head.length < 1_100, 'the routing paragraph stays short and the point comes right after it');
    assert.match(head, /life-sim:\/\/guide\/process-breakdown/u);
    assert.match(startup, /You are an explorer, and the Meaning Model is your mind/);
    assert.match(startup, /the remaining four years must average 0\.1/);
    assert.match(startup, /In every mode, begin modeling with life_modeling_context/);
    assert.match(startup, /Explore recursively/);
    assert.match(startup, /controlled read-back/);
    assert.match(startup, /if independent readers are unavailable, record that limitation/);
    assert.match(startup, /not claims that the server has assessed meaning/);
    const { tools } = await client.listTools();
    const names = tools.map(({ name }) => name).sort();
    assert.deepEqual(names, [
      'life_breadth_record',
      'life_candidate_accept',
      'life_candidate_annotate',
      'life_candidate_compare',
      'life_candidate_observe',
      'life_candidate_reject',
      'life_candidate_reroll',
      'life_candidate_roll',
      'life_candidate_route',
      'life_carve_record',
      'life_cause_record',
      'life_construction_export',
      'life_construction_import',
      'life_construction_replay',
      'life_context_reset',
      'life_direction_draw',
      'life_document_import',
      'life_document_project',
      'life_engine_status',
      'life_estimate_cut_shares',
      'life_estimation_proposal_inspect',
      'life_estimation_proposal_review',
      'life_estimation_request_create',
      'life_estimation_response_submit',
      'life_events_record',
      'life_graph_query',
      'life_importance_record',
      'life_lens_define',
      'life_lens_place',
      'life_lens_questions',
      'life_lens_reread',
      'life_meaning_query',
      'life_memory_query',
      'life_memory_record',
      'life_memory_start',
      'life_memory_transcript_capture',
      'life_memory_transcript_configure',
      'life_memory_transcript_query',
      'life_model_export',
      'life_model_ingest',
      'life_model_inspect',
      'life_model_outline',
      'life_model_questions',
      'life_model_register',
      'life_model_revise',
      'life_model_validate',
      'life_model_viewer_open',
      'life_model_viewer_view',
      'life_modeling_context',
      'life_modeling_read',
      'life_narrative_alignment_audit',
      'life_narrative_batch',
      'life_narrative_drift_check',
      'life_narrative_edit',
      'life_narrative_grounding_apply',
      'life_narrative_grounding_propose',
      'life_narrative_query',
      'life_narrative_rebind',
      'life_narrative_register',
      'life_narrative_render',
      'life_narrative_revise',
      'life_narrative_save',
      'life_narrative_training_export',
      'life_passage_write',
      'life_people_record',
      'life_process_estimate',
      'life_process_estimation_record',
      'life_profile_compile',
      'life_review_record',
      'life_revision_check',
      'life_revision_pass',
      'life_saved_work_list',
      'life_series_plan',
      'life_series_record',
      'life_story_revision_diagnose',
      'life_trajectory_query',
      'life_trajectory_summarize',
      'life_understanding_read',
      'life_understanding_record',
      'life_values_query',
      'life_values_record',
      'life_view_query',
      'life_world_create',
      'life_world_inspect',
      'life_world_model_build',
      'life_world_refine_genesis',
      'life_world_revise',
      'life_world_revision_inspect',
      'life_writer_contract_create',
      'life_writer_plan_evaluate',
    ]);
    assert.match(client.getInstructions(), /life_engine_status.*process-memory/s);
    assert.match(client.getInstructions(), /life_saved_work_list.*branch explicitly/s);
    const catalog = await client.callTool({ name: 'life_saved_work_list', arguments: {} });
    assert.ok(!catalog.isError, JSON.stringify(catalog));
    assert.deepEqual(catalog.structuredContent.heads, []);
    assert.equal(catalog.structuredContent.persistence.mode, globalThis.process.env.LIFE_SIM_STATE_FILE ? 'optional-single-writer-state-file' : 'process-memory');
    const modelingTool = tools.find(({ name }) => name === 'life_modeling_context');
    assert.match(modelingTool.description, /papers as optional references/);
    assert.match(modelingTool.description, /digests identify bytes, not comprehension/);
    const { resources } = await client.listResources();
    const resourceUris = resources.map(({ uri }) => uri);
    for (const uri of [
      'life-sim://protocol/grammar',
      'life-sim://theory/meaning-model',
      'life-sim://theory/life-simulation',
      'life-sim://protocol/modeling',
      'life-sim://protocol/narrative-understanding-graph',
      'life-sim://guide/memory',
      'life-sim://guide/human-author-feedback',
      'life-sim://profile/story',
      'life-sim://profile/person',
    ]) {
      assert.ok(resourceUris.includes(uri), `missing MCP resource ${uri}`);
    }
    const grammarResource = await client.readResource({ uri: 'life-sim://protocol/grammar' });
    let grammarText = ''; let grammarOffset = 0; let grammarHash;
    do {
      const page = await client.callTool({ name: 'life_modeling_read', arguments: {
        uri: 'life-sim://protocol/grammar', offset: grammarOffset, maxCharacters: 24_000,
        ...(grammarHash ? { expectedSha256: grammarHash } : {}),
      } });
      assert.ok(!page.isError, JSON.stringify(page));
      grammarText += page.structuredContent.text;
      grammarOffset = page.structuredContent.nextOffset;
      grammarHash = page.structuredContent.sha256;
    } while (grammarOffset !== null);
    assert.equal(grammarText, grammarResource.contents[0].text);
    const { prompts } = await client.listPrompts();
    assert.ok(prompts.some(({ name }) => name === 'life_modeling_start'));
    assert.ok(prompts.some(({ name }) => name === 'life_general_modeling_start'));
    assert.ok(resourceUris.includes('life-sim://guide/general-modeling'));
    for (const purpose of ['agent_memory', 'user_memory', 'human_author_feedback']) {
      const context = await client.callTool({ name: 'life_modeling_context', arguments: { purpose } });
      assert.ok(!context.isError, JSON.stringify(context));
      assert.match(context.structuredContent.constructionRecord, /Start from the macro-processes/);
      assert.match(context.structuredContent.constructionRecord, /hypotheses, predictions, questions, surprises, tensions/);
      assert.ok(context.structuredContent.purposeInstructions.length > 0);
      const entry = await client.getPrompt({ name: 'life_modeling_start', arguments: { purpose } });
      assert.ok(entry.messages[0].content.text.includes(context.structuredContent.purposeInstructions));
    }
    const generalStarter = await client.getPrompt({ name: 'life_general_modeling_start', arguments: {} });
    assert.match(generalStarter.messages[0].content.text, /No external estimator is configured/);
    assert.match(generalStarter.messages[0].content.text, /Purpose: observation\./);
    assert.match(generalStarter.messages[0].content.text, /Purpose defaulted to observation; pass purpose to change it/);
    const chosen = await client.getPrompt({ name: 'life_general_modeling_start', arguments: { purpose: 'forecasting' } });
    assert.match(chosen.messages[0].content.text, /Purpose: forecasting\./);
    assert.doesNotMatch(chosen.messages[0].content.text, /Purpose defaulted/);
    assert.match(generalStarter.messages[0].content.text, /no literary requirements/);
    assert.match(generalStarter.messages[0].content.text, /Start macro to micro/);
    assert.match(generalStarter.messages[0].content.text, /contextReview.*broaderContext.*longerTerm/);
    const missingContext = await client.callTool({
      name: 'life_world_model_build',
      arguments: { requestId: 'protocol-missing-context', scaffold: {
        id: 'snapshot', scope: 'Synthetic single sensor snapshot.', question: 'What was reported at inspection?',
        time: { unit: 'hour', origin: 'Synthetic inspection instant.' }, accessScopes: ['world'],
        evidence: [{ id: 'report', source: 'fixture:inspection', text: 'The sensor reads 22 degrees Celsius.', evidenceType: 'report', holder: 'inspector', availableAt: 0 }],
        processes: [{ id: 'temperature', meaning: 'Air temperature at sensor.', unit: 'degrees Celsius', referenceFrame: 'Synthetic sensor reading', type: { kind: 'scalar', minimum: -100, maximum: 100 }, initial: { value: 22, evidenceType: 'report', holder: 'inspector', evidenceCutoff: 0, sourceIds: ['report'] } }],
      } },
    });
    assert.equal(missingContext.structuredContent.status, 'needs_context_review');
    assert.equal(missingContext.structuredContent.worldMutation, false);
    assert.equal(missingContext.structuredContent.graphMutation, false);
    const builderTool = tools.find(({ name }) => name === 'life_world_model_build');
    assert.match(builderTool.description, /authoredJudgments.*conceptualStructure.*conceptVariation/);
    assert.match(JSON.stringify(builderTool.inputSchema), /judgmentQuestion/);
    assert.match(JSON.stringify(builderTool.inputSchema), /abstractCuts/);
    const missingConsiderations = await client.callTool({
      name: 'life_world_model_build',
      arguments: { requestId: 'protocol-missing-considerations', scaffold: {
        id: 'sensor-considerations', scope: 'Synthetic single sensor inspection.', question: 'What did this sensor report?',
        time: { unit: 'hour', origin: 'Synthetic inspection instant.' }, accessScopes: ['world'],
        contextReview: { holder: 'fixture-reviewer', focalInterval: { start: 0, end: 0 },
          broaderContext: { boundary: 'Conditions beyond this one inspection.', status: 'out_of_scope', assessment: 'The test checks reporting one measurement; no wider environmental claims are needed.' },
          longerTerm: { interval: null, status: 'unknown', assessment: 'No historical sensor series is provided.' },
        },
        evidence: [{ id: 'report', source: 'fixture:inspection', text: 'The sensor reads 22 degrees Celsius.', evidenceType: 'report', holder: 'inspector', availableAt: 0 }],
        processes: [{ id: 'temperature', meaning: 'Air temperature at the sensor.', unit: 'degrees Celsius', referenceFrame: 'Synthetic sensor reading', type: { kind: 'scalar', minimum: -100, maximum: 100 }, initial: { value: 22, evidenceType: 'report', holder: 'inspector', evidenceCutoff: 0, sourceIds: ['report'] } }],
      } },
    });
    assert.equal(missingConsiderations.structuredContent.status, 'needs_modeling_review');
    assert.equal(missingConsiderations.structuredContent.worldMutation, false);
    assert.equal(missingConsiderations.structuredContent.graphMutation, false);
    for (const aspect of ['authoredJudgments', 'conceptualStructure', 'conceptVariation']) assert.ok(JSON.stringify(missingConsiderations.structuredContent).includes(aspect));
    const starter = await client.getPrompt({
      name: 'life_modeling_start',
      arguments: { purpose: 'creative_story', sessionMode: 'first_use' },
    });
    assert.match(starter.messages[0].content.text, /full research papers remain optional/);
    const modelingContext = await client.callTool({
      name: 'life_modeling_context',
      arguments: { purpose: 'person_reflection', sessionMode: 'first_use' },
    });
    assert.equal(modelingContext.structuredContent.requiresFullTheoryRead, false);
    assert.match(modelingContext.structuredContent.scaleReview, /longer-term developments/);
    assert.deepEqual(modelingContext.structuredContent.personalModelViews, [
      'external event history',
      'alternative AI-inferred actor-local models',
      "the person's own account",
    ]);
    const profileTool = tools.find(({ name }) => name === 'life_profile_compile');
    assert.match(profileTool.description, /read-only/);
    assert.match(profileTool.description, /never registers or persists/);
    // No theory resource has been read, even with the legacy papers environment setting.
    const compiledProfile = await client.callTool({
      name: 'life_profile_compile',
      arguments: { profileRequest: personProfileCompilationRequest() },
    });
    assert.equal(compiledProfile.isError, undefined);
    assert.equal(compiledProfile.structuredContent.readOnly, true);
    assert.equal(compiledProfile.structuredContent.stored, false);
    assert.equal(compiledProfile.structuredContent.mutationPerformed, false);
    assert.equal(compiledProfile.structuredContent.model.meaning_model.realizations.length, 3);
    assert.deepEqual(compiledProfile.structuredContent.registrationNextStep, {
      operation: 'registerModel',
      explicit: true,
    });
    for (const sessionMode of modelingSessionModes) {
      const context = await client.callTool({ name: 'life_modeling_context', arguments: { purpose: 'person_reflection', sessionMode } });
      assert.ok(!context.isError, JSON.stringify(context));
      assert.equal(context.structuredContent.readingMode, 'guides');
      assert.equal(context.structuredContent.requiresFullTheoryRead, false);
      assert.equal(context.structuredContent.theoryAccessGate.enforced, false);
      assert.deepEqual(context.structuredContent.orderedResources.slice(-2).map(({ uri, required }) => ({ uri, required })),
        modelingTheoryUris.map((uri) => ({ uri, required: false })));
      const compiled = await client.callTool({ name: 'life_profile_compile', arguments: { profileRequest: personProfileCompilationRequest() } });
      assert.ok(!compiled.isError, `${sessionMode}: ${JSON.stringify(compiled)}`);
      assert.equal(compiled.structuredContent.stored, false);
    }

    const meaningPaper = await client.readResource({
      uri: 'life-sim://theory/meaning-model',
    });
    assert.match(
      meaningPaper.contents[0].text,
      /Constructing Worlds and Stories at Progressive Resolution/,
    );
    const paperFile = new URL('../../paper/meaning-model.tex', import.meta.url);
    assert.equal(
      meaningPaper.contents[0].text,
      await expandTexInputs(await readFile(paperFile, 'utf8'), paperFile),
    );
    assert.doesNotMatch(meaningPaper.contents[0].text, /^\\input\{/m, 'the served paper carries its included files');
    assert.match(meaningPaper.contents[0].text, /\\newcommand\{\\MMCoreSchema\}/);
    assert.match(meaningPaper.contents[0]._meta.sha256, /^[a-f0-9]{64}$/);
    const lifePaper = await client.readResource({
      uri: 'life-sim://theory/life-simulation',
    });
    assert.match(lifePaper.contents[0].text, /Learning from Worlds and Their Construction/);
    assert.equal(
      lifePaper.contents[0].text,
      await readFile(new URL('../../docs/companions/life-simulation/life-simulation.tex', import.meta.url), 'utf8'),
    );
    assert.match(lifePaper.contents[0]._meta.sha256, /^[a-f0-9]{64}$/);
    const narrativeProtocol = await client.readResource({
      uri: 'life-sim://protocol/narrative-understanding-graph',
    });
    assert.match(narrativeProtocol.contents[0].text, /additive atomic batches/);
    const sameContextCheck = await client.callTool({
      name: 'life_modeling_context',
      arguments: { purpose: 'person_reflection', sessionMode: 'first_use' },
    });
    assert.deepEqual(sameContextCheck.structuredContent.theoryAccessGate, modelingContext.structuredContent.theoryAccessGate,
      'reading optional papers does not change modeling access');
    const repeatContext = await client.callTool({
      name: 'life_modeling_context',
      arguments: { purpose: 'person_reflection', sessionMode: 'repeat_same_domain' },
    });
    assert.equal(repeatContext.structuredContent.requiresFullTheoryRead, false);
    assert.equal(repeatContext.structuredContent.theoryAccessGate.satisfied, true);

    // The examples a refusal shows are the engine's own, and they compile.
    const { scaffoldExampleRequest } = await import('../src/scaffold-examples.mjs');
    const examples = await client.callTool({ name: 'life_profile_compile', arguments: { profileRequest: scaffoldExampleRequest() } });
    assert.equal(examples.isError, undefined, 'every scaffold example compiles');
    const brokenArc = await client.callTool({ name: 'life_profile_compile',
      arguments: { profileRequest: { ...personProfileCompilationRequest(), profiles: [{ kind: 'change_arc_scaffold', profile: { id: 'broken' } }] } } });
    assert.equal(brokenArc.isError, true);
    assert.match(brokenArc.content[0].text, /missing field .*A complete valid change_arc_scaffold entry, from the engine's own example: \{"kind":"change_arc_scaffold".*"affected_referent_id"/su,
      'one refusal shows the whole shape');
    assert.match(profileTool.description, /A refused request returns a complete valid example of its kind/);
    const contextTool = tools.find(({ name }) => name === 'life_modeling_context');
    assert.equal(contextTool.annotations.readOnlyHint, true, 'modeling context no longer mutates a paper-access record');
    assert.match(contextTool.description, /Every fresh agent reads the grammar/);
    const newDomainContext = await client.callTool({
      name: 'life_modeling_context',
      arguments: { purpose: 'observation', sessionMode: 'new_domain' },
    });
    assert.equal(newDomainContext.structuredContent.requiresFullTheoryRead, false);
    assert.equal(newDomainContext.structuredContent.theoryAccessGate.enforced, false);
    const compiledAfterDomainChange = await client.callTool({
      name: 'life_profile_compile',
      arguments: { profileRequest: personProfileCompilationRequest() },
    });
    assert.ok(!compiledAfterDomainChange.isError, JSON.stringify(compiledAfterDomainChange));
    assert.equal(compiledAfterDomainChange.structuredContent.stored, false);
    const inspectTool = tools.find(({ name }) => name === 'life_model_inspect');
    assert.match(inspectTool.description, /administrative operation/);
    assert.match(inspectTool.description, /initial values/);
    const meaningTool = tools.find(({ name }) => name === 'life_meaning_query');
    assert.match(meaningTool.description, /bounded page/);
    assert.match(meaningTool.description, /static administrative view of semantic data/);
    assert.match(
      meaningTool.description,
      /does not infer links, execute semantic records, apply cuts/,
    );
    assert.deepEqual(meaningTool.inputSchema.properties.collections.items.enum, [
      'concepts',
      'abstract_relations',
      'abstract_cuts',
      'referents',
      'encapsulation_cuts',
      'events',
      'event_relations',
      'event_referent_bindings',
      'physical_cuts',
      'realizations',
      'normalized_cuts',
      'context_roots',
      'temporal_cut_recompositions',
      'importance_scales',
      'event_importance',
      'cause_questions',
      'cause_assessments',
    ]);
    const estimationSubmitTool = tools.find(
      ({ name }) => name === 'life_estimation_response_submit',
    );
    assert.match(estimationSubmitTool.description, /exactly once/);
    assert.match(estimationSubmitTool.description, /data-only response may omit/);
    assert.match(estimationSubmitTool.description, /never rolls, commits, mutates a world, or registers/);
    assert.equal(estimationSubmitTool.inputSchema.required.includes('proposedModel'), false);
    assert.equal(estimationSubmitTool.inputSchema.required.includes('proposalReason'), false);
    const estimationReviewTool = tools.find(
      ({ name }) => name === 'life_estimation_proposal_review',
    );
    assert.match(estimationReviewTool.description, /refused if the bound world head is stale/);
    assert.match(estimationReviewTool.description, /ModelTransitionSpec observation fragment/);
    const trajectorySummaryTool = tools.find(
      ({ name }) => name === 'life_trajectory_summarize',
    );
    assert.match(trajectorySummaryTool.description, /canonical Rust-owned/);
    assert.match(trajectorySummaryTool.description, /read-only/);
    const genesisRefinementTool = tools.find(
      ({ name }) => name === 'life_world_refine_genesis',
    );
    assert.match(genesisRefinementTool.description, /preserves every existing process/);
    assert.match(genesisRefinementTool.description, /genesis-only canonical mutation/);
    assert.match(genesisRefinementTool.description, /not automatic discovery/);

    const status = await client.callTool({ name: 'life_engine_status', arguments: {} });
    assert.equal(status.isError, undefined);
    assert.equal(status.structuredContent.activeBackend, 'Life Simulation Rust machine');
    assert.equal(status.structuredContent.javascriptSimulationFallback, false);
    assert.equal(status.structuredContent.engine.ready, true);
    assert.equal(status.structuredContent.implementationCoverage.normalizedSemanticFamilies, 33);
    assert.equal(status.structuredContent.implementationCoverage.validatedLearnedCoverage, 0);
    assert.equal(status.structuredContent.mcpSemanticCoverage.approximateDedicatedFamilies, 10);
    assert.equal(status.structuredContent.mcpSemanticCoverage.normalizedSemanticFamilies, 33);
    assert.equal(status.structuredContent.limits.maxQueryProcessReferences, 2_048);
    assert.equal(status.structuredContent.limits.maxQueryInterventions, 1_000);
    assert.equal(status.structuredContent.limits.maxQueryObservations, 1_000);
    assert.equal(status.structuredContent.limits.maxViewAccessScopes, 64);
    assert.equal(status.structuredContent.limits.maxReceiptsPerScope, 4_096);
    assert.equal(status.structuredContent.limits.maxRequestIdLength, 256);
    assert.equal(status.structuredContent.limits.maxHandleLength, 256);
    assert.equal(status.structuredContent.limits.maxAnnotationIssues, 100);
    assert.equal(status.structuredContent.limits.maxAnnotationBytes, 65_536);
    assert.equal(status.structuredContent.limits.maxReceiptBytesGlobal, 67_108_864);
    assert.equal(status.structuredContent.limits.maxWriterContractInputBytes, 98_304);
    assert.equal(status.structuredContent.limits.maxWriterPlanInputBytes, 98_304);
    assert.equal(status.structuredContent.limits.maxModelMeaningRecords, 2_000_000);
    assert.equal(status.structuredContent.limits.maxProfileSpecs, 256);
    assert.equal(status.structuredContent.limits.maxMeaningQueryItems, 250);
    assert.equal(status.structuredContent.limits.maxMeaningQueryDefinitionBytes, 524_288);
    assert.equal(status.structuredContent.limits.maxEstimationCoordinates, 256);
    assert.equal(status.structuredContent.limits.maxEstimationStorageBytes, 33_554_432);
    assert.equal(status.structuredContent.meaningModelLayer.optional, true);
    assert.match(
      status.structuredContent.meaningModelLayer.mcpSurface,
      /authored refinement and revision/,
    );
    assert.match(
      status.structuredContent.meaningModelLayer.executableBehavior,
      /MCP does not execute Meaning Model records/,
    );
    assert.deepEqual(status.structuredContent.meaningModelLayer.queryableCollections, [
      'concepts',
      'abstract_relations',
      'abstract_cuts',
      'referents',
      'encapsulation_cuts',
      'events',
      'event_relations',
      'event_referent_bindings',
      'physical_cuts',
      'realizations',
      'normalized_cuts',
      'context_roots',
      'temporal_cut_recompositions',
      'importance_scales',
      'event_importance',
      'cause_questions',
      'cause_assessments',
    ]);
    assert.equal(
      status.structuredContent.meaningModelLayer.schema,
      'life-sim-rust-meaning-model/v1',
    );
    assert.equal(status.structuredContent.profileCompilation.optional, true);
    assert.equal(status.structuredContent.profileCompilation.rustContract.read_only, true);
    assert.equal(
      status.structuredContent.profileCompilation.rustContract.implicit_registration,
      false,
    );
    assert.deepEqual(status.structuredContent.meaningModelLayer.rustContract.collections, [
      'concepts',
      'abstract_relations',
      'abstract_cuts',
      'referents',
      'encapsulation_cuts',
      'events',
      'event_relations',
      'event_referent_bindings',
      'physical_cuts',
      'realizations',
      'normalized_cuts',
      'context_roots',
      'temporal_cut_recompositions',
      'importance_scales',
      'event_importance',
      'cause_questions',
      'cause_assessments',
    ]);
    assert.equal(status.structuredContent.controlPlaneUsage.retainedAndPendingReceiptBytes, 0);
    assert.equal(status.structuredContent.estimationExchange.providerNeutral, true);
    assert.deepEqual(status.structuredContent.estimationExchange.operations, [
      'assimilate',
      'estimate',
      'predict',
      'infer',
      'counterfactual',
      'simulate',
    ]);
    assert.deepEqual(status.structuredContent.estimationExchange.outputModes, [
      'observed',
      'estimated',
      'simulated',
      'derived',
    ]);
    assert.equal(
      status.structuredContent.estimationExchange.observationIngestion.rustHook,
      'ModelTransitionSpec.observations',
    );
    assert.equal(
      status.structuredContent.estimationExchange.observationIngestion.forwardTimedValues,
      true,
    );
    assert.equal(
      status.structuredContent.estimationExchange.observationIngestion.explicitCommitRequired,
      true,
    );
    assert.equal(
      status.structuredContent.estimationExchange.observationIngestion.zeroTimeAppend,
      false,
    );

    const created = await client.callTool({
      name: 'life_world_create',
      arguments: { requestId: 'protocol-create', presetId: 'north-harbor/12' },
    });
    assert.equal(created.isError, undefined);
    assert.equal(created.structuredContent.headVersion, 0);
    assert.match(created.structuredContent.worldId, /^world_/);

    const meaning = await client.callTool({
      name: 'life_meaning_query',
      arguments: { modelHash: created.structuredContent.modelHash },
    });
    assert.equal(meaning.isError, undefined);
    assert.equal(meaning.structuredContent.meaningModel.enabled, false);
    assert.equal(meaning.structuredContent.meaningModel.collectionCounts.referents, 0);
    assert.equal(
      meaning.structuredContent.meaningModel.collectionCounts.encapsulation_cuts,
      0,
    );
    assert.equal(
      meaning.structuredContent.meaningModel.collectionCounts.event_referent_bindings,
      0,
    );
    assert.equal(meaning.structuredContent.matchedCount, 0);
    assert.deepEqual(meaning.structuredContent.items, []);

    const emptyView = await client.callTool({
      name: 'life_view_query',
      arguments: { worldId: created.structuredContent.worldId },
    });
    assert.equal(emptyView.isError, undefined);
    assert.deepEqual(emptyView.structuredContent.projection.state, {});

    const inspectedDefinition = await inspectCompleteDefinition(client, created.structuredContent.modelHash);
    const process = inspectedDefinition.processes[0];
    const estimationRequest = await client.callTool({
      name: 'life_estimation_request_create',
      arguments: {
        worldId: created.structuredContent.worldId,
        requestId: 'protocol-estimation-create',
        operation: 'estimate',
        intent: 'reality',
        evidenceCutoff: 0,
        coordinates: [{
          id: 'protocol-coordinate',
          processId: process.id,
          targetTime: 0,
          question: 'Estimate the coordinate from the supplied accepted-head evidence.',
        }],
        accessScopes: ['world'],
      },
    });
    assert.equal(estimationRequest.isError, undefined);
    assert.equal(estimationRequest.structuredContent.modelHash, created.structuredContent.modelHash);
    assert.equal(estimationRequest.structuredContent.acceptedHeadHash, created.structuredContent.headHash);
    const proposedModel = structuredClone(inspectedDefinition);
    proposedModel.revision = {
      number: 1,
      previous_model_hash: created.structuredContent.modelHash,
      reason: 'Protocol test of an uncommitted provider proposal.',
      provenance: ['mcp protocol test'],
    };
    const estimated = await client.callTool({
      name: 'life_estimation_response_submit',
      arguments: {
        estimationRequestId: estimationRequest.structuredContent.estimationRequestId,
        requestId: 'protocol-estimation-submit',
        dispositions: [{
          coordinateId: 'protocol-coordinate',
          status: 'known',
          reason: 'The accepted projection provides a numeric basis for an estimate.',
        }],
        provisionalClaims: [{
          coordinateId: 'protocol-coordinate',
          outputMode: 'estimated',
          valueTime: 0,
          claim: {
            id: 'protocol.provider.estimate',
            subject: process.id,
            value: estimationRequest.structuredContent.evidenceProjection.state[process.id],
            uncertainty: { kind: 'standard_deviation', value: 0.1 },
            evidence_type: 'estimate',
            holder: 'protocol-provider',
            evidence_cutoff: 0,
            provenance: ['official MCP protocol integration test'],
            authority: { source: 'protocol-provider', weight: 0.5 },
            access_scopes: ['world'],
          },
        }],
        semanticChanges: [],
        proposedModel,
        proposalReason: 'Exercise validation without registering the revision.',
      },
    });
    assert.equal(estimated.isError, undefined);
    assert.equal(estimated.structuredContent.rustValidated, true);
    assert.equal(estimated.structuredContent.modelRegistrationPerformed, false);
    assert.equal(estimated.structuredContent.observationIngestion.status, 'not_requested');

    const proposedStillUnregistered = await client.callTool({
      name: 'life_model_inspect',
      arguments: {
        modelHash: estimated.structuredContent.proposedModelHash,
        includeDefinition: false,
      },
    });
    assert.equal(proposedStillUnregistered.isError, true);

    const reviewed = await client.callTool({
      name: 'life_estimation_proposal_review',
      arguments: {
        proposalId: estimated.structuredContent.proposalId,
        requestId: 'protocol-estimation-review',
        verdict: 'approved',
        rationale: 'The proposed revision was validated and remains uncommitted.',
      },
    });
    assert.equal(reviewed.isError, undefined);
    assert.equal(reviewed.structuredContent.modelRegistrationPerformed, false);
    assert.equal(reviewed.structuredContent.registrationNextStep.tool, 'life_model_revise');

    const revised = await client.callTool({
      name: 'life_model_revise',
      arguments: {
        requestId: 'protocol-register-reviewed-revision',
        previousModelHash: created.structuredContent.modelHash,
        model: proposedModel,
      },
    });
    assert.equal(revised.isError, undefined, JSON.stringify(revised));
    const refined = await client.callTool({
      name: 'life_world_refine_genesis',
      arguments: {
        worldId: created.structuredContent.worldId,
        requestId: 'protocol-refine-genesis',
        targetModelHash: revised.structuredContent.modelHash,
        requestedObservables: [process.id],
        accessScopes: ['world'],
      },
    });
    assert.equal(refined.isError, undefined, JSON.stringify(refined));
    assert.equal(refined.structuredContent.sourceModelHash, created.structuredContent.modelHash);
    assert.equal(refined.structuredContent.targetModelHash, revised.structuredContent.modelHash);
    assert.equal(refined.structuredContent.boundary, 'genesis_only_authored_refinement');
    assert.equal(refined.structuredContent.conservation.monotonic_definition, true);
    assert.equal(refined.structuredContent.projection.version, 0);
    assert.equal(refined.structuredContent.projection.time, 0);
    assert.deepEqual(Object.keys(refined.structuredContent.projection.state), [process.id]);
    const refinedWorld = await client.callTool({
      name: 'life_world_inspect',
      arguments: { worldId: created.structuredContent.worldId },
    });
    assert.equal(refinedWorld.isError, undefined);
    assert.equal(refinedWorld.structuredContent.modelHash, revised.structuredContent.modelHash);
    assert.equal(refinedWorld.structuredContent.headVersion, 0);

    // A revision sent as its change: the server applies it to the stored predecessor.
    const inspectedRevised = await inspectCompleteDefinition(client, revised.structuredContent.modelHash);
    const firstProcess = inspectedRevised.processes[0];
    const byChange = await client.callTool({ name: 'life_model_revise', arguments: { requestId: 'protocol-revise-by-change', previousModelHash: revised.structuredContent.modelHash,
      change: { reason: 'Restate one process to test the change form.', upsert: { processes: [firstProcess] } } } });
    assert.equal(byChange.isError, undefined, JSON.stringify(byChange));
    assert.equal(byChange.structuredContent.revisedByChange, true);
    assert.deepEqual(byChange.structuredContent.change, { processes: { added: 0, replaced: 1, removed: 0 } });
    const bothForms = await client.callTool({ name: 'life_model_revise', arguments: { requestId: 'protocol-revise-both', previousModelHash: revised.structuredContent.modelHash,
      model: proposedModel, change: { reason: 'Both forms at once.', upsert: { processes: [firstProcess] } } } });
    assert.equal(bothForms.isError, true);
    assert.match(bothForms.content[0].text, /Send exactly one of model or change/);

    const narrativeGraph = {
      schema: 'life-sim-rust-narrative-graph/v1',
      id: 'protocol-graph-native-story',
      revision: {
        number: 0,
        reason: 'Exercise the complete graph-native MCP path.',
        provenance: ['official MCP protocol integration test'],
      },
      source: {
        kind: 'world',
        world_id: created.structuredContent.worldId,
        world_hash: refinedWorld.structuredContent.headHash,
      },
      roots: ['document'],
      nodes: [{
        id: 'document',
        node_type: 'test_story',
        role: 'document_root',
        epistemic_status: 'fictional_artifact',
        evidence_type: 'fictional_canon',
        provenance: ['official MCP protocol integration test'],
      }, {
        id: 'passage',
        node_type: 'paragraph',
        role: 'story_passage',
        text: 'The harbor held one exact state beneath the sentence.',
        epistemic_status: 'fictional_canon',
        evidence_type: 'fictional_canon',
        authority: { source: 'protocol-author', weight: 1 },
        render: 'include',
        training: 'include',
        provenance: ['official MCP protocol integration test', noEventLinkDeclaration('The harbor held one exact state beneath the sentence.', 'This protocol fixture models scalar state without Event records.', 'protocol-author')],
      }],
      edges: [{
        id: 'document-contains-passage',
        source: { kind: 'node', node_id: 'document' },
        target: { kind: 'node', node_id: 'passage' },
        family: 'structural',
        relation: 'contains',
        order: 0,
        provenance: ['official MCP protocol integration test'],
      }, {
        id: 'passage-grounded-in-process',
        source: { kind: 'node', node_id: 'passage' },
        target: { kind: 'anchor', anchor_kind: 'process', anchor_id: process.id },
        family: 'grounding',
        relation: 'grounded_in',
        access_scopes: ['world'],
        provenance: ['official MCP protocol integration test'],
      }],
    };
    const registeredNarrative = await client.callTool({
      name: 'life_narrative_register',
      arguments: {
        requestId: 'protocol-narrative-register',
        narrativeGraph,
      },
    });
    assert.equal(registeredNarrative.isError, undefined, JSON.stringify(registeredNarrative));
    const appendedNarrative = await client.callTool({
      name: 'life_narrative_batch',
      arguments: {
        requestId: 'protocol-narrative-one-node-batch',
        previousGraphHash: registeredNarrative.structuredContent.graphHash,
        narrativeBatch: {
          schema: 'life-sim-rust-narrative-batch/v1',
          previous_graph_hash: registeredNarrative.structuredContent.graphHash,
          reason: 'Add one connected passage without resending the graph.',
          provenance: ['official MCP protocol integration test'],
          add_nodes: [{
            id: 'passage-2',
            node_type: 'paragraph',
            role: 'story_passage',
            text: 'A second node arrived in one atomic, connected batch.',
            epistemic_status: 'fictional_canon',
            evidence_type: 'fictional_canon',
            authority: { source: 'protocol-author', weight: 1 },
            render: 'include',
            training: 'include',
            provenance: ['official MCP protocol integration test', noEventLinkDeclaration('A second node arrived in one atomic, connected batch.', 'This protocol fixture models scalar state without Event records.', 'protocol-author')],
          }],
          add_edges: [{
            id: 'document-contains-passage-2',
            source: { kind: 'node', node_id: 'document' },
            target: { kind: 'node', node_id: 'passage-2' },
            family: 'structural',
            relation: 'contains',
            order: 1,
            provenance: ['official MCP protocol integration test'],
          }],
        },
      },
    });
    assert.equal(appendedNarrative.isError, undefined, JSON.stringify(appendedNarrative));
    assert.equal(appendedNarrative.structuredContent.batch.added_node_count, 1);
    assert.equal(appendedNarrative.structuredContent.batch.added_edge_count, 1);
    const appendedGraphHash = appendedNarrative.structuredContent.graphHash;
    const narrativeView = await client.callTool({
      name: 'life_narrative_query',
      arguments: {
        graphHash: appendedGraphHash,
        mode: 'full',
        includeContent: true,
        accessScopes: ['world'],
      },
    });
    assert.equal(narrativeView.isError, undefined, JSON.stringify(narrativeView));
    assert.equal(narrativeView.structuredContent.returned_node_count, 3);
    assert.equal(narrativeView.structuredContent.returned_edge_count, 3);
    const renderedNarrative = await client.callTool({
      name: 'life_narrative_render',
      arguments: { graphHash: appendedGraphHash },
    });
    assert.equal(renderedNarrative.isError, undefined, JSON.stringify(renderedNarrative));
    assert.equal(
      renderedNarrative.structuredContent.text,
      'The harbor held one exact state beneath the sentence.\n\n' +
        'A second node arrived in one atomic, connected batch.',
    );
    const documentProjection = await client.callTool({ name: 'life_document_project', arguments: {
      graphHash: appendedGraphHash, rootId: renderedNarrative.structuredContent.roots[0], accessScopes: ['world'],
    } });
    assert.equal(documentProjection.isError, undefined, JSON.stringify(documentProjection));
    assert.equal(documentProjection.structuredContent.coordinate, 'utf8_byte');
    assert.equal(documentProjection.structuredContent.projectionHash, renderedNarrative.structuredContent.projection_hash);
    assert.equal(documentProjection.structuredContent.byteLength, Buffer.byteLength(renderedNarrative.structuredContent.text));
    // A successor can be sent as its change instead of the complete graph.
    const changed = await client.callTool({
      name: 'life_narrative_revise',
      arguments: {
        requestId: 'protocol-narrative-change',
        previousGraphHash: appendedGraphHash,
        accessScopes: ['world'],
        change: {
          revision: { number: 2, previous_graph_hash: appendedGraphHash, reason: 'Rewrite the second passage by its change.', provenance: ['official MCP protocol integration test'] },
          upsertNodes: [{
            id: 'passage-2', node_type: 'paragraph', role: 'story_passage', text: 'The second node, rewritten by its change.',
            epistemic_status: 'fictional_canon', evidence_type: 'fictional_canon', authority: { source: 'protocol-author', weight: 1 },
            render: 'include', training: 'include', provenance: ['official MCP protocol integration test', noEventLinkDeclaration('The second node, rewritten by its change.', 'This protocol fixture models scalar state without Event records.', 'protocol-author')],
          }],
        },
      },
    });
    assert.equal(changed.isError, undefined, JSON.stringify(changed));
    assert.equal(changed.structuredContent.revisedByDelta, true);
    const renderedChange = await client.callTool({ name: 'life_narrative_render', arguments: { graphHash: changed.structuredContent.graphHash } });
    assert.match(renderedChange.structuredContent.text, /rewritten by its change\.$/);
    const both = await client.callTool({ name: 'life_narrative_revise', arguments: { requestId: 'protocol-narrative-both', previousGraphHash: appendedGraphHash, narrativeGraph: {}, change: { revision: { number: 2, previous_graph_hash: appendedGraphHash, reason: 'r', provenance: ['p'] } } } });
    assert.equal(both.isError, true, 'narrativeGraph and change together are refused');
    const narrativeTraining = await client.callTool({
      name: 'life_narrative_training_export',
      arguments: {
        graphHash: appendedGraphHash,
        accessScopes: ['world'],
        includeLinkedValues: true,
        requireAcceptedHistory: true,
      },
    });
    assert.equal(narrativeTraining.isError, undefined, JSON.stringify(narrativeTraining));
    assert.equal(narrativeTraining.structuredContent.record_count, 2);
    assert.deepEqual(
      narrativeTraining.structuredContent.records[0].record.linked_values[process.id],
      refined.structuredContent.projection.state[process.id],
    );
    const editedNarrative = await client.callTool({
      name: 'life_narrative_edit',
      arguments: {
        requestId: 'protocol-narrative-reorder', graphHash: appendedGraphHash,
        accessScopes: ['world'], reason: 'Reorder existing passages through the generic editing tool.',
        operations: [{ kind: 'reorder', parentNodeId: 'document', nodeIds: ['passage-2', 'passage'] }],
      },
    });
    assert.equal(editedNarrative.isError, undefined, JSON.stringify(editedNarrative));
    const editedRender = await client.callTool({
      name: 'life_narrative_render', arguments: { graphHash: editedNarrative.structuredContent.graphHash },
    });
    assert.equal(editedRender.isError, undefined, JSON.stringify(editedRender));
    assert.equal(editedRender.structuredContent.text,
      'A second node arrived in one atomic, connected batch.\n\nThe harbor held one exact state beneath the sentence.');
    const originalRender = await client.callTool({
      name: 'life_narrative_render', arguments: { graphHash: appendedGraphHash },
    });
    assert.equal(originalRender.structuredContent.text, renderedNarrative.structuredContent.text);
  } finally {
    await client.close();
  }
});

test('approved observation fragment is separately rolled and committed by real Rust', async () => {
  const client = new Client({ name: 'life-observation-test-client', version: '0.1.0' });
  await client.connect(new StdioClientTransport({
    command: process.execPath,
    args: [serverPath],
    env: { ...process.env, MEANING_MODEL_SURFACE: 'full' },
  }));
  try {
    const baseModel = observedProtocolModel();
    const registered = await client.callTool({
      name: 'life_model_register',
      arguments: { requestId: 'observation-model-register', model: baseModel },
    });
    assert.equal(registered.isError, undefined, JSON.stringify(registered));
    const created = await client.callTool({
      name: 'life_world_create',
      arguments: {
        requestId: 'observation-world-create',
        modelHash: registered.structuredContent.modelHash,
      },
    });
    assert.equal(created.isError, undefined);

    const request = await client.callTool({
      name: 'life_estimation_request_create',
      arguments: {
        worldId: created.structuredContent.worldId,
        requestId: 'observation-estimation-request',
        operation: 'assimilate',
        intent: 'reality',
        evidenceCutoff: 1,
        coordinates: [{
          id: 'reading-at-one',
          processId: 'sensor.reading',
          targetTime: 1,
        }],
        accessScopes: ['world'],
        context: 'A normalized sensor reading is available at hour one.',
      },
    });
    assert.equal(request.isError, undefined);

    const submitted = await client.callTool({
      name: 'life_estimation_response_submit',
      arguments: {
        estimationRequestId: request.structuredContent.estimationRequestId,
        requestId: 'observation-estimation-submit',
        dispositions: [{
          coordinateId: 'reading-at-one',
          status: 'known',
          reason: 'The external sensor supplied this value.',
        }],
        provisionalClaims: [{
          coordinateId: 'reading-at-one',
          outputMode: 'observed',
          valueTime: 1,
          claim: {
            id: 'sensor-reading-hour-one',
            subject: 'sensor.reading',
            value: { kind: 'scalar', value: 0.8 },
            uncertainty: { kind: 'standard_deviation', value: 0.02 },
            evidence_type: 'observation',
            holder: 'sensor-operator',
            evidence_cutoff: 1,
            provenance: ['sensor-A'],
            authority: { source: 'sensor-A', weight: 0.95 },
            access_scopes: ['world'],
          },
        }],
      },
    });
    assert.equal(submitted.isError, undefined);
    assert.equal(submitted.structuredContent.modelProposalIncluded, false);
    assert.equal(submitted.structuredContent.rustValidated, false);
    assert.equal(submitted.structuredContent.rustValidationNotApplicable, true);
    assert.equal(submitted.structuredContent.proposedModelHash, undefined);
    const reviewed = await client.callTool({
      name: 'life_estimation_proposal_review',
      arguments: {
        proposalId: submitted.structuredContent.proposalId,
        requestId: 'observation-estimation-review',
        verdict: 'approved',
        rationale: 'The forward observation is typed and its provenance is explicit.',
      },
    });
    assert.equal(reviewed.isError, undefined);
    assert.equal(reviewed.structuredContent.modelProposalIncluded, false);
    assert.equal(reviewed.structuredContent.rustRevalidated, false);
    assert.equal(reviewed.structuredContent.rustRevalidationNotApplicable, true);
    assert.equal(reviewed.structuredContent.registrationNextStep, undefined);
    const plan = reviewed.structuredContent.observationMaterializationNextStep;
    assert.equal(plan.status, 'ready');
    assert.equal(plan.materializationPerformed, false);

    const rolled = await client.callTool({
      name: 'life_candidate_roll',
      arguments: {
        worldId: created.structuredContent.worldId,
        requestId: 'observation-candidate-roll',
        query: {
          ...plan.queryFragment,
          delta_time: 1,
          step_size: 0.5,
          seed: 'observation-protocol-test',
          roll_index: 0,
          precedence: 'balanced',
          path: { mode: 'full' },
        },
      },
    });
    assert.equal(rolled.isError, undefined);
    assert.equal(rolled.structuredContent.canonical, false);
    const accepted = await client.callTool({
      name: 'life_candidate_accept',
      arguments: {
        worldId: created.structuredContent.worldId,
        candidateId: rolled.structuredContent.candidateId,
        requestId: 'observation-candidate-accept',
        expectedParentHash: plan.acceptedHeadHash,
      },
    });
    assert.equal(accepted.isError, undefined);
    assert.equal(accepted.structuredContent.time, 1);

    const view = await client.callTool({
      name: 'life_view_query',
      arguments: {
        worldId: created.structuredContent.worldId,
        requestedObservables: ['sensor.reading'],
        accessScopes: ['world'],
        includePath: true,
      },
    });
    assert.equal(view.isError, undefined);
    assert.deepEqual(
      view.structuredContent.projection.state['sensor.reading'],
      { kind: 'scalar', value: 0.8 },
    );
    const claims = Object.values(view.structuredContent.projection.claims);
    assert.equal(claims.length, 1);
    assert.equal(claims[0].mode, 'observed');
    assert.equal(claims[0].value_time, 1);
    assert.equal(claims[0].evidence_cutoff, 1);
  } finally {
    await client.close();
  }
});

test('an engine refusal says what it expects: a first model needs a process', async (t) => {
  const client = new Client({ name: 'life-simulation-hint-client', version: '0.1.0' });
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [serverPath], env: { ...process.env, MEANING_MODEL_SURFACE: 'full' } }));
  t.after(() => client.close());
  const result = await client.callTool({ name: 'life_model_validate', arguments: { model: { schema: 'life-sim-rust-model/v1', id: 'empty', time_unit: 'hour',
    revision: { number: 0, reason: 'An empty first model.', provenance: ['hint test'] }, processes: [], decomposition: [], dependencies: [], laws: [], initial_claims: [] } } });
  assert.equal(result.isError, true);
  assert.match(result.content[0].text, /at least one process.*A first model can hold one for the story's clock or setting/su);
});
