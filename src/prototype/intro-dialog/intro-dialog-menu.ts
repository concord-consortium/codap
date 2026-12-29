// PROTOTYPE (intro dialog): File > "Explore examples…" reopens the intro dialog (Mike, 12/23).
// The File menu is built outside React (lib/cfm/use-cloud-file-manager.ts), so it asks App to reopen the dialog
// through this observable; App (an observer) watches openCount.
import { CloudFileManager } from "@concord-consortium/cloud-file-manager"
import { action, makeObservable, observable } from "mobx"
import { appState } from "../../models/app-state"
import { t } from "../../utilities/translation/translate"
import { removeDevUrlParams } from "../../utilities/url-params"

class IntroDialogMenuState {
  openCount = 0

  constructor() {
    makeObservable(this, { openCount: observable, requestOpen: action })
  }

  requestOpen() {
    this.openCount++
  }
}

export const introDialogMenuState = new IntroDialogMenuState()

// PROTOTYPE SWITCH, "Partner logo, examples, and about" (Mike, 12/25; renamed 12/26): set from the prototype panel
// (intro-prototype-panel.tsx) and read by both the intro dialog and the About dialog, which shows the partner logo's
// stand-in and terms link too. Plain module state, so a reload puts it back to off.
class IntroPartnerState {
  on = false

  constructor() {
    makeObservable(this, { on: observable, setOn: action })
  }

  setOn(on: boolean) {
    this.on = on
  }
}

export const introPartnerState = new IntroPartnerState()

// PROTOTYPE (Mike, 12/27): File > "Open/Import..." opens the Open/Import dialog (open-import-dialog.tsx), which
// replaces the CFM's Open dialog and the separate Import item. Same reason as above: the menu is built outside React.
class OpenImportDialogState {
  isOpen = false
  // opened from the Welcome's "Open/Import a document…", so its footer has Back to the Welcome (Mike, 12/27)
  fromWelcome = false

  constructor() {
    makeObservable(this, { isOpen: observable, fromWelcome: observable, open: action, close: action })
  }

  open(fromWelcome = false) {
    this.isOpen = true
    this.fromWelcome = fromWelcome
  }

  close() {
    this.isOpen = false
  }
}

export const openImportDialogState = new OpenImportDialogState()

// PROTOTYPE (Mike, 12/28): File > "Save..." opens the Save dialog (save-dialog.tsx), in place of the CFM's Save As
class SaveDialogState {
  isOpen = false

  constructor() {
    makeObservable(this, { isOpen: observable, open: action, close: action })
  }

  open() {
    this.isOpen = true
  }

  close() {
    this.isOpen = false
  }
}

export const saveDialogState = new SaveDialogState()

// PROTOTYPE (Mike, 12/28): File > Share > "Get link to shared view..." opens the Share dialog (share-dialog.tsx), in
// place of the CFM's
class ShareDialogState {
  isOpen = false

  constructor() {
    makeObservable(this, { isOpen: observable, open: action, close: action })
  }

  open() {
    this.isOpen = true
  }

  close() {
    this.isOpen = false
  }
}

export const shareDialogState = new ShareDialogState()

// PROTOTYPE (Mike, 12/27): the "unsaved changes" question, before a new document or an example replaces the current
// one. Only when there are unsaved changes; otherwise it goes straight ahead. The CFM's confirm with Yes and No
// (Mike, 12/28: back to them; 12/27-28 it was "Discard unsaved changes?" with "Discard changes" and Cancel), titled
// for what asked and saying outright what is lost (Mike, 12/28; the CFM's: "Are you sure?" and "You have unsaved
// changes. Are you sure you want to close the document?", or create, or open). English only: the CFM's are translated.
// Its header shows the icon of what asked (Mike, 12/28): File > Close's, New's, Open/Import's, or Explore examples'
// (the Welcome's example cards), set in intro-dialog.scss from its confirmKind.
export type DiscardChangesFrom = "close" | "new" | "open" | "example"
const kOpenDocument = {
  title: "Open document",
  message: "Are you sure you want to open a document and lose your unsaved changes?"
}
const kDiscardChanges: Record<DiscardChangesFrom, { title: string, message: string }> = {
  close: {
    title: "Close document",
    message: "Are you sure you want to close the document and lose your unsaved changes?"
  },
  new: {
    title: "New document",
    message: "Are you sure you want to create a new document and lose your unsaved changes?"
  },
  open: kOpenDocument,
  example: kOpenDocument
}
export function confirmDiscardChanges(cfm: CloudFileManager, from: DiscardChangesFrom, proceed: () => void) {
  if (!cfm.client.state.dirty) {
    proceed()
    return
  }
  cfm.client.confirmDialog({
    ...kDiscardChanges[from],
    callback: proceed,
    confirmKind: `discard-changes-${from}`
  })
}

// PROTOTYPE (Mike, 12/28): our names for two examples, in place of the examples list's ("Getting started with CODAP",
// "Getting started with CODAP 2"), matching the Welcome's labels. Keyed by the entry's file. Applied as the CFM's
// examples provider reads the list (renameExampleDocuments), so the document title, the CFM's own lists, a copy's
// name and reopening from #file=examples:<name> all use them; Open/Import's list applies them too.
const kExampleNames: Record<string, string> = {
  "get_started.codap": "Getting started tutorial 1",
  "get_started_2.codap": "Getting started tutorial 2"
}
export function exampleDocumentName(location: string | undefined, name: string) {
  const file = location?.split(/[?#]/)[0].split("/").pop()
  return (file && kExampleNames[file]) || name
}
// called right after cfm.init (use-cloud-file-manager.ts): the provider reads the list when first asked for it
export function renameExampleDocuments(cfm: CloudFileManager) {
  type ListEntry = { name: string, location?: string, url?: string }
  const provider = cfm.client.providers.readOnly as unknown as
    { _convertJSONToMetadataTree?: (json: unknown, ...rest: unknown[]) => unknown } | undefined
  const convert = provider?._convertJSONToMetadataTree?.bind(provider)
  if (!provider || !convert) return
  provider._convertJSONToMetadataTree = (json, ...rest) => convert(
    Array.isArray(json)
      ? json.map((entry: ListEntry) =>
          ({ ...entry, name: exampleDocumentName(entry.location ?? entry.url, entry.name) }))
      : json,
    ...rest)
}

// PROTOTYPE (Mike, 12/28): the Welcome's and Open/Import's example documents open as CODAP's own Examples tab opens
// them: through the CFM's read-only examples provider (use-cloud-file-manager.ts getDocumentsProvider), with the
// entry's metadata, so the document takes its name from the examples list ("Getting started with CODAP 2",
// "Mammals") and the address gets #file=examples:<name>, as in CODAP. They used to open by URL (openUrlFile), which
// gives no name: every example was "Untitled Document", and its copy "Copy of Untitled Document". The entry is found
// by its URL; if none matches (the list didn't load, or a partner's list leaves it out), it still opens by URL.
export function openExampleDocument(cfm: CloudFileManager, url: string) {
  const provider = cfm.client.providers.readOnly
  const href = (u: string) => { try { return new URL(u, window.location.href).href } catch { return u } }
  if (!provider) {
    cfm.client.openUrlFile(url)
    return
  }
  // the read-only provider lists its top level when given no folder (readonly-provider.js list)
  const topLevel = undefined as unknown as Parameters<typeof provider.list>[0]
  provider.list(topLevel, (err, entries) => {
    const entry = !err ? entries?.find(e => e.url && href(e.url) === href(url)) : undefined
    if (entry) cfm.client.openFile(entry)
    else cfm.client.openUrlFile(url)
  })
}

// PROTOTYPE (Mike, 12/27): File > New and the Welcome's "New document" make a blank document in this tab, asking
// first only if there are unsaved changes. CODAP's File > New (the CFM's newFileDialog) opens a new browser tab
// instead, and that fresh load shows the Welcome again. Same steps as File > Close.
export function newDocumentInPlace(cfm: CloudFileManager) {
  const makeNew = () => cfm.client.closeFile(() => {
    removeDevUrlParams()
    appState.setDocument({ type: "CODAP" })
  })
  confirmDiscardChanges(cfm, "new", makeNew)
}

// File > Rename... (Mike, 12/28): the CFM's Rename dialog (as its renameDialog), but the field starts with the
// document's name, selected, so typing replaces it and a click lets you edit it (CFM leaves it empty for a document
// never named), and its hint and name say "Document name" (CFM's "Filename"; we call them documents everywhere).
// An untitled document left as "Untitled Document" stays untitled: no rename.
export function renameDocument(cfm: CloudFileManager) {
  const client = cfm.client
  const name: string | undefined = client.state.metadata?.name
  const shown = name ?? t("DG.Document.defaultDocumentName")
  client._ui.renameDialog(shown, (newName: string) => {
    if (name == null && newName === shown) return
    client.rename(client.state.metadata as Parameters<typeof client.rename>[0], newName)
  })
  // the dialog renders in a frame or two: then the field's hint, its name, the selection, and the title
  let frames = 0
  const tweakField = () => {
    const input = document.querySelector<HTMLInputElement>("[data-testid=cfm-dialog-rename-filename-input]")
    if (!input) {
      if (++frames < 30) requestAnimationFrame(tweakField)
      return
    }
    input.placeholder = "Document name"
    input.setAttribute("aria-label", "Document name")
    input.select()
    // titled "Rename document" (Mike, 12/28; the CFM's "Rename", which it gives no way to change), as the other
    // File-menu dialogs name what they act on
    const title = input.closest(".modal-dialog-wrapper")?.querySelector(".modal-dialog-title > span")
    if (title) title.textContent = "Rename document"
  }
  requestAnimationFrame(tweakField)
}

// File > Close (Mike, 12/28): the same steps as CODAP's (the CFM's closeFileDialog, then a blank document), with its
// "Are you sure?" confirm (confirmDiscardChanges). Close and New end the same way here, so they share the confirm.
export function closeDocument(cfm: CloudFileManager) {
  confirmDiscardChanges(cfm, "close", () => cfm.client.closeFile(() => {
    removeDevUrlParams()
    appState.setDocument({ type: "CODAP" })
  }))
}

// File > Revert to... (Mike, 12/28): our confirms, in the style of "Discard unsaved changes?", in place of the CFM's
// untitled "Are you sure you want to revert the document to its most recently opened/shared state?" with Yes/No.
// Same conditions and steps as the CFM's revertToLastOpenedDialog / revertToSharedDialog: each asks only when there
// is something to go back to (a version opened in this session; a document opened from a shared view), and always
// asks then, since a saved document can still differ from the version it was opened as.
// File > Share > "Update shared view" (Mike, 12/28): the CFM's own update and its own "Shared View Updated" alert (its
// wording, translated), with that alert marked so it gets the menu item's icon in its header (intro-dialog.scss,
// .dialog-share-update). The CFM gives alerts no class or icon of their own, so its alert is caught for the time of the
// update: called with a title it is the success message, marked once it's drawn; an error comes without a title and
// stays a plain alert. The menu item and its enabled rule (canEditShared) are the CFM's, untouched.
export function markShareUpdateAlert(cfm: CloudFileManager) {
  const client = cfm.client
  const shareUpdate = client.shareUpdate
  client.shareUpdate = function (this: typeof client) {
    const alert = client.alert
    client.alert = (...args: Parameters<typeof alert>) => {
      client.alert = alert
      const result = alert.apply(client, args)
      if (args[1]) markAlertHeader("dialog-share-update")
      return result
    }
    return shareUpdate.apply(client)
  }
}

// adds a class to the header of the CFM alert being drawn (it appears within a few frames)
function markAlertHeader(className: string, framesLeft = 20) {
  const header = document.querySelector("[data-testid=cfm-dialog-alert]")
    ?.closest(".modal-dialog-wrapper")?.querySelector(".modal-dialog-title")
  if (header) header.classList.add(className)
  else if (framesLeft > 0) requestAnimationFrame(() => markAlertHeader(className, framesLeft - 1))
}

// Revert's confirms match the unsaved-changes ones (Mike, 12/28): "Revert document" (each with its menu item's icon),
// the loss said outright, Yes and No (were "Revert to the opened version?" / "Revert to the shared view?", "Your
// changes since ... will be lost.", Revert and Cancel)
// When each Revert item can do something (Mike, 12/28: rules that make sense; the menu grays the item out otherwise,
// and the action checks the same thing):
// - Recently opened state: the document was opened from somewhere (a file, Drive, an example) AND has changed since
//   (unsaved changes). The CFM's rule asks only the first, so it offered a revert that changes nothing.
// - Shared view: the document is shared (the CFM's rule). Not tied to unsaved changes: a save after sharing clears
//   those, but the document can still differ from its shared view.
// - The Revert submenu: either one.
export function canRevertDocument(cfm: CloudFileManager, to: "opened" | "shared") {
  const { openedContent, metadata, dirty, shareProvider } = cfm.client.state
  return to === "opened"
    ? openedContent != null && metadata != null && !!dirty
    : shareProvider != null && !!cfm.client.isShared()
}

export function revertDocument(cfm: CloudFileManager, to: "opened" | "shared") {
  const client = cfm.client
  if (!canRevertDocument(cfm, to)) return
  if (to === "opened") {
    client.confirmDialog({
      title: "Revert document",
      message: "Are you sure you want to revert the document to when it was opened and lose your changes since then?",
      confirmKind: "revert-to-last-opened",
      callback: () => client.revertToLastOpened()
    })
  } else {
    client.confirmDialog({
      title: "Revert document",
      message: "Are you sure you want to revert the document to its shared view and lose your changes since it was " +
        "shared?",
      confirmKind: "revert-to-shared",
      callback: () => client.revertToShared()
    })
  }
}
