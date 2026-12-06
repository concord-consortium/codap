import { reaction } from "mobx"
import {applyPatch, Instance, recordPatches, types} from "mobx-state-tree"
import { DataSet, toCanonical } from "../../../models/data/data-set"
import {DataSetMetadata} from "../../../models/shared/data-set-metadata"
import { defaultSelectedColor, defaultSelectedStroke, missingColor } from "../../../utilities/color-utils"
import { getScaleThresholds } from "../../data-display/components/legend/choropleth-legend/choropleth-legend"
import { kMain, kOther } from "../../data-display/data-display-types"
import { matchCirclesToData } from "../../data-display/data-display-utils"
import {GraphDataConfigurationModel, isGraphDataConfigurationModel} from "./graph-data-configuration-model"

const TreeModel = types.model("Tree", {
  data: DataSet,
  metadata: DataSetMetadata,
  config: GraphDataConfigurationModel
})

let tree: Instance<typeof TreeModel>

// Adds two extra attributes and 50 extra cases used by tests that need enough categories to
// exercise clamping/bucketing. Kept out of the shared beforeEach so the rest of this file's tests
// still see exactly the 3-case dataset from the outer beforeEach.
function addSwapFixture(aTree: Instance<typeof TreeModel>) {
  aTree.data.addAttribute({ id: "lowId", name: "low" })
  aTree.data.addAttribute({ id: "hiId", name: "hi" })
  const swapRows: any[] = []
  for (let i = 0; i < 50; i++) {
    swapRows.push({ __id__: `s${i}`, low: i % 2 === 0 ? "A" : "B", hi: `v${i}` })
  }
  aTree.data.addCases(toCanonical(aTree.data, swapRows))
}

describe("DataConfigurationModel", () => {
  beforeEach(() => {
    tree = TreeModel.create({
      data: {},
      metadata: {},
      config: {}
    })
    tree.data.addAttribute({ id: "nId", name: "n" })
    tree.data.addAttribute({ id: "xId", name: "x" })
    tree.data.addAttribute({ id: "yId", name: "y" })
    tree.metadata.setData(tree.data)
    tree.data.addCases(toCanonical(tree.data, [
      { __id__: "c1", n: "n1", x: 1, y: 1 },
      { __id__: "c2", x: 2 },
      { __id__: "c3", n: "n3", y: 3 }
    ]))
  })

  const caseIdFromItemId = (itemId: string) => tree.data.getItemChildCaseId(itemId)
  const caseIdsFromItemIds = (itemIds: string[]) => itemIds.map(caseIdFromItemId)

  it("behaves as expected when empty", () => {
    const config = tree.config
    expect(config.attributeID('caption')).toBe('')
    expect(config.attributeID("x")).toBe('')
    expect(config.attributeID("y")).toBe('')
    expect(config.attributeID("caption")).toEqual('')
    expect(config.attributeType("x")).toBeUndefined()
    expect(config.attributeType("caption")).toBeUndefined()
    expect(config.places).toEqual([])
    expect(config.attributes).toEqual([])
    expect(config.uniqueAttributes).toEqual([])
    expect(config.tipAttributes).toEqual([])
    expect(config.uniqueTipAttributes).toEqual([])
    expect(config.getCaseDataArray(0)).toEqual([])
    expect(isGraphDataConfigurationModel(config)).toBe(true)
  })

  it("behaves as expected with empty/case plot", () => {
    const config = tree.config
    config.setDataset(tree.data, tree.metadata)
    expect(config.attributeID('caption')).toBe("nId")
    expect(config.attributeID("x")).toBe("")
    expect(config.attributeID("y")).toBe("")
    expect(config.attributeID("caption")).toBe("nId")
    expect(config.attributeType("x")).toBeUndefined()
    expect(config.attributeType("caption")).toBe("categorical")
    expect(config.places).toEqual(["caption"])
    expect(config.attributes).toEqual(["nId"])
    expect(config.uniqueAttributes).toEqual(["nId"])
    expect(config.tipAttributes).toEqual([{attributeID: "nId", role: "caption"}])
    expect(config.uniqueTipAttributes).toEqual([{attributeID: "nId", role: "caption"}])
    expect(config.getCaseDataArray(0)).toEqual([
      {plotNum: 0, caseID: caseIdFromItemId("c1")},
      {plotNum: 0, caseID: caseIdFromItemId("c2")},
      {plotNum: 0, caseID: caseIdFromItemId("c3")}
    ])
  })

  describe("categories limit normalization (resize performance)", () => {
    beforeEach(() => {
      addSwapFixture(tree)
    })

    const sweepAxisLengths = (config: typeof tree.config, from: number, to: number) => {
      const kFontHeight = 12
      for (let axisLength = from; axisLength <= to; axisLength += kFontHeight) {
        config.setNumberOfCategoriesLimitForRole("x", Math.floor(axisLength / kFontHeight))
      }
    }

    it("does not invalidate subplot caches for limits that cannot change the result", () => {
      const config = tree.config
      config.setDataset(tree.data, tree.metadata)
      config.setAttribute("x", { attributeID: "nId" })
      const primeCaches = config.caseDataWithSubPlot  // prime the caches
      expect(primeCaches.length).toBeGreaterThan(0)

      const spies = [
        jest.spyOn(config.subPlotCases, "invalidateAll"),
        jest.spyOn(config.casesByCellIndex, "invalidateAll"),
        jest.spyOn(config.cellIndexer, "invalidateAll"),
        jest.spyOn(config.cellMap, "invalidateAll")
      ]

      // every limit in this sweep is far larger than the handful of categories, so none of them
      // can affect the plotted result
      sweepAxisLengths(config, 300, 600)

      spies.forEach(spy => {
        expect(spy).not.toHaveBeenCalled()
        spy.mockRestore()
      })
    })

    it("does not invalidate the category arrays for limits that cannot change the result", () => {
      const config = tree.config
      config.setDataset(tree.data, tree.metadata)
      config.setAttribute("x", { attributeID: "nId" })
      expect(config.categoryArrayForAttrRole("x").length).toBeGreaterThan(0)  // prime the cache

      const categorySpy = jest.spyOn(config.categoryArrayForAttrRole, "invalidate")

      // every limit in this sweep is far larger than the handful of categories, so none of them
      // can affect the category array, and recomputing it is O(cases)
      sweepAxisLengths(config, 300, 600)

      expect(categorySpy).not.toHaveBeenCalled()
      categorySpy.mockRestore()
    })

    it("invalidates when the effective limit actually changes", () => {
      const config = tree.config
      config.setDataset(tree.data, tree.metadata)
      config.setAttribute("x", { attributeID: "nId" })
      config.setNumberOfCategoriesLimitForRole("x", 10)  // above the category count: a no-op

      const subPlotSpy = jest.spyOn(config.subPlotCases, "invalidateAll")
      config.setNumberOfCategoriesLimitForRole("x", 1)   // below it: a real clamp
      expect(subPlotSpy).toHaveBeenCalled()
      subPlotSpy.mockRestore()
    })

    it("keeps the clamp when a higher-cardinality attribute replaces a lower-cardinality one", () => {
      const config = tree.config
      config.setDataset(tree.data, tree.metadata)
      config.setAttribute("x", { attributeID: "lowId" })
      // the limit can be set before the new attribute is assigned
      config.setNumberOfCategoriesLimitForRole("x", 10)
      config.setAttribute("x", { attributeID: "hiId" })

      // the stored limit must still be the raw 10, so the 50-category attribute is clamped
      expect(config.numberOfCategoriesLimitByRole.get("x")).toBe(10)
      expect(config.categoryArrayForAttrRole("x").length).toBe(10)
    })

    it("treats only a positive limit below the category count as effective", () => {
      const config = tree.config
      config.setDataset(tree.data, tree.metadata)
      config.setAttribute("x", { attributeID: "hiId" })
      expect(config.unclampedCategoryCountForAttrRole("x")).toBe(50)
      expect(config.effectiveCategoriesLimitForRole("x", 50)).toBeUndefined()
      expect(config.effectiveCategoriesLimitForRole("x", 49)).toBe(49)
      expect(config.effectiveCategoriesLimitForRole("x", 0)).toBeUndefined()
      expect(config.effectiveCategoriesLimitForRole("x", -1)).toBeUndefined()
      expect(config.effectiveCategoriesLimitForRole("x", NaN)).toBeUndefined()
      expect(config.effectiveCategoriesLimitForRole("x", undefined)).toBeUndefined()
    })

    it("clamps the category array without shortening the unclamped categories it is built from", () => {
      const config = tree.config
      config.setDataset(tree.data, tree.metadata)
      config.setAttribute("x", { attributeID: "hiId" })
      const present = config.presentCategoriesForAttrRole("x")
      expect(present.length).toBe(50)

      config.setNumberOfCategoriesLimitForRole("x", 10)
      expect(config.categoryArrayForAttrRole("x").length).toBe(10)
      expect(config.presentCategoriesForAttrRole("x")).toBe(present)
      expect(present.length).toBe(50)
      expect(present).not.toContain(kOther)
      expect(config.unclampedCategoryCountForAttrRole("x")).toBe(50)

      // clearing the limit restores every category
      config.setNumberOfCategoriesLimitForRole("x", undefined)
      expect(config.categoryArrayForAttrRole("x")).toEqual(present)
    })

    it("still applies a limit smaller than the number of categories", () => {
      const config = tree.config
      config.setDataset(tree.data, tree.metadata)
      config.setAttribute("x", { attributeID: "nId" })

      const allCategories = config.categoryArrayForAttrRole("x")
      expect(allCategories.length).toBeGreaterThan(1)

      config.setNumberOfCategoriesLimitForRole("x", 1)
      expect(config.categoryArrayForAttrRole("x")).toEqual([kOther])

      config.setNumberOfCategoriesLimitForRole("x", allCategories.length)
      expect(config.categoryArrayForAttrRole("x")).toEqual(allCategories)
    })
  })

  it("behaves as expected with dot chart on x axis", () => {
    const config = tree.config
    config.setDataset(tree.data, tree.metadata)
    config.setAttribute("x", { attributeID: "nId" })
    expect(config.attributeID('caption')).toBe("nId")
    expect(config.attributeID("x")).toBe("nId")
    expect(config.attributeID("y")).toBe("")
    expect(config.attributeID("caption")).toBe("nId")
    expect(config.attributeType("x")).toBe("categorical")
    expect(config.attributeType("caption")).toBe("categorical")
    expect(config.rolesForAttribute("nId")).toEqual(["x"])
    expect(config.categoricalAttrCount).toBe(1)
    expect(config.places).toEqual(["x", "caption"])
    expect(config.attributes).toEqual(["nId", "nId"])
    expect(config.uniqueAttributes).toEqual(["nId"])
    expect(config.tipAttributes).toEqual([{attributeID: "nId", role: "x"},
      {attributeID: "nId", role: "caption"}])
    expect(config.uniqueTipAttributes).toEqual([{attributeID: "nId", role: "caption"}])
    expect(config.getCaseDataArray(0)).toEqual([
      {plotNum: 0, caseID: caseIdFromItemId("c1")},
      {plotNum: 0, caseID: caseIdFromItemId("c3")}
    ])
  })

  it("checks every case again when an edit changes a plotted date attribute's order", () => {
    const config = tree.config
    tree.data.addAttribute({ id: "dId", name: "d", assumedDateOrder: "mdy" })
    // tied evidence, so the assumption reads the column month-first: 13/3/2026 isn't a date
    tree.data.setCaseValues([{ __id__: "c1", dId: "3/4/2026" }, { __id__: "c2", dId: "3/14/2026" },
      { __id__: "c3", dId: "13/3/2026" }])
    config.setDataset(tree.data, tree.metadata)
    config.setAttribute("x", { attributeID: "dId" })
    const plotted = () => config.getCaseDataArray(0).map(({ caseID }) => caseID)
    expect(plotted()).toEqual(caseIdsFromItemIds(["c1", "c2"]))
    // a second day-first value makes the column day-first, so 3/14/2026 is no longer a date and 13/3/2026 is
    tree.data.setCaseValues([{ __id__: caseIdFromItemId("c1")!, dId: "15/3/2026" }], ["dId"])
    expect(tree.data.attrFromID("dId")!.dateOrder).toBe("dmy")
    expect(plotted()).toEqual(caseIdsFromItemIds(["c1", "c3"]))
  })

  it("checks every case again when an edit changes the order of an additional y attribute", () => {
    const config = tree.config
    tree.data.addAttribute({ id: "dId", name: "d", assumedDateOrder: "mdy" })
    tree.data.setCaseValues([{ __id__: "c1", dId: "3/4/2026" }, { __id__: "c2", dId: "3/14/2026" },
      { __id__: "c3", dId: "13/3/2026" }])
    tree.data.setCaseValues([{ __id__: "c3", xId: 3 }])
    config.setDataset(tree.data, tree.metadata)
    config.setAttribute("x", { attributeID: "xId" })
    config.setAttribute("y", { attributeID: "xId" })
    config.addYAttribute({ attributeID: "dId" })
    const plotted = () => config.getCaseDataArray(1).map(({ caseID }) => caseID)
    expect(plotted()).toEqual(caseIdsFromItemIds(["c1", "c2"]))
    tree.data.setCaseValues([{ __id__: caseIdFromItemId("c1")!, dId: "15/3/2026" }], ["dId"])
    expect(plotted()).toEqual(caseIdsFromItemIds(["c1", "c3"]))
  })

  it("behaves as expected with dot plot on x axis", () => {
    const config = tree.config
    config.setDataset(tree.data, tree.metadata)
    config.setAttribute("x", { attributeID: "xId" })
    expect(config.attributeID('caption')).toBe("nId")
    expect(config.attributeID("x")).toBe("xId")
    expect(config.attributeID("y")).toBe("")
    expect(config.attributeID("caption")).toBe("nId")
    expect(config.attributeType("x")).toBe("numeric")
    expect(config.attributeType("caption")).toBe("categorical")
    expect(config.rolesForAttribute("xId")).toEqual(["x"])
    expect(config.places).toEqual(["x", "caption"])
    expect(config.attributes).toEqual(["xId", "nId"])
    expect(config.uniqueAttributes).toEqual(["xId", "nId"])
    expect(config.tipAttributes).toEqual([{attributeID: "xId", role: "x"},
      {attributeID: "nId", role: "caption"}])
    expect(config.uniqueTipAttributes).toEqual([{attributeID: "xId", role: "x"},
      {attributeID: "nId", role: "caption"}])
    expect(config.getCaseDataArray(0)).toEqual([
      {plotNum: 0, caseID: caseIdFromItemId("c1")},
      {plotNum: 0, caseID: caseIdFromItemId("c2")}
    ])
  })

  it("plottedAttributeIDs includes 2nd-y and y2 attributes that uniqueAttributes omits", () => {
    const config = tree.config
    config.setDataset(tree.data, tree.metadata)
    tree.data.addAttribute({ id: "y2Id", name: "y2" })
    tree.data.addAttribute({ id: "yRightId", name: "yRight" })
    config.setAttribute("x", { attributeID: "xId" })
    config.setAttribute("y", { attributeID: "yId" })
    config.addYAttribute({ attributeID: "y2Id" })          // 2nd attribute on the left y axis
    config.setY2Attribute({ attributeID: "yRightId" })     // right (y2) vertical axis attribute

    // uniqueAttributes omits the 2nd left-y attribute and the rightNumeric (y2) attribute
    expect(config.uniqueAttributes).not.toContain("y2Id")
    expect(config.uniqueAttributes).not.toContain("yRightId")

    // plottedAttributeIDs includes x, first-y, 2nd-y, and y2, with no duplicates
    expect(config.plottedAttributeIDs).toContain("xId")
    expect(config.plottedAttributeIDs).toContain("yId")
    expect(config.plottedAttributeIDs).toContain("y2Id")
    expect(config.plottedAttributeIDs).toContain("yRightId")
    expect(config.plottedAttributeIDs.length).toBe(new Set(config.plottedAttributeIDs).size)
  })

  it("setAttributeTypeOfAttribute retypes the chosen one of several left-axis attributes", () => {
    const config = tree.config
    config.setDataset(tree.data, tree.metadata)
    tree.data.addAttribute({ id: "y2Id", name: "y2" })
    config.setAttribute("x", { attributeID: "xId" })
    config.setAttribute("y", { attributeID: "yId" })
    config.addYAttribute({ attributeID: "y2Id" })          // 2nd attribute on the left y axis

    config.setAttributeTypeOfAttribute("y", "y2Id", "categorical")
    expect(config.yAttributeDescriptions[1].type).toBe("categorical")
    expect(config.yAttributeDescriptions[0].type).not.toBe("categorical")

    config.setAttributeTypeOfAttribute("y", "yId", "categorical")
    expect(config.yAttributeDescriptions[0].type).toBe("categorical")

    // other roles have a single attribute
    config.setAttributeTypeOfAttribute("x", "xId", "categorical")
    expect(config.attributeType("x")).toBe("categorical")
  })

  it("behaves as expected with scatter plot and explicit caption attribute", () => {
    const config = tree.config
    config.setDataset(tree.data, tree.metadata)
    config.setAttribute("x", { attributeID: "xId" })
    config.setAttribute("y", { attributeID: "yId" })
    config.setAttribute("caption", { attributeID: "nId" })
    expect(config.attributeID('caption')).toBe("nId")
    expect(config.attributeID("x")).toBe("xId")
    expect(config.attributeID("y")).toBe("yId")
    expect(config.attributeID("caption")).toBe("nId")
    expect(config.attributeType("x")).toBe("numeric")
    expect(config.attributeType("y")).toBe("numeric")
    expect(config.rolesForAttribute("xId")).toEqual(["x"])
    expect(config.rolesForAttribute("yId")).toEqual(["y"])
    expect(config.attributeType("caption")).toBe("categorical")
    expect(config.places).toEqual(["x", "caption", "y"])
    expect(config.attributes).toEqual(["xId", "nId", "yId"])
    expect(config.uniqueAttributes).toEqual(["xId", "nId", "yId"])
    expect(config.tipAttributes).toEqual([{attributeID: "xId", role: "x"},
      {attributeID: "yId", role: "y"}, {attributeID: "nId", role: "caption"}])
    expect(config.uniqueTipAttributes).toEqual([{attributeID: "xId", role: "x"},
      {attributeID: "yId", role: "y"}, {attributeID: "nId", role: "caption"}])
    expect(config.getCaseDataArray(0)).toEqual([{plotNum: 0, caseID: caseIdFromItemId("c1")}])

    // behaves as expected after adding "x" as an additional y attribute
    config.addYAttribute({ attributeID: "xId" })
    expect(config.attributeID("y")).toBe("yId")
    expect(config.yAttributeIDs).toEqual(["yId", "xId"])
    config.removeAttributeFromRole("yPlus", "xId")
    expect(config.yAttributeIDs).toEqual(["yId"])

    // behaves as expected after adding "x" as right y attribute
    config.setY2Attribute({ attributeID: "xId" })
    expect(config.attributeID("y")).toBe("yId")
    expect(config.yAttributeIDs).toEqual(["yId", "xId"])
    config.removeAttributeFromRole("rightNumeric", "xId")
    expect(config.yAttributeIDs).toEqual(["yId"])

    // behaves as expected after removing x-axis attribute
    config.removeAttributeFromRole("x", "xId")
    expect(config.attributeID('caption')).toBe("nId")
    expect(config.attributeID("x")).toBe("")
    expect(config.attributeID("y")).toBe("yId")
    expect(config.attributeID("caption")).toBe("nId")
    expect(config.attributeType("x")).toBeUndefined()
    expect(config.attributeType("y")).toBe("numeric")
    expect(config.attributeType("caption")).toBe("categorical")
    expect(config.places).toEqual(["caption", "y"])
    expect(config.attributes).toEqual(["nId", "yId"])
    expect(config.uniqueAttributes).toEqual(["nId", "yId"])
    expect(config.tipAttributes).toEqual([{attributeID: "yId", role: "y"},
      {attributeID: "nId", role: "caption"}])
    expect(config.uniqueTipAttributes).toEqual([{attributeID: "yId", role: "y"},
      {attributeID: "nId", role: "caption"}])
    expect(config.getCaseDataArray(0)).toEqual([
      {plotNum: 0, caseID: caseIdFromItemId("c1")},
      {plotNum: 0, caseID: caseIdFromItemId("c3")}
    ])

    // updates cases when values change
    tree.data.setCaseValues([{ __id__: "c2", "yId": 2 }])
    expect(config.getCaseDataArray(0)).toEqual([
      {plotNum: 0, caseID: caseIdFromItemId("c1")},
      {plotNum: 0, caseID: caseIdFromItemId("c2")},
      {plotNum: 0, caseID: caseIdFromItemId("c3")}
    ])

    // triggers observers when values change
    const trigger = jest.fn()
    reaction(
      () => config.casesChangeCount,
      () => trigger(),
      { name: "GraphDataConfigurationTest.casesChangeCount reaction" })
    expect(trigger).not.toHaveBeenCalled()
    tree.data.setCaseValues([{ __id__: "c2", "yId": "" }])
    expect(trigger).toHaveBeenCalled()
    expect(config.getCaseDataArray(0)).toEqual([
      {plotNum: 0, caseID: caseIdFromItemId("c1")},
      {plotNum: 0, caseID: caseIdFromItemId("c3")}
    ])
    trigger.mockClear()
    tree.data.setCaseValues([{ __id__: "c2", "yId": "2" }])
    expect(trigger).toHaveBeenCalled()
    expect(config.getCaseDataArray(0)).toEqual([
      {plotNum: 0, caseID: caseIdFromItemId("c1")},
      {plotNum: 0, caseID: caseIdFromItemId("c2")},
      {plotNum: 0, caseID: caseIdFromItemId("c3")}
    ])
  })

  it("selection behaves as expected", () => {
    const config = tree.config
    config.setAttribute("x", { attributeID: "xId" })
    expect(config.selection.length).toBe(0)

    config.setDataset(tree.data, tree.metadata)
    tree.data.selectAll()
    expect(config.selection.length).toBe(2)

    config.setAttribute("x", { attributeID: "xId" })
    expect(config.selection.length).toBe(2)

    const selectionReaction = jest.fn()
    const disposer = reaction(
      () => config.selection,
      () => selectionReaction(),
      { name: "GraphDataConfigurationTest selectionReaction" })
    expect(selectionReaction).toHaveBeenCalledTimes(0)
    config.setAttribute("y", { attributeID: "yId" })
    expect(config.selection.length).toBe(1)
    expect(selectionReaction).toHaveBeenCalledTimes(1)
    disposer()
  })

  describe("category selection caching (caseIdsForCategory / allCasesForCategoryAreSelected)", () => {
    const setupLegend = () => {
      const config = tree.config
      config.setDataset(tree.data, tree.metadata)
      // clean categorical cases, each with an x value so none are filtered out as non-plottable
      tree.data.addCases(toCanonical(tree.data, [
        { __id__: "d1", n: "a", x: 1 },
        { __id__: "d2", n: "a", x: 2 },
        { __id__: "d3", n: "b", x: 3 }
      ]))
      config.setAttribute("x", { attributeID: "xId" })
      config.setAttribute("legend", { attributeID: "nId" })
      return { config, d1: caseIdFromItemId("d1")!, d2: caseIdFromItemId("d2")!, d3: caseIdFromItemId("d3")! }
    }

    it("caseIdsForCategory groups cases by legend value", () => {
      const { config, d1, d2, d3 } = setupLegend()
      expect([...config.caseIdsForCategory("a")].sort()).toEqual([d1, d2].sort())
      expect(config.caseIdsForCategory("b")).toEqual([d3])
      expect(config.caseIdsForCategory("nonexistent")).toEqual([])
    })

    it("caseIdsForCategory leaves out cases the graph doesn't plot", () => {
      // the legend's click handler selects exactly these cases, so an unplotted case must not be among them
      const { config, d1, d2 } = setupLegend()
      tree.data.addCases(toCanonical(tree.data, [{ __id__: "d5", n: "a" }]))  // no x value
      expect([...config.caseIdsForCategory("a")].sort()).toEqual([d1, d2].sort())
    })

    it("legend cases include those plotted only on a later y attribute", () => {
      const config = tree.config
      config.setDataset(tree.data, tree.metadata)
      tree.data.addAttribute({ id: "y2Id", name: "y2" })
      tree.data.addAttribute({ id: "mId", name: "m" })
      tree.data.addCases(toCanonical(tree.data, [
        { __id__: "e1", n: "a", m: 10, x: 1, y: 1, y2: 1 },
        { __id__: "e2", n: "a", m: 20, x: 2, y2: 2 }  // no y, so plotted only against y2
      ]))
      config.setAttribute("x", { attributeID: "xId" })
      config.setAttribute("y", { attributeID: "yId" })
      config.addYAttribute({ attributeID: "y2Id" })
      config.setAttribute("legend", { attributeID: "nId" })
      const [e1, e2] = caseIdsFromItemIds(["e1", "e2"])
      // the premise: the first plot alone leaves e2 out
      expect(config.getCaseDataArray(0).map(aCaseData => aCaseData.caseID)).not.toContain(e2)
      expect([...config.caseIdsForCategory("a")].sort()).toEqual([e1, e2].sort())

      config.setAttribute("legend", { attributeID: "mId", type: "numeric" })
      expect([...config.getCasesInLegendRange(0, 100)].sort()).toEqual([e1, e2].sort())
    })

    it("caseIdsForCategory is stable across selection changes but updates when cases change", () => {
      const { config, d1, d2 } = setupLegend()
      expect([...config.caseIdsForCategory("a")].sort()).toEqual([d1, d2].sort())
      // a selection change must NOT re-group (this is the whole point of the cache split)
      tree.data.setSelectedCases([d1])
      expect([...config.caseIdsForCategory("a")].sort()).toEqual([d1, d2].sort())
      // adding a case to the category DOES update the grouping
      tree.data.addCases(toCanonical(tree.data, [{ __id__: "d4", n: "a", x: 4 }]))
      const d4 = caseIdFromItemId("d4")!
      expect([...config.caseIdsForCategory("a")].sort()).toEqual([d1, d2, d4].sort())
    })

    it("allCasesForCategoryAreSelected reflects the current selection", () => {
      const { config, d1, d2, d3 } = setupLegend()
      expect(config.allCasesForCategoryAreSelected("a")).toBe(false)
      // only one of the two "a" cases selected
      tree.data.setSelectedCases([d1])
      expect(config.allCasesForCategoryAreSelected("a")).toBe(false)
      // both "a" cases selected
      tree.data.setSelectedCases([d1, d2])
      expect(config.allCasesForCategoryAreSelected("a")).toBe(true)
      // single-case "b" category
      tree.data.setSelectedCases([d3])
      expect(config.allCasesForCategoryAreSelected("b")).toBe(true)
      expect(config.allCasesForCategoryAreSelected("a")).toBe(false)
      // deselecting updates the result (cache invalidated on selection change)
      tree.data.setSelectedCases([])
      expect(config.allCasesForCategoryAreSelected("a")).toBe(false)
      expect(config.allCasesForCategoryAreSelected("b")).toBe(false)
    })
  })

  it("calls action listeners when appropriate", () => {
    const config = tree.config
    config.setDataset(tree.data, tree.metadata)
    config.setAttribute("x", { attributeID: "xId" })

    const handleAction = jest.fn()
    config.onAction(handleAction)

    tree.data.setCaseValues([{ __id__: caseIdFromItemId("c1")!, xId: 1.1 }])
    expect(handleAction).toHaveBeenCalled()
    expect(handleAction.mock.lastCall[0].name).toBe("setCaseValues")
    handleAction.mockClear()

    tree.data.setCaseValues([{ __id__: caseIdFromItemId("c3")!, xId: 3 }])
    expect(handleAction).toHaveBeenCalled()
    expect(handleAction.mock.lastCall[0].name).toBe("addCases")
    handleAction.mockClear()

    tree.data.setCaseValues([{ __id__: caseIdFromItemId("c1")!, xId: "" }])
    expect(handleAction).toHaveBeenCalled()
    expect(handleAction.mock.lastCall[0].name).toBe("removeCases")
    handleAction.mockClear()

    tree.data.setCaseValues([
      { __id__: caseIdFromItemId("c1")!, xId: 1 },
      { __id__: caseIdFromItemId("c2")!, xId: "" },
      { __id__: caseIdFromItemId("c3")!, xId: 3.3 }
    ])
    expect(handleAction).toHaveBeenCalled()
  })

  it("suppresses animation when requested for added cases and always for removed cases", () => {
    // High-speed streams (e.g. coalesced plugin creates, CODAP-1408) must not animate existing
    // points: each added case would otherwise restart a transition every frame, freezing points
    // until streaming stops. Individual adds (user-entered rows, paced plugin creates) animate
    // as usual, so suppression is opt-in via the addCases suppressAnimation option.
    // matchCirclesToData consumes this flag to skip startAnimation so points snap to position.
    const config = tree.config
    config.setDataset(tree.data, tree.metadata)
    config.setAttribute("x", { attributeID: "xId" })

    expect(config.suppressAnimation).toBe(false)

    // an ordinary add (e.g. a user-entered row) animates
    tree.data.addCases(toCanonical(tree.data, [{ __id__: "c4", n: "n1", x: 4, y: 4 }]))
    expect(config.suppressAnimation).toBe(false)

    // a streaming add asks for suppression
    tree.data.addCases(toCanonical(tree.data, [{ __id__: "c5", n: "n1", x: 5, y: 5 }]),
      { suppressAnimation: true })
    expect(config.suppressAnimation).toBe(true)

    config.setSuppressAnimation(false)
    tree.data.removeCases(["c4", "c5"])
    expect(config.suppressAnimation).toBe(true)
  })

  it("suppresses animation when a visibility slider hides or shows cases", () => {
    // A slider updates the hidden cases on every drag and playback step, so points must snap rather than
    // restart a transition each step (they'd otherwise fade out and back in).
    const config = tree.config
    config.setDataset(tree.data, tree.metadata)
    config.setAttribute("x", { attributeID: "xId" })
    expect(config.suppressAnimation).toBe(false)

    tree.data.setSliderFilter("SLIDER_TILE", new Set([tree.data.itemIds[0]]))
    expect(config.suppressAnimation).toBe(true)

    config.setSuppressAnimation(false)
    tree.data.clearSliderFilter("SLIDER_TILE")
    expect(config.suppressAnimation).toBe(true)
  })

  it("matchCirclesToData stops in-flight animation (not just skips starting) when suppressed", () => {
    // When cases stream in, an animation timer armed earlier (e.g. during initial plot setup) can
    // still be running. Merely skipping startAnimation isn't enough — the points would keep getting
    // duration>0 transitions and freeze. Suppression must actively stop the in-flight animation so
    // the ensuing point refresh snaps (duration 0).
    const config = tree.config
    config.setDataset(tree.data, tree.metadata)
    const startAnimation = jest.fn()
    const stopAnimation = jest.fn()
    const renderer = { matchPointsToData: jest.fn() } as any

    // Not suppressed: starts animation, does not stop it.
    matchCirclesToData({
      dataConfiguration: config, renderer, pointRadius: 5,
      pointColor: "#000", pointStrokeColor: "#000", startAnimation, stopAnimation, instanceId: "test"
    })
    expect(startAnimation).toHaveBeenCalledTimes(1)
    expect(stopAnimation).not.toHaveBeenCalled()

    // Suppressed: stops the in-flight animation and does NOT start a new one; flag is consumed.
    startAnimation.mockClear()
    config.setSuppressAnimation(true)
    matchCirclesToData({
      dataConfiguration: config, renderer, pointRadius: 5,
      pointColor: "#000", pointStrokeColor: "#000", startAnimation, stopAnimation, instanceId: "test"
    })
    expect(startAnimation).not.toHaveBeenCalled()
    expect(stopAnimation).toHaveBeenCalledTimes(1)
    expect(config.suppressAnimation).toBe(false)
  })

  it("matchCirclesToData gives the renderer each case's plot, legend and selection style", () => {
    const config = tree.config
    config.setDataset(tree.data, tree.metadata)
    const renderer = { matchPointsToData: jest.fn() } as any
    const props = {
      dataConfiguration: config, renderer, pointRadius: 5, selectedPointRadius: 7, pointColor: "#default",
      pointStrokeColor: "#000", getPointColorAtIndex: (index: number) => `#plot${index}`,
      startAnimation: jest.fn(), stopAnimation: jest.fn(), instanceId: "test"
    }
    const caseID = caseIdFromItemId("c1")!
    const caseData = { plotNum: 0, caseID, subPlotNum: 0 }
    const getCasePointStyle = () => {
      matchCirclesToData(props)
      return renderer.matchPointsToData.mock.lastCall[4]
    }

    expect(getCasePointStyle()(caseData)).toMatchObject({ fill: "#default", radius: 5, stroke: "#000" })
    expect(getCasePointStyle()({ ...caseData, plotNum: 1 }).fill).toBe("#plot1")

    tree.data.setSelectedCases([caseID])
    expect(getCasePointStyle()(caseData))
      .toMatchObject({ fill: defaultSelectedColor, radius: 7, stroke: "#000" })

    config.setAttribute("legend", { attributeID: "xId" })
    const legendStyle = getCasePointStyle()(caseData)
    // a legend colors a selected point by its case and marks the selection with its stroke
    expect(legendStyle).toMatchObject({
      fill: config.getLegendColorForCase(caseID), shape: config.getLegendShapeForCase(caseID),
      radius: 7, stroke: defaultSelectedStroke
    })
    tree.data.setSelectedCases([])
    expect(getCasePointStyle()(caseData))
      .toMatchObject({ fill: config.getLegendColorForCase(caseID), radius: 5, stroke: "#000" })
  })

  it("only allows x and y as primary place", () => {
    const config = tree.config
    config.setDataset(tree.data, tree.metadata)
    config.setPrimaryRole('y')
    expect(config.primaryRole).toBe("y")
    config.setPrimaryRole('caption')
    expect(config.primaryRole).toBeUndefined()
  })

  it("returns an attribute values array and category set that ignore empty values", () => {
    tree.data.addCases(toCanonical(tree.data, [
      { __id__: "c4", n: "n1", x: 1, y: 1 },
      { __id__: "c5", n: "", x: 6, y: 1 },
      { __id__: "c6", n: "n1", x: 6, y: 6 }]))
    const config = tree.config
    config.setDataset(tree.data, tree.metadata)
    config.setAttribute("x", { attributeID: "xId" })
    config.setAttribute("y", { attributeID: "yId" })
    config.setAttribute("caption", { attributeID: "nId" })
    expect(config.valuesForAttrRole("x")).toEqual(["1", "1", "6", "6"])
    expect(config.valuesForAttrRole("y")).toEqual(["1", "1", "1", "6"])
    expect(config.valuesForAttrRole("caption")).toEqual(["n1", "n1", "n1"])
    expect(config.categoryArrayForAttrRole("x")).toEqual(["1", "6"])
    expect(config.categoryArrayForAttrRole("y")).toEqual(["1", "6"])
    expect(config.categoryArrayForAttrRole("caption")).toEqual(["n1"])
    expect(config.numericValuesForAttrRole("x")).toEqual([1, 1, 6, 6])
    expect(config.numericValuesForAttrRole("caption")).toEqual([])

    config.setAttribute("y")
    expect(config.valuesForAttrRole("y")).toEqual([])
    expect(config.categoryArrayForAttrRole("y")).toEqual([kMain])
  })

  it("returns an array of cases in a plot", () => {
    const config = tree.config
    config.setDataset(tree.data, tree.metadata)
    expect(config.allPlottedCases()).toEqual(caseIdsFromItemIds(["c1", "c2", "c3"]))
    expect(config.subPlotCases({})).toEqual(caseIdsFromItemIds(["c1", "c2", "c3"]))
    expect(config.cellCases({})).toEqual(caseIdsFromItemIds(["c1", "c2", "c3"]))
    expect(config.rowCases({})).toEqual(caseIdsFromItemIds(["c1", "c2", "c3"]))
    expect(config.columnCases({})).toEqual(caseIdsFromItemIds(["c1", "c2", "c3"]))

    config.setAttribute("x", { attributeID: "xId" })
    expect(config.allPlottedCases()).toEqual(caseIdsFromItemIds(["c1", "c2"]))
    expect(config.subPlotCases({})).toEqual(caseIdsFromItemIds(["c1", "c2"]))
    expect(config.cellCases({})).toEqual(caseIdsFromItemIds(["c1", "c2"]))
    expect(config.rowCases({})).toEqual(caseIdsFromItemIds(["c1", "c2"]))
    expect(config.columnCases({})).toEqual(caseIdsFromItemIds(["c1", "c2"]))

    config.setAttribute("y", { attributeID: "yId" })
    expect(config.allPlottedCases()).toEqual(caseIdsFromItemIds(["c1"]))
    expect(config.subPlotCases({})).toEqual(caseIdsFromItemIds(["c1"]))
    expect(config.cellCases({})).toEqual(caseIdsFromItemIds(["c1"]))
    expect(config.rowCases({})).toEqual(caseIdsFromItemIds(["c1"]))
    expect(config.columnCases({})).toEqual(caseIdsFromItemIds(["c1"]))

    config.setAttribute("topSplit", { attributeID: "nId" })
    expect(config.allPlottedCases()).toEqual(caseIdsFromItemIds(["c1"]))
    expect(config.subPlotCases({})).toEqual(caseIdsFromItemIds(["c1"]))
    expect(config.cellCases({ nId: "n1" })).toEqual(caseIdsFromItemIds(["c1"]))
    expect(config.rowCases({})).toEqual([])
    expect(config.rowCases({ nId: "n1" })).toEqual(caseIdsFromItemIds(["c1"]))
    expect(config.columnCases({})).toEqual([])
    expect(config.columnCases({ nId: "n1" })).toEqual(caseIdsFromItemIds(["c1"]))

    config.setAttribute("x")
    expect(config.allPlottedCases()).toEqual(caseIdsFromItemIds(["c1", "c3"]))
    expect(config.subPlotCases({})).toEqual(caseIdsFromItemIds(["c1", "c3"]))
    expect(config.cellCases({ nId: "n1" })).toEqual(caseIdsFromItemIds(["c1"]))
    expect(config.cellCases({ nId: "n3" })).toEqual(caseIdsFromItemIds(["c3"]))
    expect(config.rowCases({})).toEqual([])
    expect(config.rowCases({ nId: "n1" })).toEqual(caseIdsFromItemIds(["c1"]))
    expect(config.rowCases({ nId: "n3" })).toEqual(caseIdsFromItemIds(["c3"]))
    expect(config.columnCases({})).toEqual([])
    expect(config.columnCases({ nId: "n1" })).toEqual(caseIdsFromItemIds(["c1"]))
    expect(config.columnCases({ nId: "n3" })).toEqual(caseIdsFromItemIds(["c3"]))
  })

  it("invalidates filteredCases when _attributeDescriptions mutate without setAttribute (CODAP-1297)", () => {
    // Regression: MST undo replays patches that mutate _attributeDescriptions directly,
    // bypassing setAttribute()'s call to invalidateCases(). A reaction on
    // attributeDescriptionsStr must catch this so cached caseIds are recomputed.
    const config = tree.config
    config.setDataset(tree.data, tree.metadata)

    config.setAttribute("x", { attributeID: "xId", type: "numeric" })
    expect(config.filteredCases[0].caseIds).toEqual(caseIdsFromItemIds(["c1", "c2"]))

    config.setAttribute("x", { attributeID: "yId", type: "numeric" })
    expect(config.filteredCases[0].caseIds).toEqual(caseIdsFromItemIds(["c1", "c3"]))

    // Simulate undo: replace _attributeDescriptions/x in place via MST patch.
    applyPatch(config, {
      op: "replace",
      path: "/_attributeDescriptions/x",
      value: { attributeID: "xId", type: "numeric" }
    })
    expect(config.filteredCases[0].caseIds).toEqual(caseIdsFromItemIds(["c1", "c2"]))
  })

  it("invalidates filteredCases for y[1+] when patch replay replaces it in place (CODAP-1297)", () => {
    // Regression: when MST undo replays a JSON patch that replaces _yAttributeDescriptions[i]
    // in place, FilteredCases at that index isn't destroyed/recreated and its cache must be
    // invalidated. The parent class reaction on attributeDescriptionsStr only covers y[0];
    // y[1+] needs invalidation via the graph subclass's allYAttributeDescriptions reaction.
    const config = tree.config
    config.setDataset(tree.data, tree.metadata)

    config.setAttribute("x", { attributeID: "xId", type: "numeric" })
    config.setAttribute("y", { attributeID: "yId", type: "numeric" })
    config.addYAttribute({ attributeID: "xId", type: "numeric" })
    // y[1] = xId: requires xId valid (c1, c2) and x = xId valid (c1, c2) → c1, c2
    expect(config.filteredCases[1].caseIds).toEqual(caseIdsFromItemIds(["c1", "c2"]))

    // Simulate undo: replace _yAttributeDescriptions[1] in place via MST patch.
    applyPatch(config, {
      op: "replace",
      path: "/_yAttributeDescriptions/1",
      value: { attributeID: "yId", type: "numeric" }
    })
    // y[1] = yId: requires yId valid (c1, c3) and x = xId valid (c1, c2) → c1
    expect(config.filteredCases[1].caseIds).toEqual(caseIdsFromItemIds(["c1"]))
  })

  it("can create cell key", () => {
    const config = tree.config
    const mockData: Record<string, Record<string, any>> = {
      id: {
        x: "abc123",
        y: "def456",
        topSplit: "ghi789",
        rightSplit: "jkl012"
      },
      type: {
        x: "categorical",
        y: "categorical",
      },
      categoryArrayForAttrRole: {
        x: ["pizza", "pasta", "salad"],
        y: ["red", "green", "blue"],
        topSplit: ["small", "medium", "large"],
        rightSplit: ["new", "used"]
      }
    }
    config.attributeID = (role: string) => mockData.id[role]
    config.attributeType = (role: string) => mockData.type[role]
    ;(config as any).categoryArrayForAttrRole = (role: string) => mockData.categoryArrayForAttrRole[role]

    const cellKey = config.cellKey(0)
    expect(cellKey).toEqual({abc123: "pizza", def456: "red", ghi789: "small", jkl012: "new"})
  })

  it("generates a list of all cell keys for a graph", () => {
    const config = tree.config
    let mockData: Record<string, Record<string, any>>
    config.attributeID = (role: string) => mockData.id[role]
    config.attributeType = (role: string) => mockData.type[role]
    ;(config as any).categoryArrayForAttrRole = (role: string) => mockData.categoryArrayForAttrRole[role]

    // For a graph with no categorical attributes
    mockData = {
      id: {
        x: "abc123",
        y: "def456",
        topSplit: "ghi789",
        rightSplit: "jkl012"
      },
      type: {
        x: "categorical",
        y: "categorical",
      },
      categoryArrayForAttrRole: {
        x: [],
        y: [],
        topSplit: [],
        rightSplit: []
      }
    }
    const noCategoricalCellKeys = config.getAllCellKeys()
    expect(noCategoricalCellKeys.length).toEqual(1)
    expect(noCategoricalCellKeys[0]).toEqual({})

    // cellIndexer caches its result until invalidated; each mockData swap below simulates a
    // fresh category configuration, so the cache must be cleared to pick it up.
    config.cellIndexer.invalidateAll()

    // For a graph with one categorical attribute
    mockData = {
      id: {
        x: "abc123",
        y: "def456",
        topSplit: "ghi789",
        rightSplit: "jkl012"
      },
      type: {
        x: "categorical",
        y: "categorical",
      },
      categoryArrayForAttrRole: {
        x: [],
        y: ["small", "large"],
        topSplit: [],
        rightSplit: []
      }
    }

    const oneCategoricalCellKeys = config.getAllCellKeys()
    expect(oneCategoricalCellKeys.length).toEqual(2)
    expect(oneCategoricalCellKeys[0]).toEqual({"def456": "small"})
    expect(oneCategoricalCellKeys[1]).toEqual({"def456": "large"})

    config.cellIndexer.invalidateAll()

    // For a graph with multiple categorical attributes
    mockData = {
      id: {
        x: "abc123",
        y: "def456",
        topSplit: "ghi789",
        rightSplit: "jkl012"
      },
      type: {
        x: "categorical",
        y: "categorical",
      },
      categoryArrayForAttrRole: {
        x: ["pizza", "salad"],
        y: ["red", "green"],
        topSplit: ["medium", "large"],
        rightSplit: ["hot", "cold"]
      }
    }
    const cellKeys = config.getAllCellKeys()
    expect(cellKeys.length).toEqual(16)
    expect(cellKeys[0]).toEqual({abc123: "pizza", def456: "red", ghi789: "medium", jkl012: "hot"})
    expect(cellKeys[15]).toEqual({abc123: "salad", def456: "green", ghi789: "large", jkl012: "cold"})

    let index = 0
    for (const top of mockData.categoryArrayForAttrRole.topSplit) {
      for (const right of mockData.categoryArrayForAttrRole.rightSplit) {
        for (const y of mockData.categoryArrayForAttrRole.y) {
          for (const x of mockData.categoryArrayForAttrRole.x) {
            expect(config.cellKey(index)).toEqual({abc123: x, def456: y, ghi789: top, jkl012: right})
            ++index
          }
        }
      }
    }
  })

  describe("categories limit vs hidden cases", () => {
    beforeEach(() => addSwapFixture(tree))

    it("normalizes a limit that is a no-op against the VISIBLE categories, not the full set", () => {
      const config = tree.config
      config.setDataset(tree.data, tree.metadata)
      config.setAttribute("x", { attributeID: "hiId" })

      // hide everything except five distinct hi values, so the rendered category count (5) is far
      // below the attribute's full category set (50)
      const keep = ["v0", "v1", "v2", "v3", "v4"]
      const toHide = config.allPlottedCases()
        .filter(id => !keep.includes(tree.data.getStrValue(id, "hiId") ?? ""))
      config.setHiddenCases(toHide)

      expect(config.unclampedCategoryCountForAttrRole("x")).toBe(keep.length)

      // a limit of 10 clamps nothing (10 >= 5 rendered categories), though it is below the full 50
      const subPlotSpy = jest.spyOn(config.subPlotCases, "invalidateAll")
      try {
        config.setNumberOfCategoriesLimitForRole("x", 10)
        expect(config.effectiveCategoriesLimitForRole("x", 10)).toBeUndefined()
        expect(subPlotSpy).not.toHaveBeenCalled()
      }
      finally {
        subPlotSpy.mockRestore()
      }
    })

    it("recounts the visible categories when the visible cases change", () => {
      const config = tree.config
      config.setDataset(tree.data, tree.metadata)
      config.setAttribute("x", { attributeID: "hiId" })
      const keep = ["v0", "v1", "v2", "v3", "v4"]
      config.setHiddenCases(config.allPlottedCases()
        .filter(id => !keep.includes(tree.data.getStrValue(id, "hiId") ?? "")))
      config.setNumberOfCategoriesLimitForRole("x", 10)  // a no-op while 5 categories are visible
      expect(config.unclampedCategoryCountForAttrRole("x")).toBe(keep.length)

      config.setHiddenCases([])
      expect(config.unclampedCategoryCountForAttrRole("x")).toBe(50)
      expect(config.categoryArrayForAttrRole("x").length).toBe(10)

      // a stale count of 5 would treat 10 -> 12 as a no-op and leave the axis clamped at 10
      config.setNumberOfCategoriesLimitForRole("x", 12)
      expect(config.categoryArrayForAttrRole("x").length).toBe(12)
    })
  })

  describe("cell bucketing", () => {
    beforeEach(() => {
      addSwapFixture(tree)
    })

    it("puts each plotted case in exactly one cell, and subPlotCases reads the buckets", () => {
      const config = tree.config
      config.setDataset(tree.data, tree.metadata)
      config.setAttribute("x", { attributeID: "lowId" })

      const buckets = config.casesByCellIndex()
      const total = buckets.reduce((sum, ids) => sum + ids.length, 0)
      expect(total).toBe(config.allPlottedCases().length)

      const seen = new Set<string>()
      buckets.forEach(ids => ids.forEach(id => {
        expect(seen.has(id)).toBe(false)
        seen.add(id)
      }))

      const indexer = config.cellIndexer()
      for (let i = 0; i < indexer.cellCount; i++) {
        expect(config.subPlotCases(indexer.cellKeyForIndex(i))).toEqual(buckets[i])
      }
    })

    it("buckets cases with a numeric x role instead of dropping them from every cell", () => {
      // see cellIndexResolver for the degenerate slot a numeric role gets
      const config = tree.config
      tree.data.addAttribute({ id: "catId", name: "cat" })
      tree.data.setCaseValues([
        { __id__: "c1", catId: "P" },
        { __id__: "c2", catId: "Q" }
      ])
      config.setDataset(tree.data, tree.metadata)
      config.setAttribute("x", { attributeID: "xId" })          // numeric: c1 x=1, c2 x=2
      config.setAttribute("topSplit", { attributeID: "catId" }) // categorical: c1 cat=P, c2 cat=Q

      const [c1Id, c2Id] = caseIdsFromItemIds(["c1", "c2"]) as string[]
      expect(config.allPlottedCases()).toEqual([c1Id, c2Id])

      const cellIndexForCase = config.cellIndexResolver()
      const c1Cell = cellIndexForCase(c1Id)
      const c2Cell = cellIndexForCase(c2Id)
      expect(c1Cell).toBeGreaterThanOrEqual(0)
      expect(c2Cell).toBeGreaterThanOrEqual(0)

      const buckets = config.casesByCellIndex()
      expect(buckets[c1Cell]).toContain(c1Id)
      expect(buckets[c2Cell]).toContain(c2Id)
      expect(buckets.reduce((sum, ids) => sum + ids.length, 0)).toBe(2)
    })

    it("does not read the dataset once per cell", () => {
      const config = tree.config
      config.setDataset(tree.data, tree.metadata)
      config.setAttribute("x", { attributeID: "lowId" })
      const getStrValueSpy = jest.spyOn(tree.data, "getStrValue")
      // the per-cell subset match reads cases through getFirstItemForCase
      const getItemSpy = jest.spyOn(tree.data, "getFirstItemForCase")

      config.casesByCellIndex()
      const fewCells = getStrValueSpy.mock.calls.length

      getStrValueSpy.mockClear()
      config.setAttribute("topSplit", { attributeID: "hiId" })
      config.casesByCellIndex()
      const manyCells = getStrValueSpy.mock.calls.length

      // reads scale with cases and roles, NOT with the number of cells
      expect(manyCells).toBeLessThan(fewCells * 4)
      expect(getItemSpy).not.toHaveBeenCalled()
      getStrValueSpy.mockRestore()
      getItemSpy.mockRestore()
    })
  })

  describe("equivalence with the previous subplot membership logic where it is unchanged", () => {
    beforeEach(() => {
      addSwapFixture(tree)
    })

    // The previous subPlotCases, adapted to run outside the model, as a reference: it filters all
    // plotted cases per cell. Its kOther handling is wrong whenever the first role holding a limit
    // isn't the clamped one, so these configurations clamp only x (or nothing); the kOther tests
    // below cover the configurations where the two differ.
    const referenceSubPlotCases = (config: typeof tree.config, cellKey: Record<string, string>) => {
      const copyOfCellKey: Record<string, string> = { ...cellKey }
      const attributeIDsWithValueOther: string[] = []
      Object.keys(copyOfCellKey).forEach(attrID => {
        if (copyOfCellKey[attrID] === kOther) attributeIDsWithValueOther.push(attrID)
      })
      attributeIDsWithValueOther.forEach(attrID => delete copyOfCellKey[attrID])
      let targetCases = config.allPlottedCases().filter((caseId: string) => {
        const itemData = tree.data.getFirstItemForCase(caseId, { numeric: false })
        const caseData = itemData || { __id__: caseId }
        return config.isCaseInSubPlot(copyOfCellKey, caseData)
      })
      // resolves kOther against the first role holding any limit, ignoring the attribute id
      attributeIDsWithValueOther.forEach(() => {
        const role = (["x", "y", "topSplit", "rightSplit"] as const)
          .find(r => config.numberOfCategoriesLimitByRole.get(r) !== undefined)
        if (role) {
          targetCases = targetCases.filter((caseId: string) =>
            config.categoricalValueForCaseInRole(caseId, role) === kOther)
        }
      })
      return targetCases
    }

    interface IConfig { x?: string, y?: string, topSplit?: string, rightSplit?: string, xLimit?: number }
    const configure = ({ xLimit, ...roles }: IConfig) => {
      const config = tree.config
      config.setDataset(tree.data, tree.metadata)
      Object.entries(roles).forEach(([role, attributeID]) => {
        config.setAttribute(role as keyof typeof roles, { attributeID })
      })
      if (xLimit != null) config.setNumberOfCategoriesLimitForRole("x", xLimit)
      return config
    }

    const configs: Array<[string, IConfig]> = [
      ["x only", { x: "lowId" }],
      ["x and y", { x: "lowId", y: "nId" }],
      ["x and topSplit", { x: "lowId", topSplit: "nId" }],
      ["x and rightSplit", { x: "lowId", rightSplit: "nId" }],
      ["topSplit and rightSplit", { topSplit: "lowId", rightSplit: "nId" }],
      ["all four roles", { x: "lowId", y: "nId", topSplit: "modId", rightSplit: "nId" }],
      ["x clamped", { x: "hiId", xLimit: 3 }],
      ["x clamped with y", { x: "hiId", y: "lowId", xLimit: 5 }],
      ["x clamped with both splits", { x: "hiId", topSplit: "lowId", rightSplit: "modId", xLimit: 4 }],
      ["no attributes", {}]
    ]

    beforeEach(() => {
      tree.data.addAttribute({ id: "modId", name: "mod" })
      tree.data.items.forEach((item, i) => tree.data.setCaseValues([{ __id__: item.__id__, modId: `m${i % 3}` }]))
    })

    configs.forEach(([name, config]) => {
      it(`matches the reference implementation, in order: ${name}`, () => {
        const dataConfig = configure(config)
        const indexer = dataConfig.cellIndexer()
        for (let i = 0; i < indexer.cellCount; i++) {
          const cellKey = indexer.cellKeyForIndex(i)
          expect(dataConfig.subPlotCases(cellKey)).toEqual(referenceSubPlotCases(dataConfig, cellKey))
        }
      })
    })
  })

  describe("subPlotCases with a cell key the grid does not generate", () => {
    beforeEach(() => {
      addSwapFixture(tree)
    })

    it("matches a raw category value that clamping folded into kOther", () => {
      const config = tree.config
      config.setDataset(tree.data, tree.metadata)
      config.setAttribute("x", { attributeID: "hiId" })
      config.setNumberOfCategoriesLimitForRole("x", 3)

      // hiId has 50 distinct values, so all but a couple are clamped away; the grid's cell keys
      // name only the surviving categories plus kOther. Callers such as the bar tooltip and the
      // dot line plot still build their keys from the raw case value, which names no cell.
      const xCats = config.categoryArrayForAttrRole("x", [])
      expect(xCats).toContain(kOther)
      const clampedValue = "v40"
      expect(xCats).not.toContain(clampedValue)
      expect(config.cellIndexer().indicesForCellKey({ hiId: clampedValue })).toEqual([])

      expect(config.subPlotCases({ hiId: clampedValue })).toEqual(caseIdsFromItemIds(["s40"]))
    })

    it("treats an empty cell key as every plotted case even when the grid has many cells", () => {
      const config = tree.config
      config.setDataset(tree.data, tree.metadata)
      config.setAttribute("x", { attributeID: "lowId" })
      expect(config.cellIndexer().cellCount).toBeGreaterThan(1)

      expect([...config.subPlotCases({})].sort()).toEqual([...config.allPlottedCases()].sort())
    })
  })

  describe("percent denominators (cellCases / rowCases / columnCases)", () => {
    beforeEach(() => {
      addSwapFixture(tree)
    })

    const sorted = (caseIds: readonly string[]) => [...caseIds].sort()
    const setSwapValues = (attrId: string, valueFor: (i: number) => string | number) => {
      tree.data.setCaseValues(Array.from({ length: 50 }, (_, i) => ({ __id__: `s${i}`, [attrId]: valueFor(i) })))
    }
    // Every cell's count/percent numerator must lie within each of its denominators.
    const expectNumeratorsWithinDenominators = () => {
      const config = tree.config
      config.getAllCellKeys().forEach(cellKey => {
        const numerator = config.subPlotCases(cellKey)
        for (const denominator of [config.cellCases(cellKey), config.rowCases(cellKey), config.columnCases(cellKey)]) {
          expect(numerator.filter(caseId => !denominator.includes(caseId))).toEqual([])
        }
      })
    }
    // The plotted cases whose value for attrId was clamped into kOther, optionally narrowed to one
    // value of a second attribute.
    const overflowCases = (attrId: string, other?: { attrId: string, value: string }) => {
      const config = tree.config
      const cats = config.categoryArrayForAttrRole(
        config.attributeID("x") === attrId ? "x" : config.attributeID("y") === attrId ? "y" : "topSplit", [])
      return config.allPlottedCases().filter(caseId => {
        if (cats.includes(config.dataset!.getStrValue(caseId, attrId) ?? "")) return false
        return !other || config.dataset!.getStrValue(caseId, other.attrId) === other.value
      })
    }

    it("finds the overflow cases for kOther on y (Row %)", () => {
      const config = tree.config
      config.setDataset(tree.data, tree.metadata)
      config.setAttribute("y", { attributeID: "hiId" })
      config.setAttribute("x", { attributeID: "lowId" })
      config.setNumberOfCategoriesLimitForRole("y", 10)
      expect(config.categoryArrayForAttrRole("y", [])).toContain(kOther)

      const expected = overflowCases("hiId")
      expect(expected.length).toBeGreaterThan(0)
      // the row spans every x category, so its denominator is every overflow case
      expect(sorted(config.rowCases({ hiId: kOther, lowId: "A" }))).toEqual(sorted(expected))
      // and the count/percent numerator for that cell is a subset of it
      const numerator = config.subPlotCases({ hiId: kOther, lowId: "A" })
      expect(numerator.length).toBeGreaterThan(0)
      expect(numerator.every(caseId => expected.includes(caseId))).toBe(true)
    })

    it("finds the overflow cases for kOther on x (Column %)", () => {
      const config = tree.config
      config.setDataset(tree.data, tree.metadata)
      config.setAttribute("x", { attributeID: "hiId" })
      config.setAttribute("y", { attributeID: "lowId" })
      config.setNumberOfCategoriesLimitForRole("x", 10)

      const expected = overflowCases("hiId")
      expect(expected.length).toBeGreaterThan(0)
      expect(sorted(config.columnCases({ hiId: kOther, lowId: "B" }))).toEqual(sorted(expected))
    })

    it("finds the overflow cases for kOther on a top split (any percent type)", () => {
      const config = tree.config
      config.setDataset(tree.data, tree.metadata)
      config.setAttribute("topSplit", { attributeID: "hiId" })
      config.setAttribute("x", { attributeID: "lowId" })
      config.setNumberOfCategoriesLimitForRole("topSplit", 10)
      expect(config.categoryArrayForAttrRole("topSplit", [])).toContain(kOther)

      const expected = overflowCases("hiId")
      expect(expected.length).toBeGreaterThan(0)
      const key = { hiId: kOther, lowId: "A" }
      expect(sorted(config.cellCases(key))).toEqual(sorted(expected))
      expect(sorted(config.rowCases(key))).toEqual(sorted(expected))
      expect(sorted(config.columnCases(key))).toEqual(sorted(overflowCases("hiId", { attrId: "lowId", value: "A" })))
    })

    it("recomputes the kOther denominators when the category limit tightens (graph shortened)", () => {
      const config = tree.config
      config.setDataset(tree.data, tree.metadata)
      config.setAttribute("y", { attributeID: "hiId" })
      config.setAttribute("x", { attributeID: "lowId" })
      const key = { hiId: kOther, lowId: "A" }

      // a stale denominator from a looser limit would push the percent past 100%
      for (const limit of [20, 12, 8, 4, 2]) {
        config.setNumberOfCategoriesLimitForRole("y", limit)
        const expected = overflowCases("hiId")
        const rowCases = config.rowCases(key)
        expect(sorted(rowCases)).toEqual(sorted(expected))
        expect(sorted(config.cellCases(key))).toEqual(sorted(config.allPlottedCases()))
        // the column spans every y category, overflow included
        const columnA = config.allPlottedCases().filter(caseId => config.dataset!.getStrValue(caseId, "lowId") === "A")
        expect(sorted(config.columnCases(key))).toEqual(sorted(columnA))
        expect(config.subPlotCases(key).length).toBeLessThanOrEqual(rowCases.length)
      }
    })

    it("matches a raw-value comparison for every cell when nothing is clamped", () => {
      const config = tree.config
      config.setDataset(tree.data, tree.metadata)
      config.setAttribute("y", { attributeID: "hiId" })
      config.setAttribute("x", { attributeID: "lowId" })
      config.setAttribute("rightSplit", { attributeID: "nId" })
      setSwapValues("nId", i => `n${i % 3}`)
      expect(config.allPlottedCases()).toHaveLength(50)

      const valueOf = (caseId: string, attrId: string) => config.dataset!.getStrValue(caseId, attrId)
      const matching = (cellKey: Record<string, string>, attrIds: string[]) =>
        config.allPlottedCases().filter(caseId => attrIds.every(id => valueOf(caseId, id) === cellKey[id]))

      config.getAllCellKeys().forEach(cellKey => {
        expect(sorted(config.cellCases(cellKey))).toEqual(sorted(matching(cellKey, ["nId"])))
        expect(sorted(config.rowCases(cellKey))).toEqual(sorted(matching(cellKey, ["hiId", "nId"])))
        expect(sorted(config.columnCases(cellKey))).toEqual(sorted(matching(cellKey, ["lowId", "nId"])))
      })
    })

    it("ignores a non-categorical top split in cellCases", () => {
      const config = tree.config
      tree.data.addAttribute({ id: "numId", name: "num" })
      setSwapValues("numId", i => i)
      setSwapValues("nId", i => `n${i % 2}`)
      config.setDataset(tree.data, tree.metadata)
      config.setAttribute("x", { attributeID: "lowId" })
      config.setAttribute("rightSplit", { attributeID: "nId" })
      config.setAttribute("topSplit", { attributeID: "numId" })
      expect(config.attributeType("topSplit")).not.toBe("categorical")

      const plotted = config.allPlottedCases()
      expect(plotted.length).toBeGreaterThan(0)
      config.getAllCellKeys().forEach(cellKey => {
        const sameRight = plotted.filter(caseId => config.dataset!.getStrValue(caseId, "nId") === cellKey.nId)
        expect(sorted(config.cellCases(cellKey))).toEqual(sorted(sameRight))
      })
    })

    it("resolves the slots of an attribute that occupies two roles with different limits", () => {
      const config = tree.config
      tree.data.addAttribute({ id: "dupId", name: "dup" })
      setSwapValues("dupId", i => "abcd"[i % 4])
      config.setDataset(tree.data, tree.metadata)
      config.setAttribute("topSplit", { attributeID: "dupId" })
      config.setAttribute("y", { attributeID: "dupId" })
      config.setAttribute("x", { attributeID: "lowId" })
      config.setNumberOfCategoriesLimitForRole("topSplit", 1)
      config.setNumberOfCategoriesLimitForRole("y", 3)
      expect(config.categoryArrayForAttrRole("y", [])).toEqual(["a", "b", kOther])

      // dupId holds the top split's kOther, so only the __IMPOSSIBLE__ entry tells this is y's "b" row
      const key = { dupId: kOther, __IMPOSSIBLE__: "b", lowId: "A" }
      const bCases = config.allPlottedCases().filter(caseId => config.dataset!.getStrValue(caseId, "dupId") === "b")
      expect(bCases.length).toBeGreaterThan(0)
      expect(sorted(config.rowCases(key))).toEqual(sorted(bCases))
      expectNumeratorsWithinDenominators()
    })

    it("maps a raw value outside the categories in a key the grid doesn't generate to the kOther row", () => {
      const config = tree.config
      config.setDataset(tree.data, tree.metadata)
      config.setAttribute("y", { attributeID: "hiId" })
      config.setAttribute("x", { attributeID: "lowId" })
      config.setNumberOfCategoriesLimitForRole("y", 10)
      const clampedValue = "v40"
      expect(config.categoryArrayForAttrRole("y", [])).not.toContain(clampedValue)
      const key = { hiId: clampedValue, lowId: "A" }
      expect(config.cellIndexer().indicesForCellKey(key)).toEqual([])

      const expected = overflowCases("hiId")
      expect(expected.length).toBeGreaterThan(1)
      expect(sorted(config.rowCases(key))).toEqual(sorted(expected))
    })

    it("matches no case for a key the grid doesn't generate that lacks one of the roles' attributes", () => {
      const config = tree.config
      config.setDataset(tree.data, tree.metadata)
      config.setAttribute("y", { attributeID: "hiId" })
      config.setAttribute("x", { attributeID: "lowId" })
      config.setNumberOfCategoriesLimitForRole("y", 10)

      // rowCases compares y, which this key doesn't name
      expect(config.rowCases({ lowId: "A" })).toEqual([])
    })

    it("ignores the empty impossible cells that share a key when an attribute occupies three roles", () => {
      const config = tree.config
      tree.data.addAttribute({ id: "dupId", name: "dup" })
      setSwapValues("dupId", i => "abcd"[i % 4])
      config.setDataset(tree.data, tree.metadata)
      config.setAttribute("topSplit", { attributeID: "dupId" })
      config.setAttribute("rightSplit", { attributeID: "dupId" })
      config.setAttribute("x", { attributeID: "dupId" })
      config.setNumberOfCategoriesLimitForRole("topSplit", 1)
      config.setNumberOfCategoriesLimitForRole("rightSplit", 2)
      config.setNumberOfCategoriesLimitForRole("x", 3)
      expect(config.categoryArrayForAttrRole("rightSplit", [])).toEqual(["a", kOther])
      expect(config.categoryArrayForAttrRole("x", [])).toEqual(["a", "b", kOther])

      const casesWith = (values: string) =>
        config.allPlottedCases().filter(caseId => values.includes(config.dataset!.getStrValue(caseId, "dupId")!))
      // The populated "a" and "b" cells each share their key with empty cells no case can occupy
      // (e.g. right = a with x = b), so only the populated cell's slices may be counted.
      const aKey = { dupId: kOther, __IMPOSSIBLE__: "a" }
      const bKey = { dupId: kOther, __IMPOSSIBLE__: "b" }
      expect(config.cellIndexer().indicesForCellKey(aKey).length).toBeGreaterThan(1)
      expect(config.cellIndexer().indicesForCellKey(bKey).length).toBeGreaterThan(1)

      // "a" is the only value in right's "a" slot: 100%, not 25%
      expect(sorted(config.cellCases(aKey))).toEqual(sorted(casesWith("a")))
      expect(sorted(config.rowCases(aKey))).toEqual(sorted(casesWith("a")))
      expect(sorted(config.columnCases(aKey))).toEqual(sorted(casesWith("a")))
      // "b" shares right's kOther slot with c and d: 33%, not 25%
      expect(sorted(config.cellCases(bKey))).toEqual(sorted(casesWith("bcd")))
      expect(sorted(config.rowCases(bKey))).toEqual(sorted(casesWith("bcd")))
      expect(sorted(config.columnCases(bKey))).toEqual(sorted(casesWith("b")))
      expectNumeratorsWithinDenominators()
    })

    it("keeps a real category spelled like kOther apart from the overflow", () => {
      const config = tree.config
      setSwapValues("hiId", i => i % 10 === 0 ? kOther : `v${i % 10}`)
      config.setDataset(tree.data, tree.metadata)
      config.setAttribute("y", { attributeID: "hiId" })
      config.setAttribute("x", { attributeID: "lowId" })
      config.setNumberOfCategoriesLimitForRole("y", 4)
      const yCats = config.categoryArrayForAttrRole("y", [])
      expect(yCats.filter(cat => cat === kOther)).toHaveLength(2)

      expectNumeratorsWithinDenominators()
    })
  })

  describe("caseDataWithSubPlot", () => {
    beforeEach(() => {
      addSwapFixture(tree)
    })

    it("derives subPlotNum from bucket membership, not from joinedCaseDataArrays", () => {
      const config = tree.config
      config.setDataset(tree.data, tree.metadata)
      config.setAttribute("x", { attributeID: "lowId" })

      // Simulate a case the indexer could not slot by removing it from the buckets, and confirm
      // caseDataWithSubPlot reads bucket membership rather than joinedCaseDataArrays.
      const excludedCaseID = config.joinedCaseDataArrays[0].caseID
      const bucketsWithoutExcluded = config.casesByCellIndex()
        .map(bucket => bucket.filter(caseID => caseID !== excludedCaseID))
      jest.spyOn(config, "casesByCellIndex").mockReturnValue(bucketsWithoutExcluded)

      try {
        const caseData = config.caseDataWithSubPlot
        const excluded = caseData.find(cd => cd.caseID === excludedCaseID)

        expect(excluded).toBeDefined()
        expect(excluded?.subPlotNum).toBeUndefined()
      } finally {
        jest.restoreAllMocks()
      }
    })

    it("reflects a new cell layout after the caches are invalidated", () => {
      const config = tree.config
      config.setDataset(tree.data, tree.metadata)
      config.setAttribute("x", { attributeID: "hiId" })
      const before = config.caseDataWithSubPlot.map(cd => cd.subPlotNum)

      // Changing only the categories limit re-shapes the cell grid without touching
      // joinedCaseDataArrays. An unobserved read only shows that invalidation reaches the caches;
      // the reaction test below shows that it reaches an observer.
      config.setNumberOfCategoriesLimitForRole("x", 3)
      const after = config.caseDataWithSubPlot.map(cd => cd.subPlotNum)

      expect(after).not.toEqual(before)
      expect(Math.max(...after.filter((n): n is number => n != null))).toBeLessThan(3)
    })

    it("re-fires an active reaction observing casesByCellIndex after the caches are invalidated", () => {
      // Observes casesByCellIndex rather than caseDataWithSubPlot, which returns the same array
      // instance as joinedCaseDataArrays with only its subPlotNum fields changed, so a
      // reference-equality reaction on it would not fire.
      const config = tree.config
      config.setDataset(tree.data, tree.metadata)
      config.setAttribute("x", { attributeID: "hiId" })

      const seen: number[][] = []
      const disposer = reaction(
        () => config.casesByCellIndex().map(bucket => bucket.length),
        (bucketSizes) => seen.push(bucketSizes),
        { name: "GraphDataConfigurationTest casesByCellIndex reaction", fireImmediately: true }
      )
      try {
        expect(seen.length).toBe(1)
        const before = seen[0]

        config.setNumberOfCategoriesLimitForRole("x", 3)

        expect(seen.length).toBe(2)
        const after = seen[1]
        expect(after).not.toEqual(before)
        expect(after.length).toBe(3)
      } finally {
        disposer()
      }
    })

    it("assigns each plotted case the index of the bucket containing it", () => {
      const config = tree.config
      config.setDataset(tree.data, tree.metadata)
      config.setAttribute("x", { attributeID: "lowId" })

      const buckets = config.casesByCellIndex()
      const byCaseId = new Map(config.caseDataWithSubPlot.map(cd => [cd.caseID, cd.subPlotNum]))
      buckets.forEach((ids, cellIndex) => {
        ids.forEach(id => expect(byCaseId.get(id)).toBe(cellIndex))
      })
    })

    it("reads the buckets directly instead of calling subPlotCases per cell", () => {
      const config = tree.config
      config.setDataset(tree.data, tree.metadata)
      config.setAttribute("x", { attributeID: "hiId" })
      // several cells, so a per-cell loop would call subPlotCases more than once
      config.setNumberOfCategoriesLimitForRole("x", 5)

      const subPlotCasesSpy = jest.spyOn(config, "subPlotCases")
      const caseData = config.caseDataWithSubPlot
      expect(caseData.length).toBeGreaterThan(0)
      expect(subPlotCasesSpy).not.toHaveBeenCalled()
      subPlotCasesSpy.mockRestore()
    })
  })

  describe("kOther assignment per role", () => {
    beforeEach(() => {
      addSwapFixture(tree)
    })

    const expectEveryCaseBucketedByItsOwnValues = (config: typeof tree.config) => {
      const buckets = config.casesByCellIndex()
      expect(buckets.reduce((sum, ids) => sum + ids.length, 0)).toBe(config.allPlottedCases().length)
      const indexer = config.cellIndexer()
      buckets.forEach((caseIds, cellIndex) => {
        const cellKey = indexer.cellKeyForIndex(cellIndex)
        caseIds.forEach(caseId => {
          (["x", "y", "topSplit", "rightSplit"] as const).forEach(role => {
            const attrId = config.attributeID(role)
            if (attrId && config.attributeType(role) === "categorical") {
              expect(cellKey[attrId]).toBe(config.categoricalValueForCaseInRole(caseId, role))
            }
          })
        })
      })
    }

    it("draws a clamped y's overflow while x holds a limit that clamps nothing", () => {
      const config = tree.config
      config.setDataset(tree.data, tree.metadata)
      config.setAttribute("x", { attributeID: "lowId" })
      config.setAttribute("y", { attributeID: "hiId" })
      // every categorical axis stores a limit; x's is far above its two categories
      config.setNumberOfCategoriesLimitForRole("x", 40)
      config.setNumberOfCategoriesLimitForRole("y", 4)

      expectEveryCaseBucketedByItsOwnValues(config)
      const yOther = config.subPlotCases({ lowId: "A", hiId: kOther })
      expect(yOther.length).toBeGreaterThan(0)
      yOther.forEach(caseId => expect(config.categoricalValueForCaseInRole(caseId, "y")).toBe(kOther))
    })

    it("buckets by topSplit and rightSplit independently", () => {
      tree.data.addAttribute({ id: "modId", name: "mod" })
      tree.data.items.forEach((item, i) => tree.data.setCaseValues([{ __id__: item.__id__, modId: `m${i % 3}` }]))
      const config = tree.config
      config.setDataset(tree.data, tree.metadata)
      config.setAttribute("x", { attributeID: "lowId" })
      config.setAttribute("topSplit", { attributeID: "modId" })
      config.setAttribute("rightSplit", { attributeID: "hiId" })
      config.setNumberOfCategoriesLimitForRole("rightSplit", 4)

      expect(config.cellIndexer().cellCount).toBe(2 * 3 * 4)  // x * top * right, distinct counts
      expectEveryCaseBucketedByItsOwnValues(config)
    })

    it("assigns each role's overflow to that role's own kOther slot", () => {
      const config = tree.config
      config.setDataset(tree.data, tree.metadata)
      config.setAttribute("x", { attributeID: "lowId" })
      config.setAttribute("topSplit", { attributeID: "hiId" })

      // clamp both roles at once
      config.setNumberOfCategoriesLimitForRole("x", 1)
      config.setNumberOfCategoriesLimitForRole("topSplit", 2)

      const xCats = config.categoryArrayForAttrRole("x", [])
      const topCats = config.categoryArrayForAttrRole("topSplit", [])
      expect(xCats[xCats.length - 1]).toBe(kOther)
      expect(topCats[topCats.length - 1]).toBe(kOther)

      expectEveryCaseBucketedByItsOwnValues(config)
    })

    it("places each case in its own cell when one attribute is on three roles", () => {
      const config = tree.config
      config.setDataset(tree.data, tree.metadata)
      config.setAttribute("topSplit", { attributeID: "hiId" })
      config.setAttribute("rightSplit", { attributeID: "hiId" })
      config.setAttribute("x", { attributeID: "hiId" })
      config.setNumberOfCategoriesLimitForRole("topSplit", 1)
      config.setNumberOfCategoriesLimitForRole("rightSplit", 2)
      config.setNumberOfCategoriesLimitForRole("x", 3)

      // the cell key can't name three values for one attribute, so derive each case's cell from
      // its clamped value in each role and check it was bucketed there
      const indexer = config.cellIndexer()
      const slot = (caseId: string, role: "topSplit" | "rightSplit" | "x") =>
        config.categoryArrayForAttrRole(role).indexOf(config.categoricalValueForCaseInRole(caseId, role))
      const rightCount = config.categoryArrayForAttrRole("rightSplit").length
      const xCount = config.categoryArrayForAttrRole("x").length
      const buckets = config.casesByCellIndex()
      config.allPlottedCases().forEach(caseId => {
        const cellIndex = (slot(caseId, "topSplit") * rightCount + slot(caseId, "rightSplit")) * xCount +
                          slot(caseId, "x")
        expect(buckets[cellIndex]).toContain(caseId)
        expect(config.subPlotCases(indexer.cellKeyForIndex(cellIndex))).toContain(caseId)
      })
    })
  })
})

describe("DataConfigurationModel legend range overrides", () => {
  beforeEach(() => {
    tree = TreeModel.create({ data: {}, metadata: {}, config: {} })
    tree.data.addAttribute({ id: "legId", name: "leg" })
    tree.metadata.setData(tree.data)
    tree.data.addCases(toCanonical(tree.data, [
      { __id__: "c1", leg: 0 },
      { __id__: "c2", leg: 10 },
      { __id__: "c3", leg: 20 },
      { __id__: "c4", leg: 40 }
    ]))
    tree.config.setDataset(tree.data, tree.metadata)
    tree.config.setAttribute("legend", { attributeID: "legId" })
    tree.metadata.setAttributeBinningType("legId", "quantize")
  })

  it("uses the data extent for the quantize domain when no override is set", () => {
    expect(tree.config.attributeType("legend")).toBe("numeric")
    expect(tree.config.legendNumericColorScale.domain()).toEqual([0, 40])
  })

  it("applies a min-only override to the quantize domain", () => {
    tree.metadata.setAttributeLegendMin("legId", 10)
    expect(tree.config.legendNumericColorScale.domain()).toEqual([10, 40])
  })

  it("applies a max-only override to the quantize domain", () => {
    tree.metadata.setAttributeLegendMax("legId", 20)
    expect(tree.config.legendNumericColorScale.domain()).toEqual([0, 20])
  })

  it("applies both override bounds to the quantize domain", () => {
    tree.metadata.setAttributeLegendMin("legId", 10)
    tree.metadata.setAttributeLegendMax("legId", 20)
    expect(tree.config.legendNumericColorScale.domain()).toEqual([10, 20])
  })

  it("colors out-of-range values as missing in quantize mode", () => {
    tree.metadata.setAttributeLegendMin("legId", 10)
    tree.metadata.setAttributeLegendMax("legId", 20)
    // values outside the user-set range are treated as missing rather than clamped into an end bin
    expect(tree.config.getLegendColorForNumericValue(100)).toBe(missingColor)
    expect(tree.config.getLegendColorForNumericValue(-100)).toBe(missingColor)
    // the inclusive endpoints (and an interior value) still get real bin colors
    expect(tree.config.getLegendColorForNumericValue(10)).not.toBe(missingColor)
    expect(tree.config.getLegendColorForNumericValue(15)).not.toBe(missingColor)
    expect(tree.config.getLegendColorForNumericValue(20)).not.toBe(missingColor)
  })

  it("colors out-of-range values as missing in quantile mode", () => {
    tree.metadata.setAttributeBinningType("legId", "quantile")
    tree.metadata.setAttributeLegendMin("legId", 10)
    tree.metadata.setAttributeLegendMax("legId", 20)
    // the override excludes 0 and 40, which become missing rather than clamping to an end bin
    expect(tree.config.getLegendColorForNumericValue(0)).toBe(missingColor)
    expect(tree.config.getLegendColorForNumericValue(40)).toBe(missingColor)
    expect(tree.config.getLegendColorForNumericValue(10)).not.toBe(missingColor)
    expect(tree.config.getLegendColorForNumericValue(20)).not.toBe(missingColor)
  })

  it("excludes out-of-range cases from the end bins, keeping the inclusive endpoints", () => {
    // case ids are auto-generated, so assert on the binned values rather than literal ids
    tree.metadata.setAttributeLegendMin("legId", 10)
    tree.metadata.setAttributeLegendMax("legId", 20)
    const binCount = tree.config.legendNumericColorScale.range().length
    const binnedValues = new Set<number>()
    for (let bin = 0; bin < binCount; bin++) {
      tree.config.getCasesForLegendBin(bin).forEach((id: string) => {
        binnedValues.add(tree.data.getNumeric(id, "legId")!)
      })
    }
    // 0 and 40 are outside [10, 20] and must not be selectable via any bin; the inclusive
    // endpoints 10 and 20 land in the first and last bins respectively.
    expect([...binnedValues].sort((a, b) => a - b)).toEqual([10, 20])
  })

  it("filters trained values to the override range in quantile mode", () => {
    tree.metadata.setAttributeBinningType("legId", "quantile")
    // d3's scaleQuantile.domain() reports the sorted training samples; without an
    // override all four values train the scale
    expect(tree.config.legendNumericColorScale.domain()).toEqual([0, 10, 20, 40])
    // restricting the range drops the out-of-range value from the trained domain
    tree.metadata.setAttributeLegendMax("legId", 20)
    expect(tree.config.legendNumericColorScale.domain()).toEqual([0, 10, 20])
  })
  it("falls back to the data extent when overrides leave the quantize range reversed", () => {
    // an override min above the data, with max cleared, would leave a reversed [50, 40] range
    tree.metadata.setAttributeLegendMin("legId", 50)
    expect(tree.config.legendNumericColorScale.domain()).toEqual([0, 40])
  })
  it("trains on all values when the override range excludes everything in quantile mode", () => {
    tree.metadata.setAttributeBinningType("legId", "quantile")
    // an override min above every value would yield an empty trained set; fall back to all values
    tree.metadata.setAttributeLegendMin("legId", 100)
    expect(tree.config.legendNumericColorScale.domain()).toEqual([0, 10, 20, 40])
  })

  it("reports the effective legend display range (override, else data extent)", () => {
    // no override -> the data extent
    expect(tree.config.legendNumericRange).toEqual({ min: 0, max: 40 })
    tree.metadata.setAttributeLegendMin("legId", 10)
    tree.metadata.setAttributeLegendMax("legId", 20)
    expect(tree.config.legendNumericRange).toEqual({ min: 10, max: 20 })
  })

  it("reports the display range independent of binning type (quantile too)", () => {
    // In quantile mode the trained domain is the data quantiles, but the display range should still
    // reflect the user-set override so the legend endpoints match the Min/Max inputs (CODAP-1292).
    tree.metadata.setAttributeBinningType("legId", "quantile")
    tree.metadata.setAttributeLegendMin("legId", 5)
    tree.metadata.setAttributeLegendMax("legId", 35)
    expect(tree.config.legendNumericRange).toEqual({ min: 5, max: 35 })
  })

  it("falls back to the data extent when the override range is reversed", () => {
    tree.metadata.setAttributeLegendMin("legId", 50) // above the data, with max cleared
    expect(tree.config.legendNumericRange).toEqual({ min: 0, max: 40 })
  })

  it("defaults to the smaller of 5 and the distinct-value count", () => {
    // only 4 distinct legend values, so the default of 5 clamps to 4
    expect(tree.config.legendNumericColorScale.range().length).toBe(4)
  })

  it("uses 5 bins by default once there are at least 5 distinct values", () => {
    tree.data.addCases(toCanonical(tree.data, [
      { __id__: "c5", leg: 60 }, { __id__: "c6", leg: 80 }
    ]))
    expect(tree.config.legendNumericColorScale.range().length).toBe(5)
  })

  it("uses the per-attribute bin count for the number of legend bins", () => {
    tree.metadata.setAttributeBinCount("legId", 3)
    expect(tree.config.legendNumericColorScale.range().length).toBe(3)
  })

  it("clamps the bin count to the number of distinct values", () => {
    // 4 distinct values -> cannot exceed 4 bins even if more are requested
    tree.metadata.setAttributeBinCount("legId", 10)
    expect(tree.config.legendNumericColorScale.range().length).toBe(4)
  })

  it("floors the bin count at 2", () => {
    tree.metadata.setAttributeBinCount("legId", 1)
    expect(tree.config.legendNumericColorScale.range().length).toBe(2)
  })

  it("coerces a fractional stored bin count to an integer", () => {
    // A fractional value can only reach the model by bypassing the (normalizing) setter -- e.g.
    // restoring a hand-edited/legacy snapshot. Patch one in directly to exercise the getter.
    tree.metadata.setAttributeBinCount("legId", 3)
    applyPatch(tree.metadata, { op: "replace", path: "/attributes/legId/scale/binCount", value: 2.6 })
    // the reported count is an integer, matching the rendered color-ramp length
    expect(tree.config.legendBinCount).toBe(3)
    expect(tree.config.legendNumericColorScale.range().length).toBe(3)
  })

  it("builds a scaleThreshold with equal-ratio cut points in logarithmic mode", () => {
    // legend values 0,10,20,40 from beforeEach; smallest positive is 10, max is 40
    tree.metadata.setAttributeBinningType("legId", "logarithmic")
    tree.metadata.setAttributeBinCount("legId", 2)
    // 2 bins -> 1 threshold at the geometric midpoint of [10, 40] = 20
    const thresholds = tree.config.legendNumericColorScale.domain()
    expect(thresholds).toHaveLength(1)
    expect(thresholds[0]).toBeCloseTo(20, 6)
  })

  it("floors the log domain to the smallest positive value (ignoring non-positive data)", () => {
    tree.metadata.setAttributeBinningType("legId", "logarithmic")
    // smallest positive value (10), not the data min (0), is the low endpoint
    expect(tree.config.legendDisplayRange).toEqual({ min: 10, max: 40 })
  })

  it("ignores a Min override <= 0 in logarithmic mode but honors a positive Min and the Max", () => {
    tree.metadata.setAttributeBinningType("legId", "logarithmic")
    tree.metadata.setAttributeLegendMin("legId", -5)   // invalid for log -> ignored
    expect(tree.config.legendDisplayRange.min).toBe(10) // falls back to smallest positive
    tree.metadata.setAttributeLegendMin("legId", 5)     // positive override honored
    tree.metadata.setAttributeLegendMax("legId", 30)
    expect(tree.config.legendDisplayRange).toEqual({ min: 5, max: 30 })
  })

  it("colors non-positive and out-of-range values as missing in logarithmic mode", () => {
    tree.metadata.setAttributeBinningType("legId", "logarithmic")
    // non-positive values are outside the positive log domain -> missing
    expect(tree.config.getLegendColorForNumericValue(-1)).toBe(missingColor)
    expect(tree.config.getLegendColorForNumericValue(0)).toBe(missingColor)
    // a positive value within the domain [10, 40] gets a real bin color
    expect(tree.config.getLegendColorForNumericValue(15)).not.toBe(missingColor)
    // positive values outside the domain are also missing (unified with quantize/quantile)
    tree.metadata.setAttributeLegendMin("legId", 15)
    tree.metadata.setAttributeLegendMax("legId", 30)
    expect(tree.config.getLegendColorForNumericValue(10)).toBe(missingColor)  // below min
    expect(tree.config.getLegendColorForNumericValue(40)).toBe(missingColor)  // above max
  })

  it("falls back to the positive data extent when a logarithmic override range is reversed", () => {
    tree.metadata.setAttributeBinningType("legId", "logarithmic")
    tree.metadata.setAttributeLegendMin("legId", 100)
    tree.metadata.setAttributeLegendMax("legId", 40) // reversed (min >= max)
    // rather than blanking the legend, fall back to the positive data extent [smallest positive, max]
    expect(tree.config.legendDisplayRange).toEqual({ min: 10, max: 40 })
  })

  it("degenerates to a single bin when the data has no positive values", () => {
    // build a dataset with only non-positive legend values (the honest degenerate condition)
    const t = TreeModel.create({ data: {}, metadata: {}, config: {} })
    t.data.addAttribute({ id: "legId", name: "leg" })
    t.metadata.setData(t.data)
    t.data.addCases(toCanonical(t.data, [
      { __id__: "n1", leg: 0 }, { __id__: "n2", leg: -3 }, { __id__: "n3", leg: -10 }
    ]))
    t.config.setDataset(t.data, t.metadata)
    t.config.setAttribute("legend", { attributeID: "legId" })
    t.metadata.setAttributeBinningType("legId", "logarithmic")
    expect(t.config.legendNumericColorScale.domain()).toHaveLength(0)
  })

  it("excludes non-positive cases from the first bin when logarithmic", () => {
    // a negative case (case ids are auto-generated, so assert on values rather than a literal id)
    tree.data.addCases(toCanonical(tree.data, [{ leg: -7 }]))
    tree.metadata.setAttributeBinningType("legId", "logarithmic")
    const firstThreshold = tree.config.legendNumericColorScale.domain()[0]
    const bin0Cases = tree.config.getCasesForLegendBin(0)
    // every case in the first bin must be a positive value below the first threshold; the
    // non-positive case (and the zero from beforeEach) must be excluded as "missing".
    expect(bin0Cases.length).toBeGreaterThan(0)
    bin0Cases.forEach(id => {
      const v = tree.data.getNumeric(id, "legId")!
      expect(v).toBeGreaterThan(0)
      expect(v).toBeLessThan(firstThreshold)
    })
  })

  it("leaves non-degenerate quantile binning as a d3 quantile scale", () => {
    // six distinct values, 3 bins -> standard quantiles, no degeneracy, scale stays a ScaleQuantile
    const t = TreeModel.create({ data: {}, metadata: {}, config: {} })
    t.data.addAttribute({ id: "legId", name: "leg" })
    t.metadata.setData(t.data)
    t.data.addCases(toCanonical(t.data, [
      { leg: 1 }, { leg: 2 }, { leg: 3 }, { leg: 4 }, { leg: 5 }, { leg: 6 }
    ]))
    t.config.setDataset(t.data, t.metadata)
    t.config.setAttribute("legend", { attributeID: "legId" })
    t.metadata.setAttributeBinningType("legId", "quantile")
    t.metadata.setAttributeBinCount("legId", 3)
    // a ScaleQuantile exposes quantiles(); a repaired ScaleThreshold does not
    expect("quantiles" in t.config.legendNumericColorScale).toBe(true)
    expect(t.config.legendBinDataExtents).toBeUndefined()
  })

  it("repairs degenerate quantile binning so distinct values get distinct colors", () => {
    // eight 1s, one 2, one 3; 3 bins. d3 collapses all into the last bin/color.
    const t = TreeModel.create({ data: {}, metadata: {}, config: {} })
    t.data.addAttribute({ id: "legId", name: "leg" })
    t.metadata.setData(t.data)
    const cases = []
    for (let i = 0; i < 8; i++) cases.push({ leg: 1 })
    cases.push({ leg: 2 }); cases.push({ leg: 3 })
    t.data.addCases(toCanonical(t.data, cases))
    t.config.setDataset(t.data, t.metadata)
    t.config.setAttribute("legend", { attributeID: "legId" })
    t.metadata.setAttributeBinningType("legId", "quantile")
    t.metadata.setAttributeBinCount("legId", 3)
    const c1 = t.config.getLegendColorForNumericValue(1)
    const c2 = t.config.getLegendColorForNumericValue(2)
    const c3 = t.config.getLegendColorForNumericValue(3)
    // three distinct colors, none missing
    expect(new Set([c1, c2, c3]).size).toBe(3)
    expect(c1).not.toBe(missingColor)
    // bins partition the data by value, each non-empty
    const v0 = t.config.getCasesForLegendBin(0).map((id: string) => t.data.getNumeric(id, "legId"))
    const v1 = t.config.getCasesForLegendBin(1).map((id: string) => t.data.getNumeric(id, "legId"))
    const v2 = t.config.getCasesForLegendBin(2).map((id: string) => t.data.getNumeric(id, "legId"))
    expect(v0).toEqual([1, 1, 1, 1, 1, 1, 1, 1])
    expect(v1).toEqual([2])
    expect(v2).toEqual([3])
  })

  it("exposes per-bin data extents for a degenerate quantile legend", () => {
    const t = TreeModel.create({ data: {}, metadata: {}, config: {} })
    t.data.addAttribute({ id: "legId", name: "leg" })
    t.metadata.setData(t.data)
    const cases = []
    for (let i = 0; i < 8; i++) cases.push({ leg: 1 })
    cases.push({ leg: 2 }); cases.push({ leg: 3 })
    t.data.addCases(toCanonical(t.data, cases))
    t.config.setDataset(t.data, t.metadata)
    t.config.setAttribute("legend", { attributeID: "legId" })
    t.metadata.setAttributeBinningType("legId", "quantile")
    t.metadata.setAttributeBinCount("legId", 3)
    expect(t.config.legendBinDataExtents).toEqual([
      { min: 1, max: 1 }, { min: 2, max: 2 }, { min: 3, max: 3 }
    ])
  })

  it("does not expose bin extents for quantize or logarithmic legends", () => {
    const t = TreeModel.create({ data: {}, metadata: {}, config: {} })
    t.data.addAttribute({ id: "legId", name: "leg" })
    t.metadata.setData(t.data)
    t.data.addCases(toCanonical(t.data, [{ leg: 1 }, { leg: 2 }, { leg: 3 }]))
    t.config.setDataset(t.data, t.metadata)
    t.config.setAttribute("legend", { attributeID: "legId" })
    t.metadata.setAttributeBinningType("legId", "quantize")
    expect(t.config.legendBinDataExtents).toBeUndefined()
    t.metadata.setAttributeBinningType("legId", "logarithmic")
    expect(t.config.legendBinDataExtents).toBeUndefined()
  })

  it("handles an override that leaves fewer distinct values than the bin count", () => {
    // 6 distinct values -> the bin-count cap allows the default 5 bins
    const t = TreeModel.create({ data: {}, metadata: {}, config: {} })
    t.data.addAttribute({ id: "legId", name: "leg" })
    t.metadata.setData(t.data)
    t.data.addCases(toCanonical(t.data, [
      { leg: 1 }, { leg: 1 }, { leg: 1 }, { leg: 2 }, { leg: 3 }, { leg: 4 }, { leg: 5 }, { leg: 6 }
    ]))
    t.config.setDataset(t.data, t.metadata)
    t.config.setAttribute("legend", { attributeID: "legId" })
    t.metadata.setAttributeBinningType("legId", "quantile")
    t.metadata.setAttributeBinCount("legId", 5)
    // narrow to [1, 2]: trained = [1,1,1,2] has only 2 distinct values (with ties)
    t.metadata.setAttributeLegendMin("legId", 1)
    t.metadata.setAttributeLegendMax("legId", 2)
    // repairs to 2 bins without crashing; the scale has 2 colors, not 5
    expect(() => t.config.legendNumericColorScale).not.toThrow()
    expect(t.config.legendNumericColorScale.range().length).toBe(2)
    expect(t.config.legendBinDataExtents).toEqual([{ min: 1, max: 1 }, { min: 2, max: 2 }])
    // the two in-range values get distinct colors; an out-of-range value is missing
    expect(t.config.getLegendColorForNumericValue(1)).not.toBe(t.config.getLegendColorForNumericValue(2))
    expect(t.config.getLegendColorForNumericValue(5)).toBe(missingColor)
  })

  it("excludes non-positive cases from the single bin of a degenerate logarithmic legend", () => {
    // <= 1 distinct positive value -> degenerate log domain ({}), single-bin scale.
    const t = TreeModel.create({ data: {}, metadata: {}, config: {} })
    t.data.addAttribute({ id: "legId", name: "leg" })
    t.metadata.setData(t.data)
    t.data.addCases(toCanonical(t.data, [{ leg: 5 }, { leg: 5 }, { leg: -1 }]))
    t.config.setDataset(t.data, t.metadata)
    t.config.setAttribute("legend", { attributeID: "legId" })
    t.metadata.setAttributeBinningType("legId", "logarithmic")
    expect(t.config.legendLogDomain).toEqual({})
    // clicking the single bin must not select the non-positive (missing-colored) case
    const binValues = t.config.getCasesForLegendBin(0).map((id: string) => t.data.getNumeric(id, "legId"))
    expect(binValues).toEqual([5, 5])
  })

  it("colors all-equal positive values with the single bin in logarithmic mode", () => {
    // all values the same positive number -> degenerate log domain ({}), single-bin scale.
    // The value should get that bin's color, not the missing color (CODAP-1409 review fix).
    const t = TreeModel.create({ data: {}, metadata: {}, config: {} })
    t.data.addAttribute({ id: "legId", name: "leg" })
    t.metadata.setData(t.data)
    t.data.addCases(toCanonical(t.data, [{ leg: 5 }, { leg: 5 }, { leg: 5 }]))
    t.config.setDataset(t.data, t.metadata)
    t.config.setAttribute("legend", { attributeID: "legId" })
    t.metadata.setAttributeBinningType("legId", "logarithmic")
    expect(t.config.legendLogDomain).toEqual({})
    expect(t.config.getLegendColorForNumericValue(5)).not.toBe(missingColor)
    // non-positive values are still missing in logarithmic mode
    expect(t.config.getLegendColorForNumericValue(-1)).toBe(missingColor)
    expect(t.config.getLegendColorForNumericValue(0)).toBe(missingColor)
  })

  it("switches between standard and repaired quantile bins as the data changes", () => {
    // start non-degenerate: six distinct values
    const t = TreeModel.create({ data: {}, metadata: {}, config: {} })
    t.data.addAttribute({ id: "legId", name: "leg" })
    t.metadata.setData(t.data)
    t.data.addCases(toCanonical(t.data, [
      { __id__: "c1", leg: 1 }, { __id__: "c2", leg: 2 }, { __id__: "c3", leg: 3 },
      { __id__: "c4", leg: 4 }, { __id__: "c5", leg: 5 }, { __id__: "c6", leg: 6 }
    ]))
    t.config.setDataset(t.data, t.metadata)
    t.config.setAttribute("legend", { attributeID: "legId" })
    t.metadata.setAttributeBinningType("legId", "quantile")
    t.metadata.setAttributeBinCount("legId", 3)
    const caseId = (itemId: string) => t.data.getItemChildCaseId(itemId)!
    expect("quantiles" in t.config.legendNumericColorScale).toBe(true)   // d3 quantile scale
    expect(t.config.legendBinDataExtents).toBeUndefined()

    // make it degenerate: four 1s plus 2 and 3
    t.data.setCaseValues([
      { __id__: caseId("c4"), legId: 1 },
      { __id__: caseId("c5"), legId: 1 },
      { __id__: caseId("c6"), legId: 1 }
    ])
    // values are now [1,1,1,1,2,3]
    expect("quantiles" in t.config.legendNumericColorScale).toBe(false)  // repaired threshold scale
    expect(t.config.legendBinDataExtents).toEqual([
      { min: 1, max: 1 }, { min: 2, max: 2 }, { min: 3, max: 3 }
    ])

    // restore distinct values -> back to a standard quantile scale
    t.data.setCaseValues([
      { __id__: caseId("c4"), legId: 4 },
      { __id__: caseId("c5"), legId: 5 },
      { __id__: caseId("c6"), legId: 6 }
    ])
    expect("quantiles" in t.config.legendNumericColorScale).toBe(true)
    expect(t.config.legendBinDataExtents).toBeUndefined()
  })

  it("keeps a locked quantile scale when the data later becomes degenerate (no repair)", () => {
    // start non-degenerate: six distinct values, then lock the quantiles to freeze the scale
    const t = TreeModel.create({ data: {}, metadata: {}, config: {} })
    t.data.addAttribute({ id: "legId", name: "leg" })
    t.metadata.setData(t.data)
    t.data.addCases(toCanonical(t.data, [
      { __id__: "c1", leg: 1 }, { __id__: "c2", leg: 2 }, { __id__: "c3", leg: 3 },
      { __id__: "c4", leg: 4 }, { __id__: "c5", leg: 5 }, { __id__: "c6", leg: 6 }
    ]))
    t.config.setDataset(t.data, t.metadata)
    t.config.setAttribute("legend", { attributeID: "legId" })
    t.metadata.setAttributeBinningType("legId", "quantile")
    t.metadata.setAttributeBinCount("legId", 3)
    t.config.setLegendQuantilesAreLocked(true)
    const frozenThresholds = getScaleThresholds(t.config.legendNumericColorScale)
    const frozenColors = t.config.legendNumericColorScale.range()
    expect(t.config.legendBinDataExtents).toBeUndefined()

    // make the data degenerate (four 1s plus 2 and 3) — unlocked this would trigger the threshold repair
    const caseId = (itemId: string) => t.data.getItemChildCaseId(itemId)!
    t.data.setCaseValues([
      { __id__: caseId("c4"), legId: 1 },
      { __id__: caseId("c5"), legId: 1 },
      { __id__: caseId("c6"), legId: 1 }
    ])
    // the locked edges and colors are still used and the repair's bin extents stay opted out
    expect(getScaleThresholds(t.config.legendNumericColorScale)).toEqual(frozenThresholds)
    expect(t.config.legendNumericColorScale.range()).toEqual(frozenColors)
    expect(t.config.legendBinDataExtents).toBeUndefined()
  })
})

describe("GraphDataConfigurationModel locked legend", () => {
  // Adds a "leg" attribute with one case per value (ids c0, c1, ...) and connects the data.
  function addLegendData(t: Instance<typeof TreeModel>, values: Array<number | string>) {
    t.data.addAttribute({ id: "legId", name: "leg" })
    t.metadata.setData(t.data)
    t.data.addCases(toCanonical(t.data, values.map((leg, i) => ({ __id__: `c${i}`, leg }))))
    t.config.setDataset(t.data, t.metadata)
  }
  // A tree with "leg" as the legend. By default: eleven cases with legend values 0, 10, ..., 100,
  // default (quantile) binning, 5 bins.
  function makeTree(values: Array<number | string> = Array.from({ length: 11 }, (_, i) => i * 10)) {
    const t = TreeModel.create({ data: {}, metadata: {}, config: {} })
    addLegendData(t, values)
    t.config.setAttribute("legend", { attributeID: "legId" })
    return t
  }
  const thresholdsOf = (t: Instance<typeof TreeModel>) => getScaleThresholds(t.config.legendNumericColorScale)
  const caseIdOf = (t: Instance<typeof TreeModel>, itemId: string) => t.data.getItemChildCaseId(itemId)!

  describe("keeps the range, edges, and colors fixed while the data changes", () => {
    it("keeps the range and edges when the top cases are hidden", () => {
      const t = makeTree()
      t.config.setLegendQuantilesAreLocked(true)
      const thresholds = thresholdsOf(t)
      expect(t.config.legendDisplayRange).toEqual({ min: 0, max: 100 })
      expect(t.config.legendLockedMin).toBe(0)
      expect(t.config.legendLockedMax).toBe(100)

      t.config.setHiddenCases([caseIdOf(t, "c10"), caseIdOf(t, "c9")])
      // the live range shrinks, but the legend does not
      expect(t.config.liveLegendDisplayRange).toEqual({ min: 0, max: 80 })
      expect(t.config.legendDisplayRange).toEqual({ min: 0, max: 100 })
      expect(thresholdsOf(t)).toEqual(thresholds)
    })

    it("keeps the displayed bin count when hiding cases lowers the live bin count", () => {
      const t = makeTree()
      t.config.setLegendQuantilesAreLocked(true)
      expect(t.config.displayedLegendBinCount).toBe(5)

      // leave only 3 distinct values visible
      t.config.setHiddenCases(["c3", "c4", "c5", "c6", "c7", "c8", "c9", "c10"].map(id => caseIdOf(t, id)))
      expect(t.config.legendBinCount).toBe(3)
      expect(t.config.displayedLegendBinCount).toBe(5)

      t.config.setLegendQuantilesAreLocked(false)
      expect(t.config.displayedLegendBinCount).toBe(3)
    })

    it("gives a new case above the locked max the missing color", () => {
      const t = makeTree()
      t.config.setLegendQuantilesAreLocked(true)
      t.data.addCases(toCanonical(t.data, [{ __id__: "big", leg: 150 }]))
      expect(t.config.legendDisplayRange).toEqual({ min: 0, max: 100 })
      expect(t.config.getLegendColorForCase(caseIdOf(t, "big"))).toBe(missingColor)
      expect(t.config.getLegendColorForCase(caseIdOf(t, "c10"))).not.toBe(missingColor)
    })

    it("gives a new date above the locked max the missing color", () => {
      const t = makeTree(Array.from({ length: 6 }, (_, i) => `${2020 + i}-06-15`))
      expect(t.config.attributeType("legend")).toBe("date")
      t.config.setLegendQuantilesAreLocked(true)

      t.data.addCases(toCanonical(t.data, [{ __id__: "later", leg: "2030-06-15" }]))
      expect(t.config.getLegendColorForCase(caseIdOf(t, "later"))).toBe(missingColor)
      expect(t.config.getLegendColorForCase(caseIdOf(t, "c5"))).not.toBe(missingColor)
      expect(t.config.getLegendColorForCase(caseIdOf(t, "c0"))).not.toBe(missingColor)
    })

    it("gives a date that doesn't fit its column's order the missing color", () => {
      const t = makeTree(["14/3/2026", "15/3/2026", "16/3/2026", "3/17/2026"])
      expect(t.config.attributeType("legend")).toBe("date")
      expect(t.data.attrFromName("leg")!.dateOrder).toBe("dmy")
      expect(t.config.getLegendColorForCase(caseIdOf(t, "c3"))).toBe(missingColor)
      expect(t.config.getLegendColorForCase(caseIdOf(t, "c0"))).not.toBe(missingColor)
    })

    it("selects the last bin up to the locked max, not the live max", () => {
      const t = makeTree()
      t.config.setLegendQuantilesAreLocked(true)
      const lastBin = thresholdsOf(t).length
      t.config.setHiddenCases([caseIdOf(t, "c10")])
      t.data.addCases(toCanonical(t.data, [{ __id__: "big", leg: 150 }]))
      // the live max is now 150, but the locked max is 100
      expect(t.config.liveLegendDisplayRange.max).toBe(150)
      const binCases = t.config.getCasesForLegendBin(lastBin)
      expect(binCases).not.toContain(caseIdOf(t, "big"))
      expect(binCases).toContain(caseIdOf(t, "c9"))
    })

    it("keeps a locked one-bin legend when a second distinct value arrives", () => {
      const t = makeTree([5, 5])
      t.config.setLegendQuantilesAreLocked(true)
      expect(t.config.legendQuantiles.length).toBe(0)
      expect(t.config.legendDisplayRange).toEqual({ min: 5, max: 5 })

      t.data.addCases(toCanonical(t.data, [{ __id__: "seven", leg: 7 }]))
      expect(t.config.legendNumericColorScale.range().length).toBe(1)
      expect(thresholdsOf(t)).toEqual([])
      expect(t.config.legendDisplayRange).toEqual({ min: 5, max: 5 })
      expect(t.config.getLegendColorForCase(caseIdOf(t, "seven"))).toBe(missingColor)
    })

    it("saves the positive log domain in log mode, and keeps it when a larger value arrives", () => {
      const t = makeTree([-5, 0, 2, 8, 32])
      t.metadata.setAttributeBinningType("legId", "logarithmic")
      const liveThresholds = thresholdsOf(t)
      t.config.setLegendQuantilesAreLocked(true)
      expect(t.config.legendLockedMin).toBe(2)
      expect(t.config.legendLockedMax).toBe(32)
      expect(thresholdsOf(t)).toEqual(liveThresholds)

      // a value above the locked max does not change the locked legend, and is "missing"
      t.data.addCases(toCanonical(t.data, [{ __id__: "big", leg: 100 }]))
      expect(t.config.liveLegendDisplayRange.max).toBe(100)
      expect(t.config.legendDisplayRange).toEqual({ min: 2, max: 32 })
      expect(thresholdsOf(t)).toEqual(liveThresholds)
      expect(t.config.getLegendColorForCase(caseIdOf(t, "big"))).toBe(missingColor)
    })

    // The edges for 0, 10, ..., 100 fall on data values (20, 40, 60, 80) for both bin types, so this
    // also checks that a value exactly on an edge keeps its color.
    it.each(["quantile", "quantize"] as const)(
      "keeps the colors of a locked legend the same as just before it was locked (%s bins)", binningType => {
        const t = makeTree()
        t.metadata.setAttributeBinningType("legId", binningType)
        expect(thresholdsOf(t)).toEqual([20, 40, 60, 80])
        const colorsOfCases = () => t.data.items.map(item => t.config.getLegendColorForCase(caseIdOf(t, item.__id__)))
        const before = colorsOfCases()
        expect(new Set(before).size).toBe(5)
        t.config.setLegendQuantilesAreLocked(true)
        expect(colorsOfCases()).toEqual(before)
      })

    it("keeps the locked range when a Min/Max override is set while locked", () => {
      const t = makeTree()
      t.config.setLegendQuantilesAreLocked(true)
      const thresholds = thresholdsOf(t)
      t.metadata.setAttributeLegendMin("legId", 20)
      t.metadata.setAttributeLegendMax("legId", 60)
      // the live range follows the override, but the locked range wins
      expect(t.config.liveLegendDisplayRange).toEqual({ min: 20, max: 60 })
      expect(t.config.legendDisplayRange).toEqual({ min: 0, max: 100 })
      expect(thresholdsOf(t)).toEqual(thresholds)
      expect(t.config.getLegendColorForCase(caseIdOf(t, "c10"))).not.toBe(missingColor)
    })
  })

  describe("undo and saved state", () => {
    it("restores the lock and its saved values when an unlock is undone", () => {
      const t = makeTree()
      t.config.setLegendQuantilesAreLocked(true)
      const thresholds = thresholdsOf(t)
      t.config.setHiddenCases([caseIdOf(t, "c10")])

      const recorder = recordPatches(t.config)
      t.config.setLegendQuantilesAreLocked(false)
      expect(t.config.legendDisplayRange).toEqual({ min: 0, max: 90 })
      recorder.stop()
      recorder.undo()

      expect(t.config.legendQuantilesAreLocked).toBe(true)
      expect(thresholdsOf(t)).toEqual(thresholds)
      expect(t.config.legendDisplayRange).toEqual({ min: 0, max: 100 })
    })

    // Creates a config from a snapshot, then connects data with only two distinct values (15, 25).
    function makeTreeFromConfigSnapshot(lockProps: Record<string, unknown>) {
      const t = TreeModel.create({
        data: {}, metadata: {},
        config: { _attributeDescriptions: { legend: { attributeID: "legId" } }, ...lockProps }
      })
      // the snapshot already sets the legend attribute, so no setAttribute here
      addLegendData(t, [15, 25])
      return t
    }

    it("builds the scale and range from a snapshot, even with fewer distinct values than bins", () => {
      const t = makeTreeFromConfigSnapshot({
        legendQuantilesAreLocked: true, legendQuantiles: [10, 20, 30, 40], legendLockedMin: 0, legendLockedMax: 50
      })
      expect(t.config.legendBinCount).toBe(2)
      expect(thresholdsOf(t)).toEqual([10, 20, 30, 40])
      expect(t.config.legendNumericColorScale.range().length).toBe(5)
      expect(t.config.legendDisplayRange).toEqual({ min: 0, max: 50 })
    })

    it("loads an old locked snapshot without a saved min and max, using the live range", () => {
      const t = makeTreeFromConfigSnapshot({ legendQuantilesAreLocked: true, legendQuantiles: [10, 20, 30, 40] })
      expect(thresholdsOf(t)).toEqual([10, 20, 30, 40])
      expect(t.config.legendNumericColorScale.range().length).toBe(5)
      expect(t.config.legendDisplayRange).toEqual({ min: 15, max: 25 })
    })

    it("uses the live legend for a locked snapshot with no saved values", () => {
      const t = makeTreeFromConfigSnapshot({ legendQuantilesAreLocked: true })
      expect(t.config.hasLockedLegendScale).toBe(false)
      expect(t.config.displayedLegendBinCount).toBe(2)
      expect(thresholdsOf(t)).toEqual(getScaleThresholds(t.config.liveLegendNumericColorScale))
      expect(t.config.legendDisplayRange).toEqual({ min: 15, max: 25 })
    })
  })

  describe("recomputes the locked values when the legend attribute changes", () => {
    // Adds a numeric attribute with values 1000, 1100, ..., 2000 (no overlap with leg's 0..100),
    // and a categorical attribute.
    function addOtherAttributes(t: Instance<typeof TreeModel>) {
      t.data.addAttribute({ id: "bigId", name: "big" })
      t.data.addAttribute({ id: "catId", name: "cat" })
      t.data.setCaseValues(Array.from({ length: 11 }, (_, i) => (
        { __id__: caseIdOf(t, `c${i}`), bigId: 1000 + i * 100, catId: i % 2 ? "odd" : "even" }
      )))
    }
    // the locked values match what the live data gives now
    function expectLockedToMatchLive(t: Instance<typeof TreeModel>) {
      expect(t.config.legendQuantilesAreLocked).toBe(true)
      expect(t.config.legendQuantiles.slice()).toEqual(getScaleThresholds(t.config.liveLegendNumericColorScale))
      expect(t.config.legendDisplayRange).toEqual(t.config.liveLegendDisplayRange)
    }

    it("uses the new attribute's values when it does not overlap the old one", () => {
      const t = makeTree()
      addOtherAttributes(t)
      t.config.setLegendQuantilesAreLocked(true)
      expect(t.config.legendDisplayRange).toEqual({ min: 0, max: 100 })

      t.config.setAttribute("legend", { attributeID: "bigId" })
      expect(t.config.legendDisplayRange).toEqual({ min: 1000, max: 2000 })
      expect(thresholdsOf(t).every(edge => edge > 1000 && edge < 2000)).toBe(true)
      expectLockedToMatchLive(t)
    })

    // The lock and its saved values, to compare with the cleared state
    const lockState = (t: Instance<typeof TreeModel>) => ({
      locked: t.config.legendQuantilesAreLocked,
      quantiles: t.config.legendQuantiles.slice(),
      min: t.config.legendLockedMin,
      max: t.config.legendLockedMax
    })
    const kUnlocked = { locked: false, quantiles: [], min: undefined, max: undefined }

    it("unlocks when the legend changes to a categorical attribute, and stays unlocked after", () => {
      const t = makeTree()
      addOtherAttributes(t)
      t.config.setLegendQuantilesAreLocked(true)

      t.config.setAttribute("legend", { attributeID: "catId" })
      expect(lockState(t)).toEqual(kUnlocked)

      t.config.setAttribute("legend", { attributeID: "bigId" })
      expect(lockState(t)).toEqual(kUnlocked)
    })

    it("unlocks when the legend is treated as categorical", () => {
      const t = makeTree()
      t.config.setLegendQuantilesAreLocked(true)
      t.config.setAttributeType("legend", "categorical")
      expect(lockState(t)).toEqual(kUnlocked)
    })

    it("unlocks when the legend attribute is removed", () => {
      const t = makeTree()
      t.config.setLegendQuantilesAreLocked(true)
      t.config.removeAttributeFromRole("legend", "legId")
      expect(lockState(t)).toEqual(kUnlocked)
    })

    it("unlocks when the attributes are cleared", () => {
      const t = makeTree()
      t.config.setLegendQuantilesAreLocked(true)
      t.config.clearAttributes()
      expect(lockState(t)).toEqual(kUnlocked)
    })

    it("restores the lock when the removal is undone", () => {
      const t = makeTree()
      t.config.setLegendQuantilesAreLocked(true)
      const thresholds = thresholdsOf(t)

      const recorder = recordPatches(t.config)
      t.config.removeAttributeFromRole("legend", "legId")
      recorder.stop()
      expect(lockState(t)).toEqual(kUnlocked)
      recorder.undo()

      expect(t.config.attributeID("legend")).toBe("legId")
      expect(t.config.legendQuantilesAreLocked).toBe(true)
      expect(thresholdsOf(t)).toEqual(thresholds)
      expect(t.config.legendDisplayRange).toEqual({ min: 0, max: 100 })
    })

    it("recomputes when the legend is treated as a date", () => {
      const t = makeTree()
      t.config.setLegendQuantilesAreLocked(true)
      // Hide the top cases first. The locked values do not change, so a change after "Treat as"
      // shows that the values were recomputed.
      t.config.setHiddenCases([caseIdOf(t, "c10"), caseIdOf(t, "c9")])
      expect(t.config.legendDisplayRange).toEqual({ min: 0, max: 100 })

      t.config.setAttributeType("legend", "date")
      expect(t.config.legendDisplayRange).toEqual({ min: 0, max: 80 })
      expectLockedToMatchLive(t)
    })

    it("restores the old locked values when the attribute change is undone", () => {
      const t = makeTree()
      addOtherAttributes(t)
      t.config.setLegendQuantilesAreLocked(true)
      const thresholds = thresholdsOf(t)

      const recorder = recordPatches(t.config)
      t.config.setAttribute("legend", { attributeID: "bigId" })
      recorder.stop()
      expect(t.config.legendDisplayRange).toEqual({ min: 1000, max: 2000 })
      recorder.undo()

      expect(t.config.attributeID("legend")).toBe("legId")
      expect(t.config.legendQuantilesAreLocked).toBe(true)
      expect(thresholdsOf(t)).toEqual(thresholds)
      expect(t.config.legendDisplayRange).toEqual({ min: 0, max: 100 })
    })

    it("keeps the locked values when the same legend attribute is set again", () => {
      const t = makeTree()
      t.config.setLegendQuantilesAreLocked(true)
      const thresholds = thresholdsOf(t)
      t.config.setHiddenCases([caseIdOf(t, "c10"), caseIdOf(t, "c9")])

      t.config.setAttribute("legend", { attributeID: "legId" })
      expect(t.config.legendDisplayRange).toEqual({ min: 0, max: 100 })
      expect(thresholdsOf(t)).toEqual(thresholds)
    })

    it("keeps the locked values when the legend is set to the type it already has", () => {
      const t = makeTree()
      t.config.setLegendQuantilesAreLocked(true)
      const thresholds = thresholdsOf(t)
      t.config.setHiddenCases([caseIdOf(t, "c10"), caseIdOf(t, "c9")])

      t.config.setAttributeType("legend", "numeric")
      expect(t.config.legendDisplayRange).toEqual({ min: 0, max: 100 })
      expect(thresholdsOf(t)).toEqual(thresholds)
    })

    it("does not change the locked values when another role's attribute changes", () => {
      const t = makeTree()
      addOtherAttributes(t)
      t.config.setLegendQuantilesAreLocked(true)
      t.config.setHiddenCases([caseIdOf(t, "c10")])
      t.config.setAttribute("x", { attributeID: "bigId" })
      t.config.setAttributeType("x", "categorical")
      expect(t.config.legendDisplayRange).toEqual({ min: 0, max: 100 })
    })
  })
})

describe("DataConfigurationModel legend point shapes", () => {
  beforeEach(() => {
    tree = TreeModel.create({ data: {}, metadata: {}, config: {} })
    tree.data.addAttribute({ id: "legId", name: "leg" })
    tree.metadata.setData(tree.data)
    tree.data.addCases(toCanonical(tree.data, [
      { __id__: "c1", leg: "land" },
      { __id__: "c2", leg: "water" }
    ]))
    tree.config.setDataset(tree.data, tree.metadata)
    tree.config.setAttribute("legend", { attributeID: "legId" })
  })

  it("reports the default shape before anything is assigned", () => {
    expect(tree.config.attributeType("legend")).toBe("categorical")
    expect(tree.config.getLegendShapeForCategory("land")).toBe("circle")
    expect(tree.config.getLegendShapeForCategory("water")).toBe("circle")
  })

  it("round-trips a shape through the category set", () => {
    tree.config.setLegendShapeForCategory("land", "star")
    expect(tree.config.getLegendShapeForCategory("land")).toBe("star")
    // sibling categories are unaffected
    expect(tree.config.getLegendShapeForCategory("water")).toBe("circle")
  })

  it("stores the shape on the shared category set, not on the configuration", () => {
    // two configurations over the same legend attribute must agree, which is the reason
    // per-category shape lives on the attribute's category set
    tree.config.setLegendShapeForCategory("land", "diamond")
    const categorySet = tree.metadata.getCategorySet("legId")
    expect(categorySet?.shapeForCategory("land")).toBe("diamond")
  })

  it("inherits the display's shape for a category with none of its own", () => {
    /*
     * A shape chosen before a legend existed must survive the legend being added. Colors are
     * replaced by something meaningful when a legend takes over -- distinct palette colors per
     * category -- but there is no shape palette, so replacing shapes with the bare default would
     * discard the user's choice and hand back nothing.
     */
    expect(tree.config.getLegendShapeForCategory("land", "star")).toBe("star")
    expect(tree.config.getLegendShapeForCategory("water", "star")).toBe("star")
  })

  it("prefers a category's own shape over the inherited one", () => {
    tree.config.setLegendShapeForCategory("land", "diamond")
    expect(tree.config.getLegendShapeForCategory("land", "star")).toBe("diamond")
    // its siblings still inherit
    expect(tree.config.getLegendShapeForCategory("water", "star")).toBe("star")
  })

  it("resolves a case to the inherited shape when its category has none", () => {
    const caseId = tree.data.itemIds[0]
    expect(tree.config.getLegendShapeForCase(caseId, "plus")).toBe("plus")

    tree.config.setLegendShapeForCategory("land", "x")
    expect(tree.config.getLegendShapeForCase(caseId, "plus")).toBe("x")
  })

  it("works when called as a detached reference, which is how the plots call it", () => {
    /*
     * A plot hands these to setPointCoordinates as bare function references --
     * `getLegendColor = dataConfig.getLegendColorForCase` -- and calls them unbound, so `this`
     * inside them is undefined. Anything they need from the model has to come through `self`.
     */
    const caseId = tree.data.items[0].__id__
    const getShape = tree.config.getLegendShapeForCase
    const getColor = tree.config.getLegendColorForCase

    expect(() => getShape(caseId, "star")).not.toThrow()
    expect(() => getColor(caseId)).not.toThrow()
  })

  it("falls back rather than speaking for a group when the legend is below the plotted cases", () => {
    /*
     * With the legend attribute in a more childmost collection than the plotted cases, a point
     * stands for several children at once and getStrValue would resolve through an arbitrary one of
     * them, so that child's shape would be attributed to the whole group. The color path already
     * refuses this; the shape path has to agree with it.
     */
    tree.data.addAttribute({ id: "xId", name: "x" })
    tree.data.setCaseValues([
      { __id__: "c1", xId: "shared" },
      { __id__: "c2", xId: "shared" }
    ])
    tree.config.setAttribute("x", { attributeID: "xId" })
    // x becomes the parent collection, leaving the legend childmost
    tree.data.moveAttributeToNewCollection("xId")
    expect(tree.config.legendCollectionIsMoreChildmost).toBe(true)

    tree.config.setLegendShapeForCategory("land", "diamond")
    const parentCaseId = tree.data.items[0].__id__
    expect(tree.config.getLegendShapeForCase(parentCaseId, "star")).toBe("star")
  })

  describe("an assigned legend attribute this display cannot honor", () => {
    // The same hierarchy as the fallback test above: x in the parent, legend left childmost.
    const makeLegendChildmost = () => {
      tree.data.addAttribute({ id: "xId", name: "x" })
      tree.data.setCaseValues([
        { __id__: "c1", xId: "shared" },
        { __id__: "c2", xId: "shared" }
      ])
      tree.config.setAttribute("x", { attributeID: "xId" })
      tree.data.moveAttributeToNewCollection("xId")
    }

    it("is reported as inoperable rather than dropped", () => {
      /*
       * The graph's attributeDescriptionForRole override keeps the description the base filters
       * out, so neither attributeID nor attributeType can answer this on its own.
       */
      expect(tree.config.legendAttributeIsInoperable).toBe(false)

      makeLegendChildmost()

      expect(tree.config.legendAttributeIsInoperable).toBe(true)
      // the assignment is still the user's, and the legend has to be able to name it to remove it
      expect(tree.config.assignedLegendAttributeID).toBe("legId")
    })

    it("is not reported inoperable once the plotted cases reach it again", () => {
      makeLegendChildmost()
      expect(tree.config.legendAttributeIsInoperable).toBe(true)

      // plotting a childmost attribute puts the legend back within reach
      tree.config.setAttribute("x", { attributeID: "legId" })

      expect(tree.config.legendAttributeIsInoperable).toBe(false)
    })

    it("draws its points in the missing-value color", () => {
      // the base configuration reaches the same answer by a different route; see
      // data-configuration-legend-operability.test.ts
      makeLegendChildmost()

      expect(tree.config.attributeID("legend")).toBe("legId")
      expect(tree.config.getLegendColorForCase(tree.data.items[0].__id__)).toBe(missingColor)
    })

    it("does not report a deleted attribute as inoperable", () => {
      /*
       * Deleting an attribute leaves its ID behind in the legend description (see the todo in
       * getLegendColorForCase), and no collection holds it, so the allowed-check says no. Without
       * a liveness check that reads as inoperable and the legend renders a nameless message.
       */
      tree.config.setAttribute("legend", { attributeID: "goneId" })

      expect(tree.config.legendAttributeIsInoperable).toBe(false)
    })

    it("reports nothing assigned when there is no legend attribute", () => {
      tree.config.setAttribute("legend", { attributeID: "" })

      expect(tree.config.assignedLegendAttributeID).toBe("")
      expect(tree.config.legendAttributeIsInoperable).toBe(false)
    })
  })

  it("falls back to the default when there is no legend attribute", () => {
    tree.config.setAttribute("legend", { attributeID: "" })
    // no category set to consult, so reads resolve rather than returning undefined
    expect(tree.config.getLegendShapeForCategory("land")).toBe("circle")
    // and assignment is a no-op rather than a crash
    expect(() => tree.config.setLegendShapeForCategory("land", "star")).not.toThrow()
  })
})
