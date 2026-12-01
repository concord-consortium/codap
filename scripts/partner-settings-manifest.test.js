const { partnerSettingsManifestJson } = require("./partner-settings-manifest")
const { buildPartnerSettingsManifest } = require("../src/models/partner-settings/partner-settings-manifest")

describe("partnerSettingsManifestJson", () => {
  it("evaluates the app's manifest module at build time", () => {
    expect(JSON.parse(partnerSettingsManifestJson())).toEqual(buildPartnerSettingsManifest())
  })
})
