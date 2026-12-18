# Notifications

> **Applies to:** CODAP v3 · **Verified:** 2026-10-22
> · Parts of this page are generated — see [conventions](conventions.md).

A notification is a message CODAP sends your plugin without being asked, because something
changed: a user dragged an attribute onto a graph, deleted a case, renamed a component. This page
catalogs them.

The tables are generated from CODAP's source: which operations exist, which section each
belongs in, and the keys each one's `values` carries. Only the "Fires when" column is written by
hand, and the name of an operation assembled when it is sent, which its row gives with a
`<placeholder>` for the part that varies; see [Graph](#graph). Where the keys cannot be read from
the code, the table says so rather than guessing.

It is the opposite direction from the `notify` **action**, which a plugin sends *to* CODAP to ask
for something. Those are documented on each resource's own page.

## Receiving them

A notification arrives through the same channel as a reply to your own request: CODAP calls the
`requestHandler(command, callback)` your plugin passed to its iframe-phone endpoint (see
[Sending requests and receiving notifications](README.md#sending-requests-and-receiving-notifications)).
Branch on `command.resource`, then on `command.values.operation`. For
`dataContextChangeNotice[<context>]`, `values` is an array of changes, so iterate it and read each
change's `operation`. Call `callback` when you are done:

```js
function requestHandler (command, callback) {
  if (command.action === "notify" && command.resource.startsWith("dataContextChangeNotice[")) {
    command.values.forEach(change => {
      // change.operation is "createCases", "updateCases", ...
    })
  }
  callback({ success: true })
}
```

**Who receives them.** There is no subscription call for most notifications: CODAP sends them to
every connected plugin. The exceptions:

- **Opt-in.** `newDocumentState` on `document` requires `subscribeToDocuments`; see
  [`document`](resources/document.md). `localeChanged` requires `handlesLocaleChange`; see
  [Everything else](#everything-else). A `logMessageNotice` requires registering a
  monitor; see [`logMessageMonitor`](resources/log-message-monitor.md).
- **Sent to one recipient only.**
  - `undoAction` and `redoAction` go only to the plugin, or the host page, that reported the
    undoable action. See [Undo and redo](#undo-and-redo--undochangenotice).
  - A `logMessageNotice` goes only to the plugin, or the host page, that registered the matching
    monitor.
  - `drag`, `dragenter`, `dragleave` and `drop` go only to the plugin the drag is over. See
    [Attribute drag](#attribute-drag--dragdropattribute).

**Your own changes.** Which notifications a plugin is sent about changes it requested itself is
provisional. CODAP v3 reproduces v2's behavior here so that existing plugins keep working, but that
behavior follows from how v2 was built rather than from a consistent rule. A future version of CODAP
will let plugins opt into a consistent rule, and the behavior described here will then be deprecated.

Don't depend on whether a notification about your own change arrives. If your plugin needs the
result of its own request, use the reply, or ask CODAP for the current state.

Changes the user makes are sent to every plugin, and so are those an embedding page requests. A
plugin is not sent component notifications about changes it requested, or
`dataContextChangeNotice[<context>]` notifications, except those in the table below. The changes a
request makes after it waits are an exception; see [Known limitations](#known-limitations).

| Your request | Also sent to you |
|---|---|
| `update` on `attribute` | `updateAttributes` |
| `delete` on `attribute` | `deleteCollection`, when the delete empties a collection |
| `update` on `attributeLocation` | `moveAttribute`, and `deleteCollection` when the move empties a collection |
| `update` on `case`, `caseByID` or `caseByIndex` | `updateCases` |
| `delete` on `caseByID`, `caseByIndex` or `allCases` | `deleteCases` |
| `create` on `item` | `createCases`, but not the `createItems` that follows |
| `notify` on `dataContext` with `request: "setAside"` | `deleteCases`; with `operation: "restore"`, `createCases` and `selectCases` instead; with `operation: "replace"`, all three |
| `notify` on `dataContext` with `request: "restoreSetAsides"` | `createCases` and `selectCases` |
| `update` on `dataContext` with `sort` | `moveCases` |
| `notify` on `itemSearch` | `moveCases` |
| Any request that changes values the plugin didn't send, such as `update` on `dataContext` with `rerandomize` | `dependentCases`. A plugin that rerandomizes can wait for it to learn that its data changed |

v2 recorded no requester for these changes, so it sent them to every plugin. v2 also sent component
notifications to every plugin, the requester included.

## The envelope

Every notification carries `action: "notify"` and a `resource` naming what changed. Almost all
then name the change in `values.operation`:

```json
{
  "action": "notify",
  "resource": "component",
  "values": { "operation": "change point size", "to": 1.5, "id": 12, "type": "DG.GraphView", "diType": "graph" }
}
```

**Data changes carry a list.** On `dataContextChangeNotice[<context>]`, `values` is an array of
changes, each with its own `operation` and `result`, because several changes can be reported in
one notification:

```json
{
  "action": "notify",
  "resource": "dataContextChangeNotice[Mammals]",
  "values": [
    {
      "operation": "createCases",
      "result": { "success": true, "caseIDs": [17], "itemIDs": [9], "caseID": 17, "itemID": 9 }
    }
  ]
}
```

As in v2, the changes made together arrive in one notification per data context: the changes from
one of a plugin's requests, or from one change made in CODAP, such as an edit in a case table that
regroups cases. They are listed in the order they were made, and a change made as part of
another, such as the `createCases` behind a `createItems`, comes first. A request's notification
is sent before the plugin that sent it gets its reply. Changes made separately arrive in separate
notifications, with the exceptions listed under [Known limitations](#known-limitations).

**Some notifications have no `operation`.** A `logMessageNotice` carries the log event itself, and
the value notice on `global[<name>]` carries only the new value:

```json
{
  "action": "notify",
  "resource": "logMessageNotice",
  "values": { "message": "...", "formatStr": "...", "replaceArgs": [], "logMonitor": { "id": 1, "message": "*" } }
}
```

So branch on `resource` first, and only then on `values.operation`, or, for
`dataContextChangeNotice[<context>]`, on the `operation` of each change in the `values` array.

`resource` belongs to one of these families, each a section below:

| Resource | What it reports |
|---|---|
| `dataContextChangeNotice[<context>]` | the data in one context changed |
| `component` | a component was created, removed or reconfigured |
| `dragDrop[attribute]` | the user is dragging an attribute |
| `undoChangeNotice` | something was undone or redone, or the undo history was cleared |
| `document` | document state, for plugins that asked for it |
| `documentChangeNotice`, `global`, `logMessageNotice`, `interactiveFrame`, `uiNotificationNotice` | a few notifications each — see [Everything else](#everything-else) |

## Data changes — `dataContextChangeNotice[<context>]`

Sent when the data in a context changes. The bracketed name is the data context's name, so a
plugin watching one data set can filter on it.

<!-- BEGIN GENERATED: notifications-data -->
| Operation | Fires when |
|---|---|
| `createAttributes` | attributes are added |
| `updateAttributes` | an attribute's properties change |
| `deleteAttributes` | attributes are removed |
| `moveAttribute` | an attribute changes position, within its collection or to another one |
| `hideAttributes` | an attribute is hidden from its menu |
| `unhideAttributes`, `showAttributes` | hidden attributes are shown again with "Show all hidden attributes". Both are sent, one after the other |
| `createCases` | cases are added |
| `updateCases` | case values change |
| `deleteCases` | cases are removed. `cases` lists the deleted cases. When items are deleted through an item resource, it lists every case that disappears, in every collection, including a parent case whose last shown item goes, and `caseIDs` lists the same cases' ids, as in v2. Deleting a case lists only that case, as in v2. Deleting all cases through [`allCases`](resources/all-cases.md#notifications) lists every case removed from view, in every collection, with no `caseIDs`, as in v2 |
| `moveCases` | cases are reordered |
| `dependentCases` | case values change as a consequence of another change: formula values change because a global value (such as a slider), a case value, a looked-up data context, boundary data or the collection hierarchy changed; random values are rerandomized; or a join adds values |
| `selectCases` | the selection changes |
| `createCollection` | a collection is added |
| `updateCollection` | a collection's properties change |
| `deleteCollection` | a collection is removed |
| `updateDataContext` | the context's own properties change, such as its title |
| `createItems` | items are created through an item resource. Follows the `createCases` notices for the same request, or for the whole batch when CODAP combines a run of item creates. `caseIDs` lists the cases created, collection by collection, and, as in v2, `itemIDs` lists alongside each one the id of the item it was built from. v2 listed each new parent case just before its own new children |
| `updateItems` | items are updated through an item resource. Follows the case notices for the same request: `updateCases`, and `createCases` when the change regroups cases. v2 carried only `success`; v3 also carries the items' ids |
| `deleteItems` | items are deleted through an item resource (`item`, `itemByID`, `itemByCaseID`, `itemSearch`). Follows the `deleteCases` for the same request, with the deleted items' ids. New in v3: v2 never sent it |

Every change in `values` carries `result`.
<!-- END GENERATED: notifications-data -->

Moving items is reported only as `moveCases`, as in v2, which never sent `moveItems` to plugins.

The case values in `updateCases`, `deleteCases` and `selectCases` changes read `true` and `false`
back as booleans, as `get` on a case does; see [Booleans](guides/data-types.md#booleans).

This operation is part of the contract, but CODAP does not send it yet; see
[Known limitations](#known-limitations):

| Operation | Should fire when |
|---|---|
| `resetCollections` | moving an attribute to another collection is undone, and the collections are rebuilt. Undoing a move within a collection sends `moveAttribute` instead |

## Component changes — `component`

Sent when a component is created, removed, or reconfigured. A plugin that wants to mirror what the
user is doing to a graph listens here. Every one carries the component's `id`, its v2 `type`, and
`diType`; each table below lists what each operation adds to those.

`diType` uses the same type vocabulary as [`component`](resources/component.md). Most
notifications also carry the resulting value, so a plugin can see the new state without asking
for it.

### Lifecycle

<!-- BEGIN GENERATED: notifications-component-lifecycle -->
| Operation | Fires when | `values` also carries |
|---|---|---|
| `create` | a component is created. The calculator usually sends `show` instead; see below | — |
| `delete` | a component is closed or deleted. **Also sent when a component is only hidden**, as the guide is when it is closed, and a case table is when it is closed from its title bar or deleted with `delete` on `component` (in the mosaic layout, `delete` removes it). For the case table, `type` is `DG.TableView` and `title` is its data context's title, as in v2. Closing a case card sends nothing | `name`, `title` |
| `titleChange` | a component is renamed. Sent on `component[<id>]` rather than `component` | `from`, `to` |
| `hide`, `show` | the calculator is closed, or toggled from the tool shelf | — |
| `move`, `resize` | a component is moved or resized | — |
| `update` | a component's properties are changed through the API. Echoes the values from the request | _not readable from the code_ |
| `toggle minimize component` | a component is minimized or restored | — |
<!-- END GENERATED: notifications-component-lifecycle -->

**Undoing or redoing a component change sends its notice.** Undoing a component's creation sends
`delete`, undoing its close or its `delete` sends `create`, and undoing the calculator being shown
or hidden sends the opposite; redoing sends the original notice again. Undoing a case table's close
sends `create` with the same `type` (`DG.TableView`) and `title` as the close; undoing a case card's
close from its title bar sends nothing, as the close does. These follow the
`undo` or `redo` notice on [`document`](#document-state--document), which CODAP always sends. v2
sent the component notice in place of the document's when undoing a component's creation or the
calculator being shown or hidden. When undoing a close, it sent only the document's, except for a
case table closed from its close box, which v2 hid rather than closed, so it sent `create` and then
the document's. On redo it always sent the document's, after sending `delete` again when redoing a
close, except for a case card closed from its close box. Creating a component from the Plugins
menu, or a web page from its URL, sends no `create`, so undoing it sends nothing either.

### Graph

The largest group.

<!-- BEGIN GENERATED: notifications-component-graph -->
| Operation | Fires when | `values` also carries |
|---|---|---|
| `add axis attribute` | an attribute is dropped on the y-axis "+" target | _not readable from the code_ |
| `add 2nd axis attribute` | an attribute is dropped on the right-hand numeric axis. Changing or removing it from that axis's menu sends `attributeChange` instead | _not readable from the code_ |
| `legendAttributeChange` | an attribute is dropped on the legend or the plot area, and becomes the legend attribute. `type` is `DG.GraphModel`, as in v2 | `attributeId`, `attributeName`, … |
| `change background color`, `toggle background transparency` | the plot background changes | `to` |
| `add movable value`, `remove movable value`, `drag movable value` | movable values are added, removed or dragged | — |
| `drag movable point` | the user finishes dragging the movable point | — |
| `drag movable line` | the user finishes dragging the movable line. New in v3; v2 sent nothing here | — |
| `toggle connecting line`, `toggle show squares`, `toggle show residual plot`, `toggle lock intercept` | adornments are toggled | `isChecked` |
| `toggle show outliers` | the box plot's "Show Outliers" option is toggled | `isChecked` |
| `setNumStdErrs` | the number of standard errors shown changes | `to` |
| `toggle show ICI` | the box plot's informal confidence interval is toggled. New in v3; v2 sent `toggle show outliers` here, which was a v2 bug | `isChecked` |
| `togglePlottedMean`, `togglePlottedMedian`, `togglePlottedStDev`, `togglePlottedStErr`, `togglePlottedMad`, `togglePlottedNormal` | a univariate measure adornment is switched on or off | `isChecked` |
| `toggle movable line`, `toggle movable point`, `toggle plot function`, `toggle plotted value` | the matching adornment is switched on or off | `isChecked` |
| `toggle plotted Count`, `toggle plotted Percent` | the count or percent adornment is toggled | `isChecked` |
| `togglePlottedBoxPlot`, `toggle LSRL` | the box plot or least-squares line is toggled | `isChecked` |
| `show measure labels`, `hide measure labels` | measure labels are shown or hidden | `isChecked` |
| `toggle show as <plot type>` | the plot is switched between dots, a bar for each point, and bins. The name ends with `DotPlot`, `LinePlot` or `BinnedPlot`, so match on the prefix | _not readable from the code_ |
| `toggle between histogram and dots`, `switch bar and dot` | the plot type is switched | `to` |
| `change bar chart from <old> to <new>` | a bar chart switches to counts or percents. `<new>` is `count` or `percent`; `<old>` can also be `formula` | _not readable from the code_ |
| `change formula` | a bar chart's formula is applied in its formula editor | — |
| `edit plot formula` | a plotted value or plotted function formula is edited | `adornment`, `from`, `to` |
| `toggle MeasuresForSelection`, `toggle NumberToggle` | the measures-for-selection or number-toggle settings change | `to` |
| `displayOnlySelected` | the graph is set to display only the selected cases | — |
| `hideSelected`, `hideUnselected` | the selected or unselected cases are hidden from the graph | `numberHidden` |
| `showAllCases` | hidden cases are shown again | — |
| `reposition equation` | an adornment's equation is moved | `adornment` |
| `rescaleGraph` | the graph is rescaled to fit its data | — |
| `change bin parameter` | a histogram's bin width or alignment changes | — |
| `drag bin boundary` | the user drags a bin boundary on a binned plot or histogram | `alignment`, `width` |
| `backgroundImage` | a background image is added to or removed from the plot. `to` is `"added"` or `"removed"` | `to` |
| `lockBackgroundImage`, `unlockBackgroundImage` | the background image is locked to the axes, or released | — |
<!-- END GENERATED: notifications-component-graph -->

`attributeChange`, listed under [Data display](#data-display) because maps send it too, carries
`axisOrientation` for where the change was made, with v2's values. When
the change removes an attribute, `attributeName` is the label of the menu item that removed it, in
the user's language:

| Where | `axisOrientation` | `attributeName` on removal |
|---|---|---|
| Bottom axis | `horizontal` | `Remove X: <name>` |
| Left axis | `vertical` | `Remove Y: <name>` |
| Right numeric axis, from its menu | `vertical2` | `Remove Y: <name>` |
| Top axis, once the graph is split | `top` | `Remove Side-by-side Layout by <name>` |
| Right categorical axis, once the graph is split | `right` | `Remove Vertical Layout by <name>` |
| Legend, from its menu | `none` | `Remove Legend: <name>` |

When the change is a **Treat as** item in an axis's or the legend's menu, `attributeName` is that
item's title, `Treat as Categorical` or `Treat as Numeric`, in the user's language, as in v2.
`Treat as Date`, for an attribute that holds dates, is new in v3, and so is the item on the right
numeric axis, whose menu had none in v2.

### Axis

<!-- BEGIN GENERATED: notifications-component-axis -->
| Operation | Fires when | `values` also carries |
|---|---|---|
| `change axis bounds` | the user finishes dragging or stretching a numeric axis, or option-clicks to zoom. Option-clicking the plot zooms both numeric axes and sends one notification for each. Rescaling the graph sends `rescaleGraph` instead. A slider's axis sends it too, from the slider, with the slider's `state`, as does changing a slider's minimum or maximum in its Scale palette. A slider's `state.value` is the value it keeps within the new bounds | `newBounds`, `state`, … |
<!-- END GENERATED: notifications-component-axis -->

### Slider

<!-- BEGIN GENERATED: notifications-component-slider -->
| Operation | Fires when |
|---|---|
| `change slider value` | the user finishes changing a slider's value: releasing the thumb, entering a value, or using the arrow keys. While the thumb is being dragged, and while the slider animates, only the value notice on `global[<name>]` is sent; see [Everything else](#everything-else). For an entered value, the value notice follows this one; for the thumb and the arrow keys, it comes first. A range slider sends it when the user finishes moving or resizing its range, or changes its width in the Configuration palette. As in v2, it is also sent when the user changes a setting in the slider's palettes (multiples, speed, direction, repetition, scale type or date unit), or a date range slider's width unit, with `setting` naming the setting and `settingValue` its new value. `to` is the value |
| `change slider attribute` | the user binds a slider to an attribute, by dropping it on the slider or choosing it from the slider's menu. `dataContext` and `attribute` name it |
| `change slider type` | the user changes a slider's type (Variable, Visibility or Selection) in its Configuration palette. `from` and `to` are the types |
| `resume slider selection` | the user touches a paused selection slider, or its inspector, or presses play, and it selects its range again |
| `start slider animation` | the slider starts playing |
| `stop slider animation` | the slider stops playing. `reason` says why: `button` (the play/stop button), `end` (a once-only run reaches its end), `userChange` (the user moves the slider), `paused` (a selection slider pauses because the user selected elsewhere) or `unbound` (a range slider loses its attribute) |

Every one carries `state`, … in `values`.
<!-- END GENERATED: notifications-component-slider -->

Each one's `state` is the slider's state after the change, with the properties
[`get component`](resources/component.md#slider) returns for a slider, apart from `type`. CODAP
sends the notice again when the user undoes or redoes the change, with the slider's state after the
undo or redo, so a plugin that keeps a copy of the slider's state can replace it from each notice.
That state is read when the notice is sent: a value that playback or a plugin moved since the
change, which the undo doesn't restore, is reported as it is. Playback and resuming a selection
slider aren't undoable, so they are sent only once. A range slider's `value` is its low end.

Renaming a slider sends no component notice, as in v2, though it can be undone. A plugin that keeps
a copy of the slider's state should read its `globalValueName` with `get component` when it needs
the current name.

### Map

<!-- BEGIN GENERATED: notifications-component-map -->
| Operation | Fires when | `values` also carries |
|---|---|---|
| `change base map` | the base map changes | `to` |
| `change grid size` | the user releases the grid-size slider. It does not fire during the drag | `from`, `to` |
| `change map coordinates` | the map settles after the user pans or zooms it, rescales it from the inspector, or a plugin sends `autoScale` | `center`, `zoom` |
| `hide selected cases`, `hide unselected cases`, `show all cases` | case visibility changes on a map | `hide selected cases`: `numberHidden`; `hide unselected cases`: `numberHidden`; `show all cases`: — |
| `change hot spot color binning` | the user finishes changing how many color classes a hot spot is drawn in. `from` and `to` are each a class count or `"continuous"` | `collection`, `collectionId`, `dataContext`, `dataContextId`, `from`, `to` |
| `change hot spot color ramp` | the user picks a different color ramp for a hot spot. `from` and `to` are `heat`, `viridis`, `cividis`, `monochrome` or `custom` | `collection`, `collectionId`, `dataContext`, `dataContextId`, `from`, `to` |
| `change hot spot custom color` | the user picks the low or high color of a hot spot's custom ramp. `end` is `"low"` or `"high"`. Each pick sends one, and cancelling the picker sends one more restoring the original color | `collection`, `collectionId`, `dataContext`, `dataContextId`, `end`, `from`, `to` |
| `change hot spot opacity` | the user finishes changing a hot spot's opacity. It does not fire during the drag. `from` and `to` are whole percentages | `collection`, `collectionId`, `dataContext`, `dataContextId`, `from`, `to` |
| `change hot spot resolution` | the user finishes changing a hot spot's resolution. It does not fire during the drag. `from` and `to` are the kernel bandwidth in meters, so a larger number is a lower resolution | `collection`, `collectionId`, `dataContext`, `dataContextId`, `from`, `to` |
| `show hot spot`, `hide hot spot` | a layer's hot spot is turned on or off. Hot spot notifications are new in v3 | `collection`, `collectionId`, `dataContext`, `dataContextId` |
<!-- END GENERATED: notifications-component-map -->

Dropping an attribute on a map or its legend sends `legendAttributeChange`, as on a graph (see
[Graph](#graph)), with `type` `DG.MapModel`, as in v2. Changing or removing the legend attribute,
or choosing a **Treat as** item, from the legend's menu sends `attributeChange` with
`axisOrientation` `none`, as on a graph. Its `type` is `DG.GraphView`, as v2 sent it for maps too.

A map can have several point layers, each with its own hot spot, so the hot spot notifications say
which layer changed: `dataContext` and `dataContextId` are the name and id of the layer's data
context, and `collection` and `collectionId` are the name and id of the collection that holds its
latitude and longitude attributes. Together they identify one layer.

### Case table and case card

<!-- BEGIN GENERATED: notifications-component-case-table -->
| Operation | Fires when | `values` also carries |
|---|---|---|
| `open case table` | a case table is opened, or shown again, for a data context | — |
| `expand/collapse all` | every group is expanded or collapsed. `to` is `"expanded"` or `"collapsed"` | _not readable from the code_ |
| `resize column` | one column's width changes: dragged, or fitted to its contents | — |
| `resize columns` | every column is fitted to its contents | — |
| `change column width` | a case card column is resized | — |
| `join` | an attribute from another data set is dropped on a case table's attribute header to join the data. The data context also reports `createAttributes` and `dependentCases` | — |
| `toggle card to table`, `toggle table to card` | a data context's case card is switched to a case table, or the reverse | — |
<!-- END GENERATED: notifications-component-case-table -->

### Text, calculator, formula

<!-- BEGIN GENERATED: notifications-component-text -->
| Operation | Fires when | `values` also carries |
|---|---|---|
| `edit text` | **every** content-changing edit in a text component, so a plugin can follow a live edit. Selection-only changes are filtered out | — |
| `commitEdit` | editing ends and the text actually changed; a change of style alone sends nothing. `text` is the rich-text value serialized as a JSON string, not plain text. Also carries the component's `title` | `text`, `title` |
| `calculate` | the calculator evaluates, **and** when it is cleared | — |
| `edit formula` | an attribute's formula is applied in its formula editor. Carried by the data context's case table, open or closed, so it is not sent when the data context has never had one | — |
<!-- END GENERATED: notifications-component-text -->

### Data display

Shared by graphs and maps.

<!-- BEGIN GENERATED: notifications-component-data-display -->
| Operation | Fires when | `values` also carries |
|---|---|---|
| `change changePointColor` | the user picks the single color for all points. This control appears only when no categorical or numeric legend colors the points. Each pick sends one, and cancelling the picker sends one more restoring the original color | `color` |
| `change point color` | the user picks the color for one category of a categorical legend | `category`, `color` |
| `change attribute color` | the user picks the color for the low or high end of a numeric legend. `end` is `"low"` or `"high"` | `color`, `end` |
| `change changeStrokeColor` | the user picks a stroke color. Not available while the stroke follows the fill | `color` |
| `toggle stroke same as fill` | the stroke-follows-fill setting is toggled | `isChecked` |
| `change point size` | the user finishes changing the point size: releasing the slider, or using the arrow keys | `to` |
| `change point shape` | the user picks a point shape. New in v3 | `category`, `shape` |
| `change legend bin count` | the number of bins for a numeric legend changes. Carries the clamped count | `binCount` |
| `change legend bins type` | a numeric legend switches between linear and quantile binning | `binningType` |
| `change legend range` | a numeric legend's min or max is edited | `max`, `min` |
| `swap categories` | the user finishes dragging a category label to reorder it | `place` |
| `attributeChange` | on a graph, an attribute is placed on, replaced on, or removed from an axis, by dropping it or from an axis label's menu, including when an attribute dropped on the plot area of a graph with no attributes goes to the x axis. On a graph or a map, the legend attribute is changed or removed from the legend's menu. An axis's or the legend's **Treat as** item sends it too. See [Graph](#graph) for `axisOrientation` | `attributeId`, `attributeName`, `axisOrientation`, … |
<!-- END GENERATED: notifications-component-data-display -->

A legend whose attribute holds colors uses those colors directly, so it has no color control and
sends none of the color notifications.

## Attribute drag — `dragDrop[attribute]`

Sent while a user drags an attribute, so a plugin can offer a drop target or react to one.

<!-- BEGIN GENERATED: notifications-drag -->
| Operation | Fires when | `values` carries |
|---|---|---|
| `dragstart` | an attribute drag begins. Sent to every plugin | `attribute`, `collection`, `context`, `text` |
| `dragend` | the drag ends, dropped or not. Sent to every plugin | `attribute`, `collection`, `context`, `text` |
| `dragenter`, `dragleave` | the drag enters or leaves your plugin | `attribute`, `collection`, `context`, `text` |
| `drag` | the pointer moves over your plugin during the drag | `attribute`, `collection`, `context`, `position`, `text` |
| `drop` | the attribute is dropped on your plugin | `attribute`, `collection`, `context`, `position`, `text` |
<!-- END GENERATED: notifications-drag -->

`drag` and `drop` carry `position`, measured from the top-left corner of your plugin.

A drag made with the keyboard has no pointer position, so it sends `dragenter` and `dragleave`
but no `drag` or `drop`.

## Undo and redo — `undoChangeNotice`

<!-- BEGIN GENERATED: notifications-undo -->
| Operation | Fires when | `values` carries |
|---|---|---|
| `undoAction` | the user undoes an action your plugin reported as undoable | — |
| `redoAction` | the user redoes an action your plugin reported as undoable | — |
| `clearRedo` | an action is added to the history, even when there was nothing to redo; or a change that can't be undone, such as most plugin requests, erases what could be redone (see below for those that don't). A burst of such changes sends one. Sent to every plugin and the host page. Undoing or redoing sends `undo` or `redo` on `document` instead | `canRedo`, `canUndo` |
| `clearUndo` | the undo history is erased, after an `update document` just before `updateDocumentEnded`. Sent to every plugin and the host page, followed by `clearRedo` | `canRedo`, `canUndo` |
<!-- END GENERATED: notifications-undo -->

v2 sent `clearUndo`, with `clearRedo`, when the undo history was erased, which happened after most
changes that could not be undone and after an `update document`. CODAP erases it after an `update
document`, just before `updateDocumentEnded`, as v2 did. It keeps the undo history after a change
that cannot be undone, so it does not send `clearUndo` for that. Such a change does erase what could
be redone, and CODAP sends `clearRedo` when there was something to erase; v2 sent it for every such
change. As in v2, a plugin's requests to update, move or delete items, to create or delete cases, to
set cases aside or restore them, or to update its `interactiveFrame` don't erase it; creating items
does. Nor do `update` on a `global` to its current value, an update to cases that sets no attribute
that exists, or a plugin's requests while it answers `undoAction` or `redoAction` for an action it
reported, so the user can still redo that action. Unlike v2, `create` and `update` on `global` and
`update` on `component` erase it: v2 left its history alone for them, except for a map's `center`
or `zoom`, which could record an undoable map change. See the
[undo guide](guides/undo-and-redo.md#what-the-history-holds). v2 sent both notices to plugins
only; CODAP also sends them to the host page when it is embedded in one.

**`undoAction` and `redoAction` answer your own reports.** CODAP cannot undo a change inside your
plugin, so it does not tell you about undo in general. Instead, when your plugin makes a change
it wants the user to be able to undo, it sends:

```json
{ "action": "notify", "resource": "undoChangeNotice", "values": { "operation": "undoableActionPerformed" } }
```

CODAP adds an entry to its undo history. When the user undoes or redoes that entry, CODAP sends
`undoAction` or `redoAction`, and your plugin reverses or reapplies the change itself.

## Document state — `document`

<!-- BEGIN GENERATED: notifications-document -->
| Operation | Fires when | `values` carries |
|---|---|---|
| `newDocumentState` | CODAP has assembled the document, in reply to a `get document` | `state` |
| `undo`, `redo` | the user, or a plugin's `undoButtonPress` or `redoButtonPress`, undoes or redoes anything. Sent to every plugin, not only subscribers. When the change has a notification of its own, such as a component's `create` or `delete`, that follows; when undoing a component's creation or the calculator's show or hide, v2 sent only the change's own (see [Lifecycle](#lifecycle)). `canUndo` and `canRedo` are new in v3 | `canRedo`, `canUndo` |
<!-- END GENERATED: notifications-document -->

`newDocumentState` is opt-in: only plugins whose `subscribeToDocuments` is `true` receive it, and
every such plugin receives it — including ones that did not ask. See
[`document`](resources/document.md).

## Everything else

Five more resources, each with a few notifications.

<!-- BEGIN GENERATED: notifications-other -->
| Resource | Operation | Fires when | `values` carries |
|---|---|---|---|
| `documentChangeNotice` | `dataContextCountChanged` | a data context is created or deleted anywhere in the document | — |
| `documentChangeNotice` | `dataContextDeleted` | a data context is deleted. `deletedContext` is its name | `deletedContext` |
| `documentChangeNotice` | `updateDocumentBegun`, `updateDocumentEnded` | a plugin, or the host page CODAP is embedded in, replaced the document with `update document`; the two bracket the replacement. Sent to every plugin, the one that asked included, and to the host page. `updateDocumentEnded` carries `success`, and is also sent when the replacement fails, which v2 did not do | … |
| `global[<name>]` | none | a global value changes: a slider is dragged or animates, the user enters a slider value or uses the arrow keys, a plugin sets the value with `update` on `global`, or `update document` changes an existing global's value. `<name>` is the slider's global value name, and `globalValue` is the new value. This is how a plugin follows a slider continuously. Also sent when a change is undone or redone, and to every plugin, including the one that set the value | `globalValue` |
| `global` | `localeChanged` | CODAP's locale changed. Carries `lang`, the two-letter base language, and `locale`, the locale itself, such as `pt-BR`. Sent only to plugins that set `handlesLocaleChange`; see [Language and locale](guides/locale.md) | `lang`, `locale` |
| `logMessageNotice` | none | a user-analytics log event matched a monitor your plugin registered. Carries `message`, `formatStr`, `replaceArgs` and `logMonitor`, and sometimes `topic` | `formatStr`, `logMonitor`, `message`, `replaceArgs`, … |
| `interactiveFrame` | computed | guided-tour and highlight messages — `tourUpdate` and `highlightUpdate`. See the [Tour API](../plugin-tour-api.md) | _not readable from the code_ |
| `uiNotificationNotice` | none | a UI event (an element appearing or disappearing, a click, a drag, a dialog change and the like) matched a `uiNotificationMonitor` your plugin registered. Carries `monitor` (its `id` and any `clientId`) and the event; see the [UI notifications guide](../plugin-ui-notifications.md) | `monitor`, … |
<!-- END GENERATED: notifications-other -->

`dataContextCountChanged` and `dataContextDeleted` arrive here rather than on a named context
because there may be no context left to name.

## Operation names are v2's

The names above are reproduced exactly as a plugin receives them, and several are untidy:

- `change changePointColor` and `change changeStrokeColor` really do repeat the word. v2 built
  these names by concatenation and CODAP preserves them so v2 plugins keep matching.
- `showAllCases` and `show all cases` both exist — the first from graphs, the second from maps.
- Capitalization is inconsistent: `toggle MeasuresForSelection` next to `toggle show outliers`.

Match on these strings exactly. They will not change silently: any cleanup will add a consistent
name alongside the old one and go through [deprecation](conventions.md#deprecated-names).

## Known limitations

**Notifications don't mark request boundaries exactly.** Each request in an array gets its own
notification for each data context, where v2 sent one for the whole message. Either way, a plugin
that iterates over `values` sees the same changes in the same order. A request that waits partway
through, for a download say, sends the changes it makes after the wait separately, and to every
plugin, itself included. Create requests on `item` that a plugin sends in quick succession may be
[applied together](guides/request-processing.md#sending-many-cases), and then other plugins get
one notification for several of them, with one `createCases` for each collection that got new
cases and one `createItems`, covering them all. Read the ids these carry rather than counting
notifications or changes.

**Formula recalculation sends `dependentCases` separately, and not after a formula edit.** v2 sent
`dependentCases` for formula attributes whose values had to be recalculated:

- after `updateCases`, for formulas that use the changed cases' values directly and for formulas
  that aggregate over them
- after cases were created or deleted, for aggregating formulas only
- for every dependent formula when a global value changed, a formula was edited, or random values
  were rerandomized

v3 sends it to a data context when a recalculation changes its formula values because a global
value, a case value, a looked-up data context, boundary data or the collection hierarchy changed.
It is sent on the next animation frame, in a notification of its own, after the notifications of
the change that caused it, and at most once a frame for each data context, so dragging a slider
doesn't send one for every small movement. It is sent after cases are created or deleted whenever a
formula's values change, not only for aggregating formulas. It is not sent for formulas that depend
on a formula that was edited; this is a known bug, and the intended behavior is v2's. Neither v2
nor v3 says which attributes or cases changed: the notification's `result` is `{ success: true }`.

**`resetCollections` is not sent.** v2 sent it when moving an attribute to another collection was
undone. v3 sends no notification when that move is undone. This is a known bug; the intended
behavior is v2's.

**Some map moves send no `change map coordinates`.** v3 does not notify plugins when a plugin sets
a map's center or zoom with `update component`, or when the map rescales itself because its
layers changed. v2 sent it when a plugin set the center or zoom. This is a known bug.

**`delete` on `component` hides a case table rather than deleting it.** v2 deleted the table, as it
did any component a plugin deleted (`close-component.js`), and undoing that brought it back. v3
hides the table, as its close box does, except in the mosaic layout. The notice is the same.

**Log event names do not match v2's.** About 27 event tokens were renamed in v3, and about 11
payloads reshaped — `addAxisAttribute`, `attributeRemoved`, `dragEnd`, the `toggle*` family and
the `Create <X> component` events among them. A plugin that registered a `logMessageMonitor` and
matches on `formatStr` sees different strings from the ones v2 emitted, and adornment toggles in
particular collapsed to a generic `Added <x>` / `Removed <x>` where v2 named each adornment. This
is a known bug; the intended behavior is that the tokens match v2's.

**The drop that first splits a graph sends `attributeChange` with `top` or `right`.** v2 showed
the top and right axes only once the graph was split, so that drop landed on another target: near
the top edge, the y axis's "+" target, sending `add axis attribute`, and near the right edge, the
right numeric axis, sending `add 2nd axis attribute`, neither with `axisOrientation`. v2 sent
`attributeChange` with `top` or `right` only once the split existed. v3 sends it for the first split
too. This is a known bug.

**A drop on the plot area of a graph whose only attribute is a split sets the legend.** v2 put an
attribute dropped on the plot area on the x axis whenever no x, y or legend attribute was set,
whatever the splits, and sent `attributeChange` with `horizontal`. v3 treats a split as an
attribute, so it makes the dropped attribute the legend and sends `legendAttributeChange`. This is a
known bug.

## See also

- [The resource index](README.md) for the request envelope and the full resource list
- [`component`](resources/component.md) for the component types these notifications name
- [`dataContext`](resources/data-context.md) for the data a change notice describes
