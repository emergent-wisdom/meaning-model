// A reply to a write shows a few of the open questions. Shown in the same order every time, the same few fill every
// reply and the rest are never seen: on 30 November a writer saw the same three kinds in every reply of a run, and
// never the questions about laws, concepts or what causes what. The kinds shown least so far now come first.
import assert from 'node:assert/strict';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { countKindsShown, modelQuestions } from '../src/model-questions.mjs';
import { BRIEF_QUESTIONS } from '../src/lean-results.mjs';

const SERVER = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'server.ts');
const unknown = { kind: 'unknown' };
const provenance = ['question-rotation test'];
const scalar = (id) => ({ id, value_type: { kind: 'scalar', bounds: { minimum: 0, maximum: 100 } }, initial_value: { kind: 'scalar', value: 40 }, unit: 'pounds',
  update_mode: 'observed', reference_frame: 'harbor', scale: { semantic_role: 'state' }, support: provenance, uncertainty: unknown, axes: [], access_scopes: [], provenance });
const harbor = () => ({ schema: 'life-sim-rust-model/v1', id: 'rotation-harbor', time_unit: 'year', laws: [], initial_claims: [], decomposition: [], dependencies: [],
  processes: [scalar('harbor.debt'), scalar('harbor.catch')], revision: { number: 0, previous_model_hash: null, provenance, reason: 'A harbor.' },
  meaning_model: { schema: 'life-sim-rust-meaning-model/v1', referents: [],
    events: [{ id: 'event.world', boundary: 'The accepted world', description: 'The harbor world.', interval: { start: 1800, end: 1900 }, participants: {}, process_ids: [],
      observation_process_ids: [], region: null, substrate: null, provenance }],
    event_referent_bindings: [], event_relations: [], normalized_cuts: [], context_roots: [{ event_id: 'event.world', kind: 'accepted_world', provenance }],
    concepts: [], abstract_cuts: [], abstract_relations: [], encapsulation_cuts: [], physical_cuts: [], realizations: [] } });

test('through the real server, in the default mode and with storytelling: the replies to writes go through the kinds of open question, and none is left unseen', async (t) => {
  for (const addons of ['', 'storytelling']) {
    const client = new Client({ name: 'question-rotation', version: '1' });
    const env = { ...process.env, MEANING_MODEL_ADDONS: addons };
    for (const key of ['LIFE_SIM_STATE_FILE', 'MEANING_MODEL_SURFACE', 'MEANING_MODEL_INSTRUCTIONS', 'MEANING_MODEL_SIMPLE', 'MEANING_MODEL_REPLIES', 'MEANING_MODEL_LEAN_RESULTS']) delete env[key];
    await client.connect(new StdioClientTransport({ command: process.execPath, args: [SERVER], env, stderr: 'ignore' }));
    t.after(() => client.close().catch(() => {}));
    const ok = async (name, args) => {
      const result = await client.callTool({ name, arguments: args });
      assert.ok(!result.isError, `${name} failed: ${JSON.stringify(result.content)}`);
      return result.structuredContent;
    };
    const kindsOf = (reply) => reply.openQuestions.questions.map((item) => item.kind);
    const registered = await ok('life_model_register', { requestId: 'reg', model: harbor() });
    let { modelHash } = registered;
    const people = await ok('life_people_record', { requestId: 'people', previousModelHash: modelHash, holder: 'writer',
      people: [{ id: 'person.mara', name: 'Mara Voss', born: 1810, until: 1880, who: 'A net-mender who keeps the harbor ledger.' }] });
    modelHash = people.modelHash;
    const open = Object.keys(people.openQuestions.counts);
    assert.ok(open.length >= 8, `the model has many kinds of open question (${open.join(', ')})`);
    const first = kindsOf(people);
    assert.equal(first.length, BRIEF_QUESTIONS);
    // What the reply to the registration showed counts as shown too.
    const seen = new Set([...kindsOf(registered), ...first]);
    const replies = [first];
    for (let index = 0; index < 3; index += 1) {
      const written = await ok('life_events_record', { requestId: `event-${index}`, previousModelHash: modelHash, holder: 'writer',
        events: [{ id: `ev.count.${index}`, label: `The count of ${1840 + index}`, start: 1840 + index, end: 1840.1 + index, moves: [{ process: 'harbor.debt', after: 41 + index }] }] });
      modelHash = written.modelHash;
      const kinds = kindsOf(written);
      replies.push(kinds);
      // Apart from the driver, which leads when there is one, a reply does not repeat a kind while others wait unseen.
      const waiting = open.filter((other) => !seen.has(other) && !kinds.includes(other));
      for (const kind of kinds) if (kind !== 'driver-undivided' && waiting.length) assert.equal(seen.has(kind), false, `${kind} again in reply ${index + 2} while ${waiting.join(', ')} wait: ${JSON.stringify(replies)}`);
      for (const kind of kinds) seen.add(kind);
    }
    for (const kind of ['structure-flat', 'laws-missing', 'concepts-thin']) assert.ok(seen.has(kind), `${kind} was shown within four replies: ${JSON.stringify(replies)}`);
    assert.ok(open.filter((kind) => seen.has(kind)).length >= open.length - 1, `nearly every open kind was shown within four replies: ${JSON.stringify(replies)}`);
    // The full read is not rotated: it gives every question in its order of priority, whatever the replies have shown.
    const full = await ok('life_model_questions', { modelHash });
    assert.equal(full.total >= open.length, true);
    await client.close();
  }
});

test('without a count of what has been shown the order is the order of priority, as before', () => {
  const model = harbor();
  const plain = modelQuestions(model, { limit: 8 }).questions.map((item) => item.kind);
  const counted = new Map();
  const once = modelQuestions(model, { limit: 8, kindsShown: counted }).questions.map((item) => item.kind);
  assert.deepEqual(once, plain, 'nothing shown yet: the same order');
  countKindsShown(modelQuestions(model, { limit: 8, kindsShown: counted }).questions, counted, { limit: 1 });
  if (plain.length > 1) {
    const next = modelQuestions(model, { limit: 8, kindsShown: counted }).questions.map((item) => item.kind);
    assert.notEqual(next[0], plain[0] === 'driver-undivided' ? null : plain[0], 'the kind already shown gives way to one not yet shown');
    assert.deepEqual([...next].sort(), [...plain].sort(), 'the same questions, in another order');
  }
  assert.deepEqual(modelQuestions(model, { limit: 8 }).questions.map((item) => item.kind), plain, 'and a read without the count is unchanged');
});
