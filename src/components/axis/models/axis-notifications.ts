
import { IApplyModelChangeOptions } from "../../../models/history/history-service"
import { ITileModel } from "../../../models/tiles/tile-model"
import { updateTileNotification } from "../../../models/tiles/tile-notifications"

export function updateAxisNotification(updateType: string, domain: readonly number[], tileModel: ITileModel) {
  if (!tileModel) return

  const values = {
    newBounds: {
      lower: domain[0],
      upper: domain[1]
    }
  }

  return updateTileNotification(updateType, values, tileModel)
}

// The notices of a change to an axis's domain, which the axis's owner supplies to the shared axis code, since only it
// knows what to tell plugins. Called with the new domain before the change is made.
export type AxisDomainChangeNotices = (domain: readonly number[]) =>
  Pick<IApplyModelChangeOptions, "notify" | "undoNotifyWhenSent" | "redoNotifyWhenSent">

// `change axis bounds` on the tile, as V2 sent when a graph's axis was dragged
export function tileAxisDomainChangeNotices(tile: Maybe<ITileModel>): AxisDomainChangeNotices {
  return domain => ({ notify: tile ? updateAxisNotification("change axis bounds", domain, tile) : undefined })
}
