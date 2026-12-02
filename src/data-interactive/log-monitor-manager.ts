import { LoggableValue } from "../lib/log-message"
import { Logger } from "../lib/logger"
import { appState } from "../models/app-state"
import { DILogMonitorValues } from "./data-interactive-data-set-types"

interface DocumentBroadcaster {
  content?: {
    broadcastMessage: (message: Record<string, unknown>, callback: () => void, targetTileId?: string) => void
  }
}

export interface LogMonitorFilter {
  topic?: string
  topicPrefix?: string
  formatStr?: string
  formatPrefix?: string
  message?: string  // exact match or "*" for all
}
export const kLogMonitorFilterKeys = ["topic", "topicPrefix", "formatStr", "formatPrefix", "message"] as const

// the monitor as register replies with it and each notice reports it
export type LogMonitorValues = DILogMonitorValues

export interface LogMonitor {
  // the tile id of the plugin that registered the monitor, or kHostPageId; notices go to it
  ownerId: string
  values: LogMonitorValues
}

export interface LogEventInfo {
  message: string
  formatStr: string
  topic?: string
  replaceArgs?: LoggableValue[]
}

// whether the values give at least one filter; as in V2, empty text counts as none
// (data_interactive_phone_handler.js:2240)
export function hasLogMonitorFilter(values: LogMonitorFilter) {
  return kLogMonitorFilterKeys.some(key => !!values[key])
}

const isText = (value: unknown): value is string => typeof value === "string" && value !== ""

// A monitor matches when any one of its filters matches, as in V2 (notification_manager.js:256-267).
// A prefix matches only text, so a plugin's stray value can't throw here.
function matchesFilter(filter: LogMonitorFilter, event: LogEventInfo): boolean {
  const { topic, topicPrefix, formatStr, formatPrefix, message } = filter
  return (!!topic && event.topic === topic) ||
    (isText(topicPrefix) && isText(event.topic) && event.topic.startsWith(topicPrefix)) ||
    (!!formatStr && event.formatStr === formatStr) ||
    (isText(formatPrefix) && isText(event.formatStr) && event.formatStr.startsWith(formatPrefix)) ||
    (!!message && (message === "*" || event.message === message))
}

export class LogMonitorManager {
  private monitors: LogMonitor[] = []
  private nextId = 1
  private documentProvider?: () => DocumentBroadcaster | undefined

  setDocumentProvider(provider: () => DocumentBroadcaster | undefined) {
    this.documentProvider = provider
  }

  notifyMatchingMonitors(event: LogEventInfo) {
    const matches = this.evaluateLogEvent(event)
    if (matches.length === 0) return

    const document = this.documentProvider?.()
    if (!document?.content?.broadcastMessage) return

    for (const monitor of matches) {
      const notice = {
        action: "notify",
        resource: "logMessageNotice",
        values: {
          message: event.message,
          formatStr: event.formatStr,
          ...(event.topic != null ? { topic: event.topic } : {}),
          replaceArgs: event.replaceArgs ?? [],
          logMonitor: monitor.values
        }
      }
      document.content.broadcastMessage(notice, () => null, monitor.ownerId)
    }
  }

  register(ownerId: string, values: LogMonitorFilter & { clientId?: unknown }): LogMonitor {
    const monitorValues: LogMonitorValues = { id: this.nextId++ }
    if (values.clientId != null) monitorValues.clientId = values.clientId
    kLogMonitorFilterKeys.forEach(key => {
      if (values[key] != null) monitorValues[key] = values[key]
    })
    const monitor: LogMonitor = { ownerId, values: monitorValues }
    this.monitors.push(monitor)
    return monitor
  }

  // Removes the monitors with the given id and/or clientId; given both, a monitor must match both. As in V2
  // (data_interactive_phone_handler.js:2280-2289), empty values count as not given, and this applies to every
  // plugin's monitors.
  unregister({ id, clientId }: { id?: unknown, clientId?: unknown }) {
    if (!id && !clientId) return
    this.monitors = this.monitors.filter(({ values }) => {
      if (id && id !== values.id) return true
      return !!clientId && clientId !== values.clientId
    })
  }

  // Removes the monitors a plugin registered, when it is closed, as V2 did
  // (data_interactive_phone_handler.js:149-154), or reloads
  unregisterOwner(ownerId: string) {
    this.monitors = this.monitors.filter(m => m.ownerId !== ownerId)
  }

  unregisterAll() {
    this.monitors = []
  }

  evaluateLogEvent(event: LogEventInfo): LogMonitor[] {
    return this.monitors.filter(m => matchesFilter(m.values, event))
  }
}

export const logMonitorManager = new LogMonitorManager()
logMonitorManager.setDocumentProvider(() => appState.document)

// The one path by which logged events reach log monitors; see "One Notification Path" in docs/logging-architecture.md
Logger.registerLogListener((logMessage, details) => {
  const eventInfo: LogEventInfo = {
    message: logMessage.event,
    formatStr: details?.formatStr ?? logMessage.event,
    topic: details?.topic,
    replaceArgs: details?.replaceArgs
  }
  logMonitorManager.notifyMatchingMonitors(eventInfo)
})
