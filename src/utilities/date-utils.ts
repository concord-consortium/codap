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

// Units of a length of time, largest first. Unlike the date units, these include week, which is a duration but
// not a precision a date can be shown to.
export const durationUnits = ["year", "month", "week", "day", "hour", "minute", "second", "millisecond"] as const
export type DurationUnit = typeof durationUnits[number]

// Units a date can be shown to (its precision): the duration units but week, in the same order. Note that this
// order should match the order of strings in DG.CaseTable.attributeEditor.datePrecisionOptions.
export type DateUnit = Exclude<DurationUnit, "week">
export const dateUnits: readonly DateUnit[] = durationUnits.filter((unit): unit is DateUnit => unit !== "week")

export function isDateUnit(value: any): value is DateUnit {
  return typeof value === "string"  && (dateUnits as readonly string[]).includes(value)
}

// Units a width of dates is given in, such as a slider's range width or a graph's bin width
export type DateWidthUnit = Exclude<DurationUnit, "millisecond">
export const dateWidthUnits: readonly DateWidthUnit[] =
  durationUnits.filter((unit): unit is DateWidthUnit => unit !== "millisecond")

export function isDateWidthUnit(value: unknown): value is DateWidthUnit {
  return typeof value === "string" && (dateWidthUnits as readonly string[]).includes(value)
}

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

const kMsPerDay = 24 * 60 * 60 * 1000
// The length of each unit as a fixed duration: 24-hour days, 30-day months and 365-day years. These are
// approximations for anything calendar-aligned.
const kDurationUnitMilliseconds: Record<DurationUnit, number> = {
  year: 365 * kMsPerDay,
  month: 30 * kMsPerDay,
  week: 7 * kMsPerDay,
  day: kMsPerDay,
  hour: 60 * 60 * 1000,
  minute: 60 * 1000,
  second: 1000,
  millisecond: 1
}

export function durationUnitMilliseconds(unit: DurationUnit) {
  return kDurationUnitMilliseconds[unit]
}

export function durationUnitSeconds(unit: DurationUnit) {
  return kDurationUnitMilliseconds[unit] / 1000
}

// A date, in seconds, offset by a number of date units. Whole months and years are calendar months and years in local
// time, with the day limited to the target month's length (Jan 31 plus a month is Feb 28 or 29), so an offset by
// months doesn't skip a short one; other units are fixed lengths.
export function offsetDateSeconds(seconds: number, count: number, unit: DateUnit) {
  const months = unit === "month" ? count : unit === "year" ? 12 * count : undefined
  if (months == null || !Number.isInteger(months)) {
    return seconds + count * durationUnitSeconds(unit)
  }
  const date = new Date(seconds * 1000)
  const day = date.getDate()
  date.setDate(1)
  date.setMonth(date.getMonth() + months)
  const daysInMonth = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate()
  date.setDate(Math.min(day, daysInMonth))
  return date.getTime() / 1000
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

  if (tDateDiff < 3 * durationUnitMilliseconds("minute")) {
    tOuterLevel = EDateTimeLevel.eDay
    tInnerLevel = EDateTimeLevel.eSecond
  } else if (tDateDiff < 3 * durationUnitMilliseconds("hour")) {
    tOuterLevel = EDateTimeLevel.eDay
    tInnerLevel = EDateTimeLevel.eMinute
  } else if (tDateDiff < 3 * durationUnitMilliseconds("day")) {
    tOuterLevel = EDateTimeLevel.eDay
    tInnerLevel = EDateTimeLevel.eHour
  } else if (tDateDiff < 3 * durationUnitMilliseconds("month")) {
    tOuterLevel = EDateTimeLevel.eMonth
    tInnerLevel = EDateTimeLevel.eDay
  } else if (tDateDiff < 3 * durationUnitMilliseconds("year")) {
    tOuterLevel = EDateTimeLevel.eYear
    tInnerLevel = EDateTimeLevel.eMonth
  } else {
    tOuterLevel = EDateTimeLevel.eYear
    tInnerLevel = EDateTimeLevel.eYear
    tIncrement = Math.max(1, goodTickValue(0, tDateDiff / (durationUnitMilliseconds("year") * 5)))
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
export function checkDate(value: any): [false] | [true, Date] {
  if (value instanceof Date) return [true, value]
  const result = parseDate(value)
  return result ? [true, result] : [false]
}

/**
 * Default formatting for Date objects.
 * @param x
 * @param precision {number}
 * @return {string}
 */
export function formatDate(x: Date | number | string | null, precision: DatePrecision = kDatePrecisionNone):
  string | null {
  const formatPrecisions: Partial<Record<DatePrecision, Intl.DateTimeFormatOptions>> = {
    year: { year: 'numeric' },
    month: { year: 'numeric', month: 'numeric' },
    day: { year: 'numeric', month: 'numeric', day: 'numeric' },
    hour: { year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric' },
    minute: { year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' },
    second: { year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric',
      second: 'numeric' },
    millisecond: { year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric',
      minute: 'numeric', second: 'numeric', fractionalSecondDigits: 3 } as Intl.DateTimeFormatOptions
  }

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
  let precisionFormat = formatPrecisions[precision]
  if (!precisionFormat) {
    precisionFormat = (x.getHours() > 0 || x.getMinutes() > 0)
                        ? formatPrecisions.minute
                        : formatPrecisions.day
  }

  return gLocale.formatDate(x, precisionFormat)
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

export function convertToDate(date: any): Date | null {
  if (isDate(date)) {
    return date
  }
  if (typeof date === "string" && !isNumber(date)) {
    return parseDate(date, true)
  }
  if (isNumber(date)) {
    return createDate(Number(date))
  }
  return null
}

// Converts a date value (e.g. "6/25/2005"), as convertToDate reads it, to epoch seconds, the number graphs use for it.
export function convertToDateSeconds(date: any) {
  const dateInMS = convertToDate(date)?.valueOf()
  return dateInMS != null ? dateInMS / 1000 : undefined
}

// The coarsest precision, day or finer, that shows each of the dates exactly.
export function exactDatePrecision(dateSeconds: number[]): DatePrecision {
  const precisions: DatePrecision[] = ["day", "hour", "minute", "second", "millisecond"]
  const needed = (seconds: number) => {
    const date = new Date(seconds * 1000)
    return date.getMilliseconds() ? 4 : date.getSeconds() ? 3 : date.getMinutes() ? 2 : date.getHours() ? 1 : 0
  }
  return precisions[Math.max(0, ...dateSeconds.map(needed))]
}

export function stringValuesToDateSeconds(values: string[]): number[] {
  return values.map(value => {
    const date = parseDate(value, true)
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
