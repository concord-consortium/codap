import iframePhone from "iframe-phone"
import { getSnapshot } from "mobx-state-tree"
import { getImporterPluginUrl, kCodapResourcesUrl } from "../../constants"
import { setUrlParams } from "../../utilities/url-params"
import { WebViewModel } from "./web-view-model"

describe("WebViewContentModel", () => {
  it("rewrites legacy cross-origin URLs in preProcessSnapshot", () => {
    setUrlParams("")
    // codap-resources.concord.org → kCodapResourcesUrl
    const legacyUrl = "https://codap-resources.concord.org/plugins/Sampler/index.html"
    const webView = WebViewModel.create({ url: legacyUrl })
    expect(webView.url).toBe(`${kCodapResourcesUrl}/plugins/Sampler/index.html`)

    // codap.concord.org/codap-resources (localhost-saved) → kCodapResourcesUrl
    const localhostUrl = "https://codap.concord.org/codap-resources/plugins/Sampler/index.html"
    const webView2 = WebViewModel.create({ url: localhostUrl })
    expect(webView2.url).toBe(`${kCodapResourcesUrl}/plugins/Sampler/index.html`)

    // Non-matching URLs pass through unchanged
    const otherUrl = "https://example.com/some-plugin/index.html"
    const webView3 = WebViewModel.create({ url: otherUrl })
    expect(webView3.url).toBe(otherUrl)
  })
  it("performs url parameter processing in preProcessSnapshot", () => {
    const originalUrl = "http://example.com"
    const dataInteractiveUrl = "http://data-interactive-url.com"
    setUrlParams(`?di-override=example&di=${encodeURIComponent(dataInteractiveUrl)}`)
    const webView = WebViewModel.create({ url: originalUrl })

    // URL should be replaced by data interactive URL from URL params
    expect(webView.url).toBe(dataInteractiveUrl)
  })
  it("respects guideIndex url parameter in preProcessSnapshot", () => {
    const originalUrl = "http://example.com/guide"
    setUrlParams(`?guideIndex=2`)
    const pages = [
      { title: "Page 1", url: "http://example.com/page1" },
      { title: "Page 2", url: "http://example.com/page2" },
      { title: "Page 3", url: "http://example.com/page3" }
    ]
    const webView = WebViewModel.create({ url: originalUrl, subType: "guide", pageIndex: 0, pages })
    // pageIndex should be replaced by guideIndex from URL params
    expect(webView.pageIndex).toBe(2)

    // not if there aren't enough pages
    setUrlParams(`?guideIndex=5`)
    const webView2 = WebViewModel.create({ url: originalUrl, subType: "guide", pageIndex: 0, pages })
    expect(webView2.pageIndex).toBe(2) // max index

    // only for guides
    const nonGuideWebView = WebViewModel.create({ url: originalUrl, subType: "plugin", pageIndex: 0 })
    expect(nonGuideWebView.pageIndex).toBe(0)

    // the selected page's URL wins, even when it has none; a guide with no pages keeps its own
    setUrlParams(`?guideIndex=1`)
    const noUrlPage = WebViewModel.create({ url: "http://example.com/one", subType: "guide", pageIndex: 0,
      pages: [{ title: "One", url: "http://example.com/one" }, { title: "Two" }] })
    expect(noUrlPage).toMatchObject({ pageIndex: 1, url: "" })
    const noPages = WebViewModel.create({ url: originalUrl, subType: "guide", pageIndex: 0 })
    expect(noPages).toMatchObject({ pageIndex: 0, url: originalUrl })
    setUrlParams("")
  })
  it("setGuidePageIndex sets pageIndex and url correctly", () => {
    const pages = [
      { title: "Page 1", url: "http://example.com/page1" },
      { title: "Page 2", url: "http://example.com/page2" },
      { title: "Page 3", url: "http://example.com/page3" }
    ]
    const webView = WebViewModel.create({ subType: "guide", pageIndex: 0, pages })
    webView.setGuidePageIndex(1)
    expect(webView.pageIndex).toBe(1)
    expect(webView.url).toBe("http://example.com/page2")

    // Test out-of-bounds index
    webView.setGuidePageIndex(10)
    expect(webView.pageIndex).toBe(2) // max index
    expect(webView.url).toBe("http://example.com/page3")

    webView.setGuidePageIndex(-5)
    expect(webView.pageIndex).toBe(0) // min index
    expect(webView.url).toBe("http://example.com/page1")

    // a plugin's index may be anything; one that isn't a number is the first page, and a fraction is truncated
    webView.setGuidePageIndex(1.5)
    expect(webView.pageIndex).toBe(1)
    for (const index of [NaN, "abc", {}]) {
      webView.setGuidePageIndex(2)
      webView.setGuidePageIndex(index as number)
      expect(webView.pageIndex).toBe(0)
    }
  })
  it("a guide with no pages keeps its URL, which removing its pages clears", () => {
    const webView = WebViewModel.create({ url: "http://example.com/guide", subType: "guide", pageIndex: 0 })
    webView.setGuidePageIndex(0)
    expect(webView.url).toBe("http://example.com/guide")
    webView.setGuidePages([])
    expect(webView.url).toBe("http://example.com/guide")

    webView.setGuidePages([{ title: "Page 1", url: "http://example.com/page1" }])
    expect(webView.url).toBe("http://example.com/page1")
    webView.setGuidePages([])
    expect(webView.url).toBe("")
  })
  it("needsLocaleReload returns true for all plugin candidates", () => {
    const webView = WebViewModel.create({ url: "https://example.com/plugins/SomePlugin/index.html" })
    webView.setPluginCandidate(true)
    expect(webView.needsLocaleReload).toBe(true)
  })
  it("needsLocaleReload returns true for plugins with subType plugin", () => {
    const webView = WebViewModel.create({ url: "https://example.com/plugins/SomePlugin/index.html",
      subType: "plugin" })
    expect(webView.needsLocaleReload).toBe(true)
  })
  it("needsLocaleReload returns false for non-plugin web views", () => {
    const webView = WebViewModel.create({ url: "https://example.com/plugins/Importer/index.html" })
    expect(webView.needsLocaleReload).toBe(false)
  })
  it("needsLocaleReload returns false when handlesLocaleChange is true", () => {
    const webView = WebViewModel.create({ url: "https://example.com/plugins/Importer/index.html" })
    webView.setPluginCandidate(true)
    expect(webView.needsLocaleReload).toBe(true)
    webView.setHandlesLocaleChange(true)
    expect(webView.needsLocaleReload).toBe(false)
  })
  it("supports handlesLocaleChange volatile property", () => {
    const webView = WebViewModel.create({})
    expect(webView.handlesLocaleChange).toBe(false)
    webView.setHandlesLocaleChange(true)
    expect(webView.handlesLocaleChange).toBe(true)
  })
  it("returns correct iframeTitleBase for plugins", () => {
    const webView = WebViewModel.create({ url: "https://example.com/plugin.html", subType: "plugin" })
    expect(webView.iframeTitleBase).toBe("Data plugin")
  })
  it("returns correct iframeTitleBase for guides", () => {
    const webView = WebViewModel.create({ url: "https://example.com/guide.html", subType: "guide" })
    expect(webView.iframeTitleBase).toBe("Guide")
  })
  it("returns correct iframeTitleBase for web pages", () => {
    const webView = WebViewModel.create({ url: "https://example.com/page.html" })
    expect(webView.iframeTitleBase).toBe("Web page")
  })
  it("returns correct iframeTitleBase for web pages with empty url", () => {
    const webView = WebViewModel.create({})
    expect(webView.iframeTitleBase).toBe("Web page")
  })
  it("prepareSnapshot works correctly", async () => {
    const state = { status: "Looking good" }
    const dataInteractiveController = {
      call(message: string, callback: iframePhone.ListenerCallback) {
        callback({ values: state })
      }
    } as iframePhone.IframePhoneRpcEndpoint
    const webView = WebViewModel.create({})

    webView.setDataInteractiveController(dataInteractiveController)
    await webView.prepareSnapshot()
    const snapshot = getSnapshot(webView)
    expect(snapshot.state).toBe(state)
  })

  it("reads the game context flag of documents saved before CODAP-1712 as the linked data context's id", () => {
    const webView = WebViewModel.create({ dataContextId: "DATA1", hasV2GameContext: true } as any)
    expect(webView.v2GameContextId).toBe("DATA1")
    expect((getSnapshot(webView) as any).hasV2GameContext).toBeUndefined()
    expect(WebViewModel.create({ dataContextId: "DATA1" }).v2GameContextId).toBeUndefined()
  })
})

describe("WebViewModel.isImporter", () => {
  it("recognizes the Importer plugin whatever its host and query", () => {
    const importer = (url: string) => WebViewModel.create({ subType: "plugin", url }).isImporter
    expect(importer(getImporterPluginUrl())).toBe(true)
    expect(importer("https://example.com/plugins/Importer/index.html?lang=fr")).toBe(true)
    expect(importer("https://example.com/plugins/Importer/index.html#state")).toBe(true)
  })

  it("doesn't recognize other plugins and web pages", () => {
    expect(WebViewModel.create({ subType: "plugin", url: "https://example.com/Sampler/index.html" }).isImporter)
      .toBe(false)
    expect(WebViewModel.create({ subType: "plugin", url: "https://example.com/Importer/index.html.bak" }).isImporter)
      .toBe(false)
    expect(WebViewModel.create({ url: getImporterPluginUrl() }).isImporter).toBe(false)
    expect(WebViewModel.create({ subType: "plugin" }).isImporter).toBe(false)
  })
})
