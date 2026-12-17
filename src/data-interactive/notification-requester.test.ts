import { getSnapshot } from "mobx-state-tree"
import { RequestQueue } from "../components/web-view/request-queue"
import { kHostPageId } from "../lib/embedded-mode/embedded-mode-registry"
import { appState } from "../models/app-state"
import { SharedDataSet } from "../models/shared/shared-data-set"
import { ITileModel } from "../models/tiles/tile-model"
import { setupTestDataset } from "../test/dataset-test-utils"
import { toV2Id } from "../utilities/codap-utils"
import { processAction, setupRequestQueueProcessor } from "./data-interactive-request-processor"
import {
  getNotificationRequesterTileId, isSentToRequester, withNoticesToRequester, withNotificationRequester
} from "./notification-requester"
import { notification } from "./notification-utils"

describe("data context change notices and the requesting plugin", () => {
  const { content } = appState.document
  content?.createDataSet(getSnapshot(setupTestDataset().dataset))
  const dataset = content!.getFirstSharedModelByType(SharedDataSet)!.dataSet
  const datasetName = dataset.name
  const pluginTile = { id: "PLUGIN_TILE" } as ITileModel
  const otherTileId = "OTHER_TILE"

  let broadcastSpy: jest.SpyInstance

  beforeEach(() => {
    broadcastSpy = jest.spyOn(content!, "broadcastMessage")
  })

  afterEach(() => {
    broadcastSpy.mockRestore()
  })

  function dataContextNoticeCalls() {
    return broadcastSpy.mock.calls.filter(([message]) => message.resource.startsWith("dataContextChangeNotice"))
  }

  // the operations of the data context changes a tile is sent, notice by notice; as broadcastMessage does,
  // this ignores the exclusion for the host page
  function sentTo(tileId: string) {
    return dataContextNoticeCalls()
      .filter(([, , targetTileId, excludeTileId]) =>
        (!targetTileId || targetTileId === tileId) && (excludeTileId !== tileId || tileId === kHostPageId))
      .map(([message]) => ([] as any[]).concat(message.values).map(({ operation }) => operation))
  }

  function lastCollectionCaseId() {
    dataset.validateCases()
    return toV2Id(dataset.collections[dataset.collections.length - 1].caseIds[0])
  }

  const kCreateCases = ["createCases", "createCases", "createCases"]

  it("tracks the requester only while the function runs", () => {
    expect(getNotificationRequesterTileId()).toBeUndefined()
    const result = withNotificationRequester("outer", () => {
      expect(getNotificationRequesterTileId()).toBe("outer")
      withNotificationRequester("inner", () => {
        expect(getNotificationRequesterTileId()).toBe("inner")
      })
      expect(getNotificationRequesterTileId()).toBe("outer")
      return 7
    })
    expect(result).toBe(7)
    expect(getNotificationRequesterTileId()).toBeUndefined()
    expect(() => withNotificationRequester("thrown", () => { throw new Error("oops") })).toThrow()
    expect(getNotificationRequesterTileId()).toBeUndefined()
  })

  it("tracks which changes are sent to the requester only while the function runs", () => {
    expect(isSentToRequester("dependentCases")).toBe(true)
    expect(isSentToRequester("updateAttributes")).toBe(false)
    expect(isSentToRequester(undefined)).toBe(false)
    withNotificationRequester("outer", () => {
      withNoticesToRequester(["updateAttributes"], () => {
        expect(isSentToRequester("updateAttributes")).toBe(true)
        withNoticesToRequester(["moveCases"], () => {
          expect(isSentToRequester("updateAttributes")).toBe(true)
          expect(isSentToRequester("moveCases")).toBe(true)
        })
        expect(isSentToRequester("moveCases")).toBe(false)
        // a request handled meanwhile starts with none of them
        withNotificationRequester("inner", () => expect(isSentToRequester("updateAttributes")).toBe(false))
        expect(isSentToRequester("updateAttributes")).toBe(true)
      })
    })
    expect(isSentToRequester("updateAttributes")).toBe(false)
    expect(() => withNoticesToRequester(["thrown"], () => { throw new Error("oops") })).toThrow()
    expect(isSentToRequester("thrown")).toBe(false)
  })

  it("doesn't send a plugin the data context notices caused by its own item update", async () => {
    const result = await processAction(
      { action: "update", resource: `dataContext[${datasetName}].itemByCaseID[${lastCollectionCaseId()}]`,
        values: { a4: 8 } },
      { tile: pluginTile })
    expect(result.success).toBe(true)
    expect(sentTo(pluginTile.id)).toEqual([])
    expect(sentTo(otherTileId)).toEqual([["updateCases", "updateItems"]])
  })

  it("sends a plugin the createCases of its own item update that regroups cases", async () => {
    const result = await processAction(
      { action: "update", resource: `dataContext[${datasetName}].itemByCaseID[${lastCollectionCaseId()}]`,
        values: { a1: "regrouped" } },
      { tile: pluginTile })
    expect(result.success).toBe(true)
    const toPlugin = sentTo(pluginTile.id).flat()
    expect(toPlugin.length).toBeGreaterThan(0)
    toPlugin.forEach(operation => expect(operation).toBe("createCases"))
    expect(sentTo(otherTileId).flat()).toEqual(expect.arrayContaining(["updateCases", "createCases", "updateItems"]))
  })

  it("sends a plugin the updateCases of its own case update", async () => {
    const result = await processAction(
      { action: "update", resource: `dataContext[${datasetName}].collection[collection3].caseByIndex[0]`,
        values: { values: { a4: 7 } } },
      { tile: pluginTile })
    expect(result.success).toBe(true)
    expect(sentTo(pluginTile.id)).toEqual([["updateCases"]])
    expect(sentTo(otherTileId)).toEqual([["updateCases"]])
  })

  // V2 recorded a requester for createItems, but not for the createCases that preceded it
  it("sends a plugin only the createCases of its own item create", async () => {
    const result = await processAction(
      { action: "create", resource: `dataContext[${datasetName}].item`, values: { a1: "a", a2: "x", a3: 1 } },
      { tile: pluginTile })
    expect(result.success).toBe(true)

    // other plugins get one notice, as in V2, whose values array holds a createCases per collection, then
    // createItems
    expect(sentTo(otherTileId)).toEqual([[...kCreateCases, "createItems"]])
    expect(sentTo(pluginTile.id)).toEqual([kCreateCases])
    dataContextNoticeCalls().forEach(([message]) => {
      message.values.forEach((value: any) => {
        expect(value).toEqual({
          operation: value.operation,
          result: expect.objectContaining({ success: true, caseIDs: expect.any(Array), itemIDs: expect.any(Array) })
        })
      })
    })
  })

  // Choosy redraws its show/hide toggles when it's told about the change it asked for
  it("sends a plugin the updateAttributes of its own attribute update", async () => {
    const result = await processAction(
      { action: "update", resource: `dataContext[${datasetName}].collection[collection3].attribute[a4]`,
        values: { hidden: true } },
      { tile: pluginTile })
    expect(result.success).toBe(true)
    expect(dataContextNoticeCalls().length).toBe(1)
    expect(sentTo(pluginTile.id)).toEqual([["updateAttributes"]])
    expect(sentTo(otherTileId)).toEqual([["updateAttributes"]])
  })

  it("sends a plugin the moveCases of its own item move", async () => {
    // the document's copy of the data set has no values, so create the item to move, which goes last
    await processAction({ action: "create", resource: `dataContext[${datasetName}].item`, values: { a3: 99 } })
    broadcastSpy.mockClear()
    const result = await processAction(
      { action: "notify", resource: `dataContext[${datasetName}].itemSearch[a3==99]`,
        values: { itemOrder: "first" } },
      { tile: pluginTile })
    expect(result.success).toBe(true)
    expect(sentTo(pluginTile.id)).toEqual([["moveCases"]])
    expect(sentTo(otherTileId)).toEqual([["moveCases"]])
  })

  it("sends a plugin the moveAttribute of its own attribute move", async () => {
    const result = await processAction(
      { action: "update", resource: `dataContext[${datasetName}].collection[collection3].attributeLocation[a4]`,
        values: { position: 0 } },
      { tile: pluginTile })
    expect(result.success).toBe(true)
    expect(sentTo(pluginTile.id)).toEqual([["moveAttribute"]])
    expect(sentTo(otherTileId)).toEqual([["moveAttribute"]])
  })

  it("sends every plugin the notices for changes not made by a plugin", async () => {
    await processAction(
      { action: "create", resource: `dataContext[${datasetName}].item`, values: { a1: "b", a2: "y", a3: 2 } })
    const calls = dataContextNoticeCalls()
    expect(calls.length).toBeGreaterThan(0)
    calls.forEach(([, , , excludeTileId]) => expect(excludeTileId).toBeUndefined())

    broadcastSpy.mockClear()
    dataset.applyModelChange(() => dataset.setCaseValues([{ __id__: dataset.items[0].__id__, a3: 99 }]), {
      notify: notification(`dataContextChangeNotice[${datasetName}]`, [{ operation: "updateCases" }])
    })
    expect(dataContextNoticeCalls()[0][3]).toBeUndefined()
  })

  it("doesn't exclude the requester from other notices, and keeps an explicit exclusion", () => {
    withNotificationRequester(pluginTile.id, () => {
      dataset.applyModelChange(() => null, {
        notify: [
          notification("component", { operation: "titleChange" }),
          notification(`dataContextChangeNotice[${datasetName}]`, [{ operation: "updateCases" }])
        ],
        excludeTileId: "OTHER_TILE"
      })
      dataset.applyModelChange(() => null, { notify: notification("component", { operation: "titleChange" }) })
    })
    const excludeTileIds = broadcastSpy.mock.calls.map(([, , , excludeTileId]) => excludeTileId)
    expect(excludeTileIds).toEqual(["OTHER_TILE", "OTHER_TILE", undefined])
  })

  // Testimate rerandomizes, then waits for this notice to learn the new values
  it("sends a plugin the dependentCases notice caused by its own rerandomize request", async () => {
    const result = await processAction(
      { action: "update", resource: `dataContext[${datasetName}]`, values: { rerandomize: true } },
      { tile: pluginTile })
    expect(result.success).toBe(true)
    const calls = dataContextNoticeCalls()
    expect(calls.length).toBe(1)
    const [[message, , , excludeTileId]] = calls
    expect(message.values).toEqual([expect.objectContaining({ operation: "dependentCases" })])
    expect(excludeTileId).toBeUndefined()
  })

  it("sends a plugin the moveCases of its own sort, along with the dependentCases of its rerandomize", async () => {
    const result = await processAction(
      { action: "update", resource: `dataContext[${datasetName}]`,
        values: { sort: { attr: "a3" }, rerandomize: true } },
      { tile: pluginTile })
    expect(result.success).toBe(true)
    expect(new Set(sentTo(pluginTile.id).flat())).toEqual(new Set(["moveCases", "dependentCases"]))
    expect(new Set(sentTo(otherTileId).flat())).toEqual(new Set(["moveCases", "dependentCases"]))
  })

  it("sends a plugin the deleteCases of its own case delete", async () => {
    const result = await processAction(
      { action: "delete", resource: `dataContext[${datasetName}].collection[collection3].caseByIndex[0]` },
      { tile: pluginTile })
    expect(result.success).toBe(true)
    expect(sentTo(pluginTile.id)).toEqual([["deleteCases"]])
    expect(sentTo(otherTileId)).toEqual([["deleteCases"]])
  })

  it("sends a plugin the deleteCases of its own set-aside, and every notice of its restore", async () => {
    const caseId = lastCollectionCaseId()
    // a selected case, so setting it aside also deselects it
    dataset.setSelectedCases([dataset.collections[dataset.collections.length - 1].caseIds[0]])
    broadcastSpy.mockClear()
    const setAside = await processAction(
      { action: "notify", resource: `dataContext[${datasetName}]`,
        values: { request: "setAside", caseIDs: [caseId] } },
      { tile: pluginTile })
    expect(setAside.success).toBe(true)
    expect(sentTo(pluginTile.id).flat()).toEqual(["deleteCases"])
    expect(sentTo(otherTileId).flat()).toEqual(expect.arrayContaining(["selectCases", "deleteCases"]))

    broadcastSpy.mockClear()
    const restore = await processAction(
      { action: "notify", resource: `dataContext[${datasetName}]`, values: { request: "restoreSetasides" } },
      { tile: pluginTile })
    expect(restore.success).toBe(true)
    expect(sentTo(pluginTile.id)).toEqual(sentTo(otherTileId))
    expect(sentTo(pluginTile.id).flat()).toContain("createCases")
  })

  // each creates cases in new groups (a1), so every collection gets a createCases
  it("sends a plugin only the createCases of its own coalesced item creates", async () => {
    const responses = await createCoalescedItems({ tile: pluginTile }, "c")
    expect(responses.length).toBe(3)
    // one notice for the batch, holding a createCases per collection, then one createItems
    expect(sentTo(otherTileId)).toEqual([[...kCreateCases, "createItems"]])
    expect(sentTo(pluginTile.id)).toEqual([kCreateCases])
    dataContextNoticeCalls().forEach(([message]) => {
      message.values.forEach((value: any) => {
        expect(value).toEqual({ operation: value.operation, result: expect.objectContaining({ success: true }) })
      })
    })
  })

  // as in V2, whose embedded server's requests carried no requester
  it("sends the host page every notice of its own requests, once", async () => {
    const responses = await createCoalescedItems({ requesterId: kHostPageId }, "d")
    expect(responses.length).toBe(3)
    expect(dataContextNoticeCalls().length).toBe(1)
    expect(sentTo(kHostPageId)).toEqual([[...kCreateCases, "createItems"]])
    expect(sentTo(otherTileId)).toEqual([[...kCreateCases, "createItems"]])
  })

  async function createCoalescedItems(options: Parameters<typeof setupRequestQueueProcessor>[1], a1: string) {
    jest.useFakeTimers()
    const queue = new RequestQueue()
    const disposer = setupRequestQueueProcessor(queue, options)
    const responses: unknown[] = []
    try {
      for (let i = 0; i < 3; ++i) {
        queue.push({
          request: { action: "create", resource: `dataContext[${datasetName}].item`, values: { a1, a3: i } },
          callback: response => responses.push(response)
        })
      }
      await jest.runAllTimersAsync()
    } finally {
      disposer()
      jest.useRealTimers()
    }
    return responses
  }

  // run near the end, since it removes a collection
  it("sends a plugin the deleteCollection of a collection its attribute move empties", async () => {
    const result = await processAction(
      { action: "update", resource: `dataContext[${datasetName}].collection[collection1].attributeLocation[a1]`,
        values: { collection: "collection3" } },
      { tile: pluginTile })
    expect(result.success).toBe(true)
    expect(dataset.collections.length).toBe(2)
    expect(sentTo(pluginTile.id)).toEqual([["deleteCollection", "moveAttribute"]])
    expect(sentTo(otherTileId)).toEqual([["deleteCollection", "moveAttribute"]])
  })

  // run after the attribute move above, which leaves a2 alone in its collection
  it("sends a plugin the deleteCollection, but not the deleteAttributes, of its own attribute delete", async () => {
    const result = await processAction(
      { action: "delete", resource: `dataContext[${datasetName}].collection[collection2].attribute[a2]` },
      { tile: pluginTile })
    expect(result.success).toBe(true)
    expect(dataset.collections.length).toBe(1)
    expect(sentTo(pluginTile.id)).toEqual([["deleteCollection"]])
    expect(sentTo(otherTileId)).toEqual([["deleteCollection", "deleteAttributes"]])
  })
})
