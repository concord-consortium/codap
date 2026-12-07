import { IAttributeSnapshot } from "../data/attribute"
import { IDataSet, toCanonical } from "../data/data-set"
import { createDataSet } from "../data/data-set-conversion"
import { ICaseCreation } from "../data/data-set-types"
import { GlobalValue } from "../global/global-value"
import { GlobalValueManager } from "../global/global-value-manager"
import { AttributeFormulaAdapter } from "./attribute-formula-adapter"
import { FormulaManager } from "./formula-manager"

interface ISetupOptions {
  // data set A's attributes and cases (case values keyed by attribute name)
  attributes?: IAttributeSnapshot[]
  cases?: ICaseCreation[]
}
const setup = (options?: ISetupOptions) => {
  const {
    attributes = [
      { name: "x" },
      { name: "scaled", formula: { display: "mu * 2" } },
      { name: "rounded", formula: { display: "round(mu)" } },
      { name: "double", formula: { display: "x * 2" } }
    ],
    cases = [{ __id__: "a1", x: 1 }]
  } = options ?? {}
  const formulaManager = new FormulaManager()
  const handler = jest.fn<void, [IDataSet]>()
  formulaManager.setDependentCasesHandler(handler)

  const globalValueManager = GlobalValueManager.create()
  const mu = GlobalValue.create({ name: "mu", _value: 1 })
  globalValueManager.addValue(mu)
  formulaManager.addGlobalValueManager(globalValueManager)

  const dataSetA = createDataSet({ name: "A", attributes }, { formulaManager })
  dataSetA.addCases(toCanonical(dataSetA, cases))

  const dataSetB = createDataSet({
    name: "B",
    attributes: [{ name: "w", formula: { display: `lookupByIndex("A", "x", 1)` } }]
  }, { formulaManager })
  dataSetB.addCases([{ __id__: "b1" }])

  formulaManager.addDataSet(dataSetA)
  formulaManager.addDataSet(dataSetB)
  const adapter = new AttributeFormulaAdapter(formulaManager.getAdapterApi())
  formulaManager.addAdapters([adapter])

  const notifiedNames = () => handler.mock.calls.map(([dataSet]) => dataSet.name)
  return { formulaManager, adapter, handler, mu, dataSetA, dataSetB, notifiedNames }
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
    const { mu, dataSetA, notifiedNames } = setup({
      attributes: [{ name: "positive", formula: { display: "mu > 0" } }],
      cases: [{ __id__: "a1" }]
    })
    expect(dataSetA.getStrValue("a1", dataSetA.attrFromName("positive")!.id)).toBe("true")

    mu.setValue(2)
    jest.runAllTimers()
    expect(notifiedNames()).toEqual([])

    mu.setValue(-1)
    jest.runAllTimers()
    expect(notifiedNames()).toEqual(["A"])
  })

  it("notifies when a hierarchy change turns a formula's values into an error", () => {
    const { dataSetA, notifiedNames } = setup({
      attributes: [{ name: "x" }, { name: "y", formula: { display: "x" } }],
      cases: [{ __id__: "a1", x: 1 }, { __id__: "a2", x: 2 }]
    })
    const yId = dataSetA.attrFromName("y")!.id
    jest.runAllTimers()
    expect(notifiedNames()).toEqual([])

    // move y to a parent collection above x, so its reference to x is an error
    dataSetA.moveAttributeToNewCollection(yId)
    dataSetA.validateCases()
    jest.runAllTimers()
    const parentCaseId = dataSetA.collections[0].caseIds[0]
    expect(dataSetA.getStrValue(parentCaseId, yId)).toMatch(/x/)
    expect(notifiedNames()).toEqual(["A"])
  })

  it("sends nothing when a hierarchy change forces a write that changes no values", () => {
    const { adapter, dataSetA, handler, notifiedNames } = setup({
      attributes: [{ name: "g" }, { name: "two", formula: { display: "2" } }],
      cases: [{ __id__: "a1", g: "a" }, { __id__: "a2", g: "b" }]
    })
    const gId = dataSetA.attrFromName("g")!.id
    const twoId = dataSetA.attrFromName("two")!.id
    // moving the formula's own attribute clears its values, so that move does report a change
    dataSetA.moveAttributeToNewCollection(twoId)
    dataSetA.validateCases()
    jest.runAllTimers()
    handler.mockClear()

    // moving g into the formula's collection gives it new cases, which forces a write of unchanged values
    const spy = jest.spyOn(adapter, "recalculateFormula")
    dataSetA.moveAttribute(gId, { collection: dataSetA.getCollectionForAttribute(twoId)!.id })
    dataSetA.validateCases()
    jest.runAllTimers()
    expect(spy.mock.calls.some(([, , , options]) => options?.forceWrite)).toBe(true)
    expect(dataSetA.getStrValue("a1", twoId)).toBe("2")
    expect(notifiedNames()).toEqual([])
    spy.mockRestore()
  })

  it("fills a parent formula's value for a child added to an existing parent, and notifies", () => {
    const { dataSetA, notifiedNames } = setup({
      attributes: [{ name: "g" }, { name: "positive", formula: { display: "mu > 0" } }, { name: "c" }],
      cases: [{ __id__: "a1", g: "a", c: 1 }]
    })
    const positiveId = dataSetA.attrFromName("positive")!.id
    dataSetA.moveAttributeToNewCollection(dataSetA.attrFromName("g")!.id)
    dataSetA.moveAttribute(positiveId, { collection: dataSetA.collections[0].id })
    dataSetA.validateCases()
    jest.runAllTimers()
    expect(dataSetA.getStrValue("a1", positiveId)).toBe("true")
    const notifiedBefore = notifiedNames().length

    // as inserting a case in the table does, the new item gets the parent's non-formula values
    dataSetA.addCases(toCanonical(dataSetA, [{ __id__: "a2", g: "a", c: 2 }]), { after: "a1" })
    dataSetA.validateCases()
    jest.runAllTimers()
    expect(dataSetA.getStrValue("a2", positiveId)).toBe("true")
    expect(notifiedNames().slice(notifiedBefore)).toEqual(["A"])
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
