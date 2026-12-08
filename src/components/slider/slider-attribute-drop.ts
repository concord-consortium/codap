import { IDataSet } from "../../models/data/data-set"
import { ITileModel } from "../../models/tiles/tile-model"
import { configureFromAttributeLog } from "./slider-log-messages"
import { ISliderModel, isSliderModel } from "./slider-model"
import { changeSliderAttributeNotification, sliderChangeNotices } from "./slider-notifications"
import { isSliderTypeAvailable } from "./slider-utils"

// Whether the attribute can configure the slider: only a numeric/date attribute with values can. Flag-gated by the
// type that configuring yields: a selection slider stays one, anything else becomes a visibility slider. Scans the
// attribute's values, so callers rendering during a drag memoize it.
export function isSliderAttributeUsable(slider: ISliderModel, dataSet?: IDataSet, attrId?: string) {
  const configuredType = slider.sliderType === "selection" ? "selection" : "visibility"
  if (!isSliderTypeAvailable(configuredType) || !dataSet || !attrId) return false
  return !!slider.configurationExtent(dataSet, attrId)
}

// Whether the slider is already bound to the attribute in a way that configuring it from again would leave alone.
// A binding the attribute has since become incompatible with (e.g. a change of its type to Date) can be repaired by
// configuring the slider from it again.
function isBoundTo(slider: ISliderModel, dataSet: IDataSet, attrId: string) {
  return slider.dataSetId === dataSet.id && slider.attributeId === attrId && slider.isAttributeCompatible
}

// Whether an attribute drag onto the slider should be accepted: one that can configure it, other than the attribute
// it's already bound to, which wouldn't change it.
export function isSliderAttributeDropAllowed(slider: ISliderModel, dataSet?: IDataSet, attrId?: string) {
  if (!dataSet || !attrId || isBoundTo(slider, dataSet, attrId)) return false
  return isSliderAttributeUsable(slider, dataSet, attrId)
}

// Configures the slider from the attribute as a single undoable change. Configuring it from the attribute it's
// already bound to does nothing, rather than resetting its axis and range.
export function configureSliderFromAttribute(tile: ITileModel, dataSet: IDataSet, attrId: string) {
  const slider = tile.content
  if (!isSliderModel(slider) || isBoundTo(slider, dataSet, attrId) || !slider.configurationExtent(dataSet, attrId)) {
    return false
  }
  const attrName = dataSet.getAttribute(attrId)?.name ?? ""
  tile.applyModelChange(() => {
    slider.configureFromAttribute(dataSet, attrId)
  }, {
    ...sliderChangeNotices(tile, (state, sliderTile) => changeSliderAttributeNotification(sliderTile, state)),
    undoStringKey: "V3.Undo.slider.configureFromAttribute",
    redoStringKey: "V3.Redo.slider.configureFromAttribute",
    log: configureFromAttributeLog(slider.name, dataSet.name, attrName)
  })
  // binding an attribute is a gesture on the slider, so a selection slider selects its range
  slider.resumeSelection()
  return true
}
