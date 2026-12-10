import { DateUnit, MenuDurationUnit } from "../../utilities/date-utils"
import { ISliderModel } from "./slider-model"
import { AnimationDirections, AnimationModes, ISliderScaleType, SliderType } from "./slider-types"

// A slider's whole state, in the keys and encodings `get component` uses (e.g. the animation direction and mode as
// indexes), so a plugin reads the same shape from a notification as from a request. The attribute and range are
// present only while an attribute is bound, and the width's unit only for a date range slider.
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
  rangeWidthUnit?: MenuDurationUnit
  dataContext?: string
  attribute?: string
  lowValue?: number
  highValue?: number
}

export function getSliderState(slider: ISliderModel): ISliderState {
  const { attribute, dataSet } = slider
  const state: ISliderState = {
    globalValueName: slider.name,
    // A range slider's value is its low end, which an axis change may limit before the limited value is saved. A
    // variable slider's value is as stored, which a plugin may have put outside the axis.
    value: slider.isRangeSlider ? slider.rangeLow : slider.globalValue.value,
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
  if (slider.isRangeSlider && slider.scaleType === "date") state.rangeWidthUnit = slider.widthUnit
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
