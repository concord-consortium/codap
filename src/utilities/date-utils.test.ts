import { persistentState } from "../models/persistent-state"
import { dateFormatHint, DateStyle, kDateStyles, NumericDateFormat } from "./date-format"
import {
  checkDate, convertToDate, createDate, DatePrecision, dateUnits, durationUnits, durationUnitSeconds, formatDate,
  formatDateAsIsoText, getDateUnitLabel, offsetDateSeconds, stringValuesToDateSeconds, unitsStringToMilliseconds
} from "./date-utils"
import { parseDate } from "./date-parser"
import { gLocale } from "./translation/locale"

describe('createDate', () => {
  it('returns current date if no arguments are provided', () => {
    const date = createDate()
    const now = new Date()
    expect(date).toBeInstanceOf(Date)
    expect(date?.getTime()).toBeCloseTo(now.getTime(), -3)
  })

  it('interprets [0, 50) as 20xx year', () => {
    expect(createDate(1)).toEqual(new Date(2001, 0, 1))
    expect(createDate(10)).toEqual(new Date(2010, 0, 1))
    expect(createDate(20)).toEqual(new Date(2020, 0, 1))
    expect(createDate(30)).toEqual(new Date(2030, 0, 1))
    expect(createDate(49)).toEqual(new Date(2049, 0, 1))
  })

  it('interprets [50, 99] as 19xx year', () => {
    expect(createDate(50)).toEqual(new Date(1950, 0, 1))
    expect(createDate(60)).toEqual(new Date(1960, 0, 1))
    expect(createDate(70)).toEqual(new Date(1970, 0, 1))
    expect(createDate(99)).toEqual(new Date(1999, 0, 1))
  })

  it('interprets number as year if it\'s bigger than 100 but smaller than 5000', () => {
    expect(createDate(100)).toEqual(new Date(100, 0, 1))
    expect(createDate(1000)).toEqual(new Date(1000, 0, 1))
    expect(createDate(2000)).toEqual(new Date(2000, 0, 1))
    expect(createDate(4999)).toEqual(new Date(4999, 0, 1))
  })

  it('interprets number as epoch seconds if it\'s bigger than 5000', () => {
    expect(createDate(5000)).toEqual(new Date(5000 * 1000))
    expect(createDate(10000)).toEqual(new Date(10000 * 1000))
    expect(createDate(12345)).toEqual(new Date(12345 * 1000))
  })

  it('supports month, day, hours, minutes, seconds, and milliseconds arguments', () => {
    expect(createDate(2020, 2, 3, 4, 5, 6, 7)).toEqual(new Date(2020, 1, 3, 4, 5, 6, 7))
    expect(createDate(2020, 2, 3)).toEqual(new Date(2020, 1, 3))
    expect(createDate(2020, 2)).toEqual(new Date(2020, 1, 1))
  })

  it('assumes month is in range 1-12, but 0 is interpreted as January', () => {
    expect(createDate(2020, 0, 1)).toEqual(new Date(2020, 0, 1))
    expect(createDate(2020, 5, 1)).toEqual(new Date(2020, 4, 1))
  })
})

describe('convertToDate', () => {
  it('returns the date if it\'s already a Date object', () => {
    const date = new Date()
    expect(convertToDate(date)).toBe(date)
  })

  it('parses the date string', () => {
    expect(convertToDate('2020-01-01')).toEqual(new Date(2020, 0, 1))
  })

  it('parses the number as year when number is smaller than 5000', () => {
    expect(convertToDate(2020)).toEqual(new Date(2020, 0, 1))
    expect(convertToDate(4999)).toEqual(new Date(4999, 0, 1))
  })

  it('parses the number as epoch seconds when number is greater than 5000', () => {
    expect(convertToDate(5000)).toEqual(new Date(5000 * 1000))
    expect(convertToDate(12345)).toEqual(new Date(12345 * 1000))
  })

  it('returns null if the date is invalid', () => {
    expect(convertToDate('invalid')).toBeNull()
    expect(convertToDate(Infinity)).toBeNull()
    expect(convertToDate(null)).toBeNull()
  })

  it("reads numeric date strings in the given order", () => {
    expect(convertToDate("3/4/2026")).toEqual(new Date(2026, 2, 4))
    expect(convertToDate("3/4/2026", "dmy")).toEqual(new Date(2026, 3, 3))
  })
})

describe("checkDate", () => {
  it("reads numeric date strings in the given order", () => {
    expect(checkDate("3/4/2026")).toEqual([true, new Date(2026, 2, 4)])
    expect(checkDate("3/4/2026", "dmy")).toEqual([true, new Date(2026, 3, 3)])
    expect(checkDate("14/3/2026")).toEqual([false])
    expect(checkDate("14/3/2026", "dmy")).toEqual([true, new Date(2026, 2, 14)])
  })
})

describe("stringValuesToDateSeconds", () => {
  it("reads numeric date strings in the given order", () => {
    expect(stringValuesToDateSeconds(["3/4/2026"])).toEqual([new Date(2026, 2, 4).getTime() / 1000])
    expect(stringValuesToDateSeconds(["3/4/2026"], "dmy")).toEqual([new Date(2026, 3, 3).getTime() / 1000])
  })
})

describe("getDateUnitLabel", () => {
  // The positive-number singular/plural tests check every unit to verify that the
  // corresponding translation keys (e.g. V3.dateUnit.second.other) all exist.
  // The pluralization logic itself is unit-independent (driven by Intl.PluralRules),
  // so the negative-number tests only need a single representative unit.
  it("returns singular form for count of 1", () => {
    expect(getDateUnitLabel("year", 1)).toBe("year")
    expect(getDateUnitLabel("month", 1)).toBe("month")
    expect(getDateUnitLabel("day", 1)).toBe("day")
    expect(getDateUnitLabel("second", 1)).toBe("second")
    expect(getDateUnitLabel("millisecond", 1)).toBe("millisecond")
  })

  it("returns plural form for counts other than 1", () => {
    expect(getDateUnitLabel("year", 2)).toBe("years")
    expect(getDateUnitLabel("month", 5)).toBe("months")
    expect(getDateUnitLabel("day", 0)).toBe("days")
    expect(getDateUnitLabel("second", 100)).toBe("seconds")
    expect(getDateUnitLabel("millisecond", 3)).toBe("milliseconds")
  })

  it("returns singular form for -1", () => {
    expect(getDateUnitLabel("year", -1)).toBe("year")
  })

  it("returns plural form for other negative counts", () => {
    expect(getDateUnitLabel("year", -2)).toBe("years")
  })

  it("defaults to singular when count is omitted", () => {
    expect(getDateUnitLabel("year")).toBe("year")
    expect(getDateUnitLabel("day")).toBe("day")
  })

  it("defaults to singular for non-finite counts", () => {
    expect(getDateUnitLabel("year", NaN)).toBe("year")
    expect(getDateUnitLabel("year", Infinity)).toBe("year")
  })
})

describe("duration units", () => {
  it("are the date units plus week, largest first", () => {
    expect(durationUnits).toEqual(["year", "month", "week", "day", "hour", "minute", "second", "millisecond"])
    expect(durationUnits.filter(unit => unit !== "week")).toEqual(dateUnits)
  })

  it("convert to seconds with 7-day weeks, 30-day months and 365-day years", () => {
    const day = 24 * 60 * 60
    expect(durationUnitSeconds("week")).toBe(7 * day)
    expect(durationUnitSeconds("month")).toBe(30 * day)
    expect(durationUnitSeconds("year")).toBe(365 * day)
    expect(durationUnitSeconds("millisecond")).toBe(0.001)
    expect(unitsStringToMilliseconds("week")).toBe(7 * day * 1000)
  })

  it("have translated labels, weeks included", () => {
    expect(getDateUnitLabel("week")).toBe("week")
    expect(getDateUnitLabel("week", 2)).toBe("weeks")
  })
})

describe("offsetDateSeconds", () => {
  // local dates, as the slider shows them
  const seconds = (...args: [number, number, number]) => new Date(...args).getTime() / 1000
  it("offsets by calendar months, so February isn't skipped", () => {
    expect(offsetDateSeconds(seconds(2010, 1, 1), 1, "month")).toBe(seconds(2010, 2, 1))
    expect(offsetDateSeconds(seconds(2010, 2, 1), -1, "month")).toBe(seconds(2010, 1, 1))
  })

  it("limits the day to the target month's length", () => {
    expect(offsetDateSeconds(seconds(2010, 0, 31), 1, "month")).toBe(seconds(2010, 1, 28))
    expect(offsetDateSeconds(seconds(2024, 0, 31), 1, "month")).toBe(seconds(2024, 1, 29))
  })

  it("offsets by calendar years", () => {
    expect(offsetDateSeconds(seconds(2024, 1, 29), 1, "year")).toBe(seconds(2025, 1, 28))
    expect(offsetDateSeconds(seconds(2010, 5, 15), -2, "year")).toBe(seconds(2008, 5, 15))
  })

  it("offsets by fixed lengths for other units", () => {
    expect(offsetDateSeconds(1000, 2, "day")).toBe(1000 + 2 * 24 * 60 * 60)
    expect(offsetDateSeconds(1000, -3, "hour")).toBe(1000 - 3 * 60 * 60)
  })
})

describe("formatDate by style and format", () => {
  const d = new Date(2026, 2, 4, 15, 5, 9)

  beforeEach(() => {
    jest.spyOn(navigator, "languages", "get").mockReturnValue(["en-US"])
  })
  afterEach(() => {
    jest.restoreAllMocks()
    persistentState.setDateFormat("auto")
    gLocale.setCurrent("en-US")
  })

  it("lists the styles in order", () => {
    expect(kDateStyles).toEqual(["numeric", "iso", "medium", "long"])
  })

  it.each([
    ["auto", "day", "3/4/2026"], ["MM/DD/YYYY", "day", "03/04/2026"], ["DD/MM/YYYY", "day", "04/03/2026"],
    ["DD.MM.YYYY", "day", "04.03.2026"], ["YYYY-MM-DD", "day", "2026-03-04"],
    ["MM/DD/YYYY", "month", "03/2026"], ["DD.MM.YYYY", "month", "03.2026"], ["YYYY-MM-DD", "month", "2026-03"],
    ["MM/DD/YYYY", "year", "2026"]
  ])("formats numeric %s at %s precision", (format, precision, expected) => {
    persistentState.setDateFormat(format as NumericDateFormat)
    expect(formatDate(d, precision as DatePrecision)).toBe(expected)
  })

  it("uses the browser locale, not the UI language, for automatic numeric dates", () => {
    jest.spyOn(navigator, "languages", "get").mockReturnValue(["de-DE"])
    gLocale.setCurrent("en-US")
    expect(formatDate(d, "day")).toBe("4.3.2026")
  })

  it("appends the time to explicit formats", () => {
    persistentState.setDateFormat("MM/DD/YYYY")
    const result = formatDate(d, "minute")
    expect(result?.startsWith("03/04/2026 ")).toBe(true)
    expect(result).toContain("3:05")
  })

  it.each([
    ["auto", "numeric", "3/4/2026, 3:00 PM"], ["DD.MM.YYYY", "numeric", "04.03.2026 3:00 PM"],
    ["auto", "iso", "2026-03-04 15:00"], ["auto", "medium", "Mar 4, 2026, 3:00 PM"]
  ])("shows an hour-precision time within the hour as the start of the hour (%s, %s)", (format, style, expected) => {
    persistentState.setDateFormat(format as NumericDateFormat)
    expect(formatDate(new Date(2026, 2, 4, 15, 59, 30), "hour", style as DateStyle)).toBe(expected)
  })

  it.each([
    ["th-TH", "auto", "day", "4/3/2026"], ["ar-EG", "auto", "day", "4/3/2026"],
    ["fa-IR", "auto", "day", "2026/3/4"], ["ar-EG", "MM/DD/YYYY", "minute", "03/04/2026 3:47 م"]
  ])("shows %s dates under %s in the Gregorian calendar with Latin digits", (locale, format, precision, expected) => {
    jest.spyOn(navigator, "languages", "get").mockReturnValue([locale])
    persistentState.setDateFormat(format as NumericDateFormat)
    expect(formatDate(new Date(2026, 2, 4, 15, 47), precision as DatePrecision)?.replace(/[\u200e\u200f\u061c]/g, ""))
      .toBe(expected)
  })

  it("shows medium and long dates in the Gregorian calendar", () => {
    gLocale.setCurrent("fa")
    expect(formatDate(new Date(2026, 2, 4), "year", "long")).toMatch(/[۲2][۰0][۲2][۶6]/)
  })

  it.each([["DD.MM.YYYY", "04.03.2026 15:00"], ["auto", "4.3.2026, 15:00"]])(
    "shows the hour with minutes in the %s format, so it parses back", (format, expected) => {
      jest.spyOn(navigator, "languages", "get").mockReturnValue(["de-DE"])
      persistentState.setDateFormat(format as NumericDateFormat)
      const shown = formatDate(new Date(2026, 2, 4, 15), "hour")
      expect(shown).toBe(expected)
      expect(parseDate(shown!, true, "dmy")).toEqual(new Date(2026, 2, 4, 15))
    })

  it("defaults the precision from the presence of a time", () => {
    persistentState.setDateFormat("DD.MM.YYYY")
    expect(formatDate(new Date(2026, 2, 4))).toBe("04.03.2026")
    expect(formatDate(d)).toContain("04.03.2026 ")
  })

  it.each([
    ["year", "2026"], ["month", "2026-03"], ["day", "2026-03-04"], ["hour", "2026-03-04 15:00"],
    ["minute", "2026-03-04 15:05"], ["second", "2026-03-04 15:05:09"]
  ])("formats ISO style at %s precision regardless of the preference", (precision, expected) => {
    persistentState.setDateFormat("DD.MM.YYYY")
    expect(formatDate(d, precision as DatePrecision, "iso")).toBe(expected)
  })

  it("formats ISO style with milliseconds", () => {
    expect(formatDate(new Date(2026, 2, 4, 15, 5, 9, 123), "millisecond", "iso")).toBe("2026-03-04 15:05:09.123")
  })

  it.each([
    [153, "0153-11-09"], [-44, "-000044-11-09"], [12026, "+012026-11-09"]
  ])("pads year %d in ISO style", (year, expected) => {
    const date = new Date(2000, 10, 9)
    date.setFullYear(year)
    expect(formatDate(date, "day", "iso")).toBe(expected)
  })

  it.each([
    [153, "YYYY-MM-DD", "0153-11-09"], [153, "DD.MM.YYYY", "09.11.0153"], [-44, "MM/DD/YYYY", "11/09/-0044"]
  ])("pads year %d in the %s format", (year, format, expected) => {
    const date = new Date(2000, 10, 9)
    date.setFullYear(year)
    persistentState.setDateFormat(format as NumericDateFormat)
    expect(formatDate(date, "day")).toBe(expected)
  })

  it("pads the year at year precision", () => {
    const date = new Date(2000, 10, 9)
    date.setFullYear(153)
    expect(formatDate(date, "year", "iso")).toBe("0153")
  })

  it("formats medium and long styles in the UI language", () => {
    expect(formatDate(d, "day", "medium")).toBe("Mar 4, 2026")
    expect(formatDate(d, "day", "long")).toBe("March 4, 2026")
    expect(formatDate(d, "month", "medium")).toBe("Mar 2026")
    expect(formatDate(d, "year", "long")).toBe("2026")
    expect(formatDate(d, "minute", "medium")).toContain("3:05")
    gLocale.setCurrent("de")
    expect(formatDate(d, "day", "long")).toBe("4. März 2026")
  })

  it.each([
    ["auto", "day", "mm/dd/yyyy"], ["DD.MM.YYYY", "day", "dd.mm.yyyy"], ["YYYY-MM-DD", "minute", "yyyy-mm-dd"],
    ["DD/MM/YYYY", "month", "mm/yyyy"], ["MM/DD/YYYY", "year", "yyyy"], ["YYYY-MM-DD", "month", "yyyy-mm"]
  ])("hints the %s format at %s precision", (format, precision, expected) => {
    persistentState.setDateFormat(format as NumericDateFormat)
    expect(dateFormatHint(precision as DatePrecision)).toBe(expected)
  })

  it("hints the automatic format from the browser locale", () => {
    jest.spyOn(navigator, "languages", "get").mockReturnValue(["de-DE"])
    expect(dateFormatHint("day")).toBe("dd.mm.yyyy")
  })

  it.each([["de-DE", "mm/yyyy"], ["en-GB", "mm/yyyy"], ["ja-JP", "yyyy/mm"]])(
    "hints the automatic %s month-and-year pattern that month precision displays", (locale, expected) => {
      jest.spyOn(navigator, "languages", "get").mockReturnValue([locale])
      expect(dateFormatHint("month")).toBe(expected)
      expect(formatDate(new Date(2026, 2, 4), "month")).toMatch(/^\d{1,4}\/\d{1,4}$/)
    })

  it("keeps year-only strings unchanged in every style", () => {
    kDateStyles.forEach(style => expect(formatDate("2026", "year", style)).toBe("2026"))
  })
})

describe("date text round trips", () => {
  afterEach(() => persistentState.setDateFormat("auto"))

  it("reads a formula's ISO text for a date before 100 as the same date", () => {
    const date = new Date(2000, 3, 1, 10, 30)
    date.setFullYear(99)
    const text = formatDateAsIsoText(date)
    expect(text).toBe("0099-04-01 10:30")
    expect(parseDate(text)).toEqual(date)
  })

  it.each<NumericDateFormat>(["MM/DD/YYYY", "DD/MM/YYYY", "YYYY-MM-DD"])(
    "reads a month shown in %s as the same month", format => {
      persistentState.setDateFormat(format)
      const text = formatDate(new Date(2026, 2, 1), "month")!
      expect(convertToDate(text)).toEqual(new Date(2026, 2, 1))
    })
})
