import {
  changeBaseMapNotification, changeGridSizeNotification, changeHotSpotColorBinningNotification,
  changeHotSpotColorRampNotification, changeHotSpotCustomColorNotification, changeHotSpotOpacityNotification,
  changeHotSpotResolutionNotification, changeMapCoordinatesNotification, hideSelectedCasesNotification,
  hideUnselectedCasesNotification, mapLegendAttributeChangeNotification, mapLegendChangeNotification,
  showAllCasesNotification, showHideHotSpotNotification
} from "./map-notifications"

const v2Id = 77001
// V2 component-resource notifications for the map carry `DG.MapView` in `values.type`;
// V3 adds the DI-convention name as `values.diType`.
const v2SCType = "DG.MapView"
const diType = "map"

jest.mock("../../models/tiles/tile-notifications", () => ({
  updateTileNotification: jest.fn((updateType: string, values: any, tileModel: any) => {
    if (!tileModel) return undefined
    return {
      message: {
        action: "notify",
        resource: "component",
        values: { operation: updateType, ...values, id: v2Id, type: v2SCType, diType }
      }
    }
  })
}))

describe("changeBaseMapNotification", () => {
  it("emits 'change base map' with the chosen layer name", () => {
    const tile = { id: "MAP1", content: { type: "Map" } } as any
    const notification = changeBaseMapNotification(tile, "topo")
    expect(notification?.message.action).toBe("notify")
    expect(notification?.message.resource).toBe("component")
    expect(notification?.message.values.operation).toBe("change base map")
    expect(notification?.message.values.to).toBe("topo")
    expect(notification?.message.values.type).toBe(v2SCType)
    expect(notification?.message.values.diType).toBe(diType)
  })

  it("returns undefined for non-map tiles", () => {
    const graphTile = { id: "GRAPH1", content: { type: "Graph" } } as any
    expect(changeBaseMapNotification(graphTile, "oceans")).toBeUndefined()
  })

  it("returns undefined when the tile is missing", () => {
    expect(changeBaseMapNotification(undefined, "streets")).toBeUndefined()
  })
})

describe("changeGridSizeNotification", () => {
  it("emits 'change grid size' with from/to values", () => {
    const tile = { id: "MAP1", content: { type: "Map" } } as any
    const notification = changeGridSizeNotification(tile, 0.5, 1.2)
    expect(notification?.message.values.operation).toBe("change grid size")
    expect(notification?.message.values.from).toBe(0.5)
    expect(notification?.message.values.to).toBe(1.2)
    expect(notification?.message.values.type).toBe(v2SCType)
    expect(notification?.message.values.diType).toBe(diType)
  })

  it("returns undefined for non-map tiles", () => {
    const graphTile = { id: "GRAPH1", content: { type: "Graph" } } as any
    expect(changeGridSizeNotification(graphTile, 0.5, 1.2)).toBeUndefined()
  })

  it("returns undefined when the tile is missing", () => {
    expect(changeGridSizeNotification(undefined, 0.5, 1.2)).toBeUndefined()
  })
})

describe("hideSelectedCasesNotification", () => {
  it("emits map-specific 'hide selected cases' with numberHidden (graph-parity)", () => {
    const tile = { id: "MAP1", content: { type: "Map" } } as any
    const notification = hideSelectedCasesNotification(tile, 3)
    expect(notification?.message.values.operation).toBe("hide selected cases")
    expect(notification?.message.values.numberHidden).toBe(3)
    expect(notification?.message.values.type).toBe(v2SCType)
  })

  it("returns undefined for non-map tiles", () => {
    const graphTile = { id: "GRAPH1", content: { type: "Graph" } } as any
    expect(hideSelectedCasesNotification(graphTile, 3)).toBeUndefined()
  })
})

describe("hideUnselectedCasesNotification", () => {
  it("emits map-specific 'hide unselected cases' with numberHidden (graph-parity)", () => {
    const tile = { id: "MAP1", content: { type: "Map" } } as any
    const notification = hideUnselectedCasesNotification(tile, 7)
    expect(notification?.message.values.operation).toBe("hide unselected cases")
    expect(notification?.message.values.numberHidden).toBe(7)
    expect(notification?.message.values.type).toBe(v2SCType)
  })

  it("returns undefined for non-map tiles", () => {
    const graphTile = { id: "GRAPH1", content: { type: "Graph" } } as any
    expect(hideUnselectedCasesNotification(graphTile, 7)).toBeUndefined()
  })
})

describe("showAllCasesNotification (map)", () => {
  it("emits map-specific 'show all cases' (space-separated, distinct from graph's camelCase op)", () => {
    const tile = { id: "MAP1", content: { type: "Map" } } as any
    const notification = showAllCasesNotification(tile)
    expect(notification?.message.values.operation).toBe("show all cases")
    expect(notification?.message.values.type).toBe(v2SCType)
  })

  it("returns undefined for non-map tiles", () => {
    const graphTile = { id: "GRAPH1", content: { type: "Graph" } } as any
    expect(showAllCasesNotification(graphTile)).toBeUndefined()
  })
})

describe("changeMapCoordinatesNotification", () => {
  it("emits 'change map coordinates' with center and zoom", () => {
    const tile = { id: "MAP1", content: { type: "Map" } } as any
    const notification = changeMapCoordinatesNotification(tile, { lat: 42.5, lng: -71.3 }, 12)
    expect(notification?.message.values.operation).toBe("change map coordinates")
    expect(notification?.message.values.center).toEqual({ lat: 42.5, lng: -71.3 })
    expect(notification?.message.values.zoom).toBe(12)
    expect(notification?.message.values.type).toBe(v2SCType)
  })

  it("returns undefined for non-map tiles", () => {
    const graphTile = { id: "GRAPH1", content: { type: "Graph" } } as any
    expect(changeMapCoordinatesNotification(graphTile, { lat: 0, lng: 0 }, 1)).toBeUndefined()
  })

  it("returns undefined when the tile is missing", () => {
    expect(changeMapCoordinatesNotification(undefined, { lat: 0, lng: 0 }, 1)).toBeUndefined()
  })
})

describe("mapLegendAttributeChangeNotification", () => {
  it("emits 'legendAttributeChange' with the attribute's v2 id and name", () => {
    const tile = { id: "MAP1", content: { type: "Map" } } as any
    const notification = mapLegendAttributeChangeNotification(tile, "ATTR123", "Habitat")
    expect(notification?.message.values).toMatchObject(
      { operation: "legendAttributeChange", attributeId: 123, attributeName: "Habitat", type: "DG.MapModel" })
  })

  it("is a no-op for non-map tiles", () => {
    expect(mapLegendAttributeChangeNotification({ content: { type: "Graph" } } as any, "ATTR1")).toBeUndefined()
  })
})

describe("mapLegendChangeNotification", () => {
  const tile = { id: "MAP1", content: { type: "Map" } } as any

  it("sends legendAttributeChange for a drop and V2's legend-menu attributeChange for a change from the menu", () => {
    expect(mapLegendChangeNotification(tile, "ATTR123", "Habitat", false)?.message.values).toEqual({
      operation: "legendAttributeChange", attributeId: 123, attributeName: "Habitat",
      id: v2Id, type: "DG.MapModel", diType
    })
    expect(mapLegendChangeNotification(tile, "ATTR123", "Habitat", true)?.message.values).toEqual({
      operation: "attributeChange", attributeId: 123, attributeName: "Habitat", axisOrientation: "none",
      id: v2Id, type: "DG.GraphView", diType
    })
  })

  it("is a no-op for non-map tiles", () => {
    expect(mapLegendChangeNotification({ content: { type: "Graph" } } as any, "ATTR1", "", true)).toBeUndefined()
  })
})

describe("hot spot notifications", () => {
  const tile = { id: "MAP1", content: { type: "Map" } } as any
  const graphTile = { id: "GRAPH1", content: { type: "Graph" } } as any
  // Only what the notification functions read from a point layer
  const layer = {
    dataConfiguration: { dataset: { id: "DATA123", name: "Earthquakes" } },
    titleCollection: { id: "COLL456", name: "Quakes" }
  } as any
  const layerValues = { dataContext: "Earthquakes", dataContextId: 123, collection: "Quakes", collectionId: 456 }
  const componentValues = { id: v2Id, type: v2SCType, diType }

  it("emits 'show hot spot' and 'hide hot spot'", () => {
    expect(showHideHotSpotNotification(tile, layer, "show")?.message.values)
      .toEqual({ operation: "show hot spot", ...layerValues, ...componentValues })
    expect(showHideHotSpotNotification(tile, layer, "hide")?.message.values)
      .toEqual({ operation: "hide hot spot", ...layerValues, ...componentValues })
  })

  it("emits 'change hot spot resolution' with the bandwidths in meters", () => {
    expect(changeHotSpotResolutionNotification(tile, layer, 10000, 2500)?.message.values).toEqual(
      { operation: "change hot spot resolution", from: 10000, to: 2500, ...layerValues, ...componentValues })
  })

  it("emits 'change hot spot opacity' with whole percentages", () => {
    expect(changeHotSpotOpacityNotification(tile, layer, 0.75, 0.4)?.message.values).toEqual(
      { operation: "change hot spot opacity", from: 75, to: 40, ...layerValues, ...componentValues })
    // 0.29 * 100 is 28.999999999999996
    expect(changeHotSpotOpacityNotification(tile, layer, 0.29, 0.57)?.message.values)
      .toMatchObject({ from: 29, to: 57 })
  })

  it("emits 'change hot spot color ramp' with the ramp names", () => {
    expect(changeHotSpotColorRampNotification(tile, layer, "heat", "viridis")?.message.values).toEqual(
      { operation: "change hot spot color ramp", from: "heat", to: "viridis", ...layerValues, ...componentValues })
  })

  it("emits 'change hot spot custom color' with the end and the colors", () => {
    expect(changeHotSpotCustomColorNotification(tile, layer, "low", "#5b1a8c", "#123456")?.message.values)
      .toEqual({
        operation: "change hot spot custom color", end: "low", from: "#5b1a8c", to: "#123456",
        ...layerValues, ...componentValues
      })
    expect(changeHotSpotCustomColorNotification(tile, layer, "high", "#fff3a3", "#abcdef80")?.message.values)
      .toMatchObject({ end: "high", from: "#fff3a3", to: "#abcdef80" })
  })

  it("emits 'change hot spot color binning' with a class count or continuous", () => {
    expect(changeHotSpotColorBinningNotification(tile, layer, "continuous", 5)?.message.values).toEqual(
      { operation: "change hot spot color binning", from: "continuous", to: 5, ...layerValues, ...componentValues })
  })

  it("leaves the layer's values undefined when there is no layer, dataset, or collection", () => {
    const noLayerValues =
      { dataContext: undefined, dataContextId: undefined, collection: undefined, collectionId: undefined }
    expect(showHideHotSpotNotification(tile, undefined, "show")?.message.values).toMatchObject(noLayerValues)
    const emptyLayer = { dataConfiguration: {} } as any
    expect(changeHotSpotOpacityNotification(tile, emptyLayer, 0.5, 0.6)?.message.values)
      .toMatchObject({ from: 50, to: 60, ...noLayerValues })
  })

  it("returns undefined for non-map tiles and for a missing tile", () => {
    for (const badTile of [graphTile, undefined]) {
      expect(showHideHotSpotNotification(badTile, layer, "show")).toBeUndefined()
      expect(changeHotSpotResolutionNotification(badTile, layer, 1, 2)).toBeUndefined()
      expect(changeHotSpotOpacityNotification(badTile, layer, 0.1, 0.2)).toBeUndefined()
      expect(changeHotSpotColorRampNotification(badTile, layer, "heat", "viridis")).toBeUndefined()
      expect(changeHotSpotCustomColorNotification(badTile, layer, "low", "#000000", "#ffffff")).toBeUndefined()
      expect(changeHotSpotColorBinningNotification(badTile, layer, 2, 3)).toBeUndefined()
    }
  })
})
