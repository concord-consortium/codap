import { CsvParseResult, convertParsedCsvToDataSet, importCsvContent } from "./csv-import"

let mockDefaultDateOrder: "mdy" | "dmy" = "mdy"
jest.mock("./date-order", () => ({
  ...jest.requireActual("./date-order"),
  getDefaultDateOrder: () => mockDefaultDateOrder
}))

describe("CSV import", () => {
  it("works as expected", () => {
    const result: CsvParseResult = {
      data: [
        { "a1": "c1a1", "a2": "c1a2", "a3": "c1a3" },
        { "a1": "c2a1", "a2": "c2a2", "a3": "c2a3" },
        { "a1": "c3a1", "a2": "c3a2", "a3": "c3a3" }
      ],
      errors: [],
      meta: {
        delimiter: ",",
        linebreak: "\n",
        aborted: false,
        truncated: false,
        cursor: 0
      }
    }
    const data = convertParsedCsvToDataSet(result, "Test")
    expect(data.attributes.length).toBe(3)
    expect(data.items.length).toBe(3)
  })

  it("handles CSV with comment lines and spaces in headers", (done) => {
    const csv = [
      "# comment line 1",
      "# field_unit: UTC, Counts",
      "Time, Sample",
      "2025-09-22T09:55:38.019Z, -2932",
      "2025-09-22T09:55:38.044Z, -3009"
    ].join("\n")

    importCsvContent(csv, (results) => {
      const data = convertParsedCsvToDataSet(results, "test-data.csv")
      expect(data.name).toBe("test-data")
      expect(data.attributes.length).toBe(2)
      expect(data.attributes[0].name).toBe("Time")
      expect(data.attributes[1].name).toBe("Sample")
      expect(data.items.length).toBe(2)
      expect(data.getValueAtFullItemIndex(0, data.attributes[0].id)).toBe("2025-09-22T09:55:38.019Z")
      expect(data.getValueAtFullItemIndex(0, data.attributes[1].id)).toBe(-2932)
      expect(data.getValueAtFullItemIndex(1, data.attributes[0].id)).toBe("2025-09-22T09:55:38.044Z")
      expect(data.getValueAtFullItemIndex(1, data.attributes[1].id)).toBe(-3009)
      done()
    })
  })

  it("handles CSV with empty lines", (done) => {
    const csv = "a, b\n1, 2\n\n3, 4\n"

    importCsvContent(csv, (results) => {
      const data = convertParsedCsvToDataSet(results, "test")
      expect(data.attributes.length).toBe(2)
      expect(data.attributes[0].name).toBe("a")
      expect(data.attributes[1].name).toBe("b")
      expect(data.items.length).toBe(2)
      done()
    })
  })

  it("trailing newline does not produce phantom empty row", (done) => {
    const csv = "a,b\n1,1\n2,1\n3,1\n3\n"

    importCsvContent(csv, (results) => {
      const data = convertParsedCsvToDataSet(results, "four.csv")
      expect(data.name).toBe("four")
      expect(data.attributes.length).toBe(2)
      expect(data.items.length).toBe(4)
      done()
    })
  })

  it("multiple trailing newlines do not produce phantom rows", (done) => {
    const csv = "a,b\n1,2\n3,4\n\n\n\n"

    importCsvContent(csv, (results) => {
      const data = convertParsedCsvToDataSet(results, "test")
      expect(data.items.length).toBe(2)
      done()
    })
  })

  it("whitespace-only lines are skipped by greedy mode", (done) => {
    const csv = "a,b\n1,2\n   \n  \t \n3,4\n"

    importCsvContent(csv, (results) => {
      const data = convertParsedCsvToDataSet(results, "test")
      expect(data.items.length).toBe(2)
      done()
    })
  })

  it("trims whitespace from headers", (done) => {
    const csv = "  name  , value \nhello,world\nhi,there"

    importCsvContent(csv, (results) => {
      const data = convertParsedCsvToDataSet(results, "test")
      expect(data.attributes[0].name).toBe("name")
      expect(data.attributes[1].name).toBe("value")
      expect(data.items.length).toBe(2)
      expect(data.getValueAtFullItemIndex(0, data.attributes[0].id)).toBe("hello")
      expect(data.getValueAtFullItemIndex(0, data.attributes[1].id)).toBe("world")
      done()
    })
  })
})

describe("CSV import date order", () => {
  const csvResult = (data: Array<Record<string, string>>): CsvParseResult =>
    ({ data, errors: [], meta: { delimiter: ",", linebreak: "\n", aborted: false, truncated: false, cursor: 0 } })

  afterEach(() => {
    mockDefaultDateOrder = "mdy"
  })

  it("uses evidence anywhere in the dataset to decide ambiguous columns", () => {
    const ds = convertParsedCsvToDataSet(csvResult([
      { a: "14/03/2026", b: "1/2/2026", name: "x" },
      { a: "15/03/2026", b: "3/4/2026", name: "y" }
    ]), "t.csv")
    expect(ds.getAttributeByName("b")!.assumedDateOrder).toBe("dmy")
    expect(ds.getAttributeByName("b")!.dateOrder).toBe("dmy")
    expect(ds.getAttributeByName("a")!.assumedDateOrder).toBe("dmy")
  })

  it("assumes the default order when there is no evidence", () => {
    mockDefaultDateOrder = "dmy"
    const ds = convertParsedCsvToDataSet(csvResult([
      { b: "1/2/2026", name: "x" }, { b: "3/4/2026", name: "y" }
    ]), "t.csv")
    expect(ds.getAttributeByName("b")!.assumedDateOrder).toBe("dmy")
  })

  it("assumes no order for columns without numeric dates", () => {
    const ds = convertParsedCsvToDataSet(csvResult([
      { b: "1/2/2026", name: "x", iso: "2026-03-14" }, { b: "3/4/2026", name: "y", iso: "2026-03-15" }
    ]), "t.csv")
    expect(ds.getAttributeByName("name")!.assumedDateOrder).toBeUndefined()
    expect(ds.getAttributeByName("iso")!.assumedDateOrder).toBeUndefined()
  })
})
