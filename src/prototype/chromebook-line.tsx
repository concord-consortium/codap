// PROTOTYPE (never merged): a dashed line at the bottom of a school Chromebook's browser viewport, so we can see
// what would be cut off on one. Drawn above everything (dialogs included); it never takes clicks.
//
// Height = what a page gets on a 1366x768 Chromebook with Chrome maximized, MEASURED by Mike on a real Chromebook:
//   768 screen - 111 Chrome browser UI at the top - 48 ChromeOS shelf at the bottom = 609
// Override with ?chromebookHeight=NNN; ?chromebookHeight=0 hides the line.
// The label's last line is THIS browser's current page width (window.innerWidth), live as the window resizes,
// to compare with the Chromebook's 1366.
import { useEffect, useState } from "react"
import ReactDOM from "react-dom"

import "./chromebook-line.scss"

const kChromebookScreenHeight = 768
const kChromeOsShelfHeight = 48
const kChromeBrowserUiHeight = 111
const kChromebookViewportHeight = kChromebookScreenHeight - kChromeOsShelfHeight - kChromeBrowserUiHeight

function getLineHeight() {
  const param = new URLSearchParams(window.location.search).get("chromebookHeight")
  if (param != null && param !== "" && !isNaN(Number(param))) {
    return { height: Number(param), fromParam: true }
  }
  return { height: kChromebookViewportHeight, fromParam: false }
}

function useBrowserWidth() {
  const [width, setWidth] = useState(window.innerWidth)
  useEffect(() => {
    const update = () => setWidth(window.innerWidth)
    window.addEventListener("resize", update)
    return () => window.removeEventListener("resize", update)
  }, [])
  return width
}

export function ChromebookLine() {
  const browserWidth = useBrowserWidth()
  const { height, fromParam } = getLineHeight()
  // the screen size only describes the default (measured) height, not a ?chromebookHeight= override
  const labelLine1 = fromParam ? "Chromebook" : "Chromebook (1366×768)"
  if (height <= 0) return null
  return ReactDOM.createPortal(
    <div className="chromebook-line" style={{ top: height }} aria-hidden="true">
      <span className="chromebook-line-label">
        <span>{labelLine1}</span>
        <span>viewable area:</span>
        <span>{height} px above line</span>
        <span>browser width: {browserWidth} px</span>
      </span>
    </div>,
    document.body
  )
}
