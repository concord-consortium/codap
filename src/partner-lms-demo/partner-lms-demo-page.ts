import type { IPartnerLogo } from "../models/partner-settings/partner-branding"
import {
  getPartnerEnvironment, isValidPartnerConfigId, kPartnerConfigTimeout, PartnerConfigId, PartnerEnvironment,
  partnerConfigUrl, partnerLogoUrl, parsePartnerConfig
} from "../models/partner-settings/partner-environment"
import { PartnerDocumentItem, validatePartnerSettings } from "../models/partner-settings/partner-setting-values"

/*
 * The release copies of this page, under `/app/` on codap.concord.org and at the top of
 * codap3.concord.org, which serve the same files. Each embeds the CODAP released beside it
 * (`staging/` with a slash is a 404).
 */
const kReleasedPage = /^(\/app)?\/partner-lms-demo(-staging)?\/(index\.html)?$/

// the page's `partner` value, when it is a single valid config id
export function getPartnerLmsDemoConfigId(search: string): PartnerConfigId | undefined {
  const values = new URLSearchParams(search).getAll("partner")
  const [id] = values
  return values.length === 1 && isValidPartnerConfigId(id) ? id : undefined
}

/*
 * The CODAP deployed beside the page: the released CODAP for a release copy, otherwise the
 * index.html in the page's own folder (versioned and branch builds, the dev server).
 */
export function getEmbeddedCodapUrl(location: Pick<Location, "href" | "pathname">) {
  const released = kReleasedPage.exec(location.pathname)
  const path = released ? `${released[1] ?? ""}/${released[2] ? "staging" : ""}` : "index.html"
  return new URL(path, location.href)
}

/*
 * CODAP in its normal mode, so its header shows, opening the lesson's document from the partner's
 * list as a real lesson link would; with no config id it is regular CODAP.
 */
export function getEmbeddedCodapSrc(codapUrl: URL, id: PartnerConfigId | undefined, documentName?: string) {
  const src = new URL(codapUrl.href)
  if (id) {
    src.searchParams.set("partner", id)
    if (documentName) src.hash = `file=partner:${encodeURIComponent(documentName)}`
  }
  return src.href
}

/*
 * Whether the cloud-file-manager can open a partner document by name from a `#file=partner:` link.
 * It splits the link's value at every ":", and keeps decoding a value that still holds "%20" or "%25".
 */
function canOpenFromLink(name: string) {
  return !name.includes(":") && !/%20|%25/.test(name)
}

// the first document in a partner's list that a link can open, looking inside folders in order
export function getFirstPartnerDocumentName(items: PartnerDocumentItem[] | undefined): string | undefined {
  for (const item of items ?? []) {
    const name = "children" in item
      ? getFirstPartnerDocumentName(item.children)
      : canOpenFromLink(item.name) ? item.name : undefined
    if (name) return name
  }
  return undefined
}

export interface IPartnerLmsDemoConfig {
  logo?: IPartnerLogo
  documentName?: string
}

/*
 * What the page takes from the config, read from the partner config location of the embedded CODAP
 * and validated as CODAP validates it, so the page shows the logo and opens the document CODAP
 * would. Settles within CODAP's own wait for a config, with nothing for a config CODAP would ignore.
 */
export async function loadPartnerLmsDemoConfig(
  id: PartnerConfigId, environment: PartnerEnvironment, timeout = kPartnerConfigTimeout
): Promise<IPartnerLmsDemoConfig> {
  const controller = new AbortController()
  const deadline = performance.now() + timeout
  const timer = setTimeout(() => controller.abort(), timeout)
  try {
    const response = await fetch(partnerConfigUrl(environment, id), { cache: "no-cache", signal: controller.signal })
    if (!response.ok) return {}
    const config = parsePartnerConfig(await response.json())
    // as in loadPartnerConfig, a body can finish reading after the deadline but before the abort runs
    if (!config || performance.now() >= deadline) return {}
    const settings = validatePartnerSettings(config.settings)
    const logo = settings.partnerLogo
    const logoUrl = logo && partnerLogoUrl(environment, id, logo.file)
    return {
      logo: logo && logoUrl ? { url: logoUrl, alt: logo.alt } : undefined,
      documentName: getFirstPartnerDocumentName(settings.partnerDocuments)
    }
  }
  catch {
    return {}
  }
  finally {
    clearTimeout(timer)
  }
}

export async function startPartnerLmsDemo(
  doc: Document = document, location: Pick<Location, "href" | "pathname" | "search"> = window.location
) {
  const frame = doc.getElementById("codap-frame") as HTMLIFrameElement | null
  const logo = doc.getElementById("partner-logo") as HTMLImageElement | null
  if (!frame || !logo) return

  const id = getPartnerLmsDemoConfigId(location.search)
  const codapUrl = getEmbeddedCodapUrl(location)
  if (!id) {
    frame.src = getEmbeddedCodapSrc(codapUrl, undefined)
    return
  }

  logo.addEventListener("error", () => { logo.hidden = true })
  const config = await loadPartnerLmsDemoConfig(id, getPartnerEnvironment(codapUrl.hostname, codapUrl.pathname))
  frame.src = getEmbeddedCodapSrc(codapUrl, id, config.documentName)
  if (!config.logo) return
  logo.alt = config.logo.alt
  logo.src = config.logo.url
  logo.hidden = false
}
