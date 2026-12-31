// The readings that would follow a stretch of a life. Where a question about a subject is read once across years in
// which things happen, the plan lays out readings at a step the agent chooses (a quarter where the work needs detail,
// a year or a life stage before it): each slot nested in one existing reading of the same question, with the shares
// the slots inside it would average to, so the agent writes what happened in each and how the shares moved, and the
// long view holds or is revised openly where the detail shows it was wrong. It changes nothing; life_series_record records the readings.
import { indexModel, readingSeries } from './model-questions.mjs';

const STEPS = { month: 1 / 12, quarter: 1 / 4, year: 1 };
const QUARTERS = ['Q1', 'Q2', 'Q3', 'Q4'];
// Calendar time in the model's own unit: years, or days since 1970 as the Rust clock counts them.
export function calendar(unit) {
  if (/^year/u.test(unit)) return { toYear: (value) => value, fromYear: (year) => year };
  if (/^civil_day_since_1970/u.test(unit)) return { toYear: (value) => 1970 + value / 365.2425, fromYear: (year) => (year - 1970) * 365.2425 };
  return null;
}
const round = (value) => Number(value.toFixed(6));
// Dates closer than a millionth are one date, written with more or fewer decimals.
const CLOSE = 1e-6 - 1e-9;
const label = (year, step) => {
  const whole = Math.floor(year + 1e-9);
  if (step === STEPS.quarter) return `${whole} ${QUARTERS[Math.min(3, Math.floor((year - whole) * 4 + 1e-6))]}`;
  // A slot's start is kept to six decimals of a year, so a month can begin up to 6e-6 months short of its own number.
  if (step === STEPS.month) return `${whole}-${String(Math.min(12, Math.floor((year - whole) * 12 + 1e-4) + 1)).padStart(2, '0')}`;
  return String(whole);
};

// What the open slots of a long reading must average to for it to hold: what is left of its shares when the finer
// readings between those slots have taken theirs. A finer reading inside a slot is part of what that slot averages.
// Null where no finer reading stands between them, or where two overlap and no average can be taken.
function openShares(long, readings, slots) {
  const length = (item) => item.end - item.start;
  const within = (inner, outer) => inner.start >= outer.start - 1e-9 && inner.end <= outer.end + 1e-9 && length(inner) < length(outer) - 1e-9;
  const taken = readings.filter((item) => within(item, long) && length(item) > 1e-9 && !slots.some((slot) => slot.start < item.end - 1e-9 && slot.end > item.start + 1e-9));
  const outer = taken.filter((item) => !taken.some((other) => within(item, other))).sort((a, b) => a.start - b.start);
  if (!outer.length || outer.some((item, i) => i && item.start < outer[i - 1].end - 1e-9)) return null;
  const weight = (item, key) => (item.cut.answers ?? []).find((answer) => answer.key === key)?.weight ?? 0;
  const part = (item) => length(item) / length(long);
  const open = 1 - outer.reduce((sum, item) => sum + part(item), 0);
  const left = (long.cut.answers ?? []).map(({ key }) => [key, weight(long, key) - outer.reduce((sum, item) => sum + part(item) * weight(item, key), 0)]);
  const over = left.filter(([, share]) => share < -0.005).map(([key]) => key);
  return over.length || !(open > 1e-9) ? { over } : { shares: Object.fromEntries(left.map(([key, share]) => [key, Math.max(0, round(share / open))])) };
}

export function seriesPlan(model, { subject, question = null, from, to, step = 'quarter' }) {
  const index = indexModel(model);
  const clock = calendar(String(model?.time_unit ?? ''));
  const size = typeof step === 'number' ? step : STEPS[step];
  if (!(size > 0)) throw new Error(`step must be month, quarter, year or a positive number of the model's time unit, not ${step}.`);
  if (!clock && typeof step !== 'number') throw new Error(`The model's time unit (${model?.time_unit ?? 'unstated'}) is not a calendar: give step as a number of its units.`);
  if (!(Number.isFinite(from) && Number.isFinite(to) && from < to)) throw new Error('from must come before to.');
  // Calendar inputs are years even when a numeric step counts native units. Lay out named steps in years and
  // numeric steps in native units, then return every slot in the model's unit.
  const numericStep = typeof step === 'number';
  const planFrom = clock && numericStep ? clock.fromYear(from) : from;
  const planTo = clock && numericStep ? clock.fromYear(to) : to;
  const native = (value) => (clock && !numericStep ? clock.fromYear(value) : value);
  const years = (value) => (clock ? clock.toYear(value) : value);
  const wanted = question?.trim().toLowerCase() ?? null;
  // A reading is the subject's when it sits in their life, or in their own perspective with them as its subject.
  const ownedBy = (item) => item.owner === subject || [item.event.participants?.subject].flat().includes(subject);
  const lists = [...readingSeries(index).values()].filter((list) => list.every(ownedBy) && (!wanted || String(list[0].cut.question ?? '').trim().toLowerCase() === wanted));
  if (!lists.length) throw new Error(`${subject} has no ${question ? `series asking "${question}"` : 'series'} to plan: record a first reading with life_series_record.`);
  return {
    schema: 'meaning-model-series-plan/v1', subject, step, from, to,
    series: lists.map((list) => {
      const [first] = list;
      const readings = list.map((item) => ({ cut: item.cut, start: item.event.interval.start, end: item.event.interval.end }))
        .filter((item) => Number.isFinite(item.start) && Number.isFinite(item.end));
      // Each slot boundary is a step boundary or an existing reading's edge, so every slot nests in the finest reading
      // around it; slots that existing finer readings already fill are left to them. An edge of a reading, or of the life
      // or the view they sit in, is taken as it is stored: a step boundary that is one but for its decimals is that edge.
      const life = index.events.get(first.life ?? first.root)?.interval;
      const stored = [life, ...readings].flatMap((item) => [item?.start, item?.end]).filter(Number.isFinite);
      const edgeAt = (value) => stored.filter((edge) => Math.abs(edge - value) < CLOSE).sort((a, b) => Math.abs(a - value) - Math.abs(b - value))[0] ?? round(value);
      const edges = new Set([edgeAt(native(planFrom)), edgeAt(native(planTo))]);
      for (let k = Math.ceil(planFrom / size - 1e-9); k * size <= planTo + 1e-9; k += 1) if (k * size >= planFrom - 1e-9) edges.add(edgeAt(native(k * size)));
      // Coarse readings cut the slots so each nests in one of them; a reading no longer than a step stays inside a slot.
      const coarse = (item) => item.end - item.start > native(planFrom + size) - native(planFrom) + 1e-9;
      for (const item of readings) if (coarse(item)) for (const edge of [item.start, item.end]) if (edge > native(planFrom) && edge < native(planTo)) edges.add(edge);
      let sorted = [...edges].sort((a, b) => a - b);
      // Where an edge falls inside a short reading and a slot would partly overlap it, the reading's own edges take that
      // place, so the slots beside it end and begin where it does. A plan that lies inside the reading still divides it.
      for (const item of readings) {
        const inside = (edge) => edge > item.start + CLOSE && edge < item.end - CLOSE;
        if (coarse(item) || !sorted.some((end, i) => (inside(end) ? sorted[i - 1] < item.start - CLOSE : inside(sorted[i - 1]) && end > item.end + CLOSE))) continue;
        sorted = [...sorted.filter((edge) => !inside(edge)), item.start, item.end].sort((a, b) => a - b);
      }
      const slots = [], keep = new Map();
      for (let i = 1; i < sorted.length; i += 1) {
        const [start, end] = [sorted[i - 1], sorted[i]];
        if (!(end - start > CLOSE)) continue;
        const around = readings.filter((item) => item.start <= start + 1e-9 && item.end >= end - 1e-9).sort((a, b) => (a.end - a.start) - (b.end - b.start));
        const finest = around[0] ?? null;
        if (finest && finest.end - finest.start <= end - start + 1e-9) continue; // already read at this resolution or finer
        slots.push({ start, end, label: label(years(round(start)), size), within: finest?.cut.id ?? null });
        if (finest && !keep.has(finest.cut.id)) {
          keep.set(finest.cut.id, { cut: finest.cut.id, start: finest.start, end: finest.end,
            shares: Object.fromEntries((finest.cut.answers ?? []).map((answer) => [answer.key, answer.weight])), slots: 0 });
        }
        if (finest) keep.get(finest.cut.id).slots += 1;
      }
      for (const item of keep.values()) {
        const rest = openShares(readings.find((reading) => reading.cut.id === item.cut), readings, slots.filter((slot) => slot.within === item.cut));
        if (rest?.shares) Object.assign(item, { readingShares: item.shares, shares: rest.shares });
        else if (rest?.over.length) item.cannotHold = `The finer readings inside it already take more ${rest.over.join(' and ')} than it allows for the whole stretch: revise it or them.`;
      }
      return { question: first.cut.question, unit: first.cut.unit ?? null,
        answers: (first.cut.answers ?? []).map((answer) => ({ key: answer.key, ...(answer.meaning ? { meaning: answer.meaning } : {}) })),
        readings: readings.length, slots, keep: [...keep.values()] };
    }),
    rule: 'Each kept reading was a first guess. Weighted by duration, the readings you record inside it make up its average: where what you build shows the guess was wrong, revise it with a recorded reason rather than bending the detail to fit; where it was right, the detail keeps it. Record the slots with life_series_record under the subject\'s life, asking the same question in the same words, unit and answers so they join the same curve; give each reading a why (what happened in that stretch), a tag, and the Events that moved it as causes.',
  };
}
