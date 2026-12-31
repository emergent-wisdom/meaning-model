// The one view of a Meaning Model run. By default it is the processes view as it showed The Rabbit Hole: every named
// process the agent modeled as a curtain of light on its own scale over the story's years, the events that move them as
// threads, the decisions the model drew, the love-or-fear split behind the acts, the causal links between events and the
// agent's thoughts behind them, slowly turning. The Display panel adds the rest, and the URL keeps every choice: the
// camera spinning, free or locked; the glare full or toned down; the story's years or the model's construction played;
// time zoomed from a single day to the model's deep past; the tree of Events and processes Together or in Layers, down
// to a depth; and each kind of record, lens by lens.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { cameraState, restoreCamera } from './live-viewer.js';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { loadData, fillLinks, processLabel, holderText, appendLegendNames, sentenceEnd } from './common.js';
import { partsAtTime, measureStoryUnits, firstNamedStoryParts } from './story-time.js';
import { appendDocumentSpans } from './document-spans.js';
import { appendDocumentProcesses } from './document-processes.js';
import { isPlaybackVisible, playbackSpan } from './playback-time.js';
import { isCalendarTime, dayOrigin, nativeTimeText, nativeDurationText, numericTimeTicks, temporalWindow, calendarDateOf, calendarTimeOf, calendarTickAt, calendarYearOf } from './temporal-layout.js';
import { recordedCutSegments, visibleRecordedCuts, recordedCutMarker, appendRecordedCut, appendRecordedNumbers, appendTypedScalarSeries, readingNeedsReview } from './recorded-numbers.js';
import { unopenedProcessEvents } from './process-visibility.js';
import { createProcessDetail } from './process-detail.js';
import { nestedEventLayout } from './nested-event-layout.js';
import { prepareReadings, readingsDomain, readingReason, readingConfidence, smoothWithinStretches } from './interval-readings.js';
import { snapshotGraph, snapshotRows } from './snapshot-index.js';
import { readingActs, actShares, actCounts } from './lens-readings.js';
import { bigNamesOn, namePlace, nameHeight, screenHeight } from './character-names.js';
import { renderReaderBlocks } from './reader-markdown.js';
import { onPlainClick } from './pointer-click.js';
import { curationAt, openingLevel } from './view-settings.js';
import { indexTemporalRows } from './row-index.js';
import { createFrameGate } from './frame-gate.js';
import { timeAxis } from './time-axis.js';
import { createGlowBatches } from './glow-batch.js';
import { openingFrame, fitBox, cameraMoved, fieldDistance } from './opening-frame.js';
import { passDragsToCanvas, watchFingerDrag } from './scene-touch.js';
import { partPending, whenPart } from './snapshot-format.js';

let temporalActive = !window.modelViewer, temporalFrame = null, appliedSelection = null, hoveredRecord = null;
// The thing under the pointer (a light, bar, link or card; null on a curtain or the ground) and the one the panel holds,
// kept by what it shows, since redrawing rebuilds the bars and links under the pointer.
let hoveredTarget = null, pinnedTarget = null;
function targetKey(target) {
  if (!target) return null;
  if (target.isObject3D || target.nodeType === 1) return target;
  const id = target.relation?.id ?? target.node?.id ?? target.unit?.id ?? target.reading?.cutId ?? target.reading?.id;
  return id == null ? null : `${target.kind}:${id}:${target.reading?.t ?? ''}`;
}
const temporalEvents = new AbortController();
const addEventListener = (type, handler, options = {}) => window.addEventListener(type, (event) => { if (temporalActive) handler(event); }, { ...(typeof options === 'boolean' ? { capture: options } : options), signal: temporalEvents.signal });
function publishRecord(record) { if (record && (!record.kind || typeof record.id !== 'string')) return; appliedSelection = JSON.stringify(record); window.modelViewer?.selectRecord(record); }

const params = new URLSearchParams(location.search);
const { name: dataName, data } = window.modelViewer?.getSnapshot() ?? await loadData(params);
const calendarTime = isCalendarTime(data.timeUnit);
// The construction replays by the time each step was made when a call log dates them all, and otherwise by the order
// the model and its story graph were made in, which every exported history keeps.
const constructionByClock = data.constructionTiming === 'available';
const madeAt = (born) => (constructionByClock ? Date.parse(born?.at ?? '') : Number.isFinite(born?.order) ? born.order : NaN);
// Earlier exports guessed passage dates from word similarity. Re-extract to obtain declared links;
// those old guesses must not be presented as authored world time by this version of the viewer.
if (data.story) data.story.units = data.story.units.map((unit) => unit.timing ? unit
  : { ...unit, t: null, end: null, tells: [], spans: [], timing: 'unlinked' });
// A story is prose the model's graph renders. Without one the view speaks of the model's own time, not a story's.
const hasStory = (data.story?.units ?? []).some((unit) => String(unit.text ?? '').trim());
const captionBox = document.querySelector('.hud.caption');
const HUES = ['#3987e5', '#d95926', '#199e70']; const WORLD = '#9085e9';
const KIND = { causes: '#ff8a4c', enables: '#3fd3c0', realizes_forecast: '#b793ff', constrains: '#ff4d6d' };
const LENGTH = 116; const AMP = 5.6; const ROW = 2.7; const GAP = 4.4; const NX = 400;
const DEFAULT_SMOOTHING = 0.2;
// Cut weights keep a fixed 0–1 scale. Their rows need enough physical height and
// separation to read small changes; a long list scrolls in the locked camera.
const CUT_AMP = 18; const CUT_ROW = 6;
const clip = (text, n) => { const s = String(text ?? '').replace(/\s+/g, ' ').trim(); return s.length > n ? `${s.slice(0, n - 1)}…` : s; };
const words = (text, n) => { const s = String(text ?? '').replace(/\s+/g, ' ').trim(); if (s.length <= n) return s; const cut = s.slice(0, n - 1); const space = cut.lastIndexOf(' '); return `${(space > n * 0.55 ? cut.slice(0, space) : cut).replace(/[,;:]$/, '')}…`; };
const smooth = (x) => { const c = Math.max(0, Math.min(1, x)); return c * c * (3 - 2 * c); };
const push = (map, key, value) => { if (!map.has(key)) map.set(key, []); map.get(key).push(value); };
const COLORS = new Map(); const color = (hex) => { let c = COLORS.get(hex); if (!c) { c = new THREE.Color(hex); COLORS.set(hex, c); } return c; }; // shared: clone before changing one

// ---- what the view shows: the URL's choices, each defaulting to the processes view as it was ---------------------------------
const { cuts: nativeMeasures, scalars: scalarMeasures } = snapshotRows(data);
const recordedMeasures = [...nativeMeasures, ...scalarMeasures];
const boundedMeasure = (measure) => measure.kind === 'cut-answer' || measure.kind === 'typed-scalar';
// The view the model chose, when the address follows it, at the reader's level of detail: the rows it shows, and the
// links, moments, readings and notes it highlights. Everything is the last level and narrows nothing. It is kept in
// opt.curation, since it is part of what the view shows.
const chosenView = (data.views ?? []).find((view) => view.id === params.get('chosen')) ?? null;
const chosenLevel = chosenView && params.has('level') && Number.isInteger(Number(params.get('level'))) ? Number(params.get('level')) : chosenView ? openingLevel(chosenView) : 0;
const curation = (() => {
  if (!chosenView) return null;
  const { rows, highlights } = curationAt(chosenView, chosenLevel);
  const ids = (list, kind) => new Set(list.filter((target) => target.record?.startsWith(`${kind}:`)).map((target) => target.record.slice(kind.length + 1)));
  const rowCuts = ids(rows, 'cut'), rowProcesses = ids(rows, 'process');
  return { rows: rowCuts.size + rowProcesses.size > 0,
    row: (row) => (row.measure.kind === 'cut-answer' ? (row.points ?? row.measure.points ?? []).some((point) => rowCuts.has(point.cutId)) : rowProcesses.has(row.measure.processId ?? row.measure.id)),
    relations: ids(highlights, 'event_relation'), events: ids(highlights, 'event'), cuts: ids(highlights, 'cut'),
    notes: new Set(highlights.filter((target) => target.nodeId).map((target) => target.nodeId)),
    why: new Map(highlights.map((target) => [target.record ?? `node:${target.nodeId}`, target.why])) };
})();
const noteMarks = []; // the titles of the notes the model highlighted, beside their lights
// A name short enough to read in the scene: the first sentence, when it is short.
const markName = (text, n = 48) => { const s = String(text ?? '').replace(/\s+/gu, ' ').trim(), end = sentenceEnd(s); return clip(end > 0 && end < n ? s.slice(0, end) : s, n); };
const hasPaths = data.measures.some((measure) => measure.points.length >= 2) || recordedMeasures.length > 0;
const BASE_SHOW = ['processes', 'threads', 'decisions', 'lovefear', 'causal', 'notes', 'numbers'];
const ALL_SHOW = [...BASE_SHOW, 'events', 'subsidiary', 'prose'];
function defaultShow(layout) {
  return [...BASE_SHOW, ...(layout === 'layers' || !hasPaths ? ['events', 'subsidiary'] : [])];
}
function defaultDepth(layout, maxDepth = Infinity) {
  return Math.min(maxDepth, layout === 'layers' || !hasPaths ? 4 : 2);
}
const initialLayout = ({ layers: 'layers', tree: 'layers', terrain: 'terrain', together: 'together' })[params.get('view')] ?? (hasPaths ? 'together' : 'layers');
const layerOverrides = new Map();
if (params.has('everything') || params.has('show')) {
  const chosen = new Set(params.has('everything') ? ALL_SHOW : params.get('show').split(',').filter(Boolean));
  for (const key of ALL_SHOW) layerOverrides.set(key, chosen.has(key));
} else if (params.has('nothoughts')) layerOverrides.set('notes', false);
// Where documents and notes stand unless chosen: in the tree on the floor of what they belong to, in the processes in the
// original band behind them.
const NOTE_LAYOUTS = ['floors', 'original', 'nearby', 'overhead', 'centered'];
const defaultNoteLayout = (layout) => (layout === 'layers' ? 'floors' : 'original');
let explicitNoteLayout = NOTE_LAYOUTS.includes(params.get('noteLayout'));
let explicitDepth = params.has('everything') || (params.has('depth') && Number.isFinite(Number(params.get('depth'))));
let explicitEverything = params.has('everything');
const opt = {
  camera: ['spin', 'free', 'locked'].includes(params.get('camera')) ? params.get('camera') : 'free', // still unless asked to spin
  glare: params.get('glare') === 'full' ? 'full' : 'soft',
  readingOverview: params.get('readingOverview') === 'structure' ? 'structure' : 'named',
  noteLayout: explicitNoteLayout ? params.get('noteLayout') : defaultNoteLayout(initialLayout),
  allNoteAttachments: params.get('noteLinks') !== 'some', // every attachment drawn unless the link asks for the layout's usual few
  eventLayout: params.get('eventLayout') === 'nested' ? 'nested' : 'traditional',
  edges: params.get('edges') !== 'off', // the lines that link one thing to another
  readingPosition: params.get('reading') === 'on', // the strip of the story's parts, when asked for
  // The Smooth slider: a little by default, so the steps between readings soften; smooth=0 draws the readings as recorded.
  smoothing: params.has('smooth') ? Math.min(1, Math.max(0, Number(params.get('smooth')) || 0)) : DEFAULT_SMOOTHING,
  world: params.get('world') === 'above' ? 'above' : 'below', // the world's band, beneath the characters or above them
  legend: params.has('legend'), // how to read it, when asked for
  text: params.get('text') !== 'off', // the names, values, dates and cards in the view
  hideUnopened: params.get('unopened') === 'hide',
  hideFlat: params.get('flat') === 'hide',
  // By default the rows are the processes that change over time; rows=all shows every row (see tracesChange).
  onlyChanging: !params.has('everything') && params.get('rows') !== 'all',
  hideUndated: params.get('undated') === 'hide', // documents and notes about no dated moment
  names: params.get('names') === 'big' ? 'big' : 'small', // each group's name large behind its rows (character-names.js); off unless chosen
  mode: params.get('mode') === 'construction' && data.constructionTiming !== 'unavailable' ? 'construction' : 'story',
  speed: [0.25, 0.5, 1, 2, 4].includes(Number(params.get('speed'))) ? Number(params.get('speed')) : 1,
  layout: initialLayout,
  depth: Number.isFinite(Number(params.get('depth'))) && params.has('depth') ? Number(params.get('depth')) : defaultDepth(initialLayout),
  detailLevel: params.has('detail') && Number.isInteger(Number(params.get('detail'))) ? Math.max(0, Number(params.get('detail'))) : null,
  processScope: params.get('scope') || null,
  // Importance keeps to one scale's top levels: importance=<scale id>, importanceTop=<n> (1, the top level, by default).
  importance: params.get('importance') || null,
  importanceTop: Number.isInteger(Number(params.get('importanceTop'))) && Number(params.get('importanceTop')) >= 1 ? Number(params.get('importanceTop')) : 1,
  show: new Set(ALL_SHOW.filter((key) => layerOverrides.has(key) ? layerOverrides.get(key) : defaultShow(initialLayout).includes(key))),
  lenses: new Set(),
};
function setLayerVisibility(key, on) {
  layerOverrides.set(key, on);
  if (on) opt.show.add(key); else opt.show.delete(key);
}
function applyLayoutDefaults() {
  const defaults = new Set(defaultShow(opt.layout));
  opt.show = new Set(ALL_SHOW.filter((key) => layerOverrides.has(key) ? layerOverrides.get(key) : defaults.has(key)));
  if (!explicitDepth) opt.depth = defaultDepth(opt.layout, MAX_DEPTH);
  if (!explicitNoteLayout) opt.noteLayout = defaultNoteLayout(opt.layout);
}
let selectedPart = null; const selectedEventIds = new Set(); let selectedLinks = [];
opt.curation = curation;
let ready = false; // the panel and the URL follow the view once it has started
let dirty = true; let relayout = true; let extrasDirty = true; let currentTicks = []; // what to redraw
let pointerAt = null; let lit = null; let litNode = null; let litReading = null; let litUnit = null; let litArc = null; let litChain = new Set(); // what the pointer is on

// ---- the rows: every measure with a path, grouped by whose it is -------------------------------------------------------
// A process's name is the run's own (display.names in its viewer.json), else its id as words; display.order sets the rows.
const nativeMeasureById = new Map(recordedMeasures.map((measure) => [measure.id, measure]));
const NAMES = new Proxy({}, { get: (_, id) => nativeMeasureById.get(id)?.label ?? processLabel(data, id) });
const principals = data.people.filter((person) => person.principal).sort((a, b) => a.order - b.order);
const first = (person) => person.name.split(' ')[0].toLowerCase();
// What a person's life is called by: the first word of the name, or all of it where that word is a title or begins someone else's.
const calledBy = (name) => { const word = name.split(' ')[0]; return /^(?:Mrs?|Ms|Miss|Dr|Sir|Dame|Lady|Lord|The)\.?$/u.test(word) || data.people.filter((person) => first(person) === word.toLowerCase()).length > 1 ? name : word; };
const ownerOf = (measure) => boundedMeasure(measure) ? data.people.find((person) => person.id === measure.owner) ?? null : principals.find((person) => measure.subject ? person.id === measure.subject : measure.id.split('.')[0] === first(person) || measure.frame === `person:${first(person)}`) ?? null;
const order = data.display?.order ?? Object.keys(data.display?.names ?? {});
const measures = [...data.measures, ...recordedMeasures].filter((measure) => measure.points.length >= 2)
  .sort((a, b) => ((order.indexOf(a.id) + 1) || 99) - ((order.indexOf(b.id) + 1) || 99));
const legacyMeasures = measures.filter((measure) => !boundedMeasure(measure));
const groups = [...principals.map((person, i) => ({ id: person.id, label: person.name, hue: HUES[i % HUES.length], rows: legacyMeasures.filter((m) => ownerOf(m) === person) })),
  { id: 'world', label: 'The world', hue: WORLD, rows: legacyMeasures.filter((m) => !ownerOf(m)) }]
  .filter((group) => group.rows.length || !hasPaths);
for (const measure of recordedMeasures) {
  let group = groups.find((item) => item.id === measure.group.id);
  if (!group) { group = { ...measure.group, hue: HUES[groups.length % HUES.length], rows: [] }; groups.push(group); }
  group.rows.push(measure);
}
// Characters and the world in two bands: a subject is a character when it is a principal or the model gives it a mind
// (an inner perspective root); everything else (places, things, institutions, the world's own measures) is the world,
// beneath the characters or above them.
const minds = new Set([...principals.map((person) => person.id), ...(data.contexts ?? []).filter((context) => context.kind === 'inner' && context.holder).map((context) => context.holder)]);
const isCharacter = (group) => minds.has(group.id);
const orderBands = () => groups.sort((a, b) => (isCharacter(b) - isCharacter(a)) * (opt.world === 'above' ? -1 : 1));
orderBands();
const initialWindow = temporalWindow(data);
if (!initialWindow) throw new Error('This model has no recorded dated Events or numeric paths in a declared time unit for the time view.');
const T0 = initialWindow.start; const T1 = initialWindow.end;
const rows = []; let z = 0;
for (const group of groups) { for (const measure of group.rows) { rows.push({ measure, group, z }); z += ROW; } z += GAP - ROW; }
const depth = z - GAP; for (const row of rows) row.z -= depth / 2;
// Where each row stands in Together (zT, yT) and in Layers (zL, yL), and how far its curtain has risen: always fully in
// the story's years, and as the agent made it in the construction.
for (const row of rows) { row.zT = row.z; row.yT = 0; row.rise = 1; row.riseTo = 1; }
const zFront = rows.length ? Math.max(...rows.map((row) => row.z)) : ROW;
const zBack = rows.length ? Math.min(...rows.map((row) => row.z)) : -ROW;
const rowIndex = indexTemporalRows(rows, ownerOf);
const rowOf = new Map(rows.map((row) => [row.measure.id, row]));
const sourceEventRows = new Map();
for (const row of rows) for (const eventId of row.measure.sourceEventIds ?? []) push(sourceEventRows, eventId, row);

// Display values. A Cut reading is the average over its interval: it holds across [t, end), where readings nest the
// finest one wide enough to see at the current zoom is shown, and where no reading covers a time there is no value.
// Point samples (dated scalars and older authored series) are joined between samples and stop at the last one; nothing
// is held after it and nothing comes before the first.
// Samples are in time order, so the pair around t is found by halving: the last sample at or before t and the first after.
const valueAt = (points, t) => {
  if (!points.length) return null;
  if (t < points[0].t || t > points.at(-1).t) return null; if (t === points[0].t) return points[0].v; if (t === points.at(-1).t) return points.at(-1).v;
  let lo = 0, hi = points.length - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (points[mid].t > t) hi = mid; else lo = mid; }
  const a = points[lo]; const b = points[hi]; return a.v + (b.v - a.v) * ((t - a.t) / (b.t - a.t));
};
const measurePosition = (points, t) => {
  if (!points.length) return { label: 'No recorded readings available at this construction step', samples: [] };
  if (t < points[0].t) return { label: 'Before the first recorded sample', samples: [] };
  if (t > points.at(-1).t) return { label: 'After the last recorded sample; no value is held after it', samples: [] };
  const exact = points.find((point) => point.t === t);
  if (exact) return { label: 'At a display sample', samples: [exact] };
  const next = points.findIndex((point) => point.t > t);
  return { label: 'Linearly interpolated between samples', samples: [points[next - 1], points[next]] };
};
// At the current zoom: a reading shorter than this share of the window is shown through the longer reading around it,
// and a moment reading is marked this many samples wide.
// A reading opens into its detail once a reading inside it is a sixty-sixth of the window: quarters open across the
// thirteen years of a story's present, and fold back into their periods across a whole life.
const readingResolution = () => ({ minSpan: F.s * 0.015, momentHalfWidth: (F.s / NX) * 1.5 });
// The same resolution is read hundreds of times along a curtain and again
// wherever a causal link crosses it. Construction replaces the point array.
const readingShown = (row, t) => {
  const points = row.points ?? row.measure.points;
  if (row.readingPoints !== points || row.readingSpan !== F.s) {
    row.readingLookup = prepareReadings(points, readingResolution());
    row.readingPoints = points; row.readingSpan = F.s;
  }
  return row.readingLookup(t);
};
// A state holds from the date it is recorded until the next recorded state.
const stepAt = (points, t) => { if (!points.length || t < points[0].t || t > points.at(-1).t) return null; let v = points[0].v; for (const p of points) { if (p.t > t) break; v = p.v; } return v; };
function rowValue(row, t) {
  const points = row.points ?? row.measure.points;
  if (row.measure.states) return stepAt(points, t);
  if (row.measure.kind === 'cut-answer') return readingShown(row, t)?.value ?? null;
  if (boundedMeasure(row.measure) && (!points.length || t > points.at(-1).t)) return null;
  return valueAt(points, t);
}
// Which recorded readings or samples stand behind a row's value at t, and how.
function rowPosition(row, t) {
  if (row.measure.kind !== 'cut-answer') return measurePosition(row.points ?? row.measure.points, t);
  const shown = readingShown(row, t);
  if (!shown) return { label: 'No reading covers this time', samples: [], finer: 0 };
  if (shown.derived) return { label: shown.derived.feasible ? 'Derived: what the rest of this stretch must average' : 'No level can hold here', samples: [shown.derived.parent], finer: 0, derived: shown.derived };
  return { label: shown.point.end > shown.point.t ? 'The average over its interval' : 'A reading at a moment', samples: [shown.point], finer: shown.finer };
}
function updateRowSamples(row, construction, cutoff, complete) {
  if (!boundedMeasure(row.measure)) return false;
  const points = construction ? row.measure.points.filter((point) => {
    const made = madeAt(point.born);
    return Number.isFinite(made) ? made <= cutoff : complete;
  }) : row.measure.points;
  if (row.points?.length === points.length && row.points.every((point, index) => point === points[index])) return false;
  row.points = points;
  row.domain = !points.length ? [Infinity, -Infinity] : row.measure.kind === 'cut-answer' ? readingsDomain(points) : [points[0].t, points.at(-1).t];
  return true;
}
for (const row of rows) {
  const values = row.measure.points.map((p) => p.v); const unit = String(row.measure.unit ?? '');
  const hi = values.reduce((a, b) => Math.max(a, b), -Infinity); const lo = values.reduce((a, b) => Math.min(a, b), Infinity);
  row.points = row.measure.points;
  row.range = row.measure.kind === 'cut-answer' ? [0, 1] : row.measure.states ? [0, Math.max(1, row.measure.states.length - 1)]
    : row.measure.scaleBounds ? [row.measure.scaleBounds.minimum, row.measure.scaleBounds.maximum] : row.measure.kind === 'typed-scalar' ? [Math.min(0, lo), Math.max(0, hi)] : /0-10/.test(unit) ? [0, 10] : /0-1|share/.test(unit) ? [0, Math.max(1, hi)] : [Math.min(0, lo), hi];
  row.height = (t) => { const v = rowValue(row, t); if (v === null) return 0; return ((v - row.range[0]) / (row.range[1] - row.range[0] || 1)) * (row.measure.kind === 'cut-answer' ? CUT_AMP : AMP); };
  // A curtain runs from its first recorded sample to its last (for readings, to the end of the last interval); nothing
  // is held after it.
  row.domain = boundedMeasure(row.measure) ? [...row.measure.domain] : [row.measure.points[0].t, row.measure.points.at(-1).t];
}
const money = (v, sign) => `${sign}${v >= 100 ? Math.round(v).toLocaleString('en-GB') : v.toFixed(2)}`;
const format = (row, v) => {
  if (v === null) return 'No recorded value yet';
  // A share at a glance: two decimals; the details keep what was recorded.
  if (row.measure.kind === 'cut-answer') return v.toLocaleString('en-GB', { maximumFractionDigits: 2 });
  if (row.measure.states) return String(row.measure.states[Math.round(v)]?.key ?? v).replace(/_/g, ' ');
  if (row.measure.kind === 'typed-scalar') return `${v.toLocaleString('en-GB', { maximumSignificantDigits: 6 })} ${row.measure.unit ?? ''}`.trim();
  const unit = String(row.measure.unit ?? '');
  if (/GBP/.test(unit)) return money(v, '£'); if (/USD/.test(unit)) return money(v, '$');
  if (/hours/.test(unit)) return `${v.toFixed(1)} h`; if (/0-10/.test(unit)) return `${v.toFixed(1)} of 10`;
  if (/share of normal/.test(unit)) return `${Math.round(v * 100)}%`; if (/0-1|share/.test(unit)) return v.toFixed(2);
  return v.toLocaleString('en-GB', { maximumSignificantDigits: 6 });
};
function rowValueText(row, t) {
  const value = rowValue(row, t); if (value === null) return '';
  const interpolated = row.measure.states ? false : row.measure.kind === 'typed-scalar' ? !(row.points ?? row.measure.points).some((point) => point.t === t)
    : row.measure.kind === 'cut-answer' && Boolean(readingShown(row, t)?.derived);
  return `${interpolated ? '~' : ''}${format(row, value)}`;
}
function measureValueLines(row, t) {
  if (row.measure.kind === 'typed-scalar') {
    if (rowValue(row, t) === null) return [['a', 'No recorded value at this time. This series is not extrapolated.']];
    const position = measurePosition(row.points ?? row.measure.points, t);
    const state = row.measure.states?.[Math.round(rowValue(row, t))];
    return [['num', rowValueText(row, t)], ['a', row.measure.states ? `${state?.meaning ?? ''} Held from the last recorded state until the next.${row.omittedChanges ? ` ${row.omittedChanges} state change(s) in view are drawn approximately at this zoom; zoom in to see each exactly.` : ''}`.trim()
      : position.samples.length === 1 ? 'Recorded dated value.' : 'Visual interpolation between recorded samples; not a measured or simulated value.'],
      ['a', `Source: ${row.measure.source.kind} · Holder: ${row.measure.holder ?? 'not declared'} · Mode: ${row.measure.mode ?? 'not declared'}`],
      ...(row.measure.source.kind === 'process-estimation' ? [['a', 'Reviewed record; approval does not make it an accepted world value.']] : []),
      ...position.samples.flatMap((point) => [['a', `${point.id}: ${format(row, point.v)} at ${timeText(point.t, 1)}`],
        ['a', `Native time: ${point.valueTime} ${row.measure.timeUnit} · Evidence cutoff: ${point.evidenceCutoff ?? 'not declared'}`],
        ['a', `Evidence: ${point.evidenceType ?? 'not declared'} · Uncertainty: ${JSON.stringify(point.uncertainty ?? 'not declared')}`]])];
  }
  if (row.measure.kind === 'cut-answer') {
    const position = rowPosition(row, t); const [point] = position.samples;
    if (!point) return [['a', 'No reading covers this time. Unrecorded time is unknown, so nothing is drawn here.']];
    if (position.derived) {
      const span = `${timeText(point.t, 1)} – ${timeText(point.end, 1)}`; const uncovered = Math.round((1 - position.derived.coverage) * 100);
      return [...(position.derived.feasible
        ? [['num', rowValueText(row, t)], ['a', `Derived, not recorded: for the reading over ${span} (${format(row, point.v)}) to hold, the ${uncovered}% of that stretch its finer readings leave uncovered must average this. It constrains the average over those years, not their shape.`]]
        : [['a', `No level can hold here: the finer readings inside ${span} already take more ${row.measure.answerKey} than the reading over the whole stretch (${format(row, point.v)}) allows. One of them needs revising.`]]),
        ...(readingReason(point.cut) ? [['a', `The long reading: ${readingReason(point.cut).text}`]] : []),
        ['m', row.measure.question], ['a', `Answer: ${row.measure.answerKey} · local weight from 0 to 1 · Unit: ${row.measure.unit}`], ['a', `Long reading: ${point.cutId}`]];
    }
    // What moved it comes first: the reading's own reason, then when it holds and how firmly it is claimed.
    const reason = readingReason(point.cut); const confidence = readingConfidence(point.cut);
    const when = `${point.cut?.eventLabel ?? point.eventId} · ${timeText(point.t, 1)}${point.end > point.t ? ` – ${timeText(point.end, 1)}` : ''}`;
    return [['num', rowValueText(row, t)], ...(reason ? [['m', reason.text]] : []), ['a', `${when}${reason?.tag ? ` · ${reason.tag}` : ''}${confidence === null ? '' : ` · noted confidence ${confidence}`}`],
      ['a', point.end > point.t ? 'Authored reading: the average over its whole interval.' : 'Authored reading at a moment.'],
      ...(position.finer ? [['a', `${position.finer} finer reading${position.finer === 1 ? '' : 's'} inside it: zoom in to see ${position.finer === 1 ? 'it' : 'them'}.`]] : []),
      ['a', row.measure.question], ['a', `Answer: ${row.measure.answerKey} · local weight from 0 to 1 · Unit: ${row.measure.unit}`], ['a', `Source Cut: ${point.cutId}`]];
  }
  if (t < row.measure.points[0].t) return [['a', `No recorded value yet. First sample: ${month(row.measure.points[0].t)}.`]];
  if (t > row.measure.points.at(-1).t) return [['a', `No recorded value after ${month(row.measure.points.at(-1).t)}. Values are not held past the last sample.`]];
  const position = measurePosition(row.measure.points, t);
  const lines = [['num', format(row, valueAt(row.measure.points, t))], ['a', position.label]];
  for (const point of position.samples) {
    const origin = point.valueSource === 'range_midpoint' ? 'Source range midpoint'
      : point.valueSource === 'inferred_zero' ? 'Zero inferred from the source wording'
        : point.valueSource === 'parsed' ? 'Parsed value' : 'Display sample; source detail unavailable';
    const date = point.dateSource === 'inferred' ? ' · date inferred' : point.dateSource === 'parsed' ? ' · date positioned from source wording' : '';
    lines.push(['a', `${origin}: ${format(row, point.v)} at ${month(point.t)}${date}`]);
  }
  for (const text of new Set(position.samples.map((point) => point.text).filter(Boolean))) lines.push(['a', `Source: “${text}”`]);
  return lines;
}

// ---- time: an axis from a moment to deep time ----------------------------------------------------------------------------
// A view is a window [a, b] of years, by default the story's, on the axis time-axis.js maps to the screen.
const reachOf = (event) => (Array.isArray(event.reach) ? event.reach : [event.start, event.end ?? event.start]);
const allReach = data.events.map(reachOf).filter(([a, b]) => Number.isFinite(a) && Number.isFinite(b));
const PRESENT = Math.max(data.extent?.end ?? T1, T1, ...allReach.map(([, b]) => b));
const EARLIEST = Math.min(data.extent?.start ?? T0, T0, ...allReach.map(([a]) => a));
const { BOUNDS, MIN_SPAN, G, Ginv, frameOf, fracOf, timeAt, windowAt } = timeAxis({ earliest: EARLIEST, present: PRESENT, calendar: calendarTime });
let F = frameOf(T0, T1);
const isStory = () => Math.abs(F.a - T0) < 1e-9 && Math.abs(F.b - T1) < 1e-9;
const X = (t) => { const x = (fracOf(F, t) - 0.5) * LENGTH; return x < -3 * LENGTH ? -3 * LENGTH : x > 3 * LENGTH ? 3 * LENGTH : x; };
const xOf = (t) => X(Math.max(F.a, Math.min(F.b, t)));
// The time at each screen fraction, tabulated once per view for a curved axis.
let table = null;
function tabulate() { if (!F.w) { table = null; return; } const n = 720; const ts = new Float64Array(n + 1); for (let i = 0; i <= n; i += 1) ts[i] = timeAt(F, -0.05 + (1.1 * i) / n); table = { n, ts }; }
const timeAtX = (x) => { const u = x / LENGTH + 0.5; if (!table) return F.a + u * F.s; const k = ((u + 0.05) / 1.1) * table.n; const i = Math.max(0, Math.min(table.n - 1, Math.floor(k))); return table.ts[i] + (table.ts[i + 1] - table.ts[i]) * (k - i); };
const inView = (t, early = 0) => Number.isFinite(t) && t >= F.a - early && t <= F.b;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const dateOf = (t) => calendarDateOf(t, data.timeUnit);
const grouped = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
const yearText = (year) => (year < 0 ? `${grouped(-year)} BCE` : year === 0 ? '1 CE' : `${year}`);
function timeText(t, span = F.s) {
  if (!calendarTime) return nativeTimeText(t, data.timeUnit);
  if (PRESENT - t >= 5000) { const ago = PRESENT - t; const round = ago >= 100000 ? 10000 : ago >= 20000 ? 1000 : 100; return `${grouped(Math.round(ago / round) * round)} years ago`; }
  if (span > 30 || t < 1) return yearText(calendarYearOf(t, data.timeUnit)); // the year it falls in, as in the Chart
  const d = dateOf(t); if (span > 1.5) return `${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}
const spanText = (a, b) => { if (!calendarTime) return nativeDurationText(b - a, data.timeUnit); const years = b - a; if (years >= 2) return `${grouped(years)} years`; if (years >= 2 / 12) return `${Math.round(years * 12)} months`; return `${Math.max(1, Math.round(years * 365.2425))} days`; };
// Ticks: at the story's years every year, as the view always showed them; elsewhere coarse ones first and finer ones where
// they fit, so the axis reads at every scale, on a log scale too.
function tickMarks() {
  if (!calendarTime) return numericTimeTicks(F.a, F.b).map((t) => ({ t, text: nativeTimeText(t, data.timeUnit), major: true }));
  if (isStory() && F.s < 48) { const out = []; for (let year = dateOf(T0).getUTCFullYear(); year <= dateOf(T1).getUTCFullYear(); year += 1) { const t = calendarTickAt(year, 0, 1, data.timeUnit); if (t >= T0 && t <= T1) out.push({ t, text: yearText(year), major: true }); } return out; }
  const out = []; const gap = 7; const taken = [];
  const room = (x) => taken.every((other) => Math.abs(other - x) >= gap);
  const legible = (t, before, after) => Math.min(Math.abs(X(t) - X(before)), Math.abs(X(after) - X(t))) >= gap * 0.9;
  const tryAdd = (t, text, major, before, after) => { if (!(t >= F.a && t <= F.b)) return; const x = X(t); if (!room(x) || !legible(t, before, after)) return; taken.push(x); out.push({ t, text: typeof text === 'function' ? text() : text, major }); };
  const ages = [300000, 100000, 30000, 10000, 5000];
  ages.forEach((age, i) => tryAdd(PRESENT - age, () => `${grouped(age)} years ago`, true, PRESENT - (ages[i - 1] ?? age * 3), PRESENT - (ages[i + 1] ?? age / 3)));
  for (const step of [1000, 500, 100, 50, 10, 5, 1]) { const start = Math.floor(Math.max(F.a, PRESENT - 5000) / step) * step; for (let year = start; year <= Math.ceil(F.b) && out.length < 60; year += step) if (year !== 0) tryAdd(calendarTickAt(year, 0, 1, data.timeUnit), () => yearText(year), step >= 100, calendarTickAt(year - step, 0, 1, data.timeUnit), calendarTickAt(year + step, 0, 1, data.timeUnit)); }
  if (F.s < 12) for (const every of [6, 3, 1]) for (let year = Math.floor(F.a); year <= Math.ceil(F.b); year += 1) for (let month = 0; month < 12; month += every) {
    const t = calendarTickAt(year, month, 1, data.timeUnit); tryAdd(t, () => (month === 0 ? yearText(year) : F.s < 2 ? `${MONTHS[month]} ${yearText(year)}` : MONTHS[month]), month === 0, calendarTickAt(year, month - every, 1, data.timeUnit), calendarTickAt(year, month + every, 1, data.timeUnit));
  }
  if (F.s < 0.4) { const day = 1 / 365.2425; const start = dateOf(F.a); start.setUTCHours(0, 0, 0, 0); const day0 = start.getTime();
    for (const every of [7, 1]) for (let ms = day0; ms <= day0 + F.s * 365.2425 * 86400000 + 86400000; ms += 86400000) {
      const date = new Date(ms); if (every === 7 && date.getUTCDay() !== 1) continue;
      const t = calendarTimeOf(date, data.timeUnit); tryAdd(t, () => `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]}`, date.getUTCDate() === 1, t - every * day, t + every * day);
    } }
  return out.sort((a, b) => a.t - b.t);
}

// ---- scene --------------------------------------------------------------------------------------------------------------
const host = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.setSize(innerWidth, innerHeight); host.append(renderer.domElement);
const labels = new CSS2DRenderer(); labels.setSize(innerWidth, innerHeight);
Object.assign(labels.domElement.style, { position: 'fixed', inset: '0', pointerEvents: 'none' }); labels.domElement.classList.add('scene-labels'); host.append(labels.domElement);
const scene = new THREE.Scene(); scene.background = new THREE.Color('#050608'); scene.fog = new THREE.FogExp2('#050608', 0.0048);
const camera = new THREE.PerspectiveCamera(40, innerWidth / innerHeight, 0.1, 900);
camera.position.set(-LENGTH * 0.12, 96, zFront + 78);
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(-2, 0, 5); controls.enableDamping = true; controls.zoomToCursor = true; controls.autoRotate = opt.camera === 'spin'; controls.autoRotateSpeed = 0.3;
const HOME = { position: camera.position.clone(), target: controls.target.clone() };
const composer = new EffectComposer(renderer); composer.addPass(new RenderPass(scene, camera));
// The glare: full is the bloom the view always had; toned down keeps the light and drops most of the haze.
const GLARE = { full: [0.55, 0.42, 0.2], soft: [0.16, 0.3, 0.42] };
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), ...GLARE[opt.glare]); composer.addPass(bloom); composer.addPass(new OutputPass());
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); composer.setSize(innerWidth, innerHeight); labels.setSize(innerWidth, innerHeight); if (opt.camera === 'locked') { fitLocked(); placeLocked(true); } dirty = true; });
addEventListener('viewer-controls-change', () => { if (opt.camera === 'locked') { fitLocked(); placeLocked(true); } dirty = true; });
const grid = new THREE.GridHelper(LENGTH * 1.4, 56, '#1a2030', '#0e121a'); grid.position.y = -0.02; scene.add(grid);
// The processes and the tree live in one field; the terrain has its own, and the view shows one or the other.
const field = new THREE.Group(); scene.add(field);
const label = (className, text, position, center = [0.5, 0.5], parent = field) => {
  const element = document.createElement('div'); element.className = `label ${className}`; if (text !== null) element.textContent = text;
  const object = new CSS2DObject(element); object.position.copy(position); object.center.set(...center); parent.add(object); return object;
};
const additive = (hex, opacity = 1) => new THREE.LineBasicMaterial({ color: hex, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false });
const glow = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.25, 'rgba(255,255,255,0.55)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
// The lights and the short lines are drawn in a few batches (glow-batch.js), copied from what is shown every drawn frame.
const glowBatches = createGlowBatches(THREE, { map: glow }); scene.add(glowBatches.object);
const batched = (object) => glowBatches.add(object);
const spark = (hex, size) => { const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: hex, transparent: true, opacity: opt.glare === 'soft' ? 0.5 : 1, blending: THREE.AdditiveBlending, depthWrite: false })); sprite.scale.setScalar(size); return batched(sprite); };

// Growable buffers for what the panel adds and for the links the view redraws as it zooms: line segments, triangles and
// glowing points, refilled whenever the view changes.
class Lines {
  constructor(opacity = 1) { this.max = 0; this.geometry = new THREE.BufferGeometry(); this.object = new THREE.LineSegments(this.geometry, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false })); this.object.frustumCulled = false; field.add(this.object); this.grow(1024); }
  grow(n) { const pos = new Float32Array(n * 6); const col = new Float32Array(n * 8); if (this.pos) { pos.set(this.pos); col.set(this.col); } this.pos = pos; this.col = col; this.max = n; this.geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3)); this.geometry.setAttribute('color', new THREE.BufferAttribute(col, 4)); }
  begin() { this.n = 0; }
  add(x0, y0, z0, x1, y1, z1, c, a0, a1 = a0, c1 = c) { if (this.n >= this.max) this.grow(this.max * 2); const i = this.n * 6; const j = this.n * 8; this.pos[i] = x0; this.pos[i + 1] = y0; this.pos[i + 2] = z0; this.pos[i + 3] = x1; this.pos[i + 4] = y1; this.pos[i + 5] = z1;
    this.col[j] = c.r; this.col[j + 1] = c.g; this.col[j + 2] = c.b; this.col[j + 3] = a0; this.col[j + 4] = c1.r; this.col[j + 5] = c1.g; this.col[j + 6] = c1.b; this.col[j + 7] = a1; this.n += 1; }
  end() { this.geometry.setDrawRange(0, this.n * 2); this.geometry.attributes.position.needsUpdate = true; this.geometry.attributes.color.needsUpdate = true; }
}
class Tris {
  constructor(solid = false) { this.max = 0; this.geometry = new THREE.BufferGeometry(); this.object = new THREE.Mesh(this.geometry, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: solid ? THREE.NormalBlending : THREE.AdditiveBlending, depthWrite: false, depthTest: !solid, side: THREE.DoubleSide })); this.object.frustumCulled = false; if (solid) this.object.renderOrder = 5; field.add(this.object); this.grow(4096); }
  grow(n) { const pos = new Float32Array(n * 3); const col = new Float32Array(n * 4); if (this.pos) { pos.set(this.pos); col.set(this.col); } this.pos = pos; this.col = col; this.max = n; this.geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3)); this.geometry.setAttribute('color', new THREE.BufferAttribute(col, 4)); }
  begin() { this.n = 0; }
  vertex(x, y, zz, c, a) { if (this.n >= this.max) this.grow(this.max * 2); const i = this.n * 3; const j = this.n * 4; this.pos[i] = x; this.pos[i + 1] = y; this.pos[i + 2] = zz; this.col[j] = c.r; this.col[j + 1] = c.g; this.col[j + 2] = c.b; this.col[j + 3] = a; this.n += 1; }
  quad(x0, x1, yb0, yt0, yb1, yt1, zz, c, ab, at) { this.vertex(x0, yb0, zz, c, ab); this.vertex(x1, yb1, zz, c, ab); this.vertex(x0, yt0, zz, c, at); this.vertex(x0, yt0, zz, c, at); this.vertex(x1, yb1, zz, c, ab); this.vertex(x1, yt1, zz, c, at); }
  end() { this.geometry.setDrawRange(0, this.n); this.geometry.attributes.position.needsUpdate = true; this.geometry.attributes.color.needsUpdate = true; }
}
class Glows {
  constructor() {
    this.max = 0; this.geometry = new THREE.BufferGeometry();
    const material = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { map: { value: glow }, scale: { value: renderer.getPixelRatio() } },
      vertexShader: 'attribute float size; attribute vec4 tint; varying vec4 vTint; uniform float scale; void main() { vTint = tint; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_PointSize = size * scale; }',
      fragmentShader: 'uniform sampler2D map; varying vec4 vTint; void main() { float a = texture2D(map, gl_PointCoord).a; gl_FragColor = vec4(vTint.rgb, vTint.a * a); }' });
    this.object = new THREE.Points(this.geometry, material); this.object.frustumCulled = false; field.add(this.object); this.grow(1024);
  }
  grow(n) { const pos = new Float32Array(n * 3); const tint = new Float32Array(n * 4); const size = new Float32Array(n); if (this.pos) { pos.set(this.pos); tint.set(this.tint); size.set(this.size); } this.pos = pos; this.tint = tint; this.size = size; this.max = n;
    this.geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3)); this.geometry.setAttribute('tint', new THREE.BufferAttribute(tint, 4)); this.geometry.setAttribute('size', new THREE.BufferAttribute(size, 1)); }
  begin() { this.n = 0; }
  add(x, y, zz, c, a, px) { if (this.n >= this.max) this.grow(this.max * 2); const i = this.n; this.pos.set([x, y, zz], i * 3); this.tint.set([c.r, c.g, c.b, a], i * 4); this.size[i] = px; this.n += 1; }
  end() { this.geometry.setDrawRange(0, this.n); for (const name of ['position', 'tint', 'size']) this.geometry.attributes[name].needsUpdate = true; }
}

// ---- the tree the panel can add: every Event in its place, whose it is, at every depth ----------------------------------------
// The world's Events and each person's inner process; readings and a holder's understanding hang off their records instead.
const WORLDLY = new Set(['accepted_world', 'inner', 'unrooted', undefined]);
const treeEvents = data.events.filter((event) => Array.isArray(event.reach) && event.role !== 'reading' && WORLDLY.has(event.context));
const hasTree = treeEvents.length > 0 && Array.isArray(data.processes);
const byId = new Map(data.events.map((event) => [event.id, event]));
const treeById = new Map(treeEvents.map((event) => [event.id, event]));
const referents = new Map((data.referents ?? []).map((referent) => [referent.id, referent]));
// The colour the key gives: that of the owner's own curves. People without curves take, in their order, the colours no
// curves have and then those of curves that are no person's; with none left, that of their place among the people.
const hueOf = new Map(groups.map((group) => [group.id, group.hue])), heldBy = (hue, some) => some.some((group) => group.hue === hue), ofPeople = groups.filter((group) => principals.some(({ id }) => id === group.id));
const freeHues = [...HUES.filter((hue) => !heldBy(hue, groups)), ...HUES.filter((hue) => heldBy(hue, groups) && !heldBy(hue, ofPeople))];
principals.forEach(({ id }, i) => { if (!hueOf.has(id)) hueOf.set(id, freeHues.shift() ?? HUES[i % HUES.length]); });
const hueOfOwner = (owner) => hueOf.get(owner) ?? WORLD;
const groupKeyOf = (owner) => (principals.some((person) => person.id === owner) ? owner : 'world');
const DATEY = /\b(1\d{3}|20\d{2}|\d{3,6} (years|BC)|January|February|March|April|May|June|July|August|September|October|November|December|spring|summer|autumn|winter|night|evening|morning|week|Sunday|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|onward|Late|Early|Mid)\b/i;
function eventName(event) {
  if (event.role === 'world') return 'The world';
  if (event.role === 'life') { const who = [...referents.values()].find((referent) => referent.life === event.id); if (who?.person) return `${calledBy(who.name)}'s life`; }
  if (event.role === 'inner') { const who = principals.find((person) => person.id === event.owner); return who ? `${calledBy(who.name)}'s inner life` : 'An inner life'; }
  if (event.role === 'slow') return `${event.id.split('.').at(-1)}`;
  let text = String(event.label ?? event.id).replace(/\s+/g, ' ').trim();
  const head = text.match(/^([^:]{3,70}):\s+(.+)$/); if (head && DATEY.test(head[1])) text = head[2];
  text = text.replace(/\s*\((invented|real[^)]*|[^)]{0,40})\)/g, '');
  const lead = text.match(/^([^:]{8,}?):\s+(.+)$/); if (lead && lead[1].split(' ').length >= 3 && event.depth <= 2) text = lead[1];
  if (event.role === 'phase') text = `${String(event.phase ?? '').replace('_', ' ')}: ${text}`;
  return text.replace(/,? \d{4}\s?[-–]\s?\d{4}\.?$/, '').replace(/\.$/, '');
}
const nodes = [];
if (hasTree) for (const event of treeEvents) {
  event.name = eventName(event); event.children = treeEvents.filter((other) => other.parent === event.id).map((other) => other.id);
  const sub = event.role === 'slow' || event.role === 'phase';
  nodes.push({ kind: sub ? 'sub' : 'event', id: event.id, event, depth: event.depth, owner: event.owner, group: groupKeyOf(event.owner), t0: event.reach[0], t1: event.reach[1], trunk: event.depth <= 1, parent: event.parent });
}
const nodeById = new Map(nodes.map((node) => [node.id, node]));
const unopenedProcessIds = unopenedProcessEvents(data);
// Importance keeps to the Events one scale's audience ranks highest: its top level, then the top two, and so on. An Event
// any holder places within them stays. A Thing's life, an inner life, a slow process or phase and a reading are not Events
// a scale ranks, so the filter leaves them in place.
const importanceScales = data.importance?.scales ?? [];
const UNRANKED = new Set(['life', 'inner', 'slow', 'phase', 'reading']);
function unimportantEventIds() {
  const scale = importanceScales.find((item) => item.id === opt.importance); if (!scale) return null;
  const top = Math.min(opt.importanceTop, scale.levels.length);
  return new Set(data.events.filter((event) => !UNRANKED.has(event.role) && !event.reading
    && !(event.importance ?? []).some((judgment) => judgment.scale === scale.id && judgment.rank <= top)).map((event) => event.id));
}
// The Events the reader's filters hide: those below the importance kept, and those not about the referent shown. A
// reading stays with its row, which the referent filter keeps or hides on its own.
function hiddenEventIds() {
  const hidden = opt.importance ? unimportantEventIds() : null;
  if (!opt.about) return hidden;
  const out = new Set(hidden ?? []);
  for (const event of data.events) if (!event.reading && event.role !== 'reading' && !opt.about.events.has(event.id)) out.add(event.id);
  return out;
}
// A row's place in the tree: its process's depth (one below the Event it belongs to) and its home.
const processById = new Map((data.processes ?? []).map((process) => [process.id, process]));
for (const row of rows) {
  const process = processById.get(row.measure.processId ?? row.measure.id); row.home = row.measure.kind === 'typed-scalar' ? row.measure.home : row.measure.home ?? process?.home ?? null;
  const home = boundedMeasure(row.measure) ? treeById.get(row.home) : null;
  row.depth = (Number.isFinite(home?.depth) ? home.depth + 1 : row.measure.depth ?? process?.depth ?? 1) + (boundedMeasure(row.measure) ? row.measure.level ?? 0 : 0);
}
const MAX_DEPTH = hasTree ? Math.max(...nodes.map((node) => node.depth), ...rows.map((row) => row.depth)) : 0;
const processDetail = createProcessDetail(treeEvents, rows);
opt.depth = params.has('everything') ? MAX_DEPTH : Math.max(0, Math.min(MAX_DEPTH, opt.depth));
const lensList = (data.lenses ?? []).filter((lens) => lens.readings.length);
const ANSWER = ['#ffb057', '#58b4ff', '#5fd39a', '#c69bff', '#ff7aa8', '#e8e27a', '#7fe0e6']; const REMAINDER = '#4a4945';
for (const lens of lensList) {
  const keys = lens.answers?.map((answer) => answer.key) ?? (lens.id === 'fear-love' ? ['fear', 'love'] : [...new Set(lens.readings.flatMap((reading) => reading.answers.map((answer) => answer.key)).filter((key) => key !== 'remainder'))].sort());
  lens.palette = new Map(keys.map((key, i) => [key, ANSWER[i % ANSWER.length]]));
  if (lens.id === 'fear-love') { lens.palette.set('love', '#ffb057'); lens.palette.set('fear', '#58b4ff'); }
  lens.keyOf = (key) => (lens.palette.has(key) ? key : lens.id === 'fear-love' ? (/^love/.test(key) ? 'love' : /^fear/.test(key) ? 'fear' : 'remainder') : key);
  lens.colorOf = (key) => lens.palette.get(lens.keyOf(key)) ?? REMAINDER;
  // Each act once: a deeper reading (the kinds within one answer) is drawn inside that answer of its act.
  lens.acts = readingActs(lens.readings);
  // A share inside an answer keeps its answer's hue, a step darker for each kind; what the kinds leave open, darker still.
  const darkness = (share, i) => (!share.depth ? 0 : share.key === 'remainder' ? 0.62 : Math.min(0.55, i * 0.16));
  const baseOf = (share) => (!share.depth && share.key === 'remainder' ? REMAINDER : lens.palette.get(share.family) ?? REMAINDER);
  lens.shareCss = (share, i = 0) => { const dark = darkness(share, i); return dark ? `color-mix(in srgb, ${baseOf(share)} ${Math.round((1 - dark) * 100)}%, #0b0b0d)` : baseOf(share); };
  const tints = new Map();
  lens.shareTint = (share, i = 0) => {
    const dark = darkness(share, i); if (!dark) return color(baseOf(share));
    const key = `${baseOf(share)}|${dark}`; if (!tints.has(key)) tints.set(key, color(baseOf(share)).clone().lerp(color('#0b0b0d'), dark));
    return tints.get(key);
  };
}
if (params.has('lenses') || params.has('everything')) opt.lenses = new Set(params.has('everything') || params.get('lenses') === 'all' ? lensList.map((lens) => lens.id) : params.get('lenses').split(',').filter(Boolean));
const prose = (data.story?.units ?? []).filter((unit) => Number.isFinite(unit.t));
const numericCuts = data.numerics?.cuts ?? [];
const numericCutById = new Map(numericCuts.map((cut) => [cut.id, cut]));
const bornAt = (item) => { const made = madeAt(item?.born); return Number.isFinite(made) ? made : -Infinity; };

// ---- about one referent ------------------------------------------------------------------------------------------------
// A referent picked in search (a place, a person, any thing the model bounds) narrows the time view to what the model
// declares about it: the Events bound to it or to any referent it contains through its encapsulation Cuts, with the
// Events that contain those, and the processes it or its parts own. Nothing is read from a name or from a region's words.
const declaredMeaning = data.inspection?.model?.meaning_model ?? {};
const referentIds = new Set([...(data.referents ?? []), ...(declaredMeaning.referents ?? [])].map((referent) => referent.id));
const partsOfReferent = new Map(); const eventsOfReferent = new Map(); const processesOfReferent = new Map();
for (const cut of declaredMeaning.encapsulation_cuts ?? []) for (const child of cut.children ?? []) if (cut.parent_referent_id && child.referent_id) push(partsOfReferent, cut.parent_referent_id, child.referent_id);
for (const binding of declaredMeaning.event_referent_bindings ?? []) {
  if (!binding.referent_id) continue;
  const eventId = binding.target?.event_id ?? binding.event_id, processId = binding.target?.process_id;
  if (eventId) push(eventsOfReferent, binding.referent_id, eventId);
  if (processId) push(processesOfReferent, binding.referent_id, processId);
}
for (const event of data.events) for (const referent of new Set([event.owner, event.region, ...(event.participants ?? [])])) if (referentIds.has(referent)) push(eventsOfReferent, referent, event.id);
for (const process of data.processes ?? []) if (process.owner) push(processesOfReferent, process.owner, process.id);
const referentName = (id) => (data.referents ?? []).find((referent) => referent.id === id)?.name?.split(':')[0]
  ?? String((declaredMeaning.referents ?? []).find((referent) => referent.id === id)?.boundary ?? id).split(/[,:;]/u)[0];
function aboutSets(id) {
  const within = new Set(); const walk = (referent) => { if (within.has(referent)) return; within.add(referent); for (const part of partsOfReferent.get(referent) ?? []) walk(part); }; walk(id);
  const events = new Set(); const processes = new Set();
  for (const referent of within) { for (const eventId of eventsOfReferent.get(referent) ?? []) events.add(eventId); for (const processId of processesOfReferent.get(referent) ?? []) processes.add(processId); }
  const bound = new Set(events);
  // The Events containing them stay, so the tree they sit in still reads.
  const eventById = new Map(data.events.map((event) => [event.id, event]));
  for (const eventId of bound) { let at = eventById.get(eventId)?.parent; for (let hops = 0; at && !events.has(at) && hops < 64; hops += 1) { events.add(at); at = eventById.get(at)?.parent; } }
  return { id, name: referentName(id), within, bound, events, processes };
}
const rowProcess = (row) => row.measure?.processId ?? row.measure?.id;
// A row is about the referent when its process is, when the referent or a part owns it, or when it answers a Cut on one of its Events.
const aboutRow = (row, about) => about.processes.has(rowProcess(row)) || about.within.has(row.measure?.owner)
  || (row.measure?.kind === 'cut-answer' && about.events.has(row.measure.home));
// Terrain keeps its own landscape of every Event, as it does under the other filters, so the chip does not claim it there.
function showAboutChip() {
  const chip = document.getElementById('about-chip'); if (!chip) return;
  chip.hidden = !opt.about || opt.layout === 'terrain';
  if (!opt.about) return;
  document.getElementById('about-name').textContent = `Showing ${opt.about.name}`;
  chip.title = `Only what the model binds to ${opt.about.name} or its parts, and the processes they own. Click to show everything again.`;
  chip.setAttribute('aria-label', `Showing only ${opt.about.name}. Show everything again`);
}
function setAbout(id, { quiet = false } = {}) {
  opt.about = id && referentIds.has(id) ? aboutSets(id) : null;
  // Rows narrow only when some are about the referent: otherwise its Events stand against the whole model's processes.
  if (opt.about) opt.about.rowsNarrowed = rows.some((row) => aboutRow(row, opt.about));
  showAboutChip();
  if (quiet) return;
  computeLayout(); apply(); syncPanel(); syncURL(true); extrasDirty = true;
}
document.getElementById('about-chip')?.addEventListener('click', () => setAbout(null));
if (params.has('about')) setAbout(params.get('about'), { quiet: true });

// ---- layout: Together is the processes view's field; Layers stacks the tree level by level ----------------------------------
// Together keeps the rows where they always were; Events the panel adds get lanes in front of their group's rows. Layers are
// terraces: each level of the tree a floor, lower than the one above it and nearer the viewer, the processes at their level
// and the Events packed into lanes by time.
const LANE = 1.0; const LAMP = 3.2; const MIN_DUR = 0.02;
const blend = { now: opt.layout === 'layers' ? 1 : 0, to: opt.layout === 'layers' ? 1 : 0 };
const visibleNode = (node, layers) => {
  if (opt.unimportant?.has(node.id)) return false;
  // What kinds of record a view shows is its Show choice; detail and focus only choose among them, so opening detail
  // never turns the processes into the tree.
  const kindShown = node.kind === 'sub' ? opt.show.has('subsidiary') : (node.trunk && layers) || opt.show.has('events');
  // Collapsing preserves the whole, even when flat numerical curves are hidden.
  if (opt.detailProjection) return kindShown && opt.detailProjection.eventIds.has(node.id)
    && (opt.detailProjection.retainedEventIds.has(node.id) || !(opt.hideUnopened && unopenedProcessIds.has(node.id)));
  if (opt.hideFlat) return false;
  if (opt.hideUnopened && unopenedProcessIds.has(node.id)) return false;
  if (node.depth > opt.depth) return false;
  return kindShown;
};
// A row earns its place in the default view when it follows something through time: its values change, and its
// readings cover most of the stretch from the first to the last, as a series of periods does. A line that never changes,
// and a row of single moments (a scene's reading, days long across years), stay in the model and return with "Show
// every row". The stretch is the row's own, so a model reaching into deep time does not hide a life's series.
const CHANGE_COVER = 0.25;
function tracesChange(row) {
  const points = row.points ?? row.measure.points ?? [];
  if (points.length < 2 || points.every((point) => point.v === points[0].v)) return false;
  if (row.measure.kind !== 'cut-answer') return true;
  let covered = 0, reach = -Infinity, first = Infinity;
  for (const point of [...points].sort((a, b) => a.t - b.t)) {
    const end = Number.isFinite(point.end) ? point.end : point.t, from = Math.max(point.t, reach);
    if (end > from) covered += end - from;
    reach = Math.max(reach, end); first = Math.min(first, point.t);
  }
  return reach > first && covered >= CHANGE_COVER * (reach - first);
}
function eligibleRow(row) {
  if (!opt.show.has('processes')) return false;
  if (opt.about?.rowsNarrowed && !aboutRow(row, opt.about)) return false;
  if (opt.detailProjection && !opt.detailProjection.rowIds.has(row.measure.id)) return false;
  const points = row.points ?? row.measure.points;
  if (boundedMeasure(row.measure) && (!points || points.length < 2)) return false;
  return !(opt.hideFlat && points?.length && points.every((point) => point.v === points[0].v));
}
function visibleRow(row) {
  if (!eligibleRow(row)) return false;
  // The rows the model chose show whether or not they change; Show every row (rows=all) and Everything show the rest.
  if (opt.curation?.rows && opt.onlyChanging && !opt.rowsFallback) return opt.curation.row(row);
  if (opt.onlyChanging && !opt.rowsFallback && !tracesChange(row)) return false;
  return true;
}
function updateRowsFallback() {
  opt.rowsFallback = false;
  // Only relax row selection when it restores something at the active depth. Scope, explicit filters and replay
  // sample availability still apply; an empty branch or hidden flat rows are not missing process histories.
  const candidates = rows.filter((row) => eligibleRow(row)
    && (opt.layout !== 'layers' || opt.detailProjection || row.depth <= opt.depth));
  opt.rowsFallback = Boolean(opt.onlyChanging && candidates.length && !candidates.some(visibleRow));
}
const rowSpacing = (row) => row.measure.kind === 'cut-answer' ? CUT_ROW : ROW;
function pack(items) {
  const ends = [];
  for (const item of items.sort((a, b) => a.t0 - b.t0 || (b.t1 - b.t0) - (a.t1 - a.t0))) {
    let lane = ends.findIndex((end) => end <= item.t0); if (lane < 0) { lane = ends.length; ends.push(-Infinity); }
    ends[lane] = Math.max(item.t1, item.t0 + MIN_DUR); item.lane = lane;
  }
  return ends.length;
}
let floors = []; let layersBounds = null;
// Only presentation changes: each Event retains its identity, time and declared parent.
// Numeric rows are display leaves of their home Event in the nested Tree.
function computeNestedLayout() {
  const subjects = data.people.map((person) => ({ id: person.id, lifeEventId: person.life?.eventId ?? person.lifeEventId ?? referents.get(person.id)?.life }));
  const events = nodes.map((node) => ({ id: node.id, parent: node.parent, owner: node.owner, t0: node.t0, t1: node.t1 }));
  const together = nestedEventLayout({ events, subjects, visibleIds: nodes.filter((node) => node.inT).map((node) => node.id) });
  let rowPrefix = 'viewer-row:';
  while (events.some((event) => event.id.startsWith(rowPrefix))) rowPrefix += ':';
  const numericLeaves = rows.filter((row) => row.inL).map((row, index) => ({ id: `${rowPrefix}${index}`, parent: row.home, owner: row.group.id, t0: row.measure.points?.[0]?.t ?? 0, row }));
  const tree = nestedEventLayout({ events: [...events, ...numericLeaves], subjects, visibleIds: [...nodes.filter((node) => node.inL).map((node) => node.id), ...numericLeaves.map((leaf) => leaf.id)] });
  const spansFor = (layout, withRows) => {
    const ids = [...new Set([...groups.filter((group) => withRows && rows.some((row) => row.group === group && row.inT)).map((group) => group.id), ...layout.spans.keys()])];
    let z = 0; const spans = new Map();
    for (const id of ids) {
      const own = withRows ? rows.filter((row) => row.inT && row.group.id === id) : [];
      const rowWidth = own.reduce((width, row, index) => width + (index ? rowSpacing(own[index - 1]) : 0), 0);
      const lanes = layout.spans.get(id)?.lanes ?? 1;
      const width = Math.max(ROW, rowWidth, (lanes - 1) * ROW);
      spans.set(id, { z0: z, z1: z + width, lanes }); z += width + GAP;
    }
    const center = (z - GAP) / 2;
    for (const span of spans.values()) { span.z0 -= center; span.z1 -= center; }
    return spans;
  };
  const laneZ = (position, spans) => { const span = spans.get(position.group); return span.z0 + (span.lanes > 1 ? position.lane / (span.lanes - 1) : 0.5) * (span.z1 - span.z0); };
  const togetherSpans = spansFor(together, true);
  for (const [id, span] of togetherSpans) {
    const own = rows.filter((row) => row.inT && row.group.id === id); let z = span.z0;
    for (const row of own) { row.zT = z; row.yT = 0; z += rowSpacing(row); }
  }
  for (const node of nodes) {
    const position = together.positions.get(node.id);
    if (position) { node.zT = laneZ(position, togetherSpans); node.yT = -2.8 * (position.level + 1); }
  }
  const treeSpans = spansFor(tree, false);
  const levels = new Map();
  for (const node of nodes) { const position = tree.positions.get(node.id); if (position) { node.zL = laneZ(position, treeSpans); push(levels, position.level, node); } }
  for (const leaf of numericLeaves) { const position = tree.positions.get(leaf.id); leaf.row.zL = laneZ(position, treeSpans); push(levels, position.level, leaf.row); }
  floors = []; let y = 0;
  for (const [level, roles] of [...levels].sort(([a], [b]) => a - b)) {
    const amp = Math.max(0, ...roles.filter((item) => item.measure).map((row) => row.measure.kind === 'cut-answer' ? CUT_AMP : LAMP));
    if (floors.length) y -= 2.8 + amp;
    for (const item of roles) item.yL = y;
    const zs = roles.map((item) => item.zL);
    floors.push({ level, y, z0: Math.min(...zs) - 0.5, z1: Math.max(...zs) + 0.5, roles, amp });
  }
  layersBounds = floors.length ? { z0: Math.min(...floors.map((floor) => floor.z0)), z1: Math.max(...floors.map((floor) => floor.z1)), y0: y / 2, y1: -y / 2 } : null;
  for (const floor of floors) { floor.y -= y / 2; for (const item of floor.roles) item.yL = floor.y; }
  for (const node of nodes) node.displayGroup = tree.groupById.get(node.id) ?? together.groupById.get(node.id) ?? node.group;
}
function computeLayout() {
  opt.unimportant = opt.importance || opt.about ? hiddenEventIds() : null;
  opt.detailProjection = Number.isInteger(opt.detailLevel) ? processDetail.project({ scope: opt.processScope, level: opt.detailLevel }) : null;
  if (opt.detailProjection) { opt.detailLevel = opt.detailProjection.level; opt.processScope = opt.detailProjection.scope; }
  for (const node of nodes) { node.inT = visibleNode(node, false); node.inL = visibleNode(node, true); node.shown = node.inT || node.inL; }
  updateRowsFallback();
  for (const row of rows) row.inT = visibleRow(row);
  // Together: the rows as they always were, and beneath each group's curtains the Events and subsidiary processes of its
  // tree, one floor further down for each level, spread across the group's rows.
  let zz = 0; const spans = [];
  const togetherGroups = [...groups.filter((group) => rows.some((row) => row.group === group && row.inT) || nodes.some((node) => node.group === group.id && node.inT)), ...[...new Set(nodes.filter((node) => node.inT).map((node) => node.group))].filter((id) => !groups.some((group) => group.id === id)).map((id) => ({ id }))];
  // A wider gap where the characters' band meets the world's.
  let band = null;
  for (const group of togetherGroups) { if (band !== null && isCharacter(group) !== band) zz += GAP; band = isCharacter(group); const z0 = zz; const own = rows.filter((item) => item.group === group && item.inT); for (const row of own) { row.zT = zz; zz += rowSpacing(row); } if (!own.length) zz += ROW; spans.push({ group, z0, z1: Math.max(z0, zz - (own.length ? rowSpacing(own.at(-1)) : ROW)) }); zz += GAP - ROW; }
  const spanT = zz - GAP; for (const row of rows) row.zT -= spanT / 2;
  for (const { group, z0, z1 } of spans) {
    const mine = nodes.filter((node) => node.inT && node.group === group.id);
    for (const level of [...new Set(mine.map((node) => node.depth))].sort((a, b) => a - b)) {
      const here = mine.filter((node) => node.depth === level); const lanes = pack(here); const width = Math.max(ROW, z1 - z0);
      for (const node of here) { node.yT = -1.6 * Math.max(1, level); node.zT = z0 - spanT / 2 + (lanes > 1 ? (node.lane / (lanes - 1)) * width : width / 2); }
    }
  }
  // Layers: floors of the tree.
  floors = []; let y = 0; zz = 0;
  // A principal can own Events without owning any numeric trajectory rows.
  const layerGroupIds = [...new Set([...groups.map((group) => group.id), 'world', ...nodes.filter((node) => node.inL).map((node) => node.group)])];
  const layoutDepth = opt.detailProjection ? Math.max(0, ...nodes.filter((node) => node.inL).map((node) => node.depth), ...rows.filter(visibleRow).map((row) => row.depth)) : opt.depth;
  for (let level = 0; level <= layoutDepth; level += 1) {
    const here = [...nodes.filter((node) => node.inL && node.depth === level), ...rows.filter((row) => visibleRow(row) && row.depth === level)];
    if (!here.length) continue;
    const amp = Math.max(0, ...here.filter((item) => item.measure).map((row) => row.measure.kind === 'cut-answer' ? CUT_AMP : LAMP));
    if (floors.length) { y -= 2.6 + amp * 0.5; zz += 2.6 + amp * 0.55; }
    const z0 = zz;
    for (const groupId of layerGroupIds) {
      const mine = here.filter((item) => (item.measure ? item.group.id : item.group) === groupId); if (!mine.length) continue;
      for (const row of mine.filter((item) => item.measure)) { row.zL = zz + rowSpacing(row) * 0.55; row.yL = y; zz += rowSpacing(row) * 0.9; }
      const rest = mine.filter((item) => !item.measure); const lanes = pack(rest); for (const node of rest) { node.zL = zz + node.lane * LANE + LANE * 0.5; node.yL = y; }
      zz += lanes * LANE + 1.4;
    }
    floors.push({ level, y, z0, z1: zz, roles: here, amp });
  }
  // Rows or Events in one representation only fade where they stand in it.
  for (const row of rows) { if (row.zL === undefined || !(visibleRow(row) && row.depth <= layoutDepth)) { row.inL = false; row.zL = row.zT; row.yL = row.yT; } else row.inL = true; }
  const zs = floors.flatMap((floor) => [floor.z0, floor.z1]); const ys = floors.map((floor) => floor.y);
  layersBounds = floors.length ? { z0: Math.min(...zs), z1: Math.max(...zs), y0: Math.min(...ys), y1: Math.max(...ys) } : null;
  // Centre the floors on the field.
  if (layersBounds) { const dz = (layersBounds.z0 + layersBounds.z1) / 2; const dy = (layersBounds.y0 + layersBounds.y1) / 2 - 0;
    for (const row of rows) if (row.inL) { row.zL -= dz; row.yL -= dy; } for (const node of nodes) if (node.inL) { node.zL -= dz; node.yL -= dy; }
    for (const floor of floors) { floor.z0 -= dz; floor.z1 -= dz; floor.y -= dy; }
    layersBounds = { z0: layersBounds.z0 - dz, z1: layersBounds.z1 - dz, y0: layersBounds.y0 - dy, y1: layersBounds.y1 - dy };
  }
  if (opt.eventLayout === 'nested') computeNestedLayout();
  // An Event in one representation only comes and goes where it stands in that one.
  for (const node of nodes) { if (node.inL && !node.inT) { node.yT = node.yL; node.zT = node.zL; } if (node.inT && !node.inL) { node.yL = node.yT; node.zL = node.zT; } }
  if (opt.camera === 'locked') fitLocked();
  dirty = true; relayout = true;
}
// Where a row or node stands now: blended between Together and Layers.
const rowAt = (row) => { const m = smooth(blend.now); return { y: row.yT + ((row.yL ?? row.yT) - row.yT) * m, z: row.zT + ((row.zL ?? row.zT) - row.zT) * m }; };
const presence = (item) => { const m = smooth(blend.now); return (1 - m) * (item.inT === false ? 0 : 1) + m * (item.inL ? 1 : 0); };
const visibleAmplitude = () => rows.some((row) => row.measure.kind === 'cut-answer' && presence(row) > 0.5) ? CUT_AMP : AMP;
const frontOf = (rowsOf) => rowsOf.reduce((a, b) => (rowAt(b).z > rowAt(a).z ? b : a));

// ---- the processes: curtains of light, each on its own scale ------------------------------------------------------------------
// The index pattern is the same for every curtain. Only allocate the sample buffers
// once a curve is actually shown. A saved view may use very few of the model's rows.
const curtainIndex = new Uint16Array((NX - 1) * 6);
for (let i = 1; i < NX; i += 1) {
  const a = (i - 1) * 2;
  curtainIndex.set([a, a + 1, a + 2, a + 2, a + 1, a + 3], (i - 1) * 6);
}
function prepareCurtain(row) {
  const wall = row.wall.geometry, line = row.crest.geometry;
  const c = new THREE.Color(row.measure.remainder ? '#77756f' : row.group.hue);
  const colors = new Float32Array(NX * 8);
  const pair = [c.r, c.g, c.b, 0, c.r, c.g, c.b, row.topAlpha];
  for (let i = 0; i < NX; i += 1) colors.set(pair, i * 8);
  wall.setAttribute('position', new THREE.BufferAttribute(new Float32Array(NX * 6), 3));
  wall.setAttribute('color', new THREE.BufferAttribute(colors, 4));
  wall.setIndex(new THREE.BufferAttribute(curtainIndex, 1));
  line.setAttribute('position', new THREE.BufferAttribute(new Float32Array(NX * 3), 3));
  line.setAttribute('color', new THREE.BufferAttribute(new Float32Array(NX * 3), 3));
  row.sampleT = new Float64Array(NX);
}

for (const row of rows) {
  const open = Boolean(row.measure.remainder); const c = new THREE.Color(open ? '#77756f' : row.group.hue);
  // A curtain lies in its row's plane. Draw it in a single pass, with a fainter wall for a remainder.
  row.wall = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true }));
  row.crest = new THREE.Line(new THREE.BufferGeometry(), additive(c.lerp(new THREE.Color('#ffffff'), 0.35), 1)); row.crest.material.vertexColors = true;
  row.topAlpha = open ? 0.08 : 0.3;
  row.wall.frustumCulled = false; row.crest.frustumCulled = false;
  row.wall.visible = row.crest.visible = false;
  field.add(row.wall, row.crest);
  const name = label('row', clip(NAMES[row.measure.id] ?? row.measure.id.split('.').slice(-1)[0].replace(/_/g, ' '), 64), new THREE.Vector3(-LENGTH / 2 - 1.2, 0.8, row.z), [1, 0.5]);
  name.element.title = [open ? 'remainder: the share of each reading that its answers leave open' : NAMES[row.measure.id], row.measure.question, row.measure.role, row.measure.support].filter(Boolean).join('\n\n');
  name.element.style.color = open ? 'var(--muted)' : `color-mix(in srgb, ${row.group.hue} 45%, #ffffff)`;
  if (boundedMeasure(row.measure)) Object.assign(name.element.style, { maxWidth: 'min(150px, 25vw)', overflow: 'hidden', textOverflow: 'ellipsis' });
  row.name = name; row.value = label('value', '', new THREE.Vector3(LENGTH / 2 + 1.2, 0.8, row.z), [0, 0.5]);
  // One caption per series; syncSeriesCaptions places it above the first answer actually shown.
  if (row.measure.series?.first) {
    const within = row.measure.parentAnswer && !/^within\b/iu.test(row.measure.question) ? `Within ${row.measure.parentAnswer.replace(/_/g, ' ')}: ` : '';
    row.caption = label('series', clip(`${within}${row.measure.question}`, 96), new THREE.Vector3(-LENGTH / 2 - 1.2, 0.8, row.z), [1, 1]);
    row.caption.element.title = `${row.measure.question}\n\nUnit: ${row.measure.unit}`;
  }
}
function syncSeriesCaptions() {
  const firstShown = new Map();
  for (const row of rows) if (row.name.visible && row.measure.series && !firstShown.has(row.measure.series.key)) firstShown.set(row.measure.series.key, row);
  for (const row of rows) if (row.caption) {
    const shown = firstShown.get(row.measure.series.key);
    row.caption.visible = Boolean(shown);
    if (shown) row.caption.position.copy(shown.name.position);
  }
}
// The sample times for a row of states: a pair at each change in the window (the old state just before it, the new
// one at it), at most a third of the samples, and the rest spread evenly across the screen.
function stateSampleTimes(row, d0, d1, x0, x1) {
  const points = row.points ?? row.measure.points;
  // Each change and how long the new state lasts. A long state shows between the even samples anyway; a brief one needs
  // its own pair of vertices, so when there are more changes than pairs, the briefest keep theirs, wherever they fall,
  // and the row says how many it could not draw exactly. A state lasts until the next different state: reading the same
  // state again does not end it.
  const nextChange = new Array(points.length).fill(d1);
  for (let k = points.length - 2, at = d1; k >= 0; k -= 1) { if (points[k + 1].v !== points[k].v) at = points[k + 1].t; nextChange[k] = at; }
  const changes = []; for (let k = 1; k < points.length; k += 1) if (points[k].v !== points[k - 1].v && points[k].t > d0 && points[k].t <= d1) changes.push({ t: points[k].t, lasts: nextChange[k] - points[k].t });
  const budget = Math.floor(NX / 3);
  const kept = (changes.length > budget ? [...changes].sort((a, b) => a.lasts - b.lasts || a.t - b.t).slice(0, budget) : changes).map((change) => change.t);
  row.omittedChanges = changes.length - kept.length;
  const even = NX - 2 * kept.length; const tiny = (d1 - d0) * 1e-7;
  const times = [];
  for (let i = 0; i < even; i += 1) { const x = x0 + ((x1 - x0) * i) / Math.max(1, even - 1); times.push(F.w ? timeAtX(x) : d0 + ((d1 - d0) * i) / Math.max(1, even - 1)); }
  for (const t of kept) times.push(Math.max(d0, t - tiny), t);
  return times.sort((a, b) => a - b);
}
// Lay a curtain over the window: samples evenly across the screen, over the years the curtain spans.
function layRow(row) {
  const p = rowAt(row); const vis = presence(row) * (opt.show.has('processes') ? 1 : 0);
  const d0 = Math.max(F.a, row.domain[0]); const d1 = Math.min(F.b, row.domain[1]);
  const shown = vis > 0.01 && d1 > d0; row.wall.visible = shown; row.crest.visible = shown;
  row.name.visible = vis > 0.5; row.value.visible = vis > 0.5;
  row.name.position.set(-LENGTH / 2 - 1.2, p.y + 0.8, p.z); row.value.position.set(LENGTH / 2 + 1.2, p.y + 0.8, p.z);
  row.wall.material.opacity = vis; row.crest.material.opacity = vis;
  if (!shown) return;
  if (!row.sampleT) prepareCurtain(row);
  const x0 = X(d0); const x1 = X(d1); const amp = row.measure.kind === 'cut-answer' ? 1 : 1 - smooth(blend.now) * (1 - LAMP / AMP);
  const positions = row.wall.geometry.attributes.position.array; const crest = row.crest.geometry.attributes.position.array;
  const wallColors = row.wall.geometry.attributes.color.array; const crestColors = row.crest.geometry.attributes.color.array;
  const reading = row.measure.kind === 'cut-answer'; const scale = (row.range[1] - row.range[0]) || 1;
  const heights = new Float64Array(NX); const present = new Uint8Array(NX); const xs = new Float64Array(NX);
  // A row of states is drawn as exact steps: a pair of vertices at each change (the old state just before it, the new
  // one at it), so a change is vertical and a brief state stays visible; the remaining vertices are spread evenly.
  const stepTimes = row.measure.states ? stateSampleTimes(row, d0, d1, x0, x1) : null;
  for (let i = 0; i < NX; i += 1) {
    const x = stepTimes ? X(stepTimes[i]) : x0 + ((x1 - x0) * i) / (NX - 1); const t = stepTimes ? stepTimes[i] : F.w ? timeAtX(x) : d0 + ((d1 - d0) * i) / (NX - 1);
    const hit = reading ? readingShown(row, t) : null; const v = reading ? hit?.value ?? null : rowValue(row, t);
    heights[i] = v === null ? 0 : ((v - row.range[0]) / scale) * (reading ? CUT_AMP : AMP) * amp * row.rise; present[i] = v === null ? 0 : 1;
    row.sampleT[i] = t; xs[i] = x;
    crestColors.fill(v === null ? 0 : hit?.derived ? 0.4 : 1, i * 3, i * 3 + 3); wallColors[i * 8 + 7] = row.topAlpha * (hit?.derived ? 0.4 : 1);
  }
  // The Smooth slider blends steps within each recorded stretch; gaps stay empty.
  row.drawnH = opt.smoothing > 0 && !row.measure.states ? smoothWithinStretches(heights, present, Math.round(opt.smoothing * NX * 0.05)) : heights;
  for (let i = 0; i < NX; i += 1) {
    const h = row.drawnH[i]; positions.set([xs[i], p.y, p.z, xs[i], p.y + h, p.z], i * 6); crest.set([xs[i], p.y + h + 0.02, p.z], i * 3);
  }
  row.wall.geometry.attributes.position.needsUpdate = true; row.crest.geometry.attributes.position.needsUpdate = true;
  row.wall.geometry.attributes.color.needsUpdate = true; row.crest.geometry.attributes.color.needsUpdate = true;
  row.wall.geometry.computeBoundingSphere(); row.crest.geometry.computeBoundingSphere();
}
// The height of a row's curtain at a time, as drawn now.
// With smoothing on, marks sit on the curve as drawn.
const heightAt = (row, t) => (opt.smoothing > 0 && row.drawnH && row.sampleT ? drawnHeightAt(row, t) : row.height(t) * (row.measure.kind === 'cut-answer' ? 1 : 1 - smooth(blend.now) * (1 - LAMP / AMP)) * row.rise);
function drawnHeightAt(row, t) {
  const n = row.sampleT.length; let lo = 0; let hi = n - 1;
  if (t <= row.sampleT[0]) return row.drawnH[0]; if (t >= row.sampleT[n - 1]) return row.drawnH[n - 1];
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (row.sampleT[mid] <= t) lo = mid; else hi = mid; }
  const f = (t - row.sampleT[lo]) / ((row.sampleT[hi] - row.sampleT[lo]) || 1); return row.drawnH[lo] + (row.drawnH[hi] - row.drawnH[lo]) * f;
}
const groupLabels = [];
const labelGroups = [...groups, ...data.people.filter((person) => !groups.some((group) => group.id === person.id)).map((person) => ({ id: person.id, label: person.name, hue: hueOfOwner(person.id), rows: [] }))];
if (!labelGroups.some((group) => group.id === 'world')) labelGroups.push({ id: 'world', label: 'The world', hue: WORLD, rows: [] });
for (const group of labelGroups) {
  const object = label('group', group.label, new THREE.Vector3(-LENGTH / 2 - 1.2, 0.3, 0), [1, 0.5]); object.element.style.color = group.hue; groupLabels.push({ group, object });
  if (group.rows.some((row) => row.kind === 'cut-answer')) { Object.assign(object.element.style, { maxWidth: 'min(180px, 28vw)', overflow: 'hidden', textOverflow: 'ellipsis' }); object.element.title = group.label; }
}
// Big names (character-names.js): with many processes the small group labels are lost, so each group's name also stands
// large behind its own rows. A name is drawn far behind the model along the line from the camera to its group, at the
// size it would have there, so it reads as standing among the rows while every curve, card and gem lies over it.
const bigNames = new Map(); let bigNamesNow = false;
// The last frame's step in seconds, for fades that should take the same time in a recording as on screen.
let frameDt = 1 / 60;
const NAME_PIXELS = 256; const towardName = new THREE.Vector3(); const nameCentre = new THREE.Vector3(); const nameOnScreen = new THREE.Vector3();
function bigNameFor(group) {
  let entry = bigNames.get(group.id); if (entry) return entry;
  const font = `700 ${Math.round(NAME_PIXELS * 0.72)}px system-ui, -apple-system, "Segoe UI", sans-serif`;
  const canvas = document.createElement('canvas'); const context = canvas.getContext('2d'); context.font = font;
  const pad = NAME_PIXELS * 0.3; canvas.width = Math.ceil(context.measureText(group.label).width + pad * 2); canvas.height = NAME_PIXELS;
  context.font = font; context.textAlign = 'center'; context.textBaseline = 'middle';
  context.shadowColor = group.hue; context.shadowBlur = NAME_PIXELS * 0.12;
  context.fillStyle = new THREE.Color(group.hue).lerp(new THREE.Color('#ffffff'), 0.3).getStyle(); context.fillText(group.label, canvas.width / 2, NAME_PIXELS * 0.53);
  const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace; texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: texture, transparent: true, opacity: 0, depthWrite: false, fog: false }));
  mesh.renderOrder = -1; mesh.frustumCulled = false; mesh.visible = false;
  entry = { group, mesh, aspect: canvas.width / canvas.height, place: null, height: 0, base: 0, fade: 1, box: null, distance: Infinity };
  mesh.onBeforeRender = (_renderer, _scene, view) => {
    if (!entry.place) return;
    nameCentre.set(entry.place.x, entry.height * 0.5 + 0.4, entry.place.z);
    const distance = view.position.distanceTo(nameCentre); if (!(distance > 0)) return;
    const height = screenHeight(entry.height, { distance, fov: view.fov, pixels: innerHeight });
    const far = Math.max(distance, view.far * 0.9); towardName.subVectors(nameCentre, view.position).normalize();
    mesh.position.copy(view.position).addScaledVector(towardName, far); mesh.quaternion.copy(view.quaternion);
    mesh.scale.set(height * entry.aspect * (far / distance), height * (far / distance), 1); mesh.updateMatrixWorld();
    // A name that stands behind a nearer one, where they overlap on screen, fades so the nearer one reads.
    nameOnScreen.copy(nameCentre).project(view);
    const tall = height * innerHeight / (2 * distance * Math.tan((view.fov * Math.PI) / 360)), wide = tall * entry.aspect;
    const x = (nameOnScreen.x + 1) / 2 * innerWidth, y = (1 - nameOnScreen.y) / 2 * innerHeight;
    entry.box = nameOnScreen.z < 1 ? { x0: x - wide / 2, x1: x + wide / 2, y0: y - tall / 2, y1: y + tall / 2 } : null; entry.distance = distance;
    let target = 1;
    if (entry.box) for (const other of bigNames.values()) {
      if (other === entry || !other.mesh.visible || !other.box || other.distance >= distance) continue;
      const across = Math.min(entry.box.x1, other.box.x1) - Math.max(entry.box.x0, other.box.x0), down = Math.min(entry.box.y1, other.box.y1) - Math.max(entry.box.y0, other.box.y0);
      if (across > 0 && down > 0 && across * down > 0.25 * wide * tall) { target = 0.15; break; }
    }
    entry.fade += (target - entry.fade) * Math.min(1, frameDt * 5); mesh.material.opacity = entry.base * entry.fade;
  };
  scene.add(mesh); bigNames.set(group.id, entry); return entry;
}
// The time axis along the front: labels and faint lines across the field, from a pool.
const tickPool = [];
for (let i = 0; i < 48; i += 1) {
  const object = label('year', '', new THREE.Vector3(0, 0, 0)); const lineGeometry = new THREE.BufferGeometry(); lineGeometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
  const line = batched(new THREE.Line(lineGeometry, additive('#2a3246', 0.8))); line.frustumCulled = false; scene.add(line); tickPool.push({ object, line });
}

// Events that move processes: a thread through the crests they touch, at the moment they begin.
const threads = []; const eventSparks = [];
for (const event of data.events) {
  const touched = rowIndex.touched(event.processIds ?? []);
  if (!touched.length || !Number.isFinite(event.start)) continue;
  const group = new THREE.Group(); group.userData = { t: event.start, event, touched, lines: [], sparks: [] };
  const about = touched.map((item) => NAMES[item.measure.id] ?? item.measure.id);
  for (const row of touched) {
    const stem = batched(new THREE.Line(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3)), additive('#ffffff', 0.35))); stem.frustumCulled = false; group.add(stem); group.userData.lines.push(stem);
    const s = spark('#ffffff', 1.5); s.userData.hover = { kind: 'Event', title: event.label, text: event.description, about,
      valueRows: touched, valueTime: event.start }; group.add(s); eventSparks.push(s); group.userData.sparks.push(s);
  }
  if (touched.length > 1) { const link = batched(new THREE.Line(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(touched.length * 3), 3)), additive('#fff3d6', 0.9))); link.frustumCulled = false; group.add(link); group.userData.link = link; }
  field.add(group); threads.push(group);
  if (touched.length >= 2) { const tag = label('event', clip(event.label, 70), new THREE.Vector3(0, 0, 0), [0.5, 1], group); tag.userData = { t: event.start, weight: touched.length }; group.userData.tag = tag; }
}
// A thread's stems, sparks and link at the time it is drawn (its start, or the window's edge a little after it).
function layThread(group) {
  const t = Math.max(group.userData.t, F.a); group.position.x = X(t); group.userData.tDrawn = t;
  const available = (row) => presence(row) > 0.5 && rowValue(row, group.userData.t) !== null && rowValue(row, t) !== null;
  const ordered = group.userData.touched.filter(available).sort((a, b) => rowAt(a).z - rowAt(b).z); const tops = [];
  group.userData.touched.forEach((row, i) => {
    const p = rowAt(row); const top = new THREE.Vector3(0, p.y + heightAt(row, t) + 0.05, p.z);
    const stem = group.userData.lines[i].geometry.attributes.position; stem.array.set([0, p.y, p.z, top.x, top.y, top.z]); stem.needsUpdate = true; group.userData.lines[i].geometry.computeBoundingSphere();
    group.userData.sparks[i].position.copy(top);
    group.userData.lines[i].visible = group.userData.sparks[i].visible = available(row);
  });
  for (const row of ordered) { const p = rowAt(row); tops.push(new THREE.Vector3(0, p.y + heightAt(row, t) + 0.05, p.z)); }
  if (group.userData.link) { const attr = group.userData.link.geometry.attributes.position; tops.forEach((top, i) => attr.array.set([top.x, top.y, top.z], i * 3)); attr.needsUpdate = true; group.userData.link.geometry.setDrawRange(0, tops.length); group.userData.link.visible = tops.length > 1; group.userData.link.geometry.computeBoundingSphere(); }
  if (group.userData.tag && tops.length) { const high = tops.reduce((a, b) => (b.y > a.y ? b : a)); group.userData.tag.position.set(0, high.y + 1.3, high.z); group.userData.tag.userData.t = t; }
}

// Decisions the model drew, and the love-or-fear split behind the acts, on each person's front row.
const decisions = []; const lenses = [];
const fearLove = lensList.find((lens) => lens.id === 'fear-love') ?? null;
const ownRows = rowIndex.owned;
principals.forEach((person) => {
  const own = ownRows(person);
  const hue = hueOfOwner(person.id);
  for (const decision of person.decisions) {
    if (!Number.isFinite(decision.t)) continue;
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.55), new THREE.MeshBasicMaterial({ color: decision.drawn ? '#ffffff' : hue }));
    gem.userData = { t: decision.t, eventId: decision.eventId, own, lift: 2.2, decision, person }; field.add(gem); decisions.push(gem);
    const answers = (decision.answers ?? []).slice(0, 6).map((answer) => `${Math.round(answer.weight * 100)}% ${answer.key.replace(/[_.-]+/g, ' ')}${decision.drawn?.realized === answer.key ? ' (drawn)' : ''}`).join(' · ');
    gem.userData.hover = { kind: `A decision · ${person.name}${decision.drawn ? ' · drawn by the model' : ''}`, title: decision.question ?? decision.label ?? 'A decision', text: answers, about: [timeText(decision.t, 2)] };
    const halo = spark(hue, 3.2); gem.add(halo); halo.position.set(0, 0, 0);
  }
  // Without the built-in lens's readings (an older snapshot), the Cuts that asked it in their own words.
  if (!fearLove) for (const series of person.series.filter((item) => /love or (of )?fear/i.test(item.question))) {
    const point = series.points[0]; if (!point || !Number.isFinite(point.t)) continue;
    const shared = lenses.find((lens) => lens.userData.cutId === point.cutId); if (shared) { shared.userData.names.push(person.name.split(' ')[0]); shared.element.querySelector('.act').textContent = `${shared.userData.names.join(' and ')}: ${shared.userData.act}`; continue; }
    const share = (pattern) => point.answers.filter((answer) => pattern.test(answer.key)).reduce((sum, answer) => sum + answer.weight, 0);
    const love = share(/^love/); const fear = share(/^fear/); const rest = Math.max(0, 1 - love - fear);
    const act = (series.question.match(/^Is (.+?) an act of/i)?.[1] ?? series.question).replace(/^(\w)/, (c) => c.toUpperCase());
    const element = document.createElement('div'); element.className = 'label lens-host';
    element.innerHTML = `<div class="lens"><div class="act"></div><div class="split"><i class="love" style="width:${love * 100}%"></i><i class="fear" style="width:${fear * 100}%"></i><i class="rest" style="width:${rest * 100}%"></i></div><div class="words"><span><b>love</b> ${Math.round(love * 100)}%</span><span><b>fear</b> ${Math.round(fear * 100)}%</span></div></div>`;
    element.querySelector('.act').textContent = `${person.name.split(' ')[0]}: ${act}`;
    // A weight is never shown alone: the question, the unit, every answer with the remainder, the moment and whose it is.
    const at = data.events.find((event) => event.id === point.eventId);
    element.title = [series.question, series.unit, ...point.answers.map((answer) => `${answer.key.replace(/_/g, ' ')}: ${Math.round(answer.weight * 100)}%`),
      at ? `At: ${at.label}` : null, `Whose: ${holderText({ holder: null })}`].filter(Boolean).join('\n');
    const object = new CSS2DObject(element); object.center.set(0.5, 1); object.userData = { t: point.t, eventId: point.eventId, cutId: point.cutId, act, names: [person.name.split(' ')[0]], own, lift: 4.2, born: point.born }; field.add(object); lenses.push(object);
    element.addEventListener('click', () => { if (pinnedTarget === element && !details.hidden) { hideDetails(); return; } const [question, unit, ...rest] = element.title.split('\n'); showDetails([tipLine('k', 'Love or fear'), tipLine('v', element.querySelector('.act').textContent), element.querySelector('.split').cloneNode(true), tipLine('m', question), ...rest.map((line) => tipLine('a', line)), tipLine('a', unit)], element); });
  }
});
// With them, every act the lens read, once, over the person whose act it is (the record's subject, else whose life holds
// it). A deeper reading divides the love or the fear it reads within into kinds, each a step darker in that hue; a
// deeper share is of that answer only.
function actCard(act) {
  if (!Number.isFinite(act.t)) return;
  const event = byId.get(act.eventId);
  const person = data.people.find((item) => item.id === act.subject) ?? data.people.find((item) => item.id === event?.owner) ?? null;
  const name = person ? person.name.split(' ')[0] : null;
  const shares = actShares(act, fearLove.keyOf);
  const total = (family) => shares.filter((share) => share.family === family).reduce((sum, share) => sum + share.weight, 0);
  const text = act.older ? act.question.match(/^Is (.+?) an act of/i)?.[1] ?? act.question : clip(event?.label ?? act.eventId, 72);
  const actText = text.replace(/^(\w)/, (c) => c.toUpperCase());
  const element = document.createElement('div'); element.className = 'label lens-host';
  element.innerHTML = '<div class="lens"><div class="act"></div><div class="split"></div><div class="words"></div></div>';
  element.querySelector('.act').textContent = name ? `${name}: ${actText}` : actText;
  const rank = (share) => (share.family === 'love' ? 0 : share.family === 'fear' ? 1 : 2); const steps = new Map();
  for (const share of [...shares].sort((a, b) => rank(a) - rank(b))) {
    const kind = share.depth > 0 && share.key !== 'remainder'; const i = kind ? steps.get(share.family) ?? 0 : 0; if (kind) steps.set(share.family, i + 1);
    const part = document.createElement('i'); part.style.width = `${share.weight * 100}%`; part.style.background = fearLove.shareCss(share, i); element.querySelector('.split').append(part);
  }
  for (const family of ['love', 'fear']) { const item = document.createElement('span'); const b = document.createElement('b'); b.textContent = family; item.append(b, ` ${Math.round(total(family) * 100)}%`); element.querySelector('.words').append(item); }
  const percent = (weight) => `${Math.round(weight * 100)}%`, named = (key) => key.replace(/_/g, ' ');
  // What each deeper reading found within the answer it divides, as shares of that answer.
  const deeper = act.within.map((item) => {
    const kinds = [...item.answers].filter((answer) => answer.key !== 'remainder' && answer.weight > 0).sort((a, b) => b.weight - a.weight);
    return { item, line: `Of the ${named(item.conditioning.answerKey)}: ${kinds.slice(0, 2).map((answer) => `${named(answer.key)} ${percent(answer.weight)}`).join(', ')}` };
  });
  if (deeper.length) { const kinds = document.createElement('div'); kinds.className = 'kinds'; kinds.textContent = deeper.map((entry) => entry.line).join(' · '); element.querySelector('.lens').append(kinds); }
  // A weight is never shown alone: the question, the unit, every answer with the remainder, the moment and whose it is.
  element.title = [act.question, act.unit, ...act.answers.map((answer) => `${named(answer.key)}: ${percent(answer.weight)}`),
    ...deeper.flatMap(({ item }) => [`Within the ${named(item.conditioning.answerKey)}: ${item.question}`, ...item.answers.map((answer) => `  ${named(answer.key)}: ${percent(answer.weight)} of the ${named(item.conditioning.answerKey)}`)]),
    event ? `At: ${event.label}` : null, `Whose: ${holderText(act, data.people)}`].filter(Boolean).join('\n');
  const object = new CSS2DObject(element); object.center.set(0.5, 1);
  object.userData = { t: act.t, eventId: act.eventId, cutId: act.cutId, act: actText, names: name ? [name] : [], own: person ? ownRows(person) : [], lift: 4.2, born: act.born };
  field.add(object); lenses.push(object);
  element.addEventListener('click', () => { if (pinnedTarget === element && !details.hidden) { hideDetails(); return; } const body = document.createElement('div'); appendLensInspection(body, { lens: fearLove, reading: act }); showDetails([tipLine('k', 'Love or fear'), tipLine('v', element.querySelector('.act').textContent), element.querySelector('.split').cloneNode(true), body], element); });
}
if (fearLove) for (const act of fearLove.acts) actCard(act);
function layOnFront(item) {
  const { lift, t, eventId } = item.userData; const own = item.userData.own.filter((row) => presence(row) > 0.5 && rowValue(row, t) !== null);
  if (!own.length) { const p = anchor(eventId, t); item.userData.placed = Boolean(p); if (p) item.position.set(p.x, p.y + lift, p.z + 0.8); return; }
  const front = frontOf(own); const p = rowAt(front); item.userData.placed = presence(front) > 0.5;
  const top = Math.max(...own.map((row) => heightAt(row, t)));
  item.position.set(xOf(t), p.y + top + lift, p.z + 0.8);
  // In the tree a decision or a love-or-fear card stands over the Event it decides or reads, on that Event's floor, as it
  // does when its person has no curves, rather than over the person's front curve.
  const m = smooth(blend.now), at = m > 0.001 && eventId ? anchor(eventId, t) : null;
  if (at?.node) { item.position.lerp(new THREE.Vector3(at.x, at.y + lift, at.z + 0.8), m); item.userData.placed = true; }
}

// The agent's thoughts: every note in the story graph (thoughts, author records, draws, world stages, references) and the
// prose passages. Keep the original band and its links as the default; nearby and overhead are alternate display
// arrangements of the same records. Their general-note positions are display slots, never additional Event dates.
const tip = document.getElementById('tip');
const NOTE = { root: ['Document', '#ffe6ae', 6], thought: ['Thought', '#8dbdff', 0], author: ['Author record', '#ffd49a', 1], draw: ['Draw', '#ffffff', 2], world: ['World stage', '#b9aefc', 3], reference: ['Model reference', '#8fe3c9', 4], director: ['Director', '#ffb3c7', 2], review: ['Review', '#ffe08a', 1], passage: ['Prose', '#ffd697', 5] };
const hoverable = []; const notes = []; const mind = new THREE.Group(); mind.visible = opt.show.has('notes'); field.add(mind);
const mindLines = new Lines(); const noteLinks = new Lines(); field.remove(mindLines.object, noteLinks.object); mind.add(mindLines.object, noteLinks.object);
const graphNodes = data.graph.nodes;
// A series reading is drawn as a point of its row, not as an Event of its own, so a link or a note about a reading ends
// on that row at the reading's time. A series that opens an answer of another shares its Events; the end is on the
// undivided series where there is one.
const readingEnds = new Map();
for (const measure of [...nativeMeasures].sort((a, b) => (a.level ?? 0) - (b.level ?? 0))) if (measure.series?.first) for (const point of measure.points ?? []) if (point.eventId && !byId.has(point.eventId) && !readingEnds.has(point.eventId))
  readingEnds.set(point.eventId, { id: point.eventId, start: point.t, end: point.end, born: point.born, get label() { return `${measure.group?.label ?? ''} · ${measure.question}`; }, reading: measure });
const linkEnd = (id) => byId.get(id) ?? readingEnds.get(id);
const neighbours = new Map(); const moments = new Map(); const noteScopeEvents = new Map(), anchorsBySource = new Map();
for (const edge of data.graph.edges) {
  if (edge.target.anchor) push(anchorsBySource, edge.source, edge);
  if (edge.target.node) { for (const [a, b] of [[edge.source, edge.target.node], [edge.target.node, edge.source]]) push(neighbours, a, b); }
  // A declared process/referent home establishes scope, without assigning a
  // date to the note or changing the dated moments used for its placement.
  const home = edge.target.event ?? edge.target.home;
  if (byId.has(home)) push(noteScopeEvents, edge.source, home);
  const event = linkEnd(edge.target.event); if (event && Number.isFinite(event.start)) push(moments, edge.source, event);
}
// A note is dated when it is about at least one Event with a date; Hide undated notes leaves only those.
const undatedNote = (id) => !moments.has(id);
const noteLayer = (node) => NOTE[node.category]?.[2] ?? 2;
// Where each document of the graph is attached: the moments, people, processes, Cuts and concepts it is about.
const cutQuestion = new Map(); for (const person of data.people) { for (const series of person.series ?? []) for (const point of series.points) if (point.cutId) cutQuestion.set(point.cutId, series.question); for (const decision of person.decisions ?? []) if (decision.cutId) cutQuestion.set(decision.cutId, decision.question); }
// A note's own kind, named from its stored type when no word below names it, so a new kind needs no list here: an
// understanding note's kind, and a story author's reflection's. Prose, world stages and direction keep their own names.
function typeWord(type, category) {
  const [, family, kind] = /^(understanding|storytelling)\.([a-z_]+)$/u.exec(String(type ?? '')) ?? [];
  const named = family === 'understanding' || (family === 'storytelling' && category === 'author');
  return TYPE_WORDS[type] ?? (named ? kind.replace(/_/gu, ' ').replace(/^./u, (letter) => letter.toUpperCase()) : null);
}
const kindWords = (...words) => words.filter((word, i, all) => word && all.indexOf(word) === i).join(' · ');
const TYPE_WORDS = { 'understanding.report': 'Report','understanding.plan': 'Plan', 'understanding.decision': 'Decision', 'storytelling.selection': 'Selection', 'storytelling.candidate': 'Candidate', 'storytelling.idea': 'Idea', 'storytelling.context': 'Context', 'storytelling.author_model': 'Author model', 'storytelling.world': 'World stage', 'storytelling.decision': 'Story decision', model_reference: 'Model reference', direction_draw: 'Drawn decision', story_part: 'Part of the story' };
function attachmentsOf(node) {
  const out = []; const seen2 = new Set();
  for (const edge of anchorsBySource.get(node.id) ?? []) {
    const key = `${edge.target.anchorKind}:${edge.target.anchor}`; if (seen2.has(key)) continue; seen2.add(key);
    const kind = edge.target.anchorKind; const id = edge.target.anchor;
    const text = kind === 'event' ? byId.get(id)?.label : kind === 'referent' ? referents.get(id)?.name ?? data.people.find((person) => person.id === id)?.name : kind === 'process' ? NAMES[id]
      : kind === 'normalized_cut' ? cutQuestion.get(id) ?? byId.get(edge.target.event)?.label : String(id).split('.').at(-1).replace(/_/g, ' ');
    out.push({ kind, id, event: edge.target.event ?? null, text: clip(text ?? id, 70) });
  }
  return out;
}
const ATTACH_WORDS = { event: 'moments', referent: 'people', process: 'processes', normalized_cut: 'Cuts', concept: 'concepts', abstract_cut: 'Cuts', event_relation: 'links' };
const attachmentText = (list) => Object.entries(list.reduce((groups, item) => { (groups[item.kind] ??= []).push(item.text); return groups; }, {}))
  .map(([kind, texts]) => `${texts.length} ${ATTACH_WORDS[kind] ?? kind}: ${texts.slice(0, 4).join(' · ')}${texts.length > 4 ? ' …' : ''}`);
for (const node of graphNodes) {
  const [kind, hex] = NOTE[node.category] ?? ['Note', '#dddddd'];
  const light = spark(hex, node.category === 'passage' ? 2.6 : 2.0); const attached = attachmentsOf(node);
  light.userData = { node, color: color(hex), attached, hover: { kind: kindWords(kind, typeWord(node.type, node.category)), title: node.title, text: node.text, attached: attachmentText(attached) }, id: node.id, born: node.born };
  mind.add(light); notes.push(light); hoverable.push(light);
  if (opt.curation?.notes.has(node.id)) noteMarks.push(label('chosen-mark note', markName(node.title || node.text, 56), new THREE.Vector3(), [0, 0.5], light));
}
const noteById = new Map(notes.map((light) => [light.userData.id, light]));
const selectedDocumentLabel = label('selected-document', '', new THREE.Vector3(), [0.5, 1], mind); selectedDocumentLabel.visible = false;
const generalNotesLabel = label('selected-document', 'General / unplaced notes · positions are not dates', new THREE.Vector3(), [0.5, 1], mind);
Object.assign(generalNotesLabel.element.style, { maxWidth: '220px', whiteSpace: 'normal', textAlign: 'center' });
generalNotesLabel.visible = false;
const noteEdges = []; { const seen = new Set(); for (const edge of data.graph.edges) { if (!edge.target.node) continue; const key = [edge.source, edge.target.node].sort().join('|'); if (seen.has(key) || !noteById.has(edge.source) || !noteById.has(edge.target.node)) continue; seen.add(key); noteEdges.push([edge.source, edge.target.node]); } }
// Where the moments a note is about meet the processes.
const meet = (event) => {
  // A series reading is a declared anchor of its own: the note meets its row at the reading's time, in every layout.
  const onReading = (t) => { const row = readingRow(event, t); if (!row) return []; const p = rowAt(row); return [new THREE.Vector3(xOf(t), p.y + heightAt(row, t) + 0.05, p.z)]; };
  if (opt.noteLayout === 'original' && !opt.allNoteAttachments) {
    const t = Math.max(F.a, Math.min(F.b, event.start)); if (event.reading) return onReading(t); const touched = rowsForEvent(event, t);
    if (touched.length) return touched.map((row) => { const p = rowAt(row); return new THREE.Vector3(xOf(t), p.y + heightAt(row, t) + 0.05, p.z); });
    const node = nearestShown(event.id); if (node && (!rows.length || opt.layout === 'layers')) { const p = nodeAt(node); return [new THREE.Vector3(xOf(t), p.y + BAR, p.z)]; }
    const person = principals.find((p) => event.participants?.includes(p.id)); const group = groups.find((g) => g.id === person?.id); if (!group) return [];
    const own = rows.filter((row) => row.group === group && presence(row) > 0.5); if (!own.length) return []; const p = rowAt(own[Math.floor(own.length / 2)]); return [new THREE.Vector3(xOf(t), p.y + 0.1, p.z)];
  }
  const t = event.start; if (event.reading) return onReading(t); const touched = rowsForEvent(event, t);
  if (touched.length) return touched.map((row) => { const p = rowAt(row); return new THREE.Vector3(xOf(t), p.y + heightAt(row, t) + 0.05, p.z); });
  const node = nearestShown(event.id); if (node) { const p = nodeAt(node); return [new THREE.Vector3(xOf(t), p.y + BAR, p.z)]; }
  return [];
};
const noteOrder = new Map([...graphNodes].sort((a, b) => a.id.localeCompare(b.id)).map((node, i) => [node.id, i]));
const noteSelected = (light) => light.userData.id === selectedPart?.unit.id || (opt.noteLayout !== 'original' && pinnedTarget === light);
function centeredNoteBand() {
  const back = zBackNow(), front = zFrontNow();
  return { center: (back + front) / 2, halfWidth: Math.max(1, Math.min(12, (front - back) * 0.12)) };
}
// On floors: each document stands on the floor of what it belongs to. One about dated moments stands at the deepest shown
// of them, at its time. One about a process or a person, whose home has no date, stands where that process's curve or
// that home Event begins. One that only links to other documents stands beside the one it links to that is highest in
// the tree, on its floor. Only the first kind's place along the floor is a date; the others are display slots, and
// their tooltips say so. Documents that share a spot share a small grid over it.
function floorHomes() {
  const homes = new Map(), depthOf = (at) => at.node?.depth ?? -1;
  for (const light of notes) {
    const dated = (light.userData.moments ?? []).filter((event) => ((!opt.detailProjection || opt.detailProjection.eventIds.has(event.id)) && !opt.unimportant?.has(event.id)) && shownByPlay(event.start, bornAt(event)))
      .map((event) => ({ event, at: anchor(event.id, event.start) })).filter((item) => item.at);
    if (dated.length) {
      const depth = Math.max(...dated.map((item) => depthOf(item.at)));
      const deepest = dated.filter((item) => depthOf(item.at) === depth).sort((a, b) => a.event.start - b.event.start || a.event.id.localeCompare(b.event.id));
      const { event, at } = deepest[Math.floor(deepest.length / 2)];
      homes.set(light, { kind: 'moment', event, node: at.node, depth, point: new THREE.Vector3(at.x, at.y, at.z), key: `${at.node?.id ?? 'rows'}|${Math.round(at.x / 1.4)}` });
      continue;
    }
    const slot = undatedHome(light); if (slot) homes.set(light, slot);
  }
  for (let pass = 0; pass < 4; pass += 1) for (const light of notes) {
    if (homes.has(light)) continue;
    const near = (neighbours.get(light.userData.id) ?? []).map((id) => noteById.get(id)).filter((other) => homes.has(other));
    if (!near.length) continue;
    const other = near.reduce((a, b) => (homes.get(b).depth < homes.get(a).depth ? b : a)), home = homes.get(other);
    homes.set(light, { ...home, kind: 'beside', event: null, beside: other.userData.node });
  }
  return homes;
}
function undatedHome(light) {
  for (const item of light.userData.attached) {
    if (item.kind !== 'process') continue;
    const row = rowOf.get(item.id) ?? rows.find((candidate) => candidate.measure.processId === item.id), points = row ? row.points ?? row.measure.points : [];
    if (!row || presence(row) <= 0.5 || !points?.length) continue;
    const t = Math.max(F.a, Math.min(F.b, points[0].t)); if (!shownByPlay(t, bornAt(row.measure))) continue;
    const p = rowAt(row);
    return { kind: 'slot', row, depth: row.depth ?? 0, of: `the process ${NAMES[row.measure.id]}`, where: 'curve', point: new THREE.Vector3(X(t), p.y + heightAt(row, t) + 0.05, p.z), key: `${row.measure.id}|start` };
  }
  for (const id of noteScopeEvents.get(light.userData.id) ?? []) {
    const node = nearestShown(id); if (!node) continue;
    const p = nodeAt(node), t = Math.max(F.a, Math.min(F.b, Number.isFinite(node.t0) ? node.t0 : F.a));
    return { kind: 'slot', node, depth: node.depth, of: byId.get(node.id)?.label ?? node.id, where: 'Event', point: new THREE.Vector3(X(t), p.y + BAR, p.z), key: `${node.id}|start` };
  }
  return null;
}
function placeOnFloor(light, occupied, homes, top) {
  const home = (homes ?? floorHomes()).get(light) ?? null, order = noteOrder.get(light.userData.id) ?? 0;
  light.userData.floorHome = home;
  light.userData.localAnchor = home?.kind === 'moment' ? { event: home.event, point: home.point } : null;
  if (!home) {
    const columns = Math.max(1, Math.ceil(Math.sqrt(noteOrder.size)));
    light.position.set(-LENGTH / 2 - 5, top.y + (order % columns) * 0.7, top.z + Math.floor(order / columns) * 0.7);
    return;
  }
  // Three across, three deep over the spot, then a layer higher, so a crowded spot rises a little and stays on its floor.
  const k = occupied ? occupied.get(home.key) ?? 0 : order % 9; occupied?.set(home.key, k + 1);
  light.position.set(home.point.x + ((k % 3) - 1) * 0.5, home.point.y + 0.9 + Math.floor(k / 9) * 0.5, home.point.z + ((Math.floor(k / 3) % 3) - 1) * 0.45);
}
// Bounds depend on the layout, not on the individual note. Take them once per placement pass.
function noteBounds(top = mindTop()) {
  const back = zBackNow(), front = zFrontNow();
  return { top, back, front };
}
function positionNote(light, occupied = null, centeredBand = null, homes = null, bounds = noteBounds()) {
  const { top } = bounds;
  if (opt.noteLayout === 'floors') { placeOnFloor(light, occupied, homes, top); return; }
  light.userData.floorHome = null;
  if (opt.noteLayout === 'original') {
    light.userData.localAnchor = null;
    light.position.copy(light.userData.originalPosition);
    // Keep each time coordinate. Separate coincident lights in height and depth only.
    if (occupied && noteOrder.size > 80) {
      const key = `${Math.round(light.position.x)}:${light.position.y}`;
      const rank = occupied.get(key) ?? 0; occupied.set(key, rank + 1);
      const radius = Math.sqrt(rank) * 0.86, angle = rank * 2.399963229728653;
      light.position.y += radius * (0.65 + 0.55 * Math.sin(angle));
      light.position.z -= radius * (0.55 + Math.cos(angle));
    }
    return;
  }
  const candidates = light.userData.moments.filter((event) => ((!opt.detailProjection || opt.detailProjection.eventIds.has(event.id)) && !opt.unimportant?.has(event.id)) && shownByPlay(event.start, bornAt(event)))
    .sort((a, b) => a.start - b.start || a.id.localeCompare(b.id)).map((event) => ({ event, points: meet(event) })).filter((item) => item.points.length);
  const candidate = candidates[Math.floor(candidates.length / 2)];
  const order = noteOrder.get(light.userData.id) ?? 0;
  if (candidate) {
    const point = candidate.points[0];
    light.userData.localAnchor = { event: candidate.event, point };
    if (opt.noteLayout === 'nearby') {
      light.position.set(point.x, point.y + 1.1 + (order % 4) * 0.65, point.z + 0.8 + (Math.floor(order / 4) % 5) * 0.6);
      return;
    }
    const key = opt.noteLayout === 'centered' ? point.x.toFixed(2) : `${point.x.toFixed(2)}:${point.z.toFixed(2)}`;
    const rank = occupied ? occupied.get(key) ?? 0 : order;
    occupied?.set(key, rank + 1);
    const radius = 1.8 * Math.sqrt(rank), angle = rank * 2.399963229728653;
    // X remains the exact Event time. Spread crowded anchors only in height/depth, above every process crest.
    const band = opt.noteLayout === 'centered' ? centeredBand ?? centeredNoteBand() : null;
    light.position.set(point.x, Math.max(top.y, point.y + 4) + 3 + radius * (1 + Math.sin(angle)),
      band ? band.center + Math.min(band.halfWidth, radius) * Math.cos(angle) : point.z + radius * Math.cos(angle));
  } else {
    light.userData.localAnchor = null;
    if (opt.noteLayout === 'nearby') {
      const columns = Math.max(1, Math.ceil(Math.sqrt(noteOrder.size)));
      light.position.set(-LENGTH / 2 - 5, top.y + (order % columns) * 0.7, top.z + Math.floor(order / columns) * 0.7);
      return;
    }
    const columns = Math.max(2, Math.ceil(Math.sqrt(noteOrder.size * 3)));
    const lines = Math.max(1, Math.ceil(noteOrder.size / columns));
    // A separate labelled plane uses display slots, never inherited or invented Event dates.
    const band = opt.noteLayout === 'centered' ? centeredBand ?? centeredNoteBand() : null;
    const back = band ? band.center - band.halfWidth : bounds.back, front = band ? band.center + band.halfWidth : bounds.front;
    light.position.set(-LENGTH / 2 + ((order % columns) + 0.5) / columns * LENGTH, top.y + 30,
      back + (Math.floor(order / columns) + 0.5) / lines * (band ? front - back : Math.max(12, front - back)));
  }
}
// While the years play, a light whose place is still to come waits for it, whatever the layout: in the Original band a
// note stands at the middle of its moments, which can lie after the first that reveals it.
const waitsForPlayhead = (x) => opt.mode !== 'construction' && !(atEnd && !playing) && x > xOf(now) + 0.6;
function placeNotes() {
  const place = new Map(); const top = mindTop(); const back = (node, x) => new THREE.Vector3(x, top.y + noteLayer(node) * 1.6, top.z - noteLayer(node) * 2.2);
  const within = (event) => event.start >= F.a - 0.3 && event.start <= F.b;
  for (const node of graphNodes) { const ts = (moments.get(node.id) ?? []).filter(within).map((e) => e.start).sort((a, b) => a - b); if (ts.length) place.set(node.id, back(node, xOf(ts[Math.floor(ts.length / 2)]))); }
  for (let pass = 0; pass < 4; pass += 1) for (const node of graphNodes) {
    if (place.has(node.id)) continue; const near = (neighbours.get(node.id) ?? []).map((id) => place.get(id)).filter(Boolean);
    if (near.length) place.set(node.id, back(node, near.reduce((sum, p) => sum + p.x, 0) / near.length + ((node.id.length % 7) - 3) * 0.9));
  }
  const enters = new Map();
  for (const node of graphNodes) { const ts = (moments.get(node.id) ?? []).filter(within).map((e) => e.start); if (ts.length) enters.set(node.id, Math.min(...ts)); }
  for (let pass = 0; pass < 4; pass += 1) for (const node of graphNodes) { if (enters.has(node.id)) continue; const near = (neighbours.get(node.id) ?? []).map((id) => enters.get(id)).filter((t) => t !== undefined); if (near.length) enters.set(node.id, Math.min(...near)); }
  const madeOrder = (node) => { const made = madeAt(node.born); return Number.isFinite(made) ? made : Infinity; };
  const rest = graphNodes.filter((node) => !place.has(node.id)).sort((a, b) => madeOrder(a) - madeOrder(b));
  rest.forEach((node, i) => place.set(node.id, back(node, -LENGTH / 2 + ((i + 0.5) / rest.length) * LENGTH)));
  // Preserve the existing playback schedule independently of the new display positions.
  // This is a viewer reveal time, not an additional authored world-time assertion.
  const occupied = new Map();
  for (const light of notes) {
    light.userData.originalPosition = place.get(light.userData.id);
    light.userData.t = enters.get(light.userData.id) ?? timeAtX(light.userData.originalPosition.x);
    light.userData.moments = (moments.get(light.userData.id) ?? []).filter(within);
  }
  // Every note's moments are known before any is placed: on floors a note may stand beside another.
  const homes = opt.noteLayout === 'floors' ? floorHomes() : null;
  const bounds = noteBounds(top), centered = opt.noteLayout === 'centered' ? centeredNoteBand() : null;
  for (const light of notes) positionNote(light, occupied, centered, homes, bounds);
}
// The layer of thoughts sits above and behind whatever the view holds.
function mindTop() {
  const m = smooth(blend.now); const together = { y: visibleAmplitude() + 8, z: zBackNow() - 9 };
  if (!layersBounds || m < 0.001) return together;
  const layers = { y: Math.max(...floors.map((floor) => floor.y + floor.amp)) + 8, z: layersBounds.z0 - 9 };
  return { y: together.y + (layers.y - together.y) * m, z: together.z + (layers.z - together.z) * m };
}
const visibleZ = () => [...rows.filter((row) => presence(row) > 0.5).map((row) => rowAt(row).z), ...nodes.filter((node) => node.shown && presence(node) > 0.5).map((node) => nodeAt(node).z)];
const zBackNow = () => { const zs = visibleZ(); return zs.length ? Math.min(...zs) : -ROW; };
const zFrontNow = () => { const zs = visibleZ(); return zs.length ? Math.max(...zs) : ROW; };
function drawNotes() {
  mindLines.begin(); noteLinks.begin();
  const shown = new Set(), occupied = new Map(), centeredBand = opt.noteLayout === 'centered' ? centeredNoteBand() : null;
  const bounds = noteBounds();
  const full = opt.glare === 'full';
  const gain = full ? 1 : Math.min(1, Math.sqrt(30 / Math.max(1, notes.filter((light) => light.visible).length)));
  const homes = opt.noteLayout === 'floors' ? floorHomes() : null;
  for (const light of notes) {
    positionNote(light, occupied, centeredBand, homes, bounds);
    const selected = noteSelected(light), focused = selected || lit === light;
    light.scale.setScalar((light.userData.node.category === 'passage' ? 2.6 : 2) * (selected ? 1.8 : focused ? 1 : 0.45 + 0.55 * gain));
    light.material.opacity = full ? 1 : focused ? 0.85 : 0.5 * Math.sqrt(gain);
    if (light.visible && !selected && pinnedTarget !== light && waitsForPlayhead(light.position.x)) light.visible = false;
    if (!light.visible) continue; shown.add(light.userData.id); const on = lit === light || selected; if (!opt.edges && !on) continue;
    const anchors = on || opt.allNoteAttachments || opt.noteLayout === 'original' ? light.userData.moments.filter((event) => ((!opt.detailProjection || opt.detailProjection.eventIds.has(event.id)) && !opt.unimportant?.has(event.id)) && shownByPlay(event.start, bornAt(event))).flatMap((event) => meet(event)) : light.userData.localAnchor ? [light.userData.localAnchor.point] : light.userData.floorHome?.kind === 'slot' ? [light.userData.floorHome.point] : [];
    for (const point of anchors) mindLines.add(light.position.x, light.position.y, light.position.z, point.x, point.y, point.z, light.userData.color, on ? 0.95 : gain * (opt.allNoteAttachments ? 0.3 : opt.noteLayout === 'original' ? 0.13 : 0.2));
    // Inspection and All attachments include declared people/process targets, regardless of note placement.
    if (on || opt.allNoteAttachments) for (const item of light.userData.attached) {
      const own = rowIndex.attached(item.kind, item.id).filter((row) => {
        if (presence(row) <= 0.5) return false;
        if (!opt.allNoteAttachments) return true;
        const points = row.points ?? row.measure.points;
        if (!points.length) return false;
        const t = Math.min(F.b, now, points.at(-1).t);
        return t >= Math.max(F.a, points[0].t) && shownByPlay(t, bornAt(row.measure));
      });
      if (!own.length) continue; const row = frontOf(own); const p = rowAt(row);
      let t = opt.noteLayout === 'original' ? timeAtX(light.position.x) : light.userData.localAnchor?.event.start ?? Math.max(F.a, Math.min(F.b, now));
      if (opt.allNoteAttachments) {
        // A process-level attachment has no extra Event date. Connect within the visible
        // sampled curve, independent of where this note happens to be laid out.
        const points = row.points ?? row.measure.points;
        if (!points.length) continue;
        const start = Math.max(F.a, points[0].t);
        t = Math.min(F.b, now, points.at(-1).t);
        if (t < start) continue;
      }
      if (rowValue(row, t) === null || !shownByPlay(t, bornAt(row.measure))) continue;
      const target = new THREE.Vector3(X(Math.max(F.a, Math.min(F.b, t))), p.y + heightAt(row, Math.max(F.a, Math.min(F.b, t))) + 0.05, p.z);
      mindLines.add(light.position.x, light.position.y, light.position.z, target.x, target.y, target.z, item.kind === 'process' ? color(row.group.hue) : WHITE, on ? 0.9 : 0.3 * gain, on ? 0.5 : 0.5 * gain);
    }
  }
  generalNotesLabel.visible = !terrain.on && opt.noteLayout !== 'original' && notes.some((light) => light.visible && !light.userData.localAnchor && !light.userData.floorHome);
  if (generalNotesLabel.visible) {
    const top = mindTop();
    if (opt.noteLayout === 'nearby' || opt.noteLayout === 'floors') generalNotesLabel.position.set(-LENGTH / 2 - 5, top.y + Math.ceil(Math.sqrt(noteOrder.size)) * 0.7 + 2, top.z);
    else generalNotesLabel.position.set(0, top.y + 32, centeredBand ? centeredBand.center : zBackNow());
  }
  const edge = color('#c9d4ff');
  for (const [a, b] of noteEdges) if (shown.has(a) && shown.has(b)) {
    const first = noteById.get(a), second = noteById.get(b);
    const inspected = [first, second].some((light) => lit === light || noteSelected(light));
    if (!(opt.edges && opt.allNoteAttachments) && (opt.noteLayout === 'original' ? !opt.edges : !inspected)) continue;
    const p = first.position, q = second.position; noteLinks.add(p.x, p.y, p.z, q.x, q.y, q.z, edge, opt.allNoteAttachments ? inspected ? 0.7 : 0.22 * gain : opt.noteLayout === 'original' ? 0.16 * gain : 0.45);
  }
  const selected = terrain.on ? terrain.mind?.find((point) => point.userData.node.id === selectedPart?.unit.id) : noteById.get(selectedPart?.unit.id);
  const labelParent = terrain.on ? terrain.group : mind;
  if (labelParent && selectedDocumentLabel.parent !== labelParent) labelParent.add(selectedDocumentLabel);
  selectedDocumentLabel.visible = Boolean(selected?.visible);
  if (selectedDocumentLabel.visible) { selectedDocumentLabel.position.copy(selected.position).add(new THREE.Vector3(0, terrain.on ? 2 * TS : 2, 0)); selectedDocumentLabel.element.textContent = `Selected document · ${partDisplayPath(selectedPart)} ${selectedPart.title}`; }
  mindLines.end(); noteLinks.end();
}

// Causal links between the story's events, as arcs in a lane before the processes. A series reading is drawn as a point
// of its row, not as an Event of its own, so a link ends on a visible answer row at that reading's time. Its meaning
// remains a relation to the whole reading Event, not a claim about the answer chosen as its display anchor.
const arcsBuffer = new Lines(); const arcSparks = [];
const causalAll = data.relations.filter((relation) => Number.isFinite(linkEnd(relation.source)?.start) && Number.isFinite(linkEnd(relation.target)?.start));
const inStory = (event) => event && Number.isFinite(event.start) && event.start >= T0 - 0.05 && event.start <= T1;
const causal = causalAll.filter((relation) => inStory(linkEnd(relation.source)) && inStory(linkEnd(relation.target)));
const counts = causal.reduce((m, r) => ({ ...m, [r.kind]: (m[r.kind] ?? 0) + 1 }), {});
// What the model highlighted is named where it lands: a link by its cause on the curve it moves, a moment by its name,
// a reading by why it matters. When a cause and what it moves stand at nearly the same moment, the name says it better
// than an arc between two points one above the other.
const marks = [];
function placeMark(i, point, text, hex) {
  if (i >= marks.length) { const tag = label('chosen-mark', '', new THREE.Vector3(), [0, 1.2]); const dot = spark('#ffffff', 1.6); field.add(dot); marks.push({ tag, dot }); }
  const { tag, dot } = marks[i]; tag.element.textContent = text; tag.element.style.color = hex; tag.position.copy(point); tag.visible = true;
  dot.material.color.set(hex); dot.position.copy(point); dot.visible = true;
}
const hideMarks = (from) => { for (let i = from; i < marks.length; i += 1) { marks[i].tag.visible = false; marks[i].dot.visible = false; } };
const laneTag = label('lane', `${causal.length} causal links`, new THREE.Vector3(-LENGTH / 2 - 1.2, 0.6, zFront + 6.5), [1, 0.5]);
const sub = document.createElement('span'); sub.textContent = Object.entries(counts).map(([k, n]) => `${n} ${k.replace(/_/g, ' ').replace('realizes forecast', 'fulfil a forecast')}`).join(' · '); laneTag.element.append(sub);
const laneAt = () => { const m = smooth(blend.now); const together = { y: 0.15, z: zFrontNow() + 6.5 }; if (!layersBounds || m < 0.001) return together; const layers = { y: layersBounds.y0 + 0.15, z: layersBounds.z1 + 6.5 }; return { y: together.y + (layers.y - together.y) * m, z: together.z + (layers.z - together.z) * m }; };
// Each causal link runs as an arc from where one event stands to where the other does: the top of its thread through the
// highest process it moves, else the top of its person's front row, else the world's. Hover one to read it, click to keep it.
const KIND_WORDS = { causes: ['Causes', 'causes'], enables: ['Enables', 'enables'], realizes_forecast: ['Fulfils a forecast', 'fulfils a forecast made in'], constrains: ['Constrains', 'constrains'], other: ['A link', 'is linked to'] };
function rowsForEvent(event, t) {
  const candidates = [...(event.processIds ?? []).map((id) => rowOf.get(id)), ...(sourceEventRows.get(event.id) ?? [])];
  return [...new Set(candidates)].filter((row) => row && presence(row) > 0.5 && rowValue(row, t) !== null && shownByPlay(t, bornAt(row.measure)));
}
function readingRow(event, t) {
  const candidates = rowsForEvent(event, t).filter((row) => row.measure.kind === 'cut-answer');
  const seriesKey = event.reading?.series?.key;
  return (seriesKey ? candidates.find((row) => row.measure.series.key === seriesKey) : null)
    ?? candidates.sort((a, b) => (a.measure.level ?? 0) - (b.measure.level ?? 0))[0] ?? null;
}
// Sort once per draw. At the same height and depth, the original row order
// breaks ties exactly as it does when finding the front by reduction.
function frontRows() {
  const active = [];
  for (const row of rows) if (presence(row) > .5) active.push({ row, ...rowAt(row) });
  return active.sort((a, b) => b.z - a.z);
}
function eventPoint(event, visible) {
  const t = Math.max(F.a, Math.min(F.b, event.start)); let best = null;
  if (event.reading) { const row = readingRow(event, t); if (!row) return null; const p = rowAt(row); return new THREE.Vector3(X(t), p.y + heightAt(row, t) + 0.05, p.z); }
  for (const row of rowsForEvent(event, t)) { const p = rowAt(row); const y = p.y + heightAt(row, t) + 0.05; if (!best || y > best.y) best = new THREE.Vector3(X(t), y, p.z); }
  if (best) return best;
  const eventNode = nearestShown(event.id);
  if (eventNode && (!rows.length || opt.layout === 'layers')) { const p = nodeAt(eventNode); return new THREE.Vector3(X(t), p.y + BAR, p.z); }
  const person = principals.find((item) => item.id === event.owner || event.participants?.includes(item.id));
  // A fallback needs only the nearest reading at this time. Prefer the
  // subject's own row, retaining the nearest general one when it has none.
  let fallback = null;
  for (const slot of visible ?? frontRows()) {
    const owner = ownerOf(slot.row.measure), own = person ? owner === person : !owner;
    if ((fallback && !own) || rowValue(slot.row, t) === null) continue;
    fallback = slot; if (own) break;
  }
  if (!fallback) return null;
  const front = fallback.row, p = fallback;
  return new THREE.Vector3(X(t), p.y + heightAt(front, t) + 0.05, p.z);
}
let arcTargets = [];
function drawArcs() {
  arcsBuffer.begin(); let s = 0, marked = 0; arcTargets = []; const on = opt.show.has('causal') && opt.edges; laneTag.visible = false;
  // Endpoints move as the window, layout and playhead change. Reuse an
  // endpoint only within a single draw and only for that exact record.
  const ends = new Map(), litEnds = new Map(), visible = on || opt.curation ? frontRows() : [];
  const pointFor = (event) => {
    if (!ends.has(event)) ends.set(event, eventPoint(event, visible));
    return ends.get(event);
  };
  if (on) for (const relation of causalAll) {
    // The links the model chose are drawn bright; the other links of the rows on show stay as faint context, so a view
    // that highlights a few still shows the causes around them.
    const context = Boolean(opt.curation?.relations.size && !opt.curation.relations.has(relation.id));
    const source = linkEnd(relation.source); const target = linkEnd(relation.target);
    if (opt.detailProjection && ![source, target].every((end) => (end.reading ? readingRow(end, end.start) : opt.detailProjection.eventIds.has(end.id)))) continue;
    if (opt.unimportant && [source, target].some((end) => opt.unimportant.has(end.id))) continue;
    if (!inView(source.start, 0.05) || !inView(target.start, 0.05) || !seen(relation, Math.max(source.start, target.start))
      || !shownByPlay(source.start, bornAt(source)) || !shownByPlay(target.start, bornAt(target))) continue;
    const a = pointFor(source); const b = pointFor(target); if (!a || !b) continue; const hex = KIND[relation.kind] ?? '#9a9a9a'; const c = color(hex); const lit3 = litArc?.relation === relation || pinnedTarget === relation.id;
    if (opt.curation?.relations.has(relation.id)) { placeMark(marked++, b, markName(source.label), hex); if (Math.abs(target.start - source.start) < 0.02 * F.s) continue; }
    const mid = new THREE.Vector3((a.x + b.x) / 2, arcControlY(a, b, visible), (a.z + b.z) / 2); const pts = new THREE.QuadraticBezierCurve3(a, mid, b).getPoints(40);
    for (let i = 1; i < pts.length; i += 1) arcsBuffer.add(pts[i - 1].x, pts[i - 1].y, pts[i - 1].z, pts[i].x, pts[i].y, pts[i].z, lit3 ? WHITE : c, lit3 ? 1 : context ? 0.22 : 0.8);
    if (context) { arcTargets.push({ kind: 'arc', relation, source, target, pts: pts.filter((_, i) => i % 3 === 0 || i === pts.length - 1) }); continue; }
    // A hub may connect to dozens of other events. Use one light per
    // colour at a shared endpoint, keeping every arc as a separate target.
    for (const point of [a, b]) {
      if (opt.glare === 'soft') {
        if (!litEnds.has(hex)) litEnds.set(hex, new Set());
        if (litEnds.get(hex).has(point)) continue;
        litEnds.get(hex).add(point);
      }
      if (s >= arcSparks.length) { const sprite = spark('#ffffff', 1.1); field.add(sprite); arcSparks.push(sprite); }
      const sprite = arcSparks[s++]; sprite.material.color.set(hex); sprite.position.copy(point); sprite.visible = true;
    }
    arcTargets.push({ kind: 'arc', relation, source, target, pts: pts.filter((_, i) => i % 3 === 0 || i === pts.length - 1) });
  }
  const opacity = opt.glare === 'soft' ? Math.min(0.5, Math.sqrt(30 / Math.max(1, s))) : 1;
  for (let i = 0; i < s; i += 1) arcSparks[i].material.opacity = opacity;
  for (let i = s; i < arcSparks.length; i += 1) arcSparks[i].visible = false;
  if (opt.curation && opt.show.has('processes')) {
    for (const id of opt.curation.events) { const event = byId.get(id); const point = event && inView(event.start) && shownByPlay(event.start, bornAt(event)) ? pointFor(event) : null; if (point) placeMark(marked++, point, markName(event.label), '#ffffff'); }
    for (const id of opt.curation.cuts) { const cut = numericCutById.get(id), end = cut && linkEnd(cut.parentEventId); const point = end && inView(end.start) && shownByPlay(end.start, bornAt(end)) ? pointFor(end) : null; if (point) placeMark(marked++, point, markName(opt.curation.why.get(`cut:${id}`), 64), '#ffffff'); }
  }
  if (opt.curation) hideMarks(marked);
  arcsBuffer.end();
}
// A causal link that crosses other processes passes over them, not through them: its arc clears every curtain it crosses
// in its middle stretch (by a margin that grows the farther it crosses), so in a broad model the long links stand above
// it as bridges instead of running across it at the height of its moments. A link within one row keeps its usual arc.
function arcControlY(a, b, visible) {
  let y = Math.max(a.y, b.y) + 1.2 + Math.abs(b.x - a.x) * 0.12; const dz = b.z - a.z;
  if (Math.abs(dz) < ROW) return y;
  const margin = 1.5 + Math.abs(dz) * 0.03;
  // Only the middle three fifths can change the arc height. Locate the
  // first crossing in the depth-sorted rows, for either direction of travel.
  let lo = 0, hi = visible.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1, s = (visible[mid].z - a.z) / dz;
    if (dz > 0 ? s > .8 : s < .2) lo = mid + 1; else hi = mid;
  }
  for (let index = lo; index < visible.length; index += 1) {
    const p = visible[index], row = p.row, s = (p.z - a.z) / dz;
    if (s < .2 || s > .8) break;
    // The curve's height where it passes this row, (1-s)^2 a + 2s(1-s) control + s^2 b, must clear the row's crest there.
    const crest = p.y + heightAt(row, timeAtX(a.x + (b.x - a.x) * s)) + margin;
    y = Math.max(y, (crest - (1 - s) * (1 - s) * a.y - s * s * b.y) / (2 * s * (1 - s)));
  }
  return y;
}
// What a causal link says, in words: the two events, what the one does to the other, and when.
function arcLines(target) {
  const { relation, source, target: to } = target; const [kind, verb] = KIND_WORDS[relation.kind] ?? [relation.kind, relation.kind];
  return [['k', `A causal link · ${kind}`], ['v', clip(source.label, 160)], ['m', `${verb}`], ['v', clip(to.label, 160)],
    ...(relation.description ? [['m', relation.description]] : []), ['a', `${timeText(source.start, 2)} → ${timeText(to.start, 2)}`],
    ...(source.description ? [['a', `${clip(source.label, 50)}: ${clip(source.description, 240)}`]] : []), ...(to.description ? [['a', `${clip(to.label, 50)}: ${clip(to.description, 240)}`]] : [])];
}

// The sweep: a plane of light at the story's moment.
const sweep = new THREE.Mesh(new THREE.PlaneGeometry(zFront - zBack + 12, AMP + 6), new THREE.MeshBasicMaterial({ color: '#9fb8ff', transparent: true, opacity: 0.05, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true }));
sweep.rotation.y = Math.PI / 2; sweep.position.set(0, (AMP + 6) / 2 - 0.5, (zFront + zBack) / 2 + 2); field.add(sweep);

// ---- what the panel adds: the tree's Events, subsidiary processes, readings and prose ------------------------------------------
const extraWalls = new Tris(); const extraCrests = new Lines(); const extraGrid = new Lines(); const connectors = new Lines(); const chips = new Tris(true); const extraGlows = new Glows(); const proseLines = new Lines();
const nodeAt = (node) => { const m = smooth(blend.now); return { y: (node.yT ?? 0) + ((node.yL ?? node.yT ?? 0) - (node.yT ?? 0)) * m, z: (node.zT ?? 0) + ((node.zL ?? node.zT ?? 0) - (node.zT ?? 0)) * m }; };
const nodeVis = (node) => { const m = smooth(blend.now); return (1 - m) * (node.inT ? 1 : 0) + m * (node.inL ? 1 : 0); };
const shownNow = (node) => (smooth(blend.now) < 0.5 ? node.inT : node.inL);
const nearestShown = (id) => { for (let current = id, hops = 0; current && hops < 16; current = treeById.get(current)?.parent, hops += 1) { const node = nodeById.get(current); if (node?.shown && shownNow(node) && shownByPlay(node.event.start ?? node.t0, bornAt(node.event))) return node; } return null; };
const BAR = 0.3; const WHITE = color('#ffffff'); const RIM = color('#101114');
// The point readings and prose hang from: the top of an Event's bar at its time, or of the nearest shown Event holding it,
// else the front of its person's rows.
function anchor(eventId, t) {
  const node = nearestShown(eventId);
  if (!node) {
    const event = byId.get(eventId); const explicit = event ? rowsForEvent(event, t) : [];
    const person = principals.find((p) => p.id === event?.owner); const own = explicit.length ? explicit : ownRows(person).filter((row) => presence(row) > 0.5 && rowValue(row, t) !== null);
    if (!own.length || !Number.isFinite(t)) return null; const p = rowAt(frontOf(own)); const top = Math.max(...own.map((row) => heightAt(row, t)));
    return { x: X(t), y: p.y + top + 1.2, z: p.z + 0.8, node: null, own: false };
  }
  const p = nodeAt(node); const time = Math.max(node.t0, Math.min(node.t1, t ?? node.t0));
  return { x: X(time), y: p.y + (node.kind === 'sub' ? BAR * 1.6 : BAR) + 0.02, z: p.z, node, own: node.id === eventId };
}
const scratch = new THREE.Vector3();
const screen = (x, y, zz) => { const v = scratch.set(x, y, zz).project(camera); return { x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight, ok: v.z < 1 }; };
let extraTargets = [];
function drawExtras() {
  const m = smooth(blend.now); const left = -LENGTH / 2; const right = LENGTH / 2; const clampX = (x) => Math.max(left - 0.5, Math.min(right + 0.5, x));
  for (const buffer of [extraWalls, extraCrests, extraGrid, connectors, chips, extraGlows, proseLines]) buffer.begin();
  extraTargets = []; selectedLinks = [];
  // Floors: faint planes with the time's lines across them.
  if (m > 0.01) { const edge = color('#27324a'); const line = color('#1b2233'); const ticks = currentTicks;
    for (const floor of floors) { const y = floor.y * m; extraGrid.add(left, y, floor.z1 + 0.4, right, y, floor.z1 + 0.4, edge, 0.9 * m); extraGrid.add(left, y, floor.z0 - 0.4, right, y, floor.z0 - 0.4, line, 0.7 * m);
      for (const tick of ticks) { const x = X(tick.t); extraGrid.add(x, y, floor.z0 - 0.4, x, y, floor.z1 + 0.4, tick.major ? edge : line, (tick.major ? 0.9 : 0.55) * m); } } }
  for (const node of nodes) {
    if (!node.shown) continue; const vis = nodeVis(node) * shownByPlay(node.event.start ?? node.t0, bornAt(node.event)); if (vis < 0.01) continue;
    const p = nodeAt(node); const hue = color(hueOfOwner(node.owner)); const sub = node.kind === 'sub'; const own = node.event.context === 'inner';
    const span = playbackSpan(node.t0, node.t1, playbackClock(bornAt(node.event))); if (!span) continue;
    const x0 = X(span.start); const x1 = X(span.end); if (x1 < left - 1 || x0 > right + 1) continue;
    const a = clampX(x0); const b = clampX(x1); const wide = b - a; const top = p.y + (sub ? BAR * 1.6 : BAR); const tint = hue.clone().lerp(WHITE, sub ? 0.15 : 0.3);
    const lit2 = litChain.has(node.id); const alpha = (sub ? 0.05 : node.depth <= 1 ? 0.1 : 0.2) * (lit2 ? 2.5 : 1) * vis; const live = shownNow(node);
    if (wide > 0.12) {
      const crestAlpha = (lit2 ? 1 : sub ? 0.4 : node.depth <= 1 ? 0.5 : 0.75) * vis;
      if (own) { for (let x = a; x < b; x += 0.9) extraCrests.add(x, top, p.z, Math.min(b, x + 0.5), top, p.z, tint, crestAlpha); }
      else { extraWalls.quad(a, b, p.y, top, p.y, top, p.z, tint, sub ? alpha : 0, alpha * (sub ? 1 : 1.2)); extraCrests.add(a, top, p.z, b, top, p.z, tint, crestAlpha); }
      if (sub) extraCrests.add(a, p.y, p.z, b, p.y, p.z, tint, 0.2 * vis);
      if (x0 >= left) extraCrests.add(a, p.y, p.z, a, top, p.z, tint, 0.8 * vis);
      if (live) extraTargets.push({ kind: sub ? 'sub' : 'event', node, wseg: [[a, top, p.z], [b, top, p.z]] });
    }
    if (wide <= 1.2) { extraGlows.add((a + b) / 2, top, p.z, tint.clone().lerp(WHITE, 0.4), (lit2 ? 1 : 0.95) * vis, wide <= 0.12 ? 15 : 11); if (live) extraTargets.push({ kind: sub ? 'sub' : 'event', node, wpt: [(a + b) / 2, top, p.z] }); }
    // Nested placement also shows containment in Processes, without duplicating shared Events.
    const treeOpacity = opt.eventLayout === 'nested' ? vis : m;
    const parent = node.parent && (node.inL || opt.eventLayout === 'nested') ? nearestShown(node.parent) : null;
    if (parent && treeOpacity > 0.01 && opt.edges) { const q = nodeAt(parent); const x = Math.max(x0, X(parent.t0)); const holds = lit2 && litChain.has(parent.id);
      if ((x >= left && x <= right) || holds) connectors.add(clampX(x), top, p.z, clampX(x), q.y, q.z, holds ? WHITE : tint, (holds ? 0.85 : 0.16) * treeOpacity, (holds ? 0.85 : 0.05) * treeOpacity); }
  }
  // Lens readings: a small bar of each act's reading over its record, one row per lens. A deeper reading divides the
  // answer it reads within, in that answer's hue, instead of covering the act's bar with a second one.
  lensList.filter((lens) => opt.lenses.has(lens.id)).forEach((lens, row) => {
    for (const reading of lens.acts) {
      if (((opt.detailProjection && !opt.detailProjection.eventIds.has(reading.eventId)) || opt.unimportant?.has(reading.eventId))) continue;
      if (!shownByPlay(reading.t, bornAt(reading))) continue;
      const place = anchor(reading.eventId, reading.t); if (!place || place.x < left || place.x > right) continue;
      const w = 3.1; const h = 0.62; const y = place.y + 0.9 + row * 0.95; let x = place.x - w / 2; const alpha = reading.earlier ? 0.4 : 1; const on = litReading === reading;
      chips.quad(x - 0.12, x + w + 0.12, y - 0.12, y + h + 0.12, y - 0.12, y + h + 0.12, place.z, on ? WHITE : RIM, 0.95, 0.95);
      const steps = new Map();
      for (const share of actShares(reading, lens.keyOf)) {
        const kind = share.depth > 0 && share.key !== 'remainder'; const i = kind ? steps.get(share.family) ?? 0 : 0; if (kind) steps.set(share.family, i + 1);
        const width = w * share.weight; chips.quad(x, x + width, y, y + h, y, y + h, place.z, lens.shareTint(share, i), alpha, alpha); x += width;
      }
      extraTargets.push({ kind: 'lens', lens, reading, wpt: [place.x, y + h / 2, place.z], r: 20 });
    }
  });
  if (opt.show.has('numbers')) drawRecordedNumbers();
  // Prose: each part of the story over the moments it tells.
  if (opt.show.has('prose')) {
    const top = mindTop(); const y = top.y - 4.5; const zz = opt.noteLayout === 'centered' ? centeredNoteBand().center : top.z + 4; const c = color('#fff0d0');
    for (const unit of prose) {
      if (opt.detailProjection && !(unit.tells ?? []).some((tell) => opt.detailProjection.eventIds.has(tell.eventId))) continue; if (opt.unimportant && (unit.tells ?? []).length && unit.tells.every((tell) => opt.unimportant.has(tell.eventId))) continue;
      if (!shownByPlay(unit.t, bornAt(unit))) continue; const x = X(unit.t); if (x < left - 1 || x > right + 1) continue; const on = litUnit === unit;
      chips.quad(x - 0.35, x + 0.35, y, y + 0.9, y, y + 0.9, zz, c, on ? 0.9 : 0.55, on ? 0.9 : 0.55);
      if (opt.edges || on) for (const tell of unit.tells ?? []) { if (((opt.detailProjection && !opt.detailProjection.eventIds.has(tell.eventId)) || opt.unimportant?.has(tell.eventId))) continue; const event = byId.get(tell.eventId); if (!event || !shownByPlay(event.start, bornAt(event))) continue; const place = anchor(tell.eventId, event.start); if (place) proseLines.add(x, y, zz, place.x, place.y, place.z, c, on ? 0.9 : 0.16, on ? 0.7 : 0.05); }
      extraTargets.push({ kind: 'prose', unit, wpt: [x, y + 0.45, zz], r: 14 });
    }
  }
  drawSelectedStoryLinks();
  for (const buffer of [extraWalls, extraCrests, extraGrid, connectors, chips, extraGlows, proseLines]) buffer.end();
}
function drawRecordedNumbers() {
  const drawnCutIds = new Set(extraTargets.filter((target) => target.kind === 'lens').map((target) => target.reading.cutId));
  const readings = visibleRecordedCuts(numericCuts, playbackClock(), { enabled: opt.show.has('numbers'), drawnCutIds, madeAt }).sort((a, b) => a.t - b.t);
  const lanes = new Map(); const width = 2.8; const height = 0.42;
  for (const reading of readings) {
    if (((opt.detailProjection && !opt.detailProjection.eventIds.has(reading.parentEventId ?? reading.eventId)) || opt.unimportant?.has(reading.parentEventId ?? reading.eventId))) continue;
    const marker = recordedCutMarker(reading, F.a, F.b); if (!marker) continue;
    const x = X(marker.time); if (x < -LENGTH / 2 || x > LENGTH / 2) continue;
    const eventId = reading.parentEventId ?? reading.eventId;
    const attached = anchor(eventId, reading.t);
    // Unplaced contexts keep a neutral lane, never a guessed person's identity.
    const place = attached ?? { y: 0.5, z: zFrontNow() + 3.5 };
    const key = `${place.y.toFixed(3)}:${place.z.toFixed(3)}`;
    if (!lanes.has(key)) lanes.set(key, []);
    const occupied = lanes.get(key); let lane = occupied.findIndex((end) => end < x - width / 2 - 0.2);
    if (lane < 0) lane = occupied.length;
    occupied[lane] = x + width / 2;
    const y = place.y + 0.75 + (lane % 8) * 0.7; const z = place.z + Math.floor(lane / 8) * 1.1;
    const on = litReading === reading;
    chips.quad(x - width / 2 - 0.08, x + width / 2 + 0.08, y - 0.08, y + height + 0.08, y - 0.08, y + height + 0.08, z, on ? WHITE : RIM, 0.95, 0.95);
    for (const segment of recordedCutSegments(reading)) {
      if (!(segment.weight > 0)) continue;
      chips.quad(x - width / 2 + width * segment.start, x - width / 2 + width * segment.end, y, y + height, y, y + height, z, color(segment.color), 0.95, 0.95);
    }
    if (opt.edges && attached) connectors.add(x, place.y, place.z, x, y, z, color('#a5bce8'), on ? 0.9 : 0.2);
    extraTargets.push({ kind: 'number', reading, marker, wpt: [x, y + height / 2, z], r: 17 });
  }
}
// Document selection is independent of world time; its world connections wait for their Events.
function drawSelectedStoryLinks() {
  const selectedDocument = noteById.get(selectedPart?.unit.id);
  if (selectedDocument?.visible) for (const eventId of selectedEventIds) {
    const event = byId.get(eventId); if (!Number.isFinite(event?.start) || !inView(event.start) || !shownByPlay(event.start, bornAt(event))) continue;
    const point = anchor(eventId, event.start) ?? meet(event)[0]; if (!point) continue;
    const from = selectedDocument.position; const c = color('#ffe6ae');
    proseLines.add(from.x, from.y, from.z, point.x, point.y, point.z, c, 0.95, 0.8);
    extraGlows.add(point.x, point.y, point.z, c, 1, 18);
    selectedLinks.push({ event, point });
  }
}

// Every panel the page shows over the scene: the heads-up parts, the side's controls and cards, an open pop-up, the reader.
const panelBoxes = () => [...document.querySelectorAll('.hud, #side > *, .pop:not([hidden]), #reader, #qr-panel')].map((el) => el.getBoundingClientRect()).filter((r) => r.width && r.height);
// The panels' boxes and those of the labels the scene shows, as the last declutter placed them.
let labelRoom = { panels: [], labels: [] };
// Labels of what the panel adds: placed by priority, never over each other, the scene's labels or the panels.
const labels2 = (() => {
  const layer = document.getElementById('labels2'); const pool = new Map();
  const element = (key, className, html) => {
    let item = pool.get(key);
    if (!item) { const el = document.createElement('div'); el.className = `lbl ${className}`; layer.append(el); item = { el, html: null, w: 0, h: 0 }; pool.set(key, item); }
    if (item.html !== html) { item.el.innerHTML = html; item.html = html; item.w = 0; }
    const classes = `lbl ${className}${item.hidden === true ? ' hide' : ''}`;
    if (item.el.className !== classes) { item.el.className = classes; item.w = 0; }
    return item;
  };
  const esc = (text) => String(text).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  // An Event's name, shortened and escaped once rather than every frame.
  const named = new Map();
  const shortName = (text, n) => { const key = `${n}\u0000${text}`; let html = named.get(key); if (html === undefined) { html = esc(words(text, n)); named.set(key, html); } return html; };
  function update() {
    if (terrain.on) { for (const item of pool.values()) if (item.hidden !== true) { item.el.classList.add('hide'); item.hidden = true; } return; }
    const wanted = []; const m = smooth(blend.now); const left = -LENGTH / 2; const right = LENGTH / 2;
    if (m > 0.5) for (const floor of floors) {
      const counts2 = new Map(); for (const item of floor.roles) { if (!shownByPlay(item.measure ? (item.points ?? item.measure.points)[0]?.t : item.event.start ?? item.t0, bornAt(item.measure ?? item.event))) continue; const key = item.measure ? item.measure.kind === 'cut-answer' ? 'answer curves' : 'processes' : item.event.role; counts2.set(key, (counts2.get(key) ?? 0) + 1); }
      if (!counts2.size) continue;
      const names = { development: ['development', 'developments'], life: ['lifecycle', 'lifecycles'], inner: ['inner perspective', 'inner perspectives'], period: ['period', 'periods'], arc: ['change arc', 'change arcs'], part: ['part', 'parts'], moment: ['moment', 'moments'], slow: ['slow process', 'slow processes'], phase: ['phase', 'phases'], processes: ['process', 'processes'], 'answer curves': ['answer curve', 'answer curves'] };
      const text = [...counts2].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([key, n]) => (key === 'world' ? 'the world' : `${n} ${(names[key] ?? [key, key])[n === 1 ? 0 : 1]}`)).join(' · ');
      // A floor's name heads it on the left, above its first row.
      wanted.push({ key: `floor:${floor.level}`, cls: 'floor', html: `Level ${floor.level}<span>${esc(text)}</span>`, p: [left - 1.2, floor.y * m, floor.z0 - 0.3], ax: 1, ay: 1, pri: 950 });
    }
    for (const node of nodes) {
      if (!node.shown || !shownNow(node) || !shownByPlay(node.event.start ?? node.t0, bornAt(node.event))) continue; const p = nodeAt(node);
      const span = playbackSpan(node.t0, node.t1, playbackClock(bornAt(node.event))); if (!span) continue;
      const x0 = Math.max(left, X(span.start)); const x1 = Math.min(right, X(span.end)); if (x1 < left || x0 > right) continue;
      const wide = x1 - x0; const top = p.y + (node.kind === 'sub' ? BAR * 1.6 : BAR); const big = node.depth <= 1 || wide > LENGTH * 0.25;
      const pri = 400 + Math.min(200, wide * 3) - node.depth * 20 + (node.event.cuts ?? 0) * 4 + (litChain.has(node.id) ? 400 : 0) + (opt.processScope === node.id ? 1000 : 0);
      wanted.push({ key: `ev:${node.id}`, cls: `event${big ? ' big' : ''}${node.event.context === 'inner' ? ' inner' : ''}`, html: shortName(node.event.name, big ? 52 : 40), p: [wide > 1.2 ? x0 + 0.25 : (x0 + x1) / 2, top + 0.12, p.z], ax: wide > 1.2 ? 0 : 0.5, ay: 1, pri });
    }
    if (opt.show.has('prose')) { const top = mindTop(), z = opt.noteLayout === 'centered' ? centeredNoteBand().center : top.z + 4; for (const unit of prose) { if (opt.detailProjection && !(unit.tells ?? []).some((tell) => opt.detailProjection.eventIds.has(tell.eventId))) continue; if (opt.unimportant && (unit.tells ?? []).length && unit.tells.every((tell) => opt.unimportant.has(tell.eventId))) continue; if (!shownByPlay(unit.t, bornAt(unit))) continue; const x = X(unit.t); if (x >= left && x <= right) wanted.push({ key: `prose:${unit.id}`, cls: 'prose', html: esc(unit.title ?? ''), p: [x, top.y - 3.35, z], ax: 0.5, ay: 1, pri: 800 }); } }
    for (const { event, point } of selectedLinks) wanted.push({ key: `selected-event:${event.id}`, cls: 'event', html: shortName(event.label, 45), p: [point.x, point.y + 0.4, point.z], ax: 0.5, ay: 1, pri: 1200 });
    // Clear of the panels and of every label the scene shows, as declutter placed them this frame.
    const placed = [...labelRoom.panels.map((r) => ({ l: r.left - 6, r: r.right + 6, t: r.top - 4, b: r.bottom + 4 })), ...labelRoom.labels.map((r) => ({ l: r.left, r: r.right, t: r.top, b: r.bottom }))];
    wanted.sort((a, b) => b.pri - a.pri);
    // Only what stands near the screen is given a label to measure and place.
    const near = wanted.map((want) => ({ want, s: screen(...want.p) })).filter(({ s }) => s.ok && s.x >= -200 && s.x <= innerWidth + 200);
    const items = near.map(({ want }) => element(want.key, want.cls, want.html));
    const fresh = items.filter((item) => !item.w); for (const item of fresh) { item.el.style.transform = 'translate(-9999px,0)'; item.transform = null; }
    for (const item of fresh) { item.w = item.el.offsetWidth; item.h = item.el.offsetHeight; }
    const next = new Map();
    near.forEach(({ want, s }, i) => {
      const item = items[i];
      const l = s.x - item.w * want.ax; const t = s.y - item.h * want.ay; const box = { l, r: l + item.w, t, b: t + item.h };
      if (box.l < 2 || box.r > innerWidth - 2 || box.t < 2 || box.b > innerHeight - 2) return;
      if (placed.some((o) => box.l < o.r + 3 && box.r > o.l - 3 && box.t < o.b + 1 && box.b > o.t - 1)) return;
      placed.push(box); next.set(want.key, [item, Math.round(l), Math.round(t)]);
    });
    for (const [item, l, t] of next.values()) { const transform = `translate(${l}px, ${t}px)`; if (item.transform !== transform) { item.el.style.transform = transform; item.transform = transform; } if (item.hidden !== false) { item.el.classList.remove('hide'); item.hidden = false; } }
    for (const [key, item] of pool) if (!next.has(key) && item.hidden !== true) { item.el.classList.add('hide'); item.hidden = true; }
  }
  return { update };
})();

// ---- the terrain: every function of the model over time, as the landscape showed it ------------------------------------------------
// Each person's life (its periods as plateaus, its shocks as peaks that fall away through the adaptation), the processes it
// runs through (how much happens in each), what they want, feel and expect (the share of each Cut series' main answer), and
// the world's long developments rise as ridges of one terrain, the world behind the lives. Events stand as beams, decisions
// as diamonds, and the agent's notes and prose float above, threaded to the moments they concern. Readings and a holder's
// understanding are not functions of the world: the terrain draws the world and the lives. It is built the first time it
// is shown, over whatever years the view shows.
const terrain = { built: false, on: false };
const TS = LENGTH / 96; const TNX = 420; const TAMP = 8.5 * TS; const TROW = 2.1 * TS; const TGAP = 4.2 * TS; const TFOG = 0.0085 / TS;
const TERRAIN_GLARE = { full: [0.95, 0.55, 0.12], soft: [0.3, 0.4, 0.35] };
const shortName = (text, n = 40) => { const head = String(text ?? '').replace(/\s+/g, ' ').split(/[:;,]| from | since | built /)[0].trim(); if (head.length <= n) return head; const cut = head.slice(0, n - 1); const space = cut.lastIndexOf(' '); return `${space > n * 0.6 ? cut.slice(0, space) : cut}…`; };
const hashOf = (text) => { let h = 2166136261; for (const c of String(text)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return ((h >>> 0) % 10000) / 10000; };
const fieldRows = () => rows.filter((row) => !boundedMeasure(row.measure)); // Typed samples and Cut curves belong to Processes/Tree; Terrain keeps its existing recipes.
const TERRAIN_KINDS = new Set(['processes', 'threads', 'decisions', 'causal', 'notes']); // the details the terrain shows
function buildTerrain() {
  terrain.built = true;
  const group = new THREE.Group(); group.visible = false; scene.add(group); terrain.group = group;
  group.add(new THREE.AmbientLight('#8fa0c0', 0.55)); const sun = new THREE.DirectionalLight('#ffffff', 1.1); sun.position.set(-30 * TS, 60 * TS, 40 * TS); group.add(sun);
  const events = data.events.filter((event) => event.role !== 'reading' && event.context !== 'understanding');
  const byEvent = new Map(events.map((event) => [event.id, event])); const kids = new Map(); for (const event of events) if (event.parent) push(kids, event.parent, event.id);
  const descendants = (id) => { const out = []; const stack = [...(kids.get(id) ?? [])]; while (stack.length) { const next = stack.pop(); out.push(next); stack.push(...(kids.get(next) ?? [])); } return out; };
  const people = data.people.filter((person) => person.principal); for (const person of data.people) if (people.length < 3 && !people.includes(person) && person.life) people.push(person);
  const persons = people.slice(0, 3); terrain.persons = persons;
  // The lives' years set how a shock rises, and which long developments count, as the landscape measured them.
  const lifeStarts = persons.map((person) => person.life?.start).filter(Number.isFinite);
  const ends = events.map((event) => event.end ?? event.start).filter(Number.isFinite).sort((a, b) => a - b); const starts = events.map((event) => event.start).filter(Number.isFinite);
  const present = data.window?.end ?? ends[Math.floor((ends.length - 1) * 0.9)] ?? 1; const earliest = Math.min(...starts, ...lifeStarts, present - 1);
  const t0 = data.window ? Math.min(data.window.start, ...lifeStarts) : earliest; const pad = (present - t0) * 0.02; const domain = [t0 - pad, present + pad];
  const deep = present - earliest > 400; const uMax = Math.log10(1 + present - earliest);
  const P = deep ? (t) => Math.min(1.02, 1 - Math.log10(1 + Math.max(0, present - t)) / uMax) : (t) => (t - domain[0]) / (domain[1] - domain[0]);
  const sigma = (domain[1] - domain[0]) / 160; const sigmaP = 1 / 170;
  const born = (items) => Math.min(...items.map((item) => { const made = madeAt(item); return Number.isFinite(made) ? made : Infinity; }));
  const firstTime = (times) => { const dated = times.filter(Number.isFinite); return dated.length ? Math.min(...dated) : null; };
  // Named paths begin at their first recorded sample and hold their last value, as in Processes.
  const namedRows = (person) => fieldRows().filter((row) => (person ? ownerOf(row.measure) === person : !ownerOf(row.measure))).map((row) => ({
    id: `named:${row.measure.id}`, label: NAMES[row.measure.id], kind: 'named', flat: row.measure.points.every((point) => point.v === row.measure.points[0].v), amp: 0.8, born: bornAt(row.measure), firstTime: row.measure.points[0].t,
    recipe: () => { const samples = new Float32Array(TNX); const first = row.measure.points[0].t;
      for (let i = 0; i < TNX; i += 1) { if (terrain.ts[Math.max(0, i - 1)] < first) continue; samples[i] = row.height(terrain.ts[i]) / AMP; }
      return samples; } }));
  // Positive vertices wait until the previous vertex reaches a source's start, so a triangle cannot slope backward across it.
  // The sampled terrain may therefore begin up to one cell late; it never anticipates a dated source.
  // A row's height at each sample comes from a recipe run over the samples of the years on screen.
  const rows = [];
  const plateau = (samples, start, end, height) => { if (!Number.isFinite(start)) return; const b = fracOf(F, Number.isFinite(end) ? end : start);
    for (let i = 0; i < TNX; i += 1) { if (terrain.ts[Math.max(0, i - 1)] < start) continue; const q = terrain.ps[i]; const d = q > b ? q - b : 0; const v = height * Math.exp(-(d * d) / (2 * sigmaP * sigmaP)); if (v > samples[i]) samples[i] = v; } };
  const density = (ids, cutWeight = 0.35) => { const samples = new Float32Array(TNX);
    for (const id of ids) { const event = byEvent.get(id); if (!event || !Number.isFinite(event.start)) continue; const weight = 1 + cutWeight * (event.cuts ?? 0); const b = fracOf(F, Number.isFinite(event.end) ? event.end : event.start);
      for (let i = 0; i < TNX; i += 1) { if (terrain.ts[Math.max(0, i - 1)] < event.start) continue; const q = terrain.ps[i]; const d = q > b ? q - b : 0; if (d < sigmaP * 6) samples[i] += weight * Math.exp(-(d * d) / (2 * sigmaP * sigmaP)); } }
    const max = Math.max(...samples, 1e-6); for (let i = 0; i < TNX; i += 1) samples[i] /= max; return samples; };
  persons.forEach((person, order) => {
    const hue = HUES[order % HUES.length]; const owner = { id: person.id, label: person.name, hue };
    rows.push({ id: `${person.id}:life`, label: 'life, periods and shocks', group: owner, hue, kind: 'life', firstTime: firstTime([...person.periods.map((period) => period.start), ...person.arcs.map((arc) => arc.focal)]), born: born([person.life?.born, ...person.periods.map((period) => period.born), ...person.arcs.map((arc) => arc.born)]),
      recipe: () => { const life = new Float32Array(TNX); for (const period of person.periods) plateau(life, period.start, period.end, 0.28);
        for (const arc of person.arcs) { if (!Number.isFinite(arc.focal)) continue; const fall = Math.max((arc.adaptationEnd ?? arc.focal) - arc.focal, sigma * 2);
          for (let i = 0; i < TNX; i += 1) { if (terrain.ts[Math.max(0, i - 1)] < arc.focal) continue; const d = terrain.ts[i] - arc.focal; const v = Math.exp(-d / fall); if (v > life[i]) life[i] = v; } }
        return life; } });
    for (const row of namedRows(person)) rows.push({ ...row, group: owner, hue });
    for (const process of person.processes ?? []) {
      const ids = descendants(process.eventId); if (!ids.length) continue;
      rows.push({ id: process.eventId, label: clip(String(process.what ?? '').replace(/^.*?\bis\b\s*/i, ''), 34) || process.eventId.split('.').at(-1), group: owner, hue, kind: 'process', ids, firstTime: firstTime(ids.map((id) => byEvent.get(id)?.start)), born: born(ids.map((id) => byEvent.get(id)?.born)), recipe: () => density(ids) });
    }
    for (const series of person.series ?? []) {
      const counts = new Map(); for (const point of series.points) { const key = point.answers[0]?.key; if (key) counts.set(key, (counts.get(key) ?? 0) + 1); }
      const key = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0]; if (!key) continue;
      const points = series.points.filter((point) => Number.isFinite(point.t)).map((point) => ({ t: point.t, v: point.answers.find((answer) => answer.key === key)?.weight ?? 0 })).sort((a, b) => a.t - b.t); if (!points.length) continue;
      rows.push({ id: `${person.id}:${series.question}`, label: `${series.kind}: ${clip(key.replace(/[_.-]+/g, ' '), 22)}`, group: owner, hue, kind: 'series', firstTime: points[0].t, born: born(series.points.map((point) => point.born)),
        recipe: () => { const samples = new Float32Array(TNX);
          if (points.length === 1) plateau(samples, points[0].t, points[0].t + sigma * 20, points[0].v);
          else for (let i = 0; i < TNX; i += 1) { const t = terrain.ts[i]; if (terrain.ts[Math.max(0, i - 1)] < points[0].t) continue; const next = points.findIndex((point) => point.t > t);
            if (next < 0) samples[i] = points.at(-1).v; else { const a = points[next - 1]; const b = points[next]; const f = (t - a.t) / Math.max(1e-9, b.t - a.t); samples[i] = a.v + (b.v - a.v) * (0.5 - Math.cos(Math.PI * f) / 2); } }
          return samples; } });
    }
  });
  const worldNamed = namedRows(null);
  // The world's long developments: each Event outside the lives, long on the landscape's own axis, with what happens inside it.
  const owned = new Set(persons.flatMap((person) => [person.life?.eventId, ...person.periods.map((period) => period.eventId), ...person.arcs.map((arc) => arc.eventId), ...(person.processes ?? []).map((process) => process.eventId)]).filter(Boolean));
  const inLives = new Set(persons.flatMap((person) => (person.life ? [person.life.eventId, ...descendants(person.life.eventId)] : [])));
  const span = domain[1] - domain[0]; const world = { id: 'world', label: 'The world', hue: WORLD };
  const tops = events.filter((event) => !owned.has(event.id) && !inLives.has(event.id) && Number.isFinite(event.start) && Number.isFinite(event.end) && P(event.end) - P(event.start) > 0.02 && (event.end - event.start) < span * 3)
    .map((event) => ({ event, ids: [event.id, ...descendants(event.id)] })).sort((a, b) => (b.event.end - b.event.start) - (a.event.end - a.event.start)).slice(0, 12);
  rows.unshift(...worldNamed.map((row) => ({ ...row, group: world, hue: WORLD })), ...tops.map(({ event, ids }) => ({ id: event.id, label: clip(event.label, 34), name: shortName(event.label), group: world, hue: WORLD, kind: 'world', amp: 0.6, ids, firstTime: event.start, born: born(ids.map((id) => byEvent.get(id)?.born)),
    recipe: () => { const inside = ids.slice(1); const samples = inside.length ? density(inside, 0.2) : new Float32Array(TNX); for (let i = 0; i < TNX; i += 1) samples[i] *= 0.9; plateau(samples, event.start, event.end, 0.16); return samples; } })));
  let zz = 0; let last = null; for (const row of rows) { if (last && last !== row.group.id) zz += TGAP; row.z = zz; zz += TROW; last = row.group.id; }
  const depth = Math.max(zz - TROW, 1); for (const row of rows) { row.z -= depth / 2; row.scale = 1; row.target = 1; row.color = new THREE.Color(row.hue); }
  Object.assign(terrain, { rows, depth, zMin: -depth / 2 - TROW * 1.5, zMax: depth / 2 + TROW * 1.5, byEvent, P, events });
  terrain.ts = new Float64Array(TNX); terrain.ps = new Float64Array(TNX);
  // The ground: one heightfield, every row a ridge along it, clipped at the story's moment while it plays.
  terrain.clip = new THREE.Plane(new THREE.Vector3(-1, 0, 0), LENGTH); renderer.localClippingEnabled = true;
  const NZ = Math.max(8, Math.ceil(((terrain.zMax - terrain.zMin) / TROW) * 5));
  const geometry = new THREE.PlaneGeometry(LENGTH, terrain.zMax - terrain.zMin, TNX - 1, NZ - 1); geometry.rotateX(-Math.PI / 2); geometry.translate(0, 0, (terrain.zMin + terrain.zMax) / 2);
  geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(TNX * NZ * 3), 3));
  terrain.mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.15, emissive: new THREE.Color('#0a0c12'), clippingPlanes: [terrain.clip] })); group.add(terrain.mesh);
  const zAt = (j) => terrain.zMin + (j / (NZ - 1)) * (terrain.zMax - terrain.zMin);
  for (const row of rows) {
    row.reach = []; for (let j = 0; j < NZ; j += 1) { const d = (zAt(j) - row.z) / (TROW * 0.42); const w = Math.exp(-d * d); if (w > 0.01) row.reach.push([j, w]); }
    const line = new THREE.BufferGeometry(); line.setAttribute('position', new THREE.BufferAttribute(new Float32Array(TNX * 3), 3));
    row.ridge = new THREE.Line(line, new THREE.LineBasicMaterial({ color: row.color, transparent: true, opacity: row.kind === 'world' ? 0.55 : 0.9, blending: THREE.AdditiveBlending, depthWrite: false, clippingPlanes: [terrain.clip] }));
    row.ridge.frustumCulled = false; row.ridge.userData.row = row; group.add(row.ridge);
  }
  // What the ridges are and what their height means, block by block on the right; whose they are on the left.
  const SECTION = { named: ['named processes', 'each on its own scale, as the processes show them'], life: ['life & shocks', 'plateaus are periods, peaks are shocks'], process: ['life processes', 'how much happens in each'], series: ['wants · feels · expects', 'share of the main answer'], world: [data.people.length ? 'long developments' : 'Events', 'how much happens inside each'] };
  const sections = new Map(); for (const row of rows) { const key = `${row.group.id}|${row.kind}`; if (!sections.has(key)) sections.set(key, { kind: row.kind, zs: [] }); sections.get(key).zs.push(row.z); }
  terrain.sectionNames = [...sections.values()].map((section) => {
    const [name, meaning] = SECTION[section.kind] ?? [section.kind, '']; const element = document.createElement('div'); element.className = 'label section';
    const body = document.createElement('div'); body.className = 'body'; const head = document.createElement('b'); head.textContent = `${section.zs.length > 1 ? `${section.zs.length} ` : ''}${name}`;
    const note = document.createElement('span'); note.textContent = meaning; body.append(head, note); element.append(body);
    const object = new CSS2DObject(element); object.position.set(LENGTH / 2 + 1.7, 0.3, (Math.min(...section.zs) + Math.max(...section.zs)) / 2); object.center.set(0, 0.5); group.add(object); return { object, inner: body };
  });
  terrain.ridgeNames = rows.length <= 14 ? rows.map((row) => { const element = document.createElement('div'); element.className = 'label ridge-name'; const inner = document.createElement('span'); inner.textContent = row.name ?? row.label; element.append(inner);
    const object = new CSS2DObject(element); object.center.set(0, 1); group.add(object); return { object, inner, row }; }) : [];
  const owners = new Map(); for (const row of rows) { if (!owners.has(row.group.id)) owners.set(row.group.id, { ...row.group, zs: [] }); owners.get(row.group.id).zs.push(row.z); }
  terrain.groupNames = [...owners.values()].map((owner) => {
    const z = (Math.min(...owner.zs) + Math.max(...owner.zs)) / 2; const name = label('group', owner.label, new THREE.Vector3(-LENGTH / 2 - 1.8, 0.5, z), [1, 0.5], group); name.element.style.color = owner.hue;
    const count = label('group-count', `${owner.zs.length} functions`, new THREE.Vector3(-LENGTH / 2 - 1.8, -1.4, z), [1, 0.5], group); return [name, count];
  }).flat();
  // Events as beams of light on the ridge of the process or development they happen in, decisions as diamonds above each life.
  const rowOfEvent = new Map(); for (const row of rows) if (row.ids) for (const id of row.ids) if (!rowOfEvent.has(id)) rowOfEvent.set(id, row);
  const beamGeometry = new THREE.CylinderGeometry(0.035 * TS, 0.035 * TS, 1, 6); beamGeometry.translate(0, 0.5, 0);
  terrain.beams = []; terrain.beamOf = new Map();
  terrain.arcs = new Lines(); field.remove(terrain.arcs.object); group.add(terrain.arcs.object);
  for (const event of events) {
    const row = rowOfEvent.get(event.id); if (!row || !Number.isFinite(event.start)) continue; if (Number.isFinite(event.end) && P(event.end) - P(event.start) > 0.2) continue;
    const beam = new THREE.Mesh(beamGeometry, new THREE.MeshBasicMaterial({ color: row.color, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }));
    beam.scale.y = (0.8 + Math.min(4, (event.cuts ?? 0) * 0.9)) * TS; beam.userData = { event, row, t: event.start, born: bornAt(event) }; group.add(beam); terrain.beams.push(beam); terrain.beamOf.set(event.id, beam);
  }
  const gem = new THREE.OctahedronGeometry(0.42 * TS);
  for (const [order, person] of persons.entries()) {
    const lifeRow = rows.find((row) => row.id === `${person.id}:life`); if (!lifeRow) continue;
    for (const decision of person.decisions) {
      if (!Number.isFinite(decision.t)) continue; const hue = HUES[order % HUES.length];
      const mesh = new THREE.Mesh(gem, new THREE.MeshStandardMaterial({ color: hue, emissive: new THREE.Color(hue), emissiveIntensity: decision.drawn ? 1.6 : 0.4, roughness: 0.3 }));
      mesh.userData = { decision, row: lifeRow, t: decision.t, born: bornAt(decision), y: TAMP + 1.2 * TS }; group.add(mesh); terrain.beams.push(mesh);
    }
  }
  // The mind above: each note and passage over the moment it is first about, on the side of whose moment it is. The
  // projected owner takes precedence; otherwise the process row or life supplies it. Other dated moments use the world. Notes
  // about no dated moment keep a lane of their own beyond the world's side, rather than settling over the last person.
  const zOf = new Map(); for (const owner of owners.values()) zOf.set(owner.id, (Math.min(...owner.zs) + Math.max(...owner.zs)) / 2);
  const lifeOf = new Map(); for (const person of persons) if (person.life?.eventId) for (const id of [person.life.eventId, ...descendants(person.life.eventId)]) if (!lifeOf.has(id)) lifeOf.set(id, person.id);
  const home = new Map(); for (const edge of data.graph.edges) { const event = edge.target.anchor ? byEvent.get(edge.target.event ?? edge.target.anchor) : null; if (event && Number.isFinite(event.start) && !home.has(edge.source)) home.set(edge.source, { event, owner: event.owner ?? rowOfEvent.get(event.id)?.group.id ?? lifeOf.get(event.id) ?? 'world' }); }
  const bornTimes = data.graph.nodes.map((node) => bornAt(node)).filter(Number.isFinite); const minBorn = Math.min(...bornTimes, 0); const maxBorn = Math.max(...bornTimes, minBorn + 1);
  const undatedLane = (rows.length ? Math.min(...rows.map((row) => row.z)) : 0) - TROW;
  terrain.mind = data.graph.nodes.map((node, nodeIndex) => {
    const at = home.get(node.id); const z = at?.owner && zOf.has(at.owner) ? zOf.get(at.owner) : undatedLane;
    const hue = at?.owner && at.owner !== 'world' && zOf.has(at.owner) ? HUES[persons.findIndex((person) => person.id === at.owner) % HUES.length] : node.category === 'passage' ? '#fff6e0' : '#c9d4ff';
    const point = spark(hue, (node.category === 'passage' ? 1.6 : node.category === 'world' || node.category === 'director' ? 1.3 : 0.9) * TS);
    point.userData = { node, at, size: point.scale.x, born: bornAt(node), t: at ? at.event.start : -Infinity, z: z + (hashOf(`${node.id}z`) - 0.5) * 3 * TS, y: TAMP + 5 * TS + hashOf(`${node.id}y`) * 5 * TS + (node.category === 'passage' ? 3 * TS : 0),
      order: Number.isFinite(bornAt(node)) ? ((bornAt(node) - minBorn) / (maxBorn - minBorn)) - 0.5 : (nodeIndex + 0.5) / Math.max(1, data.graph.nodes.length) - 0.5, jitter: (hashOf(`${node.id}x`) - 0.5) * 1.2 * TS };
    group.add(point); return point;
  });
  terrain.threads = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(terrain.mind.length * 6), 3)), new THREE.LineBasicMaterial({ color: '#8ea2d8', transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false }));
  terrain.threads.frustumCulled = false; group.add(terrain.threads);
}
// Lay the terrain over the years on screen: every row's samples again, and each beam, diamond and note in its place.
function layTerrain() {
  if (!terrain.built) return;
  for (let i = 0; i < TNX; i += 1) { const u = i / (TNX - 1); terrain.ps[i] = u; terrain.ts[i] = F.w ? timeAtX((u - 0.5) * LENGTH) : F.a + u * F.s; }
  for (const row of terrain.rows) row.samples = row.recipe();
  for (const beam of terrain.beams) { const { t, row, y } = beam.userData; beam.userData.inWindow = inView(t); beam.position.set(X(Math.max(F.a, Math.min(F.b, t))), y ?? 0, row.z); }
  for (const point of terrain.mind) {
    const { at, z, y, order, jitter } = point.userData; const x = at ? X(Math.max(F.a, Math.min(F.b, at.event.start))) : order * LENGTH * 0.9; point.position.set(x + jitter, y, z);
    point.userData.inWindow = !at || inView(at.event.start); // like the beams: a note about a moment off screen does not pile at the edge
    point.userData.t = at ? at.event.start : timeAtX(x); // a note about no moment arrives when the play reaches where it stands
  }
  heightsTerrain();
}
// Heights from each row's samples and how far it has risen; colour from the row that rises highest at each point.
function heightsTerrain() {
  // First activation can apply a retained playback time before layTerrain samples the new ridges.
  if (terrain.rows.some((row) => !row.samples)) return;
  const position = terrain.mesh.geometry.attributes.position; const colour = terrain.mesh.geometry.attributes.color; const count = position.count;
  const heights = new Float32Array(count); const winner = new Int32Array(count).fill(-1); const best = new Float32Array(count);
  terrain.rows.forEach((row, r) => { const scale = row.scale * (row.amp ?? 1); if (scale <= 0.001) return;
    for (const [j, w] of row.reach) for (let i = 0; i < TNX; i += 1) { const k = j * TNX + i; const h = row.samples[i] * w * scale; heights[k] += h; if (h > best[k]) { best[k] = h; winner[k] = r; } } });
  const dark = color('#0b0e15'); const mix = new THREE.Color();
  for (let k = 0; k < count; k += 1) { const h = Math.min(1.25, heights[k]); position.setY(k, h * TAMP); const r = winner[k]; if (r < 0) { colour.setXYZ(k, dark.r, dark.g, dark.b); continue; } mix.copy(dark).lerp(terrain.rows[r].color, Math.min(1, 0.18 + h * 0.9)); colour.setXYZ(k, mix.r, mix.g, mix.b); }
  position.needsUpdate = true; colour.needsUpdate = true; terrain.mesh.geometry.computeVertexNormals(); terrain.mesh.geometry.computeBoundingSphere();
  for (const row of terrain.rows) {
    const scale = row.scale * (row.amp ?? 1); const line = row.ridge.geometry.attributes.position;
    for (let i = 0; i < TNX; i += 1) line.setXYZ(i, -LENGTH / 2 + (i / (TNX - 1)) * LENGTH, row.samples[i] * scale * TAMP + 0.06, row.z);
    line.needsUpdate = true; row.ridge.visible = scale > 0.01;
  }
  syncTerrainLabels();
}
function syncTerrainLabels() {
  for (const name of terrain.ridgeNames) {
    // A small model names every ridge before its samples are taken; a name waits for its ridge.
    if (!name.row.samples) { name.object.visible = false; continue; }
    const first = name.row.samples.findIndex((value) => value > 0.05);
    name.object.visible = first >= 0 && name.row.scale > 0.35 && shownByPlay(Math.max(name.row.firstTime ?? -Infinity, terrain.ts[first]), name.row.born);
    if (first >= 0) name.object.position.set(-LENGTH / 2 + (first / (TNX - 1)) * LENGTH, name.row.samples[first] * TAMP * (name.row.amp ?? 1) * name.row.scale + 1.1 * TS, name.row.z);
  }
}
function drawTerrainNoteLinks() {
  const positions = terrain.threads.geometry.attributes.position; let n = 0;
  if (opt.edges && opt.show.has('notes')) for (const point of terrain.mind) {
    const { at, z } = point.userData;
    if (!point.visible || !at || !inView(at.event.start, 0.3) || !shownByPlay(at.event.start, bornAt(at.event))) continue;
    positions.array.set([point.position.x, point.position.y, point.position.z, X(Math.max(F.a, Math.min(F.b, at.event.start))), 0.3, z], n * 6); n += 1;
  }
  terrain.threadCount = n; positions.needsUpdate = true; terrain.threads.geometry.setDrawRange(0, n * 2); terrain.threads.visible = n > 0;
}
// What shows at the play's position: in the story's years the ground up to its moment, in the construction what the agent had made.
function applyTerrain() {
  if (!terrain.built || !terrain.on) return;
  const construction = building(); const whole = construction || (atEnd && !playing);
  terrain.clip.constant = whole ? LENGTH : X(Math.max(F.a, Math.min(F.b, now)));
  // Details choose here as in the processes: the named processes, the events, the decisions, the thoughts and the causal links.
  let hideFuture = false;
  for (const row of terrain.rows) {
    const arrived = shownByPlay(row.firstTime, row.born);
    row.target = !arrived || (row.kind === 'named' && (!opt.show.has('processes') || (opt.hideFlat && row.flat))) ? 0 : 1;
    if (!arrived && row.scale !== 0) { row.scale = 0; hideFuture = true; }
  }
  if (hideFuture) heightsTerrain();
  const events2 = opt.show.has('threads') || opt.show.has('events'); const thoughts = opt.show.has('notes');
  for (const beam of terrain.beams) beam.visible = beam.userData.inWindow && shownByPlay(beam.userData.t, beam.userData.born) && (beam.userData.decision ? opt.show.has('decisions') : events2);
  for (const point of terrain.mind) {
    const selected = point.userData.node.id === selectedPart?.unit.id;
    point.visible = thoughts && (selected || (point.userData.inWindow !== false && !(opt.hideUndated && undatedNote(point.userData.node.id)) && (construction ? point.userData.born <= tau : whole || point.userData.t <= now)));
    point.scale.setScalar(point.userData.size * (selected ? 1.8 : 1));
  }
  drawTerrainNoteLinks(); syncTerrainLabels(); hoveredAt = null;
  drawTerrainArcs();
}
// The number a ridge stands for where the pointer is: a named process's displayed value, a series' share of its main answer, a
// life's level (1 at a shock's height, 0.28 through a period), or how busy a process or development is against its busiest.
function terrainNumber(row, t, u) {
  const sample = row.samples?.[Math.max(0, Math.min(TNX - 1, Math.round(u * (TNX - 1))))] ?? 0;
  if (row.kind === 'named') { const field2 = rowOf.get(row.id.slice(6)); if (field2) return [...measureValueLines(field2, t), ['a', `Unit: ${field2.measure.unit ?? 'not given'}`]]; }
  if (row.kind === 'series') return [['num', `${Math.round(sample * 100)}%`], ['a', 'The share of its main answer at this moment']];
  if (row.kind === 'life') return [['num', sample.toFixed(2)], ['a', '1 is a shock at its height, 0.28 a period of the life']];
  return [['num', `${Math.round(sample * 100)}%`], ['a', 'How much happens in it here, against its busiest moment']];
}
// Causal links over the terrain: from the top of one event's beam to the other's, else from where the life it belongs to stands.
function terrainPoint(event) {
  if (event.reading) return null; // the terrain draws the world and the lives, not the readings
  const beam = terrain.beamOf.get(event.id); if (beam) return new THREE.Vector3(beam.position.x, beam.scale.y, beam.position.z);
  const row = terrain.rows.find((item) => item.id === `${event.owner}:life`); if (!row?.samples) return null; const t = Math.max(F.a, Math.min(F.b, event.start));
  const i = Math.max(0, Math.min(TNX - 1, Math.round(fracOf(F, t) * (TNX - 1)))); return new THREE.Vector3(X(t), row.samples[i] * row.scale * (row.amp ?? 1) * TAMP + 0.3, row.z);
}
let terrainArcTargets = [];
function drawTerrainArcs() {
  const buffer = terrain.arcs; buffer.begin(); terrainArcTargets = [];
  if (opt.edges && opt.show.has('causal')) for (const relation of causalAll) {
    const context = Boolean(opt.curation?.relations.size && !opt.curation.relations.has(relation.id)); // faint, as in the time view
    const source = linkEnd(relation.source); const target = linkEnd(relation.target);
    if (!inView(source.start, 0.05) || !inView(target.start, 0.05) || !seen(relation, Math.max(source.start, target.start))
      || !shownByPlay(source.start, bornAt(source)) || !shownByPlay(target.start, bornAt(target))) continue;
    const a = terrainPoint(source); const b = terrainPoint(target); if (!a || !b) continue; const lit4 = litArc?.relation === relation; const c = lit4 ? WHITE : color(KIND[relation.kind] ?? '#9a9a9a');
    const mid = new THREE.Vector3((a.x + b.x) / 2, Math.max(a.y, b.y) + 2 * TS + Math.abs(b.x - a.x) * 0.1, (a.z + b.z) / 2); const pts = new THREE.QuadraticBezierCurve3(a, mid, b).getPoints(32);
    for (let i = 1; i < pts.length; i += 1) buffer.add(pts[i - 1].x, pts[i - 1].y, pts[i - 1].z, pts[i].x, pts[i].y, pts[i].z, c, lit4 ? 1 : context ? 0.2 : 0.75);
    terrainArcTargets.push({ kind: 'arc', relation, source, target, pts: pts.filter((_, i) => i % 3 === 0 || i === pts.length - 1) });
  }
  buffer.end();
}
// Terrain labels that would cover the time marks, the panels or each other lift a little; the rest wait for the pointer.
function declutterTerrain() {
  const placed = []; const panels = panelBoxes();
  const under = (r) => panels.some((p) => r.left < p.right && r.right > p.left && r.top < p.bottom && r.bottom > p.top);
  for (const el of labels.domElement.querySelectorAll('.label.year, .label.group, .label.group-count')) { el.style.opacity = ''; const r = el.getBoundingClientRect(); if (!r.width) continue; if (under(r)) { el.style.opacity = '0'; continue; } placed.push(r); }
  placed.push(...panels);
  for (const list of [terrain.sectionNames, terrain.ridgeNames]) {
    const items = []; for (const item of list) { if (!item.object.visible) continue; const r = item.object.element.getBoundingClientRect(); if (r.width) items.push([item, r]); }
    items.sort((a, b) => b[1].bottom - a[1].bottom);
    for (const [item, r] of items) { let lift = 0; const hit = () => placed.some((p) => r.left < p.right + 6 && r.right > p.left - 6 && r.top - lift < p.bottom + 1 && r.bottom - lift > p.top - 1);
      while (lift <= 64 && hit()) lift += 3; const fits = lift <= 64; item.inner.style.transform = `translateY(${-lift}px)`; item.inner.style.opacity = fits ? '' : '0'; if (fits) placed.push({ left: r.left, right: r.right, top: r.top - lift, bottom: r.bottom - lift }); }
  }
}

// How to show the run: its processes in one field (as the stage showed them), its tree in layers, or every function as
// terrain (as the landscape showed it). Each field keeps where its camera was.
function setLayout(layout) {
  if (globalThis.window?.modelViewer && window.modelViewer.getState().view !== layout) return window.modelViewer.switchView(layout);
  if (layout === opt.layout) return; const toTerrain = layout === 'terrain'; const switching = toTerrain !== terrain.on;
  if (switching && opt.camera !== 'locked') poses[fieldKey()] = { position: camera.position.clone(), target: controls.target.clone() };
  opt.layout = layout; blend.to = layout === 'layers' ? 1 : 0;
  applyLayoutDefaults(); showThoughts(opt.show.has('notes'), false);
  if (switching) {
    showTerrain(toTerrain);
    if (opt.camera !== 'locked') { const back = poses[fieldKey()] ?? homeOf(fieldKey()); camera.position.copy(back.position); controls.target.copy(back.target); if (!toTerrain && !poses.field) framed = HOME_FRAME; }
  }
  computeLayout(); syncPanel(); syncURL(true);
}
function showTerrain(on) {
  if (on && !terrain.built) { buildTerrain(); const d = terrain.depth; terrain.home = { position: new THREE.Vector3(-LENGTH * 0.36, 47 * TS, d * 0.62 + 56 * TS), target: new THREE.Vector3(12 * TS, 2 * TS, d * 0.05) }; terrain.homeDistance = terrain.home.position.distanceTo(terrain.home.target); }
  terrain.on = on; if (terrain.group) terrain.group.visible = on; field.visible = !on;
  renderer.toneMapping = on ? THREE.ACESFilmicToneMapping : THREE.NoToneMapping; renderer.toneMappingExposure = on ? 1.05 : 1;
  applyShine();
  if (opt.camera !== 'locked') { camera.fov = on ? 42 : 40; scene.fog.density = on ? TFOG : FOG; camera.updateProjectionMatrix(); }
  for (const id of ['depth-section', 'lenses-section']) document.getElementById(id).hidden = on || (id === 'lenses-section' && !lensList.length) || (id === 'depth-section' && !hasTree);
  for (const row of document.querySelectorAll('#kinds .toggle')) row.hidden = on && !TERRAIN_KINDS.has(row.dataset.key);
  if (!on) highlightRow(null); tip.hidden = true; statsShown = null; hud(); relayout = true; dirty = true;
}
// Hover on the terrain: what a beam, diamond or light is, else the ridge under the pointer and its time; that ridge stands out.
const ray = new THREE.Raycaster(); const ndc = new THREE.Vector2(); let terrainLit = null; let hoveredAt = null;
function highlightRow(row) {
  if (row === terrainLit || !terrain.built) return; terrainLit = row;
  for (const other of terrain.rows) other.ridge.material.opacity = !row ? (other.kind === 'world' ? 0.55 : 0.9) : other === row ? 1 : 0.18;
  terrain.mesh.material.transparent = Boolean(row); terrain.mesh.material.opacity = row ? 0.55 : 1; terrain.mesh.material.needsUpdate = true;
}
function hoverTerrain() {
  if (!pointerAt) { highlightRow(null); hoveredAt = null; return; }
  if (hoveredAt && hoveredAt.x === pointerAt.x && hoveredAt.y === pointerAt.y) return; hoveredAt = { ...pointerAt };
  // A causal link under the pointer first, as in the processes.
  let arc = null; let bestArc = 8; for (const target of terrainArcTargets) for (let i = 1; i < target.pts.length; i += 1) { const a = screen(target.pts[i - 1].x, target.pts[i - 1].y, target.pts[i - 1].z); const b = screen(target.pts[i].x, target.pts[i].y, target.pts[i].z); if (!a.ok || !b.ok) continue; const d = distToSeg(pointerAt, a, b); if (d < bestArc) { bestArc = d; arc = target; } }
  if (arc !== litArc) { litArc = arc; drawTerrainArcs(); }
  if (arc) { highlightRow(null); hoveredTarget = arc; renderer.domElement.style.cursor = 'help'; tip.replaceChildren(...arcLines(arc).map(([cls, text]) => tipLine(cls, text))); placeTip(); return; }
  ndc.set((pointerAt.x / innerWidth) * 2 - 1, -(pointerAt.y / innerHeight) * 2 + 1); ray.setFromCamera(ndc, camera);
  const lines = []; let row = null;
  const hit = ray.intersectObjects([...terrain.beams, ...terrain.mind].filter((item) => item.visible), false)[0];
  if (hit) {
    const u = hit.object.userData; row = u.row ?? null; hoveredTarget = hit.object;
    if (u.event) lines.push(['v', u.event.label], ['m', timeText(u.event.start, 2)], ['m', clip(u.event.description, 260)]);
    else if (u.decision) lines.push(['k', 'A decision'], ['v', u.decision.question], ...(u.decision.answers ?? []).slice(0, 5).map((answer) => ['m', `${Math.round(answer.weight * 100)}%  ${answer.key.replace(/[_.-]+/g, ' ')}${u.decision.drawn?.realized === answer.key ? '  ← drawn' : ''}`]));
    else if (u.node) lines.push(['k', kindWords(NOTE[u.node.category]?.[0] ?? u.node.category, typeWord(u.node.type, u.node.category))], ['v', u.node.title || clip(u.node.text, 90)], ['m', clip(u.node.text, 360)]);
  } else {
    const ground = ray.intersectObject(terrain.mesh, false)[0];
    if (ground) { const u = ground.point.x / LENGTH + 0.5; const t = timeAt(F, u);
      if (shownByPlay(t, -Infinity)) row = terrain.rows.filter((item) => item.scale > 0.01 && item.target > 0 && (item.firstTime == null || t >= item.firstTime) && shownByPlay(item.firstTime, item.born))
        .reduce((best, other) => (Math.abs(other.z - ground.point.z) < Math.abs((best?.z ?? Infinity) - ground.point.z) ? other : best), null);
      if (row) { lines.push(['k', row.group.label], ['v', row.label], ...terrainNumber(row, t, u), ['m', timeText(t, 2)]); } }
  }
  highlightRow(row);
  if (!lines.length) { tip.hidden = true; renderer.domElement.style.cursor = ''; return; }
  tip.replaceChildren(...lines.filter(([, text]) => text).map(([cls, text]) => tipLine(cls, text))); renderer.domElement.style.cursor = 'help'; placeTip();
}

// ---- playing: the story's years, or the model's construction ------------------------------------------------------------------
// Story time sweeps the years on screen, as the view always did. The construction replays the order the agent built the
// model and the graph, step by step, as the landscape replays it: the idle stretches between its calls are shortened.
const stepClock = (step) => (constructionByClock ? Date.parse(step.at) : step.order);
const steps = (data.steps ?? []).filter((step) => Number.isFinite(stepClock(step)));
const stepTimes = steps.map(stepClock).sort((a, b) => a - b);
const C0 = stepTimes[0] ?? 0; const C1 = stepTimes.at(-1) ?? 1;
const activeClock = (() => {
  const sorted = [...new Set(stepTimes)]; const marks = [[sorted[0] ?? 0, 0]];
  for (let i = 1; i < sorted.length; i += 1) { const gap = sorted[i] - sorted[i - 1]; marks.push([sorted[i], marks[i - 1][1] + Math.min(gap, gap > 300000 ? 60000 : 300000)]); }
  const f = (t) => { if (t <= marks[0][0]) return 0; for (let i = 1; i < marks.length; i += 1) if (t <= marks[i][0]) { const [a, va] = marks[i - 1]; const [b, vb] = marks[i]; return va + ((t - a) / (b - a || 1)) * (vb - va); } return marks.at(-1)[1]; };
  f.invert = (v) => { if (v <= 0) return marks[0][0]; for (let i = 1; i < marks.length; i += 1) if (v <= marks[i][1]) { const [a, va] = marks[i - 1]; const [b, vb] = marks[i]; return a + ((v - va) / (vb - va || 1)) * (b - a); } return marks.at(-1)[0]; };
  f.total = marks.at(-1)[1] || 1; return f;
})();
let now = T1; let atEnd = true; let tau = C1; let playing = false; let timer = null;
const building = () => opt.mode === 'construction';
// Whether an item shows at the play position: in story time once its moment has come, in the construction once it was made.
const playbackClock = (born = -Infinity) => ({ construction: building(), overview: atEnd && !playing, now, tau, born });
const shownByPlay = (t, born) => isPlaybackVisible(t, playbackClock(born));
const seen = (item, t) => shownByPlay(t, bornAt(item));
const month = (t) => calendarTime && t < 1 ? yearText(calendarYearOf(t, data.timeUnit)) : calendarTime ? dateOf(t).toLocaleString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }) : nativeTimeText(t, data.timeUnit);
// A moment in words: a month and year across history, a year before it, years ago in deep time.
const momentText = (t) => (!calendarTime || PRESENT - t >= 5000 ? timeText(t) : t < 1000 ? yearText(calendarYearOf(t, data.timeUnit)) : month(t));
const setText = (id, text) => { const element = document.getElementById(id); if (element.textContent !== text) element.textContent = text; };
// Words without their markdown: a heading on a line of its own goes, a heading run into its text keeps its words.
const plain = (text) => String(text ?? '').replace(/^#{1,4}\s+[^\n]*\n/gm, ' ').replace(/^#{1,4}\s+/gm, '').replace(/[*_]{1,2}([^*_]+)[*_]{1,2}/g, '$1').replace(/\s+/g, ' ').trim();
const NOTE_NAMES = { root: 'Document', passage: 'Prose', thought: 'Thought', world: 'World stage', director: 'Director' };
const unitOf = new Map((data.story?.units ?? []).map((unit) => [unit.id, unit]));
// The numbers at the top: the story's totals, or, in the construction, what the agent had made so far.
let statsShown = null;
function syncProcessDataHint() {
  const hint = document.getElementById('process-data-hint');
  if (!hint) return;
  // Inspect source rows, not their filtered layout or playback samples. Hidden
  // and constant curves still contain recorded values; neither means missing data.
  const hasCurves = rows.some((row) => row.measure.points.length >= 2);
  const hasSpans = treeEvents.some((event) => event.reach?.length === 2 && event.reach.every(Number.isFinite));
  hint.hidden = !temporalActive || !['together', 'layers'].includes(opt.layout) || !hasSpans || hasCurves;
}
function syncEveryRowHint() {
  const hint = document.getElementById('every-row-hint');
  if (hint) hint.hidden = !temporalActive || !['together', 'layers'].includes(opt.layout) || !opt.rowsFallback;
}
function showStats() {
  syncProcessDataHint(); syncEveryRowHint();
  const made = (item) => !building() || bornAt(item) <= tau;
  if (terrain.on) {
    const nodesMade = data.graph.nodes.filter(made);
    const cuts = data.people.flatMap((person) => [...person.series.flatMap((series) => series.points), ...person.decisions]), words = (nodes) => nodes.reduce((sum, node) => sum + (node.words ?? 0), 0);
    const counts = [['Events', terrain.events.filter(made).length], ['Cuts', cuts.filter(made).length, cuts.length > 0],
      ['Functions', terrain.rows.filter((row) => !building() || row.born <= tau).length], ['Thoughts', nodesMade.filter((node) => node.category !== 'passage').length, data.graph.nodes.some((node) => node.category !== 'passage')], ['Words of prose', words(nodesMade).toLocaleString('en-GB'), words(data.graph.nodes) > 0]];
    const html = counts.filter(([, , has = true]) => has).map(([name, value]) => tile(name, value)).join(''); if (html !== statsShown) { document.getElementById('stats').innerHTML = html; statsShown = html; } return;
  }
  const counts = [...(hasPaths ? [['Numerical curves', rows.filter((row) => boundedMeasure(row.measure) ? row.points.length >= 2 : made(row.measure)).length], ['Events moving them', inStoryThreads.filter((thread) => made(thread.userData.event)).length, inStoryThreads.length > 0]]
    : [['Events', treeEvents.filter(made).length], ['Process records', data.processes.filter(made).length]]), ['Causal links', causal.filter(made).length, causal.length > 0],
    ['Decisions drawn', decisions.filter((gem) => gem.userData.t >= T0 && gem.userData.t <= T1 && made(gem.userData.decision)).length, decisions.length > 0], ['Love or fear', lenses.filter((chip) => made(chip.userData)).length, lenses.length > 0]];
  const html = counts.filter(([, , has = true]) => has).map(([name, value]) => tile(name, value)).join(''); if (html !== statsShown) { document.getElementById('stats').innerHTML = html; statsShown = html; }
}
let readerShown = null;
function placeNativeValue(row, t) {
  const p = rowAt(row); const at = Math.max(F.a, Math.min(F.b, t));
  const right = fracOf(F, at) > 0.6;
  row.value.center.set(right ? 1 : 0, 0.5);
  row.value.position.set(X(at) + (right ? -0.7 : 0.7), p.y + heightAt(row, at) + 0.3, p.z);
}
function apply() {
  if (atEnd && !playing) now = F.b;
  const construction = building(); hoveredAt = null;
  let samplesChanged = false;
  for (const row of rows) if (updateRowSamples(row, construction, tau, atEnd && !playing)) samplesChanged = true;
  if (samplesChanged) { computeLayout(); for (const row of rows) layRow(row); }
  for (const row of rows) {
    const native = boundedMeasure(row.measure);
    row.riseTo = native ? (row.points.length >= 2 ? 1 : 0) : construction && bornAt(row.measure) > tau ? 0 : 1;
    if (row.wall.visible) {
      let upto = NX; if (!construction && !(atEnd && !playing)) { let lo = 0; let hi = NX; while (lo < hi) { const mid = (lo + hi) >> 1; if (row.sampleT[mid] <= now) lo = mid + 1; else hi = mid; } upto = lo; }
      if (construction && row.rise < 0.002 && row.riseTo === 0) upto = 0;
      row.wall.geometry.setDrawRange(0, Math.max(0, (upto - 1) * 6)); row.crest.geometry.setDrawRange(0, upto);
    }
    const t = Math.min(construction ? F.b : now, T1); const reading = row.measure.kind === 'cut-answer';
    // A reading series ends where its last interval ends; a sample series at its last sample.
    const last = reading ? row.points.reduce((latest, point) => (!latest || Math.max(point.t, point.end ?? point.t) >= Math.max(latest.t, latest.end ?? latest.t) ? point : latest), null) : row.points.at(-1);
    const lastEnd = last ? Math.max(last.t, reading ? last.end ?? last.t : last.t) : null;
    const afterLast = native && last && (reading ? t >= lastEnd : t > last.t);
    const value = rowValue(row, afterLast ? last.t : t);
    row.value.element.textContent = value === null ? '' : `${rowValueText(row, afterLast ? last.t : t)}${afterLast ? ' · last' : ''}`;
    row.value.element.title = afterLast ? (reading ? `Last reading: ${timeText(last.t, 1)} – ${timeText(lastEnd, 1)}. Nothing is drawn after it.` : `Last recorded sample: ${timeText(last.t, 1)}. No value is extrapolated after it.`)
      : reading ? 'The average over the interval of the reading shown here.' : native ? 'A ~ value is visual interpolation between recorded samples.' : '';
    if (native && last) placeNativeValue(row, afterLast ? last.t : t);
    // While the years play, every readout stands at the playhead; at the end a process's readout returns to the margin.
    else if (!construction && !(atEnd && !playing)) placeNativeValue(row, t);
    else { const p = rowAt(row); row.value.center.set(0, 0.5); row.value.position.set(LENGTH / 2 + 1.2, p.y + 0.8, p.z); }
    // Construction keeps an unmade process's name faintly; world playback waits for its first sample.
    const unmade = construction && !row.riseTo; const arrived = native ? row.points.length >= 2 && shownByPlay(row.points[0].t, -Infinity) : construction || shownByPlay(row.measure.points[0].t, bornAt(row.measure));
    row.name.visible = presence(row) > 0.5 && opt.show.has('processes') && arrived; row.value.visible = row.name.visible && value !== null && (!native || row.wall.visible);
    row.value.element.style.visibility = unmade ? 'hidden' : ''; row.name.element.style.opacity = unmade ? '0.3' : '';
  }
  syncSeriesCaptions();
  for (const entry of groupLabels) syncGroupLabel(entry);
  syncBigNames();
  for (const thread of threads) {
    const on = ((!opt.detailProjection || opt.detailProjection.eventIds.has(thread.userData.event.id)) && !opt.unimportant?.has(thread.userData.event.id)) && opt.show.has('threads') && inView(thread.userData.t, 0.2) && (construction ? bornAt(thread.userData.event) <= tau : thread.userData.t <= now) && thread.userData.touched.some((row) => row.wall.visible && rowValue(row, thread.userData.t) !== null);
    thread.visible = on; if (thread.userData.tag) thread.userData.tag.visible = on;
  }
  for (const gem of decisions) gem.visible = ((!opt.detailProjection || opt.detailProjection.eventIds.has(gem.userData.decision.eventId)) && !opt.unimportant?.has(gem.userData.decision.eventId)) && opt.show.has('decisions') && inView(gem.userData.t) && shownByPlay(gem.userData.t, bornAt(gem.userData.decision)) && gem.userData.placed;
  // Across the story's years the love-or-fear chips before them wait at their start, as they always did.
  for (const chip of lenses) chip.visible = ((!opt.detailProjection || opt.detailProjection.eventIds.has(chip.userData.eventId)) && !opt.unimportant?.has(chip.userData.eventId)) && opt.show.has('lovefear') && (isStory() || inView(chip.userData.t)) && shownByPlay(chip.userData.t, bornAt(chip.userData)) && chip.userData.placed;
  mind.visible = opt.show.has('notes');
  for (const light of notes) light.visible = light.userData.id === selectedPart?.unit.id || pinnedTarget === light || ((!opt.curation?.notes.size || opt.curation.notes.has(light.userData.id)) && !(opt.hideUndated && undatedNote(light.userData.id)) && (!opt.detailProjection || (noteScopeEvents.get(light.userData.id) ?? []).some((id) => opt.detailProjection.eventIds.has(id))) && (!opt.about || (noteScopeEvents.get(light.userData.id) ?? []).some((id) => opt.about.bound.has(id))) && (construction ? bornAt(light.userData) <= tau : light.userData.t <= now));
  sweep.position.x = xOf(now); sweep.visible = playing && !construction;
  const fill = construction ? activeClock(tau) / activeClock.total : fracOf(F, now);
  document.getElementById('fill').style.width = `${Math.max(0, Math.min(1, fill)) * 100}%`;
  if (construction) {
    if (captionBox) captionBox.hidden = false;
    setText('clock', constructionByClock ? `${new Date(tau).toISOString().slice(11, 19)} UTC · ${Math.round(activeClock(tau) / 60000)} minutes of work` : `Step ${steps.filter((item) => stepClock(item) <= tau).length} of ${steps.length}`);
    // The newest of the agent's own words: its reason for a revision, or the thought, stage or prose it wrote.
    // The step the caption names is the one made latest by playback time, at or before the playhead. The steps keep
    // the order they were made in, which the times a call log gives them need not follow; equal times keep that order.
    const step = steps.reduce((latest, item) => (item.label && stepClock(item) <= tau && (!latest || stepClock(item) >= stepClock(latest)) ? item : latest), null);
    const newest = data.graph.nodes.filter((node) => NOTE_NAMES[node.category] && madeAt(node.born) <= tau).sort((a, b) => madeAt(b.born) - madeAt(a.born))[0];
    if (newest && (!step || madeAt(newest.born) >= stepClock(step))) {
      const unit = unitOf.get(newest.id); setText('kind', unit?.title ? `${NOTE_NAMES[newest.category]} · ${unit.title}` : NOTE_NAMES[newest.category]);
      setText('text', clip(plain(unit?.text ?? newest.text) || plain(newest.title ?? unit?.title), 330));
    } else { setText('kind', step ? `The agent · ${step.kind === 'model' ? 'model' : 'story graph'} revision ${step.rev}` : 'The construction'); setText('text', clip(step?.label ?? '', 330)); }
  } else {
    const clockInset = calendarTime ? 0.01 : 0;
    setText('clock', isStory() ? month(Math.min(now, T1 - clockInset)) : momentText(Math.min(now, F.b - clockInset)));
    const drawn = (thread) => Math.max(thread.userData.t, F.a);
    const latest = threads.filter((thread) => thread.userData.t <= now && inView(thread.userData.t, 0.2) && (!opt.detailProjection || opt.detailProjection.eventIds.has(thread.userData.event.id)) && !opt.unimportant?.has(thread.userData.event.id)).sort((a, b) => drawn(b) - drawn(a))[0];
    const currentParts = partsNow().map((i) => storyParts[i]);
    const partCaption = currentParts.length === 1 ? `Part ${currentParts[0].n}: ${currentParts[0].title}`
      : currentParts.length ? `Parts ${currentParts.map((part) => part.n).join(', ')}` : '';
    setText('kind', `${latest ? momentText(drawn(latest)) : hasStory ? 'The story' : ''}${partCaption ? ` · ${partCaption}` : ''}`);
    setText('text', latest ? clip(`${latest.userData.event.label} ${latest.userData.event.description ?? ''}`, 330) : '');
    // Nothing at this moment leaves nothing to caption.
    if (captionBox) captionBox.hidden = !latest && !partCaption;
  }
  showStats();
  // Keep the complete manuscript available through both playback clocks.
  if (!document.getElementById('reader').hidden) { const key = readerUnits().length; if (key !== readerShown) renderReader(); }
  applyTerrain(); drawNotes(); drawArcs(); syncStrip(); extrasDirty = true;
}
function stop() { playing = false; clearInterval(timer); setText('play', '▶'); apply(); syncURL(); }
function play() {
  playing = true; setText('play', '❚❚');
  if (building()) {
    if (atEnd || tau >= C1) { tau = C0; for (const row of rows) row.rise = bornAt(row.measure) <= C0 ? 1 : 0; }
    atEnd = false; apply();
    const step = activeClock.total / (48000 / 60);
    timer = setInterval(() => { tau = Math.min(C1, activeClock.invert(Math.min(activeClock.total, activeClock(tau) + step * opt.speed))); apply(); if (tau >= C1) { atEnd = true; stop(); } }, 60);
  } else {
    if (atEnd || now >= F.b) now = F.a; atEnd = false; apply();
    // 45 seconds across the window. Across years the play steps evenly in time, as it always did; on a log scale it steps
    // evenly across the screen.
    timer = setInterval(() => {
      if (F.w) { const u = Math.min(1, fracOf(F, now) + opt.speed / 900); now = u >= 1 ? F.b : timeAt(F, u); } else now = Math.min(F.b, now + ((F.b - F.a) / (45000 / 50)) * opt.speed);
      apply(); if (now >= F.b) { atEnd = true; stop(); }
    }, 50);
  }
}
document.getElementById('play').addEventListener('click', () => { if (temporalActive) (playing ? stop() : play()); });
const seekTo = (fraction) => {
  const f = Math.max(0, Math.min(1, fraction)); atEnd = f >= 1;
  if (building()) tau = activeClock.invert(f * activeClock.total); else now = f >= 1 ? F.b : F.w ? timeAt(F, f) : F.a + f * (F.b - F.a);
  apply();
};
{ const track = document.getElementById('track'); let scrubbing = false; const at = (e) => { const r = track.getBoundingClientRect(); return (e.clientX - r.left) / r.width; };
  track.addEventListener('pointerdown', (e) => { if (!temporalActive) return; stop(); scrubbing = true; track.setPointerCapture(e.pointerId); seekTo(at(e)); });
  track.addEventListener('pointermove', (e) => { if (temporalActive && scrubbing) seekTo(at(e)); });
  const end = () => { if (temporalActive && scrubbing) { scrubbing = false; syncURL(); } }; track.addEventListener('pointerup', end); track.addEventListener('pointercancel', end); }

// ---- the camera: spinning (the view as it always turned), free, or locked to a steady framing ---------------------------------
// Locked is the explorer's framing: from the front and above, nearly flat, the whole view in the part of the window the
// title, the numbers, the legend or the panel and the play bar leave free.
const LOCKED = { fov: 17, elevation: 0.8, pose: null, scroll: 0 };
const HOME_DISTANCE = fieldDistance(HOME.position.distanceTo(HOME.target), LENGTH); const FOG = 0.0048;
function freeRoom() {
  const title = document.querySelector('.hud.title').getBoundingClientRect(); const stats = document.getElementById('stats').getBoundingClientRect(); const bar = document.querySelector('.hud.bar').getBoundingClientRect();
  const panels = [document.getElementById('details'), document.getElementById('legend'), document.getElementById('chosen-view')].filter(Boolean).map((el) => el.getBoundingClientRect());
  const side = panels.find((r) => r.width && r.left > innerWidth * 0.5);
  // On a narrow screen a panel spans the width above the scene instead: the scene's room starts below it.
  const above = Math.max(0, ...panels.filter((r) => r.height && r.width > innerWidth * 0.6).map((r) => r.bottom));
  const tools = document.getElementById('tools').getBoundingClientRect();
  // The caption and the reading position stand together above the time bar; the scene's room ends above them both.
  const dock = document.getElementById('dock')?.getBoundingClientRect(); const caption = dock?.height ? dock : document.querySelector('.hud.caption').getBoundingClientRect();
  return { l: 28, r: side ? side.left - 20 : innerWidth - 28, t: Math.min(Math.max(title.bottom, stats.bottom, tools.bottom, above) + 24, innerHeight * 0.35), b: (caption.height ? caption.top : bar.top || innerHeight - 66) - 16 };
}
// The whole view fits the free room when it can. A tall one (a deep tree in layers) is never shrunk below three quarters
// of the size that fills the width: it runs on below, and scrolls (shift and scroll, drag up and down, or the arrow keys).
function visibleLabelWidth(objects, limit) {
  return Math.min(limit, Math.max(0, ...objects.filter((object) => object.visible && object.element.style.visibility !== 'hidden').map((object) => object.element.offsetWidth || 0)));
}
function fitLocked() {
  const box = boundsNow(); const center = new THREE.Vector3(0, (box.y0 + box.y1) / 2, (box.z0 + box.z1) / 2);
  const dir = new THREE.Vector3(0, Math.sin(LOCKED.elevation), Math.cos(LOCKED.elevation)); const room = freeRoom();
  // The names on the left and the values on the right keep their width in pixels, whatever the distance.
  const width = (elements) => Math.max(0, ...elements.map((el) => el.offsetWidth || 0));
  if (terrain.on) { room.l += width(terrain.groupNames.map((item) => item.element)) || 140; room.r -= width(terrain.sectionNames.map((item) => item.object.element)) || 170; }
  else { room.l += visibleLabelWidth([...rows.flatMap((row) => row.caption ? [row.caption, row.name] : [row.name]), ...groupLabels.map((item) => item.object), laneTag], Math.min(160, innerWidth * 0.28)); room.r -= visibleLabelWidth(rows.filter((row) => row.measure.kind !== 'cut-answer').map((row) => row.value), Math.min(90, innerWidth * 0.18)); }
  const corners = []; for (const x of [box.x0 ?? -LENGTH / 2 - 1.2, box.x1 ?? LENGTH / 2 + 1.2]) for (const y of [box.y0, box.y1]) for (const zz of [box.z0, box.z1]) corners.push(new THREE.Vector3(x, y, zz));
  const probe = new THREE.PerspectiveCamera(LOCKED.fov, innerWidth / innerHeight, 0.1, 10000);
  const measure = (d) => { probe.position.copy(center).addScaledVector(dir, d); probe.lookAt(center); probe.updateMatrixWorld();
    const pts = corners.map((p) => p.clone().project(probe)); const sx = pts.map((p) => (p.x + 1) / 2 * innerWidth); const sy = pts.map((p) => (1 - p.y) / 2 * innerHeight);
    return { l: Math.min(...sx), r: Math.max(...sx), t: Math.min(...sy), b: Math.max(...sy) }; };
  const nearest = (fits) => { let lo = 20; let hi = 4000; for (let i = 0; i < 36; i += 1) { const d = (lo + hi) / 2; if (fits(measure(d))) hi = d; else lo = d; } return hi; };
  const W = room.r - room.l; const H = room.b - room.t;
  const native = !terrain.on && rows.some((row) => row.measure.kind === 'cut-answer' && presence(row) > 0.5);
  const d = Math.min(nearest((m) => m.r - m.l <= W && m.b - m.t <= H), nearest((m) => m.r - m.l <= W) * (native ? 1 : 1.35)); const m = measure(d);
  const overflow = Math.max(0, m.b - m.t - H);
  LOCKED.pose = { center, d, position: center.clone().addScaledVector(dir, d), ox: (m.l + m.r) / 2 - (room.l + room.r) / 2, oy: overflow ? m.t - room.t : (m.t + m.b) / 2 - (room.t + room.b) / 2, overflow };
  LOCKED.scroll = Math.max(0, Math.min(overflow, LOCKED.scroll ?? 0));
}
const scrollLocked = (dy) => { if (!LOCKED.pose?.overflow) return; const next = Math.max(0, Math.min(LOCKED.pose.overflow, LOCKED.scroll + dy)); if (next !== LOCKED.scroll) { LOCKED.scroll = next; dirty = true; } };
function placeLocked(jump = false) {
  if (!LOCKED.pose) fitLocked(); const pose = LOCKED.pose;
  if (jump) { camera.position.copy(pose.position); controls.target.copy(pose.center); }
  // The fog and the far plane follow the distance, so the view reads as it does up close.
  camera.fov = LOCKED.fov; camera.far = Math.max(900, pose.d * 4); scene.fog.density = terrain.on ? TFOG * (terrain.homeDistance / pose.d) : FOG * (HOME_DISTANCE / pose.d);
  camera.setViewOffset(innerWidth, innerHeight, pose.ox, pose.oy + (LOCKED.scroll ?? 0), innerWidth, innerHeight); camera.lookAt(pose.center); camera.updateProjectionMatrix();
}
// Where the turning camera was in each field (the processes and the tree, or the terrain), to come back to.
const poses = {}; const fieldKey = () => (terrain.on ? 'terrain' : 'field');
const homeOf = (key) => (key === 'terrain' ? terrain.home : HOME);
// A turning camera keeps its framing as the field grows or shrinks (the tree added in Together, or Layers): it steps back
// as far as the field has grown and follows its centre. The field as the stage showed it is the camera as it always was.
// The thoughts above do not count: the camera is the same with them or without.
function fieldFrame() {
  const m = smooth(blend.now); const layers = layersBounds && m > 0.01;
  const below = Math.min(0, ...nodes.filter((node) => node.inT && presence(node) > 0.5).map((node) => node.yT));
  const z0 = Math.min(zBackNow(), layers ? layersBounds.z0 : Infinity); const z1 = Math.max(laneAt().z, zFrontNow()); const y0 = Math.min(layers ? layersBounds.y0 * m : 0, below * (1 - m));
  const amp = visibleAmplitude();
  return { size: Math.hypot(LENGTH * 0.6, z1 - z0, (amp - y0) * 1.5), cz: (z0 + z1) / 2, cy: (y0 + amp) / 2 };
}
const HOME_FRAME = { size: Math.hypot(LENGTH * 0.6, zFront + 6.5 - zBack, AMP * 1.5), cz: (zBack + zFront + 6.5) / 2, cy: AMP / 2 };
let framed = HOME_FRAME;
// Where the viewer itself last put the camera: unset until it has placed the opening one, so that the address never names
// a camera that was only on its way there.
let placed = params.has('pose') ? HOME : null;
function reframe() {
  if (opt.camera === 'locked' || terrain.on) return;
  const now2 = fieldFrame();
  const k = now2.size / framed.size; const dz = now2.cz - framed.cz; const dy = now2.cy - framed.cy; framed = now2;
  if (Math.abs(k - 1) < 1e-9 && Math.abs(dz) < 1e-9 && Math.abs(dy) < 1e-9) return;
  const offset = camera.position.clone().sub(controls.target).multiplyScalar(k); controls.target.z += dz; controls.target.y += dy; camera.position.copy(controls.target).add(offset);
  // The address keeps the pose the camera ends on, not the one it had before the field changed.
  if (opt.camera === 'free') syncURL();
}
function setCamera(mode, first = false) {
  const was = opt.camera; opt.camera = mode; controls.autoRotate = mode === 'spin'; controls.enabled = mode !== 'locked';
  renderer.domElement.classList.toggle('locked', mode === 'locked');
  if (mode === 'locked') { if (was !== 'locked' && !first) poses[fieldKey()] = { position: camera.position.clone(), target: controls.target.clone() }; fitLocked(); placeLocked(true); }
  else if (was === 'locked' || first) {
    camera.clearViewOffset(); camera.fov = terrain.on ? 42 : 40; camera.far = 900; scene.fog.density = terrain.on ? TFOG : FOG; camera.updateProjectionMatrix();
    if (was === 'locked' && !first) { const back = poses[fieldKey()] ?? homeOf(fieldKey()); camera.position.copy(back.position); controls.target.copy(back.target); if (!poses.field && !terrain.on) framed = HOME_FRAME; reframe(); }
  }
  document.getElementById('camera-note').textContent = mode === 'locked' ? 'A steady framing. Shift+scroll or ↑/↓ moves through the rows. Scroll or pinch zooms in time, drag pans; A and D move through time, W and S zoom it.' : `${mode === 'free' ? 'Held where you leave it.' : 'Turning slowly, as it always did.'} Drag to turn it, right-drag to move it, scroll to come closer to what is under the pointer. W A S D walk through it, Q and E go down and up, the arrows look around, Shift goes faster.`;
  syncPanel(); syncURL(); dirty = true;
}
function fitFree() {
  const home = homeOf(fieldKey()), box = boundsNow(), room = freeRoom();
  const hudBottom = Math.max(document.querySelector('.hud.title').getBoundingClientRect().bottom,
    document.getElementById('stats').getBoundingClientRect().bottom, document.getElementById('tools').getBoundingClientRect().bottom);
  room.t = Math.min(Math.max(room.t, hudBottom + 16), room.b - 80);
  room.r = Math.max(room.l + 80, room.r);
  const direction = home.position.clone().sub(home.target).normalize();
  camera.clearViewOffset(); camera.fov = terrain.on ? 42 : 40;
  // The useful screen area is below the toolbar and beside the inspector, not necessarily the viewport centre.
  const left = (room.l + 12) / innerWidth * 2 - 1, top = 1 - (room.t + 12) / innerHeight * 2;
  const right = Math.max(left + .04, (room.r - 12) / innerWidth * 2 - 1);
  const bottom = Math.min(top - .04, 1 - (room.b - 12) / innerHeight * 2);
  const ndc = { left, right, top, bottom };
  const extent = { x0: box.x0 ?? -LENGTH / 2 - 1.2, x1: box.x1 ?? LENGTH / 2 + 1.2, y0: box.y0, y1: box.y1, z0: box.z0, z1: box.z1 };
  // The field opens framed from the side that makes it fill the room (opening-frame.js); the terrain keeps its view.
  const frame = terrain.on
    ? fitBox(THREE, { corners: [extent.x0, extent.x1].flatMap((x) => [extent.y0, extent.y1].flatMap((y) => [extent.z0, extent.z1].map((z) => new THREE.Vector3(x, y, z)))),
      center: new THREE.Vector3(0, (box.y0 + box.y1) / 2, (box.z0 + box.z1) / 2), direction, fov: camera.fov, aspect: camera.aspect, room: ndc })
    : openingFrame(THREE, { box: extent, usual: direction, fov: camera.fov, aspect: camera.aspect, room: ndc });
  controls.target.copy(frame.target); camera.position.copy(frame.position);
  camera.far = Math.max(900, frame.distance * 4); camera.updateProjectionMatrix();
  scene.fog.density = terrain.on ? TFOG * (terrain.homeDistance / frame.distance) : FOG * (HOME_DISTANCE / frame.distance);
  controls.update();
  if (!terrain.on) framed = fieldFrame();
  placed = { position: camera.position.clone(), target: controls.target.clone() };
}
function recenterView() {
  // Consume any remaining orbit inertia before restoring the current field.
  const damping = controls.enableDamping, rotating = controls.autoRotate;
  controls.enableDamping = false; controls.autoRotate = false; controls.update();
  held.clear(); LOCKED.scroll = 0; delete poses[fieldKey()];
  if (opt.camera === 'locked') { fitLocked(); placeLocked(true); }
  else fitFree();
  controls.enableDamping = damping; controls.autoRotate = rotating;
  dirty = true; extrasDirty = true; syncURL(true);
}
// The camera's pose, kept in the URL when it is free.
controls.addEventListener('end', () => { if (opt.camera === 'free') syncURL(); });
// The space the view's content takes now, for framing it.
function boundsNow() {
  if (terrain.on) return { y0: -1, y1: TAMP + 14 * TS, z0: terrain.zMin - 1, z1: terrain.zMax + 3 };
  const m = smooth(blend.now); const xs = [-LENGTH / 2 - 1.2, LENGTH / 2 + 1.2]; const zs = [zBackNow(), zFrontNow() + 2.2, laneAt().z]; const ys = [0, visibleAmplitude() + 2.2];
  if (opt.eventLayout === 'nested') for (const node of nodes) if (node.shown && presence(node) > 0.01) { const p = nodeAt(node); ys.push(p.y); zs.push(p.z); }
  if (layersBounds && m > 0.01) { zs.push(layersBounds.z0, layersBounds.z1 + 2.2); ys.push(layersBounds.y0, ...floors.map((floor) => floor.y + floor.amp)); }
  if (opt.show.has('numbers')) for (const target of extraTargets) if (target.kind === 'number') { ys.push(target.wpt[1] + 0.5); zs.push(target.wpt[2] + 0.5); }
  if (opt.show.has('notes')) {
    if (opt.noteLayout === 'original') { const top = mindTop(); const layer = Math.max(0, ...graphNodes.map(noteLayer)); ys.push(top.y + layer * 1.6 + 3); zs.push(top.z - layer * 2.2 - 1); }
    else for (const light of notes) {
      if (opt.about && !(noteScopeEvents.get(light.userData.id) ?? []).some((id) => opt.about.bound.has(id))) continue;
      xs.push(light.position.x - 1, light.position.x + 1); ys.push(light.position.y + 2); zs.push(light.position.z - 1, light.position.z + 1);
    }
  }
  return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys) - 1, y1: Math.max(...ys) + 1, z0: Math.min(...zs) - 2, z1: Math.max(...zs) + 3 };
}

// ---- zoom and pan in time --------------------------------------------------------------------------------------------------------
let animation = null;
// What plays and the time presets, named for what the model declares: a story's years only when there is a story.
const playLabel = calendarTime ? (hasStory ? "The story's years" : "The model's years") : 'Model time';
const presetNames = { story: hasStory ? 'Story' : 'Model span', world: calendarTime && hasStory ? 'World history' : 'Full time range' };
for (const [name, text] of Object.entries(presetNames)) { const button = document.querySelector(`#presets [data-preset="${name}"]`); if (button) button.textContent = text; }
{ const button = document.querySelector('#modes [data-mode="story"]'); if (button) button.textContent = playLabel; }
const lives = principals.filter((person) => Number.isFinite(person.life?.start) && Number.isFinite(person.life?.end) && person.life.start < person.life.end).map((person) => ({ id: person.id, word: first(person), idWord: person.id.split(/\.person\.|\./u).filter(Boolean).at(-1)?.split(/[_-]/u)[0].toLowerCase(), name: calledBy(person.name), start: person.life.start, end: person.life.end }));
// An address names a life by that first word, or by the person's id where the word opens someone else's. An older one can
// hold the first word of the id, from which 0.25.0 made some names.
const lifeAt = (key) => { const word = String(key ?? '').toLowerCase(), named = lives.findIndex((life) => life.word === word), i = named < 0 ? lives.findIndex((life) => key === life.id || key === `person:${life.id}`) : named; return i < 0 && word ? lives.findIndex((life) => life.idWord === word) : i; };
let lifeTurn = Math.max(0, lifeAt(params.get('life')));
const centuries = (() => { const starts = treeEvents.filter((event) => event.depth === 1 && event.reach[0] >= 1000).map((event) => event.reach[0]); return starts.length ? Math.min(...starts) : PRESENT - 600; })();
const PRESETS = {
  story: () => [T0, T1],
  life: () => { const life = lives[lifeTurn % lives.length]; if (!life) return [T0, T1]; const pad = (life.end - life.start) * 0.04; return [life.start - pad, Math.min(BOUNDS[1], life.end + pad)]; },
  centuries: () => [centuries - (PRESENT - centuries) * 0.04, BOUNDS[1]],
  world: () => [BOUNDS[0], BOUNDS[1]],
};
let currentPreset = ['story', 'life', ...(calendarTime ? ['centuries'] : []), 'world'].includes(params.get('zoom')) ? params.get('zoom') : (params.has('t0') ? null : 'story');
function setView(a, b) { F = frameOf(a, b); tabulate(); relayout = true; dirty = true; }
function animateTo(a, b, ms = 1400) {
  const fromG = [G(F.a), G(F.b)]; const toG = [G(a), G(b)]; const t0 = performance.now();
  animation = (clock) => { const k = smooth(Math.min(1, (clock - t0) / ms)); setView(Ginv(fromG[0] + (toG[0] - fromG[0]) * k), Math.min(BOUNDS[1], Ginv(fromG[1] + (toG[1] - fromG[1]) * k))); if (k >= 1) { animation = null; setView(a, b); syncPanel(); syncURL(); } };
}
function preset(name, animate = true) {
  if (name === 'centuries' && !calendarTime) return;
  if (name === 'life' && animate && currentPreset === 'life') lifeTurn += 1;
  currentPreset = name; const [a, b] = PRESETS[name](); if (animate) animateTo(a, b); else setView(a, b); syncPanel();
}
const clearPreset = () => { currentPreset = null; syncPanel(); };
// The time under a point on screen: where its ray meets the ground of the rows.
function pointerTime(clientX, clientY) {
  const ndc = new THREE.Vector2((clientX / innerWidth) * 2 - 1, -(clientY / innerHeight) * 2 + 1); const ray = new THREE.Raycaster(); ray.setFromCamera(ndc, camera);
  const hit = ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), new THREE.Vector3()) ?? ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 0, 1), 0), new THREE.Vector3()) ?? new THREE.Vector3();
  const u = hit.x / LENGTH + 0.5; return { u, t: timeAt(F, u) };
}
function zoomAt(clientX, clientY, factor) { animation = null; clearPreset(); const { u, t } = pointerTime(clientX, clientY); const [a, b] = windowAt(t, u, F.s / factor); setView(a, b); syncURL(); }
// The bar's − and + halve or double the stretch of time shown, around the playhead, or around the middle of the window
// when the playhead is outside it.
function zoomTime(factor) {
  if (!temporalActive) return;
  const t = now >= F.a && now <= F.b ? now : (F.a + F.b) / 2;
  const [a, b] = windowAt(t, fracOf(F, t), F.s * factor); clearPreset(); animateTo(a, b, 450);
}
for (const [id, factor] of [['zoom-in', 0.5], ['zoom-out', 2]]) document.getElementById(id)?.addEventListener('click', () => zoomTime(factor));
// A stretch of time found by search, a period typed or an Event's own interval: shown whole, with room on both sides,
// at once, so the camera can then be taken to what was found. The playhead moves to its end, so the curves are drawn
// through it and what is read is the state at its close.
function showSpan(start, end) {
  if (!Number.isFinite(start) || !Number.isFinite(end)) return false;
  const lo = Math.min(start, end), hi = Math.max(start, end);
  const dated = dayOrigin(data.timeUnit) !== null;
  const pad = dated ? (hi > lo ? 0 : 0.5) : Math.max((hi - lo) * 0.06, calendarTime ? 0.5 : (BOUNDS[1] - BOUNDS[0]) * 0.002);
  let [a, b] = [Math.max(BOUNDS[0], lo - pad), Math.min(BOUNDS[1], hi + pad)];
  if (b - a < MIN_SPAN) [a, b] = windowAt((a + b) / 2, 0.5, MIN_SPAN);
  if (playing) stop();
  animation = null; currentPreset = null; setView(a, b);
  // The playhead stands just inside the stretch's end, which is exclusive: 1914 to 1945 ends where 1946 begins.
  if (!building()) { now = Math.max(a, Math.min(b, hi - (hi - lo) * 0.001)); atEnd = false; }
  apply(); syncPanel(); syncURL(true);
  return true;
}
{ const canvas = renderer.domElement; let drag = null; const touches = new Map(); let pinch = null;
  canvas.addEventListener('wheel', (event) => {
    if (opt.camera !== 'locked' && !event.shiftKey) return;
    event.preventDefault(); event.stopImmediatePropagation();
    const dy = (event.deltaY || event.deltaX) * (event.deltaMode === 1 ? 16 : 1);
    if (opt.camera === 'locked' && event.shiftKey && !event.ctrlKey) { scrollLocked(dy); return; }
    if (opt.camera === 'locked' && Math.abs(event.deltaX) > Math.abs(event.deltaY) && !event.ctrlKey) { const { u, t } = pointerTime(event.clientX, event.clientY); const [a, b] = windowAt(t, u + event.deltaX / innerWidth, F.s); animation = null; clearPreset(); setView(a, b); syncURL(); return; }
    zoomAt(event.clientX, event.clientY, Math.exp(-dy * (event.ctrlKey ? 0.012 : 0.0016)));
  }, { passive: false, capture: true });
  canvas.addEventListener('pointerdown', (event) => {
    if (opt.camera !== 'locked') return; canvas.setPointerCapture(event.pointerId); touches.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (touches.size === 1) { const { u, t } = pointerTime(event.clientX, event.clientY); drag = { t, u, x: event.clientX, y: event.clientY, scroll: LOCKED.scroll ?? 0, moved: false }; }
    else { drag = null; const [p, q] = [...touches.values()]; pinch = { d: Math.hypot(p.x - q.x, p.y - q.y), cx: (p.x + q.x) / 2, cy: (p.y + q.y) / 2 }; }
  });
  canvas.addEventListener('pointermove', (event) => {
    if (opt.camera !== 'locked') return;
    if (touches.has(event.pointerId)) touches.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pinch && touches.size === 2) { const [p, q] = [...touches.values()]; const d = Math.hypot(p.x - q.x, p.y - q.y); if (d > 10) { zoomAt(pinch.cx, pinch.cy, d / pinch.d); pinch.d = d; } return; }
    if (!drag) return; if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) > 3) { drag.moved = true; canvas.classList.add('dragging'); }
    if (drag.moved) {
      if (Math.abs(event.clientX - drag.x) > 1) { const u = drag.u + (event.clientX - drag.x) / (innerWidth * 0.8); animation = null; clearPreset(); const [a, b] = windowAt(drag.t, u, F.s); setView(a, b); }
      scrollLocked(drag.scroll - (event.clientY - drag.y) - LOCKED.scroll);
    }
  });
  const release = (event) => { touches.delete(event.pointerId); if (touches.size < 2) pinch = null; if (drag?.moved) syncURL(); drag = null; canvas.classList.remove('dragging'); };
  canvas.addEventListener('pointerup', release); canvas.addEventListener('pointercancel', release);
  canvas.addEventListener('dblclick', (event) => {
    const item = litNode ?? (litReading ? nodeById.get(litReading.eventId) : null); clearPreset();
    if (!item) { if (opt.camera === 'locked') zoomAt(event.clientX, event.clientY, 2.5); return; }
    const span = Math.max(0.012, (item.t1 - item.t0) * 1.25); const [a, b] = windowAt((item.t0 + item.t1) / 2, 0.5, span); animateTo(a, b, 1100);
  });
}

// ---- HUD ------------------------------------------------------------------------------------------------------------------
const titleText = params.get('title') ?? data.title ?? 'Processes';
fillLinks(document.getElementById('repos'), data);
document.getElementById('title').textContent = titleText; document.title = titleText;
const inStoryThreads = threads.filter((thread) => thread.userData.t >= T0 - 0.2 && thread.userData.t <= T1);
const FIELD_SUB = hasPaths ? `${measures.length} numerical curves${nativeMeasures.length ? `, including ${nativeMeasures.length} recorded Cut-answer series on a fixed 0–1 scale` : ', each on its own scale'}. `
  + (recordedMeasures.length ? `${scalarMeasures.length ? `${scalarMeasures.length} series use dated process values. ` : ''}A ~ value is visual interpolation between recorded samples; these series are not extrapolated beyond them.` : `Heights interpolate samples parsed from process source wording; ${inStoryThreads.length} Events move these processes.`)
  : `${treeEvents.length} Events in their declared containment structure. Bars show time spans, not numerical process values.${(data.inspection?.model?.laws ?? []).length ? ' The viewer does not evaluate declared laws.' : ''}`;
document.getElementById('sub').textContent = FIELD_SUB;
const tile = (name, value) => `<div class="stat"><div class="value">${value}</div><div class="name">${name}</div></div>`;
showStats();
const keyRow = (glyph, text) => `<div class="key-row"><span class="glyph">${glyph}</span><span>${text}</span></div>`;
const when = (shown, html) => (shown ? html : '');
const FIELD_LEGEND = '<div class="key-head">How to read it</div>' + (!hasPaths
  ? keyRow('<svg width="28" height="10"><path d="M1 8V2H27V8" stroke="#9fc3ff" stroke-width="2" fill="none"/></svg>', 'A bar is an Event over time; layers follow declared containment, not a numeric process value')
    + when(decisions.length, keyRow('<svg width="14" height="14"><path d="M7 1 L13 7 L7 13 L1 7Z" fill="#fff"/></svg>', 'A diamond marks a recorded decision Cut; inspect it for its question and weights'))
    + when(notes.length, keyRow('<svg width="16" height="16"><circle cx="8" cy="8" r="4" fill="#c9d4ff"/></svg>', 'Lights are document and note nodes; select a passage to follow its declared Event links'))
  : ''
  + keyRow('<svg width="28" height="14"><path d="M1 12 C8 12 9 3 15 4 S23 9 27 2" stroke="#9fc3ff" stroke-width="2" fill="none"/></svg>', nativeMeasures.length ? 'A curtain compares recorded values. Cut answers use 0–1; ~ marks visual interpolation. Hover for the question, context and exact readings' : `A curtain is one process over ${calendarTime ? 'the years' : 'time'}, on its own scale; the value is on the right`)
  + when(inStoryThreads.length, keyRow('<svg width="10" height="16"><line x1="5" y1="1" x2="5" y2="15" stroke="#fff" stroke-width="2"/></svg>', 'A thread is an event, through every process it moves'))
  + when(decisions.length, keyRow('<svg width="14" height="14"><path d="M7 1 L13 7 L7 13 L1 7Z" fill="#fff"/></svg>', 'A diamond is a decision the model drew from its weights'))
  + when(lenses.length, keyRow('<svg width="28" height="8"><rect width="15" height="8" rx="3" fill="#ffb057"/><rect x="15" width="10" height="8" fill="#58b4ff"/></svg>', 'How much of an act comes from love and how much from fear'))
  + when(causal.length, keyRow('<svg width="28" height="12"><path d="M1 11 Q14 -4 27 11" stroke="#ff8a4c" stroke-width="2" fill="none"/></svg>', 'An arc is a causal link from one event to another: causes, enables, fulfils a forecast'))
  + when(notes.length, keyRow('<svg width="16" height="16"><circle cx="8" cy="8" r="4" fill="#c9d4ff"/><circle cx="8" cy="8" r="7.5" fill="none" stroke="#c9d4ff" stroke-opacity="0.35"/></svg>', `Documents & notes shows ${notes.length} lights. In Show, choose Original for the band, Nearby for lights beside their processes, or Overhead for lights spread above them. All attachments shows their connections to visible Events, people, processes and notes without hovering, in any of these layouts. General-note positions are not dates. A selected passage is labeled`)));

// ---- the story, as the tool renders it from the graph ------------------------------------------------------------------------
const setLegend = (html, names = groups.map((group) => [group.label, group.hue])) => {
  const legend = document.getElementById('legend');
  legend.innerHTML = html;
  appendLegendNames(legend, names);
};
setLegend(FIELD_LEGEND);
// How to read it is there when asked for (H), not always.
const legendToggle = document.getElementById('legend-toggle');
function showLegend(on) {
  opt.legend = on; document.getElementById('legend').hidden = !on; legendToggle.setAttribute('aria-pressed', String(on));
  dirty = relayout = true; syncURL();
}
legendToggle.addEventListener('click', () => showLegend(!opt.legend)); showLegend(opt.legend);
// The text in the view (names, values, dates and cards) can be taken away for a clear picture (N); hovering still reads it.
const textToggle = document.getElementById('text-toggle');
function showText(on) {
  opt.text = on; document.body.classList.toggle('no-text', !on); textToggle.setAttribute('aria-pressed', String(on));
  dirty = relayout = true; syncURL();
}
textToggle.addEventListener('click', () => showText(!opt.text)); showText(opt.text);
// The terrain's own words: what its ridges, beams, diamonds and lights are, and how many functions rise.
function hud() {
  if (!terrain.on) { document.getElementById('sub').textContent = FIELD_SUB; setLegend(FIELD_LEGEND); showStats(); return; }
  const whose = terrain.persons.map((person) => person.name).join(', ');
  document.getElementById('sub').textContent = `${whose ? `${whose}. ` : ''}${terrain.rows.length} ${terrain.rows.length === 1 ? 'function' : 'functions'} over time, each the model's own record${steps.length ? ', rising in the order the agent built them' : ''}.`;
  const svg = (inner) => `<svg width="30" height="16">${inner}</svg>`;
  setLegend('<div class="key-head">How to read it</div>'
    + keyRow(svg('<path d="M1 14 C 7 14, 9 3, 14 5 S 22 12, 29 2" fill="none" stroke="#c3c2b7" stroke-width="2"/>'), 'A ridge is one function of the model over time')
    + keyRow(svg('<rect x="14" y="1" width="2" height="14" fill="#c3c2b7"/>'), 'A beam is an Event: something that happens')
    + keyRow(svg('<path d="M15 1 L21 8 L15 15 L9 8 Z" fill="#c3c2b7"/>'), 'A diamond is a decision; it glows once the model has drawn it')
    + keyRow(svg('<circle cx="15" cy="8" r="5" fill="#c9d4ff" opacity="0.9"/>'), 'Lights above are document and note nodes; their links attach them to the world'),
    [...terrain.persons.map((person, i) => [person.name, HUES[i % HUES.length]]), ['the world', WORLD]]);
  showStats();
}
// Reading always opens the complete manuscript; neither playback clock filters the text.
const readerUnits = () => data.story?.units ?? [];
function renderReader(unitId = null) {
  const body = document.getElementById('reader-body'); const units = readerUnits(unitId); readerShown = units.length;
  const findPart = (parts) => { for (const part of parts) { if (part.unit.id === unitId) return part; const found = findPart(part.children ?? []); if (found) return found; } return null; };
  const part = findPart(storyRoots); const targetId = part?.renderedUnitIds?.[0] ?? unitId;
  const target = renderReaderBlocks(body, units, { title: titleText, targetId });
  document.getElementById('reader-status').textContent = part ? `Full story · ${part.title ?? part.unit.title ?? part.unit.id}` : 'Full story · Complete manuscript';
  // A model built from an existing text reads that text: its imported pages, not prose the model wrote.
  if (data.story?.source) document.querySelector('#reader .source').textContent = `${data.story.source.title ?? 'The source text'}, as imported into the model, page by page. Both playback clocks leave every part readable.`;
  const scroll = document.getElementById('reader-scroll');
  scroll.style.scrollPaddingTop = `${document.querySelector('#reader .reader-head')?.getBoundingClientRect().height ?? 0}px`;
  if (target) target.scrollIntoView({ block: 'start' }); else scroll.scrollTop = 0;
}
document.getElementById('read').addEventListener('click', () => { if (temporalActive) openReader(); });
const readerPanel = document.getElementById('reader');
function openReader(unitId = null) {
  readerPanel.hidden = false;
  renderReader(unitId);
  syncURL(true);
}
function closeReader() {
  if (readerPanel.hidden) return;
  readerPanel.hidden = true;
  syncURL(true);
}
document.getElementById('reader-start').addEventListener('click', () => { if (temporalActive) renderReader(); });
document.getElementById('reader-close').addEventListener('click', () => { if (temporalActive) closeReader(); });
addEventListener('keydown', (event) => { if (temporalActive && event.key === 'Escape') closeReader(); });
// Full view: the story across the whole window. Download: the whole story as the Meaning Model renders it, as Markdown.
function fullReader(on) { readerPanel.classList.toggle('full', on); setText('reader-full', on ? 'Side view' : 'Full view'); syncURL(true); }
document.getElementById('reader-full').addEventListener('click', () => { if (temporalActive) fullReader(!readerPanel.classList.contains('full')); });
addEventListener('keydown', (event) => { if (temporalActive && (event.key === 'f' || event.key === 'F') && !readerPanel.hidden && !event.metaKey && !event.ctrlKey) fullReader(!readerPanel.classList.contains('full')); });
document.getElementById('reader-download').addEventListener('click', () => {
  if (!temporalActive) return;
  const units = data.story?.units ?? []; const markdown = `${units.map((unit) => String(unit.text ?? '').trim()).filter(Boolean).join('\n\n')}\n`;
  const slug = (text) => String(text ?? '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f'’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  const own = units.find((unit) => unit.role === 'document_root')?.text?.match(/^#\s+(.+)$/m)?.[1] ?? titleText; const story = document.getElementById('story');
  const name = [slug(own), story.hidden ? null : slug(story.selectedOptions?.[0]?.textContent)].filter(Boolean).join('-') || 'story';
  const link = document.createElement('a'); link.href = URL.createObjectURL(new Blob([markdown], { type: 'text/markdown;charset=utf-8' })); link.download = `${name}.md`;
  document.body.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(link.href), 2000);
});


// ---- the story's own time: its parts in reading order -----------------------------------------------------------------------------
// The reading track follows render order and prose length. Its selection is independent of both playback clocks.
// Selecting a part inspects its document and declared links without moving world or construction time.
const decorateParts = (parts, parent = null) => parts.map((part, i) => {
  const entry = { ...part, parent, n: i + 1, path: parent ? `${parent.path}.${i + 1}` : String(i + 1),
    title: String(part.unit.title ?? '').replace(/^[A-Za-z]+:\s*/, '') || part.unit.id };
  entry.children = decorateParts(part.children ?? [], entry); return entry;
});
const storyRoots = decorateParts(data.story?.hierarchy?.status === 'available' ? data.story.hierarchy.roots
  : measureStoryUnits((data.story?.units ?? []).filter((unit) => unit.role !== 'document_root' && String(unit.text ?? '').trim()), data.events)
    .map((part) => ({ ...part, children: [], renderedUnitIds: [part.unit.id] })));
const namedStoryParts = firstNamedStoryParts(storyRoots);
const hasEnclosingGroups = namedStoryParts.length !== storyRoots.length || namedStoryParts.some((part, i) => part !== storyRoots[i]);
let storyParts = opt.readingOverview === 'structure' ? storyRoots : namedStoryParts;
let expandedPart = null;
const readingSiblings = () => storyParts.includes(selectedPart) ? storyParts : selectedPart?.parent?.children ?? storyParts;
const partDisplayPath = (part) => {
  const suffix = []; let at = part;
  while (at && !storyParts.includes(at)) { suffix.unshift(at.n); at = at.parent; }
  return at ? [storyParts.indexOf(at) + 1, ...suffix].join('.') : part.unit.id;
};
const totalProseWords = storyRoots.at(-1)?.wordEnd ?? 0;
const proseNumber = (n) => n.toLocaleString('en-GB');
let overStrip = false; let partShown;
function selectReadingPart(part) {
  if (!part) return;
  expandedPart = storyParts.includes(part) ? null : part.parent; drawReadingChildren();
  selectStoryPart(part); tip.hidden = true; overStrip = false; pointerAt = null;
}
function stepReadingPart(direction) {
  const siblings = readingSiblings(); const index = selectedPart ? siblings.indexOf(selectedPart) : -1;
  selectReadingPart(siblings[index + direction]);
}
function partButton(part, child = false) {
  const button = document.createElement('button'); button.className = 'part'; button.style.flex = `${Math.max(1, part.words)} 1 0`; button.textContent = partDisplayPath(part); button.readingPart = part;
  button.title = `${hasEnclosingGroups && opt.readingOverview === 'structure' && !part.parent ? 'Group' : 'Part'} ${partDisplayPath(part)}: ${part.title} · ${proseNumber(part.words)} prose words`; button.setAttribute('aria-label', button.title);
  button.addEventListener('mousemove', (event) => { overStrip = true; showPartTip(part, event); }); button.addEventListener('mouseleave', () => { overStrip = false; tip.hidden = true; });
  button.addEventListener('click', () => (part === selectedPart ? hideDetails() : selectReadingPart(part))); return button;
}
function drawReadingChildren() {
  const section = document.getElementById('reading-children'); const list = document.getElementById('child-parts'); list.replaceChildren();
  section.hidden = !expandedPart;
  if (expandedPart) {
    document.getElementById('reading-parent').textContent = `Children of ${partDisplayPath(expandedPart)} · ${expandedPart.title}`;
    for (const child of expandedPart.children) list.append(partButton(child, true));
  }
  partShown = undefined;
}

document.getElementById('reading-prev').addEventListener('click', () => stepReadingPart(-1));
document.getElementById('reading-next').addEventListener('click', () => stepReadingPart(1));
function drawReadingOverview() {
  const list = document.getElementById('parts'); list.replaceChildren();
  for (const part of storyParts) list.append(partButton(part));
  const toggle = document.getElementById('reading-overview'); toggle.hidden = !hasEnclosingGroups;
  document.getElementById('reading-overview-row').hidden = !hasEnclosingGroups;
  document.getElementById('reading-overview-label').textContent = hasEnclosingGroups ? opt.readingOverview === 'structure' ? `Enclosing groups (${storyRoots.length})` : `Named parts (${namedStoryParts.length})` : '';
  toggle.textContent = opt.readingOverview === 'structure' ? `Named parts (${namedStoryParts.length})` : `Enclosing groups (${storyRoots.length})`;
  partShown = undefined;
}
document.getElementById('reading-overview').addEventListener('click', () => {
  opt.readingOverview = opt.readingOverview === 'structure' ? 'named' : 'structure';
  storyParts = opt.readingOverview === 'structure' ? storyRoots : namedStoryParts;
  expandedPart = selectedPart && !storyParts.includes(selectedPart) ? selectedPart.parent : null;
  drawReadingOverview(); drawReadingChildren(); syncStrip(); dirty = true; syncURL();
});
drawReadingOverview();
document.getElementById('reading-expand').addEventListener('click', () => { if (!selectedPart?.children.length) return; expandedPart = selectedPart; drawReadingChildren(); syncStrip(); });
document.getElementById('reading-parent-back').addEventListener('click', () => selectReadingPart(expandedPart));
const hierarchyWarning = document.getElementById('reading-hierarchy-warning');
if (data.story?.hierarchy?.status === 'unavailable') {
  hierarchyWarning.hidden = false; hierarchyWarning.textContent = `Hierarchy unavailable (${data.story.hierarchy.reason}); showing native render order.`;
}
document.getElementById('reading-track').hidden = !storyParts.length;
const hasDocumentSpans = appendDocumentSpans(document.getElementById('strip'), data.documentProjection);
const hasDocumentProcesses = appendDocumentProcesses(document.getElementById('strip'), data.documentProjection, {
  onSelect: (id) => window.modelViewer?.selectRecord({ kind: 'narrative', id }),
  onRead: (id) => openReader(id),
});
const hasReadingPosition = storyParts.length > 0 || hasDocumentSpans || hasDocumentProcesses;
const readingToggle = document.getElementById('reading-toggle');
readingToggle.hidden = !hasReadingPosition;
function showReadingPosition(on) {
  opt.readingPosition = on;
  const visible = hasReadingPosition && on;
  document.getElementById('strip').hidden = !visible;
  document.body.classList.toggle('has-strip', visible);
  readingToggle.setAttribute('aria-pressed', String(visible));
  overStrip = false; tip.hidden = true;
  dirty = relayout = true; syncURL();
}
readingToggle.addEventListener('click', () => showReadingPosition(!opt.readingPosition));
document.getElementById('reading-hide').addEventListener('click', () => { showReadingPosition(false); readingToggle.focus(); });
showReadingPosition(opt.readingPosition);
function partsNow() {
  if (building()) { let at = -1; storyParts.forEach((part, i) => { if (bornAt(part.unit) <= tau) at = i; }); return at < 0 ? [] : [at]; }
  if (atEnd && !playing) return [];
  return partsAtTime(storyParts.map((part) => part.unit), now);
}
function syncStrip() {
  const key = selectedPart?.unit.id ?? ''; if (key === partShown) return; partShown = key;
  const ancestors = new Set(); for (let at = selectedPart?.parent; at; at = at.parent) ancestors.add(at);
  for (const button of document.querySelectorAll('#parts .part, #child-parts .part')) {
    const part = button.readingPart;
    button.classList.toggle('selected', part === selectedPart); button.classList.toggle('ancestor', ancestors.has(part)); button.setAttribute('aria-pressed', String(part === selectedPart));
  }
  document.getElementById('reading-current').textContent = selectedPart ? `${partDisplayPath(selectedPart)} · ${selectedPart.title}` : `Choose one of ${storyParts.length} ${hasEnclosingGroups && opt.readingOverview === 'structure' ? 'groups' : 'parts'}`;
  const expand = document.getElementById('reading-expand'); expand.hidden = !selectedPart?.children.length || expandedPart === selectedPart;
  expand.textContent = selectedPart?.children.length ? `Expand ${selectedPart.children.length} children` : 'Expand children';
  document.getElementById('reading-position').textContent = selectedPart
    ? selectedPart.words ? `Prose words ${proseNumber(selectedPart.wordStart + 1)}–${proseNumber(selectedPart.wordEnd)} / ${proseNumber(totalProseWords)}` : `No prose words · boundary ${proseNumber(selectedPart.wordStart)} / ${proseNumber(totalProseWords)}`
    : `${proseNumber(totalProseWords)} prose words`;
  const siblings = readingSiblings();
  document.getElementById('reading-prev').disabled = !selectedPart || siblings.indexOf(selectedPart) <= 0;
  document.getElementById('reading-next').disabled = !siblings.length || siblings.indexOf(selectedPart) === siblings.length - 1;
}
function partLines(part, hint = true, includeEvents = false) {
  const { timing } = part; const [a, b] = timing.range ?? [null, null];
  const tells = [...new Set((part.unit.tells ?? []).map((tell) => tell.eventId))].map((id) => ({ id, event: byId.get(id) }));
  const relative = {
    before: "Linked date range is entirely before the previous part's.",
    after: "Linked date range is entirely after the previous part's.",
    overlap: 'Linked date ranges overlap; Event order within the prose is not declared.',
    unknown: 'Time relative to the previous part is unknown: one or both lacks complete linked dates.',
  }[part.relativeToPrevious];
  const coverage = `${timing.dated} of ${timing.linked} linked Events have complete dates`
    + (timing.undated ? ` · ${timing.undated} undated or partly dated` : '')
    + (timing.missing ? ` · ${timing.missing} unavailable` : '');
  const eventTime = (event) => !event ? 'Unavailable' : !Number.isFinite(event.start) ? 'Undated'
    : `${timeText(event.start, 2)}${Number.isFinite(event.end) ? event.end > event.start ? ` to ${timeText(event.end, 2)}` : '' : ' · end undated'}`;
  return [['k', `${hasEnclosingGroups && opt.readingOverview === 'structure' && !part.parent ? 'Group' : 'Part'} ${partDisplayPath(part)} · ${part.words.toLocaleString('en-GB')} prose words`], ['v', part.unit.title || part.title],
    ['m', timing.range ? `Dated linked Events: ${month(a)}${b > a ? ` to ${month(b)}` : ''}`
      : timing.linked ? 'No complete linked Event dates are available' : 'World time is unlinked; this part remains in reading order'],
    ...(timing.linked ? [['a', coverage]] : []),
    ...(timing.dated > 1 ? [['a', 'Earliest to latest linked date; gaps may occur between Events.']] : []),
    ...(relative ? [['a', relative]] : []),
    ...(includeEvents && tells.length ? [['a', 'Events linked as depicted by this part:'], ...tells.map(({ id, event }) => ['num-line', `${eventTime(event)}: ${clip(event?.label ?? id, 90)}`])] : []),
    ...(hint ? [['a', 'Click to select this document and inspect its links. The graph and time stay in place.']] : [])];
}
function showPartTip(part, event) {
  tip.replaceChildren(...partLines(part).map(([cls, text]) => tipLine(cls, text))); tip.hidden = false; const w = tip.offsetWidth; const h = tip.offsetHeight;
  tip.style.left = `${Math.min(innerWidth - w - 12, Math.max(12, event.clientX - w / 2))}px`; tip.style.top = `${Math.max(12, event.clientY - h - 18)}px`;
}
function selectStoryPart(part) {
  publishRecord({ kind: 'narrative', id: part.unit.id });
  stop(); selectedPart = part; selectedEventIds.clear();
  for (const tell of part.unit.tells ?? []) selectedEventIds.add(tell.eventId);
  closeReader();
  showThoughts(true); apply(); syncStrip(); extrasDirty = true;
  const read = document.createElement('button'); read.className = 'tool part-read'; read.textContent = 'Read this part';
  read.addEventListener('click', () => openReader(part.unit.id));
  const partInfo = partLines(part, false);
  const lines = partInfo.slice(0, 2).map(([cls, text]) => tipLine(cls, text));
  lines.push(read, tipLine('a', part.children.length
    ? 'This parent keeps its own Event links. Child links remain separate. World time is unchanged.'
    : terrain.on ? 'This passage is highlighted above the terrain. World time is unchanged.'
    : 'Gold links connect this passage to the Events it depicts. World time is unchanged.'));
  const disclosure = document.createElement('details'); disclosure.className = 'part-events';
  const summary = document.createElement('summary'); summary.textContent = `Linked Events (${part.timing.linked})`; disclosure.append(summary);
  disclosure.append(tipLine('a', `Document node: ${part.unit.id}`));
  for (const [cls, text] of partInfo.slice(2)) disclosure.append(tipLine(cls, text));
  if (terrain.on) {
    const connections = document.createElement('button'); connections.className = 'tool part-read'; connections.textContent = 'Show connections in Processes';
    connections.addEventListener('click', () => { setLayout('together'); selectStoryPart(part); }); disclosure.append(connections);
  }
  for (const [cls, text] of partLines(part, false, true).filter(([cls]) => cls === 'num-line')) disclosure.append(tipLine(cls, text));
  lines.push(disclosure);
  showDetails(lines);
}
// The shared viewer loads this module before activating it, when clicks are ignored.
// Restore the requested reader once, without reopening it on later view changes.
if (params.has('read') && readerUnits().length) {
  openReader();
  if (params.get('read') === 'full') fullReader(true);
}

const thoughtsButton = document.getElementById('thoughts');
const showThoughts = (on, explicit = true) => { if (explicit) setLayerVisibility('notes', on); else if (on) opt.show.add('notes'); else opt.show.delete('notes'); mind.visible = on; thoughtsButton.classList.toggle('on', on); thoughtsButton.setAttribute('aria-pressed', String(on)); thoughtsButton.textContent = 'Documents & notes'; if (!on) tip.hidden = true; syncPanel(); syncURL(); dirty = true; };
thoughtsButton.addEventListener('click', () => showThoughts(!mind.visible)); showThoughts(mind.visible, false);
thoughtsButton.hidden = !notes.length;
function setNoteLayout(layout) {
  if (!['floors', 'original', 'nearby', 'overhead', 'centered'].includes(layout) || opt.noteLayout === layout) return;
  explicitNoteLayout = true; opt.noteLayout = layout;
  placeNotes(); drawNotes();
  if (opt.camera === 'locked') fitLocked();
  syncPanel(); syncURL(true); dirty = true; extrasDirty = true;
}
for (const button of document.querySelectorAll('#note-layouts button')) button.addEventListener('click', () => setNoteLayout(button.dataset.noteLayout));
function setEventLayout(layout) {
  if (!['traditional', 'nested'].includes(layout) || opt.eventLayout === layout) return;
  opt.eventLayout = layout;
  computeLayout(); syncPanel(); syncURL(true); dirty = true; extrasDirty = true;
  if (opt.camera === 'locked') placeLocked(true);
}
for (const button of document.querySelectorAll('#event-layouts button')) button.addEventListener('click', () => setEventLayout(button.dataset.eventLayout));
// The world's band, beneath the characters or above them; a choice only when the model has both.
const worldSection = document.getElementById('world-band-section');
const syncWorld = () => { for (const button of worldSection?.querySelectorAll('[data-world]') ?? []) button.setAttribute('aria-pressed', String(button.dataset.world === opt.world)); };
function setWorldBand(world) {
  if (!['below', 'above'].includes(world) || opt.world === world) return;
  opt.world = world; orderBands(); syncWorld();
  computeLayout(); syncPanel(); syncURL(true); dirty = true; extrasDirty = true;
  if (opt.camera === 'locked') placeLocked(true);
}
if (worldSection) {
  worldSection.hidden = !(groups.some(isCharacter) && groups.some((group) => !isCharacter(group)));
  syncWorld();
  for (const button of worldSection.querySelectorAll('[data-world]')) button.addEventListener('click', () => setWorldBand(button.dataset.world));
}
function setAllNoteAttachments(on) {
  opt.allNoteAttachments = on;
  if (on) { opt.edges = true; if (!opt.show.has('notes')) showThoughts(true); }
  drawNotes(); syncPanel(); syncURL(true); dirty = true; extrasDirty = true;
}
document.getElementById('note-links-all').addEventListener('click', () => setAllNoteAttachments(!opt.allNoteAttachments));

// The bundled local viewer does not offer QR-code hosting.
const qrPanel = document.getElementById('qr-panel');
qrPanel.hidden = true; document.getElementById('qr').hidden = true;
if (data.constructionTiming === 'unavailable') document.querySelector('[data-mode="construction"]')?.remove();

// ---- the toolbar ------------------------------------------------------------------------------------------------------------------
// A row that turns a kind of record or a lens on and off: a switch the keyboard can reach and turn (Enter or Space).
function switchRow() {
  const row = document.createElement('div'); row.className = 'toggle'; row.setAttribute('role', 'switch'); row.tabIndex = 0; row.setAttribute('aria-checked', 'false');
  row.addEventListener('keydown', (event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); event.stopPropagation(); row.click(); } });
  return row;
}
const KINDS = [
  ['processes', 'Numerical curves', '#9fc3ff', () => measures.length, 'Each numerical process, and each recorded Cut answer compared over time'],
  ['threads', 'Events moving them', '#ffffff', () => threads.length, 'Events drawn through every numerical process they move'],
  ['decisions', 'Decisions', '#ffffff', () => decisions.length, 'Decisions the model drew, at their moment'],
  ['lovefear', 'Love or fear of the acts', '#ffb057', () => lenses.length, 'The fear-or-love lens\'s reading of each act: how much comes from love and how much from fear'],
  ['numbers', 'Numerical readings', '#7fe0e6', () => numericCuts.length, 'Recorded numerical Cuts, each at its own time'],
  ['causal', 'Causal links', '#ff8a4c', () => causalAll.length, 'Declared causes, enables, constrains and realized forecasts between Events'],
  ['notes', 'Documents & notes', '#c9d4ff', () => notes.length, 'The documents, passages and notes in the model\'s graph'],
  ['events', 'The tree of Events', '#e9e8e2', () => nodes.filter((node) => node.kind === 'event').length, 'Events as bars over their time, in their declared containment'],
  ['subsidiary', 'Life processes and change phases', '#b9aefc', () => nodes.filter((node) => node.kind === 'sub').length, 'The slow processes that run through a whole life (body, kin, work…) and the phases of each change'],
  ['prose', 'Prose, part by part', '#fff0d0', () => prose.length, 'Each part of the story over the moments it tells'],
];
const depthNote = { 0: 'The root Events alone.', 1: 'With the Events the roots contain.', 2: 'With the Events those contain.', 3: 'With a third level of contained Events.', 4: 'With a fourth level.', 5: 'Deeper still.', 6: 'The whole tree.' };
// The toolbar, the legend and what was clicked stand together on the right.
const panel = document.getElementById('side');
// Keep the temporal detail panel within the viewport; the shell owns popups.
// A panel that opens from the top row ends above the time bar; a menu that opens up from the bar keeps its own height.
function fitOpenPanels() {
  const bar = document.querySelector('.hud.bar')?.getBoundingClientRect(), floor = bar?.height ? bar.top - 8 : innerHeight - 12;
  for (const panel of document.querySelectorAll('.pop:not([hidden]), #details:not([hidden])')) {
    if (panel.closest('.bar')) continue;
    panel.style.maxHeight = `${Math.max(0, floor - panel.getBoundingClientRect().top)}px`;
  }
}
addEventListener('resize', fitOpenPanels);
// The shared page shell owns popup controls for every representation.
// Which story: every run the viewer has open, the one an agent worked on last first. Choosing one opens the view on it,
// keeping how it is shown.
fetch('data/index.json', { cache: 'no-store' }).then((response) => response.json()).then((index) => {
  const runs = [...(index.runs ?? [])].sort((a, b) => String(b.lastCall ?? '').localeCompare(String(a.lastCall ?? ''))); if (runs.length < 2) return;
  const select = document.getElementById('story'); select.hidden = false;
  for (const run of runs) { const option = document.createElement('option'); option.value = run.name; option.textContent = run.label ?? run.title ?? run.name; option.selected = run.name === dataName; select.append(option); }
  select.addEventListener('change', () => {
    // Settings follow the reader to the next run, but not a view the model chose for this one: from such a view the next
    // run opens as it opens, with its own chosen view.
    const current = new URLSearchParams(location.search), chosen = current.get('chosen'), following = chosen && chosen !== 'none' && !current.has('adjusted');
    const next = following ? new URLSearchParams() : current; next.set('data', select.value); for (const key of ['at', 'pose', 'focus', ...(currentPreset && next.has('focus') ? ['t0', 't1'] : []), 'lenses', 'level', 'adjusted', ...(chosen === 'none' ? [] : ['chosen'])]) next.delete(key);
    location.search = next.toString().replace(/%2C/g, ',').replace(/%3A/g, ':').replace(/\+/g, '%20').replace(/=(&|$)/g, '$1');
  });
}).catch(() => { /* one run, or none to choose from */ });
// Shining, or less shining: the full glare of the stage or a quieter one.
function applyShine() {
  [bloom.strength, bloom.radius, bloom.threshold] = (terrain.on ? TERRAIN_GLARE : GLARE)[opt.glare];
  // Many short events can land on the same pixel. In the soft view,
  // overlapping markers and links keep their hue instead of adding to white.
  for (const layer of [extraGlows, arcsBuffer, mindLines, noteLinks]) {
    layer.object.material.blending = opt.glare === 'soft' ? THREE.NormalBlending : THREE.AdditiveBlending;
  }
  const dim = opt.glare === 'soft' ? 0.5 : 1; scene.traverse((object) => { if (object.isSprite) object.material.opacity = dim; });
}
const setShine = (glare) => { opt.glare = glare; applyShine(); dirty = true; syncPanel(); syncURL(); };
document.getElementById('shine').addEventListener('click', () => setShine(opt.glare === 'full' ? 'soft' : 'full'));
// Edges: the lines that link one thing to another, shown or hidden.
function setEdges(on) { opt.edges = on; dirty = true; extrasDirty = true; syncPanel(); syncURL(); }
document.getElementById('edges').addEventListener('click', () => setEdges(!opt.edges));
// Everything: every kind of record, every lens and the whole tree; pressed again, the view as the stage showed it.
const isEverything = () => !opt.detailProjection && !opt.unimportant && !opt.hideUnopened && !opt.hideFlat && !opt.onlyChanging && !opt.hideUndated && KINDS.every(([key, , , count]) => !count() || opt.show.has(key)) && opt.lenses.size === lensList.length && opt.depth >= MAX_DEPTH;
function setEverything(on) {
  opt.detailLevel = null; opt.processScope = null; opt.importance = null;
  opt.hideUnopened = false;
  opt.hideFlat = false;
  opt.onlyChanging = !on;
  opt.hideUndated = false;
  layerOverrides.clear(); explicitDepth = on; explicitEverything = on;
  if (on) for (const key of ALL_SHOW) layerOverrides.set(key, true);
  opt.lenses = new Set(on ? lensList.map((lens) => lens.id) : []); opt.depth = on ? MAX_DEPTH : defaultDepth(opt.layout, MAX_DEPTH);
  applyLayoutDefaults(); showThoughts(opt.show.has('notes'), false); computeLayout(); apply(); syncPanel(); syncURL(); extrasDirty = true;
}
document.getElementById('everything').addEventListener('click', () => setEverything(!isEverything()));
for (const button of document.querySelectorAll('#cameras button')) button.addEventListener('click', () => setCamera(button.dataset.camera));
for (const button of document.querySelectorAll('#modes button')) button.addEventListener('click', () => { stop(); opt.mode = button.dataset.mode; atEnd = true; tau = C1; now = F.b; apply(); syncPanel(); syncURL(); });
for (const button of document.querySelectorAll('#speeds button')) button.addEventListener('click', () => { opt.speed = Number(button.dataset.speed); if (playing) { stop(); play(); } syncPanel(); syncURL(); });
for (const button of document.querySelectorAll('#presets button')) {
  if ((!calendarTime && button.dataset.preset === 'centuries') || (!lives.length && button.dataset.preset === 'life')) button.hidden = true;
  if (!calendarTime && button.dataset.preset === 'world') button.textContent = 'Full time range';
  button.addEventListener('click', () => preset(button.dataset.preset));
}
// The shared Show it as menu calls temporalController.activate for these layouts.
{ const depths = document.getElementById('depths'); for (let level = 0; level <= MAX_DEPTH; level += 1) { const button = document.createElement('button'); button.textContent = String(level); button.addEventListener('click', () => { opt.detailLevel = null; opt.processScope = null; explicitDepth = true; opt.depth = level; computeLayout(); syncPanel(); syncURL(); }); depths.append(button); } }
const processFocus = document.getElementById('process-focus');
const subjectByLife = new Map([...referents.values()].filter((referent) => referent.life).map((referent) => [referent.life, referent]));
// Focus lists each whole under whose it is, as containment declares it: each person in the story's order, then the other
// things with lives, then the rest of the world. Within one, a whole's parts follow it, indented, in time order.
function focusGroups() {
  const options = processDetail.options.filter((item) => treeById.has(item.id)); const optionIds = new Set(options.map((item) => item.id));
  const ownerOf = (id) => treeById.get(id)?.owner ?? null;
  const optionAbove = (id) => { for (let at = treeById.get(id)?.parent, hops = 0; at && hops < 64; at = treeById.get(at)?.parent, hops += 1) if (optionIds.has(at)) return at; return null; };
  const below = new Map();
  for (const item of options) { const above = optionAbove(item.id); push(below, above && ownerOf(above) === ownerOf(item.id) ? above : `whole:${ownerOf(item.id)}`, item); }
  const byTime = (a, b) => (treeById.get(a.id)?.start ?? Infinity) - (treeById.get(b.id)?.start ?? Infinity) || a.label.localeCompare(b.label);
  const seen = new Set();
  const walk = (key, depth, out) => { for (const item of (below.get(key) ?? []).sort(byTime)) { if (seen.has(item.id)) continue; seen.add(item.id); out.push({ item, depth }); walk(item.id, depth + 1, out); } return out; };
  const nameOf = (owner) => (owner ? data.people.find((person) => person.id === owner)?.name ?? referents.get(owner)?.name ?? owner : 'The world');
  const rank = (owner) => { const i = principals.findIndex((person) => person.id === owner); return i >= 0 ? i : owner ? principals.length : principals.length + 1; };
  return [...new Set(options.map((item) => ownerOf(item.id)))].sort((a, b) => rank(a) - rank(b) || nameOf(a).localeCompare(nameOf(b)))
    .map((owner) => ({ owner, name: nameOf(owner), entries: walk(`whole:${owner}`, 0, []) })).filter((group) => group.entries.length);
}
for (const group of focusGroups()) {
  const holder = document.createElement('optgroup'); holder.label = group.name;
  for (const { item, depth } of group.entries) {
    const option = document.createElement('option'); option.value = item.id;
    // A life is its owner's whole; every other whole is named by its own Event.
    const name = subjectByLife.has(item.id) ? `${subjectByLife.get(item.id).name}, whole` : clip(item.label, 64);
    option.textContent = `${' '.repeat(Math.min(depth, 6))}${name}`;
    option.title = treeById.get(item.id)?.description || item.label; holder.append(option);
  }
  processFocus.append(holder);
}
async function setProcessDetail(level, { scope = opt.processScope, fit = false } = {}) {
  if (terrain.on) await setLayout('layers');
  opt.detailLevel = level; opt.processScope = scope; explicitEverything = false;
  computeLayout();
  // A level that shows nothing in this view is passed over, so less detail never empties it.
  const shownHere = () => (opt.layout === 'layers' ? rows.some((row) => row.inL) || nodes.some((node) => node.inL) : rows.some((row) => row.inT) || nodes.some((node) => node.inT));
  while (opt.detailProjection && opt.detailLevel < opt.detailProjection.maxLevel && !shownHere()) { opt.detailLevel += 1; computeLayout(); }
  if (fit) {
    animation = null;
    const event = treeById.get(opt.processScope);
    if (event?.reach) {
      const [start, end] = event.reach, pad = Math.max((end - start) * 0.04, calendarTime ? 0.02 : 0.1);
      currentPreset = null; setView(start - pad, end + pad);
    } else preset('story', false);
  }
  apply(); syncPanel(); syncURL(true); extrasDirty = true;
  if (opt.camera === 'locked') { fitLocked(); placeLocked(true); }
  dispatchEvent(new Event('resize'));
}
processFocus.addEventListener('change', () => setProcessDetail(0, { scope: processFocus.value || null, fit: true }));
// Importance: each scale's audience, and how far down its levels to go.
const importancePicker = document.getElementById('importance');
const levelName = (key) => key.replaceAll('_', ' ');
for (const scale of importanceScales) {
  const group = document.createElement('optgroup'); group.label = clip(scale.audience, 60);
  scale.levels.forEach((level, index) => {
    const option = document.createElement('option'); option.value = JSON.stringify([scale.id, index + 1]);
    option.textContent = index === 0 ? `Only ${levelName(level.key)}` : `Down to ${levelName(level.key)}`;
    option.title = level.anchor; group.append(option);
  });
  importancePicker.append(group);
}
document.getElementById('importance-label').hidden = !importanceScales.length;
importancePicker.addEventListener('change', () => {
  const [scale, top] = importancePicker.value ? JSON.parse(importancePicker.value) : [null, 1];
  opt.importance = scale; opt.importanceTop = top; explicitEverything = false;
  computeLayout(); apply(); syncPanel(); syncURL(); extrasDirty = true;
});
document.getElementById('less-detail').addEventListener('click', () => setProcessDetail(Math.max(0, (opt.detailLevel ?? Math.max(1, opt.depth - 1)) - 1)));
document.getElementById('more-detail').addEventListener('click', () => setProcessDetail((opt.detailLevel ?? Math.max(0, opt.depth - 1)) + 1));
{ const kinds = document.getElementById('kinds');
  for (const [key, name, swatch, count, about] of KINDS) {
    const n = count(); if (!n) continue; const row = switchRow(); row.dataset.key = key; row.style.setProperty('--swatch', swatch); if (about) row.title = about;
    row.innerHTML = '<span class="box"></span><span class="name"></span><span class="n"></span>'; row.querySelector('.name').textContent = name; row.querySelector('.n').textContent = n;
    row.addEventListener('click', () => { if (key === 'notes') { showThoughts(!opt.show.has('notes')); return; } setLayerVisibility(key, !opt.show.has(key)); computeLayout(); apply(); syncPanel(); syncURL(); }); kinds.append(row);
  } }
const unopenedButton = document.createElement('button'); unopenedButton.id = 'hide-unopened'; unopenedButton.className = 'tool switch'; unopenedButton.textContent = 'Hide unopened processes';
unopenedButton.setAttribute('aria-pressed', String(opt.hideUnopened));
const unopenedHelp = document.createElement('div'); unopenedHelp.className = 'note';
unopenedHelp.textContent = 'Hides concurrent process branches without child Events, Cuts, numerical paths, or other declared development. Straightness does not mean unmodeled. Constant sampled values stay visible.';
unopenedButton.title = unopenedHelp.textContent;
document.getElementById('show-section').append(unopenedButton, unopenedHelp);
function setHideUnopened(on) {
  opt.hideUnopened = on; computeLayout(); apply(); syncPanel(); syncURL(true); extrasDirty = true;
}
unopenedButton.addEventListener('click', () => setHideUnopened(!opt.hideUnopened));
const flatButton = document.createElement('button'); flatButton.id = 'hide-flat'; flatButton.className = 'tool switch'; flatButton.textContent = 'Hide flat lines';
flatButton.setAttribute('aria-pressed', String(opt.hideFlat));
const flatHelp = document.createElement('div'); flatHelp.className = 'note';
flatHelp.textContent = 'Hides flat numerical curves and, in the unrestricted view, Event interval bars. Coarse and focused views retain parent outlines so the whole stays visible. Flat does not mean unmodeled.';
flatButton.title = flatHelp.textContent; document.getElementById('show-section').append(flatButton, flatHelp);
// The Smooth slider in the Time panel: how far steps between readings blend, for reading the shape at a glance.
const smoothingInput = document.getElementById('smoothing');
if (smoothingInput) {
  smoothingInput.value = String(Math.round(opt.smoothing * 100));
  smoothingInput.addEventListener('input', () => { opt.smoothing = Number(smoothingInput.value) / 100; for (const row of rows) layRow(row); syncURL(); });
}
function setHideFlat(on) {
  opt.hideFlat = on; computeLayout(); apply(); syncPanel(); syncURL(true); extrasDirty = true;
}
flatButton.addEventListener('click', () => setHideFlat(!opt.hideFlat));
const changingButton = document.createElement('button'); changingButton.id = 'every-row'; changingButton.className = 'tool switch'; changingButton.textContent = 'Show every row';
changingButton.setAttribute('aria-pressed', String(!opt.onlyChanging));
const changingHelp = document.createElement('div'); changingHelp.className = 'note';
changingHelp.textContent = 'Off by default: show changing rows or the model\'s chosen rows. On, include unchanging lines and rows of single moments too. If the selection is empty at this level, other available rows appear. Your scope and display filters still apply.';
changingButton.title = changingHelp.textContent; document.getElementById('show-section').append(changingButton, changingHelp);
function setOnlyChanging(on) {
  opt.onlyChanging = on; computeLayout(); apply(); syncPanel(); syncURL(true); extrasDirty = true;
}
changingButton.addEventListener('click', () => setOnlyChanging(!opt.onlyChanging));
const undatedButton = document.createElement('button'); undatedButton.id = 'hide-undated'; undatedButton.className = 'tool switch'; undatedButton.textContent = 'Hide undated notes';
undatedButton.setAttribute('aria-pressed', String(opt.hideUndated));
const undatedHelp = document.createElement('div'); undatedHelp.className = 'note';
undatedHelp.textContent = 'Hides documents and notes that are about no dated Event, such as notes on a whole process or person, and notes that only link to other notes. Off by default. A selected document stays.';
undatedButton.title = undatedHelp.textContent; undatedButton.hidden = !notes.length || notes.every((light) => !undatedNote(light.userData.id));
undatedHelp.hidden = undatedButton.hidden; document.getElementById('show-section').append(undatedButton, undatedHelp);
function setHideUndated(on) {
  opt.hideUndated = on; apply(); syncPanel(); syncURL(true); dirty = true; extrasDirty = true;
}
undatedButton.addEventListener('click', () => setHideUndated(!opt.hideUndated));
const namesButton = document.createElement('button'); namesButton.id = 'big-names'; namesButton.className = 'tool switch'; namesButton.textContent = 'Big names';
const namesHelp = document.createElement('div'); namesHelp.className = 'note';
namesHelp.textContent = 'Each group’s name large behind its own processes, so it stays clear whose processes these are when many show. Off by default.';
namesButton.title = namesHelp.textContent; namesButton.hidden = groups.length < 2; namesHelp.hidden = namesButton.hidden;
document.getElementById('show-section').append(namesButton, namesHelp);
function setBigNames(on) {
  opt.names = on ? 'big' : 'small'; apply(); syncPanel(); syncURL(true); dirty = true;
}
namesButton.addEventListener('click', () => setBigNames(!bigNamesNow));
{ const box = document.getElementById('lenses');
  for (const lens of lensList) {
    const row = switchRow(); row.dataset.lens = lens.id; row.style.setProperty('--swatch', [...lens.palette.values()][0]);
    row.innerHTML = '<span class="box"></span><span class="name"></span><span class="keys"></span><span class="n"></span>';
    const counted = actCounts(lens.acts); row.querySelector('.name').textContent = lens.name; row.querySelector('.n').textContent = counted.acts;
    row.title = `${counted.acts} ${counted.acts === 1 ? 'record' : 'records'} read${counted.deeper ? `, ${counted.deeper} of them deeper, into the kinds within an answer` : ''}\n\n${lens.question ?? ''}${lens.why ? `\n\n${lens.why}` : ''}`;
    for (const hex of [...lens.palette.values()].slice(0, 5)) { const i = document.createElement('i'); i.style.background = hex; row.querySelector('.keys').append(i); }
    row.addEventListener('click', () => { if (opt.lenses.has(lens.id)) opt.lenses.delete(lens.id); else opt.lenses.add(lens.id); syncPanel(); syncURL(); extrasDirty = true; }); box.append(row);
    const key = document.createElement('div'); key.className = 'lens-key'; key.dataset.lens = lens.id;
    for (const [answer, hex] of [...lens.palette, ['remainder', REMAINDER]]) { const item = document.createElement('span'); const dot = document.createElement('i'); dot.style.background = hex; item.append(dot, document.createTextNode(answer.replace(/_/g, ' '))); key.append(item); }
    box.append(key);
  }
  if (!lensList.length) box.closest('section').hidden = true; }
if (!hasTree) { document.querySelector('#layouts [data-layout="layers"]').hidden = true; document.getElementById('depth-section').hidden = true; }
// On large models the full key can take up the entire height used to frame the scene.
// Expand it over the field so the camera never shrinks the model to make room for a long list.
{ const key = document.getElementById('colour-key');
  let list = key;
  if (groups.length > 4) {
    const menu = document.createElement('details'), summary = document.createElement('summary');
    const swatches = document.createElement('span'); swatches.setAttribute('aria-hidden', 'true');
    for (const hue of [...new Set(groups.map((group) => group.hue))].slice(0, 5)) {
      const dot = document.createElement('i'); dot.style.background = hue; swatches.append(dot);
    }
    summary.append(swatches, `Colour key · ${groups.length.toLocaleString()} groups`);
    list = document.createElement('div'); list.className = 'colour-list'; list.tabIndex = 0;
    menu.append(summary, list); key.append(menu);
    addEventListener('pointerdown', (event) => { if (menu.open && !menu.contains(event.target)) menu.open = false; });
    menu.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && menu.open) { event.stopPropagation(); menu.open = false; summary.focus(); }
    });
  }
  const entry = (hue, text, about) => { const item = document.createElement('span'); const dot = document.createElement('i'); dot.style.background = hue; item.title = about; item.append(dot, document.createTextNode(text)); list.append(item); };
  for (const group of groups) entry(group.hue, group.label, `${group.label}: processes and Events in this colour`);
  if (rows.some((row) => row.measure.remainder)) entry('#77756f', 'left open', 'Grey: what a Cut\'s answers leave open');
  key.hidden = !groups.length; }
{ const whose = document.getElementById('whose'); for (const group of groups) { const item = document.createElement('span'); const dot = document.createElement('i'); dot.style.background = group.hue; item.append(dot, document.createTextNode(group.label)); whose.append(item); } }
document.getElementById('all').addEventListener('click', () => { const all = KINDS.every(([key]) => opt.show.has(key)); layerOverrides.clear(); if (!all) for (const key of ALL_SHOW) layerOverrides.set(key, true); applyLayoutDefaults(); showThoughts(opt.show.has('notes'), false); computeLayout(); apply(); syncPanel(); syncURL(); });
document.getElementById('lenses-all').addEventListener('click', () => { opt.lenses = opt.lenses.size === lensList.length ? new Set() : new Set(lensList.map((lens) => lens.id)); syncPanel(); syncURL(); extrasDirty = true; });
function syncPanel() {
  if (!ready) return;
  syncProcessDataHint();
  showAboutChip();
  const on = (selector, attr, value) => { for (const button of document.querySelectorAll(selector)) button.classList.toggle('on', button.dataset[attr] === String(value)); };
  document.getElementById('play').setAttribute('aria-label', building() ? 'Play the construction' : `Play ${playLabel.toLowerCase()}`);
  document.getElementById('layout-note').textContent = { together: 'Every process on its own scale in one field.', layers: "The model's tree level by level: the world, what it holds and the parts of each, every process at the level of what holds it.", terrain: data.people.length ? 'Every function of the model as one terrain: the lives and their shocks, the processes they run through, what they want, feel and expect, and the world behind them.' : 'Every function of the model as one terrain, with the Events that happen in them and the world behind them.' }[opt.layout];
  if (opt.eventLayout === 'nested' && opt.layout === 'layers') document.getElementById('layout-note').textContent = 'The declared containment tree, with each branch kept together and numeric processes beneath their home Event.';
  document.getElementById('note-layout-section').hidden = !notes.length || terrain.on;
  document.getElementById('event-layout-section').hidden = !hasTree || terrain.on;
  for (const button of document.querySelectorAll('#event-layouts button')) { const active = button.dataset.eventLayout === opt.eventLayout; button.classList.toggle('on', active); button.setAttribute('aria-pressed', String(active)); }
  setText('event-layout-note', opt.eventLayout === 'nested' ? 'Child Events stay beneath their parent branch, grouped by declared character lives. Shared Events appear once. Time and detail filters still apply.' : 'The traditional side-by-side lanes, with each level spread across the field.');
  for (const button of document.querySelectorAll('#note-layouts button')) {
    const active = button.dataset.noteLayout === opt.noteLayout;
    button.classList.toggle('on', active); button.setAttribute('aria-pressed', String(active));
  }
  setText('note-layout-note', {
    floors: 'Each document on the floor of what it belongs to: at its moment when it is about a dated Event, else where its process or home Event begins, else beside the note it links to. The default in the tree.',
    original: 'The original band behind the processes, with Event and document links visible when Edges is on.',
    nearby: 'Lights beside their processes; general notes in the margin.',
    overhead: 'Lights spread above their processes; general notes in a separate overhead area.',
    centered: 'Pages and notes gathered above the middle of the model. Linked Event times stay fixed; general notes remain undated.',
  }[opt.noteLayout]);
  const allAttachments = document.getElementById('note-links-all');
  allAttachments.classList.toggle('on', opt.allNoteAttachments); allAttachments.setAttribute('aria-pressed', String(opt.allNoteAttachments));
  setText('note-links-note', opt.allNoteAttachments
    ? opt.edges ? 'All attachments available in this view. Time and detail filters still apply; Graph shows records without temporal positions.' : 'All attachments is selected, but Edges is off.'
    : 'Enable All attachments to see connections without hovering. Otherwise this layout’s usual links are shown, with more on hover or selection.');
  const lifeName = lives.length ? `${lives[lifeTurn % lives.length].name}'s life` : 'A life';
  setText('t-show', { together: 'Processes', layers: 'Tree', terrain: 'Terrain' }[opt.layout]); setText('t-camera', { spin: 'Spinning', free: 'Free', locked: 'Locked' }[opt.camera]);
  setText('t-time', currentPreset ? { story: presetNames.story, life: lifeName, centuries: 'Centuries', world: presetNames.world }[currentPreset] : spanText(F.a, F.b));
  setText('t-play', `${building() ? 'The construction' : playLabel}${opt.speed !== 1 ? ` · ${{ 0.25: '¼', 0.5: '½' }[opt.speed] ?? opt.speed}×` : ''}`);
  setText('mode-note', building() ? 'The model and the story graph as the agent built them, step by step, with its own reasons as captions.' : 'History plays forward: the processes draw on, and events, decisions and thoughts arrive as their moments come.');
  const shine = document.getElementById('shine'); shine.setAttribute('aria-pressed', String(opt.glare === 'full')); setText('shine', 'Shining');
  document.getElementById('everything').setAttribute('aria-pressed', String(isEverything()));
  unopenedButton.setAttribute('aria-pressed', String(opt.hideUnopened));
  flatButton.setAttribute('aria-pressed', String(opt.hideFlat));
  changingButton.setAttribute('aria-pressed', String(!opt.onlyChanging));
  undatedButton.setAttribute('aria-pressed', String(opt.hideUndated)); undatedButton.classList.toggle('on', opt.hideUndated);
  namesButton.setAttribute('aria-pressed', String(bigNamesNow)); namesButton.classList.toggle('on', bigNamesNow);
  const projected = opt.detailProjection;
  processFocus.value = opt.processScope ?? '';
  { const scale = importanceScales.find((item) => item.id === opt.importance);
    importancePicker.value = scale ? JSON.stringify([scale.id, Math.min(opt.importanceTop, scale.levels.length)]) : ''; }
  document.getElementById('coarse-view').setAttribute('aria-pressed', String(Boolean(projected && projected.level === 0 && !terrain.on)));
  document.getElementById('less-detail').disabled = projected?.level === 0;
  document.getElementById('more-detail').disabled = Boolean(projected && projected.level >= projected.maxLevel);
  setText('t-detail', projected && !terrain.on ? (projected.level === 0 ? 'coarse' : String(projected.level)) : '');
  const detailStatus = document.getElementById('process-detail-status'); detailStatus.hidden = !projected || terrain.on;
  if (projected) {
    const shownRows = rows.filter(visibleRow).length;
    detailStatus.textContent = `${projected.level === 0 ? 'Coarse overview' : `Detail ${projected.level}`} · ${nodes.filter((node) => (opt.layout === 'layers' ? node.inL : node.inT)).length} outlines · ${shownRows} numerical curves${opt.processScope ? ' · the whole stays visible as its parts open' : ''}`;
  }
  document.getElementById('edges').setAttribute('aria-pressed', String(opt.edges)); setText('edges', 'Edges');
  on('#cameras button', 'camera', opt.camera); on('#modes button', 'mode', opt.mode); on('#speeds button', 'speed', opt.speed); on('#layouts button', 'layout', opt.layout);
  for (const button of document.querySelectorAll('#presets button')) button.classList.toggle('on', button.dataset.preset === currentPreset);
  const life = document.querySelector('#presets [data-preset="life"]'); if (life) { life.textContent = currentPreset === 'life' ? lifeName : 'A life'; life.hidden = !lives.length; }
  for (const [i, button] of [...document.querySelectorAll('#depths button')].entries()) button.classList.toggle('on', !projected && i === opt.depth);
  document.getElementById('depth-note').textContent = depthNote[opt.depth] ?? '';
  for (const row of document.querySelectorAll('#kinds .toggle')) row.setAttribute('aria-checked', String(row.classList.toggle('on', opt.show.has(row.dataset.key))));
  for (const row of document.querySelectorAll('#lenses .toggle')) row.setAttribute('aria-checked', String(row.classList.toggle('on', opt.lenses.has(row.dataset.lens))));
  for (const key of document.querySelectorAll('#lenses .lens-key')) key.hidden = !opt.lenses.has(key.dataset.lens);
  document.getElementById('span').textContent = `${[F.a, F.b].map((t) => { const year = Math.round(t); return !calendarTime || F.s <= 30 ? timeText(t) : PRESENT - year >= 5000 ? timeText(year) : yearText(year); }).join(' – ')} · ${spanText(F.a, F.b)}${F.w > 0.5 ? ' · years before the present, on a log scale' : ''}`;
}
addEventListener('keydown', (event) => {
  if (event.target.closest?.('input, textarea, select') || event.metaKey || event.ctrlKey) return;
  const keys = { 1: 'story', 2: 'life', 3: 'centuries', 4: 'world' }; if (keys[event.key]) preset(keys[event.key]);
  if (event.key === 'l' || event.key === 'L') setLayout('layers');
  if (event.key === 't' || event.key === 'T') setLayout('together');
  if (event.key === 'r' || event.key === 'R') setLayout('terrain');
  if (event.key === 'c' || event.key === 'C') setCamera({ spin: 'free', free: 'locked', locked: 'spin' }[opt.camera]);
  if (event.key === 'g' || event.key === 'G') setShine(opt.glare === 'full' ? 'soft' : 'full');
  if (event.key === 'x' || event.key === 'X') setEverything(!isEverything());
  if (event.key === 'k' || event.key === 'K') setEdges(!opt.edges);
  if (event.key === 'h' || event.key === 'H') showLegend(!opt.legend);
  if (event.key === 'n' || event.key === 'N') showText(!opt.text);
  if (event.key === ' ' && !event.target.closest?.('button')) { event.preventDefault(); if (playing) stop(); else play(); }
  if (event.key === '+' || event.key === '=') zoomAt(innerWidth / 2, innerHeight / 2, 1.6); if (event.key === '-') zoomAt(innerWidth / 2, innerHeight / 2, 1 / 1.6);
  if (opt.camera === 'locked' && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) { event.preventDefault(); scrollLocked(event.key === 'ArrowDown' ? 120 : -120); }
});

// Keep the chosen layout explicit when switching models or returning from Graph mode.
// Layout changes save immediately; continuous camera/time changes remain debounced.
let urlTimer = null;
function syncURL(immediate = false) {
  if (!ready || !temporalActive) return; clearTimeout(urlTimer);
  const save = () => {
    if (!temporalActive) return;
    const next = new URLSearchParams(); for (const key of ['data', 'title', 'live', 'capture']) if (params.has(key)) next.set(key, params.get(key));
    if (opt.camera !== 'free') next.set('camera', opt.camera); if (opt.glare !== 'soft') next.set('glare', opt.glare); if (!opt.edges) next.set('edges', 'off');
    if (opt.readingPosition) next.set('reading', 'on');
    if (Number.isFinite(opt.smoothing) && opt.smoothing !== DEFAULT_SMOOTHING) next.set('smooth', opt.smoothing.toFixed(2));
    if (opt.world === 'above') next.set('world', 'above');
    if (opt.legend) next.set('legend', ''); if (opt.text === false) next.set('text', 'off');
    if (opt.hideUnopened) next.set('unopened', 'hide');
    if (opt.hideFlat) next.set('flat', 'hide');
    if (!opt.onlyChanging) next.set('rows', 'all');
    if (opt.hideUndated) next.set('undated', 'hide');
    if (opt.names === 'big') next.set('names', 'big');
    if (Number.isInteger(opt.detailLevel)) next.set('detail', String(opt.detailLevel));
    if (opt.processScope) next.set('scope', opt.processScope);
    if (opt.about) next.set('about', opt.about.id);
    if (opt.importance) { next.set('importance', opt.importance); if (opt.importanceTop !== 1) next.set('importanceTop', String(opt.importanceTop)); }
    if (opt.readingOverview === 'structure') next.set('readingOverview', 'structure');
    if (explicitNoteLayout) next.set('noteLayout', opt.noteLayout);
    if (!opt.allNoteAttachments) next.set('noteLinks', 'some');
    if (opt.eventLayout === 'nested') next.set('eventLayout', 'nested');
    if (opt.mode !== 'story') next.set('mode', opt.mode); if (opt.speed !== 1) next.set('speed', String(opt.speed));
    if (currentPreset && currentPreset !== 'story') { next.set('zoom', currentPreset); if (currentPreset === 'life' && lives.length) { const turn = lifeTurn % lives.length, { id, word } = lives[turn]; next.set('life', [word, id].find((key) => lifeAt(key) === turn) ?? `person:${id}`); } }
    // The Chart's whole moves the window when an address is opened, so an address that keeps it says which window the reader has.
    if (!currentPreset || new URLSearchParams(location.search).has('focus')) { const digits = Math.max(0, Math.min(6, Math.ceil(-Math.log10(F.s)) + 3)); next.set('t0', F.a.toFixed(digits)); next.set('t1', F.b.toFixed(digits)); }
    const everything = explicitEverything && isEverything();
    next.set('view', opt.layout); if (!everything && (explicitDepth || opt.depth !== defaultDepth(opt.layout, MAX_DEPTH))) next.set('depth', String(opt.depth));
    if (opt.camera === 'free' && placed && cameraMoved(camera.position, controls.target, placed)) next.set('pose', [...camera.position.toArray(), ...controls.target.toArray()].map((v) => v.toFixed(1)).join(','));
    const show = [...opt.show].sort().join(','); const defaults = defaultShow(opt.layout).sort().join(',');
    if (everything) next.set('everything', '');
    else {
      if (layerOverrides.size === 1 && layerOverrides.get('notes') === false) next.set('nothoughts', '');
      else if (layerOverrides.size || show !== defaults) next.set('show', show);
      if (opt.lenses.size) next.set('lenses', opt.lenses.size === lensList.length ? 'all' : [...opt.lenses].join(','));
    }
    const madeText = () => (constructionByClock ? new Date(tau).toISOString() : `step:${tau.toFixed(3)}`);
    if (!atEnd && !playing) next.set('at', opt.mode === 'construction' ? madeText() : now.toFixed(4)); else if (!atEnd && opt.mode === 'construction') next.set('at', madeText());
    if (!document.getElementById('reader').hidden) next.set('read', document.getElementById('reader').classList.contains('full') ? 'full' : ''); if (!qrPanel.hidden) next.set('qr', '');
    // The Chart's opened process is the Chart's own setting; the time views keep it for when the Chart is shown again.
    const retained = new URLSearchParams(location.search); for (const key of ['record', 'timeView', 'chosen', 'level', 'adjusted', 'within']) if (retained.has(key)) next.set(key, retained.get(key));
    for (const key of ['focus', 'earth']) if (retained.has(key)) next.set(key, retained.get(key)); // so are the Chart's whole and Space's drawing of the Earth
    const keptQuery = next.toString().replace(/%2C/g, ',').replace(/%3A/g, ':').replace(/\+/g, '%20').replace(/=(&|$)/g, '$1');
    history.replaceState(null, '', `${location.pathname}${keptQuery ? `?${keptQuery}` : ''}`); globalThis.modelViewer?.noteAddress?.();
  };
  if (immediate) save(); else urlTimer = setTimeout(save, 400);
}

// ---- keeping the view laid out, and hover -------------------------------------------------------------------------------------------
function syncGroupLabel({ group, object }) {
  const own = rows.filter((row) => row.group === group && presence(row) > 0.5);
  // Only Events drawn in this view place a whose-name: an Event hidden here keeps its place in the other view.
  const groupNodes = nodes.filter((node) => (opt.eventLayout === 'nested' ? node.displayGroup : node.group) === group.id && node.shown && nodeVis(node) > 0.5);
  const vis = own.length ? Math.min(...own.map(presence)) : groupNodes.length ? 1 : 0;
  const native = opt.hideFlat && smooth(blend.now) >= 0.5 ? own.filter((row) => row.measure.kind === 'cut-answer' && row.name.visible && row.wall.visible) : [];
  object.visible = vis > 0.5 && (opt.eventLayout === 'nested' || smooth(blend.now) < 0.5 || native.length > 0);
  if (opt.eventLayout === 'nested') {
    const points = [...own.map(rowAt), ...groupNodes.map(nodeAt)];
    const tops = [...own.map((row) => rowAt(row).y + (row.measure.kind === 'cut-answer' ? CUT_AMP : AMP)), ...groupNodes.map((node) => nodeAt(node).y)];
    object.position.set(-LENGTH / 2 - 1.2, (tops.length ? Math.max(...tops) : 0) + 1, (points.length ? Math.min(...points.map((point) => point.z)) : 0) - GAP * 0.62);
  } else if (native.length) {
    const first = native.map(rowAt).reduce((a, b) => a.z <= b.z ? a : b);
    object.position.set(-LENGTH / 2 - 1.2, first.y + CUT_AMP + 1, first.z - GAP * 0.62);
  } else {
    const zs = own.length ? own.map((row) => rowAt(row).z) : groupNodes.map((node) => nodeAt(node).z);
    object.position.set(-LENGTH / 2 - 1.2, 0.3, (zs.length ? Math.min(...zs) : 0) - GAP * 0.62);
  }
}
// Big names stand over the groups' rows in Processes, and fade as the view turns to Layers or Terrain, where the rows
// stand elsewhere. They show only when chosen (names=big).
function syncBigNames() {
  const together = terrain.on ? 0 : 1 - smooth(blend.now);
  const shown = opt.show.has('processes') ? rows.filter((row) => row.inT && presence(row) > 0.5 && row.name.visible) : [];
  const owners = groups.filter((group) => shown.some((row) => row.group === group));
  bigNamesNow = bigNamesOn(opt.names);
  const places = new Map(owners.map((group) => [group, namePlace(shown.filter((row) => row.group === group).map((row) => rowAt(row).z))]));
  const height = nameHeight([...places.values()].filter(Boolean).map((place) => place.depth + ROW));
  for (const group of groups) {
    const place = places.get(group);
    if (!bigNamesNow || together < 0.01 || !place) { const entry = bigNames.get(group.id); if (entry) { entry.mesh.visible = false; entry.place = null; } continue; }
    const entry = bigNameFor(group); entry.place = place; entry.height = height;
    entry.base = 0.72 * together; entry.mesh.visible = true;
  }
}
// How high the sweep stands: from half a unit under the lowest row, floor or Event drawn now to well above the highest
// curtain, so that playing the years passes through all of it.
function sweepSpan() {
  const ys = [], tops = [];
  for (const row of rows) { if (presence(row) <= 0.5) continue; const y = rowAt(row).y; ys.push(y); tops.push(y + (row.measure.kind === 'cut-answer' ? CUT_AMP : AMP)); }
  for (const node of nodes) if (node.shown && nodeVis(node) > 0.5) { const y = nodeAt(node).y; ys.push(y); tops.push(y); }
  if (!ys.length) return { bottom: -0.5, top: visibleAmplitude() + 5.5 };
  return { bottom: Math.min(...ys) - 0.5, top: Math.max(...tops) + 5.5 };
}
function relayOut() {
  relayout = false; dirty = false;
  for (const row of rows) layRow(row);
  // The axis: ticks along the front, their lines across the field.
  currentTicks = tickMarks(); const m = smooth(blend.now); const front = zFrontNow(); const back = zBackNow();
  const baseY = layersBounds && m > 0.5 ? layersBounds.y0 * m : 0; const frontZ = layersBounds ? front + (Math.max(front, layersBounds.z1) - front) * m : front;
  tickPool.forEach((slot, i) => {
    const tick = currentTicks[i]; slot.object.visible = Boolean(tick); slot.line.visible = Boolean(tick) && m < 0.99 && !terrain.on;
    if (!tick) return; const x = X(tick.t); if (slot.object.element.textContent !== tick.text) slot.object.element.textContent = tick.text;
    if (terrain.on) slot.object.position.set(x, 0, terrain.zMax + 1.5 * TS); else slot.object.position.set(x, baseY, frontZ + 2.2);
    const attr = slot.line.geometry.attributes.position; attr.array.set([x, 0.01, back - 2, x, 0.01, front + 1.4]); attr.needsUpdate = true; slot.line.material.opacity = 0.8 * (1 - m); slot.line.geometry.computeBoundingSphere();
  });
  for (const thread of threads) layThread(thread);
  for (const item of [...decisions, ...lenses]) layOnFront(item);
  placeNotes(); reframe(); if (terrain.on) layTerrain();
  // The sweep reaches across whatever the field holds: from the lowest floor or Event drawn beneath the curves to above
  // the highest crest, and across every row and floor.
  const z0 = Math.min(back, layersBounds && m > 0.01 ? layersBounds.z0 : back); const z1 = Math.max(front, layersBounds && m > 0.01 ? layersBounds.z1 : front);
  const { bottom, top } = sweepSpan();
  sweep.scale.set((z1 - z0 + 12) / (zFront - zBack + 12), (top - bottom) / (AMP + 6), 1); sweep.position.z = (z0 + z1) / 2 + 2; sweep.position.y = (top + bottom) / 2;
  apply(); syncPanel();
}
renderer.domElement.addEventListener('pointermove', (event) => { pointerAt = { x: event.clientX, y: event.clientY }; });
// A pressed pointer drags or pinches the scene: nothing is hovered meanwhile (a click tests what it is on itself), and the
// tip waits until it lifts.
const pressed = new Set();
renderer.domElement.addEventListener('pointerdown', (event) => { pressed.add(event.pointerId); tip.hidden = true; });
for (const type of ['pointerup', 'pointercancel']) addEventListener(type, (event) => pressed.delete(event.pointerId));
passDragsToCanvas(labels.domElement, renderer.domElement);
// While a finger drags the scene its labels step aside: placing them is most of what a frame costs on a phone.
let labelsAside = false;
watchFingerDrag(renderer.domElement, (on) => { labelsAside = on; document.body.classList.toggle('labels-aside', on); drawing.wake(); });
renderer.domElement.addEventListener('pointerleave', () => { pointerAt = null; tip.hidden = true; if (lit) { lit = null; drawNotes(); } });
// A click on anything opens what it is beside the view, as in the understanding graph; a click on nothing closes it.
const details = document.getElementById('details');
function showDetails(nodes, target = null) {
  pinnedTarget = targetKey(target);
  const body = document.getElementById('details-body'); body.replaceChildren(...nodes);
  let selected = null; try { selected = JSON.parse(appliedSelection); } catch { /* No native record selected. */ }
  const scope = selected?.kind === 'event' ? selected.id : selected?.kind === 'process' ? processById.get(selected.id)?.home : null;
  if (scope && processDetail.options.some((item) => item.id === scope)) {
    const button = document.createElement('button'); button.className = 'tool'; button.textContent = 'Explore this process';
    button.addEventListener('click', async () => {
      details.hidden = true; document.body.classList.remove('details-open');
      await setProcessDetail(0, { scope, fit: true });
    }); body.append(button);
  }
  details.hidden = false; document.body.classList.add('details-open'); fitOpenPanels();
  if (opt.camera === 'locked') { fitLocked(); placeLocked(true); } dirty = true;
}
// A selection can outlive its panel (Explore this process closes the panel and keeps it), so letting go never waits on the panel.
function hideDetails() { if (details.hidden && !selectedPart && !selectedEventIds.size && [null, 'null'].includes(appliedSelection)) return; pinnedTarget = null; publishRecord(null); selectedPart = null; selectedEventIds.clear(); expandedPart = null; drawReadingChildren(); extrasDirty = true; details.hidden = true; document.body.classList.remove('details-open'); if (opt.camera === 'locked') { fitLocked(); placeLocked(true); } dirty = true; }
document.getElementById('details-close').addEventListener('click', hideDetails);
const numbersButton = document.createElement('button'); numbersButton.id = 'numbers'; numbersButton.className = 'tool'; numbersButton.textContent = 'Numbers';
const readingsToReview = (data.numerics?.cuts ?? []).filter(readingNeedsReview).length;
if (readingsToReview) numbersButton.textContent = `Numbers · ${readingsToReview} to review`;
numbersButton.dataset.temporal = '';
numbersButton.title = 'Browse recorded Cuts, dated scalar samples and scalar initial values, including undated records';
document.getElementById('everything').before(numbersButton);
const numericOptions = () => ({ formatTime: (time) => timeText(time, 1), timeUnit: data.timeUnit, referentName: (id) => referents.get(id)?.name ?? id, typedScalarSeries: data.typedScalarSeries ?? [] });
function appendLensInspection(container, { lens, reading, within = null }) {
  const exact = numericCutById.get(reading.cutId);
  const label = `${within ? `Within the ${within.replace(/_/g, ' ')}: a deeper reading` : 'A reading'} · ${lens.name}${reading.earlier ? ' · asked of an earlier version' : ''}`;
  container.append(tipLine('k', label));
  // The kinds a deeper reading found within one answer follow the reading they divide.
  const deeper = () => { for (const item of reading.within ?? []) appendLensInspection(container, { lens, reading: item, within: item.conditioning.answerKey }); };
  if (exact) {
    // A selected lens replaces this Cut's generic glyph, so it must also retain
    // the full question, exact shares, conditional denominator and source.
    appendRecordedCut(container, exact, numericOptions());
    deeper();
    return;
  }
  // Older viewer snapshots do not contain the complete numerical projection.
  const event = byId.get(reading.eventId);
  container.append(tipLine('v', `${holderText(reading, data.people).replace(/^\w/, (c) => c.toUpperCase())}, of: ${clip(event?.label ?? reading.eventId, 110)}`), tipLine('m', reading.question ?? lens.question ?? ''));
  if (reading.unit) { const signed = reading.unit.match(/^lens:([^@]+)@(\w+)$/); container.append(tipLine('a', `Unit: ${signed ? `a share of this lens's reading, answering its version ${signed[2].slice(0, 8)}` : reading.unit}`)); }
  const split = document.createElement('div'); split.className = 'split';
  for (const answer of reading.answers.filter((item) => item.weight > 0).sort((a, b) => (a.key === 'remainder') - (b.key === 'remainder'))) { const i = document.createElement('i'); i.style.width = `${answer.weight * 100}%`; i.style.background = lens.colorOf(answer.key); split.append(i); }
  container.append(split, weightsBox(reading.answers, (key) => lens.colorOf(key)));
  container.append(tipLine('a', `At the record's time, ${timeText(reading.t, 1)}${reading.confidence ? ` · confidence ${reading.confidence.toFixed(2)}` : ''}${reading.estimated ? ' · estimated' : ' · authored'} · evidence cutoff not recorded`));
  deeper();
}
numbersButton.addEventListener('click', () => {
  const body = document.createElement('div'); appendRecordedNumbers(body, data.numerics, numericOptions()); showDetails([body]); tip.hidden = true;
  quietAt = pointerAt ? { ...pointerAt } : null;
});
addEventListener('keydown', (event) => { if (temporalActive && !event.defaultPrevented && event.key === 'Escape') hideDetails(); });
onPlainClick(renderer.domElement, (event) => {
  if (!temporalActive) return;
  if (litUnit) { openReader(litUnit.id); return; }
  pointerAt = { x: event.clientX, y: event.clientY }; hoveredAt = null; quietAt = null; hover();
  // With the panel open, a click on the field itself (a curtain, the ground) lets the selection go rather than pinning the
  // next reading, and so does the same light, bar or link again; the second click of a double-click keeps it.
  const key = targetKey(hoveredTarget);
  if (!details.hidden && (!hoveredTarget || (key !== null && key === pinnedTarget && event.detail < 2))) { hideDetails(); return; }
  // Move the rendered details so lazy source controls keep their listeners.
  if (!tip.hidden && tip.childNodes.length) { if (hoveredRecord) publishRecord(hoveredRecord); showDetails([...tip.childNodes], hoveredTarget); tip.hidden = true; quietAt = { ...pointerAt }; } else hideDetails();
}, { signal: temporalEvents.signal });
// Love-or-fear chips lift clear of each other; values and event names that would cover something wait for their turn.
// The names of what the model highlighted stack upward where they would cover each other.
function stackMarks(placed, free) {
  // Every lift is taken off before any name is measured, so one layout serves them all. A name with no room on the
  // screen, even lifted, waits.
  const shownMarks = [...marks.map((mark) => mark.tag), ...noteMarks].filter((tag) => tag.visible && tag.parent?.visible !== false);
  for (const tag of shownMarks) tag.element.style.translate = '';
  const items = shownMarks.map((tag) => ({ element: tag.element, r: tag.element.getBoundingClientRect() })).filter((item) => item.r.width);
  for (const { element, r } of items.sort((a, b) => a.r.left - b.r.left)) {
    const hits = (top) => placed.some((p) => r.left < p.right + 4 && r.right > p.left - 4 && top < p.bottom && top + r.height > p.top);
    let lift = 0; while (hits(r.top - lift) && lift < 240) lift += r.height + 2;
    const box = { left: r.left, right: r.right, top: r.top - lift, bottom: r.bottom - lift }, shown = !hits(box.top) && free(box);
    element.style.translate = lift ? `0 -${lift}px` : ''; element.style.setProperty('--lift', `${lift}px`); // a lifted name keeps a line to its point
    element.style.visibility = shown ? '' : 'hidden';
    if (shown) placed.push(box);
  }
}
function declutter() {
  // One rule for every label: it shows only where all of it is on the screen, clear of every panel and of every label
  // placed before it; where they cannot all fit, fewer show. They are placed in turn: a selected document, what the
  // model highlighted, the time marks, the count of causal links, the names of groups and rows, the lens cards, the
  // values, the Events' names on their threads, and then (labels2) the floating names. Each part reads the boxes it
  // needs before it writes any style, so the page is laid out once for each part rather than once for each name.
  const panels = panelBoxes(), placed = [];
  const free = (r) => r.left >= 2 && r.right <= innerWidth - 2 && r.top >= 2 && r.bottom <= innerHeight - 2
    && !panels.some((p) => r.left < p.right + 4 && r.right > p.left - 4 && r.top < p.bottom + 2 && r.bottom > p.top - 2);
  // A selected document may move out of view with the graph; never show a clipped badge.
  const selectedLabel = selectedDocumentLabel.element, selected = selectedDocumentLabel.visible ? selectedLabel.getBoundingClientRect() : null;
  const ticks = tickPool.map(({ object }) => ({ el: object.element, r: object.visible ? object.element.getBoundingClientRect() : null }));
  const lane = laneTag.visible && !terrain.on ? laneTag.element.getBoundingClientRect() : null;
  const clipped = selected && (selected.left < 2 || selected.right > innerWidth - 2 || selected.top < 2 || selected.bottom > innerHeight - 2);
  if (selectedLabel.style.visibility !== (clipped ? 'hidden' : '')) selectedLabel.style.visibility = clipped ? 'hidden' : '';
  if (selected?.width && !clipped) placed.push(selected);
  if (opt.curation) stackMarks(placed, free);
  const marked = placed.length;
  for (const { el, r } of ticks) {
    const hidden = Boolean(r?.width) && (!free(r) || placed.some((p, i) => r.left < p.right + (i >= marked ? 6 : 0) && r.right > p.left - (i >= marked ? 6 : 0) && r.top < p.bottom && r.bottom > p.top));
    if (r?.width && !hidden) placed.push(r);
    if (el.style.visibility !== (hidden ? 'hidden' : '')) el.style.visibility = hidden ? 'hidden' : '';
  }
  // The count of causal links names their lane, beside the time marks.
  if (lane?.width) {
    const hidden = !free(lane) || placed.some((p) => lane.left < p.right && lane.right > p.left && lane.top < p.bottom && lane.bottom > p.top);
    if (!hidden) placed.push(lane);
    if (laneTag.element.style.visibility !== (hidden ? 'hidden' : '')) laneTag.element.style.visibility = hidden ? 'hidden' : '';
  }
  if (terrain.on) { declutterTerrain(); labelRoom = { panels, labels: placed }; return; }
  // Beyond the stage's field (the tree added, layers, another scale, or held still) the names of whoever and whatever
  // would cover each other, or the marks placed before them, take turns, and a love-or-fear chip with no room waits;
  // the stage's field keeps its own rules.
  const stage = !recordedMeasures.length && isStory() && blend.now === 0 && opt.camera !== 'locked' && !nodes.some((node) => node.inT);
  const names = [];
  const nameObjects = [...groupLabels.map((item) => item.object), ...rows.flatMap((row) => row.caption ? [row.caption, row.name] : [row.name])];
  const nameBoxes = nameObjects.map((object) => (stage || !object.visible ? null : object.element.getBoundingClientRect()));
  nameObjects.forEach((object, i) => {
    const el = object.element, box = nameBoxes[i];
    // A series caption's padding only lifts it clear of its first answer's name; it does not take room.
    let hidden = false;
    if (box?.width) {
      const r = el.classList?.contains('series') ? { left: box.left, right: box.right, top: box.top, bottom: box.bottom - 10 } : box;
      const outside = r.left < 2 || r.right > innerWidth - 2 || r.top < 2 || r.bottom > innerHeight - 2;
      const overPanel = panels.some((p) => r.left < p.right + 4 && r.right > p.left - 4 && r.top < p.bottom + 2 && r.bottom > p.top - 2);
      hidden = outside || overPanel || [...placed, ...names].some((o) => r.left < o.right && r.right > o.left && r.top < o.bottom && r.bottom > o.top);
      if (!hidden) names.push(r);
    }
    el.style.visibility = hidden ? 'hidden' : '';
  });
  placed.push(...names);
  const hits = (r, lift = 0) => { const box = { left: r.left, right: r.right, top: r.top - lift, bottom: r.bottom - lift };
    return !free(box) || placed.some((p) => box.left < p.right + 4 && box.right > p.left - 4 && box.top < p.bottom + 2 && box.bottom > p.top - 2); };
  // Where there is room for only some, the acts nearest the playhead take it, so playing the years shows the acts as they come.
  const nearNow = (item) => Math.abs(item.userData.t - (building() ? T1 : now));
  // In a big window the stage keeps every card, as it always did; in a smaller one a card with no room waits, rather than covering the scene.
  const roomy = innerWidth >= 1500 && innerHeight >= 950;
  // Every card, value and tag is measured before any is moved or faded.
  const cards = lenses.filter((item) => item.visible).sort((a, b) => nearNow(a) - nearNow(b) || a.userData.t - b.userData.t)
    .map((lens) => ({ inner: lens.element.firstElementChild, r: lens.element.getBoundingClientRect(), lift: 0, room: false }));
  const values = rows.map((row) => ({ el: row.value.element, r: row.value.element.getBoundingClientRect() }));
  const tags = threads.map((thread) => thread.userData.tag).filter((tag) => tag?.visible && tag.parent?.visible !== false).sort((a, b) => b.userData.weight - a.userData.weight || b.userData.t - a.userData.t)
    .map((tag) => ({ el: tag.element, r: tag.element.getBoundingClientRect() }));
  for (const card of cards) {
    if (!card.r.width) continue; const { r } = card;
    while (card.lift <= 150 && hits(r, card.lift)) card.lift += 6;
    card.room = (stage && roomy) || card.lift <= 150; if (card.room) placed.push({ left: r.left, right: r.right, top: r.top - card.lift, bottom: r.bottom - card.lift });
  }
  for (const value of values) { value.faded = Boolean(value.r.width) && hits(value.r); if (value.r.width && !value.faded) placed.push(value.r); }
  for (const tag of tags) { if (!tag.r.width) continue; tag.faded = hits(tag.r); if (!tag.faded) placed.push(tag.r); }
  for (const card of cards) if (card.r.width) { card.inner.style.visibility = card.room ? '' : 'hidden'; card.inner.style.transform = `translateY(${-card.lift}px)`; }
  for (const { el, faded } of values) if (el.style.opacity !== (faded ? '0' : '')) el.style.opacity = faded ? '0' : '';
  for (const { el, r, faded } of tags) if (r.width && el.style.opacity !== (faded ? '0' : '')) el.style.opacity = faded ? '0' : '';
  labelRoom = { panels, labels: placed };
}
const distToSeg = (p, a, b) => { const dx = b.x - a.x; const dy = b.y - a.y; const k = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(p.x - a.x - k * dx, p.y - a.y - k * dy); };
const tipLine = (cls, text) => { const el = document.createElement('div'); el.className = cls; el.textContent = text; return el; };
function hover() {
  hoveredRecord = null; hoveredTarget = null;
  curtainMark.visible = false; if (overStrip) return;
  if (terrain.on) { hoverTerrain(); return; }
  if (!pointerAt) return;
  // The nearest light on screen within 16 pixels: the lights are small, so a pointer near one reads it.
  let hit = null; let best = 16 * 16; const at = new THREE.Vector3();
  for (const item of [...(mind.visible ? hoverable : []), ...eventSparks, ...decisions]) {
    if (!item.visible || item.parent?.visible === false) continue;
    item.getWorldPosition(at).project(camera); if (at.z > 1) continue;
    const dx = (at.x + 1) / 2 * innerWidth - pointerAt.x; const dy = (1 - at.y) / 2 * innerHeight - pointerAt.y; const d = dx * dx + dy * dy;
    if (d < best) { best = d; hit = item; }
  }
  // What the panel added: the nearest bar, reading or part of the prose, when no light is nearer.
  let extra = null; let bestExtra = Math.min(11, Math.sqrt(best));
  for (const target of extraTargets) {
    let d = Infinity;
    if (target.wpt) { const s = screen(...target.wpt); if (s.ok) d = Math.hypot(s.x - pointerAt.x, s.y - pointerAt.y) - (target.r ?? 11) + 11; }
    else if (target.wseg) { const a = screen(...target.wseg[0]); const b = screen(...target.wseg[1]); if (a.ok && b.ok) d = distToSeg(pointerAt, a, b) + 2; }
    if (d < bestExtra) { bestExtra = d; extra = target; }
  }
  const nextNode = extra?.node ?? null; const nextReading = extra?.reading ?? null; const nextUnit = extra?.unit ?? null;
  if (nextNode !== litNode || nextReading !== litReading || nextUnit !== litUnit) {
    litNode = nextNode; litReading = nextReading; litUnit = nextUnit; litChain = new Set();
    for (const id of [litNode?.id, litReading?.eventId, ...(litUnit?.tells ?? []).map((tell) => tell.eventId)]) if (id) for (let at2 = id, hops = 0; at2 && hops < 16; at2 = treeById.get(at2)?.parent, hops += 1) litChain.add(at2);
    extrasDirty = true;
  }
  if (extra) { if (lit) { lit = null; drawNotes(); } hoveredTarget = extra; showExtraTip(extra); return; }
  // A causal link under the pointer, when no light or bar is nearer.
  let arc = null; if (!hit) { let bestArc = 8; for (const target of arcTargets) for (let i = 1; i < target.pts.length; i += 1) { const a = screen(target.pts[i - 1].x, target.pts[i - 1].y, target.pts[i - 1].z); const b = screen(target.pts[i].x, target.pts[i].y, target.pts[i].z); if (!a.ok || !b.ok) continue; const d = distToSeg(pointerAt, a, b); if (d < bestArc) { bestArc = d; arc = target; } } }
  if (arc !== litArc) { litArc = arc; drawArcs(); }
  if (arc) { hoveredRecord = { kind: 'event_relation', id: arc.relation.id }; hoveredTarget = arc; if (lit) { lit = null; drawNotes(); } renderer.domElement.style.cursor = 'help'; tip.replaceChildren(...arcLines(arc).map(([cls, text]) => tipLine(cls, text))); placeTip(); return; }
  // A curtain under the pointer: its process's display value and how it was obtained.
  const curtain = hit ? null : curtainAt(pointerAt); curtainMark.visible = Boolean(curtain) && field.visible;
  if (curtain) { hoveredRecord = curtain.row.measure.kind === 'cut-answer' ? { kind: 'event', id: curtain.row.home } : { kind: 'process', id: curtain.row.measure.processId ?? curtain.row.measure.id }; if (lit) { lit = null; drawNotes(); } renderer.domElement.style.cursor = 'crosshair'; tip.replaceChildren(...curtainLines(curtain).map(([cls, text]) => tipLine(cls, text))); appendCurtainSources(tip, curtain); placeTip(); return; }
  if (!hit) { tip.hidden = true; renderer.domElement.style.cursor = ''; if (lit) { lit = null; drawNotes(); } return; }
  if (lit !== hit) { lit = hit; drawNotes(); }
  hoveredTarget = hit;
  if (hit.userData.node?.id) hoveredRecord = { kind: 'narrative', id: hit.userData.node.id };
  else if (hit.userData.decision?.cutId) hoveredRecord = { kind: 'normalized_cut', id: hit.userData.decision.cutId };
  const info = hit.userData.hover; renderer.domElement.style.cursor = 'help';
  tip.replaceChildren();
  const kind = document.createElement('div'); kind.className = 'k'; kind.textContent = info.kind; tip.append(kind);
  const repeats = info.title && info.text && info.text.startsWith(info.title.replace(/…$/, ''));
  if (info.title && !repeats) { const title = document.createElement('div'); title.className = 'v'; title.textContent = info.title; tip.append(title); }
  if (info.text && info.text !== info.title) { const text = document.createElement('div'); text.className = 'm'; text.textContent = info.text; tip.append(text); }
  if (info.about?.length) { const about = document.createElement('div'); about.className = 'a'; about.textContent = hit.userData.decision ? info.about.join(' · ') : `${info.kind === 'Event' ? 'Moves' : 'About'}: ${info.about.slice(0, 6).join(' · ')}`; tip.append(about); }
  if (info.values?.length) { tip.append(tipLine('a', 'At this moment')); for (const line of info.values) tip.append(tipLine('num-line', line)); }
  if (info.valueRows?.length) {
    tip.append(tipLine('a', `At the Event's start: ${timeText(info.valueTime, 1)}`));
    for (const row of info.valueRows) if (presence(row) > 0.5 && rowValue(row, info.valueTime) !== null) {
      tip.append(tipLine('num-line', `${NAMES[row.measure.id]}: ${rowValueText(row, info.valueTime)} · ${rowPosition(row, info.valueTime).label}`));
    }
  }
  if (info.attached) { if (!info.attached.length) tip.append(tipLine('a', 'Attached to nothing in the model: a note of the agent’s own.')); else { tip.append(tipLine('a', 'Attached to')); for (const line of info.attached) tip.append(tipLine('a', line)); } }
  const floorHome = opt.noteLayout === 'floors' && noteById.get(hit.userData.id) === hit ? hit.userData.floorHome : null;
  if (floorHome?.kind === 'moment' && floorHome.node) tip.append(tipLine('a', `On the floor of ${clip(byId.get(floorHome.node.id)?.label ?? floorHome.node.id, 70)}, at its moment.`));
  else if (floorHome?.kind === 'slot') tip.append(tipLine('a', `With ${clip(floorHome.of, 70)}, on its floor. No date of its own: it stands where that ${floorHome.where} begins.`));
  else if (floorHome?.kind === 'beside') tip.append(tipLine('a', `Beside “${clip(floorHome.beside.title ?? floorHome.beside.id, 60)}”, which it links to, on its floor. Its place along the floor is not a date.`));
  else if (opt.noteLayout !== 'original' && noteById.get(hit.userData.id) === hit && !hit.userData.localAnchor) tip.append(tipLine('a', 'General / unplaced notes · no visible declared moment anchor. This display position has no world date.'));
  placeTip();
}
let quietAt = null; // where a click opened the details: no tooltip there until the pointer moves
// The curtain under a point on screen, the time there and the displayed value of its process, marked on its crest.
const wallRay = new THREE.Raycaster(); const wallNdc = new THREE.Vector2(); const curtainMark = spark('#ffffff', 1.3); curtainMark.visible = false; field.add(curtainMark);
// The bright top line nearest the pointer names the curtain (they stand one behind another); else the curtain in front of it.
function curtainAt(point) {
  let best = null; let bestD = 14; const STEP = 5;
  for (const row of rows) {
    if (!row.wall.visible || presence(row) <= 0.5) continue; const array = row.crest.geometry.attributes.position.array; const upto = Math.min(NX, row.crest.geometry.drawRange.count); let prev = null;
    for (let i = 0; i < upto; i += i + STEP >= upto && i !== upto - 1 ? upto - 1 - i : STEP) {
      const at = screen(array[i * 3], array[i * 3 + 1], array[i * 3 + 2]);
      if (prev && at.ok && prev.at.ok) { const dx = at.x - prev.at.x; const dy = at.y - prev.at.y; const k = Math.max(0, Math.min(1, ((point.x - prev.at.x) * dx + (point.y - prev.at.y) * dy) / (dx * dx + dy * dy || 1))); const d = Math.hypot(point.x - prev.at.x - k * dx, point.y - prev.at.y - k * dy);
        if (d < bestD) { bestD = d; best = { row, t: row.sampleT[prev.i] + k * (row.sampleT[i] - row.sampleT[prev.i]) }; } }
      prev = { at, i }; if (i === upto - 1) break;
    }
  }
  if (!best) {
    wallNdc.set((point.x / innerWidth) * 2 - 1, -(point.y / innerHeight) * 2 + 1); wallRay.setFromCamera(wallNdc, camera);
    const hit = wallRay.intersectObjects(rows.filter((row) => row.wall.visible && presence(row) > 0.5).map((row) => row.wall), false)[0]; if (!hit) return null;
    const row = rows.find((item) => item.wall === hit.object); best = { row, t: timeAtX(hit.point.x) };
  }
  const { row } = best; const t = Math.max(row.domain[0], Math.min(row.domain[1], best.t));
  if (rowValue(row, t) === null || !shownByPlay(t, bornAt(row.measure))) return null;
  const p = rowAt(row);
  curtainMark.position.set(X(t), p.y + heightAt(row, t) + 0.05, p.z); return { row, t };
}
function curtainLines({ row, t }) {
  return [['k', `${row.group.label} · ${row.measure.kind === 'cut-answer' ? 'a recorded Cut answer' : 'a named process'}`], ['v', NAMES[row.measure.id] ?? row.measure.id], ['m', momentText(t)], ...measureValueLines(row, t),
    row.measure.anchors ? ['a', `Scale anchors: ${row.measure.anchors.map((a) => `${a.at} = ${a.meaning}`).join('; ')}`]
      : row.measure.states ? ['a', `States: ${row.measure.states.map((s) => s.key.replace(/_/g, ' ')).join(', ')}`]
      : ['a', `Unit: ${row.measure.unit ?? 'not given'} · on its own scale, ${format(row, row.range[0])} to ${format(row, row.range[1])}`]];
}
function appendCurtainSources(container, { row, t }) {
  if (row.measure.kind === 'typed-scalar') {
    const sources = document.createElement('details'); const summary = document.createElement('summary'); summary.textContent = 'Recorded samples and provenance'; sources.append(summary);
    appendTypedScalarSeries(sources, { ...row.measure, points: measurePosition(row.points, t).samples }, numericOptions());
    container.append(sources); return;
  }
  if (row.measure.kind !== 'cut-answer') return;
  const sources = document.createElement('details'); const summary = document.createElement('summary'); summary.textContent = 'Authored readings: all answers, context and conditional denominator'; sources.append(summary);
  for (const point of rowPosition(row, t).samples) if (point.cut) appendRecordedCut(sources, point.cut, numericOptions());
  container.append(sources);
}
function placeTip() { if (quietAt && pointerAt && quietAt.x === pointerAt.x && quietAt.y === pointerAt.y) { tip.hidden = true; return; } quietAt = null; tip.hidden = false; const w = tip.offsetWidth; const h = tip.offsetHeight; tip.style.left = `${Math.min(innerWidth - w - 12, pointerAt.x + 16)}px`; tip.style.top = `${Math.min(innerHeight - h - 12, Math.max(12, pointerAt.y + 16))}px`; }
const weightsBox = (answers, colorOf) => { const box = document.createElement('div'); box.className = 'w'; for (const answer of answers.slice(0, 6)) { const b = document.createElement('b'); b.textContent = `${Math.round(answer.weight * 100)}%`; if (colorOf) b.style.color = colorOf(answer.key); const i = document.createElement('i'); i.textContent = answer.key.replace(/[_.-]+/g, ' '); box.append(b, i); } return box; };
function showExtraTip(target) {
  hoveredRecord = target.node ? { kind: 'event', id: target.node.id } : target.reading?.id || target.reading?.cutId ? { kind: 'normalized_cut', id: target.reading.cutId ?? target.reading.id } : target.unit ? { kind: 'narrative', id: target.unit.id } : null;
  renderer.domElement.style.cursor = target.kind === 'prose' ? 'pointer' : 'help'; tip.replaceChildren();
  if (target.kind === 'event' || target.kind === 'sub') {
    const { event } = target.node; const holder = event.parent ? treeById.get(event.parent) : null; const who = principals.find((person) => person.id === event.owner)?.name ?? referents.get(event.owner)?.name ?? 'The world';
    const roles = { world: 'The world', development: 'A long development', life: 'A lifecycle', inner: 'An inner perspective', period: 'A period', arc: 'A change arc', phase: 'A phase of a change arc', slow: 'A slow process', part: 'A part', moment: 'A moment' };
    const own = event.context === 'inner';
    tip.append(tipLine('k', own ? `${who}'s own · ${event.role === 'inner' ? 'their inner process' : 'a record of their inner process'} · level ${event.depth}` : `${roles[event.role] ?? 'An Event'} · level ${event.depth} · ${who}`), tipLine('v', clip(event.label, 200)));
    if (own) tip.append(tipLine('a', `Held in ${who.split(' ')[0]}'s inner process: their own view, not a fact of the world. Where it differs from the world, it is how they see it.`));
    tip.append(tipLine('m', `${timeText(event.reach[0], Math.min(40, event.reach[1] - event.reach[0]))} – ${timeText(event.reach[1], Math.min(40, event.reach[1] - event.reach[0]))}`));
    if (event.reachSource && event.reachSource !== 'recorded') tip.append(tipLine('a', `No recorded interval. Display span uses ${({ descendants: 'its dated descendants', ancestor: 'its containing Event', model_extent: 'the model extent' })[event.reachSource] ?? 'layout context'}; it is not an authored date.`));
    if (event.description) tip.append(tipLine('m', clip(event.description, 360)));
    for (const judgment of event.importance ?? []) {
      const scale = importanceScales.find((item) => item.id === judgment.scale);
      if (scale) tip.append(tipLine('a', `Importance for ${clip(scale.audience, 60)}: ${levelName(judgment.level)}, ${judgment.rank} of ${scale.levels.length} · ${judgment.holder}`));
    }
    const moves = (event.processIds ?? []).map((id) => processById.get(id)).filter((process) => process?.kind === 'named').map((process) => NAMES[process.id]);
    if (moves.length) tip.append(tipLine('a', `Moves: ${moves.join(' · ')}`));
    if (holder) tip.append(tipLine('a', `Within: ${clip(holder.name, 80)}`));
  } else if (target.kind === 'number') {
    if (target.marker.clippedStart) tip.append(tipLine('a', 'This interval began before the visible window. Its composition is marked at the window edge; no value at that edge is inferred.'));
    appendRecordedCut(tip, target.reading, numericOptions());
  } else if (target.kind === 'lens') {
    appendLensInspection(tip, target);
  } else if (target.kind === 'prose') {
    const { unit } = target; tip.append(tipLine('k', `Prose · ${timeText(unit.t, 2)}`), tipLine('v', unit.title ?? ''), tipLine('m', clip(unit.text.replace(/^#+\s+.*$/m, '').trim(), 420)));
    tip.append(tipLine('a', `Depicts: ${(unit.tells ?? []).map((tell) => clip(byId.get(tell.eventId)?.label, 44)).join(' · ')}`), tipLine('a', 'Placed by its declared Event links. Click to read it.'));
  }
  placeTip();
}

// ---- the start ---------------------------------------------------------------------------------------------------------------------------
ready = true; tabulate(); computeLayout();
if (params.has('t0') && params.has('t1')) { currentPreset = null; setView(Math.max(BOUNDS[0], Number(params.get('t0'))), Math.min(BOUNDS[1], Number(params.get('t1')))); }
else if (params.has('focus') && treeById.has(params.get('focus'))) { const { reach } = treeById.get(params.get('focus')); currentPreset = null; setView(...windowAt((reach[0] + reach[1]) / 2, 0.5, Math.max(0.02, (reach[1] - reach[0]) * 1.6))); }
else if (currentPreset && currentPreset !== 'story') preset(currentPreset, false);
if (params.has('at')) { const at = params.get('at'); if (opt.mode === 'construction') { const t = constructionByClock ? Date.parse(at) : Number(String(at).replace(/^step:/, '')); if (Number.isFinite(t)) { tau = Math.max(C0, Math.min(C1, t)); atEnd = tau >= C1; } } else if (Number.isFinite(Number(at))) { now = Number(at); atEnd = false; } }
if (opt.layout === 'terrain') { showTerrain(true); if (opt.camera !== 'locked') { camera.position.copy(terrain.home.position); controls.target.copy(terrain.home.target); } }
setCamera(opt.camera, true); if (opt.glare !== 'full') applyShine();
// A kept pose was the camera's in the field as the URL has it.
let posed = false; // the camera came with a pose of its own: from the address, a live refresh or a return
if (params.has('pose')) { posed = true; const v = params.get('pose').split(',').map(Number); if (v.length === 6 && v.every(Number.isFinite)) { camera.position.set(v[0], v[1], v[2]); controls.target.set(v[3], v[4], v[5]); framed = fieldFrame(); } }
relayOut();
// Following a run an agent is still making: when it has made more, the view opens again as it is, between plays.
const liveTimer = params.has('live') && data.viewerLive?.mode !== 'live' ? setInterval(async () => {
  if (!temporalActive) return;
  if (playing) return;
  try { const next = await (await fetch(`data/${encodeURIComponent(dataName)}.json?ts=${Date.now()}`, { cache: 'no-store' })).json(); if (next.lastCall !== data.lastCall || next.headGraphHash !== data.headGraphHash) { syncURL(); setTimeout(() => location.reload(), 500); } } catch { /* keep the last view */ }
}, 20000) : null;
let last = performance.now();
// Walking through the view: W and S forward and back, A and D to the sides, Q and E down and up, the arrows to look around,
// Shift to go faster. The first step stops the spin. Locked, A and D move through time and W and S zoom in and out of it.
const held = new Set(); const WALK = new Set(['w', 'a', 's', 'd', 'q', 'e', 'arrowleft', 'arrowright', 'arrowup', 'arrowdown']);
addEventListener('keydown', (event) => {
  if (event.target.closest?.('input, textarea, select') || event.metaKey || event.ctrlKey || event.altKey) return; const key = event.key.toLowerCase(); if (!WALK.has(key)) return;
  if (opt.camera === 'locked' && key.startsWith('arrow')) return; // the arrows scroll a tall locked view
  if (!held.size && opt.camera === 'spin') setCamera('free'); held.add(key); event.preventDefault();
});
addEventListener('keyup', (event) => { held.delete(event.key.toLowerCase()); if (!held.size && opt.camera === 'free') syncURL(); });
addEventListener('blur', () => held.clear());
const forward = new THREE.Vector3(); const side = new THREE.Vector3(); const UP = new THREE.Vector3(0, 1, 0);
function walk(dt) {
  if (!held.size) return; const fast = shiftDown ? 3 : 1; const k = (key) => (held.has(key) ? 1 : 0);
  if (opt.camera === 'locked') { const step = dt * fast; if (k('a') || k('d')) { const [a, b] = windowAt(timeAt(F, 0.5), 0.5 + (k('d') - k('a')) * step * 0.6, F.s); animation = null; clearPreset(); setView(a, b); } if (k('w') || k('s')) zoomAt(innerWidth / 2, innerHeight / 2, Math.exp((k('w') - k('s')) * step * 1.4)); return; }
  const distance = camera.position.distanceTo(controls.target); const speed = Math.max(4, distance * 0.45) * dt * fast;
  camera.getWorldDirection(forward); forward.y = 0; if (forward.lengthSq() < 1e-6) forward.set(0, 0, -1); forward.normalize(); side.crossVectors(forward, UP).normalize();
  const move = new THREE.Vector3().addScaledVector(forward, (k('w') - k('s')) * speed).addScaledVector(side, (k('d') - k('a')) * speed).addScaledVector(UP, (k('e') - k('q')) * speed);
  camera.position.add(move); controls.target.add(move);
  // Looking around turns the view about the camera itself.
  const yaw = (k('arrowleft') - k('arrowright')) * dt * 1.2 * fast; const pitch = (k('arrowup') - k('arrowdown')) * dt * 0.8 * fast;
  if (yaw || pitch) { const look = controls.target.clone().sub(camera.position); look.applyAxisAngle(UP, yaw); const across = new THREE.Vector3().crossVectors(look, UP).normalize(); const turned = look.clone().applyAxisAngle(across, pitch); if (Math.abs(turned.clone().normalize().y) < 0.97) look.copy(turned); controls.target.copy(camera.position).add(look); }
}
let shiftDown = false; addEventListener('keydown', (event) => { if (event.key === 'Shift') shiftDown = true; }); addEventListener('keyup', (event) => { if (event.key === 'Shift') shiftDown = false; });
// Whether the frame moved anything: a walk, an animation, a blend, a rising curtain, a layout or the terrain.
function tick(clock, dt) {
  frameDt = dt;
  let changed = held.size > 0 || animation !== null;
  walk(dt);
  if (animation) animation(clock);
  if (Math.abs(blend.now - blend.to) > 0.001) { blend.now += Math.sign(blend.to - blend.now) * Math.min(Math.abs(blend.to - blend.now), dt / 0.9); relayout = true; if (opt.camera === 'locked') { fitLocked(); placeLocked(true); } } else if (blend.now !== blend.to) { blend.now = blend.to; relayout = true; }
  // Curtains rise as the construction makes them, and sink when the play goes back before them.
  for (const row of rows) if (row.rise !== row.riseTo) { const rise = Math.max(0, Math.min(1, row.rise)); row.rise = row.riseTo > rise ? Math.min(row.riseTo, rise + dt / 0.8) : Math.max(row.riseTo, rise - dt / 0.4); relayout = true; }
  changed ||= relayout || dirty || extrasDirty;
  if (relayout) relayOut(); else if (dirty) { dirty = false; apply(); }
  if (extrasDirty) { extrasDirty = false; if (!terrain.on) drawExtras(); }
  if (terrain.on) {
    let moving = false; for (const row of terrain.rows) if (row.scale !== row.target) { row.scale = Math.abs(row.target - row.scale) < 0.002 ? row.target : row.scale + (row.target - row.scale) * Math.min(1, dt * 7); moving = true; }
    if (moving) heightsTerrain();
    terrain.mind.forEach((point, i) => { if (point.visible) { point.position.y = point.userData.y + Math.sin(clock / 1250 + i) * 0.2 * TS; moving = true; } });
    changed ||= moving;
  }
  return changed;
}
// Each frame reads the clock itself: a frame's own time stamp can come from before the last one, and time never runs
// backwards here.
let framesDrawn = 0;
// Picking something the model highlighted brings it into view: the camera turns to it and comes as close as it needs
// to hold the whole of it, a spinning camera stops, and a locked one keeps its framing. Touching the controls ends it.
let glide = null;
function glideTo(points) {
  const placed = (points ?? []).filter(Boolean); if (!placed.length || opt.camera === 'locked') return;
  if (opt.camera === 'spin') setCamera('free');
  const box = new THREE.Box3().setFromPoints(placed), center = box.getCenter(new THREE.Vector3()), span = box.getSize(new THREE.Vector3()).length();
  const direction = camera.position.clone().sub(controls.target).normalize();
  const distance = Math.max(HOME_DISTANCE * 0.3, Math.min(HOME_DISTANCE, span * 1.5 + 10));
  glide = { from: { position: camera.position.clone(), target: controls.target.clone() }, to: { position: center.clone().addScaledVector(direction, distance), target: center }, start: performance.now(), duration: 900 };
}
controls.addEventListener('start', () => { glide = null; });
// The scene, its names and what is under the pointer are drawn only when the frame is due (frame-gate.js): a still view
// costs nothing but its clock. Any input wakes it, as does any call from the other views.
const drawing = createFrameGate();
for (const type of ['pointerdown', 'pointermove', 'pointerup', 'wheel', 'keydown', 'keyup', 'touchstart', 'touchmove', 'touchend', 'resize', 'click', 'input', 'change', 'scroll', 'viewer-controls-change'])
  addEventListener(type, () => drawing.wake(), { capture: true, passive: true });
document.fonts?.addEventListener?.('loadingdone', () => drawing.wake());
const cameraPose = () => [...camera.position.toArray(), ...camera.quaternion.toArray(), ...camera.projectionMatrix.elements];
// The scene's world matrices are brought up to date once per drawing, for the scene and its names alike.
scene.matrixWorldAutoUpdate = false;
const syncBatches = () => glowBatches.sync(scene, camera);
// The time views' labels never cover each other (declutter), so which stands in front needs no sorting each frame; the
// terrain's may, and keeps it.
function drawScene() { scene.updateMatrixWorld(); syncBatches(); composer.render(); if (labelsAside) return; labels.sortObjects = terrain.on; labels.render(scene, camera); }
function frame() {
  temporalFrame = null; if (!temporalActive) return;
  const clock = performance.now(); const dt = Math.max(0, Math.min(0.1, (clock - last) / 1000)); last = clock;
  // A full reader is opaque. Leave the 3D view at its last pose instead
  // of redrawing the entire model on each page scroll. Playback keeps its
  // own clock, and a side reader still shows the scene.
  if (!readerPanel.hidden && readerPanel.classList.contains('full') && !playing) {
    temporalFrame = requestAnimationFrame(() => frame()); return;
  }
  const changed = tick(clock, dt) || glide !== null || playing;
  if (glide) { const u = Math.min(1, (clock - glide.start) / glide.duration), e = u * u * (3 - 2 * u); camera.position.lerpVectors(glide.from.position, glide.to.position, e); controls.target.lerpVectors(glide.from.target, glide.to.target, e); if (u >= 1) glide = null; }
  if (opt.camera === 'locked') placeLocked(); else controls.update();
  if (drawing.due(changed, cameraPose())) {
    drawScene(); if (!labelsAside) { declutter(); labels2.update(); } if (!pressed.size) hover();
    // Once the names are on the page their widths are known, and a locked view frames them.
    // A still camera opened fresh frames the whole view in the room the panels leave, as Default does; a camera that came
    // with a pose keeps it.
    framesDrawn += 1; if (framesDrawn === 2) placed ??= HOME; if (framesDrawn === 2 && opt.camera === 'locked') { fitLocked(); placeLocked(true); } else if (framesDrawn === 2 && opt.camera === 'free' && !posed) { fitFree(); syncURL(); }
  }
  temporalFrame = requestAnimationFrame(() => frame());
}
// For captures and tests: the window on screen, and the view's state.
window.explorer = {
  view: () => ({ a: F.a, b: F.b, warp: F.w, camera: opt.camera, glare: opt.glare, mode: opt.mode, layout: opt.layout, depth: opt.depth, now, tau, position: camera.position.toArray().map((v) => +v.toFixed(1)) }),
  walk: (keys, seconds) => { for (const key of keys) held.add(key); if (opt.camera === 'spin') setCamera('free'); for (let t = 0; t < seconds; t += 1 / 60) walk(1 / 60); held.clear(); controls.update(); return camera.position.toArray().map((v) => +v.toFixed(1)); }, zoom: (x, y, factor) => zoomAt(x, y, factor), preset: (name) => preset(name, false),
  // What is drawn past the playhead, by kind, to check that playing the years shows nothing still to come.
  future: (margin = 1.5) => {
    const edge = xOf(building() ? T1 : now) + margin, v = new THREE.Vector3(), out = {};
    const known = new Map([[arcsBuffer.object, 'causal links'], [mindLines.object, 'document lines'], [noteLinks.object, 'document links'], [extraWalls.object, 'Event walls'], [extraCrests.object, 'Event crests'], [extraGrid.object, 'Event grid'], [connectors.object, 'connectors'], [chips.object, 'chips'], [proseLines.object, 'prose lines']]);
    for (const row of rows) for (const [key, value] of Object.entries(row)) if (value?.isObject3D) known.set(value, `row ${key}`);
    for (const light of notes) known.set(light, 'document lights'); for (const spark of eventSparks) known.set(spark, 'Event lights'); for (const gem of decisions) known.set(gem, 'decisions'); for (const spark of arcSparks) known.set(spark, 'causal link ends');
    const shown = (o) => { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; };
    const add = (name, text) => { const item = out[name] ??= { count: 0, sample: [] }; item.count += 1; if (text && item.sample.length < 4) item.sample.push(text); };
    field.updateMatrixWorld(true);
    field.traverse((o) => {
      if (!shown(o)) return;
      if (o.isCSS2DObject) {
        const el = o.element, inner = el.firstElementChild; const hidden = (e) => e && (e.style.visibility === 'hidden' || e.style.opacity === '0' || e.style.display === 'none');
        if (hidden(el) || hidden(inner) || !el.textContent.trim()) return;
        field.worldToLocal(o.getWorldPosition(v)); if (v.x > edge) add(`label ${el.className.replace('label ', '')}`, el.textContent.trim().slice(0, 48)); return;
      }
      if (o.isSprite) { field.worldToLocal(o.getWorldPosition(v)); if (v.x > edge) add(known.get(o) ?? 'lights'); return; }
      const pos = o.geometry?.attributes?.position; if (!pos) return;
      const range = o.geometry.drawRange, end = Math.min(pos.count, range.start + (Number.isFinite(range.count) ? range.count : pos.count)), col = o.geometry.attributes.color; let n = 0;
      // An indexed surface draws only the vertices its index reaches within the draw range.
      const index = o.geometry.index, stop = index ? Math.min(index.count, range.start + (Number.isFinite(range.count) ? range.count : index.count)) : end;
      for (let k = range.start; k < stop; k += 1) { const i = index ? index.getX(k) : k; if (col?.itemSize === 4 && col.getW(i) < 0.01) continue; v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld); field.worldToLocal(v); if (v.x > edge) n += 1; }
      if (n) add(known.get(o) ?? o.type, `${n} vertices`);
    });
    return out;
  },
  // Where each visible document stands on screen, to point at it in a test.
  documents: () => notes.filter((light) => light.visible).map((light) => { const point = screen(light.position.x, light.position.y, light.position.z); return { id: light.userData.id, attached: light.userData.attached.length, x: Math.round(point.x), y: Math.round(point.y) }; }),
  // Where each causal link crosses the screen, at its middle, to point at it in a test.
  arcs: (at = 0.5) => arcTargets.map((target) => { const p = target.pts[Math.floor((target.pts.length - 1) * at)]; const point = screen(p.x, p.y, p.z); return { kind: target.relation.kind, x: Math.round(point.x), y: Math.round(point.y) }; }),
  // The time a frame takes: laid out again each frame (as while zooming or turning to layers) or steady.
  parts: (n = 20) => { const parts = { tick: () => tick(performance.now(), 1 / 60), camera: () => (opt.camera === 'locked' ? placeLocked() : controls.update()), render: () => { scene.updateMatrixWorld(); syncBatches(); composer.render(); }, labels: () => labels.render(scene, camera), declutter, labels2: () => labels2.update(), hover };
    return Object.fromEntries(Object.entries(parts).map(([name, fn]) => { const times = []; for (let i = 0; i < n; i += 1) { const t0 = performance.now(); fn(); times.push(performance.now() - t0); } times.sort((a, b) => a - b); return [name, +times[n >> 1].toFixed(2)]; })); },
  profile: (n = 30, full = true) => { const times = []; for (let i = 0; i < n; i += 1) { const t0 = performance.now(); if (full) relayout = true; tick(performance.now(), 1 / 60); if (opt.camera === 'locked') placeLocked(); else controls.update(); drawScene(); declutter(); labels2.update(); hover(); times.push(performance.now() - t0); } times.sort((a, b) => a - b); return { median: +times[n >> 1].toFixed(1), max: +times.at(-1).toFixed(1) }; },
};
// Capture: a recorder sets the moment and draws one frame at a time, so a video plays at an even speed.
if (params.has('capture')) {
  document.body.classList.add('capture');
  window.__frame = (t, dt, sweeping = true) => { if (opt.mode === 'construction') tau = t; else now = t; atEnd = false; playing = sweeping; tick(performance.now(), dt ?? 0.016); apply(); if (opt.camera === 'locked') placeLocked(); else controls.update(dt); drawScene(); declutter(); labels2.update(); return opt.mode === 'construction' ? [C0, C1] : [F.a, F.b]; };
  window.__span = opt.mode === 'construction' ? [C0, C1] : [F.a, F.b];
} else if (temporalActive) { frame(); if (params.has('play')) setTimeout(() => { if (temporalActive) play(); }, 1000); }

let selectionGraph = null;
// In a compact snapshot the graph's full records can still be on their way: a selection is shown once they are here,
// unless another has been made meanwhile, and from the model's own records if they cannot be fetched.
let selectionWaiting = null, graphUnavailable = false;
function useSharedSelection(selection) {
  const key = JSON.stringify(selection); if (key === appliedSelection) return; appliedSelection = key; selectionWaiting = null;
  if (!selection) { hideDetails(); return; }
  if (selection.kind === 'narrative') {
    const pending = [...storyRoots]; while (pending.length) { const part = pending.pop(); if (part.unit.id === selection.id) { selectReadingPart(part); return; } pending.push(...part.children); }
  }
  if (partPending(data, 'inspection/graph') && !graphUnavailable) {
    selectionWaiting = selection; appliedSelection = null;
    const retry = () => { if (selectionWaiting === selection) useSharedSelection(selection); };
    whenPart(data, 'inspection/graph').then(retry, () => { graphUnavailable = true; retry(); });
    return;
  }
  selectionGraph ??= snapshotGraph(data.inspection);
  const record = selectionGraph.nodes.find((node) => node.kind === selection.kind && node.nativeId === selection.id);
  if (!record) { selectedPart = null; selectedEventIds.clear(); expandedPart = null; drawReadingChildren(); extrasDirty = true; if (!details.hidden) { details.hidden = true; document.body.classList.remove('details-open'); } return; }
  selectedEventIds.clear(); litChain = new Set(); const eventId = record.kind === 'event' ? record.nativeId : record.record?.parent_event_id;
  if (eventId) { selectedEventIds.add(eventId); litChain = new Set([eventId]); }
  const body = document.createElement('div'); body.append(tipLine('k', record.kind.replace(/_/g, ' ')), tipLine('v', record.label), tipLine('a', 'Selected in this snapshot. The time position is unchanged.'));
  const cut = numericCutById.get(record.kind === 'normalized_cut' ? record.nativeId : record.cutId);
  if (cut) appendRecordedCut(body, cut, numericOptions());
  else { if (record.record?.description) body.append(tipLine('m', record.record.description)); const raw = document.createElement('details'); const summary = document.createElement('summary'); summary.textContent = 'Full native record'; const pre = document.createElement('pre'); pre.textContent = JSON.stringify(record.record, null, 2); raw.append(summary, pre); body.append(raw); }
  showDetails([...body.childNodes]); extrasDirty = true;
}
// A row found by search: shown even if the current choices hide it, its stretch of time brought into view, its details
// shown as clicking its curve shows them, and the camera taken to the curve.
function locateRow(row) {
  if (!row.inT) setEverything(true);
  // Playback stops, so the curve found is not swept past or hidden again.
  if (playing) stop();
  const [a, b] = row.domain ?? [];
  if (Number.isFinite(a) && Number.isFinite(b) && (b < F.a || a > F.b)) {
    const pad = Math.max((b - a) * 0.04, calendarTime ? 0.02 : 0.1); currentPreset = null; setView(a - pad, b + pad); apply(); syncPanel(); syncURL(true);
  }
  // The time shown is the cursor's, or the nearest recorded reading when nothing covers the cursor.
  let t = Number.isFinite(a) && Number.isFinite(b) ? Math.max(a, Math.min(b, now)) : now;
  const points = row.points ?? row.measure.points ?? [];
  if (rowValue(row, t) === null && points.length) t = points.reduce((best, point) => (Math.abs(point.t - now) < Math.abs(best - now) ? point.t : best), points[0].t);
  // The reading shown is brought into the window, which keeps its width, and in the story's years a reading the
  // playhead has not reached moves the playhead to it, so the curve is drawn up to what is shown.
  if (t < F.a || t > F.b) { const half = (F.b - F.a) / 2; currentPreset = null; setView(t - half, t + half); }
  if (opt.mode === 'story' && t > now) { now = t; atEnd = false; }
  apply(); syncPanel(); syncURL(true);
  publishRecord(row.measure.kind === 'cut-answer' ? (row.measure.home ? { kind: 'event', id: row.measure.home } : null) : { kind: 'process', id: row.measure.processId ?? row.measure.id });
  const body = document.createElement('div');
  for (const [cls, text] of curtainLines({ row, t })) body.append(tipLine(cls, text));
  appendCurtainSources(body, { row, t });
  showDetails([...body.childNodes], row.wall);
  const p = rowAt(row), from = Number.isFinite(a) ? Math.max(a, F.a) : F.a, to = Number.isFinite(b) ? Math.min(b, F.b) : F.b;
  glideTo([new THREE.Vector3(X(from), p.y, p.z), new THREE.Vector3(X(to), p.y, p.z)]);
}
export const temporalController = {
  setDetail: setProcessDetail,
  recenter: recenterView,
  // A highlight picked in the card of the model's view: a note shows what it says, as hovering it does; a link, moment
  // or reading opens as any selection does.
  // A search result: a row at its curve, a note or passage at its moments (with the notes layer on), any other record as
  // a highlight is shown.
  // A stretch of time found by search, in the model's own time.
  zoomTo(start, end) { return showSpan(start, end); },
  locate(target) {
    const row = target.rowId ? rowOf.get(target.rowId) : null;
    // A record the referent filter hides is shown with everything else again.
    if (row && opt.about?.rowsNarrowed && !aboutRow(row, opt.about)) setAbout(null);
    if (row) { locateRow(row); return; }
    // An Event is shown across its own interval before it is highlighted.
    if (target.kind === 'event') {
      if (opt.about && !opt.about.events.has(target.id)) setAbout(null);
      const event = data.events.find((item) => item.id === target.id);
      if (event) { const [a, b] = reachOf(event); showSpan(a, b); }
    }
    // A referent narrows the view to what the model says about it; the window moves only when none of that is in it.
    if (target.kind === 'referent' && referentIds.has(target.id)) {
      setAbout(target.id);
      const reaches = [...opt.about.bound].map((id) => treeById.get(id)?.reach).filter(Array.isArray);
      if (reaches.length && !reaches.some(([a, b]) => b >= F.a && a <= F.b)) showSpan(Math.min(...reaches.map((reach) => reach[0])), Math.max(...reaches.map((reach) => reach[1])));
      // It is selected where it is, and the camera frames what is left once the narrowed field and the opened card have
      // settled: following the field as it narrows would keep the old framing's offset and push it aside.
      const selection = { kind: 'referent', id: target.id }; useSharedSelection(selection); publishRecord(selection);
      setTimeout(() => { if (temporalActive && opt.about?.id === target.id) recenterView(); }, 400);
      return;
    }
    if (target.kind === 'row') { if (target.record) this.showHighlight({ record: `${target.record.kind}:${target.record.id}` }); return; }
    if (target.kind === 'narrative' && noteById.has(target.id)) {
      if (!mind.visible) showThoughts(true);
      this.showHighlight({ nodeId: target.id }); return;
    }
    this.showHighlight({ record: `${target.kind === 'normalized_cut' ? 'cut' : target.kind}:${target.id}` });
  },
  showHighlight(target) {
    const why = opt.curation?.why.get(target.record ?? `node:${target.nodeId}`) ?? target.why ?? null;
    const reason = why ? [tipLine('k', 'Why the model shows this'), tipLine('m', why)] : [];
    if (target.nodeId) {
      const light = noteById.get(target.nodeId), hover = light?.userData.hover; if (!hover) return;
      showDetails([...reason, tipLine('k', hover.kind), tipLine('v', hover.title ?? ''), tipLine('m', hover.text ?? ''), ...(hover.attached ?? []).map((line) => tipLine('a', line))], light);
      // The note is pinned now, so it shows even where the chosen view's filters or the playhead hide it.
      apply();
      glideTo([light.position, ...light.userData.moments.flatMap((event) => meet(event))]); drawNotes();
      return;
    }
    const [kind, ...rest] = String(target.record).split(':'), id = rest.join(':');
    // A link is described as hovering it describes it, also when its ends are too close in time to draw an arc.
    const relation = kind === 'event_relation' ? data.relations.find((item) => item.id === id) : null;
    const ends = relation ? [linkEnd(relation.source), linkEnd(relation.target)] : [];
    const arc = relation ? arcTargets.find((item) => item.relation.id === id)
      ?? (ends.every(Boolean) ? { relation, source: ends[0], target: ends[1], pts: ends.map((end) => eventPoint(end)).filter(Boolean) } : null) : null;
    if (arc) {
      publishRecord({ kind: 'event_relation', id }); showDetails([...reason, ...arcLines(arc).map(([cls, text]) => tipLine(cls, text))], arc);
      glideTo(arc.pts); drawArcs(); return;
    }
    const selection = { kind: kind === 'cut' ? 'normalized_cut' : kind, id };
    useSharedSelection(selection); publishRecord(selection);
    if (reason.length && !details.hidden) document.getElementById('details-body').prepend(...reason);
    const end = linkEnd(kind === 'cut' ? numericCutById.get(id)?.parentEventId : id); glideTo(end ? [eventPoint(end)] : []);
  },
  activate(view, state) {
    temporalActive = true; controls.enabled = opt.camera !== 'locked'; setLayout(view); useSharedSelection(state.selection);
    if (state.time?.mode === 'story' && Number.isFinite(state.time.now)) { opt.mode = 'story'; now = state.time.now; atEnd = Boolean(state.time.atEnd); apply(); }
    document.getElementById('play').disabled = false; document.getElementById('play').removeAttribute('aria-pressed');
    for (const attribute of ['role', 'tabindex', 'aria-label', 'aria-disabled', 'aria-valuemin', 'aria-valuemax', 'aria-valuenow', 'aria-valuetext']) document.getElementById('track').removeAttribute(attribute);
    renderer.setSize(innerWidth, innerHeight); labels.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); composer.setSize(innerWidth, innerHeight);
    if (opt.camera === 'locked') { fitLocked(); placeLocked(true); } syncPanel(); syncURL(true);
    // Initial geometry was just laid out above. A layout or selection change
    // can still request a fresh pass, as can returning from another view.
    if (framesDrawn) relayout = true;
    if (state.temporalCamera?.layout === view) {
      if (opt.camera === 'locked') { LOCKED.scroll = state.temporalCamera.scroll ?? 0; placeLocked(true); }
      else posed = restoreCamera(camera, controls, state.temporalCamera) || posed;
    }
    if (temporalFrame === null && !params.has('capture')) frame();
  },
  deactivate() { if (playing) stop(); syncURL(true); temporalActive = false; controls.enabled = false; clearTimeout(urlTimer); cancelAnimationFrame(temporalFrame); temporalFrame = null; held.clear(); pointerAt = null; tip.hidden = true; },
  getState() { return { timeView: opt.layout, time: { now, tau, atEnd, mode: opt.mode, start: F.a, end: F.b }, temporalCamera: { ...cameraState(camera, controls), layout: opt.layout, scroll: LOCKED.scroll } }; },
  destroy() { temporalActive = false; temporalEvents.abort(); clearInterval(timer); clearInterval(liveTimer); clearTimeout(urlTimer); cancelAnimationFrame(temporalFrame); controls.dispose(); composer.dispose(); renderer.dispose(); },
};
// What another view, search or the model's view card asks of the time views is drawn at once.
for (const [name, method] of Object.entries(temporalController)) temporalController[name] = function (...rest) { drawing.wake(); return method.apply(this, rest); };
