import {
  getPageBesidePage, getPartnerEnvironment, PartnerBesidePage, PartnerConfigId, PartnerEnvironment
} from "../models/partner-settings/partner-environment"

export const kPortalUrls: Record<PartnerEnvironment, string> = {
  production: "https://learn.concord.org",
  staging: "https://learn.portal.staging.concord.org"
}

const kProductionCodapUrl = "https://codap.concord.org/app/"

export function getPageEnvironment(location: Pick<Location, "hostname" | "pathname"> = window.location) {
  return getPartnerEnvironment(location.hostname, location.pathname)
}

// The token-service client sends its JWT to any server this parameter names, so the page won't run with it.
export function hasTokenServiceUrlParam(search: string) {
  return new URLSearchParams(search).has("token-service-url")
}

// the address of a page beside this one, CODAP or the mock partner LMS page, showing a config
export function getOpenUrl(
  location: Pick<Location, "href" | "pathname">, id: PartnerConfigId, page: PartnerBesidePage
) {
  const url = getPageBesidePage(location, page)
  url.searchParams.set("partner", id)
  return url.href
}

export function isValidVersionTag(tag: string) {
  return /^[0-9A-Za-z][0-9A-Za-z.-]*$/.test(tag)
}

// the folder of a released CODAP version; the trailing slash matters, since the folder without it redirects
export function getPinnedCodapUrl(tag: string) {
  return `${kProductionCodapUrl}version/${tag}/`
}

/*
 * The link to send a partner, or undefined for a version tag that isn't valid. Only the production page
 * offers pinned versions: a versioned CODAP is production and reads only production configs. Elsewhere,
 * and for the latest CODAP, the link is Open in CODAP's address.
 */
export function getCopyLinkUrl(
  location: Pick<Location, "href" | "hostname" | "pathname">, id: PartnerConfigId, tag = ""
) {
  if (!tag || getPageEnvironment(location) !== "production") return getOpenUrl(location, id, "codap")
  if (!isValidVersionTag(tag)) return undefined
  const url = new URL(getPinnedCodapUrl(tag))
  url.searchParams.set("partner", id)
  return url.href
}
