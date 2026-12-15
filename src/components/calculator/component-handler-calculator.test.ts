import { getSnapshot } from "mobx-state-tree"
import { DIComponentInfo } from "../../data-interactive/data-interactive-types"
import { diComponentHandler } from "../../data-interactive/handlers/component-handler"
import { testGetComponent } from "../../data-interactive/handlers/component-handler-test-utils"
import { setupTestDataset } from "../../test/dataset-test-utils"
import { Logger } from "../../lib/logger"
import { appState } from "../../models/app-state"
import { createCodapDocument } from "../../models/codap/create-codap-document"
import { toV2Id, toV3Id } from "../../utilities/codap-utils"
import { kCalculatorTileType } from "./calculator-defs"
import { isCalculatorModel } from "./calculator-model"
import { kCalculatorIdPrefix } from "./calculator-registration"

describe("DataInteractive ComponentHandler Calculator", () => {
  const handler = diComponentHandler
  const documentContent = appState.document.content!
  const { dataset } = setupTestDataset()
  documentContent.createDataSet(getSnapshot(dataset))

  it("create and get work", () => {
    // Create a calculator tile
    expect(documentContent.tileMap.size).toBe(0)
    const result = handler.create!({}, { type: "calculator", name: "calc" })
    expect(result.success).toBe(true)
    expect(documentContent.tileMap.size).toBe(1)
    const resultValues = result.values as DIComponentInfo
    const tile = documentContent.tileMap.get(toV3Id(kCalculatorIdPrefix, resultValues.id!))!
    expect(tile).toBeDefined()
    expect(tile.title).toBe("calc")
    expect(isCalculatorModel(tile.content)).toBe(true)

    // Delete hides the calculator tile
    expect(documentContent.isTileHidden(tile.id)).toBe(false)
    const deleteResult = handler.delete?.({ component: tile })
    expect(deleteResult?.success).toBe(true)
    expect(documentContent.tileMap.size).toBe(1)
    expect(documentContent.isTileHidden(tile.id)).toBe(true)

    // Show a hidden calculator tile
    const result2 = handler.create!({}, { type: "calculator" })
    expect(result2.success).toBe(true)
    expect(documentContent.tileMap.size).toBe(1)
    expect(documentContent.isTileHidden(tile.id)).toBe(false)
    const result2Values = result2.values as DIComponentInfo
    expect(result2Values.id).toBe(resultValues.id)

    // Creating a calculator that is showing leaves it showing and announces nothing
    const broadcastSpy = jest.spyOn(documentContent, "broadcastMessage")
    try {
      const result3 = handler.create!({}, { type: "calculator" })
      expect(result3).toEqual({ success: true, values: { id: resultValues.id, title: "calc", type: "calculator" } })
      expect(documentContent.isTileHidden(tile.id)).toBe(false)
      expect(broadcastSpy).not.toHaveBeenCalled()
    } finally {
      broadcastSpy.mockRestore()
    }

    testGetComponent(tile, handler)

    // Test update with common properties
    expect(tile.cannotClose).toBeUndefined()
    const updateResult = handler.update?.({ component: tile }, {
      title: "Updated Calculator",
      cannotClose: true
    })
    expect(updateResult?.success).toBe(true)
    expect(tile.title).toBe("Updated Calculator")
    expect(tile.cannotClose).toBe(true)

    // Calculator is a fixed-size component: isUserResizable and isResizable should be false
    expect(tile.isUserResizable).toBe(false)
    expect(tile.isResizable).toEqual({ width: false, height: false })

    // Setting _isResizable via API shouldn't make a fixed-size tile resizable
    expect(handler.update?.({ component: tile }, { isResizable: true }).success).toBe(true)
    expect(tile._isResizable).toEqual({ width: true, height: true })
    expect(tile.isResizable).toEqual({ width: false, height: false })
  })

  it("create leaves a calculator in a layout that can't hide it as it is, title included", async () => {
    // a mosaic document can't create tiles, so this one is loaded with its calculator
    const mosaicDocument = createCodapDocument(undefined, { layout: "mosaic" })
    const { content } = mosaicDocument
    content!.insertTileSnapshotInRow({ _title: "calc", content: { type: kCalculatorTileType } },
      content!.getRowByIndex(0)!)
    Logger.initializeLogger(appState.document)
    const loggerSpy = jest.spyOn(Logger, "log").mockImplementation(() => null)
    await appState.setDocument(getSnapshot(mosaicDocument))
    const mosaicContent = appState.document.content!
    const [tile] = mosaicContent.getTilesOfType(kCalculatorTileType)
    expect(mosaicContent.isTileHidden(tile.id)).toBe(false)
    const broadcastSpy = jest.spyOn(mosaicContent, "broadcastMessage")
    try {
      const result = handler.create!({}, { type: "calculator", title: "Renamed" })
      expect(result).toEqual({ success: true, values: { id: toV2Id(tile.id), title: "calc", type: "calculator" } })
      expect(mosaicContent.getTilesOfType(kCalculatorTileType)).toEqual([tile])
      expect(tile.title).toBe("calc")
      expect(broadcastSpy).not.toHaveBeenCalled()
    } finally {
      broadcastSpy.mockRestore()
      loggerSpy.mockRestore()
    }
  })
})
