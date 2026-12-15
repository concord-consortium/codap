# dataContextFromURL

> **Applies to:** CODAP v3 · **Verified:** 2026-12-13
> · Parts of this page are generated — see [conventions](../conventions.md).

Creates a new data context from a CSV file on the web. CODAP opens its Importer, which downloads
the file and imports it, just as when the user imports a CSV file from a URL. Plugins use it to
bring a published data set into the document without downloading and parsing the file
themselves.

To build a data context from data your plugin already has, use [`dataContext`](data-context.md)
and then [`item`](item.md) instead.

## Supported actions

<!-- BEGIN GENERATED: actions -->
| Action | Supported |
|---|---|
| `get` | — |
| `create` | ✓ |
| `update` | — |
| `delete` | — |
| `notify` | — |
| `register` | — |
| `unregister` | — |
<!-- END GENERATED: actions -->

## Resource selector patterns

<!-- BEGIN GENERATED: selectors -->
| Pattern | Actions |
|---|---|
| `dataContextFromURL` | create |
<!-- END GENERATED: selectors -->

<!-- BEGIN GENERATED: scope -->
This resource's handler does not read a data context itself. CODAP still resolves one —
defaulting to `#default` when the selector omits it — and uses it to resolve any
`collection` or `attribute` segment earlier in the selector. Naming a different
`dataContext` therefore changes what this resource returns only when the selector
contains such a segment.
<!-- END GENERATED: scope -->

Creating is the exception to the defaulting rule: the data context does not exist yet, so
`create` takes the bare `dataContextFromURL` selector and no data context is selected.

## Values

### What `create` accepts

| Property | Type | Notes |
|---|---|---|
| `URL` | string | Required, and spelled in capitals. The address of a CSV file. A relative address is resolved against CODAP's page. The server must allow requests from other origins, or the download fails |
| `title` | string | Optional. The new data context's title. Without it, the title is the name. New in v3 |
| `showCaseTable` | boolean | Optional. `false` imports the data without opening a case table. v2 always opened one |

As in v2, CODAP opens the Importer, hidden, with the URL and a name for the data context, and the
Importer does the rest:

- **Name.** The name is the last part of the URL's path, without its extension, exactly as it
  appears in the URL: `https://example.org/data/pets.csv` makes a data context named `pets`, and a
  name containing `%20` keeps it. A path ending in `/` uses its last folder, and a URL with no
  path uses the whole URL. A `data:` URL makes a data context named `data`.
- **Unique name.** If a data context with that name already exists, the Importer adds a number: a
  second `pets` becomes `pets_1`, and a third `pets_2`. A name that already ends in a number too
  large to count up exactly, such as `pets_20261210202914000`, gets `_1` added instead.
- **Title.** The title is the `title` you give, or else the name. When the user adds the rows to an
  existing data context or replaces its data, that data context keeps its title.
- **Metadata.** The data context's `source` is the URL, with a relative one recorded as the full
  address, and its `importDate` the time of the import. [`get dataContext`](data-context.md)
  returns both in `metadata`.
- **Annotations.** Lines at the start of the file that begin with `#`, as in a file CODAP
  exported, set the data context's description and source and each attribute's unit,
  description, type, formula, precision and editability.
- **Questions for the user.** When the file's attributes match an existing data context's, the
  Importer shows itself and asks whether to add the rows to it, replace its data, or make a new
  data context. When the file has more than 5000 rows, it asks whether to import them all or only
  a sample. Otherwise it imports every row into a new data context and, unless `showCaseTable` is
  `false`, opens a case table for it.

The first row of the file names the attributes, and each later row becomes one item, in a data
context with a single collection.

### What `create` returns

**The reply arrives at once, before the file has been downloaded**, as in v2:

```json
{ "success": true }
```

It means only that the Importer has opened. To learn of the new data context, listen for the
`dataContextCountChanged` notification (see [Notifications](#notifications)), then read
[`dataContextList`](data-context-list.md). If the download fails, the Importer shows the user an
error; the plugin is not told.

## Examples

**Import a CSV file.**

```json
{
  "action": "create",
  "resource": "dataContextFromURL",
  "values": { "URL": "https://example.org/data/pets.csv" }
}
```

```json
{ "success": true }
```

**Import a CSV file with a title, without opening a case table.**

```json
{
  "action": "create",
  "resource": "dataContextFromURL",
  "values": { "URL": "https://example.org/data/pets.csv", "title": "Class pets", "showCaseTable": false }
}
```

```json
{ "success": true }
```

**Import a CSV file, then find the new data context.** The new data context's name may differ
from the file's, as when a second `pets` arrives as `pets_1`, so compare the list of data contexts
before and after the import.

```js
// sendRequest stands for however your plugin sends requests — see "Sending requests and
// receiving notifications" in the index.
let idsBefore = new Set()
sendRequest({ action: "get", resource: "dataContextList" }, result => {
  idsBefore = new Set(result.values.map(context => context.id))
  sendRequest({
    action: "create",
    resource: "dataContextFromURL",
    values: { URL: "https://example.org/data/pets.csv" }
  })
})
// later, on documentChangeNotice with operation dataContextCountChanged:
sendRequest({ action: "get", resource: "dataContextList" }, result => {
  const added = result.values.filter(context => !idsBefore.has(context.id))
  // added holds the new data context, if this notification was for it
})
```

Deleting a data context sends the same notification, so a notification may arrive with nothing
added. If the user or another plugin creates a data context during the import, `added` can hold
that one too. When the user adds the rows to an existing data context instead, no data context
is added.

## Notifications

CODAP sends `dataContextCountChanged` on `documentChangeNotice` to every plugin when the Importer
creates the data context, as v2 did. See [the notification catalog](../notifications.md#everything-else).

## Errors

| Error | Condition |
|---|---|
| `<action> <resource>: <field> required` | `values` is missing, or `URL` is missing, blank or not a string; it reads create dataContextFromURL: URL required |

v2 replied `{ "success": true }` to a request with no `URL` and did nothing, and failed with an
error from deep inside CODAP when `values` was missing altogether.

## See also

- [`dataContext`](data-context.md) for creating a data context from data your plugin has, and
  for reading the new one's collections and attributes
- [`dataContextList`](data-context-list.md) for listing the document's data contexts
- [The resource index](../README.md) for the request envelope and the full resource list
