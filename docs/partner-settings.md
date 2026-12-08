# Partner settings

A partner setting configures one partner's branded CODAP: a logo, a name, a terms
link, a documents list, or a feature to hide. Only a partner config sets them.
The URL, saved documents and Concord's server config never do, and CODAP never
saves them into a document. Without a partner config every setting is unset and
CODAP behaves as it does for everyone else.

Partner settings are separate from [feature flags](feature-flags.md), which gate
in-development features and expire. A partner setting never expires.

Everything lives in `src/models/partner-settings/`.

## Types

Each entry in the registry (`partner-settings-registry.ts`) has a `type`:

| Type        | Value in a partner config                                     |
| ----------- | ------------------------------------------------------------- |
| `boolean`   | JSON `true` or `false`                                        |
| `string`    | text; empty or whitespace-only counts as not set              |
| `url`       | a link starting `https://` that parses, has no user name or password, and that jQuery can't treat as JSONP |
| `image`     | `{ "file": "<name>.png", "alt": "<text>" }`: a plain file name (a letter or digit first, then letters, digits, `_` or `-`) ending png, jpg, jpeg, gif or webp, and alt text that isn't blank |
| `documents` | the cloud-file-manager read-only list: every item has a name that isn't blank, every document a `url` that passes the `url` rule and a name a `#file=partner:` link can open that no earlier document has, every folder inline `children` only; at most 10 folder levels deep. An item that fails is dropped on its own, and a list left empty counts as not set |

No text value (a `string`, alt text, a document's name or description) may contain
`<` or `>`, and no text value other than a description may equal the name of a
built-in object property, such as `constructor`, `toString` or `__proto__`.

## Validation

Values are validated when the config is applied (`partner-setting-values.ts`). An
invalid value is dropped on its own and the rest apply. Names that aren't partner
settings, feature flag names included, are ignored. The rules for text, links,
the logo file name and the documents list exist because anyone with a Concord
portal login can write a partner config.

Text can't contain `<` or `>` because some of it reaches HTML: the
cloud-file-manager shows a document's name, unescaped, in an alert when the
document fails to load. Render partner text as text anyway.

The documents rules follow from how the cloud-file-manager's read-only provider
(`readonly-provider.js`) reads a list. Pass the list to it as the `json` option,
never `src`: with `src` the provider resolves relative links against a base URL,
and the rules here assume links are used exactly as written.

- A list that isn't an array is read as the provider's older
  `{ filename: contents }` format, with inline content, so it is dropped.
- The provider loads an item from `url` or, failing that, `location`. Only `url`
  is checked, so `location` is dropped, along with inline `content`.
- A folder with a `url` and no `children` has its contents fetched from that link
  and used unchecked, so folders keep inline `children` only.
- A folder with neither `children` nor `url` leaves the list loading forever, and
  a document with neither `url` nor `content` makes the provider look itself up
  again forever, so both are dropped.
- The provider walks folders recursively and overflows the stack a few thousand
  levels down, hence the 10-level limit.
- Any `type` other than `"folder"` passes through as given, so documents are
  rebuilt without one.

A folder whose items are all dropped stays, empty: an author may make an empty
folder on purpose. Text values are kept exactly as written; only the check for
blank text ignores whitespace.

The cloud-file-manager opens a read-only document from a `#file=partner:<name>`
link, the link a reload or a Share link uses, by its name, so a document whose
name a link can't open is dropped (`isPartnerLinkableName`):

- The link reader keeps only the text between the first and second `:`, so a name containing
  `:` is dropped.
- The reader decodes the link again while it contains `%20` or `%25`, then runs
  `unescape()` on the name, so a name with a `%` sequence that either step would
  change, or that fails to decode, is dropped: "50%25" opens as "50%", and
  "a%20%" doesn't open at all. A `%` that starts no such sequence, as in "100%",
  is kept.
- A link opens the first document with its name, searching each folder in full
  before the items after it, so a later document with the same name is dropped.
  Folder names may repeat, and may contain `:`, since links open only documents.

## Reading a setting

```tsx
{!getPartnerSetting("hidePlugins") && <PluginsButton />}
const logo = getPartnerSetting("partnerLogo")
```

`getPartnerSetting` returns the value typed for the setting, or `undefined` when
the partner config doesn't set it. Reads are observable.

Partner settings are fixed when CODAP starts: CODAP applies the partner config
once, with `partnerSettings.applyConfig`, before it renders. So a setting can be
read once at setup, such as when the cloud-file-manager is initialized. Never
read one at module scope: modules load before the config is applied, so a
module-scope read always finds the setting unset.

## Adding a setting

Add its registry entry with a `type`, and add it to the expected list in
`partner-settings-registry.test.ts`; the manifest follows the registry. The
registry test exists because a partner config naming a setting this build
doesn't know is dropped silently, so renaming or retyping a setting has to be
deliberate. A new `type` also needs a value type
and a validator in `partner-setting-values.ts`; the validator map is typed so
that a type without one doesn't compile. The type names (`boolean`, `string`,
`url`, `image`, `documents`) are part of what partner config authors depend on,
so treat them like setting names: each build's settings manifest publishes
them, and the authoring page's pinned-version check compares them, though the
page shows authors neither setting names nor types.

Every setting also needs a `group`, the section of the authoring page it shows
in (`kPartnerSettingGroups` in the registry), and its `description` is its label
on that page: "Hide …" for an on/off setting, a noun phrase otherwise. A new
setting of an existing type then shows up in the page's form with no form code;
a new `type` also needs a field component in `src/partner-config/setting-field.tsx`.

## Partner configs

A link with `?partner=<config id>` loads that partner's config before CODAP
renders. The id is exactly 20 ASCII letters and digits (a token-service resource
id). Any other value, an empty one or a repeated parameter is ignored and no
request is made. Links without `?partner=` load nothing and wait for nothing.

CODAP reads `config.json` from `<location><id>/`, where the location is chosen by
the address CODAP runs at:

| Host | Path | Environment |
| --- | --- | --- |
| `codap.concord.org` | `/app/`, `/app/version/<tag>/` (CODAP, latest and pinned) | production |
| `codap.concord.org` | `/app/partner-config/`, `/app/partner-lms-demo/` (the authoring page, and the mock page, which reads configs by the CODAP it embeds; see Mock partner LMS page) | production |
| `codap.concord.org` | everything else, including `/app/staging`, `/app/index-staging.html`, beta and `/app/branch/<name>/` | staging |
| any other host, including `codap3.concord.org` and `localhost` | every path | staging |

Each production row matches only that folder and its `index.html`; any other
file, even inside a production folder, is staging. There is no URL override, so
production CODAP never loads a staging config and a staging build can't be tried
against a real partner's config. The locations are:

- production: `https://cc-project-resources.s3.amazonaws.com/codap-partner-config/`
- staging: `https://token-service-files.s3.amazonaws.com/codap-partner-config/`

A partner's logo address (`partnerLogoUrl`) is in the same folder as its config,
built from the logo's validated file name. The environment rule, the locations,
the id check, the config and logo addresses and the config check all live in
`partner-environment.ts`, which the mock partner LMS page and the partner config
authoring page share; its header says what it may import. Don't swap in another
host rule already in the repo: `rollbar-settings.js` treats another release host like
`codap.concord.org` and gives `/version/<tag>/` no environment, and
`isProductionLogHost` in `logger.ts` reads only the first path segment, so it
takes `/app/branch/<name>/` for production.

A config is `{ "version": 1, "settings": { ... } }`. It is accepted only when its
`version` is in `kPartnerConfigVersions` (`partner-settings-manifest.ts`) and
`settings` is an object; its settings then go through the validation above.
CODAP waits for it behind the splash screen for at most 5 seconds
(`kPartnerConfigTimeout`), counted from the start of the request, because the
cloud-file-manager fixes its providers and labels when it starts. A missing,
broken, wrong-version or late config applies nothing, and CODAP opens as it does
for everyone else; the console shows a warning naming the config id and why.
With `hideSplashScreen` or `componentMode` the wait shows a blank page. Any
status other than success counts as missing: a missing production config returns 403 (that location can't be listed
publicly) and a missing staging one 404. Nothing retries a failed or late load,
and a config isn't cached for offline use.

The request uses `cache: "no-cache"`, so a saved change to a config shows on the
next load. Whatever saves a config (the authoring page, or a hand upload) must
give `config.json` `Cache-Control: no-cache`, so no cache on the way holds an old
copy either.

The applied config's id is `partnerSettings.configId`, set by `applyConfig`. It
goes into every log message as the top-level `partnerConfigId` field; see
[logging-architecture.md](logging-architecture.md).

Partner configs are an accepted risk: anyone with a login on a Concord portal can
publish a config in that portal's environment and share a link that shows their
own logo, name, terms link and documents. The validation above stops script
injection, not spoofed branding; checking a config's owner would need a
token-service change.

### Checking with a test config

Two hand-made configs sit in the staging location. `QrXXPTPCttyaWzII6app` sets
all ten settings. `iKPvX8SvXTlMFsdSBrWn` is a copy whose text values all start
with `<img src=x onerror=alert(1)>`, for checking that CODAP drops markup and
nothing runs; only its terms link and four hide settings apply. Re-uploading
either needs write access to the staging location, and keeps the cache rule
above.

No Cypress spec uses a partner link, because the config would be read over the
network from the staging location; unit tests cover the partner logic.

A local build shows Google Drive only with the keys in `.env` that
[google-drive.md](../doc/google-drive.md) describes, so check `hideGoogleDrive`
on a branch build or with that file in place.

Log messages are sent only from `*.concord.org` hosts, so check `partnerConfigId`
in outgoing log requests on a branch build, not on localhost (where the `logger`
debug flag prints each message to the console instead). Branch builds send to the
production log server, because of the `isProductionLogHost` rule above.

### The settings manifest

Every build writes `partner-settings.json` next to `index.html`, built from the
registry by `buildPartnerSettingsManifest()` (`partner-settings-manifest.ts`), so
the partner config authoring page can check a config against a specific CODAP
version at `/app/version/<tag>/partner-settings.json`. Its format, which that
page validates:

```json
{
  "manifestVersion": 1,
  "configVersions": [1],
  "settings": { "hideGoogleDrive": "boolean", "partnerName": "string", ... }
}
```

`settings` maps every partner setting to its type, and `configVersions` lists the
config versions this build accepts. `webpack.config.js` evaluates the manifest
module through `scripts/partner-settings-manifest.js`, whose header says what the
module may import.

## Where partner settings show

`partner-branding.ts` turns the applied config into what CODAP shows:
`getPartnerLogo()` gives the logo's address in the config's folder and its alt
text, and `getPartnerTerms()` gives the terms link and its label.

| Setting | Shown |
| --- | --- |
| `partnerLogo` | The header, after the CODAP logo (the cloud-file-manager's `secondaryLogo` option); the About dialog's About view and welcome view, beside CODAP's logo. Hidden wherever it fails to load. |
| `partnerName` | The About and welcome views, under the partner logo, and in the terms link's label. |
| `partnerTermsUrl` | The About view's links row, after Concord's Terms of Use, and the Help menu, after Privacy Page. Labeled "`<name>` Terms of Use", or "Partner Terms of Use" without a name. Opens in a new tab with no access to CODAP's. |
| `partnerDocuments` | The Open dialog's document tab, in place of Example Documents, under `partnerDocumentsLabel` or "Partner Documents". Opens from `#file=partner:<name>`; on a partner link with documents, `#file=examples:` finds no provider. |
| `partnerDocumentsLabel` | That tab's label; ignored without documents. |
| `partnerStorageDemoLabel` | A demo storage tab (the cloud-file-manager's `placeholderStorage`), the first storage tab in the Open, Save and export dialogs, so Save and export open on it unless the open document came from another storage tab. It saves nothing, and the cloud-file-manager never saves to it automatically. |
| `hideGoogleDrive` | Hides Google Drive in the Open, Save and export dialogs. |
| `hideLocalFile` | Hides local files in the Open, Save and export dialogs, the Import dialog's local-file tab, and the graph's "Add background image" item. |
| `hideShare` | Hides the File menu's Share entry and the Revert submenu's "Shared view...". |
| `hidePlugins` | Hides the Plugins button. |

Partner text is rendered only as React text or attribute values, or passed to
the cloud-file-manager as an option value, and is shown as written in every
language; only CODAP's own labels are translated. The one exception: the
cloud-file-manager shows document and folder names and descriptions as text, but
passes the documents label and the demo storage label through its own
translation function first, so a label containing `%{...}`, or equal to one of
its `~` string keys, isn't shown as written. That function looks labels up in
plain objects and fails on anything but a string, so a label naming a built-in
object property would crash the Open and Save dialogs; the validator drops such
text.

The logo's address needs the config id, so a logo set with `setSettings` alone,
as a test might, shows nowhere. Tests that need the logo set it with
`applyConfig`.

The header logo uses the cloud-file-manager's `secondaryLogo` option, which first
shipped in its `2.4.0-pre.1` prerelease (npm's `next` tag). `package.json` pins
a 2.4.0 prerelease exactly, with no `~` or `^`, until a cloud-file-manager release
that includes the option replaces it.

On a partner link with an applied config, the welcome view doesn't open when
CODAP starts straight into a document (`?url=`, `#shared=`, `#file=` or
`#copy=`); on regular CODAP it still does. `#newInFolder=` starts a new, empty
document, so the welcome view still opens for it. A partner link whose config is
missing, rejected or late counts as regular CODAP. "Don't show this again" is one
choice per browser, shared by every partner link and regular CODAP. Concord's
announcement banner doesn't show on a partner link with an applied config.

Hiding is a convenience, not a lock. Dropping a file or a URL, plugin links
(`di=`), the Web Page tile and the plugin API all still work, and removing
`?partner=` gives regular CODAP. A `#file=` link naming a hidden storage option
shows the cloud-file-manager's "no provider" message. CODAP applies a config as
it is: one that hides Google Drive and local files without a demo label gets
Save and export dialogs with no tabs. The partner config authoring page refuses
to save such a config; nothing in CODAP itself checks it.

## Mock partner LMS page

`partner-lms-demo.html` is a made-up course page, labeled "Demonstration mockup", with
CODAP in a plain iframe, for showing publishers partner-branded CODAP inside a course
page. Give it a config with `?partner=<config id>`; it passes the id to the CODAP it
embeds and shows the config's logo in its own header. CODAP opens on the config's
first document (looking inside folders in order), as a lesson link would, so the
welcome view doesn't open. Documents whose names a link can't open are dropped by
validation (see Validation); with no other documents, or a
config that is missing, late or ignored, it opens empty and the welcome view shows
as on any partner link. Without a valid id it embeds regular CODAP and shows no
logo.

It embeds the CODAP deployed beside it, and reads its config from that CODAP's
partner config location, not its own:

| Page | Embeds | Reads configs from |
| --- | --- | --- |
| `/app/partner-lms-demo/` | `/app/` | production |
| `/app/partner-lms-demo-staging/` | `/app/staging` | staging |
| `codap3.concord.org/partner-lms-demo/`, `/partner-lms-demo-staging/` | `/`, `/staging` | staging |
| `/app/version/<tag>/partner-lms-demo.html` | that version's `index.html` | production |
| `/app/branch/<name>/partner-lms-demo.html`, the dev server | that build's `index.html` | staging |

The release copies need their trailing `/`: without it the site redirects to a
missing page. The page shows the logo only when CODAP would: the config's version is
accepted and the logo passes validation. The page and CODAP fetch the config
separately, so they can disagree: if only the page's request fails or times out,
CODAP shows the partner's branding while the page shows no logo and CODAP opens no
document. The code is in `src/partner-lms-demo/`, built
as its own webpack entry, so it bundles only the partner-settings modules it uses, not the CODAP app. The page and its CODAP share a
host, so it shows how CODAP looks inside a course page, not what a partner's
cross-origin iframe changes, such as storage partitioning or sign-in pop-ups.

The production and staging release workflows promote `partner-lms-demo-top.html` with
`.github/scripts/release-top-page.sh`; see [deploy.md](../doc/deploy.md).

## Partner config authoring page

`partner-config.html` is where Concord staff make and edit partner configs: sign in
with the Learn Portal, pick one of your configs, edit it in a form built from the
registry, open it in CODAP or in the mock partner LMS page, and copy a partner
link. The code is in `src/partner-config/`, built as its own webpack entry with plain React, native
controls and its own styles (no Chakra or MobX), so it bundles none of CODAP. It
imports only `partner-environment.ts`, `partner-setting-values.ts`,
`partner-settings-manifest.ts` and the registry, never CODAP's app modules. It uses the token service and S3 client that
CODAP already bundles through the cloud-file-manager, so `oss-libraries.json`
already lists them; a library only this page used would be added to it.

| Page | Portal | Configs | Open in CODAP | Open in mock LMS page |
| --- | --- | --- | --- | --- |
| `/app/partner-config/` | `learn.concord.org` | production | `/app/?partner=<id>` | `/app/partner-lms-demo/?partner=<id>` |
| `/app/partner-config-staging/` | `learn.portal.staging.concord.org` | staging | `/app/staging?partner=<id>` | `/app/partner-lms-demo-staging/?partner=<id>` |
| `/app/branch/<name>/partner-config.html`, the dev server | `learn.portal.staging.concord.org` | staging | that build's `index.html?partner=<id>` | that build's `partner-lms-demo.html?partner=<id>` |

Both addresses come from `getPageBesidePage` in `partner-environment.ts`, which the
mock page also uses to find its CODAP, so each page opens the copy deployed with it,
which reads the same environment's configs.

The environment comes from `getPartnerEnvironment` on the page's own address, with
no override. The page won't run with a `token-service-url` parameter, since the
token-service client would send its JWT to any server that names.

### Signing in

The page signs in with the portal's implicit flow as client
`codap-partner-config`. The portal matches the return address exactly, so only
registered addresses can sign in: `/app/partner-config/` and
`/app/partner-config-staging/` (each with and without `index.html`),
`/app/branch/main/partner-config.html`, and `http://localhost:8080/partner-config.html`
(`npm start`). Other branch builds and versioned copies can't sign in. The page
sends its origin and path only, since the portal refuses a return address with a
query it wasn't registered with; the picked config (`?config=<id>`) waits in
`sessionStorage` across the sign-in and is put back afterward. Tokens are kept in
memory only, so a reload needs another sign-in, which the portal's session makes
quick.

Only portal admins (`extra.roles` from `/auth/user` includes `admin`) see the
editor. That is a convenience, not a lock: the token service lets any portal user
create configs. The author is signed out, at sign-in or mid-session, only when the
portal refuses the access token, which it does in one of three ways:

- a 400, 401 or 403 (the token-service JWT request answers 400 to an expired or
  unknown token),
- a redirect to its sign-in page (what `/auth/user` answers), which the page
  doesn't follow, since the sign-in page sends no CORS headers,
- or a page in place of JSON.

Any other failure, such as a 404, a 429 or a 5xx, fails just the action that
needed it.

### What it writes

Each config is a token-service `s3Folder` resource with tool
`codap-partner-config`, owned by the author who made it. Saving writes
`config.json` as `{ "version": 1, "settings": { ... } }` with
`Cache-Control: no-cache`, leaving out unset values (an off checkbox, empty text,
an empty list) and keeping any settings this build doesn't know. Values CODAP
would drop are flagged and block saving. Every write sets only `Cache-Control`
and `Content-Type` (unlike the cloud-file-manager's share writes, no
`Content-Encoding`), the type of a logo coming from its extension, not the browser.
A logo is stored under a new name,
`<random uuid>.<ext>` (`png`, `jpg`, `jpeg`, `gif` or `webp`, never SVG), with
`Cache-Control: public, max-age=31536000, immutable`, so a replaced logo shows at
once; the old file is deleted only after a save that no longer names it. An
upload that is never saved is deleted when the author picks another config, makes
or duplicates one, or goes Back; one abandoned by closing or reloading the tab
stays in the config's folder until the config is deleted. Delete
removes every file in the config's folder first, then the resource, since the
token service deletes only the resource and refuses credentials afterward, which
would leave the files public for good. It deletes `config.json` before the rest, so
a Delete that fails partway has already stopped the link applying the config, and
it lists the folder again until it is empty before deleting the resource, since a
save from another tab can write files meanwhile. If files keep appearing it gives
up after a few tries and says so, leaving the resource in place.

### Configs are public

In both environments the token service lists every config's id, name and
description to anyone without signing in, and every `config.json` and logo can be
read publicly. Nothing in a config, its name or its description should identify a
prospect during sales conversations.

### Document links

A document link is the document's file address. Sharing a document in CODAP gives
a link to CODAP (`https://codap.concord.org/app/?v=3#shared=<ref>`), not to the
document, and CODAP fails to load it as one. The page's share-link handling is in
`src/partner-config/share-links.ts`, and it is the page's alone: CODAP itself still
accepts a share link as a valid https link.

When a link from the Share dialog is pasted, dropped or autofilled into a
document's link, the page replaces it with the document's file address and
announces the change. A link counts when it is on a `concord.org` host and carries
a `#shared=`, `documentId` or `wrappedInteractive` parameter, or is embed code whose
iframe `src` is such a link; embed code for any other page gets the ordinary
message for a link that isn't one. A link typed a
character at a time is left alone, since part of one can name another document.

The page reads `<ref>` the way the cloud-file-manager does. It is either the file
address (`https://cfm-shared.concord.org/<id>/file.json`) or, for a document shared
through the old document store, a numeric id, which becomes the
cloud-file-manager's own address for it,
`https://models-resources.concord.org/legacy-document-store/<id>` (a redirect to
the file). The Share dialog's embed code and its LARA and Interactive API links
(`?documentId=<ref>`, possibly inside `?wrappedInteractive=`) are read the same way.

A share link already saved in a config, or one that names no file this way, is
flagged and blocks saving. The message gives the file address to use when the link
names one. The page never rewrites a loaded value.

The file is a copy of the document as last shared: it changes only when the author
updates the shared view in CODAP, and turning sharing off deletes it.

### Copy link and pinned versions

Open in CODAP, Open in mock LMS page and Copy link act on the saved config, so all
three are disabled while there are unsaved changes. A config the page can't read
offers no mock LMS page, which would show nothing of it. The pinned version applies
only to Copy link. On the production page, Copy link can pin a CODAP version: the
link becomes `/app/version/<tag>/?partner=<id>`, and before copying it the page
reads that version's settings manifest and warns, offering Copy anyway, when it
can't read the manifest (as for a version that predates partner configs), or the
version doesn't accept the config's version, or lacks a
setting the config uses, reads it as another type, or would drop its value. On
other pages, and for a config the page can't read, there is no version field and
the link is Open in CODAP's address.

### Setup in each environment

- The token service has a resource setting for tool `codap-partner-config`: type
  `s3Folder`, access rule type `user` only, folder `codap-partner-config` in the
  bucket the environment's config location names.
- The portal has a public client `codap-partner-config` with no scopes, whose
  redirect URIs are the sign-in addresses above, so signing in from a new address
  means adding it there first.
- The CORS rules of the bucket the config location names let the page's origin
  (`https://codap.concord.org`, and `http://localhost:8080` for `npm start` on
  staging) send `GET`, `PUT` and `DELETE` with any request header, since the S3
  client signs its uploads, deletes and folder listings with `Authorization`,
  `x-amz-*` and `amz-sdk-*` headers. Both buckets are shared with other projects,
  so a rule the page needs is added beside the existing ones, never in place of
  them.

### Left out on purpose

- Two tabs editing the same config: the last save wins.
- Shared editing: each config belongs to the author who made it, and sharing would
  need a token-service change.
- Checking "latest" links: only pinned links are checked against a manifest.
- Copying configs between environments, translating the page, and a beta or ai4vs
  copy of it.
- Warnings for a documents or demo storage label holding `%{...}` or a leading `~`
  (see "Where partner settings show"), and a check that document links allow
  cross-origin reads.

The production and staging release workflows promote `partner-config-top.html`
with `.github/scripts/release-top-page.sh`; see [deploy.md](../doc/deploy.md).

## Not built yet

- Limits on the length of partner text values or the size of a partner documents
  list.
- Partner text in more than one language. A partner text value, such as the
  logo's alt text or a label, is one string shown as written under every
  `?lang=`, so a partner can't serve students in two languages. The name is a
  proper noun and needs no translation.
