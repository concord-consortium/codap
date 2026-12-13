import { insertImporterTile } from "../../utilities/generic-import"
import { diDataContextFromURLHandler, getDataSetNameFromUrl } from "./data-context-from-url-handler"

jest.mock("../../utilities/generic-import", () => ({
  insertImporterTile: jest.fn()
}))
const mockedInsertImporterTile = insertImporterTile as jest.MockedFunction<typeof insertImporterTile>

describe("DataInteractive DataContextFromURLHandler", () => {
  const handler = diDataContextFromURLHandler

  afterEach(() => {
    jest.clearAllMocks()
  })

  it("requires a URL", () => {
    expect(handler.create?.({})).toMatchObject({ success: false })
    expect(handler.create?.({}, 1)).toMatchObject({ success: false })
    expect(handler.create?.({}, ["hi"])).toMatchObject({ success: false })
    expect(handler.create?.({}, { fake: "value" } as any)).toEqual({
      success: false, values: { error: "create dataContextFromURL: URL required" }
    })
    expect(handler.create?.({}, { URL: 42 } as any)).toMatchObject({ success: false })
    expect(handler.create?.({}, { URL: { href: "https://example.com/pets.csv" } } as any))
      .toMatchObject({ success: false })
    expect(handler.create?.({}, { URL: "   " })).toMatchObject({ success: false })
    expect(mockedInsertImporterTile).not.toHaveBeenCalled()
  })

  it("opens the Importer with the URL and v2's name, and replies at once, as v2 did", () => {
    expect(handler.create?.({}, { URL: "https://example.com/data/pets.csv" })).toEqual({ success: true })
    expect(mockedInsertImporterTile).toHaveBeenCalledWith(expect.objectContaining({
      contentType: "text/csv", name: "Importer", url: "https://example.com/data/pets.csv", datasetName: "pets",
      openCaseTable: true
    }))
  })

  it("passes showCaseTable to the Importer as openCaseTable", () => {
    handler.create?.({}, { URL: "https://example.com/pets.csv", showCaseTable: false })
    expect(mockedInsertImporterTile).toHaveBeenCalledWith(expect.objectContaining({ openCaseTable: false }))
  })

  it("passes a non-empty title to the Importer as datasetTitle", () => {
    handler.create?.({}, { URL: "https://example.com/nhanes.csv", title: "NHANES" })
    expect(mockedInsertImporterTile).toHaveBeenLastCalledWith(expect.objectContaining({
      datasetName: "nhanes", datasetTitle: "NHANES"
    }))
    handler.create?.({}, { URL: "https://example.com/nhanes.csv", title: "" })
    expect(mockedInsertImporterTile).toHaveBeenLastCalledWith(expect.objectContaining({ datasetTitle: undefined }))
    handler.create?.({}, { URL: "https://example.com/nhanes.csv", title: "   " })
    expect(mockedInsertImporterTile).toHaveBeenLastCalledWith(expect.objectContaining({ datasetTitle: undefined }))
    handler.create?.({}, { URL: "https://example.com/nhanes.csv", title: 7 } as any)
    expect(mockedInsertImporterTile).toHaveBeenLastCalledWith(expect.objectContaining({ datasetTitle: undefined }))
  })

  it("resolves a relative URL against CODAP's page, since the Importer fetches from its own", () => {
    handler.create?.({}, { URL: "data/pets.csv" })
    expect(mockedInsertImporterTile).toHaveBeenLastCalledWith(expect.objectContaining({
      url: new URL("data/pets.csv", window.location.href).href, datasetName: "pets"
    }))
    handler.create?.({}, { URL: "../shared/pets.csv?v=2" })
    expect(mockedInsertImporterTile).toHaveBeenLastCalledWith(expect.objectContaining({
      url: new URL("../shared/pets.csv?v=2", window.location.href).href, datasetName: "pets"
    }))
  })

  it("passes a URL that can't be parsed to the Importer as is", () => {
    handler.create?.({}, { URL: "http://[" })
    expect(mockedInsertImporterTile).toHaveBeenCalledWith(expect.objectContaining({ url: "http://[" }))
  })
})

describe("getDataSetNameFromUrl", () => {
  it("uses the last part of the path without its extension, as v2 did", () => {
    expect(getDataSetNameFromUrl("https://example.com/myfile.txt")).toBe("myfile")
    expect(getDataSetNameFromUrl("https://example.com/folder/myfile.csv?x=1")).toBe("myfile")
    expect(getDataSetNameFromUrl("https://example.com/myfile")).toBe("myfile")
    expect(getDataSetNameFromUrl("https://example.com/data.2024.csv")).toBe("data.2024")
    expect(getDataSetNameFromUrl("https://example.com/my%20file.csv")).toBe("my%20file")
    expect(getDataSetNameFromUrl("myfile.txt")).toBe("myfile")
  })

  it("uses the last folder for a path ending in /, and the URL when the path is empty", () => {
    expect(getDataSetNameFromUrl("https://example.com/myfolder/")).toBe("myfolder")
    expect(getDataSetNameFromUrl("https://example.com")).toBe("https://example.com")
    expect(getDataSetNameFromUrl("https://example.com/")).toBe("https://example.com/")
  })

  it("names a data: URL \"data\"", () => {
    expect(getDataSetNameFromUrl("data:text/csv,a,b%0A1,2")).toBe("data")
  })
})
