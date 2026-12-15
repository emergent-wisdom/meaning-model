import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import {
  buildModelingContext,
  buildModelingPrompt,
  expandTexInputs,
  conceptualReview,
  listModelingResources,
  modelingFreedom,
  modelingPurposes,
  modelingSessionModes,
  modelingTheoryUris,
  readingMode,
  readModelingResource,
  readModelingResourcePage,
  servedText,
  starterSelection,
} from '../src/modeling-guidance.mjs';
import { constructionRecordInstructions } from '../src/construction-principles.mjs';
import { controlledReadbackInstructions } from '../src/readback-guidance.mjs';
import { humanAuthorFeedbackInstructions, memoryWorkflowInstructions, methodCoreInstructions, purposeMethod } from '../src/workflow-guidance.mjs';

test('workflow entries distinguish MCP prompts from tools and provide a tool-only reading route', async () => {
  for (const purpose of ['creative_story', 'source_reconstruction', 'observation']) {
    const context = await buildModelingContext({ purpose, sessionMode: 'first_use' });
    assert.equal(context.workflowEntry.entryType, 'prompt');
    assert.match(context.workflowEntryInstructions, /MCP prompts\/get; it is a prompt, not a callable tool/u);
    assert.ok(context.workflowEntryInstructions.includes(context.workflowEntry.guideUri));
    assert.ok((await readModelingResourcePage({ uri: context.workflowEntry.guideUri })).text.length > 0,
      'a client with tools only can read the workflow guide');
  }
  for (const purpose of ['agent_memory', 'human_author_feedback']) {
    const context = await buildModelingContext({ purpose, sessionMode: 'first_use' });
    assert.equal(context.workflowEntry.entryType, 'tool');
    assert.ok(context.workflowEntryInstructions.startsWith(`Call the ${context.workflowEntry.entry} tool`));
  }
});

test('memory and human feedback route through the same construction method with distinct authority', async () => {
  for (const [purpose, workflow, uri, instructions] of [
    ['agent_memory', 'memory', 'life-sim://guide/memory', memoryWorkflowInstructions],
    ['user_memory', 'memory', 'life-sim://guide/memory', memoryWorkflowInstructions],
    ['human_author_feedback', 'human_author_feedback', 'life-sim://guide/human-author-feedback', humanAuthorFeedbackInstructions],
  ]) {
    const context = await buildModelingContext({ purpose, sessionMode: 'continuation', reading: 'guides' });
    assert.equal(context.workflow, workflow);
    assert.equal(context.purposeInstructions, instructions);
    assert.equal(context.constructionRecord, constructionRecordInstructions);
    assert.match(context.scaleReview, /Start macro to micro/);
    assert.ok(context.orderedResources.some((entry) => entry.uri === uri && entry.required));
    assert.ok((await readModelingResource(uri)).text.length > 0);
    assert.ok(!context.orderedResources.some((entry) => entry.uri === 'life-sim://profile/story'), 'no autonomous authoring profile for feedback or memory');
    const prompt = await buildModelingPrompt({ purpose, sessionMode: 'continuation', reading: 'guides' });
    assert.ok(prompt.includes(constructionRecordInstructions));
    assert.ok(prompt.indexOf(instructions) > prompt.indexOf(constructionRecordInstructions), 'scope qualifies the common construction method');
  }
  assert.match(memoryWorkflowInstructions, /not only a list of saved facts/);
  assert.match(memoryWorkflowInstructions, /without asking approval for each entry/);
  assert.match(memoryWorkflowInstructions, /ordinary model revision tools/);
  assert.match(humanAuthorFeedbackInstructions, /human writes and directs/);
  assert.match(humanAuthorFeedbackInstructions, /Do not rewrite passages/);
});

test('modeling resources lead with what the tool is for, then the complete grammar, and preserve optional papers', async () => {
  const resources = listModelingResources();
  assert.equal(resources[0].uri, 'life-sim://guide/start-here');
  assert.equal(resources[1].uri, 'life-sim://guide/process-breakdown');
  assert.equal(resources[2].uri, 'life-sim://protocol/grammar');
  assert.deepEqual(
    resources.slice(-2).map(({ uri }) => uri), modelingTheoryUris,
  );
  const meaning = await readModelingResource('life-sim://theory/meaning-model');
  const life = await readModelingResource('life-sim://theory/life-simulation');
  const protocol = await readModelingResource('life-sim://protocol/modeling');
  const grammarFile = new URL('../../paper/meaning-model-grammar.tex', import.meta.url);
  const grammar = await readModelingResource('life-sim://protocol/grammar');
  assert.equal(grammar.text, await expandTexInputs(await readFile(grammarFile, 'utf8'), grammarFile));
  const narrativeGraph = await readModelingResource(
    'life-sim://protocol/narrative-understanding-graph',
  );
  assert.equal(
    meaning.title,
    'The Meaning Model: Constructing Worlds and Stories at Progressive Resolution',
  );
  assert.match(meaning.text, /Constructing Worlds and Stories at Progressive Resolution/);
  const paperFile = new URL('../../paper/meaning-model.tex', import.meta.url);
  assert.equal(meaning.text, await expandTexInputs(await readFile(paperFile, 'utf8'), paperFile));
  for (const include of ['interface-blocks', 'conceptual-decomposition', 'book-trajectory-figures']) {
    const body = await readFile(new URL(`../../paper/includes/${include}.tex`, import.meta.url), 'utf8');
    assert.ok(meaning.text.includes(body.replace(/\n$/, '')), `${include} is served inline`);
  }
  assert.equal(
    life.text,
    await readFile(new URL('../../docs/companions/life-simulation/life-simulation.tex', import.meta.url), 'utf8'),
  );
  assert.match(life.text, /Learning from Worlds and Their Construction/);
  assert.equal(protocol.text, await readFile(new URL('../../docs/MODELING_PROTOCOL.md', import.meta.url), 'utf8'));
  assert.doesNotMatch(protocol.text, /must read the complete current papers|Paper-first entry contract/);
  assert.match(narrativeGraph.text, /additive atomic batches/);
  assert.match(meaning.sha256, /^[a-f0-9]{64}$/);
  assert.match(life.sha256, /^[a-f0-9]{64}$/);
});

test('tool-only resource pages reconstruct the complete grammar and reject stale or invalid ranges', async () => {
  const uri = 'life-sim://protocol/grammar';
  const resource = await readModelingResource(uri);
  let offset = 0; let joined = ''; let pages = 0;
  do {
    const page = await readModelingResourcePage({ uri, offset, maxCharacters: 7_777, expectedSha256: resource.sha256 });
    joined += page.text; pages += 1;
    assert.equal(page.readingVerified, false);
    assert.equal(page.bytes, Buffer.byteLength(resource.text));
    assert.equal(page.totalCharacters, resource.text.length);
    offset = page.nextOffset;
  } while (offset !== null);
  assert.ok(pages > 1);
  assert.equal(joined, resource.text);
  await assert.rejects(readModelingResourcePage({ uri, expectedSha256: '0'.repeat(64) }), /resource changed/);
  await assert.rejects(readModelingResourcePage({ uri, offset: resource.text.length + 1 }), /past the end/);
  await assert.rejects(readModelingResourcePage({ uri, maxCharacters: 0 }), /Invalid resource page/);
  await assert.rejects(readModelingResourcePage({ uri: 'file:///private-source' }), /Unknown modeling resource/);
});

test('first-use context requires the operational contract and purpose guide without claiming comprehension', async () => {
  const context = await buildModelingContext({
    purpose: 'person_reflection',
    sessionMode: 'first_use',
  });
  assert.equal(context.paperFirst, false);
  assert.equal(context.requiresFullTheoryRead, false);
  assert.equal(context.theoryAccessGate.satisfied, true);
  assert.equal(context.theoryAccessGate.enforced, false);
  assert.deepEqual(
    context.orderedResources.slice(0, 6).map(({ uri, required }) => ({ uri, required })),
    [
      { uri: 'life-sim://guide/start-here', required: true },
      { uri: 'life-sim://guide/process-breakdown', required: true },
      { uri: 'life-sim://protocol/grammar', required: true },
      { uri: 'life-sim://protocol/modeling', required: true },
      { uri: 'life-sim://profile/person', required: true },
      { uri: 'life-sim://example/fearless-care', required: true },
    ],
  );
  assert.ok(context.orderedResources.some(({ uri }) => uri === 'life-sim://profile/person'));
  assert.ok(context.orderedResources.some(
    ({ uri, required }) =>
      uri === 'life-sim://protocol/narrative-understanding-graph' && required === false,
  ));
  assert.deepEqual(context.personalModelViews, [
    'external event history',
    'alternative AI-inferred actor-local models',
    "the person's own account",
  ]);
  assert.match(context.comprehensionBoundary, /cannot verify comprehension/);
  assert.match(context.comprehensionBoundary, /exact bytes, not reading or understanding/);
  assert.match(context.valueAndFunctionSupport.rule, /does not require/);
});

test('every session mode keeps papers optional regardless of legacy reading or access arguments', async () => {
  for (const sessionMode of modelingSessionModes) {
    for (const readTheoryUris of [[], [modelingTheoryUris[0]], modelingTheoryUris]) {
      const context = await buildModelingContext({ purpose: 'person_reflection', sessionMode, reading: 'papers', readTheoryUris });
      assert.equal(context.readingMode, 'guides');
      assert.equal(context.paperFirst, false);
      assert.equal(context.requiresFullTheoryRead, false);
      assert.equal(context.theoryAccessGate.satisfied, true);
      assert.equal(context.theoryAccessGate.enforced, false);
      assert.deepEqual(context.theoryAccessGate.requiredUris, []);
      assert.deepEqual(context.theoryAccessGate.readUris, [], 'paper access is no longer tracked');
      assert.deepEqual(context.orderedResources.slice(-2).map(({ uri, required }) => ({ uri, required })),
        modelingTheoryUris.map((uri) => ({ uri, required: false })));
    }
  }
});

test('starter prompt puts operational guidance before optional paper references', async () => {
  const prompt = await buildModelingPrompt({
    purpose: 'source_reconstruction',
    sessionMode: 'first_use',
  });
  assert.match(prompt, /full research papers remain optional/);
  assert.ok(prompt.indexOf('life-sim://protocol/grammar') < prompt.indexOf('life-sim://protocol/modeling'));
  assert.ok(
    prompt.indexOf('life-sim://theory/meaning-model') >
      prompt.indexOf('life-sim://protocol/modeling'),
  );
  assert.match(prompt, /life-sim:\/\/theory\/meaning-model \(optional reference\)/);
});

test('every modeling purpose receives the common construction and application-choice guidance', async () => {
  for (const purpose of modelingPurposes) {
    const context = await buildModelingContext({ purpose, sessionMode: 'first_use' });
    assert.equal(context.modelingFreedom, modelingFreedom);
    assert.match(context.modelingFreedom, /Then loop again, and let whatever the model holds lead you down different paths/u, purpose);
    assert.match(context.modelingFreedom, /It is not a strict workflow: the steps come in any order/u, purpose);
    assert.equal(context.starterSelection, starterSelection);
    assert.match(context.scaleReview, /Start macro to micro/);
    assert.match(context.scaleReview, /Understanding Nodes/);
    assert.match(context.scaleReview, /evidence cutoffs/);
    assert.equal(context.conceptualReview, conceptualReview);
    assert.equal(context.theoryAccessGate.enforced, false);
    assert.equal(context.constructionRecord, constructionRecordInstructions);
    assert.equal(context.orderedResources[0].uri, 'life-sim://guide/start-here');
    // The minimum depth comes before any procedure, in every mode.
    assert.equal(context.orderedResources[1].uri, 'life-sim://guide/process-breakdown', purpose);
    assert.equal(context.orderedResources[2].uri, 'life-sim://protocol/grammar');
    assert.ok(context.orderedResources.slice(0, 3).every(({ required }) => required));
    assert.match(context.startHere, /You are an explorer, and the Meaning Model is your mind/u, purpose);
    assert.deepEqual(Object.keys(context).slice(0, 3), ['askTheUserFirst', 'schema', 'startHere'], 'the user\'s two choices, then the point, come before any procedure');
    // The centre of the method, for every purpose: an account of how the present came to be, whose consequences say what
    // to look for next.
    assert.match(context.startHere, /\*\*The method\.\*\* Build an account of how the present came to be\. Model the processes and relationships that could have produced it, including those we have not observed directly\. Follow their consequences to predict what else we should find\. Use new evidence to revise the account\./u, purpose);
    assert.ok(context.startHere.indexOf('**The method.**') < context.startHere.indexOf('**What makes it work.**'), 'the method comes right after what the model is for');
    assert.match(context.constructionRecord, /^You are building an explicit world model from what you have learned:/, purpose);
    assert.match(context.constructionRecord, /Prior measurement is not a prerequisite for proposing these accounts/, purpose);
    assert.match(context.constructionRecord, /mark inference as inference/, purpose);
    assert.match(context.constructionRecord, /Use the resulting structures to discover further processes and concepts/, purpose);
    assert.match(context.constructionRecord, /does not replace evidence about that particular case/, purpose);
    assert.ok(context.orderedResources.some(({ uri, required }) =>
      uri === 'life-sim://example/application-categories' && required === false));
    const prompt = await buildModelingPrompt({ purpose, sessionMode: 'first_use' });
    assert.ok(prompt.includes(context.constructionRecord), `${purpose} delivers the world-model framing in its prompt`);
    assert.ok(prompt.includes(modelingFreedom));
    assert.ok(prompt.includes(starterSelection));
    assert.ok(prompt.includes(context.scaleReview));
    assert.ok(prompt.includes(conceptualReview));
  }
});

// Clients that never show the server instructions leave start-here as the first text an agent reads; it has to hand
// the agent on to the purpose's workflow and say how written text stays checkable.
test('start-here names the entry call with every purpose, and how text stays in the model', async () => {
  const startHere = (await buildModelingContext({ purpose: 'creative_story', sessionMode: 'first_use' })).startHere;
  const begin = startHere.match(/\*\*Where to begin\.\*\*[^\n]*/u)?.[0] ?? '';
  assert.match(begin, /call it with your purpose/u);
  for (const purpose of modelingPurposes) assert.ok(begin.includes(purpose), `start-here lists ${purpose}`);
  assert.match(begin, /To continue recorded work, add sessionMode continuation, and read the construction record before any change\./u);
  assert.ok(startHere.indexOf('**Where to begin.**') < startHere.indexOf('**The working loop.**'));
  assert.match(startHere, /Keep the deliverable of the project you were given in the model \(the story, report or forecast, not every conversational answer\), each passage linked to the Events it renders\./u);
  assert.match(startHere, /registered once, as a new narrative, with life_narrative_register; later versions revise that narrative instead of registering another/u);
  assert.match(startHere, /move the narrative onto the new model revision with life_narrative_rebind; life_revision_check then lists the passages to reread\./u);
});

// Opening questions lead both entry points so agents encounter them before building.
test('the two questions for the user open start-here and lead the context result', async () => {
  const context = await buildModelingContext({ purpose: 'source_reconstruction', sessionMode: 'first_use' });
  assert.equal(Object.keys(context)[0], 'askTheUserFirst');
  assert.match(context.askTheUserFirst, /live viewer[\s\S]*Sema[\s\S]*wait for the answer/u);
  assert.match(context.askTheUserFirst, /even when you otherwise work without stopping/u);
  const firstSection = context.startHere.indexOf('**');
  assert.equal(context.startHere.indexOf('**Before you build, ask two questions.**'), firstSection);
  assert.match(context.startHere, /semahash\.org/u);
});

// From the 2026-10-05 review: an issued forecast is kept as issued while accounts are revised, confidence is not
// something that only rises, and three checks keep consistent numbers, collective expectations and missed predictions
// honest.
test('start-here keeps issued forecasts apart from revised accounts, and asks for three checks', async () => {
  const startHere = (await buildModelingContext({ purpose: 'forecasting', sessionMode: 'first_use' })).startHere;
  assert.match(startHere, /\*\*Forecasts\.\*\* A forecast is issued once and kept as issued\./u);
  assert.match(startHere, /issue a new forecast with a new cutoff beside the old one/u);
  assert.match(startHere, /New evidence can make a reading less certain as well as more/u);
  assert.doesNotMatch(startHere, /higher confidence|give it a low confidence|surer and finer/u);
  assert.match(startHere, /take consistent numbers for a correct account/u);
  assert.match(startHere, /without saying whose expectation it is/u);
  assert.match(startHere, /answer a failed prediction only by recording the miss/u);
  assert.match(startHere, /What they believe about the people around them, and whether they are wrong/u);
  assert.match(purposeMethod('forecasting'), /Issue each forecast as its own record and never record it again/u);
  assert.doesNotMatch(purposeMethod('forecasting'), /low confidence|more sure/u);
});

test('application-category example is available as a complete MCP resource', async () => {
  const resource = await readModelingResource('life-sim://example/application-categories');
  assert.equal(resource.text, await readFile(new URL('../../docs/examples/APPLICATION-CATEGORIES.md', import.meta.url), 'utf8'));
  assert.ok(resource.text.includes('cargo run --manifest-path rust-engine/Cargo.toml --example category_revision'));
});

test('the Book method is served whole and supplements creative-story reading without replacing its required example', async () => {
  const uri = 'life-sim://example/book-of-conditions-modeling';
  const file = await readFile(new URL('../../docs/examples/BOOK-OF-CONDITIONS-MODELING.md', import.meta.url), 'utf8');
  for (const reading of ['papers', 'guides']) {
    const resource = await readModelingResource(uri, reading);
    assert.equal(resource.text, file);
    assert.equal(resource.category, 'example');
    assert.equal(listModelingResources(reading).filter((entry) => entry.uri === uri).length, 1);
    const context = await buildModelingContext({ purpose: 'creative_story', sessionMode: 'first_use', reading });
    const resources = context.orderedResources;
    const representation = resources.findIndex((entry) => entry.uri === 'life-sim://example/everest-meaning-model');
    assert.ok(representation >= 0);
    assert.equal(resources[representation].required, true);
    assert.equal(resources[representation + 1].uri, uri);
    assert.equal(resources[representation + 1].required, false);
    assert.deepEqual(context.theoryAccessGate.requiredUris, []);
    assert.equal(context.theoryAccessGate.enforced, false);
    assert.ok((await buildModelingPrompt({ purpose: 'creative_story', sessionMode: 'first_use', reading })).includes(uri));
  }
  for (const purpose of modelingPurposes.filter((purpose) => purpose !== 'creative_story')) {
    const context = await buildModelingContext({ purpose, sessionMode: 'first_use' });
    assert.ok(!context.orderedResources.some((entry) => entry.uri === uri), 'the Book profile is not imposed on other purposes');
  }
});

test('legacy reading settings cannot restore mandatory papers or rewrite canonical resource text', async () => {
  for (const setting of [undefined, 'guides', 'papers']) {
    assert.equal(readingMode({ MEANING_MODEL_READING: setting }), 'guides');
    const context = await buildModelingContext({ purpose: 'observation', sessionMode: 'first_use', reading: setting });
    assert.equal(context.readingMode, 'guides');
    assert.deepEqual([context.paperFirst, context.requiresFullTheoryRead, context.theoryAccessGate.enforced], [false, false, false]);
    assert.ok(context.orderedResources.find((resource) => resource.uri === 'life-sim://guide/general-modeling').required);
    const protocol = await readModelingResource('life-sim://protocol/modeling', setting);
    assert.equal(protocol.text, await readFile(new URL('../../docs/MODELING_PROTOCOL.md', import.meta.url), 'utf8'));
    assert.doesNotMatch(protocol.text, /must read the complete current papers|Paper-first entry contract/);
    const arbitraryText = 'A canonical resource with no entry heading or special wording.';
    assert.equal(servedText('life-sim://protocol/modeling', arbitraryText, setting), arbitraryText);
    assert.equal(servedText('life-sim://addon/storytelling', arbitraryText, setting), arbitraryText);
    assert.doesNotMatch(await buildModelingPrompt({ purpose: 'observation', sessionMode: 'first_use', reading: setting }), /read the complete current papers/);
  }
});

test('continuation recovers missing history without repeating retained exact-head reading or plans', async () => {
  // Found by the 2026-09-23 instruction test: an agent told to continue recorded work had no honest session mode.
  const { buildModelingContext, buildModelingPrompt, modelingSessionModes, continuationSteps } = await import('../src/modeling-guidance.mjs');
  assert.ok(modelingSessionModes.includes('continuation'));
  const context = await buildModelingContext({ purpose: 'observation', sessionMode: 'continuation', reading: 'papers' });
  assert.deepEqual(context.continuation.steps, continuationSteps);
  assert.equal(context.requiresFullTheoryRead, false, 'continuation reads the construction record without requiring papers');
  assert.equal((await buildModelingContext({ purpose: 'observation', sessionMode: 'first_use' })).continuation, undefined);
  const prompt = await buildModelingPrompt({ purpose: 'observation', sessionMode: 'continuation', reading: 'guides' });
  assert.match(prompt, /You are continuing recorded work\. Before any change:\n1\. Read life_construction_replay/);
  // Start-here opens the prompt and names the entry call; the order that matters is within the continuation steps.
  const steps = prompt.indexOf('You are continuing recorded work');
  assert.ok(prompt.indexOf('life_construction_replay', steps) < prompt.indexOf('life_modeling_context', steps), 'the record comes before the reading order');
  assert.match(prompt, /exact known graph head/);
  assert.match(prompt, /inspect only subsequent revisions and relevant records/);
  assert.match(prompt, /For unfamiliar history, lost context or an ambiguous branch, read from the start/);
  assert.match(prompt, /establish the intended head and lineage before acting/);
  assert.match(prompt, /Routine continuation needs no separate reading-plan or compliance record/);
  assert.match(prompt, /Where recording in the scoped project is available and delegated, preserve consequential findings/);
  assert.match(prompt, /Text-only feedback does not authorize creating a project/);
  assert.doesNotMatch(prompt, /put every reason you give there into the graph|put each thought into it as you have it/);
});

test('shared conversational guidance preserves discovery and applicable evaluation without routine review gates', async () => {
  for (const purpose of modelingPurposes) {
    const context = await buildModelingContext({ purpose, sessionMode: 'continuation' });
    assert.ok(context.constructionRecord.includes(controlledReadbackInstructions));
    assert.match(context.constructionRecord, /substantial communication deliverable/);
    assert.match(context.constructionRecord, /specific unresolved risk/);
    assert.match(context.constructionRecord, /An ordinary conversational reply, memory update or new piece of evidence is not by itself a milestone/);
    assert.match(context.constructionRecord, /Use separate fresh readers for the two conditions/);
    assert.match(context.constructionRecord, /Record the plan, fixed targets, exact material identifiers or hashes/);
    assert.match(context.constructionRecord, /Explore recursively from the question and the model/);
    assert.match(context.modelingFreedom, /Batch related findings and open questions/);
    assert.match(context.comprehensionBoundary, /not before every reply/);
    assert.ok(context.orderedResources.filter(({ required }) => required).every(({ reason }) => /reuse/i.test(reason)));
    assert.ok(context.minimumChecklist.some((item) => /apply checks only to the constructs and commitments present/.test(item)));
    assert.match(context.constructionRecord, /An Event interval states the extent of that Event, not a window/);
  }
});

test('every mode carries the method: categories first, series over time, open what matters, ask what changes mean', async () => {
  for (const purpose of modelingPurposes) {
    const context = await buildModelingContext({ purpose, sessionMode: 'first_use' });
    assert.equal(context.method.core, methodCoreInstructions);
    assert.ok(context.method.inThisMode && context.method.inThisMode === purposeMethod(purpose), `${purpose} has its own reading of the method`);
    const prompt = await buildModelingPrompt({ purpose, sessionMode: 'first_use' });
    assert.ok(prompt.includes(methodCoreInstructions) && prompt.includes(`In this mode: ${context.method.inThisMode}`), purpose);
    assert.ok(prompt.indexOf(methodCoreInstructions) < prompt.indexOf(constructionRecordInstructions), `${purpose}: the method comes before the procedure`);
  }
  assert.match(methodCoreInstructions, /mutually exclusive categories/);
  assert.match(methodCoreInstructions, /Fractal Intelligence's conceptual decomposition/);
  assert.match(methodCoreInstructions, /life_series_record/);
  assert.match(purposeMethod('person_reflection'), /do not invent their history/);
  assert.match(purposeMethod('person_reflection'), /let its gaps decide what to ask next/);
  assert.match(purposeMethod('source_reconstruction'), /tagged source or inferred/);
  assert.match(purposeMethod('forecasting'), /Issue each forecast as its own record and never record it again/);
  assert.match(purposeMethod('human_author_feedback'), /Do not invent the author's biography/);
});

// All agent-facing instructions share the opening questions and pass-completion rule.
test('every agent-facing text asks the opening questions and keeps going until the pass is done', async () => {
  const { readFile } = await import('node:fs/promises');
  const { modelingSessionInstructions, processDevelopmentInstructions, whenToStop } = await import('../src/construction-principles.mjs');
  const root = new URL('../../', import.meta.url);
  const texts = await Promise.all(['docs/START_HERE.md', 'docs/MODELING_PROTOCOL.md', 'docs/GENERAL_MODELING.md', 'profiles/STORYTELLING_ADDON.md',
    'mcp-server/src/construction-principles.mjs', 'mcp-server/src/modeling-guidance.mjs', 'mcp-server/src/server.ts', 'mcp-server/src/model-questions.mjs']
    .map((path) => readFile(new URL(path, root), 'utf8')));
  for (const stale of [/offer once to open the viewer/iu, /hold up modeling/iu, /sufficient for the (delegated )?purpose/iu, /without forcing extra detail/iu, /instead of adding arbitrary depth/iu, /useful stopping point/iu,
    /values report says done/iu, /pass is done when the coverage report says done/iu, /narrow task's pass/iu, /reported stillFlat/iu, /until the agreed work is delivered;/iu, /the work is done when/iu, /a story is never done/iu, /finished first pass/iu, /filled or stated/iu, /then take the next pass/iu]) {
    for (const text of texts) assert.doesNotMatch(text, stale);
  }
  assert.match(modelingSessionInstructions, /Ask the two opening questions of start-here, about the live viewer and Sema, and wait for the answer/u);
  assert.ok(processDevelopmentInstructions.includes(whenToStop));
  const startHere = (await buildModelingContext({ purpose: 'observation', sessionMode: 'first_use' })).startHere;
  // One definition of done, word for word wherever it is stated, measured by the coverage report.
  assert.ok(startHere.includes(whenToStop), 'start-here states the definition of done word for word');
  assert.ok(texts[1].replace(/\s+/gu, ' ').includes(whenToStop), 'so does the protocol');
  assert.match(whenToStop, /Nothing here is ever finished: the model can always learn more and grow its understanding/u);
  // Work goes in passes with rest between them. A pass is one stretch of work with one aim, and no pass aims at the
  // whole of a large work. A pass that builds the world aims at the coverage report's measure; a narrower
  // aim is not held back by it, and what the report still names goes in the closing note.
  assert.match(whenToStop, /^Work in passes, and rest between them\. Within a pass, pausing to report is not stopping\./u);
  assert.match(whenToStop, /What ends is a pass: one stretch of work with one aim, small enough to go deep in, and a pass is done when its aim is met\. A large work is many passes, and no pass aims at the whole of it: a work pressed into one pass comes out thin in every part\. A pass that builds or extends a world aims at what the coverage report measures/u);
  // A story's first passes write no prose; after them a pass is a scene or a chapter, never the whole book.
  assert.match(whenToStop, /A story is many passes\. The first write no prose: the author as a whole life, then the world and every person in it as a whole life\. After them a pass is a scene or a chapter, read from the world at that moment and followed by what it changed; it is done when that prose is delivered and every gap in the world it depends on/u);
  assert.doesNotMatch(whenToStop, /agreed prose/u);
  assert.match(whenToStop, /A pass with a narrower aim, such as one task, one region or what an earlier pass left, is done when that aim has what it needs; the coverage report does not hold it back, and what the report still names goes in the closing note/u);
  assert.match(whenToStop, /stating a gap does not fill it/u);
  assert.match(whenToStop, /say the pass is unfinished and what is left undone; budget not yet spent is no reason to end it/u);
  assert.match(whenToStop, /When a pass is done, stop: say you are done for this pass, report what changed, and record what you leave for another pass, each with why it can wait\. Another pass can always move through the world in more depth, and it begins by reading what the saved work holds \(life_model_questions\)\.$/u);
  assert.match(texts[3].replace(/\s+/gu, ' '), /nothing is ever finished, and a story can always gain backstory/u);
  assert.match(texts[3].replace(/\s+/gu, ' '), /A story is many passes\. The first write no prose: the author as a whole life, then the world and every person in it as a whole life\. After them a pass is a scene or a chapter/u);
  assert.match(texts[3].replace(/\s+/gu, ' '), /When a pass is done, stop: record the backstory and questions you leave for another pass, each with why it can wait/u);
  assert.doesNotMatch(texts[3], /agreed\s+prose/u);
  assert.match(startHere, /name the processes it changes in its process_ids and give each a value at it/u);
});
