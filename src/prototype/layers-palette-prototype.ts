// PROTOTYPE scaffolding for the map Layers palette redesign -- never merged into CODAP.
//
// Opening the prototype with no document in the URL opens our frozen copy of the "Roller Coasters" document
// (roller-coasters.json, saved 2026-12-24 from cfm-shared.concord.org/4M7bMEZXHqX4TiNNLOlv) with the MappingTime
// features on (hot spots, legend bins/range/log, point shapes) and without the "Welcome to CODAP" dialog.
// A link that names its own document (#shared=, #file=, ?url=, ...) opens that document as usual.
//
// Must run before CODAP parses the URL, so index.tsx imports this module first.

// emitted by webpack as a plain file next to the bundle (<content hash>.json), so CODAP can fetch it like any
// ?url= doc. The name is a hash of the file's contents, so it changes whenever we edit roller-coasters.json.
const kStartDocumentUrl = new URL("./roller-coasters.json", import.meta.url).href

const kPrototypeFeatures = "MappingTime"

// An earlier build's copy of our document: same folder as ours, named <hex hash>.json. A tab or link from before
// an edit still carries that name in ?url=, and would quietly reopen the OLD layout, so it's swapped for ours.
function isOurDocumentUrl(docUrl: string) {
  if (docUrl === kStartDocumentUrl) return true
  try {
    const doc = new URL(docUrl), ours = new URL(kStartDocumentUrl)
    const folder = (u: URL) => u.pathname.replace(/[^/]*$/, "")
    return doc.origin === ours.origin && folder(doc) === folder(ours) && /\/[0-9a-f]{16,}\.json$/.test(doc.pathname)
  } catch {
    return false
  }
}

function startsPrototype(url: URL) {
  // a document named in the hash (CFM: #shared=, #file=, #copy=) wins
  if (url.hash && url.hash !== "#") return false
  const docUrl = url.searchParams.get("url")
  // a reload keeps our own ?url=; any other document wins
  return !docUrl || isOurDocumentUrl(docUrl)
}

const startUrl = new URL(window.location.href)
export const isPrototypeStart = startsPrototype(startUrl)

if (isPrototypeStart) {
  startUrl.searchParams.set("url", kStartDocumentUrl)
  // skip the "Welcome to CODAP" dialog and the startup file chooser
  startUrl.searchParams.set("noEntryModal", "")
  // reloading the frozen copy shouldn't ask about unsaved changes
  startUrl.searchParams.set("suppressUnsavedWarning", "")
  // the hidden map features this palette has to hold; a link's own ?features= wins
  if (!startUrl.searchParams.has("features")) startUrl.searchParams.set("features", kPrototypeFeatures)
  window.history.replaceState(null, "", startUrl.toString())
}

// A ?url= document has no filename, so it would be "Untitled Document" both in the browser tab (CODAP's document
// title) and in the menu bar's file name (drawn by the CFM from its own metadata); give ours the name it has when
// opened from its shared link. Called once the opened document is in place, BEFORE CODAP acknowledges the open
// (see lib/cfm/handle-cfm-event.ts): the CFM redraws the menu bar and tab title from its metadata on that
// acknowledgment. CloudMetadata.rename only changes the local object -- nothing is sent to any provider.
// Takes its arguments rather than importing appState, so this module stays free of app dependencies.
export function nameStartDocument(
  document: { setTitleFromFilename(filename: string): void },
  metadata: unknown,
  cfmMetadata: { rename(newName: string): unknown } | null | undefined
) {
  const url = !!metadata && typeof metadata === "object" && "url" in metadata ? metadata.url : undefined
  if (!isPrototypeStart || url !== kStartDocumentUrl) return
  const name = "Roller Coasters"
  document.setTitleFromFilename(name)
  cfmMetadata?.rename(name)
}
