// PROTOTYPE scaffolding for the slider redesign -- never merged into CODAP.
//
// Opening CODAP with no document in the URL loads the Four Seals example and adds two sliders:
//   "current (old) design" -- the original slider (components/slider), kept untouched for reference
//   "new Variable Slider"  -- the copy we redesign (components/slider-new); its title follows its type
//   a second new slider, v1.3, below it -- the same tile with end zones on the split thumb (sliderModel.endZones)
// Four Seals is read-only, so every reload starts from this same state.

const kPrototypeHash = "#file=examples:Four%20Seals"

// Must run before CODAP parses the URL, so index.tsx imports this module first.
export const isPrototypeStart = !window.location.hash || window.location.hash === kPrototypeHash
if (isPrototypeStart) {
  const url = new URL(window.location.href)
  // reloading a read-only example shouldn't ask about unsaved changes
  url.searchParams.set("suppressUnsavedWarning", "")
  // skip the "Welcome to CODAP" dialog
  url.searchParams.set("noEntryModal", "")
  url.hash = kPrototypeHash
  window.history.replaceState(null, "", url.toString())
}

let didAddSliders = false

// Called once the opened document is in place (see lib/cfm/handle-cfm-event.ts).
export async function addPrototypeSliders() {
  if (!isPrototypeStart || didAddSliders) return
  didAddSliders = true

  // imported lazily so this module stays free of app dependencies when index.tsx loads it first
  const { appState } = await import("../models/app-state")
  const { createDefaultTileOfType } = await import("../models/codap/add-default-content")
  const { withoutUndo } = await import("../models/history/without-undo")
  const { kSliderTileType } = await import("../components/slider/slider-defs")
  const { kSliderTileType: kSliderNewTileType } = await import("../components/slider-new/slider-defs")
  const { isSliderModel } = await import("../components/slider-new/slider-model")
  const { kSliderTypeLabels } = await import("../components/slider-new/slider-types")
  // the new slider is as wide as its widest range readout needs (see slider-registration.ts)
  const { kSliderDefaultWidth } = await import("../components/slider-new/slider-registration")
  const { reaction } = await import("mobx")

  const content = appState.document.content
  const row = content?.getRowByIndex(0)
  if (!content || !row) return

  // the design options box at the bottom right of the workspace
  const { mountPrototypeOptions, mountTileOptions } = await import("../components/slider-new/prototype-options-panel")
  mountPrototypeOptions()

  // a new slider's title names its type ("new Variable Slider - ...") and follows it when the type changes
  // in Config. The versions and dates live here -- update them with each round of changes.
  const titleFor = (version: string) => (typeLabel: string) => `new ${typeLabel} Slider - ${version}`
  const v12Title = titleFor("v1.2.1, updated: 12/02/26")
  // v1.3: the split thumb gets end zones
  const v13Title = titleFor("v1.3, updated: 12/01/26")

  // to the right of Four Seals' tiles, which end at x = 715
  const sliders = [
    { type: kSliderTileType, title: v12Title, oldTitle: "current (old) design", y: 5 },
    // below the old slider (98px tall) with a 10px gap
    { type: kSliderNewTileType, title: v12Title, y: 113, width: kSliderDefaultWidth },
    // below the v1.2 slider (147px tall as a Variable slider) with a 10px gap
    { type: kSliderNewTileType, title: v13Title, y: 270, width: kSliderDefaultWidth, endZones: true }
  ]
  // the v1.2.1 tile gets its own options box beside it (Split Thumb Chevron)
  let v121TileId: string | undefined
  content.applyModelChange(() => {
    withoutUndo({ noDirty: true, suppressWarning: true })
    sliders.forEach(({ type, title: newSliderTitle, oldTitle, y, width = 400, endZones = false }) => {
      const tile = createDefaultTileOfType(type)
      if (!tile) return
      tile.setUserTitle(oldTitle ?? newSliderTitle(kSliderTypeLabels.variable))
      content.insertTileInRow(tile, row, { x: 735, y, width })

      const sliderModel = tile.content
      if (type !== kSliderNewTileType || !isSliderModel(sliderModel)) return
      // the model defaults to end zones (v1.3); the v1.2 tile turns them off
      sliderModel.setEndZones(endZones)
      if (!endZones) v121TileId = tile.id
      reaction(
        () => sliderModel.sliderType,
        (sliderType, prevType) => {
          // leave a title someone has typed alone
          if (tile.title !== newSliderTitle(kSliderTypeLabels[prevType])) return
          tile.applyModelChange(() => {
            withoutUndo({ noDirty: true, suppressWarning: true })
            tile.setUserTitle(newSliderTitle(kSliderTypeLabels[sliderType]))
          })
        }
      )
    })
  })
  if (v121TileId) {
    mountTileOptions(v121TileId)
    // start with the v1.2.1 tile selected, so its inspector buttons show (Mike, 2026-12-02)
    const { uiState } = await import("../models/ui-state")
    uiState.setFocusedTile(v121TileId)
  }
}
