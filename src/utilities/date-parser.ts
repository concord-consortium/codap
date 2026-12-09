import { DateOrder } from "./date-order"
import { isStdISODateString, parseStdISODateString } from "./date-iso-utils"
import { isFiniteNumber, isValueEmpty } from "./math-utils"
import { t } from "./translation/translate"

/**
 * parseDate - Parses dates in a uniform manner across browser
 *
 * Has two modes: strict (default) and loose
 *
 * In strict mode recognizes year, month or year, month, day iso calendar date
 * or date/time strings (not just year) and local dates and date/time strings.
 * In loose mode recognizes all iso calendar dates and iso date-time strings and
 * a variety of date and date/time formats.
 *
 * Recognized in strict mode or loose mode, en/US locale:
 *   * 2019-05
 *   * 2019-05-25
 *   * 2019-05-25 10:04Z
 *   * 2019-05-25T10:04Z
 *   * 2019-05-25T10:04:03+01:00
 *   * 2019-05-25T10:04:03.123+01:00
 *   * 5/25/2019
 *   * 5/25/2019 10:04
 *   * 5/25/2019 10:04am
 *   * 5/25/2019 10:04:32.123 AM
 *
 * Recognized in loose mode
 *   * 2019
 *   * 2019.05.25
 *   * 25 Oct 2019
 *   * Oct 25, 2019
 *   * Oct. 25, 2019
 *   * October 25, 2019
 * Not recognized as dates
 *   * relative dates (e.g. today, tomorrow, next week)
 *   * anniversary dates (e.g. June 5)
 *   * out of range dates (e.g. June 32, 2019)
 */

type GroupMap = Record<string, number>

type DateSpec = {
  year: number
  month: number
  day: number
  hour: number
  min: number
  sec: number
  subsec: number
  // explicit offset from UTC in minutes; when undefined the date is interpreted as local
  tzOffsetMinutes?: number
}

const timePart = '(\\d\\d?)(?::(\\d\\d?)(?::(\\d\\d)(?:\\.(\\d+))?)?)?'

const monthsFull = [
  'DG.Formula.DateLongMonthJanuary',
  'DG.Formula.DateLongMonthFebruary',
  'DG.Formula.DateLongMonthMarch',
  'DG.Formula.DateLongMonthApril',
  'DG.Formula.DateLongMonthMay',
  'DG.Formula.DateLongMonthJune',
  'DG.Formula.DateLongMonthJuly',
  'DG.Formula.DateLongMonthAugust',
  'DG.Formula.DateLongMonthSeptember',
  'DG.Formula.DateLongMonthOctober',
  'DG.Formula.DateLongMonthNovember',
  'DG.Formula.DateLongMonthDecember'
].map(function (m) { return t(m).toLowerCase() })

const monthsAbbr = [
  'DG.Formula.DateShortMonthJanuary',
  'DG.Formula.DateShortMonthFebruary',
  'DG.Formula.DateShortMonthMarch',
  'DG.Formula.DateShortMonthApril',
  'DG.Formula.DateShortMonthMay',
  'DG.Formula.DateShortMonthJune',
  'DG.Formula.DateShortMonthJuly',
  'DG.Formula.DateShortMonthAugust',
  'DG.Formula.DateShortMonthSeptember',
  'DG.Formula.DateShortMonthOctober',
  'DG.Formula.DateShortMonthNovember',
  'DG.Formula.DateShortMonthDecember'
].map(function (m) { return t(m).toLowerCase() })

const daysOfWeek = [
  "DG.Formula.DateLongDaySunday",
  "DG.Formula.DateLongDayMonday",
  "DG.Formula.DateLongDayTuesday",
  "DG.Formula.DateLongDayWednesday",
  "DG.Formula.DateLongDayThursday",
  "DG.Formula.DateLongDayFriday",
  "DG.Formula.DateLongDaySaturday",
].map(function (dow) { return t(dow).toLowerCase() })

const daysOfWeekAbbr = [
  "DG.Formula.DateShortDaySunday",
  "DG.Formula.DateShortDayMonday",
  "DG.Formula.DateShortDayTuesday",
  "DG.Formula.DateShortDayWednesday",
  "DG.Formula.DateShortDayThursday",
  "DG.Formula.DateShortDayFriday",
  "DG.Formula.DateShortDaySaturday",
].map(function (dow) { return t(dow).toLowerCase() })

const monthsProperAbbrRE = monthsAbbr.map(function (str) { return `${str  }\\.` })
const monthsProperAbbr = monthsAbbr.map(function (str) { return `${str  }.` })
// const ordinals='0th,1st,2nd,3rd,4th,5th,6th,7th,8th,9th'
const monthsArray = monthsAbbr.concat(monthsProperAbbr, monthsFull)
const monthsArrayRE = monthsAbbr.concat(monthsProperAbbrRE, monthsFull)
const daysOfWeekArray = daysOfWeek.concat(daysOfWeekAbbr)

// yyyy-MM-dd hh:mm:ss.SSSZ
const isoDateTimeRE =
  // eslint-disable-next-line @stylistic/max-len
  /^(\d{4})-([01]\d)(?:-([0-3]\d)(?:[T ]([0-2]\d)(?::([0-5]\d)(?::([0-5]\d)(?:[.,](\d+))?)?)?(Z|(?:[+-]\d\d:?\d\d?)| ?[a-zA-Z]{1,4}T)?)?)?$/
const isoDateTimeGroupMap = { year: 1, month: 2, day: 3, hour: 4, min: 5, sec: 6, subsec: 7, timezone: 8 }

// MM/dd/yyyy hh:mm:ss.SSS PM, dd/MM/yyyy hh:mm:ss.SSS PM, and the same with "." or "-" separators.
// The separator is captured and back-referenced so all three parts use the same one. Two-digit years are
// limited by isAllowedNumericForm. Which of the first two parts is the month depends on the date order.
// eslint-disable-next-line @stylistic/max-len
const localDateTimeRE = /^(\d{1,2})([/.-])(\d{1,2})\2(\d{4}|\d{2})(?:,? (\d\d?)(?::(\d\d?)(?::(\d\d)(?:\.(\d+))?)?)?(?: ?(am|pm|AM|PM))?)?$/
const localDateTimeGroupMaps: Record<DateOrder, GroupMap> = {
  mdy: { year: 4, month: 1, day: 3, hour: 5, min: 6, sec: 7, subsec: 8, ampm: 9 },
  dmy: { year: 4, month: 3, day: 1, hour: 5, min: 6, sec: 7, subsec: 8, ampm: 9 }
}
const localDateTimeGroupMap = localDateTimeGroupMaps.mdy

// a numeric date such as "1.2.10" at the start of a value, whether or not it is a valid one
const numericDatePrefixRE = /^(\d{1,2})([/.-])(\d{1,2})\2(\d{2}|\d{4})(?!\d)([^]*)$/

// A two-digit year is allowed with "/", and with "." when the day and month are zero-padded ("01.10.24", the
// short date format of German, Czech and Ukrainian), which three-part numbers such as "1.2.10" rarely are.
function isAllowedNumericForm(first: string, separator: string, second: string, year: string) {
  if (separator === "/" || year.length === 4) return true
  return separator === "." && first.length === 2 && second.length === 2
}

// returns the match for a value in a numeric date format, or null if it isn't one
function matchNumericFormat(value: string) {
  const match = value.match(localDateTimeRE)
  return match && isAllowedNumericForm(match[1], match[2], match[3], match[4]) ? match : null
}

// true if the month is 1-12 and the day exists in that month of the year (so numeric dates never roll over)
function isValidMonthDay(year: string, month: number, day: number) {
  if (month < 1 || month > 12 || day < 1) return false
  return day <= dateWithFullYear(yearFromText(year), month, 0).getDate()
}

// returns the match for a numeric date of the specified order, or null if the value is not one or has a month
// or day that doesn't exist
function matchNumericDate(value: string, order: DateOrder) {
  const match = matchNumericFormat(value)
  if (!match) return null
  const groups = localDateTimeGroupMaps[order]
  return isValidMonthDay(match[groups.year], Number(match[groups.month]), Number(match[groups.day])) ? match : null
}

// Returns the value to hand to the built-in parser, which reads numeric dates month-first, or null if the value
// starts with a numeric date that the order rejects (a month or day that doesn't exist, or a two-digit year that
// isAllowedNumericForm rejects). A day-first date is rewritten month-first. Other values are trimmed and otherwise
// unchanged.
function prepareLooseValue(value: string, order: DateOrder) {
  const trimmed = value.trim()
  const match = trimmed.match(numericDatePrefixRE)
  if (!match) return trimmed
  const [, first, separator, second, year, rest] = match
  if (!isAllowedNumericForm(first, separator, second, year)) return null
  const [month, day] = order === "dmy" ? [second, first] : [first, second]
  if (!isValidMonthDay(year, Number(month), Number(day))) return null
  return order === "dmy" ? `${month}/${day}/${year}${rest}` : trimmed
}

// dd MMM, yyyy or MMM, yyyy
// eslint-disable-next-line @stylistic/max-len
const dateVar1 = new RegExp(`^(\\d\\d?) (${  monthsArrayRE.join('|')  }),? (\\d{4})(?: ${  timePart  }(?: (am|pm))?)?$`, 'i')
const dateVar1GroupMap = { year: 3, month: 2, day: 1, hour: 4, min: 5, sec: 6, subsec: 7, ampm: 8 }

// yyyy-mm-dd, yyyy.mm.dd, yyyy/mm/dd
// Require all three parts
const dateVar2 = new RegExp(`^(\\d{4})[./-](\\d\\d?)[./-](\\d\\d?)(?: ${  timePart  }(?: (am|pm|AM|PM))?)?$`)
const dateVar2GroupMap = { year: 1, month: 2, day: 3, hour: 4, min: 5, sec: 6, subsec: 7, ampm: 8 }

// MMM dd, yyyy or MMM yyyy
// eslint-disable-next-line @stylistic/max-len
const dateVar3 = new RegExp(`^(?:(?:${  daysOfWeekArray.join('|')  }),? )?(${  monthsArrayRE.join('|')  })(?: (\\d\\d?),)? (\\d{4})(?: ${  timePart  }(?: (am|pm))?)?$`, 'i')
const dateVar3GroupMap = { year: 3, month: 1, day: 2, hour: 4, min: 5, sec: 6, subsec: 7, ampm: 8 }

// 'hh:mm:ss AM/PM on dd/MM/yyyy'
const dateVar4 = /(\d\d?):(\d\d)(?::(\d\d))? (AM|PM) on (\d\d?)\/(\d\d?)\/(\d{4})/
const dateVar4GroupMap = { year: 5, month: 6, day: 7, hour: 1, min: 2, sec: 3, ampm: 4 }

// unix dates: Tue Jul  9 18:16:04 PDT 2019
// eslint-disable-next-line @stylistic/max-len
const unixDate = new RegExp(`^(?:(?:${  daysOfWeekAbbr.join('|')  }) )?(${  monthsAbbr.join('|')  }) ([ \\d]\\d) ([ \\d]\\d):(\\d\\d):(\\d\\d) ([A-Z]{3}) (\\d{4})$`, 'i')
const unixDateGroupMap = { year: 7, month: 1, day: 2, hour: 3, min: 4, sec: 5, timezone: 6 }

// new Date().toString(), most browsers
// eslint-disable-next-line @stylistic/max-len
const browserDate = new RegExp(`^(?:${  daysOfWeekAbbr.join('|')  }) (${  monthsAbbr.join('|')  }) (\\d\\d?),? (\\d{4})(?: ${  timePart  } (GMT(?:[+-]\\d{4})?(?: \\([\\w ]+\\))?))`, 'i')
const browserDateGroupMap = { year: 3, month: 1, day: 2, hour: 4, min: 5, sec: 6, subsec: 7, timezone: 8 }

// eslint-disable-next-line @stylistic/max-len
const utcDate = new RegExp(`^(?:${  daysOfWeekAbbr.join('|')  }),? (\\d\\d?) (${  monthsAbbr.join('|')  }) (\\d{4}) ${  timePart  } GMT$`, 'i')
const utcDateGroupMap = { year: 3, month: 2, day: 1, hour: 4, min: 5, sec: 6, subsec: 7, timezone: 8 }

// yyyy
const dateVarYearOnly = /^\d{4}$/
const dateVarYearOnlyGroupMap = { year: 0 }

// M/yyyy, the way the numeric date formats show a date at month precision. A month and year are written month first
// in either date order, so it needs no order.
const monthYearRE = /^(0?[1-9]|1[0-2])\/(\d{4})$/
const monthYearGroupMap = { month: 1, year: 2 }

// MMMM dd, yyyy hh:mm:ss.SSS PM

const formatSpecs = [
  { strict: true, regex: localDateTimeRE, groupMap: localDateTimeGroupMap },
  { strict: true, regex: monthYearRE, groupMap: monthYearGroupMap },
  { strict: true, regex: isoDateTimeRE, groupMap: isoDateTimeGroupMap },
  { strict: true, regex: unixDate, groupMap: unixDateGroupMap },
  { strict: true, regex: browserDate, groupMap: browserDateGroupMap },
  { strict: true, regex: utcDate, groupMap: utcDateGroupMap },
  { strict: false, regex: dateVar2, groupMap: dateVar2GroupMap },
  { strict: true, regex: dateVar1, groupMap: dateVar1GroupMap },
  { strict: true, regex: dateVar3, groupMap: dateVar3GroupMap },
  { strict: false, regex: dateVarYearOnly, groupMap: dateVarYearOnlyGroupMap },
  { strict: false, regex: dateVar4, groupMap: dateVar4GroupMap }
]

// format groups and the date units they specify, finest first
const kGroupUnits = [
  ["subsec", "millisecond"], ["sec", "second"], ["min", "minute"], ["hour", "hour"],
  ["day", "day"], ["month", "month"], ["year", "year"]
] as const
// month/year, e.g. "5/2024", as parseDateV3 reads it
const kMonthYearRegex = /^(\d{1,2})\/(\d{4})$/
const kInferredUnits = ["year", "month", "day", "hour", "minute", "second", "millisecond"] as const
type InferredDateUnit = typeof kInferredUnits[number]

// returns the finest unit specified by a date string, e.g. "month" for "5/2024"
function getDateStringUnit(value: string, order: DateOrder): InferredDateUnit | undefined {
  // CODAP's own ISO format always includes every part, so it says nothing about the intended precision
  if (isStdISODateString(value) || !parseDate(value, true, order)) return
  for (const { regex, groupMap } of formatSpecs) {
    const match = value.match(regex)
    if (match) {
      const map: Partial<Record<string, number>> = groupMap
      return kGroupUnits.find(([group]) => map[group] != null && match[map[group]] != null)?.[1]
    }
  }
}

/**
 * Returns the finest unit specified by any of the values, e.g. "day" for ["5/2024", "5/1/2024"].
 * Values whose parts can't be identified, such as "NA" or CODAP's own ISO date strings, are skipped.
 * Returns undefined if no value has identifiable parts.
 */
export function inferDatePrecision(
  values: readonly string[], order: DateOrder = "mdy"
): InferredDateUnit | undefined {
  let finest = -1
  for (const value of values) {
    const unit = getDateStringUnit(value, order)
    if (!unit) continue
    finest = Math.max(finest, kInferredUnits.indexOf(unit))
  }
  return finest >= 0 ? kInferredUnits[finest] : undefined
}

// dividing line between 20xx and 19xx years: [0, 50) -> 20xx, [50, 99] -> 19xx
const CUTOFF_YEAR = 50

// a year as written: one or two digits are read as 19xx or 20xx (see fixYear), more digits literally ("0099" is 99)
function yearFromText(year?: string) {
  if (year == null) return NaN
  return year.length > 2 ? Number(year) : Number(fixYear(year))
}

// The local date for the given parts, keeping years 0-99 literal (the Date constructor reads them as 1900-1999).
// Out-of-range parts roll over as they do with the Date constructor.
function dateWithFullYear(year: number, monthIndex: number, day = 1, hour = 0, min = 0, sec = 0, ms = 0) {
  if (year < 0 || year >= 100) return new Date(year, monthIndex, day, hour, min, sec, ms)
  const date = new Date(2000, 0, 1)
  date.setFullYear(year, monthIndex, day)
  date.setHours(hour, min, sec, ms)
  return date
}

// the UTC equivalent of dateWithFullYear (Date.UTC also reads years 0-99 as 1900-1999)
function utcDateWithFullYear(year: number, monthIndex: number, day: number, hour: number, min: number, sec: number,
                             ms: number) {
  if (year < 0 || year >= 100) return new Date(Date.UTC(year, monthIndex, day, hour, min, sec, ms))
  const date = new Date(Date.UTC(2000, 0, 1))
  date.setUTCFullYear(year, monthIndex, day)
  date.setUTCHours(hour, min, sec, ms)
  return date
}

export function fixYear(y: string | number) {
  const yNumber = typeof y === 'string' ? Number(y) : y
  if (yNumber < CUTOFF_YEAR) {
    return 2000 + yNumber
  } else if (yNumber < 100) {
    return 1900 + yNumber
  }
  return yNumber
}

export function fixHour(hr: string, amPm?: string) {
  if (isNaN(Number(hr))) {
    return NaN
  }
  let newHr = Number(hr)
  if (amPm != null && (0 < newHr && newHr <= 12)) {
    newHr = newHr % 12
    if (amPm?.toLowerCase() === 'pm') {
      newHr += 12
    }
  }
  return newHr
}

export interface ITimeOfDay {
  hours: number
  minutes: number
  seconds: number
}

// h:mm, h:mm:ss, h:mm:ss.SSS, each optionally followed by am/pm, e.g. "13:45", "1:45 PM", "09:05:30"
// the separator before am/pm may also be a no-break space (U+00A0) or narrow no-break space (U+202F),
// which some sources (e.g. text copied from formatted dates) use
const timeOfDayRE = /^(\d\d?):(\d\d)(?::(\d\d)(?:[.,]\d+)?)?(?:[ \u00A0\u202F]?(am|pm))?$/i

/**
 * Parses a string containing only a time of day (no date).
 * Returns undefined for anything else, including full date/time strings and out-of-range values.
 */
export function parseTimeOfDay(value: unknown): ITimeOfDay | undefined {
  if (typeof value !== "string") return
  const match = value.trim().match(timeOfDayRE)
  if (!match) return
  const [, hourStr, minStr, secStr, amPm] = match
  const rawHours = Number(hourStr)
  const minutes = Number(minStr)
  const seconds = Number(secStr ?? "0")
  const isHourValid = amPm ? rawHours >= 1 && rawHours <= 12 : rawHours <= 23
  if (!isHourValid || minutes > 59 || seconds > 59) return
  return { hours: fixHour(hourStr, amPm), minutes, seconds }
}

export function isTimeOfDayString(value: unknown) {
  return parseTimeOfDay(value) != null
}

export function fixMonth(m: string) {
  if (!isNaN(Number(m))) {
    return Number(m)
  }
  const lcMonth = m.toLowerCase()
  const monthIx = monthsArray.findIndex(function (monthName) { return monthName === lcMonth })
  return (monthIx % 12) + 1
}

// Returns the offset from UTC in minutes of an explicit numeric offset (e.g. "-07:00", "+0530", "GMT-0700").
// Returns undefined for "Z", "GMT", zone abbreviations (e.g. "PDT"), and malformed offsets or offsets outside
// the real-world range of -12:00 to +14:00 (e.g. "+05:3", "+14:30"), all of which are interpreted as local.
export function parseTimeZoneOffset(timezone?: string) {
  const match = timezone?.match(/^(?:GMT)?([+-])(\d\d):?(\d\d)(?!\d)/i)
  if (!match) return undefined
  const [, sign, hours, minutes] = match
  if (Number(minutes) > 59) return undefined
  const offset = (sign === "-" ? -1 : 1) * (Number(hours) * 60 + Number(minutes))
  return offset >= -12 * 60 && offset <= 14 * 60 ? offset : undefined
}

export function extractDateProps(match: string[], map: GroupMap): DateSpec {
  return {
    tzOffsetMinutes: parseTimeZoneOffset(match[map.timezone]),
    year: yearFromText(match[map.year]),
    month: fixMonth(match[map.month] || '1'),
    day: Number(match[map.day] || '1'),
    hour: fixHour(match[map.hour] || '0', match[map.ampm]),
    min: Number(match[map.min] || '0'),
    sec: Number(match[map.sec] || '0'),
    subsec: Number(match[map.subsec] || '0'),
  }
}

export function isValidDateSpec(dateSpec: DateSpec) {
  // Note: we're allowing out-of-range values with the overflow/underflow
  // semantics defined by the Date constructor:
  // https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Date/Date.
  // This mirrors the v2 behavior (which was the result of an apparent coding bug) but has the
  // advantage of giving reasonable interpretations to constructions that would otherwise fail.
  const isValid =
    isFiniteNumber(dateSpec.year) &&
    isFiniteNumber(dateSpec.month) &&
    isFiniteNumber(dateSpec.day) &&
    isFiniteNumber(dateSpec.hour) &&
    isFiniteNumber(dateSpec.min) &&
    isFiniteNumber(dateSpec.sec) &&
    isFiniteNumber(dateSpec.subsec)

  return isValid ? dateSpec : false
}

export function parseDateV2Compatible(iValue: any, iLoose?: boolean, order: DateOrder = "mdy") {
  if (isValueEmpty(iValue)) return null
  if (iValue instanceof Date) return iValue

  iValue = String(iValue)
  if (isStdISODateString(iValue)) {
    return parseStdISODateString(iValue)
  }
  let match
  let dateSpec: DateSpec | false
  let groupMap: GroupMap | null = null
  let date
  const spec = formatSpecs.some(function (_spec) {
    let m
    let parsed = false
    if (_spec.strict || iLoose) {
      m = iValue.match(_spec.regex)
      if (m) {
        match = m
        groupMap = _spec.regex === localDateTimeRE ? localDateTimeGroupMaps[order] : _spec.groupMap
        parsed = true
      }
    }
    return parsed
  })

  if (spec && match && groupMap) {
    // a numeric date the order rejects (see matchNumericDate) is not a date
    if (groupMap === localDateTimeGroupMaps[order] && !matchNumericDate(iValue, order)) return null
    dateSpec = isValidDateSpec(extractDateProps(match, groupMap))
    if (dateSpec) {
      const { year, month, day, hour, min, sec, subsec, tzOffsetMinutes } = dateSpec
      date = tzOffsetMinutes != null
        ? utcDateWithFullYear(year, month - 1, day, hour, min - tzOffsetMinutes, sec, subsec)
        : dateWithFullYear(year, month - 1, day, hour, min, sec, subsec)
      return date
    }
  }
  return null
}

// the first day of the month, keeping years 0-99 literal
function firstOfMonth(year: number, month: number) {
  return dateWithFullYear(year, month - 1, 1)
}

export function parseDateV3(value: any) {
  if (isValueEmpty(value)) return null

  // Check for "month/year" format
  const match = value.match(kMonthYearRegex)
  if (match) {
    const month = Number(match[1])
    const year = Number(match[2])
    // Validate month and year
    if (month >= 1 && month <= 12 && year > 0) {
      return firstOfMonth(year, month)
    }
  }

  // Built-in date parser might not be the best, but it likely supports more formats than we do currently and
  // it's only used in the loose mode.
  const date = new Date(value)
  return isNaN(date.valueOf()) ? null : date
}

export function parseDate(value: any, loose?: boolean, order: DateOrder = "mdy") {
  if (isValueEmpty(value)) return null

  const v2CompatibleParserResult = parseDateV2Compatible(value, loose, order)
  // If the v2 compatible parser found a valid date, always return it for backward compatibility
  if (v2CompatibleParserResult != null) {
    return v2CompatibleParserResult
  }
  // However, if the v2-compatible parser does not find a valid date and loose mode is enabled, we might try
  // to parse the date using other parsers that support more formats.
  if (loose === true) {
    const prepared = prepareLooseValue(String(value), order)
    return prepared != null ? parseDateV3(prepared) : null
  }
  return null
}

/**
 * Returns true if the specified value is a string that can be converted to a
 * valid date.
 * If iLoose is true, applies a looser definition of date. For example, a four
 * digit number is interpreted as a year.
 */
export function isDateString(iValue: any, iLoose?: boolean, order: DateOrder = "mdy") {
  if (typeof iValue === 'string') {
    if (localDateTimeRE.test(iValue)) return matchNumericDate(iValue, order) != null
    if (formatSpecs.some(spec => (spec.strict || iLoose) && spec.regex.test(iValue))) return true
  }
  if (!iLoose) return false
  const prepared = typeof iValue === "string" ? prepareLooseValue(iValue, order) : iValue
  return prepared != null && parseDateV3(prepared) != null
}

/**
 * Returns true if the value starts with a numeric date such as "14/03/2026", whether or not it is a valid one.
 */
export function hasNumericDatePrefix(value: string) {
  return numericDatePrefixRE.test(value.trim())
}

/**
 * Returns true if the value reads as a numeric date (e.g. "1/2/2003" or "14.03.2026") in at least one date order.
 */
export function isNumericDateString(value: string) {
  if (typeof value !== "string") return false
  const trimmed = value.trim()
  return matchNumericDate(trimmed, "mdy") != null || matchNumericDate(trimmed, "dmy") != null
}

// Whether a value that starts with a numeric date followed by something only the built-in parser reads, e.g.
// "14/03/2026 10:00 GMT", reads as a date in the order. The leading date must be valid in the order (prepareLooseValue
// checks it), and the value rewritten month-first must be one the built-in parser reads. This skips patterns that could
// match a different date later in the value, and doesn't depend on the viewer's time zone.
function suffixedNumericDateReadsAs(trimmed: string, order: DateOrder) {
  const prepared = prepareLooseValue(trimmed, order)
  return prepared != null && parseDateV3(prepared) != null
}

/**
 * Returns true if the value is a numeric date (e.g. "1/2/2003"), or one followed by a time or zone
 * (e.g. "1/2/2003 10:00 GMT"), in at least one date order.
 */
export function isNumericDateValue(value: string) {
  if (isNumericDateString(value)) return true
  if (typeof value !== "string" || !hasNumericDatePrefix(value)) return false
  const trimmed = value.trim()
  return suffixedNumericDateReadsAs(trimmed, "mdy") || suffixedNumericDateReadsAs(trimmed, "dmy")
}

/**
 * Returns the first day of a month written the way the numeric date formats show a date at month precision
 * ("3/2026", "03.2026" or "2026-03"), or undefined if the value isn't one. A plain number such as "03.2026" would
 * otherwise read as a number rather than a date.
 */
export function parseMonthYear(value: string): Date | undefined {
  const trimmed = value.trim()
  const monthFirst = trimmed.match(/^(\d{1,2})[/.](\d{4})$/)
  const yearFirst = trimmed.match(/^(\d{4})-(\d{1,2})$/)
  const [year, month] = monthFirst ? [monthFirst[2], monthFirst[1]] : yearFirst ? [yearFirst[1], yearFirst[2]] : []
  if (year == null || month == null || Number(month) < 1 || Number(month) > 12) return
  return firstOfMonth(Number(year), Number(month))
}

/**
 * Returns a typed month and year written day-first with a dot ("03.2026", as the DD.MM.YYYY format shows a date at
 * month precision) as "03/2026", which reads as that month, or undefined if the value isn't one. "03.2026" would
 * otherwise read as a number.
 */
export function dottedMonthYearAsSlashed(value: string): string | undefined {
  const match = value.trim().match(/^(\d{1,2})\.(\d{4})$/)
  if (!match || Number(match[1]) < 1 || Number(match[1]) > 12) return
  return `${match[1]}/${match[2]}`
}

/**
 * Rewrites a numeric date written in the `from` order (e.g. "5/3/2026 10:00" read day-first) in the `to` order by
 * swapping its day and month, keeping the rest of the text. A "." separator becomes "/" when the result is
 * month-first, since a dotted date reads day-first. Returns undefined if the value isn't a numeric date that is
 * valid in the `from` order.
 */
export function reorderNumericDate(value: string, from: DateOrder, to: DateOrder): string | undefined {
  if (typeof value !== "string") return
  const trimmed = value.trim()
  const prefix = trimmed.match(numericDatePrefixRE)
  if (!prefix) return
  const isValid = matchNumericDate(trimmed, from) != null || suffixedNumericDateReadsAs(trimmed, from)
  if (!isValid) return
  if (from === to) return trimmed
  const [, first, separator, second, year, rest] = prefix
  const newSeparator = to === "mdy" && separator === "." ? "/" : separator
  return `${second}${newSeparator}${first}${newSeparator}${year}${rest}`
}

/**
 * Returns the date order that a numeric date such as "14/03/2026" can only be read in, or undefined if
 * the value is not a numeric date or can be read either way. A value with a "." separator that
 * can be read either way is taken to be day-first.
 */
export function dateOrderEvidence(value: string): DateOrder | undefined {
  if (typeof value !== "string") return
  const trimmed = value.trim()
  let isMdy: boolean
  let isDmy: boolean
  let separator: string
  const match = matchNumericFormat(trimmed)
  if (match) {
    const [, first, sep, second, year] = match
    isMdy = isValidMonthDay(year, Number(first), Number(second))
    isDmy = isValidMonthDay(year, Number(second), Number(first))
    separator = sep
  }
  else {
    // a numeric date followed by something only the built-in parser reads, e.g. "14/03/2026 10:00 GMT"
    const prefix = trimmed.match(numericDatePrefixRE)
    if (!prefix) return
    isMdy = suffixedNumericDateReadsAs(trimmed, "mdy")
    isDmy = suffixedNumericDateReadsAs(trimmed, "dmy")
    separator = prefix[2]
  }
  if (isMdy && isDmy) return separator === "." ? "dmy" : undefined
  return isMdy ? "mdy" : isDmy ? "dmy" : undefined
}

/**
 * Returns the date order supported by a strict majority of the values that give evidence of one, or
 * undefined if there is no evidence or the evidence is tied.
 */
export function inferDateOrder(values: readonly string[]): DateOrder | undefined {
  let mdy = 0
  let dmy = 0
  for (const value of values) {
    const evidence = dateOrderEvidence(value)
    if (evidence === "mdy") ++mdy
    else if (evidence === "dmy") ++dmy
  }
  return mdy === dmy ? undefined : mdy > dmy ? "mdy" : "dmy"
}
