import { IApplyModelChangeOptions } from "../../models/history/history-service"
import { ITileModel } from "../../models/tiles/tile-model"
import { rangeChangeLog } from "./slider-log-messages"
import { ISliderModel } from "./slider-model"
import { changeSliderValueNotification, sliderChangeNotices } from "./slider-notifications"
import { getSliderState, ISliderState } from "./slider-state"

// Options for committing a range change, from an edge or middle drag, the keys, or the Config palette's width; call
// it before the change. `prior` is the state the change began from, e.g. at the press of a drag, which undo restores
// (by default, the state now). The notifications and the log read the model when they run, after the change, so they
// report the committed (clamped, snapped) range.
export function rangeChangeOptions(slider: ISliderModel, tile?: ITileModel,
                                   prior = getSliderState(slider)): IApplyModelChangeOptions {
  const priorRange: [number, number] = [prior.lowValue ?? prior.value, prior.highValue ?? prior.value]
  return {
    // V2 emits `change slider value` on the component when a thumb drag ends; see changeSliderValueNotification. The
    // global value's observer sends `global[<name>]`.
    ...sliderChangeNotices(tile, (state: ISliderState) => changeSliderValueNotification(tile, state), prior),
    undoStringKey: "V3.Undo.slider.changeRange",
    redoStringKey: "V3.Redo.slider.changeRange",
    log: () => rangeChangeLog(slider.name, [slider.rangeLow, slider.rangeHigh], priorRange)
  }
}
