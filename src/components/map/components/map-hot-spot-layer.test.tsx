import { act, render, waitFor } from "@testing-library/react"
import { Map as LeafletMap, Point } from "leaflet"
import { MapContainer } from "react-leaflet"
import { featureFlagManager } from "../../../models/feature-flags/feature-flag-manager"
import { afterNextPaint } from "../../../utilities/dom-utils"
import { IMapPointLayerModel, MapPointLayerModel } from "../models/map-point-layer-model"
import { getHotSpotRampInterpolator } from "../utilities/hot-spot-color-ramps"
import { buildColorLUT, computeHotSpotSurface } from "../utilities/hot-spot-utils"
import { kHotSpotPaneName, MapHotSpotLayer } from "./map-hot-spot-layer"

// Wraps the real function so tests can see which ramp the layer draws with
jest.mock("../utilities/hot-spot-color-ramps", () => {
  const actual = jest.requireActual("../utilities/hot-spot-color-ramps")
  return { ...actual, getHotSpotRampInterpolator: jest.fn(actual.getHotSpotRampInterpolator) }
})

// Wraps the real functions so tests can see which color bins the layer draws with and when it computes the surface
jest.mock("../utilities/hot-spot-utils", () => {
  const actual = jest.requireActual("../utilities/hot-spot-utils")
  return {
    ...actual,
    buildColorLUT: jest.fn(actual.buildColorLUT),
    computeHotSpotSurface: jest.fn(actual.computeHotSpotSurface)
  }
})

describe("MapHotSpotLayer", () => {
  afterEach(() => {
    act(() => featureFlagManager.setServerConfig({}))
    jest.restoreAllMocks()
  })

  function mountHotSpotLayer(setup?: (pointLayer: IMapPointLayerModel) => void) {
    const pointLayer = MapPointLayerModel.create()
    pointLayer.hotSpotModel.setIsVisible(true)
    setup?.(pointLayer)
    let leafletMap: LeafletMap | null = null
    render(
      <MapContainer ref={map => { leafletMap = map }} center={[0, 0]} zoom={1}>
        <MapHotSpotLayer mapPointLayerModel={pointLayer}/>
      </MapContainer>
    )
    return { leafletMap: leafletMap as unknown as LeafletMap, pointLayer }
  }

  // eslint-disable-next-line testing-library/no-node-access -- the canvas is created by Leaflet, not React
  const hotSpotCanvas = (leafletMap: LeafletMap) => leafletMap.getPane(kHotSpotPaneName)?.querySelector("canvas")

  it("does not create the hot spot pane when the mapHotSpot flag is off", () => {
    const { leafletMap } = mountHotSpotLayer()
    expect(leafletMap.getPane(kHotSpotPaneName)).toBeUndefined()
  })

  it("places the hot spot pane immediately above the boundaries and below the other overlay panes", () => {
    featureFlagManager.setServerConfig({ mapHotSpot: "on" })
    const { leafletMap } = mountHotSpotLayer()
    const hotSpotPane = leafletMap.getPane(kHotSpotPaneName)
    expect(hotSpotPane).toBeDefined()

    // CODAP gives every .leaflet-pane the same z-index, so DOM order determines stacking
    const { mapPane, overlayPane, shadowPane, markerPane, tooltipPane, popupPane } = leafletMap.getPanes()
    // eslint-disable-next-line testing-library/no-node-access -- verifying Leaflet pane DOM order
    const paneOrder = Array.from(mapPane.children)
    const indexOf = (pane?: HTMLElement) => paneOrder.indexOf(pane as Element)
    const hotSpotIndex = indexOf(hotSpotPane)

    // after the boundaries (overlayPane)...
    expect(hotSpotIndex).toBeGreaterThan(indexOf(overlayPane))
    // ...and beneath everything Leaflet draws on top of the overlays
    for (const pane of [shadowPane, markerPane, tooltipPane, popupPane]) {
      expect(hotSpotIndex).toBeLessThan(indexOf(pane))
    }
  })
  it("adds a hot spot canvas when shown and removes it when hidden", () => {
    featureFlagManager.setServerConfig({ mapHotSpot: "on" })
    const { leafletMap, pointLayer } = mountHotSpotLayer()
    expect(hotSpotCanvas(leafletMap)).toBeTruthy()
    act(() => pointLayer.hotSpotModel.setIsVisible(false))
    expect(hotSpotCanvas(leafletMap)).toBeFalsy()
  })

  it("shows hot spots even when the points are hidden", () => {
    featureFlagManager.setServerConfig({ mapHotSpot: "on" })
    const { leafletMap } = mountHotSpotLayer(pointLayer => pointLayer.setPointsAreVisible(false))
    expect(hotSpotCanvas(leafletMap)).toBeTruthy()
  })

  const twoPoints = { plottedLatLongs: [{ lat: 0, long: 0 }, { lat: 1, long: 1 }] }
  const computeSurface = jest.mocked(computeHotSpotSurface)
  const nextPaint = () => act(() => new Promise<void>(resolve => { afterNextPaint(resolve) }))

  it("waits for the browser to paint before computing the hot spot", async () => {
    featureFlagManager.setServerConfig({ mapHotSpot: "on" })
    computeSurface.mockClear()
    const { pointLayer: { hotSpotModel } } = mountHotSpotLayer(layer => {
      layer.hotSpotModel.setLatLongSource(twoPoints)
    })
    await act(async () => {
      // just before the browser paints
      await new Promise(requestAnimationFrame)
      expect(hotSpotModel.isComputing).toBe(true)
      expect(computeSurface).not.toHaveBeenCalled()
    })

    await nextPaint()
    expect(hotSpotModel.isComputing).toBe(false)
    expect(computeSurface).toHaveBeenCalledTimes(1)

    // changing the points recomputes the surface
    const newPoints = [{ lat: 2, long: 2 }]
    act(() => hotSpotModel.setLatLongSource({ plottedLatLongs: newPoints }))
    expect(hotSpotModel.isComputing).toBe(true)
    await nextPaint()
    expect(hotSpotModel.isComputing).toBe(false)
    expect(computeSurface).toHaveBeenCalledTimes(2)
    expect(computeSurface).toHaveBeenLastCalledWith(newPoints, expect.anything(), false)
  })

  it("doesn't show that it's computing when there are no points", async () => {
    featureFlagManager.setServerConfig({ mapHotSpot: "on" })
    const { pointLayer: { hotSpotModel } } = mountHotSpotLayer()
    expect(hotSpotModel.isComputing).toBe(false)

    act(() => hotSpotModel.setLatLongSource(twoPoints))
    await nextPaint()
    act(() => hotSpotModel.setLatLongSource({ plottedLatLongs: [] }))
    expect(hotSpotModel.isComputing).toBe(false)
    // it still updates, to clear the drawn hot spot
    await nextPaint()
    expect(computeSurface).toHaveBeenLastCalledWith([], expect.anything(), false)
  })

  it("cancels computing the hot spot if it is hidden first", async () => {
    featureFlagManager.setServerConfig({ mapHotSpot: "on" })
    computeSurface.mockClear()
    const { pointLayer: { hotSpotModel } } = mountHotSpotLayer(layer => {
      layer.hotSpotModel.setLatLongSource(twoPoints)
    })
    act(() => hotSpotModel.setIsVisible(false))
    expect(hotSpotModel.isComputing).toBe(false)

    await nextPaint()
    expect(computeSurface).not.toHaveBeenCalled()
  })

  it("shows that it's computing from the first interactive change until the final surface is drawn", async () => {
    featureFlagManager.setServerConfig({ mapHotSpot: "on" })
    const { pointLayer: { hotSpotModel } } = mountHotSpotLayer(layer => {
      layer.hotSpotModel.setLatLongSource(twoPoints)
    })
    await nextPaint()
    computeSurface.mockClear()

    // a burst of changes is computed once
    act(() => {
      hotSpotModel.setDynamicBandwidth(5000)
      hotSpotModel.setDynamicBandwidth(6000)
      hotSpotModel.setDynamicBandwidth(7000)
    })
    expect(hotSpotModel.isComputing).toBe(true)
    await nextPaint()
    expect(hotSpotModel.isComputing).toBe(true)
    expect(computeSurface).toHaveBeenCalledTimes(1)
    expect(computeSurface).toHaveBeenLastCalledWith(twoPoints.plottedLatLongs, 7000, true)

    act(() => hotSpotModel.setBandwidth(7000))
    expect(hotSpotModel.isComputing).toBe(true)
    await nextPaint()
    expect(hotSpotModel.isComputing).toBe(false)
    expect(computeSurface).toHaveBeenCalledTimes(2)
    expect(computeSurface).toHaveBeenLastCalledWith(twoPoints.plottedLatLongs, 7000, false)
  })

  it("applies the hot spot opacity to the canvas", () => {
    featureFlagManager.setServerConfig({ mapHotSpot: "on" })
    const { leafletMap } = mountHotSpotLayer()
    expect(hotSpotCanvas(leafletMap)?.style.opacity).toBe("0.75")
  })

  it("redraws without recomputing when the color ramp changes or the map moves", async () => {
    featureFlagManager.setServerConfig({ mapHotSpot: "on" })
    // jsdom gives the map no size and the canvas no context, and the layer draws only when it has both
    jest.spyOn(LeafletMap.prototype, "getSize").mockReturnValue(new Point(100, 100))
    const context = {
      createImageData: (width: number, height: number) => ({ data: new Uint8ClampedArray(width * height * 4) }),
      putImageData: jest.fn()
    }
    jest.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(context as any)
    const getInterpolator = jest.mocked(getHotSpotRampInterpolator)
    computeSurface.mockClear()

    const { leafletMap, pointLayer } = mountHotSpotLayer(layer => {
      layer.hotSpotModel.setLatLongSource({ plottedLatLongs: [{ lat: 0, long: 0 }] })
    })
    await nextPaint()
    expect(getInterpolator).toHaveBeenLastCalledWith("heat", "#5b1a8c", "#fff3a3")
    expect(context.putImageData).toHaveBeenCalledTimes(1)

    act(() => pointLayer.hotSpotModel.setColorRamp("viridis"))
    // the redraw is debounced
    await waitFor(() => expect(getInterpolator).toHaveBeenLastCalledWith("viridis", "#5b1a8c", "#fff3a3"))
    expect(context.putImageData).toHaveBeenCalledTimes(2)

    act(() => { leafletMap.fire("moveend") })
    expect(context.putImageData).toHaveBeenCalledTimes(3)
    expect(computeSurface).toHaveBeenCalledTimes(1)
  })

  it("redraws with the model's color bins when they change", async () => {
    featureFlagManager.setServerConfig({ mapHotSpot: "on" })
    // jsdom gives the map no size and the canvas no context, and the layer draws only when it has both
    jest.spyOn(LeafletMap.prototype, "getSize").mockReturnValue(new Point(100, 100))
    const context = {
      createImageData: (width: number, height: number) => ({ data: new Uint8ClampedArray(width * height * 4) }),
      putImageData: jest.fn()
    }
    jest.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(context as any)
    const buildLUT = jest.mocked(buildColorLUT)

    const { pointLayer } = mountHotSpotLayer(layer => {
      layer.hotSpotModel.setLatLongSource({ plottedLatLongs: [{ lat: 0, long: 0 }] })
    })
    await nextPaint()
    expect(buildLUT).toHaveBeenLastCalledWith(expect.any(Function), "continuous")
    expect(context.putImageData).toHaveBeenCalledTimes(1)

    // an in-progress slider value redraws without being committed
    act(() => pointLayer.hotSpotModel.setDynamicColorBins(4))
    // the redraw is debounced
    await waitFor(() => expect(buildLUT).toHaveBeenLastCalledWith(expect.any(Function), 4))
    expect(context.putImageData).toHaveBeenCalledTimes(2)
    expect(pointLayer.hotSpotModel.colorBins).toBe("continuous")

    // an out-of-range count is drawn as the nearest limit
    act(() => pointLayer.hotSpotModel.setColorBins(15))
    await waitFor(() => expect(buildLUT).toHaveBeenLastCalledWith(expect.any(Function), 10))
    expect(context.putImageData).toHaveBeenCalledTimes(3)
  })
})
