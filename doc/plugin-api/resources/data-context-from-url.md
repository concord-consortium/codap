# dataContextFromURL

> **Applies to:** CODAP v3 · **Verified:** 2026-12-08
> · Parts of this page are generated — see [conventions](../conventions.md).

Creates a new data context from a CSV file on the web. CODAP downloads the file and imports it,
just as when the user opens a CSV file from a URL. Plugins use it to bring a published data set
into the document without downloading and parsing the file themselves.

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
This resource is scoped to a data context. Omitting one selects `#default`, your plugin's
own data context — see [the index](../README.md#the-default-data-context).
<!-- END GENERATED: scope -->

Creating is the exception to the defaulting rule: the data context does not exist yet, so
`create` takes the bare `dataContextFromURL` selector and no data context is selected.

## Values

### What `create` accepts

| Property | Type | Notes |
|---|---|---|
| `URL` | string | Required, and spelled in capitals. The address of a CSV file. The server must allow requests from other origins, or the download fails |
| `title` | string | Optional. The new data context's title. Without it, the title is the name. New in v3 |
| `showCaseTable` | boolean | Optional. `false` imports the data without opening a case table for it. New in v3 |

The first row of the file names the attributes, and each later row becomes one item, in a data
context with a single collection. As in v2:

- **Name.** The data context's name is the last part of the URL's path, without its extension,
  exactly as it appears in the URL: `https://example.org/data/pets.csv` makes a data context named
  `pets`, and a name containing `%20` keeps it. A path ending in `/` uses its last folder, and a
  URL with no path uses the whole URL. A `data:` URL makes a data context named `data`.
- **Unique name.** If a data context with that name already exists, CODAP adds a number: a second
  `pets` becomes `pets_1`, and a third `pets_2`. Use the name or `id` in the reply to find it.
- **Title.** The title is the name, unless you give a `title`.
- **Metadata.** The data context's `source` is the URL, and its `importDate` the time of the
  import, as an ISO 8601 string. [`get dataContext`](data-context.md) returns both in `metadata`.

By default CODAP opens a case table for the new data context, as v2 did.

### What `create` returns

**The reply arrives only once the file has been downloaded and imported.** It carries the new
data context's `name`, `id` and `title`:

```json
{ "success": true, "values": { "name": "pets", "id": 64, "title": "pets" } }
```

The `values` are new in v3: v2 replied `{ "success": true }` at once, before it had downloaded
anything, so a v2 plugin learned of the new data context only from the
`dataContextCountChanged` notification. A plugin that must also run there should not depend on
`values`.

Because CODAP processes a plugin's requests one at a time, your plugin's later requests wait
until the import has finished. See [How CODAP processes requests](../guides/request-processing.md).

## Examples

**Import a CSV file without opening a case table.**

```json
{
  "action": "create",
  "resource": "dataContextFromURL",
  "values": {
    "URL": "https://example.org/data/pets.csv",
    "title": "Class pets",
    "showCaseTable": false
  }
}
```

```json
{ "success": true, "values": { "name": "pets", "id": 64, "title": "Class pets" } }
```

**Import a file and then read its structure.**

```js
// sendRequest stands for however your plugin sends requests — see "Sending requests and
// receiving notifications" in the index.
sendRequest({
  action: "create",
  resource: "dataContextFromURL",
  values: { URL: "https://example.org/data/pets.csv" }
}, result => {
  if (!result.success) return console.warn(result.values?.error)
  sendRequest({ action: "get", resource: `dataContext[${result.values.id}]` }, context => {
    // context.values.collections describes what was imported
  })
})
```

## Known limitations

**No question about adding to or replacing data.** v2 imported through a separate importer, which
asked the user what to do first in two cases. When the file's attributes matched an existing data
context's, the user could add the rows to it, replace its data, or make a new data context. When
the file had more than 5000 rows, the user could import them all or only a sample. v3 always
imports every row into a new data context. This is a known bug.

**Annotations in comment lines are skipped.** A CSV file that CODAP exports starts with lines
beginning `#`, describing the data context and each attribute, such as
`# attribute -- name: Mass, unit: kg`. v2's importer read them, setting the data context's
source and description and each attribute's unit, description, type, formula, precision and
editability. v3 skips these lines. This is a known bug.

## Notifications

CODAP sends `dataContextCountChanged` on `documentChangeNotice` to every plugin when the new data
context is created, as v2 did. See [the notification catalog](../notifications.md#everything-else).

## Errors

| Error | Condition |
|---|---|
| `<action> <resource>: <field> required` | `values` is missing or has no `URL`; it reads create dataContextFromURL: URL required |
| `Failed to download and import CSV: <url>` | the file could not be downloaded, for example because the server refused a request from another origin, or the address does not exist |

v2 replied `{ "success": true }` to a request with no `URL` and did nothing, and failed with an
error from deep inside CODAP when `values` was missing altogether. It never reported a failed
download to the plugin, because it had already replied.

## See also

- [`dataContext`](data-context.md) for creating a data context from data your plugin has, and
  for reading the new one's collections and attributes
- [`dataContextList`](data-context-list.md) for listing the document's data contexts
- [How CODAP processes requests](../guides/request-processing.md) for how a slow request holds
  your later ones
- [The resource index](../README.md) for the request envelope and the full resource list
