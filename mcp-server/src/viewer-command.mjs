// meaning-model-mcp --viewer: the viewer on saved work, with no assistant connected.
//
// Between sessions no server runs, so a viewer link from a session is dead, and a store is for one server process.
// This command never opens the store itself: it copies the store named by LIFE_SIM_STATE_FILE, starts an engine on
// the copy, opens the read-only viewer on the newest saved work that the given scopes show, prints the link, and
// stays until it is stopped. The copy is removed when it stops. Run it again to see newer work.
//
// The copy is a plain copy of the files. Taken at the very moment another process writes the store it can come out
// torn; the engine then refuses the copy or the viewer shows less, and nothing has touched the store. Run it again.
import { cpSync, existsSync, mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';

export const VIEWER_USAGE = 'meaning-model-mcp --viewer [--scopes=author,reader] [--graph=<graphHash>]';

// The arguments after --viewer: the scopes to read with (default author, under which notes and conclusions are
// stored), and optionally one exact graph revision in place of the newest saved work.
export function parseViewerArguments(args) {
  const options = { accessScopes: ['author'], graphHash: null };
  for (const arg of args) {
    const scopes = /^--scopes=(.*)$/u.exec(arg);
    const graph = /^--graph=([a-f0-9]{64})$/u.exec(arg);
    if (scopes) options.accessScopes = [...new Set(scopes[1].split(',').map((scope) => scope.trim()).filter(Boolean))].sort();
    else if (graph) options.graphHash = graph[1];
    else throw new Error(`Unknown argument ${arg}. Usage: ${VIEWER_USAGE}`);
  }
  return options;
}

// A copy of a store in a folder of its own, with the files SQLite keeps beside it when they exist.
export function copyStore(store) {
  if (!store) throw new Error('LIFE_SIM_STATE_FILE is not set: set it to the store whose saved work you want to see.');
  if (!existsSync(store) || !statSync(store).isFile()) throw new Error(`LIFE_SIM_STATE_FILE names ${store}, which is not a file.`);
  const folder = mkdtempSync(join(tmpdir(), 'meaning-model-viewer-'));
  const copy = join(folder, basename(store));
  cpSync(store, copy);
  for (const suffix of ['-wal', '-shm']) if (existsSync(`${store}${suffix}`)) cpSync(`${store}${suffix}`, `${copy}${suffix}`);
  return { folder, copy };
}

// Starts the viewer on a copy of the store and returns what was opened and how to stop it. The engine takes its store
// from the environment of this process when it is created, so the setting is pointed at the copy for exactly that
// long and put back; nothing here can open the original.
export async function startViewer({ args = [], store = process.env.LIFE_SIM_STATE_FILE, log = console.log } = {}) {
  const options = parseViewerArguments(args);
  const original = String(store ?? '').trim();
  const { folder, copy } = copyStore(original);
  let service = null; let viewer = null;
  const stop = async () => {
    await viewer?.close().catch(() => {});
    await service?.close().catch(() => {});
    rmSync(folder, { recursive: true, force: true });
  };
  try {
    const { LifeSimulationService } = await import('./service.mjs');
    const { createModelViewer } = await import('./viewer-server.mjs');
    const { listSavedWork } = await import('./saved-work.mjs');
    const before = process.env.LIFE_SIM_STATE_FILE;
    process.env.LIFE_SIM_STATE_FILE = copy;
    try { service = new LifeSimulationService(); } finally {
      if (before === undefined) delete process.env.LIFE_SIM_STATE_FILE; else process.env.LIFE_SIM_STATE_FILE = before;
    }
    await service.initialize();
    let graphHash = options.graphHash; let title = null;
    if (!graphHash) {
      const { heads } = await listSavedWork(service, { accessScopes: options.accessScopes, limit: 25 });
      const newest = heads.find((head) => head.sourceKind === 'model') ?? null;
      if (!newest) throw new Error(`The store holds no saved work that the scopes ${JSON.stringify(options.accessScopes)} show. Give the scopes the work was written under with --scopes=a,b.`);
      graphHash = newest.graphHash; title = newest.title;
    }
    viewer = createModelViewer(service);
    // The viewer shows the whole of a work or nothing, so scopes that hide a part of it are refused there.
    const opened = await viewer.open({ graphHash, accessScopes: options.accessScopes, mode: 'snapshot' }).catch((error) => {
      throw new Error(`${error.message} The viewer shows a work whole or not at all: give every scope it was written under with --scopes=a,b (given: ${options.accessScopes.join(',') || 'none'}).`);
    });
    log(`Meaning Model viewer${title ? `: ${title}` : ''}`);
    log(`Open: ${opened.url}`);
    log(`Graph ${opened.graphHash ?? graphHash}, model ${opened.modelHash ?? 'unknown'}.`);
    log(`Read from a copy of ${original}, taken now. The store itself is not opened. Run this again to see newer work; stop it with Ctrl-C.`);
    return { url: opened.url, graphHash: opened.graphHash ?? graphHash, modelHash: opened.modelHash ?? null, copy, stop };
  } catch (error) {
    await stop();
    throw error;
  }
}
