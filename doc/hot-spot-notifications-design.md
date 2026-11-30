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

Every one also carries the layer's dataset and collection (see [Layer](#layer)).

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
    "collection": "Quakes",
    "collectionId": 1235,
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
- **Custom color.** `end` is `"low"` or `"high"`, as in `change attribute color`. `from` and `to` are the
  color strings the model stores, as the color picker produces them and as the other color notifications
  report them: hex, with an alpha channel when the color isn't opaque.
- **Color binning.** `from` and `to` are each `"continuous"` or a class count. `from` is the model's
  `effectiveColorBins`, so a saved out-of-range count is reported as the limit it is treated as (15 as 10),
  matching what the user saw.

### Layer

A map can have several point layers, each with its own hot spot, so each notification says which layer it
means. No existing component notification does this, so there is no precedent to follow exactly. Four values
identify the layer:

- `dataContext`: the name of the layer's dataset, the way plugins address a data context
  (`dataContext[<name>]`) and the value the hot spot log events record.
- `dataContextId`: the dataset's v2 id (`toV2Id`), as tile and attribute ids appear in other notifications.
  It still identifies the dataset after a rename.
- `collection`: the name of the layer's collection, the way plugins address a collection.
- `collectionId`: the collection's v2 id.

The layer's collection is the one that holds its latitude attribute, the model's `titleCollection`, which is
also the collection the layers palette labels the layer with.

Together these identify one layer. A map makes at most one point layer for each collection that has latitude
and longitude attributes, so a dataset with such attributes in two collections has two point layers, which
the dataset alone would not tell apart. Pin and polygon layers can share a collection with a point layer, but
they have no hot spot.

Two things follow from how layers work:

- If the user moves the latitude attribute to another collection, later notifications name the new
  collection.
- The one-point-layer-per-collection rule comes from how a map assigns layers, not from the model's types. A
  hand-edited document could break it, and its notifications would then be ambiguous.

A value is `undefined` when the layer has no dataset or no collection, like `category` in
`change point shape` when there is no legend attribute.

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
showHideHotSpotNotification(mapTile, layer, op: "show" | "hide")
changeHotSpotResolutionNotification(mapTile, layer, from: number, to: number)
changeHotSpotOpacityNotification(mapTile, layer, from: number, to: number)
changeHotSpotColorRampNotification(mapTile, layer, from: HotSpotColorRamp, to: HotSpotColorRamp)
changeHotSpotCustomColorNotification(mapTile, layer, end: "low" | "high", from: string, to: string)
changeHotSpotColorBinningNotification(mapTile, layer, from: HotSpotColorBins, to: HotSpotColorBins)
```

`mapTile` is `ITileModel | undefined` and `layer` is the point layer, `IMapPointLayerModel | undefined`, from
which the function reads the dataset and collection. Every call site already has the layer. As elsewhere in the file, each
returns `undefined` for a missing or non-map tile, so it is safe to call from any `notify` callback.

Each calls `updateTileNotification` with the operation as a string literal and the values as an object
literal that names every key, the layer's four included:

```ts
const dataset = layer?.dataConfiguration.dataset
const collection = layer?.titleCollection
return updateTileNotification("change hot spot opacity", {
  from: toPercent(from), to: toPercent(to),
  dataContext: dataset?.name, dataContextId: v2Id(dataset),
  collection: collection?.name, collectionId: v2Id(collection)
}, mapTile)
```

This repetition is deliberate. The plugin API documentation is generated by reading these calls (see
[Documentation](#documentation)), and the extractor only names keys it can see in the literal. A shared helper
that spread the layer's values into whatever it was passed would be tidier, but the tables would then say the
keys could not be read. Two small unexported helpers keep the literals short: one for the v2 id of an optional
dataset or collection, one for the percent conversion. The opacity function takes model opacities (0 to 1),
so call sites pass what they have. `showHideHotSpotNotification` picks its operation with a ternary of two
string literals, which the extractor can read as two operations.

The functions get a one-line comment at most. These operations are new in V3, so there is no V2 behavior to
document.

### Call sites

`MapHotSpotControl`, `MapHotSpotResolutionSlider`, and `MapHotSpotBinningSlider` each get the map tile from the
`useTileModelContext` hook. The inspector is rendered inside its tile's context, and the palette's other
controls (`DisplayItemFormatControl`, the legend color controls, the point size slider) get the tile the same
way. No props change.

Each `applyModelChange` call gains a `notify`. `from` is read from the model before the call, since `notify`
runs after the change is made.

`handleCustomColorChange` gains the no-change check described above.

## Testing

- **`map-notifications.test.ts`:** for each function, the operation name and values, including the layer's
  dataset and collection values; that those are `undefined` when there is no layer or dataset; and `undefined` for a non-map tile
  and for a missing tile, as the existing tests do.
- **Control tests** (`map-hot-spot-control.test.tsx`, the two slider test files), rendered inside a tile
  context: each committed change sends
  the expected notification, and the no-change cases (slider released where it started, same color picked)
  send none.

## Documentation

The plugin API reference catalogs notifications in `doc/plugin-api/notifications.md`. Its tables are
generated from the source, apart from one hand-written column, and CI fails a PR whose tables don't match the
code (`npm run plugin-api:check`, the `plugin-api-docs` job in `.github/workflows/v3.yml`). So the
documentation is part of this work, not a follow-up. `doc/plugin-api/conventions.md` has the rules, and the
`plugin-api-docs` skill has the commands.

What has to happen, in order, from the repository root:

1. **Check what the extractor reads.** `npm run plugin-api:extract` prints the inventory. Confirm it lists
   all seven operations (`show hot spot` and `hide hot spot` separately) on the `component` resource, each
   with its full `valueKeys`, including `dataContext`, `dataContextId`, `collection`, and `collectionId`, and that none of them appears under
   `unresolvedNotifications`. If a key is missing, fix the code so the extractor can read it, not the docs.
2. **Regenerate.** `npm run plugin-api:generate` rewrites `doc/plugin-api/plugin-api-inventory.json` and the
   generated blocks. The new operations land in the Map table of `notifications.md`
   (`notifications-component-map`) because they are in `map-notifications.ts`. Each new row's "Fires when"
   cell reads `_not yet described_`.
3. **Write the "Fires when" cells** in place in the Map table, using the "Sent when" column of the table
   [above](#notifications) and the detail in [When notifications are sent](#when-notifications-are-sent):
   sliders fire when the change ends, not during the drag; custom colors fire on each pick, and cancelling the
   picker sends one more. Say what `from` and `to` hold where it isn't obvious: bandwidth in meters, whole
   percent, ramp names, `"continuous"` or a class count. `show hot spot` and `hide hot spot` can share a row.
4. **Add a paragraph below the Map table**, outside the generated markers, for what the table can't say:
   - `dataContext`, `dataContextId`, `collection`, and `collectionId` name the dataset and collection of the
     layer whose hot spot changed, which together identify the layer. Only the hot spot notifications carry
     them.
   - Undoing or redoing a hot spot change sends no hot spot notification.
   - The hot spot layer is behind the `mapHotSpot` feature flag, so these are sent only where it is on.
5. **Leave the page's `Verified` date alone.** It claims someone verified the whole page that day, which
   adding rows doesn't do.
6. **Run `npm run plugin-api:check`** and get it clean. This is what CI runs: it fails on a table that
   differs from the code and on any row still marked `_not yet described_`.

Not affected:

- The resource pages, quick reference, and request schema. They describe requests, and this adds none.
- The plugin API Tester's templates (`plugin-api:tester`), which are built from request examples.
- `doc/plugin-ui-notifications.md`, which covers a different notification system.

No user-facing strings change, so there is nothing to translate.

## Out of scope

- Notifications on undo and redo.
- Collapsing a visit to the color picker into one change.
- Notifications for the map's other layer toggles (grid, connecting lines, pins, layer visibility), which
  send none today.
- Adding the dataset and collection values to the existing per-layer notifications (point color, stroke, point size, legend
  colors and bins), which don't say which layer changed.
