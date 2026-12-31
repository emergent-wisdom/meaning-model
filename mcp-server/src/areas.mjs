// The review of areas: where a model is weak, asked of the whole of it.
//
// The checks after every write each look at one thing: one process (the deepen check), what no process follows (the
// breadth check), the tree read whole. None of them asks whether a whole kind of thing is missing: a model can pass
// them all and hold no place, no Thing that is not a person, and nobody who believes anything the world does not.
//
// The review asks that, area by area. For each area it says what the model holds, counted, and asks what a count
// cannot show, with the tool to look with. The modeler looks, and writes down what it found: what is there, what is
// missing, and whether it is added now, left for a later round with a plan, or not followed here and why
// (life_breadth_record, candidate area:<key>). What is left for a later round is the plan the next round starts from.
//
// An area is open until it has been answered. An answer stands for the round it was given in: a round is the work of
// one server process on a model, and it starts with the review. Within a round the review comes back after every
// stretch of work (work-stretch.mjs), in every mode: the area looked at longest ago is the next. Nothing is counted
// towards a quota, and "not followed here", with the reason, is always an answer.
import { surfaceModes } from './addon-config.mjs';
import { breadthAnswers } from './breadth.mjs';
import { BREADTH_SIGNALS_LINE } from './carve-lines.mjs';
import { peopleStanding } from './coverage.mjs';
import { FORWARD_KINDS, indexModel } from './model-questions.mjs';
import { peopleOf } from './people-check.mjs';
import { isLife, rootProcess } from './process-root.mjs';
import { valueReach } from './process-tree.mjs';
import { spatialDiagnostics } from './spatial-diagnostics.mjs';
import { LOCATED, isPersonReferent, isPlace } from './thing-lines.mjs';
import { worldEvents } from './world-events.mjs';

export const AREA_PREFIX = 'area:';
export const AREA_ANSWERS = Object.freeze(['modeled', 'later', 'not_modeled']);
// The provenance lines of an answer that say what is left for a later round.
export const PLAN_LINE = 'left for a later round: ';
const STATED = new Set(['scalar', 'category', 'regime']);
const LISTED = 4;

const count = (value) => Number(value).toLocaleString('en-US');
const plural = (value, one, many = `${one}s`) => `${count(value)} ${value === 1 ? one : many}`;
const names = (items, limit = LISTED) => { const list = [...items]; return `${list.slice(0, limit).join(', ')}${list.length > limit ? `, and ${count(list.length - limit)} more` : ''}`; };
const median = (values) => { if (!values.length) return 0; const sorted = [...values].sort((a, b) => a - b); return sorted[Math.floor((sorted.length - 1) / 2)]; };
const lines = (record) => (record?.provenance ?? []).filter((line) => typeof line === 'string');
const label = (record) => String(record?.boundary ?? record?.id ?? '').split(',')[0].trim() || record?.id;
// A text the modeler wrote, closed as a sentence when it is not one, so it can stand inside a line.
export const sentence = (text) => { const value = String(text ?? '').replace(/\s+/gu, ' ').trim(); return /[.!?]$/u.test(value) ? value : `${value}.`; };

// The server process's rounds: for each model, the revision it stood at when this process first met it. An answer
// given at or before that revision belongs to an earlier round.
const rounds = new Map();
export function roundStart(model) {
  const id = model?.id ?? null;
  if (!id) return null;
  if (!rounds.has(id)) rounds.set(id, model?.revision?.number ?? 0);
  return rounds.get(id);
}
// The models whose round has started with the review, so the wait on their text (round-hold.mjs) is not checked again.
const cleared = new Set();
export const roundCleared = (model) => cleared.has(model?.id);
export const clearRound = (model) => { if (model?.id) cleared.add(model.id); };
export const forgetRounds = () => { rounds.clear(); cleared.clear(); };

// What the model holds, counted once for every area.
function facts(model, view) {
  const mm = model?.meaning_model ?? {};
  let index = null; let people = [];
  // The people are those the people check holds to the least a life needs, so the two counts agree.
  try { index = indexModel(model); people = peopleOf(index); } catch { index = null; people = []; }
  const personIds = new Set(people.map((person) => person.id));
  const referents = (mm.referents ?? []).filter((referent) => !referent.withdrawn);
  const bindings = (mm.event_referent_bindings ?? []).filter((binding) => !binding.withdrawn);
  const settings = bindings.filter((binding) => binding.target?.kind === 'event' && LOCATED.has(binding.binding_type));
  const placeIds = new Set([...referents.filter((referent) => !personIds.has(referent.id) && isPlace(referent)).map((referent) => referent.id),
    ...settings.map((binding) => binding.referent_id)]);
  const places = referents.filter((referent) => placeIds.has(referent.id));
  const things = referents.filter((referent) => !personIds.has(referent.id) && !placeIds.has(referent.id) && !isPersonReferent(referent));
  const happenings = worldEvents(mm).filter((event) => !event.withdrawn && !/\.is\.[a-z_-]+$/u.test(event.id) && !index?.readings?.has(event.id));
  const happeningIds = new Set(happenings.map((event) => event.id));
  const placedIds = new Set([...happenings.filter((event) => typeof event.region === 'string' && event.region.trim()).map((event) => event.id),
    ...settings.map((binding) => binding.target.event_id).filter((id) => happeningIds.has(id))]);
  const peoplePlaced = new Set(bindings.filter((binding) => binding.target?.kind === 'event' && personIds.has(binding.referent_id) && placedIds.has(binding.target.event_id)).map((binding) => binding.referent_id));
  let spatial = null; try { spatial = spatialDiagnostics(model); } catch { spatial = null; }
  // Processes: whose they are, and how many values lie on each.
  const processes = (model?.processes ?? []).filter((process) => STATED.has(process.value_type?.kind));
  const root = rootProcess(model?.processes ?? [], model?.decomposition ?? [])?.id ?? null;
  const ofPerson = (process) => personIds.has(process.scale?.subject_referent_id) || [...personIds].some((id) => String(process.id).startsWith(`${id}.`));
  const own = processes.filter(ofPerson);
  const world = processes.filter((process) => !ofPerson(process) && process.id !== root && !isLife(process) && !String(process.id).startsWith('concept-index.'));
  const thingIds = new Set([...things, ...places].map((referent) => referent.id));
  const reach = valueReach(model);
  const valuesOn = (process) => reach.get(process.id)?.values ?? 0;
  let incomplete = [];
  try { incomplete = people.length ? peopleStanding(model).incomplete ?? [] : []; } catch { incomplete = []; }
  // Who holds a number: the modeler, or a person of the model with a number of their own.
  const weighing = new Set((mm.cause_assessments ?? []).filter((item) => !item.withdrawn).map((item) => item.question_id));
  const holders = [...new Set([...(model?.value_series ?? []).map((series) => series.holder),
    ...(mm.cause_questions ?? []).filter((question) => weighing.has(question.id)).map((question) => question.holder)].filter(Boolean))];
  // A person is known by id, by the end of it, or by name, in any case. A name that fits two of them names neither.
  const bare = (id) => String(id).toLowerCase().replace(/^(?:referent\.)?person\./u, '');
  const known = new Map();
  for (const person of people) for (const key of new Set([String(person.id).toLowerCase(), bare(person.id), bare(person.id).split('.').at(-1), label(person).toLowerCase()])) known.set(key, known.has(key) ? null : person.id);
  const slugs = new Set(people.map((person) => String(person.id).replace(/^person\./u, '')));
  const byId = (holder) => personIds.has(holder) || slugs.has(String(holder).replace(/^person\./u, ''));
  const personHolders = holders.filter((holder) => byId(holder) || known.get(String(holder).toLowerCase()) || known.get(bare(holder)));
  const inner = (mm.context_roots ?? []).filter((root) => root.kind === 'inner').length;
  // A pair is read from the people themselves: whom the process is recorded as being toward, or else whom its id names.
  const toward = own.filter((process) => /\.with\.[^.]+$/u.test(String(process.id)));
  const recorded = new Map(bindings.filter((binding) => binding.binding_type === 'relationship_other').map((binding) => [binding.target?.process_id, binding.referent_id]));
  const who = (name) => known.get(name.toLowerCase()) ?? known.get(bare(name)) ?? bare(name);
  const towardKeys = new Set(toward.map((process) => { const at = String(process.id).lastIndexOf('.with.');
    return JSON.stringify([who(process.id.slice(0, at)), recorded.get(process.id) ?? process.scale?.about_referent_id ?? who(process.id.slice(at + 6))]); }));
  const bothWays = [...towardKeys].filter((key) => { const [from, to] = JSON.parse(key); return from < to && towardKeys.has(JSON.stringify([to, from])); }).length;
  const weighed = weighing.size;
  // The graph, when one is given: the thoughts and the text.
  const nodes = view?.nodes ?? [];
  const thoughts = nodes.filter((node) => node.role === 'externalized_reflection');
  const kindOf = (node) => { const type = String(node.node_type ?? ''); return type.slice(type.indexOf('.') + 1); };
  const forward = thoughts.filter((node) => FORWARD_KINDS.has(kindOf(node))).length;
  const passages = nodes.filter((node) => node.node_type === 'document.passage' && node.render !== 'exclude').length;
  const textOf = (node) => String(node.text ?? node.content ?? '');
  const telling = nodes.filter((node) => textOf(node).includes('meaning-model-document-process/v1')).length;
  const voices = nodes.filter((node) => kindOf(node) === 'voice').length;
  const authors = nodes.filter((node) => node.node_type === 'storytelling.author_model').length;
  return { mm, people, personIds, places, things, thingIds, happenings, placed: placedIds.size, peoplePlaced, spatial, own, world, valuesOn, incomplete, holders, personHolders, holdersById: holders.filter(byId).length, inner,
    toward: toward.length, bothWays, weighed, dependencies: (model?.dependencies ?? []).length, laws: (model?.laws ?? []).length,
    conditioned: (mm.normalized_cuts ?? []).filter((cut) => !cut.withdrawn && cut.conditioning).length,
    // The areas read from the graph are reviewed once the graph holds something to read: a thought or a passage.
    hasView: Boolean(view) && (thoughts.length > 0 || passages > 0), thoughts: thoughts.length, forward, passages, telling, voices, authors };
}

const RECORD = 'life_breadth_record';
// What each area is called, wherever it is named.
export const AREA_TITLES = Object.freeze({
  places: 'Places, and where everything is', things: 'Things that are not people', lives: 'People across their whole lives',
  minds: 'What each person believes, and what lies between them', world: 'The world beneath: what depends on what, and why',
  thinking: 'Your own thinking, where it can be read back', text: 'The text against the model, and the text\'s own lines', author: 'The author, and who reads',
});
const FROM_GRAPH = new Set(['thinking', 'text', 'author']);
const how = (key) => `Then write down what you found (${RECORD}, candidate "${AREA_PREFIX}${key}"${FROM_GRAPH.has(key) ? ', with graph, since this area is read from the Understanding Graph' : ''}): modeled when the model now holds it, later with a plan of what you will add in a later round, or not_modeled with why it is not followed here.`;

// The areas, in the order they are asked. Each says what the model holds (counted), asks what a count cannot show,
// names the tool to look with and the tool that records it.
function branches(f) {
  const surface = surfaceModes();
  const list = [];
  const positions = f.spatial?.declaredPositionProcesses ?? 0;
  list.push({ key: 'places',
    holds: [f.places.length ? `${plural(f.places.length, 'place')} (${names(f.places.map(label))}).` : 'The model holds no place.',
      f.happenings.length ? `${count(f.placed)} of ${plural(f.happenings.length, 'Event')} ${f.happenings.length === 1 ? 'happens' : 'happen'} somewhere.` : 'No Event is recorded yet.',
      ...(f.people.length ? [`${count(f.peoplePlaced.size)} of ${plural(f.people.length, 'person', 'people')} ${f.people.length === 1 ? 'is' : 'are'} in an Event that has a place.`] : []),
      positions ? `${plural(positions, 'position')} with coordinates.` : 'Nothing has coordinates: no person or Thing stands anywhere.'],
    empty: !f.places.length && !f.placed && !positions,
    signals: { places: f.places.length, placed: f.placed, positions },
    ask: ['Could you draw this world as a map, from its largest region down to the room where the next thing happens? Divide the larger place first, then enter it.',
      'Where is each person in each stretch of their life: where do they live, work and go?',
      'At the moments the work turns on: who stands where, what is within reach, who can see or hear whom, how long does it take to get there? Does the place change what can happen?'],
    look: 'life_model_viewer_view (its space view) and life_model_inspect',
    write: 'life_events_record: things with kind place (within the larger place, at for its coordinates), then on each Event place, and at on each person in it' });
  const subjects = f.world.filter((process) => f.thingIds.has(process.scale?.subject_referent_id)).length;
  list.push({ key: 'things',
    holds: [f.things.length ? `${plural(f.things.length, 'Thing')} that ${f.things.length === 1 ? 'is' : 'are'} not a person or a place (${names(f.things.map(label))}).` : 'The model holds no Thing but its people: no institution, household, machine, document or object exists in it.',
      ...(f.world.length ? [`${count(subjects)} of ${plural(f.world.length, 'process', 'processes')} of the world ${f.world.length === 1 ? 'is' : 'are'} a process of something that exists; ${f.world.length - subjects === 1 ? 'the other belongs' : `the other ${count(f.world.length - subjects)} belong`} to nothing.`] : [])],
    empty: !f.things.length,
    signals: { things: f.things.length, subjects },
    ask: ['Which institution, household, workshop, machine, document, object or market does the work turn on? Does each exist with a beginning and an end, its parts, and processes of its own?',
      'Which of the world\'s numbers is a number of something: whose is it?'],
    look: 'life_model_outline',
    write: 'life_events_record: things (kind, start, end, within for what it is part of); then process {subject} in life_values_record' });
  if (f.people.length || surface.pipeline || surface.author) {
    const per = f.own.map(f.valuesOn); const few = per.filter((value) => value <= 3).length;
    list.push({ key: 'lives',
      holds: [f.people.length ? `${plural(f.people.length, 'person', 'people')}; ${f.incomplete.length ? `${count(f.incomplete.length)} lack the least a life needs` : 'each has the least a life needs'}.` : 'The model holds no person.',
        ...(f.own.length ? [`Half of their ${plural(f.own.length, 'process', 'processes')} have ${count(median(per))} values or fewer over a whole life; ${count(few)} have three or fewer.`] : [])],
      empty: !f.people.length,
      signals: { people: f.people.length, incomplete: f.incomplete.length, few },
      ask: ['Where does a main person\'s line sit flat for ten years? What would you see if you followed them through one ordinary day in those years?',
        'Which shock changed each of them: what did they expect before it, and how did they adapt after?',
        'How does each one speak, decide and solve a problem, and does that change across the life?'],
      look: 'life_values_query and life_model_outline',
      write: 'life_people_record, life_values_record (more dates on the lines that carry the work), life_series_record (a reading in every period), life_events_record' });
  }
  if (f.people.length) {
    list.push({ key: 'minds',
      holds: [f.personHolders.length || f.inner ? `${plural(f.personHolders.length, 'person holds', 'people hold')} a number or a weighing of causes of their own${f.inner ? `; ${plural(f.inner, 'inner view')}` : ''}.` : `No person holds a number or a weighing of causes of their own (the values are held by ${names(f.holders) || 'no one'}): nobody in the model believes anything the world does not.`,
        f.toward ? `${plural(f.toward, 'process', 'processes')} of one person toward another; ${count(f.bothWays)} pair${f.bothWays === 1 ? ' is' : 's are'} followed both ways.` : 'No process follows what one person is to another.'],
      empty: !f.personHolders.length && !f.inner,
      // Its place in the order of asking looks at holders given by id alone, so that a wait goes on naming the area it named.
      asksFirst: !f.holdersById && !f.inner,
      signals: { holders: f.personHolders.length, inner: f.inner, toward: f.toward, bothWays: f.bothWays },
      ask: ['Who believes something that is not so, or reads another person wrongly? Give that person their own number beside the world\'s.',
        'Who knows what, from when, and from whom?',
        'For the pairs that matter: what is each to the other, and is it followed both ways?',
        'Read the last things each person said: could you tell who is speaking without the name?'],
      look: 'life_values_query and life_understanding_read',
      write: 'life_values_record with the person as holder (their number for the same process); life_cause_record with the person as holder for what they blame' });
  }
  const links = `${plural(f.dependencies, 'dependency between processes', 'dependencies between processes')}, ${plural(f.laws, 'law')}, the causes of ${plural(f.weighed, 'Event')} weighed.`;
  const linkWith = 'life_cause_record; dependencies and laws with life_model_revise';
  list.push({ key: 'world',
    holds: [`${plural(f.world.length, 'process', 'processes')} of the world${f.people.length ? `, ${count(f.own.length)} of people` : ''}.`, links],
    // It is empty while nothing depends on anything, however many processes there are: what is missing, and what records it.
    empty: !f.dependencies && !f.laws && !f.weighed, missing: { what: links, write: linkWith },
    signals: { world: f.world.length, dependencies: f.dependencies, laws: f.laws, weighed: f.weighed },
    ask: ['What kept changing elsewhere while you followed this? What process have you yet to name that could change the answer?',
      'Which short movement has no longer development behind it? Follow a consequence across scales. Where might it return or be absorbed?',
      'What tends to follow what here? Say it as a dependency or a law, and test it against what the model shows.',
      'Where did you weight a choice toward what you had already planned?'],
    look: 'life_model_outline and life_model_questions',
    write: `life_carve_record, life_values_record, ${linkWith}` });
  if (f.hasView) {
    list.push({ key: 'thinking',
      holds: [`${plural(f.thoughts, 'thought')} recorded; ${f.forward ? `${count(f.forward)} look ahead` : 'none looks ahead (a question, hypothesis, prediction or tension), so a later round finds nothing left open'}.`],
      empty: !f.forward,
      signals: { thoughts: f.thoughts, forward: f.forward },
      ask: ['What do you expect that the model does not show yet? What surprised you? What is in tension?',
        'What did you pass over because there was no time for it? Is it written where a later round will find it?'],
      look: 'life_understanding_read',
      write: 'life_understanding_record: kind question, hypothesis, prediction or tension, about the records it concerns' });
    if (f.passages) {
      const drift = surface.has('life_narrative_drift_check') ? 'life_narrative_drift_check, ' : '';
      list.push({ key: 'text',
        holds: [`${plural(f.passages, 'passage')}.`,
          f.telling ? `${plural(f.telling, 'line')} of the text itself followed across its length.` : 'Nothing follows the text itself across its length: how tension runs, what the reader knows and when, its pace, whose eyes it sees through.',
          ...(f.voices ? [`${plural(f.voices, 'note')} on voice.`] : [])],
        empty: false,
        signals: { passages: f.passages, telling: f.telling, voices: f.voices },
        ask: ['Read your latest passages beside the records they tell: does every date, age, sum and count in them agree with the model, and with the passages before them?',
          'How does tension run across the text? What does the reader know at each point that the person in the scene does not, and the other way round?',
          'Do the speakers sound unlike one another, and unlike the narrator?'],
        look: `${drift}life_revision_check, life_narrative_render and life_model_inspect`,
        write: `the model first, then life_narrative_edit${surface.author ? '; the text\'s own lines with life_story_author_record' : ''}` });
      if (surface.author) {
        list.push({ key: 'author',
          holds: [f.authors ? 'An author is recorded for this text.' : 'No author model is recorded for this text.'],
          empty: !f.authors,
          signals: { authors: f.authors, passages: f.passages },
          ask: ['What has writing the latest passages woken in the author\'s own life that the author\'s model does not hold yet?',
            'Who reads this, and what does it press on in them?'],
          look: 'life_understanding_read and life_model_questions on the author\'s life model',
          write: 'the author\'s life model, then life_story_author_record' });
      }
    }
  }
  return list.map((area) => ({ ...area, title: AREA_TITLES[area.key] }));
}

// The signals an answer is given with, as one provenance line, with the revision the answer makes.
export const areaSignalsLine = (signals, revision) => `${BREADTH_SIGNALS_LINE}revision=${revision};${Object.entries(signals).map(([key, value]) => `${key}=${value}`).join(';')}`;
// A long text as provenance lines under the engine's field limit, every line with the same head.
export function headed(value, head, max = 1_000) {
  const out = []; let line = head;
  for (const character of String(value ?? '').replace(/\s+/gu, ' ').trim()) {
    if (Buffer.byteLength(`${line}${character}`, 'utf8') > max) { out.push(line); line = head; }
    line += character;
  }
  return line === head ? out : [...out, line];
}

// Every area with what the model holds of it and the answer given to it. `round` is the revision this server process
// first met the model at (roundStart), so answers given before it are known as an earlier round's.
export function areasReview(model, { view = null, round = null } = {}) {
  const answers = breadthAnswers(model);
  const concepts = new Map((model?.meaning_model?.concepts ?? []).map((concept) => [concept.id, concept]));
  const areas = branches(facts(model, view)).map((area) => {
    const candidate = `${AREA_PREFIX}${area.key}`;
    const given = answers.get(candidate) ?? null;
    if (!given) return { ...area, candidate };
    const concept = concepts.get(given.concept);
    const plan = lines(concept).filter((line) => line.startsWith(PLAN_LINE)).map((line) => line.slice(PLAN_LINE.length)).join('');
    const revision = given.signals?.revision ?? 0;
    const moved = Object.entries(area.signals).some(([key, value]) => (given.signals?.[key] ?? 0) !== value);
    return { ...area, candidate, answer: { answer: given.answer, revision, found: concept?.boundary ?? null, ...(plan ? { plan } : {}), moved,
      ...(round !== null && revision <= round ? { earlierRound: true } : {}) } };
  });
  const unanswered = areas.filter((area) => !area.answer);
  const earlier = areas.filter((area) => area.answer?.earlierRound);
  const plan = areas.filter((area) => area.answer?.answer === 'later');
  // The next area to look at: what an earlier round left for this one (the oldest first), then one never answered (an
  // empty one first), then one answered in an earlier round, then the one answered longest ago.
  const due = plan.filter((area) => area.answer.earlierRound);
  const oldest = (list) => [...list].sort((a, b) => a.answer.revision - b.answer.revision)[0];
  const next = oldest(due) ?? [...unanswered].sort((a, b) => Number(b.asksFirst ?? b.empty) - Number(a.asksFirst ?? a.empty))[0] ?? oldest(earlier) ?? oldest(areas) ?? null;
  return { areas, unanswered, earlier, plan, due, next, round };
}

const asked = (area) => `${area.title}. ${area.holds.join(' ')} Ask yourself: ${area.ask[0]} Look with ${area.look}; record with ${area.write}.`;
const left = (area) => `${area.title}: ${area.answer.plan ?? area.answer.found ?? 'no plan was written down'}`;
// What an earlier round left for this one, one line for each area.
export const dueLines = (review) => review.due.map(left);

// The report's one line: the next area to look at, while any is unanswered or comes from an earlier round.
export function areasLine(review) {
  const open = review.unanswered.length + review.earlier.length;
  if (!open || !review.next) return null;
  const area = review.next;
  const standing = area.answer?.answer === 'later' ? ` You left this for a later round: ${sentence(area.answer.plan ?? area.answer.found)} It is due now.` : '';
  return `Review of areas: ${count(open)} of ${plural(review.areas.length, 'area')} ${review.earlier.length ? 'not looked at in this round' : 'not looked at yet'}. Next: ${asked(area)}${standing} ${how(area.key)}`;
}

// The same line once a stretch of work on the model has been done (modelStretch in work-stretch.mjs): it leads the
// report then, whether or not an area is still open in this round, and says how soon adding waits for it.
export function stretchLine(review, { writes = 0, returned = false, asked: last = null, left = 0 } = {}) {
  const area = review?.next;
  if (!area) return null;
  const open = review.unanswered.length + review.earlier.length;
  const why = returned
    ? `this model was here before this round began, and a round starts with the review: ${count(open)} of ${plural(review.areas.length, 'area')} not looked at in this round`
    : `${plural(writes, 'revision')} of the model since ${last === null ? 'it was begun, and you have not yet asked yourself where it is weak' : 'you last asked yourself where it is weak'}`;
  const standing = area.answer?.answer === 'later' ? ` You left this for a later round: ${sentence(area.answer.plan ?? area.answer.found)}${area.answer.earlierRound ? ' It is due now.' : ''}` : '';
  // How soon adding waits is said before the area, so the short form of a reply, which keeps the opening of a line,
  // keeps it (lean-results.mjs).
  const soon = left > 0 ? `after ${plural(left, 'more revision')}, adding to the model waits until you have` : 'adding to the model waits until you have';
  return `Review of areas: ${why}. Look at one area now: ${soon}. Next: ${asked(area)}${standing} ${how(area.key)}`;
}

// The refusal for a write that adds to the model after two stretches of work with no area looked at, or after one in
// a round that began with work already there. A write that adds to the area it names is not refused (modelWorkWait).
export function workWait(review, { writes = 0, returned = false, asked: last = null } = {}) {
  const area = review.next;
  const why = returned
    ? `This model was here before this round began, a round starts with the review of areas, and ${plural(writes, 'revision has', 'revisions have')} been made in this round with no area looked at.`
    : `${plural(writes, 'revision has', 'revisions have')} been made ${last === null ? 'to this model, and no area of the review has been looked at yet' : 'since you last looked at an area of the review'}.`;
  const standing = area.answer?.answer === 'later' ? ` You left this for a later round: ${sentence(area.answer.plan ?? area.answer.found)}${area.answer.earlierRound ? ' It is due now.' : ''}` : '';
  return `Adding to the model waits until you have asked yourself where it is weak. ${why} Look at one area now and write down what you found: ${asked(area)}${standing} ${how(area.key)} `
    + 'Then send this again. A write that changes what the model holds of this area, as counted here, passes meanwhile, and so does what reads the model, divides a process (life_carve_record), '
    + 'weighs the causes of an Event (life_cause_record) or answers a question of the report (life_breadth_record).';
}

// What was left for a later round, one line for each area in the order the areas are asked: the plan a round starts
// from. Read from the model alone, so it is the same with and without the graph.
export function planLines(model) {
  const concepts = new Map((model?.meaning_model?.concepts ?? []).map((concept) => [concept.id, concept]));
  const order = Object.keys(AREA_TITLES);
  const place = (answer) => { const at = order.indexOf(answer.candidate.slice(AREA_PREFIX.length)); return at < 0 ? order.length : at; };
  return [...breadthAnswers(model).values()].filter((answer) => answer.candidate.startsWith(AREA_PREFIX) && answer.answer === 'later').sort((a, b) => place(a) - place(b)).map((answer) => {
    const concept = concepts.get(answer.concept);
    const plan = lines(concept).filter((line) => line.startsWith(PLAN_LINE)).map((line) => line.slice(PLAN_LINE.length)).join('');
    const key = answer.candidate.slice(AREA_PREFIX.length);
    return `${AREA_TITLES[key] ?? key}: ${plan || concept?.boundary || 'no plan was written down'}`;
  });
}

// A text that was there before this round began changes only when the round has started with the review: every area
// answered in this round, those an earlier round answered and those never answered alike. Null when nothing waits.
export function roundWait(review) {
  const open = [...review.earlier, ...review.unanswered];
  if (!open.length) return null;
  const due = review.due.length ? ` You left these for a later round, and they are due now: ${sentence(review.due.map(left).join(' | '))}` : '';
  return `This text was here before this round began. A round starts with the review of areas, and ${plural(open.length, 'area has', 'areas have')} not been looked at in this round: ${open.map((area) => area.title).join('; ')}.${due} `
    + `For each: read what the model holds of it now (life_model_questions gives the review whole), look, add to the model what you can, and write down what you found and what you leave for a later round. Next: ${asked(review.next)} ${how(review.next.key)} Then send the text again.`;
}

// What the passages that begin a stretch of text wait for from the review, as { label, text } for the refusal that
// names everything, or null. The first passages of a text wait for every area answered once; those that begin each
// later stretch for one area answered since the newest stretch began (`since`: the revision it began against).
export function stretchWait(review, { first = false, since = null } = {}) {
  if (first) {
    if (!review.unanswered.length) return null;
    return { label: 'the review of areas', text: `${plural(review.unanswered.length, 'area has', 'areas have')} not been looked at: ${review.unanswered.map((area) => area.title).join('; ')}. `
      + `For each, read what the model holds, look, add to the model what you can now, and write down what you found: what is there, what is missing, and what you leave for a later round. Next: ${asked(review.next)} ${how(review.next.key)}` };
  }
  if (review.areas.some((area) => area.answer && Number.isFinite(since) && area.answer.revision > since)) return null;
  if (!review.next) return null;
  return { label: 'one area of the review', text: `since the newest stretch of the text began, no area has been looked at again. ${asked(review.next)} ${how(review.next.key)}` };
}
// The same, ahead of time, as a phrase for the line that says what the next stretch waits for.
export function nextStretchPiece(review, since) {
  if (review.areas.some((area) => area.answer && Number.isFinite(since) && area.answer.revision > since) || !review.next) return null;
  return `one area of the review looked at again and answered with ${RECORD} (next: ${review.next.title}, candidate "${review.next.candidate}")`;
}

// The review as life_model_questions gives it: every area, what it holds, what to ask, and where its answer stands.
export function reviewRead(review) {
  return { schema: 'meaning-model-areas-review/v1',
    about: 'Where this model is weak, area by area. The counts are measured; the questions are for you to look into, since a count cannot answer them. Look, add to the model what you can, and write down for each area what you found and what you leave for a later round. Nothing here is mandatory: not_modeled with the reason is an answer.',
    areas: review.areas.map((area) => ({ candidate: area.candidate, title: area.title, holds: area.holds, ask: area.ask, lookWith: area.look, recordWith: area.write,
      answer: area.answer ? { ...area.answer, ...(area.answer.earlierRound ? { note: 'given in an earlier round: look again in this one' } : {}) } : 'not looked at yet' })),
    ...(review.plan.length ? { leftForALaterRound: review.plan.map(left) } : {}),
    ...(review.next ? { next: review.next.candidate } : {}),
    answerWith: `${RECORD}, candidate area:<key>, answer modeled, later (with plan) or not_modeled; reason says what you found.` };
}
