import { graphRecordText } from './model-graph.js';

// Labels and local views are projections of the exact native links. A role is
// a more specific name for a narrative record, never an inferred relationship.
export function graphRole(node) {
  if (node.kind !== 'narrative') return node.kind;
  const type = node.record?.node_type ?? '';
  if (/^understanding(?:\.|$)/u.test(type)) return 'thought';
  if (node.record?.role === 'story_passage') return 'passage';
  if (/^storytelling\./u.test(type) && node.record?.role === 'externalized_reflection') return 'author_record';
  return node.kind;
}

// Use the process's own scale name when the native graph label is an id.
// Keep the id for selection and never guess a quantity from the spelling.
export function graphHeading(node) {
  const title = node.kind === 'process' && node.label === node.nativeId && node.record?.scale?.label;
  return typeof title === 'string' && title.trim() ? title.trim() : node.label;
}

export function scaleAnchors(scale) {
  return Object.entries(scale ?? {})
    .filter(([key, text]) => key.startsWith('anchor:') && key.slice(7).trim()
      && Number.isFinite(Number(key.slice(7))) && typeof text === 'string' && text.trim())
    .map(([key, text]) => ({ at: key.slice(7), text }))
    .sort((a, b) => Number(a.at) - Number(b.at));
}

// A passage often has an id but no title. A short excerpt is a useful link
// name. Keep the native id and complete text in the inspector.
export function graphName(node) {
  const title = node.kind === 'narrative' && node.label === node.nativeId
    ? graphRecordText(node.record).trim() : graphHeading(node);
  const text = String(title || node.nativeId).replace(/\s+/gu, ' ').trim();
  if (text.startsWith('{') || text.startsWith('[')) return node.label;
  if (text.length <= 110) return text;
  return text.slice(0, 110).replace(/\s+\S*$/u, '') + '…';
}

export function recordsOfType(node, kind) {
  return !kind || node.kind === kind || graphRole(node) === kind;
}

// Prefer a well-connected example of each type. Picking the highest degree
// alone often labels six parts of the same tree or six versions of a header.
export function graphExamples(nodes, incident, limit = 6) {
  if (limit <= 0) return [];
  const byType = new Map();
  for (const node of nodes) {
    if (node.unresolved || node.withdrawn || !node.label) continue;
    const type = graphRole(node), degree = incident.get(node.id)?.length ?? 0;
    if (!byType.has(type)) byType.set(type, []);
    const leaders = byType.get(type);
    if (leaders.length === limit && leaders.at(-1).degree >= degree) continue;
    const next = leaders.findIndex((entry) => entry.degree < degree);
    leaders.splice(next < 0 ? leaders.length : next, 0, { node, degree });
    if (leaders.length > limit) leaders.pop();
  }
  // Start with reasoning and text, then one example of each other kind.
  // A single-type filter can use the remaining slots for more of that kind.
  const featured = ['thought', 'passage', 'event', 'referent', 'process', 'concept'];
  const choices = featured.flatMap((type) => byType.has(type) ? [byType.get(type)[0]] : []);
  for (let i = 0; i < limit && choices.length < limit; i += 1) {
    const next = [...byType.values()].map((leaders) => leaders[i]).filter(Boolean);
    if (!next.length) break;
    for (const item of next.sort((a, b) => b.degree - a.degree)) {
      if (i || !choices.includes(item)) choices.push(item);
    }
  }
  return choices.slice(0, limit).map(({ node }) => node);
}

export function directConnections(id, incident, nodeById) {
  return (incident.get(id) ?? []).map((edge) => {
    const outgoing = edge.source === id;
    const other = nodeById.get(outgoing ? edge.target : edge.source);
    return { edge, other, outgoing, type: other ? graphRole(other) : 'unresolved' };
  });
}

// In a neighborhood the selected record anchors a circle. Neighbors of the
// same kind sit together, spilling into several rings for a very large hub.
// Positions depend on the set, not edge direction or duplicate links.
export function neighborhoodLayout(selected, neighbors) {
  const positions = new Map([[selected, { x: 0, y: 0, z: 0 }]]);
  const groups = new Map();
  for (const node of neighbors) {
    if (node.id === selected) continue;
    const role = graphRole(node);
    if (!groups.has(role)) groups.set(role, new Set());
    groups.get(role).add(node.id);
  }
  const total = [...groups.values()].reduce((sum, group) => sum + group.size, 0);
  const rings = Math.max(1, Math.ceil(Math.sqrt(total / 90)));
  const gap = Math.min(.13, 1 / Math.max(1, groups.size));
  const step = (2 * Math.PI - groups.size * gap) / Math.max(1, total);
  let angle = -Math.PI * .35;
  for (const role of [...groups.keys()].sort()) {
    const ids = [...groups.get(role)].sort();
    for (let i = 0; i < ids.length; i++) {
      const ring = i % rings;
      const radius = (rings === 1 ? 1 : .48 + .52 * ring / (rings - 1)) * (total < 20 ? 42 : 90);
      positions.set(ids[i], { x: radius * Math.cos(angle), y: radius * Math.sin(angle), z: Math.sin(3 * angle) * 5 });
      angle += step;
    }
    angle += gap;
  }
  return positions;
}

// The projected pins follow the 3D camera. Put names in the margins, away
// from the network itself. Return indices so links stay attached on rotation.
export function positionLabels(pins, width, height) {
  if (width <= 0 || height < 105) return [];
  const portrait = width < 600 || width < height * 1.17;
  const perSide = Math.min(3, Math.floor((portrait ? width : height) / (portrait ? 146 : 80)));
  if (!perSide) return [];
  const along = portrait ? 'x' : 'y', across = portrait ? 'y' : 'x';
  const visible = pins.filter(({ x, y, z }) => x >= 0 && x <= width && y >= 0 && y <= height && z >= -1 && z <= 1)
    .slice(0, perSide * 2).sort((a, b) => a[across] - b[across]);
  const middle = Math.ceil(visible.length / 2);
  return [visible.slice(0, middle), visible.slice(middle)].flatMap((side, sideIndex) => {
    const w = Math.round(portrait ? Math.min(192, width / side.length - 12) : Math.min(244, width * .23));
    return side.sort((a, b) => a[along] - b[along]).map((pin, index) => {
      const at = (index + .5) / side.length;
      const x = portrait ? width * at : sideIndex ? width - 8 - w / 2 : 8 + w / 2;
      const y = portrait ? sideIndex ? height - 33 : 33 : height * at;
      const dx = portrait ? x - pin.x : x - pin.x + (sideIndex ? -1 : 1) * w / 2;
      const dy = portrait ? y - pin.y + (sideIndex ? -26 : 26) : y - pin.y;
      return { pin, x, y, width: w, length: Math.hypot(dx, dy), angle: Math.atan2(dy, dx) };
    });
  });
}
