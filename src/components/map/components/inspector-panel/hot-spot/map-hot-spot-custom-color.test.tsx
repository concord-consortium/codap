import { act, render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { ISerializedActionCall } from "mobx-state-tree"
import { TileModelContext } from "../../../../../hooks/use-tile-model-context"
import { featureFlagManager } from "../../../../../models/feature-flags/feature-flag-manager"
import { AppHistoryService } from "../../../../../models/history/app-history-service"
import { onAnyAction } from "../../../../../utilities/mst-utils"
import { MapPointLayerModel } from "../../../models/map-point-layer-model"
import { MapHotSpotControl } from "./map-hot-spot-control"

jest.mock("../../../../../utilities/translation/translate", () => ({
  t: (key: string) => key,
  translate: (key: string) => key
}))

// Stands in for the color picker: each button reports one color when clicked
jest.mock("../../../../common/color-setting", () => ({
  ColorSetting: ({ testIdSuffix, onColorChange }: any) => (
    <>
      <button data-testid={`pick-red-${testIdSuffix}`} onClick={() => onColorChange("#ff0000")}>red</button>
      <button data-testid={`pick-blue-${testIdSuffix}`} onClick={() => onColorChange("#0000ff")}>blue</button>
    </>
  )
}))

const tile = { id: "MAP1", content: { type: "Map" } } as any

function mountCustomRamp() {
  featureFlagManager.setServerConfig({ mapHotSpot: "on" })
  const notify = jest.fn()
  const historyService = new AppHistoryService()
  historyService.setDependencies({ notify })
  const pointLayer = MapPointLayerModel.create(undefined, { historyService })
  const { hotSpotModel } = pointLayer
  hotSpotModel.setIsVisible(true)
  hotSpotModel.setColorRamp("custom")
  render(
    <TileModelContext.Provider value={tile}>
      <MapHotSpotControl mapPointLayerModel={pointLayer}/>
    </TileModelContext.Provider>
  )
  const sentValues = () => notify.mock.calls.map(([message]) => message.values)
  return { hotSpotModel, notify, sentValues }
}

describe("MapHotSpotControl custom colors", () => {
  afterEach(() => {
    act(() => featureFlagManager.setServerConfig({}))
  })

  it("notifies with the end and the color before and after", async () => {
    const user = userEvent.setup()
    const { hotSpotModel, sentValues } = mountCustomRamp()

    await user.click(screen.getByTestId("pick-red-hot-spot-low"))
    await user.click(screen.getByTestId("pick-blue-hot-spot-low"))
    await user.click(screen.getByTestId("pick-red-hot-spot-high"))

    expect(hotSpotModel.lowColor).toBe("#0000ff")
    expect(hotSpotModel.highColor).toBe("#ff0000")
    expect(sentValues()).toEqual([
      expect.objectContaining(
        { operation: "change hot spot custom color", end: "low", from: "#5b1a8c", to: "#ff0000" }),
      expect.objectContaining(
        { operation: "change hot spot custom color", end: "low", from: "#ff0000", to: "#0000ff" }),
      expect.objectContaining(
        { operation: "change hot spot custom color", end: "high", from: "#fff3a3", to: "#ff0000" })
    ])
  })

  it("doesn't commit or notify when the color picked is the current one", async () => {
    const user = userEvent.setup()
    const { hotSpotModel, notify } = mountCustomRamp()
    act(() => hotSpotModel.setLowColor("#ff0000"))

    const actions: ISerializedActionCall[] = []
    const disposer = onAnyAction(hotSpotModel, action => actions.push(action))
    await user.click(screen.getByTestId("pick-red-hot-spot-low"))
    disposer()

    expect(actions.map(({ name }) => name)).not.toContain("applyModelChange")
    expect(notify).not.toHaveBeenCalled()
  })
})
