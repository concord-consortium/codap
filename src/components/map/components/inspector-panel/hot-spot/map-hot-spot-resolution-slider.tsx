import { clsx } from "clsx"
import { observer } from "mobx-react-lite"
import { Label, Slider, SliderTrack } from "react-aria-components"
import { useTileModelContext } from "../../../../../hooks/use-tile-model-context"
import { logStringifiedObjectMessage } from "../../../../../lib/log-message"
import { ValueTextSliderThumb } from "../../../../common/value-text-slider-thumb"
import { gLocale } from "../../../../../utilities/translation/locale"
import { t } from "../../../../../utilities/translation/translate"
import { changeHotSpotResolutionNotification } from "../../../map-notifications"
import { IMapPointLayerModel } from "../../../models/map-point-layer-model"
import { bandwidthToResolution, resolutionLimit, resolutionToBandwidth } from "../../../utilities/hot-spot-utils"

const kResolutionStep = 0.01

/** Formats a bandwidth for screen readers, e.g. "850 meters" or "2.35 kilometers" */
export function formatBandwidth(bandwidthMeters: number) {
  const [value, unit] = bandwidthMeters < 1000 ? [bandwidthMeters, "meter"] : [bandwidthMeters / 1000, "kilometer"]
  return gLocale.formatNumber(value, { style: "unit", unit, maximumSignificantDigits: 3, unitDisplay: "long" })
}

interface IProps {
  mapPointLayerModel: IMapPointLayerModel
}

/**
 * Controls the hot spot bandwidth on an inverted log scale with the default bandwidth in the center: moving the
 * slider right increases the resolution by decreasing the bandwidth.
 */
export const MapHotSpotResolutionSlider = observer(function MapHotSpotResolutionSlider(
  { mapPointLayerModel }: IProps
) {
  const { hotSpotModel } = mapPointLayerModel
  const { tile } = useTileModelContext()

  const { defaultBandwidth, displayBandwidth } = hotSpotModel
  const resolution = bandwidthToResolution(displayBandwidth, defaultBandwidth)
  // Base the range on the committed bandwidth so that it doesn't change during a drag
  const limit = resolutionLimit(bandwidthToResolution(hotSpotModel.effectiveBandwidth, defaultBandwidth),
    kResolutionStep)
  const bandwidthText = formatBandwidth(displayBandwidth)
  // Look busy while the final hot spot is computed, but stay enabled so that the slider keeps keyboard focus
  const isBusy = hotSpotModel.isComputing && !hotSpotModel.shouldOptimize

  const commitBandwidth = (bandwidth: number) => {
    const from = hotSpotModel.effectiveBandwidth
    if (bandwidth === from) {
      // Nothing to commit, so just end the in-progress change.
      hotSpotModel.setDynamicBandwidth(undefined)
      return
    }

    hotSpotModel.applyModelChange(() => {
      hotSpotModel.setBandwidth(bandwidth)
    }, {
      notify: () => changeHotSpotResolutionNotification(tile, mapPointLayerModel, from, bandwidth),
      undoStringKey: "V3.Undo.map.changeHotSpotResolution",
      redoStringKey: "V3.Redo.map.changeHotSpotResolution",
      log: logStringifiedObjectMessage("mapAction: %@", {
        mapAction: "changeHotSpotResolution", bandwidth, dataset: mapPointLayerModel.dataConfiguration.dataset?.name
      })
    })
  }

  const handleChangeEnd = (newResolution: number) => {
    commitBandwidth(resolutionToBandwidth(newResolution, defaultBandwidth))
  }

  // Commit any in-progress change if focus leaves before the change ends
  const handleBlur = () => {
    const { dynamicBandwidth } = hotSpotModel
    if (dynamicBandwidth != null) commitBandwidth(dynamicBandwidth)
  }

  return (
    <Slider
      className={clsx("react-aria-Slider", { busy: isBusy })}
      minValue={-limit}
      maxValue={limit}
      step={kResolutionStep}
      value={resolution}
      onChange={(val: number) => hotSpotModel.setDynamicBandwidth(resolutionToBandwidth(val, defaultBandwidth))}
      onChangeEnd={handleChangeEnd}
      isDisabled={!hotSpotModel.isVisible}
      data-testid="map-hot-spot-resolution-slider"
    >
      <div className="palette-row slider-row">
        <Label className="form-label">{t("V3.Inspector.map.hotSpotResolution")}</Label>
        <SliderTrack>
          <ValueTextSliderThumb valueText={bandwidthText} onBlur={handleBlur}/>
        </SliderTrack>
      </div>
    </Slider>
  )
})
