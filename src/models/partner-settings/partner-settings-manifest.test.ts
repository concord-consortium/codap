import { buildPartnerSettingsManifest, kPartnerConfigVersions } from "./partner-settings-manifest"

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

  it("publishes the config versions the loader accepts", () => {
    expect(buildPartnerSettingsManifest().configVersions).toBe(kPartnerConfigVersions)
  })
})
