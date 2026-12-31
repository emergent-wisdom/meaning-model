#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
if (args.length === 1 && ['--help', '-h'].includes(args[0])) {
  console.log(`Meaning Model MCP server

Usage:
  meaning-model-mcp                 Start the stdio MCP server
  meaning-model-mcp --install-engine  Download and verify the matching release engine
  meaning-model-mcp --build-engine  Build the bundled Rust engine with Cargo
  meaning-model-mcp --viewer        Open the viewer on saved work, with no assistant connected
  meaning-model-mcp --check-model FILE  Review a frozen model or construction JSON without opening a store

Check options: --section=starts|totals|lifetimes|causes|cuts|references|history|all
  --start=PROCESS_ID  Compare one copied starting state with its source
  --offset=0 --limit=30  Page through findings (up to 200 at a time)

To keep models and stories between sessions, set LIFE_SIM_STATE_FILE in your MCP
configuration to a private absolute database path outside node_modules. Create its
parent directory first. Reuse the same path and run only one server process per
database. Without it, work is held in memory and is lost when this process ends.
MCP request receipts, world handles and pending writer/estimator work are still
process-local. Use life_saved_work_list and life_construction_replay to resume
saved graph-backed work with the same accessScopes.

By default the server exposes the lean unified Meaning Model + embedded Understanding Graph core surface (MEANING_MODEL_SURFACE=core).
Set MEANING_MODEL_SURFACE=full to expose all legacy world/roll, estimation, and archive tools.

Optional addons are disabled by default. Set MEANING_MODEL_ADDONS to a
comma-separated list to enable bundled addons.
Available: storytelling, author, route, storytelling-pipeline, legacy-world, lenses, memory, estimation, construction-archive, alien, forecasting, revision.
Example: MEANING_MODEL_ADDONS=storytelling meaning-model-mcp

To view a saved model, ask your connected assistant to open it. The bundled
life_model_viewer_open tool returns a read-only local browser link; no separate
viewer installation or storytelling add-on is needed. Reopen after changes.

Between sessions, meaning-model-mcp --viewer shows the newest saved work of the
store named by LIFE_SIM_STATE_FILE. It reads a copy taken at that moment and
never opens the store itself, so it can run beside a server that is working.
It prints a local link and stays until you stop it; run it again for newer work.
Options: --scopes=author,reader (default author), --graph=<graphHash>.

An external estimator is off by default. Set MEANING_MODEL_ESTIMATOR=typesafe and
TYPESAFE_API_KEY to let TypeSafe's Jev answer the estimator tools' questions (Cut
shares, ingest, alignment audits and process estimates); only the text given to
those tools is sent to that service.

Install the engine once before first use. --install-engine explicitly downloads
this package version's engine from the official GitHub release and verifies its
SHA-256 digest. Available targets: macOS arm64/x64, Linux x64 (glibc 2.35+), and
Windows x64. Node.js 22.18 or later is required.

Alternatively, --build-engine needs Cargo, a C compiler, and native build tools;
Cargo may fetch dependencies pinned by Cargo.lock. Or set LIFE_SIM_ENGINE_BIN to
an already built compatible life-sim-engine executable. npm installation and
ordinary server startup never download or build an engine.`);
} else if (args[0] === '--check-model') {
  try {
    const { checkFile } = await import('../src/check-file.mjs');
    const { stringifyJson } = await import('../src/exact-json.mjs');
    console.log(stringifyJson(await checkFile(args[1], args.slice(2)), null, 2));
  } catch (error) {
    console.error(`Cannot check model: ${error.message}`);
    process.exitCode = 1;
  }
} else if (args.length === 1 && args[0] === '--install-engine') {
  try {
    const { installEngine } = await import('../src/install-engine.mjs');
    const installed = await installEngine();
    console.log(`Installed Meaning Model ${installed.version} engine (${installed.target}) at ${installed.path}`);
    console.log(`SHA-256: ${installed.sha256}`);
  } catch (error) {
    console.error(`Cannot install the Rust engine: ${error.message}`);
    console.error('Use --build-engine with Cargo and native build tools, or set LIFE_SIM_ENGINE_BIN to a compatible executable.');
    process.exitCode = 1;
  }
} else if (args.length === 1 && args[0] === '--build-engine') {
  const manifest = fileURLToPath(new URL('../../rust-engine/Cargo.toml', import.meta.url));
  const target = fileURLToPath(new URL('../../rust-engine/target/', import.meta.url));
  const result = spawnSync('cargo', [
    'build', '--locked', '--release', '--bin', 'life-sim-engine',
    '--manifest-path', manifest, '--target-dir', target,
  ], { stdio: 'inherit' });
  if (result.error) {
    console.error(`Cannot build the Rust engine: ${result.error.message}. Install Cargo and native build tools, then retry.`);
  }
  process.exitCode = result.status ?? 1;
} else if (args[0] === '--viewer') {
  try {
    // npm packages ship JavaScript: Node does not strip TypeScript in node_modules.
    const { startViewer } = await import('../src/viewer-command.mjs');
    const viewer = await startViewer({ args: args.slice(1) });
    // The viewer's listener does not hold a process open by itself; this command stays until it is stopped.
    const stay = setInterval(() => {}, 2 ** 30);
    let stopping = false;
    const stop = async () => {
      if (stopping) return;
      stopping = true;
      clearInterval(stay);
      await viewer.stop();
      process.exit(0);
    };
    process.on('SIGINT', stop);
    process.on('SIGTERM', stop);
  } catch (error) {
    console.error(`Cannot open the viewer: ${error.message}`);
    process.exitCode = 1;
  }
} else if (args.length > 0) {
  console.error('Unknown arguments. Run meaning-model-mcp --help.');
  process.exitCode = 1;
} else {
  if (!process.env.LIFE_SIM_STATE_FILE?.trim()) {
    console.error('Warning: LIFE_SIM_STATE_FILE is not configured. Models and stories will be lost when this process ends. Set a private absolute database path in your MCP configuration to keep work between sessions.');
  }
  // npm packages ship JavaScript: Node does not strip TypeScript in node_modules.
  const compiled = new URL('../src/server.mjs', import.meta.url);
  await import(existsSync(compiled) ? compiled.href : new URL('../src/server.ts', import.meta.url).href);
}
