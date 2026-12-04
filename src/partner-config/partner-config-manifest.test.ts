import { buildPartnerSettingsManifest } from "../models/partner-settings/partner-settings-manifest"
import {
  kPartnerSettingNames, kPartnerSettings, PartnerSettingType
} from "../models/partner-settings/partner-settings-registry"
import { checkPinnedVersion, getPinnedVersionWarnings, parseManifest } from "./partner-config-manifest"

const originalFetch = global.fetch

function serve(body: unknown, init: { ok?: boolean, notJson?: boolean } = {}) {
  const { ok = true, notJson = false } = init
  global.fetch = jest.fn(() => Promise.resolve({
    ok, status: ok ? 200 : 404,
    json: () => notJson ? Promise.reject(new SyntaxError("Unexpected token <")) : Promise.resolve(body)
  })) as jest.Mock
}

function manifestWithout(name: string) {
  const manifest = buildPartnerSettingsManifest()
  const settings: Record<string, string> = { ...manifest.settings }
  delete settings[name]
  return { ...manifest, settings }
}

// a value for every setting; the check reads only the names
// a value CODAP keeps for each type
const kKeptValues: Record<PartnerSettingType, unknown> = {
  boolean: true, string: "Text", url: "https://example.org/", image: { file: "logo.png", alt: "Logo" },
  documents: [{ name: "Mammals", url: "https://example.org/mammals.json" }]
}
const kEverySetting =
  Object.fromEntries(kPartnerSettingNames.map(name => [name, kKeptValues[kPartnerSettings[name].type]]))

afterEach(() => {
  global.fetch = originalFetch
})

describe("getPinnedVersionWarnings", () => {
  it("fetches the version folder's manifest without the cache", async () => {
    serve(buildPartnerSettingsManifest())
    await getPinnedVersionWarnings("3.3.0", 1, {})
    expect(global.fetch).toHaveBeenCalledWith(
      "https://codap.concord.org/app/version/3.3.0/partner-settings.json", { cache: "no-cache" })
  })

  it("gives no warnings when the version knows every setting the config uses", async () => {
    serve(buildPartnerSettingsManifest())
    await expect(getPinnedVersionWarnings("3.3.0", 1, kEverySetting)).resolves.toEqual([])
  })

  it.each([
    ["a 404", buildPartnerSettingsManifest(), { ok: false }],
    ["a body that isn't JSON", undefined, { notJson: true }],
    ["manifestVersion 2", { ...buildPartnerSettingsManifest(), manifestVersion: 2 }, {}],
    ["no config versions", { ...buildPartnerSettingsManifest(), configVersions: [] }, {}],
    ["a setting type that isn't a string", { ...buildPartnerSettingsManifest(), settings: { hidePlugins: 3 } }, {}]
  ])("warns that %s can't be checked", async (_case, body, init) => {
    serve(body, init)
    await expect(getPinnedVersionWarnings("3.3.0", 1, {})).resolves.toEqual([{ kind: "unsupported" }])
  })

  it("warns about a config version the release can't read", async () => {
    serve({ ...buildPartnerSettingsManifest(), configVersions: [2] })
    await expect(getPinnedVersionWarnings("3.3.0", 1, {})).resolves.toEqual([{ kind: "configVersion", version: 1 }])
  })

  it("warns that the version can't be checked when the fetch itself fails", async () => {
    global.fetch = jest.fn(() => Promise.reject(new TypeError("Failed to fetch")))
    await expect(getPinnedVersionWarnings("3.3.0", 1, {})).resolves.toEqual([{ kind: "unsupported" }])
  })
})

describe("checkPinnedVersion", () => {
  it("warns about a setting the version lacks only when the config uses it", () => {
    const manifest = parseManifest(manifestWithout("hidePlugins"))
    expect(checkPinnedVersion(manifest, 1, { hidePlugins: true }))
      .toEqual([{ kind: "missingSetting", name: "hidePlugins" }])
    expect(checkPinnedVersion(manifest, 1, { partnerName: "Concord" })).toEqual([])
  })

  it("warns about a setting the version types differently", () => {
    const manifest = parseManifest({
      ...buildPartnerSettingsManifest(), settings: { ...buildPartnerSettingsManifest().settings, partnerLogo: "string" }
    })
    expect(checkPinnedVersion(manifest, 1, { partnerLogo: { file: "a.png", alt: "A" } }))
      .toEqual([{ kind: "otherType", name: "partnerLogo", type: "image", manifestType: "string" }])
  })

  it("warns about a setting this page doesn't know that the version lacks", () => {
    expect(checkPinnedVersion(parseManifest(buildPartnerSettingsManifest()), 1, { futureSetting: 1 }))
      .toEqual([{ kind: "missingSetting", name: "futureSetting" }])
  })

  it("gives no warning for a setting this page doesn't know that the version has, with a value it keeps", () => {
    const manifest = buildPartnerSettingsManifest()
    const withFuture = parseManifest({ ...manifest, settings: { ...manifest.settings, futureSetting: "string" } })
    expect(checkPinnedVersion(withFuture, 1, { futureSetting: "Future" })).toEqual([])
  })

  it("warns about a setting this page doesn't know whose value the version's type drops", () => {
    const manifest = buildPartnerSettingsManifest()
    const withFuture = parseManifest({ ...manifest, settings: { ...manifest.settings, futureSetting: "string" } })
    expect(checkPinnedVersion(withFuture, 1, { futureSetting: 1 }))
      .toEqual([{ kind: "droppedValue", name: "futureSetting" }])
  })

  it("warns about a setting the version types the same whose value CODAP drops", () => {
    expect(checkPinnedVersion(parseManifest(buildPartnerSettingsManifest()), 1, { partnerName: 3 }))
      .toEqual([{ kind: "droppedValue", name: "partnerName" }])
  })

  it("can't check a setting this page doesn't know of a type it doesn't know", () => {
    const manifest = buildPartnerSettingsManifest()
    const withFuture = parseManifest({ ...manifest, settings: { ...manifest.settings, futureSetting: "color" } })
    expect(checkPinnedVersion(withFuture, 1, { futureSetting: 1 })).toEqual([])
  })

  it("doesn't treat an inherited property as a setting the version has", () => {
    expect(checkPinnedVersion(parseManifest(buildPartnerSettingsManifest()), 1, { toString: 1 }))
      .toEqual([{ kind: "missingSetting", name: "toString" }])
  })
})

describe("parseManifest", () => {
  it("accepts the manifest this build publishes", () => {
    const manifest = buildPartnerSettingsManifest()
    expect(parseManifest(manifest)).toEqual({ configVersions: manifest.configVersions, settings: manifest.settings })
  })

  it.each([
    ["not an object", "manifest"],
    ["no settings", { manifestVersion: 1, configVersions: [1] }],
    ["a config version that isn't an integer", { manifestVersion: 1, configVersions: [1.5], settings: {} }]
  ])("refuses %s", (_case, data) => {
    expect(parseManifest(data)).toBeUndefined()
  })
})
