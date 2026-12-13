import { DurationUnit, durationUnits } from "../../utilities/date-utils"

export const kSliderClass = "slider-wrapper"
export const kSliderClassSelector = `.${kSliderClass}`
// Marks an element within a slider whose presses and keys aren't gestures on the slider, so they don't resume a paused
// selection slider: e.g. the attribute menu, where choosing an attribute resumes the slider when it binds it. Spread
// the props onto the element; test for it with the selector.
export const kNoSelectionResumeProps = { "data-no-selection-resume": "" } as const
export const kNoSelectionResumeSelector = "[data-no-selection-resume]"

export const kDefaultSliderWidth = 300
export const kDefaultSliderHeight = 200
export const kSliderWidthLayoutAdj = 4

export const kDefaultSliderAxisTop = 0
export const kDefaultSliderAxisHeight = 24
export const kDefaultSliderPadding = 10

export const kDefaultSliderAxisMin = -0.5
export const kDefaultSliderAxisMax = 11.5

// values are translation string keys; indices are v2 values
export const AnimationDirections = ["backAndForth", "lowToHigh", "highToLow"] as const
export type AnimationDirection = typeof AnimationDirections[number]
export const kDefaultAnimationDirection = "lowToHigh"
export const kDefaultDateMultipleOfUnit = "day"

// values are translation string keys; indices are v2 values
export const AnimationModes = ["nonStop", "onceOnly"] as const
export type AnimationMode = typeof AnimationModes[number]

// why playback stopped: the play/stop button, a once-only run reaching its end, the user changing the value or
// range, a selection slider pausing, or a range slider losing its attribute (its prompt replaces the thumb)
export type SliderStopReason = "button" | "end" | "userChange" | "paused" | "unbound"
export const kDefaultAnimationMode = "onceOnly"

export const kDefaultAnimationRate = 20 // frames/second

export const kAnimationDefaults = {
  animationMode: kDefaultAnimationMode,
  animationDirection: kDefaultAnimationDirection,
  animationRate: kDefaultAnimationRate
}

export const SliderScaleTypes = ["numeric", "date"] as const
export type ISliderScaleType = typeof SliderScaleTypes[number]
export const kDefaultSliderScaleType = "numeric"
export function isSliderScaleType(value: any): value is ISliderScaleType {
  return SliderScaleTypes.includes(value)
}

// a date slider's range width is shown in any duration unit but millisecond
export type SliderWidthUnit = Exclude<DurationUnit, "millisecond">
export const SliderWidthUnits = durationUnits.filter((unit): unit is SliderWidthUnit => unit !== "millisecond")
export function isSliderWidthUnit(value: any): value is SliderWidthUnit {
  return (SliderWidthUnits as readonly string[]).includes(value)
}

export const SliderTypes = ["variable", "visibility", "selection"] as const
export type SliderType = typeof SliderTypes[number]
export const kDefaultSliderType: SliderType = "variable"

// initial width of a range slider's thumb, as a fraction of the axis range
export const kDefaultRangeFraction = 0.1

export type FixValueFn = (value: number) => number
