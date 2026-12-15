// The reply to a write comes back in short form by default (lean-results.mjs): every count, the report's first two
// directions whole, every contradiction and three of the open questions. The whole report stays one call away, and
// MEANING_MODEL_REPLIES=full restores the long replies.
import assert from 'node:assert/strict';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { BRIEF_DIRECTIONS, BRIEF_LINE, BRIEF_NOTE, BRIEF_QUESTIONS, briefWriteReply } from '../src/lean-results.mjs';

const here = dirname(fileURLToPath(import.meta.url));

async function connect(t, replies) {
  const client = new Client({ name: 'brief-replies-test', version: '1' });
  const env = { ...process.env, MEANING_MODEL_SURFACE: 'full', MEANING_MODEL_ADDONS: '' };
  delete env.LIFE_SIM_STATE_FILE; delete env.MEANING_MODEL_REPLIES; delete env.MEANING_MODEL_LEAN_RESULTS;
  if (replies) env.MEANING_MODEL_REPLIES = replies;
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [join(here, '..', 'src', 'server.ts')], env }));
  t.after(() => client.close());
  return client;
}
const call = async (client, name, args) => {
  const result = await client.callTool({ name, arguments: args });
  assert.ok(!result.isError, `${name}: ${JSON.stringify(result.content).slice(0, 400)}`);
  return { value: result.structuredContent, text: result.content.map((item) => item.text ?? '').join('') };
};

// A small world with enough in it to make the report long: a root, six processes of two people, values at a few dates.
async function build(client) {
  const context = (await call(client, 'life_modeling_context', { purpose: 'observation' })).value;
  const seed = context.firstWrite.arguments;
  seed.model.meaning_model.events[0].interval = { start: 1800, end: 1860 };
  const registered = (await call(client, 'life_model_register', seed)).value;
  const processes = ['health', 'means', 'standing', 'trust', 'work', 'place'];
  const values = ['ada', 'charles'].flatMap((who) => processes.map((what, index) => ({
    processId: `${who}.${what}`, process: { label: `${who}: ${what}`, unit: '0 to 10', parent: 'world', bounds: { minimum: 0, maximum: 10 } },
    points: [1800, 1815, 1830, 1845, 1860].map((time, step) => ({ time, value: (index + step * (who === 'ada' ? 2 : 3)) % 10, tag: 'sketch' })),
  })));
  return { registered, write: await call(client, 'life_values_record', { requestId: 'values-1', previousModelHash: registered.modelHash, holder: 'test', reason: 'A first sketch of two lives.', values }) };
}

test('a write replies in short form by default, and the whole report is one call away', async (t) => {
  const full = await build(await connect(t, 'full'));
  const client = await connect(t, null);
  const brief = await build(client);
  assert.equal(brief.write.value.modelHash, full.write.value.modelHash, 'the reply\'s form changes nothing in the model');
  assert.equal(brief.write.value.shortForm, BRIEF_NOTE);
  assert.equal(full.write.value.shortForm, undefined);
  assert.ok(brief.write.text.length < full.write.text.length / 2, `short ${brief.write.text.length} against long ${full.write.text.length}`);
  const short = brief.write.value.values, long = full.write.value.values;
  for (const [key, value] of Object.entries(long)) if (value === null || typeof value !== 'object') assert.deepEqual(short[key], value, `count ${key} is kept`);
  assert.deepEqual(short.contradictions, long.contradictions, 'contradictions are never shortened');
  // The first directions come whole, and with them every line that points down the two trees, wherever it stands.
  const kept = [...new Set([...long.next.keys()].slice(0, BRIEF_DIRECTIONS).concat(long.down ?? []))].sort((a, b) => a - b);
  assert.deepEqual(short.next, kept.map((index) => long.next[index]), 'the first directions and the lines down the two trees come whole');
  assert.ok((long.down ?? []).length, 'this model has a line that points down the tree of processes');
  assert.ok(short.next.some((text) => text.startsWith('Deepen check: ')), 'the process most worth examining is named in the short reply');
  assert.equal('down' in short, false, 'the places are for the short form, not for the reader');
  assert.ok(short.leftOut && Object.keys(short.leftOut).length, 'the reply says what it left out');
  const questions = brief.write.value.openQuestions;
  if (questions) assert.ok(questions.questions.length <= BRIEF_QUESTIONS);
  const whole = (await call(client, 'life_model_questions', { modelHash: brief.write.value.modelHash })).value;
  assert.ok(whole.questions.length >= (questions?.questions.length ?? 0), 'life_model_questions lists every question');
  assert.equal(whole.shortForm, undefined, 'a read of the report is never shortened');
  assert.ok(JSON.stringify(whole).length > brief.write.text.length, 'and returns more than the short reply did');
});

test('the short form keeps warnings and leaves reads and refusals alone', (t) => {
  // Whatever the environment says, this test chooses the short form itself.
  const before = { replies: process.env.MEANING_MODEL_REPLIES, lean: process.env.MEANING_MODEL_LEAN_RESULTS };
  process.env.MEANING_MODEL_REPLIES = 'brief'; delete process.env.MEANING_MODEL_LEAN_RESULTS;
  t.after(() => { for (const [key, value] of [['MEANING_MODEL_REPLIES', before.replies], ['MEANING_MODEL_LEAN_RESULTS', before.lean]]) {
    if (value === undefined) delete process.env[key]; else process.env[key] = value; } });
  const long = { stored: true, modelHash: 'a'.repeat(64),
    values: { done: false, points: 12, contradictions: [{ parent: 'p', sum: 12, value: 10 }], next: ['The first direction says where the pass stands. '.repeat(40), 'Second.', 'Third.', 'Fourth.'],
      schedule: { levels: [1, 2, 3] }, undivided: ['a', 'b'], people: { count: 2, incomplete: 1, gaps: [{ person: 'ada' }] } },
    openQuestions: { total: 9, counts: { 'life-thin': 9 }, depth: { events: 3 }, alwaysAsk: ['x'],
      questions: Array.from({ length: 8 }, (_, index) => ({ kind: 'life-thin', question: `Question ${index}?`, tool: 'life_values_record', cuts: ['c'] })) } };
  const short = briefWriteReply(long);
  assert.deepEqual(short.values.contradictions, long.values.contradictions);
  assert.equal(short.values.next.length, BRIEF_DIRECTIONS);
  assert.ok(short.values.next[0].length <= BRIEF_LINE + 5 && short.values.next[0].endsWith(' …'));
  assert.deepEqual(short.values.people, { count: 2, incomplete: 1, gapCount: 1 });
  assert.deepEqual(short.values.leftOut, { schedule: 1, undivided: 2, next: 1 });
  assert.deepEqual(short.openQuestions.questions, long.openQuestions.questions.slice(0, BRIEF_QUESTIONS).map(({ kind, question, tool }) => ({ kind, question, tool })));
  assert.equal(short.openQuestions.questionsLeftOut, 5);
  assert.deepEqual(short.openQuestions.counts, long.openQuestions.counts);
  assert.deepEqual(short.openQuestions.alwaysAsk, long.openQuestions.alwaysAsk);
  const read = { schema: 'meaning-model-open-questions/v1', questions: long.openQuestions.questions };
  assert.equal(briefWriteReply(read), read, 'a result that stored nothing is a read');
  const plain = { stored: true, modelHash: 'b'.repeat(64) };
  assert.equal(briefWriteReply(plain), plain, 'a write with no report is returned as it is');
  process.env.MEANING_MODEL_REPLIES = 'full';
  assert.equal(briefWriteReply(long), long, 'MEANING_MODEL_REPLIES=full restores the long reply');
});
