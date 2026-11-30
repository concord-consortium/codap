import { ITileModel } from "../../models/tiles/tile-model"
import { updateTileNotification } from "../../models/tiles/tile-notifications"
import { maybeToV2Id, toV2Id } from "../../utilities/codap-utils"
import { legendMenuAttributeChangeNotification } from "../data-display/data-display-notifications"
import { kMapTileType } from "./map-defs"
import { BaseMapKey } from "./map-types"
import { IMapPointLayerModel } from "./models/map-point-layer-model"
import { HotSpotColorRamp } from "./utilities/hot-spot-color-ramps"
import { HotSpotColorBins } from "./utilities/hot-spot-utils"

// V2 emits `change base map` from apps/dg/components/map/map_view.js (~:207) when the user
// picks a different base layer (oceans / topo / streets) from the segmented background control
// in the map inspector. Bare V2 payload (`type: "DG.MapView"`, no `to`). V3 additionally
// carries `to: <layerName>` so plugins can see which layer was selected without re-querying.
// No-ops for non-map tiles so it's safe to call from generic notify callbacks.
export function changeBaseMapNotification(mapTile: ITileModel | undefined, to: BaseMapKey) {
  if (mapTile?.content.type !== kMapTileType) return
  return updateTileNotification("change base map", { to }, mapTile)
}

// V2 emits `change grid size` from apps/dg/components/map/map_view.js (~:247) when the user
// releases the grid-size slider thumb (the persisted-value observer fires only on drag end,
// not on every intermediate value). Bare V2 payload (`type: "DG.MapView"`, no `from`/`to`).
// V3 additionally carries `{ from, to }` so plugins can see the pre- and post-drag values
// without re-querying. No-ops for non-map tiles.
export function changeGridSizeNotification(mapTile: ITileModel | undefined, from: number, to: number) {
  if (mapTile?.content.type !== kMapTileType) return
  return updateTileNotification("change grid size", { from, to }, mapTile)
}

// V2 emits `hide selected cases`, `hide unselected cases`, and `show all cases` from
// apps/dg/components/map/map_model.js (:534, :562, :598). These are MAP-SPECIFIC op strings
// (with spaces) — distinct from the graph's `hideSelected`/`hideUnselected`/`showAllCases`
// (camelCase) emitted from graph_map_common/data_layer_model.js. V3 must preserve the map's
// spaced strings so V2 plugins listening for the map ops continue to match.
//
// V2 emits a bare payload for all three. V3 additionally carries `numberHidden` on the two
// hide ops for parity with the graph's analogous notifications (V2 graph already does this;
// the map's omission is a V2 inconsistency, additive in V3 so plugins can ignore).
// No-ops for non-map tiles.
export function hideSelectedCasesNotification(mapTile: ITileModel | undefined, numberHidden: number) {
  if (mapTile?.content.type !== kMapTileType) return
  return updateTileNotification("hide selected cases", { numberHidden }, mapTile)
}

export function hideUnselectedCasesNotification(mapTile: ITileModel | undefined, numberHidden: number) {
  if (mapTile?.content.type !== kMapTileType) return
  return updateTileNotification("hide unselected cases", { numberHidden }, mapTile)
}

export function showAllCasesNotification(mapTile: ITileModel | undefined) {
  if (mapTile?.content.type !== kMapTileType) return
  return updateTileNotification("show all cases", {}, mapTile)
}

// V2 emits `change map coordinates` from apps/dg/components/map/map_view.js (~:570) when
// leaflet's `moveend` event fires after a user-driven pan/zoom OR a programmatic rescale
// (fitBounds). Bare V2 payload (`type: "DG.MapView"`, no center/zoom). V3 additionally
// carries the resulting `center: {lat, lng}` and `zoom: number` so plugins can see the new
// view without re-querying.
//
// V3 emits ONLY when the sync is undoable (originated from startLeafletInteraction with
// undo/redo string keys — user pan/zoom or programmatic rescale). The non-undoable sync
// path handles tiny float-precision round-trips after restoring a saved view; V2 wouldn't
// fire for those either. No-ops for non-map tiles.
export function changeMapCoordinatesNotification(
  mapTile: ITileModel | undefined,
  center: { lat: number, lng: number },
  zoom: number
) {
  if (mapTile?.content.type !== kMapTileType) return
  return updateTileNotification("change map coordinates", { center, zoom }, mapTile)
}

// V2 emits `legendAttributeChange` when an attribute is dropped on a map or its legend, from
// apps/dg/components/graph_map_common/data_display_controller.js (:941-950), which maps and graphs
// share. Its `type` is the display model's class, `DG.MapModel`, rather than the map view's
// `DG.MapView`. V3 additionally carries `attributeId`, as the graph's does. No-ops for non-map tiles.
export function mapLegendAttributeChangeNotification(
  mapTile: ITileModel | undefined, attributeId: string, attributeName?: string
) {
  if (mapTile?.content.type !== kMapTileType) return
  const notification =
    updateTileNotification("legendAttributeChange", { attributeId: toV2Id(attributeId), attributeName }, mapTile)
  if (notification) notification.message.values.type = "DG.MapModel"
  return notification
}

// The notice for a change to a map's legend attribute: as in V2, a drop sends `legendAttributeChange`,
// and a change from the legend's menu sends `attributeChange` (legendMenuAttributeChangeNotification).
export function mapLegendChangeNotification(
  mapTile: ITileModel | undefined, attributeId: string, attributeName: string | undefined, fromLegendMenu: boolean
) {
  if (mapTile?.content.type !== kMapTileType) return
  return fromLegendMenu
          ? legendMenuAttributeChangeNotification(mapTile, attributeId, attributeName)
          : mapLegendAttributeChangeNotification(mapTile, attributeId, attributeName)
}

const toPercent = (fraction: number) => Math.round(fraction * 100)

// Each hot spot notification names its layer by dataset and collection. The values are written out in every call
// because the plugin API docs are generated by reading these object literals.
export function showHideHotSpotNotification(
  mapTile: ITileModel | undefined, layer: IMapPointLayerModel | undefined, op: "show" | "hide"
) {
  if (mapTile?.content.type !== kMapTileType) return

  const dataset = layer?.dataConfiguration.dataset
  const collection = layer?.titleCollection
  return updateTileNotification(op === "show" ? "show hot spot" : "hide hot spot", {
    dataContext: dataset?.name, dataContextId: maybeToV2Id(dataset?.id),
    collection: collection?.name, collectionId: maybeToV2Id(collection?.id)
  }, mapTile)
}

// `from` and `to` are kernel bandwidths in meters
export function changeHotSpotResolutionNotification(
  mapTile: ITileModel | undefined, layer: IMapPointLayerModel | undefined, from: number, to: number
) {
  if (mapTile?.content.type !== kMapTileType) return

  const dataset = layer?.dataConfiguration.dataset
  const collection = layer?.titleCollection
  return updateTileNotification("change hot spot resolution", {
    from, to,
    dataContext: dataset?.name, dataContextId: maybeToV2Id(dataset?.id),
    collection: collection?.name, collectionId: maybeToV2Id(collection?.id)
  }, mapTile)
}

// Takes opacities from 0 to 1 and sends them as whole percentages
export function changeHotSpotOpacityNotification(
  mapTile: ITileModel | undefined, layer: IMapPointLayerModel | undefined, from: number, to: number
) {
  if (mapTile?.content.type !== kMapTileType) return

  const dataset = layer?.dataConfiguration.dataset
  const collection = layer?.titleCollection
  return updateTileNotification("change hot spot opacity", {
    from: toPercent(from), to: toPercent(to),
    dataContext: dataset?.name, dataContextId: maybeToV2Id(dataset?.id),
    collection: collection?.name, collectionId: maybeToV2Id(collection?.id)
  }, mapTile)
}

export function changeHotSpotColorRampNotification(
  mapTile: ITileModel | undefined, layer: IMapPointLayerModel | undefined,
  from: HotSpotColorRamp, to: HotSpotColorRamp
) {
  if (mapTile?.content.type !== kMapTileType) return

  const dataset = layer?.dataConfiguration.dataset
  const collection = layer?.titleCollection
  return updateTileNotification("change hot spot color ramp", {
    from, to,
    dataContext: dataset?.name, dataContextId: maybeToV2Id(dataset?.id),
    collection: collection?.name, collectionId: maybeToV2Id(collection?.id)
  }, mapTile)
}

export function changeHotSpotCustomColorNotification(
  mapTile: ITileModel | undefined, layer: IMapPointLayerModel | undefined,
  end: "low" | "high", from: string, to: string
) {
  if (mapTile?.content.type !== kMapTileType) return

  const dataset = layer?.dataConfiguration.dataset
  const collection = layer?.titleCollection
  return updateTileNotification("change hot spot custom color", {
    end, from, to,
    dataContext: dataset?.name, dataContextId: maybeToV2Id(dataset?.id),
    collection: collection?.name, collectionId: maybeToV2Id(collection?.id)
  }, mapTile)
}

export function changeHotSpotColorBinningNotification(
  mapTile: ITileModel | undefined, layer: IMapPointLayerModel | undefined,
  from: HotSpotColorBins, to: HotSpotColorBins
) {
  if (mapTile?.content.type !== kMapTileType) return

  const dataset = layer?.dataConfiguration.dataset
  const collection = layer?.titleCollection
  return updateTileNotification("change hot spot color binning", {
    from, to,
    dataContext: dataset?.name, dataContextId: maybeToV2Id(dataset?.id),
    collection: collection?.name, collectionId: maybeToV2Id(collection?.id)
  }, mapTile)
}
