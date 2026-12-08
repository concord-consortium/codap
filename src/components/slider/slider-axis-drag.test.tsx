import { fireEvent, render, screen } from "@testing-library/react"
import { DndContext } from "@dnd-kit/core"
import { DocumentContainerContext } from "../../hooks/use-document-container-context"
import { TileModelContext } from "../../hooks/use-tile-model-context"
import { ITileSelection, TileSelectionContext } from "../../hooks/use-tile-selection-context"
import { ITileModel } from "../../models/tiles/tile-model"
import { zoomAxis } from "../axis/axis-utils"
import { tileAxisDomainChangeNotices } from "../axis/models/axis-notifications"
import { SliderComponent } from "./slider-component"
import { setupSliderAndData, spySliderEvents } from "./slider-test-utils"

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
})
