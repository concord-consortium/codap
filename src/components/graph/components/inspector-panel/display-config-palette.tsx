import { clsx } from "clsx"
import {
  Button, Input, Label, ListBox, ListBoxItem, Popover, Radio, RadioGroup, Select, SelectValue, TextField
} from "react-aria-components"
import {observer} from "mobx-react-lite"
import React, { useEffect, useRef, useState } from "react"
import ConfigurationIcon from "../../../../assets/icons/inspector-panel/configuration-icon.svg"
import { useForceUpdate } from "../../../../hooks/use-force-update"
import { logMessageWithReplacement } from "../../../../lib/log-message"
import { ITileModel } from "../../../../models/tiles/tile-model"
import { mstReaction } from "../../../../utilities/mst-reaction"
import { durationUnitSeconds, getDateUnitLabel } from "../../../../utilities/date-utils"
import { t } from "../../../../utilities/translation/translate"
import { tileNotification } from "../../../../models/tiles/tile-notifications"
import { If } from "../../../common/if"
import { isPointDisplayType } from "../../../data-display/data-display-types"
import { InspectorPalette } from "../../../inspector-panel"
import { PaletteCheckbox } from "../../../palette-checkbox"
import { BreakdownType, BreakdownTypes } from "../../graphing-types"
import { isGraphContentModel } from "../../models/graph-content-model"
import { isFixedBinWidthUnit, kFixedBinWidthUnits } from "../../plots/binned-dot-plot/bin-details"
import { isBinnedPlotModel } from "../../plots/histogram/histogram-model"
import { isBarChartModel } from "../../plots/bar-chart/bar-chart-model"

import "./display-config-palette.scss"

interface IFusePointsControlsProps {
  pointsFusedIntoBars?: boolean
  showBreakdownTypes?: boolean
  breakdownTypeRadio?: string
  onFuseChange: (fuseIntoBars: boolean) => void
  onBreakdownTypeChange: (breakdownType: BreakdownType) => void
}

const FusePointsControls = observer(function FusePointsControls({
  pointsFusedIntoBars, showBreakdownTypes, breakdownTypeRadio,
  onFuseChange, onBreakdownTypeChange
}: IFusePointsControlsProps) {
  return (
    <>
      <PaletteCheckbox
        data-testid="bar-chart-checkbox"
        isSelected={pointsFusedIntoBars}
        onChange={onFuseChange}
      >
        {t("DG.Inspector.graphBarChart")}
      </PaletteCheckbox>
      <If condition={!!showBreakdownTypes}>
        <div className="sub-options">
          <RadioGroup
            aria-label={t("DG.Inspector.displayShow")}
            value={breakdownTypeRadio}
            onChange={(value) => onBreakdownTypeChange(value as BreakdownType)}
          >
            {BreakdownTypes.map((type) => (
              <Radio
                key={type}
                value={type}
                data-testid={`${type}-radio-button`}
              >
                {({isSelected}) => (
                  <>
                    <span className={clsx("radio-indicator", { selected: isSelected })} />
                    {t(`DG.Inspector.graph${type.charAt(0).toUpperCase() + type.slice(1)}`)}
                  </>
                )}
              </Radio>
            ))}
          </RadioGroup>
        </div>
      </If>
    </>
  )
})

type BinOption = "binWidth" | "binAlignment"

interface IProps {
  id?: string
  tile?: ITileModel
  panelRect?: DOMRect
  buttonRect?: DOMRect
  setShowPalette: (palette: string | undefined) => void;
}

export const DisplayConfigPalette = observer(function DisplayConfigPanel(props: IProps) {
  const { buttonRect, id, panelRect, setShowPalette, tile } = props
  const graphModel = isGraphContentModel(tile?.content) ? tile?.content : undefined
  const forceUpdate = useForceUpdate()
  const binnedPlot = isBinnedPlotModel(graphModel?.plot) ? graphModel?.plot : undefined
  const barChart = isBarChartModel(graphModel?.plot) ? graphModel?.plot : undefined
  // "formula" radio button should be selected when formula editor is open
  const breakdownTypeRadio = barChart?.formulaEditorIsOpen ? "formula" : barChart?.breakdownType
  const binDetails = graphModel?.dataConfiguration
                      ? binnedPlot?.binDetails()
                      : { binWidth: undefined, binAlignment: undefined }
  // A date's bin width is edited as a count of a unit; the model's width is always in seconds.
  const isDateBins = !!binnedPlot && graphModel?.dataConfiguration?.primaryAttributeType === "date"
  const binWidthUnit = binnedPlot?.binWidthUnit ?? "second"
  const binWidthUnitSeconds = isDateBins ? durationUnitSeconds(binWidthUnit) : 1
  // twelve significant digits hide floating-point noise, e.g. in 7200 / 3600
  const binWidthDisplay = isDateBins && binDetails?.binWidth != null
                            ? String(Number((binDetails.binWidth / binWidthUnitSeconds).toPrecision(12)))
                            : String(binDetails?.binWidth)
  const pointsFusedIntoBars = graphModel?.pointsFusedIntoBars
  const showPointDisplayType = graphModel?.plot?.showDisplayTypeSelection
  const showFuseIntoBars = graphModel?.plot?.showFusePointsIntoBars
  const showBreakdownTypes = graphModel?.plot?.showBreakdownTypes
  const showBarForEachPoint = graphModel?.plot?.isUnivariateNumeric &&
                            graphModel?.dataConfiguration.primaryAttributeType !== "date"
  const kInputMaxCharacters = 12
  const kBufferChars = 2 // used to account for input field padding
  const [binWidthInput, setBinWidthInput] = useState(binWidthDisplay)
  const [binAlignmentInput, setBinAlignmentInput] = useState(String(binDetails?.binAlignment))
  // Counts commits of the bin fields, so they show the model's values after every commit, even one the model
  // doesn't take (e.g. when the minimum bin width sets the width back to what it was)
  const [binCommitCount, setBinCommitCount] = useState(0)
  const binWidthInputRef = useRef<HTMLInputElement>(null)

  const handleDisplayTypeChange = (configType: string) => {
    if (isPointDisplayType(configType) || configType === "bins") {
      const display = configType === "bars" ? "bars" : "points"
      const isBinned = configType === "bins"
      const plotType = isBinned ? "BinnedPlot"
        : (display === "bars" ? "LinePlot" : "DotPlot")
      let undoStringKey = ""
      let redoStringKey = ""
      switch (isBinned) {
        case true:
          undoStringKey = "DG.Undo.graph.showAsBinnedPlot"
          redoStringKey = "DG.Redo.graph.showAsBinnedPlot"
          break
        case false:
          if (display === "points") {
            undoStringKey = "DG.Undo.graph.showAsDotPlot"
            redoStringKey = "DG.Redo.graph.showAsDotPlot"
          } else {
            undoStringKey = "DG.Undo.graph.showAsLinePlot"
            redoStringKey = "DG.Redo.graph.showAsLinePlot"
          }
          break
      }
      graphModel?.applyModelChange(() => {
          graphModel?.configureUnivariateNumericPlot(display, isBinned)
        },
        {
          undoStringKey, redoStringKey,
          log: logMessageWithReplacement("toggleShowAs: %@", { logString: plotType }),
          notify: tile ? tileNotification(`toggle show as ${plotType}`, {}, tile) : undefined
        }
      )
    }
  }

  const setBinOption = (option: BinOption, value: number) => {
    switch (option) {
      case "binWidth":
        binnedPlot?.setBinWidth(value)
        break
      case "binAlignment":
        binnedPlot?.setBinAlignment(value)
        break
      default:
        break
    }
  }

  const setBinInput = (option: BinOption, value: string) => {
    switch (option) {
      case "binWidth":
        setBinWidthInput(value)
        break
      case "binAlignment":
        setBinAlignmentInput(value)
        break
      default:
        break
    }
  }

  // a typed bin width is a count of the unit; alignment is entered as is
  const modelValue = (option: BinOption, typed: string) =>
    option === "binWidth" ? Number(typed) * binWidthUnitSeconds : Number(typed)

  const filterNumericInput = (value: string): string => {
    // Remove characters that are not digits or a decimal point.
    let filteredValue = value.replace(/[^0-9.]/g, "")
    // Only allow one decimal point.
    const parts = filteredValue.split('.')
    if (parts.length > 2) {
      filteredValue = `${parts.shift()}.${parts.join('')}`
    }
    return filteredValue
  }

  const handleBinWidthInput = (value: string) => {
    setBinWidthInput(filterNumericInput(value))
  }

  const handleBinAlignmentInput = (value: string) => {
    setBinAlignmentInput(filterNumericInput(value))
  }

  const commitBinOption = (option: BinOption, typed: string) => {
    // a value the same as the one shown (e.g. on Enter and then blur, or "2.0" for "2") changes nothing
    const shown = option === "binWidth" ? binWidthDisplay : String(binDetails?.binAlignment)
    if (Number(typed) === Number(shown)) {
      setBinInput(option, shown)
      return
    }

    const initialValue = binnedPlot?.[option]
    const value = modelValue(option, typed)
    graphModel?.applyModelChange(() => {
      setBinOption(option, value)
    }, {
      log: logMessageWithReplacement(
                  "change %@ from %@ to %@",
                  { changedProperty: option, fromValue: initialValue, toValue: value }),
      undoStringKey: option === "binWidth" ? "DG.Undo.graph.changeBinWidth" : "DG.Undo.graph.changeBinAlignment",
      redoStringKey: option === "binWidth" ? "DG.Redo.graph.changeBinWidth" : "DG.Redo.graph.changeBinAlignment",
      notify: tile ? tileNotification(`change bin parameter`, {}, tile) : undefined
    })
    setBinCommitCount(commits => commits + 1)
  }

  const handleBinOptionKeyDown = (e: React.KeyboardEvent<HTMLInputElement>, option: BinOption) => {
    if (e.key === "Enter") {
      e.preventDefault()
      commitBinOption(option, (e.target as HTMLInputElement).value)
    } else {
      // Limit the number of characters that can be entered, but allow deletion and navigation keys, and
      // overwriting if the user has selected characters they intend to change.
      const allowedKeys = new Set([ "Backspace", "Delete", "ArrowLeft", "ArrowRight", "Home", "End", "Tab" ])
      const isModifierKeyPressed = e.ctrlKey || e.metaKey
      const isAllowedKey = allowedKeys.has(e.key) || isModifierKeyPressed
      const hasSelection = e.currentTarget.selectionStart !== e.currentTarget.selectionEnd

      if (e.currentTarget.value.length >= kInputMaxCharacters && !isAllowedKey && !hasSelection) {
        e.preventDefault()
      }
    }
  }

  const handleBinWidthUnitChange = (newUnit: React.Key | null) => {
    if (!binnedPlot || !isFixedBinWidthUnit(newUnit) || newUnit === binWidthUnit) return
    graphModel?.applyModelChange(() => {
      binnedPlot.setBinWidthUnit(newUnit)
    }, {
      log: logMessageWithReplacement("change %@ from %@ to %@",
              { changedProperty: "binWidthUnit", fromValue: binWidthUnit, toValue: newUnit }),
      undoStringKey: "DG.Undo.graph.changeBinWidth",
      redoStringKey: "DG.Redo.graph.changeBinWidth",
      notify: tile ? tileNotification(`change bin parameter`, {}, tile) : undefined
    })
    setBinCommitCount(commits => commits + 1)
  }

  const handleBinOptionBlur = (e: React.FocusEvent<HTMLInputElement>, option: BinOption) => {
    commitBinOption(option, e.target.value)
  }

  const handleSetFuseIntoBars = (fuseIntoBars: boolean) => {
    const [undoStringKey, redoStringKey] = fuseIntoBars
      ? ["DG.Undo.graph.fuseDotsToRectangles", "DG.Redo.graph.fuseDotsToRectangles"]
      : ["DG.Undo.graph.dissolveRectanglesToDots", "DG.Redo.graph.dissolveRectanglesToDots"]
    // A binned plot (binnedDotPlot / histogram) fuses dots into a histogram; an unbinned plot
    // fuses dots into bars. V2 emits a distinct operation for each, but neither operation name
    // states the direction — add a `to` discriminator naming the destination state.
    const isBinned = !!graphModel?.plot.isBinned
    const fuseOperation = isBinned ? "toggle between histogram and dots" : "switch bar and dot"
    const to = fuseIntoBars ? (isBinned ? "histogram" : "bars") : "dots"

    graphModel?.applyModelChange(() => {
        graphModel?.fusePointsIntoBars(fuseIntoBars)
        graphModel?.pointDescription.setPointStrokeSameAsFill(fuseIntoBars)
      },
      { undoStringKey, redoStringKey,
        log: logMessageWithReplacement("toggleShowAs: %@", { type: fuseIntoBars ? "BarChart" : "DotChart" }),
        notify: tile ? tileNotification(fuseOperation, { to }, tile) : undefined
      }
    )
  }

  const handleBreakdownTypeChange = (breakdownType: BreakdownType) => {
    if (breakdownType === "formula") {
      barChart?.setFormulaEditorIsOpen(true)
    } else {
      barChart?.applyModelChange(() => barChart?.setBreakdownType(breakdownType), {
        log: logMessageWithReplacement(
          "change %@ from %@ to %@",
          {changedProperty: "breakdownType", fromValue: barChart?.breakdownType, toValue: breakdownType}),
        undoStringKey: "DG.Undo.graph.changeBreakdownType",
        redoStringKey: "DG.Redo.graph.changeBreakdownType",
        notify: tile ? tileNotification(
          `change bar chart from ${barChart?.breakdownType} to ${breakdownType}`, {}, tile) : undefined
      })
    }
  }

  useEffect(() => {
    mstReaction(
      () => barChart?.formulaEditorIsOpen,
      () => forceUpdate(),
      {name: "formulaEditorIsOpen"}, barChart)
  }, [barChart, forceUpdate])

  useEffect(() => {
    setBinWidthInput(binWidthDisplay)
    setBinAlignmentInput(String(binDetails?.binAlignment))
  }, [binWidthDisplay, binDetails?.binAlignment, binCommitCount])

  const plotIsBinned = !!graphModel?.plot.isBinned
  useEffect(() => {
    if (plotIsBinned) {
      // Use requestAnimationFrame to wait for the bin settings to render,
      // then a second frame to ensure focus doesn't reset the selection.
      //
      // This races anything typed before the second frame lands: select() then covers those
      // characters and the next keystroke replaces them, so the field keeps only what was typed
      // last. Someone who clicks into the field and types immediately can lose input this way,
      // and a test must wait for the selection before typing. Deriving the selection from a
      // rendered/ready signal rather than a frame count would remove the race.
      requestAnimationFrame(() => {
        binWidthInputRef.current?.focus()
        requestAnimationFrame(() => {
          binWidthInputRef.current?.select()
        })
      })
    }
  }, [plotIsBinned])

  return (
    <InspectorPalette
      id={id}
      title={t("DG.Inspector.configuration")}
      Icon={<ConfigurationIcon/>}
      setShowPalette={setShowPalette}
      panelRect={panelRect}
      buttonRect={buttonRect}
      tileType="graph"
    >
      <div className="palette-form display-config-palette">
        <If condition={!!showPointDisplayType}>
          <RadioGroup
            aria-label={t("DG.Inspector.displayConfigType")}
            value={graphModel?.plot.isBinned ? "bins" : graphModel?.plot.displayType}
            onChange={handleDisplayTypeChange}
          >
            <Radio value="points" data-testid="points-radio-button">
              {({isSelected}) => (
                <>
                  <span className={clsx("radio-indicator", { selected: isSelected })} />
                  {t("DG.Inspector.graphPlotPoints")}
                </>
              )}
            </Radio>
            <Radio value="bins" data-testid="bins-radio-button">
              {({isSelected}) => (
                <>
                  <span className={clsx("radio-indicator", { selected: isSelected })} />
                  {t("DG.Inspector.graphGroupIntoBins")}
                </>
              )}
            </Radio>
            <If condition={!!graphModel?.plot.isBinned}>
              <div className="config-section indented">
                <div className="inline-input-group" data-testid="graph-bin-width-setting">
                  <TextField value={binWidthInput} onChange={handleBinWidthInput}>
                    <Label className="form-label">
                      {t("DG.Inspector.graphBinWidth")}
                    </Label>
                    {/* TODO: Make it so this field updates instantly to the appropriate value if the
                        user-entered value would result in a pixel width for bins that's smaller than
                        the minimum allowed pixel width. Currently, enforcing of the min pixel width is
                        handled by the enforceMinBinPixelWidth useEffect in BinnedDotPlotDots. */}
                    <Input
                      ref={binWidthInputRef}
                      className="form-input"
                      style={{width: `${binWidthInput.length + kBufferChars}ch`}}
                      onBlur={(e) => handleBinOptionBlur(e, "binWidth")}
                      onKeyDown={(e) => handleBinOptionKeyDown(e, "binWidth")}
                    />
                  </TextField>
                  <If condition={isDateBins}>
                    <Select
                      aria-label={t("V3.Inspector.graphBinWidthUnit")}
                      className="bin-width-unit-select"
                      value={binWidthUnit}
                      onChange={handleBinWidthUnitChange}
                    >
                      <Button className="inspector-select-button" data-testid="graph-bin-width-unit">
                        {/* a SelectValue, so the unit is part of the button's accessible name */}
                        <SelectValue>{getDateUnitLabel(binWidthUnit, Number(binWidthInput))}</SelectValue>
                        <span aria-hidden="true" className="select-arrow">▾</span>
                      </Button>
                      <Popover offset={0} data-testid="graph-bin-width-unit-popover">
                        <ListBox>
                          {kFixedBinWidthUnits.map(unit => (
                            <ListBoxItem key={unit} id={unit} data-testid={`graph-bin-width-unit-${unit}`}>
                              {getDateUnitLabel(unit, 2)}
                            </ListBoxItem>
                          ))}
                        </ListBox>
                      </Popover>
                    </Select>
                  </If>
                </div>
                <div className="inline-input-group" data-testid="graph-bin-alignment-setting">
                  <TextField value={binAlignmentInput} onChange={handleBinAlignmentInput}>
                    <Label className="form-label">
                      {t("DG.Inspector.graphAlignment")}
                    </Label>
                    <Input
                      className="form-input"
                      style={{width: `${binAlignmentInput.length + kBufferChars}ch`}}
                      onBlur={(e) => handleBinOptionBlur(e, "binAlignment")}
                      onKeyDown={(e) => handleBinOptionKeyDown(e, "binAlignment")}
                    />
                  </TextField>
                </div>
              </div>
            </If>
            <If condition={!!showFuseIntoBars}>
              <div className="fuse-points-section">
                <FusePointsControls
                  pointsFusedIntoBars={pointsFusedIntoBars}
                  showBreakdownTypes={showBreakdownTypes}
                  breakdownTypeRadio={breakdownTypeRadio}
                  onFuseChange={handleSetFuseIntoBars}
                  onBreakdownTypeChange={handleBreakdownTypeChange}
                />
              </div>
            </If>
            <If condition={!!showBarForEachPoint}>
              <Radio value="bars" data-testid="bars-radio-button">
                {({isSelected}) => (
                  <>
                    <span className={clsx("radio-indicator", { selected: isSelected })} />
                    {t("DG.Inspector.graphBarForEachPoint")}
                  </>
                )}
              </Radio>
            </If>
          </RadioGroup>
        </If>
        <If condition={!showPointDisplayType && !!showFuseIntoBars}>
          <FusePointsControls
            pointsFusedIntoBars={pointsFusedIntoBars}
            showBreakdownTypes={showBreakdownTypes}
            breakdownTypeRadio={breakdownTypeRadio}
            onFuseChange={handleSetFuseIntoBars}
            onBreakdownTypeChange={handleBreakdownTypeChange}
          />
        </If>
      </div>
    </InspectorPalette>
  )
})
