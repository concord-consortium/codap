import { isValidPartnerUrl } from "../models/partner-settings/partner-setting-values"

/*
 * Links from CODAP's Share dialog name a shared document but return CODAP's page, not the document. A link
 * names the document by its file address or, for documents shared before 2020, by a numeric document-store id.
 */

// where the cloud-file-manager loads a legacy document-store id from (its getLegacyUrl, in production)
const kLegacyDocumentStoreUrl = "https://models-resources.concord.org/legacy-document-store/"

const kSharePasteHint = "Paste the document's file address (https://cfm-shared.concord.org/…/file.json) " +
  "or its CODAP share link."

// a `key=value&…` parameter read the way the cloud-file-manager reads `#shared=`: undecoded `+` stays `+`
function readParam(params: string, key: string) {
  for (const pair of params.split("&")) {
    const [name, value = ""] = pair.split("=")
    if (name !== key) continue
    let decoded = value
    try {
      // the cloud-file-manager decodes until no encoded space or percent sign remains
      do { decoded = decodeURIComponent(decoded) } while (/%20|%25/.test(decoded))
    }
    catch {
      return ""
    }
    return decoded
  }
}

// the document a shared reference names, as the cloud-file-manager resolves it
function readSharedRef(ref: string): IShareLink {
  if (/^\d+$/.test(ref)) return { url: `${kLegacyDocumentStoreUrl}${ref}` }
  if (isValidPartnerUrl(ref) && findShareRef(ref) === undefined) return { url: ref }
  return { reason: `This share link doesn't name a document this page can find. ${kSharePasteHint}` }
}

function findShareRef(value: string): string | undefined {
  // the Share dialog's Embed tab: an iframe whose src is the share link
  const src = /<iframe\b[^>]*\bsrc="([^"]*)"/i.exec(value)
  if (src) return findShareRef(src[1]) ?? ""
  let url: URL
  try {
    url = new URL(value.trim())
  }
  catch {
    return undefined
  }
  const shared = readParam(url.hash.slice(1), "shared")
  if (shared !== undefined) return shared
  const query = url.search.slice(1)
  // the Interactive API link, when wrapped for full-screen scaling
  const wrapped = readParam(query, "wrappedInteractive")
  if (wrapped !== undefined) return findShareRef(wrapped) ?? ""
  // the LARA and Interactive API links
  return readParam(query, "documentId")
}

export type IShareLink = { url: string, reason?: undefined } | { url?: undefined, reason: string }

/*
 * For a link from CODAP's Share dialog (a share link, its embed code, or a LARA or Interactive API link), the
 * address of the document it shares, or why there isn't one. Undefined for anything else.
 */
export function readShareLink(value: string): IShareLink | undefined {
  const ref = findShareRef(value)
  return ref === undefined ? undefined : readSharedRef(ref)
}

// a document link as typed or pasted, with a link from the Share dialog replaced by the document's address
export function documentLinkFromInput(value: string) {
  return readShareLink(value)?.url ?? value
}

// why a link from the Share dialog can't be a document link; undefined for any other link
export function shareLinkReason(value: string) {
  const shareLink = readShareLink(value)
  if (!shareLink) return undefined
  return shareLink.url
    ? `This is a CODAP share link, which opens CODAP, not a document. Use the document's file address: ${
        shareLink.url}`
    : shareLink.reason
}

export const kDocumentLinkNote = "Each link is a document's file address, such as " +
  "https://cfm-shared.concord.org/…/file.json. A CODAP share link pasted here becomes its file address. The " +
  "file is a copy of the document as last shared: it changes only when you update the shared view in CODAP, " +
  "and turning sharing off deletes it."
