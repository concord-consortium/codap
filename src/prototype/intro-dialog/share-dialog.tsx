// PROTOTYPE (never merged): File > Share > "Get link to shared view..." (Mike, 12/28). Our own dialog in place of
// the CFM's Share dialog (share-dialog-view.js), in Open/Import's layout (palette-tabs-dialog.tsx): the tabs Link,
// Embed and Activity Player on the left, the palette (icon, title, description) on the right. It does what the CFM's
// does, through the same client calls:
// - Not shared: the palette says so, with a note for each tab and "Enable sharing", which calls client.toggleShare
//   (uploads a copy to the sharing server), then shows the links. The footer has only Close.
// - Shared: each tab's link or code with Copy (then a toast; the CFM shows an alert); Link keeps Facebook and Twitter
//   links; Activity Player keeps its server URL and two options. The footer: "Update shared view"
//   (client.shareUpdate, which uploads the current state and alerts), "Preview shared view" (the link in a new tab)
//   and "Stop sharing" (client.toggleShare) on the left; Close on the right.
// Each palette description is the CFM's sentence from above that tab's link, shortened to fit the header's one line
// (Mike, 12/28; the sentence no longer repeats in the panel); the rest is the CFM's wording.
import { observer } from "mobx-react-lite"
import React, { useEffect, useLayoutEffect, useRef, useState } from "react"
// the CFM's own social icons (a dependency of the cloud-file-manager package, not of CODAP)
// eslint-disable-next-line import-x/no-extraneous-dependencies
import socialIcons from "svg-social-icons/lib/icons.json"

import { useCfmContext } from "../../hooks/use-cfm-context"
import ShareIcon from "../../assets/cfm/file-shared-view-icon.nosvgr.svg"
// the File menu's "Get link to shared view..." icon (Mike, 12/28; was the link icon)
import LinkTabIcon from "../../assets/cfm/file-get-link-to-shared-view-icon.nosvgr.svg"
// CODAP's web URL icon, the web view tile's (Mike, 12/28; was the code icon)
import EmbedTabIcon from "../../assets/icons/inspector-panel/web-url-icon.svg"
// Mike's Activity Player icon (12/28; was CODAP's web page icon, a stand-in)
import ActivityPlayerTabIcon from "./activity-player-icon.nosvgr.svg"
import { shareDialogState } from "./intro-dialog-menu"
import { OpenLinkIcon } from "./open-link-text"
// Mike's Toast Check icon (12/28), imported as it is: drawn at 24px, a #bbefff circle (the Copy button's fill;
// was #d3f4ff) with a teal check
import ToastCheckIcon from "./Toast Check ICON.svg"
// the failure toast's icon: a red exclamation mark, a STAND-IN until Mike draws his own (12/28)
import ToastErrorIcon from "./Toast Error ICON.svg"
import { IPaletteTab, PaletteTabsDialog } from "./palette-tabs-dialog"

// The CFM's spinner (its Spinner, "uil-spin"), redrawn at 24px in teal (Mike, 12/28; the CFM's is 16px, gray): eight
// dots on a ring, each fading from full to 10% and shrinking from 1.5x to 1x over 1 second, one after another. CSS
// animations in place of its SVG <animate>s, so reduced motion can stop it (intro-dialog.scss). Its 100-unit drawing
// is kept: dots r 8 at 34 from the center.
function ShareSpinner() {
  return (
    <svg className="share-spinner" viewBox="0 0 100 100" aria-hidden="true" focusable="false">
      <g transform="translate(50 50)">
        {[0, 1, 2, 3, 4, 5, 6, 7].map(i =>
          <g key={i} transform={`rotate(${i * 45}) translate(34 0)`}>
            <circle r="8" style={{ animationDelay: `${i * 0.125 - 1}s` }}/>
          </g>
        )}
      </g>
    </svg>
  )
}

type TabId = "link" | "embed" | "api"

// the CFM's Activity Player wrapper (share-dialog-view.js)
const kFullscreenInteractiveUrl = "https://models-resources.concord.org/question-interactives/full-screen/"

type SocialIconName = "facebook" | "twitter"
function SocialLink({ icon, url, testId }: { icon: SocialIconName, url: string, testId: string }) {
  const icons = socialIcons as Record<string, { icon: string, mask: string, color: string }>
  const { icon: path, mask, color } = icons[icon]
  const label = icon === "facebook" ? "Share on Facebook" : "Share on Twitter"
  return (
    <a className="share-social-link" href={url} target="_blank" rel="noreferrer" aria-label={label}
      data-testid={testId}
    >
      <svg viewBox="0 0 64 64" aria-hidden="true" focusable="false">
        <circle cx={32} cy={32} r={31} fill="transparent"/>
        <path d={path} fill="transparent"/>
        <path d={mask} fill={color}/>
      </svg>
    </a>
  )
}

export const ShareDialog = observer(function ShareDialog() {
  const cfm = useCfmContext()
  const client = cfm?.client
  const isOpen = shareDialogState.isOpen

  const tabs: IPaletteTab<TabId>[] = [
    { id: "link", title: "Link", description: "Provide others with their own copy of the shared document",
      icon: cls => <img className={cls} src={LinkTabIcon} alt=""/> },
    { id: "embed", title: "Embed", description: "Code for including the shared document in webpages",
      icon: cls => <EmbedTabIcon className={cls} viewBox="0 0 24 24" aria-hidden="true"/> },
    { id: "api", title: "Activity Player", description: "A link to include in an Activity Player activity",
      icon: cls => <img className={cls} src={ActivityPlayerTabIcon} alt=""/> }
  ]
  const [tabId, setTabId] = useState<TabId>("link")
  // the client's share state isn't observable: bump this after enabling or stopping, to read it again
  const [, setShareVersion] = useState(0)
  // what's in progress: the palette shows a wait message for it (Mike, 12/28: Stop sharing said "generate a link")
  const [pending, setPending] = useState<"enabling" | "stopping">()
  const isLoading = pending != null
  const [serverUrl, setServerUrl] = useState("")
  const [fullscreenScaling, setFullscreenScaling] = useState(true)
  const [visibilityToggles, setVisibilityToggles] = useState(false)
  useEffect(() => {
    if (!isOpen) return
    setTabId("link")
    setPending(undefined)
    setServerUrl(client?.getCurrentUrl() ?? "")
    setFullscreenScaling(true)
    setVisibilityToggles(false)
  }, [isOpen, client])

  // the CFM's links (share-dialog-view.js getShareUrl, getShareLink, getEmbed, getInteractiveApiLink)
  const content = client?.state.currentContent
  const isShared = !!client?.isShared()
  const shareRef: string | undefined = isShared
    ? content?.get("sharedDocumentUrl") || content?.get("sharedDocumentId")
    : undefined
  const link = shareRef ? `${client?.getCurrentUrl()}#shared=${encodeURIComponent(shareRef)}` : ""
  const embed = link
    ? `<iframe width="398px" height="313px" frameborder="no" scrolling="no" allowfullscreen="true" ` +
      `webkitallowfullscreen="true" mozallowfullscreen="true" src="${link}"></iframe>`
    : ""
  const apiLink = (() => {
    if (!shareRef) return ""
    const separator = serverUrl.includes("?") ? "&" : "?"
    const toggles = visibilityToggles ? "app=is&" : ""
    const url = `${serverUrl}${separator}${toggles}interactiveApi&documentId=${encodeURIComponent(shareRef)}`
    return fullscreenScaling ? `${kFullscreenInteractiveUrl}?wrappedInteractive=${encodeURIComponent(url)}` : url
  })()

  // the embed code's box grows to show all of the code, however long the share URL (Mike, 12/28)
  const embedRef = useRef<HTMLTextAreaElement>(null)
  useLayoutEffect(() => {
    const box = embedRef.current
    if (!box) return
    box.style.height = "auto"
    box.style.height = `${box.scrollHeight + box.offsetHeight - box.clientHeight}px`
  }, [embed, tabId, isOpen])

  function close() {
    shareDialogState.close()
  }

  // Enable sharing and Stop sharing (the CFM's toggleShare). If the sharing server fails, the CFM shows its error in
  // an alert and never calls back, so while it works, an alert also ends the wait (Mike, 12/28: it stayed on
  // "Please wait…"). With no share provider the CFM does nothing at all, so neither does this.
  function toggleShare() {
    if (!client?.state.shareProvider) return
    const cfmClient = client
    const alert = cfmClient.alert
    const done = () => {
      cfmClient.alert = alert
      setPending(undefined)
      setShareVersion(v => v + 1)
    }
    cfmClient.alert = (...args: Parameters<typeof alert>) => {
      done()
      return alert.apply(cfmClient, args)
    }
    setPending(isShared ? "stopping" : "enabling")
    cfmClient.toggleShare(done)
  }

  // A toast for 2 seconds after Copy and after Update shared view (Mike, 12/28; the CFM shows alerts that have to be
  // closed: "The info has been copied to the clipboard." and "Shared View Updated"). Teal with a check when it worked,
  // red with an exclamation mark when it didn't. It sits next to the button that was clicked, over whatever is there,
  // so nothing moves: 8px below Copy, right edges lined up; 8px above Update (in the footer), left edges lined up.
  // Its frame is the dialog box (PaletteTabsDialog's overlay), so the palette can't clip it.
  type ToastPlace = { top: number, right: number } | { bottom: number, left: number }
  const [toast, setToast] = useState<{ text: string, ok: boolean, place: ToastPlace }>()
  const toastTimer = useRef<number>()
  const toastRegionRef = useRef<HTMLDivElement>(null)
  useEffect(() => () => window.clearTimeout(toastTimer.current), [])
  useEffect(() => {
    if (!isOpen) setToast(undefined)
  }, [isOpen])
  // where the toast goes beside a button: its place inside the frame's border (exact border widths: clientTop and
  // clientWidth round to whole pixels)
  function toastPlace(button: HTMLElement, side: "below" | "above"): ToastPlace {
    const frame = toastRegionRef.current?.offsetParent
    if (!frame) return { top: 0, right: 0 }
    const b = button.getBoundingClientRect()
    const f = frame.getBoundingClientRect()
    const fs = getComputedStyle(frame)
    return side === "below"
      ? { top: b.bottom - (f.top + parseFloat(fs.borderTopWidth)) + 8,
          right: f.right - parseFloat(fs.borderRightWidth) - b.right }
      : { bottom: f.bottom - parseFloat(fs.borderBottomWidth) - b.top + 8,
          left: b.left - (f.left + parseFloat(fs.borderLeftWidth)) }
  }
  // 2 seconds, or longer for a longer message (the update's, 5 seconds: Mike, 12/28)
  function showToast(text: string, ok: boolean, place: ToastPlace, ms = 2000) {
    setToast({ text, ok, place })
    window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToast(undefined), ms)
  }
  async function copy(text: string, what: string, button: HTMLElement) {
    const place = toastPlace(button, "below")
    try {
      await navigator.clipboard.writeText(text)
      showToast(`${what} copied`, true, place)
    } catch {
      showToast("Couldn’t copy to the clipboard", false, place)
    }
  }

  // Update shared view: the CFM's shareUpdate is client.share() and then its alert; here, client.share() and then the
  // toast. While it uploads the button reads "Updating…" after the spinner, at full strength (Mike, 12/28: busy, not
  // unavailable; was faded), and ignores clicks (aria-disabled, so keyboard focus stays on it). A failure reaches
  // the CFM's alert and never calls back; that alert is caught for the time of the upload and
  // shown as the red toast instead.
  const [updating, setUpdating] = useState(false)
  useEffect(() => {
    if (!isOpen) setUpdating(false)
  }, [isOpen])
  function updateShare(button: HTMLElement) {
    if (!client || updating) return
    const cfmClient = client
    const place = toastPlace(button, "above")
    const alert = cfmClient.alert
    const finish = (ok: boolean) => {
      cfmClient.alert = alert
      setUpdating(false)
      // with the CFM alert's note that updates can take up to a minute (Mike, 12/28)
      if (ok) showToast("Shared view updated. It can take up to a minute to appear.", true, place, 5000)
      else showToast("Couldn’t update the shared view", false, place)
    }
    cfmClient.alert = () => finish(false)
    setUpdating(true)
    cfmClient.share(() => finish(true))
  }

  // the main action on each tab (Mike, 12/28)
  const copyButton = (text: string, what: string) => (
    <button type="button" className="intro-dialog-action primary" onClick={e => copy(text, what, e.currentTarget)}
      data-testid="share-copy"
    >
      Copy
    </button>
  )

  // shared: the three shared-view buttons on the left, in the CFM's order (Mike, 12/28); Close alone on the right
  const footer = (
    <>
      {isShared && !isLoading &&
        <div className="share-footer-start">
          <button type="button" className="intro-dialog-action share-update" aria-disabled={updating || undefined}
            onClick={e => updateShare(e.currentTarget)} data-testid="share-update"
          >
            {/* both labels in one cell: the button keeps the longer one's width, so the buttons after it stay put */}
            <span className="share-update-label">
              <span aria-hidden={updating || undefined}>Update shared view</span>
              <span className="share-update-busy" aria-hidden={!updating || undefined}><ShareSpinner/>Updating…</span>
            </span>
          </button>
          {/* a link that looks like the other buttons, with the new-tab icon after its text (Mike, 12/28): it opens
              the shared view in a new tab, so it is announced as a link and offers the browser's link menu. &preview
              tells that tab to say it's a preview (new-tab-toast.tsx) */}
          <a className="intro-dialog-action share-preview" href={`${link}&preview`} target="_blank"
            rel="noopener noreferrer"
            data-testid="share-preview"
          >
            Preview shared view
            <OpenLinkIcon className="intro-dialog-action-icon"/>
            <span className="codap-visually-hidden"> (opens in a new tab)</span>
          </a>
          <button type="button" className="intro-dialog-action" onClick={toggleShare} data-testid="share-stop">
            Stop sharing
          </button>
        </div>
      }
      <button type="button" className="intro-dialog-action" onClick={close} data-testid="share-close">
        Close
      </button>
    </>
  )

  let panel: React.ReactNode
  if (isLoading) {
    panel = (
      <div className="open-import-drive" data-testid="share-wait">
        {/* a spinner to the left of the prompt, as the CFM's (Mike, 12/28: enabling, then stopping too) */}
        <p className="share-wait-busy">
          <ShareSpinner/>
          {pending === "stopping" ? "Please wait while we stop sharing…" : "Please wait while we share the document…"}
        </p>
      </div>
    )
  } else if (!isShared) {
    panel = (
      <div className="open-import-drive share-off" data-testid="share-off">
        <p className="share-status">Shared view: <strong>disabled</strong></p>
        {/* what this tab gives once sharing is on (Mike, 12/28): Link's is the CFM's note plus "in CODAP"; Embed's
            and Activity Player's are draft copy for content design */}
        {tabId === "link" &&
          <p>
            When sharing is enabled, a link to a copy of the current document is created. Opening this link provides
            each user with their own copy to interact with in CODAP.
          </p>
        }
        {tabId === "embed" &&
          <p>When sharing is enabled, code is created for including a copy of the current document in webpages.</p>
        }
        {tabId === "api" &&
          <p>
            When sharing is enabled, a link is created for using a copy of the current document in an Activity Player
            activity.
          </p>
        }
        {/* in the palette with its note, as the Google Drive panels' Sign in (Mike, 12/28; was in the footer) */}
        <button type="button" className="intro-dialog-action primary" onClick={toggleShare} data-testid="share-enable">
          Enable sharing
        </button>
      </div>
    )
  } else if (tabId === "link") {
    const encoded = encodeURIComponent(link)
    panel = (
      <>
        <div className="share-url-row">
          <input className="open-import-input" type="text" readOnly value={link} aria-label="Link"
            onFocus={e => e.target.select()} data-testid="share-link"
          />
          {copyButton(link, "Link")}
        </div>
        <div className="share-social">
          <SocialLink icon="facebook" url={`https://www.facebook.com/sharer/sharer.php?u=${encoded}`}
            testId="share-facebook"/>
          <SocialLink icon="twitter" url={`https://twitter.com/home?status=${encoded}`} testId="share-twitter"/>
        </div>
      </>
    )
  } else if (tabId === "embed") {
    panel = (
      <>
        <div className="share-url-row">
          <textarea ref={embedRef} className="open-import-input share-embed" readOnly value={embed}
            aria-label="Embed code" onFocus={e => e.target.select()} data-testid="share-embed"
          />
          {copyButton(embed, "Embed code")}
        </div>
      </>
    )
  } else {
    panel = (
      <>
        <div className="share-url-row">
          <input className="open-import-input" type="text" readOnly value={apiLink} aria-label="Activity Player link"
            onFocus={e => e.target.select()} data-testid="share-api-link"
          />
          {copyButton(apiLink, "Activity Player link")}
        </div>
        <label className="share-field">
          Server URL
          <input className="open-import-input" type="text" value={serverUrl}
            onChange={e => setServerUrl(e.target.value)} data-testid="share-server-url"
          />
        </label>
        {/* the two options' 44px rows touch, without the panel's 12px gap between them */}
        <div className="share-options">
          <label className="save-share-info">
            <input type="checkbox" checked={fullscreenScaling} onChange={e => setFullscreenScaling(e.target.checked)}
              data-testid="share-fullscreen"
            />
            Fullscreen button and scaling
          </label>
          <label className="save-share-info">
            <input type="checkbox" checked={visibilityToggles} onChange={e => setVisibilityToggles(e.target.checked)}
              data-testid="share-visibility"
            />
            Display data visibility toggles on graphs
          </label>
        </div>
      </>
    )
  }

  // always in the dialog, so screen readers announce what appears in it
  const toastRegion = (
    <div ref={toastRegionRef} className="share-toast-region" role="status" aria-live="polite"
      style={toast?.place}
    >
      {toast &&
        <div className={`share-toast${toast.ok ? "" : " share-toast-error"}`} data-testid="share-toast">
          {toast.ok
            ? <ToastCheckIcon className="share-toast-check" aria-hidden="true" focusable="false"/>
            : <ToastErrorIcon className="share-toast-check" aria-hidden="true" focusable="false"/>
          }
          {toast.text}
        </div>
      }
    </div>
  )

  return (
    <PaletteTabsDialog isOpen={isOpen} onClose={close} headerIcon={ShareIcon} title="Share this document"
      className="share-dialog-v3" testId="share-dialog" idPrefix="share" sectionLabel="Share"
      tablistLabel="How to share" tabs={tabs} tabId={tabId} onTabChange={setTabId} footer={footer}
      overlay={toastRegion}
      // as tall as the tallest tab needs (Activity Player's), with the palette's 12px below it (Mike, 12/28): measured,
      // its content left 48px at 472px
      height={472 - (48 - 12)}
    >
      {panel}
    </PaletteTabsDialog>
  )
})
