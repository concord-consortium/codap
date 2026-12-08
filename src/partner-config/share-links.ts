import { isValidPartnerUrl } from "../models/partner-settings/partner-setting-values"

// where the cloud-file-manager loads a legacy document-store id from (its getLegacyUrl, in production)
const kLegacyDocumentStoreUrl = "https://models-resources.concord.org/legacy-document-store/"

const kSharePasteHint = "Paste the document's file address (https://cfm-shared.concord.org/…/file.json) " +
  "or its CODAP share link."

/*
 * A `key=value&…` parameter read the way the cloud-file-manager reads `#shared=`: undecoded `+` stays `+`, and a
 * document reference is decoded until no encoded space or percent sign remains. A wrapped link is decoded `once`,
 * so the encoding of the link inside it survives until that link is read.
 */
function readParam(params: string, key: string, once = false) {
  for (const pair of params.split("&")) {
    const [name, value = ""] = pair.split("=")
    if (name !== key) continue
    let decoded = value
    try {
      do { decoded = decodeURIComponent(decoded) } while (!once && /%20|%25/.test(decoded))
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
  if (src) return findShareRef(src[1])
  let url: URL
  try {
    url = new URL(value.trim())
  }
  catch {
    return undefined
  }
  // the Share dialog's links all point at Concord's servers
  if (!/(^|\.)concord\.org$/.test(url.hostname)) return undefined
  const shared = readParam(url.hash.slice(1), "shared")
  if (shared !== undefined) return shared
  const query = url.search.slice(1)
  // the Interactive API link, when wrapped for full-screen scaling
  const wrapped = readParam(query, "wrappedInteractive", true)
  if (wrapped !== undefined) return findShareRef(wrapped) ?? ""
  // the LARA and Interactive API links
  return readParam(query, "documentId")
}

export type IShareLink = { url: string, reason?: undefined } | { url?: undefined, reason: string }

/*
 * For a link from CODAP's Share dialog (a share link, its embed code, or a LARA or Interactive API link), the
 * file address of the document it shares, or why there isn't one. Undefined for anything else, including embed
 * code for another page.
 */
export function readShareLink(value: string): IShareLink | undefined {
  const ref = findShareRef(value)
  return ref === undefined ? undefined : readSharedRef(ref)
}

// how many characters a change from `previous` to `value` inserted, counting the span that differs
function insertedLength(value: string, previous: string) {
  const shorter = Math.min(value.length, previous.length)
  let start = 0
  while (start < shorter && value[start] === previous[start]) start++
  let end = 0
  while (end < shorter - start && value[value.length - 1 - end] === previous[previous.length - 1 - end]) end++
  return value.length - start - end
}

/*
 * A document link as changed from `previous`, with a link from the Share dialog replaced by the document's file
 * address when the change was a paste, drop or autofill. A link typed or deleted a character at a time is left
 * alone, since part of a link can name another document. `inputType` is the input event's; without one, a change
 * that inserted more than one character counts as a paste.
 */
export function documentLinkFromInput(value: string, previous: string, inputType?: string) {
  const isWhole = inputType
    ? inputType.startsWith("insertFrom") || inputType === "insertReplacementText"
    : insertedLength(value, previous) > 1
  return isWhole ? readShareLink(value)?.url ?? value : value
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
