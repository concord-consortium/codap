/* eslint-disable testing-library/render-result-naming-convention */
// The renderAttributeValue function is not a React Testing Library render function,
// but ESLint incorrectly flags variables named "result" that store its return value.
import {
  getNumFormatter, getNumFormatterForAttribute, renderAttributeValue, findLongestContentWidth
} from "./attribute-format-utils"
import { IAttribute } from "../../models/data/attribute"
import { persistentState } from "../../models/persistent-state"
import { parseDate } from "../../utilities/date-parser"
import { kDefaultRowHeight } from "../case-table/case-table-types"

// Mock dependencies
jest.mock("../../hooks/use-measure-text", () => ({
  measureText: jest.fn((text: string) => text.length * 8) // Simple mock: 8 pixels per character
}))

jest.mock("../../models/boundaries/boundary-types", () => ({
  getBoundaryValueFromString: jest.fn((str: string) => {
    if (str === "mock-boundary") {
      return {
        properties: {
          NAME: "Mock Boundary",
          THUMB: "data:image/png;base64,mock"
        }
      }
    }
    return null
  }),
  hasBoundaryThumbnail: jest.fn((obj: any) => obj?.properties?.THUMB != null)
}))

jest.mock("../../utilities/color-utils", () => ({
  parseColor: jest.fn((str: string) => {
    if (str === "red" || str === "#ff0000") return "#ff0000"
    return ""
  }),
  defaultPointColor: "#3f9aef"
}))

jest.mock("../../utilities/date-iso-utils", () => ({
  isStdISODateString: jest.fn((str: string) => /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(str))
}))

jest.mock("../../utilities/date-parser", () => ({
  parseDate: jest.fn((str: string) => {
    if (str === "2024-01-15" || str === "2024-01-15T10:30:00.000Z") {
      return new Date("2024-01-15T10:30:00.000Z")
    }
    return null
  })
}))

jest.mock("../../utilities/date-utils", () => ({
  formatDate: jest.fn((date: Date) => "01/15/2024")
}))

jest.mock("../../utilities/translation/locale", () => ({
  gLocale: { current: "en-US" }
}))

jest.mock("./checkbox-cell", () => ({
  CheckboxCell: ({ caseId, attrId }: { caseId: string; attrId: string }) =>
    <div data-testid="checkbox-cell" data-case-id={caseId} data-attr-id={attrId} />,
  isBoolean: (str: string) => str === "true" || str === "false"
}))

// Helper to create mock attributes
const createMockAttribute = (overrides?: Partial<IAttribute>): Partial<IAttribute> => {
  const attr: Partial<IAttribute> = {
    id: "attr1",
    name: "TestAttr",
    type: undefined,
    userType: undefined,
    numPrecision: 2,
    units: "",
    length: 10,
    strValues: [],
    numValues: [],
    ...overrides
  }
  // Mirror the real attribute model: if userType is set, type takes the same value (see
  // attribute.ts:380-397). Tests can still override type explicitly via overrides. type is a
  // read-only getter on the real model, so cast through any to assign on the plain mock.
  if (attr.userType && !overrides?.type) (attr as any).type = attr.userType
  return attr
}

describe("attribute-format-utils", () => {

  describe("getNumFormatter", () => {
    it("should format numbers with specified precision", () => {
      const formatter = getNumFormatter(".2~f")
      expect(formatter(123.456)).toBe("123.46")
      expect(formatter(1.2)).toBe("1.2")
    })

    it("should handle grouping when specified", () => {
      const formatter = getNumFormatter(",.2~f")
      expect(formatter(1234.56)).toBe("1,234.56")
    })

    it("should handle negative zero correctly", () => {
      const formatter = getNumFormatter(".2~f")
      expect(formatter(-0.001)).toBe("0")
    })

    it("should use Unicode minus for negative numbers", () => {
      const formatter = getNumFormatter(".2~f")
      const result = formatter(-123.45)
      expect(result).toContain("123.45")
      expect(result.charCodeAt(0)).toBe(8722) // Unicode minus sign
    })

    it("should cache formatters for reuse", () => {
      const formatter1 = getNumFormatter(".2~f")
      const formatter2 = getNumFormatter(".2~f")
      expect(formatter1).toBe(formatter2) // Same function reference
    })
  })

  describe("getNumFormatterForAttribute", () => {
    it("should create formatter with attribute precision", () => {
      const attr = createMockAttribute({ numPrecision: 3 })
      const formatter = getNumFormatterForAttribute(attr as IAttribute)
      expect(formatter(123.456789)).toBe("123.457")
    })

    it("should include grouping for non-year types", () => {
      const isInferredYearType = Object.assign(() => false, { invalidate: () => {} })
      const attr = createMockAttribute({
        numPrecision: 2,
        isInferredYearType
      })
      const formatter = getNumFormatterForAttribute(attr as IAttribute)
      expect(formatter(1234.56)).toBe("1,234.56")
    })

    it("should exclude grouping for year types", () => {
      const isInferredYearType = Object.assign(() => true, { invalidate: () => {} })
      const attr = createMockAttribute({
        numPrecision: 0,
        isInferredYearType
      })
      const formatter = getNumFormatterForAttribute(attr as IAttribute)
      expect(formatter(2024)).toBe("2024")
    })

    it("should exclude grouping for categorical attributes", () => {
      const isInferredYearType = Object.assign(() => false, { invalidate: () => {} })
      const attr = createMockAttribute({
        userType: "categorical",
        numPrecision: 2,
        isInferredYearType
      })
      const formatter = getNumFormatterForAttribute(attr as IAttribute)
      expect(formatter(7215)).toBe("7215")
    })
  })

  describe("renderAttributeValue", () => {

    describe("boundary thumbnails", () => {
      it("should render boundary thumbnail when available", () => {
        const attr = createMockAttribute({ type: "boundary" })
        const result = renderAttributeValue("mock-boundary", NaN, attr as IAttribute)

        expect(result.value).toBe("Mock Boundary")
        expect(result.content).toBeDefined()
        // Check that it's a span with boundary classes
        expect(result.content.type).toBe("span")
        expect(result.content.props.className).toContain("cell-boundary-thumb")
      })

      it("should use boundary NAME as alt text on thumbnail", () => {
        const attr = createMockAttribute({ type: "boundary" })
        const result = renderAttributeValue("mock-boundary", NaN, attr as IAttribute)

        const img = result.content.props.children
        expect(img.type).toBe("img")
        expect(img.props.alt).toBe("Mock Boundary")
      })
    })

    describe("qualitative bars", () => {
      it("should render qualitative bar for valid percentage", () => {
        const attr = createMockAttribute({ type: "qualitative" })
        const result = renderAttributeValue("75", 75, attr as IAttribute)

        expect(result.value).toBe("75")
        expect(result.content.type).toBe("span")
        expect(result.content.props.className).toBe("cell-qualitative-backing")
      })

      it("should handle zero percent", () => {
        const attr = createMockAttribute({ type: "qualitative" })
        const result = renderAttributeValue("0", 0, attr as IAttribute)

        expect(result.value).toBe("0")
        expect(result.content).toBeDefined()
      })

      it("should have role=img and aria-label with percentage", () => {
        const attr = createMockAttribute({ type: "qualitative" })
        const result = renderAttributeValue("75", 75, attr as IAttribute)

        expect(result.content.props.role).toBe("img")
        expect(result.content.props["aria-label"]).toContain("75")
      })
    })

    describe("colors", () => {
      it("should render color swatch for color values", () => {
        const attr = createMockAttribute({ type: "color" })
        const result = renderAttributeValue("red", NaN, attr as IAttribute)

        expect(result.value).toBe("#ff0000")
        expect(result.content.type).toBe("div")
        expect(result.content.props.className).toBe("cell-color-swatch")
      })

      it("should render color swatch when no userType is set", () => {
        const attr = createMockAttribute({ userType: undefined })
        const result = renderAttributeValue("#ff0000", NaN, attr as IAttribute)

        expect(result.value).toBe("#ff0000")
        expect(result.content.props.className).toBe("cell-color-swatch")
      })

      it("should have role=img and aria-label with color value", () => {
        const attr = createMockAttribute({ type: "color" })
        const result = renderAttributeValue("red", NaN, attr as IAttribute)

        expect(result.content.props.role).toBe("img")
        expect(result.content.props["aria-label"]).toContain("#ff0000")
      })
    })

    describe("checkboxes", () => {
      it("should render checkbox for boolean values", () => {
        const attr = createMockAttribute({ userType: "checkbox", id: "attr1" })
        const result = renderAttributeValue("true", NaN, attr as IAttribute, { caseId: "case1" })

        expect(result.value).toBe("true")
        expect(result.content.type.name).toBe("CheckboxCell")
      })
    })

    describe("numbers", () => {
      it("should format finite numbers", () => {
        const attr = createMockAttribute({ numPrecision: 2 })
        const result = renderAttributeValue("123.456", 123.456, attr as IAttribute)

        expect(result.value).toBe("123.46")
        expect(result.content.type).toBe("div")
        expect(result.content.props.className).toContain("cell-content")
        expect(result.content.props.className).toContain("numeric-format")
      })

      it("should append units when showUnits is true", () => {
        const attr = createMockAttribute({ numPrecision: 1, units: "kg" })
        const result = renderAttributeValue("42.5", 42.5, attr as IAttribute, { showUnits: true })

        expect(result.value).toBe("42.5 kg")
      })

      it("should not append units when showUnits is false", () => {
        const attr = createMockAttribute({ numPrecision: 1, units: "kg" })
        const result = renderAttributeValue("42.5", 42.5, attr as IAttribute, { showUnits: false })

        expect(result.value).toBe("42.5")
      })

      it("should not show grouping separators for categorical numeric values", () => {
        const isInferredYearType = Object.assign(() => false, { invalidate: () => {} })
        const attr = createMockAttribute({ userType: "categorical", numPrecision: 2, isInferredYearType })
        const result = renderAttributeValue("7215", 7215, attr as IAttribute)

        expect(result.value).toBe("7215")
        expect(result.content.props.className).toContain("numeric-format")
      })

      it("should show grouping separators for non-categorical numeric values", () => {
        const isInferredYearType = Object.assign(() => false, { invalidate: () => {} })
        const attr = createMockAttribute({ userType: "numeric", numPrecision: 2, isInferredYearType })
        const result = renderAttributeValue("7215", 7215, attr as IAttribute)

        expect(result.value).toBe("7,215")
      })

      it("should render NaN as empty for numeric attributes (V2 parity)", () => {
        const attr = createMockAttribute({ userType: "numeric", numPrecision: 2 })
        const result = renderAttributeValue("NaN", NaN, attr as IAttribute)

        expect(result.value).toBe("")
        expect(result.content.props.children).toBe("")
        expect(result.content.props.className).toContain("numeric-format")
      })

      it("should suppress units when NaN renders as empty (no leading-space ' kg')", () => {
        const attr = createMockAttribute({ userType: "numeric", numPrecision: 2, units: "kg" })
        const result = renderAttributeValue("NaN", NaN, attr as IAttribute, { showUnits: true })

        expect(result.value).toBe("")
      })

      it("should preserve user-typed 'NaN' text in non-numeric attributes", () => {
        const attr = createMockAttribute({ userType: "categorical" })
        const result = renderAttributeValue("NaN", NaN, attr as IAttribute)

        expect(result.value).toBe("NaN")
      })

      it("should render computed NaN as empty for formula attributes (e.g. 0/0)", () => {
        // Formula attributes whose every value is NaN may have no inferred type. hasFormula
        // still flags it as a computation source so the NaN should be hidden.
        const attr = createMockAttribute({ hasFormula: true })
        const result = renderAttributeValue("NaN", NaN, attr as IAttribute)

        expect(result.value).toBe("")
      })

      it("should preserve non-numeric formula results (str !== 'NaN' even when num is NaN)", () => {
        // A formula like if(x > 5, "high", "low") returns strings; num=NaN since Number("high")
        // is NaN. Limiting the formula branch to str === "NaN" preserves the string result.
        const attr = createMockAttribute({ hasFormula: true })
        const result = renderAttributeValue("high", NaN, attr as IAttribute)

        expect(result.value).toBe("high")
      })

      it("should preserve 'Infinity' for numeric attributes (potentially meaningful, unlike NaN)", () => {
        const attr = createMockAttribute({ userType: "numeric", numPrecision: 2 })
        const result = renderAttributeValue("Infinity", Infinity, attr as IAttribute)

        expect(result.value).toBe("Infinity")
      })

      it("should not clobber non-numeric strings whose num happens to be NaN", () => {
        const attr = createMockAttribute()
        const result = renderAttributeValue("Hello", NaN, attr as IAttribute)

        expect(result.value).toBe("Hello")
      })

      it("should not clobber non-numeric strings in numeric attributes (case-card summary like '3-80')", () => {
        // case-card summarizedValues produces "min-max" strings; case-attr-view renders them
        // through a numeric attribute with displayNumValue = Number("3-80") = NaN. The numeric
        // branch must not enter for str !== "NaN", or the meaningful summary text gets clobbered.
        const attr = createMockAttribute({ userType: "numeric", numPrecision: 2 })
        const result = renderAttributeValue("3-80", NaN, attr as IAttribute)

        expect(result.value).toBe("3-80")
      })

      it("renders 'foo' (default num=NaN, no attr) as text — does not enter numeric branch", () => {
        const result = renderAttributeValue("foo")

        expect(result.value).toBe("foo")
      })
    })

    describe("dates", () => {
      it("should format ISO date strings", () => {
        const attr = createMockAttribute({ userType: "date" })
        const result = renderAttributeValue("2024-01-15T10:30:00.000Z", NaN, attr as IAttribute)

        expect(result.value).toBe("01/15/2024")
        expect(result.content.type).toBe("div")
        expect(result.content.props.className).toBe("cell-content numeric-format")
      })

      it("should format dates when userType is date", () => {
        const attr = createMockAttribute({ userType: "date" })
        const result = renderAttributeValue("2024-01-15", NaN, attr as IAttribute)

        expect(result.value).toBe("01/15/2024")
      })

      it("should read the value in the attribute's date order", () => {
        const attr = createMockAttribute({ userType: "date", dateOrder: "dmy" })
        renderAttributeValue("3/4/2026", NaN, attr as IAttribute)

        expect(parseDate).toHaveBeenCalledWith("3/4/2026", true, "dmy")
      })

      it("should wrap invalid dates in quotes", () => {
        const attr = createMockAttribute({ userType: "date" })
        const result = renderAttributeValue("not-a-date", NaN, attr as IAttribute)

        expect(result.value).toBe('"not-a-date"')
      })
    })

    describe("text/default", () => {
      it("should render plain text in a div", () => {
        const attr = createMockAttribute()
        const result = renderAttributeValue("Hello World", NaN, attr as IAttribute)

        expect(result.value).toBe("Hello World")
        expect(result.content.type).toBe("div")
        expect(result.content.props.className).toBe("cell-content")
        expect(result.content.props.children).toBe("Hello World")
      })

      it("should apply white-space: nowrap for single-line cells (default row height)", () => {
        const attr = createMockAttribute()
        const result = renderAttributeValue("Text", NaN, attr as IAttribute, {
          rowHeight: kDefaultRowHeight
        })

        expect(result.content.props.style.whiteSpace).toBe("nowrap")
        expect(result.content.props.style.WebkitLineClamp).toBe(0)
      })

      it("should apply WebkitLineClamp for multi-line cells (taller row height)", () => {
        const attr = createMockAttribute()
        const result = renderAttributeValue("Text", NaN, attr as IAttribute, {
          rowHeight: 50 // Greater than kDefaultRowHeight
        })

        expect(result.content.props.style.WebkitLineClamp).toBeGreaterThan(0)
        expect(result.content.props.style.whiteSpace).toBeUndefined()
      })
    })
  })

  describe("findLongestContentWidth", () => {
    it("should calculate width based on attribute name", () => {
      const attr = createMockAttribute({
        name: "LongAttributeName",
        length: 0,
        strValues: [],
        numValues: []
      })

      const width = findLongestContentWidth(attr as IAttribute)
      expect(width).toBeGreaterThan(0)
    })

    it("should include units in header width calculation", () => {
      const attrWithoutUnits = createMockAttribute({
        name: "Weight",
        units: "",
        length: 0,
        strValues: [],
        numValues: []
      })
      const attrWithUnits = createMockAttribute({
        name: "Weight",
        units: "kilograms",
        length: 0,
        strValues: [],
        numValues: []
      })

      const widthWithoutUnits = findLongestContentWidth(attrWithoutUnits as IAttribute)
      const widthWithUnits = findLongestContentWidth(attrWithUnits as IAttribute)

      expect(widthWithUnits).toBeGreaterThan(widthWithoutUnits)
    })

    it("makes a date column at least as wide as its unbreakable format hint", () => {
      // the mock measures 8px per character; the hint "(mm/dd/yyyy)" can't wrap, but the name and hint
      // together are short enough that half their width alone would be narrower than the hint
      persistentState.setDateFormat("MM/DD/YYYY")
      try {
        const attr = createMockAttribute({
          name: "d", userType: "date", effectiveDateStyle: "numeric", datePrecision: "day", length: 0
        })
        expect(findLongestContentWidth(attr as IAttribute)).toBeGreaterThanOrEqual(12 * 8)
      } finally {
        persistentState.setDateFormat("auto")
      }
    })

    it("should find longest value width", () => {
      const attr = createMockAttribute({
        name: "A",
        length: 3,
        strValues: ["short", "medium text", "very long text value"],
        numValues: [1, 2, 3]
      })

      const width = findLongestContentWidth(attr as IAttribute)
      expect(width).toBeGreaterThan(0)
      // Should be based on longest text
      expect(width).toBeGreaterThan(20)
    })

    it("should respect maximum auto column width", () => {
      const attr = createMockAttribute({
        name: "A",
        length: 1,
        strValues: ["x".repeat(1000)], // Very long string
        numValues: [1]
      })

      const width = findLongestContentWidth(attr as IAttribute)
      expect(width).toBeLessThanOrEqual(300) // kMaxAutoColumnWidth is typically 300
    })

    it("should respect minimum auto column width", () => {
      const attr = createMockAttribute({
        name: "A",
        length: 1,
        strValues: ["x"],
        numValues: [1]
      })

      const width = findLongestContentWidth(attr as IAttribute)
      expect(width).toBeGreaterThanOrEqual(50) // kMinAutoColumnWidth is 50
    })
  })
})
/* eslint-enable testing-library/render-result-naming-convention */
