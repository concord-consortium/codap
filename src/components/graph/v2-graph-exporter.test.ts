import { isObject, transform } from "lodash"
import { DocumentContentModel } from "../../models/document/document-content"
import { FreeTileRow } from "../../models/document/free-tile-row"
import { SharedModelDocumentManager } from "../../models/document/shared-model-document-manager"
import { ITileModelSnapshotIn } from "../../models/tiles/tile-model"
import { safeJsonParse } from "../../utilities/js-utils"
import { CodapV2DataSetImporter, getCaseDataFromV2ContextGuid } from "../../v2/codap-v2-data-set-importer"
import { CodapV2Document } from "../../v2/codap-v2-document"
import { ICodapV2DocumentJson, ICodapV2GraphComponent, isV2GraphComponent } from "../../v2/codap-v2-types"
import { isGraphContentModel } from "./models/graph-content-model"
import { IBinnedDotPlotModel } from "./plots/binned-dot-plot/binned-dot-plot-model"
import { v2GraphExporter } from "./v2-graph-exporter"
import { v2GraphImporter } from "./v2-graph-importer"
import "./graph-registration"

const fs = require("fs")
const path = require("path")

// When working on these tests, it's critical to know what graph instance is failing.
// Passing true logs the graph title and the last title logged is the failing graph.
// Passing tests should be silent, however, so false is passed by default.
function logGraphTitleMaybe(log: boolean, v2GraphTile: ICodapV2GraphComponent) {
  // eslint-disable-next-line no-console
  log && console.log("v2GraphTile:", v2GraphTile.componentStorage.title || v2GraphTile.componentStorage.name)
}

function transformObject(obj: any, keysToRemove: string[], keysToRound: string[],
                           keysWithOptionalBooleans: string[], keysWithOptionalNull: string[]): any {
  if (Array.isArray(obj)) {
    return obj.map(item =>
              transformObject(item, keysToRemove, keysToRound, keysWithOptionalBooleans, keysWithOptionalNull))
  }
  if (isObject(obj)) {
    return transform<any, any>(obj, (result, value, key) => {
      // omit showMeasureLabels if false; v2 treats false/undefined interchangeably
      const isFalseShowMeasureLabels = key === "showMeasureLabels" && !value
      // Handle optional booleans: treat false and undefined as equivalent
      if (keysWithOptionalBooleans.includes(key) && (value === false || value === undefined)) {
        return { ...result, [key]: false } // Normalize to `false`
      }
      // treat null and undefined as equivalent
      if (keysWithOptionalNull.includes(key) && (value === null || value === undefined)) {
        return { ...result, [key]: null } // Normalize to `null`
      }
      // properties in `keysToRound` are rounded to two decimal places for comparison
      if (keysToRound.includes(key) && typeof value === "number") {
        result[key] = Math.round(100 * value) / 100
      }
      // properties we don't care to compare are removed before comparison
      else if (!keysToRemove.includes(key) && !isFalseShowMeasureLabels) {
        result[key] = transformObject(value, keysToRemove, keysToRound, keysWithOptionalBooleans, keysWithOptionalNull)
      }

    })
  }
  return obj
};

const mockGetCaseData = jest.fn()
const mockGetGlobalValues = jest.fn()
const mockInsertTile = jest.fn()
const mockLinkSharedModel = jest.fn()
const mockImporterArgs = {
  getCaseData: mockGetCaseData,
  getGlobalValues: mockGetGlobalValues,
  insertTile: mockInsertTile,
  linkSharedModel: mockLinkSharedModel
}
const resetMocks = () => {
  mockGetCaseData.mockReset()
  mockGetGlobalValues.mockReset()
  mockInsertTile.mockReset()
  mockLinkSharedModel.mockReset()
}

function loadCodapDocument(fileName: string) {
  const file = path.join(__dirname, "../../test/v2", fileName)
  const json = fs.readFileSync(file, "utf8")
  const parsed = safeJsonParse<ICodapV2DocumentJson>(json)!
  const v2Document = new CodapV2Document(parsed)

  const sharedModelManager = new SharedModelDocumentManager()
  const docContent = DocumentContentModel.create({}, { sharedModelManager })
  docContent.setRowCreator(() => FreeTileRow.create())
  sharedModelManager.setDocument(docContent)

  mockGetCaseData.mockImplementation((dataContextGuid: number) => {
    // This function simulates retrieving case data from a shared model based on the data context GUID
    return getCaseDataFromV2ContextGuid(dataContextGuid, sharedModelManager)
  })

  mockInsertTile.mockImplementation((tileSnap: ITileModelSnapshotIn) => {
    const tile = docContent.insertTileSnapshotInDefaultRow(tileSnap)
    return tile
  })

  // load shared models into sharedModelManager
  const dataSetImporter = new CodapV2DataSetImporter(v2Document.guidMap)
  v2Document.dataContexts.forEach((context) => {
    dataSetImporter.importContext(context, sharedModelManager)
  })

  return { v2Document }
}

describe("V2GraphImporter", () => {

  // to be implemented in future PRs
  const kNotImplementedProps = [
    // computable from other properties, plus v2 writes out some unexpected values
    "totalNumberOfBins"
  ]
  const kIgnoreProps = [
    // standard properties handled externally
    "cannotClose", "name", "title", "userSetTitle",
    // v3 extensions aren't expected to round-trip
    "v3",
    ...kNotImplementedProps
  ]

  // keys rounded to two decimal places for comparison
  const kRoundProps = ["proportionX", "proportionY"]
  // keys that are booleans but can be undefined
  const kOptionalBooleans = [ "enableNumberToggle", "numberToggleLastMode",]
  // keys that are null but can be undefined
  const kOptionalNull = ["plotBackgroundImage", "plotBackgroundImageLockInfo"]

  beforeEach(() => {
    resetMocks()
  })

  it("exports graph components without legends", () => {
    const { v2Document } = loadCodapDocument("mammals-all-graphs.codap")
    const v2GraphTiles = v2Document.components.filter(c => c.type === "DG.GraphView")
    v2GraphTiles.forEach(v2GraphTile => {
      logGraphTitleMaybe(false, v2GraphTile)
      const v3GraphTile = v2GraphImporter({
        v2Component: v2GraphTile,
        v2Document,
        ...mockImporterArgs
      })
      // tests round-trip import/export of every graph component
      const v2GraphTileOut = v2GraphExporter({ tile: v3GraphTile! })
      const v2GraphTileStorage =
              transformObject(v2GraphTile.componentStorage, kIgnoreProps, kRoundProps, kOptionalBooleans, kOptionalNull)
      const v2GraphTileOutStorage =
              transformObject(v2GraphTileOut?.componentStorage, kIgnoreProps, kRoundProps, kOptionalBooleans,
                                kOptionalNull)
      expect(v2GraphTileOutStorage).toEqual(v2GraphTileStorage)
    })
  })

  it("exports graph components with categorical legends", () => {
    const { v2Document } = loadCodapDocument("mammals-all-diet-legends.codap")
    const v2GraphTiles = v2Document.components.filter(c => c.type === "DG.GraphView")
    v2GraphTiles.forEach(v2GraphTile => {
      logGraphTitleMaybe(false, v2GraphTile)
      const v3GraphTile = v2GraphImporter({
        v2Component: v2GraphTile,
        v2Document,
        ...mockImporterArgs
      })
      // tests round-trip import/export of every graph component
      const v2GraphTileOut = v2GraphExporter({ tile: v3GraphTile! })
      const v2GraphTileStorage =
              transformObject(v2GraphTile.componentStorage, kIgnoreProps, kRoundProps, kOptionalBooleans, kOptionalNull)
      const v2GraphTileOutStorage =
              transformObject(v2GraphTileOut?.componentStorage, kIgnoreProps, kRoundProps, kOptionalBooleans,
                                kOptionalNull)
      expect(v2GraphTileOutStorage).toEqual(v2GraphTileStorage)
    })
  })

  it("exports graph components with numeric legends", () => {
    const { v2Document } = loadCodapDocument("mammals-all-diet-legends.codap")
    const v2GraphTiles = v2Document.components.filter(c => c.type === "DG.GraphView")
    v2GraphTiles.forEach(v2GraphTile => {
      logGraphTitleMaybe(false, v2GraphTile)
      const v3GraphTile = v2GraphImporter({
        v2Component: v2GraphTile,
        v2Document,
        ...mockImporterArgs
      })
      // tests round-trip import/export of every graph component
      const v2GraphTileOut = v2GraphExporter({ tile: v3GraphTile! })
      const v2GraphTileStorage =
              transformObject(v2GraphTile.componentStorage, kIgnoreProps, kRoundProps, kOptionalBooleans, kOptionalNull)
      const v2GraphTileOutStorage =
              transformObject(v2GraphTileOut?.componentStorage, kIgnoreProps, kRoundProps, kOptionalBooleans,
                                kOptionalNull)
      expect(v2GraphTileOutStorage).toEqual(v2GraphTileStorage)
    })
  })

  it("exports graph components with bar charts", () => {
    const { v2Document } = loadCodapDocument("mammals-bar-charts.codap")
    const v2GraphTiles = v2Document.components.filter(c => c.type === "DG.GraphView")
    v2GraphTiles.forEach(v2GraphTile => {
      logGraphTitleMaybe(false, v2GraphTile)
      const v3GraphTile = v2GraphImporter({
        v2Component: v2GraphTile,
        v2Document,
        ...mockImporterArgs
      })
      // tests round-trip import/export of every graph component
      const v2GraphTileOut = v2GraphExporter({ tile: v3GraphTile! })
      const v2GraphTileStorage =
              transformObject(v2GraphTile.componentStorage, kIgnoreProps, kRoundProps, kOptionalBooleans, kOptionalNull)
      const v2GraphTileOutStorage =
              transformObject(v2GraphTileOut?.componentStorage, kIgnoreProps, kRoundProps, kOptionalBooleans,
                                kOptionalNull)
      expect(v2GraphTileOutStorage).toEqual(v2GraphTileStorage)
    })
  })

  it("exports graph components with dot plots", () => {
    const { v2Document } = loadCodapDocument("mammals-dot-plots.codap")
    const v2GraphTiles = v2Document.components.filter(c => c.type === "DG.GraphView")
    v2GraphTiles.forEach(v2GraphTile => {
      logGraphTitleMaybe(false, v2GraphTile)
      const v3GraphTile = v2GraphImporter({
        v2Component: v2GraphTile,
        v2Document,
        ...mockImporterArgs
      })
      // tests round-trip import/export of every graph component
      const v2GraphTileOut = v2GraphExporter({ tile: v3GraphTile! })
      const v2GraphTileStorage =
              transformObject(v2GraphTile.componentStorage, kIgnoreProps, kRoundProps, kOptionalBooleans, kOptionalNull)
      const v2GraphTileOutStorage =
              transformObject(v2GraphTileOut?.componentStorage, kIgnoreProps, kRoundProps, kOptionalBooleans,
                                kOptionalNull)
      expect(v2GraphTileOutStorage).toEqual(v2GraphTileStorage)
    })
  })

  it("exports graph components with simple adornments", () => {
    const { v2Document } = loadCodapDocument("mammals-simple-adornments.codap")
    const v2GraphTiles = v2Document.components.filter(c => c.type === "DG.GraphView")
    v2GraphTiles.forEach(v2GraphTile => {
      logGraphTitleMaybe(false, v2GraphTile)
      const v3GraphTile = v2GraphImporter({
        v2Component: v2GraphTile,
        v2Document,
        ...mockImporterArgs
      })
      // tests round-trip import/export of every graph component
      const v2GraphTileOut = v2GraphExporter({ tile: v3GraphTile! })
      const v2GraphTileStorage =
              transformObject(v2GraphTile.componentStorage, kIgnoreProps, kRoundProps, kOptionalBooleans, kOptionalNull)
      const v2GraphTileOutStorage =
              transformObject(v2GraphTileOut?.componentStorage, kIgnoreProps, kRoundProps, kOptionalBooleans,
                                kOptionalNull)
      expect(v2GraphTileOutStorage).toEqual(v2GraphTileStorage)
    })
  })

  it("exports graph components with LSLR adornments", () => {
    const { v2Document } = loadCodapDocument("mammals-lsrl-adornment.codap")
    const v2GraphTiles = v2Document.components.filter(c => c.type === "DG.GraphView")
    v2GraphTiles.forEach(v2GraphTile => {
      logGraphTitleMaybe(false, v2GraphTile)
      const v3GraphTile = v2GraphImporter({
        v2Component: v2GraphTile,
        v2Document,
        ...mockImporterArgs
      })
      // tests round-trip import/export of every graph component
      const v2GraphTileOut = v2GraphExporter({ tile: v3GraphTile! })
      const v2GraphTileStorage =
              transformObject(v2GraphTile.componentStorage, kIgnoreProps, kRoundProps, kOptionalBooleans, kOptionalNull)
      const v2GraphTileOutStorage =
              transformObject(v2GraphTileOut?.componentStorage, kIgnoreProps, kRoundProps, kOptionalBooleans,
                                kOptionalNull)
      expect(v2GraphTileOutStorage).toEqual(v2GraphTileStorage)
    })
  })

  it("exports graph components with movable line and point adornments", () => {
    const { v2Document } = loadCodapDocument("mammals-movable-line-point-adornments.codap")
    const v2GraphTiles = v2Document.components.filter(c => c.type === "DG.GraphView")
    v2GraphTiles.forEach(v2GraphTile => {
      logGraphTitleMaybe(false, v2GraphTile)
      const v3GraphTile = v2GraphImporter({
        v2Component: v2GraphTile,
        v2Document,
        ...mockImporterArgs
      })
      // tests round-trip import/export of every graph component
      const v2GraphTileOut = v2GraphExporter({ tile: v3GraphTile! })
      const v2GraphTileStorage =
              transformObject(v2GraphTile.componentStorage, kIgnoreProps, kRoundProps, kOptionalBooleans, kOptionalNull)
      const v2GraphTileOutStorage =
              transformObject(v2GraphTileOut?.componentStorage, kIgnoreProps, kRoundProps, kOptionalBooleans,
                kOptionalNull)
      expect(v2GraphTileOutStorage).toEqual(v2GraphTileStorage)
    })
  })

  it("exports graph components with adornment labels", () => {
    const { v2Document } = loadCodapDocument("mammals-adornment-labels.codap")
    const v2GraphTiles = v2Document.components.filter(c => c.type === "DG.GraphView")
    v2GraphTiles.forEach(v2GraphTile => {
      logGraphTitleMaybe(false, v2GraphTile)
      const v3GraphTile = v2GraphImporter({
        v2Component: v2GraphTile,
        v2Document,
        ...mockImporterArgs
      })
      // tests round-trip import/export of every graph component
      const v2GraphTileOut = v2GraphExporter({ tile: v3GraphTile! })
      const v2GraphTileStorage =
              transformObject(v2GraphTile.componentStorage, kIgnoreProps, kRoundProps, kOptionalBooleans, kOptionalNull)
      const v2GraphTileOutStorage =
              transformObject(v2GraphTileOut?.componentStorage, kIgnoreProps, kRoundProps, kOptionalBooleans,
                                kOptionalNull)
      expect(v2GraphTileOutStorage).toEqual(v2GraphTileStorage)
    })
  })

  it("exports graph components with plot formatting", () => {
    const { v2Document } = loadCodapDocument("mammals-graph-formats.codap")
    const v2GraphTiles = v2Document.components.filter(c => c.type === "DG.GraphView")
    v2GraphTiles.forEach(v2GraphTile => {
      logGraphTitleMaybe(false, v2GraphTile)
      const v3GraphTile = v2GraphImporter({
        v2Component: v2GraphTile,
        v2Document,
        ...mockImporterArgs
      })
      // tests round-trip import/export of every graph component
      const v2GraphTileOut = v2GraphExporter({ tile: v3GraphTile! })
      const v2GraphTileStorage =
              transformObject(v2GraphTile.componentStorage, kIgnoreProps, kRoundProps, kOptionalBooleans, kOptionalNull)
      const v2GraphTileOutStorage =
              transformObject(v2GraphTileOut?.componentStorage, kIgnoreProps, kRoundProps, kOptionalBooleans,
                                kOptionalNull)
      expect(v2GraphTileOutStorage).toEqual(v2GraphTileStorage)
    })
  })
})

describe("V2 graph legend bin count round-trip", () => {
  beforeEach(() => resetMocks())

  // Imports the speed-legend document (numeric legends) and returns the first imported graph tile
  // whose legend is numeric, along with its data configuration.
  function importNumericLegendGraph() {
    const { v2Document } = loadCodapDocument("mammals-all-speed-legends.codap")
    const v2GraphTiles = v2Document.components.filter(c => c.type === "DG.GraphView")
    for (const v2GraphTile of v2GraphTiles) {
      const tile = v2GraphImporter({ v2Component: v2GraphTile, v2Document, ...mockImporterArgs })
      const content = isGraphContentModel(tile?.content) ? tile.content : undefined
      const dataConfig = content?.dataConfiguration
      if (dataConfig?.attributeType("legend") === "numeric") return { tile: tile!, dataConfig }
    }
    throw new Error("no numeric-legend graph found in fixture")
  }

  it("exports a non-default legend bin count as numberOfLegendQuantiles", () => {
    const { tile, dataConfig } = importNumericLegendGraph()
    const legendId = dataConfig.attributeID("legend")
    dataConfig.metadata!.setAttributeBinCount(legendId, 8)
    const out = v2GraphExporter({ tile })
    expect((out?.componentStorage as any)?.numberOfLegendQuantiles).toBe(8)
  })

  it("exports the default count of 5 (lossless) when there is no override", () => {
    const { tile, dataConfig } = importNumericLegendGraph()
    const legendId = dataConfig.attributeID("legend")
    expect(dataConfig.metadata!.getAttributeBinCount(legendId)).toBeUndefined()
    const out = v2GraphExporter({ tile })
    expect((out?.componentStorage as any)?.numberOfLegendQuantiles).toBe(5)
  })

  it("imports numberOfLegendQuantiles onto the legend attribute's binCount", () => {
    const { v2Document } = loadCodapDocument("mammals-all-speed-legends.codap")
    const v2GraphTile = v2Document.components.find((c): c is ICodapV2GraphComponent =>
      isV2GraphComponent(c) && c.componentStorage.legendAttributeType === 1)!
    v2GraphTile.componentStorage.numberOfLegendQuantiles = 8
    const tile = v2GraphImporter({ v2Component: v2GraphTile, v2Document, ...mockImporterArgs })
    const content = isGraphContentModel(tile?.content) ? tile.content : undefined
    const dataConfig = content!.dataConfiguration
    const legendId = dataConfig.attributeID("legend")
    expect(dataConfig.metadata!.getAttributeBinCount(legendId)).toBe(8)
  })

  it("imports the default count of 5 without creating metadata", () => {
    const { v2Document } = loadCodapDocument("mammals-all-speed-legends.codap")
    const v2GraphTile = v2Document.components.find((c): c is ICodapV2GraphComponent =>
      isV2GraphComponent(c) && c.componentStorage.legendAttributeType === 1)!
    // fixture already stores numberOfLegendQuantiles: 5
    const tile = v2GraphImporter({ v2Component: v2GraphTile, v2Document, ...mockImporterArgs })
    const content = isGraphContentModel(tile?.content) ? tile.content : undefined
    const dataConfig = content!.dataConfiguration
    const legendId = dataConfig.attributeID("legend")
    expect(dataConfig.metadata!.getAttributeBinCount(legendId)).toBeUndefined()
  })
})

describe("V2 graph point shape round-trip", () => {
  beforeEach(() => resetMocks())

  // Imports the diet-legend document and returns the first graph tile with a categorical legend.
  function importCategoricalLegendGraph() {
    const { v2Document } = loadCodapDocument("mammals-all-diet-legends.codap")
    const v2GraphTiles = v2Document.components.filter(c => c.type === "DG.GraphView")
    for (const v2GraphTile of v2GraphTiles) {
      const tile = v2GraphImporter({ v2Component: v2GraphTile, v2Document, ...mockImporterArgs })
      const content = isGraphContentModel(tile?.content) ? tile.content : undefined
      if (content?.dataConfiguration.attributeType("legend") === "categorical") {
        return { tile: tile!, content }
      }
    }
    throw new Error("no categorical-legend graph found in fixture")
  }

  it("writes no v3 pointShape when the graph uses the default", () => {
    const { tile, content } = importCategoricalLegendGraph()
    expect(content.pointDescription.pointShape).toBe("circle")
    const out = v2GraphExporter({ tile })
    // documents that never used the feature gain nothing
    expect((out?.componentStorage as any)?.v3?.pointShape).toBeUndefined()
  })

  it("exports a non-default shape into the v3 namespace", () => {
    const { tile, content } = importCategoricalLegendGraph()
    content.pointDescription.setPointShape("star")
    const out = v2GraphExporter({ tile })
    expect((out?.componentStorage as any)?.v3?.pointShape).toBe("star")
  })

  it("keeps the shape out of v2's own storage keys", () => {
    // v2 has no field for shape; anything we add outside the v3 namespace would be unrecognized
    const { tile, content } = importCategoricalLegendGraph()
    content.pointDescription.setPointShape("diamond")
    const storage = v2GraphExporter({ tile })?.componentStorage as any
    const { v3, ...v2Native } = storage
    expect(JSON.stringify(v2Native)).not.toContain("diamond")
  })

  it("imports a shape written by v3", () => {
    const { v2Document } = loadCodapDocument("mammals-all-diet-legends.codap")
    const v2GraphTile = v2Document.components.find(c => c.type === "DG.GraphView")!
    const withShape = {
      ...v2GraphTile,
      componentStorage: { ...v2GraphTile.componentStorage, v3: { pointShape: "plus" } }
    } as typeof v2GraphTile
    const tile = v2GraphImporter({ v2Component: withShape, v2Document, ...mockImporterArgs })
    const content = isGraphContentModel(tile?.content) ? tile.content : undefined
    expect(content?.pointDescription.pointShape).toBe("plus")
  })

  it("imports as the default when v2 wrote the document", () => {
    // a document v2 saved has no v3 namespace at all, and one v2 re-saved has dropped it
    const { v2Document } = loadCodapDocument("mammals-all-diet-legends.codap")
    const v2GraphTile = v2Document.components.find(c => c.type === "DG.GraphView")!
    const { v3, ...storageWithoutV3 } = v2GraphTile.componentStorage as any
    const tile = v2GraphImporter({
      v2Component: { ...v2GraphTile, componentStorage: storageWithoutV3 },
      v2Document,
      ...mockImporterArgs
    })
    const content = isGraphContentModel(tile?.content) ? tile.content : undefined
    expect(content?.pointDescription.pointShape).toBe("circle")
  })
})

describe("V2 graph bin width unit round-trip", () => {
  beforeEach(() => resetMocks())

  function binnedGraphComponent() {
    const { v2Document } = loadCodapDocument("mammals-dot-plots.codap")
    const v2GraphTile = v2Document.components.find(c => c.type === "DG.GraphView" &&
      (c.componentStorage as any).plotModels?.[0]?.plotClass === "DG.BinnedPlotModel") as ICodapV2GraphComponent
    return { v2Document, v2GraphTile }
  }

  function importGraph(v2Component: ICodapV2GraphComponent, v2Document: CodapV2Document) {
    const tile = v2GraphImporter({ v2Component, v2Document, ...mockImporterArgs })
    const content = isGraphContentModel(tile?.content) ? tile.content : undefined
    return { tile: tile!, plot: content!.plot as IBinnedDotPlotModel }
  }

  function withV3(v2GraphTile: ICodapV2GraphComponent, v3: Record<string, unknown>) {
    return { ...v2GraphTile, componentStorage: { ...v2GraphTile.componentStorage, v3 } } as ICodapV2GraphComponent
  }

  it("writes no v3 binWidthUnit when no unit is set", () => {
    const { v2Document, v2GraphTile } = binnedGraphComponent()
    const { tile } = importGraph(v2GraphTile, v2Document)
    const out = v2GraphExporter({ tile })
    expect((out?.componentStorage as any)?.v3?.binWidthUnit).toBeUndefined()
  })

  it("exports the unit into the v3 namespace and keeps the width in seconds", () => {
    const { v2Document, v2GraphTile } = binnedGraphComponent()
    const { tile, plot } = importGraph(v2GraphTile, v2Document)
    plot.setBinWidth(7200)
    plot.setBinWidthUnit("hour")
    const storage = v2GraphExporter({ tile })?.componentStorage as any
    expect(storage.v3.binWidthUnit).toBe("hour")
    expect(storage.plotModels[0].plotModelStorage.width).toBe(7200)
  })

  it("imports a unit written by v3", () => {
    const { v2Document, v2GraphTile } = binnedGraphComponent()
    const { plot } = importGraph(withV3(v2GraphTile, { binWidthUnit: "minute" }), v2Document)
    expect(plot.binWidthUnit).toBe("minute")
  })

  it("ignores units that aren't units", () => {
    const { v2Document, v2GraphTile } = binnedGraphComponent()
    const { plot } = importGraph(withV3(v2GraphTile, { binWidthUnit: "fortnight" }), v2Document)
    expect(plot._binWidthUnit).toBeUndefined()
  })
})
