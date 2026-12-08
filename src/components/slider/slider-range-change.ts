import { IApplyModelChangeOptions } from "../../models/history/history-service"
import { ITileModel } from "../../models/tiles/tile-model"
import { rangeChangeLog } from "./slider-log-messages"
import { ISliderModel } from "./slider-model"
import { changeSliderValueNotification, sliderChangeNotices } from "./slider-notifications"

// Options for committing a range change, from an edge or middle drag, the keys, or the Config palette's width; call
// it before the change. `priorRange` is the range the change began from, e.g. at the press of a drag (by default, the
// range now), which the log reports. The notifications and the log read the model when they run, after the change
// (or its undo or redo), so they report the committed (clamped, snapped) range.
export function rangeChangeOptions(slider: ISliderModel, tile?: ITileModel,
                                   priorRange: [number, number] = [slider.rangeLow, slider.rangeHigh]):
    IApplyModelChangeOptions {
  return {
    // V2 emits `change slider value` on the component when a thumb drag ends; see changeSliderValueNotification. The
    // global value's observer sends `global[<name>]`.
    ...sliderChangeNotices(tile, (state, sliderTile) => changeSliderValueNotification(sliderTile, state)),
    undoStringKey: "V3.Undo.slider.changeRange",
    redoStringKey: "V3.Redo.slider.changeRange",
    log: () => rangeChangeLog(slider.name, [slider.rangeLow, slider.rangeHigh], priorRange)
  }
}
