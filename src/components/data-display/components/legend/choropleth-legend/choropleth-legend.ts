import {axisBottom, format, max, min, NumberValue, range, scaleLinear, ScaleQuantile, ScaleQuantize,
        ScaleThreshold, select} from "d3"
import { measureTextExtent } from "../../../../../hooks/use-measure-text"
import {
  determineLevels, formatDate, kDatePrecisionNone, mapLevelToPrecision
} from "../../../../../utilities/date-utils"
import { binBoundaryDecimalPlaces, binBoundarySignificantFigures } from "../../../../../utilities/math-utils"
import { IModifierKeys } from "../../../../../utilities/platform-utils"
import { kChoroplethHeight, kDataDisplayFont } from "../../../data-display-types"

// Gap (px) below the color bar before the label text. Used both as the axis tickPadding for the
// interior tick labels and as the `y` of the min/max endpoint labels; the endpoint labels also copy
// d3's `dy` of "0.71em", so endpoint and interior labels share an identical baseline.
const kLegendLabelPadding = 6
const kLegendLabelBaselineDy = "0.71em"
// Minimum horizontal gap (px) required between adjacent legend labels before interior labels show.
const kLegendLabelGap = 4

export type ChoroplethLegendProps = {
  isDate?: boolean,
  // When true, format numeric labels with thousands separators (e.g. "10,000"). The caller disables
  // this for year-like attributes (which are typed numeric, not date) so years render as "2024", not
  // "2,024" — matching how CODAP formats numbers elsewhere (see getNumFormatterForAttribute).
  useGrouping?: boolean,
  // When true, the legend renders a logarithmic (equal-ratio) scale, formatting numeric labels with a
  // uniform number of significant figures rather than decimal places, since the boundaries span
  // orders of magnitude (significant figures is the log dual of fixed decimal places). Bin tooltips
  // are plain ranges like the linear/quantile cases; values outside the positive log domain (including
  // <= 0) are missing rather than clamped into an end bin.
  logarithmic?: boolean,
  width?: number,
  rectHeight?: number,
  transform?: string,
  marginTop?: number,
  marginRight?: number,
  marginLeft?: number,
  ticks?: number,
  // Effective legend extent to display as the min/max endpoint labels. A quantile scale's domain is
  // its training samples, whose extent need not match a user-set Min/Max range; when provided these
  // override the domain-derived endpoints so the legend matches the range the user set (CODAP-1292).
  legendMin?: number,
  legendMax?: number,
  // Per-bin data extents (min..max of the values in each bin). Provided only for the degenerate
  // quantile case, where bins are labeled from the data: a single value when min === max (e.g.
  // "1"), else a range ("2 - 3"). When absent, bin tooltips use the threshold-derived boundaries.
  binDataExtents?: Array<{ min: number, max: number }>,
  clickHandler: (bin: number, event: IModifierKeys) => void,
  casesInBinSelectedHandler: (bin: number) => boolean
}

type ChoroplethScale = ScaleQuantile<string> | ScaleQuantize<string> | ScaleThreshold<number, string>

function isScaleQuantile(scale: ChoroplethScale): scale is ScaleQuantile<string> {
  return "quantiles" in scale
}

function isScaleQuantize(scale: ChoroplethScale): scale is ScaleQuantize<string> {
  return "nice" in scale
}

export function getScaleThresholds(scale: ChoroplethScale) {
  // The remaining case is ScaleThreshold, whose domain() IS its array of cut points (used by the
  // logarithmic legend).
  return isScaleQuantile(scale) ? scale.quantiles()
    : isScaleQuantize(scale) ? scale.thresholds()
      : scale.domain()
}

// The legend's bin boundaries: [min, ...inner edges, max]. The min and max are the caller's
// legendMin and legendMax (the legend's display range) where given, else the extent of the scale's
// domain (a quantile scale's domain is its training samples, so its extent can differ from the
// user-set range). Undefined when neither gives a min and max. The legend's labels and the
// inspector's Min/Max inputs both use this, so their number formats match.
export function getLegendBoundaries(scale: ChoroplethScale, legendMin?: number, legendMax?: number) {
  const lo = legendMin ?? min(scale.domain())
  const hi = legendMax ?? max(scale.domain())
  if (lo == null || hi == null || isNaN(lo) || isNaN(hi)) return undefined
  return [lo, ...getScaleThresholds(scale), hi]
}

export function choroplethLegend(scale: ChoroplethScale, choroplethElt: SVGGElement, props: ChoroplethLegendProps) {
  // Handle invalid or not enough cases:
  // - Quantile legends: the domain length will be 0
  // - Quantize legends: the domain will be [NaN, NaN]
  // - Threshold legends with no inner edges: the domain length will be 0. This is a valid one-bin
  //   legend when the caller gives both legendMin and legendMax (a locked one-bin legend). Without
  //   them (a degenerate log legend) there is nothing to show.
  const domain = scale.domain()
  const isValidOneBinThreshold = !isScaleQuantile(scale) && !isScaleQuantize(scale) &&
    scale.range().length === 1 && props.legendMin != null && props.legendMax != null
  if (domain.length === 0 ? !isValidOneBinThreshold : isNaN(domain[0])) {
    select(choroplethElt).selectAll("*").remove()
    return
  }

  const {
      isDate, useGrouping = false, logarithmic = false, transform = '', width = 320,
      marginTop = 0, marginRight = 0, marginLeft = 0,
      ticks = 5, legendMin, legendMax, binDataExtents, clickHandler, casesInBinSelectedHandler
    } = props

  select(choroplethElt).selectAll("*").remove()
  const svg = select(choroplethElt).append("svg")
    .attr('transform', transform)
    // .attr("viewBox", [0, 0, width, height])
    .style("overflow", "visible")
    .style("display", "block")

  const thresholds = getScaleThresholds(scale),
    // The checks above make sure a min and max exist; [0, ..., 0] only keeps the types simple.
    fullBoundaries = getLegendBoundaries(scale, legendMin, legendMax) ?? [0, ...thresholds, 0],
    minValue = fullBoundaries[0],
    maxValue = fullBoundaries[fullBoundaries.length - 1],
    dateLevels = isDate ? determineLevels(minValue, maxValue) : {increment: 1, outerLevel: 0, innerLevel: 0},
    datePrecision = isDate ? mapLevelToPrecision(dateLevels.innerLevel + 1) : kDatePrecisionNone,
    // Format every boundary (tick labels, tooltips, and the min/max endpoint labels) with a single,
    // shared number of decimal places. This keeps labels visually consistent (e.g. "0.0, 0.5, 1.0"
    // rather than "0, 0.5, 1.00") and stops a narrow range like 100–110 from collapsing to
    // "100, 100, 110" the way a fixed 2-significant-figure format did.
    decimalPlaces = binBoundaryDecimalPlaces(fullBoundaries),
    // Logarithmic (equal-ratio) boundaries span orders of magnitude, so format them with a uniform
    // number of significant figures (the log-scale dual of the linear case's uniform decimal places).
    sigFigs = binBoundarySignificantFigures(fullBoundaries),
    formatBoundary = isDate
      ? (value: number) => formatDate(value * 1000, datePrecision) ?? ''
      : logarithmic
        ? format(`${useGrouping ? ',' : ''}.${sigFigs}r`)
        : format(`${useGrouping ? ',' : ''}.${decimalPlaces}f`)

  const legendScale = scaleLinear()
      .domain([-1, scale.range().length - 1])
      .rangeRound([marginLeft, width - marginRight]),
    tickValues = range(thresholds.length),
    tickFormat = (i: NumberValue) => formatBoundary(thresholds[Number(i)])

  // Show the interior threshold labels only if they fit without colliding with each other or with
  // the left/right-justified min/max endpoint labels; otherwise show just the endpoints. (The
  // endpoints are always shown, justified to the bar edges; interior labels are centered on their
  // boundaries.)
  const labelWidth = (value: number) => measureTextExtent(formatBoundary(value), kDataDisplayFont).width,
    interiorCenters = tickValues.map(i => legendScale(i)),
    interiorWidths = thresholds.map(labelWidth),
    lastIndex = interiorCenters.length - 1,
    fitBesideEndpoints = interiorCenters.length === 0 || (
      interiorCenters[0] - interiorWidths[0] / 2 >= marginLeft + labelWidth(minValue) + kLegendLabelGap &&
      interiorCenters[lastIndex] + interiorWidths[lastIndex] / 2 <=
        (width - marginRight) - labelWidth(maxValue) - kLegendLabelGap),
    interiorLabelsFit = interiorCenters.every((center, i) =>
      i === 0 || center - interiorWidths[i] / 2 >=
        interiorCenters[i - 1] + interiorWidths[i - 1] / 2 + kLegendLabelGap),
    onlyShowMinMax = !(fitBesideEndpoints && interiorLabelsFit)

  // Bind each rect to its bin index (not its color): the index is the unambiguous bin identifier,
  // whereas looking a color up in scale.range() is O(n) and returns the wrong bin when the ramp
  // contains duplicate colors (e.g. lowColor === highColor).
  const colors = scale.range()
  svg.append("g")
    .selectAll("rect")
    .data(colors.map((_, i) => i))
    .join("rect")
    .attr('class', 'choropleth-rect')
    .classed('legend-rect-selected', bin => casesInBinSelectedHandler(bin))
    .attr('transform', transform)
    .attr("x", bin => legendScale(bin - 1))
    .attr("y", marginTop)
    .attr("width", bin => legendScale(bin) - legendScale(bin - 1))
    .attr("height", kChoroplethHeight /*height - marginTop - marginBottom*/)
    .attr("fill", bin => colors[bin])
    .on('click', (event, bin) => {
      clickHandler(bin, event)
    })
    .append('title')
    .text(bin => {
      // Degenerate quantile bins are labeled from their data: a single value when min === max
      // (e.g. "1"), else a range ("2 - 3").
      const extent = binDataExtents?.[bin]
      if (extent) {
        return extent.min === extent.max
          ? formatBoundary(extent.min)
          : `${formatBoundary(extent.min)} - ${formatBoundary(extent.max)}`
      }
      // Every bin is a plain [low - high] range. Out-of-range values (and <= 0 in logarithmic mode)
      // are treated as missing rather than clamped into the end bins, so the first and last bins are
      // bounded by the legend's min/max like any interior bin.
      return `${formatBoundary(fullBoundaries[bin])} - ${formatBoundary(fullBoundaries[bin + 1])}`
    })


  const legendAxis = svg.append("g")
    .attr('class', 'legend-axis')
    .attr("transform", `${transform} translate(0,${kChoroplethHeight + marginTop})`)
  if (!onlyShowMinMax) {
    legendAxis.call(axisBottom(legendScale)
      .ticks(ticks)
      .tickFormat(tickFormat)
      // tickSize 0 removes the tick-line allowance from the label offset; tickPadding then sets the
      // gap below the bar (we strip the now-zero-length lines and domain below anyway).
      .tickSize(0)
      .tickPadding(kLegendLabelPadding)
      .tickValues(tickValues))
    // Show only the interior threshold labels: strip the tick lines and the domain path so no tick
    // marks render, matching the markless narrow (endpoints-only) case.
    legendAxis.selectAll('.tick line').remove()
    legendAxis.select('.domain').remove()
  }

  svg.select('.legend-axis')
    .append('g')
    .attr('class', 'legend-axis-label')
    .selectAll('text')
    .data([Number(minValue), Number(maxValue)])
    .join(
      (enter) =>
        enter.append('text')
          // The min/max labels live inside the .legend-axis group. When interior ticks render, d3's
          // axisBottom sets fill:none on that group (overriding it only on its own tick texts), so
          // without an explicit fill these endpoint labels would inherit fill:none and disappear.
          .attr('fill', 'currentColor')
          .attr('y', kLegendLabelPadding)
          .attr('dy', kLegendLabelBaselineDy)
          // Justify min to the bar's left edge and max to its right edge so both stay within the
          // legend bounds (rather than the SVG edges, which sit marginLeft/marginRight outside the bar).
          .style('text-anchor', (d, i) => i ? 'end' : 'start')
          .attr('x', (d, i) => i ? width - marginRight : marginLeft)
          .text(formatBoundary)
    )

  return svg.node()
}
