import {
  isObject, isPartnerSettingType, validatePartnerValue
} from "../models/partner-settings/partner-setting-values"
import { isPartnerSettingName, kPartnerSettings } from "../models/partner-settings/partner-settings-registry"
import { getPinnedCodapUrl } from "./partner-config-environment"

interface IManifest {
  configVersions: number[]
  settings: Record<string, string>
}

export type PinnedVersionWarning =
  | { kind: "unsupported" }
  | { kind: "configVersion", version: number }
  | { kind: "missingSetting", name: string }
  | { kind: "otherType", name: string, type: string, manifestType: string }
  | { kind: "droppedValue", name: string }

// the manifest format buildPartnerSettingsManifest() publishes, checked exactly
export function parseManifest(data: unknown): IManifest | undefined {
  if (!isObject(data) || data.manifestVersion !== 1) return
  const { configVersions, settings } = data
  if (!Array.isArray(configVersions) || !configVersions.length || !configVersions.every(Number.isInteger)) return
  if (!isObject(settings) || !Object.values(settings).every(type => typeof type === "string")) return
  return { configVersions, settings: settings as Record<string, string> }
}

export function checkPinnedVersion(
  manifest: IManifest | undefined, configVersion: number, settings: Record<string, unknown>
): PinnedVersionWarning[] {
  if (!manifest) return [{ kind: "unsupported" }]
  const warnings: PinnedVersionWarning[] = []
  if (!manifest.configVersions.includes(configVersion)) warnings.push({ kind: "configVersion", version: configVersion })
  Object.keys(settings).forEach(name => {
    const manifestType = Object.prototype.hasOwnProperty.call(manifest.settings, name)
      ? manifest.settings[name] : undefined
    if (manifestType === undefined) {
      warnings.push({ kind: "missingSetting", name })
    }
    else if (isPartnerSettingName(name)) {
      const { type } = kPartnerSettings[name]
      if (type !== manifestType) warnings.push({ kind: "otherType", name, type, manifestType })
    }
    // a setting this page doesn't know, of a type it does: checked by this build's rule for that type
    else if (isPartnerSettingType(manifestType) && validatePartnerValue(manifestType, settings[name]) === undefined) {
      warnings.push({ kind: "droppedValue", name })
    }
  })
  return warnings
}

export async function getPinnedVersionWarnings(tag: string, configVersion: number, settings: Record<string, unknown>) {
  let manifest: IManifest | undefined
  try {
    const response = await fetch(`${getPinnedCodapUrl(tag)}partner-settings.json`, { cache: "no-cache" })
    manifest = response.ok ? parseManifest(await response.json()) : undefined
  }
  catch {
    manifest = undefined
  }
  return checkPinnedVersion(manifest, configVersion, settings)
}
