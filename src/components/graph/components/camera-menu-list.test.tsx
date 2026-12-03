import { act, render, screen } from "@testing-library/react"
import { userEvent } from "@testing-library/user-event"
import { partnerSettings } from "../../../models/partner-settings/partner-settings"
import { InspectorMenu, InspectorPanel } from "../../inspector-panel"
import { CameraMenuList } from "./camera-menu-list"

class ResizeObserverMock {
  observe() {}
  unobserve() {}
  disconnect() {}
}

function openCameraMenu() {
  render(
    <InspectorPanel component="graph" show={true} toolbarAriaLabel="Graph" toolbarOrientation="vertical"
        toolbarPersistenceKey="camera-menu-list-test" width="narrow">
      <InspectorMenu icon={<svg />} label="Camera" testId="camera-button" tooltip="Camera">
        <CameraMenuList />
      </InspectorMenu>
    </InspectorPanel>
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
})
