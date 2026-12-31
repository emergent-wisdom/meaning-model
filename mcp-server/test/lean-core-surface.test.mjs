// Tests for the lean unified default surface (MEANING_MODEL_SURFACE=core),
// thin storytelling lens (MEANING_MODEL_ADDONS=storytelling on core), and opt-in add-ons / full surface.
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { takenFurther } from './helpers/taken-further.mjs';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { CORE_TOOL_NAMES, parseSurfaceMode } from '../src/addon-config.mjs';
import { coreInstructions, storytellingLensInstructions } from '../src/core-instructions.mjs';
import { fictionalAuthorModel } from './storytelling-author-model-fixture.mjs';
import { worldStagesFor } from './world-process-fixture.mjs';
import { recordWholeLife } from './whole-life-fixture.mjs';
import { answerAreas } from './areas-helper.mjs';
import { readEnginePackageVersion } from '../src/install-engine.mjs';
import { resolveEngineBinary } from '../src/rust-engine-process.mjs';
import { smokeEngine } from '../scripts/smoke-engine.mjs';

const SERVER = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'server.ts');

async function connect(t, envOverrides = {}) {
  const client = new Client({ name: 'lean-core-test', version: '1' });
  const env = { ...process.env, MEANING_MODEL_ADDONS: '', ...envOverrides };
  delete env.LIFE_SIM_STATE_FILE;
  if (!('MEANING_MODEL_SURFACE' in envOverrides)) delete env.MEANING_MODEL_SURFACE;
  if (!('MEANING_MODEL_INSTRUCTIONS' in envOverrides)) delete env.MEANING_MODEL_INSTRUCTIONS;
  delete env.MEANING_MODEL_SIMPLE;
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [SERVER], env, stderr: 'ignore' }));
  t.after(() => client.close());
  return client;
}

test('parseSurfaceMode defaults to core and rejects invalid modes', () => {
  assert.equal(parseSurfaceMode(), 'core');
  assert.equal(parseSurfaceMode(''), 'core');
  assert.equal(parseSurfaceMode('core'), 'core');
  assert.equal(parseSurfaceMode('full'), 'full');
  assert.throws(() => parseSurfaceMode('bloat'), /Unknown Meaning Model surface/u);
});

test('the native release check verifies the installed engine with its own status tool enabled', async () => {
  const root = fileURLToPath(new URL('../../', import.meta.url));
  await smokeEngine(resolveEngineBinary(), await readEnginePackageVersion(root), root);
});

test('default server startup exposes only the lean unified core with concise instructions', async (t) => {
  const client = await connect(t);
  const { tools } = await client.listTools();
  const names = new Set(tools.map((tool) => tool.name));
  assert.equal(tools.length, CORE_TOOL_NAMES.size, `expected ${CORE_TOOL_NAMES.size} core tools, got ${tools.length}: ${[...names].join(', ')}`);
  for (const expected of CORE_TOOL_NAMES) assert.ok(names.has(expected), `missing core tool ${expected}`);
  assert.ok(!tools.some((tool) => tool.name.startsWith('life_story_')), 'no storytelling pipeline bloat by default');
  assert.ok(!tools.some((tool) => tool.name.startsWith('life_candidate_')), 'no legacy candidate roll bloat by default');
  assert.ok(!tools.some((tool) => tool.name.startsWith('life_lens_')), 'lenses are opt-in');
  assert.ok(!tools.some((tool) => tool.name.startsWith('life_memory_')), 'memory tools are opt-in');

  const totalDescChars = tools.reduce((sum, tool) => sum + tool.description.length, 0);
  const maxDescChars = Math.max(...tools.map((tool) => tool.description.length));
  // The descriptions are where an agent whose tools load on demand learns what a tool can do, so the lookup forms of
  // life_model_inspect are named there (about 300 characters over the earlier 6,000).
  assert.ok(totalDescChars < 6_400, `core tool descriptions stay compact (${totalDescChars} chars)`);
  assert.ok(maxDescChars <= 600, `each core tool description stays concise (max ${maxDescChars} chars)`);

  const instructions = client.getInstructions();
  assert.equal(instructions, coreInstructions);
  assert.ok(instructions.length < 4_700, `core instructions stay concise (${instructions.length} chars)`);
  // The purpose comes first, in every mode: exploration, in which the world is created by guessing and inventing.
  assert.ok(instructions.startsWith('# Meaning Model + Understanding Graph\n\n**The purpose is exploration, in every mode.** You are an explorer, and the Meaning Model is your mind. You create the world by guessing and inventing: it exists as far as you have guessed it,'), 'the purpose is the first thing an agent reads');
  assert.ok(instructions.slice(0, 2_048).includes('Explore by dividing: a process that is one number, such as the likelihood of a revolution or of a breakthrough, is a place nobody has visited.'), 'dividing a coarse process is given as the way to explore, inside first 2,048 chars');
  assert.ok(instructions.slice(0, 2_048).includes('life-sim://server/instructions'), 'instructions URI sits inside first 2,048 chars');
  assert.ok(instructions.slice(0, 2_048).includes('life-sim://guide/process-breakdown'), 'decomposition depth reference sits inside first 2,048 chars');
  assert.ok(instructions.slice(0, 2_048).includes('life_carve_record'), 'decomposition and its tool sit inside first 2,048 chars');
  assert.ok(instructions.slice(0, 2_048).includes('Where you do not know, guess: a guess you never make leaves a gap nothing can use.'), 'the encouragement to guess sits inside first 2,048 chars');
  for (const principle of ["Simulate, don't pre-script", 'Let numbers and chance surprise you', 'Read the moment before acting', 'Propagate revisions']) {
    assert.ok(instructions.slice(0, 2_048).includes(`**${principle}:**`), `"${principle}" sits inside first 2,048 chars in every mode`);
  }
  assert.ok(instructions.includes('## Ways to expand a world'), 'the expansion tips follow, past the cut');
  assert.doesNotMatch(instructions, /Active here/u, 'no add-on section follows, so none is announced');
  assert.doesNotMatch(instructions, /start-here/u, 'the default opening sends no one to a guide written for the full surface');
  assert.ok(instructions.slice(0, 2_048).includes('accessScopes'), 'shared graphHash & accessScopes handoff sits inside first 2,048 chars');
  assert.ok(instructions.includes('Embedded Understanding Graph'), 'embedded Understanding Graph is core guidance');

  // Per-tool full guides remain readable via life_modeling_read on core!
  const questions = tools.find((tool) => tool.name === 'life_model_questions');
  assert.match(questions.description, /revisit.*explore.*focus\.processId.*focus\.conceptId.*focus\.cutId/u);
  assert.match(questions.description, /followThrough/u);
  assert.match(instructions, /followThrough.*dated history.*test/u);
  const ugTool = tools.find((tool) => tool.name === 'life_understanding_record');
  assert.ok(ugTool.description.includes('life-sim://guide/construction-record'), 'core description points to full guide URI');
  const ugGuide = await client.callTool({ name: 'life_modeling_read', arguments: { uri: 'life-sim://guide/construction-record' } });
  assert.ok(!ugGuide.isError, `reading construction-record guide failed: ${JSON.stringify(ugGuide.content)}`);
  assert.ok(ugGuide.structuredContent.text.length > 2_048, 'full construction-record guide text is preserved on core');
  const valGuide = await client.callTool({ name: 'life_modeling_read', arguments: { uri: 'life-sim://tool/life_values_record' } });
  assert.ok(!valGuide.isError, `reading life_values_record guide failed: ${JSON.stringify(valGuide.content)}`);
  assert.ok(valGuide.structuredContent.text.includes('life_values_record'));

  // Surface-aware prompts on core reference only active tools (no hidden life_modeling_context / life_world_model_build).
  const startPrompt = await client.getPrompt({ name: 'life_modeling_start', arguments: { purpose: 'observation', sessionMode: 'continuation' } });
  const startText = startPrompt.messages[0].content.text;
  assert.ok(!startText.includes('life_modeling_context'), 'core life_modeling_start does not direct to hidden life_modeling_context');
  assert.ok(!startText.includes('life_construction_replay'), 'core continuation prompt uses life_understanding_read instead of hidden replay');
  assert.ok(startText.includes('life_understanding_read'));

  const generalPrompt = await client.getPrompt({ name: 'life_general_modeling_start', arguments: { brief: 'Model Ethereum decentralization' } });
  const generalText = generalPrompt.messages[0].content.text;
  assert.ok(!generalText.includes('life_world_model_build'), 'core general prompt does not direct to hidden life_world_model_build');
  assert.ok(!generalText.includes('life_process_estimate'), 'core general prompt does not direct to hidden life_process_estimate');
  assert.ok(generalText.includes('life_carve_record') && generalText.includes('life_values_record'));
});

test('a guide says which of the tools it names this server runs without, and nothing where it has them all', async (t) => {
  const guide = async (env) => (await (await connect(t, env)).readResource({ uri: 'life-sim://guide/construction-record' })).contents[0].text;
  const [, line, ...whole] = (await guide({})).split('\n\n');
  assert.match(line, /^Not on this server, though named below: .*life_review_record.*\(add-on construction-archive\)/u);
  assert.match(line, /inspiredBy in life_passage_write.*life_understanding_read with mode "reenter"/u);
  const [, ...there] = (await guide({ MEANING_MODEL_ADDONS: 'construction-archive' })).split('\n\n');
  assert.deepEqual(there, whole, 'the rest is the same text');
});

test('a starting prompt names tools the server has, or says first which of them it runs without', async (t) => {
  const start = async (MEANING_MODEL_ADDONS) => {
    const client = await connect(t, { MEANING_MODEL_ADDONS });
    const have = new Set([...(await client.listTools()).tools, ...(await client.listPrompts()).prompts].map(({ name }) => name));
    const prompt = async (name, args = {}) => { const { text } = (await client.getPrompt({ name, arguments: args })).messages[0].content;
      return { text, absent: [...new Set(text.match(/\blife_[a-z_]+[a-z]\b/gu) ?? [])].filter((tool) => !have.has(tool)) }; };
    return { have, prompt };
  };
  // Estimation alone: the core workflow, and the add-on's own tools with what they ask for.
  const estimation = await start('estimation');
  for (const sessionMode of ['first_use', 'continuation']) {
    const { text, absent } = await estimation.prompt('life_general_modeling_start', { sessionMode });
    assert.deepEqual(absent, [], sessionMode);
    for (const words of ['life_carve_record', 'life_world_model_build', 'contextReview', 'life_process_estimate', 'life_process_estimation_record', 'No external estimator is configured']) assert.ok(text.includes(words), words);
  }
  // Two long texts are the same on every surface: one line at the head says what is missing here.
  const pipeline = await start('storytelling-pipeline,alien');
  for (const name of ['life_story_scene_start', 'life_alien_start']) {
    const { text, absent } = await pipeline.prompt(name);
    const [head] = text.split('\n\n');
    assert.match(head, /^Not on this server, though named below: .*\(add-on construction-archive\)\./u, name);
    assert.deepEqual(absent.filter((tool) => !head.includes(tool)), [], name);
    for (const tool of head.split('To take up')[1].match(/\blife_[a-z_]+[a-z]\b/gu)) assert.ok(pipeline.have.has(tool), `${name} sends the reader to ${tool}`);
  }
  // With the archive every named tool is there, and nothing is said about it.
  const archive = await start('estimation,storytelling-pipeline,alien,construction-archive');
  for (const name of ['life_general_modeling_start', 'life_story_scene_start', 'life_alien_start']) {
    const { text, absent } = await archive.prompt(name);
    assert.deepEqual(absent, [], name); assert.doesNotMatch(text, /Not on this server/u, name);
  }
});

test('MEANING_MODEL_ADDONS=storytelling on core adds thin lens only, with zero life_story_* tools and no pre-outline route gate on life_passage_write', async (t) => {
  const client = await connect(t, { MEANING_MODEL_ADDONS: 'storytelling' });
  const { tools } = await client.listTools();
  assert.equal(tools.length, CORE_TOOL_NAMES.size, 'thin storytelling lens adds zero pipeline tools');
  assert.ok(!tools.some((tool) => tool.name.startsWith('life_story_')));
  const instructions = client.getInstructions();
  assert.match(instructions, /Storytelling Lens/u);
  assert.match(instructions, /In a story the outcome is the ending: do not settle the ending before the simulation runs\./u);
  assert.match(instructions, /Do not settle the outcome before the model runs/u, 'the general form of it is in the core text');
  assert.ok(instructions.length < 6_000, `core + storytelling lens stays compact (${instructions.length} chars)`);

  // Verify life_passage_write works immediately without documentAuthor or documentRoute gates!
  const regRes = await client.callTool({
    name: 'life_model_register',
    arguments: {
      requestId: 'st-reg',
      model: {
        schema: 'life-sim-rust-model/v1',
        id: 'harbor-story',
        time_unit: 'year',
        revision: { number: 0, previous_model_hash: null, reason: 'seed', provenance: ['test'] },
        processes: [{
          id: 'harbor.debt',
          value_type: { kind: 'scalar', bounds: { minimum: 0, maximum: 100 } },
          initial_value: { kind: 'scalar', value: 40 },
          unit: 'pounds',
          provenance: ['test'],
          support: ['seed'],
        }],
        decomposition: [],
        dependencies: [],
        laws: [],
        initial_claims: [],
        meaning_model: {
          schema: 'life-sim-rust-meaning-model/v1',
          events: [{
            id: 'ev.ledger',
            boundary: 'The factor checks the winter ledger',
            description: 'Debts exceed expected herring tonnage.',
            interval: { start: 1846, end: 1846.1 },
            process_ids: ['harbor.debt'],
            provenance: ['test'],
          }],
        },
      },
    },
  });
  assert.ok(!regRes.isError, `life_model_register failed: ${JSON.stringify(regRes.content)}`);
  const reg = regRes.structuredContent;
  // The one thing a first chapter waits for here is the review of areas (areas.mjs): each area looked at and answered.
  const called = async (name, args) => {
    const result = await client.callTool({ name, arguments: args });
    assert.ok(!result.isError, `${name}: ${JSON.stringify(result.content).slice(0, 600)}`);
    return result.structuredContent;
  };
  const reviewed = await answerAreas(called, { modelHash: reg.modelHash });

  const written = await client.callTool({
    name: 'life_passage_write',
    arguments: {
      requestId: 'st-write-1',
      modelHash: reviewed.modelHash,
      holder: 'writer',
      document: { id: 'doc.harbor', title: 'Winter Ledger', evidence: 'fictional_canon' },
      part: { id: 'ch.1', title: 'Chapter 1', kind: 'chapter' },
      passages: [{
        id: 'ch.1.p1',
        text: 'The factor laid his thumb on the column of salt debts and did not look up.',
        tells: ['ev.ledger'],
        processes: ['harbor.debt'],
      }],
    },
  });
  assert.ok(!written.isError, `life_passage_write succeeded without author/route gate: ${JSON.stringify(written.content)}`);
  assert.ok(written.structuredContent.graphHash);

  // life_saved_work_list on core emits callable life_understanding_read reenter action (never hidden life_construction_replay).
  const saved = await client.callTool({ name: 'life_saved_work_list', arguments: { accessScopes: ['author'] } });
  assert.ok(!saved.isError);
  assert.equal(saved.structuredContent.heads.length, 1);
  assert.equal(saved.structuredContent.heads[0].replay, undefined);
  assert.equal(saved.structuredContent.heads[0].reenter.tool, 'life_understanding_read');
  assert.equal(saved.structuredContent.heads[0].modelQuestions.tool, 'life_model_questions');
  assert.ok(!saved.structuredContent.nextStep.includes('life_construction_replay'));
  assert.ok(!saved.structuredContent.nextStep.includes('life_model_outline'));
});

test('whatever add-on sections follow, the first 2,048 characters name them and still hold what every mode needs first', async (t) => {
  const sections = { storytelling: 'Storytelling Lens', author: 'Required Author Mode', route: 'Planned Route Mode', revision: 'Revision Pass' };
  for (const addons of [['storytelling'], ['author'], ['route'], ['storytelling', 'author'], ['storytelling', 'route'], ['author', 'route'], ['storytelling', 'author', 'route'],
    ['revision'], ['storytelling', 'author', 'revision'], ['storytelling', 'author', 'route', 'revision']]) {
    const client = await connect(t, { MEANING_MODEL_ADDONS: addons.join(',') });
    const instructions = client.getInstructions();
    const head = instructions.slice(0, 2_048);
    const label = addons.join(',');
    // The line that names the sections is exact, so a client that cuts the text still learns which ones exist.
    assert.ok(head.includes(`**Active here: ${addons.map((addon) => sections[addon]).join(', ')}** (the last sections here; if cut off, read \`life-sim://server/instructions\`).`), `${label}: the active sections are named inside the cut`);
    for (const [addon, name] of Object.entries(sections)) {
      assert.equal(instructions.includes(`## ${name}`), addons.includes(addon), `${label}: section ${name}`);
      if (addons.includes(addon)) assert.ok(instructions.indexOf(`## ${name}`) > 2_048, `${label}: ${name} itself lies past the cut, which is why it is announced`);
    }
    // Purpose, guessing, dividing, and each of the four principles whole, to its last word.
    for (const needed of ['**The purpose is exploration, in every mode.**', 'You create the world by guessing and inventing', 'life-sim://server/instructions', 'guessed with a tag and band',
      'Where you do not know, guess: a guess you never make leaves a gap nothing can use.', 'Explore by dividing', '`life_carve_record`, or `life_values_record` with a parent', 'gives the method and the least depth.',
      "**Simulate, don't pre-script:**", 'Do not settle the outcome before the model runs.', '**Let numbers and chance surprise you:**', 'bend your first plan.',
      '**Read the moment before acting:**', '`moment: true` (and `graphHash`).', '**Propagate revisions:**', 'revise the thoughts and text it names.']) {
      assert.ok(head.includes(needed), `${label}: "${needed}" sits inside the first 2,048 characters`);
    }
    // The paragraph on one graph follows; with an add-on on it begins past the cut, and the tools keep one graph either way.
    assert.ok(instructions.includes('Reuse one `graphHash` and the same `accessScopes`'), `${label}: the one-graph paragraph is in the text`);
    // The whole text is what the instructions resource returns, so the pointer leads somewhere.
    const whole = await client.callTool({ name: 'life_modeling_read', arguments: { uri: 'life-sim://server/instructions' } });
    assert.equal(whole.structuredContent.text, instructions, `${label}: the resource holds the whole text`);
  }
  // The storytelling section keeps what only a story has; the four principles are the core text's, for every mode.
  assert.match(storytellingLensInstructions, /Model inner life and speech/u);
  assert.match(storytellingLensInstructions, /revisit.*thought/u);
  assert.match(storytellingLensInstructions, /inspiredBy/u);
  assert.match(storytellingLensInstructions, /realizes/u);
  assert.match(coreInstructions, /already bound/u);
  assert.match(coreInstructions, /bodyQuote/u);
  assert.match(storytellingLensInstructions, /Write plain, concrete prose/u);
  assert.match(storytellingLensInstructions, /The text itself never mentions this model, its processes or these tools: a reader meets what the model holds only as what happens\./u);
  assert.doesNotMatch(storytellingLensInstructions, /Propagate revisions|Let numbers and chance|life_revision_check|life_direction_draw/u);
});

test('composable author and route modes work independently and together on core without pulling in the 19-tool pipeline', async (t) => {
  const storyModel = {
    schema: 'life-sim-rust-model/v1',
    id: 'harbor-composable',
    time_unit: 'year',
    revision: { number: 0, previous_model_hash: null, reason: 'seed', provenance: ['test'] },
    processes: [{
      id: 'harbor.debt',
      value_type: { kind: 'scalar', bounds: { minimum: 0, maximum: 100 } },
      initial_value: { kind: 'scalar', value: 40 },
      unit: 'pounds',
      provenance: ['test'],
      support: ['seed'],
    }],
    decomposition: [],
    dependencies: [],
    laws: [],
    initial_claims: [],
    meaning_model: {
      schema: 'life-sim-rust-meaning-model/v1',
      referents: [{ id: 'author', boundary: 'The modeled author.', continuity_criterion: 'One person.', provenance: ['test'] }],
      events: [{
        id: 'ev.ledger',
        boundary: 'The factor checks the winter ledger',
        description: 'Debts exceed expected herring tonnage.',
        interval: { start: 1846, end: 1846.1 },
        process_ids: ['harbor.debt'],
        provenance: ['test'],
      }],
    },
  };

  // 1. storytelling,author -> author gate ON, route gate OFF, only 2 extra tools, zero life_story_* prompts!
  const authorClient = await connect(t, { MEANING_MODEL_ADDONS: 'storytelling,author' });
  const authorTools = (await authorClient.listTools()).tools.map((tool) => tool.name);
  assert.equal(authorTools.length, CORE_TOOL_NAMES.size + 2);
  assert.ok(authorTools.includes('life_story_author_record'));
  assert.ok(authorTools.includes('life_story_world_record'));
  assert.ok(!authorTools.includes('life_story_scene_prepare'));
  const authorPrompts = (await authorClient.listPrompts()).prompts.map((p) => p.name);
  assert.ok(!authorPrompts.some((name) => name.startsWith('life_story_')), 'author mode adds no pipeline prompts');
  assert.match(authorClient.getInstructions(), /Required Author Mode/u);
  assert.doesNotMatch(authorClient.getInstructions(), /Planned Route Mode/u);

  const aReg = (await authorClient.callTool({ name: 'life_model_register', arguments: { requestId: 'a-reg', model: storyModel } })).structuredContent;
  const aStarted = (await authorClient.callTool({
    name: 'life_passage_write',
    arguments: { requestId: 'a-start', modelHash: aReg.modelHash, holder: 'writer', document: { id: 'doc.a', title: 'Author Book', evidence: 'fictional_canon' }, passages: [] },
  })).structuredContent;
  assert.ok(aStarted.author && !aStarted.route, 'author mode announces missing author and no route gate');
  const aBlocked = await authorClient.callTool({
    name: 'life_passage_write',
    arguments: {
      requestId: 'a-blocked', graphHash: aStarted.graphHash, accessScopes: ['author'], holder: 'writer',
      part: { id: 'ch.1', title: 'Ch 1', kind: 'chapter' },
      passages: [{ id: 'ch.1.p1', text: 'The factor opened the ledger.', tells: ['ev.ledger'] }],
    },
  });
  assert.equal(aBlocked.isError, true, 'passage write blocked until author_reader is recorded');

  const aVoice = (await authorClient.callTool({
    name: 'life_story_author_record',
    arguments: {
      graphHash: aStarted.graphHash, requestId: 'a-voice', nodeId: 'w.voice', storyRootId: 'doc.a', authorId: 'writer',
      accessScopes: ['author'], kind: 'author_model', text: 'Author voice.', data: { ...fictionalAuthorModel(), modeledAuthorId: 'author' },
    },
  })).structuredContent;
  const [authorReader] = worldStagesFor({ routeEventId: 'ev.ledger', authorModelNodeId: 'w.voice', lifeModelHash: aReg.modelHash, authorPersonId: 'author' });
  const aWorld = (await authorClient.callTool({
    name: 'life_story_world_record',
    arguments: {
      graphHash: aVoice.graphHash, requestId: 'a-ar', nodeId: 'w.author', storyRootId: 'doc.a', authorId: 'writer',
      accessScopes: ['author'], summary: 'Author and reader stage.', world: authorReader,
    },
  })).structuredContent;
  // A recorded author who is a name and nothing more is not yet a life: the text still waits, and says what the life
  // lacks, where it is and what to do.
  const passage = (requestId, graphHash) => authorClient.callTool({
    name: 'life_passage_write',
    arguments: {
      requestId, graphHash, accessScopes: ['author'], holder: 'writer',
      part: { id: 'ch.1', title: 'Ch 1', kind: 'chapter' },
      passages: [{ id: 'ch.1.p1', text: 'The factor opened the ledger.', tells: ['ev.ledger'] }],
    },
  });
  const aThin = await passage('a-thin', aWorld.graphHash);
  assert.equal(aThin.isError, true, 'passage write waits while the recorded author is not a whole life');
  assert.match(aThin.content[0].text, /The station archivist is recorded as the author of doc\.a, but their life is not yet a whole life, so no text is written yet: no body, kin, partnership, work, place, means, knowledge, standing, meaning; no process of their own; no Cuts for /u);
  assert.match(aThin.content[0].text, new RegExp(`Deepen it in the author's own life model \\(${aReg.modelHash}\\) with life_values_record, life_events_record and life_series_record, record the author_reader stage again with the new lifeModelHash \\(life_story_world_record\\), then send the passages again\\.`, 'u'));

  // What the refusal asks for, done with the tools it names: a whole life, the voice of that life, and the author
  // recorded again with the model that now holds it.
  const did = async (name, args) => {
    const result = await authorClient.callTool({ name, arguments: args });
    assert.ok(!result.isError, `${name} ${args.requestId}: ${JSON.stringify(result.content).slice(0, 900)}`);
    return result.structuredContent;
  };
  // A first chapter also waits for the model to be taken further (checklist-hold.mjs): a whole opened with its parts.
  const aFurther = await did('life_values_record', takenFurther(aReg.modelHash, 'household', { under: 'harbor.debt', times: [1846, 1848], requestId: 'a-further' }));
  const { personId: signe, modelHash: life } = await recordWholeLife(did, { previousModelHash: aFurther.modelHash, prefix: 'a-life' });
  const aVoiceAgain = await did('life_story_author_record', { graphHash: aWorld.graphHash, requestId: 'a-voice-2', nodeId: 'w.voice.2', storyRootId: 'doc.a', authorId: 'writer',
    accessScopes: ['author'], kind: 'author_model', text: 'Author voice.', data: { ...fictionalAuthorModel(), modeledAuthorId: signe } });
  const [wholeAuthor] = worldStagesFor({ routeEventId: 'ev.ledger', authorModelNodeId: 'w.voice.2', lifeModelHash: life, authorPersonId: signe });
  const aWorldAgain = await did('life_story_world_record', { graphHash: aVoiceAgain.graphHash, requestId: 'a-ar-2', nodeId: 'w.author.2', storyRootId: 'doc.a', authorId: 'writer',
    accessScopes: ['author'], summary: 'The author as a whole life.', world: wholeAuthor });
  // The reply that records the author says what each stretch of the text will wait for from them.
  assert.match(aWorldAgain.nextStep, / Each stretch of the text \(2,000 words, whatever parts the text has\), the first included, waits for a thought of the author's that it draws on: what the author, with the life they have had, thinks about what it tells, recorded as a note about a record of their life \(life_understanding_record\) and named in inspiredBy of the passage it shapes\.$/u);
  // The first passages wait for that thought (author-thought.mjs), and the refusal says how it is recorded; here the author
  // lives in the story's own model, so a record of theirs there ties the note as well.
  const aReviewed = await answerAreas(did, { modelHash: life, graph: { graphHash: aWorldAgain.graphHash, accessScopes: ['author'] }, tag: 'a1' });
  const aNoThought = await passage('a-no-thought', aReviewed.graphHash);
  assert.equal(aNoThought.isError, true, 'the first passages wait for a thought of the author\'s');
  assert.match(aNoThought.content[0].text, /^The first passages of a text wait for a thought of the author's: none of these passages draws on \(inspiredBy\) a note that is tied to The station archivist's life and that no earlier passage has drawn on\. .*or, since they are a person of this model, a record of theirs here \(\{record: "process:<id>"\}, \{record: "event:<id>"\} or \{record: "cut:<id>"\}: a process of theirs, an Event of their life or one they take part in, or a Cut read on such an Event\), and about what the passages tell; then name the note in inspiredBy of the passage it shapes\. The thought shapes what the text notices, chooses and leaves unsaid: the text itself need not speak of the author\. Then send the passages again\.$/u);
  const aThought = await did('life_understanding_record', { graphHash: aReviewed.graphHash, requestId: 'a-thought', accessScopes: ['author'], holder: 'writer',
    notes: [{ nodeId: 'note.archivist.ledger', kind: 'interpretation', text: 'Dismissed over a ledger herself, she would open on the factor\'s hands and not on the sum.',
      about: [{ record: 'event:event.a-life.dismissed', modelHash: life, relation: 'shaped_by', why: 'Her own dismissal is what she sees in his.' }, { record: 'event:ev.ledger' }] }] });
  // With a thought in the graph, the writer's own thinking is an area of the review too.
  const aThinking = await answerAreas(did, { modelHash: aReviewed.modelHash, graph: { graphHash: aThought.graphHash, accessScopes: ['author'] }, tag: 'a2' });
  const aPassed = await authorClient.callTool({ name: 'life_passage_write', arguments: { requestId: 'a-pass', graphHash: aThinking.graphHash, accessScopes: ['author'], holder: 'writer',
    part: { id: 'ch.1', title: 'Ch 1', kind: 'chapter' }, passages: [{ id: 'ch.1.p1', text: 'The factor opened the ledger.', tells: ['ev.ledger'], inspiredBy: ['note.archivist.ledger'] }] } });
  assert.ok(!aPassed.isError, `author mode allows prose without route once the recorded author is a whole life: ${JSON.stringify(aPassed.content)}`);
  assert.match(aPassed.structuredContent.world[0], new RegExp(`^author The station archivist \\(person\\.signe-holm\\): .*; their life has \\d+ open questions? \\(life_model_questions, modelHash ${life}\\)$`, 'u'));

  // 2. storytelling,route -> route gate ON, author gate OFF, only 1 extra tool (life_story_world_record)!
  const routeClient = await connect(t, { MEANING_MODEL_ADDONS: 'storytelling,route' });
  const routeTools = (await routeClient.listTools()).tools.map((tool) => tool.name);
  assert.equal(routeTools.length, CORE_TOOL_NAMES.size + 1);
  assert.ok(routeTools.includes('life_story_world_record'));
  assert.ok(!routeTools.includes('life_story_author_record'));
  assert.match(routeClient.getInstructions(), /Planned Route Mode/u);
  assert.doesNotMatch(routeClient.getInstructions(), /Required Author Mode/u);

  const rReg = (await routeClient.callTool({ name: 'life_model_register', arguments: { requestId: 'r-reg', model: storyModel } })).structuredContent;
  const rStarted = (await routeClient.callTool({
    name: 'life_passage_write',
    arguments: { requestId: 'r-start', modelHash: rReg.modelHash, holder: 'writer', document: { id: 'doc.r', title: 'Routed Book', evidence: 'fictional_canon' }, passages: [] },
  })).structuredContent;
  assert.ok(rStarted.route && !rStarted.author, 'route mode announces missing route and no author gate');
  const rBlocked = await routeClient.callTool({
    name: 'life_passage_write',
    arguments: {
      requestId: 'r-blocked', graphHash: rStarted.graphHash, accessScopes: ['author'], holder: 'writer',
      part: { id: 'ch.1', title: 'Ch 1', kind: 'chapter' },
      passages: [{ id: 'ch.1.p1', text: 'The factor opened the ledger.', tells: ['ev.ledger'] }],
    },
  });
  assert.equal(rBlocked.isError, true, 'passage write blocked until route is recorded');
  const rRoute = (await routeClient.callTool({
    name: 'life_story_world_record',
    arguments: {
      graphHash: rStarted.graphHash, requestId: 'r-route', nodeId: 'w.route', storyRootId: 'doc.r', authorId: 'writer',
      accessScopes: ['author'], summary: 'Initial revisable route.',
      world: {
        stage: 'route',
        parts: [{ id: 'part.1', title: 'Winter Ledger', eventIds: ['ev.ledger'], focal: 'Factor', change: 'The deficit forces a winter call.', ends: 'Ledger closed.' }],
        renderedOrder: 'Chronological opening.',
        whyNotJumps: 'Seed model has no jumps yet.',
        risks: [{ risk: 'Opening reads too dry.', repair: 'Anchor in concrete salt debts.' }],
      },
    },
  })).structuredContent;
  const rFurther = await routeClient.callTool({ name: 'life_values_record', arguments: takenFurther(rReg.modelHash, 'household', { under: 'harbor.debt', times: [1846, 1848], requestId: 'r-further' }) });
  assert.ok(!rFurther.isError, `the model is taken further before the first chapter: ${JSON.stringify(rFurther.content).slice(0, 600)}`);
  // In a story a first chapter waits for the review of areas as well (areas.mjs): each area looked at and answered.
  const rCalled = async (name, args) => {
    const result = await routeClient.callTool({ name, arguments: args });
    assert.ok(!result.isError, `${name}: ${JSON.stringify(result.content).slice(0, 600)}`);
    return result.structuredContent;
  };
  await answerAreas(rCalled, { modelHash: rFurther.structuredContent.modelHash, tag: 'route' });
  const rPassed = await routeClient.callTool({
    name: 'life_passage_write',
    arguments: {
      requestId: 'r-pass', graphHash: rRoute.graphHash, accessScopes: ['author'], holder: 'writer',
      part: { id: 'ch.1', title: 'Ch 1', kind: 'chapter' },
      passages: [{ id: 'ch.1.p1', text: 'The factor opened the ledger.', tells: ['ev.ledger'] }],
    },
  });
  assert.ok(!rPassed.isError, `route mode allows prose without author once route is recorded: ${JSON.stringify(rPassed.content)}`);
});

test('opt-in add-ons and MEANING_MODEL_SURFACE=full expand the surface cleanly', async (t) => {
  const withAddons = await connect(t, { MEANING_MODEL_ADDONS: 'lenses,memory,storytelling-pipeline' });
  const addonNames = (await withAddons.listTools()).tools.map((tool) => tool.name);
  assert.ok(addonNames.some((name) => name.startsWith('life_lens_')));
  assert.ok(addonNames.some((name) => name.startsWith('life_memory_')));
  assert.ok(addonNames.some((name) => name.startsWith('life_story_')));
  assert.ok(addonNames.includes('life_narrative_query'), 'storytelling-pipeline includes deepening helper tools on core');
  assert.ok(addonNames.includes('life_document_project'));
  assert.ok(addonNames.includes('life_model_outline'));

  const full = await connect(t, { MEANING_MODEL_SURFACE: 'full', MEANING_MODEL_ADDONS: 'storytelling' });
  const fullNames = (await full.listTools()).tools.map((tool) => tool.name);
  assert.ok(fullNames.length > 95, `full surface exposes legacy tools (${fullNames.length})`);
  assert.ok(fullNames.includes('life_world_create'));
  assert.ok(fullNames.includes('life_story_scene_prepare'));

  // External user add-on modules also register cleanly on the lean default core surface.
  const dir = await mkdtemp(join(tmpdir(), 'lean-core-ext-addon-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const mod = join(dir, 'custom-tool.mjs');
  await writeFile(mod, 'export function register(server, _service, { toolResult, z }) {\n'
    + '  server.registerTool("life_custom_ping", { description: "Ping.", inputSchema: z.object({ msg: z.string() }) },\n'
    + '    async ({ msg }) => toolResult({ pong: msg }));\n'
    + '}\n');
  const withExt = await connect(t, { MEANING_MODEL_ADDONS: `storytelling,${mod}` });
  const extNames = (await withExt.listTools()).tools.map((tool) => tool.name);
  assert.equal(extNames.length, CORE_TOOL_NAMES.size + 1);
  assert.ok(extNames.includes('life_custom_ping'));
  const ping = await withExt.callTool({ name: 'life_custom_ping', arguments: { msg: 'ok' } });
  assert.equal(ping.structuredContent.pong, 'ok');
});
