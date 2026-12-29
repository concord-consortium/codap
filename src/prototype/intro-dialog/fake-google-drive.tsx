// PROTOTYPE (never merged): stand-ins for Google's sign-in window and Google's file picker, so the Open/Import
// dialog's Google Drive tab can be tried where Google Drive isn't set up (localhost) (Mike, 12/28). Where it is set
// up (the published prototype), the real ones run instead: open-import-dialog.tsx only opens these when the CFM has
// no googleDrive provider.
//
// What they stand in for, in order (cloud-file-manager's google-drive-provider.js):
// 1. Sign in with Google opens Google's own window, where you choose an account and allow access.
// 2. Once signed in, the CFM opens Google's file picker straight away: titled "Select a File", in list view, with the
//    views My Drive, Shared With Me, Shared Drives and Starred (only My Drive is faked here).
// 3. Picking a CODAP document opens it.
// Save (save-dialog.tsx) uses them too: the picker also stands in for Google's folder picker ("Select a Folder").
// Both are drawn in the dialogs' own style, not Google's, and say they are stand-ins.
import { Modal, ModalBody, ModalContent, ModalFooter, ModalOverlay } from "@chakra-ui/react"
import { clsx } from "clsx"
import { action, makeObservable, observable } from "mobx"
import React, { useEffect, useRef, useState } from "react"

import DocumentIcon from "../../assets/cfm/file-new-icon.nosvgr.svg"
import CloseModalIcon from "./close-modal-icon.svg"
import GoogleDriveIcon from "./google-drive-icon.nosvgr.svg"
import GoogleGIcon from "./google-g-logo.nosvgr.svg"
import FolderIcon from "./folder-icon.nosvgr.svg"

export interface IFakeGoogleUser {
  name: string
  email: string
}
// made up; example.com is reserved for examples
export const kFakeGoogleUser: IFakeGoogleUser = { name: "Alex Rivera", email: "alex.rivera@example.com" }

export interface IFakeDriveFile {
  name: string
  url: string
}

// the signed-in account, one for all the dialogs (Open/Import and Save), until Sign out or a reload. It also
// remembers the folder this account last saved to (Mike, 12/28), so Save offers it next time; Sign out forgets it.
class FakeGoogleAccount {
  user: IFakeGoogleUser | undefined = undefined
  lastSaveFolder: string | undefined = undefined

  constructor() {
    makeObservable(this, {
      user: observable.ref, lastSaveFolder: observable, signIn: action, signOut: action, savedTo: action
    })
  }

  signIn(user: IFakeGoogleUser) {
    this.user = user
  }

  signOut() {
    this.user = undefined
    this.lastSaveFolder = undefined
  }

  savedTo(folder: string) {
    this.lastSaveFolder = folder
  }
}
export const fakeGoogleAccount = new FakeGoogleAccount()

// made-up folders for the folder picker
export const kFakeDriveFolders: IFakeDriveFile[] =
  ["Class projects", "Data", "Science fair"].map(name => ({ name, url: `folder:${name}` }))

interface IFakeHeaderProps {
  icon: string
  title: string
  onClose: () => void
  testId: string
}
function FakeHeader({ icon, title, onClose, testId }: IFakeHeaderProps) {
  return (
    <div className="chakra-modal__header codap-modal-header-v3 intro-dialog-header">
      <img className="intro-dialog-header-icon" src={icon} alt=""/>
      <h2 className="codap-header-title-v3 with-icon open-import-fake-title">{title}</h2>
      <button type="button" className="intro-dialog-close" aria-label="Close" onClick={onClose}
        data-testid={`${testId}-close`}
      >
        <CloseModalIcon aria-hidden="true" focusable="false"/>
      </button>
    </div>
  )
}

interface IFakeSignInProps {
  isOpen: boolean
  onClose: () => void
  onSignedIn: (user: IFakeGoogleUser) => void
}
export function FakeGoogleSignIn({ isOpen, onClose, onSignedIn }: IFakeSignInProps) {
  const accountRef = useRef<HTMLButtonElement>(null)
  return (
    <Modal isOpen={isOpen} onClose={onClose} isCentered closeOnOverlayClick={false} size="xs"
      initialFocusRef={accountRef}
    >
      <ModalOverlay/>
      <ModalContent className="intro-dialog open-import-fake" data-testid="fake-google-sign-in"
        w="440px" maxW="440px" aria-label="Sign in with Google"
      >
        <FakeHeader icon={GoogleGIcon} title="Sign in with Google" onClose={onClose} testId="fake-google-sign-in"/>
        <ModalBody className="intro-dialog-body open-import-fake-body centered" p={0}>
          <p className="open-import-fake-note">
            PROTOTYPE: stands in for Google’s sign-in window, which opens on the published prototype.
          </p>
          <p>Choose an account</p>
          <button ref={accountRef} type="button" className="intro-dialog-action open-import-fake-account"
            onClick={() => onSignedIn(kFakeGoogleUser)} data-testid="fake-google-account"
          >
            <span className="open-import-fake-account-name">{kFakeGoogleUser.name}</span>
            <span className="open-import-fake-account-email">{kFakeGoogleUser.email}</span>
          </button>
        </ModalBody>
        <ModalFooter className="intro-dialog-footer open-import-footer">
          <button type="button" className="intro-dialog-action" onClick={onClose} data-testid="fake-google-cancel">
            Cancel
          </button>
        </ModalFooter>
      </ModalContent>
    </Modal>
  )
}

interface IFakePickerProps {
  isOpen: boolean
  // "file": Google's file picker (Open, and Save's "save over a file"); "folder": its folder picker (Save)
  mode?: "file" | "folder"
  // what a picked file does, for the note (Open: "opens an example document")
  note?: string
  files: IFakeDriveFile[]
  onClose: () => void
  onPicked: (file: IFakeDriveFile) => void
}
export function FakeGooglePicker({ isOpen, mode = "file", note, files, onClose, onPicked }: IFakePickerProps) {
  // the picker's titles in CODAP (~GOOGLE_DRIVE.SELECT_A_FILE and SELECT_A_FOLDER)
  const title = mode === "folder" ? "Select a Folder" : "Select a File"
  const itemIcon = mode === "folder" ? FolderIcon : DocumentIcon
  const [selectedUrl, setSelectedUrl] = useState<string>()
  const optionRefs = useRef<Array<HTMLDivElement | null>>([])
  const listRef = useRef<HTMLDivElement>(null)
  const selected = files.find(f => f.url === selectedUrl)
  const selectedIndex = files.findIndex(f => f.url === selectedUrl)
  useEffect(() => {
    if (isOpen) setSelectedUrl(undefined)
  }, [isOpen])

  function handleKeyDown(e: React.KeyboardEvent, index: number) {
    let next: number | undefined
    switch (e.key) {
      case "ArrowDown": next = Math.min(index + 1, files.length - 1); break
      case "ArrowUp": next = Math.max(index - 1, 0); break
      case "Home": next = 0; break
      case "End": next = files.length - 1; break
      case "Enter":
      case " ":
        e.preventDefault()
        onPicked(files[index])
        return
    }
    if (next != null) {
      e.preventDefault()
      setSelectedUrl(files[next].url)
      optionRefs.current[next]?.focus()
    }
  }

  return (
    <Modal isOpen={isOpen} onClose={onClose} isCentered closeOnOverlayClick={false} size="xs"
      initialFocusRef={listRef}
    >
      <ModalOverlay/>
      <ModalContent className="intro-dialog open-import-fake" data-testid="fake-google-picker"
        w="560px" maxW="560px" h="520px" aria-label={title}
      >
        <FakeHeader icon={GoogleDriveIcon} title={title} onClose={onClose} testId="fake-google-picker"/>
        <ModalBody className="intro-dialog-body open-import-fake-body" p={0}>
          <p className="open-import-fake-note">
            PROTOTYPE: stands in for Google’s {mode} picker. These {mode}s are made up{note ? `; ${note}` : ""}.
          </p>
          <p className="open-import-fake-view">My Drive</p>
          <div className="open-import-list-frame">
            <div className="open-import-list" role="listbox" aria-label="My Drive">
              {files.map((file, i) => {
                const isSelected = file.url === selectedUrl
                const isTabStop = selectedIndex >= 0 ? i === selectedIndex : i === 0
                return (
                  <div key={file.url} role="option" aria-selected={isSelected} tabIndex={isTabStop ? 0 : -1}
                    ref={el => {
                      optionRefs.current[i] = el
                      if (isTabStop) (listRef as React.MutableRefObject<HTMLDivElement | null>).current = el
                    }}
                    className={clsx("open-import-option", { selected: isSelected })}
                    onClick={() => setSelectedUrl(file.url)} onDoubleClick={() => onPicked(file)}
                    onKeyDown={e => handleKeyDown(e, i)} data-testid="fake-google-file"
                  >
                    <img className="open-import-option-icon" src={itemIcon} alt=""/>
                    {file.name}
                  </div>
                )
              })}
            </div>
          </div>
        </ModalBody>
        <ModalFooter className="intro-dialog-footer open-import-footer">
          <div className="intro-dialog-button-group">
            <button type="button" className="intro-dialog-action" onClick={onClose}
              data-testid="fake-google-picker-cancel"
            >
              Cancel
            </button>
            <button type="button" className="intro-dialog-action primary" disabled={!selected}
              onClick={() => selected && onPicked(selected)} data-testid="fake-google-picker-select"
            >
              Select
            </button>
          </div>
        </ModalFooter>
      </ModalContent>
    </Modal>
  )
}
