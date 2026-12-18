import { when } from "mobx"
import { getSnapshot, Instance } from "mobx-state-tree"
import { appState } from "../models/app-state"
import { DataSet, IDataSet } from "../models/data/data-set"
import { deleteAttributeFromTable } from "../models/data/data-set-utils"
import { TreeManager } from "../models/history/tree-manager"
import { setupTestDataset } from "../test/dataset-test-utils"
import { processAction } from "./data-interactive-request-processor"

// testCases group under collection2 (a1, a2) as (a,x): items 0 and 4, (b,y): 1 and 5, (a,z): 2, (b,z): 3
describe("collection and data context requests", () => {
  const { document } = appState
  let dataset: IDataSet
  let name: string
  let testCount = 0

  async function historySettled() {
    const manager = document.treeManagerAPI as Instance<typeof TreeManager>
    await when(() => manager.activeHistoryEntries.length === 0, { timeout: 2000 })
  }
  const undoManager = () => document.treeManagerAPI!.undoManager
  // "data" in a resource names this test's data set
  const request = (action: string, resource: string, values?: any) =>
    processAction({ action, resource: resource.replace("dataContext[data]", `dataContext[${name}]`), values } as any)
  const a3Values = () => {
    const a3Id = dataset.getAttributeByName("a3")!.id
    return dataset.itemIds.map(itemId => dataset.getValue(itemId, a3Id))
  }

  beforeEach(() => {
    name = `data${++testCount}`
    const source = setupTestDataset({ datasetName: name }).dataset
    source.prepareSnapshot()
    dataset = document.content!.createDataSet(getSnapshot(source)).sharedDataSet.dataSet
    document.treeMonitor!.enableMonitoring()
  })

  afterEach(() => {
    document.treeMonitor!.disableMonitoring()
  })

  it("refuses a numeric collection segment that matches no collection, whatever follows it, as V2 did", async () => {
    for (const resource of [
      "dataContext[data].collection[99].attribute[a3]",
      "dataContext[data].collection[99].attributeList",
      "dataContext[data].collection[99].caseByIndex[0]",
      "dataContext[data].collection[99].attributeLocation[a3]"
    ]) {
      const action = resource.endsWith("attributeLocation[a3]") ? "update" : "get"
      const result = await request(action, resource, action === "update" ? { position: 0 } : undefined)
      expect({ resource, result })
        .toEqual({ resource, result: { success: false, values: { error: "Collection not found" } } })
    }
    // a collection that resolves still works, and, as in V2, a name that matches none is ignored
    expect((await request("get", "dataContext[data].collection[collection3].attribute[a3]")).success).toBe(true)
    expect((await request("get", "dataContext[data].collection[nowhere].attribute[a3]")).success).toBe(true)
  })

  it("reports an untitled data context's display title, but saves no title", async () => {
    const list = await request("get", "dataContextList")
    expect((list.values as any[]).find(context => context.name === name)?.title)
      .toBe("collection1/collection2/collection3")
    const get = await request("get", "dataContext[data]")
    expect((get.values as any).title).toBe("collection1/collection2/collection3")
    expect(dataset._title).toBeUndefined()
    // a new data context's default collection gives it its title (see data-context-list.md)
    const created = await request("create", "dataContext", { name: `untitled${testCount}` })
    expect((created.values as any).title).toBe("Cases")
  })

  it("deleting the child-most collection deletes the items that repeat a case above it, as in V2", async () => {
    dataset.hideCasesOrItems([dataset.itemIds[5]])
    const result = await request("delete", "dataContext[data].collection[collection3]")
    expect(result.success).toBe(true)
    // item 4 repeats (a,x); set-aside item 5 stays
    expect(dataset.items.length).toBe(4)
    expect(dataset._itemIds.length).toBe(5)
    expect(dataset.getCasesForCollection(dataset.childCollection.id).length).toBe(4)
  })

  it("deleting the child-most collection keeps each parent case's first item after a regrouping", async () => {
    const probe = `regrouped${testCount}`
    const source = DataSet.create({ name: probe, collections: [{ name: "parent" }, { name: "child" }] })
    const g = source.addAttribute({ name: "g" }, { collection: source.collections[0].id })
    source.addAttribute({ name: "v" }, { collection: source.collections[1].id })
    // the item ids sort in the opposite order to the items
    source.addCases([{ __id__: "ITEM2", g: "a", v: 1 }, { __id__: "ITEM1", g: "a", v: 2 }], { canonicalize: true })
    source.prepareSnapshot()
    const data = document.content!.createDataSet(getSnapshot(source)).sharedDataSet.dataSet
    data.validateCases()
    // changing the parent value for all of its items gives the case a new group, which keeps the old case id
    data.setCaseValues([{ __id__: "ITEM2", [g.id]: "b" }, { __id__: "ITEM1", [g.id]: "b" }])
    data.validateCases()
    expect((await request("delete", `dataContext[${probe}].collection[child]`)).success).toBe(true)
    expect(data.itemIds).toEqual(["ITEM2"])
  })

  it("create naming a new data context's default collection keeps it when given attributes", async () => {
    const probe = `probe${testCount}`
    const { sharedDataSet } = document.content!.createDataSet(getSnapshot(DataSet.create({ name: probe })))
    const probeData = sharedDataSet.dataSet
    expect(probeData.collections.map(collection => collection.name)).toEqual(["Cases"])
    const result = await request("create", `dataContext[${probe}].collection`, [
      { name: "Cases", attrs: [{ name: "x" }] }, { name: "Child", attrs: [{ name: "y" }] }
    ])
    expect(result.success).toBe(true)
    const list = await request("get", `dataContext[${probe}].collectionList`)
    expect((list.values as any[]).map(collection => collection.name)).toEqual(["Cases", "Child"])
    expect((await request("get", `dataContext[${probe}].collection[Cases].attribute[x]`)).success).toBe(true)
  })

  it("deleting a data context's only collection is refused, as in V2", async () => {
    expect((await request("delete", "dataContext[data].collection[collection1]")).success).toBe(true)
    expect((await request("delete", "dataContext[data].collection[collection2]")).success).toBe(true)
    expect(await request("delete", "dataContext[data].collection[collection3]")).toEqual({
      success: false, values: { error: "Cannot delete a data context's only collection" }
    })
    expect(dataset.collections.length).toBe(1)
    expect(dataset.items.length).toBe(6)
  })

  it("deleting the child-most collection's last attribute through the API deletes the repeating items", async () => {
    dataset.hideCasesOrItems([dataset.itemIds[5]])
    expect((await request("delete", "dataContext[data].collection[collection3].attribute[a3]")).success).toBe(true)
    expect(dataset.items.length).toBe(5)
    expect((await request("delete", "dataContext[data].collection[collection3].attribute[a4]")).success).toBe(true)
    expect(dataset.collections.length).toBe(2)
    // item 4 repeats (a,x); set-aside item 5 stays
    expect(dataset.items.length).toBe(4)
    expect(dataset._itemIds.length).toBe(5)
  })

  it("the case table's Delete Attribute deletes the repeating items too, and two Undos bring all back", async () => {
    await historySettled()
    // undo recreates the attribute, so tests read it by id
    const a4 = dataset.getAttributeByName("a4")!
    const a4Id = a4.id
    const a4Values = () => dataset.itemIds.map(itemId => dataset.getValue(itemId, a4Id))
    const a4Before = a4Values()
    const a3Before = a3Values()
    deleteAttributeFromTable(dataset, dataset.getAttributeByName("a3")!)
    await historySettled()
    const levels = undoManager().undoLevels
    deleteAttributeFromTable(dataset, a4)
    await historySettled()
    expect(undoManager().undoLevels).toBe(levels + 2)
    expect(dataset.collections.length).toBe(2)
    expect(dataset.items.length).toBe(4)

    // the first Undo brings back the collection and its attribute, the second the deleted items
    undoManager().undo()
    await historySettled()
    expect(dataset.collections.length).toBe(3)
    expect(dataset.items.length).toBe(4)
    undoManager().undo()
    await historySettled()
    expect(dataset.items.length).toBe(6)
    expect(a4Values()).toEqual(a4Before)

    // redo both, then undo all three deletes
    undoManager().redo()
    await historySettled()
    undoManager().redo()
    await historySettled()
    expect(dataset.collections.length).toBe(2)
    expect(dataset.items.length).toBe(4)
    for (let i = 0; i < 3; ++i) {
      undoManager().undo()
      await historySettled()
    }
    expect(dataset.items.length).toBe(6)
    expect(a3Values()).toEqual(a3Before)
    expect(a4Values()).toEqual(a4Before)
  })
})
