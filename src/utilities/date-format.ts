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
  return (typeof navigator !== "undefined" && navigator.languages?.[0]) || "en-US"
}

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

const kExplicitHints: Record<Exclude<NumericDateFormat, "auto">, string> = {
  "MM/DD/YYYY": "mm/dd/yyyy",
  "DD/MM/YYYY": "dd/mm/yyyy",
  "DD.MM.YYYY": "dd.mm.yyyy",
  "YYYY-MM-DD": "yyyy-mm-dd"
}

function autoDateHint(locale: string) {
  const parts = new Intl.DateTimeFormat(locale, { year: "numeric", month: "numeric", day: "numeric" })
    .formatToParts(new Date(2000, 0, 1))
  const tokens: Record<string, string> = { day: "dd", month: "mm", year: "yyyy" }
  return parts.map(part => tokens[part.type] ?? part.value).join("")
}

/**
 * Returns lowercase tokens (e.g. `mm/dd/yyyy`) for the date part of the current numeric format at the given
 * precision: `yyyy` at year precision, month and year at month precision, else the full date.
 */
export function dateFormatHint(precision: DatePrecision): string {
  const format = getNumericDateFormat()
  const full = format === "auto" ? autoDateHint(getBrowserLocale()) : kExplicitHints[format]
  if (precision === "year") return "yyyy"
  if (precision === "month") {
    return full.replace(/dd[^a-z]|[^a-z]dd$/, "").replace(/^[^a-z]+|[^a-z]+$/g, "")
  }
  return full
}
