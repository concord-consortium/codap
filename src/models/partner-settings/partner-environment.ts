import { isValidPartnerImageFile } from "./partner-setting-values"
import { kPartnerConfigVersions } from "./partner-settings-manifest"

/*
 * Where partner configs live, which environment an address belongs to, and whether a config is one
 * this build accepts. Shared by CODAP, the partner config authoring page and the mock partner LMS
 * page, which are separate webpack entries, so this module must import nothing beyond
 * partner-setting-values.ts, partner-settings-manifest.ts and the registry they import.
 */

export type PartnerEnvironment = "production" | "staging"

export const kPartnerConfigLocations: Record<PartnerEnvironment, string> = {
  production: "https://cc-project-resources.s3.amazonaws.com/codap-partner-config/",
  staging: "https://token-service-files.s3.amazonaws.com/codap-partner-config/"
}

const kProductionHost = "codap.concord.org"

// each matches a production folder or that folder's index.html, and nothing else
const kProductionPaths = [
  /^\/app\/(index\.html)?$/,
  /^\/app\/version\/[^/]+\/(index\.html)?$/,
  /^\/app\/partner-config\/(index\.html)?$/,
  /^\/app\/partner-lms-demo\/(index\.html)?$/
]

/*
 * Production is codap.concord.org on a production path; every other address, including localhost,
 * branch builds and codap3.concord.org, is staging. There is deliberately no url override.
 */
export function getPartnerEnvironment(hostname: string, pathname: string): PartnerEnvironment {
  if (hostname.toLowerCase() !== kProductionHost) return "staging"
  return kProductionPaths.some(path => path.test(pathname)) ? "production" : "staging"
}

// a config id that has passed isValidPartnerConfigId(), the only way to make one
export type PartnerConfigId = string & { readonly __partnerConfigId: unique symbol }

// token-service resource ids are Firestore auto-ids
export function isValidPartnerConfigId(id: unknown): id is PartnerConfigId {
  return typeof id === "string" && /^[A-Za-z0-9]{20}$/.test(id)
}

export function partnerConfigUrl(environment: PartnerEnvironment, id: PartnerConfigId) {
  return `${kPartnerConfigLocations[environment]}${id}/config.json`
}

/*
 * The file name is checked rather than only encoded: encodeURIComponent leaves "." alone, and a
 * name of ".." would resolve to the folder above the config's.
 */
export function partnerLogoUrl(environment: PartnerEnvironment, id: PartnerConfigId, file: string) {
  if (!isValidPartnerImageFile(file)) return undefined
  return `${kPartnerConfigLocations[environment]}${id}/${encodeURIComponent(file)}`
}

export interface IPartnerConfig {
  settings: Record<string, unknown>
}

function isObject(value: unknown): value is Record<string, unknown> {
  return value != null && typeof value === "object" && !Array.isArray(value)
}

/*
 * A config is accepted only whole: an object with a `version` this build accepts and a `settings`
 * object. The settings themselves are validated when they are applied.
 */
export function parsePartnerConfig(data: unknown): IPartnerConfig | undefined {
  if (!isObject(data) || !isObject(data.settings)) return undefined
  if (typeof data.version !== "number" || !kPartnerConfigVersions.includes(data.version)) return undefined
  return { settings: data.settings }
}
