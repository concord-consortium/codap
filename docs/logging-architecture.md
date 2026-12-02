# CODAP V3 Logging Architecture

This document describes the V3 logging infrastructure, how it compares to V2, and
the key design decisions behind the implementation.

## Architecture Overview

V3 logging has three layers: the core Logger, CFM integration for LARA/Activity
Player forwarding, and the Data Interactive log monitor API for plugins.

```
                              CODAP V3 Logging Architecture
                              ─────────────────────────────

  User actions / applyModelChange()          Data Interactive plugins
           │                                        │
           │ { log: ILogMessage }            notify logMessage
           ▼                                  { formatStr, replaceArgs, topic? }
     AppHistoryService                              │
           │                                        ▼
           │                             log-message-handler.ts
           │                               applyModelChange({ log })
           │ tileEnv.log()                          │
           │◄───────────────────────────────────────┘
           ▼
      Logger.log(event, args, category, { details })
           │
           ▼
      formatAndSend()
           │
           ├─→ sendToLoggingService()
           │     POST logger.concordqa.org/logs
           │
           ├─→ sendToAnalyticsService()  [skipped if excludeAnalytics; args only if in analyticsArgs]
           │     window.gtag("event", ...)
           │
           └─→ logListeners.forEach(listener)
                    │                    │                       │
                    ▼                    ▼                       ▼
            cfmClient.log()      LogMonitorManager      [CODAP-1213 log monitor sidebar]
                    │            → logMessageNotice
                    │              to matching plugins
                    ▼
            CFM _event('log')
                    │
                    ▼
            InteractiveApiProvider listener [CFM PR #419]
                    │
                    ▼
            lara-interactive-api log(action, data)
                    │
                    ▼
            postMessage to LARA/Activity Player host


  CFM provider logLaraData callback
           │
    logLaraData(obj)
           │
           └─→ handleLogLaraData()
                 → Logger.setRunRemoteEndpoint()
                 → Logger.log("laraData", obj)


  CFM appOptions.log  [NO-OP — loop prevention]
  CFM "log" event     [commented out — not needed]
```

### Layer 1: Core Logger

**File:** `src/lib/logger.ts`

The `Logger` singleton is the central logging service. All CODAP-originated log
events flow through `Logger.log()`, typically via the `applyModelChange()` pattern
that ties logging to the undo/redo history:

```typescript
applyModelChange(() => { /* model mutation */ }, {
  log: "some event message",
  undoStringKey: "UNDO.ACTION",
  redoStringKey: "REDO.ACTION"
})
```

The history service extracts the `log` option and routes it to `Logger.log()`.

`Logger.formatAndSend()` delivers each log message to three destinations (GA is skipped
for events logged with the `excludeAnalytics` option):

1. **Log server** — POST to `logger.concordqa.org/logs` (domain-gated to
   `*.concord.org` hosts, with a `DEBUG_LOGGER` localStorage override)
2. **Google Analytics** — `window.gtag("event", ...)` with a limited set of args
   (only those named in the `analyticsArgs` option), sent as top-level event parameters
3. **Log listeners** — registered callbacks for extensibility

Key features:

- **Listener dispatch with pending queue**: `Logger.registerLogListener()` works
  before or after initialization. Listeners registered before `initializeLogger()`
  are queued and flushed when the Logger instance is created.
- **`run_remote_endpoint` support**: Set via `Logger.setRunRemoteEndpoint()` and
  included in every subsequent log message sent to the server. This links log
  entries to individual users in the LARA/Activity Player ecosystem.
- **`partnerConfigId`**: Set from `partnerSettings.configId` when a partner config
  was applied at startup, and absent otherwise. The log ingester stores it under
  `extras`. See [partner-settings.md](partner-settings.md).
- **`runKey` session support**: If a `runKey` URL parameter is present, it is used
  as the session ID instead of a random `nanoid()`. This matches V2 behavior for
  anonymous session tracking.
- **`resetForTesting()`**: Static method that clears the singleton, pending
  messages, and pending listeners for test isolation.
- **`excludeAnalytics` option**: `Logger.log(event, args, category, { excludeAnalytics: true })`
  sends the event to the log server and log listeners but not to GA. The option is kept
  for events queued before initialization. It is used by the `GA status` event below.
- **`analyticsArgs` option**: `Logger.log(event, args, category, { analyticsArgs: ["url"] })`
  names the args sent to GA. By default GA gets the event with no args, while the log
  server and log listeners always get all of them. The banner events use it.

### Google Analytics

CODAP v3 reports to the `CODAP - GA4` property (measurement ID `G-ZYRHG9RN3K`). The
property also has a stream for the codap.concord.org WordPress site, so filter reports
by stream when the distinction matters.

GA4 only reports an event parameter once it is registered as an event-scoped custom
dimension (Admin → Data display → Custom definitions), and only from the date it is
registered. When sending a new arg via `analyticsArgs`, register a dimension whose
event parameter matches the arg name exactly. A property allows 50 such dimensions, and
the WordPress site's MonsterInsights plugin already uses 27 of them, so prefer generic,
reusable names (`url`, `filename`) over event-specific ones. Currently registered for
CODAP: `bannerId`, `url`.

Don't send args that may identify a user, such as document names or URLs a user entered
(documents, web views). Students as young as middle school use CODAP.

`DEBUG_LOGGER` shows the payload passed to `gtag()`, before gtag serializes it, so it
can't confirm what GA receives. To verify, check the `ep.*` parameters of the
`/g/collect` request in the browser's network tab, or use GA's Realtime report or DebugView.

### GA Status Event

**File:** `src/lib/ga-status.ts`

To measure how often GA is blocked (e.g. by school content filters), `logGAStatus()` runs
once per page load, after `Logger.initializeLogger()`, and logs one `GA status` event with
`{ status, waitMs }`:

| `status` | Meaning |
|----------|---------|
| `loaded` | The real gtag.js ran: it called back from `gtag("get", <id>, "client_id", callback)`. The placeholder `gtag()` in `index.html` only queues calls, so its existence proves nothing. |
| `blocked` | The GA script tag's `onerror` handler set `window.codapGAScriptError` (e.g. a DNS block, or an error status such as a 403 block page). |
| `timeout` | Neither happened within 10 seconds (e.g. a filter served its own page with a 200 status, or a very slow network). |

`waitMs` is the time from the start of the check, not from page load. The event uses
`excludeAnalytics`, because it is useless in GA: when GA is blocked, the event can't reach it.

### Layer 2: CFM Integration (LARA/Activity Player Forwarding)

**Files:** `src/lib/cfm/use-cloud-file-manager.ts`, `src/lib/cfm/cfm-log-utils.ts`

LARA forwarding is a **new capability not present in V2**. V2 sent logs directly to
the log server; V3 additionally routes them to the LARA/Activity Player host via
CFM's connection to lara-interactive-api.

The forwarding works by registering a Logger listener that pipes every log message
through `cfmClient.log()`. CFM PR #419 adds a listener in
`InteractiveApiProvider` that picks up these events and forwards them to
lara-interactive-api's `log()` function, which posts them to the parent frame.

**`handleLogLaraData()`** is a helper called from the LARA provider's
`logLaraData` callback. It extracts `run_remote_endpoint` from the LARA data
payload and stores it on the Logger for inclusion in subsequent log messages.

#### Loop Prevention

`appOptions.log` is intentionally kept as a no-op. If it were active, it would
route CFM events back into `Logger.log()`, which would dispatch to
`cfmClient.log()` via the listener, creating an infinite loop:

```
Logger.log() → listener → cfmClient.log() → appOptions.log → Logger.log() → ∞
```

Each channel has a single responsibility:

| Channel | Purpose |
|---------|---------|
| `cfmClient.log()` (via listener) | Forward all logs to LARA/AP (via PR #419) |
| `logLaraData` provider callback | Extract `run_remote_endpoint` from LARA data |
| `Logger` → log server + GA | Direct logging to Concord servers; GA is skipped for `excludeAnalytics` events |
| `appOptions.log` | No-op (loop prevention) |
| CFM `"log"` event listener | Commented out (not needed) |

#### Why the CFM `"log"` Event Listener is Not Needed

V2 had a redundant second path for receiving `logLaraData` events via the CFM
`"log"` event listener. This redundancy was accidental and caused duplicate log
entries. More importantly, `InteractiveApiProvider` (the provider used for
lara-interactive-api communication) only calls `options.logLaraData()` — it does
NOT call `client.log('logLaraData', ...)`. So the `"log"` event listener would
never fire for `logLaraData` events from this provider anyway.

### Layer 3: Data Interactive Log Monitoring

**Files:** `src/data-interactive/log-monitor-manager.ts`,
`src/data-interactive/handlers/log-message-monitor-handler.ts`,
`src/data-interactive/handlers/log-message-handler.ts`

Plugins can register to receive notifications when specific log events occur.
This is the V3 implementation of V2's `logMessageMonitor` API.

#### Registration

Plugins register monitors via the `logMessageMonitor` resource with filter
criteria. As in V2, a monitor matches when any one of its filters matches, and
a monitor must give at least one:

| Filter | Matching |
|--------|----------|
| `topic` | Exact match on event topic |
| `topicPrefix` | Event topic starts with prefix |
| `formatStr` | Exact match on format string |
| `formatPrefix` | Format string starts with prefix |
| `message` | Exact match on formatted message, or `"*"` for all |

Returns `{ success: true, logMonitor: { id, clientId, ...filters } }`, with the
monitor next to `success` as in V2. `clientId` is the plugin's own value, if it
gave one; the manager records the plugin's tile id (or `kHostPageId`) separately
as the monitor's owner, which its notices go to. A plugin's monitors are removed
when the plugin is closed or reloads (`use-data-interactive-controller.ts`).

#### One Notification Path

A Logger listener registered by `LogMonitorManager` at module load time receives
every logged event and dispatches it to matching monitors, once. Besides the
`LogMessage`, the listener receives the event's details (`ILogEventDetails`):
its format string, the values that filled it, and a plugin's topic. They reach
`Logger.log` through its `details` option:

1. **CODAP-originated events** — `logMessageWithReplacement()` and the other
   `log-message.ts` helpers record `formatStr` and `replaceArgs` (only the
   values its placeholders use) in the `ILogMessage`, and the document
   environment's `log` passes them on. Code that calls `Logger.log` directly,
   such as marquee selection and `ClipboardManager.log`, passes `details`
   itself. An event logged without them reports its message as its format
   string.

2. **DI-originated events** — The `logMessage` handler logs through
   `applyModelChange()` with `formatStr`, `replaceArgs` and `topic` in the
   `ILogMessage`. Topic is a DI monitor filtering concept — it never enters
   `LogMessage` or the server payload. The handler also dirties the document,
   as V2 did.

The `logMessageNotice` payload delivered to matching plugins:

```typescript
{
  action: "notify",
  resource: "logMessageNotice",
  values: {
    message: string,      // formatted message
    formatStr: string,    // original format string
    topic?: string,       // only for DI-originated events
    replaceArgs: LoggableValue[],  // empty for an event with none
    logMonitor: { id, clientId, ...filters }  // as register returned it
  }
}
```

## V2 Comparison

### What V3 Preserves from V2

| Feature | V2 | V3 |
|---------|----|----|
| Central logging function | `DG.logUser(fmt, ...args)` | `Logger.log()` via `applyModelChange()` |
| Log server POST | `logger.concord.org/logs` | `logger.concordqa.org/logs` (see below) |
| Domain gating | `hostname.endsWith('concord.org')` | Same check + `DEBUG_LOGGER` override |
| `run_remote_endpoint` | `DG.set('run_remote_endpoint', ...)` | `Logger.setRunRemoteEndpoint()` |
| `runKey` session | URL param → session key | URL param → session ID |
| Plugin → CODAP logging | `logMessage` with `formatStr`, `replaceArgs` | Same API, same handler |
| Log monitor registration | `logMessageMonitor` with 5 filter types | Same filters, same matching logic |
| Log monitor notifications | `logMessageNotice` to matching plugins | Same payload structure |
| Topic-based filtering | `DG.logUserWithTopic()` | Topic on `logMessage` handler, monitor filtering |
| Undo/redo integrated logging | Command `log` property | `applyModelChange({ log })` |
| CFM `logLaraData` handling | Provider callback + event listener | Provider callback only (see above) |
| Pending message queue | Messages before init queued | Same pattern |

### What V3 Does Differently

| Aspect | V2 | V3 |
|--------|----|----|
| Application ID | `"CODAP"` | `"CODAPV3"` (temporary, see below) |
| Session format | `YYMMDDHHMMSS-random` or `runKey` | `nanoid()` or `runKey` |
| Log message format | Printf-style `%@` substitution | `ILogMessage { message, args, category, formatStr, replaceArgs, topic }` |
| Analytics | `ga('send', 'event', ...)` | `gtag('event', ...)` (args only via `analyticsArgs`) |
| Framework | SproutCore observer system | MobX-State-Tree + React |
| LARA forwarding | Not present | Logger listener → `cfmClient.log()` → PR #419 → lara-interactive-api |
| `appOptions.log` | Routes CFM events to `DG.logUser()` | No-op (loop prevention) |

### New in V3

**LARA/Activity Player log forwarding** is a new capability. V2 never forwarded
its logs to LARA — they went directly to the log server. V3 routes all log events
to the LARA/Activity Player host via CFM's connection to lara-interactive-api,
using a Logger listener that calls `cfmClient.log()`.

## Dependencies

- **CFM PR #419** (concord-consortium/cloud-file-manager#419): Adds the
  `InteractiveApiProvider` listener that forwards CFM `client.log()` events to
  lara-interactive-api's `log()` function. LARA forwarding depends on this PR.

- **CODAP-1213 branch**: Adds `registerLogListener` dispatch and `isInitialized`
  to Logger independently. The implementations are compatible — if CODAP-1213
  merges first, this branch can rebase and drop its duplicate Logger changes.

## Outstanding Work

- **Production log server and application ID**: During development, V3 logs to
  `logger.concordqa.org` with application ID `"CODAPV3"` to keep development
  traffic separate from production data. When V3 is officially released, both
  should revert to the production values: `logger.concord.org` and `"CODAP"`.

- **V2 logging call site coverage**: V3's logging infrastructure is complete, but
  not every V2 user action has a corresponding `applyModelChange({ log })` call
  in V3. Expanding coverage of specific user actions is a separate concern from
  the infrastructure addressed here.

## Key Files

| File | Role |
|------|------|
| `src/lib/logger.ts` | Core Logger singleton — log server, GA, listener dispatch |
| `src/lib/logger.test.ts` | Logger unit tests |
| `src/lib/ga-status.ts` | Logs whether GA loaded or was blocked (`GA status` event) |
| `src/lib/ga-status.test.ts` | GA status unit tests |
| `src/lib/cfm/cfm-log-utils.ts` | `handleLogLaraData` helper |
| `src/lib/cfm/cfm-log-utils.test.ts` | CFM log utility tests |
| `src/lib/cfm/use-cloud-file-manager.ts` | CFM configuration — `logLaraData` callback, LARA forwarding listener |
| `src/data-interactive/log-monitor-manager.ts` | Monitor registry, filter matching, notification dispatch |
| `src/data-interactive/log-monitor-manager.test.ts` | Monitor manager tests |
| `src/data-interactive/handlers/log-message-handler.ts` | Plugin `logMessage` API with topic support |
| `src/data-interactive/handlers/log-message-handler.test.ts` | Log message handler tests |
| `src/data-interactive/handlers/log-message-monitor-handler.ts` | Plugin `logMessageMonitor` register/unregister |
| `src/data-interactive/data-interactive-types.ts` | `DILogMessage` type with topic field |
| `src/utilities/url-params.ts` | `runKey` URL parameter |
