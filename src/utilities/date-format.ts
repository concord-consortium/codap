import { kNumericDateFormats, NumericDateFormat, persistentState } from "../models/persistent-state"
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
