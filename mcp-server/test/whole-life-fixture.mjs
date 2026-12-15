// A person with the least a life needs (docs/PROCESS-BREAKDOWN.md, Part 8), recorded through the server's own tools:
// the nine slow processes with two values each, the four kinds of reading across the whole life, an Event that moves
// their work and one process of their own. With the author add-on, text waits until a document's author is such a
// life, so a test that writes text under an author records one first. `ok` calls a tool and returns its structured
// result, failing the test when the tool refuses.
const SLOW = ['body', 'kin', 'partnership', 'work', 'place', 'means', 'knowledge', 'standing', 'meaning'];
const READINGS = [
  ['wants', 'want?', 'share of motivational attention', ['order', 'company']],
  ['outlook', 'expect of what they want?', 'represented fulfilment outlook', ['assured', 'threatened']],
  ['threatened', 'see as threatened?', 'share of what is seen as threatened', ['their_post', 'their_name']],
  ['feels', 'feel?', 'share of emotional attention', ['dread', 'ease']],
];

export async function recordWholeLife(ok, { previousModelHash, name = 'Signe Holm', who = 'the station archivist', born = 1800, until = 1870, holder = 'writer', prefix = 'life' }) {
  const personId = `person.${name.toLowerCase().replace(/[^a-z0-9]+/gu, '-')}`;
  const middle = Math.round((born + until) / 2);
  let modelHash = (await ok('life_people_record', { requestId: `${prefix}-person`, previousModelHash, holder,
    people: [{ name, who, born, until, values: Object.fromEntries(SLOW.map((key, index) => [key, [[born, 4 + (index % 5)], [until, 3]]])) }] })).modelHash;
  for (const [id, asks, unit, keys] of READINGS) {
    modelHash = (await ok('life_series_record', { requestId: `${prefix}-${id}`, previousModelHash: modelHash, subject: personId, reason: `Follow ${id} through the life.`,
      series: { id: `${prefix}-${id}`, question: `What does ${name} ${asks}`, unit, answers: keys.map((key) => ({ key, meaning: `${key}, as ${name} holds it.` })) },
      readings: [[born, middle, 0.6], [middle, until, 0.3]].map(([start, end, weight]) => ({ start, end, weights: { [keys[0]]: weight, [keys[1]]: 1 - weight }, tag: 'sketch', why: 'A first guess.' })) })).modelHash;
  }
  modelHash = (await ok('life_events_record', { requestId: `${prefix}-event`, previousModelHash: modelHash, holder,
    events: [{ id: `event.${prefix}.dismissed`, label: `${name} is dismissed`, start: middle + 5, end: middle + 6, people: [{ id: personId }], moves: [{ process: `${personId}.work`, before: 6, after: 2 }] }] })).modelHash;
  modelHash = (await ok('life_values_record', { requestId: `${prefix}-own`, previousModelHash: modelHash, holder, reason: 'What they owe.',
    values: [{ processId: `${prefix}.debt`, process: { label: `${name}: what they owe the chandler`, unit: 'pounds', subject: personId }, points: [{ time: middle + 6, value: 12, tag: 'sketch' }] }] })).modelHash;
  return { personId, modelHash };
}
