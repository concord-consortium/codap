import { cloneDeep } from "lodash"
import {
  ClientEventCallback, CloudFileManagerClient, CloudFileManagerClientEvent
} from "@concord-consortium/cloud-file-manager"
import { getSnapshot } from "mobx-state-tree"
import "../../components/web-view/web-view-registration"
import { kWebViewTileType } from "../../components/web-view/web-view-defs"
import { diInteractiveFrameHandler } from "../../data-interactive/handlers/interactive-frame-handler"
import { appState } from "../../models/app-state"
import { TreeManagerType } from "../../models/history/tree-manager"
import { uiState } from "../../models/ui-state"
import { createCodapDocument, isCodapDocument } from "../../models/codap/create-codap-document"
import { ICodapV2DocumentJson } from "../../v2/codap-v2-types"
import * as ImportV2Document from "../../v2/import-v2-document"
import { handleCFMEvent, kCFMAutoSaveInterval } from "./handle-cfm-event"
import { displayVersion } from "../../utilities/version-utils"
import { Logger } from "../logger"

const urlParamsModule = require("../../utilities/url-params")

describe("handleCFMEvent", () => {

  let updateDocumentSpy: jest.SpyInstance

  beforeEach(() => {
    updateDocumentSpy = jest.spyOn(Logger, "updateDocument").mockImplementation(() => null)
  })

  afterEach(() => {
    updateDocumentSpy.mockRestore()
  })

  it("handles the `connected` message", async () => {
    const mockCfmClient = {
      openUrlFile: jest.fn(),
      setProviderOptions: jest.fn(),
      _ui: {
        setMenuBarInfo: jest.fn()
      },
    }
    const mockCfmClientArg = mockCfmClient as unknown as CloudFileManagerClient
    const cfmEvent = {
      type: "connected"
    } as CloudFileManagerClientEvent
    await handleCFMEvent(mockCfmClientArg, cfmEvent)
    expect(mockCfmClient.openUrlFile).not.toHaveBeenCalled()
    expect(mockCfmClient.setProviderOptions).toHaveBeenCalledTimes(1)
    const [providerNameArg, providerOptionsArg] = mockCfmClient.setProviderOptions.mock.calls[0]
    expect(providerNameArg).toBe("documentStore")
    expect(providerOptionsArg.appName).toBe("DG")
    expect(providerOptionsArg.appVersion).toBeTruthy()
    expect(providerOptionsArg.appBuildNum).toBeTruthy()
    expect(mockCfmClient._ui.setMenuBarInfo).toHaveBeenCalledTimes(1)
    const menuBarInfoArg = mockCfmClient._ui.setMenuBarInfo.mock.calls[0][0]
    expect(menuBarInfoArg).toBe(`v${displayVersion(providerOptionsArg.appVersion)} (${providerOptionsArg.appBuildNum})`)

    urlParamsModule.urlParams.url = "https://concord.org/example.json"
    await handleCFMEvent(mockCfmClientArg, cfmEvent)
    expect(mockCfmClient.openUrlFile).toHaveBeenCalledTimes(1)
    expect(mockCfmClient.setProviderOptions).toHaveBeenCalledTimes(2)
    expect(mockCfmClient._ui.setMenuBarInfo).toHaveBeenCalledTimes(2)
  })

  it("handles the `getContent` message", async () => {
    const mockCfmClient = {} as CloudFileManagerClient
    const mockCfmEvent = {
      type: "getContent",
      callback: jest.fn()
    }
    const mockCfmEventArg = mockCfmEvent as unknown as CloudFileManagerClientEvent
    await handleCFMEvent(mockCfmClient, mockCfmEventArg)

    const contentArg = mockCfmEvent.callback.mock.calls[0][0]
    expect(isCodapDocument(contentArg)).toBe(true)
  })

  it("handles the `getContent` message with sharing info", async () => {
    const mockCfmClient = {} as CloudFileManagerClient
    // This is not real metadata for sharing. Our CFM handler should
    // not care and just add it to the returned content whatever it is.
    const mockSharingInfo = { sharingInfo: "value" }
    const mockCfmEvent = {
      type: "getContent",
      callback: jest.fn(),
      data: {
        shared: mockSharingInfo
      }
    }
    const mockCfmEventArg = mockCfmEvent as unknown as CloudFileManagerClientEvent
    await handleCFMEvent(mockCfmClient, mockCfmEventArg)

    const contentArg = mockCfmEvent.callback.mock.calls[0][0]
    expect(isCodapDocument(contentArg)).toBe(true)

    expect(contentArg.metadata.shared).toEqual(mockSharingInfo)
  })

  describe("savedFile", () => {
    // An unedited document's revisionId is "", which snapshots leave out, so give it one
    let treeManager: TreeManagerType
    let originalRevisionId: string
    beforeEach(() => {
      treeManager = appState.document.treeManagerAPI as TreeManagerType
      originalRevisionId = treeManager.revisionId
      treeManager.setRevisionId("saved-revision")
    })
    afterEach(() => {
      treeManager.setRevisionId(originalRevisionId)
    })

    // Runs getContent and returns the content it produced, as the CFM does when a save starts
    async function getContent() {
      const getContentEvent = { type: "getContent", callback: jest.fn() }
      await handleCFMEvent({} as CloudFileManagerClient, getContentEvent as unknown as CloudFileManagerClientEvent)
      return getContentEvent.callback.mock.calls[0][0]
    }

    // Runs savedFile with that content, as the CFM does when the save completes, and returns the dirty mock
    async function savedFile(content: unknown) {
      const dirty = jest.fn()
      const savedFileEvent = { type: "savedFile", data: { content } }
      await handleCFMEvent({ dirty } as unknown as CloudFileManagerClient,
        savedFileEvent as unknown as CloudFileManagerClientEvent)
      return dirty
    }

    // A whole save. duringSave runs while the save is in progress.
    async function save(duringSave?: () => void) {
      const content = await getContent()
      duringSave?.()
      return savedFile(content)
    }

    it("leaves the document clean when nothing changed during the save", async () => {
      expect(await save()).not.toHaveBeenCalled()
    })

    it("marks the document dirty again when the document changed during the save", async () => {
      expect(await save(() => treeManager.setRevisionId("changed-during-save"))).toHaveBeenCalledWith(true)
    })

    it("marks the document dirty again when a plugin sends dirty: true during the save", async () => {
      const tile = appState.document.content!.createOrShowTile(kWebViewTileType)!
      try {
        const dirty = await save(() => {
          const result = diInteractiveFrameHandler.notify?.({ interactiveFrame: tile }, { dirty: true })
          expect(result?.success).toBe(true)
        })
        expect(dirty).toHaveBeenCalledWith(true)

        // once that change is saved, the document stays clean
        expect(await save()).not.toHaveBeenCalled()
      } finally {
        appState.document.content!.deleteTile(tile.id)
      }
    })

    it("marks the document dirty again for each save whose snapshot preceded a plugin's dirty: true", async () => {
      const tile = appState.document.content!.createOrShowTile(kWebViewTileType)!
      try {
        const first = await getContent()
        const second = await getContent()
        diInteractiveFrameHandler.notify?.({ interactiveFrame: tile }, { dirty: true })

        expect(await savedFile(first)).toHaveBeenCalledWith(true)
        // completing the first save doesn't make the second snapshot look current
        expect(await savedFile(second)).toHaveBeenCalledWith(true)
      } finally {
        appState.document.content!.deleteTile(tile.id)
      }
    })
  })

  it("handles the sharedFile message", async () => {
    const mockCfmClient = {
      dirty: jest.fn() as CloudFileManagerClient["dirty"]
    } as CloudFileManagerClient
    const mockCfmEvent = {
      type: "sharedFile"
    }
    const mockCfmEventArg = mockCfmEvent as unknown as CloudFileManagerClientEvent
    await handleCFMEvent(mockCfmClient, mockCfmEventArg)
    expect(mockCfmClient.dirty).toHaveBeenCalledWith(true)
  })

  it("handles the unsharedFile message", async () => {
    const mockCfmClient = {
      dirty: jest.fn() as CloudFileManagerClient["dirty"]
    } as CloudFileManagerClient
    const mockCfmEvent = {
      type: "unsharedFile"
    }
    const mockCfmEventArg = mockCfmEvent as unknown as CloudFileManagerClientEvent
    await handleCFMEvent(mockCfmClient, mockCfmEventArg)
    expect(mockCfmClient.dirty).toHaveBeenCalledWith(true)
  })

  it("handles the willOpenFile message", async () => {
    const mockCfmClient = {} as CloudFileManagerClient
    const mockCfmEvent = {
      type: "willOpenFile",
      callback: jest.fn()
    }
    const spy = jest.spyOn(urlParamsModule, "removeDevUrlParams")
    // Opening any file should suppress the user entry modal so it doesn't linger
    // in front of a still-loading document (e.g. a CFM `#shared=` shared document).
    // Mock the implementation so the spy asserts the call without mutating the
    // global `uiState` singleton.
    const hideModalSpy = jest.spyOn(uiState, "setHideUserEntryModal").mockImplementation(() => {})
    const mockCfmEventArg = mockCfmEvent as unknown as CloudFileManagerClientEvent
    await handleCFMEvent(mockCfmClient, mockCfmEventArg)
    expect(spy).toHaveBeenCalledTimes(1)
    expect(hideModalSpy).toHaveBeenCalledTimes(1)
    spy.mockRestore()
    hideModalSpy.mockRestore()
  })

  it("handles the `openedFile` message with a v2 document", async () => {
    const mockCfmClient = { closeFile: jest.fn(), autoSave: jest.fn() } as unknown as CloudFileManagerClient
    const mockV2Document: ICodapV2DocumentJson = {
      appName: "DG",
      appVersion: "2.0.0",
      appBuildNum: "555",
      components: [],
      contexts: []
    } as unknown as ICodapV2DocumentJson
    const cfmEvent = {
      type: "openedFile",
      data: {
        content: mockV2Document,
        metadata: {
          filename: "file.codap"
        }
      },
      callback: jest.fn() as ClientEventCallback
    } as CloudFileManagerClientEvent
    const spy = jest.spyOn(ImportV2Document, "importV2Document")
    await handleCFMEvent(mockCfmClient, cfmEvent)
    expect(ImportV2Document.importV2Document).toHaveBeenCalledTimes(1)
    // No error and no shared data
    expect(cfmEvent.callback).toHaveBeenCalledWith(null, {})
    // V3 owns the .codap extension; v2 docs get auto-saved like any other doc, which on
    // the next save converts them to v3 format in place (see CODAP-1326).
    expect(mockCfmClient.autoSave).not.toHaveBeenCalledWith(-1)
    expect(mockCfmClient.autoSave).toHaveBeenCalledWith(kCFMAutoSaveInterval)
    spy.mockRestore()
  })

  it("handles the `openedFile` message with a v2 document saved by v3", async () => {
    const mockCfmClient = { closeFile: jest.fn(), autoSave: jest.fn() } as unknown as CloudFileManagerClient
    const mockV2Document: ICodapV2DocumentJson = {
      appName: "DG",
      appVersion: "3.0.0",
      appBuildNum: "555",
      components: [],
      contexts: []
    } as unknown as ICodapV2DocumentJson
    const cfmEvent = {
      type: "openedFile",
      data: {
        content: mockV2Document,
        metadata: {
          filename: "file.codap"
        }
      },
      callback: jest.fn() as ClientEventCallback
    } as CloudFileManagerClientEvent
    const spy = jest.spyOn(ImportV2Document, "importV2Document")
    await handleCFMEvent(mockCfmClient, cfmEvent)
    expect(ImportV2Document.importV2Document).toHaveBeenCalledTimes(1)
    // No error and no shared data
    expect(cfmEvent.callback).toHaveBeenCalledWith(null, {})
    // autoSave should be enabled for v2 documents with an appVersion of 3.x
    expect(mockCfmClient.autoSave).toHaveBeenCalledWith(kCFMAutoSaveInterval)
    spy.mockRestore()
  })

  it("handles the `openedFile` message with a v3 document", async () => {
    const mockCfmClient = { closeFile: jest.fn(), autoSave: jest.fn() } as unknown as CloudFileManagerClient
    const v3Document = createCodapDocument()
    const cfmEvent = {
      type: "openedFile",
      data: {
        content: getSnapshot(v3Document),
        metadata: {
          filename: "file.codap3"
        }
      },
      callback: jest.fn() as ClientEventCallback
    } as CloudFileManagerClientEvent
    const spy = jest.spyOn(appState, "setDocument")
    await handleCFMEvent(mockCfmClient, cfmEvent)
    expect(spy).toHaveBeenCalledTimes(1)
    // No error and no shared data
    expect(cfmEvent.callback).toHaveBeenCalledWith(null, {})
    spy.mockRestore()
  })

  it("handles the `openedFile` message with sharing info", async () => {
    const mockCfmClient = { closeFile: jest.fn(), autoSave: jest.fn() } as unknown as CloudFileManagerClient
    const v3Document = createCodapDocument()
    // This is not real metadata for sharing. Our CFM handler should
    // not care and just return it whatever it is.
    const mockSharingInfo = { sharingInfo: "value" }
    const snapshot = getSnapshot(v3Document)
    const content = cloneDeep(snapshot) as any
    content.metadata = {
      shared: mockSharingInfo
    }

    const cfmEvent = {
      type: "openedFile",
      data: {
        content,
        metadata: {
          filename: "file.codap3"
        }
      },
      callback: jest.fn() as ClientEventCallback
    } as CloudFileManagerClientEvent
    const spy = jest.spyOn(appState, "setDocument")
    await handleCFMEvent(mockCfmClient, cfmEvent)
    expect(spy).toHaveBeenCalledTimes(1)
    // No error and the sharing info is returned
    expect(cfmEvent.callback).toHaveBeenCalledWith(null, mockSharingInfo)
    spy.mockRestore()
  })

  describe("`openedFile` message with invalid documents", () => {
    let setDocumentSpy: jest.SpyInstance
    let mockCfmClient: CloudFileManagerClient
    let cfmEvent: CloudFileManagerClientEvent
    let consoleSpies: jest.SpyInstance[]

    beforeEach(() => {
      mockCfmClient = {
        closeFile: jest.fn() as CloudFileManagerClient["closeFile"],
        autoSave: jest.fn() as CloudFileManagerClient["autoSave"]
      } as CloudFileManagerClient
      cfmEvent = {
        type: "openedFile",
        data: {},
        state: {},
        callback: jest.fn() as ClientEventCallback
      } as CloudFileManagerClientEvent
      setDocumentSpy = jest.spyOn(appState, "setDocument")
      consoleSpies = ["error", "log", "groupCollapsed", "groupEnd"].map(method => {
        return jest.spyOn(console, method as any).mockImplementation(() => null)
      })
    })

    afterEach(() => {
      setDocumentSpy?.mockRestore()
      for (const spy of consoleSpies) {
        spy.mockRestore()
      }
    })

    it("errors with a string document", async () => {
      cfmEvent.data.content = "foo bar"
      await handleCFMEvent(mockCfmClient, cfmEvent)
      expect(setDocumentSpy).toHaveBeenCalledTimes(0)
      expect(cfmEvent.callback).toHaveBeenCalledWith("Unable to open document")
    })

    it("errors with an invalid version type", async () => {
      cfmEvent.data.content = {version: 1234}
      await handleCFMEvent(mockCfmClient, cfmEvent)
      expect(setDocumentSpy).toHaveBeenCalledTimes(0)
      expect(cfmEvent.callback).toHaveBeenCalledWith("Unable to open document")
    })

    it("errors with an invalid rowMap type", async () => {
      cfmEvent.data.content = {content: {rowMap: "invalid"}}
      await handleCFMEvent(mockCfmClient, cfmEvent)
      expect(setDocumentSpy).toHaveBeenCalledTimes(0)
      expect(cfmEvent.callback).toHaveBeenCalledWith("Unable to open document")
    })

    // We might want to require there to be a `type: "CODAP"`
    it("doesn't error with unknown field", async () => {
      cfmEvent.data.content = {invalid: "value"}
      await handleCFMEvent(mockCfmClient, cfmEvent)
      expect(setDocumentSpy).toHaveBeenCalledTimes(0)
      expect(cfmEvent.callback).toHaveBeenCalledWith("Unable to open document")
    })

  })
})
