// With an author, each stretch of a text waits for a thought of the author's that it draws on
// (src/author-thought.mjs). Through the real tools: passage-write.test.mjs and lean-core-surface.test.mjs.
import assert from 'node:assert/strict';
import test from 'node:test';
import { authorThoughts, missingAuthorThought, nextAuthorThought } from '../src/author-thought.mjs';
import { MODEL_REFERENCE_SCHEMA } from '../src/construction-record.mjs';

const LIFE = 'a'.repeat(64);
const EARLIER = 'b'.repeat(64);
const OTHER = 'c'.repeat(64);
const author = { personId: 'person.mara', name: 'Mara Voss', lifeModelHash: LIFE };
const life = { modelHash: LIFE, modelId: 'model.mara-life' };
const note = (id, kind = 'interpretation') => ({ id, node_type: `understanding.${kind}` });
const passage = (id) => ({ id, node_type: 'document.passage' });
const reference = (id, modelHash, record, modelId = 'model.mara-life') => ({ id, node_type: 'model_reference', text: JSON.stringify({ schema: MODEL_REFERENCE_SCHEMA, modelHash, modelId, record }) });
const toNode = (source, target, relation = 'about') => ({ relation, source: { kind: 'node', node_id: source }, target: { kind: 'node', node_id: target } });
const toAnchor = (source, kind, id, relation = 'about') => ({ relation, source: { kind: 'node', node_id: source }, target: { kind: 'anchor', anchor_kind: kind, anchor_id: id } });
// The story's world, without the author in it.
const world = { processes: [{ id: 'mill', scale: { subject_referent_id: 'thing.mill' } }], value_series: [], meaning_model: { referents: [{ id: 'thing.mill' }], events: [], event_relations: [], normalized_cuts: [] } };

test('a note is tied to the author\'s life by a record of their life model, in any revision of it, and not by the person or the model as a whole', () => {
  const definition = {
    nodes: [note('n.event'), note('n.earlier'), note('n.person'), note('n.model'), note('n.other'), note('n.story'), { id: 'n.root', node_type: 'understanding_process_root' },
      reference('r.event', LIFE, 'event:ev.left-home'), reference('r.earlier', EARLIER, 'cut:cut.wants.1830'), reference('r.person', LIFE, 'referent:person.mara'),
      reference('r.model', LIFE, 'model:model.mara-life'), reference('r.other', OTHER, 'event:ev.elsewhere', 'model.another')],
    edges: [toNode('n.event', 'r.event'), toNode('n.earlier', 'r.earlier', 'shaped_by'), toNode('n.person', 'r.person'), toNode('n.model', 'r.model'), toNode('n.other', 'r.other'),
      toAnchor('n.story', 'process', 'mill'), toNode('n.root', 'r.event', 'contains'), toNode('n.event', 'n.story', 'contains')],
  };
  const state = authorThoughts({ definition, model: world, author, life });
  assert.deepEqual(state.free.sort(), ['n.earlier', 'n.event'], 'an Event of the life; a Cut of an earlier revision of it, by the model\'s id');
  assert.deepEqual([state.inLifeModel, state.inThisModel], [true, false]);
  // A life model that cannot be read here, with an author who is no person of the bound model: nothing waits.
  assert.equal(authorThoughts({ definition, model: world, author, life: null }), null);
  assert.equal(missingAuthorThought({ definition, entries: [{ inspiredBy: [] }], model: world, author, life: null }), null);
  assert.equal(nextAuthorThought({ definition, model: world, author, life: null }), null);
});

test('with the author a person of the bound model, a record of theirs there ties a note as well', () => {
  const model = {
    processes: [{ id: 'mara.work', scale: { subject_referent_id: 'person.mara' } }, { id: 'mill', scale: { subject_referent_id: 'thing.mill' } }],
    value_series: [{ id: 'values.mara.work', process_id: 'mara.work' }, { id: 'values.mill', process_id: 'mill' }],
    meaning_model: { referents: [{ id: 'person.mara', lifecycle_event_id: 'ev.mara.life' }, { id: 'thing.mill' }],
      events: [{ id: 'ev.mara.life' }, { id: 'ev.mara.early' }, { id: 'ev.mara.early.winter' }, { id: 'ev.fire', participants: { witness: ['person.mara'] } }, { id: 'ev.bound' }, { id: 'ev.elsewhere' }],
      event_relations: [{ kind: 'contains', source_event_id: 'ev.mara.life', target_event_id: 'ev.mara.early' }, { kind: 'contains', source_event_id: 'ev.mara.early', target_event_id: 'ev.mara.early.winter' },
        { kind: 'causes', source_event_id: 'ev.mara.life', target_event_id: 'ev.elsewhere' }],
      event_referent_bindings: [{ referent_id: 'person.mara', target: { kind: 'event', event_id: 'ev.bound' } }],
      normalized_cuts: [{ id: 'cut.mara.wants', parent_event_id: 'ev.mara.early' }, { id: 'cut.mill', parent_event_id: 'ev.elsewhere' }] },
  };
  const tied = ['process:mara.work', 'value_series:values.mara.work', 'event:ev.mara.life', 'event:ev.mara.early.winter', 'event:ev.fire', 'event:ev.bound', 'normalized_cut:cut.mara.wants'];
  const loose = ['process:mill', 'value_series:values.mill', 'event:ev.elsewhere', 'normalized_cut:cut.mill', 'referent:person.mara'];
  const definition = { nodes: [...tied, ...loose].map((record) => note(`n.${record}`)), edges: [...tied, ...loose].map((record) => toAnchor(`n.${record}`, ...record.split(':'))) };
  const state = authorThoughts({ definition, model, author: { ...author, lifeModelHash: null }, life: null });
  assert.deepEqual(state.free.sort(), tied.map((record) => `n.${record}`).sort());
  assert.deepEqual([state.inLifeModel, state.inThisModel], [false, true]);
  assert.match(nextAuthorThought({ definition: { nodes: [], edges: [] }, model, author, life: null }),
    /^a thought of the author's that it draws on: a note \(life_understanding_record\) about a record of theirs here \(\{record: "process:<id>"\}, \{record: "event:<id>"\} or \{record: "cut:<id>"\}: a process of theirs, an Event of their life or one they take part in, or a Cut read on such an Event\), which no passage has drawn on yet, named in inspiredBy of one of its first passages$/u);
});

test('a stretch waits until one of the passages that begin it draws on such a thought that no passage has drawn on before', () => {
  const nodes = [note('n.one'), note('n.two'), note('n.story'), reference('r.event', LIFE, 'event:ev.left-home'), reference('r.work', LIFE, 'process:mara.work'), passage('ch1.p1')];
  const edges = [toNode('n.one', 'r.event'), toNode('n.two', 'r.work'), toAnchor('n.story', 'process', 'mill')];
  const bare = { nodes: nodes.filter((node) => !['n.one', 'n.two'].includes(node.id)), edges: edges.slice(2) };
  const ask = (definition, inspiredBy) => missingAuthorThought({ definition, entries: [{ inspiredBy: [] }, { inspiredBy }], model: world, author, life });
  // No thought on record: the refusal says how one is recorded.
  const none = ask(bare, ['n.story']);
  assert.equal(none.label, 'a thought of the author\'s');
  assert.equal(none.text, `none of these passages draws on (inspiredBy) a note that is tied to Mara Voss's life and that no earlier passage has drawn on. Before them, write down what Mara Voss, with the life they have had, thinks about what these passages tell (life_understanding_record), about a record of their life model ({record: "event:<id>", modelHash: "${LIFE}"}: an Event, a process or a Cut of that life, not the person or the model as a whole), and about what the passages tell; then name the note in inspiredBy of the passage it shapes. The thought shapes what the text notices, chooses and leaves unsaid: the text itself need not speak of the author.`);
  // Thoughts on record that no passage names: they are named.
  const definition = { nodes, edges };
  assert.match(ask(definition, []).text, /^none of these passages draws on one that no earlier passage has drawn on\. Mara Voss has thoughts on record that no passage has drawn on yet \(n\.one, n\.two\): name one in inspiredBy of the passage it shapes, or record a new one\. /u);
  assert.equal(ask(definition, ['n.story']).label, 'a thought of the author\'s', 'a note about the story alone is not the author\'s life');
  // Any passage of the call may be the one that draws on it.
  assert.equal(ask(definition, ['n.story', 'n.two']), null);
  // A thought an earlier passage drew on lets no further stretch begin; the other still does.
  const used = { nodes, edges: [...edges, toNode('ch1.p1', 'n.one', 'inspired_by')] };
  assert.deepEqual(authorThoughts({ definition: used, model: world, author, life }).free, ['n.two']);
  assert.match(ask(used, ['n.one']).text, /^none of these passages draws on one that no earlier passage has drawn on\. Mara Voss has one on record that no passage has drawn on yet \(n\.two\): name it in inspiredBy/u);
  assert.equal(ask(used, ['n.two']), null);
  assert.equal(nextAuthorThought({ definition: used, model: world, author, life }), 'a thought of the author\'s that it draws on: n.two is on record and no passage has drawn on it yet, so name it in inspiredBy of one of its first passages');
  const spent = { nodes, edges: [...used.edges, toNode('ch1.p1', 'n.two', 'inspired_by')] };
  assert.match(nextAuthorThought({ definition: spent, model: world, author, life }), /^a thought of the author's that it draws on: a note \(life_understanding_record\) about a record of their life model \(\{record: "event:<id>", modelHash: "a{64}"\}: an Event, a process or a Cut of that life, not the person or the model as a whole\), which no passage has drawn on yet, named in inspiredBy of one of its first passages$/u);
});

test('an idea recorded with life_story_author_record is a thought of the author\'s as well, and a draft or a world record is not', () => {
  // As storytelling-authoring.mjs stores them: a reflection by its kind, everything else as metadata.
  const record = (id, kind, role = 'externalized_reflection') => ({ id, node_type: `storytelling.${kind}`, role });
  const definition = { nodes: [record('s.idea', 'idea'), record('s.voice', 'voice'), record('s.draft', 'draft', 'metadata'), record('s.world', 'world', 'metadata'), reference('r.event', LIFE, 'event:ev.left-home')],
    edges: ['s.idea', 's.voice', 's.draft', 's.world'].map((id) => toNode(id, 'r.event')) };
  assert.deepEqual(authorThoughts({ definition, model: world, author, life }).free.sort(), ['s.idea', 's.voice']);
  assert.equal(missingAuthorThought({ definition, entries: [{ inspiredBy: ['s.idea'] }], model: world, author, life }), null);
  assert.equal(missingAuthorThought({ definition, entries: [{ inspiredBy: ['s.draft'] }], model: world, author, life }).label, 'a thought of the author\'s');
});
