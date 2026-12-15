// Seeded draws over a model's normalized Cut, recorded so that a second draw is visible as a reroll.
import { createHash } from 'node:crypto';
import * as z from 'zod/v4';
import { documentRootOf } from './alignment-audit.mjs';
import { resolveAppendHead } from './graph-head.mjs';
import { modelLineageSteps } from './model-lineage.mjs';
import { rebindNarrativeGraph } from './narrative-rebind.mjs';

const ALGORITHM = 'sha256-first-32-bits/v1';
// A draw is a construction choice. Where the model describes something that exists, what happens is read from the
// evidence, and a Cut's weights are probabilities only where they were declared as such before the outcome.
export const DESCRIBING_DRAW = 'Where the model describes something that exists, the draw only samples a hypothetical scenario: do not realize it as what happened; realize an answer when evidence shows it, and read the Cut\'s weights as probabilities only where they were declared as probabilities over the outcomes before the outcome was known.';
const hash64 = z.string().regex(/^[a-f0-9]{64}$/);
const id = z.string().min(1).max(256);

export const directionDrawSchema = z.object({
  modelHash: hash64,
  cutId: z.string().min(1).max(1_024),
  seed: z.string().min(1).max(256),
  record: z.object({
    graphHash: hash64.describe('The graph to record in, or an earlier revision of it: the draw goes to its newest head.'),
    requestId: id,
    nodeId: id,
    rootId: z.string().min(1).max(1_024).optional().describe('A node of the document the draw is filed under; default the graph\'s one document root.'),
    accessScopes: z.array(z.string().min(1).max(256)).min(1).max(64),
    reason: z.string().min(1).max(4_000).nullable().default(null),
  }).strict().nullable().default(null),
}).strict();

// u is the first 32 bits of SHA-256(seed) as an unsigned integer, divided by 2^32.
export function drawUniform(seed) {
  return createHash('sha256').update(seed, 'utf8').digest().readUInt32BE(0) / 2 ** 32;
}

export function drawFromAnswers(answers, u) {
  let upper = 0;
  const cumulative = answers.map(({ key, weight }) => {
    const from = upper; upper += weight;
    return { key, weight, from, to: upper };
  });
  // Answers are taken in the registered model's order (the engine sorts a Cut's answers by key);
  // the last interval absorbs floating-point shortfall.
  const hit = cumulative.find((interval) => u < interval.to) ?? cumulative[cumulative.length - 1];
  return { cumulative, realized: hit.key };
}

// The one document of the graph, for a draw that names no place to be filed. A graph also has a root for the notes of
// each holder who thinks in it; those are not documents, so a graph with one document and such notes still has one place.
function soleRoot(view) {
  const roots = view.roots ?? [];
  if (roots.length === 1) return roots[0];
  const byId = new Map((view.nodes ?? []).map((node) => [node.id, node]));
  const documents = roots.filter((rootId) => byId.get(rootId)?.role === 'document_root');
  if (documents.length === 1) return documents[0];
  const named = documents.length ? documents : roots;
  throw new Error(`The graph has ${named.length} ${documents.length ? 'documents' : 'roots and no document'} (${named.slice(0, 6).join(', ')}): give record.rootId, a node of the ${documents.length ? 'document' : 'root'} the draw belongs to.`);
}

function parseDraw(node) {
  if (node.node_type !== 'direction_draw') return null;
  try { return JSON.parse(node.text); } catch { return null; }
}

// Draws are recorded one at a time: two sent together would both be written after the same revision and split the graph.
let recording = Promise.resolve();
const oneAtATime = (work) => { const next = recording.then(work, work); recording = next.catch(() => {}); return next; };
const sameCut = (a, b) => JSON.stringify([a.parent_event_id, a.conditioning ?? null, a.answers.map(({ key, weight }) => [key, weight])])
  === JSON.stringify([b.parent_event_id, b.conditioning ?? null, b.answers.map(({ key, weight }) => [key, weight])]);

export async function drawDirection(service, raw) {
  const input = directionDrawSchema.parse(raw);
  return input.record ? oneAtATime(() => draw(service, input)) : draw(service, input);
}

async function draw(service, input) {
  const cutOf = async (modelHash) => {
    const inspected = await service.inspectModel({ modelHash, includeDefinition: true });
    if (!inspected?.model || inspected.modelHash !== modelHash) throw new Error('Direction draws require the exact registered model.');
    return (inspected.model.meaning_model?.normalized_cuts ?? []).find((item) => item.id === input.cutId) ?? null;
  };
  let modelHash = input.modelHash;
  let cut = await cutOf(modelHash);
  if (!cut) throw new Error(`Unknown normalized Cut ${input.cutId} in model ${input.modelHash.slice(0, 12)}.`);
  if (cut.withdrawn) throw new Error(`Cut ${cut.id} was withdrawn (${cut.withdrawn.reason}); draw from a current Cut${(cut.withdrawn.superseded_by ?? []).length ? ` such as ${cut.withdrawn.superseded_by.join(', ')}` : ''}.`);

  // Where the draw is recorded: the newest head of the graph, bound to the drawn model. A model written to since the
  // graph was bound leaves the graph behind it; the graph is then bound to the drawn model first, so a draw never
  // waits for a rebind by hand. A graph already bound to a later revision that holds the same Cut records the draw
  // against that revision.
  let view = null; let graphHash = null; let reboundFrom = null; let drawnInstead = null;
  if (input.record) {
    const read = async (hash) => service.queryNarrativeGraph({ graphHash: hash, expectedGraphHash: hash, mode: 'full', includeContent: true, accessScopes: input.record.accessScopes });
    graphHash = (await resolveAppendHead(service, input.record.graphHash, input.record.requestId)).graphHash;
    view = await read(graphHash);
    const source = view.graph?.source;
    if (source?.kind !== 'model') throw new Error('Record a draw only in a graph bound to a model.');
    if (source.model_hash !== modelHash) {
      if ((await modelLineageSteps(service, source.model_hash, modelHash)) !== null) {
        const rebound = await rebindNarrativeGraph(service, { requestId: `${input.record.requestId}:rebind`, graphHash, modelHash, accessScopes: input.record.accessScopes,
          reason: `Bind the graph to the model drawn from (${modelHash.slice(0, 12)}) before recording the draw.` });
        reboundFrom = source.model_hash; graphHash = rebound.graphHash; view = await read(graphHash);
      } else if ((await modelLineageSteps(service, modelHash, source.model_hash)) !== null) {
        const later = await cutOf(source.model_hash);
        if (!later || later.withdrawn || !sameCut(later, cut)) {
          throw new Error(`The graph is bound to ${source.model_hash}, a later revision of the model in which Cut ${input.cutId} ${later && !later.withdrawn ? 'has other answers or weights' : 'is gone or withdrawn'}: draw against that revision (modelHash ${source.model_hash}).`);
        }
        drawnInstead = modelHash; modelHash = source.model_hash; cut = later;
      } else {
        throw new Error(`The graph is bound to model ${source.model_hash.slice(0, 12)}, which is neither an earlier nor a later revision of the drawn model ${modelHash.slice(0, 12)}: record the draw in a graph of that model's line, or draw against the graph's model.`);
      }
    }
  }
  const u = drawUniform(input.seed);
  const { cumulative, realized } = drawFromAnswers(cut.answers, u);
  const draw = { schema: 'meaning-model-direction-draw/v1', modelHash, cutId: cut.id,
    parentEventId: cut.parent_event_id, question: cut.question, unit: cut.unit, conditioning: cut.conditioning ?? null,
    answers: cut.answers.map(({ key, weight, meaning }) => ({ key, weight, ...(meaning == null ? {} : { meaning }) })), seed: input.seed, algorithm: ALGORITHM, u,
    cumulative, realized, realizedIsRemainder: realized === 'remainder' };
  let recorded = null, priorDraws = [];
  if (input.record) {
    if (view.nodes.some((node) => node.id === input.record.nodeId)) throw new Error(`Draw record ${input.record.nodeId} already exists; use a new node ID.`);
    // Earlier draws over the same Cut in this graph lineage make this one a reroll, never a silent replacement.
    priorDraws = view.nodes.map((node) => ({ node, data: parseDraw(node) }))
      .filter(({ data }) => data?.cutId === cut.id && data?.parentEventId === cut.parent_event_id)
      .map(({ node, data }) => ({ nodeId: node.id, seed: data.seed, realized: data.realized, modelHash: data.modelHash }));
    const step = view.graph?.revision?.number;
    if (!Number.isSafeInteger(step) || step < 0) throw new Error('Recording requires a safe graph-revision clock.');
    const rootId = documentRootOf(view, input.record.rootId ?? soleRoot(view));
    const scopes = [...new Set(input.record.accessScopes)].sort();
    const provenance = ['Meaning Model direction draw v1', `algorithm:${ALGORITHM}`, 'Computed by the server from the recorded seed and the model\'s Cut weights; a construction decision, not an observation.'];
    const payload = { ...draw, drawIndex: priorDraws.length, reroll: priorDraws.length > 0, priorDraws, reason: input.record.reason };
    const endpoint = (nodeId) => ({ kind: 'node', node_id: nodeId });
    const node = { id: input.record.nodeId, node_type: 'direction_draw', role: 'metadata', text: JSON.stringify(payload),
      epistemic_status: 'construction_decision', evidence_type: 'creative_hypothesis', holder: 'meaning-model-server', subject: cut.parent_event_id,
      value_time: step, authority: { source: 'meaning-model-server', weight: 1 }, uncertainty: { kind: 'unknown' }, access_scopes: scopes,
      render: 'exclude', training: 'exclude', provenance };
    const edges = [
      { id: `${input.record.nodeId}.placement`, source: endpoint(rootId), target: endpoint(input.record.nodeId), family: 'structural', relation: 'contains', order: 2_000_000 + step, access_scopes: scopes, provenance },
      { id: `${input.record.nodeId}.cut`, source: endpoint(input.record.nodeId), target: { kind: 'anchor', anchor_kind: 'event', anchor_id: cut.parent_event_id }, family: 'grounding', relation: 'draws_from', access_scopes: scopes, provenance },
      ...priorDraws.map((prior) => ({ id: `${input.record.nodeId}.rerolls.${prior.nodeId}`, source: endpoint(input.record.nodeId), target: endpoint(prior.nodeId), family: 'revision', relation: 'rerolls', access_scopes: scopes, provenance })),
    ];
    const stored = await service.applyNarrativeBatch({ requestId: input.record.requestId, previousGraphHash: graphHash,
      narrativeBatch: { schema: 'life-sim-rust-narrative-batch/v1', previous_graph_hash: graphHash,
        reason: `Record direction draw ${input.record.nodeId} over ${cut.id}.`, provenance, add_roots: [], add_nodes: [node], add_edges: edges } });
    recorded = { nodeId: input.record.nodeId, documentRootId: rootId, graphHash: stored.graphHash ?? null, stored };
  }
  return { ...draw, drawIndex: priorDraws.length, reroll: priorDraws.length > 0, priorDraws, recorded,
    graphHash: recorded?.graphHash ?? input.record?.graphHash ?? null, previousGraphHash: graphHash ?? input.record?.graphHash ?? null,
    ...(reboundFrom ? { rebound: `The graph was bound to ${reboundFrom.slice(0, 12)}, behind the drawn model; it is now bound to ${modelHash.slice(0, 12)}.` } : {}),
    ...(drawnInstead ? { drawnAgainst: `The graph is bound to ${modelHash}, a later revision that holds the same Cut: the draw is recorded against it, not ${drawnInstead.slice(0, 12)}.` } : {}),
    graphMutation: Boolean(recorded), worldMutation: false,
    nextStep: `${draw.realizedIsRemainder
      ? `The remainder was drawn: the model holds more possibilities here than the named answers. Open the remainder rather than writing the continuation yourself: add a Cut on ${cut.parent_event_id} conditioned on this Cut's remainder (conditioning: { cut_id: '${cut.id}', answer_key: 'remainder' }) whose answers name the continuations the remainder holds, estimate it from the modeled state, and draw it; where the continuation is yours to construct, link the realized Event with a realizes_forecast relation. Do not renormalize the named answers or draw this Cut again; a further draw over it is recorded as a reroll.`
      : `Where the continuation is yours to construct, as in a story or a game world, build ${realized} as the realized continuation: record its Event with life_events_record and realizes: { cut: '${cut.id}', answer: '${realized}' } on it, which links it from ${cut.parent_event_id} as what was drawn. A further draw over this Cut is recorded as a reroll.`} ${DESCRIBING_DRAW}` };
}
