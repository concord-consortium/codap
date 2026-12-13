import { when } from "mobx"
import { Instance } from "mobx-state-tree"
import { appState } from "../../models/app-state"
import { featureFlagManager } from "../../models/feature-flags/feature-flag-manager"
import { TreeManager } from "../../models/history/tree-manager"
import { getTileDataSet } from "../../models/shared/shared-data-tile-utils"
import { getTitle } from "../../models/tiles/tile-content-info"
import { configureSliderFromAttribute, isSliderAttributeDropAllowed } from "./slider-attribute-drop"
import { setupSliderAndData, spySliderEvents, withSliderHistory } from "./slider-test-utils"

describe("isSliderAttributeDropAllowed", () => {
  afterEach(() => featureFlagManager.setServerConfig({}))

  it("rejects every drop when the flag is off, even onto an existing range slider", async () => {
    const { dataSet, slider } = await setupSliderAndData()
    const a3 = dataSet.attrFromName("a3")!.id
    expect(isSliderAttributeDropAllowed(slider, dataSet, a3)).toBe(false)
    slider.setSliderType("visibility")
    expect(isSliderAttributeDropAllowed(slider, dataSet, a3)).toBe(false)
  })

  it("accepts numeric attributes onto a variable slider when visibilitySlider is on", async () => {
    featureFlagManager.setServerConfig({ visibilitySlider: "on" })
    const { dataSet, slider } = await setupSliderAndData()
    expect(isSliderAttributeDropAllowed(slider, dataSet, dataSet.attrFromName("a3")!.id)).toBe(true)
    expect(isSliderAttributeDropAllowed(slider, dataSet, dataSet.attrFromName("a1")!.id)).toBe(false)
    expect(isSliderAttributeDropAllowed(slider, undefined, "x")).toBe(false)
  })

  it("rejects a numeric attribute with no values, since it can't configure the slider", async () => {
    featureFlagManager.setServerConfig({ visibilitySlider: "on" })
    const { dataSet, slider } = await setupSliderAndData()
    const empty = dataSet.addAttribute({ name: "empty", userType: "numeric" })
    expect(isSliderAttributeDropAllowed(slider, dataSet, empty.id)).toBe(false)
  })

  it("rejects an attribute that has a formula", async () => {
    featureFlagManager.setServerConfig({ visibilitySlider: "on" })
    const { dataSet, slider } = await setupSliderAndData()
    const idx = dataSet.addAttribute({ name: "idx", formula: { display: "caseIndex" } })
    // give it values (formulas aren't evaluated in this setup), so only the formula can reject it
    dataSet.setCaseValues(dataSet.itemIds.map((__id__, i) => ({ __id__, [idx.id]: i + 1 })))
    expect(isSliderAttributeDropAllowed(slider, dataSet, idx.id)).toBe(false)
  })

  it("rejects a drop of the attribute the slider is already bound to", async () => {
    featureFlagManager.setServerConfig({ visibilitySlider: "on" })
    const { dataSet, slider } = await setupSliderAndData()
    const a3 = dataSet.attrFromName("a3")!
    slider.configureFromAttribute(dataSet, a3.id)
    expect(isSliderAttributeDropAllowed(slider, dataSet, a3.id)).toBe(false)
    expect(isSliderAttributeDropAllowed(slider, dataSet, dataSet.attrFromName("a4")!.id)).toBe(true)
  })

  it("gates a drop onto a selection slider on selectionSlider", async () => {
    featureFlagManager.setServerConfig({ visibilitySlider: "on" })
    const { dataSet, slider } = await setupSliderAndData()
    slider.setSliderType("selection")
    const a3 = dataSet.attrFromName("a3")!.id
    expect(isSliderAttributeDropAllowed(slider, dataSet, a3)).toBe(false)
    featureFlagManager.setServerConfig({ selectionSlider: "on" })
    expect(isSliderAttributeDropAllowed(slider, dataSet, a3)).toBe(true)
  })
})

describe("configureSliderFromAttribute", () => {
  it("titles the slider by the bound collection, following it when it's renamed", async () => {
    const { dataSet, tile } = await setupSliderAndData()
    configureSliderFromAttribute(tile, dataSet, dataSet.attrFromName("a3")!.id)
    expect(getTitle(tile)).toBe(dataSet.childCollection.title)
    dataSet.childCollection.setName("Measurements")
    expect(getTitle(tile)).toBe("Measurements")
  })

  it("titles the slider by the childmost collection without storing a title, and undoes as one step", async () => {
    const { dataSet, tile, slider } = await setupSliderAndData()
    const manager = appState.document.treeManagerAPI as Instance<typeof TreeManager>
    const settle = () => when(() => manager.activeHistoryEntries.length === 0, { timeout: 500 })
    appState.document.treeMonitor!.enableMonitoring()
    try {
      await settle()
      const before = {
        title: getTitle(tile), domain: [...slider.axis.domain], value: slider.value,
        range: [slider.rangeLow, slider.rangeHigh]
      }

      expect(configureSliderFromAttribute(tile, dataSet, dataSet.attrFromName("a3")!.id)).toBe(true)
      await settle()
      expect(slider.sliderType).toBe("visibility")
      expect(getTitle(tile)).toBe(dataSet.childCollection.title)
      // the title is derived from the binding, not stored
      expect(tile._title).toBeUndefined()
      expect(getTileDataSet(slider)).toBe(dataSet)

      appState.document.undoLastAction()
      await settle()
      expect(slider.sliderType).toBe("variable")
      expect(slider.dataSetId).toBeUndefined()
      expect(slider.axis.domain).toEqual(before.domain)
      expect(slider.value).toBe(before.value)
      expect([slider.rangeLow, slider.rangeHigh]).toEqual(before.range)
      expect(getTitle(tile)).toBe(before.title)
      expect(getTileDataSet(slider)).toBeUndefined()
    }
    finally {
      appState.document.treeMonitor!.disableMonitoring()
    }
  })

  it("records nothing for an attribute with no values", async () => {
    const { dataSet, tile } = await setupSliderAndData()
    const empty = dataSet.addAttribute({ name: "empty", userType: "numeric" })
    const manager = appState.document.treeManagerAPI as Instance<typeof TreeManager>
    // history entries complete asynchronously, so let the setup's settle before counting them
    const settle = () => when(() => manager.activeHistoryEntries.length === 0, { timeout: 500 })
    appState.document.treeMonitor!.enableMonitoring()
    try {
      await settle()
      const undoLevels = manager.undoStore.undoLevels

      expect(configureSliderFromAttribute(tile, dataSet, empty.id)).toBe(false)
      await settle()
      expect(manager.undoStore.undoLevels).toBe(undoLevels)
    }
    finally {
      appState.document.treeMonitor!.disableMonitoring()
    }
  })

  it("leaves a slider alone when given the attribute it's already bound to", async () => {
    const { dataSet, tile, slider } = await setupSliderAndData()
    const a3 = dataSet.attrFromName("a3")!
    configureSliderFromAttribute(tile, dataSet, a3.id)
    slider.setAxisMax(10)
    slider.setRange(2, 4)
    const manager = appState.document.treeManagerAPI as Instance<typeof TreeManager>
    const settle = () => when(() => manager.activeHistoryEntries.length === 0, { timeout: 500 })
    appState.document.treeMonitor!.enableMonitoring()
    try {
      await settle()
      const undoLevels = manager.undoStore.undoLevels

      expect(configureSliderFromAttribute(tile, dataSet, a3.id)).toBe(false)
      await settle()
      expect(manager.undoStore.undoLevels).toBe(undoLevels)
      expect(slider.axis.domain).toEqual([1, 10])
      expect([slider.rangeLow, slider.rangeHigh]).toEqual([2, 4])
    }
    finally {
      appState.document.treeMonitor!.disableMonitoring()
    }
  })
})

describe("configureSliderFromAttribute logs and plugin notices", () => {
  it("logs the slider, dataset and attribute, and notifies plugins of the attribute and of its undo", async () => {
    const { content, dataSet, tile, slider } = await setupSliderAndData()
    await withSliderHistory(async settle => {
      const events = spySliderEvents(content)
      configureSliderFromAttribute(tile, dataSet, dataSet.attrFromName("a3")!.id)
      await settle()
      expect(events.logs().map(({ message }) => message)).toEqual([
        `sliderConfigureFromAttribute: { "name": "${slider.name}", "dataset": "${dataSet.name}", "attribute": "a3" }`
      ])
      expect(events.notices()).toEqual([expect.objectContaining({
        operation: "change slider attribute", dataContext: dataSet.name, attribute: "a3",
        state: expect.objectContaining({ sliderType: "visibility", attribute: "a3" })
      })])
      events.clear()
      appState.document.undoLastAction()
      await settle()
      expect(events.notices()).toEqual([expect.objectContaining({
        operation: "change slider attribute", state: expect.objectContaining({ sliderType: "variable" })
      })])
    })
  })
})

describe("configureSliderFromAttribute on a paused selection slider", () => {
  afterEach(() => featureFlagManager.setServerConfig({}))

  it("logs only the binding, not the resume that comes with it", async () => {
    featureFlagManager.setServerConfig({ selectionSlider: "on" })
    const { content, dataSet, tile, slider } = await setupSliderAndData()
    slider.setSliderType("selection")
    slider.configureFromAttribute(dataSet, dataSet.attrFromName("a3")!.id)
    expect(slider.isSelectionPaused).toBe(true)
    const events = spySliderEvents(content)
    configureSliderFromAttribute(tile, dataSet, dataSet.attrFromName("a4")!.id)
    expect(slider.ownsSelection).toBe(true)
    expect(events.logs().map(({ message }) => message)).toEqual([
      `sliderConfigureFromAttribute: { "name": "${slider.name}", "dataset": "${dataSet.name}", "attribute": "a4" }`
    ])
    expect(events.notices().map(({ operation }) => operation)).toEqual(["change slider attribute"])
  })
})
