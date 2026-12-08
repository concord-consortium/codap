import { observer } from "mobx-react-lite"
import {range} from "d3"
import {AxisPlace} from "../axis-types"
import {useAxis} from "../hooks/use-axis"
import {useAxisLayoutContext} from "../models/axis-layout-context"
import {AxisDomainChangeNotices} from "../models/axis-notifications"
import {SubAxis} from "./sub-axis"

import "./axis.scss"

interface IProps {
  axisPlace: AxisPlace
  showScatterPlotGridLines?: boolean
  showZeroAxisLine?: boolean
  // the notices of a change to a numeric axis's domain, e.g. by dragging it
  domainChangeNotices?: AxisDomainChangeNotices
}

export const Axis = observer(function Axis ({
                       axisPlace, showScatterPlotGridLines = false, showZeroAxisLine = false, domainChangeNotices
                     }: IProps) {
  const layout = useAxisLayoutContext()

  useAxis(axisPlace)

  const renderSubAxes = () => {
    const numRepetitions = layout.getAxisMultiScale(axisPlace)?.repetitions ?? 1
    return range(numRepetitions).map(i => {
      return <SubAxis key={i}
                      numSubAxes={numRepetitions}
                      subAxisIndex={i}
                      axisPlace={axisPlace}
                      showScatterPlotGridLines={showScatterPlotGridLines}
                      showZeroAxisLine={showZeroAxisLine}
                      domainChangeNotices={domainChangeNotices}
      />
    })
  }

  return (
    <>
      <g className='axis' data-testid={`axis-${axisPlace}`}>
        {renderSubAxes()}
      </g>
    </>
  )
})
