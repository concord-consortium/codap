import { BinDetails } from "../plots/binned-dot-plot/bin-details"
import { kMinBinScreenWidth, maxBinsForAxis, minBinWidthForAxis } from "./use-bin-boundary-drag"

describe("minimum bin width", () => {
  it("allows as many bins as fit at the minimum pixel width", () => {
    expect(maxBinsForAxis(400)).toBe(400 / kMinBinScreenWidth)
    expect(maxBinsForAxis(419)).toBe(20)
  })

  it("depends only on the data's range and the axis length", () => {
    // 20 bins fit on 400 pixels; allowing two partial bins at the ends leaves 18 for the range
    expect(minBinWidthForAxis(1800, 400)).toBe(100)
    expect(minBinWidthForAxis(1800, 400)).toBe(minBinWidthForAxis(1800, 400))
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

  it("has no minimum without a range or room for more than two bins", () => {
    expect(minBinWidthForAxis(0, 400)).toBeUndefined()
    expect(minBinWidthForAxis(NaN, 400)).toBeUndefined()
    expect(minBinWidthForAxis(100, 59)).toBeUndefined()
  })
})
