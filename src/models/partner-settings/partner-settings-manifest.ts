import {
  kPartnerSettingNames, kPartnerSettings, PartnerSettingName, PartnerSettingType
} from "./partner-settings-registry"

/*
 * The partner config versions this build accepts. The loader checks a config's `version` against
 * it, and the manifest publishes it, so the authoring page can warn about a pinned CODAP version
 * that can't read a config.
 *
 * webpack.config.js evaluates this file at build time; see scripts/partner-settings-manifest.js for what it may import.
 */
export const kPartnerConfigVersions: readonly number[] = [1]

export interface IPartnerSettingsManifest {
  manifestVersion: 1
  configVersions: readonly number[]
  settings: Record<PartnerSettingName, PartnerSettingType>
}

// The contents of partner-settings.json, published next to index.html in every build.
export function buildPartnerSettingsManifest(): IPartnerSettingsManifest {
  const settings = {} as Record<PartnerSettingName, PartnerSettingType>
  kPartnerSettingNames.forEach(name => { settings[name] = kPartnerSettings[name].type })
  return { manifestVersion: 1, configVersions: kPartnerConfigVersions, settings }
}
