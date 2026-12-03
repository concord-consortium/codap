# logMessageMonitor

> **Applies to:** CODAP v3 · **Verified:** 2026-10-21
> · Parts of this page are generated — see [conventions](../conventions.md).

A log monitor asks CODAP to tell your plugin about the events it logs. CODAP logs what the user
does in its own interface, and what plugins report with [`logMessage`](log-message.md). When an
event matches a monitor your plugin registered, CODAP sends your plugin a `logMessageNotice`. A
plugin uses this to follow what the user is doing, for example to check progress through an
activity.

## Supported actions

<!-- BEGIN GENERATED: actions -->
| Action | Supported |
|---|---|
| `get` | — |
| `create` | — |
| `update` | — |
| `delete` | — |
| `notify` | — |
| `register` | ✓ |
| `unregister` | ✓ |
<!-- END GENERATED: actions -->

## Resource selector patterns

<!-- BEGIN GENERATED: selectors -->
| Pattern | Actions |
|---|---|
| `logMessageMonitor` | register, unregister |
<!-- END GENERATED: selectors -->

No bracketed selector.

<!-- BEGIN GENERATED: scope -->
This resource is **not** scoped to a data context, so the default-data-context rule does not
apply. Naming a `dataContext` in the selector has no effect.
<!-- END GENERATED: scope -->

## Values

### What `register` accepts

At least one of the first five properties, the monitor's filters, is required, and empty text counts
as not given.

| Property | Type | Notes |
|---|---|---|
| `topic` | String | Matches an event whose `topic` is exactly this |
| `topicPrefix` | String | Matches an event whose `topic` begins with this |
| `formatStr` | String | Matches an event whose `formatStr` is exactly this |
| `formatPrefix` | String | Matches an event whose `formatStr` begins with this |
| `message` | String | Matches an event whose message, with its placeholders filled in, is exactly this. `"*"` matches every event |
| `clientId` | any | Optional. A value of your own that identifies the monitor, for `unregister`. `unregister` can't use an empty one, such as `0`, `false` or `""` |

**A monitor matches an event when any one of the filters it gives matches.** A monitor with
both `topic` and `formatPrefix` matches an event with that topic, and also one whose `formatStr`
has that prefix.

Only events a plugin, or the host page, logs with `logMessage` can have a `topic`. Events from
CODAP's own interface have none, so `topic` and `topicPrefix` never match them. Their names and
wording are CODAP's own and can differ between versions; see
[the catalog's known limitations](../notifications.md#known-limitations).

`register` replies with the new monitor, as `logMonitor`, alongside `success`:

```json
{
  "success": true,
  "logMonitor": {
    "id": 1,
    "clientId": "round-watcher",
    "topicPrefix": "game."
  }
}
```

`logMonitor` holds the monitor's `id`, which CODAP assigns, and the properties you registered.

### What `unregister` accepts

| Property | Type | Notes |
|---|---|---|
| `id` | number | The id CODAP gave the monitor |
| `clientId` | any | The `clientId` you gave when registering. Removes every monitor registered with it |

Give one of them, or both to remove a monitor only if it matches both. An empty value, such as
`0` or `""`, counts as not given, as in v2. `unregister` replies
`{ "success": true }`, even when nothing matched. It removes matching monitors whichever plugin
registered them, as in v2, so choose a `clientId` that other plugins are unlikely to use.

Monitors are not saved with the document. CODAP removes a plugin's monitors when the plugin is
closed or reloads, so register them again each time your plugin loads.

## Examples

**Follow your own plugin's game events.**

```json
{
  "action": "register",
  "resource": "logMessageMonitor",
  "values": { "topicPrefix": "game.", "clientId": "round-watcher" }
}
```

**Follow everything CODAP logs.**

```js
// sendRequest stands for however your plugin sends requests, and requestHandler is the
// handler you passed to iframePhone — see "Sending requests and receiving notifications"
// in the index.
let monitorID
sendRequest({
  action: "register",
  resource: "logMessageMonitor",
  values: { message: "*" }
}, result => {
  monitorID = result.logMonitor?.id
})

function requestHandler(command, callback) {
  if (command.resource === "logMessageNotice") {
    console.log("CODAP logged:", command.values.message)
  }
  callback({ success: true })
}
```

**Stop following.**

```json
{
  "action": "unregister",
  "resource": "logMessageMonitor",
  "values": { "id": 1 }
}
```

```json
{ "success": true }
```

## Known limitations

**Some of CODAP's own events report their finished message as `formatStr`.** CODAP reports most
of its events with the format string and the values that filled it, as v2 did. A few build the
message with its values already in it, such as `Joined <collection> to <collection>`, so their
`formatStr` is the finished message and their `replaceArgs` is empty. v2 built some of its
messages the same way; where it gave an event a format string, this is a known bug. To follow
such an event, match the start of the message with `formatPrefix`.

## Notifications

When CODAP logs an event that matches a monitor, it sends the plugin, or the host page, that
registered the monitor a notification on `logMessageNotice`. It has no `operation`:

```json
{
  "action": "notify",
  "resource": "logMessageNotice",
  "values": {
    "message": "Round 3 finished with score 120",
    "formatStr": "Round %@ finished with score %@",
    "topic": "game.round",
    "replaceArgs": [3, 120],
    "logMonitor": { "id": 1, "clientId": "round-watcher", "topicPrefix": "game." }
  }
}
```

| Property | Notes |
|---|---|
| `message` | the logged message, with its placeholders filled in |
| `formatStr` | the message as it was given, with its placeholders |
| `topic` | the event's topic. Absent for an event with none |
| `replaceArgs` | the values for the placeholders, as an array, which is empty for an event with none |
| `logMonitor` | the monitor that matched, as `register` returned it |

Each matching monitor gets its own notice, so a plugin with two matching monitors receives the
event twice. v2 also added which of the monitor's properties had matched; v3 does not. See
[the notification catalog](../notifications.md#everything-else).

## Errors

| Error | Condition |
|---|---|
| `A values object is required for this request.` | `register` with no `values` |
| `At least one of the following values must be passed: topic, topicPrefix, formatStr, formatPrefix or message.` | `register` with none of the five properties, or only empty ones |
| `id or clientId required` | `unregister` with neither `id` nor `clientId` |

v2 reported an `unregister` with neither `id` nor `clientId` with an error saying that the
monitor id or `clientId` was missing from `values`.

## See also

- [`logMessage`](log-message.md) to log your plugin's own events
- [The notification catalog](../notifications.md) for `logMessageNotice`
- [The resource index](../README.md) for the request envelope and how notifications arrive
