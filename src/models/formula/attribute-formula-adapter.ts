import type { EvalFunction } from "mathjs"
import { DEBUG_FORMULAS, debugLog } from "../../lib/debug"
import { prf } from "../../utilities/profiler"
import { boundaryManager } from "../boundaries/boundary-manager"
import { isFormulaAttr, isValidFormulaAttr } from "../data/attribute"
import type { IDataSet } from "../data/data-set"
import { CaseInfo, ICase, IGroupedCase, symParent } from "../data/data-set-types"
import { IFormula } from "./formula"
import { registerFormulaAdapter } from "./formula-adapter-registry"
import { IFormulaContext, IFormulaExtraMetadata, IRecalculateOptions } from "./formula-manager-types"
import { IFormulaAdapterApi, FormulaManagerAdapter } from "./formula-manager-adapter"
import { FormulaMathJsScope, NO_PARENT_KEY } from "./formula-mathjs-scope"
import { FValue, ILocalAttributeDependency, ILookupDependency } from "./formula-types"
import { UNDEF_RESULT } from "./functions/function-utils"
import { math } from "./functions/math"
import {
  getFormulaChildMostAggregateCollectionIndex, getIncorrectChildAttrReference, getIncorrectParentAttrReference
} from "./utils/collection-utils"
import { getFormulaDependencies, getSelfReferenceDirection } from "./utils/formula-dependency-utils"
import { formulaError } from "./utils/misc"

const ATTRIBUTE_FORMULA_ADAPTER = "AttributeFormulaAdapter"

interface IAttrFormulaExtraMetadata extends IFormulaExtraMetadata {
  attributeId: string
  boundariesLoaded?: boolean
}

export class AttributeFormulaAdapter extends FormulaManagerAdapter {

  static register() {
    registerFormulaAdapter(api => new AttributeFormulaAdapter(api))
  }

  constructor(api: IFormulaAdapterApi) {
    super(ATTRIBUTE_FORMULA_ADAPTER, api)
  }

  getActiveFormulas(): ({ formula: IFormula, extraMetadata: IAttrFormulaExtraMetadata })[] {
    const result: ({ formula: IFormula, extraMetadata: IAttrFormulaExtraMetadata })[] = []
    this.api.getDatasets().forEach(dataSet => {
      dataSet.attributes.forEach(attr => {
        if (isFormulaAttr(attr)) {
          result.push({
            formula: attr.formula,
            extraMetadata: {
              dataSetId: dataSet.id,
              attributeId: attr.id,
              boundariesLoaded: boundaryManager.boundariesLoaded
            }
          })
        }
      })
    })
    return result
  }

  getCaseGroupMap(formulaContext: IFormulaContext, extraMetadata: IAttrFormulaExtraMetadata) {
    const { dataSet } = formulaContext
    const { attributeId } = extraMetadata

    const collectionId = dataSet.getCollectionForAttribute(attributeId)?.id
    const collectionIndex = dataSet.getCollectionIndex(collectionId || "")
    const caseGroupId: Record<string, string> = {}

    const processCase = (c: IGroupedCase) => {
      const parentId = c[symParent] || NO_PARENT_KEY
      caseGroupId[c.__id__] = caseGroupId[parentId] || parentId
    }

    const calculateChildCollectionGroups = () => {
      // process children of requested collection
      for (let i = collectionIndex + 1; i < dataSet.collections.length; i++) {
        dataSet.collections[i].cases.forEach(aCase => processCase(aCase))
      }
    }

    const calculateSameLevelGroups = () => {
      const formulaCollection = dataSet.collections[collectionIndex]
      formulaCollection?.caseGroups.forEach((group: CaseInfo) => processCase(group.groupedCase))
    }

    // Note that order of execution of these functions is critical. First, we need to calculate child collection groups,
    // as child collection cases are grouped using the pseudo cases from the collection where the formula attribute is.
    // Next, we can calculate grouping for the formula attribute collection (same-level grouping). These will be parents
    // of the formula attribute collection cases. If we reversed the order, the child collection cases would be
    // grouped incorrectly (using a collection too high in the collections hierarchy).
    calculateChildCollectionGroups()
    calculateSameLevelGroups()

    return caseGroupId
  }

  getCaseChildrenCountMap(formulaContext: IFormulaContext, formulaExtraMetadata: IAttrFormulaExtraMetadata) {
    const { dataSet } = formulaContext
    const { attributeId } = formulaExtraMetadata

    const collectionId = dataSet.getCollectionForAttribute(attributeId)?.id
    const collectionIndex = dataSet.getCollectionIndex(collectionId)
    const caseChildrenCount: Record<string, number> = {}

    const formulaCollection = dataSet.collections[collectionIndex]
    if (formulaCollection) {
      formulaCollection.caseGroups.forEach((group: CaseInfo) =>
        caseChildrenCount[group.groupedCase.__id__] =
          group.childCaseIds ? group.childCaseIds.length : group.childItemIds.length
      )
    }

    return caseChildrenCount
  }

  recalculateFormula(formulaContext: IFormulaContext, extraMetadata: IAttrFormulaExtraMetadata,
    casesToRecalculateDesc: ICase[] | "ALL_CASES" = "ALL_CASES", options?: IRecalculateOptions) {
    if (formulaContext.formula.empty) {
      // Do nothing. Recalculating of empty formula would erase dataset values.
      return false
    }

    const dataSet = this.api.getDatasets().get(extraMetadata.dataSetId)
    if (!dataSet) {
      throw new Error(`Dataset with id "${extraMetadata.dataSetId}" not found`)
    }
    const allResults = prf.measure("Formula.computeFormula", () =>
      this.computeFormula(formulaContext, extraMetadata, casesToRecalculateDesc)
    )
    if (allResults && allResults.length > 0) {
      const { attributeId } = extraMetadata
      const attr = dataSet.attrFromID(attributeId)
      // Capture Maps/arrays locally to avoid repeated MST proxy access in the loops
      const { caseInfoMap, itemInfoMap } = dataSet
      const strValues = attr?.strValues
      // whether the result differs from the value stored for the item
      const differs = (result: ICase, itemId: string) => {
        const index = itemInfoMap.get(itemId)?.index
        if (!attr || !strValues || index == null) return true
        const newValue = result[attributeId]
        const currentStr = strValues[index]
        if (typeof newValue === "number") {
          return newValue.toString() !== currentStr
        } else if (typeof newValue === "string") {
          return newValue.trim() !== currentStr
        }
        // other types (e.g. booleans) are stored as the string importValue returns
        return attr.importValue(newValue) !== currentStr
      }
      const itemIdsOf = (result: ICase) => caseInfoMap.get(result.__id__)?.childItemIds ?? [result.__id__]

      if (options?.forceWrite) {
        // A forced write skips filtering: the filter only compares against a case's first item, so it can
        // drop results for the other items of a case whose items hold differing stored values. Whether it
        // changes anything is checked against every item, so that an unchanged forced write isn't reported.
        const isChanged = prf.measure("Formula.forcedWriteChanged", () =>
          allResults.some(result => itemIdsOf(result).some(itemId => differs(result, itemId)))
        )
        prf.measure("Formula.setComputedCaseValues", () =>
          dataSet.setComputedCaseValues(allResults, [attributeId])
        )
        return isChanged
      }

      // Filter to only cases whose computed value actually changed, to avoid unnecessary
      // downstream work (attribute change notifications, filtered case updates, cascading
      // formula recalculations, tile re-renders).
      const changedResults = prf.measure("Formula.filterChanged", () =>
        allResults.filter(result => differs(result, itemIdsOf(result)[0]))
      )
      if (changedResults.length > 0) {
        prf.measure("Formula.setComputedCaseValues", () =>
          dataSet.setComputedCaseValues(changedResults, [attributeId])
        )
        return true
      }
    }
    return false
  }

  computeFormula(formulaContext: IFormulaContext, extraMetadata: IAttrFormulaExtraMetadata,
    casesToRecalculateDesc: ICase[] | "ALL_CASES" = "ALL_CASES") {
    const { formula, dataSet } = formulaContext
    const { attributeId } = extraMetadata

    let casesToRecalculate: ICase[] = []
    if (casesToRecalculateDesc === "ALL_CASES") {
      // When casesToRecalculate is not provided, recalculate all cases.
      casesToRecalculate = dataSet.getCasesForAttributes([attributeId])
    } else {
      casesToRecalculate = casesToRecalculateDesc
    }
    if (!casesToRecalculate || casesToRecalculate.length === 0) {
      return
    }

    debugLog(DEBUG_FORMULAS,
            `[attr formula] recalculate "${formula.canonical}" for ${casesToRecalculate.length} cases`)

    const collectionId = dataSet.getCollectionForAttribute(attributeId)?.id
    const collectionIndex = dataSet.getCollectionIndex(collectionId || "")

    const incorrectParentAttrId = getIncorrectParentAttrReference(formula.canonical, collectionIndex, dataSet)
    if (incorrectParentAttrId) {
      const attrName = dataSet.attrFromID(incorrectParentAttrId)?.name || ""
      return this.getErrorResults(dataSet, attributeId,
        formulaError("V3.formula.error.invalidParentAttrRef", [ attrName ]))
    }

    const incorrectChildAttrId = getIncorrectChildAttrReference(formula.canonical, collectionIndex, dataSet)
    if (incorrectChildAttrId) {
      const attrName = dataSet.attrFromID(incorrectChildAttrId)?.name || ""
      return this.getErrorResults(dataSet, attributeId,
        formulaError("DG.Formula.HierReferenceError.message", [ attrName ]))
    }

    const childMostAggregateCollectionIndex =
      getFormulaChildMostAggregateCollectionIndex(formula.canonical, dataSet) ?? collectionIndex
    const childMostCollectionCaseIds = dataSet.collections[childMostAggregateCollectionIndex].caseIds

    const formulaScope = new FormulaMathJsScope({
      localDataSet: dataSet,
      dataSets: this.api.getDatasets(),
      boundaryManager: this.api.getBoundaryManager(),
      globalValueManager: this.api.getGlobalValueManager(),
      formulaAttrId: attributeId,
      formulaCollectionIndex: collectionIndex,
      childMostAggregateCollectionIndex,
      caseIds: casesToRecalculate.map(c => c.__id__),
      childMostCollectionCaseIds,
      caseGroupId: this.getCaseGroupMap(formulaContext, extraMetadata),
      caseChildrenCount: this.getCaseChildrenCountMap(formulaContext, extraMetadata)
    })

    // Direction of self-references through prev()/next(). "reverse" (only next(self)) makes the
    // outer loop iterate last-to-first so the cache is filled before next() reads it - this is
    // the iterative form of V2's behavior and avoids stack growth proportional to remaining cases.
    // "mixed" (both prev(self) and next(self)) cannot be resolved in a single pass and is rejected.
    const direction = getSelfReferenceDirection(formula.canonical, attributeId)
    if (direction === "mixed") {
      return this.getErrorResults(dataSet, attributeId, formulaError("V3.formula.error.mixedSelfRef"))
    }

    let compiledFormula: EvalFunction
    try {
      compiledFormula = math.compile(formula.canonical)
    } catch (e: any) {
      return this.getErrorResults(dataSet, attributeId, formulaError(e.message))
    }
    // Give the scope access to the compiled formula so that self-referencing functions like
    // next(self) can recursively re-evaluate at a future case when the cache hasn't been filled yet.
    formulaScope.setCompiledFormula(compiledFormula)

    const n = casesToRecalculate.length
    const evalOrder: number[] = direction === "reverse"
      ? Array.from({ length: n }, (_, i) => n - 1 - i)
      : Array.from({ length: n }, (_, i) => i)
    const formulaValues: FValue[] = new Array(n)
    for (const idx of evalOrder) {
      formulaScope.setCasePointer(idx)
      let formulaValue: FValue
      try {
        formulaValue = compiledFormula.evaluate(formulaScope)
        // This is necessary for functions like `prev` and `next` that read their own attribute's
        // previously-computed values via the case-pointer-indexed previousResults cache.
        formulaScope.savePreviousResult(formulaValue)
      } catch (e: any) {
        formulaValue = formulaError(e.message)
      }
      formulaValues[idx] = formulaValue
    }
    return casesToRecalculate.map((c, idx) => ({
      __id__: c.__id__,
      // Coerce undefined to the empty-string sentinel (UNDEF_RESULT) so users never see an
      // `undefined` cell. Internally undefined is used as a "missing" signal that prev()/next()
      // can catch via `?? defaultValue`; at this boundary it should always become `""`.
      [attributeId]: formulaValues[idx] ?? UNDEF_RESULT
    }))
  }

  // The error message as the formula's value for every case. Returned by computeFormula, so that it is written
  // like any other result, only where it differs from the stored value, and reported as a change.
  getErrorResults(dataSet: IDataSet, attributeId: string, errorMsg: string) {
    return dataSet.getCasesForAttributes([attributeId]).map(c => ({ __id__: c.__id__, [attributeId]: errorMsg }))
  }

  // Error message is set as formula output, similarly as in CODAP V2.
  setFormulaError(formulaContext: IFormulaContext, extraMetadata: IAttrFormulaExtraMetadata, errorMsg: string) {
    const { dataSet } = formulaContext
    const { attributeId } = extraMetadata
    const allCases = dataSet.getCasesForAttributes([attributeId])
    dataSet.setComputedCaseValues(allCases.map(c => ({
      __id__: c.__id__,
      [attributeId]: errorMsg
    })), [attributeId])
  }

  getFormulaError(formulaContext: IFormulaContext, extraMetadata: IAttrFormulaExtraMetadata) {
    if (this.isDependencyCyclePresent(formulaContext, extraMetadata)) {
      return formulaError("V3.formula.error.cycle")
    }
  }

  // Simple DFS (depth first search) algorithm to detect dependency cycles.
  // Only reports a cycle if a path leads back to the starting formula itself.
  // Revisiting other already-visited nodes is a diamond dependency (DAG), not a cycle.
  isDependencyCyclePresent(formulaContext: IFormulaContext, extraMetadata: IAttrFormulaExtraMetadata) {
    const dataSets = this.api.getDatasets()

    const startFormulaId = formulaContext.formula.id
    const visitedFormulas: Record<string, boolean> = {}
    const stack: string[] = [startFormulaId]

    while (stack.length > 0) {
      const currentFormula = stack.pop() as string

      if (visitedFormulas[currentFormula]) {
        if (currentFormula === startFormulaId) return true // cycle back to this formula
        continue // already explored (diamond dependency or cycle not involving this formula)
      }
      visitedFormulas[currentFormula] = true

      const { formula, dataSet } = this.api.getFormulaContext(currentFormula)
      const { attributeId } = this.api.getFormulaExtraMetadata(currentFormula)
      const formulaDependencies = getFormulaDependencies(formula.canonical, attributeId)

      // Skip dependencies wrapped only in prev() (or any selfReferenceAllowed function) - prev()
      // breaks the row-level cycle by reading the previous case's value, so cross-attribute
      // references through prev() (e.g. attrA = prev(attrB), attrB = prev(attrA)) are not real cycles.
      const localDatasetAttributeDependencies: ILocalAttributeDependency[] = formulaDependencies
        .filter((d): d is ILocalAttributeDependency => d.type === "localAttribute" && !d.selfReferenceAllowed)
      for (const dependency of localDatasetAttributeDependencies) {
        const dependencyAttribute = dataSet.attrFromID(dependency.attrId)
        if (isValidFormulaAttr(dependencyAttribute)) {
          stack.push(dependencyAttribute.formula.id)
        }
      }

      const lookupDependencies: ILookupDependency[] =
        formulaDependencies.filter(d => d.type === "lookup")
      for (const dependency of lookupDependencies) {
        const externalDataSet = dataSets.get(dependency.dataSetId)
        const dependencyAttribute = externalDataSet?.attrFromID(dependency.attrId)
        if (isValidFormulaAttr(dependencyAttribute)) {
          stack.push(dependencyAttribute.formula.id)
        }
        if (dependency.otherAttrId) {
          const dependencyOtherAttribute = externalDataSet?.attrFromID(dependency.otherAttrId)
          if (isValidFormulaAttr(dependencyOtherAttribute)) {
            stack.push(dependencyOtherAttribute.formula.id)
          }
        }
      }
    }
    return false // no cycle detected
  }
}
