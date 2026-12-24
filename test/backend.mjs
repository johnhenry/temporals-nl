// The backend option and chronoBackend (#3).
import { test } from "node:test";
import assert from "node:assert/strict";
import "temporal-polyfill/global";
import * as chrono from "chrono-node";
import { Interval } from "@johnhenry/temporals";
import { parseNatural } from "../index.mjs";
import { chronoBackend } from "@johnhenry/temporals-nl/backend/chrono";

const now = Temporal.ZonedDateTime.from("2026-06-30T09:00[America/New_York]"); // a Tuesday
const backend = chronoBackend(chrono);
const read = (s, opts) => parseNatural(s, { now, backend, ...opts })?.toString() ?? null;

test("a backend is asked only when the built-in parser returns null", () => {
  const asked = [];
  const spy = (text, context) => {
    asked.push([text, context.now.toString()]);
    return undefined;
  };
  assert.equal(read("tomorrow", { backend: spy }), "2026-07-01");
  assert.equal(read("this weekend", { backend: spy }), "2026-07-04/2026-07-06");
  assert.deepEqual(asked, []);
  assert.equal(parseNatural(" Whenever ", { now, zone: "UTC", backend: spy }), null); // undefined is null
  assert.deepEqual(asked, [[" Whenever ", "2026-06-30T13:00:00+00:00[UTC]"]]);
  assert.equal(parseNatural(42, { now, backend: spy }), null);
  assert.equal(asked.length, 1);
});

test("what a backend returns is what parseNatural returns; a backend that is not a function throws", () => {
  const day = Temporal.PlainDate.from("2030-01-01");
  assert.equal(parseNatural("someday", { now, backend: () => day }), day);
  assert.throws(() => read("someday", { backend: "chrono" }), TypeError);
  assert.throws(() => chronoBackend({}), TypeError);
});

test("without a backend the long tail is null, as before", () => {
  for (const phrase of ["a couple of days ago", "tonight at 8", "10 - 12 August"]) assert.equal(parseNatural(phrase, { now }), null);
});

test("chrono: a PlainDate without a certain time", () => {
  assert.equal(read("a couple of days ago"), "2026-06-28");
  assert.equal(read("7/4/2026"), "2026-07-04");
  assert.equal(read("tomorrow evening"), "2026-07-01"); // chrono only guesses the hour
});

test("chrono: a ZonedDateTime in the zone with a certain one", () => {
  assert.equal(read("tonight at 8"), "2026-06-30T20:00:00-04:00[America/New_York]");
  assert.equal(read("tonight at 8", { zone: "Asia/Tokyo" }), "2026-06-30T20:00:00+09:00[Asia/Tokyo]");
  assert.equal(read("5 minutes later"), "2026-06-30T09:05:00-04:00[America/New_York]");
  // the offset of the day itself, not of now
  assert.equal(read("Saturday, December 5, 2026 5:15pm"), "2026-12-05T17:15:00-05:00[America/New_York]");
  assert.equal(read("5pm EST tomorrow"), "2026-07-01T18:00:00-04:00[America/New_York]");
});

test("chrono: a range of dates is half-open, a range of times is null", () => {
  const range = parseNatural("10 - 12 August", { now, backend });
  assert.ok(range instanceof Interval);
  assert.equal(range.toString(), "2026-08-10/2026-08-13");
  assert.equal(read("10 August 3pm - 5pm"), null);
});

test("chrono: a phrase it reads only a part of, or not at all, is null", () => {
  for (const phrase of ["dinner tomorrow with bob", "three days from tuesday", "gibberish", "", "31 feb 2027", "in 999999999 days"]) {
    assert.equal(read(phrase), null, phrase);
  }
});

test("chrono: a PlainDate now has no clock, so times are null", () => {
  const date = Temporal.PlainDate.from("2026-06-30");
  assert.equal(read("a couple of days ago", { now: date }), "2026-06-28");
  assert.equal(read("tonight at 8", { now: date }), null);
});

test("chrono: options and a language of chrono's own", () => {
  assert.equal(read("vorgestern", { backend: chronoBackend(chrono.de) }), "2026-06-28");
  // the coming Monday, unless chrono is told to take the nearest
  assert.equal(read("monday morning"), "2026-07-06");
  assert.equal(read("monday morning", { backend: chronoBackend(chrono, { forwardDate: false }) }), "2026-06-29");
});
