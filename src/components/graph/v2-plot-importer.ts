import { ICodapV2PlotModel } from "../../v2/codap-v2-types"
import { IBarChartSnapshot } from "./plots/bar-chart/bar-chart-model"
import { isFixedBinWidthUnit } from "./plots/binned-dot-plot/bin-details"
import { IPlotModelUnionSnapshot } from "./plots/plot-model-union"

interface IV2PlotImporterOptions {
  // from the graph's v3 namespace; only units bins can use are kept
  binWidthUnit?: string
}

export function v2PlotImporter(
  plotModel: ICodapV2PlotModel, options?: IV2PlotImporterOptions
): IPlotModelUnionSnapshot {
  switch (plotModel.plotClass) {
    case "DG.CasePlotModel":
      return { type: "casePlot" }
    case "DG.DotChartModel":
      return { type: "dotChart" }
    case "DG.BarChartModel":
    case "DG.ComputedBarChartModel": {
      const isComputedBarChart = plotModel.plotClass === "DG.ComputedBarChartModel"
      const hasExpression = isComputedBarChart && plotModel.plotModelStorage?.expression
      const breakdownType = hasExpression
                              ? "formula"
                              : plotModel.plotModelStorage?.breakdownType ? "percent" : "count"
      const expression = hasExpression
                            ? { display: plotModel.plotModelStorage.expression }
                            : undefined
      const snap: IBarChartSnapshot = { type: "barChart", breakdownType, formula: expression }
      return snap
    }
    case "DG.DotPlotModel":
      return { type: "dotPlot" }
    case "DG.BinnedPlotModel": {
      const { dotsAreFused, alignment: _binAlignment, width: _binWidth } = plotModel.plotModelStorage
      const binWidthUnit = options?.binWidthUnit
      const _binWidthUnit = isFixedBinWidthUnit(binWidthUnit) ? binWidthUnit : undefined
      return { type: dotsAreFused ? "histogram" : "binnedDotPlot", _binAlignment, _binWidth, _binWidthUnit }
    }
    case "DG.LinePlotModel":
      return { type: "linePlot" }
    case "DG.ScatterPlotModel":
      return { type: "scatterPlot" }
  }
}
