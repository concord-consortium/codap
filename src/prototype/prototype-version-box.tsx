// PROTOTYPE (never merged): labels the whole prototype with its version and date, in front of the tool shelf,
// 20px left of the Undo button (Mike, 12/24), in the annotation red of the Chromebook line. Same box as the Intro
// Screens prototype's panel, without its Layout switch. It never takes clicks.
//
// It lives inside the tool shelf's right-hand button group (.tool-shelf-right-buttons, whose first button is
// Undo) and is positioned against that group in CSS, so it follows Undo at any window width, with no measuring.
import { useEffect, useState } from "react"
import ReactDOM from "react-dom"
import { kPrototypeUpdated, kPrototypeVersion } from "./prototype-version"

import "./prototype-version-box.scss"

export function PrototypeVersionBox() {
  // the tool shelf is rendered by the same App render as this box, so it only exists after the first commit;
  // look for it each frame until it does
  const [buttonGroup, setButtonGroup] = useState<HTMLElement | null>(null)
  useEffect(() => {
    let frame = 0
    const find = () => {
      const group = document.querySelector<HTMLElement>(".tool-shelf-right-buttons")
      if (group) setButtonGroup(group)
      else frame = requestAnimationFrame(find)
    }
    find()
    return () => cancelAnimationFrame(frame)
  }, [])
  if (!buttonGroup) return null
  return ReactDOM.createPortal(
    <div className="prototype-version-box" data-testid="prototype-version-box">
      <span className="prototype-version-name">{kPrototypeVersion}</span>
      <span className="prototype-version-updated">updated: {kPrototypeUpdated}</span>
    </div>,
    buttonGroup
  )
}
