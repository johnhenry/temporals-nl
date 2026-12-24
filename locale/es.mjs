/**
 * Spanish words and phrase forms for `parseNatural(text, { locale: es })`. Accents are optional in the text.
 *
 * @type {import("../index.mjs").Locale}
 * @example
 * import es from "@johnhenry/temporals-nl/locale/es";
 * parseNatural("el próximo viernes a las 9", { locale: es });   // → Temporal.ZonedDateTime
 */
const es = {
  ignoreAccents: true,
  weekdays: {
    lunes: 1, lun: 1,
    martes: 2, mar: 2,
    "miércoles": 3, "mié": 3,
    jueves: 4, jue: 4,
    viernes: 5, vie: 5,
    "sábado": 6, "sáb": 6,
    domingo: 7, dom: 7,
  },
  months: {
    enero: 1, ene: 1, febrero: 2, feb: 2, marzo: 3, mar: 3, abril: 4, abr: 4, mayo: 5, may: 5, junio: 6, jun: 6,
    julio: 7, jul: 7, agosto: 8, ago: 8, septiembre: 9, setiembre: 9, sep: 9, sept: 9, octubre: 10, oct: 10,
    noviembre: 11, nov: 11, diciembre: 12, dic: 12,
  },
  units: {
    "año": "years", "años": "years",
    mes: "months", meses: "months",
    semana: "weeks", semanas: "weeks", sem: "weeks",
    "día": "days", "días": "days", d: "days",
    hora: "hours", horas: "hours", h: "hours",
    minuto: "minutes", minutos: "minutes", min: "minutes", m: "minutes",
    segundo: "seconds", segundos: "seconds", seg: "seconds", s: "seconds",
    milisegundo: "milliseconds", milisegundos: "milliseconds", ms: "milliseconds",
  },
  periods: { semana: "week", mes: "month", "año": "year" },
  relatives: {
    "próximo": "next", "próxima": "next", siguiente: "next", "que viene": "next",
    pasado: "last", pasada: "last", "último": "last", "última": "last",
    este: "this", esta: "this",
  },
  ordinals: {
    primer: 1, primero: 1, segundo: 2, tercer: 3, tercero: 3, cuarto: 4, quinto: 5, "último": -1,
  },

  lead: "el|la|los|las",
  filler: "a|al|el|la|los|las|de|del|@",
  at: "a las|a la|las|al|a|@",
  noon: "mediodía",
  midnight: "medianoche",
  dayparts: {
    "am": (hour) => hour % 12,
    "a.m.": (hour) => hour % 12,
    "a. m.": (hour) => hour % 12,
    "pm": (hour) => (hour % 12) + 12,
    "p.m.": (hour) => (hour % 12) + 12,
    "p. m.": (hour) => (hour % 12) + 12,
    // "las 12 de la mañana" is noon to some and midnight to others: not read
    "de la mañana": (hour) => (hour === 12 ? null : hour),
    "de la madrugada": (hour) => (hour === 12 ? 0 : hour <= 6 ? hour : null),
    "de la tarde": (hour) => (hour === 12 ? 12 : hour <= 8 ? hour + 12 : null),
    "de la noche": (hour) => (hour === 12 ? 0 : hour >= 7 ? hour + 12 : null),
  },

  one: "una?",
  half: "medi[oa]",
  and: "y",
  andAHalf: "y medi[oa]",
  businessDays: "días? (?:hábil(?:es)?|laborables?)",

  forms: {
    today: ["hoy"],
    tomorrow: ["mañana"],
    yesterday: ["ayer"],
    dayAfterTomorrow: ["pasado mañana"],
    dayBeforeYesterday: ["anteayer|antes de ayer"],
    now: ["ahora(?: mismo)?"],
    period: ["{relative} {period}", "{period} {relative}"],
    weekday: ["{relative} {weekday}", "{weekday} {relative}", "{weekday}"],
    ahead: ["(?:en|dentro de) {duration}", "{duration} a partir de ahora"],
    ago: ["hace {duration}", "{duration} atrás"],
    date: ["{day}(?:º|ro)? (?:de )?{month}\\.?(?:,? (?:del? )?{year})?"],
    nextBusinessDay: ["(?:próximo|siguiente) día (?:hábil|laborable)"],
    lastBusinessDay: ["último día (?:hábil|laborable)", "día (?:hábil|laborable) anterior"],
    // before `end`: "fin de semana" is the weekend, "fin de la semana" its last day
    weekend: ["(?:{relative} )?fin de semana", "fin de semana {relative}"],
    nextSpan: ["(?:próximos|próximas|siguientes) {count} {unit}"],
    lastSpan: ["(?:últimos|últimas|pasados|pasadas) {count} {unit}"],
    ordinal: ["{ordinal} (?:{weekday}|día) del? {scope}"],
    start: ["(?:principios?|inicios?|comienzos?) del? {scope}"],
    end: ["(?:fin|final|finales) del? {scope}"],
    after: ["{duration} (?:después|a partir) del? {anchor}"],
    before: ["{duration} antes del? {anchor}"],
  },
  scopes: [
    "(?:el |la )?(?:{relative} )?{period}",
    "(?:el |la )?{period} {relative}",
    "{month}(?: (?:del? )?{year})?",
    "{year}",
  ],
};

export default es;
