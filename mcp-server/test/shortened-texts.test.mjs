// A text shortened to fit a field ends on a whole character. Half of a character is no text: the engine cannot read a
// command that holds one, and a long reason with an emoji at the cut once stopped every later call of the session.
import test from 'node:test';
import assert from 'node:assert/strict';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';

const server = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'server.ts');
// A smile takes two places, so at every length one of these two texts would be cut inside one.
const longTexts = ['😀'.repeat(200), `a${'😀'.repeat(200)}`];

async function session(t) {
  const client = new Client({ name: 'shortened-texts-test', version: '0.1.0' });
  const env = { ...process.env, MEANING_MODEL_SURFACE: 'full', MEANING_MODEL_ADDONS: '' }; delete env.LIFE_SIM_STATE_FILE;
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [server], env }));
  t.after(() => client.close());
  return async (name, args) => { const result = await client.callTool({ name, arguments: args });
    assert.ok(!result.isError, `${name}: ${JSON.stringify(result.content).slice(0, 400)}`);
    assert.doesNotMatch(JSON.stringify(result), /\\ud[89a-f][0-9a-f]{2}|\ufffd/u, `${name} answers in whole characters`);
    return result.structuredContent; };
}
const base = () => ({ schema: 'life-sim-rust-model/v1', id: 'm', time_unit: 'year', revision: { number: 0, previous_model_hash: null, reason: 'r', provenance: ['p'] },
  processes: [{ id: 'world', value_type: { kind: 'scalar', bounds: { minimum: 0, maximum: 10 } }, initial_value: { kind: 'scalar', value: 1 }, unit: 'points',
    update_mode: 'observed', uncertainty: { kind: 'unknown' }, support: ['fixture'], provenance: ['fixture'], access_scopes: [] }],
  decomposition: [], dependencies: [], laws: [], initial_claims: [],
  meaning_model: { schema: 'life-sim-rust-meaning-model/v1', concepts: [], abstract_relations: [], abstract_cuts: [], encapsulation_cuts: [], event_referent_bindings: [], physical_cuts: [],
    realizations: [], event_relations: [], referents: [], context_roots: [{ event_id: 'event.world', kind: 'accepted_world', provenance: ['fixture'] }],
    events: [{ id: 'event.world', boundary: 'The world', interval: { start: 1800, end: 1900 }, process_ids: [], observation_process_ids: [], participants: {}, substrate: null, region: null, provenance: ['fixture'] }] } });

test('long texts in rare characters are shortened on whole characters, stored and shown, and the session goes on', async (t) => {
  const call = await session(t);
  let { modelHash } = await call('life_model_register', { requestId: 'base', model: base() });
  for (const [n, long] of longTexts.entries()) {
    ({ modelHash } = await call('life_events_record', { requestId: `events-${n}`, previousModelHash: modelHash, holder: 'modeler', things: [{ id: `place-${n}`, label: long, kind: 'place' }],
      events: [{ id: `event.storm-${n}`, label: long, start: 1820 + n, end: 1821 + n, place: `place-${n}` }, { id: `event.flood-${n}`, label: `Flood ${long}`, start: 1830 + n, end: 1831 + n }] }));
    ({ modelHash } = await call('life_importance_record', { requestId: `importance-${n}`, previousModelHash: modelHash, holder: 'modeler', reason: 'why', tag: 'sketch',
      scales: [{ id: 'imp', audience: 'readers', preset: 'rarity' }], judgments: [{ eventId: `event.storm-${n}`, scaleId: 'imp', level: 'top_10', reason: long }] }));
    ({ modelHash } = await call('life_cause_record', { requestId: `cause-${n}`, previousModelHash: modelHash, holder: 'modeler', tag: 'sketch', reason: 'why',
      questions: [{ outcomeEventId: `event.flood-${n}`, contrast: long, measure: 'probability', actual: 0.9, causes: [{ eventId: `event.storm-${n}`, without: 0.2, reason: long }] }] }));
    await call('life_model_inspect', { modelHash, text: 'flood' });
    await call('life_model_questions', { modelHash, limit: 60 });
    await call('life_model_outline', { modelHash });
  }
  const { model } = await call('life_model_inspect', { modelHash, includeDefinition: true });
  // The provenance of a judgment holds its reason, shortened: whole smiles, then the ellipsis.
  const lines = model.meaning_model.cause_assessments.flatMap((item) => item.provenance);
  assert.ok(lines.some((line) => /: 😀{149}…$/u.test(line)) && lines.some((line) => /: a😀{149}…$/u.test(line)), JSON.stringify(lines));
});
