import {
  getPageBesidePage, getPartnerEnvironment, isValidPartnerConfigId, kPartnerConfigLocations, PartnerConfigId,
  partnerConfigUrl, partnerLogoUrl, parsePartnerConfig
} from "./partner-environment"

const kId = "QrXXPTPCttyaWzII6app" as PartnerConfigId

describe("getPartnerEnvironment", () => {
  it.each([
    ["codap.concord.org", "/app/"],
    ["codap.concord.org", "/app/index.html"],
    ["codap.concord.org", "/app/version/3.0.0-pre.2850/"],
    ["codap.concord.org", "/app/version/3.0.0-pre.2850/index.html"],
    ["codap.concord.org", "/app/partner-config/"],
    ["codap.concord.org", "/app/partner-config/index.html"],
    ["codap.concord.org", "/app/partner-lms-demo/"],
    ["codap.concord.org", "/app/partner-lms-demo/index.html"],
    ["CODAP.concord.org", "/app/"]
  ])("is production for %s %s", (hostname, pathname) => {
    expect(getPartnerEnvironment(hostname, pathname)).toBe("production")
  })

  it.each([
    ["codap.concord.org", "/app/staging"],
    ["codap.concord.org", "/app/index-staging.html"],
    ["codap.concord.org", "/app/beta"],
    ["codap.concord.org", "/app/partner-config-staging/"],
    ["codap.concord.org", "/app/partner-lms-demo-staging/"],
    ["codap.concord.org", "/app/branch/some-branch/"],
    ["codap.concord.org", "/app/branch/main/partner-config.html"],
    ["codap.concord.org", "/app/branch/app/"],
    ["codap.concord.org", "/app/branch/x/app/version/1/"],
    ["codap.concord.org", "/app/version/3.0.0-pre.2850/partner-config.html"],
    ["codap.concord.org", "/app"],
    ["codap.concord.org", "/app/version/"],
    ["codap.concord.org", "/app/version/a/b/"],
    ["codap.concord.org", "/app/partner-config"],
    ["codap.concord.org", "/APP/"],
    ["codap3.concord.org", "/"],
    ["codap3.concord.org", "/app/"],
    ["notcodap.concord.org", "/app/"],
    ["localhost", "/"]
  ])("is staging for %s %s", (hostname, pathname) => {
    expect(getPartnerEnvironment(hostname, pathname)).toBe("staging")
  })
})

describe("isValidPartnerConfigId", () => {
  it("accepts a 20 character alphanumeric id", () => {
    expect(isValidPartnerConfigId(kId)).toBe(true)
  })

  it.each([
    ["19 characters", kId.slice(1)],
    ["21 characters", `${kId}a`],
    ["a trailing -", `${kId.slice(1)}-`],
    ["a trailing /", `${kId.slice(1)}/`],
    ["a leading space", ` ${kId.slice(1)}`],
    ["a non-ASCII letter", `${kId.slice(1)}é`],
    ["an empty string", ""],
    ["null", null],
    ["undefined", undefined],
    ["an array", [kId]]
  ])("rejects %s", (_label, id) => {
    expect(isValidPartnerConfigId(id)).toBe(false)
  })
})

describe("partnerConfigUrl", () => {
  it("reads each environment's own location", () => {
    expect(partnerConfigUrl("production", kId))
      .toBe(`https://cc-project-resources.s3.amazonaws.com/codap-partner-config/${kId}/config.json`)
    expect(partnerConfigUrl("staging", kId))
      .toBe(`https://token-service-files.s3.amazonaws.com/codap-partner-config/${kId}/config.json`)
  })
})

describe("partnerLogoUrl", () => {
  it("resolves a logo in the config's own folder", () => {
    expect(partnerLogoUrl("staging", kId, "logo-1.png")).toBe(`${kPartnerConfigLocations.staging}${kId}/logo-1.png`)
  })

  it.each([".", "..", "../x.png", "a/b.png", "%2e%2e", "logo.svg", ""])("gives no url for %j", file => {
    expect(partnerLogoUrl("staging", kId, file)).toBeUndefined()
  })
})

describe("parsePartnerConfig", () => {
  it("accepts a version 1 config with a settings object", () => {
    expect(parsePartnerConfig({ version: 1, settings: {} })).toEqual({ settings: {} })
  })

  it.each([0, 2, -1, "1", 1.5, undefined])("ignores version %j", version => {
    expect(parsePartnerConfig({ version, settings: {} })).toBeUndefined()
  })

  it.each([undefined, [], "x", null])("ignores settings %j", settings => {
    expect(parsePartnerConfig({ version: 1, settings })).toBeUndefined()
  })

  it("ignores a config that uses flags in place of settings", () => {
    expect(parsePartnerConfig({ version: 1, flags: {} })).toBeUndefined()
  })

  it.each([[], null, "config"])("ignores %j as the whole file", data => {
    expect(parsePartnerConfig(data)).toBeUndefined()
  })
})

describe("getPageBesidePage", () => {
  it.each([
    ["https://codap.concord.org/app/partner-lms-demo/", "https://codap.concord.org/app/"],
    ["https://codap.concord.org/app/partner-lms-demo/index.html", "https://codap.concord.org/app/"],
    ["https://codap.concord.org/app/partner-lms-demo-staging/", "https://codap.concord.org/app/staging"],
    ["https://codap.concord.org/app/partner-lms-demo-staging/index.html", "https://codap.concord.org/app/staging"],
    ["https://codap.concord.org/app/partner-config/", "https://codap.concord.org/app/"],
    ["https://codap.concord.org/app/partner-config/index.html", "https://codap.concord.org/app/"],
    ["https://codap.concord.org/app/partner-config-staging/", "https://codap.concord.org/app/staging"],
    ["https://codap.concord.org/app/partner-config-staging/index.html", "https://codap.concord.org/app/staging"],
    ["https://example.org/partner-lms-demo/", "https://example.org/"],
    ["https://example.org/partner-lms-demo/index.html", "https://example.org/"],
    ["https://example.org/partner-lms-demo-staging/", "https://example.org/staging"],
    ["https://example.org/partner-lms-demo-staging/index.html", "https://example.org/staging"],
    ["https://example.org/partner-config/", "https://example.org/"],
    ["https://example.org/partner-config-staging/index.html", "https://example.org/staging"],
    ["https://codap.concord.org/app/version/3.3.0/partner-lms-demo.html",
      "https://codap.concord.org/app/version/3.3.0/index.html"],
    ["https://codap.concord.org/app/branch/main/partner-lms-demo.html",
      "https://codap.concord.org/app/branch/main/index.html"],
    ["http://localhost:8080/partner-lms-demo.html", "http://localhost:8080/index.html"],
    ["https://codap.concord.org/foo/app/partner-lms-demo/",
      "https://codap.concord.org/foo/app/partner-lms-demo/index.html"],
    ["https://codap.concord.org/app/partner-lms-demo/x/",
      "https://codap.concord.org/app/partner-lms-demo/x/index.html"]
  ])("gives the CODAP beside %s", (page, codap) => {
    const { pathname } = new URL(page)
    expect(getPageBesidePage({ href: page, pathname }, "codap").href).toBe(codap)
  })

  it.each([
    ["https://codap.concord.org/app/partner-config/", "https://codap.concord.org/app/partner-lms-demo/"],
    ["https://codap.concord.org/app/partner-config/index.html", "https://codap.concord.org/app/partner-lms-demo/"],
    ["https://codap.concord.org/app/partner-config-staging/",
      "https://codap.concord.org/app/partner-lms-demo-staging/"],
    ["https://example.org/partner-config/", "https://example.org/partner-lms-demo/"],
    ["https://example.org/partner-config-staging/index.html", "https://example.org/partner-lms-demo-staging/"],
    ["https://codap.concord.org/app/partner-lms-demo-staging/",
      "https://codap.concord.org/app/partner-lms-demo-staging/"],
    ["https://codap.concord.org/app/version/3.3.0/partner-config.html",
      "https://codap.concord.org/app/version/3.3.0/partner-lms-demo.html"],
    ["https://codap.concord.org/app/branch/main/partner-config.html",
      "https://codap.concord.org/app/branch/main/partner-lms-demo.html"],
    ["http://localhost:8080/partner-config.html", "http://localhost:8080/partner-lms-demo.html"]
  ])("gives the mock partner LMS page beside %s", (page, lmsDemo) => {
    const { pathname } = new URL(page)
    expect(getPageBesidePage({ href: page, pathname }, "partner-lms-demo").href).toBe(lmsDemo)
  })
})
