# Implementation Plan: Loading partner configs in CODAP

**Jira**: https://concord-consortium.atlassian.net/browse/CODAP-1759
**Requirements Spec**: [requirements.md](requirements.md)
**Status**: **In Development**

## Implementation Plan

Five commits on `main`, which now includes CODAP-1758, all in or beside `v3/src/models/partner-settings/`. No dependency or lockfile changes. The whole plan was built as throwaway code before it was written down, and rebuilt on `main` in self-review round 2: `npm run build:tsc` and the lint of the changed files (default and build configs) were clean, the partner-settings, feature-flag, logger, url-params and manifest-script suites passed (13 suites, 239 tests in the round 2 rebuild; the count depends on how the named cases are split into tests), the whole jest run passed (453 suites passed and 1 skipped; 5610 tests passed and 15 skipped), each guard listed under the tests was removed in turn and failed its test, and a dev server run and a production build behaved as described under "Checked by running the plan".

### Publish partner-settings.json from each build

**Summary**: The manifest's contents come from one TypeScript function over the partner settings registry, which also owns the accepted config versions the loader checks (R-1759-7). Webpack emits it next to `index.html` in every build, including the dev server and `DEPLOY_PATH` builds. Webpack's config is plain JavaScript, so a small script transpiles the two TypeScript files with `ts.transpileModule` (webpack already loads `typescript`) and evaluates them.

**Files affected**:
- `v3/src/models/partner-settings/partner-settings-manifest.ts`: new
- `v3/src/models/partner-settings/partner-settings-manifest.test.ts`: new
- `v3/scripts/partner-settings-manifest.js`: new
- `v3/scripts/partner-settings-manifest.test.js`: new
- `v3/webpack.config.js`: emit the asset

**Estimated diff size**: ~120 lines

```ts
// partner-settings-manifest.ts
import {
  kPartnerSettingNames, kPartnerSettings, PartnerSettingName, PartnerSettingType
} from "./partner-settings-registry"

/*
 * The partner config versions this build accepts. The loader checks a config's `version` against
 * it, and the manifest publishes it, so the authoring page can warn about a pinned CODAP version
 * that can't read a config.
 *
 * webpack.config.js evaluates this file at build time, so it may import only the registry.
 */
export const kPartnerConfigVersions: readonly number[] = [1]

export interface IPartnerSettingsManifest {
  manifestVersion: 1
  configVersions: readonly number[]
  settings: Record<PartnerSettingName, PartnerSettingType>
}

// The contents of partner-settings.json, published next to index.html in every build.
export function buildPartnerSettingsManifest(): IPartnerSettingsManifest {
  const settings = {} as Record<PartnerSettingName, PartnerSettingType>
  kPartnerSettingNames.forEach(name => { settings[name] = kPartnerSettings[name].type })
  return { manifestVersion: 1, configVersions: kPartnerConfigVersions, settings }
}
```

```js
// scripts/partner-settings-manifest.js
/*
 * Builds partner-settings.json from the partner settings registry at build time, by running
 * buildPartnerSettingsManifest() from src/models/partner-settings/partner-settings-manifest.ts.
 * webpack.config.js is plain JavaScript, so the TypeScript modules are transpiled and evaluated here;
 * they may import only each other (relative imports in the same folder), which is all this loader resolves.
 */
const fs = require("fs")
const path = require("path")
const vm = require("vm")
const ts = require("typescript")

const kPartnerSettingsDir = path.join(__dirname, "../src/models/partner-settings")

function loadTsModule(file, cache = {}) {
  if (cache[file]) return cache[file].exports
  const module = { exports: {} }
  cache[file] = module
  const source = fs.readFileSync(file, "utf8")
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 }
  })
  const localRequire = request => {
    if (!request.startsWith("./")) {
      const name = path.basename(file)
      throw new Error(`${name} imports "${request}"; partner settings modules may only import each other`)
    }
    return loadTsModule(path.join(path.dirname(file), `${request}.ts`), cache)
  }
  vm.runInNewContext(outputText, { module, exports: module.exports, require: localRequire })
  return module.exports
}

function partnerSettingsManifestJson() {
  const { buildPartnerSettingsManifest } =
    loadTsModule(path.join(kPartnerSettingsDir, "partner-settings-manifest.ts"))
  return JSON.stringify(buildPartnerSettingsManifest(), null, 2)
}

module.exports = { partnerSettingsManifestJson }
```

`webpack.config.js`: require it beside `oss-licenses`, and add to `webpackPlugins`, before the `RemoveOssLicensesJson` plugin:

```js
const { partnerSettingsManifestJson } = require('./scripts/partner-settings-manifest')
...
    // partner-settings.json lists the partner settings and config versions this build understands, for
    // the partner config authoring page; see docs/partner-settings.md
    {
      apply(compiler) {
        compiler.hooks.thisCompilation.tap('PartnerSettingsManifest', compilation => {
          compilation.hooks.processAssets.tap(
            { name: 'PartnerSettingsManifest', stage: webpack.Compilation.PROCESS_ASSETS_STAGE_ADDITIONAL },
            () => compilation.emitAsset('partner-settings.json',
              new webpack.sources.RawSource(partnerSettingsManifestJson()))
          )
        })
      }
    },
```

The asset is rebuilt on every compilation, so `npm start` picks up a registry edit on its next rebuild; the persistent cache stores modules, not this asset.

**Tests**:
- `partner-settings-manifest.test.ts`: `buildPartnerSettingsManifest()` equals the literal `{ manifestVersion: 1, configVersions: [1], settings: { hideGoogleDrive: "boolean", hideLocalFile: "boolean", hidePlugins: "boolean", hideShare: "boolean", partnerDocuments: "documents", partnerDocumentsLabel: "string", partnerLogo: "image", partnerName: "string", partnerStorageDemoLabel: "string", partnerTermsUrl: "url" } }`; and `configVersions` is `kPartnerConfigVersions` itself (`toBe`).
- `scripts/partner-settings-manifest.test.js`: `JSON.parse(partnerSettingsManifestJson())` equals `buildPartnerSettingsManifest()` imported from the TypeScript module, so the build's evaluation path and the app's module agree. Jest's `js-with-ts` preset already runs `scripts/*.test.js` (as for `oss-licenses.test.js`).

`scripts/` is outside `npm run lint`'s globs, as `oss-licenses.js` already is.

---

### Shared partner environment module

**Summary**: One module that decides production or staging from a host and path, gives each environment's partner config location, checks a config id, builds the config and logo addresses, and decides whether a config's version and shape are ones this build accepts (R-1759-3, R-1759-5, R-1759-9, R-1759-14). CODAP, the mock page (CODAP-1764) and the authoring page (CODAP-1760) import it, so the mock page can show a config's logo only when CODAP would accept that config. A checked id is a branded type, so the address builders can only be called with an id that passed the check.

**Files affected**:
- `v3/src/models/partner-settings/partner-environment.ts`: new
- `v3/src/models/partner-settings/partner-environment.test.ts`: new

**Estimated diff size**: ~190 lines

```ts
// partner-environment.ts
import { isValidPartnerImageFile } from "./partner-setting-values"
import { kPartnerConfigVersions } from "./partner-settings-manifest"

/*
 * Where partner configs live, which environment an address belongs to, and whether a config is one
 * this build accepts. Shared by CODAP, the partner config authoring page and the mock partner LMS
 * page, which are separate webpack entries, so this module must import nothing beyond
 * partner-setting-values.ts, partner-settings-manifest.ts and the registry they import.
 */

export type PartnerEnvironment = "production" | "staging"

export const kPartnerConfigLocations: Record<PartnerEnvironment, string> = {
  production: "https://cc-project-resources.s3.amazonaws.com/codap-partner-config/",
  staging: "https://token-service-files.s3.amazonaws.com/codap-partner-config/"
}

const kProductionHost = "codap.concord.org"

// each matches a production folder or that folder's index.html, and nothing else
const kProductionPaths = [
  /^\/app\/(index\.html)?$/,
  /^\/app\/version\/[^/]+\/(index\.html)?$/,
  /^\/app\/partner-config\/(index\.html)?$/,
  /^\/app\/partner-lms-demo\/(index\.html)?$/
]

/*
 * Production is codap.concord.org on a production path; every other address, including localhost,
 * branch builds and codap3.concord.org, is staging. There is deliberately no url override.
 */
export function getPartnerEnvironment(hostname: string, pathname: string): PartnerEnvironment {
  if (hostname.toLowerCase() !== kProductionHost) return "staging"
  return kProductionPaths.some(path => path.test(pathname)) ? "production" : "staging"
}

// a config id that has passed isValidPartnerConfigId(), the only way to make one
export type PartnerConfigId = string & { readonly __partnerConfigId: unique symbol }

// token-service resource ids are Firestore auto-ids
export function isValidPartnerConfigId(id: unknown): id is PartnerConfigId {
  return typeof id === "string" && /^[A-Za-z0-9]{20}$/.test(id)
}

export function partnerConfigUrl(environment: PartnerEnvironment, id: PartnerConfigId) {
  return `${kPartnerConfigLocations[environment]}${id}/config.json`
}

/*
 * The file name is checked rather than only encoded: encodeURIComponent leaves "." alone, and a
 * name of ".." would resolve to the folder above the config's.
 */
export function partnerLogoUrl(environment: PartnerEnvironment, id: PartnerConfigId, file: string) {
  if (!isValidPartnerImageFile(file)) return undefined
  return `${kPartnerConfigLocations[environment]}${id}/${encodeURIComponent(file)}`
}

export interface IPartnerConfig {
  settings: Record<string, unknown>
}

function isObject(value: unknown): value is Record<string, unknown> {
  return value != null && typeof value === "object" && !Array.isArray(value)
}

/*
 * A config is accepted only whole: an object with a `version` this build accepts and a `settings`
 * object. The settings themselves are validated when they are applied.
 */
export function parsePartnerConfig(data: unknown): IPartnerConfig | undefined {
  if (!isObject(data) || !isObject(data.settings)) return undefined
  if (typeof data.version !== "number" || !kPartnerConfigVersions.includes(data.version)) return undefined
  return { settings: data.settings }
}
```

**Tests** (`partner-environment.test.ts`, `const kId = "QrXXPTPCttyaWzII6app" as PartnerConfigId`):
- `getPartnerEnvironment`, `it.each` production: `codap.concord.org` with `/app/`, `/app/index.html`, `/app/version/3.0.0-pre.2850/`, `/app/version/3.0.0-pre.2850/index.html`, `/app/partner-config/`, `/app/partner-config/index.html`, `/app/partner-lms-demo/`, `/app/partner-lms-demo/index.html`, and `CODAP.concord.org` `/app/`.
- `getPartnerEnvironment`, `it.each` staging: `codap.concord.org` with `/app/staging`, `/app/index-staging.html`, `/app/beta`, `/app/partner-config-staging/`, `/app/partner-lms-demo-staging/`, `/app/branch/some-branch/`, `/app/branch/main/partner-config.html`, `/app/branch/app/`, `/app/branch/x/app/version/1/` (each fails if a production path loses its `^`), `/app/version/3.0.0-pre.2850/partner-config.html`, `/app`, `/app/version/`, `/app/version/a/b/`, `/app/partner-config`, `/APP/`; `codap3.concord.org` `/` and `/app/`; `notcodap.concord.org` `/app/`; `localhost` `/`.
- `isValidPartnerConfigId` accepts `kId` and rejects 19 and 21 characters, a trailing `-`, a trailing `/`, a leading space, a non-ASCII letter, `""`, `null`, `undefined` and `[kId]`.
- `partnerConfigUrl` gives each environment's own `.../codap-partner-config/<id>/config.json`.
- `partnerLogoUrl` gives `<staging location><id>/logo-1.png`, and `undefined` for `.`, `..`, `../x.png`, `a/b.png`, `%2e%2e`, `logo.svg` and `""`.
- `parsePartnerConfig` accepts `{ version: 1, settings: {} }` and ignores `version` 0, 2, -1, `"1"`, 1.5 and missing; `settings` missing, `[]`, `"x"` and `null`; `{ version: 1, flags: {} }`; and `[]`, `null`, `"config"` as the whole file (R-1759-3).

Guards checked by mutation: dropping `isValidPartnerImageFile` fails 7 tests, dropping the host check fails 2, letting `<tag>` span segments (`.+` for `[^/]+`) fails 1, and dropping the `settings` object check or the version check in `parsePartnerConfig` fails 5 and 6 tests respectively (one `it.each` case per named value). An invalid id can't reach `partnerConfigUrl` or `partnerLogoUrl`: passing a plain `string` is a compile error.

---

### Load the `?partner=` config before CODAP renders

**Summary**: The loader (R-1759-1 to R-1759-4, R-1759-6, R-1759-10, R-1759-12, R-1759-15, R-X-3, R-X-4). It starts at module load like `start-feature-flag-load.ts`, and `index.tsx` holds `root.render` until it settles. Accepted configs go through a new `partnerSettings.applyConfig(id, settings)`, which applies the settings with `setSettings` (and so CODAP-1758's validation) and records the id in the same action. CODAP-1758's store holds no config id, so this story adds it there, beside the values it belongs to.

**Files affected**:
- `v3/src/models/partner-settings/partner-settings.ts`: `configId`, `applyConfig`; `setSettings` clears the id
- `v3/src/models/partner-settings/partner-settings.test.ts`: `applyConfig`
- `v3/src/models/partner-settings/partner-config.ts`: new
- `v3/src/models/partner-settings/partner-config.test.ts`: new
- `v3/src/models/partner-settings/start-partner-config-load.ts`: new
- `v3/src/index.tsx`: hold the render
- `v3/src/utilities/url-params.ts`: document `partner`

**Estimated diff size**: ~260 lines

`partner-settings.ts` (add `import { PartnerConfigId } from "./partner-environment"`; that module imports only the validators, the manifest module and the registry, none of which import `partner-settings.ts`, so there is no cycle):

```ts
  // the id of the partner config applied at startup, if any
  @observable.ref
  private _configId: PartnerConfigId | undefined = undefined

  get configId() {
    return this._configId
  }

  // Replaces every setting with the valid values in `settings`, with no config id; tests use it to set and clear.
  @action
  setSettings(settings: unknown) {
    this.values = validatePartnerSettings(settings)
    this._configId = undefined
  }

  // Applies an accepted partner config: its settings, validated, and its id, for logging and asset urls.
  @action
  applyConfig(id: PartnerConfigId, settings: unknown) {
    this.setSettings(settings)
    this._configId = id
  }
```

```ts
// partner-config.ts
import { urlParams } from "../../utilities/url-params"
import {
  getPartnerEnvironment, isValidPartnerConfigId, PartnerConfigId, partnerConfigUrl, parsePartnerConfig
} from "./partner-environment"
import { partnerSettings } from "./partner-settings"

// how long CODAP waits for a partner config before starting without it
export const kPartnerConfigTimeout = 5000

/*
 * Fetches the config and applies it, all or nothing. Never rejects, and settles at most `timeout` ms
 * after it is called: the abort ends the request and the reading of its body, so a config that would
 * arrive later is never applied. `no-cache` makes the browser revalidate, so a saved change shows on
 * the next load.
 */
export async function loadPartnerConfig(id: PartnerConfigId, url: string, timeout = kPartnerConfigTimeout) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeout)
  try {
    const response = await fetch(url, { cache: "no-cache", signal: controller.signal })
    if (!response.ok) return
    const config = parsePartnerConfig(await response.json())
    if (config) partnerSettings.applyConfig(id, config.settings)
  }
  catch {
    // missing, unreachable, malformed or late: CODAP starts without a partner config
  }
  finally {
    clearTimeout(timer)
  }
}

/*
 * Starts loading the config named by `?partner=`, reading from this page's own environment's location.
 * Returns undefined, with no request made, unless `partner` is a single well-formed id.
 */
export function startPartnerConfigLoad(
  partner = urlParams.partner, location: Pick<Location, "hostname" | "pathname"> = window.location
): Promise<void> | undefined {
  if (!isValidPartnerConfigId(partner)) return undefined
  const environment = getPartnerEnvironment(location.hostname, location.pathname)
  return loadPartnerConfig(partner, partnerConfigUrl(environment, partner))
}
```

```ts
// start-partner-config-load.ts
import { startPartnerConfigLoad } from "./partner-config"

/*
 * Imported for its side effect from the application entry point, which holds rendering until the
 * promise settles: the cloud-file-manager fixes its providers and labels when it starts, so partner
 * settings can't apply late. Undefined when the url names no partner config, so nothing waits.
 */
export const partnerConfigLoad = startPartnerConfigLoad()
```

`index.tsx`:

```tsx
import "./models/feature-flags/start-feature-flag-load"
// starts the `?partner=` config fetch at module load; rendering waits for it below
import { partnerConfigLoad } from "./models/partner-settings/start-partner-config-load"
...
const root = createRoot(container!)
const renderApp = () => root.render(
  <ChakraProvider theme={theme}>
    <App />
  </ChakraProvider>
)
// a partner config must be applied before the app renders; the splash screen shows meanwhile
if (partnerConfigLoad) {
  partnerConfigLoad.then(renderApp)
} else {
  renderApp()
}
```

Without `?partner=` (or with one that fails the id check) `partnerConfigLoad` is `undefined` and `renderApp()` runs synchronously, exactly where `root.render` runs today (R-1759-10). `loadPartnerConfig` never rejects, so `.then` alone always renders.

`url-params.ts`, in `UrlParams` after `features`:

```ts
  /*
   * Loads a partner config before CODAP starts and applies its partner settings; see docs/partner-settings.md.
   * Ignored unless it is a single config id of exactly 20 ASCII letters and digits; query-string parses
   * a repeated parameter as an array, which is ignored.
   * value: partner config id
   */
  partner?: string | (string | null)[] | null
```

**Tests** (`partner-config.test.ts`). A `respondWith(body, { ok, delay })` helper installs a `global.fetch` mock whose promise resolves after `delay` and rejects with an `AbortError` when the request's signal aborts, which is how a real `fetch` behaves; `json()` throws when `body` is an `Error`. Each `afterEach` restores `global.fetch`, calls `setUrlParams("")` where it set params, and `partnerSettings.setSettings({})`, which also clears the id.
- `loadPartnerConfig` (fake timers): a config with `partnerName: "Example"`, `hideShare: "yes"`, `hidePlugins: true`, the feature flag name `combineDateTime: true` and `notASetting: 1` makes one fetch, to the given url, with `cache: "no-cache"`; applies `partnerName` and `hidePlugins`, drops `hideShare`, leaves the feature flag `combineDateTime` off, and sets `partnerSettings.configId` (R-1759-2, R-1759-4, R-1759-12, R-X-4).
- `loadPartnerConfig` applies nothing and sets no id for a 404, a 403 whose body is a valid config (so only the status check rejects it), malformed JSON, version 2, the old `flags` key and a network error (R-1759-1, R-1759-3).
- `loadPartnerConfig` with a response delayed past the timeout: not settled at 4999 ms, settled at 5000 ms, and nothing applied after all timers run (R-1759-1).
- `startPartnerConfigLoad` returns `undefined` and makes no request for `partner` absent, `""`, `null`, `[kId, kId]`, 19 and 21 characters, a trailing `-`, a trailing `/` and a leading space (R-1759-6).
- `startPartnerConfigLoad` reads the production location for `codap.concord.org` `/app/` and the staging location for `/app/branch/main/` (R-1759-5).
- With `setUrlParams("?partner=<id>&features=combineDateTime")`, a config setting `hidePlugins` leaves both `isFeatureEnabled("combineDateTime")` and `getPartnerSetting("hidePlugins")` true (R-X-3).

`partner-settings.test.ts`: on a new `PartnerSettings`, `applyConfig(id, { hidePlugins: true, hideShare: "yes" })` sets `configId` and applies only `hidePlugins`; a following `setSettings({})` clears both (R-1759-15).

Guards checked by mutation: removing the `ok` check, `cache: "no-cache"` or the abort each fails at least one test, and so does leaving the id in place in `setSettings`. `index.tsx` has no unit test; the hold and the no-wait path were checked on the dev server.

---

### Record the partner config id in log messages

**Summary**: One top-level `LogMessage` field, `partnerConfigId`, present only when a config was applied (R-1759-8). The log ingester puts it in `extras`; the event's `parameters` and `event_value`, which the CFM listener forwards to a host page, are untouched.

**Files affected**:
- `v3/src/lib/logger.ts`: the field and its comment
- `v3/src/lib/logger.test.ts`: two tests

**Estimated diff size**: ~50 lines

```ts
import { partnerSettings } from "../models/partner-settings/partner-settings"
...
export interface LogMessage {
  // these top-level properties are treated specially by the log-ingester:
  // https://github.com/concord-consortium/log-ingester/blob/a8b16fdb02f4cef1f06965a55c5ec6c1f5d3ae1b/canonicalize.js#L3
  application: string
  ...
  time: number
  // the event's own arguments, which the log-ingester keeps in a column of their own
  parameters?: Record<string, unknown>

  // the log-ingester packages the remaining properties into `extras`

  // the id of the partner config applied at startup; absent when none was
  partnerConfigId?: string
}
...
  // in createLogMessage, after run_remote_endpoint
    const partnerConfigId = partnerSettings.configId
    if (partnerConfigId) {
      logMessage.partnerConfigId = partnerConfigId
    }
```

Messages queued before the logger starts are built in `createLogMessage` when they are sent, so they carry the id too; the config is applied before the app renders, so before any message is built.

**Tests** (`logger.test.ts`, new `describe("partnerConfigId")`, `afterEach` calls `partnerSettings.setSettings({})`):
- After `partnerSettings.applyConfig(kId, { partnerName: "Example" })`, `Logger.log("testEvent", { a: 1 })` gives a message with `partnerConfigId` equal to the id, `parameters` `{ a: 1 }` and `event_value` `JSON.stringify({ a: 1 })`.
- With no config applied, `"partnerConfigId" in logMessage` is false.

Guard checked by mutation: not setting the field fails the first test.

---

### Document partner configs

**Summary**: `v3/docs/partner-settings.md` gains a "Partner configs" section (R-1758-8 extended), and the sections this story makes stale are updated, there and in the two docs that list what each build writes and what a log message carries.

**Files affected**:
- `v3/docs/partner-settings.md`
- `v3/doc/deploy.md`: the per-build files
- `v3/docs/logging-architecture.md`: the logger's key features

**Estimated diff size**: ~55 lines

Content of the new section, in prose and one table:
- `?partner=<config id>` loads `config.json` from `<location><id>/` before CODAP renders. The id is exactly 20 ASCII letters and digits; anything else, an empty value or a repeated parameter is ignored with no request.
- The environment rule, as the table in requirements R-1759-9, the two locations and the config check; `partner-environment.ts` is the one place they live, shared with the authoring and mock pages, and imports nothing beyond `partner-setting-values.ts`, `partner-settings-manifest.ts` and the registry.
- A config is `{ "version": 1, "settings": { ... } }`, accepted only when `version` is in `kPartnerConfigVersions` and `settings` is an object; its settings then go through the validation above.
- CODAP waits up to 5 seconds (`kPartnerConfigTimeout`) behind the splash screen, from the start of the request; a missing, broken, wrong-version or late config applies nothing. With `hideSplashScreen` or `componentMode` the wait shows a blank page.
- The request uses `cache: "no-cache"`, so a saved change shows on the next load.
- `partner-settings.json` is built from the registry (`partner-settings-manifest.ts`) next to `index.html` in every build, and its format.
- The applied id is `partnerSettings.configId`, set by `applyConfig`, and goes into every log message as `partnerConfigId`, which the log ingester stores under `extras`.

Updates elsewhere in the file: "Reading a setting" says CODAP applies the config with `partnerSettings.applyConfig`, which calls `setSettings`, and that `setSettings` alone leaves no config id; "Adding a setting" adds the manifest test's expected object to what to update; and "Loading a partner config" leaves "Not built yet".

`doc/deploy.md`: the paragraph that says each build also writes `oss-libraries.json` and `THIRD-PARTY-NOTICES.md` next to `index.html` names `partner-settings.json` too, and that it stays in the version folder when a release promotes `index-top.html`; see `docs/partner-settings.md`.

`docs/logging-architecture.md`, under "Key features" beside `run_remote_endpoint`: a `partnerConfigId` entry, set from `partnerSettings.configId` when a partner config was applied and absent otherwise; see `docs/partner-settings.md`.

## Checked by running the plan

- **Dev server** (`npm start`, localhost, staging location; run in round 1, before CODAP-1758 merged, and not rerun on `main`), with a throwaway hook exposing `partnerSettings`:
  - `?partner=QrXXPTPCttyaWzII6app` against the live test config (re-uploaded with `settings`): one request, to the staging location, with a 200; config id set and all ten settings applied.
  - The markup copy `iKPvX8SvXTlMFsdSBrWn`, live: config id set, and only `partnerTermsUrl` and the four hide settings applied; every value carrying `<img ...>` was dropped by CODAP-1758's text rule.
  - `GET /partner-settings.json`: 200, the exact manifest above; `GET /partner-flags.json`: 404.
- **Production build** (`webpack --mode production` with `DEPLOY_PATH=branch/x/`, as CI builds a branch): compiled without errors (rerun on `main` in round 2), and the output folder holds `partner-settings.json` beside `index.html`, `index-top.html` and `oss-libraries.json`, with `configVersions` `[1]` and ten settings.

## Open Questions

### RESOLVED: Judgment call: how the build reads the registry
**Context**: `webpack.config.js` is JavaScript and the registry is TypeScript.
**Options considered**:
- A) Transpile and evaluate the two TypeScript modules at build time (`scripts/partner-settings-manifest.js`).
- B) Commit a generated `partner-settings.json` under `src/public/` and add a test that it matches the registry.
- C) Move the settings table to a JSON file both sides read.

**Decision**: A. One source of truth with nothing to regenerate; B adds a file that has to be regenerated by hand on every settings change, and C rewrites CODAP-1758's registry, whose `as const satisfies` typing the type-level setting names depend on. The cost of A is a 40-line loader whose test checks it against the app's own module.

### RESOLVED: Judgment call: a literal expected manifest in the test
**Context**: CODAP-1758's registry test already freezes the setting names and types, so the manifest test's literal object is a second list to edit when a setting is added.
**Options considered**:
- A) A literal expected object.
- B) Derive the expected settings from the registry in the test.

**Decision**: A. The manifest is a published contract that CODAP-1760 checks exactly; a derived expectation would repeat the function under test and couldn't fail. The docs' "Adding a setting" names the extra edit.

### RESOLVED: Judgment call: where the applied config id lives
**Context**: Logging and CODAP-1762's logo address need the id (R-1759-15). CODAP-1758's `PartnerSettings` holds only values.
**Options considered**:
- A) On `partnerSettings`, set with the settings in one `applyConfig` action that calls `setSettings`.
- B) A module variable in `partner-config.ts`, set beside a plain `setSettings` call.

**Decision**: A. The id and the settings change together or not at all, which one MobX action guarantees; tests already reset the store with `setSettings({})`, which now clears the id too, so no second reset is needed. Applying through `setSettings` keeps CODAP-1758's validation as the only path.

## Self-Review

Roles: Commit Reviewer, Test Writer, Senior Engineer, Security Engineer, Spec Consistency.

### Spec Consistency

#### RESOLVED: requirements expected a runtime check that the type makes impossible
R-1759-5's verify line asked for a test that an invalid id gets no logo address. The plan makes a checked id a branded type (`PartnerConfigId`), so an unchecked id can't be passed to `partnerLogoUrl` or `partnerConfigUrl` at all, and the prototype's runtime id checks in both were removed after a mutation showed the one in `startPartnerConfigLoad` duplicated them. Fixed in requirements.md: the verify line cites R-1759-6's no-request tests and the compile error.

### Test Writer

#### RESOLVED: a mutation result the plan stated but never ran
The environment step once claimed results for mutations that hadn't been run. Every mutation the plan now names was run on the rebuilt prototype.

### Self-review round 1

Roles: Senior Engineer, Security Engineer, Test Writer, Commit Reviewer, Downstream Implementer (CODAP-1762, CODAP-1763, CODAP-1764, CODAP-1760), Spec Consistency. The plan was rebuilt from this file as throwaway code: `build:tsc` clean, lint clean, every guard named under "Guards checked by mutation" removed in turn and failing its test, the whole jest run green, and the dev server serving the manifest and applying the live test configs.

#### RESOLVED: a test count that couldn't be reproduced
The plan's opening said the named suites came to 47 suites and 618 tests. `jest --listTests` finds only 13 suites matching partner-settings, feature-flag, logger, url-params and the manifest script, so the number can't describe them. Fixed in place with the rebuild's measured counts (13 suites, 231 tests; the whole run 445 suites, 5473 tests, 15 skipped).

#### RESOLVED: the dev-server checks described the test configs before their re-upload
"Checked by running the plan" said the live test config still held `flags`. Both now hold `settings` (re-uploaded 2026-11-25, confirmed with curl). Fixed in place with a re-run on the rebuilt plan: the shared test config applied all ten settings with its id; the markup copy applied only `partnerTermsUrl` and the four hide settings.

#### RESOLVED: the version and shape check wasn't importable without app code
CODAP-1764's mock page shows the logo only when CODAP would accept the config (its requirement that a version-2 config shows no logo), so it needs `parsePartnerConfig`'s rule. That function lives in `partner-config.ts`, which imports `url-params.ts` (`query-string`) and `partner-settings.ts` (MobX), so the mock page's separate entry either pulls those in or restates the rule, a second copy that can drift. R-1759-14 keeps only `partner-environment.ts` free of app imports. This changes which module other stories import from, so it is left for Doug.
**Options considered**:
- A) Move `parsePartnerConfig` (and its `isObject`) to `partner-settings-manifest.ts`, beside `kPartnerConfigVersions`, which imports only the registry; `partner-config.ts` imports it from there.
- B) Move it to `partner-environment.ts`, so the mock page has one shared module to import.
- C) Leave it; CODAP-1764 imports `partner-config.ts` and accepts MobX and `query-string` in its bundle (importing it starts no request; only `start-partner-config-load.ts` does).

**Decision**: B (Doug, 2026-11-25). `parsePartnerConfig` lives in `partner-environment.ts`, which imports `kPartnerConfigVersions` from `partner-settings-manifest.ts` (registry only), so the mock page gets the environment rule, the addresses and the config check from one module with no app code. The manifest step now comes before the environment step, so each step compiles on its own.

### Self-review round 2

Roles: Senior Engineer, Security Engineer, Test Writer, Commit Reviewer, Downstream Implementer (CODAP-1762, CODAP-1763, CODAP-1764, CODAP-1760), Spec Consistency, Operator. The plan was rebuilt on `main` from this file as throwaway code and removed afterward.

#### RESOLVED: the plan still said it sat on CODAP-1758's branch
The opening said "Five commits on CODAP-1758's branch". CODAP-1758 is merged and this spec's only commit sits directly on `origin/main`. Fixed in place, and the dev-server bullet now says it ran in round 1, before the merge.

#### RESOLVED: numbers measured on the old base
The opening's whole-run count (445 suites, 5473 tests) and the production build's 212 seconds came from the pre-merge base. Rebuilt on `main`: the named suites gave 13 suites and 239 tests, the whole jest run 453 suites passed and 1 skipped with 5610 tests passed and 15 skipped, and `webpack --mode production` with `DEPLOY_PATH=branch/x/` compiled without errors and emitted `partner-settings.json` (manifest version 1, `configVersions` `[1]`, ten settings) beside `index.html`, `index-top.html` and `oss-libraries.json`. Fixed in place; the build time is dropped, since it depends on the webpack cache.

#### RESOLVED: the version-check mutation count was wrong
The environment step said dropping the version check in `parsePartnerConfig` fails 4 tests. The plan names six rejected versions (0, 2, -1, `"1"`, 1.5 and missing), each with a `settings` object, so without the check all six are accepted: with one `it.each` case per value, the mutation fails 6. Fixed in place. The other named mutations reproduced as stated: the logo file check 7, the host check 2, `.+` for `[^/]+` 1, the `settings` check 5; in the loader, the `ok` check 2, `no-cache` 1, the abort 1, keeping the id in `setSettings` 8; in the logger, not setting the field 1 (and setting it unconditionally fails the no-config test).

### Self-review round 3

Roles: Commit Reviewer, Senior Engineer, Test Writer, Docs Reviewer, Spec Consistency, WCAG Accessibility Expert. Each step was rebuilt on `main` from this file on its own, in order, as throwaway code and removed afterward: after each of the four code steps `npm run build:tsc` was clean, the step's files passed `npx eslint` under the default and build configs, and the suites it touches passed; after the logger step the partner-settings, feature-flag, logger, url-params and manifest-script suites gave 13 suites and 239 tests, as in round 2. Every test named in the plan was written as stated and passed.

#### RESOLVED: a line in the manifest script ran past 120 characters
The `throw new Error(...)` line in `scripts/partner-settings-manifest.js` was 121 characters. `scripts/` is outside `npm run lint`'s globs, so nothing would flag it. Fixed in place by naming the file first; the rewritten loader still passes its test and still throws its own message for a non-relative import (checked by adding `import "mobx"` to the manifest module).

#### RESOLVED: the docs step missed two docs that describe what this story changes
`v3/doc/deploy.md` lists the files each build writes next to `index.html` (`oss-libraries.json`, `THIRD-PARTY-NOTICES.md`) and how promotion leaves them in the version folder; the manifest step adds a third. `v3/docs/logging-architecture.md` lists the logger's message fields under "Key features" (`run_remote_endpoint`, the `runKey` session); the logger step adds `partnerConfigId`. Fixed in place: the docs step updates both.


### Self-review round 4

Roles: Public Reader, Traceability Auditor, Senior Engineer, Test Writer. Every code block in this file was extracted as written and applied exactly as described (new files whole; the edits to `partner-settings.ts`, `index.tsx`, `url-params.ts`, `logger.ts` and `webpack.config.js` at the places named), as throwaway code removed afterward: `npm run build:tsc` was clean, the changed `src/` files passed `npx eslint` under the default and build configs, the manifest script printed the manifest the manifest test expects, and the tests the plan names could be written against it and passed. The loader was also run with Node's real `fetch` against a local server: an empty 200 body and a body that fails mid-read are caught and apply nothing, a body that stalls is ended by the abort at the timeout, and a redirect is followed (only the config location itself could send one). Two tabs with different `?partner=` values share nothing: the store, the id and the request belong to each page.

#### RESOLVED: references to the local working copy and an unpublished requirement id
The opening named a local checkout as where the plan was built, and round 1's item cited the mock page's requirement by an id that isn't in this spec or the repo. Fixed in place: the plan is described as built as throwaway code, and the requirement is named by what it says.
