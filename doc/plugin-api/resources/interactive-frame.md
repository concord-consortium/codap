# interactiveFrame

> **Applies to:** CODAP v3 · **Verified:** 2026-10-22
> · Parts of this page are generated — see [conventions](../conventions.md).

The interactive frame is the plugin's own component — the tile the plugin is running inside.
A plugin uses this resource to learn about its environment (which CODAP version, which locale,
how big its frame is), to read the state it saved with the document, and to set the permissions
that govern what a user may do to the data while the plugin is running.

Every plugin reads this resource at startup. Its selector names no target — a plugin can only
ever address its own frame, never another plugin's.

## Supported actions

<!-- BEGIN GENERATED: actions -->
| Action | Supported |
|---|---|
| `get` | ✓ |
| `create` | — |
| `update` | ✓ |
| `delete` | — |
| `notify` | ✓ |
| `register` | — |
| `unregister` | — |
<!-- END GENERATED: actions -->

## Resource selector patterns

<!-- BEGIN GENERATED: selectors -->
| Pattern | Actions |
|---|---|
| `interactiveFrame` | get, update, notify |
<!-- END GENERATED: selectors -->

There is no bracketed form. CODAP resolves the frame from the plugin that sent the request, so a
plugin cannot read or change another plugin's frame.

<!-- BEGIN GENERATED: scope -->
This resource is **not** scoped to a data context, so the default-data-context rule does not
apply. Naming a `dataContext` in the selector has no effect.
<!-- END GENERATED: scope -->

## Values

<!-- BEGIN GENERATED: values source=DIInteractiveFrame -->
| Property | Type | |
|---|---|---|
| `allowEmptyAttributeDeletion` | `boolean` | optional |
| `blockAPIRequestsWhileEditing` | `boolean` | optional |
| `cannotClose` | `boolean` | optional |
| `codapVersion` | `string` | optional |
| `contentDimensions` | `{ height?: number; width?: number }` | optional |
| `dimensions` | `{ height?: number; width?: number }` | optional |
| `externalUndoAvailable` | `boolean` | optional |
| `id` | `string \| number` | optional |
| `name` | `string` | optional |
| `preventAttributeDeletion` | `boolean` | optional |
| `preventBringToFront` | `boolean` | optional |
| `preventDataContextReorg` | `boolean` | optional |
| `preventTopLevelReorg` | `boolean` | optional |
| `respectEditableItemAttribute` | `boolean` | optional |
| `savedState` | `unknown` | optional |
| `standaloneUndoModeAvailable` | `boolean` | optional |
| `subscribeToDocuments` | `boolean` | optional |
| `title` | `string` | optional |
| `version` | `string` | optional |
| `lang` | `string` | optional |
| `locale` | `string` | optional |
| `handlesLocaleChange` | `boolean` | optional |
<!-- END GENERATED: values -->

### Which properties each action uses

Not every property above travels in both directions. `get` returns twenty of them; `update`
honors fifteen; `codapVersion`, `externalUndoAvailable`, `standaloneUndoModeAvailable`, `lang`,
`locale` and `savedState` are reported by CODAP and cannot be set.

| Property | `get` returns | `update` honors |
|---|---|---|
| `allowEmptyAttributeDeletion` | yes | yes |
| `blockAPIRequestsWhileEditing` | yes | yes |
| `preventAttributeDeletion` | yes | yes |
| `preventBringToFront` | yes | yes |
| `preventDataContextReorg` | yes | yes |
| `preventTopLevelReorg` | yes | yes |
| `respectEditableItemAttribute` | yes | yes |
| `subscribeToDocuments` | yes | yes |
| `dimensions` | yes | yes |
| `contentDimensions` | yes | yes |
| `name` | yes | yes, unless the user renamed the tile |
| `title` | yes | yes, unless the user renamed the tile |
| `version` | yes | yes |
| `savedState` | yes | no — see below |
| `id` | yes | no |
| `codapVersion` | yes | no |
| `externalUndoAvailable` | yes | no |
| `standaloneUndoModeAvailable` | yes | no |
| `lang` | yes | no |
| `locale` | yes | no |
| `cannotClose` | no | yes |
| `handlesLocaleChange` | no | yes |

`name` and `title` both set the tile's title. When both are sent, a non-empty `title` wins, as in
v2. Empty text clears the title, as `update component` does, so the tile shows its name. v2
cleared it only for an empty `name`, and ignored an empty `title` sent alone. A number other than
`0` is used as text, as in v2. As in v2, `0` or `false` as `name` clears the title, while `0`,
`false` or `null` as `title` with no `name` is ignored.

`cannotClose` may be any value; CODAP stores whether it is truthy.

### Sizing the plugin

`dimensions` is the size of the whole tile, its title bar included, as in v2. `contentDimensions`
is the size of the plugin's own area: CODAP adds its title bar, so a plugin asking for
`{ "width": 680, "height": 300 }` gets that much room, whatever the size of CODAP's title bar. Send
either one; if both give a width or a height, `contentDimensions` wins for that side. A width or
height left out, or one that is not a positive number, keeps its current value; text that reads as
a number, such as `"450"`, is used. `get` returns both. When the plugin runs standalone
(`?standalone=true`) it fills the window, and neither size has a visible effect.

v2's frame also had a border, so for the same `dimensions` a plugin gets 16 pixels more width and 3
pixels more height in v3 than it did in v2. This is a deliberate difference; a plugin that needs an
exact size should send `contentDimensions`.

### Holding requests while the user edits

`blockAPIRequestsWhileEditing` makes CODAP hold back this plugin's requests while the user edits
a case table cell in a data context this plugin manages, and process them when the edit ends. It
defaults to `false`. See
[How CODAP processes requests](../guides/request-processing.md#requests-while-the-user-is-editing)
for when it applies, what it holds back, and why to send it on every load.

### Saving state is the other way around

`savedState` is readable here but not writable: `update` ignores a `state` property entirely.
A plugin does not push its state to CODAP. Instead CODAP asks for it — it sends the plugin a
`get` request for `interactiveState`, and stores whatever the plugin replies with. To be
restorable, a plugin must answer that request.

CODAP asks only when it is preparing to save the document, so `savedState` reflects the state at
the last save, not the plugin's current state.

### `lang` and `locale` are not the same thing

`locale` is the locale CODAP is running in, such as `es` or `pt-BR`. `lang` is only its
two-letter base language, `pt`, and exists because v2 plugins expect that shape. A plugin that needs to
distinguish Brazilian from European Portuguese must read `locale`; a plugin that reads `lang`
will see the same value for both.

By default CODAP reloads a plugin when the user switches language. A plugin that sets
`handlesLocaleChange` receives a `localeChanged` notification instead. Setting it has side
effects, such as reloading the plugin once; see [Language and locale](../guides/locale.md).

## Examples

Read the frame at startup:

```json
{ "action": "get", "resource": "interactiveFrame" }
```

```json
{
  "success": true,
  "values": {
    "allowEmptyAttributeDeletion": true,
    "blockAPIRequestsWhileEditing": false,
    "codapVersion": "3.x.y",
    "contentDimensions": { "width": 600, "height": 366 },
    "dimensions": { "width": 600, "height": 400 },
    "externalUndoAvailable": true,
    "id": 7,
    "name": "Sampler",
    "preventAttributeDeletion": false,
    "preventBringToFront": false,
    "preventDataContextReorg": false,
    "preventTopLevelReorg": false,
    "respectEditableItemAttribute": false,
    "standaloneUndoModeAvailable": false,
    "subscribeToDocuments": false,
    "title": "Sampler",
    "version": "",
    "lang": "en",
    "locale": "en-US"
  }
}
```

Set the frame's size and the permissions a plugin needs:

```json
{
  "action": "update",
  "resource": "interactiveFrame",
  "values": {
    "title": "Sampler",
    "dimensions": { "width": 400, "height": 500 },
    "preventTopLevelReorg": true,
    "respectEditableItemAttribute": true,
    "subscribeToDocuments": true
  }
}
```

Tell CODAP the plugin is working, then that it has finished:

```json
{
  "action": "notify",
  "resource": "interactiveFrame",
  "values": { "request": "indicateBusy", "cursorMode": true }
}
```

```json
{
  "action": "notify",
  "resource": "interactiveFrame",
  "values": { "request": "indicateIdle" }
}
```

Tell CODAP the plugin's state has changed, so the document needs saving:

```json
{
  "action": "notify",
  "resource": "interactiveFrame",
  "values": { "dirty": true }
}
```

Offer the user a PNG image to save:

```json
{
  "action": "notify",
  "resource": "interactiveFrame",
  "values": {
    "image": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAAFklEQVR4nGO4o6FBEmIY1TCqYfhqAAAyBCwQhvh37QAAAABJRU5ErkJggg=="
  }
}
```

## Known limitations

**An unrecognized `notify` request succeeds silently.** CODAP replies `{"success": true}` to any
`request` it does not handle, matching v2's behavior. The cost is that a misspelled request is
indistinguishable from one that worked, and there is no way to ask which requests this CODAP
supports.

**`name` and `title` are ignored once the user has renamed the tile.** Both are applied only
while the title is still CODAP's own. A plugin that renames itself in response to its own state
will stop being able to after any manual rename, and gets no error.

**A plugin cannot write its own state.** `update` accepts no `state` property, so the only way
state reaches the document is by answering CODAP's `get interactiveState` request.

**`update` with an array does nothing and reports success.**

**`openGuideConfiguration` is not implemented.** v2 handled this `notify` request, and v3 does not
yet. Like any unrecognized request it returns success without acting.

## Notifications

A plugin sends `notify` to act on its own frame. `values` is required; `request` names the
operation. A missing or unrecognized `request` returns `{"success": true}`; dirty and image still take effect.

| `request` | Effect |
|---|---|
| `indicateBusy` | Shows CODAP's busy indicator. `cursorMode: true` makes it a busy cursor |
| `indicateIdle` | Clears the busy indicator |

Two other `values` properties act alongside `request`, or on their own:

| Property | Effect |
|---|---|
| `dirty` | When truthy, marks the document as having unsaved changes, as an edit would, so it is saved by autosave or the next save. Use it when the plugin's own state has changed, since CODAP only asks for that state when it saves. It does not add an undo entry |
| `image` | A base64 data URI for a PNG (`data:image/png;base64,...`) or GIF (`data:image/gif;base64,...`). Parameters before `;base64`, such as `;name=chart.png`, are allowed and ignored. CODAP opens a dialog offering the user the image to save as a file. Any other value fails with an error |

When a message carries more than one of these, CODAP handles `image` first, then `dirty`, then
`request`. If `image` is invalid, CODAP returns the error at once, and neither `dirty` nor `request`
takes effect.

CODAP also accepts a set of requests for highlighting UI elements and running guided tours.
They are documented in the [Tour API](../../plugin-tour-api.md).

For notifications CODAP sends *to* a plugin, see
[the notification catalog](../notifications.md).

## Errors

| Error | Condition |
|---|---|
| `Interactive Frame not found` | the request did not come from a plugin frame |
| `A values object is required for this request.` | `update` or `notify` sent with no `values`. Every `update` property is optional, but the object is not. v2's `update` failed with the text of a JavaScript exception |
| `Failed to parse image data uri: <first 20 characters of image>` | `notify` sent an `image` that is not a base64 PNG or GIF data URI. As in v2, only the first 20 characters of the value appear |

## See also

- [`component`](component.md) for the common properties every tile has
- [The resource index](../README.md) for the request envelope and the full resource list
