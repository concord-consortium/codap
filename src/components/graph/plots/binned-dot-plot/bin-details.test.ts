import { BinDetails, isFixedBinWidthUnit } from "./bin-details"

describe("BinDetails", () => {
  it("should create a valid BinDetails instance", () => {
    const binDetails = new BinDetails(0, 100)
    expect(binDetails.isValid).toBe(true)
  })

  it("should have default bin width and alignment", () => {
    const binDetails = new BinDetails(0, 100)
    expect(binDetails.binWidth).toBeDefined()
    expect(binDetails.binAlignment).toBeDefined()
  })

  it("should calculate bin edges correctly", () => {
    const binDetails = new BinDetails(0, 100, 10, 0)
    expect(binDetails.getMinBinEdge()).toBe(0)
    expect(binDetails.getMaxBinEdge()).toBe(110)
    expect(binDetails.getBinEdge(0)).toBe(0)
    expect(binDetails.getBinEdge(5)).toBe(50)
    expect(binDetails.getBinEdge(10)).toBe(100)
  })

  it("should calculate total number of bins correctly", () => {
    const binDetails = new BinDetails(0, 100, 10, 0)
    expect(binDetails.getTotalNumberOfBins()).toBe(11)
  })

  it("should determine bin for a given case value", () => {
    const binDetails = new BinDetails(0, 100, 10, 0)
    expect(binDetails.getBinForValue(0)).toBe(0)
    expect(binDetails.getBinForValue(5)).toBe(0)
    expect(binDetails.getBinForValue(25)).toBe(2)
    expect(binDetails.getBinForValue(100)).toBe(10)
  })

  it("should avoid floating point precision issues when determining bin for a case value", () => {
    const binDetails = new BinDetails(2.5, 4, 0.2, 2.4)
    expect(binDetails.getBinForValue(2.5)).toBe(0)
    expect(binDetails.getBinForValue(2.6)).toBe(1)
    expect(binDetails.getBinForValue(3.0)).toBe(3)
    expect(binDetails.getBinForValue(3.8)).toBe(7)
    expect(binDetails.getBinForValue(4.0)).toBe(8)
  })

  it("should determine bin for large values such as dates in seconds", () => {
    const minDate = Date.UTC(2024, 0, 5) / 1000
    const maxDate = Date.UTC(2024, 11, 20) / 1000
    const dateBinDetails = new BinDetails(minDate, maxDate)
    expect(dateBinDetails.binValuePrecision).toBeLessThan(0)
    expect(dateBinDetails.getBinForValue(minDate)).toBe(0)
    expect(dateBinDetails.getBinForValue((minDate + maxDate) / 2)).toBe(3)
    expect(dateBinDetails.getBinForValue(maxDate)).toBe(6)

    const binDetails = new BinDetails(1000000, 5000000)
    expect(binDetails.getBinForValue(1000000)).toBe(0)
    expect(binDetails.getBinForValue(3500000)).toBe(2)
    expect(binDetails.getBinForValue(4900000)).toBe(3)
    expect(binDetails.getBinForValue(5000000)).toBe(4)
  })

  it("should keep values just below a bin edge in the lower bin", () => {
    const dayInSeconds = 86400
    const minDate = Date.UTC(2024, 0, 5) / 1000
    const maxDate = minDate + 10 * dayInSeconds - 300
    const binDetails = new BinDetails(minDate, maxDate, dayInSeconds, minDate)
    const firstEdge = minDate + dayInSeconds
    expect(binDetails.getBinForValue(firstEdge - 1)).toBe(0)
    expect(binDetails.getBinForValue(firstEdge)).toBe(1)
    expect(binDetails.totalNumberOfBins).toBe(10)
    expect(binDetails.getBinForValue(maxDate)).toBe(9)

    const numericBinDetails = new BinDetails(0, 14, 2, 0)
    expect(numericBinDetails.getBinForValue(11.99)).toBe(5)
    expect(numericBinDetails.getBinForValue(12)).toBe(6)

    const wideBinDetails = new BinDetails(1e9, 1.5e9 - 0.001, 1e8, 1e9)
    expect(wideBinDetails.totalNumberOfBins).toBe(5)
    expect(wideBinDetails.getBinForValue(1.5e9 - 0.001)).toBe(4)
  })

  it("should include a max value within floating-point error of the last bin edge in the last bin", () => {
    const binDetails = new BinDetails(1e9, 1.5e9 - 1e-6, 1e8, 1e9)
    expect(binDetails.totalNumberOfBins).toBe(6)
    expect(binDetails.getBinForValue(1.5e9 - 1e-6)).toBe(5)
  })

  it("should put large values exactly on a narrow bin edge in the upper bin", () => {
    const minDate = Date.UTC(2024, 0, 5) / 1000
    const binDetails = new BinDetails(minDate, minDate + 1, 0.2, minDate)
    expect(binDetails.getBinEdge(3)).toBe(minDate + 0.6)
    expect(binDetails.getBinForValue(minDate + 0.6)).toBe(3)
    expect(binDetails.getBinForValue(minDate + 0.59)).toBe(2)
  })

  it("should put negative values exactly on a bin edge in the upper bin", () => {
    const binDetails = new BinDetails(-1, 0, 0.1, -1)
    expect(binDetails.getBinForValue(-0.3)).toBe(7)
    expect(binDetails.getBinForValue(-0.31)).toBe(6)
  })

  it("should determine bin for values whose bin value precision is zero", () => {
    const binDetails = new BinDetails(1000, 1500)
    expect(binDetails.binValuePrecision).toBe(0)
    expect(binDetails.getBinForValue(1060)).toBe(0)
    expect(binDetails.getBinForValue(1250)).toBe(2)
  })

  it("should calculate bin midpoints correctly", () => {
    const binDetails = new BinDetails(0, 100, 10, 0)
    expect(binDetails.getBinMidpoint(0)).toBe(5)
    expect(binDetails.getBinMidpoint(1)).toBe(15)
    expect(binDetails.getBinMidpoint(2)).toBe(25)
    expect(binDetails.getBinMidpoint(10)).toBe(105)
  })
  describe("default width for dates", () => {
    const day = 24 * 60 * 60

    it("uses the largest of hour, minute and second, with a 1, 2 or 5 × 10ⁿ count", () => {
      // 30 days / 4 = 180 hours, rounded down to 100 hours
      const month = new BinDetails(0, 30 * day, undefined, undefined, { isDate: true })
      expect(month.defaultBinWidthUnit).toBe("hour")
      expect(month.binWidth).toBe(100 * 3600)

      // 1 hour / 4 = 15 minutes, rounded down to 10 minutes
      const hour = new BinDetails(0, 3600, undefined, undefined, { isDate: true })
      expect(hour.defaultBinWidthUnit).toBe("minute")
      expect(hour.binWidth).toBe(600)

      // 100 seconds / 4 = 25 seconds, rounded down to 20 seconds
      const seconds = new BinDetails(0, 100, undefined, undefined, { isDate: true })
      expect(seconds.defaultBinWidthUnit).toBe("second")
      expect(seconds.binWidth).toBe(20)
    })

    it("uses fractions of a second for spans under four seconds", () => {
      // 1.2 seconds / 4 = 0.3 seconds, rounded down to 0.2 (well away from a rounding boundary)
      const binDetails = new BinDetails(0, 1.2, undefined, undefined, { isDate: true })
      expect(binDetails.defaultBinWidthUnit).toBe("second")
      expect(binDetails.binWidth).toBe(0.2)
    })

    it("keeps a given width and has no default unit", () => {
      const binDetails = new BinDetails(0, 30 * day, 7200, 0, { isDate: true })
      expect(binDetails.binWidth).toBe(7200)
      expect(binDetails.defaultBinWidthUnit).toBeUndefined()
    })

    it("gives numeric values a nice width and no unit", () => {
      const binDetails = new BinDetails(0, 30 * day)
      expect(binDetails.binWidth).toBe(500000)
      expect(binDetails.defaultBinWidthUnit).toBeUndefined()
    })
  })

  describe("isFixedBinWidthUnit", () => {
    it("accepts only the fixed-length units", () => {
      expect(["hour", "minute", "second"].every(isFixedBinWidthUnit)).toBe(true)
      // calendar units, other units, non-strings
      ;["day", "month", "millisecond", "fortnight", "", undefined, null, 3600].forEach(value => {
        expect(isFixedBinWidthUnit(value)).toBe(false)
      })
    })
  })
})
