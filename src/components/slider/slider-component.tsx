import { clsx } from "clsx"
import { comparer, reaction } from "mobx"
import { observer } from "mobx-react-lite"
import { CSSProperties, useCallback, useEffect, useMemo, useRef, useState } from "react"
import { Input as RAInput, TextField } from "react-aria-components"
import { useSlider } from "react-aria"
import { SliderState, useSliderState } from "@react-stately/slider"
import { useResizeDetector } from "react-resize-detector"
import PlayIcon from "../../assets/icons/icon-play.svg"
import PauseIcon from "../../assets/icons/icon-pause.svg"
import { InstanceIdContext, useNextInstanceId } from "../../hooks/use-instance-id-context"
import { useTileSelectionContext } from "../../hooks/use-tile-selection-context"
import { registerTileCollisionDetection } from "../../lib/dnd-kit/dnd-detect-collision"
import { isAliveSafe } from "../../utilities/mst-utils"
import { t } from "../../utilities/translation/translate"
import { getNumberOfLevelsForDateAxis } from "../axis/axis-utils"
import { Axis } from "../axis/components/axis"
import { AxisProviderContext } from "../axis/hooks/use-axis-provider-context"
import { AxisLayoutContext } from "../axis/models/axis-layout-context"
import { AxisDomainChangeNotices } from "../axis/models/axis-notifications"
import { isDateAxisModel } from "../axis/models/numeric-axis-models"
import { If } from "../common/if"
import { ITileBaseProps } from "../tiles/tile-base-props"
import { EditableSliderValue } from "./editable-slider-value"
import { kSliderIdBase, sliderCollisionDetection } from "./slider-drag-drop"
import { SliderDropHighlight, useSliderAttributeDrop } from "./slider-drop-target"
import { SliderAttributeMenu } from "./slider-attribute-menu"
import { SliderAxisLayout } from "./slider-layout"
import { isSliderModel } from "./slider-model"
import { beginAnimationLog, endAnimationLog, sliderEditLog, thumbDragLog } from "./slider-log-messages"
import {
  changeSliderValueNotification, resumeSliderSelectionByUser, sendSliderEvent, sliderAnimationNotification,
  sliderAxisBoundsNotification, sliderChangeNotices
} from "./slider-notifications"
import { getSliderState, ISliderState } from "./slider-state"
import { isQuietSliderChange } from "./slider-quiet-change"
import { rangeChangeOptions } from "./slider-range-change"
import { SliderRangeThumb } from "./slider-range-thumb"
import { SliderRangeValues } from "./slider-range-values"
import { CodapSliderThumb } from "./slider-thumb"
import { kNoSelectionResumeProps, kNoSelectionResumeSelector, kSliderClass, SliderStopReason } from "./slider-types"
import { formatSliderValue, rangeFromHandles, sliderGroupLabel, sliderStep } from "./slider-utils"
import { useSliderCountAnnouncement } from "./use-slider-count-announcement"
import { useSliderFocusRestore } from "./use-slider-focus-restore"

import "./slider.scss"

// the keys that move the slider's thumb, plus Enter and Space: pressed on its thumb or track, they resume a paused
// selection slider
const kResumeSelectionKeys = new Set([
  "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End", "PageUp", "PageDown", "Enter", " "
])

const kAxisMargin = 30

registerTileCollisionDetection(kSliderIdBase, sliderCollisionDetection)

export const SliderComponent = observer(function SliderComponent({ tile } : ITileBaseProps) {
  const sliderModel = isAliveSafe(tile?.content) && isSliderModel(tile?.content) ? tile?.content : undefined
  const instanceId = useNextInstanceId("slider")
  const pausedDescriptionId = `${instanceId}-selection-paused`
  const layout = useMemo(() => new SliderAxisLayout(), [])
  const {width, height, ref: sliderRef} = useResizeDetector()
  const { setOverlayRef, ...dropHighlight } = useSliderAttributeDrop(instanceId, tile)
  const wrapperRef = useRef<HTMLDivElement | null>(null)
  const setWrapperRef = useCallback((elt: HTMLDivElement | null) => {
    wrapperRef.current = elt
    sliderRef(elt)
    setOverlayRef(elt)
  }, [setOverlayRef, sliderRef])
  const [running, _setRunning] = useState(false)
  // why playback last stopped, which its log entry and notice report
  const stopReasonRef = useRef<SliderStopReason>("button")
  const setRunning = useCallback((run: boolean, reason?: SliderStopReason) => {
    if (!run && reason) stopReasonRef.current = reason
    _setRunning(run)
  }, [])
  // as a graph's attribute labels do, the attribute menu shows its caret while the tile is selected
  const { isTileSelected } = useTileSelectionContext()
  // The prompt replaces the thumb, which runs playback, so playback stops with it (and binding an attribute again
  // doesn't restart it).
  const isPrompting = !!sliderModel?.isRangeSlider && !sliderModel.attribute
  useEffect(() => {
    if (isPrompting) setRunning(false, "unbound")
  }, [isPrompting, setRunning])
  const [focusAttributeLabel, setFocusAttributeLabel] = useState(false)
  const clearFocusAttributeLabel = useCallback(() => setFocusAttributeLabel(false), [])
  const [statusMessage, setStatusMessage] = useState("")
  const statusTimeoutRef = useRef<number>()
  // the message being announced, which a stop of playback caused by the same change, a resume, or a case count adds to
  const statusMessageRef = useRef("")
  const prevRunningRef = useRef(false)
  // whether playback is stopping because the selection slider paused, whose announcement the stop is added to
  const stoppedByPauseRef = useRef(false)
  const multiScale = layout.getAxisMultiScale("bottom")
  const trackRef = useRef<HTMLDivElement | null>(null)

  // Set a status message that auto-clears after 1 second.
  // Cancels any pending clear from a previous message to avoid races.
  const showStatusMessage = useCallback((message: string) => {
    window.clearTimeout(statusTimeoutRef.current)
    statusMessageRef.current = message
    setStatusMessage(message)
    if (message) {
      statusTimeoutRef.current = window.setTimeout(() => {
        statusMessageRef.current = ""
        setStatusMessage("")
      }, 1000)
    }
  }, [])

  // width and positioning
  useEffect(() => {
    if ((width != null) && (height != null)) {
      layout.setTileExtent(width - kAxisMargin, height)
    }
  }, [width, height, layout])

  // Step size: use multipleOf when set; otherwise axis resolution for numeric, or unit offset for date
  const step = sliderModel ? sliderStep(sliderModel, multiScale?.resolution) : 1

  const [minValue, maxValue] = sliderModel?.axis?.domain ?? [0, 1]

  // The React Aria state, and the handle a range change is moving: recorded during onChange, since React Stately
  // clears its dragging flag before calling onChangeEnd. (The range's keys don't go through React Aria; see
  // SliderRangeThumb.)
  const stateRef = useRef<SliderState | null>(null)
  const activeHandleRef = useRef<number | undefined>(undefined)
  // whether the range changed during the current press: React Stately calls onChangeEnd on every release, even
  // of a handle that didn't move, with values rounded to its step
  const rangeChangedRef = useRef(false)
  // the range when the current press began, against which rangeFromHandles judges whether a handle is closing
  const pressStartRangeRef = useRef<[number, number] | undefined>(undefined)
  // the slider's state when the current press began, which undoing the press's change restores
  const pressStartStateRef = useRef<ISliderState | undefined>(undefined)
  const rangeForHandles = useCallback((values: number[]) => {
    if (!sliderModel) return values as [number, number]
    const current: [number, number] = [sliderModel.rangeLow, sliderModel.rangeHigh]
    return rangeFromHandles(values, current, activeHandleRef.current, step, pressStartRangeRef.current ?? current)
  }, [sliderModel, step])

  const handleChange = useCallback((values: number[]) => {
    if (!sliderModel) return
    // React Aria reports only the user's changes (a drag, a track click, a key), not playback's, and each stops
    // playback, which would otherwise move the thumb or range out from under the pointer
    setRunning(false, "userChange")
    const ariaState = stateRef.current
    activeHandleRef.current = [0, 1].find(index => ariaState?.isThumbDragging(index))
    if (!rangeChangedRef.current) {
      pressStartRangeRef.current = [sliderModel.rangeLow, sliderModel.rangeHigh]
      pressStartStateRef.current = getSliderState(sliderModel)
    }
    rangeChangedRef.current = true
    sliderModel.applyModelChange(
      () => sliderModel.isRangeSlider
        ? sliderModel.setDynamicRange(...rangeForHandles(values))
        : sliderModel.setDynamicValue(values[0]),
      // the global value's observer sends `global[<name>]`
      { noDirty: true }
    )
  }, [rangeForHandles, setRunning, sliderModel])

  const handleChangeEnd = useCallback((values: number[]) => {
    if (!sliderModel) return
    // the press is over, whatever the slider's type, so the next one (perhaps after the slider becomes a range
    // slider) starts afresh
    const changed = rangeChangedRef.current
    const pressStartState = pressStartStateRef.current
    const endPress = () => {
      rangeChangedRef.current = false
      pressStartRangeRef.current = undefined
      pressStartStateRef.current = undefined
      activeHandleRef.current = undefined
    }
    if (sliderModel.isRangeSlider) {
      // a press that changed nothing shouldn't round the range to the step or create an undo entry
      if (rangeChangedRef.current) {
        sliderModel.applyModelChange(() => sliderModel.setRange(...rangeForHandles(values)),
                                     rangeChangeOptions(sliderModel, tile, pressStartState))
      }
      endPress()
      return
    }
    endPress()
    // a press that changed nothing shouldn't create an undo entry or be logged
    if (!changed) return
    sliderModel.applyModelChange(
      () => sliderModel.setValue(values[0]),
      {
        // V2 emits `change slider value` on mouseUp after drag (slider_view.js:330).
        // Mirror that here. The global value's observer (global-value-notifications.ts) sends
        // `global[<name>]` on each change during the drag, as V2's model observer does; the
        // component-resource notification fires only on drag completion.
        ...sliderChangeNotices(tile, sliderState => changeSliderValueNotification(tile, sliderState), pressStartState),
        undoStringKey: "DG.Undo.slider.change",
        redoStringKey: "DG.Redo.slider.change",
        log: () => thumbDragLog(sliderModel.name, sliderModel.value)
      }
    )
  }, [rangeForHandles, sliderModel, tile])

  const numberFormatter = useMemo(() => new Intl.NumberFormat(), [])

  // The slider's state as of the last change that wasn't a dynamic axis change. Dragging the axis limits a range
  // slider's range as it's read, so the state undoing the drag restores is the one from before the drag began.
  const committedStateRef = useRef<ISliderState>()
  useEffect(() => {
    if (!sliderModel) return
    return reaction(
      () => sliderModel.axis.isUpdatingDynamically ? undefined : getSliderState(sliderModel),
      sliderState => { if (sliderState) committedStateRef.current = sliderState },
      { fireImmediately: true, name: "SliderComponent [committed state]" }
    )
  }, [sliderModel])

  // as V2 did, dragging or zooming the axis sends `change axis bounds`, here with the slider's state
  const axisDomainChangeNotices: AxisDomainChangeNotices = useCallback(
    () => sliderChangeNotices(tile, sliderState => sliderAxisBoundsNotification(tile, sliderState),
                              committedStateRef.current),
    [tile])

  // React Aria slider state (controlled by sliderModel.value)
  const state = useSliderState({
    value: sliderModel?.isRangeSlider ? [sliderModel.rangeLow, sliderModel.rangeHigh] : [sliderModel?.value ?? 0],
    minValue,
    maxValue,
    step,
    onChange: handleChange,
    onChangeEnd: handleChangeEnd,
    numberFormatter
  })
  stateRef.current = state

  const { groupProps, trackProps } = useSlider(
    { "aria-label": sliderGroupLabel(sliderModel, multiScale), minValue, maxValue, step },
    state,
    trackRef
  )

  // Log playback's start and stop, as V2 did, and tell plugins, with the slider's state. Each stop is logged, whatever
  // its cause (see SliderStopReason), but not the slider's closing during playback.
  const loggedRunningRef = useRef(false)
  useEffect(() => {
    if (!sliderModel || running === loggedRunningRef.current) return
    loggedRunningRef.current = running
    const sliderState = getSliderState(sliderModel)
    const reason = stopReasonRef.current
    sendSliderEvent(sliderModel, running
      ? { log: beginAnimationLog(sliderModel), notify: () => sliderAnimationNotification(tile, "start", sliderState) }
      : { log: endAnimationLog(sliderModel, reason),
          notify: () => sliderAnimationNotification(tile, "stop", sliderState, reason) })
  }, [running, sliderModel, tile])

  // Announce animation state changes to screen readers via the aria-live region
  useEffect(() => {
    if (prevRunningRef.current !== running) {
      const key = running ? "DG.SliderView.animationStarted" : "DG.SliderView.animationStopped"
      // A change that brings up the prompt, or a selection slider pausing, stops playback after announcing itself, so
      // the stop is added to that announcement rather than replacing it.
      const cause = !running && (isPrompting || stoppedByPauseRef.current) ? statusMessageRef.current : ""
      showStatusMessage(cause ? t("V3.Slider.messageThenStopped", { vars: [cause, t(key)] }) : t(key))
      prevRunningRef.current = running
      stoppedByPauseRef.current = false
    }
  }, [isPrompting, running, showStatusMessage])

  // The case count adds to a message still being announced, e.g. that playback stopped or an attribute was set, but
  // replaces an earlier count.
  const lastCountMessageRef = useRef("")
  const announceCount = useCallback((message: string) => {
    const prior = statusMessageRef.current === lastCountMessageRef.current ? "" : statusMessageRef.current
    const combined = prior ? t("V3.Slider.messageThenMessage", { vars: [prior, message] }) : message
    lastCountMessageRef.current = combined
    showStatusMessage(combined)
  }, [showStatusMessage])
  useSliderCountAnnouncement({ sliderModel, running, announce: announceCount })
  useSliderFocusRestore(sliderModel, wrapperRef)

  // When another component takes the selection, a selection slider pauses: it stops playback and says so. Only a
  // change of ownership is announced; a slider that merely looks paused because the data changed keeps playing.
  // Resuming is announced only after a pause (a slider that starts selecting when it's bound hasn't resumed), and a
  // choice from a menu, which announces itself, announces neither (see makeQuietSliderChange).
  useEffect(() => {
    if (!sliderModel) return
    let wasPaused = sliderModel.isSelectionPaused
    return reaction(
      () => sliderModel.ownsSelection,
      owns => {
        if (!sliderModel.isBoundSelectionSlider) return
        // rebinding to another dataset lets go of the selection without the user pausing the slider
        if (!owns && sliderModel.isReleasedForRebind) {
          wasPaused = false
          return
        }
        if (!isQuietSliderChange(sliderModel) && (!owns || wasPaused)) {
          const message = t(owns ? "V3.Slider.selectionResumed" : "V3.Slider.selectionPaused")
          // a resume caused by a change that announced itself (e.g. dropping an attribute) adds to that announcement
          const prior = owns ? statusMessageRef.current : ""
          showStatusMessage(prior ? t("V3.Slider.messageThenMessage", { vars: [prior, message] }) : message)
        }
        wasPaused = !owns
        if (!owns) {
          stoppedByPauseRef.current = true
          setRunning(false, "paused")
        }
      }, { name: "SliderComponent [selection ownership]" }
    )
  }, [sliderModel, showStatusMessage, setRunning])

  // Announce a change to the slider's type or attribute, whether made by a drop, by undo or redo, or by a plugin, but
  // not one chosen from a menu (see makeQuietSliderChange), or the slider's state when it appears. The attribute's
  // presence is tracked too, since deleting the bound attribute leaves its id in place.
  useEffect(() => {
    if (!sliderModel) return
    return reaction(
      () => ({
        sliderType: sliderModel.sliderType, attributeId: sliderModel.attributeId, hasAttribute: !!sliderModel.attribute
      }),
      (current, previous) => {
        if (isQuietSliderChange(sliderModel)) return
        const typeName = t(`V3.Slider.typeName.${current.sliderType}`)
        const typeChanged = current.sliderType !== previous.sliderType
        const attrName = sliderModel.attribute?.name
        if (attrName && (current.attributeId !== previous.attributeId || !previous.hasAttribute)) {
          showStatusMessage(typeChanged
            ? t("V3.Slider.typeAndAttributeSet", { vars: [typeName, attrName] })
            : t("V3.Slider.attributeSet", { vars: [attrName] }))
        }
        else if (typeChanged) {
          showStatusMessage(t("V3.Slider.typeChanged", { vars: [typeName] }))
        }
        else if (previous.hasAttribute && !current.hasAttribute) {
          showStatusMessage(t("V3.Slider.attributeRemoved"))
        }
      }, { equals: comparer.structural, name: "SliderComponent [announce type and attribute]" }
    )
  }, [sliderModel, showStatusMessage])

  const [nameInput, setNameInput] = useState(sliderModel?.name ?? "")
  const nameRevertingRef = useRef(false)

  // Sync local state when model changes externally (e.g. undo)
  useEffect(() => {
    setNameInput(sliderModel?.name ?? "")
  }, [sliderModel?.name])

  if (!sliderModel) return null

  // a range slider labels its axis with the bound attribute, e.g. "Height (meters)"; with no attribute bound, it
  // shows only a prompt to choose one
  const attribute = sliderModel.isRangeSlider ? sliderModel.attribute : undefined
  const attributeLabel = attribute ? `${attribute.name}${attribute.units ? ` (${attribute.units})` : ""}` : ""
  const showPrompt = sliderModel.isRangeSlider && !attribute
  const stopTrackPress = (e: React.SyntheticEvent) => e.stopPropagation()

  const axisStyle: CSSProperties = {
    width: width ? width - kAxisMargin : width,
  }

  const toggleRunning = () => {
    // Pressing play resumes a paused selection slider at its current range before it steps. (A click already has, by
    // its press; Enter or Space on the button hasn't.)
    if (!running && sliderModel) resumeSliderSelectionByUser(sliderModel, tile)
    setRunning(!running, "button")
  }

  // Touching the slider resumes a paused selection slider, or re-selects for an active one. Capture runs before the
  // thumb and track stop the events from propagating.
  const resumeSelection = () => sliderModel && resumeSliderSelectionByUser(sliderModel, tile)
  // whether an event within the slider is a gesture on it, i.e. not in a marked element (see kNoSelectionResumeProps)
  // or a menu portaled out of the slider, whose events still reach it through React
  const isSelectionGesture = (e: React.SyntheticEvent) => {
    const target = e.target as Element
    return e.currentTarget.contains(target) && !target.closest?.(kNoSelectionResumeSelector)
  }
  // only the primary pointer's main button, which is all the thumb and track accept, e.g. not a right-click
  const handlePointerDownCapture = (e: React.PointerEvent) => {
    if (!e.button && e.isPrimary !== false && isSelectionGesture(e)) resumeSelection()
  }
  // Ctrl and Meta chords belong to the system, the browser and screen readers, and don't move the slider
  const handleTrackKeyDownCapture = (e: React.KeyboardEvent) => {
    if (kResumeSelectionKeys.has(e.key) && !e.ctrlKey && !e.metaKey && isSelectionGesture(e)) resumeSelection()
  }

  const axisClasses = () => {
    const axisModel = sliderModel.axis,
      isDateAxis = axisModel && isDateAxisModel(axisModel),
      [min, max] = axisModel.domain,
      requires2Lines = isDateAxis && min && max && getNumberOfLevelsForDateAxis(min, max) > 1
    return clsx("slider-axis-wrapper", {"two-lines": requires2Lines})
  }

  const commitSliderName = () => {
    if (nameRevertingRef.current) {
      nameRevertingRef.current = false
      return
    }
    if (nameInput !== sliderModel.name) {
      // V2 renamed a slider by editing its expression, e.g. "speed = 3", and logged that expression
      const shownValue = formatSliderValue(sliderModel, multiScale, sliderModel.value)
      sliderModel.applyModelChange(() => sliderModel.setName(nameInput), {
        undoStringKey: "V3.Undo.slider.rename",
        redoStringKey: "V3.Redo.slider.rename",
        log: sliderEditLog(`${nameInput} = ${shownValue}`, true)
      })
      showStatusMessage(t("DG.SliderView.sliderRenamed", { vars: [nameInput] }))
    }
  }

  const handleSliderNameKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape") {
      nameRevertingRef.current = true
      setNameInput(sliderModel.name)
    }
    if (e.key === "Enter" || e.key === "Escape") {
      e.currentTarget.blur()
    }
  }

  return (
    <InstanceIdContext.Provider value={instanceId}>
      <AxisProviderContext.Provider value={sliderModel}>
        <AxisLayoutContext.Provider value={layout}>
          <div {...groupProps} className={clsx(kSliderClass, {twoLevel: sliderModel.axisRequiresTwoLevels(),
                                                              hasAttributeLabel: !!attributeLabel,
                                                              "tile-selected": isTileSelected(),
                                                              "selection-paused": sliderModel.isSelectionPaused})}
               ref={setWrapperRef} data-testid="slider" onPointerDownCapture={handlePointerDownCapture}>
            <If condition={showPrompt}>
              <div className="slider-attribute-prompt" data-testid="slider-attribute-prompt">
                {/* choosing removes the prompt, so focus moves to the attribute label's menu that replaces it */}
                <SliderAttributeMenu className="slider-attribute-prompt-button"
                                     onSelect={() => setFocusAttributeLabel(true)}>
                  {t("V3.Slider.prompt")}
                </SliderAttributeMenu>
              </div>
            </If>
            <If condition={!showPrompt}>
              <div className="slider-control">
                <button
                  aria-label={running ? t("DG.SliderView.pauseButton") : t("DG.SliderView.playButton")}
                  className={`play-pause ${running ? "running" : "paused"}`}
                  data-testid="slider-play-pause"
                  onClick={toggleRunning}
                >
                  {running ? <PauseIcon/> : <PlayIcon/>}
                </button>
                <div className="slider-inputs">
                  {sliderModel.isRangeSlider
                    ? <SliderRangeValues sliderModel={sliderModel} multiScale={multiScale}/>
                    : <>
                      <TextField value={nameInput} onChange={setNameInput}
                                 aria-label={t("DG.SliderView.sliderName")} className="name-input"
                                 data-testid="slider-variable-name">
                        <RAInput className="name-text-input text-input" data-testid="slider-variable-name-text-input"
                                 size={Math.max(nameInput.length, 3)} onBlur={commitSliderName}
                                 onKeyDown={handleSliderNameKeyDown} />
                      </TextField>
                      <span className="equals-sign">&nbsp;=&nbsp;</span>
                      <EditableSliderValue sliderModel={sliderModel} multiScale={multiScale}
                                           onStatusMessage={showStatusMessage}/>
                      </>}
                </div>
                {sliderModel.isSelectionPaused &&
                  <>
                    <span className="slider-selection-paused-badge" data-testid="slider-selection-paused-badge"
                          title={t("V3.Slider.selectionPaused.tooltip")} aria-hidden="true">
                      {t("V3.Slider.selectionPaused.badge")}
                    </span>
                    {/* the handles' description while paused (see SliderRangeThumb) */}
                    <span id={pausedDescriptionId} className="codap-visually-hidden">
                      {t("V3.Slider.selectionPaused.description")}
                    </span>
                  </>}
              </div>
              <div {...trackProps} style={{ ...trackProps.style, position: "absolute" }}
                   ref={trackRef} className="slider" data-testid="slider-track"
                   onKeyDownCapture={handleTrackKeyDownCapture}>
                {sliderModel.isRangeSlider
                  ? <SliderRangeThumb sliderModel={sliderModel} tile={tile} running={running} setRunning={setRunning}
                                      state={state} trackRef={trackRef} step={step}
                                      describedBy={sliderModel.isSelectionPaused ? pausedDescriptionId : undefined}
                    />
                  : <CodapSliderThumb sliderModel={sliderModel} running={running} setRunning={setRunning}
                                      state={state} trackRef={trackRef}
                    />}
                {/* Stop pointer events from bubbling to React Aria's track handler so that
                    D3's axis drag behavior (pan/zoom) receives them instead (CODAP-1206). */}
                <div className={axisClasses()} style={axisStyle}
                     onPointerDown={e => e.stopPropagation()}>
                  <div className="axis-end min"/>
                  <svg className="slider-axis" data-testid="slider-axis">
                    <Axis
                      axisPlace={"bottom"}
                      domainChangeNotices={axisDomainChangeNotices}
                    />
                  </svg>
                  <div className="axis-end max"/>
                </div>
                <If condition={!!attributeLabel}>
                  {/* keep presses on the label's menu from reaching the track, which would move a range handle */}
                  <div className="slider-attribute-label" style={axisStyle} data-testid="slider-attribute-label"
                       {...kNoSelectionResumeProps}
                       onPointerDown={stopTrackPress} onMouseDown={stopTrackPress} onTouchStart={stopTrackPress}>
                    <SliderAttributeMenu className="slider-attribute-label-button"
                                         autoFocus={focusAttributeLabel} onAutoFocus={clearFocusAttributeLabel}>
                      {attributeLabel}
                    </SliderAttributeMenu>
                  </div>
                </If>
              </div>
            </If>
            <div aria-live="polite" className="codap-visually-hidden" role="status">
              {statusMessage}
            </div>
            <SliderDropHighlight {...dropHighlight}/>
          </div>
        </AxisLayoutContext.Provider>
      </AxisProviderContext.Provider>
    </InstanceIdContext.Provider>
  )
})
