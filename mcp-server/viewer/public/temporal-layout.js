// A viewing window is presentation, never a new model interval or value sample.
export const isCalendarTime = (unit) => unit === 'year' || unit === 'years' || String(unit ?? '').startsWith('civil_day_since_1970');
const numericText = (value, unit) => `${Number(value.toPrecision(8)).toLocaleString('en-GB', { maximumSignificantDigits: 8 })} ${unit}`;

const DAY_MS = 86400000;
// A raw day count with an explicit ISO origin keeps its native coordinates in every
// selection and bookmark. Only the displayed dates change. Bare "day" stays numeric.
export function isoDay(text) {
  if (!/^\d{4}-\d{2}-\d{2}$/u.test(text)) return null;
  const stamp = Date.parse(`${text}T00:00:00Z`);
  if (!Number.isFinite(stamp) || new Date(stamp).toISOString().slice(0, 10) !== text) return null;
  return stamp / DAY_MS;
}
export function dayOrigin(unit) {
  const match = /^days? since (\d{4}-\d{2}-\d{2})$/iu.exec(unit);
  return match ? isoDay(match[1]) : null;
}
export function datedDay(value, unit) {
  const origin = dayOrigin(unit);
  if (origin === null || !Number.isFinite(value)) return null;
  const date = new Date(Math.round(value * DAY_MS) + origin * DAY_MS);
  if (!Number.isFinite(date.getTime())) return null;
  return date.toISOString().replace(/T00:00:00\.000Z$/u, '');
}
const shortMonths = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function nativeTimeText(value, unit) {
  const iso = datedDay(value, unit);
  if (!iso || !/^\d{4}-/u.test(iso)) return numericText(value, unit);
  const date = `${Number(iso.slice(8, 10))} ${shortMonths[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`;
  return iso.length === 10 ? date : `${date}, ${iso.slice(11, -1).replace(/\.000$/u, '').replace(/^(\d\d:\d\d):00$/u, '$1')}`;
}
export const nativeDurationText = (value, unit) => numericText(value, dayOrigin(unit) === null ? unit : value === 1 ? 'day' : 'days');
const DISPLAY_YEAR_DAYS = 365.2425;
const civilDays = (unit) => String(unit ?? '').startsWith('civil_day_since_1970');
function utcDate(year, month = 0, day = 1) {
  const date = new Date(0); date.setUTCFullYear(year, month, day); date.setUTCHours(0, 0, 0, 0); return date;
}

// The data adapter's civil-day coordinate is 1970 + days/365.2425, not a
// fraction measured from January 1 of floor(t). Invert that exact encoding.
// Rounding milliseconds prevents a floating-point midnight becoming yesterday.
export function calendarDateOf(time, unit) {
  if (civilDays(unit)) return new Date(Math.round((time - 1970) * DISPLAY_YEAR_DAYS * DAY_MS));
  const year = Math.floor(time);
  return new Date(Math.round(utcDate(year).getTime() + (time - year) * DISPLAY_YEAR_DAYS * DAY_MS));
}

export function calendarTimeOf(date, unit) {
  if (civilDays(unit)) return 1970 + date.getTime() / DAY_MS / DISPLAY_YEAR_DAYS;
  const year = date.getUTCFullYear();
  return year + (date.getTime() - utcDate(year).getTime()) / (DISPLAY_YEAR_DAYS * DAY_MS);
}

// The year a moment falls in. In a count of days, 1 January lies a little before or after the whole number. A year
// reached by calculation can end a hair below it (-499.00000000000017) and is still that year.
export function calendarYearOf(time, unit) {
  const year = civilDays(unit) ? calendarDateOf(time, unit).getUTCFullYear() : NaN;
  return Number.isFinite(year) ? year : Math.floor(time + 1e-9);
}
export const yearName = (year) => (year < 0 ? `${String(-year).replace(/\B(?=(\d{3})+(?!\d))/gu, ',')} BCE` : year === 0 ? '1 CE' : String(year));

export const calendarTickAt = (year, month, day, unit) => calendarTimeOf(utcDate(year, month, day), unit);

export function numericTimeTicks(start, end) {
  if (!Number.isFinite(start) || !Number.isFinite(end) || start >= end) return [];
  const rough = (end - start) / 8; const scale = 10 ** Math.floor(Math.log10(rough));
  const step = ([1, 2, 5, 10].find((size) => size * scale >= rough) ?? 10) * scale;
  const first = Math.ceil(start / step) * step;
  return Array.from({ length: Math.min(32, Math.max(0, Math.floor((end - first) / step + 1e-9) + 1)) }, (_, index) => +(first + index * step).toPrecision(12));
}

// Room after the latest record is camera room only. On a calendar a proportional pad over a long span would reach
// centuries into the future (2% of 300,000 years is 6,000), labelling ticks with years that have not happened and
// counting "years ago" from them, so it is capped at one year.
const futurePad = (pad, calendar) => (calendar ? Math.min(pad, 1) : pad);

// Spreading a long list into a call's arguments overflows the stack past a hundred thousand items, so these walk it.
export const smallest = (values) => values.reduce((least, value) => Math.min(least, value), Infinity);
export const largest = (values) => values.reduce((most, value) => Math.max(most, value), -Infinity);

export function temporalWindow(data) {
  if (!String(data.timeUnit ?? '').trim()) return null;
  const calendar = isCalendarTime(data.timeUnit);
  const typedTimes = (data.typedScalarSeries ?? []).flatMap((series) => series.points ?? []).map((point) => point.t).filter(Number.isFinite);
  if (typedTimes.length) {
    // Recorded native-clock values also provide a window without dated Events.
    // Padding is camera room only; it never extends a series' sample domain.
    const starts = [...typedTimes], ends = [...typedTimes];
    for (const event of data.events ?? []) if (['accepted_world', 'inner', 'unrooted', undefined].includes(event.context) && Number.isFinite(event.start)) {
      starts.push(event.start); ends.push(Number.isFinite(event.end) ? event.end : event.start);
    }
    for (const measure of calendar ? data.measures ?? [] : []) for (const point of measure.points ?? []) {
      if (Number.isFinite(point.t)) { starts.push(point.t); ends.push(point.t); }
    }
    const start = smallest(starts), end = largest(ends);
    const pad = start === end ? (calendar ? 0.12 : 0.5) : Math.max(Number.EPSILON, (end - start) * 0.02);
    return { start: start - pad, end: end + futurePad(pad, calendar), source: 'typed-samples' };
  }
  const plotted = (calendar ? data.measures ?? [] : []).filter((measure) => measure.points?.length >= 2)
    .flatMap((measure) => measure.points.map((point) => point.t)).filter(Number.isFinite);
  const story = data.storyWindow ?? data.window;
  if (plotted.length) {
    const from = Number.isFinite(data.display?.from) ? data.display.from : Number.isFinite(story?.start) ? story.start - 0.4 : -Infinity;
    const start = Math.max(smallest(plotted), from); const end = largest(plotted) + 0.12;
    if (Number.isFinite(start) && start < end) return { start, end, source: 'samples' };
  }
  const events = (data.events ?? []).filter((event) => ['accepted_world', 'inner', 'unrooted', undefined].includes(event.context) && Number.isFinite(event.start));
  if (!events.length) return null;
  // Story placement is already resolved from declared Event links by the data
  // adapter. Its range is a useful camera window, not an interval for every node.
  const storyRange = Number.isFinite(story?.start) && Number.isFinite(story?.end) && story.start <= story.end;
  const start = storyRange ? story.start : smallest(events.map((event) => event.start));
  const end = storyRange ? story.end : largest(events.map((event) => Number.isFinite(event.end) ? event.end : event.start));
  const pad = start === end ? (calendar ? 0.12 : 0.5) : Math.max(Number.EPSILON, (end - start) * 0.02);
  return { start: start - pad, end: end + futurePad(pad, calendar), source: 'events' };
}
