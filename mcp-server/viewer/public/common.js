// What the view needs besides itself: which run to open, the links it names, and what a process is called.
import { openSnapshot } from './snapshot-format.js';

// The run named by ?data=, else the one an agent worked on last. Without one, the page says how to open a run.
export async function loadData(params) {
  let name = params.get('data');
  if (!name) {
    try { const index = await (await fetch('data/index.json', { cache: 'no-store' })).json(); name = [...(index.runs ?? [])].sort((a, b) => String(b.lastCall ?? '').localeCompare(String(a.lastCall ?? '')))[0]?.name ?? index.default; }
    catch { name = null; }
  }
  const response = name ? await fetch(`data/${encodeURIComponent(name)}.json?ts=${Date.now()}`, { cache: 'no-store' }).catch(() => null) : null;
  if (!response?.ok) {
    const note = document.createElement('p'); note.style.cssText = 'position:fixed;inset:40% 0 auto;text-align:center;color:#c3c2b7;font:16px system-ui,sans-serif;z-index:9';
    note.textContent = 'This model snapshot is unavailable. Ask the assistant to open the model again.';
    document.body.append(note);
    throw new Error(note.textContent);
  }
  // A compact snapshot (snapshot-format.js) is read into the same object as a whole one, its parts beside it.
  return { name, data: await openSnapshot(await response.json(), { url: response.url }) };
}

// The links a view shows: the run's own (its viewer.json), then this viewer and the Meaning Model.
export const VIEWER = { label: 'Viewer source', url: 'https://github.com/emergent-wisdom/meaning-model/tree/main/mcp-server/viewer' };
export const TOOL = { label: 'The tool', url: 'https://github.com/emergent-wisdom/meaning-model' };
export const linksOf = (data) => [...(data.display?.links ?? []).filter((link) => /^https?:\/\//.test(link.url ?? '')), VIEWER, TOOL]
  .filter((link, i, all) => all.findIndex((other) => other.url === link.url) === i);
export function fillLinks(element, data) {
  if (!element) return;
  element.replaceChildren();
  for (const link of linksOf(data)) {
    const label = document.createElement('span'); label.textContent = link.label;
    const anchor = document.createElement('a'); anchor.href = link.url; anchor.textContent = link.url.replace(/^https?:\/\//, ''); element.append(label, anchor);
  }
}

// Model names are text, including when they contain markup. Keep them out of the legend's HTML templates.
export function appendLegendNames(element, entries) {
  const document = element.ownerDocument;
  const row = document.createElement('div');
  row.className = 'key-row'; row.style.cssText = 'gap:12px;flex-wrap:wrap';
  for (const [name, hue] of entries) {
    const label = document.createElement('span');
    label.style.cssText = 'display:inline-flex;align-items:center;gap:6px';
    const marker = document.createElement('i');
    marker.style.cssText = 'width:10px;height:10px;border-radius:50%;display:inline-block';
    marker.style.background = hue;
    label.append(marker, document.createTextNode(String(name)));
    row.append(label);
  }
  element.append(row);
}

// A process's name: the run's own name for it (display.names in viewer.json), else the one stored with it, else its id as
// words, without the first name of the person it belongs to.
const storedLabels = new WeakMap();
// The name life_events_record stores with a position is only that of who or what stands there, so it is said to be a place,
// and in which Event. A name a modeler gave a position stays as it is.
function labelsOf({ processes, meaning_model: meaning }) {
  const events = new Map((meaning?.events ?? []).map((event) => [`event:${event.id}`, event]));
  return new Map(processes.map(({ id, scale, support, provenance }) => {
    if (!scale?.label || scale.semantic_role !== 'position' || !(provenance ?? []).some((line) => / life_events_record by /u.test(line))) return [id, scale?.label];
    const text = String(events.get((support ?? []).find((record) => events.has(record)))?.boundary ?? ''), end = sentenceEnd(text);
    return [id, `Where ${scale.label.replace(/^(?:The|An?) /u, (article) => article.toLowerCase())} is${text ? `: ${end > 0 ? text.slice(0, end) : text}` : ''}`];
  }));
}
export function processLabel(data, id) {
  if (data.display?.names?.[id]) return data.display.names[id];
  const processes = data.inspection?.model?.processes;
  if (processes && !storedLabels.has(processes)) storedLabels.set(processes, labelsOf(data.inspection.model));
  if (storedLabels.get(processes)?.get(id)) return storedLabels.get(processes).get(id);
  const parts = String(id).split('.'); const firstNames = new Set((data.people ?? []).map((person) => String(person.name ?? '').split(' ')[0].toLowerCase()));
  return (parts.length > 1 && firstNames.has(parts[0].toLowerCase()) ? parts.slice(1) : parts).join(' ').replace(/_/g, ' ');
}

// Where the first sentence of a text ends, or -1. A stop before a space or the end ends it, but not the stop of a title or
// an initial before a name ("Mt. Gox", "J. S. Bach"), of what a number follows or is ("No. 7", "4s. 6d.", "3. The
// harvest"), nor one after which the text goes on in lower case ("Smith & Co. closes").
const BEFORE_NAME = /(?:^|[^\p{L}.])(?:Mrs?|Ms|Mx|Messrs|Mme|Mlle|Dr|Prof|Rev|Hon|Fr|St|Ste|Mt|Ft|Gen|Col|Lt|Capt|Sgt|Maj|Cpl|Pvt|Adm|Cmdr|Brig|Gov|Sen|Rep|Pres|Supt|Insp|Det|vs?|cf|ca|e\.g|i\.e|[\p{Lu}\p{Lo}]|\p{Lu}\p{L}*(?:\.\p{L}+)+)$/u;
// It ends the sentence all the same where the letter belongs to the word before it ("World War I. Germany …", "Ward B.",
// but not "After the war J. M. Keynes …"), or where a word follows that begins no name ("Baker St. The house …").
const LETTERED = /(?:^|\P{L})(?:war(?=\s[IVX]$)|ward|wing|building|block|hall|room|gate|pier|platform|terminal|plan|part|act|book|chapter|section|volume|appendix|annex|exhibit|figure|table|group|class|type|phase|stage|level|grade|category|team|company|division|unit|zone|area|sector|site|point|line|route|track|vitamin|hepatitis|model|series|version|option|case)\s\p{Lu}$/iu;
const INITIALS = (before, after) => /\P{L}\p{Ll}+\s\p{Lu}$/u.test(before) && /^\p{Lu}\.\s/u.test(after);
const BEGINS_NO_NAME = /^(?:The|It|They|We|She|His|Her|Its|Their|Our|This|That|These|Those|There|Here|And|But|At|From|By|With|For|After|Before|When|While|Where|If)(?!\p{L})/u;
const goesOn = (before, after) => BEFORE_NAME.test(before) && (!LETTERED.test(before) || INITIALS(before, after)) && (!BEGINS_NO_NAME.test(after) || /(?:^|[^\p{L}.])(?:vs?|cf|ca|e\.g|i\.e)$/u.test(before));
const BEFORE_NUMBER = /(?:^|[^\p{L}.])(?:Nos?|Nr|Vol|Ch|Op|Art|Fig|pp|approx|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept?|Oct|Nov|Dec)$|(?:^|[^\p{L}.'’])\p{Ll}$/u;
export function sentenceEnd(text, stops = /[.!?](?=\s|$)/gu) {
  for (const { 0: stop, index } of text.matchAll(stops)) {
    const before = text.slice(0, index), after = text.slice(index + 1).trimStart();
    if (stop === '.' && after && (goesOn(before, after) || (/^\d/u.test(after) && BEFORE_NUMBER.test(before)) || /^\d+$/u.test(before))) continue;
    if (stop !== ';' && /^\p{Ll}/u.test(after) && !/^\p{Ll}/u.test(text)) continue;
    return index;
  }
  return -1;
}

// Whose a lens reading is, in words: the holder it sits beneath, or that the model does not say.
export function holderText(reading, people = []) {
  const person = (id) => people.find((item) => item.id === id)?.name ?? String(id ?? '').split('.').at(-1);
  if (reading.perspective === 'actor') return `${person(reading.holder)}'s own reasons, as canon`;
  if (reading.perspective === 'reader') return `${person(reading.holder)}'s reading`;
  if (reading.holder) return reading.placed ? `read by ${reading.holder}` : `read by ${reading.holder}, kept on the record it reads`;
  return 'whose reading this is, the model does not say';
}
