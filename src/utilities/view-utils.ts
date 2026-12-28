import {
  kCodapTileClass, kCodapTileContainerClass, kDefaultTileHeight, kDefaultTileWidth,
  kStandaloneTileClass, kTitleBarHeight
} from "../components/constants"

const kCodapAppHeader = 120
export const kGap = 5 // Also used to increment during search

export const getPositionOfNewComponent = (componentSize: { width?: number, height?: number }, iPosition = "top") => {
  // note that this will only work when the document content is a single FreeTileRow
  const parentEl = document.getElementsByClassName(kCodapTileContainerClass)
  if (!parentEl?.[0]) return { x: 100, y: 100 }
  const viewportLeft = parentEl[0].scrollLeft
  const viewportTop = parentEl[0].scrollTop
  const viewportWidth = parentEl[0].clientWidth
  const viewportHeight = parentEl[0].clientHeight
  const viewportBottom = viewportTop + viewportHeight
  const viewportRight = viewportLeft + viewportWidth
  const existingEls = document.querySelectorAll(`.${kCodapTileClass}:not(.${kStandaloneTileClass})`)
  const existingRects = Array.from(existingEls).map(el => el.getBoundingClientRect())
    .map(rect => ({ height: rect.height, width: rect.width, x: rect.x + viewportLeft, y: rect.y + viewportTop }))
  const componentWidth = componentSize.width || kDefaultTileWidth
  const componentHeight = componentSize.height ? (componentSize.height + kTitleBarHeight) : kDefaultTileHeight

  const iOffset = { x: 0, y: 0 }
  const initialX = kGap + viewportLeft + iOffset.x
  const tStartAtBottom = (iPosition === 'bottom')
  const initialY = (tStartAtBottom ? viewportBottom - componentHeight - kGap : viewportTop + kGap) + iOffset.y

  const findEmptyLocationForRect = () => {
    let componentPosition = { x: initialX, y: initialY }
    let tSuccess = false

    const intersectRect = (
      r1: {x: number, y: number, width: number, height: number},
      r2: {x: number, y: number, width: number, height: number}
    ) => {
      const tRes = (!isNaN(r1.x) && !isNaN(r1.y)) && !(r2.x > r1.x + r1.width ||
          r2.x + r2.width < r1.x ||
          r2.y > r1.y + r1.height + kGap ||
          r2.y + r2.height < r1.y - kGap)
      return tRes
    }

    /*  intersects - Iterate through iViews, returning true for the first view
    that intersects iItemRect placed at the given location, false
    if none intersect.
    */
    const intersects = (iTopLeft: {x: number, y: number}) => {
      return !existingRects.every(rect => {
        return !intersectRect(rect, {
          x: iTopLeft.x,
          y: iTopLeft.y + kCodapAppHeader,
          width: componentWidth,
          height: componentHeight
        })
      })
    }

    const onTopOfViewRectTopLeft = (iTopLeft: {x: number, y: number}) => {
      return !existingRects.every(rect => {
        const testY = iTopLeft.y + kCodapAppHeader
        // It's "on top of" if testY is within ±kGap of rect's y coord
        return !(iTopLeft.x === rect.x && (testY >= rect.y - kGap && testY <= rect.y + kGap))
      })
    }

    // If there are no other views or reserved areas, simply return the initial
    // candidate.
    if (existingRects.length === 0) {
      return componentPosition
    }

    // Work our way through the visible portion of the document
    while (
      !tSuccess && (componentPosition.y + componentHeight < viewportBottom) && componentPosition.y >= iOffset.y + kGap
    ) {
      componentPosition.x = initialX
      // left to right, making sure we got through at least once
      while (!tSuccess) {
        // Positioned at tLoc, does the item rect intersect any view rects?
        if (intersects(componentPosition)) {
          componentPosition.x += kGap
          if (componentPosition.x + componentWidth > iOffset.x + viewportRight)
            { break }
        }
        else {
          tSuccess = true
        }
      }
      !tSuccess && (componentPosition.y += (tStartAtBottom ? -kGap : kGap))
    }

    if (!tSuccess) {
      // Choose a location that will center the item rect in the container
      componentPosition = {
        x: iOffset.x + viewportLeft + Math.max(kGap, Math.round((viewportWidth - componentWidth) / 2)),
        y: iOffset.y + viewportTop + Math.max(kGap, Math.round((viewportHeight - componentHeight) / 2))
      }
      // Adjust down and to the right until the componentPosition is not on top of the upper-right corner of a view rect
      while (!tSuccess) {
        if (!onTopOfViewRectTopLeft(componentPosition)) {
          tSuccess = true
        } else {
          componentPosition = { x: componentPosition.x + kGap, y: componentPosition.y + kTitleBarHeight }
        }
      }
    }
    return componentPosition
  }

  const nLoc = findEmptyLocationForRect()
  return nLoc
}

export const isWithinBounds = (panelRight: number, palette: HTMLDivElement | null) => {
  if (!palette) return false
  const paletteRect = palette.getBoundingClientRect()
  const viewportEl = palette.closest(".tile-row")
  if (!viewportEl) return false
  const viewportRect = viewportEl.getBoundingClientRect()
  return (panelRight + paletteRect.width + 10) < viewportRect.right
}

interface IPaletteTopPositionArgs {
  // screen top of the inspector panel, which the palette is positioned relative to
  panelTop: number
  paletteHeight: number
  // vertical midpoint of the palette's pointer, relative to the panel's top
  pointerMid: number
  // screen top of the area the palette must stay within, e.g. the bottom of the app header
  minTop?: number
  // screen bottom of the area the palette must stay within
  maxBottom?: number
}

/**
 * Returns the palette's top relative to the inspector panel's top. The palette is centered on its
 * pointer, but is kept between `minTop` and `maxBottom`, favoring `minTop` if it doesn't fit. Every
 * input is independent of the palette's current position, so re-rendering with the result applied
 * gives the same result.
 */
export const getPaletteTopPosition = ({
  panelTop, paletteHeight, pointerMid, minTop = kCodapAppHeader, maxBottom = Infinity
}: IPaletteTopPositionArgs) => {
  const centeredTop = pointerMid - paletteHeight / 2
  const minAllowedTop = minTop + kGap - panelTop
  const maxAllowedTop = maxBottom - kGap - paletteHeight - panelTop
  return Math.max(Math.min(centeredTop, maxAllowedTop), minAllowedTop)
}
