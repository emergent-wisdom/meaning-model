// Native records and declared references only. The layout below is presentation,
// never a clock, trajectory, causal inference, or implicit single-root hierarchy.
const array = (value) => Array.isArray(value) ? value : [];
const compare = (a, b) => a < b ? -1 : a > b ? 1 : 0;
export const modelGraphId = (kind, id) => JSON.stringify([kind, String(id)]);
const pointerToken = (value) => String(value).replace(/~/g, '~0').replace(/\//g, '~1');

function pointerExists(record, path) {
  if (path == null || path === '') return true;
  if (!path.startsWith('/')) return false;
  let value = record;
  for (const token of path.slice(1).split('/')) {
    if (/~(?:[^01]|$)/.test(token)) return false;
    const key = token.replace(/~1/g, '/').replace(/~0/g, '~');
    if (Array.isArray(value) && !/^(0|[1-9]\d*)$/.test(key)) return false;
    if (value == null || typeof value !== 'object' || !Object.hasOwn(value, key)) return false;
    value = value[key];
  }
  return true;
}

// Index the declared records before resolving links. Search needs these records
// without the synthetic endpoints or an edge object for each reference.
function declaredRecords(inspection) {
  const model = inspection.model ?? {}, graph = inspection.graph ?? {}, meaning = model.meaning_model ?? {};
  const nodes = new Map(), timeUnit = model.time_unit ?? null;
  const roots = new Map();
  for (const context of array(meaning.context_roots)) {
    if (!roots.has(context.event_id)) roots.set(context.event_id, []);
    roots.get(context.event_id).push(context);
  }
  const addNode = (kind, nativeId, record, path = null, extra = {}) => {
    const id = modelGraphId(kind, nativeId);
    if (!nodes.has(id)) nodes.set(id, { id, nativeId: String(nativeId), kind,
      label: String(record?.title ?? record?.label ?? record?.question ?? record?.boundary ?? record?.key ?? nativeId),
      record, path, interval: record?.interval ?? null, timeUnit, withdrawn: record?.withdrawn ?? null,
      // Only directly declared context roots are attached here. Containment edges
      // retain all parents; no first-parent choice assigns an implicit context.
      contexts: kind === 'event' ? roots.get(nativeId) ?? [] : [],
      context: { holder: record?.holder ?? null, subject: record?.subject ?? null,
        participants: record?.participants ?? null, substrate: record?.substrate ?? null,
        region: record?.region ?? null, valueTime: record?.value_time ?? null,
        evidenceCutoff: record?.evidence_cutoff ?? null },
      unresolved: false, ...extra });
    return id;
  };
  const collections = [
    ['process', model.processes, '/processes'], ['law', model.laws, '/laws'],
    ['claim', model.initial_claims, '/initial_claims'],
    ['decomposition', model.decomposition, '/decomposition'], ['dependency', model.dependencies, '/dependencies'],
    ['concept', meaning.concepts, '/meaning_model/concepts'],
    ['abstract_relation', meaning.abstract_relations, '/meaning_model/abstract_relations'],
    ['abstract_cut', meaning.abstract_cuts, '/meaning_model/abstract_cuts'],
    ['referent', meaning.referents, '/meaning_model/referents'],
    ['encapsulation_cut', meaning.encapsulation_cuts, '/meaning_model/encapsulation_cuts'],
    ['event', meaning.events, '/meaning_model/events'],
    ['event_relation', meaning.event_relations, '/meaning_model/event_relations'],
    ['event_referent_binding', meaning.event_referent_bindings, '/meaning_model/event_referent_bindings'],
    ['physical_cut', meaning.physical_cuts, '/meaning_model/physical_cuts'],
    ['realization', meaning.realizations, '/meaning_model/realizations'],
    ['normalized_cut', meaning.normalized_cuts, '/meaning_model/normalized_cuts'],
    ['narrative', graph.nodes, '/graph/nodes'],
  ];
  if (model.id != null) addNode('model', model.id, model, '/');
  for (const [kind, records, path] of collections) array(records).forEach((record, i) => {
    if (record?.id != null) addNode(kind, record.id, record, `${path}/${i}`);
  });
  return { model, graph, meaning, nodes, addNode, roots };
}
export function declaredModelNodes(inspection = {}) {
  return [...declaredRecords(inspection).nodes.values()].sort((a, b) => compare(a.id, b.id));
}

/** Project one access-checked native snapshot; records are retained by reference. */
export function buildModelGraph(inspection = {}) {
  const { model, graph, meaning, nodes, addNode, roots } = declaredRecords(inspection);
  const edges = [], edgeIds = new Set();
  const resolve = (kind, nativeId) => {
    const id = modelGraphId(kind, nativeId);
    if (!nodes.has(id)) addNode(kind, nativeId, null, null, { unresolved: true,
      label: `Unresolved ${kind}: ${nativeId}`, reason: 'Referenced record is absent from this snapshot.' });
    return id;
  };
  const edge = (source, target, kind, relation, record, path, extra = {}) => {
    const id = JSON.stringify([kind, path, source, target]);
    if (edgeIds.has(id)) return;
    edgeIds.add(id);
    edges.push({ id, source, target, kind, relation, record, path, ...extra });
  };
  const link = (ownerKind, owner, targetKind, targetId, relation, path, extra = {}) => {
    if (targetId == null) return;
    edge(resolve(ownerKind, owner.id), resolve(targetKind, targetId), 'reference', relation, owner, path, extra);
  };
  for (const eventId of roots.keys()) resolve('event', eventId);
  const each = (items, base, callback) => array(items).forEach((record, i) => callback(record, `${base}/${i}`));
  const direct = (kind, record, sourceKind, sourceId, targetKind, targetId, relation, path, sourceField, targetField) => {
    const source = resolve(sourceKind, sourceId), target = resolve(targetKind, targetId);
    edge(source, target, kind, relation, record, path);
    // Reified relation records can themselves be anchored. Their endpoint links
    // are visibly metadata, not extra claims of containment or causation.
    const recordId = resolve(kind, record.id);
    edge(recordId, source, 'record_endpoint', 'source', record, `${path}/${sourceField}`);
    edge(recordId, target, 'record_endpoint', 'target', record, `${path}/${targetField}`);
  };
  each(model.decomposition, '/decomposition', (record, path) =>
    direct('decomposition', record, 'process', record.parent, 'process', record.child, record.kind, path, 'parent', 'child'));
  each(model.dependencies, '/dependencies', (record, path) => {
    direct('dependency', record, 'process', record.source, 'process', record.target, record.kind, path, 'source', 'target');
    link('dependency', record, 'law', record.law_id, 'law', `${path}/law_id`);
  });
  each(meaning.abstract_relations, '/meaning_model/abstract_relations', (record, path) =>
    direct('abstract_relation', record, 'concept', record.source_concept_id, 'concept', record.target_concept_id, record.kind, path, 'source_concept_id', 'target_concept_id'));
  each(meaning.event_relations, '/meaning_model/event_relations', (record, path) => {
    direct('event_relation', record, 'event', record.source_event_id, 'event', record.target_event_id, record.kind, path, 'source_event_id', 'target_event_id');
  });
  each(meaning.events, '/meaning_model/events', (record, path) => {
    array(record.process_ids).forEach((id, i) => link('event', record, 'process', id, 'process', `${path}/process_ids/${i}`));
    array(record.observation_process_ids).forEach((id, i) => link('event', record, 'process', id, 'observation_process', `${path}/observation_process_ids/${i}`));
    // participants/substrate/region are legacy free-text annotations, not typed
    // referent links. Only event_referent_bindings below establish that bridge.
  });
  each(meaning.referents, '/meaning_model/referents', (record, path) =>
    link('referent', record, 'event', record.lifecycle_event_id, 'lifecycle', `${path}/lifecycle_event_id`));
  each(meaning.event_referent_bindings, '/meaning_model/event_referent_bindings', (record, path) => {
    const targetKind = record.target?.kind;
    const targetId = targetKind === 'event' ? record.target.event_id : record.target?.process_id;
    if (targetKind === 'event' || targetKind === 'process') {
      direct('event_referent_binding', record, targetKind, targetId, 'referent', record.referent_id, record.binding_type, path, `target/${targetKind}_id`, 'referent_id');
    }
  });
  for (const [kind, records, parentKind, parentKey, childKey] of [
    ['abstract_cut', meaning.abstract_cuts, 'concept', 'parent_concept_id', 'child_concept_ids'],
    ['physical_cut', meaning.physical_cuts, 'event', 'parent_event_id', 'child_event_ids'],
  ]) each(records, `/meaning_model/${kind}s`, (record, path) => {
    edge(resolve(parentKind, record[parentKey]), resolve(kind, record.id), 'reference', 'cut', record, `${path}/${parentKey}`);
    array(record[childKey]).forEach((id, i) => link(kind, record, parentKind, id, 'cut_child', `${path}/${childKey}/${i}`));
  });
  each(meaning.encapsulation_cuts, '/meaning_model/encapsulation_cuts', (record, path) => {
    edge(resolve('referent', record.parent_referent_id), resolve('encapsulation_cut', record.id), 'reference', 'encapsulation_cut', record, `${path}/parent_referent_id`);
    array(record.children).forEach((child, i) => link('encapsulation_cut', record, 'referent', child.referent_id, child.relation, `${path}/children/${i}`, { childRecord: child }));
  });
  each(meaning.realizations, '/meaning_model/realizations', (record, path) => {
    link('realization', record, 'concept', record.concept_id, 'realizes_concept', `${path}/concept_id`);
    link('realization', record, 'abstract_cut', record.abstract_cut_id, 'abstract_cut', `${path}/abstract_cut_id`);
    link('realization', record, 'physical_cut', record.physical_cut_id, 'physical_cut', `${path}/physical_cut_id`);
    for (const [field, kind] of [['roles', 'event'], ['referent_roles', 'referent']]) {
      for (const [role, id] of Object.entries(record[field] ?? {})) link('realization', record, kind, id, role, `${path}/${field}/${pointerToken(role)}`, { role });
    }
  });
  const answerId = (cutId, key) => modelGraphId('normalized_cut_answer', JSON.stringify([cutId, key]));
  each(meaning.normalized_cuts, '/meaning_model/normalized_cuts', (record, path) => {
    edge(resolve('event', record.parent_event_id), resolve('normalized_cut', record.id), 'reference', 'cut', record, `${path}/parent_event_id`);
    array(record.answers).forEach((answer, i) => {
      const id = addNode('normalized_cut_answer', JSON.stringify([record.id, answer.key]), answer, `${path}/answers/${i}`,
        { cutId: record.id, answerKey: answer.key, withdrawn: record.withdrawn ?? null });
      edge(resolve('normalized_cut', record.id), id, 'reference', 'answer', answer, `${path}/answers/${i}`);
    });
  });
  const resolveAnswer = (condition) => {
    const id = answerId(condition.cut_id, condition.answer_key);
    return nodes.has(id) ? id : resolve('normalized_cut_answer', JSON.stringify([condition.cut_id, condition.answer_key]));
  };
  each(meaning.normalized_cuts, '/meaning_model/normalized_cuts', (record, path) => {
    if (record.conditioning) edge(resolveAnswer(record.conditioning), resolve('normalized_cut', record.id), 'reference', 'conditions', record, `${path}/conditioning`);
    array(record.withdrawn?.superseded_by).forEach((id, i) => link('normalized_cut', record, 'normalized_cut', id, 'superseded_by', `${path}/withdrawn/superseded_by/${i}`));
  });
  each(meaning.event_relations, '/meaning_model/event_relations', (record, path) => {
    if (record.forecast_answer) edge(resolve('event_relation', record.id), resolveAnswer(record.forecast_answer), 'reference', 'forecast_answer', record, `${path}/forecast_answer`);
  });
  for (const [kind, records] of [['concept', meaning.concepts], ['abstract_cut', meaning.abstract_cuts]]) {
    each(records, `/meaning_model/${kind}s`, (record, path) => array(record.withdrawn?.superseded_by).forEach((id, i) =>
      link(kind, record, kind, id, 'superseded_by', `${path}/withdrawn/superseded_by/${i}`)));
  }
  each(meaning.temporal_cut_recompositions, '/meaning_model/temporal_cut_recompositions', (record, path) => {
    array(record.children).forEach((child, i) => edge(resolve('normalized_cut', record.parent_cut_id), resolve('normalized_cut', child.cut_id),
      'temporal_cut_recomposition', child.projection?.kind ?? 'projection', record, `${path}/children/${i}`,
      { coverage: record.coverage, projection: child.projection }));
  });
  each(model.initial_claims, '/initial_claims', (record, path) => link('claim', record, 'process', record.subject, 'subject', `${path}/subject`));
  each(model.laws, '/laws', (record, path) => {
    const operator = record.operator ?? {}, base = `${path}/operator`;
    link('law', record, 'process', operator.target, 'target', `${base}/target`);
    array(operator.effects).forEach((effect, i) => link('law', record, 'process', effect.target, 'effect', `${base}/effects/${i}/target`));
    array(operator.activates).forEach((id, i) => link('law', record, 'law', id, 'activates', `${base}/activates/${i}`));
    if (operator.role === 'epistemic') link('law', record, 'process', operator.claim?.subject, 'claim_subject', `${base}/claim/subject`);
    // Walk the native operator, but recognize only the typed scalar-expression
    // variant. Free text/support/provenance containing IDs never creates edges.
    const pending = [[operator, base]];
    while (pending.length) {
      const [value, at] = pending.pop();
      if (!value || typeof value !== 'object') continue;
      if (value.op === 'process' && typeof value.process === 'string') link('law', record, 'process', value.process, 'reads', `${at}/process`);
      for (const [key, child] of Object.entries(value)) if (child && typeof child === 'object') pending.push([child, `${at}/${pointerToken(key)}`]);
    }
  });
  const valueSeries = new Map(array(model.value_series).map((series) => [series.id, series]));
  const anchor = (endpoint) => {
    if (endpoint?.kind === 'node') return resolve('narrative', endpoint.node_id);
    if (endpoint?.kind !== 'anchor') return resolve('unknown_endpoint', JSON.stringify(endpoint));
    const kind = endpoint.anchor_kind, nativeId = endpoint.anchor_id;
    const modelHash = inspection.modelHash ?? graph.source?.model_hash;
    const targetId = kind === 'model' && modelHash != null && nativeId === modelHash && model.id != null
      ? modelGraphId('model', model.id) : modelGraphId(kind, nativeId);
    const target = nodes.get(targetId);
    if (target && !target.unresolved && pointerExists(target.record, endpoint.path)) {
      // Answer addresses remain distinct from their owning Cut. Preserve the
      // original native pointer on the narrative edge, including deeper paths.
      if (kind === 'normalized_cut' && /^\/answers\/(0|[1-9]\d*)(?:\/|$)/.test(endpoint.path ?? '')) {
        const answer = target.record.answers[Number(endpoint.path.split('/')[2])];
        if (answer) return answerId(nativeId, answer.key);
      }
      return targetId;
    }
    // A dated value is no record of its own here: its process is, and the path stays on the link.
    const series = kind === 'value_series' ? valueSeries.get(nativeId) : null;
    if (series && pointerExists(series, endpoint.path)) return resolve('process', series.process_id);
    if (!endpoint.path) return resolve(kind, nativeId);
    return addNode('unresolved_anchor', JSON.stringify([kind, nativeId, endpoint.path]), null, null,
      { unresolved: true, anchor: endpoint, label: `Unresolved ${kind}: ${nativeId}${endpoint.path}`,
        reason: series || (target && !target.unresolved) ? 'Anchor path is absent from the referenced record.' : 'Referenced record is absent from this snapshot.' });
  };
  each(graph.edges, '/graph/edges', (record, path) => edge(anchor(record.source), anchor(record.target), 'narrative_edge', record.relation, record, path,
    { family: record.family, sourcePath: record.source?.path ?? null, targetPath: record.target?.path ?? null }));

  const nodeList = [...nodes.values()].sort((a, b) => compare(a.id, b.id));
  edges.sort((a, b) => compare(a.id, b.id));
  const byKind = {}, edgesByKind = {};
  for (const node of nodeList) byKind[node.kind] = (byKind[node.kind] ?? 0) + 1;
  for (const item of edges) edgesByKind[item.kind] = (edgesByKind[item.kind] ?? 0) + 1;
  const unresolved = nodeList.filter((node) => node.unresolved).length;
  const relationshipKinds = new Set(['decomposition', 'dependency', 'abstract_relation', 'event_relation', 'event_referent_binding']);
  const relationshipRecords = nodeList.filter((node) => !node.unresolved && relationshipKinds.has(node.kind)).length;
  return { nodes: nodeList, edges, counts: { nodes: nodeList.length, edges: edges.length,
    records: nodeList.length - unresolved, unresolved, byKind, edgesByKind,
    relationshipRecords, answerRecords: nodeList.filter((node) => !node.unresolved && node.kind === 'normalized_cut_answer').length,
    recordEndpointEdges: edgesByKind.record_endpoint ?? 0 } };
}

// Records drawn in the overview as the direct link they already are.
const RELATION_RECORDS = new Set(['event_relation', 'event_referent_binding', 'decomposition', 'dependency', 'abstract_relation']);

/** The overview of a built graph: a Cut's answers are drawn as part of the Cut and a Cut as part of the Event it
 * divides, and a relation record as its direct link. Every other record and declared link stays; a link between folded
 * records is drawn between the records that hold them, once per kind and relation, and one inside a single record is
 * not drawn. Nothing is removed from the model: each shown record lists what it holds (`holds`), and each link the
 * declared links it stands for (`declared`). */
export function overviewModelGraph(graph) {
  const byId = new Map(array(graph?.nodes).map((node) => [node.id, node]));
  const holderOf = (node) => {
    if (node.kind === 'normalized_cut_answer' && node.cutId != null) return modelGraphId('normalized_cut', node.cutId);
    if (node.kind === 'normalized_cut' && node.record?.parent_event_id != null) return modelGraphId('event', node.record.parent_event_id);
    return null;
  };
  const shownFor = new Map();
  const shown = (id) => {
    if (shownFor.has(id)) return shownFor.get(id);
    let at = id;
    for (let hops = 0; hops < 4; hops += 1) { const node = byId.get(at), holder = node ? holderOf(node) : null; if (!holder || !byId.has(holder)) break; at = holder; }
    shownFor.set(id, at); return at;
  };
  const hidden = (id) => RELATION_RECORDS.has(byId.get(id)?.kind);
  const nodes = [], holds = new Map();
  for (const node of array(graph?.nodes)) {
    if (hidden(node.id)) continue;
    const at = shown(node.id);
    if (at === node.id) nodes.push(node);
    else { if (!holds.has(at)) holds.set(at, []); holds.get(at).push(node); }
  }
  const edges = new Map();
  for (const edge of array(graph?.edges)) {
    if (edge.kind === 'record_endpoint' || hidden(edge.source) || hidden(edge.target)) continue;
    const source = shown(edge.source), target = shown(edge.target);
    if (source === target) continue;
    const id = JSON.stringify(['overview', edge.kind, edge.relation ?? null, source, target]);
    if (!edges.has(id)) edges.set(id, { ...edge, id, source, target, declared: [] });
    edges.get(id).declared.push(edge);
  }
  return { nodes: nodes.map((node) => (holds.has(node.id) ? { ...node, holds: holds.get(node.id) } : node)),
    edges: [...edges.values()].sort((a, b) => compare(a.id, b.id)), overview: true };
}

/** Stable topology-aware positions, bounded in a sphere of radius. O(V + E) per
 * pass; no pairwise force simulation, random source, time conversion or sampling. */
export function layoutModelGraph(graph, { radius = 120, iterations = 24 } = {}) {
  if (!Number.isFinite(radius) || radius <= 0) throw new Error('Layout radius must be positive and finite.');
  if (!Number.isInteger(iterations) || iterations < 0 || iterations > 100) throw new Error('Layout iterations must be between 0 and 100.');
  const nodes = [...array(graph?.nodes)].sort((a, b) => compare(a.id, b.id));
  const ids = new Map(nodes.map((node, i) => [node.id, i])), neighbours = nodes.map(() => new Set());
  for (const edge of array(graph?.edges)) {
    const a = ids.get(edge.source), b = ids.get(edge.target);
    if (a == null || b == null || a === b) continue;
    neighbours[a].add(b); neighbours[b].add(a);
  }
  const adjacency = neighbours.map((items) => [...items].sort((a, b) => a - b));
  const seen = new Set(), components = [];
  for (let i = 0; i < nodes.length; i += 1) {
    if (seen.has(i)) continue;
    const group = [], pending = [i]; seen.add(i);
    while (pending.length) {
      const next = pending.pop(); group.push(next);
      for (const neighbour of adjacency[next]) if (!seen.has(neighbour)) { seen.add(neighbour); pending.push(neighbour); }
    }
    group.sort((a, b) => a - b); components.push(group);
  }
  components.sort((a, b) => b.length - a.length || a[0] - b[0]);
  const sphere = (i, n, size) => {
    if (n === 1) return { x: 0, y: 0, z: 0 };
    const y = 1 - 2 * (i + 0.5) / n, angle = i * Math.PI * (3 - Math.sqrt(5)), r = Math.sqrt(1 - y * y);
    return { x: size * r * Math.cos(angle), y: size * y, z: size * r * Math.sin(angle) };
  };
  // Allocate volume by component size, not one equal-radius slot per component.
  // The largest component stays central; a lone disconnected record cannot
  // push the entire connected model into a tiny satellite-sized cluster.
  const anchors = new Array(nodes.length), positions = new Array(nodes.length), placements = [];
  const cells = new Map(), cursors = new Map(), gap = 0.15, cellSize = 2;
  const cellKeys = (center, size, visit) => {
    for (let x = Math.floor((center.x - size) / cellSize); x <= Math.floor((center.x + size) / cellSize); x += 1) {
      for (let y = Math.floor((center.y - size) / cellSize); y <= Math.floor((center.y + size) / cellSize); y += 1) {
        for (let z = Math.floor((center.z - size) / cellSize); z <= Math.floor((center.z + size) / cellSize); z += 1) visit(`${x},${y},${z}`);
      }
    }
  };
  const fits = (center, size) => {
    const candidates = new Set();
    cellKeys(center, size + gap / 2, (key) => { for (const index of cells.get(key) ?? []) candidates.add(index); });
    for (const index of candidates) {
      const placed = placements[index], distance = size + placed.size + gap;
      if ((center.x - placed.center.x) ** 2 + (center.y - placed.center.y) ** 2 + (center.z - placed.center.z) ** 2 < distance ** 2) return false;
    }
    return true;
  };
  components.forEach((group, c) => {
    const size = Math.cbrt(group.length);
    let center = { x: 0, y: 0, z: 0 };
    if (c) {
      // Equal-size groups resume after the last tested slot. Occupied slots
      // cannot become free later, so this avoids rescanning earlier components.
      const cursor = cursors.get(group.length) ?? { shell: 0, slot: 0 };
      do {
        const distance = placements[0].size + size + gap + cursor.shell * (2 * size + gap);
        const slots = Math.max(12, Math.floor(2 * (distance / (size + gap)) ** 2));
        center = sphere(cursor.slot, slots, distance);
        cursor.slot += 1;
        if (cursor.slot === slots) { cursor.shell += 1; cursor.slot = 0; }
      } while (!fits(center, size));
      cursors.set(group.length, cursor);
    }
    placements.push({ center, size });
    cellKeys(center, size + gap / 2, (key) => {
      if (!cells.has(key)) cells.set(key, []);
      cells.get(key).push(c);
    });
    group.forEach((index, i) => {
      const offset = sphere(i, group.length, size);
      anchors[index] = { x: center.x + offset.x, y: center.y + offset.y, z: center.z + offset.z };
      positions[index] = { ...anchors[index] };
    });
  });
  for (let pass = 0; pass < iterations; pass += 1) {
    const next = positions.map((position, i) => {
      if (!adjacency[i].length) return position;
      const sum = { x: 0, y: 0, z: 0 };
      for (const j of adjacency[i]) { sum.x += positions[j].x; sum.y += positions[j].y; sum.z += positions[j].z; }
      const weight = 0.3 / adjacency[i].length;
      return { x: 0.7 * anchors[i].x + weight * sum.x, y: 0.7 * anchors[i].y + weight * sum.y, z: 0.7 * anchors[i].z + weight * sum.z };
    });
    for (let i = 0; i < next.length; i += 1) positions[i] = next[i];
  }
  // Smoothing affects shape only. Restore the allocated component extent, then
  // fit all actual points to the requested bound without discarding outliers.
  components.forEach((group, c) => {
    if (group.length === 1) return;
    const { center, size } = placements[c];
    let extent = 0;
    for (const i of group) extent = Math.max(extent, Math.hypot(positions[i].x - center.x, positions[i].y - center.y, positions[i].z - center.z));
    if (!extent) return;
    for (const i of group) {
      const point = positions[i];
      positions[i] = { x: center.x + (point.x - center.x) * size / extent,
        y: center.y + (point.y - center.y) * size / extent, z: center.z + (point.z - center.z) * size / extent };
    }
  });
  let extent = 0;
  for (const point of positions) extent = Math.max(extent, Math.hypot(point.x, point.y, point.z));
  const scale = extent ? radius / extent : 1;
  for (const point of positions) { point.x *= scale; point.y *= scale; point.z *= scale; }
  return new Map(nodes.map((node, i) => [node.id, positions[i]]));
}

// Where an attached record sits: beside a record it declares a link to, preferring the Event it is about, renders or
// divides, then any Event, then any record in a containment tree.
const ATTACH = ['cut', 'answer', 'about', 'renders', 'answers', 'lifecycle', 'process', 'observation_process', 'source', 'target'];

/** A layout that shows declared structure: each containment tree (Event `contains` relations and narrative
 * `contains` edges, one placement parent each, chosen by edge id) takes a sector of a disc in proportion to its size,
 * deeper levels farther out, each ring given area in proportion to the records it holds; a record outside every tree
 * sits beside the tree record it links to; records linked to no tree share one further sector. Position is still a
 * layout: distance and angle carry no measured meaning. Deterministic, bounded by radius, O(V + E log E). */
export function layoutStructured(graph, { radius = 120, spacing = 2.4 } = {}) {
  const nodes = [...array(graph?.nodes)].sort((a, b) => compare(a.id, b.id)), ids = new Set(nodes.map((node) => node.id));
  const edges = [...array(graph?.edges)].filter((edge) => ids.has(edge.source) && ids.has(edge.target) && edge.source !== edge.target).sort((a, b) => compare(a.id, b.id));
  // One placement parent per record, the first containing edge; a cycle keeps the record a root.
  const parent = new Map();
  const reaches = (from, to) => { for (let at = from, hops = 0; at && hops < 4096; at = parent.get(at), hops += 1) if (at === to) return true; return false; };
  for (const edge of edges) if (isContainment(edge) && !parent.has(edge.target) && !reaches(edge.source, edge.target)) parent.set(edge.target, edge.source);
  const inTree = new Set([...parent.keys(), ...parent.values()]);
  // Attach every other record beside the tree record it links to, by the most telling relation it has.
  const rank = (edge) => { const i = ATTACH.indexOf(edge.relation); return i < 0 ? ATTACH.length : i; };
  const links = new Map();
  for (const edge of edges) for (const [self, other] of [[edge.source, edge.target], [edge.target, edge.source]]) {
    if (inTree.has(self)) continue; if (!links.has(self)) links.set(self, []); links.get(self).push({ other, edge });
  }
  // Attachment may pass through another attached record (an answer beside its Cut beside its Event): repeat until settled.
  let changed = true;
  while (changed) {
    changed = false;
    for (const node of nodes) {
      if (inTree.has(node.id) || parent.has(node.id)) continue;
      const choice = (links.get(node.id) ?? []).filter(({ other }) => inTree.has(other) || parent.has(other))
        .sort((a, b) => rank(a.edge) - rank(b.edge) || compare(a.edge.id, b.edge.id))[0];
      if (choice) { parent.set(node.id, choice.other); changed = true; }
    }
  }
  // Records linked to no tree share one sector under a root that is not drawn.
  const LOOSE = '\u0000loose';
  const children = new Map([...nodes.map((node) => [node.id, []]), [LOOSE, []]]);
  for (const node of nodes) {
    if (parent.has(node.id)) children.get(parent.get(node.id)).push(node.id);
    else if (!inTree.has(node.id)) { parent.set(node.id, LOOSE); children.get(LOOSE).push(node.id); }
  }
  const roots = [...nodes.map((node) => node.id).filter((id) => !parent.has(id)), ...(children.get(LOOSE).length ? [LOOSE] : [])];
  const size = new Map();
  for (const root of roots) {
    const pending = [[root, false]];
    while (pending.length) { const [at, done] = pending.pop(); if (done) { size.set(at, 1 + children.get(at).reduce((sum, child) => sum + size.get(child), 0)); continue; } pending.push([at, true]); for (const child of children.get(at)) pending.push([child, false]); }
  }
  const depth = new Map(), sector = new Map(), order = new Map();
  const total = roots.reduce((sum, root) => sum + size.get(root), 0);
  let start = 0;
  for (const root of [...roots].sort((a, b) => (a === LOOSE) - (b === LOOSE) || size.get(b) - size.get(a) || compare(a, b))) {
    const width = 2 * Math.PI * size.get(root) / (total || 1); sector.set(root, [start, start + width]); start += width; depth.set(root, root === LOOSE ? 0 : 0);
    const pending = [root];
    while (pending.length) {
      const at = pending.pop(), [a0, a1] = sector.get(at); let cursor = a0;
      const kids = [...children.get(at)].sort((a, b) => size.get(b) - size.get(a) || compare(a, b));
      const span = size.get(at) - 1 || 1;
      kids.forEach((child, i) => { const width2 = (a1 - a0) * size.get(child) / span; sector.set(child, [cursor, cursor + width2]); cursor += width2; depth.set(child, depth.get(at) + 1); order.set(child, { i, n: kids.length }); pending.push(child); });
    }
  }
  // Each depth is a ring whose area follows how many records it holds, so the disc is used evenly.
  const drawn = nodes.map((node) => node.id), perDepth = new Map();
  for (const id of drawn) perDepth.set(depth.get(id), (perDepth.get(depth.get(id)) ?? 0) + 1);
  const levels = [...perDepth.keys()].sort((a, b) => a - b), bands = new Map(); let before = 0;
  for (const level of levels) { const count = perDepth.get(level); bands.set(level, [Math.sqrt(before / drawn.length), Math.sqrt((before + count) / drawn.length)]); before += count; }
  const positions = new Map(), disc = radius * 0.94;
  for (const id of drawn) {
    const [a0, a1] = sector.get(id), angle = (a0 + a1) / 2, [b0, b1] = bands.get(depth.get(id));
    // Many siblings in one sector take several sub-rings of their band instead of crowding one arc.
    const { i = 0, n = 1 } = order.get(id) ?? {}, parentSector = sector.get(parent.get(id)) ?? [a0, a1];
    const arc = Math.max(1e-6, (parentSector[1] - parentSector[0]) * disc * (b0 + b1) / 2), rows = Math.max(1, Math.min(6, Math.ceil(n * spacing / arc)));
    const r = disc * (0.06 + 0.94 * (b0 + (b1 - b0) * ((i % rows) + 0.5) / rows));
    const lift = ((depth.get(id) % 3) - 1) * disc * 0.03;
    positions.set(id, { x: r * Math.cos(angle), y: lift, z: r * Math.sin(angle) });
  }
  return new Map(nodes.map((node) => [node.id, positions.get(node.id)]));
}

/** Whether a link is declared containment, the structure the layout follows. */
export function isContainment(edge) { return edge?.relation === 'contains' && (edge.kind === 'event_relation' || edge.kind === 'narrative_edge'); }

// Render the prose in a known note or author record. Treat all other text literally.
export function graphRecordText(record) {
  if (typeof record?.text !== 'string') {
    const text = record?.description ?? record?.boundary;
    return typeof text === 'string' ? text : '';
  }
  try {
    const payload = JSON.parse(record.text);
    if ((payload?.schema === 'meaning-model-understanding-note/v1' || payload?.schema === 'meaning-model-story-author-record/v1')
      && typeof payload.text === 'string') return payload.text;
  } catch { /* Ordinary narrative prose is not JSON. */ }
  return record.text;
}
