import {
  Active, DragEndEvent, DragMoveEvent, DragOverEvent, DragStartEvent, UniqueIdentifier, useDndMonitor, useDroppable
} from "@dnd-kit/core"
import { observer } from "mobx-react-lite"
import { useEffect, useRef } from "react"
import { IFullNotification } from "../../data-interactive/notification-full-types"
import { getDragAttributeInfo, useDropHandler } from "../../hooks/use-drag-drop"
import { useTileModelContext } from "../../hooks/use-tile-model-context"
import {
  dragEndNotification, dragNotification, dragStartNotification, dragWithPositionNotification
} from "../../lib/dnd-kit/dnd-notifications"
import { IDataSet } from "../../models/data/data-set"
import { uiState } from "../../models/ui-state"

import "./web-view-drop-overlay.scss"

interface IPoint { x: number, y: number }

// The WebViewDropOverlay broadcasts notifications to plugins as the user drags and drops attributes.
// The overlay can't rely on its own pointer events: a touch pointer is captured by the element the
// drag started on, so the overlay would never see it enter, move or leave. Instead the pointer is
// tracked on the document, and dnd-kit's collision detection says whether the drag is over this plugin.
export const WebViewDropOverlay = observer(function WebViewDropOverlay() {
  const overlayRef = useRef<HTMLElement|null>()
  const { tile, tileId } = useTileModelContext()
  const dropId = `web-view-drop-overlay-${tileId}`
  const { active, setNodeRef } = useDroppable({ id: dropId })
  const info = active && getDragAttributeInfo(active)
  const isDraggingAttribute = !!info?.dataSet && !!info.attributeId
  const { isDraggingTile } = uiState
  // The pointer's latest position in the window, and in the overlay when last sent to the plugin.
  // The drop is sent at the last position sent, so the plugin gets the drop where it saw the drag.
  const clientPoint = useRef<IPoint|undefined>()
  const overlayPoint = useRef<IPoint|undefined>()
  const isOver = useRef(false)
  // A keyboard drag has no pointer, so a mouse that happens to move during it is ignored
  const isKeyboardDrag = useRef(false)

  // Track the pointer while an attribute is dragged. Mouse events too, for dnd-kit's MouseSensor
  // (the `mouseSensor` URL parameter), which drags with mouse events only.
  useEffect(() => {
    if (!isDraggingAttribute) return
    const handleMove = (e: MouseEvent) => {
      if (!isKeyboardDrag.current) clientPoint.current = { x: e.clientX, y: e.clientY }
    }
    const kMoveEvents = ["pointermove", "mousemove"] as const
    kMoveEvents.forEach(type => document.addEventListener(type, handleMove, { capture: true }))
    return () => kMoveEvents.forEach(type => document.removeEventListener(type, handleMove, { capture: true }))
  }, [isDraggingAttribute])

  const sendNotification = (notification: IFullNotification) => {
    const { message, callback } = notification
    tile?.content.broadcastMessage(message, callback ?? (() => null))
  }

  // Broadcast dragstart and dragend notifications
  const handleDragStartEnd = (
    notification: (dataSet: IDataSet, attributeId: string) => IFullNotification, _active: Active
  ) => {
    const _info = getDragAttributeInfo(_active)
    if (_info?.dataSet && _info.attributeId) {
      sendNotification(
        notification(_info.dataSet, _info.attributeId)
      )
    }
  }

  // Broadcast dragenter, dragleave and drag notifications
  const handleDragOverId = (_active: Active, overId?: UniqueIdentifier) => {
    const { dataSet, attributeId } = getDragAttributeInfo(_active) || {}
    if (!dataSet || !attributeId) return

    const nowOver = overId === dropId
    if (nowOver !== isOver.current) {
      isOver.current = nowOver
      sendNotification(dragNotification(nowOver ? "dragenter" : "dragleave", dataSet, attributeId))
    }

    const rect = overlayRef.current?.getBoundingClientRect()
    if (nowOver && rect && clientPoint.current) {
      const x = clientPoint.current.x - rect.left
      const y = clientPoint.current.y - rect.top
      if (overlayPoint.current?.x !== x || overlayPoint.current?.y !== y) {
        sendNotification(dragWithPositionNotification("drag", dataSet, attributeId, x, y))
        overlayPoint.current = { x, y }
      }
    }
  }

  useDndMonitor({
    onDragStart: (e: DragStartEvent) => {
      clientPoint.current = overlayPoint.current = undefined
      isOver.current = false
      isKeyboardDrag.current = e.activatorEvent instanceof KeyboardEvent
      handleDragStartEnd(dragStartNotification, e.active)
    },
    // A move event's `over` is the one from before the move, so the first collision, which is
    // where the move ended up, is used instead.
    onDragMove: ({ active: _active, collisions }: DragMoveEvent) => handleDragOverId(_active, collisions?.[0]?.id),
    // `over` can also change without a move, e.g. when a tile is raised or the layout changes
    onDragOver: ({ active: _active, over }: DragOverEvent) => handleDragOverId(_active, over?.id),
    onDragEnd: (e: DragEndEvent) => {
      isOver.current = false
      handleDragStartEnd(dragEndNotification, e.active)
    }
  })

  // Broadcast drop notifications
  useDropHandler(dropId, (_active: Active) => {
    const { dataSet: dropDataSet, attributeId: dropAttributeId } = getDragAttributeInfo(_active) || {}
    if (dropDataSet && dropAttributeId && overlayPoint.current) {
      const { x, y } = overlayPoint.current
      sendNotification(dragWithPositionNotification("drop", dropDataSet, dropAttributeId, x, y))
    }
  })

  // Only render the overlay if an attribute or tile is being dragged
  if (!isDraggingAttribute && !isDraggingTile) return null

  const setRef = (ref: HTMLDivElement) => {
    overlayRef.current = ref
    setNodeRef(ref)
  }

  return <div className="codap-web-view-drop-overlay" data-testid="codap-web-view-drop-overlay" ref={setRef} />
})
