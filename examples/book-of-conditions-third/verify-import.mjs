// Import the third Book of Conditions through the public MCP tools into a new local database and check it against
// its publication manifest. Nothing is regenerated and no writer's state is touched.
//
//   node examples/book-of-conditions-third/verify-import.mjs <a fresh output directory>
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '../../mcp-server/node_modules/@modelcontextprotocol/client/dist/index.mjs';
import { StdioClientTransport } from '../../mcp-server/node_modules/@modelcontextprotocol/client/dist/stdio.mjs';

export const directory = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(directory, '../..');
export const defaultEngine = process.env.LIFE_SIM_ENGINE_BIN
  || path.join(repo, 'rust-engine/target/release/life-sim-engine');
const digest = bytes => createHash('sha256').update(bytes).digest('hex');

// The manifest, the manuscript and the bundle as published, with the file checksums the manifest declares.
export function readEdition(source = directory) {
  const manifest = JSON.parse(fs.readFileSync(path.join(source, 'PUBLICATION-MANIFEST.json'), 'utf8'));
  const prose = fs.readFileSync(path.join(source, manifest.proseFile));
  const bundle = fs.readFileSync(path.join(source, manifest.bundleFile));
  assert.equal(digest(prose), manifest.proseSha256, 'The manuscript does not match the checksum in the manifest');
  assert.equal(digest(bundle), manifest.fileSha256, 'The construction file does not match the checksum in the manifest');
  return { manifest, prose: prose.toString('utf8'), bundlePath: path.join(source, manifest.bundleFile) };
}

// What the manifest's inventory is counted from: the model's own summary, the readers' reports the revision pass
// keeps in the graph, and the rendered text.
export function inventoryOf(summary, graph, text) {
  const meaning = summary.meaning_model;
  return {
    events: meaning.event_count,
    processes: summary.process_count,
    normalizedCuts: meaning.normalized_cut_count,
    concepts: meaning.concept_count,
    referents: meaning.referent_count,
    eventRelations: meaning.event_relation_count,
    dependencies: summary.dependency_edge_count,
    laws: summary.law_count,
    revisionPassReaders: graph.nodes.filter(node => /^revision-pass\..+\.reader-\d+$/.test(node.id)).length,
    renderedWords: text.split(/\s+/).filter(Boolean).length,
  };
}

export async function runImport(outputDirectory, binary = defaultEngine) {
  const out = path.resolve(outputDirectory);
  assert(!fs.existsSync(out), 'The output directory already exists and is never overwritten; choose a fresh directory.');
  const { manifest, prose, bundlePath } = readEdition();
  assert(fs.existsSync(binary), `Engine not found: ${binary}. Run make build first.`);
  fs.mkdirSync(out, { recursive: true });
  const env = { ...process.env, LIFE_SIM_ENGINE_BIN: path.resolve(binary), LIFE_SIM_STATE_FILE: path.join(out, 'construction.sqlite'),
    MEANING_MODEL_ADDONS: 'storytelling,author,revision,construction-archive', MEANING_MODEL_ESTIMATOR: '' };
  delete env.MEANING_MODEL_READING;
  delete env.MEANING_MODEL_SURFACE;
  const client = new Client({ name: 'book-of-conditions-third-import', version: '1.0.0' });
  const transport = new StdioClientTransport({ command: process.execPath,
    args: [path.join(repo, 'mcp-server/bin/meaning-model-mcp.mjs')], env, stderr: 'pipe' });
  transport.stderr?.pipe(fs.createWriteStream(path.join(out, 'server.log'), { flags: 'wx' }));
  try {
    await client.connect(transport);
    const call = async (name, args) => {
      const result = await client.callTool({ name, arguments: args }, { timeout: 300_000 });
      if (result.isError) throw new Error(`${name}: ${result.content?.filter(item => item.type === 'text').map(item => item.text).join('\n')}`);
      assert(result.structuredContent, `${name} returned no structured result`);
      return result.structuredContent;
    };
    const imported = await call('life_construction_import', { requestId: 'import-third-book', sourcePath: bundlePath });
    assert.equal(imported.verified, true);
    assert.equal(imported.headGraphHash, manifest.graphHash);
    assert.equal(imported.revisions, manifest.constructionHistory.graphRevisions);
    assert.equal(imported.models, manifest.constructionHistory.storedModelDefinitions);
    const graph = await call('life_narrative_query', { graphHash: manifest.graphHash, expectedGraphHash: manifest.graphHash,
      accessScopes: manifest.accessScopes, mode: 'full', includeContent: true, forRevision: true });
    assert.equal(graph.graph.source.model_hash, manifest.modelHash);
    assert.equal(graph.graph.revision.number, manifest.graphRevision);
    const rendered = await call('life_narrative_render', { graphHash: manifest.graphHash, expectedGraphHash: manifest.graphHash,
      rootIds: [manifest.rootId], accessScopes: manifest.accessScopes });
    assert.equal(rendered.text, prose, 'Imported prose must equal the published manuscript byte for byte');
    const model = await call('life_model_inspect', { modelHash: manifest.modelHash, includeDefinition: false });
    assert.equal(model.summary.revision.number, manifest.modelRevision);
    const inventory = inventoryOf(model.summary, graph, rendered.text);
    assert.deepEqual(inventory, manifest.inventory, 'The imported construction must hold what the manifest counts');
    const personas = graph.nodes.filter(node => node.node_type === 'storytelling.author_model').map(node => node.id);
    assert.deepEqual(personas, manifest.authorPersonas.map(persona => persona.nodeId), 'The author record must be the one the manifest names');
    for (const author of manifest.authorDependencies) {
      const life = await call('life_model_inspect', { modelHash: author.modelHash, includeDefinition: false });
      assert.equal(life.modelHash, author.modelHash, 'The author life the manifest names must come with the construction');
      assert.equal(life.summary.id, author.modelId);
    }
    const receipt = { schema: 'meaning-model-third-book-import/v1', verified: true, graphHash: imported.headGraphHash,
      graphRevisions: imported.revisions, modelDefinitions: imported.models, modelHash: manifest.modelHash, inventory };
    fs.writeFileSync(path.join(out, 'receipt.json'), `${JSON.stringify(receipt, null, 2)}\n`, { flag: 'wx' });
    return { receipt, manifest, summary: model.summary, graph };
  } finally {
    await client.close().catch(() => {});
  }
}

// The real paths, so that the script also runs when it is started through a link.
if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) {
  const target = process.argv[2];
  assert(target, 'Give a fresh output directory, for example a new folder under your temporary directory.');
  const { receipt } = await runImport(target);
  console.log(JSON.stringify(receipt, null, 2));
}
