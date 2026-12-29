import { clsx } from "clsx"
import { observer } from "mobx-react-lite"
import { ReactNode, useId } from "react"
import { Radio, RadioGroup } from "react-aria-components"
import { useTileModelContext } from "../../../hooks/use-tile-model-context"
import { logStringifiedObjectMessage } from "../../../lib/log-message"
import { isFeatureEnabled } from "../../../models/feature-flags/feature-flag-manager"
import { t } from "../../../utilities/translation/translate"
import { ColorSetting } from "../../common/color-setting"
import { If } from "../../common/if"
import { PaletteCheckbox } from "../../palette-checkbox"
import { DisclosureRow } from "../../../prototype/layer-disclosure"
import { IMapPointLayerModel, isMapPointDisplayType } from "../../map/models/map-point-layer-model"
import {
  changeStrokeColorAndAlphaNotification, toggleStrokeSameAsFillNotification
} from "../data-display-notifications"
import { PointDisplayType } from "../data-display-types"
import { IDataConfigurationModel } from "../models/data-configuration-model"
import { IDisplayItemDescriptionModel } from "../models/display-item-description-model"
import {
  LegendBinCountInput, LegendBinsSelect, LegendColorControls, LegendRangeInputs
} from "./legend-color-controls"
import { PlotBackgroundControls } from "./plot-background-controls"
import { PointSizeSlider } from "./point-size-slider"

import "./display-item-format-control.scss"

interface IPaletteSectionProps {
  title?: string
  children: ReactNode
}

// Groups controls under a heading when given a title, and renders them bare otherwise.
function PaletteSection({ title, children }: IPaletteSectionProps) {
  const titleId = useId()

  if (!title) return <>{children}</>

  return (
    <section className="palette-section" aria-labelledby={titleId}>
      <h3 className="palette-section-title" id={titleId}>{title}</h3>
      {children}
    </section>
  )
}

interface IDisplayItemFormatControlProps {
  dataConfiguration: IDataConfigurationModel
  displayItemDescription: IDisplayItemDescriptionModel
  mapPointLayerModel?: IMapPointLayerModel
  pointDisplayType?: PointDisplayType
  isTransparent?: boolean
  onBackgroundTransparencyChange?: (isTransparent: boolean) => void
  plotBackgroundColor?: string
  onBackgroundColorChange?: (color: string) => void
  // The map layers palette omits this: it repeats these controls per layer under the layer's own
  // name, so a heading inside each would be noise.
  showSectionHeaders?: boolean
  // PROTOTYPE (Mike 12/29): the map puts "Same as fill" in the Border Color panel instead of the checkbox
  sameAsFillInBorderPicker?: boolean
}

export const DisplayItemFormatControl = observer(function DisplayItemFormatControl(
  props: IDisplayItemFormatControlProps
) {
  const {
    dataConfiguration, displayItemDescription, mapPointLayerModel, pointDisplayType,
    isTransparent, onBackgroundTransparencyChange, plotBackgroundColor, onBackgroundColorChange,
    showSectionHeaders, sameAsFillInBorderPicker
  } = props
  const { tile } = useTileModelContext()
  const legendAttrID = dataConfiguration.attributeID("legend")
  const attrType = dataConfiguration.attributeType("legend")
  const dataPointsTitle = showSectionHeaders ? t("V3.Inspector.section.dataPoints") : undefined
  const graphTitle = showSectionHeaders ? t("V3.Inspector.section.graph") : undefined
  const optionsDisabled = !!mapPointLayerModel && !mapPointLayerModel.pointsAreVisible
  // with "Same as fill" in the panel, the Border Color button stays usable while the border is linked
  const strokeDisabled = optionsDisabled || (!sameAsFillInBorderPicker && displayItemDescription.pointStrokeSameAsFill)

  const handlePointTypeChange = (pointType: string) => {
    if (!isMapPointDisplayType(pointType)) return

    mapPointLayerModel?.applyModelChange(
      () => mapPointLayerModel.setDisplayType(pointType),
      {
        undoStringKey: "V3.Undo.map.inspector.changePointType",
        redoStringKey: "V3.Redo.map.inspector.changePointType",
        log: "Changed point type"
      }
    )
  }

  const handlePointsVisibilityChange = (checked: boolean) => {
    const op = checked ? "show" : "hide"
    mapPointLayerModel?.applyModelChange(
      () => mapPointLayerModel.setPointsAreVisible(checked),
      {
        undoStringKey: `DG.Undo.map.${op}Points`,
        redoStringKey: `DG.Redo.map.${op}Points`,
        log: logStringifiedObjectMessage("mapAction: %@", {mapAction: `${op}Points`})
      }
    )
  }

  const handlePointStrokeColorChange = (color: string) => {
    displayItemDescription.applyModelChange(
      () => {
        displayItemDescription.setPointStrokeColor(color)
        // PROTOTYPE: picking a color in the panel unlinks "Same as fill"
        if (sameAsFillInBorderPicker) displayItemDescription.setPointStrokeSameAsFill(false)
      },
      {
        notify: () => changeStrokeColorAndAlphaNotification(tile, color),
        undoStringKey: "DG.Undo.graph.changeStrokeColor",
        redoStringKey: "DG.Redo.graph.changeStrokeColor",
        log: "Changed stroke color"
      }
    )
  }

  return (
    <div className="palette-form">
      <PaletteSection title={dataPointsTitle}>
        {mapPointLayerModel &&
          <DisclosureRow layerId={mapPointLayerModel.id} sectionKey="points"
            checked={mapPointLayerModel.pointsAreVisible} label={t("DG.Inspector.mapPoints")}>
            <PaletteCheckbox data-testid={`map-layers-checkbox-points-${mapPointLayerModel.id}`}
              isSelected={mapPointLayerModel.pointsAreVisible}
              onChange={handlePointsVisibilityChange}
            >
              {t("DG.Inspector.mapPoints")}
            </PaletteCheckbox>
          </DisclosureRow>
        }
        <If condition={!!(mapPointLayerModel && legendAttrID)}>
          <RadioGroup
            isDisabled={optionsDisabled}
            value={mapPointLayerModel?.displayType}
            onChange={handlePointTypeChange}
            aria-label={t("V3.map.inspector.displayType")}
          >
            <Radio value="points" data-testid="point-type-points-radio-button">
              {() => (
                <>
                  <div className="radio-indicator" />
                  {t("V3.map.inspector.displayAsPoints")}
                </>
              )}
            </Radio>
            <Radio value="heatmap" data-testid="point-type-heatmap-radio-button">
              {() => (
                <>
                  <div className="radio-indicator" />
                  {t("V3.map.inspector.displayAsHeatmap")}
                </>
              )}
            </Radio>
          </RadioGroup>
        </If>

        <If condition={!displayItemDescription.isPolygon}>
          <PointSizeSlider
            displayItemDescription={displayItemDescription}
            disabled={optionsDisabled}
            pointDisplayType={pointDisplayType}
          />
        </If>

        <LegendColorControls
          dataConfiguration={dataConfiguration}
          displayItemDescription={displayItemDescription}
          disabled={optionsDisabled}
        />

        {/* Not for a legend this display cannot honor: every point is drawn in the missing-value
            color, so binning and range have nothing to act on. */}
        <If condition={attrType === "numeric" && !dataConfiguration.legendAttributeIsInoperable}>
          <LegendBinsSelect dataConfiguration={dataConfiguration} disabled={optionsDisabled} />
          <If condition={isFeatureEnabled("legendBinCount")}>
            <LegendBinCountInput dataConfiguration={dataConfiguration} disabled={optionsDisabled} />
          </If>
          <If condition={isFeatureEnabled("legendRange")}>
            <LegendRangeInputs dataConfiguration={dataConfiguration} disabled={optionsDisabled} />
          </If>
        </If>

        <div className={clsx("stroke-section", { disabled: strokeDisabled })}
          aria-disabled={strokeDisabled || undefined}>
          <div className="palette-row color-picker-row">
            <label className="form-label color-picker">{t("DG.Inspector.stroke")}</label>
            <ColorSetting propertyLabel={t("DG.Inspector.stroke")} testIdSuffix="stroke"
                              disabled={strokeDisabled}
                              onColorChange={(color) => handlePointStrokeColorChange(color)}
                              swatchBackgroundColor={displayItemDescription.pointStrokeColor}
                              sameAsFill={sameAsFillInBorderPicker ? {
                                color: displayItemDescription.pointColor,
                                isSelected: displayItemDescription.pointStrokeSameAsFill,
                                label: t("DG.Inspector.strokeSameAsFill"),  // "Border color same as fill" (Mike 12/29)
                                onSelect: () => displayItemDescription.applyModelChange(
                                  () => displayItemDescription.setPointStrokeSameAsFill(true),
                                  {
                                    notify: () => toggleStrokeSameAsFillNotification(tile, true),
                                    undoStringKey: "DG.Undo.graph.changeStrokeColor",
                                    redoStringKey: "DG.Redo.graph.changeStrokeColor",
                                    log: "Changed stroke color"
                                  }
                                )
                              } : undefined}/>
          </div>
        </div>
        <If condition={!sameAsFillInBorderPicker}>
        <PaletteCheckbox
          data-testid="stroke-same-as-fill-checkbox"
          isDisabled={optionsDisabled}
          isSelected={displayItemDescription.pointStrokeSameAsFill}
          onChange={(checked) => {
            displayItemDescription.applyModelChange(
              () => displayItemDescription.setPointStrokeSameAsFill(checked),
              {
                notify: () => toggleStrokeSameAsFillNotification(tile, checked),
                undoStringKey: "DG.Undo.graph.changeStrokeColor",
                redoStringKey: "DG.Redo.graph.changeStrokeColor",
                log: "Changed stroke color"
              }
            )
          }}
        >
          {t("DG.Inspector.strokeSameAsFill")}
        </PaletteCheckbox>
        </If>
      </PaletteSection>

      <If condition={!!(onBackgroundTransparencyChange && onBackgroundColorChange)}>
        <PaletteSection title={graphTitle}>
          <PlotBackgroundControls
            isTransparent={isTransparent}
            onBackgroundTransparencyChange={onBackgroundTransparencyChange!}
            plotBackgroundColor={plotBackgroundColor}
            onBackgroundColorChange={onBackgroundColorChange!}
          />
        </PaletteSection>
      </If>
    </div>
  )
})
