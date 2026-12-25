import { Interval, startOf } from "@johnhenry/temporals";
import { BusinessCalendar } from "@johnhenry/temporals/business";
import en from "./locale/en.mjs";

/**
 * temporals-nl — a small natural-language date parser that **wraps** `temporals`.
 * Kept as a separate extension on purpose: NL parsing is fuzzy and locale-heavy,
 * a different concern from `temporals`' deterministic time generation.
 *
 * `parseNatural(text, opts)` returns a `Temporal.PlainDate` for date phrases, a
 * `Temporal.ZonedDateTime` for time-relative phrases (and "now"), a half-open
 * `Interval` of dates for range phrases ("this weekend"), or `null` when the phrase
 * isn't understood. Starter grammar — extend as needed. The words live in a table
 * per language (locale/*.mjs); what they mean lives here.
 */

// Length of the units that are elapsed time rather than calendar steps.
const UNIT_MS = { hours: 3600000, minutes: 60000, seconds: 1000, milliseconds: 1 };

/**
 * The words and phrase forms of one language, for the `locale` option.
 *
 * Every word map goes from a lower-case word (or words, `"que viene"`) to its meaning. Every other string is
 * regular expression source, matched against the whole phrase in lower case with single spaces. A form or a
 * scope may hold slots: `{relative}` `{weekday}` `{month}` `{unit}` `{period}` `{ordinal}` (a word of that map),
 * `{count}` `{day}` `{year}` (digits), `{duration}` (`3 days`), `{anchor}` (a day phrase) and `{scope}` (one of
 * `scopes`). A form that is left out is not read in that language. A slot can be used once per string.
 *
 * @typedef {object} Locale - The words and phrase forms of one language, for the `locale` option.
 * @property {boolean} [ignoreAccents] - Drop accents from the phrase and the table before matching.
 * @property {Record<string, number>} weekdays - 1 = Monday … 7 = Sunday.
 * @property {Record<string, number>} months - 1 to 12.
 * @property {Record<string, "years"|"months"|"weeks"|"days"|"hours"|"minutes"|"seconds"|"milliseconds">} units - Every spelling, singular and plural.
 * @property {Record<string, "week"|"month"|"year">} periods - What `next` and `this` go with.
 * @property {Record<string, "next"|"last"|"this">} relatives - `next monday`, `this week`.
 * @property {Record<string, number>} ordinals - `first` is 1, `last` is -1.
 * @property {string} lead - Words dropped from the start of a phrase (`the`).
 * @property {string} filler - Words dropped from both ends of what is left once a time is taken out (`at`, `on`).
 * @property {string} at - Words before a time (`at 9`).
 * @property {string} noon - 12:00.
 * @property {string} midnight - 00:00.
 * @property {Record<string, (hour: number) => number | null>} dayparts - What follows an hour (`pm`), to a function
 *   from the hour written (1 to 12) to the hour meant (0 to 23), or `null` when the two do not go together.
 * @property {string} one - The article that means 1 (`an hour`).
 * @property {string} [the] - The article that means 1 before a bare unit (`in the hour`).
 * @property {string} half - `half an` in `half an hour`.
 * @property {string} and - Joins two parts of a duration.
 * @property {string} andAHalf - `and a half`.
 * @property {string} [businessDays] - The unit in `3 business days`.
 * @property {Partial<Record<"today"|"tomorrow"|"yesterday"|"dayAfterTomorrow"|"dayBeforeYesterday"|"now"|"period"
 *   |"weekday"|"ahead"|"ago"|"date"|"nextBusinessDay"|"lastBusinessDay"|"weekend"|"nextSpan"|"lastSpan"|"ordinal"
 *   |"start"|"end"|"after"|"before", string[]>>} forms - The ways to write each kind of phrase, tried in order.
 * @property {string[]} scopes - What `{scope}` can be (`next month`, `march 2027`, `2027`).
 */

/**
 * Every value `parseNatural` can return for a phrase it understands.
 *
 * @typedef {import("temporal-polyfill").Temporal.PlainDate
 *   | import("temporal-polyfill").Temporal.ZonedDateTime
 *   | import("@johnhenry/temporals").Interval<import("temporal-polyfill").Temporal.PlainDate>} NaturalValue
 */

/**
 * A second parser, asked about the phrases the built-in one does not read. It gets the text as passed, and `now`
 * as the built-in parser sees it (already in `zone`).
 *
 * @callback Backend - A second parser, asked about the phrases the built-in one does not read.
 * @param {string} text
 * @param {{ now: import("temporal-polyfill").Temporal.ZonedDateTime }} context
 * @returns {NaturalValue | null | undefined}
 */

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
 *   day-sized phrases, not with `now`, `in 2 hours`/`30 minutes ago` or a range (those return `null`).
 * - `first monday of next month` · `last day of month` · `3rd friday of march 2027` · `beginning|start|end of
 *   week|month|year` (also `of next month`, `of june`, `of 2027`): one `PlainDate`, `end` being the last day.
 *   With a month and no year, the next time that day comes round
 * - `2 weeks from tuesday` · `3 days after oct 20` · `a week before friday`: whole days and larger
 * - `in 3 business days` · `2 working days ago` · `5 business days after friday` · `next|last business day`,
 *   counted on `calendar`; at most 10000 of them
 * - ranges, as a half-open `Interval<PlainDate>` (`end` is the day after the last one): `this|next|last weekend`
 *   (Saturday and Sunday; `this`: the one going on or coming, `next` and `last`: a week either side of it),
 *   `next 3 days` (today up to `in 3 days`), `last|past 2 weeks` (`2 weeks ago` up to yesterday)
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
 * @param {boolean} [opts.keepTime] - Keep the clock of `now` for `in`/`ago`/`from now` with whole days or larger
 *   (default `false`): `in 2 days` is then a `ZonedDateTime` at `now`'s wall-clock time. `tomorrow`, weekdays,
 *   business days and dates stay `PlainDate`s, and so does everything when `now` is a `PlainDate`.
 * @param {{ addBusinessDays(date: import("temporal-polyfill").Temporal.PlainDate, n: number):
 *   import("temporal-polyfill").Temporal.PlainDate }} [opts.calendar] - What counts as a business day: a
 *   `BusinessCalendar` from `@johnhenry/temporals/business` (default: Monday to Friday, no holidays).
 * @param {Locale} [opts.locale] - The language of `text`, as a table (`@johnhenry/temporals-nl/locale/es`, or your
 *   own). It replaces English, the default. ISO dates and `9:30` are read in every language.
 * @param {Backend} [opts.backend] - Asked only when the built-in parser returns `null`, for example
 *   `chronoBackend(chrono)` from `@johnhenry/temporals-nl/backend/chrono`.
 * @returns {NaturalValue | null}
 *   A `PlainDate` for date phrases, a `ZonedDateTime` for phrases with a time of day, time-relative
 *   phrases (and `"now"`), an `Interval<PlainDate>` for ranges, or `null` when the phrase isn't recognised or its answer is a date or time
 *   Temporal cannot hold (`in 999999999 days`).
 * @throws {TypeError} when `opts.calendar`, `opts.locale` or `opts.backend` isn't one.
 * @throws {RangeError} when `opts.zone` isn't a time zone, `opts.now` is out of range, or a week phrase
 *   is read with an `opts.weekStart` that isn't one. Never for what `text` says.
 * @example
 * parseNatural("next monday");        // → Temporal.PlainDate
 * parseNatural("in 2 hours");         // → Temporal.ZonedDateTime
 * parseNatural("3 weeks ago");        // → Temporal.PlainDate
 * parseNatural("this weekend");       // → Interval<Temporal.PlainDate>, [Saturday, Monday)
 * parseNatural("gibberish");          // → null
 * parseNatural("next friday 3pm", { zone: "Europe/Paris" });   // → Temporal.ZonedDateTime
 * // Deterministic with an injected clock:
 * parseNatural("tomorrow", { now: Temporal.Now.zonedDateTimeISO("America/New_York") });
 */
export function parseNatural(text, opts = {}) {
  if (typeof text !== "string") return null;
  const now = reference(opts);
  const ctx = {
    now,
    date: typeof now.toPlainDate === "function" ? now.toPlainDate() : now,
    weekStart: weekStartOf(opts.weekStart),
    keepTime: opts.keepTime === true,
    calendar: opts.calendar ?? WEEKDAY_CALENDAR,
    lang: compile(opts.locale ?? en),
  };
  if (typeof ctx.calendar.addBusinessDays !== "function") throw new TypeError("temporals-nl: calendar must be a BusinessCalendar");
  const { backend } = opts;
  if (backend != null && typeof backend !== "function") throw new TypeError("temporals-nl: backend must be a function");
  return understand(text, ctx) ?? backend?.(text, { now }) ?? null;
}

const WEEKDAY_CALENDAR = new BusinessCalendar();

/** The built-in parser: `parse`, with `null` for an answer Temporal cannot hold. */
function understand(text, ctx) {
  try {
    return parse(text, ctx);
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

const compiled = new WeakMap();

/** A locale table as the regular expressions and word maps the parser runs on (built once per table). */
function compile(table) {
  if (typeof table !== "object" || table === null || typeof table.forms !== "object") {
    throw new TypeError("temporals-nl: locale must be a table, such as the default export of @johnhenry/temporals-nl/locale/es");
  }
  const known = compiled.get(table);
  if (known) return known;

  const fold = table.ignoreAccents ? (s) => s.normalize("NFD").replace(/\p{M}/gu, "") : (s) => s;
  const words = (map) => new Map(Object.entries(map).map(([word, value]) => [fold(word), value]));
  // longest first, so "sept" is not read as "sep"
  const oneOf = (map) =>
    [...map.keys()].sort((a, b) => b.length - a.length).map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|") || "(?!)";
  const maps = {
    relative: words(table.relatives), weekday: words(table.weekdays), month: words(table.months),
    unit: words(table.units), period: words(table.periods), ordinal: words(table.ordinals),
  };
  const slots = { duration: ".+?", anchor: ".+", scope: ".+", count: "\\d+", day: "\\d{1,2}", year: "\\d{4}" };
  for (const [name, map] of Object.entries(maps)) slots[name] = oneOf(map);
  const whole = (source) =>
    new RegExp(`^(?:${fold(source).replace(/\{([a-z]+)\}/g, (slot, name) => (name in slots ? `(?<${name}>${slots[name]})` : slot))})$`, "u");

  const dayparts = words(table.dayparts);
  const at = fold(table.at);
  const filler = fold(table.filler);
  const one = fold(table.one);
  const lang = {
    ...maps,
    dayparts,
    normal: (text) => fold(text.trim().toLowerCase().replace(/\s+/g, " ")),
    forms: Object.entries(table.forms).map(([name, sources]) => {
      if (!Object.hasOwn(FORMS, name)) throw new TypeError(`temporals-nl: unknown form "${name}" in the locale table`);
      return { read: FORMS[name], patterns: sources.map(whole) };
    }),
    scopes: table.scopes.map(whole),
    lead: new RegExp(`^(?:(?:${fold(table.lead)}) )+`, "u"),
    fillerStart: new RegExp(`^(?:(?:${filler}) )+`, "u"),
    fillerEnd: new RegExp(`(?: (?:${filler}))+$`, "u"),
    clock: new RegExp(
      `(?:^|\\s)(?:(?:${at})\\s*)?(?:(?<noon>${fold(table.noon)})|(?<midnight>${fold(table.midnight)})` +
        `|(?<h>\\d{1,2}):(?<min>\\d{2})(?::(?<sec>\\d{2}))?\\s*(?<part>${oneOf(dayparts)})?` +
        `|(?<h12>\\d{1,2})\\s*(?<part12>${oneOf(dayparts)}))(?=$|\\s)`,
      "u",
    ),
    bareHour: new RegExp(`(?:^|\\s)(?:${at})\\s*(\\d{1,2})(?=$|\\s)`, "u"),
    term: new RegExp(`^(?:(\\d+(?:\\.\\d+)?) ?|(?:(${fold(table.half)})|${one}) )(${slots.unit})(?!\\p{L}) ?`, "u"),
    theUnit: table.the === undefined ? /(?!)/ : new RegExp(`^(?:${fold(table.the)}) (${slots.unit})$`, "u"),
    and: new RegExp(`^(?:${fold(table.and)}) `, "u"),
    andAHalf: new RegExp(`^(?:${fold(table.andAHalf)})$`, "u"),
    businessDays: table.businessDays === undefined ? /(?!)/ : new RegExp(`^(?:(\\d+)|${one}) (?:${fold(table.businessDays)})$`, "u"),
  };
  compiled.set(table, lang);
  return lang;
}

/** `parseNatural` once its options are read. Throws a RangeError when the answer is out of Temporal's range. */
function parse(text, ctx) {
  const { now, lang } = ctx;
  const s = lang.normal(text);

  const iso = ISO_DATE_TIME.exec(text.trim());
  if (iso) return parseISO(iso, now);

  const taken = takeTime(s, lang);
  if (taken.bad) return null;
  if (!taken.time) return parseDate(s.replace(lang.lead, ""), ctx);

  // A time of day: alone, or on the day the rest of the phrase names.
  if (!now.timeZoneId) return null; // a PlainDate reference has no clock
  const { time, rest } = taken;
  if (rest === "") {
    // the next time the clock shows it; exactly now has passed
    const today = ctx.date;
    const first = atTime(today, time, now);
    return first.epochNanoseconds > now.epochNanoseconds ? first : atTime(today.add({ days: 1 }), time, now);
  }
  const day = parseDate(rest, { ...ctx, keepTime: false });
  if (!isDay(day)) return null; // an instant ("in 2 hours", "now"), a range, or nothing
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

/** Whether a value `parseDate` returned is a single date (not an instant, a range or null). */
function isDay(value) {
  return value !== null && value.hour === undefined && value.start === undefined;
}

/** A date at a time of day in `now`'s zone (a skipped time lands past the jump, a repeated one is the first). */
function atTime(date, time, now) {
  return date.toZonedDateTime({ timeZone: now.timeZoneId, plainTime: time });
}

/**
 * Take the time of day out of `s`: `{ time: { hour, minute, second }, rest }` (rest: what is left),
 * `{ time: null }` when there is none, or `{ bad: true }` when it is written like one but isn't (25:00, 13pm).
 */
function takeTime(s, lang) {
  let m = lang.clock.exec(s);
  let time;
  if (m) {
    const { noon, midnight, h, min = "0", sec = "0", h12, part = m.groups.part12 } = m.groups;
    if (noon) time = { hour: 12, minute: 0, second: 0 };
    else if (midnight) time = { hour: 0, minute: 0, second: 0 };
    else {
      let hour = Number(h ?? h12);
      const minute = Number(min);
      const second = Number(sec);
      if (part) {
        if (hour < 1 || hour > 12) return { bad: true };
        hour = lang.dayparts.get(part)(hour);
        if (hour === null) return { bad: true };
      } else if (hour > 23) return { bad: true };
      if (minute > 59 || second > 59) return { bad: true };
      time = { hour, minute, second };
    }
  } else if ((m = lang.bareHour.exec(s))) {
    const hour = Number(m[1]);
    if (hour > 23) return { bad: true };
    time = { hour, minute: 0, second: 0 };
  } else {
    return { time: null };
  }
  const rest = `${s.slice(0, m.index)} ${s.slice(m.index + m[0].length)}`.replace(/\s+/g, " ").trim();
  return { time, rest: rest.replace(lang.fillerStart, "").replace(lang.fillerEnd, "").trim() };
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

/**
 * What each form of a locale table means: `(slots, ctx)` to a PlainDate, a ZonedDateTime, an Interval, or null
 * when the words are there but make no sense together.
 */
const FORMS = {
  today: (_, { date }) => date,
  tomorrow: (_, { date }) => date.add({ days: 1 }),
  yesterday: (_, { date }) => date.subtract({ days: 1 }),
  dayAfterTomorrow: (_, { date }) => date.add({ days: 2 }),
  dayBeforeYesterday: (_, { date }) => date.subtract({ days: 2 }),
  now: (_, { now }) => now,
  period: (slots, ctx) => period(relative(slots, ctx), ctx.lang.period.get(slots.period), ctx.date, ctx.weekStart),
  weekday(slots, ctx) {
    const dow = ctx.lang.weekday.get(slots.weekday);
    const which = relative(slots, ctx);
    if (which === "last") return lastWeekday(ctx.date, dow);
    return nextWeekday(ctx.date, dow, which === "this"); // "this" and bare: the coming one, today counts
  },
  ahead: ({ duration }, ctx) => shift(duration, 1, ctx),
  ago: ({ duration }, ctx) => shift(duration, -1, ctx),
  date: calendarDate,
  nextBusinessDay: (_, ctx) => ctx.calendar.addBusinessDays(ctx.date, 1),
  lastBusinessDay: (_, ctx) => ctx.calendar.addBusinessDays(ctx.date, -1),
  weekend(slots, ctx) {
    // the Saturday of the weekend going on, or else of the coming one
    const saturday = ctx.date.dayOfWeek === 7 ? ctx.date.subtract({ days: 1 }) : nextWeekday(ctx.date, 6, true);
    const start = saturday.add({ days: { last: -7, this: 0, next: 7 }[relative(slots, ctx)] });
    return new Interval(start, start.add({ days: 2 }));
  },
  nextSpan: (slots, ctx) => span(slots, 1, ctx),
  lastSpan: (slots, ctx) => span(slots, -1, ctx),
  ordinal({ ordinal, day, weekday, scope }, ctx) {
    const n = ordinal === undefined ? Number(day) : ctx.lang.ordinal.get(ordinal);
    const dow = ctx.lang.weekday.get(weekday);
    return within(scope, ctx, (start, end) => nth(n, dow, start, end));
  },
  start: ({ scope }, ctx) => within(scope, ctx, (start) => start),
  end: ({ scope }, ctx) => within(scope, ctx, (_, end) => end.subtract({ days: 1 })),
  after: ({ duration, anchor }, ctx) => shiftFrom(anchor, duration, 1, ctx),
  before: ({ duration, anchor }, ctx) => shiftFrom(anchor, duration, -1, ctx),
};
// "2 days after 3 days before …" is not read: an anchor is a day in its own right
const NOT_ANCHORS = new Set([FORMS.after, FORMS.before]);

/** The "next", "last" or "this" of a phrase; "this" when it has none. */
function relative(slots, { lang }) {
  return slots.relative === undefined ? "this" : lang.relative.get(slots.relative);
}

/** A day or relative phrase (no time of day): a PlainDate, a ZonedDateTime, an Interval, or null. */
function parseDate(s, ctx, skip) {
  const iso = ISO_DATE.exec(s);
  if (iso) return realDate(Number(iso[1]), Number(iso[2]), Number(iso[3]));
  for (const { read, patterns } of ctx.lang.forms) {
    if (skip?.has(read)) continue;
    for (const pattern of patterns) {
      const m = pattern.exec(s);
      const value = m && read(m.groups ?? {}, ctx);
      if (value) return value;
    }
  }
  return null;
}

/** `now` (or its date) moved by the duration written in `text`, forwards (1) or back (-1); null if it isn't one. */
function shift(text, sign, ctx) {
  const { now, date, keepTime } = ctx;
  const days = businessDays(text, ctx);
  if (days !== null) return addBusinessDays(date, sign * days, ctx);
  const duration = readDuration(text, ctx.lang);
  if (!duration) return null;
  const { fields, exact } = duration;
  const from = exact || (keepTime && now.timeZoneId) ? now : date;
  return sign > 0 ? from.add(fields) : from.subtract(fields);
}

/** The day `anchor` names, moved by whole days or larger ("2 weeks from tuesday"), or null. */
function shiftFrom(anchor, text, sign, ctx) {
  const days = businessDays(text, ctx);
  const duration = days === null ? readDuration(text, ctx.lang) : null;
  if (days === null && (!duration || duration.exact)) return null;
  const from = parseDate(anchor.replace(ctx.lang.lead, ""), { ...ctx, keepTime: false }, NOT_ANCHORS);
  if (!isDay(from)) return null;
  if (days !== null) return addBusinessDays(from, sign * days, ctx);
  return sign > 0 ? from.add(duration.fields) : from.subtract(duration.fields);
}

/** The N of "N business days", or null. */
function businessDays(text, { lang }) {
  const m = lang.businessDays.exec(text);
  return m && Number(m[1] ?? 1);
}

const MOST_BUSINESS_DAYS = 10000; // a calendar counts them one by one
function addBusinessDays(date, n, { calendar }) {
  return Math.abs(n) > MOST_BUSINESS_DAYS ? null : calendar.addBusinessDays(date, n);
}

/** "next 3 days" (sign 1) is [today, in 3 days), "last 3 days" (-1) is [3 days ago, today); null for hours and smaller. */
function span({ count, unit }, sign, { date, lang }) {
  const field = lang.unit.get(unit);
  const n = Number(count);
  if (field in UNIT_MS || n === 0) return null;
  return sign > 0 ? new Interval(date, date.add({ [field]: n })) : new Interval(date.subtract({ [field]: n }), date);
}

/**
 * `pick(start, end)` over the period `text` names (`next month`, `march 2027`, `2027`), or null when it names
 * none. For a month without a year, the first pick that is not before today.
 */
function within(text, ctx, pick) {
  const { date, lang, weekStart } = ctx;
  const PlainDate = globalThis.Temporal.PlainDate;
  for (const scope of lang.scopes) {
    const slots = scope.exec(text)?.groups;
    if (!slots) continue;
    if (slots.period !== undefined) {
      const unit = lang.period.get(slots.period);
      const start = period(relative(slots, ctx), unit, date, weekStart);
      return pick(start, start.add({ [`${unit}s`]: 1 }));
    }
    if (slots.month === undefined) {
      const start = PlainDate.from({ year: Number(slots.year), month: 1, day: 1 });
      return pick(start, start.add({ years: 1 }));
    }
    const pickIn = (year) => {
      const start = PlainDate.from({ year, month: lang.month.get(slots.month), day: 1 });
      return pick(start, start.add({ months: 1 }));
    };
    if (slots.year !== undefined) return pickIn(Number(slots.year));
    // up to 40 years ahead: the longest wait for a fifth Sunday of February
    for (let year = date.year; year <= date.year + 40; year++) {
      const found = pickIn(year);
      if (found && PlainDate.compare(found, date) >= 0) return found;
    }
    return null;
  }
  return null;
}

/** The nth day (or weekday `dow`) of [start, end), from the end when n < 0; null when there is none. */
function nth(n, dow, start, end) {
  if (!n) return null;
  const { compare } = globalThis.Temporal.PlainDate;
  const step = dow === undefined ? 1 : 7;
  if (n > 0) {
    const found = (dow === undefined ? start : nextWeekday(start, dow, true)).add({ days: (n - 1) * step });
    return compare(found, end) < 0 ? found : null;
  }
  const found = (dow === undefined ? end.subtract({ days: 1 }) : lastWeekday(end, dow)).subtract({ days: (-n - 1) * step });
  return compare(found, start) >= 0 ? found : null;
}

/**
 * "3 days", "1h30m", "an hour and a half": `{ fields, exact }` (fields: a Temporal duration; exact: it has
 * a part smaller than a day, so it moves the clock and not only the date), or null.
 */
function readDuration(text, lang) {
  let rest = text.replace(/,/g, " ").replace(/\s+/g, " ").trim();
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
  const bare = lang.theUnit.exec(rest);
  if (bare) {
    last = lang.unit.get(bare[1]);
    add(last, 1);
    rest = "";
  }
  while (rest) {
    if (last) {
      if (lang.andAHalf.test(rest)) {
        if (!add(last, 0.5)) return null;
        break;
      }
      rest = rest.replace(lang.and, "");
    }
    const m = lang.term.exec(rest);
    if (!m) return null;
    const [term, digits, half, unit] = m;
    last = lang.unit.get(unit);
    if (!add(last, digits ? Number(digits) : half ? 0.5 : 1)) return null;
    rest = rest.slice(term.length);
  }
  if (!last) return null;
  if (exact) fields.milliseconds = Math.round(elapsed); // also when 0: Temporal rejects a duration without fields
  return { fields, exact };
}

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** `oct 20`, `3rd of march 2027`: a PlainDate, or null when there is no such day. Without a year, the next one from today. */
function calendarDate({ day, month: name, year }, { date: today, lang }) {
  const month = lang.month.get(name);
  if (year) return realDate(Number(year), month, Number(day));
  // up to 8 years ahead: the longest wait for a 29 February
  for (let y = today.year; y <= today.year + 8; y++) {
    const found = realDate(y, month, Number(day));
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
