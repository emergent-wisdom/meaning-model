import { isAbsolute } from 'node:path';

export const availableAddons = Object.freeze([
  'storytelling',
  'author',
  'route',
  'storytelling-pipeline',
  'legacy-world',
  'lenses',
  'memory',
  'estimation',
  'construction-archive',
  'alien',
  'forecasting',
  'revision',
]);

export const availableSurfaces = Object.freeze(['core', 'full']);

// The lean unified Meaning Model + embedded Understanding Graph core surface (27 tools).
// Legacy roll tools, estimation workflows, and the 19-tool storytelling pipeline move behind
// opt-in add-ons or MEANING_MODEL_SURFACE=full.
export const CORE_TOOL_NAMES = Object.freeze(new Set([
  // World, processes, backstory, time & mechanism (10)
  'life_model_register',
  'life_model_revise',
  'life_carve_record',
  'life_values_record',
  'life_series_record',
  'life_events_record',
  'life_people_record',
  'life_cause_record',
  'life_direction_draw',
  'life_values_query',
  // Embedded Understanding Graph: nested thoughts + text-as-nodes (8)
  'life_understanding_record',
  'life_understanding_read',
  'life_passage_write',
  'life_narrative_edit',
  'life_narrative_render',
  'life_document_import',
  'life_narrative_save',
  'life_narrative_rebind',
  // Feedback, revision propagation, continuity, inspection & live view (7)
  'life_model_questions',
  'life_revision_check',
  'life_model_inspect',
  // The tree read whole, and the answer to the whole-tree review and the breadth check: the report asks for both.
  'life_model_outline',
  'life_breadth_record',
  'life_saved_work_list',
  'life_model_viewer_open',
  'life_model_viewer_view',
  'life_modeling_read',
]));

export const ADDON_TOOL_GROUPS = Object.freeze({
  'legacy-world': new Set([
    'life_world_create',
    'life_world_refine_genesis',
    'life_world_inspect',
    'life_world_revise',
    'life_world_revision_inspect',
    'life_view_query',
    'life_graph_query',
    'life_candidate_roll',
    'life_candidate_reroll',
    'life_candidate_reject',
    'life_candidate_observe',
    'life_candidate_compare',
    'life_trajectory_query',
    'life_trajectory_summarize',
    'life_candidate_annotate',
    'life_candidate_route',
    'life_candidate_accept',
  ]),
  'estimation': new Set([
    'life_estimation_request_create',
    'life_estimation_response_submit',
    'life_estimation_proposal_inspect',
    'life_estimation_proposal_review',
    'life_estimate_cut_shares',
    'life_narrative_alignment_audit',
    'life_model_ingest',
    'life_process_estimate',
    'life_process_estimation_record',
    'life_writer_contract_create',
    'life_writer_plan_evaluate',
    'life_story_revision_diagnose',
    'life_world_model_build',
  ]),
  'construction-archive': new Set([
    'life_modeling_context',
    'life_profile_compile',
    'life_engine_status',
    'life_model_validate',
    'life_model_export',
    'life_meaning_query',
    'life_importance_record',
    'life_series_plan',
    'life_context_reset',
    'life_narrative_register',
    'life_narrative_revise',
    'life_narrative_batch',
    'life_narrative_query',
    'life_document_project',
    'life_narrative_training_export',
    'life_narrative_grounding_propose',
    'life_narrative_grounding_apply',
    'life_review_record',
    'life_narrative_drift_check',
    'life_construction_export',
    'life_construction_import',
    'life_construction_replay',
  ]),
  // One revision pass on a whole draft: fresh readers, then the model, then the text (revision-pass.mjs).
  'revision': new Set([
    'life_revision_pass',
  ]),
});

// An add-on kept outside this package is named by the absolute path of its module, which exports
// register(server, service, { toolResult, z }). It is loaded only when named.
export const isAddonPath = (name) => isAbsolute(name) && /\.m?js$/u.test(name);

export function parseSurfaceMode(value = '') {
  if (typeof value !== 'string') {
    throw new Error('MEANING_MODEL_SURFACE must be a string ("core" or "full").');
  }
  const normalized = value.trim();
  if (!normalized) return 'core';
  if (!availableSurfaces.includes(normalized)) {
    throw new Error(
      `Unknown Meaning Model surface ${JSON.stringify(normalized)} in MEANING_MODEL_SURFACE. ` +
      `Available surfaces: ${availableSurfaces.join(', ')}.`,
    );
  }
  return normalized;
}

export function parseEnabledAddons(value = '') {
  if (typeof value !== 'string') {
    throw new Error('MEANING_MODEL_ADDONS must be a comma-separated string.');
  }
  const addons = [...new Set(value.split(',').map((name) => name.trim()).filter(Boolean))];
  for (const name of addons) {
    if (!availableAddons.includes(name) && !isAddonPath(name)) {
      throw new Error(
        `Unknown Meaning Model addon ${JSON.stringify(name)} in MEANING_MODEL_ADDONS. ` +
        `Available addons: ${availableAddons.join(', ')}, or the absolute path of an add-on module (.mjs or .js).`,
      );
    }
  }
  return addons;
}

// Helper tools referenced by storytelling-pipeline workflows (deepening, model-depth, disclosure).
const STORYTELLING_PIPELINE_HELPERS = new Set([
  'life_narrative_query',
  'life_document_project',
  'life_model_outline',
  'life_narrative_revise',
  'life_meaning_query',
]);

// What the active surface carries, read from the environment in one place: the server reads it at startup, and a tool
// whose reply names another tool or suggests a next step reads it too, so that it names only what is there.
export function surfaceModes(environment = process.env) {
  const addons = String(environment.MEANING_MODEL_ADDONS ?? '').split(',').map((item) => item.trim()).filter(Boolean);
  const surface = String(environment.MEANING_MODEL_SURFACE ?? '').trim() === 'full' ? 'full' : 'core';
  const pipeline = (surface === 'full' && addons.includes('storytelling')) || addons.includes('storytelling-pipeline');
  return { surface, addons, pipeline, author: pipeline || addons.includes('author'), route: pipeline || addons.includes('route'),
    has: (tool) => toolAllowedOnSurface(tool, { surface, addons }) };
}

// Whether a tool belongs on the active surface given MEANING_MODEL_SURFACE and MEANING_MODEL_ADDONS.
export function toolAllowedOnSurface(name, { surface = 'core', addons = [] } = {}) {
  if (surface === 'full') return true;
  if (CORE_TOOL_NAMES.has(name)) return true;
  for (const [addon, group] of Object.entries(ADDON_TOOL_GROUPS)) {
    if (addons.includes(addon) && group.has(name)) return true;
  }
  if (addons.includes('author') && (name === 'life_story_author_record' || name === 'life_story_world_record')) return true;
  if (addons.includes('route') && name === 'life_story_world_record') return true;
  if (addons.includes('lenses') && name.startsWith('life_lens_')) return true;
  if (addons.includes('memory') && name.startsWith('life_memory_')) return true;
  if (addons.includes('storytelling-pipeline') && (name.startsWith('life_story_') || STORYTELLING_PIPELINE_HELPERS.has(name))) return true;
  if (addons.includes('alien') && name.startsWith('life_alien_')) return true;
  if (addons.includes('forecasting') && (name.startsWith('life_future_') || name.startsWith('life_forecast_'))) return true;
  // External custom addon modules (.mjs/.js) are always permitted once loaded.
  return false;
}
