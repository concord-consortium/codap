# Mock partner LMS page

**Jira**: https://concord-consortium.atlassian.net/browse/CODAP-1764
**Repo**: https://github.com/concord-consortium/codap
**Implementation Spec**: [implementation.md](implementation.md)
**Status**: **In Development**

## Overview

A demonstration page, built and deployed with CODAP, that looks like a generic publisher's course page and embeds partner-branded CODAP in a plain iframe, so Kiley Brown can show publishers how CODAP would look inside their own course pages.

## Project Owner Overview

Publishers we talk to embed Concord tools from our URLs in plain iframes. This page shows that delivery: a made-up lesson page carrying the partner's logo, with CODAP inside it showing the same partner's branding (CODAP-1762) and hidden features (CODAP-1763). Kiley points it at any partner config with `?partner=<config id>`, so one page serves every partner demo. CODAP opens on the partner's first document, as a lesson link would, and stops showing Concord's own announcement banner on partner links, so a survey meant for regular CODAP users doesn't appear inside a partner's page. A visible "Demonstration mockup" label keeps it from passing for a real partner's site.

The page ships with every CODAP build and release, always beside the CODAP it embeds, so a branch build shows that branch's CODAP and a release or rollback never leaves the page ahead of CODAP. It also sets up the second-page build and release pattern that the partner config authoring page (CODAP-1760) reuses.

## Background

- **Stack.** CODAP-1758 (partner settings, on `main`), CODAP-1759 (loading `?partner=` configs and the shared module `v3/src/models/partner-settings/partner-environment.ts`), CODAP-1762 (partner branding) and CODAP-1763 (partner documents and hiding) come first. This story builds on CODAP-1763's branch. CODAP-1760 comes next and adds its own page to the build and release steps this story sets up (stream decision 51).
- **Stream sources.** Requirements R-1764-1 to R-1764-6, R-X-8, R-X-9, R-X-16, R-X-17, R-X-19 and R-X-33 in the stream's requirements, and decisions 20, 25, 30, 38, 41, 44, 51 and 52. Where they differ from Jira, Jira wins.
- **Embedding.** CODAP hides its menu bar only in `componentMode` or `embeddedMode` (`v3/src/models/ui-state.ts` `minimalChrome`). Nothing else in CODAP changes inside an iframe: the embedded-mode server starts only with `embeddedServer` (`use-embedded-mode.ts`), and the interactive API context needs `interactiveApi`, `launchFromLara` or `lara` (`url-params.ts` `hasInteractiveApiContext`). Checked on the dev server with a throwaway page that embeds `index.html?partner=QrXXPTPCttyaWzII6app` in a plain iframe: the embedded CODAP shows its menu bar with the partner logo after the CODAP logo, hides Plugins, and opens the welcome view with the partner logo and name.
- **Config and logo.** `partner-environment.ts` has the environment rule (`getPartnerEnvironment`), the config locations, the id check, `partnerConfigUrl`, `partnerLogoUrl` and `parsePartnerConfig`; `partner-setting-values.ts` has `validatePartnerSettings`. Both import only each other, the manifest module and the registry, so a second webpack entry can use them without pulling in CODAP. The staging test config `QrXXPTPCttyaWzII6app` has `partnerLogo` `{ "file": "logo-1.png", "alt": "Example Partner Learning logo" }`; its logo is served with `max-age=31536000, immutable`, and the same id at the production location returns 403.
- **Deploying.** CI builds with `DEPLOY_PATH` set (`branch/<name>/` or `version/<tag>/`) and `concord-consortium/s3-deploy-action` uploads `v3/dist` to `models-resources/codap3/<DEPLOY_PATH>`, served at `https://codap.concord.org/app/<DEPLOY_PATH>`. The action uploads files matching `*index.html` or `*index-top.html` with `Cache-Control: no-cache, max-age=0`, and every other file with `max-age=0` for branches and `max-age=31536000` for versions (`s3-update.ts`). The release workflows copy `version/<tag>/index-top.html` to the top level with `aws s3 cp`, which keeps the source's metadata: `/app/`, `/app/staging` and `/app/version/3.2.0/index-top.html` all answer `no-cache, max-age=0`, while `/app/version/3.2.0/favicon.ico` answers `max-age=31536000`. So `partner-lms-demo-top.html` in a version folder gets a one-year max-age, and a plain copy of it to the top level would carry that over (R12).
- **Addresses.** `https://codap.concord.org/app/staging` serves the staging copy and `/app/staging/` is a 404. `/app/version/3.2.0` (no trailing slash) redirects to `/codap3/version/3.2.0/`, which is a 404, so top-level folders work only with the trailing slash.

## Requirements

### The page

- **R1. A generic course page.** The page looks like a lesson page in a generic learning platform: a header with the partner's logo, a course and lesson title, a short lesson text, and CODAP embedded below it, filling the rest of the window so the page doesn't scroll at desktop or phone size (CODAP's frame stays at least 400px tall). It uses no real partner's name, trademark or styling. *Verify:* review of the page at desktop and phone sizes.
- **R2. "Demonstration mockup" label.** The page shows the words "Demonstration mockup" where they are visible without scrolling, at desktop and phone widths, with text contrast of at least 4.5:1. *Verify:* review at both widths.
- **R3. Plain iframe, normal mode.** CODAP is embedded in a plain iframe with the page's config id as `?partner=<id>` (and the lesson's document, R18), and no `embeddedMode`, `componentMode` or other mode parameter, so CODAP shows its full header with the partner logo. *Verify:* a unit test of the embed address; on the `main` branch page, CODAP's header shows the partner logo.
- **R4. Pointed at any config.** The page takes its config id from its own `partner` query parameter. *Verify:* the two staging test configs give two different pages (the markup copy shows no logo, R8).
- **R5. Invalid or missing id.** When `partner` is missing, repeated, or not a valid config id (20 ASCII letters and digits, CODAP-1759's check), the page requests no config, shows no partner logo, and embeds CODAP without `?partner=`. *Verify:* unit tests for a missing, repeated and malformed value, each asserting that no request is made.

### The embedded CODAP

- **R6. The CODAP deployed beside the page.** The page embeds this CODAP, chosen from the page's own address:

  | Page address | Embedded CODAP |
  | --- | --- |
  | `https://codap.concord.org/app/partner-lms-demo/` (or its `index.html`), the production release copy | `https://codap.concord.org/app/` |
  | `https://codap.concord.org/app/partner-lms-demo-staging/` (or its `index.html`), the staging release copy | `https://codap.concord.org/app/staging` |
  | any other address: `/app/version/<tag>/partner-lms-demo.html`, `/app/branch/<name>/partner-lms-demo.html`, localhost | the `index.html` in the page's own folder |

  The release copies are served only from `codap.concord.org`, so the first two rows are the same as `/app/` and `/app/staging` on the page's own host. *Verify:* unit tests for each row; the `main` branch page embeds `/app/branch/main/index.html`.

### The page's logo

- **R7. Config from the embedded CODAP's location.** The page reads `config.json` from the partner config location of the CODAP it embeds, by CODAP-1759's environment rule applied to the embedded CODAP's address, not the page's own, with `cache: "no-cache"`. So the production copy and versioned pages read the production location, and the staging copy, branch pages and localhost read the staging location. *Verify:* unit tests: a page at `/app/version/<tag>/partner-lms-demo.html` and at `/app/partner-lms-demo/` read the production location; `/app/branch/main/partner-lms-demo.html`, `/app/partner-lms-demo-staging/` and localhost read the staging location.
- **R8. The logo only when CODAP would show it.** The page shows the config's logo, with the config's alt text, only when CODAP would apply it: the config is accepted (CODAP-1759: an object whose `version` this build accepts, with a `settings` object) and `partnerLogo` passes CODAP-1758's validation. The logo loads only from the config's own folder (`partnerLogoUrl`). A missing, unreachable or rejected config, or a rejected logo, shows no partner logo and leaves the rest of the page working. *Verify:* unit tests with a version 2 config, a logo with no alt text, a logo named `logo.svg`, and a failed request; the markup copy `iKPvX8SvXTlMFsdSBrWn` on the `main` branch page shows no logo and runs nothing.
- **R9. Config text is text.** Every value the page shows from a config (only the logo's alt text, in this story) is set as text or an attribute value, never as page markup. *Verify:* review; the markup copy check in R8.
- **R10. A logo that fails to load is hidden,** as CODAP hides its own copy (CODAP-1762), so no broken-image icon shows. *Verify:* unit test.

### Build and deploy

- **R11. A page of its own in every build.** The page is a second page built from the CODAP v3 repo, with its own script, so it can use CODAP-1759's shared module. Every build has `partner-lms-demo.html` beside `index.html`, so every branch build serves it at `/app/branch/<name>/partner-lms-demo.html`, every tag at `/app/version/<tag>/partner-lms-demo.html`, and the dev server at `/partner-lms-demo.html`. Each deployed build also has `partner-lms-demo-top.html`, the copy the release workflows promote. CODAP's own pages (`index.html`, `index-top.html`) load only CODAP's script, and the mock page only its own. *Verify:* a production build's `dist` holds both pages, and each HTML file references only its own script; the deployed `main` branch page loads.
- **R12. Released with each production and staging release.** The production release workflow publishes the page at `https://codap.concord.org/app/partner-lms-demo/` and the staging release workflow at `https://codap.concord.org/app/partner-lms-demo-staging/`, each from the released tag, served as `text/html` with `Cache-Control: no-cache, max-age=0` like the released `index.html`, so a release or rollback shows on the next load. The beta and ai4vs release workflows are unchanged and have no mock page. *Verify:* review of the workflow change; the next regular CODAP release runs it.
- **R13. Releasing a tag without the page.** Releasing or rolling back to a tag that has no `partner-lms-demo-top.html` (any tag built before this story) succeeds, deletes that environment's deployed mock page, and prints a notice in the run's log; the steps and jobs after it (the Rollbar deploy record) still run. *Verify:* review of the workflow change.
- **R14. Regular CODAP unchanged.** CODAP's pages, their behavior, the names of its script and CSS files (`assets/index.[contenthash].js`, `assets/main.[contenthash].css`) and the third-party library list in the About dialog are unchanged by the second page (Doug, stage 8: nothing renamed). *Verify:* existing Jest and Cypress suites pass; a production build's `index.html` loads `assets/index.<hash>.js` and `assets/main.<hash>.css`; `oss-libraries.json` from a production build is unchanged.

### The lesson's document

- **R18. CODAP opens on the lesson's document.** When the config has documents, the embedded CODAP opens the first one in the config's list that CODAP can open from a link (looking inside folders in order), as a real lesson link would, so the page shows data and CODAP's welcome view doesn't open (CODAP-1762 skips it on a partner link that opens a document). The page validates the list as CODAP does, so it never opens a document CODAP drops, and passes over a name the cloud-file-manager can't open from a link (one containing `:`, or the text `%20` or `%25`), which would open as an error alert. With no documents, or a config that is missing, late (after CODAP's own 5-second wait) or ignored, CODAP opens empty with `?partner=`, and the welcome view shows as on any partner link. The lesson text is generic, since the document differs per partner (Doug, after stage 9). *Verify:* unit tests for the first document inside a folder, a name with `:`, `%20` or `%25`, a list with no documents, an ignored config and a late one; on the dev server, the staging test config opens Mammals with no welcome view.

### Regular CODAP's announcement banner

- **R17. No announcement banner on partner links.** When a partner config is applied, CODAP doesn't show Concord's announcement banner (today the CODAP Community Survey), on the mock page or on any other partner link; regular CODAP keeps it. Concord's announcements are for regular CODAP users, not a partner's teachers and students (Doug, after stage 9). *Verify:* unit tests; on the dev server, no banner on the mock page with either staging test config, and the banner on regular CODAP while Concord's banner config is on.

### Accessibility

- **R15.** The page has a language, a title, a main landmark and a heading structure; the iframe has a title naming CODAP; the partner logo has the config's alt text; the label meets R2's contrast. *Verify:* review with the browser's accessibility tree.

### Documentation

- **R16.** `v3/docs/partner-settings.md` describes the mock page: its addresses (the top-level ones end in `/`), the `partner` parameter, the document it opens, which CODAP it embeds and which location it reads. It also says the announcement banner doesn't show on partner links. `v3/doc/deploy.md` lists the mock page among what the production and staging release workflows copy, including the deletion for older tags and the no-cache header. *Verify:* review.

## Technical Notes

- `v3/webpack.config.js` has one entry (`./src/index.tsx`), `output.filename` `assets/index.[contenthash].js`, an `index.html` HtmlWebpackPlugin, an `index-top.html` one built only when `DEPLOY_PATH` is set (`publicPath: DEPLOY_PATH`), and the dev-only `embedded-mode-harness.html` (`inject: false`). HtmlWebpackPlugin injects every entry's chunks unless `chunks` is set, so each instance needs `chunks` once a second entry exists.
- `DEPLOY_PATH` is relative (`version/<tag>/`). `index-top.html` works with it because it is copied to the top level; `partner-lms-demo-top.html` is copied one folder down (`codap3/partner-lms-demo/index.html`), so its `publicPath` is `'../' + DEPLOY_PATH`.
- `CleanWebpackPlugin` empties `dist` on each build, so a throwaway page put in `dist` for the dev server disappears on the next build.
- The release workflows use `aws s3 cp` from `version/<tag>/` to the top level, in a single `release` job with a `rollbar` job after it (`needs: release`). `aws s3 cp` fails when the source is missing, which would skip the Rollbar job.
- **Checked by building it (throwaway, removed).** A production build with a second entry, `chunks` on every page and `[name]` in `output.filename`, with `DEPLOY_PATH=version/zz-test/`, gave `index.html`, `index-top.html`, `partner-lms-demo.html` and `partner-lms-demo-top.html`, each loading only its own script and CSS; the page's script was 4.5 KB and `oss-libraries.json` was byte-identical to the build without the page. Served from a copy of the deployed layout, `/app/partner-lms-demo/index.html` loaded its assets from `../version/zz-test/`, and a relative `index.html` embed resolved to the page's own folder there, which is why the release copies need R6's fixed targets.
- Partner settings docs: `v3/docs/partner-settings.md`. Deploy docs: `v3/doc/deploy.md`. Release process: `v3/README.md` Deployment section and the repo's `codap-v3-build` skill, which verifies the promoted `index` pages and needs no change for this story.

## Out of Scope

- Showing the partner name, terms link or documents on the page itself; only the logo comes from the config (Jira).
- Keeping focus on the course page when the embedded CODAP opens its welcome view (only when the config has no documents, R18), which takes focus inside the iframe on load as it does on any partner link.
- Making `/app/partner-lms-demo` and `/app/partner-lms-demo-staging` work without the trailing slash; like `/app/version/<tag>`, CloudFront redirects them to a 404.
- Translating the page; it is an English-language demo for Kiley.
- A beta or ai4vs mock page.
- The end-to-end check that a saved config change shows on an immediate reload of the page; CODAP-1760 owns it (decision 51).
- Rollbar or analytics on the page.
- Recovering when CODAP's own config request fails after the page's succeeded. CODAP then opens with the welcome view and an alert that no provider can open the document, as any partner lesson link (`?partner=<id>#file=partner:<name>`) does when its config doesn't load (CODAP-1763).
- Showing cross-origin embedding. The page and its CODAP share `codap.concord.org` (or localhost), while a real partner embeds CODAP from its own site, where the browser may partition CODAP's storage and limit sign-in pop-ups (Google Drive). The page shows how CODAP looks in a course page, not how it behaves cross-origin.

## Open Questions

### RESOLVED: Judgment call: what the page embeds when the id is missing or invalid
**Options considered**:
- A) Embed CODAP with `?partner=` carrying the raw value; CODAP ignores an invalid one.
- B) Embed CODAP without `?partner=`.

**Decision**: B (R5). The page never copies an unchecked value into an address, and CODAP opens as regular CODAP either way. Confirmed by Doug at stage 8.

### RESOLVED: Judgment call: the released copy's cache header
**Options considered**:
- A) Copy `partner-lms-demo-top.html` as the release copies `index-top.html`, keeping its metadata.
- B) Set `Cache-Control: no-cache, max-age=0` on the copy.
- C) Rename the files to match the deploy action's `*index.html` pattern.

**Decision**: B (R12). A keeps the one-year max-age the deploy action gives non-index files in a version folder, so the top-level page would not change on the next release or a rollback (checked against the action's `s3-update.ts` and the deployed headers). C would change the addresses Jira names.

### RESOLVED: Judgment call: the page shows only the logo from the config
**Options considered**:
- A) Logo only.
- B) Logo and partner name.

**Decision**: A. Jira names only the logo; the partner name already shows in the embedded CODAP's welcome and About views.

### RESOLVED: Low confidence: top-level addresses without the trailing slash
**Context**: `https://codap.concord.org/app/version/3.2.0` redirects to `/codap3/version/3.2.0/`, a 404, so `/app/partner-lms-demo` and `/app/partner-lms-demo-staging` without the slash would land on a 404 too once released. Fixing the redirect is CloudFront work outside this repo.
**Options considered**:
- A) Accept it as a known limitation and document that the addresses end in `/`.
- B) Make the page work at both addresses.

**Decision**: A. B can't be done in this repo: the redirect happens in CloudFront before any page is served, and copying the page to an extensionless `partner-lms-demo` object (as `staging` is) would break its relative `../version/<tag>/` asset path. Jira's addresses already end in `/`, and R16's docs say so.

### RESOLVED: Low confidence: the welcome view takes focus inside the iframe
**Context**: In the dev-server check, the embedded CODAP's welcome view put focus on "Get started" inside the iframe as soon as it loaded, so a keyboard user starts inside CODAP rather than at the top of the course page.
**Options considered**:
- A) Accept it as regular CODAP behavior and note it.
- B) Have the page keep focus on itself.

**Decision**: A. The welcome view takes focus the same way on any partner link, and taking focus back from a same-origin iframe would mean reaching into CODAP's document from the page. Listed under Out of Scope. After stage 9 Doug brought the announcement banner into scope (R17) and had CODAP open the lesson's document (R18), which skips the welcome view whenever the config has documents; the focus behavior remains for configs without them.

## Self-Review

Roles: Senior Engineer (build), DevOps Engineer (deploy and release), Security Engineer, QA Engineer, Product Manager (Kiley's demo), WCAG Accessibility Expert. Each finding was checked against the repo, the deploy action's source or the deployed site before it was written here.

### DevOps Engineer

#### RESOLVED: R12 didn't say the released copy's content type
Setting `Cache-Control` on an S3-to-S3 copy means replacing the source's metadata (`aws s3 cp --metadata-directive`), which also replaces its `Content-Type` unless one is given. R12 now says the released page is served as `text/html`, so the check covers both headers.

### Product Manager

#### RESOLVED: the mock is same-origin, a real partner's embed is not
The page embeds CODAP from its own host, so it can't show what a partner's cross-origin iframe changes (storage partitioning, sign-in pop-ups). Added to Out of Scope, so the demo isn't read as proof of those.

### Self-review round 2

Roles: Product Manager (Kiley's demo walkthrough, run in the browser), Edge-case Hunter (document names), Teacher and Student (CODAP inside the frame). Each finding was reproduced on the dev server with the plan's code applied as throwaway code, serving made-up configs through the browser's request routing.

#### RESOLVED: a first document whose name holds `:` opens as an error
**Context**: CFM reads `#file=partner:<name>` by decoding the hash value and then `split(':')`, keeping only the second piece (`client.ts`), so `#file=partner:Lesson%201%3A%20Intro` asks for "Lesson 1" and CODAP shows "Unable to load 'Lesson 1'" on an empty document instead of the lesson. Run inside the mock page: "Lesson 1: Intro" fails this way; "Café & Crème #2", "50% sample", "Graphs+Tables=Fun" and "Unit 1/Mammals" open. A name holding the literal text `%20` or `%25` also fails, since CFM decodes until neither is left. CODAP-1758 accepts all of these names, and a curriculum title with a colon is likely. The same CFM code writes and reads the hash CFM sets after opening a partner document from the File menu, so a reload of any partner link on such a document fails too; the page only makes it the first thing a demo shows.
**Options considered**:
- A) In this story, `getFirstPartnerDocumentName` skips names containing `:` (the realistic case), so the page opens the first document CODAP can open by link; one condition and one test row. R18 becomes "the first document CODAP can open from a link".
- B) Leave the page as is; note in R16's docs that a first document named with `:` opens as an error, and have CODAP-1760's form warn about `:` in document names.
- C) Fix CFM to split at the first `:` only, in both places `client.ts` splits `fileParams`, which fixes the page and every partner link; it needs a CFM release and a pin change, outside this repo and this story.

**Recommendation**: A here, with C recorded as a follow-up for CFM. A keeps Kiley's demo from opening on an error alert whatever CFM version is pinned, and C removes the cause for real partner links.

**Decision**: A (Doug), skipping names with `:`, `%20` or `%25`, the exact cases CFM's `#file=` handling can't open; no follow-up story is recorded for CFM.

#### RESOLVED: the spec didn't say what happens when only CODAP's config request fails
With the page's request answered and the embedded CODAP's request failing (run), CODAP opens with the welcome view and an error that no provider can open the document, because the page already put `#file=partner:Mammals` in the address. The page can't see CODAP's request, and any partner lesson link behaves the same way, so it is now listed under Out of Scope.

### Checked, nothing found (round 2)

- **Product Manager:** at 1280 by 800 and 390 by 844, `QrXXPTPCttyaWzII6app` shows the page logo and opens Mammals with no welcome view and no banner; the markup copy shows no logo, no alert and no banner; no id and `?partner=abc` embed regular CODAP with its banner. No page scroll either way, the label is visible at both widths, and the frame is 615px and 553px tall.
- **Teacher and Student:** CFM builds New-in-tab and Make a copy addresses from the iframe's own `location.search`, so they keep `?partner=`; New in place only clears the iframe's hash. The page never reads the iframe's address after setting it, so CFM's hash changes don't affect it.

### Self-review round 3

Roles and checks are in implementation.md's round 3; one finding touched this file.

#### RESOLVED: the page script's size was stale
Technical Notes said the page's script was 3.5 KB; the build of the current plan gives 4,560 bytes. It now says 4.5 KB.
