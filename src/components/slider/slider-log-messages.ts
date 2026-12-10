import { LoggableObject, logMessageWithReplacement } from "../../lib/log-message"
import { DateUnit, MenuDurationUnit } from "../../utilities/date-utils"
import { t } from "../../utilities/translation/translate"
import { ISliderModel } from "./slider-model"
import {
  AnimationDirection, AnimationMode, ISliderScaleType, SliderStopReason, SliderType
} from "./slider-types"

// The log entries of the user's actions on a slider. Where V2 logged an action (apps/dg/components/slider/), the text
// matches V2's; the others follow the same pattern, `<prefix>: { "name": "<name>", "<field>": <value> }`. The text
// fills only its own placeholders, so `args` can carry more than it shows (e.g. the state a range changed from).
// (Each calls logMessageWithReplacement with its format inline, where the log-events dictionary's extractor finds it.)
const kCategory = "slider"

// a value slider's value, or a range slider's range
function sliderPosition(slider: ISliderModel): LoggableObject {
  return slider.isRangeSlider ? { low: slider.rangeLow, high: slider.rangeHigh } : { value: slider.value }
}

export function thumbDragLog(name: string, newValue: number) {
  return logMessageWithReplacement('sliderThumbDrag: { "name": "%@", "newValue": %@ }', { name, newValue }, kCategory)
}

// V2 edited the name and the value together, as an expression, e.g. "v1 = 3"
export function sliderEditLog(expression: string, success: boolean) {
  return logMessageWithReplacement("sliderEdit: { expression: '%@', result: %@ }",
                                   { expression, result: success ? "success" : "failure" }, kCategory)
}

export function beginAnimationLog(slider: ISliderModel) {
  return logMessageWithReplacement("sliderBeginAnimation: %@",
                                   { name: slider.name, ...sliderPosition(slider) }, kCategory)
}

export function endAnimationLog(slider: ISliderModel, reason: SliderStopReason) {
  return logMessageWithReplacement("sliderEndAnimation: %@",
                                   { name: slider.name, ...sliderPosition(slider), reason }, kCategory)
}

// V2 logged this under "sliderMaxPerSecond", with a stray space in its key; it has its own prefix here
export function multiplesOfLog(name: string, multipleOf?: number) {
  return logMessageWithReplacement('sliderMultiplesOf: { "name": "%@", "restrictMultiplesOf to": "%@" }',
                                   { name, restrictMultiplesOf: multipleOf ?? "" }, kCategory)
}

export function maxPerSecondLog(name: string, maxPerSecond: number) {
  return logMessageWithReplacement('sliderMaxPerSecond: { "name": "%@", "maxPerSecond to": "%@" }',
                                   { name, maxPerSecond }, kCategory)
}

// V2 logged the menu's (localized) label; the args add the locale-independent value
export function directionLog(name: string, direction: AnimationDirection) {
  return logMessageWithReplacement('sliderAnimationDirection: { "name": "%@", "to": "%@" }',
                                   { name, to: t(`DG.Slider.${direction}`), direction }, kCategory)
}

export function repetitionLog(name: string, mode: AnimationMode) {
  return logMessageWithReplacement('sliderRepetitionMode: { "name": "%@", "to": "%@" }',
                                   { name, to: t(`DG.Slider.${mode}`), mode }, kCategory)
}

export function sliderTypeLog(name: string, to: SliderType, from: SliderType) {
  return logMessageWithReplacement('sliderType: { "name": "%@", "to": "%@" }', { name, to, from }, kCategory)
}

export function scaleTypeLog(name: string, scaleType: ISliderScaleType) {
  return logMessageWithReplacement('sliderScaleType: { "name": "%@", "to": "%@" }', { name, to: scaleType }, kCategory)
}

export function minimumLog(name: string, min: number) {
  return logMessageWithReplacement('sliderChangeMinimum: { "name": "%@", "to": %@ }', { name, to: min }, kCategory)
}

export function maximumLog(name: string, max: number) {
  return logMessageWithReplacement('sliderChangeMaximum: { "name": "%@", "to": %@ }', { name, to: max }, kCategory)
}

export function dateUnitLog(name: string, dateMultipleOfUnit: DateUnit) {
  return logMessageWithReplacement('sliderDateMultipleOfUnit: { "name": "%@", "to": "%@" }',
                                   { name, to: dateMultipleOfUnit }, kCategory)
}

export function rangeWidthUnitLog(name: string, unit: MenuDurationUnit) {
  return logMessageWithReplacement('sliderRangeWidthUnit: { "name": "%@", "to": "%@" }', { name, to: unit }, kCategory)
}

export function configureFromAttributeLog(name: string, dataset: string, attribute: string) {
  return logMessageWithReplacement('sliderConfigureFromAttribute: { "name": "%@", "dataset": "%@", "attribute": "%@" }',
                                   { name, dataset, attribute }, kCategory)
}

export function rangeChangeLog(name: string, [low, high]: [number, number], [fromLow, fromHigh]: [number, number]) {
  return logMessageWithReplacement('sliderRangeChange: { "name": "%@", "to": [%@, %@] }',
                                   { name, low, high, fromLow, fromHigh }, kCategory)
}

export function rangeWidthLog(name: string, rangeWidth: number) {
  return logMessageWithReplacement('sliderRangeWidth: { "name": "%@", "to": %@ }', { name, to: rangeWidth }, kCategory)
}

export function resumeSelectionLog(name: string, low: number, high: number) {
  return logMessageWithReplacement('sliderResumeSelection: { "name": "%@", "range": [%@, %@] }',
                                   { name, low, high }, kCategory)
}
