// Ranges, ordinals, edges of periods, day-relative phrases, business days (#2) and keepTime (#7).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import "temporal-polyfill/global";
import { Interval } from "@johnhenry/temporals";
import { BusinessCalendar, Holidays, usFederalHolidays } from "@johnhenry/temporals/business";
import { parseNatural } from "../index.mjs";

// Fixed reference: 2026-06-30 is a Tuesday.
const now = Temporal.ZonedDateTime.from("2026-06-30T09:00[America/New_York]");
const on = (date) => Temporal.ZonedDateTime.from(`${date}T09:00[America/New_York]`);
const str = (s, opts) => parseNatural(s, { now, ...opts })?.toString() ?? null;
const table = (rows, opts) => {
  for (const [phrase, expected] of Object.entries(rows)) assert.equal(str(phrase, opts), expected, phrase);
};

test("every phrase read before ranges, locales and keepTime still reads the same", () => {
  // written by the parser as it was at 29c3e07, before the grammar moved into a table
  table(JSON.parse(readFileSync(new URL("./baseline.json", import.meta.url), "utf8")));
});

test("weekends are a half-open interval of dates, [Saturday, Monday)", () => {
  const weekend = parseNatural("this weekend", { now });
  assert.ok(weekend instanceof Interval);
  assert.equal(weekend.start.constructor.name, "PlainDate");
  assert.ok(weekend.contains(Temporal.PlainDate.from("2026-07-05")));
  assert.ok(!weekend.contains(Temporal.PlainDate.from("2026-07-06")));
  table({
    "this weekend": "2026-07-04/2026-07-06",
    "the weekend": "2026-07-04/2026-07-06",
    "next weekend": "2026-07-11/2026-07-13",
    "last weekend": "2026-06-27/2026-06-29",
  });
});

test("this weekend is the one going on, on a Saturday and on a Sunday", () => {
  for (const day of ["2026-07-04", "2026-07-05"]) {
    table({
      "this weekend": "2026-07-04/2026-07-06",
      "next weekend": "2026-07-11/2026-07-13",
      "last weekend": "2026-06-27/2026-06-29",
    }, { now: on(day) });
  }
});

test("next N and last N are ranges that meet at today", () => {
  table({
    "next 3 days": "2026-06-30/2026-07-03",
    "the next 3 days": "2026-06-30/2026-07-03",
    "coming 2 weeks": "2026-06-30/2026-07-14",
    "next 1 month": "2026-06-30/2026-07-30",
    "last 3 days": "2026-06-27/2026-06-30",
    "past 2 weeks": "2026-06-16/2026-06-30",
    "previous 1 year": "2025-06-30/2026-06-30",
  });
});

test("a range needs whole days, at least one of them, and takes no time", () => {
  table({
    "next 0 days": null, "next 2 hours": null, "next 1.5 days": null, "next 999999999 days": null,
    "this weekend at 9am": null, "9am next 3 days": null, "this 3 days": null,
  });
});

test("ordinals in a period", () => {
  table({
    "first monday of next month": "2026-07-06",
    "the first monday of the next month": "2026-07-06",
    "second friday of this month": "2026-06-12",
    "last friday of the month": "2026-06-26",
    "last day of month": "2026-06-30",
    "last day of last month": "2026-05-31",
    "10th day of next month": "2026-07-10",
    "first monday of next year": "2027-01-04",
    "first day of the week": "2026-06-29",
    "3rd friday of march 2027": "2027-03-19",
    "last sunday in 2027": "2027-12-26",
  });
});

test("an ordinal in a month without a year is the next one to come round", () => {
  table({
    "last day of june": "2026-06-30", // today counts
    "first monday of june": "2027-06-07",
    "4th thursday of november": "2026-11-26",
    "fifth sunday of february": "2032-02-29",
  });
});

test("an ordinal the period does not have is null", () => {
  table({
    "31st day of february 2027": null, "fifth monday of february 2027": null, "0th day of month": null,
    "eighth day of week": null, "8th day of week": null, "first foo of month": null, "first monday of foo": null,
  });
});

test("beginning, start and end of a period; end is its last day", () => {
  table({
    "beginning of month": "2026-06-01", "start of the week": "2026-06-29", "beginning of next year": "2027-01-01",
    "end of week": "2026-07-05", "end of month": "2026-06-30", "end of next month": "2026-07-31",
    "end of last year": "2025-12-31", "end of february 2028": "2028-02-29", "start of march": "2027-03-01",
    "end of 2027": "2027-12-31", "end of day": null, "end of": null,
  });
});

test("the edges of a week follow weekStart, and a wrong weekStart throws", () => {
  table({ "beginning of week": "2026-06-28", "end of week": "2026-07-04" }, { weekStart: "SU" });
  assert.throws(() => str("end of week", { weekStart: "XX" }), RangeError);
});

test("durations from, after and before a day", () => {
  table({
    "2 weeks from tuesday": "2026-07-14", "a week from tomorrow": "2026-07-08", "3 days after oct 20": "2026-10-23",
    "2 days before next friday": "2026-07-01", "1 month after 2026-01-31": "2026-02-28",
    "2 days after the end of the month": "2026-07-02", "1 week and 2 days from the 1st of march 2027": "2027-03-10",
  });
});

test("durations smaller than a day, ranges, instants and chains are not days to count from", () => {
  table({
    "2 hours after tomorrow": null, "2 days after this weekend": null, "3 days after now": null,
    "1 day after 1 day after tomorrow": null, "3 days after foo": null,
  });
});

test("business days skip Saturday and Sunday", () => {
  table({
    "in 3 business days": "2026-07-03", "in 4 business days": "2026-07-06", "in a business day": "2026-07-01",
    "2 working days ago": "2026-06-26", "3 business days from now": "2026-07-03",
    "2 business days after friday": "2026-07-07", "1 business day before monday": "2026-07-03",
    "next business day": "2026-07-01", "last business day": "2026-06-29",
  });
  table({ "next business day": "2026-07-06", "previous working day": "2026-07-03" }, { now: on("2026-07-05") });
});

test("calendar decides what a business day is", () => {
  // 4 July 2026 is a Saturday, observed on Friday the 3rd
  const calendar = new BusinessCalendar({ holidays: usFederalHolidays() });
  table({ "in 3 business days": "2026-07-06", "2 business days after wednesday": "2026-07-06" }, { calendar });
  table({ "next business day": "2026-07-02" }, { calendar: new BusinessCalendar({ weekend: ["WE"] }) });
  assert.equal(str("tomorrow", { calendar: new BusinessCalendar({ holidays: Holidays.of() }) }), "2026-07-01");
  assert.throws(() => str("tomorrow", { calendar: {} }), TypeError);
});

test("business days are counted at most 10000 at a time", () => {
  assert.equal(str("in 10000 business days"), "2064-10-28");
  assert.equal(str("in 10001 business days"), null);
  assert.equal(str("99999999999999999999 business days ago"), null);
});

test("the new day phrases take a time like any other day", () => {
  table({
    "first monday of next month at 9am": "2026-07-06T09:00:00-04:00[America/New_York]",
    "5pm on the last day of the month": "2026-06-30T17:00:00-04:00[America/New_York]",
    "2 weeks from tuesday at noon": "2026-07-14T12:00:00-04:00[America/New_York]",
    "in 3 business days at 9:30": "2026-07-03T09:30:00-04:00[America/New_York]",
    "end of month 17:45": "2026-06-30T17:45:00-04:00[America/New_York]",
  });
});

test("a PlainDate now reads ranges, ordinals and business days", () => {
  table({
    "this weekend": "2026-07-04/2026-07-06", "last day of month": "2026-06-30", "in 3 business days": "2026-07-03",
  }, { now: Temporal.PlainDate.from("2026-06-30") });
});

test("a word every object has is not a unit, a weekday or a period", () => {
  table({ "in 3 constructor": null, constructor: null, "next constructor": null, "next 3 constructor": null, "constructor 3": null });
});

// --- keepTime (#7) -----------------------------------------------------------

test("keepTime keeps now's clock for in, ago and from now with whole days or larger", () => {
  table({
    "in 2 days": "2026-07-02T09:00:00-04:00[America/New_York]",
    "3 weeks from now": "2026-07-21T09:00:00-04:00[America/New_York]",
    "1 month ago": "2026-05-30T09:00:00-04:00[America/New_York]",
    "in a year": "2027-06-30T09:00:00-04:00[America/New_York]",
  }, { keepTime: true });
});

test("keepTime is off by default, and off is the date alone", () => {
  for (const opts of [{}, { keepTime: false }, { keepTime: undefined }]) {
    table({ "in 2 days": "2026-07-02", "1 month ago": "2026-05-30", "3 weeks from now": "2026-07-21" }, opts);
  }
});

test("keepTime leaves every other phrase alone", () => {
  for (const phrase of [
    "today", "tomorrow", "friday", "next monday", "oct 20", "2026-12-25", "next month", "in 2 hours", "now",
    "in 2 days at 9:30", "9am", "2 weeks from tuesday", "in 3 business days", "next 3 days", "end of month",
  ]) {
    assert.equal(str(phrase, { keepTime: true }), str(phrase), phrase);
  }
});

test("keepTime is wall-clock time in zone, across daylight saving", () => {
  // clocks go forward on 2027-03-14 in New York
  const before = Temporal.ZonedDateTime.from("2027-03-13T09:00[America/New_York]");
  assert.equal(str("in 2 days", { now: before, keepTime: true }), "2027-03-15T09:00:00-04:00[America/New_York]");
  // a clock the zone skips lands past the jump
  const early = Temporal.ZonedDateTime.from("2027-03-13T02:30[America/New_York]");
  assert.equal(str("in 1 day", { now: early, keepTime: true }), "2027-03-14T03:30:00-04:00[America/New_York]");
  assert.equal(str("in 2 days", { zone: "Asia/Tokyo", keepTime: true }), "2026-07-02T22:00:00+09:00[Asia/Tokyo]");
});

test("keepTime changes nothing when now is a date without a clock", () => {
  assert.equal(str("in 2 days", { now: Temporal.PlainDate.from("2026-06-30"), keepTime: true }), "2026-07-02");
});

// --- properties over generated phrases ---------------------------------------

/** A small seeded generator (mulberry32), so a failure is the same on every run. */
function random(seed) {
  const next = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (min, max) => min + Math.floor(next() * (max - min + 1));
  return { int, pick: (list) => list[int(0, list.length - 1)] };
}
const { int, pick } = random(2);
const WEEKDAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];
const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const anyDay = () => Temporal.PlainDate.from({ year: int(1990, 2060), month: int(1, 12), day: int(1, 31) });
const times = (n, check) => {
  for (let i = 0; i < n; i++) check();
};

test("property: a date written out reads back as that date", () => {
  times(500, () => {
    const day = anyDay();
    const month = MONTHS[day.month - 1];
    const phrase = pick([`${day}`, `${month} ${day.day}, ${day.year}`, `${day.day} ${month} ${day.year}`, `the ${day.day}th of ${month} ${day.year}`]);
    assert.equal(str(phrase, { now: anyDay() }), day.toString(), phrase);
  });
});

test("property: in N is undone by N ago, and next N and last N meet at today", () => {
  times(500, () => {
    const today = anyDay();
    const amount = `${int(1, 400)} ${pick(["days", "weeks"])}`;
    const there = parseNatural(`in ${amount}`, { now: today });
    assert.equal(str(`${amount} ago`, { now: there }), today.toString(), amount);
    assert.equal(str(`${amount} from today`, { now: today }), there.toString(), amount);
    assert.equal(str(`next ${amount}`, { now: today }), `${today}/${there}`, amount);
    assert.ok(parseNatural(`last ${amount}`, { now: today }).abuts(parseNatural(`next ${amount}`, { now: today })), amount);
  });
});

test("property: an ordinal weekday is that weekday, in its month and its week of it", () => {
  times(500, () => {
    const [n, word] = pick([[1, "first"], [2, "2nd"], [3, "third"], [4, "4th"]]);
    const dow = int(1, 7);
    const month = int(1, 12);
    const year = int(1990, 2060);
    const scope = `${WEEKDAYS[dow - 1]} of ${MONTHS[month - 1]} ${year}`;
    const found = parseNatural(`${word} ${scope}`, { now });
    assert.deepEqual([found.dayOfWeek, found.month, found.year, Math.ceil(found.day / 7)], [dow, month, year, n], scope);
    const last = parseNatural(`last ${scope}`, { now });
    assert.deepEqual([last.dayOfWeek, last.month, last.add({ weeks: 1 }).month === month], [dow, month, false], scope);
  });
});

test("property: N business days on are N business days away, and never on a weekend", () => {
  const calendar = new BusinessCalendar({ holidays: usFederalHolidays() });
  times(200, () => {
    const today = anyDay();
    const n = int(1, 60);
    const there = parseNatural(`in ${n} business days`, { now: today, calendar });
    assert.ok(calendar.isBusinessDay(there));
    assert.equal(calendar.businessDaysBetween(today.add({ days: 1 }), there.add({ days: 1 })), n, `${today} + ${n}`);
  });
});

test("property: words in any order give a value or null, and never throw", () => {
  const words = [
    ...WEEKDAYS, ...MONTHS, "next", "last", "this", "in", "ago", "from", "after", "before", "of", "the", "on", "at", "and",
    "a", "half", "first", "3rd", "31st", "0", "3", "2027", "99999999999", "day", "days", "weeks", "month", "year", "hours", "ms",
    "business", "weekend", "beginning", "end", "now", "today", "tomorrow", "9am", "25:00", "noon", "constructor", "é", "[", "\\",
  ];
  const kinds = new Set(["PlainDate", "ZonedDateTime"]);
  times(20000, () => {
    const phrase = Array.from({ length: int(1, 6) }, () => pick(words)).join(" ");
    const value = parseNatural(phrase, { now });
    assert.ok(value === null || value instanceof Interval || kinds.has(value.constructor.name), phrase);
  });
});
