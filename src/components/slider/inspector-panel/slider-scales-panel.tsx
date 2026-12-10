import { observer } from "mobx-react-lite"
import React, { useEffect, useRef, useState } from "react"
import {
  Button, ListBox, ListBoxItem, Popover, Select, SelectValue
} from "react-aria-components"
import ScaleIcon from "../../../assets/icons/inspector-panel/data-icon.svg"
import { getTileModel } from "../../../models/tiles/tile-model"
import { convertToDate, createDateFromEpochSeconds, formatDateForInput } from "../../../utilities/date-utils"
import { t } from "../../../utilities/translation/translate"
import { If } from "../../common/if"
import { InspectorPalette } from "../../inspector-panel"
import { maximumLog, minimumLog, scaleTypeLog } from "../slider-log-messages"
import { ISliderModel } from "../slider-model"
import {
  changeSliderValueNotification, sliderAxisBoundsNotification, sliderChangeNotices
} from "../slider-notifications"
import { ISliderScaleType, SliderScaleTypes } from "../slider-types"

import "./slider-settings-panel.scss"

interface IProps {
  id?: string
  sliderModel: ISliderModel
  panelRect?: DOMRect
  buttonRect?: DOMRect
  setShowPalette: (palette: string | undefined) => void
}

export const SliderScalesPalette =
  observer(function SliderScalesPalette({id, sliderModel, panelRect, buttonRect, setShowPalette}: IProps) {
    const scaleType = sliderModel.scaleType
    // Each field shows the user's edit until it's committed (on Enter or blur, or for a date picked from a date
    // picker, as it's picked), and otherwise the boundary: exactly, for a date (to the day, which a date field holds),
    // rather than as rounded for display. Only an edit is committed, so leaving a field doesn't move its boundary to
    // what the field shows, and a date edited back to the one shown isn't an edit.
    const [editedMin, setEditedMin] = useState<string>()
    const [editedMax, setEditedMax] = useState<string>()
    // whether a date field's pending edit was typed (see handleDateKey)
    const isTypingDateRef = useRef(false)
    const boundaryForInput = (value: number, display: string) =>
      scaleType === "date" ? formatDateForInput(createDateFromEpochSeconds(value)) : display
    const minInputValue = editedMin ?? boundaryForInput(sliderModel.axis.min, sliderModel.axis.minDisplay)
    const maxInputValue = editedMax ?? boundaryForInput(sliderModel.axis.max, sliderModel.axis.maxDisplay)

    const parseValue = (value: string) => {
      if (scaleType === 'numeric') {
        return parseFloat(value)
      }
      const dateValue = convertToDate(value)
      return dateValue == null ? null
        : (dateValue?.valueOf() ?? 0) / 1000
    }

    const tile = getTileModel(sliderModel)
    // the `change axis bounds` notice an axis drag sends
    const axisBoundsNotices = () => sliderChangeNotices(tile, sliderAxisBoundsNotification)

    const handleScaleTypeChange = (key: React.Key | null) => {
      if (key == null) return
      const value = key as ISliderScaleType
      sliderModel.applyModelChange(() => {
        sliderModel.setScaleType(value)
      }, {
        // a setting, like the Settings palette's; see changeSliderValueNotification
        ...sliderChangeNotices(tile, (sliderTile, state) =>
          changeSliderValueNotification(sliderTile, state, "scaleType")),
        undoStringKey: "V3.Undo.slider.changeScaleType",
        redoStringKey: "V3.Redo.slider.changeScaleType",
        log: scaleTypeLog(sliderModel.name, value)
      })
    }

    // Moves a value the new bounds leave out as part of the change, as the model would once it ends, so the change's
    // undo entry has the value the slider is left with. A value they contain stays as it is.
    const keepValueInBounds = () => {
      const { boundedValue } = sliderModel
      if (boundedValue !== sliderModel.value) sliderModel.setValue(boundedValue)
    }

    // commits a pending edit, or the given text, which a field's change passes before its state is set
    const handleAcceptMinValue = (text = editedMin) => {
      isTypingDateRef.current = false
      if (text == null) return
      setEditedMin(undefined)
      if (scaleType === "date" && text === boundaryForInput(sliderModel.axis.min, "")) return
      const value = parseValue(text)
      if (value == null || !isFinite(value) || value === sliderModel.axis.min) return
      sliderModel.axis.applyModelChange(() => {
        sliderModel.axis.setMinimum(value)
        keepValueInBounds()
      }, {
        ...axisBoundsNotices(),
        undoStringKey: "V3.Undo.slider.changeMinimum",
        redoStringKey: "V3.Redo.slider.changeMinimum",
        log: minimumLog(sliderModel.name, value)
      })
    }

    // A date field reports a date picked from its picker with a change event, which is committed at once. Its input
    // events, which also come as the user moves through the picker's calendar from the keyboard (and back to the
    // original date on Escape), only update the edit. A typed date waits for Enter or blur, though the field sends
    // change events as each part is typed (e.g. to the year 2 on the way to 2021). A key that edits the field marks
    // its edit as typed. Opening the picker, with Space, Alt+Up or Alt+Down, or a press on the field, clears the mark
    // (a press on a part of the date, to type into it, is followed by a key that sets it again).
    const handleDatePointerDown = () => {
      isTypingDateRef.current = false
    }
    const handleDateKey = (event: React.KeyboardEvent<HTMLInputElement>) => {
      const { key, altKey } = event
      const isArrow = key === "ArrowUp" || key === "ArrowDown"
      if (key === " " || (altKey && isArrow)) {
        isTypingDateRef.current = false
      }
      else if (key.length === 1 || isArrow || key === "Backspace" || key === "Delete") {
        isTypingDateRef.current = true
      }
    }
    const isPickedDate = (event: Event) =>
      event.type === "change" && scaleType === "date" && !isTypingDateRef.current
    // React's onChange follows input events, and a change event only when it changes the value, so a pick that ends
    // a move through the calendar comes only to a listener of the field's own.
    const minimumRef = useRef<HTMLInputElement>(null)
    const maximumRef = useRef<HTMLInputElement>(null)
    const handlePickRef = useRef<(event: Event) => void>(() => undefined)
    handlePickRef.current = (event: Event) => {
      if (!isPickedDate(event)) return
      if (event.target === minimumRef.current) handleAcceptMinValue(minimumRef.current?.value)
      if (event.target === maximumRef.current) handleAcceptMaxValue(maximumRef.current?.value)
    }
    useEffect(() => {
      const fields = [minimumRef.current, maximumRef.current]
      const handlePick = (event: Event) => handlePickRef.current(event)
      fields.forEach(field => field?.addEventListener("change", handlePick))
      return () => fields.forEach(field => field?.removeEventListener("change", handlePick))
    }, [])
    // a picked date's change event, which the field's own listener (above) has committed, isn't an edit
    const handleFieldChange = (e: React.ChangeEvent<HTMLInputElement>, setEdited: (text: string) => void) => {
      if (!isPickedDate(e.nativeEvent)) setEdited(e.target.value)
    }

    const handleMinimumKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
      if (event.key === 'Enter') {
        handleAcceptMinValue()
      }
      else {
        handleDateKey(event)
      }
    }

    const handleAcceptMaxValue = (text = editedMax) => {
      isTypingDateRef.current = false
      if (text == null) return
      setEditedMax(undefined)
      if (scaleType === "date" && text === boundaryForInput(sliderModel.axis.max, "")) return
      const value = parseValue(text)
      if (value == null || !isFinite(value) || value === sliderModel.axis.max) return
      sliderModel.axis.applyModelChange(() => {
        sliderModel.axis.setMaximum(value)
        keepValueInBounds()
      }, {
        ...axisBoundsNotices(),
        undoStringKey: "V3.Undo.slider.changeMaximum",
        redoStringKey: "V3.Redo.slider.changeMaximum",
        log: maximumLog(sliderModel.name, value)
      })
    }

    const handleMaximumKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
      if (event.key === 'Enter') {
        handleAcceptMaxValue()
      }
      else {
        handleDateKey(event)
      }
    }

    const handleSelectOnFocus = (e: React.FocusEvent<HTMLInputElement>) => {
      if (scaleType === "numeric") e.target.select()
    }

    const units = sliderModel.numericUnits

    const minimumInput = () => {
      const displayValue = minInputValue
      return <input
              id="slider-minimum-input" className="slider-input minimum"
              value={displayValue}
              size={scaleType === "numeric" ? Math.max(1, displayValue.length) : undefined}
              type={scaleType === "date" ? "date" : "text"}
              ref={minimumRef}
              onChange={(e) => handleFieldChange(e, setEditedMin)}
              onFocus={handleSelectOnFocus} onPointerDown={handleDatePointerDown}
              onBlur={() => handleAcceptMinValue()} onKeyDown={handleMinimumKeyDown} data-testid="slider-minimum"
              // the units, if any, read with the value
              aria-describedby={units ? "slider-minimum-units" : undefined}
             />
    }

    const maximumInput = () => {
      const displayValue = maxInputValue
      return <input
              id="slider-maximum-input" className="slider-input maximum"
              value={displayValue}
              size={scaleType === "numeric" ? Math.max(1, displayValue.length) : undefined}
              type={scaleType === "date" ? "date" : "text"}
              ref={maximumRef}
              onChange={(e) => handleFieldChange(e, setEditedMax)}
              onFocus={handleSelectOnFocus} onPointerDown={handleDatePointerDown}
              onBlur={() => handleAcceptMaxValue()} onKeyDown={handleMaximumKeyDown} data-testid="slider-maximum"
              // the units, if any, read with the value
              aria-describedby={units ? "slider-maximum-units" : undefined}
             />
    }

    return (
      <InspectorPalette
        id={id}
        title={t("V3.Inspector.scale")}
        Icon={<ScaleIcon/>}
        setShowPalette={setShowPalette}
        panelRect={panelRect}
        buttonRect={buttonRect}
        tileType="slider"
      >
        <div className="palette-form scale-settings">
          <div className="palette-row">
            <label className="form-label" id="slider-scale-type-label">{t("V3.Slider.scaleType")}</label>
            <Select
              aria-labelledby="slider-scale-type-label"
              className="slider-select-container"
              value={scaleType}
              onChange={handleScaleTypeChange}
            >
              <Button className="inspector-select-button scaleType" data-testid="slider-scale-type-button">
                <SelectValue />
                <span aria-hidden="true" className="select-arrow">▾</span>
              </Button>
              <Popover offset={0} data-testid="slider-scale-type-popover">
                <ListBox>
                  {SliderScaleTypes.map(aScaleType => (
                    <ListBoxItem key={aScaleType} id={aScaleType}
                      data-testid={`slider-scale-${aScaleType.toLowerCase()}`}>
                      {t(`V3.Slider.scaleType.${aScaleType}`)}
                    </ListBoxItem>
                  ))}
                </ListBox>
              </Popover>
            </Select>
          </div>
          <div className="palette-row">
            <label className="form-label" htmlFor="slider-minimum-input">{t("V3.Slider.minimum")}</label>
            {minimumInput()}
            <If condition={!!units}>
              <span id="slider-minimum-units" className="form-label-suffix" data-testid="slider-minimum-units">
                {units}
              </span>
            </If>
          </div>
          <div className="palette-row">
            <label className="form-label" htmlFor="slider-maximum-input">{t("V3.Slider.maximum")}</label>
            {maximumInput()}
            <If condition={!!units}>
              <span id="slider-maximum-units" className="form-label-suffix" data-testid="slider-maximum-units">
                {units}
              </span>
            </If>
          </div>
        </div>
      </InspectorPalette>
    )
  })
