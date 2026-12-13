import "../../components/web-view/web-view-registration"
import { kWebViewTileType } from "../../components/web-view/web-view-defs"
import { DIResources, DIValues } from "../data-interactive-types"
import { diLogMessageHandler } from "./log-message-handler"
import { diLogMessageMonitorHandler } from "./log-message-monitor-handler"
import { logMonitorManager } from "../log-monitor-manager"
import { appState } from "../../models/app-state"
import { TreeManagerType } from "../../models/history/tree-manager"
import { kHostPageId } from "../../lib/embedded-mode/embedded-mode-registry"
import { IWebViewModel } from "../../components/web-view/web-view-model"
import { Logger } from "../../lib/logger"
import { logModelChangeFn } from "../../lib/log-message"

Logger.initializeLogger(appState.document)

describe("DataInteractive LogMessageHandler", () => {
  const handler = diLogMessageHandler
  const notify = handler.notify!

  it("notify works", () => {
    const interactiveFrame = appState.document.content!.createOrShowTile(kWebViewTileType)!
    const resources: DIResources = { interactiveFrame }
    const values: DIValues = { formatStr: "Hello, World!" }
    expect(notify(resources, values).success).toBe(true)
  })

  it('should send the log message to the model', () => {
    expect(notify({}).success).toBe(false)
    const interactiveFrame = appState.document.content!.createOrShowTile(kWebViewTileType)!
    const webViewContent = interactiveFrame.content as IWebViewModel
    webViewContent.applyModelChange = jest.fn()
    const resources: DIResources = { interactiveFrame }
    const values: DIValues = {
      formatStr: "This is a log message with %@",
      replaceArgs: ["replacement"]
    }

    notify(resources, values)
    expect(webViewContent.applyModelChange).toHaveBeenCalled()
    expect(webViewContent.applyModelChange).toHaveBeenCalledWith(expect.any(Function), {
      noDirty: true,
      log: {
        message: "This is a log message with replacement", args: {0: "replacement"},
        formatStr: "This is a log message with %@", replaceArgs: ["replacement"], topic: undefined
      }
    })
  })

  it("dirties the document", async () => {
    const interactiveFrame = appState.document.content!.createOrShowTile(kWebViewTileType)!
    // An unedited document's revisionId is "", which snapshots leave out, so give it one
    const treeManager = appState.document.treeManagerAPI as TreeManagerType
    const originalRevisionId = treeManager.revisionId
    treeManager.setRevisionId("saved-revision")
    try {
      const snapshot = await appState.getDocumentSnapshot()
      expect(appState.isCurrentRevision(snapshot)).toBe(true)
      notify({ interactiveFrame }, { formatStr: "plugin state changed" })
      expect(appState.isCurrentRevision(snapshot)).toBe(false)
    } finally {
      treeManager.setRevisionId(originalRevisionId)
    }
  })

  it("notifies a matching monitor once, with the format string, its values and the topic", () => {
    const interactiveFrame = appState.document.content!.createOrShowTile(kWebViewTileType)!
    const broadcastSpy = jest.spyOn(appState.document.content!, "broadcastMessage")
    logMonitorManager.unregisterAll()
    logMonitorManager.register(interactiveFrame.id, { message: "*" })

    notify({ interactiveFrame }, { formatStr: "game event: %@", replaceArgs: "start", topic: "game.lifecycle" })

    const notices = broadcastSpy.mock.calls.filter(([message]) => message.resource === "logMessageNotice")
    expect(notices).toHaveLength(1)
    expect(notices[0][0].values).toEqual({
      message: "game event: start", formatStr: "game event: %@", topic: "game.lifecycle", replaceArgs: ["start"],
      logMonitor: { id: expect.any(Number), message: "*" }
    })
    expect(notices[0][2]).toBe(interactiveFrame.id)

    // a message with no values reports an empty replaceArgs
    broadcastSpy.mockClear()
    notify({ interactiveFrame }, { formatStr: "game over" })
    const [[noValuesNotice]] = broadcastSpy.mock.calls.filter(([message]) => message.resource === "logMessageNotice")
    expect(noValuesNotice.values.replaceArgs).toEqual([])
    expect(noValuesNotice.values).not.toHaveProperty("topic")

    broadcastSpy.mockRestore()
    logMonitorManager.unregisterAll()
  })

  it("notifies a monitor of CODAP's own events, with their format string and values", () => {
    const interactiveFrame = appState.document.content!.createOrShowTile(kWebViewTileType)!
    const broadcastSpy = jest.spyOn(appState.document.content!, "broadcastMessage")
    logMonitorManager.unregisterAll()
    logMonitorManager.register(interactiveFrame.id, { formatPrefix: "Moved point" })

    let point = { x: 1, y: 2 }
    const log = logModelChangeFn("Moved point from (%@, %@) to (%@, %@)", () => point)
    appState.document.content!.applyModelChange(() => { point = { x: 3, y: 4 } }, { log, noDirty: true })

    const notices = broadcastSpy.mock.calls.filter(([message]) => message.resource === "logMessageNotice")
    expect(notices).toHaveLength(1)
    expect(notices[0][0].values).toEqual({
      message: "Moved point from (1, 2) to (3, 4)", formatStr: "Moved point from (%@, %@) to (%@, %@)",
      replaceArgs: [1, 2, 3, 4], logMonitor: { id: expect.any(Number), formatPrefix: "Moved point" }
    })

    broadcastSpy.mockRestore()
    logMonitorManager.unregisterAll()
  })
})

describe("DataInteractive LogMessageMonitorHandler", () => {
  const handler = diLogMessageMonitorHandler

  beforeEach(() => {
    logMonitorManager.unregisterAll()
  })

  it("registers a monitor with valid filter", () => {
    const resources = { interactiveFrame: { id: "plugin-1" } } as any
    const values = { message: "*", clientId: "watcher" } as any
    const result = handler.register!(resources, values)
    expect(result).toEqual({
      success: true, logMonitor: { id: expect.any(Number), clientId: "watcher", message: "*" }
    })
    expect(logMonitorManager.evaluateLogEvent({ message: "m", formatStr: "m" })[0].ownerId).toBe("plugin-1")
  })

  it("refuses a monitor with no filter properties", () => {
    const resources = { interactiveFrame: { id: "plugin-1" } } as any
    const result = handler.register!(resources, { clientId: "watcher", topic: "" })
    expect(result).toEqual({ success: false, values: { error: expect.stringContaining("At least one") } })
    expect(logMonitorManager.evaluateLogEvent({ message: "m", formatStr: "m", topic: "" })).toHaveLength(0)
  })

  it("registers a monitor for the host page when there is no interactiveFrame", () => {
    const resources = {} as any
    const values = { message: "*" } as any
    const result = handler.register!(resources, values)
    expect(result.success).toBe(true)
    expect((result as any).logMonitor).toEqual({ id: expect.any(Number), message: "*" })
    expect(logMonitorManager.evaluateLogEvent({ message: "m", formatStr: "m" })[0].ownerId).toBe(kHostPageId)
  })

  it("returns error when no values provided", () => {
    const resources = { interactiveFrame: { id: "plugin-1" } } as any
    const result = handler.register!(resources)
    expect(result.success).toBe(false)
  })

  it("unregisters by monitor ID", () => {
    const resources = { interactiveFrame: { id: "plugin-1" } } as any
    const registerResult = handler.register!(resources, { message: "*" })
    const monitorId = (registerResult as any).logMonitor.id

    const result = handler.unregister!(resources, { id: monitorId })
    expect(result.success).toBe(true)
    expect(logMonitorManager.evaluateLogEvent({ message: "m", formatStr: "m" })).toHaveLength(0)
  })

  it("unregisters by clientId", () => {
    const resources = { interactiveFrame: { id: "plugin-1" } } as any
    handler.register!(resources, { message: "*", clientId: "watcher" })

    const result = handler.unregister!(resources, { clientId: "watcher" })
    expect(result.success).toBe(true)
    expect(logMonitorManager.evaluateLogEvent({ message: "m", formatStr: "m" })).toHaveLength(0)
  })

  it("replies success to unregister with an id that matches no monitor", () => {
    const resources = {} as any
    expect(handler.unregister!(resources, { id: 9999 })).toEqual({ success: true })
  })

  it("refuses unregister with neither id nor clientId", () => {
    expect(handler.unregister!({}, {}).success).toBe(false)
    expect(handler.unregister!({}, { id: 0, clientId: "" }).success).toBe(false)
  })
})
