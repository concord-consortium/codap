import { act, render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { ISerializedActionCall } from "mobx-state-tree"
import { ReactElement } from "react"
import { TileModelContext } from "../../../../../hooks/use-tile-model-context"
import { AppHistoryService } from "../../../../../models/history/app-history-service"
import { onAnyAction } from "../../../../../utilities/mst-utils"
import { MapPointLayerModel } from "../../../models/map-point-layer-model"
import { kResolutionRangeFactor } from "../../../utilities/hot-spot-utils"
import { formatBandwidth, MapHotSpotResolutionSlider } from "./map-hot-spot-resolution-slider"

jest.mock("../../../../../utilities/translation/translate", () => ({
  t: (key: string) => key,
  translate: (key: string) => key
}))

// applyModelChange requires a history service in the MST environment
const createPointLayer = () => MapPointLayerModel.create(undefined, { historyService: new AppHistoryService() })

// A tile that the notification functions accept as a map
const tile = { id: "MAP1", content: { type: "Map" } } as any

function createNotifyingPointLayer() {
  const notify = jest.fn()
  const historyService = new AppHistoryService()
  historyService.setDependencies({ notify })
  const pointLayer = MapPointLayerModel.create(undefined, { historyService })
  // the `values` of each notification sent, in order
  const sentValues = () => notify.mock.calls.map(([message]) => message.values)
  return { pointLayer, notify, sentValues }
}

// Renders as the inspector does, inside its tile's context
const renderInTile = (ui: ReactElement) =>
  render(<TileModelContext.Provider value={tile}>{ui}</TileModelContext.Provider>)

describe("formatBandwidth", () => {
  it("uses meters below a kilometer and kilometers above, with three significant digits", () => {
    expect(formatBandwidth(850)).toBe("850 meters")
    expect(formatBandwidth(1000)).toBe("1 kilometer")
    expect(formatBandwidth(2346)).toBe("2.35 kilometers")
    expect(formatBandwidth(1000000)).toBe("1,000 kilometers")
  })
})

describe("MapHotSpotResolutionSlider", () => {
  it("is centered on the default bandwidth and disabled while the hot spot is hidden", () => {
    render(<MapHotSpotResolutionSlider mapPointLayerModel={createPointLayer()}/>)

    expect(screen.getByRole("group", { name: "V3.Inspector.map.hotSpotResolution" })).toBeInTheDocument()
    const slider = screen.getByRole("slider")
    expect(slider).toHaveAttribute("min", "-1")
    expect(slider).toHaveAttribute("max", "1")
    expect(slider).toHaveAttribute("value", "0")
    // with no points the default is the 10 km fallback, which is announced in place of the slider position
    expect(slider).toHaveAttribute("aria-valuetext", "10 kilometers")
    expect(screen.getByTestId("map-hot-spot-resolution-slider")).toHaveAttribute("data-disabled", "true")
  })

  it("commits a smaller bandwidth when the resolution is increased", async () => {
    const user = userEvent.setup()
    const pointLayer = createPointLayer()
    const { hotSpotModel } = pointLayer
    hotSpotModel.setIsVisible(true)
    render(<MapHotSpotResolutionSlider mapPointLayerModel={pointLayer}/>)

    const slider = screen.getByRole("slider")
    expect(screen.getByTestId("map-hot-spot-resolution-slider")).not.toHaveAttribute("data-disabled")
    act(() => slider.focus())
    await user.keyboard("{End}")
    expect(hotSpotModel.bandwidth).toBeCloseTo(hotSpotModel.defaultBandwidth / kResolutionRangeFactor)
    expect(hotSpotModel.dynamicBandwidth).toBeUndefined()
    // 10 km / 10^0.45
    expect(slider).toHaveAttribute("aria-valuetext", "3.55 kilometers")
  })

  it("doesn't change the model when released at the committed bandwidth", async () => {
    const user = userEvent.setup()
    const pointLayer = createPointLayer()
    const { hotSpotModel } = pointLayer
    hotSpotModel.setIsVisible(true)
    // the 10 km default times the range factor is the slider's minimum, so pressing Home doesn't move it
    const bandwidth = 10000 * kResolutionRangeFactor
    hotSpotModel.setBandwidth(bandwidth)
    // as if the slider had been dragged away and back
    hotSpotModel.setDynamicBandwidth(bandwidth)
    render(<MapHotSpotResolutionSlider mapPointLayerModel={pointLayer}/>)

    const actions: ISerializedActionCall[] = []
    const disposer = onAnyAction(hotSpotModel, action => actions.push(action))
    const slider = screen.getByRole("slider")
    act(() => slider.focus())
    await user.keyboard("{Home}")
    disposer()

    // committing a bandwidth is a single applyModelChange action, which wraps setBandwidth
    expect(actions.map(({ name }) => name)).not.toContain("applyModelChange")
    expect(hotSpotModel.bandwidth).toBe(bandwidth)
    // the in-progress change has ended
    expect(hotSpotModel.dynamicBandwidth).toBeUndefined()
    expect(hotSpotModel.shouldOptimize).toBe(false)
  })

  it("commits an in-progress bandwidth when the slider loses focus", () => {
    const pointLayer = createPointLayer()
    const { hotSpotModel } = pointLayer
    hotSpotModel.setIsVisible(true)
    render(<MapHotSpotResolutionSlider mapPointLayerModel={pointLayer}/>)

    const slider = screen.getByRole("slider")
    act(() => slider.focus())
    // as if focus left in the middle of a change
    act(() => hotSpotModel.setDynamicBandwidth(5000))
    act(() => slider.blur())
    expect(hotSpotModel.bandwidth).toBe(5000)
    expect(hotSpotModel.dynamicBandwidth).toBeUndefined()
  })

  it("doesn't change the model when the slider loses focus with no change in progress", () => {
    const pointLayer = createPointLayer()
    const { hotSpotModel } = pointLayer
    hotSpotModel.setIsVisible(true)
    render(<MapHotSpotResolutionSlider mapPointLayerModel={pointLayer}/>)

    const actions: ISerializedActionCall[] = []
    const disposer = onAnyAction(hotSpotModel, action => actions.push(action))
    const slider = screen.getByRole("slider")
    act(() => slider.focus())
    act(() => slider.blur())
    disposer()
    expect(actions).toEqual([])
    expect(hotSpotModel.bandwidth).toBeUndefined()
  })

  it("looks busy but stays enabled while the final hot spot is computed", () => {
    const pointLayer = createPointLayer()
    const { hotSpotModel } = pointLayer
    hotSpotModel.setIsVisible(true)
    render(<MapHotSpotResolutionSlider mapPointLayerModel={pointLayer}/>)

    const slider = screen.getByTestId("map-hot-spot-resolution-slider")
    // while dragging
    act(() => {
      hotSpotModel.setDynamicBandwidth(5000)
      hotSpotModel.setIsComputing(true)
    })
    expect(slider).not.toHaveClass("busy")

    act(() => hotSpotModel.setBandwidth(5000))
    expect(slider).toHaveClass("busy")
    expect(slider).not.toHaveAttribute("data-disabled")

    act(() => hotSpotModel.setIsComputing(false))
    expect(slider).not.toHaveClass("busy")
  })

  it("widens the range to include a bandwidth outside the usual range", () => {
    const pointLayer = createPointLayer()
    // the 10 km default times the range factor squared (10^0.9, about 79 km) is at resolution -2
    pointLayer.hotSpotModel.setBandwidth(10000 * kResolutionRangeFactor ** 2)
    render(<MapHotSpotResolutionSlider mapPointLayerModel={pointLayer}/>)

    const slider = screen.getByRole("slider")
    expect(slider).toHaveAttribute("min", "-2")
    expect(slider).toHaveAttribute("max", "2")
    expect(Number(slider.getAttribute("value"))).toBeCloseTo(-2)
    expect(slider).toHaveAttribute("aria-valuetext", "79.4 kilometers")
  })

  it("notifies with the bandwidth before and after when a change is committed", async () => {
    const user = userEvent.setup()
    const { pointLayer, sentValues } = createNotifyingPointLayer()
    const { hotSpotModel } = pointLayer
    hotSpotModel.setIsVisible(true)
    const from = hotSpotModel.effectiveBandwidth
    renderInTile(<MapHotSpotResolutionSlider mapPointLayerModel={pointLayer}/>)

    const slider = screen.getByRole("slider")
    act(() => slider.focus())
    await user.keyboard("{End}")

    expect(sentValues()).toHaveLength(1)
    expect(sentValues()[0]).toMatchObject(
      { operation: "change hot spot resolution", from, to: hotSpotModel.bandwidth })
    expect(hotSpotModel.bandwidth).not.toBe(from)
  })

  it("doesn't notify when released at the committed bandwidth", async () => {
    const user = userEvent.setup()
    const { pointLayer, notify } = createNotifyingPointLayer()
    const { hotSpotModel } = pointLayer
    hotSpotModel.setIsVisible(true)
    // the slider's minimum, so pressing Home doesn't move it
    const bandwidth = 10000 * kResolutionRangeFactor
    hotSpotModel.setBandwidth(bandwidth)
    hotSpotModel.setDynamicBandwidth(bandwidth)
    renderInTile(<MapHotSpotResolutionSlider mapPointLayerModel={pointLayer}/>)

    const slider = screen.getByRole("slider")
    act(() => slider.focus())
    await user.keyboard("{Home}")

    expect(notify).not.toHaveBeenCalled()
  })
})
