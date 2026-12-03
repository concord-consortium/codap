import { act, render, renderHook, screen, waitFor } from "@testing-library/react"
import { CloudFileManager, CloudFileManagerClientEvent } from "@concord-consortium/cloud-file-manager"
import { ReactNode } from "react"
import { Root } from "react-dom/client"
import { PartnerConfigId } from "../../models/partner-settings/partner-environment"
import { partnerSettings } from "../../models/partner-settings/partner-settings"
import { uiState } from "../../models/ui-state"
import { LogMessage, Logger } from "../logger"
import { getMenuBar, useCloudFileManager } from "./use-cloud-file-manager"

let spySetMenuBarInfo: jest.SpyInstance | undefined

jest.mock("./cfm-utils", () => {
  const cfmUtils = jest.requireActual("./cfm-utils")

  return {
    createCloudFileManager() {
      let cfm: CloudFileManager | undefined
      // suppress warning about not being instantiated in an iframe
      jestSpyConsole("warn", () => {
        cfm = cfmUtils.createCloudFileManager()
      })
      // suppress warnings about setting state outside of act()
      spySetMenuBarInfo = jest.spyOn(cfm!.client._ui, "setMenuBarInfo")
      spySetMenuBarInfo.mockImplementation(() => null)
      return cfm!
    },
    renderRoot(root: Root | undefined, content: ReactNode) {
      // eslint-disable-next-line testing-library/no-unnecessary-act
      act(() => {
        cfmUtils.renderRoot(root, content)
      })
    },
    clientConnect(_cfm: CloudFileManager, handler: (event: CloudFileManagerClientEvent) => void) {
      act(() => {
        cfmUtils.clientConnect(_cfm, handler)
      })
    },
    wrapCfmCallback(callbackFn: () => void) {
      act(() => {
        cfmUtils.wrapCfmCallback(callbackFn)
      })
    }
  }
})

describe("useCloudFileManager", () => {

  it("forwards Logger events to cfm.client.log with parameters only", async () => {
    render(<div id="container-div" data-testid="container-div"/>)

    let registeredListener: ((msg: LogMessage) => void) | undefined
    const spyRegister = jest.spyOn(Logger, "registerLogListener")
      .mockImplementation((listener) => {
        registeredListener = listener
      })

    let cfm: CloudFileManager | undefined
    renderHook(() => {
      const { cfm: _cfm } = useCloudFileManager({ appOrMenuElemId: "container-div" })
      cfm = _cfm
    })

    await waitFor(() => expect(registeredListener).toBeDefined())

    const spyClientLog = jest.spyOn(cfm!.client, "log").mockImplementation(() => undefined)

    const baseMessage: LogMessage = {
      application: "CODAPV3",
      activity: "doc-title",
      session: "test-session",
      time: 1234567890,
      event: "testEvent",
      event_value: "some-event-value",
      run_remote_endpoint: "https://example.com/run",
      parameters: { foo: "bar" }
    }

    // only parameters are forwarded; top-level fields (application, session, time,
    // run_remote_endpoint, activity, event_value) are not forwarded
    registeredListener!(baseMessage)
    expect(spyClientLog).toHaveBeenCalledTimes(1)
    expect(spyClientLog).toHaveBeenCalledWith("testEvent", { foo: "bar" })

    // parameters undefined → empty object
    spyClientLog.mockClear()
    registeredListener!({ ...baseMessage, parameters: undefined })
    expect(spyClientLog).toHaveBeenCalledWith("testEvent", {})

    spyClientLog.mockRestore()
    spyRegister.mockRestore()
  })

  it("instantiates the CFM and renders the menu bar under the specified parent", async () => {
    render(<div id="container-div" data-testid="container-div"/>)
    const containerDiv = screen.getByTestId("container-div")
    expect(containerDiv).toBeInTheDocument()

    let cfm: CloudFileManager | undefined
    renderHook(() => {
      const { cfm: _cfm } = useCloudFileManager({ appOrMenuElemId: "container-div" })
      cfm = _cfm
    })
    expect(cfm).toBeDefined()
    await waitFor(() => {
      // eslint-disable-next-line testing-library/no-node-access
      expect(containerDiv.getElementsByClassName("view")[0]).toBeInTheDocument()
    })
    await waitFor(() => {
      // eslint-disable-next-line testing-library/no-node-access
      expect(containerDiv.getElementsByClassName("menu-bar")[0]).toBeInTheDocument()
    })
  })
})

// The hook registers its log listener only on its first render in this file, so this block stays after
// the "useCloudFileManager" block, whose Logger forwarding test has to render it first.
describe("useCloudFileManager partner logo", () => {
  afterEach(() => {
    partnerSettings.setSettings({})
  })

  async function renderMenuBar() {
    render(<div id="container-div" data-testid="container-div"/>)
    renderHook(() => useCloudFileManager({ appOrMenuElemId: "container-div" }))
    // eslint-disable-next-line testing-library/no-node-access
    await waitFor(() => expect(document.querySelector(".menu-bar")).toBeInTheDocument())
  }

  it("shows the partner logo in the menu bar", async () => {
    partnerSettings.applyConfig("QrXXPTPCttyaWzII6app" as PartnerConfigId, {
      partnerLogo: { file: "logo-1.png", alt: "Example Partner Learning logo" }
    })
    await renderMenuBar()
    const logo = screen.getByTestId("cfm-menu-bar-secondary-logo")
    expect(logo).toHaveAttribute("alt", "Example Partner Learning logo")
    expect(logo).toHaveAttribute("src",
      "https://token-service-files.s3.amazonaws.com/codap-partner-config/QrXXPTPCttyaWzII6app/logo-1.png")
  })

  it("shows no partner logo without a partner config", async () => {
    await renderMenuBar()
    expect(screen.queryByTestId("cfm-menu-bar-secondary-logo")).not.toBeInTheDocument()
  })
})

describe("getMenuBar", () => {
  afterEach(() => {
    uiState.closeAboutDialog()
    partnerSettings.setSettings({})
  })

  function getHelpMenuItems() {
    const menuBar = getMenuBar({} as CloudFileManager)
    return menuBar.otherMenus.find(menu => menu.className === "help-menu")!.menu as
      Array<{ name?: string, testId?: string, action?: () => void }>
  }

  it("has no partner terms item without a partner config", () => {
    expect(getHelpMenuItems().map(item => item.name)).toEqual([
      "Help Pages and Videos...", "Help Forum...", "The CODAP Project...", "Privacy Page...", undefined,
      "About CODAP..."
    ])
  })

  it("lists the partner's terms after the Privacy Page item, opening them with noopener and noreferrer", () => {
    partnerSettings.applyConfig("QrXXPTPCttyaWzII6app" as PartnerConfigId, {
      partnerName: "Example Partner Learning", partnerTermsUrl: "https://example.org/terms"
    })
    const items = getHelpMenuItems()
    expect(items.map(item => item.name)).toEqual([
      "Help Pages and Videos...", "Help Forum...", "The CODAP Project...", "Privacy Page...",
      "Example Partner Learning Terms of Use", undefined, "About CODAP..."
    ])
    expect(items[4].testId).toBe("partner-terms-of-use")
    const spyOpen = jest.spyOn(window, "open").mockImplementation(() => null)
    items[4].action!()
    expect(spyOpen).toHaveBeenCalledWith("https://example.org/terms", "_blank", "noopener,noreferrer")
    spyOpen.mockRestore()
  })

  it("ends the Help menu with a separator and an About CODAP item that opens the About dialog", () => {
    // the Help menu button that focus should return to when the dialog closes
    render(<div className="help-menu"><button className="menu-anchor">Help</button></div>)
    const menuBar = getMenuBar({} as CloudFileManager)
    const helpMenu = menuBar.otherMenus.find(menu => menu.className === "help-menu")!
    const separator = helpMenu.menu.at(-2)
    const aboutItem = helpMenu.menu.at(-1) as { name: string, action: () => void }
    expect(separator).toEqual({ separator: true })
    expect(aboutItem.name).toBe("About CODAP...")
    aboutItem.action()
    expect(uiState.initialAboutDialogView).toBe("about")
    expect(uiState.aboutDialogReturnFocusRef?.current).toBe(screen.getByRole("button", { name: "Help" }))
  })
})
