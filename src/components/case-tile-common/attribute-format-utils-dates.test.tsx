// Unlike attribute-format-utils.test.tsx, these tests use the real date parsing and formatting rather than mocks.
import { Attribute } from "../../models/data/attribute"
import { persistentState } from "../../models/persistent-state"
import { formatDate } from "../../utilities/date-utils"
import { renderAttributeValue } from "./attribute-format-utils"

describe("renderAttributeValue dates", () => {
  it("reads values in a day-first attribute's order", () => {
    const attr = Attribute.create({ name: "d", values: ["3/4/2026", "5/6/2026"], assumedDateOrder: "dmy" })
    expect(attr.type).toBe("date")
    const { value } = renderAttributeValue("3/4/2026", NaN, attr)
    expect(value).toBe(formatDate(new Date(2026, 3, 3), attr.datePrecision))
    expect(value).not.toBe(formatDate(new Date(2026, 2, 4), attr.datePrecision))
  })

  it("keeps a column with a value that doesn't fit the column's order a date column and quotes that value", () => {
    const attr = Attribute.create({ name: "d", values: ["3/14/2026", "3/15/2026", "13/1/2026"] })
    expect(attr.type).toBe("date")
    expect(attr.dateOrder).toBe("mdy")
    expect(renderAttributeValue("3/14/2026", NaN, attr).value)
      .toBe(formatDate(new Date(2026, 2, 14), attr.datePrecision))
    expect(renderAttributeValue("13/1/2026", NaN, attr).value).toBe('"13/1/2026"')
  })
})

describe("renderAttributeValue date formats", () => {
  afterEach(() => {
    persistentState.setDateFormat("auto")
  })

  it("follows the global numeric format", () => {
    const attr = Attribute.create({ name: "d", values: ["3/4/2026"] })
    persistentState.setDateFormat("MM/DD/YYYY")
    expect(renderAttributeValue("3/4/2026", NaN, attr).value).toBe("03/04/2026")
    persistentState.setDateFormat("DD.MM.YYYY")
    expect(renderAttributeValue("3/4/2026", NaN, attr).value).toBe("04.03.2026")
  })

  it("displays an attribute in its date style", () => {
    const attr = Attribute.create({ name: "d", values: ["3/4/2026"] })
    attr.setDateStyle("iso")
    expect(renderAttributeValue("3/4/2026", NaN, attr).value).toBe("2026-03-04")
    attr.setDateStyle("medium")
    expect(renderAttributeValue("3/4/2026", NaN, attr).value).toBe("Mar 4, 2026")
  })
})
