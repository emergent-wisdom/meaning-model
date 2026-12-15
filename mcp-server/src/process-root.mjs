// One tree of processes, from the whole down to a life and its parts.
//
// The language's recursion runs through containment: every process is part of another, up to the whole the work
// covers. The world history stores it so: one process with nothing above it, a life as a process beneath it, and that
// person's processes beneath the life. The quick tools keep the tree that way with real decomposition edges, so the
// outline, the viewer and the six-form reading all show it:
//
// - a life tracks age or elapsed coverage and is the root of the person's processes (life_people_record);
// - a process opened with no parent named is filed by a membership view under its person's life, or else under the
//   whole (life_values_record);
// - a membership view says only where a process sits for now: a parent named later replaces it, while an edge that
//   divides a whole into its parts is moved only by a revision.

export const LIFE_PART = 'life';
// The life Event still bounds the recorded history when the date of birth is unknown.
export const COVERAGE_START = 'life_people_record: observedFrom (birth unknown)';
export const birthOfLife = event => event?.provenance?.includes(COVERAGE_START) ? null : event?.interval?.start ?? null;
export const FILED_FOR_NOW = 'membership_view';
// The key under which life_breadth_record keeps the answer that what sits directly inside the whole belongs there.
export const LOOSE_CANDIDATE = 'tree:loose';
// How a model declares its whole: the seed's root has this id, and this reference frame whatever id it is given.
const SEED_ROOT = 'world';
export const WHOLE_FRAME = 'the whole the work covers';
const STATED = new Set(['scalar', 'category', 'regime']);

export const isLife = (process) => process?.scale?.person_part === LIFE_PART;

// The life process of a Thing, when the model has one.
export function lifeProcessOf(processes, subject) {
  if (!subject) return null;
  for (const process of processes) if (isLife(process) && process.scale?.subject_referent_id === subject) return process;
  return null;
}

// The whole every other process lies inside, when the model has exactly one: the one process with nothing above it
// that the model declares as its whole (the seed's root, by its id or by its reference frame, so the id can be
// changed) or that already has parts. A process that only happens to be the first one opened is not a whole, and
// nothing is filed under it by default. A person's processes are not counted, since a model made before a life was a
// process holds them with nothing above them. With several tops there is no whole yet: the report's line about
// processes with nothing above them asks for it. `except` leaves out the process being filed, which has nothing
// above it only because it is new.
export function rootProcess(processes, edges, except = null) {
  const filed = new Set(); const parents = new Set();
  for (const edge of edges ?? []) { filed.add(edge.child); parents.add(edge.parent); }
  let top = null;
  for (const process of processes ?? []) {
    if (process.id === except || filed.has(process.id) || !STATED.has(process.value_type?.kind) || process.scale?.person_part) continue;
    if (top) return null;
    top = process;
  }
  return top && (top.id === SEED_ROOT || top.reference_frame === WHOLE_FRAME || parents.has(top.id)) ? top : null;
}

// The id of the edge that files a process: `d.<process>`, as the six-form reading rebuilds it.
export function edgeId(edges, processId) {
  const taken = new Set((edges ?? []).map((edge) => edge.id));
  let id = `d.${processId}`;
  for (let n = 2; taken.has(id); n += 1) id = `d.${processId}.${n}`;
  return id;
}

// What sits directly inside the whole for now, as the breadth record keeps it: how many, at which revision.
export function looseSignals(model) {
  const { underWhole } = filedByDefault(model?.processes ?? [], model?.decomposition ?? []);
  const ids = new Set((model?.processes ?? []).map((process) => process.id));
  return { kind: 'loose', processes: (model?.decomposition ?? []).filter((edge) => underWhole(edge) && ids.has(edge.child)).length, revision: model?.revision?.number ?? 0 };
}

// What the quick tools file on their own, as two tests of an edge. A reader that asks what the modeler has divided or
// grouped leaves these edges out, so a model reads as it did before they were written.
export function filedByDefault(processes, edges) {
  const list = [...(processes ?? [])];
  const lives = new Set(list.filter(isLife).map((process) => process.id));
  const root = rootProcess(list, edges)?.id ?? null;
  const underWhole = (edge) => edge.kind === FILED_FOR_NOW && edge.parent === root;
  const underLife = (edge) => lives.has(edge.parent);
  return { root, lives, underWhole, underLife, either: (edge) => underWhole(edge) || underLife(edge) };
}
