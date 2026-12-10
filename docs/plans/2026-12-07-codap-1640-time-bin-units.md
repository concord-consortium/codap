# CODAP-1640: Date/time bin widths in units — Design

**Status:** Draft (step 1 under review)
**Jira:** [CODAP-1640](https://concord-consortium.atlassian.net/browse/CODAP-1640)
**Branch:** `codap-1640-time-bins`

## Goal

When a graph bins a date/time attribute (binned dot plot or histogram), let users give the bin width in units they
understand. The full goal is a dropdown offering seconds, minutes, hours, days, weeks, months, years and decades, with
bins that line up with the clock and the calendar.

The work is staged:

- **Step 1 (this document's design section):** the fixed-length units second, minute and hour. The control is a
  number plus a unit dropdown.
- **Later steps:** the calendar units (day through decade), calendar-aligned bins, and custom alignment.

## Background: how binning works now

### Units

Bin width and alignment for date attributes are in **epoch seconds**, not milliseconds.
`dataDisplayGetNumericValue` (`src/components/data-display/data-display-value-utils.ts`) converts a date to its
millisecond timestamp and divides by 1000. `_binWidth` and `_binAlignment` on `BinnedDotPlotModel` are stored in
those seconds. V2 used the same convention, so the V2 importer and exporter pass the values straight through.

### Default width and alignment

The defaults are computed in `BinDetails` (`src/components/graph/plots/binned-dot-plot/bin-details.ts`). Dates get
no special treatment:

- **Width:** (max − min) / 4, rounded to a "nice" value (1, 2 or 5 × 10ⁿ). For dates this gives widths such as
  500,000 s (about 5.8 days) for a month of data, or 10,000,000 s (about 116 days) for a year.
- **Alignment:** the largest multiple of the width that is ≤ min. For dates that is a multiple of the width counted
  from 1970-01-01 UTC, which lines up with nothing on the calendar or the clock.

The defaults are computed when the plot first becomes binned or the primary attribute changes
(`BinnedDotPlotModel.respondToPlotChange` with `initialize: true`). After that they are stored in the model.

On a binned date plot, the axis is still drawn by `DateAxisHelper`. Its calendar labels don't follow the bins. The
inspector shows the raw seconds for both width and alignment.

### Which time units vary in length

In local time, which is how CODAP shows dates:

| Unit | Fixed length? | Why it varies |
|---|---|---|
| second, minute | yes | (JavaScript ignores leap seconds) |
| hour | yes | Width is constant. The fall-back hour on a daylight-saving change repeats a clock label |
| day | no | 23 or 25 hours on daylight-saving change days |
| week | no | Contains daylight-saving change days |
| month | no | 28–31 days |
| year, decade | no | Leap years |

### Precedent for variable-size bins

Graphs have none. Every user of `BinDetails` assumes `edge(i) = minBinEdge + i × binWidth`:

- the cell map: `Math.floor((value − min) / binWidth)` in `graph-data-configuration-model.ts`
- histogram bar width (`histogram.tsx`)
- the bin-boundary hit test and drag (`histogram-utils.ts`, `use-bin-boundary-drag.ts`)
- the axis ticks (`binnedAxisTicks`, `nonDraggableAxisTicks`)
- the bin lookup in `histogram-model.ts`
- the count adornment
- the normal curve's amplitude and histogram

The only variable-width bins in the app are the choropleth **legend** bins (quantile and log-spaced), in
`math-utils.ts` and `choropleth-legend.ts`.

Code we can reuse:

- `offsetDateSeconds` (`src/utilities/date-utils.ts`) already does calendar month/year arithmetic in local time.
- `DurationUnit`, `durationUnitSeconds` and `getDateUnitLabel` already exist, including week, with translated
  singular and plural labels.
- The slider's range-width control (`slider-config-panel.tsx`) is already a number field plus a date-unit dropdown.

## Decisions so far

- **Time zone:** calendar bins use the viewer's local time, to match how dates are shown. The same document may bin
  differently in another time zone.
- **Week start:** the locale's first day of the week (Intl week info), falling back to Sunday.
- **Dragging:** bin boundaries are not draggable when a calendar unit is chosen. Revisit when the unit count and
  alignment become editable.
- **Existing documents:** keep their current bins, shown in seconds.
- **Scope of the first step:** second, minute and hour only, plus a number input for the count. Custom alignment
  for date bins is left for later. Both the count and alignment must be kept in mind so later steps are additive.
- **Default bins (step 1):** the largest of hour / minute / second that fits, with the count rounded to 1, 2 or
  5 × 10ⁿ. Large hour counts are acceptable (see below).
- **Changing the unit:** choosing a new unit keeps the width and shows it in the new unit, so "2 hours" becomes
  "120 minutes". (An earlier version kept the number instead, so "5 seconds" became "5 minutes". That made the
  width jump, often below the minimum bin width, which then adjusted it.)

## Step 1 design: second / minute / hour

These three units have fixed lengths, so bins stay uniform. `BinDetails`, the cell map, histogram geometry and
dragging are unchanged. The V2 import/export gains one `v3` field for the unit (see "V2 import/export").

### Preparatory refactor: one list of time units (`src/utilities/date-utils.ts`)

There are several overlapping unit lists today:

| List | Contents | Used for |
|---|---|---|
| `dateUnits` / `DateUnit` | year … millisecond (no week) | Date *precision*: case table, slider's "multiple of" unit. Order matches V2's precision menu strings |
| `durationUnits` / `DurationUnit` | `dateUnits` + week | Lengths of time: unit labels, seconds conversion |
| `SliderWidthUnit` (`slider-utils.ts`) | `durationUnits` − millisecond | Slider range-width menu |
| `secondsConverter`, `unitsStringToMilliseconds`, `durationUnitSeconds` | — | Three ways to get a unit's length |

Before the bin work, as its own commit with no change in behavior:

1. **`durationUnits` is the master list**, largest first. Derive `dateUnits` from it by removing `"week"`, which
   keeps the V2 order. `type DateUnit = Exclude<DurationUnit, "week">`. `isDateUnit`, `DatePrecision` and the
   slider's `types.enumeration([...dateUnits])` keep working.
2. **One table of unit lengths**, `Record<DurationUnit, number>` in seconds, replaces `secondsConverter` and
   `unitsStringToMilliseconds`. `durationUnitSeconds` reads from it; current callers of the other two move to it.
   The values stay the same (month = 30 days, year = 365 days).
3. **One type for the duration menus**:
   - `type MenuDurationUnit = Exclude<DurationUnit, "millisecond">`, with a matching `menuDurationUnits` array.
   - It replaces `SliderWidthUnit` and `kSliderWidthUnits` in `slider-utils.ts` and is reused for the bin width
     unit.

Left alone:
- **Precision and duration stay separate types.** A date isn't shown "to the week", so deriving one from the other
  states the relationship without merging the two ideas.
- **`EDateTimeLevel`**, the date axis's numeric levels, is an axis refactor that isn't needed here.
- **`dateTimeDurationUnit` in `graph-utils.ts`** uses 365.25 days per year, where the table uses 365. That
  inconsistency is noted but not changed here.
- **`decade`** is decided in the calendar step. Adding it to the master list would also add it to the slider's
  width menu for very long spans, and it needs new translated strings.

### Model (`binned-dot-plot-model.ts`)

- Add a persisted prop `_binWidthUnit: types.maybe(types.enumeration([...menuDurationUnits]))`.
  - The model accepts the full set of units from step 1. The **menu** offers only the fixed-length units (hour,
    minute, second) for now, so adding calendar units later changes the menu, not the document format.
  - A missing value means seconds, so existing documents keep their bins in seconds.
  - Until calendar bins exist, treat a calendar unit coming from a document or plugin as seconds, or reject it.
- `_binWidth` keeps its meaning: **seconds**. Nothing downstream changes, and V2 export still writes the width in
  seconds.
- New views:
  - `binWidthUnit`, which falls back to `"second"`.
  - `binWidthUnitCount = binWidth / durationUnitSeconds(unit)`: the number shown in the field.
- New action `setBinWidthUnit(unit?)`.
- `HistogramModel` extends `BinnedDotPlotModel`, so it inherits these. Check that switching between binned dot plot
  and histogram carries `_binWidthUnit` the same way it carries `_binWidth` and `_binAlignment`.
- When the primary attribute changes, `respondToPlotChange` re-initializes the bins. At that point, set a unit for a
  date attribute and clear it otherwise.

**Toward calendar units.** A calendar unit can't be stored as a count of seconds. When those units arrive:

- Store the count separately (e.g. `_binUnitCount`).
- Have `binDetails()` return a calendar implementation of a shared bin interface (`getBinEdge(i)`,
  `getBinForValue(v)`, `getBinMidpoint(i)`, `totalNumberOfBins`, `minBinEdge`, `maxBinEdge`).
- Replace every `minBinEdge + i × binWidth` / `floor((v − min) / binWidth)` site listed above with calls to that
  interface.
- Compute each edge as an offset from the anchor, not by stepping from the previous edge, so month-end clamping
  doesn't drift.
- `_binAlignment` (a date, in seconds) can serve as that anchor once custom alignment is supported.

Keeping the unit in its own property now makes that change additive.

### Inspector (`display-config-palette.tsx`)

- When `dataConfiguration.primaryAttributeType === "date"`, put a unit `Select` next to the bin-width `Input`. In
  step 1 it offers hours, minutes and seconds (a subset of `menuDurationUnits`). It is built the same way as the
  slider's width control:
  - react-aria `Select` / `Button` / `Popover` / `ListBox`
  - `getDateUnitLabel(unit, count)` for labels
- The field shows the width as a count of the unit, formatted so floating-point noise doesn't show
  (7200 / 3600 → `2`).
- After every commit (Enter, blur or a unit change), the fields are reset from the model. So they show the width the
  model actually has, even when the model doesn't take the entry, for example when the minimum bin width sets the
  width back to what it was.
- Commit `setBinWidth(count × durationUnitSeconds(unit))` and `setBinWidthUnit(unit)` in a single
  `applyModelChange`. Reuse the existing `changeBinWidth` undo/redo strings and log message.
- **Changing the unit keeps the width**: only `setBinWidthUnit` is called, and the field re-expresses the same
  seconds in the new unit. A pending edit in the field is committed first, in the old unit, when the field blurs as
  the menu opens.
  - When calendar units arrive, this needs revisiting. A width in seconds can't be re-expressed exactly in months,
    so switching to or from a calendar unit will need a rule, such as rounding to a whole number of units.
- testids extend the existing `graph-bin-width-` prefix:
  - `graph-bin-width-unit` (the button)
  - `graph-bin-width-unit-popover`
  - `graph-bin-width-unit-{unit}` (the items)
- Add a `V3.` translation key for the menu's `aria-label`.
- Numeric attributes are unchanged.
- The alignment field is unchanged for now (still seconds for dates). It will be redesigned along with calendar
  alignment.

### Other places that write `binWidth`

- `enforceMinBinPixelWidth` and the end of a boundary drag (`use-bin-boundary-drag.ts`): keep the unit and allow a
  fractional count. Optional refinement: round a dragged width to a sensible precision in the chosen unit.
- **Minimum bin width** (`enforceMinBinPixelWidth`). Bins are too narrow when there are more of them than fit at
  `kMinBinScreenWidth` (20) pixels each. In that case the width becomes `range / (maxBins − 2)`, where `range` is the
  data's range and `maxBins` is the axis length / 20. The `− 2` allows for a partial bin at each end.
  - This depends only on the data and the axis length, so the same entry is always adjusted the same way.
  - Previously it was "20 pixels on the axis's current domain", and that domain depends on the previous width. The
    same entry then gave a different result each time.
  - The change applies to numeric attributes too.
  - Not done: rounding an adjusted date width to a whole or nice number of the unit.
- V2 import/export: see the next section.
- The legacy snapshot preprocessor in `graph-content-model.ts`: no change. Old snapshots have no unit, so they read
  as seconds.

### V2 import/export

V3 can save a graph as a V2 document, and a later V3 import must restore the unit. This follows the pattern used for
point shapes: V3-only properties go in the graph's `v3` extension namespace in `componentStorage`, and V2 ignores
them.

- **Export** (`v2-graph-exporter.ts`): pass the unit to `exportV3Properties` (`src/v2/codap-v2-type-utils.ts`), as
  `pointShape` is passed. Write `v3.binWidthUnit` only when the plot is binned and a unit is set. `width` in
  `plotModelStorage` stays in seconds, so V2 draws the same bins.
- **Import** (`v2-graph-importer.ts`): read `v3?.binWidthUnit` and add it to the binned plot snapshot from
  `v2PlotImporter` as `_binWidthUnit`. Ignore values that aren't valid units. Without it, the unit is seconds.
- **Types** (`src/v2/codap-v2-types.ts`): add `binWidthUnit?: string` to the graph storage's `v3` block.
- **No V2 changes.**
- **Limit, the same as for point shapes:** a V2 save drops the unit. V2 opens the document and ignores the `v3`
  block, which is fine. But V2 doesn't keep the block when it saves: `willSaveComponent` replaces `componentStorage`
  with a freshly built `createComponentStorage()` that has no `v3` key. A document saved by V2 reopens in V3 with
  the same width, shown in seconds. The point-shape importer documents the same behavior.
- **Later, calendar units:** V2 can't draw calendar bins. V3 will export an approximate `width` in seconds for V2 to
  draw, and put the unit and count in the `v3` block for V3 to restore.

## Default bins

The current default reads as, for example, `500000 seconds` for a month of data. Step 1 default for a date
attribute:

1. Target width = range / 4, as now.
2. Choose the largest of hour, minute and second that the target width holds at least one of.
3. Round the count in that unit with the existing rule (1, 2 or 5 × 10ⁿ), so a month of data gives "200 hours".
   We use the existing rule, which changes the code least, rather than numbers that suit each unit
   (such as 1/2/3/4/6/12 hours or 1/2/5/10/15/30 minutes).
4. Alignment: keep the current rule. It lands on the clock for seconds and minutes, and for hours in time zones whose
   offset is a whole number of hours. Calendar-aware alignment comes with the calendar units.

Until the calendar units exist, wide ranges produce large hour counts (e.g. 2000 hours). That is acceptable for
step 1.

The rounding lives in `BinDetails.defaultBinWidth`. A date-unit path there (or beside it) keeps numeric attributes
unaffected.

Open question for a later step: once calendar units exist, should the default be the largest unit that gives at least
~4 bins, aligned to the start of that unit (local midnight, the locale's first day of the week, the 1st of the month,
Jan 1, years divisible by 10)?

## Files (step 1)

- `src/components/graph/plots/binned-dot-plot/binned-dot-plot-model.ts`: `_binWidthUnit`, views, action,
  initialization
- `src/components/graph/plots/binned-dot-plot/bin-details.ts`: date default width
- `src/components/graph/components/inspector-panel/display-config-palette.tsx` and `.scss`: the unit select
- `src/utilities/date-utils.ts`: the unit-list refactor (master `durationUnits`, derived `dateUnits`, one
  seconds table, `MenuDurationUnit`); reuse `getDateUnitLabel`
- `src/components/slider/slider-utils.ts` and slider callers of `secondsConverter` / `unitsStringToMilliseconds`:
  switch to the shared type and table
- `src/utilities/translation/lang/en-US.json5`: the menu's aria-label
- `src/components/graph/v2-graph-exporter.ts`, `src/components/graph/v2-graph-importer.ts`,
  `src/v2/codap-v2-type-utils.ts`, `src/v2/codap-v2-types.ts`: `v3.binWidthUnit`

## Verification

- Jest:
  - Unit-list refactor: existing `date-utils`, slider and graph tests pass unchanged; add a test that `dateUnits`
    equals `durationUnits` without week, in the original order, and that the seconds table matches the old values.
  - `binned-dot-plot-model.test.ts`: the unit defaults to seconds; the count and the stored seconds agree; the
    snapshot round-trips; undo/redo of a width + unit change.
  - `bin-details.test.ts`: the date default width picks the right unit and rounds the count to 1, 2 or 5 × 10ⁿ.
  - An inspector test: a typed number commits count × unit seconds; changing the unit keeps the width; the fields
    show the model's width after a commit the model doesn't take.
  - `use-bin-boundary-drag.test.ts`: the minimum bin width depends only on the range and the axis length, and keeps
    every bin at least 20 pixels wide whatever the alignment.
  - V2 export/import tests (alongside the existing graph V2 round-trip and point-shape tests): `v3.binWidthUnit` is
    written when set, omitted when not, and restored on import; a missing or invalid value gives seconds.
- `npm run lint` and `npm run build:tsc`.
- Manual: bin a date attribute.
  - The field and menu appear, and switching units keeps the bins and re-expresses the width.
  - Undo/redo works.
  - Save as a V2 document with hours in V3, reopen in V3 → still hours. Open the same file in V2 → the same bins
    are drawn.
  - An existing document opens showing its number + "seconds".
  - A numeric attribute shows no menu.
  - A histogram behaves the same as a binned dot plot.
- Cypress: add a date-attribute case to the bin-width inspector spec.
