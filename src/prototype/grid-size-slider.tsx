// PROTOTYPE (Mike 12/29): the map's grid-size slider moves from the map itself (map-grid-slider.tsx, Chakra, shown
// in a corner of the map while any grid is on) into the Layers palette, as a "Grid Size" row in each point layer's
// Grid section. Same range, step, undo/redo, notification and log as the map slider; per layer (the map slider set
// every visible grid at once). Disabled while the layer's grid is off.

import { observer } from "mobx-react-lite"
import { useRef } from "react"
import { Label, Slider, SliderThumb, SliderTrack } from "react-aria-components"
import { useTileModelContext } from "../hooks/use-tile-model-context"
import { logStringifiedObjectMessage } from "../lib/log-message"
import { changeGridSizeNotification } from "../components/map/map-notifications"
import { IMapPointLayerModel } from "../components/map/models/map-point-layer-model"
import { t } from "../utilities/translation/translate"

export const GridSizeSlider = observer(function GridSizeSlider(
  { pointLayer }: { pointLayer: IMapPointLayerModel }) {
  const { tile } = useTileModelContext()
  const { gridModel } = pointLayer
  const fromRef = useRef<number | undefined>(undefined)

  const handleChange = (value: number) => {
    if (fromRef.current === undefined) fromRef.current = gridModel.gridMultiplier
    gridModel.setDynamicGridMultiplier(value)
  }

  const handleChangeEnd = (value: number) => {
    const from = fromRef.current ?? gridModel.gridMultiplier
    fromRef.current = undefined
    if (value === from) {
      gridModel.setGridMultiplier(from)              // unchanged value; just ends the drag (clears the dynamic one)
      return
    }
    gridModel.applyModelChange(() => gridModel.setGridMultiplier(value), {
      notify: () => changeGridSizeNotification(tile, from, value),
      undoStringKey: "DG.Undo.map.changeGridSize",
      redoStringKey: "DG.Redo.map.changeGridSize",
      log: logStringifiedObjectMessage("Map grid size changed: %@", { from, to: value })
    })
  }

  return (
    <Slider minValue={0.3} maxValue={3} step={0.1} value={gridModel.gridMultiplier}
      onChange={handleChange} onChangeEnd={handleChangeEnd} isDisabled={!gridModel.isVisible}
      data-testid={`map-layers-grid-size-slider-${pointLayer.id}`}>
      <div className="palette-row slider-row">
        <Label className="form-label">{t("V3.Inspector.map.gridSize")}</Label>
        <SliderTrack>
          <SliderThumb/>
        </SliderTrack>
      </div>
    </Slider>
  )
})
