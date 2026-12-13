import { autorun } from "mobx"
import { observer } from "mobx-react-lite"
import { isAlive } from "mobx-state-tree"
import React, { useEffect, useRef, useState } from "react"
import { useTileModelContext } from "../../hooks/use-tile-model-context"
import { convertToDate } from "../../utilities/date-utils"
import { t } from "../../utilities/translation/translate"
import { MultiScale } from "../axis/models/multi-scale"
import { ISliderModel } from "./slider-model"
import { sliderEditLog } from "./slider-log-messages"
import { changeSliderValueNotification, sendSliderEvent, sliderChangeNotices } from "./slider-notifications"
import { formatSliderValue } from "./slider-utils"
import { useSliderAxisAnimation } from "./use-slider-axis-animation"

import './slider.scss'

interface IProps {
  sliderModel: ISliderModel
  multiScale: MultiScale
  onStatusMessage?: (message: string) => void
}

export const EditableSliderValue = observer(function EditableSliderValue({sliderModel, multiScale,
    onStatusMessage}: IProps) {
  const [candidate, setCandidate] = useState("")
  // whether the user has typed in the field since it was last submitted
  const editedRef = useRef(false)
  const { tile } = useTileModelContext()
  const { animateAxisToEncompass } = useSliderAxisAnimation(sliderModel)

  useEffect(() => {
    return autorun(() => {
      if (!isAlive(sliderModel)) return
      // trigger update on domain change
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const domain = sliderModel.domain
      // the value shown replaces what the user typed, so it isn't an edit
      editedRef.current = false
      setCandidate(formatSliderValue(sliderModel, multiScale, sliderModel.value))
    })
  }, [multiScale, sliderModel])

  const parseValue = (value: string) => {
    if (sliderModel.scaleType === 'numeric') {
      return parseFloat(value)
    }
    // an unreadable date is no value, so the edit fails
    const dateValue = convertToDate(value)
    return dateValue ? dateValue.valueOf() / 1000 : NaN
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    const {key} = e
    if (key === "Escape" || key === "Enter") {
      e.currentTarget.blur()
    }
  }

  const handleValueChange = (value: string) => {
    editedRef.current = true
    setCandidate(value)
  }

  const formatCurrentValue = () => {
    return formatSliderValue(sliderModel, multiScale, sliderModel.value)
  }

  const handleSubmitValue = (e: React.FocusEvent<HTMLInputElement>) => {
    const text = e.target.value
    // A field left without typing isn't an edit. Typing the value shown is: it sets the value to exactly that, though
    // the value shown may have been rounded.
    if (!editedRef.current) return
    editedRef.current = false
    // V2 logged the edit as an expression of the name and the value, e.g. "v1 = 3", and logged failures too
    const expression = (value: string) => `${sliderModel.name} = ${value}`
    const inputValue = parseValue(text)
    if (isFinite(inputValue)) {
      animateAxisToEncompass(inputValue, {
        ...sliderChangeNotices(tile, changeSliderValueNotification),
        undoStringKey: "DG.Undo.slider.change",
        redoStringKey: "DG.Redo.slider.change",
        // as V2 did, the text as typed (a date rather than seconds, and not rounded for display)
        log: sliderEditLog(expression(text.trim()), true)
      })
    } else {
      // logged without a change, as no change is made
      sendSliderEvent(sliderModel, { log: sliderEditLog(expression(text.trim()), false) })
      const formattedValue = formatCurrentValue()
      setCandidate(formattedValue)
      if (onStatusMessage) {
        onStatusMessage(t("DG.SliderView.invalidValue", { vars: [formattedValue] }))
      }
    }
  }

  const renderValueInputField = () => {
    return (
      <input
        aria-label={t("DG.SliderView.sliderValue", { vars: [sliderModel.name] })}
        className="value-text-input value-input"
        data-testid="slider-variable-value-text-input"
        maxLength={sliderModel.scaleType === "numeric" ? 15 : 30}
        type="text"
        value={candidate}
        onBlur={handleSubmitValue}
        onChange={(e) => handleValueChange(e.target.value)}
        onKeyDown={handleKeyDown}
      />
    )
  }

  return (
    <>
      {renderValueInputField()}
    </>
  )
})
