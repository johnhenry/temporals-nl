# Changelog

## Unreleased

- New phrases (#7), all of which returned `null` before:
  - ISO dates and date-times, with a space or `T`, an offset or `Z`, and/or a bracketed zone.
  - Dates in words: `oct 20`, `20 oct`, `october 20th, 2027`, `3rd of March 2027` (without a year, the next one).
  - Compound, fractional and short durations: `in 1h30m`, `in 1.5 hours`, `in 30s`, `in half an hour`,
    `an hour and a half ago`.
  - `<duration> from now`, `the day after tomorrow`, `the day before yesterday`, `tmrw`.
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
