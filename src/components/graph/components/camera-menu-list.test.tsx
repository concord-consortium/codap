import { act, render, screen, waitFor } from "@testing-library/react"
import { userEvent } from "@testing-library/user-event"
import { CloudFileManager } from "@concord-consortium/cloud-file-manager"
import { CfmContext } from "../../../hooks/use-cfm-context"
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

// a graph tile with a numeric x axis and no background image
function graphTileWithoutImage() {
  const content = GraphContentModel.create()
  content.setAxis("bottom", NumericAxisModel.create({ place: "bottom", min: 0, max: 10 }))
  return { tile: { id: "GRAPH1", content } as unknown as ITileModel, content }
}

// a CFM whose import dialog just records how it was opened
function mockCfm() {
  const importDataDialog = jest.fn()
  const cfm = { client: { _ui: { importDataDialog } } } as unknown as CloudFileManager
  return { cfm, importDataDialog }
}

function openCameraMenu(tile?: ITileModel, cfm?: CloudFileManager) {
  render(
    <CfmContext.Provider value={cfm}>
      <TileModelContext.Provider value={tile}>
        <InspectorPanel component="graph" show={true} toolbarAriaLabel="Graph" toolbarOrientation="vertical"
            toolbarPersistenceKey="camera-menu-list-test" width="narrow">
          <InspectorMenu icon={<svg />} label="Camera" testId="camera-button" tooltip="Camera">
            <CameraMenuList />
          </InspectorMenu>
        </InspectorPanel>
      </TileModelContext.Provider>
    </CfmContext.Provider>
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

  describe("Add background image", () => {
    // opens the camera menu, chooses Add background image and returns the import dialog's callback
    async function addBackgroundImage() {
      const { tile, content } = graphTileWithoutImage()
      const { cfm, importDataDialog } = mockCfm()
      await openCameraMenu(tile, cfm)
      await userEvent.click(await screen.findByTestId("add-background-image"))
      const onImport = importDataDialog.mock.calls[0][0] as (data: unknown) => void
      return { content, importDataDialog, onImport }
    }

    it("opens the import dialog without its URL tab", async () => {
      const { importDataDialog } = await addBackgroundImage()
      expect(importDataDialog).toHaveBeenCalledTimes(1)
      expect(importDataDialog).toHaveBeenCalledWith(expect.any(Function), { hideUrl: true })
    })

    it("sets the background image from a local file", async () => {
      const { content, onImport } = await addBackgroundImage()
      const object = new File(["image"], "image.png", { type: "image/png" })
      act(() => onImport({ file: { name: "image.png", content: "", object }, via: "select" }))
      await waitFor(() => expect(content.plotBackgroundImage).toMatch(/^data:image\/png;base64,/))
    })

    it("ignores an import that has no file", async () => {
      const { content, onImport } = await addBackgroundImage()
      const readAsDataURL = jest.spyOn(FileReader.prototype, "readAsDataURL")
      expect(() => onImport({ url: "https://example.com/image.png", via: "select" })).not.toThrow()
      expect(readAsDataURL).not.toHaveBeenCalled()
      expect(content.plotBackgroundImage).toBeUndefined()
      readAsDataURL.mockRestore()
    })
  })
})
