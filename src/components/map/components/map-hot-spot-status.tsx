import { useLayoutEffect, useState } from "react"
import { observer } from "mobx-react-lite"
import { t } from "../../../utilities/translation/translate"
import { IMapContentModel } from "../models/map-content-model"
import { isMapPointLayerModel } from "../models/map-point-layer-model"

import "./map-hot-spot-status.scss"

// Wait before announcing that the hot spot is ready so that a series of changes is announced only once
export const kReadyAnnouncementDelay = 500

interface IProps {
  mapModel: IMapContentModel
}

export const MapHotSpotStatus = observer(function MapHotSpotStatus({ mapModel }: IProps) {
  const pointLayers = mapModel.layers.filter(isMapPointLayerModel)
  const isShown = pointLayers.some(layer => layer.isVisible && layer.hotSpotModel.isVisible)
  const isComputing = pointLayers.some(layer => layer.hotSpotModel.isComputing)
  const [announcement, setAnnouncement] = useState("")

  // A layout effect so the announcement is in the DOM before the computation blocks the browser
  useLayoutEffect(() => {
    if (!isShown) {
      setAnnouncement("")
    } else if (isComputing) {
      setAnnouncement(t("V3.map.hotSpotComputing"))
    } else {
      const timeoutId = setTimeout(() => {
        setAnnouncement(prev => prev && t("V3.map.hotSpotReady"))
      }, kReadyAnnouncementDelay)
      return () => clearTimeout(timeoutId)
    }
  }, [isComputing, isShown])

  return (
    <>
      {isComputing && (
        <div aria-hidden="true" className="map-hot-spot-computing" data-testid="map-hot-spot-computing">
          <span className="map-hot-spot-spinner"/>
          {t("V3.map.hotSpotComputing")}
        </div>
      )}
      <div aria-live="polite" className="codap-visually-hidden" role="status">
        {announcement}
      </div>
    </>
  )
})
