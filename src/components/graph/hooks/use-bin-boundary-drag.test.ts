import { BinDetails } from "../plots/binned-dot-plot/bin-details"
import { kMinBinScreenWidth, maxBinsForAxis, minBinWidthForAxis } from "./use-bin-boundary-drag"

describe("minimum bin width", () => {
  it("allows as many bins as fit at the minimum pixel width", () => {
    expect(maxBinsForAxis(400)).toBe(400 / kMinBinScreenWidth)
    expect(maxBinsForAxis(419)).toBe(20)
  })

  it("spreads the data's range over the bins that fit, less a partial bin at each end", () => {
    // 20 bins fit on 400 pixels, leaving 18 for the range
    expect(minBinWidthForAxis(1800, 400)).toBe(100)
    // twice the range, twice the width
    expect(minBinWidthForAxis(3600, 400)).toBe(200)
    // 11 bins fit on 220 pixels, leaving 9
    expect(minBinWidthForAxis(1800, 220)).toBe(200)
    // only whole bins fit: 419 pixels holds 20, as 400 does
    expect(minBinWidthForAxis(1800, 419)).toBe(100)
  })

  it("keeps every bin at least the minimum pixel width, whatever the alignment", () => {
    const [min, max, axisPixels] = [3, 1803, 400]
    const width = minBinWidthForAxis(max - min, axisPixels)!
    for (const alignment of [0, 3, 50, 99.9, 103]) {
      const { totalNumberOfBins } = new BinDetails(min, max, width, alignment)
      expect(totalNumberOfBins).toBeLessThanOrEqual(maxBinsForAxis(axisPixels))
      expect(axisPixels / totalNumberOfBins).toBeGreaterThanOrEqual(kMinBinScreenWidth)
    }
  })

  it("has no minimum without a range or an axis length", () => {
    expect(minBinWidthForAxis(0, 400)).toBeUndefined()
    expect(minBinWidthForAxis(NaN, 400)).toBeUndefined()
    expect(minBinWidthForAxis(100, 0)).toBeUndefined()
  })

  it("allows only a few bins on an axis too short for more", () => {
    // e.g. a width of 1 over a range of 1,000,000 would otherwise draw a million bin boundaries
    const [min, max] = [0, 1_000_000]
    for (const axisPixels of [1, 19, 59, 79]) {
      const width = minBinWidthForAxis(max - min, axisPixels)!
      expect(width).toBe(max - min)
      // two bins, or three when rounding the bin edges to the width's precision moves one outward (alignment 1)
      for (const alignment of [0, 1, 250_000, 999_999]) {
        expect(new BinDetails(min, max, width, alignment).totalNumberOfBins).toBeLessThanOrEqual(3)
      }
    }
    // the first length with room for a fourth bin
    expect(minBinWidthForAxis(max - min, 80)).toBe((max - min) / 2)
  })
})
