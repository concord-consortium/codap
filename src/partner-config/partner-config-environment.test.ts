import { PartnerConfigId } from "../models/partner-settings/partner-environment"
import {
  getCopyLinkUrl, getOpenUrl, getPageEnvironment, getPinnedCodapUrl, hasTokenServiceUrlParam, isValidVersionTag
} from "./partner-config-environment"

const kId = "QrXXPTPCttyaWzII6app" as PartnerConfigId

function pageAt(href: string) {
  const { hostname, pathname } = new URL(href)
  return { href, hostname, pathname }
}

describe("getPageEnvironment", () => {
  it.each([
    "https://codap.concord.org/app/partner-config/",
    "https://codap.concord.org/app/partner-config/index.html"
  ])("is production at %s", href => {
    expect(getPageEnvironment(pageAt(href))).toBe("production")
  })

  it.each([
    "https://codap.concord.org/app/partner-config-staging/",
    "https://codap.concord.org/app/branch/main/partner-config.html",
    "https://codap.concord.org/app/version/3.3.0/partner-config.html",
    "http://localhost:8080/partner-config.html"
  ])("is staging at %s", href => {
    expect(getPageEnvironment(pageAt(href))).toBe("staging")
  })
})

describe("hasTokenServiceUrlParam", () => {
  it("finds the parameter, with or without a value", () => {
    expect(hasTokenServiceUrlParam("?token-service-url=https://evil.example.org")).toBe(true)
    expect(hasTokenServiceUrlParam("?config=x&token-service-url")).toBe(true)
  })

  it("ignores other parameters", () => {
    expect(hasTokenServiceUrlParam("")).toBe(false)
    expect(hasTokenServiceUrlParam("?config=x")).toBe(false)
  })
})

describe("getOpenUrl", () => {
  it.each([
    ["https://codap.concord.org/app/partner-config/", `https://codap.concord.org/app/?partner=${kId}`],
    ["https://codap.concord.org/app/partner-config-staging/index.html",
      `https://codap.concord.org/app/staging?partner=${kId}`],
    ["https://codap.concord.org/app/branch/main/partner-config.html",
      `https://codap.concord.org/app/branch/main/index.html?partner=${kId}`],
    ["http://localhost:8080/partner-config.html", `http://localhost:8080/index.html?partner=${kId}`]
  ])("opens the CODAP beside %s", (page, url) => {
    expect(getOpenUrl(pageAt(page), kId, "codap")).toBe(url)
  })

  it.each([
    ["https://codap.concord.org/app/partner-config/", `https://codap.concord.org/app/partner-lms-demo/?partner=${kId}`],
    ["https://codap.concord.org/app/partner-config-staging/index.html",
      `https://codap.concord.org/app/partner-lms-demo-staging/?partner=${kId}`],
    ["https://codap.concord.org/app/branch/main/partner-config.html",
      `https://codap.concord.org/app/branch/main/partner-lms-demo.html?partner=${kId}`],
    ["http://localhost:8080/partner-config.html", `http://localhost:8080/partner-lms-demo.html?partner=${kId}`]
  ])("opens the mock partner LMS page beside %s", (page, url) => {
    expect(getOpenUrl(pageAt(page), kId, "partner-lms-demo")).toBe(url)
  })

  it("drops the page's own query", () => {
    expect(getOpenUrl(pageAt("http://localhost:8080/partner-config.html?config=abc"), kId, "codap"))
      .toBe(`http://localhost:8080/index.html?partner=${kId}`)
    expect(getOpenUrl(pageAt("http://localhost:8080/partner-config.html?config=abc"), kId, "partner-lms-demo"))
      .toBe(`http://localhost:8080/partner-lms-demo.html?partner=${kId}`)
  })
})

describe("isValidVersionTag", () => {
  it.each(["3.3.0", "3.3.0-pre.2850"])("accepts %s", tag => {
    expect(isValidVersionTag(tag)).toBe(true)
  })

  it.each(["", ".", "..", "a/b", "-x", "3.3.0?x"])("refuses %p", tag => {
    expect(isValidVersionTag(tag)).toBe(false)
  })
})

describe("getPinnedCodapUrl", () => {
  it("ends with a slash, since the folder without one redirects", () => {
    expect(getPinnedCodapUrl("3.3.0")).toBe("https://codap.concord.org/app/version/3.3.0/")
  })
})

describe("getCopyLinkUrl", () => {
  const production = pageAt("https://codap.concord.org/app/partner-config/")
  const staging = pageAt("https://codap.concord.org/app/partner-config-staging/")

  it("gives Open in CODAP's address for the latest CODAP", () => {
    expect(getCopyLinkUrl(production, kId)).toBe(`https://codap.concord.org/app/?partner=${kId}`)
    expect(getCopyLinkUrl(production, kId)).toBe(getOpenUrl(production, kId, "codap"))
  })

  it("gives the pinned version's folder for a tag on the production page", () => {
    expect(getCopyLinkUrl(production, kId, "3.3.0"))
      .toBe(`https://codap.concord.org/app/version/3.3.0/?partner=${kId}`)
  })

  it("ignores a tag on a staging page", () => {
    expect(getCopyLinkUrl(staging, kId, "3.3.0")).toBe(getOpenUrl(staging, kId, "codap"))
  })

  it("gives no link for an invalid tag on the production page", () => {
    expect(getCopyLinkUrl(production, kId, "../x")).toBeUndefined()
  })
})
