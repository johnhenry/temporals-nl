import { Interval } from "@johnhenry/temporals";

/**
 * A `backend` for `parseNatural` on top of [chrono-node](https://github.com/wanasit/chrono), an optional peer
 * dependency: it is asked about the phrases the built-in parser does not read.
 *
 * - no time of day in the phrase (or only an implied one: `tomorrow evening`): a `Temporal.PlainDate`
 * - a time of day: a `Temporal.ZonedDateTime` in the zone of `now`
 * - a range of dates (`10 - 12 August`): a half-open `Interval<PlainDate>`, so `end` is 13 August
 * - a range with times, a phrase chrono reads only a part of (`dinner tomorrow with bob`), or a time of day when
 *   `now` is a `PlainDate`: `null`
 *
 * @param {{ parse(text: string, reference?: any, options?: any): any[] }} chrono - The `chrono-node` module, one of
 *   its languages (`chrono.es`) or a `Chrono` of your own. Anything with chrono's `parse`.
 * @param {object} [options] - Options for chrono's `parse`, over `{ forwardDate: true }` (a weekday or a time is
 *   the coming one, as in the built-in parser).
 * @returns {import("../index.mjs").Backend}
 * @example
 * import * as chrono from "chrono-node";
 * import { chronoBackend } from "@johnhenry/temporals-nl/backend/chrono";
 * parseNatural("a couple of days ago", { backend: chronoBackend(chrono) });   // → Temporal.PlainDate
 */
export function chronoBackend(chrono, options) {
  if (typeof chrono?.parse !== "function") throw new TypeError("temporals-nl: chronoBackend needs chrono-node (an object with parse)");
  return (text, { now }) => {
    const phrase = text.trim();
    const zoned = now.timeZoneId ? now : now.toZonedDateTime({ timeZone: "UTC", plainTime: "12:00" });
    const reference = {
      instant: new Date(zoned.epochMilliseconds),
      timezone: Math.round(zoned.offsetNanoseconds / 60e9), // minutes
    };
    const results = chrono.parse(phrase, reference, { forwardDate: true, ...options });
    if (results.length !== 1 || results[0].text.trim() !== phrase) return null;
    const { start, end } = results[0];
    try {
      if (hasTime(start) || (end && hasTime(end))) return end || !now.timeZoneId ? null : instantOf(start, now.timeZoneId);
      if (!end) return dateOf(start);
      const from = dateOf(start);
      const to = dateOf(end).add({ days: 1 }); // chrono's end is the last day
      return globalThis.Temporal.PlainDate.compare(from, to) < 0 ? new Interval(from, to) : null;
    } catch (error) {
      if (error instanceof RangeError) return null; // no such day, or one Temporal cannot hold
      throw error;
    }
  };
}

const hasTime = (parts) => parts.isCertain("hour");

function dateOf(parts) {
  return globalThis.Temporal.PlainDate.from(
    { year: parts.get("year"), month: parts.get("month"), day: parts.get("day") },
    { overflow: "reject" },
  );
}

/** The time chrono read: on the wall clock of `timeZone`, or exact when the phrase fixes its offset ("5pm EST"). */
function instantOf(parts, timeZone) {
  const wall = dateOf(parts).toPlainDateTime({
    hour: parts.get("hour"), minute: parts.get("minute") ?? 0,
    second: parts.get("second") ?? 0, millisecond: parts.get("millisecond") ?? 0,
  });
  if (!parts.isCertain("timezoneOffset")) return wall.toZonedDateTime(timeZone);
  return wall.toZonedDateTime("UTC").subtract({ minutes: parts.get("timezoneOffset") }).withTimeZone(timeZone);
}
