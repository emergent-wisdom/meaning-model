import assert from 'node:assert/strict';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';

const SERVER = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'server.ts');
const unknown = { kind: 'unknown' };
const provenance = ['note rebind test'];
// A harbor with one process, one Event that moves it, and nothing else.
const harborModel = () => ({
  schema: 'life-sim-rust-model/v1', id: 'note-harbor', time_unit: 'year', laws: [], initial_claims: [], decomposition: [], dependencies: [],
  processes: [{ id: 'harbor.debt', value_type: { kind: 'scalar', bounds: { minimum: 0, maximum: 100 } }, initial_value: { kind: 'scalar', value: 40 },
    unit: 'pounds', update_mode: 'observed', reference_frame: 'harbor', scale: { semantic_role: 'debt' }, support: ['note rebind test'], uncertainty: unknown,
    axes: [], access_scopes: [], provenance }],
  revision: { number: 0, previous_model_hash: null, provenance, reason: 'A harbor.' },
  meaning_model: {
    schema: 'life-sim-rust-meaning-model/v1', referents: [],
    events: [
      { id: 'event.world', boundary: 'The accepted world', description: 'The harbor world.', interval: { start: 1800, end: 1900 }, participants: {}, process_ids: [],
        observation_process_ids: [], region: null, substrate: null, provenance },
      { id: 'ev.ledger', boundary: 'The factor checks the winter ledger', description: 'Debts exceed expected herring tonnage.', interval: { start: 1846, end: 1846.1 },
        participants: {}, process_ids: ['harbor.debt'], observation_process_ids: [], region: null, substrate: null, provenance },
    ],
    event_referent_bindings: [],
    event_relations: [{ id: 'world.contains.ledger', kind: 'contains', source_event_id: 'event.world', target_event_id: 'ev.ledger', description: null, authority: null, uncertainty: unknown, provenance }],
    normalized_cuts: [], context_roots: [{ event_id: 'event.world', kind: 'accepted_world', provenance }],
    concepts: [], abstract_cuts: [], abstract_relations: [], encapsulation_cuts: [], physical_cuts: [], realizations: [],
  },
});

async function connect(t) {
  const client = new Client({ name: 'note-rebind-test', version: '1' });
  const env = { ...process.env, MEANING_MODEL_ADDONS: '' };
  for (const key of ['LIFE_SIM_STATE_FILE', 'MEANING_MODEL_SURFACE', 'MEANING_MODEL_INSTRUCTIONS', 'MEANING_MODEL_SIMPLE']) delete env[key];
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [SERVER], env, stderr: 'ignore' }));
  t.after(() => client.close());
  const call = (name, args) => client.callTool({ name, arguments: args });
  const ok = async (name, args) => {
    const result = await call(name, args);
    assert.ok(!result.isError, `${name} failed: ${JSON.stringify(result.content)}`);
    return result.structuredContent;
  };
  return { call, ok };
}

const note = (nodeId, text, about) => ({ nodeId, kind: 'analysis', text, about });

test('a note can be about what was just built: the graph is bound to the newest revision of its model as the note is recorded', async (t) => {
  const { call, ok } = await connect(t);
  const { modelHash } = await ok('life_model_register', { requestId: 'reg', model: harborModel() });
  const first = await ok('life_understanding_record', { requestId: 'note-1', modelHash, holder: 'modeler', notes: [note('note.1', 'One number, one moment.', [{ record: 'process:harbor.debt' }])] });
  assert.equal('rebound' in first, false);
  // A part is opened after the graph was bound: the graph is behind the model.
  const carved = await ok('life_values_record', { requestId: 'v1', previousModelHash: modelHash, holder: 'modeler', reason: 'What the debt is made of.',
    values: [{ processId: 'harbor.debt.salt', process: { label: 'Debt for salt', unit: 'pounds', parent: 'harbor.debt' }, points: [{ time: 1840, value: 8, tag: 'inferred' }, { time: 1846, value: 30, tag: 'inferred' }] }] });
  const about = [{ record: 'process:harbor.debt.salt' }, { record: 'process:harbor.debt.salt', at: 1840 }];

  // Asked to write against the graph exactly as given, the tool binds nothing, and says as before what to do.
  const exact = await call('life_understanding_record', { requestId: 'exact', graphHash: first.graphHash, exactRevision: true, holder: 'modeler', notes: [note('note.exact', 'What is the debt for?', about)] });
  assert.equal(exact.isError, true);
  assert.match(JSON.stringify(exact.content), /names process:harbor\.debt\.salt, which is not a record of the bound model/u);

  // Otherwise the note is recorded in one step, about the new process and about one of its dated values.
  const second = await ok('life_understanding_record', { requestId: 'note-2', graphHash: first.graphHash, holder: 'modeler', notes: [note('note.2', 'What is the debt for? Salt, most of it.', about)] });
  assert.equal(second.writtenAgainstModel, carved.modelHash);
  assert.equal(second.rebound, `The graph was bound to ${modelHash.slice(0, 12)}, behind its model; it is now bound to ${carved.modelHash.slice(0, 12)}.`);
  // The same call again writes nothing new.
  const again = await ok('life_understanding_record', { requestId: 'note-2', graphHash: first.graphHash, holder: 'modeler', notes: [note('note.2', 'What is the debt for? Salt, most of it.', about)] });
  assert.equal(again.graphHash, second.graphHash);
});
