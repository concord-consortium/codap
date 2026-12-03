import {
  getDataInteractiveUrl, parseUrlParams, removeDevUrlParams, removeSearchParams, setUrlParams
} from "./url-params"

describe("parseUrlParams", () => {
  it("returns no params for an empty query", () => {
    expect(Object.keys(parseUrlParams(""))).toEqual([])
    expect(Object.keys(parseUrlParams("?"))).toEqual([])
    expect(Object.keys(parseUrlParams("?&&"))).toEqual([])
  })

  it("accepts a query with or without a leading ?, # or &", () => {
    expect(parseUrlParams("?a=1").a).toBe("1")
    expect(parseUrlParams("a=1").a).toBe("1")
    expect(parseUrlParams("#a=1").a).toBe("1")
    expect(parseUrlParams("&a=1").a).toBe("1")
  })

  it("ignores whitespace around the query", () => {
    expect(parseUrlParams(" ?a=1\n")).toEqual({ a: "1" })
  })

  it("tells a bare param from one with an empty value", () => {
    const params = parseUrlParams("?bare&empty=")
    expect(params.bare).toBeNull()
    expect(params.empty).toBe("")
    expect(params.absent).toBeUndefined()
  })

  it("splits each param on its first =", () => {
    expect(parseUrlParams("?url=https://example.com/doc?a=1").url).toBe("https://example.com/doc?a=1")
    expect(parseUrlParams("?=value")[""]).toBe("value")
  })

  it("collects a repeated param into an array in url order", () => {
    expect(parseUrlParams("?a=1&a=2&a=3").a).toEqual(["1", "2", "3"])
    expect(parseUrlParams("?a&a=2&a=").a).toEqual([null, "2", ""])
    expect(parseUrlParams("?a=1&b=2&a=3")).toEqual({ a: ["1", "3"], b: "2" })
  })

  it("decodes + as a space in names and values", () => {
    expect(parseUrlParams("?a+b=c+d")["a b"]).toBe("c d")
    expect(parseUrlParams("?a=c%2Bd").a).toBe("c+d")
  })

  it("decodes percent escapes in names and values", () => {
    expect(parseUrlParams("?di=https%3A%2F%2Fexample.com%2Fplugin%3Fx%3D1%26y%3D2").di)
      .toBe("https://example.com/plugin?x=1&y=2")
    expect(parseUrlParams("?di%2Doverride=a")["di-override"]).toBe("a")
    expect(parseUrlParams("?name=caf%C3%A9").name).toBe("café")
  })

  it("keeps a % that doesn't start a valid escape", () => {
    expect(parseUrlParams("?a=100%").a).toBe("100%")
    expect(parseUrlParams("?a=%zz%20b").a).toBe("%zz b")
    expect(parseUrlParams("?a%=1")["a%"]).toBe("1")
  })

  it("replaces an escape that isn't valid UTF-8 with U+FFFD", () => {
    expect(parseUrlParams("?a=x%C3").a).toBe("x\uFFFD")
  })

  it("treats a param named like an Object method as an ordinary param", () => {
    const params = parseUrlParams("?toString&constructor=1&constructor=2&__proto__=x")
    expect(params.toString).toBeNull()
    expect(params.constructor).toEqual(["1", "2"])
    expect(Object.keys(params)).toContain("__proto__")
    expect(params.__proto__).toBe("x")
  })
})

describe("urlParams", () => {
  // In Jest 30+ with jsdom 25+, window.location is non-configurable
  // Use history.replaceState to change the URL, then track pushState calls
  const originalHref = window.location.href
  let pushedUrls: string[]

  const setLocation = (url: string) => {
    // Use replaceState to change the URL without triggering navigation
    const urlObj = new URL(url)
    window.history.replaceState(null, "", urlObj.pathname + urlObj.search + urlObj.hash)
  }

  let mockPushState: jest.SpyInstance

  beforeEach(() => {
    pushedUrls = []
    mockPushState = jest.spyOn(window.history, "pushState").mockImplementation((_state, _title, url) => {
      if (url) pushedUrls.push(url.toString())
    })
  })

  afterEach(() => {
    mockPushState.mockRestore()
    // Restore original location
    window.history.replaceState(null, "", new URL(originalHref).pathname)
  })

  it("removeSearchParams strips search params when requested", () => {
    // In Jest 30+ with jsdom 25+, we can only change the path/search, not the origin
    // so tests use http://localhost as the base URL
    setLocation("http://localhost/?foo=1&bar=roo")
    removeSearchParams(["foo"])
    let newUrl = "http://localhost/?bar=roo"
    expect(mockPushState).toHaveBeenCalledWith({ path: newUrl }, "", newUrl)

    setLocation("http://localhost/?foo=1&bar=roo")
    removeSearchParams(["foo", "bar"])
    newUrl = "http://localhost/"
    expect(mockPushState).toHaveBeenCalledWith({ path: newUrl }, "", newUrl)
  })

  it("booleanParam works as expected", () => {
    const { booleanParam } = require("./url-params")

    expect(booleanParam(undefined)).toBe(false) // param absent
    expect(booleanParam(null)).toBe(true)       // param present without value
    expect(booleanParam("")).toBe(true)         // param present with empty value
    expect(booleanParam("true")).toBe(true)
    expect(booleanParam("false")).toBe(false)
    expect(booleanParam("TRUE")).toBe(true)
    expect(booleanParam("FALSE")).toBe(false)
    expect(booleanParam("yes")).toBe(true)
    expect(booleanParam("no")).toBe(false)
    expect(booleanParam("YES")).toBe(true)
    expect(booleanParam("NO")).toBe(false)
    expect(booleanParam("1")).toBe(true)
    expect(booleanParam("0")).toBe(false)
    expect(booleanParam("unexpected")).toBe(true)
  })

  // a parameter that appears more than once parses as an array rather than a
  // string; a repeated param must not throw, because these are read during
  // startup where a throw keeps the document from displaying at all
  it("booleanParam takes the last occurrence of a repeated param", () => {
    const { booleanParam } = require("./url-params")

    expect(booleanParam(["true", "false"])).toBe(false)
    expect(booleanParam(["false", "true"])).toBe(true)
    expect(booleanParam(["true"])).toBe(true)
    expect(booleanParam([])).toBe(false)      // no occurrence carries a value
    // an occurrence written without a value parses as null, which reads as true
    // for the same reason a lone "?inbounds" does
    expect(booleanParam(["false", null])).toBe(true)
    expect(booleanParam([null, "false"])).toBe(false)
  })

  it("removeDevUrlParams strips appropriate dev-only params", () => {
    // In Jest 30+ with jsdom 25+, we can only change the path/search, not the origin
    setLocation("http://localhost/?sample=mammals&dashboard")
    removeDevUrlParams()
    let newUrl = "http://localhost/"
    expect(mockPushState).toHaveBeenCalledWith({ path: newUrl }, "", newUrl)

    setLocation("http://localhost/?sample=mammals&dashboard&other=param")
    removeDevUrlParams()
    newUrl = "http://localhost/?other=param"
    expect(mockPushState).toHaveBeenCalledWith({ path: newUrl }, "", newUrl)
  })

  it("getDataInteractiveUrl applies url param modifications", () => {
    let pluginUrl = "old-plugin-url#hash"

    // di-override and di-override-url work as expected
    setUrlParams("?di-override=old-plugin-url&di-override-url=new-plugin-url")
    pluginUrl = getDataInteractiveUrl(pluginUrl)
    expect(pluginUrl).toBe("new-plugin-url#hash")
    pluginUrl = "some-other-plugin-url#hash"
    pluginUrl = getDataInteractiveUrl(pluginUrl)
    expect(pluginUrl).toBe("some-other-plugin-url#hash")

    // di-override and di-override-url work as expected
    setUrlParams("?di-override=old-plugin-url&di=new-plugin-url")
    pluginUrl = "old-plugin-url"
    pluginUrl = getDataInteractiveUrl(pluginUrl)
    expect(pluginUrl).toBe("new-plugin-url")
    pluginUrl = "some-other-plugin-url"
    pluginUrl = getDataInteractiveUrl(pluginUrl)
    expect(pluginUrl).toBe("some-other-plugin-url")

    // di-override-url takes precedence over di
    setUrlParams("?di-override=old-plugin-url&di=new-plugin-url&di-override-url=final-plugin-url")
    pluginUrl = "old-plugin-url"
    pluginUrl = getDataInteractiveUrl(pluginUrl)
    expect(pluginUrl).toBe("final-plugin-url")
    pluginUrl = "some-other-plugin-url"
    pluginUrl = getDataInteractiveUrl(pluginUrl)
    expect(pluginUrl).toBe("some-other-plugin-url")

    // di-override alone does nothing
    setUrlParams("?di-override=old-plugin-url")
    pluginUrl = "old-plugin-url"
    pluginUrl = getDataInteractiveUrl(pluginUrl)
    expect(pluginUrl).toBe("old-plugin-url")
    pluginUrl = "some-other-plugin-url"
    pluginUrl = getDataInteractiveUrl(pluginUrl)
    expect(pluginUrl).toBe("some-other-plugin-url")

    // di-override-url alone does nothing
    setUrlParams("?di-override-url=new-plugin-url")
    pluginUrl = "old-plugin-url"
    pluginUrl = getDataInteractiveUrl(pluginUrl)
    expect(pluginUrl).toBe("old-plugin-url")
    pluginUrl = "some-other-plugin-url"
    pluginUrl = getDataInteractiveUrl(pluginUrl)
    expect(pluginUrl).toBe("some-other-plugin-url")
  })

  it("getGuideIndex parses guideIndex param correctly", () => {
    const { getGuideIndex } = require("./url-params")

    setUrlParams("?guideIndex=2")
    expect(getGuideIndex()).toBe(2)

    setUrlParams("?guideIndex=0")
    expect(getGuideIndex()).toBe(0)

    setUrlParams("?guideIndex=-1")
    expect(getGuideIndex()).toBeUndefined()

    setUrlParams("?guideIndex=2.5")
    expect(getGuideIndex()).toBeUndefined()

    setUrlParams("?guideIndex=not-a-number")
    expect(getGuideIndex()).toBeUndefined()

    setUrlParams("?otherParam=5")
    expect(getGuideIndex()).toBeUndefined()
  })

  describe("hasInteractiveApiContext", () => {
    const { hasInteractiveApiContext } = require("./url-params")

    it("returns false when no relevant params are present", () => {
      setUrlParams("")
      expect(hasInteractiveApiContext()).toBe(false)

      setUrlParams("?other=value")
      expect(hasInteractiveApiContext()).toBe(false)
    })

    it("returns true when interactiveApi is present (any form)", () => {
      setUrlParams("?interactiveApi")          // present without value
      expect(hasInteractiveApiContext()).toBe(true)

      setUrlParams("?interactiveApi=")         // present with empty value
      expect(hasInteractiveApiContext()).toBe(true)

      setUrlParams("?interactiveApi=anything") // present with value
      expect(hasInteractiveApiContext()).toBe(true)
    })

    it("returns true when launchFromLara has a truthy value", () => {
      setUrlParams("?launchFromLara=abc123")
      expect(hasInteractiveApiContext()).toBe(true)
    })

    it("returns false when launchFromLara is present but empty/valueless", () => {
      // Mirrors v2's `!!getUrlParameter('launchFromLara')`: null/empty are falsy
      setUrlParams("?launchFromLara")
      expect(hasInteractiveApiContext()).toBe(false)

      setUrlParams("?launchFromLara=")
      expect(hasInteractiveApiContext()).toBe(false)
    })

    it("returns true when lara has a truthy value", () => {
      setUrlParams("?lara=foo")
      expect(hasInteractiveApiContext()).toBe(true)
    })

    it("returns false when lara is present but empty/valueless", () => {
      setUrlParams("?lara")
      expect(hasInteractiveApiContext()).toBe(false)

      setUrlParams("?lara=")
      expect(hasInteractiveApiContext()).toBe(false)
    })

    it("returns true when multiple relevant params are present (OR semantics)", () => {
      // Guard against a future refactor changing `||` to `&&` or adding precedence checks.
      setUrlParams("?interactiveApi=&launchFromLara=abc123&lara=foo")
      expect(hasInteractiveApiContext()).toBe(true)
    })
  })

})
