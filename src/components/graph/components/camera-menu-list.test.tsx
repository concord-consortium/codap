import { act, render, screen } from "@testing-library/react"
import { userEvent } from "@testing-library/user-event"
import { TileModelContext } from "../../../hooks/use-tile-model-context"
import { partnerSettings } from "../../../models/partner-settings/partner-settings"
import { ITileModel } from "../../../models/tiles/tile-model"
import { NumericAxisModel } from "../../axis/models/numeric-axis-models"
import { InspectorMenu, InspectorPanel } from "../../inspector-panel"
import { GraphContentModel } from "../models/graph-content-model"
import { CameraMenuList } from "./camera-menu-list"

class ResizeObserverMock {
  observe() {}
  unobserve() {}
  disconnect() {}
}

// a graph tile with a numeric x axis and a background image, locked to the axes or not
function graphTileWithImage(locked: boolean) {
  const content = GraphContentModel.create()
  content.setAxis("bottom", NumericAxisModel.create({ place: "bottom", min: 0, max: 10 }))
  content.setBackgroundImage("data:image/png;base64,iVBORw0KGgo=")
  content.setBackgroundImageLock(locked)
  return { id: "GRAPH1", content } as unknown as ITileModel
}

function openCameraMenu(tile?: ITileModel) {
  render(
    <TileModelContext.Provider value={tile}>
      <InspectorPanel component="graph" show={true} toolbarAriaLabel="Graph" toolbarOrientation="vertical"
          toolbarPersistenceKey="camera-menu-list-test" width="narrow">
        <InspectorMenu icon={<svg />} label="Camera" testId="camera-button" tooltip="Camera">
          <CameraMenuList />
        </InspectorMenu>
      </InspectorPanel>
    </TileModelContext.Provider>
  )
  return userEvent.click(screen.getByTestId("camera-button"))
}

describe("CameraMenuList", () => {
  const originalResizeObserver = global.ResizeObserver

  beforeAll(() => {
    ;(global as any).ResizeObserver = ResizeObserverMock
  })

  afterAll(() => {
    ;(global as any).ResizeObserver = originalResizeObserver
  })

  afterEach(() => {
    act(() => partnerSettings.setSettings({}))
  })

  it("offers to add a background image without partner settings", async () => {
    await openCameraMenu()
    expect(await screen.findByTestId("add-background-image")).toBeInTheDocument()
    expect(screen.getByTestId("export-png-image")).toBeInTheDocument()
  })

  it("leaves out Add background image with hideLocalFile", async () => {
    partnerSettings.setSettings({ hideLocalFile: true })
    await openCameraMenu()
    expect(await screen.findByTestId("export-png-image")).toBeInTheDocument()
    expect(screen.queryByTestId("add-background-image")).not.toBeInTheDocument()
  })

  it.each([{ hideLocalFile: false }, { hideLocalFile: true }])(
    "offers Remove and Lock for an unlocked background image with %j", async settings => {
      partnerSettings.setSettings(settings)
      await openCameraMenu(graphTileWithImage(false))
      expect(await screen.findByTestId("remove-background-image")).toBeInTheDocument()
      expect(screen.getByTestId("lock-image")).toBeInTheDocument()
      expect(screen.queryByTestId("add-background-image")).not.toBeInTheDocument()
    })

  it.each([{ hideLocalFile: false }, { hideLocalFile: true }])(
    "offers Remove and Unlock for a locked background image with %j", async settings => {
      partnerSettings.setSettings(settings)
      await openCameraMenu(graphTileWithImage(true))
      expect(await screen.findByTestId("remove-background-image")).toBeInTheDocument()
      expect(screen.getByTestId("unlock-image")).toBeInTheDocument()
    })
})
