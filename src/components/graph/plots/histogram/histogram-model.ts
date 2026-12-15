import { Instance } from "mobx-state-tree"
import { AttributeType } from "../../../../models/data/attribute-types"
import { IDataSet } from "../../../../models/data/data-set"
import { ICase } from "../../../../models/data/data-set-types"
import { convertToDateSeconds, exactDatePrecision, formatDate } from "../../../../utilities/date-utils"
import { isFiniteNumber } from "../../../../utilities/math-utils"
import { t } from "../../../../utilities/translation/translate"
import { AxisPlace } from "../../../axis/axis-types"
import { IAxisModel } from "../../../axis/models/axis-model"
import { GraphAttrRole, PointDisplayType } from "../../../data-display/data-display-types"
import { dataDisplayGetNumericValue } from "../../../data-display/data-display-value-utils"
import { BinnedDotPlotModel, IBinnedDotPlotModel } from "../binned-dot-plot/binned-dot-plot-model"
import { float1, IBarTipTextProps, IPlotModel, typesPlotType } from "../plot-model"

function binnedValue(dataset: Maybe<IDataSet>, attrID: string, value?: string) {
  if (value == null) return NaN
  return dataset?.getAttribute(attrID)?.type === "date" ? convertToDateSeconds(value) ?? NaN : Number(value)
}

export const HistogramModel = BinnedDotPlotModel
  .named("HistogramModel")
  .props({
    type: typesPlotType("histogram")
  })
  .views(self => ({
    get displayType(): PointDisplayType {
      return "bars"
    },
    get hasPointsFusedIntoBars(): boolean {
      return true
    },
    get hasCountPercentFormulaAxis(): boolean {
      return true
    },
    get countPercentFormulaAxisLabel(): string {
      return t("DG.CountAxisView.countLabel")
    },
    get hasBinnedNumericAxis(): boolean {
      return false
    },
    get hasDraggableNumericAxis() {
      return true
    },
    getValidSecondaryAxis(place: AxisPlace, attrType?: AttributeType, axisModel?: IAxisModel): IAxisModel {
      return self.getValidCountAxis(place, attrType, axisModel)
    },
    get showGridLines() {
      return true
    },
    get canShowBoxPlotAndNormalCurve(): boolean {
      return true
    }
  }))
  .views(self => ({
    matchingCasesForAttr(attrID?: string, value?: string, _allCases?: ICase[]) {
      if (!attrID) return []
      const dataset = self.dataConfiguration?.dataset
      const allCases = _allCases ?? dataset?.items
      const { binWidth, minBinEdge } = self.binDetails()
      if (binWidth != null) {
        const binIndex = Math.floor((binnedValue(dataset, attrID, value) - minBinEdge) / binWidth)
        return allCases?.filter(aCase => {
          const caseValue = dataDisplayGetNumericValue(dataset, aCase.__id__, attrID) ?? 0
          const bin = Math.floor((caseValue - minBinEdge) / binWidth)
          return bin === binIndex
        }) as ICase[] ?? []
      }
      return []
    },
    barTipText(props: IBarTipTextProps) {

      const roundToPrecision = (num: number, p: number) => {
        const factor = 10 ** p
        return Math.round(num * factor) / factor
      }

      const {
        primaryMatches, casesInSubPlot, casePrimaryValue, topSplitAttrID: topSplitAttrId, caseTopSplitValue,
        rightSplitAttrID: rightSplitAttrId, caseRightSplitValue
      } = props
      const dataset = self.dataConfiguration?.dataset
      const primaryAttributeID = self.dataConfiguration?.primaryAttributeID || ""
      const primaryAttribute = dataset?.getAttribute(primaryAttributeID)
      const precision = isFiniteNumber(primaryAttribute?.precision) ? primaryAttribute?.precision : 2
      const allMatchingCases = primaryMatches.filter(aCaseID => {
        if (topSplitAttrId) {
          const topSplitVal = dataset?.getStrValue(aCaseID.__id__, topSplitAttrId)
          if (topSplitVal !== caseTopSplitValue) return false
        }
        if (rightSplitAttrId) {
          const rightSplitVal = dataset?.getStrValue(aCaseID.__id__, rightSplitAttrId)
          if (rightSplitVal !== caseRightSplitValue) return false
        }
        return true
      })
      const { binWidth, minBinEdge } = self.binDetails()
      if (binWidth != null) {
        const caseValue = binnedValue(dataset, primaryAttributeID, casePrimaryValue)
        const binIndex = Math.floor((caseValue - minBinEdge) / binWidth)
        const firstCount = allMatchingCases.length
        const secondCount = casesInSubPlot.length
        const percent = float1(100 * firstCount / secondCount)
        const lowerEdge = minBinEdge + binIndex * binWidth
        const upperEdge = minBinEdge + (binIndex + 1) * binWidth
        // a date bin's edges are shown as dates, precise enough to show each exactly
        const datePrecision = primaryAttribute?.type === "date" ? exactDatePrecision([lowerEdge, upperEdge]) : undefined
        const formatEdge = (edge: number) => datePrecision
          ? formatDate(edge * 1000, datePrecision) ?? edge
          : roundToPrecision(edge, precision)
        const minBinValue = formatEdge(lowerEdge)
        const maxBinValue = formatEdge(upperEdge)
        // "<n> of <total> (<p>%) are ≥ L and < U", or for dates "<n> of <total> (<p>%) are between L and U"
        const attrArray = [firstCount, secondCount, percent, minBinValue, maxBinValue]
        const translationKey = datePrecision
          ? firstCount === 1
            ? "V3.HistogramView.dateBarTipNoLegendSingular"
            : "V3.HistogramView.dateBarTipNoLegendPlural"
          : firstCount === 1
            ? "DG.HistogramView.barTipNoLegendSingular"
            : "DG.HistogramView.barTipNoLegendPlural"
        return t(translationKey, {vars: attrArray})
      }
    },
    numericValuesForRole(role: GraphAttrRole) {
      if (self.dataConfiguration?.secondaryRole === role) {
        return [0, self.maxCellCaseCount()]
      }
      return self.dataConfiguration?.numericValuesForAttrRole(role) || []
    }
  }))
export interface IHistogramModel extends Instance<typeof HistogramModel> {}

export function isBinnedPlotModel(model?: IPlotModel): model is IBinnedDotPlotModel | IHistogramModel {
  return !!model && ["binnedDotPlot", "histogram"].includes(model.type)
}
