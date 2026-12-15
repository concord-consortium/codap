import { getSnapshot } from "mobx-state-tree"
import { V2Map } from "../../data-interactive/data-interactive-component-types"
import { DIComponentInfo } from "../../data-interactive/data-interactive-types"
import { diComponentHandler } from "../../data-interactive/handlers/component-handler"
import { testGetComponent } from "../../data-interactive/handlers/component-handler-test-utils"
import { setupTestDataset } from "../../test/dataset-test-utils"
import { appState } from "../../models/app-state"
import { DataSet } from "../../models/data/data-set"
import { ISharedModel } from "../../models/shared/shared-model"
import { toV3Id } from "../../utilities/codap-utils"
import { kMapIdPrefix } from "./map-defs"
import "./map-registration"
import { IMapContentModel, isMapContentModel } from "./models/map-content-model"
import { IMapLayerModel } from "./models/map-layer-model"


describe("DataInteractive ComponentHandler Map", () => {
  const handler = diComponentHandler
  const documentContent = appState.document.content!
  const { dataset } = setupTestDataset()
  documentContent.createDataSet(getSnapshot(dataset))

  it("create and get map work", async () => {
    // Create a map tile with no options
    expect(documentContent.tileMap.size).toBe(0)
    const vanillaResult = handler.create!({}, { type: "map" })
    expect(vanillaResult.success).toBe(true)
    expect(documentContent.tileMap.size).toBe(1)
    const vanillaResultValues = vanillaResult.values as DIComponentInfo
    const vanillaTile = documentContent.tileMap.get(toV3Id(kMapIdPrefix, vanillaResultValues.id!))!
    expect(vanillaTile).toBeDefined()
    expect(isMapContentModel(vanillaTile.content)).toBe(true)

    // Delete a map tile
    const deleteResult = handler.delete!({ component: vanillaTile })
    expect(deleteResult.success).toBe(true)
    expect(documentContent.tileMap.size).toBe(0)

    // Create a map with options
    const result = handler.create!({}, {
      type: "map", title: "map2024", cannotClose: true, center: [20, 24], zoom: 3, legendAttributeName: "a1"
    })
    expect(result.success).toBe(true)
    expect(documentContent.tileMap.size).toBe(1)
    const resultValues = result.values as DIComponentInfo
    const tile = documentContent.tileMap.get(toV3Id(kMapIdPrefix, resultValues.id!))!
    expect(tile).toBeDefined()
    expect(isMapContentModel(tile.content)).toBe(true)
    const tileContent = tile.content as IMapContentModel
    expect(tile.cannotClose).toBe(true)
    expect(tile.title).toBe("map2024")
    expect(tileContent.center.lat).toBe(20)
    expect(tileContent.center.lng).toBe(24)
    expect(tileContent.zoom).toBe(3)
    // TODO Layers are not being set up properly in the test. Figure out how to set them up so
    // the legend attribute gets properly assigned. Probably only one of the following two checks will be necessary.
    // expect(tileContent.dataConfiguration?.attributeDescriptionForRole("legend")?.attributeID).toBe(a1.id)
    // expect(tileContent.layers.find(layer => layer.dataConfiguration.attributeID("legend") === a1.id)).toBeDefined()

    testGetComponent(tile, handler, (mapTile, values) => {
      const { dataContext } = values as V2Map
      expect(dataContext).toBe((mapTile.content as IMapContentModel).datasetsArray[0]?.name)
    })

    const updateResult = handler.update!({ component: tile }, {
      center: [30, 34], zoom: 4, legendAttributeName: "a2"
    })
    expect(updateResult.success).toBe(true)
    expect(tileContent.center.lat).toBe(30)
    expect(tileContent.center.lng).toBe(34)
    expect(tileContent.zoom).toBe(4)
    // TODO Test that the legend attribute is updated. See above TODO for more details.
    // expect(tileContent.dataConfiguration?.attributeDescriptionForRole("legend")?.attributeID).toBe("a2")

    // Can update just the zoom without modifying the center
    const updateResult2 = handler.update!({ component: tile }, { zoom: 5 })
    expect(updateResult2.success).toBe(true)
    expect(tileContent.center.lat).toBe(30)
    expect(tileContent.center.lng).toBe(34)
    expect(tileContent.zoom).toBe(5)
  })

  it("get reports the data context of the map's first layer", () => {
    const sharedDataSets: ISharedModel[] = []
    const createPlaces = (name: string) => {
      const _dataSet = DataSet.create({ name })
      ;["lat", "long"].forEach(attrName => _dataSet.addAttribute({ name: attrName }))
      const { sharedDataSet } = documentContent.createDataSet(getSnapshot(_dataSet))
      sharedDataSets.push(sharedDataSet)
      sharedDataSet.dataSet.addCases([{ lat: 42, long: -71 }], { canonicalize: true })
      return sharedDataSet.dataSet
    }
    const createMap = () => {
      const result = handler.create!({}, { type: "map" })
      expect(result.success).toBe(true)
      return documentContent.tileMap.get(toV3Id(kMapIdPrefix, (result.values as DIComponentInfo).id!))!
    }
    const getDataContext = (mapTile: ReturnType<typeof createMap>) =>
      (handler.get!({ component: mapTile }).values as V2Map).dataContext

    const towns = createPlaces("towns")
    const tile = createMap()
    expect((tile.content as IMapContentModel).datasetsArray).toEqual([towns])
    expect(getDataContext(tile)).toBe("towns")

    // a map showing two data sets, one per layer, reports the first
    const stations = createPlaces("stations")
    const tile2 = createMap()
    expect((tile2.content as IMapContentModel).datasetsArray).toEqual([towns, stations])
    expect(getDataContext(tile2)).toBe("towns")

    // with a legend on the second layer, it reports that layer's data set with it, which create accepts
    stations.addAttribute({ name: "kind" })
    expect(handler.update!({ component: tile2 }, { legendAttributeName: "kind" }).success).toBe(true)
    const values2 = handler.get!({ component: tile2 }).values as V2Map
    expect(values2).toMatchObject({ dataContext: "stations", legendAttributeName: "kind" })
    const clone = handler.create!({}, { type: "map", dataContext: values2.dataContext,
      legendAttributeName: values2.legendAttributeName })
    expect(clone.success).toBe(true)
    const tile3 = documentContent.tileMap.get(toV3Id(kMapIdPrefix, (clone.values as DIComponentInfo).id!))!
    // with that layer hidden, there's no legend to report, so it reports the first data set again
    const stationsLayer = (tile2.content as IMapContentModel).layers
      .find(layer => layer.data === stations) as IMapLayerModel
    stationsLayer.setVisibility(false)
    expect(handler.get!({ component: tile2 }).values).toMatchObject({ dataContext: "towns",
      legendAttributeName: undefined })
    // with both layers showing a legend, it reports the first
    stationsLayer.setVisibility(true)
    towns.addAttribute({ name: "kind" })
    expect(handler.update!({ component: tile2 }, { legendAttributeName: "kind" }).success).toBe(true)
    expect(handler.get!({ component: tile2 }).values).toMatchObject({ dataContext: "towns",
      legendAttributeName: "kind" })

    // remove the data sets and maps, so later maps don't show them
    documentContent.removeSharedModelsAndTiles(sharedDataSets, [tile, tile2, tile3])
  })

  it("get reports center, zoom, legend attribute and geoRaster, which update sets", () => {
    const _dataSet = DataSet.create({ name: "sites" })
    ;["lat", "long", "kind"].forEach(attrName => _dataSet.addAttribute({ name: attrName }))
    const { sharedDataSet } = documentContent.createDataSet(getSnapshot(_dataSet))
    sharedDataSet.dataSet.addCases([{ lat: 42, long: -71, kind: "a" }], { canonicalize: true })
    const result = handler.create!({}, { type: "map" })
    const tile = documentContent.tileMap.get(toV3Id(kMapIdPrefix, (result.values as DIComponentInfo).id!))!
    const getValues = () => handler.get!({ component: tile }).values as V2Map

    // a map not yet shown has no zoom, and the default center
    expect(getValues()).toMatchObject({ dataContext: "sites", center: [0, 0], zoom: undefined,
      legendAttributeName: undefined, geoRaster: undefined })

    // a zoom of 0 is a real zoom
    expect(handler.update!({ component: tile }, { center: [10, 20], zoom: 0 }).success).toBe(true)
    expect(getValues()).toMatchObject({ center: [10, 20], zoom: 0 })

    const geoRaster = { type: "png", url: "https://example.com/raster.png", opacity: 0.3 }
    expect(handler.update!({ component: tile },
      { center: [42.5, -71.5], zoom: 6, legendAttributeName: "kind", geoRaster }).success).toBe(true)
    expect(getValues()).toMatchObject({ dataContext: "sites", center: [42.5, -71.5], zoom: 6,
      legendAttributeName: "kind", geoRaster })

    // a hidden layer's legend isn't reported
    const layer = (tile.content as IMapContentModel).layers.find(aLayer => aLayer.data) as IMapLayerModel
    layer.setVisibility(false)
    expect(getValues().legendAttributeName).toBeUndefined()

    documentContent.removeSharedModelsAndTiles([sharedDataSet], [tile])
  })

  it("refuses a data context or legend attribute that isn't found, and creates or changes nothing", () => {
    const _places = DataSet.create({ name: "places" })
    ;["lat", "long", "color"].forEach(name => _places.addAttribute({ name }))
    const places = documentContent.createDataSet(getSnapshot(_places)).sharedDataSet.dataSet
    places.addCases([{ lat: 42, long: -71, color: "red" }], { canonicalize: true })
    const tileCount = documentContent.tileMap.size
    const refuses = (values: Record<string, unknown>, message: string) => {
      const refused = handler.create!({}, { type: "map", ...values })
      expect(refused.success).toBe(false)
      expect(refused.values).toEqual({ error: message })
      expect(documentContent.tileMap.size).toBe(tileCount)
    }
    refuses({ dataContext: "NoSuchContext" }, "DataContext not found: NoSuchContext")
    refuses({ dataContext: "places", legendAttributeName: "NoSuchAttr" }, "Attribute not found: NoSuchAttr")
    // a data context can be named by title
    places.setTitle("Places Title")
    expect(handler.create!({}, { type: "map", dataContext: "Places Title", legendAttributeName: "color" }).success)
      .toBe(true)
    places.setTitle(undefined)
    // as in V2, a legend attribute is looked for only in a named data context
    expect(handler.create!({}, { type: "map", legendAttributeName: "NoSuchAttr" }).success).toBe(true)

    const result = handler.create!({}, { type: "map", dataContext: "places", legendAttributeName: "color" })
    expect(result.success).toBe(true)
    const tile = documentContent.tileMap.get(toV3Id(kMapIdPrefix, (result.values as DIComponentInfo).id!))!
    const [layer] = (tile.content as IMapContentModel).layers as IMapLayerModel[]
    expect(layer.dataConfiguration.dataset).toBe(places)
    const color = places.getAttributeByName("color")!
    expect(layer.dataConfiguration.attributeID("legend")).toBe(color.id)

    // a refused update changes nothing, the generic properties sent with it included, and sends no notification
    const broadcastSpy = jest.spyOn(documentContent, "broadcastMessage")
    const updateRefuses = (values: Record<string, unknown>, message: string) => {
      broadcastSpy.mockClear()
      const before = getSnapshot(tile)
      const updateResult = handler.update!({ component: tile }, { zoom: 7, title: "Renamed", ...values })
      expect(updateResult.success).toBe(false)
      expect(updateResult.values).toEqual({ error: message })
      expect(getSnapshot(tile)).toEqual(before)
      expect(broadcastSpy).not.toHaveBeenCalled()
    }
    updateRefuses({ legendAttributeName: "NoSuchAttr" }, "Attribute not found: NoSuchAttr")
    expect(layer.dataConfiguration.attributeID("legend")).toBe(color.id)

    // the legend attribute updates through the map's layers
    expect(handler.update!({ component: tile }, { legendAttributeName: "lat" }).success).toBe(true)
    expect(layer.dataConfiguration.attributeID("legend")).toBe(places.getAttributeByName("lat")!.id)

    // only a visible layer takes a legend attribute, so a map whose layers are all hidden refuses one
    layer.setVisibility(false)
    updateRefuses({ legendAttributeName: "color" }, "Attribute not found: color")
    layer.setVisibility(true)
    broadcastSpy.mockRestore()
  })

  it("refuses a legend attribute found only in a hidden layer's data set", () => {
    const _spots = DataSet.create({ name: "spots" })
    ;["lat", "long", "size"].forEach(name => _spots.addAttribute({ name }))
    const spots = documentContent.createDataSet(getSnapshot(_spots)).sharedDataSet.dataSet
    spots.addCases([{ lat: 40, long: -74, size: 3 }], { canonicalize: true })
    const result = handler.create!({}, { type: "map" })
    const tile = documentContent.tileMap.get(toV3Id(kMapIdPrefix, (result.values as DIComponentInfo).id!))!
    const layers = (tile.content as IMapContentModel).layers as IMapLayerModel[]
    const spotsLayer = layers.find(layer => layer.data === spots)!
    expect(spotsLayer).toBeDefined()

    spotsLayer.setVisibility(false)
    const refused = handler.update!({ component: tile }, { legendAttributeName: "size", zoom: 6 })
    expect(refused.values).toEqual({ error: "Attribute not found: size" })
    expect((tile.content as IMapContentModel).zoom).not.toBe(6)

    spotsLayer.setVisibility(true)
    expect(handler.update!({ component: tile }, { legendAttributeName: "size" }).success).toBe(true)
    expect(spotsLayer.dataConfiguration.attributeID("legend")).toBe(spots.getAttributeByName("size")!.id)
  })
})
