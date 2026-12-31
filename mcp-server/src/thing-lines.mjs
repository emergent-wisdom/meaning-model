// How a Thing that is not a person, a place among them, and a position are written in a model, shared by the tool that
// records them (life_events_record) and the readers that count them.
//
// A Thing is a referent with a lifecycle Event, as a person is. Its provenance says what kind of Thing it is, and for a
// place how coordinates inside it are measured: where the origin is, which way the axes run, and the unit. Where
// something stands is a static position process in that frame, bound to its subject for the interval it stands there:
// the shape the grammar's spatial declarations already have (spatial-diagnostics.mjs).
export const THING_KIND_LINE = 'thing-kind: ';
export const FRAME_LINE = 'frame: ';
export const FRAME_UNIT_LINE = 'frame-unit: ';
export const LOCATED = new Set(['located_in', 'spatial_setting']);

const lines = (record) => (record?.provenance ?? []).filter((line) => typeof line === 'string');
const after = (record, head) => lines(record).find((line) => line.startsWith(head))?.slice(head.length).trim() ?? null;

export const thingKind = (referent) => after(referent, THING_KIND_LINE);
export const isPlace = (referent) => thingKind(referent) === 'place' || String(referent?.id ?? '').startsWith('place.');
// A person, by the rule of the people check: never a Thing to record here. What was recorded with a kind is a Thing, also
// when its kind is a human settlement or a legal person.
export const isPersonReferent = (referent) => !thingKind(referent) && (/(^|\.)person\./u.test(String(referent?.id ?? '')) || /\b(human|person)\b/iu.test(referent?.continuity_criterion ?? ''));
// The frame a place gives to what is inside it, or null.
export function frameOf(referent) {
  const text = after(referent, FRAME_LINE);
  return text ? { text, unit: after(referent, FRAME_UNIT_LINE) ?? 'm' } : null;
}

// A position process: where something stands, declared in a frame. It is a placement, not a line followed over time, so
// the readers that count processes, their parts and their values leave it out (process-tree.mjs, work-holds.mjs).
export const isPositionProcess = (process) => process?.scale?.semantic_role === 'position';
// The short name of what stands somewhere: a referent's boundary up to its first comma, bracket or dash.
const shortName = (text, fallback) => String(text ?? '').split(/[,;(]| - | — /u)[0].trim() || fallback;

// A position: one static process holding the coordinates, and the binding that says whose position it is and when.
// Its label is the name of what stands there and place_ref the place, which is what the viewer's space view shows.
export function positionRecords({ processId, subject, subjectLabel, place, frame, at, interval, provenance, eventId = null }) {
  const axes = ['x', 'y', 'z'].slice(0, at.length);
  const reach = Math.max(1_000, ...at.map((value) => Math.abs(value) * 10));
  const process = {
    id: processId, value_type: { kind: 'vector', dimensions: at.length, bounds: { minimum: -reach, maximum: reach } }, initial_value: { kind: 'vector', value: [...at] },
    uncertainty: { kind: 'unknown' }, provenance, axes: axes.map((id) => ({ id, unit: frame.unit })), unit: frame.unit, reference_frame: `${place}: ${frame.text}`,
    scale: { semantic_role: 'position', label: shortName(subjectLabel, subject), place_ref: place, frame_origin_and_axes: frame.text,
      spatial_interpretation: 'a position the modeler chose in the declared frame of a place; a point, with no footprint or orientation',
      temporal_domain: eventId ? 'one representative moment within the Event' : 'while the Thing exists' },
    support: [`referent:${subject}`, `referent:${place}`, ...(eventId ? [`event:${eventId}`] : [])], access_scopes: [], update_mode: 'static',
  };
  const binding = { id: `binding.${processId}`, target: { kind: 'process', process_id: processId }, role: 'position', referent_id: subject, binding_type: 'coordinate', interval,
    uncertainty: { kind: 'unknown' }, authority: null, provenance };
  return { process, binding };
}
