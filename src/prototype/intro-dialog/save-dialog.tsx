// PROTOTYPE (never merged): File > "Save..." (Mike, 12/28). One dialog in place of the CFM's "Save As ..."
// dialog (tabs: Google Drive where it's set up, then Local File), in Open/Import's layout (palette-tabs-dialog.tsx).
// Each tab does what CODAP's does:
// - Local File downloads the document as a .codap file under the name in the field, then marks it saved under that
//   name: the same steps as the CFM's Local File tab (local-file-tab-save-view.js), minus its iOS Safari workaround.
// - Google Drive: where it's set up (the published prototype), hands off to the CFM's Save dialog on its Google Drive
//   tab, which signs in and shows Google's pickers. Where it isn't (localhost), the sign-in and pickers are faked
//   (fake-google-drive.tsx, shared with Open/Import) and saving only says what would happen. CODAP's Google Drive tab
//   has the name field, "Quick Save To My Drive", "Save In Selected Folder" and "Save Over Existing File". Here
//   (Mike, 12/28): choose where, then one Save. The palette shows "Save in: My Drive" with "Change folder…" (the
//   folder picker, which only changes the folder), and the footer's Save saves there. It opens on the folder last
//   saved to. "Save over a file" is left
//   out (rare; Drive keeps both files when names match).
// Opens on Google Drive, CODAP's first tab where it's set up.
import { observer } from "mobx-react-lite"
import { useEffect, useState } from "react"
import {
  CloudMetadata, cloudContentFactory
} from "@concord-consortium/cloud-file-manager/dist/esm/providers/provider-interface"

import { useCfmContext } from "../../hooks/use-cfm-context"
import { t } from "../../utilities/translation/translate"
import FileSaveIcon from "../../assets/cfm/file-save-icon.nosvgr.svg"
import DocumentIcon from "../../assets/cfm/file-new-icon.nosvgr.svg"
import GoogleDriveTabIcon from "./google-drive-icon.nosvgr.svg"
import GoogleGIcon from "./google-g-logo.nosvgr.svg"
import {
  fakeGoogleAccount, FakeGooglePicker, FakeGoogleSignIn, IFakeDriveFile, kFakeDriveFolders
} from "./fake-google-drive"
import { openCfmDialogOnTab } from "./intro-dialog"
import { saveDialogState } from "./intro-dialog-menu"
import { IPaletteTab, PaletteTabsDialog } from "./palette-tabs-dialog"

type TabId = "googleDrive" | "local"

type CfmClient = NonNullable<ReturnType<typeof useCfmContext>>["client"]

// File > Save's Local File: download the document, then mark it saved under the new name (the CFM's own steps)
function downloadDocument(client: CfmClient, name: string, includeShareInfo: boolean) {
  client._event("getContent", { shared: client._sharedMetadata() }, (received: any) => {
    const content = cloudContentFactory.createEnvelopedCloudContent(received)
    client.state.currentContent?.copyMetadataTo(content)
    const { extension = "json", localFileMimeType, mimeType } = client.appOptions
    const filename = CloudMetadata.withExtension(name.trim(), extension)
    const link = document.createElement("a")
    link.href = client.getDownloadUrl(content, includeShareInfo, localFileMimeType ?? mimeType ?? "text/plain")
    link.download = filename
    document.body.appendChild(link)
    link.click()
    link.remove()
    const metadata = new CloudMetadata({
      name: filename.split(".")[0], type: CloudMetadata.File, provider: client.providers.localFile
    })
    client._dialogSave(null, metadata, () => undefined)
  })
}

export const SaveDialog = observer(function SaveDialog() {
  const cfm = useCfmContext()
  const isOpen = saveDialogState.isOpen
  const client = cfm?.client
  const hasGoogleDrive = (client?.state.availableProviders ?? []).some(p => p.name === "googleDrive")
  const googleDriveLabel = (client?.state.availableProviders ?? [])
    .find(p => p.name === "googleDrive")?.displayName ?? "Google Drive"

  const tabs: IPaletteTab<TabId>[] = [
    // always shown in the prototype, as in Open/Import (CODAP only shows it where Google Drive is set up)
    { id: "googleDrive", title: googleDriveLabel, description: "Save this document to Google Drive",
      icon: cls => <img className={cls} src={GoogleDriveTabIcon} alt=""/> },
    { id: "local", title: "Local File", description: "Download this document to your computer",
      icon: cls => <img className={cls} src={DocumentIcon} alt=""/> }
  ]
  const [tabId, setTabId] = useState<TabId>("googleDrive")
  // the name, shared by both tabs: the document's, or "Untitled Document" (as CODAP's Save fields)
  const [name, setName] = useState("")
  const [includeShareInfo, setIncludeShareInfo] = useState(false)
  const isShared = !!client?.isShared()
  useEffect(() => {
    if (!isOpen) return
    setTabId("googleDrive")
    setName(client?.state.metadata?.name ?? t("DG.Document.defaultDocumentName"))
    setIncludeShareInfo(false)
  }, [isOpen, client])
  const canSave = name.trim().length > 0

  function close() {
    saveDialogState.close()
  }

  function download() {
    if (!client || !canSave) return
    close()
    downloadDocument(client, name, includeShareInfo)
  }

  // Google Drive where it isn't set up: the shared fake sign-in, and the folder picker for "Change folder…"
  const fakeUser = hasGoogleDrive ? undefined : fakeGoogleAccount.user
  const [isFakeSignInOpen, setIsFakeSignInOpen] = useState(false)
  const [isFolderPickerOpen, setIsFolderPickerOpen] = useState(false)
  // opens on the folder last saved to (Mike, 12/28; My Drive until the first save, and after signing out).
  // "Change folder…" only changes it for this save: it's remembered once Save is clicked.
  const kMyDrive = "My Drive"
  const [folder, setFolder] = useState(kMyDrive)
  useEffect(() => {
    if (isOpen) setFolder(fakeGoogleAccount.lastSaveFolder ?? kMyDrive)
  }, [isOpen])

  function signInToGoogleDrive() {
    if (!hasGoogleDrive) {
      setIsFakeSignInOpen(true)
      return
    }
    close()
    openCfmDialogOnTab(cfm, googleDriveLabel, true)
  }

  // the fake can't save: it renames the document, as a save would, and says where it would have gone
  function fakeSaveToDrive() {
    if (!client || !canSave) return
    close()
    const where = folder === kMyDrive
      ? `to ${kMyDrive} in your ${googleDriveLabel}`
      : `in the folder “${folder}” in your ${googleDriveLabel}`
    fakeGoogleAccount.savedTo(folder)
    const newName = name.trim()
    if (newName !== client.state.metadata?.name) {
      client.rename(client.state.metadata as Parameters<typeof client.rename>[0], newName)
    }
    client.alert(`PROTOTYPE: “${newName}” would be saved ${where}. Saving to Google Drive works on the published ` +
      "prototype.", googleDriveLabel)
  }

  // picking a folder only changes where Save will save
  function folderPicked(item: IFakeDriveFile) {
    setFolder(item.name)
    setIsFolderPickerOpen(false)
  }

  const footer = (
    <div className="intro-dialog-button-group">
      <button type="button" className="intro-dialog-action" onClick={close} data-testid="save-cancel">
        Cancel
      </button>
      {tabId === "local" &&
        <button type="submit" form="save-local-form" className="intro-dialog-action primary" disabled={!canSave}
          data-testid="save-download"
        >
          Download
        </button>
      }
      {/* signed in (the fake only): saves to the folder the palette shows */}
      {tabId === "googleDrive" && fakeUser &&
        <button type="submit" form="save-drive-form" className="intro-dialog-action primary" disabled={!canSave}
          data-testid="save-drive-save"
        >
          Save
        </button>
      }
    </div>
  )

  const nameField = (
    <input className="open-import-input" type="text" spellCheck={false} placeholder="Document name"
      aria-label="Document name" value={name} onChange={e => setName(e.target.value)} data-testid="save-name"
    />
  )

  const fakeGoogleDialogs = (
    <>
      <FakeGoogleSignIn isOpen={isOpen && isFakeSignInOpen} onClose={() => setIsFakeSignInOpen(false)}
        onSignedIn={user => { fakeGoogleAccount.signIn(user); setIsFakeSignInOpen(false) }}/>
      <FakeGooglePicker isOpen={isOpen && isFolderPickerOpen} mode="folder" files={kFakeDriveFolders}
        note="choosing one sets where Save saves" onClose={() => setIsFolderPickerOpen(false)}
        onPicked={folderPicked}/>
    </>
  )

  return (
    <PaletteTabsDialog isOpen={isOpen} onClose={close} headerIcon={FileSaveIcon} title="Save this document"
      className="save-dialog" testId="save-dialog" idPrefix="save" sectionLabel="Save" tablistLabel="Where to save"
      tabs={tabs} tabId={tabId} onTabChange={setTabId} footer={footer} extra={fakeGoogleDialogs}
    >
      {tabId === "local" &&
        <form id="save-local-form" className="save-form" onSubmit={e => { e.preventDefault(); download() }}>
          {nameField}
          {/* only for a shared document, as CODAP's */}
          {isShared &&
            <label className="save-share-info">
              <input type="checkbox" checked={includeShareInfo} onChange={() => setIncludeShareInfo(v => !v)}
                data-testid="save-include-share"
              />
              Include sharing information in downloaded file
            </label>
          }
        </form>
      }
      {tabId === "googleDrive" && !fakeUser &&
        <div className="open-import-drive">
          <p>Sign in to save this document to your {googleDriveLabel}</p>
          <button type="button" className="intro-dialog-action" onClick={signInToGoogleDrive}
            data-testid="save-google"
          >
            <img className="intro-dialog-action-icon open-import-google-g" src={GoogleGIcon} alt=""/>
            Sign in with Google
          </button>
        </div>
      }
      {tabId === "googleDrive" && fakeUser &&
        <form id="save-drive-form" className="save-form"
          onSubmit={e => { e.preventDefault(); fakeSaveToDrive() }}
        >
          {nameField}
          <p className="save-drive-row">
            <span>Save in: <strong data-testid="save-drive-location">{folder}</strong></span>
            <button type="button" className="intro-dialog-action" onClick={() => setIsFolderPickerOpen(true)}
              data-testid="save-drive-folder"
            >
              Change folder…
            </button>
          </p>
          <p className="save-drive-row">
            <span>Signed in as <strong>{fakeUser.name}</strong> ({fakeUser.email})</span>
            <button type="button" className="intro-dialog-action"
              onClick={() => { fakeGoogleAccount.signOut(); setFolder(kMyDrive) }}
              data-testid="save-google-sign-out"
            >
              Sign out
            </button>
          </p>
        </form>
      }
    </PaletteTabsDialog>
  )
})
