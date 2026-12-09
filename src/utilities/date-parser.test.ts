import {
  dateOrderEvidence, dottedMonthYearAsSlashed, fixYear, inferDateOrder, inferDatePrecision, isDateString,
  isNumericDateString, isNumericDateValue, isTimeOfDayString, reorderNumericDate, isValidDateSpec, parseDate,
  parseMonthYear, parseTimeOfDay, parseTimeZoneOffset
} from './date-parser'

describe('Date Parser tests - V2 compatibility', () => {
  // These tests are ported from V2 and should always pass unchanged as long as we want to maintain compatibility.
  test('local date format', () => {
    expect(parseDate('11/9/2016', true)?.toISOString()).toBe(new Date(2016, 10, 9).toISOString())
    expect(parseDate('11/09/2016', true)?.toISOString()).toBe(new Date(2016, 10, 9).toISOString())
    expect(parseDate('4/1/1928', true)?.toISOString()).toBe(new Date(1928, 3, 1).toISOString())
    expect(parseDate('11/9/16', true)?.toISOString()).toBe(new Date(2016, 10, 9).toISOString())

    // The cutoff is "50". Two digit dates before 50 are converted to 20xx.
    // Two digit dates after 50 are converted to 19xx.
    // This follows the behavior of CODAPv2 and Chrome.
    expect(parseDate('6/2/49', true)?.toISOString()).toBe(new Date(2049, 5, 2).toISOString())
    expect(parseDate('6/2/50', true)?.toISOString()).toBe(new Date(1950, 5, 2).toISOString())

    expect(parseDate('11/09/16', true)?.toISOString()).toBe(new Date(2016, 10, 9).toISOString())
    expect(parseDate('04/1/28', true)?.toISOString()).toBe(new Date(2028, 3, 1).toISOString())
    // 3 digit year was not supported in V2
    expect(parseDate('11/9/153', true)?.toISOString()).toBe(new Date(153, 10, 9).toISOString())
  })
  test('ISO dates', () => {
    expect(parseDate('2016-01', true)?.toISOString()).toBe(new Date(2016, 0, 1).toISOString())
    expect(parseDate('2016-02-02', true)?.toISOString()).toBe(new Date(2016, 1, 2).toISOString())
    // 3 digit year was not supported in V2
    expect(parseDate('153-11-9', true)?.toISOString()).toBe(new Date(153, 10, 9).toISOString())
  })
  test('day, month name, year dates', () => {
    expect(parseDate('03 Mar 2016', true)?.toISOString()).toBe(new Date(2016, 2, 3).toISOString())
    // 3 digit year was not supported in V2
    expect(parseDate('09 Nov 153', true)?.toISOString()).toBe(new Date(153, 10, 9).toISOString())
  })
  test('traditional US dates', () => {
    expect(parseDate('April 4, 2016', true)?.toISOString()).toBe(new Date(2016, 3, 4).toISOString())
    expect(parseDate('Apr 5, 2016', true)?.toISOString()).toBe(new Date(2016, 3, 5).toISOString())
    expect(parseDate('Monday, May 5, 2016', true)?.toISOString()).toBe(new Date(2016, 4, 5).toISOString())
    // 3 digit year was not supported in V2
    expect(parseDate('Monday, Nov 9 153', true)?.toISOString()).toBe(new Date(153, 10, 9).toISOString())
  })
  test('year.month.day dates', () => {
    expect(parseDate('2016.6.6', true)?.toISOString()).toBe(new Date(2016, 5, 6).toISOString())
    // 3 digit year was not supported in V2
    expect(parseDate('153.11.9', true)?.toISOString()).toBe(new Date(153, 10, 9).toISOString())
  })
  test('unix dates', () => {
    expect(parseDate('Thu Jul 11 09:12:47 PDT 2019', true)?.toISOString())
      .toBe(new Date(2019, 6, 11, 9, 12, 47).toISOString())
  })
  test('UTC dates', () => {
    expect(parseDate('Thu, 11 Jul 2019 16:17:01 GMT', true)?.toISOString())
      .toBe(new Date(2019, 6, 11, 16, 17, 1).toISOString())
  })
  test('ISO Date/time', () => {
    expect(parseDate('2019-07-11T16:20:38.575Z', true)?.toISOString())
      .toBe(new Date(2019, 6, 11, 16, 20, 38, 575).toISOString())
  })
  test('dates with times', () => {
    expect(parseDate('11/9/2016 7:18', true)?.toISOString()).toBe(new Date(2016, 10, 9, 7, 18).toISOString())
    expect(parseDate('11/9/2016 7:18am', true)?.toISOString()).toBe(new Date(2016, 10, 9, 7, 18).toISOString())
    expect(parseDate('11/9/2016 7:18 am', true)?.toISOString()).toBe(new Date(2016, 10, 9, 7, 18).toISOString())
    expect(parseDate('11/9/2016 7:18AM', true)?.toISOString()).toBe(new Date(2016, 10, 9, 7, 18).toISOString())
    expect(parseDate('11/9/2016 7:18:02', true)?.toISOString()).toBe(new Date(2016, 10, 9, 7, 18, 2).toISOString())
    expect(parseDate('11/9/2016 7:18:02 AM', true)?.toISOString()).toBe(new Date(2016, 10, 9, 7, 18, 2).toISOString())
    expect(parseDate('11/9/2016 7:18:02PM', true)?.toISOString()).toBe(new Date(2016, 10, 9, 19, 18, 2).toISOString())
    expect(parseDate('11/9/2016 7:18:02.123', true)?.toISOString())
      .toBe(new Date(2016, 10, 9, 7, 18, 2, 123).toISOString())
    expect(parseDate('11/9/2016 7:18:02.234 pm', true)?.toISOString())
      .toBe(new Date(2016, 10, 9, 19, 18, 2, 234).toISOString())
    expect(parseDate('11/9/2016 7:18:02.234am', true)?.toISOString())
      .toBe(new Date(2016, 10, 9, 7, 18, 2, 234).toISOString())
    expect(parseDate('11/9/2016 17:18:02', true)?.toISOString())
      .toBe(new Date(2016, 10, 9, 17, 18, 2).toISOString())
    expect(parseDate('11/9/2016 17:18:02.123', true)?.toISOString())
      .toBe(new Date(2016, 10, 9, 17, 18, 2, 123).toISOString())

    // 3 digit year was not supported in V2
    expect(parseDate('11/9/153 7:18', true)?.toISOString()).toBe(new Date(153, 10, 9, 7, 18).toISOString())
    expect(parseDate('11/9/153 7:18:02', true)?.toISOString()).toBe(new Date(153, 10, 9, 7, 18, 2).toISOString())
    expect(parseDate('11/9/153 7:18:02.123', true)?.toISOString())
      .toBe(new Date(153, 10, 9, 7, 18, 2, 123).toISOString())
  })
  test('ISO 8601', () => {
    expect(isDateString('2016-11-10')).toBe(true)
    expect(isDateString('2016-11-09T07:18:02')).toBe(true)
    expect(isDateString('2016-11-09T07:18:02-07:00')).toBe(true)
    expect(isDateString('2016-11-09T07:18:02+0700')).toBe(true)
    expect(isDateString('2016-11-10T21:27:42Z')).toBe(true)
    expect(isDateString('2016-11-09T07:18:02.123')).toBe(true)
    expect(isDateString('2016-11-09T07:18:02.123+07:00')).toBe(true)
    expect(isDateString('2016-11-09T07:18:02.123-0700')).toBe(true)
    expect(isDateString('2016-11-10T21:27:42.123Z')).toBe(true)
    expect(isDateString('September 1, 2016')).toBe(true)
    expect(isDateString('2016-11-10T21:27:42.12Z')).toBe(true)
    // 3 digit year was not supported in V2
    expect(isDateString('153', true)).toBe(true)
    expect(isDateString('153-11-9', true)).toBe(true)
    expect(isDateString('September 1, 153', true)).toBe(true)
  })
  test('invalid strings', () => {
    expect(isDateString('')).toBe(false)
    expect(isDateString('a')).toBe(false)
    expect(isDateString('123')).toBe(false)
    expect(isDateString('123%')).toBe(false)
    expect(isDateString('//')).toBe(false)
    expect(isDateString(':')).toBe(false)
    expect(isDateString('::')).toBe(false)
    // Likely meant to be dates, but not recognized, yet.
    expect(isDateString('11/ 9/2016')).toBe(false)
    expect(isDateString('12/31')).toBe(false)
    expect(isDateString('1/2')).toBe(false)
    expect(isDateString('2016-1-10T21:27:42.123Z')).toBe(false)
    expect(isDateString('2016-1-10T21:7:42.123Z')).toBe(false)
    expect(isDateString('2016-1-10T1:07:42.123Z')).toBe(false)
  })
})

// These tests must pass in any time zone. CI also runs them in Asia/Kolkata (see .github/workflows/v3.yml);
// to do the same locally, run `TZ=Asia/Kolkata npm test -- date-parser`.
// (Assigning process.env.TZ from inside a Jest test has no effect, so the zone must be set when Jest starts.)
describe('Date Parser tests - time zone offsets', () => {
  test('ISO date-times with an explicit offset produce the instant the offset specifies', () => {
    expect(parseDate('2026-02-01T07:18:00-07:00')?.toISOString()).toBe('2026-02-01T14:18:00.000Z')
    expect(parseDate('2026-02-01T07:18:00-0700')?.toISOString()).toBe('2026-02-01T14:18:00.000Z')
    expect(parseDate('2026-02-01T10:00:00+02:00')?.toISOString()).toBe('2026-02-01T08:00:00.000Z')
    expect(parseDate('2026-02-01T10:00:00+0200')?.toISOString()).toBe('2026-02-01T08:00:00.000Z')
    expect(parseDate('2026-02-01T10:00+02:00')?.toISOString()).toBe('2026-02-01T08:00:00.000Z')
    expect(parseDate('2026-02-01T10:00:00.123+02:00')?.toISOString()).toBe('2026-02-01T08:00:00.123Z')
    // half-hour offset
    expect(parseDate('2026-02-01T10:00:00+05:30')?.toISOString()).toBe('2026-02-01T04:30:00.000Z')
    // offsets that move the instant to a different day, month or year
    expect(parseDate('2026-02-01T22:00:00-05:00')?.toISOString()).toBe('2026-02-02T03:00:00.000Z')
    expect(parseDate('2026-01-01T00:30:00+01:00')?.toISOString()).toBe('2025-12-31T23:30:00.000Z')
    // space instead of T
    expect(parseDate('2026-02-01 10:00:00-07:00')?.toISOString()).toBe('2026-02-01T17:00:00.000Z')
    // an explicit zero offset is UTC
    expect(parseDate('2026-02-01T09:00:00+00:00')?.toISOString()).toBe('2026-02-01T09:00:00.000Z')
  })

  test('Date.toString() strings with a GMT offset produce the instant the offset specifies', () => {
    expect(parseDate('Sun Feb 01 2026 07:18:00 GMT-0700 (Mountain Standard Time)')?.toISOString())
      .toBe('2026-02-01T14:18:00.000Z')
    expect(parseDate('Sun Feb 01 2026 10:00:00 GMT+0530 (India Standard Time)')?.toISOString())
      .toBe('2026-02-01T04:30:00.000Z')
  })

  test('date-times with different offsets compare by instant', () => {
    // reading these offsets as local time would reverse both comparisons
    const t1 = parseDate('2026-02-01T07:18:00-07:00')!   // 14:18Z
    const t2 = parseDate('2026-02-01T08:00:00+00:00')!   // 08:00Z
    expect(t1.getTime()).toBeGreaterThan(t2.getTime())
    const t3 = parseDate('2026-02-01T10:00:00+02:00')!   // 08:00Z
    const t4 = parseDate('2026-02-01T09:00:00+00:00')!   // 09:00Z
    expect(t3.getTime()).toBeLessThan(t4.getTime())
  })

  test('ISO date-times without an offset are local', () => {
    expect(parseDate('2026-02-01T07:18:00')?.toISOString()).toBe(new Date(2026, 1, 1, 7, 18).toISOString())
    expect(parseDate('2026-02-01T07:18')?.toISOString()).toBe(new Date(2026, 1, 1, 7, 18).toISOString())
    expect(parseDate('2026-02-01')?.toISOString()).toBe(new Date(2026, 1, 1).toISOString())
  })

  test('ISO date-times with a bare Z, a zone abbreviation or a malformed offset are local', () => {
    const local9am = new Date(2026, 1, 1, 9).toISOString()
    expect(parseDate('2026-02-01T09:00Z')?.toISOString()).toBe(local9am)
    expect(parseDate('2026-02-01T09:00:00Z')?.toISOString()).toBe(local9am)
    expect(parseDate('2026-02-01T09:00:00 EST')?.toISOString()).toBe(local9am)
    expect(parseDate('2026-02-01T09:00:00+05:3')?.toISOString()).toBe(local9am)
    expect(parseDate('2026-02-01T09:00:00+99:00')?.toISOString()).toBe(local9am)
    expect(parseDate('2026-02-01T09:00:00+14:30')?.toISOString()).toBe(local9am)
  })

  test('strings in Date.toISOString() format are read as local time, because CODAP saves local dates that way', () => {
    expect(parseDate('2026-02-01T09:00:00.000Z')?.toISOString()).toBe(new Date(2026, 1, 1, 9).toISOString())
  })
})

describe('parseTimeZoneOffset', () => {
  test('returns the offset in minutes for explicit numeric offsets', () => {
    expect(parseTimeZoneOffset('-07:00')).toBe(-420)
    expect(parseTimeZoneOffset('-0700')).toBe(-420)
    expect(parseTimeZoneOffset('+05:30')).toBe(330)
    expect(parseTimeZoneOffset('+0000')).toBe(0)
    expect(parseTimeZoneOffset('GMT-0700 (Mountain Standard Time)')).toBe(-420)
  })
  test('returns undefined when there is no numeric offset', () => {
    expect(parseTimeZoneOffset(undefined)).toBeUndefined()
    expect(parseTimeZoneOffset('Z')).toBeUndefined()
    expect(parseTimeZoneOffset('GMT')).toBeUndefined()
    expect(parseTimeZoneOffset('PDT')).toBeUndefined()
  })
  test('returns undefined for malformed or out-of-range offsets', () => {
    expect(parseTimeZoneOffset('+05:3')).toBeUndefined()
    expect(parseTimeZoneOffset('+053')).toBeUndefined()
    expect(parseTimeZoneOffset('+15:00')).toBeUndefined()
    expect(parseTimeZoneOffset('+14:30')).toBeUndefined()
    expect(parseTimeZoneOffset('-12:30')).toBeUndefined()
    expect(parseTimeZoneOffset('-14:00')).toBeUndefined()
    expect(parseTimeZoneOffset('+05:60')).toBeUndefined()
  })
  test('accepts the full range of real-world offsets', () => {
    expect(parseTimeZoneOffset('+14:00')).toBe(840)
    expect(parseTimeZoneOffset('-12:00')).toBe(-720)
    expect(parseTimeZoneOffset('+05:45')).toBe(345)
  })
})

describe('isValidDateSpec', () => {
  test('returns dateSpec when all values are valid', () => {
    const validDateSpec = {
      year: 2023,
      month: 7,
      day: 17,
      hour: 15,
      min: 30,
      sec: 45,
      subsec: 123
    }
    expect(isValidDateSpec(validDateSpec)).toEqual(validDateSpec)
  })
  test('returns null when year is NaN', () => {
    const invalidDateSpec = {
      year: NaN,
      month: 7,
      day: 17,
      hour: 15,
      min: 30,
      sec: 45,
      subsec: 123
    }
    expect(isValidDateSpec(invalidDateSpec)).toBeFalsy()
  })
  test('returns null when month is out of range', () => {
    const invalidDateSpec = {
      year: 2023,
      month: Infinity,
      day: 17,
      hour: 15,
      min: 30,
      sec: 45,
      subsec: 123
    }
    expect(isValidDateSpec(invalidDateSpec)).toBeFalsy()
  })
  test('returns null when day is out of range', () => {
    const invalidDateSpec = {
      year: 2023,
      month: 7,
      day: null,
      hour: 15,
      min: 30,
      sec: 45,
      subsec: 123
    }
    expect(isValidDateSpec(invalidDateSpec as any)).toBeFalsy()
  })
  test('returns null when hour is out of range', () => {
    const invalidDateSpec = {
      year: 2023,
      month: 7,
      day: 17,
      hour: -Infinity,
      min: 30,
      sec: 45,
      subsec: 123
    }
    expect(isValidDateSpec(invalidDateSpec)).toBeFalsy()
  })
  test('returns null when minute is out of range', () => {
    const invalidDateSpec = {
      year: 2023,
      month: 7,
      day: 17,
      hour: 15,
      min: undefined,
      sec: 45,
      subsec: 123
    }
    expect(isValidDateSpec(invalidDateSpec as any)).toBeFalsy()
  })
  test('returns null when second is out of range', () => {
    const invalidDateSpec = {
      year: 2023,
      month: 7,
      day: 17,
      hour: 15,
      min: 30,
      sec: "",
      subsec: 123
    }
    expect(isValidDateSpec(invalidDateSpec as any)).toBeFalsy()
  })
  test('returns null when subsecond is NaN', () => {
    const invalidDateSpec = {
      year: 2023,
      month: 7,
      day: 17,
      hour: 15,
      min: 30,
      sec: 45,
      subsec: NaN
    }
    expect(isValidDateSpec(invalidDateSpec)).toBeFalsy()
  })
})

describe('fixYear', () => {
  test('returns year when year is 4 digits', () => {
    expect(fixYear(2023)).toEqual(2023)
  })
  test('returns year when year is 3 digits', () => {
    expect(fixYear(100)).toEqual(100)
    expect(fixYear(123)).toEqual(123)
  })
  test('returns 20xx year when year is 2 digits and less than 50', () => {
    expect(fixYear(10)).toEqual(2010)
    expect(fixYear(49)).toEqual(2049)
  })
  test('returns 19xx year when year is 2 digits and greater than or equal to 50', () => {
    expect(fixYear(50)).toEqual(1950)
    expect(fixYear(99)).toEqual(1999)
  })
})

describe('parseTimeOfDay', () => {
  test('parses 24-hour times', () => {
    expect(parseTimeOfDay('13:45')).toEqual({ hours: 13, minutes: 45, seconds: 0 })
    expect(parseTimeOfDay('0:05')).toEqual({ hours: 0, minutes: 5, seconds: 0 })
    expect(parseTimeOfDay('09:05:30')).toEqual({ hours: 9, minutes: 5, seconds: 30 })
    expect(parseTimeOfDay('23:59:59.999')).toEqual({ hours: 23, minutes: 59, seconds: 59 })
    expect(parseTimeOfDay(' 13:45 ')).toEqual({ hours: 13, minutes: 45, seconds: 0 })
  })
  test('parses 12-hour times with am/pm', () => {
    expect(parseTimeOfDay('1:45 PM')).toEqual({ hours: 13, minutes: 45, seconds: 0 })
    expect(parseTimeOfDay('1:45pm')).toEqual({ hours: 13, minutes: 45, seconds: 0 })
    expect(parseTimeOfDay('12:30 am')).toEqual({ hours: 0, minutes: 30, seconds: 0 })
    expect(parseTimeOfDay('12:30 PM')).toEqual({ hours: 12, minutes: 30, seconds: 0 })
    expect(parseTimeOfDay('11:59:59 PM')).toEqual({ hours: 23, minutes: 59, seconds: 59 })
    expect(parseTimeOfDay('1:45\u00A0PM')).toEqual({ hours: 13, minutes: 45, seconds: 0 })
    expect(parseTimeOfDay('1:45\u202FPM')).toEqual({ hours: 13, minutes: 45, seconds: 0 })
  })
  test('rejects out-of-range values', () => {
    expect(parseTimeOfDay('24:00')).toBeUndefined()
    expect(parseTimeOfDay('12:60')).toBeUndefined()
    expect(parseTimeOfDay('12:30:60')).toBeUndefined()
    expect(parseTimeOfDay('0:30 am')).toBeUndefined()
    expect(parseTimeOfDay('13:30 pm')).toBeUndefined()
  })
  test('rejects non-time values', () => {
    expect(parseTimeOfDay(undefined)).toBeUndefined()
    expect(parseTimeOfDay(1345)).toBeUndefined()
    expect(parseTimeOfDay('')).toBeUndefined()
    expect(parseTimeOfDay('13')).toBeUndefined()
    expect(parseTimeOfDay('1:5')).toBeUndefined()
    expect(parseTimeOfDay('2019-05-25 10:04')).toBeUndefined()
    expect(parseTimeOfDay('5/25/2019 10:04')).toBeUndefined()
  })
  test('isTimeOfDayString', () => {
    expect(isTimeOfDayString('13:45')).toBe(true)
    expect(isTimeOfDayString('1:45 PM')).toBe(true)
    expect(isTimeOfDayString('2019-05-25')).toBe(false)
  })
  test('time-only strings are not treated as dates', () => {
    expect(isDateString('13:45')).toBe(false)
    expect(isDateString('13:45', true)).toBe(false)
  })
})

describe('inferDatePrecision', () => {
  test('reads values in the given date order', () => {
    expect(inferDatePrecision(['14/03/2026 10:04'])).toBeUndefined()
    expect(inferDatePrecision(['14/03/2026 10:04'], 'dmy')).toBe('minute')
    expect(inferDatePrecision(['14/03/2026'], 'dmy')).toBe('day')
  })

  test('returns the finest unit a single format specifies', () => {
    expect(inferDatePrecision(['1990'])).toBe('year')
    expect(inferDatePrecision(['5/2024'])).toBe('month')
    expect(inferDatePrecision(['2024-05'])).toBe('month')
    expect(inferDatePrecision(['May 2024'])).toBe('month')
    expect(inferDatePrecision(['5/1/2024'])).toBe('day')
    expect(inferDatePrecision(['2024-05-01'])).toBe('day')
    expect(inferDatePrecision(['May 1, 2024'])).toBe('day')
    expect(inferDatePrecision(['2024-05-01T10'])).toBe('hour')
    expect(inferDatePrecision(['5/1/2024 10:30'])).toBe('minute')
    expect(inferDatePrecision(['5/1/2024 10:30 PM'])).toBe('minute')
    expect(inferDatePrecision(['5/1/2024 10:30:15'])).toBe('second')
    expect(inferDatePrecision(['2024-05-01T10:30:15.250'])).toBe('millisecond')
  })

  test('returns the finest unit across values and skips values whose parts can\'t be identified', () => {
    expect(inferDatePrecision(['5/2024', '', '6/2024'])).toBe('month')
    expect(inferDatePrecision(['5/2024', 'NA', ' ', '?', '6/2024'])).toBe('month')
    expect(inferDatePrecision(['5/1/2024', '2024-05-01T10:30:15.250Z'])).toBe('day')
    expect(inferDatePrecision(['5/2024', '5/1/2024'])).toBe('day')
    expect(inferDatePrecision(['5/1/2024', '5/1/2024 10:30:15'])).toBe('second')
  })

  test('returns undefined when the precision can\'t be determined', () => {
    expect(inferDatePrecision([])).toBeUndefined()
    expect(inferDatePrecision(['', ''])).toBeUndefined()
    expect(inferDatePrecision(['abc', 'NA'])).toBeUndefined()
    expect(inferDatePrecision(['13/2024'])).toBeUndefined()
    expect(inferDatePrecision(['2024-05-01T00:00:00.000Z'])).toBeUndefined()
  })
})

describe("date order", () => {
  it("parses numeric dates in the given order", () => {
    expect(parseDate("3/4/2026")).toEqual(new Date(2026, 2, 4))
    expect(parseDate("3/4/2026", false, "dmy")).toEqual(new Date(2026, 3, 3))
    expect(parseDate("14.03.2026", false, "dmy")).toEqual(new Date(2026, 2, 14))
    expect(parseDate("14-03-2026", false, "dmy")).toEqual(new Date(2026, 2, 14))
    expect(parseDate("14.03.2026 10:04", false, "dmy")).toEqual(new Date(2026, 2, 14, 10, 4))
    expect(parseDate("14/03/2026 1:05 PM", false, "dmy")).toEqual(new Date(2026, 2, 14, 13, 5))
    expect(parseDate("14/3/26", false, "dmy")).toEqual(new Date(2026, 2, 14))
  })

  it("rejects out-of-range months and days in numeric dates", () => {
    expect(parseDate("14/03/2026")).toBeNull()
    expect(parseDate("2/15/2026", false, "dmy")).toBeNull()
    expect(parseDate("13/32/2026")).toBeNull()
    expect(parseDate("0/5/2026")).toBeNull()
    expect(parseDate("2/15/2026", true, "dmy")).toBeNull()
    expect(parseDate("1/0/2026")).toBeNull()
    expect(parseDate("1/32/2026")).toBeNull()
    expect(parseDate("13/1/2026")).toBeNull()
    expect(parseDate("31/12/2026", false, "dmy")).toEqual(new Date(2026, 11, 31))
    expect(parseDate("12/31/2026")).toEqual(new Date(2026, 11, 31))
    expect(parseDate("1/1/2026")).toEqual(new Date(2026, 0, 1))
  })

  it("rejects days that don't exist in the month instead of rolling over", () => {
    expect(parseDate("31/04/2026", false, "dmy")).toBeNull()
    expect(parseDate("31/04/2026", true, "dmy")).toBeNull()
    expect(parseDate("4/31/2026")).toBeNull()
    expect(parseDate("2/30/2026", true)).toBeNull()
    expect(parseDate("2/29/2026")).toBeNull()
    expect(parseDate("2/29/2024")).toEqual(new Date(2024, 1, 29))
    expect(parseDate("29.02.24", false, "dmy")).toEqual(new Date(2024, 1, 29))
    expect(parseDate("29.02.25", false, "dmy")).toBeNull()
    expect(parseDate("30/04/2026", false, "dmy")).toEqual(new Date(2026, 3, 30))
    expect(isDateString("31/04/2026", true, "dmy")).toBe(false)
  })

  it("reads numeric dates with leading spaces in the given order", () => {
    expect(parseDate(" 3/4/2026", true, "dmy")).toEqual(new Date(2026, 3, 3))
    expect(parseDate(" 14/03/2026", true, "dmy")).toEqual(new Date(2026, 2, 14))
    expect(parseDate(" 3/4/2026 10:00 GMT", true, "dmy")).toEqual(new Date("4/3/2026 10:00 GMT"))
  })

  it("requires a four-digit year with '-', and with '.' unless the day and month are zero-padded", () => {
    expect(parseDate("1.2.10", true, "dmy")).toBeNull()
    expect(parseDate("1.2.10", true)).toBeNull()
    expect(parseDate("1.10.24", true, "dmy")).toBeNull()
    expect(parseDate("01.1.24", false, "dmy")).toBeNull()
    expect(parseDate("1-2-10", false)).toBeNull()
    expect(parseDate("01-10-24", true, "dmy")).toBeNull()
  })

  it("reads zero-padded dotted dates with a two-digit year", () => {
    expect(parseDate("01.10.24", false, "dmy")).toEqual(new Date(2024, 9, 1))
    expect(parseDate("13.10.24", true, "dmy")).toEqual(new Date(2024, 9, 13))
    expect(parseDate("01.10.24 10:04", false, "dmy")).toEqual(new Date(2024, 9, 1, 10, 4))
    expect(parseDate("13.10.24")).toBeNull()
    expect(isDateString("01.10.24", false, "dmy")).toBe(true)
    expect(isDateString("1.10.24", true, "dmy")).toBe(false)
  })

  it("keeps parsing in-range numeric dates with a suffix the pattern doesn't handle", () => {
    for (const value of [
      "3/14/2026 10:00 GMT", "3/14/2026 14:30:00 UTC", "3/14/2026 10:04:05 GMT+0100",
      "3/14/2026 10:00:00 AM EST", "12/31/2025 23:59:59 Z", "3/4/2026  10:00"
    ]) {
      expect(parseDate(value, true)).toEqual(new Date(value))
      expect(isDateString(value, true)).toBe(true)
    }
    expect(parseDate("3/14/2026 10:00 GMT", true)).not.toBeNull()
  })

  it("reads suffixed numeric dates day-first and rejects ones the order or year form doesn't allow", () => {
    expect(parseDate("14/03/2026 10:00 GMT", true, "dmy")).toEqual(new Date("3/14/2026 10:00 GMT"))
    expect(isDateString("14/03/2026 10:00 GMT", true, "dmy")).toBe(true)
    expect(parseDate("2/15/2026 10:00 GMT", true, "dmy")).toBeNull()
    expect(isDateString("2/15/2026 10:00 GMT", true, "dmy")).toBe(false)
    expect(parseDate("14/03/2026 10:00 GMT", true)).toBeNull()
    expect(parseDate("1.2.10 10:00 GMT", true)).toBeNull()
  })

  it("leaves other formats alone", () => {
    expect(parseDate("2026-03-14", false, "dmy")).toEqual(new Date(2026, 2, 14))
    expect(parseDate("2026-03-14", false, "dmy")).toEqual(parseDate("2026-03-14"))
    expect(parseDate("2026.03.14", true, "dmy")).toEqual(new Date(2026, 2, 14))
    expect(parseDate("14 Mar 2026", true, "dmy")).toEqual(new Date(2026, 2, 14))
  })

  it("makes isDateString agree with parseDate", () => {
    expect(isDateString("3.14")).toBe(false)
    expect(isDateString("14.03", true, "dmy")).toBe(false)
    expect(isDateString("14.03.2026", false, "dmy")).toBe(true)
    expect(isDateString("2/15/2026", false, "dmy")).toBe(false)
    expect(isDateString("2/15/2026", true, "dmy")).toBe(false)
    expect(isDateString("2/15/2026")).toBe(true)
    expect(isDateString("1.2.10", true)).toBe(false)
  })

  it("finds evidence of the order of a numeric date", () => {
    expect(dateOrderEvidence("14/03/2026")).toBe("dmy")
    expect(dateOrderEvidence("3/14/2026")).toBe("mdy")
    expect(dateOrderEvidence("3.4.2026")).toBe("dmy")
    expect(dateOrderEvidence("03.04.26")).toBe("dmy")
    expect(dateOrderEvidence("3.4.26")).toBeUndefined()
    expect(dateOrderEvidence("3/4/2026")).toBeUndefined()
    expect(dateOrderEvidence("3-4-2026")).toBeUndefined()
    expect(dateOrderEvidence("14-3-2026")).toBe("dmy")
    expect(dateOrderEvidence("3-14-2026")).toBe("mdy")
    expect(dateOrderEvidence("2026-03-04")).toBeUndefined()
    expect(dateOrderEvidence("14/14/2026")).toBeUndefined()
    expect(dateOrderEvidence("31/04/2026")).toBeUndefined()
    expect(dateOrderEvidence("30/04/2026")).toBe("dmy")
    expect(dateOrderEvidence("14/03/2026 10:00 GMT")).toBe("dmy")
    expect(dateOrderEvidence(" 3/14/2026 10:00 GMT")).toBe("mdy")
    expect(dateOrderEvidence("3/4/2026 10:00 GMT")).toBeUndefined()
    expect(dateOrderEvidence("31/04/2026 10:00 GMT")).toBeUndefined()
    expect(dateOrderEvidence("31.04.2026 10:00 AM on 4/3/2026")).toBeUndefined()
    expect(dateOrderEvidence("1.2.10 10:00 AM on 4/3/2026")).toBeUndefined()
    expect(dateOrderEvidence("14/03/2026 10:00 AM on 4/3/2026")).toBeUndefined()
    // the instant falls on a different calendar day in UTC, which mustn't affect the evidence
    expect(dateOrderEvidence("14/03/2026 23:00 -1200")).toBe("dmy")
    expect(dateOrderEvidence("hello")).toBeUndefined()
  })

  it("infers the order from the majority of the evidence", () => {
    expect(inferDateOrder(["1/2/2003", "15/2/2003", "16/2/2003", "2/13/2003"])).toBe("dmy")
    expect(inferDateOrder(["15/2/2003", "16/2/2003", "2/16/2003", "2/13/2003"])).toBeUndefined()
    expect(inferDateOrder(["15/2/2003", "2/13/2003"])).toBeUndefined()
    expect(inferDateOrder(["1/2/2003", "3/4/2003"])).toBeUndefined()
    expect(inferDateOrder(["2/13/2003", "2/14/2003", "15/2/2003"])).toBe("mdy")
  })
})

describe("isNumericDateString", () => {
  it("is true for values that read as a numeric date in at least one order", () => {
    for (const value of [
      "1/2/2003", "14/03/2026", "3/14/2026", "14.03.2026", "14-03-2026", " 1/2/03 ", "3/4/2026 10:04", "01.10.24"
    ]) {
      expect(isNumericDateString(value)).toBe(true)
    }
  })

  it("is false for other values", () => {
    for (const value of [
      "2026-03-14", "March 14, 2026", "13/32/2026", "1.2.10", "1.10.24", "01-10-24", "hello", "", "12", "2003"
    ]) {
      expect(isNumericDateString(value)).toBe(false)
    }
    expect(isNumericDateString(undefined as any)).toBe(false)
  })
})

describe("isNumericDateValue", () => {
  it.each(["3/4/2026", "14.03.2026", "3/4/2026 10:00 GMT", "14/03/2026 10:00"])("accepts %s", value => {
    expect(isNumericDateValue(value)).toBe(true)
  })
  it.each(["Room 5", "5/6 is a ratio", "31/31/2026 10:00", "3/4/2026 banana", ""])("rejects %s", value => {
    expect(isNumericDateValue(value)).toBe(false)
  })
})

describe("reorderNumericDate", () => {
  it.each([
    ["5/3/2026", "dmy", "mdy", "3/5/2026"],
    ["05.03.2026", "dmy", "mdy", "03/05/2026"],
    ["01.10.24", "dmy", "mdy", "10/01/24"],
    ["14/3/2026 10:00", "dmy", "mdy", "3/14/2026 10:00"],
    ["14/03/2026 10:00 GMT", "dmy", "mdy", "03/14/2026 10:00 GMT"],
    ["3/14/2026", "mdy", "dmy", "14/3/2026"],
    ["3-4-2026", "mdy", "dmy", "4-3-2026"],
    [" 3/4/2026 ", "mdy", "mdy", "3/4/2026"]
  ] as const)("rewrites %s from %s to %s", (value, from, to, expected) => {
    expect(reorderNumericDate(value, from, to)).toBe(expected)
  })

  it.each([["3/14/2026", "dmy"], ["31/31/2026", "dmy"], ["Room 5", "mdy"], ["2026-03-04", "mdy"]] as const)(
    "returns undefined for %s, which isn't a numeric date valid %s", (value, from) => {
      expect(reorderNumericDate(value, from, from === "mdy" ? "dmy" : "mdy")).toBeUndefined()
    })
})

describe("parseMonthYear", () => {
  it("reads month-first and year-first months", () => {
    expect(parseMonthYear("3/2026")).toEqual(new Date(2026, 2, 1))
    expect(parseMonthYear("03.2026")).toEqual(new Date(2026, 2, 1))
    expect(parseMonthYear("2026-03")).toEqual(new Date(2026, 2, 1))
    expect(parseMonthYear("13/2026")).toBeUndefined()
    expect(parseMonthYear("3.5")).toBeUndefined()
  })

  it("keeps years before 100 literal", () => {
    expect(parseMonthYear("0099-04")?.getFullYear()).toBe(99)
    expect(parseMonthYear("04.0099")?.getFullYear()).toBe(99)
    expect(parseDate("4/0099", true)?.getFullYear()).toBe(99)
  })
})

describe("dottedMonthYearAsSlashed", () => {
  it("rewrites a dotted month and year with a slash", () => {
    expect(dottedMonthYearAsSlashed("04.2026")).toBe("04/2026")
    expect(dottedMonthYearAsSlashed(" 4.2026 ")).toBe("4/2026")
  })

  it("leaves other values alone", () => {
    expect(dottedMonthYearAsSlashed("13.2026")).toBeUndefined()
    expect(dottedMonthYearAsSlashed("0.2026")).toBeUndefined()
    expect(dottedMonthYearAsSlashed("4.20")).toBeUndefined()
    expect(dottedMonthYearAsSlashed("14.3.2026")).toBeUndefined()
    expect(dottedMonthYearAsSlashed("04/2026")).toBeUndefined()
  })
})

describe("month and year", () => {
  it("reads M/yyyy as a date in either order, without evidence for either", () => {
    expect(isDateString("3/2026")).toBe(true)
    expect(isDateString("03/2026")).toBe(true)
    expect(isDateString("13/2026")).toBe(false)
    expect(isDateString("0/2026")).toBe(false)
    expect(parseDate("3/2026")).toEqual(new Date(2026, 2, 1))
    expect(parseDate("3/2026", false, "dmy")).toEqual(new Date(2026, 2, 1))
    expect(dateOrderEvidence("3/2026")).toBeUndefined()
    expect(inferDateOrder(["3/2026", "12/2026"])).toBeUndefined()
    expect(inferDatePrecision(["3/2026", "12/2026"])).toBe("month")
  })
})

describe("years before 100", () => {
  it("reads years written with more than two digits literally", () => {
    expect(parseDate("0099-04-01")?.getFullYear()).toBe(99)
    expect(parseDate("0099-04-01 10:00")?.getHours()).toBe(10)
    expect(parseDate("4/1/0099")?.getFullYear()).toBe(99)
    expect(parseDate("0001-01-01")?.getFullYear()).toBe(1)
  })

  it("still reads one- and two-digit years as 19xx or 20xx", () => {
    expect(parseDate("4/1/99")?.getFullYear()).toBe(1999)
    expect(parseDate("4/1/05")?.getFullYear()).toBe(2005)
  })

  it("rolls a time zone offset back across the start of a year", () => {
    expect(parseDate("0099-01-01T00:30:00+01:00")?.toISOString()).toBe("0098-12-31T23:30:00.000Z")
  })
})
