import { getSnapshot } from "mobx-state-tree"
import { appState } from "../../models/app-state"
import { IDataSet } from "../../models/data/data-set"
import {
  getDataSetNotificationAdapter, setDataSetNotificationAdapter
} from "../../models/data/data-set-notification-adapter"
import { V2DataSetNotificationAdapter } from "../../models/data/data-set-notification-adapter-v2"
import { ISharedDataSet } from "../../models/shared/shared-data-set"
import { setupTestDataset } from "../../test/dataset-test-utils"
import { toV2Id } from "../../utilities/codap-utils"
import { processAction } from "../data-interactive-request-processor"
import { DIAction } from "../data-interactive-types"

// API paths that change data must send the same dataContextChangeNotice as the equivalent UI action
describe("API data changes send dataContextChangeNotice", () => {
  const { content } = appState.document
  let sharedDataSet: ISharedDataSet
  let dataset: IDataSet
  let broadcastSpy: jest.SpyInstance

  beforeEach(() => {
    const source = setupTestDataset().dataset
    // attribute values are only included in the snapshot when it's prepared
    source.prepareSnapshot()
    sharedDataSet = content!.createDataSet(getSnapshot(source)).sharedDataSet
    dataset = sharedDataSet.dataSet
    dataset.validateCases()
    broadcastSpy = jest.spyOn(content!, "broadcastMessage")
  })

  afterEach(() => {
    broadcastSpy.mockRestore()
    content!.removeSharedModelsAndTiles([sharedDataSet])
  })

  // the changes in this context's notices, whether values is a single change or an array of them
  function changes() {
    return broadcastSpy.mock.calls
      .map(([message]) => message)
      .filter(message => message.resource === `dataContextChangeNotice[${dataset.name}]`)
      .flatMap(message => ([] as any[]).concat(message.values))
  }
  const operations = () => changes().map(({ operation }) => operation)

  async function request(action: DIAction["action"], resource: string, values?: any) {
    const result = await processAction({ action, resource: `dataContext[${dataset.name}].${resource}`, values })
    expect(result.success).toBe(true)
  }

  const childCase = (itemIndex: number) => dataset.getItemChildCaseId(dataset.itemIds[itemIndex])!
  // without the plugin-side adapter registered, notices carry the cases as they are in the model
  const caseIDsOf = (change: any) => change.result.cases.map((aCase: any) => toV2Id(aCase.__id__))

  it("update caseByID and caseByIndex send updateCases", async () => {
    const caseId = childCase(0)
    await request("update", `collection[collection3].caseByID[${toV2Id(caseId)}]`, { values: { a3: 10 } })
    expect(operations()).toEqual(["updateCases"])
    expect(changes()[0].result.caseIDs).toEqual([toV2Id(caseId)])

    broadcastSpy.mockClear()
    const caseId1 = dataset.getCasesForCollection(dataset.collections[2].id)[1].__id__
    await request("update", "collection[collection3].caseByIndex[1]", { values: { a3: 20 } })
    expect(changes()).toEqual([{
      operation: "updateCases",
      result: { success: true, caseIDs: [toV2Id(caseId1)], cases: [expect.objectContaining({ __id__: caseId1 })] }
    }])
  })

  it("update sends updateCases when a parent case merges into an existing group, as the case table does",
    async () => {
      // collection1's "a" case takes the value of the existing "b" case, so it is gone after the change
      const aCaseId = dataset.getCasesForCollection(dataset.collections[0].id)[0].__id__
      await request("update", `collection[collection1].caseByID[${toV2Id(aCaseId)}]`, { values: { a1: "b" } })
      expect(changes()).toEqual([{ operation: "updateCases", result: { success: true, caseIDs: [], cases: [] } }])
    })

  it("list updates send updateCases when a case merges into an existing group", async () => {
    const empty = { operation: "updateCases", result: { success: true, caseIDs: [], cases: [] } }
    const parentCase = (collectionIndex: number, index: number) =>
      dataset.getCasesForCollection(dataset.collections[collectionIndex].id)[index].__id__
    // collection1's "a" case takes the value of the existing "b" case
    await request("update", "collection[collection1].case", [{ id: toV2Id(parentCase(0, 0)), values: { a1: "b" } }])
    expect(changes()[0]).toEqual(empty)
    expect(operations()).toEqual(["updateCases"])

    // collection2's (b, z) case takes the value of the existing (b, y) case
    broadcastSpy.mockClear()
    const bzCase = dataset.getCasesForCollection(dataset.collections[1].id)
      .find(aCase => dataset.getStrValue(aCase.__id__, dataset.attrIDFromName("a2")!) === "z")!.__id__
    await request("update", "collection[collection2].case", [{ id: toV2Id(bzCase), values: { a2: "y" } }])
    expect(operations()).toEqual(["updateCases"])
    expect(changes()[0]).toEqual(empty)

    // the same kind of change through collection[...].case: collection1's only case "b" takes a new value...
    broadcastSpy.mockClear()
    await request("update", "collection[collection1].case", [{ id: toV2Id(parentCase(0, 0)), values: { a1: "c" } }])
    expect(operations()).toEqual(["updateCases"])
    // ...and then merges back into a group that exists again
    await request("create", "item", [{ a1: "d", a2: "y", a3: 70 }])
    broadcastSpy.mockClear()
    await request("update", "collection[collection1].case", [{ id: toV2Id(parentCase(0, 1)), values: { a1: "c" } }])
    expect(changes()).toEqual([empty])
  })

  it("a list update compares against up-to-date grouping, so existing cases aren't reported as created",
    async () => {
      // a change made without revalidating leaves the grouping stale when the request arrives
      dataset.setCaseValues([{ __id__: dataset.itemIds[0], [dataset.attrIDFromName("a1")!]: "c" }])
      await request("update", "item", [{ id: toV2Id(dataset.itemIds[2]), values: { a3: 10 } }])
      expect(operations()).toEqual(["updateCases", "updateItems"])
    })

  it("a list update item skips a case id, as in v2, and sends nothing", async () => {
    const aCase = dataset.getCasesForCollection(dataset.collections[0].id)[0].__id__
    const before = dataset.itemIds.map(itemId => dataset.getNumeric(itemId, dataset.attrIDFromName("a3")!))
    const result = await processAction({
      action: "update", resource: `dataContext[${dataset.name}].item`,
      values: [{ id: toV2Id(aCase), values: { a3: 99 } }]
    })
    expect(result).toEqual({ success: false })
    expect(dataset.itemIds.map(itemId => dataset.getNumeric(itemId, dataset.attrIDFromName("a3")!))).toEqual(before)
    expect(operations()).toEqual([])
  })

  it("update compares against up-to-date grouping, so existing cases aren't reported as created", async () => {
    // a change made without revalidating leaves the grouping stale when the request arrives
    dataset.setCaseValues([{ __id__: dataset.itemIds[0], [dataset.attrIDFromName("a1")!]: "c" }])
    await request("update", `itemByID[${toV2Id(dataset.itemIds[2])}]`, { a3: 10 })
    expect(operations()).toEqual(["updateCases", "updateItems"])
  })

  it("update also sends createCases when the change regroups the case, and nothing when no attribute matches",
    async () => {
      // item 0 has a1 "a"; giving it a new a1 value creates a new parent case for it
      const itemId = dataset.itemIds[0]
      const caseId = childCase(0)
      await request("update", `itemByID[${toV2Id(itemId)}]`, { a1: "c" })
      expect(operations()).toEqual(["updateCases", "createCases", "updateItems"])
      expect(changes().slice(0, 2)).toEqual([
        {
          operation: "updateCases",
          result: { success: true, caseIDs: [toV2Id(caseId)], cases: [expect.objectContaining({ __id__: caseId })] }
        },
        {
          operation: "createCases",
          result: expect.objectContaining({
            success: true, caseIDs: expect.any(Array), itemIDs: [toV2Id(itemId), toV2Id(itemId)]
          })
        }
      ])
      expect(changes()[1].result.caseIDs).toHaveLength(2)

      broadcastSpy.mockClear()
      await request("update", `itemByID[${toV2Id(dataset.itemIds[0])}]`, { noSuchAttribute: 1 })
      expect(operations()).toEqual([])
    })

  it("update itemByID, itemByCaseID and item[index] send updateCases for the item's case, then updateItems",
    async () => {
      const itemId = dataset.itemIds[2]
      await request("update", `itemByID[${toV2Id(itemId)}]`, { a3: 10 })
      expect(operations()).toEqual(["updateCases", "updateItems"])
      expect(changes()[0].result.caseIDs).toEqual([toV2Id(dataset.getItemChildCaseId(itemId)!)])
      expect(changes()[1].result).toEqual({ success: true, itemIDs: [toV2Id(itemId)] })

      broadcastSpy.mockClear()
      await request("update", `itemByCaseID[${toV2Id(childCase(3))}]`, { a3: 20 })
      expect(operations()).toEqual(["updateCases", "updateItems"])

      broadcastSpy.mockClear()
      await request("update", "item[4]", { a3: 30 })
      expect(operations()).toEqual(["updateCases", "updateItems"])
    })

  it("update item with a list reports the items' cases, then sends updateItems", async () => {
    const itemIds = [dataset.itemIds[1], dataset.itemIds[3]]
    await request("update", "item", itemIds.map((id, i) => ({ id: toV2Id(id), values: { a3: 100 + i } })))
    expect(operations()).toEqual(["updateCases", "updateItems"])
    expect(changes()[0].result.caseIDs).toEqual(itemIds.map(id => toV2Id(dataset.getItemChildCaseId(id)!)))
    expect(changes()[1].result.itemIDs).toEqual(itemIds.map(id => toV2Id(id)))
  })

  it("updating cases, rather than items, sends no updateItems", async () => {
    await request("update", "collection[collection3].case", [{ id: toV2Id(childCase(0)), values: { a3: 7 } }])
    expect(operations()).toEqual(["updateCases"])
  })

  it("create case that fills a new parent's empty child case sends createCases for it, as in V2", async () => {
    await request("create", "collection[collection1].case", { values: { a1: "p" } })
    const parentId = dataset.getCasesForCollection(dataset.collections[0].id).find(aCase =>
      dataset.getStrValue(aCase.__id__, dataset.attrIDFromName("a1")!) === "p")!.__id__
    const itemId = dataset.caseInfoMap.get(parentId)!.childItemIds[0]
    broadcastSpy.mockClear()
    await request("create", "collection[collection2].case", { parent: toV2Id(parentId), values: { a2: "q" } })
    const filledCaseId = dataset.getItemCaseIds(itemId).find(id => dataset.collections[1].hasCase(id))!
    expect(changes()).toEqual([{
      operation: "createCases",
      result: {
        success: true, caseIDs: [toV2Id(filledCaseId)], itemIDs: [toV2Id(itemId)],
        caseID: toV2Id(filledCaseId), itemID: toV2Id(itemId)
      }
    }])
  })

  it("update case with values given as an array sends updateCases", async () => {
    const caseId = childCase(0)
    await request("update", "collection[collection3].case", [{ id: toV2Id(caseId), values: [10, -10] }])
    expect(changes()).toEqual([{
      operation: "updateCases",
      result: { success: true, caseIDs: [toV2Id(caseId)], cases: [expect.objectContaining({ __id__: caseId })] }
    }])
  })

  it("update caseByID with no collection reads an array in the order of the case's own collection", async () => {
    const caseId = childCase(0)
    await request("update", `caseByID[${toV2Id(caseId)}]`, { values: [10, -10] })
    expect(dataset.getNumeric(dataset.itemIds[0], dataset.attrIDFromName("a3")!)).toBe(10)
    expect(dataset.getNumeric(dataset.itemIds[0], dataset.attrIDFromName("a4")!)).toBe(-10)
    expect(operations()).toEqual(["updateCases"])
  })

  it("update item ignores values given as an array, even with a collection segment", async () => {
    const itemId = toV2Id(dataset.itemIds[0])
    const a3 = dataset.attrIDFromName("a3")!
    const a4 = dataset.attrIDFromName("a4")!
    const before = [dataset.getValue(dataset.itemIds[0], a3), dataset.getValue(dataset.itemIds[0], a4)]
    await processAction({ action: "update", values: [80, 81],
      resource: `dataContext[${dataset.name}].collection[collection3].itemByID[${itemId}]` })
    await processAction({ action: "update", values: [{ id: itemId, values: [90, 91] }],
      resource: `dataContext[${dataset.name}].collection[collection3].item` })
    expect([dataset.getValue(dataset.itemIds[0], a3), dataset.getValue(dataset.itemIds[0], a4)]).toEqual(before)
  })

  it("notify caseByIndex and caseByID with caseOrder send moveCases with the moved case, as in V2", async () => {
    const childCases = () => dataset.getCasesForCollection(dataset.collections[2].id).map(({ __id__ }) => __id__)
    const movedId = childCases()[4]
    const parentId = dataset.getParentCaseId(movedId)!
    const [c2, c3] = [dataset.collections[1], dataset.collections[2]]
    const itemId = dataset.caseInfoMap.get(movedId)!.childItemIds[0]
    // CODAP sends plugins v2 cases (app.tsx)
    const adapter = getDataSetNotificationAdapter()
    setDataSetNotificationAdapter(V2DataSetNotificationAdapter)
    try {
      await request("notify", "collection[collection3].caseByIndex[4]", { caseOrder: 3 })
    } finally {
      setDataSetNotificationAdapter(adapter)
    }
    expect(childCases()[3]).toBe(movedId)
    // as in V2, the case is listed in full too
    expect(changes()).toEqual([{ operation: "moveCases", result: {
      success: true,
      caseIDs: [toV2Id(movedId)],
      cases: [{
        id: toV2Id(movedId),
        parent: toV2Id(parentId),
        context: { id: toV2Id(dataset.id), name: dataset.name },
        collection: { id: toV2Id(c3.id), name: "collection3", parent: { id: toV2Id(c2.id), name: "collection2" } },
        values: {
          a3: dataset.getNumeric(itemId, dataset.attrIDFromName("a3")!),
          a4: dataset.getNumeric(itemId, dataset.attrIDFromName("a4")!)
        }
      }]
    } }])

    // as in V2, it is sent even when the case is already there
    broadcastSpy.mockClear()
    await request("notify", `collection[collection3].caseByID[${toV2Id(movedId)}]`, { caseOrder: 3 })
    expect(operations()).toEqual(["moveCases"])
  })

  it("create item sends createCases for each collection, then createItems", async () => {
    await request("create", "item", [{ a1: "new", a2: "w", a3: 50, a4: -50 }])
    // a new parent, a new middle case and a new child case
    expect(operations()).toEqual(["createCases", "createCases", "createCases", "createItems"])
    const createItems = changes()[3].result
    const newItemId = dataset.itemIds[dataset.itemIds.length - 1]
    // as in V2, itemIDs lists, alongside each created case, the item it was built from
    expect(createItems.caseIDs).toHaveLength(3)
    expect(createItems.itemIDs).toEqual([toV2Id(newItemId), toV2Id(newItemId), toV2Id(newItemId)])
    expect(createItems.success).toBe(true)
  })

  it("create item pairs each created case with its first item when one parent gets several items", async () => {
    const response = await processAction({ action: "create", resource: `dataContext[${dataset.name}].item`,
      values: [{ a1: "new", a2: "w", a3: 50 }, { a1: "new", a2: "v", a3: 51 }] })
    const [i1, i2] = (response as any).itemIDs
    expect(operations()).toEqual(["createCases", "createCases", "createCases", "createItems"])
    const caseIDs = changes().slice(0, 3).flatMap(change => change.result.caseIDs)
    // one parent, then each item's middle and child cases in collection order
    expect(changes()[3].result).toEqual({ success: true, caseIDs, itemIDs: [i1, i1, i2, i1, i2] })
  })

  it("update item with a list sends createCases when it regroups, and nothing when no attribute matches",
    async () => {
      const itemId = dataset.itemIds[0]
      await request("update", "item", [{ id: toV2Id(itemId), values: { a1: "c" } }])
      expect(operations()).toEqual(["updateCases", "createCases", "updateItems"])

      broadcastSpy.mockClear()
      await request("update", "item", [{ id: toV2Id(itemId), values: { noSuchAttribute: 1 } }])
      expect(operations()).toEqual([])
    })

  it("update item with a list names each changed item once", async () => {
    const itemId = dataset.itemIds[2]
    await request("update", "item",
      [{ id: toV2Id(itemId), values: { a3: 1 } }, { id: toV2Id(itemId), values: { a3: 2 } }])
    expect(changes()[0].result.caseIDs).toEqual([toV2Id(dataset.getItemChildCaseId(itemId)!)])
    expect(changes()[1].result.itemIDs).toEqual([toV2Id(itemId)])
  })

  it("notices and replies report a plugin's text item id as given", async () => {
    await request("create", "item", [{ id: "s9", values: { a1: "new", a2: "w", a3: 50, a4: -50 } }])
    const created = changes()
    expect(created.filter(({ operation }) => operation === "createCases").map(({ result }) => result.itemIDs))
      .toEqual([["s9"], ["s9"], ["s9"]])
    expect(created[3].result.itemIDs).toEqual(["s9", "s9", "s9"])

    broadcastSpy.mockClear()
    await request("update", "item", [{ id: "s9", values: { a3: 51 } }])
    expect(changes().find(({ operation }) => operation === "updateItems").result.itemIDs).toEqual(["s9"])

    broadcastSpy.mockClear()
    await request("delete", "item", [{ id: "s9" }])
    expect(changes().find(({ operation }) => operation === "deleteItems").result.itemIDs).toEqual(["s9"])

    // itemSearch's delete reply and its deleteItems notice
    await request("create", "item", [{ id: "t7", values: { a1: "gone", a2: "w", a3: 1, a4: 1 } }])
    broadcastSpy.mockClear()
    const searched = await processAction({
      action: "delete", resource: `dataContext[${dataset.name}].itemSearch[a1==gone]`
    })
    expect(searched).toEqual({ success: true, values: ["t7"] })
    expect(changes().find(({ operation }) => operation === "deleteItems").result.itemIDs).toEqual(["t7"])
  })

  it("delete caseByID and caseByIndex send deleteCases with the deleted case", async () => {
    const caseId = childCase(0)
    await request("delete", `collection[collection3].caseByID[${toV2Id(caseId)}]`)
    expect(operations()).toEqual(["deleteCases"])
    expect(caseIDsOf(changes()[0])).toEqual([toV2Id(caseId)])

    broadcastSpy.mockClear()
    const nextCaseId = childCase(0)
    await request("delete", "collection[collection3].caseByIndex[0]")
    expect(operations()).toEqual(["deleteCases"])
    expect(caseIDsOf(changes()[0])).toEqual([toV2Id(nextCaseId)])
  })

  it("delete itemByID, itemByCaseID and item[index] send deleteCases, then deleteItems", async () => {
    const caseId = childCase(0)
    const itemId = dataset.itemIds[0]
    await request("delete", `itemByID[${toV2Id(itemId)}]`)
    expect(operations()).toEqual(["deleteCases", "deleteItems"])
    expect(caseIDsOf(changes()[0])).toEqual([toV2Id(caseId)])
    expect(changes()[1].result).toEqual({ success: true, itemIDs: [toV2Id(itemId)] })

    broadcastSpy.mockClear()
    await request("delete", `itemByCaseID[${toV2Id(childCase(0))}]`)
    expect(operations()).toEqual(["deleteCases", "deleteItems"])

    broadcastSpy.mockClear()
    await request("delete", "item[0]")
    expect(operations()).toEqual(["deleteCases", "deleteItems"])
  })

  it("delete item with a list names each existing item once, and sends no deleteItems when none existed",
    async () => {
      const [item0, item4] = [dataset.itemIds[0], dataset.itemIds[4]]
      dataset.hideCasesOrItems([item4])
      dataset.validateCases()
      const unknownId = 999999999
      await request("delete", "item",
        [{ id: toV2Id(item0) }, { id: toV2Id(item0) }, { id: toV2Id(item4) }, { id: unknownId }])
      expect(operations()).toEqual(["deleteCases", "deleteItems"])
      expect(changes()[1].result).toEqual({ success: true, itemIDs: [toV2Id(item0), toV2Id(item4)] })

      broadcastSpy.mockClear()
      await request("delete", "item", [{ id: unknownId }])
      expect(operations()).toEqual(["deleteCases"])
    })

  it("delete itemSearch sends deleteCases, then deleteItems, for every matching item", async () => {
    const matchingItemIds = dataset.itemIds.filter(id => dataset.getStrValue(id, dataset.attrIDFromName("a1")!) === "a")
    // every case that disappears, in every collection, in table order: a, its a/x and a/z cases, and their
    // three child cases
    const vanishedCaseIds = [
      dataset.getParentCaseId(dataset.getParentCaseId(childCase(0))!)!,
      dataset.getParentCaseId(childCase(0))!, dataset.getParentCaseId(childCase(2))!,
      childCase(0), childCase(4), childCase(2)
    ].map(id => toV2Id(id))
    await request("delete", "itemSearch[a1==a]")
    expect(operations()).toEqual(["deleteCases", "deleteItems"])
    expect(caseIDsOf(changes()[0])).toEqual(vanishedCaseIds)
    // and, as in V2, their ids as caseIDs
    expect(changes()[0].result.caseIDs).toEqual(vanishedCaseIds)
    expect(changes()[1].result.itemIDs).toEqual(matchingItemIds.map(id => toV2Id(id)))
  })

  it("an item delete lists a parent case only when all its shown items go, as in V2", async () => {
    const [item0, item4] = [dataset.itemIds[0], dataset.itemIds[4]]
    const [leaf0, leaf4, ax] = [childCase(0), childCase(4), dataset.getParentCaseId(childCase(0))!]
    // a/x keeps item 4
    await request("delete", `itemByID[${toV2Id(item0)}]`)
    expect(changes()[0].result.caseIDs).toEqual([toV2Id(leaf0)])

    // a/x goes with its last item, but a stays for a/z
    broadcastSpy.mockClear()
    await request("delete", `itemByID[${toV2Id(item4)}]`)
    expect(changes()[0].result.caseIDs).toEqual([toV2Id(ax), toV2Id(leaf4)])
  })

  it("an item delete lists a case left with only set-aside items, which plugins no longer see", async () => {
    const [item0, item4] = [dataset.itemIds[0], dataset.itemIds[4]]
    const [leaf0, ax] = [childCase(0), dataset.getParentCaseId(childCase(0))!]
    dataset.hideCasesOrItems([item4])
    dataset.validateCases()
    await request("delete", `itemByID[${toV2Id(item0)}]`)
    expect(changes()[0].result.caseIDs).toEqual([toV2Id(ax), toV2Id(leaf0)])
    // the set-aside item stays set aside
    expect(dataset.setAsideItemIds).toEqual([item4])
  })

  it("delete caseByID removes the case's set-aside items too, so restoring can't bring it back", async () => {
    const [item0, item4] = [dataset.itemIds[0], dataset.itemIds[4]]
    const ax = dataset.getParentCaseId(childCase(0))!
    dataset.hideCasesOrItems([item4])
    dataset.validateCases()
    await request("delete", `collection[collection2].caseByID[${toV2Id(ax)}]`)
    // as in V2, the notice lists only the deleted case
    expect(operations()).toEqual(["deleteCases"])
    expect(caseIDsOf(changes()[0])).toEqual([toV2Id(ax)])
    expect(dataset.getItemIndex(item0)).toBeUndefined()
    expect(dataset.getItemIndex(item4)).toBeUndefined()
    expect(dataset.setAsideItemIds).toEqual([])

    dataset.showHiddenCasesAndItems()
    dataset.validateCases()
    expect(dataset.itemIds).toHaveLength(4)
    expect(dataset.getCasesForCollection(dataset.collections[1].id).map(({ __id__ }) => __id__)).not.toContain(ax)
  })

  it("delete caseByID leaves the case's items hidden by a filter formula", async () => {
    const [item0, item4] = [dataset.itemIds[0], dataset.itemIds[4]]
    const ax = dataset.getParentCaseId(childCase(0))!
    dataset.updateFilterFormulaResults([{ itemId: item4, result: false }], { replaceAll: true })
    dataset.validateCases()
    await request("delete", `collection[collection2].caseByID[${toV2Id(ax)}]`)
    expect(dataset.getItemIndex(item0)).toBeUndefined()
    expect(dataset.getItemIndex(item4)).toBeDefined()
    expect(dataset.setAsideItemIds).toEqual([])
  })

  it("delete caseByID removes a set-aside item that is also hidden by a filter formula", async () => {
    const item4 = dataset.itemIds[4]
    const ax = dataset.getParentCaseId(childCase(0))!
    dataset.hideCasesOrItems([item4])
    dataset.updateFilterFormulaResults([{ itemId: item4, result: false }], { replaceAll: true })
    dataset.validateCases()
    await request("delete", `collection[collection2].caseByID[${toV2Id(ax)}]`)
    expect(dataset.getItemIndex(item4)).toBeUndefined()
    expect(dataset.setAsideItemIds).toEqual([])
  })

  it("delete caseByID removes set-aside items two levels below the case", async () => {
    const item4 = dataset.itemIds[4]
    const a = dataset.getParentCaseId(dataset.getParentCaseId(childCase(0))!)!
    dataset.hideCasesOrItems([item4])
    dataset.validateCases()
    await request("delete", `collection[collection1].caseByID[${toV2Id(a)}]`)
    expect(operations()).toEqual(["deleteCases"])
    expect(caseIDsOf(changes()[0])).toEqual([toV2Id(a)])
    expect(dataset.getItemIndex(item4)).toBeUndefined()
    expect(dataset.setAsideItemIds).toEqual([])
  })

  it("deleting a child case leaves the parent's set-aside items, even when the parent disappears", async () => {
    const [item0, item4] = [dataset.itemIds[0], dataset.itemIds[4]]
    dataset.hideCasesOrItems([item4])
    dataset.validateCases()
    await request("delete", `collection[collection3].caseByID[${toV2Id(childCase(0))}]`)
    expect(dataset.getItemIndex(item0)).toBeUndefined()
    expect(dataset.setAsideItemIds).toEqual([item4])
  })

  it("deleting cases, rather than items, sends no deleteItems", async () => {
    await request("delete", `collection[collection3].caseByID[${toV2Id(childCase(0))}]`)
    expect(operations()).toEqual(["deleteCases"])
  })

  it("notify itemSearch with itemOrder sends moveCases when the order changes", async () => {
    await request("notify", "itemSearch[a3==6]", { itemOrder: "first" })
    expect(changes()).toEqual([{ operation: "moveCases", result: { success: true, caseIDs: [] } }])

    // already first, so nothing moves
    broadcastSpy.mockClear()
    await request("notify", "itemSearch[a3==6]", { itemOrder: "first" })
    expect(operations()).toEqual([])
  })

  it("delete allCases sends deleteCases listing every collection's cases, as v2 did", async () => {
    const allCaseIds = dataset.collections.flatMap(collection =>
      dataset.getCasesForCollection(collection.id).map(({ __id__ }) => toV2Id(__id__)))
    expect(allCaseIds).toHaveLength(12)
    await request("delete", "collection[collection3].allCases")
    expect(operations()).toEqual(["deleteCases"])
    expect(caseIDsOf(changes()[0])).toEqual(allCaseIds)
    // v2's notice had no caseIDs
    expect(changes()[0].result.caseIDs).toBeUndefined()
  })

  it("delete allCases leaves out cases whose items are all set aside, which stay", async () => {
    const [item0, item4] = [dataset.itemIds[0], dataset.itemIds[4]]
    const ax = dataset.getParentCaseId(childCase(0))!
    expect(dataset.caseInfoMap.get(ax)?.childItemIds).toEqual([item0, item4])
    dataset.hideCasesOrItems([item0, item4])
    dataset.validateCases()
    await request("delete", "collection[collection3].allCases")
    expect(caseIDsOf(changes()[0])).toHaveLength(9)
    expect(caseIDsOf(changes()[0])).not.toContain(toV2Id(ax))
    expect(dataset.setAsideItemIds).toEqual([item0, item4])
  })

  it.each([
    ["set aside", () => dataset.hideCasesOrItems([dataset.itemIds[4]])],
    ["filtered out", () => dataset.updateFilterFormulaResults([{ itemId: dataset.itemIds[4], result: false }],
      { replaceAll: true })]
  ])("delete allCases lists a parent whose other items are %s, and leaves those items", async (_, hide) => {
    const item4 = dataset.itemIds[4]
    const ax = dataset.getParentCaseId(childCase(0))!
    hide()
    dataset.validateCases()
    const shownCaseIds = dataset.collections.flatMap(collection =>
      dataset.getCasesForCollection(collection.id).map(({ __id__ }) => toV2Id(__id__)))
    expect(shownCaseIds).toHaveLength(11)
    expect(shownCaseIds).toContain(toV2Id(ax))
    await request("delete", "collection[collection3].allCases")
    expect(caseIDsOf(changes()[0])).toEqual(shownCaseIds)
    expect(dataset._itemIds).toEqual([item4])
  })

  it("delete attribute sends deleteAttributes, preceded by deleteCollection when the collection goes", async () => {
    const a4Id = dataset.getAttributeByName("a4")!.id
    await request("delete", "collection[collection3].attribute[a4]")
    expect(operations()).toEqual(["deleteAttributes"])
    expect(changes()[0].result.attrIDs).toEqual([toV2Id(a4Id)])

    broadcastSpy.mockClear()
    await request("delete", "collection[collection1].attribute[a1]")
    expect(operations()).toEqual(["deleteCollection", "deleteAttributes"])
  })

  it("delete collection sends deleteCollection", async () => {
    await request("delete", "collection[collection1]")
    expect(changes()).toEqual([{ operation: "deleteCollection", result: { success: true } }])
  })

  it("deleting the child-most collection sends no deleteCases for the items it deletes, as in V2", async () => {
    await request("delete", "collection[collection3]")
    expect(dataset.items.length).toBe(4)
    expect(operations()).toEqual(["deleteCollection"])

    // the same through its last attribute
    broadcastSpy.mockClear()
    await request("delete", "collection[collection2].attribute[a2]")
    expect(dataset.items.length).toBe(2)
    expect(operations()).toEqual(["deleteCollection", "deleteAttributes"])
  })

  it("create with an existing collection's name notifies only the attributes it creates or changes", async () => {
    await request("create", "collection", { name: "collection3", attributes: [{ name: "a3" }] })
    expect(operations()).toEqual([])

    broadcastSpy.mockClear()
    await request("create", "collection",
      { name: "collection3", attributes: [{ name: "a5" }, { name: "a3", unit: "m" }, { name: "a4" }] })
    expect(operations()).toEqual(["createAttributes", "updateAttributes"])
    const [created, updated] = changes()
    expect(created.result.attrs.map((attr: any) => attr.name)).toEqual(["a5"])
    expect(updated.result.attrs.map((attr: any) => attr.name)).toEqual(["a3"])
  })

  it("update collection with name renames it, trimmed, and ignores an empty or unchanged name", async () => {
    await request("update", "collection[collection1]", { name: " First " })
    expect(operations()).toEqual(["updateCollection"])
    expect(changes()[0].result.properties).toEqual({ name: "First", title: "First" })

    broadcastSpy.mockClear()
    await request("update", "collection[First]", { name: "First" })
    await request("update", "collection[First]", { name: "  " })
    expect(operations()).toEqual([])
    expect(dataset.collections[0].name).toBe("First")
  })

  it("update collection sends updateCollection when something changes", async () => {
    await request("update", "collection[collection1]", { title: "First" })
    expect(operations()).toEqual(["updateCollection"])
    expect(changes()[0].result.properties).toEqual({ name: "collection1", title: "First" })

    broadcastSpy.mockClear()
    await request("update", "collection[collection2]", { labels: { singleCase: "thing" } })
    expect(operations()).toEqual(["updateCollection"])

    broadcastSpy.mockClear()
    await request("update", "collection[collection1]", {})
    expect(operations()).toEqual([])
  })
})
