import test from 'node:test';
import assert from 'node:assert/strict';
import { graphHeading, graphName, scaleAnchors, graphRole, recordsOfType, graphExamples, directConnections, neighborhoodLayout, positionLabels } from '../viewer/public/graph-guide.js';
import { graphRecordText } from '../viewer/public/model-graph.js';

const node = (id, kind, record = {}) => ({ id, kind, record, nativeId: id, label: id });
const thought = node('n', 'narrative', { node_type: 'understanding.interpretation',
  text: JSON.stringify({ schema: 'meaning-model-understanding-note/v1', text: 'Who is missing?', data: { other: true } }) });
const passage = node('p', 'narrative', { role: 'story_passage', text: 'I heard the bell.\n\nThen it stopped.' });
const event = node('e', 'event'), person = node('r', 'referent');
const author = node('a', 'narrative', { role: 'externalized_reflection', node_type: 'storytelling.assessment',
  text: JSON.stringify({ schema: 'meaning-model-story-author-record/v1', text: 'Only the last chime.' }) });

test('graph names use declared note and passage text, keeping the ids and the narrative filter', () => {
  assert.deepEqual([thought, passage, event, author].map(graphRole), ['thought', 'passage', 'event', 'author_record']);
  assert.deepEqual([thought, passage, event, author].map(graphName), ['Who is missing?', 'I heard the bell. Then it stopped.', 'e', 'Only the last chime.']);
  assert.equal(passage.nativeId, 'p');
  assert.equal(graphName({ ...passage, label: 'Noon' }), 'Noon');
  assert.equal(graphRole(node('n', 'narrative', { node_type: 'understanding_process_root' })), 'narrative');
  assert.equal(recordsOfType(thought, 'narrative'), true);
  assert.equal(recordsOfType(thought, 'thought'), true);
  assert.equal(recordsOfType(author, 'thought'), false);
  assert.equal(recordsOfType(person, ''), true);
  assert.equal(graphRecordText({ text: '{"text":"made up","schema":"other"}' }), '{"text":"made up","schema":"other"}');
});

test('labels include a thought and a passage on small screens even among much larger hubs', () => {
  const high = node('e2', 'event'), withdrawn = { ...node('old', 'event'), withdrawn: true };
  const nodes = [event, person, thought, high, author, passage, withdrawn];
  const incident = new Map(nodes.map((n, i) => [n.id, Array(i + 1)]));
  const names = graphExamples(nodes, incident, 4);
  assert.deepEqual(names, [thought, passage, high, person]);
  assert.equal(graphExamples([withdrawn, { ...high, unresolved: true }], incident).length, 0);
});

test('direct connections keep both directions, parallel records and a self-link, excluding unrelated records', () => {
  const known = new Map([person, event, passage, thought].map((n) => [n.id, n]));
  const links = [{ source: 'n', target: 'e' }, { source: 'n', target: 'e' }, { source: 'p', target: 'n' }, { source: 'n', target: 'n' }];
  const incident = new Map([['n', links]]);
  const found = directConnections('n', incident, known);
  assert.deepEqual(found.map((c) => c.edge), links);
  assert.deepEqual(found.map((c) => c.other), [event, event, passage, thought]);
  assert.deepEqual(found.map((c) => c.outgoing), [true, true, false, true]);
  assert.deepEqual(directConnections('r', incident, known), []);
  const layout = neighborhoodLayout('n', found.map((c) => c.other));
  assert.deepEqual([...layout.keys()].sort(), ['e', 'n', 'p']);
  assert.deepEqual(layout.get('n'), { x: 0, y: 0, z: 0 });
  assert.deepEqual(layout, neighborhoodLayout('n', [passage, event]));
});

test('a large neighborhood places each record once, without randomizing it on back or resize', () => {
  const nodes = Array.from({ length: 1147 }, (_, i) => node('e-' + i, i % 2 ? 'event' : 'process'));
  const layout = neighborhoodLayout('r', nodes);
  assert.equal(new Set([...layout.values()].map(({ x, y }) => x + ',' + y)).size, 1148);
  assert.deepEqual(layout, neighborhoodLayout('r', nodes.reverse()));
  assert.ok([...layout.values()].every(({ x, y, z }) => Math.hypot(x, y, z) < 91));
});

test('projected names stay on screen in both layouts and never label a point behind the camera', () => {
  for (const [w, h] of [[360, 460], [390, 285], [830, 460], [1200, 620]]) {
    const pins = Array.from({ length: 6 }, (_, index) => ({ index, x: w / 2 + index, y: h / 2 - index, z: .1 }));
    const slots = positionLabels([{ x: 1, y: 2, z: 2 }, ...pins], w, h);
    assert.equal(slots.length, w < 400 ? 4 : 6);
    for (const s of slots) {
      assert.ok(pins.includes(s.pin));
      assert.ok(s.x - s.width / 2 >= 0 && s.x + s.width / 2 <= w && s.y >= 30 && s.y <= h - 30);
      assert.ok(Number.isFinite(s.angle) && Number.isFinite(s.length));
      for (const t of slots) if (s !== t) assert.ok(Math.abs(s.x - t.x) >= s.width || Math.abs(s.y - t.y) >= 60);
    }
  }
  assert.deepEqual(positionLabels([], 0, 0), []);
});

test('a process explains the scale the model declares with the id still intact', () => {
  const scale = { label: 'Willingness to wait', 'anchor:10': 'All day', 'anchor:2': 'A few minutes',
    'anchor:0': 'No delay', 'anchor:': 'Blank', 'anchor:unknown': 'Not a value', 'anchor:5': null, unit: 'rating' };
  const process = node('p.wait', 'process', { scale });
  assert.equal(graphName(process), 'Willingness to wait');
  assert.equal(graphHeading(process), 'Willingness to wait');
  assert.equal(process.label, 'p.wait');
  assert.equal(graphName({ ...process, label: 'A given name' }), 'A given name');
  assert.equal(graphName(node('p.wait', 'process')), 'p.wait');
  assert.deepEqual(scaleAnchors(scale), [
    { at: '0', text: 'No delay' }, { at: '2', text: 'A few minutes' }, { at: '10', text: 'All day' },
  ]);
  assert.deepEqual(scaleAnchors(null), []);
  assert.equal(graphName(node('passage-missing', 'narrative', null)), 'passage-missing');
});

test('a single record-type filter can fill the labels, with stable order for tied degrees', () => {
  const processes = Array.from({ length: 10 }, (_, n) => node('p' + n, 'process'));
  const links = new Map(processes.map((p, i) => [p.id, Array(i % 5)]));
  const top = graphExamples(processes, links);
  assert.deepEqual(top.map((p) => p.id), ['p4', 'p9', 'p3', 'p8', 'p2', 'p7']);
  assert.deepEqual(graphExamples([person, ...processes], links, 3), [person, processes[4], processes[9]]);
  assert.deepEqual(graphExamples(processes, links, 0), []);
});
