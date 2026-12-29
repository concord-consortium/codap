import { observer } from "mobx-react-lite"
import LayersIcon from "../../../../assets/icons/inspector-panel/layers-icon.svg"
import { logMessageWithReplacement, logStringifiedObjectMessage } from "../../../../lib/log-message"
import { t } from "../../../../utilities/translation/translate"
import { ITileModel } from "../../../../models/tiles/tile-model"
import { DisplayItemFormatControl } from "../../../data-display/inspector/display-item-format-control"
import { InspectorPalette } from "../../../inspector-panel"
import { PaletteCheckbox } from "../../../palette-checkbox"
import { isMapContentModel } from "../../models/map-content-model"
import { IMapLayerModel, isMapLayerModel } from "../../models/map-layer-model"
import { isMapPinLayerModel } from "../../models/map-pin-layer-model"
import { IMapPointLayerModel, isMapPointLayerModel } from "../../models/map-point-layer-model"
import { isMapPolygonLayerModel } from "../../models/map-polygon-layer-model"
import { MapHotSpotControl } from "./hot-spot/map-hot-spot-control"
import { MapBaseLayerControl } from "./map-base-layer-control"
import { DisclosureRow, LayerDisclosureProvider } from "../../../../prototype/layer-disclosure"
import { GridSizeSlider } from "../../../../prototype/grid-size-slider"
import { LayerKind, LayerTypeIcon, LayerTypeText } from "../../../../prototype/layer-type-icon"

import "./map-inspector.scss"

interface IProps {
  id?: string
  tile?: ITileModel
  panelRect?: DOMRect
  buttonRect?: DOMRect
  setShowPalette: (palette: string | undefined) => void
}

export const MapLayersPalette = observer(function MapLayersPalette(
  {id, tile, panelRect, buttonRect, setShowPalette}: IProps) {
  const mapModel = isMapContentModel(tile?.content) ? tile?.content : undefined
  if (!mapModel) return null

  const renderLayersFormattingControls = () => {

    const renderGridAndLinesSections = (pointLayer: IMapPointLayerModel) => (
      <>
        <div className="palette-form map-grid-controls">
          {/* PROTOTYPE (Mike 12/29): Grid is a section with a Grid Size slider (moved here from the map) */}
          <DisclosureRow layerId={pointLayer.id} sectionKey="grid" checked={pointLayer.gridModel.isVisible}
            label={t("DG.Inspector.mapGrid")}>
          <PaletteCheckbox data-testid={`map-layers-checkbox-grid-${pointLayer.id}`}
            isSelected={pointLayer.gridModel.isVisible}
            onChange={(checked) => {
              const op = checked ? 'show' : 'hide'
              pointLayer.gridModel.applyModelChange(() => {
                pointLayer.gridModel.setIsVisible(checked)
              }, {
                undoStringKey: `DG.Undo.map.${op}Grid`,
                redoStringKey: `DG.Redo.map.${op}Grid`,
                log: logStringifiedObjectMessage("mapAction: %@", {mapAction: `${op}Grid`})
              })
            }}
          >
            {t("DG.Inspector.mapGrid")}
          </PaletteCheckbox>
          </DisclosureRow>
          <GridSizeSlider pointLayer={pointLayer}/>
        </div>
        <div className="palette-form map-lines-controls">
          <PaletteCheckbox data-testid={`map-layers-checkbox-lines-${pointLayer.id}`}
            isSelected={pointLayer.connectingLinesAreVisible}
            onChange={(checked) => {
              const op = checked ? 'show' : 'hide'
              pointLayer.applyModelChange(() => {
                pointLayer.setConnectingLinesAreVisible(checked)
              }, {
                undoStringKey: `DG.Undo.map.${op}Lines`,
                redoStringKey: `DG.Redo.map.${op}Lines`,
                log: logStringifiedObjectMessage("mapAction: %@", {mapAction: `${op}ConnectingLines`})
              })
            }}
          >
            {t("DG.Inspector.mapLines")}
          </PaletteCheckbox>
        </div>
      </>
    )

    const renderOneFormatControl = (layer: IMapLayerModel) => {
      // PROTOTYPE (Mike 12/29): no inner "Pins" checkbox; the layer's own checkbox shows/hides its pins
      if (isMapPinLayerModel(layer)) return null

      const mapPointLayerModel = isMapPointLayerModel(layer) ? layer : undefined
      return (
        <>
          <DisplayItemFormatControl
            dataConfiguration={layer.dataConfiguration}
            displayItemDescription={layer.displayItemDescription}
            mapPointLayerModel={mapPointLayerModel}
            sameAsFillInBorderPicker  // PROTOTYPE (Mike 12/29)
          />
          <MapHotSpotControl mapPointLayerModel={mapPointLayerModel}/>
          {mapPointLayerModel && renderGridAndLinesSections(mapPointLayerModel)}
        </>
      )
    }

    return mapModel.layers.map(layer => {
      if (isMapLayerModel(layer)) {
        const layerLabelId = `map-layer-label-${layer.id}`
        // PROTOTYPE (Mike 12/29): the layer's kind, shown as an icon before its name (brief item 2)
        const layerKind: LayerKind | undefined = isMapPointLayerModel(layer) ? "points"
          : isMapPolygonLayerModel(layer) ? "boundaries" : isMapPinLayerModel(layer) ? "pins" : undefined
        const layerName = layer.titleCollection?.title ?? t("DG.Inspector.defaultLayerName")
        return (
          <div className="map-layer-controls" key={layer.id} role="group" aria-labelledby={layerLabelId}>
            <DisclosureRow layerId={layer.id} label={layerKind ? `${layerName}, ${layerKind}` : layerName}
              hasContent={!isMapPinLayerModel(layer)} contentsDisabled={!layer.isVisible}>
            <PaletteCheckbox
              data-testid={`map-layers-checkbox-layer-${layer.id}`}
              isSelected={layer.isVisible}
              onChange={(checked) => {
                const op = checked ? 'show' : 'hide'
                layer.applyModelChange(() => {
                  layer.setVisibility(checked)
                }, {
                  undoStringKey: `V3.Undo.map.${op}Layer`,
                  redoStringKey: `V3.Redo.map.${op}Layer`,
                  log: logMessageWithReplacement("Map layer changed: %@ %@", {op, type: layer.type}),
                })
              }}
            >
              {layerKind && <LayerTypeIcon kind={layerKind}/>}
              <span id={layerLabelId}>
                {layerName}
                {layerKind && <LayerTypeText kind={layerKind}/>}
              </span>
            </PaletteCheckbox>
            </DisclosureRow>
            {renderOneFormatControl(layer)}
          </div>)
      }
    })
  }

  return (
    <InspectorPalette
      id={id}
      title={t("DG.Inspector.layers")}
      Icon={<LayersIcon/>}
      setShowPalette={setShowPalette}
      panelRect={panelRect}
      buttonRect={buttonRect}
      tileType="map"
    >
      <MapBaseLayerControl tile={tile}/>
      {/* PROTOTYPE (Mike 12/29): expand/collapse for layers and sections */}
      <LayerDisclosureProvider tileId={tile?.id ?? ""}
        layerIds={mapModel.layers.filter(isMapLayerModel).map(layer => layer.id)}>
        {renderLayersFormattingControls()}
      </LayerDisclosureProvider>
    </InspectorPalette>
  )
})
