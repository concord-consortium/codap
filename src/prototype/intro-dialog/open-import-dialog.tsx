// PROTOTYPE (never merged): File > "Open/Import..." (Mike, 12/27, from content design). One dialog in place of
// CODAP's File > Open... dialog (tabs: Example Documents, Google Drive, Local File) and File > Import... dialog
// ("Import Data", tabs: Local File, URL). Their tabs, combined: Example Documents, Google Drive, Local File (in both;
// now one tab), URL. Each tab keeps what CODAP's tab has; the styling is the Welcome dialog's (its palette tabs,
// pointer and header, the shared header, buttons and text field). Built here rather than in the CFM, whose two
// dialogs can't be merged into one.
//
// What happens to a chosen file or web address is CODAP's own Import logic (hooks/use-import-helpers.ts), decided by
// type (option A, Mike 12/27): a CODAP document opens in place of the current one (asking first if there are unsaved
// changes); a data file (.csv and more), image, web page or plugin is added to the current document.
//
// Google Drive's sign-in and file browser live in the CFM, so that tab hands off to the CFM's Open dialog on its
// Google Drive tab. CODAP only shows the tab where Google Drive is set up; the prototype always shows it, and where
// it isn't set up (localhost) fakes the sign-in and the file picker (fake-google-drive.tsx, Mike 12/28).
import { clsx } from "clsx"
import { observer } from "mobx-react-lite"
import React, { useEffect, useMemo, useRef, useState } from "react"

import { useCfmContext } from "../../hooks/use-cfm-context"
import { getProviders } from "../../lib/cfm/use-cloud-file-manager"
import FileOpenIcon from "../../assets/cfm/file-open-icon.nosvgr.svg"
// the document outline CODAP's list shows before each name (the File menu's New icon)
import DocumentIcon from "../../assets/cfm/file-new-icon.nosvgr.svg"
// the tabs' icons (Mike, 12/27), all CODAP's own. Example Documents: the File menu's "Explore examples…" icon, a
// stand-in until Mike's own icon. Local File: a plain document (the File menu's New icon, also the examples list's).
// URL: the text tile's link button's chain link (was the toolbar's Web Page icon; Local File was the old "Import…").
// Google Drive: Mike's Google Drive icon (12/28; was Google's "G"), in its own colors, not teal.
import GoogleDriveTabIcon from "./google-drive-icon.nosvgr.svg"
// Google's "G", on the Sign in with Google button, the one icon besides Drive's that isn't teal: Google's brand rules
// keep its colors and size. The same file as the CFM's Sign in with Google button
// (cloud-file-manager/dist/img/google-g-logo.svg): Google's artwork, from
// developers.google.com/identity/branding-guidelines.
import GoogleGIcon from "./google-g-logo.nosvgr.svg"
import ExamplesTabIcon from "../../assets/cfm/file-explore-examples-icon.nosvgr.svg"
import UrlTabIcon from "../../assets/icons/inspector-panel/add-link-icon.svg"
import GuideIcon from "../../assets/icons/icon-guide.svg"
import { findWelcomeExample, openCfmDialogOnTab } from "./intro-dialog"
import {
  fakeGoogleAccount, FakeGooglePicker, FakeGoogleSignIn, IFakeDriveFile, IFakeGoogleUser
} from "./fake-google-drive"
import { IPaletteTab, PaletteTabsDialog } from "./palette-tabs-dialog"
import {
  confirmDiscardChanges, exampleDocumentName, introDialogMenuState, openExampleDocument, openImportDialogState
} from "./intro-dialog-menu"
import ChevronIcon from "../../assets/icons/arrow.svg"

type TabId = "examples" | "googleDrive" | "local" | "url"

// the palette header's description is draft copy for content design (12/27)
type ITab = IPaletteTab<TabId>

interface IExampleDocument {
  name: string
  url: string
}

interface IProps {
  onFileChosen: (file: File) => void
  onUrlChosen: (url: string) => void
}

// The Example Documents tab's list: the CFM's first provider, the read-only one (use-cloud-file-manager.ts), which
// is CODAP's example-documents/index.json, or a partner's documents. Its entries' locations are relative to it.
interface IReadOnlyProvider {
  displayName?: string
  src?: string
  json?: Array<{ name: string, location?: string, url?: string }>
}
function useExampleDocuments() {
  const provider = useMemo(() => getProviders()[0] as IReadOnlyProvider, [])
  const [documents, setDocuments] = useState<IExampleDocument[]>()
  useEffect(() => {
    let cancelled = false
    const toDocuments = (entries: IReadOnlyProvider["json"] = [], base = window.location.href) =>
      entries
        .filter(entry => entry.location ?? entry.url)
        .map(entry => ({
          // our names for some examples (intro-dialog-menu.ts kExampleNames), as the CFM's examples provider gets them
          name: exampleDocumentName(entry.location ?? entry.url, entry.name),
          url: new URL((entry.location ?? entry.url)!, base).href
        }))
    if (provider.json) {
      setDocuments(toDocuments(provider.json))
    } else if (provider.src) {
      const src = new URL(provider.src, window.location.href).href
      fetch(src)
        .then(response => response.json())
        .then(entries => { if (!cancelled) setDocuments(toDocuments(entries, src)) })
        .catch(() => { if (!cancelled) setDocuments([]) })
    }
    return () => { cancelled = true }
  }, [provider])
  return { label: provider.displayName ?? "Example Documents", documents }
}

export const OpenImportDialog = observer(function OpenImportDialog({ onFileChosen, onUrlChosen }: IProps) {
  const cfm = useCfmContext()
  const isOpen = openImportDialogState.isOpen
  const { label: examplesLabel, documents } = useExampleDocuments()
  const hasGoogleDrive = (cfm?.client.state.availableProviders ?? []).some(p => p.name === "googleDrive")
  const googleDriveLabel = (cfm?.client.state.availableProviders ?? [])
    .find(p => p.name === "googleDrive")?.displayName ?? "Google Drive"

  const tabs: ITab[] = [
    { id: "examples", title: examplesLabel, description: "Open an example CODAP document",
      icon: cls => <img className={cls} src={ExamplesTabIcon} alt=""/> },
    // always shown in the prototype (Mike, 12/27), so it can be reviewed on localhost too, where Google Drive isn't
    // set up (CODAP itself only adds this tab where it is)
    { id: "googleDrive", title: googleDriveLabel, description: "Open a CODAP document from Google Drive",
      icon: cls => <img className={cls} src={GoogleDriveTabIcon} alt=""/> },
    { id: "local", title: "Local File", description: "Open a CODAP document or add a data file",
      icon: cls => <img className={cls} src={DocumentIcon} alt=""/> },
    { id: "url", title: "URL", description: "Add a data file, web page, or plugin to this document",
      // svgo drops the viewBox, so a resized svgr icon gives it back
      icon: cls => <UrlTabIcon className={cls} viewBox="0 0 24 24" aria-hidden="true"/> }
  ]
  const [tabId, setTabId] = useState<TabId>("examples")
  const tab = tabs.find(t => t.id === tabId) ?? tabs[0]

  // the panels' choices live here since their buttons moved to the footer (Mike, 12/27): the chosen example and the
  // typed URL. Cleared on a tab change, as when each panel kept its own.
  const [selectedExampleUrl, setSelectedExampleUrl] = useState<string>()
  const [urlText, setUrlText] = useState("")
  // Local File's hidden file input: the drop box and the footer's Open both open the file picker
  const fileInputRef = useRef<HTMLInputElement>(null)
  const selectedExample = documents?.find(doc => doc.url === selectedExampleUrl)
  useEffect(() => {
    setSelectedExampleUrl(undefined)
    setUrlText("")
  }, [tabId, isOpen])

  // every time it opens: Example Documents, as CODAP's Open dialog
  useEffect(() => {
    if (isOpen) setTabId("examples")
  }, [isOpen])

  function close() {
    openImportDialogState.close()
  }

  // back to the Welcome, as File > "Explore examples…" reopens it
  function backToWelcome() {
    close()
    introDialogMenuState.requestOpen()
  }

  function openExample(doc: IExampleDocument) {
    if (!cfm) return
    close()
    // a document may have unsaved changes: ask first, as File > Open does
    // through the examples list, so it takes the list's name (intro-dialog-menu.ts)
    confirmDiscardChanges(cfm, "open", () => openExampleDocument(cfm, doc.url))
  }

  // Where Google Drive isn't set up (localhost), the sign-in and the file picker are faked (Mike, 12/28): signing in
  // goes on to the picker, as the CFM does, and the signed-in account (shared with Save) is kept until Sign out or a
  // reload. The files are made up, each an example document under its own name.
  const fakeUser = fakeGoogleAccount.user
  const [isFakeSignInOpen, setIsFakeSignInOpen] = useState(false)
  const [isFakePickerOpen, setIsFakePickerOpen] = useState(false)
  const fakeDriveFiles: IFakeDriveFile[] = (documents ?? []).map(doc => ({ name: doc.name, url: doc.url }))

  // hands off to the CFM's Open dialog on its Google Drive tab; where Google Drive isn't set up, fakes it
  function signInToGoogleDrive() {
    if (!hasGoogleDrive) {
      setIsFakeSignInOpen(true)
      return
    }
    close()
    openCfmDialogOnTab(cfm, googleDriveLabel)
  }

  function fakeSignedIn(user: IFakeGoogleUser) {
    fakeGoogleAccount.signIn(user)
    setIsFakeSignInOpen(false)
    setIsFakePickerOpen(true)
  }

  function fakePicked(file: IFakeDriveFile) {
    setIsFakePickerOpen(false)
    openExample(file)
  }

  function chooseFile(file: File) {
    close()
    onFileChosen(file)
  }

  function chooseUrl(url: string) {
    const address = url.trim()
    if (!address) return
    close()
    onUrlChosen(address)
  }

  // Back (from the Welcome only) on the left; Cancel and the tab's action on the right (Mike, 12/27). Cancel is the
  // exception to the dialogs' no-Cancel rule: this one asks you to commit to something, as CODAP's own Open and
  // Import dialogs, which have Cancel too.
  const footer = (
    <>
      {openImportDialogState.fromWelcome &&
        <button type="button" className="intro-dialog-action back" onClick={backToWelcome}
          data-testid="open-import-back"
        >
          <ChevronIcon className="intro-dialog-back-chevron" aria-hidden="true" focusable="false"/>
          Back
        </button>
      }
      {/* Cancel and the action, as wide as each other (Mike, 12/28) */}
      <div className="intro-dialog-button-group">
        <button type="button" className="intro-dialog-action" onClick={close} data-testid="open-import-cancel">
          Cancel
        </button>
        {tab.id === "examples" &&
          <button type="button" className="intro-dialog-action primary" disabled={!selectedExample}
            onClick={() => selectedExample && openExample(selectedExample)} data-testid="open-import-open"
          >
            Open
          </button>
        }
        {tab.id === "url" &&
          <button type="submit" form="open-import-url-form" className="intro-dialog-action primary"
            disabled={!urlText.trim()} data-testid="open-import-url-submit"
          >
            Import
          </button>
        }
        {/* Google Drive: no action here yet (Mike, 12/27: undecided); its Sign in button is in the palette */}
        {tab.id === "local" &&
          <button type="button" className="intro-dialog-action primary"
            onClick={() => fileInputRef.current?.click()}
            data-testid="open-import-local-open"
          >
            Open
          </button>
        }
      </div>
    </>
  )

  const fakeGoogleDialogs = (
    <>
      <FakeGoogleSignIn isOpen={isOpen && isFakeSignInOpen} onClose={() => setIsFakeSignInOpen(false)}
        onSignedIn={fakeSignedIn}/>
      <FakeGooglePicker isOpen={isOpen && isFakePickerOpen} files={fakeDriveFiles}
        note="each opens an example document"
        onClose={() => setIsFakePickerOpen(false)} onPicked={fakePicked}/>
    </>
  )

  return (
    <PaletteTabsDialog isOpen={isOpen} onClose={close} headerIcon={FileOpenIcon}
      // "Import" capped as the menu item (Mike, 12/27); the Welcome's button has this name too (12/28)
      title="Open/Import a document"
      className="" testId="open-import-dialog" idPrefix="open-import"
      sectionLabel="Open or import" tablistLabel="Where the file is"
      tabs={tabs} tabId={tab.id} onTabChange={setTabId} footer={footer}
      extra={fakeGoogleDialogs}
    >
      {tab.id === "examples" &&
        <ExamplesPanel documents={documents} onOpen={openExample}
          selectedUrl={selectedExampleUrl} onSelect={setSelectedExampleUrl}/>}
      {tab.id === "googleDrive" &&
        <GoogleDrivePanel label={googleDriveLabel} onSignIn={signInToGoogleDrive}
          user={hasGoogleDrive ? undefined : fakeUser} onOpenDrive={() => setIsFakePickerOpen(true)}
          onSignOut={() => fakeGoogleAccount.signOut()}/>}
      {tab.id === "local" && <LocalFilePanel fileInputRef={fileInputRef} onFileChosen={chooseFile}/>}
      {tab.id === "url" && <UrlPanel url={urlText} onUrlChange={setUrlText} onUrlChosen={chooseUrl}/>}
    </PaletteTabsDialog>
  )
})

// Example Documents: the documents list (a document icon and its name); CODAP's "Filter results..." field above it is
// left out (Mike, 12/27). Its Open button, disabled until one is chosen, is in the dialog's footer. Double-click or
// Enter opens one, as in CODAP.
interface IExamplesPanelProps {
  documents?: IExampleDocument[]
  onOpen: (doc: IExampleDocument) => void
  selectedUrl?: string
  onSelect: (url: string) => void
}
function ExamplesPanel({ documents, onOpen, selectedUrl, onSelect: setSelectedUrl }: IExamplesPanelProps) {
  const optionRefs = useRef<Array<HTMLDivElement | null>>([])
  const shown = documents ?? []
  const selectedIndex = shown.findIndex(doc => doc.url === selectedUrl)

  function handleKeyDown(e: React.KeyboardEvent, index: number) {
    let next: number | undefined
    switch (e.key) {
      case "ArrowDown": next = Math.min(index + 1, shown.length - 1); break
      case "ArrowUp": next = Math.max(index - 1, 0); break
      case "Home": next = 0; break
      case "End": next = shown.length - 1; break
      case "Enter":
      case " ":
        e.preventDefault()
        onOpen(shown[index])
        return
    }
    if (next != null) {
      e.preventDefault()
      setSelectedUrl(shown[next].url)
      optionRefs.current[next]?.focus()
    }
  }

  return (
    <>
      <div className="open-import-list-frame">
        <div className="open-import-list" role="listbox" aria-label="Example documents">
          {documents == null && <p className="open-import-list-note">Loading…</p>}
          {documents != null && shown.length === 0 && <p className="open-import-list-note">No documents</p>}
          {shown.map((doc, i) => {
            const isSelected = doc.url === selectedUrl
            // one stop in the tab order: the selected document, or the first
            const isTabStop = selectedIndex >= 0 ? i === selectedIndex : i === 0
            // a document that's also a Welcome card takes the card's title (Mike, 12/27)
            const welcome = findWelcomeExample(doc.url)
            return (
              <div key={doc.url} ref={el => { optionRefs.current[i] = el }} role="option"
                aria-selected={isSelected} tabIndex={isTabStop ? 0 : -1}
                className={clsx("open-import-option", { selected: isSelected })}
                onClick={() => setSelectedUrl(doc.url)} onDoubleClick={() => onOpen(doc)}
                onKeyDown={e => handleKeyDown(e, i)} data-testid="open-import-example"
              >
                {/* the two tutorials: the Welcome's Getting Started icon, the open book; the rest: a plain document
                    (Mike, 12/27; each had its Welcome tab's icon, briefly) */}
                {welcome?.isTutorial
                  ? <GuideIcon className="open-import-option-icon" aria-hidden="true" focusable="false"/>
                  : <img className="open-import-option-icon" src={DocumentIcon} alt=""/>}
                {welcome?.title ?? doc.name}
              </div>
            )
          })}
        </div>
      </div>
    </>
  )
}

// Signed out: Sign in with Google. Signed in (the fake only; Mike, 12/28): who you are, Open Google Drive (the CFM's
// "Reopen Drive") to bring the file picker back, and Sign out.
interface IGoogleDrivePanelProps {
  label: string
  onSignIn: () => void
  user?: IFakeGoogleUser
  onOpenDrive: () => void
  onSignOut: () => void
}
function GoogleDrivePanel({ label, onSignIn, user, onOpenDrive, onSignOut }: IGoogleDrivePanelProps) {
  if (user) {
    return (
      <div className="open-import-drive">
        <p>Signed in as <strong>{user.name}</strong> ({user.email})</p>
        <div className="open-import-drive-buttons">
          <button type="button" className="intro-dialog-action" onClick={onOpenDrive}
            data-testid="open-import-google-open"
          >
            <img className="intro-dialog-action-icon" src={GoogleDriveTabIcon} alt=""/>
            Open {label}
          </button>
          <button type="button" className="intro-dialog-action" onClick={onSignOut}
            data-testid="open-import-google-sign-out"
          >
            Sign out
          </button>
        </div>
      </div>
    )
  }
  return (
    <div className="open-import-drive">
      {/* no period (Mike, 12/28) */}
      <p>Sign in to choose a CODAP document from your {label}</p>
      <button type="button" className="intro-dialog-action" onClick={onSignIn} data-testid="open-import-google">
        <img className="intro-dialog-action-icon open-import-google-g" src={GoogleGIcon} alt=""/>
        Sign in with Google
      </button>
    </div>
  )
}

// a drop zone that is also a button: CODAP's dashed "Drop file here or click here to select a file." box
interface IDropZoneProps {
  className?: string
  onClick?: () => void
  onDropped: (e: React.DragEvent) => void
  children: React.ReactNode
  testId: string
}
function DropZone({ className, onClick, onDropped, children, testId }: IDropZoneProps) {
  const [isOver, setIsOver] = useState(false)
  const handlers = {
    onDragOver: (e: React.DragEvent) => { e.preventDefault(); e.stopPropagation(); setIsOver(true) },
    onDragLeave: () => setIsOver(false),
    onDrop: (e: React.DragEvent) => { e.preventDefault(); e.stopPropagation(); setIsOver(false); onDropped(e) }
  }
  const classes = clsx("open-import-drop", className, { over: isOver })
  return onClick
    ? <button type="button" className={classes} onClick={onClick} data-testid={testId} {...handlers}>
        {children}
      </button>
    : <div className={classes} data-testid={testId} {...handlers}>
        {children}
      </div>
}

interface ILocalFilePanelProps {
  fileInputRef: React.RefObject<HTMLInputElement>
  onFileChosen: (file: File) => void
}
function LocalFilePanel({ fileInputRef, onFileChosen }: ILocalFilePanelProps) {
  return (
    <>
      <DropZone onClick={() => fileInputRef.current?.click()} testId="open-import-local-drop"
        onDropped={e => {
          const file = e.dataTransfer.files?.[0]
          if (file) onFileChosen(file)
        }}
      >
        Drop a file here or click here to select a file
      </DropZone>
      <input ref={fileInputRef} type="file" className="intro-dialog-file-input" tabIndex={-1} aria-hidden="true"
        data-testid="open-import-file-input"
        onChange={e => {
          const file = e.target.files?.[0]
          e.target.value = ""
          if (file) onFileChosen(file)
        }}
      />
    </>
  )
}

// URL: the URL field and, under it, CODAP's drop box. Import, in the dialog's footer, submits this
// form (its form attribute), so Enter in the field still imports.
interface IUrlPanelProps {
  url: string
  onUrlChange: (url: string) => void
  onUrlChosen: (url: string) => void
}
function UrlPanel({ url, onUrlChange: setUrl, onUrlChosen }: IUrlPanelProps) {
  return (
    <form id="open-import-url-form" className="open-import-url"
      onSubmit={e => { e.preventDefault(); onUrlChosen(url) }}
    >
      {/* the field first, with an address's start as its hint, then the drop box (Mike, 12/27). CODAP has the box
          first, "Drop URL here or enter URL below" (turned round to match), and the placeholder "URL". The field's
          name stays its aria-label. */}
      <input className="open-import-input" type="text" inputMode="url" autoComplete="url" spellCheck={false}
        placeholder="https://…" aria-label="URL" value={url} onChange={e => setUrl(e.target.value)}
        data-testid="open-import-url-input"
      />
      <DropZone className="url" testId="open-import-url-drop"
        onDropped={e => {
          const uriList = e.dataTransfer.getData("text/uri-list").split("\n")
          const dropped = uriList.find(line => line && !line.startsWith("#")) ?? e.dataTransfer.getData("text/plain")
          if (dropped) onUrlChosen(dropped)
        }}
      >
        Enter a URL above or drop one here
      </DropZone>
    </form>
  )
}
