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
    ["https://codap3.concord.org/partner-lms-demo/", "https://codap3.concord.org/"],
    ["https://codap3.concord.org/partner-lms-demo/index.html", "https://codap3.concord.org/"],
    ["https://codap3.concord.org/partner-lms-demo-staging/", "https://codap3.concord.org/staging"],
    ["https://codap3.concord.org/partner-lms-demo-staging/index.html", "https://codap3.concord.org/staging"],
    ["https://codap.concord.org/app/version/3.3.0/partner-lms-demo.html",
      "https://codap.concord.org/app/version/3.3.0/index.html"],
    ["https://codap.concord.org/app/branch/main/partner-lms-demo.html",
      "https://codap.concord.org/app/branch/main/index.html"],
    ["http://localhost:8080/partner-lms-demo.html", "http://localhost:8080/index.html"],
    ["https://codap.concord.org/foo/app/partner-lms-demo/",
      "https://codap.concord.org/foo/app/partner-lms-demo/index.html"],
    ["https://codap.concord.org/app/partner-lms-demo/x/",
      "https://codap.concord.org/app/partner-lms-demo/x/index.html"]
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

  it("passes over a document whose name a link can't open", async () => {
    answerWith({ version: 1, settings: { partnerDocuments: [
      { name: "Lesson 1: Intro", url: kDocumentUrl },
      { name: "Café & Crème #2, 50% sample", url: kDocumentUrl }
    ] } })
    expect((await loadPartnerLmsDemoConfig(kId, "production")).documentName).toBe("Café & Crème #2, 50% sample")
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

  it("ignores a config whose body finishes reading after the deadline but before the abort runs", async () => {
    const start = performance.now()
    const now = jest.spyOn(performance, "now").mockReturnValue(start)
    fetchMock = jest.fn(() => Promise.resolve({
      ok: true,
      json: () => {
        now.mockReturnValue(start + kPartnerConfigTimeout)
        return Promise.resolve({ version: 1, settings: { partnerLogo: kLogo, partnerDocuments: kDocuments } })
      }
    }))
    global.fetch = fetchMock

    const result = await loadPartnerLmsDemoConfig(kId, "production")
    now.mockRestore()

    expect(result).toEqual({})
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
    ["the production release copy on codap3", "https://codap3.concord.org/partner-lms-demo/", "staging"],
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
