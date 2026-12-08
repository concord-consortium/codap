import { act, fireEvent, render, screen } from "@testing-library/react"
import { DndContext } from "@dnd-kit/core"
import { Instance } from "mobx-state-tree"
import { appState } from "../../models/app-state"
import { TreeManager } from "../../models/history/tree-manager"
import { DocumentContainerContext } from "../../hooks/use-document-container-context"
import { TileModelContext } from "../../hooks/use-tile-model-context"
import { ITileSelection, TileSelectionContext } from "../../hooks/use-tile-selection-context"
import { ITileModel } from "../../models/tiles/tile-model"
import { zoomAxis } from "../axis/axis-utils"
import { tileAxisDomainChangeNotices } from "../axis/models/axis-notifications"
import { SliderComponent } from "./slider-component"
import { sliderAxisBoundsNotification, sliderChangeNotices } from "./slider-notifications"
import { DataSet } from "../../models/data/data-set"
import { addDataSetCopy, setupSliderAndData, spySliderEvents, withSliderHistory } from "./slider-test-utils"

// jsdom has no layout, so the slider is given a width, which gives its axis a length to drag
jest.mock("react-resize-detector", () => ({
  useResizeDetector: () => ({ width: 500, height: 100, ref: () => undefined })
}))

const tileSelection: ITileSelection = {
  isTileSelected: () => false,
  selectTile: () => undefined,
  addFocusIgnoreFn: () => () => undefined
}

function renderSlider(tile: ITileModel) {
  const containerRef = { current: document.body }
  return render(
    <DndContext>
      <TileSelectionContext.Provider value={tileSelection}>
        <DocumentContainerContext.Provider value={containerRef}>
          <TileModelContext.Provider value={tile}>
            <SliderComponent tile={tile}/>
          </TileModelContext.Provider>
        </DocumentContainerContext.Provider>
      </TileSelectionContext.Provider>
    </DndContext>
  )
}

describe("dragging a slider's axis", () => {
  it("logs the new bounds and notifies plugins with `change axis bounds` and the slider's state", async () => {
    const { content, tile, slider } = await setupSliderAndData()
    renderSlider(tile)
    const events = spySliderEvents(content)
    const [lower, upper] = slider.axis.domain
    // the middle rect translates the axis
    const rect = screen.getByTestId("axis-drag-rect-bottom-1")
    fireEvent.mouseDown(rect, { button: 0, clientX: 100, clientY: 10, view: window })
    fireEvent.mouseMove(window, { clientX: 150, clientY: 10, view: window })
    fireEvent.mouseUp(window, { clientX: 150, clientY: 10, view: window })
    const [newLower, newUpper] = slider.axis.domain
    expect(newLower).not.toBe(lower)
    expect(newUpper - newLower).toBeCloseTo(upper - lower)
    expect(events.logs().map(({ message }) => message))
      .toEqual([`Axis domain change: lower: ${newLower}, upper: ${newUpper}`])
    expect(events.notices()).toEqual([expect.objectContaining({
      operation: "change axis bounds", newBounds: { lower: newLower, upper: newUpper },
      state: expect.objectContaining({ lowerBound: newLower, upperBound: newUpper })
    })])
  })
})

describe("clicking a slider's axis without dragging it", () => {
  it("logs nothing, notifies no plugin, and makes no undo entry", async () => {
    const { content, tile, slider } = await setupSliderAndData()
    renderSlider(tile)
    await withSliderHistory(async settle => {
      const events = spySliderEvents(content)
      const domain = [...slider.axis.domain]
      const undoStore = (appState.document.treeManagerAPI as Instance<typeof TreeManager>).undoStore
      const undoLevels = undoStore.undoLevels
      const rect = screen.getByTestId("axis-drag-rect-bottom-1")
      fireEvent.mouseDown(rect, { button: 0, clientX: 300, clientY: 10, view: window })
      fireEvent.mouseUp(window, { clientX: 300, clientY: 10, view: window })
      await settle()
      expect(slider.axis.domain).toEqual(domain)
      expect(slider.axis.isUpdatingDynamically).toBe(false)
      expect(events.logs()).toEqual([])
      expect(events.notices()).toEqual([])
      expect(undoStore.undoLevels).toBe(undoLevels)
    })
  })
})

describe("undoing a slider's axis drag", () => {
  it("reports the range from before the drag, not the one the dragged axis limited it to", async () => {
    const { content, dataSet, tile, slider } = await setupSliderAndData()
    slider.configureFromAttribute(dataSet, dataSet.attrFromName("a3")!.id)
    const [lower, upper] = slider.axis.domain
    slider.setRange(lower, lower + slider.width)
    const [low, high] = [slider.rangeLow, slider.rangeHigh]
    renderSlider(tile)
    await withSliderHistory(async settle => {
      const events = spySliderEvents(content)
      // dragging the axis to the left by a quarter of its length moves its lower bound above the range's low end
      const rect = screen.getByTestId("axis-drag-rect-bottom-1")
      fireEvent.mouseDown(rect, { button: 0, clientX: 300, clientY: 10, view: window })
      fireEvent.mouseMove(window, { clientX: 175, clientY: 10, view: window })
      fireEvent.mouseUp(window, { clientX: 175, clientY: 10, view: window })
      await settle()
      expect(slider.rangeLow).toBeGreaterThan(low)
      events.clear()
      act(() => appState.document.undoLastAction())
      await act(() => settle())
      expect(slider.axis.domain).toEqual([lower, upper])
      expect([slider.rangeLow, slider.rangeHigh]).toEqual([low, high])
      expect(events.notices()).toEqual([expect.objectContaining({
        operation: "change axis bounds",
        state: expect.objectContaining({ lowValue: low, highValue: high, lowerBound: lower })
      })])
    })
  })
})

describe("zooming an axis", () => {
  it("sends the notices its caller supplies for the new domain", async () => {
    const { content, tile, slider } = await setupSliderAndData()
    const events = spySliderEvents(content)
    const domainChangeNotices = jest.fn(tileAxisDomainChangeNotices(tile))
    zoomAxis(slider.axis, 5, 0.5, undefined, domainChangeNotices)
    const [lower, upper] = slider.axis.domain
    expect(domainChangeNotices).toHaveBeenCalledWith([lower, upper])
    expect(events.notices()).toEqual([expect.objectContaining({
      operation: "change axis bounds", newBounds: { lower, upper }
    })])
  })

  it("reports the value within the zoomed bounds, as the slider keeps it", async () => {
    const { content, tile, slider } = await setupSliderAndData()
    slider.setValue(0.5)
    const events = spySliderEvents(content)
    zoomAxis(slider.axis, 6, 0.5, undefined,
             () => sliderChangeNotices(tile, (state, sliderTile) => sliderAxisBoundsNotification(sliderTile, state)))
    const [lower, upper] = slider.axis.domain
    expect(lower).toBeGreaterThan(0.5)
    expect(slider.value).toBe(lower)
    expect(events.notices()).toEqual([expect.objectContaining({
      operation: "change axis bounds",
      state: expect.objectContaining({ value: lower, lowerBound: lower, upperBound: upper })
    })])
  })

  it("reports the value rounded to its multiple, as the slider keeps it", async () => {
    const { content, tile, slider } = await setupSliderAndData()
    slider.axis.setMinimum(0)
    slider.axis.setMaximum(10)
    slider.setMultipleOf(2)
    slider.setValue(8)
    const events = spySliderEvents(content)
    zoomAxis(slider.axis, 4, 0.5, undefined,
             () => sliderChangeNotices(tile, (state, sliderTile) => sliderAxisBoundsNotification(sliderTile, state)))
    // the new maximum, 7, is off the multiple, so the value is the multiple below it
    expect(slider.axis.domain).toEqual([2, 7])
    expect(slider.value).toBe(6)
    expect(events.notices()).toEqual([expect.objectContaining({
      operation: "change axis bounds", state: expect.objectContaining({ value: 6 })
    })])
  })

  it("reports a zero-width range snapped to the data, as the slider keeps it", async () => {
    const { content, tile, slider } = await setupSliderAndData()
    const source = DataSet.create({ name: "values", collections: [{ name: "Cases" }] })
    source.addAttribute({ name: "x" })
    source.addCases([{ x: 0 }, { x: 5 }], { canonicalize: true })
    const values = addDataSetCopy(content, source)
    slider.configureFromAttribute(values, values.attrFromName("x")!.id)
    slider.axis.setMinimum(0)
    slider.axis.setMaximum(10)
    slider.setRange(0, 0)
    const events = spySliderEvents(content)
    zoomAxis(slider.axis, 4, 0.5, undefined,
             () => sliderChangeNotices(tile, (state, sliderTile) => sliderAxisBoundsNotification(sliderTile, state)))
    expect(slider.axis.domain).toEqual([2, 7])
    // the nearest data value within the axis
    expect([slider.rangeLow, slider.rangeHigh]).toEqual([5, 5])
    expect(events.notices()).toEqual([expect.objectContaining({
      operation: "change axis bounds", state: expect.objectContaining({ value: 5, lowValue: 5, highValue: 5 })
    })])
  })
})
