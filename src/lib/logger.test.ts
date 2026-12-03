import mockXhr from "xhr-mock"
import { isProductionLogHost, Logger, LogMessage } from "./logger"
import { IDocumentModel } from "../models/document/document"
import { PartnerConfigId } from "../models/partner-settings/partner-environment"
import { partnerSettings } from "../models/partner-settings/partner-settings"

describe("isProductionLogHost", () => {
  it("routes the production hosts at the root path to production", () => {
    expect(isProductionLogHost("codap.concord.org", "/")).toBe(true)
    expect(isProductionLogHost("codap.concord.org", "")).toBe(true)
    expect(isProductionLogHost("codap.concord.org", "/some/spa/route")).toBe(true)
    expect(isProductionLogHost("codap2to3.concord.org", "/")).toBe(true)
    expect(isProductionLogHost("codap3.concord.org", "/")).toBe(true)
    expect(isProductionLogHost("CODAP.CONCORD.ORG", "/")).toBe(true)
  })

  it("excludes beta, staging, and branch deploy paths", () => {
    expect(isProductionLogHost("codap.concord.org", "/beta/")).toBe(false)
    expect(isProductionLogHost("codap.concord.org", "/beta/index.html")).toBe(false)
    expect(isProductionLogHost("codap2to3.concord.org", "/beta/")).toBe(false)
    expect(isProductionLogHost("codap3.concord.org", "/staging/")).toBe(false)
    expect(isProductionLogHost("codap3.concord.org", "/branch/main/")).toBe(false)
    expect(isProductionLogHost("codap3.concord.org", "/branch/feature-x/index.html")).toBe(false)
  })

  it("excludes non-production hosts", () => {
    expect(isProductionLogHost("localhost", "/")).toBe(false)
    expect(isProductionLogHost("127.0.0.1", "/")).toBe(false)
    expect(isProductionLogHost("learn.concord.org", "/")).toBe(false)
    expect(isProductionLogHost("staging.concord.org", "/")).toBe(false)
    expect(isProductionLogHost("", "/")).toBe(false)
  })
})

describe("Logger", () => {
  beforeEach(() => {
    mockXhr.setup()
    Logger.resetForTesting()
  })
  afterEach(() => {
    mockXhr.reset()
    mockXhr.teardown()
  })

  const mockDocument: IDocumentModel = { title: "Test Document" } as IDocumentModel

  it("should throw an error if instance is not initialized", () => {
    expect(() => Logger.Instance).toThrow()
  })

  it("queues log messages before initialization and sends them after", () => {
    const listener = jest.fn()
    Logger.registerLogListener(listener)

    Logger.log("pre-init-event", { key: "value" })

    // not yet initialized — listener should not have been called
    expect(listener).not.toHaveBeenCalled()

    Logger.initializeLogger(mockDocument)

    // pending message should have been flushed
    expect(listener).toHaveBeenCalledTimes(1)
    const logMessage: LogMessage = listener.mock.calls[0][0]
    expect(logMessage.event).toBe("pre-init-event")
  })

  it("should log when initialized", () => {
    Logger.initializeLogger(mockDocument)
    const logger = Logger.Instance
    const event = "test event"
    const documentTitle = "Test Document"
    const args = { key: "value" }
    const category = "general"

    const mockPostHandler = jest.fn((req, res) => {
      expect(mockPostHandler).toHaveBeenCalledTimes(1)
      return res.status(201)
    })
    mockXhr.use(mockPostHandler)

    const formatAndSendSpy = jest.spyOn(logger as any, "formatAndSend")

    const consoleDebugSpy = jest.spyOn(console, "debug").mockImplementation(() => null)
    const consoleGroupSpy = jest.spyOn(console, "group").mockImplementation(() => null)

    Logger.log(event, args)

    expect(formatAndSendSpy).toHaveBeenCalledWith(expect.any(Number), event, documentTitle, category, args,
      undefined)

    consoleGroupSpy.mockRestore()
    consoleDebugSpy.mockRestore()
    formatAndSendSpy.mockRestore()
  })

  describe("isInitialized", () => {
    it("returns false before initialization", () => {
      expect(Logger.isInitialized).toBe(false)
    })

    it("returns true after initialization", () => {
      Logger.initializeLogger(mockDocument)
      expect(Logger.isInitialized).toBe(true)
    })
  })

  describe("listener dispatch", () => {
    it("dispatches log messages to registered listeners", () => {
      Logger.initializeLogger(mockDocument)
      const listener = jest.fn()
      Logger.registerLogListener(listener)

      Logger.log("testEvent", { key: "value" })

      expect(listener).toHaveBeenCalledTimes(1)
      const logMessage: LogMessage = listener.mock.calls[0][0]
      expect(logMessage.event).toBe("testEvent")
      expect(logMessage.application).toBe("CODAPV3")
      expect(logMessage.session).toBeDefined()
    })

    it("passes an event's details to listeners, also for an event logged before initialization", () => {
      const listener = jest.fn()
      Logger.registerLogListener(listener)
      const details = { formatStr: "Moved %@", replaceArgs: ["x"], topic: "game.move" }
      Logger.log("Moved x", { 0: "x" }, "general", { details })
      Logger.initializeLogger(mockDocument)
      Logger.log("Plain event")

      expect(listener).toHaveBeenCalledTimes(2)
      expect(listener.mock.calls[0][1]).toEqual(details)
      expect(listener.mock.calls[1][1]).toBeUndefined()
    })

    it("dispatches to multiple listeners", () => {
      Logger.initializeLogger(mockDocument)
      const listener1 = jest.fn()
      const listener2 = jest.fn()
      Logger.registerLogListener(listener1)
      Logger.registerLogListener(listener2)

      Logger.log("testEvent")

      expect(listener1).toHaveBeenCalledTimes(1)
      expect(listener2).toHaveBeenCalledTimes(1)
    })

    it("continues dispatching when a listener throws", () => {
      Logger.initializeLogger(mockDocument)
      const badListener = jest.fn(() => { throw new Error("listener error") })
      const goodListener = jest.fn()
      Logger.registerLogListener(badListener)
      Logger.registerLogListener(goodListener)

      const consoleSpy = jest.spyOn(console, "error").mockImplementation(() => null)
      Logger.log("testEvent")
      consoleSpy.mockRestore()

      expect(badListener).toHaveBeenCalledTimes(1)
      expect(goodListener).toHaveBeenCalledTimes(1)
    })

    it("queues listeners registered before initialization", () => {
      const listener = jest.fn()
      Logger.registerLogListener(listener)

      // not yet initialized — listener should not have been called
      expect(listener).not.toHaveBeenCalled()

      Logger.initializeLogger(mockDocument)
      Logger.log("testEvent")

      expect(listener).toHaveBeenCalledTimes(1)
    })
  })

  describe("run_remote_endpoint", () => {
    it("includes run_remote_endpoint when set", () => {
      Logger.initializeLogger(mockDocument)
      Logger.setRunRemoteEndpoint("https://example.com/endpoint")
      const listener = jest.fn()
      Logger.registerLogListener(listener)

      Logger.log("testEvent")

      const logMessage: LogMessage = listener.mock.calls[0][0]
      expect(logMessage.run_remote_endpoint).toBe("https://example.com/endpoint")
    })

    it("queues run_remote_endpoint set before initialization", () => {
      Logger.setRunRemoteEndpoint("https://example.com/pending")
      Logger.initializeLogger(mockDocument)
      const listener = jest.fn()
      Logger.registerLogListener(listener)

      Logger.log("testEvent")

      const logMessage: LogMessage = listener.mock.calls[0][0]
      expect(logMessage.run_remote_endpoint).toBe("https://example.com/pending")
    })

    it("omits run_remote_endpoint when not set", () => {
      Logger.initializeLogger(mockDocument)
      const listener = jest.fn()
      Logger.registerLogListener(listener)

      Logger.log("testEvent")

      const logMessage: LogMessage = listener.mock.calls[0][0]
      expect(logMessage.run_remote_endpoint).toBeUndefined()
    })
  })

  describe("partnerConfigId", () => {
    afterEach(() => {
      partnerSettings.setSettings({})
    })

    it("records the applied partner config's id beside the event's own arguments", () => {
      const id = "QrXXPTPCttyaWzII6app" as PartnerConfigId
      partnerSettings.applyConfig(id, { partnerName: "Example" })
      Logger.initializeLogger(mockDocument)
      const listener = jest.fn()
      Logger.registerLogListener(listener)

      Logger.log("testEvent", { a: 1 })

      const logMessage: LogMessage = listener.mock.calls[0][0]
      expect(logMessage.partnerConfigId).toBe(id)
      expect(logMessage.parameters).toEqual({ a: 1 })
      expect(logMessage.event_value).toBe(JSON.stringify({ a: 1 }))
    })

    it("omits partnerConfigId when no partner config was applied", () => {
      Logger.initializeLogger(mockDocument)
      const listener = jest.fn()
      Logger.registerLogListener(listener)

      Logger.log("testEvent")

      const logMessage: LogMessage = listener.mock.calls[0][0]
      expect("partnerConfigId" in logMessage).toBe(false)
    })
  })

  describe("runKey session", () => {
    it("uses runKey as session when URL param is present", () => {
      const urlParamsModule = require("../utilities/url-params")
      const originalParams = urlParamsModule.urlParams
      urlParamsModule.urlParams = { ...originalParams, runKey: "my-run-key-123" }

      Logger.initializeLogger(mockDocument)
      const listener = jest.fn()
      Logger.registerLogListener(listener)

      Logger.log("testEvent")

      const logMessage: LogMessage = listener.mock.calls[0][0]
      expect(logMessage.session).toBe("my-run-key-123")

      urlParamsModule.urlParams = originalParams
    })

    it("uses generated session when runKey is absent", () => {
      Logger.initializeLogger(mockDocument)
      const listener = jest.fn()
      Logger.registerLogListener(listener)

      Logger.log("testEvent")

      const logMessage: LogMessage = listener.mock.calls[0][0]
      expect(logMessage.session).toBeDefined()
      expect(logMessage.session).not.toBe("")
    })
  })

  describe("Google Analytics", () => {
    const originalIsLoggingEnabled = Logger.isLoggingEnabled
    let gtag: jest.Mock

    beforeEach(() => {
      // enable sending so that the Logger calls the window's gtag (mocked below)
      Logger.isLoggingEnabled = true
      gtag = jest.fn()
      // the Logger checks `gtag instanceof Function`, which a jest mock fails in this environment
      ;(window as any).gtag = (...args: unknown[]) => gtag(...args)
      mockXhr.post(/.*/, { status: 201 })
    })
    afterEach(() => {
      Logger.isLoggingEnabled = originalIsLoggingEnabled
      delete (window as any).gtag
    })

    it("sends events to Google Analytics by default", () => {
      Logger.initializeLogger(mockDocument)
      Logger.log("testEvent")
      expect(gtag).toHaveBeenCalledTimes(1)
    })

    it("sends the args named in analyticsArgs as top-level parameters and drops the rest", () => {
      Logger.initializeLogger(mockDocument)
      Logger.log("testEvent", { bannerId: "banner-1", url: "https://example.com", other: "x" }, "banner",
        { analyticsArgs: ["bannerId", "url"] })
      expect(gtag).toHaveBeenCalledWith("event", "testEvent", {
        eventCategory: "banner",
        eventAction: "testEvent",
        eventLabel: "CODAPV3",
        bannerId: "banner-1",
        url: "https://example.com"
      })
    })

    it("sends no args to Google Analytics by default, but still sends them to listeners", () => {
      Logger.initializeLogger(mockDocument)
      const listener = jest.fn()
      Logger.registerLogListener(listener)

      Logger.log("WebView initialized", { url: "https://example.com/student-doc" }, "plugin")

      expect(gtag).toHaveBeenCalledWith("event", "WebView initialized",
        { eventCategory: "plugin", eventAction: "WebView initialized", eventLabel: "CODAPV3" })
      expect(listener.mock.calls[0][0].parameters).toEqual({ url: "https://example.com/student-doc" })
    })

    it("respects analyticsArgs for events queued before initialization", () => {
      Logger.log("testEvent", { bannerId: "banner-1" }, "banner", { analyticsArgs: ["bannerId"] })
      Logger.initializeLogger(mockDocument)
      expect(gtag.mock.calls[0][2]).toHaveProperty("bannerId", "banner-1")
    })

    it("doesn't send excluded events to Google Analytics, but still sends them to listeners", () => {
      Logger.initializeLogger(mockDocument)
      const listener = jest.fn()
      Logger.registerLogListener(listener)

      Logger.log("testEvent", undefined, "general", { excludeAnalytics: true })

      expect(gtag).not.toHaveBeenCalled()
      expect(listener).toHaveBeenCalledTimes(1)
    })

    it("respects the option for events queued before initialization", () => {
      Logger.log("testEvent", undefined, "general", { excludeAnalytics: true })
      Logger.initializeLogger(mockDocument)
      expect(gtag).not.toHaveBeenCalled()
    })
  })
})
