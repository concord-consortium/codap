# CODAP-1640 Step 1: Date Bin Width Units Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** For a date attribute in a binned dot plot or histogram, let users give the bin width as a number of
seconds, minutes or hours, chosen from a unit dropdown next to the width field.

**Architecture:**
- `_binWidth` stays in seconds, so the binning, drawing, dragging and V2 `width` code is unchanged.
- A new saved property, `_binWidthUnit`, records the unit the width is shown in.
- First, a refactor consolidates the time-unit lists in `date-utils.ts`, so the bin unit and the slider width unit
  share one type.
- New date plots get a default unit and a count rounded to 1, 2 or 5 × 10ⁿ.
- The unit round-trips through V2 documents in the graph's `v3` extension namespace, like point shapes.

**Tech Stack:** TypeScript, MobX-State-Tree, React, react-aria-components, Jest + Testing Library, Cypress.

**Design doc:** `docs/plans/2026-12-07-codap-1640-time-bin-units.md`. Read it first.

**Conventions (from CLAUDE.md):**
- No semicolons; max line length 120.
- Every interactive element gets a kebab-case `data-testid`.
- **Before every commit**, show the proposed commit message to the user and get explicit approval. The messages
  below are proposals.
- End each commit message with:

  ```
  Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
  ```
- Run all commands from the repo root.

**Simplifications relative to the design doc:**
- `binWidthUnitCount` isn't added to the model. The palette computes the count itself because it shows
  `binDetails().binWidth`, which can be a default the model doesn't store.
- When the user edits the width field and then picks a unit from the menu, the field's blur commits the edit first,
  in the old unit.

**Changes made during implementation** (the task text below is otherwise as planned):
- **Changing the unit keeps the width** rather than the number. `handleBinWidthUnitChange` only calls
  `setBinWidthUnit`, and the field shows the same seconds in the new unit (2 hours → 120 minutes). The Task 6 test
  is "keeps the width when the unit changes".
- **The fields resync after every commit.** A `binCommitCount` state is bumped by each commit and is a dependency of
  the effect that resets the fields. So the fields show the model's values even when the model doesn't take an
  entry. The Enter and blur paths share `commitBinOption`.
- **The minimum bin width doesn't depend on the axis's current domain.** `enforceMinBinPixelWidth` uses
  `maxBinsForAxis` and `minBinWidthForAxis` (in `use-bin-boundary-drag.ts`, tested in
  `use-bin-boundary-drag.test.ts`), which depend only on the data's range and the axis length. Previously the same
  entry could be adjusted to a different width each time.
- **The Task 6 unit-menu test waits for the palette's on-mount focus of the width field** before opening the menu.
  Otherwise that focus can land after the click and close the menu.

---

### Task 1: Consolidate time units in `date-utils.ts`

**Files:**
- Modify: `src/utilities/date-utils.ts:15-103` and `determineLevels` (around line 131)
- Modify: `src/utilities/date-utils.test.ts:1-4, 127-135`

**Step 1: Update the tests to the new API (they will fail)**

In `src/utilities/date-utils.test.ts`, change the import (lines 1–4) to:

```ts
import {
  convertToDate, createDate, dateUnits, durationUnitMilliseconds, durationUnits, durationUnitSeconds,
  getDateUnitLabel, menuDurationUnits, offsetDateSeconds
} from "./date-utils"
```

Replace the `describe("duration units", ...)` block's first two tests with:

```ts
  it("are the date units plus week, largest first", () => {
    expect(durationUnits).toEqual(["year", "month", "week", "day", "hour", "minute", "second", "millisecond"])
    expect(dateUnits).toEqual(["year", "month", "day", "hour", "minute", "second", "millisecond"])
  })

  it("offer every unit but millisecond in menus", () => {
    expect(menuDurationUnits).toEqual(["year", "month", "week", "day", "hour", "minute", "second"])
  })

  it("convert to seconds with 7-day weeks, 30-day months and 365-day years", () => {
    const day = 24 * 60 * 60
    expect(durationUnitSeconds("second")).toBe(1)
    expect(durationUnitSeconds("minute")).toBe(60)
    expect(durationUnitSeconds("hour")).toBe(3600)
    expect(durationUnitSeconds("day")).toBe(day)
    expect(durationUnitSeconds("week")).toBe(7 * day)
    expect(durationUnitSeconds("month")).toBe(30 * day)
    expect(durationUnitSeconds("year")).toBe(365 * day)
    expect(durationUnitSeconds("millisecond")).toBe(0.001)
    expect(durationUnitMilliseconds("week")).toBe(7 * day * 1000)
  })
```

**Step 2: Run the tests and confirm they fail**

Run: `npm test -- src/utilities/date-utils.test.ts`
Expected: FAIL. TypeScript reports that `durationUnitMilliseconds` and `menuDurationUnits` aren't exported.

**Step 3: Implement**

In `src/utilities/date-utils.ts`, replace everything from the `// note that these strings should match ...` comment
(line 15) through the end of `unitsStringToMilliseconds` (line 82) with the block below. Keep `isDateUnit`,
`kDatePrecisionNone`, `datePrecisions`, `isDatePrecision` and `getDateUnitLabel` in their places, unchanged.

```ts
// Units of a length of time, largest first. Unlike the date units, these include week, which is a duration but
// not a precision a date can be shown to.
export const durationUnits = ["year", "month", "week", "day", "hour", "minute", "second", "millisecond"] as const
export type DurationUnit = typeof durationUnits[number]

// Units a date can be shown to (its precision): the duration units but week, in the same order. Note that this
// order should match the order of strings in DG.CaseTable.attributeEditor.datePrecisionOptions.
export type DateUnit = Exclude<DurationUnit, "week">
export const dateUnits: readonly DateUnit[] = durationUnits.filter((unit): unit is DateUnit => unit !== "week")

// Units offered by menus of durations, such as a slider's range width or a graph's bin width
export type MenuDurationUnit = Exclude<DurationUnit, "millisecond">
export const menuDurationUnits: readonly MenuDurationUnit[] =
  durationUnits.filter((unit): unit is MenuDurationUnit => unit !== "millisecond")

const kMsPerDay = 24 * 60 * 60 * 1000
// The length of each unit as a fixed duration. Months are 30 days and years 365; offsetDateSeconds does calendar
// arithmetic instead.
const kDurationUnitMilliseconds: Record<DurationUnit, number> = {
  year: 365 * kMsPerDay,
  month: 30 * kMsPerDay,
  week: 7 * kMsPerDay,
  day: kMsPerDay,
  hour: 60 * 60 * 1000,
  minute: 60 * 1000,
  second: 1000,
  millisecond: 1
}

export function durationUnitMilliseconds(unit: DurationUnit) {
  return kDurationUnitMilliseconds[unit]
}

export function durationUnitSeconds(unit: DurationUnit) {
  return kDurationUnitMilliseconds[unit] / 1000
}
```

Then:
- Delete the old `durationUnitSeconds` (lines 101–103), which is now defined above.
- In `offsetDateSeconds`, replace `count * unitsStringToMilliseconds(unit) / 1000` with
  `count * durationUnitSeconds(unit)`.
- In `determineLevels`, replace each `secondsConverter.kMinute` / `kHour` / `kDay` / `kMonth` / `kYear` with
  `durationUnitMilliseconds("minute")` / `("hour")` / `("day")` / `("month")` / `("year")`.

`secondsConverter` and `unitsStringToMilliseconds` are removed. Task 2 updates the remaining callers.

**Step 4: Run the tests and confirm they pass**

Run: `npm test -- src/utilities/date-utils.test.ts`
Expected: PASS.

(The build still fails until Task 2; don't commit yet.)

---

### Task 2: Move callers to the shared units; slider uses `MenuDurationUnit`

**Files:**
- Modify: `src/components/slider/slider-utils.ts:1-5, 88, 94-104`
- Modify: `src/components/slider/slider-model.ts:15, 106, 378`
- Modify: `src/components/slider/slider-registration.ts:9, 110`
- Modify: `src/components/slider/inspector-panel/slider-config-panel.tsx:10, 19, 43, 127`

**Step 1: Find every caller**

Run: `grep -rn "secondsConverter\|unitsStringToMilliseconds\|SliderWidthUnit\|kSliderWidthUnits" src`
Expected: matches only in the four files above.

**Step 2: Update them**
- Every `unitsStringToMilliseconds(x) / 1000` becomes `durationUnitSeconds(x)`. Update the imports to match.
  - `slider-model.ts:106`: `multiplier = durationUnitSeconds(self.dateMultipleOfUnit)`
  - `slider-model.ts:378`: `durationUnitSeconds("day") / 2`
  - `slider-registration.ts:110`: `multipleOf * durationUnitSeconds(dateMultipleOfUnit)`
  - `slider-utils.ts:88`: `(slider.multipleOf ?? 1) * durationUnitSeconds(slider.dateMultipleOfUnit ?? "day")`
- In `slider-utils.ts`:
  - Delete the `SliderWidthUnit` type and `kSliderWidthUnits` (lines 94–95).
  - In `getSliderWidthUnitChoices`, use `menuDurationUnits` and return type `MenuDurationUnit[]`.
  - Import `MenuDurationUnit` and `menuDurationUnits` from date-utils, and drop `DurationUnit` / `durationUnits`
    if they're no longer used.
- In `slider-config-panel.tsx`, replace `SliderWidthUnit` with `MenuDurationUnit`, imported from date-utils.

**Step 3: Type-check, lint and test**

Run: `npm run build:tsc`
Expected: no errors.

Watch for `types.enumeration([...dateUnits])` in `slider-model.ts` and `types.enumeration(datePrecisions)` in
`attribute.ts`. If TypeScript objects to the readonly array, spread it (`[...datePrecisions]`).

Run: `npm run lint`
Expected: no errors.

Run: `npm test -- date-utils slider`
Expected: all PASS, with no changes to the slider tests.

**Step 4: Commit (show the message to the user first)**

```bash
git add src/utilities/date-utils.ts src/utilities/date-utils.test.ts src/components/slider
git commit -F - <<'EOF'
Consolidate time units in date-utils [CODAP-1640]

Derive dateUnits from durationUnits, replace secondsConverter and unitsStringToMilliseconds with one table of unit
lengths, and share MenuDurationUnit between the slider's width menu and the coming bin width menu.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
```

---

### Task 3: Default date bin width in `BinDetails`

**Files:**
- Modify: `src/components/graph/plots/binned-dot-plot/bin-details.ts`
- Test: `src/components/graph/plots/binned-dot-plot/bin-details.test.ts`

**Step 1: Write the failing tests**

Append to `bin-details.test.ts`, inside the top-level `describe`:

```ts
  describe("default width for dates", () => {
    const day = 24 * 60 * 60

    it("uses the largest of hour, minute and second, with a 1, 2 or 5 × 10ⁿ count", () => {
      // 30 days / 4 = 180 hours, rounded down to 100 hours
      const month = new BinDetails(0, 30 * day, undefined, undefined, { isDate: true })
      expect(month.defaultBinWidthUnit).toBe("hour")
      expect(month.binWidth).toBe(100 * 3600)

      // 1 hour / 4 = 15 minutes, rounded down to 10 minutes
      const hour = new BinDetails(0, 3600, undefined, undefined, { isDate: true })
      expect(hour.defaultBinWidthUnit).toBe("minute")
      expect(hour.binWidth).toBe(600)

      // 100 seconds / 4 = 25 seconds, rounded down to 20 seconds
      const seconds = new BinDetails(0, 100, undefined, undefined, { isDate: true })
      expect(seconds.defaultBinWidthUnit).toBe("second")
      expect(seconds.binWidth).toBe(20)
    })

    it("uses fractions of a second for spans under four seconds", () => {
      // 1.2 seconds / 4 = 0.3 seconds, rounded down to 0.2 (well away from a rounding boundary)
      const binDetails = new BinDetails(0, 1.2, undefined, undefined, { isDate: true })
      expect(binDetails.defaultBinWidthUnit).toBe("second")
      expect(binDetails.binWidth).toBe(0.2)
    })

    it("keeps a given width and has no default unit", () => {
      const binDetails = new BinDetails(0, 30 * day, 7200, 0, { isDate: true })
      expect(binDetails.binWidth).toBe(7200)
      expect(binDetails.defaultBinWidthUnit).toBeUndefined()
    })

    it("leaves numeric defaults unchanged", () => {
      const binDetails = new BinDetails(0, 30 * day)
      expect(binDetails.binWidth).toBe(500000)
      expect(binDetails.defaultBinWidthUnit).toBeUndefined()
    })
  })

  describe("isFixedBinWidthUnit", () => {
    it("accepts only the fixed-length units", () => {
      expect(["hour", "minute", "second"].every(isFixedBinWidthUnit)).toBe(true)
      // calendar units, other units, non-strings
      ;["day", "month", "millisecond", "fortnight", "", undefined, null, 3600].forEach(value => {
        expect(isFixedBinWidthUnit(value)).toBe(false)
      })
    })
  })
```

Change the test file's import to `import { BinDetails, isFixedBinWidthUnit } from "./bin-details"`.

**Step 2: Run the tests and confirm they fail**

Run: `npm test -- bin-details`
Expected: FAIL (TypeScript errors: the constructor takes 4 arguments, and `defaultBinWidthUnit` and
`isFixedBinWidthUnit` don't exist).

**Step 3: Implement**

In `bin-details.ts`:

```ts
import { durationUnitSeconds, MenuDurationUnit } from "../../../../utilities/date-utils"
import { getPrecisionForValue, roundToPrecision } from "../../../../utilities/math-utils"

const kDefaultNumberOfBins = 4

// The units offered for a date bin width until calendar bins exist: those of fixed length, largest first
export const kFixedBinWidthUnits: readonly MenuDurationUnit[] = ["hour", "minute", "second"]

export function isFixedBinWidthUnit(value: unknown): value is MenuDurationUnit {
  return typeof value === "string" && (kFixedBinWidthUnits as readonly string[]).includes(value)
}

// A "nice" size no larger than the given one: 1, 2 or 5 × 10ⁿ
function niceBinSize(size: number) {
  const logSize = Math.log10(size)
  const significantDigit = Math.pow(10.0, Math.floor(logSize))
  const scaleFactor = Math.pow(10.0, logSize - Math.floor(logSize))
  const adjustedScaleFactor = scaleFactor < 2 ? 1 : scaleFactor < 5 ? 2 : 5
  return Math.max(significantDigit * adjustedScaleFactor, Number.MIN_VALUE)
}

export interface IBinDetailsOptions {
  // the values are dates (in seconds), so a default width is a nice number of hours, minutes or seconds
  isDate?: boolean
}
```

- Add a field `defaultBinWidthUnit?: MenuDurationUnit`.
- Change the constructor signature to
  `constructor(minValue: number, maxValue: number, binWidth?: number, binAlignment?: number,
  options?: IBinDetailsOptions)`.
- Replace `this.binWidth = binWidth || this.defaultBinWidth()` with:

```ts
    if (binWidth) {
      this.binWidth = binWidth
    } else if (options?.isDate) {
      const { unit, width } = this.defaultDateBinWidth() ?? {}
      this.binWidth = width
      this.defaultBinWidthUnit = unit
    } else {
      this.binWidth = this.defaultBinWidth()
    }
```

Rewrite `defaultBinWidth` to use the helper, and add `defaultDateBinWidth`:

```ts
  get hasRange() {
    return Number.isFinite(this.minValue) && Number.isFinite(this.maxValue) && this.minValue !== this.maxValue
  }

  defaultBinWidth() {
    if (!this.hasRange) return undefined
    return niceBinSize((this.maxValue - this.minValue) / kDefaultNumberOfBins)
  }

  // A nice number of the largest fixed-length unit that fits a quarter of the range
  defaultDateBinWidth(): Maybe<{ unit: MenuDurationUnit, width: number }> {
    if (!this.hasRange) return undefined
    const targetWidth = (this.maxValue - this.minValue) / kDefaultNumberOfBins
    const unit = kFixedBinWidthUnits.find(aUnit => targetWidth >= durationUnitSeconds(aUnit)) ?? "second"
    const unitSeconds = durationUnitSeconds(unit)
    return { unit, width: niceBinSize(targetWidth / unitSeconds) * unitSeconds }
  }
```

(`hasRange` is a getter, so it isn't a plain field and the model test's `toEqual` on `BinDetails` still passes.
`defaultBinWidthUnit` is `undefined` for numeric values, and `toEqual` ignores undefined properties.)

**Step 4: Run the tests and confirm they pass**

Run: `npm test -- bin-details binned-dot-plot-model`
Expected: PASS (existing tests included).

**Step 5: Commit (show the message to the user first)**

```bash
git add src/components/graph/plots/binned-dot-plot/bin-details.ts \
        src/components/graph/plots/binned-dot-plot/bin-details.test.ts
git commit -F - <<'EOF'
Default date bins to a nice number of hours, minutes or seconds [CODAP-1640]

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
```

---

### Task 4: `_binWidthUnit` on the binned plot model

**Files:**
- Modify: `src/components/graph/plots/binned-dot-plot/binned-dot-plot-model.ts`
- Test: `src/components/graph/plots/binned-dot-plot/binned-dot-plot-model.test.ts`

**Step 1: Write the failing tests**

Append inside the top-level `describe("BinnedDotPlotModel", ...)`:

```ts
  describe("bin width unit", () => {
    const day = 24 * 60 * 60
    function makeModel(primaryAttributeType: string, snap = {}) {
      const m = BinnedDotPlotModel.create(snap)
      m.setGraphContext({
        primaryRole: "x",
        primaryAttributeID: "attr1",
        primaryAttributeType,
        dataset: {} as any,
        getCaseDataArray: () => [{ caseID: "c1" }, { caseID: "c2" }]
      } as any)
      return m
    }
    const respondOptions = {
      axisProvider: { getNumericAxis: () => undefined } as any,
      primaryPlace: "bottom" as const,
      secondaryPlace: "left" as const,
      primaryAttrChanged: true
    }

    afterEach(() => { mockValueMap = kDefaultValueMap })

    it("defaults to seconds and round-trips through a snapshot", () => {
      expect(BinnedDotPlotModel.create().binWidthUnit).toBe("second")
      const m = BinnedDotPlotModel.create({ _binWidth: 7200, _binAlignment: 0, _binWidthUnit: "hour" })
      expect(m.binWidthUnit).toBe("hour")
      const snap = getSnapshot(m)
      expect(snap._binWidthUnit).toBe("hour")
      expect(BinnedDotPlotModel.create(snap)._binWidthUnit).toBe("hour")
    })

    it("sets and clears the unit", () => {
      const m = BinnedDotPlotModel.create()
      m.setBinWidthUnit("minute")
      expect(m.binWidthUnit).toBe("minute")
      m.setBinWidthUnit(undefined)
      expect(m._binWidthUnit).toBeUndefined()
    })

    it("initializes a date attribute's bins in the default unit", () => {
      mockValueMap = { c1: 0, c2: 30 * day }
      const m = makeModel("date")
      m.respondToPlotChange(respondOptions)
      expect(m.binWidthUnit).toBe("hour")
      expect(m.binWidth).toBe(100 * 3600)
    })

    it("clears the unit when a numeric attribute replaces a date", () => {
      const m = makeModel("numeric", { _binWidth: 7200, _binAlignment: 0, _binWidthUnit: "hour" })
      m.respondToPlotChange(respondOptions)
      expect(m._binWidthUnit).toBeUndefined()
    })
  })
```

Add `import { getSnapshot } from "mobx-state-tree"` at the top.

**Step 2: Run the tests and confirm they fail**

Run: `npm test -- binned-dot-plot-model`
Expected: FAIL (`_binWidthUnit` / `binWidthUnit` / `setBinWidthUnit` don't exist).

**Step 3: Implement** in `binned-dot-plot-model.ts`
- Import `MenuDurationUnit` and `menuDurationUnits` from `../../../../utilities/date-utils`.
- Props: add `_binWidthUnit: types.maybe(types.enumeration<MenuDurationUnit>([...menuDurationUnits]))`.
  The model accepts every menu unit, so adding calendar units later doesn't change the document format. Only the
  menu and the importer restrict the choice to `kFixedBinWidthUnits` for now.
- In the first `.views` block add:

  ```ts
    // the unit the bin width is shown in; the width itself is always in seconds
    get binWidthUnit(): MenuDurationUnit {
      return self._binWidthUnit ?? "second"
    },
  ```
- In `binDetailsFromValues`, pass the attribute type:

  ```ts
      const isDate = self.dataConfiguration?.primaryAttributeType === "date"
      return new BinDetails(minValue, maxValue, binWidth, binAlignment, { isDate })
  ```
- Add the action:

  ```ts
    setBinWidthUnit(unit?: MenuDurationUnit) {
      self._binWidthUnit = unit
    },
  ```
- In `respondToPlotChange`, inside `if (primaryAttrChanged || isBinnedPlotChanged)`:

  ```ts
        const { binAlignment, binWidth, defaultBinWidthUnit } = self.binDetails({ initialize: true })
        ...existing setBinAlignment / setBinWidth...
        // a date's bins get a unit; any other attribute's bins have none
        self.setBinWidthUnit(defaultBinWidthUnit)
  ```

**Step 4: Run the tests and confirm they pass**

Run: `npm test -- binned-dot-plot-model histogram`
Expected: PASS.

**Step 5: Commit (show the message to the user first)**

```bash
git add src/components/graph/plots/binned-dot-plot/binned-dot-plot-model.ts \
        src/components/graph/plots/binned-dot-plot/binned-dot-plot-model.test.ts
git commit -F - <<'EOF'
Save the unit a date bin width is shown in [CODAP-1640]

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
```

---

### Task 5: Round-trip the unit through V2 documents

**Files:**
- Modify: `src/v2/codap-v2-types.ts:~472` (the graph storage's `v3` block)
- Modify: `src/v2/codap-v2-type-utils.ts:181-215` (`IExportV3PropsOptions`, `exportV3Properties`)
- Modify: `src/components/graph/v2-graph-exporter.ts:~337` (the `exportV3Properties` call)
- Modify: `src/components/graph/v2-plot-importer.ts`
- Modify: `src/components/graph/v2-graph-importer.ts:189`
- Test: `src/components/graph/v2-graph-exporter.test.ts`, next to "V2 graph point shape round-trip"

**Step 1: Write the failing tests**

Append to `v2-graph-exporter.test.ts`:

```ts
describe("V2 graph bin width unit round-trip", () => {
  beforeEach(() => resetMocks())

  function binnedGraphComponent() {
    const { v2Document } = loadCodapDocument("mammals-dot-plots.codap")
    const v2GraphTile = v2Document.components.find(c => c.type === "DG.GraphView" &&
      (c.componentStorage as any).plotModels?.[0]?.plotClass === "DG.BinnedPlotModel")!
    return { v2Document, v2GraphTile }
  }

  function importGraph(v2Component: ICodapV2GraphComponent, v2Document: CodapV2Document) {
    const tile = v2GraphImporter({ v2Component, v2Document, ...mockImporterArgs })
    const content = isGraphContentModel(tile?.content) ? tile.content : undefined
    return { tile: tile!, content: content! }
  }

  function withV3(v2GraphTile: ICodapV2GraphComponent, v3: Record<string, unknown>) {
    return { ...v2GraphTile, componentStorage: { ...v2GraphTile.componentStorage, v3 } } as ICodapV2GraphComponent
  }

  it("writes no v3 binWidthUnit when no unit is set", () => {
    const { v2Document, v2GraphTile } = binnedGraphComponent()
    const { tile } = importGraph(v2GraphTile as ICodapV2GraphComponent, v2Document)
    const out = v2GraphExporter({ tile })
    expect((out?.componentStorage as any)?.v3?.binWidthUnit).toBeUndefined()
  })

  it("exports the unit into the v3 namespace and keeps the width in seconds", () => {
    const { v2Document, v2GraphTile } = binnedGraphComponent()
    const { tile, content } = importGraph(v2GraphTile as ICodapV2GraphComponent, v2Document)
    const plot = content.plot as IBinnedDotPlotModel
    plot.setBinWidth(7200)
    plot.setBinWidthUnit("hour")
    const storage = v2GraphExporter({ tile })?.componentStorage as any
    expect(storage.v3.binWidthUnit).toBe("hour")
    expect(storage.plotModels[0].plotModelStorage.width).toBe(7200)
  })

  it("imports a unit written by v3", () => {
    const { v2Document, v2GraphTile } = binnedGraphComponent()
    const { content } =
      importGraph(withV3(v2GraphTile as ICodapV2GraphComponent, { binWidthUnit: "minute" }), v2Document)
    expect((content.plot as IBinnedDotPlotModel).binWidthUnit).toBe("minute")
  })

  it("ignores units that aren't units", () => {
    const { v2Document, v2GraphTile } = binnedGraphComponent()
    const { content } = importGraph(withV3(v2GraphTile as ICodapV2GraphComponent, { binWidthUnit: "fortnight" }), v2Document)
    expect((content.plot as IBinnedDotPlotModel)._binWidthUnit).toBeUndefined()
  })
})
```

Add the imports: `IBinnedDotPlotModel` from `./plots/binned-dot-plot/binned-dot-plot-model`. Also make sure
`ICodapV2GraphComponent` and `CodapV2Document` are imported; both already are at lines 8–9.

**Step 2: Run the tests and confirm they fail**

Run: `npm test -- v2-graph-exporter`
Expected: the new tests FAIL (no `v3.binWidthUnit` on export; the unit isn't restored on import). Existing tests
still pass.

**Step 3: Implement**
- `codap-v2-types.ts`: in the graph storage's `v3?: { ... }` block, after `pointShape?: string`, add:

  ```ts
    // The unit a binned plot's bin width is shown in; the width itself is v2's plot model `width`, in seconds
    binWidthUnit?: string
  ```
- `codap-v2-type-utils.ts`:
  - Add `binWidthUnit?: string` to `IExportV3PropsOptions`.
  - In `exportV3Properties`, destructure it, compute `const _hasBinWidthUnit = binWidthUnit != null`, add it to
    the `||` chain, and spread `...(_hasBinWidthUnit ? { binWidthUnit } : {})` into `v3`.
- `v2-graph-exporter.ts`: in the `exportV3Properties(graph.dataConfiguration, { ... })` call, add:

  ```ts
        binWidthUnit: isBinnedPlotModel(graph.plot) ? graph.plot._binWidthUnit : undefined
  ```
  `isBinnedPlotModel` is already imported in this file.
- `v2-plot-importer.ts`:

  ```ts
  import { isFixedBinWidthUnit } from "./plots/binned-dot-plot/bin-details"

  interface IV2PlotImporterOptions {
    // from the graph's v3 namespace; only units bins can use are kept
    binWidthUnit?: string
  }

  export function v2PlotImporter(plotModel: ICodapV2PlotModel, options?: IV2PlotImporterOptions)
    ...
      case "DG.BinnedPlotModel": {
        const { dotsAreFused, alignment: _binAlignment, width: _binWidth } = plotModel.plotModelStorage
        const binWidthUnit = options?.binWidthUnit
        const _binWidthUnit = isFixedBinWidthUnit(binWidthUnit) ? binWidthUnit : undefined
        return { type: dotsAreFused ? "histogram" : "binnedDotPlot", _binAlignment, _binWidth, _binWidthUnit }
      }
  ```
- `v2-graph-importer.ts:189`: `const plot = v2PlotImporter(primaryPlot, { binWidthUnit: v3?.binWidthUnit })`

**Step 4: Run the tests and confirm they pass**

Run: `npm test -- v2-graph-exporter v2-graph-importer v2-plot`
Expected: PASS, including the existing round-trip test for "mammals-dot-plots".

**Step 5: Commit (show the message to the user first)**

```bash
git add src/v2/codap-v2-types.ts src/v2/codap-v2-type-utils.ts src/components/graph/v2-graph-exporter.ts \
        src/components/graph/v2-plot-importer.ts src/components/graph/v2-graph-importer.ts \
        src/components/graph/v2-graph-exporter.test.ts
git commit -F - <<'EOF'
Keep the bin width unit in v2 documents' v3 namespace [CODAP-1640]

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
```

---

### Task 6: Unit menu in the graph's configuration palette

**Files:**
- Modify: `src/components/graph/components/inspector-panel/display-config-palette.tsx`
- Modify: `src/components/graph/components/inspector-panel/display-config-palette.scss`
- Modify: `src/utilities/translation/lang/en-US.json5` (near `V3.Slider.rangeWidthUnit`, ~line 1596; or with the
  other `V3.Inspector.*` keys)
- Test: `src/components/graph/components/inspector-panel/display-config-palette.test.tsx`

**Step 1: Write the failing tests**

In the test file, make the translation mock also provide `translate`, which `getDateUnitLabel` uses:

```ts
jest.mock("../../../../utilities/translation/translate", () => ({
  t: (key: string) => key,
  translate: (key: string) => key
}))
```

Add `setBinWidthUnit: jest.fn()` to `createMockBinnedPlot`. Then add a new `describe` inside
`describe("DisplayConfigPalette")`:

```ts
  describe("date bin width unit", () => {
    function renderDateBins() {
      const binnedPlot = {
        ...createMockBinnedPlot({ showDisplayTypeSelection: true }),
        binWidth: 7200,
        binWidthUnit: "hour",
        binDetails: () => ({ binWidth: 7200, binAlignment: 0 })
      }
      const graphModel = createMockGraphModel(undefined, {
        plot: binnedPlot, dataConfiguration: { primaryAttributeType: "date" }
      })
      mockIsGraphContentModel.mockReturnValue(true)
      mockIsBinnedPlotModel.mockReturnValue(true)
      render(<DisplayConfigPalette tile={createMockTile(graphModel)} setShowPalette={mockSetShowPalette} />)
      const widthInput =
        within(screen.getByTestId("graph-bin-width-setting")).getByRole<HTMLInputElement>("textbox")
      return { binnedPlot, graphModel, widthInput }
    }

    it("shows the width as a count of the unit", () => {
      const { widthInput } = renderDateBins()
      expect(widthInput).toHaveValue("2")
      expect(screen.getByTestId("graph-bin-width-unit")).toHaveTextContent("V3.dateUnit.hour.other")
    })

    it("has no unit menu for a numeric attribute", () => {
      const binnedPlot = createMockBinnedPlot({ showDisplayTypeSelection: true })
      const graphModel = createMockGraphModel(undefined, { plot: binnedPlot })
      mockIsGraphContentModel.mockReturnValue(true)
      mockIsBinnedPlotModel.mockReturnValue(true)
      render(<DisplayConfigPalette tile={createMockTile(graphModel)} setShowPalette={mockSetShowPalette} />)
      expect(screen.queryByTestId("graph-bin-width-unit")).not.toBeInTheDocument()
    })

    it("commits a typed count in the unit, logging the width in seconds", async () => {
      const user = userEvent.setup()
      const { binnedPlot, widthInput } = renderDateBins()
      // the palette focuses and selects the field two frames after mounting (see the bin width log test)
      await waitFor(() => {
        expect(widthInput).toHaveFocus()
        expect(widthInput.selectionEnd).toBe(widthInput.value.length)
      })
      await user.type(widthInput, "3{Enter}", { initialSelectionStart: 0, initialSelectionEnd: 1 })
      expect(binnedPlot.setBinWidth).toHaveBeenCalledWith(3 * 3600)
      expect(mockLogMessageWithReplacement).toHaveBeenCalledWith(
        "change %@ from %@ to %@", { changedProperty: "binWidth", fromValue: 7200, toValue: 10800 })
    })

    it("keeps the width when the unit changes", async () => {
      const user = userEvent.setup()
      const { binnedPlot, graphModel, widthInput } = renderDateBins()
      // wait for the palette's on-mount focus of the width field, which would otherwise close the menu
      await waitFor(() => expect(widthInput).toHaveFocus())
      await user.click(screen.getByTestId("graph-bin-width-unit"))
      await user.click(await screen.findByTestId("graph-bin-width-unit-minute"))
      expect(graphModel.applyModelChange).toHaveBeenCalled()
      expect(binnedPlot.setBinWidthUnit).toHaveBeenCalledWith("minute")
      // The width stays 7200 seconds; only the unit it's shown in changes. (Clicking the menu blurs the width
      // field, which commits its unchanged value.)
      binnedPlot.setBinWidth.mock.calls.forEach(([width]: [number]) => expect(width).toBe(7200))
    })
  })
```

**Step 2: Run the tests and confirm they fail**

Run: `npm test -- display-config-palette`
Expected: the new tests FAIL (no unit menu; the field shows `7200`). The existing tests still pass.

**Step 3: Implement**

`en-US.json5`: add `"V3.Inspector.graphBinWidthUnit": "Bin width unit",`.

`display-config-palette.tsx`:
- Imports:
  - add `Button, ListBox, ListBoxItem, Popover, Select, SelectValue` to the `react-aria-components` import
  - `import { durationUnitSeconds, getDateUnitLabel } from "../../../../utilities/date-utils"`
  - `import { isFixedBinWidthUnit, kFixedBinWidthUnits } from "../../plots/binned-dot-plot/bin-details"`
- After `const binDetails = ...`, add:

  ```ts
    // A date's bin width is edited as a count of a unit; the model's width is always in seconds.
    const isDateBins = !!binnedPlot && graphModel?.dataConfiguration?.primaryAttributeType === "date"
    const binWidthUnit = binnedPlot?.binWidthUnit ?? "second"
    const binWidthUnitSeconds = isDateBins ? durationUnitSeconds(binWidthUnit) : 1
    // twelve significant digits hide floating-point noise, e.g. in 7200 / 3600
    const formatBinWidth = (width?: number) =>
      isDateBins && width != null ? String(Number((width / binWidthUnitSeconds).toPrecision(12))) : String(width)
  ```
- Initialize `binWidthInput` with `formatBinWidth(binDetails?.binWidth)`. In the `useEffect` that syncs the inputs,
  use `setBinWidthInput(formatBinWidth(binDetails?.binWidth))` and add `isDateBins` and `binWidthUnitSeconds` to its
  deps.
- Add a helper that turns a typed value into the model's value, and use it in both `handleBinOptionKeyDown` and
  `handleBinOptionBlur`, in place of `Number(...)`:

  ```ts
    // a typed bin width is a count of the unit; alignment is entered as is
    const modelValue = (option: BinOption, typed: string) =>
      option === "binWidth" ? Number(typed) * binWidthUnitSeconds : Number(typed)
  ```
  That is, `const value = modelValue(option, (e.target as HTMLInputElement).value)`, and likewise in blur. The log's
  `toValue` is then in seconds, which keeps it V2-compatible.
- Add the unit change handler:

  ```ts
    // Changing the unit keeps the width; the field shows it in the new unit
    const handleBinWidthUnitChange = (newUnit: React.Key | null) => {
      if (!binnedPlot || !isFixedBinWidthUnit(newUnit) || newUnit === binWidthUnit) return
      graphModel?.applyModelChange(() => {
        binnedPlot.setBinWidthUnit(newUnit)
      }, {
        log: logMessageWithReplacement("change %@ from %@ to %@",
                { changedProperty: "binWidthUnit", fromValue: binWidthUnit, toValue: newUnit }),
        undoStringKey: "DG.Undo.graph.changeBinWidth",
        redoStringKey: "DG.Redo.graph.changeBinWidth",
        notify: tile ? tileNotification(`change bin parameter`, {}, tile) : undefined
      })
    }
  ```
- In the JSX, inside `<div className="inline-input-group" data-testid="graph-bin-width-setting">`, right after the
  closing `</TextField>`, add:

  ```tsx
                    <If condition={isDateBins}>
                      <Select
                        aria-label={t("V3.Inspector.graphBinWidthUnit")}
                        className="bin-width-unit-select"
                        value={binWidthUnit}
                        onChange={handleBinWidthUnitChange}
                      >
                        <Button className="bin-width-unit-button" data-testid="graph-bin-width-unit">
                          {/* a SelectValue, so the unit is part of the button's accessible name */}
                          <SelectValue>{getDateUnitLabel(binWidthUnit, Number(binWidthInput))}</SelectValue>
                          <span aria-hidden="true" className="select-arrow">▾</span>
                        </Button>
                        <Popover offset={0} data-testid="graph-bin-width-unit-popover">
                          <ListBox>
                            {kFixedBinWidthUnits.map(unit => (
                              <ListBoxItem key={unit} id={unit} data-testid={`graph-bin-width-unit-${unit}`}>
                                {getDateUnitLabel(unit, 2)}
                              </ListBoxItem>
                            ))}
                          </ListBox>
                        </Popover>
                      </Select>
                    </If>
  ```

`display-config-palette.scss`: inside the `.codap-inspector-palette .display-config-palette .inline-input-group`
block, add styles copied from the slider's `.slider-select` and `.slider-date-unit-select` rules
(`src/components/slider/inspector-panel/slider-settings-panel.scss:81-136`), so the button joins the input's right
edge:

```scss
  .bin-width-unit-select .bin-width-unit-button {
    align-items: center;
    background: vars.$palette-hover-bg;
    border: none;
    border-radius: 0 4px 4px 0;
    cursor: pointer;
    display: flex;
    font-size: 14px;
    font-weight: 500;
    gap: 4px;
    min-width: 80px;
    padding: 2px 10px 2px 6px;

    &[data-hovered] { background: vars.$accent-light-3; }
    &[data-pressed], &[aria-expanded="true"] { background: vars.$accent-light-2; }
    &[data-focus-visible] { outline: 2px solid vars.$focus-outline-color; }

    .select-arrow {
      color: vars.$palette-icon-color;
      margin-left: auto;
      transition: transform 0.15s ease;
    }
    &[aria-expanded="true"] .select-arrow { transform: rotate(180deg); }
  }
```

(The popover and list box styles are global, in `src/components/inspector-panel.scss:463+`.)

**Step 4: Run the tests and confirm they pass**

Run: `npm test -- display-config-palette`
Expected: PASS.

Run: `npm run lint && npm run build:tsc`
Expected: no errors. The `codap/require-testid` rule is satisfied by the testids above.

**Step 5: Commit (show the message to the user first)**

```bash
git add src/components/graph/components/inspector-panel src/utilities/translation/lang/en-US.json5
git commit -F - <<'EOF'
Choose a date bin width in seconds, minutes or hours [CODAP-1640]

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
```

---

### Task 7: Cypress test

**Files:**
- Modify: `cypress/e2e/graph.spec.ts`. Add a separate `context("Graph date bin width unit")` at the end of the
  file. The other graph tests load the mammals sample, which has no date attribute.

The context's `beforeEach` opens `cypress/fixtures/attribute-types.codap`, whose `Date` attribute spans 1787–2017,
the same way `cypress/e2e/slider.spec.ts:628-632` does. It then creates a graph, puts `Date` on the x-axis, selects
the graph and groups into bins. Two tests:

1. **"defaults to a number of hours and keeps the width when the unit changes".** The field shows `500000` and the
   menu shows hours. The menu has 3 options. After choosing minutes, the field shows `30000000`, and the number of
   bin boundaries (`.bin-ticks path.draggable-bin-boundary`) is unchanged.
2. **"adjusts a width that's too small to the same minimum every time".** Entering `1` gives a minimum greater than
   1, and entering `1` again gives exactly the same value.

Run (with `npm start` in another terminal; unset `ELECTRON_RUN_AS_NODE` if you're in VS Code):
`npm run test:cypress -- --spec cypress/e2e/graph.spec.ts`
Expected: PASS.

Commit (show the message to the user first):

```bash
git add cypress/e2e/graph.spec.ts
git commit -F - <<'EOF'
Test the date bin width unit menu [CODAP-1640]

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
```

---

### Task 8: Full verification and manual check

1. `npm run lint && npm run build:tsc && npm test`. Expected: all pass.
2. Manual check with `npm start`, opening `cypress/fixtures/attribute-types.codap`:
   - Graph `Date` on x and group into bins. The field shows `500000` and the menu shows **hours**. Bins draw.
   - Type `1000000`, then Enter. The bins widen. Undo restores 500000.
   - Pick **minutes**. The bins don't change and the field shows the same width in minutes (30000000). Undo/redo
     work.
   - Type a width that's too small, such as `1` minute, and press Enter. The field shows the minimum width, and
     entering `1` again gives exactly the same value.
   - Switch to a histogram and back. The unit is unchanged.
   - Replace `Date` with a numeric attribute. There's no menu and the widths are as before.
   - Keyboard: Tab from the width field to the unit button, open it with Enter or Space, choose with the arrows and
     Enter. Check that the surrounding RadioGroup doesn't swallow the arrow keys.
   - Save as a V2 document (File menu), reopen it in V3. The unit is preserved.
   - Open an older document that has date bins (or bin a date, then remove `_binWidthUnit` from the saved JSON). It
     shows the same width in **seconds**.
3. Update the design doc's status line if the user wants it marked as implemented.
