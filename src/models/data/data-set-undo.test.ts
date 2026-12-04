import { when } from "mobx"
import { Instance } from "mobx-state-tree"
import { createCodapDocument } from "../codap/create-codap-document"
import { TreeManager } from "../history/tree-manager"
import { getSharedModelManager } from "../tiles/tile-environment"
import { SharedDataSet } from "../shared/shared-data-set"
import {
  assumeDateOrdersFor, removeCasesWithCustomUndoRedo, setAttributeFormulaWithCustomUndoRedo,
  setCaseValuesWithCustomUndoRedo, sortItemsWithCustomUndoRedo
} from "./data-set-undo"
import { addSetAsideCases, restoreSetAsideCases } from "./data-set-utils"

describe("DataSet undo/redo", () => {

  function setupDocument() {
    const document = createCodapDocument()
    const treeManager = document.treeManagerAPI as Instance<typeof TreeManager>
    const sharedModelManager = getSharedModelManager(document)
    const undoManager = document.treeManagerAPI?.undoManager
    const sharedDataSet = SharedDataSet.create()
    const data = sharedDataSet.dataSet
    data.addAttribute({ id: "aId", name: "a" })
    data.addAttribute({ id: "bId", name: "b" })
    data.addCases([{ __id__: "ITEM0", aId: 1, bId: 2 }])
    data.validateCases()
    sharedModelManager?.addSharedModel(sharedDataSet)
    document.treeMonitor?.enableMonitoring()

    async function whenTreeManagerIsReady() {
      // wait for action/undo/redo to complete
      let timedOut = false
      try {
        await when(() => treeManager.activeHistoryEntries.length === 0, {timeout: 100})
      } catch (e) {
        timedOut = true
      }
      expect(timedOut).toBe(false)
      return timedOut
    }

    return { document, treeManager, whenTreeManagerIsReady, sharedModelManager, undoManager, sharedDataSet, data }
  }

  it("can undo/redo moving an attribute", async () => {
    const { data, whenTreeManagerIsReady, undoManager } = setupDocument()

    data.applyModelChange(
      () => data.moveAttribute("bId", { before: "aId" }),
      { undoStringKey: "Undo move attribute", redoStringKey: "Redo move attribute" })

    expect(data.attributes.map(attr => attr.name)).toEqual(["b", "a"])

    // wait for action to complete
    await whenTreeManagerIsReady()

    undoManager?.undo()

    // wait for undo to complete
    await whenTreeManagerIsReady()

    expect(data.attributes.map(attr => attr.name)).toEqual(["a", "b"])

    undoManager?.redo()

    // wait for redo to complete
    await whenTreeManagerIsReady()

    expect(data.attributes.map(attr => attr.name)).toEqual(["b", "a"])
  })

  it("can undo/redo setting case values", async () => {
    const { data, whenTreeManagerIsReady, undoManager } = setupDocument()

    data.applyModelChange(
      () => setCaseValuesWithCustomUndoRedo(data, [{ __id__: "ITEM0", aId: 2, bId: 3 }]),
      { undoStringKey: "Undo edit value", redoStringKey: "Redo edit value" })
    expect(data.getItem("ITEM0")).toEqual({ __id__: "ITEM0", aId: 2, bId: 3 })

    await whenTreeManagerIsReady()

    expect(undoManager?.undoEntry?.clientData).toBeDefined()
    expect(undoManager?.redoEntry?.clientData).toBeUndefined()

    undoManager?.undo()
    expect(data.getItem("ITEM0")).toEqual({ __id__: "ITEM0", aId: 1, bId: 2 })
    expect(undoManager?.undoEntry?.clientData).toBeUndefined()
    expect(undoManager?.redoEntry?.clientData).toBeDefined()

    undoManager?.redo()
    expect(data.getItem("ITEM0")).toEqual({ __id__: "ITEM0", aId: 2, bId: 3 })
    expect(undoManager?.undoEntry?.clientData).toBeDefined()
    expect(undoManager?.redoEntry?.clientData).toBeUndefined()
  })

  it("undoes and redoes the date order assumed for the first numeric date", async () => {
    const { data, whenTreeManagerIsReady, undoManager } = setupDocument()
    const attr = data.attrFromID("aId")!

    data.applyModelChange(
      () => setCaseValuesWithCustomUndoRedo(data, [{ __id__: "ITEM0", aId: "3/4/2026" }]),
      { undoStringKey: "Undo edit value", redoStringKey: "Redo edit value" })
    const assumed = attr.assumedDateOrder
    expect(assumed).toBeDefined()
    await whenTreeManagerIsReady()

    undoManager?.undo()
    await whenTreeManagerIsReady()
    expect(attr.assumedDateOrder).toBeUndefined()
    expect(data.getItem("ITEM0")).toEqual({ __id__: "ITEM0", aId: 1, bId: 2 })

    undoManager?.redo()
    await whenTreeManagerIsReady()
    expect(attr.assumedDateOrder).toBe(assumed)
  })

  it("undoes the date order assumed for numeric dates in new cases", async () => {
    const { data, whenTreeManagerIsReady, undoManager } = setupDocument()
    const attr = data.attrFromID("bId")!
    const newCases = [{ __id__: "ITEM1", bId: "3/4/2026" }]

    data.applyModelChange(() => {
      assumeDateOrdersFor(data, newCases)
      data.addCases(newCases)
    }, { undoStringKey: "Undo add case", redoStringKey: "Redo add case" })
    expect(attr.assumedDateOrder).toBeDefined()
    await whenTreeManagerIsReady()

    undoManager?.undo()
    await whenTreeManagerIsReady()
    expect(attr.assumedDateOrder).toBeUndefined()
  })

  // The forward setCaseValuesWithCustomUndoRedo edit can pass affectedAttributes to engage the
  // regrouping-skip optimization in setCaseValues. The custom undo/redo patch must persist that
  // list so undo/redo replays carry the optimization through to the inverse operation, which is
  // the more common workflow (edit → undo → redo) and where the perf win matters most.
  it("preserves affectedAttributes through undo/redo so the regrouping-skip optimization carries through", async () => {
    const { data, whenTreeManagerIsReady, undoManager } = setupDocument()

    // Both attributes live in the (only) child collection, so an edit to aId is a child-only
    // change and setCaseValues should call invalidateCases(false) — leaving needsRegrouping
    // unchanged at false.
    data.applyModelChange(
      () => setCaseValuesWithCustomUndoRedo(data, [{ __id__: "ITEM0", aId: 99 }], ["aId"]),
      { undoStringKey: "Undo edit value", redoStringKey: "Redo edit value" })
    expect(data.needsRegrouping).toBe(false)
    await whenTreeManagerIsReady()

    undoManager?.undo()
    await whenTreeManagerIsReady()
    expect(data.getItem("ITEM0")).toEqual({ __id__: "ITEM0", aId: 1, bId: 2 })
    expect(data.needsRegrouping).toBe(false)

    undoManager?.redo()
    await whenTreeManagerIsReady()
    expect(data.getItem("ITEM0")).toEqual({ __id__: "ITEM0", aId: 99, bId: 2 })
    expect(data.needsRegrouping).toBe(false)
  })

  it("can undo/redo inserting cases at the end", async () => {
    const { data, whenTreeManagerIsReady, undoManager } = setupDocument()

    expect(data.itemIds).toEqual(["ITEM0"])
    expect(data.itemInfoMap.size).toBe(1)

    data.applyModelChange(
      () => data.addCases([{ __id__: "ITEM1", aId: 3, bId: 4 }, { __id__: "ITEM2", aId: 5, bId: 6 }]),
      { undoStringKey: "Undo insert cases", redoStringKey: "Redo insert cases" })

    expect(data.itemIds).toEqual(["ITEM0", "ITEM1", "ITEM2"])
    expect(data.itemInfoMap.size).toBe(3)

    // wait for action to complete
    await whenTreeManagerIsReady()

    undoManager?.undo()

    // wait for undo to complete
    await whenTreeManagerIsReady()

    data.validateCases()
    expect(data.itemIds).toEqual(["ITEM0"])
    expect(data.itemInfoMap.size).toBe(1)

    undoManager?.redo()

    // wait for redo to complete
    await whenTreeManagerIsReady()

    data.validateCases()
    expect(data.itemIds).toEqual(["ITEM0", "ITEM1", "ITEM2"])
    expect(data.itemInfoMap.size).toBe(3)
    expect(data.getItem("ITEM0")).toEqual({ __id__: "ITEM0", aId: 1, bId: 2 })
    expect(data.getItem("ITEM1")).toEqual({ __id__: "ITEM1", aId: 3, bId: 4 })
    expect(data.getItem("ITEM2")).toEqual({ __id__: "ITEM2", aId: 5, bId: 6 })
  })

  it("can undo/redo inserting cases at the beginning", async () => {
    const { data, whenTreeManagerIsReady, undoManager } = setupDocument()

    expect(data.itemIds).toEqual(["ITEM0"])

    data.applyModelChange(
      () => data.addCases([{ __id__: "ITEM1", aId: 3, bId: 4 }, { __id__: "ITEM2", aId: 5, bId: 6 }],
                          { before: "ITEM0" }),
      { undoStringKey: "Undo insert cases", redoStringKey: "Redo insert cases" })

    expect(data.itemIds).toEqual(["ITEM1", "ITEM2", "ITEM0"])

    // wait for action to complete
    await whenTreeManagerIsReady()

    undoManager?.undo()

    // wait for undo to complete
    await whenTreeManagerIsReady()

    expect(data.itemIds).toEqual(["ITEM0"])

    undoManager?.redo()

    // wait for redo to complete
    await whenTreeManagerIsReady()

    expect(data.itemIds).toEqual(["ITEM1", "ITEM2", "ITEM0"])
    expect(data.getItem("ITEM0")).toEqual({ __id__: "ITEM0", aId: 1, bId: 2 })
    expect(data.getItem("ITEM1")).toEqual({ __id__: "ITEM1", aId: 3, bId: 4 })
    expect(data.getItem("ITEM2")).toEqual({ __id__: "ITEM2", aId: 5, bId: 6 })
  })

  it("can undo/redo deleting cases", async () => {
    const { data, whenTreeManagerIsReady, undoManager } = setupDocument()

    expect(data.itemIds).toEqual(["ITEM0"])

    data.applyModelChange(
      () => data.addCases([
        { __id__: "ITEM1", aId: 3, bId: 4 },
        { __id__: "ITEM2", aId: 5, bId: 6 },
        { __id__: "ITEM3", aId: 7, bId: 8 },
        { __id__: "ITEM4", aId: 9, bId: 10 },
        { __id__: "ITEM5", aId: 11, bId: 12 },
        { __id__: "ITEM6", aId: 13, bId: 14 },]),
      { undoStringKey: "Undo insert cases", redoStringKey: "Redo insert cases" })

    expect(data.itemIds).toEqual(["ITEM0", "ITEM1", "ITEM2", "ITEM3", "ITEM4", "ITEM5", "ITEM6"])

    removeCasesWithCustomUndoRedo(data, ["ITEM0", "ITEM2", "ITEM3", "ITEM4", "ITEM6"])

    // wait for action to complete
    await whenTreeManagerIsReady()

    expect(data.itemIds).toEqual(["ITEM1", "ITEM5"])

    undoManager?.undo()

    // wait for undo to complete
    await whenTreeManagerIsReady()

    expect(data.itemIds).toEqual(["ITEM0", "ITEM1", "ITEM2", "ITEM3", "ITEM4", "ITEM5", "ITEM6"])
    expect(data.getItem("ITEM0")).toEqual({ __id__: "ITEM0", aId: 1, bId: 2 })
    expect(data.getItem("ITEM2")).toEqual({ __id__: "ITEM2", aId: 5, bId: 6 })
    expect(data.getItem("ITEM4")).toEqual({ __id__: "ITEM4", aId: 9, bId: 10 })
    expect(data.getItem("ITEM6")).toEqual({ __id__: "ITEM6", aId: 13, bId: 14 })

    undoManager?.redo()

    // wait for redo to complete
    await whenTreeManagerIsReady()

    expect(data.itemIds).toEqual(["ITEM1", "ITEM5"])
  })

  it("undo of a delete restores the items in place when an earlier item is set aside", async () => {
    const { data, whenTreeManagerIsReady, undoManager } = setupDocument()

    data.applyModelChange(() => {
      data.addCases(["ITEM1", "ITEM2", "ITEM3", "ITEM4"].map((__id__, i) => ({ __id__, aId: i + 1, bId: 0 })))
      data.hideCasesOrItems(["ITEM1"])
    })
    await whenTreeManagerIsReady()
    expect(data.itemIds).toEqual(["ITEM0", "ITEM2", "ITEM3", "ITEM4"])

    removeCasesWithCustomUndoRedo(data, ["ITEM3"])
    await whenTreeManagerIsReady()
    expect(data.itemIds).toEqual(["ITEM0", "ITEM2", "ITEM4"])

    undoManager?.undo()
    await whenTreeManagerIsReady()
    expect(data.itemIds).toEqual(["ITEM0", "ITEM2", "ITEM3", "ITEM4"])
    expect(data._itemIds).toEqual(["ITEM0", "ITEM1", "ITEM2", "ITEM3", "ITEM4"])
  })

  it("undo of a delete restores several runs in place when the item after one is set aside", async () => {
    const { data, whenTreeManagerIsReady, undoManager } = setupDocument()

    const ids = ["ITEM1", "ITEM2", "ITEM3", "ITEM4", "ITEM5"]
    data.applyModelChange(() => {
      data.addCases(ids.map((__id__, i) => ({ __id__, aId: i + 1, bId: 0 })))
      data.hideCasesOrItems(["ITEM4"])
    })
    await whenTreeManagerIsReady()

    // two runs: ITEM2-ITEM3, restored before the set-aside ITEM4, and ITEM5, restored at the end
    removeCasesWithCustomUndoRedo(data, ["ITEM2", "ITEM3", "ITEM5"])
    await whenTreeManagerIsReady()
    expect(data._itemIds).toEqual(["ITEM0", "ITEM1", "ITEM4"])

    undoManager?.undo()
    await whenTreeManagerIsReady()
    expect(data._itemIds).toEqual(["ITEM0", "ITEM1", "ITEM2", "ITEM3", "ITEM4", "ITEM5"])

    undoManager?.redo()
    await whenTreeManagerIsReady()
    expect(data._itemIds).toEqual(["ITEM0", "ITEM1", "ITEM4"])
  })

  it("can undo/redo setting a formula on an attribute without a formula", async () => {
    const { data, whenTreeManagerIsReady, undoManager } = setupDocument()

    const attr = data.attrFromID("aId")!
    expect(attr.hasFormula).toBe(false)
    expect(data.getItem("ITEM0")).toEqual({ __id__: "ITEM0", aId: 1, bId: 2 })

    data.applyModelChange(
      () => setAttributeFormulaWithCustomUndoRedo(data, attr, "b * 10"),
      { undoStringKey: "Undo edit formula", redoStringKey: "Redo edit formula" })

    expect(attr.hasFormula).toBe(true)
    expect(attr.formula!.display).toBe("b * 10")

    await whenTreeManagerIsReady()

    // custom undo/redo patch should be present
    expect(undoManager?.undoEntry?.customPatches?.length).toBe(1)

    undoManager?.undo()

    await whenTreeManagerIsReady()

    // formula should be removed and original values restored
    expect(attr.hasFormula).toBe(false)
    expect(data.getItem("ITEM0")).toEqual({ __id__: "ITEM0", aId: 1, bId: 2 })

    undoManager?.redo()

    await whenTreeManagerIsReady()

    // formula should be re-applied
    expect(attr.hasFormula).toBe(true)
    expect(attr.formula!.display).toBe("b * 10")
  })

  it("does not use custom undo/redo when changing an existing formula", async () => {
    const { data, whenTreeManagerIsReady, undoManager } = setupDocument()

    const attr = data.attrFromID("aId")!

    // first, set a formula
    data.applyModelChange(
      () => setAttributeFormulaWithCustomUndoRedo(data, attr, "b * 10"),
      { undoStringKey: "Undo edit formula", redoStringKey: "Redo edit formula" })

    await whenTreeManagerIsReady()

    expect(attr.formula!.display).toBe("b * 10")

    // now change the formula — should not generate a custom patch
    data.applyModelChange(
      () => setAttributeFormulaWithCustomUndoRedo(data, attr, "b * 20"),
      { undoStringKey: "Undo edit formula", redoStringKey: "Redo edit formula" })

    expect(attr.formula!.display).toBe("b * 20")

    await whenTreeManagerIsReady()

    // no custom undo/redo patch for formula-to-formula change
    expect(undoManager?.undoEntry?.customPatches).toBeUndefined()

    undoManager?.undo()

    await whenTreeManagerIsReady()

    // formula should revert to the previous formula
    expect(attr.hasFormula).toBe(true)
    expect(attr.formula!.display).toBe("b * 10")

    undoManager?.redo()

    await whenTreeManagerIsReady()

    expect(attr.formula!.display).toBe("b * 20")
  })

  it("does not use custom undo/redo when clearing a formula", async () => {
    const { data, whenTreeManagerIsReady, undoManager } = setupDocument()

    const attr = data.attrFromID("aId")!

    // first, set a formula
    data.applyModelChange(
      () => setAttributeFormulaWithCustomUndoRedo(data, attr, "b * 10"),
      { undoStringKey: "Undo edit formula", redoStringKey: "Redo edit formula" })

    await whenTreeManagerIsReady()

    expect(attr.hasFormula).toBe(true)

    // clear the formula — should not generate a custom patch
    data.applyModelChange(
      () => setAttributeFormulaWithCustomUndoRedo(data, attr, ""),
      { undoStringKey: "Undo edit formula", redoStringKey: "Redo edit formula" })

    expect(attr.hasFormula).toBe(false)

    await whenTreeManagerIsReady()

    // no custom undo/redo patch for clearing a formula
    expect(undoManager?.undoEntry?.customPatches).toBeUndefined()

    undoManager?.undo()

    await whenTreeManagerIsReady()

    // formula should be restored
    expect(attr.hasFormula).toBe(true)
    expect(attr.formula!.display).toBe("b * 10")
  })

  it("can undo/redo setting a formula and renaming the attribute in one action", async () => {
    const { data, whenTreeManagerIsReady, undoManager } = setupDocument()

    const attr = data.attrFromID("aId")!
    expect(attr.name).toBe("a")
    expect(attr.hasFormula).toBe(false)
    expect(data.getItem("ITEM0")).toEqual({ __id__: "ITEM0", aId: 1, bId: 2 })

    data.applyModelChange(
      () => setAttributeFormulaWithCustomUndoRedo(data, attr, "b * 10", "renamed"),
      { undoStringKey: "Undo edit formula", redoStringKey: "Redo edit formula" })

    expect(attr.hasFormula).toBe(true)
    expect(attr.formula!.display).toBe("b * 10")
    expect(attr.name).toBe("renamed")

    await whenTreeManagerIsReady()

    undoManager?.undo()

    await whenTreeManagerIsReady()

    // formula should be removed, values and name restored
    expect(attr.hasFormula).toBe(false)
    expect(attr.name).toBe("a")
    expect(data.getItem("ITEM0")).toEqual({ __id__: "ITEM0", aId: 1, bId: 2 })

    undoManager?.redo()

    await whenTreeManagerIsReady()

    // formula and name should be re-applied
    expect(attr.hasFormula).toBe(true)
    expect(attr.formula!.display).toBe("b * 10")
    expect(attr.name).toBe("renamed")
  })

  describe("undoing set-asides after a plugin changes the set-aside list", () => {
    function setupItems() {
      const setup = setupDocument()
      setup.data.addCases(["ITEM1", "ITEM2", "ITEM3", "ITEM4"].map((__id__, i) => ({ __id__, aId: i + 2, bId: i })))
      setup.data.validateCases()
      return setup
    }
    // the set-aside items, after checking that the shown items agree with them
    const setAside = (data: ReturnType<typeof setupDocument>["data"]) => {
      const ids = Array.from(data.setAsideItemIds)
      expect(data.items.map(({ __id__ }) => __id__)).toEqual(data._itemIds.filter(id => !ids.includes(id)))
      ids.forEach(id => expect(data.isItemSetAside(id)).toBe(true))
      return ids
    }

    it("skips an item a plugin deleted, and undoes and redoes the others by id", async () => {
      const { data, whenTreeManagerIsReady, undoManager } = setupItems()
      addSetAsideCases(data, ["ITEM4"])
      await whenTreeManagerIsReady()
      addSetAsideCases(data, ["ITEM1"])
      await whenTreeManagerIsReady()
      expect(setAside(data)).toEqual(["ITEM4", "ITEM1"])

      // a plugin deletes a case along with its set-aside item, which can't be undone; as a plugin's delete does,
      // it keeps the redo list
      data.applyModelChange(() => {
        data.showHiddenCasesAndItems(["ITEM4"])
        data.removeCases(["ITEM0", "ITEM4"])
      }, { keepRedo: true })
      await whenTreeManagerIsReady()
      expect(setAside(data)).toEqual(["ITEM1"])

      undoManager?.undo()
      await whenTreeManagerIsReady()
      expect(setAside(data)).toEqual([])
      undoManager?.undo()
      await whenTreeManagerIsReady()
      expect(setAside(data)).toEqual([])

      // redo doesn't set the deleted item aside again
      undoManager?.redo()
      await whenTreeManagerIsReady()
      expect(setAside(data)).toEqual([])
      undoManager?.redo()
      await whenTreeManagerIsReady()
      expect(setAside(data)).toEqual(["ITEM1"])
    })

    it("undoes the user's set-aside after a plugin restored an earlier one", async () => {
      const { data, whenTreeManagerIsReady, undoManager } = setupItems()
      addSetAsideCases(data, ["ITEM2"])
      await whenTreeManagerIsReady()
      addSetAsideCases(data, ["ITEM3"])
      await whenTreeManagerIsReady()
      // a plugin's restore, which can't be undone
      restoreSetAsideCases(data, ["ITEM2"], false)
      await whenTreeManagerIsReady()
      expect(setAside(data)).toEqual(["ITEM3"])

      undoManager?.undo()
      await whenTreeManagerIsReady()
      expect(setAside(data)).toEqual([])
    })

    it("redoes a restore without setting aside an item deleted since", async () => {
      const { data, whenTreeManagerIsReady, undoManager } = setupItems()
      addSetAsideCases(data, ["ITEM2", "ITEM3"])
      await whenTreeManagerIsReady()
      restoreSetAsideCases(data)
      await whenTreeManagerIsReady()
      undoManager?.undo()
      await whenTreeManagerIsReady()
      expect(setAside(data)).toEqual(["ITEM2", "ITEM3"])
      // a plugin deletes a case along with its set-aside item, keeping the redo list as a plugin's delete does
      data.applyModelChange(() => {
        data.showHiddenCasesAndItems(["ITEM3"])
        data.removeCases(["ITEM3"])
      }, { keepRedo: true })
      await whenTreeManagerIsReady()
      undoManager?.redo()
      await whenTreeManagerIsReady()
      expect(setAside(data)).toEqual([])
      undoManager?.undo()
      await whenTreeManagerIsReady()
      expect(setAside(data)).toEqual(["ITEM2"])
    })

    it("adds no undo entry for a set-aside that changes nothing", async () => {
      const { data, whenTreeManagerIsReady, undoManager } = setupItems()
      addSetAsideCases(data, ["ITEM2"])
      await whenTreeManagerIsReady()
      const entry = undoManager?.undoEntry
      expect(entry).toBeDefined()
      addSetAsideCases(data, ["ITEM2"])
      await whenTreeManagerIsReady()
      expect(undoManager?.undoEntry).toBe(entry)
    })

    it("undoes and redoes the user's restore by id", async () => {
      const { data, whenTreeManagerIsReady, undoManager } = setupItems()
      addSetAsideCases(data, ["ITEM2", "ITEM3"])
      await whenTreeManagerIsReady()
      restoreSetAsideCases(data)
      await whenTreeManagerIsReady()
      expect(setAside(data)).toEqual([])
      // a plugin sets another item aside, which can't be undone
      addSetAsideCases(data, ["ITEM1"], false)
      await whenTreeManagerIsReady()

      undoManager?.undo()
      await whenTreeManagerIsReady()
      expect(setAside(data)).toEqual(["ITEM1", "ITEM2", "ITEM3"])
      undoManager?.redo()
      await whenTreeManagerIsReady()
      expect(setAside(data)).toEqual(["ITEM1"])
    })
  })

  describe("undoing a sort after changes that can't be undone", () => {
    // ITEM0 is a=1, b=2; I1, I2, I3 are a=2/0/1, b=x2/x0/x1 unless other b values are given
    function setupSorted(bValues = ["x2", "x0", "x1"]) {
      const setup = setupDocument()
      const { data } = setup
      data.addCases([
        { __id__: "I1", aId: 2, bId: bValues[0] }, { __id__: "I2", aId: 0, bId: bValues[1] },
        { __id__: "I3", aId: 1, bId: bValues[2] }
      ])
      data.validateCases()
      return setup
    }
    // each item's id with its values, read without validating the cases first
    const rows = (data: ReturnType<typeof setupDocument>["data"]) =>
      data._itemIds.map(id => `${id}:${data.getStrValue(id, "aId")}/${data.getStrValue(id, "bId")}`)

    it("keeps each item's values when a plugin reordered items in between", async () => {
      const { data, whenTreeManagerIsReady, undoManager } = setupSorted()
      const before = rows(data)
      sortItemsWithCustomUndoRedo(data, "aId")
      await whenTreeManagerIsReady()
      expect(rows(data)).toEqual(["I2:0/x0", "ITEM0:1/2", "I3:1/x1", "I1:2/x2"])

      // a plugin's move, which can't be undone
      data.applyModelChange(() => data.moveItems(["I1"], { before: "I2" }))
      await whenTreeManagerIsReady()
      expect(undoManager?.undoEntry?.clientData?.undoStringKey).toBe("DG.Undo.caseTable.sortCases")

      undoManager?.undo()
      await whenTreeManagerIsReady()
      expect(rows(data)).toEqual(before)
      data.validateCases()
      expect(data.items.map(({ __id__ }) => data.getStrValue(__id__, "bId"))).toEqual(["2", "x2", "x0", "x1"])

      undoManager?.redo()
      await whenTreeManagerIsReady()
      expect(rows(data)).toEqual(["I2:0/x0", "ITEM0:1/2", "I3:1/x1", "I1:2/x2"])
    })

    it("restores the order with no change in between, and again after a redo", async () => {
      const { data, whenTreeManagerIsReady, undoManager } = setupSorted()
      const before = rows(data)
      sortItemsWithCustomUndoRedo(data, "aId", "descending")
      await whenTreeManagerIsReady()
      const sorted = rows(data)
      expect(sorted).toEqual(["I1:2/x2", "ITEM0:1/2", "I3:1/x1", "I2:0/x0"])
      for (let i = 0; i < 2; ++i) {
        undoManager?.undo()
        await whenTreeManagerIsReady()
        expect(rows(data)).toEqual(before)
        undoManager?.redo()
        await whenTreeManagerIsReady()
        expect(rows(data)).toEqual(sorted)
      }
    })

    it("restores a set-aside item to its place", async () => {
      const { data, whenTreeManagerIsReady, undoManager } = setupSorted()
      data.hideCasesOrItems(["I2"])
      data.validateCases()
      const before = rows(data)
      sortItemsWithCustomUndoRedo(data, "aId")
      await whenTreeManagerIsReady()
      data.applyModelChange(() => data.moveItems(["ITEM0"]))
      await whenTreeManagerIsReady()

      undoManager?.undo()
      await whenTreeManagerIsReady()
      expect(rows(data)).toEqual(before)
      data.validateCases()
      expect(data.items.map(({ __id__ }) => __id__)).toEqual(["ITEM0", "I1", "I3"])
    })

    it("keeps each item's values in a hierarchical data set", async () => {
      const { data, whenTreeManagerIsReady, undoManager } = setupSorted(["x", "x", "x"])
      // b's values group the items: ITEM0 alone, the x items together
      data.applyModelChange(() => data.moveAttributeToNewCollection("bId"))
      await whenTreeManagerIsReady()
      data.validateCases()
      const before = rows(data)
      sortItemsWithCustomUndoRedo(data, "aId")
      await whenTreeManagerIsReady()
      // the x items are sorted within their parent case
      expect(rows(data)).toEqual(["ITEM0:1/2", "I2:0/x", "I3:1/x", "I1:2/x"])
      data.applyModelChange(() => data.moveItems(["I1"], { before: "ITEM0" }))
      await whenTreeManagerIsReady()

      undoManager?.undo()
      await whenTreeManagerIsReady()
      data.validateCases()
      expect(rows(data)).toEqual(before)
    })

    it("skips items deleted since and puts items added since at the end", async () => {
      const { data, whenTreeManagerIsReady, undoManager } = setupSorted()
      sortItemsWithCustomUndoRedo(data, "aId")
      await whenTreeManagerIsReady()

      data.applyModelChange(() => {
        data.removeCases(["I3"])
        data.addCases([{ __id__: "I4", aId: -1, bId: "x4" }], { before: "I2" })
      })
      await whenTreeManagerIsReady()

      undoManager?.undo()
      await whenTreeManagerIsReady()
      expect(rows(data)).toEqual(["ITEM0:1/2", "I1:2/x2", "I2:0/x0", "I4:-1/x4"])
    })
  })
})
