import { getSnapshot } from "mobx-state-tree"
import { ICaseCardModel, isCaseCardModel } from "../../components/case-card/case-card-model"
import { kCaseCardIdPrefix } from "../../components/case-card/case-card-registration"
import { kCaseTableTileType } from "../../components/case-table/case-table-defs"
import { ICaseTableModel, isCaseTableModel } from "../../components/case-table/case-table-model"
import { kCaseTableIdPrefix } from "../../components/case-table/case-table-registration"
import * as caseTableUtils from "../../components/case-table/case-table-utils"
import { createOrShowTableOrCardForDataset } from "../../components/case-tile-common/case-tile-utils"
import "../../components/graph/graph-registration"
import "../../components/map/map-registration"
import { kCalculatorIdPrefix } from "../../components/calculator/calculator-registration"
import { kGraphIdPrefix } from "../../components/graph/graph-defs"
import { kMapIdPrefix } from "../../components/map/map-defs"
import { appState } from "../../models/app-state"
import { getSharedDataSets } from "../../models/shared/shared-data-utils"
import { uiState } from "../../models/ui-state"
import { toV2Id, toV3Id } from "../../utilities/codap-utils"
import { V2CaseCard, V2CaseTable } from "../data-interactive-component-types"
import { DIComponentInfo } from "../data-interactive-types"
import { diComponentHandler } from "./component-handler"
import { testGetComponent } from "./component-handler-test-utils"
import { setupTestDataset } from "../../test/dataset-test-utils"


describe("DataInteractive ComponentHandler", () => {
  const handler = diComponentHandler
  const documentContent = appState.document.content!
  let dataset: ReturnType<typeof setupTestDataset>["dataset"]

  beforeEach(() => {
    const result = setupTestDataset()
    dataset = result.dataset
    documentContent.createDataSet(getSnapshot(dataset))
  })

  function createTile(type: string, idPrefix: string) {
    const result = handler.create?.({}, { type })
    expect(result?.success).toBe(true)
    const values = result?.values as DIComponentInfo
    const tile = documentContent.tileMap.get(toV3Id(idPrefix, values.id!))
    expect(tile).toBeDefined()
    return tile!
  }

  it("create and get caseTable and caseCard work", () => {

    expect(handler.create?.({}).success).toBe(false)
    expect(handler.create?.({}, {}).success).toBe(false)
    expect(handler.create?.({}, { type: "unknown" }).success).toBe(false)
    expect(handler.create?.({}, { type: "caseTable" }).success).toBe(false)
    expect(handler.create?.({}, { type: "caseTable", dataContext: "unknown" }).success).toBe(false)
    expect(handler.create?.({}, { type: "caseCard" }).success).toBe(false)
    expect(handler.create?.({}, { type: "caseCard", dataContext: "unknown" }).success).toBe(false)

    // Create a table tile
    expect(documentContent.tileMap.size).toBe(0)
    const result = handler.create!({}, { type: "caseTable", dataContext: "data" })
    expect(result.success).toBe(true)
    expect(documentContent.tileMap.size).toBe(1)
    const resultValues = result.values as DIComponentInfo
    const tile = documentContent.tileMap.get(toV3Id(kCaseTableIdPrefix, resultValues.id!))!
    expect(tile).toBeDefined()
    expect(isCaseTableModel(tile.content)).toBe(true)
    expect((tile.content as ICaseTableModel).data?.id).toBe(dataset.id)

    // Get a table tile
    testGetComponent(tile, handler, (tTile, values) => {
      const { dataContext, horizontalScrollOffset } = values as V2CaseTable
      const tableContent = tile.content as ICaseTableModel
      expect(dataContext).toBe(tableContent.data?.name)
      expect(horizontalScrollOffset).toBe(tableContent._horizontalScrollOffset)
    })

    // Show a hidden table tile
    documentContent.toggleNonDestroyableTileVisibility(tile.id)
    expect(documentContent.isTileHidden(tile.id)).toBe(true)
    const result2 = handler.create!({}, { type: "caseTable", dataContext: "data" })
    expect(result2.success).toBe(true)
    expect(documentContent.tileMap.size).toBe(1)
    expect(documentContent.isTileHidden(tile.id)).toBe(false)

    // Create a case card when a table is showing
    const cardResult = handler.create!({}, { type: "caseCard", dataContext: "data" })
    expect(cardResult.success).toBe(true)
    expect(documentContent.tileMap.size).toBe(2)
    expect(documentContent.isTileHidden(tile.id)).toBe(true)
    const cardResultValues = cardResult.values as DIComponentInfo
    const cardTile = documentContent.tileMap.get(toV3Id(kCaseCardIdPrefix, cardResultValues.id!))!
    expect(cardTile).toBeDefined()
    expect(isCaseCardModel(cardTile.content)).toBe(true)
    expect((cardTile.content as ICaseCardModel).data?.id).toBe(dataset.id)
    expect(documentContent.isTileHidden(cardTile.id)).toBe(false)

    // Create a case card when no table exists for the dataset
    const { dataset: dataset2 } = setupTestDataset({ datasetName: "data2" })
    documentContent.createDataSet(getSnapshot(dataset2))
    const card2Result = handler.create!({}, { type: "caseCard", dataContext: "data2" })
    expect(card2Result.success).toBe(true)
    expect(documentContent.tileMap.size).toBe(3)
    const card2ResultValues = card2Result.values as DIComponentInfo
    const card2Tile = documentContent.tileMap.get(toV3Id(kCaseCardIdPrefix, card2ResultValues.id!))!
    expect(card2Tile).toBeDefined()
    expect(isCaseCardModel(card2Tile.content)).toBe(true)
    expect((card2Tile.content as ICaseCardModel).data?.id).toBe(dataset2.id)

    // Get a case card
    testGetComponent(cardTile, handler, (testTile, values) => {
      const { dataContext } = values as V2CaseCard
      expect(dataContext).toBe((testTile.content as ICaseCardModel).data?.name)
    })
  })

  it("create caseTable with no dataContext shows a table for the plugin's default data context", () => {
    // as Lab's interactives send after creating an unnamed data context and its items
    const defaultDataContextLink = { dataContextId: dataset.id, setDataContextId: jest.fn() }
    const result = handler.create!({ defaultDataContextLink }, { type: "caseTable" })
    expect(result.success).toBe(true)
    const tileId = toV3Id(kCaseTableIdPrefix, (result.values as DIComponentInfo).id!)
    const tile = documentContent.tileMap.get(tileId)!
    expect((tile.content as ICaseTableModel).data?.id).toBe(dataset.id)

    // asking again shows the same table rather than adding another
    const tileCount = documentContent.tileMap.size
    expect(handler.create!({ defaultDataContextLink }, { type: "caseTable" }).success).toBe(true)
    expect(documentContent.tileMap.size).toBe(tileCount)

    // a table the user closed is shown again, as in V2
    documentContent.toggleNonDestroyableTileVisibility(tileId)
    expect(documentContent.isTileHidden(tileId)).toBe(true)
    const result2 = handler.create!({ defaultDataContextLink }, { type: "caseTable" })
    expect((result2.values as DIComponentInfo).id).toBe(toV2Id(tileId))
    expect(documentContent.isTileHidden(tileId)).toBe(false)
    expect(documentContent.tileMap.size).toBe(tileCount)

    // a case card still needs its dataContext
    expect(handler.create!({ defaultDataContextLink }, { type: "caseCard" }).success).toBe(false)

    // a plugin with no default data context still needs a dataContext
    expect(handler.create!({}, { type: "caseTable" }).success).toBe(false)
  })

  it("update caseTable works", () => {
    const sharedDataSet = getSharedDataSets(documentContent)[0]
    const component = createOrShowTableOrCardForDataset(sharedDataSet, kCaseTableTileType)!
    const tableContent = component.content as ICaseTableModel

    expect(handler.update?.({}, { horizontalScrollOffset: 100 }).success).toBe(false)
    expect(handler.update?.({ component }).success).toBe(false)

    expect(tableContent._horizontalScrollOffset).toBe(0)
    expect(handler.update?.({ component }, { horizontalScrollOffset: 100 }).success).toBe(true)
    expect(tableContent._horizontalScrollOffset).toBe(100)
  })

  it("update caseTable isIndexHidden works", () => {
    const sharedDataSet = getSharedDataSets(documentContent)[0]
    const component = createOrShowTableOrCardForDataset(sharedDataSet, kCaseTableTileType)!
    const tableContent = component.content as ICaseTableModel

    // Initially undefined (not hidden)
    expect(tableContent.isIndexHidden).toBeUndefined()

    // Hide the index column
    expect(handler.update?.({ component }, { isIndexHidden: true }).success).toBe(true)
    expect(tableContent.isIndexHidden).toBe(true)

    // Show the index column
    expect(handler.update?.({ component }, { isIndexHidden: false }).success).toBe(true)
    expect(tableContent.isIndexHidden).toBe(false)

    // Hide again and verify get returns the value
    expect(handler.update?.({ component }, { isIndexHidden: true }).success).toBe(true)
    const getResult = handler.get?.({ component })
    expect(getResult?.success).toBe(true)
    expect((getResult?.values as V2CaseTable)?.isIndexHidden).toBe(true)
  })

  it("update common component properties works", () => {
    const graphTile = createTile("graph", kGraphIdPrefix)

    // Test updating name
    expect(graphTile.name).toBe("")
    expect(handler.update?.({ component: graphTile }, { name: "My Graph" }).success).toBe(true)
    expect(graphTile.name).toBe("My Graph")

    // Test updating title; empty text clears it so the tile falls back to its name
    expect(handler.update?.({ component: graphTile }, { title: "My Title" }).success).toBe(true)
    expect(graphTile.title).toBe("My Title")
    // an update without a title leaves it alone
    expect(handler.update?.({ component: graphTile }, { name: "My Graph" }).success).toBe(true)
    expect(graphTile.title).toBe("My Title")
    // a number is used as the title, as in V2; other values are ignored
    expect(handler.update?.({ component: graphTile }, { title: 0 } as any).success).toBe(true)
    expect(graphTile.title).toBe("0")
    expect(handler.update?.({ component: graphTile }, { title: "My Title" }).success).toBe(true)
    expect(handler.update?.({ component: graphTile }, { title: true } as any).success).toBe(true)
    expect(graphTile.title).toBe("My Title")
    expect(handler.update?.({ component: graphTile }, { title: "" }).success).toBe(true)
    expect(graphTile._title).toBeUndefined()
    expect(graphTile.title).toBe("My Graph")  // falls back to the name

    // cannotClose is stored as a boolean, as V2 read it
    expect(handler.update?.({ component: graphTile }, { cannotClose: 1 } as any).success).toBe(true)
    expect(graphTile.cannotClose).toBe(true)
    expect(handler.update?.({ component: graphTile }, { name: "My Graph" }).success).toBe(true)
    expect(graphTile.cannotClose).toBe(true)
    expect(handler.update?.({ component: graphTile }, { cannotClose: 0 } as any).success).toBe(true)
    expect(graphTile.cannotClose).toBe(false)

    // create also stores cannotClose as a boolean
    const result = handler.create?.({}, { type: "graph", cannotClose: 1 })
    expect(result?.success).toBe(true)
    const newTile = documentContent.tileMap.get(toV3Id(kGraphIdPrefix, (result?.values as DIComponentInfo).id!))
    expect(newTile?.cannotClose).toBe(true)

    // Test updating isResizable with boolean
    expect(graphTile._isResizable).toBeUndefined()
    expect(graphTile.isResizable).toEqual({ width: true, height: true })
    expect(handler.update?.({ component: graphTile }, { isResizable: false }).success).toBe(true)
    expect(graphTile._isResizable).toEqual({ width: false, height: false })
    expect(graphTile.isResizable).toEqual({ width: false, height: false })
    expect(handler.update?.({ component: graphTile }, { isResizable: true }).success).toBe(true)
    expect(graphTile._isResizable).toEqual({ width: true, height: true })
    expect(graphTile.isResizable).toEqual({ width: true, height: true })

    // Test updating isResizable with object
    expect(handler.update?.({ component: graphTile }, { isResizable: { width: true, height: false } }).success)
      .toBe(true)
    expect(graphTile._isResizable).toEqual({ width: true, height: false })
    expect(graphTile.isResizable).toEqual({ width: true, height: false })

    // Test that get returns the updated values
    const getResult = handler.get?.({ component: graphTile })
    expect(getResult?.success).toBe(true)
    expect((getResult?.values as any)?.name).toBe("My Graph")
    expect((getResult?.values as any)?.title).toBeUndefined()
    expect((getResult?.values as any)?.isResizable).toEqual({ width: true, height: false })
  })

  describe("notify", () => {
    it("returns error when component or values are missing", () => {
      expect(handler.notify?.({}).success).toBe(false)

      const graphTile = createTile("graph", kGraphIdPrefix)
      expect(handler.notify?.({ component: graphTile }).success).toBe(false)
    })

    it("autoScale works for graph tiles", () => {
      const graphTile = createTile("graph", kGraphIdPrefix)
      const rescaleSpy = jest.spyOn(graphTile.content as any, "rescale")

      expect(handler.notify?.({ component: graphTile }, { request: "autoScale" }).success).toBe(true)
      expect(rescaleSpy).toHaveBeenCalled()
      rescaleSpy.mockRestore()
    })

    it("autoScale works for map tiles", () => {
      const mapTile = createTile("map", kMapIdPrefix)
      const rescaleSpy = jest.spyOn(mapTile.content as any, "rescale")

      expect(handler.notify?.({ component: mapTile }, { request: "autoScale" }).success).toBe(true)
      // as the inspector's rescale button, an undoable fit labeled as V2's map.fitBounds
      expect(rescaleSpy).toHaveBeenCalledWith("DG.Undo.map.fitBounds", "DG.Redo.map.fitBounds")

      rescaleSpy.mockRestore()
    })

    it("autoScale works for case table tiles", () => {
      const sharedDataSet = getSharedDataSets(documentContent)[0]
      const tableTile = createOrShowTableOrCardForDataset(sharedDataSet, kCaseTableTileType)

      expect(isCaseTableModel(tableTile!.content)).toBe(true)

      const resizeAllColumnsSpy = jest.spyOn(caseTableUtils, "resizeAllColumns")
      expect(handler.notify?.({ component: tableTile }, { request: "autoScale" }).success).toBe(true)
      expect(resizeAllColumnsSpy).toHaveBeenCalledWith(tableTile!.content)

      resizeAllColumnsSpy.mockRestore()
    })

    it("autoScale returns error for unsupported component types", () => {
      const calcTile = createTile("calculator", kCalculatorIdPrefix)
      const result = handler.notify?.({ component: calcTile }, { request: "autoScale" })

      expect(result?.success).toBe(false)
    })

    it("select request works", () => {
      const graphTile = createTile("graph", kGraphIdPrefix)

      expect(handler.notify?.({ component: graphTile }, { request: "select" }).success).toBe(true)
      expect(uiState.focusedTile).toBe(graphTile.id)
    })
  })

  it("broadcasts a create notification with the new tile's id (regression: notify callback timing)", () => {
    // Bug 2 from CODAP-1231: `notify: createTileNotification(tile)` was evaluated
    // immediately when the options literal was constructed — at which point `tile`
    // was still undefined inside the actionFn closure. createTileNotification(undefined)
    // returns undefined, so plugin-created components fired no create notification.
    // The fix wraps it in a function: `notify: () => createTileNotification(tile)`,
    // so it runs AFTER applyModelChange's actionFn assigns `tile`.
    const broadcastSpy = jest.spyOn(documentContent, "broadcastMessage")

    const result = handler.create!({}, { type: "graph" })
    expect(result.success).toBe(true)
    const newId = (result.values as DIComponentInfo).id

    const createCall = broadcastSpy.mock.calls.find(([msg]) =>
      msg?.values?.operation === "create" &&
      msg?.values?.id === newId
    )
    expect(createCall).toBeDefined()

    broadcastSpy.mockRestore()
  })

  it("delete on a case table hides it and sends V2's `DG.TableView` delete with the dataset's title", () => {
    const sharedDataSet = getSharedDataSets(documentContent)[0]
    sharedDataSet.dataSet.setTitle("Mammal Data")
    const tableTile = createOrShowTableOrCardForDataset(sharedDataSet, kCaseTableTileType)!
    const broadcastSpy = jest.spyOn(documentContent, "broadcastMessage")

    expect(handler.delete?.({ component: tableTile }).success).toBe(true)
    expect(documentContent.isTileHidden(tableTile.id)).toBe(true)
    const deleteCalls = broadcastSpy.mock.calls.filter(([msg]) => msg?.values?.operation === "delete")
    expect(deleteCalls.map(([msg]) => msg.values)).toEqual([{
      operation: "delete", type: "DG.TableView", diType: "caseTable", id: toV2Id(tableTile.id),
      name: tableTile.name, title: "Mammal Data"
    }])

    broadcastSpy.mockRestore()
  })

  describe("excludes source plugin from broadcast (CODAP-1307)", () => {
    // Story Builder treats notifications about its own DI-API actions as document edits and
    // marks the current moment as unsaved. When resources.interactiveFrame is the requesting
    // plugin's tile, the create / update / delete handlers should pass excludeTileId so the
    // broadcast skips that tile.

    it("create passes excludeTileId from resources.interactiveFrame", () => {
      // Use any tile to stand in for the plugin's interactive frame — the handler only reads its id.
      const pluginTile = createTile("graph", kGraphIdPrefix)
      const broadcastSpy = jest.spyOn(documentContent, "broadcastMessage")

      const result = handler.create!({ interactiveFrame: pluginTile }, { type: "graph" })
      expect(result.success).toBe(true)
      const newId = (result.values as DIComponentInfo).id

      const createCall = broadcastSpy.mock.calls.find(([msg]) =>
        msg?.values?.operation === "create" && msg?.values?.id === newId
      )
      expect(createCall).toBeDefined()
      // 4th arg of broadcastMessage is excludeTileId
      expect(createCall?.[3]).toBe(pluginTile.id)

      broadcastSpy.mockRestore()
    })

    it("delete passes excludeTileId from resources.interactiveFrame", () => {
      const pluginTile = createTile("graph", kGraphIdPrefix)
      const targetTile = createTile("graph", kGraphIdPrefix)
      const broadcastSpy = jest.spyOn(documentContent, "broadcastMessage")

      const result = handler.delete?.({ interactiveFrame: pluginTile, component: targetTile })
      expect(result?.success).toBe(true)

      const deleteCall = broadcastSpy.mock.calls.find(([msg]) =>
        msg?.values?.operation === "delete"
      )
      expect(deleteCall).toBeDefined()
      expect(deleteCall?.[3]).toBe(pluginTile.id)

      broadcastSpy.mockRestore()
    })

    it("update on a different component passes excludeTileId from resources.interactiveFrame", () => {
      const pluginTile = createTile("graph", kGraphIdPrefix)
      const targetTile = createTile("graph", kGraphIdPrefix)
      const broadcastSpy = jest.spyOn(documentContent, "broadcastMessage")

      const result = handler.update?.({ interactiveFrame: pluginTile, component: targetTile }, { name: "Renamed" })
      expect(result?.success).toBe(true)

      const updateCall = broadcastSpy.mock.calls.find(([msg]) =>
        msg?.values?.operation === "update"
      )
      expect(updateCall).toBeDefined()
      expect(updateCall?.[3]).toBe(pluginTile.id)

      broadcastSpy.mockRestore()
    })

    it("update on self sends no notification (existing self-update suppression preserved)", () => {
      const tile = createTile("graph", kGraphIdPrefix)
      const broadcastSpy = jest.spyOn(documentContent, "broadcastMessage")

      const result = handler.update?.({ interactiveFrame: tile, component: tile }, { name: "Renamed" })
      expect(result?.success).toBe(true)

      const updateCall = broadcastSpy.mock.calls.find(([msg]) =>
        msg?.values?.operation === "update"
      )
      expect(updateCall).toBeUndefined()

      broadcastSpy.mockRestore()
    })
  })
})
