// PROTOTYPE (never merged): animate CODAP's loading screen (the splash in index.html) into the intro dialog
// (Mike, 12/21).
//
// CODAP normally hides the splash the moment the file manager is ready (app.tsx -> hideSplashScreen). The dialog opens
// ~70ms later. Here app.tsx calls requestSplashHide() instead. If the intro dialog claims the splash, the dialog plays
// the hand-off: the splash logo flies to the dialog's logo and cross-fades into it while the dialog fades in around
// it (the two share one scrim color, so the backdrop doesn't change). If nothing claims it (e.g. a shared-document
// link, so no intro dialog), the splash is hidden as usual after a short wait.
import { hideSplashScreen } from "../../lib/cfm/splash-screen"

// how long to wait for the intro dialog to claim the splash before hiding it the usual way
const kClaimWaitMs = 500

// The splash stays up at least this long, counted from when the page started loading (Mike, 12/21). A floor, not a
// delay: if CODAP takes longer to load, nothing is added. Override with ?splashMin=<seconds>, e.g. ?splashMin=0.
const kSplashMinSeconds = 2.5
// A document load (a copy from File > Make a copy, a shared link, a file or url link) shows no Welcome dialog to hand
// off to, so the splash goes as soon as CODAP is ready, as CODAP's does (Mike, 12/28; it waited out the minimum, then
// kClaimWaitMs more). The CFM's links are in the hash (#copy=, #shared=, #file=), CODAP's in the query (?url=). Read
// once, as this module loads: the CFM clears the hash when it opens the document, before CODAP is ready.
const kIsDocumentLoad = (() => {
  const hash = new URLSearchParams(window.location.hash.replace(/^#/, ""))
  const query = new URLSearchParams(window.location.search)
  return ["copy", "shared", "file"].some(key => hash.has(key)) || query.has("url")
})()
function splashMinMs() {
  if (kIsDocumentLoad) return 0
  const param = new URLSearchParams(window.location.search).get("splashMin")
  const seconds = param != null && param !== "" && isFinite(Number(param)) ? Number(param) : kSplashMinSeconds
  return Math.max(0, seconds) * 1000
}

// Each named part of the splash (splash/splash-screen.svg, inlined in index.html with a "splash-" id prefix) flies to
// the part with the same name in the dialog's logo (splash/modal-logo.svg, ids prefixed "logo-") (Mike, 12/23).
// Positions and sizes are read from the page when the hand-off starts, so new artwork needs no new numbers here.
const kFlyingParts = [
  "CODAP-Logo", "CODAP", "a-product-of", "Concord-Consortium-Logomark", "Concord-Consortium-Wordmark"
]
// The tagline has no place in the dialog's logo: it moves and scales with the wordmark above it, fading out by
// the flight's halfway point (Mike, 12/23).
const kFadingPart = "Common-Online-Data-A"
const kFadingPartFollows = "CODAP"
const kFadeOutBy = 0.5 // of the flight

// timing (ms)
const kFlightMs = 1000 // each part's trip (Mike, 12/23; was 650)
const kDialogDelayMs = 250
const kDialogFadeMs = 400
// Each part travels along a curve rather than a straight line, each with its own shape, and they leave one after
// another (Mike, 12/23; a springy overshoot and swing were "too much").
//   "s":   bows out to one side, then the other; "arc": bows out to one side only
//   "j":   a backwards J: dips down first, swings across the bottom of the hook, then rises straight up into place
//   bow:   how far it bows (for "j", how deep it dips), as a share of the distance travelled; a negative bow bows to
//          the other side
type PathShape = { shape: "s" | "arc" | "j", bow: number }
// the "a product of The Concord Consortium" line travels as a group: one path shape, a small stagger (Mike, 12/23)
const kConcordPath: PathShape = { shape: "arc", bow: -0.25 }
const kPathShapes: Record<string, PathShape> = {
  "CODAP-Logo": { shape: "j", bow: 0.15 }, // (Mike, 12/23; was an S, then a deeper J at 0.3)
  "CODAP": { shape: "arc", bow: 0.15 },
  "a-product-of": kConcordPath,
  "Concord-Consortium-Logomark": kConcordPath,
  "Concord-Consortium-Wordmark": kConcordPath
}
// when each part leaves (ms)
const kPartDelays: Record<string, number> = {
  "CODAP-Logo": 0,
  "CODAP": 100,
  "a-product-of": 200,
  "Concord-Consortium-Logomark": 250,
  "Concord-Consortium-Wordmark": 300
}
const kPathSteps = 40 // keyframes per path
// ease-in-out (cubic), applied to progress along the path and to the scale
const easeInOut = (t: number) => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2

let readyToHide = false
let claimed = false
let fallbackTimer: number | undefined
const readyWaiters: Array<() => void> = []

function getSplash() {
  return document.getElementById("splash-screen")
}

export function isSplashShowing() {
  const splash = getSplash()
  return !!splash && getComputedStyle(splash).display !== "none"
}

// app.tsx calls this where CODAP used to call hideSplashScreen() at startup
export function requestSplashHide() {
  if (readyToHide) return
  // performance.now() counts from the start of page navigation
  const waitMs = splashMinMs() - performance.now()
  if (waitMs > 0) {
    window.setTimeout(requestSplashHide, waitMs)
    return
  }
  readyToHide = true
  readyWaiters.splice(0).forEach(resolve => resolve())
  if (!claimed) {
    if (kIsDocumentLoad) {
      liftCoverWhenDrawn()
    }
    else {
      fallbackTimer = window.setTimeout(() => { if (!claimed) hideSplashScreen() }, kClaimWaitMs)
    }
  }
}

// A document link opens under index.html's white cover (.splash-wait). When the document is in, CODAP is still
// drawing: the menu bar's own menu and the tiles' contents arrive over the next few hundred ms (measured on a copy of
// Mammals, 12/28). So the cover stays until the page stops changing for kSettleQuietMs (at most kSettleMaxMs), then
// fades out: one change from white to the finished document. Attribute changes inside SVG don't count: they are the
// graphs' points easing into place, CODAP's own on-load animation, meant to be seen (~1s of them on Mammals, 12/28).
// CODAP can be ready before the document has arrived: a url or shared link is downloaded after (Mike, 12/28: cover
// slow downloads too). So the drawing starts only once the document has arrived (noteDocumentArrived, from
// handle-cfm-event.ts), the CFM shows a dialog (a failed download's alert, which the cover mustn't hide), or
// kArrivalMaxMs has passed. The splash's 2s timer (index.html) stops on arrival: only a slow download brings up the
// splash, never the drawing.
const kSettleQuietMs = 150
const kSettleMaxMs = 1500
const kCoverFadeMs = 150
const kArrivalMaxMs = 60000
let documentArrived = false
let arrivalWaiter: (() => void) | undefined

// handle-cfm-event.ts calls this when an opened document is in place, or failed to open (its error dialog is up)
export function noteDocumentArrived() {
  documentArrived = true
  arrivalWaiter?.()
}

function whenDocumentArrives(then: () => void) {
  if (documentArrived) {
    then()
    return
  }
  let done = false
  let frame = 0
  const arrive = () => {
    if (done) return
    done = true
    arrivalWaiter = undefined
    window.cancelAnimationFrame(frame)
    window.clearTimeout(maxTimer)
    then()
  }
  arrivalWaiter = arrive
  const watchForDialog = () => {
    if (document.querySelector('[data-testid^="cfm-dialog"]')) arrive()
    else frame = window.requestAnimationFrame(watchForDialog)
  }
  watchForDialog()
  const maxTimer = window.setTimeout(arrive, kArrivalMaxMs)
}

function liftCoverWhenDrawn() {
  const splash = getSplash()
  if (!splash) return
  whenDocumentArrives(() => settleThenLift(splash))
}

function settleThenLift(splash: HTMLElement) {
  splash.classList.add("splash-drawing")
  let quietTimer: number | undefined
  const lift = () => {
    observer.disconnect()
    window.clearTimeout(quietTimer)
    window.clearTimeout(maxTimer)
    const fade = splash.animate([{ opacity: getComputedStyle(splash).opacity }, { opacity: 0 }],
      { duration: prefersReducedMotion() ? 0 : kCoverFadeMs, fill: "forwards" })
    fade.finished.catch(() => undefined).then(() => {
      hideSplashScreen()
      // the cover's class must not delay CODAP's busy indicator, which reuses the splash
      splash.classList.remove("splash-wait", "splash-drawing")
      fade.cancel()
    })
  }
  const restart = () => {
    window.clearTimeout(quietTimer)
    quietTimer = window.setTimeout(lift, kSettleQuietMs)
  }
  const observer = new MutationObserver(mutations => {
    if (mutations.some(m => !(m.type === "attributes" && m.target instanceof SVGElement))) restart()
  })
  observer.observe(document.getElementById("codap-app-id") ?? document.body,
    { attributes: true, characterData: true, childList: true, subtree: true })
  const maxTimer = window.setTimeout(lift, kSettleMaxMs)
  restart()
}

// The intro dialog claims the splash, then waits until CODAP is ready to hide it. Resolves to the splash element if
// it's still showing, else null (in which case the dialog should just appear).
export async function claimSplash(): Promise<HTMLElement | null> {
  if (claimed) return null // only the first claim animates (React strict mode runs effects twice)
  claimed = true
  window.clearTimeout(fallbackTimer)
  if (!readyToHide) await new Promise<void>(resolve => readyWaiters.push(resolve))
  return isSplashShowing() ? getSplash() : null
}

export function prefersReducedMotion() {
  return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false
}

interface IHandoffElements {
  splash: HTMLElement           // #splash-screen
  content: HTMLElement          // the dialog box (ModalContent)
  overlay: HTMLElement | null   // the dialog's backdrop (ModalOverlay)
  logo: SVGSVGElement           // the dialog's logo
}

// A copy of the splash artwork that shows only the parts named, in a fixed box over the splash, to be animated
function makeFlyer(splashArt: SVGSVGElement, box: DOMRect, partIds: string[]) {
  const flyer = document.createElement("div")
  Object.assign(flyer.style, {
    height: `${box.height}px`, left: `${box.left}px`, pointerEvents: "none", position: "fixed",
    top: `${box.top}px`, transformOrigin: "0 0", width: `${box.width}px`, zIndex: "2000"
  })
  const art = splashArt.cloneNode(true) as SVGSVGElement
  art.style.visibility = "hidden" // visibility inherits, so only the parts named below show
  partIds.forEach(id => art.querySelector<SVGElement>(`#${id}`)?.style.setProperty("visibility", "visible"))
  art.querySelectorAll("[id]").forEach(el => el.removeAttribute("id")) // ids stay unique in the page
  art.removeAttribute("role")
  art.removeAttribute("class")
  art.setAttribute("aria-hidden", "true")
  Object.assign(art.style, { display: "block", height: `${box.height}px`, width: `${box.width}px` })
  flyer.append(art)
  document.body.append(flyer)
  return flyer
}

// Keyframes that take a part from its box on the splash to its box in the dialog: its center follows an S-shaped
// cubic Bézier while it scales. Transforms are about the flyer's top left (the splash's top left).
function pathKeyframes(box: DOMRect, from: DOMRect, to: DOMRect, path: PathShape,
                       opacityAt?: (t: number) => number) {
  const s1 = to.width / from.width
  const fx = from.left + from.width / 2, fy = from.top + from.height / 2
  const ex = to.left + to.width / 2, ey = to.top + to.height / 2
  const dx = ex - fx, dy = ey - fy
  const nx = -dy * path.bow, ny = dx * path.bow // perpendicular to the trip, bow × its length
  const second = path.shape === "s" ? -1 : 1     // an S bows back the other way
  let c1x = fx + dx / 3 + nx, c1y = fy + dy / 3 + ny
  let c2x = fx + dx * 2 / 3 + second * nx, c2y = fy + dy * 2 / 3 + second * ny
  if (path.shape === "j") {
    // straight down from the start, then in from directly below the end, so it leaves downward and arrives upward
    const dip = Math.hypot(dx, dy) * path.bow
    c1x = fx; c1y = fy + dip
    c2x = ex; c2y = fy + dip
  }
  const bez = (a: number, b: number, c: number, d: number, u: number) =>
    (1 - u) ** 3 * a + 3 * (1 - u) ** 2 * u * b + 3 * (1 - u) * u ** 2 * c + u ** 3 * d
  const frames: Keyframe[] = []
  for (let i = 0; i <= kPathSteps; i++) {
    const t = i / kPathSteps
    const u = easeInOut(t)
    const scale = 1 + (s1 - 1) * u
    const cx = bez(fx, c1x, c2x, ex, u), cy = bez(fy, c1y, c2y, ey, u)
    // where the flyer's origin must be so that the part's center lands on (cx, cy) at this scale
    const tx = cx - box.left - (fx - box.left) * scale
    const ty = cy - box.top - (fy - box.top) * scale
    const frame: Keyframe = { offset: t, transform: `translate(${tx}px, ${ty}px) scale(${scale})` }
    if (opacityAt) frame.opacity = opacityAt(t)
    frames.push(frame)
  }
  return frames
}

// Plays the hand-off. On return the dialog is fully shown and the splash is hidden.
export async function playSplashToDialog({ splash, content, overlay, logo }: IHandoffElements) {
  // the splash artwork: an inline SVG since 12/23 (splash/inline-splash.py), so its parts can animate on their own
  const splashArt = splash.querySelector<SVGSVGElement>(".splash-container .splash-art")
  const container = splash.querySelector<HTMLElement>(".splash-container")
  if (!splashArt || !container) {
    hideSplashScreen()
    return
  }

  // where each part starts (on the splash) and lands (in the dialog's logo), in layout pixels
  const box = splashArt.getBoundingClientRect()
  const rectOf = (root: Element, id: string) => root.querySelector(`#${id}`)?.getBoundingClientRect()
  const animations: Animation[] = []
  const flyers: HTMLElement[] = []
  const paths: Record<string, [DOMRect, DOMRect]> = {}
  const delays: Record<string, number> = {}
  kFlyingParts.forEach(part => {
    const from = rectOf(splashArt, `splash-${part}`)
    const to = rectOf(logo, `logo-${part}`)
    if (!from) return
    const flyer = makeFlyer(splashArt, box, [`splash-${part}`])
    flyers.push(flyer)
    const delay = delays[part] = kPartDelays[part] ?? 0
    if (to) {
      paths[part] = [from, to]
      const shape = kPathShapes[part] ?? { shape: "s", bow: 0.2 }
      animations.push(flyer.animate(pathKeyframes(box, from, to, shape), { delay, duration: kFlightMs, fill: "both" }))
    } else {
      // no match in the dialog's logo: fade out in place
      animations.push(flyer.animate([{ opacity: 1 }, { opacity: 0, offset: kFadeOutBy }, { opacity: 0 }],
        { delay, duration: kFlightMs, fill: "both" }))
    }
  })
  // the tagline: along the wordmark's path, gone by halfway
  if (rectOf(splashArt, `splash-${kFadingPart}`)) {
    const flyer = makeFlyer(splashArt, box, [`splash-${kFadingPart}`])
    flyers.push(flyer)
    const fade = (t: number) => Math.max(0, 1 - t / kFadeOutBy)
    const follow = paths[kFadingPartFollows]
    animations.push(flyer.animate(
      follow
        ? pathKeyframes(box, follow[0], follow[1], kPathShapes[kFadingPartFollows], fade)
        : [{ opacity: 1 }, { opacity: 0, offset: kFadeOutBy }],
      { delay: delays[kFadingPartFollows] ?? 0, duration: kFlightMs, fill: "both" }))
  }
  // the splash's white card stays put and fades as the dialog fades in around the flying parts
  const card = makeFlyer(splashArt, box, ["splash-Back"])
  flyers.push(card)
  animations.push(card.animate([{ opacity: 1 }, { opacity: 0 }],
    { delay: kDialogDelayMs, duration: kDialogFadeMs, easing: "ease-out", fill: "both" }))
  // flyers are appended in order, so the card is on top: put it underneath
  document.body.insertBefore(card, flyers[0])

  // hide the originals: the flyers stand in for them
  container.style.visibility = "hidden"
  logo.style.visibility = "hidden"
  content.style.visibility = "visible"
  // The two scrims are the same color (intro-dialog.scss), so swap them in one frame rather than cross-fading:
  // two half-faded copies of a translucent layer would let the backdrop lighten mid-way.
  if (overlay) overlay.style.visibility = "visible"
  splash.style.visibility = "hidden"

  animations.push(content.animate([
    { opacity: 0, transform: "scale(0.97)" },
    { opacity: 1, transform: "scale(1)" }
  ], { delay: kDialogDelayMs, duration: kDialogFadeMs, easing: "ease-out", fill: "both" }))
  await Promise.all(animations.map(a => a.finished.catch(() => undefined)))

  // land: the real logo takes over, the stand-ins go, and the splash is hidden as CODAP would
  logo.style.visibility = ""
  flyers.forEach(f => f.remove())
  hideSplashScreen()
  splash.style.visibility = ""
  container.style.visibility = ""
  animations.forEach(a => a.cancel())
  // content and overlay keep their inline "visible": it outlasts the dialog's handoff-pending class, which hid them
  // until the animation began and goes away on the dialog's next render
}
