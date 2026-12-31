// The on-write report and the optional integrity check compare the same totals. Keep the unrounded
// amounts so the check can also ask whether the reconstruction actually lies in the stated interval.
import { FILED_FOR_NOW } from './process-root.mjs';

export const ARITHMETIC_FLOOR = 1e-9;

export function valuesByHolder(model) {
  // Each holder's own values, process by process and time by time.
  const byHolder = new Map();
  for (const s of model.value_series ?? []) {
    const own = byHolder.get(s.holder) ?? new Map();
    const m = own.get(s.process_id) ?? new Map();
    for (const p of s.points) m.set(p.time, p);
    own.set(s.process_id, m);
    byHolder.set(s.holder, own);
  }
  return byHolder;
}

export function* comparedTotals(model, byId, byHolder, notCompared, { skipped, includeSigned = false } = {}) {
  // A membership view says where a process sits, not that it is one of the parts its parent adds up.
  const summed = new Map();
  for (const edge of model.decomposition ?? []) if (edge.kind !== FILED_FOR_NOW) summed.set(edge.parent, [...(summed.get(edge.parent) ?? []), edge.child]);
  const sums = [];
  for (const parent of byId.values()) {
    if (parent.value_type?.kind !== 'scalar') continue;
    const how = parent.scale?.aggregate;
    if (how !== 'sum' && how !== 'mean') continue;
    // Only parts in the parent's own unit are added up; the others are named, not compared.
    const all = summed.get(parent.id) ?? [];
    const kids = all.filter((id) => byId.get(id)?.value_type?.kind === 'scalar' && String(byId.get(id)?.unit ?? '') === String(parent.unit ?? ''));
    for (const id of all.filter((x) => !kids.includes(x))) notCompared.push({ process: parent.id, child: id, why: byId.get(id)?.value_type?.kind !== 'scalar' ? 'not a number' : `unit ${byId.get(id)?.unit ?? 'none'} is not ${parent.unit ?? 'none'}` });
    if (kids.length) sums.push({ parent, how, kids });
  }
  // A holder's whole is compared only with that holder's parts: two holders' accounts that differ are a disagreement
  // between accounts, not a contradiction within one.
  for (const [who, own] of byHolder) {
    for (const { parent, how, kids } of sums) {
      // Where something in a sum goes below zero, its parts may pass it while others are still to open, so it is named,
      // not compared. A mean holds either way.
      const below = how === 'sum' && kids.every((id) => own.has(id)) ? [parent.id, ...kids].find((id) => [...(own.get(id)?.values() ?? [])].some((p) => p.value < 0)) : undefined;
      if (below !== undefined && own.has(parent.id)) {
        notCompared.push({ process: parent.id, holder: who, children: kids, why: `${below} has values below zero, so its parts may pass the sum while others are still to open` });
        if (!includeSigned) continue;
      }
      for (const [time, p] of own.get(parent.id) ?? []) {
        // Compared only at times every part has a value.
        const parts = kids.map((id) => own.get(id)?.get(time)).filter(Boolean);
        if (parts.length !== kids.length) { skipped?.(parent.id, who, time, kids.length, parts.length); continue; }
        // A sum's parts may fall short of it (the residual not yet opened) but not exceed it; a mean must agree.
        const total = parts.reduce((s, x) => s + x.value, 0);
        const expected = how === 'sum' ? total : total / parts.length;
        const tolerance = Math.max((p.upper ?? p.value) - (p.lower ?? p.value), Math.abs(p.value) * 0.01, ARITHMETIC_FLOOR);
        yield { parent, how, kids, who, time, p, expected, tolerance, signed: below !== undefined };
      }
    }
  }
}
