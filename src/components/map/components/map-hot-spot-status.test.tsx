import { act, render, screen } from "@testing-library/react"
import { getSnapshot } from "mobx-state-tree"
import { MapContentModel } from "../models/map-content-model"
import { IMapPointLayerModel, MapPointLayerModel } from "../models/map-point-layer-model"
import { kReadyAnnouncementDelay, MapHotSpotStatus } from "./map-hot-spot-status"

describe("MapHotSpotStatus", () => {
  beforeEach(() => jest.useFakeTimers())
  afterEach(() => jest.useRealTimers())

  function renderStatus() {
    const mapModel = MapContentModel.create({ layers: [getSnapshot(MapPointLayerModel.create())] })
    const { hotSpotModel } = mapModel.layers[0] as IMapPointLayerModel
    hotSpotModel.setIsVisible(true)
    render(<MapHotSpotStatus mapModel={mapModel}/>)
    return { hotSpotModel }
  }

  const indicator = () => screen.queryByTestId("map-hot-spot-computing")
  const status = () => screen.getByRole("status")
  const waitForReady = () => act(() => { jest.advanceTimersByTime(kReadyAnnouncementDelay) })

  it("shows the indicator and announces when the hot spot is computing and when it's ready", () => {
    const { hotSpotModel } = renderStatus()
    waitForReady()
    expect(indicator()).not.toBeInTheDocument()
    expect(status()).toBeEmptyDOMElement()

    act(() => hotSpotModel.setIsComputing(true))
    expect(indicator()).toBeInTheDocument()
    expect(status()).toHaveTextContent("Computing hot spot…")

    act(() => hotSpotModel.setIsComputing(false))
    expect(indicator()).not.toBeInTheDocument()
    waitForReady()
    expect(status()).toHaveTextContent("Hot spot ready")
  })

  it("announces a series of changes only once", () => {
    const { hotSpotModel } = renderStatus()
    for (let i = 0; i < 3; i++) {
      act(() => hotSpotModel.setIsComputing(true))
      act(() => hotSpotModel.setIsComputing(false))
      act(() => { jest.advanceTimersByTime(kReadyAnnouncementDelay - 1) })
      expect(status()).toHaveTextContent("Computing hot spot…")
    }
    waitForReady()
    expect(status()).toHaveTextContent("Hot spot ready")
  })

  it("doesn't announce that the hot spot is ready if it is hidden first", () => {
    const { hotSpotModel } = renderStatus()
    act(() => hotSpotModel.setIsComputing(true))
    act(() => {
      hotSpotModel.setIsVisible(false)
      hotSpotModel.setIsComputing(false)
    })
    waitForReady()
    expect(status()).toBeEmptyDOMElement()
  })
})
