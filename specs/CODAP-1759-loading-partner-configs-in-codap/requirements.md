# Loading partner configs in CODAP

**Jira**: https://concord-consortium.atlassian.net/browse/CODAP-1759
**Repo**: https://github.com/concord-consortium/codap
**Implementation Spec**: [implementation.md](implementation.md)
**Status**: **In Development**

## Overview

A `?partner=<config id>` link makes CODAP fetch that partner's config from its environment's partner config location before it starts, and apply the config's partner settings whole or not at all. The story also delivers the shared environment module the authoring and mock pages reuse, a per-build `partner-settings.json` manifest, and the config id in CODAP's logs.

## Project Owner Overview

Kiley needs to send a partner one link that opens CODAP already branded for them. CODAP-1758 gave CODAP the ten partner settings; this story is what reads them from a partner config when the link says so. CODAP waits behind its usual loading screen for at most five seconds, and if anything is wrong with the config (missing, broken, late, or the wrong version) it opens as regular CODAP. Links without `?partner=` behave exactly as today. Nothing visible changes yet: branding, documents and hiding are the later stories, which read the settings this story applies.

The story also sets the rule every partner page shares for telling production from staging, so production CODAP only reads production configs and every test build only reads staging ones; publishes, with each CODAP build, the list of partner settings that build understands, so the authoring page can warn about a pinned version that lacks one; and records the config id in CODAP's logs so per-partner reporting is possible later.

## Background

Partner-branded CODAP is built in seven stories, with partner settings kept as their own module rather than feature flags. CODAP-1758, now merged into `main`, which this story builds on, added partner settings as their own module, `v3/src/models/partner-settings/`, separate from feature flags: a registry (`partner-settings-registry.ts`, `kPartnerSettings` with a `type` per setting, `kPartnerSettingNames`), validators (`partner-setting-values.ts`, `validatePartnerSettings`, `isValidPartnerImageFile`), the observable store (`partner-settings.ts`, `partnerSettings.setSettings(settings: unknown)`, which validates and replaces every value) and the reader `getPartnerSetting(name)`, documented in `v3/docs/partner-settings.md`. Nothing calls `setSettings` outside tests yet; this story does. The docs already say CODAP "must apply the partner config once, with `partnerSettings.setSettings`, before it renders", and list "Loading a partner config" under "Not built yet".

Each partner config is a token-service `s3Folder` resource of the tool `codap-partner-config`, created and edited on the authoring page and read publicly by CODAP by its id. Each environment has its own storage, because the production token service can write only to production storage: production at `https://cc-project-resources.s3.amazonaws.com/codap-partner-config/<id>/`, staging at `https://token-service-files.s3.amazonaws.com/codap-partner-config/<id>/`. Its `config.json` is `{ "version": 1, "settings": { ... } }` (Jira) saved with `Cache-Control: no-cache`, so that with a `no-cache` fetch a saved change shows on the next load.

CODAP holds rendering behind the existing splash screen while the config loads because the cloud-file-manager (CFM) fixes its providers and their labels at init, so hide settings and the documents label cannot apply late.

Later stories consume this one: CODAP-1762 (branding) needs the applied config id for the logo URL; CODAP-1763 (documents and hiding) reads the settings at CFM setup; CODAP-1764 (mock page) and CODAP-1760 (authoring page) import the environment module and, for the authoring page, the manifest format.

## Requirements

Requirement ids are shared with the other partner stories' specs: R-1759-n for this story's own and R-X-n for those shared across the stories, each stated in full here. A removed number isn't reused (R-1759-13 was removed); R-1759-14 and R-1759-15 are new in this spec.

### Loading and applying

- **R-1759-1.** Opening CODAP with `?partner=<config id>` loads that config before CODAP starts, waiting behind the loading screen for up to 5 seconds, measured from the start of the request. If the config loads in time and is accepted (R-1759-3), all its valid values apply; if it is missing (any non-success status, including the 403 the production location returns for a missing file and the 404 staging returns), unreachable, not JSON, of the wrong version or later than 5 seconds, none of it applies and CODAP opens as regular CODAP. A config that arrives after 5 seconds is ignored. *Verify:* automated tests read the settings CODAP applied: the test config's values for a test-config response; none for a 404, a 403, a network error, malformed JSON and a response delayed past the timeout; CODAP starts within 5 seconds in every case.
- **R-1759-2.** A saved change to a config shows up on the next reload of CODAP: the request asks the browser not to reuse a cached copy without revalidating. *Verify:* a unit test that the request is made with `cache: "no-cache"`; by hand on the branch build, re-upload the test config's `config.json` with `Cache-Control: no-cache` and a changed value, reload, check in the network panel that it came from the server with the new content, then restore the original `config.json`, also with `Cache-Control: no-cache`.
- **R-1759-3.** A config is accepted only if it is a JSON object whose `version` is exactly the number 1 and whose `settings` is a JSON object. Anything else (`version` 0, 2, -1, `"1"`, `1.5` or missing; `settings` missing, an array, a string or `null`; a config with `flags` in place of `settings`; the whole file an array or `null`) means the whole config is ignored, as if missing. *Verify:* unit tests for each.
- **R-1759-4.** The `settings` of an accepted config are applied through `partnerSettings.setSettings`, which checks them as CODAP-1758 states (including its rules that text holds no `<` or `>` and links carry no user name or password), so an invalid value is dropped on its own and the valid ones apply (R-X-20). *Verify:* a config with one invalid and one valid value applies the valid one.
- **R-1759-12.** A name in `settings` that isn't a partner setting of this build (an unknown name, a retired name, or a feature flag's name) is ignored and the config's other values still apply; a config can't turn on a feature flag. *Verify:* a unit test with a config holding a feature flag's name, an unknown name and a valid partner setting.
- **R-X-3 (link-level part).** `?partner=` and `?features=` work together: pilot feature flags named in `features` still apply on a partner link. *Verify:* a test with both parameters shows a feature flag from `features` and a partner setting from the config both in effect.
- **R-X-4.** The config is fetched once, at startup; nothing refetches it during the session. *Verify:* a test that one fetch is made.

### Which links load a config

- **R-1759-6.** A `partner` value that isn't a single well-formed id is ignored: the parameter given more than once (even with the same value twice), given with no value (`?partner`) or an empty value (`?partner=`), or a value that isn't exactly 20 ASCII letters and digits (too short, too long, punctuation, a slash, a leading space). CODAP then opens as regular CODAP with no wait, makes no config request and logs no config id. *Verify:* unit tests for each case.
- **R-1759-10 / R-X-28 (link-level part).** Links without `?partner=` behave exactly as today: no config request, no wait, the same log messages. *Verify:* the existing suites pass; a unit test that without the parameter no request is made and no load is returned for rendering to wait on; on the branch build, CODAP renders with no wait and the network panel shows no `config.json` request.

### Environments and locations

- **R-1759-9 / R-X-8.** One shared module decides the environment, production or staging, from a host and path, by this rule, and is ready for the authoring page and mock page to import:

  | Host | Path | Environment |
  | --- | --- | --- |
  | `codap.concord.org` | `/app/`, `/app/version/<tag>/` | production |
  | `codap.concord.org` | `/app/partner-config/`, `/app/partner-lms-demo/` | production |
  | `codap.concord.org` | everything else, including `/app/staging`, `/app/index-staging.html`, beta, `/app/partner-config-staging/`, `/app/partner-lms-demo-staging/`, `/app/branch/<name>/` | staging |
  | any other host, including `codap3.concord.org` and `localhost` | every path | staging |

  Each production row matches only that folder and that folder's `index.html`; any other file, even inside a production folder (for example `/app/version/<tag>/partner-config.html`), is staging. `<tag>` is exactly one path segment. The host comparison ignores case; the path comparison doesn't. There is no URL override. *Verify:* a unit test for each row and each named example, including `localhost` `/`, `codap3.concord.org/`, `/app/index.html`, `/app/version/<tag>/index.html`, `/app/partner-config/index.html`, `/app/version/<tag>/partner-config.html`, `/app/branch/<name>/` and `/app/branch/main/partner-config.html`, plus near misses that must be staging: `/app`, `/app/version/`, `/app/version/a/b/`, `/app/partner-config` with no slash, and `notcodap.concord.org/app/`.
- **R-1759-5 / R-X-9 / R-X-17 / R-X-19.** The same module gives each environment's partner config location (production `https://cc-project-resources.s3.amazonaws.com/codap-partner-config/`, staging `https://token-service-files.s3.amazonaws.com/codap-partner-config/`), the config id check (exactly 20 ASCII letters and digits), the config file's address (`<location><id>/config.json`) and the logo's address (`<location><id>/<file>`), which it gives only for a file name that passes CODAP-1758's logo file-name rule (`isValidPartnerImageFile`), and otherwise gives none. CODAP reads only its own environment's location, chosen by the rule above from the page's own address, so production CODAP never loads a staging config and every other CODAP never loads a production one. *Verify:* unit tests: each environment gets its own location; an invalid id makes no request (R-1759-6's tests); no logo address is given for `.`, `..`, `../x.png`, `a/b.png`, `%2e%2e` or `logo.svg`; `logo-1.png` gives `<location><id>/logo-1.png`. An id that hasn't passed the check can't be passed to the address builders at all: it is a compile error.
- **R-1759-14 (new).** The same module holds the config check of R-1759-3 (version and shape), so the mock page shows a config's logo only when CODAP would accept that config. It imports nothing from CODAP beyond CODAP-1758's value checks (`partner-setting-values.ts`), the manifest module that holds the accepted config versions, and the partner settings registry they import, which itself imports nothing, so the authoring page and mock page can import it without pulling in CODAP's app code. *Verify:* a reviewer check of the module's imports.

### Manifest

- **R-1759-7 / R-X-15.** Every CODAP build (production, branch and the local dev server) publishes `partner-settings.json` next to its `index.html`, in exactly this format: `{ "manifestVersion": 1, "configVersions": [1], "settings": { "<name>": "<type>", ... } }`, listing every partner setting in the registry with its registry `type`. `configVersions` lists the config versions this build accepts and is the same value the loader checks against (R-1759-3), not a second copy. The manifest is generated from the registry, so adding, renaming or retyping a partner setting changes it with no other edit. *Verify:* a unit test that the manifest built from the registry equals the expected object for all ten settings and that `configVersions` equals the loader's accepted versions; on the branch build, `https://codap.concord.org/app/branch/<branch>/partner-settings.json` is served in exactly that form.

### Logging

- **R-1759-8 / R-X-31.** When a config was applied, every CODAP log message sent to Concord's log server carries its config id in one top-level field of its own, `partnerConfigId`, which the log ingester stores under `extras`. The event's own arguments (`parameters` and `event_value`) are unchanged, so what CFM forwards to a host page such as Activity Player (`cfm.client.log(event, parameters)`) is unchanged. With no config applied, log messages are unchanged (the field is absent, not empty). *Verify:* a unit test of a log message with and without an applied config; on the branch build with `?partner=QrXXPTPCttyaWzII6app`, the outgoing log requests in the network panel carry the id.
- **R-1759-15 (new).** CODAP exposes the applied config's id (or none) to the rest of the app, so logging and CODAP-1762's logo address read it from one place. It is set only when a config is accepted, at the same moment its settings are applied, and `setSettings` on its own (which tests use to set and clear settings) leaves no id. *Verify:* covered by the R-1759-1 and R-1759-8 tests: an accepted config sets it, every rejected case leaves it unset; and a test that `setSettings` after an applied config clears it.

### Checking and documentation

- **R-1759-11.** The story is checked against the hand-made staging test config `QrXXPTPCttyaWzII6app` on the branch build (staging location): `?partner=QrXXPTPCttyaWzII6app` fetches its `config.json`, all ten settings apply, and outgoing log requests carry the id. The markup copy `iKPvX8SvXTlMFsdSBrWn` is for the later stories' checks that CODAP drops text holding markup and nothing runs. *Verify:* by hand on the branch build, in the browser's network panel.
- **R-1758-8 (extended).** `v3/docs/partner-settings.md` gains a section on partner configs: the `?partner=` link, the environment rule and locations, the config format and version check, the 5-second hold and its all-or-nothing outcome, the manifest, and the logged id; "Loading a partner config" leaves "Not built yet". *Verify:* review of the docs in the pull request.

## Technical Notes

- **Entry point.** `v3/src/index.tsx` imports `./models/feature-flags/start-feature-flag-load` for its side effect (the server config fetch) and then calls `root.render`. The partner fetch starts the same way, at module load, and `root.render` waits on it. The splash (`#splash-screen` in `v3/src/index.html`) stays up until the app hides it: `app.tsx` calls `hideSplashScreen()` (`v3/src/lib/cfm/splash-screen.ts`) when `uiState.hideSplashScreen` turns true after the document loads, and its busy-indicator reaction deliberately doesn't fire on mount. Nothing hides it on a timer, so holding `root.render` keeps it showing. With `hideSplashScreen` or `componentMode` the splash is hidden by an inline script in `index.html`, so the hold shows a blank page for up to 5 seconds (an accepted risk: partner links aren't expected to use those modes).
- **Existing timeout pattern.** `fetchFeatureFlagConfig` in `feature-flag-config.ts` uses an `AbortController` with a 5000 ms timeout (`kFeatureFlagFetchTimeout`) and fails open. The partner loader has the same shape but must also bound JSON parsing and treat the outcome as all or nothing.
- **URL parameter.** `v3/src/utilities/url-params.ts` parses with `query-string`. Checked: `?partner=X` gives `"X"`; `?partner` gives `null`; `?partner=` gives `""`; a repeated parameter gives an array, even for two identical values; `%51` decodes to `Q`; `+` decodes to a space; `%2F` decodes to `/`. Only a string that passes the id check is used. `partner` gets a documented entry in the `UrlParams` interface like `features`.
- **Locations checked (2026-11-25).** Both staging test configs return 200 with `Cache-Control: no-cache`, `Content-Type: application/json` and `Access-Control-Allow-Origin: *`; their `logo-1.png` files return `Cache-Control: public, max-age=31536000, immutable`. A missing staging config returns 404 (the bucket is listable); a missing production config returns 403 with `Access-Control-Allow-Origin: *` (no public listing), so CODAP must treat any non-success status as missing.
- **Test configs.** Both hand-made configs hold their values under `settings` (re-uploaded 2026-11-25; checked with curl the same day, both `version` 1). On the dev server with the plan built, `?partner=QrXXPTPCttyaWzII6app` set the config id and applied all ten settings. Re-uploading a staging config needs write access to the staging location's bucket. Under CODAP-1758's rule that text holds no `<` or `>`, the markup copy `iKPvX8SvXTlMFsdSBrWn` applies only its terms link and four hide settings: its name, labels, logo alt text and every document name start with markup, so those values are dropped rather than shown as text.
- **Logging.** `createLogMessage` in `v3/src/lib/logger.ts` builds the `LogMessage`; the log ingester (`concord-consortium/log-ingester` `canonicalize.js`) copies `session`, `username`, `application`, `activity`, `event`, `event_value`, `run_remote_endpoint`, `time` and `parameters` to columns and puts every other top-level key into `extras`. (The comment in `LogMessage` that says the rest, including `parameters`, go into `extras` is inaccurate: `parameters` has its own column.) Log listeners receive the whole `LogMessage`, but the CFM listener in `use-cloud-file-manager.ts` forwards only `event` and `parameters`, and the plugin log monitor only `event`, so a new top-level field doesn't reach a host page or plugin. Logs are sent only from `*.concord.org` hosts (`Logger.isLoggingEnabled`), so the network-panel check runs on the branch build, not localhost. A branch build at `codap.concord.org/app/branch/<name>/` sends to the production log server: `isProductionLogHost` reads only the first path segment, `app` (the same flaw the next note names), so the check's log messages land in production logs.
- **Don't reuse existing host rules.** `rollbar-settings.js` treats `codap3.concord.org` like `codap.concord.org`, and gives `/version/<tag>/` no environment; `isProductionLogHost` in `logger.ts` reads only the first path segment (so `/app/branch/...` reads as production). The new module has its own rule and tests.
- **Deploy layout.** Builds deploy to `models-resources/codap3/<DEPLOY_PATH>` (`branch/<name>/` or `version/<tag>/`, `.github/workflows/v3.yml`). The production and staging release workflows copy only `index-top.html` to the top level, so `partner-settings.json` exists in each build folder and not beside the top-level copies, which is what R-X-15 asks; no workflow change is needed.
- **Manifest generation.** `kPartnerSettingNames` and `kPartnerSettings[name].type` (`partner-settings-registry.ts`, which has no imports) are the source. Webpack's config is plain JavaScript but already loads `typescript`; checked by running it, transpiling the registry and a manifest module with `ts.transpileModule` and evaluating them in Node gives the exact manifest, so the build reads the registry directly with no generated file to keep in sync.
- **Consumers.** CODAP-1760 checks the manifest format exactly and warns when a pinned build lacks a setting or the config's version; CODAP-1764's mock page reads its config from the embedded CODAP's location and imports the environment module from a separate webpack entry, which is why R-1759-14 keeps the module free of app imports.

## Out of Scope

- Any visible effect of a partner setting: branding (CODAP-1762), documents and hiding (CODAP-1763).
- The authoring page (CODAP-1760) and the mock LMS page (CODAP-1764), beyond providing the module and manifest they use.
- A URL override of the environment rule.
- Retrying a failed or late config fetch, or caching a config for offline use.
- Release workflow changes (none are needed for the manifest).
- Editing the hand-made test configs (Doug's setup, not code).
- Checking a config's owner (an accepted risk: anyone with a portal login in an environment can publish a config there; the safeguards stop script injection, not spoofed branding).
- Per-partner reporting itself; only the id is logged.

## Open Questions

### RESOLVED: Judgment call: is a version-1 config whose `settings` isn't an object accepted?
**Context**: Jira says to ignore the config unless `version` is exactly 1 and to apply `settings` through validation, which would turn a non-object `settings` into "no settings" and still count the config as applied (logging its id).
**Options considered**:
- A) Accept it: no settings apply, but the id is logged.
- B) Treat it as broken: the whole config is ignored, as if missing.

**Decision**: B (confirmed by Doug, 2026-11-25, no Jira change). A `settings` that isn't an object is a malformed file, and Jira's own criterion says a broken config applies none of it and CODAP opens as regular CODAP; logging an id for it would report a partner session that shows nothing of the partner. A version-1 config with `"settings": {}` is still accepted (R-1759-3).

### RESOLVED: Judgment call: name of the log field
**Context**: Jira asks for one top-level `LogMessage` field; the name becomes the key researchers query in `extras`.
**Options considered**:
- A) `partner_config_id`, matching the snake_case of the neighboring top-level fields (`event_value`, `run_remote_endpoint`).
- B) `partnerConfigId`, matching CODAP's TypeScript naming.

**Decision**: B (Doug, 2026-11-25). The field is `partnerConfigId`.

### RESOLVED: Judgment call: where the 5 seconds start
**Context**: "Up to 5 seconds" could start at page load, at module load or at the fetch.
**Options considered**:
- A) From the start of the request, which is at module load, so the hold covers the fetch and parse.
- B) From page load.

**Decision**: A. The request starts at module load, and the existing feature-flag fetch measures its own 5 seconds the same way; bundle download time before that isn't something the loader controls.

### RESOLVED: Low confidence: the hand-made test configs used old names
**Context**: Both test configs carried `partnerStorageDemo`, renamed `partnerStorageDemoLabel` on 2026-11-25, and both still hold their values under `flags`, which CODAP-1758's redesign renamed `settings`.
**Options considered**:
- A) Update both `config.json` files by hand, keeping `Cache-Control: no-cache`.
- B) Leave them.

**Decision**: A (Doug, 2026-11-25). The setting key was renamed and re-uploaded the same day, and both were re-uploaded with `settings` in place of `flags`.

### RESOLVED: Low confidence: the 5-second hold when the bundle itself is slow
**Context**: Measuring from the request means total time to first render on a slow network is bundle download plus up to 5 seconds. A reviewer could read Jira's "up to 5 seconds" as wall-clock.
**Options considered**:
- A) Keep "5 seconds from the request".
- B) Measure from navigation start (`performance.timeOrigin`), so a slow bundle shortens the wait.

**Decision**: A. Jira's criterion is "waiting behind the loading screen for up to 5 seconds", which is the extra wait the config adds; regular CODAP already shows the loading screen during the bundle download. B would make a slow network more likely to drop a config that is on its way, the case where a partner most needs it, and the existing feature-flag fetch measures its timeout from the request too.

## Self-Review

Roles: Senior Engineer, Security Engineer, QA Engineer, Downstream Implementer (CODAP-1762, CODAP-1763, CODAP-1764, CODAP-1760).

### Security Engineer

#### RESOLVED: `encodeURIComponent` doesn't keep the logo inside the config's folder
Checked with Node's `URL`: `encodeURIComponent` leaves `.` alone, so a file name of `..` gives `<location><id>/..`, which resolves to `<location>` itself, outside the config's folder. Fixed in place: the module gives a logo address only for a file name that passes CODAP-1758's `isValidPartnerImageFile`, which rejects `.` and `..`, and the verify list names `.`, `..` and `logo.svg`. R-1759-14 allows the module to import CODAP-1758's checks, which import only the registry, which has no imports.

### Self-review round 1

Roles: Senior Engineer, Security Engineer, Test Writer, Commit Reviewer, Downstream Implementer (CODAP-1762, CODAP-1763, CODAP-1764, CODAP-1760), Spec Consistency. Each finding was checked against the code, the live test configs, or a throwaway build of the plan.

#### RESOLVED: the test configs already hold `settings`
Technical Notes said both hand-made configs still held their values under `flags`. Both were re-uploaded with `settings` on 2026-11-25, and curl of both `config.json` files returns `{ "version": 1, "settings": { ... } }`. Fixed in place in Technical Notes and the test-config decision; on the dev server with the plan built, the shared test config applied all ten settings and the markup copy applied only `partnerTermsUrl` and the four hide settings.

#### RESOLVED: branch builds log to the production log server
Technical Notes said branch builds send to the dev log server. `isProductionLogHost("codap.concord.org", "/app/branch/main/")` returns true (checked in a throwaway jest test), because it reads only the first path segment, `app`. Fixed in place: the R-1759-11 network-panel check sends its messages to production logs. Fixing `isProductionLogHost` is outside this story.

### Self-review round 2

Roles: Senior Engineer, Security Engineer, Test Writer, Commit Reviewer, Downstream Implementer (CODAP-1762, CODAP-1763, CODAP-1764, CODAP-1760), Spec Consistency, Operator. Checked against the code on `main`, the current Jira story, and the requirements the partner stories share.

#### RESOLVED: Background said this story is stacked on CODAP-1758's branch
CODAP-1758 is merged into `main` (its pull request is in `main`'s history) and this spec's commit sits directly on `origin/main`. Fixed in place. The rest of the spec's description of CODAP-1758 matches `main`: `setSettings(settings: unknown)`, `validatePartnerSettings`, `isValidPartnerImageFile`, the registry's `type`, the docs' "Not built yet" entry, and no call to `setSettings` or `getPartnerSetting` outside tests.

#### RESOLVED: R-1759-2's hand check left the shared test config edited
Only two hand checks edit the shared test config, R-1759-2 and CODAP-1762's check that a changed partner name shows after a reload, and each is to restore it afterward; R-1759-2's verify line re-uploaded a changed `config.json` and stopped there, which would leave CODAP-1762's and later checks running against the changed value. Fixed in place: the check restores the original `config.json` with `Cache-Control: no-cache`.

### Self-review round 4

Roles: Public Reader (an outside contributor reading the public repo), Traceability Auditor, Senior Engineer, Test Writer. Every acceptance criterion and implementation note in the current Jira story maps to a requirement and a step, and every requirement to a step and a test or a named hand check.

#### RESOLVED: labels and details an outside reader can't follow
The spec cited labels and details that only the unpublished partner planning notes explain: one cross-story requirement id whose text wasn't stated here, two accepted risks cited by id alone, a reference in round 2's item to another story's check by id, and an internal AWS account. Fixed in place: R-1759-10 is labeled as the link-level part of the shared requirement, the way R-X-3 is; the two risks are described in words; round 2's item names CODAP-1762's check by what it does; and the note says re-uploading needs write access to the staging bucket.

#### RESOLVED: R-1759-10 asked for a unit test of the render hold that the plan doesn't write
The verify line asked for "a unit test that ... rendering isn't held without the parameter". The plan's unit test is that `startPartnerConfigLoad` returns `undefined` and makes no request; `index.tsx`, which renders at once on `undefined`, has no unit test and is checked on a running build. Fixed in place: the verify line asks for the unit test the plan writes and adds the no-wait check to the hand check on the branch build.
