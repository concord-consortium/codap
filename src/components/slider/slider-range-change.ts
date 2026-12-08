import { logMessageWithReplacement } from "../../lib/log-message"
import { IApplyModelChangeOptions } from "../../models/history/history-service"
import { ITileModel } from "../../models/tiles/tile-model"
import { ISliderModel } from "./slider-model"
import { changeSliderValueNotification } from "./slider-notifications"
import { getSliderState } from "./slider-state"

// Options for committing a range change, from an edge or middle drag or the Config palette's width. The
// notifications and the log read the model when they run, after the change, so they report the committed (clamped,
// snapped) range.
export function rangeChangeOptions(slider: ISliderModel, tile?: ITileModel): IApplyModelChangeOptions {
  return {
    // V2 emits `change slider value` on the component when a thumb drag ends; see changeSliderValueNotification. The
    // global value's observer sends `global[<name>]`.
    notify: () => changeSliderValueNotification(tile, getSliderState(slider)),
    undoStringKey: "V3.Undo.slider.changeRange",
    redoStringKey: "V3.Redo.slider.changeRange",
    log: () => logMessageWithReplacement("sliderRangeChange: { name: %@ = [%@, %@] }",
                { name: slider.name, low: slider.rangeLow, high: slider.rangeHigh }, "slider")
  }
}
