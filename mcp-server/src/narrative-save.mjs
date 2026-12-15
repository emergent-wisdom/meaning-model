// Writing a document's rendered text to files, so that an author never sends the same prose twice.
//
// The graph holds the text; a file is an export. In a story run of 25 November 2026 the writer put every chapter
// into the graph as passages and then wrote the same chapter again as a file, 13,000 characters each time, because
// nothing else made the files. This writes them from the graph: one Markdown file for the whole document and one for
// each top-level part, numbered in reading order, in a folder the caller names.
//
// The folder keeps a small record of what was written here (life-narrative-save.json: each file's part and digest).
// A later save replaces a file only if it is in that record and unchanged since, removes a recorded file whose part is
// gone or renumbered, and leaves every other file as it is, named in the reply: a file someone edited by hand, or one
// this tool did not write, is never overwritten.
import { createHash } from 'node:crypto';
import { lstat, mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import * as z from 'zod/v4';
import { absoluteHistoryPath } from './construction-files.mjs';
import { countProseWords } from '../viewer/public/story-time.js';

const RECORD = 'life-narrative-save.json';
const RECORD_SCHEMA = 'meaning-model-narrative-save/v1';
const MAX_FILES = 400;
const sha = (text) => createHash('sha256').update(text, 'utf8').digest('hex');
const slug = (text) => String(text ?? '').normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/gu, '-').replace(/^-+|-+$/gu, '').slice(0, 60);
const sourceId = (edge) => (edge.source?.kind === 'node' ? edge.source.node_id : null);
const targetId = (edge) => (edge.target?.kind === 'node' ? edge.target.node_id : null);

export const saveFolder = absoluteHistoryPath.describe('An absolute path to a folder on the computer the server runs on. It is created when its parent exists.');
export const narrativeSaveSchema = z.object({
  graphHash: z.string().regex(/^[a-f0-9]{64}$/u),
  folder: saveFolder,
  accessScopes: z.array(z.string().trim().min(1).max(256)).max(64).default([]),
  parts: z.boolean().default(true).describe('Also one file for each top-level part (a chapter, a section), besides the whole document.'),
}).strict();

async function readRecord(folder) {
  try {
    const record = JSON.parse(await readFile(join(folder, RECORD), 'utf8'));
    return record?.schema === RECORD_SCHEMA && record.files && typeof record.files === 'object' ? record : { files: {} };
  } catch { return { files: {} }; }
}
const digestOf = async (path) => { try { return sha(await readFile(path, 'utf8')); } catch { return null; } };

// The files a graph renders to: the whole of each document, and each part directly under it that holds something.
export async function narrativeFiles(service, { graphHash, accessScopes = [], parts = true }) {
  const scopes = [...new Set(accessScopes)].sort();
  const view = await service.queryNarrativeGraph({ graphHash, expectedGraphHash: graphHash, mode: 'full', includeContent: true, accessScopes: scopes });
  const nodes = new Map(view.nodes.map((node) => [node.id, node]));
  const children = (parentId) => view.edges.filter((edge) => edge.relation === 'contains' && sourceId(edge) === parentId && nodes.has(targetId(edge)))
    .sort((a, b) => (a.order ?? Number.MAX_SAFE_INTEGER) - (b.order ?? Number.MAX_SAFE_INTEGER) || String(a.id).localeCompare(String(b.id))).map(targetId);
  // A document to save is a root that holds rendered text: notes, draws and reviews are filed under roots of their own.
  const rendered = (nodeId, seen = new Set()) => {
    if (seen.has(nodeId)) return false;
    seen.add(nodeId);
    const node = nodes.get(nodeId);
    return Boolean(node) && ((node.role === 'story_passage' && node.render === 'include' && String(node.text ?? '').trim()) || children(nodeId).some((childId) => rendered(childId, seen)));
  };
  const render = async (nodeId) => String((await service.renderNarrativeGraph({ graphHash, expectedGraphHash: graphHash, rootIds: [nodeId], accessScopes: scopes })).text ?? '');
  const files = []; const names = new Set();
  const unique = (base) => { let name = `${base}.md`; for (let n = 2; names.has(name); n += 1) name = `${base}-${n}.md`; names.add(name); return name; };
  for (const rootId of view.roots ?? []) {
    const root = nodes.get(rootId);
    if (root?.role !== 'document_root' || !rendered(rootId)) continue;
    const whole = await render(rootId);
    if (!whole.trim()) continue;
    files.push({ file: unique(slug(root.title ?? root.id) || 'document'), nodeId: rootId, text: whole });
    if (!parts) continue;
    const holding = children(rootId).filter((childId) => nodes.get(childId).role === 'story_passage' && children(childId).length && rendered(childId));
    const width = Math.max(2, String(holding.length).length);
    for (const [index, partId] of holding.entries()) {
      if (files.length >= MAX_FILES) throw new Error(`The document has more than ${MAX_FILES} parts to save: save with parts false, or save a part of it.`);
      const text = await render(partId);
      if (!text.trim()) continue;
      const part = nodes.get(partId);
      files.push({ file: unique(`${String(index + 1).padStart(width, '0')}-${slug(part.title ?? part.id) || 'part'}`), nodeId: partId, text });
    }
  }
  return files;
}

export async function saveNarrative(service, raw) {
  const input = narrativeSaveSchema.parse(raw);
  const folder = resolve(input.folder);
  const files = await narrativeFiles(service, input);
  if (!files.length) throw new Error('The graph renders no text to save: write passages with life_passage_write first.');
  const stat = await lstat(folder).catch(() => null);
  if (stat && !stat.isDirectory()) throw new Error(`${folder} is a file, not a folder: name a folder to save into.`);
  if (!stat) {
    const parent = await lstat(dirname(folder)).catch(() => null);
    if (!parent?.isDirectory()) throw new Error(`${folder} cannot be created, since ${dirname(folder)} is not a folder: name a folder whose parent exists.`);
    await mkdir(folder);
  }
  const before = await readRecord(folder);
  const record = { schema: RECORD_SCHEMA, graphHash: input.graphHash, files: {} };
  const written = []; const kept = [];
  for (const { file, nodeId, text } of files) {
    const body = `${text.replace(/\s+$/u, '')}\n`;
    const digest = sha(body);
    const path = join(folder, file);
    const now = await digestOf(path);
    const ours = before.files[file]?.sha256 ?? null;
    if (now !== null && now !== digest && now !== ours) {
      // A file this tool did not write, or one changed since it did: left as it is.
      kept.push(`${file} was ${ours ? 'changed since it was saved' : 'not written by this tool'}: left as it is. Move it away to have it saved again.`);
      if (ours) record.files[file] = before.files[file];
      continue;
    }
    if (now !== digest) { await writeFile(`${path}.saving`, body, { mode: 0o644 }); await rename(`${path}.saving`, path); }
    record.files[file] = { nodeId, sha256: digest };
    written.push({ file, words: countProseWords(text), ...(now === digest ? { unchanged: true } : {}) });
  }
  // Files written here before whose part is gone or renumbered: removed if unchanged since, kept if someone edited them.
  const removed = [];
  for (const [file, entry] of Object.entries(before.files)) {
    if (record.files[file] || !/^[a-z0-9][a-z0-9-]*\.md$/u.test(file)) continue;
    const now = await digestOf(join(folder, file));
    if (now === null) continue;
    if (now === entry.sha256) { await unlink(join(folder, file)).catch(() => {}); removed.push(file); }
    else kept.push(`${file} belongs to no part now and was changed since it was saved: left as it is.`);
  }
  await writeFile(join(folder, RECORD), `${JSON.stringify(record, null, 1)}\n`, { mode: 0o644 });
  return { folder, graphHash: input.graphHash, saved: written.map((item) => `${item.file} (${item.words} words${item.unchanged ? ', unchanged' : ''})`),
    ...(removed.length ? { removed } : {}), ...(kept.length ? { kept } : {}) };
}

export const narrativeSaveDescription = 'Write a document\'s text from the graph to Markdown files, so the same prose is never sent twice: one file for the whole document and one for each top-level part (a chapter, a section), numbered in reading order, in the folder you name. The graph holds the text and a file is an export; call this after writing or editing passages instead of writing a file yourself (life_passage_write does it in the same call when given saveTo). The folder keeps a small record of what was saved (life-narrative-save.json). A later save replaces only files recorded there and unchanged since, removes a recorded file whose part is gone or renumbered, and leaves any other file as it is, named under kept. The reply is short: the folder, the file names and their word counts.';
