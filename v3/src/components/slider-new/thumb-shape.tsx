// PROTOTYPE: the slider thumb, based on the original CODAP thumb (a bar with a pointer under it) but
// squarer, styled like the house Slider Thumb (#d3f4ff fill, #006c8e outline -- 2px here): a 24x24 rounded
// square body (Mike's minimum for icons, for accessibility) with a 6px pointer below it whose tip sits on
// the axis line at the value -- 24x30 overall. Each end still gets a 44x44 target (in CSS).
// A range slider uses the two halves, split down the middle through the pointer: "lower" is the left half
// and "upper" the right, each with its straight edge at the value. The halves overlap by half the
// outline (1px), so when the ends meet their straight edges draw as one 2px line.
// The keyboard focus ring (shown by CSS on .focus-visible) follows the shape, like the house thumb's
// ring follows its circle: 2px wide, 2px outside the outline.
import { observer } from "mobx-react-lite"
import { useId } from "react"
import { prototypeOptions } from "./prototype-options"

export const kThumbWidth = 24
export const kThumbHeight = 30
// how far the halves' straight edges reach past the centre: half the 2px outline
export const kThumbHalfOverlap = 1

// drawn 1px inside the 24x30 box so the 2px outline stays within it; the pointer is 10px wide
const kShape = {
  full: "M4 1H20A3 3 0 0 1 23 4V20A3 3 0 0 1 20 23H17L12 29L7 23H4A3 3 0 0 1 1 20V4A3 3 0 0 1 4 1Z",
  lower: "M12 1H4A3 3 0 0 0 1 4V20A3 3 0 0 0 4 23H7L12 29Z",
  upper: "M12 1H20A3 3 0 0 1 23 4V20A3 3 0 0 1 20 23H17L12 29Z"
}

// PROTOTYPE (v1.3 tile, "end zones"): each half is 12px wider, the extra on its outer side being the end zone that
// changes that end; the rest of the half (the 11px next to the value) moves the whole range with the band. A half
// is 25px wide: the lower one with its value at x 24, the upper one at x 12 (as before), so the inner parts are
// exactly the original halves and two joined halves are the original whole thumb plus a zone on each side.
// The zone is drawn over the half and outlined like it, so the outline between them is the 2px divider.
// Split, each half is one closed outline, so its straight edge (at the value) joins the top and the pointer with
// proper corners, exactly like the whole thumb cut in two. Joined, the outline is left open at the value (no line
// between the halves -- one thumb, Mike); the fill still closes. (A separate edge line was tried for a dashed
// version, and dropped: its ends don't join the outline, which notched the top corner and blunted the tip.)
export const kEndZoneWidth = 12
const kZoneShape = {
  lowerBody: "M24 1H4A3 3 0 0 0 1 4V20A3 3 0 0 0 4 23H19L24 29Z",
  lowerBodyJoined: "M24 1H4A3 3 0 0 0 1 4V20A3 3 0 0 0 4 23H19L24 29",
  lowerZone: "M13 1H4A3 3 0 0 0 1 4V20A3 3 0 0 0 4 23H13Z",
  // chevrons point outward: 4px wide, 8px tall, centred in the zone's open space (x 2-12) and on the body (y 12)
  lowerChevron: "M9 8L5 12L9 16",
  upperBody: "M12 1H32A3 3 0 0 1 35 4V20A3 3 0 0 1 32 23H17L12 29Z",
  upperBodyJoined: "M12 1H32A3 3 0 0 1 35 4V20A3 3 0 0 1 32 23H17L12 29",
  upperZone: "M23 1H32A3 3 0 0 1 35 4V20A3 3 0 0 1 32 23H23Z",
  upperChevron: "M27 8L31 12L27 16"
}
// v1.2.1: the right half (which pulls the ends apart) can show a right-pointing chevron in place of its two grip
// lines (Mike, 2026-12-02) -- while the ends are joined, or always (the "Split Thumb Chevron" option). Same chevron as
// the end zones' (4px wide, 8px tall, 1.5px), centred where the half's grip pair is (x 16-19, centre 17.5; y 12).
const kJoinedUpperChevron = "M15.5 8L19.5 12L15.5 16"
// PROTOTYPE option (prototype-options.ts), "Thumb Decoration Style": grip lines on the thumb itself, in the
// outline's teal, 1.5px, 8px long, 3px apart, centred on the body's height (y 12) -- four across a whole thumb,
// centred on it (x 12; Mike; not two, which beside the Play/Pause button read as "pause"), two across each half of a
// range thumb (x 6.5 and 17.5). The band between the halves has its own option ("Split Thumb Decoration", in
// slider.scss).
function grip(part: ThumbPart, joined: boolean) {
  // with end zones the lower half's inner part is 12px further right (its value is at x 24, not 12).
  // While the ends are together (end zones only), the two halves draw the whole thumb's four lines between them
  // (Mike), two each: at 1.5 and 4.5px either side of the value, as on a whole thumb (x 12).
  const xs = part === "full" ? [7.5, 10.5, 13.5, 16.5] : part === "lower" ? [5, 8]
    : part === "lower-zone" ? (joined ? [19.5, 22.5] : [17, 20])
    : part === "upper-zone" ? (joined ? [13.5, 16.5] : [16, 19])
    : [16, 19]
  return <path className="decoration lines" d={xs.map(x => `M${x} 8V16`).join("")} />
}

// focus ring: the outline's outer edge is 1px out from the path; the ring runs from 2px beyond that
// (a 2px gap) to 4px beyond it (2px wide). Masking a wide stroke with a narrower one leaves that band.
const kOutlineHalf = 1
const kRingGap = 2
const kRingWidth = 2
const kRingInner = kOutlineHalf + kRingGap               // 3 from the path
const kRingOuter = kRingInner + kRingWidth               // 5 from the path
const kRingPad = Math.ceil(kRingOuter) + 1               // room around the box for the ring

type ThumbPart = "full" | "lower" | "upper" | "lower-zone" | "upper-zone"
interface IProps {
  part?: ThumbPart
  // end zones only: the ends are together, so there's no line between the halves (Mike)
  joined?: boolean
  // v1.2.1 "upper" only: the chevron instead of the grip lines
  chevron?: boolean
}

export const ThumbShape = observer(function ThumbShape({ part = "full", joined = false, chevron = false }: IProps) {
  const maskId = `thumb-focus-ring-${useId().replace(/:/g, "")}`
  const halfWidth = kThumbWidth / 2 + kThumbHalfOverlap
  const zoneHalfWidth = halfWidth + kEndZoneWidth
  const isZone = part === "lower-zone" || part === "upper-zone"
  // with end zones, the ring follows the zone (the part that's focused), not the whole half
  const [x0, width, d] =
    part === "lower" ? [0, halfWidth, kShape.lower]
    : part === "upper" ? [kThumbWidth / 2 - kThumbHalfOverlap, halfWidth, kShape.upper]
    : part === "lower-zone" ? [0, zoneHalfWidth, kZoneShape.lowerZone]
    : part === "upper-zone" ? [kThumbWidth / 2 - kThumbHalfOverlap, zoneHalfWidth, kZoneShape.upperZone]
    : [0, kThumbWidth, kShape.full]
  const ring = { x: x0 - kRingPad, y: -kRingPad, width: width + 2 * kRingPad, height: kThumbHeight + 2 * kRingPad }
  return (
    <svg className="thumb-shape" width={width} height={kThumbHeight} viewBox={`${x0} 0 ${width} ${kThumbHeight}`}
         aria-hidden="true">
      <defs>
        <mask id={maskId} maskUnits="userSpaceOnUse" {...ring}>
          <path d={d} fill="white" stroke="white" strokeWidth={2 * kRingOuter} strokeLinejoin="round" />
          <path d={d} fill="black" stroke="black" strokeWidth={2 * kRingInner} strokeLinejoin="round" />
        </mask>
      </defs>
      {isZone && <path className="zone-body" d={part === "lower-zone"
        ? (joined ? kZoneShape.lowerBodyJoined : kZoneShape.lowerBody)
        : (joined ? kZoneShape.upperBodyJoined : kZoneShape.upperBody)} />}
      <path className="shape" d={d} />
      {isZone && <path className="zone-chevron"
                       d={part === "lower-zone" ? kZoneShape.lowerChevron : kZoneShape.upperChevron} />}
      {part === "upper" && chevron
        // whatever the Thumb Decoration Style: it says what the half does, so it isn't a decoration
        ? <path className="zone-chevron" d={kJoinedUpperChevron} />
        : prototypeOptions.thumbDecoration === "lines" && grip(part, joined)}
      {/* drawn last, so nothing in the thumb covers it -- a focused end zone's ring runs over the rest of its half
          on the inner side (a11y audit 2026-12-01: it used to be hidden there) */}
      <rect className="focus-ring" {...ring} mask={`url(#${maskId})`} />
    </svg>
  )
})

// PROTOTYPE (v1.3): the same shape-following ring (2px wide, 2px outside a 2px outline) for any outline path --
// the range thumb's whole outline when its middle has keyboard focus (slider-range-thumbs.tsx). The path is in the
// caller's coordinates; bounds must contain it.
interface IShapeRingProps {
  d: string
  bounds: { x: number, y: number, width: number, height: number }
}
export function ShapeFocusRing({ d, bounds }: IShapeRingProps) {
  const maskId = `shape-focus-ring-${useId().replace(/:/g, "")}`
  const ring = { x: bounds.x - kRingPad, y: bounds.y - kRingPad,
                 width: bounds.width + 2 * kRingPad, height: bounds.height + 2 * kRingPad }
  return (
    <>
      <defs>
        <mask id={maskId} maskUnits="userSpaceOnUse" {...ring}>
          <path d={d} fill="white" stroke="white" strokeWidth={2 * kRingOuter} strokeLinejoin="round" />
          <path d={d} fill="black" stroke="black" strokeWidth={2 * kRingInner} strokeLinejoin="round" />
        </mask>
      </defs>
      <rect className="shape-focus-ring" {...ring} mask={`url(#${maskId})`} />
    </>
  )
}
