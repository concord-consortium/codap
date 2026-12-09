import { act, render, renderHook, screen, waitFor } from "@testing-library/react"
import { CloudFileManager, CloudFileManagerClientEvent } from "@concord-consortium/cloud-file-manager"
import { ReactNode } from "react"
import { Root } from "react-dom/client"
import { PartnerConfigId } from "../../models/partner-settings/partner-environment"
import { partnerSettings } from "../../models/partner-settings/partner-settings"
import { persistentState } from "../../models/persistent-state"
import { uiState } from "../../models/ui-state"
import { LogMessage, Logger } from "../logger"
import { gLocale } from "../../utilities/translation/locale"
import { setUrlParams } from "../../utilities/url-params"
import { getFileMenuConfig, getMenuBar, getProviders, useCloudFileManager } from "./use-cloud-file-manager"

let spySetMenuBarInfo: jest.SpyInstance | undefined

// Google Drive joins the providers whenever its app id is set, so every test starts without it; the tests
// that need Google Drive set it themselves
const googleDriveAppId = process.env.GOOGLE_DRIVE_APP_ID

beforeEach(() => {
  delete process.env.GOOGLE_DRIVE_APP_ID
})

afterEach(() => {
  // assigning undefined to a process.env key stores the string "undefined"
  if (googleDriveAppId === undefined) delete process.env.GOOGLE_DRIVE_APP_ID
  else process.env.GOOGLE_DRIVE_APP_ID = googleDriveAppId
})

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
async function initCfm() {
  render(<div id="container-div" data-testid="container-div"/>)
  let cfm: CloudFileManager | undefined
  renderHook(() => { cfm = useCloudFileManager({ appOrMenuElemId: "container-div" }).cfm })
  // eslint-disable-next-line testing-library/no-node-access
  await waitFor(() => expect(document.querySelector(".menu-bar")).toBeInTheDocument())
  return cfm!
}

describe("useCloudFileManager partner settings", () => {
  afterEach(() => {
    partnerSettings.setSettings({})
  })

  it("shows the partner logo in the menu bar", async () => {
    partnerSettings.applyConfig("QrXXPTPCttyaWzII6app" as PartnerConfigId, {
      partnerLogo: { file: "logo-1.png", alt: "Example Partner Learning logo" }
    })
    await initCfm()
    const logo = screen.getByTestId("cfm-menu-bar-secondary-logo")
    expect(logo).toHaveAttribute("alt", "Example Partner Learning logo")
    expect(logo).toHaveAttribute("src",
      "https://token-service-files.s3.amazonaws.com/codap-partner-config/QrXXPTPCttyaWzII6app/logo-1.png")
  })

  it("shows no partner logo without a partner config", async () => {
    await initCfm()
    expect(screen.queryByTestId("cfm-menu-bar-secondary-logo")).not.toBeInTheDocument()
  })

  it("gives CFM the partner's documents and demo tab, and leaves out local files", async () => {
    partnerSettings.applyConfig("QrXXPTPCttyaWzII6app" as PartnerConfigId, {
      partnerDocuments: [{ name: "Mammals", url: "https://example.org/mammals.codap" }],
      partnerStorageDemoLabel: "Example Partner Classroom",
      hideLocalFile: true
    })
    const cfm = await initCfm()
    expect(cfm.client.state.availableProviders.map(provider => provider.name)).toEqual(
      ["readOnly", "placeholderStorage", "lara", "interactiveApi", "documentStore"])
    const providers = cfm.client.providers as Record<string, unknown>
    expect(providers.partner).toBe(providers.readOnly)
    expect(cfm.client.appOptions.ui?.importDialog).toEqual({ hideLocalFile: true })
  })

  it("passes no import dialog option without a partner config", async () => {
    const cfm = await initCfm()
    expect(cfm.client.appOptions.ui?.importDialog).toBeUndefined()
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

describe("Settings menu date format", () => {
  beforeEach(() => {
    setUrlParams("")
  })
  afterEach(() => {
    setUrlParams("")
    persistentState.setDateFormat("auto")
  })

  type SettingsItem = {
    name?: string, key?: string, testId?: string, enabled?: boolean, action?: () => void, items?: SettingsItem[]
  }
  function getDateFormatMenu() {
    const menuBar = getMenuBar({} as CloudFileManager)
    const settingsMenu = menuBar.otherMenus.find(menu => menu.className === "settings-menu")!
    return (settingsMenu.menu as SettingsItem[]).find(item => item.testId === "settings-menu-date-format")!
  }
  function getDateFormatItems() {
    return getDateFormatMenu().items!
  }

  it("lists the date formats in a submenu, marking the saved one", () => {
    const menu = getDateFormatMenu()
    expect(menu.name).toBe("Numeric Date Format: Automatic")
    expect(menu.key).toBe("dateFormatSubMenu")
    expect(menu.enabled).toBe(true)
    const items = getDateFormatItems()
    expect(items.map(i => i.name)).toEqual([
      "✓ Automatic", "MM/DD/YYYY", "DD/MM/YYYY", "DD.MM.YYYY", "YYYY-MM-DD"])
    expect(items.map(i => i.testId)).toEqual([
      "settings-menu-date-format-auto", "settings-menu-date-format-mm-dd-yyyy",
      "settings-menu-date-format-dd-mm-yyyy", "settings-menu-date-format-dd-dot-mm-yyyy",
      "settings-menu-date-format-yyyy-mm-dd"])

    persistentState.setDateFormat("DD.MM.YYYY")
    expect(getDateFormatMenu().name).toBe("Numeric Date Format: DD.MM.YYYY")
    expect(getDateFormatItems().map(i => i.name)).toEqual([
      "Automatic", "MM/DD/YYYY", "DD/MM/YYYY", "✓ DD.MM.YYYY", "YYYY-MM-DD"])
  })

  it("saves the chosen format", () => {
    getDateFormatItems()[2].action!()
    expect(persistentState.dateFormat).toBe("DD/MM/YYYY")
  })

  it("shows the format from a valid URL parameter and disables the submenu", () => {
    setUrlParams("?dateFormat=YYYY-MM-DD")
    const menu = getDateFormatMenu()
    expect(menu.name).toBe("Numeric Date Format: YYYY-MM-DD")
    expect(menu.enabled).toBe(false)
    expect(getDateFormatItems().map(i => i.name?.startsWith("✓"))).toEqual([false, false, false, false, true])
  })

  it("ignores an invalid URL parameter", () => {
    setUrlParams("?dateFormat=bogus")
    const menu = getDateFormatMenu()
    expect(menu.name).toBe("Numeric Date Format: Automatic")
    expect(menu.enabled).toBe(true)
    expect(getDateFormatItems()[0].name).toBe("✓ Automatic")
  })

  it("rebuilds the menu bar when the format changes", async () => {
    const cfm = await initCfm()
    const spyUpdate = jest.spyOn(cfm.client, "updateMenuBar").mockImplementation(() => null)
    persistentState.setDateFormat("YYYY-MM-DD")
    expect(spyUpdate).toHaveBeenCalledTimes(1)
    // reset while the update is still mocked, since the hook stays mounted until the test's cleanup
    persistentState.setDateFormat("auto")
    spyUpdate.mockRestore()
  })
})

describe("getProviders", () => {
  afterEach(() => {
    partnerSettings.setSettings({})
  })

  const names = () => getProviders().map(p => typeof p === "string" ? p : `${p.name}:${p.displayName ?? ""}`)
  const documentsProvider = () => getProviders()[0] as Record<string, unknown>
  const defaultNames = ["readOnly:Example Documents", "lara:", "documentStore:Concord Cloud", "localFile"]
  const partnerDocuments = [{ name: "Mammals", url: "https://example.org/mammals.codap" }]

  it("gives the default providers without partner settings", () => {
    expect(names()).toEqual(defaultNames)
    expect(documentsProvider()).toMatchObject({ urlDisplayName: "examples", alphabetize: false })
    expect(documentsProvider().src).toMatch(/example-documents\/index\.json$/)
  })

  it("lists the partner's documents under the partner's label", () => {
    partnerSettings.setSettings({ partnerDocuments, partnerDocumentsLabel: "Example Partner Lessons" })
    expect(documentsProvider()).toEqual({
      name: "readOnly", displayName: "Example Partner Lessons", urlDisplayName: "partner", json: partnerDocuments
    })
  })

  it("labels partner documents \"Partner Documents\" when there is no label", () => {
    partnerSettings.setSettings({ partnerDocuments })
    expect(documentsProvider().displayName).toBe("Partner Documents")
  })

  it("keeps Example Documents for a label without documents", () => {
    partnerSettings.setSettings({ partnerDocumentsLabel: "Example Partner Lessons" })
    expect(names()).toEqual(defaultNames)
    partnerSettings.setSettings({ partnerDocumentsLabel: "Example Partner Lessons", partnerDocuments: [] })
    expect(names()).toEqual(defaultNames)
  })

  it("leaves out local files when hidden", () => {
    partnerSettings.setSettings({ hideLocalFile: true })
    expect(names()).toEqual(["readOnly:Example Documents", "lara:", "documentStore:Concord Cloud"])
  })

  it("puts Google Drive second when available, and leaves it out when hidden", () => {
    process.env.GOOGLE_DRIVE_APP_ID = "test-app-id"
    expect(names()[1]).toBe("googleDrive:")
    partnerSettings.setSettings({ hideGoogleDrive: true })
    expect(names()).toEqual(defaultNames)
  })

  it("puts the demo storage tab right after the documents", () => {
    process.env.GOOGLE_DRIVE_APP_ID = "test-app-id"
    partnerSettings.setSettings({ partnerStorageDemoLabel: "Example Partner Classroom" })
    expect(getProviders()[1]).toEqual({ name: "placeholderStorage", displayName: "Example Partner Classroom" })
    expect(names()).toEqual([
      "readOnly:Example Documents", "placeholderStorage:Example Partner Classroom", "googleDrive:", "lara:",
      "documentStore:Concord Cloud", "localFile"
    ])
  })

  it("is unchanged by settings it doesn't use", () => {
    partnerSettings.setSettings({ partnerName: "Example Partner Learning" })
    expect(names()).toEqual(defaultNames)
  })
})

describe("getFileMenuConfig", () => {
  afterEach(() => {
    partnerSettings.setSettings({})
    gLocale.setCurrent("en-US")
  })

  type MenuEntry = string | { name?: string, action?: unknown, items?: MenuEntry[] }
  const outline = (menu: MenuEntry[]) => menu.map(entry => {
    if (typeof entry === "string") return entry
    if (!entry.items) return entry.name
    return `${entry.name}: ${entry.items.map(item => typeof item === "string" ? item : item.action).join(",")}`
  })

  it("has Share and Shared view without partner settings", () => {
    expect(outline(getFileMenuConfig({} as CloudFileManager))).toEqual([
      "New", "Open...", "Close", "Import...", "Revert: revertToLastOpenedDialog,revertToSharedDialog", "separator",
      "Save...", "Make a copy", "Share: shareGetLink,shareUpdate", "Rename..."
    ])
  })

  it("leaves out Share and Shared view with hideShare", () => {
    partnerSettings.setSettings({ hideShare: true })
    expect(outline(getFileMenuConfig({} as CloudFileManager))).toEqual([
      "New", "Open...", "Close", "Import...", "Revert: revertToLastOpenedDialog", "separator",
      "Save...", "Make a copy", "Rename..."
    ])
  })

  it("still leaves out Share in the menu rebuilt on a language change", () => {
    partnerSettings.setSettings({ hideShare: true })
    const replaceMenu = jest.fn()
    const cfm = { client: { replaceMenu } } as unknown as CloudFileManager
    getMenuBar(cfm).languageMenu.onLangChanged("es")
    expect(outline(replaceMenu.mock.calls[0][0].menu as MenuEntry[])).toEqual([
      "Nuevo", "Abrir...", "Cerrar", "Importar...", "Revertir...: revertToLastOpenedDialog", "separator",
      "Guardar...", "Crear una copia", "Renombrar"
    ])
  })
})
