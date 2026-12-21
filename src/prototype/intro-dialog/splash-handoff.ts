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
function splashMinMs() {
  const param = new URLSearchParams(window.location.search).get("splashMin")
  const seconds = param != null && param !== "" && isFinite(Number(param)) ? Number(param) : kSplashMinSeconds
  return Math.max(0, seconds) * 1000
}

// The CODAP logo mark (the four-panel square) in each image, measured from the images' pixels (12/21):
//   codap-splash-screen.png (596×200): columns 0–142, rows 1–141 -> 143px wide, top at 1px
//   codap-about-screen.png  (813×299): columns 0–297, rows 0–298 -> 298px wide, top at 0px
// The animation lines the two marks up, so the logo square never jumps while the wordmarks cross-fade.
const kSplashImageWidth = 596
const kSplashMarkWidth = 143
const kSplashMarkTop = 1
const kAboutImageWidth = 813
const kAboutMarkWidth = 298

// timing (ms)
const kFlightMs = 650
const kDialogDelayMs = 250
const kDialogFadeMs = 400
const kEaseInOut = "cubic-bezier(0.65, 0, 0.35, 1)"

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
    fallbackTimer = window.setTimeout(() => { if (!claimed) hideSplashScreen() }, kClaimWaitMs)
  }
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
  logo: HTMLImageElement        // the dialog's logo
}

// Plays the hand-off. On return the dialog is fully shown and the splash is hidden.
export async function playSplashToDialog({ splash, content, overlay, logo }: IHandoffElements) {
  const splashImg = splash.querySelector<HTMLImageElement>(".splash-container img")
  const container = splash.querySelector<HTMLElement>(".splash-container")
  if (!splashImg || !container) {
    hideSplashScreen()
    return
  }
  await logo.decode().catch(() => undefined)

  // where the logo starts (the splash image) and lands (the dialog's logo), in layout pixels
  const src = splashImg.getBoundingClientRect()
  const dst = logo.getBoundingClientRect()
  const srcScale = src.width / kSplashImageWidth
  const srcMark = kSplashMarkWidth * srcScale
  const dstMark = kAboutMarkWidth * (dst.width / kAboutImageWidth)
  const scale = dstMark / srcMark
  const markTop = kSplashMarkTop * srcScale

  // the flying logo: the splash image with the dialog's logo stacked on it, their marks lined up
  const flyer = document.createElement("div")
  Object.assign(flyer.style, {
    height: `${src.height}px`, left: `${src.left}px`, pointerEvents: "none", position: "fixed",
    top: `${src.top}px`, transformOrigin: "0 0", width: `${src.width}px`, zIndex: "2000"
  })
  const splashCopy = new Image()
  splashCopy.src = splashImg.src
  Object.assign(splashCopy.style, { display: "block", height: `${src.height}px`, width: `${src.width}px` })
  const logoCopy = new Image()
  logoCopy.src = logo.src
  Object.assign(logoCopy.style, {
    left: "0", opacity: "0", position: "absolute", top: `${markTop}px`,
    width: `${kAboutImageWidth * srcMark / kAboutMarkWidth}px`
  })
  flyer.append(splashCopy, logoCopy)
  document.body.append(flyer)

  // hide the originals: the flyer stands in for both
  container.style.visibility = "hidden"
  logo.style.visibility = "hidden"
  content.style.visibility = "visible"
  // The two scrims are the same color (intro-dialog.scss), so swap them in one frame rather than cross-fading:
  // two half-faded copies of a translucent layer would let the backdrop lighten mid-way.
  if (overlay) overlay.style.visibility = "visible"
  splash.style.visibility = "hidden"

  const tx = dst.left - src.left
  const ty = dst.top - src.top - markTop * scale
  const animations = [
    flyer.animate([
      { transform: "translate(0, 0) scale(1)" },
      { transform: `translate(${tx}px, ${ty}px) scale(${scale})` }
    ], { duration: kFlightMs, easing: kEaseInOut, fill: "both" }),
    splashCopy.animate([{ opacity: 1, offset: 0 }, { opacity: 1, offset: 0.15 }, { opacity: 0, offset: 0.55 }],
      { duration: kFlightMs, fill: "both" }),
    logoCopy.animate([{ opacity: 0, offset: 0 }, { opacity: 0, offset: 0.15 }, { opacity: 1, offset: 0.55 }],
      { duration: kFlightMs, fill: "both" }),
    content.animate([
      { opacity: 0, transform: "scale(0.97)" },
      { opacity: 1, transform: "scale(1)" }
    ], { delay: kDialogDelayMs, duration: kDialogFadeMs, easing: "ease-out", fill: "both" })
  ]
  await Promise.all(animations.map(a => a.finished.catch(() => undefined)))

  // land: the real logo takes over, the stand-ins go, and the splash is hidden as CODAP would
  logo.style.visibility = ""
  flyer.remove()
  hideSplashScreen()
  splash.style.visibility = ""
  container.style.visibility = ""
  animations.forEach(a => a.cancel())
  // content and overlay keep their inline "visible": it outlasts the dialog's handoff-pending class, which hid them
  // until the animation began and goes away on the dialog's next render
}
