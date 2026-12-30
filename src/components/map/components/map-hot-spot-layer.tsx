import { useEffect, useRef } from "react"
import { observer } from "mobx-react-lite"
import { Map as LeafletMap } from "leaflet"
import { useMap } from "react-leaflet"
import { isFeatureEnabled } from "../../../models/feature-flags/feature-flag-manager"
import { afterNextPaint } from "../../../utilities/dom-utils"
import { mstReaction } from "../../../utilities/mst-reaction"
import { isAliveSafe } from "../../../utilities/mst-utils"
import { IMapPointLayerModel } from "../models/map-point-layer-model"
import { HotSpotCanvasLayer } from "../utilities/hot-spot-canvas-layer"
import { getHotSpotRampInterpolator } from "../utilities/hot-spot-color-ramps"
import { buildColorLUT, IHotSpotSurface, renderHotSpotSurface } from "../utilities/hot-spot-utils"
import { createLatLongProjector } from "../utilities/map-utils"

export const kHotSpotPaneName = "codapHotSpotPane"

/**
 * Returns the hot spot pane, creating it if necessary. The pane sits immediately after
 * Leaflet's overlayPane (which holds boundary polygons) so it draws above the boundaries.
 * The points are drawn on a canvas above the whole map pane, so they remain on top.
 * CODAP's CSS gives every .leaflet-pane the same z-index, so DOM order decides the stacking;
 * appending at the end would cover the popup pane.
 */
function getHotSpotPane(leafletMap: LeafletMap) {
  let pane = leafletMap.getPane(kHotSpotPaneName)
  if (!pane) {
    pane = leafletMap.createPane(kHotSpotPaneName)
    pane.style.pointerEvents = "none"
    leafletMap.getPanes().overlayPane.after(pane)
  }
  return pane
}

interface IProps {
  mapPointLayerModel: IMapPointLayerModel
}

export const MapHotSpotLayer = observer(function MapHotSpotLayer({ mapPointLayerModel }: IProps) {
  const leafletMap = useMap()
  const { isVisible, hotSpotModel } = mapPointLayerModel
  // Hot spots draw even when the points are hidden (pointsAreVisible), but not when the whole layer is hidden.
  // See plottedLatLongs for which cases contribute.
  const show = isFeatureEnabled("mapHotSpot") && isVisible && hotSpotModel.isVisible
  const opacity = hotSpotModel.displayOpacity
  const layerRef = useRef<HotSpotCanvasLayer>()

  useEffect(() => {
    if (!show) return

    getHotSpotPane(leafletMap)
    const layer = new HotSpotCanvasLayer({ pane: kHotSpotPaneName })
    layerRef.current = layer

    const disposeColorReaction = mstReaction(
      () => [
        hotSpotModel.colorRamp, hotSpotModel.lowColor, hotSpotModel.highColor, hotSpotModel.displayColorBins
      ],
      () => layer.redraw(),
      // Coalesce bursts of changes so that the surface is redrawn at most once per frame
      { name: "MapHotSpotLayer.redraw", scheduler: run => requestAnimationFrame(run) },
      hotSpotModel
    )

    let hotSpotSurface: Maybe<IHotSpotSurface>
    layer.setDrawFunction((context, region) => {
      const { colorRamp, displayColorBins, highColor, lowColor } = hotSpotModel
      if (!hotSpotSurface) return

      const imageData = context.createImageData(region.cols, region.rows)
      const zoomScale = leafletMap.getZoomScale(leafletMap.getZoom(), 0)
      const lut = buildColorLUT(getHotSpotRampInterpolator(colorRamp, lowColor, highColor), displayColorBins)
      renderHotSpotSurface(hotSpotSurface, createLatLongProjector(leafletMap), zoomScale, region, lut, imageData.data)
      context.putImageData(imageData, 0, 0)
    })
    layer.addTo(leafletMap)

    // Computing the surface can block for a long time, so let the browser show that it's computing first.
    // Observe the surface's inputs because MobX would compute an observed surface as soon as they changed.
    let cancelUpdate: Maybe<() => void>
    const disposeSurfaceReaction = mstReaction(
      () => [hotSpotModel.plottedLatLongs, hotSpotModel.displayBandwidth, hotSpotModel.shouldOptimize],
      () => {
        if (hotSpotModel.plottedLatLongs.length > 0) hotSpotModel.setIsComputing(true)
        // A pending update will include this change
        cancelUpdate ??= afterNextPaint(() => {
          cancelUpdate = undefined
          hotSpotSurface = hotSpotModel.hotSpotSurface
          layer.redraw()
          // During an interactive change this is only an approximation, so the final surface is still to come
          if (!hotSpotModel.shouldOptimize) hotSpotModel.setIsComputing(false)
        })
      },
      { name: "MapHotSpotLayer.updateSurface", fireImmediately: true },
      hotSpotModel
    )

    return () => {
      disposeColorReaction()
      disposeSurfaceReaction()
      cancelUpdate?.()
      layer.remove()
      layerRef.current = undefined
      if (isAliveSafe(hotSpotModel)) hotSpotModel.setIsComputing(false)
    }
  }, [hotSpotModel, leafletMap, mapPointLayerModel, show])

  // Declared after the effect above so it runs after the layer is created when show turns on
  useEffect(() => {
    layerRef.current?.setOpacity(opacity)
  }, [opacity, show])

  return null
})
