import { startOf } from "@johnhenry/temporals";

/**
 * temporals-nl — a small natural-language date parser that **wraps** `temporals`.
 * Kept as a separate extension on purpose: NL parsing is fuzzy and locale-heavy,
 * a different concern from `temporals`' deterministic time generation.
 *
 * `parseNatural(text, opts)` returns a `Temporal.PlainDate` for date phrases, a
 * `Temporal.ZonedDateTime` for time-relative phrases (and "now"), or `null` when
 * the phrase isn't understood. Starter grammar — extend as needed.
 */

const WEEKDAYS = {
  monday: 1, mon: 1,
  tuesday: 2, tue: 2, tues: 2,
  wednesday: 3, wed: 3,
  thursday: 4, thu: 4, thur: 4, thurs: 4,
  friday: 5, fri: 5,
  saturday: 6, sat: 6,
  sunday: 7, sun: 7,
};

// Unit word → Temporal duration field.
const UNITS = Object.fromEntries(
  Object.entries({
    years: "y yr yrs year years",
    months: "mo mos month months",
    weeks: "w wk wks week weeks",
    days: "d day days",
    hours: "h hr hrs hour hours",
    minutes: "m min mins minute minutes",
    seconds: "s sec secs second seconds",
    milliseconds: "ms msec msecs millisecond milliseconds",
  }).flatMap(([field, names]) => names.split(" ").map((name) => [name, field])),
);
// Length of the units that are elapsed time rather than calendar steps.
const UNIT_MS = { hours: 3600000, minutes: 60000, seconds: 1000, milliseconds: 1 };
const PERIODS = { week: "week", month: "month", year: "year" };

const MONTHS = {
  january: 1, jan: 1, february: 2, feb: 2, march: 3, mar: 3, april: 4, apr: 4, may: 5, june: 6, jun: 6,
  july: 7, jul: 7, august: 8, aug: 8, september: 9, sep: 9, sept: 9, october: 10, oct: 10,
  november: 11, nov: 11, december: 12, dec: 12,
};

/**
 * Parse a natural-language date/time phrase into a Temporal value.
 *
 * Recognised forms (case-insensitive, extra whitespace tolerated):
 * - `today` · `tomorrow` (`tmrw`) · `yesterday` · `the day after tomorrow` · `the day before yesterday` · `now`
 * - `next|last|this <weekday>`, and a bare `<weekday>` (`this` and bare: the coming one, today counts;
 *   `next`: the first one strictly after today; `last`: strictly before)
 * - `next|last|this week|month|year` (period boundaries, via temporals' `startOf`)
 * - `in <duration>` · `<duration> from now` · `<duration> ago`, a duration being `3 days`, `1h30m`,
 *   `1 hour 30 minutes`, `1.5 hours`, `half an hour`, `an hour and a half` — units:
 *   `ms second minute hour day week month year` and their short forms (`s m h d w mo y`). Hours and
 *   smaller (or a fraction of a day or week) give a `ZonedDateTime`, whole days and larger a `PlainDate`;
 *   months and years must be whole numbers
 * - `2026-12-25` · `oct 20` · `20 oct` · `october 20th, 2027` · `3rd of March 2027` (without a year:
 *   the next time the date comes round, today counts)
 * - ISO date-times: `2026-12-25 18:30`, `2026-12-25T18:30:00+02:00`, `…Z`, `…[Europe/Paris]`. An offset
 *   or `Z` fixes the instant, a bracketed zone is the zone of the result, and without either offset or
 *   bracket it is the wall clock of `zone`
 * - a time of day: `9am` · `9:30pm` · `17:45` · `9:15:30` · `noon` · `midnight` · `at 9` (an hour, 0 to 23),
 *   with `a.m.`/`p.m.` and `@` accepted. Alone, it is its next occurrence (a time that equals `now` has
 *   passed). With a day phrase, in either order, it sets the time on that day: `tomorrow 9am`,
 *   `9am tomorrow`, `next friday 3pm`, `at 5pm on friday`, `in 2 days at 9am`. A time goes with
 *   day-sized phrases, not with `now` or `in 2 hours`/`30 minutes ago` (those return `null`).
 *
 * A time the zone skips (02:30 when clocks go forward) lands past the jump (03:30), and one it
 * shows twice (01:30 when clocks go back) is its first reading.
 *
 * @param {string} text - The phrase to parse.
 * @param {object} [opts]
 * @param {import("temporal-polyfill").Temporal.ZonedDateTime
 *   | import("temporal-polyfill").Temporal.Instant | Date | number} [opts.now] - Reference "now"
 *   (defaults to the current instant via `Temporal.Now`). Inject for deterministic parsing/tests.
 *   An `Instant`, a `Date` or epoch milliseconds is read in `opts.zone` (default: the system zone).
 * @param {string} [opts.zone] - IANA time zone the wall clock means ("9am", "today" are in this zone).
 *   A `ZonedDateTime` `now` is moved into it; without it, `now`'s own zone is used.
 * @param {string} [opts.timeZone] - Older spelling of `zone`, honoured only when `opts.zone` is absent
 *   and `opts.now` has no zone of its own.
 * @param {"MO"|"TU"|"WE"|"TH"|"FR"|"SA"|"SU"|0|1|2|3|4|5|6|7} [opts.weekStart] - Week start for
 *   "this/next/last week" (default `"MO"`). A number is 1 = Monday … 6 = Saturday, 0 or 7 = Sunday.
 * @returns {import("temporal-polyfill").Temporal.PlainDate
 *   | import("temporal-polyfill").Temporal.ZonedDateTime | null}
 *   A `PlainDate` for date phrases, a `ZonedDateTime` for phrases with a time of day, time-relative
 *   phrases (and `"now"`), or `null` when the phrase isn't recognised or its answer is a date or time
 *   Temporal cannot hold (`in 999999999 days`).
 * @throws {RangeError} when `opts.zone` isn't a time zone, `opts.now` is out of range, or a week phrase
 *   is read with an `opts.weekStart` that isn't one. Never for what `text` says.
 * @example
 * parseNatural("next monday");        // → Temporal.PlainDate
 * parseNatural("in 2 hours");         // → Temporal.ZonedDateTime
 * parseNatural("3 weeks ago");        // → Temporal.PlainDate
 * parseNatural("gibberish");          // → null
 * parseNatural("next friday 3pm", { zone: "Europe/Paris" });   // → Temporal.ZonedDateTime
 * // Deterministic with an injected clock:
 * parseNatural("tomorrow", { now: Temporal.Now.zonedDateTimeISO("America/New_York") });
 */
export function parseNatural(text, opts = {}) {
  if (typeof text !== "string") return null;
  const now = reference(opts);
  const weekStart = weekStartOf(opts.weekStart);
  try {
    return parse(text, now, weekStart);
  } catch (error) {
    if (error instanceof BadOption) throw error.error;
    // the phrase is understood, but its answer is outside the dates and times Temporal can hold
    if (error instanceof RangeError) return null;
    throw error;
  }
}

/** Carries an error about an option out of `parse`, so it is not taken for one about the text. */
class BadOption {
  constructor(error) {
    this.error = error;
  }
}

/** `parseNatural` once its options are read. Throws a RangeError when the answer is out of Temporal's range. */
function parse(text, now, weekStart) {
  const s = text.trim().toLowerCase().replace(/\s+/g, " ");

  const iso = ISO_DATE_TIME.exec(text.trim());
  if (iso) return parseISO(iso, now);

  const taken = takeTime(s);
  if (taken.bad) return null;
  if (!taken.time) return parseDate(s.replace(LEAD, ""), now, weekStart);

  // A time of day: alone, or on the day the rest of the phrase names.
  if (!now.timeZoneId) return null; // a PlainDate reference has no clock
  const { time, rest } = taken;
  if (rest === "") {
    // the next time the clock shows it; exactly now has passed
    const today = now.toPlainDate();
    const first = atTime(today, time, now);
    return first.epochNanoseconds > now.epochNanoseconds ? first : atTime(today.add({ days: 1 }), time, now);
  }
  const day = parseDate(rest, now, weekStart);
  if (!day || day.hour !== undefined) return null; // not a day, or an instant ("in 2 hours", "now")
  return atTime(day, time, now);
}

// date, "T" or space, hh:mm[:ss[.fraction]], optional Z or offset, optional [zone]
const ISO_DATE_TIME =
  /^(\d{4})-(\d{2})-(\d{2})(?:t|\s+)(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,9}))?)?(?:\s*(z|[+-](?:[01]\d|2[0-3])(?::?[0-5]\d)?))?(?:\s*\[([^\]]+)\])?$/i;

/** A match of `ISO_DATE_TIME` as a ZonedDateTime, or null when it names no real date, time or zone. */
function parseISO([, year, month, day, hour, minute, second = "0", fraction = "", offset, zone], now) {
  if (!now.timeZoneId) return null; // a PlainDate reference has no clock
  const T = globalThis.Temporal;
  const nanos = fraction.padEnd(9, "0");
  const fields = {
    year: Number(year), month: Number(month), day: Number(day),
    hour: Number(hour), minute: Number(minute), second: Number(second),
    millisecond: Number(nanos.slice(0, 3)), microsecond: Number(nanos.slice(3, 6)), nanosecond: Number(nanos.slice(6)),
  };
  try {
    const wall = T.PlainDateTime.from(fields, { overflow: "reject" });
    const timeZone = zone ?? now.timeZoneId;
    if (!offset) return wall.toZonedDateTime(timeZone);
    const digits = offset.slice(1).replace(":", "").padEnd(4, "0");
    const sign = offset[0] === "-" ? -1 : 1;
    const minutes = offset.toLowerCase() === "z" ? 0 : sign * (Number(digits.slice(0, 2)) * 60 + Number(digits.slice(2)));
    return wall.toZonedDateTime("UTC").toInstant().subtract({ minutes }).toZonedDateTimeISO(timeZone);
  } catch (error) {
    if (error instanceof RangeError) return null;
    throw error;
  }
}

/** A date at a time of day in `now`'s zone (a skipped time lands past the jump, a repeated one is the first). */
function atTime(date, time, now) {
  return date.toZonedDateTime({ timeZone: now.timeZoneId, plainTime: time });
}

const LEAD = /^(?:(?:on|the) )+/;
const MERIDIEM = "(am|pm|a\\.m\\.|p\\.m\\.)";
const CLOCK = new RegExp(`(?:^|\\s)(?:(?:at|@)\\s*)?(noon|midnight|(\\d{1,2}):(\\d{2})(?::(\\d{2}))?\\s*${MERIDIEM}?|(\\d{1,2})\\s*${MERIDIEM})(?=$|\\s)`);
const BARE_HOUR = /(?:^|\s)(?:at|@)\s*(\d{1,2})(?=$|\s)/;
const tidy = (s) =>
  s.replace(/\s+/g, " ").trim().replace(/^(?:(?:at|on|of|the|@) )+/, "").replace(/(?: (?:at|on|of|the|@))+$/, "").trim();

/**
 * Take the time of day out of `s`: `{ time: { hour, minute, second }, rest }` (rest: what is left),
 * `{ time: null }` when there is none, or `{ bad: true }` when it is written like one but isn't (25:00, 13pm).
 */
function takeTime(s) {
  let m = CLOCK.exec(s);
  let time;
  if (m) {
    if (m[1] === "noon") time = { hour: 12, minute: 0, second: 0 };
    else if (m[1] === "midnight") time = { hour: 0, minute: 0, second: 0 };
    else {
      const meridiem = m[5] ?? m[7];
      let hour = Number(m[2] ?? m[6]);
      const minute = m[2] !== undefined ? Number(m[3]) : 0;
      const second = m[4] !== undefined ? Number(m[4]) : 0;
      if (meridiem) {
        if (hour < 1 || hour > 12) return { bad: true };
        hour = (hour % 12) + (meridiem[0] === "p" ? 12 : 0);
      } else if (hour > 23) return { bad: true };
      if (minute > 59 || second > 59) return { bad: true };
      time = { hour, minute, second };
    }
  } else if ((m = BARE_HOUR.exec(s))) {
    const hour = Number(m[1]);
    if (hour > 23) return { bad: true };
    time = { hour, minute: 0, second: 0 };
  } else {
    return { time: null };
  }
  return { time, rest: tidy(s.slice(0, m.index) + " " + s.slice(m.index + m[0].length)) };
}

const WEEK_STARTS = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];
/** "MO"…"SU" as is; 1…6 Monday…Saturday, 0 or 7 Sunday. */
function weekStartOf(weekStart) {
  if (Number.isInteger(weekStart) && weekStart >= 0 && weekStart <= 7) return WEEK_STARTS[weekStart % 7];
  return weekStart;
}

/** The reference clock as a ZonedDateTime (or, when a PlainDate is passed, the date itself). */
function reference({ now, zone, timeZone } = {}) {
  const T = globalThis.Temporal;
  if (now === undefined || now === null) return T.Now.zonedDateTimeISO(zone ?? timeZone);
  const fallback = () => zone ?? timeZone ?? T.Now.zonedDateTimeISO().timeZoneId;
  if (typeof now === "number" || now instanceof Date) return T.Instant.fromEpochMilliseconds(+now).toZonedDateTimeISO(fallback());
  if (typeof now.toZonedDateTimeISO === "function") return now.toZonedDateTimeISO(fallback()); // an Instant
  if (zone && typeof now.withTimeZone === "function") return now.withTimeZone(zone);
  return now;
}

/** A day or relative phrase (no time of day): a PlainDate, a ZonedDateTime, or null. */
function parseDate(s, now, weekStart) {
  const date = typeof now.toPlainDate === "function" ? now.toPlainDate() : now;

  if (s === "today") return date;
  if (s === "tomorrow" || s === "tmrw") return date.add({ days: 1 });
  if (s === "yesterday") return date.subtract({ days: 1 });
  if (s === "day after tomorrow") return date.add({ days: 2 });
  if (s === "day before yesterday") return date.subtract({ days: 2 });
  if (s === "now") return now;

  let m;

  // next / last / this  <weekday | week|month|year>
  if ((m = /^(next|last|this) (\w+)$/.exec(s))) {
    const [, mod, word] = m;
    if (PERIODS[word]) return period(mod, PERIODS[word], date, weekStart);
    const dow = WEEKDAYS[word];
    if (!dow) return null;
    if (mod === "next") return nextWeekday(date, dow, false);
    if (mod === "last") return lastWeekday(date, dow);
    return nextWeekday(date, dow, true); // "this": the coming one, today counts
  }

  // bare weekday → the next such day (today counts)
  if (WEEKDAYS[s]) return nextWeekday(date, WEEKDAYS[s], true);

  // in <duration> · <duration> from now · <duration> ago
  if ((m = /^in (.+?)(?: ?from now)?$/.exec(s)) || (m = /^(.+) from now$/.exec(s))) return shift(m[1], 1, now, date);
  if ((m = /^(.+) ago$/.exec(s))) return shift(m[1], -1, now, date);

  return calendarDate(s, date);
}

/** `now` (or its `date`) moved by the duration written in `text`, forwards (1) or back (-1); null if it isn't one. */
function shift(text, sign, now, date) {
  const duration = readDuration(text);
  if (!duration) return null;
  const { fields, exact } = duration;
  const from = exact ? now : date;
  return sign > 0 ? from.add(fields) : from.subtract(fields);
}

const TERM = /^(?:(\d+(?:\.\d+)?) ?|(half an?|half|an?) )([a-z]+)(?![a-z]) ?/;

/**
 * "3 days", "1h30m", "an hour and a half": `{ fields, exact }` (fields: a Temporal duration; exact: it has
 * a part smaller than a day, so it moves the clock and not only the date), or null.
 */
function readDuration(text) {
  let rest = text.replace(/,/g, " ").replace(/\s+/g, " ").trim().replace(/^the (?=[a-z]+$)/, "a ");
  const fields = {};
  let elapsed = 0; // milliseconds
  let exact = false;
  let last; // unit of the term before, for "and a half"
  const add = (field, n) => {
    if (field in UNIT_MS) {
      elapsed += n * UNIT_MS[field];
      exact = true;
    } else if (Number.isInteger(n)) fields[field] = (fields[field] ?? 0) + n;
    else if (field === "weeks" || field === "days") {
      const days = field === "weeks" ? n * 7 : n;
      fields.days = (fields.days ?? 0) + Math.trunc(days);
      if (days % 1) {
        elapsed += (days % 1) * 86400000;
        exact = true;
      }
    } else return false; // half a month has no length
    return true;
  };
  while (rest) {
    if (last) {
      if (/^and an? half$/.test(rest)) {
        if (!add(last, 0.5)) return null;
        break;
      }
      rest = rest.replace(/^and /, "");
    }
    const m = TERM.exec(rest);
    if (!m) return null;
    const [term, digits, word, unit] = m;
    if (!(unit in UNITS) || !add(UNITS[unit], digits ? Number(digits) : word.startsWith("half") ? 0.5 : 1)) return null;
    last = UNITS[unit];
    rest = rest.slice(term.length);
  }
  if (!last) return null;
  if (elapsed) fields.milliseconds = Math.round(elapsed);
  return { fields, exact };
}

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MONTH_DAY = /^([a-z]+)\.? (\d{1,2})(?:st|nd|rd|th)?(?:,? (\d{4}))?,?$/;
const DAY_MONTH = /^(\d{1,2})(?:st|nd|rd|th)? (?:of )?([a-z]+)\.?(?:,? (\d{4}))?,?$/;

/** `2026-12-25`, `oct 20`, `3rd of march 2027`: a PlainDate, or null. Without a year, the next one from `today`. */
function calendarDate(s, today) {
  let m;
  if ((m = ISO_DATE.exec(s))) return realDate(Number(m[1]), Number(m[2]), Number(m[3]));
  let month, day, year;
  if ((m = MONTH_DAY.exec(s))) [, month, day, year] = m;
  else if ((m = DAY_MONTH.exec(s))) [, day, month, year] = m;
  else return null;
  if (!Object.hasOwn(MONTHS, month)) return null;
  if (year) return realDate(Number(year), MONTHS[month], Number(day));
  // up to 8 years ahead: the longest wait for a 29 February
  for (let y = today.year; y <= today.year + 8; y++) {
    const found = realDate(y, MONTHS[month], Number(day));
    if (found && globalThis.Temporal.PlainDate.compare(found, today) >= 0) return found;
  }
  return null;
}

/** The PlainDate with these numbers, or null when there is no such day. */
function realDate(year, month, day) {
  try {
    return globalThis.Temporal.PlainDate.from({ year, month, day }, { overflow: "reject" });
  } catch (error) {
    if (error instanceof RangeError) return null;
    throw error;
  }
}

/** The next date falling on weekday `dow` (1=Mon…7=Sun) at/after `date`; `inclusive` lets today count. */
function nextWeekday(date, dow, inclusive) {
  let delta = (dow - date.dayOfWeek + 7) % 7;
  if (delta === 0 && !inclusive) delta = 7;
  return date.add({ days: delta });
}

/** The most recent date on weekday `dow` strictly before `date`. */
function lastWeekday(date, dow) {
  let delta = (date.dayOfWeek - dow + 7) % 7;
  if (delta === 0) delta = 7;
  return date.subtract({ days: delta });
}

/** Resolve "next|last|this <week|month|year>" to that period's start date, via temporals' `startOf`. */
function period(mod, unit, date, weekStart = "MO") {
  let base;
  try {
    base = startOf(date, unit, { weekStart });
  } catch (error) {
    throw unit === "week" && !WEEK_STARTS.includes(weekStart) ? new BadOption(error) : error;
  }
  const step = { [unit === "week" ? "weeks" : `${unit}s`]: 1 };
  if (mod === "next") return base.add(step);
  if (mod === "last") return base.subtract(step);
  return base; // "this"
}
