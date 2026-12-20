// A snapshot fixes the membership of a row. Its place, the samples it shows, and whether it is in view
// can change on each frame. Keep the original rows here so those decisions stay with the renderer.
export function indexTemporalRows(rows, ownerOf) {
  const processes = new Map(), measures = new Map(), people = new Map(), referents = new Map();
  const add = (map, key, row) => {
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(row);
  };
  for (const row of rows) {
    const { measure, group } = row, person = ownerOf(measure);
    add(processes, measure.processId ?? measure.id, row);
    add(measures, measure.id, row);
    if (measure.processId != null && measure.processId !== measure.id) add(measures, measure.processId, row);
    add(people, person, row);
    add(referents, group.id, row);
    if (person && person.id !== group.id) add(referents, person.id, row);
  }
  return {
    owned: (person) => people.get(person) ?? [],
    attached(kind, id) {
      if (kind === 'process') return measures.get(id) ?? [];
      if (kind === 'referent') return referents.get(id) ?? [];
      return [];
    },
    touched(ids = []) {
      const found = [];
      for (const id of new Set(ids)) for (const row of processes.get(id) ?? []) found.push(row);
      return found.sort((a, b) => a.z - b.z);
    },
  };
}
