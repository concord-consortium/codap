# Partner Documents and Hiding Features

**Jira**: https://concord-consortium.atlassian.net/browse/CODAP-1763
**Repo**: https://github.com/concord-consortium/codap
**Implementation Spec**: [implementation.md](implementation.md)
**Status**: **In Development**

## Overview

On a partner link (`?partner=<config id>`), CODAP's Open dialog lists the partner's own documents in place of Example Documents, a demo storage tab can stand in for the partner's platform, and the partner can hide Google Drive, local files, Share and the Plugins button. Hiding is a convenience, not a lock. Without a partner config CODAP is unchanged.

## Project Owner Overview

Concord is building a partner-branded CODAP for publishers ("Partner CODAP, powered by Concord"). CODAP-1758 defined the partner settings, CODAP-1759 loads a partner's config from a `?partner=` link, and CODAP-1762 shows the partner's logo, name and terms link. This story uses the remaining seven settings so a publisher's students start from the publisher's materials and see fewer features they don't need: the Open dialog lists the partner's documents under the partner's label, and the partner can hide Google Drive, local files, Share and the Plugins button.

For demos, a partner config can also turn on a placeholder tab named for the partner's platform (for example "Example Partner Classroom"), first among the storage tabs in the Open, Save and export dialogs, so a partner version that hides every other storage option still has somewhere to point. It saves nothing and says so. Hiding guides students rather than restricting them: drag and drop, plugin links and the plugin API still work, and removing `?partner=` from the link gives regular CODAP.

## Background

**Partner settings and configs.** CODAP-1758 added `v3/src/models/partner-settings/`: a registry of ten settings, validators, and a store read with `getPartnerSetting(name)`. CODAP-1759 (on its own branch, below CODAP-1762's) loads `config.json` for `?partner=<20-character id>` before CODAP renders, waiting behind the splash screen for up to 5 seconds, and applies an accepted config with `partnerSettings.applyConfig(id, settings)`. CODAP-1762 (stacked directly below this story) added `partner-branding.ts` and reads its settings when CFM initializes. `v3/docs/partner-settings.md` describes all three.

This story uses seven settings:

| Setting | Value after validation | Used for |
| --- | --- | --- |
| `partnerDocuments` | a non-empty list in CFM's read-only format: documents `{ name, url, description? }` with absolute `https:` links, folders `{ name, type: "folder", children }` with inline children only, at most 10 levels; an empty list, or one whose items were all dropped, is unset | the Open dialog's document list |
| `partnerDocumentsLabel` | non-blank text with no `<` or `>` | that tab's label |
| `partnerStorageDemoLabel` | non-blank text with no `<` or `>`; unset means off | the demo storage tab |
| `hideGoogleDrive`, `hideLocalFile`, `hideShare`, `hidePlugins` | JSON `true` or `false` | hiding |

Validation drops anything that fails, so this story never sees markup or a bad link in a partner value.

**CFM's providers.** `useCloudFileManager` (`v3/src/lib/cfm/use-cloud-file-manager.ts`) gives CFM its `providers` once, at init: the read-only provider (`name: "readOnly"`, labeled "Example Documents", `urlDisplayName: "examples"`, its list loaded from `src`, `codap-resources/example-documents/index.json`), `lara`, `documentStore`, `"localFile"`, and Google Drive, spliced in second only when the build has Google Drive keys and runs over https or on localhost (local dev builds have no keys, so Google Drive shows only on deployed builds). CFM registers each provider under its name and its `urlDisplayName`, and opens `#file=<key>:<name>` links through that key; a key it doesn't know shows "Could not open the specified document because an appropriate provider is not available." With the `json` option in place of `src`, the read-only provider uses the given list as is: no base URL, so links must be absolute (validation already requires that), and document hosts need CORS.

**CFM-25** (on its own branch, `2.4.0-pre.0`, built into this worktree through a yalc link until it is on npm) adds two things this story uses: a `placeholderStorage` provider, turned on by `{ name: "placeholderStorage", displayName: <label> }` in `providers`, whose tab in the Open, Save and export dialogs shows "Files saved to `<label>` would appear here. Saving isn't available in this demo." with only a Cancel button (no load, resave or autosave), and the app option `ui.importDialog.hideLocalFile`, which leaves the Import dialog with only its URL tab.

**File menu.** `getFileMenuConfig` builds the File menu: New, Open..., Close, Import..., Revert (a submenu: "Recently opened state..." and "Shared view...", which Jira calls "Revert to shared view"), Save..., Make a copy, Share (a submenu: "Get link to shared view..." and "Update shared view..."), Rename.... CODAP rebuilds it on every language change (`onLangChanged` calls `cfm.client.replaceMenu(getFileMenuConfig(cfm))`).

**Keeping `?partner=`.** CFM opens New and Make a copy in a new tab at `getCurrentUrl()` (`origin + pathname + search`, plus `#new` or `#copy=`), and builds the share link from the same, so all three keep the page's query, `?partner=` included. CODAP strips only `dashboard`, `sample` and `tableOnly` from the address (`removeDevUrlParams`).

**Tool shelf.** `tool-shelf.tsx` renders the tile buttons and then `<PluginsButton>` in one group; its keyboard navigation reads the buttons from the DOM, so a missing button leaves no gap.

**Graph background image.** `camera-menu-list.tsx`'s "Add background image" opens CFM's Import dialog and reads `data.file.object`. The URL tab calls back with `{ url, via }`, so with only the URL tab the item would throw.

**Exports.** "Export case data" (`ruler-menu-list.tsx`) and the graph and map image exports (`camera-menu-list.tsx`, `save-image-menu-list.tsx`) call `cfm.client.saveSecondaryFileAsDialog`, whose dialog shows the providers with the export capability: local files, Google Drive and, from CFM-25, the placeholder provider.

**Drops and links that stay.** Dropping a `.codap` file calls CFM's `openLocalFileWithConfirmation`, which reads the file without the local-file provider, and dropping a CSV or a URL goes through CODAP's own import helpers (`use-import-helpers.ts`), so none of them depends on the providers this story removes.

**Test configs.** The staging test config `QrXXPTPCttyaWzII6app` sets every setting: documents label "Example Partner Lessons"; documents "Mammals" (named like one of Concord's examples) at the top level, folder "Unit 1" holding "Roller Coasters" and folder "Lesson 1 extras" holding "Getting started", each with a description and a link to the matching example on `codap-resources.s3.amazonaws.com`; demo label "Example Partner Classroom"; and all four hide settings on. Its markup copy `iKPvX8SvXTlMFsdSBrWn` starts every text value with `<img src=x onerror=alert(1)>`, so validation drops its documents label, demo label and every document and folder (their names fail), leaving only its terms link and the four hide settings.

## Requirements

### Partner documents

- **R1.** When the config has documents, the Open dialog's read-only tab lists the partner's documents (names, descriptions shown on hover, folders) in place of Example Documents, and opening one opens that document, at any folder depth. *Verify:* a unit test of the provider options CODAP gives CFM (the `json` list, no `src`); on the dev server or branch build, the test config's tab lists Mammals and Unit 1, and Getting started (two folders down) opens.
- **R2.** The tab is labeled with `partnerDocumentsLabel`, or "Partner Documents" when the config has documents and no label. "Partner Documents" is a new translation string with a `V3.` key. Like "Example Documents" today, the label is set when CODAP starts and doesn't change with the language. *Verify:* unit tests with documents and a label, and documents with no label; the string is in `en-US.json5`.
- **R3.** With no documents (unset, an empty list, or a list whose items were all dropped), Example Documents stays exactly as today, label and all, and `partnerDocumentsLabel` is ignored. A folder whose own items were all dropped stays in the list, empty (CODAP-1758), so a list holding only such a folder counts as having documents. *Verify:* unit tests with a label and no documents, and with `partnerDocuments: []`; the markup copy shows Example Documents.
- **R4.** Partner documents open from `#file=partner:<name>` links. On a partner link whose config has documents, `#file=examples:<name>` shows CFM's "no provider" message rather than a partner document of the same name; `partner` is no other provider's key. *Verify:* the unit test of R1 checks `urlDisplayName: "partner"`; on the dev server, `?partner=QrXXPTPCttyaWzII6app#file=partner:Getting%20started` opens Getting started and `#file=examples:Mammals` shows the "no provider" message.

### Hiding

- **R5.** `hideGoogleDrive` leaves Google Drive out of CFM's providers, so it is absent from the Open, Save and export dialogs. *Verify:* a unit test of the providers with Google Drive keys set, with the setting on and off; on the branch build (which has Google Drive keys), each dialog with the setting on and off.
- **R6.** `hideLocalFile` leaves local files out of CFM's providers (absent from the Open, Save and export dialogs), passes CFM's `ui.importDialog.hideLocalFile` so the Import dialog shows only its URL tab, and hides the graph's "Add background image" menu item. *Verify:* unit tests of the providers and the import option, and of the graph's camera menu, with the setting on and off; each dialog by hand.
- **R7.** `hideShare` leaves out the File menu's whole Share entry with its two items, and "Shared view..." from the Revert submenu, which keeps "Recently opened state...". *Verify:* a unit test of the File menu with the setting on and off.
- **R8.** `hidePlugins` hides the Plugins button on the tool shelf; the other buttons and keyboard navigation along the shelf are unchanged. *Verify:* a tool shelf test with the setting on and off.
- **R9.** Each hide setting works on its own, and each stays in effect after a language change (the File menu is rebuilt then, and the rebuilt menu still leaves Share out). *Verify:* the unit tests set one setting at a time; a test that the language menu's rebuilt File menu still has no Share entry.

### Demo storage tab

- **R10.** When the config sets `partnerStorageDemoLabel`, CODAP adds CFM's `placeholderStorage` provider with the label as its display name, as the first storage option (after the document list, before Google Drive and local files), so its tab shows first among the storage tabs in the Open, Save and export dialogs. CFM never saves to it automatically: it has no automatic capability (`autoProvider` picks only `'auto'` providers). A dialog opens on its first tab unless the open document belongs to another tab, so with Google Drive or local files also shown, Save and export open on the demo tab. *Verify:* a unit test of the providers with and without a label; on the dev server, the test config's Open and Save dialogs show the "Example Partner Classroom" tab.
- **R11.** With Google Drive and local files both hidden and a demo label set, "Export case data" and the graph and map image exports open the export dialog with the demo tab. CODAP applies a config as it is: it does not enforce the authoring page's rule against hiding every save option without a demo label (CODAP-1760). Known limitation: a hand-made config that hides both with no demo label gets empty Save and export dialogs (a title and a close button). *Verify:* on the dev server with the test config, each of the three exports.

### Links and what stays open

- **R12.** New, Make a copy and Share keep `?partner=`, so the new document, the copy and the shared view open with the same partner settings. *Verify:* on the dev server or the branch build with the test config, New and Make a copy open tabs whose address keeps `?partner=QrXXPTPCttyaWzII6app`. Both staging test configs have `hideShare` on, so Share is checked with a scratch staging config made for the check with `hideShare` off: Get link to shared view gives a `#shared=` link that keeps `?partner=<scratch id>`, and opening it applies the scratch config. Sharing uploads the document to Concord's share storage, where it stays.
- **R13.** Hiding is a convenience. With every hide setting on, dropping a CSV, a `.codap` file or a URL, opening a plugin link (`?di=`), having a plugin create a table through the plugin API and adding a Web Page tile all work. A `#file=` link naming a hidden storage option (for example `#file=googleDrive:<id>` with `hideGoogleDrive` on) shows CFM's "no provider" message, which is acceptable. *Verify:* by hand on the dev server or the branch build with the test config.

### Safety and unchanged CODAP

- **R14.** Config text this story shows (the documents label, the demo label, and document and folder names and descriptions) is passed to CFM only as option values, which CFM-25 and CFM render as text. Known limitation: CFM shows the documents label and the demo label (in the tab and in the demo message) through its own translation function, so a label containing `%{...}`, or equal to one of CFM's `~` string keys, isn't shown as written (`Grade 5 %{unit} lessons` shows as `Grade 5 '** UNKNOWN KEY: unit ** lessons`); it never becomes markup, and names and descriptions are shown as written. *Verify:* on the dev server, `?partner=iKPvX8SvXTlMFsdSBrWn` shows Example Documents, no demo tab, no element from the markup and no alert.
- **R15.** With no partner config, every surface this story touches behaves exactly as today: the Open, Save, Import and export dialogs, the File menu, the tool shelf and the graph's camera menu. With a config that sets none of this story's settings (for example only `partnerName`), they are unchanged too. *Verify:* the existing tests pass unchanged; unit tests with no settings give today's providers, File menu, tool shelf and camera menu; a side-by-side check on the branch build with and without `?partner=`; and, since this is the first story where all ten settings work, a side-by-side check with the test config showing that, apart from the partner elements and hidden features, CODAP's colors, fonts and layout are unchanged and the CODAP logo, Concord's attribution and Concord's Terms of Use all show.

### Documentation

- **R16.** `v3/docs/partner-settings.md`'s "Where partner settings show" covers the seven settings: where each shows or what it hides, the `#file=partner:` key, that hiding is a convenience with what it doesn't cover, and that CODAP doesn't refuse a config that hides every save option. *Verify:* review of the pull request.

## Technical Notes

- **Files:** `v3/src/lib/cfm/use-cloud-file-manager.ts` (providers, import option, File menu), `v3/src/components/tool-shelf/tool-shelf.tsx`, `v3/src/components/graph/components/camera-menu-list.tsx`, `v3/src/utilities/translation/lang/en-US.json5` (the "Partner Documents" string, beside CODAP-1762's `V3.Partner.*` strings; other languages come from POEditor), `v3/docs/partner-settings.md`, and their tests.
- **Reading settings:** settings are fixed before CODAP renders, so reading them when CFM initializes, inside `getFileMenuConfig` and when a component renders is safe; never at module scope (`partner-settings.md`, "Reading a setting").
- **Provider name:** partner documents reuse the `readOnly` provider (one read-only provider at a time), so CFM also registers them under the key `readOnly`, as it does Example Documents today.
- **No dependency change:** CODAP-1762 owns the exact pin to `2.4.0-pre.0`; this branch gets it when it is restacked, and until then builds against the yalc link.
- **Not covered, on purpose (Jira):** `di=`, URL drops, dropping a `.codap` file, the Web Page tile and the plugin API.

## Verification of assumptions

Checked on the dev server (localhost, so the staging config location) with CFM-25's build linked in, using throwaway changes to `use-cloud-file-manager.ts` that built the providers, the import option and the File menu from the settings as R1 to R10 describe. The code was then removed.

- `?partner=QrXXPTPCttyaWzII6app`: the Open dialog showed two tabs, "Example Partner Lessons" (Mammals, Unit 1) and "Example Partner Classroom", with no Local File tab; Save showed only "Example Partner Classroom"; Import showed only its URL tab; the File menu had no Share entry, and Revert to held only "Recently opened state...". So the config is applied before CFM initializes, and CFM-25's options work as described.
- `#file=partner:Getting%20started` opened that document (two folders down) from `codap-resources.s3.amazonaws.com`, so the `json` list, absolute links and CORS work. `#file=examples:Mammals` on the same partner link showed "Could not open the specified document because an appropriate provider is not available."
- `?partner=iKPvX8SvXTlMFsdSBrWn`: Example Documents listed Concord's examples as today, no demo tab, no injected `img`, no alert; Share was hidden.
- `npm start` builds have no Google Drive keys, so R5 can only be seen on a deployed build.
- On `#file=partner:Mammals`, the case table's "Export case data" opened "Export File As ..." with one tab, "Example Partner Classroom", and the message "Files saved to Example Partner Classroom would appear here. Saving isn't available in this demo." The graph and map image exports call the same `saveSecondaryFileAsDialog`, so they get the same dialog.
- Throwaway Jest tests: the tool shelf with `hidePlugins` on left out the Plugins button and its 13 existing tests still passed with the mocked button rendered as a `div`; the real `CameraMenuList`, rendered with no tile inside an `InspectorMenu`, shows "Add background image", so R6's camera-menu test can run against the component itself.


A second pass applied the implementation plan's code as written (demo tab first), ran these checks on the dev server, and removed it:

- R13, with `?partner=QrXXPTPCttyaWzII6app` (every hide setting on): a `?di=` link to a small local test plugin loaded it, and the plugin, through the plugin API, renamed its frame, created a dataset with two items and opened a case table of it; a Web Page tile was added from the tool shelf; dropping a CSV file onto the app made a "drop-test" table; dropping a URL was handled (a "mammals" tile); and dropping a `.codap` file, after CFM's "unsaved changes" confirm, opened it as four-seals, so opening a dropped file doesn't need the local-file provider.
- R12: on `#file=partner:Mammals`, New opened `?partner=QrXXPTPCttyaWzII6app&...` and Make a copy opened `?partner=QrXXPTPCttyaWzII6app&...#copy=2` (caught by stubbing `window.open`); loading that copy address showed "Copy of Mammals" with the partner logo, no Plugins button and no Share entry. Share stays for the scratch-config check in R12.
- R9: after switching the language to Español, the rebuilt File menu ("Nuevo", "Abrir...", ...) had no Share entry and its Revert submenu held only "Versión abierta recientemente".
- R4, on a partner link with no documents (`?partner=iKPvX8SvXTlMFsdSBrWn`, whose documents are all dropped): `#file=examples:Mammals` opened Concord's Mammals example as today.

## Out of Scope

- Blocking drag and drop, `di=`, URL drops, dropping a `.codap` file, the Web Page tile or the plugin API (R13).
- The authoring page's rule against hiding every save option (CODAP-1760).
- Partner storage that actually saves.
- Translating partner-supplied labels, or relabeling "Partner Documents" on a language change.
- The "What would you like to do?" dialog's "Open Document or Browse Examples" wording on partner links.
- A custom Plugins menu, hiding tool shelf tiles, and hiding any File menu item other than Share and "Revert to shared view".
- Dependency and lockfile changes (CODAP-1762's pin).
- Warning authors about a label containing `%{...}` or one of CFM's `~` string keys (R14's known limitation). CODAP-1760's acceptance criteria don't include such a warning.

## Open Questions

<!-- Requirements-focused questions only (scope, acceptance criteria, business rules).
     Implementation questions go in implementation.md. -->

### RESOLVED: Judgment call: where the demo storage tab sits among the storage tabs
**Context**: CFM shows tabs in `providers` order. The demo tab could go first, to be the obvious place on a partner link, or last.
**Options considered**:
- A) First among the storage tabs.
- B) After the other storage options.

**Decision**: A (Doug, stage 8; the draft recommended B). The demo tab comes right after the document list and before Google Drive and local files, so on a partner link it is the first storage tab. CFM chooses a provider automatically only for an `'auto'` capability, which `placeholderStorage` lacks (`client.ts` `autoProvider`, `provider-interface.ts` `canAuto`), so its position can't make it a save target.

### RESOLVED: Judgment call: "Partner Documents" is fixed at startup like "Example Documents"
**Context**: CFM fixes provider labels at init. Example Documents is translated once at startup and doesn't follow a language change.
**Options considered**:
- A) Make the default label follow the language (needs a CFM change).
- B) Behave as Example Documents does.

**Decision**: B (confirmed by Doug, stage 8). A partner's own label isn't translated either, and CFM has no way to relabel a provider.

### RESOLVED: Judgment call: leave the "What would you like to do?" dialog's wording alone
**Context**: On a partner link with documents its "Open Document or Browse Examples" button opens the partner's documents, not examples.
**Options considered**:
- A) A partner wording for the button.
- B) Leave it.

**Decision**: B (confirmed by Doug, stage 8). Jira doesn't ask for it, and the button still opens the dialog with the partner's documents.

### RESOLVED: Low confidence: what the export dialog shows when every export option is hidden and there is no demo label
**Context**: R11 covers the case with a demo label. A config with `hideGoogleDrive` and `hideLocalFile` on and no `partnerStorageDemoLabel` leaves no provider with the save or export capability; the authoring page refuses such a config, but a hand-made one can still exist.
**Options considered**:
- A) Accept what CFM shows, and state it as a known limitation.
- B) Hide the Save and export items in that case.

**Decision**: A (confirmed by Doug, stage 8). CFM's provider dialog builds one tab per provider with the dialog's capability; with none it opens an empty dialog (title and close button, an empty tab list) and nothing throws. Checked on the dev server: the test config with its demo tab turned off in throwaway code gave a Save dialog with no tabs and no console error; the export dialog is the same component. Jira says CODAP applies the config as it is, so R11 states this as a known limitation and B would be scope Jira didn't ask for.

## Self-Review

Roles: Senior Engineer, QA Engineer, Security Engineer, WCAG Accessibility Expert, Teacher, Spec Consistency (against Jira and the stream's requirements).

### Spec Consistency

#### RESOLVED: The Revert submenu was named by the wrong labels
The spec called it the "Revert to" submenu with items "Shared view" and "Recently opened state". `en-US.json5` labels the entry "Revert" (`DG.fileMenu.menuItem.revertTo`) and its items "Recently opened state..." and "Shared view..." (seen on the dev server too). Background and R7 now use the real labels, and note that Jira calls the item "Revert to shared view".

#### RESOLVED: The all-settings side-by-side check was missing
The stream's requirements (R-1763-8) make this story run the "partner elements aside, nothing else changes" check with every setting working, since it is the first story where all ten do. Jira's criterion covers only the no-config case. Added to R15's verification.

### QA Engineer

#### RESOLVED: R12's Share check named no config that can run it
Both staging test configs have `hideShare` on (fetched `QrXXPTPCttyaWzII6app/config.json`), so no existing config can show Share keeping `?partner=`, as Jira asks. R12 now uses a scratch staging config with `hideShare` off, as the stream's setup section prescribes for checks needing a setting off, and says the share upload stays in Concord's share storage. The link itself comes from CFM's `getCurrentUrl()` (`client.ts`), which keeps the query.

### Senior Engineer

#### RESOLVED: R3 didn't say how a folder emptied by validation counts
`validateItem` (`partner-setting-values.ts`) keeps a folder whose children all fail, with `children: []`, and `validateDocuments` treats only an empty top-level list as unset. So a list of such folders replaces Example Documents with empty folders. R3 now says so; this matches CODAP-1758's documented rule.

