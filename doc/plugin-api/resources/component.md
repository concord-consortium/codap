# component

> **Applies to:** CODAP v3 · **Verified:** 2026-10-02
> · Parts of this page are generated — see [conventions](../conventions.md).

A component is a tile in the CODAP workspace — a graph, a case table, a map, a slider, a web
view. Plugins use this resource to put components on screen, move and resize them, read how a
user has configured one, and close them again. Closing is not always deletion — see
[Known limitations](#known-limitations). Creating most components and closing one go on CODAP's
undo history, as they do from CODAP's interface; see
[Undo and redo](../guides/undo-and-redo.md#what-the-history-holds).

Every component shares a common set of properties. Each **component type** adds its own on top,
and those type-specific properties are where most of the detail lives.

## Supported actions

<!-- BEGIN GENERATED: actions -->
| Action | Supported |
|---|---|
| `get` | ✓ |
| `create` | ✓ |
| `update` | ✓ |
| `delete` | ✓ |
| `notify` | ✓ |
| `register` | — |
| `unregister` | — |
<!-- END GENERATED: actions -->

## Resource selector patterns

<!-- BEGIN GENERATED: selectors -->
| Pattern | Actions |
|---|---|
| `component[<name-or-id>]` | get, update, delete, notify |
| `component` | create |
<!-- END GENERATED: selectors -->

`<name-or-id>` accepts a component's name, its title, or its numeric id. CODAP returns the first
component that matches any of the three, so duplicate titles resolve silently to whichever comes
first, and a component *titled* `5` can shadow the component whose id is 5. Match on id where it
matters.

`get` does not always return `title`: a component with no title of its own omits the key.

<!-- BEGIN GENERATED: scope -->
This resource is **not** scoped to a data context, so the default-data-context rule does not
apply. Naming a `dataContext` in the selector has no effect.
<!-- END GENERATED: scope -->

## Component types

Eleven component types are available to plugins.

| `type` | What it is |
|---|---|
| `calculator` | The calculator |
| `caseCard` | Case card view of a data set |
| `caseTable` | Case table view of a data set |
| `game` | A plugin, in a web view |
| `graph` | A graph |
| `guideView` | A multi-page guide, in a web view |
| `imageComponentView` | An image, in a web view |
| `map` | A map |
| `slider` | A slider |
| `text` | A text box |
| `webView` | A plain web view |

`game`, `guideView`, `imageComponentView` and `webView` are all web views, and all four accept
and return a `URL`. They differ in how the component presents itself and in the `type` CODAP
reports back: a `guideView` is a multi-page guide with `items`, a `game` hosts a plugin, and an
`imageComponentView` shows an image. A component reports the type it was created as, as in v2,
until a plugin in it connects to CODAP, when it reports `game`.

`create` also accepts `image`, v2's name for an image component. The component it makes reports
`imageComponentView`, though the reply to `create` repeats the type you sent, as v2's did.

## Values

### Properties every component has

Properties are grouped by the interface that declares them. Names beginning `v2` or `ICodapV2`
are CODAP v2's own vocabulary, carried forward so v2 plugins keep working; the rest were added in
v3.


<!-- BEGIN GENERATED: values source=V2Component -->
| Property | Type | |
|---|---|---|
| `cannotClose` | `boolean` | optional |
| `contentDimensions` | `{ width?: number; height?: number }` | optional |
| `dimensions` | `{ width: number; height: number }` | optional |
| `id` | `number` | optional |
| `isResizable` | `boolean \| { width: boolean, height: boolean }` | optional |
| `isVisible` | `boolean` | optional |
| `name` | `string` | optional |
| `position` | `string \| { left: number; top: number }` | optional |
| `title` | `string` | optional |
| `type` | `string` | required |
<!-- END GENERATED: values -->

`type` is required when creating. On `create`, `title` falls back to `name` when only `name` is
given.

`dimensions` is the size of the whole component, its title bar included, on `create`, `get` and
`update`, as in v2, so a component created with a height of 300 is 300 pixels tall and `get` returns
that size. On `create`, `contentDimensions` is the size of the component's content instead: CODAP
adds its title bar, so a content height of 300 makes a component 334 pixels tall. If both give a
width or a height, `contentDimensions` wins for that side. `update` ignores `contentDimensions`. A
width or height that is not a positive number is ignored: `create` uses the default for that side,
and `update` keeps its current value; text that reads as a number, such as `"450"`, is used. A
plugin sizing its own tile should use [`interactiveFrame`](interactive-frame.md#sizing-the-plugin),
which takes either size.

Two of these behave differently from the table:

- **`isVisible` is never returned by `get`**, and `create` ignores it — a component created with
  `isVisible: false` is visible. Only `update` honors it. To read whether a component is on
  screen, use [`componentList`](component-list.md), whose `hidden` is the inverse.
- **`position` accepts a string or an object on `create`, but only an object on `update`.** A
  string position sent to `update` is dropped silently.

`title: ""` on `update` clears the title. The component then shows its `name` if it has one, and
otherwise its default title, and `get` returns no `title`. A case table or case card shows its data
context's title whatever its own title is, so for those the change has no visible effect.

A number given as `title` is used as text, as in v2, so `title: 0` sets the title `0`.
`cannotClose` may be any value; CODAP stores whether it is truthy, as v2 read it.

`update` additionally accepts `currentGameName` as an alias for `name`, for v2 compatibility.
Neither it nor `currentGameUrl` is ever returned by `get`, and `currentGameUrl` works on `update`
only — a `create` carrying it, and no `URL`, makes a blank web view.

### graph

<!-- BEGIN GENERATED: values-graph source=V2Graph -->
| Property | Type | | Declared in |
|---|---|---|---|
| `cannotClose` | `boolean` | optional | `V2Component` |
| `contentDimensions` | `{ width?: number; height?: number }` | optional | `V2Component` |
| `dimensions` | `{ width: number; height: number }` | optional | `V2Component` |
| `id` | `number` | optional | `V2Component` |
| `isResizable` | `boolean \| { width: boolean, height: boolean }` | optional | `V2Component` |
| `isVisible` | `boolean` | optional | `V2Component` |
| `name` | `string` | optional | `V2Component` |
| `position` | `string \| { left: number; top: number }` | optional | `V2Component` |
| `title` | `string` | optional | `V2Component` |
| `type` | `"graph"` | required | `V2Graph` |
| `backgroundColor` | `string` | optional | `V2Graph` |
| `barChartFormula` | `string` | optional | `V2Graph` |
| `barChartScale` | `string` | optional | `V2Graph` |
| `captionAttributeID` | `number \| null` | optional | `V2Graph` |
| `captionAttributeName` | `string \| null` | optional | `V2Graph` |
| `dataContext` | `string` | optional | `V2Graph` |
| `displayOnlySelectedCases` | `boolean` | optional | `V2Graph` |
| `enableNumberToggle` | `boolean` | optional | `V2Graph` |
| `filterFormula` | `string` | optional | `V2Graph` |
| `hiddenCases` | `number[]` | optional | `V2Graph` |
| `legendAttributeID` | `number \| null` | optional | `V2Graph` |
| `legendAttributeName` | `string \| null` | optional | `V2Graph` |
| `numberToggleLastMode` | `boolean` | optional | `V2Graph` |
| `plotType` | `string` | optional | `V2Graph` |
| `pointColor` | `string` | optional | `V2Graph` |
| `pointSize` | `number` | optional | `V2Graph` |
| `pointsAreFusedIntoBars` | `boolean` | optional | `V2Graph` |
| `primaryAxis` | `string` | optional | `V2Graph` |
| `rightNumericAttributeID` | `number \| null` | optional | `V2Graph` |
| `rightNumericAttributeName` | `string \| null` | optional | `V2Graph` |
| `rightSplitAttributeID` | `number \| null` | optional | `V2Graph` |
| `rightSplitAttributeName` | `string \| null` | optional | `V2Graph` |
| `showConnectingLines` | `boolean` | optional | `V2Graph` |
| `showMeasuresForSelection` | `boolean` | optional | `V2Graph` |
| `strokeColor` | `string` | optional | `V2Graph` |
| `strokeSameAsFill` | `boolean` | optional | `V2Graph` |
| `topSplitAttributeID` | `number \| null` | optional | `V2Graph` |
| `topSplitAttributeName` | `string \| null` | optional | `V2Graph` |
| `transparent` | `boolean` | optional | `V2Graph` |
| `xAttributeID` | `number \| null` | optional | `V2Graph` |
| `xAttributeName` | `string \| null` | optional | `V2Graph` |
| `xAttributeType` | `string` | optional | `V2Graph` |
| `xLowerBound` | `number` | optional | `V2Graph` |
| `xUpperBound` | `number` | optional | `V2Graph` |
| `yAttributeID` | `number \| null` | optional | `V2Graph` |
| `yAttributeIDs` | `number[]` | optional | `V2Graph` |
| `yAttributeName` | `string \| null` | optional | `V2Graph` |
| `yAttributeNames` | `string[]` | optional | `V2Graph` |
| `yAttributeType` | `string` | optional | `V2Graph` |
| `yLowerBound` | `number` | optional | `V2Graph` |
| `yUpperBound` | `number` | optional | `V2Graph` |
| `y2AttributeID` | `number \| null` | optional | `V2Graph` |
| `y2AttributeName` | `string \| null` | optional | `V2Graph` |
| `y2AttributeType` | `string` | optional | `V2Graph` |
| `y2LowerBound` | `number` | optional | `V2Graph` |
| `y2UpperBound` | `number` | optional | `V2Graph` |
<!-- END GENERATED: values-graph -->

Three of the properties above are assembled from the current plot rather than read from the
graph, so whether `get` returns them depends on the plot:

| Property | When `get` returns it |
|---|---|
| `pointsAreFusedIntoBars` | always |
| `barChartScale` | only when the graph is a bar chart |
| `barChartFormula` | only when the graph is a bar chart *and* a formula is set |

`update` accepts all three. On a graph that isn't a bar chart, a valid `barChartScale` is ignored.

**`plotType` and `primaryAxis` are read-only.** `get` returns both; neither can be set on
`create` or `update`. `primaryAxis` follows from which attributes are on which axes, so it is
read-only by design. `plotType` is a known gap — a user can change the plot type from the UI and
a plugin cannot. Every other property `get` returns can be sent back to `update`.

**`showConnectingLines` is ignored on `create`.** Set it with a following `update`.

**A `dataContext` or an attribute that isn't found is refused.** `create` and `update` reply
`success: false` with an error naming it (see [Errors](#errors)). Nothing is created or changed,
including the title, position and other properties sent in the same request, and no notification
is sent. The same holds for an attribute a role can't take, for a `yAttributeIDs`,
`yAttributeNames` or `hiddenCases` that isn't an array, and, on `update`, for a `barChartScale`
that isn't one of the scales, a `pointsAreFusedIntoBars` that isn't `true` or `false`, and
`pointsAreFusedIntoBars: true` on a graph whose points aren't fused and can't be (but see [Known
limitations](#known-limitations)). v2 did not support `hiddenCases`, `barChartScale` or
`pointsAreFusedIntoBars`, and ignored them. `dataContext` can be the data set's name, title or
id. Attributes, by id or by name, are looked for in that data set; on `update` without one, in
the graph's data set, or the document's first if the graph has none, which the graph is then
linked to. An `update` that names no data context and no attribute links no data set, and its
other settings, such as `pointColor` or `backgroundColor`, still apply, even in a document with no
data sets (where any attribute named is one that isn't found). `null` means no attribute: on
`update`, an id of `null` removes the attribute even when a name is sent with it; on `create`, a
name sent with a `null` id is used. An empty name is ignored. This is a deliberate change from
v2, which created the graph anyway and replied with success. A `create` with no `dataContext`
uses a document's only data set and assigns its attributes, as v2 did (v2 looked only in its
child collection). With several data sets, it links none and ignores the attributes. That is a v3
choice: v2 still chose one when exactly one of them had a visible case table or case card.

### slider

A slider is backed by a global value. `globalValueName` must name one that already exists, and a
global can have only one slider.

**Omitting `globalValueName` on `create` discards everything else you sent.** CODAP makes a
default slider and ignores `lowerBound`, `upperBound`, `multipleOf`, `scaleType` and the
animation settings, reporting success. A malformed `multipleOf`, `scaleType`,
`dateMultipleOfUnit`, `rangeWidthUnit`, bound or animation setting is still refused. Always name a global when creating a
slider with properties, or set them with a following `update`.

`lowerBound` and `upperBound` apply on `create` only when **both** are given; one alone is ignored.
Each must be a finite number or text that reads as one, as for `value`; anything else, `Infinity`
and `NaN` included, is refused on `create` and `update` with `lowerBound must be a number.` or
`upperBound must be a number.`, and nothing changes. A lower bound above the upper bound is
accepted, so a plugin can move both bounds in two requests.

`animationRate` must be a finite number other than 0, or text that reads as one, and is refused
otherwise with `animationRate must be a number other than 0.` A negative rate is taken as positive,
as the inspector takes it. v2 ignored an `animationRate` sent by a plugin.

`animationDirection` and `animationMode` are numeric indexes, not names. `value` is honored on
`update` only, and must be a number or text that reads as one, as for `update global`; anything
else is refused with `global values must be numbers`, and nothing changes. As in v2, the value is
rounded to the slider's `multipleOf`, if it has one, but it isn't kept within the slider's axis; a
value too large to round is used as sent. Sending only `multipleOf` rounds the current value. A
value set with `update global` on the slider's global value is rounded the same way.

`multipleOf` must be a number or text that reads as one, as for `value`, and is stored as a
number. Anything else is refused on `create` and `update` with `multipleOf must be a number.`, and
nothing changes. A negative `multipleOf` is taken as positive, as the inspector takes it. v2
ignored a `multipleOf` sent by a plugin, so a request v2 accepted with a malformed `multipleOf` is
now refused as a whole.

<!-- BEGIN GENERATED: values-slider source=V2Slider -->
| Property | Type | | Declared in |
|---|---|---|---|
| `cannotClose` | `boolean` | optional | `V2Component` |
| `contentDimensions` | `{ width?: number; height?: number }` | optional | `V2Component` |
| `dimensions` | `{ width: number; height: number }` | optional | `V2Component` |
| `id` | `number` | optional | `V2Component` |
| `isResizable` | `boolean \| { width: boolean, height: boolean }` | optional | `V2Component` |
| `isVisible` | `boolean` | optional | `V2Component` |
| `name` | `string` | optional | `V2Component` |
| `position` | `string \| { left: number; top: number }` | optional | `V2Component` |
| `title` | `string` | optional | `V2Component` |
| `type` | `"slider"` | required | `V2Slider` |
| `animationDirection` | `number` | optional | `V2Slider` |
| `animationMode` | `number` | optional | `V2Slider` |
| `animationRate` | `number` | optional | `V2Slider` |
| `globalValueName` | `string` | optional | `V2Slider` |
| `multipleOf` | `number` | optional | `V2Slider` |
| `dateMultipleOfUnit` | `string` | optional | `V2Slider` |
| `rangeWidthUnit` | `string` | optional | `V2Slider` |
| `scaleType` | `string` | optional | `V2Slider` |
| `upperBound` | `number` | optional | `V2Slider` |
| `lowerBound` | `number` | optional | `V2Slider` |
| `value` | `number` | optional | `V2Slider` |
<!-- END GENERATED: values-slider -->

`rangeWidthUnit` is the unit a date visibility or selection slider's width is shown in, in its
Configuration palette: `year`, `month`, `week`, `day`, `hour`, `minute` or `second`. The palette
offers three of them, chosen from the span of the slider's dates. `get` reports it only for a date
visibility or selection slider: the unit set, while the span still offers it, else the largest unit
the span offers. Any other unit is refused with `Unsupported dateUnit <value>`, and nothing
changes. It is new in v3.

`get` also returns properties that describe what the slider is configured to do, which are read
only: `create` and `update` ignore them. `sliderType` is `variable`, `visibility` or
`selection`. While the slider is bound to an attribute, `dataContext` and `attribute` name it, and a
visibility or selection slider adds its range as `lowValue` and `highValue`. Its notifications
carry the same properties, without `type`, as `state`; see
[Notifications](../notifications.md#slider).

### map

<!-- BEGIN GENERATED: values-map source=V2Map -->
| Property | Type | | Declared in |
|---|---|---|---|
| `cannotClose` | `boolean` | optional | `V2Component` |
| `contentDimensions` | `{ width?: number; height?: number }` | optional | `V2Component` |
| `dimensions` | `{ width: number; height: number }` | optional | `V2Component` |
| `id` | `number` | optional | `V2Component` |
| `isResizable` | `boolean \| { width: boolean, height: boolean }` | optional | `V2Component` |
| `isVisible` | `boolean` | optional | `V2Component` |
| `name` | `string` | optional | `V2Component` |
| `position` | `string \| { left: number; top: number }` | optional | `V2Component` |
| `title` | `string` | optional | `V2Component` |
| `type` | `"map"` | required | `V2Map` |
| `center` | `[number, number]` | optional | `V2Map` |
| `dataContext` | `string` | optional | `V2Map` |
| `legendAttributeName` | `string` | optional | `V2Map` |
| `zoom` | `number` | optional | `V2Map` |
| `geoRaster` | `V2MapGeoRaster` | optional | `V2Map` |
<!-- END GENERATED: values-map -->

**A map's `get` reports what `update` sets.** A map with several data sets, one per layer,
reports the legend attribute of the first visible layer that has one as `legendAttributeName`,
with that layer's data set as `dataContext`, so `create` accepts the pair. With no legend, it
reports the first layer's data set. `center` is `[latitude, longitude]`; until the map has been
shown or given a center, it is `[0, 0]`. `zoom` is missing until the map has been shown or given
one, and `geoRaster` when the map has none. `geoRaster` is ignored on
`create`; set it with a following `update`. v2 meant to report the data context, legend
attribute, center and zoom, but looked for them where a map didn't keep them, so a map's `get`
reported none of them.

**A `dataContext`, or a `legendAttributeName` in it, that isn't found is refused** on `create`,
as on a graph, and nothing is created. As in v2, `create` uses `legendAttributeName` only with a
`dataContext`. On `update`, `legendAttributeName` works as choosing the attribute from the legend's
menu: each data set the map's visible layers show that has the attribute gives it to one of those
layers. A name none of those data sets has is refused, as is any name on a map whose layers are all
hidden, and nothing in the request is applied. A map that shows no data ignores it.

A map's `geoRaster` is an object of its own:

<!-- BEGIN GENERATED: values-geo-raster source=V2MapGeoRaster -->
| Property | Type | |
|---|---|---|
| `type` | `string` | required |
| `url` | `string` | required |
| `opacity` | `number` | optional |
<!-- END GENERATED: values-geo-raster -->

### caseTable

For `create`, `dataContext` names an existing data context. For `caseTable` only, CODAP also
accepts the data context's name in `name` — a v2 compatibility shim that does not apply to
`caseCard`. If neither is given, CODAP shows a table for the plugin's
[default data context](../README.md#the-default-data-context), or replies `dataContext required`
if the plugin has none. v2 showed a table for every data context in the document; CODAP shows only
the plugin's own.

<!-- BEGIN GENERATED: values-case-table source=V2CaseTable -->
| Property | Type | | Declared in |
|---|---|---|---|
| `cannotClose` | `boolean` | optional | `V2Component` |
| `contentDimensions` | `{ width?: number; height?: number }` | optional | `V2Component` |
| `dimensions` | `{ width: number; height: number }` | optional | `V2Component` |
| `id` | `number` | optional | `V2Component` |
| `isResizable` | `boolean \| { width: boolean, height: boolean }` | optional | `V2Component` |
| `isVisible` | `boolean` | optional | `V2Component` |
| `name` | `string` | optional | `V2Component` |
| `position` | `string \| { left: number; top: number }` | optional | `V2Component` |
| `title` | `string` | optional | `V2Component` |
| `type` | `"caseTable"` | required | `V2CaseTable` |
| `dataContext` | `string` | optional | `V2CaseTable` |
| `horizontalScrollOffset` | `number` | optional | `V2CaseTable` |
| `isIndexHidden` | `boolean` | optional | `V2CaseTable` |
<!-- END GENERATED: values-case-table -->

### caseCard

`dataContext` is **required** for `create`, despite being optional in the table below, and must
name a data context that exists. Unlike `caseTable`, a card is never made for the default data
context.

<!-- BEGIN GENERATED: values-case-card source=V2CaseCard -->
| Property | Type | | Declared in |
|---|---|---|---|
| `cannotClose` | `boolean` | optional | `V2Component` |
| `contentDimensions` | `{ width?: number; height?: number }` | optional | `V2Component` |
| `dimensions` | `{ width: number; height: number }` | optional | `V2Component` |
| `id` | `number` | optional | `V2Component` |
| `isResizable` | `boolean \| { width: boolean, height: boolean }` | optional | `V2Component` |
| `isVisible` | `boolean` | optional | `V2Component` |
| `name` | `string` | optional | `V2Component` |
| `position` | `string \| { left: number; top: number }` | optional | `V2Component` |
| `title` | `string` | optional | `V2Component` |
| `type` | `"caseCard"` | required | `V2CaseCard` |
| `dataContext` | `string` | optional | `V2CaseCard` |
<!-- END GENERATED: values-case-card -->

### calculator

<!-- BEGIN GENERATED: values-calculator source=V2Calculator -->
| Property | Type | | Declared in |
|---|---|---|---|
| `cannotClose` | `boolean` | optional | `V2Component` |
| `contentDimensions` | `{ width?: number; height?: number }` | optional | `V2Component` |
| `dimensions` | `{ width: number; height: number }` | optional | `V2Component` |
| `id` | `number` | optional | `V2Component` |
| `isResizable` | `boolean \| { width: boolean, height: boolean }` | optional | `V2Component` |
| `isVisible` | `boolean` | optional | `V2Component` |
| `name` | `string` | optional | `V2Component` |
| `position` | `string \| { left: number; top: number }` | optional | `V2Component` |
| `title` | `string` | optional | `V2Component` |
| `type` | `"calculator"` | required | `V2Calculator` |
<!-- END GENERATED: values-calculator -->

### text

<!-- BEGIN GENERATED: values-text source=V2Text -->
| Property | Type | | Declared in |
|---|---|---|---|
| `cannotClose` | `boolean` | optional | `V2Component` |
| `contentDimensions` | `{ width?: number; height?: number }` | optional | `V2Component` |
| `dimensions` | `{ width: number; height: number }` | optional | `V2Component` |
| `id` | `number` | optional | `V2Component` |
| `isResizable` | `boolean \| { width: boolean, height: boolean }` | optional | `V2Component` |
| `isVisible` | `boolean` | optional | `V2Component` |
| `name` | `string` | optional | `V2Component` |
| `position` | `string \| { left: number; top: number }` | optional | `V2Component` |
| `title` | `string` | optional | `V2Component` |
| `type` | `"text"` | required | `V2Text` |
| `text` | `string \| SlateExchangeValue` | optional | `V2Text` |
<!-- END GENERATED: values-text -->

### webView and imageComponentView

<!-- BEGIN GENERATED: values-web-view source=V2WebView -->
| Property | Type | | Declared in |
|---|---|---|---|
| `cannotClose` | `boolean` | optional | `V2Component` |
| `contentDimensions` | `{ width?: number; height?: number }` | optional | `V2Component` |
| `dimensions` | `{ width: number; height: number }` | optional | `V2Component` |
| `id` | `number` | optional | `V2Component` |
| `isResizable` | `boolean \| { width: boolean, height: boolean }` | optional | `V2Component` |
| `isVisible` | `boolean` | optional | `V2Component` |
| `name` | `string` | optional | `V2Component` |
| `position` | `string \| { left: number; top: number }` | optional | `V2Component` |
| `title` | `string` | optional | `V2Component` |
| `type` | `"webView"` | required | `V2WebView` |
| `URL` | `string` | optional | `V2WebView` |
<!-- END GENERATED: values-web-view -->

### game

<!-- BEGIN GENERATED: values-game source=V2Game -->
| Property | Type | | Declared in |
|---|---|---|---|
| `cannotClose` | `boolean` | optional | `V2Component` |
| `contentDimensions` | `{ width?: number; height?: number }` | optional | `V2Component` |
| `dimensions` | `{ width: number; height: number }` | optional | `V2Component` |
| `id` | `number` | optional | `V2Component` |
| `isResizable` | `boolean \| { width: boolean, height: boolean }` | optional | `V2Component` |
| `isVisible` | `boolean` | optional | `V2Component` |
| `name` | `string` | optional | `V2Component` |
| `position` | `string \| { left: number; top: number }` | optional | `V2Component` |
| `title` | `string` | optional | `V2Component` |
| `type` | `"game"` | required | `V2Game` |
| `URL` | `string` | optional | `V2Game` |
| `currentGameUrl` | `string` | optional | `V2Game` |
| `currentGameName` | `string` | optional | `V2Game` |
<!-- END GENERATED: values-game -->

### guideView

<!-- BEGIN GENERATED: values-guide source=V2Guide -->
| Property | Type | | Declared in |
|---|---|---|---|
| `cannotClose` | `boolean` | optional | `V2Component` |
| `contentDimensions` | `{ width?: number; height?: number }` | optional | `V2Component` |
| `dimensions` | `{ width: number; height: number }` | optional | `V2Component` |
| `id` | `number` | optional | `V2Component` |
| `isResizable` | `boolean \| { width: boolean, height: boolean }` | optional | `V2Component` |
| `isVisible` | `boolean` | optional | `V2Guide` |
| `name` | `string` | optional | `V2Component` |
| `position` | `string \| { left: number; top: number }` | optional | `V2Component` |
| `title` | `string` | optional | `V2Component` |
| `type` | `"guideView"` | required | `V2Guide` |
| `currentItemIndex` | `number` | optional | `V2Guide` |
| `items` | `V2GuidePage[]` | optional | `V2Guide` |
| `URL` | `string` | optional | `V2Guide` |
<!-- END GENERATED: values-guide -->

`create` builds the guide's pages from `items` and shows the page at `currentItemIndex`, or the
first page; an index past the last page shows the last, and one that isn't a number the first.
With no `items`, the guide shows `URL`. Closing a guide hides it, as the user's close box does. A
document has one guide, as in v2: see [Known limitations](#known-limitations) for what a second
`create` does. `items` that isn't an array of objects whose `itemTitle` and `url` are strings is
refused on `create` and `update`; either may be `null`, as v2's documents write them.

On `update`, a guide with pages shows the page at `currentItemIndex`, so a `URL` sent with them is
ignored; a guide with no pages shows `URL`.

A guide's `items` are pages:

<!-- BEGIN GENERATED: values-guide-page source=V2GuidePage -->
| Property | Type | |
|---|---|---|
| `itemTitle` | `string` | required |
| `url` | `string` | required |
<!-- END GENERATED: values-guide-page -->

## Examples

Create a graph with two axes:

```json
{
  "action": "create",
  "resource": "component",
  "values": {
    "type": "graph",
    "name": "Height by Weight",
    "dataContext": "Mammals",
    "xAttributeName": "Weight",
    "yAttributeName": "Height",
    "dimensions": { "width": 400, "height": 300 }
  }
}
```

Read a graph back, to see how the user has reconfigured it:

```json
{
  "action": "get",
  "resource": "component[Height by Weight]"
}
```

```json
{
  "success": true,
  "values": {
    "dimensions": { "width": 400, "height": 300 },
    "id": 12,
    "name": "Height by Weight",
    "position": { "left": 100, "top": 100 },
    "title": "Height by Weight",
    "type": "graph",
    "backgroundColor": "#ffffff",
    "dataContext": "Mammals",
    "enableNumberToggle": false,
    "filterFormula": "",
    "hiddenCases": [],
    "plotType": "scatterPlot",
    "pointColor": "#e6805b",
    "pointSize": 1,
    "primaryAxis": "x",
    "showConnectingLines": false,
    "strokeColor": "#ffffff",
    "strokeSameAsFill": false,
    "transparent": false,
    "xAttributeID": 34,
    "xAttributeName": "Weight",
    "xAttributeType": "numeric",
    "xLowerBound": -10,
    "xUpperBound": 210,
    "yAttributeID": 33,
    "yAttributeIDs": [ 33 ],
    "yAttributeName": "Height",
    "yAttributeNames": [ "Height" ],
    "yLowerBound": -0.1,
    "yUpperBound": 1.3,
    "pointsAreFusedIntoBars": false
  }
}
```

Move and resize a component:

```json
{
  "action": "update",
  "resource": "component[Height by Weight]",
  "values": {
    "position": { "left": 20, "top": 40 },
    "dimensions": { "width": 600, "height": 400 }
  }
}
```

Bring a component to the front, then rescale it:

```json
{
  "action": "notify",
  "resource": "component[Height by Weight]",
  "values": { "request": "select" }
}
```

```json
{
  "action": "notify",
  "resource": "component[Height by Weight]",
  "values": { "request": "autoScale" }
}
```

Close a component. A case table, case card, calculator or guide is hidden rather than removed —
see [Known limitations](#known-limitations):

```json
{
  "action": "delete",
  "resource": "component[Height by Weight]"
}
```

## Known limitations

**`autoScale` applies to three types.** Graphs and maps rescale; a case table resizes its
columns instead. Every other type returns `Component does not support rescale`. This matches v2.

**An unrecognized or missing `request` succeeds silently.** `notify` requires a `values` object,
but once it has one it recognizes only `select` and `autoScale` and returns success for anything
else. A misspelled request is indistinguishable from one that worked.

**`delete` hides some components instead of removing them.** Singleton components and those that
hide on close — the case table, case card, calculator and guide views — are marked hidden rather
than deleted. They stay in the document, keep their ids, and continue to appear in
`componentList` with `hidden: true`. Every other type is genuinely deleted.

**`pointsAreFusedIntoBars` sent with a new x or y attribute is checked after it changes.** Whether
a graph can fuse its points into bars depends on its x and y attributes and the types they are
treated as. When the same `update` changes either attribute or its type, `Current plot type does
not support fusing points into bars` comes after the new attributes are in place, though before
the graph's other settings. By then the attributes, and the generic properties sent with them,
such as `title`, have changed, and other plugins are sent the `update` notification. Only the
first y attribute counts, or the y2 attribute when there is no other. Re-sending an x or y
attribute without its type, such as `xAttributeType`, changes its type back if it was being
treated as another, as after **Treat as Categorical**. Any other refusal comes before anything
changes, including for an `update` that re-sends the current attributes with their types, as a
`get` → `update` round trip does, changes only the legend, caption or split attributes, or leaves
the graph with no x or y attribute. Send the attributes in one request and
`pointsAreFusedIntoBars` in the next to have nothing change when it's refused.

**`create` does not always create.** Four types reuse a component that already exists:

- **`caseTable` and `caseCard`.** If one of that type already exists for the data context, CODAP
  re-shows that tile and ignores every other value you sent — title, dimensions, position,
  `isIndexHidden`, `horizontalScrollOffset`. If the *other* type exists for that context, CODAP
  hides it and creates the requested one, applying the title and dimensions. This is deliberate,
  and matches v2: there is one table and one card per data context.
- **`calculator`.** There is one calculator. `create` shows a hidden calculator, applying
  `title`, and leaves one that is showing as it is, `title` included, with no undo entry and no
  notification, and what the user can redo is kept. Either way it returns `success: true` with
  the calculator's id. Dimensions and position are ignored. v2 toggled the calculator, as its
  toolbar button does: a `create` while one was showing hid it and failed with
  `Component creation failed`.
- **`guideView`.** There is one guide, as in v2. If the document has one, `create` shows it, with
  an undo entry ("Undo showing the guide") if it was hidden, and returns `success: true` with its
  id. Every other value you sent, `items` and `title` included, is ignored, as v2 ignored them;
  send `update` to change the guide. No notification is sent, as in v2.

## Notifications

A plugin sends `notify` to act on a component. `values` is required; `request` names the
operation:

| `request` | Effect |
|---|---|
| `select` | Brings the component to the front and selects it |
| `autoScale` | Rescales a graph or map; resizes columns on a case table |

Any other `request`, or none at all, returns `{"success": true}` without doing anything — see
[Known limitations](#known-limitations).

### What CODAP sends

CODAP notifies listening plugins when a component changes. The payload carries `operation`, the
component's `id`, its v2 `type` and its `diType`; `delete` adds `name` and `title`, and `update`
echoes the values from the request.

Over eighty component operations exist, most of them raised by the user working in an inspector
panel. [The notification catalog](../notifications.md#component-changes--component) lists them
all, grouped by the area of CODAP that raises them.

| `operation` | Sent when |
|---|---|
| `create` | A component is created, by a plugin or by the user |
| `update` | A component's properties change |
| `delete` | A component is removed — **also sent when the component is only hidden** |
| `titleChange` | The user renames a component |
| `hide`, `show` | A singleton component is hidden or revealed. Closing a case table sends `delete`, not `hide` |

Two exclusions are worth knowing. A plugin does not receive the `create`, `update` or `delete`
notification for a change it made itself. And an `update` to the plugin's **own** component
notifies nobody at all, not just the sender.

## Errors

| Error | Condition |
|---|---|
| `Component not found` | the selector does not resolve to a component |
| `A values object is required for this request.` | `create`, `update` or `notify` sent with no `values` |
| `Unsupported component type <value>` | `create` was given a `type` with no registered handler. `update` with a non-object `values` also produces it, naming CODAP's internal type; a `create` with no `type` at all produces it with an empty name |
| `Unsupported component type` | `get` found a component whose type has no handler |
| `Could not create component` | the type was valid but the component could not be made |
| `Component does not support rescale` | `autoScale` on a type other than graph, map or case table |
| `<action> <type>: dataContext required` | `create` of a `caseTable` or `caseCard` with no data context to use (see [caseTable](#casetable) and [caseCard](#casecard)) |
| `DataSetMetadata not found for <value>` | the data context resolved but carries no metadata |
| `DataContext not found: <value>` | a graph `create` or `update`, or a map `create`, named a `dataContext` that does not exist |
| `Attribute not found: <value>` | a graph or map `create` or `update` named an attribute, by id or by name, that its data set does not have |
| `Cannot assign <value1> to <value2>` | a graph `create` or `update` assigned an attribute to a role that cannot take it |
| `<value> must be an array.` | a graph `create` or `update` sent a `yAttributeIDs`, `yAttributeNames` or `hiddenCases` that is not an array |
| `<value> must be true or false.` | a graph `update` sent a `pointsAreFusedIntoBars` that is not a boolean |
| `Current plot type does not support fusing points into bars` | `pointsAreFusedIntoBars: true` on a graph whose points aren't fused into bars and can't be |
| `Invalid bar chart scale: <value>` | `barChartScale` with a value that is not a breakdown type |
| `Global not found: <value>` | a slider named a `globalValueName` that does not exist |
| `Cannot create multiple sliders for <value>` | a second slider for a global that already has one |
| `Unsupported scaleType <value>`, `Unsupported dateUnit <value>` | a slider `scaleType`, `dateMultipleOfUnit` or `rangeWidthUnit` CODAP does not recognize |
| `multipleOf must be a number.` | a slider `multipleOf` that is neither a number nor text that reads as one |
| `lowerBound must be a number.`, `upperBound must be a number.` | a slider bound that isn't a finite number or text that reads as one |
| `animationRate must be a number other than 0.` | a slider `animationRate` that is 0, or isn't a finite number or text that reads as one |
| `Unsupported animationDirection <value>`, `Unsupported animationMode <value>` | a slider animation index out of range |

## See also

- [`dataContext`](data-context.md) for the data a graph, table or map displays
- [`adornment`](adornment.md) for the measures a graph can show
- [The resource index](../README.md) for the request envelope and the full resource list
