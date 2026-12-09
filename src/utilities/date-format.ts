import { kNumericDateFormats, NumericDateFormat, persistentState } from "../models/persistent-state"
import type { DatePrecision } from "./date-utils"
import { urlParams } from "./url-params"

export { kNumericDateFormats }
export type { NumericDateFormat }

function isNumericDateFormat(value: unknown): value is NumericDateFormat {
  return kNumericDateFormats.includes(value as NumericDateFormat)
}

/**
 * Returns the browser's preferred locale, independent of the language CODAP's UI is translated into.
 */
export function getBrowserLocale(): string {
  if (typeof navigator !== "undefined") {
    for (const tag of [...(navigator.languages ?? []), navigator.language]) {
      if (tag && isValidLocale(tag)) return tag
    }
  }
  return "en-US"
}

// whether Intl accepts the locale tag (a webview can report one such as "en_US"), checking each tag once
const kValidLocales = new Map<string, boolean>()
function isValidLocale(tag: string) {
  let isValid = kValidLocales.get(tag)
  if (isValid == null) {
    try {
      Intl.getCanonicalLocales(tag)
      isValid = true
    } catch {
      isValid = false
    }
    kValidLocales.set(tag, isValid)
  }
  return isValid
}

/**
 * Options for formatting numeric dates in the browser locale: the Gregorian calendar and Latin digits, which the
 * date parser, the explicit formats and the header hint all assume, even where the locale defaults to others.
 */
export const kNumericDateIntlOptions: Intl.DateTimeFormatOptions = { calendar: "gregory", numberingSystem: "latn" }

/**
 * Returns the numeric date format in effect: a valid `dateFormat` URL parameter, else the saved preference.
 * Reads observable state, so observers re-render when the preference changes.
 */
export function getNumericDateFormat(): NumericDateFormat {
  const urlFormat = urlParams.dateFormat
  return isNumericDateFormat(urlFormat) ? urlFormat : persistentState.dateFormat
}

/** Whether a valid `dateFormat` URL parameter overrides the saved preference. */
export function hasDateFormatUrlOverride(): boolean {
  return isNumericDateFormat(urlParams.dateFormat)
}

export const kDateStyles = ["numeric", "iso", "medium", "long"] as const
export type DateStyle = typeof kDateStyles[number]

export function isDateStyle(value: unknown): value is DateStyle {
  return kDateStyles.includes(value as DateStyle)
}

/**
 * Returns the date style to store for a value: undefined for the default (numeric), and for anything that isn't a
 * style, such as a style from a newer version, which must not prevent a document from loading.
 */
export function storedDateStyle(value: unknown): Exclude<DateStyle, "numeric"> | undefined {
  return isDateStyle(value) && value !== "numeric" ? value : undefined
}

const kExplicitHints: Record<Exclude<NumericDateFormat, "auto">, string> = {
  "MM/DD/YYYY": "mm/dd/yyyy",
  "DD/MM/YYYY": "dd/mm/yyyy",
  "DD.MM.YYYY": "dd.mm.yyyy",
  "YYYY-MM-DD": "yyyy-mm-dd"
}

// building an Intl.DateTimeFormat is relatively expensive, so compute each locale's hint once
const kAutoDateHints = new Map<string, string>()
function autoDateHint(locale: string, withDay: boolean) {
  const key = `${locale}|${withDay}`
  let hint = kAutoDateHints.get(key)
  if (hint == null) {
    const options: Intl.DateTimeFormatOptions =
      { year: "numeric", month: "numeric", ...(withDay ? { day: "numeric" } : {}) }
    const parts = new Intl.DateTimeFormat(locale, { ...kNumericDateIntlOptions, ...options })
      .formatToParts(new Date(2000, 0, 1))
    const tokens: Record<string, string> = { day: "dd", month: "mm", year: "yyyy" }
    hint = parts.map(part => tokens[part.type] ?? part.value).join("")
    kAutoDateHints.set(key, hint)
  }
  return hint
}

/**
 * Returns lowercase tokens (e.g. `mm/dd/yyyy`) for the date part of the current numeric format at the given
 * precision: `yyyy` at year precision, month and year at month precision, else the full date.
 */
export function dateFormatHint(precision: DatePrecision): string {
  if (precision === "year") return "yyyy"
  const format = getNumericDateFormat()
  // a locale's month-and-year pattern can differ from its full date without the day (de: 4.3.2026 but 3/2026)
  if (format === "auto") return autoDateHint(getBrowserLocale(), precision !== "month")
  const full = kExplicitHints[format]
  if (precision === "month") {
    return full.replace(/dd[^a-z]|[^a-z]dd$/, "").replace(/^[^a-z]+|[^a-z]+$/g, "")
  }
  return full
}
