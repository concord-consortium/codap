import {
  convertToDate, createDate, dateUnits, durationUnitMilliseconds, durationUnits, durationUnitSeconds,
  exactDatePrecision, getDateUnitLabel, dateWidthUnits, offsetDateSeconds
} from "./date-utils"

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
    expect(dateUnits).toEqual(["year", "month", "day", "hour", "minute", "second", "millisecond"])
  })

  it("offer every unit but millisecond in menus", () => {
    expect(dateWidthUnits).toEqual(["year", "month", "week", "day", "hour", "minute", "second"])
  })

  it("convert to seconds with 7-day weeks, 30-day months and 365-day years", () => {
    const day = 24 * 60 * 60
    expect(durationUnitSeconds("second")).toBe(1)
    expect(durationUnitSeconds("minute")).toBe(60)
    expect(durationUnitSeconds("hour")).toBe(3600)
    expect(durationUnitSeconds("day")).toBe(day)
    expect(durationUnitSeconds("week")).toBe(7 * day)
    expect(durationUnitSeconds("month")).toBe(30 * day)
    expect(durationUnitSeconds("year")).toBe(365 * day)
    expect(durationUnitSeconds("millisecond")).toBe(0.001)
    expect(durationUnitMilliseconds("week")).toBe(7 * day * 1000)
  })

  it("have translated labels, weeks included", () => {
    expect(getDateUnitLabel("week")).toBe("week")
    expect(getDateUnitLabel("week", 2)).toBe("weeks")
  })
})

describe("exactDatePrecision", () => {
  const seconds = (...args: [number, number, number, number?, number?, number?, number?]) =>
    new Date(...args).valueOf() / 1000

  it("shows dates at midnight as days", () => {
    expect(exactDatePrecision([seconds(2005, 5, 20), seconds(2005, 5, 30)])).toBe("day")
  })

  it("uses the finest precision any of the dates needs", () => {
    expect(exactDatePrecision([seconds(2005, 5, 20), seconds(2005, 5, 20, 15)])).toBe("hour")
    expect(exactDatePrecision([seconds(2005, 5, 20, 15), seconds(2005, 5, 20, 15, 30)])).toBe("minute")
    expect(exactDatePrecision([seconds(2005, 5, 20, 15, 30, 5), seconds(2005, 5, 20)])).toBe("second")
    expect(exactDatePrecision([seconds(2005, 5, 20, 0, 0, 0, 250)])).toBe("millisecond")
  })

  it("shows no dates as days", () => {
    expect(exactDatePrecision([])).toBe("day")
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
