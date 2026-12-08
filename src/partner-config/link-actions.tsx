import React, { useRef, useState } from "react"
import { PartnerConfigId } from "../models/partner-settings/partner-environment"
import { getCopyLinkUrl, getOpenUrl, getPageEnvironment, isValidVersionTag } from "./partner-config-environment"
import { isPartnerSettingName, kPartnerSettings } from "../models/partner-settings/partner-settings-registry"
import { getPinnedVersionWarnings, PinnedVersionWarning } from "./partner-config-manifest"
import { kSavedConfigVersion } from "./partner-config-service"

const settingLabel = (name: string) =>
  isPartnerSettingName(name) ? `"${kPartnerSettings[name].description}"` : "one of this config's settings"

type PageLocation = Pick<Location, "href" | "hostname" | "pathname">

const kSaveNoteId = "partner-config-save-note"

function describe(warning: PinnedVersionWarning) {
  switch (warning.kind) {
    case "unsupported":
      return "Couldn't check this CODAP version's partner config support; it may predate partner configs."
    case "configVersion": return `This CODAP version doesn't accept config version ${warning.version}.`
    case "missingSetting": return `This CODAP version doesn't support ${settingLabel(warning.name)}, so it's ignored.`
    case "otherType":
      return `This CODAP version reads ${settingLabel(warning.name)} differently, so it's ignored.`
    case "droppedValue":
      return `This CODAP version can't use the value of ${settingLabel(warning.name)}, so it's ignored.`
  }
}

interface IOpenLinkProps {
  href: string
  dirty: boolean
  testId: string
  children: React.ReactNode
}

function OpenLink({ href, dirty, testId, children }: IOpenLinkProps) {
  return dirty
    // no href, so neither a click nor opening it in a new tab can open the saved config over the changes
    ? <a className="button disabled" role="link" aria-disabled="true" tabIndex={0}
        aria-describedby={kSaveNoteId} data-testid={testId}>
        {children}
      </a>
    : <a className="button" href={href} target="_blank" rel="noopener noreferrer" data-testid={testId}>
        {children}
      </a>
}

interface IProps {
  location: PageLocation
  id: PartnerConfigId
  // the saved config's settings; without them (a config the page can't read) no version can be checked, and the mock
  // partner LMS page, which would show nothing of the config, isn't offered
  settings?: Record<string, unknown>
  dirty: boolean
  // controls placed after Copy link, ahead of the notes line
  after?: React.ReactNode
}

export function LinkActions({ location, id, settings, dirty, after }: IProps) {
  const [tag, setTag] = useState("")
  const [status, setStatus] = useState("")
  // a pinned-version warning holds for the tag and the saved settings it was checked against
  const [warnings, setWarnings] = useState<{ checked: string, list: string[] }>()
  const pinnable = getPageEnvironment(location) === "production" && settings !== undefined
  const pinnedTag = pinnable ? tag.trim() : ""
  const link = getCopyLinkUrl(location, id, pinnedTag)
  const checkKey = `${pinnedTag} ${JSON.stringify(settings)}`
  const copyLinkButton = useRef<HTMLButtonElement>(null)
  const latestCheckKey = useRef(checkKey)
  latestCheckKey.current = checkKey
  const shownWarnings = !dirty && warnings?.checked === checkKey ? warnings.list : undefined

  const copy = async (url: string) => {
    setWarnings(undefined)
    try {
      await navigator.clipboard.writeText(url)
      setStatus(`Link copied: ${url}`)
    }
    catch {
      setStatus(`Couldn't copy. The link is ${url}`)
    }
  }

  const handleCopy = async () => {
    if (!link) return
    if (pinnable && pinnedTag) {
      const checked = checkKey
      setStatus("Checking that version…")
      const found = await getPinnedVersionWarnings(pinnedTag, kSavedConfigVersion, settings)
      if (latestCheckKey.current !== checked) {
        setStatus("")
        return
      }
      if (found.length) {
        setStatus("")
        setWarnings({ checked, list: found.map(describe) })
        return
      }
    }
    await copy(link)
  }

  return (
    <>
      <OpenLink href={getOpenUrl(location, id, "codap")} dirty={dirty} testId="partner-config-open">
        Open in CODAP
      </OpenLink>
      {settings !== undefined &&
        <OpenLink href={getOpenUrl(location, id, "partner-lms-demo")} dirty={dirty}
          testId="partner-config-open-lms-demo">
          Open in mock LMS page
        </OpenLink>}
      {pinnable &&
        <label className="version-field">CODAP version
          <input type="text" value={tag} placeholder="latest" data-testid="partner-config-version"
            aria-describedby={pinnedTag && !isValidVersionTag(pinnedTag) ? "partner-config-version-flag" : undefined}
            onKeyDown={e => { if (e.key === "Enter") e.preventDefault() }}
            onChange={e => setTag(e.target.value)} />
        </label>}
      <button ref={copyLinkButton} type="button" disabled={dirty || !link} data-testid="partner-config-copy-link"
        aria-describedby={dirty ? kSaveNoteId : undefined} onClick={handleCopy}>
        Copy link
      </button>
      {after}
      <div className="toolbar-notes">
        {dirty && <p id={kSaveNoteId} className="field-note">Save to open or copy the latest changes.</p>}
        {pinnedTag && !isValidVersionTag(pinnedTag) &&
          <p id="partner-config-version-flag" className="field-flag">
            A version starts with a letter or digit and has only letters, digits, . and -.
          </p>}
        {shownWarnings && <div className="warning-box" role="alert">
          <p className="warning-lead">{`CODAP ${pinnedTag} can't show all of this config:`}</p>
          <ul>{shownWarnings.map((w, i) => <li key={i}>{w}</li>)}</ul>
          <button type="button" data-testid="partner-config-copy-anyway"
            onClick={() => { copyLinkButton.current?.focus(); if (link) copy(link) }}>
            Copy anyway
          </button>
          <button type="button" data-testid="partner-config-copy-cancel"
            onClick={() => { setWarnings(undefined); copyLinkButton.current?.focus() }}>
            Cancel
          </button>
                          </div>}
        <p className="status" role="status">{status}</p>
      </div>
    </>
  )
}
