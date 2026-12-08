import { comparer, reaction } from "mobx"
import { mstReaction } from "../../utilities/mst-reaction"
import { onAnyAction } from "../../utilities/mst-utils"
import { getNumericDateFormat } from "../../utilities/date-format"
import { prf } from "../../utilities/profiler"
import { BoundaryManager } from "../boundaries/boundary-manager"
import { IDataSet } from "../data/data-set"
import { isSetCaseValuesAction } from "../data/data-set-actions"
import { ICase } from "../data/data-set-types"
import { IGlobalValueManager } from "../global/global-value-manager"
import { CaseList } from "./formula-manager-types"
import {
  IFormulaDependency, ILocalAttributeDependency, ILookupDependency, isGlobalValueDependency
} from "./formula-types"

export const isAttrDefined = (dataSetCase: ICase, attributeId?: string) =>
  !!attributeId && Object.prototype.hasOwnProperty.call(dataSetCase, attributeId)

export const getLocalAttrCasesToRecalculate = (cases: ICase[], formulaDependencies: ILocalAttributeDependency[]) => {
  const regularAttrDeps = formulaDependencies.filter(d => d.type === "localAttribute" && !d.aggregate)
  const aggregateAttrDeps = formulaDependencies.filter(d => d.type === "localAttribute" && d.aggregate)

  return cases.some(c => aggregateAttrDeps.some(d => isAttrDefined(c, d.attrId)))
    ? "ALL_CASES"
    : cases.filter(c => regularAttrDeps.some(d => isAttrDefined(c, d.attrId)))
}

export const observeLocalAttributes = (formulaDependencies: IFormulaDependency[], localDataSet: IDataSet,
  recalculateCallback: (casesToRecalculate: CaseList) => void) => {
  const localAttrDependencies =
    formulaDependencies.filter(d => d.type === "localAttribute")

  // Observe local dataset items changes (add, remove, set aside, undo/redo)
  // The MobX reaction doesn't provide enough information to determine which cases need to be recalculated
  // in the absence of aggregate functions, but it works for addition, removal, set aside, undo/redo, etc.
  // If we needed to optimize the non-aggregate case, we could cache the items and then determine which ones
  // were added/removed ourselves, but it's not clear that it will be worth it.
  const disposeDatasetItemsObserver = mstReaction(
    // This recomputes all formulas when the order of items changes, which is only strictly necessary
    // for order-dependent functions like first, last, prev, next, etc., but we don't currently have
    // a way to track which formulas are order-dependent, so we just recalculate all of them.
    () => localDataSet.itemIdsOrderedHash,
    () => recalculateCallback("ALL_CASES"),
    { name: "FormulaObservers.itemsReaction" }, localDataSet
  )

  // Observe local dataset attribute value changes for user-initiated changes only.
  // Formula-to-formula cascading (setComputedCaseValues) is handled by
  // FormulaManager.recalculateDownstreamFormulas() using the static dependency graph,
  // avoiding an extra round-trip through MST action dispatch.
  const disposeDatasetValuesObserver = onAnyAction(localDataSet, mstAction => {
    if (isSetCaseValuesAction(mstAction)) {
      const casesToRecalculate = getLocalAttrCasesToRecalculate(mstAction.args[0] || [], localAttrDependencies)
      if (casesToRecalculate.length > 0) {
        recalculateCallback(casesToRecalculate)
      }
    }
  })

  return () => {
    disposeDatasetItemsObserver()
    disposeDatasetValuesObserver()
  }
}

export const getLookupCasesToRecalculate = (cases: ICase[], dependency: ILookupDependency) =>
  cases.some(c => isAttrDefined(c, dependency.attrId) || isAttrDefined(c, dependency.otherAttrId)) ? "ALL_CASES" : []

export const observeLookupDependencies = (formulaDependencies: IFormulaDependency[], dataSets: Map<string, IDataSet>,
  recalculateCallback: (casesToRecalculate: CaseList) => void, localDataSetId?: string) => {
  const lookupDependencies: ILookupDependency[] =
    formulaDependencies.filter(d => d.type === "lookup")

  // lookupByIndex and lookupByKey read the shown items in order, and wordListMatches reads the shown items, so
  // adding, removing, setting aside, showing, filtering or reordering items can change their results. One reaction
  // per data set is enough, and observeLocalAttributes already reacts to the formula's own data set.
  const lookupDataSetIds = new Set(lookupDependencies.map(d => d.dataSetId).filter(id => id !== localDataSetId))
  const disposeItemsObservers = Array.from(lookupDataSetIds).map(dataSetId => {
    const externalDataSet = dataSets.get(dataSetId)
    return externalDataSet && mstReaction(
      () => externalDataSet.itemIdsOrderedHash,
      () => recalculateCallback("ALL_CASES"),
      { name: "FormulaObservers.lookupItemsReaction" }, externalDataSet
    )
  })

  const disposeActionsObservers = lookupDependencies.map(dependency => {
    const externalDataSet = dataSets.get(dependency.dataSetId)
    return externalDataSet && onAnyAction(externalDataSet, mstAction => {
      // Recalculate for user-initiated value changes only.
      // Formula-to-formula cascading (setComputedCaseValues) is handled by
      // FormulaManager.recalculateDownstreamFormulas() using the static dependency graph.
      if (isSetCaseValuesAction(mstAction)) {
        const casesToRecalculate = getLookupCasesToRecalculate(mstAction.args[0] || [], dependency)
        if (casesToRecalculate.length > 0) {
          recalculateCallback(casesToRecalculate)
        }
      }
    })
  })

  return () => [...disposeItemsObservers, ...disposeActionsObservers].forEach(dispose => dispose?.())
}

// Formulas read date attribute values in the attribute's date order, which can change when values are edited or when
// the assumed order is recorded. Recalculate everything when the order of a referenced date attribute changes.
export const observeDateOrders = (formulaDependencies: IFormulaDependency[], dataSets: Map<string, IDataSet>,
  localDataSet: IDataSet, recalculateCallback: (casesToRecalculate: CaseList) => void) => {
  const refs = new Map<string, { dataSet: IDataSet, attrId: string }>()
  formulaDependencies.forEach(dependency => {
    if (dependency.type === "localAttribute") {
      refs.set(`${localDataSet.id}:${dependency.attrId}`, { dataSet: localDataSet, attrId: dependency.attrId })
    } else if (dependency.type === "lookup") {
      const dataSet = dataSets.get(dependency.dataSetId)
      const attrIds = [dependency.attrId, dependency.otherAttrId]
      dataSet && attrIds.forEach(attrId => attrId && refs.set(`${dataSet.id}:${attrId}`, { dataSet, attrId }))
    }
  })
  const disposers = Array.from(refs.values()).map(({ dataSet, attrId }) =>
    reaction(
      () => {
        const attr = dataSet.getAttribute(attrId)
        return attr?.type === "date" ? attr.dateOrder : undefined
      },
      () => recalculateCallback("ALL_CASES"),
      { name: "FormulaObservers.dateOrderReaction" }
    )
  )
  return () => disposers.forEach(dispose => dispose())
}

// A formula that joins a date with text produces the date in the reader's numeric date format, so results computed
// before the format changed would otherwise stay in the old format while newly computed ones use the new one. Only
// such formulas are recalculated, since recalculating draws new values from random functions. The format is a
// personal preference, so the recalculation can't be undone and doesn't clear the redo list. The format changes
// inside an action, and noDirty only applies to a top-level action, so the recalculation runs afterwards.
export const observeDateFormat = (dataSet: IDataSet, formatsDates: () => boolean,
  recalculateCallback: (casesToRecalculate: CaseList) => void) =>
  reaction(
    () => getNumericDateFormat(),
    () => {
      if (formatsDates()) {
        dataSet.applyModelChange(() => recalculateCallback("ALL_CASES"), { noDirty: true })
      }
    },
    { name: "FormulaObservers.dateFormatReaction", scheduler: run => setTimeout(run) }
  )

export const observeBoundaries = (formulaDependencies: IFormulaDependency[],
  boundaryManager: BoundaryManager | undefined, recalculateCallback: (casesToRecalculate: CaseList) => void) => {
  const boundaryDependencies = formulaDependencies.filter(d => d.type === "boundary")
  const disposeBoundaryObserver = boundaryDependencies.map(dependency =>
    // Recalculate formula when boundary dependency is updated.
    reaction(
      () => boundaryManager?.hasBoundaryData(dependency.boundarySet),
      () => recalculateCallback("ALL_CASES"),
      { name: "observeBoundaries reaction"  }
    )
  )
  return () => disposeBoundaryObserver.forEach(dispose => dispose())
}

export const observeGlobalValues = (formulaDependencies: IFormulaDependency[],
  globalValueManager: IGlobalValueManager | undefined, recalculateCallback: (casesToRecalculate: CaseList) => void) => {
  const globalValueDependencies = formulaDependencies.filter(isGlobalValueDependency)
  if (globalValueDependencies.length === 0) return () => {}
  return reaction(
    () => globalValueDependencies.map(dependency => globalValueManager?.getValueById(dependency.globalId)?.value),
    () => prf.measure("Formula.observeGlobalValues", () => recalculateCallback("ALL_CASES")),
    { name: "observeGlobalValues reaction", equals: comparer.structural }
  )
}

export const observeSymbolNameChanges = (dataSets: Map<string, IDataSet>,
  globalValueManager: IGlobalValueManager | undefined, nameUpdateCallback: () => void) => {
  // When any attribute name is updated, we need to update display formulas. We could make this more granular,
  // and observe only dependant attributes, but it doesn't seem necessary for now.
  const disposeAttrNameReaction = reaction(
    () => Array.from(dataSets.values()).map(ds => ds.attrNameMap.toJSON()),
    () => nameUpdateCallback(),
    {
      equals: comparer.structural,
      name: "observeSymbolNameChanges attribute name reaction"
    }
  )
  const disposeGlobalValueManagerReaction = reaction(
    () => Array.from(globalValueManager?.globals.values() || []).map(g => g.name),
    () => nameUpdateCallback(),
    {
      equals: comparer.structural,
      name: "observeSymbolNameChanges global value name reaction"
    }
  )

  return () => {
    disposeAttrNameReaction()
    disposeGlobalValueManagerReaction()
  }
}
