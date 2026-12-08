import { getSliderState } from "./slider-state"
import { setupSliderAndData } from "./slider-test-utils"
import { getSliderWidthUnitChoices } from "./slider-utils"

describe("getSliderState", () => {
  it("describes a variable slider without range or attribute keys", async () => {
    const { slider } = await setupSliderAndData()
    const state = getSliderState(slider)
    expect(state).toMatchObject({
      globalValueName: slider.name, value: slider.value, sliderType: "variable", scaleType: slider.scaleType,
      lowerBound: slider.axis.min, upperBound: slider.axis.max, animationRate: slider.animationRate,
      dateMultipleOfUnit: slider.dateMultipleOfUnit
    })
    expect("lowValue" in state).toBe(false)
    expect("highValue" in state).toBe(false)
    expect("dataContext" in state).toBe(false)
    expect("attribute" in state).toBe(false)
  })

  it("describes a bound visibility slider", async () => {
    const { dataSet, slider } = await setupSliderAndData()
    slider.configureFromAttribute(dataSet, dataSet.attrFromName("a3")!.id)
    const state = getSliderState(slider)
    expect(state).toMatchObject({
      sliderType: "visibility", dataContext: dataSet.name, attribute: "a3",
      value: slider.rangeLow, lowValue: slider.rangeLow, highValue: slider.rangeHigh
    })
  })

  it("leaves out the range of a range slider with no attribute bound", async () => {
    const { slider } = await setupSliderAndData()
    slider.setSliderType("visibility")
    const state = getSliderState(slider)
    expect(state.sliderType).toBe("visibility")
    expect("lowValue" in state).toBe(false)
    expect("attribute" in state).toBe(false)
  })

  it("gives a date range slider's width unit, as shown, and no unit for other sliders", async () => {
    const { slider } = await setupSliderAndData()
    expect("rangeWidthUnit" in getSliderState(slider)).toBe(false)
    slider.setSliderType("visibility")
    expect("rangeWidthUnit" in getSliderState(slider)).toBe(false)
    slider.setScaleType("date")
    expect(getSliderState(slider).rangeWidthUnit).toBe(slider.widthUnit)
    // the next unit the span offers
    const unit = getSliderWidthUnitChoices(slider.widthUnitSpan)[1]
    slider.setRangeWidthUnit(unit)
    expect(getSliderState(slider).rangeWidthUnit).toBe(unit)
    // a unit the span doesn't offer gives way to the largest one it does
    slider.setRangeWidthUnit("second")
    expect(getSliderState(slider).rangeWidthUnit).toBe(getSliderWidthUnitChoices(slider.widthUnitSpan)[0])
  })

  it("encodes direction and mode as indexes, as get component does", async () => {
    const { slider } = await setupSliderAndData()
    slider.setAnimationDirection("highToLow")
    slider.setAnimationMode("onceOnly")
    expect(getSliderState(slider)).toMatchObject({ animationDirection: 2, animationMode: 1 })
  })

  it("gives a range slider's value as its low end, which the axis may limit before the value is saved", async () => {
    const { dataSet, slider } = await setupSliderAndData()
    slider.configureFromAttribute(dataSet, dataSet.attrFromName("a3")!.id)
    const [lower, upper] = slider.axis.domain
    slider.setRange(lower, lower + slider.width)
    slider.axis.setDynamicDomain(lower + 1, upper + 1)
    const state = getSliderState(slider)
    expect(state.lowValue).toBe(lower + 1)
    expect(state.value).toBe(state.lowValue)
  })

  it("gives a variable slider's value as stored, even outside the axis, where a plugin may put it", async () => {
    const { slider } = await setupSliderAndData()
    slider.axis.setDomain(0, 50)
    slider.globalValue.setValue(100)
    expect(getSliderState(slider).value).toBe(100)
  })
})
