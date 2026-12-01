import { kHostPageId } from "../../lib/embedded-mode/embedded-mode-registry"
import { registerDIHandler } from "../data-interactive-handler"
import { DIHandler, DIResources, DIValues } from "../data-interactive-types"
import { hasLogMonitorFilter, logMonitorManager, LogMonitorFilter } from "../log-monitor-manager"
import { errorResult, valuesRequiredResult } from "./di-results"

export const diLogMessageMonitorHandler: DIHandler = {
  register(resources: DIResources, values?: DIValues) {
    // a monitor registered by the host page, which has no frame, sends its notices to the host page
    const ownerId = resources.interactiveFrame?.id ?? kHostPageId
    if (!values) {
      return valuesRequiredResult
    }
    const monitorValues = values as LogMonitorFilter & { clientId?: unknown }
    if (!hasLogMonitorFilter(monitorValues)) {
      return errorResult(
        "At least one of the following values must be passed: topic, topicPrefix, formatStr, formatPrefix or message.")
    }
    const monitor = logMonitorManager.register(ownerId, monitorValues)
    // as in V2, the monitor goes next to success rather than in values (data_interactive_phone_handler.js:2265-2268)
    return { success: true, logMonitor: monitor.values }
  },

  unregister(resources: DIResources, values?: DIValues) {
    const { id, clientId } = (values ?? {}) as { id?: unknown, clientId?: unknown }
    // as in V2, empty values count as not given (data_interactive_phone_handler.js:2272)
    if (!id && !clientId) {
      return errorResult("id or clientId required")
    }
    logMonitorManager.unregister({ id, clientId })
    // as in V2, the reply is success whether or not a monitor matched (data_interactive_phone_handler.js:2291-2293)
    return { success: true }
  }
}

registerDIHandler("logMessageMonitor", diLogMessageMonitorHandler)
