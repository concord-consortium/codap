# Implementation Plan: Partner Config Authoring Page

**Jira**: https://concord-consortium.atlassian.net/browse/CODAP-1760
**Requirements Spec**: [requirements.md](requirements.md)
**Status**: **In Development**

## Implementation Plan

Eleven commits. The page lives in `v3/src/partner-config/`: plain React 18 function components with native form elements and its own SCSS (no Chakra, no MobX, no CODAP app modules), logic in plain TypeScript modules with unit tests, and the services behind a small class whose dependencies tests replace. It imports only `partner-environment.ts`, `partner-setting-values.ts`, `partner-settings-manifest.ts` and the registry from CODAP.

The code below is the prototype Doug reviewed in the browser on 2026-11-27 against a faked portal, token service and S3 (see Prototype Review), copied from the files themselves. With all of it applied, `npm run build:tsc`, `npm run lint` and `npm run lint:build` are clean, the partner-settings and mock-page suites pass (8 suites, 213 tests), and a dev-server walk through sign-in, `?config=`, Back, edit, save, create, duplicate, delete, Copy link with pinned versions and an access token refused mid-session raised no page errors. Tests are described, not written out; each step adds them.

Every step leaves `npm run build:tsc`, `npm run lint`, `npm run lint:build` and its own tests passing. Throughout, `npm install` replaces the yalc-linked cloud-file-manager; rerun `yalc link @concord-consortium/cloud-file-manager` afterward and never commit `.yalc/` or `yalc.lock` (both git-ignored).

The page, as built:

- **Header** (white, pinned): CODAP's own menu-bar logo (`assets/cfm/codap-logo.nosvgr.svg`, 28 px), the title "Partner Configurations", the environment badge (STAGING or PRODUCTION), and, once signed in, a "Config" dropdown of the author's configs and a "New config" button.
- **Signed out**: a "Sign in with the Learn Portal" button, and any sign-in error under it. No public-config notice (Doug's call; Jira's criterion was dropped).
- **Editor**: a toolbar row with the config id on the left and, on the right, Delete · Duplicate · Open in CODAP · (CODAP version, production only) · Copy link · "Unsaved changes" tag · Save. It sticks under the header while scrolling and gains a bottom border and shadow only while stuck. Below it: Name, Description, then the settings in four boxed sections with gray header strips (Branding, Documents, File storage, Hidden features).
- **Empty state**: "You don't have any partner configs yet." with a New config button; with configs but none picked, "Pick a config from the list above, or make a new one."

---

### Add the token service and S3 client as direct dependencies

**Summary**: R6. Both are already installed and bundled as cloud-file-manager dependencies; declaring them makes the page's imports explicit without changing a resolved version. Its own commit, no code.

**Files affected**:
- `v3/package.json`, `v3/package-lock.json`: the two lines each, nothing else.

**Estimated diff size**: 4 lines

```diff
diff --git a/v3/package-lock.json b/v3/package-lock.json
--- a/v3/package-lock.json
+++ b/v3/package-lock.json
@@ -10,6 +10,7 @@
       "hasInstallScript": true,
       "license": "MIT",
       "dependencies": {
+        "@aws-sdk/client-s3": "^3.1037.0",
         "@chakra-ui/icons": "^2.2.4",
         "@chakra-ui/react": "~2.8.2",
         "@codemirror/autocomplete": "^6.20.4",
@@ -21,6 +22,7 @@
         "@concord-consortium/log-monitor": "^1.0.0",
         "@concord-consortium/mobx-state-tree": "^6.0.0-cc.1",
         "@concord-consortium/slate-editor": "^0.13.0",
+        "@concord-consortium/token-service": "^2.1.0",
         "@dnd-kit/core": "^6.3.1",
         "@dnd-kit/modifiers": "^9.0.0",
         "@floating-ui/react": "^0.27.20",
diff --git a/v3/package.json b/v3/package.json
--- a/v3/package.json
+++ b/v3/package.json
@@ -204,6 +204,7 @@
     "xhr-mock": "^2.5.1"
   },
   "dependencies": {
+    "@aws-sdk/client-s3": "^3.1037.0",
     "@chakra-ui/icons": "^2.2.4",
     "@chakra-ui/react": "~2.8.2",
     "@codemirror/autocomplete": "^6.20.4",
@@ -215,6 +216,7 @@
     "@concord-consortium/log-monitor": "^1.0.0",
     "@concord-consortium/mobx-state-tree": "^6.0.0-cc.1",
     "@concord-consortium/slate-editor": "^0.13.0",
+    "@concord-consortium/token-service": "^2.1.0",
     "@dnd-kit/core": "^6.3.1",
     "@dnd-kit/modifiers": "^9.0.0",
     "@floating-ui/react": "^0.27.20",
```

Edit both files by hand, then run `npm ci` (and `yalc link` again) to confirm the lockfile is in sync. Don't produce the lockfile with `npm install <pkg>`: given a package argument it resolves to the newest release (3.1178.0 and 2.2.0 on 2026-11-27) rather than the locked one, and a plain `npm install` here also strips ~44 unrelated `libc` fields. Checked in a scratch copy: the hand edit gives this 2-line lockfile diff, and `npm ci` accepts it.

Commit: `build: declare the token service and S3 client for the partner config page [CODAP-1760]`.

---

### Share the CODAP-beside-the-page rule, expose CODAP's per-setting checks, and give settings a section and a label

**Summary**: The changes to CODAP's partner-settings modules the page needs, so it reuses CODAP's rules instead of copying them.

- `partner-environment.ts` gains `getCodapBesidePage`: the mock page's mapping from a release copy to the CODAP released beside it, with rows for the authoring page too, so `/app/staging` is written once. The mock page calls it, and its test table moves to `partner-environment.test.ts` with four authoring rows added.
- `partner-setting-values.ts` exports `isPartnerText`, and adds `validatePartnerSetting` (one setting's value as CODAP would apply it), which `validatePartnerSettings` now calls, and `isKeptPartnerDocumentItem`.
- The registry gives every setting a `group` (`kPartnerSettingGroups`: Branding, Documents, File storage, Hidden features, in page order), and its `description` is worded as the setting's form label: "Hide …" for an on/off setting, a noun phrase otherwise. "Empty means off" for `partnerStorageDemoLabel` moves from its description to a comment, since the form's help note says it to authors.

**Files affected**:
- `v3/src/models/partner-settings/partner-environment.ts`, `partner-environment.test.ts`
- `v3/src/models/partner-settings/partner-setting-values.ts`, `partner-setting-values.test.ts`
- `v3/src/models/partner-settings/partner-settings-registry.ts`
- `v3/src/partner-lms-demo/partner-lms-demo-page.ts`, `partner-lms-demo-page.test.ts`

**Estimated diff size**: ~200 lines (~140 below, plus the new value tests)

```diff
diff --git a/v3/src/models/partner-settings/partner-environment.test.ts b/v3/src/models/partner-settings/partner-environment.test.ts
--- a/v3/src/models/partner-settings/partner-environment.test.ts
+++ b/v3/src/models/partner-settings/partner-environment.test.ts
@@ -1,6 +1,6 @@
 import {
-  getPartnerEnvironment, isValidPartnerConfigId, kPartnerConfigLocations, PartnerConfigId, partnerConfigUrl,
-  partnerLogoUrl, parsePartnerConfig
+  getCodapBesidePage, getPartnerEnvironment, isValidPartnerConfigId, kPartnerConfigLocations, PartnerConfigId,
+  partnerConfigUrl, partnerLogoUrl, parsePartnerConfig
 } from "./partner-environment"
 
 const kId = "QrXXPTPCttyaWzII6app" as PartnerConfigId
@@ -106,3 +106,24 @@ describe("parsePartnerConfig", () => {
     expect(parsePartnerConfig(data)).toBeUndefined()
   })
 })
+
+describe("getCodapBesidePage", () => {
+  it.each([
+    ["https://codap.concord.org/app/partner-lms-demo/", "https://codap.concord.org/app/"],
+    ["https://codap.concord.org/app/partner-lms-demo/index.html", "https://codap.concord.org/app/"],
+    ["https://codap.concord.org/app/partner-lms-demo-staging/", "https://codap.concord.org/app/staging"],
+    ["https://codap.concord.org/app/partner-lms-demo-staging/index.html", "https://codap.concord.org/app/staging"],
+    ["https://codap.concord.org/app/partner-config/", "https://codap.concord.org/app/"],
+    ["https://codap.concord.org/app/partner-config/index.html", "https://codap.concord.org/app/"],
+    ["https://codap.concord.org/app/partner-config-staging/", "https://codap.concord.org/app/staging"],
+    ["https://codap.concord.org/app/partner-config-staging/index.html", "https://codap.concord.org/app/staging"],
+    ["https://codap.concord.org/app/version/3.3.0/partner-lms-demo.html",
+      "https://codap.concord.org/app/version/3.3.0/index.html"],
+    ["https://codap.concord.org/app/branch/main/partner-lms-demo.html",
+      "https://codap.concord.org/app/branch/main/index.html"],
+    ["http://localhost:8080/partner-lms-demo.html", "http://localhost:8080/index.html"]
+  ])("gives the CODAP beside %s", (page, codap) => {
+    const { pathname } = new URL(page)
+    expect(getCodapBesidePage({ href: page, pathname }).href).toBe(codap)
+  })
+})
diff --git a/v3/src/models/partner-settings/partner-environment.ts b/v3/src/models/partner-settings/partner-environment.ts
--- a/v3/src/models/partner-settings/partner-environment.ts
+++ b/v3/src/models/partner-settings/partner-environment.ts
@@ -71,3 +71,20 @@ export function parsePartnerConfig(data: unknown): IPartnerConfig | undefined {
   if (typeof data.version !== "number" || !kPartnerConfigVersions.includes(data.version)) return undefined
   return { settings: data.settings }
 }
+
+// the release copies of the mock and authoring pages, each with the CODAP released beside it (`/app/staging/` is a 404)
+const kReleasedPageCodaps: Array<[RegExp, string]> = [
+  [/^\/app\/partner-lms-demo\/(index\.html)?$/, "/app/"],
+  [/^\/app\/partner-lms-demo-staging\/(index\.html)?$/, "/app/staging"],
+  [/^\/app\/partner-config\/(index\.html)?$/, "/app/"],
+  [/^\/app\/partner-config-staging\/(index\.html)?$/, "/app/staging"]
+]
+
+/*
+ * The CODAP deployed beside one of the partner pages: the released CODAP for a release copy, otherwise the
+ * index.html in the page's own folder (versioned and branch builds, the dev server).
+ */
+export function getCodapBesidePage(location: Pick<Location, "href" | "pathname">) {
+  const released = kReleasedPageCodaps.find(([page]) => page.test(location.pathname))
+  return new URL(released ? released[1] : "index.html", location.href)
+}
diff --git a/v3/src/models/partner-settings/partner-setting-values.ts b/v3/src/models/partner-settings/partner-setting-values.ts
--- a/v3/src/models/partner-settings/partner-setting-values.ts
+++ b/v3/src/models/partner-settings/partner-setting-values.ts
@@ -53,7 +53,7 @@ const kMarkupCharRegex = /[<>]/
 // folders nested deeper than this are dropped; cloud-file-manager's recursion overflows the stack on deep lists
 export const kMaxPartnerFolderDepth = 10
 
-function isPartnerText(value: unknown): value is string {
+export function isPartnerText(value: unknown): value is string {
   return typeof value === "string" && !kMarkupCharRegex.test(value)
 }
 
@@ -137,8 +137,18 @@ export function validatePartnerSettings(settings: unknown): PartnerSettingValues
   if (!isObject(settings)) return values
   Object.entries(settings).forEach(([name, value]) => {
     if (!isPartnerSettingName(name)) return
-    const valid = kPartnerSettingValidators[kPartnerSettings[name].type](value)
+    const valid = validatePartnerSetting(name, value)
     if (valid !== undefined) Object.assign(values, { [name]: valid })
   })
   return values
 }
+
+// one setting's value as CODAP would apply it, or undefined when CODAP drops it
+export function validatePartnerSetting<N extends PartnerSettingName>(name: N, value: unknown) {
+  return kPartnerSettingValidators[kPartnerSettings[name].type](value) as PartnerSettingValue<N> | undefined
+}
+
+// whether CODAP keeps a document list item (not its folder's contents) at `depth`, the top-level list being 1
+export function isKeptPartnerDocumentItem(item: unknown, depth: number) {
+  return validateItem(item, depth).length > 0
+}
diff --git a/v3/src/models/partner-settings/partner-settings-registry.ts b/v3/src/models/partner-settings/partner-settings-registry.ts
--- a/v3/src/models/partner-settings/partner-settings-registry.ts
+++ b/v3/src/models/partner-settings/partner-settings-registry.ts
@@ -10,53 +10,75 @@
  */
 export type PartnerSettingType = "boolean" | "string" | "url" | "image" | "documents"
 
+// the sections the partner config authoring page groups settings into, in page order
+export const kPartnerSettingGroups = {
+  branding: "Branding",
+  documents: "Documents",
+  storage: "File storage",
+  hidden: "Hidden features"
+} as const
+
+export type PartnerSettingGroup = keyof typeof kPartnerSettingGroups
+
 export interface IPartnerSettingInfo {
-  // what the setting controls, in a sentence
+  // what the setting controls, worded as its form label: "Hide …" for an on/off setting, a noun phrase otherwise
   description: string
   type: PartnerSettingType
+  group: PartnerSettingGroup
 }
 
 // Keep entries alphabetical.
 export const kPartnerSettings = {
   hideGoogleDrive: {
-    description: "Hides Google Drive in the Open, Save and export dialogs",
-    type: "boolean"
+    description: "Hide Google Drive in the Open, Save and export dialogs",
+    type: "boolean",
+    group: "storage"
   },
   hideLocalFile: {
-    description: "Hides local files in the file dialogs, the Import dialog and the graph's background image item",
-    type: "boolean"
+    description: "Hide local files in the file dialogs, the Import dialog and the graph's background image item",
+    type: "boolean",
+    group: "storage"
   },
   hidePlugins: {
-    description: "Hides the Plugins button on the tool shelf",
-    type: "boolean"
+    description: "Hide the Plugins button on the tool shelf",
+    type: "boolean",
+    group: "hidden"
   },
   hideShare: {
-    description: "Hides the File menu's Share entry with its items, and Revert to shared view",
-    type: "boolean"
+    description: "Hide the File menu's Share items and Revert to shared view",
+    type: "boolean",
+    group: "hidden"
   },
   partnerDocuments: {
-    description: "The partner's documents, listed in place of Example Documents",
-    type: "documents"
+    description: "Partner documents, listed in place of Example Documents",
+    type: "documents",
+    group: "documents"
   },
   partnerDocumentsLabel: {
-    description: "The label of the Open dialog tab holding the partner's documents",
-    type: "string"
+    description: "Label for the Open dialog's partner documents tab",
+    type: "string",
+    group: "documents"
   },
   partnerLogo: {
-    description: "The partner's logo and its alt text",
-    type: "image"
+    description: "Partner logo",
+    type: "image",
+    group: "branding"
   },
   partnerName: {
-    description: "The partner's name, shown in the About dialog",
-    type: "string"
+    description: "Partner name, shown in the About dialog",
+    type: "string",
+    group: "branding"
   },
+  // an empty or missing label means no demo storage tab
   partnerStorageDemoLabel: {
-    description: "The label of the demo storage tab in the file dialogs; empty means off",
-    type: "string"
+    description: "Label for the demo storage tab in the file dialogs",
+    type: "string",
+    group: "storage"
   },
   partnerTermsUrl: {
-    description: "A link to the partner's terms of use",
-    type: "url"
+    description: "Link to the partner's terms of use",
+    type: "url",
+    group: "branding"
   }
 } as const satisfies Record<string, IPartnerSettingInfo>
 
diff --git a/v3/src/partner-lms-demo/partner-lms-demo-page.test.ts b/v3/src/partner-lms-demo/partner-lms-demo-page.test.ts
--- a/v3/src/partner-lms-demo/partner-lms-demo-page.test.ts
+++ b/v3/src/partner-lms-demo/partner-lms-demo-page.test.ts
@@ -5,7 +5,7 @@ import {
 } from "../models/partner-settings/partner-environment"
 import { PartnerDocumentItem } from "../models/partner-settings/partner-setting-values"
 import {
-  getEmbeddedCodapSrc, getEmbeddedCodapUrl, getFirstPartnerDocumentName, getPartnerLmsDemoConfigId,
+  getEmbeddedCodapSrc, getFirstPartnerDocumentName, getPartnerLmsDemoConfigId,
   loadPartnerLmsDemoConfig, startPartnerLmsDemo
 } from "./partner-lms-demo-page"
 
@@ -56,22 +56,6 @@ describe("getPartnerLmsDemoConfigId", () => {
   })
 })
 
-describe("getEmbeddedCodapUrl", () => {
-  it.each([
-    ["https://codap.concord.org/app/partner-lms-demo/", "https://codap.concord.org/app/"],
-    ["https://codap.concord.org/app/partner-lms-demo/index.html", "https://codap.concord.org/app/"],
-    ["https://codap.concord.org/app/partner-lms-demo-staging/", "https://codap.concord.org/app/staging"],
-    ["https://codap.concord.org/app/partner-lms-demo-staging/index.html", "https://codap.concord.org/app/staging"],
-    ["https://codap.concord.org/app/version/3.3.0/partner-lms-demo.html",
-      "https://codap.concord.org/app/version/3.3.0/index.html"],
-    ["https://codap.concord.org/app/branch/main/partner-lms-demo.html",
-      "https://codap.concord.org/app/branch/main/index.html"],
-    ["http://localhost:8080/partner-lms-demo.html", "http://localhost:8080/index.html"]
-  ])("embeds the CODAP beside %s", (page, codap) => {
-    expect(getEmbeddedCodapUrl(pageAt(page)).href).toBe(codap)
-  })
-})
-
 describe("getEmbeddedCodapSrc", () => {
   it("adds the config id with no mode parameters", () => {
     expect(getEmbeddedCodapSrc(new URL("https://codap.concord.org/app/staging"), kId))
diff --git a/v3/src/partner-lms-demo/partner-lms-demo-page.ts b/v3/src/partner-lms-demo/partner-lms-demo-page.ts
--- a/v3/src/partner-lms-demo/partner-lms-demo-page.ts
+++ b/v3/src/partner-lms-demo/partner-lms-demo-page.ts
@@ -1,16 +1,10 @@
 import type { IPartnerLogo } from "../models/partner-settings/partner-branding"
 import {
-  getPartnerEnvironment, isValidPartnerConfigId, kPartnerConfigTimeout, PartnerConfigId, PartnerEnvironment,
-  partnerConfigUrl, partnerLogoUrl, parsePartnerConfig
+  getCodapBesidePage, getPartnerEnvironment, isValidPartnerConfigId, kPartnerConfigTimeout, PartnerConfigId,
+  PartnerEnvironment, partnerConfigUrl, partnerLogoUrl, parsePartnerConfig
 } from "../models/partner-settings/partner-environment"
 import { PartnerDocumentItem, validatePartnerSettings } from "../models/partner-settings/partner-setting-values"
 
-// the release copies of this page, each with the CODAP released beside it (`/app/staging/` is a 404)
-const kReleasedPages: Array<[RegExp, string]> = [
-  [/^\/app\/partner-lms-demo\/(index\.html)?$/, "/app/"],
-  [/^\/app\/partner-lms-demo-staging\/(index\.html)?$/, "/app/staging"]
-]
-
 // the page's `partner` value, when it is a single valid config id
 export function getPartnerLmsDemoConfigId(search: string): PartnerConfigId | undefined {
   const values = new URLSearchParams(search).getAll("partner")
@@ -18,15 +12,6 @@ export function getPartnerLmsDemoConfigId(search: string): PartnerConfigId | und
   return values.length === 1 && isValidPartnerConfigId(id) ? id : undefined
 }
 
-/*
- * The CODAP deployed beside the page: the released CODAP for a release copy, otherwise the
- * index.html in the page's own folder (versioned and branch builds, the dev server).
- */
-export function getEmbeddedCodapUrl(location: Pick<Location, "href" | "pathname">) {
-  const released = kReleasedPages.find(([page]) => page.test(location.pathname))
-  return new URL(released ? released[1] : "index.html", location.href)
-}
-
 /*
  * CODAP in its normal mode, so its header shows, opening the lesson's document from the partner's
  * list as a real lesson link would; with no config id it is regular CODAP.
@@ -103,7 +88,7 @@ export async function startPartnerLmsDemo(
   if (!frame || !logo) return
 
   const id = getPartnerLmsDemoConfigId(location.search)
-  const codapUrl = getEmbeddedCodapUrl(location)
+  const codapUrl = getCodapBesidePage(location)
   if (!id) {
     frame.src = getEmbeddedCodapSrc(codapUrl, undefined)
     return
```

Tests to add in `partner-setting-values.test.ts`: `validatePartnerSetting` returns the value for a valid one of each type and `undefined` for an invalid one; `isKeptPartnerDocumentItem` keeps a valid document and a folder whose children are all invalid, and drops a document with a bad link, a nameless item, and a folder at depth 11 (`kMaxPartnerFolderDepth + 1`); `isPartnerText` rejects `<` and `>` and accepts `""`. The frozen-names registry test compares names and types only, so it needs no change; `group` is required by `IPartnerSettingInfo`, so a setting without one doesn't compile.

---

### Authoring page logic: environment, links, sign-in and the pinned-version check

**Summary**: Every rule the page applies outside the form, as plain functions with unit tests and no UI.

**Files affected** (each with its `.test.ts`):
- `v3/src/partner-config/partner-config-environment.ts`: portals, links.
- `v3/src/partner-config/partner-config-auth.ts`: sign-in, the admin check, the Firebase JWT.
- `v3/src/partner-config/partner-config-manifest.ts`: the pinned-version check.

**Estimated diff size**: ~400 lines (~200 code, ~200 tests)

`partner-config-environment.ts` (new):

```ts
import {
  getCodapBesidePage, getPartnerEnvironment, PartnerConfigId, PartnerEnvironment
} from "../models/partner-settings/partner-environment"

export const kPortalUrls: Record<PartnerEnvironment, string> = {
  production: "https://learn.concord.org",
  staging: "https://learn.portal.staging.concord.org"
}

const kProductionCodapUrl = "https://codap.concord.org/app/"

export function getPageEnvironment(location: Pick<Location, "hostname" | "pathname"> = window.location) {
  return getPartnerEnvironment(location.hostname, location.pathname)
}

// The token-service client sends its JWT to any server this parameter names, so the page won't run with it.
export function hasTokenServiceUrlParam(search: string) {
  return new URLSearchParams(search).has("token-service-url")
}

export function getOpenUrl(location: Pick<Location, "href" | "pathname">, id: PartnerConfigId) {
  const url = getCodapBesidePage(location)
  url.searchParams.set("partner", id)
  return url.href
}

export function isValidVersionTag(tag: string) {
  return /^[0-9A-Za-z][0-9A-Za-z.-]*$/.test(tag)
}

// the folder of a released CODAP version; the trailing slash matters, since the folder without it redirects
export function getPinnedCodapUrl(tag: string) {
  return `${kProductionCodapUrl}version/${tag}/`
}

/*
 * The link to send a partner, or undefined for a version tag that isn't valid. Only the production page
 * offers pinned versions: a versioned CODAP is production and reads only production configs. Elsewhere,
 * and for the latest CODAP, the link is Open's address.
 */
export function getCopyLinkUrl(
  location: Pick<Location, "href" | "hostname" | "pathname">, id: PartnerConfigId, tag = ""
) {
  if (!tag || getPageEnvironment(location) !== "production") return getOpenUrl(location, id)
  if (!isValidVersionTag(tag)) return undefined
  const url = new URL(getPinnedCodapUrl(tag))
  url.searchParams.set("partner", id)
  return url.href
}
```

Tests: `getPageEnvironment` for `/app/partner-config/`, its `index.html` (production), `/app/partner-config-staging/`, `/app/branch/main/partner-config.html`, `/app/version/3.3.0/partner-config.html`, `localhost` (staging); `getOpenUrl` for production, staging, branch and localhost (R28); `getCopyLinkUrl` for latest (`https://codap.concord.org/app/?partner=<id>`, the same as Open), a tag (`https://codap.concord.org/app/version/3.3.0/?partner=<id>`, slash checked), a tag on a staging page (ignored), an invalid tag on the production page (`undefined`); `isValidVersionTag` refusing `""`, `.`, `..`, `a/b`, `-x`, `3.3.0?x` and accepting `3.3.0`, `3.3.0-pre.2850`; `hasTokenServiceUrlParam`.

`partner-config-auth.ts` (new):

```ts
import { PartnerEnvironment } from "../models/partner-settings/partner-environment"
import { kPortalUrls } from "./partner-config-environment"

const kClientId = "codap-partner-config"
const kStateKey = "partner-config-sign-in-state"
// get a new token-service JWT this long before the current one expires
const kJwtMargin = 60 * 1000

/*
 * The portal matches the redirect address exactly, query included, so it is the page's origin and path
 * only: a stray query parameter can't break sign-in.
 */
export function getPortalAuthorizeUrl(
  environment: PartnerEnvironment, location: Pick<Location, "origin" | "pathname">, state: string
) {
  const url = new URL("/auth/oauth_authorize", kPortalUrls[environment])
  url.search = new URLSearchParams({
    client_id: kClientId, redirect_uri: location.origin + location.pathname, response_type: "token", state
  }).toString()
  return url.href
}

export function startSignIn(environment: PartnerEnvironment, location: Location = window.location,
  storage: Storage = window.sessionStorage) {
  const state = crypto.randomUUID()
  storage.setItem(kStateKey, state)
  location.assign(getPortalAuthorizeUrl(environment, location, state))
}

export type SignInReply = { accessToken: string } | { error: string }

/*
 * Reads the portal's reply from the address, if there is one, and removes it from the address and its
 * history entry. A reply counts only for a sign-in this tab started, so a crafted link can't sign the
 * author in as someone else.
 */
export function takeSignInReply(location: Pick<Location, "hash" | "pathname" | "search"> = window.location,
  history: Pick<History, "replaceState"> = window.history, storage: Storage = window.sessionStorage
): SignInReply | undefined {
  const params = new URLSearchParams(location.hash.slice(1))
  if (!params.has("access_token") && !params.has("error")) return undefined
  const expectedState = storage.getItem(kStateKey)
  storage.removeItem(kStateKey)
  history.replaceState(null, "", location.pathname + location.search)
  if (!expectedState || params.get("state") !== expectedState) {
    return { error: "That sign-in wasn't started from this page. Please sign in again." }
  }
  const error = params.get("error")
  if (error) return { error: `The portal didn't sign you in (${error}).` }
  const accessToken = params.get("access_token")
  return accessToken ? { accessToken } : { error: "The portal's reply had no access token." }
}

// The portal refused the access token: a client error, or its login page in place of JSON.
export class PortalRefusedError extends Error {}

async function fetchPortalJson(environment: PartnerEnvironment, path: string, accessToken: string) {
  const response = await fetch(`${kPortalUrls[environment]}${path}`,
    { headers: { Authorization: `Bearer ${accessToken}` } })
  if (!response.ok) {
    const message = `The portal answered ${response.status}.`
    throw response.status >= 400 && response.status < 500 ? new PortalRefusedError(message) : new Error(message)
  }
  try {
    return await response.json()
  }
  catch {
    // an expired token can get the portal's login page, which isn't JSON
    throw new PortalRefusedError("The portal didn't answer with JSON.")
  }
}

// A convenience, not a lock: the token service lets any portal user create configs.
export async function isPortalAdmin(environment: PartnerEnvironment, accessToken: string) {
  const user = await fetchPortalJson(environment, "/auth/user", accessToken)
  const roles = user?.extra?.roles
  return Array.isArray(roles) && roles.includes("admin")
}

function jwtExpiry(jwt: string) {
  try {
    const payload = JSON.parse(atob(jwt.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")))
    return typeof payload.exp === "number" ? payload.exp * 1000 : 0
  }
  catch {
    return 0
  }
}

// The token-service JWT lasts an hour; the portal access token, a week. This keeps a JWT current.
export class FirebaseJwtSource {
  private jwt: string | undefined
  constructor(private environment: PartnerEnvironment, private accessToken: string, private now = Date.now) {}

  async get() {
    if (!this.jwt || jwtExpiry(this.jwt) - kJwtMargin < this.now()) {
      const json = await fetchPortalJson(this.environment, "/api/v1/jwt/firebase?firebase_app=token-service",
        this.accessToken)
      if (typeof json?.token !== "string") throw new Error("The portal gave no token-service token.")
      this.jwt = json.token
    }
    return this.jwt as string
  }
}
```

Tests: the authorize URL for each environment (client id, `response_type=token`, redirect without the page's query); `takeSignInReply` with no reply (address untouched), a matching reply (token returned, hash and stored state removed, `replaceState` called with path and query), a mismatched or missing state, a reply with `error`; `isPortalAdmin` true for `["admin"]`, false for `["author"]` and for a user with no `extra`, rejecting for a non-OK status and for an HTML body; `FirebaseJwtSource` fetching once while the JWT is fresh and again when `now` passes `exp - 60 s` (fixtures with real `exp` claims, so the test fails if the expiry check is removed).

`partner-config-manifest.ts` (new):

```ts
import { isObject } from "../models/partner-settings/partner-setting-values"
import { isPartnerSettingName, kPartnerSettings } from "../models/partner-settings/partner-settings-registry"
import { getPinnedCodapUrl } from "./partner-config-environment"

interface IManifest {
  configVersions: number[]
  settings: Record<string, string>
}

export type PinnedVersionWarning =
  | { kind: "unsupported" }
  | { kind: "configVersion", version: number }
  | { kind: "missingSetting", name: string }
  | { kind: "otherType", name: string, type: string, manifestType: string }

// the manifest format buildPartnerSettingsManifest() publishes, checked exactly
export function parseManifest(data: unknown): IManifest | undefined {
  if (!isObject(data) || data.manifestVersion !== 1) return
  const { configVersions, settings } = data
  if (!Array.isArray(configVersions) || !configVersions.length || !configVersions.every(Number.isInteger)) return
  if (!isObject(settings) || !Object.values(settings).every(type => typeof type === "string")) return
  return { configVersions, settings: settings as Record<string, string> }
}

export function checkPinnedVersion(
  manifest: IManifest | undefined, configVersion: number, settings: Record<string, unknown>
): PinnedVersionWarning[] {
  if (!manifest) return [{ kind: "unsupported" }]
  const warnings: PinnedVersionWarning[] = []
  if (!manifest.configVersions.includes(configVersion)) warnings.push({ kind: "configVersion", version: configVersion })
  Object.keys(settings).forEach(name => {
    const manifestType = Object.prototype.hasOwnProperty.call(manifest.settings, name)
      ? manifest.settings[name] : undefined
    if (manifestType === undefined) {
      warnings.push({ kind: "missingSetting", name })
    }
    else if (isPartnerSettingName(name) && kPartnerSettings[name].type !== manifestType) {
      warnings.push({ kind: "otherType", name, type: kPartnerSettings[name].type, manifestType })
    }
  })
  return warnings
}

export async function getPinnedVersionWarnings(tag: string, configVersion: number, settings: Record<string, unknown>) {
  let manifest: IManifest | undefined
  try {
    const response = await fetch(`${getPinnedCodapUrl(tag)}partner-settings.json`, { cache: "no-cache" })
    manifest = response.ok ? parseManifest(await response.json()) : undefined
  }
  catch {
    manifest = undefined
  }
  return checkPinnedVersion(manifest, configVersion, settings)
}
```

Tests (R30, fixtures, not real releases): a manifest built with `buildPartnerSettingsManifest()` gives no warnings for a config using every setting; a 404, a non-JSON body, `manifestVersion: 2`, `configVersions: []` and `settings` holding a number each give `unsupported`; `configVersions: [2]` gives `configVersion`; a manifest without `hidePlugins` gives `missingSetting` for a config using it and none for one that doesn't; `partnerLogo: "string"` gives `otherType`; the fetch uses `cache: "no-cache"` and the slash-terminated version folder.

---

### The form model

**Summary**: R19 to R23. The draft state, every flag and rule the form shows, and the settings it saves, with no UI.

**Files affected**:
- `v3/src/partner-config/partner-config-form.ts`, `partner-config-form.test.ts`

**Estimated diff size**: ~290 lines (~150 code, ~140 tests)

`partner-config-form.ts` (new):

```ts
import {
  isKeptPartnerDocumentItem, isObject, isPartnerText, isValidPartnerImageFile, kMaxPartnerFolderDepth,
  validatePartnerSetting
} from "../models/partner-settings/partner-setting-values"
import {
  isPartnerSettingName, kPartnerSettingNames, kPartnerSettings, PartnerSettingName
} from "../models/partner-settings/partner-settings-registry"

// What the form edits: the known settings' values as found or typed, unchecked, and any settings this
// page's CODAP doesn't know, kept as they were.
export interface IConfigDraft {
  name: string
  description: string
  values: Partial<Record<PartnerSettingName, unknown>>
  unknown: Record<string, unknown>
}

export function draftFromConfig(name: string, description: string, settings: Record<string, unknown>): IConfigDraft {
  const values: IConfigDraft["values"] = {}
  const unknown: Record<string, unknown> = {}
  Object.entries(settings).forEach(([key, value]) => {
    if (isPartnerSettingName(key)) values[key] = value
    else unknown[key] = value
  })
  return { name, description, values, unknown }
}

// JSON with every object's keys sorted, so two values compare equal whatever order their keys were written in
export function stableStringify(value: unknown): string {
  return JSON.stringify(value, (_key, v) => isObject(v)
    ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) : v)
}

// a value the author hasn't set: left out of the saved config
export function isUnset(value: unknown) {
  return value === undefined || value === false || (typeof value === "string" && value.trim() === "") ||
    (Array.isArray(value) && value.length === 0)
}

export function settingsFromDraft(draft: IConfigDraft): Record<string, unknown> {
  const settings: Record<string, unknown> = { ...draft.unknown }
  kPartnerSettingNames.forEach(name => {
    const value = draft.values[name]
    if (!isUnset(value)) settings[name] = value
  })
  return settings
}

const kTextReason = "CODAP drops text containing < or >."

function urlReason(value: string) {
  if (!/^https:\/\//i.test(value)) return "Links must be absolute and start with https://."
  try {
    const url = new URL(value)
    if (url.username || url.password) return "Links can't hold a user name or password."
  }
  catch {
    return "This isn't a valid link."
  }
  return "CODAP refuses script-style callback links (=? or ??)."
}

export function getSettingFlag(name: PartnerSettingName, value: unknown): string | undefined {
  if (isUnset(value) || validatePartnerSetting(name, value) !== undefined) return undefined
  const { type } = kPartnerSettings[name]
  switch (type) {
    case "string":
      return typeof value === "string" ? kTextReason : "Not text; CODAP drops it."
    case "url":
      return typeof value === "string" ? urlReason(value) : "Not a link; CODAP drops it."
    case "image": {
      if (!isObject(value)) return "Not a logo; CODAP drops it."
      if (!isValidPartnerImageFile(value.file)) return "CODAP drops this logo's file name."
      return typeof value.alt === "string" && value.alt.trim() !== "" ? kTextReason : "The logo needs alt text."
    }
    case "documents":
      return Array.isArray(value) ? undefined : "Not a document list; CODAP drops it."
    case "boolean":
      return "Not on or off; CODAP drops it."
    default:
      return `Not a ${type}; CODAP drops it.`
  }
}

function itemReason(item: unknown, depth: number) {
  if (!isObject(item)) return "Not a document or folder; CODAP drops it."
  if (typeof item.name !== "string" || !item.name.trim()) return "A name is required."
  if (!isPartnerText(item.name)) return kTextReason
  if (item.type === "folder") {
    return depth > kMaxPartnerFolderDepth
      ? `Folders can be at most ${kMaxPartnerFolderDepth} levels deep.` : "CODAP drops this folder."
  }
  if (typeof item.url !== "string" || !item.url) return "A link is required."
  return urlReason(item.url)
}

export function getDocumentFlags(items: unknown[], depth = 1, prefix = "", flags = new Map<string, string>()) {
  items.forEach((item, index) => {
    const path = prefix ? `${prefix}.${index}` : `${index}`
    if (!isKeptPartnerDocumentItem(item, depth)) flags.set(path, itemReason(item, depth))
    if (isObject(item) && item.type === "folder") {
      if (Array.isArray(item.children)) getDocumentFlags(item.children, depth + 1, path, flags)
    }
    else if (isObject(item) && item.description !== undefined && !isPartnerText(item.description)) {
      flags.set(`${path}.description`, typeof item.description === "string" ? kTextReason : "Not text; CODAP drops it.")
    }
  })
  return flags
}

export function getConfigRules(values: IConfigDraft["values"]) {
  const errors: string[] = []
  const warnings: string[] = []
  if (values.hideGoogleDrive === true && values.hideLocalFile === true &&
      validatePartnerSetting("partnerStorageDemoLabel", values.partnerStorageDemoLabel) === undefined) {
    errors.push("Hiding both Google Drive and local files leaves the file dialogs with no tabs: " +
      "leave one of them on, or set a demo storage label for a demonstration link.")
  }
  const hasLabel = validatePartnerSetting("partnerDocumentsLabel", values.partnerDocumentsLabel) !== undefined
  const hasDocuments = validatePartnerSetting("partnerDocuments", values.partnerDocuments) !== undefined
  if (hasLabel && !hasDocuments) {
    warnings.push("A documents label without documents is ignored: CODAP keeps Example Documents unchanged.")
  }
  if (hasDocuments && !hasLabel) warnings.push("Documents without a label are shown under \"Partner Documents\".")
  return { errors, warnings }
}

// the files a config's `image` settings name, each one a name the page could have stored
export function getImageFiles(settings: unknown) {
  const files = new Set<string>()
  if (!isObject(settings)) return files
  kPartnerSettingNames.forEach(name => {
    const value = settings[name]
    if (kPartnerSettings[name].type === "image" && isObject(value) && isValidPartnerImageFile(value.file)) {
      files.add(value.file)
    }
  })
  return files
}

export function getNameFlags(draft: IConfigDraft) {
  return {
    name: draft.name.trim() ? undefined : "A name is required.",
    description: draft.description.trim() ? undefined : "A description is required."
  }
}

export function canSave(draft: IConfigDraft) {
  const nameFlags = getNameFlags(draft)
  if (nameFlags.name || nameFlags.description) return false
  if (kPartnerSettingNames.some(name => getSettingFlag(name, draft.values[name]))) return false
  if (kPartnerSettingNames.some(name => {
    const value = draft.values[name]
    return kPartnerSettings[name].type === "documents" && Array.isArray(value) && getDocumentFlags(value).size > 0
  })) return false
  return !getConfigRules(draft.values).errors.length
}

export const kDemoStorageNote = "Leave it empty for no demo storage tab. For demonstrations only: students " +
  "using a link with demo storage can't save their work. A link for real classes needs Google Drive or local " +
  "files left on."
```

A flag's message only says why; whether a value is flagged is always `validatePartnerSetting`'s or `isKeptPartnerDocumentItem`'s answer, so a message can be imprecise but never wrong about whether CODAP drops the value.

Tests: `draftFromConfig` splits known and unknown names; `settingsFromDraft` omits `false`, `""`, `"  "`, `[]` and `undefined`, keeps `true`, text, a link, a logo and a document tree, and keeps unknown settings, compared as whole objects; `getSettingFlag` for each reason, using the markup copy's values (`<img src=x onerror=alert(1)>…`) for the text cases, a `javascript:` link, a link with credentials, `https://x.org/a.json#=?`, a logo without alt text and a number where text belongs; `getDocumentFlags` keyed by dotted path for a bad name, a bad link, a too-deep folder, a non-object item and a bad description, with a valid folder's children flagged on their own; a draft that `canSave` passes round-trips through `validatePartnerSettings` unchanged (so the page never saves a value CODAP drops); the storage rule error and both documents warnings, and no warning when both are set; `getNameFlags` for blank and whitespace-only values; `getImageFiles` names the files of every `image` setting (with a sample second `image` setting added in the test) and leaves out a name that fails CODAP's image rule (`config.json`), a non-object value and a non-image setting.

---

### Config storage: the token service and S3

**Summary**: Everything the page does to configs, in one class: list, create, load, save, rename, duplicate, delete, and image upload and removal (the logo, or any other `image` setting). Tests replace the token-service client, `fetch` and S3's `send`.

**Files affected**:
- `v3/src/partner-config/partner-config-service.ts`, `partner-config-service.test.ts`

**Estimated diff size**: ~445 lines (~197 code, ~248 tests)

`partner-config-service.ts` (new):

```ts
import {
  DeleteObjectCommand, ListObjectsV2Command, PutObjectCommand, S3Client
} from "@aws-sdk/client-s3"
import { S3Resource, TokenServiceClient } from "@concord-consortium/token-service"
import {
  IPartnerConfig, isValidPartnerConfigId, parsePartnerConfig, PartnerConfigId, partnerConfigUrl, PartnerEnvironment,
  partnerLogoUrl
} from "../models/partner-settings/partner-environment"
import { getImageFiles } from "./partner-config-form"

export const kPartnerConfigTool = "codap-partner-config"
export const kSavedConfigVersion = 1
const kConfigFile = "config.json"
const kConfigCacheControl = "no-cache"
// a logo's name is never reused, so it can be cached for good
const kLogoCacheControl = "public, max-age=31536000, immutable"
// the logo types CODAP accepts, by extension, with the type each is stored as
const kLogoTypes: Record<string, string> = {
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp"
}
const kLogoExtensions = Object.keys(kLogoTypes)
const kLogoSuffixes = kLogoExtensions.map(extension => `.${extension}`)
export const kLogoAccept = kLogoSuffixes.join(",")
export const kLogoTypeMessage =
  `A logo must be a ${kLogoSuffixes.slice(0, -1).join(", ")} or ${kLogoSuffixes[kLogoSuffixes.length - 1]} file.`

export type PartnerConfigResource = S3Resource & { id: PartnerConfigId }

export const byName = (a: PartnerConfigResource, b: PartnerConfigResource) => a.name.localeCompare(b.name)

export type LoadedConfig =
  | { status: "ok", settings: Record<string, unknown> }
  // no config.json, as when a create's first write failed: edit it as the empty config
  | { status: "missing" }
  // not JSON, or a version this page can't write back without changing it
  | { status: "unreadable" }

// a logo file's extension, lower case, when it's one CODAP accepts
export function getLogoExtension(fileName: string) {
  const extension = /\.([^.]+)$/.exec(fileName)?.[1].toLowerCase()
  return extension && kLogoExtensions.includes(extension) ? extension : undefined
}

export function getLogoContentType(fileName: string) {
  const extension = getLogoExtension(fileName)
  return extension ? kLogoTypes[extension] : undefined
}

// an error's message, without a closing period, for a sentence the page writes around it
export function errorText(error: unknown) {
  return (error instanceof Error ? error.message : String(error)).replace(/\.$/, "")
}

export class PartnerConfigService {
  constructor(private environment: PartnerEnvironment, private getJwt: () => Promise<string>) {}

  private async client() {
    // env is explicit because the client takes any concord.org host for production; the environment names match
    return new TokenServiceClient({ jwt: await this.getJwt(), env: this.environment })
  }

  private async storage(resource: PartnerConfigResource) {
    const client = await this.client()
    const { accessKeyId, secretAccessKey, sessionToken } = await client.getCredentials(resource.id)
    const s3 = new S3Client({ region: resource.region, credentials: { accessKeyId, secretAccessKey, sessionToken } })
    return { s3, key: (file = "") => client.getPublicS3Path(resource, file) }
  }

  private async put(resource: PartnerConfigResource, file: string, body: string | Uint8Array,
    contentType: string, cacheControl: string) {
    const { s3, key } = await this.storage(resource)
    await s3.send(new PutObjectCommand({
      Bucket: resource.bucket, Key: key(file), Body: body, ContentType: contentType, CacheControl: cacheControl
    }))
  }

  async list(): Promise<PartnerConfigResource[]> {
    const client = await this.client()
    const resources = await client.listResources({ type: "s3Folder", tool: kPartnerConfigTool, amOwner: "true" })
    return (resources as PartnerConfigResource[])
      .filter(resource => isValidPartnerConfigId(resource.id))
      .sort(byName)
  }

  async create(name: string, description: string) {
    const client = await this.client()
    const resource = await client.createResource({
      name, description, type: "s3Folder", tool: kPartnerConfigTool, accessRuleType: "user"
    }) as PartnerConfigResource
    if (!isValidPartnerConfigId(resource.id)) throw new Error("The token service gave a malformed config id.")
    await this.saveSettings(resource, {})
    return resource
  }

  async rename(resource: PartnerConfigResource, name: string, description: string) {
    const client = await this.client()
    await client.updateResource(resource.id, { name, description })
  }

  // read fresh from the environment's config location, never the token service's publicUrl
  async loadText(id: PartnerConfigId): Promise<string | undefined> {
    const response = await fetch(partnerConfigUrl(this.environment, id), { cache: "no-cache" })
    // a missing production config answers 403, since that location can't be listed publicly
    if (response.status === 403 || response.status === 404) return undefined
    if (!response.ok) throw new Error(`Loading the config failed (${response.status}).`)
    return response.text()
  }

  async load(id: PartnerConfigId): Promise<LoadedConfig> {
    const text = await this.loadText(id)
    if (text === undefined) return { status: "missing" }
    let config: IPartnerConfig | undefined
    try {
      config = parsePartnerConfig(JSON.parse(text))
    }
    catch {
      return { status: "unreadable" }
    }
    return config ? { status: "ok", settings: config.settings } : { status: "unreadable" }
  }

  async saveSettings(resource: PartnerConfigResource, settings: Record<string, unknown>) {
    const text = JSON.stringify({ version: kSavedConfigVersion, settings }, null, 2)
    await this.put(resource, kConfigFile, text, "application/json", kConfigCacheControl)
  }

  async uploadLogo(resource: PartnerConfigResource, file: File) {
    const extension = getLogoExtension(file.name)
    if (!extension) throw new Error(kLogoTypeMessage)
    const name = `${crypto.randomUUID()}.${extension}`
    await this.put(resource, name, new Uint8Array(await file.arrayBuffer()), kLogoTypes[extension], kLogoCacheControl)
    return name
  }

  async deleteFile(resource: PartnerConfigResource, file: string) {
    const { s3, key } = await this.storage(resource)
    await s3.send(new DeleteObjectCommand({ Bucket: resource.bucket, Key: key(file) }))
  }

  /*
   * A new config holding copies of the source's config.json and of every image file it names. A source with no
   * config.json gets the empty config. Returns the copy, and whether any image couldn't be copied.
   */
  async duplicate(source: PartnerConfigResource) {
    const text = await this.loadText(source.id)
    const copy = await this.create(`Copy of ${source.name}`, source.description)
    let logoFailed = false
    for (const file of this.getImageFiles(text)) {
      try {
        const response = await fetch(partnerLogoUrl(this.environment, source.id, file) as string,
          { cache: "no-cache" })
        if (!response.ok) throw new Error()
        const bytes = new Uint8Array(await response.arrayBuffer())
        await this.put(copy, file, bytes, getLogoContentType(file) as string, kLogoCacheControl)
      }
      catch {
        logoFailed = true
      }
    }
    if (text !== undefined) await this.put(copy, kConfigFile, text, "application/json", kConfigCacheControl)
    return { copy, logoFailed }
  }

  private getImageFiles(text: string | undefined) {
    try {
      return getImageFiles(text && JSON.parse(text)?.settings)
    }
    catch {
      return new Set<string>()
    }
  }

  /*
   * Deletes every file in the config's folder, then its record. The token service deletes only the record,
   * and refuses credentials afterward, so files left then would stay public for good.
   */
  async remove(resource: PartnerConfigResource) {
    const { s3, key } = await this.storage(resource)
    let token: string | undefined
    do {
      const page = await s3.send(new ListObjectsV2Command({
        Bucket: resource.bucket, Prefix: key(), ContinuationToken: token
      }))
      for (const object of page.Contents ?? []) {
        if (object.Key) await s3.send(new DeleteObjectCommand({ Bucket: resource.bucket, Key: object.Key }))
      }
      token = page.IsTruncated ? page.NextContinuationToken : undefined
    } while (token)
    const client = await this.client()
    await client.deleteResource(resource.id)
  }
}
```

`create` writes `config.json` before returning, and `duplicate` reuses it, so a copy briefly holds the empty config before its own is written; the copy is the author's alone, so nothing reads it in between.

Tests mock `@aws-sdk/client-s3`'s `S3Client.prototype.send` with `jest.spyOn` (it imports under jsdom and commands expose `.input`) and `@concord-consortium/token-service` with `jest.mock`, returning a fixture resource (`bucket: "token-service-files"`, `region: "us-east-1"`, a 20-character id, `getPublicS3Path` returning `codap-partner-config/<id>/<file>`):

- `list` passes `{ type: "s3Folder", tool: "codap-partner-config", amOwner: "true" }`, sorts by name and drops a resource with a malformed id.
- `create` rejects, writing nothing, when the token service answers with a malformed id; otherwise it sends `accessRuleType: "user"` and writes `{"version":1,"settings":{}}` with exactly `{ Bucket, Key, Body, ContentType: "application/json", CacheControl: "no-cache" }` (whole-object `toEqual`, so a `ContentEncoding` fails it).
- `load` reads `partnerConfigUrl` with `cache: "no-cache"`; 403 and 404 give `missing`; 500 throws; bad JSON, `version: 2` and a missing `settings` give `unreadable`.
- `uploadLogo` (jsdom's `File` has no `arrayBuffer()`, which browsers have, so the test defines it on the file): `Logo.PNG` stores `<uuid>.png` as `image/png` with the long max-age; two uploads of the same file get two names, neither the original; `logo.svg`, `logo.png.svg`, `logo.constructor` and `logo` are refused with no request and `kLogoTypeMessage`.
- Every extension in `kLogoTypes` (the one list that also gives the file input's `kLogoAccept` and `kLogoTypeMessage`) makes a name that passes `isValidPartnerImageFile`, and `kLogoTypeMessage` reads "A logo must be a .png, .jpg, .jpeg, .gif or .webp file."
- `duplicate` creates `Copy of <name>` with the source's description, copies the file of every `image` setting (`getImageFiles`; the test adds a sample second `image` setting, so both files are copied) under the same name with the type from its extension, writes the source's text unchanged, skips a logo named `logo.svg`, writes the empty config for a source with none, and reports `logoFailed` when any image fetch fails.
- `remove` deletes every listed key across two pages of results (`IsTruncated`), then calls `deleteResource`; a failing delete rejects before `deleteResource` is called.
- `rename` sends both fields.
- `errorText` gives an `Error`'s message without its closing period (`The portal answered 500.` becomes `The portal answered 500`), and `String()` of anything else, so the page's messages never read `Error: …` or end in `..`.

---

### The settings fields: one per setting, the document tree and the logo

**Summary**: R19 to R21, R25 to R27, R32, R33. Field components chosen by the setting's `type`, the document list editor and the logo field, all controlled components over `IConfigDraft` values with flags from `partner-config-form.ts`.

**Files affected**:
- `v3/src/partner-config/setting-field.tsx`, `documents-field.tsx`, `logo-field.tsx`, and a test for each.

**Estimated diff size**: ~535 lines (~345 code, ~190 tests)

`setting-field.tsx` (new):

```tsx
import { ReactElement } from "react"
import { PartnerEnvironment, PartnerConfigId } from "../models/partner-settings/partner-environment"
import { isObject } from "../models/partner-settings/partner-setting-values"
import {
  kPartnerSettings, PartnerSettingName, PartnerSettingType
} from "../models/partner-settings/partner-settings-registry"
import { DocumentsField } from "./documents-field"
import { getSettingFlag, kDemoStorageNote } from "./partner-config-form"
import { LogoField } from "./logo-field"

export interface IFieldProps {
  name: PartnerSettingName
  value: unknown
  onChange: (value: unknown) => void
  describedBy?: string
  // prefix of every test id in the field, unique to each setting
  testId: string
  environment: PartnerEnvironment
  configId: PartnerConfigId
  onUpload: (name: PartnerSettingName, file: File) => Promise<void>
  // how many save attempts have shown every message; items the author adds after the last one wait again
  revealCount?: number
}

const testIdName = (name: PartnerSettingName) => name.replace(/[A-Z]/g, letter => `-${letter.toLowerCase()}`)

function BooleanField({ name, value, onChange, describedBy, testId }: IFieldProps) {
  return (
    <label className="field-checkbox">
      <input type="checkbox" checked={value === true} aria-describedby={describedBy}
        data-testid={testId} onChange={e => onChange(e.target.checked)} />
      {kPartnerSettings[name].description}
    </label>
  )
}

function TextField({ name, value, onChange, describedBy, testId }: IFieldProps) {
  const id = `partner-config-setting-${name}`
  return (
    <>
      <label htmlFor={id}>{kPartnerSettings[name].description}</label>
      <input id={id} type="text" inputMode={kPartnerSettings[name].type === "url" ? "url" : undefined}
        value={typeof value === "string" ? value : ""} aria-describedby={describedBy}
        data-testid={testId} onChange={e => onChange(e.target.value)} />
    </>
  )
}

const kFieldComponents: Record<PartnerSettingType, (props: IFieldProps) => ReactElement> = {
  boolean: BooleanField,
  string: TextField,
  url: TextField,
  image: LogoField,
  documents: DocumentsField
}

// whether a value from a loaded config is of the JSON type its field edits; one that isn't can only be cleared
function hasFieldShape(type: PartnerSettingType, value: unknown) {
  if (type === "documents") return Array.isArray(value)
  if (type === "image") return isObject(value) && typeof value.file === "string" && value.file !== ""
  return typeof value === (type === "boolean" ? "boolean" : "string")
}

interface ISettingFieldProps extends Omit<IFieldProps, "describedBy" | "testId"> {
  // ids of config-wide rule messages that involve this setting
  ruleIds?: string[]
}

export function SettingField({ ruleIds = [], ...props }: ISettingFieldProps) {
  const { name, value, onChange } = props
  const { type } = kPartnerSettings[name]
  const flag = getSettingFlag(name, value)
  const note = name === "partnerStorageDemoLabel" ? kDemoStorageNote : undefined
  const flagId = `partner-config-flag-${name}`
  const noteId = `partner-config-note-${name}`
  const describedBy = [flag && flagId, note && noteId, ...ruleIds].filter(Boolean).join(" ") || undefined
  const wrongShape = !!flag && !hasFieldShape(type, value)
  const Field = kFieldComponents[type]
  const testId = `partner-config-setting-${testIdName(name)}`
  return (
    <div className={`setting-field setting-${type}`} data-testid={`partner-config-field-${testIdName(name)}`}>
      {wrongShape
        ? <div className="field-label">{kPartnerSettings[name].description}
            <button type="button" data-testid={`partner-config-clear-${testIdName(name)}`}
              aria-label={`Clear ${kPartnerSettings[name].description}`} aria-describedby={describedBy}
              onClick={() => onChange(undefined)}>
              Clear
            </button>
          </div>
        : <Field {...props} describedBy={describedBy} testId={testId} />}
      {note && <p id={noteId} className="field-note">{note}</p>}
      {flag && <p id={flagId} className="field-flag" role="alert">{flag}</p>}
    </div>
  )
}
```

`documents-field.tsx` (new):

```tsx
import React, { useState } from "react"
import { isObject } from "../models/partner-settings/partner-setting-values"
import { kPartnerSettings } from "../models/partner-settings/partner-settings-registry"
import { getDocumentFlags } from "./partner-config-form"
import type { IFieldProps } from "./setting-field"

type Item = Record<string, unknown>
type Update = (path: number[], fn: (list: unknown[], index: number) => unknown[]) => void

// items the author has just added and not yet left, each with the reveal count when it was added; their
// messages wait until focus leaves the row, or until a later save attempt shows every message
const freshItems = new WeakMap<object, number>()
const keepFresh = <T extends object>(from: object, to: T) => {
  const added = freshItems.get(from)
  if (added !== undefined) freshItems.set(to, added)
  return to
}
const fresh = <T extends object>(item: T, revealCount: number) => { freshItems.set(item, revealCount); return item }

function updateAt(items: unknown[], path: number[], fn: (list: unknown[], index: number) => unknown[]): unknown[] {
  const [head, ...rest] = path
  if (!rest.length) return fn(items, head)
  return items.map((item, i) => {
    if (i !== head || !isObject(item) || item.type !== "folder") return item
    // a folder written without a list of children gets one, so adding to it can fix it
    const children = Array.isArray(item.children) ? item.children : []
    return keepFresh(item, { ...item, children: updateAt(children, rest, fn) })
  })
}
const newDocument = (revealCount: number) => fresh({ name: "", url: "" }, revealCount)
const newFolder = (revealCount: number) => fresh({ name: "", type: "folder", children: [] }, revealCount)

interface IItemProps {
  // start the DOM ids of the item's messages and its test ids, so each documents setting has its own
  idPrefix: string
  testIdPrefix: string
  item: unknown
  path: number[]
  parentLabel: string
  count: number
  flags: Map<string, string>
  update: Update
  revealCount: number
  onSettled: () => void
}

function ItemEditor(props: IItemProps) {
  const { idPrefix, testIdPrefix, item, path, parentLabel, count, flags, update, revealCount, onSettled } = props
  const key = path.join(".")
  // test ids are kebab-case, so their path uses dashes
  const testKey = path.join("-")
  const index = path[path.length - 1]
  const isFolder = isObject(item) && item.type === "folder"
  const text = (field: string) => isObject(item) && typeof item[field] === "string" ? item[field] : ""
  const label = `${isFolder ? "folder" : "document"} ${index + 1}${parentLabel}`
  const folderName = text("name") || label
  const children = isFolder && Array.isArray((item as Item).children) ? (item as Item).children as unknown[] : []
  const added = isObject(item) ? freshItems.get(item) : undefined
  const held = added !== undefined && added >= revealCount
  const flag = held ? undefined : flags.get(key)
  const descriptionFlag = held ? undefined : flags.get(`${key}.description`)
  const set = (changes: Item) => update(path, (list, i) => list.map((x, j) => {
    if (j !== i) return x
    const changed = { ...(x as Item), ...changes }
    return isObject(x) ? keepFresh(x, changed) : changed
  }))
  const flagId = `${idPrefix}-${key}-flag`
  const descriptionFlagId = `${idPrefix}-${key}-description-flag`
  const handleRowBlur = (e: React.FocusEvent<HTMLDivElement>) => {
    if (e.currentTarget.contains(e.relatedTarget) || !isObject(item) || !freshItems.has(item)) return
    freshItems.delete(item)
    onSettled()
  }
  const move = (by: number, button: HTMLButtonElement) => {
    // rows are keyed by position, so focus follows the item by hand: to the button pressed in its new row, or
    // to the other one once the item reaches the end of its list
    const target = by < 0 ? button.closest("li")?.previousElementSibling : button.closest("li")?.nextElementSibling
    update(path, (list, i) => {
      const copy = [...list]
      const [moved] = copy.splice(i, 1)
      copy.splice(i + by, 0, moved)
      return copy
    })
    setTimeout(() => {
      const [up, down] = Array.from(target?.querySelector(".doc-buttons")?.children ?? []) as HTMLButtonElement[]
      const [pressed, other] = by < 0 ? [up, down] : [down, up]
      const focusTarget = pressed && !pressed.disabled ? pressed : other
      focusTarget?.focus()
    })
  }
  const remove = () => update(path, (list, i) => list.filter((_, j) => j !== i))
  const addChild = (child: unknown) => update([...path, children.length], list => [...list, child])

  return (
    <li className={isFolder ? "doc-folder" : "doc-document"} data-testid={`${testIdPrefix}-${testKey}`}>
      {isObject(item)
        ? <div className="doc-row" style={{ ["--depth" as string]: path.length - 1 }} onBlur={handleRowBlur}>
            <span className="doc-kind" aria-hidden="true">{isFolder ? "📁" : "📄"}</span>
            <input type="text" className="doc-name" placeholder="Name" aria-label={`Name of ${label}`}
              aria-describedby={flag ? flagId : undefined} value={text("name")}
              data-testid={`${testIdPrefix}-${testKey}-name`}
              onChange={e => set({ name: e.target.value })} />
            {isFolder
              ? <span className="doc-folder-add">
                  <button type="button" className="small" aria-label={`Add a document to ${folderName}`}
                    data-testid={`${testIdPrefix}-${testKey}-add-document`}
                    onClick={() => addChild(newDocument(revealCount))}>
                    + document
                  </button>
                  <button type="button" className="small" aria-label={`Add a folder to ${folderName}`}
                    data-testid={`${testIdPrefix}-${testKey}-add-folder`}
                    onClick={() => addChild(newFolder(revealCount))}>
                    + folder
                  </button>
                </span>
              : <>
                  <input type="text" inputMode="url" placeholder="https://…" aria-label={`Link of ${label}`}
                    aria-describedby={flag ? flagId : undefined} value={text("url")}
                    data-testid={`${testIdPrefix}-${testKey}-url`}
                    onChange={e => set({ url: e.target.value })} />
                  <input type="text" placeholder="Optional" aria-label={`Description of ${label}`}
                    aria-describedby={descriptionFlag ? descriptionFlagId : undefined} value={text("description")}
                    data-testid={`${testIdPrefix}-${testKey}-description`}
                    onChange={e => set({ description: e.target.value || undefined })} />
                </>}
            <span className="doc-buttons">
              <button type="button" aria-label={`Move ${label} up`} disabled={index === 0}
                data-testid={`${testIdPrefix}-${testKey}-up`} onClick={e => move(-1, e.currentTarget)}>
                ↑
              </button>
              <button type="button" aria-label={`Move ${label} down`} disabled={index === count - 1}
                data-testid={`${testIdPrefix}-${testKey}-down`} onClick={e => move(1, e.currentTarget)}>
                ↓
              </button>
              <button type="button" aria-label={`Remove ${label}`}
                data-testid={`${testIdPrefix}-${testKey}-remove`} onClick={remove}>
                ✕
              </button>
            </span>
          </div>
        : <div className="doc-row">Not a document or folder
            <button type="button" data-testid={`${testIdPrefix}-${testKey}-remove`} onClick={remove}>Remove</button>
          </div>}
      {flag && <p id={flagId} className="field-flag" role="alert">{flag}</p>}
      {descriptionFlag &&
        <p id={descriptionFlagId} className="field-flag" role="alert">Description: {descriptionFlag}</p>}
      {isFolder && children.length > 0 &&
        <ItemList idPrefix={idPrefix} testIdPrefix={testIdPrefix} items={children} path={path}
          parentLabel={` in ${folderName}`} flags={flags} update={update} revealCount={revealCount}
          onSettled={onSettled} />}
    </li>
  )
}

interface IListProps {
  idPrefix: string
  testIdPrefix: string
  items: unknown[]
  path: number[]
  parentLabel: string
  flags: Map<string, string>
  update: Update
  revealCount: number
  onSettled: () => void
}

function ItemList(props: IListProps) {
  const { idPrefix, testIdPrefix, items, path, parentLabel, flags, update, revealCount, onSettled } = props
  return (
    <ul className="doc-list">
      {items.map((item, i) => <ItemEditor key={i} idPrefix={idPrefix} testIdPrefix={testIdPrefix} item={item}
        path={[...path, i]} parentLabel={parentLabel} count={items.length} flags={flags} update={update}
        revealCount={revealCount} onSettled={onSettled} />)}
    </ul>
  )
}

export function DocumentsField({ name, value, onChange, describedBy, testId, revealCount = 0 }: IFieldProps) {
  const [, setSettled] = useState(0)
  const onSettled = () => setSettled(n => n + 1)
  const items = Array.isArray(value) ? value : []
  const flags = getDocumentFlags(items)
  const update: Update = (path, fn) => onChange(updateAt(items, path, fn))
  const append = (child: unknown) => update([items.length], list => [...list, child])
  const labelId = `partner-config-${name}-label`
  return (
    <div className="documents-field" role="group" aria-labelledby={labelId} aria-describedby={describedBy}>
      <p id={labelId} className="field-label">{kPartnerSettings[name].description}</p>
      {items.length > 0 && <div className="doc-row doc-header" aria-hidden="true">
        <span className="doc-kind" />
        <span className="doc-name">Name</span>
        <span>Link</span>
        <span>Description</span>
        <span className="doc-buttons" />
                           </div>}
      <ItemList idPrefix={`partner-config-${name}-document`} testIdPrefix={`${testId}-document`} items={items}
        path={[]} parentLabel="" flags={flags} update={update} revealCount={revealCount} onSettled={onSettled} />
      <div className="doc-add">
        <button type="button" data-testid={`${testId}-add-document`}
          onClick={() => append(newDocument(revealCount))}>
          Add document
        </button>
        <button type="button" data-testid={`${testId}-add-folder`}
          onClick={() => append(newFolder(revealCount))}>
          Add folder
        </button>
      </div>
    </div>
  )
}
```

`logo-field.tsx` (new):

```tsx
import React, { useRef, useState } from "react"
import { partnerLogoUrl } from "../models/partner-settings/partner-environment"
import { isObject } from "../models/partner-settings/partner-setting-values"
import { kPartnerSettings } from "../models/partner-settings/partner-settings-registry"
import { errorText, getLogoExtension, kLogoAccept, kLogoTypeMessage } from "./partner-config-service"
import type { IFieldProps } from "./setting-field"

export function LogoField(
  { name, value, onChange, describedBy, testId, environment, configId, onUpload }: IFieldProps
) {
  const [message, setMessage] = useState("")
  const fileInput = useRef<HTMLInputElement>(null)
  // only the latest file chosen reports how its upload went
  const latestChoice = useRef(0)
  const logo = isObject(value) ? value : undefined
  const file = typeof logo?.file === "string" ? logo.file : ""
  const alt = typeof logo?.alt === "string" ? logo.alt : ""
  const url = file ? partnerLogoUrl(environment, configId, file) : undefined
  const labelId = `partner-config-${name}-label`
  const altId = `partner-config-${name}-alt`

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const chosen = e.target.files?.[0]
    e.target.value = ""
    if (!chosen) return
    if (!getLogoExtension(chosen.name)) {
      setMessage(kLogoTypeMessage)
      return
    }
    const choice = ++latestChoice.current
    setMessage("Uploading…")
    try {
      await onUpload(name, chosen)
      if (choice === latestChoice.current) setMessage("")
    }
    catch (error) {
      if (choice === latestChoice.current) setMessage(`The upload failed: ${errorText(error)}.`)
    }
  }

  return (
    <div className="logo-field" role="group" aria-labelledby={labelId} aria-describedby={describedBy}>
      <p id={labelId} className="field-label">{kPartnerSettings[name].description}</p>
      {url && <img className="logo-preview" src={url} alt={alt} data-testid={`${testId}-preview`} />}
      <input ref={fileInput} type="file" accept={kLogoAccept} hidden
        data-testid={`${testId}-file`} onChange={handleFile} />
      <div className="logo-buttons">
        <button type="button" data-testid={`${testId}-upload`} onClick={() => fileInput.current?.click()}>
          {file ? "Replace logo…" : "Upload logo…"}
        </button>
        {file && <button type="button" data-testid={`${testId}-remove`} onClick={() => onChange(undefined)}>
          Remove logo
                 </button>}
      </div>
      {file && <>
        <label htmlFor={altId}>Alt text (required)</label>
        <input id={altId} type="text" value={alt} aria-describedby={describedBy} data-testid={`${testId}-alt`}
          onChange={e => onChange({ file, alt: e.target.value })} />
               </>}
      <p className="field-note" role="status">{message}</p>
    </div>
  )
}
```

Every config value reaches the DOM only as React text or an input's `value`; links are shown in inputs, never as `<a href>` (R32: React 18 still renders a `javascript:` href). Labels are the registry descriptions; setting names never appear.

Tests: with a sample registry built in the test (a second `boolean` and `string` setting passed to the field list), both render with no field code; each type renders its input and calls `onChange` with the right value; a markup value shows as the literal text in its input with a flag tied by `aria-describedby`; a value of the wrong JSON type shows its flag and Clear, and Clear sets it unset; the demo storage field always shows `kDemoStorageNote`; the documents editor builds document, folder and folder-in-folder through the bottom "Add …" buttons and a folder's own "+ document" and "+ folder", and the resulting tree equals the expected object; move and remove; a newly added item's message is held until focus leaves its row, shown once a save attempt raises `revealCount`, and items added after that are held again; a non-object item shows a flag and Remove; the column headings show only when the list has items; choosing `logo.svg` through the hidden file input is refused with a message and no `onUpload`; the Upload button reads "Upload logo…" without a logo and "Replace logo…" with one; the alt text input carries the field's flag in `aria-describedby`, and the logo and documents fields' DOM ids, the document rows' message ids included, contain the setting name, so a second `image` or `documents` setting gets its own; every test id in a field starts with the setting name in kebab-case (`partner-config-setting-hide-plugins`, `partner-config-setting-partner-logo-upload`, `partner-config-setting-partner-documents-document-0-name`), as the repo's testid convention asks, so a second `image` or `documents` setting gets its own; moving an item up or down puts focus on the same button in the item's new row, or on its other move button once the moved one is disabled (the test waits a tick, since focus moves after the re-render).

---

### Config picker, new-config form, and Open and Copy link

**Summary**: R11, R13, R28 to R31. The header's dropdown and New config button, the New config form, and the toolbar's Open and Copy link with the production page's version check.

**Files affected**:
- `v3/src/partner-config/config-list.tsx`, `link-actions.tsx`, and a test for each.

**Estimated diff size**: ~360 lines (~194 code, ~165 tests)

`config-list.tsx` (new):

```tsx
import React, { useState } from "react"
import { getNameFlags } from "./partner-config-form"
import { errorText, PartnerConfigResource } from "./partner-config-service"

interface IProps {
  configs: PartnerConfigResource[]
  selectedId?: string
  onSelect: (resource: PartnerConfigResource) => void
  onStartCreate: () => void
}

export function ConfigPicker({ configs, selectedId, onSelect, onStartCreate }: IProps) {
  return (
    <div className="config-picker">
      <label htmlFor="partner-config-picker">Config</label>
      <select id="partner-config-picker" value={selectedId ?? ""} data-testid="partner-config-picker"
        onChange={e => {
          const picked = configs.find(c => c.id === e.target.value)
          if (picked) onSelect(picked)
        }}>
        <option value="" disabled>{configs.length ? "Pick a config…" : "No configs yet"}</option>
        {configs.map(config => <option key={config.id} value={config.id}>{config.name}</option>)}
      </select>
      <button type="button" data-testid="partner-config-new" onClick={onStartCreate}>New config</button>
    </div>
  )
}

interface ICreateProps {
  onCreate: (name: string, description: string) => Promise<void>
  onCancel: () => void
}

export function CreateConfigForm({ onCreate, onCancel }: ICreateProps) {
  const [name, setName] = useState("")
  const [description, setDescription] = useState("")
  const [tried, setTried] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setTried(true)
    if (required.name || required.description) return
    setBusy(true); setError("")
    try {
      await onCreate(name.trim(), description.trim())
    }
    catch (err) {
      setError(`Creating the config failed: ${errorText(err)}. Reload the page before trying again, in case ` +
        "it was created.")
    }
    finally {
      setBusy(false)
    }
  }

  const required = getNameFlags({ name, description, values: {}, unknown: {} })
  const flags = tried ? required : { name: undefined, description: undefined }

  return (
    <section className="config-editor">
      <h2>New config</h2>
      <form className="create-form" noValidate onSubmit={submit}>
        <label htmlFor="partner-config-new-name">Name</label>
        <input id="partner-config-new-name" value={name} data-testid="partner-config-new-name" autoFocus
          aria-describedby={flags.name ? "partner-config-new-name-flag" : undefined}
          onChange={e => setName(e.target.value)} />
        {flags.name && <p id="partner-config-new-name-flag" className="field-flag" role="alert">{flags.name}</p>}
        <label htmlFor="partner-config-new-description">Description</label>
        <input id="partner-config-new-description" value={description}
          aria-describedby={flags.description ? "partner-config-new-description-flag" : undefined}
          data-testid="partner-config-new-description" onChange={e => setDescription(e.target.value)} />
        {flags.description &&
          <p id="partner-config-new-description-flag" className="field-flag" role="alert">{flags.description}</p>}
        <div className="actions">
          <button type="submit" disabled={busy} data-testid="partner-config-create">Create</button>
          <button type="button" data-testid="partner-config-create-cancel" onClick={onCancel}>Cancel</button>
        </div>
        {error && <p className="field-flag" role="alert">{error}</p>}
      </form>
    </section>
  )
}
```

`link-actions.tsx` (new):

```tsx
import React, { useRef, useState } from "react"
import { PartnerConfigId } from "../models/partner-settings/partner-environment"
import { getCopyLinkUrl, getOpenUrl, getPageEnvironment, isValidVersionTag } from "./partner-config-environment"
import { isPartnerSettingName, kPartnerSettings } from "../models/partner-settings/partner-settings-registry"
import { getPinnedVersionWarnings, PinnedVersionWarning } from "./partner-config-manifest"
import { kSavedConfigVersion } from "./partner-config-service"

const settingLabel = (name: string) =>
  isPartnerSettingName(name) ? `"${kPartnerSettings[name].description}"` : "one of this config's settings"

type PageLocation = Pick<Location, "href" | "hostname" | "pathname">

function describe(warning: PinnedVersionWarning) {
  switch (warning.kind) {
    case "unsupported": return "This CODAP version doesn't support partner configs."
    case "configVersion": return `This CODAP version doesn't accept config version ${warning.version}.`
    case "missingSetting": return `This CODAP version doesn't support ${settingLabel(warning.name)}, so it's ignored.`
    case "otherType":
      return `This CODAP version reads ${settingLabel(warning.name)} differently, so it's ignored.`
  }
}

interface IProps {
  location: PageLocation
  id: PartnerConfigId
  // the saved config's settings; without them (a config the page can't read) no version can be checked
  settings?: Record<string, unknown>
  dirty: boolean
  // controls placed after Copy link, ahead of the notes line
  after?: React.ReactNode
}

export function LinkActions({ location, id, settings, dirty, after }: IProps) {
  const [tag, setTag] = useState("")
  const [status, setStatus] = useState("")
  // a pinned-version warning holds for the tag and the saved settings it was checked against
  const [warnings, setWarnings] = useState<{ checked: string, list: string[] }>()
  const pinnable = getPageEnvironment(location) === "production" && settings !== undefined
  const pinnedTag = pinnable ? tag.trim() : ""
  const link = getCopyLinkUrl(location, id, pinnedTag)
  const checkKey = `${pinnedTag} ${JSON.stringify(settings)}`
  const latestCheckKey = useRef(checkKey)
  latestCheckKey.current = checkKey
  const shownWarnings = !dirty && warnings?.checked === checkKey ? warnings.list : undefined

  const copy = async (url: string) => {
    setWarnings(undefined)
    try {
      await navigator.clipboard.writeText(url)
      setStatus(`Link copied: ${url}`)
    }
    catch {
      setStatus(`Couldn't copy. The link is ${url}`)
    }
  }

  const handleCopy = async () => {
    if (!link) return
    if (pinnable && pinnedTag) {
      const checked = checkKey
      setStatus("Checking that version…")
      const found = await getPinnedVersionWarnings(pinnedTag, kSavedConfigVersion, settings)
      if (latestCheckKey.current !== checked) {
        setStatus("")
        return
      }
      if (found.length) {
        setStatus("")
        setWarnings({ checked, list: found.map(describe) })
        return
      }
    }
    await copy(link)
  }

  return (
    <>
      <a className={`button${dirty ? " disabled" : ""}`} href={dirty ? undefined : getOpenUrl(location, id)}
        target="_blank" rel="noopener noreferrer" aria-disabled={dirty} data-testid="partner-config-open">
        Open in CODAP
      </a>
      {pinnable &&
        <label className="version-field">CODAP version
          <input type="text" value={tag} placeholder="latest" data-testid="partner-config-version"
            aria-describedby={pinnedTag && !isValidVersionTag(pinnedTag) ? "partner-config-version-flag" : undefined}
            onKeyDown={e => { if (e.key === "Enter") e.preventDefault() }}
            onChange={e => setTag(e.target.value)} />
        </label>}
      <button type="button" disabled={dirty || !link} data-testid="partner-config-copy-link" onClick={handleCopy}>
        Copy link
      </button>
      {after}
      <div className="toolbar-notes">
        {dirty && <p className="field-note">Save to open or copy the latest changes.</p>}
        {pinnedTag && !isValidVersionTag(pinnedTag) &&
          <p id="partner-config-version-flag" className="field-flag" role="alert">
            A version starts with a letter or digit and has only letters, digits, . and -.
          </p>}
        {shownWarnings && <div className="warning-box" role="alert">
          <p className="warning-lead">{`CODAP ${pinnedTag} can't show all of this config:`}</p>
          <ul>{shownWarnings.map((w, i) => <li key={i}>{w}</li>)}</ul>
          <button type="button" data-testid="partner-config-copy-anyway" onClick={() => link && copy(link)}>
            Copy anyway
          </button>
          <button type="button" data-testid="partner-config-copy-cancel" onClick={() => setWarnings(undefined)}>
            Cancel
          </button>
                          </div>}
        <p className="status" role="status">{status}</p>
      </div>
    </>
  )
}
```

`LinkActions` renders a fragment so its controls join the toolbar's flex row; `after` places Save after Copy link and ahead of the notes line.

Tests (jsdom has no `navigator.clipboard`, so the tests define one): the picker lists names in order, shows "Pick a config…" or "No configs yet", and calls `onSelect` with the picked resource; the create form focuses Name, refuses blank or whitespace-only fields with both flags tied to their inputs and no `onCreate`, trims what it sends, and shows an alert when `onCreate` rejects; on a staging page there is no version field and Copy link copies `getOpenUrl`'s address and says so; on a production page with tag `3.3.0` and a matching manifest it copies the pinned link; with a manifest lacking a used setting the warning box shows "CODAP 3.2.5 can't show all of this config:" and nothing is copied until "Copy anyway"; Cancel closes it; two settings the version lacks that this page doesn't know give two warning lines and no duplicate-key error; an invalid tag disables Copy link with the rule shown; with `dirty` both Open and Copy link are disabled with the note; a warning is shown only for the tag and saved settings it was checked against, so it hides (with its Copy anyway) once the tag or the saved settings change or the form is dirty, and a check that finishes after the tag changed neither warns nor copies; without `settings` (the unreadable view) there is no version field and Copy link copies Open's address.

---

### Config editor: load, edit, save, duplicate and delete

**Summary**: R14 to R18, R21 to R24, R26, R38. The editor of the picked config, wired to `PartnerConfigService`: the sticky toolbar, name and description, the grouped settings, saving with the image replace order (for the logo and any other `image` setting, each upload tracked under its setting), and the unsaved-changes guard.

**Files affected**:
- `v3/src/partner-config/config-editor.tsx`, `config-editor.test.tsx`
- `v3/src/test/mock-partner-settings-registry.ts`: `mockRegistryWith`, the registry with sample settings added, which this test and the form, service and setting-field tests use for their sample settings.
- `v3/src/partner-config/partner-config-form.test.ts`, `partner-config-service.test.ts`, `setting-field.test.tsx`: their sample settings move onto `mockRegistryWith`.

**Estimated diff size**: about 900 lines: the editor, its tests and the registry mock, plus the three tests moved onto the mock

`config-editor.tsx` (new):

```tsx
import { ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react"
import { PartnerEnvironment } from "../models/partner-settings/partner-environment"
import { isObject } from "../models/partner-settings/partner-setting-values"
import {
  kPartnerSettingGroups, kPartnerSettingNames, kPartnerSettings, PartnerSettingGroup, PartnerSettingName
} from "../models/partner-settings/partner-settings-registry"
import { LinkActions } from "./link-actions"
import {
  canSave, draftFromConfig, getConfigRules, getImageFiles, getNameFlags, IConfigDraft, settingsFromDraft,
  stableStringify
} from "./partner-config-form"
import { errorText, LoadedConfig, PartnerConfigResource, PartnerConfigService } from "./partner-config-service"
import { SettingField } from "./setting-field"

type PageLocation = Pick<Location, "href" | "hostname" | "pathname">

// a save writes the name and description trimmed
const isRenamed = (draft: IConfigDraft, saved: IConfigDraft) =>
  draft.name.trim() !== saved.name.trim() || draft.description.trim() !== saved.description.trim()

interface IProps {
  service: PartnerConfigService
  environment: PartnerEnvironment
  location: PageLocation
  resource: PartnerConfigResource
  onDirtyChange: (dirty: boolean) => void
  onRenamed: (resource: PartnerConfigResource) => void
  onDuplicated: (copy: PartnerConfigResource, logoFailed: boolean) => void
  onDeleted: (resource: PartnerConfigResource) => void
  registerDiscard: (discard: () => Promise<void>) => void
}

export function ConfigEditor(props: IProps) {
  const { service, environment, location, resource, onDirtyChange, onRenamed, onDuplicated, onDeleted,
    registerDiscard } = props
  const [loaded, setLoaded] = useState<LoadedConfig>()
  const [saved, setSaved] = useState<IConfigDraft>()
  const [draft, setDraft] = useState<IConfigDraft>()
  // uploads the saved config doesn't name yet, by the image setting each was chosen for; a ref, since uploads
  // and saves finish after renders that didn't see each other
  const pendingUploads = useRef<Partial<Record<PartnerSettingName, string>>>({})
  // while a save runs: the image files it writes, and uploads replaced or discarded meanwhile that it may be writing
  const saving = useRef<{ files: Set<string>, replaced: string[] }>()
  const [status, setStatus] = useState("")
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  const [revealCount, setRevealCount] = useState(0)
  // uploads on their way; Delete is disabled until they finish, since it lists the folder's files before
  // deleting the record
  const [uploading, setUploading] = useState(0)
  // the latest choice of file for each image setting, so only that choice's upload is used
  const latestUploads = useRef<Partial<Record<PartnerSettingName, number>>>({})

  // the app keys the editor by config id, so this loads once, from the config as it was when picked
  const initialResource = useRef(resource)
  useEffect(() => {
    let current = true
    const { id, name, description } = initialResource.current
    service.load(id).then(result => {
      if (!current) return
      setLoaded(result)
      const initial = draftFromConfig(name, description, result.status === "ok" ? result.settings : {})
      setDraft(initial)
      setSaved(initial)
    }).catch(e => { if (current) setError(`${errorText(e)}.`) })
    return () => { current = false }
  }, [service])

  // dirty when saving would write something new, so a change undone by hand isn't one; a config with no
  // config.json yet always is, so Save can write it
  const dirty = useMemo(() => !!draft && !!saved && (loaded?.status === "missing" || isRenamed(draft, saved) ||
    stableStringify(settingsFromDraft(draft)) !== stableStringify(settingsFromDraft(saved))), [draft, saved, loaded])
  useEffect(() => onDirtyChange(dirty), [dirty, onDirtyChange])
  useEffect(() => {
    if (!dirty) return
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault() }
    window.addEventListener("beforeunload", warn)
    return () => window.removeEventListener("beforeunload", warn)
  }, [dirty])

  const discard = useCallback(async () => {
    for (const file of Object.values(pendingUploads.current)) {
      if (!file) continue
      if (saving.current?.files.has(file)) saving.current.replaced.push(file)
      else await service.deleteFile(resource, file).catch(() => undefined)
    }
  }, [resource, service])
  useEffect(() => registerDiscard(discard), [discard, registerDiscard])
  // once the editor closes it has nothing left to confirm or discard, and an upload still on its way is deleted
  const closed = useRef(false)
  useEffect(() => () => {
    closed.current = true
    onDirtyChange(false)
    registerDiscard(() => Promise.resolve())
  }, [onDirtyChange, registerDiscard])

  // the toolbar gets a bottom border once it is stuck under the header, which is when this marker scrolls past
  // the toolbar's sticky top; that top follows the header's height, so it is read on every check
  const stickMarker = useRef<HTMLDivElement>(null)
  const toolbarRef = useRef<HTMLDivElement>(null)
  const [stuck, setStuck] = useState(false)
  const ready = !!loaded && !!draft
  useEffect(() => {
    const marker = stickMarker.current
    const toolbar = toolbarRef.current
    if (!marker || !toolbar) return
    const check = () => setStuck(marker.getBoundingClientRect().top < parseFloat(getComputedStyle(toolbar).top))
    check()
    window.addEventListener("scroll", check, { passive: true })
    window.addEventListener("resize", check)
    return () => {
      window.removeEventListener("scroll", check)
      window.removeEventListener("resize", check)
    }
  }, [ready])

  if (error && !draft) return <section className="config-editor"><p role="alert">{error}</p></section>
  if (!loaded || !draft || !saved) return <section className="config-editor"><p role="status">Loading…</p></section>

  const setValue = (name: PartnerSettingName, value: unknown) =>
    setDraft(d => d && { ...d, values: { ...d.values, [name]: value } })
  const nameFlags = getNameFlags(draft)
  const rules = getConfigRules(draft.values)
  const unknownNames = Object.keys(draft.unknown)
  const savedSettings = settingsFromDraft(saved)

  const upload = async (name: PartnerSettingName, file: File) => {
    const ticket = (latestUploads.current[name] ?? 0) + 1
    latestUploads.current = { ...latestUploads.current, [name]: ticket }
    setUploading(n => n + 1)
    let stored: string
    try {
      stored = await service.uploadLogo(resource, file)
    }
    finally {
      setUploading(n => n - 1)
    }
    // an upload the author has since closed the config on, or chosen another file over, is never used
    if (closed.current || latestUploads.current[name] !== ticket) {
      await service.deleteFile(resource, stored).catch(() => undefined)
      return
    }
    const replaced = pendingUploads.current[name]
    pendingUploads.current = { ...pendingUploads.current, [name]: stored }
    setDraft(d => {
      if (!d) return d
      const image = d.values[name]
      const alt = isObject(image) && typeof image.alt === "string" ? image.alt : ""
      return { ...d, values: { ...d.values, [name]: { file: stored, alt } } }
    })
    if (replaced && saving.current?.files.has(replaced)) saving.current.replaced.push(replaced)
    else if (replaced) await service.deleteFile(resource, replaced).catch(() => undefined)
  }

  const save = async () => {
    setBusy(true); setStatus("Saving…"); setError("")
    const handled = pendingUploads.current
    saving.current = { files: getImageFiles(draft.values), replaced: [] }
    try {
      if (isRenamed(draft, saved)) {
        await service.rename(resource, draft.name.trim(), draft.description.trim())
        onRenamed({ ...resource, name: draft.name.trim(), description: draft.description.trim() })
      }
      await service.saveSettings(resource, settingsFromDraft(draft))
      // once the saved config no longer names them: the images it replaced and any uploads it dropped
      const kept = getImageFiles(draft.values)
      for (const file of new Set([...getImageFiles(saved.values), ...Object.values(handled)])) {
        if (file && !kept.has(file)) await service.deleteFile(resource, file).catch(() => undefined)
      }
      // an upload that finished during the save is still pending
      pendingUploads.current = Object.fromEntries(Object.entries(pendingUploads.current)
        .filter(([name, file]) => handled[name as PartnerSettingName] !== file))
      setSaved(draft)
      setLoaded({ status: "ok", settings: settingsFromDraft(draft) })
      setStatus("Saved.")
    }
    catch (e) {
      setStatus(""); setError(`Saving failed: ${errorText(e)}. Your changes are still here.`)
      // nothing names an upload replaced during a failed save
      for (const file of saving.current?.replaced ?? []) {
        await service.deleteFile(resource, file).catch(() => undefined)
      }
    }
    finally {
      saving.current = undefined
      setBusy(false)
    }
  }

  const duplicate = async () => {
    if (dirty && !window.confirm("You have unsaved changes. Duplicate the saved config anyway?")) return
    setBusy(true); setStatus("Duplicating…"); setError("")
    try {
      const { copy, logoFailed } = await service.duplicate(resource)
      onDuplicated(copy, logoFailed)
    }
    catch (e) {
      setStatus("")
      setError(`Duplicating failed: ${errorText(e)}. Reload the page before trying again, in case the copy was made.`)
    }
    finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    if (!window.confirm(`Delete "${resource.name}"? Its link will stop applying partner settings.`)) return
    setBusy(true); setStatus("Deleting…"); setError("")
    try {
      await service.remove(resource)
      onDeleted(resource)
    }
    catch (e) {
      setStatus(""); setError(`Deleting failed: ${errorText(e)}. The config is still here; try again.`)
      setBusy(false)
    }
  }

  const renderToolbar = (linkActions: ReactNode) => (
    <div ref={toolbarRef} className={`editor-toolbar${stuck ? " stuck" : ""}`} data-testid="partner-config-toolbar">
      <p className="config-id">Config id <code data-testid="partner-config-id">{resource.id}</code></p>
      <button type="button" disabled={busy || uploading > 0} onClick={remove} className="danger"
        data-testid="partner-config-delete">
        Delete
      </button>
      <span className="toolbar-gap" aria-hidden="true" />
      <button type="button" disabled={busy} onClick={duplicate} data-testid="partner-config-duplicate">
        Duplicate
      </button>
      {linkActions}
      <div className="toolbar-notes">
        <p className="status" role="status">{status}</p>
        {error && <p className="field-flag" role="alert">{error}</p>}
      </div>
    </div>
  )

  if (loaded.status === "unreadable") {
    return (
      <section className="config-editor" aria-label={`Editing ${resource.name}`}>
        {renderToolbar(<LinkActions location={location} id={resource.id} dirty={false} />)}
        <h2>{resource.name}</h2>
        <p>{resource.description}</p>
        <p role="alert">
          {"This config's file isn't one this page can edit (it isn't JSON, or isn't a config version this " +
            "CODAP accepts). You can still open, duplicate or delete it."}
        </p>
      </section>
    )
  }

  const saveControls = (
    <>
      <span className="toolbar-gap" aria-hidden="true" />
      {dirty && <span className="unsaved-tag" data-testid="partner-config-unsaved">Unsaved changes</span>}
      <button type="submit" disabled={busy || !dirty} data-testid="partner-config-save">Save</button>
    </>
  )

  return (
    <section className="config-editor" aria-label={`Editing ${resource.name}`}>
      <form noValidate onSubmit={e => {
        e.preventDefault()
        if (!dirty) return
        if (canSave(draft)) { save() }
        else { setRevealCount(n => n + 1); setStatus(""); setError("Fix the flagged fields to save.") }
      }}>
        <div ref={stickMarker} className="stick-marker" aria-hidden="true" data-testid="partner-config-stick-marker" />
        {renderToolbar(<LinkActions location={location} id={resource.id} settings={savedSettings} dirty={dirty}
          after={saveControls} />)}
        <div className="editor-header">
          <label htmlFor="partner-config-name">Name</label>
          <input id="partner-config-name" value={draft.name} data-testid="partner-config-name"
            aria-describedby={nameFlags.name ? "partner-config-name-flag" : undefined}
            onChange={e => setDraft({ ...draft, name: e.target.value })} />
          {nameFlags.name && <p id="partner-config-name-flag" className="field-flag" role="alert">{nameFlags.name}</p>}
          <label htmlFor="partner-config-description">Description</label>
          <input id="partner-config-description" value={draft.description} data-testid="partner-config-description"
            aria-describedby={nameFlags.description ? "partner-config-description-flag" : undefined}
            onChange={e => setDraft({ ...draft, description: e.target.value })} />
          {nameFlags.description &&
            <p id="partner-config-description-flag" className="field-flag" role="alert">{nameFlags.description}</p>}
          {loaded.status === "missing" &&
            <p className="field-note">This config has no saved settings yet; saving writes them.</p>}
        </div>

        {(Object.keys(kPartnerSettingGroups) as PartnerSettingGroup[]).map(group => {
          // a document list editor is tall, so it comes after the section's simpler fields
          const isList = (name: PartnerSettingName) => Number(kPartnerSettings[name].type === "documents")
          const names = kPartnerSettingNames.filter(name => kPartnerSettings[name].group === group)
            .sort((a, b) => isList(a) - isList(b))
          if (!names.length) return null
          const storageErrors = group === "storage" ? rules.errors : []
          const storageErrorIds = storageErrors.map((_, i) => `partner-config-storage-error-${i}`)
          const documentWarnings = group === "documents" ? rules.warnings : []
          return (
            <section key={group} className="settings-group" aria-labelledby={`partner-config-group-${group}`}
              data-testid={`partner-config-group-${group}`}>
              <h3 id={`partner-config-group-${group}`}>{kPartnerSettingGroups[group]}</h3>
              {names.map(name =>
                <SettingField key={name} name={name} value={draft.values[name]} onChange={v => setValue(name, v)}
                  environment={environment} configId={resource.id} onUpload={upload} revealCount={revealCount}
                  ruleIds={storageErrorIds} />)}
              {storageErrors.map((e, i) =>
                <p key={e} id={storageErrorIds[i]} className="field-flag" role="alert">{e}</p>)}
              {documentWarnings.map(w => <p key={w} className="field-warning">{w}</p>)}
            </section>
          )
        })}

        {unknownNames.length > 0 &&
          <p className="field-note">
            {unknownNames.length === 1
              ? "This config has 1 setting this CODAP version doesn't use; it's kept as is."
              : `This config has ${unknownNames.length} settings this CODAP version doesn't use; they're kept as is.`}
          </p>}

      </form>
    </section>
  )
}
```

The app keys the editor by config id, so the load effect runs once per config, reading the config as it was when picked through a ref.

Tests (service replaced by a jest mock object; `window.confirm` spied): the toolbar is marked stuck once the marker above it scrolls past the toolbar's sticky top, rechecked on scroll and resize; picking loads with the service and shows id, name and description; sections render in `kPartnerSettingGroups` order with the documents list after the label; a flagged value leaves Save enabled while dirty, and pressing it reveals held messages and "Fix the flagged fields to save." without calling the service; both hides without a label shows the error in File storage, and adding a label lets Save save; the documents warnings show in Documents and don't block; Save calls `rename` only when the name or description changed, then `saveSettings` with exactly the omitted-unset settings, unknown ones included; a logo replace calls `uploadLogo`, then `saveSettings`, then `deleteFile(old)` in that order, and a failed save leaves the old file and keeps the new upload in the draft; an upload that is removed before a save is deleted by that save, along with the saved logo; a loaded logo whose file name fails CODAP's rule (`config.json`) is never deleted, by Remove or Replace; with a sample second `image` setting added in the test, an upload to it sets that setting and leaves the logo alone, a second upload to it deletes the first, and Save writes both and then deletes only that setting's replaced file; the "Unsaved changes" tag shows while dirty, and goes away when a change is undone by hand (a box checked and unchecked, a name typed and erased), since dirty compares what a save would write; closing the editor reports it clean and registers a no-op discard, so after deleting a dirty config, picking another asks nothing; an upload that finishes after the editor closed is deleted; of two overlapping uploads to one setting the earlier is deleted; alt text typed while an upload runs is kept; an upload that finishes during a save stays pending, and one a running save is writing, if replaced meanwhile, is kept as the saved file when the save succeeds and deleted when it fails; a saved upload is no longer pending; an upload discarded while a save writing it runs is kept if the save succeeds and deleted if it fails; the page asks the browser to confirm leaving only while dirty; Save pressed while an older upload is still being deleted writes the newer one; Duplicate and Delete clear an earlier error; a failed save reads "Saving failed: The portal answered 500. Your changes are still here."; Duplicate confirms when dirty; Delete calls `remove` only after confirm and keeps the config on failure; the `missing` note; the `unreadable` view with the toolbar first, the config's name and description, its message, and a failed Delete's error; the markup copy's name shows literally; the unknown-settings note counts settings without naming them.

---

### The page's entry, build, shell and styles

**Summary**: R1, R4, R5, R7 to R10, R33, R37, R38. The page builds and runs: the webpack entry and both HTML outputs, the stylesheet, the `require-testid` lint rule extended to the page, and the app: refusal under `?token-service-url=`, sign-in, the admin check, the header, `?config=` and history, and the empty states.

**Files affected**:
- `v3/webpack.config.js`, `v3/eslint.config.mjs`
- `v3/eslint-rules/codap-require-testid.cjs`: its header comment says the rule covers `v3/src/components/**`; it names `v3/src/partner-config/**` too.
- `v3/src/partner-config/partner-config.html`, `partner-config.tsx`, `partner-config-app.tsx`, `partner-config-app.test.tsx`, `partner-config.scss`

**Estimated diff size**: ~520 lines (~363 code, ~157 tests)

```diff
diff --git a/v3/eslint.config.mjs b/v3/eslint.config.mjs
--- a/v3/eslint.config.mjs
+++ b/v3/eslint.config.mjs
@@ -267,8 +267,8 @@ export default [
     }
   },
   {
-    files: ["src/components/**/*.{ts,tsx}"],
-    ignores: ["src/components/**/*.test.{ts,tsx}"],
+    files: ["src/components/**/*.{ts,tsx}", "src/partner-config/**/*.{ts,tsx}"],
+    ignores: ["src/components/**/*.test.{ts,tsx}", "src/partner-config/**/*.test.{ts,tsx}"],
     plugins: {
       codap: { rules: { "require-testid": codapRequireTestid } }
     },
diff --git a/v3/webpack.config.js b/v3/webpack.config.js
--- a/v3/webpack.config.js
+++ b/v3/webpack.config.js
@@ -109,6 +109,13 @@ module.exports = (env, argv) => {
       favicon: 'src/public/favicon.ico',
       chunks: ['partner-lms-demo'],
     }),
+    // the partner config authoring page; see docs/partner-settings.md
+    new HtmlWebpackPlugin({
+      filename: 'partner-config.html',
+      template: 'src/partner-config/partner-config.html',
+      favicon: 'src/public/favicon.ico',
+      chunks: ['partner-config'],
+    }),
     ...(DEPLOY_PATH ? [new HtmlWebpackPlugin({
       filename: "index-top.html",
       template: "src/index.html",
@@ -123,6 +130,13 @@ module.exports = (env, argv) => {
       favicon: 'src/public/favicon.ico',
       publicPath: `../${DEPLOY_PATH}`,
       chunks: ['partner-lms-demo'],
+    }), new HtmlWebpackPlugin({
+      // released one folder below the top level, in partner-config/ and partner-config-staging/
+      filename: 'partner-config-top.html',
+      template: 'src/partner-config/partner-config.html',
+      favicon: 'src/public/favicon.ico',
+      publicPath: `../${DEPLOY_PATH}`,
+      chunks: ['partner-config'],
     })] : []),
     // Test harness for embedded mode - only included in dev builds
     ...(devMode ? [new HtmlWebpackPlugin({
@@ -220,6 +234,7 @@ module.exports = (env, argv) => {
     entry: {
       main: './src/index.tsx',
       'partner-lms-demo': './src/partner-lms-demo/partner-lms-demo.ts',
+      'partner-config': './src/partner-config/partner-config.tsx',
     },
     mode: 'development',
     output: {
```

`partner-config.html` (new):

```html
<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Partner Configurations</title>
  </head>
  <body>
    <div id="partner-config-app"></div>
  </body>
</html>
```

`partner-config.tsx` (new):

```tsx
import { createRoot } from "react-dom/client"
import { PartnerConfigApp } from "./partner-config-app"
import "./partner-config.scss"

createRoot(document.getElementById("partner-config-app") as HTMLElement).render(<PartnerConfigApp />)
```

`partner-config-app.tsx` (new):

```tsx
import { ReactNode, useCallback, useEffect, useRef, useState } from "react"
import CODAPLogo from "../assets/cfm/codap-logo.nosvgr.svg"
import { isValidPartnerConfigId, PartnerEnvironment } from "../models/partner-settings/partner-environment"
import { ConfigEditor } from "./config-editor"
import { ConfigPicker, CreateConfigForm } from "./config-list"
import {
  FirebaseJwtSource, isPortalAdmin, PortalRefusedError, startSignIn, takeSignInReply
} from "./partner-config-auth"
import { getPageEnvironment, hasTokenServiceUrlParam } from "./partner-config-environment"
import { byName, errorText, PartnerConfigResource, PartnerConfigService } from "./partner-config-service"

type AppState =
  | { kind: "refused" }
  | { kind: "signedOut", error?: string }
  | { kind: "checking" }
  | { kind: "notAdmin" }
  | { kind: "ready", service: PartnerConfigService }

// the picked config, in the page's address so a reload or a bookmark returns to it
const kConfigParam = "config"
// sign-in drops the address's query (the portal matches the return address exactly), so the picked config waits here
const kReturnConfigKey = "partner-config-return-config"

function getConfigParam(search: string) {
  const id = new URLSearchParams(search).get(kConfigParam)
  return isValidPartnerConfigId(id) ? id : undefined
}

function configAddress(location: Pick<Location, "pathname">, id?: string) {
  return id ? `${location.pathname}?${kConfigParam}=${id}` : location.pathname
}


const kExpiredMessage = "Your sign-in has expired. Please sign in again."
const notYoursMessage = (id: string) => `Config ${id} isn't one of your configs.`

/*
 * Reads the portal's reply to a sign-in, if the address holds one, and checks that the author is an admin.
 * `onExpired` runs when the portal later refuses the access token, while the author is working; any other
 * failure to get a token-service JWT fails only the action that needed it.
 */
async function startSession(environment: PartnerEnvironment, location: Location, onExpired: () => void
): Promise<AppState> {
  const reply = takeSignInReply(location)
  if (!reply) return { kind: "signedOut" }
  const returnConfig = sessionStorage.getItem(kReturnConfigKey)
  sessionStorage.removeItem(kReturnConfigKey)
  if (isValidPartnerConfigId(returnConfig)) {
    window.history.replaceState(null, "", configAddress(location, returnConfig))
  }
  if ("error" in reply) return { kind: "signedOut", error: reply.error }
  try {
    if (!await isPortalAdmin(environment, reply.accessToken)) return { kind: "notAdmin" }
  }
  catch (e) {
    const error = e instanceof PortalRefusedError
      ? kExpiredMessage : `Checking your portal account failed: ${errorText(e)}.`
    return { kind: "signedOut", error }
  }
  const jwt = new FirebaseJwtSource(environment, reply.accessToken)
  const getJwt = () => jwt.get().catch(error => {
    if (error instanceof PortalRefusedError) onExpired()
    throw error
  })
  return { kind: "ready", service: new PartnerConfigService(environment, getJwt) }
}

interface IProps {
  location?: Location
}

export function PartnerConfigApp({ location = window.location }: IProps) {
  const environment = getPageEnvironment(location)
  const refused = hasTokenServiceUrlParam(location.search)
  const [state, setState] = useState<AppState>(refused ? { kind: "refused" } : { kind: "checking" })
  // undefined until the author's configs have loaded
  const [configs, setConfigs] = useState<PartnerConfigResource[]>()
  const [selected, setSelected] = useState<PartnerConfigResource>()
  const [message, setMessage] = useState("")
  const [creating, setCreating] = useState(false)
  const dirty = useRef(false)
  const discard = useRef<() => Promise<void>>(() => Promise.resolve())
  const configsRef = useRef(configs)
  configsRef.current = configs
  // what is shown now, for requests that finish after the author may have moved on
  const selectedRef = useRef(selected)
  selectedRef.current = selected
  const creatingRef = useRef(creating)
  creatingRef.current = creating

  // the editor's toolbar sticks just under the header, whose height changes as it wraps
  const header = useRef<HTMLElement>(null)
  useEffect(() => {
    if (!header.current) return
    const observer = new ResizeObserver(([entry]) => document.documentElement.style
      .setProperty("--partner-config-header-height", `${entry.target.getBoundingClientRect().height}px`))
    observer.observe(header.current)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    if (refused) return
    let current = true
    const onExpired = () => {
      if (!current) return
      setMessage("")
      setState({ kind: "signedOut", error: kExpiredMessage })
    }
    startSession(environment, location, onExpired).then(next => { if (current) setState(next) })
    return () => { current = false }
  }, [environment, location, refused])

  const pick = useCallback((resource?: PartnerConfigResource, history: "push" | "replace" | "none" = "push") => {
    setSelected(resource)
    setCreating(false)
    setMessage("")
    const address = configAddress(location, resource?.id)
    if (history === "push") window.history.pushState(null, "", address)
    if (history === "replace") window.history.replaceState(null, "", address)
  }, [location])

  const confirmLeave = useCallback(async () => {
    if (dirty.current && !window.confirm("You have unsaved changes. Leave this config without saving?")) return false
    await discard.current()
    return true
  }, [])

  useEffect(() => {
    if (state.kind !== "ready") return
    state.service.list().then(list => {
      setConfigs(list)
      const id = getConfigParam(location.search)
      if (!id) return
      const found = list.find(c => c.id === id)
      if (found) {
        pick(found, "none")
      }
      else {
        setMessage(notYoursMessage(id))
        window.history.replaceState(null, "", configAddress(location))
      }
    }).catch(e => {
      // a refused access token has already signed the author out
      if (!(e instanceof PortalRefusedError)) setMessage(`Loading your configs failed: ${errorText(e)}.`)
    })
  }, [state, location, pick])

  useEffect(() => {
    if (state.kind !== "ready") return
    const onPopState = async () => {
      const id = getConfigParam(location.search)
      // a bare entry closes the New config form; otherwise an entry for what is shown changes nothing
      if (id === selectedRef.current?.id && !(id === undefined && creatingRef.current)) return
      if (!await confirmLeave()) {
        window.history.pushState(null, "", configAddress(location, selectedRef.current?.id))
        return
      }
      const found = configsRef.current?.find(c => c.id === id)
      pick(found, "none")
      // an entry for a config since deleted
      if (id && configsRef.current && !found) {
        setMessage(notYoursMessage(id))
        window.history.replaceState(null, "", configAddress(location))
      }
    }
    window.addEventListener("popstate", onPopState)
    return () => window.removeEventListener("popstate", onPopState)
  }, [state, location, pick, confirmLeave])

  const onDirtyChange = useCallback((value: boolean) => { dirty.current = value }, [])
  const registerDiscard = useCallback((fn: () => Promise<void>) => { discard.current = fn }, [])
  // the form has no address of its own, so it adds a history entry only when leaving a picked config
  const startCreating = () => { pick(undefined, selectedRef.current ? "push" : "none"); setCreating(true) }

  let body: ReactNode
  let picker: ReactNode
  switch (state.kind) {
    case "refused":
      body = (
        <p role="alert">{"This page doesn't run with a token-service-url parameter. Remove it from the address."}</p>
      )
      break
    case "signedOut":
      body = (
        <>
          <button type="button" className="primary" data-testid="partner-config-sign-in"
            onClick={() => {
              const id = getConfigParam(location.search)
              if (id) sessionStorage.setItem(kReturnConfigKey, id)
              else sessionStorage.removeItem(kReturnConfigKey)
              startSignIn(environment, location)
            }}>
            Sign in with the Learn Portal
          </button>
          {state.error && <p className="field-flag" role="alert">{state.error}</p>}
        </>
      )
      break
    case "checking":
      body = <p role="status">Checking your portal account…</p>
      break
    case "notAdmin":
      body = <p role="alert">This page is for Concord portal admins only.</p>
      break
    case "ready": {
      const { service } = state
      picker = configs && (
        <ConfigPicker configs={configs} selectedId={creating ? undefined : selected?.id}
          onSelect={async r => { if (r.id !== selected?.id && await confirmLeave()) pick(r) }}
          onStartCreate={async () => { if (await confirmLeave()) startCreating() }} />
      )
      if (creating) {
        body = (
          <CreateConfigForm onCancel={() => setCreating(false)} onCreate={async (name, description) => {
            const created = await service.create(name, description)
            setConfigs(list => [...list ?? [], created].sort(byName))
            if (creatingRef.current) pick(created)
          }} />
        )
      }
      else if (selected) {
        const source = selected
        const isStillShown = () => selectedRef.current?.id === source.id
        body = (
          <ConfigEditor key={selected.id} service={service} environment={environment} location={location}
            resource={selected} onDirtyChange={onDirtyChange} registerDiscard={registerDiscard}
            onRenamed={r => {
              setConfigs(list => list?.map(c => c.id === r.id ? r : c).sort(byName))
              setSelected(s => s?.id === r.id ? r : s)
            }}
            onDuplicated={(copy, logoFailed) => {
              setConfigs(list => [...list ?? [], copy].sort(byName))
              if (!isStillShown()) return
              dirty.current = false
              discard.current()
              pick(copy)
              setMessage(logoFailed ? "Duplicated, but the logo couldn't be copied." : "Duplicated.")
            }}
            onDeleted={r => {
              setConfigs(list => list?.filter(c => c.id !== r.id))
              if (!isStillShown()) return
              pick(undefined, "replace")
              setMessage(`Deleted "${r.name}".`)
            }} />
        )
      }
      else if (!configs) {
        // a failed load says so in the message line
        if (!message) body = <p role="status">Loading your configs…</p>
      }
      else {
        body = (
          <section className="config-editor">
            {configs.length
              ? <p>Pick a config from the list above, or make a new one.</p>
              : <>
                <p>{"You don't have any partner configs yet."}</p>
                <button type="button" className="primary" data-testid="partner-config-empty-new"
                  onClick={startCreating}>
                  New config
                </button>
                </>}
          </section>
        )
      }
      break
    }
  }

  return (
    <main className="partner-config-page">
      <header ref={header}>
        <img className="codap-logo" src={CODAPLogo} alt="CODAP" />
        <h1>Partner Configurations</h1>
        <span className={`environment ${environment}`}>{environment}</span>
        {picker}
      </header>
      <p className="status" role="status">{message}</p>
      {body}
    </main>
  )
}
```

`partner-config.scss` (new):

```scss
body { margin: 0; background: #f4f5f7; color: #1f2328; font-family: Arial, Helvetica, sans-serif; font-size: 14px; }
.partner-config-page { padding: 0 0 16px; > p, > button { margin-left: 16px; margin-right: 16px; } > button { margin-top: 16px; } }
.partner-config-page > .config-editor { margin: 12px 16px 0; }
header { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; padding: 10px 16px; background: #fff;
  border-bottom: 1px solid #d0d7de; position: sticky; top: 0; z-index: 1; h1 { margin: 0; font-size: 20px; } }
.codap-logo { height: 28px; width: auto; }
.config-picker { display: flex; align-items: center; gap: 8px; margin-left: auto; min-width: 0;
  label { margin: 0; } select { max-width: 50vw; padding: 5px; font: inherit; } }
.environment { padding: 2px 8px; border-radius: 10px; font-size: 12px; text-transform: uppercase;
  &.staging { background: #fff3c4; } &.production { background: #ffd6d6; } }
.config-editor { background: #fff; border: 1px solid #d0d7de; border-radius: 6px; padding: 16px; min-width: 0; }
label { display: block; margin: 12px 0 6px; font-weight: bold; }
input[type="text"], input:not([type]) { width: 100%; box-sizing: border-box; padding: 6px; border: 1px solid #8c959f;
  border-radius: 4px; font: inherit; }
code { font-weight: normal; color: #57606a; font-size: 12px; }
.setting-field { margin: 12px 0; }
.field-checkbox { font-weight: normal; margin: 6px 0; input { margin-right: 6px; } }
.field-note { color: #57606a; margin: 4px 0; }
.field-flag { color: #b3261e; margin: 4px 0; font-weight: bold; }
.field-warning { color: #8a5a00; background: #fff8e1; padding: 6px 8px; }
.logo-preview { max-height: 60px; max-width: 200px; display: block; margin: 8px 0 4px; background: #fafafa; }
.actions { display: flex; gap: 8px; align-items: center; margin-top: 16px; }
button, .button { padding: 6px 12px; border: 1px solid #8c959f; border-radius: 4px; background: #fff; font: inherit;
  cursor: pointer; color: inherit; text-decoration: none; &:disabled, &.disabled { opacity: .5; cursor: default; } }
button.primary, button[type="submit"] { background: #1a5bb8; color: #fff; border-color: #1a5bb8; }
button.danger { color: #b3261e; border-color: #b3261e; }
.warning-box { flex-basis: 100%; background: #fff8e1; padding: 8px; }
.status { color: #1a7f37; }
.settings-group { margin-top: 16px; padding: 0 12px 8px; border: 1px solid #d0d7de; border-radius: 6px;
  overflow: hidden;
  h3 { margin: 0 -12px; padding: 6px 12px; font-size: 15px; background: #eaeef2; border-bottom: 1px solid #d0d7de; }
  .setting-field { margin: 8px 0; } }
.editor-toolbar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px;
  position: sticky; top: var(--partner-config-header-height, 52px); z-index: 1; background: #fff;
  margin: -16px -16px 0; padding: 12px 16px 8px; border-radius: 6px 6px 0 0;
  .config-id { margin: 0 auto 0 0; }
  .toolbar-gap { width: 8px; }
  .version-field { display: flex; align-items: center; gap: 6px; margin: 0; font-weight: normal;
    input { width: 110px; } }
  .toolbar-notes { flex-basis: 100%; display: flex; flex-direction: column; align-items: flex-end;
    p { margin: 2px 0; } &:empty { display: none; } }
  .warning-box { align-self: stretch; } }
.field-label { font-weight: bold; margin: 12px 0 6px; }
.logo-buttons { display: flex; gap: 8px; margin-top: 8px; }
.unsaved-tag { color: #8a5a00; background: #fff3c4; border-radius: 10px; padding: 2px 8px; font-size: 12px; }
button.small { padding: 2px 8px; font-size: 12px; }
.doc-list { list-style: none; padding: 0; margin: 0; }
.doc-row { display: grid; grid-template-columns: calc(var(--depth, 0) * 18px + 22px) minmax(0, 1fr) 28% 28% 112px; gap: 4px;
  align-items: center; margin: 4px 0;
  input { min-width: 0; width: 100%; } }
.doc-kind { text-align: right; padding-right: 2px; }
.doc-folder-add { grid-column: span 2; display: flex; gap: 4px; }
.doc-buttons { display: flex; gap: 4px; justify-content: flex-end; }
.doc-header { margin-bottom: 0; font-size: 12px; font-weight: bold; color: #57606a; }
.doc-add { display: flex; gap: 8px; margin-top: 8px; }
.warning-box { .warning-lead { margin: 0 0 4px; font-weight: bold; } ul { margin: 0 0 8px; }
  button + button { margin-left: 8px; } }
.stick-marker { height: 1px; margin-top: -1px; }
.editor-toolbar.stuck { border-bottom: 1px solid #d0d7de; box-shadow: 0 2px 4px rgba(31, 35, 40, .08); border-radius: 0; }
// status regions stay rendered while empty so screen readers announce their changes; with no margin they
// take no space
.status:empty, .field-note[role="status"]:empty { margin: 0; }
```

`PartnerConfigApp` takes an optional `location` prop (default `window.location`) and passes it to `startSignIn`, `takeSignInReply` and the link functions: jsdom's `window.location.assign` can't be spied or replaced ("Cannot assign to read only property"), so tests pass a fake.

Tests (RTL, `fetch` mocked, real `sessionStorage`, a fake `location`, `ResizeObserver` stubbed): the refusal shows no button; the button stores a state, keeps `?config=` in `sessionStorage`, and goes to the portal for the environment; a matching reply with an admin user reaches the picker and restores `?config=`; a non-admin shows the admins-only message; a mismatched state shows the error and the button; an `/auth/user` that answers HTML shows "Your sign-in has expired"; a later JWT refusal (a 400 from the portal, which is what it answers for an unknown or expired token) returns to that message, while a JWT request that fails with a network error or a 500 leaves the author signed in and the action that needed it reports its failure; the address loses its hash; picking pushes `?config=<id>`, Back picks the previous config, and a canceled confirm pushes the current one back; an id that isn't one of the author's shows "Config <id> isn't one of your configs." and is removed, both on load and when Back reaches the entry of a config deleted since; while the list loads the page shows "Loading your configs…" and no picker, and a failed list shows only its error, never the empty state; the empty list shows "You don't have any partner configs yet." and its New config; Duplicate and Delete messages clear on the next pick; a rename re-sorts the dropdown; duplicating a dirty config with an unsaved upload deletes that upload.

Checks for this step: `npm run build:webpack` gives `dist/partner-config.html` loading only `assets/partner-config.<hash>.js` and its CSS, CODAP's and the mock page's HTML and script names unchanged; a `DEPLOY_PATH=version/zz/` build gives `partner-config-top.html` loading from `../version/zz/`; `oss-libraries.json` is identical to the same build without the entry (R5; a throwaway build for this spec found it so); CODAP's `index.<hash>.js` contains no `partner-config` module (grep the bundle for "Sign in with the Learn Portal"). `npm start` serves `http://localhost:8080/partner-config.html`.

---

### Release the page with production and staging

**Summary**: R2. Each workflow promotes `partner-config-top.html` with the script CODAP-1764 added.

**Files affected**:
- `.github/workflows/release-v3-production.yml`: after "Release the mock partner LMS page":
  ```yaml
      - name: Release the partner config authoring page
        env:
          VERSION: ${{ github.event.inputs.version }}
        run: >
          bash .github/scripts/release-top-page.sh ${{ env.BUCKET }} ${{ env.PREFIX }} "$VERSION"
          partner-config-top.html partner-config/index.html
  ```
- `.github/workflows/release-v3-staging.yml`: the same with `partner-config-staging/index.html`, and its header comment names `codap3.concord.org/partner-config-staging/` too.

**Estimated diff size**: ~16 lines

The script, the sparse checkout and the job permissions are already there. Checked by review and by running the script against a stub `aws` as CODAP-1764 did (copy when the page exists, delete with a notice on a 404, fail on a 403); the workflows run for real in the next regular release.

---

### Docs

**Summary**: Describe the page, and make the docs that describe it in the future tense present.

**Files affected**:
- `v3/docs/partner-settings.md`:
  - A "Partner config authoring page" section after the mock page's: where it is deployed and which environment each copy uses (a table like the mock page's: page, portal, config location, Open target); signing in (registered addresses, `npm start` on localhost, other branch builds can't sign in; `?config=` survives sign-in through `sessionStorage`), admin-only as a convenience; what it writes (`config.json` `no-cache`, logos `<uuid>.<ext>` with the long max-age, unset values left out, unknown settings kept); delete order; Copy link and the pinned-version check; that its libraries are already CODAP's through cloud-file-manager, so `oss-libraries.json` doesn't change, and that a library only the page used would appear there.
  - That every config is public: in both environments the token service lists every config's id, name and description to anyone without signing in, and every `config.json` and logo can be read publicly, so nothing in a config should identify a prospect during sales conversations. The page itself doesn't say so (R12).
  - "Adding a setting": a new setting also needs a `group`, and its `description` is its form label ("Hide …" for an on/off setting, a noun phrase otherwise), so a new setting of an existing type shows up in the form with no form code.
  - "Adding a setting": its sentence that the type names "are part of what partner config authors see" gives the reason they stay fixed as each build's settings manifest publishing them and the page's pinned-version check comparing them, since the page shows authors neither setting names nor types.
  - The future-tense sentences ("is to share", "as the authoring page is to be", "which that page is to check exactly", "is to refuse such a config") become present tense.
- `v3/doc/deploy.md`: the release paragraph names both promoted pages.

**Estimated diff size**: ~90 lines

---

## Open Questions

### RESOLVED: Judgment call: React with native elements, not Chakra or MobX
**Context**: CODAP uses Chakra UI and MobX; the mock page uses neither.
**Options considered**:
- A) React function components, native inputs, own SCSS, `useState`
- B) Chakra and MobX, like CODAP

**Decision**: A. The page is a small admin form; Chakra and MobX would add to its bundle and tie it to CODAP's theme setup for no gain, and native controls give labels and keyboard behavior for free.

### RESOLVED: Judgment call: when a new logo is uploaded
**Context**: R26 orders the replace as store, point, save, delete old. The upload can happen when the file is chosen or when Save is pressed.
**Options considered**:
- A) Upload on choose (preview from the stored file); delete the old file after the next save; delete an unsaved upload when it's replaced or abandoned
- B) Hold the file in memory and upload during Save

**Decision**: A. The preview then shows exactly what CODAP will load, and the R26 order still holds at save time. An upload abandoned by closing the tab stays as an unreferenced file in the config's folder; deleting the config removes it (R16 deletes every file).

### RESOLVED: Judgment call: Open and Copy link act on the saved config
**Context**: Neither Jira nor the requirements said what Open does with unsaved edits; CODAP reads only the saved `config.json`.
**Options considered**:
- A) Disable both while the draft is dirty, saying why
- B) Allow them, opening or copying the last saved state

**Decision**: A, confirmed by Doug at stage 8 and now in Jira. B would show the author a CODAP that doesn't match the form they're looking at.

### RESOLVED: Moving the mock page's released-page table into the shared module
**Context**: The authoring page needs the same mapping (release copy to the CODAP beside it), and `/app/staging` would otherwise be written twice.
**Options considered**:
- A) `getCodapBesidePage` in `partner-environment.ts`, used by both pages
- B) A second table in the authoring page

**Decision**: A, per the one-source-of-truth rule; the mock page's behavior and tests are unchanged apart from the import.

### RESOLVED: Where a setting's section and label come from
**Context**: Doug asked for grouped sections and for no setting names on the page, and a new setting of an existing type must still need no form code (R19).
**Options considered**:
- A) A required `group` on each registry entry, and the `description` worded as the label
- B) A group map and a label map in the form

**Decision**: A. B is form code per setting. The descriptions still read as developer descriptions, and making `group` required means a new setting can't be added without choosing one.

## Self-Review

Roles: Commit Reviewer, Test Writer, Implementer, Security Engineer, Operator. The plan's code was applied as throwaway code (the shared-module changes, the four logic modules with the form model's described functions written out, and the service), then removed. `tsc` was clean; `lint` and `lint:build` gave no errors; a throwaway suite exercising links, sign-in, the JWT refresh, the manifest check, the form model and the service passed beside the existing partner-settings and mock-page suites (9 suites, 214 tests). Each finding had one defensible fix, applied in place.

### Implementer

#### RESOLVED: `createResource` needed no cast
The plan cast the request to `CreateQuery`; `lint:build` flags it (`no-unnecessary-type-assertion`) because the literal already type-checks. Removed, and requirements.md's Technical Notes corrected.

#### RESOLVED: An identity map for the token service's environment names
`kTokenServiceEnvs` mapped `production` to `production` and `staging` to `staging`. `PartnerEnvironment` is assignable to the client's `EnvironmentName`, so the service passes the environment itself; the map is gone.

### Test Writer

#### RESOLVED: jsdom lacks three browser APIs the plan's tests assumed
Checked in jsdom: `File.prototype.arrayBuffer` is missing (the upload test failed with "file.arrayBuffer is not a function"), `window.location.assign` can't be spied ("Cannot assign to read only property"), and `navigator.clipboard` is undefined. The upload test defines `arrayBuffer` on its file; `PartnerConfigApp` takes a `location` prop so its tests pass a fake; the link tests define a clipboard.

### Security Engineer

#### RESOLVED: Copy link fell back to Open's address for an invalid tag
`getCopyLinkUrl` silently returned the latest link when a typed tag was invalid, so a caller that didn't disable the button would copy a link the author didn't ask for. It now returns `undefined`, and Copy link is disabled while it does.

### Implementer (form)

#### RESOLVED: The browser's URL validation would compete with CODAP's flags
`<input type="url">` inside a `<form>` blocks submission with the browser's own message for text it doesn't parse as a URL, while accepting `javascript:` links CODAP drops. Links use a text input with `inputMode="url"` and the form has `noValidate`, so CODAP's checks are the only ones.

### Commit Reviewer, Operator

Nothing found beyond the above. Each step compiles without the next (the logic steps import only the shared-module step's exports; the service imports the packages the first step declares, without which lint warns `no-extraneous-dependencies`; the fields, picker and editor steps come before the app that composes them). `npm install` replacing the yalc link is in the plan's preamble.

### Self-review round 1

Roles: Security Engineer, Test Writer, Implementer, Spec Consistency, WCAG Accessibility Expert, Operator, Documentation reviewer. Each finding was confirmed by reading the code and, for the editor, form, field, picker and auth cases, by a throwaway jsdom suite that failed (or showed the defect) before the fix and passed after; the suite was then deleted.

#### RESOLVED: Removing or replacing a hand-written logo could delete `config.json`
The editor deleted the saved logo's `file` without checking it, so a loaded `partnerLogo` naming `config.json` was deleted right after the save wrote it (throwaway test: `deleteFile(resource, "config.json")`). `logoFile` now returns only names that pass `isValidPartnerImageFile`.

#### RESOLVED: A JWT request that failed for any reason signed the author out
`getJwt` called `onExpired` on every failure, so a dropped connection or a portal 5xx returned to sign-in and lost unsaved changes, against R10's "only when the access token itself is refused". The portal answers a refused token with a 400 (checked against staging with a made-up token: `400`, "Cannot find AccessGrant for requested token"); `fetchPortalJson` now throws `PortalRefusedError` for a 4xx and only that signs out.

#### RESOLVED: An upload removed before saving was never deleted
Upload, then Remove logo, then Save deleted only the saved logo; the upload stayed in the folder (throwaway test). Save now deletes the saved logo and the pending upload, whichever the draft no longer names (R26).

#### RESOLVED: Duplicating past the unsaved-changes confirm kept the unsaved upload
`onDuplicated` left the config without calling `discard`, so a pending upload in the source's folder stayed (throwaway test). It now discards, as every other way of leaving does (R26).

#### RESOLVED: A failed create showed nothing
`CreateConfigForm` had no `catch`, so a rejected `onCreate` was an unhandled rejection and the form showed no message (throwaway test). It now shows an alert, which says to reload first since the resource may exist (R14's failed first write).

#### RESOLVED: The unreadable-config view hid its errors and description
It rendered no status or error line, so a failed Delete or Duplicate said nothing (throwaway test), showed no description (R14), and put the toolbar after the message (R38). It now has the toolbar first with its notes line, then the name, description and message.

#### RESOLVED: A rename left the dropdown out of order
`onRenamed` replaced the entry without sorting (R11). It now sorts by name, as create and duplicate do.

#### RESOLVED: Focus stayed at the old position after moving a document
Rows are keyed by position, so after "Move up" focus stayed on the row the item left, now holding its neighbor (throwaway test). Focus now follows the item to the same button in its new row, or its other move button at the end of the list.

#### RESOLVED: Fixed ids in the logo and documents fields, and an untied alt-text flag
The logo and documents fields used fixed DOM ids, so a second `image` or `documents` setting (which R19 says needs no form code) would duplicate them, and the alt-text input had no `aria-describedby` for "The logo needs alt text." (R33). Ids now include the setting name and the alt input carries the field's flag.

#### RESOLVED: Values written in more than one place
The logo extensions appeared in the service's map, its regex, the file input's `accept` and a message duplicated in two files; `kLogoTypes` now gives all of them. The folder-depth message hardcoded 10 beside `kMaxPartnerFolderDepth`, and the saved config version was a literal `1` in three places, with `LoadedConfig.version` never read; the form uses the constant, `kSavedConfigVersion` names the version, and the unused field is gone.

#### RESOLVED: Styles for the removed sidebar and notice
`partner-config.scss` still held `.public-notice`, `.workspace`, `.config-list` and `.link-actions`, which no element uses since the prototype review. Deleted.

#### RESOLVED: Step wording and the Docs step
The first step's lockfile diff is 2 lines, not 4 (the 4 are both files). The Docs step now also covers "Adding a setting"'s reason for fixed type names, which the page makes stale. Diff sizes are updated to the files as they now stand.

Checked and found nothing: each step still compiles without later ones (the new imports are `kSavedConfigVersion` and the logo constants from the service step, which precedes the fields and picker steps); the release YAML matches the mock page's steps; `partner-config-top.html` uses the mock page's `publicPath`; the token-service client reads `token-service-url` only from `location.search`, which R4's check covers; the sign-in `state` check, token handling and link rendering hold. With these fixes `tsc`, both lint configs and the partner-settings and mock-page suites (8 suites, 213 tests) stay clean.

### Self-review round 2

Roles: Product Manager (Kiley as author, walking Jira's criteria and R1 to R38 through the code), Edge-case Hunter (slow or failing requests at each await), Performance, Reviewer of the eventual PR, i18n and Content, Maintainer. Each finding was confirmed by a throwaway jsdom suite that rendered the app or `LinkActions` with the service stubbed and showed the defect, then passed after the fix; the suites were then deleted.

#### RESOLVED: Closing a dirty editor left the page thinking it was dirty
The editor reported dirty but never reported clean on unmount, so deleting a config with unsaved changes (or confirming past them to New config, then cancelling) made the next pick ask "You have unsaved changes. Leave this config without saving?" and rerun the closed editor's discard. The editor now reports clean and registers a no-op discard when it closes.

#### RESOLVED: An upload still on its way when the author left was never deleted
Choosing a logo and picking another config before the upload finished left the new file in the folder, unreferenced and public (R26: an abandoned upload is deleted). An upload that finishes after the editor closed is now deleted.

#### RESOLVED: Undoing a change by hand still counted as unsaved
Dirty compared the raw drafts, so checking and unchecking a box, or typing and erasing a name, kept "Unsaved changes", disabled Open and Copy link, and triggered R18's confirm. Dirty now compares the name, the description and the settings a save would write.

#### RESOLVED: The empty state showed while the list loaded, and after it failed
Before the list arrived, and after it failed, the page said "You don't have any partner configs yet." with a New config button. It now shows "Loading your configs…" with no picker, and a failed list shows only its error.

#### RESOLVED: A pinned-version warning could outlive what it was checked for
Changing the tag while a check ran showed the old tag's result under the new tag, and Copy anyway copied the new, unchecked link; a warning shown before an edit stayed, with Copy anyway enabled, while the form was dirty (against R28) and after a save changed the settings. A warning now belongs to the tag and saved settings it was checked against, shows only while they are current and the form is clean, and a check that finishes stale neither warns nor copies.

#### RESOLVED: An unreadable config passed every pinned-version check
The unreadable view passed `{}` as the settings and the check used version 1, so a pinned link to a config this page can't read copied with no warning (R30). That view now passes no settings, which hides the version field; its Copy link is Open's address (R14).

#### RESOLVED: Error messages read "Error: … 500.. Your changes are still here."
Messages were built with `String(error)` around errors whose text ends in a period. `errorText` (in the service module, beside the errors it formats) gives the message without the prefix or closing period, and every message uses it.

#### RESOLVED: Test ids held camelCase setting names, and document message ids weren't per setting
`partner-config-setting-hidePlugins` breaks the repo's lowercase kebab-case testid convention (the lint rule checks only static values), and round 1's per-setting DOM ids missed the document rows' message ids, which a second `documents` setting would duplicate. Test ids now use the kebab-cased name; the rows' ids start with the setting's prefix.

#### RESOLVED: The lint rule's header still said it covers only `src/components`
The plan extends `codap/require-testid` to `src/partner-config/` but left `codap-require-testid.cjs`'s header naming `v3/src/components/**` alone. The build step now updates that comment.

#### RESOLVED: A second `image` setting would have uploaded into the logo
R19 promises a new setting of an existing type needs no form code, but the editor's upload always wrote `partnerLogo`, tracked one pending upload and deleted only the logo's replaced file, and `duplicate` copied only the logo (a throwaway suite with a sample second `image` setting failed both ways). Raised as OPEN; Doug chose to make it per setting (2026-11-27). `onUpload` now takes the setting's name, pending uploads are kept per setting, and save, discard and `duplicate` use `getImageFiles`, the files every `image` setting names that pass CODAP's image rule; the logo's own behavior is unchanged.

Checked and found nothing: every Jira criterion and R1 to R38 traces to code or to a check after merge, except a second `image` setting (below); request counts per action (each S3 write or delete fetches its own token-service credentials, so duplicate makes three credential requests; acceptable for an admin page, and caching them would add expiry handling); the page's imports stay within the partner-settings modules (no CODAP app module reaches its bundle); user-facing strings use American spelling and consistent wording; a new setting of an existing type flows through the registry, the field map, the manifest check and the docs step, apart from the `image` handling fixed below. With these fixes `tsc`, both lint configs and the partner-settings and mock-page suites (8 suites, 213 tests) stay clean.

### Self-review round 3

Roles: Fresh-eyes Implementer (the steps in order from the spec text, with throwaway versions of the described tests), Security Engineer (second pass, from config files and token-service replies to storage writes and deletes), Release/Operator (a production build), Spec Consistency, Teacher and Student downstream. Each finding was confirmed by a throwaway jsdom test that failed before the fix and passed after; the tests were then deleted.

#### RESOLVED: Back to a deleted config's history entry showed nothing
Load `?config=A`, pick B, pick A, delete A, then Back twice: the entry still holds `?config=A`, and the page showed "Pick a config from the list above, or make a new one." with A's id left in the address and no message (R37). The popstate handler now does what loading does: "Config <id> isn't one of your configs." and the id removed. The message is one function used by both.

#### RESOLVED: A created config's id was used unchecked
`list` drops resources with malformed ids, but `create` wrote `config.json` and the app pushed `?config=<id>` for whatever id the token service returned (R3: only well-formed ids). `create` now rejects, before writing, when the id fails `isValidPartnerConfigId`.

#### RESOLVED: The logo and documents fields' test ids were the same for every setting
Round 2 made the simple fields' test ids per setting, but the logo field's (`partner-config-logo-upload`, …), the documents field's Add buttons and its rows' (`partner-config-document-0-name`) were fixed, so a second `image` or `documents` setting would repeat them. `SettingField` now passes each field a `testId` (`partner-config-setting-<kebab name>`) that starts all of its test ids.

#### RESOLVED: Two unknown settings gave a pinned-version warning with duplicate React keys
A config holding two settings this page doesn't know (written by a newer page) gets the same sentence for each from a version that lacks them, and the list was keyed by sentence: React logged "Encountered two children with the same key". Keyed by position now; the two lines stay, one per setting.

Checked and found nothing: each step compiles in order and its described tests are writable (throwaway versions of the JWT refresh, the create, popstate, link and field tests; the JWT test fails when the expiry check is removed); a `DEPLOY_PATH=version/zz/` production build with and without the page gives the same `oss-libraries.json` (323 entries), the same CODAP and mock page HTML and script names, `partner-config.html` and `partner-config-top.html` loading only `partner-config.<hash>.js` and its CSS (the top copy from `../version/zz/`), CODAP's logo resolved at run time through webpack's automatic public path, and no page code in CODAP's scripts; the page's script is 386 KB minified; the deploy action gives branch builds a max-age of 0 and version folders a year, so a branch's `partner-config.html` is never stale; every storage key comes from the token service's `publicPath` plus a name that is either `config.json`, a generated `<uuid>.<ext>`, or one that passes CODAP's image rule, so no config value can reach another folder; a config the page saves applies in CODAP as the form showed it, since nothing flagged can be saved. With these fixes `tsc`, both lint configs and the partner-settings and mock-page suites (8 suites, 213 tests) stay clean.

## Prototype Review

On 2026-11-27 the plan was built as a prototype and run on the dev server, with Playwright faking the staging and production portals (sign-in, admin, expired), both token services, both buckets (including production's 403 for a missing file) and pinned-version manifests, and serving the page at its production address. Doug reviewed it in the browser. His decisions, all folded into the code above and into requirements.md, and the Jira changes he approved, are in Jira's CODAP-1760:

- Header bar with a config dropdown and New config instead of a sidebar list; CODAP's small logo; title "Partner Configurations"; "Sign in with the Learn Portal".
- No public-config notice anywhere (Jira's criterion removed).
- Settings grouped into Branding, Documents, File storage and Hidden features, with gray header strips and reduced padding; labels are the registry descriptions, reworded as labels; no setting names on the page; within a section a document list comes after the simpler fields; no dividers between settings.
- The demo storage field's "empty means off" moved into its help note.
- The picked config is in the address (`?config=<id>`), survives sign-in and reload, and Back and Forward move between configs.
- The toolbar sits on the config id row, sticks under the header (bordered only while stuck), and orders Delete · Duplicate · Open in CODAP · Copy link · Unsaved changes · Save.
- The document tree has column headings, "+ document" and "+ folder" on each folder's row, one Add pair at the bottom, and no box of its own; the logo uses an "Upload logo…" button.
- A newly added document's messages wait until focus leaves its row or Save is pressed; Save stays enabled while dirty and reveals them.
- Labels get space below them; empty states and post-action messages were tidied.

Cleaned before it was copied here: lint errors fixed, the four `exhaustive-deps` disables replaced by effects with their real dependencies (the editor reads its starting config through a ref, since it is keyed by id), an access token refused mid-session now returns to sign-in (R10), and the name, description, new-config and document messages are tied to their inputs (R33).
