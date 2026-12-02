// PROTOTYPE scaffolding: the options box at the bottom right of the workspace -- two columns of radio buttons that
// switch the new slider's design live (see prototype-options.ts). Not part of the design being prototyped.
import { observer } from "mobx-react-lite"
import { useEffect, useRef } from "react"
import { createRoot } from "react-dom/client"
import {
  kBandHeights, kDecorationOpacityPasses, kDecorationOpacityStops, kSplitChevrons, kSplitDecorations,
  kThumbDecorations, prototypeOptions
} from "./prototype-options"

import "./prototype-options-panel.scss"

const kThumbLabels: Record<string, string> = { none: "None", lines: "Grip Lines" }
const kBandLabels: Record<string, string> = {
  full: "Full Height", "top-inset": "Top Inset", body: "Height of Thumb Body",
  "top-bottom-inset": "Top and Bottom Body Inset"
}
const kSplitLabels: Record<string, string> = {
  none: "None", lines: "Vertical Lines", "full-lines": "Vertical Lines (Full Height)", diagonal: "Diagonal Lines",
  dots: "Row of Dots", "dot-pattern": "Dot Pattern", gradient: "Gradient"
}

const kChevronLabels: Record<string, string> = {
  joined: "Displays chevron only when the halves join; lefthand thumb changes the lower end of the range otherwise",
  always: "Displays chevron always; lefthand thumb always moves the whole range"
}

interface IGroupProps<T extends string> {
  legend: string
  name: string
  choices: readonly T[]
  value: T
  labels: Record<string, string>
  onChange: (value: T) => void
}

function RadioGroup<T extends string>({ legend, name, choices, value, labels, onChange }: IGroupProps<T>) {
  return (
    <fieldset className="prototype-options-group">
      <legend>{legend}</legend>
      {choices.map(choice => (
        <label key={choice} className="prototype-option">
          <input type="radio" name={name} value={choice} checked={value === choice}
                 onChange={() => onChange(choice)} data-testid={`${name}-${choice}`} />
          {labels[choice]}
        </label>
      ))}
    </fieldset>
  )
}

export const PrototypeOptionsPanel = observer(function PrototypeOptionsPanel() {
  return (
    <section className="prototype-options" aria-label="Prototype options" data-testid="prototype-options">
      {/* column 1: the thumb, then the band under it (Mike) */}
      <div className="prototype-options-column">
        <RadioGroup legend="Thumb Decoration Style" name="prototype-thumb-decoration" choices={kThumbDecorations}
                    value={prototypeOptions.thumbDecoration} labels={kThumbLabels}
                    onChange={v => prototypeOptions.setThumbDecoration(v)} />
        <div className="prototype-options-divided">
          <RadioGroup legend="Split Thumb Range Band" name="prototype-band-height" choices={kBandHeights}
                      value={prototypeOptions.bandHeight} labels={kBandLabels}
                      onChange={v => prototypeOptions.setBandHeight(v)} />
        </div>
      </div>
      <div className="prototype-options-column">
        <RadioGroup legend="Split Thumb Range Band Decoration" name="prototype-split-decoration"
                    choices={kSplitDecorations}
                    value={prototypeOptions.splitDecoration} labels={kSplitLabels}
                    onChange={v => prototypeOptions.setSplitDecoration(v)} />
        {/* the decoration's opacity: four stops, 100% at the left (prototype-options.ts); the slider moves by
            stop index, and each stop's label sits under its thumb position, with a check under the ones that keep
            3:1 */}
        <div className="prototype-option-slider">
          <label htmlFor="prototype-decoration-opacity">Decoration Opacity</label>
          <input type="range" id="prototype-decoration-opacity" min={0} max={kDecorationOpacityStops.length - 1}
                 step={1} data-testid="prototype-decoration-opacity"
                 value={kDecorationOpacityStops.indexOf(
                   prototypeOptions.decorationOpacity as typeof kDecorationOpacityStops[number])}
                 aria-valuetext={`${prototypeOptions.decorationOpacity}%${
                   kDecorationOpacityPasses(prototypeOptions.decorationOpacity) ? ", passes 3 to 1 contrast" : ""}`}
                 onChange={e => prototypeOptions.setDecorationOpacity(kDecorationOpacityStops[Number(e.target.value)])}
          />
          <div className="prototype-slider-stops" aria-hidden="true">
            {kDecorationOpacityStops.map((stop, i) => (
              <span key={stop} className="prototype-slider-stop"
                    style={{ left: `calc(8px + (100% - 16px) * ${i} / ${kDecorationOpacityStops.length - 1})` }}>
                {stop}%
                {kDecorationOpacityPasses(stop) && <span className="prototype-slider-check">✓</span>}
              </span>
            ))}
          </div>
          {/* "WCAG-compliant" would overstate it: the decoration carries no information, so WCAG asks nothing of it */}
          <p className="prototype-slider-note">
            <span className="prototype-slider-check" aria-hidden="true">✓</span> 3:1 contrast
          </p>
        </div>
      </div>
    </section>
  )
})

// the v1.2.1 tile's own options, in a small box 10px right of that tile's inspector buttons (Config, Playback, ...)
// and level with the tile's top. The buttons only show while the tile is selected, but the box always leaves room
// for them, so it doesn't jump when the tile is selected (Mike). It follows the tile on screen (read from the tile's
// element every frame, so it keeps up with drags, resizes and scrolling) and hides while the tile isn't there.
const kTileOptionsGap = 10
const kTileOptionsWindowMargin = 16
// the slider's inspector column, measured: 80px ("wide"), flush with the tile's right edge. Re-read whenever
// it's showing, in case it changes.
let inspectorWidth = 80
const TileOptionsBox = observer(function TileOptionsBox({ tileId }: { tileId: string }) {
  const boxRef = useRef<HTMLElement | null>(null)
  useEffect(() => {
    let frame = 0
    const place = () => {
      const box = boxRef.current
      const tile = document.getElementById(tileId)
      if (box) {
        if (tile) {
          const r = tile.getBoundingClientRect()
          const inspector = tile.querySelector(".inspector-panel")
          if (inspector) inspectorWidth = inspector.getBoundingClientRect().right - r.right
          const left = r.right + inspectorWidth + kTileOptionsGap
          box.style.left = `${left}px`
          // stop 16px short of the window's right edge, like the other options box; the options wrap to fit
          box.style.maxWidth = `${Math.max(0, window.innerWidth - left - kTileOptionsWindowMargin)}px`
          box.style.top = `${r.top}px`
          box.style.display = ""
        } else {
          box.style.display = "none"
        }
      }
      frame = requestAnimationFrame(place)
    }
    place()
    return () => cancelAnimationFrame(frame)
  }, [tileId])
  return (
    <section className="prototype-options prototype-tile-options" aria-label="v1.2.1 prototype options"
             data-testid="prototype-tile-options" ref={boxRef} style={{ display: "none" }}>
      <RadioGroup legend="Split Thumb Chevron" name="prototype-split-chevron" choices={kSplitChevrons}
                  value={prototypeOptions.splitChevron} labels={kChevronLabels}
                  onChange={v => prototypeOptions.setSplitChevron(v)} />
    </section>
  )
})

const mountedTiles = new Set<string>()
// called by the prototype's startup for the v1.2.1 tile (prototype/slider-prototype.ts)
export function mountTileOptions(tileId: string) {
  if (mountedTiles.has(tileId)) return
  mountedTiles.add(tileId)
  const host = document.createElement("div")
  host.className = "prototype-options-host"
  document.body.appendChild(host)
  createRoot(host).render(<TileOptionsBox tileId={tileId} />)
}

let mounted = false
// called once by the prototype's startup (prototype/slider-prototype.ts)
export function mountPrototypeOptions() {
  if (mounted) return
  mounted = true
  const host = document.createElement("div")
  host.className = "prototype-options-host"
  document.body.appendChild(host)
  createRoot(host).render(<PrototypeOptionsPanel />)
}
