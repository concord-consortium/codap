import { IDataSet } from "../data/data-set"
import type { ICase } from "../data/data-set-types"
import { ITileContentModel } from "../tiles/tile-content"
import type { IFormula } from "./formula"

export type CaseList = ICase[] | "ALL_CASES"

export interface IFormulaMetadata {
  formula: IFormula
  registeredDisplay: string
  isInitialized: boolean
  adapter: IFormulaManagerAdapter
  dispose?: () => void
}

// Note that specific formula adapters might extend this interface and provide more information.
// `dataSetId` is the required minimum, as each formula is always associated with a single data set that is considered
// to be the "local one" (e.g. any formula's symbol is resolved to an attribute of this data set).
export interface IFormulaExtraMetadata {
  dataSetId: string
  attributeId?: string
  defaultArgument?: string
}

export interface IFormulaContext extends Partial<IFormulaMetadata> {
  dataSet: IDataSet
  formula: IFormula
}

export interface IRecalculateOptions {
  // write every computed result, even when it matches the stored value of the case's first item
  forceWrite?: boolean
}

export interface IFormulaManagerAdapter {
  type: string
  addContentModel: (contentModel: ITileContentModel) => void
  removeContentModel: (contentModelId: string) => void
  // This method returns all the formulas supported by this adapter. It should exclusively return formulas that need
  // active tracking and recalculation whenever any of their dependencies change. The adapter might opt not to return
  // formulas that currently shouldn't be recalculated, such as when the formula's adornment is hidden.
  getActiveFormulas: () => ({ formula: IFormula, extraMetadata: any })[]
  // returns true when it changed case values, so that plugins can be told (see FormulaManager)
  recalculateFormula: (formulaContext: IFormulaContext, extraMetadata: any, casesToRecalculateDesc?: CaseList,
    options?: IRecalculateOptions) => boolean | void
  getFormulaError: (formulaContext: IFormulaContext, extraMetadata: any) => Maybe<string>
  setFormulaError: (formulaContext: IFormulaContext, extraMetadata: any, errorMsg: string) => void
  setupFormulaObservers?: (formulaContext: IFormulaContext, extraMetadata: any) => () => void
}

export interface IFormulaManager {
  adapters: IFormulaManagerAdapter[]
  areAdaptersInitialized: boolean

  addDataSet: (dataSet: IDataSet) => void
  removeDataSet: (dataSetId: string) => void
  getSyntaxError: (displayString: string) => any
  isRandomFunctionPresent: (canonicalString: string) => boolean
  rerandomize: (formulaId: string) => void
  recalculateActiveFormulas: () => void
}
