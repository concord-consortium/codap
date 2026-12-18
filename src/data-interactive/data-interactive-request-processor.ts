import { CloudFileManager } from "@concord-consortium/cloud-file-manager"
import { reaction } from "mobx"
import { RequestPair, RequestQueue } from "../components/web-view/request-queue"
import { DEBUG_NO_COALESCE, DEBUG_PLUGINS, debugLog } from "../lib/debug"
import { ITileModel } from "../models/tiles/tile-model"
import { uiState } from "../models/ui-state"
import { t } from "../utilities/translation/translate"
import { isV2CaseTableComponent } from "./data-interactive-component-types"
import { getDIHandler } from "./data-interactive-handler"
import {
  DIAction, DIHandlerFnResult, DIRequest, DIRequestCallback, DIRequestResponse, DIResources, DIResourceSelector
} from "./data-interactive-types"
import { IDefaultDataContextLink } from "./default-data-context-link"
import { createItemsInSegments } from "./handlers/item-handler"
import { collectionNotFoundResult, errorResult } from "./handlers/di-results"
import { withNoticeBatch } from "./notification-batch"
import { withNotificationRequester } from "./notification-requester"
import { RequestWorkUnit, takeNextWorkUnit, workUnitSize } from "./request-coalescer"
import { parseResourceSelector, resolveResources } from "./resource-parser"

import "./register-handlers"

export interface ProcessActionOptions {
  tile?: ITileModel
  cfm?: CloudFileManager
  // who made the request when it comes from no tile, e.g. the host page (kHostPageId)
  requesterId?: string
  // the host page's default data context, for requests from no tile
  hostPageDataContextLink?: IDefaultDataContextLink
}

/**
 * Process a single data-interactive action and return the result.
 * This is the core logic shared between plugin tiles and the embedded server.
 */
export async function processAction(
  action: DIAction,
  options: ProcessActionOptions = {}
): Promise<DIHandlerFnResult> {
  const { tile, cfm, requesterId, hostPageDataContextLink } = options

  if (!action) return errorResult(t("V3.DI.Error.noAction"))

  const { action: _action, values } = action

  // V2 compatibility: Request is for creating a caseTable with name but no dataContext
  if (_action === "create" && isV2CaseTableComponent(values) && !values.dataContext && values.name) {
    values.dataContext = values.name
  }

  const resourceSelector = parseResourceSelector(action.resource)
  const resources = resolveResources(resourceSelector, action.action, tile, cfm, hostPageDataContextLink)
  const type = resourceSelector.type ?? ""
  if (isUnresolvedNumericCollection(resourceSelector, resources)) return collectionNotFoundResult
  const a = action.action
  const func = getDIHandler(type)?.[a]
  if (!func) return errorResult(t("V3.DI.Error.unsupportedAction", { vars: [a, type] }))

  // batches the notices of the changes the handler makes before it first waits (see notification-batch.ts)
  const actionResult = await withNotificationRequester(tile?.id ?? requesterId,
                                                       () => withNoticeBatch(() => func(resources, action.values)))
  return actionResult ?? errorResult(t("V3.DI.Error.undefinedResponse"))
}

// A numeric collection segment that matches no collection fails the request, as in V2, which couldn't resolve
// it (data_interactive_phone_handler.js:302-306, 372-375). V2 ignored a name that matched none, and so does
// CODAP. Collection requests handle their own segment: get, update and delete report a missing collection;
// create ignores the segment, as in V2.
function isUnresolvedNumericCollection(resourceSelector: DIResourceSelector, resources: DIResources) {
  const { collection, type } = resourceSelector
  return !!collection && !isNaN(Number(collection)) && !!resources.dataContext && !resources.collection &&
    type !== "collection"
}

/**
 * Process a data-interactive request (which may be a single action or an array of actions).
 */
export async function processRequest(
  request: DIRequest,
  options: ProcessActionOptions = {}
): Promise<DIRequestResponse> {
  if (Array.isArray(request)) {
    // As in V2 (data_interactive_phone_handler.js:454-478, 497-502), an action that throws gets an error
    // in its place in the reply, and the actions after it still run.
    const results: DIHandlerFnResult[] = []
    for (const action of request) {
      try {
        results.push(await processAction(action, options))
      } catch (error) {
        console.warn("exception processing request", error)
        results.push(errorResult(t("V3.DI.Error.exceptionProcessingRequest")))
      }
    }
    return results
  } else {
    return processAction(request, options)
  }
}

/**
 * Check if an action may have modified table data.
 */
function mayHaveModifiedTable(action: DIAction, result: DIHandlerFnResult): boolean {
  // a malformed action (null, or without a string resource) changed nothing; its result is already an error
  if (!result || typeof action?.resource !== "string") return false
  const resourceSelector = parseResourceSelector(action.resource)
  const type = resourceSelector.type ?? ""
  const a = action.action
  return ["create", "delete", "notify"].includes(a) &&
    !["component", "global", "interactiveFrame"].includes(type)
}

// The batch size — the number of create-item requests merged into one batched model change —
// adapts to the backlog and to how long requests have been waiting. Each drain tick takes up
// to 1/kCoalesceBacklogDivisor of the queued requests, with a floor of
// kMinCoalescedCreateRequests. Since the drain processes one batch per macrotask, small
// batches preserve the visible sense of streaming (points/rows appear in chunks), while a
// large backlog grows the batch so processing keeps up with the stream. Machine speed is
// adapted to implicitly: on a slower machine each tick takes longer, more requests accumulate
// between ticks, and the batch grows accordingly. In addition, as the head request's queue
// wait approaches kCoalesceMaxQueueWaitMs, the batch ramps up to the entire backlog — timely
// acknowledgment (plugin request timers are conventionally ~2s) outranks streaming
// granularity. Because a flood's tail requests have been waiting since the flood began, this
// also accelerates the drain's tail rather than dribbling it out at the minimum batch size.
const kMinCoalescedCreateRequests = 5
const kCoalesceBacklogDivisor = 10
const kCoalesceMaxQueueWaitMs = 1000

export interface SetupRequestProcessorOptions extends ProcessActionOptions {
  /** Name for the reaction (for debugging) */
  name?: string
  /** Callback when processing starts */
  onProcessingStart?: () => void
  /** Callback when a request is processed */
  onRequestProcessed?: (request: DIRequest, result: DIRequestResponse) => void
}

/**
 * Set up a reaction to process requests from a queue.
 *
 * The drain is deferred by a macrotask (setTimeout 0) rather than performed inline by the
 * reaction. Plugin requests arrive one per postMessage event, so an inline drain would always
 * see a single request; deferring lets already-delivered message events accumulate in the
 * queue, where consecutive single-item create requests can then be coalesced into one batched
 * model change — one round of tile reactivity per batch instead of per item (CODAP-1408).
 *
 * Returns a disposer function to clean up the reaction (and any pending drain).
 */
export function setupRequestQueueProcessor(
  requestQueue: RequestQueue,
  options: SetupRequestProcessorOptions = {}
): () => void {
  const {
    name = "DataInteractive request processor",
    onProcessingStart,
    onRequestProcessed,
    ...processOptions
  } = options

  // only the requests of the plugin managing the data set being edited wait for the edit to end
  const isHeld = () => uiState.isEditingBlockingRequestsFrom(processOptions.tile?.id)

  let drainTimer: ReturnType<typeof setTimeout> | undefined
  let isDraining = false
  let disposed = false

  // Deliver a response to a plugin, guarding against a throwing callback so that one
  // misbehaving consumer can't prevent later responses from being delivered.
  function respond(callback: DIRequestCallback, result: DIRequestResponse) {
    try {
      callback(result)
    } catch (error) {
      console.warn(`${name} exception in response callback`, error)
    }
  }

  // Process a single request just as the pre-coalescing implementation did,
  // returning whether the request may have modified table data.
  async function processSingleRequest({ request, callback }: RequestPair): Promise<boolean> {
    debugLog(DEBUG_PLUGINS, `${name} processing:`, request)

    onProcessingStart?.()

    // A throwing handler shouldn't leave the request without a response (the plugin would
    // wait out its request timer) or interrupt the drain — respond with an error instead.
    let result: DIRequestResponse
    try {
      result = await processRequest(request, processOptions)
    } catch (error) {
      console.warn(`${name} exception processing request`, error)
      result = errorResult(t("V3.DI.Error.exceptionProcessingRequest"))
    }

    // Check if any action may have modified table data
    let tableModified = false
    if (Array.isArray(request) && Array.isArray(result)) {
      for (let i = 0; i < request.length; i++) {
        if (mayHaveModifiedTable(request[i], result[i])) {
          tableModified = true
          break
        }
      }
    } else if (!Array.isArray(request) && !Array.isArray(result)) {
      if (mayHaveModifiedTable(request, result)) {
        tableModified = true
      }
    }

    debugLog(DEBUG_PLUGINS, `${name} responding with`, result)
    respond(callback, result)

    onRequestProcessed?.(request, result)

    return tableModified
  }

  // Execute a coalesced run of create-item requests as one batched model change, responding
  // to each member with its own per-segment result.
  async function processCoalescedRun(unit: Extract<RequestWorkUnit<RequestPair>, { type: "coalesced" }>) {
    const { resource, members, segments } = unit

    const resourceSelector = parseResourceSelector(resource)
    const resources = resolveResources(
      resourceSelector, "create", processOptions.tile, processOptions.cfm, processOptions.hostPageDataContextLink)
    const { dataContext } = resources

    // When the dataContext can't be resolved, or a numeric collection segment matches none, the batched
    // create never runs and nothing is mutated, so it's safe to process the members individually for exact
    // per-request semantics (each gets its own error).
    if (!dataContext || isUnresolvedNumericCollection(resourceSelector, resources)) {
      let tableModified = false
      for (const member of members) {
        tableModified = (await processSingleRequest(member)) || tableModified
      }
      return tableModified
    }

    // Once the dataContext resolves, the batched create mutates the dataset inside a single
    // applyModelChange, which is NOT transactional on throw — so a failure may leave cases
    // already committed. We must therefore never fall back to re-processing the members
    // individually here (that would re-add the committed cases — silent data duplication);
    // respond with an error to each member instead. results is undefined when the create
    // threw; the not-all-success branch is currently unreachable (createItemsInSegments
    // returns all-success or throws) but is handled the same way for safety.
    onProcessingStart?.()
    let results: DIHandlerFnResult[] | undefined
    try {
      results = withNotificationRequester(processOptions.tile?.id ?? processOptions.requesterId,
        () => createItemsInSegments(dataContext, segments))
    } catch (error) {
      console.warn(`${name} exception in coalesced create`, error)
    }
    const succeeded = results?.length === members.length && results.every(result => result.success)
    members.forEach((member, index) => {
      debugLog(DEBUG_PLUGINS, `${name} processing (coalesced):`, member.request)
      const result = succeeded ? results![index] : errorResult(t("V3.DI.Error.exceptionProcessingRequest"))
      debugLog(DEBUG_PLUGINS, `${name} responding with`, result)
      respond(member.callback, result)
      onRequestProcessed?.(member.request, result)
    })
    // the batched create may have modified the table even when it ultimately failed
    return true
  }

  async function drain() {
    drainTimer = undefined
    // if a drain is already in progress, its trailing check will reschedule as needed
    if (disposed || isDraining || isHeld() || requestQueue.length === 0) return
    isDraining = true
    // While a cell edit holds another plugin's requests, this queue's requests don't interrupt the edit:
    // the edited table re-selects its cell after an interruption, which would commit the half-typed value.
    // The hold is checked again once the request is done, since it may have started while the request ran.
    const interruptsEdit = !uiState.isEditingBlockingRequests
    try {
      if (interruptsEdit) uiState.captureEditingStateBeforeInterruption()

      // Take ONE work unit per drain tick, leaving the rest in the queue, so the browser can
      // render between batches (preserving the visible sense of streaming) and requests that
      // arrive between ticks can coalesce into later batches. The batch size adapts to the
      // backlog and the head request's queue wait (see kCoalesceBacklogDivisor above).
      // DEBUG_NO_COALESCE ("noCoalesce" debug flag) limits runs to one request, processing
      // every request individually for A/B comparison (page reload required to change).
      const headEnqueuedAt = requestQueue.items[0]?.enqueuedAt
      const headWaitMs = headEnqueuedAt != null ? performance.now() - headEnqueuedAt : 0
      const urgency = Math.min(1, headWaitMs / kCoalesceMaxQueueWaitMs)
      const maxRunLength = DEBUG_NO_COALESCE
        ? 1
        : Math.max(
            kMinCoalescedCreateRequests,
            Math.ceil(requestQueue.length / kCoalesceBacklogDivisor),
            Math.ceil(requestQueue.length * urgency))
      const unit = takeNextWorkUnit(requestQueue.items, maxRunLength)
      if (!unit) return
      requestQueue.takeItems(workUnitSize(unit))

      const tableModified = unit.type === "coalesced"
        ? await processCoalescedRun(unit)
        : await processSingleRequest(unit.item)

      if (tableModified && interruptsEdit && !uiState.isEditingBlockingRequests) uiState.incrementInterruptionCount()
    } finally {
      isDraining = false
      // pushes that arrived during the drain re-fire the reaction, but any drain it scheduled
      // while we were draining bailed above, so check for leftover work here
      if (requestQueue.length > 0 && !isHeld()) scheduleDrain()
    }
  }

  // Single-timer invariant: at most one drain timer is ever pending, and `drainTimer` always
  // holds it (scheduleDrain only schedules when it's null; drain() nulls it on entry). The
  // `disposed` guard stops the trailing scheduleDrain() in drain()'s finally from re-arming a
  // timer after teardown — see the disposer below.
  function scheduleDrain() {
    if (!disposed && drainTimer == null) {
      drainTimer = setTimeout(drain, 0)
    }
  }

  const reactionDisposer = reaction(
    () => ({
      canProcessRequest: !isHeld(),
      queueLength: requestQueue.length
    }),
    ({ canProcessRequest, queueLength }) => {
      if (!canProcessRequest || queueLength === 0) return
      scheduleDrain()
    },
    { name }
  )

  return () => {
    // Fully stop processing: set `disposed` so any in-flight drain's trailing scheduleDrain()
    // (in its finally) is a no-op, clear the one pending timer (the single-timer invariant
    // guarantees there is at most one, always in drainTimer), and dispose the reaction so it
    // can't schedule another. A drain that is already mid-await when this runs finishes its
    // current work unit — its callbacks are wrapped in respond()'s try/catch, so a torn-down
    // endpoint can't throw past them — but won't start a new one. (The `disposed` guard is
    // necessary: when takeItems() empties the queue, the reaction doesn't re-arm a timer before
    // the await, so without the guard the finally's scheduleDrain() could process a request
    // that arrived after disposal.)
    disposed = true
    if (drainTimer != null) clearTimeout(drainTimer)
    drainTimer = undefined
    reactionDisposer()
  }
}
