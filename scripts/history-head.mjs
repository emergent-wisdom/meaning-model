// The graph's binding can change before the last edit. Later deltas inherit it.
// Other models in the export can be newer or belong to an entirely different world.
export function historyHeadModelHash(document) {
  let source = null;
  let found = false;
  for (const revision of document.revisions ?? []) {
    source = revision.definition?.source ?? revision.delta?.source ?? source;
    if (revision.graphHash === document.headGraphHash) { found = true; break; }
  }
  if (!found) throw new Error('Construction without its head graph revision.');
  if (source?.kind !== 'model' || !source.model_hash) throw new Error('Head graph without a bound model.');
  return source.model_hash;
}
