import assert from 'node:assert/strict';
import { join } from 'node:path';

export async function smokeEngine(binaryPath, version, root) {
  const { RustEngineProcess } = await import('../src/rust-engine-process.mjs');
  const backend = new RustEngineProcess({ binaryPath, stateless: true });
  try {
    const description = await backend.initialize();
    assert.equal(description.engine, 'life-sim-engine');
    assert.equal(description.schemas.command, 'life-sim-rust-command/v1');
    assert.ok(description.operations.includes('compile_profiles'));
  } finally {
    await backend.close();
  }

  const { Client } = await import('@modelcontextprotocol/client');
  const { StdioClientTransport } = await import('@modelcontextprotocol/client/stdio');
  const client = new Client({ name: 'meaning-model-platform-release-smoke', version });
  // Engine diagnostics are opt-in. Never inherit a user's open database or add-ons here.
  const env = { ...process.env, LIFE_SIM_ENGINE_BIN: binaryPath,
    MEANING_MODEL_SURFACE: 'core', MEANING_MODEL_ADDONS: 'construction-archive' };
  delete env.LIFE_SIM_STATE_FILE;
  try {
    await client.connect(new StdioClientTransport({
      command: process.execPath,
      args: [join(root, 'mcp-server', 'bin', 'meaning-model-mcp.mjs')],
      env,
    }));
    const { tools } = await client.listTools();
    assert.ok(tools.some(({ name }) => name === 'life_engine_status'));
    const status = await client.callTool({ name: 'life_engine_status', arguments: {} });
    assert.notEqual(status.isError, true, JSON.stringify(status));
    const contents = JSON.parse(status.content.find(({ type }) => type === 'text').text);
    assert.equal(contents.engine.ready, true);
    assert.equal(contents.engine.engineVersion, version);
  } finally {
    await client.close();
  }
}
