// Add-only writes need not chain graph hashes by hand. A note, review, author record, world stage or direction only
// adds records, so it may name any earlier revision of its graph and goes to the graph's newest head, provided that
// head is the only one descending from it. A retry of a request that already succeeded resolves to the revision the
// first attempt wrote against, so it rebuilds the same batch and receives the same receipt. Edits, revisions and
// scene preparation keep exact hashes: they depend on what was read.
import { createHash } from 'node:crypto';
import { AsyncLocalStorage } from 'node:async_hooks';
import { pushAll } from './arrays.mjs';

// One write at a time to one graph. A write looks up the newest head and then adds to it, in several engine calls: two
// sent together both found the same head, and the second split the graph. So the writes this process sends to one graph
// take turns, and each looks up its head when the one before has ended, stored or refused. A writer that calls another
// writer has the turn already and does not wait for itself.
const turns = new WeakMap(); // service -> graph id -> the end of the last turn asked for
const holding = new AsyncLocalStorage();

export async function inTurn(service, graphHash, work) {
  if (!service || !graphHash || holding.getStore()?.open) return work();
  const listing = await Promise.resolve().then(() => service.listNarrativeRevisions({})).catch(() => null);
  const self = listing?.revisions?.find((revision) => revision.graph_hash === graphHash);
  const graph = self?.graph_id ?? graphHash;
  if (!turns.has(service)) turns.set(service, new Map());
  const ends = turns.get(service);
  const turn = { open: true, sentAtHead: self?.is_head ? graphHash : null };
  const done = (ends.get(graph) ?? Promise.resolve()).then(() => holding.run(turn, work));
  const end = done.catch(() => {}).then(() => { turn.open = false; if (ends.get(graph) === end) ends.delete(graph); });
  ends.set(graph, end);
  return done;
}

// Whether the write whose turn it is named this revision while it was still a head. What has moved the graph on since
// was then sent together with it, and its writer could not know of it.
export function headWhenSent(graphHash) {
  const turn = holding.getStore();
  return Boolean(turn?.open && graphHash && turn.sentAtHead === graphHash);
}

export async function resolveAppendHead(service, graphHash, requestId, exact = false) {
  if (exact) return { graphHash, advancedFrom: null };
  const prior = service.narrativeBatchReceipt?.(requestId) ?? null;
  if (prior) return { graphHash: prior.previousGraphHash, advancedFrom: prior.previousGraphHash === graphHash ? null : graphHash };
  let listing;
  try { listing = await service.listNarrativeRevisions({}); } catch { return { graphHash, advancedFrom: null }; }
  const { self, heads } = descendantHeads(listing, graphHash);
  if (!self || self.is_head) return { graphHash, advancedFrom: null };
  if (heads.length === 1) return { graphHash: heads[0], advancedFrom: graphHash };
  // Calls sent together that fork the model fork the graph with it. A write sent with them goes to the newest head.
  if (heads.length && headWhenSent(graphHash)) return { graphHash: listing.revisions.findLast((revision) => heads.includes(revision.graph_hash)).graph_hash, advancedFrom: graphHash };
  throw new Error(`Graph ${self.graph_id} has branched after ${graphHash.slice(0, 12)}: its heads are ${heads.map((hash) => hash.slice(0, 12)).join(', ')}. Pass the head to add to.`);
}

// Resolve descendants, never a sibling with the same graph id.
export function descendantHeads(listing, graphHash) {
  const revisions = new Map((listing?.revisions ?? []).map((revision) => [revision.graph_hash, revision]));
  const self = revisions.get(graphHash);
  const heads = []; const queue = [graphHash]; const seen = new Set();
  while (queue.length) {
    const hash = queue.shift();
    if (seen.has(hash)) continue;
    seen.add(hash);
    const revision = revisions.get(hash);
    if (!revision) continue;
    if (revision.is_head) heads.push(hash);
    pushAll(queue, revision.child_hashes ?? []);
  }
  return { self, heads };
}

// What a caller's access scopes hide can still hold the place an add-only record would take: a sibling at the next
// order, or a holder's root or a reference with the same id, made for another audience. The record then takes a higher
// order, or an id of its own made from what it is and the scopes it is written under (named in ownIds), and nothing
// hidden is read or named. A refusal about anything else stands, and with keepOrders one about an order too.
export async function appendBesideHidden(apply, batch, accessScopes, keepOrders = false) {
  const ownIds = {};
  for (let step = 1; ; step *= 2) {
    try { return { result: await apply(batch), ownIds }; } catch (error) {
      const next = error?.code === 'invalid_request' && step < 2 ** 40 ? besideHidden(batch, error.message, accessScopes, step, ownIds, keepOrders) : null;
      if (!next) throw error;
      batch = next;
    }
  }
}
// An author record's text names the root it is under.
function underRoot(node, taken, own) {
  let payload; try { payload = JSON.parse(node.text); } catch { return node; }
  return payload?.authoringClock?.rootId === taken ? { ...node, text: JSON.stringify({ ...payload, authoringClock: { ...payload.authoringClock, rootId: own } }) } : node;
}
function besideHidden(batch, refusal, accessScopes, step, ownIds, keepOrders) {
  const parent = /contains siblings under (.+) reuse order \d+$/u.exec(refusal)?.[1];
  const under = (edge) => edge.relation === 'contains' && edge.source?.node_id === parent;
  if (parent) return !keepOrders && batch.add_edges.some(under) ? { ...batch, add_edges: batch.add_edges.map((edge) => (under(edge) ? { ...edge, order: edge.order + step } : edge)) } : null;
  const taken = /narrative batch node (.+) collides with an existing or added node$/u.exec(refusal)?.[1];
  const node = batch.add_nodes.find((item) => item.id === taken);
  if (!node || !(node.node_type === 'model_reference' || (node.node_type === 'understanding_process_root' && (node.holder || node.subject)))) return null;
  const own = `${taken.slice(0, 237)}.${createHash('sha256').update(JSON.stringify([node.text, accessScopes])).digest('hex').slice(0, 12)}`;
  ownIds[Object.keys(ownIds).find((id) => ownIds[id] === taken) ?? taken] = own;
  const at = (endpoint) => (endpoint?.node_id === taken ? { ...endpoint, node_id: own } : endpoint);
  return { ...batch, add_roots: batch.add_roots.map((id) => (id === taken ? own : id)),
    add_nodes: batch.add_nodes.map((item) => (item === node ? { ...item, id: own } : underRoot(item, taken, own))),
    add_edges: batch.add_edges.map((edge) => ({ ...edge, id: edge.id === `${taken}.placement` ? `${own}.placement` : edge.id, source: at(edge.source), target: at(edge.target) })) };
}
