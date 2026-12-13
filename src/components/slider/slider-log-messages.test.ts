import {
  beginAnimationLog, configureFromAttributeLog, dateUnitLog, directionLog, endAnimationLog, maximumLog,
  maxPerSecondLog, minimumLog, multiplesOfLog, rangeChangeLog, rangeWidthLog, repetitionLog, resumeSelectionLog,
  scaleTypeLog, sliderEditLog, sliderTypeLog, thumbDragLog
} from "./slider-log-messages"
import { setupSliderAndData } from "./slider-test-utils"

describe("slider log messages", () => {
  it("match V2's wording where V2 logged the action", () => {
    expect(thumbDragLog("v1", 3)).toMatchObject({
      message: 'sliderThumbDrag: { "name": "v1", "newValue": 3 }', args: { name: "v1", newValue: 3 },
      formatStr: 'sliderThumbDrag: { "name": "%@", "newValue": %@ }', category: "slider"
    })
    expect(sliderEditLog("v1 = 3", true)).toMatchObject({
      message: "sliderEdit: { expression: 'v1 = 3', result: success }",
      args: { expression: "v1 = 3", result: "success" }
    })
    expect(sliderEditLog("v1 = abc", false).message).toBe("sliderEdit: { expression: 'v1 = abc', result: failure }")
    expect(maxPerSecondLog("v1", 20).message).toBe('sliderMaxPerSecond: { "name": "v1", "maxPerSecond to": "20" }')
    expect(directionLog("v1", "lowToHigh")).toMatchObject({
      message: 'sliderAnimationDirection: { "name": "v1", "to": "Low to High" }',
      args: { name: "v1", to: "Low to High", direction: "lowToHigh" }
    })
    expect(repetitionLog("v1", "onceOnly")).toMatchObject({
      message: 'sliderRepetitionMode: { "name": "v1", "to": "Once Only" }',
      args: { name: "v1", to: "Once Only", mode: "onceOnly" }
    })
  })

  it("log the multiples setting under its own prefix, and a cleared one as empty", () => {
    expect(multiplesOfLog("v1", 0.5).message)
      .toBe('sliderMultiplesOf: { "name": "v1", "restrictMultiplesOf to": "0.5" }')
    expect(multiplesOfLog("v1", undefined).message)
      .toBe('sliderMultiplesOf: { "name": "v1", "restrictMultiplesOf to": "" }')
  })

  it("log playback with the slider's name, and its state and the stop's reason in the args", async () => {
    const { dataSet, slider } = await setupSliderAndData()
    expect(beginAnimationLog(slider)).toMatchObject({
      message: `sliderBeginAnimation: ${slider.name}`, args: { name: slider.name, value: slider.value }
    })
    slider.configureFromAttribute(dataSet, dataSet.attrFromName("a3")!.id)
    expect(endAnimationLog(slider, "end")).toMatchObject({
      message: `sliderEndAnimation: ${slider.name}`,
      args: { name: slider.name, low: slider.rangeLow, high: slider.rangeHigh, reason: "end" }
    })
  })

  it("log actions V2 didn't have in the same style", () => {
    expect(sliderTypeLog("v1", "visibility", "variable")).toMatchObject({
      message: 'sliderType: { "name": "v1", "to": "visibility" }',
      args: { name: "v1", to: "visibility", from: "variable" }
    })
    expect(scaleTypeLog("v1", "date")).toMatchObject({
      message: 'sliderScaleType: { "name": "v1", "to": "date" }', args: { name: "v1", to: "date" }
    })
    expect(minimumLog("v1", 0)).toMatchObject({
      message: 'sliderChangeMinimum: { "name": "v1", "to": 0 }', args: { name: "v1", to: 0 }
    })
    expect(maximumLog("v1", 12)).toMatchObject({
      message: 'sliderChangeMaximum: { "name": "v1", "to": 12 }', args: { name: "v1", to: 12 }
    })
    expect(dateUnitLog("v1", "day")).toMatchObject({
      message: 'sliderDateMultipleOfUnit: { "name": "v1", "to": "day" }', args: { name: "v1", to: "day" }
    })
    expect(configureFromAttributeLog("v1", "Mammals", "Height").message)
      .toBe('sliderConfigureFromAttribute: { "name": "v1", "dataset": "Mammals", "attribute": "Height" }')
    expect(rangeChangeLog("v1", [2, 5], [1, 4])).toMatchObject({
      message: 'sliderRangeChange: { "name": "v1", "to": [2, 5] }',
      args: { name: "v1", low: 2, high: 5, fromLow: 1, fromHigh: 4 }
    })
    expect(rangeWidthLog("v1", 3)).toMatchObject({
      message: 'sliderRangeWidth: { "name": "v1", "to": 3 }', args: { name: "v1", to: 3 }
    })
    expect(resumeSelectionLog("v1", 2, 5).message).toBe('sliderResumeSelection: { "name": "v1", "range": [2, 5] }')
  })
})
