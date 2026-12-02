# Partner Branding in CODAP

**Jira**: https://concord-consortium.atlassian.net/browse/CODAP-1762
**Repo**: https://github.com/concord-consortium/codap
**Implementation Spec**: [implementation.md](implementation.md)
**Status**: **In Development**

## Overview

On a partner link (`?partner=<config id>`), CODAP shows the partner's logo in its header, About dialog and welcome view, the partner's name in the About dialog and welcome view, and the partner's terms link in the About dialog and the Help menu, all beside CODAP's and Concord's own branding. A partner link that opens straight into a document skips the welcome view. Without a partner config CODAP is unchanged.

## Project Owner Overview

Concord is building a partner-branded CODAP for publishers: "Partner CODAP, powered by Concord". Earlier stories gave CODAP partner settings (CODAP-1758) and a `?partner=` link that loads a partner's config before CODAP starts (CODAP-1759), but nothing a user sees uses them yet. This story makes the branding visible: the partner's logo next to the CODAP logo, the partner's name in the About dialog and welcome view, and a link to the partner's terms beside Concord's. The CODAP logo, Concord's attribution and Concord's Terms of Use always stay, and CODAP's colors, fonts and layout don't change.

It also stops the welcome view from covering a document that a partner link opens directly, since a partner's lesson link should land students in the lesson. Regular CODAP keeps showing the welcome view as it does today. The header logo needs a cloud-file-manager (CFM) option added by CFM-25, so this story moves CODAP onto CFM-25's prerelease.

## Background

**Partner settings and configs.** CODAP-1758 added `src/models/partner-settings/`: a registry of ten settings, validators, and a store read with `getPartnerSetting(name)`. CODAP-1759 (stacked below this story on its own branch) loads `config.json` from the partner config location for CODAP's environment when the link has `?partner=<20-character id>`, holds rendering behind the splash screen for up to 5 seconds, and applies an accepted config with `partnerSettings.applyConfig(id, settings)`, which records `partnerSettings.configId`. Its shared module `partner-environment.ts` gives `getPartnerEnvironment(hostname, pathname)` and `partnerLogoUrl(environment, id, file)`, which returns `undefined` for a file name that fails the image-name check. `docs/partner-settings.md` describes both stories.

This story uses three settings:

| Setting | Value after validation | Shown in |
| --- | --- | --- |
| `partnerName` | non-blank text with no `<` or `>` | About dialog, welcome view |
| `partnerLogo` | `{ file, alt }`, `file` a plain `png`/`jpg`/`jpeg`/`gif`/`webp` name, `alt` non-blank with no `<` or `>` | header, About dialog, welcome view |
| `partnerTermsUrl` | absolute `https:` link, no credentials, not a JSONP-style link | About dialog links row, Help menu |

Validation already drops any value that fails, so this story never sees markup in a partner value. It still renders every partner value only as React text or attributes, never as HTML, so the rendering is safe on its own.

**Header.** CFM draws CODAP's menu bar. CFM-25 adds `secondaryLogo: { url, alt }` to CFM's app options: CFM renders it after the About (CODAP logo) button, outside it, as a non-focusable `<img>` with the given alt text, and hides it if it fails to load, until its URL changes. CFM-25 is implemented on its own branch and bumps CFM to `2.4.0-pre.1`, which only differs from CODAP's current `~2.3.2` by CFM-25's changes. It is published to npm's `next` tag after CFM-25 merges; until then this story is built against a local link of CFM-25's build.

**About dialog and welcome view.** `src/components/about-dialog/about-dialog.tsx` has three views: `welcome` (CODAP logo, intro text, "Don't show this again", About and Get started buttons), `about` (CODAP logo, full name, version, copyright, license text, a links row of Terms of Use, Licensing details and Source on GitHub, and the acknowledgements button) and `libraries`. External links use `ExternalLink` (`src/components/common/external-link.tsx`), which sets `target="_blank"` and `rel="noopener noreferrer"` and adds a visually hidden "(opens in a new tab)".

**Help menu.** `getMenuBar()` in `src/lib/cfm/use-cloud-file-manager.ts` builds the Help menu: Help pages, Help forum, CODAP website, Privacy Policy (labeled "Privacy Page..."), a separator, and About CODAP. Each item opens its page with `window.open(url, "_blank")`. CFM renders menu item names as text.

**Welcome view.** `uiState.shouldShowWelcome` (`src/models/ui-state.ts`) is false for "don't show again", minimal chrome, standalone mode, and `sample`, `dashboard`, `di`, `noEntryModal` and interactive API launches. It is deliberately still true when a document opens automatically (CODAP-1595), and the existing test "should be true when a document opens automatically" covers `?url=`. `app.tsx` opens the welcome view in a mount effect, which runs before CFM reports `willOpenFile`. A document opens at startup from CODAP's `?url=` parameter or from CFM's hash parameters, which CFM reads with its own `getHashParam` (split on `&` and `=`, then decoded): `#shared=` (a shared view), `#file=` (a provider file or a URL), and `#copy=` (the tab File > Make a copy opens). `#newInFolder=` starts a new, empty document. An empty value opens nothing.

**Test configs.** The staging test config `QrXXPTPCttyaWzII6app` sets the name "Example Partner Learning", the logo `logo-1.png` (120 by 40 pixels) with alt "Example Partner Learning logo", and the terms link `https://example.org/terms`. Its markup copy `iKPvX8SvXTlMFsdSBrWn` starts every text value with `<img src=x onerror=alert(1)>`, so validation drops its name and its whole logo (the alt text fails) and keeps its terms link. Both live in the staging location, so localhost and branch builds read them.

## Requirements

### Logo

- **R1.** With a config that sets a logo, CODAP passes the partner logo to CFM as `secondaryLogo`, with the URL from `partnerLogoUrl` (CODAP's own environment, the applied config id, the logo's file name) and the config's alt text, so it shows in CODAP's header after the CODAP logo. Without a partner logo CODAP passes no `secondaryLogo`. *Verify:* a unit test of the options CODAP gives CFM with and without a logo; the test config on the branch build shows the logo in the header, with space between it and the version text after it (CFM-25 gives the logo an 8-pixel margin on each side; measured 8 pixels on the dev server with CFM-25's build).
- **R2.** The About dialog's main view and the welcome view show the partner logo, with the config's alt text, beside the CODAP logo in one row. The CODAP logo keeps its size (240 pixels wide), and the partner logo is capped at 72 pixels high and 180 wide so the row fits the dialog. *Verify:* About dialog tests with and without a partner logo; the test config on the branch build.
- **R3.** A partner logo that fails to load is hidden in the About dialog and the welcome view, as CFM hides it in the header, rather than showing a broken image. *Verify:* a test that fires the image's error event and finds no partner logo.

### Name

- **R4.** When the config sets a partner name, the About dialog's main view and the welcome view show it with the partner logo, directly under the logo in the partner block beside the CODAP logo, or in that block on its own when there is no logo. The partner logo stays centered on the CODAP logo either way. *Verify:* About dialog tests with name and logo in both views, name only, and neither.
- **R5.** On the branch build, a hand re-upload of the test config's `config.json` with a changed `partnerName` (with `Cache-Control: no-cache`) shows the new name in the About dialog after a reload; the original `config.json` is then restored with `no-cache`. *Verify:* by hand, by someone with write access to the staging partner config location.

### Terms link

- **R6.** When the config sets a terms link, the About dialog's links row shows it directly after Concord's Terms of Use link, and the Help menu shows it as an item directly after Privacy Policy. Concord's links and items all stay. *Verify:* About dialog and Help menu tests with and without a terms link.
- **R7.** The link is labeled "`<partner name>` Terms of Use" when a partner name is set, otherwise "Partner Terms of Use". Both labels are new translation strings with `V3.` keys, the first with the name substituted. *Verify:* helper and About dialog tests of both labels, and a Help menu test of the named label (the Help item shows the same helper's label); the strings are in `en-US.json5`.
- **R8.** Both open the partner's page in a new tab that can't control or navigate CODAP's tab. *Verify:* the About dialog link has `target="_blank"` and `rel="noopener noreferrer"` (a test); the Help item calls `window.open(url, "_blank", "noopener")` (a test); on the branch build, `window.opener` is `null` in each opened tab.

### Welcome view

- **R9.** When a partner config is applied and CODAP opens straight into a document, the welcome view does not open. "Straight into a document" means a non-empty `?url=`, or a non-empty `#shared=`, `#file=` or `#copy=` hash parameter, read the way CFM reads them. *Verify:* `shouldShowWelcome` tests for each form with a config applied (false), and for each form without one (true, as today); by hand on the branch build with a `#file=` link and a `url=` link, with and without `?partner=`.
- **R10.** Regular CODAP, and a partner link whose config wasn't applied (missing, rejected or late), keep today's welcome behavior. A config that is applied but sets no valid settings still counts as applied. *Verify:* the existing `shouldShowWelcome` tests pass unchanged; a test with an applied config and empty settings.
- **R11.** Known limitation, unchanged by this story: "Don't show this again" is saved per browser and applies to every partner link and to regular CODAP.

### Safety and accessibility

- **R12.** Partner text (the name, the logo's alt text, and the terms label built from the name) is rendered only as React text and attribute values, never through `dangerouslySetInnerHTML` or a translation that produces HTML. *Verify:* validation never lets markup through, so a unit test stubs the store's reads to return a name and alt text containing `<img src=x onerror=...>` and checks the About dialog shows the name literally, uses the alt text as given, and creates no extra element; on the branch build, `?partner=iKPvX8SvXTlMFsdSBrWn` shows no partner name or logo, the terms link labeled "Partner Terms of Use", and nothing runs.
- **R13.** The partner logo is not focusable in the header, the About dialog or the welcome view, and is announced by its alt text. The existing header and About dialog controls keep their order and labels, and the welcome view still starts with focus on Get started. *Verify:* tests that the About dialog's partner logo is an `img` with the alt text and no `tabindex` (an `img` is focusable only with one), and that the existing focus tests pass; on the branch build, tab through the header and About dialog with and without `?partner=`.

### Unchanged CODAP

- **R14.** With no partner config, CODAP looks and behaves exactly as today: the same header, About dialog, welcome view and Help menu. On partner links, CODAP's colors, fonts and layout don't change apart from the partner elements, and the CODAP logo, Concord's attribution and Concord's Terms of Use always show. *Verify:* the existing tests pass unchanged; a side-by-side check on the branch build with and without `?partner=QrXXPTPCttyaWzII6app`.
- **R15.** Embedded and component modes and Activity Player hide the menu bar today; this story adds no partner branding there.

### Dependency

- **R16.** CODAP depends on CFM `2.4.0-pre.1`, CFM-25's prerelease from npm's `next` tag, pinned exactly (no `~` or `^`). The final CFM release, and CODAP's move to it, come in a separate pull request after these stories. *Verify:* `package.json` and `package-lock.json` in the pull request.

### Documentation

- **R17.** `docs/partner-settings.md` says where `partnerName`, `partnerLogo` and `partnerTermsUrl` appear and states the partner-link welcome rule; the comment on `shouldShowWelcome` in `ui-state.ts`, which says the welcome view still opens when a document opens automatically, is updated to name the partner exception. *Verify:* review of the pull request.

## Technical Notes

- **Files:** `src/models/partner-settings/partner-branding.ts` (new: the logo's URL and alt text, and the terms link and its label, read by the header, the Help menu and the About dialog), `src/lib/cfm/use-cloud-file-manager.ts` (`secondaryLogo`, the Help item), `src/components/about-dialog/about-dialog.tsx` and `.scss` (logo, name, terms link), `src/models/ui-state.ts` (welcome rule), `src/utilities/translation/lang/en-US.json5` (new strings; the other language files come from POEditor), `package.json` and `package-lock.json`, and `docs/partner-settings.md`.
- **Reading settings:** settings are fixed before CODAP renders, so reading them when CFM initializes and when the About dialog renders is safe (`partner-settings.md`, "Reading a setting"). `uiState` is created at module load, before the config is applied, so the welcome rule reads `partnerSettings.configId` in the getter, not in the constructor.
- **Logo URL:** CODAP-1759 builds the config URL from `window.location`'s environment; the logo URL must use the same environment and `partnerSettings.configId`. With settings set by `setSettings` alone (as tests do) there is no config id, so there is no logo URL and no logo. `partnerLogoUrl` returns `undefined` for a bad file name, which validation has already ruled out, so an `undefined` URL means no logo.
- **`npm install`:** the pinned version can't install until CFM-25's prerelease is published. Until then the branch is built against a yalc link of CFM-25's build, which leaves `package.json` and the lockfile alone.
- **Translation:** `t(key, { vars })` returns a plain string, so a substituted partner name stays text when React renders it. `translateToElements` isn't needed.

## Verification of assumptions

Checked on the dev server (localhost, so the staging config location) with CFM-25's build linked in, using throwaway code that passed `secondaryLogo` from a helper built on `getPartnerSetting("partnerLogo")`, `partnerSettings.configId` and `partnerLogoUrl`, and added the welcome rule to `shouldShowWelcome`. The code was then removed.

- Before the change, `?partner=QrXXPTPCttyaWzII6app#file=examples:Mammals` opened Mammals with the welcome view over it and no partner logo in the header.
- With the change, the same link opened Mammals with no welcome view, and the header showed the test config's logo from the staging location with alt "Example Partner Learning logo", 35 pixels high, and `tabIndex` -1. So the config is applied before `app.tsx`'s mount effect reads `shouldShowWelcome`, and before CFM initializes.
- `#file=examples:Mammals` without `?partner=` still opened the welcome view over the document, with no partner logo.
- `?partner=iKPvX8SvXTlMFsdSBrWn` showed no partner logo, no element from the markup, and the welcome view as usual (no document opening).

## Out of Scope

- Partner documents, the demo storage tab and the hide settings (CODAP-1763).
- The mock partner LMS page (CODAP-1764) and the authoring page (CODAP-1760).
- Branding in embedded or component mode, Activity Player or LARA.
- A separate "Don't show this again" per partner.
- Translating partner-supplied text.
- CFM's alert and confirm dialogs rendering HTML (CFM-27, picked up by CODAP-1772).
- The final CFM release and CODAP's move to it.
- Refreshing the Help menu's labels on a language change (today's menu bar isn't rebuilt then either).

## Open Questions

<!-- Requirements-focused questions only (scope, acceptance criteria, business rules).
     Implementation questions go in implementation.md. -->

### RESOLVED: Judgment call: does `#copy=` count as opening straight into a document?
**Context**: Jira lists `#file=`, `url=` and shared-document links. File > Make a copy opens a new tab with `#copy=` and keeps the page's query, `?partner=` included, so on a partner link the copy would open behind the welcome view.
**Options considered**:
- A) Only the three forms Jira names.
- B) Also `#copy=`, since it is the same case: CODAP opens straight into a document.

**Decision**: B (Doug, stage 8). Jira's list reads as examples of "opens straight into a document", and Make a copy on a partner link is a supported path. `#newInFolder=` is left out: it opens a new, empty document.

### RESOLVED: Judgment call: what the About dialog shows with a name and no logo
**Context**: Jira says the name shows "beside the partner logo"; a config can set a name without a logo.
**Options considered**:
- A) Show the name only when there is a logo.
- B) Show the name on its own.

**Decision**: B (confirmed by Doug, stage 8). The name is still the partner's branding, and dropping it would make a missing logo hide a valid setting.

### RESOLVED: Judgment call: hide a partner logo that fails to load in the About dialog and welcome view
**Context**: A logo file can be missing even when the config names a valid file. CFM-25 hides the header logo on error.
**Options considered**:
- A) Leave the browser's broken-image rendering (which shows the alt text in a box).
- B) Hide it, as the header does.

**Decision**: B (confirmed by Doug, stage 8), so the three places behave alike.

### RESOLVED: Low confidence: layout of the partner logo and name in the About dialog and welcome view
**Context**: No design exists. Kiley's plan reads "Partner CODAP, powered by Concord".
**Options considered**:
- A) A partner row below CODAP's identity, centered.
- B) Partner logo above the CODAP logo.
- C) Partner logo beside the CODAP logo in one row.

**Decision**: C (Doug, stage 8). In both views the partner block (the logo, with the name under it) sits beside the CODAP logo, the partner logo centered on it (Doug, at implementation: the name shows in the welcome view too, and stays right under the logo). The CODAP logo keeps its 240-pixel width; the partner logo is capped at 72 pixels high and 180 wide, and the name wraps within 180 pixels, so the row fits the 520-pixel dialog. Checked on the dev server with the test config: the About view's row measured 418 pixels in a 500-pixel body, with the CODAP logo still 240 wide.

## Self-Review

Roles: Product Manager, Senior Engineer, Test Writer, Security Engineer, WCAG Accessibility Expert, Spec Consistency, Downstream (CODAP-1763, CODAP-1764).

### Spec Consistency

#### RESOLVED: No requirement covered the prose this story makes stale
`docs/partner-settings.md` lists no consumers of the three settings, and the comment on `shouldShowWelcome` (`ui-state.ts`) says the welcome view still opens when a document opens automatically, which stops being true on partner links. Added R17.

### Test Writer

#### RESOLVED: R13's "no tab stop" check named something an `img` can't fail
An `img` is never in the tab order unless it has a `tabindex`, so the check is now "no `tabindex`", which fails if one is added.

### Self-review round 1

Roles: Senior Engineer, Test Writer (mutation), Security Engineer, WCAG Accessibility Expert, Spec Consistency, Downstream (CODAP-1763, CODAP-1764).

#### Spec Consistency

##### RESOLVED: Technical Notes' file list left out the new module
The list named every changed file except `src/models/partner-settings/partner-branding.ts`, which the implementation adds and which the header, Help menu and About dialog all read. Added it.

##### RESOLVED: The Help item R6 places the terms after is labeled "Privacy Page..."
Jira and R6 call it Privacy Policy, while CODAP's English label (and the implementation's tests) say "Privacy Page...". Background now gives the label, so both names point at the same item.

##### RESOLVED: R16 came after R17
The Dependency section sat below Documentation, so the numbering ran out of order. Swapped the two sections; no requirement changed.

### Self-review round 2

Roles: Product Manager, Teacher/Student, Release/Operator, Commit Reviewer, Implementer. Every Jira acceptance criterion traces to a requirement with a check; no requirement changed. The round's fixes are in implementation.md.

### Self-review round 3

Roles: Code Reviewer (CODAP conventions), Comment Auditor, Test Reliability, Documentation Reviewer, Edge-case hunter. The round's other fixes are in implementation.md.

#### Documentation Reviewer

##### RESOLVED: R7's label rendered without the partner name
`"<partner name> Terms of Use"` is raw HTML in markdown (a `partner` tag with a `name` attribute), so the rendered spec showed `" Terms of Use"`. Put it in backticks.

##### RESOLVED: R7's check claimed tests the plan doesn't have
"Tests of both labels in both places" overstated the plan: the Help menu test checks only the named label. The Help item shows `getPartnerTerms()`'s label, whose two forms the helper tests cover, so R7 now names the tests that exist.

### Self-review round 4

Roles: Implementer (verbatim build), Localization Reviewer, Future Maintainer (CODAP-1772). No requirement changed; the round's fixes are in implementation.md.
