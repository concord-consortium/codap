import { gLocale } from "./translation/locale"

/**
 * The order of the day and month in numeric dates such as "3/4/2026":
 * "mdy" is month first (3 April 2026 reads as March 4), "dmy" is day first (April 3).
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

// building an Intl.DateTimeFormat is expensive and formulas ask for the order on hot paths
const kLocaleOrderCache = new Map<string, DateOrder>()

function computeDateOrderForLocale(locale: string): DateOrder {
  let parts: Intl.DateTimeFormatPart[] = []
  try {
    parts = new Intl.DateTimeFormat(locale).formatToParts(new Date(2000, 0, 2))
  } catch {
    // unsupported locale: fall through to the default
  }
  const monthIndex = parts.findIndex(part => part.type === "month")
  const dayIndex = parts.findIndex(part => part.type === "day")
  return monthIndex >= 0 && dayIndex >= 0 && dayIndex < monthIndex ? "dmy" : "mdy"
}

/**
 * Returns the date order of the user's preferred browser language, defaulting to en-US.
 */
export function getDefaultDateOrder(): DateOrder {
  const language = typeof navigator !== "undefined" ? navigator.languages?.[0] : undefined
  return dateOrderForLocale(language || "en-US")
}

/**
 * Returns the date order of the locale in which dates are currently displayed.
 */
export function getDisplayDateOrder(): DateOrder {
  return dateOrderForLocale(gLocale.current)
}
