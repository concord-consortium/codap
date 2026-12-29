// PROTOTYPE (never merged): a toast in a tab that our dialogs open, saying which tab is which (Mike, 12/28).
// - File > Make a copy opens the copy in a new tab (the CFM's createCopy: the document goes to localStorage, the new
//   tab opens it from #copy=): "This is a copy of “Mammals”. The original is still open in the other tab." The menu
//   item says it opens in a new tab (intro-dialog.scss).
// - Share's "Preview shared view" opens the shared link with &preview added (share-dialog.tsx; the CFM ignores hash
//   keys it doesn't know), so the toast shows for the person previewing, not for someone opening the link they were
//   sent: "Previewing the shared view. Your original document is still open in the other tab." (Mike, 12/28: "a lot
//   shorter", matching the copy's wording; was "This is the shared view of “Mammals”, as others will see it. Your
//   document is still open in the other tab.")
// Same pill as the Share dialog's toasts, centered in the window, 5 seconds, once the document is up.
import { useEffect, useState } from "react"

import { useCfmContext } from "../../hooks/use-cfm-context"
import ToastCheckIcon from "./Toast Check ICON.svg"
import { isSplashShowing } from "./splash-handoff"

// read as this module loads: the CFM clears the hash when it opens the document
const kHash = new URLSearchParams(window.location.hash.replace(/^#/, ""))
const kNewTab: "copy" | "preview" | undefined =
  kHash.has("copy") ? "copy" : kHash.has("shared") && kHash.has("preview") ? "preview" : undefined

// the CFM names a copy "Copy of <name>", or "Copy of Untitled Document"
function copyMessage(name: string | undefined) {
  const original = name?.replace(/^Copy of /, "")
  return original && original !== name && original !== "Untitled Document"
    ? `This is a copy of “${original}”. The original is still open in the other tab.`
    : "This is a copy. The original is still open in the other tab."
}

const kPreviewMessage = "Previewing the shared view. Your original document is still open in the other tab."

export function NewTabToast() {
  const cfm = useCfmContext()
  const [text, setText] = useState<string>()

  useEffect(() => {
    if (!kNewTab || !cfm) return
    let frame = 0
    let timer = 0
    let frames = 0
    // once the splash (or a document link's white cover) is gone and the document has its name (up to ~30 seconds;
    // after that, without the name)
    const waitForDocument = () => {
      const name: string | undefined = cfm.client.state.metadata?.name
      if (!isSplashShowing() && (name || frames >= 1800)) {
        setText(kNewTab === "copy" ? copyMessage(name) : kPreviewMessage)
        timer = window.setTimeout(() => setText(undefined), 5000)
      } else {
        frames++
        frame = requestAnimationFrame(waitForDocument)
      }
    }
    frame = requestAnimationFrame(waitForDocument)
    return () => {
      cancelAnimationFrame(frame)
      window.clearTimeout(timer)
    }
  }, [cfm])

  if (!kNewTab) return null
  return (
    // always in the page (in a copy's or preview's tab), so screen readers announce what appears in it
    <div className="new-tab-toast-region" role="status" aria-live="polite">
      {text &&
        <div className="new-tab-toast" data-testid="new-tab-toast">
          <ToastCheckIcon className="new-tab-toast-icon" aria-hidden="true" focusable="false"/>
          {text}
        </div>
      }
    </div>
  )
}
