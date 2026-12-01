import { parsePartnerConfig } from "./partner-environment"
import { buildPartnerSettingsManifest } from "./partner-settings-manifest"
import { kPartnerSettingNames, kPartnerSettings } from "./partner-settings-registry"

describe("buildPartnerSettingsManifest", () => {
  it("lists the accepted config versions and every registry setting with its type", () => {
    const manifest = buildPartnerSettingsManifest()
    expect(manifest.manifestVersion).toBe(1)
    expect(manifest.configVersions).toEqual([1])
    expect(Object.keys(manifest.settings).sort()).toEqual([...kPartnerSettingNames].sort())
    kPartnerSettingNames.forEach(name => {
      expect(manifest.settings[name]).toBe(kPartnerSettings[name].type)
    })
  })

  it("publishes exactly the config versions the loader accepts", () => {
    const { configVersions } = buildPartnerSettingsManifest()
    const candidates = Array.from({ length: Math.max(...configVersions) + 3 }, (_, i) => i)
    const accepted = candidates.filter(version => parsePartnerConfig({ version, settings: {} }))
    expect(accepted).toEqual([...configVersions])
  })
})
