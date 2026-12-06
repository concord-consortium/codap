import { getBrowserLocale, getNumericDateFormat } from "./date-format"

/**
 * The order of the day and month in numeric dates such as "3/4/2026":
 * "mdy" is month first ("3/4/2026" is March 4), "dmy" is day first (April 3).
 */
export type DateOrder = "mdy" | "dmy"

/**
 * Returns the order in which the specified locale writes the month and day of a numeric date.
 */
export function dateOrderForLocale(locale: string): DateOrder {
  const cached = kLocaleOrderCache.get(locale)
  if (cached) return cached
  const order = computeDateOrderForLocale(locale)
  kLocaleOrderCache.set(locale, order)
  return order
}

// building an Intl.DateTimeFormat is relatively expensive, so compute each locale's order once
const kLocaleOrderCache = new Map<string, DateOrder>()

function computeDateOrderForLocale(locale: string): DateOrder {
  let parts: Intl.DateTimeFormatPart[] = []
  try {
    parts = new Intl.DateTimeFormat(locale).formatToParts(new Date(2000, 0, 2))
  } catch {
    // a malformed locale tag throws: fall back to month-first
  }
  const monthIndex = parts.findIndex(part => part.type === "month")
  const dayIndex = parts.findIndex(part => part.type === "day")
  return monthIndex >= 0 && dayIndex >= 0 && dayIndex < monthIndex ? "dmy" : "mdy"
}

/**
 * Returns the day/month order in which numeric dates are displayed: the order of the chosen numeric date format or,
 * for "auto" and the unambiguous "YYYY-MM-DD", the browser locale's order. It is also the order assumed for an
 * attribute's first numeric dates (and for imported CSV columns), so they are read the way they are shown.
 */
export function getDisplayDateOrder(): DateOrder {
  switch (getNumericDateFormat()) {
    case "MM/DD/YYYY": return "mdy"
    case "DD/MM/YYYY":
    case "DD.MM.YYYY": return "dmy"
    default: return dateOrderForLocale(getBrowserLocale())
  }
}
