# Partner Config Authoring Page

**Jira**: https://concord-consortium.atlassian.net/browse/CODAP-1760
**Repo**: https://github.com/concord-consortium/codap
**Implementation Spec**: [implementation.md](implementation.md)
**Status**: **In Development**

## Overview

A separate page, released with CODAP, where a Concord portal admin signs in, creates, edits, duplicates and deletes their own partner configs in a form generated from CODAP's partner settings, opens each one in CODAP, and copies a partner link to send. It replaces the hand-made configs the earlier partner stories were checked with.

## Project Owner Overview

Partner-branded CODAP lets a publisher see CODAP with their own logo, name, terms link and documents, with some features hidden. CODAP-1758 to CODAP-1764 made CODAP apply a partner config from a `?partner=` link and added a mock LMS page to show it inside a course page, but every config so far was written and uploaded by a developer. Kiley needs to make and change partner demos herself, without developer time.

This story builds that tool: the partner config authoring page. Kiley signs in with the Learn Portal (Google sign-in works), picks one of her configs from a dropdown, and edits it in a form, grouped into Branding, Documents, File storage and Hidden features, that offers exactly the settings the CODAP beside the page understands, flagging anything CODAP would drop or refuse. From the page she can open the config in CODAP and copy a link for a partner, optionally pinned to a CODAP version, with a warning when that version can't show the config. Until a regular CODAP release includes this work, the `main` branch copy of the page, with staging configs, is the demo.

## Background

**What exists below this story.** The branch stacks on CODAP-1764's branch, which stacks on CODAP-1763's, CODAP-1762's and CODAP-1759's; CODAP-1758 is on main. In `v3/src/models/partner-settings/`:

- `partner-settings-registry.ts`: the ten partner settings, each with a `type` (`boolean`, `string`, `url`, `image`, `documents`) and a one-sentence `description` (this story adds a `group` and rewords the descriptions as form labels, R19).
- `partner-setting-values.ts`: the validators. `validatePartnerSettings(settings)` keeps only valid values; `isValidPartnerUrl`, `isValidPartnerImageFile` and `isObject` are exported. Text containing `<` or `>`, blank text, non-`https://` links, links with credentials or that match jQuery's JSONP regex, logo names that aren't `[A-Za-z0-9][A-Za-z0-9_-]*.(png|jpg|jpeg|gif|webp)`, and document items that fail are dropped.
- `partner-environment.ts`: the shared module with no app imports, so other webpack entries can use it. `getPartnerEnvironment(hostname, pathname)` (production only for `codap.concord.org` `/app/`, `/app/version/<tag>/`, `/app/partner-config/`, `/app/partner-lms-demo/`, each folder or its `index.html`), `kPartnerConfigLocations`, `isValidPartnerConfigId`, `partnerConfigUrl`, `partnerLogoUrl`, `parsePartnerConfig` (accepts `{ version, settings }` only for a version in `kPartnerConfigVersions`).
- `partner-settings-manifest.ts`: `kPartnerConfigVersions = [1]` and `buildPartnerSettingsManifest()`; every build writes `partner-settings.json` beside `index.html` (CODAP-1759).

CODAP-1764 made `v3/webpack.config.js` multi-entry (`main`, `partner-lms-demo`), with `chunks` on every HtmlWebpackPlugin, `[name]` file names for non-CODAP entries, and a `-top.html` copy built with `publicPath: '../' + DEPLOY_PATH`. It added `.github/scripts/release-top-page.sh`, which the production and staging release workflows call to copy a version's `*-top.html` to a top-level folder with `no-cache, max-age=0` and `text/html`, or to delete that copy (with a notice) when the tag has no such page. Its mock page (`v3/src/partner-lms-demo/`) shows the pattern for a second page: plain TypeScript, its own SCSS, unit tests in jsdom, and `getEmbeddedCodapUrl`, which maps a release copy to the CODAP released beside it and anything else to the `index.html` beside the page.

`v3/docs/partner-settings.md` and `v3/doc/deploy.md` describe all of this, and in several places describe the authoring page in the future tense ("is to share", "is to refuse", "is to check").

**Services, checked for this spec (2026-11-27).**

- **Portal sign-in.** Both portals know the client `codap-partner-config` as a public client and accept the implicit flow (`response_type=token`) for every registered address listed in Jira: an authorize request redirects to the portal login named "CODAP partner config (staging)" or "(production)". An unregistered address, or a registered one with any query string added (`http://localhost:8080/partner-config.html?x=1`), or `https://localhost:8080/...`, gets an HTTP 500 from the portal (rigse `client.rb` matches the full redirect URI exactly). The implicit flow returns `#access_token=...&state=...`; the access token lasts a week (rigse `AccessGrant::ExpireTime`). The portal also supports a code flow with PKCE for public clients; glossary-plugin uses the implicit flow.
- **Admin check.** `GET /auth/user` with the access token returns `extra.roles` for an unscoped token (rigse `auth_controller.rb#user`); both portals answer its preflight with `Access-Control-Allow-Origin: *` and allow the `authorization` header. Not checked with a signed-in account.
- **Token-service JWT.** `GET <portal>/api/v1/jwt/firebase?firebase_app=token-service` with `Authorization: Bearer <access token>`; CORS allows GET with that header (not POST). The JWT lasts an hour (rigse `SignedJwt.create_firebase_token`).
- **Token service.** `@concord-consortium/token-service` 2.2.0 is the latest client on npm (no runtime dependencies). `TokenServiceClient` takes `{ jwt, env }`, but a `?token-service-url=` page parameter overrides every other way of choosing the service, and the client then sends the JWT there. An anonymous `listResources` on staging returns the two hand-made test configs, with names, descriptions and `publicUrl`s. The server's `createResource` refuses a missing or empty `name` or `description`. `updateResource` (PATCH, owner only) **ignores** an empty `name` or `description` and returns success unchanged (`resource-manager.ts`: `if (name) update.name = name`); it does not answer 400 as Jira says, so the page's own check is the only thing keeping them required. `deleteResource` removes only the record. Credentials from `getCredentials` allow `ListBucket` on the whole bucket and get, put and delete inside the config's own folder (`s3-resource-object.ts` `createKeys`).
- **Storage.** `token-service-files` and `cc-project-resources` both answer a browser preflight for GET, PUT and DELETE (with AWS SDK v3's request and checksum headers) from `http://localhost:8080` and `https://codap.concord.org` with `Access-Control-Allow-Origin: *`. The staging test config is served `Cache-Control: no-cache`, `application/json`; its logo `public, max-age=31536000, immutable`, `image/png`.
- **Manifests.** `https://codap.concord.org/app/version/3.2.0/partner-settings.json` and `/app/version/nope/partner-settings.json` both return 404 today (no released version has partner support yet).

**glossary-plugin**, the model Jira points to: `src/utils/authorize-in-portal.tsx` (implicit flow with `client-oauth2`, redirect URI `origin + pathname + search`, hash removed with `history.replaceState`), `src/authoring.tsx` (Firebase JWT by GET with the bearer token), `src/utils/s3-helpers.ts` (`aws-sdk` v2, `ContentEncoding: "UTF-8"` on every upload) and `src/providers/uploader.ts` (unique names, `max-age=31536000` for media).

## Requirements

Numbered for cross-reference; Jira's acceptance criteria are the authority, and each requirement names the criterion it serves where it isn't obvious.

### Page, environments and release

- **R1.** The authoring page is its own page, not part of CODAP's interface, built from the CODAP v3 repo as its own webpack entry. It is deployed with each production and staging CODAP release at `https://codap.concord.org/app/partner-config/` and `/app/partner-config-staging/`, and with every branch build at `/app/branch/<name>/partner-config.html` (and every versioned build at `/app/version/<tag>/partner-config.html`). The local dev server serves it at `http://localhost:8080/partner-config.html` under `npm start`.
- **R2.** The production and staging release workflows promote the released version's `partner-config-top.html` to `partner-config/index.html` and `partner-config-staging/index.html` through `.github/scripts/release-top-page.sh`, served `no-cache` as `text/html`. Releasing or rolling back to a tag that has no `partner-config-top.html` succeeds, the steps after it still run, and the top-level page is deleted with a notice in the release log. The beta and ai4vs workflows are unchanged and have no authoring page.
- **R3.** The page picks its environment with `getPartnerEnvironment` on its own address. Production uses portal `https://learn.concord.org`, token service `https://token-service-62822.firebaseapp.com/api/v1/resources` (token-service `env` `production`) and the production config location; staging (staging, `main` and other branch builds, versioned copies, localhost) uses portal `https://learn.portal.staging.concord.org`, token service `https://token-service-staging.firebaseapp.com/api/v1/resources` (`env` `staging`) and the staging config location. The page reads and writes configs only in its own environment's location, and only for well-formed ids. A unit test covers the production and staging choice.
- **R4.** The page refuses to start, with a short explanation and no sign-in button, while its address has a `token-service-url` parameter.
- **R5.** Regular CODAP's download includes none of the authoring page's own code, and the open-source list in CODAP's About dialog (`oss-libraries.json`) is unchanged by this story. The mock page's bundle is unchanged too.
- **R6.** `@concord-consortium/token-service` and `@aws-sdk/client-s3` become direct dependencies of `v3/package.json`, at ranges the versions already in the lockfile satisfy (both are there today as cloud-file-manager dependencies), added in a commit of their own with no code changes. No other new dependency: no `client-oauth2`, no `aws-sdk` v2.

### Sign-in and access

- **R7.** The page shows a "Sign in with the Learn Portal" button, which starts the portal's sign-in for the page's environment with client `codap-partner-config`. Portal sign-in offers Google sign-in. Sign-in works at every registered address (production: `/app/partner-config/` and its `index.html`; staging: `/app/partner-config-staging/` and its `index.html`, `/app/branch/main/partner-config.html`, `http://localhost:8080/partner-config.html`). The redirect address sent to the portal is the page's origin and path only, without its query or fragment, so an address with a query (such as R37's `?config=`) still signs in.
- **R8.** The page accepts a sign-in reply only for a sign-in it started in the same tab (a random `state` it stored before leaving, which the reply must match); any other reply, including a portal error, shows a message and leaves the page signed out. After sign-in, the access token and anything else the portal returned are removed from the address and its history entry. Tokens are kept in memory only, so a reload signs in again (the portal's session makes that a quick redirect).
- **R9.** After sign-in the page reads `GET /auth/user` and shows the authoring tools only when `extra.roles` includes `admin`; anyone else sees a short "portal admins only" message. This is a convenience, not a lock.
- **R10.** An author working for longer than the token-service JWT lasts (an hour) can keep working: the page gets a fresh JWT with the access token when it needs one, and asks the author to sign in again only when the access token itself is refused, by returning to the sign-in button with "Your sign-in has expired. Please sign in again." The same message shows when the admin check is refused at sign-in.

### Managing configs

- **R11.** The page's header has a "Config" dropdown of the configs the signed-in author owns for tool `codap-partner-config` (`amOwner`), by name and sorted by name, and no one else's, with a "New config" button beside it. The picked config's description shows in the editor (R14).
- **R12.** Removed (Doug, 2026-11-27): the page has no notice that configs are public, and Jira's criterion for it was removed. That configs are public is stated in `docs/partner-settings.md` instead (implementation's Docs step) and in Technical Notes.
- **R13.** An author can create a config by giving a name and a description in the "New config" form, which opens with focus in Name; both are required (on Create, an empty or whitespace-only value is flagged and nothing is sent). The new resource is owner-only (`accessRuleType: "user"`), and its folder gets `config.json` holding `{ "version": 1, "settings": {} }`, stored `no-cache` as JSON.
- **R14.** An author can pick a config. The page shows its id, name and description and loads its `config.json` from the environment's config location with `cache: "no-cache"`, so a file stored with caching allowed is still read fresh. Duplicate, delete, editing, Open and Copy link act on the picked config. A config whose `config.json` is missing (for example, a create whose first write failed) opens as the empty config with a note, and saving writes it. One whose `config.json` isn't JSON, or has a `version` this page's CODAP doesn't accept, shows that and can't be edited (saving would rewrite it as version 1), but it can still be opened, duplicated and deleted. Its Copy link is Open's address, with no version field, since the page has no config to check a version against (R30).
- **R15.** An author can duplicate the picked config. The copy is a new resource named "Copy of <name>" with the source's description, and its folder holds a copy of the source's `config.json` (read fresh from the environment's config location, never through the token service's `publicUrl`) and of the logo (and any other image) that config names, if its file name passes CODAP-1758's image rule, each stored with R24's and R25's headers. Later changes to either don't affect the other. If the logo can't be copied, the copy is kept without it and the page says so; the author can upload a logo or delete the copy.
- **R16.** An author can delete the picked config after confirming. The page deletes every file in the config's folder first (all of them, not only those `config.json` names, so a logo left behind by an earlier failure goes too), then the resource. Its link then opens regular CODAP on the next reload, and its files return an error (403 in production, 404 in staging). If deleting files fails, the resource is kept so the author can try again.
- **R17.** An author can change a config's name and description in the form; both stay required (empty values are flagged and not sent, since the token service would silently keep the old ones). A change shows in the config dropdown after saving.
- **R18.** When the author has unsaved changes (what a save would write differs from the saved config, so a change undone by hand isn't one), switching to another config, creating or duplicating one, or leaving the page asks for confirmation first.

### The form

- **R19.** The form shows one field per partner setting in CODAP's registry, and nothing else (no feature flags): a checkbox for `boolean`, a text field for `string`, a link field for `url`, a logo upload with required alt text for `image`, and a document list editor for `documents`. Fields are grouped into the registry's sections, in this order: Branding (logo, name, terms link), Documents (documents label, then the list), File storage (hide Google Drive, hide local files, demo storage label) and Hidden features (hide Plugins, hide Share); within a section a document list comes after the simpler fields, and otherwise registry order holds. Each field is labeled with the setting's registry description, worded as a label ("Hide Google Drive in the Open, Save and export dialogs", "Partner name, shown in the About dialog"); setting names such as `partnerLogo` never appear on the page. A new setting of an existing type needs no form code (checked by a unit test with a sample registry entry).
- **R20.** The document list editor edits CFM's read-only list format: documents with a name, an absolute `https:` link and an optional description; folders with a name and their contents inline (documents and further folders), never a folder link. Name, Link and Description column headings sit above the list whenever it has items; each folder's row has "+ document" and "+ folder" buttons that add to that folder, and "Add document" and "Add folder" under the list add at the top level. Items can be removed and moved up or down within their list. Nesting indents only the icon and name, so links, descriptions and buttons line up across levels. Saving writes the same tree to `config.json`.
- **R21.** Every value is checked with CODAP-1758's validators as the author edits, and any value CODAP would drop is flagged at its field with the reason: text with `<` or `>`, a link that isn't absolute `https:`, has a user name or password, or is a script-style callback link, a logo without alt text, and any document item CODAP would drop. The page doesn't save while any value is flagged. A document or folder the author has just added shows its messages only once focus leaves its row, or when Save is pressed. Save stays enabled while there are changes; pressing it with a flagged value saves nothing, shows every message, and says "Fix the flagged fields to save." Values that were already flagged when the config loaded show their messages at once.
- **R22.** Unset values are left out of `config.json`: an unchecked checkbox, an empty text, label or link field, no logo and an empty document list are omitted rather than saved as `false` or `""`, so a config names only the settings it uses. Settings in a loaded config that this page's registry doesn't know are kept unchanged on save and counted (not named) in a note that this CODAP version doesn't use them.
- **R23.** The page won't save a config that hides both Google Drive and local files unless the demo storage label is set. The demo storage field's note always says to leave it empty for no demo storage tab, and that a link using it is for demonstrations only: students using it can't save their work, so a link for real classes needs Google Drive or local files left on. The hide-both error shows in the File storage section and the two warnings below in the Documents section. It warns, without blocking, when a config sets a documents label but no documents (CODAP keeps Example Documents unchanged) or documents but no label (CODAP labels them "Partner Documents").
- **R24.** Saving writes `config.json` (`{ "version": 1, "settings": {...} }`) with `Cache-Control: no-cache` and `Content-Type: application/json`, and nothing else (no `Content-Encoding`). Fetching it again right away returns the new content. A save that fails says so and leaves the form's changes in place.

### Logo

- **R25.** Logo upload, through an "Upload logo…" ("Replace logo…" once there is one) button, accepts only `.png`, `.jpg`, `.jpeg`, `.gif` and `.webp` files (by extension, case-insensitive), never SVG; anything else is refused with a message. Each upload is stored under a new name, `<random uuid>.<extension>` with the extension from that list in lower case, whatever the original file was called, with `Cache-Control: public, max-age=31536000, immutable` and the `Content-Type` for its extension (`image/png`, `image/jpeg`, `image/gif`, `image/webp`), not the type the browser reports for the file. The stored name always passes CODAP-1758's image file rule.
- **R26.** Replacing the logo stores the new file, points the config at it, saves `config.json`, and only then deletes the old file. Removing the logo saves the config without `partnerLogo` and then deletes the file. If the save fails, the saved config and its old logo file are untouched, and the new upload stays in the form for the next save. An upload that is replaced, or abandoned without saving (by leaving the config after R18's confirm), is deleted.
- **R27.** The logo's alt text is required whenever a logo is set.

### Open and Copy link

- **R28.** "Open" opens, in a new tab, the CODAP build deployed with the page, with the picked config applied: `https://codap.concord.org/app/?partner=<id>` from the production page, `https://codap.concord.org/app/staging?partner=<id>` from the staging page, and the `index.html` beside the page for branch copies and on localhost. Versioned copies can't sign in (their addresses aren't registered with the portal), so they never show Open. A unit test gives each target. Open and Copy link act on the saved config, so while the form has unsaved changes both are disabled, with a note to save first.
- **R29.** "Copy link" copies a partner link for the page's environment to the clipboard and says it did. On the production page it is `https://codap.concord.org/app/?partner=<id>` for the latest CODAP, or `https://codap.concord.org/app/version/<tag>/?partner=<id>` for a version the author types, always with the `/` before `?partner=`. A typed version must match `^[0-9A-Za-z][0-9A-Za-z.-]*$` (so `.`, `..` and `a/b` are refused). On a staging-environment page there is no version field and the link is Open's address.
- **R30.** Before copying a pinned link, the production page fetches `https://codap.concord.org/app/version/<tag>/partner-settings.json` with `cache: "no-cache"` and warns, letting the author copy anyway or cancel, when: the response isn't OK or isn't a manifest in CODAP-1759's format (that version predates partner configs); its `configVersions` doesn't include the config's `version`; or the config uses a setting the manifest lacks or lists with another type. A matching manifest copies with no warning. Unit tests cover each case against sample manifests.
- **R31.** Until a regular CODAP release includes this work, the `main` branch page is the demo: its Open and Copy link give `main`'s CODAP with staging configs.

### Safety and accessibility

- **R32.** Every text value from a config is shown on the page as plain text, never as markup: the config's own name and description, the partner name, logo alt text, both labels, and document and folder names and descriptions. Check: the staging markup copy `iKPvX8SvXTlMFsdSBrWn`, opened on the `main` branch page by the staging account that owns it, shows its name and description with `<img src=x onerror=alert(1)>` literally, flags every value holding it as one CODAP drops, and runs nothing. Links from a config (the terms link, document links) appear only as text in their fields, never as clickable links on the page, so a hand-written `javascript:` link can't run from it.
- **R33.** The page is usable by keyboard and screen reader: every control has a visible label or, in the document tree, a column heading and an `aria-label` naming the item ("Name of document 2 in Unit 1"); flags are tied to their inputs (`aria-describedby`); status and error messages (saved, copied, failed) are announced. Every interactive element has a `data-testid` under the `partner-config-` prefix, enforced by extending the `codap/require-testid` lint rule to `src/partner-config/`.
- **R34.** The page is in English only; it is an internal tool, and CODAP's translations aren't loaded into it.

### Address and layout

- **R37.** The picked config's id is in the page's address as `?config=<id>`. Picking, creating or duplicating a config pushes a history entry; Back and Forward move between picked configs (asking first when there are unsaved changes, and staying put if the author cancels); deleting replaces the entry without the parameter. Loading the page with `?config=<id>` picks that config once the list loads, including after signing in: the id waits in `sessionStorage` across the portal redirect (R7) and is put back afterward. An id that isn't one of the author's shows "Config <id> isn't one of your configs." and is removed from the address. A malformed id is ignored.
- **R38.** Layout. The header (pinned to the top) holds CODAP's small logo, the title "Partner Configurations" (also the browser tab's title), the environment badge, and once signed in the dropdown and New config. The editor's first row holds the config id on the left and, on the right, Delete · Duplicate · Open in CODAP · (the CODAP version field, production only) · Copy link · an "Unsaved changes" tag while there are changes · Save. That row sticks under the header while scrolling and shows a bottom border only while stuck. Messages ("Saved.", "Link copied: …", errors) show under it; "Duplicated." and "Deleted …" show above the editor until the next pick. While the author's configs load, the page says "Loading your configs…" and shows no dropdown; a list that fails to load shows its error, never the empty state. With no configs the page says "You don't have any partner configs yet." with a New config button; with configs but none picked, "Pick a config from the list above, or make a new one." The pinned-version warning starts "CODAP <tag> can't show all of this config:", names each problem by the setting's label, and offers "Copy anyway" and "Cancel".

### Checks after merge

- **R35.** On the `main` branch deploy: sign in, pick, create, duplicate, edit, save and delete work at `https://codap.concord.org/app/branch/main/partner-config.html`; Kiley signs in there with her Concord Google account during project team review.
- **R36.** End to end with the mock page: after saving a change to a config, an immediate reload of `https://codap.concord.org/app/branch/main/partner-lms-demo.html?partner=<id>` shows the change in CODAP; after replacing the config's logo, an immediate reload shows the new logo in the page and in CODAP's header.

## Technical Notes

- **Reuse, don't copy.** The form's checks call `partner-setting-values.ts` (the per-type validators, through `validatePartnerSettings` or a small exported per-setting check), and the page imports `partner-environment.ts` and the registry, never CODAP's app modules (`translate`, MobX stores, `url-params`), so its bundle stays small and CODAP-1764's rule for that module holds.
- **Sign-in.** Implicit flow as glossary-plugin does it, written directly (a URL to build and a hash to parse) rather than with `client-oauth2`. The `state` lives in `sessionStorage` across the redirect. The redirect URI drops the query because the portal matches it exactly and answers 500 to any query it wasn't registered with.
- **Token service.** Construct `TokenServiceClient` with `{ jwt, env }` and refuse to start under `?token-service-url=` (R4), since the client reads that parameter on every construction. `createResource` needs `{ name, description, type: "s3Folder", tool: "codap-partner-config", accessRuleType: "user" }`; that literal type-checks as a `CreateQuery` with no cast (checked with tsc and lint), unlike glossary-plugin's cast.
- **Storage writes.** AWS SDK v3 `PutObjectCommand`, `DeleteObjectCommand` and `ListObjectsV2Command` (prefix `codap-partner-config/<id>/`) with the token service's temporary credentials and the resource's `bucket` and `region`; keys from `client.getPublicS3Path(resource, file)`. Set only `CacheControl` and `ContentType`.
- **License list and dependencies.** webpack-license-plugin 4.5.1 collects packages from every chunk in the compilation, so any library only the page used would land in CODAP's `oss-libraries.json`. The page's libraries are already CODAP's: cloud-file-manager depends on `@aws-sdk/client-s3` (`^3.980.0`, locked at 3.1037.0) and `@concord-consortium/token-service` (`^2.1.0`, locked at 2.1.0), and CODAP's bundle already contains both (its `index.*.js` holds `TokenServiceClient`, used by CFM's share provider). Checked with throwaway production builds (`DEPLOY_PATH=version/zz/`) with and without the page: `oss-libraries.json` was identical (323 entries), CODAP's and the mock page's scripts were unchanged, and the page's script was 386 KB minified. So Jira's "keep the page's dependencies out of CODAP's list" holds without build changes, as long as the page adds no library CODAP doesn't already bundle and the new direct ranges don't pull in a second copy.
- **Browser writes are proven.** CFM's `s3-share-provider-token-service-helper.ts` already writes with `S3Client` and `PutObjectCommand` from the browser into `token-service-files` with token-service credentials, and CODAP-1763's checks shared a document that way on staging. The page does the same with owner credentials, without CFM's `ContentEncoding`.
- **Installing over the yalc link.** `npm install` of a package replaces the yalc-linked cloud-file-manager with the published one; run `yalc link @concord-consortium/cloud-file-manager` again afterward (never `yalc add`).
- **Registry changes.** Each entry gains a required `group`, and `kPartnerSettingGroups` names the four sections in page order. Descriptions are reworded as form labels and stay usable as developer descriptions; "empty means off" for `partnerStorageDemoLabel` moves from its description to a code comment, since the form's note tells authors. The frozen-names test checks names and types only, so it doesn't change.
- **Configs are public.** In both environments the token service lists every config's id, name and description to anyone, and every `config.json` and logo can be read publicly (A-2 in the stream's requirements). The page doesn't say so (R12); the Docs step adds it to `docs/partner-settings.md`.
- **Docs to update.** `v3/docs/partner-settings.md` (the future-tense mentions, a section on the page, and "Adding a setting": a `group`, and a description worded as a label), and `v3/doc/deploy.md` (the promoted page). The code comments that name the authoring page (`partner-environment.ts`, `partner-settings-manifest.ts`) already describe it in the present tense and need no change.
- **Prerequisites (done by Doug).** Token-service tool `codap-partner-config` in both environments, both portal clients and their addresses, the hand-made staging configs, and staging admin and non-admin accounts.

## Out of Scope

- A beta or ai4vs authoring page.
- Any token-service, portal or bucket change; shared editing of configs (each belongs to its creator).
- A warning for `%{...}` or a leading `~` in the documents and demo labels (CODAP-1763's decision).
- Any CFM dependency change (CODAP-1762 owns the pin).
- Checking that document links allow cross-origin reads, duplicate document names, or names a `#file=partner:` link can't open; limits on text length or list size.
- Copying configs between environments, and checks of "latest" links (only pinned links are checked).
- Translating the page.
- Two tabs editing the same config at once (the last save wins).

## Open Questions

### RESOLVED: Judgment call: what labels the form's fields?
**Context**: R19 needs a human label per setting, and a new setting must need no form code.
**Options considered**:
- A) The registry's `description`, with the setting name shown beside it
- B) A `label` added to each registry entry
- C) A label map in the form

**Decision**: A, amended at the prototype review: the descriptions are reworded as labels ("Hide …" for an on/off setting, a noun phrase otherwise), and the setting name is no longer shown. B would add a second text per setting, and C breaks "no form code for a new setting".

### RESOLVED: Judgment call: what the form saves for unset values, and for settings it doesn't know
**Context**: An unchecked box could be saved as `false` or left out; a config may hold a setting the page's CODAP version doesn't know (written by a newer page or by hand).
**Options considered**:
- A) Omit unset values; keep unknown settings untouched and list them
- B) Save every setting, `false` and `""` included; drop unknown settings
- C) Omit unset values; drop unknown settings

**Decision**: A (R22). Leaving unused settings out means a pinned version's check (R30) warns only about settings the config really uses, and keeping unknown ones means saving from an older page never silently loses another page's work.

### RESOLVED: Judgment call: does a value CODAP would drop block saving?
**Context**: Jira says links CODAP rejects are "flagged before saving", and the label mismatch "warns, without blocking"; it doesn't say whether a flagged value can be saved.
**Options considered**:
- A) Block saving while any value is flagged
- B) Allow saving; CODAP drops the value
- C) Block only links

**Decision**: A (R21). Saving a value that silently disappears in CODAP is the confusion the flags exist to prevent, and the author can always clear the field. At the prototype review Save was made to stay enabled while dirty, so pressing it can explain what blocks the save.

### RESOLVED: The redirect address sent to the portal
**Context**: Jira says glossary sends `origin + pathname + search`, and the portal matches the full address. Checked: a registered address with `?x=1` added gets an HTTP 500 from both portals.
**Options considered**:
- A) Send origin and path only
- B) Send origin, path and query, as glossary does

**Decision**: A (R7). The page's own `?config=` (R37) is carried across sign-in in `sessionStorage`, so dropping the query never loses it, and a stray parameter can't break sign-in.

### RESOLVED: Removing a logo, and guarding unsaved changes
**Context**: Jira covers replacing a logo but not removing it, and says nothing about leaving with unsaved edits.
**Options considered**:
- A) Include both: remove uses the replace path's save-then-delete; a confirm guards unsaved edits
- B) Leave both out

**Decision**: A (R18, R26). Without removal a logo can only be dropped by deleting the whole config, and both are small additions to flows the story already builds.

### RESOLVED: Jira's note that the token service refuses an empty name or description with a 400
**Context**: `updateResource` in the token service skips empty values and returns success with the old ones (`resource-manager.ts`).
**Options considered**:
- A) The page checks both before sending; note the difference here
- B) Rely on the service

**Decision**: A (R17). Jira already asked the page to check first; the service's behavior only means the check is the sole guard. Jira's note was corrected on 2026-11-27.

### RESOLVED: Jira asks to keep the page's dependencies out of CODAP's open-source list
**Context**: The license plugin reads every chunk, so a page-only library would leak into CODAP's list. A throwaway build showed the page's libraries are already CODAP's, through cloud-file-manager.
**Options considered**:
- A) Add them as direct dependencies at the locked versions; the list is unchanged with no build change (R5, R6)
- B) Restrict the license plugin to CODAP's chunk anyway

**Decision**: A. B would add build code for a leak that doesn't happen; R5's check (the list is unchanged) catches it if a later page library ever does.

### RESOLVED: Low confidence: the admin check against `GET /auth/user`
**Context**: The roles field was read from the portal's code and its CORS checked, but not with a signed-in admin, which needs Doug at the browser.
**Options considered**:
- A) Rely on the portal code and Jira (Doug's setup confirmed it); check it with real accounts in the implementation's browser checks
- B) Stop now for a signed-in check

**Decision**: A. Nothing in the requirements changes either way, and R35 checks it on `main`.

## Self-Review

Roles: Security Engineer, Product Manager (Kiley as author), QA Engineer, Senior Engineer, DevOps Engineer, WCAG Accessibility Expert. Each finding below was checked against the code before it was written; each had one defensible fix, applied in place.

### Security Engineer

#### RESOLVED: Config links rendered as page links could run script
A config written by hand (any portal user can write one) can hold `javascript:alert(1)` as a document link. CODAP drops it, but the authoring page shows the raw config to flag it. React 18 still renders `<a href="javascript:...">` (checked: `renderToString` keeps the href, with only a console warning). Fixed: R32 says links appear only as text in their fields.

#### RESOLVED: A logo's stored type came from the browser
R25 said "the image's `Content-Type`", which an implementation would take from `File.type`, a value the operating system guesses. Fixed: the type comes from the stored extension, the same list that names the file.

### Senior Engineer

#### RESOLVED: A config with a missing or unaccepted `config.json` had no defined behavior
R13 creates the resource and then writes `config.json`; if the write fails, the resource exists with no file, and the list shows it. And `parsePartnerConfig` returns nothing for a version other than 1, so a config written by a later page couldn't be edited without downgrading it. Fixed: R14 opens a missing file as the empty config, and refuses to edit an unreadable or unaccepted one while still allowing open, duplicate and delete.

#### RESOLVED: Duplicating copied any logo the config named
`partnerLogoUrl` returns nothing for a file name that fails the image rule, so a hand-written `logo.svg` can't be addressed safely. Fixed: R15 copies the logo only when its name passes the rule.

### Product Manager

#### RESOLVED: Open was promised for versioned copies
R28 listed versioned copies among Open's targets, but Jira says they can't sign in and have no Open: their addresses aren't registered, and the portal answers an unregistered address with a 500 (checked). Fixed: R28 says so.

### QA Engineer, DevOps Engineer, WCAG Accessibility Expert

Nothing found beyond the above. R2 matches the script and workflows CODAP-1764 added; R30's cases match CODAP-1759's manifest format; R33 covers labels, field-tied messages and announcements.

### Self-review round 2

Roles and the code fixes are in implementation.md's round 2. Three requirements gained a sentence from them: R14 (an unreadable config's Copy link has no version field), R18 (a change undone by hand isn't unsaved) and R38 (the loading and failed-list states); R15 now copies every image a config names, after the decision below.

#### RESOLVED: A second `image` setting would need editor and service code
**Context**: R19 and Jira's Form note promise that a new setting needs no form code beyond its type's input. `LogoField` is generic, but the editor's upload handler always wrote `partnerLogo` (`setValue("partnerLogo", …)`), tracked one pending upload, and deleted only `partnerLogo`'s replaced file after a save, and the service's `duplicate` copied only `partnerLogo`'s file. A second `image` setting (a favicon, say) would have uploaded into the logo. Checked by reading `config-editor.tsx` (`upload`, `logoFile`, `save`) and `partner-config-service.ts` (`getLogoFile`); no `image` setting other than `partnerLogo` exists today.
**Options considered**:
- A) Make the image handling per setting: `onUpload(name, file)`, pending uploads as a set, save and discard deleting every image file the draft no longer names, and `duplicate` copying every `image` setting's file (about 25 lines in code that is already tested)
- B) Narrow R19 (and Jira's note) to say a new `boolean`, `string`, `url` or `documents` setting needs no form code, and have `docs/partner-settings.md`'s "Adding a setting" say a second `image` setting needs the editor's upload and save and the service's duplicate extended
- C) Leave it; deal with it if a second image setting is ever added

**Decision**: A (Doug, 2026-11-27). Image handling is now per setting: each upload is tracked under its setting, save and discard delete every image file the config no longer names, and duplicate copies every `image` setting's file (implementation.md, round 2).

### Self-review round 3

Roles and the code fixes are in implementation.md's round 3; none changed a requirement. Two Technical Notes were corrected:

#### RESOLVED: The license-list check's numbers were from another dependency tree
Technical Notes gave `oss-libraries.json` 270 entries and a 349 KB stub page, measured while newer `@aws-sdk/client-s3` and token-service versions were installed. A production build of the current tree with the real page gives 323 entries, identical with and without the page, and a 386 KB page script. The note now gives those.

#### RESOLVED: Docs to update named code comments that need no change
"Docs to update" listed the comments in `partner-environment.ts` and `partner-settings-manifest.ts` that name the authoring page, but both already describe it in the present tense and no plan step touches them. The note now says so.

## Cross-Reference (stage 8)

Every requirement maps to a plan step, or (R31, R35, R36) to a check on the `main` branch deploy after merge. Three gaps were found between the specs and settled by Doug (2026-11-27), each as recommended:

- **R26:** a failed save keeps the new upload in the form for the next save rather than deleting it; uploads replaced or abandoned unsaved are deleted. (The plan uploads when the file is chosen, so the preview is the stored file.)
- **R28:** Open and Copy link act on the saved config and are disabled while there are unsaved changes.
- **R15:** a duplicate whose logo can't be copied is kept without it, and the page says so.

## Prototype Review (2026-11-27)

The plan was built as a prototype and run on the dev server against a faked portal, token service and S3 (both environments), and Doug reviewed it in the browser. His decisions changed R7, R11, R12 (removed), R13, R19 to R23, R25, R33, and added R37 and R38; he approved the matching edits to CODAP-1760's Jira text on 2026-11-27. Checking each requirement against the prototype also found two places it fell short, fixed in the code rather than the requirement: a refused access token mid-session now returns to sign-in (R10), and the name, description, new-config and document messages are tied to their inputs (R33). implementation.md holds the prototype's code.
