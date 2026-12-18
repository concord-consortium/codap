import { toCanonical } from "../data/data-set"
import { AttributeFormulaAdapter } from "../formula/attribute-formula-adapter"
import { GlobalValue } from "../global/global-value"
import { GlobalValueManager } from "../global/global-value-manager"
import { createCodapDocument } from "./create-codap-document"

import "../shared/data-set-metadata-registration"
import "../shared/shared-data-set-registration"

AttributeFormulaAdapter.register()

describe("dependentCases notices sent to plugins", () => {
  beforeEach(() => {
    jest.useFakeTimers()
  })

  afterEach(() => {
    jest.useRealTimers()
  })

  it("sends a dependentCases notice when a slider changes the values of a formula that uses it", () => {
    const doc = createCodapDocument()
    const globalValueManager = doc.content!.getFirstSharedModelByType(GlobalValueManager)!
    const mu = GlobalValue.create({ name: "mu", _value: 1 })
    globalValueManager.addValue(mu)

    const { sharedDataSet } = doc.content!.createDataSet()
    const { dataSet } = sharedDataSet
    dataSet.setName("Sample")
    dataSet.addAttribute({ name: "X", formula: { display: "mu * 2" } })
    dataSet.addCases(toCanonical(dataSet, [{}, {}]))
    // the formula adapters are added on a timer, and the formulas are calculated when they are
    jest.runAllTimers()
    const xId = dataSet.attrFromName("X")!.id
    expect(dataSet.getNumeric(dataSet.items[0].__id__, xId)).toBe(2)

    const broadcast = jest.spyOn(doc.content!, "broadcastMessage")
    mu.setValue(3)
    jest.runAllTimers()
    expect(dataSet.getNumeric(dataSet.items[0].__id__, xId)).toBe(6)

    const notices = broadcast.mock.calls.map(([message]) => message)
      .filter(message => message.resource.startsWith("dataContextChangeNotice"))
    expect(notices).toEqual([{
      action: "notify",
      resource: "dataContextChangeNotice[Sample]",
      values: [{ operation: "dependentCases", result: { success: true } }]
    }])
  })
})
