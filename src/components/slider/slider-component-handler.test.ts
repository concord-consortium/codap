import { DIComponentInfo } from "../../data-interactive/data-interactive-types"
import { diComponentHandler } from "../../data-interactive/handlers/component-handler"
import { diGlobalHandler } from "../../data-interactive/handlers/global-handler"
import { appState } from "../../models/app-state"
import { toV3Id } from "../../utilities/codap-utils"
import { ISliderModel, isSliderModel } from "./slider-model"
import { kSliderIdPrefix } from "./slider-registration"
import { IDocumentContentModel } from "../../models/document/document-content"
import { Logger } from "../../lib/logger"
import { testGetComponent } from "../../data-interactive/handlers/component-handler-test-utils"
import { applySnapshot, getSnapshot } from "mobx-state-tree"
import { kSliderTileType } from "./slider-defs"
import { GlobalValueManager } from "../../models/global/global-value-manager"
import { setupSliderAndData } from "./slider-test-utils"

// The logger has to be initialized with a document before a new document
// can be created.
Logger.initializeLogger(appState.document)

function createGlobalValue(name: string, value: number) {
  const globalResult = diGlobalHandler.create!({}, {
    type: "global",
    name,
    value,
  })
  expect(globalResult.success).toBe(true)
  return name
}

describe("Slider ComponentHandler", () => {
  const handler = diComponentHandler
  let documentContent: IDocumentContentModel

  beforeEach(async () => {
    // Create a new document
    await appState.setDocument({type: "CODAP"})
    documentContent = appState.document.content!
  })

  test("get describes a bound range slider's type, attribute and range", async () => {
    const { dataSet, tile, slider } = await setupSliderAndData()
    slider.configureFromAttribute(dataSet, dataSet.attrFromName("a3")!.id)
    const values = handler.get!({ component: tile }).values as any
    expect(values).toMatchObject({
      type: "slider", sliderType: "visibility", dataContext: dataSet.name, attribute: "a3",
      lowValue: slider.rangeLow, highValue: slider.rangeHigh, value: slider.rangeLow
    })
  })

  test("create slider without a global", () => {
    expect(documentContent.tileMap.size).toBe(0)

    const result = handler.create!({}, { type: "slider" })
    // TODO: is this correct? Without a global value, should the slider be created?
    expect(result.success).toBe(true)
    expect(documentContent.tileMap.size).toBe(1)

    const resultValues = result.values as DIComponentInfo
    const tile = documentContent.tileMap.get(toV3Id(kSliderIdPrefix, resultValues.id!))!
    expect(tile).toBeDefined()
    expect(isSliderModel(tile.content)).toBe(true)
  })

  test("cannot create slider with a globalValue that doesn't exist", () => {
    expect(documentContent.tileMap.size).toBe(0)

    const result = handler.create!({}, {
      type: "slider",
      globalValueName: "nonexistentGlobalValue",
    })

    expect(result.success).toBe(false)
    if (result.success) {
      throw new Error("Expected result to be unsuccessful")
    }
    expect(result.values!.error).toBeDefined()
    expect(documentContent.tileMap.size).toBe(0)
  })

  test("create slider and check defaults", () => {
    expect(documentContent.tileMap.size).toBe(0)
    const globalValueName = createGlobalValue("testGlobalValue", 1)

    const result = handler.create!({}, {
      type: "slider",
      globalValueName,
    })
    expect(result.success).toBe(true)
    expect(documentContent.tileMap.size).toBe(1)
    const resultValues = result.values as DIComponentInfo
    const tile = documentContent.tileMap.get(toV3Id(kSliderIdPrefix, resultValues.id!))!
    expect(tile).toBeDefined()
    if (!isSliderModel(tile.content)) {
      throw new Error("Expected tile content to be a slider model")
    }
    const sliderModel = tile.content
    expect(sliderModel.globalValue.name).toBe(globalValueName)
    expect(sliderModel.globalValue.value).toBe(1)

    // Check default values
    const snapshot = getSnapshot(sliderModel)
    expect(snapshot).toMatchObject({
      type: kSliderTileType,
      globalValue: expect.stringMatching(/GLOB.*/),
      axis: {
        min: -0.5,
        max: 11.5,
        place: "bottom",
      },
      animationDirection: "lowToHigh",
      animationMode: "onceOnly",
      scaleType: "numeric",
      dateMultipleOfUnit: "day",
      multipleOf: undefined,
    })
  })

  test("created slider roundtrips with non-default values", () => {
    expect(documentContent.tileMap.size).toBe(0)
    const globalValueName = createGlobalValue("testGlobalValue", 1)

    const sliderCreationObject = {
      type: "slider",
      globalValueName,
      lowerBound: -100,
      upperBound: 100,
      animationDirection: 0,
      animationMode: 0,
      animationRate: 1,
      scaleType: "date",
      dateMultipleOfUnit: "month",
      multipleOf: 1,
    }
    const result = handler.create!({}, sliderCreationObject)
    expect(result.success).toBe(true)
    expect(documentContent.tileMap.size).toBe(1)
    const resultValues = result.values as DIComponentInfo
    const tile = documentContent.tileMap.get(toV3Id(kSliderIdPrefix, resultValues.id!))!
    expect(tile).toBeDefined()
    const sliderModel = tile.content
    if (!isSliderModel(sliderModel)) {
      throw new Error("Expected tile content to be a slider model")
    }
    expect(sliderModel.globalValue.name).toBe(globalValueName)
    expect(sliderModel.globalValue.value).toBe(1)
    expect(sliderModel.axis.type).toBe("date")
    expect(sliderModel.axis.min).toBe(-100)
    expect(sliderModel.axis.max).toBe(100)
    expect(sliderModel.animationDirection).toBe("backAndForth")
    expect(sliderModel.animationMode).toBe("nonStop")
    expect(sliderModel.animationRate).toBe(1)
    expect(sliderModel.dateMultipleOfUnit).toBe("month")
    expect(sliderModel.multipleOf).toBe(1)
    expect(sliderModel.scaleType).toBe("date")

    testGetComponent(tile, handler, (_ignored, values) => {
      // Check the values are round tripped correctly
      expect(values).toMatchObject(sliderCreationObject)
    })
  })

  test("create slider with invalid values", () => {
    expect(documentContent.tileMap.size).toBe(0)
    const globalValueName = createGlobalValue("testGlobalValue", 1)
    const result = handler.create!({}, {
      type: "slider",
      globalValueName,
      dateMultipleOfUnit: "invalidUnit",
    })
    expect(result.success).toBe(false)
    if (result.success) {
      throw new Error("Expected result to be unsuccessful")
    }
    expect(result.values!.error).toBeDefined()
    expect(documentContent.tileMap.size).toBe(0)

    const result2 = handler.create!({}, {
      type: "slider",
      globalValueName,
      scaleType: "invalidScaleType",
    })
    expect(result2.success).toBe(false)
    if (result2.success) {
      throw new Error("Expected result to be unsuccessful")
    }
    expect(result2.values!.error).toBeDefined()
    expect(documentContent.tileMap.size).toBe(0)

    const result3 = handler.create!({}, {
      type: "slider",
      globalValueName,
      animationDirection: -1,
    })
    expect(result3.success).toBe(false)
    if (result3.success) {
      throw new Error("Expected result to be unsuccessful")
    }
    expect(result3.values!.error).toBeDefined()
    expect(documentContent.tileMap.size).toBe(0)

    const result4 = handler.create!({}, {
      type: "slider",
      globalValueName,
      animationMode: -1,
    })
    expect(result4.success).toBe(false)
    if (result4.success) {
      throw new Error("Expected result to be unsuccessful")
    }
    expect(result4.values!.error).toBeDefined()
    expect(documentContent.tileMap.size).toBe(0)

    for (const multipleOf of ["abc", "", "Infinity", true, {}, [3], NaN, Infinity]) {
      expect(handler.create!({}, { type: "slider", globalValueName, multipleOf } as any))
        .toEqual({ success: false, values: { error: "multipleOf must be a number." } })
      expect(documentContent.tileMap.size).toBe(0)
    }
    // refused even without a global, though a well-formed multipleOf is then ignored
    expect(handler.create!({}, { type: "slider", multipleOf: "abc" } as any))
      .toEqual({ success: false, values: { error: "multipleOf must be a number." } })
    expect(documentContent.tileMap.size).toBe(0)
  })

  test("create accepts a multipleOf sent as text that reads as a number, as for value", () => {
    const globalValueName = createGlobalValue("testGlobalValue", 1)
    const result = handler.create!({}, { type: "slider", globalValueName, multipleOf: "0.5" })
    expect(result.success).toBe(true)
    const tile = documentContent.tileMap.get(toV3Id(kSliderIdPrefix, (result.values as DIComponentInfo).id!))!
    const sliderModel = tile.content
    if (!isSliderModel(sliderModel)) {
      throw new Error("Expected tile content to be a slider model")
    }
    expect(sliderModel.multipleOf).toBe(0.5)
    expect(handler.update!({ component: tile }, { value: 1.3 }).success).toBe(true)
    expect(sliderModel.globalValue.value).toBe(1.5)
  })

  test("a negative multipleOf is taken as positive on create, as on update", () => {
    const globalValueName = createGlobalValue("testGlobalValue", 1)
    const result = handler.create!({}, { type: "slider", globalValueName, multipleOf: -0.5 })
    expect(result.success).toBe(true)
    const tile = documentContent.tileMap.get(toV3Id(kSliderIdPrefix, (result.values as DIComponentInfo).id!))!
    const sliderModel = tile.content
    if (!isSliderModel(sliderModel)) {
      throw new Error("Expected tile content to be a slider model")
    }
    expect(sliderModel.multipleOf).toBe(0.5)
    expect(handler.update!({ component: tile }, { value: 1.25 }).success).toBe(true)
    expect(sliderModel.globalValue.value).toBe(1.5)

    // a slider saved with a negative multipleOf rounds as if it were positive
    applySnapshot(sliderModel, { ...getSnapshot(sliderModel), multipleOf: -0.5 })
    expect(handler.update!({ component: tile }, { value: 2.25 }).success).toBe(true)
    expect(sliderModel.globalValue.value).toBe(2.5)
  })

  test("update slider with most values", () => {
    expect(documentContent.tileMap.size).toBe(0)
    const globalValueName = createGlobalValue("testGlobalValue", 1)
    const result = handler.create!({}, {
      type: "slider",
      globalValueName,
    })
    expect(result.success).toBe(true)
    expect(documentContent.tileMap.size).toBe(1)

    const resultValues = result.values as DIComponentInfo
    const tile = documentContent.tileMap.get(toV3Id(kSliderIdPrefix, resultValues.id!))!
    expect(tile).toBeDefined()
    const sliderModel = tile.content
    if (!isSliderModel(sliderModel)) {
      throw new Error("Expected tile content to be a slider model")
    }

    const updateResult = handler.update!({ component: tile }, {
      lowerBound: -100,
      upperBound: 100,
      animationDirection: 0,
      animationMode: 0,
      animationRate: 1,
      scaleType: "date",
      dateMultipleOfUnit: "month",
      multipleOf: 1,
    })
    expect(updateResult.success).toBe(true)
    expect(documentContent.tileMap.size).toBe(1)

    // TODO: check these values
    // const updatedResultValues = updateResult.values as DIComponentInfo

    expect(getSnapshot(sliderModel)).toMatchObject({
      type: kSliderTileType,
      globalValue: expect.stringMatching(/GLOB.*/),
      axis: {
        type: "date",
        min: -100,
        max: 100,
        place: "bottom",
      },
      animationDirection: "backAndForth",
      animationMode: "nonStop",
      scaleType: "date",
      dateMultipleOfUnit: "month",
      multipleOf: 1,
    })
  })

  test("update sets a date range slider's width unit, which get reports, and refuses an unknown unit", () => {
    const globalValueName = createGlobalValue("testGlobalValue", 1)
    const result = handler.create!({}, { type: "slider", globalValueName, scaleType: "date" })
    const tile = documentContent.tileMap.get(toV3Id(kSliderIdPrefix, (result.values as DIComponentInfo).id!))!
    const sliderModel = tile.content
    if (!isSliderModel(sliderModel)) throw new Error("Expected tile content to be a slider model")
    sliderModel.setSliderType("visibility")
    expect(handler.update!({ component: tile }, { rangeWidthUnit: "hour" } as any).success).toBe(true)
    expect(sliderModel.rangeWidthUnit).toBe("hour")
    expect(handler.update!({ component: tile }, { rangeWidthUnit: "millisecond" } as any).success).toBe(false)
    expect(sliderModel.rangeWidthUnit).toBe("hour")
    testGetComponent(tile, handler, (_ignored, values) => {
      expect(values).toMatchObject({ rangeWidthUnit: "hour" })
    })
  })

  test("update slider value", () => {
    expect(documentContent.tileMap.size).toBe(0)
    const globalValueName = createGlobalValue("testGlobalValue", 5)
    const result = handler.create!({}, {
      type: "slider",
      globalValueName,
    })
    expect(result.success).toBe(true)
    const resultValues = result.values as DIComponentInfo
    const tile = documentContent.tileMap.get(toV3Id(kSliderIdPrefix, resultValues.id!))!
    expect(tile).toBeDefined()
    const sliderModel = tile.content
    if (!isSliderModel(sliderModel)) {
      throw new Error("Expected tile content to be a slider model")
    }
    expect(sliderModel.globalValue.value).toBe(5)

    // Update the value
    const updateResult = handler.update!({ component: tile }, { value: 10 })
    expect(updateResult.success).toBe(true)
    expect(sliderModel.globalValue.value).toBe(10)

    // Update value along with other properties
    const updateResult2 = handler.update!({ component: tile }, {
      value: 25,
      lowerBound: 0,
      upperBound: 50,
    })
    expect(updateResult2.success).toBe(true)
    expect(sliderModel.globalValue.value).toBe(25)
    expect(sliderModel.axis.min).toBe(0)
    expect(sliderModel.axis.max).toBe(50)

    // as in v2, the value is rounded to multipleOf, but not kept within the axis
    expect(handler.update!({ component: tile }, { multipleOf: 0.5, value: 1.3 }).success).toBe(true)
    expect(sliderModel.globalValue.value).toBe(1.5)
    expect(handler.update!({ component: tile }, { value: 99.8 }).success).toBe(true)
    expect(sliderModel.globalValue.value).toBe(100)
    // with no "multiple of" setting, the value is used as sent
    sliderModel.setMultipleOf(0)
    expect(handler.update!({ component: tile }, { value: 25.3 }).success).toBe(true)
    expect(sliderModel.globalValue.value).toBe(25.3)
    // sending only multipleOf rounds the current value, as v2 did when the setting changed
    expect(handler.update!({ component: tile }, { multipleOf: 0.5 }).success).toBe(true)
    expect(sliderModel.globalValue.value).toBe(25.5)
    // a negative multipleOf is taken as positive, as in the inspector
    expect(handler.update!({ component: tile }, { multipleOf: -0.5, value: 1.25 }).success).toBe(true)
    expect(sliderModel.multipleOf).toBe(0.5)
    expect(sliderModel.globalValue.value).toBe(1.5)
    // a value whose rounding overflows is used as sent
    expect(handler.update!({ component: tile }, { value: 1e308 }).success).toBe(true)
    expect(sliderModel.globalValue.value).toBe(1e308)
    // a multipleOf that isn't a finite number is refused before anything changes
    for (const multipleOf of ["abc", "", "Infinity", true, {}, [3], NaN, Infinity]) {
      expect(handler.update!({ component: tile }, { multipleOf, value: 7, upperBound: 99, lowerBound: 1 } as any))
        .toEqual({ success: false, values: { error: "multipleOf must be a number." } })
      expect(sliderModel.multipleOf).toBe(0.5)
      expect(sliderModel.globalValue.value).toBe(1e308)
      expect(sliderModel.axis.max).toBe(50)
    }
    // text that reads as a number is accepted, as for value, and stored as a number
    expect(handler.update!({ component: tile }, { multipleOf: " -2 ", value: 6.9 } as any).success).toBe(true)
    expect(sliderModel.multipleOf).toBe(2)
    expect(sliderModel.globalValue.value).toBe(6)
    sliderModel.setMultipleOf(0)
    handler.update!({ component: tile }, { value: 25 })

    // Verify get returns the updated value
    const getResult = handler.get!({ component: tile })
    expect(getResult.success).toBe(true)
    expect((getResult.values as any).value).toBe(25)

    // numeric text is read as a number, as update global does
    expect(handler.update!({ component: tile }, { value: "3" } as any).success).toBe(true)
    expect(sliderModel.globalValue.value).toBe(3)
    // anything else is refused before the other values are applied
    for (const value of [false, "", "abc"]) {
      const refused = handler.update!({ component: tile }, { value, upperBound: 99, lowerBound: 1 })
      expect(refused).toEqual({ success: false, values: { error: "global values must be numbers" } })
      expect(sliderModel.globalValue.value).toBe(3)
      expect(sliderModel.axis.max).toBe(50)
    }

    // a refused update changes nothing, the generic properties sent with it included, and sends no notification
    const broadcastSpy = jest.spyOn(documentContent, "broadcastMessage")
    const refusals: [Record<string, unknown>, string][] = [
      [{ multipleOf: "abc" }, "multipleOf must be a number."],
      [{ value: "abc" }, "global values must be numbers"],
      [{ scaleType: "bogus" }, "Unsupported scaleType bogus"],
      [{ animationDirection: 9 }, "Unsupported animationDirection 9"],
      [{ lowerBound: Infinity }, "lowerBound must be a number."],
      [{ upperBound: NaN }, "upperBound must be a number."],
      [{ upperBound: "abc" }, "upperBound must be a number."],
      [{ animationRate: 0 }, "animationRate must be a number other than 0."],
      [{ animationRate: -Infinity }, "animationRate must be a number other than 0."]
    ]
    for (const [values, error] of refusals) {
      broadcastSpy.mockClear()
      const before = getSnapshot(tile)
      const globalValue = sliderModel.globalValue.value
      const refused = handler.update!({ component: tile }, { title: "Renamed", cannotClose: true, ...values })
      expect(refused).toEqual({ success: false, values: { error } })
      expect(getSnapshot(tile)).toEqual(before)
      expect(sliderModel.globalValue.value).toBe(globalValue)
      expect(broadcastSpy).not.toHaveBeenCalled()
    }
    broadcastSpy.mockRestore()
  })

  test("create and update take bounds and an animation rate only as finite numbers", () => {
    const globalValueName = createGlobalValue("boundedGlobal", 1)
    // a bound that isn't finite would be saved as null, and the document would then fail to load
    for (const values of [{ lowerBound: Infinity, upperBound: 10 }, { lowerBound: 0, upperBound: NaN },
                          { lowerBound: "abc", upperBound: 10 }, { animationRate: 0 }, { animationRate: NaN }]) {
      const tileCount = documentContent.tileMap.size
      expect(handler.create!({}, { type: "slider", globalValueName, ...values } as any).success).toBe(false)
      expect(documentContent.tileMap.size).toBe(tileCount)
    }

    // numeric text is read as a number, as for value, and a negative rate is taken as positive
    const result = handler.create!({}, {
      type: "slider", globalValueName, lowerBound: "-5", upperBound: " 20 ", animationRate: -3
    } as any)
    expect(result.success).toBe(true)
    const tile = documentContent.tileMap.get(toV3Id(kSliderIdPrefix, (result.values as DIComponentInfo).id!))!
    const sliderModel = tile.content as ISliderModel
    expect(sliderModel.axis.min).toBe(-5)
    expect(sliderModel.axis.max).toBe(20)
    expect(sliderModel.animationRate).toBe(3)

    expect(handler.update!({ component: tile }, { lowerBound: "1", upperBound: 9, animationRate: "2" } as any).success)
      .toBe(true)
    expect(sliderModel.axis.min).toBe(1)
    expect(sliderModel.axis.max).toBe(9)
    expect(sliderModel.animationRate).toBe(2)
  })

  test("update global rounds to the multipleOf of the slider showing it, as in v2", () => {
    const globalValueName = createGlobalValue("roundedGlobal", 1)
    const otherName = createGlobalValue("unroundedGlobal", 1)
    const result = handler.create!({}, {
      type: "slider", globalValueName, multipleOf: 0.5, lowerBound: 0, upperBound: 10
    })
    expect(result.success).toBe(true)
    const globalManager = documentContent.getFirstSharedModelByType(GlobalValueManager)!
    const global = globalManager.getValueByName(globalValueName)!
    const other = globalManager.getValueByName(otherName)!

    // a value that changes clears what can be redone
    const changeSpy = jest.spyOn(appState.document, "applyModelChange")
    expect(diGlobalHandler.update!({ global }, { value: 1.3 }).success).toBe(true)
    expect(global.value).toBe(1.5)
    expect(changeSpy).toHaveBeenLastCalledWith(expect.any(Function), expect.objectContaining({ keepRedo: false }))
    // rounded but not kept within the axis, as in v2
    expect(diGlobalHandler.update!({ global }, { value: 99.8 }).success).toBe(true)
    expect(global.value).toBe(100)
    // a value that rounds to the current one leaves what can be redone
    expect(diGlobalHandler.update!({ global }, { value: 100.1 }).success).toBe(true)
    expect(global.value).toBe(100)
    expect(changeSpy).toHaveBeenLastCalledWith(expect.any(Function), expect.objectContaining({ keepRedo: true }))
    changeSpy.mockRestore()
    // a global no slider shows is stored as sent
    expect(diGlobalHandler.update!({ global: other }, { value: 1.3 }).success).toBe(true)
    expect(other.value).toBe(1.3)
  })

  test("update slider with a global value", () => {
    expect(documentContent.tileMap.size).toBe(0)
    const globalValueName = createGlobalValue("testGlobalValue", 1)
    const result = handler.create!({}, {
      type: "slider",
      globalValueName,
    })
    expect(result.success).toBe(true)
    expect(documentContent.tileMap.size).toBe(1)
    const resultValues = result.values as DIComponentInfo
    const tile = documentContent.tileMap.get(toV3Id(kSliderIdPrefix, resultValues.id!))!
    expect(tile).toBeDefined()
    const sliderModel = tile.content
    if (!isSliderModel(sliderModel)) {
      throw new Error("Expected tile content to be a slider model")
    }
    expect(sliderModel.globalValue.name).toBe(globalValueName)
    expect(sliderModel.globalValue.value).toBe(1)

    const newGlobalValueName = createGlobalValue("newTestGlobalValue", 2)
    const updateResult = handler.update!({ component: tile }, {
      globalValueName: newGlobalValueName,
    })
    expect(updateResult.success).toBe(true)
    expect(documentContent.tileMap.size).toBe(1)
    expect(sliderModel.globalValue.name).toBe(newGlobalValueName)
    expect(sliderModel.globalValue.value).toBe(2)
  })
  test("update slider without values", () => {
    expect(documentContent.tileMap.size).toBe(0)
    const globalValueName = createGlobalValue("testGlobalValue", 1)
    const sliderCreationObject = {
      type: "slider",
      globalValueName,
      lowerBound: -100,
      upperBound: 100,
      animationDirection: 0,
      animationMode: 0,
      animationRate: 1,
      scaleType: "date",
      dateMultipleOfUnit: "month",
      multipleOf: 1,
    }
    const result = handler.create!({}, sliderCreationObject)
    expect(result.success).toBe(true)
    expect(documentContent.tileMap.size).toBe(1)
    const resultValues = result.values as DIComponentInfo
    const tile = documentContent.tileMap.get(toV3Id(kSliderIdPrefix, resultValues.id!))!
    expect(tile).toBeDefined()
    const sliderModel = tile.content
    if (!isSliderModel(sliderModel)) {
      throw new Error("Expected tile content to be a slider model")
    }

    const updateResult = handler.update!({ component: tile }, {
      title: "newTitle",
    })
    expect(updateResult.success).toBe(true)
    expect(documentContent.tileMap.size).toBe(1)

    expect(tile.title).toBe("newTitle")

    const snapshot = getSnapshot(sliderModel)
    expect(snapshot).toMatchObject({
      type: kSliderTileType,
      globalValue: expect.stringMatching(/GLOB.*/),
      axis: {
        type: "date",
        min: -100,
        max: 100,
        place: "bottom",
      },
      animationDirection: "backAndForth",
      animationMode: "nonStop",
      scaleType: "date",
      dateMultipleOfUnit: "month",
      multipleOf: 1,
    })
  })

  test("update slider with a non-existent global value", () => {
    expect(documentContent.tileMap.size).toBe(0)
    const globalValueName = createGlobalValue("testGlobalValue", 1)
    const result = handler.create!({}, {
      type: "slider",
      globalValueName,
    })
    expect(result.success).toBe(true)
    expect(documentContent.tileMap.size).toBe(1)
    const resultValues = result.values as DIComponentInfo
    const tile = documentContent.tileMap.get(toV3Id(kSliderIdPrefix, resultValues.id!))!
    expect(tile).toBeDefined()
    const sliderModel = tile.content
    if (!isSliderModel(sliderModel)) {
      throw new Error("Expected tile content to be a slider model")
    }
    expect(sliderModel.globalValue.name).toBe(globalValueName)
    expect(sliderModel.globalValue.value).toBe(1)
    const updateResult = handler.update!({ component: tile }, {
      globalValueName: "nonexistentGlobalValue",
    })
    expect(updateResult.success).toBe(false)
    if (updateResult.success) {
      throw new Error("Expected result to be unsuccessful")
    }
    expect(updateResult.values!.error).toBeDefined()
    expect(documentContent.tileMap.size).toBe(1)
    expect(sliderModel.globalValue.name).toBe(globalValueName)
    expect(sliderModel.globalValue.value).toBe(1)
  })

  test("cannot create multiple sliders with the same globalValue", () => {
    expect(documentContent.tileMap.size).toBe(0)
    const globalValueName = createGlobalValue("testGlobalValue", 1)

    const result = handler.create!({}, {
      type: "slider",
      globalValueName,
    })
    expect(result.success).toBe(true)
    expect(documentContent.tileMap.size).toBe(1)

    const duplicateResult = handler.create!({}, {
      type: "slider",
      globalValueName,
    })
    expect(duplicateResult.success).toBe(false)
    if (duplicateResult.success) {
      throw new Error("Expected result to be unsuccessful")
    }
    expect(duplicateResult.values!.error).toBeDefined()
    expect(documentContent.tileMap.size).toBe(1)
  })

  test("cannot update a slider to have the same globalValue as another slider", () => {
    expect(documentContent.tileMap.size).toBe(0)
    const globalValueName = createGlobalValue("testGlobalValue", 1)
    const result = handler.create!({}, {
      type: "slider",
      globalValueName,
    })
    expect(result.success).toBe(true)
    expect(documentContent.tileMap.size).toBe(1)

    const globalValueName2 = createGlobalValue("testGlobalValue2", 1)
    const result2 = handler.create!({}, {
      type: "slider",
      globalValueName: globalValueName2,
    })
    expect(result2.success).toBe(true)
    expect(documentContent.tileMap.size).toBe(2)

    const resultValues2 = result2.values as DIComponentInfo
    const tile = documentContent.tileMap.get(toV3Id(kSliderIdPrefix, resultValues2.id!))!
    const result3 = handler.update!({ component: tile }, {
      globalValueName,
    })
    expect(result3.success).toBe(false)
    if (result3.success) {
      throw new Error("Expected result to be unsuccessful")
    }
    expect(result3.values!.error).toBeDefined()
  })


  test("delete slider", () => {
    expect(documentContent.tileMap.size).toBe(0)
    const globalValueName = createGlobalValue("testGlobalValue", 1)

    const result = handler.create!({}, {
      type: "slider",
      globalValueName,
    })
    expect(result.success).toBe(true)
    expect(documentContent.tileMap.size).toBe(1)
    const resultValues = result.values as DIComponentInfo
    const tile = documentContent.tileMap.get(toV3Id(kSliderIdPrefix, resultValues.id!))!

    const deleteResult = handler.delete!({ component: tile })
    expect(deleteResult.success).toBe(true)
    expect(documentContent.tileMap.size).toBe(0)
  })
})
