import { hasLogMonitorFilter, LogMonitorManager } from "./log-monitor-manager"

describe("LogMonitorManager", () => {
  let manager: LogMonitorManager

  beforeEach(() => {
    manager = new LogMonitorManager()
  })

  describe("registration", () => {
    it("registers a monitor and returns incrementing IDs", () => {
      const m1 = manager.register("plugin-1", { message: "*" })
      const m2 = manager.register("plugin-1", { topic: "myTopic", clientId: "watcher" })
      expect(m1.values).toEqual({ id: 1, message: "*" })
      expect(m2.values).toEqual({ id: 2, clientId: "watcher", topic: "myTopic" })
      expect(m1.ownerId).toBe("plugin-1")
    })

    it("unregisters by monitor ID", () => {
      const m1 = manager.register("plugin-1", { message: "*" })
      manager.register("plugin-1", { topic: "a" })
      manager.unregister({ id: m1.values.id })
      expect(manager.evaluateLogEvent({ message: "test", formatStr: "test", topic: "a" })).toHaveLength(1)
      // an id that matches no monitor removes nothing
      manager.unregister({ id: 99 })
      expect(manager.evaluateLogEvent({ message: "test", formatStr: "test", topic: "a" })).toHaveLength(1)
    })

    it("unregisters every monitor with a plugin's clientId", () => {
      manager.register("plugin-1", { message: "*", clientId: "watcher" })
      manager.register("plugin-1", { topic: "a", clientId: "watcher" })
      manager.register("plugin-2", { message: "*", clientId: "other" })

      manager.unregister({ clientId: "watcher" })

      const matches = manager.evaluateLogEvent({ message: "test", formatStr: "test", topic: "a" })
      expect(matches).toHaveLength(1)
      expect(matches[0].ownerId).toBe("plugin-2")
    })

    it("given both an id and a clientId, unregisters a monitor only if it matches both", () => {
      const m1 = manager.register("plugin-1", { message: "*", clientId: "watcher" })
      manager.unregister({ id: m1.values.id, clientId: "other" })
      expect(manager.evaluateLogEvent({ message: "test", formatStr: "test" })).toHaveLength(1)
      manager.unregister({ id: m1.values.id, clientId: "watcher" })
      expect(manager.evaluateLogEvent({ message: "test", formatStr: "test" })).toHaveLength(0)
    })

    it("treats an empty id or clientId as not given, as V2 did", () => {
      const m1 = manager.register("plugin-1", { message: "*", clientId: "watcher" })
      const m2 = manager.register("plugin-1", { topic: "a", clientId: 0 })
      // an empty clientId leaves the id to choose the monitor
      manager.unregister({ id: m1.values.id, clientId: "" })
      expect(manager.evaluateLogEvent({ message: "m", formatStr: "m", topic: "a" }).map(m => m.values.id))
        .toEqual([m2.values.id])
      // an empty clientId can't identify a monitor, and neither can an id of 0
      manager.unregister({ clientId: 0 })
      manager.unregister({ id: 0 })
      expect(manager.evaluateLogEvent({ message: "m", formatStr: "m", topic: "a" })).toHaveLength(1)
      manager.unregister({ id: 0, clientId: "other" })
      expect(manager.evaluateLogEvent({ message: "m", formatStr: "m", topic: "a" })).toHaveLength(1)
      manager.unregister({ id: m2.values.id, clientId: 0 })
      expect(manager.evaluateLogEvent({ message: "m", formatStr: "m", topic: "a" })).toHaveLength(0)
    })

    it("unregisters all monitors for an owner", () => {
      manager.register("plugin-1", { message: "*" })
      manager.register("plugin-1", { topic: "a" })
      manager.register("plugin-2", { message: "*" })

      manager.unregisterOwner("plugin-1")

      const matches = manager.evaluateLogEvent({ message: "test", formatStr: "test", topic: "a" })
      expect(matches).toHaveLength(1)
      expect(matches[0].ownerId).toBe("plugin-2")
    })

    it("unregisters all monitors", () => {
      manager.register("plugin-1", { message: "*" })
      manager.register("plugin-2", { message: "*" })

      manager.unregisterAll()

      const matches = manager.evaluateLogEvent({ message: "test", formatStr: "test" })
      expect(matches).toHaveLength(0)
    })

    it("hasLogMonitorFilter requires a non-empty filter property", () => {
      expect(hasLogMonitorFilter({})).toBe(false)
      expect(hasLogMonitorFilter({ topic: "" })).toBe(false)
      expect(hasLogMonitorFilter({ clientId: "watcher" } as any)).toBe(false)
      expect(hasLogMonitorFilter({ formatPrefix: "case" })).toBe(true)
    })
  })

  describe("filter matching", () => {
    it("matches message wildcard '*'", () => {
      manager.register("plugin-1", { message: "*" })
      const matches = manager.evaluateLogEvent({ message: "anything", formatStr: "anything" })
      expect(matches).toHaveLength(1)
    })

    it("matches exact message", () => {
      manager.register("plugin-1", { message: "specific event" })
      expect(manager.evaluateLogEvent({ message: "specific event", formatStr: "test" })).toHaveLength(1)
      expect(manager.evaluateLogEvent({ message: "other event", formatStr: "test" })).toHaveLength(0)
    })

    it("matches exact topic", () => {
      manager.register("plugin-1", { topic: "myTopic" })
      expect(manager.evaluateLogEvent({ message: "test", formatStr: "test", topic: "myTopic" })).toHaveLength(1)
      expect(manager.evaluateLogEvent({ message: "test", formatStr: "test", topic: "other" })).toHaveLength(0)
      expect(manager.evaluateLogEvent({ message: "test", formatStr: "test" })).toHaveLength(0)
    })

    it("matches topicPrefix", () => {
      manager.register("plugin-1", { topicPrefix: "game." })
      expect(manager.evaluateLogEvent({ message: "test", formatStr: "test", topic: "game.start" })).toHaveLength(1)
      expect(manager.evaluateLogEvent({ message: "test", formatStr: "test", topic: "game." })).toHaveLength(1)
      expect(manager.evaluateLogEvent({ message: "test", formatStr: "test", topic: "other" })).toHaveLength(0)
    })

    it("matches exact formatStr", () => {
      manager.register("plugin-1", { formatStr: "caseSelected: %@" })
      expect(manager.evaluateLogEvent({ message: "caseSelected: 5", formatStr: "caseSelected: %@" })).toHaveLength(1)
      expect(manager.evaluateLogEvent({ message: "test", formatStr: "other" })).toHaveLength(0)
    })

    it("matches formatPrefix", () => {
      manager.register("plugin-1", { formatPrefix: "case" })
      expect(manager.evaluateLogEvent({ message: "test", formatStr: "caseSelected: %@" })).toHaveLength(1)
      expect(manager.evaluateLogEvent({ message: "test", formatStr: "sliderEdit" })).toHaveLength(0)
    })

    it("matches when any one of a monitor's filters matches", () => {
      manager.register("plugin-1", { topic: "game", message: "start" })
      // both match
      expect(manager.evaluateLogEvent({ message: "start", formatStr: "start", topic: "game" })).toHaveLength(1)
      // topic matches but message doesn't
      expect(manager.evaluateLogEvent({ message: "stop", formatStr: "stop", topic: "game" })).toHaveLength(1)
      // message matches but topic doesn't
      expect(manager.evaluateLogEvent({ message: "start", formatStr: "start", topic: "other" })).toHaveLength(1)
      // neither matches
      expect(manager.evaluateLogEvent({ message: "stop", formatStr: "stop", topic: "other" })).toHaveLength(0)
    })

    it("matches a prefix only against text", () => {
      manager.register("plugin-1", { formatPrefix: /game/ as unknown as string })
      manager.register("plugin-1", { topicPrefix: "game" })
      manager.register("plugin-1", { topic: [] as unknown as string })
      const event = { message: "game over", formatStr: "game over", topic: ["game"] as unknown as string }
      expect(() => manager.evaluateLogEvent(event)).not.toThrow()
      expect(manager.evaluateLogEvent(event)).toHaveLength(0)
      // an exact filter compares as V2 did, whatever its type
      manager.register("plugin-1", { topic: 5 as unknown as string })
      expect(manager.evaluateLogEvent({ message: "m", formatStr: "m", topic: 5 as unknown as string })).toHaveLength(1)
    })

    it("returns empty array when no monitors match", () => {
      manager.register("plugin-1", { topic: "specific" })
      expect(manager.evaluateLogEvent({ message: "test", formatStr: "test" })).toHaveLength(0)
    })
  })

  describe("notification delivery", () => {
    it("calls broadcastMessage on matching plugin tile", () => {
      const mockBroadcast = jest.fn((_msg: any, cb: any) => cb?.(null))
      const mockDocument = {
        content: {
          broadcastMessage: jest.fn((message: any, callback: any, targetTileId?: string) => {
            // Only the targeted tile's broadcastMessage should be called
            mockBroadcast(message, callback)
          })
        }
      }

      manager.setDocumentProvider(() => mockDocument)
      manager.register("plugin-1", { message: "*" })

      manager.notifyMatchingMonitors({
        message: "test event",
        formatStr: "test event"
      })

      expect(mockDocument.content.broadcastMessage).toHaveBeenCalledTimes(1)
      const call = mockDocument.content.broadcastMessage.mock.calls[0]
      expect(call[0].action).toBe("notify")
      expect(call[0].resource).toBe("logMessageNotice")
      expect(call[0].values).toEqual({
        message: "test event", formatStr: "test event", replaceArgs: [], logMonitor: { id: 1, message: "*" }
      })
      expect(call[2]).toBe("plugin-1") // targetTileId
    })

    it("includes topic in logMessageNotice when present", () => {
      const mockDocument = {
        content: {
          broadcastMessage: jest.fn()
        }
      }

      manager.setDocumentProvider(() => mockDocument)
      manager.register("plugin-1", { topicPrefix: "game.", clientId: "watcher" })

      manager.notifyMatchingMonitors({
        message: "game start",
        formatStr: "game %@",
        topic: "game.lifecycle",
        replaceArgs: ["start"]
      })

      const call = mockDocument.content.broadcastMessage.mock.calls[0]
      expect(call[0].values.topic).toBe("game.lifecycle")
      expect(call[0].values.replaceArgs).toEqual(["start"])
      expect(call[0].values.logMonitor).toEqual({ id: 1, clientId: "watcher", topicPrefix: "game." })
    })

    it("does not notify non-matching monitors", () => {
      const mockDocument = {
        content: {
          broadcastMessage: jest.fn()
        }
      }

      manager.setDocumentProvider(() => mockDocument)
      manager.register("plugin-1", { topic: "specific" })

      manager.notifyMatchingMonitors({
        message: "test event",
        formatStr: "test event"
      })

      expect(mockDocument.content.broadcastMessage).not.toHaveBeenCalled()
    })

    it("does nothing when no document provider is set", () => {
      manager.register("plugin-1", { message: "*" })
      // Should not throw
      expect(() => {
        manager.notifyMatchingMonitors({ message: "test", formatStr: "test" })
      }).not.toThrow()
    })
  })
})
