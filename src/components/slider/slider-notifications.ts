import { isAlive } from "mobx-state-tree"
import { ICoreNotification } from "../../data-interactive/notification-core-types"
import { IApplyModelChangeOptions } from "../../models/history/history-service"
import { getTileModel, ITileModel } from "../../models/tiles/tile-model"
import { updateTileNotification } from "../../models/tiles/tile-notifications"
import { getDocumentContentFromNode } from "../../utilities/mst-document-utils"
import { kSliderTileType } from "./slider-defs"
import { resumeSelectionLog } from "./slider-log-messages"
import { ISliderModel, isSliderModel } from "./slider-model"
import { getSliderState, ISliderState } from "./slider-state"
import { SliderStopReason, SliderType } from "./slider-types"

// The settings a `change slider value` notification can name, by their `get component` keys
export type SliderSettingKey =
  "multipleOf" | "animationRate" | "animationDirection" | "animationMode" | "scaleType" | "dateMultipleOfUnit" |
  "rangeWidthUnit"

// Every slider notification carries the slider's whole state (see ISliderState) as an additive `state` field, so a
// plugin needn't ask CODAP for it. Each is a no-op for a tile that isn't a slider, so it's safe to call from generic
// notify callbacks.
function sliderNotification(tile: Maybe<ITileModel>, operation: string, values: Record<string, unknown>,
                            state: ISliderState) {
  if (tile?.content.type !== kSliderTileType) return
  return updateTileNotification(operation, { ...values, state }, tile)
}

// V2 emits `change slider value` on the component resource when the editable value is set, on `mouseUp` after a
// thumb drag (apps/dg/components/slider/slider_controller.js ~:225, slider_view.js ~:330), and when any of the
// Settings options (multiples, speed, direction, repetition) changes, since those share the value's command
// (slider_controller.js:220). V2's payload is bare ({ operation, type:'DG.SliderView' }). V3 adds `to`, which is
// always the slider's value (a range slider's is its low end), and, for a setting, the additive `setting` (its
// `get component` key) and `settingValue`, so V2 plugins hear what they did and V3-aware plugins learn what changed.
// V2 also emits the global `global[<name>]` notification from the model observer; V3 mirrors that with its own
// observer in models/global/global-value-notifications.ts.
export function changeSliderValueNotification(tile: Maybe<ITileModel>, state: ISliderState,
                                              setting?: SliderSettingKey) {
  const values = setting ? { to: state.value, setting, settingValue: state[setting] } : { to: state.value }
  return sliderNotification(tile, "change slider value", values, state)
}

// `from` is the type the slider had before the change, or before the undo or redo of it
export function changeSliderTypeNotification(tile: Maybe<ITileModel>, state: ISliderState, from: SliderType) {
  return sliderNotification(tile, "change slider type", { from, to: state.sliderType }, state)
}

export function changeSliderAttributeNotification(tile: Maybe<ITileModel>, state: ISliderState) {
  const { dataContext, attribute } = state
  return sliderNotification(tile, "change slider attribute", { dataContext, attribute }, state)
}

// V2 sent `change axis bounds` when a slider's axis was dragged (its axis view is the graph's). The notice is built
// before the slider moves a value the new bounds leave out, so its state has the value the slider will keep.
export function sliderAxisBoundsNotification(tile: Maybe<ITileModel>, state: ISliderState) {
  const newBounds = { lower: state.lowerBound, upper: state.upperBound }
  const slider = tile?.content
  if (!isSliderModel(slider)) return sliderNotification(tile, "change axis bounds", { newBounds }, state)
  const value = slider.boundedValue
  const range = state.lowValue != null ? { lowValue: value, highValue: value + slider.width } : {}
  return sliderNotification(tile, "change axis bounds", { newBounds }, { ...state, value, ...range })
}

export function startSliderAnimationNotification(tile: Maybe<ITileModel>, state: ISliderState) {
  return sliderNotification(tile, "start slider animation", {}, state)
}

export function stopSliderAnimationNotification(tile: Maybe<ITileModel>, state: ISliderState,
                                                reason?: SliderStopReason) {
  return sliderNotification(tile, "stop slider animation", reason ? { reason } : {}, state)
}

export function resumeSliderSelectionNotification(tile: Maybe<ITileModel>, state: ISliderState) {
  return sliderNotification(tile, "resume slider selection", {}, state)
}

// builds a slider notice from its tile and its state, as they are when the notice is sent
export type SliderNoticeFn = (tile: ITileModel, state: ISliderState) => Maybe<ICoreNotification>

// The notices of an undoable slider change, to spread into its applyModelChange options. Each describes the slider
// as it is when the notice is sent: after the change, or after its undo or redo, which may differ from the state the
// change left or began from, since playback and plugins change the slider without undo in the meantime. The tile is
// looked up by its id then: undoing the slider's close (after this change) restores it as a new tile instance.
export function sliderChangeNotices(tile: Maybe<ITileModel>, notice: SliderNoticeFn):
    Pick<IApplyModelChangeOptions, "notify" | "undoNotifyWhenSent" | "redoNotifyWhenSent"> {
  if (tile?.content.type !== kSliderTileType) return {}
  const tileId = tile.id
  const content = getDocumentContentFromNode(tile)
  const current = () => {
    const liveTile = content && isAlive(content) ? content.getTile(tileId) : isAlive(tile) ? tile : undefined
    const slider = liveTile?.content
    return isSliderModel(slider) && liveTile ? notice(liveTile, getSliderState(slider)) : undefined
  }
  return { notify: current, undoNotifyWhenSent: current, redoNotifyWhenSent: current }
}

// The notices of a change to one of the slider's settings: V2 sent `change slider value` when a setting changed; see
// changeSliderValueNotification
export function sliderSettingNotices(slider: ISliderModel, setting: SliderSettingKey) {
  return sliderChangeNotices(getTileModel(slider),
                             (sliderTile, state) => changeSliderValueNotification(sliderTile, state, setting))
}

// Logs and notifies an action the model doesn't record, such as starting playback, without an undo entry or
// dirtying the document.
export function sendSliderEvent(slider: ISliderModel, options: Pick<IApplyModelChangeOptions, "log" | "notify">) {
  slider.applyModelChange(() => {}, { noDirty: true, ...options })
}

// Resumes a paused selection slider for a gesture of the user's on it, and logs and notifies plugins if it was paused.
// (Binding an attribute or changing the type resumes it too, but as part of a change with its own log entry.)
export function resumeSliderSelectionByUser(slider: ISliderModel, tile: Maybe<ITileModel>) {
  if (!slider.resumeSelection()) return
  sendSliderEvent(slider, {
    log: resumeSelectionLog(slider.name, slider.rangeLow, slider.rangeHigh),
    notify: () => resumeSliderSelectionNotification(tile, getSliderState(slider))
  })
}
