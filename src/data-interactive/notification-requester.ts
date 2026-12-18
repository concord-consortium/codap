import { kHostPageId } from "../lib/embedded-mode/embedded-mode-registry"
import { DataContextChangeOperation } from "../models/data/data-set-notifications"

// Tracks the plugin tile, or the host page (kHostPageId), whose request is currently being handled, so
// that data context change notices caused by a plugin's own request aren't sent back to that plugin (as
// in V2, where notification_manager.js skips changes whose requester is the receiving plugin). Some
// changes are sent to the requester too: dependentCases always, and those a handler names with
// withNoticesToRequester (see isSentToRequester).
//
// Only notices broadcast synchronously while the handler runs are attributed to the requester.
// Changes made after a handler awaits, from the UI, or by later reactions (e.g. formula
// recalculation) are sent to every plugin.

let requesterTileId: string | undefined
let operationsToRequester: ReadonlySet<string> = new Set()

export function getNotificationRequesterTileId() {
  return requesterTileId
}

// The plugin tile to withhold the current request's data context changes from, if any. As in V2, where the
// embedded server's requests carried no requester id (main.js:108-128), the host page is sent all of them.
export function getNoticeRequesterTileId() {
  return requesterTileId === kHostPageId ? undefined : requesterTileId
}

export function withNotificationRequester<T>(tileId: string | undefined, fn: () => T): T {
  const prevTileId = requesterTileId
  const prevOperations = operationsToRequester
  requesterTileId = tileId
  operationsToRequester = new Set()
  try {
    return fn()
  } finally {
    requesterTileId = prevTileId
    operationsToRequester = prevOperations
  }
}

// Sends the requester the data context changes with these operations made while fn runs. This is a
// compatibility layer, not a design: V2 recorded no requester for some requests' changes, so it sent them to
// the requesting plugin too, and plugins rely on that. Choosy, for instance, redraws its show/hide toggles
// when it's told about the change it asked for. The plugin API docs describe this behavior as provisional.
export function withNoticesToRequester<T>(operations: DataContextChangeOperation[], fn: () => T): T {
  const prevOperations = operationsToRequester
  operationsToRequester = new Set([...prevOperations, ...operations])
  try {
    return fn()
  } finally {
    operationsToRequester = prevOperations
  }
}

// Whether a data context change with this operation is sent to the plugin that requested it. As in V2,
// dependentCases always is: it reports values the plugin didn't send, such as those its rerandomize
// request drew (data_context.js:2376-2378).
export function isSentToRequester(operation?: string) {
  return operation === "dependentCases" || (!!operation && operationsToRequester.has(operation))
}
