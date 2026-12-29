// PROTOTYPE (Mike 12/29): expand/collapse for the map Layers palette's layers and their sections (brief item 1).
//
// Rules:
//  - A layer row and an expandable section row open and close their contents. The WHOLE row is the target (with hover
//    and pressed states), except the checkbox square, which still shows/hides the layer or section on the map.
//  - Accordion at each level: opening a layer collapses the previously open layer; opening a section collapses the
//    previously open section in that layer.
//  - When the palette first opens, the TOP layer (the first after Map) is open (Mike 12/29); within each layer, its
//    last CHECKED section. After that, whatever is added opens first: a layer added later opens (and collapses the
//    open one).
//  - A section is expandable whether it is checked or not (Mike 12/29): checking it opens it (collapsing the open one);
//    unchecking it leaves it as it is, its contents shown disabled, as CODAP draws them when the section is off.
//  - Unchecking a LAYER disables everything under its row (Mike 12/29): its sections are inert (no clicks, no Tab
//    stops) and drawn at CODAP's disabled 35%. The layer row itself still opens and closes, so you can look inside.
//  - Sections with nothing under their checkbox (Grid, Connecting Lines, Pins) get no disclosure.
//  - The open/closed state survives closing and reopening the palette (kept per map tile, for the session).
//
// The row's disclosure button is a real <button> (aria-expanded; Enter/Space) stretched over the row with ::before,
// so the checkbox square, raised above it, stays its own control: no interactive element is nested in another.

import { clsx } from "clsx"
import { createContext, ReactNode, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from "react"

interface IDisclosureState {
  openLayer: string | null
  openSection: Record<string, string | null>  // by layer id
  initializedLayers: Set<string>               // layers whose starting section has been chosen
  seenLayers: Set<string>                      // to notice a layer added while the palette exists
}

// kept per map tile so the state survives the palette closing and reopening
const sStateByTile = new Map<string, IDisclosureState>()

interface IDisclosureContext {
  isLayerOpen: (layerId: string) => boolean
  isSectionOpen: (layerId: string, key: string) => boolean
  toggleLayer: (layerId: string) => void
  toggleSection: (layerId: string, key: string) => void
  registerSection: (layerId: string, key: string, checked: boolean) => void
  sectionCheckedChanged: (layerId: string, key: string, checked: boolean) => void
}

const DisclosureContext = createContext<IDisclosureContext | null>(null)

interface IProviderProps {
  tileId: string
  layerIds: string[]
  children: ReactNode
}

export function LayerDisclosureProvider({ tileId, layerIds, children }: IProviderProps) {
  const [state, setState] = useState<IDisclosureState>(() => sStateByTile.get(tileId) ?? {
    openLayer: layerIds[0] ?? null,                    // the top layer starts open
    openSection: {},
    initializedLayers: new Set(),
    seenLayers: new Set(layerIds)
  })
  // registrations during the first commit decide each layer's starting section (last checked wins)
  const pendingInit = useRef(new Map<string, string>())

  useEffect(() => { sStateByTile.set(tileId, state) }, [state, tileId])

  // Mike 12/29: the palette appears with its open layer and section already open -- no slide. Until the starting
  // sections have settled (two frames), the map-inspector.scss slide is off; after that, opening and closing slide.
  useLayoutEffect(() => {
    document.body.setAttribute("data-layers-palette-settling", "")
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => document.body.removeAttribute("data-layers-palette-settling"))
    })
    return () => {
      cancelAnimationFrame(frame)
      document.body.removeAttribute("data-layers-palette-settling")
    }
  }, [])

  // after the children's mount effects: settle the starting sections. Layout effects (here and in the rows'
  // registration), so the palette's first paint already has them open (Mike 12/29: no slide, no flash).
  useLayoutEffect(() => {
    if (pendingInit.current.size === 0 && layerIds.every(id => state.initializedLayers.has(id))) return
    setState(s => {
      const openSection = { ...s.openSection }
      const initializedLayers = new Set(s.initializedLayers)
      layerIds.forEach(id => {
        if (!initializedLayers.has(id)) {
          openSection[id] = pendingInit.current.get(id) ?? null
          initializedLayers.add(id)
        }
      })
      pendingInit.current.clear()
      return { ...s, openSection, initializedLayers }
    })
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layerIds.join(",")])

  // a layer added while the palette exists opens, collapsing the open one
  useEffect(() => {
    const added = layerIds.filter(id => !state.seenLayers.has(id))
    if (added.length === 0) return
    setState(s => ({ ...s, openLayer: added[added.length - 1], seenLayers: new Set([...s.seenLayers, ...added]) }))
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layerIds.join(",")])

  const registerSection = useCallback((layerId: string, key: string, checked: boolean) => {
    if (checked && !state.initializedLayers.has(layerId)) pendingInit.current.set(layerId, key)
  }, [state.initializedLayers])

  const toggleLayer = useCallback((layerId: string) => {
    setState(s => ({ ...s, openLayer: s.openLayer === layerId ? null : layerId }))
  }, [])

  const toggleSection = useCallback((layerId: string, key: string) => {
    setState(s => ({
      ...s, openSection: { ...s.openSection, [layerId]: s.openSection[layerId] === key ? null : key }
    }))
  }, [])

  const sectionCheckedChanged = useCallback((layerId: string, key: string, checked: boolean) => {
    setState(s => {
      // unchecking leaves the section open or closed as it was (Mike 12/29)
      return checked ? { ...s, openLayer: layerId, openSection: { ...s.openSection, [layerId]: key } } : s
    })
  }, [])

  const value: IDisclosureContext = {
    isLayerOpen: layerId => state.openLayer === layerId,
    isSectionOpen: (layerId, key) => state.openSection[layerId] === key,
    toggleLayer, toggleSection, registerSection, sectionCheckedChanged
  }
  return <DisclosureContext.Provider value={value}>{children}</DisclosureContext.Provider>
}

interface IRowProps {
  layerId: string
  // a section's key ("points", "hot-spot"); omitted for the layer's own row
  sectionKey?: string
  // a section's checkbox state; checking it opens it
  checked?: boolean
  // the row's name, for the disclosure button's accessible name
  label: string
  // false for a layer with nothing under its row (a pins layer): no disclosure
  hasContent?: boolean
  // a layer row only: the layer is unchecked, so everything under its row is disabled
  contentsDisabled?: boolean
  children: ReactNode   // the row's PaletteCheckbox
}

export function DisclosureRow({ layerId, sectionKey, checked = false, label, hasContent = true,
  contentsDisabled = false, children }: IRowProps) {
  const ctx = useContext(DisclosureContext)
  const prevChecked = useRef(checked)
  const rowRef = useRef<HTMLDivElement>(null)

  // a layer row: mark its siblings (the layer's sections, rendered by CODAP's own components) inert while the layer
  // is unchecked. Runs after every render, since the sections under the row can change (e.g. hot spot added).
  useEffect(() => {
    const row = rowRef.current
    if (!row || sectionKey) return
    row.parentElement?.toggleAttribute("data-layer-disabled", contentsDisabled)
    Array.from(row.parentElement?.children ?? []).forEach(el => {
      if (el !== row) el.toggleAttribute("inert", contentsDisabled)
    })
  })

  useLayoutEffect(() => {
    if (ctx && sectionKey) ctx.registerSection(layerId, sectionKey, checked)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (prevChecked.current === checked) return
    prevChecked.current = checked
    if (ctx && sectionKey) ctx.sectionCheckedChanged(layerId, sectionKey, checked)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [checked])

  // outside the map's Layers palette (e.g. the graph), no disclosure
  if (!ctx) return <>{children}</>

  const isLayer = !sectionKey
  const expandable = hasContent
  const expanded = isLayer ? ctx.isLayerOpen(layerId) : ctx.isSectionOpen(layerId, sectionKey)
  const toggle = () => isLayer ? ctx.toggleLayer(layerId) : ctx.toggleSection(layerId, sectionKey)

  return (
    <div className={clsx("disclosure-row", isLayer ? "layer-row" : "section-row", { expandable })}
      data-expanded={String(expanded)} ref={rowRef}>
      {children}
      {expandable &&
        <button aria-expanded={expanded} aria-label={`${label} settings`} className="disclosure-toggle"
          onClick={toggle} type="button">
          <span aria-hidden="true" className="disclosure-caret"/>
        </button>
      }
    </div>
  )
}
