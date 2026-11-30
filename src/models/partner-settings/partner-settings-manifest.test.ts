import { parsePartnerConfig } from "./partner-environment"
import { buildPartnerSettingsManifest } from "./partner-settings-manifest"

describe("buildPartnerSettingsManifest", () => {
  it("lists the accepted config versions and every partner setting with its type", () => {
    expect(buildPartnerSettingsManifest()).toEqual({
      manifestVersion: 1,
      configVersions: [1],
      settings: {
        hideGoogleDrive: "boolean",
        hideLocalFile: "boolean",
        hidePlugins: "boolean",
        hideShare: "boolean",
        partnerDocuments: "documents",
        partnerDocumentsLabel: "string",
        partnerLogo: "image",
        partnerName: "string",
        partnerStorageDemoLabel: "string",
        partnerTermsUrl: "url"
      }
    })
  })

  it("publishes exactly the config versions the loader accepts", () => {
    const { configVersions } = buildPartnerSettingsManifest()
    const candidates = Array.from({ length: Math.max(...configVersions) + 3 }, (_, i) => i)
    const accepted = candidates.filter(version => parsePartnerConfig({ version, settings: {} }))
    expect(accepted).toEqual([...configVersions])
  })
})
