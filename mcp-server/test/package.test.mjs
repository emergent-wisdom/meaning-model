import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import test from 'node:test';

import { stageNpmPackage } from '../scripts/pack-release.mjs';
import { exportRelease } from '../../scripts/export-release.mjs';

test('npm staging rejects scratch and database sentinels nested in an otherwise allowed resource directory', async (t) => {
  const temporary = await mkdtemp(join(tmpdir(), 'meaning-model-package-hygiene-test-'));
  t.after(() => rm(temporary, { recursive: true, force: true }));
  const root = fileURLToPath(new URL('../../', import.meta.url));
  const exported = await exportRelease(root, join(temporary, 'source'));
  const resources = join(exported.destination, 'mcp-server', 'resources');
  for (const name of ['.local-work', '.local-drafts', '.private-backups', '.model-revisions', '.model-snapshots', '.conversation-scratch', 'tmp', 'temp', '.claude']) {
    const scratch = join(resources, name);
    await mkdir(scratch);
    await writeFile(join(scratch, 'conversation.json'), 'private sentinel');
    await assert.rejects(stageNpmPackage(exported.destination, join(temporary, 'npm')), /Unexpected package input/, name);
    await rm(scratch, { recursive: true });
  }
  for (const name of ['state.sqlite', 'state.sqlite3', 'state.db', 'state.sqlite-wal', 'state.sqlite-shm', 'state.db-journal', 'draft.tmp', 'draft.temp', 'draft.bak', 'draft.swp', 'draft.swo', 'draft~']) {
    const scratch = join(resources, name);
    await writeFile(scratch, 'private sentinel');
    await assert.rejects(stageNpmPackage(exported.destination, join(temporary, 'npm')), /Unexpected package input/, name);
    await rm(scratch);
  }
  for (const name of ['data', 'renders']) {
    const generated = join(exported.destination, 'mcp-server/viewer/public', name);
    await mkdir(generated);
    await writeFile(join(generated, 'model.json'), 'private viewer sentinel');
    await assert.rejects(stageNpmPackage(exported.destination, join(temporary, 'npm')), /Unexpected package input/, name);
    await rm(generated, { recursive: true });
  }
  const { packageDirectory } = await stageNpmPackage(exported.destination, join(temporary, 'npm'));
  assert.equal(await readFile(join(packageDirectory, 'rust-engine/examples/meaning-model-command.json'), 'utf8'),
    await readFile(join(root, 'rust-engine/examples/meaning-model-command.json'), 'utf8'));
});

test('a clean source export retains every input needed to stage the npm package', async (t) => {
  const temporary = await mkdtemp(join(tmpdir(), 'meaning-model-export-package-test-'));
  t.after(() => rm(temporary, { recursive: true, force: true }));
  const root = fileURLToPath(new URL('../../', import.meta.url));
  const exported = await exportRelease(root, join(temporary, 'source'));
  const { packageDirectory } = await stageNpmPackage(exported.destination, join(temporary, 'npm'));
  for (const name of ['rust-engine/MEANING_MODEL_CONFORMANCE.md', 'mcp-server/viewer/public/index.html', 'mcp-server/viewer/public/vendor/three/LICENSE',
    'docs/examples/BOOK-OF-CONDITIONS-MODELING.md', 'docs/MEMORY.md', 'docs/HUMAN_AUTHOR_FEEDBACK.md']) {
    assert.equal(await readFile(join(packageDirectory, name), 'utf8'), await readFile(join(root, name), 'utf8'));
  }
  for (const name of ['.local-work', 'build', '.git']) {
    await assert.rejects(stat(join(exported.destination, name)), { code: 'ENOENT' });
    await assert.rejects(stat(join(packageDirectory, name)), { code: 'ENOENT' });
  }
});

test('npm stage contains an executable JavaScript server, Rust sources, and every reading resource', async (t) => {
  const temporary = await mkdtemp(join(tmpdir(), 'meaning-model-package-test-'));
  t.after(() => rm(temporary, { recursive: true, force: true }));
  const root = fileURLToPath(new URL('../../', import.meta.url));
  const { packageDirectory } = await stageNpmPackage(root, temporary);
  const metadata = JSON.parse(await readFile(join(packageDirectory, 'package.json'), 'utf8'));
  assert.equal(metadata.name, '@emergent-wisdom/meaning-model-mcp');
  assert.equal(metadata.version, '0.25.0');
  // The npm page's install command installs this version; from 0.10.0 through 0.12.0 it still said 0.10.0.
  const pinned = [...(await readFile(join(packageDirectory, 'README.md'), 'utf8')).matchAll(/meaning-model-mcp@(\d+\.\d+\.\d+(?:-[\w.-]+)?)/gu)].map((match) => match[1]);
  assert.ok(pinned.length > 0, 'the npm page has an install command');
  assert.deepEqual([...new Set(pinned)], [metadata.version]);
  assert.equal(metadata.mcpName, 'io.github.emergent-wisdom/meaning-model');
  const registry = JSON.parse(await readFile(join(packageDirectory, 'server.json'), 'utf8'));
  assert.equal(registry.name, metadata.mcpName);
  assert.equal(registry.version, metadata.version);
  assert.equal(registry.packages[0].identifier, metadata.name);
  assert.equal(registry.packages[0].version, metadata.version);
  assert.equal(registry.packages[0].transport.type, 'stdio');
  assert.equal(registry.packages[0].runtimeHint, 'npx');
  assert.deepEqual(registry.packages[0].runtimeArguments, [{ type: 'positional', value: '--yes' }]);
  assert.equal(registry.packages[0].packageArguments, undefined);
  assert.deepEqual(registry.packages[0].environmentVariables.map(({ name, isRequired, isSecret, format }) =>
    ({ name, isRequired, isSecret, format })),
  [{ name: 'LIFE_SIM_ENGINE_BIN', isRequired: true, isSecret: false, format: 'filepath' }]);
  const serverSource = await readFile(join(root, 'mcp-server', 'src', 'server.ts'), 'utf8');
  assert.ok(serverSource.includes(`version: '${metadata.version}'`));
  assert.equal(metadata.author, 'Henrik Westerberg');
  assert.equal(metadata.homepage, 'https://meaningmodel.ai/');
  assert.deepEqual(metadata.repository, {
    type: 'git',
    url: 'git+https://github.com/emergent-wisdom/meaning-model.git',
    directory: 'mcp-server',
  });
  assert.equal(metadata.bugs.url, 'https://github.com/emergent-wisdom/meaning-model/issues');
  for (const keyword of ['mcp', 'mcp-server', 'model-context-protocol', 'meaning-model', 'modeling', 'simulation', 'rust']) {
    assert.ok(metadata.keywords.includes(keyword), keyword);
  }
  assert.equal(metadata.private, undefined);
  assert.equal(metadata.publishConfig.access, 'public');
  assert.equal(metadata.license, '(MIT AND CC-BY-4.0)');
  for (const lifecycle of ['preinstall', 'install', 'postinstall', 'prepare']) {
    assert.equal(metadata.scripts[lifecycle], undefined, lifecycle);
  }
  assert.equal(metadata.scripts.prepack, undefined);
  assert.equal(metadata.devDependencies, undefined);
  assert.equal(await readFile(join(packageDirectory, 'CHANGELOG.md'), 'utf8'),
    await readFile(join(root, 'CHANGELOG.md'), 'utf8'));
  const launcher = join(packageDirectory, metadata.bin['meaning-model-mcp']);
  if (process.platform !== 'win32') assert.ok((await stat(launcher)).mode & 0o111);
  const help = spawnSync(process.execPath, [launcher, '--help'], { encoding: 'utf8' });
  assert.equal(help.status, 0, help.stderr);
  assert.match(help.stdout, /--build-engine/);
  assert.match(help.stdout, /--install-engine/);
  assert.match(help.stdout, /MEANING_MODEL_ADDONS=storytelling/);
  const { availableAddons } = await import('../src/addon-config.mjs');
  assert.ok(help.stdout.includes(`Available: ${availableAddons.join(', ')}.`), 'the help lists every bundled add-on');
  assert.match(metadata.scripts['install:engine'], /--install-engine/);
  const sources = await readdir(join(packageDirectory, 'mcp-server', 'src'));
  assert.ok(sources.includes('server.mjs'));
  for (const source of ['narrative-editing.mjs', 'addon-config.mjs', 'estimator-config.mjs', 'estimator-tools.mjs', 'cut-shares.mjs', 'alignment-audit.mjs', 'direction-draw.mjs', 'narrative-rebind.mjs', 'situation-ingest.mjs', 'estimator-receipts.mjs', 'general-modeling.mjs', 'jev-process-estimation.mjs', 'storytelling-intake.mjs', 'storytelling-addon.mjs', 'storytelling-life-trends.mjs', 'storytelling-trajectories.mjs', 'storytelling-authoring.mjs', 'storytelling-author-model.mjs', 'storytelling-depth.mjs', 'storytelling-deepening.mjs']) {
    assert.ok(sources.includes(source), `missing bundled runtime source ${source}`);
    assert.equal(
      await readFile(join(packageDirectory, 'mcp-server', 'src', source), 'utf8'),
      await readFile(join(root, 'mcp-server', 'src', source), 'utf8'),
    );
  }
  assert.ok(!sources.some((name) => name.endsWith('.ts')));
  const parsed = spawnSync(process.execPath, ['--check', join(packageDirectory, 'mcp-server', 'src', 'server.mjs')], { encoding: 'utf8' });
  assert.equal(parsed.status, 0, parsed.stderr);
  for (const path of ['rust-engine/Cargo.toml', 'rust-engine/Cargo.lock', 'rust-engine/src/main.rs', 'LICENSE', 'LICENSE-CONTENT', 'NOTICE',
    'mcp-server/src/viewer-server.mjs', 'mcp-server/src/viewer-data.mjs', 'mcp-server/viewer/public/index.html',
    'mcp-server/viewer/public/graph-guide.js', 'mcp-server/viewer/public/row-index.js', 'mcp-server/viewer/public/snapshot-index.js',
    'mcp-server/viewer/public/view.js', 'mcp-server/viewer/public/playback-time.js', 'mcp-server/viewer/public/structure-model.js', 'mcp-server/viewer/public/inspector.js', 'mcp-server/viewer/public/inspector.css', 'mcp-server/viewer/public/vendor/three/LICENSE']) {
    assert.ok((await stat(join(packageDirectory, path))).isFile(), path);
  }
  for (const path of [
    'rust-engine/examples/category_revision.rs',
    'docs/examples/APPLICATION-CATEGORIES.md',
    'docs/examples/BOOK-OF-CONDITIONS-MODELING.md',
    'profiles/STORYTELLING_ADDON.md',
    'profiles/ALIEN_ADDON.md',
    'docs/companions/ontology-of-the-alien/ontology_of_the_alien.tex',
    'docs/companions/ontology-of-the-alien/SOURCE.json',
  ]) {
    assert.equal(await readFile(join(packageDirectory, path), 'utf8'), await readFile(join(root, path), 'utf8'));
  }
  for (const path of ['rust-engine/target', 'node_modules', '.git']) {
    await assert.rejects(stat(join(packageDirectory, path)), { code: 'ENOENT' });
  }
  const guidance = await import(pathToFileURL(join(packageDirectory, 'mcp-server', 'src', 'modeling-guidance.mjs')).href);
  for (const resource of guidance.listModelingResources()) {
    const loaded = await guidance.readModelingResource(resource.uri);
    assert.ok(loaded.bytes > 0, resource.uri);
  }
});
