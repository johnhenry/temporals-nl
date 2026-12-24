// The locale option and the Spanish table (#3).
import { test } from "node:test";
import assert from "node:assert/strict";
import "temporal-polyfill/global";
import { parseNatural } from "../index.mjs";
import en from "../locale/en.mjs";
import es from "@johnhenry/temporals-nl/locale/es";

const now = Temporal.ZonedDateTime.from("2026-06-30T09:00[America/New_York]"); // a Tuesday
const read = (s, opts) => parseNatural(s, { now, locale: es, ...opts })?.toString() ?? null;
/** Spanish phrases and the English ones they must agree with. */
const same = (pairs) => {
  for (const [spanish, english] of Object.entries(pairs)) {
    const expected = parseNatural(english, { now });
    assert.ok(expected, english);
    assert.equal(read(spanish), expected.toString(), `${spanish} = ${english}`);
  }
};

test("es: days and weekdays", () => {
  same({
    hoy: "today", "mañana": "tomorrow", ayer: "yesterday", "pasado mañana": "day after tomorrow",
    anteayer: "day before yesterday", "antes de ayer": "day before yesterday", ahora: "now",
    lunes: "monday", "el miércoles": "wednesday", "este viernes": "this friday", "el próximo lunes": "next monday",
    "el lunes que viene": "next monday", "el viernes pasado": "last friday",
  });
});

test("es: accents and case are optional", () => {
  same({ MANANA: "tomorrow", "El Miercoles": "wednesday", "proximo sabado": "next saturday", "man\u0303ana": "tomorrow" });
});

test("es: periods, their edges and ordinals", () => {
  same({
    "la semana que viene": "next week", "la próxima semana": "next week", "el mes pasado": "last month", "este año": "this year",
    "principios de año": "beginning of year", "fin de mes": "end of month", "fin de la semana": "end of week",
    "final del próximo mes": "end of next month", "fin de marzo de 2027": "end of march 2027",
    "el primer lunes del próximo mes": "first monday of next month", "último día del mes": "last day of the month",
    "tercer viernes de marzo de 2027": "3rd friday of march 2027",
  });
});

test("es: durations", () => {
  same({
    "en 3 días": "in 3 days", "dentro de 2 horas": "in 2 hours", "en una hora y media": "in an hour and a half",
    "en media hora": "in half an hour", "hace 3 semanas": "3 weeks ago", "1 hora y 30 minutos atrás": "1h30m ago",
    "2 semanas después del martes": "2 weeks after tuesday", "3 días antes del 3 de julio": "3 days before july 3",
  });
});

test("es: dates and times", () => {
  same({
    "3 de marzo de 2027": "march 3 2027", "3 marzo": "march 3", "1º de enero": "january 1", "2026-12-25": "2026-12-25",
    "a las 9": "at 9", "mañana a las 9": "tomorrow at 9", "a las 9 de la mañana": "9am", "mañana a las 9 de la mañana": "tomorrow 9am",
    "viernes a las 5 de la tarde": "friday 5pm", "a las 10 de la noche": "10pm", "las 12 de la noche": "midnight",
    "mediodía": "noon", "mañana al mediodía": "tomorrow at noon", "9 p. m.": "9pm", "3 de julio a las 17:45": "july 3 17:45",
  });
  assert.equal(read("a las 12 de la mañana"), null); // noon or midnight, depending on who says it
});

test("es: ranges and business days; fin de semana is the weekend", () => {
  same({
    "este fin de semana": "this weekend", "fin de semana": "weekend", "el próximo fin de semana": "next weekend",
    "el fin de semana pasado": "last weekend", "los próximos 3 días": "next 3 days", "las últimas 2 semanas": "last 2 weeks",
    "en 3 días hábiles": "in 3 business days", "el próximo día hábil": "next business day",
    "un día laborable antes del 3 de julio": "1 business day before july 3",
  });
});

test("a locale replaces English, and English stays the default", () => {
  assert.equal(read("tomorrow"), null);
  assert.equal(parseNatural("hoy", { now }), null);
  assert.equal(read("tomorrow", { locale: undefined }), "2026-07-01");
  assert.equal(read("tomorrow", { locale: null }), "2026-07-01");
});

test("the other options work with a locale", () => {
  assert.equal(read("en 2 días", { keepTime: true }), "2026-07-02T09:00:00-04:00[America/New_York]");
  assert.equal(read("fin de la semana", { weekStart: "SU" }), "2026-07-04");
});

test("a table of the caller's own", () => {
  const locale = { ...en, weekdays: { "понедельник": 1, "c++ day": 2 }, forms: { tomorrow: ["завтра"], weekday: en.forms.weekday } };
  assert.equal(read("Завтра", { locale }), "2026-07-01");
  assert.equal(read("next понедельник", { locale }), "2026-07-06");
  assert.equal(read("next c++ day", { locale }), "2026-07-07");
  assert.equal(read("today", { locale }), null); // a form left out is not read
});

test("a locale that is not a table throws", () => {
  assert.throws(() => read("hoy", { locale: "es" }), TypeError);
  assert.throws(() => read("hoy", { locale: {} }), TypeError);
  assert.throws(() => read("hoy", { locale: { ...es, forms: { todya: ["hoy"] } } }), /unknown form "todya"/);
});
