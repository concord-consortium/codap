# Quick reference

> **Applies to:** CODAP v3 · The tables on this page are generated from `src/` — see
> [conventions](conventions.md). Edit only outside the generated blocks.

Three tables that answer the questions people get wrong most often: whether a resource supports
the action you are about to send, what a selector may contain, and what an error string means.
For prose about any one resource, see [the index](README.md).

---

## Resource × action

Which actions each resource's handler implements. Sending an unsupported action is the most
common failure, and this is the complete answer.

A `✓` means the handler defines that action. It does **not** promise the action succeeds for every
target — `adornment` accepts `create`, but only for some adornment types, and `delete` on a type
that was never shown returns an error. The resource's own page carries those conditions.

<!-- BEGIN GENERATED: resource-actions -->
| Resource | `get` | `create` | `update` | `delete` | `notify` | `register` | `unregister` |
|---|---|---|---|---|---|---|---|
| `adornment` | ✓ | ✓ | ✓ | ✓ | — | — | — |
| `adornmentList` | ✓ | — | — | — | — | — | — |
| `allCases` | ✓ | — | — | ✓ | — | — | — |
| `attribute` | ✓ | ✓ | ✓ | ✓ | ✓ | — | — |
| `attributeList` | ✓ | — | — | — | — | — | — |
| `attributeLocation` | — | — | ✓ | — | — | — | — |
| `case` | — | ✓ | ✓ | — | — | — | — |
| `caseByID` | ✓ | — | ✓ | ✓ | ✓ | — | — |
| `caseByIndex` | ✓ | — | ✓ | ✓ | ✓ | — | — |
| `caseCount` | ✓ | — | — | — | — | — | — |
| `caseFormulaSearch` | ✓ | — | — | — | — | — | — |
| `caseSearch` | ✓ | — | — | — | — | — | — |
| `collection` | ✓ | ✓ | ✓ | ✓ | — | — | — |
| `collectionList` | ✓ | — | — | — | — | — | — |
| `component` | ✓ | ✓ | ✓ | ✓ | ✓ | — | — |
| `componentList` | ✓ | — | — | — | — | — | — |
| `configuration` | ✓ | — | ✓ | — | — | — | — |
| `configurationList` | ✓ | — | — | — | — | — | — |
| `dataContext` | ✓ | ✓ | ✓ | ✓ | ✓ | — | — |
| `dataContextFromURL` | — | ✓ | — | — | — | — | — |
| `dataContextList` | ✓ | — | — | — | — | — | — |
| `dataDisplay` | ✓ | — | — | — | — | — | — |
| `document` | ✓ | — | ✓ | — | — | — | — |
| `formulaEngine` | ✓ | — | — | — | ✓ | — | — |
| `global` | ✓ | ✓ | ✓ | — | — | — | — |
| `globalList` | ✓ | — | — | — | — | — | — |
| `interactiveApi` | ✓ | — | — | — | — | — | — |
| `interactiveFrame` | ✓ | — | ✓ | — | ✓ | — | — |
| `item` | ✓ | ✓ | ✓ | ✓ | — | — | — |
| `itemByCaseID` | ✓ | — | ✓ | ✓ | — | — | — |
| `itemByID` | ✓ | — | ✓ | ✓ | — | — | — |
| `itemCount` | ✓ | — | — | — | — | — | — |
| `itemSearch` | ✓ | — | — | ✓ | ✓ | — | — |
| `logMessage` | — | — | — | — | ✓ | — | — |
| `logMessageMonitor` | — | — | — | — | — | ✓ | ✓ |
| `selectionList` | ✓ | ✓ | ✓ | — | — | — | — |
| `tourElements` | ✓ | — | — | — | — | — | — |
| `uiNotificationMonitor` | — | — | ✓ | ✓ | ✓ | — | — |
| `undoChangeNotice` | — | — | — | — | ✓ | — | — |
<!-- END GENERATED: resource-actions -->

---

## Selector grammar

The reference teaches selectors mostly by example. This is the actual grammar, so you can tell
whether a selector you have constructed will parse before sending it.

<!-- BEGIN GENERATED: selector-grammar -->
A resource selector is a dot-separated chain of segments. Each segment is a key, optionally
followed by a name or id in square brackets:

```
selector  := segment ( "." segment )*
segment   := key ( "[" nameOrId "]" )?
key       := one or more word characters
nameOrId  := a name, a title, or a numeric id — or #default for a data context
```

**Any word is accepted as a key at parse time.** CODAP does not validate keys against a list
while parsing, so a misspelled selector never fails there.

A misspelled **final** segment decides which handler runs, so there is none, and the request
fails with `Unsupported action: <action>/<key>`.

A misspelled **earlier** segment is simply unread: the parser stores it under a key nothing
looks at, and resolution proceeds as though you had not written that segment at all. What
that costs depends on which segment it was.

- **A misspelled `dataContext`** is the dangerous one. With no data context named, CODAP
  supplies `#default`, so the request runs against the default data context and reports
  success — against data you did not ask for.
- **A misspelled `collection`** leaves the resource to resolve without one. For `attribute`
  the search widens to the whole data context and usually finds the attribute anyway;
  `attributeList` returns an empty list; the case resources report not found. A numeric
  `collection` segment is different: one that matches no collection fails the request with
  `Collection not found`, as in v2. Two kinds of request ignore it instead: `create` on
  `collection`, as in v2, and a resource that uses no data context, such as `dataContextList`.

Do not read a successful parse, or even a successful request, as a valid selector.

**Keys that name a resource** (39): `adornment`, `adornmentList`, `allCases`, `attribute`, `attributeList`, `attributeLocation`, `case`, `caseByID`, `caseByIndex`, `caseCount`, `caseFormulaSearch`, `caseSearch`, `collection`, `collectionList`, `component`, `componentList`, `configuration`, `configurationList`, `dataContext`, `dataContextFromURL`, `dataContextList`, `dataDisplay`, `document`, `formulaEngine`, `global`, `globalList`, `interactiveApi`, `interactiveFrame`, `item`, `itemByCaseID`, `itemByID`, `itemCount`, `itemSearch`, `logMessage`, `logMessageMonitor`, `selectionList`, `tourElements`, `uiNotificationMonitor`, `undoChangeNotice`.

Earlier segments narrow the target — `dataContext[Mammals].collection[Cases].attributeList`
reads the attributes of one collection of one data context.

**Data-context defaulting.** When a selector omits `dataContext`, CODAP supplies `#default`,
which resolves to the plugin's own data context (see the index). That does not apply to these
resource types: `component`, `componentList`, `dataContextList`, `dataDisplay`, `document`, `formulaEngine`, `global`, `globalList`, `interactiveApi`, `interactiveFrame`, `logMessage`, `logMessageMonitor`, `uiNotificationMonitor`, `undoChangeNotice`, `undoableActionPerformed`. Nor does it apply when creating a data context, since there is
nothing to default to yet. Note that some resources have a data context resolved and ignore
it; each resource's page says which.
<!-- END GENERATED: selector-grammar -->

---

## Error catalog

Every error string this reference can extract from CODAP's source, alphabetically: the entries in
its message catalog, plus six that are hard-coded English literals in the handlers. Errors that a
handler builds from a template at the point it raises them are **not** here, so this table is
nearly complete rather than complete. A `<value>` is filled in
at runtime with the offending name, type or action; an individual resource's page may name those
placeholders more specifically where it knows what they hold.

A "prebuilt result" is a named result the code reuses; where the column shows `—`, the error is
constructed at its call site. That distinction matters only if you are reading CODAP's source —
the string is what reaches your plugin.

<!-- BEGIN GENERATED: error-catalog -->
| Error | Prebuilt result |
|---|---|
| `<value> must be a number or a string.` | — |
| `<value> must be a number other than 0.` | — |
| `<value> must be a number.` | — |
| `<value> must be a string.` | — |
| `<value> must be an array.` | — |
| `<value> must be an object.` | — |
| `<value> must be true or false.` | — |
| `<value1> <value2>: <value3> required` | — |
| `<value1> contains an invalid attribute name or ID.` | — |
| `<value1> must be one of <value2>.` | — |
| `<value1> selectionList requires a list of case IDs.` | — |
| `A values object is required for this request.` | `valuesRequiredResult` |
| `Action handler returned undefined.` | — |
| `Adornment list not found.` | `adornmentListNotFoundResult` |
| `Adornment not found.` | `adornmentNotFoundResult` |
| `Adornment not supported by plot type.` | `adornmentNotSupportedByPlotTypeResult` |
| `An error occurred while processing the request.` | — |
| `At least one of the following values must be passed: topic, topicPrefix, formatStr, formatPrefix or message.` | — |
| `Attribute not found` | `attributeNotFoundResult` |
| `Attribute not found: <value>` | — |
| `Cannot assign <value1> to <value2>` | — |
| `Cannot create case with invalid or deleted parent` | — |
| `Cannot create multiple sliders for <value>` | — |
| `Cannot delete a data context's only collection` | `cannotDeleteOnlyCollectionResult` |
| `Case not found` | `caseNotFoundResult` |
| `Collection not found` | `collectionNotFoundResult` |
| `Component does not support rescale` | — |
| `Component not found` | `componentNotFoundResult` |
| `Could not create component` | — |
| `Current plot type does not support fusing points into bars` | — |
| `DataContext not found` | `dataContextNotFoundResult` |
| `DataContext not found: <value>` | — |
| `DataDisplay not found` | `dataDisplayNotFoundResult` |
| `DataSetMetadata not found for <value>` | — |
| `Document content not found` | — |
| `Failed to parse image data uri: <value>` | — |
| `Global not found: <value>` | — |
| `Interactive Frame not found` | `noInteractiveFrameResult` |
| `Interactive frame content not found` | — |
| `Internal error prevented color map access` | `noColorMapAccessResult` |
| `Invalid bar chart scale: <value>` | — |
| `Invalid record for evaluation` | — |
| `Invalid values provided for update.` | `invalidValuesProvidedResult` |
| `Item not found` | `itemNotFoundResult` |
| `No action to process.` | — |
| `Not a(n) <value1> adornment.` | — |
| `Not found` | — |
| `The <value1> adornment does not currently support <value2> requests.` | — |
| `The case can't move there without changing the order of other cases (set-aside or filtered-out cases are in the way)` | — |
| `The current plot type does not support Percent.` | — |
| `Unable to parse query.` | `couldNotParseQueryResult` |
| `Unsupported action: <value>/<value>` | — |
| `Unsupported adornment type` | `adornmentNotSupportedResult` |
| `Unsupported animationDirection <value>` | — |
| `Unsupported animationMode <value>` | — |
| `Unsupported component type` | `diComponentHandler` |
| `Unsupported component type <value>` | — |
| `Unsupported dateUnit <value>` | — |
| `Unsupported scaleType <value>` | — |
| `error creating global value` | — |
| `eventTypes entries must be strings` | — |
| `eventTypes must be an array` | — |
| `eventTypes must not be empty` | — |
| `filter must be an object` | — |
| `global values must be numbers` | — |
| `globals must have unique names` | — |
| `id or clientId required` | — |
| `items must be an array of objects whose itemTitle and url are strings` | — |
| `missing global or value` | — |
| `monitor id required` | — |
| `not implemented (yet)` | `diNotImplementedYetResult` |
| `ownerTileId required` | — |
| `rateLimited is not subscribable; it is delivered automatically` | — |
| `targets entries must be strings` | — |
| `targets entries must not be empty` | — |
| `targets must be an array` | — |
| `targets must not be empty` | — |
| `unknown request: <value>` | — |
<!-- END GENERATED: error-catalog -->
