// The common 3D view uses the native graph, independent of trajectories, story,
// clock, or subject matter. Spatial coordinates are presentation only.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { cameraState, restoreCamera } from './live-viewer.js';
import { plottableScalar } from './scalar-trajectories.js';
import { graphHeading, graphName, scaleAnchors, graphRole, recordsOfType, graphExamples, directConnections, neighborhoodLayout, positionLabels } from './graph-guide.js';
import { snapshotGraph } from './snapshot-index.js';
import { overviewModelGraph, layoutStructured, isContainment, graphRecordText, modelGraphId } from './model-graph.js';
import { formatModelInterval } from './structure-model.js';
import { mountPassageTrace, renderReaderBlocks } from './reader-markdown.js';
import { createWalker } from './walk-controls.js';
import { onPlainClick } from './pointer-click.js';

const COLORS = { event: '#81b8fb', process: '#6edac0', referent: '#f2a4c6', concept: '#b7a5fb',
  thought: '#70ddf2', passage: '#ffcb82', author_record: '#f0d496',
  normalized_cut: '#e5bd7b', normalized_cut_answer: '#c39c68', physical_cut: '#db9d78', narrative: '#fff3dc',
  event_relation: '#858e9e', decomposition: '#9db9c2', dependency: '#a9afbb', model: '#f2f1ec' };
const words = (value) => String(value).replace(/_/g, ' ');
const element = (tag, text, className) => {
  const node = document.createElement(tag); if (text != null) node.textContent = String(text);
  if (className) node.className = className; return node;
};
const colorOf = (node) => node.unresolved ? '#ff6a7c' : COLORS[graphRole(node)] ?? '#aaa5ca';

// Label a few accessible entry points. Project only these pins, then position
// their buttons in the margins without measuring the DOM on every frame.
function graphLabels(host, follow) {
  const layer = element('div', null, 'graph-pins'); host.append(layer);
  let width = 0, height = 0, items = [];
  const pin = new THREE.Vector3();
  return {
    setSize(w, h) { width = w; height = h; },
    setNodes(nodes, positions, incident, center) {
      layer.replaceChildren();
      const relations = new Map();
      for (const edge of incident.get(center?.id) ?? []) {
        const outgoing = edge.source === center.id, other = outgoing ? edge.target : edge.source;
        if (!relations.has(other)) relations.set(other, new Set());
        relations.get(other).add(`${outgoing ? '→' : '←'} ${words(edge.relation || edge.kind)}`);
      }
      items = nodes.map((node) => {
        const label = element('button', null, 'graph-label'); label.type = 'button';
        const lead = element('i', null, 'graph-lead');
        const degree = incident.get(node.id)?.length ?? 0;
        const title = graphName(node), rel = [...(relations.get(node.id) ?? [])].join(' · ');
        label.title = [rel, title, node.nativeId].filter(Boolean).join('\n');
        const caption = rel || `${degree.toLocaleString()} ${degree === 1 ? 'link' : 'links'}`;
        label.append(element('small', `${words(graphRole(node))} · ${caption}`), element('span', title));
        label.addEventListener('click', () => follow(node.id));
        for (const target of [lead, label]) target.style.setProperty('--pin', colorOf(node));
        layer.append(lead, label);
        return { label, lead, point: positions.get(node.id) };
      });
      if (center) {
        const mark = element('span', 'Selected record', 'graph-center');
        mark.title = graphHeading(center); layer.append(mark);
        items.push({ mark, point: positions.get(center.id) });
      }
    },
    render(camera) {
      const pins = [];
      for (const item of items) {
        const { point, mark } = item;
        if (!point) continue;
        pin.set(point.x, point.y, point.z).project(camera);
        const x = (1 + pin.x) * width / 2, y = (1 - pin.y) * height / 2, z = pin.z;
        if (mark) {
          mark.hidden = Math.abs(z) > 1 || Math.abs(pin.x) > 1 || Math.abs(pin.y) > 1;
          mark.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`;
        } else pins.push({ item, x, y, z });
      }
      const placed = positionLabels(pins, width, height);
      const visible = new Set(placed.map(({ pin }) => pin.item));
      for (const { item } of pins) item.label.hidden = item.lead.hidden = !visible.has(item);
      for (const { pin: { item: { label, lead }, x: px, y: py }, x, y, width: w, length, angle } of placed) {
        label.style.width = `${w}px`;
        label.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`;
        lead.style.width = `${length}px`;
        lead.style.transform = `translate(${px}px, ${py}px) rotate(${angle}rad)`;
      }
    },
  };
}

export function showGraph(data, { host, tools, detail, reader, surface, onSelect = () => {}, onChart }) {
  if (!data.inspection?.model) throw new Error('This snapshot lacks native graph records. Reopen it from the current MCP.');
  // The overview draws a Cut's answers within the Cut and the Cut within its Event, and a relation record as its link;
  // every record is one choice away. Each has its own layout, made when first shown.
  const graphs = { all: snapshotGraph(data.inspection) }; graphs.overview = overviewModelGraph(graphs.all);
  const layouts = new Map(), heldBy = new Map();
  for (const node of graphs.overview.nodes) for (const held of node.holds ?? []) heldBy.set(held.id, node.id);
  let mode = 'overview', graph = null, positions = null, nodeById = null, incident = null;
  let lastSet = null;
  const trail = [];
  let linkState = null;
  function useGraph(next) {
    lastSet = null; trail.length = 0;
    mode = next; graph = graphs[next];
    nodeById = new Map(graph.nodes.map((node) => [node.id, node]));
    incident = new Map(graph.nodes.map((node) => [node.id, []]));
    for (const edge of graph.edges) {
      incident.get(edge.source)?.push(edge);
      if (edge.source !== edge.target) incident.get(edge.target)?.push(edge);
    }
  }
  useGraph('overview');
  // Fail before attaching controls or styles if this browser cannot create 3D.
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  const css = element('link'); css.rel = 'stylesheet'; css.href = 'graph-view.css'; document.head.append(css);
  const body = detail.querySelector('.details-body');
  const abort = new AbortController(); let active = false, alive = true, frameId = null;
  let selected = null, neighborsOnly = false, visibleNodes = [], visibleEdges = [], showEdges = true, rotating = false;
  let mesh = null, lines = null, otherLines = null, selectedLines = null, dirty = true;
  let visibleIds = new Set(), examples = [];
  const button = (label, action, parent = tools) => { const node = element('button', label, 'tool'); node.type = 'button'; node.addEventListener('click', action); parent.append(node); return node; };
  const spinButton = button('Rotate', () => { rotating = !rotating; controls.autoRotate = rotating; spinButton.setAttribute('aria-pressed', String(rotating)); });
  spinButton.setAttribute('aria-pressed', 'false');
  const edgesButton = button('Links', () => { showEdges = !showEdges; edgesButton.setAttribute('aria-pressed', String(showEdges)); refresh(); });
  edgesButton.setAttribute('aria-pressed', 'true');
  const everyButton = button('Every record', () => showRecords(mode === 'overview' ? 'all' : 'overview'));
  everyButton.setAttribute('aria-pressed', 'false');
  everyButton.title = 'Show each Cut answer, Cut and relation record as its own record. The overview draws them within the Cut, the Event and the link they belong to.';
  const filter = element('select', null, 'graph-control graph-filter'); filter.setAttribute('aria-label', 'Record type');
  let kinds = [], filters = [];
  function fillFilter() {
    const totals = new Map(), roles = new Set();
    function add(key) { totals.set(key, (totals.get(key) ?? 0) + 1); }
    for (const node of graph.nodes) {
      const role = graphRole(node); roles.add(role);
      add(node.kind); if (role !== node.kind) add(role);
    }
    kinds = [...roles].sort(); filters = [...totals.keys()].sort();
    const chosen = filter.value;
    const all = element('option', 'All record types'); all.value = ''; filter.replaceChildren(all);
    for (const kind of filters) {
      const option = element('option', `${words(kind)} (${totals.get(kind).toLocaleString()})`);
      option.value = kind; filter.append(option);
    }
    filter.value = filters.includes(chosen) ? chosen : '';
  }
  fillFilter();
  tools.append(filter); filter.addEventListener('change', () => {
    if (selected && !recordsOfType(nodeById.get(selected), filter.value)) deselect();
    else { neighborsOnly = false; refresh(); }
    fit();
  });
  const neighborButton = button('Neighbors only', () => { if (!selected) return; neighborsOnly = !neighborsOnly; if (neighborsOnly) filter.value = ''; refresh(); fit(); });
  neighborButton.disabled = true; neighborButton.setAttribute('aria-pressed', 'false');
  button('Show all', () => { filter.value = ''; deselect(); fit(); });
  // Finding a record is the viewer's search field, shared by every view.

  const summary = element('aside', null, 'graph-summary'); summary.id = 'graph-summary'; summary.setAttribute('aria-label', 'Graph overview');
  summary.dataset.modelHash = data.modelHash ?? ''; summary.dataset.graphHash = data.headGraphHash ?? '';
  const count = element('strong'), hint = element('span', 'Select a name to follow its links. Drag to turn · scroll to zoom.');
  const key = element('div', null, 'graph-key');
  function fillKey() {
    key.replaceChildren();
    const visible = new Set(visibleNodes.map(graphRole));
    for (const kind of kinds) {
      if (!visible.has(kind)) continue;
      const item = element('span'), dot = element('i'); dot.style.background = COLORS[kind] ?? '#aaa5ca';
      item.append(dot, document.createTextNode(words(kind))); key.append(item);
    }
  }
  summary.append(count, hint, key); surface.append(summary);
  const empty = element('p', '', 'graph-empty'); empty.hidden = true; surface.append(empty);
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); host.append(renderer.domElement);
  renderer.domElement.setAttribute('aria-label', '3D Meaning Model graph');
  const labels = graphLabels(host, (id) => follow(id));
  const scene = new THREE.Scene(); scene.background = new THREE.Color('#050608');
  const camera = new THREE.PerspectiveCamera(42, 1, .1, 20000);
  const controls = new OrbitControls(camera, renderer.domElement); controls.enableDamping = true; controls.autoRotateSpeed = .25;
  controls.addEventListener('change', () => { dirty = true; });
  // Walking stops the turning, as taking the wheel does.
  const walker = createWalker({ camera, controls, isActive: () => active, signal: abort.signal, onStart: () => { rotating = false; controls.autoRotate = false; spinButton.setAttribute('aria-pressed', 'false'); } });
  let lastFrame = 0;
  const group = new THREE.Group(); scene.add(group);
  const geometry = new THREE.IcosahedronGeometry(1, graphs.all.nodes.length > 4000 ? 0 : 1), material = new THREE.MeshBasicMaterial({ color: '#ffffff' });
  const matrix = new THREE.Matrix4(), scale = new THREE.Vector3(), quaternion = new THREE.Quaternion();
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  const point = (id) => { const p = positions.get(id) ?? { x: 0, y: 0, z: 0 }; return new THREE.Vector3(p.x, p.y, p.z); };
  // A click on a record selects it where it is; a click on nothing, or on the selected record again, lets it go.
  // Neither moves the camera, so a stray click costs nothing.
  onPlainClick(renderer.domElement, (event) => {
    const rect = renderer.domElement.getBoundingClientRect();
    ndc.set((event.clientX - rect.left) / rect.width * 2 - 1, -(event.clientY - rect.top) / rect.height * 2 + 1); ray.setFromCamera(ndc, camera);
    const hit = mesh && ray.intersectObject(mesh)[0], id = hit?.instanceId != null ? visibleNodes[hit.instanceId].id : null;
    if (id && id !== selected) {
      if (neighborsOnly) follow(id);
      else { trail.length = 0; select(id, true, false); }
    } else if (selected) {
      const local = neighborsOnly; deselect(); if (local) fit();
    }
  }, { signal: abort.signal });
  function disposeLines(object) { if (object) { group.remove(object); object.geometry.dispose(); object.material.dispose(); } }
  function edgeLines(edges, tint, opacity, arrows = true) {
    // All ordinary links use one segment. On dense graphs draw arrowheads
    // on selection, where their direction can actually be read.
    const segments = arrows ? 3 : 1;
    const loops = edges.reduce((total, edge) => total + Number(edge.source === edge.target), 0);
    const coords = new Float32Array(((edges.length - loops) * segments + loops * 18) * 6);
    let at = 0;
    function segment(a, b) {
      coords[at++] = a.x; coords[at++] = a.y; coords[at++] = a.z;
      coords[at++] = b.x; coords[at++] = b.y; coords[at++] = b.z;
    }
    const direction = new THREE.Vector3(), side = new THREE.Vector3(), wing = new THREE.Vector3();
    const tip = new THREE.Vector3(), back = new THREE.Vector3(), normal = neighborsOnly ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(.18, .82, .62).normalize();
    const right = new THREE.Vector3(1, 0, 0);
    const arrowSize = neighborsOnly && edges.length < 150 ? 1.8 : 1;
    for (const edge of edges) {
      const a = positions.get(edge.source), b = positions.get(edge.target);
      if (!a || !b) continue;
      if (edge.source === edge.target) {
        let previous = a;
        for (let i = 1; i <= 18; i++) {
          const angle = i / 18 * Math.PI * 2;
          const next = { x: a.x + Math.sin(angle) * 3, y: a.y + 3 - Math.cos(angle) * 3, z: a.z };
          segment(previous, next); previous = next;
        }
        continue;
      }
      segment(a, b); if (!arrows) continue;
      direction.subVectors(b, a);
      const length = direction.length(); if (length < .001) continue;
      direction.divideScalar(length);
      side.crossVectors(direction, Math.abs(direction.dot(normal)) < .95 ? normal : right).normalize().multiplyScalar(.65 * arrowSize);
      tip.copy(a).lerp(b, .76); back.copy(tip).addScaledVector(direction, -Math.min(1.4 * arrowSize, length * .15));
      segment(tip, wing.copy(back).add(side)); segment(tip, wing.copy(back).sub(side));
    }
    const buffer = new THREE.BufferGeometry(); buffer.setAttribute('position', new THREE.BufferAttribute(coords.subarray(0, at), 3));
    const result = new THREE.LineSegments(buffer, new THREE.LineBasicMaterial({ color: tint, transparent: true, opacity, depthWrite: false }));
    group.add(result); return result;
  }

  function refresh() {
    dirty = true;
    document.body.classList.toggle('graph-selection', !detail.hidden);
    const connected = incident.get(selected) ?? [];
    const others = new Set(connected.map((edge) => edge.source === selected ? edge.target : edge.source));
    others.delete(selected);
    const local = neighborsOnly && selected;
    const set = JSON.stringify([mode, filter.value, local || null]);
    // Selection in the overview changes colours and the highlighted lines.
    // The full geometry is unchanged until the visible set changes.
    if (set !== lastSet) {
      lastSet = set;
      if (local) {
        visibleNodes = [nodeById.get(selected), ...Array.from(others, (id) => nodeById.get(id))].filter(Boolean);
      } else visibleNodes = filter.value ? graph.nodes.filter((node) => recordsOfType(node, filter.value)) : graph.nodes;
      if (!local && !layouts.has(mode)) layouts.set(mode, layoutStructured(graph));
      positions = local ? neighborhoodLayout(selected, visibleNodes) : layouts.get(mode);
      visibleIds = new Set(visibleNodes.map((node) => node.id));
      visibleEdges = visibleNodes === graph.nodes ? graph.edges : graph.edges.filter((edge) => visibleIds.has(edge.source) && visibleIds.has(edge.target));
      examples = graphExamples(visibleNodes, incident); fillKey();
      if (mesh) { group.remove(mesh); mesh.dispose(); }
      mesh = new THREE.InstancedMesh(geometry, material, visibleNodes.length); mesh.frustumCulled = false; group.add(mesh);
      disposeLines(lines); disposeLines(otherLines);
      const tree = [], links = [];
      for (const edge of visibleEdges) (isContainment(edge) ? tree : links).push(edge);
      const arrows = visibleEdges.length < 2500;
      lines = edgeLines(tree, '#87c8ee', .3, arrows);
      otherLines = edgeLines(links, '#9caecc', .08, arrows);
    }
    const size = visibleNodes.length > 30000 ? .29 : visibleNodes.length > 5000 ? .54 : visibleNodes.length > 1200 ? .85 : 1.15;
    const color = new THREE.Color(), p = new THREE.Vector3();
    for (const [i, node] of visibleNodes.entries()) {
      const focus = node.id === selected, direct = others.has(node.id);
      scale.setScalar(focus ? 2.4 : direct && visibleNodes.length < 150 ? 1.6 : size);
      matrix.compose(p.copy(positions.get(node.id)), quaternion, scale); mesh.setMatrixAt(i, matrix);
      color.set(focus ? '#fff0b8' : colorOf(node)); if (selected && !focus && !direct) color.multiplyScalar(.16);
      mesh.setColorAt(i, color);
    }
    mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    lines.visible = otherLines.visible = showEdges;
    const dense = visibleEdges.length > 10000;
    const close = local && visibleEdges.length < 600;
    lines.material.opacity = close ? .45 : selected ? .07 : dense ? .19 : .38;
    otherLines.material.opacity = close ? .20 : selected ? .022 : dense ? .037 : .12;
    disposeLines(selectedLines);
    const highlight = connected.filter((edge) => visibleIds.has(edge.source) && visibleIds.has(edge.target));
    selectedLines = selected && showEdges ? edgeLines(highlight, '#ffdc9d', highlight.length > 200 ? .32 : .79) : null;
    const neighbors = Array.from(others, (id) => visibleIds.has(id) && nodeById.get(id)).filter(Boolean);
    labels.setNodes(selected ? graphExamples(neighbors, incident) : examples, positions, incident, nodeById.get(selected));
    hint.textContent = selected ? '→ from the selection · ← to the selection' : 'Select a name to follow its links. Drag to turn · scroll to zoom.';
    const records = visibleNodes.length.toLocaleString(), edges = showEdges ? visibleEdges.length.toLocaleString() : '0';
    count.textContent = `${records} records · ${edges} links${mode === 'overview' ? ` · ${graphs.all.nodes.length.toLocaleString()} records in full` : ''}`;
    count.title = 'Position shows graph structure. Distance and angle have no measured meaning.';
    everyButton.setAttribute('aria-pressed', String(mode === 'all'));
    Object.assign(summary.dataset, { nodes: String(graph.nodes.length), edges: String(graph.edges.length), visibleNodes: String(visibleNodes.length), visibleEdges: String(showEdges ? visibleEdges.length : 0) });
    neighborButton.disabled = !selected; neighborButton.setAttribute('aria-pressed', String(neighborsOnly));
    empty.hidden = visibleNodes.length !== 0; empty.textContent = graph.nodes.length ? 'No records match this filter. Choose Show all.' : 'This model has no graph records yet.';
    resize();
  }
  function fit(ids = visibleNodes.map((node) => node.id)) {
    const bounds = new THREE.Box3(); for (const id of ids) bounds.expandByPoint(point(id));
    if (bounds.isEmpty()) bounds.set(new THREE.Vector3(-10, -10, -10), new THREE.Vector3(10, 10, 10));
    // From above and to one side, so the disc of containment trees reads as sectors rather than edge-on.
    const center = bounds.getCenter(new THREE.Vector3()), direction = neighborsOnly ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(.18, .82, .62).normalize();
    const right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), direction).normalize(), up = new THREE.Vector3().crossVectors(direction, right);
    const vertical = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)), horizontal = vertical * camera.aspect;
    let distance = 30;
    for (const id of ids) {
      const offset = point(id).sub(center);
      distance = Math.max(distance, offset.dot(direction) + Math.max((Math.abs(offset.dot(right)) + 5) / horizontal, (Math.abs(offset.dot(up)) + 5) / vertical) * (camera.aspect < 1.17 ? 1.32 : 1.08));
    }
    controls.target.copy(center); camera.position.copy(center).addScaledVector(direction, distance);
    camera.near = Math.max(.1, distance / 10000); camera.far = Math.max(20000, distance * 5); camera.updateProjectionMatrix(); controls.update();
  }
  function recenterView() {
    const damping = controls.enableDamping, rotating = controls.autoRotate;
    controls.enableDamping = false; controls.autoRotate = false; controls.update();
    fit(); controls.enableDamping = damping; controls.autoRotate = rotating; dirty = true;
  }
  // Following a labelled record, a passage or a link opens its complete
  // neighborhood. A plain click on the overview still keeps the camera.
  function follow(id) {
    if (!nodeById.has(id)) return;
    if (selected && selected !== id) {
      trail.push({ id: selected, local: neighborsOnly, filter: filter.value, links: linkState?.(), top: detail.scrollTop });
      if (trail.length > 50) trail.shift();
    }
    filter.value = ''; neighborsOnly = true; select(id);
  }

  function showConnections(id, saved) {
    linkState = null;
    const links = directConnections(id, incident, nodeById);
    if (!links.length) { body.append(element('p', 'No connections in this view.', 'a')); return; }
    const connections = element('details', null, 'graph-links'); connections.open = true;
    connections.append(element('summary', `Connections (${links.length.toLocaleString()})`));
    const totals = new Map(), filters = element('div', null, 'graph-refine');
    for (const { type } of links) totals.set(type, (totals.get(type) ?? 0) + 1);
    const types = element('select', null, 'graph-control'); types.setAttribute('aria-label', 'Connected record type');
    const all = element('option', 'All connections'); all.value = ''; types.append(all);
    for (const [type, n] of [...totals].sort(([a], [b]) => a.localeCompare(b))) {
      const option = element('option', `${words(type)} (${n.toLocaleString()})`); option.value = type; types.append(option);
    }
    const find = element('input', null, 'graph-control'); find.type = 'search'; find.placeholder = 'Filter links';
    find.setAttribute('aria-label', 'Filter links by name, type or relationship');
    if (totals.size > 1) filters.append(types);
    if (links.length > 8) filters.append(find);
    if (filters.children.length) connections.append(filters);
    const list = element('div'), status = element('small', '', 'graph-results'); status.setAttribute('role', 'status');
    connections.append(status, list); body.append(connections);
    const step = 18;
    let offset, matches;
    const more = button('Show more', () => next(), connections);
    function next(limit = step) {
      // Rebuild previously opened pages in one pass on Back.
      const end = offset + limit;
      for (const { edge, other, outgoing, type } of matches.slice(offset, end)) {
        const choice = element('button', null, 'graph-neighbor'); choice.type = 'button'; choice.disabled = !other;
        const direction = edge.source === edge.target ? '↺ self' : outgoing ? '→ outgoing' : '← incoming';
        choice.append(element('small', `${words(type)} · ${direction} · ${words(edge.relation || edge.kind)}${edge.declared?.length > 1 ? ` · ${edge.declared.length} declared links` : ''}`),
          element('span', other ? graphName(other) : 'Unresolved reference'));
        if (other) { choice.title = other.nativeId; choice.style.setProperty('--pin', colorOf(other)); choice.addEventListener('click', () => follow(other.id)); }
        const evidence = element('details', null, 'graph-evidence'); evidence.append(element('summary', 'Link details'));
        evidence.addEventListener('toggle', () => {
          if (!evidence.open || evidence.querySelector('pre')) return;
          evidence.append(element('p', words(edge.kind), 'm'));
          if (edge.path) evidence.append(element('small', `Native path: ${edge.path}`));
          if (edge.sourcePath) evidence.append(element('p', `Source anchor: ${edge.sourcePath}`, 'm'));
          if (edge.targetPath) evidence.append(element('p', `Target anchor: ${edge.targetPath}`, 'm'));
          evidence.append(element('pre', JSON.stringify(edge.declared ? edge.declared.map((item) => item.record) : edge.record, null, 2)));
        });
        list.append(choice, evidence);
      }
      offset = Math.min(matches.length, end);
      more.hidden = offset === matches.length;
      more.textContent = `Show ${Math.min(step, matches.length - offset)} more`;
      status.textContent = matches.length ? `Showing ${offset.toLocaleString()} of ${matches.length.toLocaleString()}` : 'No matching links';
      status.hidden = offset > 0 && offset === links.length;
    }
    function reset(limit) {
      const query = String(find.value ?? '').trim().toLowerCase();
      matches = links.filter(({ edge, other, type }) => (!types.value || types.value === type)
        && (!query || [type, other && graphName(other), other?.label, other?.nativeId, edge.relation, edge.kind].some((value) => words(value ?? '').toLowerCase().includes(query))));
      offset = 0; list.replaceChildren(); next(limit);
    }
    types.addEventListener('change', () => reset()); find.addEventListener('input', () => reset());
    if (saved) {
      types.value = saved.type; find.value = saved.query;
      connections.open = saved.open;
    }
    reset(saved?.count);
    linkState = () => ({ query: find.value, type: types.value, count: offset, open: connections.open });
  }

  function select(id, notify = true, frame = true, restore = null) {
    const node = nodeById.get(id); if (!node) return; selected = id; rotating = false; controls.autoRotate = false; spinButton.setAttribute('aria-pressed', 'false');
    if (notify) onSelect({ kind: node.kind, id: node.nativeId });
    body.replaceChildren();
    if (trail.length) {
      const previous = nodeById.get(trail.at(-1).id);
      const back = button(`← Back to ${graphName(previous)}`, () => {
        const last = trail.pop(); neighborsOnly = last.local; filter.value = last.filter; select(last.id, true, true, last);
      }, body);
      back.className = 'graph-back'; back.title = graphHeading(previous);
    }
    const role = graphRole(node), subtype = role === 'thought' ? node.record.node_type.split('.')[1] : '';
    const kind = element('div', [words(role), subtype && words(subtype)].filter(Boolean).join(' · '), 'k');
    kind.style.color = colorOf(node);
    body.append(kind);
    // Boundaries are often entire paragraphs. Keep them available without
    // pushing the connections off a small screen.
    const heading = graphHeading(node);
    if (heading.length > 146) {
      const title = element('details', null, 'graph-long-title');
      const toggle = element('summary', graphName(node));
      title.append(toggle, element('p', heading, 'graph-text'));
      title.addEventListener('toggle', () => { toggle.textContent = title.open ? 'Full description' : graphName(node); });
      body.append(title);
    } else body.append(element('div', heading, 'v'));
    if (heading !== node.nativeId) body.append(element('div', node.nativeId, 'a'));
    if (node.unresolved) body.append(element('p', node.reason ?? 'This reference has no record in the supplied snapshot. Its missing content is not inferred.'));
    if (node.withdrawn) body.append(element('p', 'Withdrawn record · retained as part of the model history.', 'm'));
    if (node.interval) body.append(element('p', formatModelInterval(node.interval, node.timeUnit), 'm'));
    if (node.contexts?.length) body.append(element('p', `Declared contexts: ${node.contexts.map((context) => typeof context === 'string' ? context : `${words(context.kind)} · ${context.event_id ?? context.eventId ?? context.root ?? ''}`).join('; ')}`, 'm'));
    const raw = node.record ?? {};
    if (node.kind === 'normalized_cut_answer') {
      const cut = nodeById.get(JSON.stringify(['normalized_cut', node.cutId]));
      body.append(element('p', `Local answer weight: ${raw.weight ?? 'not declared'} · ${cut?.record?.unit ?? 'unit not declared'}`, 'm'));
      if (cut) body.append(element('p', `Within ${cut.label}`, 'm'));
    }
    if (node.kind === 'narrative' && raw.text) {
      const text = graphRecordText(raw);
      const prose = element('div', text, 'graph-text'); body.append(prose);
      if (text.length > 480) {
        const expand = button('Read more', () => {
          const open = expand.getAttribute('aria-expanded') !== 'true';
          prose.classList.toggle('condensed', !open); expand.textContent = open ? 'Show less' : 'Read more';
          expand.setAttribute('aria-expanded', String(open));
        }, body);
        expand.setAttribute('aria-expanded', 'false'); prose.classList.add('condensed');
      }
    }
    if (raw.description && raw.description !== heading) body.append(element('p', raw.description, 'm'));
    if (node.kind === 'process') {
      if (raw.unit) body.append(element('p', `Unit · ${raw.unit}`, 'm'));
      const anchors = scaleAnchors(raw.scale);
      if (anchors.length) {
        const scale = element('details', null, 'graph-scale'), list = element('dl');
        for (const { at, text } of anchors) list.append(element('dt', at), element('dd', text));
        scale.append(element('summary', 'What the values mean'), list); body.append(scale);
      }
      if (onChart && data.typedScalarSeries?.some((series) => series.processId === node.nativeId && plottableScalar(series))) {
        button('Open in Chart', onChart, body);
      }
    }
    if (node.kind === 'concept' && raw.definition) body.append(element('p', raw.definition, 'm'));
    if (raw.question && raw.question !== node.label) body.append(element('p', raw.question, 'm'));
    if (raw.conditioning) body.append(element('p', `Conditional on ${raw.conditioning.cut_id} → ${raw.conditioning.answer_key}. These weights apply within that answer.`, 'm'));
    if (Array.isArray(raw.answers)) {
      body.append(element('p', `Local answer weights · ${raw.unit ?? 'unit not declared'}`, 'a'));
      for (const answer of raw.answers) body.append(element('p', `${answer.key}: ${answer.weight ?? 'not declared'}`, 'm'));
    }
    const held = (node.holds ?? []).filter((item) => item.kind === 'normalized_cut');
    if (held.length) {
      const cuts = element('details'); cuts.open = held.length <= 3; cuts.append(element('summary', `Cuts on this ${words(node.kind)} (${held.length})`));
      for (const cut of held) {
        cuts.append(element('p', cut.label, 'm'), element('p', `${(cut.record?.answers ?? []).map((answer) => `${words(answer.key)} ${answer.weight ?? 'not declared'}`).join(' · ')} · ${cut.record?.unit ?? 'unit not declared'}${cut.record?.conditioning ? ` · within ${cut.record.conditioning.cut_id} → ${words(cut.record.conditioning.answer_key)}` : ''}`, 'a'));
      }
      body.append(cuts);
    }
    if (node.kind === 'narrative' && passages.has(node.nativeId)) button('Read this passage', () => read(node.nativeId), body);
    showConnections(id, restore?.links);
    const definition = element('details'); definition.append(element('summary', 'Full native record'));
    definition.addEventListener('toggle', () => {
      if (definition.open && !definition.querySelector('pre')) definition.append(element('pre', JSON.stringify(raw, null, 2)));
    });
    body.append(definition);
    detail.hidden = false; refresh();
    detail.scrollTop = restore?.top ?? 0;
    if (frame) fit();
  }
  function deselect() { trail.length = 0; linkState = null; body.replaceChildren(); detail.hidden = true; selected = null; onSelect(null); neighborsOnly = false; refresh(); }
  function showRecords(next, keep = true) {
    if (next === mode) return;
    const was = selected ? nodeById.get(selected) : null; useGraph(next); fillFilter(); neighborsOnly = false;
    const again = !was ? null : nodeById.has(was.id) ? was.id : next === 'overview' ? heldBy.get(was.id) ?? null : null;
    if (keep && again) select(again, false); else if (keep) { deselect(); fit(); }
  }
  function closeRecord() { const local = neighborsOnly; deselect(); if (local) fit(); }
  detail.querySelector('.close').addEventListener('click', closeRecord);

  const readerElement = (id) => reader.querySelector(`#graph-${id}`), readerBody = readerElement('reader-body');
  const storyUnits = (data.story?.units ?? []).filter((unit) => unit.text?.trim()), articles = new Map();
  const passages = new Set(storyUnits.map((unit) => unit.id));
  readerBody.replaceChildren();
  function showReader(open) {
    reader.hidden = !open;
    try {
      const url = new URL(globalThis.location.href);
      if (open) url.searchParams.set('read', 'full'); else url.searchParams.delete('read');
      globalThis.history.replaceState(globalThis.history.state, '', url);
    } catch { /* The reader also works without a writable address. */ }
  }
  function read(id) {
    if (!articles.size) {
      renderReaderBlocks(readerBody, storyUnits, { title: data.title });
      for (const block of readerBody.children) if (!articles.has(block.dataset.nodeId)) articles.set(block.dataset.nodeId, block);
    }
    showReader(true); reader.classList.add('full'); readerElement('reader-scroll').scrollTop = 0;
    readerElement('reader-status').textContent = 'Complete document';
    readerElement('reader-scroll').style.scrollPaddingTop = `${reader.querySelector('.reader-head')?.getBoundingClientRect().height ?? 0}px`;
    if (id) articles.get(id)?.scrollIntoView({ block: 'start' });
  }
  if (storyUnits.length) {
    button('Read full document', () => read()).id = 'graph-read';
    mountPassageTrace(reader, (nativeId) => {
      const id = modelGraphId('narrative', nativeId);
      if (!nodeById.has(id)) return false;
      showReader(false); follow(id); return true;
    });
  }
  readerElement('reader-close').addEventListener('click', () => showReader(false));
  readerElement('reader-start').addEventListener('click', () => { readerElement('reader-scroll').scrollTop = 0; });
  readerElement('reader-full').hidden = true;
  reader.querySelector('.source').textContent = 'The complete document in its declared reading order.';
  readerElement('reader-download').addEventListener('click', () => {
    const blob = new Blob([storyUnits.map((unit) => unit.text).join('\n\n')], { type: 'text/markdown;charset=utf-8' }), url = URL.createObjectURL(blob), anchor = element('a');
    anchor.href = url; anchor.download = `${String(data.title ?? 'document').replace(/[^\p{L}\p{N} ._-]/gu, '_')}.md`; anchor.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  addEventListener('keydown', (event) => {
    if (!active || event.key !== 'Escape' || event.defaultPrevented) return;
    if (!reader.hidden) showReader(false);
    else if (!event.target?.closest?.('input, select, textarea') && (selected || !detail.hidden)) closeRecord();
  }, { signal: abort.signal });
  function resize() {
    dirty = true;
    // An open inspector ends above the window's edge and scrolls, so its last connections can be reached.
    if (!detail.hidden) detail.style.maxHeight = `${Math.max(120, innerHeight - detail.getBoundingClientRect().top - 12)}px`;
    const titleRect = document.querySelector('.title').getBoundingClientRect(), toolsRect = document.getElementById('tools').getBoundingClientRect(), toggleRect = document.getElementById('toolbar-visibility').getBoundingClientRect();
    // The graph fills the window below the row of controls, and beside an open inspector.
    const narrow = innerWidth <= 760, top = Math.max(titleRect.bottom, toolsRect.bottom, toggleRect.bottom) + 10;
    const bottom = Math.min(summary.getBoundingClientRect().top, narrow && !detail.hidden ? detail.getBoundingClientRect().top : innerHeight) - 10;
    const sidebar = !detail.hidden ? detail.getBoundingClientRect() : null;
    const left = 12, right = !narrow && sidebar?.width ? sidebar.left - 16 : innerWidth - 12;
    const width = Math.max(120, right - left), height = Math.max(100, bottom - top);
    Object.assign(host.style, { position: 'fixed', left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px` });
    camera.aspect = width / height; camera.updateProjectionMatrix(); renderer.setSize(width, height); labels.setSize(width, height);
  }
  addEventListener('resize', () => { if (active) { resize(); fit(); } }, { signal: abort.signal });
  addEventListener('viewer-controls-change', () => { if (active) resize(); }, { signal: abort.signal });
  css.addEventListener('load', () => { if (active) { resize(); fit(); } });
  function frame() {
    frameId = null; if (!alive || !active) return;
    const now = performance.now(), dt = lastFrame ? Math.min(0.1, (now - lastFrame) / 1000) : 0; lastFrame = now;
    if (!reader.hidden) { frameId = requestAnimationFrame(frame); return; }
    const walked = walker.step(dt), changed = !document.hidden && controls.update();
    if (!document.hidden && (dirty || changed || walked)) {
      renderer.render(scene, camera); labels.render(camera);
      dirty = false;
    }
    frameId = requestAnimationFrame(frame);
  }
  return {
    recenter: recenterView,
    activate(_view, state) {
      active = true; controls.enabled = true; resize();
      if (['all', 'overview'].includes(state.graph?.records)) showRecords(state.graph.records, false);
      // A record the overview holds is shown by what holds it; one it draws as a link opens every record.
      const wanted = state.selection && graphs.all.nodes.find((node) => node.kind === state.selection.kind && node.nativeId === state.selection.id);
      if (wanted && !nodeById.has(wanted.id) && mode === 'overview' && !heldBy.has(wanted.id)) showRecords('all', false);
      const choice = wanted && nodeById.get(nodeById.has(wanted.id) ? wanted.id : heldBy.get(wanted.id));
      // Only a camera for this record and this projection can be restored.
      const changed = state.graph && Object.hasOwn(state.graph, 'center') && state.graph.center !== (choice?.id ?? null);
      const savedFilter = filters.includes(state.graph?.filter) ? state.graph.filter : '';
      neighborsOnly = Boolean(choice && (changed || (state.graph?.neighborsOnly ?? true)));
      filter.value = neighborsOnly || (choice && !recordsOfType(choice, savedFilter)) ? '' : savedFilter;
      showEdges = state.graph?.showEdges !== false;
      if (choice && choice.id !== selected) {
        trail.length = 0; select(choice.id, false, false);
      } else {
        if (!choice) { trail.length = 0; selected = null; detail.hidden = true; }
        refresh();
      }
      rotating = Boolean(state.graph?.rotating); controls.autoRotate = rotating;
      edgesButton.setAttribute('aria-pressed', String(showEdges)); spinButton.setAttribute('aria-pressed', String(rotating));
      fit();
      if (!changed && (!state.graph || state.graph.records === mode)) restoreCamera(camera, controls, state.graphCamera);
      dirty = true; lastFrame = 0; if (frameId === null) frame();
    },
    deactivate() { active = false; controls.enabled = false; walker.stop(); cancelAnimationFrame(frameId); frameId = null; },
    getState() { return { graph: { filter: filter.value, neighborsOnly, showEdges, rotating, records: mode, center: selected }, graphCamera: cameraState(camera, controls) }; },
    destroy() { alive = false; active = false; abort.abort(); cancelAnimationFrame(frameId); controls.dispose(); renderer.dispose(); geometry.dispose(); material.dispose(); disposeLines(lines); disposeLines(otherLines); disposeLines(selectedLines); css.remove(); },
  };
}
