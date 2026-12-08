import { ICase } from "../data/data-set-types"
import {
  IGlobalValueDependency,
  ILocalAttributeDependency, ILookupDependency
} from "./formula-types"
import {
  getLocalAttrCasesToRecalculate, getLookupCasesToRecalculate, isAttrDefined,
  observeDateFormat, observeDateOrders, observeGlobalValues, observeLocalAttributes, observeLookupDependencies,
  observeSymbolNameChanges
} from "./formula-observers"
import { DataSet, IDataSet } from "../data/data-set"
import { GlobalValueManager } from "../global/global-value-manager"
import { GlobalValue } from "../global/global-value"
import { persistentState } from "../persistent-state"

describe("isAttrDefined", () => {
  const dataSetCase: ICase = { __id__: "1", attr1: 1, attr2: 2 }

  it("returns true if the attribute is defined in the data set case", () => {
    const attributeId = "attr1"
    const result = isAttrDefined(dataSetCase, attributeId)
    expect(result).toBe(true)
  })

  it("returns false if the attribute is not defined in the data set case", () => {
    const attributeId = "attr3"
    const result = isAttrDefined(dataSetCase, attributeId)
    expect(result).toBe(false)
  })

  it("returns false if the attribute ID is not provided", () => {
    const attributeId = undefined
    const result = isAttrDefined(dataSetCase, attributeId)
    expect(result).toBe(false)
  })
})

describe("getLocalAttrCasesToRecalculate", () => {
  const cases: ICase[] = [
    { __id__: "1", attr1: 0, attr2: 1 },
    { __id__: "2", attr1: 2, attr2: 3 },
    { __id__: "3", attr1: "" }, // empty string should be considered as value that needs to trigger recalculation
    { __id__: "4", attr2: 4 },
  ]

  it("returns 'ALL_CASES' if any case has an attribute that depends on an aggregate attribute", () => {
    const formulaDependencies: ILocalAttributeDependency[] = [
      { attrId: "attr1", type: "localAttribute", aggregate: false },
      { attrId: "attr2", type: "localAttribute", aggregate: true },
    ]
    const result = getLocalAttrCasesToRecalculate(cases, formulaDependencies)
    expect(result).toBe("ALL_CASES")
  })

  it("returns an array of cases that have an attribute that depends on a regular attribute", () => {
    const formulaDependencies: ILocalAttributeDependency[] = [
      { attrId: "attr1", type: "localAttribute", aggregate: false }
    ]
    const result = getLocalAttrCasesToRecalculate(cases, formulaDependencies)
    expect(result).toEqual([cases[0], cases[1], cases[2]])
  })

  it("returns an empty array if no case has an attribute that depends on a regular attribute", () => {
    const formulaDependencies: ILocalAttributeDependency[] = [
      { attrId: "attr3", type: "localAttribute", aggregate: false }
    ]
    const result = getLocalAttrCasesToRecalculate(cases, formulaDependencies)
    expect(result).toEqual([])
  })
})

describe("getLookupCasesToRecalculate", () => {
  const dependency: ILookupDependency = { type: "lookup", dataSetId: "ds1", attrId: "attr1", otherAttrId: "attr2" }

  it("returns 'ALL_CASES' if any case has the lookup attribute or the lookup key attribute", () => {
    expect(getLookupCasesToRecalculate([{ __id__: "1", attr1: 1 }], dependency)).toBe("ALL_CASES")
    expect(getLookupCasesToRecalculate([{ __id__: "1", attr2: "" }], dependency)).toBe("ALL_CASES")
  })

  it("returns an empty array if no case has the lookup attribute or the lookup key attribute", () => {
    expect(getLookupCasesToRecalculate([{ __id__: "1", attr3: 3 }], dependency)).toEqual([])
  })
})

describe("observeLocalAttributes", () => {
  describe("when there's no aggregate dependency", () => {
    const dataSet = DataSet.create({ id: "ds1" })

    const formulaDependenciesWithoutAggregate: ILocalAttributeDependency[] = [
      { type: "localAttribute", attrId: "attr1", aggregate: false },
      { type: "localAttribute", attrId: "attr2", aggregate: false },
    ]

    it("should call recalculateCallback with newly added cases", () => {
      const recalculateCallback = jest.fn()
      const dispose = observeLocalAttributes(formulaDependenciesWithoutAggregate, dataSet, recalculateCallback)
      const newCases = [{ __id__: "case1" }, { __id__: "case2" }]
      dataSet.addCases(newCases)
      // non-aggregate optimization has been removed for now
      expect(recalculateCallback).toHaveBeenCalledWith("ALL_CASES")

      const callCountBeforeDispose = recalculateCallback.mock.calls.length
      dispose()
      dataSet.addCases(newCases)
      expect(recalculateCallback).toHaveBeenCalledTimes(callCountBeforeDispose)
    })

    it("should call recalculateCallback with sorted cases", () => {
      const recalculateCallback = jest.fn()
      dataSet.addAttribute({ id: "attr1", name: "attr1" })
      const newCases = [{ __id__: "case1", attr1: 1 }, { __id__: "case2", attr2: 2 }]
      dataSet.addCases(newCases)
      // non-aggregate optimization has been removed for now
      const dispose = observeLocalAttributes(formulaDependenciesWithoutAggregate, dataSet, recalculateCallback)
      dataSet.sortByAttribute("attr1", "descending")
      expect(recalculateCallback).toHaveBeenCalledWith("ALL_CASES")
      dispose()
    })

    it("should call recalculateCallback with updated cases", () => {
      const recalculateCallback = jest.fn()
      const dispose = observeLocalAttributes(formulaDependenciesWithoutAggregate, dataSet, recalculateCallback)
      const caseUpdates = [{ __id__: "case1", attr1: 1 }, { __id__: "case2", attr321: 2 }]
      dataSet.setCaseValues(caseUpdates)
      expect(recalculateCallback).toHaveBeenCalledWith([caseUpdates[0]])
      dispose()
    })

    it("should NOT call recalculateCallback for setComputedCaseValues", () => {
      // Formula-to-formula cascading is handled by FormulaManager.recalculateDownstreamFormulas()
      // using the static dependency graph, not by observeLocalAttributes.
      const recalculateCallback = jest.fn()
      const dispose = observeLocalAttributes(formulaDependenciesWithoutAggregate, dataSet, recalculateCallback)
      const callCountBefore = recalculateCallback.mock.calls.length
      dataSet.setComputedCaseValues([{ __id__: "case1", attr1: 1 }], ["attr1"])
      expect(recalculateCallback).toHaveBeenCalledTimes(callCountBefore)
      dispose()
    })
  })

  describe("when there is aggregate dependency", () => {
    const dataSet = DataSet.create({ id: "ds1" })

    const formulaDependenciesWithAggregate: ILocalAttributeDependency[] = [
      { type: "localAttribute", attrId: "attr1", aggregate: false },
      { type: "localAttribute", attrId: "attr2", aggregate: false },
      { type: "localAttribute", attrId: "attr2", aggregate: true },
    ]

    it("should call recalculateCallback with ALL_CASES when new case is added", () => {
      const recalculateCallback = jest.fn()
      const disposer = observeLocalAttributes(formulaDependenciesWithAggregate, dataSet, recalculateCallback)
      const newCases = [{ __id__: "case1" }, { __id__: "case2" }]
      dataSet.addCases(newCases)
      expect(recalculateCallback).toHaveBeenCalledWith("ALL_CASES")
      disposer()
    })

    it("should call recalculateCallback with updated cases when no aggregate dependency attribute is updated", () => {
      const recalculateCallback = jest.fn()
      const disposer = observeLocalAttributes(formulaDependenciesWithAggregate, dataSet, recalculateCallback)
      const caseUpdates = [{ __id__: "case1", attr1: 1 }, { __id__: "case2", attr321: 2 }]
      dataSet.setCaseValues(caseUpdates)
      expect(recalculateCallback).toHaveBeenCalledWith([caseUpdates[0]])
      disposer()
    })

    it("should call recalculateCallback with ALL_CASES when aggregate dependency attribute is updated", () => {
      const recalculateCallback = jest.fn()
      const disposer = observeLocalAttributes(formulaDependenciesWithAggregate, dataSet, recalculateCallback)
      const caseUpdates = [{ __id__: "case1", attr1: 1 }, { __id__: "case2", attr2: 2 }]
      dataSet.setCaseValues(caseUpdates)
      expect(recalculateCallback).toHaveBeenCalledWith("ALL_CASES")
      disposer()
    })
  })
})

describe("observeLookupDependencies", () => {
  it("should call recalculateCallback with ALL_CASES when case is added, removed or updated", () => {
    const dataSet = DataSet.create({ id: "ds1" })
    const formulaDependencies: ILookupDependency[] = [
      { type: "lookup", dataSetId: "ds1", attrId: "attr1", otherAttrId: "attr2" },
    ]
    const recalculateCallback = jest.fn()
    const dispose = observeLookupDependencies(formulaDependencies, new Map([["ds1", dataSet]]), recalculateCallback)
    const newCases = [{ __id__: "case1" }, { __id__: "case2" }]
    dataSet.addCases(newCases)
    expect(recalculateCallback).toHaveBeenNthCalledWith(1, "ALL_CASES")

    dataSet.removeCases(["case1"])
    expect(recalculateCallback).toHaveBeenNthCalledWith(2, "ALL_CASES")

    dataSet.setCaseValues([{ __id__: "case2", attr1: 1 }])
    expect(recalculateCallback).toHaveBeenNthCalledWith(3, "ALL_CASES")

    // setComputedCaseValues should NOT trigger lookup recalculation —
    // formula-to-formula cascading is handled by FormulaManager.recalculateDownstreamFormulas()
    dataSet.setComputedCaseValues([{ __id__: "case2", attr1: 2 }], ["attr1"])
    expect(recalculateCallback).toHaveBeenCalledTimes(3)

    dispose()
    dataSet.addCases(newCases)
    expect(recalculateCallback).toHaveBeenCalledTimes(3)
  })

  it("should call recalculateCallback with ALL_CASES when the shown items or their order change", () => {
    // lookupByIndex and lookupByKey read the shown items in order, so their results change with them
    const dataSet = DataSet.create({ id: "ds1" })
    dataSet.addAttribute({ id: "attr1", name: "a1" })
    dataSet.addAttribute({ id: "attr2", name: "a2" })
    dataSet.addCases([{ __id__: "case1" }, { __id__: "case2" }])
    const formulaDependencies: ILookupDependency[] = [{ type: "lookup", dataSetId: "ds1", attrId: "attr1" }]
    const recalculateCallback = jest.fn()
    const dispose = observeLookupDependencies(formulaDependencies, new Map([["ds1", dataSet]]), recalculateCallback)

    dataSet.hideCasesOrItems(["case1"])
    expect(recalculateCallback).toHaveBeenCalledTimes(1)
    dataSet.showHiddenCasesAndItems(["case1"])
    expect(recalculateCallback).toHaveBeenCalledTimes(2)
    dataSet.moveItems(["case2"], { before: "case1" })
    expect(recalculateCallback).toHaveBeenCalledTimes(3)
    dataSet.updateFilterFormulaResults([{ itemId: "case1", result: false }], {})
    expect(recalculateCallback).toHaveBeenCalledTimes(4)
    expect(recalculateCallback.mock.calls).toEqual(Array(4).fill(["ALL_CASES"]))
    // a value change in an attribute the formula doesn't read
    dataSet.setCaseValues([{ __id__: "case2", attr2: 1 }])
    expect(recalculateCallback).toHaveBeenCalledTimes(4)
    dispose()
  })

  it("should observe the items of each data set once, and not the formula's own data set", () => {
    const ds1 = DataSet.create({ id: "ds1" })
    const ds2 = DataSet.create({ id: "ds2" })
    const dataSets = new Map([["ds1", ds1], ["ds2", ds2]])
    const formulaDependencies: ILookupDependency[] = [
      { type: "lookup", dataSetId: "ds1", attrId: "attr1" },
      { type: "lookup", dataSetId: "ds1", attrId: "attr2" },
      { type: "lookup", dataSetId: "ds2", attrId: "attr1" }
    ]
    const recalculateCallback = jest.fn()
    // ds2 is the formula's own data set, which observeLocalAttributes observes
    const dispose = observeLookupDependencies(formulaDependencies, dataSets, recalculateCallback, "ds2")

    ds1.addCases([{ __id__: "case1" }])
    expect(recalculateCallback).toHaveBeenCalledTimes(1)
    ds2.addCases([{ __id__: "case2" }])
    expect(recalculateCallback).toHaveBeenCalledTimes(1)
    dispose()
  })
})

describe("observeGlobalValues", () => {
  it("should call recalculateCallback with ALL_CASES when global value is updated", () => {
    const globalValueManager = GlobalValueManager.create()
    const globalValue = GlobalValue.create({ name: "global1", _value: 0 })
    globalValueManager.addValue(globalValue)
    const formulaDependencies: IGlobalValueDependency[] = [{ type: "globalValue", globalId: globalValue.id }]
    const recalculateCallback = jest.fn()
    const dispose = observeGlobalValues(formulaDependencies, globalValueManager, recalculateCallback)
    globalValueManager.getValueByName("global1")?.setValue(1)
    expect(recalculateCallback).toHaveBeenCalledWith("ALL_CASES")

    dispose()
    globalValueManager.getValueByName("global1")?.setValue(2)
    expect(recalculateCallback).toHaveBeenCalledTimes(1)
  })
})

describe("observeSymbolNameChanges", () => {
  it("should call nameUpdateCallback when symbol name is changed", () => {
    const dataSet = DataSet.create({ id: "ds1" })
    dataSet.addAttribute({ id: "attr1", name: "attr1" })
    const globalValueManager = GlobalValueManager.create()
    const globalValue = GlobalValue.create({ name: "global1", _value: 0 })
    globalValueManager.addValue(globalValue)
    const nameUpdateCallback = jest.fn()
    const dispose = observeSymbolNameChanges(new Map([["ds1", dataSet]]), globalValueManager, nameUpdateCallback)
    dataSet.setAttributeName("attr1", "newName")
    expect(nameUpdateCallback).toHaveBeenCalledTimes(1)
    globalValueManager.getValueByName("global1")?.setName("newName")
    expect(nameUpdateCallback).toHaveBeenCalledTimes(2)

    dispose()
    dataSet.attrFromID("attr1")?.setName("newName2")
    expect(nameUpdateCallback).toHaveBeenCalledTimes(2)
  })

  it("should call nameUpdateCallback when a new symbol becomes available", () => {
    const dataSet = DataSet.create({ id: "ds1" })
    const globalValueManager = GlobalValueManager.create()
    const nameUpdateCallback = jest.fn()
    const dispose = observeSymbolNameChanges(new Map([["ds1", dataSet]]), globalValueManager, nameUpdateCallback)
    globalValueManager.addValue(GlobalValue.create({ name: "global2", _value: 0 }))
    expect(nameUpdateCallback).toHaveBeenCalledTimes(1)

    dataSet.addAttribute({ id: "attr1_id", name: "attr1" })
    expect(nameUpdateCallback).toHaveBeenCalledTimes(2)

    dispose()
    globalValueManager.addValue(GlobalValue.create({ name: "global3", _value: 0 }))
    expect(nameUpdateCallback).toHaveBeenCalledTimes(2)
  })

  it("should call nameUpdateCallback when a symbol becomes unavailable", () => {
    const dataSet = DataSet.create({ id: "ds1" })
    const globalValueManager = GlobalValueManager.create()
    const globalValue = GlobalValue.create({ name: "global2", _value: 0 })
    globalValueManager.addValue(globalValue)
    dataSet.addAttribute({ id: "attr1_id", name: "attr1" })
    dataSet.addAttribute({ id: "attr2_id", name: "attr2" })
    const nameUpdateCallback = jest.fn()
    const dispose = observeSymbolNameChanges(new Map([["ds1", dataSet]]), globalValueManager, nameUpdateCallback)
    globalValueManager.removeValue(globalValue)
    expect(nameUpdateCallback).toHaveBeenCalledTimes(1)

    dataSet.removeAttribute("attr1_id")
    expect(nameUpdateCallback).toHaveBeenCalledTimes(2)

    dispose()
    dataSet.removeAttribute("attr2_id")
    expect(nameUpdateCallback).toHaveBeenCalledTimes(2)

  })
})

describe("observeDateOrders", () => {
  const makeDataSet = (id: string, values: string[]) => {
    const dataSet = DataSet.create({ id })
    dataSet.addAttribute({ id: "date", name: "date", userType: "date" })
    dataSet.addCases(values.map((v, i) => ({ __id__: `${id}${i}`, date: v })))
    return dataSet
  }

  it("recalculates all cases when typing a day-first value flips the order of a local attribute", () => {
    const dataSet = makeDataSet("ds1", ["3/4/2026", "3/5/2026", "6/7/2026"])
    const callback = jest.fn()
    const dispose = observeDateOrders([{ type: "localAttribute", attrId: "date" }], new Map(), dataSet, callback)
    dataSet.setCaseValues([{ __id__: "ds10", date: "4/5/2026" }])
    expect(callback).not.toHaveBeenCalled()
    dataSet.setCaseValues([{ __id__: "ds12", date: "14/3/2026" }])
    expect(callback).toHaveBeenCalledTimes(1)
    expect(callback).toHaveBeenCalledWith("ALL_CASES")
    dispose()
    dataSet.setCaseValues([{ __id__: "ds12", date: "3/3/2026" }, { __id__: "ds11", date: "25/12/2026" }])
    dataSet.setCaseValues([{ __id__: "ds11", date: "3/4/2026" }])
    expect(callback).toHaveBeenCalledTimes(1)
  })

  it("recalculates when the assumed order of a lookup attribute changes", () => {
    const local = makeDataSet("local", ["1/2/2026"])
    const other = makeDataSet("other", ["3/4/2026"])
    const callback = jest.fn()
    const dispose = observeDateOrders(
      [{ type: "lookup", dataSetId: "other", attrId: "date" }], new Map([["other", other]]), local, callback)
    other.getAttribute("date")!.setAssumedDateOrder("dmy")
    expect(callback).toHaveBeenCalledWith("ALL_CASES")
    dispose()
  })

  it("ignores attributes that are not dates", () => {
    const dataSet = DataSet.create({ id: "ds" })
    dataSet.addAttribute({ id: "text", name: "text", userType: "categorical" })
    dataSet.addCases([{ __id__: "c0", text: "hello" }])
    const callback = jest.fn()
    const dispose = observeDateOrders([{ type: "localAttribute", attrId: "text" }], new Map(), dataSet, callback)
    dataSet.setCaseValues([{ __id__: "c0", text: "14/3/2026" }])
    expect(callback).not.toHaveBeenCalled()
    dispose()
  })
})

describe("observeDateFormat", () => {
  beforeEach(() => jest.useFakeTimers())
  afterEach(() => {
    jest.useRealTimers()
    persistentState.setDateFormat("auto")
  })

  it("recalculates all cases of a formula that formats dates after the numeric date format changes", () => {
    persistentState.setDateFormat("MM/DD/YYYY")
    const applyModelChange = jest.fn((change: () => void) => change())
    const dataSet = { applyModelChange } as unknown as IDataSet
    const callback = jest.fn()
    const dispose = observeDateFormat(dataSet, () => true, callback)
    persistentState.setDateFormat("DD/MM/YYYY")
    expect(callback).not.toHaveBeenCalled()
    jest.runAllTimers()
    expect(callback).toHaveBeenCalledTimes(1)
    expect(callback).toHaveBeenCalledWith("ALL_CASES")
    expect(applyModelChange).toHaveBeenCalledWith(expect.any(Function), { noDirty: true })
    dispose()
    persistentState.setDateFormat("YYYY-MM-DD")
    jest.runAllTimers()
    expect(callback).toHaveBeenCalledTimes(1)
  })

  it("leaves formulas that don't format dates alone", () => {
    persistentState.setDateFormat("MM/DD/YYYY")
    const applyModelChange = jest.fn((change: () => void) => change())
    const dataSet = { applyModelChange } as unknown as IDataSet
    const callback = jest.fn()
    const dispose = observeDateFormat(dataSet, () => false, callback)
    persistentState.setDateFormat("DD/MM/YYYY")
    jest.runAllTimers()
    expect(callback).not.toHaveBeenCalled()
    expect(applyModelChange).not.toHaveBeenCalled()
    dispose()
  })
})
