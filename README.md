# @johnhenry/temporals-nl

> **Renamed.** This package was previously published as the unscoped `temporals-nl`. It is now `@johnhenry/temporals-nl` and depends on `@johnhenry/temporals`. See [Migrating from `temporals-nl`](#migrating-from-temporals-nl).

Natural-language date parsing — a **separate extension** that wraps
[`@johnhenry/temporals`](https://github.com/johnhenry/temporals).

It lives outside the core on purpose: NL parsing is fuzzy, locale-heavy, and a
fundamentally different concern from `temporals`' deterministic time generation.
Keeping it here means the core stays lean and this can evolve (or be swapped for
a heavier parser like `chrono`) independently.

## Install

```sh
npm install @johnhenry/temporals-nl
```

Requires **Node >= 26** (the same floor as `@johnhenry/temporals`, which this wraps), where
`Temporal` is built in. In a browser or runtime without a global `Temporal`, load a polyfill
first (`temporal-polyfill` is installed as a dependency) — the parser reads `globalThis.Temporal`.

## Usage

```js
import "temporal-polyfill/global"; // only where there is no native Temporal (e.g. older browsers)
import { parseNatural } from "@johnhenry/temporals-nl";

parseNatural("next monday");     // → Temporal.PlainDate
parseNatural("in 2 hours");      // → Temporal.ZonedDateTime
parseNatural("3 weeks ago");     // → Temporal.PlainDate
parseNatural("this year");       // → Temporal.PlainDate (uses temporals' startOf)
parseNatural("this weekend");    // → Interval of PlainDates, [Saturday, Monday)
parseNatural("gibberish");       // → null

// Inject a reference clock — great for tests / deterministic parsing:
parseNatural("tomorrow", { now: Temporal.Now.zonedDateTimeISO("America/New_York") });
```

## API

### `parseNatural(text, options?)`

Parse a natural-language phrase into a Temporal value.

**Returns** a `Temporal.PlainDate` for date phrases, a `Temporal.ZonedDateTime`
for phrases with a time of day, time-relative phrases (and `"now"`), an
[`Interval`](https://github.com/johnhenry/temporals) of `PlainDate`s for ranges (`this weekend`,
`next 3 days`), or `null` when
the phrase isn't recognised or its answer is a date or time Temporal cannot hold
(`in 999999999 days`). It never throws for what `text` says, only for a wrong option.

**`options`**

| option | type | default | meaning |
| --- | --- | --- | --- |
| `now` | `Temporal.ZonedDateTime \| Temporal.Instant \| Date \| number` | current instant | Reference "now"; inject for deterministic parsing/tests. An `Instant`, `Date` or epoch-ms number is read in `zone` |
| `zone` | `string` | `now`'s own zone, else the system zone | IANA zone the wall clock means (`9am`, `today`). A `ZonedDateTime` `now` is moved into it. Throws `RangeError` if it isn't a zone |
| `timeZone` | `string` | system zone | Older spelling of `zone`; used only when `zone` is absent and `now` carries no zone |
| `weekStart` | `"MO"…"SU"` or `0`…`7` | `"MO"` | Week start for `this/next/last week` (numbers: 1 = Monday … 6 = Saturday, 0 or 7 = Sunday) |
| `keepTime` | `boolean` | `false` | `in 2 days`, `3 weeks from now`, `1 month ago` (whole days and larger) keep the clock of `now`: a `ZonedDateTime` at its wall-clock time in `zone`. Other phrases are unchanged, and so is everything when `now` is a `PlainDate` |
| `calendar` | `BusinessCalendar` | Monday to Friday, no holidays | What `in 3 business days` counts, from `@johnhenry/temporals/business` |
| `locale` | a table | English | The language of `text`: see [Other languages](#other-languages) |
| `backend` | `(text, { now }) => value \| null` | none | Asked only when the built-in parser returns `null`: see [chrono-node](#chrono-node-for-the-long-tail) |

A full, generated API reference lives at
**https://johnhenry.github.io/temporals-nl/** (`npm run docs` builds it locally).

## Grammar

Case-insensitive; extra whitespace is tolerated.

| Pattern | Example | Result type |
| --- | --- | --- |
| `today` / `tomorrow` (`tmrw`) / `yesterday` | `tomorrow` | `PlainDate` |
| `the day after tomorrow` / `the day before yesterday` | `day after tomorrow` | `PlainDate` |
| `now` | `now` | `ZonedDateTime` |
| `next\|last\|this <weekday>` | `next monday` | `PlainDate` |
| bare `<weekday>` or `this <weekday>` (the coming one; today counts) | `friday`, `this friday` | `PlainDate` |
| `next\|last\|this week\|month\|year` | `last month` | `PlainDate` |
| `in <duration>` / `<duration> from now` | `in 3 days`, `in 1h30m`, `3 hours from now` | whole days and larger → `PlainDate`; anything smaller → `ZonedDateTime` |
| `<duration> ago` | `2 weeks ago`, `an hour and a half ago` | as above |
| ISO date | `2026-12-25` | `PlainDate` |
| date in words | `oct 20`, `20 oct`, `october 20th, 2027`, `3rd of March 2027` | `PlainDate` |
| ISO date-time | `2026-12-25 18:30`, `2026-12-25T18:30:00+02:00`, `2026-12-25T18:30:00Z[Asia/Tokyo]` | `ZonedDateTime` |
| time of day alone (its next occurrence) | `9am`, `9:30pm`, `17:45`, `9:15:30`, `noon`, `midnight`, `at 9` | `ZonedDateTime` |
| day + time, either order | `tomorrow 9am`, `9am tomorrow`, `next friday 3pm`, `at 5pm on friday` | `ZonedDateTime` |
| whole days or larger, or a date, plus a time | `in 2 days at 9am`, `oct 20 at 9am` | `ZonedDateTime` |
| `<nth\|last> <weekday\|day> of <period>` | `first monday of next month`, `last day of month`, `3rd friday of march 2027` | `PlainDate` |
| `beginning\|start\|end of <period>` | `end of week`, `beginning of next year`, `end of june` | `PlainDate` (`end`: the last day) |
| `<duration> from\|after\|before <day>` | `2 weeks from tuesday`, `3 days after oct 20` | `PlainDate` (whole days and larger only) |
| business (or `working`) days | `in 3 business days`, `2 business days ago`, `5 business days after friday`, `next business day` | `PlainDate` |
| `this\|next\|last weekend` | `this weekend` | `Interval<PlainDate>`, `[Saturday, Monday)` |
| `next\|last\|past <n> <days or larger>` | `next 3 days`, `last 2 weeks` | `Interval<PlainDate>` |

A `<period>` is `week`, `month` or `year` (with `this`, `next` or `last`), a month with or without a year,
or a year. In a month without a year, the day is the next one to come round (today counts). A single day
from this table can take a time (`last day of the month at 5pm`); a range cannot.

Ranges are half-open, like every `Interval` in `temporals`: `end` is the day *after* the last one. `next 3 days`
starts today and ends at `in 3 days`; `last 3 days` starts at `3 days ago` and ends at today. `this weekend` is
the one going on or else the coming one, and `next weekend` is a week after it. If your code expects a single
point, check for `value instanceof Interval` (from `@johnhenry/temporals`).

A duration is one or more `<number> <unit>` parts (`1 hour 30 minutes`, `1h30m`, `1.5 hours`), or uses
`a`, `an`, `half a`, `half an` and `… and a half`. Units: `ms` `second` `minute` `hour` `day` `week`
`month` `year` and short forms (`s` `sec` `m` `min` `h` `hr` `d` `w` `wk` `mo` `y` `yr`). Months and
years must be whole numbers.

A date in words without a year is the next time it comes round (today counts). In an ISO date-time an
offset or `Z` fixes the instant, a bracketed zone is the zone of the result, and without either offset
or bracket it is the wall clock of `zone`.

This is deliberately a **starter** grammar: the words are in [`locale/en.mjs`](locale/en.mjs), what they
mean in [`index.mjs`](index.mjs).

## Business days

```js
import { BusinessCalendar, usFederalHolidays } from "@johnhenry/temporals/business";

const calendar = new BusinessCalendar({ holidays: usFederalHolidays() });
parseNatural("in 3 business days", { calendar });
```

A phrase can count at most 10000 business days; more is `null`.

## Other languages

Spanish is included. A locale replaces English for that call:

```js
import es from "@johnhenry/temporals-nl/locale/es";

parseNatural("el próximo viernes a las 9", { locale: es });   // → Temporal.ZonedDateTime
parseNatural("en 3 días hábiles", { locale: es });            // → Temporal.PlainDate
```

A locale is a plain object, so you can write your own or change a copy of this one. The fields are described
under `Locale` in the API reference, and [`locale/es.mjs`](locale/es.mjs) is a complete example.

## chrono-node for the long tail

[chrono-node](https://github.com/wanasit/chrono) is an optional peer dependency. As a backend it is asked only
about phrases the built-in parser returns `null` for, so nothing the built-in parser reads changes:

```sh
npm install chrono-node
```

```js
import * as chrono from "chrono-node";
import { chronoBackend } from "@johnhenry/temporals-nl/backend/chrono";

const backend = chronoBackend(chrono);
parseNatural("a couple of days ago", { backend });   // → Temporal.PlainDate
parseNatural("tonight at 8", { backend });           // → Temporal.ZonedDateTime
parseNatural("10 - 12 August", { backend });         // → Interval<PlainDate>, end is 13 August
```

The result is a `PlainDate` unless the phrase has a definite time of day (`tomorrow evening` has not). A range
of times, or a phrase chrono reads only a part of (`dinner tomorrow with bob`), is `null`. A backend is any
function `(text, { now }) => value | null`, so you can write your own.

## Relationship to `temporals`

Depends on `@johnhenry/temporals` (range `^0.2.0 || ^0.3.0 || ^0.4.0`; Node >=26, the same floor as
`temporals` itself) and uses its `startOf` for period boundaries, `Interval` for ranges and
`BusinessCalendar` for business days. It is tested against 0.2, 0.3 and 0.4. It is **not** a replacement for `temporals` — it's
a thin, opinionated convenience layer on top.

## Develop

```sh
npm install        # @johnhenry/temporals + temporal-polyfill from npm
npm test           # node:test suite
npm run examples   # run examples/*.mjs
npm run docs       # generate the TypeDoc API reference into docs/
```

## Migrating from `temporals-nl`

The unscoped `temporals-nl` package (0.0.x) is deprecated. To migrate:

```sh
npm uninstall temporals-nl temporals
npm install @johnhenry/temporals-nl
```

and update imports:

```diff
-import { parseNatural } from "temporals-nl";
+import { parseNatural } from "@johnhenry/temporals-nl";
```

Behaviour of `parseNatural` is unchanged. Other changes: it now depends on
`@johnhenry/temporals` (replacing the deprecated unscoped `temporals`
`0.0.x`) and requires Node >=26, matching the rest of the family.
