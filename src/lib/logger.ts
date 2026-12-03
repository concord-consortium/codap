import { nanoid } from "nanoid"
import { debugLog, DEBUG_LOGGER } from "./debug"
import { IDocumentModel } from "../models/document/document"
import { partnerSettings } from "../models/partner-settings/partner-settings"
import { urlParams } from "../utilities/url-params"
import { AnalyticsCategory, mockGA } from "./analytics"
import { LoggableValue } from "./log-message"

// Set to true (temporarily) to debug logging to server specifically.
// Otherwise, we assume that console.logs are sufficient.
const DEBUG_LOG_TO_SERVER = !DEBUG_LOGGER

type LoggerEnvironment = "dev" | "production"

const logManagerUrl: Record<LoggerEnvironment, string> = {
  dev: "https://logger.concordqa.org/logs",
  production: "https://logger.concord.org/logs"
}

const kProductionHostNames = ["codap.concord.org", "codap2to3.concord.org", "codap3.concord.org"]
const kNonProductionPathSegments = ["beta", "staging", "branch"]

// Hostname allowlist + path blacklist that route log traffic to the production
// log server. Real user traffic on these hosts is durable; everything else
// (branch deploys, beta/staging channels, localhost) goes to the dev server.
export function isProductionLogHost(hostname: string, pathname: string): boolean {
  const host = hostname.toLowerCase()
  if (!kProductionHostNames.includes(host)) return false
  const firstSegment = pathname.split("/").filter(Boolean)[0]
  return !kNonProductionPathSegments.includes(firstSegment)
}

export interface LogMessage {
  // these top-level properties are treated specially by the log-ingester:
  // https://github.com/concord-consortium/log-ingester/blob/a8b16fdb02f4cef1f06965a55c5ec6c1f5d3ae1b/canonicalize.js#L3
  application: string
  activity?: string
  event: string
  event_value?: string
  run_remote_endpoint?: string
  session: string
  time: number
  // the event's own arguments, which the log ingester keeps in a column of their own
  parameters?: Record<string, unknown>

  // the log ingester packages the remaining properties into `extras`

  // the id of the partner config applied at startup; absent when none was
  partnerConfigId?: string
}

export interface ILogOptions {
  // don't send the event to Google Analytics (e.g. events about GA itself)
  excludeAnalytics?: boolean
  // names of the args to send to Google Analytics; by default none are sent, because
  // args such as user-entered URLs or document names can identify a student
  analyticsArgs?: string[]
  // what log listeners receive besides the event itself; see ILogEventDetails
  details?: ILogEventDetails
}

// the event's format string, the values that filled its placeholders, and a plugin's topic for it,
// which only log listeners receive
export interface ILogEventDetails {
  formatStr?: string
  replaceArgs?: LoggableValue[]
  topic?: string
}

// List of log messages that were generated before a Logger is initialized
// will be sent when possible.
interface PendingMessage {
  time: number
  event: string
  documentTitle: string
  category: AnalyticsCategory
  event_value?: string
  parameters?: Record<string, unknown>
  options?: ILogOptions
}

type GAEventArgs = Record<string, Maybe<string | number | boolean>>
// GA4 only reports top-level event parameters (gtag stringifies nested objects),
// so the selected args are spread into the payload alongside the fixed fields.
interface IGAData extends GAEventArgs {
  readonly eventCategory: AnalyticsCategory
  readonly eventAction: string
  readonly eventLabel: string
}

function extractGAEventArgs(args?: Record<string, unknown>, argNames?: string[]): Maybe<GAEventArgs> {
  if (!args || !argNames) return undefined
  const gaEventArgs: GAEventArgs = {}
  for (const argName of argNames) {
    if (argName in args) {
      const value = args[argName]
      if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
        gaEventArgs[argName] = value
      }
    }
  }
  return Object.keys(gaEventArgs).length > 0 ? gaEventArgs : undefined
}

interface IAnalyticsService {
  gtag?: (type: "event", event: string, data: IGAData) => void
}

type ILogListener = (logMessage: LogMessage, details?: ILogEventDetails) => void

export class Logger {
  public static isLoggingEnabled =
    typeof window !== "undefined" && window.location.hostname.toLowerCase().endsWith(".concord.org")
    || DEBUG_LOGGER
  private static _instance: Logger
  private static pendingMessages: PendingMessage[] = []
  private static pendingListeners: ILogListener[] = []

  public static initializeLogger(document: IDocumentModel) {
    debugLog(DEBUG_LOGGER, "Logger#initializeLogger called.")
    this._instance = new Logger(document)
    if (this.pendingRunRemoteEndpoint) {
      this._instance.runRemoteEndpoint = this.pendingRunRemoteEndpoint
      this.pendingRunRemoteEndpoint = undefined
    }
    this.flushPendingListeners()
    this.sendPendingMessages()
  }

  public static updateDocument(document: IDocumentModel) {
    if (this._instance) {
      this._instance.document = document
    } else {
      console.error("Logger instance is not initialized.")
    }
  }

  public static log(event: string, args?: Record<string, unknown>, category: AnalyticsCategory = "general",
                    options?: ILogOptions) {
    const time = Date.now() // eventually we will want server skew (or to add this via FB directly)
    if (this._instance) {
      const documentTitle = this._instance.document.title
      this._instance.formatAndSend(time, event, documentTitle, category, args, options)
    } else {
      debugLog(DEBUG_LOGGER, "Queueing log message for later delivery", event)
      const event_value = args ? JSON.stringify(args) : undefined
      this.pendingMessages.push({ time, event, documentTitle: "", category, event_value, parameters: args, options })
    }
  }

  private static sendPendingMessages() {
    if (!this._instance) return
    const documentTitle = this._instance.document.title
    for (const message of this.pendingMessages) {
      this._instance.formatAndSend(message.time, message.event, documentTitle || message.documentTitle,
                                    message.category, message.parameters, message.options)
    }
    this.pendingMessages = []
  }

  public static get isInitialized() {
    return !!this._instance
  }

  public static get Instance() {
    if (this._instance) {
      return this._instance
    }
    throw new Error("Logger not initialized yet.")
  }

  /**
   * Reset Logger state for testing. NOT for production use.
   */
  public static resetForTesting() {
    this._instance = undefined as unknown as Logger
    this.pendingMessages = []
    this.pendingListeners = []
    this.pendingRunRemoteEndpoint = undefined
  }

  public static registerLogListener(listener: ILogListener) {
    if (this._instance) {
      this._instance.logListeners.push(listener)
    } else {
      this.pendingListeners.push(listener)
    }
  }

  private static pendingRunRemoteEndpoint?: string

  public static setRunRemoteEndpoint(endpoint: string) {
    if (this._instance) {
      this._instance.runRemoteEndpoint = endpoint
    } else {
      this.pendingRunRemoteEndpoint = endpoint
    }
  }

  private static flushPendingListeners() {
    if (!this._instance) return
    for (const listener of this.pendingListeners) {
      this._instance.logListeners.push(listener)
    }
    this.pendingListeners = []
  }

  private document: IDocumentModel
  private session: string
  private runRemoteEndpoint?: string
  private logListeners: ILogListener[] = []

  private constructor(document: IDocumentModel) {
    this.document = document
    this.session = urlParams.runKey || nanoid()
  }

  private formatAndSend(
    time: number, event: string, documentTitle: string,
    category: AnalyticsCategory = "general", args?: Record<string, unknown>, options?: ILogOptions
  ) {
    const event_value = JSON.stringify(args)
    const logMessage = this.createLogMessage(time, event, documentTitle, event_value, args)
    debugLog(DEBUG_LOGGER, "logMessage:", logMessage)
    sendToLoggingService(logMessage)
    if (!options?.excludeAnalytics) {
      sendToAnalyticsService(event, category, extractGAEventArgs(args, options?.analyticsArgs))
    }
    this.logListeners.forEach(listener => {
      try {
        listener(logMessage, options?.details)
      } catch (e) {
        console.error("Logger listener threw an error:", e)
      }
    })
  }

  private createLogMessage(
    time: number,
    event: string,
    documentTitle: string,
    event_value?: string,
    parameters?: Record<string, unknown>,
  ): LogMessage {
    const logMessage: LogMessage = {
      application: "CODAPV3",
      activity: documentTitle,
      session: this.session,
      time,
      event,
      event_value,
      parameters,
    }

    if (this.runRemoteEndpoint) {
      logMessage.run_remote_endpoint = this.runRemoteEndpoint
    }

    const partnerConfigId = partnerSettings.configId
    if (partnerConfigId) {
      logMessage.partnerConfigId = partnerConfigId
    }

    return logMessage
  }
}

function sendToLoggingService(data: LogMessage) {
  const isProduction = typeof window !== "undefined" &&
    isProductionLogHost(window.location.hostname, window.location.pathname)
  const url = logManagerUrl[isProduction ? "production" : "dev"]

  // Trace before the early-exit so DEBUG_LOGGER can see the destination URL.
  // DEBUG_LOGGER on => DEBUG_LOG_TO_SERVER off => we return below without sending.
  debugLog(DEBUG_LOGGER, "Logger#sendToLoggingService sending", data, "to", url)

  if (!Logger.isLoggingEnabled || !DEBUG_LOG_TO_SERVER) return

  const request = new XMLHttpRequest()

  // request.upload.addEventListener("load", () => user.setIsLoggingConnected(true))
  // request.upload.addEventListener("error", () => user.setIsLoggingConnected(false))
  // request.upload.addEventListener("abort", () => user.setIsLoggingConnected(false))

  request.open("POST", url, true)
  request.setRequestHeader("Content-Type", "application/json; charset=UTF-8")
  request.send(JSON.stringify(data))
}

function sendToAnalyticsService(eventAction: string, eventCategory: AnalyticsCategory, eventArgs?: GAEventArgs) {
  const windowWithPossibleGa = (window as IAnalyticsService)

  const payload: IGAData = {
    ...eventArgs,
    eventCategory,
    eventAction,
    eventLabel: "CODAPV3"
  }

  try {
    let gtagFunction
    if (Logger.isLoggingEnabled && DEBUG_LOG_TO_SERVER && windowWithPossibleGa.gtag instanceof Function) {
      gtagFunction = windowWithPossibleGa.gtag
    } else if (DEBUG_LOGGER && mockGA.gtag instanceof Function) {
      gtagFunction = mockGA.gtag
    } else {
      return
    }

    gtagFunction("event", eventAction, payload)
  } catch (e) {
    console.error("Unable to send Google Analytics:", e)
  }
}
