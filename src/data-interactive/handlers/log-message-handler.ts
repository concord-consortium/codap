import { LoggableObject, LoggableValue, logMessageWithReplacement } from "../../lib/log-message"
import { appState } from "../../models/app-state"
import { registerDIHandler } from "../data-interactive-handler"
import { DIHandler, DILogMessage, DIResources, DIValues } from "../data-interactive-types"
import { valuesRequiredResult } from "./di-results"

export const diLogMessageHandler: DIHandler = {
  notify(resources: DIResources, values?: DIValues) {
    // a message from the host page, which has no frame, is logged through the document
    const model = resources.interactiveFrame?.content ?? appState.document
    if (values) {
      const { formatStr, replaceArgs, topic } = values as DILogMessage
      const message = formatStr ?? ""
      const argsArray = replaceArgs != null
        ? Array.isArray(replaceArgs) ? replaceArgs : [replaceArgs]
        : undefined
      const args: LoggableObject = {}
      argsArray?.forEach((value: LoggableValue, index: number) => {
        args[index.toString()] = value
      })
      // The log reaches Logger.log, whose listener notifies log monitors once, with the format string,
      // its values and the topic (log-monitor-manager.ts), as V2's logUserWithTopic did (debug.js:264-282).
      // The change records nothing, and noDirty leaves the redo list alone, as V2's retainUndo did, so the
      // document is dirtied directly, as V2 did (data_interactive_phone_handler.js:2231).
      const logMessage = { ...logMessageWithReplacement(message, args), replaceArgs: argsArray ?? [], topic }
      model.applyModelChange(() => {},
        { noDirty: true, log: logMessage }
      )
      appState.dirtyDocument()

      return { success: true }
    } else {
      return valuesRequiredResult
    }
  }
}

registerDIHandler("logMessage", diLogMessageHandler)
