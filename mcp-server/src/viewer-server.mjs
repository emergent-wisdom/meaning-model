// A viewer belongs to this MCP process and opens selected immutable revisions
// and the author/reader lives explicitly declared by their current story records.
import { randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { createGunzip, gzip } from 'node:zlib';
import * as z from 'zod/v4';
import { viewerGraphHistory } from './construction-record.mjs';
import { buildViewerData } from './viewer-data.mjs';
import { declaredViewerLives, renderViewerDocument } from './viewer-snapshot.mjs';
import { followedGraphHead } from './viewer-live.mjs';
import { branchesOf } from './model-lineage.mjs';

const hash = z.string().regex(/^[a-f0-9]{64}$/u);
const selectionFields = {
  graphHash: hash.optional().describe('The exact model-bound graph revision, including its prose and construction history.'),
  modelHash: hash.optional().describe('An exact model revision to inspect without a narrative graph.'),
  accessScopes: z.array(z.string().trim().min(1).max(256)).max(64).default([]),
  title: z.string().trim().min(1).max(200).optional(),
  mode: z.enum(['snapshot', 'live']).default('snapshot').describe('Use live while building: the link follows saved descendants of graphHash, and the newer model revisions this server records from the model it shows (each life_series_record or model revision), without reopening. Pauses at a graph fork or insufficient scopes. snapshot keeps the exact revision.'),
};
const oneRevision = (input) => Boolean(input.graphHash) !== Boolean(input.modelHash);
const revisionMessage = { message: 'Supply exactly one graphHash or modelHash.' };
const additionalModelSchema = z.object(selectionFields).strict().refine(oneRevision, revisionMessage);
export const modelViewerSchema = z.object({
  ...selectionFields,
  additionalModels: z.array(additionalModelSchema).max(15).optional().describe('Other exact model or graph revisions to offer in this viewer’s model chooser. Every entry needs its own complete accessScopes. Current declared author/reader life models are added automatically beneath their story in the chooser, using the declaring graph’s scopes. Each remains a separate world. The complete group is limited to 16 views.'),
}).strict().refine(oneRevision, {
  message: 'Supply exactly one graphHash or modelHash.',
});
// How many model revisions one live view replays for record births; earlier ones fold into the first shown.
const MAX_FOLLOWED_MODELS = 60;

const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon' };
const defaultPublicDirectory = fileURLToPath(new URL('../viewer/public/', import.meta.url));
const maximumSnapshots = 16;
// The charts, manuscript and inspection view repeat much of the same data.
// Keep the per-link storage bound and limit decoded bytes independently.
const maximumSnapshotBytes = 64 * 1024 * 1024;
const maximumDecodedBytes = 128 * 1024 * 1024;
const compress = promisify(gzip);

// inspectModel and construction history contain administrative model definitions. This is a
// complete author view, not a scoped projection: refuse incomplete scope access before serving it.
// The model a graph's head is bound to: the last model any of its revisions names, as the viewer data replays them.
function graphBoundModel(history) {
  let bound = null;
  for (const revision of history.revisions ?? []) bound = revision.definition?.source?.model_hash ?? revision.delta?.source?.model_hash ?? bound;
  return bound ?? history.models?.at(-1)?.modelHash ?? null;
}

function requireModelScopes(value, allowed) {
  if (Array.isArray(value)) { for (const item of value) requireModelScopes(item, allowed); return; }
  if (!value || typeof value !== 'object') return;
  for (const [key, item] of Object.entries(value)) {
    if (key === 'access_scopes' && Array.isArray(item)) {
      if (item.some((scope) => !allowed.has(scope))) throw new Error('The complete model viewer requires access to every scoped record. The supplied accessScopes are insufficient.');
    } else requireModelScopes(item, allowed);
  }
}

export function createModelViewer(service, { buildData = buildViewerData, publicDirectory = defaultPublicDirectory } = {}) {
  const root = resolve(publicDirectory);
  const snapshots = new Map();
  // Opening a view's own link marks this browser as the one the views were given to; the bare address then lists
  // them there. Anything else at the bare address learns no link.
  const browserSecret = randomBytes(24).toString('hex');
  const cookieName = () => `meaning_model_viewer_${new URL(origin).port}`;
  let httpServer = null;
  let starting = null;
  let origin = null;
  let closed = false;

  // One refresh per token at a time; only replace the authorized snapshot after
  // all scope checks and serialization succeed. Never broaden its original grant.
  async function liveStatus(snapshot) {
    const live = snapshot.live;
    if (!live) return { mode: 'snapshot', graphHash: snapshot.graphHash, modelHash: snapshot.modelHash };
    if (!live.pending && Date.now() - live.checkedAt >= 1_000) {
      // The bookkeeping runs after the refresh settles, never inside it: a refresh with nothing to wait for (a model
      // view with no new revision) would otherwise clear pending before it was set, and the view would stop following.
      live.pending = (async () => {
        try {
          let graphHash = snapshot.graphHash, prepared = null;
          if (live.graphId) {
            const listing = await service.listNarrativeRevisions({ graphId: live.graphId });
            const next = followedGraphHead(listing, live.anchor);
            if (next.status !== 'following') { live.status = next.status; return; }
            graphHash = next.graphHash;
            if (graphHash !== snapshot.graphHash) prepared = await prepareSnapshot({ ...live.selection, graphHash });
          }
          // The model revisions recorded since the graph's binding, or since the opened model: each life_series_record
          // and revision this server wrote, so the view fills as the agent records.
          const shown = prepared ?? snapshot;
          const newest = typeof service.newestModelDescendant === 'function' ? service.newestModelDescendant(shown.boundModelHash) : shown.boundModelHash;
          if (newest && newest !== shown.modelHash) {
            prepared = await prepareSnapshot({ ...live.selection, ...(graphHash ? { graphHash } : {}), followModelHash: newest }, live.models ??= new Map());
          }
          if (prepared) {
            if (live.graphId && prepared.graphId !== live.graphId) throw new Error('The graph identity changed.');
            Object.assign(snapshot, prepared);
          }
          live.status = 'following';
        } catch { live.status = 'unavailable'; }
      })().finally(() => { live.checkedAt = Date.now(); live.pending = null; });
    }
    await live.pending;
    return { mode: 'live', status: live.status, graphHash: snapshot.graphHash, modelHash: snapshot.modelHash,
      pollIntervalMs: 2_000, message: live.status === 'branched'
        ? 'Live paused: this story has branched. Ask the assistant to open the branch you want.'
        : live.status === 'unavailable'
          ? 'Live paused: the next revision is unavailable with this link’s original access. Ask the assistant to check its scopes and stored history.'
          : 'Live · saved revisions' };
  }

  function groupViews(token) {
    const snapshot = snapshots.get(token);
    return snapshot.group.filter((member) => snapshots.has(member)).map((member) => {
      const item = snapshots.get(member);
      const relatedViews = item.relatedViews.filter((related) => snapshots.has(related.token))
        .map(({ token: relatedToken, role }) => ({ url: `${origin}/${relatedToken}/`, role }));
      return { url: `${origin}/${member}/`, title: item.title, modelHash: item.modelHash,
        graphHash: item.graphHash, selected: member === token,
        ...(relatedViews.length ? { relatedViews } : {}) };
    });
  }

  // The bare address: the views opened in this process, newest first, for the browser that opened one of them.
  function viewsPage(request) {
    const escape = (value) => String(value).replace(/[&<>"']/gu, (character) => `&#${character.charCodeAt(0)};`);
    const cookies = Object.fromEntries((request.headers.cookie ?? '').split(';').map((part) => part.trim().split('='))
      .filter(([name, value]) => name && value !== undefined));
    const known = cookies[cookieName()] === browserSecret;
    const groups = [...new Map([...snapshots.values()].map((snapshot) => [snapshot.group[0], snapshot.group])).values()].reverse();
    const label = (item) => item.title ?? (item.graphHash ? `Story graph ${item.graphHash.slice(0, 12)}` : `Model ${item.modelHash.slice(0, 12)}`);
    const list = groups.map((group) => {
      const members = group.filter((token) => snapshots.has(token)).map((token) => {
        const item = snapshots.get(token);
        return `<a href="/${token}/">${escape(label(item))}</a> <span>${item.live ? 'live' : 'snapshot'} · ${escape(item.graphHash ? `graph ${item.graphHash.slice(0, 12)}` : `model ${item.modelHash.slice(0, 12)}`)}</span>`;
      });
      // A group opened together (a story and its declared lives) stays together under its first view.
      return `<li>${members[0] ?? ''}${members.length > 1 ? `<ul>${members.slice(1).map((member) => `<li>${member}</li>`).join('')}</ul>` : ''}</li>`;
    }).join('');
    const body = known && groups.length
      ? `<p>The views opened in this session, newest first. Each link shows one model or story.</p><ol>${list}</ol>`
      : `<p>Each view has its own link. Open the link the assistant gave you; afterwards this address lists the views opened in this session, in that browser.</p><p>No link yet? Ask the assistant to open the model viewer.</p>`;
    return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Meaning Model viewer</title>
<style>:root{color-scheme:light dark}body{font:16px/1.5 system-ui,sans-serif;max-width:44rem;margin:3rem auto;padding:0 1rem}ol,ul{padding-left:1.2rem}li{margin:.3rem 0}span{color:GrayText;font-size:.9em}</style></head>
<body><h1>Meaning Model viewer</h1>${body}</body></html>`;
  }

  async function serve(request, response) {
    const send = (status, body = '', type = 'text/plain; charset=utf-8', headers = {}, compressed = false) => {
      const acceptsGzip = compressed && request.headers['accept-encoding']?.split(',').some((part) => part.trim().toLowerCase() === 'gzip');
      response.writeHead(status, { ...headers, 'Content-Type': type, 'Cache-Control': 'no-store',
        ...(compressed ? { Vary: 'Accept-Encoding' } : {}), ...(acceptsGzip ? { 'Content-Encoding': 'gzip', 'Content-Length': body.length } : {}),
        'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
        'Cross-Origin-Resource-Policy': 'same-origin', 'X-Frame-Options': 'DENY',
        'Content-Security-Policy': "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'" });
      if (request.method === 'HEAD') return response.end();
      if (compressed && !acceptsGzip) return pipeline([body], createGunzip(), response);
      response.end(body);
    };
    if (!origin || request.headers.host !== new URL(origin).host || (request.headers.origin && request.headers.origin !== origin)) return send(403, 'Forbidden');
    if (!['GET', 'HEAD'].includes(request.method)) return send(405, 'Read-only viewer');
    let path;
    try { path = decodeURIComponent(new URL(request.url, origin).pathname); } catch { return send(400, 'Invalid path'); }
    if (path === '/') return send(200, viewsPage(request), 'text/html; charset=utf-8');
    const [, token, ...segments] = path.split('/');
    const snapshot = snapshots.get(token);
    if (!snapshot) return send(404, 'This viewer link is unavailable. Ask the assistant to open the model again.');
    const relative = segments.join('/') || 'index.html';
    if (relative === 'data/index.json') return send(200, snapshot.index, 'application/json; charset=utf-8');
    if (relative === 'data/model.json') return send(200, snapshot.body, 'application/json; charset=utf-8', {}, snapshot.compressed);
    if (relative === 'data/views.json') return send(200, JSON.stringify(groupViews(token)), 'application/json; charset=utf-8');
    if (relative === 'data/live.json') return send(200, JSON.stringify(await liveStatus(snapshot)), 'application/json; charset=utf-8');
    const file = resolve(root, relative);
    const type = types[extname(file)];
    if (!file.startsWith(`${root}${sep}`) || !type) return send(404, 'Not found');
    const cookie = relative === 'index.html' ? { 'Set-Cookie': `${cookieName()}=${browserSecret}; Path=/; HttpOnly; SameSite=Strict` } : {};
    try { return send(200, await readFile(file), type, cookie); } catch { return send(404, 'Not found'); }
  }

  async function start() {
    if (closed) throw new Error('The viewer is closed.');
    if (!starting) {
      httpServer = createServer((request, response) => {
        serve(request, response).catch(() => { if (!response.headersSent) response.writeHead(500); response.end('Unable to serve the viewer.'); });
      });
      starting = new Promise((done, fail) => {
        httpServer.once('error', fail);
        httpServer.listen(0, '127.0.0.1', () => {
          httpServer.removeListener('error', fail);
          origin = `http://127.0.0.1:${httpServer.address().port}`;
          httpServer.unref();
          done();
        });
      });
    }
    await starting;
    if (closed) throw new Error('The viewer is closed.');
  }

  // The models from just after fromHash to toHash, oldest first, read back along their revision links. A live view
  // keeps the revisions it has read (known), so each rebuild reads only the new ones; it keeps no others.
  async function modelChain(fromHash, toHash, allowed, known = null) {
    const chain = [];
    for (let hash = toHash; hash && hash !== fromHash && chain.length < MAX_FOLLOWED_MODELS;) {
      let definition = known?.get(hash);
      if (!definition) {
        const inspected = await service.inspectModel({ modelHash: hash, includeDefinition: true });
        if (!inspected.model) throw new Error('A followed model revision is unavailable.');
        definition = inspected.model;
      }
      requireModelScopes(definition, allowed);
      chain.push({ modelHash: hash, definition });
      hash = definition.revision?.previous_model_hash ?? null;
    }
    if (known) { known.clear(); for (const entry of chain) known.set(entry.modelHash, entry.definition); }
    return chain.reverse();
  }

  async function prepareSnapshot(input, known = null) {
    let history; let readModel = null; let rendered = null; let documentRendered = null; let boundModelHash;
    const allowed = new Set(input.accessScopes);
    if (input.graphHash) {
      ({ history, readModel } = await viewerGraphHistory(service, input));
      rendered = await service.renderNarrativeGraph({ graphHash: input.graphHash, expectedGraphHash: input.graphHash, accessScopes: input.accessScopes });
      documentRendered = await renderViewerDocument(service, input, rendered);
      boundModelHash = graphBoundModel(history);
    } else {
      const inspected = await service.inspectModel({ modelHash: input.modelHash, includeDefinition: true });
      if (!inspected.model) throw new Error('The model revision is unavailable.');
      requireModelScopes(inspected.model, allowed);
      history = { schema: 'meaning-model-construction-history/v1', headGraphHash: null,
        models: [{ modelHash: input.modelHash, definition: inspected.model }], revisions: [] };
      boundModelHash = input.modelHash;
    }
    // A live view shows the model revisions recorded after the bound one, each with its own step, so their records
    // keep their births.
    if (input.followModelHash && input.followModelHash !== boundModelHash) {
      const held = new Set(history.models.map((entry) => entry.modelHash));
      history.models.push(...(await modelChain(boundModelHash, input.followModelHash, allowed, known)).filter((entry) => !held.has(entry.modelHash)));
      history.selectedModelHash = input.followModelHash;
    }
    // A model-only view has no carried ancestry. Read bounded immutable headers, not ancestor content, so editing
    // or removing the premise Event cannot make a hypothetical branch look like accepted history. Complete graph
    // histories already carry their ancestry and are resolved by buildViewerData without another store walk.
    if (!input.graphHash) {
      const modelHash = input.followModelHash ?? input.modelHash;
      const model = history.models.find((entry) => entry.modelHash === modelHash)?.definition;
      if (model?.revision) {
        const ancestry = await branchesOf(service, modelHash, { model });
        if (ancestry.truncated && !ancestry.branches.length) throw new Error('The model ancestry could not be checked far enough to distinguish a hypothetical branch from accepted history. Open its graph with its construction history instead.');
        history.branchAncestry = { modelHash, ...ancestry };
      }
    }
    const data = await buildData({ history, readModel, rendered, documentRendered, calls: [], name: 'model', title: input.title });
    const json = JSON.stringify(input.mode === 'live' ? { ...data, viewerLive: { mode: 'live', graphHash: input.graphHash ?? null, modelHash: data.modelHash ?? null } } : data);
    const bytes = Buffer.byteLength(json);
    if (bytes > maximumDecodedBytes) throw new Error('This model is too large for the local viewer snapshot (128 MiB decoded maximum).');
    const compressed = bytes > 1024 * 1024;
    const body = compressed ? await compress(json, { level: 1 }) : json;
    if (Buffer.byteLength(body) > maximumSnapshotBytes) throw new Error('This model is too large for the local viewer snapshot (64 MiB stored maximum).');
    const index = JSON.stringify({ default: 'model', runs: [{ name: 'model', title: data.title ?? input.title ?? 'Meaning Model', label: data.title ?? 'Meaning Model', generatedAt: data.generatedAt, live: input.mode === 'live' }] });
    return { body, compressed, index, title: data.title ?? input.title ?? 'Meaning Model',
      graphId: history.graphId ?? data.inspection?.graph?.id ?? null,
      relatedLives: input.graphHash ? declaredViewerLives(data, input.accessScopes) : [],
      modelHash: data.modelHash ?? input.modelHash ?? null, boundModelHash, graphHash: input.graphHash ?? null };
  }

  return {
    async open(raw) {
      if (closed) throw new Error('The viewer is closed.');
      const input = modelViewerSchema.parse(raw);
      const prepared = [], revisions = new Set();
      // Scope checks and serialization must all succeed before any token is issued or evicted.
      for (const selection of [input, ...(input.additionalModels ?? [])]) {
        const snapshot = await prepareSnapshot(selection), key = selection.graphHash ? `graph:${selection.graphHash}` : `model:${selection.modelHash}`;
        if (!revisions.has(key)) {
          if (selection.mode === 'live') {
            if (selection.graphHash && !snapshot.graphId) throw new Error('Live mode requires a stored model-bound graph identity.');
            snapshot.live = { anchor: selection.graphHash ?? null, graphId: selection.graphHash ? snapshot.graphId : null,
              selection: { ...(selection.graphHash ? { graphHash: selection.graphHash } : { modelHash: selection.modelHash }),
                accessScopes: [...selection.accessScopes], title: selection.title, mode: 'live' },
              checkedAt: 0, pending: null, status: 'following' };
          }
          prepared.push(snapshot); revisions.add(key);
        }
      }
      // An explicit graph of a life is richer than its model-only view. Keep it
      // (and its caller-supplied scopes/title) instead of making a duplicate.
      const selectedModels = new Set(prepared.map((snapshot) => snapshot.modelHash));
      const related = prepared.flatMap((snapshot) => snapshot.relatedLives);
      for (const selection of related) {
        if (selectedModels.has(selection.modelHash)) continue;
        if (prepared.length >= maximumSnapshots) throw new Error('The selected books and their declared author/reader lives exceed 16 viewer choices. Open fewer additionalModels in this group.');
        prepared.push(await prepareSnapshot(selection)); selectedModels.add(selection.modelHash);
      }
      await start();
      const group = Object.freeze(prepared.map(() => randomBytes(24).toString('hex')));
      prepared.forEach((snapshot, index) => {
        // These choices belong to the declarations authorized when the group
        // opened. Live books may advance, but their life choices remain exact
        // snapshots; changing a declaration must not silently add a new world.
        const relatedViews = snapshot.relatedLives.flatMap(({ modelHash, role }) => {
          const target = prepared.findIndex((candidate) => candidate.modelHash === modelHash);
          return target < 0 || target === index ? [] : [{ token: group[target], role }];
        });
        snapshots.set(group[index], { ...snapshot, group, relatedViews });
      });
      while (snapshots.size > maximumSnapshots) snapshots.delete(snapshots.keys().next().value);
      const token = group[0], primary = prepared[0];
      return { schema: 'meaning-model-viewer-open/v1', url: `${origin}/${token}/`, readOnly: true, mode: input.mode,
        modelHash: primary.modelHash, graphHash: primary.graphHash,
        ...(group.length > 1 ? { views: groupViews(token) } : {}),
        instructions: `Open this link in a browser on the same computer as the MCP server. ${input.mode === 'live' ? 'It follows saved graph revisions and their prose, and each model revision recorded through this server after the one it shows, preserving reading context through page refreshes. Updates wait while you scroll or type. A graph fork pauses following; open the intended branch explicitly. Scopes never expand. Model-only life choices remain exact snapshots.' : 'It shows the exact selected revision. Reopen after changes, or use mode live while building.'} The Model chooser groups declared author/reader lives beneath their stories, preserving each world’s own data and time. It also includes explicitly grouped revisions. Links last while this MCP process runs; the 16 most recently opened views are kept. Once a browser has opened one of these links, the bare address ${origin}/ lists the views opened in this session there.` };
    },
    async close() {
      closed = true;
      snapshots.clear();
      if (!httpServer) return;
      try { await starting; } catch { return; }
      await new Promise((done) => { httpServer.close(done); httpServer.closeAllConnections(); });
    },
  };
}

export function registerViewerTools(server, service) {
  const viewer = createModelViewer(service);
  server.registerTool('life_model_viewer_open', {
    title: 'Open the model viewer',
    description: 'Open a read-only local browser viewer. Open it early in mode live, with graphHash or modelHash, so the user watches the model fill as you build: the link follows saved graph revisions and their prose, and every model revision this server records after the one shown (each life_series_record among them), without reopening. Live follows only an unambiguous graph lineage, pauses at graph forks or insufficient scopes, and preserves reading context through guarded page refreshes; this is saved-revision following, not token streaming. mode snapshot (default) preserves the exact modelHash or graphHash. The chooser groups current declared author/reader life snapshots beneath their stories without merging their worlds, plus optional additionalModels; each entry has its own complete accessScopes and mode. This complete author view refuses partial access and never widens scopes. It is bundled; no download or website account is required. Return the local URL, which runs on the same computer as the MCP server.',
    inputSchema: modelViewerSchema,
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, async (input) => {
    const result = await viewer.open(input);
    return { content: [{ type: 'text', text: `Open the model: ${result.url}\n\n${result.instructions}` }], structuredContent: result };
  });
  return viewer;
}
