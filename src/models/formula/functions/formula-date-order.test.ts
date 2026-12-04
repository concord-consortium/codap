import { evaluate as evaluateFormula, evaluateForAllCases } from "../test-utils/formula-test-utils"

let mockDisplayOrder: "mdy" | "dmy" = "mdy"
jest.mock("../../../utilities/date-order", () => ({
  ...jest.requireActual("../../../utilities/date-order"),
  getDisplayDateOrder: () => mockDisplayOrder
}))

// "Mammal" holds day-first dates, "Order" holds dates with no day-first evidence
const amendContext = (data: any) => {
  const dmy = data.attrFromName("Mammal")
  dmy.setUserType("date")
  dmy.setValues([0, 1], ["14/03/2026", "3/4/2026"])
  const legacy = data.attrFromName("Order")
  legacy.setUserType("date")
  legacy.setValues([0], ["3/4/2026"])
  return {}
}
const evaluate = (formula: string, count = 2) =>
  evaluateForAllCases(formula, { amendContext }).slice(0, count)

describe("formulas and date attributes", () => {
  beforeEach(() => { mockDisplayOrder = "mdy" })

  it("read date attribute values in the attribute's own order", () => {
    expect(evaluate("month(Mammal)")).toEqual([3, 4])
  })

  it("compare date attribute values against ISO literals", () => {
    expect(evaluate("Mammal < \"2026-04-01\"")).toEqual([true, false])
  })

  it("give string functions the ISO form", () => {
    expect(evaluate("subString(Mammal, 1, 4)")).toEqual(["2026", "2026"])
  })

  it("leave an attribute without day-first evidence reading month first", () => {
    mockDisplayOrder = "dmy"
    expect(evaluate("month(Order)", 1)).toEqual([3])
  })

  it("read date literals in the displayed order", () => {
    mockDisplayOrder = "dmy"
    expect(evaluate("month(\"3/4/2026\")", 1)).toEqual([4])
    mockDisplayOrder = "mdy"
    expect(evaluate("month(\"3/4/2026\")", 1)).toEqual([3])
  })

  describe("lookups in another data set", () => {
    // Cats "PadColor" holds day-first dates
    const prepareEnv = (env: any) => {
      const padColor = env.dataSetsByName.Cats.attrFromName("PadColor")
      padColor.setUserType("date")
      padColor.setValues([0, 1], ["14/03/2026", "3/4/2026"])
    }
    const name0 = () => evaluateFormula("lookupByIndex('Cats', 'Name', 1)")

    it("lookupByIndex reads the attribute's own date order", () => {
      expect(evaluateFormula("month(lookupByIndex('Cats', 'PadColor', 2))", undefined, undefined, prepareEnv))
        .toBe(4)
    })

    it("lookupByKey matches ISO keys against date attribute values", () => {
      expect(evaluateFormula("lookupByKey('Cats', 'Name', 'PadColor', '2026-03-14')", undefined, undefined,
        prepareEnv)).toBe(name0())
    })

    it("lookupByKey returns date attribute values in ISO form", () => {
      expect(evaluateFormula("lookupByKey('Cats', 'PadColor', 'Name', lookupByIndex('Cats', 'Name', 2))",
        undefined, undefined, prepareEnv)).toMatch(/^2026-04-03/)
    })
  })
})
