# Undo and redo

> **Applies to:** CODAP v3 · **Verified:** 2026-10-22

CODAP keeps one undo history for the whole document. The user steps back through it with the
undo and redo buttons. A plugin can take part in that history: it can put its own actions on it,
so that the user's undo reverses them in turn, and it can drive undo and redo from buttons of its
own.

This chapter covers both. It draws on three reference pages: the
[`undoChangeNotice`](../resources/undo-change-notice.md) resource your plugin sends to,
[the notifications CODAP sends back](../notifications.md#undo-and-redo--undochangenotice), and
the two undo properties on [`interactiveFrame`](../resources/interactive-frame.md).

## What the history holds

The history holds what the user does in CODAP's own interface: moving an attribute, changing a
graph, editing a cell.

**It does not hold most changes your plugin makes through the API.** Creating cases or updating
attributes, for example, adds no entry. CODAP cannot undo them,
and the user's own earlier actions stay undoable. A few requests are exceptions, because they
match a single action in CODAP's interface and undo the same way it does:

- `update` on `dataContext` with a `sort`
- `notify` on a case table, graph or map `component` with `autoScale`. A map's entry is recorded
  once the map has finished moving, labeled as its own rescale button's is ("Undo rescaling map")
- `update` on `attributeLocation`, which moves an attribute as dragging its column does
- `create` on `component`, which adds a component as the toolbar does. Creating a case table or
  case card for a data context adds no entry, as in v2, and neither does the document's first
  `guideView`. Creating a `guideView` when the document has a hidden one shows it, and its entry
  undoes the show, as in v2. Creating one when the guide is already showing changes nothing, adds
  no entry and keeps what can be redone; v2 added an entry. Creating a calculator that is already
  showing changes nothing, adds no entry and keeps what can be redone; v2 hid it
- `delete` on `component`, which closes a component as its close button does

**A request that adds no entry usually erases what can be redone**, so the user can't redo an
undone action after it. As in v2, these don't: updating, moving or deleting items (`item`,
`itemByID`, `itemByCaseID`, `itemSearch`), creating cases, deleting cases (`caseByID`,
`caseByIndex`, `allCases`), setting cases aside and restoring them (`notify` on `dataContext` with
`setAside` or `restoreSetasides`), and `update` on `interactiveFrame`. Creating items does, as v2's
did. Nor does `update` on a `global` to the value it already has, or an update to cases that sets
no attribute that exists (v2's case update did erase it). Nor do your plugin's own requests while it
answers `undoAction` or `redoAction` for an action it reported; see below.

**Unlike v2, `create` and `update` on `global`, and `update` on `component`, erase what can be
redone.** v2 left its history alone for them. The exception was `update` on a map `component` with
a `center` or `zoom`, which moved the map and could record an undoable map change, which erased
it. So `update` on `component` for your plugin's own frame erases what can be redone, while
`update` on `interactiveFrame` doesn't.

Entries use v2's labels, so the user sees, for example, "Undo adding a graph".

The requests listed above that add an entry are undone by CODAP itself. Don't report those yourself,
which adds a second entry, and don't make one of them while handling `undoAction` or `redoAction`,
which adds a new entry and so clears redo. For anything else, a plugin should not depend on whether
CODAP's undo reverses a request it made: if your plugin needs the user to be able to undo it, it
reports the action itself, as described next, and reverses the API changes itself when asked.

## Making your plugin's actions undoable

When your plugin does something the user should be able to undo, it tells CODAP:

```json
{
  "action": "notify",
  "resource": "undoChangeNotice",
  "values": { "operation": "undoableActionPerformed", "logMessage": "Added 3 samples" }
}
```

```json
{
  "success": true,
  "values": { "canUndo": true, "canRedo": false }
}
```

CODAP adds an entry to its history and replies with the state of the history afterwards.
`logMessage` is optional; it describes the action in CODAP's log.

CODAP does not know what the action was. When the user undoes that entry, CODAP sends your plugin
alone:

```json
{
  "action": "notify",
  "resource": "undoChangeNotice",
  "values": { "operation": "undoAction" }
}
```

and on redo, the same with `"redoAction"`. Your plugin reverses or reapplies the action, then
replies `{ "success": true }`, or `{ "success": false }` if it could not. CODAP then tells the user
that the undo or redo failed; the history has already moved past the step. v2 also erased the
whole undo and redo history after showing that message; CODAP keeps it.

**Reversing an action includes reversing its API changes.** If adding three samples created three
cases, undoing it must delete them: CODAP did not record the cases, so it will not remove them.
The requests you send to reverse or reapply an action don't erase what can be redone, so the user
can still redo it. CODAP counts them as part of your answer from the moment it sends `undoAction` or
`redoAction` until half a second after you have replied to every one it sent you, for up to three
seconds while a reply is outstanding. Undoing or redoing other entries meanwhile doesn't end your
answer, but any new entry or erased history does. Send your requests as you handle the notification:
requests sent more than half a second after you reply, requests held back while the user edits a
cell, a long chain of requests that outlasts the window, and a request CODAP handles in steps,
making its change only after waiting for something, may still erase what can be redone.

Undo and redo are chronological across the whole document. If your plugin reports an action and
the user then changes a graph, the first undo reverses the graph change and the second sends you
`undoAction`.

A plugin usually keeps its own stack of actions, in step with the entries it reported:

```js
// sendRequest stands for however your plugin sends requests, and requestHandler is the
// handler you passed to iframePhone — see "Sending requests and receiving notifications"
// in the index.
const done = []     // actions the user can undo
const undone = []   // actions the user can redo

function perform(action) {
  action.apply()
  done.push(action)
  undone.length = 0
  sendRequest({
    action: "notify",
    resource: "undoChangeNotice",
    values: { operation: "undoableActionPerformed", logMessage: action.description }
  })
}

function requestHandler(command, callback) {
  if (command.resource === "undoChangeNotice") {
    const { operation } = command.values
    if (operation === "undoAction" || operation === "redoAction") {
      const from = operation === "undoAction" ? done : undone
      const to = operation === "undoAction" ? undone : done
      const action = from.pop()
      if (!action) return callback({ success: false })
      if (operation === "undoAction") action.revert()
      else action.apply()
      to.push(action)
    }
  }
  callback({ success: true })
}
```

Replying `{ "success": false }` when the stack is empty matters: it happens when your plugin was
reloaded, for example after the user closed it and then undid the close. The restored plugin
starts with an empty stack but the document's history still holds its old entries.

## Driving undo from your plugin's own buttons

A plugin can offer undo and redo buttons of its own and pass the presses to CODAP:

```json
{
  "action": "notify",
  "resource": "undoChangeNotice",
  "values": { "operation": "undoButtonPress" }
}
```

```json
{
  "success": true,
  "values": { "canUndo": false, "canRedo": true }
}
```

`redoButtonPress` works the same way. CODAP undoes or redoes the most recent entry in the history
and replies with the state afterwards. With nothing to undo, it does nothing and still succeeds.

**The entry undone may not be yours.** If the user's last action was in CODAP's interface, the
button press undoes that, and your plugin receives no `undoAction`. So change your plugin's state
only when `undoAction` or `redoAction` arrives, never on the button press itself. For the same
reason, `canUndo` and `canRedo` describe the whole history, not only your plugin's entries.

### Standalone mode

This is mainly for a plugin that is the whole application, with CODAP behind it. The URL
parameter `standalone` hides CODAP's toolbar, and with it CODAP's undo and redo buttons:

- `?standalone=true` hides the toolbar and removes every plugin's title bar. See
  [Known limitations](#known-limitations).
- `?standalone=<plugin name>` hides the toolbar and removes the title bar of the plugin with that
  name or title, ignoring case, so it fills its space seamlessly.

Your plugin can tell which situation it is in from `interactiveFrame`:

| Property | Standalone | Otherwise |
|---|---|---|
| `standaloneUndoModeAvailable` | `true` | `false` |
| `externalUndoAvailable` | `false` | `true` |

When `standaloneUndoModeAvailable` is `true`, the user has no undo buttons except yours, so a
plugin that reports undoable actions should show them. CODAP's keyboard shortcuts for undo and
redo work only while focus is outside your plugin, which in standalone mode is rare. The history
and the messages are the same in both modes.

## Keeping your buttons in step

CODAP's replies to `undoableActionPerformed`, `undoButtonPress` and `redoButtonPress` carry
`canUndo` and `canRedo`. Between your own requests, the history changes when the user acts in
CODAP, so CODAP also tells every plugin when it changes:

| Operation | Sent when |
|---|---|
| `clearRedo` | an action is added to the history, even when there was nothing to redo; or a change that can't be undone erases what could be redone (one notice for a burst of them; see [What the history holds](#what-the-history-holds)) |
| `clearUndo` | the undo history is erased; sent with `clearRedo` |

Both carry `canUndo` and `canRedo` as they are after the change. Set your buttons from those values
whatever the operation is called. v2 erased the undo history, and sent `clearUndo`, after most
changes that could not be undone and after an `update document`. CODAP erases it after an `update
document`, just before `updateDocumentEnded`, as v2 did. It keeps the undo history after a change
that cannot be undone, so it does not send `clearUndo` for that. Such a change does erase what could
be redone, with the exceptions listed under [What the history holds](#what-the-history-holds), and
CODAP then sends `clearRedo`, once for a burst of changes; v2 sent it for every such change. Unlike v2,
CODAP also sends `clearUndo` and `clearRedo` to the page it is embedded in, if any, so that page can
keep its own buttons in step.

Undoing or redoing sends neither. Instead, CODAP sends every plugin a notification on
[`document`](../resources/document.md) with operation `undo` or `redo`, as v2 did for most changes.
It also carries `canUndo` and `canRedo`, which v2's did not, so set your buttons from it too. When
the change undone or redone has a notification of its own, such as a component's `create` or
`delete`, CODAP sends that after the `document` one, where v2 sometimes sent only the change's own;
see [Notifications](../notifications.md#lifecycle).

## Known limitations

**`?standalone=true` also removes other title bars.** v3 removes the title bar of every web
page shown in a component, guides included, not only plugins'. v2 removed only plugins' title
bars. This is a known bug.

## See also

- [`undoChangeNotice`](../resources/undo-change-notice.md) for the resource your plugin sends to
- [`interactiveFrame`](../resources/interactive-frame.md) for `externalUndoAvailable` and
  `standaloneUndoModeAvailable`
- [The resource index](../README.md) for the request envelope and how notifications arrive
- [The notification catalog](../notifications.md#undo-and-redo--undochangenotice) for
  `undoChangeNotice` and every other notification CODAP sends
