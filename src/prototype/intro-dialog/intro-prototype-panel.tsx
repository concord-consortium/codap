// PROTOTYPE (never merged): the prototype's version box, in the annotation red like the Chromebook label. Mounted by
// App on its own, not inside the Welcome dialog, so it stays on screen all the time: with the dialog open or closed,
// over About and the File-menu dialogs (Mike, 12/25).
// Where: in the workspace's top-right corner, 10px in from its top and right (Mike, 12/25; was the window's top right,
// over CODAP's toolbar). It stays a body-level fixed box, so it still draws above dialogs, and follows the workspace's
// top edge, which moves when the announcement banner is closed.
// Its styles live in intro-dialog.scss (.intro-prototype-panel).
import { observer } from "mobx-react-lite"
import { useLayoutEffect, useState } from "react"
import ReactDOM from "react-dom"

import { kIntroPrototypeUpdated, kIntroPrototypeVersion } from "./intro-dialog-content"
import { introPartnerState } from "./intro-dialog-menu"

const kInset = 10

// the workspace's top edge, kept current as the layout above it changes
function useWorkspaceTop() {
  const [top, setTop] = useState<number>()
  useLayoutEffect(() => {
    let resizeObserver: ResizeObserver | undefined
    let frame = 0
    const measure = () => {
      const workspace = document.querySelector(".document-container")
      if (workspace) setTop(workspace.getBoundingClientRect().top)
    }
    const watch = () => {
      const workspace = document.querySelector(".document-container")
      if (!workspace) { frame = requestAnimationFrame(watch); return }  // not rendered yet
      measure()
      resizeObserver = new ResizeObserver(measure)  // its height changes whenever its top does
      resizeObserver.observe(workspace)
    }
    watch()
    window.addEventListener("resize", measure)
    return () => {
      cancelAnimationFrame(frame)
      resizeObserver?.disconnect()
      window.removeEventListener("resize", measure)
    }
  }, [])
  return top
}

export const IntroPrototypePanel = observer(function IntroPrototypePanel() {
  const workspaceTop = useWorkspaceTop()
  return ReactDOM.createPortal(
    <div className="intro-prototype-panel" data-testid="intro-prototype-panel"
      style={workspaceTop != null ? { top: workspaceTop + kInset } : undefined}
    >
      {/* version / updated: date, then the partner switch (Mike, 12/25; the Layout switch is gone) */}
      <div className="intro-prototype-version">
        <span className="intro-prototype-name">{kIntroPrototypeVersion}</span>
        <span className="intro-prototype-updated">updated: {kIntroPrototypeUpdated}</span>
      </div>
      <label className="intro-prototype-checkbox">
        {/* the store is shared: the Welcome dialog shows the partner tabs and the About dialog the stand-in */}
        <input type="checkbox" checked={introPartnerState.on} onChange={e => introPartnerState.setOn(e.target.checked)}
          data-testid="intro-partner-logo-toggle"/>
        <span>Partner logo, examples, and about</span>
      </label>
    </div>,
    document.body
  )
})
