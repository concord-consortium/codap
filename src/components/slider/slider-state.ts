import { DateUnit } from "../../utilities/date-utils"
import { ISliderModel } from "./slider-model"
import { AnimationDirections, AnimationModes, ISliderScaleType, SliderType } from "./slider-types"

// A slider's whole state, in the keys and encodings `get component` uses (e.g. the animation direction and mode as
// indexes), so a plugin reads the same shape from a notification as from a request. The attribute and range are
// present only while an attribute is bound.
export interface ISliderState {
  globalValueName: string
  value: number
  sliderType: SliderType
  scaleType: ISliderScaleType
  lowerBound: number
  upperBound: number
  animationDirection: number
  animationMode: number
  animationRate: number
  multipleOf?: number
  dateMultipleOfUnit: DateUnit
  dataContext?: string
  attribute?: string
  lowValue?: number
  highValue?: number
}

// The value as the slider keeps it. A change to the axis's bounds moves the value within them, but only once the change
// is over (in a reaction), after its notices are built. A range slider's value is its low end, which is limited as
// it's read. (While the axis animates, the value is deliberately left outside its bounds.)
function sliderValue(slider: ISliderModel) {
  if (slider.isRangeSlider) return slider.rangeLow
  const { value } = slider.globalValue
  if (slider._isAxisAnimating) return value
  const [min, max] = slider.valueDomain
  return Math.min(max, Math.max(min, value))
}

export function getSliderState(slider: ISliderModel): ISliderState {
  const { attribute, dataSet } = slider
  const state: ISliderState = {
    globalValueName: slider.name,
    value: sliderValue(slider),
    sliderType: slider.sliderType,
    scaleType: slider.scaleType,
    lowerBound: slider.axis.min,
    upperBound: slider.axis.max,
    animationDirection: AnimationDirections.indexOf(slider.animationDirection),
    animationMode: AnimationModes.indexOf(slider.animationMode),
    animationRate: slider.animationRate,
    multipleOf: slider.multipleOf,
    dateMultipleOfUnit: slider.dateMultipleOfUnit
  }
  if (attribute && dataSet) {
    state.dataContext = dataSet.name
    state.attribute = attribute.name
    if (slider.isRangeSlider) {
      state.lowValue = slider.rangeLow
      state.highValue = slider.rangeHigh
    }
  }
  return state
}
