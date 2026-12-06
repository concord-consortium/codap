import { IDataSet } from "../data/data-set"
import { createDataSet } from "../data/data-set-conversion"
import { GlobalValue } from "../global/global-value"
import { GlobalValueManager } from "../global/global-value-manager"
import { AttributeFormulaAdapter } from "./attribute-formula-adapter"
import { FormulaManager } from "./formula-manager"

const setup = () => {
  const formulaManager = new FormulaManager()
  const handler = jest.fn<void, [IDataSet]>()
  formulaManager.setDependentCasesHandler(handler)

  const globalValueManager = GlobalValueManager.create()
  const mu = GlobalValue.create({ name: "mu", _value: 1 })
  globalValueManager.addValue(mu)
  formulaManager.addGlobalValueManager(globalValueManager)

  const dataSetA = createDataSet({
    name: "A",
    attributes: [
      { name: "x" },
      { name: "scaled", formula: { display: "mu * 2" } },
      { name: "rounded", formula: { display: "round(mu)" } },
      { name: "double", formula: { display: "x * 2" } }
    ]
  }, { formulaManager })
  dataSetA.addCases([{ __id__: "a1", [dataSetA.attrFromName("x")!.id]: 1 }])

  const dataSetB = createDataSet({
    name: "B",
    attributes: [{ name: "w", formula: { display: `lookupByIndex("A", "x", 1)` } }]
  }, { formulaManager })
  dataSetB.addCases([{ __id__: "b1" }])

  formulaManager.addDataSet(dataSetA)
  formulaManager.addDataSet(dataSetB)
  formulaManager.addAdapters([new AttributeFormulaAdapter(formulaManager.getAdapterApi())])

  const notifiedNames = () => handler.mock.calls.map(([dataSet]) => dataSet.name)
  return { formulaManager, handler, mu, dataSetA, dataSetB, notifiedNames }
}

describe("dependentCases notices from formula recalculation", () => {
  beforeEach(() => {
    jest.useFakeTimers()
  })

  afterEach(() => {
    jest.useRealTimers()
  })

  it("sends nothing when formulas are registered and first calculated", () => {
    const { handler } = setup()
    jest.runAllTimers()
    expect(handler).not.toHaveBeenCalled()
  })

  it("notifies the data set whose formula values a global value change altered", () => {
    const { mu, dataSetA, notifiedNames } = setup()
    mu.setValue(3)
    expect(dataSetA.getNumeric("a1", dataSetA.attrFromName("scaled")!.id)).toBe(6)
    // the notice waits for the flush
    expect(notifiedNames()).toEqual([])
    jest.runAllTimers()
    expect(notifiedNames()).toEqual(["A"])
  })

  it("sends one notice per data set for several changes before the flush", () => {
    const { mu, notifiedNames } = setup()
    mu.setValue(2)
    mu.setValue(3)
    mu.setValue(4)
    jest.runAllTimers()
    expect(notifiedNames()).toEqual(["A"])
  })

  it("sends nothing when the recalculation leaves every value unchanged", () => {
    const { mu, dataSetA, notifiedNames } = setup()
    // only `rounded` depends on mu after this, and round(1.2) is still 1
    dataSetA.attrFromName("scaled")!.setDisplayExpression("")
    jest.runAllTimers()
    mu.setValue(1.2)
    jest.runAllTimers()
    expect(notifiedNames()).toEqual([])
  })

  it("sends nothing when a boolean result is unchanged", () => {
    const formulaManager = new FormulaManager()
    const handler = jest.fn<void, [IDataSet]>()
    formulaManager.setDependentCasesHandler(handler)
    const globalValueManager = GlobalValueManager.create()
    const mu = GlobalValue.create({ name: "mu", _value: 1 })
    globalValueManager.addValue(mu)
    formulaManager.addGlobalValueManager(globalValueManager)
    const dataSet = createDataSet({
      name: "C", attributes: [{ name: "positive", formula: { display: "mu > 0" } }]
    }, { formulaManager })
    dataSet.addCases([{ __id__: "c1" }])
    formulaManager.addDataSet(dataSet)
    formulaManager.addAdapters([new AttributeFormulaAdapter(formulaManager.getAdapterApi())])
    expect(dataSet.getStrValue("c1", dataSet.attrFromName("positive")!.id)).toBe("true")

    mu.setValue(2)
    jest.runAllTimers()
    expect(handler).not.toHaveBeenCalled()

    mu.setValue(-1)
    jest.runAllTimers()
    expect(handler).toHaveBeenCalledTimes(1)
  })

  it("notifies when a hierarchy change turns a formula's values into an error", () => {
    const formulaManager = new FormulaManager()
    const handler = jest.fn<void, [IDataSet]>()
    formulaManager.setDependentCasesHandler(handler)
    const dataSet = createDataSet({
      name: "D", attributes: [{ name: "x" }, { name: "y", formula: { display: "x" } }]
    }, { formulaManager })
    const xId = dataSet.attrFromName("x")!.id
    const yId = dataSet.attrFromName("y")!.id
    dataSet.addCases([{ __id__: "d1", [xId]: 1 }, { __id__: "d2", [xId]: 2 }])
    formulaManager.addDataSet(dataSet)
    formulaManager.addAdapters([new AttributeFormulaAdapter(formulaManager.getAdapterApi())])
    jest.runAllTimers()
    expect(handler).not.toHaveBeenCalled()

    // y now sits in a parent collection above x, so its reference to x is an error
    dataSet.moveAttributeToNewCollection(yId)
    dataSet.validateCases()
    jest.runAllTimers()
    const parentCaseId = dataSet.collections[0].caseIds[0]
    expect(dataSet.getStrValue(parentCaseId, yId)).toMatch(/x/)
    expect(handler).toHaveBeenCalledTimes(1)
  })

  it("sends nothing when a hierarchy change forces a write that changes no values", () => {
    const formulaManager = new FormulaManager()
    const handler = jest.fn<void, [IDataSet]>()
    formulaManager.setDependentCasesHandler(handler)
    const dataSet = createDataSet({
      name: "E", attributes: [{ name: "g" }, { name: "two", formula: { display: "2" } }]
    }, { formulaManager })
    const gId = dataSet.attrFromName("g")!.id
    const twoId = dataSet.attrFromName("two")!.id
    dataSet.addCases([{ __id__: "e1", [gId]: "a" }, { __id__: "e2", [gId]: "b" }])
    const adapter = new AttributeFormulaAdapter(formulaManager.getAdapterApi())
    formulaManager.addDataSet(dataSet)
    formulaManager.addAdapters([adapter])
    // moving the formula's own attribute clears its values, so that move does report a change
    dataSet.moveAttributeToNewCollection(twoId)
    dataSet.validateCases()
    jest.runAllTimers()
    handler.mockClear()

    // moving g into the formula's collection gives it new cases, which forces a write of unchanged values
    const spy = jest.spyOn(adapter, "recalculateFormula")
    dataSet.moveAttribute(gId, { collection: dataSet.getCollectionForAttribute(twoId)!.id })
    dataSet.validateCases()
    jest.runAllTimers()
    expect(spy.mock.calls.some(([, , , options]) => options?.forceWrite)).toBe(true)
    expect(dataSet.getStrValue("e1", twoId)).toBe("2")
    expect(handler).not.toHaveBeenCalled()
    spy.mockRestore()
  })

  it("notifies when a case edit changes the values of formulas that depend on it", () => {
    const { dataSetA, notifiedNames } = setup()
    const xId = dataSetA.attrFromName("x")!.id
    dataSetA.setCaseValues([{ __id__: "a1", [xId]: 5 }])
    expect(dataSetA.getNumeric("a1", dataSetA.attrFromName("double")!.id)).toBe(10)
    jest.runAllTimers()
    expect(notifiedNames()).toEqual(expect.arrayContaining(["A", "B"]))
    expect(notifiedNames()).toHaveLength(2)
  })

  it("notifies a data set whose lookup into another data set changed its values", () => {
    const { dataSetA, dataSetB, notifiedNames } = setup()
    // `double` is removed so that only B's lookup depends on x
    dataSetA.attrFromName("double")!.setDisplayExpression("")
    jest.runAllTimers()
    const xId = dataSetA.attrFromName("x")!.id
    dataSetA.setCaseValues([{ __id__: "a1", [xId]: 7 }])
    expect(dataSetB.getNumeric("b1", dataSetB.attrFromName("w")!.id)).toBe(7)
    jest.runAllTimers()
    expect(notifiedNames()).toEqual(["B"])
  })

  it("sends nothing for a formula edit, which sends its own notices", () => {
    const { dataSetA, notifiedNames } = setup()
    dataSetA.attrFromName("scaled")!.setDisplayExpression("mu * 3")
    jest.runAllTimers()
    expect(notifiedNames()).toEqual([])
  })

  it("sends nothing for rerandomize, whose callers send their own notice", () => {
    const { dataSetA, notifiedNames } = setup()
    const random = dataSetA.addAttribute({ name: "r", formula: { display: "random()" } })
    jest.runAllTimers()
    random.formula!.rerandomize()
    jest.runAllTimers()
    expect(notifiedNames()).toEqual([])
  })

  it("drops the notice of a data set removed before the flush", () => {
    const { formulaManager, mu, dataSetA, notifiedNames } = setup()
    mu.setValue(3)
    formulaManager.removeDataSet(dataSetA.id)
    jest.runAllTimers()
    // B's lookup into A may change when A goes away, but A itself is no longer there to report
    expect(notifiedNames()).not.toContain("A")
  })
})
