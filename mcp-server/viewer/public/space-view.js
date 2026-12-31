// Coordinates stay in the model's reference frames. The lifetime overview connects declared location periods;
// its dashed links show their order, never a route or an inferred position between observations.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { cameraState, restoreCamera, spaceFrameIdentity } from './live-viewer.js';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { renderReaderBlocks } from './reader-markdown.js';
import { createWalker } from './walk-controls.js';
import { onPlainClick } from './pointer-click.js';
import { timeLabel } from './chart-model.js';
import { spaceModel, positionAt, presentAt, timeSpan, planeOf, lifeLocations, locationSequence, spaceConnections, spatialRecordText, resolveSpaceSelection, spaceToViewerTime, viewerToSpaceTime, placedEvents,
  globeOf, geodetic, degreesPer, globeXYZ, globeAngles, globeRadiusAt, arcBetween, graticuleStep, graticuleLines, graticuleTicks, viewArc, globeFraming, GLOBE_RADIUS, GRATICULE_LIFT } from './space-model.js';

const element = (tag, text, className) => {
  const node = document.createElement(tag); if (text != null) node.textContent = String(text);
  if (className) node.className = className; return node;
};
const button = (text, action, className = 'tool') => { const node = element('button', text, className); node.type = 'button'; node.addEventListener('click', action); return node; };
const HUES = ['#9fc3ff', '#ffb057', '#93d3bd', '#dca4bd', '#c9b4f4', '#e5bd7b', '#7fe0e6'];
const roles = { home_base: 'Home', workplace: 'Work', visit: 'Visit', presence: 'Presence' };
const number = (value, digits = 2) => Number(value).toLocaleString('en-GB', { maximumFractionDigits: digits });
const short = (text, limit = 36) => String(text).length > limit ? `${String(text).slice(0, limit - 1).trim()}…` : String(text);
function timeText(t, unit) {
  if (!Number.isFinite(t)) return 'undated';
  if (String(unit).startsWith('civil_day_since_1970')) {
    const date = new Date(Math.round(t * 86400000));
    if (date.getUTCFullYear() < 1) return timeLabel(spaceToViewerTime(t, unit), { unit, present: -Infinity, span: 2 }); // a date alone does not say BCE
    return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  }
  if (/^years?$/u.test(String(unit))) return timeLabel(t, { unit, present: -Infinity, span: 2 }); // its month and year, as in the time views
  return `${number(t)} ${unit ?? ''}`.trim();
}
const intervalText = (interval, unit) => {
  if (!interval) return 'No time declared';
  const start = timeText(interval.start, unit), end = timeText(interval.end, unit);
  return start === end ? start : `${start} – ${end}`;
};
const positionLabel = (object) => object.lifeLocation ? object.periodLabel || `${object.label} · ${object.placeLabel}` : object.label;
const periodCaption = (object) => (object.periodLabel || object.placeLabel || object.label).replace(/^[^·:]+[·:]\s*/u, '');
const qualification = (object) => [...new Set(['spatial_interpretation', 'spatial_status', 'precision_interpretation', 'temporal_interpretation', 'temporal_scope', 'temporal_domain', 'represented_point', 'reference_frame_definition', 'frame_origin_and_axes', 'spatial_extent'].map((key) => object.declaration[key]).filter(Boolean))];
const authored = (object) => /authored|fictional/u.test(qualification(object).join(' '));
// Geography only for a frame on the Earth: geodetic axes, or a named geodetic or projected reference system.
const geographic = (frame) => planeOf(frame).geo || /\b(EPSG|WGS ?84|OSGB|ETRS|UTM|geodetic)\b/iu.test(String(frame.frame ?? ''));
function projector(frame) {
  const plane = planeOf(frame);
  return { ...plane, point(object, position) { const { east, north, up } = plane.coordinates(object, position); return new THREE.Vector3(east, up, -north); } };
}
// Latitude, longitude and altitude on a sphere about the origin, north up. The ground is the surface under a position.
function globeProjector() {
  return { geo: true, globe: true, point(object, position, ground = false) {
    const at = geodetic(object, position) ?? geodetic(object, object.position);
    return at ? new THREE.Vector3(...globeXYZ(at.latitude, at.longitude, ground ? GLOBE_RADIUS : globeRadiusAt(at.altitude))) : new THREE.Vector3(0, GLOBE_RADIUS, 0);
  } };
}
// How the Earth is drawn is the reader's to choose. The choice is the view setting `earth` (`globe` or `map`), kept in the address
// so that a reload or a shared link keeps it; made on a view the model chose, it marks that view adjusted, as any setting does.
// Without a choice, a frame whose points span a wide part of the Earth opens as a globe and any other as a map.
const EARTHS = new Set(['globe', 'map']);
const addressParam = () => { try { const value = new URLSearchParams(globalThis.location?.search ?? '').get('earth'); return EARTHS.has(value) ? value : null; } catch { return null; } };
function keepEarth(choice) {
  try {
    const url = new URL(globalThis.location.href); url.searchParams.set('earth', choice);
    globalThis.history.replaceState(globalThis.history.state, '', url); globalThis.modelViewer?.noteAddress?.();
  } catch { /* the address is a convenience: the choice is kept in the view's state either way */ }
}

export function showSpace(data, { host, tools, detail, surface, onSelect = () => {} }) {
  const model = data.inspection?.model;
  if (!model) throw new Error('This snapshot lacks the model definition. Reopen it from the current MCP.');
  const space = spaceModel(model), connections = spaceConnections(data.inspection), body = detail.querySelector('.details-body');
  // The Events the model places, with the notes, passages and causal links that belong to them.
  const placement = placedEvents(model, data.inspection.graph ?? {}, space.frames);
  const abort = new AbortController(); let active = false, alive = true, frameId = null, dirty = true;
  const summary = element('aside', null, 'space-summary'); summary.setAttribute('aria-label', 'Space overview'); surface.append(summary);
  const overviewHead = element('div', null, 'space-overview-head'), count = element('strong'), note = element('span', null, 'space-overview-note');
  overviewHead.append(count, note); summary.append(overviewHead);
  const journeys = element('div', null, 'space-journeys'); summary.append(journeys);
  const contextLabel = element('div', null, 'space-context-label'); host.append(contextLabel);
  const frameHeading = element('strong'), frameCaption = element('span'); contextLabel.append(frameHeading, frameCaption);
  const detailsClose = detail.querySelector('.close');
  // The same bottom controls and reader belong to whichever representation is active.
  const playButton = document.getElementById('play'), track = document.getElementById('track'), fill = document.getElementById('fill'), clock = document.getElementById('clock');
  const reader = document.getElementById('reader');
  const units = data.story?.units ?? [];
  function renderStory() {
    renderReaderBlocks(document.getElementById('reader-body'), units);
    document.getElementById('reader-status').textContent = 'Full story · Complete manuscript'; document.getElementById('reader-scroll').scrollTop = 0;
  }
  function showStory(open, full = reader.classList.contains('full')) {
    if (open && reader.hidden) renderStory();
    reader.hidden = !open;
    reader.classList.toggle('full', full);
    document.getElementById('reader-full').textContent = full ? 'Side view' : 'Full view';
    try {
      const url = new URL(globalThis.location.href);
      if (open) url.searchParams.set('read', full ? 'full' : ''); else url.searchParams.delete('read');
      globalThis.history.replaceState(globalThis.history.state, '', url);
    } catch { /* The reader still works if address changes are unavailable. */ }
  }
  // A chosen view can open directly in Space without loading the timeline.
  const search = new URLSearchParams(globalThis.location?.search);
  if (search.has('read') && reader.hidden && units.some((unit) => unit.text?.trim())) showStory(true, search.get('read') === 'full');
  const ownAction = (id, action) => document.getElementById(id).addEventListener('click', () => { if (active) action(); }, { signal: abort.signal });
  ownAction('read', () => showStory(true));
  ownAction('reader-start', renderStory);
  ownAction('reader-close', () => showStory(false));
  ownAction('reader-full', () => showStory(true, !reader.classList.contains('full')));
  ownAction('reader-download', () => {
    const markdown = `${(data.story?.units ?? []).map((unit) => String(unit.text ?? '').trim()).filter(Boolean).join('\n\n')}\n`;
    const link = element('a'); link.href = URL.createObjectURL(new Blob([markdown], { type: 'text/markdown;charset=utf-8' })); link.download = `${String(data.title ?? 'story').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'story'}.md`;
    document.body.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(link.href), 2000);
  });
  // Escape closes the story and lets the selection go, as a click on nothing does.
  // What the details panel shows, so a second click on the same thing closes it.
  let shown = null;
  let letGo = () => { shown = null; if (!detail.hidden) { detail.hidden = true; onSelect(null); } };
  addEventListener('keydown', (event) => {
    if (!active) return;
    if (event.key === 'Escape') { if (!reader.hidden) showStory(false); letGo(); }
    if (!reader.hidden && (event.key === 'f' || event.key === 'F') && !event.metaKey && !event.ctrlKey) showStory(true, !reader.classList.contains('full'));
  }, { signal: abort.signal });

  // An open inspector ends above the window's edge and scrolls, so everything in it can be reached.
  const fitDetail = () => {
    if (detail.hidden) return;
    const bar = document.querySelector('.hud.bar')?.getBoundingClientRect(), floor = bar?.height ? bar.top - 8 : innerHeight - 12;
    detail.style.maxHeight = `${Math.max(120, floor - detail.getBoundingClientRect().top)}px`;
  };
  function showRecord(node, back = null) {
    if (!node) return;
    const record = node.record ?? {}, text = node.displayText ?? spatialRecordText(record);
    const titleText = node.kind === 'narrative' ? record.title || String(text).split(/\n/u)[0].replace(/^#+\s*/u, '') || node.label : node.label;
    const parts = [element('div', node.kind.replaceAll('_', ' '), 'k'), element('div', titleText, 'v')];
    if (back) parts.unshift(button(back.event ? '← Event' : '← Position', () => (back.event ? describeEvent(back) : describe(back)), 'space-back'));
    if (typeof text === 'string') parts.push(element('div', text, 'space-record-text'));
    if (record.interval) parts.push(element('p', intervalText(record.interval, space.timeUnit), 'a'));
    if (node.via?.length) parts.push(element('p', [...new Set(node.via.map((via) => via.relation))].join(' · '), 'a'));
    const raw = element('details'), title = element('summary', 'Record and provenance'); raw.append(title, element('pre', JSON.stringify(record, null, 2), 'space-raw')); parts.push(raw);
    body.replaceChildren(...parts); detail.hidden = false; shown = node; fitDetail(); onSelect({ kind: node.kind, id: node.nativeId }); if (active && space.frames.length) resize();
  }
  function settingList() {
    const list = element('div', null, 'space-settings');
    for (const setting of space.settings) {
      const item = element('details'), head = element('summary'); head.append(element('b', setting.name), element('span', ` · ${setting.events.length} Events`)); head.title = setting.boundary; item.append(head);
      for (const event of setting.events) {
        const entry = button(`${timeText(event.interval?.start, space.timeUnit)} · ${event.label}`, () => showRecord(connections.nodes.get(JSON.stringify(['event', event.id]))), 'space-related');
        item.append(entry);
        if (event.who.length) item.append(element('p', `Declared present: ${event.who.join(', ')}`, 'space-setting-note'));
        else if (event.participants.length) item.append(element('p', `Event participants: ${event.participants.join(', ')} · presence not specified`, 'space-setting-note'));
      }
      list.append(item);
    }
    return list;
  }
  if (!space.frames.length) {
    summary.classList.add('empty'); count.textContent = 'Places in the model';
    note.textContent = 'No coordinates are declared. Positions declared as latitude and longitude are drawn on a globe. These Events still connect people, places and passages.';
    journeys.append(settingList());
    detailsClose.addEventListener('click', () => letGo(), { signal: abort.signal });
    return { activate(_view, state) { active = true; playButton.disabled = true; playButton.textContent = '▶'; track.setAttribute('aria-disabled', 'true'); fill.style.width = '0%'; clock.textContent = 'No spatial clock'; const restored = resolveSpaceSelection([], connections, state?.selection); if (restored.node) showRecord(restored.node); else { shown = null; detail.hidden = true; } }, deactivate() { active = false; }, recenter() {}, coarse() { detail.hidden = true; summary.scrollTop = 0; }, getState: () => ({ space: { frames: 0 } }), destroy() { alive = false; abort.abort(); summary.remove(); } };
  }

  const renderer = new THREE.WebGLRenderer({ antialias: true }); renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); host.append(renderer.domElement);
  renderer.domElement.setAttribute('aria-label', 'Space: declared locations and their sequence');
  const labels = new CSS2DRenderer(); labels.domElement.className = 'space-label-layer'; Object.assign(labels.domElement.style, { position: 'absolute', inset: '0', pointerEvents: 'none' }); host.append(labels.domElement);
  const scene = new THREE.Scene(); scene.background = new THREE.Color('#050608');
  scene.add(new THREE.AmbientLight('#b8caff', 1.6)); const light = new THREE.DirectionalLight('#ffffff', 2.8); light.position.set(30, 100, 40); scene.add(light);
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 20000);
  const controls = new OrbitControls(camera, renderer.domElement); controls.enableDamping = true; controls.addEventListener('change', () => { dirty = true; });
  const walker = createWalker({ camera, controls, isActive: () => active && drawing !== 'globe', signal: abort.signal });
  renderer.domElement.title = 'Drag to turn · scroll to zoom · W A S D move, Q E down and up, arrows look around, Shift faster';
  const world = new THREE.Group(); scene.add(world);
  let span = null, t = 0, playing = false, frameIndex = 0, selected = null, focus = '', overview = false, showPaths = true, showText = true;
  let layers = { events: true, notes: true, causal: true }, showSummary = true, selectedEvent = null, eventItems = [], arcItems = [];
  let items = [], links = [], grid = null, axes = null, axisLabels = [], scale = 1, projection = null, center = new THREE.Vector3(), currentPeople = [];
  // How the frame on show is drawn: 'map' (flat) or 'globe'. `geo` is what the frame offers a globe, null when it has no latitude
  // and longitude to put on one. `earthChoice` is the reader's choice, kept in the address; without one the frame's spread decides.
  let drawing = 'map', geo = null, globeKit = null, globeGeometry = null, earthChoice = addressParam(), captionBase = '', gridStep = null;
  // Both travel with the camera, which is what a saved view of the scene keeps: the reader's choice, and the drawing the camera
  // is placed for (a position saved for a globe means nothing on a map). getState reads them there.
  camera.userData = { earth: earthChoice, drawing };
  const setEarth = (choice) => { earthChoice = camera.userData.earth = choice; }, setDrawing = (kind) => { drawing = camera.userData.drawing = kind; };
  const MARK_PX = 5.5, MIN_ALTITUDE = 0.01, Y = new THREE.Vector3(0, 1, 0);
  const sphere = new THREE.SphereGeometry(1, 20, 14), disc = new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2), ring = new THREE.RingGeometry(1.3, 1.65, 40).rotateX(-Math.PI / 2), octa = new THREE.OctahedronGeometry(0.85);
  const frameSelect = element('select', null, 'graph-control'); frameSelect.setAttribute('aria-label', 'Reference frame');
  space.frames.forEach((frame, i) => { const option = element('option', `${frame.lifeLocations.length ? 'Life locations' : frame.objects.some(authored) ? 'Scene layout' : geographic(frame) ? 'Geography' : 'Positions'} · ${frame.frame ?? 'Unnamed frame'}`); option.value = String(i); frameSelect.append(option); }); tools.append(frameSelect);
  // A frame of latitudes and longitudes can be drawn on a globe or flat, as a map: the reader's choice, shown only for such a frame.
  const earthButtons = { globe: button('Globe', () => chooseEarth('globe')), map: button('Map', () => chooseEarth('map')) };
  earthButtons.globe.title = 'Draw latitude and longitude on a globe: drag to turn it, scroll to zoom in to the surface';
  earthButtons.map.title = 'Draw latitude and longitude flat, as a map';
  for (const node of Object.values(earthButtons)) { node.hidden = true; node.setAttribute('aria-pressed', 'false'); tools.append(node); }
  const personSelect = element('select', null, 'graph-control'); personSelect.setAttribute('aria-label', 'Focus person'); tools.append(personSelect);
  const overviewButton = button('Whole life', () => { overview = !overview; update(); renderJourneys(); }, 'tool'); overviewButton.title = 'Show the whole declared location history or only the current time'; tools.append(overviewButton);
  const pathsButton = button('Paths', () => { showPaths = !showPaths; update(); }); pathsButton.setAttribute('aria-pressed', 'true'); pathsButton.title = 'Dashed connections show recorded order, not travel routes'; tools.append(pathsButton);
  const textButton = button('Text', () => { showText = !showText; update(); }); textButton.setAttribute('aria-pressed', 'true'); tools.append(textButton);
  // The panel below the map folds down to its one-line count, from its own button or this switch, giving the map its room.
  const toggleSummary = () => { showSummary = !showSummary; syncLayers(); resize(); fit(); };
  const timelineButton = button('Timeline', toggleSummary); timelineButton.title = 'Show or minimize the panel below the map'; tools.append(timelineButton);
  const minimizeButton = button('–', toggleSummary, 'space-minimize'); overviewHead.append(minimizeButton);
  // More of the model where it happens, each a layer: the Events it places, their notes and passages, their causal links.
  const layersWrap = element('span', null, 'tool-wrap space-layers'), layersPop = element('div', null, 'pop space-layers-pop');
  const layersButton = button('Layers ▾', () => { layersPop.hidden = !layersPop.hidden; layersButton.setAttribute('aria-expanded', String(!layersPop.hidden)); }); layersButton.setAttribute('aria-expanded', 'false');
  layersPop.hidden = true; layersPop.setAttribute('role', 'group'); layersPop.setAttribute('aria-label', 'Space layers');
  const attachedCount = placement.events.reduce((sum, item) => sum + item.notes.length + item.passages.length, 0);
  const layerRow = (key, name, count, about) => {
    const row = element('button', null, 'toggle space-layer'); row.type = 'button'; row.setAttribute('role', 'switch'); row.title = about;
    row.append(element('span', null, 'box'), element('span', name, 'name'), element('span', String(count), 'n'));
    row.addEventListener('click', () => { layers[key] = !layers[key]; syncLayers(); update(); }); layersPop.append(row); return row;
  };
  const layerRows = { events: layerRow('events', 'Events where they happen', placement.events.length, 'Events the model places: where a position they move stands, or at a place they are declared to be located in'),
    notes: layerRow('notes', 'Their notes and passages', attachedCount, 'Notes and passages the story graph links to those Events, as lights above them'),
    causal: layerRow('causal', 'Causal links between them', placement.causal.length, 'Declared causes, enables, constrains, prevents and realized forecasts between placed Events') };
  layersPop.append(element('p', 'Across the whole life, an Event\'s height shows when it happens, earliest lowest; at one time, the Events happening then stand just above their place.', 'note'),
    element('p', placement.unplaced ? `${placement.unplaced} other Events have no declared place, so they are not drawn here.` : 'Every Event has a declared place.', 'note'));
  layersWrap.append(layersButton, layersPop); tools.append(layersWrap);
  addEventListener('pointerdown', (event) => { if (!layersPop.hidden && !layersWrap.contains(event.target)) { layersPop.hidden = true; layersButton.setAttribute('aria-expanded', 'false'); } }, { signal: abort.signal });
  function syncLayers() {
    for (const [key, row] of Object.entries(layerRows)) { row.setAttribute('aria-checked', String(layers[key])); row.classList.toggle('on', layers[key]); }
    timelineButton.setAttribute('aria-pressed', String(showSummary)); summary.classList.toggle('minimized', !showSummary);
    minimizeButton.textContent = showSummary ? '–' : '+'; const label = showSummary ? 'Minimize this panel' : 'Show this panel'; minimizeButton.title = label; minimizeButton.setAttribute('aria-label', label); minimizeButton.setAttribute('aria-expanded', String(showSummary));
  }
  syncLayers();
  const togglePlay = () => { if (!span) return; playing = !playing; overview = false; if (playing && t >= span.end) t = span.start; update(); };
  ownAction('play', togglePlay);
  const seek = (fraction) => { if (!span) return; playing = false; overview = false; t = span.start + Math.max(0, Math.min(1, fraction)) * (span.end - span.start); update(); };
  let scrubbing = false;
  const fractionAt = (event) => { const bounds = track.getBoundingClientRect(); return (event.clientX - bounds.left) / bounds.width; };
  track.addEventListener('pointerdown', (event) => { if (!active || !span) return; scrubbing = true; track.setPointerCapture(event.pointerId); seek(fractionAt(event)); }, { signal: abort.signal });
  track.addEventListener('pointermove', (event) => { if (active && scrubbing) seek(fractionAt(event)); }, { signal: abort.signal });
  const finishScrub = () => { scrubbing = false; }; track.addEventListener('pointerup', finishScrub, { signal: abort.signal }); track.addEventListener('pointercancel', finishScrub, { signal: abort.signal });
  track.addEventListener('keydown', (event) => {
    if (!active || !span || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault(); event.stopPropagation(); const fraction = (t - span.start) / (span.end - span.start);
    seek(event.key === 'Home' ? 0 : event.key === 'End' ? 1 : fraction + (event.key === 'ArrowRight' ? 0.01 : -0.01));
  }, { signal: abort.signal });
  addEventListener('keydown', (event) => { if (!active || event.defaultPrevented || event.key !== ' ' || event.target.closest?.('input, textarea, select, button, [contenteditable], [role="slider"]')) return; event.preventDefault(); togglePlay(); }, { signal: abort.signal });
  const dispose = (object) => { if (!object) return; world.remove(object); object.geometry?.dispose?.(); object.material?.dispose?.(); };
  function clear() {
    for (const item of items) { world.remove(item.mesh, item.label, item.halo); item.mesh.material.dispose(); item.halo.material.dispose(); item.label.element.remove(); dispose(item.trail); dispose(item.drop); if (item.spread) { world.remove(item.spread); item.spread.material.dispose(); if (item.spread.geometry !== disc) item.spread.geometry.dispose(); } }
    for (const link of links) dispose(link.line);
    for (const item of eventItems) { world.remove(item.marker, item.label); item.marker.material.dispose(); item.label.element.remove(); dispose(item.stem); for (const light of item.lights) { world.remove(light); light.material.dispose(); } }
    for (const arc of arcItems) dispose(arc.line); eventItems = []; arcItems = [];
    for (const label of axisLabels) { world.remove(label); label.element.remove(); }
    dispose(grid); dispose(axes); grid = null; axes = null; items = []; links = []; axisLabels = []; removeGlobe();
  }
  const hueFor = (object) => HUES[[...new Set(space.frames.flatMap((frame) => frame.objects.filter((item) => item.lifeLocation).map((item) => item.referentId)))].indexOf(object.referentId) % HUES.length] ?? '#9fc3ff';
  function showFrame(index, keepTime = true) {
    const oldTime = t; clear(); frameIndex = index; frameSelect.value = String(index); const frame = space.frames[index];
    currentPeople = lifeLocations(frame); personSelect.hidden = !currentPeople.length; overviewButton.hidden = !currentPeople.length;
    personSelect.replaceChildren(element('option', 'Everyone')); personSelect.firstChild.value = '';
    for (const person of currentPeople) { const option = element('option', person.label); option.value = person.id; personSelect.append(option); }
    if (!currentPeople.some((person) => person.id === focus)) focus = ''; personSelect.value = focus;
    span = timeSpan(frame, space.modelEnd);
    if (span) t = keepTime && oldTime >= span.start && oldTime <= span.end ? oldTime : span.start; else t = 0;
    overview = currentPeople.length > 0;
    // A frame of latitudes and longitudes offers a globe; it opens as one when its points span a wide part of the Earth.
    geo = globeOf(frame, span); setDrawing(geo && (earthChoice ? earthChoice === 'globe' : geo.wide) ? 'globe' : 'map');
    syncEarth(); configureControls(); projection = drawing === 'globe' ? globeProjector() : projector(frame);
    const drawn = new Set(drawing === 'globe' ? geo.objects : frame.objects);
    if (drawing === 'globe') { center.set(0, 0, 0); scale = 1; buildGlobe(); }
    else {
      const times = (object) => [...new Set([span?.start, span?.end, object.interval?.start, object.interval?.end, ...object.motion.flatMap((motion) => motion?.steps?.map((step) => step.t) ?? [])].filter(Number.isFinite))];
      const points = frame.objects.flatMap((object) => [0, ...times(object)].map((time) => positionAt(object, time)).filter(Boolean).map((position) => projection.point(object, position)));
      if (!points.length) points.push(...frame.objects.map((object) => projection.point(object, object.position)));
      const box = new THREE.Box3().setFromPoints(points), size = box.getSize(new THREE.Vector3()); box.getCenter(center);
      scale = 100 / Math.max(size.x, size.y, size.z, 1e-9); const width = Math.max(size.x, size.z) * scale * 1.35 || 100;
      grid = new THREE.GridHelper(width, 12, '#364457', '#18232d'); grid.material.transparent = true; grid.material.opacity = 0.55; grid.position.set(0, (box.min.y - center.y) * scale - 0.02, 0); world.add(grid);
      axes = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-width / 2, 0, 0), new THREE.Vector3(width / 2, 0, 0), new THREE.Vector3(0, 0, width / 2), new THREE.Vector3(0, 0, -width / 2)]), new THREE.LineBasicMaterial({ color: '#41546c', transparent: true, opacity: 0.55 })); axes.position.copy(grid.position); world.add(axes);
      const axisName = (axis) => `${axis}${frame.unit ? ` · ${frame.unit}` : ''}`;
      for (const [text, at] of [[axisName(projection.east), new THREE.Vector3(width / 2, 0, 0)], [axisName(projection.north), new THREE.Vector3(0, 0, -width / 2)]]) { const label = new CSS2DObject(element('div', text, 'space-axis')); label.position.copy(at).add(grid.position); world.add(label); axisLabels.push(label); }
    }
    const hueKeys = [...new Set(frame.objects.map((object) => object.referentId ?? object.id))];
    [...drawn].forEach((object) => {
      const hue = object.lifeLocation ? hueFor(object) : HUES[hueKeys.indexOf(object.referentId ?? object.id) % HUES.length];
      const mesh = new THREE.Mesh(sphere, new THREE.MeshStandardMaterial({ color: hue, emissive: hue, emissiveIntensity: 0.24, metalness: 0.15, roughness: 0.4, transparent: true })); mesh.userData.object = object;
      const labelElement = element('button', short(positionLabel(object), 42), 'space-label'); labelElement.type = 'button'; labelElement.title = `${positionLabel(object)}\n${intervalText(object.interval, space.timeUnit)}`; labelElement.addEventListener('click', () => (shown === object && !detail.hidden ? letGo() : select(object)));
      const label = new CSS2DObject(labelElement); label.center.set(0.5, 1.7);
      const halo = new THREE.Mesh(ring, new THREE.MeshBasicMaterial({ color: hue, transparent: true, opacity: 0.36, side: THREE.DoubleSide, depthWrite: false }));
      let trail = null;
      if (object.moves && object.evaluated && span) {
        const samples = Array.from({ length: 65 }, (_, k) => span.start + (span.end - span.start) * k / 64).map((time) => positionAt(object, time)).filter(Boolean).map((position) => place(object, position));
        if (samples.length > 1) { trail = new THREE.Line(new THREE.BufferGeometry().setFromPoints(curve(samples)), new THREE.LineBasicMaterial({ color: hue, transparent: true, opacity: 0.45 })); trail.userData.globe = 'trail'; world.add(trail); }
      }
      const half = (axis) => { const precision = object.precision[object.axes.indexOf(axis)]; return precision?.kind === 'standard_deviation' ? precision.value : precision?.kind === 'interval' ? (precision.upper - precision.lower) / 2 : 0; };
      let spread = null, drop = null;
      if (drawing === 'globe') {
        // A declared spread is an angle on the sphere: the latitude's as it is, the longitude's narrowed by the cosine of the latitude.
        const at = geodetic(object, object.position), turn = (axis) => half(axis) * (degreesPer(object.axisUnits?.[object.axes.indexOf(axis)]) ?? 1);
        const degrees = at ? Math.max(turn('longitude') * Math.cos(at.latitude * Math.PI / 180), turn('latitude')) : 0;
        if (degrees > 0) spread = new THREE.Mesh(new THREE.SphereGeometry(GLOBE_RADIUS + GRATICULE_LIFT * 1.5, 40, 3, 0, Math.PI * 2, 0, Math.min(Math.PI, degrees * Math.PI / 180)), new THREE.MeshBasicMaterial({ color: hue, transparent: true, opacity: 0.1, depthWrite: false, side: THREE.DoubleSide }));
        if (spread) spread.userData.globe = 'spread';
        // A declared altitude is drawn to scale, which is little beside the globe: a line down to the ground shows that it is raised.
        if (at && object.axes.includes('altitude') && at.altitudeDrawn) { drop = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), new THREE.LineBasicMaterial({ color: hue, transparent: true, opacity: 0.55 })); drop.frustumCulled = false; drop.userData.globe = 'drop'; world.add(drop); }
      } else {
        const radius = Math.max(half(projection.east) * (projection.geo ? projection.narrow : 1), half(projection.north)) * scale;
        if (radius > 0) { spread = new THREE.Mesh(disc, new THREE.MeshBasicMaterial({ color: hue, transparent: true, opacity: 0.1, depthWrite: false, side: THREE.DoubleSide })); spread.scale.setScalar(radius); }
      }
      if (spread) world.add(spread);
      world.add(mesh, label, halo);
      items.push({ object, mesh, label, trail, spread, halo, hue, drop, at: new THREE.Vector3(), ground: new THREE.Vector3(), normal: new THREE.Vector3(0, 1, 0), grow: 1, haloGrow: 1 });
    });
    for (const link of locationSequence(frame)) {
      if (!drawn.has(link.source) || !drawn.has(link.target)) continue;
      // A dashed connection makes the declared ordering visible: straight on the map, along the surface on the globe. It does not simulate motion through gaps.
      const ends = [place(link.source, link.source.position), place(link.target, link.target.position)];
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(curve(ends)), new THREE.LineDashedMaterial({ color: hueFor(link.source), dashSize: link.gap ? 0.6 : 1.5, gapSize: link.gap ? 1.2 : 0.7, transparent: true, opacity: 0.48 }));
      line.computeLineDistances(); line.userData.globe = 'link'; world.add(line); links.push({ ...link, line, ends, dashPx: link.gap ? 4 : 9, gapPx: link.gap ? 8 : 4 });
    }
    // Events where the model places them, raised above their place and stacked when several share it; their notes and
    // passages as small lights above; causal links as arcs between them.
    const stacks = new Map();
    for (const placed of placement.events.filter((item) => item.frame === index)) {
      const standing = placed.objects.filter((object) => drawn.has(object));
      if (!standing.length) continue;
      const when = placed.interval?.start ?? span?.start ?? 0;
      const points = standing.map((object) => place(object, positionAt(object, when) ?? object.position));
      const base = points.reduce((sum, point) => sum.add(point), new THREE.Vector3()).divideScalar(points.length);
      // On the globe the stack stands on the surface where its positions are; places are told apart by where they are in space.
      if (drawing === 'globe') base.copy(base.lengthSq() > 1e-6 ? base : points[0]).setLength(GLOBE_RADIUS);
      const key = drawing === 'globe' ? base.toArray().map((value) => Math.round(value * 1000)).join('|') : `${Math.round(base.x)}|${Math.round(base.z)}`;
      const marker = new THREE.Mesh(octa, new THREE.MeshStandardMaterial({ color: '#f2efe6', emissive: '#f2efe6', emissiveIntensity: 0.3, transparent: true })); marker.userData.placed = placed;
      const stem = new THREE.Line(new THREE.BufferGeometry().setFromPoints([base, base.clone()]), new THREE.LineBasicMaterial({ color: '#8b93a6', transparent: true, opacity: 0.35 }));
      const lights = [...placed.passages.map((item) => ({ ...item, color: '#fff0d0' })), ...placed.notes.map((item) => ({ ...item, color: '#c9d4ff' }))].slice(0, 12).map((item, k, all) => {
        const light = new THREE.Mesh(sphere, new THREE.MeshBasicMaterial({ color: item.color, transparent: true, opacity: 0.9 })); light.scale.setScalar(0.42);
        light.userData.attachment = { ...item, placed }; light.userData.angle = k / all.length * Math.PI * 2; world.add(light); return light;
      });
      const labelElement = element('button', short(placed.event.boundary, 46), 'space-event-label'); labelElement.type = 'button'; labelElement.title = placed.event.boundary; labelElement.addEventListener('click', () => (shown === placed && !detail.hidden ? letGo() : selectEvent(placed)));
      const label = new CSS2DObject(labelElement); label.center.set(0.5, 1.5);
      if (drawing === 'globe') stem.frustumCulled = false;
      world.add(marker, stem, label); eventItems.push({ placed, marker, stem, lights, label, base, key, height: 3, heightPx: 20 });
    }
    for (const relation of placement.causal) {
      const a = eventItems.find((item) => item.placed.id === relation.source_event_id), b = eventItems.find((item) => item.placed.id === relation.target_event_id);
      if (!a || !b) continue;
      const line = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: '#ff8a4c', transparent: true, opacity: 0.7 }));
      if (drawing === 'globe') line.frustumCulled = false;
      line.userData.globe = 'causal'; world.add(line); arcItems.push({ relation, line, a, b });
    }
    frameHeading.textContent = currentPeople.length ? 'Lives across places' : frame.objects.some(authored) ? 'Within a scene' : geographic(frame) ? 'Declared geography' : 'Declared positions';
    captionBase = currentPeople.length ? 'Home, work and visits · select a period below' : frame.objects.some(authored) ? 'Authored layout · select a point to see its scope' : 'Coordinates in one shared reference frame'; gridStep = null; setCaption();
    const unplaced = drawing === 'globe' && geo.left.length ? ` · ${geo.left.length} without latitude and longitude, not on the globe` : '';
    count.textContent = currentPeople.length ? `${currentPeople.length} lives · ${frame.lifeLocations.length} location periods` : `${drawn.size} declared positions${unplaced}`;
    note.textContent = currentPeople.length ? 'Dashed links show sequence, not travel routes. Hatched time is unrecorded. Home and work can overlap.' : frame.objects.some(authored) ? 'Fictional scene layout. Date ranges bound a representative moment, not a continuous stay.'
      : drawing === 'globe' ? 'Positions lie at their declared latitude and longitude, to scale. The grid is geometry, not data: no coastline, border or place name is drawn that the model does not declare.' : 'Reference points are shown to scale; a point does not define the extent of what it marks.';
    renderJourneys(); update(); fit(); if (active) resize();
  }
  function place(object, position, ground = false) { return projection.point(object, position, ground).sub(center).multiplyScalar(scale); }
  // ---- The globe ---------------------------------------------------------------------------------------------------------
  // A frame of latitudes and longitudes can lie on a sphere, at the globe's own scale. The camera orbits its centre; marks keep
  // one size on screen, so that nearby points part as the camera comes down; the graticule is finer the closer it is. The
  // grid is geometry: no coastline, border or name is drawn that the model does not declare.
  const tmpA = new THREE.Vector3(), tmpB = new THREE.Vector3(), rightVector = new THREE.Vector3(), upVector = new THREE.Vector3(), spot = new THREE.Vector3();
  const groundSphere = new THREE.Sphere(new THREE.Vector3(), GLOBE_RADIUS);
  // The wheel zooms toward what is under the pointer: the point of the globe it was over and where on the screen, kept until the
  // next frame has used them.
  let wheelAim = null;
  const angleBetween = (a, b) => { const u = globeXYZ(a.latitude, a.longitude, 1), v = globeXYZ(b.latitude, b.longitude, 1); return Math.acos(Math.max(-1, Math.min(1, u[0] * v[0] + u[1] * v[1] + u[2] * v[2]))) * 180 / Math.PI; };
  // Whether the sphere hides a point from the camera: the straight line from one to the other passes through it.
  function behind(point) {
    const from = camera.position; tmpA.subVectors(point, from); const length = tmpA.lengthSq(); if (length < 1e-12) return false;
    const along = Math.min(1, Math.max(0, -from.dot(tmpA) / length));
    return tmpB.copy(from).addScaledVector(tmpA, along).lengthSq() < (GLOBE_RADIUS * 0.9995) ** 2;
  }
  // What joins points: a straight line on the map; on the globe the great circle between each pair, which follows the surface a
  // hair above it, in pieces short enough that none dips below the sphere's facets.
  function curve(points, bulge = 0) {
    if (drawing !== 'globe' || points.length < 2) return points;
    const out = [];
    for (let i = 1; i < points.length; i += 1) for (const point of arcBetween(points[i - 1].toArray(), points[i].toArray(), { maxStep: 0.5, bulge, lift: GRATICULE_LIFT * 1.5 }).slice(i === 1 ? 0 : 1)) out.push(new THREE.Vector3(...point));
    return out;
  }
  // A line that follows the camera is rewritten in place, so that no new buffer is made for each frame.
  function writeLine(line, points) {
    let attribute = line.geometry.attributes.position;
    if (!attribute || attribute.count < points.length) {
      if (attribute) line.geometry.deleteAttribute('position');
      attribute = new THREE.BufferAttribute(new Float32Array(Math.max(64, points.length * 2) * 3), 3); attribute.setUsage(THREE.DynamicDrawUsage); line.geometry.setAttribute('position', attribute);
    }
    points.forEach((point, i) => attribute.setXYZ(i, point.x, point.y, point.z));
    attribute.needsUpdate = true; line.geometry.setDrawRange(0, points.length); line.frustumCulled = false;
  }
  function buildGlobe() {
    globeGeometry ??= new THREE.SphereGeometry(1, 384, 192);
    // The body is pushed back a little in depth, so that the lines and marks drawn on it never flicker against it.
    const body = new THREE.Mesh(globeGeometry, new THREE.MeshStandardMaterial({ color: '#1a2f49', roughness: 0.95, metalness: 0, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }));
    body.scale.setScalar(GLOBE_RADIUS); body.userData.globe = 'sphere';
    const rim = new THREE.Mesh(globeGeometry, new THREE.MeshBasicMaterial({ color: '#6fa2e8', transparent: true, opacity: 0.1, side: THREE.BackSide, depthWrite: false }));
    rim.scale.setScalar(GLOBE_RADIUS * 1.018); rim.userData.globe = 'rim';
    world.add(body, rim);
    const ticks = Array.from({ length: 32 }, () => {
      const tick = new CSS2DObject(element('div', '', 'space-axis space-tick')); Object.assign(tick.element.style, { background: 'rgba(5, 6, 8, 0.62)', padding: '0 3px', borderRadius: '3px' });
      tick.visible = false; world.add(tick); return tick;
    });
    globeKit = { body, rim, lines: [], ticks, built: null, step: null };
  }
  function removeGlobe() {
    const kit = globeKit; if (!kit) return;
    world.remove(kit.body, kit.rim); kit.body.material.dispose(); kit.rim.material.dispose();
    for (const line of kit.lines) { world.remove(line); line.geometry.dispose(); line.material.dispose(); }
    for (const tick of kit.ticks) { world.remove(tick); tick.element.remove(); }
    globeKit = null;
  }
  // The lines every `step` degrees. Coarse ones cover the globe; finer ones only the neighbourhood of the view, made again when
  // the step changes or the view has moved toward the edge of what was made.
  function graticule(step, latitude, longitude, reach) {
    const kit = globeKit, built = kit.built, everywhere = step >= 5;
    if (built && built.step === step && (everywhere || angleBetween(built, { latitude, longitude }) + reach <= built.reach * 0.92)) return;
    for (const line of kit.lines) { world.remove(line); line.geometry.dispose(); line.material.dispose(); }
    kit.lines = [];
    const asked = everywhere ? 180 : reach * 1.6, made = graticuleLines({ step, latitude, longitude, reach: asked });
    for (const [positions, major] of [[made.minor, false], [made.major, true]]) {
      if (!positions.length) continue;
      const geometry = new THREE.BufferGeometry(); geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      const line = new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ color: major ? '#86abdc' : '#3a587a', transparent: true, opacity: major ? 0.95 : 0.8, depthWrite: false }));
      line.frustumCulled = false; line.userData.globe = major ? 'major' : 'graticule'; world.add(line); kit.lines.push(line);
    }
    kit.built = { step, latitude, longitude, reach: asked };
  }
  function placeTicks(step, latitude, longitude, half) {
    const list = graticuleTicks({ step, latitude, longitude, half });
    globeKit.ticks.forEach((tick, i) => {
      const entry = list[i];
      if (!entry) { tick.visible = false; return; }
      tick.position.set(...globeXYZ(entry.latitude, entry.longitude, GLOBE_RADIUS + GRATICULE_LIFT * 2));
      if (tick.element.textContent !== entry.text) tick.element.textContent = entry.text;
      tick.visible = showText && !behind(tick.position);
    });
  }
  const setCaption = () => { frameCaption.textContent = drawing === 'globe' ? [captionBase, gridStep ? `grid every ${gridStep}°` : null, 'drag to turn, scroll to zoom'].filter(Boolean).join(' · ') : captionBase; };
  // Each frame the camera is on the globe: its clipping planes, its light, the size and stand of every mark and the graticule
  // all follow where it is, so the surface just below it is never cut away and a mark has the same size at every height.
  function refreshGlobe() {
    const kit = globeKit; if (!kit || drawing !== 'globe') return;
    const distance = camera.position.length(), altitude = Math.max(distance - GLOBE_RADIUS, 1e-6), pixels = host.clientHeight || 400;
    camera.near = Math.max(altitude * 0.25, 0.0004); camera.far = distance + GLOBE_RADIUS * 3; camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    rightVector.setFromMatrixColumn(camera.matrixWorld, 0); upVector.setFromMatrixColumn(camera.matrixWorld, 1);
    // The light comes from the viewer's side, a little above and to one side, so that the part in view is always lit.
    light.position.copy(camera.position).addScaledVector(upVector, distance * 0.5).addScaledVector(rightVector, -distance * 0.3);
    const perPixel = (from) => 2 * from * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / pixels;
    for (const item of items) {
      if (!item.mesh.visible) continue;
      const size = MARK_PX * perPixel(camera.position.distanceTo(item.at));
      item.mesh.scale.setScalar(size * item.grow); item.mesh.position.copy(item.at).addScaledVector(item.normal, size * 0.5);
      item.label.position.copy(item.mesh.position); item.halo.position.copy(item.mesh.position); item.halo.scale.setScalar(size * item.haloGrow);
    }
    for (const link of links) {
      const near = perPixel(Math.min(camera.position.distanceTo(link.ends[0]), camera.position.distanceTo(link.ends[1])));
      link.line.material.dashSize = link.dashPx * near; link.line.material.gapSize = link.gapPx * near;
    }
    // A stack of Events stands up from its place toward the viewer's up, as tall in pixels as the stack is tall in the model.
    for (const item of eventItems) {
      if (!item.marker.visible) continue;
      const per = perPixel(camera.position.distanceTo(item.base)), chosen = selectedEvent === item.placed;
      tmpA.copy(item.base).normalize().addScaledVector(upVector, 0.8).normalize();
      item.marker.position.copy(item.base).addScaledVector(tmpA, item.heightPx * per); item.marker.scale.setScalar(MARK_PX * 1.25 * per * (chosen ? 1.45 : 1));
      item.label.position.copy(item.marker.position);
      const stem = item.stem.geometry.attributes.position; stem.setXYZ(1, item.marker.position.x, item.marker.position.y, item.marker.position.z); stem.needsUpdate = true;
      for (const spark of item.lights) {
        spark.position.copy(item.marker.position).addScaledVector(rightVector, Math.cos(spark.userData.angle) * 12 * per).addScaledVector(upVector, (Math.sin(spark.userData.angle) * 6 + 15) * per); spark.scale.setScalar(3 * per);
      }
      item.label.element.style.visibility = behind(item.marker.position) ? 'hidden' : 'visible';
    }
    for (const arc of arcItems) if (arc.line.visible) writeLine(arc.line, curve([arc.a.marker.position, arc.b.marker.position], 0.18));
    const here = globeAngles(camera.position.toArray()), seen = viewArc(distance, camera.fov, camera.aspect), step = graticuleStep(seen.half);
    graticule(step, here.latitude, here.longitude, seen.reach);
    if (kit.step !== step) { kit.step = step; gridStep = step; setCaption(); }
    placeTicks(step, here.latitude, here.longitude, seen.half);
  }
  // Turning and zooming keep their feel at every height: a notch of the wheel leaves 85% of the height above the surface, however
  // much that is, and a drag carries the surface under it. (Left alone, the wheel would scale the distance to the globe's centre.)
  function steerGlobe() {
    const distance = camera.position.length(), altitude = Math.max(distance - GLOBE_RADIUS, 1e-6);
    controls.zoomSpeed = Math.log((GLOBE_RADIUS + 0.85 * altitude) / distance) / Math.log(0.95);
    controls.rotateSpeed = Math.min(1, Math.max(1e-6, 0.18 * altitude / GLOBE_RADIUS));
  }
  // The controls dolly inside the wheel event itself, so what the pointer is over, and how far the camera was, are noted first.
  renderer.domElement.addEventListener('wheel', (event) => {
    if (drawing !== 'globe' || wheelAim) return;
    const rect = renderer.domElement.getBoundingClientRect(); ndc.set((event.clientX - rect.left) / rect.width * 2 - 1, -(event.clientY - rect.top) / rect.height * 2 + 1); ray.setFromCamera(ndc, camera);
    if (ray.ray.intersectSphere(groundSphere, spot)) wheelAim = { point: spot.clone().normalize(), pointer: ndc.clone(), distance: camera.position.length() };
  }, { capture: true, passive: true, signal: abort.signal });
  // Turn the camera about the globe's centre until `point` is under `pointer`. Near the horizon a small turn moves the point under the
  // pointer a long way, so a step that makes things worse is taken back and halved; the closest the camera came is kept.
  function settle(point, pointer) {
    let best = null, gain = 1;
    for (let pass = 0; pass < 10; pass += 1) {
      camera.lookAt(controls.target); camera.updateMatrixWorld(); ray.setFromCamera(pointer, camera);
      if (!ray.ray.intersectSphere(groundSphere, spot)) break;
      spot.normalize(); const angle = Math.acos(Math.max(-1, Math.min(1, spot.dot(point))));
      if (!best || angle < best.angle) best = { angle, position: camera.position.clone(), axis: new THREE.Vector3().crossVectors(spot, point) }; else gain *= 0.5;
      if (best.angle < 1e-7 || best.axis.lengthSq() < 1e-16) break;
      camera.position.copy(best.position).applyAxisAngle(tmpB.copy(best.axis).normalize(), best.angle * gain);
    }
    if (best) camera.position.copy(best.position);
  }
  // The point of the surface that was under the pointer stays there as the camera comes down or goes up. A long turn of the wheel is
  // followed in steps of a fifth of the height or less, each settled before the next, so that a fling does not lose the point.
  function aimWheel() {
    const { point, pointer, distance } = wheelAim; wheelAim = null;
    const from = Math.max(distance - GLOBE_RADIUS, 1e-6), to = Math.max(camera.position.length() - GLOBE_RADIUS, 1e-6), steps = Math.max(1, Math.ceil(Math.abs(Math.log(to / from)) / 0.2));
    camera.position.setLength(distance);
    for (let step = 1; step <= steps; step += 1) { camera.position.setLength(GLOBE_RADIUS + from * (to / from) ** (step / steps)); settle(point, pointer); }
    camera.lookAt(controls.target); dirty = true;
  }
  // Every control the globe changes is set again for either drawing, so that returning to the map leaves nothing of the globe behind.
  function configureControls() {
    const globe = drawing === 'globe';
    controls.enablePan = !globe; controls.enableZoom = true; controls.minDistance = globe ? GLOBE_RADIUS + MIN_ALTITUDE : 0; controls.maxDistance = globe ? GLOBE_RADIUS * 7 : Infinity;
    controls.zoomSpeed = 1; controls.rotateSpeed = 1; wheelAim = null; if (globe) controls.target.set(0, 0, 0); else light.position.set(30, 100, 40);
    renderer.domElement.title = globe ? 'Drag to turn the globe · scroll to zoom in to the surface' : 'Drag to turn · scroll to zoom · W A S D move, Q E down and up, arrows look around, Shift faster';
    renderer.domElement.setAttribute('aria-label', globe ? 'Space: declared locations on a globe' : 'Space: declared locations and their sequence');
  }
  function syncEarth() { for (const [key, node] of Object.entries(earthButtons)) { node.hidden = !geo; node.setAttribute('aria-pressed', String(drawing === key)); } }
  function chooseEarth(choice) {
    if (!geo) return;
    setEarth(choice); keepEarth(choice);
    if ((choice === 'globe') !== (drawing === 'globe')) showFrame(frameIndex); else syncEarth();
  }
  // Over the centre of what is shown, far enough to see all of it, or all of the globe when it spreads wide.
  function fitGlobe() {
    const chosen = items.filter((item) => (!focus || item.object.referentId === focus) && (overview || item.mesh.visible));
    const { direction, distance } = globeFraming((chosen.length ? chosen : items).map((item) => item.at.toArray()), { fov: camera.fov, aspect: camera.aspect, minAltitude: MIN_ALTITUDE });
    controls.target.set(0, 0, 0); camera.up.set(0, 1, 0); camera.position.set(...direction).multiplyScalar(distance);
    camera.near = Math.max((distance - GLOBE_RADIUS) * 0.25, 0.0004); camera.far = distance + GLOBE_RADIUS * 3; camera.updateProjectionMatrix(); controls.update(); dirty = true;
  }
  function renderJourneys() {
    journeys.replaceChildren(); journeys.hidden = !currentPeople.length;
    if (!span) return;
    const range = span.end - span.start, pct = (value) => `${Math.max(0, Math.min(100, (value - span.start) / range * 100))}%`;
    const axis = element('div', null, 'space-life-axis'); axis.append(element('span', timeText(span.start, space.timeUnit)), element('span', timeText(span.end, space.timeUnit))); journeys.append(axis);
    for (const person of currentPeople.filter((person) => !focus || person.id === focus)) {
      const row = element('div', null, 'space-life-row'), name = button(person.label, () => { focus = focus === person.id ? '' : person.id; personSelect.value = focus; renderJourneys(); update(); fit(); }, 'space-person'); name.style.setProperty('--person-color', hueFor(person.locations[0]));
      const lanes = element('div', null, 'space-life-lanes'); row.append(name, lanes);
      for (const role of [...new Set(person.locations.map((location) => location.locationRole ?? 'presence'))]) {
        const lane = element('div', null, 'space-life-lane'); lane.append(element('span', roles[role] ?? role, 'space-role'));
        const track = element('div', null, 'space-life-track'); track.setAttribute('aria-label', `${person.label}: ${roles[role] ?? role}`);
        const extent = element('i', null, 'space-life-extent');
        const lifeStart = Math.max(span.start, person.lifetime?.start ?? span.start), lifeEnd = Math.min(span.end, person.lifetime?.end ?? span.end);
        extent.style.left = pct(lifeStart); extent.style.width = `${Math.max(0, (lifeEnd - lifeStart) / range * 100)}%`; extent.title = 'Unrecorded within the modeled life'; track.append(extent);
        const cursor = element('i', null, 'space-life-cursor'); cursor.style.left = pct(t); track.append(cursor);
        for (const location of person.locations.filter((item) => (item.locationRole ?? 'presence') === role)) {
          if (!location.interval) continue;
          const bar = button(short(periodCaption(location), 32), () => { if (shown === location && !detail.hidden) { letGo(); return; } t = location.interval.start; select(location); update(); }, 'space-life-period');
          bar.style.left = pct(location.interval.start); bar.style.width = `${Math.max(0.35, (location.interval.end - location.interval.start) / range * 100)}%`; bar.style.setProperty('--person-color', hueFor(location));
          bar.title = `${location.periodLabel || `${person.label} · ${roles[role] ?? role} · ${location.placeLabel}`}\n${intervalText(location.interval, space.timeUnit)}`; bar.setAttribute('aria-label', bar.title); bar.dataset.position = location.id;
          if (location === selected) bar.classList.add('selected'); track.append(bar);
        }
        lane.append(track); lanes.append(lane);
      }
      if (person.gaps.length) { const gaps = element('details', null, 'space-gaps'); gaps.append(element('summary', `${person.gaps.length} unrecorded ${person.gaps.length === 1 ? 'period' : 'periods'}`)); for (const gap of person.gaps) gaps.append(element('p', intervalText(gap, space.timeUnit))); lanes.append(gaps); }
      journeys.append(row);
    }
  }
  function update() {
    const onGlobe = drawing === 'globe';
    for (const item of items) {
      const inFocus = !focus || !item.object.lifeLocation || item.object.referentId === focus;
      const here = presentAt(item.object, t), visible = inFocus && (overview || here), position = positionAt(item.object, t) ?? item.object.position;
      item.mesh.visible = item.label.visible = item.halo.visible = visible; if (item.spread) item.spread.visible = visible;
      item.mesh.position.copy(place(item.object, position)); item.label.position.copy(item.mesh.position); item.halo.position.copy(item.mesh.position);
      // On the globe a mark lies along the surface's normal, and the camera sets its size (see refreshGlobe).
      if (onGlobe) { item.at.copy(item.mesh.position); item.ground.copy(place(item.object, position, true)); item.normal.copy(item.ground).normalize(); item.halo.quaternion.setFromUnitVectors(Y, item.normal); }
      else item.halo.position.y += 0.03;
      const isSelected = item.object === selected;
      item.grow = isSelected ? 1.55 : item.object.lifeLocation ? 1 : 0.9; item.haloGrow = isSelected ? 2 : item.object.lifeLocation ? 1.35 : 1;
      if (!onGlobe) { item.mesh.scale.setScalar(item.grow); item.halo.scale.setScalar(item.haloGrow); }
      item.mesh.material.opacity = overview && !here && !isSelected ? 0.54 : 1;
      item.mesh.material.color.set(isSelected ? '#fff0b8' : item.hue); item.halo.material.opacity = isSelected ? 0.8 : 0.27;
      item.label.element.classList.toggle('selected', isSelected); item.label.element.style.visibility = showText && visible ? 'visible' : 'hidden';
      if (item.spread) { if (onGlobe) item.spread.quaternion.setFromUnitVectors(Y, item.normal); else item.spread.position.set(item.mesh.position.x, grid.position.y + 0.02, item.mesh.position.z); }
      if (item.drop) {
        item.drop.visible = visible && item.at.length() - item.ground.length() > 1e-4;
        const line = item.drop.geometry.attributes.position; line.setXYZ(0, item.ground.x, item.ground.y, item.ground.z); line.setXYZ(1, item.at.x, item.at.y, item.at.z); line.needsUpdate = true;
      }
      if (item.trail) item.trail.visible = inFocus && showPaths;
    }
    for (const link of links) link.line.visible = showPaths && (!focus || link.source.referentId === focus) && (overview || link.target.interval.start <= t);
    // An Event shows while it happens (or across the whole life), for the focused person when one is chosen. Across the
    // whole life its height is when it happens, earliest lowest, so a place's column reads as its chronology; at one time,
    // the few Events happening then stand just above their place.
    const current = eventItems.filter((item) => { const span2 = item.placed.interval; return !span2 || (t >= span2.start && t <= span2.end); });
    const levels = new Map(), starts = eventItems.map((item) => item.placed.interval?.start).filter(Number.isFinite);
    // Height runs over the placed Events' own dates, so a decade of Events is not squeezed into a lifetime.
    const first = Math.min(...starts), last = Math.max(...starts);
    for (const item of [...eventItems].sort((a, b) => (a.placed.interval?.start ?? 0) - (b.placed.interval?.start ?? 0))) {
      let height = 3;
      if (overview && Number.isFinite(item.placed.interval?.start) && last > first) height = 3 + 36 * (item.placed.interval.start - first) / (last - first);
      else { const level = levels.get(item.key) ?? 0; if (current.includes(item)) levels.set(item.key, level + 1); height = 3 + level * 1.7; }
      item.height = height;
      // On the globe the camera sets how far above the surface a stack stands, in pixels, so that it reads at any zoom (see refreshGlobe).
      if (onGlobe) { item.heightPx = 20 + (height - 3) * 7.5; continue; }
      item.marker.position.copy(item.base).add(new THREE.Vector3(0, height, 0)); item.label.position.copy(item.marker.position);
      const stem = item.stem.geometry.attributes.position; stem.setXYZ(1, item.marker.position.x, item.marker.position.y, item.marker.position.z); stem.needsUpdate = true; item.stem.geometry.computeBoundingSphere();
      for (const light of item.lights) light.position.copy(item.marker.position).add(new THREE.Vector3(Math.cos(light.userData.angle) * 1.5, 0.95, Math.sin(light.userData.angle) * 1.5));
    }
    if (!onGlobe) for (const arc of arcItems) {
      const from = arc.a.marker.position, to = arc.b.marker.position, lift = from.clone().add(to).multiplyScalar(0.5).add(new THREE.Vector3(0, from.distanceTo(to) * 0.35 + 2, 0));
      arc.line.geometry.setFromPoints(new THREE.QuadraticBezierCurve3(from.clone(), lift, to.clone()).getPoints(28));
    }
    for (const item of eventItems) {
      const { placed } = item, now = current.includes(item), isSelected = selectedEvent === placed;
      const theirs = !focus || placed.objects.some((object) => object.referentId === focus) || Object.values(placed.event.participants ?? {}).flat().includes(focus);
      const visible = layers.events && theirs && (overview || now || isSelected);
      item.marker.visible = item.stem.visible = visible; item.marker.material.opacity = overview && !now && !isSelected ? 0.5 : 1;
      item.marker.material.color.set(isSelected ? '#fff0b8' : '#f2efe6'); if (!onGlobe) item.marker.scale.setScalar(isSelected ? 1.45 : 1);
      for (const light of item.lights) light.visible = visible && layers.notes;
      // Names only where they can be read: the chosen Event, or the few happening now.
      item.label.visible = visible && showText && (isSelected || (!overview && current.length <= 6));
    }
    for (const arc of arcItems) arc.line.visible = layers.causal && arc.a.marker.visible && arc.b.marker.visible;
    for (const label of axisLabels) label.visible = showText;
    overviewButton.setAttribute('aria-pressed', String(overview)); overviewButton.textContent = overview ? 'Whole life' : 'At this time';
    pathsButton.setAttribute('aria-pressed', String(showPaths)); textButton.setAttribute('aria-pressed', String(showText));
    if (active) {
      playButton.textContent = playing ? '❚❚' : '▶'; playButton.disabled = !span; playButton.setAttribute('aria-pressed', String(playing)); playButton.setAttribute('aria-label', playing ? 'Pause model time' : 'Play model time');
      track.setAttribute('role', 'slider'); track.tabIndex = 0; track.setAttribute('aria-label', 'Model time'); track.setAttribute('aria-disabled', String(!span));
      if (span) { track.setAttribute('aria-valuemin', String(span.start)); track.setAttribute('aria-valuemax', String(span.end)); track.setAttribute('aria-valuenow', String(t)); track.setAttribute('aria-valuetext', timeText(t, space.timeUnit)); }
      fill.style.width = `${span ? (overview ? 100 : Math.max(0, Math.min(100, (t - span.start) / (span.end - span.start) * 100))) : 0}%`;
      clock.textContent = span ? overview ? 'Whole life' : timeText(t, space.timeUnit) : 'No spatial clock';
      document.getElementById('coarse-view').setAttribute('aria-pressed', String(overview));
    }
    const focusedPerson = currentPeople.find((person) => person.id === focus);
    if (focusedPerson) count.textContent = `${focusedPerson.label} · ${focusedPerson.locations.length} location periods`;
    else if (currentPeople.length) count.textContent = `${currentPeople.length} lives · ${space.frames[frameIndex].lifeLocations.length} location periods`;
    for (const cursor of journeys.querySelectorAll('.space-life-cursor')) cursor.style.left = `${(t - span.start) / (span.end - span.start) * 100}%`;
    for (const bar of journeys.querySelectorAll('.space-life-period')) bar.classList.toggle('selected', bar.dataset.position === selected?.id);
    dirty = true;
  }
  function describe(object) {
    const position = positionAt(object, t), frame = space.frames[frameIndex];
    const lines = [element('div', object.lifeLocation ? `${roles[object.locationRole] ?? 'Location'} · lifetime context` : authored(object) ? 'Authored scene position' : 'Declared position', 'k'), element('div', positionLabel(object), 'v')];
    if (object.interval) lines.push(element('p', intervalText(object.interval, space.timeUnit), 'space-date'));
    if (object.lifeLocation && object.fullLabel) lines.push(element('p', object.fullLabel, 'a'));
    if (object.lifeLocation) lines.push(element('p', object.locationRole === 'home_base' ? 'A home base for this period. This does not claim the person stayed here continuously.' : object.locationRole === 'workplace' ? 'A place of work for this period. This does not replace their home or imply continuous presence.' : 'A bounded location record. Time between records remains unspecified.', 'space-qualification'));
    for (const text of qualification(object).filter((text) => !['coarse_life_location', 'authored_fictional_tableau', 'sourced_representative_geographical_point', 'computed_representative_geographical_point'].includes(text))) lines.push(element('p', text, 'space-qualification'));
    const coordinate = element('details', null, 'space-coordinate-detail'); coordinate.append(element('summary', 'Coordinates and source'));
    coordinate.append(element('p', `${frame.frame ?? 'Unnamed frame'}${frame.unit ? ` · ${frame.unit}` : ''}`, 'a'));
    coordinate.append(element('p', object.axes.map((axis, i) => `${axis} ${number((position ?? object.position)[i], object.moves && !/^(latitude|longitude)$/u.test(axis) ? 2 : 6)}`).join(' · '), 'm'));
    if (!position && object.moves) coordinate.append(element('p', 'This is the initial value; its motion law is not evaluated here.', 'a'));
    if (drawing === 'globe' && geodetic(object, position ?? object.position)?.altitudeDrawn === false) coordinate.append(element('p', 'Its altitude is listed here but not drawn on the globe: its unit is not a length.', 'a'));
    const precision = object.axes.map((axis, i) => { const item = object.precision[i]; return item?.kind === 'standard_deviation' ? `${axis} ± ${number(item.value, 6)}` : item?.kind === 'interval' ? `${axis} within ${number(item.lower, 6)}–${number(item.upper, 6)}` : item?.kind === 'exact' ? `${axis} exact within its declared model` : null; }).filter(Boolean);
    coordinate.append(element('p', precision.length ? precision.join(' · ') : 'Numerical uncertainty is not specified.', 'a'));
    for (const source of object.provenance) { const paragraph = element('p', null, 'a'); if (/^https?:\/\/\S+$/u.test(source)) { const link = element('a', source); link.href = source; link.target = '_blank'; link.rel = 'noopener noreferrer'; paragraph.append(link); } else paragraph.textContent = source; coordinate.append(paragraph); }
    coordinate.append(element('p', `Records: ${object.processIds.join(', ')}`, 'a')); lines.push(coordinate);
    const related = connections.related(object), groups = [['period', 'This period: thoughts, Events and passages'], ['place', 'Broader place context'], ['person', 'Broader life context']];
    for (const [scope, title] of groups) {
      const members = related.filter((node) => node.scope === scope); if (!members.length) continue;
      const section = element('details', null, 'space-connections'); section.open = scope === 'period'; section.append(element('summary', `${title} · ${members.length}`));
      if (scope !== 'period') section.append(element('p', 'Linked to this place or person; not necessarily about the selected period.', 'a'));
      for (const node of members) { const entry = button(short(node.label, 100), () => showRecord(node, object), 'space-related'); entry.title = node.label; section.append(entry); }
      lines.push(section);
    }
    if (!related.length) lines.push(element('p', 'No declared model connections were found for this position.', 'a'));
    body.replaceChildren(...lines); detail.hidden = false; shown = object; if (active) resize();
  }
  // An Event where it happens: what it is, where and when, and what is attached to it.
  function describeEvent(placed) {
    const { event } = placed, lines = [element('div', 'Event where it happens', 'k'), element('div', event.boundary, 'v')];
    if (placed.interval) lines.push(element('p', intervalText(placed.interval, space.timeUnit), 'space-date'));
    if (event.description) lines.push(element('p', event.description, 'm'));
    const placeNode = placed.placeId ? connections.nodes.get(JSON.stringify(['referent', placed.placeId])) : null;
    lines.push(element('p', placed.via === 'place' ? `Declared to be located in ${placeNode?.label ?? placed.placeId}.` : `It moves ${placed.objects.length === 1 ? 'this declared position' : `these ${placed.objects.length} declared positions`}: ${placed.objects.map((object) => positionLabel(object)).join('; ')}.`, 'a'));
    const section = (title, members, open, action) => { if (!members.length) return; const box = element('details', null, 'space-connections'); box.open = open; box.append(element('summary', `${title} · ${members.length}`)); for (const [label, fn] of members.map(action)) { const entry = button(short(label, 100), fn, 'space-related'); entry.title = label; box.append(entry); } lines.push(box); };
    const record = (item) => { const node = connections.nodes.get(JSON.stringify(['narrative', item.node.id])); const text = node ? (node.record?.title || spatialRecordText(node.record).split(/\n/u)[0].replace(/^#+\s*/u, '') || node.label) : item.node.id; return [text, () => showRecord(node, placed)]; };
    section('Passages that tell it', placed.passages, true, record);
    section('Notes about it', placed.notes, placed.passages.length === 0, record);
    const causes = placement.causal.filter((relation) => relation.source_event_id === event.id || relation.target_event_id === event.id);
    section('Causal links', causes, true, (relation) => { const other = placement.events.find((item) => item.id === (relation.source_event_id === event.id ? relation.target_event_id : relation.source_event_id)); return [`${relation.source_event_id === event.id ? `${relation.kind} →` : `← ${relation.kind}`} ${other?.event.boundary ?? ''}`, () => other && selectEvent(other)]; });
    body.replaceChildren(...lines); detail.hidden = false; shown = placed; if (active) resize();
  }
  function selectEvent(placed, notify = true) {
    selectedEvent = placed; selected = null; if (placed.frame !== frameIndex) showFrame(placed.frame);
    describeEvent(placed); if (notify) onSelect({ kind: 'event', id: placed.id }); update();
  }
  function select(object, notify = true) {
    selected = object;
    if (!object) { detail.hidden = true; shown = null; }
    else { describe(object); if (notify) onSelect({ kind: 'process', id: object.processIds[0] }); }
    update(); if (active) resize();
  }
  // Letting go clears what is selected here and in every other representation.
  letGo = () => { if (!selected && !selectedEvent && detail.hidden) return; selectedEvent = null; select(null); onSelect(null); };
  detailsClose.addEventListener('click', letGo, { signal: abort.signal });
  // A plain click picks what is under it; a click on nothing, or on what is already open, lets it go.
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  onPlainClick(renderer.domElement, (event) => {
    const rect = renderer.domElement.getBoundingClientRect(); ndc.set((event.clientX - rect.left) / rect.width * 2 - 1, -(event.clientY - rect.top) / rect.height * 2 + 1); ray.setFromCamera(ndc, camera);
    const targets = [...items.filter((item) => item.mesh.visible).map((item) => item.mesh), ...eventItems.filter((item) => item.marker.visible).flatMap((item) => [item.marker, ...item.lights.filter((light) => light.visible)])];
    let hit = ray.intersectObjects(targets)[0];
    // A mark behind the horizon is behind the globe: the ray meets the globe first.
    if (hit && drawing === 'globe' && ray.ray.intersectSphere(groundSphere, spot) && ray.ray.origin.distanceTo(spot) < hit.distance - 1e-9) hit = undefined;
    const data2 = hit?.object.userData ?? {};
    const passage = data2.attachment ? connections.nodes.get(JSON.stringify(['narrative', data2.attachment.node.id])) : null;
    const target = data2.placed ?? passage ?? data2.object ?? null;
    if (!target || (target === shown && !detail.hidden)) { letGo(); return; }
    if (data2.placed) selectEvent(data2.placed);
    else if (passage) { selectEvent(data2.attachment.placed, false); showRecord(passage, data2.attachment.placed); }
    else { selectedEvent = null; select(data2.object); }
  }, { signal: abort.signal });
  frameSelect.addEventListener('change', () => { letGo(); showFrame(Number(frameSelect.value)); });
  personSelect.addEventListener('change', () => { focus = personSelect.value; renderJourneys(); update(); fit(); });
  function fit() {
    if (drawing === 'globe') { fitGlobe(); return; }
    const bounds = new THREE.Box3(); for (const item of items) if ((!focus || item.object.referentId === focus) && (overview || item.mesh.visible)) bounds.expandByPoint(item.mesh.position);
    if (bounds.isEmpty()) for (const item of items) bounds.expandByPoint(item.mesh.position);
    const middle = bounds.getCenter(new THREE.Vector3()), radius = Math.max(12, bounds.getSize(new THREE.Vector3()).length() / 2);
    const vertical = THREE.MathUtils.degToRad(camera.fov), horizontal = 2 * Math.atan(Math.tan(vertical / 2) * camera.aspect);
    const distance = radius / Math.sin(Math.min(vertical, horizontal) / 2) * 1.2;
    controls.target.copy(middle); camera.position.copy(middle).add(new THREE.Vector3(0.12, 1.6, 1.45).normalize().multiplyScalar(distance)); camera.near = Math.max(0.1, radius / 1000); camera.far = radius * 70; camera.updateProjectionMatrix(); controls.update(); dirty = true;
  }
  function resize() {
    fitDetail();
    const titleRect = document.querySelector('.title').getBoundingClientRect(), toolsRect = document.getElementById('tools').getBoundingClientRect();
    // Without the panel below, the map reaches down to the play bar.
    const floor = showSummary ? summary.getBoundingClientRect().top : document.getElementById('track')?.closest?.('.bar')?.getBoundingClientRect().top ?? innerHeight;
    // The map fills the window below the row of controls.
    const narrow = innerWidth <= 760, top = Math.max(titleRect.bottom, toolsRect.bottom) + 10, bottom = floor - 10;
    // The map stays wide when only controls are visible; an open inspector reserves a genuine reading column.
    const left = 12, right = !narrow && !detail.hidden ? detail.getBoundingClientRect().left - 16 : innerWidth - 12;
    const width = Math.max(120, right - left), height = Math.max(100, bottom - top);
    Object.assign(host.style, { position: 'fixed', left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px` });
    camera.aspect = width / height; camera.updateProjectionMatrix(); renderer.setSize(width, height); labels.setSize(width, height); dirty = true;
  }
  // Keep the selected label, then only labels with free screen space. All records remain available in the timeline.
  function arrangeLabels() {
    const occupied = [], width = host.clientWidth, height = host.clientHeight;
    const ordered = [...items].sort((a, b) => Number(b.object === selected) - Number(a.object === selected) || Number(b.object.lifeLocation) - Number(a.object.lifeLocation));
    for (const item of ordered) {
      const node = item.label.element;
      if (!showText || !item.mesh.visible || (drawing === 'globe' && behind(item.mesh.position))) { node.style.visibility = 'hidden'; continue; }
      const point = item.mesh.position.clone().project(camera), x = (point.x + 1) * width / 2, y = (1 - point.y) * height / 2;
      const w = Math.min(250, Math.max(70, node.textContent.length * 6.8)), rect = { x: x - w / 2, y: y - 31, w, h: 28 };
      const outside = point.z > 1 || rect.x < 0 || rect.x + w > width || rect.y < 0 || rect.y + rect.h > height;
      const collision = occupied.some((other) => rect.x < other.x + other.w + 7 && rect.x + w + 7 > other.x && rect.y < other.y + other.h + 3 && rect.y + rect.h + 3 > other.y);
      node.style.visibility = !outside && (!collision || item.object === selected) ? 'visible' : 'hidden';
      if (node.style.visibility === 'visible') occupied.push(rect);
    }
  }
  addEventListener('resize', () => { if (active) resize(); }, { signal: abort.signal });
  addEventListener('viewer-controls-change', () => { if (active) resize(); }, { signal: abort.signal });
  let last = performance.now();
  function animate(now = performance.now()) {
    frameId = null; if (!alive || !active) return;
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    if (playing && span) { t = Math.min(span.end, t + dt * (span.end - span.start) / 45); if (t >= span.end) playing = false; update(); }
    if (walker.step(dt)) dirty = true;
    if (drawing === 'globe') steerGlobe();
    const changed = controls.update();
    if (drawing === 'globe' && wheelAim) aimWheel();
    if (!document.hidden && (dirty || changed)) { if (drawing === 'globe') refreshGlobe(); renderer.render(scene, camera); labels.render(scene, camera); arrangeLabels(); dirty = false; }
    frameId = requestAnimationFrame(animate);
  }
  showFrame(Math.max(0, space.frames.findIndex((frame) => frame.lifeLocations.length)), false);
  return {
    recenter: fit,
    coarse() { playing = false; focus = ''; personSelect.value = ''; const index = space.frames.findIndex((frame) => frame.lifeLocations.length); if (index >= 0 && index !== frameIndex) showFrame(index); overview = true; renderJourneys(); update(); resize(); fit(); },
    activate(_view, state) {
      active = true; controls.enabled = true;
      const savedFrame = state.space?.frameKey ? space.frames.findIndex((frame) => spaceFrameIdentity(frame) === state.space.frameKey) : state.space?.frame;
      if (state.space) {
        const choice = EARTHS.has(state.space.earth) ? state.space.earth : null, changed = Boolean(choice) && choice !== earthChoice;
        if (choice) { setEarth(choice); if (addressParam() !== choice) keepEarth(choice); }
        if (Number.isInteger(savedFrame) && space.frames[savedFrame] && savedFrame !== frameIndex) showFrame(savedFrame); else if (changed) showFrame(frameIndex);
        t = state.space.time ?? t; focus = state.space.focus ?? focus; overview = state.space.overview ?? overview; personSelect.value = focus; }
      if (state.time?.mode === 'story' && Number.isFinite(state.time.now)) { t = viewerToSpaceTime(state.time.now, space.timeUnit); if (!state.space) overview = Boolean(state.time.atEnd); }
      const restored = resolveSpaceSelection(space.frames, connections, state.selection, frameIndex);
      if (selectedEvent && !(state.selection?.kind === 'event' && state.selection.id === selectedEvent.id)) selectedEvent = null;
      if (restored.frame !== frameIndex) showFrame(restored.frame);
      if (restored.object) selected = restored.object;
      if (restored.node && !['process', 'referent'].includes(state.selection.kind)) showRecord(restored.node, restored.object);
      else if (restored.object) select(restored.object, false);
      // A selection let go elsewhere, or one Space cannot show, leaves nothing open here.
      else { selectedEvent = null; select(null, false); }
      renderJourneys(); update(); resize(); fit(); if (savedFrame === frameIndex && (state.spaceCamera?.drawing ?? 'map') === drawing) restoreCamera(camera, controls, state.spaceCamera); last = performance.now(); if (frameId === null) animate();
    },
    deactivate() { active = false; controls.enabled = false; playing = false; wheelAim = null; walker.stop(); cancelAnimationFrame(frameId); frameId = null; },
    // Whole-life is a spatial presentation, not the temporal renderer's instruction to jump to its window end.
    getState() { return { space: { frame: frameIndex, frameKey: spaceFrameIdentity(space.frames?.[frameIndex]), time: t, focus, overview, earth: camera.userData?.earth ?? null }, time: { mode: 'story', now: spaceToViewerTime(t, space.timeUnit), atEnd: false }, spaceCamera: { ...cameraState(camera, controls), drawing: camera.userData?.drawing ?? 'map' } }; },
    destroy() { alive = false; active = false; abort.abort(); cancelAnimationFrame(frameId); clear(); controls.dispose(); renderer.dispose(); sphere.dispose(); disc.dispose(); ring.dispose(); octa.dispose(); globeGeometry?.dispose(); summary.remove(); },
  };
}
