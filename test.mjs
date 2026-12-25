import { test } from "node:test";
import assert from "node:assert/strict";
import "temporal-polyfill/global";
import { parseNatural } from "./index.mjs";

// Fixed reference: 2026-06-30 is a Tuesday.
const now = Temporal.ZonedDateTime.from("2026-06-30T09:00[America/New_York]");
const p = (s) => parseNatural(s, { now });
const str = (s) => p(s)?.toString();

test("literals", () => {
  assert.equal(str("today"), "2026-06-30");
  assert.equal(str("tomorrow"), "2026-07-01");
  assert.equal(str("yesterday"), "2026-06-29");
  assert.equal(str("now"), "2026-06-30T09:00:00-04:00[America/New_York]");
});

test("weekdays", () => {
  assert.equal(str("next monday"), "2026-07-06");
  assert.equal(str("last friday"), "2026-06-26");
  assert.equal(str("tuesday"), "2026-06-30"); // today counts for a bare weekday
  assert.equal(str("this thursday"), "2026-07-02");
});

test("relative date units", () => {
  assert.equal(str("in 3 days"), "2026-07-03");
  assert.equal(str("in a week"), "2026-07-07");
  assert.equal(str("2 weeks ago"), "2026-06-16");
  assert.equal(str("in 1 month"), "2026-07-30");
});

test("relative time units return a zoned datetime", () => {
  assert.equal(str("in 2 hours"), "2026-06-30T11:00:00-04:00[America/New_York]");
  assert.equal(str("30 minutes ago"), "2026-06-30T08:30:00-04:00[America/New_York]");
});

test("periods via temporals startOf", () => {
  assert.equal(str("next week"), "2026-07-06"); // Monday of next week
  assert.equal(str("last month"), "2026-05-01");
  assert.equal(str("this year"), "2026-01-01");
});

test("unknown input returns null", () => {
  assert.equal(p("sometime next quarter maybe"), null);
  assert.equal(p("gibberish"), null);
});

// --- times of day (issue #5) -------------------------------------------------

// Wednesday 2026-10-14 10:30 UTC, read in a few zones.
const instant = Temporal.Instant.from("2026-10-14T10:30:00Z");
const at = (text, extra = {}) => {
  const r = parseNatural(text, { now: instant, zone: "UTC", ...extra });
  assert.ok(r, `"${text}" should parse`);
  assert.equal(r.constructor.name, "ZonedDateTime", `"${text}" should be a ZonedDateTime`);
  return r.toInstant().toString();
};

test("clock times: 9am, 9:30pm, 17:45, noon, midnight, at 9", () => {
  assert.equal(at("11am"), "2026-10-14T11:00:00Z"); // later today
  assert.equal(at("9am"), "2026-10-15T09:00:00Z"); // already passed: tomorrow
  assert.equal(at("9:30pm"), "2026-10-14T21:30:00Z");
  assert.equal(at("17:45"), "2026-10-14T17:45:00Z");
  assert.equal(at("9:15:30"), "2026-10-15T09:15:30Z");
  assert.equal(at("noon"), "2026-10-14T12:00:00Z");
  assert.equal(at("midnight"), "2026-10-15T00:00:00Z");
  assert.equal(at("at 9"), "2026-10-15T09:00:00Z");
  assert.equal(at("at 9:30"), "2026-10-15T09:30:00Z");
  assert.equal(at("@ 6pm"), "2026-10-14T18:00:00Z");
  assert.equal(at("9 A.M."), "2026-10-15T09:00:00Z");
  assert.equal(at("12am"), "2026-10-15T00:00:00Z");
  assert.equal(at("12pm"), "2026-10-14T12:00:00Z");
  assert.equal(at("  AT   NOON "), "2026-10-14T12:00:00Z");
});

test("a time alone is its next occurrence; exactly now has passed", () => {
  assert.equal(at("10:30"), "2026-10-15T10:30:00Z");
  assert.equal(at("10:31"), "2026-10-14T10:31:00Z");
});

test("a day plus a time, in either order", () => {
  assert.equal(at("tomorrow 9am"), "2026-10-15T09:00:00Z");
  assert.equal(at("tomorrow at 9am"), "2026-10-15T09:00:00Z");
  assert.equal(at("9am tomorrow"), "2026-10-15T09:00:00Z");
  assert.equal(at("tomorrow at noon"), "2026-10-15T12:00:00Z");
  assert.equal(at("tomorrow at midnight"), "2026-10-15T00:00:00Z");
  assert.equal(at("tomorrow 17:45"), "2026-10-15T17:45:00Z");
  assert.equal(at("today at 8am"), "2026-10-14T08:00:00Z"); // explicitly today, though it has passed
  assert.equal(at("yesterday 9am"), "2026-10-13T09:00:00Z");
});

test("weekday plus time: bare and this are the coming one (today counts), next is strictly after today", () => {
  assert.equal(at("next friday 3pm"), "2026-10-16T15:00:00Z");
  assert.equal(at("friday at 3pm"), "2026-10-16T15:00:00Z");
  assert.equal(at("this friday 3pm"), "2026-10-16T15:00:00Z");
  assert.equal(at("at 5pm on friday"), "2026-10-16T17:00:00Z");
  assert.equal(at("Mon 9:30"), "2026-10-19T09:30:00Z");
  assert.equal(at("wednesday 3pm"), "2026-10-14T15:00:00Z"); // today is a Wednesday
  assert.equal(at("next wednesday 3pm"), "2026-10-21T15:00:00Z");
  assert.equal(at("last wednesday 3pm"), "2026-10-07T15:00:00Z");
  // "this monday" on a Wednesday is the coming Monday, not the one just gone
  assert.equal(at("this monday 9am"), "2026-10-19T09:00:00Z");
  assert.equal(parseNatural("this monday", { now: instant, zone: "UTC" }).toString(), "2026-10-19");
});

test("in N days/weeks/months/years at a time", () => {
  assert.equal(at("in 2 days at 9am"), "2026-10-16T09:00:00Z");
  assert.equal(at("in 2 days 9am"), "2026-10-16T09:00:00Z");
  assert.equal(at("in a week at noon"), "2026-10-21T12:00:00Z");
  assert.equal(at("in 1 month at 8:15am"), "2026-11-14T08:15:00Z");
  assert.equal(at("2 days ago at 9am"), "2026-10-12T09:00:00Z");
});

test("a time of day does not go with hours or minutes, or with now", () => {
  for (const bad of ["in 2 hours at 9am", "in 30 minutes 9am", "now 9am", "2 hours ago at noon"]) {
    assert.equal(parseNatural(bad, { now: instant, zone: "UTC" }), null, bad);
  }
});

test("invalid clock times return null", () => {
  for (const bad of ["25:00", "9:75", "13pm", "0am", "at 25", "at", "tomorrow at", "tomorrow 9am 10am", "friday friday 9am", "9"]) {
    assert.equal(parseNatural(bad, { now: instant, zone: "UTC" }), null, bad);
  }
});

test("the zone decides what the wall clock means (now as an instant, a number or a ZonedDateTime)", () => {
  const paris = parseNatural("tomorrow 9am", { now: instant, zone: "Europe/Paris" }); // 12:30 in Paris on the 14th (CEST)
  assert.equal(paris.toString(), "2026-10-15T09:00:00+02:00[Europe/Paris]");
  assert.equal(parseNatural("tomorrow 9am", { now: instant.epochMilliseconds, zone: "America/New_York" }).toString(), "2026-10-15T09:00:00-04:00[America/New_York]");
  assert.equal(parseNatural("9am", { now: new Date(instant.epochMilliseconds), zone: "Asia/Tokyo" }).toString(), "2026-10-15T09:00:00+09:00[Asia/Tokyo]");
  // today in the zone, not in UTC: 23:30 UTC on the 14th is already the 15th in Tokyo
  const late = Temporal.Instant.from("2026-10-14T23:30:00Z");
  assert.equal(parseNatural("today 8am", { now: late, zone: "Asia/Tokyo" }).toString(), "2026-10-15T08:00:00+09:00[Asia/Tokyo]");
  // a ZonedDateTime now keeps its own zone unless `zone` says otherwise
  const zdt = Temporal.ZonedDateTime.from("2026-10-14T06:30[America/New_York]");
  assert.equal(parseNatural("9am", { now: zdt }).toString(), "2026-10-14T09:00:00-04:00[America/New_York]");
  assert.equal(parseNatural("9am", { now: zdt, zone: "Europe/Paris" }).toString(), "2026-10-15T09:00:00+02:00[Europe/Paris]");
});

test("daylight saving: a time the clock skips lands on the jump, a repeated time is its first reading", () => {
  const eve = Temporal.ZonedDateTime.from("2026-03-07T12:00[America/New_York]");
  assert.equal(parseNatural("tomorrow 2:30am", { now: eve }).toString(), "2026-03-08T03:30:00-04:00[America/New_York]"); // 02:30 doesn't exist
  assert.equal(parseNatural("tomorrow at 2am", { now: eve }).toString(), "2026-03-08T03:00:00-04:00[America/New_York]");
  const eve2 = Temporal.ZonedDateTime.from("2026-10-31T12:00[America/New_York]");
  assert.equal(parseNatural("tomorrow 1:30am", { now: eve2 }).toString(), "2026-11-01T01:30:00-04:00[America/New_York]"); // the first 01:30
  // a time alone: tonight's skipped hour is still "next"
  const nightBefore = Temporal.ZonedDateTime.from("2026-03-07T23:00[America/New_York]");
  assert.equal(parseNatural("2:30am", { now: nightBefore }).toString(), "2026-03-08T03:30:00-04:00[America/New_York]");
  // the day after the change is an ordinary day with the new offset
  assert.equal(parseNatural("in 2 days 9am", { now: eve }).toString(), "2026-03-09T09:00:00-04:00[America/New_York]");
});

test("weekStart accepts MO..SU and 0..7 (0 and 7 are Sunday) for weeks", () => {
  const pw = (text, weekStart) => parseNatural(text, { now: instant, zone: "UTC", weekStart })?.toString();
  assert.equal(pw("next week"), "2026-10-19");
  assert.equal(pw("next week", "SU"), "2026-10-18");
  assert.equal(pw("next week", 0), "2026-10-18");
  assert.equal(pw("next week", 7), "2026-10-18");
  assert.equal(pw("next week", 1), "2026-10-19");
  assert.equal(pw("this week", 3), "2026-10-14");
  assert.equal(pw("this week", "WE"), "2026-10-14");
});

// --- phrases Viaframe needed (issue #7) ---------------------------------------

// Wednesday 2026-10-14 10:30 UTC.
const nl = (text, extra = {}) => parseNatural(text, { now: instant, zone: "UTC", ...extra })?.toString() ?? null;
const utc = (s) => `${s}+00:00[UTC]`;
const allNull = (phrases) => {
  for (const text of phrases) assert.equal(nl(text), null, text);
};

test("the day after tomorrow, the day before yesterday, tmrw", () => {
  assert.equal(nl("the day after tomorrow"), "2026-10-16");
  assert.equal(nl("day after tomorrow"), "2026-10-16");
  assert.equal(nl("the day before yesterday"), "2026-10-12");
  assert.equal(nl("tmrw"), "2026-10-15");
  assert.equal(nl("tmrw 9am"), utc("2026-10-15T09:00:00"));
  assert.equal(nl("the day after tomorrow at 7"), utc("2026-10-16T07:00:00"));
});

test("compound, fractional and short durations", () => {
  assert.equal(nl("in 1h30m"), utc("2026-10-14T12:00:00"));
  assert.equal(nl("in 1.5 hours"), utc("2026-10-14T12:00:00"));
  assert.equal(nl("in 30s"), utc("2026-10-14T10:30:30"));
  assert.equal(nl("in 500ms"), utc("2026-10-14T10:30:00.5"));
  assert.equal(nl("in 1 hour 30 minutes"), utc("2026-10-14T12:00:00"));
  assert.equal(nl("in 1 hour, 30 minutes"), utc("2026-10-14T12:00:00"));
  assert.equal(nl("in 1 hour and 30 minutes"), utc("2026-10-14T12:00:00"));
  assert.equal(nl("in an hour and a half"), utc("2026-10-14T12:00:00"));
  assert.equal(nl("in half an hour"), utc("2026-10-14T11:00:00"));
  assert.equal(nl("an hour and a half ago"), utc("2026-10-14T09:00:00"));
  assert.equal(nl("1h30m ago"), utc("2026-10-14T09:00:00"));
  assert.equal(nl("in 2d"), "2026-10-16");
  assert.equal(nl("in 1 week 2 days"), "2026-10-23");
  assert.equal(nl("in 1 day 2h"), utc("2026-10-15T12:30:00"));
  assert.equal(nl("in 1.5 days"), utc("2026-10-15T22:30:00"));
  assert.equal(nl("in 1 week 2 days at 9am"), utc("2026-10-23T09:00:00"));
  allNull(["an hour and a half", "in 1.5 months", "in a year and a half", "in ahour", "in 1h30", "in 1 hour and", "in and 1 hour", "in 1 fortnight", "in 1h30m at 9am", "in 1.5 days at 9am"]);
});

test("a duration of zero hours, minutes or seconds is now", () => {
  for (const phrase of ["in 0 minutes", "0 hours ago", "0 seconds from now", "in 0h 0m", "in 0.0 hours"]) {
    assert.equal(nl(phrase), utc("2026-10-14T10:30:00"), phrase);
  }
  assert.equal(nl("in 0 days"), "2026-10-14");
  assert.equal(nl("in 0 days 0 hours"), utc("2026-10-14T10:30:00"));
});

test("<duration> from now", () => {
  assert.equal(nl("3 hours from now"), utc("2026-10-14T13:30:00"));
  assert.equal(nl("3 days from now"), "2026-10-17");
  assert.equal(nl("an hour and a half from now"), utc("2026-10-14T12:00:00"));
  assert.equal(nl("2 days from now at 9am"), utc("2026-10-16T09:00:00"));
  allNull(["from now", "tomorrow from now", "3 hours from then"]);
});

test("ISO dates and date-times", () => {
  assert.equal(nl("2026-12-25"), "2026-12-25");
  assert.equal(nl("2026-12-25 18:30"), utc("2026-12-25T18:30:00"));
  assert.equal(nl("2026-12-25 6pm"), utc("2026-12-25T18:00:00"));
  assert.equal(nl("2026-12-25T18:30:15"), utc("2026-12-25T18:30:15"));
  assert.equal(nl("2026-12-25T18:30:00.25"), utc("2026-12-25T18:30:00.25"));
  assert.equal(nl("2026-12-25 18:30", { zone: "Europe/Paris" }), "2026-12-25T18:30:00+01:00[Europe/Paris]");
  // an offset or Z is the instant itself, shown in the reference zone
  assert.equal(nl("2026-12-25T18:30:00Z"), utc("2026-12-25T18:30:00"));
  assert.equal(nl("2026-12-25T18:30:00+02:00"), utc("2026-12-25T16:30:00"));
  assert.equal(nl("2026-12-25 18:30-0530"), utc("2026-12-26T00:00:00"));
  // a bracketed zone is the zone of the result
  assert.equal(nl("2026-12-25T18:30:00+01:00[Europe/Paris]"), "2026-12-25T18:30:00+01:00[Europe/Paris]");
  assert.equal(nl("2026-12-25T18:30:00Z[Asia/Tokyo]"), "2026-12-26T03:30:00+09:00[Asia/Tokyo]");
  assert.equal(nl("2026-12-25 18:30 [europe/paris]"), "2026-12-25T18:30:00+01:00[Europe/Paris]");
  allNull(["2026-02-30", "2026-13-01", "2026-02-30 10:00", "2026-12-25 25:00", "2026-12-25T18:30+25:00", "2026-12-25T18:30[Not/AZone]", "2026-12-25[Europe/Paris]"]);
  assert.equal(parseNatural("2026-12-25 18:30", { now: Temporal.PlainDate.from("2026-10-14") }), null);
});

test("dates in words; without a year, the next time the date comes round", () => {
  assert.equal(nl("oct 20"), "2026-10-20");
  assert.equal(nl("20 oct"), "2026-10-20");
  assert.equal(nl("Oct. 20th"), "2026-10-20");
  assert.equal(nl("oct 14"), "2026-10-14"); // today counts
  assert.equal(nl("oct 13"), "2027-10-13");
  assert.equal(nl("feb 29"), "2028-02-29");
  assert.equal(nl("october 20th, 2027"), "2027-10-20");
  assert.equal(nl("3rd of March 2027"), "2027-03-03");
  assert.equal(nl("on the 3rd of may"), "2027-05-03");
  assert.equal(nl("Oct 20 at 9am"), utc("2026-10-20T09:00:00"));
  assert.equal(nl("9am on oct 20"), utc("2026-10-20T09:00:00"));
  assert.equal(nl("3rd of March 2027 noon"), utc("2027-03-03T12:00:00"));
  allNull(["feb 30", "feb 29 2027", "oct 0", "oct 32", "oct", "20", "oct 2027", "foo 20", "oct 20 27"]);
});

test("an answer outside Temporal's range is null, not a RangeError (#10)", () => {
  const utcNow = Temporal.ZonedDateTime.from("2026-06-15T10:00[UTC]");
  const at = (s, ref = utcNow) => parseNatural(s, { now: ref });
  for (const phrase of [
    "in 999999999 days",
    "999999999999 years ago",
    "in 9999999999 hours",
    "9999999999 weeks from now",
    "in 99999999999999999999 months",
    `in ${"9".repeat(400)} seconds`,
    "in 999999999 days at 9am",
  ]) {
    assert.equal(at(phrase), null, phrase);
  }
  // the last and first days Temporal can hold: a step past them has no answer
  const last = Temporal.ZonedDateTime.from("+275760-09-12T00:00[UTC]");
  for (const phrase of ["next monday", "next week", "next year", "day after tomorrow", "tomorrow 9am", "in 2 days"]) {
    assert.equal(at(phrase, last), null, phrase);
  }
  assert.equal(at("yesterday", last)?.toString(), "+275760-09-11");
  const first = Temporal.ZonedDateTime.from("-271821-04-20T12:00[UTC]");
  for (const phrase of ["last week", "last year", "3 days ago"]) assert.equal(at(phrase, first), null, phrase);
  assert.equal(at("tomorrow", first)?.toString(), "-271821-04-21");
  // in range: unchanged
  assert.equal(at("in 3 days")?.toString(), "2026-06-18");
  assert.equal(at("in 100000 years")?.toString(), "+102026-06-15");
  // a wrong option still throws
  assert.throws(() => parseNatural("in 3 days", { now: utcNow, zone: "Not/AZone" }), RangeError);
  assert.throws(() => parseNatural("next week", { now: utcNow, weekStart: "XX" }), /invalid weekday/);
  assert.throws(() => parseNatural("tomorrow", { now: 1e30 }), RangeError);
});
