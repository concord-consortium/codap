# Hot Spot Notifications: Design

Story: CODAP-1650. Implementation plan: [hot-spot-notifications-plan.md](hot-spot-notifications-plan.md).

## Summary

Every user action on a map's hot spot layer already makes one undoable change and one log event. This adds
one plugin notification to each of those changes, so a plugin can follow what the user does to a hot spot.

The hot spot layer is behind the `mapHotSpot` feature flag, and so is everything here.

## Notifications

All are `notify` messages on the `component` resource, sent with `updateTileNotification` like the map's
other notifications. That helper adds `operation`, `id` (the map tile's v2 id), `type` (`DG.MapView`), and
`diType` (`map`) to `values`.

| Operation | Sent when | Added values |
| --- | --- | --- |
| `show hot spot` | the Hot spot checkbox is turned on | — |
| `hide hot spot` | the Hot spot checkbox is turned off | — |
| `change hot spot resolution` | a Resolution slider change is committed | `from`, `to` |
| `change hot spot opacity` | an Opacity slider change is committed | `from`, `to` |
| `change hot spot color ramp` | a different ramp is chosen from the Color menu | `from`, `to` |
| `change hot spot custom color` | the Low color or High color is changed | `end`, `from`, `to` |
| `change hot spot color binning` | a Color binning slider change is committed | `from`, `to` |

Every one also carries the dataset (see [Dataset](#dataset)).

Example:

```json
{
  "action": "notify",
  "resource": "component",
  "values": {
    "operation": "change hot spot opacity",
    "from": 75,
    "to": 40,
    "dataContext": "Earthquakes",
    "dataContextId": 1234,
    "id": 5678,
    "type": "DG.MapView",
    "diType": "map"
  }
}
```

### Values

- **Resolution.** `from` and `to` are kernel bandwidths in meters, the value the model stores, the log event
  records, and the slider announces to screen readers. A larger number is a lower resolution. `from` is the
  model's `effectiveBandwidth`, so when no bandwidth has been set it is the default computed from the data
  rather than `undefined`.
- **Opacity.** `from` and `to` are whole percentages, `Math.round(opacity * 100)`. The slider's step is 0.01,
  so nothing is lost.
- **Color ramp.** `from` and `to` are ramp names from `HotSpotColorRamps`: `heat`, `viridis`, `cividis`,
  `monochrome`, or `custom`. These are the model's values, not translated menu text.
- **Custom color.** `end` is `"low"` or `"high"`, as in `change attribute color`. `from` and `to` are the color strings the model stores,
  as the color picker produces them: hex, with an alpha channel when the color isn't opaque.
- **Color binning.** `from` and `to` are each `"continuous"` or a class count. `from` is the model's
  `effectiveColorBins`, so a saved out-of-range count is reported as the limit it is treated as (15 as 10),
  matching what the user saw.

### Dataset

No existing component notification names a dataset, so there is no precedent to follow exactly. Each hot spot
notification carries two values for the point layer's dataset:

- `dataContext`: the dataset's name, the way plugins address a data context (`dataContext[<name>]`) and the
  value the hot spot log events record.
- `dataContextId`: the dataset's v2 id (`toV2Id`), as tile and attribute ids appear in other notifications.
  It still identifies the dataset after a rename.

If the layer has no dataset, both are left out.

## When notifications are sent

Each notification is the `notify` option of the `applyModelChange` call that already commits the change, so
it is sent exactly when the change gets its undo step and log event:

- **Sliders** notify once when a change ends or the thumb loses focus mid-change, not while dragging. When
  the value ends where it started, nothing is committed and nothing is sent. That check already exists.
- **Color ramp** notifies only when a different ramp is chosen. That check already exists too.
- **Custom colors** notify on each color the picker reports, which is how they are committed today: picking
  several colors in one visit to the picker makes several undo steps and log events, and will send several
  notifications. Cancelling the picker with Escape restores the original color through the same path, so it
  sends one more, from the last picked color back to the original. One check is added: when the reported
  color equals the current one, nothing is committed or sent, so there is never a notification with equal
  `from` and `to`. Reducing a visit to the picker to a single change would be a change to `ColorSetting`,
  which other palettes share, and is out of scope.
- **Undo and redo** send no hot spot notification, like `change grid size` and `change base map`. Plugins
  get the document's usual undo and redo notices.

## Code

### `map-notifications.ts`

One exported function per row of the table, except that show and hide share one, following
`componentShowHideNotification`:

```ts
showHideHotSpotNotification(mapTile, dataset, op: "show" | "hide")
changeHotSpotResolutionNotification(mapTile, dataset, from: number, to: number)
changeHotSpotOpacityNotification(mapTile, dataset, from: number, to: number)
changeHotSpotColorRampNotification(mapTile, dataset, from: HotSpotColorRamp, to: HotSpotColorRamp)
changeHotSpotCustomColorNotification(mapTile, dataset, end: "low" | "high", from: string, to: string)
changeHotSpotColorBinningNotification(mapTile, dataset, from: HotSpotColorBins, to: HotSpotColorBins)
```

`mapTile` is `ITileModel | undefined` and `dataset` is `IDataSet | undefined`. As elsewhere in the file, each
returns `undefined` for a missing or non-map tile, so it is safe to call from any `notify` callback.

They share one unexported helper that does the tile check, adds `dataContext` and `dataContextId`, and calls
`updateTileNotification`. The opacity function takes model opacities (0 to 1) and converts to percent, so
call sites pass what they have.

The functions get a one-line comment at most. These operations are new in V3, so there is no V2 behavior to
document.

### Call sites

The hot spot controls don't have the map tile today. `MapLayersPalette` has it and passes it down as a `tile`
prop, the way it does to `MapBaseLayerControl`:

- `MapLayersPalette` → `MapHotSpotControl` (show/hide, opacity, color ramp, custom colors)
- `MapHotSpotControl` → `MapHotSpotResolutionSlider` and `MapHotSpotBinningSlider`

Each `applyModelChange` call gains a `notify`. `from` is read from the model before the call, since `notify`
runs after the change is made.

`handleCustomColorChange` gains the no-change check described above.

## Testing

- **`map-notifications.test.ts`:** for each function, the operation name and values, including the dataset
  values; that the dataset values are left out when there is no dataset; and `undefined` for a non-map tile
  and for a missing tile, as the existing tests do.
- **Control tests** (`map-hot-spot-control.test.tsx`, the two slider test files): each committed change sends
  the expected notification, and the no-change cases (slider released where it started, same color picked)
  send none.

## Documentation

The plugin API reference lists notifications in `doc/plugin-api/notifications.md` and
`doc/plugin-api/plugin-api-inventory.json`, both generated. They are regenerated with the `plugin-api-docs`
skill once the code is in, which adds the new operations to the Map table.

## Out of scope

- Notifications on undo and redo.
- Collapsing a visit to the color picker into one change.
- Notifications for the map's other layer toggles (grid, connecting lines, pins, layer visibility), which
  send none today.
