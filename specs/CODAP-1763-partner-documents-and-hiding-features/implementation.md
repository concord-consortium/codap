# Implementation Plan: Partner Documents and Hiding Features

**Jira**: https://concord-consortium.atlassian.net/browse/CODAP-1763
**Requirements Spec**: [requirements.md](requirements.md)
**Status**: **In Development**

## Implementation Plan

The branch sits on CODAP-1762's branch, which owns the exact pin to CFM `2.4.0-pre.0`; this story changes no dependency or lockfile. Until CODAP-1762's pin commit exists, build and test against the yalc link of CFM-25's build (`yalc link`, never `yalc add`), and commit nothing yalc makes. Take the steps in order. The second edits the same file and test file as the first and uses the `getPartnerSetting` import the first adds; the other code steps stand alone, and the docs step describes all of them.

### Partner documents, hidden storage options and the demo storage tab

**Summary**: Move CFM's provider list into an exported `getProviders()` that reads the partner settings: the partner's documents in place of Example Documents (R1 to R4), Google Drive and local files left out when hidden (R5, R6), and the demo storage tab first among the storage options (R10). Pass `ui.importDialog.hideLocalFile` when local files are hidden (R6). Add the "Partner Documents" string. With no partner settings the list is exactly today's.

**Files affected**:
- `v3/src/lib/cfm/use-cloud-file-manager.ts`: `getProviders()`, `isGoogleDriveAvailable()`, `getDocumentsProvider()`; the init effect uses them and passes the import option.
- `v3/src/utilities/translation/lang/en-US.json5`: `V3.Partner.documentsLabel`.
- `v3/src/lib/cfm/use-cloud-file-manager.test.tsx`: `getProviders` tests and one hook test.

**Estimated diff size**: ~200 lines (about 70 code, 130 tests).

`en-US.json5`, in the `V3.Partner.*` group CODAP-1762 added:

```json5
    "V3.Partner.termsOfUse": "Partner Terms of Use",
    "V3.Partner.termsOfUseNamed": "%{partnerName} Terms of Use",
    "V3.Partner.documentsLabel": "Partner Documents",
```

`use-cloud-file-manager.ts`, imports:

```ts
import {
  CFMAppOptions, CFMProviderOptions, CloudFileManager, CloudFileManagerClientEvent
} from "@concord-consortium/cloud-file-manager"
...
import { getPartnerLogo, getPartnerTerms } from "../../models/partner-settings/partner-branding"
import { getPartnerSetting } from "../../models/partner-settings/partner-settings"
```

New functions, after `getMenuBar`:

```ts
function isGoogleDriveAvailable() {
  const { protocol, hostname } = document.location
  return !!process.env.GOOGLE_DRIVE_APP_ID &&
    (protocol === "https:" || hostname === "localhost" || hostname === "127.0.0.1")
}

// partner documents open from `#file=partner:<name>` links, so `#file=examples:` never reaches one
function getDocumentsProvider(): CFMProviderOptions {
  const partnerDocuments = getPartnerSetting("partnerDocuments")
  if (partnerDocuments) {
    return {
      name: "readOnly",
      displayName: getPartnerSetting("partnerDocumentsLabel") ?? t("V3.Partner.documentsLabel"),
      urlDisplayName: "partner",
      json: partnerDocuments
    }
  }
  return {
    name: "readOnly",
    displayName: t("DG.fileMenu.provider.examples.displayName"),
    urlDisplayName: "examples",
    src: codapResourcesUrl("example-documents/index.json"),
    alphabetize: false
  }
}

// CFM fixes its providers at init, so partner settings that hide or add one apply only at startup
export function getProviders(): Array<CFMProviderOptions | string> {
  const partnerStorageDemoLabel = getPartnerSetting("partnerStorageDemoLabel")
  return [
    getDocumentsProvider(),
    ...(partnerStorageDemoLabel ? [{ name: "placeholderStorage", displayName: partnerStorageDemoLabel }] : []),
    ...(isGoogleDriveAvailable() && !getPartnerSetting("hideGoogleDrive")
      ? [{
          name: "googleDrive",
          mimeType: "application/json",
          clientId: process.env.GOOGLE_DRIVE_CLIENT_ID,
          apiKey: process.env.GOOGLE_DRIVE_API_KEY,
          appId: process.env.GOOGLE_DRIVE_APP_ID
        }]
      : []),
    {
      name: "lara",
      patch: true,
      patchObjectHash(obj) {
        return obj.guid || JSON.stringify(obj)
      },
      logLaraData(obj) {
        handleLogLaraData(obj as unknown as Record<string, unknown>)
      }
    },
    {
      name: "documentStore",
      displayName: "Concord Cloud",
      deprecationPhase: 3,
      patch: true,
      patchObjectHash(obj) {
        return obj.guid || JSON.stringify(obj)
      }
    },
    ...(getPartnerSetting("hideLocalFile") ? [] : ["localFile"]),
    ...(DEBUG_CFM_LOCAL_STORAGE ? ["localStorage"] : [])
  ]
}
```

The provider objects keep today's options exactly; only their keys lose the quotes some had. The array type-checks as `Array<CFMProviderOptions | string>`, `lara`'s `logLaraData` and `documentStore`'s `deprecationPhase` included (checked with `build:tsc` against CFM-25's build).

In `initCfm`, the `ui` options gain the import option, `providers: getProviders()` replaces the inline list, and the Google Drive splice after `_options` is deleted:

```ts
      ui: {
        menuBar: getMenuBar(cfm),
        menuAnchorIcon: FileMenuIcon,
        menuAnchorName: t("V3.fileMenu.fileMenuName"),
        menu: getFileMenuConfig(cfm),
        clientToolBarPosition: "top",
        ...(getPartnerSetting("hideLocalFile") ? { importDialog: { hideLocalFile: true } } : {})
      },
      ...
      providers: getProviders(),
```

**Tests** (`use-cloud-file-manager.test.tsx`), a new `describe("getProviders")` placed after the existing `describe("useCloudFileManager")` blocks (the log-forwarding test depends on being first to render the hook), with `afterEach` clearing settings and restoring `process.env.GOOGLE_DRIVE_APP_ID`, deleting the key when it was unset (assigning `undefined` to a `process.env` key stores the string `"undefined"`, which turns Google Drive on for every later test):

- with no settings: the names and display names are today's (`readOnly` "Example Documents" with `urlDisplayName: "examples"` and the `example-documents/index.json` `src`, `lara`, `documentStore`, `"localFile"`), and no `placeholderStorage`.
- `partnerDocuments` and `partnerDocumentsLabel`: `readOnly` with the label, `urlDisplayName: "partner"`, `json` equal to the documents, and no `src`.
- `partnerDocuments` alone: labeled "Partner Documents".
- `partnerDocumentsLabel` alone, and `partnerDocuments: []`: Example Documents as with no settings.
- `hideLocalFile`: no `"localFile"`; every other entry unchanged.
- with `process.env.GOOGLE_DRIVE_APP_ID` set (jsdom's origin is `http://localhost`): `googleDrive` second; with `hideGoogleDrive` too, no `googleDrive`.
- `partnerStorageDemoLabel`, with `GOOGLE_DRIVE_APP_ID` set: `{ name: "placeholderStorage", displayName: <label> }` second, and the whole list is documents, demo tab, `googleDrive`, `lara`, `documentStore`, `"localFile"`.
- `partnerName` alone: the same list as with no settings.

And one hook test in the existing `describe("useCloudFileManager partner logo")` (renamed `"useCloudFileManager partner settings"`, whose `renderMenuBar` helper becomes an `initCfm` that also returns the CFM), so CFM itself accepts what CODAP passes: with documents, a demo label and `hideLocalFile` applied, `cfm.client.state.availableProviders` names are `readOnly`, `placeholderStorage`, `lara`, `interactiveApi`, `documentStore` (no `localFile`), `cfm.client.providers.partner` is the read-only provider, and `cfm.client.appOptions.ui.importDialog` is `{ hideLocalFile: true }`; without settings `importDialog` is undefined.

---

### Hide Share and "Shared view..." from the File menu

**Summary**: `getFileMenuConfig` leaves out the Share entry and the Revert submenu's "Shared view..." when `hideShare` is on (R7). The setting is read inside the function, so the menu rebuilt on a language change keeps it (R9). Export the function for tests.

**Files affected**:
- `v3/src/lib/cfm/use-cloud-file-manager.ts`: `getFileMenuConfig` exported, reads `hideShare`.
- `v3/src/lib/cfm/use-cloud-file-manager.test.tsx`: File menu tests.

**Estimated diff size**: ~80 lines.

```ts
export function getFileMenuConfig(cfm: CloudFileManager) {
  const hideShare = getPartnerSetting("hideShare")
  return [
    { name: t('DG.fileMenu.menuItem.newDocument'), action: 'newFileDialog', icon: FileNewIcon },
    ...
    {
      name: t('DG.fileMenu.menuItem.revertTo'), icon: FileRevertIcon,
      items: [
        { name: t('DG.fileMenu.menuItem.revertToOpened'), action: 'revertToLastOpenedDialog',
          icon: FileRecentlyOpenedStateIcon },
        ...(hideShare
          ? []
          : [{ name: t('DG.fileMenu.menuItem.revertToShared'), action: 'revertToSharedDialog',
              icon: FileSharedViewIcon }])
      ]
    },
    'separator',
    { name: t('DG.fileMenu.menuItem.saveDocument'), action: 'saveFileAsDialog', icon: FileSaveIcon },
    { name: t('DG.fileMenu.menuItem.copyDocument'), action: 'createCopy', icon: FileMakeACopyIcon },
    ...(hideShare
      ? []
      : [{
          name: t('DG.fileMenu.menuItem.share'), icon: FileShareIcon,
          items: [
            { name: t('DG.fileMenu.menuItem.shareGetLink'), action: 'shareGetLink',
              icon: FileGetLinkToSharedViewIcon },
            { name: t('DG.fileMenu.menuItem.shareUpdate'), action: 'shareUpdate', icon: FileUpdateSharedViewIcon },
          ]
        }]),
    { name: t('DG.fileMenu.menuItem.renameDocument'), action: 'renameDialog', icon: FileRenameIcon }
  ]
}
```

**Tests**, `describe("getFileMenuConfig")`, with a helper that lists each entry's name and its submenu's actions:

- no settings: today's entries, Share with `shareGetLink` and `shareUpdate`, Revert with `revertToLastOpenedDialog` and `revertToSharedDialog`.
- `hideShare`: no Share entry, Revert with only `revertToLastOpenedDialog`; every other entry unchanged.
- language change: with `hideShare` on, call `getMenuBar(cfm).languageMenu.onLangChanged("es")` with `cfm.client.replaceMenu` mocked; the menu it passes has no Share entry and its entries are in Spanish (so the menu was rebuilt). Reset with `gLocale.setCurrent("en-US")` afterward.

---

### Hide the Plugins button

**Summary**: The tool shelf leaves out `<PluginsButton>` when `hidePlugins` is on (R8). The shelf's keyboard navigation reads its buttons from the DOM, so nothing else changes.

**Files affected**:
- `v3/src/components/tool-shelf/tool-shelf.tsx`
- `v3/src/components/tool-shelf/tool-shelf.test.tsx`

**Estimated diff size**: ~35 lines.

```tsx
import { getPartnerSetting } from "../../models/partner-settings/partner-settings"
...
      <Flex className="tool-shelf-component-buttons">
        {tileButtons}
        {!getPartnerSetting("hidePlugins") && <PluginsButton />}
      </Flex>
```

`ToolShelf` is already an `observer`, and the setting is fixed before it renders.

**Tests:** the file mocks `PluginsButton` as `() => null`; make it `() => <div data-testid="mock-plugins-button"/>`, a `div` so the shelf's button-based keyboard tests are unaffected (all 13 still pass with it). Add `describe("Tool shelf partner settings")`: the mock renders without settings, and is absent with `hidePlugins` on. Its `afterEach` clears the settings inside `act()`, since the shelf is still mounted then and re-renders.

---

### Hide the graph's "Add background image" item

**Summary**: With `hideLocalFile` on, the camera menu leaves out "Add background image", whose Import dialog would offer only the URL tab, which this item can't use (R6).

**Files affected**:
- `v3/src/components/graph/components/camera-menu-list.tsx`
- `v3/src/components/graph/components/camera-menu-list.test.tsx` (new)

**Estimated diff size**: ~70 lines.

```tsx
import { getPartnerSetting } from "../../../models/partner-settings/partner-settings"
...
        : getPartnerSetting("hideLocalFile")
          ? null
          : <MenuItem data-testid="add-background-image" onAction={addBackgroundImage}>
              {t("DG.DataDisplayMenu.addBackgroundImage")}
            </MenuItem>
```

**Tests** (new file): render `CameraMenuList` inside `InspectorPanel` and `InspectorMenu` (as `inspector-panel.test.tsx` does, with its `ResizeObserver` mock) with no tile, so the graph has no background image; open the menu with its button.

- no settings: "Add background image" (`add-background-image`) and "Export PNG image" (`export-png-image`) show.
- `hideLocalFile`: `add-background-image` is absent and `export-png-image` still shows.

As with the tool shelf, `afterEach` clears the settings inside `act()`.

---

### Document where the settings show

**Summary**: Extend `partner-settings.md`'s "Where partner settings show" with this story's settings (R16).

**Files affected**:
- `v3/docs/partner-settings.md`

**Estimated diff size**: ~25 lines.

Add these rows to the table, after `partnerTermsUrl`:

| Setting | Shown |
| --- | --- |
| `partnerDocuments` | The Open dialog's document tab, in place of Example Documents, under `partnerDocumentsLabel` or "Partner Documents". Opens from `#file=partner:<name>`; on a partner link with documents, `#file=examples:` finds no provider. |
| `partnerDocumentsLabel` | That tab's label; ignored without documents. |
| `partnerStorageDemoLabel` | A demo storage tab (the cloud-file-manager's `placeholderStorage`), the first storage tab in the Open, Save and export dialogs, so Save and export open on it unless the open document came from another storage tab. It saves nothing, and the cloud-file-manager never saves to it automatically. |
| `hideGoogleDrive` | Hides Google Drive in the Open, Save and export dialogs. |
| `hideLocalFile` | Hides local files in the Open, Save and export dialogs, the Import dialog's local-file tab, and the graph's "Add background image" item. |
| `hideShare` | Hides the File menu's Share entry and the Revert submenu's "Shared view...". |
| `hidePlugins` | Hides the Plugins button. |

Replace the sentence after the table, "Partner text is rendered only as React text or attribute values.", with:

> Partner text is rendered only as React text or attribute values, or passed to the cloud-file-manager as an option value. The cloud-file-manager shows document and folder names and descriptions as text, but passes the documents label and the demo storage label through its own translation function first, so a label containing `%{...}`, or equal to one of its `~` string keys, isn't shown as written.

And this paragraph after the table's existing welcome-view paragraph:

> Hiding is a convenience, not a lock. Dropping a file or a URL, plugin links (`di=`), the Web Page tile and the plugin API all still work, and removing `?partner=` gives regular CODAP. A `#file=` link naming a hidden storage option shows the cloud-file-manager's "no provider" message. CODAP applies a config as it is: one that hides Google Drive and local files without a demo label gets Save and export dialogs with no tabs. The partner config authoring page is to refuse such a config.

The registry's descriptions (`partner-settings-registry.ts`) already say this, so they don't change.

## Verification

- `npm run build:tsc`, `npm run lint` and `npm run lint:build`.
- Jest: `use-cloud-file-manager.test.tsx`, `tool-shelf.test.tsx`, `camera-menu-list.test.tsx`, then the full suite.
- On the dev server with the yalc link, `?partner=QrXXPTPCttyaWzII6app`: R1, R2, R4, R6, R7, R8, R10, R11 as requirements.md's Verification of assumptions did with throwaway code; `?partner=iKPvX8SvXTlMFsdSBrWn` for R3 and R14.
- On the branch build (after CODAP-1762's pin lets it push): R5 (Google Drive keys), R12's Share check (a scratch config with `hideShare` off), and R15's side-by-side checks. R4 without documents, R9 in the browser, R12's New and Make a copy, and R13 run on the dev server (requirements.md, Verification of assumptions).

## Requirements coverage

| Requirement | Step | Checked by |
| --- | --- | --- |
| R1 documents listed and opened | Providers | `getProviders` test; dev server |
| R2 label, "Partner Documents" | Providers (string) | `getProviders` tests |
| R3 no documents keeps Example Documents | Providers | `getProviders` tests; markup copy |
| R4 `#file=partner:` key | Providers | `getProviders` and hook tests; dev server |
| R5 hide Google Drive | Providers | `getProviders` test; branch build |
| R6 hide local files, Import tab, background image | Providers; Background image | `getProviders`, hook and camera menu tests |
| R7 hide Share and "Shared view..." | File menu | `getFileMenuConfig` tests |
| R8 hide Plugins | Plugins button | tool shelf tests |
| R9 hidden after a language change | File menu | language-change test |
| R10 demo tab | Providers | `getProviders` and hook tests; dev server |
| R11 exports show the demo tab; empty dialogs without it | none (CFM-25); Docs | dev server |
| R12 New, Make a copy, Share keep `?partner=` | none (CFM) | dev server for New and Make a copy; branch build with a scratch config for Share |
| R13 hiding is a convenience | none | dev server |
| R14 config text as text | none (CFM-25) | markup copy |
| R15 unchanged without a config | every step | each step's no-settings test; side-by-side |
| R16 documentation | Docs | review |

Every step traces to a requirement; none adds behavior the requirements don't ask for.

## Verification of the plan

The steps' code and tests were applied as written to this worktree (with CFM-25's build linked), checked, and removed:

- `build:tsc` clean; `lint` and `lint:build` report no errors on the changed files.
- The three touched test files: 37 tests pass (the `getProviders`, `getFileMenuConfig`, hook, tool shelf and camera menu tests above included). Full Jest: 455 suites and 5665 tests pass, 1 suite and 15 tests skipped.
- Dev server, `?partner=QrXXPTPCttyaWzII6app`: no Plugins button on the tool shelf; a new graph's camera menu has no "Add background image" and still has "Export PNG image", which opens "Export File As ..." with only the "Example Partner Classroom" tab.
- After stage 8 moved the demo tab first, a throwaway test gave CFM `readOnly`, `placeholderStorage` and `"localFile"` in that order: `availableProviders` kept the order, and `autoProvider("save")` returned nothing, so the demo tab's position can't make it a save target.
- Self-review round 2 rebuilt every step from this file's text, with the planned tests written out: type check clean, `lint` and `lint:build` clean on all six files, 37 tests pass. Eleven mutations each failed at least one planned test: partner documents ignored, the `partner` key set to `examples`, the "Partner Documents" default dropped, local files or Google Drive not hidden, the demo tab moved last, the import option always passed, "Shared view..." or Share kept with `hideShare`, the Plugins button kept, and "Add background image" kept.
- The code diff is 147 lines in `use-cloud-file-manager.ts`, 9 in `camera-menu-list.tsx`, 4 in `tool-shelf.tsx` and 1 in `en-US.json5`, within the steps' estimates.

## Open Questions

<!-- Implementation-focused questions only. Requirements questions go in requirements.md. -->

### RESOLVED: Judgment call: extract `getProviders()` rather than test through the hook
**Context**: The providers are built inline in the init effect, with Google Drive spliced in afterward.
**Options considered**:
- A) Test through `renderHook`, reading `cfm.client.state.availableProviders`.
- B) Extract a pure `getProviders()` and test its output, plus one hook test that CFM accepts it.

**Decision**: B. Google Drive needs keys in `process.env` and a real Google provider to construct; a pure function tests the list without it, and the one hook test still catches CFM rejecting a provider (an "Unknown provider" alert) or the `partner` key not registering.

### RESOLVED: Judgment call: pass the import option only when local files are hidden
**Context**: R15 says regular CODAP is unchanged.
**Options considered**:
- A) Always pass `importDialog: { hideLocalFile: <boolean> }`.
- B) Pass it only when `hideLocalFile` is on.

**Decision**: B. CFM's options are then byte-for-byte today's without a config.

### RESOLVED: Judgment call: one step for every CFM option
**Context**: Documents, the two hidden providers, the demo tab and the import option could be separate commits.
**Options considered**:
- A) One commit per setting.
- B) One commit for everything CFM receives at init.

**Decision**: B. All of it is one list built in one function, about 70 lines of code; splitting would make each commit restructure the same array.

## Self-Review

Roles: Commit Reviewer, Test Writer, Senior Engineer, Operator, WCAG Accessibility Expert. Each step was built and run as written (see Verification of the plan).

### Test Writer

#### RESOLVED: Restoring `GOOGLE_DRIVE_APP_ID` as planned broke the later `getProviders` tests
The plan restored the key with `process.env.GOOGLE_DRIVE_APP_ID = appId`. With the key unset, Node stores the string `"undefined"`, which is truthy, so after the Google Drive test every later test saw `googleDrive` in the list: three tests failed when the plan was built. The `afterEach` now deletes the key when it was unset; with that, all 37 tests pass.

### Commit Reviewer

#### RESOLVED: The plan called the steps independent
The File menu step uses the `getPartnerSetting` import the providers step adds, and both edit the same test file's imports, so the File menu step doesn't compile on its own. The introduction now says to take the steps in order and which ones stand alone.

### Self-review round 1

Roles: Code Reviewer (CODAP conventions), Comment Auditor, Documentation Reviewer, Edge-case Hunter, Spec Consistency. The plan's code was rebuilt in round 0 and on the dev server since; this round checked claims against CFM-25's built code with a throwaway Jest test, then removed it.

#### Edge-case Hunter

##### RESOLVED: CFM runs the documents label and the demo label through its translation function
CFM's provider dialog labels each tab `tr(provider.displayName)`, and the placeholder tab's message is `tr('~PLACEHOLDER_STORAGE.MESSAGE', { label: tr(provider.displayName) })` (CFM-25's `provider-tabbed-dialog-view` and `placeholder-storage-tab-view`). `tr` looks the text up as a translation key and replaces `%{name}` with a variable, or with `'** UNKNOWN KEY: name **` when there is none. CODAP-1758's validation accepts both forms, so a config label isn't always shown literally. Checked with CFM-25's built `translate` in a throwaway test: `Grade 5 %{unit} lessons` passes validation and shows as `Grade 5 '** UNKNOWN KEY: unit ** lessons`; `~PROVIDER.LOCAL_FILE` shows as "Local File"; the demo message with the label `Lab %{label}` reads "Files saved to Lab '** UNKNOWN KEY: label ** would appear here." Nothing becomes markup, and document and folder names and descriptions are rendered directly (`file-dialog-tab-view`), so R14's safety holds; only these two labels can differ from what the author typed. Example Documents' own label goes through the same `tr` today. Options:
- A) Accept and document it: `partner-settings.md` and R14 say a label containing `%{...}`, or equal to one of the cloud-file-manager's `~` string keys, isn't shown as written. No code change.
- B) CODAP-1758's validation also rejects `%{` in the two labels (or in all partner text). Changes a merged story's contract and the authoring page's rules.
- C) CFM-25 stops translating `displayName` when the app gives one. Changes CFM-25 (unpublished) and every app's tab labels, since apps such as CODAP pass translated `~` keys today.

Decision: A (Doug, after round 1). The forms are unlikely in a real label, the effect is cosmetic, and B and C reach into other stories. R14 states the limitation, and the docs step's replacement sentence says it in `partner-settings.md`.

#### Spec Consistency

##### RESOLVED: The coverage table still sent R12 and R13 to the branch build
After the local checks, Verification said R13 and R12's New and Make a copy run on the dev server, but the coverage table still listed both under "branch build". The table now matches: R13 on the dev server; R12's New and Make a copy on the dev server and Share on the branch build with a scratch config.

#### Documentation Reviewer

##### RESOLVED: The planned hide rows read as "Shown"
`partner-settings.md`'s table under "Where partner settings show" has the columns "Setting" and "Shown". The planned rows for the four hide settings named only the surfaces ("Google Drive in the Open, Save and export dialogs."), which reads as where Google Drive shows. Each now starts with "Hides".

##### RESOLVED: The docs' "Partner text is rendered only as React text" would no longer cover every partner value
That sentence follows the table. This story's labels, names and descriptions reach the screen through CFM, not CODAP's React, so the sentence would no longer describe all partner text. The docs step now replaces it with one that names CFM and states the `%{` limitation above.

#### Comment Auditor

##### RESOLVED: The import option's comment was a cross-file note with an unclear "it"
The planned comment on the `importDialog` line ("the graph's Add background image item, which needs a local file, is hidden with it") describes `camera-menu-list.tsx`, which can change without this file noticing, and "it" could be the option or local files. R6, the docs table and the camera menu step already record the pairing, so the comment is deleted.

### Self-review round 2

Roles: Implementer (built the plan from this file's text), Test Writer (mutations), Localization Reviewer, Downstream (CODAP-1760, CODAP-1764). The plan's code and tests were rebuilt and removed; see Verification of the plan.

#### Downstream

##### RESOLVED: The planned docs said the authoring page refuses such a config, in the present tense
The docs step's paragraph ended "so the authoring page refuses such a config". The authoring page doesn't exist until CODAP-1760, and `partner-settings.md` describes it in the future tense ("is meant to be shared with the partner config authoring page", "which that page is to check exactly"). The "so" also made CODAP's behavior the reason for the page's rule, when the rule comes from the authoring story. The sentence now reads "The partner config authoring page is to refuse such a config."

##### RESOLVED: Round 1's decision leaned on an authoring-page warning no story owns
Option A said "the authoring page (CODAP-1760) can warn". CODAP-1760's acceptance criteria (read from Jira) warn about a label without documents and documents without a label, and nothing about `%{` or `~` labels. Option A no longer mentions a warning, and requirements.md's Out of Scope lists one, noting that CODAP-1760 doesn't include it.

Checked, nothing found: the new `V3.Partner.documentsLabel` string falls back to English in other languages until POEditor supplies them (`translate.ts` falls back to `translations.en`); every planned test fails under a mutation of the behavior it covers.

### Self-review round 3

Roles: Teacher and Student, WCAG Accessibility Expert, Security Engineer, Documentation Reviewer (prose elsewhere that this story makes stale). The plan's code was reapplied on the dev server for one check, then removed.

#### Teacher and Student

##### RESOLVED: With the demo tab first, Save and export open on the tab that can't save
CFM's tabbed dialog opens on its first tab (`tabbed-panel-view.tsx`, `selectedTabIndex` defaults to 0) unless the open document belongs to another provider (`provider-tabbed-dialog-view.tsx`). Stage 8 put the demo tab first, so on a config that sets a demo label and leaves local files or Google Drive shown, File > Save..., Export case data and the image exports all open on "Files saved to <label> would appear here. Saving isn't available in this demo.", and the student has to pick Local File or Google Drive to actually save. Checked on the dev server with the plan's code, the test config, and local files kept shown by a throwaway switch: Save opened with "Example Partner Classroom" selected and "Local File" second. The Open dialog is unaffected: the document list stays first. A config that hides both storage options, the case the demo tab exists for, has only the demo tab either way.
- A) Keep the demo tab first, as decided at stage 8, and accept that Save and export open on it whenever other storage is shown. R10 and the docs row already say so.
- B) Move the demo tab after the other storage options (the draft's original order): Save and export open on Google Drive or Local File when shown, and on the demo tab when they're hidden.

Decision: A (Doug, after round 3; the round recommended B). The demo tab stays first. R10 and the docs row state that Save and export open on it whenever other storage is shown.

#### Documentation Reviewer

##### RESOLVED: R10 and the docs row said a dialog never preselects the demo tab
R10 said "a dialog preselects a tab only when it holds the open document", and the planned docs row said the cloud-file-manager "never chooses it on its own". The dialog selects its first tab by default (above), so both were wrong for Save and export. R10 now says CFM never saves to it automatically, and that Save and export open on it when other storage is shown; the docs row says the same.

Checked, nothing found:
- Hiding the Plugins button removes the target of the feature tour's Plugins step (`feature-tour-config.ts`) and of a plugin's tour step on `toolShelf.plugins` (`doc/plugin-tour-api.md`). Both tour paths skip a step whose element is missing (`tour-manager.ts`, `isShowable`), and the plugin tour doc already says so.
- Security: a `#file=partner:<name>` link naming no partner document gets CFM's "Unable to load" alert with the name, the same path `#file=examples:` has today (CFM-27 covers that alert); the `partner` key adds no new route.
- Accessibility: the Save and export dialogs' tab list and focus come from CFM-25; the demo tab adds a tab with a text label and a Cancel button.
- Cypress specs open documents with `#file=examples:...` without `?partner=`, so they're unaffected.

