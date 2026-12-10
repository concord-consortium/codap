import { clsx } from "clsx"
import { observer } from "mobx-react-lite"
import React, { useEffect, useRef, useState } from "react"
import {
  Button, ListBox, ListBoxItem, Popover, Select, SelectValue
} from "react-aria-components"
import ConfigurationIcon from "../../../assets/icons/inspector-panel/configuration-icon.svg"
import { rangeWidthLog, rangeWidthUnitLog, sliderTypeLog } from "../slider-log-messages"
import { changeSliderTypeNotification, sliderChangeNotices, sliderSettingNotices } from "../slider-notifications"
import { getTileModel } from "../../../models/tiles/tile-model"
import { durationUnitSeconds, getDateUnitLabel, MenuDurationUnit } from "../../../utilities/date-utils"
import { t } from "../../../utilities/translation/translate"
import { If } from "../../common/if"
import { InspectorPalette } from "../../inspector-panel"
import { ISliderModel } from "../slider-model"
import { makeQuietSliderChange } from "../slider-quiet-change"
import { rangeChangeOptions } from "../slider-range-change"
import { SliderType, SliderTypes } from "../slider-types"
import { formatSliderWidth, getSliderWidthUnitChoices, isSliderTypeAvailable } from "../slider-utils"

import "./slider-settings-panel.scss"

// what the width field accepts as it's edited, e.g. "", "2", "2.", or ".5"
const kWidthEntryPattern = /^\d*\.?\d*$/
const kMaxWidthInputSize = 12

interface IProps {
  id?: string
  sliderModel: ISliderModel
  panelRect?: DOMRect
  buttonRect?: DOMRect
  setShowPalette: (palette: string | undefined) => void
}

export const SliderConfigPalette =
  observer(function SliderConfigPalette({id, sliderModel, panelRect, buttonRect, setShowPalette}: IProps) {
    const { sliderType, isRangeSlider } = sliderModel
    const isDate = sliderModel.scaleType === "date"
    const unitChoices = getSliderWidthUnitChoices(sliderModel.widthUnitSpan)
    const unit = sliderModel.widthUnit
    const unitSeconds = isDate ? durationUnitSeconds(unit) : 1
    const displayWidth = sliderModel.width / unitSeconds
    // The field shows the user's edit until it's committed (on Enter, blur, or the palette's dismissal), and
    // otherwise the width, rounded for display. Only an edit is committed, so the rounding never replaces the width.
    const [editedWidth, setEditedWidth] = useState<string>()
    // With no attribute bound, a range slider shows no range, so its width is empty and can't be edited.
    const isBound = !!sliderModel.attribute
    const widthInput = !isBound ? "" : editedWidth ?? formatSliderWidth(displayWidth)
    const widthUnits = sliderModel.numericUnits
    // the unit agrees in number with the width as shown, so a width of 1.04 days reads "1 day"
    const shownWidth = Number(widthInput)
    const unitLabel = getDateUnitLabel(unit, isFinite(shownWidth) ? shownWidth : displayWidth)

    // a slider whose type's flag is off still shows that type, so the menu can describe it
    const typeChoices = SliderTypes.filter(type => type === sliderType || isSliderTypeAvailable(type))

    const handleTypeChange = (key: React.Key | null) => {
      if (key == null) return
      const newType = key as SliderType
      const priorType = sliderModel.sliderType
      const tile = getTileModel(sliderModel)
      makeQuietSliderChange(sliderModel, () => sliderModel.applyModelChange(() => {
        sliderModel.setSliderType(newType)
      }, {
        // after an undo the slider has the prior type, and was changed from the new one
        ...sliderChangeNotices(tile, (sliderTile, state) =>
          changeSliderTypeNotification(sliderTile, state, state.sliderType === newType ? priorType : newType)),
        undoStringKey: "V3.Undo.slider.changeType",
        redoStringKey: "V3.Redo.slider.changeType",
        log: sliderTypeLog(sliderModel.name, newType, priorType)
      }))
      // choosing the type is a gesture on the slider, so a selection slider selects its range (quietly, as the menu
      // announces its own choice)
      makeQuietSliderChange(sliderModel, () => sliderModel.resumeSelection())
    }

    // commits a pending edit, in the given unit (by default the one shown)
    const handleAcceptWidth = (editUnitSeconds = unitSeconds) => {
      if (editedWidth == null) return
      setEditedWidth(undefined)
      const parsed = editedWidth.trim() ? Number(editedWidth) : NaN
      // checked after converting to seconds, which can overflow a finite entry
      const rangeWidth = parsed * editUnitSeconds
      if (!isFinite(rangeWidth) || rangeWidth < 0 || rangeWidth === sliderModel.rangeWidth) return
      sliderModel.applyModelChange(() => {
        sliderModel.setRangeWidth(rangeWidth)
      }, {
        // the slider's value can change: a width of zero snaps the range to the data, and a wider width can move the
        // range to keep it on the axis
        ...rangeChangeOptions(sliderModel, getTileModel(sliderModel)),
        log: rangeWidthLog(sliderModel.name, rangeWidth)
      })
    }

    // Dismissing the palette removes the field without a blur (React sends none when it removes a focused element),
    // so a pending edit is committed when the palette unmounts.
    const acceptWidthRef = useRef(handleAcceptWidth)
    acceptWidthRef.current = handleAcceptWidth
    useEffect(() => () => acceptWidthRef.current(), [])

    // Only digits and one decimal point can be entered: a keystroke or paste that would make the field anything else
    // is ignored. A comma is taken as the decimal point, as many languages write it.
    const handleWidthChange = (e: React.ChangeEvent<HTMLInputElement>) => {
      const value = e.target.value.replace(/,/g, ".")
      if (kWidthEntryPattern.test(value)) setEditedWidth(value)
    }

    // Escape also dismisses the palette, which must then discard a pending edit rather than commit it. The field and
    // its unit menu act as one control (see handleUnitChange), so Escape from the unit button discards it too; while
    // the unit menu is open, focus is in its popover, and Escape just closes the menu.
    const discardWidthEditOnEscape = (e: React.KeyboardEvent) => {
      if (e.key === "Escape") {
        setEditedWidth(undefined)
        acceptWidthRef.current = () => undefined
      }
    }

    const handleWidthKeyDown = (e: React.KeyboardEvent) => {
      if (e.key === "Enter") handleAcceptWidth()
      discardWidthEditOnEscape(e)
    }

    // A unit chosen while an edit is pending applies to the edit, so typing "2" and choosing days means 2 days. So the
    // field and its unit menu act as one control: an edit stays pending while focus moves between them (including
    // into the menu's popover), and is committed when focus leaves both.
    // The unit is a setting of the slider's: its change is its own undo entry, followed by the pending width's. The
    // menu reports only a unit other than the one shown.
    const handleUnitChange = (key: React.Key | null) => {
      if (key == null) return
      const newUnit = key as MenuDurationUnit
      sliderModel.applyModelChange(() => {
        sliderModel.setRangeWidthUnit(newUnit)
      }, {
        ...sliderSettingNotices(sliderModel, "rangeWidthUnit"),
        undoStringKey: "V3.Undo.slider.changeRangeWidthUnit",
        redoStringKey: "V3.Redo.slider.changeRangeWidthUnit",
        log: rangeWidthUnitLog(sliderModel.name, newUnit)
      })
      handleAcceptWidth(durationUnitSeconds(newUnit))
    }

    const widthInputRef = useRef<HTMLInputElement>(null)
    const unitButtonRef = useRef<HTMLButtonElement>(null)
    const unitPopoverRef = useRef<HTMLElement>(null)
    const isWithinWidthControl = (elt: Element | null) =>
      !!elt && [widthInputRef, unitButtonRef, unitPopoverRef].some(ref => ref.current?.contains(elt))
    const handleWidthControlBlur = (e: React.FocusEvent) => {
      if (!isWithinWidthControl(e.relatedTarget)) handleAcceptWidth()
    }

    return (
      <InspectorPalette
        id={id}
        title={t("DG.Inspector.configuration")}
        Icon={<ConfigurationIcon/>}
        setShowPalette={setShowPalette}
        tileType="slider"
        panelRect={panelRect}
        buttonRect={buttonRect}
      >
        <div className="palette-form config-settings">
          <div className="palette-row">
            <label className="form-label" id="slider-type-label">{t("V3.Slider.type")}</label>
            <Select
              aria-labelledby="slider-type-label"
              className="slider-select-container"
              value={sliderType}
              onChange={handleTypeChange}
            >
              <Button className="inspector-select-button slider-type" data-testid="slider-type-button">
                <SelectValue />
                <span aria-hidden="true" className="select-arrow">▾</span>
              </Button>
              <Popover offset={0} data-testid="slider-type-popover">
                <ListBox>
                  {typeChoices.map(type => (
                    <ListBoxItem key={type} id={type} data-testid={`slider-type-${type}`}>
                      {t(`V3.Slider.type.${type}`)}
                    </ListBoxItem>
                  ))}
                </ListBox>
              </Popover>
            </Select>
          </div>
          <If condition={isRangeSlider}>
            <div className={clsx("palette-row", { disabled: !isBound })} data-testid="slider-range-width-row">
              <label className="form-label" id="slider-range-width-label" htmlFor="slider-range-width-input">
                {t("V3.Slider.rangeWidth")}
              </label>
              {/* a date width's field joins its unit menu, so only it has the square right corners for that */}
              <span className={clsx("slider-input", { "multiples-input": isDate })}
                    data-testid="slider-range-width-field">
                <input
                  id="slider-range-width-input"
                  size={Math.min(kMaxWidthInputSize, Math.max(1, widthInput.length))}
                  value={widthInput}
                  inputMode="decimal"
                  onChange={handleWidthChange}
                  onFocus={e => e.target.select()}
                  ref={widthInputRef}
                  onBlur={handleWidthControlBlur}
                  onKeyDown={handleWidthKeyDown}
                  disabled={!isBound}
                  // the units, if any, read with the width
                  aria-describedby={widthUnits ? "slider-range-width-units" : undefined}
                  data-testid="slider-range-width-input"
                />
              </span>
              <If condition={!!widthUnits}>
                <span id="slider-range-width-units" className="form-label-suffix"
                      data-testid="slider-range-width-units">
                  {widthUnits}
                </span>
              </If>
              <If condition={isDate}>
                <Select
                  aria-label={t("V3.Slider.rangeWidthUnit")}
                  className="slider-select-container slider-date-unit-select"
                  value={unit}
                  onChange={handleUnitChange}
                  isDisabled={!isBound}
                >
                  <Button
                    ref={unitButtonRef}
                    className="inspector-select-button attached-select-button slider-date-unit"
                    onBlur={handleWidthControlBlur}
                    onKeyDown={discardWidthEditOnEscape}
                    data-testid="slider-range-width-unit"
                  >
                    {/* a SelectValue, so the unit is part of the button's accessible name */}
                    <SelectValue>{isBound ? unitLabel : ""}</SelectValue>
                    <span aria-hidden="true" className="select-arrow">▾</span>
                  </Button>
                  <Popover ref={unitPopoverRef} offset={0} data-testid="slider-range-width-unit-popover">
                    <ListBox>
                      {unitChoices.map(choice => (
                        <ListBoxItem key={choice} id={choice}>
                          {getDateUnitLabel(choice, 2)}
                        </ListBoxItem>
                      ))}
                    </ListBox>
                  </Popover>
                </Select>
              </If>
            </div>
          </If>
        </div>
      </InspectorPalette>
    )
  })
