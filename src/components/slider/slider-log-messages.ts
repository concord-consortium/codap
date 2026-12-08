import { LoggableObject, logMessageWithReplacement } from "../../lib/log-message"
import { DateUnit } from "../../utilities/date-utils"
import { t } from "../../utilities/translation/translate"
import { ISliderModel } from "./slider-model"
import { SliderStopReason } from "./slider-notifications"
import { AnimationDirection, AnimationMode, ISliderScaleType, SliderType } from "./slider-types"

// The log entries of the user's actions on a slider. Where V2 logged an action (apps/dg/components/slider/), the text
// matches V2's; the others follow the same pattern, `<prefix>: { "name": "<name>", "<field>": <value> }`. The text
// fills only its own placeholders, so `args` can carry more than it shows (e.g. the state a range changed from).
function sliderLog(format: string, args: LoggableObject) {
  return logMessageWithReplacement(format, args, "slider")
}

// a value slider's value, or a range slider's range
function sliderPosition(slider: ISliderModel): LoggableObject {
  return slider.isRangeSlider ? { low: slider.rangeLow, high: slider.rangeHigh } : { value: slider.value }
}

export function thumbDragLog(name: string, newValue: number) {
  return sliderLog('sliderThumbDrag: { "name": "%@", "newValue": %@ }', { name, newValue })
}

// V2 edited the name and the value together, as an expression, e.g. "v1 = 3"
export function sliderEditLog(expression: string, success: boolean) {
  return sliderLog("sliderEdit: { expression: '%@', result: %@ }",
                   { expression, result: success ? "success" : "failure" })
}

export function beginAnimationLog(slider: ISliderModel) {
  return sliderLog("sliderBeginAnimation: %@", { name: slider.name, ...sliderPosition(slider) })
}

export function endAnimationLog(slider: ISliderModel, reason: SliderStopReason) {
  return sliderLog("sliderEndAnimation: %@", { name: slider.name, ...sliderPosition(slider), reason })
}

// V2 logged this under "sliderMaxPerSecond", with a stray space in its key; it has its own prefix here
export function multiplesOfLog(name: string, multipleOf?: number) {
  return sliderLog('sliderMultiplesOf: { "name": "%@", "restrictMultiplesOf to": "%@" }',
                   { name, restrictMultiplesOf: multipleOf ?? "" })
}

export function maxPerSecondLog(name: string, maxPerSecond: number) {
  return sliderLog('sliderMaxPerSecond: { "name": "%@", "maxPerSecond to": "%@" }', { name, maxPerSecond })
}

// V2 logged the menu's (localized) label; the args add the locale-independent value
export function directionLog(name: string, direction: AnimationDirection) {
  return sliderLog('sliderAnimationDirection: { "name": "%@", "to": "%@" }',
                   { name, to: t(`DG.Slider.${direction}`), direction })
}

export function repetitionLog(name: string, mode: AnimationMode) {
  return sliderLog('sliderRepetitionMode: { "name": "%@", "to": "%@" }', { name, to: t(`DG.Slider.${mode}`), mode })
}

export function sliderTypeLog(name: string, to: SliderType, from: SliderType) {
  return sliderLog('sliderType: { "name": "%@", "to": "%@" }', { name, to, from })
}

export function scaleTypeLog(name: string, scaleType: ISliderScaleType) {
  return sliderLog('sliderScaleType: { "name": "%@", "to": "%@" }', { name, scaleType })
}

export function minimumLog(name: string, min: number) {
  return sliderLog('sliderChangeMinimum: { "name": "%@", "to": %@ }', { name, min })
}

export function maximumLog(name: string, max: number) {
  return sliderLog('sliderChangeMaximum: { "name": "%@", "to": %@ }', { name, max })
}

export function dateUnitLog(name: string, dateMultipleOfUnit: DateUnit) {
  return sliderLog('sliderDateMultipleOfUnit: { "name": "%@", "to": "%@" }', { name, dateMultipleOfUnit })
}

export function configureFromAttributeLog(name: string, dataset: string, attribute: string) {
  return sliderLog('sliderConfigureFromAttribute: { "name": "%@", "dataset": "%@", "attribute": "%@" }',
                   { name, dataset, attribute })
}

export function rangeChangeLog(name: string, [low, high]: [number, number], [fromLow, fromHigh]: [number, number]) {
  return sliderLog('sliderRangeChange: { "name": "%@", "to": [%@, %@] }', { name, low, high, fromLow, fromHigh })
}

export function rangeWidthLog(name: string, rangeWidth: number) {
  return sliderLog('sliderRangeWidth: { "name": "%@", "to": %@ }', { name, rangeWidth })
}

export function resumeSelectionLog(name: string, low: number, high: number) {
  return sliderLog('sliderResumeSelection: { "name": "%@", "range": [%@, %@] }', { name, low, high })
}
