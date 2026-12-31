// Only an explicitly marked copy can follow a dated observation. A matching number, date or tag alone
// says nothing about which holder supplied the starting state. Older, shorter markers are for review only.
export const seededFrom = (p) => `initial value copied from the value recorded at ${p.time} (${p.tag}), the date nearest time 0`;

export function copiedStart(process) {
  const marks = (process.support ?? []).filter((line) => line.startsWith('initial value copied from '));
  if (!marks.length) return null;
  const openings = (process.provenance ?? []).filter((line) => line.includes('opened by life_'));
  const holder = openings.length === 1 && openings[0].match(/^(?:source|inferred|invented|exploring|sketch): opened by life_(?:values|people)_record for (.+)$/u)?.[1];
  if (!holder) return { unresolved: 'missing or ambiguous holder' };
  const match = marks.length === 1 && marks[0].match(/^initial value copied from the value recorded at (\S+) \((source|inferred|invented|exploring|sketch)\)(, the date nearest time 0)?$/u);
  if (!match || !Number.isFinite(Number(match[1])) || String(Number(match[1])) !== match[1]) {
    return { holder, unresolved: 'missing or ambiguous copy marker' };
  }
  return { holder, time: Number(match[1]), tag: match[2], legacy: !match[3] };
}

export const startingBand = (p) => Number.isFinite(p.lower) && Number.isFinite(p.upper)
  ? { kind: 'interval', lower: p.lower, upper: p.upper } : { kind: 'unknown' };

export function reseed(process, before, after, holder) {
  const origin = copiedStart(process);
  if (!origin || origin.unresolved || origin.legacy || origin.holder !== holder) return null;
  const seed = before.find((p) => p.time === origin.time);
  if (!seed || seed.tag !== origin.tag || process.initial_value?.value !== (seed.state ?? seed.value)) return null;
  const now = after.get(seed.time);
  if (!now || now === seed) return null;
  // An independently set band stays independent, even when the central value still follows its source.
  const copied = Object.entries(startingBand(seed)).every(([key, value]) => process.uncertainty?.[key] === value);
  return { ...structuredClone(process), initial_value: { ...process.initial_value, value: now.state ?? now.value },
    ...(copied ? { uncertainty: startingBand(now) } : {}),
    support: process.support.map((line) => (line === seededFrom(seed) ? seededFrom(now) : line)) };
}
