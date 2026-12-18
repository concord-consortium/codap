import { Active, DragEndEvent, DragMoveEvent, DragOverEvent, DragStartEvent } from "@dnd-kit/core"
import { act, render, screen } from "@testing-library/react"
import { DataSet, IDataSet } from "../../models/data/data-set"
import { toV2Id } from "../../utilities/codap-utils"
import { WebViewDropOverlay } from "./web-view-drop-overlay"

interface IMonitor {
  onDragStart?: (e: DragStartEvent) => void
  onDragMove?: (e: DragMoveEvent) => void
  onDragOver?: (e: DragOverEvent) => void
  onDragEnd?: (e: DragEndEvent) => void
}
// Like dnd-kit's useDndMonitor, monitors are registered in an effect and replaced on each render.
const mockMonitors = new Set<IMonitor>()
let mockActive: Active | null = null

jest.mock("@dnd-kit/core", () => ({
  ...jest.requireActual("@dnd-kit/core"),
  useDndMonitor: (monitor: IMonitor) => {
    jest.requireActual("react").useEffect(() => {
      mockMonitors.add(monitor)
      return () => { mockMonitors.delete(monitor) }
    }, [monitor])
  },
  useDroppable: () => ({ active: mockActive, setNodeRef: jest.fn() })
}))

const mockBroadcastMessage = jest.fn()
const kTileId = "WEBVIEW_1"
const kDropId = `web-view-drop-overlay-${kTileId}`
jest.mock("../../hooks/use-tile-model-context", () => ({
  useTileModelContext: () => ({
    tile: { id: "WEBVIEW_1", content: { broadcastMessage: mockBroadcastMessage } },
    tileId: "WEBVIEW_1"
  })
}))
jest.mock("../../hooks/use-tile-selection-context", () => ({
  useTileSelectionContext: () => ({ selectTile: jest.fn() })
}))

function forEachMonitor(fn: (monitor: IMonitor) => void) {
  act(() => Array.from(mockMonitors).forEach(fn))
}
// The droppable the drag is over, as dnd-kit last reported it
let mockOverId: string | null = null
function overFor(id: string | null) {
  return id ? { id } : null
}
function dragStart(active: Active, activatorEvent?: Event) {
  mockOverId = null
  forEachMonitor(m => m.onDragStart?.({ active, activatorEvent } as DragStartEvent))
}
// As in dnd-kit, a move's `over` is still the one from before the move; its collisions are current.
// When the move changes what the drag is over, onDragOver follows with the new `over`.
function dragMove(active: Active, overId: string | null) {
  const collisions = overId ? [{ id: overId }] : []
  forEachMonitor(m => m.onDragMove?.({ active, over: overFor(mockOverId), collisions } as any as DragMoveEvent))
  if (overId !== mockOverId) dragOver(active, overId)
}
// What the drag is over can also change without a move, e.g. when a tile is raised
function dragOver(active: Active, overId: string | null) {
  mockOverId = overId
  forEachMonitor(m => m.onDragOver?.({ active, over: overFor(overId) } as DragOverEvent))
}
function dragEnd(active: Active) {
  forEachMonitor(m => m.onDragEnd?.({ active, over: overFor(mockOverId) } as DragEndEvent))
}
// A touch pointer is captured by the element the drag started on, so the overlay sees no pointer
// events of its own; moves reach it only through the document.
function touchMove(clientX: number, clientY: number) {
  act(() => {
    document.body.dispatchEvent(new MouseEvent("pointermove", { bubbles: true, clientX, clientY }))
  })
}
// A mouse pointer isn't captured, so its moves go to the overlay under it.
function mouseMove(overlay: HTMLElement, clientX: number, clientY: number) {
  act(() => {
    overlay.dispatchEvent(new MouseEvent("pointermove", { bubbles: true, clientX, clientY }))
  })
}

function sentOperations() {
  return mockBroadcastMessage.mock.calls.map(([message]) => {
    const { operation, position } = message.values
    return position ? { operation, position } : { operation }
  })
}

describe("WebViewDropOverlay", () => {
  let dataSet: IDataSet
  let active: Active

  beforeEach(() => {
    mockMonitors.clear()
    mockBroadcastMessage.mockClear()
    dataSet = DataSet.create({ name: "data" })
    dataSet.addAttribute({ id: "ATTR_A", name: "a" })
    active = { id: "drag-a", data: { current: { type: "attribute", dataSet, attributeId: "ATTR_A" } } } as any
    mockActive = active
  })

  function setUpOverlay() {
    render(<WebViewDropOverlay />)
    const overlay = screen.getByTestId("codap-web-view-drop-overlay")
    jest.spyOn(overlay, "getBoundingClientRect").mockReturnValue({ left: 100, top: 50 } as DOMRect)
    return overlay
  }

  it("sends dragenter, drag, dragleave and drop for a touch drag", () => {
    setUpOverlay()
    dragStart(active)
    touchMove(10, 10)
    dragMove(active, null)
    touchMove(130, 70)
    dragMove(active, kDropId)
    touchMove(140, 75)
    dragMove(active, kDropId)
    touchMove(20, 20)
    dragMove(active, null)
    touchMove(150, 80)
    dragMove(active, kDropId)
    dragEnd(active)

    expect(sentOperations()).toEqual([
      { operation: "dragstart" },
      { operation: "dragenter" },
      { operation: "drag", position: { x: 30, y: 20 } },
      { operation: "drag", position: { x: 40, y: 25 } },
      { operation: "dragleave" },
      { operation: "dragenter" },
      { operation: "drag", position: { x: 50, y: 30 } },
      { operation: "dragend" },
      { operation: "drop", position: { x: 50, y: 30 } }
    ])
    const drop = mockBroadcastMessage.mock.calls.at(-1)[0]
    expect(drop.resource).toBe("dragDrop[attribute]")
    expect(drop.values.attribute.id).toBe(toV2Id("ATTR_A"))
  })

  it("doesn't send a drop at a position left over from an earlier drag", () => {
    const overlayElt = setUpOverlay()
    // a mouse drag dropped on the plugin
    dragStart(active)
    mouseMove(overlayElt, 130, 70)
    dragMove(active, kDropId)
    dragEnd(active)
    mockBroadcastMessage.mockClear()

    // a touch drag that ends over the plugin without a move reported over it
    dragStart(active)
    dragOver(active, kDropId)
    dragEnd(active)
    expect(sentOperations()).toEqual([{ operation: "dragstart" }, { operation: "dragenter" }, { operation: "dragend" }])
  })

  it("sends the drop where the drag entered when it's released on the same move", () => {
    setUpOverlay()
    dragStart(active)
    touchMove(130, 70)
    dragMove(active, kDropId)
    dragEnd(active)
    expect(sentOperations()).toEqual([
      { operation: "dragstart" },
      { operation: "dragenter" },
      { operation: "drag", position: { x: 30, y: 20 } },
      { operation: "dragend" },
      { operation: "drop", position: { x: 30, y: 20 } }
    ])
  })

  it("sends no drag outside the plugin on the move that leaves it", () => {
    setUpOverlay()
    dragStart(active)
    touchMove(130, 70)
    dragMove(active, kDropId)
    touchMove(20, 20)
    dragMove(active, null)
    expect(sentOperations()).toEqual([
      { operation: "dragstart" },
      { operation: "dragenter" },
      { operation: "drag", position: { x: 30, y: 20 } },
      { operation: "dragleave" }
    ])
  })

  it("sends dragleave when the plugin stops being under the drag without a move", () => {
    setUpOverlay()
    dragStart(active)
    touchMove(130, 70)
    dragMove(active, kDropId)
    dragOver(active, "another-tile-drop")
    expect(sentOperations().at(-1)).toEqual({ operation: "dragleave" })
  })

  it("follows mouse events too, for dnd-kit's MouseSensor", () => {
    setUpOverlay()
    dragStart(active)
    act(() => {
      document.body.dispatchEvent(new MouseEvent("mousemove", { bubbles: true, clientX: 130, clientY: 70 }))
    })
    dragMove(active, kDropId)
    dragEnd(active)
    expect(sentOperations()).toEqual([
      { operation: "dragstart" },
      { operation: "dragenter" },
      { operation: "drag", position: { x: 30, y: 20 } },
      { operation: "dragend" },
      { operation: "drop", position: { x: 30, y: 20 } }
    ])
  })

  it("sends no drag or drop for a keyboard drag, even if the mouse moves", () => {
    setUpOverlay()
    dragStart(active, new KeyboardEvent("keydown", { key: " " }))
    touchMove(130, 70)
    dragMove(active, kDropId)
    dragEnd(active)
    expect(sentOperations()).toEqual([
      { operation: "dragstart" },
      { operation: "dragenter" },
      { operation: "dragend" }
    ])
  })

  it("sends nothing for a drag that isn't an attribute", () => {
    setUpOverlay()
    const tileDrag = { id: "tile", data: { current: { type: "tile" } } } as any
    mockActive = tileDrag
    dragStart(tileDrag)
    touchMove(130, 70)
    dragMove(tileDrag, kDropId)
    dragEnd(tileDrag)
    expect(mockBroadcastMessage).not.toHaveBeenCalled()
  })
})
