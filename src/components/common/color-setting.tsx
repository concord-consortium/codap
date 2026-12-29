import { useCallback, useEffect, useRef, useState } from "react"
import { clsx } from "clsx"
import { observer } from "mobx-react-lite"
import { Button, DialogTrigger, Popover } from "react-aria-components"
import { t } from "../../utilities/translation/translate"
import { ColorPickerPalette, ISameAsFillOption } from "./color-picker-palette"
import { useColorPickerPopoverOffset } from "./use-color-picker-popover-offset"

interface IColorSettingProps {
  closeTrigger?: number
  disabled?: boolean
  onColorChange: (color: string) => void
  propertyLabel: string
  sameAsFill?: ISameAsFillOption  // PROTOTYPE: the map's border "Same as fill" option (Mike 12/29)
  swatchBackgroundColor: string
  // distinguishes this swatch's testids, e.g. "stroke" or a category index
  testIdSuffix: string | number
}

export const ColorSetting = observer(function ColorSetting({ closeTrigger, disabled,
  onColorChange, propertyLabel, sameAsFill, swatchBackgroundColor, testIdSuffix }: IColorSettingProps) {
  const [isOpen, setIsOpen] = useState(false)
  const [inputValue, setInputValue] = useState(swatchBackgroundColor)
  const { popoverRef, popoverOffset, handleExpandedChange, resetPopoverOffset } = useColorPickerPopoverOffset()
  const initialColorRef = useRef(swatchBackgroundColor)
  const initialSameAsFillRef = useRef(!!sameAsFill?.isSelected)

  // Close popover when external trigger changes (e.g. parent container scrolled).
  // Calls handleOpenChange rather than setIsOpen directly so that cleanup
  // (e.g. resetPopoverOffset) runs.
  useEffect(() => {
    if (closeTrigger != null && isOpen) {
      handleOpenChange(false)
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [closeTrigger])

  const updateValue = useCallback((value: string) => {
    setInputValue(value)
    onColorChange(value)
  }, [onColorChange])

  // handleOpenChange itself always accepts (the current color stays).
  // Escape rejection is handled by handleReject, which reverts the color
  // before calling handleOpenChange(false).
  const handleOpenChange = useCallback((open: boolean) => {
    if (open) {
      initialColorRef.current = swatchBackgroundColor
      initialSameAsFillRef.current = !!sameAsFill?.isSelected
    }
    if (!open) {
      resetPopoverOffset()
    }
    setIsOpen(open)
  }, [resetPopoverOffset, sameAsFill?.isSelected, swatchBackgroundColor])

  const handleAcceptColor = useCallback((color: string) => {
    updateValue(color)
    handleOpenChange(false)
  }, [handleOpenChange, updateValue])

  const handleReject = useCallback(() => {
    onColorChange(initialColorRef.current)
    // a color change unlinks "Same as fill"; Escape restores the link if it was on when the panel opened
    if (initialSameAsFillRef.current) sameAsFill?.onSelect()
    handleOpenChange(false)
  }, [handleOpenChange, onColorChange, sameAsFill])

  // choosing "Same as fill" closes the panel, as double-clicking a swatch does
  const sameAsFillOption = sameAsFill && {
    ...sameAsFill,
    onSelect: () => { sameAsFill.onSelect(); handleOpenChange(false) }
  }

  const pointSettingTestId = `color-setting-${testIdSuffix}`
  const swatchButtonTestId = `color-swatch-button-${testIdSuffix}`

  return (
    <DialogTrigger isOpen={isOpen} onOpenChange={handleOpenChange}>
      <Button className={clsx("color-picker-thumb", { open: isOpen })}
        isDisabled={disabled}
        data-testid={swatchButtonTestId}
        aria-label={`${propertyLabel}: ${swatchBackgroundColor}`}
        excludeFromTabOrder={disabled}>
        <div className="color-picker-thumb-swatch"
          style={{ "--swatch-color": swatchBackgroundColor } as React.CSSProperties} />
      </Button>
      <Popover
        ref={popoverRef}
        className={({defaultClassName}) => `${defaultClassName} color-picker-popover`}
        data-testid={pointSettingTestId}
        shouldFlip={false}
        offset={popoverOffset}
        aria-label={t("V3.Inspector.colorPicker.dialogLabel")}
      >
        <ColorPickerPalette sameAsFill={sameAsFillOption}
          swatchBackgroundColor={swatchBackgroundColor} onColorChange={onColorChange}
          inputValue={inputValue} onUpdateValue={updateValue}
          onAccept={handleAcceptColor}
          onExpandedChange={handleExpandedChange} onReject={handleReject}/>
      </Popover>
    </DialogTrigger>
  )
})

ColorSetting.displayName = "ColorSetting"
