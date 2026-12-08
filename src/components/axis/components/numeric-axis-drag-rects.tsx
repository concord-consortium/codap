import {observer} from "mobx-react-lite"
import React, {useCallback, useEffect, useRef} from "react"
import { comparer, reaction } from "mobx"
import { drag, DragBehavior, ScaleContinuousNumeric, select, SubjectPosition } from "d3"
import { isKeyDown } from "../../../hooks/use-key-states"
import { logMessageWithReplacement } from "../../../lib/log-message"
import { t } from "../../../utilities/translation/translate"
import {isVertical} from "../../axis-graph-shared"
import { useDataDisplayModelContextMaybe } from "../../data-display/hooks/use-data-display-model"
import {placeTestId, RectIndices, selectDragRects} from "../axis-types"
import { getDomainExtentForPixelWidth, kZoomInFactor, kZoomOutFactor, zoomAxis } from "../axis-utils"
import {useAxisLayoutContext} from "../models/axis-layout-context"
import { AxisDomainChangeNotices } from "../models/axis-notifications"
import { IBaseNumericAxisModel } from "../models/base-numeric-axis-model"
import {MultiScale} from "../models/multi-scale"

import "./axis.scss"

interface IProps {
  axisModel: IBaseNumericAxisModel
  axisWrapperElt: SVGGElement | null
  numSubAxes?: number
  subAxisIndex?: number
  // the notices of a change to the domain, which the axis's owner supplies
  domainChangeNotices?: AxisDomainChangeNotices
}

type D3Handler = (this: Element, event: any, d: any) => void

const axisDragHints = [t("DG.CellLinearAxisView.lowerPanelTooltip"),
  t("DG.CellLinearAxisView.midPanelTooltip"),
  t("DG.CellLinearAxisView.upperPanelTooltip")]

export const NumericAxisDragRects = observer(
  function NumericAxisDragRects({
    axisModel, axisWrapperElt, numSubAxes = 1, subAxisIndex = 0, domainChangeNotices
  }: IProps) {
    const rectRef = useRef() as React.RefObject<SVGGElement>,
      isHoveredRef = useRef(false),
      { lockZero, place } = axisModel,
      layout = useAxisLayoutContext(),
      displayModel = useDataDisplayModelContextMaybe()

    // Update cursor based on modifier keys
    const updateCursor = useCallback((altKey: boolean, shiftKey: boolean) => {
      const rectElement = rectRef.current
      if (!rectElement) return

      const rects = selectDragRects(rectElement)
      if (!rects) return

      // Remove zoom classes first
      rects.classed('zoom-in', false).classed('zoom-out', false)

      // Add appropriate zoom class if alt is held
      if (altKey) {
        if (shiftKey) {
          rects.classed('zoom-out', true)
        } else {
          rects.classed('zoom-in', true)
        }
      }
    }, [])

    // React to modifier key changes for immediate cursor feedback
    useEffect(() => {
      const disposer = reaction(
        () => [isKeyDown('Alt'), isKeyDown('Shift')] as const,
        ([altKey, shiftKey]) => {
          if (isHoveredRef.current) {
            updateCursor(altKey, shiftKey)
          }
        }
      )
      return () => disposer()
    }, [updateCursor])

    // Handle option-click zoom on axis
    const handleOptionClickZoom = useCallback((event: MouseEvent, d3Scale: ScaleContinuousNumeric<number, number>) => {
      if (!event.altKey) return false

      // Convert pixel coordinate to data value
      const pixelCoord = place === 'bottom' ? event.offsetX : event.offsetY
      const fixedValue = d3Scale.invert(pixelCoord)

      // Determine zoom factor
      const factor = event.shiftKey ? kZoomOutFactor : kZoomInFactor

      // Perform the zoom
      zoomAxis(axisModel, fixedValue, factor, displayModel ?? undefined, domainChangeNotices)

      return true
    }, [axisModel, displayModel, domainChangeNotices, place])

    useEffect(function createRects() {
      const rectElement = rectRef.current // Copy the ref value to a local variable
      let multiScale: MultiScale | undefined,
        d3Scale: ScaleContinuousNumeric<number, number>,
        d3ScaleAtStart: ScaleContinuousNumeric<number, number>,
        lower: number,
        upper: number,
        minDelta: number,
        dilationAnchorCoord: number,
        dragging = false,
        dilating = false,
        optionClickPending = false,
        optionClickScale: ScaleContinuousNumeric<number, number> | null = null

      // Cancel option-click zoom if there's any drag movement
      const cancelOptionClickOnMove = (event: { dx: number, dy: number }) => {
        if (optionClickPending && (event.dx !== 0 || event.dy !== 0)) {
          optionClickPending = false
          optionClickScale = null
        }
      }

      const dragBehaviors: Array<DragBehavior<SVGRectElement, RectIndices, SubjectPosition | RectIndices>> = []

      // Helper to get a scale with the appropriate range for this sub-axis
      const getScaleWithRange = () => {
        const subAxisLength = layout.getAxisLength(place) / numSubAxes
        const rangeMin = subAxisIndex * subAxisLength
        const rangeMax = (subAxisIndex + 1) * subAxisLength
        const scaleRange = isVertical(place) ? [rangeMax, rangeMin] : [rangeMin, rangeMax]
        multiScale = layout.getAxisMultiScale(place)
        return (multiScale?.scale as ScaleContinuousNumeric<number, number>).copy().range(scaleRange)
      }

      const onDragStart: D3Handler = function(event: { sourceEvent?: MouseEvent }) {
          // Check for option-click zoom
          if (event.sourceEvent?.altKey) {
            optionClickPending = true
            optionClickScale = getScaleWithRange()
            return // Don't start regular drag
          }

          d3Scale = getScaleWithRange()
          d3ScaleAtStart = d3Scale.copy()
          lower = d3ScaleAtStart.domain()[0]
          upper = d3ScaleAtStart.domain()[1]
          select(this)
            .classed('dragging', true)
          axisModel.setTransitionDuration(0)
        },

        onDilateStart: D3Handler = function(event: { x: number, y: number, sourceEvent?: MouseEvent }) {
          // Check for option-click zoom
          if (event.sourceEvent?.altKey) {
            optionClickPending = true
            multiScale = layout.getAxisMultiScale(place)
            optionClickScale = multiScale?.scale as ScaleContinuousNumeric<number, number>
            return // Don't start regular dilate
          }

          select(this)
            .classed('dragging', true)
          multiScale = layout.getAxisMultiScale(place)
          d3Scale = multiScale?.scale as ScaleContinuousNumeric<number, number>
          d3ScaleAtStart = d3Scale.copy()
          lower = d3ScaleAtStart.domain()[0]
          upper = d3ScaleAtStart.domain()[1]
          minDelta = (upper - lower) / 100  // During dilation, don't allow the axis to shrink by more than 1%
          dilationAnchorCoord = Number(place === 'bottom' ? d3Scale.invert(event.x)
            : d3Scale.invert(event.y))
          dragging = true
          dilating = true
          axisModel.setTransitionDuration(0)
        },

        onLowerDilateDrag = (event: { x: number, y: number, dx: number, dy: number }) => {
          cancelOptionClickOnMove(event)
          const delta = -(place === 'bottom' ? event.dx : event.dy)
          if (dragging && delta !== 0) {
            const
              rawX2 = place === 'bottom' ? d3ScaleAtStart.invert(event.x) : d3ScaleAtStart.invert(event.y),
              x2 = Math.min(rawX2, upper - minDelta),
              ratio = (upper - x2) / (upper - dilationAnchorCoord),
              newRange = (upper - lower) / ratio,
              newLowerBound = upper - newRange
            axisModel.setDynamicDomain(newLowerBound, upper)
          }
        },

        onDragTranslate = (event: { dx: number; dy: number }) => {
          cancelOptionClickOnMove(event)
          const delta = -(place === 'bottom' ? event.dx : event.dy)
          if (delta !== 0) {
            const worldDelta = getDomainExtentForPixelWidth(delta, d3Scale)
            lower += worldDelta
            upper += worldDelta
            axisModel.setDynamicDomain(lower, upper)
          }
        },

        onUpperDilateDrag = (event: { x: number, y: number, dx: number, dy: number }) => {
          cancelOptionClickOnMove(event)
          const delta = (place === 'bottom' ? event.dx : event.dy)
          if (dragging && delta !== 0) {
            const
              rawX2 = place === 'bottom' ? d3ScaleAtStart.invert(event.x) : d3ScaleAtStart.invert(event.y),
              x2 = Math.max(rawX2, lower + minDelta),
              ratio = (x2 - lower) / (dilationAnchorCoord - lower),
              newRange = (upper - lower) / ratio,
              newUpperBound = lower + newRange
            axisModel.setDynamicDomain(lower, newUpperBound)
          }
        },

        onDragEnd: D3Handler = function(event: { sourceEvent?: MouseEvent }) {
          // Handle option-click zoom
          if (optionClickPending && optionClickScale && event.sourceEvent) {
            handleOptionClickZoom(event.sourceEvent, optionClickScale)
            optionClickPending = false
            optionClickScale = null
            return
          }

          select(this)
            .classed('dragging', false)
          // a press that left the domain as it was (e.g. a click) changes nothing, so it isn't logged or undoable
          const [dynamicLower, dynamicUpper] = axisModel.domain
          if (dynamicLower === axisModel.min && dynamicUpper === axisModel.max) {
            if (axisModel.isUpdatingDynamically) {
              axisModel.applyModelChange(() => axisModel.cancelDynamicDomain(), { noDirty: true })
            }
            dragging = false
            dilating = false
            return
          }
          // move "dynamic" values to model on drop
          axisModel.applyModelChange(
            () => axisModel.setDomain(...axisModel.domain), {
              ...domainChangeNotices?.(axisModel.domain),
              undoStringKey: dilating ? "DG.Undo.axisDilate" : "DG.Undo.axisDrag",
              redoStringKey: dilating ? "DG.Redo.axisDilate" : "DG.Redo.axisDrag",
              log: logMessageWithReplacement("Axis domain change: lower: %@, upper: %@",
                      {lower: axisModel.domain[0], upper: axisModel.domain[1]}, "plot")
            })
          dragging = false
          dilating = false
        }

      if (rectElement) {
        // Add rects which the user can drag to dilate or translate the axis scale. If the data display
        // model has a fixed zero axis, only add one draggable rect. Otherwise, add three.
        const classPrefix = place === 'bottom' ? 'h' : 'v',
          numbering: RectIndices = lockZero
                ? [0]
                : place === 'bottom' ? [0, 1, 2] : [2, 1, 0],
          classPostfixes = lockZero
                             ? ['upper-dilate']
                             : place === 'bottom'
                               ? ['lower-dilate', 'translate', 'upper-dilate']
                               : ['upper-dilate', 'translate', 'lower-dilate'],
          dragBehavior = [
            drag<SVGRectElement, RectIndices>()  // lower
            .on("start", onDilateStart)
            .on("drag", onLowerDilateDrag)
            .on("end", onDragEnd),
            drag<SVGRectElement, RectIndices>()  // middle
              .on("start", onDragStart)
              .on("drag", onDragTranslate)
              .on("end", onDragEnd),
            drag<SVGRectElement, RectIndices>()  // upper
              .on("start", onDilateStart)
              .on("drag", onUpperDilateDrag)
              .on("end", onDragEnd)]

        dragBehaviors.push(...dragBehavior)

        const placeTestIdVal = placeTestId(place)
        // Zone index: 0 = lower, 1 = mid, 2 = upper (by fixed role, not render order).
        const postfixToZone: Record<string, number> = {
          "lower-dilate": 0,
          "translate": 1,
          "upper-dilate": 2,
        }
        selectDragRects(rectElement)
          ?.data(numbering)// data signify lower, middle, upper rectangles
          .join(
            (enter) =>
              enter.append('rect')
                .attr('class', (d) => d !== undefined && `dragRect ${classPrefix}-${classPostfixes?.[d] ?? ''}`)
                .attr('data-role', 'axis-drag-rect')
                .attr('data-testid', function() {
                  const cls = this.getAttribute('class') || ''
                  const postfix = Object.keys(postfixToZone).find(p => cls.includes(`${classPrefix}-${p}`))
                  const zone = postfix !== undefined ? postfixToZone[postfix] : 1
                  return `axis-drag-rect-${placeTestIdVal}-${zone}`
                })
                .append('title')
                .text((d?: number) => {
                  if (d === undefined) return ''
                  // When lockZero is true, the single rect controls the upper bound
                  if (lockZero) return axisDragHints[2]
                  const hintIndex = d >= 0 && d < numbering.length ? numbering[d] : undefined
                  if (hintIndex === undefined || axisDragHints[hintIndex] === undefined) {
                    return ''
                  }
                  return axisDragHints[hintIndex]
                })
          )
        numbering.forEach((behaviorIndex, axisIndex) => {
          const indexedRects = selectDragRects(rectElement, `.${classPrefix}-${classPostfixes[axisIndex]}`)
          if (lockZero) {
            indexedRects?.call(
              drag<any, any>()
                .on("start", onDilateStart)
                .on("drag", onUpperDilateDrag)
                .on("end", onDragEnd))
          } else {
            if (behaviorIndex === undefined) return
            indexedRects?.call(dragBehavior[behaviorIndex])
          }
        })

        // Add mouseenter listener for cursor updates and hover tracking
        selectDragRects(rectElement)?.on('mouseenter', function(event: MouseEvent) {
          isHoveredRef.current = true
          updateCursor(event.altKey, event.shiftKey)
        })

        // Add mousemove listener for cursor updates
        selectDragRects(rectElement)?.on('mousemove', function(event: MouseEvent) {
          updateCursor(event.altKey, event.shiftKey)
        })

        // Add mouseleave listener to clear zoom cursor and hover tracking
        selectDragRects(rectElement)?.on('mouseleave', function() {
          isHoveredRef.current = false
          selectDragRects(rectElement)?.classed('zoom-in', false).classed('zoom-out', false)
        })
      }

      return () => {
        // Cleanup drag behaviors and event listeners
        if (rectElement) {
          selectDragRects(rectElement)?.on(".drag", null)
          selectDragRects(rectElement)?.on('mouseenter', null)
          selectDragRects(rectElement)?.on('mousemove', null)
          selectDragRects(rectElement)?.on('mouseleave', null)
          selectDragRects(rectElement)?.remove()
        }
        dragBehaviors.forEach((behavior) => behavior.on("start", null).on("drag", null).on("end", null))
      }
    }, [axisModel, place, layout, numSubAxes, subAxisIndex, lockZero, displayModel, updateCursor,
        handleOptionClickZoom, domainChangeNotices])

    // update layout of axis drag rects when axis bounds change
    useEffect(() => {
      const disposer = reaction(
        () => {
          return layout.getComputedBounds(place)
        },
        (axisBounds) => {
          const
            length = layout.getAxisLength(place) / numSubAxes,
            start = subAxisIndex * length,
            numbering = lockZero
                          ? [0]
                          : place === 'bottom' ? [0, 1, 2] : [2, 1, 0],
            rectCount = lockZero ? 1 : 3
          if (length != null && length > 0 && axisBounds != null) {
            selectDragRects(rectRef.current)
              ?.data(numbering)// data signify lower, middle, upper rectangles
              .join(
                enter => enter,
                (update) =>
                  update
                    .attr('x', (d) => axisBounds.left + (place === 'bottom'
                      ? (start + d * length / rectCount) : 0))
                    .attr('y', (d) => axisBounds.top + (place === 'bottom'
                      ? 0 : (start + d * length / rectCount)))
                    .attr('width', () => (place === 'bottom' ? length / rectCount : axisBounds.width))
                    .attr('height', () => (place === 'bottom' ? axisBounds.height : length / rectCount))
              )
            selectDragRects(rectRef.current)?.raise()
          }
        }, {equals: comparer.structural, name: "NumericAxisDragRects [axisBounds]", fireImmediately: true}
      )
      return () => disposer()
    }, [axisModel, layout, axisWrapperElt, place, numSubAxes, subAxisIndex, lockZero])
    return (
      <g className={'dragRectWrapper'} ref={rectRef}/>
    )
  })
