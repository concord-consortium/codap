# Hot Spot Notifications Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Send a plugin notification for every user action on a map's hot spot layer.

**Architecture:** Six new functions in `map-notifications.ts` build the notifications. Each hot spot control
already commits its change with `applyModelChange`; each of those calls gains a `notify` option. The map tile
is passed down to the controls as a prop. Design: [hot-spot-notifications-design.md](hot-spot-notifications-design.md).

**Tech Stack:** TypeScript, React, MobX-State-Tree, Jest with React Testing Library, the `plugin-api` doc
scripts.

---

## Before you start

- Story CODAP-1650, branch `codap-1650-hot-spot-notifications`. Never commit to `main`.
- Run `npm` commands from `v3`. Run `git` commands from the repository root (`v3`'s parent).
- **Commits:** each task ends with a commit. The message given is a proposal: show it to the user and get
  their approval of the text before committing (see the repository's `CLAUDE.md`).
- Code style: no semicolons, 120-character lines, at most a one-line comment on each new notification
  function.
- Run one test file with `npm test -- <pattern>`, for example `npm test -- map-notifications`.
- Write each test first and watch it fail before writing the code (@superpowers:test-driven-development).

### How the control tests see notifications

A notification is only sent when the model's history service has a `notify` function. The control tests
create their own history service, so they give it a Jest mock and read what it was called with. This pattern
is used in Tasks 3 to 6 (it was checked against the current code):

```ts
// A tile that the notification functions accept as a map
const tile = { id: "MAP1", content: { type: "Map" } } as any

function createNotifyingPointLayer() {
  const notify = jest.fn()
  const historyService = new AppHistoryService()
  historyService.setDependencies({ notify })
  const pointLayer = MapPointLayerModel.create(undefined, { historyService })
  // the `values` of each notification sent, in order
  const sentValues = () => notify.mock.calls.map(([message]) => message.values)
  return { pointLayer, notify, sentValues }
}
```

A layer made this way has no dataset, so `dataContext`, `dataContextId`, `collection`, and `collectionId` are
`undefined` in these tests. Task 1's unit tests cover those values.

---

### Task 1: Notification functions

**Files:**
- Modify: `v3/src/components/map/map-notifications.ts`
- Test: `v3/src/components/map/map-notifications.test.ts`

**Step 1: Write the failing tests**

Add the six new names to the import at the top of `map-notifications.test.ts`:

```ts
import {
  changeBaseMapNotification, changeGridSizeNotification, changeHotSpotColorBinningNotification,
  changeHotSpotColorRampNotification, changeHotSpotCustomColorNotification, changeHotSpotOpacityNotification,
  changeHotSpotResolutionNotification, changeMapCoordinatesNotification, hideSelectedCasesNotification,
  hideUnselectedCasesNotification, mapLegendAttributeChangeNotification, mapLegendChangeNotification,
  showAllCasesNotification, showHideHotSpotNotification
} from "./map-notifications"
```

Append to the end of the file. The file's existing mock of `updateTileNotification` copies `values` into the
message, so these tests see exactly what each function passes.

```ts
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
```

**Step 2: Run the tests to verify they fail**

Run: `npm test -- map-notifications`
Expected: FAIL. TypeScript reports that `map-notifications` has no exported member
`showHideHotSpotNotification` (and the other five).

**Step 3: Write the implementation**

In `map-notifications.ts`, add three imports (keep the import list in its existing order):

```ts
import { IMapPointLayerModel } from "./models/map-point-layer-model"
import { HotSpotColorRamp } from "./utilities/hot-spot-color-ramps"
import { HotSpotColorBins } from "./utilities/hot-spot-utils"
```

`IMapPointLayerModel` is used only as a type, so the import adds no runtime dependency.

Append to the end of the file:

```ts
const v2Id = (model?: { id: string }) => model ? toV2Id(model.id) : undefined
const toPercent = (fraction: number) => Math.round(fraction * 100)

// Each hot spot notificaiton names its layer by dataset and collection. The values are written out in every call
// because the plugin API docs are generated by reading these object literals.
export function showHideHotSpotNotification(
  mapTile: ITileModel | undefined, layer: IMapPointLayerModel | undefined, op: "show" | "hide"
) {
  if (mapTile?.content.type !== kMapTileType) return

  const dataset = layer?.dataConfiguration.dataset
  const collection = layer?.titleCollection
  return updateTileNotification(op === "show" ? "show hot spot" : "hide hot spot", {
    dataContext: dataset?.name, dataContextId: v2Id(dataset),
    collection: collection?.name, collectionId: v2Id(collection)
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
    dataContext: dataset?.name, dataContextId: v2Id(dataset),
    collection: collection?.name, collectionId: v2Id(collection)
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
    dataContext: dataset?.name, dataContextId: v2Id(dataset),
    collection: collection?.name, collectionId: v2Id(collection)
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
    dataContext: dataset?.name, dataContextId: v2Id(dataset),
    collection: collection?.name, collectionId: v2Id(collection)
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
    dataContext: dataset?.name, dataContextId: v2Id(dataset),
    collection: collection?.name, collectionId: v2Id(collection)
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
    dataContext: dataset?.name, dataContextId: v2Id(dataset),
    collection: collection?.name, collectionId: v2Id(collection)
  }, mapTile)
}
```

Do not fold the repeated values into a shared helper or a spread. The doc extractor (Task 7) names only the
keys it can see in the object literal passed to `updateTileNotification`. For the same reason the show/hide
operation is a ternary of two string literals, not a template string.

**Step 4: Run the tests to verify they pass**

Run: `npm test -- map-notifications`
Expected: PASS, including the file's existing tests.

**Step 5: Check that the doc extractor can read the new functions**

Run: `npm run plugin-api:extract | grep -A12 '"operation": ".* hot spot'`
Expected: seven entries (`show hot spot`, `hide hot spot`, and the five `change hot spot ...`), each with
`"resource": "component"` and a `valueKeys` list that includes `dataContext`, `dataContextId`, `collection`,
and `collectionId`, plus `from`/`to` (and `end` for the custom color) where they apply.

Then run: `npm run plugin-api:extract | grep -B2 -A6 'unresolvedNotifications' | grep -i 'hot spot'`
Expected: no output.

If a key is missing or an entry is unresolved, change the function so the extractor can read it (see
`v3/scripts/plugin-api/extract-plugin-api.mjs`, "pass 7") before going on. Do not regenerate the docs yet.

**Step 6: Commit**

```bash
git add v3/src/components/map/map-notifications.ts v3/src/components/map/map-notifications.test.ts
git commit -m "CODAP-1650: add hot spot notification functions"
```

---

### Task 2: Pass the map tile to the hot spot controls

The controls need the tile to build a notification. This task only threads the prop; nothing uses it yet, so
there is no new test.

**Files:**
- Modify: `v3/src/components/map/components/inspector-panel/map-layers-palette.tsx:103`
- Modify: `v3/src/components/map/components/inspector-panel/hot-spot/map-hot-spot-control.tsx`
- Modify: `v3/src/components/map/components/inspector-panel/hot-spot/map-hot-spot-resolution-slider.tsx`
- Modify: `v3/src/components/map/components/inspector-panel/hot-spot/map-hot-spot-binning-slider.tsx`

**Step 1: Add the prop to the two sliders**

In both `map-hot-spot-resolution-slider.tsx` and `map-hot-spot-binning-slider.tsx`, add the import

```ts
import { ITileModel } from "../../../../../models/tiles/tile-model"
```

change the props to

```ts
interface IProps {
  mapPointLayerModel: IMapPointLayerModel
  tile?: ITileModel
}
```

and destructure `tile` in the component's parameters: `{ mapPointLayerModel, tile }: IProps`.

**Step 2: Add the prop to `MapHotSpotControl` and pass it on**

In `map-hot-spot-control.tsx`, add the same import, then:

```ts
interface IProps {
  mapPointLayerModel?: IMapPointLayerModel
  tile?: ITileModel
}

export const MapHotSpotControl = observer(function MapHotSpotControl({ mapPointLayerModel, tile }: IProps) {
```

and in the JSX:

```tsx
<MapHotSpotResolutionSlider mapPointLayerModel={mapPointLayerModel} tile={tile}/>
...
<MapHotSpotBinningSlider mapPointLayerModel={mapPointLayerModel} tile={tile}/>
```

**Step 3: Pass the tile from the palette**

In `map-layers-palette.tsx`, which already has `tile` in its props:

```tsx
<MapHotSpotControl mapPointLayerModel={mapPointLayerModel} tile={tile}/>
```

**Step 4: Verify**

Run: `npm run build:tsc`
Expected: no errors. If lint reports `tile` as unused in a slider, that is resolved by Tasks 3 and 4; do
Tasks 2 to 4 before linting.

Run: `npm test -- map-hot-spot`
Expected: PASS (existing tests, unchanged).

**Step 5: Commit**

```bash
git add v3/src/components/map/components/inspector-panel
git commit -m "CODAP-1650: pass the map tile to the hot spot controls"
```

---

### Task 3: Resolution slider notification

**Files:**
- Modify: `v3/src/components/map/components/inspector-panel/hot-spot/map-hot-spot-resolution-slider.tsx`
- Test: `v3/src/components/map/components/inspector-panel/hot-spot/map-hot-spot-resolution-slider.test.tsx`

**Step 1: Write the failing tests**

Add the `tile` constant and `createNotifyingPointLayer` from
[How the control tests see notifications](#how-the-control-tests-see-notifications) below the file's existing
`createPointLayer`. Then add inside `describe("MapHotSpotResolutionSlider", ...)`:

```tsx
  it("notifies with the bandwidth before and after when a change is committed", async () => {
    const user = userEvent.setup()
    const { pointLayer, sentValues } = createNotifyingPointLayer()
    const { hotSpotModel } = pointLayer
    hotSpotModel.setIsVisible(true)
    const from = hotSpotModel.effectiveBandwidth
    render(<MapHotSpotResolutionSlider mapPointLayerModel={pointLayer} tile={tile}/>)

    const slider = screen.getByRole("slider")
    act(() => slider.focus())
    await user.keyboard("{End}")

    expect(sentValues()).toHaveLength(1)
    expect(sentValues()[0]).toMatchObject(
      { operation: "change hot spot resolution", from, to: hotSpotModel.bandwidth })
    expect(hotSpotModel.bandwidth).not.toBe(from)
  })

  it("doesn't notify when released at the committed bandwidth", async () => {
    const user = userEvent.setup()
    const { pointLayer, notify } = createNotifyingPointLayer()
    const { hotSpotModel } = pointLayer
    hotSpotModel.setIsVisible(true)
    // the slider's minimum, so pressing Home doesn't move it
    const bandwidth = 10000 * kResolutionRangeFactor
    hotSpotModel.setBandwidth(bandwidth)
    hotSpotModel.setDynamicBandwidth(bandwidth)
    render(<MapHotSpotResolutionSlider mapPointLayerModel={pointLayer} tile={tile}/>)

    const slider = screen.getByRole("slider")
    act(() => slider.focus())
    await user.keyboard("{Home}")

    expect(notify).not.toHaveBeenCalled()
  })
```

**Step 2: Run the tests to verify the first fails**

Run: `npm test -- map-hot-spot-resolution-slider`
Expected: the first new test FAILS with `sentValues()` having length 0. The second passes already; it guards
against a regression.

**Step 3: Write the implementation**

In `map-hot-spot-resolution-slider.tsx`, import the function:

```ts
import { changeHotSpotResolutionNotification } from "../../../map-notifications"
```

and change `commitBandwidth` so it captures `from` before the change (the `notify` function runs after it):

```ts
  const commitBandwidth = (bandwidth: number) => {
    const from = hotSpotModel.effectiveBandwidth
    if (bandwidth === from) {
      // Nothing to commit, so just end the in-progress change.
      hotSpotModel.setDynamicBandwidth(undefined)
      return
    }

    hotSpotModel.applyModelChange(() => {
      hotSpotModel.setBandwidth(bandwidth)
    }, {
      notify: () => changeHotSpotResolutionNotification(tile, mapPointLayerModel, from, bandwidth),
      undoStringKey: "V3.Undo.map.changeHotSpotResolution",
      redoStringKey: "V3.Redo.map.changeHotSpotResolution",
      log: logStringifiedObjectMessage("mapAction: %@", {
        mapAction: "changeHotSpotResolution", bandwidth, dataset: mapPointLayerModel.dataConfiguration.dataset?.name
      })
    })
  }
```

**Step 4: Run the tests to verify they pass**

Run: `npm test -- map-hot-spot-resolution-slider`
Expected: PASS.

**Step 5: Commit**

```bash
git add v3/src/components/map/components/inspector-panel/hot-spot/map-hot-spot-resolution-slider.tsx \
  v3/src/components/map/components/inspector-panel/hot-spot/map-hot-spot-resolution-slider.test.tsx
git commit -m "CODAP-1650: notify when the hot spot resolution changes"
```

---

### Task 4: Color binning slider notification

**Files:**
- Modify: `v3/src/components/map/components/inspector-panel/hot-spot/map-hot-spot-binning-slider.tsx`
- Test: `v3/src/components/map/components/inspector-panel/hot-spot/map-hot-spot-binning-slider.test.tsx`

**Step 1: Write the failing tests**

Add the `tile` constant and `createNotifyingPointLayer` below the file's existing `createPointLayer`. Then add
inside `describe("MapHotSpotBinningSlider", ...)`:

```tsx
  it("notifies with the color bins before and after when a change is committed", async () => {
    const user = userEvent.setup()
    const { pointLayer, sentValues } = createNotifyingPointLayer()
    pointLayer.hotSpotModel.setIsVisible(true)
    render(<MapHotSpotBinningSlider mapPointLayerModel={pointLayer} tile={tile}/>)

    const slider = screen.getByRole("slider")
    act(() => slider.focus())
    await user.keyboard("{ArrowLeft}")
    await user.keyboard("{ArrowLeft}")

    expect(sentValues()).toHaveLength(2)
    expect(sentValues()[0]).toMatchObject({ operation: "change hot spot color binning", from: "continuous", to: 10 })
    expect(sentValues()[1]).toMatchObject({ operation: "change hot spot color binning", from: 10, to: 9 })
  })

  it("reports an out-of-range count as the limit it is treated as", async () => {
    const user = userEvent.setup()
    const { pointLayer, sentValues } = createNotifyingPointLayer()
    pointLayer.hotSpotModel.setIsVisible(true)
    pointLayer.hotSpotModel.setColorBins(15)
    render(<MapHotSpotBinningSlider mapPointLayerModel={pointLayer} tile={tile}/>)

    const slider = screen.getByRole("slider")
    act(() => slider.focus())
    await user.keyboard("{ArrowLeft}")

    expect(sentValues()).toEqual([expect.objectContaining({ from: 10, to: 9 })])
  })

  it("doesn't notify when released at the committed value", async () => {
    const user = userEvent.setup()
    const { pointLayer, notify } = createNotifyingPointLayer()
    const { hotSpotModel } = pointLayer
    hotSpotModel.setIsVisible(true)
    // 2 is the slider's minimum, so pressing Home doesn't move it
    hotSpotModel.setColorBins(2)
    hotSpotModel.setDynamicColorBins(2)
    render(<MapHotSpotBinningSlider mapPointLayerModel={pointLayer} tile={tile}/>)

    const slider = screen.getByRole("slider")
    act(() => slider.focus())
    await user.keyboard("{Home}")

    expect(notify).not.toHaveBeenCalled()
  })
```

**Step 2: Run the tests to verify the first two fail**

Run: `npm test -- map-hot-spot-binning-slider`
Expected: the first two new tests FAIL because nothing was sent. The third passes already.

**Step 3: Write the implementation**

In `map-hot-spot-binning-slider.tsx`, import the function:

```ts
import { changeHotSpotColorBinningNotification } from "../../../map-notifications"
```

and change `commitColorBins`:

```ts
  const commitColorBins = (colorBins: HotSpotColorBins) => {
    // Do not commit when nothing has changed. Compare with the effective value so that an out-of-range
    // saved count isn't replaced by the limit it is already treated as.
    const from = hotSpotModel.effectiveColorBins
    if (colorBins === from) {
      hotSpotModel.setDynamicColorBins(undefined)
      return
    }

    hotSpotModel.applyModelChange(() => {
      hotSpotModel.setColorBins(colorBins)
    }, {
      notify: () => changeHotSpotColorBinningNotification(tile, mapPointLayerModel, from, colorBins),
      undoStringKey: "V3.Undo.map.changeHotSpotColorBinning",
      redoStringKey: "V3.Redo.map.changeHotSpotColorBinning",
      log: logStringifiedObjectMessage("mapAction: %@", {
        mapAction: "changeHotSpotColorBinning", colorBins, dataset: mapPointLayerModel.dataConfiguration.dataset?.name
      })
    })
  }
```

**Step 4: Run the tests to verify they pass**

Run: `npm test -- map-hot-spot-binning-slider`
Expected: PASS.

**Step 5: Commit**

```bash
git add v3/src/components/map/components/inspector-panel/hot-spot/map-hot-spot-binning-slider.tsx \
  v3/src/components/map/components/inspector-panel/hot-spot/map-hot-spot-binning-slider.test.tsx
git commit -m "CODAP-1650: notify when the hot spot color binning changes"
```

---

### Task 5: Show/hide, opacity, and color ramp notifications

**Files:**
- Modify: `v3/src/components/map/components/inspector-panel/hot-spot/map-hot-spot-control.tsx`
- Test: `v3/src/components/map/components/inspector-panel/hot-spot/map-hot-spot-control.test.tsx`

**Step 1: Write the failing tests**

Add the `tile` constant and `createNotifyingPointLayer` above `describe("MapHotSpotControl", ...)`. Add inside
the `describe`, at the end. The `afterEach` already there resets the feature flag.

```tsx
  // Notifications
  function mountNotifyingHotSpot() {
    featureFlagManager.setServerConfig({ mapHotSpot: "on" })
    const result = createNotifyingPointLayer()
    result.pointLayer.hotSpotModel.setIsVisible(true)
    render(<MapHotSpotControl mapPointLayerModel={result.pointLayer} tile={tile}/>)
    return result
  }

  it("notifies when the hot spot is hidden and shown", async () => {
    const user = userEvent.setup()
    const { sentValues } = mountNotifyingHotSpot()

    const checkbox = screen.getByRole("checkbox", { name: "V3.Inspector.map.hotSpot" })
    await user.click(checkbox)
    await user.click(checkbox)

    expect(sentValues().map(values => values.operation)).toEqual(["hide hot spot", "show hot spot"])
    // from the map tile
    expect(sentValues()[0]).toMatchObject({ id: 1, type: "DG.MapView", diType: "map" })
  })

  it("notifies with the opacity before and after, as percentages", async () => {
    const user = userEvent.setup()
    const { sentValues } = mountNotifyingHotSpot()

    const slider = screen.getByRole("slider", { name: "V3.Inspector.map.hotSpotOpacity" })
    act(() => slider.focus())
    await user.keyboard("{ArrowRight}")

    expect(sentValues()).toEqual([expect.objectContaining({ operation: "change hot spot opacity", from: 75, to: 76 })])
  })

  it("doesn't notify when the opacity is released at the committed value", async () => {
    const user = userEvent.setup()
    const { pointLayer, notify } = mountNotifyingHotSpot()
    // full opacity is the slider's maximum, so pressing End doesn't move it
    act(() => {
      pointLayer.hotSpotModel.setOpacity(1)
      pointLayer.hotSpotModel.setDynamicOpacity(1)
    })

    const slider = screen.getByRole("slider", { name: "V3.Inspector.map.hotSpotOpacity" })
    act(() => slider.focus())
    await user.keyboard("{End}")

    expect(notify).not.toHaveBeenCalled()
  })

  it("notifies with the color ramp before and after", async () => {
    const user = userEvent.setup()
    const { sentValues } = mountNotifyingHotSpot()

    await user.click(rampButton())
    await user.click(screen.getByRole("option", { name: "V3.Inspector.map.hotSpotColorRamp.viridis" }))

    expect(sentValues()).toEqual(
      [expect.objectContaining({ operation: "change hot spot color ramp", from: "heat", to: "viridis" })])
  })

  it("sends nothing when it has no tile", async () => {
    const user = userEvent.setup()
    featureFlagManager.setServerConfig({ mapHotSpot: "on" })
    const { pointLayer, notify } = createNotifyingPointLayer()
    render(<MapHotSpotControl mapPointLayerModel={pointLayer}/>)

    await user.click(screen.getByRole("checkbox", { name: "V3.Inspector.map.hotSpot" }))

    expect(pointLayer.hotSpotModel.isVisible).toBe(true)
    expect(notify).not.toHaveBeenCalled()
  })
```

`rampButton` is defined earlier in the same `describe`; these tests must come after it.

**Step 2: Run the tests to verify they fail**

Run: `npm test -- map-hot-spot-control`
Expected: the hide/show, opacity, and color ramp tests FAIL because nothing was sent. The two "doesn't
notify" / "sends nothing" tests pass already.

**Step 3: Write the implementation**

In `map-hot-spot-control.tsx`, import the functions:

```ts
import {
  changeHotSpotColorRampNotification, changeHotSpotOpacityNotification, showHideHotSpotNotification
} from "../../../map-notifications"
```

Add a `notify` to three handlers, capturing `from` before the change:

```ts
  const handleIsVisibleChange = (checked: boolean) => {
    const op = checked ? "show" : "hide"
    hotSpotModel.applyModelChange(() => {
      hotSpotModel.setIsVisible(checked)
    }, {
      notify: () => showHideHotSpotNotification(tile, mapPointLayerModel, op),
      undoStringKey: `V3.Undo.map.${op}HotSpot`,
      redoStringKey: `V3.Redo.map.${op}HotSpot`,
      log: logStringifiedObjectMessage("mapAction: %@", { mapAction: `${op}HotSpot`, dataset: datasetName })
    })
  }

  const commitOpacity = (opacity: number) => {
    const from = hotSpotModel.opacity
    if (opacity === from) {
      // Nothing to commit, so just end the in-progress change.
      hotSpotModel.setDynamicOpacity(undefined)
      return
    }

    hotSpotModel.applyModelChange(() => {
      hotSpotModel.setOpacity(opacity)
    }, {
      notify: () => changeHotSpotOpacityNotification(tile, mapPointLayerModel, from, opacity),
      undoStringKey: "V3.Undo.map.changeHotSpotOpacity",
      redoStringKey: "V3.Redo.map.changeHotSpotOpacity",
      log: logStringifiedObjectMessage("mapAction: %@",
        { mapAction: "changeHotSpotOpacity", opacity, dataset: datasetName })
    })
  }

  const handleColorRampChange = (newColorRamp: HotSpotColorRamp) => {
    const from = hotSpotModel.colorRamp
    hotSpotModel.applyModelChange(() => {
      hotSpotModel.setColorRamp(newColorRamp)
    }, {
      notify: () => changeHotSpotColorRampNotification(tile, mapPointLayerModel, from, newColorRamp),
      undoStringKey: "V3.Undo.map.changeHotSpotColorRamp",
      redoStringKey: "V3.Redo.map.changeHotSpotColorRamp",
      log: logStringifiedObjectMessage("mapAction: %@",
        { mapAction: "changeHotSpotColorRamp", colorRamp: newColorRamp, dataset: datasetName })
    })
  }
```

`op` must have the type `"show" | "hide"`; the ternary gives it that. `MapHotSpotColorRampSelect` already
calls `onColorRampChange` only for a different ramp, so the color ramp handler needs no no-change check.

**Step 4: Run the tests to verify they pass**

Run: `npm test -- map-hot-spot-control`
Expected: PASS.

**Step 5: Commit**

```bash
git add v3/src/components/map/components/inspector-panel/hot-spot/map-hot-spot-control.tsx \
  v3/src/components/map/components/inspector-panel/hot-spot/map-hot-spot-control.test.tsx
git commit -m "CODAP-1650: notify when the hot spot is shown, hidden, or restyled"
```

---

### Task 6: Custom color notification

The real color picker is awkward to drive in a test, and `map-hot-spot-control.test.tsx` relies on the real
`ColorSetting`. A Jest module mock applies to a whole file, so these tests go in a new file that replaces
`ColorSetting` with a button, the way `legend-color-controls.test.tsx` does.

**Files:**
- Modify: `v3/src/components/map/components/inspector-panel/hot-spot/map-hot-spot-control.tsx`
- Create: `v3/src/components/map/components/inspector-panel/hot-spot/map-hot-spot-custom-color.test.tsx`

**Step 1: Write the failing tests**

Create `map-hot-spot-custom-color.test.tsx`:

```tsx
import { act, render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { ISerializedActionCall, onAction } from "mobx-state-tree"
import { featureFlagManager } from "../../../../../models/feature-flags/feature-flag-manager"
import { AppHistoryService } from "../../../../../models/history/app-history-service"
import { MapPointLayerModel } from "../../../models/map-point-layer-model"
import { MapHotSpotControl } from "./map-hot-spot-control"

jest.mock("../../../../../utilities/translation/translate", () => ({
  t: (key: string) => key,
  translate: (key: string) => key
}))

// Stands in for the color picker: each button reports one color when clicked
jest.mock("../../../../common/color-setting", () => ({
  ColorSetting: ({ testIdSuffix, onColorChange }: any) => (
    <>
      <button data-testid={`pick-red-${testIdSuffix}`} onClick={() => onColorChange("#ff0000")}>red</button>
      <button data-testid={`pick-blue-${testIdSuffix}`} onClick={() => onColorChange("#0000ff")}>blue</button>
    </>
  )
}))

const tile = { id: "MAP1", content: { type: "Map" } } as any

function mountCustomRamp() {
  featureFlagManager.setServerConfig({ mapHotSpot: "on" })
  const notify = jest.fn()
  const historyService = new AppHistoryService()
  historyService.setDependencies({ notify })
  const pointLayer = MapPointLayerModel.create(undefined, { historyService })
  const { hotSpotModel } = pointLayer
  hotSpotModel.setIsVisible(true)
  hotSpotModel.setColorRamp("custom")
  render(<MapHotSpotControl mapPointLayerModel={pointLayer} tile={tile}/>)
  const sentValues = () => notify.mock.calls.map(([message]) => message.values)
  return { hotSpotModel, notify, sentValues }
}

describe("MapHotSpotControl custom colors", () => {
  afterEach(() => {
    act(() => featureFlagManager.setServerConfig({}))
  })

  it("notifies with the end and the color before and after", async () => {
    const user = userEvent.setup()
    const { hotSpotModel, sentValues } = mountCustomRamp()

    await user.click(screen.getByTestId("pick-red-hot-spot-low"))
    await user.click(screen.getByTestId("pick-blue-hot-spot-low"))
    await user.click(screen.getByTestId("pick-red-hot-spot-high"))

    expect(hotSpotModel.lowColor).toBe("#0000ff")
    expect(hotSpotModel.highColor).toBe("#ff0000")
    expect(sentValues()).toEqual([
      expect.objectContaining(
        { operation: "change hot spot custom color", end: "low", from: "#5b1a8c", to: "#ff0000" }),
      expect.objectContaining(
        { operation: "change hot spot custom color", end: "low", from: "#ff0000", to: "#0000ff" }),
      expect.objectContaining(
        { operation: "change hot spot custom color", end: "high", from: "#fff3a3", to: "#ff0000" })
    ])
  })

  it("doesn't commit or notify when the color picked is the current one", async () => {
    const user = userEvent.setup()
    const { hotSpotModel, notify } = mountCustomRamp()
    act(() => hotSpotModel.setLowColor("#ff0000"))

    const actions: ISerializedActionCall[] = []
    const disposer = onAction(hotSpotModel, action => actions.push(action))
    await user.click(screen.getByTestId("pick-red-hot-spot-low"))
    disposer()

    expect(actions.map(({ name }) => name)).not.toContain("applyModelChange")
    expect(notify).not.toHaveBeenCalled()
  })
})
```

`#5b1a8c` and `#fff3a3` are the model's default low and high colors (`kDefaultHotSpotLowColor`,
`kDefaultHotSpotHighColor`).

**Step 2: Run the tests to verify they fail**

Run: `npm test -- map-hot-spot-custom-color`
Expected: both FAIL. The first because nothing was sent; the second because picking the current color makes
an `applyModelChange` call.

**Step 3: Write the implementation**

In `map-hot-spot-control.tsx`, add `changeHotSpotCustomColorNotification` to the import from
`"../../../map-notifications"`, and change `handleCustomColorChange`:

```ts
  const handleCustomColorChange = (end: "Low" | "High", color: string) => {
    const from = end === "Low" ? hotSpotModel.lowColor : hotSpotModel.highColor
    if (color === from) return

    hotSpotModel.applyModelChange(() => {
      if (end === "Low") {
        hotSpotModel.setLowColor(color)
      } else {
        hotSpotModel.setHighColor(color)
      }
    }, {
      notify: () => changeHotSpotCustomColorNotification(
        tile, mapPointLayerModel, end === "Low" ? "low" : "high", from, color),
      undoStringKey: `V3.Undo.map.changeHotSpot${end}Color`,
      redoStringKey: `V3.Redo.map.changeHotSpot${end}Color`,
      log: logStringifiedObjectMessage("mapAction: %@",
        { mapAction: `changeHotSpot${end}Color`, color, dataset: datasetName })
    })
  }
```

**Step 4: Run the tests to verify they pass**

Run: `npm test -- map-hot-spot`
Expected: PASS for every hot spot test file, including the existing ones.

**Step 5: Commit**

```bash
git add v3/src/components/map/components/inspector-panel/hot-spot/map-hot-spot-control.tsx \
  v3/src/components/map/components/inspector-panel/hot-spot/map-hot-spot-custom-color.test.tsx
git commit -m "CODAP-1650: notify when a hot spot custom color changes"
```

---

### Task 7: Plugin API documentation

CI fails a PR whose notification tables don't match the code, so this is required. Read
`v3/doc/plugin-api/conventions.md`, the bullet "The notification tables are the one exception", first. The
`plugin-api-docs` skill lists the commands.

**Files:**
- Modify (generated): `v3/doc/plugin-api/plugin-api-inventory.json`
- Modify: `v3/doc/plugin-api/notifications.md`

**Step 1: Regenerate**

Run: `npm run plugin-api:generate`
Expected: it reports `notifications.md` and the inventory as changed. In `notifications.md`, the Map table
(between `<!-- BEGIN GENERATED: notifications-component-map -->` and its `END` marker) has new rows for the
seven operations, each with `_not yet described_` under "Fires when" and its keys in the last column.

Check `git diff v3/doc/plugin-api` and confirm nothing else on the page changed. If other blocks changed,
`main` has drifted; stop and ask.

**Step 2: Write the "Fires when" cells**

Edit only the "Fires when" cells of the new rows, in place. Leave the other columns as generated. Suggested
text:

| Operation | Fires when |
| --- | --- |
| `show hot spot`, `hide hot spot` | a layer's hot spot is turned on or off. Hot spot notifications are new in v3 |
| `change hot spot resolution` | the user finishes changing a hot spot's resolution. It does not fire during the drag. `from` and `to` are the kernel bandwidth in meters, so a larger number is a lower resolution |
| `change hot spot opacity` | the user finishes changing a hot spot's opacity. It does not fire during the drag. `from` and `to` are whole percentages |
| `change hot spot color ramp` | the user picks a different color ramp for a hot spot. `from` and `to` are `heat`, `viridis`, `cividis`, `monochrome` or `custom` |
| `change hot spot custom color` | the user picks the low or high color of a hot spot's custom ramp. `end` is `"low"` or `"high"`. Each pick sends one, and cancelling the picker sends one more restoring the original color |
| `change hot spot color binning` | the user finishes changing how many color classes a hot spot is drawn in. `from` and `to` are each a class count or `"continuous"` |

The generator may list `show hot spot` and `hide hot spot` as two rows. The conventions allow one row to name
several operations that share a description; follow how the existing
`hide selected cases`, `hide unselected cases`, `show all cases` row is written, then rerun the generator to
confirm it keeps the merged row.

**Step 3: Add the paragraph the table can't hold**

Below the Map table's `END GENERATED` marker, after the existing paragraph about `legendAttributeChange`, add:

```markdown
A map can have several point layers, each with its own hot spot, so the hot spot notifications say which
layer changed: `dataContext` and `dataContextId` are the name and id of the layer's data context, and
`collection` and `collectionId` are the name and id of the collection that holds its latitude and longitude attributes.
Together they identify one layer. The map's other notifications don't carry them. Undoing or redoing a hot
spot change sends no hot spot notification, only the usual undo notice. The hot spot layer is behind the
`mapHotSpot` feature flag, so these are sent only where it is turned on.
```

Do not change the `Verified` date at the top of the page; it is only updated when the whole page has been
re-checked against the code.

**Step 4: Regenerate and check**

Run: `npm run plugin-api:generate`
Expected: no further changes; the hand-written cells and the paragraph are kept.

Run: `npm run plugin-api:check`
Expected: exit code 0, with no drift and no `_not yet described_` rows reported.

**Step 5: Commit**

```bash
git add v3/doc/plugin-api
git commit -m "CODAP-1650: document the hot spot notifications"
```

---

### Task 8: Final verification

Use @superpowers:verification-before-completion: run each command and read its output before saying the work
is done.

**Step 1: Type check and lint**

Run: `npm run build:tsc`
Expected: no errors.

Run: `npm run lint`
Expected: no errors or warnings in the files this plan touched.

**Step 2: Tests**

Run: `npm test -- components/map`
Expected: PASS.

Run: `npm test`
Expected: PASS. If anything outside `components/map` fails, check whether it also fails on `main` before
changing anything.

**Step 3: Docs check**

Run: `npm run plugin-api:check`
Expected: exit code 0.

**Step 4: Try it in the app**

Start the app with `npm start` and turn the feature on (the `mapHotSpot` feature flag; see
`v3/src/models/feature-flags/`). Open a document with a map and a plugin that logs notifications, or set
`localStorage.debug = "plugins"` and watch the console. For each control in the hot spot section of the
map's layers palette, confirm one notification with the expected operation and values:

- Hot spot checkbox: `show hot spot` / `hide hot spot`
- Resolution, Opacity, Color binning sliders: one notification on release, none while dragging, none when
  released where it started
- Color menu: `change hot spot color ramp`
- Low color and High color (with the Custom ramp): `change hot spot custom color` on each pick

Check that `dataContext` and `collection` name the layer's dataset and collection.

**Step 5: Remove the planning documents**

The design and plan are working documents and were removed before merging for the previous hot spot story.
Confirm with the user, then:

```bash
git rm v3/doc/hot-spot-notifications-design.md v3/doc/hot-spot-notifications-plan.md
git commit -m "Remove planning docs."
```

Then follow the repository's pull request workflow in `CLAUDE.md` (draft PR titled `CODAP-1650: ...`, `v3`
label).
