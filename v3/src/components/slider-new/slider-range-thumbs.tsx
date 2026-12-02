// PROTOTYPE: range thumb for visibility/selection sliders: the pointer thumb (thumb-shape.tsx) split into
// two halves, one per end, each with its straight edge and half-pointer at the value. A bar the height of
// the thumb's body joins them, so a range reads as one long thumb with a pointer at each end; when the
// ends meet it's the whole thumb again.
//   - each end is a React Aria slider thumb: focusable, arrow keys move it
//   - the band is its own focusable slider: drag it, or use the arrow keys, to move the whole range
//   - when the ends meet (Mike's design): the LEFT half moves the joined thumb as a whole; the RIGHT half
//     splits it, the first drag direction deciding which end comes out (left = lower)
//   - PROTOTYPE (v1.3 tile, sliderModel.endZones): when the ends meet, END ZONES instead of the joined mode. Each
//     half gains a 12px zone (with an outward chevron) on its outer side; a zone changes that end, and the whole
//     thumb between the zones moves the range. So a collapsed thumb widens by dragging a zone outward, and keeps
//     three Tab stops (lower end, range, upper end). The zones are shown ALL the time, at any width (Mike), so the
//     ends are always the zones and everything between them always moves the range -- one layout, never narrower
//     than a whole thumb to grab. (Tried and dropped: zones only while collapsed, zones only below 46px apart, and
//     a grip tab above the band.)
import { clsx } from "clsx"
import { observer } from "mobx-react-lite"
import { KeyboardEvent, PointerEvent, RefObject, useRef, useState } from "react"
import { mergeProps, useFocusRing, useSliderThumb } from "react-aria"
import type { SliderState } from "@react-stately/slider"
import { useAxisLayoutContext } from "../axis/models/axis-layout-context"
import { t } from "../../utilities/translation/translate"
import { ISliderModel } from "./slider-model"
import { kEndZoneWidth, kThumbHalfOverlap, kThumbHeight, kThumbWidth, ShapeFocusRing, ThumbShape } from "./thumb-shape"
import { formatRangeEnd } from "./range-format"
import { prototypeOptions } from "./prototype-options"
import { useRangeAnimation } from "./use-range-animation"

import "./slider.scss"

// the svg (and so the axis's 0) starts 2px into the track, after the .axis-end bar
const kAxisInset = 2
// half the thumb's width: the lower half sits this far left of its value
const kThumbHalfWidth = kThumbWidth / 2
// the upper half starts this far left of its value, so the two straight edges overlap into one line
const kHalfOverlap = kThumbHalfOverlap

// CODAP-1632: the ends are named for the attribute, e.g. "Lower bound of Height". While they're joined, the halves
// do different things (mirroring the pointer: left moves, right splits), so the names say so.
const endLabel = (index: 0 | 1, attrName: string) => `${index === 0 ? "Lower" : "Upper"} bound of ${attrName}`
const joinedLabel = (index: 0 | 1, attrName: string) =>
  `${attrName}, joined, ${index === 0 ? "arrow keys move it" : "arrow keys pull it apart"}`
// v1.2.1, "Split Thumb Chevron: Always": the left half moves the range and the right half only widens it rightward
// from a joined thumb, so their names say that instead
const alwaysLabel = (index: 0 | 1, attrName: string, isJoined: boolean) =>
  index === 0
    ? (isJoined ? joinedLabel(0, attrName) : `Range of ${attrName}, arrow keys move it`)
    : (isJoined ? `${attrName}, joined, right arrow makes a range` : endLabel(1, attrName))

interface IEndProps {
  index: 0 | 1
  x: number
  state: SliderState
  trackRef: RefObject<HTMLDivElement | null>
  isJoined: boolean
  attrName: string
  // the value as the slider shows it, with the attribute's units (CODAP-1632), for screen readers
  valueText: string
  // keys on a joined thumb are handled here instead of by React Aria; returns true if it handled the key
  onJoinedKey: (index: 0 | 1, key: string) => boolean
  // PROTOTYPE (v1.3): this end is an end zone (see the top of the file)
  zones: boolean
  // and the ends are together (then there's no line between the halves)
  collapsed: boolean
  // PROTOTYPE (v1.2.1, "Split Thumb Chevron: Always"): the right half always shows its chevron and the left half
  // always moves the whole range
  chevronAlways: boolean
  // the left half's keys when it moves the whole range (the band's keys); returns true if it handled the key
  onMoveKey: (key: string) => boolean
}

const RangeEndThumb = function RangeEndThumb({
  index, x, state, trackRef, isJoined, attrName, valueText, onJoinedKey, zones, collapsed, chevronAlways, onMoveKey
}: IEndProps) {
  const inputRef = useRef<HTMLInputElement | null>(null)
  const { thumbProps, inputProps, isDragging } = useSliderThumb(
    { index, trackRef, inputRef, "aria-label": chevronAlways ? alwaysLabel(index, attrName, isJoined)
        : isJoined ? joinedLabel(index, attrName) : endLabel(index, attrName) },
    state
  )
  const { isFocusVisible, focusProps } = useFocusRing()
  const which = index === 0 ? "lower" : "upper"
  // PROTOTYPE tooltips (native, as on the slider's thumb), by what a drag here does: a collapsed thumb's end zone
  // widens the range one way; a joined v1.2 thumb's halves are covered by the move/split overlays (titled below)
  const toolTip = zones && collapsed
    ? t(index === 0 ? "V3.SliderView.rangeZoneLower.toolTip" : "V3.SliderView.rangeZoneUpper.toolTip")
    // "Always": a joined right half has no split overlay over it, so it says what the overlay would
    : chevronAlways && collapsed && index === 1 ? t("V3.SliderView.rangeJoinedOpen.toolTip")
    : t(index === 0 ? "V3.SliderView.rangeLower.toolTip" : "V3.SliderView.rangeUpper.toolTip")
  // End zones: this element is only the zone's target, 24px wide -- the zone plus 13px further out -- so presses
  // on the rest of the half fall through to the band's target, which moves the range. The two targets meet at the
  // divider's outer edge (12px from the value), not its centre (11px), so the range's target is 24px wide even
  // when collapsed (WCAG 2.5.8) and the zone's stays 24 (Mike). The half is drawn from here anyway, offset so its
  // value lands on x: its box starts 24px left of the value (lower) or 1px left (upper).
  const zoneOuter = kThumbHalfWidth - kHalfOverlap + kEndZoneWidth        // 23: the zone's outer edge
  const left = zones
    ? (index === 0 ? x - zoneOuter - kEndZoneWidth - 1 : x + kThumbHalfWidth)
    : (index === 0 ? x - kThumbHalfWidth : x - kHalfOverlap)
  const shapeOffset = zones
    ? (index === 0 ? (x - kThumbHalfWidth - kEndZoneWidth) - left : (x - kHalfOverlap) - left)
    : 0

  return (
    <div
      className={clsx("range-thumb", which, { zones, dragging: isDragging, "focus-visible": isFocusVisible })}
      data-testid={`slider-range-thumb-${which}`}
      {...thumbProps}
      // lower: curves out to the left of the value; upper: to the right
      style={{ ...thumbProps.style, position: "absolute", transform: "none", left }}
      title={toolTip}
    >
      {zones
        ? <div className="zone-shape" style={{ left: shapeOffset }}>
            <ThumbShape part={index === 0 ? "lower-zone" : "upper-zone"} joined={collapsed} />
          </div>
        : <ThumbShape part={which} chevron={index === 1 && (isJoined || chevronAlways)} />}
      <input {...mergeProps(inputProps, focusProps)} ref={inputRef} className="codap-visually-hidden"
        data-testid={`slider-range-input-${which}`}
        // its own name only (ship-check #8): React Aria also labels each thumb with the whole slider's label,
        // which read "v2 v2" and "Lower bound of day Visibility slider, day, showing 40 to 80"
        aria-labelledby={undefined}
        aria-valuetext={valueText}
        // a joined thumb's keys are ours (React Aria would only move one end, or be blocked by the other)
        onKeyDownCapture={e => {
          if ((isJoined && onJoinedKey(index, e.key)) || (chevronAlways && index === 0 && onMoveKey(e.key))) {
            e.preventDefault()
            e.stopPropagation()
          }
        }} />
    </div>
  )
}

interface IProps {
  sliderModel: ISliderModel
  state: SliderState
  trackRef: RefObject<HTMLDivElement | null>
  onPanEnd: (lower: number, upper: number) => void
  running: boolean
  setRunning: (running: boolean) => void
}

export const SliderRangeThumbs = observer(function SliderRangeThumbs({
  sliderModel, state, trackRef, onPanEnd, running, setRunning
}: IProps) {
  const layout = useAxisLayoutContext()
  const scale = layout.getAxisMultiScale("bottom")
  const boxRef = useRef<HTMLDivElement | null>(null)
  const [isPanning, setIsPanning] = useState(false)
  const panStart = useRef<{ x: number, lower: number, upper: number } | undefined>()
  // collapsed thumb: where the press started, and which end the drag has picked (if any yet)
  const split = useRef<{ x: number, index?: 0 | 1 } | undefined>()
  // the overlay must stay mounted for the whole drag: it holds the pointer capture, and the range
  // stops being collapsed as soon as the drag starts
  const [isSplitting, setIsSplitting] = useState(false)
  const splitLeft = useRef<number | undefined>()
  const { isFocusVisible: isBandFocusVisible, focusProps: bandFocusProps } = useFocusRing()

  useRangeAnimation({ sliderModel, running, setRunning })

  // forces the thumbs to rerender when axis bounds change
  sliderModel.axis.domain // eslint-disable-line @typescript-eslint/no-unused-expressions

  const [lower, upper] = sliderModel.range
  const { min, max } = sliderModel.axis
  const toScreen = (value: number) => (scale?.getScreenCoordinate({ cell: 0, data: value }) ?? 0) + kAxisInset
  const toData = (x: number) => scale?.getDataCoordinate(x - kAxisInset).data ?? 0
  const lowerX = toScreen(lower)
  const upperX = toScreen(upper)
  // by screen distance, since the two ends can differ by a rounding hair
  const isCollapsed = upperX - lowerX < 1
  // PROTOTYPE (v1.3): end zones, always; the band's target then spans the whole thumb between the zones (see the
  // top of the file)
  const zones = sliderModel.endZones
  const isJoined = isCollapsed && !sliderModel.endZones
  // PROTOTYPE (v1.2.1 option, prototype-options.ts): the right half's chevron always on, the left half always moves
  const chevronAlways = !zones && prototypeOptions.splitChevron === "always"
  // with end zones, out to the dividers' outer edges, 12px from each value (see RangeEndThumb)
  const bandHitLeft = zones ? lowerX - kThumbHalfWidth : lowerX + kHalfOverlap
  const bandHitWidth = zones
    ? upperX - lowerX + 2 * kThumbHalfWidth
    : Math.max(0, upperX - lowerX - 2 * kHalfOverlap)
  const width = upper - lower

  // at the attribute's own precision, if it has one (CODAP-1566)
  const format = (value: number) => formatRangeEnd(value, sliderModel, scale)
  // for screen readers: with the attribute's units, if it has any (CODAP-1632)
  const units = sliderModel.attribute?.units
  const spoken = (value: number) => units ? `${format(value)} ${units}` : format(value)
  const attrName = sliderModel.attribute?.name ?? "range"

  // pan the whole range, keeping its width, without leaving the axis
  const panTo = (lo: number, w: number): [number, number] => {
    const clamped = Math.min(Math.max(lo, min), max - w)
    return [clamped, clamped + w]
  }

  const pannedRange = (clientX: number): [number, number] => {
    const start = panStart.current!
    // the scale is linear, so a difference of two screen positions converts to a data distance
    // whatever they're measured from
    return panTo(start.lower + toData(clientX) - toData(start.x), start.upper - start.lower)
  }

  const handleBandPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    // keep React Aria's track handler from jumping the nearest thumb to this point
    e.stopPropagation()
    e.currentTarget.setPointerCapture(e.pointerId)
    panStart.current = { x: e.clientX, lower, upper }
    setIsPanning(true)
  }

  const handleBandPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!panStart.current) return
    const [lo, hi] = pannedRange(e.clientX)
    sliderModel.setDynamicRange(lo, hi)
  }

  const handleBandPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    if (!panStart.current) return
    const [lo, hi] = pannedRange(e.clientX)
    panStart.current = undefined
    setIsPanning(false)
    onPanEnd(lo, hi)
  }

  // arrow keys on the band move the whole range by one step; Page keys by ten; Home/End to the ends.
  // A joined range snaps to values in the data, so for it the arrow keys step to the next/previous value
  // (a one-step move would just snap back).
  // returns true if it handled the key (also used by the left half when it moves the range, v1.2.1 "Always")
  const bandKey = (key: string) => {
    const step = state.step || 1
    const values = sliderModel.sortedValues
    if (isCollapsed && values.length && ["ArrowLeft", "ArrowDown", "ArrowRight", "ArrowUp"].includes(key)) {
      const up = key === "ArrowRight" || key === "ArrowUp"
      const next = up ? values.find(v => v > lower) : [...values].reverse().find(v => v < lower)
      if (next != null) onPanEnd(next, next)
      return true
    }
    let lo: number | undefined
    switch (key) {
      case "ArrowLeft": case "ArrowDown": lo = lower - step; break
      case "ArrowRight": case "ArrowUp": lo = lower + step; break
      case "PageDown": lo = lower - 10 * step; break
      case "PageUp": lo = lower + 10 * step; break
      case "Home": lo = min; break
      case "End": lo = max - width; break
    }
    if (lo == null) return false
    const [newLo, newHi] = panTo(lo, width)
    onPanEnd(newLo, newHi)
    return true
  }
  const handleBandKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (bandKey(e.key)) e.preventDefault()
  }

  // collapsed: the ends are stacked, so the first horizontal movement picks one and drags it
  const valueAt = (clientX: number) => {
    const left = boxRef.current?.getBoundingClientRect().left ?? 0
    return toData(clientX - left)
  }

  const handleSplitPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    e.stopPropagation()
    e.currentTarget.setPointerCapture(e.pointerId)
    split.current = { x: e.clientX }
    splitLeft.current = lowerX - kHalfOverlap
    setIsSplitting(true)
  }

  const handleSplitPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const s = split.current
    if (!s) return
    if (s.index == null) {
      const dx = e.clientX - s.x
      // wait for a few pixels of movement so a slightly shaky press doesn't pick a side
      if (Math.abs(dx) < 3) return
      s.index = dx < 0 ? 0 : 1
      state.setThumbDragging(s.index, true)
    }
    state.setThumbValue(s.index, valueAt(e.clientX))
  }

  const handleSplitPointerUp = () => {
    const s = split.current
    split.current = undefined
    setIsSplitting(false)
    // ending the drag fires the slider's onChangeEnd, which saves the range
    if (s?.index != null) state.setThumbDragging(s.index, false)
  }

  // keyboard for a joined thumb, mirroring the pointer: the left half (lower end) moves the whole thumb
  // through the data's values; the right half (upper end) pulls it apart -- right moves the upper end to the
  // next value, left moves the lower end to the previous value and hands focus to it to keep extending.
  // "Next" is the nearest data value at least one slider step away: data values can be packed closer than a
  // pixel, and a smaller move wouldn't show (or, for a split, would still read as joined).
  const handleJoinedKey = (index: 0 | 1, key: string) => {
    const values = sliderModel.sortedValues
    if (!values.length) return false
    const v = lower
    const minStep = state.step || 0
    const nextUp = values.find(x => x >= v + minStep && x > v)
    const nextDown = [...values].reverse().find(x => x <= v - minStep && x < v)
    const at = values.indexOf(sliderModel.nearestValue(v))
    if (index === 0) {
      let target: number | undefined
      switch (key) {
        case "ArrowRight": case "ArrowUp": target = nextUp; break
        case "ArrowLeft": case "ArrowDown": target = nextDown; break
        case "PageUp": target = values[Math.min(values.length - 1, at + 10)]; break
        case "PageDown": target = values[Math.max(0, at - 10)]; break
        case "Home": target = values[0]; break
        case "End": target = values[values.length - 1]; break
        default: return false
      }
      if (target != null) onPanEnd(target, target)
      return true
    }
    switch (key) {
      case "ArrowRight": case "ArrowUp":
        if (nextUp != null) onPanEnd(v, nextUp)
        return true
      case "ArrowLeft": case "ArrowDown":
        // "Always": the right half only sets the width, so there's nothing to narrow
        if (chevronAlways) return true
        if (nextDown != null) {
          onPanEnd(nextDown, v)
          boxRef.current?.querySelector<HTMLInputElement>('[data-testid="slider-range-input-lower"]')?.focus()
        }
        return true
      default: return false
    }
  }

  const stopTrackHandlers = {
    // React Aria's track responds to all three, so they must stop here
    onMouseDown: (e: { stopPropagation: () => void }) => e.stopPropagation(),
    onTouchStart: (e: { stopPropagation: () => void }) => e.stopPropagation()
  }

  const rangeText = `${spoken(lower)} to ${spoken(upper)}`

  // PROTOTYPE (v1.3): the range's keyboard focus ring is shape-following, like a single thumb's (2px, 2px out).
  // Collapsed, it follows the whole thumb -- zones and pointer included -- so it matches a single thumb. Split, it
  // goes round only what the range is (Mike): from divider to divider, leaving out the zones, and following the
  // middle's own outline -- the body, each half-pointer down to the line, and the band's bottom between them (the
  // line, or the body's bottom for the two bands that stop there). Its sides fall inside the zones.
  // In this box's coordinates, y from the thumbs' top (the outline's top at y 1, the body's bottom at y 23, the
  // line at 29); the zones' outer edges are 23px out from each value, the dividers 11px (thumb-shape.tsx).
  const rangeRing = () => {
    if (isCollapsed) {
      const z1 = lowerX - 23, z2 = upperX + 23
      return {
        d: `M${z1 + 3} 1H${z2 - 3}A3 3 0 0 1 ${z2} 4V20A3 3 0 0 1 ${z2 - 3} 23H${upperX + 5}L${upperX} 29` +
           `L${lowerX - 5} 23H${z1 + 3}A3 3 0 0 1 ${z1} 20V4A3 3 0 0 1 ${z1 + 3} 1Z`,
        bounds: { x: z1 - 1, y: 0, width: z2 - z1 + 2, height: kThumbHeight }
      }
    }
    const d1 = lowerX - 11, d2 = upperX + 11
    const bandToBody = prototypeOptions.bandHeight === "body" || prototypeOptions.bandHeight === "top-bottom-inset"
    const between = bandToBody ? `V23H${lowerX}V29` : `H${lowerX}`
    return {
      d: `M${d1} 1H${d2}V23H${upperX + 5}L${upperX} 29${between}L${lowerX - 5} 23H${d1}Z`,
      bounds: { x: d1 - 1, y: 0, width: d2 - d1 + 2, height: kThumbHeight }
    }
  }

  return (
    <div className="slider-range" data-testid="slider-range" ref={boxRef}>
      {/* the light-blue band is drawn under the axis line; its hit area sits above everything */}
      {/* PROTOTYPE option: the band's decoration (prototype-options.ts) */}
      <div className={`range-band band-${prototypeOptions.bandHeight}`}
           style={{ left: lowerX, width: Math.max(0, upperX - lowerX) }}>
        {prototypeOptions.splitDecoration !== "none" &&
          <div className={`range-band-decoration ${prototypeOptions.splitDecoration}`}
               style={{ opacity: prototypeOptions.decorationOpacity / 100 }} />}
      </div>
      {/* page order = Tab order = left to right: lower end, range, upper end (a11y audit 2026-12-01, WCAG 2.4.3);
          which part is on top is set by z-index in slider.scss, not by this order */}
      <RangeEndThumb index={0} x={lowerX} state={state} trackRef={trackRef} attrName={attrName}
                     valueText={spoken(lower)} isJoined={isJoined} onJoinedKey={handleJoinedKey} zones={zones}
                     collapsed={isCollapsed} chevronAlways={chevronAlways} onMoveKey={bandKey} />
      <div
        aria-label={`${sliderModel.sliderType === "visibility" ? "Visible" : "Selected"} range of ${attrName}`}
        aria-valuemax={max}
        aria-valuemin={min}
        aria-valuenow={lower}
        aria-valuetext={rangeText}
        className={clsx("range-band-hit", { zones, dragging: isPanning, "focus-visible": isBandFocusVisible })}
        data-testid="slider-range-band"
        // collapsed, it's one thumb, so it says what a whole thumb's does (Mike)
        title={t(isCollapsed ? "V3.SliderView.thumbView.toolTip" : "V3.SliderView.rangeBand.toolTip")}
        role="slider"
        // the whole stretch between the ends (the halves extend outward); the ends' targets sit above it
        // with end zones, between the dividers' outer edges (24px wide when collapsed)
        style={{ left: bandHitLeft, width: bandHitWidth }}
        // not a Tab stop while the ends are joined (it has no width then); the left half moves it instead
        tabIndex={isJoined ? -1 : 0}
        {...bandFocusProps}
        onKeyDown={handleBandKeyDown}
        onPointerDown={handleBandPointerDown}
        onPointerMove={handleBandPointerMove}
        onPointerUp={handleBandPointerUp}
        onPointerCancel={handleBandPointerUp}
        {...stopTrackHandlers}
      />
      <RangeEndThumb index={1} x={upperX} state={state} trackRef={trackRef} attrName={attrName}
                     valueText={spoken(upper)} isJoined={isJoined} onJoinedKey={handleJoinedKey} zones={zones}
                     collapsed={isCollapsed} chevronAlways={chevronAlways} onMoveKey={bandKey} />
      {/* v1.2: the range's keyboard ring, drawn over the thumbs (Mike, 2026-12-02); see .range-band-ring */}
      {!zones && isBandFocusVisible &&
        <div className={`range-band-ring band-${prototypeOptions.bandHeight}`} aria-hidden="true"
             style={{ left: lowerX, width: Math.max(0, upperX - lowerX) }} />
      }
      {zones && isBandFocusVisible &&
        <svg className="range-focus-ring" aria-hidden="true" width={1} height={1}>
          <ShapeFocusRing {...rangeRing()} />
        </svg>
      }
      {/* joined: the left half moves the whole thumb (the band's pan, with a zero-width range); with
          "Split Thumb Chevron: Always" (v1.2.1) it moves the whole range at every width */}
      {(isJoined || chevronAlways) && !isSplitting &&
        <div
          className={clsx("range-move", { dragging: isPanning })}
          data-testid="slider-range-move"
          // one thumb now, so a whole thumb's tooltip (Mike); split, it moves the range, as the band does
          title={t(isJoined ? "V3.SliderView.thumbView.toolTip" : "V3.SliderView.rangeBand.toolTip")}
          style={{ left: lowerX - kThumbHalfWidth }}
          onPointerDown={handleBandPointerDown}
          onPointerMove={handleBandPointerMove}
          onPointerUp={handleBandPointerUp}
          onPointerCancel={handleBandPointerUp}
          {...stopTrackHandlers}
        />
      }
      {/* joined: the right half splits it. With "Always" there's no split overlay: the right half is just the upper
          end, which can only move right from the lower one */}
      {((isJoined && !isPanning && !chevronAlways) || isSplitting) &&
        <div
          className={clsx("range-split", { dragging: isSplitting })}
          data-testid="slider-range-split"
          // matches its right-pointing chevron, and there's no range yet while the ends are together (v1.2.1, Mike);
          // a drag to the left still pulls the lower end out
          title={t("V3.SliderView.rangeJoinedOpen.toolTip")}
          // stays where the press started, so the capture isn't disturbed while the ends move apart
          style={{ left: (isSplitting && splitLeft.current != null ? splitLeft.current : lowerX - kHalfOverlap) }}
          onPointerDown={handleSplitPointerDown}
          onPointerMove={handleSplitPointerMove}
          onPointerUp={handleSplitPointerUp}
          onPointerCancel={handleSplitPointerUp}
          {...stopTrackHandlers}
        />
      }
    </div>
  )
})
