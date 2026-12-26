# Changelog

## 0.3.1

- `@johnhenry/temporals` range is now `^0.2.0 || ^0.3.0 || ^0.4.0`. With 0.3.0, a project on temporals 0.4.0 got a
  second copy of temporals. Nothing else changes.

## 0.3.0

- New phrases (#7), all of which returned `null` before:
  - ISO dates and date-times, with a space or `T`, an offset or `Z`, and/or a bracketed zone.
  - Dates in words: `oct 20`, `20 oct`, `october 20th, 2027`, `3rd of March 2027` (without a year, the next one).
  - Compound, fractional and short durations: `in 1h30m`, `in 1.5 hours`, `in 30s`, `in half an hour`,
    `an hour and a half ago`.
  - `<duration> from now`, `the day after tomorrow`, `the day before yesterday`, `tmrw`.
- More phrases (#2), all of which returned `null` before:
  - Ranges: `this weekend`, `next 3 days`, `last 2 weeks`. They return a half-open `Interval<PlainDate>` from
    `@johnhenry/temporals`, a new kind of result: code that expects a single point must check for it.
  - `first monday of next month`, `last day of month`, `end of week`, `beginning of next year`.
  - `2 weeks from tuesday`, `3 days after oct 20`, `a week before friday`.
  - `in 3 business days`, `next business day`, with a `calendar` option for holidays and other weekends.
- New option `keepTime` (#7): `in 2 days`, `3 weeks from now` and `1 month ago` keep the clock of `now` and return
  a `ZonedDateTime`. Off by default.
- New option `locale` (#3), and Spanish as `@johnhenry/temporals-nl/locale/es`.
- New option `backend` (#3): a second parser for phrases the built-in one returns `null` for, with
  `@johnhenry/temporals-nl/backend/chrono` for `chrono-node` (an optional peer dependency).
- `@johnhenry/temporals` range is now `^0.2.0 || ^0.3.0` (0.3.0 was outside the old range; 0.1 is dropped).
- Fixed: `in 3 constructor` (a word every JavaScript object has, as a unit) returns `null` instead of throwing a `TypeError`.
- Fixed (#10): a phrase whose answer is outside the dates and times Temporal can hold (`in 999999999 days`,
  `999999999999 years ago`, `in 9999999999 hours`) returns `null` instead of throwing a `RangeError`.
  Wrong options (`zone`, `now`, `weekStart`) throw as before.

## 0.2.0

- Times of day (#5): `9am`, `9:30pm`, `17:45`, `9:15:30`, `noon`, `midnight`, `at 9`, alone (their next
  occurrence) or with a day phrase in either order (`tomorrow 9am`, `9am tomorrow`, `next friday 3pm`,
  `in 2 days at 9am`). They return a `Temporal.ZonedDateTime`, correct across daylight saving changes
  (a skipped time lands past the jump, a repeated one is its first reading).
- New `zone` option (the zone the wall clock means; moves a `ZonedDateTime` `now`). `now` also accepts a
  `Temporal.Instant`, a `Date` or epoch milliseconds. `weekStart` also accepts `0`-`7` (0 and 7 are Sunday).
- Changed: `this <weekday>` is now the coming one, today included (same as a bare weekday), instead of
  the weekday within the current week.
- `@johnhenry/temporals` range widened to `^0.1.0 || ^0.2.0` (0.2.0 is outside `^0.1.0`). Node >=26
  stays: it is `temporals`' own floor. README no longer suggests Node < 22.

## 0.1.0

- Renamed to `@johnhenry/temporals-nl`; depends on `@johnhenry/temporals`.
