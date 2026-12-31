import { applyModelChange } from './model-change.mjs';
import { SERIES_TAGS, seriesChange, seriesChangeMany, seriesDrawing, seriesNotStored, seriesReplaced, seriesRounding } from './series-record.mjs';
import { eventsRecordDescription, eventsRecordSchema, recordEvents } from './events-record.mjs';
import { peopleRecordDescription, peopleRecordSchema, recordPeople } from './people-record.mjs';
import { LEVEL_KINDS, STATE_PRESETS, VALUE_TAGS, coverageSummary, valuesChange, valuesReport, reportTops } from './values-record.mjs';
import { IMPORTANCE_PRESETS, importanceChange, importanceReport } from './importance-record.mjs';
import { CAUSE_KINDS, CAUSE_ROLES, causeChange, causeReport } from './cause-record.mjs';
import { momentRead, readOpenQuestions, readQuestionsWithView, thinkInTheModelInstructions, VISIBLE_QUESTIONS, withOpenQuestions, flatStretches, questionModel, driversShown, countDriversShown, kindsShown, countKindsShown, holdsForReply, answeredAbout } from './model-questions.mjs';
import { workHolds } from './work-holds.mjs';
import { areasReview, planLines, reviewRead, roundStart } from './areas.mjs';
import { modelWorkLine, modelWorkWait } from './work-stretch.mjs';
import { LOOKUP_COLLECTIONS, lookupModel } from './model-lookup.mjs';
import { CHECKS, checkModel } from './model-integrity.mjs';
import { seriesPlan } from './series-plan.mjs';
import { scaffoldHint } from './scaffold-examples.mjs';
import { pathToFileURL } from 'node:url';
import { McpServer } from '@modelcontextprotocol/server';
import { StdioServerTransport } from '@modelcontextprotocol/server/stdio';
import * as z from 'zod/v4';
import { fitsOneMessage, toolResult } from './tool-result.mjs';
import { firstWrite } from './first-write.mjs';
import { notSavedToFile, writeResultFile } from './result-files.mjs';
import { absoluteHistoryPath, modelFileText, readModelFile, writeModelFile } from './construction-files.mjs';
import { stringifyJson } from './exact-json.mjs';
import { maxOf, minOf } from './arrays.mjs';
import { pagedText, readKey } from './paging.mjs';
import { boundLists, cutLists } from './bounded-lists.mjs';
import { describeTool, revisitGuide } from './tool-guides.mjs';
import { CONFIGURED_INSTRUCTIONS_URI, INSTRUCTIONS_URI, composeInstructions, configuredMustBeRead, configuredReadFirst, followsOurInstructions, resolveAgentInstructions } from './agent-instructions.mjs';

import { isAddonPath, parseEnabledAddons, parseSurfaceMode, surfaceModes, toolAllowedOnSurface } from './addon-config.mjs';
import { CORE_TOOL_DESCRIPTIONS, authorModeInstructions, coreInstructionsFor, revisionPassInstructions, routeModeInstructions, storytellingLensInstructions } from './core-instructions.mjs';
import { createEstimator, parseEstimatorConfig } from './estimator-config.mjs';
import { registerEstimatorTools } from './estimator-tools.mjs';
import { directionDrawSchema, drawDirection } from './direction-draw.mjs';
import { registerJevProcessEstimationTools } from './jev-process-estimation.mjs';
import { registerGeneralModelingTools } from './general-modeling.mjs';
import { registerConstructionRecordTools } from './construction-record.mjs';
import { questionContext } from './question-context.mjs';
import { registerCarveTools } from './carve-record.mjs';
import { registerBreadthTools } from './breadth-record.mjs';
import { sessionReadingInstructions, modelingSessionInstructions, processDevelopmentInstructions } from './construction-principles.mjs';
import { registerLensTools } from './lenses.mjs';
import { registerRevisionCheckTools } from './revision-check.mjs';
import { registerRevisionPassTools } from './revision-pass.mjs';
import { registerViewerTools } from './viewer-server.mjs';
import { registerViewerViewTool } from './viewer-view.mjs';
import { registerSavedWorkTools } from './saved-work.mjs';
import { queryValues, valuesQuerySchema } from './values-query.mjs';
import { BRIEF_QUESTIONS, REORIENTING_TOOLS, afterReorienting, briefRepliesEnabled, leanImportanceReport, resetContext } from './lean-results.mjs';
import { registerMemoryTools } from './memory-workflow.mjs';
import { narrativeRebindSchema, rebindNarrativeGraph } from './narrative-rebind.mjs';
import { narrativeEditSchema, editNarrativeGraph } from './narrative-editing.mjs';
import { passageWriteDescription, passageWriteSchema, writePassages } from './passage-write.mjs';
import { documentAuthor, documentRoute } from './storytelling-world.mjs';
import { narrativeSaveDescription, narrativeSaveSchema, saveNarrative } from './narrative-save.mjs';
import { registerNarrativeGroundingTools } from './narrative-grounding-tools.mjs';
import { documentProjectSchema, projectNarrativeDocument } from './document-projection.mjs';
import { registerDocumentImportTools } from './document-import.mjs';
import {
  LifeSimulationService,
  compactModelMutationSummary,
  meaningModelCollections,
  serviceLimits,
} from './service.mjs';
import {
  estimationDispositions,
  estimationIntents,
  estimationOperations,
  estimationOutputModes,
  estimationReviewVerdicts,
} from './estimation-exchange.mjs';
import {
  buildModelingContext,
  buildModelingPrompt,
  listModelingResources,
  listReadableResources,
  modelingPurposes,
  purposeChoice,
  modelingSessionModes,
  pullableModes,
  readModelingResource,
  readModelingResourcePage,
  MAX_PAGE_CHARACTERS,
  serveReadableResource,
  startHereText,
} from './modeling-guidance.mjs';

const surfaceMode = parseSurfaceMode(process.env.MEANING_MODEL_SURFACE);
const enabledAddons = parseEnabledAddons(process.env.MEANING_MODEL_ADDONS);
// The same reading of the environment that the tools use for what their replies name (addon-config.mjs).
const activeModes = surfaceModes(process.env);
const loadStorytellingPipeline = activeModes.pipeline;
const storytellingLensActive = surfaceMode === 'core' && enabledAddons.includes('storytelling') && !loadStorytellingPipeline;
const requireAuthor = activeModes.author;
const requireRoute = activeModes.route;
const estimator = createEstimator(parseEstimatorConfig(process.env));
// Simple mode (MEANING_MODEL_SIMPLE=1), for ablation as in Claude Code's own simple mode: an agent is told only the method
// and where the documentation lives, and each tool says only its first sentence. Nothing is withheld from an agent that
// asks: the guides, the grammar and life_modeling_context stay available. Instructions come back only for what agents
// repeatedly get wrong without them.
// MEANING_MODEL_INSTRUCTIONS chooses the instructions the agent is given: ours in full (the default), simple, the
// user's own file instead of ours, or ours followed by it (agent-instructions.mjs). MEANING_MODEL_SIMPLE=1 still
// means simple.
const agentInstructions = resolveAgentInstructions(process.env);
const simple = agentInstructions.mode === 'simple';
// First in the instructions, and short, because some clients show only their first two kilobytes.
// The reading route: the other required guides, reuse of what the agent still holds, and where the whole of these
// instructions is, with the user's own when they were added (agent-instructions.mjs).
const readingRoute = ' Then make a rough model of the whole (firstWrite is a seed), and read the other required guides when due, reusing any you still hold unchanged. '
  + `All of these instructions are at ${INSTRUCTIONS_URI}.`;
const headCore = 'Before you build anything, in every mode: call life_modeling_context, then read the start-here guide (life-sim://guide/start-here) and the process breakdown (life-sim://guide/process-breakdown), with life_modeling_read if direct resource reads are unavailable.' + readingRoute + ' The process breakdown sets the least depth every model must reach. Its trees are examples: design your own with the conceptual decomposition algorithm it gives, the best method we have now, recording each carve with life_carve_record, and break the world and every person, institution, machine and place down at least that deep, following every process over time.';
const storyDepth = 'In a story, every person who matters gets a whole life: the nine slow processes, speech and processes of their own, with values across the life, and Cuts in every period for wants, outlook, what is threatened, framing and deciding, feelings, body and days.';
// With the user's instructions added, they are read first; the story sentence then follows the start-here guide, so the
// opening questions and continuation still fall inside the part a client keeps.
const userFirst = agentInstructions.mode === 'full+custom';
const processBreakdownHead = userFirst ? `${configuredReadFirst} ${headCore}` : `${headCore} ${storyDepth}`;
const simpleInstructions = 'Whatever you are doing, build a richer model underneath it. If you are writing a story, build a richer world underneath it: a richer world makes a better story. If you want to understand something better, build a richer model underneath it. That is the loop. Never hold back because a part seems irrelevant: follow your curiosity, experiment, and let what you find change the work; the aim is richness, not finishing quickly. Build an account of how the present came to be. Model the processes and relationships that could have produced it, including those we have not observed directly. Follow their consequences to predict what else we should find. Use new evidence to revise the account. The Meaning Model\'s tools hold that account. Its documentation and theory are at https://github.com/emergent-wisdom/meaning-model.';
const firstSentence = (text: string) => { const match = String(text ?? '').match(/^.*?[.!?](?=\s|$)/su); return (match ? match[0] : String(text ?? '')).trim(); };
const fullInstructions = `${processBreakdownHead}\n\n${startHereText}\n\n${userFirst ? `${storyDepth}\n\n` : ''}${sessionReadingInstructions}\n\n${modelingSessionInstructions}\n\n${processDevelopmentInstructions}\n\n` + 'Before substantial work, call life_engine_status and check persistence.rustAuthority. In process-memory mode, model and graph records disappear when this MCP process stops; do not describe them as saved across restart. For continuation, call life_saved_work_list with the known accessScopes to discover visible graph heads. An empty scoped result does not prove there is no saved work. Finish paging, choose the intended branch explicitly, then read life_construction_replay and life_model_outline before changing it. Do not silently pick the newest branch.\n\nIn every mode, begin modeling with life_modeling_context and follow its shared construction guidance. Agent memory and user memory are core purposes: maintain their ongoing processes, not only isolated facts, within the declared scope. Human-author feedback leaves authorship and creative decisions with the human; use life_story_feedback with the storytelling add-on for read-only feedback. All workflows use the same linked, attributed Understanding Graph for questions, hypotheses, predictions, surprises, tests and revisions. Explore recursively, following each useful question, connection and discovery; guess where you do not know, with an honest band and a tag, and record what remains uncertain. Anything that changes over time can be modeled as a process, including qualities often written as fixed descriptions, such as a voice, a style, a belief or the culture of an institution. From the first story exploration, consider how the telling itself develops across reading position: tension, pacing, disclosure or other processes that matter to this work. Follow these questions recursively, using stable passage links and authored evidence without a required dramatic formula or numerical score. Keep reading position distinct from world time and authoring history. Let the work choose its form; books need not have a protagonist, conflict, climax or resolution. Use the shared narrative graph for forms that do not fit scenes, without inventing a cast to satisfy a template. Before writing or revising prose, consider author and character voice, reader disclosure, and consequential physical placement. Use declared passage links and existing records. At meaningful milestones, use the controlled read-back guidance to compare selected output against a blind control, reporting fidelity separately from improvement over the control. Do not wait for a special user request; if independent readers are unavailable, record that limitation rather than inventing a result. These are instructions to the calling LLM, not claims that the server has assessed meaning or automatically run reviewers.';
// The sections an add-on puts after the core text, each named in the core text's opening so that a client which
// keeps only the first 2,048 characters still learns that they are there.
const coreSections = [
  ['Storytelling Lens', storytellingLensActive, storytellingLensInstructions],
  ['Required Author Mode', surfaceMode === 'core' && !loadStorytellingPipeline && requireAuthor, authorModeInstructions],
  ['Planned Route Mode', surfaceMode === 'core' && !loadStorytellingPipeline && requireRoute, routeModeInstructions],
  ['Revision Pass', surfaceMode === 'core' && enabledAddons.includes('revision'), revisionPassInstructions],
].filter(([, active]) => active) as [string, boolean, string][];
const coreBase = [
  userFirst ? configuredReadFirst : '',
  coreInstructionsFor(coreSections.map(([name]) => name)),
  ...coreSections.map(([, , text]) => text.trimStart()),
].filter(Boolean).join('\n\n');
const serverInstructions = composeInstructions(agentInstructions, {
  full: surfaceMode === 'core' ? coreBase : fullInstructions,
  simple: simpleInstructions,
});
const server = new McpServer({
  name: 'meaning-model',
  version: '0.26.0',
}, {
  instructions: serverInstructions,
});
if (simple) {
  const register = server.registerTool.bind(server);
  (server as any).registerTool = (name: string, config: any, handler: any) => register(name, { ...config, description: firstSentence(config.description) }, handler);
}
// Tools whose results are long text an agent asked for. Claude Code saves a tool result over 50,000 characters (or 25,000
// tokens) to a file the agent may not open, unless the tool declares a larger size for its results. The reads declare
// 100,000, which holds the context and a guide page whole; the story tasks, packets meant to be read whole that grow
// with the model, declare 200,000 (a fresh agent's depth review, scene preparation and profile compilation came to
// 65,000-92,000 characters). Other clients ignore the setting. A result can still be larger, so the reads keep paging.
const RESULT_CHARACTERS: Record<string, number> = Object.freeze({
  life_modeling_context: 100_000, life_modeling_read: 100_000, life_model_outline: 100_000, life_meaning_query: 100_000,
  life_model_inspect: 100_000, life_model_questions: 100_000, life_construction_replay: 100_000, life_narrative_query: 100_000,
  life_understanding_read: 100_000,
  life_profile_compile: 200_000, life_story_model_depth_review: 200_000, life_story_scene_prepare: 200_000, life_story_deepen: 200_000,
  life_story_purpose_review: 200_000, life_story_feedback: 200_000, life_story_chat_prepare: 200_000,
  // A carve's result grows with its candidates and parts (32 parts came to 55,000 characters), and a failed note write
  // returns every note to retry with it: the most a client allows.
  life_carve_record: 500_000,
  // The values report grows with the model it reads (a 544-process model came to 60,000 characters).
  life_values_record: 100_000, life_series_record: 100_000, life_events_record: 100_000, life_people_record: 100_000,
});
{
  const register = server.registerTool.bind(server);
  (server as any).registerTool = (name: string, config: any, handler: any) => register(name, name in RESULT_CHARACTERS
    ? { ...config, _meta: { ...(config._meta ?? {}), 'anthropic/maxResultSizeChars': RESULT_CHARACTERS[name] } } : config, handler);
}
{
  // A description longer than clients keep (2,048 characters in Claude Code) is given in short, with where its complete
  // text is: served unchanged as a guide that life_modeling_read opens, and as a resource (tool-guides.mjs).
  const register = server.registerTool.bind(server);
  (server as any).registerTool = (name: string, config: any, handler: any) => {
    const { description, guide } = describeTool(name, config.description, { ours: followsOurInstructions(agentInstructions.mode) });
    if (guide) {
      serveReadableResource(guide);
      server.registerResource(guide.id, guide.uri, { title: guide.title, description: guide.description, mimeType: 'text/markdown' },
        async () => ({ contents: [{ uri: guide.uri, mimeType: 'text/markdown', text: await guide.load() }] }));
    }
    return register(name, { ...config, description }, handler);
  };
}
{
  // A read that starts the work over makes the next write send its fixed guidance in full (lean-results.mjs).
  const register = server.registerTool.bind(server);
  (server as any).registerTool = (name: string, config: any, handler: any) => register(name, config,
    name in REORIENTING_TOOLS ? (...args: any[]) => { afterReorienting(name, args[0]); return handler(...args); } : handler);
}
// What this process has done since it started, for the report of what a saved work holds (work-holds.mjs): how often
// passages were written, how often the model was read at the moment of a scene, and how many text edits in a row
// were made while the model beneath the text stayed as it was.
const sessionCounts = { passageWrites: 0, momentReads: 0, editsSinceModelChange: 0 };
const MODEL_ADVANCING_TOOLS = new Set([
  'life_model_register', 'life_model_revise', 'life_values_record', 'life_events_record',
  'life_series_record', 'life_people_record', 'life_carve_record', 'life_cause_record', 'life_narrative_rebind',
]);
const EDIT_MODEL_REMINDER_AT = 3;
{
  const register = server.registerTool.bind(server);
  (server as any).registerTool = (name: string, config: any, handler: any) => register(name, config,
    name === 'life_passage_write' ? async (...args: any[]) => {
      const result = await handler(...args);
      if (!result?.isError) {
        if ((args[0]?.passages ?? []).length) sessionCounts.passageWrites += 1;
        // A passage that carries changes revises the model in the same call (passage-write.mjs: recorded.changes).
        if (result?.structuredContent?.recorded?.changes) sessionCounts.editsSinceModelChange = 0;
      }
      return result;
    } : MODEL_ADVANCING_TOOLS.has(name) ? async (...args: any[]) => {
      const result = await handler(...args);
      if (!result?.isError) sessionCounts.editsSinceModelChange = 0;
      return result;
    } : name === 'life_narrative_edit' ? async (...args: any[]) => {
      const result = await handler(...args);
      try {
        const value = result?.structuredContent;
        const text = result?.content?.[0]?.type === 'text' ? result.content[0].text : null;
        if (result?.isError || !value || typeof value !== 'object' || Array.isArray(value) || !text?.endsWith('\n}')) return result;
        sessionCounts.editsSinceModelChange += 1;
        // Said once in a stretch of edits, at the third: an edit after that reads nothing and adds nothing, until a
        // change to the model starts the count again.
        if (sessionCounts.editsSinceModelChange !== EDIT_MODEL_REMINDER_AT || !value.graphHash) return result;
        const view = await service.queryNarrativeGraph({ graphHash: value.graphHash, mode: 'skeleton', accessScopes: args[0]?.accessScopes ?? [] }).catch(() => null);
        const modelHash = view?.graph?.source?.model_hash ?? view?.graph?.source_snapshot?.model_hash ?? view?.source_snapshot?.model_hash ?? null;
        if (!modelHash) return result;
        const open = await readOpenQuestions(service, { modelHash, accessScopes: args[0]?.accessScopes ?? [], limit: 3, withJumps: false }).catch(() => null);
        if (!open?.total) return result;
        const topKinds = Object.entries(open.counts ?? {}).sort((a: any, b: any) => b[1] - a[1]).slice(0, 5).map(([k, n]) => `${k} ${n}`).join(', ');
        const simulationCheck = {
          editsWithoutModelChange: sessionCounts.editsSinceModelChange,
          openSimulationQuestions: open.total,
          ...(topKinds ? { topKinds } : {}),
          note: `${sessionCounts.editsSinceModelChange} text edits in a row, and the model beneath the text has not changed (it asks ${open.total} open questions${topKinds ? `: ${topKinds}` : ''}). If you are only polishing wording, go on. If you are changing what happened, why, or who someone is, deepen the world model first, rebind with life_narrative_rebind, and run life_revision_check. This is said once: it comes again only after the model has changed.`,
        };
        return { ...result, structuredContent: { ...value, simulationCheck },
          content: [{ ...result.content[0], text: `${text.slice(0, -2)},\n  "simulationCheck": ${JSON.stringify(simulationCheck, null, 2).replace(/\n/gu, '\n  ')}\n}` }, ...result.content.slice(1)] };
      } catch {
        return result;
      }
    } : handler);
}
{
  // On return to saved work, whichever write comes first carries what the work holds, once: a write to the model, to
  // its text or to its notes (holdsForReply in model-questions.mjs). It is added to the result as it was built, so
  // nothing else in the result changes; a result that is not one JSON object in text, or is a history with its checksum, is left as it is.
  const register = server.registerTool.bind(server);
  (server as any).registerTool = (name: string, config: any, handler: any) => register(name, config,
    config?.annotations?.readOnlyHint === false ? async (...args: any[]) => {
      const result = await handler(...args);
      try {
        const value = result?.structuredContent;
        const text = result?.content?.[0]?.type === 'text' ? result.content[0].text : null;
        if (result?.isError || !value || typeof value !== 'object' || Array.isArray(value) || value.holds || value.schema === 'meaning-model-construction-history/v1' || !text?.endsWith('\n}')) return result;
        const holds = await holdsForReply(service, args[0], value);
        if (!holds) return result;
        return { ...result, structuredContent: { ...value, holds },
          content: [{ ...result.content[0], text: `${text.slice(0, -2)},\n  "holds": ${JSON.stringify(holds, null, 2).replace(/\n/gu, '\n  ')}\n}` }, ...result.content.slice(1)] };
      } catch {
        return result;
      }
    } : handler);
}
let loadingExternalAddon = false;
{
  // Surface filter: in core mode (default), expose only the lean unified core plus explicitly enabled add-ons,
  // and serve concise core descriptions instead of 90 KB of legacy stage-gate prose, while still registering each
  // exposed tool's complete guide resource (life-sim://tool/... or life-sim://guide/construction-record) for life_modeling_read.
  const register = server.registerTool.bind(server);
  (server as any).registerTool = (name: string, config: any, handler: any) => {
    if (!loadingExternalAddon && !toolAllowedOnSurface(name, { surface: surfaceMode, addons: enabledAddons })) {
      return undefined;
    }
    if (surfaceMode === 'core' && name in CORE_TOOL_DESCRIPTIONS) {
      const { guide } = describeTool(name, config.description, { ours: false });
      if (guide) {
        serveReadableResource(guide);
        server.registerResource(guide.id, guide.uri, { title: guide.title, description: guide.description, mimeType: 'text/markdown' },
          async () => ({ contents: [{ uri: guide.uri, mimeType: 'text/markdown', text: await guide.load() }] }));
      }
      const baseDesc = CORE_TOOL_DESCRIPTIONS[name];
      const description = guide ? `${baseDesc} Full guide: ${guide.uri}.` : baseDesc;
      return register(name, { ...config, description }, handler);
    }
    return register(name, config, handler);
  };
}
const service = new LifeSimulationService();
// A large model's summary lists more ids than one result holds; then inspect shows each list's first ids, in at most
// this much, with the whole summary in a file (bounded-lists.mjs).
const BOUNDED_SUMMARY_BYTES = 1024 * 1024;
const BOUNDED_SUMMARY_NOTE = 'This model\'s summary lists more ids than one result holds, so each list shows its first ids, and listsCut gives how many it has in all. life_meaning_query pages through every record collection (offset, limit); life_values_query finds processes by text; life_model_export writes the whole definition, every id included, to a file.';
// A model write has happened by the time its result is built, so a result too large for one message must not fail:
// whatever fits comes back whole, as before; otherwise its long lists (the open questions can list every process) show
// their first entries, with listsCut counting them all and the whole result in the file listsComplete names.
const BOUNDED_WRITE_RESULT_BYTES = 1024 * 1024;
const LISTS_CUT_NOTE = 'This result lists more than one message holds, so each long list shows its first entries, and listsCut names each list cut with how many it has in all. Act on the entries shown; later results list what remains. life_model_export writes the whole model to a file.';
function fittedResult(value, note) {
  return fitsOneMessage(value) ? toolResult(value) : toolResult(boundLists(value, BOUNDED_WRITE_RESULT_BYTES, note));
}
const writeResult = (value) => fittedResult(value, `The write was stored whole. ${LISTS_CUT_NOTE}`);
// A write whose tool declares a result size is fitted to it as the client is sent it (indented): its long lists keep
// their first entries, smaller shares tried until it fits.
const declaredWriteResult = (name: string) => (value: any) => {
  const result = writeResult(value);
  const limit = RESULT_CHARACTERS[name];
  if (!limit || result.content[0].text.length <= limit) return result;
  const note = `The write was stored whole. ${LISTS_CUT_NOTE}`;
  const fits = (fitted: any) => fitted.content[0].text.length <= limit;
  for (const share of [0.7, 0.5, 0.35, 0.2]) {
    const fitted = toolResult(boundLists(value, Math.floor(limit * share), note));
    if (fits(fitted)) return fitted;
  }
  // Lists of a few very long records: every list keeps fewer entries.
  for (const keep of [8, 4, 2, 1, 0]) {
    const fitted = toolResult(cutLists(value, keep, note));
    if (fits(fitted)) return fitted;
  }
  // Still too long: the write's identity, and the file that holds its whole report.
  const identity = Object.fromEntries(Object.entries(value).filter(([, item]) => item === null || typeof item !== 'object'));
  let reportFile: any = null; let where: string;
  try { reportFile = writeResultFile(value); where = `The whole report is in ${reportFile.path}.`; } catch (error) { where = notSavedToFile('The whole report', error); }
  return toolResult({ ...identity, ...(reportFile ? { reportFile } : {}), reportOmitted: `The write was stored whole, but its report is longer than this result can hold (${limit} characters), because some of its records carry very long text. ${where} life_model_questions on modelHash ${value.modelHash ?? ''} reads what the model still lacks.` });
};
const DEFINITION_NOT_INLINE = 'The definition does not fit in one result with its summary. It is written whole to definitionFile, and definitionPage holds its first part as JSON text. Pass definitionPage.nextCursor as definitionCursor to life_model_inspect for the next part. life_model_export writes the whole definition to a file you choose, checked against the model hash.';
// A definition page leaves room for the result's other fields.
const DEFINITION_PAGE_CHARS = 40_000;
const requestIdSchema = z.string().min(1).max(256);
// What the deepen and breadth checks named on the model a write revised, so each line shows again only when that changes.
const previousTops = (previous: any) => { const tops = reportTops(questionModel(previous, [])); return { previousTop: tops.deepen, previousBreadth: tops.breadth, previousLoose: tops.loose }; };
// What adds to the model waits after two stretches of work with no area of the review looked at, and after one in a
// round that began with work already there (work-stretch.mjs). Judged on the model before the write; the model as
// the write would leave it says whether it adds to the area the wait names, which passes.
const workGoesOn = (previous: any, successor: any) => { const wait = modelWorkWait(previous, successor); if (wait) throw new Error(wait); };
// For a reply that carries no report: the next area to look at, once a stretch of work has been done.
const askYourself = (stored: any) => { const line = modelWorkLine(stored); return line ? { askYourself: line } : {}; };
const handleSchema = z.string().min(1).max(256);
const processIdSchema = z.string().min(1).max(1_024);
const prefixSchema = z.string().min(1).max(256);
// What an engine refusal expects, for the refusals agents meet most while modeling lives.
const refusalHints: Array<[RegExp, string]> = [
  [/unknown field `subject_id`.*affected_referent_id/su, 'change_arc_scaffold names the Thing it changes with affected_referent_id, not subject_id.'],
  [/expected struct ChangeArcPhaseProfile/u, 'Each change-arc phase (anticipation, focal_change, adaptation) is an object: { "description": "...", "interval": { "start": ..., "end": ... } }, with the interval optional.'],
  [/interval must lie within the parent interval/u, 'Give the change arc an interval that contains each phase interval, or leave the phase intervals out.'],
  [/names unknown referent/u, 'A referent must exist in the same request or model. person_scaffold names its person referent.profile.<profile id>.person.<subject_id>, so a change arc about that person uses that id.'],
  [/register_model requires revision 0/u, 'life_model_register stores only a first revision (revision 0). A later revision is stored with life_model_revise once its predecessor is stored; a model\'s history, with its graph, moves through life_construction_export and life_construction_import.'],
  [/model must contain at least one process/u, 'A model needs at least one process. A first model can hold one for the story\'s clock or setting and grow as the world opens.'],
  [/\(invalid_json\)|missing field `|unknown field `/u, 'To see how a record of that kind is written, read one the model already holds: life_model_inspect with collections (the kind, such as event_relations), fields "full" and limit 1, or with ids. It comes back as the model stores it, which is the shape a change takes.'],
  [/realizes_forecast requires forecast_answer|must start at Cut|more than one realized continuation/u, 'life_events_record writes this link: give realizes: { cut, answer } on the Event that carries out the drawn answer. A Cut has one realized continuation, and an Event given later for the same Cut takes its place.'],
  [/unknown variant `composition`/u, 'Composition is not a relation kind: the parts of a concept are an abstract cut (abstract_cuts, with parent_concept_id and child_concept_ids), which life_carve_record records with its tests. Relations are specialization (a kind of), constrains, analogy, opposition or other.'],
];
function withRefusalHint(error: unknown, extra: string | null = null): Error {
  const message = error instanceof Error ? error.message : String(error);
  const hints = [...refusalHints.filter(([pattern]) => pattern.test(message)).map(([, hint]) => hint), ...(extra && /compile_profiles failed/u.test(message) ? [extra] : [])];
  return hints.length ? Object.assign(new Error(`${message} ${hints.join(' ')}`), { cause: error }) : (error instanceof Error ? error : new Error(message));
}

for (const resource of listModelingResources()) {
  server.registerResource(
    resource.id,
    resource.uri,
    {
      title: resource.title,
      description: resource.description,
      mimeType: resource.mimeType,
    },
    async (uri) => {
      const loaded = await readModelingResource(uri.href);
      return {
        contents: [{
          uri: loaded.uri,
          mimeType: loaded.mimeType,
          text: loaded.text,
          _meta: {
            sha256: loaded.sha256,
            bytes: loaded.bytes,
            category: loaded.category,
          },
        }],
      };
    },
  );
}

server.registerPrompt(
  'life_modeling_start',
  {
    title: 'Start Meaning Model modeling',
    description: surfaceMode === 'core'
      ? 'Begin a Meaning Model + embedded Understanding Graph session using the active core tools and optional reference guides.'
      : 'Read start-here and the process breakdown first, put a rough model of the whole on the page, and read the grammar, the operational protocol, a purpose-specific guide or profile and an example when each is due; full research papers are optional references.',
    argsSchema: z.object({
      purpose: z.enum(modelingPurposes).describe(purposeChoice),
      sessionMode: z.enum(modelingSessionModes).default('first_use').describe('One of first_use, repeat_same_domain, new_domain, consequential or continuation. Use continuation when you continue recorded work in this server; it begins with reading the construction record.'),
      modes: z.string().optional().describe(`Modes to pull into the purpose, comma-separated: ${pullableModes.join(', ')}.`),
    }),
  },
  async ({ modes, ...input }) => {
    const modeList = String(modes ?? '').split(',').map((mode) => mode.trim()).filter(Boolean);
    if (surfaceMode === 'core' && !toolAllowedOnSurface('life_modeling_context', { surface: surfaceMode, addons: enabledAddons })) {
      const continuationLines = input.sessionMode === 'continuation'
        ? [
          'Continuation: call life_saved_work_list with your accessScopes (e.g. ["author"]), choose the exact graphHash, re-enter with life_understanding_read (mode "reenter" or "skeleton", matching accessScopes), and inspect the model with life_model_questions or life_model_inspect before changing anything.',
        ]
        : [];
      const modeLines = modeList.length
        ? [`Requested modes: ${modeList.join(', ')}.${modeList.includes('forecasting') ? ' Keep forecasts after the evidence cutoff distinct from observed history, and record testable predictions in the Understanding Graph.' : ''}`]
        : [];
      const addonLines = [
        storytellingLensActive ? 'Storytelling lens active: build deep backstory, draw honest forks with life_direction_draw, and read life_model_questions (at + moment: true, graphHash) before writing passages.' : '',
        requireAuthor ? 'Required author mode active: model the author\'s life, record their voice (life_story_author_record, kind "author_model"), and record stage "author_reader" (life_story_world_record) before calling life_passage_write.' : '',
        requireRoute ? 'Planned route mode active: record a revisable jump route (life_story_world_record, stage "route") before calling life_passage_write.' : '',
      ].filter(Boolean);
      const text = [
        `Begin a Meaning Model + Understanding Graph session. Purpose: ${input.purpose}. Session mode: ${input.sessionMode}.`,
        ...continuationLines,
        ...modeLines,
        ...addonLines,
        'Core workflow on this surface:',
        '1. Register a revision-0 model with life_model_register, then decompose key processes with life_carve_record and populate dated values, backstory, people, Events, Cuts, and causes using life_values_record, life_people_record, life_events_record, life_series_record, and life_cause_record.',
        '2. Record nested thoughts, questions, hypotheses, predictions, and decisions in the embedded Understanding Graph with life_understanding_record (pass modelHash on the first note, then reuse the same graphHash and accessScopes, e.g. ["author"], across reads and life_passage_write).',
        '3. Before acting or writing prose, call life_understanding_read (mode "reenter") and life_model_questions (at + moment: true, graphHash) so open questions, hypotheses, and colliding numbers guide the next step.',
        '4. After revising backstory or numbers, rebind with life_narrative_rebind and check dependents with life_revision_check.',
        'Optional reference guides (readable on demand via life_modeling_read): life-sim://guide/process-breakdown, life-sim://protocol/grammar, life-sim://server/instructions.',
      ].join('\n\n');
      return { messages: [{ role: 'user' as const, content: { type: 'text' as const, text } }] };
    }
    return {
      messages: [{
        role: 'user' as const,
        content: { type: 'text' as const, text: await buildModelingPrompt({ ...input, modes: modeList, addons: enabledAddons }) },
      }],
    };
  },
);

server.registerTool(
  'life_modeling_context',
  {
    description: 'Opens with two questions to ask the user before you build (askTheUserFirst). Return the reading order and operational contract for every mode: start-here, process breakdown, complete grammar, protocol, guide or profile, and an example, each with when it is due, with full research papers as optional references for fuller explanations, and a seed for the first write (firstWrite). Every fresh agent reads the grammar before writing records by hand; use life_modeling_read when direct resource reads are unavailable. Workflow entries identify prompts separately from callable tools. Reading is instructed, not tracked or verified. Resource digests identify bytes, not comprehension.',
    inputSchema: z.object({
      purpose: z.enum(modelingPurposes).describe(purposeChoice),
      sessionMode: z.enum(modelingSessionModes).default('first_use').describe('One of first_use, repeat_same_domain, new_domain, consequential or continuation. Use continuation when you continue recorded work in this server; it begins with reading the construction record.'),
      modes: z.array(z.enum(pullableModes)).max(pullableModes.length).default([]).describe('Modes to pull into the purpose, whatever is being built: forecasting adds issuing and scoring forecasts and, with the forecasting add-on, branches per forecast answer, decision option or assumption.'),
    }),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  async (input) => toolResult(await buildModelingContext({ ...input, instructionsMode: agentInstructions.mode, addons: enabledAddons,
    configured: configuredMustBeRead(agentInstructions) ? { uri: CONFIGURED_INSTRUCTIONS_URI, sha256: agentInstructions.sha256 } : null })),
);


const generalPurposeNote = 'Purpose defaulted to observation; pass purpose to change it. observation keeps each report, estimate and judgment in its own authority, and suits explanatory or retrospective accounts built from records or recalled knowledge. forecasting adds values after the evidence cutoff that later observations can test. counterfactual holds an explicit alternative premise apart from the accepted history. Forecasting can also be pulled into any purpose: life_modeling_context with modes ["forecasting"].';

server.registerPrompt('life_general_modeling_start', {
  title: 'Build and revise a general-purpose world model',
  description: surfaceMode === 'core' && !enabledAddons.includes('estimation')
    ? 'Model macro context, decomposed processes, and dated values using the core Meaning Model and embedded Understanding Graph tools.'
    : 'Model macro context and long-term developments before local processes, with optional Jev estimation and automatic graph ingestion. Storytelling is independent and opt-in.',
  argsSchema: z.object({
    purpose: z.enum(['observation', 'forecasting', 'counterfactual']).optional().describe('One of observation, forecasting or counterfactual. observation also covers explaining why something observed happened; forecasting adds testable values after the evidence cutoff; counterfactual holds an alternative premise apart from the accepted history.'),
    sessionMode: z.enum(modelingSessionModes).default('first_use').describe('One of first_use, repeat_same_domain, new_domain, consequential or continuation. Use continuation when you continue recorded work in this server: the prompt then starts with reading the construction record.'),
    brief: z.string().trim().min(1).max(8_000).optional(),
  }),
}, async ({ purpose, sessionMode, brief }) => {
  // The estimation tools and what they ask for, in either text.
  const estimationLines = [
    'Before construction, supply contextReview for broaderContext and longerTerm, with focal and broader intervals, assessments and supporting process/event/source references. life_world_model_build returns needs_context_review without a provider call or write when this is missing. Complete the review within the agreed delegation. Unknown context and deliberate scope exclusions require reasons; do not invent history or request a new user checkpoint just to fill the review.',
    'Also complete contextReview.authoredJudgments, conceptualStructure and conceptVariation without waiting for the user to suggest them. Consider defined numerical scales for interpretive judgments, native concepts and abstract cuts for useful decomposition, and dated or perspective-specific meanings. The builder returns needs_modeling_review before estimation or writing when these considerations are absent. Link represented assessments to actual records or explain sufficient boundaries, unknowns and exclusions; do not manufacture scores or depth.',
    'Use life_world_model_build for compact initial construction; life_process_estimate for batched bounded estimates; life_process_estimation_record for exact reviewed graph records and Understanding Nodes. Record dated values with life_values_record, guessing with an honest band and a tag where a value is not known, and keep source measurements in their actual units. Inspect and revise categories or deepen processes when needed.',
    estimator ? `The configured estimator is ${estimator.label}. It evaluates supplied questions; the calling LLM frames and reviews them. Measure latency and usage; do not assume a speedup.` : 'No external estimator is configured. Use supplied answers or the returned estimation tasks; general modeling works without Jev.',
  ];
  const estimation = enabledAddons.includes('estimation');
  // The long text leads through the archive's tools, so without them the estimation tools join the core text.
  if (surfaceMode === 'core' && !(estimation && activeModes.has('life_modeling_context'))) {
    const resolvedPurpose = purpose ?? 'observation';
    const text = [
      `Begin a general-purpose Meaning Model + Understanding Graph session. Purpose: ${resolvedPurpose}. Session mode: ${sessionMode}.`,
      purpose ? '' : 'Purpose defaulted to observation; pass purpose ("observation", "forecasting", or "counterfactual") to change it. observation separates sourced reports, estimates, and judgments; forecasting adds testable values after the evidence cutoff; counterfactual holds an alternative premise apart from accepted history.',
      brief ? `User modeling brief: ${brief}` : '',
      sessionMode === 'continuation'
        ? 'Continuation: call life_saved_work_list with your accessScopes, re-enter the Understanding Graph with life_understanding_read (mode "reenter"), and inspect the model with life_model_questions before making changes.'
        : '',
      'Model macro context and long-term developments before local detail. Register the model with life_model_register, decompose important concepts into competing sub-processes with life_carve_record, and record dated values across the time span with life_values_record (guessing with honest bands and tags where measurements are unavailable, keeping sourced values in their actual units). Record Events, actors, Cuts, and causal links with life_events_record, life_people_record, life_series_record, and life_cause_record.',
      'Keep questions, tensions, hypotheses, predictions, and modeling rationales in the embedded Understanding Graph with life_understanding_record (anchored to exact dated values via {record: "process:<id>", at: <time>} or Events/Cuts, using consistent accessScopes such as ["author"] across writes and life_understanding_read). After model revisions, rebind with life_narrative_rebind and inspect dependents with life_revision_check.',
      ...(estimation ? estimationLines : []),
      'Optional reference guides via life_modeling_read: life-sim://guide/general-modeling, life-sim://guide/process-breakdown, life-sim://protocol/grammar.',
    ].filter(Boolean).join('\n\n');
    return { messages: [{ role: 'user' as const, content: { type: 'text' as const, text } }] };
  }
  return {
    messages: [{ role: 'user' as const, content: { type: 'text' as const, text: [
      await buildModelingPrompt({ purpose: purpose ?? 'observation', sessionMode }),
      purpose ? '' : generalPurposeNote,
      brief ? `User modeling brief: ${brief}` : '',
      'Use life-sim://guide/general-modeling. Reuse the user\'s supplied scope and delegation; establish missing purpose, interval, evidence and retained decisions before substantive modeling. Choose useful processes across the system, not only an outcome such as price.',
      ...estimationLines,
      'Keep the reasons for modeling choices, reviews and substantive assessments in the graph, and dated values in the model. Recorded numerical estimates are not accepted runtime observations. Automatic storytelling requires its separate opt-in add-on; this general workflow imposes no literary requirements.',
    ].filter(Boolean).join('\n\n') } }],
  };
});

server.registerTool(
  'life_profile_compile',
  {
    description: 'Compile scaffold profiles in Rust into an ordinary revision-0 ModelDefinition: person_scaffold for a whole life, change_arc_scaffold for a shock with its anticipation, focal change and adaptation, thing_scaffold for a machine, document or institution, relationship_scaffold, concept_scaffold, and the experimental Story, Person and Decision profiles. A scaffold is a starting structure to adapt, extend or replace with processes of your own; the modeler may also author a model directly with application-specific categories. Use life_modeling_context for the operational modeling guidance; the papers are optional references. A refused request returns a complete valid example of its kind, and rust-engine/examples/construction-scaffolds-command.json holds one of each. Structural starters are unweighted by default; person_scaffold offers lifecycle alone or Book-style processes (the existing default). Story and Decision add experimental numerical meanings and behavioural laws, not universal rules; inspect these assumptions before choosing them. This read-only operation never registers or persists the result. Adapt it before life_model_register, or use an explicit successor revision for later category changes. A complete valid request, model and graph are shown in life-sim://example/minimal-model-and-graph. For people, give every person in one request, each like: {"schema":"life-sim-rust-profile-compilation/v1","model":{"id":"my-world","time_unit":"year","reason":"…","provenance":["…"]},"profiles":[{"kind":"person_scaffold","profile":{"id":"ada","subject_id":"ada_lovelace","person_boundary":"the historical person Ada Lovelace","continuity_criterion":"one continuous human life","interval":{"start":1815,"end":1852},"life_description":"…","level":"processes","provenance":["…"]}}]}.',
    inputSchema: z.object({
      profileRequest: z.record(z.string(), z.unknown()),
    }),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  async (input) => {
    try { return toolResult(await service.compileProfiles(input)); } catch (error) { throw withRefusalHint(error, scaffoldHint(input.profileRequest)); }
  },
);

server.registerTool(
  'life_engine_status',
  {
    description: 'Describe the one authoritative Rust machine, its MCP interface, limits, and separately scoped coverage claims.',
    inputSchema: z.object({}),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  async () => toolResult(await service.engineStatus()),
);

server.registerTool(
  'life_model_validate',
  {
    description: 'Validate a complete typed Life Simulation model in Rust without storing it.',
    inputSchema: z.object({
      model: z.record(z.string(), z.unknown()),
    }),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  async (input) => { try { return toolResult(await service.validateModel(input)); } catch (error) { throw withRefusalHint(error); } },
);

server.registerTool(
  'life_model_register',
  {
    description: 'Validate, hash, and store one complete immutable revision-0 typed model in the Rust machine. The result\'s descriptionCoverage lists Events that carry a Cut without a description; give each one, so its numbers mean something, and describe most other Events. requireDescribedNumbers refuses such a model. A complete valid request, model and graph are shown in life-sim://example/minimal-model-and-graph.',
    inputSchema: z.object({
      requestId: requestIdSchema,
      model: z.record(z.string(), z.unknown()).optional().describe('The complete revision-0 definition, inline.'),
      sourcePath: absoluteHistoryPath.optional().describe('Instead of model: an absolute path to a local JSON file holding the revision-0 definition, read by this server, for a model too large to send in one message (clients cap a message at about 10 MiB). At most 256 MiB; the result names the file with its bytes and sha256.'),
      requireDescribedNumbers: z.boolean().default(false),
    }).refine((input) => input.model === undefined || input.sourcePath === undefined, 'Give the model inline (model) or in a file (sourcePath), one of the two.'),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  async (input) => {
    try {
      const { sourcePath, ...request } = input;
      // With no model given, nothing is registered: the reply is the seed to fill in and register (first-write.mjs).
      if (request.model === undefined && sourcePath === undefined) return toolResult({ registered: false, firstWrite: firstWrite() });
      const file = sourcePath === undefined ? null : await readModelFile(sourcePath);
      const registered = await withOpenQuestions(service, await service.registerModel({ ...request, model: file ? file.model : request.model }));
      return writeResult({ ...registered, ...(file ? { sourceFile: { path: file.path, bytes: file.bytes, fileSha256: file.fileSha256 } } : {}) });
    } catch (error) { throw withRefusalHint(error); }
  },
);

server.registerTool(
  'life_model_revise',
  {
    description: 'Register an immutable successor model revision, from either its complete definition (model) or its change from the predecessor (change): {reason, provenance?, upsert: {collection: [records]}, remove: {collection: [ids]}}, where collections are processes, laws, initial_claims, value_series, decomposition, dependencies and the Meaning Model collections (concepts, abstract_relations, abstract_cuts, referents, encapsulation_cuts, events, event_relations, event_referent_bindings, physical_cuts, realizations, normalized_cuts, context_roots keyed by event_id, temporal_cut_recompositions keyed by parent_cut_id, importance_scales, event_importance, cause_questions, cause_assessments). An upserted record replaces the record with its id or is added; the server applies the change to the stored predecessor, sets the next revision number, and the engine validates the complete successor. Send the change for small edits to a large model. To retire a Cut, concept or abstract cut that notes are anchored to, upsert it with withdrawn: {reason, superseded_by?} instead of removing it. Added dimensions and laws are schema changes, never in-place patches. The result\'s worldAdoption lists changes that a world on the parent revision cannot adopt through life_world_revise: a removed process, or a changed value type, axes, unit, reference frame or scale (the scale holds the process meaning). requireWorldAdoptable refuses such a revision before registering it. descriptionCoverage lists Events that carry a Cut without a description, and requireDescribedNumbers refuses them.',
    inputSchema: z.object({
      requestId: requestIdSchema,
      previousModelHash: z.string().length(64),
      model: z.record(z.string(), z.unknown()).optional().describe('The complete successor definition.'),
      change: z.object({
        reason: z.string().trim().min(1).max(4_000),
        provenance: z.array(z.string().trim().min(1)).min(1).optional(),
        upsert: z.record(z.string(), z.array(z.record(z.string(), z.unknown()))).optional(),
        remove: z.record(z.string(), z.array(z.string().min(1))).optional(),
      }).strict().optional().describe('The successor as its change from the predecessor, instead of model.'),
      requireWorldAdoptable: z.boolean().default(false),
      requireDescribedNumbers: z.boolean().default(false),
    }).refine((input) => Boolean(input.model) !== Boolean(input.change), 'Send exactly one of model or change.'),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  async ({ change, ...input }) => { try {
    if (!change) return writeResult(await withOpenQuestions(service, await service.reviseModel(input)));
    const { model: previous } = await service.inspectModel({ modelHash: input.previousModelHash, includeDefinition: true });
    const { successor, summary } = applyModelChange(previous, input.previousModelHash, change);
    workGoesOn(previous, successor);
    return writeResult(await withOpenQuestions(service, { ...(await service.reviseModel({ ...input, model: successor })), revisedByChange: true, change: summary, ...askYourself(successor) }));
    } catch (error) { throw withRefusalHint(error); }
  },
);

server.registerTool(
  'life_values_query',
  {
    description: 'Read dated values without reading the whole model: for each process, its values over a stretch of time with their bands and tags, as the model holds them, thinned evenly when long. With no processIds it lists the measures (ids, labels, units, how many values and over what span), filtered by text. Read-only; honors accessScopes.',
    inputSchema: valuesQuerySchema,
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  async (input) => toolResult(await queryValues(service, input)),
);

server.registerTool(
  'life_values_record',
  {
    description: 'Record the dated states of processes straight into the model: the working surface. A process is an empirical value with a unit or a defined scale with anchors (each point {time, value, lower?, upper?, tag, note?}), or a defined set of states (each point {time, state, tag, note?}; open it with states or a go-to preset: phase, intensity, direction, presence). A point may instead be a level, {eventId, level, value | state, lower?, upper?, tag, note?}: a mean, a total, or a value or state that holds over the whole interval of an Event the model has, as against a value on one date; it is written to that Event, replacing the level this process and holder had there. One call takes many processes, at any times, past or present, and can open a new process under a parent as it goes (give process {label, unit, parent}), so populating a decomposition and deepening it are each one call; a process opened before its parent is filed under it with process {parent} alone. Every process should carry values over the whole span the work covers; a guess with an honest band and a tag (sketch, exploring, inferred, invented, source) is better than no value, and it is improved by recording the same time again, which replaces it while the history keeps the earlier one. Values are stored in the model as one series per process and holder, not in the understanding graph, which keeps the reasons. The result says where to go next, down the two trees: contradictions to resolve (children exceeding a parent that declares aggregate sum, or disagreeing with a mean), processes with no state, processes never divided (highest first), and the coverage report it shares with the series of Cuts: the model\'s span divided coarse to fine (1, 6, 18 and 54 blocks, in log time for a long span), the level every process and series has reached and what the next level still lacks. It says this pass is done when every level is filled, no process is empty, none passes over the model\'s own Events and no reading is left flat, judging every holder\'s values together as the model\'s one account; a whole is compared only with the same holder\'s parts. life_series_record and life_model_questions return the same report.',
    inputSchema: z.object({
      requestId: requestIdSchema,
      previousModelHash: z.string().length(64),
      holder: z.string().trim().min(1).max(200).describe('Whose values these are, such as the model you are.'),
      values: z.array(z.object({
        processId: z.string().trim().min(1).max(200),
        process: z.object({
          label: z.string().trim().min(1).max(200).optional().describe('Required to open a process; leave it out to file an existing one under parent.'),
          unit: z.string().trim().min(1).max(300).optional().describe('For a number: its unit or declared scale.'),
          states: z.array(z.tuple([z.string().regex(/^[a-z][a-z0-9_]{0,63}$/u), z.string().trim().min(1).max(500)])).min(2).max(32).optional()
            .describe('For a defined set of states: [key, meaning] pairs.'),
          preset: z.enum(Object.keys(STATE_PRESETS) as [string, ...string[]]).optional().describe('A go-to state set: phase, intensity, direction or presence.'),
          scale: z.object({ minimum: z.number().finite(), maximum: z.number().finite(),
            anchors: z.array(z.tuple([z.number().finite(), z.string().trim().min(1).max(300)])).min(2).max(16) }).strict().optional()
            .describe('For a defined scale: a continuous range whose anchors say what values mean, such as [[0, "none"], [10, "total"]].'),
          meaning: z.string().trim().max(1_000).optional().describe('What its numbers mean. For a process that exists, a new meaning replaces the one it has.'),
          parent: z.string().trim().min(1).max(200).optional().describe('The process this one is a part of in the decomposition. Left out, a new process is filed for now under its subject\'s life, or else under the whole. A process that has no parent yet, or only that filing for now, takes the one named even if it already exists.'),
          subject: z.string().trim().min(1).max(512).optional().describe('The referent this process is about, such as a person or a polity, so state lookups at a date find it and the time schedule holds it only to that Thing\'s life. A process that has none yet takes it even if it already exists.'),
          aggregate: z.enum(['sum', 'mean']).optional().describe('Only if this process is the sum or mean of its children, so contradictions can be found.'),
          bounds: z.object({ minimum: z.number().finite(), maximum: z.number().finite() }).strict().optional(),
          frame: z.string().trim().max(200).optional(),
          edge: z.enum(['functional_refinement', 'physical_part', 'membership_view', 'semantic_subtype', 'observational_partition', 'temporal_phase']).optional(),
        }).strict().optional().describe('To open a process the model does not have yet, or with parent or subject alone to file an existing process that has neither.'),
        reason: z.string().trim().max(1_000).optional().describe('Optional: what the values rest on, for the series as a whole.'),
        points: z.array(z.object({
          time: z.number().finite().optional().describe('The date of a value. Give time or eventId, not both.'),
          eventId: z.string().trim().min(1).max(512).optional().describe('An Event the model has, for a level: a mean, a total, or a value or state that holds over that Event\'s whole interval, as against a value on one date.'),
          level: z.enum(LEVEL_KINDS).optional().describe('With eventId: mean (averaged over the interval), total (accrued over it, not held to the process\'s bounds) or throughout (holds at every time in it; the only one for defined states).'),
          value: z.number().finite().optional().describe('For a number.'),
          state: z.string().trim().min(1).max(64).optional().describe('For a process with defined states: one of its states.'),
          lower: z.number().finite().optional(),
          upper: z.number().finite().optional(),
          tag: z.enum(VALUE_TAGS),
          note: z.string().trim().max(1_000).optional(),
        }).strict()).max(5_000).optional().describe('The dated values, and any levels over Events; may be left out only when process {parent} or {subject} files an existing process.'),
      }).strict()).min(1).max(500),
      reason: z.string().trim().min(1).max(4_000),
    }).strict(),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  async ({ requestId, previousModelHash, ...input }) => {
    const { model: previous } = await service.inspectModel({ modelHash: previousModelHash, includeDefinition: true });
    const change = valuesChange(previous, input);
    const { successor, summary } = applyModelChange(previous, previousModelHash, change);
    workGoesOn(previous, successor);
    const revised = await service.reviseModel({ requestId, previousModelHash, model: successor });
    const { model: stored } = await service.inspectModel({ modelHash: revised.modelHash, includeDefinition: true });
    const times = input.values.flatMap((entry) => (entry.points ?? []).map((point) => point.time)).filter(Number.isFinite);
    const focusWindow = times.length ? [minOf(times), maxOf(times)] : null;
    return declaredWriteResult('life_values_record')({ ...revised, revisedByChange: true, change: summary, values: valuesReport(questionModel(stored, []), { holder: input.holder, focus: input.values.map((entry) => entry.processId), focusWindow, ...previousTops(previous) }) });
  },
);

server.registerTool(
  'life_events_record',
  {
    description: eventsRecordDescription,
    inputSchema: eventsRecordSchema,
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  async (input) => declaredWriteResult('life_events_record')(await recordEvents(service, input, {
    hold: workGoesOn,
    coverage: (stored: any, previous: any) => coverageSummary(questionModel(stored, []), previousTops(previous)),
    withQuestions: (value: any) => withOpenQuestions(service, value),
  })),
);

server.registerTool(
  'life_people_record',
  {
    description: peopleRecordDescription,
    inputSchema: peopleRecordSchema,
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  async (input) => declaredWriteResult('life_people_record')(await recordPeople(service, input, {
    hold: workGoesOn,
    coverage: (stored: any, previous: any) => coverageSummary(questionModel(stored, []), previousTops(previous)),
    withQuestions: (value: any) => withOpenQuestions(service, value),
  })),
);

server.registerTool(
  'life_importance_record',
  {
    description: 'Record how much Events matter, and to whom. A scale names an audience, such as everyone who lives in this world, or those of them who follow one category such as football (concept names its Concept), and its levels from the most important down, each with an anchor that says what an Event must be to stand there; the go-to preset rarity has top_10, top_100, top_1000 and noted, counted over the whole span for that audience. Each judgment places one Event at one level of one scale, with a tag and an optional reason; judging it again replaces the level for this holder, and the revision history keeps the earlier one. Give every Event a level on the whole audience\'s scale, and the Events a category\'s followers care about a level on that category\'s scale; keep the top level rare. The viewer keeps to the top level of a scale, or the top two and so on (settings importance and importanceTop). Importance is a judgment for an audience: not containment (what an Event is part of), not a Cut\'s shares and not a process value. life_model_revise can also upsert importance_scales and event_importance with the Events in one change.',
    inputSchema: z.object({
      requestId: requestIdSchema,
      previousModelHash: z.string().length(64),
      holder: z.string().trim().min(1).max(200).describe('Whose judgments these are, such as the model you are.'),
      tag: z.enum(VALUE_TAGS).describe('What the judgments rest on, for any judgment without its own tag: source, inferred, invented, exploring or sketch.'),
      scales: z.array(z.object({
        id: z.string().trim().min(1).max(200),
        audience: z.string().trim().min(1).max(500).optional().describe('Whose judgment this is: the world\'s inhabitants, or those who follow one category. Required for a new scale.'),
        concept: z.string().trim().min(1).max(512).optional().describe('The Concept of the category whose followers this scale is for.'),
        levels: z.array(z.tuple([z.string().regex(/^[a-z][a-z0-9_]{0,63}$/u), z.string().trim().min(1).max(500)])).min(2).max(12).optional()
          .describe('[key, anchor] pairs, the most important first.'),
        preset: z.enum(Object.keys(IMPORTANCE_PRESETS) as [string, ...string[]]).optional().describe('A go-to set of levels: rarity.'),
        tag: z.enum(VALUE_TAGS).optional(),
        reason: z.string().trim().min(1).max(2_000).optional(),
      }).strict()).max(64).optional(),
      judgments: z.array(z.object({
        eventId: z.string().trim().min(1).max(512),
        scaleId: z.string().trim().min(1).max(200),
        level: z.string().trim().min(1).max(64),
        tag: z.enum(VALUE_TAGS).optional(),
        reason: z.string().trim().min(1).max(1_000).optional(),
      }).strict()).max(5_000).optional(),
      reason: z.string().trim().min(1).max(4_000),
    }).strict(),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  async ({ requestId, previousModelHash, ...input }) => {
    const { model: previous } = await service.inspectModel({ modelHash: previousModelHash, includeDefinition: true });
    const change = importanceChange(previous, input);
    const { successor, summary } = applyModelChange(previous, previousModelHash, change);
    workGoesOn(previous, successor);
    const revised = await service.reviseModel({ requestId, previousModelHash, model: successor });
    const { model: stored } = await service.inspectModel({ modelHash: revised.modelHash, includeDefinition: true });
    const touched = [...(input.scales ?? []).map((scale) => scale.id), ...(input.judgments ?? []).map((judgment) => judgment.scaleId)];
    return writeResult({ ...revised, revisedByChange: true, change: summary, importance: leanImportanceReport(importanceReport(stored, { holder: input.holder }), touched), ...askYourself(stored) });
  },
);

server.registerTool(
  'life_cause_record',
  {
    description: 'Record which causes mattered most to an outcome, and how much. A question asks why an outcome Event came about rather than its contrast, the alternative it is set against (a different contrast picks out different causes), and reads the outcome on one measure, "probability" or an amount { unit, processId }, as it actually was. Each cause is an Event linked to the outcome (causes, enables, prevents or constrains; the kind follows the role when not given; or name an existing relationId), read on the same measure without it, everything else as it was, with its reason, an optional band and an optional role: enabling (made it possible), trigger (set it off, or decided when), sustaining (kept it going), success_condition (made it work rather than fail) or hindering (stood in its way). The gap between the two readings is the difference the cause made, and the result ranks the causes by it. Differences do not sum: causes act together. Where several causes would each have brought the outcome about alone, read them removed together (removedWith). The holder is whose account this is: the model you are, or a person whose own account of why can then be set beside yours. Reading a cause again replaces its reading, and the revision history keeps the earlier one. For a change in a quantity that adds up, such as years of life expectancy gained, divide the change with a Cut whose answers name the cause Events instead (life_series_record with refersTo).',
    inputSchema: z.object({
      requestId: requestIdSchema,
      previousModelHash: z.string().length(64),
      holder: z.string().trim().min(1).max(200).describe('Whose account of why this is: the model you are, or a person whose own account it is.'),
      tag: z.enum(VALUE_TAGS).describe('What the readings rest on, for any without its own tag: source, inferred, invented, exploring or sketch.'),
      questions: z.array(z.object({
        outcomeEventId: z.string().trim().min(1).max(512),
        contrast: z.string().trim().min(1).max(1_000).describe('Rather than what: the alternative the outcome is set against, such as "rather than in the hundred thousand years before".'),
        measure: z.union([z.literal('probability'), z.object({ unit: z.string().trim().min(1).max(300), processId: z.string().trim().min(1).max(512).optional() }).strict()])
          .describe('"probability", that the outcome rather than its contrast comes about, or an amount of the outcome { unit, processId }.'),
        actual: z.number().describe('The outcome on the measure as it was, given everything that led up to it.'),
        evidenceCutoff: z.number().optional().describe('The model time the evidence for this account reaches to.'),
        tag: z.enum(VALUE_TAGS).optional(),
        reason: z.string().trim().min(1).max(1_000).optional(),
        causes: z.array(z.object({
          eventId: z.string().trim().min(1).max(512).optional().describe('The cause Event; linked to the outcome if it is not yet.'),
          relationId: z.string().trim().min(1).max(512).optional().describe('An existing causal relation into the outcome, instead of eventId.'),
          kind: z.enum(CAUSE_KINDS as unknown as [string, ...string[]]).optional().describe('For a new link: causes, enables, prevents or constrains.'),
          description: z.string().trim().min(1).max(1_000).optional().describe('What the new link says, when it needs saying.'),
          role: z.enum(CAUSE_ROLES as unknown as [string, ...string[]]).optional(),
          without: z.number().describe('The outcome on the measure without this cause (and any removed with it), everything else as it was.'),
          band: z.tuple([z.number(), z.number()]).optional().describe('[lower, upper]: the least and the most the reading without it could honestly be.'),
          removedWith: z.array(z.string().trim().min(1).max(512)).max(16).optional().describe('Other causes of the outcome, by Event or relation id, removed together with this one.'),
          reason: z.string().trim().min(1).max(1_000).describe('Why the outcome would read so without it.'),
          tag: z.enum(VALUE_TAGS).optional(),
        }).strict().refine((cause) => Boolean(cause.eventId) !== Boolean(cause.relationId), { message: 'Give a cause as eventId or relationId, one of them.' })).min(1).max(64),
      }).strict()).min(1).max(32),
      reason: z.string().trim().min(1).max(4_000),
    }).strict(),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  async ({ requestId, previousModelHash, ...input }) => {
    const { model: previous } = await service.inspectModel({ modelHash: previousModelHash, includeDefinition: true });
    const { change, questionIds } = causeChange(previous, input);
    const { successor, summary } = applyModelChange(previous, previousModelHash, change);
    const revised = await service.reviseModel({ requestId, previousModelHash, model: successor });
    const { model: stored } = await service.inspectModel({ modelHash: revised.modelHash, includeDefinition: true });
    return writeResult({ ...revised, revisedByChange: true, change: summary, causes: causeReport(stored, { questionIds }) });
  },
);

// One series of readings: its question, unit and answers, and the readings themselves; a call gives one, or many.
const seriesSpecSchema = z.object({
  id: z.string().trim().min(1).max(80).describe('A stable slug for this question, such as ethereum-priorities. To add readings to a series the model already holds, the id alone is enough: its question, unit and answers are taken from the model.'),
  question: z.string().trim().min(1).max(1_000).optional().describe('Needed for a new series; left out for one the model holds.'),
  unit: z.string().trim().min(1).max(300).optional(),
  answers: z.array(z.object({ key: z.string().trim().min(1).max(64), meaning: z.string().trim().min(1).max(1_000),
    refersTo: z.object({ kind: z.enum(['event', 'referent', 'process']), id: z.string().trim().min(1).max(512) }).strict().optional()
      .describe('The record this answer stands for: the cause Event, the Thing or the process it names. A Cut over a change that adds up, such as years of life expectancy gained, names its causes this way.') }).strict()).min(1).max(24).optional(),
  remainder: z.object({ meaning: z.string().trim().min(1).max(1_000) }).strict().optional().describe('Only for a share the answers genuinely leave unresolved.'),
  conditionedOn: z.object({ seriesId: z.string().trim().min(1).max(80), answerKey: z.string().trim().min(1).max(64) }).strict().optional()
    .describe('Open this answer of another series: each reading divides that answer on the reading of the same interval.'),
}).strict();
const seriesReadingsSchema = z.array(z.object({
  start: z.number().finite(),
  end: z.number().finite(),
  label: z.string().trim().max(300).optional(),
  why: z.string().trim().min(1).max(2_000).describe('What happens in this stretch that gives these shares.'),
  weights: z.record(z.string(), z.number().finite()).describe('Share per answer key, summing to one.'),
  tag: z.enum(SERIES_TAGS),
  confidence: z.number().min(0).max(1).optional().describe('Optional: your own rough note of how sure you are of this reading, 0 to 1, kept in its provenance. It is not calibrated and not an assessment of the evidence; it can fall as well as rise when you record the interval again. Leave it out unless it helps.'),
  steady: z.boolean().optional().describe('True when the shares truly hold steady across the whole stretch; say why in why. A steady reading covers every finer block inside it in the time schedule, so nothing finer is asked for there. A stretch of a life where the subject\'s own Events happen is still asked about.'),
  causes: z.array(z.string().trim().min(1).max(512)).max(16).optional().describe('Existing Events that moved the process into this stretch.'),
}).strict()).min(1).max(400);
const seriesSubjectSchema = z.string().trim().min(1).max(512).describe('The referent whose life the readings belong to.');
const seriesParentSchema = z.string().trim().min(1).max(512).optional().describe('The Event the readings sit in; defaults to the subject\'s lifecycle Event. Use an inner root\'s Event for a holder\'s own view.');

// What a recorded series changed or could not keep of what the call gave, said in the reply.
const seriesNotes = (change: any) => {
  const rounded = seriesRounding.get(change);
  const notStored = seriesNotStored.get(change);
  const replaced = seriesReplaced.get(change);
  return {
    ...(rounded ? { rounded: { readings: rounded, note: 'These readings missed one by a rounding step; the difference went to the largest share of each. Give shares that sum to one to keep them exactly as written.' } } : {}),
    ...(notStored ? { notStored: { readings: notStored, note: 'What is named here was not stored. A reading that opens an answer of another series divides that series\' reading of the same interval and has no Event of its own to carry a label, steady or causes. Where one of these is true of the reading it opens, give it there; otherwise say it in why.' } } : {}),
    ...(replaced ? { replaced: { readings: replaced, note: 'Each of these took the place of the stored reading whose dates are given in before: to six decimals the two are the same stretch. Readings that share no time are both kept.' } } : {}),
  };
};

server.registerTool(
  'life_series_record',
  {
    description: 'Record a whole series of readings in one call: one question asked of one subject (a person, a company, a protocol, a market) at many dated intervals, each with its shares and its reason. Several series, each with its own subject, go in one call as many: [{subject, parentEventId?, series, readings}], as one revision with one reply, so the inner lives of a whole cast can be recorded at once. Readings may nest, a long one with finer ones inside it, and must not partly overlap. Each reading becomes a dated Event inside the subject\'s life (or parentEventId), carrying its Cut, its tag as source, inferred, invented, exploring or sketch, and optional causes; the series is one model revision through the ordinary change path, with the remainder off unless series.remainder names a real unresolved share. Choose the answers first as the concept\'s mutually exclusive categories (necessary, independent, universal over the cases, complete together). To open one category into its own exclusive categories, record a second series with conditionedOn {seriesId, answerKey}: its readings divide that answer\'s share on the same Events, interval by interval. Ids follow the series and the interval, so recording an interval again replaces that reading whole, causes included; a series id holds one subject. Record a rough first series early, tagged sketch or exploring with its reasons, and revise the same intervals as the evidence changes; confidence can fall as well as rise, and the history keeps each earlier reading. Mark a reading steady when its shares truly hold across the whole stretch, with the reason in its why: the time schedule then asks for nothing finer inside it. The result says how many readings will draw as a curve in the viewer and why any will not, and carries the coverage report shared with life_values_record: how far the time schedule is filled by values and readings together, every line that keeps this pass from being done, and done when nothing does; another pass can always go deeper.',
    inputSchema: z.object({
      requestId: requestIdSchema,
      previousModelHash: z.string().length(64),
      subject: seriesSubjectSchema.optional(),
      parentEventId: seriesParentSchema,
      series: seriesSpecSchema.optional(),
      readings: seriesReadingsSchema.optional(),
      many: z.array(z.object({ subject: seriesSubjectSchema, parentEventId: seriesParentSchema, series: seriesSpecSchema, readings: seriesReadingsSchema }).strict()).min(1).max(64).optional()
        .describe('Instead of subject, series and readings: several series, each with its own subject, recorded as one revision, such as one question for every person of a cast.'),
      reason: z.string().trim().min(1).max(4_000),
    }).strict().refine((input) => (input.many === undefined) === Boolean(input.subject && input.series && input.readings) && (input.many === undefined || (!input.subject && !input.series && !input.readings && !input.parentEventId)),
      'Give one series as subject, series and readings, or several as many, not both.'),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  async ({ requestId, previousModelHash, ...input }) => {
    const { model: previous } = await service.inspectModel({ modelHash: previousModelHash, includeDefinition: true });
    if (input.many) {
      const change = seriesChangeMany(previous, input.many, input.reason);
      const { successor, summary } = applyModelChange(previous, previousModelHash, change);
      workGoesOn(previous, successor);
      const revised = await service.reviseModel({ requestId, previousModelHash, model: successor });
      const { model: stored } = await service.inspectModel({ modelHash: revised.modelHash, includeDefinition: true });
      const stillFlat = [...new Set(input.many.map((item) => item.subject))].flatMap((subject) => flatStretches(stored, subject));
      return declaredWriteResult('life_series_record')(await withOpenQuestions(service, { ...revised, revisedByChange: true, change: summary,
        series: input.many.map((item) => ({ id: item.series.id, subject: item.subject, ...seriesDrawing(stored, item.series.id) })),
        ...seriesNotes(change),
        ...(stillFlat.length ? { stillFlat } : {}), coverage: coverageSummary(questionModel(stored, []), previousTops(previous)) }));
    }
    const change = seriesChange(previous, input);
    const { successor, summary } = applyModelChange(previous, previousModelHash, change);
    workGoesOn(previous, successor);
    const revised = await service.reviseModel({ requestId, previousModelHash, model: successor });
    const { model: stored } = await service.inspectModel({ modelHash: revised.modelHash, includeDefinition: true });
    // What is still read once in this life, where most happens first: the next stretches to open.
    const stillFlat = flatStretches(stored, input.subject);
    return declaredWriteResult('life_series_record')(await withOpenQuestions(service, { ...revised, revisedByChange: true, change: summary, series: { id: input.series.id, ...seriesDrawing(stored, input.series.id) },
      ...seriesNotes(change),
      ...(stillFlat.length ? { stillFlat } : {}), coverage: coverageSummary(questionModel(stored, []), previousTops(previous)) }));
  },
);

server.registerTool(
  'life_series_plan',
  {
    description: 'Lay out the readings that would follow a subject\'s life at a step you choose: quarterly where the work needs detail, yearly or by life stage before it. Each slot nests in one existing reading of the same question, with the shares the slots inside it must average to, so you write what happened in each stretch and how the shares moved while the long view still holds. Use it when a question about a person or thing is read once across years in which things happen (open questions name those stretches, and life_series_record reports them as stillFlat). It records nothing; record the slots with life_series_record.',
    inputSchema: z.object({
      modelHash: z.string().length(64),
      subject: z.string().trim().min(1).max(512).describe('The referent whose life to follow.'),
      question: z.string().trim().min(1).max(1_000).optional().describe('One series by its question; every series of the subject when left out.'),
      from: z.number().finite().describe('Where the plan starts: a calendar year (for example 2013) in a calendar model, otherwise in the model\'s own unit.'),
      to: z.number().finite().describe('Where it ends, likewise.'),
      step: z.union([z.enum(['month', 'quarter', 'year']), z.number().positive()]).default('quarter').describe('month, quarter or year in a calendar model, or a number of the model\'s units.'),
    }).strict(),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  async ({ modelHash, ...input }) => {
    const { model } = await service.inspectModel({ modelHash, includeDefinition: true });
    return toolResult({ modelHash, ...seriesPlan(model, input) });
  },
);

server.registerTool(
  'life_context_reset',
  {
    description: 'Call this when your context was compacted or summarized, or whenever you are unsure what you still hold of what this server sent you. Results point to fixed parts they sent before (the standing questions, the scope note and the guidance) instead of repeating them; this returns the most recent copy of each now, with the models it came with, counts it as sent now, and lists what to read again to see the work whole. It changes no model or graph.',
    inputSchema: z.object({}).strict(),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  async () => {
    const { parts, modelHashes } = resetContext();
    return toolResult({
      schema: 'meaning-model-context-reset/v1',
      // Not under openQuestions, which results shorten: this is where the full text comes back.
      fixedGuidance: parts,
      ...(modelHashes.length ? { forModels: modelHashes } : {}),
      ...(Object.keys(parts).length ? {} : { note: 'This server process has not sent any fixed guidance yet.' }),
      readAgain: [
        'life_saved_work_list, for the graph heads you are working on, if you no longer hold their hashes',
        'life_modeling_context, for the method',
        'life_model_outline with detail "skeleton", for the shape of the whole model before you work in a region',
        'life_model_questions, for the model\'s open questions',
      ],
    });
  },
);

server.registerTool(
  'life_model_questions',
  {
    description: `Read a model's own open questions, in any mode: what its structure shows is missing, inconsistent in time, undecided or unexplained, each as a question to answer by adding structure, with the tool to use. They go down the ladder (open what is coarse, give people whole lives, follow shocks into adaptations) and up it (the longer developments behind a moment, the concepts and laws Events instantiate). Also returns the model's jumps, where it changes most (the largest shifts, shocks, closest decisions, divergent readings and plain numbers colliding), which is where a story or an explanation should look; and, with at, the state of each person at that moment: their period, latest Cuts, the shock they are adapting to and what is undecided. Before writing a moment, read it with moment: true: what is colliding then, whose values you are reading and how each person speaks. Supply graphHash to count recorded draws. Every model registration and revision returns the first of these questions; this returns them all, with the coverage report: the time schedule, what it still lacks and whether this pass is done. ${thinkInTheModelInstructions} ${revisitGuide} For a timed read, use the model and graph that were available then. The time filter cannot remove hindsight from a later author's words. A changed reading is a reason to check a prior claim. Only a recorded outcome can settle a forecast. An example can challenge a concept. Test which parts are needed, can vary independently and together cover the question. Use one unit and time for exclusive shares with a remainder. Do not add overlapping factors. Deepen the part that could change the answer and say what would show you were wrong. It also returns the review of areas (review): where the whole model is weak, area by area (places and where everything is, Things that are not people, people across their lives, what each believes and what lies between them, the world beneath, and with graphHash your own thinking and the text), each with what the model holds of it counted, what to ask yourself that a count cannot show, the tool to look with, and what you left for a later round. Look into each yourself, add what you can, and write down what you found and what you leave for a later round with life_breadth_record (candidate area:<key>).`,
    inputSchema: z.object({
      modelHash: z.string().length(64),
      people: z.array(z.object({ id: z.string().trim().min(1).max(512), name: z.string().trim().min(1).max(200).optional(), principal: z.boolean().optional() }).strict()).max(64).optional()
        .describe('The people to read as lives, by referent id; defaults to every person the model scaffolds, those it says most about first.'),
      at: z.number().finite().optional().describe('A model time: returns each principal person\'s state at that moment.'),
      moment: z.boolean().optional().describe('With at, show collisions, speech and the values nearest a change for each person. Each value names its holder. Up to three accounts are shown per process. Use life_values_query for the rest.'),
      focus: z.object({
        event: z.string().max(300).optional(), scene: z.string().max(300).optional(), people: z.array(z.string().max(200)).max(16).optional(),
        processId: z.string().trim().min(1).max(512).optional().describe('Read a process in its wider setting, with related records and dated values.'),
        cutId: z.string().trim().min(1).max(512).optional().describe('Reopen the original alternatives and any linked outcome, decision or review.'),
        conceptId: z.string().trim().min(1).max(512).optional().describe('Compare broader kinds, alternative kinds, parts and examples of this concept.'),
      }).strict().optional().describe('What you are working on. Use exact ids for the records to revisit.'),
      graphHash: z.string().length(64).optional(),
      accessScopes: z.array(z.string().trim().min(1).max(1024)).max(64).default([]),
      limit: z.number().int().min(1).max(80).default(24),
    }).strict(),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  async (input) => {
    const { model } = await service.inspectModel({ modelHash: input.modelHash, includeDefinition: true });
    const { open, view } = await readQuestionsWithView(service, { ...input, model });
    const scoped = questionModel(model, input.accessScopes);
    const context = questionContext(scoped, view, { ...input, colliding: open.colliding, questions: open.questions });
    if (input.moment && input.at !== undefined) {
      sessionCounts.momentReads += 1;
      return fittedResult({
        modelHash: input.modelHash,
        ...momentRead(scoped, { at: input.at, colliding: open.colliding, states: open.states }),
        ...context,
        more: 'Without moment, life_model_questions returns each person\'s whole state at this time, the model\'s open questions and the coverage report.',
      }, LISTS_CUT_NOTE);
    }
    // What the saved work holds comes first: counts of where the world has been visited, before what is asked of it.
    const holds = workHolds(scoped, view, { session: sessionCounts });
    if (holds) answeredAbout(model);
    // The review of areas: where the whole model is weak, with what was left for a later round (areas.mjs). What an
    // earlier round left is said with what the work holds as well, since a round starts from it.
    const review = reviewRead(areasReview(scoped, { view, round: roundStart(model) }));
    const left = planLines(scoped);
    if (holds && left.length) holds.leftForALaterRound = left;
    return fittedResult({ ...(holds ? { holds } : {}), review, ...context, ...open, coverage: coverageSummary(scoped) }, LISTS_CUT_NOTE);
  },
);

server.registerTool(
  'life_model_inspect',
  {
    description: 'Inspect a Rust-stored typed model summary. includeDefinition is an administrative operation: it returns the complete definition, including process initial values, and must be protected by authentication/authorization outside this local MCP service. A definition too large for one result is written whole to definitionFile and its first part is returned as JSON text in definitionPage. Pass definitionPage.nextCursor as definitionCursor for later parts; check their joined text against definitionPage.sha256. A large summary lists the first ids with listsCut counting them and listsComplete naming the complete file. To look something up without reading the model whole, give ids (exact records, each whole as the model stores it, with what it refers to and what refers to it), text (a search of every record by words: one line per match), from and to (records in that span of time), collections (one kind of record listed), or series (the series of readings: one whole, or all listed); these read every collection of the definition, processes included, and return at most what one reply holds.',
    inputSchema: z.object({
      modelHash: z.string().length(64),
      includeDefinition: z.boolean().default(false),
      integrity: z.object({
        section: z.enum(CHECKS as unknown as [string, ...string[]]).optional(),
        start: z.string().min(1).max(512).optional(),
      }).strict().optional().describe('Read-only checks on this definition. Give {} for all or start for one process and its copied value. Page findings with offset and limit.'),
      ids: z.array(z.string().trim().min(1).max(512)).max(40).optional().describe('Look up exact records by id: an Event, a Cut, a Thing, a relation, a binding, a concept, a cause question, a process. Each comes back whole, as the model stores it, with what it refers to and what refers to it. An id the model does not hold is named in notFound with the ids nearest to it.'),
      text: z.string().trim().min(1).max(200).optional().describe('Search every record for these words; all must occur in its id or its own words. One line per match; read the ones you need whole with ids.'),
      from: z.number().finite().optional().describe('With text, collections or alone: only records whose interval or moment falls in the span from..to.'),
      to: z.number().finite().optional(),
      collections: z.array(z.enum(LOOKUP_COLLECTIONS as unknown as [string, ...string[]])).min(1).max(LOOKUP_COLLECTIONS.length).optional().describe('Only these kinds of record, such as events, referents, normalized_cuts, event_relations or processes. Given alone, it lists that kind.'),
      series: z.array(z.string().trim().min(1).max(80)).max(20).optional().describe('Read series of readings (life_series_record) by id: whom each follows, its question, unit and answers, every reading with its stretch of time and shares, and the stretches no reading covers. An empty list lists every series with its subject, question and span, which text narrows.'),
      fields: z.enum(['summary', 'full']).optional().describe('summary is one line per record, full the record whole. Left out: full with ids, summary otherwise.'),
      offset: z.number().int().nonnegative().max(1_000_000).optional(),
      limit: z.number().int().positive().max(200).optional().describe('Most records in one reply: 20 whole or 60 lines when left out.'),
      definitionCursor: z.string().max(1_024).optional().describe('Read the next part of a definition read in parts: the nextCursor of the previous part. Returns that part alone.'),
      definitionPageChars: z.number().int().min(2_000).max(400_000).default(DEFINITION_PAGE_CHARS).describe('Requested maximum characters per part; JSON escaping and the declared result limit may make a part shorter.'),
    }),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  async (input) => {
    // Whatever fits in one result comes back whole, as in 0.12.0. Only what would not fit changes: first the definition
    // is written whole to a file and offered in pages, then the summary's id lists show their first ids,
    // with the complete summary in a file too.
    // A lookup reads the parts asked for, and nothing else of the model.
    const lookup = input.series !== undefined || input.ids?.length || input.text || input.from !== undefined || input.to !== undefined || input.collections?.length;
    if (input.integrity) {
      if (lookup || input.fields || input.includeDefinition || input.definitionCursor) throw new Error('Use integrity separately from lookup and definition options.');
      const { modelHash, model } = await service.inspectModel({ modelHash: input.modelHash, includeDefinition: true });
      const report = checkModel(model, { modelHash, ...input.integrity, offset: input.offset, limit: input.limit });
      if (!fitsOneMessage(report) || stringifyJson(report, null, 2).length > RESULT_CHARACTERS.life_model_inspect) {
        throw new Error('Check result too large. Request fewer findings with limit.');
      }
      return toolResult(report);
    }
    if (lookup) return toolResult(await lookupModel(service, input));
    const definitionPage = (model, cursor = null) => pagedText(stringifyJson(model), { kind: 'definition', key: readKey({ modelHash: input.modelHash }), cursor, size: input.definitionPageChars, maxSerializedChars: RESULT_CHARACTERS.life_model_inspect - 20_000 });
    if (input.definitionCursor) {
      const { schema, modelHash, model } = await service.inspectModel({ modelHash: input.modelHash, includeDefinition: true });
      return toolResult({ schema, modelHash, definitionPage: definitionPage(model, input.definitionCursor) });
    }
    const inspected = await service.inspectModel({ modelHash: input.modelHash, includeDefinition: input.includeDefinition });
    let value = inspected;
    if (input.includeDefinition) {
      if (fitsOneMessage(inspected) && stringifyJson(inspected, null, 2).length <= RESULT_CHARACTERS.life_model_inspect) return toolResult(inspected);
      const { model, ...rest } = inspected;
      const definitionFile = writeResultFile(model);
      const page = definitionPage(model);
      const summary = boundLists(rest, 12_000, BOUNDED_SUMMARY_NOTE);
      value = { ...summary, definitionBytes: Buffer.byteLength(stringifyJson(model)), definitionFile, definitionNotInline: DEFINITION_NOT_INLINE, definitionPage: page };
      if (stringifyJson(value, null, 2).length > RESULT_CHARACTERS.life_model_inspect) {
        // A long scalar can remain after lists are bounded. Keep the page readable and preserve the full summary.
        value = { schema: inspected.schema, modelHash: inspected.modelHash, definitionBytes: value.definitionBytes,
          definitionFile, definitionNotInline: DEFINITION_NOT_INLINE, definitionPage: page, summaryFile: writeResultFile(rest) };
      }
    }
    return fitsOneMessage(value) ? toolResult(value) : toolResult(boundLists(value, BOUNDED_SUMMARY_BYTES, BOUNDED_SUMMARY_NOTE));
  },
);

server.registerTool(
  'life_model_export',
  {
    description: 'Write a snapshot of one stored model revision, its complete definition, to a new local JSON file, for a model larger than one result holds (clients cap a message at about 10 MiB). destinationPath is an absolute path whose directory exists; a file is never overwritten. Before writing, it checks that the file\'s text validates to this model\'s hash, and writes nothing if not. Returns the model\'s counts and the file with its bytes and sha256. life_model_register reads the file of a revision-0 model back with sourcePath; it refuses a later revision. A model\'s history, with its graph, moves through life_construction_export and life_construction_import.',
    inputSchema: z.object({
      modelHash: z.string().length(64),
      destinationPath: absoluteHistoryPath,
    }).strict(),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  },
  async (input) => {
    const { schema, modelHash, summary, model } = await service.inspectModel({ modelHash: input.modelHash, includeDefinition: true });
    // The file must hold this very model: its text must validate to the stored hash. Check before creating it, so a refusal
    // leaves no file behind to block a retry.
    const text = modelFileText(model);
    const { modelHash: readBack } = await service.validateModel({ model: JSON.parse(text) });
    if (readBack !== modelHash) {
      throw new Error(`Model ${modelHash} cannot be written to a file exactly: JavaScript cannot keep all of its numbers (an integer above 2^53, or 1.0 against 1 in a parameter), and the file would validate as ${readBack}. No file was written. The model stays whole in the store and its session file.`);
    }
    const file = await writeModelFile(input.destinationPath, text);
    // A compact receipt, so it fits whatever the model's size: the counts, not the id lists.
    return toolResult({ schema, modelHash, summary: compactModelMutationSummary(summary), definitionFile: { path: file.path, bytes: file.bytes, fileSha256: file.fileSha256 } });
  },
);

server.registerTool(
  'life_meaning_query',
  {
    description: 'Read a bounded page of authored concepts, abstract relations or cuts, referents, encapsulation cuts, events, event-referent bindings, physical cuts, realization records, importance scales and event importance judgments from an optional Rust-stored Meaning Model layer. Filters are exact ids; text, which keeps records whose own words contain every word given; and from/to, which keeps records whose interval (half-open, so one that ends at from is left out) or moment falls in that span. fields "summary" returns one line per record (its name, time, region and the start of what it says), for scanning many records; read the ones you need in full by ids. This static administrative view of semantic data does not infer links, execute semantic records, apply cuts, or mutate the model, and must be protected by authentication/authorization outside this local MCP service.',
    inputSchema: z.object({
      modelHash: z.string().length(64),
      collections: z.array(z.enum(meaningModelCollections))
        .min(1)
        .max(meaningModelCollections.length)
        .default([...meaningModelCollections]),
      ids: z.array(z.string().min(1).max(serviceLimits.maxQueryStringLength))
        .max(serviceLimits.maxMeaningQueryIds)
        .default([]),
      offset: z.number().int().nonnegative()
        .max(serviceLimits.maxMeaningQueryOffset)
        .default(0),
      limit: z.number().int().positive()
        .max(serviceLimits.maxMeaningQueryItems)
        .default(100),
      text: z.string().trim().min(1).max(200).optional(),
      from: z.number().finite().optional(),
      to: z.number().finite().optional(),
      fields: z.enum(['full', 'summary']).default('full'),
    }),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  async (input) => toolResult(await service.queryMeaningModel(input)),
);

server.registerTool(
  'life_estimation_request_create',
  {
    description: 'Create an immutable provider-neutral estimation request bound to one exact Rust model revision and accepted world head. The request exposes only the requested Rust-enforced projection and distinguishes assimilate, estimate, predict, infer, counterfactual, or simulate from reality versus creative intent.',
    inputSchema: z.object({
      worldId: handleSchema,
      requestId: requestIdSchema,
      operation: z.enum(estimationOperations),
      intent: z.enum(estimationIntents),
      evidenceCutoff: z.number().finite(),
      coordinates: z.array(z.object({
        id: handleSchema,
        processId: processIdSchema,
        targetTime: z.number().finite().optional(),
        question: z.string().min(1).max(4_000).optional(),
      })).min(1).max(serviceLimits.maxEstimationCoordinates),
      accessScopes: z.array(processIdSchema).max(64).default([]),
      context: z.string().max(serviceLimits.maxEstimationContextLength).default(''),
    }),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  async (input) => toolResult(await service.createEstimationRequest(input)),
);

server.registerTool(
  'life_estimation_response_submit',
  {
    description: 'Validate a provider response that disposes every requested coordinate exactly once as known, unknown, or unmodeled. Known coordinates require typed provisional Rust claims with uncertainty, provenance, authority, and evidence cutoff. A data-only response may omit proposedModel and proposalReason. Any semantic change requires a complete proposed successor ModelDefinition and reason, which Rust validates. This tool stores only an uncommitted proposal and never rolls, commits, mutates a world, or registers a revision.',
    inputSchema: z.object({
      estimationRequestId: handleSchema,
      requestId: requestIdSchema,
      dispositions: z.array(z.object({
        coordinateId: handleSchema,
        status: z.enum(estimationDispositions),
        reason: z.string().min(1).max(serviceLimits.maxEstimationReasonLength),
      })).min(1).max(serviceLimits.maxEstimationCoordinates),
      provisionalClaims: z.array(z.object({
        coordinateId: handleSchema,
        outputMode: z.enum(estimationOutputModes),
        valueTime: z.number().finite(),
        claim: z.record(z.string(), z.unknown()),
        acknowledgedClaimIds: z.array(processIdSchema)
          .max(serviceLimits.maxProvisionalClaims)
          .default([]),
      })).max(serviceLimits.maxProvisionalClaims).default([]),
      semanticChanges: z.array(z.object({
        collection: z.enum(meaningModelCollections),
        action: z.enum(['add', 'replace', 'remove']),
        id: processIdSchema,
        definition: z.record(z.string(), z.unknown()).optional(),
        reason: z.string().min(1).max(serviceLimits.maxEstimationReasonLength),
      })).max(serviceLimits.maxSemanticChanges).default([]),
      proposedModel: z.record(z.string(), z.unknown()).optional(),
      proposalReason: z.string().min(1).max(serviceLimits.maxEstimationReasonLength).optional(),
    }),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  async (input) => toolResult(await service.submitEstimationResponse(input)),
);

server.registerTool(
  'life_estimation_proposal_inspect',
  {
    description: 'Inspect an immutable uncommitted estimation proposal. For proposals that include semantic model changes, includeProposedModel returns the complete administrative model definition needed for an explicit later life_model_revise call; data-only proposals contain no model. Protect model output with external authorization.',
    inputSchema: z.object({
      proposalId: handleSchema,
      includeProposedModel: z.boolean().default(false),
    }),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  async (input) => toolResult(await service.inspectEstimationProposal(input)),
);

server.registerTool(
  'life_estimation_proposal_review',
  {
    description: 'Record an immutable explicit review. Approval is refused if the bound world head is stale. Proposals containing a model are revalidated in Rust and return a separate life_model_revise step; data-only proposals have no model-registration step. Approved observed outputs return an exact forward ModelTransitionSpec observation fragment. Review itself never rolls, commits, registers, or mutates.',
    inputSchema: z.object({
      proposalId: handleSchema,
      requestId: requestIdSchema,
      verdict: z.enum(estimationReviewVerdicts),
      rationale: z.string().min(1).max(serviceLimits.maxEstimationReasonLength),
    }),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  async (input) => toolResult(await service.reviewEstimationProposal(input)),
);

server.registerTool(
  'life_world_create',
  {
    description: 'Create an isolated continuous world from a Rust-stored modelHash, or omit modelHash to use an explicitly selected or default approved preset. presetId and modelHash are mutually exclusive.',
    inputSchema: z.object({
      requestId: requestIdSchema,
      presetId: z.enum(['north-harbor/12', 'north-harbor/48']).optional(),
      modelHash: z.string().length(64).optional(),
    }),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  async (input) => toolResult(await service.createWorld(input)),
);

server.registerTool(
  'life_world_refine_genesis',
  {
    description: 'Replace an untouched Rust genesis world with an already registered direct-next model revision that preserves every existing process, edge, law, initial claim, and Meaning Model record exactly and may add authored detail. This is a genesis-only canonical mutation, not automatic discovery, cut execution, adaptive opening, or post-history migration.',
    inputSchema: z.object({
      worldId: handleSchema,
      requestId: requestIdSchema,
      targetModelHash: z.string().length(64),
      requestedObservables: z.array(processIdSchema).max(1_000).default([]),
      accessScopes: z.array(processIdSchema).max(64).default([]),
      includePath: z.boolean().default(false),
    }),
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
  },
  async (input) => toolResult(await service.refineGenesisWorld(input)),
);

server.registerTool(
  'life_world_inspect',
  {
    description: 'Inspect one canonical world head without changing it.',
    inputSchema: z.object({ worldId: handleSchema }),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  async (input) => toolResult(await service.inspectWorld(input)),
);

server.registerTool(
  'life_world_revise',
  {
    description: 'Adopt a registered direct-next model revision at the current world time, including after accepted history. Requires the exact expected world hash. refine preserves existing records and state; revise explicitly permits compatible authored changes. Supply current values for every new process. Prior history and narrative sources remain frozen; old candidates cannot be accepted against the new head. This is an authored revision, not a simulated event or inferred migration.',
    inputSchema: z.object({
      worldId: handleSchema,
      requestId: requestIdSchema,
      expectedWorldHash: z.string().length(64),
      targetModelHash: z.string().length(64),
      mode: z.enum(['refine', 'revise']),
      stateValues: z.record(z.string(), z.unknown()).default({}),
      reason: z.string().min(1).max(1_024),
      provenance: z.array(z.string().min(1).max(1_024)).min(1).max(64),
      requestedObservables: z.array(processIdSchema).max(1_000).default([]),
      accessScopes: z.array(processIdSchema).max(64).default([]),
    }),
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
  },
  async (input) => toolResult(await service.reviseWorld(input)),
);

server.registerTool(
  'life_world_revision_inspect',
  {
    description: 'Read a persisted authored world-revision receipt by its immutable hash. Frozen state is projected through requestedObservables and accessScopes; an empty request returns no state. This remains a trusted authoring session, not an authentication boundary.',
    inputSchema: z.object({
      revisionHash: z.string().length(64),
      requestedObservables: z.array(processIdSchema).max(1_000).default([]),
      accessScopes: z.array(processIdSchema).max(64).default([]),
    }),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  async (input) => toolResult(await service.inspectWorldRevision(input)),
);

server.registerTool(
  'life_view_query',
  {
    description: 'Query an explicit Rust-enforced projection of a canonical world or candidate. Empty requestedObservables returns metadata with no state; accessScopes are an access context, not authentication.',
    inputSchema: z.object({
      worldId: handleSchema,
      candidateId: handleSchema.optional(),
      requestedObservables: z.array(processIdSchema).max(1_000).default([]),
      accessScopes: z.array(processIdSchema).max(64).default([]),
      includePath: z.boolean().default(false),
    }),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  async (input) => toolResult(await service.queryView(input)),
);

const graphSourceSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('model'), modelHash: z.string().length(64) }),
  z.object({ kind: z.literal('world'), worldId: handleSchema }),
  z.object({ kind: z.literal('candidate'), candidateHash: z.string().length(64) }),
]);

server.registerTool(
  'life_graph_query',
  {
    description: 'Read the canonical Rust causal factor graph as a full immutable snapshot, a compact whole-graph skeleton, or a bounded neighborhood with every crossing edge and endpoint preserved. Neighborhoods are views and never replace or mutate the complete graph.',
    inputSchema: z.object({
      source: graphSourceSchema,
      mode: z.enum(['full', 'skeleton', 'neighborhood']),
      centerNodeId: z.string().min(1).max(1_024).nullable().default(null),
      depth: z.number().int().min(0).max(serviceLimits.maxGraphNeighborhoodDepth).default(1),
      direction: z.enum(['ancestors', 'descendants', 'both']).default('both'),
      includeValues: z.boolean().default(false),
      accessScopes: z.array(processIdSchema)
        .max(serviceLimits.maxViewAccessScopes)
        .default([]),
      expectedSnapshotHash: z.string().length(64).nullable().default(null),
    }),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  async (input) => toolResult(await service.queryGraph(input)),
);

server.registerTool(
  'life_narrative_register',
  {
    description: 'Register a complete immutable revision-0 graph-native story/understanding artifact in the Rust authority. Story passages remain canonical nodes, externalized reflections remain distinct scope-guarded testimony, and typed edges may target stable model objects or validated nested subpaths. Read life-sim://protocol/narrative-understanding-graph before first use. This layer is optional and does not mutate the bound world. A complete valid request, model and graph are shown in life-sim://example/minimal-model-and-graph.',
    inputSchema: z.object({
      requestId: requestIdSchema,
      narrativeGraph: z.record(z.string(), z.unknown()),
    }),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  async (input) => toolResult(await service.registerNarrativeGraph(input)),
);

server.registerTool(
  'life_narrative_revise',
  {
    description: 'Register one immutable successor of a Rust-owned narrative/understanding graph, from either its complete definition (narrativeGraph) or its change from the predecessor (change): new or replaced nodes and edges, removed ids, and optionally new roots or a new source. Send the change for a large graph; the engine applies it to the stored predecessor, refuses it unless accessScopes reveal the whole predecessor, and validates the successor as a complete revision. Earlier text and testimony revisions remain addressable; no in-place overwrite occurs and the simulation world remains unchanged. The contract is documented at life-sim://protocol/narrative-understanding-graph.',
    inputSchema: z.object({
      requestId: requestIdSchema,
      previousGraphHash: z.string().length(64),
      narrativeGraph: z.record(z.string(), z.unknown()).optional().describe('The complete successor definition.'),
      change: z.object({
        revision: z.object({
          number: z.number().int().positive(),
          previous_graph_hash: z.string().length(64),
          reason: z.string().trim().min(1),
          provenance: z.array(z.string().trim().min(1)).min(1),
        }).strict(),
        source: z.record(z.string(), z.unknown()).optional(),
        roots: z.array(z.string()).optional(),
        upsertNodes: z.array(z.record(z.string(), z.unknown())).optional(),
        removeNodeIds: z.array(z.string()).optional(),
        upsertEdges: z.array(z.record(z.string(), z.unknown())).optional(),
        removeEdgeIds: z.array(z.string()).optional(),
      }).strict().optional().describe('The successor as its change from the predecessor, instead of narrativeGraph.'),
      accessScopes: z.array(z.string()).max(64).optional().describe('With change: scopes that reveal every node, edge and root of the predecessor.'),
    }).refine((input) => Boolean(input.narrativeGraph) !== Boolean(input.change), 'Send exactly one of narrativeGraph or change.'),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  async ({ change, accessScopes, ...input }) => toolResult(change
    ? await service.reviseNarrativeGraphByDelta({ requestId: input.requestId, previousGraphHash: input.previousGraphHash, delta: change, accessScopes: accessScopes ?? [] })
    : await service.reviseNarrativeGraph(input)),
);

server.registerTool(
  'life_narrative_batch',
  {
    description: 'Atomically add one or many roots, nodes, and edges to an immutable Rust narrative/understanding graph. Rust creates a complete successor revision. On a nonempty graph every new-node component must connect in this same batch to an existing narrative node or validated stable anchor; a one-node batch is therefore valid when it includes that connection. The payload is {schema: life-sim-rust-narrative-batch/v1, previous_graph_hash, reason, provenance, add_roots, add_nodes, add_edges}; a complete, test-verified example is in life-sim://example/minimal-model-and-graph. Read life-sim://protocol/narrative-understanding-graph before first use.',
    inputSchema: z.object({
      requestId: requestIdSchema,
      previousGraphHash: z.string().length(64),
      narrativeBatch: z.record(z.string(), z.unknown()),
    }),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  async (input) => toolResult(await service.applyNarrativeBatch(input)),
);

server.registerTool(
  'life_passage_write',
  {
    description: passageWriteDescription,
    inputSchema: passageWriteSchema,
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  async (input) => toolResult(await writePassages(service, input, {
    authorOf: requireAuthor ? documentAuthor : null,
    routeOf: requireRoute ? documentRoute : null,
  })),
);

server.registerTool(
  'life_narrative_save',
  {
    description: narrativeSaveDescription,
    inputSchema: narrativeSaveSchema,
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  async (input) => toolResult(await saveNarrative(service, input)),
);

server.registerTool(
  'life_narrative_edit',
  {
    description: 'Atomically split, merge, move, reorder or edit existing narrative/understanding graph passages. Available for any modeled domain, without the storytelling add-on. Supply the exact predecessor graphHash, scopes covering its complete graph, a reason and ordered operations; the service preserves untouched records and constructs one immutable Rust-validated successor. Splits preserve exact rendered text and retain the original as a container; children can be subdivided again when finer independent attention is useful. Whole-part links can stay on the parent; linkAssignments can connect selected children, with keepOriginal:false to move a connection. Existing testimony and model anchors are not automatically reinterpreted; inspect affected review IDs and re-review changed text or order. Read life-sim://protocol/narrative-understanding-graph for operation contracts and conservative topology limits.',
    inputSchema: narrativeEditSchema,
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  async (input) => toolResult(await editNarrativeGraph(service, input)),
);

server.registerTool(
  'life_narrative_query',
  {
    description: 'Read an optional Rust-owned graph-native story/understanding artifact as a full graph, compact skeleton, or bounded neighborhood. Content and incident edges are removed when access scopes do not permit the node or edge; scopes are projection labels rather than authentication.',
    inputSchema: z.object({
      graphHash: z.string().length(64),
      mode: z.enum(['full', 'skeleton', 'neighborhood']),
      includeContent: z.boolean().default(false),
      centerNodeId: z.string().min(1).max(1_024).nullable().default(null),
      depth: z.number().int().min(0).max(serviceLimits.maxGraphNeighborhoodDepth).default(1),
      direction: z.enum(['ancestors', 'descendants', 'both']).default('both'),
      accessScopes: z.array(processIdSchema)
        .max(serviceLimits.maxViewAccessScopes)
        .default([]),
      expectedGraphHash: z.string().length(64).nullable().default(null),
      forRevision: z.boolean().default(false),
    }),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  async (input) => toolResult(await service.queryNarrativeGraph(input)),
);

server.registerTool(
  'life_narrative_render',
  {
    description: 'Render ordered story text from canonical Rust narrative nodes. The returned document is a projection with contributing node and content hashes; externalized reflections never render and no second story authority is created.',
    inputSchema: z.object({
      graphHash: z.string().length(64),
      rootIds: z.array(processIdSchema).max(serviceLimits.maxNarrativeRoots).default([]),
      accessScopes: z.array(processIdSchema)
        .max(serviceLimits.maxViewAccessScopes)
        .default([]),
      expectedGraphHash: z.string().length(64).nullable().default(null),
    }),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  async (input) => toolResult(await service.renderNarrativeGraph(input)),
);

server.registerTool(
  'life_document_project',
  {
    description: 'Project one exact document into reading order and UTF-8 byte positions, independently of world time. Resolve optional document.span metadata records anchored to stable node boundaries; positions follow text edits and retained split containers. Missing or reversed boundaries remain unresolved. Existing semantic connections stay open; no process values or reader responses are invented. Available without the storytelling add-on. Read life-sim://protocol/narrative-understanding-graph for the optional span record contract.',
    inputSchema: documentProjectSchema,
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  async (input) => toolResult(await projectNarrativeDocument(service, input)),
);

server.registerTool(
  'life_narrative_training_export',
  {
    description: 'Export deterministic text↔semantic-state records from a frozen Rust narrative graph and its exact model/world/candidate snapshot. These are single-snapshot alignments, not proof of cutoff-safe chronological order; causal training needs separately time-bound snapshots or a downstream mask. The tool performs no training. Externalized testimony is explicit content—not hidden chain-of-thought.',
    inputSchema: z.object({
      graphHash: z.string().length(64),
      nodeIds: z.array(processIdSchema).max(serviceLimits.maxNarrativeNodes).default([]),
      accessScopes: z.array(processIdSchema)
        .max(serviceLimits.maxViewAccessScopes)
        .default([]),
      includeLinkedValues: z.boolean().default(true),
      requireAcceptedHistory: z.boolean().default(false),
      expectedGraphHash: z.string().length(64).nullable().default(null),
    }),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  async (input) => toolResult(await service.exportNarrativeTraining(input)),
);

server.registerTool(
  'life_candidate_roll',
  {
    description: 'Roll one complete, noncanonical successor from the current frozen head. It does not commit.',
    inputSchema: z.object({
      worldId: handleSchema,
      requestId: requestIdSchema,
      deltaTime: z.number().positive().max(30).default(0.25),
      stepSize: z.number().positive().max(30).default(1 / 24),
      seed: z.string().min(1).max(1_024).default('life-simulation-mcp'),
      forcingEnabled: z.boolean().default(true),
      query: z.record(z.string(), z.unknown()).optional(),
    }),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  async (input) => toolResult(await service.rollCandidate(input)),
);

server.registerTool(
  'life_candidate_reroll',
  {
    description: 'Increment rollIndex and reroll all declared stochastic streams from exactly the same frozen parent and deterministic inputs.',
    inputSchema: z.object({
      worldId: handleSchema,
      candidateId: handleSchema,
      requestId: requestIdSchema,
    }),
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
  },
  async (input) => toolResult(await service.rerollCandidate(input)),
);

server.registerTool(
  'life_candidate_reject',
  {
    description: 'Reject one complete pending Rust candidate without changing the accepted world head.',
    inputSchema: z.object({
      worldId: handleSchema,
      candidateId: handleSchema,
      requestId: requestIdSchema,
    }),
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
  },
  async (input) => toolResult(await service.rejectCandidate(input)),
);

server.registerTool(
  'life_candidate_observe',
  {
    description: 'Mechanically summarize only the Rust-projected fields retained on an uncommitted candidate, without writing a story.',
    inputSchema: z.object({
      worldId: handleSchema,
      candidateId: handleSchema,
      fieldPrefixes: z.array(prefixSchema).max(20).default([]),
    }),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  async (input) => toolResult(await service.observeCandidate(input)),
);

server.registerTool(
  'life_candidate_compare',
  {
    description: 'Compare two candidate endpoints and report whole-state divergence.',
    inputSchema: z.object({
      worldId: handleSchema,
      firstCandidateId: handleSchema,
      secondCandidateId: handleSchema,
    }),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  async (input) => toolResult(await service.compareCandidates(input)),
);

server.registerTool(
  'life_trajectory_query',
  {
    description: 'Return a filtered and downsampled trajectory from the candidate projection already enforced by Rust. Large full paths remain outside normal tool output.',
    inputSchema: z.object({
      worldId: handleSchema,
      candidateId: handleSchema,
      fieldPrefixes: z.array(prefixSchema).max(20).default([]),
      sampleEvery: z.number().int().positive().max(10_000).default(1),
      maxFields: z.number().int().positive().max(100).default(25),
    }),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  async (input) => toolResult(await service.queryTrajectory(input)),
);

server.registerTool(
  'life_trajectory_summarize',
  {
    description: 'Compute a canonical Rust-owned piecewise-linear summary over a retained candidate subinterval. This is read-only and requires a full or decimated path.',
    inputSchema: z.object({
      worldId: handleSchema,
      candidateId: handleSchema,
      startTime: z.number().finite(),
      endTime: z.number().finite(),
      fields: z.array(processIdSchema).min(1).max(serviceLimits.maxTrajectoryFields),
      accessScopes: z.array(processIdSchema).max(serviceLimits.maxViewAccessScopes).default([]),
    }),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  async (input) => toolResult(await service.summarizeTrajectory(input)),
);

server.registerTool(
  'life_candidate_annotate',
  {
    description: 'Append a plausibility judgment to the evaluation ledger without changing candidate or world canon.',
    inputSchema: z.object({
      worldId: handleSchema,
      candidateId: handleSchema,
      requestId: requestIdSchema,
      verdict: z.enum(['plausible', 'implausible', 'uncertain']),
      issues: z.array(z.object({
        fieldId: processIdSchema.optional(),
        code: z.string().min(1).max(128),
        explanation: z.string().min(1).max(2_000),
      })).max(100).default([]),
    }),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  async (input) => toolResult(await service.annotateCandidate(input)),
);

server.registerTool(
  'life_candidate_route',
  {
    description: 'Rank scope-checked scalar projections of two or more pending candidates that share one frozen parent, interval, and dynamics. The result is advisory: it neither selects an in-world action nor accepts canon.',
    inputSchema: z.object({
      worldId: handleSchema,
      requestId: requestIdSchema,
      candidateIds: z.array(handleSchema)
        .min(2)
        .max(serviceLimits.maxRouteCandidates),
      terms: z.array(z.object({
        termId: z.string().min(1).max(256),
        fieldId: processIdSchema,
        source: z.enum(['endpoint', 'change']),
        preference: z.enum(['maximize', 'minimize', 'target']),
        weight: z.number().positive().max(1_000),
        target: z.number().finite().optional(),
      })).min(1).max(serviceLimits.maxRouteTerms),
      accessScopes: z.array(processIdSchema)
        .max(serviceLimits.maxViewAccessScopes)
        .default([]),
    }),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  async (input) => toolResult(await service.routeCandidates(input)),
);

server.registerTool(
  'life_candidate_accept',
  {
    description: 'Atomically accept exactly one immutable complete candidate if its frozen parent is still the current head. This is consequential and should receive explicit human confirmation.',
    inputSchema: z.object({
      worldId: handleSchema,
      candidateId: handleSchema,
      requestId: requestIdSchema,
      expectedParentHash: z.string().length(64),
    }),
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
  },
  async (input) => toolResult(await service.acceptCandidate(input)),
);

server.registerTool(
  'life_writer_contract_create',
  {
    description: 'Create a bounded writer constraint contract from one Rust-committed candidate. It cannot mutate canon.',
    inputSchema: z.object({
      worldId: handleSchema,
      candidateId: handleSchema,
      requestId: requestIdSchema,
      brief: z.string().min(1).max(10_000),
      fields: z.array(z.object({
        fieldId: processIdSchema,
        status: z.enum(['hard', 'soft', 'optional', 'renegotiable']),
        causallyRelevant: z.boolean().default(true),
      })).min(1).max(100),
      graph: z.object({
        focusFieldId: processIdSchema.optional(),
        depth: z.number().int().min(0).max(serviceLimits.maxGraphNeighborhoodDepth).default(2),
        direction: z.enum(['ancestors', 'descendants', 'both']).default('both'),
        accessScopes: z.array(processIdSchema)
          .max(serviceLimits.maxViewAccessScopes)
          .default([]),
      }).nullable().default(null),
    }),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  async (input) => toolResult(await service.createWriterContract(input)),
);

server.registerTool(
  'life_writer_plan_evaluate',
  {
    description: 'Validate a structured writer disposition plan. Hard-field conflicts block rendering; renegotiation returns a model-revision-and-rerun request rather than changing canon.',
    inputSchema: z.object({
      worldId: handleSchema,
      contractId: handleSchema,
      requestId: requestIdSchema,
      dispositions: z.array(z.object({
        fieldId: processIdSchema,
        disposition: z.enum([
          'explicit_dramatization',
          'implicit_adherence',
          'omit_surface_prose',
          'conflict_detected',
          'request_profile_revision',
        ]),
        explanation: z.string().max(2_000).default(''),
      })).min(1).max(100),
    }),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  async (input) => toolResult(await service.evaluateWriterPlan(input)),
);

const revisionCitationSchema = z.object({
  source: z.enum([
    'reader_observation',
    'story',
    'writer_packet',
    'cut',
    'trajectory',
    'model',
    'test_result',
  ]),
  reference: z.string().min(1).max(1_000),
  note: z.string().min(1).max(4_000),
});

const revisionLayerEvidenceSchema = z.object({
  status: z.enum(['sufficient', 'insufficient', 'unknown']),
  finding: z.string().min(1).max(4_000),
  citations: z.array(revisionCitationSchema).max(50),
});

server.registerTool(
  'life_story_revision_diagnose',
  {
    description: 'Localize a cited story problem to the first insufficient layer in the order model, cut, trajectory, then rendering, without rewriting prose, mutating canon, or pretending to measure literary quality.',
    inputSchema: z.object({
      diagnosisId: z.string().min(1).max(200),
      authority: z.object({
        modelHash: z.string().length(64),
        cutHash: z.string().length(64),
        trajectoryHash: z.string().length(64),
        writerPacketHash: z.string().length(64),
        storyHash: z.string().length(64),
      }),
      readerObservations: z.array(z.object({
        observationId: z.string().min(1).max(200),
        statement: z.string().min(1).max(4_000),
        epistemicStatus: z.enum(['reader_report', 'mechanical_observation']),
        citation: z.object({
          sceneId: z.string().min(1).max(500),
          excerpt: z.string().min(1).max(4_000),
        }),
      })).min(1).max(100),
      layerEvidence: z.object({
        model: revisionLayerEvidenceSchema,
        cut: revisionLayerEvidenceSchema,
        trajectory: revisionLayerEvidenceSchema,
        rendering: revisionLayerEvidenceSchema,
      }),
    }),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  async (input) => toolResult(await service.diagnoseStoryRevision(input)),
);

server.registerTool(
  'life_narrative_rebind',
  {
    description: 'Rebind a model-bound narrative graph to a successor model revision as one complete immutable graph revision. Reads the whole graph with the supplied scopes, refuses partial projections and unrelated models, keeps every node including historical assessments, drops only edges anchored to predecessor model hashes, and submits the successor through the existing revise operation. A depth assessment recorded on a predecessor keeps holding while the model records it read are still in the successor.',
    inputSchema: narrativeRebindSchema.extend({
      allowBranch: z.boolean().optional().describe('Only to create a deliberate branch from an earlier graph. Otherwise use the current graphHash.'),
    }),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  async ({ allowBranch, ...input }) => {
    const result = await rebindNarrativeGraph(service, input, { requireHead: !allowBranch });
    // The graph knows what the model cannot, such as which decisions are drawn, so the rebind that follows a model change
    // returns the model's questions read with it.
    const open = await readOpenQuestions(service, { modelHash: result.modelHash, graphHash: result.graphHash, accessScopes: input.accessScopes ?? [], limit: VISIBLE_QUESTIONS, shown: driversShown, kindsShown }).catch(() => null);
    countDriversShown(open?.questions);
    countKindsShown(open?.questions, kindsShown, { limit: briefRepliesEnabled() ? BRIEF_QUESTIONS : Infinity });
    return toolResult(open ? { ...result, openQuestions: { total: open.total, counts: open.counts, questions: open.questions, alwaysAsk: open.alwaysAsk,
      more: 'life_model_questions returns all of them, the model\'s jumps, each person\'s state at a moment, and what the saved work holds: counts of where the world has been visited and where not.' } } : result);
  },
);

registerEstimatorTools(server, service, estimator, { toolResult });

server.registerTool(
  'life_direction_draw',
  {
    description: 'Draw one answer from a registered model\'s normalized Cut, typically a direction Cut over mutually exclusive continuations, with a recorded seed. The server computes u as the first 32 bits of SHA-256(seed) divided by 2^32 and takes the answer whose cumulative interval contains u, in the registered model\'s order: the engine stores a Cut\'s answers sorted by key, so the intervals run alphabetically, not in the order you wrote them (the result lists every interval). With record {graphHash, requestId, nodeId, accessScopes}, the draw is stored in the graph, at its newest head; a graph bound to an earlier revision of the model is bound to the drawn one first, so no rebind is needed, and draws sent together are recorded one after the other. Any earlier draw over the same Cut is reported and linked, so a second draw is visible as a reroll rather than a silent replacement. A drawn remainder calls for a new admissible continuation, not renormalization of the named answers. The draw decides nothing by itself: where the continuation is yours to construct, as in a story or a game world, build and accept the realized continuation through the ordinary model and narrative tools. A draw is a construction choice, not a forecast: where the model describes something that exists, it only samples a hypothetical scenario, an answer is realized when evidence shows it, and a Cut\'s weights are probabilities only where they were declared as probabilities over the outcomes before the outcome was known.',
    inputSchema: directionDrawSchema,
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  },
  async (input) => toolResult(await drawDirection(service, input)),
);
registerJevProcessEstimationTools(server, service, estimator, { toolResult });
registerGeneralModelingTools(server, service, estimator, { toolResult });
registerConstructionRecordTools(server, service, { toolResult });
// A carve writes a model revision first, so its result, like every model write's, must fit rather than fail.
registerCarveTools(server, service, { toolResult: writeResult });
registerBreadthTools(server, service, { toolResult: writeResult });
registerSavedWorkTools(server, service, { toolResult, surface: surfaceMode, addons: enabledAddons });
registerMemoryTools(server, service, { toolResult });
registerLensTools(server, service, { toolResult, estimator });
registerRevisionCheckTools(server, service, { toolResult });
registerRevisionPassTools(server, service, { toolResult });
registerNarrativeGroundingTools(server, service, { toolResult });
registerDocumentImportTools(server, service, { toolResult });
const viewer = registerViewerTools(server, service);
registerViewerViewTool(server, service, { toolResult });

if (loadStorytellingPipeline) {
  const { registerStorytellingAddon } = await import('./storytelling-addon.mjs');
  await registerStorytellingAddon(server, service);
} else if (requireAuthor || requireRoute) {
  const { registerStorytellingAddon } = await import('./storytelling-addon.mjs');
  const onlyTools = [
    ...(requireAuthor ? ['life_story_author_record', 'life_story_world_record'] : []),
    ...(requireRoute && !requireAuthor ? ['life_story_world_record'] : []),
  ];
  await registerStorytellingAddon(server, service, { onlyTools });
}
if (enabledAddons.includes('alien')) {
  const { registerAlienAddon } = await import('./alien-addon.mjs');
  registerAlienAddon(server, service, { estimator });
}
if (enabledAddons.includes('forecasting')) {
  const { registerForecastingAddon } = await import('./futures.mjs');
  registerForecastingAddon(server, service, { toolResult });
}
// Add-ons kept outside this package, each named in MEANING_MODEL_ADDONS by the absolute path of its module.
for (const path of enabledAddons.filter(isAddonPath)) {
  const addon = await import(pathToFileURL(path).href);
  if (typeof addon.register !== 'function') throw new Error(`The add-on ${path} exports no register function.`);
  loadingExternalAddon = true;
  try {
    await addon.register(server, service, { toolResult, z });
  } finally {
    loadingExternalAddon = false;
  }
}

// This server's instructions as configured, readable whole: clients that keep only the start of them can read the rest.
const SERVER_INSTRUCTIONS_URI = INSTRUCTIONS_URI;
const instructionsResource = { uri: SERVER_INSTRUCTIONS_URI, id: 'server-instructions', title: 'This server\'s instructions',
  description: 'The complete instructions this server gives agents, as configured. Some clients show only their first 2,048 characters.',
  category: 'server', load: async () => serverInstructions };
serveReadableResource(instructionsResource);
if (agentInstructions.mode === 'full+custom' || agentInstructions.mode === 'custom') {
  const configured = { uri: CONFIGURED_INSTRUCTIONS_URI, id: 'configured-instructions', title: 'The instructions this server\'s user configured',
    description: 'The instructions this server\'s user configured, as written: read them whole before acting.', category: 'server', load: async () => agentInstructions.text };
  serveReadableResource(configured);
  server.registerResource(configured.id, configured.uri, { title: configured.title, description: configured.description, mimeType: 'text/markdown' },
    async () => ({ contents: [{ uri: configured.uri, mimeType: 'text/markdown', text: agentInstructions.text }] }));
}
server.registerResource('server-instructions', SERVER_INSTRUCTIONS_URI, { title: instructionsResource.title, description: instructionsResource.description, mimeType: 'text/markdown' },
  async () => ({ contents: [{ uri: SERVER_INSTRUCTIONS_URI, mimeType: 'text/markdown', text: serverInstructions }] }));

// Registered last, so it can open everything served above: the guides, the enabled add-ons' guides, the complete
// instructions of tools whose descriptions are long, and this server's instructions.
server.registerTool('life_modeling_read', {
  description: 'Read canonical grammar or guidance through a tool, including in clients that do not expose MCP resources. Begin with life-sim://guide/start-here, which says what the Meaning Model is for and how to work in it, then the process breakdown; read life-sim://protocol/grammar before you write records by hand, and the other required resources listed by life_modeling_context when each is due. Follow nextOffset until null to read the complete resource, or read section "contents" and then the sections you need; pass expectedSha256 on later pages to detect changes. This tool does not attest comprehension or unlock mutations.',
  inputSchema: z.object({
    uri: z.enum(listReadableResources().map((resource) => resource.uri) as [string, ...string[]]),
    offset: z.number().int().nonnegative().default(0),
    maxCharacters: z.number().int().min(1).max(MAX_PAGE_CHARACTERS).default(24_000),
    expectedSha256: z.string().regex(/^[a-f0-9]{64}$/u).optional(),
    section: z.string().trim().min(1).max(200).optional()
      .describe('"contents" lists the guide\'s headings with their sizes; a heading reads that section alone (paged the same way).'),
  }).strict(),
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
}, async (input) => toolResult(await readModelingResourcePage(input)));

await service.initialize();
const transport = new StdioServerTransport();
await server.connect(transport);

let closing = false;
async function close() {
  if (closing) return;
  closing = true;
  await viewer.close();
  await service.close();
}
process.stdin.once('end', close);
server.server.onclose = close;
process.once('SIGINT', async () => { await close(); process.exit(0); });
process.once('SIGTERM', async () => { await close(); process.exit(0); });
