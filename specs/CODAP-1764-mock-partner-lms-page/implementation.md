# Implementation Plan: Mock partner LMS page

**Jira**: https://concord-consortium.atlassian.net/browse/CODAP-1764
**Requirements Spec**: [requirements.md](requirements.md)
**Status**: **In Development**

## Implementation Plan

Six commits, each building and passing on its own. No dependency or lockfile change: the page uses only CODAP's own partner modules, and the CFM pin comes from CODAP-1762's branch when this story is restacked.

Every code block below was built as throwaway code on this branch, then removed: `build:tsc`, `eslint` with both `eslint.config.mjs` and `eslint.build.config.mjs`, the page's 45 tests, the two new `ui-state` tests and `partner-config`'s tests pass; deleting the logo's error listener, or reading the config from the page's own address instead of the embedded CODAP's, each fails a test, as do removing the banner condition, the document hash, the folder search, the check for names a link can't open, or the config's time limit, or setting the iframe's address before the config loads. A production build with `DEPLOY_PATH=version/zz-test/` gave the four pages below, each loading only its own script and CSS, a 4.5 KB mock page script, and an `oss-libraries.json` identical to the build without the page. `partner-lms-demo-top.html`, served from `/app/partner-lms-demo/` beside a copy of that build at `/app/version/zz-test/`, loaded its script and CSS from `../version/zz-test/`.

### Name webpack output files by entry and give each page its chunks

**Summary**: Prepares `v3/webpack.config.js` for a second entry without adding one. With a second entry, HtmlWebpackPlugin would inject every entry's script into every page unless each instance lists its `chunks`, and `output.filename` needs `[name]` so the entries' scripts don't share a name. CODAP's own files keep their names. A commit of its own, so the build change is reviewed apart from the page.

**Files affected**:
- `v3/webpack.config.js`: a named `main` entry, an `output.filename` that keeps CODAP's script name and uses `[name]` for any other entry, a `chunkFilename` that keeps the lazy-loaded chunks at `assets/index.[contenthash].js`, `chunks: ['main']` on the `index.html` and `index-top.html` plugins.

**Estimated diff size**: ~14 lines

Nothing in CODAP's build is renamed (Doug, stage 8). The entry is named `main`, webpack's default name for a single entry, so the CSS keeps `assets/main.[contenthash].css`, and `output.filename` is a function that keeps `assets/index.[contenthash].js` for the `main` chunk and gives every other entry `assets/[name].[contenthash].js`. Webpack infers `chunkFilename` from a string `filename` but not from a function, so without its own `chunkFilename` CODAP's lazy-loaded chunks would move to the build's root as `[id].js`, with no content hash; `chunkFilename: 'assets/index.[contenthash].js'` keeps the name the deployed builds use for them (checked against `/app/version/3.2.0/`), and with it the production build is byte-identical to the one before this change. Checked in a throwaway production build with the mock page added: `index.html` and `index-top.html` load `assets/index.<hash>.js` and `assets/main.<hash>.css` as before (only the content hash differs, as on any build), and the page loads `assets/partner-lms-demo.<hash>.js` and `.css`. The embedded-mode harness has `inject: false` and needs no `chunks`.

```js
    new HtmlWebpackPlugin({
      filename: 'index.html',
      template: 'src/index.html',
      favicon: 'src/public/favicon.ico',
      templateParameters: indexHtmlTemplateParameters,
      chunks: ['main'],
    }),
    ...(DEPLOY_PATH ? [new HtmlWebpackPlugin({
      filename: "index-top.html",
      template: "src/index.html",
      favicon: "src/public/favicon.ico",
      templateParameters: indexHtmlTemplateParameters,
      publicPath: DEPLOY_PATH,
      chunks: ['main'],
    })] : []),
```

```js
    entry: {
      main: './src/index.tsx',
    },
    mode: 'development',
    output: {
      path: path.resolve(__dirname, 'dist'),
      // the release notes' asset sizes look for CODAP's script and lazy chunks as index.<hash>.js
      filename: ({ chunk }) =>
        chunk?.name === 'main' ? 'assets/index.[contenthash].js' : 'assets/[name].[contenthash].js',
      chunkFilename: 'assets/index.[contenthash].js',
    },
```

---

### Hide Concord's announcement banner on partner links

**Summary**: R17. CODAP shows Concord's announcement banner (today the CODAP Community Survey) unless the menu bar is hidden or CODAP runs under the interactive API. On a partner link it showed inside the mock page; Concord's announcements are for regular CODAP users, so a link with an applied partner config doesn't render it. A CODAP change, separate from the page, so it is its own commit.

**Files affected**:
- `v3/src/models/ui-state.ts`: `shouldRenderAnnouncementBanner` is false when a partner config is applied.
- `v3/src/models/ui-state.test.ts`: two tests in "chrome visibility".

**Estimated diff size**: ~20 lines

`ui-state.ts` already imports `partnerSettings` (for `shouldShowWelcome`). The banner's fetch and its "shown" log happen inside `AnnouncementBanner`, so not rendering it also skips both. `partnerSettings.configId` is set only by `applyConfig`, which runs before CODAP renders (CODAP-1759), so the banner never appears and then disappears.

```ts
  // Concord's announcements are for regular CODAP, not a partner's teachers and students
  get shouldRenderAnnouncementBanner() {
    return !this.minimalChrome && !hasInteractiveApiContext() && !partnerSettings.configId
  }
```

In `ui-state.test.ts`, after "should hide AnnouncementBanner when interactiveApi URL param is present" (the file already imports `partnerSettings` and `PartnerConfigId`):

```ts
    describe("on a partner link", () => {
      afterEach(() => {
        partnerSettings.setSettings({})
      })

      it("should hide AnnouncementBanner when a partner config is applied", () => {
        partnerSettings.applyConfig("QrXXPTPCttyaWzII6app" as PartnerConfigId, {})
        expect(new UIState().shouldRenderAnnouncementBanner).toBe(false)
      })

      it("should show AnnouncementBanner when settings are set without a partner config", () => {
        partnerSettings.setSettings({ partnerName: "Example Partner Learning" })
        expect(new UIState().shouldRenderAnnouncementBanner).toBe(true)
      })
    })
```

Checked on the dev server: with `?partner=QrXXPTPCttyaWzII6app`, inside the mock page, no `announcement-banner` element renders.

---

### Add the mock page's markup and logic, with tests

**Summary**: The page itself, apart from the build: its HTML template and a module that picks the embedded CODAP, reads the config id, loads the config's logo and first document, and wires them into the template. Everything is testable in Jest without webpack; the tests load the real template, so a renamed element id fails them. Covers R1 to R10, R15's markup and R18.

**Files affected**:
- `v3/src/partner-lms-demo/partner-lms-demo.html` (new): the page's template.
- `v3/src/partner-lms-demo/partner-lms-demo-page.ts` (new): `getPartnerLmsDemoConfigId`, `getEmbeddedCodapUrl`, `getEmbeddedCodapSrc`, `getFirstPartnerDocumentName`, `loadPartnerLmsDemoConfig`, `startPartnerLmsDemo`.
- `v3/src/partner-lms-demo/partner-lms-demo-page.test.ts` (new).
- `v3/src/models/partner-settings/partner-environment.ts`: `kPartnerConfigTimeout` moves here from `partner-config.ts`, so the page can wait as long as CODAP does without bundling CODAP's loader.
- `v3/src/models/partner-settings/partner-config.ts`, `partner-config.test.ts`: import `kPartnerConfigTimeout` from `partner-environment.ts`.

**Estimated diff size**: ~390 lines (about 235 of them tests)

The constant's move, in `partner-environment.ts` after `PartnerEnvironment`:

```ts
// how long CODAP, and the mock partner LMS page, wait for a partner config before going on without it
export const kPartnerConfigTimeout = 5000
```

`partner-config.ts` drops its own definition and its comment and adds `kPartnerConfigTimeout` to its `./partner-environment` import; `partner-config.test.ts` imports it from `./partner-environment` too. `docs/partner-settings.md` names the constant without its file, so it needs no change.

Notes:
- The page imports only `partner-environment.ts` and `partner-setting-values.ts`, which import nothing beyond the manifest module and the registry, and a type from `partner-branding.ts` (`import type`, erased at build, so `translate` isn't bundled).
- The release copies are recognized by path alone and embed a path on the page's own host (`/app/`, `/app/staging`), so on `codap.concord.org` they embed exactly the addresses R6 names, with no host literal beside `partner-environment.ts`'s. `/app/staging` stays without a trailing slash (`/app/staging/` is a 404).
- The config location comes from `getPartnerEnvironment` applied to the embedded CODAP's address (R7), so the versioned page, whose own address is staging, reads production.
- **The lesson's document (R18).** The page opens the config's first document, depth first through folders, as `#file=partner:<name>`, the address CODAP-1763 gives partner documents; on a partner link that opens a document, CODAP-1762 skips the welcome view. The name is encoded with `encodeURIComponent`; checked on the dev server inside the iframe, `#file=partner:Roller%20Coasters` opens that document from its folder, as the unencoded name does. The documents are validated as CODAP validates them, so a name CODAP drops (markup, no link) is never chosen. A name the cloud-file-manager can't open from a link is skipped too: it splits the `#file=` value at every `:` (`client.ts`), so "Lesson 1: Intro" would be looked up as "Lesson 1", and it keeps decoding a value that still holds `%20` or `%25` (`get-hash-param.ts`). Both rules were read in CFM-25's source and reproduced in the mock page; `&`, `#`, `%`, `+`, `/` and accented names open.
- **Waiting for the config.** The iframe's address depends on the document, so the page sets it after the config loads, aborting the request after `kPartnerConfigTimeout` as CODAP does; a late, missing or ignored config embeds CODAP with `?partner=` and no document. With no valid id the page embeds regular CODAP at once.
- `startPartnerLmsDemo` returns its promise only so tests can wait for it. The logo starts `hidden` with empty alt text, so nothing shows until a valid logo arrives, and its `error` listener hides it again (R10). The alt text is set as a property, never as markup (R9).
- The repeated-value check uses `URLSearchParams.getAll`, which treats `?partner=` and a missing value the same way CODAP's `urlParams` does: neither is a valid id.
- `data-testid`s on the logo, label and iframe follow the repo's convention and give the tests their selectors; the page has no other interactive element.

```html
<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Lesson 3: Looking for patterns (demonstration mockup)</title>
  </head>
  <body>
    <header class="lms-header">
      <img id="partner-logo" class="partner-logo" data-testid="partner-lms-demo-logo" alt="" hidden>
      <span class="lms-platform">Course Platform</span>
      <strong class="demo-label" data-testid="partner-lms-demo-label">Demonstration mockup</strong>
    </header>
    <main class="lms-lesson">
      <p class="lms-course">Grade 7 Science · Unit 2: Data and patterns</p>
      <h1>Lesson 3: Looking for patterns</h1>
      <p>
        Explore the data in CODAP below. Make a graph of two attributes you think are related, then
        describe the pattern you see and one question it raises.
      </p>
      <iframe id="codap-frame" class="codap-frame" data-testid="partner-lms-demo-codap" title="CODAP"></iframe>
    </main>
  </body>
</html>
```

```ts
import type { IPartnerLogo } from "../models/partner-settings/partner-branding"
import {
  getPartnerEnvironment, isValidPartnerConfigId, kPartnerConfigTimeout, PartnerConfigId, PartnerEnvironment,
  partnerConfigUrl, partnerLogoUrl, parsePartnerConfig
} from "../models/partner-settings/partner-environment"
import { PartnerDocumentItem, validatePartnerSettings } from "../models/partner-settings/partner-setting-values"

// the release copies of this page, each with the CODAP released beside it
const kReleasedPages: Array<[RegExp, string]> = [
  [/^\/app\/partner-lms-demo\/(index\.html)?$/, "/app/"],
  [/^\/app\/partner-lms-demo-staging\/(index\.html)?$/, "/app/staging"]
]

// the page's `partner` value, when it is a single valid config id
export function getPartnerLmsDemoConfigId(search: string): PartnerConfigId | undefined {
  const values = new URLSearchParams(search).getAll("partner")
  const [id] = values
  return values.length === 1 && isValidPartnerConfigId(id) ? id : undefined
}

/*
 * The CODAP deployed beside the page: the released CODAP for a release copy, otherwise the
 * index.html in the page's own folder (versioned and branch builds, the dev server).
 */
export function getEmbeddedCodapUrl(location: Pick<Location, "href" | "pathname">) {
  const released = kReleasedPages.find(([page]) => page.test(location.pathname))
  return new URL(released ? released[1] : "index.html", location.href)
}

/*
 * CODAP in its normal mode, so its header shows, opening the lesson's document from the partner's
 * list as a real lesson link would; with no config id it is regular CODAP.
 */
export function getEmbeddedCodapSrc(codapUrl: URL, id: PartnerConfigId | undefined, documentName?: string) {
  const src = new URL(codapUrl.href)
  if (id) {
    src.searchParams.set("partner", id)
    if (documentName) src.hash = `file=partner:${encodeURIComponent(documentName)}`
  }
  return src.href
}

/*
 * Whether the cloud-file-manager can open a partner document by name from a `#file=partner:` link.
 * It splits the link's value at every ":", and keeps decoding a value that still holds "%20" or "%25".
 */
function canOpenFromLink(name: string) {
  return !name.includes(":") && !/%20|%25/.test(name)
}

// the first document in a partner's list that a link can open, looking inside folders in order
export function getFirstPartnerDocumentName(items: PartnerDocumentItem[] | undefined): string | undefined {
  for (const item of items ?? []) {
    const name = "children" in item
      ? getFirstPartnerDocumentName(item.children)
      : canOpenFromLink(item.name) ? item.name : undefined
    if (name) return name
  }
  return undefined
}

export interface IPartnerLmsDemoConfig {
  logo?: IPartnerLogo
  documentName?: string
}

/*
 * What the page takes from the config, read from the partner config location of the embedded CODAP
 * and validated as CODAP validates it, so the page shows the logo and opens the document CODAP
 * would. Settles within CODAP's own wait for a config, with nothing for a config CODAP would ignore.
 */
export async function loadPartnerLmsDemoConfig(
  id: PartnerConfigId, environment: PartnerEnvironment, timeout = kPartnerConfigTimeout
): Promise<IPartnerLmsDemoConfig> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeout)
  try {
    const response = await fetch(partnerConfigUrl(environment, id), { cache: "no-cache", signal: controller.signal })
    if (!response.ok) return {}
    const config = parsePartnerConfig(await response.json())
    if (!config) return {}
    const settings = validatePartnerSettings(config.settings)
    const logo = settings.partnerLogo
    const logoUrl = logo && partnerLogoUrl(environment, id, logo.file)
    return {
      logo: logo && logoUrl ? { url: logoUrl, alt: logo.alt } : undefined,
      documentName: getFirstPartnerDocumentName(settings.partnerDocuments)
    }
  }
  catch {
    return {}
  }
  finally {
    clearTimeout(timer)
  }
}

export async function startPartnerLmsDemo(
  doc: Document = document, location: Pick<Location, "href" | "pathname" | "search"> = window.location
) {
  const frame = doc.getElementById("codap-frame") as HTMLIFrameElement | null
  const logo = doc.getElementById("partner-logo") as HTMLImageElement | null
  if (!frame || !logo) return

  const id = getPartnerLmsDemoConfigId(location.search)
  const codapUrl = getEmbeddedCodapUrl(location)
  if (!id) {
    frame.src = getEmbeddedCodapSrc(codapUrl, undefined)
    return
  }

  logo.addEventListener("error", () => { logo.hidden = true })
  const config = await loadPartnerLmsDemoConfig(id, getPartnerEnvironment(codapUrl.hostname, codapUrl.pathname))
  frame.src = getEmbeddedCodapSrc(codapUrl, id, config.documentName)
  if (!config.logo) return
  logo.alt = config.logo.alt
  logo.src = config.logo.url
  logo.hidden = false
}
```

```ts
import { readFileSync } from "fs"
import { join } from "path"
import {
  kPartnerConfigLocations, kPartnerConfigTimeout, PartnerConfigId
} from "../models/partner-settings/partner-environment"
import { PartnerDocumentItem } from "../models/partner-settings/partner-setting-values"
import {
  getEmbeddedCodapSrc, getEmbeddedCodapUrl, getFirstPartnerDocumentName, getPartnerLmsDemoConfigId,
  loadPartnerLmsDemoConfig, startPartnerLmsDemo
} from "./partner-lms-demo-page"

const kId = "QrXXPTPCttyaWzII6app" as PartnerConfigId
const kOtherId = "iKPvX8SvXTlMFsdSBrWn"
const kTemplate = readFileSync(join(__dirname, "partner-lms-demo.html"), "utf8")
const kLogo = { file: "logo-1.png", alt: "Example Partner Learning logo" }
const kDocumentUrl = "https://codap-resources.s3.amazonaws.com/example-documents/documents/mammals.codap"
const kDocuments: PartnerDocumentItem[] = [
  { name: "Unit 1", type: "folder", children: [
    { name: "Empty", type: "folder", children: [] },
    { name: "Roller Coasters", url: kDocumentUrl }
  ] },
  { name: "Mammals", url: kDocumentUrl }
]

function pageAt(href: string) {
  const { pathname, search } = new URL(href)
  return { href, pathname, search }
}

const originalFetch = global.fetch
let fetchMock: jest.Mock

function answerWith(body: unknown, ok = true) {
  fetchMock = jest.fn(() => Promise.resolve({ ok, json: () => Promise.resolve(body) }))
  global.fetch = fetchMock
}

afterEach(() => {
  global.fetch = originalFetch
  jest.useRealTimers()
})

describe("getPartnerLmsDemoConfigId", () => {
  it("returns a single valid id", () => {
    expect(getPartnerLmsDemoConfigId(`?partner=${kId}`)).toBe(kId)
  })

  it.each([
    ["missing", ""],
    ["empty", "?partner="],
    ["repeated", `?partner=${kId}&partner=${kOtherId}`],
    ["too short", "?partner=abc"],
    ["not alphanumeric", "?partner=QrXXPTPCttyaWzII6ap%2F"]
  ])("ignores a %s value", (_case, search) => {
    expect(getPartnerLmsDemoConfigId(search)).toBeUndefined()
  })
})

describe("getEmbeddedCodapUrl", () => {
  it.each([
    ["https://codap.concord.org/app/partner-lms-demo/", "https://codap.concord.org/app/"],
    ["https://codap.concord.org/app/partner-lms-demo/index.html", "https://codap.concord.org/app/"],
    ["https://codap.concord.org/app/partner-lms-demo-staging/", "https://codap.concord.org/app/staging"],
    ["https://codap.concord.org/app/partner-lms-demo-staging/index.html", "https://codap.concord.org/app/staging"],
    ["https://codap.concord.org/app/version/3.3.0/partner-lms-demo.html",
      "https://codap.concord.org/app/version/3.3.0/index.html"],
    ["https://codap.concord.org/app/branch/main/partner-lms-demo.html",
      "https://codap.concord.org/app/branch/main/index.html"],
    ["http://localhost:8080/partner-lms-demo.html", "http://localhost:8080/index.html"]
  ])("embeds the CODAP beside %s", (page, codap) => {
    expect(getEmbeddedCodapUrl(pageAt(page)).href).toBe(codap)
  })
})

describe("getEmbeddedCodapSrc", () => {
  it("adds the config id with no mode parameters", () => {
    expect(getEmbeddedCodapSrc(new URL("https://codap.concord.org/app/staging"), kId))
      .toBe(`https://codap.concord.org/app/staging?partner=${kId}`)
  })

  it("embeds regular CODAP without a config id", () => {
    expect(getEmbeddedCodapSrc(new URL("https://codap.concord.org/app/"), undefined, "Mammals"))
      .toBe("https://codap.concord.org/app/")
  })

  it("opens the lesson's document from the partner's list", () => {
    expect(getEmbeddedCodapSrc(new URL("https://codap.concord.org/app/branch/main/index.html"), kId, "Roller Coasters"))
      .toBe(`https://codap.concord.org/app/branch/main/index.html?partner=${kId}#file=partner:Roller%20Coasters`)
  })

  it("encodes a document name that holds characters with a meaning in the address", () => {
    expect(new URL(getEmbeddedCodapSrc(new URL("http://localhost:8080/index.html"), kId, "Café & Crème #2, 50% sample")).hash)
      .toBe("#file=partner:Caf%C3%A9%20%26%20Cr%C3%A8me%20%232%2C%2050%25%20sample")
  })
})

describe("getFirstPartnerDocumentName", () => {
  it("finds the first document, looking inside folders in order and past empty ones", () => {
    expect(getFirstPartnerDocumentName(kDocuments)).toBe("Roller Coasters")
  })

  it.each([
    ["a colon", "Lesson 1: Intro"],
    ["an encoded space", "Rates in %20"],
    ["an encoded percent sign", "Rates in %25"]
  ])("skips a document whose name has %s, which a link can't open", (_case, name) => {
    expect(getFirstPartnerDocumentName([
      { name, url: kDocumentUrl },
      { name: "Café & Crème #2, 50% sample", url: kDocumentUrl }
    ])).toBe("Café & Crème #2, 50% sample")
  })

  it("finds nothing in a list with no documents", () => {
    expect(getFirstPartnerDocumentName([{ name: "Empty", type: "folder", children: [] }])).toBeUndefined()
    expect(getFirstPartnerDocumentName(undefined)).toBeUndefined()
  })
})

describe("loadPartnerLmsDemoConfig", () => {
  it("reads the config without a cached copy and returns its logo and first document", async () => {
    answerWith({ version: 1, settings: { partnerLogo: kLogo, partnerDocuments: kDocuments } })
    expect(await loadPartnerLmsDemoConfig(kId, "staging")).toEqual({
      logo: { url: `${kPartnerConfigLocations.staging}${kId}/logo-1.png`, alt: kLogo.alt },
      documentName: "Roller Coasters"
    })
    expect(fetchMock).toHaveBeenCalledWith(`${kPartnerConfigLocations.staging}${kId}/config.json`,
      expect.objectContaining({ cache: "no-cache" }))
  })

  it.each([
    ["a config version CODAP doesn't accept", { version: 2, settings: { partnerLogo: kLogo } }],
    ["a logo with no alt text", { version: 1, settings: { partnerLogo: { file: "logo-1.png" } } }],
    ["an SVG logo", { version: 1, settings: { partnerLogo: { file: "logo.svg", alt: "logo" } } }],
    ["alt text with markup", { version: 1, settings: { partnerLogo: { file: "logo-1.png", alt: "<img src=x>" } } }],
    ["a config with no logo", { version: 1, settings: { partnerName: "Example" } }]
  ])("returns no logo for %s", async (_case, config) => {
    answerWith(config)
    expect((await loadPartnerLmsDemoConfig(kId, "production")).logo).toBeUndefined()
  })

  it.each([
    ["a config version CODAP doesn't accept", { version: 2, settings: { partnerDocuments: kDocuments } }],
    ["a document name with markup", { version: 1, settings: { partnerDocuments: [
      { name: "<img src=x>", url: kDocumentUrl }
    ] } }],
    ["a document CODAP drops", { version: 1, settings: { partnerDocuments: [{ name: "No link" }] } }]
  ])("returns no document for %s", async (_case, config) => {
    answerWith(config)
    expect((await loadPartnerLmsDemoConfig(kId, "production")).documentName).toBeUndefined()
  })

  it("returns nothing for a missing config", async () => {
    answerWith({}, false)
    expect(await loadPartnerLmsDemoConfig(kId, "production")).toEqual({})
  })

  it("returns nothing when the request fails", async () => {
    global.fetch = jest.fn(() => Promise.reject(new TypeError("Failed to fetch")))
    expect(await loadPartnerLmsDemoConfig(kId, "production")).toEqual({})
  })

  it("gives up on a config that doesn't arrive within CODAP's wait", async () => {
    jest.useFakeTimers()
    global.fetch = jest.fn((_url: string, init?: RequestInit) => new Promise((_resolve, reject) => {
      init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")))
    })) as jest.Mock
    const result = loadPartnerLmsDemoConfig(kId, "production")
    await jest.advanceTimersByTimeAsync(kPartnerConfigTimeout)
    expect(await result).toEqual({})
  })
})

describe("startPartnerLmsDemo", () => {
  function page() {
    const doc = document.implementation.createHTMLDocument()
    doc.documentElement.innerHTML = kTemplate
    const frame = doc.querySelector<HTMLIFrameElement>("[data-testid=partner-lms-demo-codap]")!
    const logo = doc.querySelector<HTMLImageElement>("[data-testid=partner-lms-demo-logo]")!
    return { doc, frame, logo }
  }

  it("embeds the CODAP beside the page on the config's first document and shows the config's logo", async () => {
    answerWith({ version: 1, settings: { partnerLogo: kLogo, partnerDocuments: kDocuments } })
    const { doc, frame, logo } = page()
    const started = startPartnerLmsDemo(doc,
      pageAt(`https://codap.concord.org/app/branch/main/partner-lms-demo.html?partner=${kId}`))
    expect(frame.hasAttribute("src")).toBe(false)
    await started
    expect(frame.src)
      .toBe(`https://codap.concord.org/app/branch/main/index.html?partner=${kId}#file=partner:Roller%20Coasters`)
    expect(fetchMock).toHaveBeenCalledWith(`${kPartnerConfigLocations.staging}${kId}/config.json`, expect.anything())
    expect(logo.hidden).toBe(false)
    expect(logo.getAttribute("src")).toBe(`${kPartnerConfigLocations.staging}${kId}/logo-1.png`)
    expect(logo.alt).toBe(kLogo.alt)
  })

  it.each([
    ["a versioned page", "https://codap.concord.org/app/version/3.3.0/partner-lms-demo.html", "production"],
    ["the production release copy", "https://codap.concord.org/app/partner-lms-demo/", "production"],
    ["the staging release copy", "https://codap.concord.org/app/partner-lms-demo-staging/", "staging"],
    ["a branch page", "https://codap.concord.org/app/branch/main/partner-lms-demo.html", "staging"],
    ["the dev server", "http://localhost:8080/partner-lms-demo.html", "staging"]
  ] as const)("reads the config for %s from the embedded CODAP's location", async (_case, href, environment) => {
    answerWith({ version: 1, settings: {} })
    const { doc } = page()
    await startPartnerLmsDemo(doc, pageAt(`${href}?partner=${kId}`))
    expect(fetchMock).toHaveBeenCalledWith(`${kPartnerConfigLocations[environment]}${kId}/config.json`,
      expect.anything())
  })

  it.each([
    ["missing", ""],
    ["repeated", `?partner=${kId}&partner=${kOtherId}`],
    ["malformed", "?partner=abc"]
  ])("requests no config and embeds regular CODAP for a %s id", async (_case, search) => {
    answerWith({ version: 1, settings: { partnerLogo: kLogo } })
    const { doc, frame, logo } = page()
    await startPartnerLmsDemo(doc, pageAt(`http://localhost:8080/partner-lms-demo.html${search}`))
    expect(fetchMock).not.toHaveBeenCalled()
    expect(frame.src).toBe("http://localhost:8080/index.html")
    expect(logo.hidden).toBe(true)
  })

  it("embeds CODAP with no document and keeps the logo hidden when the config is ignored", async () => {
    answerWith({ version: 2, settings: { partnerLogo: kLogo, partnerDocuments: kDocuments } })
    const { doc, frame, logo } = page()
    await startPartnerLmsDemo(doc, pageAt(`http://localhost:8080/partner-lms-demo.html?partner=${kId}`))
    expect(frame.src).toBe(`http://localhost:8080/index.html?partner=${kId}`)
    expect(logo.hidden).toBe(true)
    expect(logo.hasAttribute("src")).toBe(false)
  })

  it("hides a logo that fails to load", async () => {
    answerWith({ version: 1, settings: { partnerLogo: kLogo } })
    const { doc, logo } = page()
    await startPartnerLmsDemo(doc, pageAt(`http://localhost:8080/partner-lms-demo.html?partner=${kId}`))
    expect(logo.hidden).toBe(false)
    logo.dispatchEvent(new Event("error"))
    expect(logo.hidden).toBe(true)
  })
})
```

---

### Build the mock page as a second webpack entry

**Summary**: Adds the page's entry script and styles and the two HtmlWebpackPlugin instances, so every build has `partner-lms-demo.html` and every deployed build `partner-lms-demo-top.html` (R11). Covers R1, R2 and R15's styling.

**Files affected**:
- `v3/src/partner-lms-demo/partner-lms-demo.ts` (new): the entry.
- `v3/src/partner-lms-demo/partner-lms-demo.scss` (new).
- `v3/webpack.config.js`: the `partner-lms-demo` entry and its two pages.

**Estimated diff size**: ~90 lines

`partner-lms-demo-top.html` is promoted one folder below the top (`codap3/partner-lms-demo/index.html`), so its assets are `'../' + DEPLOY_PATH` away. The deploy action uploads both pages with the max-age of every non-`index` file (0 for branches, a year for versions); the release step sets the promoted copy's headers (next step). The page is a flex column the height of the window, and CODAP's frame takes the height left below the lesson (at least 400px), so the page doesn't scroll: checked in the browser at 950 by 880 (frame to 16px above the bottom, no scroll) and 390 by 844 (no scroll either way, label visible, frame 553px). The styles keep the label's text at `#1f2328` on `#ffd54f` and the course line at `#57606a` on `#f4f5f7`, both above 4.5:1 (R2); the header wraps, so the label stays visible at phone width.

```ts
import { startPartnerLmsDemo } from "./partner-lms-demo-page"
import "./partner-lms-demo.scss"

startPartnerLmsDemo()
```

```scss
$page-gutter: 16px;

// the page fills the window and CODAP takes the height left below the lesson, so the page doesn't scroll
body {
  display: flex;
  flex-direction: column;
  height: 100vh;
  height: 100dvh;
  margin: 0;
  background: #f4f5f7;
  color: #1f2328;
  font-family: Arial, Helvetica, sans-serif;
}

.lms-header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
  padding: 12px $page-gutter;
  background: #ffffff;
  border-bottom: 1px solid #d0d7de;
}

.partner-logo {
  max-height: 48px;
  max-width: 180px;
}

.lms-platform {
  font-weight: bold;
}

.demo-label {
  margin-left: auto;
  padding: 4px 8px;
  border-radius: 4px;
  background: #ffd54f;
  color: #1f2328;
  text-transform: uppercase;
  font-size: 0.875rem;
}

.lms-lesson {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 0;
  padding: 0 $page-gutter $page-gutter;

  h1 {
    margin: 4px 0 8px;
    font-size: 1.5rem;
  }
}

.lms-course {
  margin: 12px 0 0;
  color: #57606a;
}

.codap-frame {
  display: block;
  box-sizing: border-box;
  width: 100%;
  flex: 1;
  min-height: 400px;
  border: 1px solid #d0d7de;
  background: #ffffff;
}
```

In `v3/webpack.config.js`:

```js
    new HtmlWebpackPlugin({
      filename: 'index.html',
      ...
      chunks: ['main'],
    }),
    // the mock partner LMS page; see docs/partner-settings.md
    new HtmlWebpackPlugin({
      filename: 'partner-lms-demo.html',
      template: 'src/partner-lms-demo/partner-lms-demo.html',
      favicon: 'src/public/favicon.ico',
      chunks: ['partner-lms-demo'],
    }),
    ...(DEPLOY_PATH ? [new HtmlWebpackPlugin({
      filename: "index-top.html",
      ...
      chunks: ['main'],
    }), new HtmlWebpackPlugin({
      // released one folder below the top level, in partner-lms-demo/ and partner-lms-demo-staging/
      filename: 'partner-lms-demo-top.html',
      template: 'src/partner-lms-demo/partner-lms-demo.html',
      favicon: 'src/public/favicon.ico',
      publicPath: `../${DEPLOY_PATH}`,
      chunks: ['partner-lms-demo'],
    })] : []),
```

```js
    entry: {
      main: './src/index.tsx',
      'partner-lms-demo': './src/partner-lms-demo/partner-lms-demo.ts',
    },
```

---

### Release the mock page with production and staging releases

**Summary**: A script that promotes a page from the released tag's folder, or deletes the top-level copy with a notice when the tag has none, called from the production and staging release workflows (R12, R13). CODAP-1760 calls the same script for its authoring page, so the rule lives in one place.

**Files affected**:
- `.github/scripts/release-top-page.sh` (new).
- `.github/workflows/release-v3-production.yml`: `contents: read`, checkout and one step.
- `.github/workflows/release-v3-staging.yml`: `contents: read`, checkout and one step.

**Estimated diff size**: ~50 lines

```bash
#!/usr/bin/env bash
#
# Promotes a page from a released version's folder to the top level, as the release workflows
# promote index-top.html. A tag built before the page existed has none, so the top-level copy is
# deleted instead and the run goes on, so a page never runs ahead of the CODAP released beside it.
#
# Usage: release-top-page.sh <bucket> <prefix> <tag> <page in the version folder> <destination under the prefix>
#
# The deploy action gives a version folder's pages a one-year max-age unless they are named like
# index.html, and a plain copy keeps it, so the copy sets the released index.html's headers instead.
set -euo pipefail
bucket=$1 prefix=$2 tag=$3 page=$4 destination=$5
source_key="$prefix/version/$tag/$page"
destination_key="$prefix/$destination"
if error=$(aws s3api head-object --bucket "$bucket" --key "$source_key" 2>&1 >/dev/null); then
  aws s3 cp "s3://$bucket/$source_key" "s3://$bucket/$destination_key" \
    --metadata-directive REPLACE --content-type text/html --cache-control "no-cache, max-age=0"
elif [[ $error == *"(404)"* ]]; then
  echo "::notice::$tag has no $page, so $destination_key is removed"
  aws s3 rm "s3://$bucket/$destination_key"
else
  echo "$error" >&2
  exit 1
fi
```

Run with a stub `aws` on the `PATH` (throwaway): when `head-object` succeeds it copies with the headers above; on a 404 it prints the notice, deletes the destination and exits 0; on a 403 it prints the error and exits 1. The 404 message format (`An error occurred (404) when calling the HeadObject operation`) was checked against a real missing key in `token-service-files`. A missing key gives 404 only to a caller allowed to list the bucket; the `codap` role is (the deploy action's `aws s3 sync --delete` lists the same prefix with it). Without list access a missing key gives 403 and the run fails rather than deleting the page.

In `release-v3-production.yml`, the `release` job's permissions gain `contents: read` for the checkout (a job that lists any permission gets none it doesn't list), as the `s3-deploy` job in `v3.yml` and `rollbar-deploy-v3.yml` list it:

```yaml
    permissions:
      id-token: write
      contents: read
```

and after the existing copy step, in the same job:

```yaml
      - uses: actions/checkout@v4
        with:
          sparse-checkout: .github/scripts
      - name: Release the mock partner LMS page
        env:
          VERSION: ${{ github.event.inputs.version }}
        run: >
          bash .github/scripts/release-top-page.sh ${{ env.BUCKET }} ${{ env.PREFIX }} "$VERSION"
          partner-lms-demo-top.html partner-lms-demo/index.html
```

In `release-v3-staging.yml`, the same permission, and the same two steps after the existing copies, with destination `partner-lms-demo-staging/index.html`. The version goes through `env` rather than into the script text, and the script runs through `bash`, so it doesn't depend on its file mode in git. The `rollbar` job still `needs: release`, and the step exits 0 for a tag without the page, so the Rollbar deploy record still runs (R13). `release-v3-beta.yml` and `release-v3-ai4vs.yml` don't change.

---

### Document the mock page

**Summary**: R16 and R17's docs. Describes the page where partner configs are documented, and the new release copies where deployment is.

**Files affected**:
- `v3/docs/partner-settings.md`: a "Mock partner LMS page" section, the environment table's mock page row, the shared-module paragraph updated now that one page uses it, and the banner in the partner-link paragraph.
- `v3/doc/deploy.md`: the release paragraph.

**Estimated diff size**: ~40 lines

In `partner-settings.md`'s environment table, the second production row becomes (the rule itself, `kProductionPaths` in `partner-environment.ts`, keeps the entry, as CODAP-1759 specifies):

```markdown
| `codap.concord.org` | `/app/partner-config/`, `/app/partner-lms-demo/` (the authoring page, and the mock page's release copy, which reads configs by the CODAP it embeds instead) | production |
```

The shared-module sentence becomes:

> ...all live in `partner-environment.ts`, which the mock partner LMS page shares and the partner config authoring page is to share. The mock page is its own webpack entry, as the authoring page is to be, so the module imports nothing beyond `partner-setting-values.ts`, `partner-settings-manifest.ts` and the registry.

The paragraph on the welcome view ("On a partner link with an applied config, the welcome view doesn't open...") gains a last sentence:

> Concord's announcement banner doesn't show on a partner link with an applied config.

New section, before "Not built yet":

```markdown
## Mock partner LMS page

`partner-lms-demo.html` is a made-up course page, labeled "Demonstration mockup", with
CODAP in a plain iframe, for showing publishers partner-branded CODAP inside a course
page. Give it a config with `?partner=<config id>`; it passes the id to the CODAP it
embeds and shows the config's logo in its own header. CODAP opens on the config's
first document (looking inside folders in order), as a lesson link would, so the
welcome view doesn't open. Documents whose names a link can't open (a name with `:`,
or with the text `%20` or `%25`) are passed over; with no other documents, or a
config that is missing, late or ignored, it opens empty and the welcome view shows
as on any partner link. Without a valid id it embeds regular CODAP and shows no
logo.

It embeds the CODAP deployed beside it, and reads its config from that CODAP's
partner config location, not its own:

| Page | Embeds | Reads configs from |
| --- | --- | --- |
| `/app/partner-lms-demo/` | `/app/` | production |
| `/app/partner-lms-demo-staging/` | `/app/staging` | staging |
| `/app/version/<tag>/partner-lms-demo.html` | that version's `index.html` | production |
| `/app/branch/<name>/partner-lms-demo.html`, the dev server | that build's `index.html` | staging |

The top-level addresses need their trailing `/`: without it the site redirects to a
missing page. The page shows the logo only when CODAP would: the config's version is
accepted and the logo passes validation. The code is in `src/partner-lms-demo/`, built
as its own webpack entry, so it bundles none of CODAP.

The production and staging release workflows promote `partner-lms-demo-top.html` with
`.github/scripts/release-top-page.sh`; see [deploy.md](../doc/deploy.md).
```

In `deploy.md`, after the release paragraph:

```markdown
The production and staging workflows also promote the mock partner LMS page, the version's `partner-lms-demo-top.html`, to `partner-lms-demo/index.html` and `partner-lms-demo-staging/index.html`, with [`release-top-page.sh`](../../.github/scripts/release-top-page.sh). The copy is served `no-cache`, like `index.html`: the deploy action gives every other file in a version folder a one-year max-age, which a plain copy would keep. When the tag has no `partner-lms-demo-top.html` (any version built before the page), the script deletes the top-level copy and prints a notice, and the release goes on.
```

---

## Verification

- **Jest:** the page's and the banner's tests (above) and the full suite.
- **Build:** `npm run build:tsc`, `npm run lint`, `npm run lint:build`; a production build with `DEPLOY_PATH=version/<any>/` has `partner-lms-demo.html` and `partner-lms-demo-top.html`, each HTML file references only its own entry's script and CSS, and `oss-libraries.json` matches the one built on CODAP-1763's branch (R11, R14).
- **Dev server** (`npm start`): `/partner-lms-demo.html?partner=QrXXPTPCttyaWzII6app` shows the partner logo in the page header and CODAP with its header, partner logo and no Plugins button, open on Mammals with no welcome view; `?partner=iKPvX8SvXTlMFsdSBrWn` shows no logo on the page or in CODAP and no alert; no `partner` gives regular CODAP, with the announcement banner when Concord's banner config is on and none on either partner link; the page doesn't scroll at desktop or phone size; the label is visible at phone width; the accessibility tree shows the page title, main landmark, heading and the iframe's title (R1 to R5, R8, R15, R17, R18).
- **After merge,** on `https://codap.concord.org/app/branch/main/partner-lms-demo.html` with both staging test configs: the same checks, and the config request goes to the staging location (R3, R7, R8).
- **Workflows:** review; the next regular CODAP release runs them (R12, R13).

## Open Questions

### RESOLVED: Judgment call: one release script rather than steps written into each workflow
**Options considered**:
- A) Inline the check, copy and delete in both workflows.
- B) A script in `.github/scripts/`, called from each workflow after a sparse checkout.

**Decision**: B. Inline steps would repeat the same logic twice now and four times once CODAP-1760 adds its page; the script was run against a stub `aws` for all three outcomes. The cost is a checkout step in two workflows that had none. Confirmed by Doug at stage 8.

### RESOLVED: Judgment call: the page as plain TypeScript, not React
**Options considered**:
- A) A small React app, like CODAP.
- B) Static HTML in the template, with a script that sets the iframe and logo.

**Decision**: B. The page has two dynamic values; plain DOM code keeps its script at 4.5 KB and keeps any third-party package out of its bundle and the About dialog's library list.

### RESOLVED: Judgment call: the release copies embed a path on their own host
**Options considered**:
- A) Absolute `https://codap.concord.org/app/` and `/app/staging`.
- B) `/app/` and `/app/staging` on the page's own host.

**Decision**: B. Identical on `codap.concord.org`, the only host that serves the release copies, and it needs no second copy of the production host name beside `partner-environment.ts`'s.

## Self-Review

Roles: Commit Reviewer (does each step build and pass alone), Test Writer (can each test fail), Operator (the release run), Security Engineer, Comment Auditor, WCAG Accessibility Expert. Each claim was checked against the throwaway build of this plan or the repo before it was written here.

### Operator

#### RESOLVED: the workflow ran the script by its file mode
The plan called `.github/scripts/release-top-page.sh` directly, which works only if the file is committed as `100755`; the repo's workflows are `100644` and nothing in the plan set the mode, so a release would fail with "Permission denied". The step now runs it with `bash`.

### Checked, nothing found

- **Commit Reviewer:** the webpack step builds alone (one named entry, `chunks` on both pages); the page-logic step adds files that only Jest, `tsc` and ESLint see; the entry step needs both before it; the workflow and docs steps need nothing after them.
- **Test Writer:** each requirement the tests claim has a test that fails without its line: the versioned-page row of the location test fails when the page reads its own address, and the error test fails without the listener (both run). The release copies' rows can't tell the two addresses apart (both classify the same), which is why the versioned row is there.
- **Security Engineer:** the config id is checked before it reaches a URL; the alt text is set as a property; the logo address comes only from `partnerLogoUrl`; the workflow passes the dispatched version through `env`.
- **Comment Auditor:** the planned comments describe what the code is for and none narrate a change.
- **WCAG Accessibility Expert:** `lang`, `title`, a `header` and `main`, one `h1`, the iframe's `title`, and the logo's alt text set before it is shown; both text colors measured above 4.5:1.


### Self-review round 1

Roles: Commit Reviewer, Test Writer, Implementer, Operator, Security Engineer, WCAG Accessibility Expert, Comment Auditor, Documentation Reviewer. Each finding below was confirmed against the repo, the deploy action's source, or the plan's code rebuilt as throwaway code (`build:tsc`, both ESLint configs and the page's Jest suite pass with the changes below).

#### RESOLVED: R5's check named three cases, the plan tested one
R5 verifies a missing, repeated and malformed `partner` each make no request; only `?partner=abc` went through `startPartnerLmsDemo`, so a page that read `URLSearchParams.get("partner")` itself passed every test (run). The invalid-id test is now a table of all three, and that mutation fails its repeated row (run).

#### RESOLVED: the release job's checkout had no `contents` permission
The `release` jobs list only `id-token: write`, so their token gets no `contents` permission, and the plan added `actions/checkout` to them. A public repo may still clone, but every other job here that reads the repo lists `contents: read`; the plan now adds it to both release jobs.

#### RESOLVED: the new docs section didn't mention the document the page opens
R16 asks `partner-settings.md` to describe the document the page opens; the planned section described only the logo and the embedded CODAP. It now says CODAP opens on the config's first document, and opens empty without one.

#### RESOLVED: `partner-environment.ts` keeps a production path nothing reads
**Context**: CODAP-1759 lists `/app/partner-lms-demo/` among `kProductionPaths` (and `partner-settings.md` lists it as a production address of "the mock page"), on the assumption the page would read configs by its own address. R7 has it read by the embedded CODAP's address instead, and CODAP itself never runs at that path, so after this story only `partner-environment.test.ts`'s two rows read that entry: deleting it fails those two rows and nothing else, the page's suite included (run). It is CODAP-1759's module, so not changed here. CODAP-1759's Jira text and the stream's R-X-8 table both list `/app/partner-lms-demo/` as a production row with a test for each row, so B also means editing CODAP-1759's story.
**Options considered**:
- A) Leave it: harmless, since the page at that address embeds `/app/`, which is production anyway.
- B) In the page-logic step, delete the entry and its two test rows, and change the docs row to list only `/app/partner-config/`.
- C) Leave the entry and reword the docs row to say the mock page doesn't use it.

**Recommendation**: B. The entry and the docs row describe a rule the page doesn't follow, and a reader adding the next page would copy it; CODAP-1760's authoring page keeps its own entry.

**Decision**: C (Doug). The entry stays, as CODAP-1759's Jira text and tests require, and the docs step rewords the table's row to say the mock page reads configs by the CODAP it embeds.

### Checked, nothing found (round 1)

- **Commit Reviewer:** the `kPartnerConfigTimeout` move compiles and passes in the page-logic step alone; the banner step touches only `ui-state.ts` and its test.
- **Implementer:** the plan's test file matches the verified copy byte for byte; the import list in `partner-environment.ts`, `partner-setting-values.ts` and the registry is as the notes say.
- **Operator:** the deploy action's `index-top.html` glob (top branches) and its `*index.html` / `*index-top.html` filters don't match `partner-lms-demo-top.html`, so the page gets the non-index max-age the plan assumes.
- **Security Engineer:** the document name reaches the iframe only through `encodeURIComponent` in the hash, after CODAP's own validation.
- **WCAG Accessibility Expert:** nothing beyond round 0.
- **Comment Auditor:** the planned comments, including the new constant's, describe purpose; none narrates a change.
- **Documentation Reviewer:** no other file quotes `shouldRenderAnnouncementBanner`'s contract or `kPartnerConfigTimeout`'s file; `README.md` and `doc/embedding-codap.md` need no change.

### Self-review round 2

Roles: Release Reviewer, Downstream (CODAP-1760), Performance, Regression, plus the roles recorded in requirements.md's round 2. The plan's code was applied as throwaway code again (it matched the verified copies), the page's, `ui-state`'s and the partner settings suites passed (303 tests), and the page was run on the dev server. The one finding concerns R18, so it is in requirements.md: a first document named with `:` opens as an error (OPEN).

### Checked, nothing found (round 2)

- **Release Reviewer:** `actions/checkout@v4` takes `sparse-checkout: .github/scripts` in cone mode, the same version the repo's other checkouts use; checking out after `configure-aws-credentials` keeps the credentials, which are environment variables; the folded `run: >` gives one command line; `aws s3 rm` on a missing destination succeeds.
- **Downstream (CODAP-1760):** its Jira calls the script with `partner-config-top.html` and `partner-config/index.html` (or `partner-config-staging/index.html`) and builds with `'../' + DEPLOY_PATH` and its own `chunks`, all of which this plan's arguments, entry pattern and `output.filename` function take without change; its end-to-end check needs the config read with `no-cache` and the logo by its own file name, both as planned.
- **Performance:** on the dev server the iframe's address was set 0.2 to 0.4 seconds after navigation began, page load included.
- **Regression:** with the timeout moved, `partner-config.test.ts` passes unchanged except for its import; nothing else imports the constant; the banner shows on regular CODAP and on `?partner=abc`, and not with either staging config.

### Self-review round 3

Roles: Fresh-eyes Implementer (each step applied in order from this file's text alone, checked before the next), Spec Consistency, Code Reviewer (the repo's conventions), Reviewer of the PR, i18n, Maintainer. The code blocks matched the verified copies; after each step `build:tsc`, both ESLint configs and that step's Jest suites passed, and with every step applied `npm run lint`, `npm run lint:build` and the full Jest suite (5711 tests) passed, a production build with `DEPLOY_PATH=version/zz-test/` gave the four pages each loading only its own files, and the built page served at `/app/branch/zz/` with `QrXXPTPCttyaWzII6app` showed the logo and opened Mammals with no welcome view, no banner and no page scroll.

#### RESOLVED: the page script's size was stale
The plan and its judgment call said 3.5 KB; the build of this plan gives a 4,560-byte script (2 KB gzipped), the size since the document logic was added. Both places, and requirements.md's Technical Notes, now say 4.5 KB.

#### RESOLVED: two steps' diff sizes were stale
Measured on the applied plan, the page-logic step is 391 lines (235 of them tests), not ~420 (270), and the entry step 90, not ~110. Both estimates now match.

#### RESOLVED: the `output.filename` comment narrated the change and gave no reason
"CODAP keeps its script's name" only makes sense beside the diff. It now says CODAP's script is `index.<hash>.js` because the release notes' asset sizes list it (`CHANGELOG.md`'s table and the `codap-v3-build` skill's `index.*.js` lookup), which is the reason a reader a year from now would need.

#### RESOLVED: the docs' shared-module sentence called the authoring page a webpack entry
"Both are separate webpack entries" is false until CODAP-1760 lands; it now says the mock page is its own entry, as the authoring page is to be. The new section's one unwrapped line is rewrapped to the file's width.

### Checked, nothing found (round 3)

- **Fresh-eyes Implementer:** every step's placement instructions (the banner tests after the `interactiveApi` test, the timeout move, the second `chunks` on `index-top.html`, the workflow steps after the existing copies) applied without guessing; each step built and passed alone; both workflows parse, with the folded `run:` giving one command line.
- **Spec Consistency:** every requirement has a step and a verify; the page's 45 tests, the banner step's ~20 lines and the webpack step's ~12 lines match the applied code; Jira CODAP-1764's criteria match R1 to R18.
- **Code Reviewer:** the `data-testid`s are kebab-case on the page's own prefix, the new TypeScript has no semicolons and stays under 120 columns, and test files sit beside their sources.
- **Reviewer of the PR:** why plain DOM, why a script and why the banner change is here are each answered by a judgment call or R17; the release checkout takes the dispatching branch's script, not the tag's, which is what lets an old tag's release delete the page.
- **i18n:** no CODAP string or translation file changes; the page's bundle holds only its own two modules and four partner-settings ones (source map checked), so `translate` isn't bundled.
- **Maintainer:** the release script's header, the `canOpenFromLink` comment and the `partner-lms-demo-top.html` comment each explain the non-obvious rule they sit beside.
