import React, { useCallback, useEffect, useRef, useState } from "react"
import { observer } from "mobx-react-lite"
import {
  Button, ListBox, ListBoxItem, Popover, Select, SelectValue
} from "react-aria-components"
import { If } from "../../common/if"
import { InspectorPalette } from "../../inspector-panel"
import { ISliderModel } from "../slider-model"
import {
  dateUnitLog, directionLog, maxPerSecondLog, multiplesOfLog, repetitionLog
} from "../slider-log-messages"
import { changeSliderValueNotification, SliderSettingKey, sliderChangeNotices } from "../slider-notifications"
import {AnimationDirection, AnimationDirections, AnimationMode, AnimationModes, kDefaultAnimationRate}
  from "../slider-types"
import PlaybackIcon from "../../../assets/icons/inspector-panel/playback-settings-icon.svg"
import { getTileModel } from "../../../models/tiles/tile-model"
import { DateUnit, dateUnits, getDateUnitLabel } from "../../../utilities/date-utils"
import { t } from "../../../utilities/translation/translate"

import "./slider-settings-panel.scss"

// V2 sent `change slider value` when a setting changed; see changeSliderValueNotification
function settingNotices(slider: ISliderModel, setting: SliderSettingKey) {
  const tile = getTileModel(slider)
  return sliderChangeNotices(tile, (sliderTile, state) => changeSliderValueNotification(sliderTile, state, setting))
}

interface IProps {
  id?: string
  sliderModel: ISliderModel
  panelRect?: DOMRect
  buttonRect?: DOMRect
  setShowPalette: (palette: string | undefined) => void
}

export const SliderSettingsPalette =
  observer(function SliderSettingsPalette({id, sliderModel, panelRect, buttonRect, setShowPalette}: IProps) {
    const scaleType = sliderModel.scaleType
    const initialMultiples = sliderModel.multipleOf != null ? String(sliderModel.multipleOf) : ""
    const [multiplesValue, setMultiplesValue] = useState(initialMultiples)
    const multiplesRef = useRef(multiplesValue)
    multiplesRef.current = multiplesValue
    const [isEditing, setIsEditing] = useState(false)
    const [animationRateValue, setAnimationRateValue] = useState(String(sliderModel.animationRate))

    useEffect(() => {
      setMultiplesValue(sliderModel.multipleOf != null ? String(sliderModel.multipleOf) : "")
    }, [sliderModel.multipleOf])

    useEffect(() => {
      setAnimationRateValue(String(sliderModel.animationRate))
    }, [sliderModel.animationRate])

    const handleSelectOnFocus = (e: React.FocusEvent<HTMLInputElement>) => {
      e.target.select()
    }

    const handleAcceptMultiplesOf = useCallback((value: string) => {
      const parsed = value ? parseFloat(value) : undefined
      // as the slider keeps it: 0 (or nothing) is no restriction, and a negative multiple is taken as positive
      const multipleOf = parsed && isFinite(parsed) ? Math.abs(parsed) : undefined
      // (a value it already has, e.g. committed again as the field unmounts, isn't a change)
      if (multipleOf !== sliderModel.multipleOf) {
        sliderModel.applyModelChange(() => {
          sliderModel.setMultipleOf(multipleOf)
        }, {
          ...settingNotices(sliderModel, "multipleOf"),
          undoStringKey: "DG.Undo.slider.changeMultiples",
          redoStringKey: "DG.Redo.slider.changeMultiples",
          log: multiplesOfLog(sliderModel.name, multipleOf)
        })
      }
      setIsEditing(false)
    }, [sliderModel])

    const handleMultiplesOfFocus = () => {
      setIsEditing(true)
    }

    const handleMultiplesOfBlur = useCallback(() => {
      handleAcceptMultiplesOf(multiplesRef.current)
    }, [handleAcceptMultiplesOf])

    const handleDateMultipleOfUnitChange = (key: React.Key | null) => {
      if (key == null) return
      const precision = key as DateUnit
      sliderModel.applyModelChange(() => {
        sliderModel.setDateMultipleOfUnit(precision)
      }, {
        ...settingNotices(sliderModel, "dateMultipleOfUnit"),
        undoStringKey: "DG.Undo.slider.changeDateMultipleOfUnit",
        redoStringKey: "DG.Redo.slider.changeDateMultipleOfUnit",
        log: dateUnitLog(sliderModel.name, precision)
      })
    }

    const handleAnimationRateBlur = () => {
      // as the slider keeps it, a negative speed taken as positive; a speed of 0 is refused, like text
      const animationRate = Math.abs(animationRateValue ? parseFloat(animationRateValue) : kDefaultAnimationRate)
      if (isFinite(animationRate) && animationRate !== 0) {
        if (animationRate === sliderModel.animationRate) {
          setAnimationRateValue(String(animationRate))
          return
        }
        sliderModel.applyModelChange(() => {
          sliderModel.setAnimationRate(animationRate)
        }, {
          ...settingNotices(sliderModel, "animationRate"),
          undoStringKey: "DG.Undo.slider.changeSpeed",
          redoStringKey: "DG.Redo.slider.changeSpeed",
          log: maxPerSecondLog(sliderModel.name, animationRate)
        })
      } else {
        setAnimationRateValue(String(sliderModel.animationRate))
      }
    }

    const handleAnimationDirectionChange = (key: React.Key | null) => {
      if (key == null) return
      const direction = key as AnimationDirection
      sliderModel.applyModelChange(() => {
        sliderModel.setAnimationDirection(direction)
      }, {
        ...settingNotices(sliderModel, "animationDirection"),
        undoStringKey: "DG.Undo.slider.changeDirection",
        redoStringKey: "DG.Redo.slider.changeDirection",
        log: directionLog(sliderModel.name, direction)
      })
    }

    const handleSliderAnimationModeChange = (key: React.Key | null) => {
      if (key == null) return
      const mode = key as AnimationMode
      sliderModel.applyModelChange(() => {
        sliderModel.setAnimationMode(mode)
      }, {
        ...settingNotices(sliderModel, "animationMode"),
        undoStringKey: "DG.Undo.slider.changeRepetition",
        redoStringKey: "DG.Redo.slider.changeRepetition",
        log: repetitionLog(sliderModel.name, mode)
      })
    }

    const handleInputKeyDown = (commitFn: () => void) => (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (e.key === "Enter") commitFn()
    }

    const multiplesCount = multiplesValue ? parseFloat(multiplesValue) : 1

    const renderMultiplesOfField = () => {
      const isDate = scaleType !== "numeric"
      const inputClass = `slider-input ${isDate ? "multiples-input" : "multiples"}`
      const units = sliderModel.numericUnits
      return (
        <>
          <span className={inputClass} data-testid="slider-restrict-multiples">
            <input
              id="slider-multiples-input"
              size={Math.max(1, multiplesValue.length)}
              value={multiplesValue}
              onChange={e => setMultiplesValue(e.target.value)}
              onFocus={e => { handleSelectOnFocus(e); handleMultiplesOfFocus() }}
              onBlur={handleMultiplesOfBlur}
              onKeyDown={handleInputKeyDown(handleMultiplesOfBlur)}
              // the units, if any, read with the value
              aria-describedby={units ? "slider-multiples-units" : undefined}
              data-testid="slider-multiples-value-input"
            />
          </span>
          <If condition={!!units}>
            <span id="slider-multiples-units" className="form-label-suffix" data-testid="slider-multiples-units">
              {units}
            </span>
          </If>
          {isDate && (() => {
            const langDatePrecisionOptions =
              t("DG.CaseTable.attributeEditor.datePrecisionOptions").split(" ")
            return (
              <Select
                aria-labelledby="slider-multiples-label"
                className="slider-select-container slider-date-unit-select"
                value={sliderModel.dateMultipleOfUnit}
                onChange={handleDateMultipleOfUnitChange}
              >
                <Button
                  className="inspector-select-button attached-select-button direction"
                  data-testid="slider-date-unit"
                >
                  {getDateUnitLabel(sliderModel.dateMultipleOfUnit, multiplesCount)}
                  <span aria-hidden="true" className="select-arrow">▾</span>
                </Button>
                <Popover offset={0} data-testid="slider-date-unit-popover">
                  <ListBox>
                    {dateUnits.map((aPrecision, index) => (
                      <ListBoxItem key={aPrecision} id={aPrecision}>
                        {langDatePrecisionOptions[index]}
                      </ListBoxItem>
                    ))}
                  </ListBox>
                </Popover>
              </Select>
            )
          })()}
        </>
      )
    }

    useEffect(() => {
      return () => {
        if (isEditing) {
          handleAcceptMultiplesOf(multiplesRef.current)
        }
      }
    }, [isEditing, handleAcceptMultiplesOf])

    const paletteFormClass = `palette-form playback-settings${scaleType === "date" ? " date-mode" : ""}`

    return (
      <InspectorPalette
        id={id}
        title={t("V3.Inspector.animation")}
        Icon={<PlaybackIcon/>}
        setShowPalette={setShowPalette}
        panelRect={panelRect}
        buttonRect={buttonRect}
        tileType="slider"
      >
        <div className={paletteFormClass}>
          <div className="palette-row">
            <label className="form-label" id="slider-multiples-label" htmlFor="slider-multiples-input">
              {t("DG.Slider.multiples")}
            </label>
            {renderMultiplesOfField()}
          </div>
          <div className="palette-row">
            <label className="form-label" htmlFor="slider-animation-rate-input">{t("DG.Slider.maxPerSecond")}</label>
            <span className="slider-input animation-rate" data-testid="slider-animation-rate">
              <input
                id="slider-animation-rate-input"
                data-testid="slider-animation-rate-input"
                size={Math.max(1, animationRateValue.length)}
                value={animationRateValue}
                onChange={e => setAnimationRateValue(e.target.value)}
                onFocus={handleSelectOnFocus}
                onBlur={handleAnimationRateBlur}
                onKeyDown={handleInputKeyDown(handleAnimationRateBlur)}
              />
            </span>
            <span className="form-label-suffix">{t("V3.Slider.framesPerSec")}</span>
          </div>
          <div className="palette-row">
            <label className="form-label" id="slider-direction-label">{t("DG.Slider.direction")}</label>
            <Select
              aria-labelledby="slider-direction-label"
              value={sliderModel.animationDirection}
              onChange={handleAnimationDirectionChange}
              className="slider-select-container"
            >
              <Button className="inspector-select-button direction" data-testid="slider-animation-direction">
                <SelectValue />
                <span aria-hidden="true" className="select-arrow">▾</span>
              </Button>
              <Popover offset={0} data-testid="slider-animation-direction-popover">
                <ListBox>
                  {AnimationDirections.map(aDirection => (
                    <ListBoxItem key={aDirection} id={aDirection}>
                      {t(`DG.Slider.${aDirection}`)}
                    </ListBoxItem>
                  ))}
                </ListBox>
              </Popover>
            </Select>
          </div>
          <div className="palette-row">
            <label className="form-label" id="slider-mode-label">{t("DG.Slider.mode")}</label>
            <Select
              aria-labelledby="slider-mode-label"
              value={sliderModel.animationMode}
              onChange={handleSliderAnimationModeChange}
              className="slider-select-container"
            >
              <Button className="inspector-select-button mode" data-testid="slider-animation-repetition">
                <SelectValue />
                <span aria-hidden="true" className="select-arrow">▾</span>
              </Button>
              <Popover offset={0} data-testid="slider-animation-repetition-popover">
                <ListBox>
                  {AnimationModes.map(aMode => (
                    <ListBoxItem key={aMode} id={aMode}>
                      {t(`DG.Slider.${aMode}`)}
                    </ListBoxItem>
                  ))}
                </ListBox>
              </Popover>
            </Select>
          </div>
        </div>
      </InspectorPalette>
    )
  })
