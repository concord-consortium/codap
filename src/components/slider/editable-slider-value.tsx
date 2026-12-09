import { autorun } from "mobx"
import { observer } from "mobx-react-lite"
import { isAlive } from "mobx-state-tree"
import React, { useState, useEffect } from "react"
import { useTileModelContext } from "../../hooks/use-tile-model-context"
import { getDisplayDateOrder } from "../../utilities/date-order"
import { parseMonthYear } from "../../utilities/date-parser"
import { convertToDate } from "../../utilities/date-utils"
import { logMessageWithReplacement } from "../../lib/log-message"
import { t } from "../../utilities/translation/translate"
import { MultiScale } from "../axis/models/multi-scale"
import { ISliderModel } from "./slider-model"
import { changeSliderValueNotification } from "./slider-notifications"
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
  const { tile } = useTileModelContext()
  const { animateAxisToEncompass } = useSliderAxisAnimation(sliderModel)

  useEffect(() => {
    return autorun(() => {
      if (!isAlive(sliderModel)) return
      // trigger update on domain change
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const domain = sliderModel.domain
      setCandidate(formatSliderValue(sliderModel, multiScale, sliderModel.value))
    })
  }, [multiScale, sliderModel])

  const parseValue = (value: string) => {
    if (sliderModel.scaleType === 'numeric') {
      return parseFloat(value)
    }
    // some locales display dates as "3. 4. 2026"; without the spaces it reads as a numeric date in the display order
    const dateValue = parseMonthYear(value) ??
      convertToDate(value.replace(/(\d)\.\s+(?=\d)/g, "$1."), getDisplayDateOrder())
    return dateValue ? dateValue.valueOf() / 1000 : NaN
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    const {key} = e
    if (key === "Escape" || key === "Enter") {
      e.currentTarget.blur()
    }
  }

  const handleValueChange = (value: string) => {
    setCandidate(value)
  }

  const formatCurrentValue = () => {
    return formatSliderValue(sliderModel, multiScale, sliderModel.value)
  }

  const handleSubmitValue = (e: React.FocusEvent<HTMLInputElement>) => {
    // Unedited text is left alone: a date displayed in some locales (e.g. Thai, with Buddhist-era years) doesn't
    // read back as the same date.
    if (sliderModel.scaleType !== "numeric" && e.target.value === formatCurrentValue()) return
    const inputValue = parseValue(e.target.value)
    if (isFinite(inputValue)) {
      animateAxisToEncompass(inputValue, {
        notify: () => changeSliderValueNotification(tile, sliderModel.value),
        undoStringKey: "DG.Undo.slider.change",
        redoStringKey: "DG.Redo.slider.change",
        log: logMessageWithReplacement("sliderEdit: { expression: %@ = %@ }",
          {name: sliderModel.name, value: inputValue})
      })
    } else {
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
