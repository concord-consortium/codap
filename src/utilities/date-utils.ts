import { DateOrder } from "./date-order"
import {
  DateStyle, getBrowserLocale, getNumericDateFormat, kNumericDateIntlOptions, NumericDateFormat
} from "./date-format"
import { fixYear, isDateString, parseDate } from "./date-parser"
import { goodTickValue, isFiniteNumber, isNumber } from "./math-utils"
import { gLocale } from "./translation/locale"
import { translate } from "./translation/translate"

export enum EDateTimeLevel {
  eSecond = 0,
  eMinute = 1,
  eHour = 2,
  eDay = 3,
  eMonth = 4,
  eYear = 5
}

// note that these strings should match the order of strings in DG.CaseTable.attributeEditor.datePrecisionOptions
export const dateUnits = ["year", "month", "day", "hour", "minute", "second", "millisecond"] as const
export type DateUnit = typeof dateUnits[number]

export function isDateUnit(value: any): value is DateUnit {
  return typeof value === "string"  && (dateUnits as readonly string[]).includes(value)
}

// Units of a length of time, largest first. Unlike the date units, these include week, which is a duration but
// not a precision a date can be shown to.
export const durationUnits = ["year", "month", "week", "day", "hour", "minute", "second", "millisecond"] as const
export type DurationUnit = typeof durationUnits[number]

export const kDatePrecisionNone = ""
export const datePrecisions = [kDatePrecisionNone, ...dateUnits] as const
export type DatePrecision = typeof datePrecisions[number]

export function isDatePrecision(value: any): value is DatePrecision {
  return typeof value === "string" && (datePrecisions as readonly string[]).includes(value)
}

/**
 * Returns a translated, pluralized duration unit label (e.g. "year" vs "years").
 * Uses Intl.PluralRules with CLDR categories (one/other) for proper i18n.
 * The `count` parameter determines the plural form; it defaults to 1 (singular).
 */
export function getDateUnitLabel(unit: DurationUnit, count = 1) {
  const absCount = isFinite(count) ? Math.abs(count) : 1
  const category = new Intl.PluralRules(gLocale.current).select(absCount)
  // Normalize to "one"/"other" since we only define those two plural forms in translations
  const normalizedCategory = category === "one" ? category : "other"
  return translate(`V3.dateUnit.${unit}.${normalizedCategory}`)
}

// Constants for converting between units of time and milliseconds
export const secondsConverter = {
  kSecond: 1000,
  kMinute: 1000 * 60,
  kHour: ((1000) * 60) * 60,
  kDay: (((1000) * 60) * 60) * 24,
  kWeek: ((((1000) * 60) * 60) * 24) * 7,
  kMonth: ((((1000) * 60) * 60) * 24) * 30,
  kYear: ((((1000) * 60) * 60) * 24) * 365
}

export const unitsStringToMilliseconds = (unitString: DurationUnit) => {
  switch (unitString.toLowerCase()) {
    case 'millisecond':
      return 1
    case 'second':
      return secondsConverter.kSecond
    case 'minute':
      return secondsConverter.kMinute
    case 'hour':
      return secondsConverter.kHour
    case 'day':
      return secondsConverter.kDay
    case 'week':
      return secondsConverter.kWeek
    case 'month':
      return secondsConverter.kMonth
    case 'year':
      return secondsConverter.kYear
    default:
      return 0
  }

}

// A date, in seconds, offset by a number of date units. Whole months and years are calendar months and years in local
// time, with the day limited to the target month's length (Jan 31 plus a month is Feb 28 or 29), so an offset by
// months doesn't skip a short one; other units are fixed lengths.
export function offsetDateSeconds(seconds: number, count: number, unit: DateUnit) {
  const months = unit === "month" ? count : unit === "year" ? 12 * count : undefined
  if (months == null || !Number.isInteger(months)) {
    return seconds + count * unitsStringToMilliseconds(unit) / 1000
  }
  const date = new Date(seconds * 1000)
  const day = date.getDate()
  date.setDate(1)
  date.setMonth(date.getMonth() + months)
  const daysInMonth = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate()
  date.setDate(Math.min(day, daysInMonth))
  return date.getTime() / 1000
}

export function durationUnitSeconds(unit: DurationUnit) {
  return unitsStringToMilliseconds(unit) / 1000
}

export const shortMonthNames = [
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
].map(m => { return translate(m) })

/**
 * 1. Compute the outermost date-time level that changes from the
 * minimum to the maximum date.
 * 2. The inner level is one smaller than this unless the difference of
 * the min and max outer levels is greater than some arbitrary minimum,
 * in which case the inner is the same as the outer.
 *
 * @param iMinDate { Number } milliseconds
 * @param iMaxDate { Number } milliseconds
 * @return {{outerLevel: EDateTimeLevel, innerLevel: EDateTimeLevel, increment: {Number}}}
 */
export function determineLevels(iMinDate: number, iMaxDate: number) {
  const tDateDiff = iMaxDate - iMinDate
  let tIncrement = 1 // Will only be something else if inner level is year
  let tOuterLevel
  let tInnerLevel

  if (tDateDiff < 3 * secondsConverter.kMinute) {
    tOuterLevel = EDateTimeLevel.eDay
    tInnerLevel = EDateTimeLevel.eSecond
  } else if (tDateDiff < 3 * secondsConverter.kHour) {
    tOuterLevel = EDateTimeLevel.eDay
    tInnerLevel = EDateTimeLevel.eMinute
  } else if (tDateDiff < 3 * secondsConverter.kDay) {
    tOuterLevel = EDateTimeLevel.eDay
    tInnerLevel = EDateTimeLevel.eHour
  } else if (tDateDiff < 3 * secondsConverter.kMonth) {
    tOuterLevel = EDateTimeLevel.eMonth
    tInnerLevel = EDateTimeLevel.eDay
  } else if (tDateDiff < 3 * secondsConverter.kYear) {
    tOuterLevel = EDateTimeLevel.eYear
    tInnerLevel = EDateTimeLevel.eMonth
  } else {
    tOuterLevel = EDateTimeLevel.eYear
    tInnerLevel = EDateTimeLevel.eYear
    tIncrement = Math.max(1, goodTickValue(0, tDateDiff / (secondsConverter.kYear * 5)))
  }
  return {
    increment: tIncrement,
    outerLevel: tOuterLevel,
    innerLevel: tInnerLevel
  }
}

export function mapLevelToPrecision(iLevel: EDateTimeLevel) {
  let tPrecision: DatePrecision = kDatePrecisionNone
  switch (iLevel) {
    case EDateTimeLevel.eSecond:
      tPrecision = "second"
      break
    case EDateTimeLevel.eMinute:
      tPrecision = "minute"
      break
    case EDateTimeLevel.eHour:
      tPrecision = "hour"
      break
    case EDateTimeLevel.eDay:
      tPrecision = "day"
      break
    case EDateTimeLevel.eMonth:
      tPrecision = "month"
      break
    case EDateTimeLevel.eYear:
      tPrecision = "year"
      break
  }
  return tPrecision
}

/**
  Returns true if the specified value is a DG date object.
 */
export function isDate(iValue: any): iValue is Date {
  return iValue instanceof Date
}

// returns whether the specified value is interpretable as a date, and if so its date value
export function checkDate(value: any, order: DateOrder = "mdy"): [false] | [true, Date] {
  if (value instanceof Date) return [true, value]
  const result = parseDate(value, false, order)
  return result ? [true, result] : [false]
}

const kTimeOnlyOptions: Partial<Record<DatePrecision, Intl.DateTimeFormatOptions>> = {
  // the hour is shown with minutes: an hour alone takes a locale's word for it ("15 Uhr"), which doesn't parse back
  hour: { hour: 'numeric', minute: '2-digit' },
  minute: { hour: 'numeric', minute: 'numeric' },
  second: { hour: 'numeric', minute: 'numeric', second: 'numeric' },
  millisecond: { hour: 'numeric', minute: 'numeric', second: 'numeric',
    fractionalSecondDigits: 3 } as Intl.DateTimeFormatOptions
}

const kDayOptions: Intl.DateTimeFormatOptions = { year: 'numeric', month: 'numeric', day: 'numeric' }
const kDateFormatOptions: Partial<Record<DatePrecision, Intl.DateTimeFormatOptions>> = {
  year: { year: 'numeric' },
  month: { year: 'numeric', month: 'numeric' },
  day: kDayOptions,
  hour: { ...kDayOptions, ...kTimeOnlyOptions.hour },
  minute: { ...kDayOptions, ...kTimeOnlyOptions.minute },
  second: { ...kDayOptions, ...kTimeOnlyOptions.second },
  millisecond: { ...kDayOptions, ...kTimeOnlyOptions.millisecond }
}

const kMonthNameStyles: Record<"medium" | "long", Intl.DateTimeFormatOptions["month"]> = {
  medium: "short",
  long: "long"
}

const browserFormatters = new Map<string, Intl.DateTimeFormat>()

// caches the formatters, since building one is relatively expensive
function formatInBrowserLocale(date: Date, options: Intl.DateTimeFormatOptions) {
  const locale = getBrowserLocale()
  const key = `${locale}|${JSON.stringify(options)}`
  let formatter = browserFormatters.get(key)
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(locale, { ...kNumericDateIntlOptions, ...options })
    browserFormatters.set(key, formatter)
  }
  return formatter.format(date)
}

const pad2 = (n: number) => String(n).padStart(2, "0")

// In ISO style and the explicit numeric formats, years have at least four digits. ISO 8601 writes years outside
// 0-9999 with a sign and six digits, as Date.toISOString does; the other formats keep the sign and pad to four
// digits. (Automatic and the medium and long styles show years as Intl does.)
function formatYear(year: number, iso: boolean) {
  if (iso && (year < 0 || year > 9999)) {
    return `${year < 0 ? "-" : "+"}${String(Math.abs(year)).padStart(6, "0")}`
  }
  return `${year < 0 ? "-" : ""}${String(Math.abs(year)).padStart(4, "0")}`
}

function formatDatePart(date: Date, precision: DatePrecision, format: Exclude<NumericDateFormat, "auto">) {
  const year = formatYear(date.getFullYear(), format === "YYYY-MM-DD")
  if (precision === "year") return year
  const month = pad2(date.getMonth() + 1)
  if (format === "YYYY-MM-DD") {
    return precision === "month" ? `${year}-${month}` : `${year}-${month}-${pad2(date.getDate())}`
  }
  const separator = format === "DD.MM.YYYY" ? "." : "/"
  if (precision === "month") return `${month}${separator}${year}`
  const day = pad2(date.getDate())
  return format === "MM/DD/YYYY"
    ? `${month}${separator}${day}${separator}${year}`
    : `${day}${separator}${month}${separator}${year}`
}

function formatIsoTime(date: Date, precision: DatePrecision) {
  const hms = `${pad2(date.getHours())}:${pad2(date.getMinutes())}:${pad2(date.getSeconds())}`
  switch (precision) {
    case "hour": return `${pad2(date.getHours())}:00`
    case "minute": return hms.slice(0, 5)
    case "second": return hms
    case "millisecond": return `${hms}.${String(date.getMilliseconds()).padStart(3, "0")}`
  }
  return ""
}

/**
 * Default formatting for Date objects.
 * @param x
 * @param precision {number}
 * @param style how to present the date: numeric (in the numeric date format in effect; see getNumericDateFormat),
 * iso, or medium/long (month names in the UI language)
 * @return {string}
 */
export function formatDate(x: Date | number | string | null, precision: DatePrecision = kDatePrecisionNone,
    style: DateStyle = "numeric"): string | null {

  // If precision is 'year' and x is a string that can be converted to a number representing a year, return it.
  if (typeof x === "string") {
    const num = Number(x)
    if (isFiniteNumber(num) && Math.round(num) === num && num >= 0 && num <= 9999 && precision === 'year') {
      return x
    }
  }

  if (!(x && (isDate(x) || isDateString(x) || isFiniteNumber(x)))) {
    return null
  }

  if (isFiniteNumber(x) || isDate(x)) {
    // Note that this differs from the original implementation in V2 date_utilities.js because isFiniteNumber behaves
    // differently from DG.MathUtilities.isNumeric in V2. The original isNumeric function in V2 returns true for
    // Date objects, which was probably not planned (as `isNaN(new Date())` actually returns `false`), but is necessary
    // here. Since isFiniteNumber() is more strict, we need an explicit check for Date objects here.
    x = new Date(x.valueOf())
  } else if (isDateString(x)) {
    x = new Date(x)
  }

  // not convertible to a date
  if (typeof x === "string") return null

  // default to minutes if the value contains time information, or days if it doesn't
  if (!kDateFormatOptions[precision]) {
    precision = (x.getHours() > 0 || x.getMinutes() > 0) ? "minute" : "day"
  }
  // a precision names the period a date falls in, so an hour shown with its minutes shows them as :00
  if (precision === "hour") {
    x = new Date(x.valueOf())
    x.setMinutes(0, 0, 0)
  }
  const timeOptions = kTimeOnlyOptions[precision]

  if (style === "iso") {
    const isoDate = formatDatePart(x, precision, "YYYY-MM-DD")
    return timeOptions ? `${isoDate} ${formatIsoTime(x, precision)}` : isoDate
  }

  if (style === "medium" || style === "long") {
    const dateOptions: Intl.DateTimeFormatOptions = precision === "year"
      ? { year: 'numeric' }
      : { year: 'numeric', month: kMonthNameStyles[style], ...(precision === "month" ? {} : { day: 'numeric' }) }
    // month names in the UI language, in the Gregorian calendar dates are read in
    return gLocale.formatDate(x, { calendar: "gregory", ...dateOptions, ...timeOptions })
  }

  const format = getNumericDateFormat()
  if (format === "auto") return formatInBrowserLocale(x, kDateFormatOptions[precision]!)

  const numericDate = formatDatePart(x, precision, format)
  return timeOptions ? `${numericDate} ${formatInBrowserLocale(x, timeOptions)}` : numericDate
}

/**
 * Returns a date as ISO text (`2026-03-04`, `2026-03-04 15:05:09.123`), with as much of the time as the date has.
 * Formulas turn dates into text this way, so the text is the same for every reader and reads back as the same date.
 */
export function formatDateAsIsoText(date: Date): string {
  const precision: DatePrecision = date.getMilliseconds() ? "millisecond"
    : date.getSeconds() ? "second"
    : date.getHours() || date.getMinutes() ? "minute"
    : "day"
  return formatDate(date, precision, "iso") ?? ""
}

/**
 Returns true if the specified value should be treated as epoch
 seconds when provided as the only argument to the date() function,
 false if the value should be treated as a year.
 date(2000) should be treated as a year, but date(12345) should not.
 */
 export function defaultToEpochSecs(iValue: number) {
  return Math.abs(iValue) >= 5000
}

export function createDateFromEpochSeconds(epochSeconds: number): Date | null {
  const date = new Date(epochSeconds * 1000)
  return isFinite(date.valueOf()) ? date : null
}

export function createDate(...args: (string | number)[]): Date | null {
  if (args.length === 0) {
    return new Date()
  }

  const yearOrSeconds = args[0] != null ? Number(args[0]) : null

  if (args.length === 1 && yearOrSeconds != null && defaultToEpochSecs(yearOrSeconds)) {
    // Only one argument and it's a number that should be treated as epoch seconds.
    // Convert from seconds to milliseconds.
    return createDateFromEpochSeconds(yearOrSeconds)
  }

  let year = yearOrSeconds // at this point, yearOrSeconds is always interpreted as a year
  const monthIndex = args[1] != null ? Math.max(0, Number(args[1]) - 1) : 0
  const day = args[2] != null ? Number(args[2]) : 1
  const hours = args[3] != null ? Number(args[3]) : 0
  const minutes = args[4] != null ? Number(args[4]) : 0
  const seconds = args[5] != null ? Number(args[5]) : 0
  const milliseconds = args[6] != null ? Number(args[6]) : 0

  // Logic ported from V2 for backwards compatibility
  if (year == null) {
    year = new Date().getFullYear() // default to current year
  }
  // Apply the same interpretation of the year value  as the date parser
  // (e.g. numbers below 100 are treated as 20xx or 19xx).
  year = fixYear(year)

  const date = new Date(year, monthIndex, day, hours, minutes, seconds, milliseconds)
  return isNaN(date.valueOf()) ? null : date
}

export function convertToDate(date: any, order: DateOrder = "mdy"): Date | null {
  if (isDate(date)) {
    return date
  }
  if (typeof date === "string" && !isNumber(date)) {
    return parseDate(date, true, order)
  }
  if (isNumber(date)) {
    return createDate(Number(date))
  }
  return null
}

export function stringValuesToDateSeconds(values: string[], order: DateOrder = "mdy"): number[] {
  return values.map(value => {
    const date = parseDate(value, true, order)
    return date ? date.getTime() / 1000 : NaN
  }).filter(isFiniteNumber)
}

// Utility function to format a date for an input of type="date"
export const formatDateForInput = (date: Date | number | null | undefined): string => {
  if (!date) return "" // Return empty string for null/undefined
  // Convert timestamp to Date if needed
  const dateObj = typeof date === "number" ? createDateFromEpochSeconds(date) : date
  if (!dateObj) return "" // Check for invalid date
  return dateObj.toISOString().split("T")[0] // Extract YYYY-MM-DD
}
