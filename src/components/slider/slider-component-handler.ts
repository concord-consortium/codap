import { SetRequired } from "type-fest"
import { applySnapshot, getSnapshot } from "mobx-state-tree"
import { cloneDeep } from "lodash"
import { V2Slider } from "../../data-interactive/data-interactive-component-types"
import { DIValues } from "../../data-interactive/data-interactive-types"
import { DIComponentHandler } from "../../data-interactive/handlers/component-handler"
import { errorResult } from "../../data-interactive/handlers/di-results"
import { toGlobalValue } from "../../data-interactive/handlers/global-handler"
import { appState } from "../../models/app-state"
import { GlobalValueManager } from "../../models/global/global-value-manager"
import { isDateUnit, isDateWidthUnit } from "../../utilities/date-utils"
import { t } from "../../utilities/translation/translate"
import { kSliderTileType, kV2SliderType } from "./slider-defs"
import { ISliderModel, ISliderSnapshot, isSliderModel } from "./slider-model"
import { getSliderState } from "./slider-state"
import { AnimationDirections, AnimationModes, isSliderScaleType } from "./slider-types"

interface IAxisBounds {
  min?: number
  max?: number
}

function validateInput(values: DIValues | undefined, sliderModel?: ISliderModel):
  { error: ReturnType<typeof errorResult>, validatedValues?: never, axisBounds?: never } |
  { error?: never, validatedValues: Partial<ISliderSnapshot>, axisBounds: IAxisBounds }
{
  if (!values) {
    return {validatedValues: {}, axisBounds: {}}
  }
  const {
    animationDirection: _animationDirection,
    animationMode: _animationMode,
    animationRate,
    globalValueName,
    lowerBound,
    multipleOf,
    upperBound,
    scaleType,
    dateMultipleOfUnit,
    rangeWidthUnit,
  } = values as V2Slider

  const snapshot: Partial<ISliderSnapshot> = {}

  if (globalValueName) {
    const { document } = appState
    const globalManager = document.content?.getFirstSharedModelByType(GlobalValueManager)
    const global = globalManager?.getValueByName(globalValueName)
    if (!global) {
      return {error: errorResult(t("V3.DI.Error.globalNotFound", { vars: [globalValueName] }))}
    }
    snapshot.globalValue = global.id

    // If this is a new slider, or the global is being changed, check for multiple sliders
    if (sliderModel?.globalValue.id !== global.id) {
      // Multiple sliders for one global value are not allowed
      let existingTile = false
      document.content?.tileMap.forEach(sliderTile => {
        if (isSliderModel(sliderTile.content) && sliderTile.content.globalValue.id === global.id) {
          existingTile = true
        }
      })
      if (existingTile) {
        return {error: errorResult(t("V3.DI.Error.noMultipleSliders", { vars: [globalValueName] }))}
      }
    }
  }

  if (dateMultipleOfUnit != null) {
    if (!isDateUnit(dateMultipleOfUnit)) {
      return {error: errorResult(t("V3.DI.Error.unsupportedDateUnit", { vars: [dateMultipleOfUnit] }))}
    }
    snapshot.dateMultipleOfUnit = dateMultipleOfUnit
  }

  if (rangeWidthUnit != null) {
    if (!isDateWidthUnit(rangeWidthUnit)) {
      return {error: errorResult(t("V3.DI.Error.unsupportedDateUnit", { vars: [rangeWidthUnit] }))}
    }
    snapshot.rangeWidthUnit = rangeWidthUnit
  }

  if (scaleType != null) {
    if (!isSliderScaleType(scaleType)) {
      return {error: errorResult(t("V3.DI.Error.unsupportedScaleType", { vars: [scaleType] }))}
    }
    snapshot.scaleType = scaleType
  }

  if (_animationDirection != null) {
    const directionNumber = Number(_animationDirection)
    if (isNaN(directionNumber) || directionNumber < 0 || directionNumber >= AnimationDirections.length) {
      return {error: errorResult(t("V3.DI.Error.unsupportedAnimationDirection", { vars: [_animationDirection] }))}
    }
    snapshot.animationDirection = AnimationDirections[directionNumber]
  }

  if (_animationMode != null) {
    const modeNumber = Number(_animationMode)
    if (isNaN(modeNumber) || modeNumber < 0 || modeNumber >= AnimationModes.length) {
      return {error: errorResult(t("V3.DI.Error.unsupportedAnimationMode", { vars: [_animationMode] }))}
    }
    snapshot.animationMode = AnimationModes[modeNumber]
  }

  if (multipleOf != null) {
    // a number or text that reads as one, as for the slider's value
    const _multipleOf = toGlobalValue(multipleOf)
    if (_multipleOf == null) {
      return {error: errorResult(t("V3.DI.Error.valueNotNumber", { vars: ["multipleOf"] }))}
    }
    // taken as positive, as setMultipleOf does for the inspector
    snapshot.multipleOf = Math.abs(_multipleOf)
  }

  if (animationRate != null) {
    // a number or text that reads as one, other than 0 (a rate of 0 can't animate); taken as
    // positive, as setAnimationRate does for the inspector
    const _animationRate = toGlobalValue(animationRate)
    if (_animationRate == null || _animationRate === 0) {
      return {error: errorResult(t("V3.DI.Error.valueNotNonZeroNumber", { vars: ["animationRate"] }))}
    }
    snapshot._animationRate = Math.abs(_animationRate)
  }

  // A bound that isn't finite would be saved as null, and the document would then fail to load
  const axisBounds: IAxisBounds = {}
  if (lowerBound != null) {
    axisBounds.min = toGlobalValue(lowerBound)
    if (axisBounds.min == null) {
      return {error: errorResult(t("V3.DI.Error.valueNotNumber", { vars: ["lowerBound"] }))}
    }
  }
  if (upperBound != null) {
    axisBounds.max = toGlobalValue(upperBound)
    if (axisBounds.max == null) {
      return {error: errorResult(t("V3.DI.Error.valueNotNumber", { vars: ["upperBound"] }))}
    }
  }

  return { validatedValues: snapshot, axisBounds }
}

// checked before anything changes, as update global does
function validateValue(value: V2Slider["value"]) {
  const _value = value != null ? toGlobalValue(value) : undefined
  if (value != null && _value == null) return { error: errorResult(t("V3.DI.Error.globalIllegalValue")) }
  return { value: _value }
}

export const sliderComponentHandler: DIComponentHandler = {
  create({ values }) {
    const { error, validatedValues, axisBounds } = validateInput(values)
    if (error) {
      return error
    }
    const {
      _animationRate,
      animationDirection,
      animationMode,
      dateMultipleOfUnit,
      globalValue,
      multipleOf,
      rangeWidthUnit,
      scaleType,
    } = validatedValues

    if (!globalValue) return {}

    const { min, max } = axisBounds
    function getAxis(): ISliderSnapshot["axis"] {
      if (min == null || max == null) {
        return undefined
      }

      const baseAxis: ISliderSnapshot["axis"] =
        { min, max, place: "bottom" }
      baseAxis.type = (scaleType || "numeric")
      return baseAxis
    }

    const content: SetRequired<ISliderSnapshot, "type"> = {
      type: kSliderTileType,
      animationDirection,
      animationMode,
      _animationRate,
      multipleOf,
      scaleType,
      dateMultipleOfUnit,
      rangeWidthUnit,
      axis: getAxis(),
      globalValue
    }

    return { content }
  },
  get(content) {
    if (isSliderModel(content)) {
      return { type: kV2SliderType, ...getSliderState(content) }
    }
  },

  // run before the generic properties are applied, so a refused update changes nothing
  validateUpdate(content, values) {
    if (!isSliderModel(content)) return
    return validateInput(values, content).error ?? validateValue((values as V2Slider).value).error
  },

  update(content, values) {
    if (!isSliderModel(content)) return { success: false }

    const {
      multipleOf,
      value,
    } = values as V2Slider

    const { error, validatedValues, axisBounds } = validateInput(values, content)
    if (error) {
      return error
    }
    const { error: valueError, value: _value } = validateValue(value)
    if (valueError) return valueError

    const {
      scaleType,
    } = validatedValues

    const snapshot = {
      ...cloneDeep(getSnapshot(content)),
      ...validatedValues,
    }

    if (scaleType != null) {
      // The scaleType has already been validated, so we can safely use it
      snapshot.axis.type = scaleType
    }
    if (axisBounds.min != null) {
      snapshot.axis.min = axisBounds.min
    }
    if (axisBounds.max != null) {
      snapshot.axis.max = axisBounds.max
    }

    applySnapshot(content, snapshot)

    if (_value != null || multipleOf != null) {
      content.globalValue.setValue(content.roundToIncrement(_value ?? content.globalValue.value))
    }

    return { success: true }
  }
}
