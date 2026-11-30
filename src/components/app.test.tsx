import { CloudFileManager, CloudFileManagerClientEvent } from "@concord-consortium/cloud-file-manager"
import { act, render, screen, waitFor } from "@testing-library/react"
import { when } from "mobx"
import { ReactNode } from "react"
import { Root } from "react-dom/client"
import * as gaStatus from "../lib/ga-status"
import { Logger } from "../lib/logger"
import { appState } from "../models/app-state"
import { TreeManagerType } from "../models/history/tree-manager"
import { persistentState } from "../models/persistent-state"
import { uiState } from "../models/ui-state"
import { prf } from "../utilities/profiler"
import { setUrlParams } from "../utilities/url-params"
import { App } from "./app"
import { kWebViewTileType } from "./web-view/web-view-defs"
import { isWebViewModel } from "./web-view/web-view-model"

let cfm: CloudFileManager | undefined
let spySetMenuBarInfo: jest.SpyInstance | undefined

jest.mock("../lib/cfm/cfm-utils", () => {
  const cfmUtils = jest.requireActual("../lib/cfm/cfm-utils")
  // React 18's act() ends the act scope on exit even when nested, so updates later in an enclosing act (e.g.
  // render's) would warn. Only start an act scope when there isn't one already.
  const internals = jest.requireActual("react").__SECRET_INTERNALS_DO_NOT_USE_OR_YOU_WILL_BE_FIRED
  const actIfNeeded = (fn: () => void) => internals.ReactCurrentActQueue.current ? fn() : act(fn)

  return {
    createCloudFileManager() {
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
      actIfNeeded(() => {
        cfmUtils.renderRoot(root, content)
      })
    },
    clientConnect(_cfm: CloudFileManager, handler: (event: CloudFileManagerClientEvent) => void) {
      actIfNeeded(() => {
        cfmUtils.clientConnect(_cfm, handler)
      })
    },
    wrapCfmCallback(callbackFn: () => void) {
      actIfNeeded(() => {
        cfmUtils.wrapCfmCallback(callbackFn)
      })
    }
  }
})

// mock the `ToolShelf` component because it generates warnings:
//  Warning: An update to ToolShelf inside a test was not wrapped in act(...).
// This shouldn't affect coverage because `ToolShelf` has its own jest test
// and it's also tested by the cypress tests.
jest.mock("./tool-shelf/tool-shelf", () => ({
  ToolShelf: () => null
}))

// Mock the `ComponentResizeBorder` because floating-ui's animation-frame polling generates warnings
// when a tile is rendered:
//  Warning: An update to ComponentResizeBorder inside a test was not wrapped in act(...).
// The resize borders aren't relevant to these tests.
jest.mock("./component-resize-border", () => ({
  ComponentResizeBorder: () => null
}))

// Mock the `UserEntryModal` to avoid Chakra Modal/focus-lock act() warnings. The overlay
// element whose visibility we assert is rendered by `App` itself (gated by `showUserEntry`),
// not by the modal, so this preserves the behavior under test. The modal has its own test.
jest.mock("./menu-bar/user-entry-modal", () => ({
  UserEntryModal: () => <div data-testid="mock-user-entry-modal" />
}))

// Mock the `AboutDialog` for the same reason. Whether it's open is tracked by `uiState`; the dialog has its own test.
jest.mock("./about-dialog/about-dialog", () => ({
  AboutDialog: () => null
}))

describe.skip("App component", () => {

  afterEach(() => {
    spySetMenuBarInfo?.mockRestore()
    spySetMenuBarInfo = undefined
    cfm = undefined
  })

  it("should render the App component with no data", () => {
    render(<App/>)
    expect(screen.getByTestId("codap-app")).toBeInTheDocument()
  })

  it("should render the App component with no data and dashboard", () => {
    setUrlParams("?dashboard&noDataTips")
    render(<App/>)
    expect(screen.getByTestId("codap-app")).toBeInTheDocument()
  })

  it("should render the App component with mammals data", () => {
    setUrlParams("?sample=mammals&noDataTips")
    render(<App/>)
    expect(screen.getByTestId("codap-app")).toBeInTheDocument()
  })

  it("should render the App component with mammals data and dashboard", () => {
    setUrlParams("?sample=mammals&dashboard&noDataTips")
    render(<App/>)
    expect(screen.getByTestId("codap-app")).toBeInTheDocument()
  })

  it("should render the App component with mammals data and profiling", () => {
    setUrlParams("?sample=mammals&noDataTips")
    prf.beginProfiling()
    render(<App/>)
    prf.endProfiling()
    const mockConsole = jest.spyOn(console, "log").mockImplementation(() => null)
    prf.report()
    mockConsole.mockRestore()
    expect(screen.getByTestId("codap-app")).toBeInTheDocument()
  })

})

describe("App user entry modal visibility", () => {
  afterEach(() => {
    setUrlParams("")
    // Reset the flag flipped below so it doesn't leak into other tests in this file. In act: the App is still
    // rendered, and re-renders.
    act(() => {
      uiState.setHideUserEntryModal(false)
      uiState.closeAboutDialog()
      persistentState.setHideWelcome(false)
    })
    spySetMenuBarInfo?.mockRestore()
    spySetMenuBarInfo = undefined
    cfm = undefined
  })

  it("shows the user entry modal after the welcome view closes", () => {
    setUrlParams("")
    render(<App/>)
    expect(uiState.initialAboutDialogView).toBe("welcome")
    expect(screen.queryByTestId("mock-user-entry-modal")).not.toBeInTheDocument()

    act(() => {
      uiState.closeAboutDialog()
    })
    expect(screen.getByTestId("mock-user-entry-modal")).toBeInTheDocument()
  })

  it("hides the user entry modal reactively when uiState.hideUserEntryModal becomes true", () => {
    setUrlParams("")
    persistentState.setHideWelcome(true)
    render(<App/>)
    // With no auto-open params, the user entry modal is shown initially
    expect(screen.getByTestId("mock-user-entry-modal")).toBeInTheDocument()
    // When a document starts loading (e.g. CFM willOpenFile sets this flag), the modal
    // should disappear immediately, before the document finishes loading.
    act(() => {
      uiState.setHideUserEntryModal()
    })
    expect(screen.queryByTestId("mock-user-entry-modal")).not.toBeInTheDocument()
  })
})

describe("App initialization with a `di` URL", () => {
  const kPluginUrl = "https://example.com/plugin.html"
  let pluginTileId: Maybe<string>

  afterEach(async () => {
    // deleting the tile dirties the document once its history entry is recorded, which updates the CFM's UI
    await act(async () => {
      if (pluginTileId) appState.document.content?.deleteTile(pluginTileId)
      const treeManager = appState.document.treeManagerAPI as TreeManagerType
      await when(() => treeManager.activeHistoryEntries.length === 0, { timeout: 1000 })
    })
    pluginTileId = undefined
    setUrlParams("")
    Logger.resetForTesting()
    jest.restoreAllMocks()
    spySetMenuBarInfo = undefined
    cfm = undefined
  })

  beforeEach(() => {
    Logger.resetForTesting()
  })

  it("completes initialization when the document already shows the requested plugin", async () => {
    // the document already contains the plugin that the `di` URL parameter asks for
    const tile = appState.document.content?.createTile?.(kWebViewTileType)
    pluginTileId = tile?.id
    if (isWebViewModel(tile?.content)) {
      tile.content.setUrl(kPluginUrl)
      tile.content.setSubType("plugin")
    }
    const logGAStatusSpy = jest.spyOn(gaStatus, "logGAStatus").mockResolvedValue()

    setUrlParams(`?di=${kPluginUrl}`)
    render(<App/>)

    // logGAStatus() is called after the Logger is initialized
    await waitFor(() => expect(logGAStatusSpy).toHaveBeenCalledTimes(1))
    expect(Logger.isInitialized).toBe(true)
    // no duplicate plugin was created
    expect(appState.document.content?.getTilesOfType(kWebViewTileType)).toHaveLength(1)
  })
})
