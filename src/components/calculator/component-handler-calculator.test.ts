import { getSnapshot } from "mobx-state-tree"
import { DIComponentInfo } from "../../data-interactive/data-interactive-types"
import { diComponentHandler } from "../../data-interactive/handlers/component-handler"
import { testGetComponent } from "../../data-interactive/handlers/component-handler-test-utils"
import { setupTestDataset } from "../../test/dataset-test-utils"
import { appState } from "../../models/app-state"
import { toV3Id } from "../../utilities/codap-utils"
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
})
