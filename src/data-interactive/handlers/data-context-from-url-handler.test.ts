import { appState } from "../../models/app-state"
import { kCaseTableTileType } from "../../components/case-table/case-table-defs"
import { gDataBroker } from "../../models/data/data-broker"
import { getSharedModelManager } from "../../models/tiles/tile-environment"
import { CsvParseResult, downloadCsvFile } from "../../utilities/csv-import"
import { getMetadataFromDataSet } from "../../models/shared/shared-data-utils"
import {
  diDataContextFromURLHandler, getDataSetNameFromUrl, uniqueImportName
} from "./data-context-from-url-handler"
import "../../components/case-table/case-table-registration"

jest.mock("../../utilities/csv-import", () => {
  const originalModule = jest.requireActual("../../utilities/csv-import")
  return {
    __esModule: true,
    ...originalModule,
    downloadCsvFile: jest.fn()
  }
})
const mockedDownloadCsvFile = downloadCsvFile as jest.MockedFunction<typeof downloadCsvFile>


describe("DataInteractive DataContextHandler", () => {
  const handler = diDataContextFromURLHandler

  const alertSpy = jest.spyOn(appState, "alert")
  alertSpy.mockReturnValue(undefined)

  afterEach(() => {
    jest.clearAllMocks()
  })

  describe("create", () => {
    it("handles invalid values", async () => {

      expect(await handler.create?.({})).toMatchObject({success: false})
      expect(await handler.create?.({}, 1)).toMatchObject({success: false})
      expect(await handler.create?.({}, ["hi"])).toMatchObject({success: false})
      expect(await handler.create?.({}, {fake: "value"})).toMatchObject({success: false})
    })

    it("handles onError from downloadCsvFile", async () => {
      mockedDownloadCsvFile.mockImplementation((url, onComplete, onError) => {
        onError({
            name: "",
            message: ""
        }, "")
      })

      const broadcastSpy = jest.spyOn(appState.document.content!, "broadcastMessage")
      try {
        const result = await handler.create!({}, {URL: "https://example.com"})
        expect(mockedDownloadCsvFile).toHaveBeenCalled()
        expect(result.success).toBe(false)
        expect(broadcastSpy).not.toHaveBeenCalled()
      } finally {
        broadcastSpy.mockRestore()
      }
    })

    it("creates a dataset", async () => {
      gDataBroker.setSharedModelManager(getSharedModelManager(appState.document)!)

      mockedDownloadCsvFile.mockImplementation((url, onComplete, onError) => {
        const parseResult: CsvParseResult = {
            data: [{col1: "value1"}],
            errors: [],
            meta: {
                delimiter: "",
                linebreak: "",
                aborted: false,
                truncated: false,
                cursor: 0
            }
        }
        onComplete(parseResult, "")
      })

      const broadcastSpy = jest.spyOn(appState.document.content!, "broadcastMessage")
      try {
        expect(gDataBroker.length).toBe(0)
        const result = await handler.create!({}, {URL: "https://example.com/"})
        expect(gDataBroker.length).toBe(1)
        expect(broadcastSpy.mock.calls).toEqual([[
          { action: "notify", resource: "documentChangeNotice", values: { operation: "dataContextCountChanged" } },
          expect.any(Function), undefined, undefined
        ]])
        expect(mockedDownloadCsvFile).toHaveBeenCalled()
        expect(result.success).toBe(true)
        // There is also an id field, but that is harder to test.
        expect(result.values).toMatchObject({
          name: "https://example.com/"
        })
      } finally {
        broadcastSpy.mockRestore()
      }
    })

    it("opens a case table for the imported dataset by default", async () => {
      gDataBroker.setSharedModelManager(getSharedModelManager(appState.document)!)
      const content = appState.document.content!
      const importSpy = jest.spyOn(content, "importDataSet")

      mockedDownloadCsvFile.mockImplementation((url, onComplete, onError) => {
        const parseResult: CsvParseResult = {
            data: [{col1: "value1"}],
            errors: [],
            meta: { delimiter: "", linebreak: "", aborted: false, truncated: false, cursor: 0 }
        }
        onComplete(parseResult, "")
      })

      const tablesBefore = content.getTilesOfType(kCaseTableTileType).length
      const result = await handler.create!({}, {URL: "https://example.com/nhanes.csv"})
      expect(result.success).toBe(true)
      expect(importSpy).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ createDefaultTile: true }))
      expect(content.getTilesOfType(kCaseTableTileType).length).toBe(tablesBefore + 1)
      importSpy.mockRestore()
    })

    it("imports the dataset without a case table when showCaseTable is false", async () => {
      gDataBroker.setSharedModelManager(getSharedModelManager(appState.document)!)
      const content = appState.document.content!
      const importSpy = jest.spyOn(content, "importDataSet")

      mockedDownloadCsvFile.mockImplementation((url, onComplete, onError) => {
        const parseResult: CsvParseResult = {
            data: [{col1: "value1"}],
            errors: [],
            meta: { delimiter: "", linebreak: "", aborted: false, truncated: false, cursor: 0 }
        }
        onComplete(parseResult, "")
      })

      const tablesBefore = content.getTilesOfType(kCaseTableTileType).length
      const result = await handler.create!({}, {URL: "https://example.com/mammals.csv", showCaseTable: false})
      expect(result.success).toBe(true)
      expect(importSpy).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ createDefaultTile: false }))
      expect(content.getTilesOfType(kCaseTableTileType).length).toBe(tablesBefore)
      importSpy.mockRestore()
    })

    it("applies a supplied title to the imported dataset", async () => {
      gDataBroker.setSharedModelManager(getSharedModelManager(appState.document)!)

      mockedDownloadCsvFile.mockImplementation((url, onComplete, onError) => {
        const parseResult: CsvParseResult = {
            data: [{col1: "value1"}],
            errors: [],
            meta: { delimiter: "", linebreak: "", aborted: false, truncated: false, cursor: 0 }
        }
        onComplete(parseResult, "")
      })

      const result = await handler.create!({}, {URL: "https://example.com/mammals.csv", title: "Mammals"})
      expect(result.success).toBe(true)
      expect(gDataBroker.last?.title).toBe("Mammals")
    })

    it("names, titles and records the source of an import as V2's importer did", async () => {
      gDataBroker.setSharedModelManager(getSharedModelManager(appState.document)!)

      mockedDownloadCsvFile.mockImplementation((url, onComplete, onError) => {
        const parseResult: CsvParseResult = {
            data: [{col1: "value1"}],
            errors: [],
            meta: { delimiter: "", linebreak: "", aborted: false, truncated: false, cursor: 0 }
        }
        onComplete(parseResult, "")
      })

      const petsUrl = "https://example.com/data/pets.csv"
      const first = await handler.create!({}, {URL: petsUrl, showCaseTable: false})
      expect(first.values).toMatchObject({ name: "pets", title: "pets" })
      const pets = gDataBroker.getDataSetByName("pets")!
      const metadata = getMetadataFromDataSet(pets)!
      expect(metadata.source).toBe(petsUrl)
      expect(new Date(metadata.importDate!).toISOString()).toBe(metadata.importDate)

      // a second import of the same file gets a unique name
      const second = await handler.create!({}, {URL: petsUrl, showCaseTable: false})
      expect(second.values).toMatchObject({ name: "pets_1", title: "pets_1" })
      const third = await handler.create!({}, {URL: petsUrl, showCaseTable: false})
      expect(third.values).toMatchObject({ name: "pets_2" })
      expect(gDataBroker.getDataSetByName("pets")).toBe(pets)

      // a data: URL is named data
      const dataUrl = await handler.create!({}, {URL: "data:text/csv,col1%0Avalue1", showCaseTable: false})
      expect(dataUrl.values).toMatchObject({ name: "data", title: "data" })
    })
  })
})

describe("getDataSetNameFromUrl", () => {
  it("uses the last part of the path without its extension, as V2 did", () => {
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

  it("names a data: URL data", () => {
    expect(getDataSetNameFromUrl("data:text/csv,a,b%0A1,2")).toBe("data")
  })
})

describe("uniqueImportName", () => {
  it("adds or increments a numeric suffix, as V2's importer did", () => {
    expect(uniqueImportName("pets", [])).toBe("pets")
    expect(uniqueImportName("pets", ["pets"])).toBe("pets_1")
    expect(uniqueImportName("pets", ["pets", "pets_1"])).toBe("pets_2")
    expect(uniqueImportName("pets_1", ["pets_1"])).toBe("pets_2")
  })
})
