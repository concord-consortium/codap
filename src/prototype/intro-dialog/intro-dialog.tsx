// PROTOTYPE (never merged): the CODAP intro dialog.
//
// One startup dialog that replaces today's chain of three (About dialog's welcome view -> "What would you like to
// do?" -> the CFM Open dialog). It has three paths:
//   1. New document: closes the dialog, leaving the blank document CODAP already made.
//   2. Open a document: switches THIS dialog to a "providers" view (this computer, Google Drive, a partner's
//      storage), with a Back button to the first view.
//   3. Explore Examples: six categories of cards; one click opens the document or plugin.
// It is rendered where App rendered the UserEntryModal, inside the same drop overlay, so dropping a file
// anywhere on the window while it's open still imports the file.
import { Modal, ModalBody, ModalContent, ModalFooter, ModalHeader, ModalOverlay } from "@chakra-ui/react"
import { clsx } from "clsx"
import { observer } from "mobx-react-lite"
import React, { RefObject, useEffect, useLayoutEffect, useRef, useState } from "react"
// Mike's dialog logo (12/23; was ../../assets/codap-about-screen.png), from splash/modal-logo.svg via inline-splash.py
import ModalLogo from "./splash/modal-logo.nosvgo.svg"
import InfoIcon from "./info-icon.svg"
import { introPartnerState } from "./intro-dialog-menu"
// CODAP's File-menu icons (the CFM menu uses the same files)
import FileNewIcon from "../../assets/cfm/file-new-icon.nosvgr.svg"
import FileOpenIcon from "../../assets/cfm/file-open-icon.nosvgr.svg"
import FileExploreExamplesIcon from "../../assets/cfm/file-explore-examples-icon.nosvgr.svg"
import GuideIcon from "../../assets/icons/icon-guide.svg"
import GraphIcon from "../../assets/icons/icon-graph.svg"
import MapIcon from "../../assets/icons/icon-map.svg"
import PluginsIcon from "../../assets/icons/icon-plugins.svg"
import SliderIcon from "../../assets/icons/icon-slider.svg"
import CloseModalIcon from "./close-modal-icon.svg"
// after every link that opens another site in a new tab (Mike, 12/23)
import { OpenLinkText } from "./open-link-text"
import ChevronIcon from "../../assets/icons/arrow.svg"
import BiologyLabImage from "./images/BiologyLab.png"
import ChemistryLabImage from "./images/ChemistryLab.png"
import DuckPondImage from "./images/DuckPond.png"
import EarthScienceLabImage from "./images/EarthScienceLab.png"
import FourSealsImage from "./images/FourSeals.png"
import GettingStarted1Image from "./images/GettingStarted1.png"
import GettingStarted2Image from "./images/GettingStarted2.png"
import MammalsImage from "./images/Mammals.gif"
import MapDataImage from "./images/MapData.png"
import NASAEarthAirandWaterImage from "./images/NASAEarthAirandWater.gif"
import NetLogoWebImage from "./images/NetLogoWeb.png"
import ParachuteFrames from "./images/Parachute-frames.png"
import PhETImage from "./images/PhET.gif"
import RollerCoastersImage from "./images/RollerCoasters.gif"
import ScramblerImage from "./images/Scrambler.png"
import TransformersImage from "./images/Transformers.png"
import { PluginMenuConfig } from "../../components/tool-shelf/plugin-config-types"
import { claimSplash, isSplashShowing, playSplashToDialog, prefersReducedMotion } from "./splash-handoff"
import _standardPlugins from "../../components/tool-shelf/standard-plugins.json"
import { kWebViewTileType } from "../../components/web-view/web-view-defs"
import { isWebViewModel } from "../../components/web-view/web-view-model"
import { processWebViewUrl } from "../../components/web-view/web-view-utils"
import { codapResourcesUrl, kRootPluginsUrl } from "../../constants"
import { useCfmContext } from "../../hooks/use-cfm-context"
import { useDocumentContent } from "../../hooks/use-document-content"
import { uiState } from "../../models/ui-state"
import { canParseUrl } from "../../utilities/urls"
import {
  IIntroCategory, IIntroItem, IntroCategoryId, kIntroCategories, kIntroPartnerCategories, kIntroHelpUrl,
  introSeeMoreUrl
} from "./intro-dialog-content"

import "../../components/codap-modal-v3.scss"
import "./intro-dialog.scss"

type SvgIcon = React.FC<React.SVGProps<SVGSVGElement>>

const kCategoryIcons: Record<IntroCategoryId, SvgIcon> = {
  "getting-started": GuideIcon,
  "data-on-maps": MapIcon,
  "statistics-math": GraphIcon,
  "science-simulations": SliderIcon,
  "extending-codap": PluginsIcon,
  // the partner tabs use Statistics/Math's icon (Mike, 12/25; was CODAP's layers icon), until a partner brings its own
  "partner-1": GraphIcon,
  "partner-2": GraphIcon
}

const standardPlugins = (_standardPlugins as PluginMenuConfig).flatMap(group => group.plugins)

interface IProps {
  isOpen: boolean
  onClose: () => void
  onFileChosen: (file: File) => void
  containerRef?: RefObject<HTMLElement>
  // true once File > "Explore examples…" has reopened the dialog (intro-dialog-menu.ts)
  openedFromMenu?: boolean
}

type IntroView = "home" | "open"

// PROTOTYPE SWITCH (Mike, 12/20): how "Explore Examples" is laid out.
//   "tabs":    the category description sits above the cards, and the cards sit loose beside the tabs
//   "palette": the cards sit in a panel styled like CODAP's inspector palettes (inspector-panel.scss), with the
//              category in its header and a pointer aimed at the selected tab
// Palette is the default (Mike, 12/21), chosen with the prototype panel's switch.
type IntroLayout = "tabs" | "palette"

// PROTOTYPE SWITCH, partner logo (Mike, 12/25): a stand-in for a partner's logo beside ours, off by default. With it
// on, the tagline moves from the logo row into the header.
//
// A reload puts both switches back to their defaults (Mike, 12/25; they were kept in the URL, ?introLayout=tabs and
// ?introPartnerLogo). Those parameters are cleared from the address if an old link still has them.
const kIntroOldParams = ["introLayout", "introPartnerLogo"]
const kIntroTagline = "Explore, analyze, and visualize data right in your browser"

// the dialog's total height (Mike, 12/18): fits a school Chromebook's 609px viewport with 10px above and below
const kIntroDialogHeight = 589

// an observer: the partner switch lives in introPartnerState, shared with the About dialog
export const IntroDialog = observer(function IntroDialog(
  { isOpen, onClose, onFileChosen, containerRef, openedFromMenu }: IProps
) {
  const cfm = useCfmContext()
  const documentContent = useDocumentContent()
  const [view, setView] = useState<IntroView>("home")
  const [categoryId, setCategoryId] = useState<IntroCategoryId>("getting-started")
  // The Layout switch is gone from the prototype panel (Mike, 12/25: Palette only); the Tabs layout's code stays.
  // To see it again, start this at "tabs".
  const [layout] = useState<IntroLayout>("palette")
  const partnerLogo = introPartnerState.on
  // with the partner switch on, the partner's tabs follow ours; turning it off while one is selected goes back to
  // Getting Started
  const categories = partnerLogo ? [...kIntroCategories, ...kIntroPartnerCategories] : kIntroCategories
  // the switch is in the prototype panel (intro-prototype-panel.tsx), which is always mounted
  useEffect(() => {
    if (!partnerLogo && categoryId.startsWith("partner-")) setCategoryId("getting-started")
  }, [partnerLogo, categoryId])
  useEffect(() => {
    const url = new URL(window.location.href)
    if (!kIntroOldParams.some(p => url.searchParams.has(p))) return
    kIntroOldParams.forEach(p => url.searchParams.delete(p))
    window.history.replaceState(window.history.state, "", url.toString())
  }, [])
  const openButtonRef = useRef<HTMLButtonElement>(null)
  const closeButtonRef = useRef<HTMLButtonElement>(null)
  // focus starts on "New document" (Mike, 12/21; was the selected category tab)
  const newButtonRef = useRef<HTMLButtonElement>(null)
  // the selected category tab: the palette layout aims its pointer at it
  const selectedTabRef = useRef<HTMLDivElement>(null)
  const pendingFocusRef = useRef<RefObject<HTMLElement>>()

  // Loading screen -> dialog hand-off (splash-handoff.ts, Mike 12/21). If CODAP's splash is up when the dialog first
  // opens, the dialog stays hidden (handoff-pending) until CODAP is ready, then the splash animates into it.
  const [handoff, setHandoff] = useState(() => isOpen && isSplashShowing())
  const contentRef = useRef<HTMLElement>(null)
  const overlayRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!handoff) return
    let cancelled = false
    const done = () => {
      if (!cancelled) setHandoff(false)
    }
    ;(async () => {
      const splash = await claimSplash()
      // the dialog is portaled, so its elements can take a frame or two to exist
      for (let i = 0; i < 60 && !contentRef.current; i++) {
        await new Promise(resolve => requestAnimationFrame(resolve))
      }
      const content = contentRef.current
      const logo = content?.querySelector<SVGSVGElement>(".intro-dialog-logo")
      if (splash && content && logo && !prefersReducedMotion()) {
        await playSplashToDialog({ splash, content, overlay: overlayRef.current, logo })
      } else if (splash) {
        splash.style.display = "none" // reduced motion, or nothing to animate: straight to the dialog
      }
      done()
    })()
    return () => { cancelled = true }
  }, [handoff])

  // Once the hand-off ends and the dialog is visible, put focus where Chakra's initialFocusRef would have: the dialog
  // was hidden when Chakra tried, and a hidden button can't take focus.
  const wasHandoffRef = useRef(handoff)
  useEffect(() => {
    if (wasHandoffRef.current && !handoff) newButtonRef.current?.focus()
    wasHandoffRef.current = handoff
  }, [handoff])

  // No focus ring on "New document" when the dialog opens (Mike, 12/21). The browser shows :focus-visible on that
  // automatic focus if the last input was a key press (e.g. a Cmd+R reload). The ring (and the focus fill) come back
  // at the first key press, or for good once focus leaves the button.
  const [hideInitialRing, setHideInitialRing] = useState(true)
  useEffect(() => {
    if (!isOpen) return
    setHideInitialRing(true)
    const showRing = () => setHideInitialRing(false)
    window.addEventListener("keydown", showRing, { capture: true, once: true })
    return () => window.removeEventListener("keydown", showRing, { capture: true })
  }, [isOpen])

  useEffect(() => {
    pendingFocusRef.current?.current?.focus()
    pendingFocusRef.current = undefined
  }, [view])

  function showView(newView: IntroView, focusTarget: RefObject<HTMLElement>) {
    pendingFocusRef.current = focusTarget
    setView(newView)
  }

  function openExampleDocument(item: IIntroItem) {
    if (!item.file || !cfm) return
    const url = codapResourcesUrl(`example-documents/documents/${item.file}`)
    onClose()
    // reopened from the File menu, a document may have unsaved changes: ask first, as File > Open does
    if (cfm.client.state.dirty) {
      cfm.client.confirm("You have unsaved changes. Are you sure you want to open a new document?",
        () => cfm.client.openUrlFile(url))
    } else {
      cfm.client.openUrlFile(url)
    }
  }

  // At startup the empty document is already the new document, so "New document" just closes the dialog. Reopened
  // from the File menu, it starts a new one, as File > New does (which asks first if there are unsaved changes).
  function newDocument() {
    onClose()
    if (openedFromMenu) cfm?.client.newFileDialog()
  }

  // same as choosing the plugin from the Plugins menu (tool-shelf/plugins-button.tsx)
  function openPlugin(item: IIntroItem) {
    const pluginData = standardPlugins.find(p => p.title === item.plugin)
    if (!pluginData) return
    const { height, path, title: pluginTitle, width } = pluginData
    documentContent?.applyModelChange(() => {
      const url = canParseUrl(path) ? path : processWebViewUrl(`${kRootPluginsUrl}${path}`)
      const tile = documentContent?.createOrShowTile?.(kWebViewTileType, { height, width })
      if (isWebViewModel(tile?.content)) {
        pluginTitle && tile.setName(pluginTitle)
        tile.content.setUrl(url)
        tile.content.setPluginCandidate(true)
      }
    })
    onClose()
  }

  function handleItemClick(item: IIntroItem) {
    if (item.kind === "document") openExampleDocument(item)
    else if (item.kind === "plugin") openPlugin(item)
    // "coming-soon": nothing to open yet
  }

  const title = view === "home" ? "Welcome to CODAP" : "Open a document"
  // the tagline sits in the header, after a divider, when the partner logo takes its place in the logo row
  const headerTagline = view === "home" && partnerLogo

  return (
    <>
    <Modal isOpen={isOpen} onClose={onClose} isCentered closeOnOverlayClick={false} size="xs"
      initialFocusRef={newButtonRef} motionPreset={handoff ? "none" : "scale"}
      portalProps={containerRef ? { containerRef } : undefined}
    >
      <ModalOverlay ref={overlayRef} className={clsx({ "intro-dialog-handoff-pending": handoff })}/>
      <ModalContent ref={contentRef} className={clsx("intro-dialog", { "intro-dialog-handoff-pending": handoff })}
        data-testid="intro-dialog" w="960px" maxW="960px"
        h={`${kIntroDialogHeight}px`}>
        <div className="chakra-modal__header codap-modal-header-v3 intro-dialog-header">
          {/* the "Open a document" view's header starts with the "Open a document…" button's icon, as the About
              dialog's header starts with the info icon; its Back button is in the footer (Mike, 12/23) */}
          {view === "open" && <img className="intro-dialog-header-icon" src={FileOpenIcon} alt=""/>}
          <ModalHeader as="h2"
            className={clsx("codap-header-title-v3", { "with-icon": view === "open", "with-tagline": headerTagline })}
            p={0} flex={headerTagline ? "none" : "1"} boxShadow="none">
            {title}
          </ModalHeader>
          {headerTagline &&
            <>
              <span className="intro-dialog-header-divider" aria-hidden="true"/>
              <p className="intro-dialog-header-tagline">{kIntroTagline}</p>
            </>
          }
          <button type="button" ref={closeButtonRef} className="intro-dialog-close" aria-label="Close" onClick={onClose}
            data-testid="intro-dialog-close"
          >
            <CloseModalIcon aria-hidden="true" focusable="false"/>
          </button>
        </div>
        <ModalBody className="intro-dialog-body" p={0}>
          {/* The home view stays in the layout (hidden) under the open view, so the dialog keeps its size. */}
          <div className={clsx("intro-dialog-home", { hidden: view !== "home" })}>
            <HomeView
              layout={layout}
              partnerLogo={partnerLogo}
              categories={categories}
              categoryId={categoryId}
              onCategoryChange={setCategoryId}
              onNewDocument={newDocument}
              onShowOpen={() => showView("open", closeButtonRef)}
              onItemClick={handleItemClick}
              openButtonRef={openButtonRef}
              newButtonRef={newButtonRef}
              hideNewButtonRing={hideInitialRing}
              onNewButtonBlur={() => setHideInitialRing(false)}
              tabListRef={selectedTabRef}
            />
          </div>
          {view === "open" && <OpenView onFileChosen={onFileChosen} onClose={onClose}/>}
        </ModalBody>
        {/* No footer on the home view (Mike, 12/25): About & Terms of Use moved to the header, so the examples get the
            footer's 69px. The open view keeps one for Back, on the right like the Libraries Back (Mike, 12/24). */}
        {view === "open" &&
          <ModalFooter className="intro-dialog-footer">
            <button type="button" className="intro-dialog-action back" onClick={() => showView("home", openButtonRef)}
              data-testid="intro-dialog-back"
            >
              <ChevronIcon className="intro-dialog-back-chevron" aria-hidden="true" focusable="false"/>
              Back
            </button>
          </ModalFooter>
        }
      </ModalContent>
    </Modal>
    {/* the prototype panel moved to intro-prototype-panel.tsx, mounted by App so it's always on screen */}
    </>
  )
})

interface IHomeViewProps {
  layout: IntroLayout
  partnerLogo: boolean
  categories: IIntroCategory[]
  categoryId: IntroCategoryId
  onCategoryChange: (id: IntroCategoryId) => void
  onNewDocument: () => void
  onShowOpen: () => void
  onItemClick: (item: IIntroItem) => void
  openButtonRef: RefObject<HTMLButtonElement>
  newButtonRef: RefObject<HTMLButtonElement>
  hideNewButtonRing: boolean
  onNewButtonBlur: () => void
  tabListRef: RefObject<HTMLDivElement>
}

function HomeView({
  layout, partnerLogo, categories, categoryId, onCategoryChange, onNewDocument, onShowOpen, onItemClick, openButtonRef,
  newButtonRef, hideNewButtonRing, onNewButtonBlur,
  tabListRef
}: IHomeViewProps) {
  const category = categories.find(c => c.id === categoryId) ?? categories[0]
  const isPalette = layout === "palette"
  const CategoryIcon = kCategoryIcons[category.id]
  const paletteRef = useRef<HTMLDivElement>(null)
  const [pointerTop, setPointerTop] = useState<number>()

  // Aim the palette's pointer at the middle of the selected tab. Uses offsetTop (layout px, both measured from the
  // .intro-dialog-explore section) rather than getBoundingClientRect, so the modal's opening scale animation
  // doesn't skew it. Re-measured once web fonts load, since the tab heights depend on the text.
  useLayoutEffect(() => {
    if (!isPalette) return
    const measure = () => {
      const tab = tabListRef.current
      const palette = paletteRef.current
      if (!tab || !palette) return
      setPointerTop(tab.offsetTop + tab.offsetHeight / 2 - palette.offsetTop)
    }
    measure()
    document.fonts?.ready.then(measure)
  }, [isPalette, categoryId, tabListRef])

  const panel = <CategoryPanel key={category.id} category={category} onItemClick={onItemClick}/>
  return (
    <>
      <div className="intro-dialog-top">
        <div className="intro-dialog-logos">
          <ModalLogo className="intro-dialog-logo" role="img" aria-label="CODAP"/>
          {/* the partner logo's stand-in: our logo's size, 20px to its right (Mike, 12/25) */}
          {partnerLogo &&
            <div className="intro-dialog-partner-logo" data-testid="intro-dialog-partner-logo">Partner logo</div>
          }
        </div>
        {/* always breaks after "data" (Mike, 12/23); in the header instead when there's a partner logo */}
        {!partnerLogo &&
          <p className="intro-dialog-intro">Explore, analyze, and visualize data<br/>right in your browser</p>
        }
        <div className="intro-dialog-actions">
          <button type="button" ref={newButtonRef} className="intro-dialog-action primary" onClick={onNewDocument}
            onBlur={onNewButtonBlur} data-hide-focus-ring={hideNewButtonRing || undefined}
            data-testid="intro-dialog-new"
          >
            <img className="intro-dialog-action-icon" src={FileNewIcon} alt=""/>
            New document
          </button>
          <button type="button" ref={openButtonRef} className="intro-dialog-action" onClick={onShowOpen}
            data-testid="intro-dialog-open"
          >
            <img className="intro-dialog-action-icon" src={FileOpenIcon} alt=""/>
            Open a document…
          </button>
        </div>
      </div>
      <section className={clsx("intro-dialog-explore", { palette: isPalette })}
        aria-labelledby="intro-dialog-explore-heading"
      >
        {/* tabs layout, a 2x2 grid: heading | category description, then tabs | cards, so each pair lines up.
            palette layout: heading, then tabs, in the left column; the palette fills the right column. */}
        <h3 id="intro-dialog-explore-heading" className="intro-dialog-explore-heading">
          {/* the File menu's "Explore examples..." icon, as New/Open use theirs (Mike, 12/23) */}
          <img className="intro-dialog-action-icon" src={FileExploreExamplesIcon} alt=""/>
          Explore Examples
        </h3>
        {!isPalette &&
          <p id="intro-dialog-panel-description" className="intro-dialog-panel-description">
            {category.description}
          </p>
        }
        {/* the left column: the category tabs; About & Terms of Use shows at the column's bottom but comes after the
            palette in the page, below */}
        <div className="intro-dialog-nav">
          <CategoryTabs categories={categories} categoryId={categoryId} onChange={onCategoryChange}
            selectedTabRef={tabListRef}/>
        </div>
        {/* the panel is keyed by category so each tab gets a fresh card area: one tab's scroll position doesn't carry
            over to the next (Mike, 12/20) */}
        {isPalette
          ? <div ref={paletteRef} className="intro-dialog-palette-wrapper">
              {pointerTop != null &&
                <div className="intro-dialog-palette-pointer" aria-hidden="true" style={{ top: pointerTop }}/>
              }
              <div className="intro-dialog-palette">
                <div className="intro-dialog-palette-header">
                  <CategoryIcon className="intro-dialog-palette-icon" aria-hidden="true"/>
                  <span className="intro-dialog-palette-title">{category.title}</span>
                  <span className="intro-dialog-palette-divider" aria-hidden="true"/>
                  <span id="intro-dialog-panel-description" className="intro-dialog-palette-description">
                    {category.description}
                  </span>
                </div>
                {panel}
              </div>
            </div>
          : panel
        }
        {/* About & Terms of Use (Mike, 12/25; was in the header, before that the footer), drawn at the bottom of the
            left column (intro-dialog.scss) but placed after the palette in the page, so Tab goes from the selected
            tab into its cards, as the tabs pattern expects, and reaches this button after them (it sat between the
            tabs and the cards). Outside the tab list, so it's a plain button to assistive tech, not a tab. */}
        <button type="button" className="intro-dialog-about" data-testid="intro-dialog-about"
          onClick={() => uiState.openAboutDialog("about")}
        >
          {/* viewBox: the build's SVG optimizer strips the file's, so without it the 24px drawing would be cropped
              to this smaller box rather than scaled to it */}
          <InfoIcon className="intro-dialog-about-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"/>
          About &amp; Terms of Use
        </button>
      </section>
    </>
  )
}

interface ICategoryTabsProps {
  categories: IIntroCategory[]
  categoryId: IntroCategoryId
  onChange: (id: IntroCategoryId) => void
  selectedTabRef: RefObject<HTMLDivElement>
}

// a vertical tab list (WAI-ARIA tabs pattern, selection follows focus)
function CategoryTabs({ categories, categoryId, onChange, selectedTabRef }: ICategoryTabsProps) {
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([])

  function handleKeyDown(e: React.KeyboardEvent, index: number) {
    const count = categories.length
    let next: number | undefined
    switch (e.key) {
      case "ArrowDown": next = (index + 1) % count; break
      case "ArrowUp": next = (index - 1 + count) % count; break
      case "Home": next = 0; break
      case "End": next = count - 1; break
    }
    if (next != null) {
      e.preventDefault()
      onChange(categories[next].id)
      tabRefs.current[next]?.focus()
    }
  }

  return (
    <div className="intro-dialog-tabs" role="tablist" aria-orientation="vertical" aria-label="Example categories">
      {categories.map((c, i) => {
        const Icon = kCategoryIcons[c.id]
        const selected = c.id === categoryId
        return (
          <button key={c.id} type="button" role="tab" id={`intro-tab-${c.id}`}
            ref={el => {
              tabRefs.current[i] = el
              // the selected tab (the palette layout aims its pointer at it)
              if (selected) (selectedTabRef as React.MutableRefObject<HTMLElement | null>).current = el
            }}
            className={clsx("intro-dialog-tab", { selected })}
            aria-selected={selected} aria-controls="intro-dialog-panel" tabIndex={selected ? 0 : -1}
            onClick={() => onChange(c.id)} onKeyDown={e => handleKeyDown(e, i)}
            data-testid={`intro-tab-${c.id}`}
          >
            <Icon className="intro-dialog-tab-icon" aria-hidden="true"/>
            <span className="intro-dialog-tab-label" data-label={c.title}>{c.title}</span>
          </button>
        )
      })}
    </div>
  )
}

interface ICategoryPanelProps {
  category: IIntroCategory
  onItemClick: (item: IIntroItem) => void
}

// Card images (Mike, 12/23): temporary art, keyed by the card's title (plugin and coming-soon cards have no
// document file). Cards without one get a stand-in box in a color of its own, so each card can be told apart
// until its image exists.
const kCardImages: Record<string, string> = {
  "Getting started tutorial 1": GettingStarted1Image,
  "Getting started tutorial 2": GettingStarted2Image,
  // animated (Mike, 12/23, second version): the 640×360 GIF cropped to the 360px square centered on its cream
  // panel (x 131–491; the motion is x 146–471). 160px (2x), one palette
  "Mammals": MammalsImage,
  // animated (Mike, 12/23): the 640×360 scene cropped to the 360px square centered on the bars and both hills
  // (x 121–481); the car rides in from the left and out past the big hill. 160px (2x), one palette
  "Roller Coasters": RollerCoastersImage,
  "Four Seals": FourSealsImage,
  "Map Data": MapDataImage,
  "Duck Pond": DuckPondImage,
  "Scrambler": ScramblerImage,
  "Transformers": TransformersImage,
  // animated (Mike, 12/23): the tall 360×640 scene cropped to the 360px square centered on its motion
  // (rows 131–490 of 167–454 moving), 160px (2x), one palette for all frames
  "PhET Projectile Data Lab": PhETImage,
  "NetLogoWeb": NetLogoWebImage,
  "Biology Lab": BiologyLabImage,
  "Chemistry Lab": ChemistryLabImage,
  "Earth Science Lab": EarthScienceLabImage,
  // animated (Mike, 12/23): cropped to the square inside its frame line, 160px (2x), one palette for all frames
  "NASA: Earth, Air, and Water": NASAEarthAirandWaterImage
}
// Filmstrip cards (Mike, 12/23): still until the card is hovered (or has keyboard focus), then they play; they
// stop on whatever frame they reach and play on from it next time. A GIF can't be paused or started on a chosen
// frame, so these are the GIF's frames stacked top to bottom in one PNG, stepped through by FilmstripImage.
interface IFilmstrip {
  src: string
  frames: number
  startFrame: number // shown until the first hover
  frameMs: number    // the GIF's own frame duration
}
const kCardFilmstrips: Record<string, IFilmstrip> = {
  // Parachute.gif (360×640, 30 frames at 100ms): each frame cropped to rows 145–505 (the square centered on the
  // graph), 160px. Frame 15 is the one with the whole parachuter nearest the middle (center 9.5px above it, of 360).
  "Parachute Model": { src: ParachuteFrames, frames: 30, startFrame: 15, frameMs: 100 }
}

function FilmstripImage({ strip }: { strip: IFilmstrip }) {
  const ref = useRef<HTMLSpanElement>(null)
  const [frame, setFrame] = useState(strip.startFrame)

  useEffect(() => {
    const card = ref.current?.closest<HTMLElement>(".intro-dialog-card")
    if (!card) return
    let timer: number | undefined
    let hovered = false
    let focused = false
    const update = () => {
      // with reduced motion on, it stays on its frame
      const play = (hovered || focused) && !prefersReducedMotion()
      if (play && timer == null) {
        timer = window.setInterval(() => setFrame(f => (f + 1) % strip.frames), strip.frameMs)
      } else if (!play && timer != null) {
        window.clearInterval(timer)
        timer = undefined
      }
    }
    const onEnter = () => { hovered = true; update() }
    const onLeave = () => { hovered = false; update() }
    // keyboard focus plays it too, as it shows the card's hover look; a mouse click's focus doesn't
    const onFocus = () => { focused = card.matches(":focus-visible"); update() }
    const onBlur = () => { focused = false; update() }
    card.addEventListener("mouseenter", onEnter)
    card.addEventListener("mouseleave", onLeave)
    card.addEventListener("focus", onFocus)
    card.addEventListener("blur", onBlur)
    return () => {
      window.clearInterval(timer)
      card.removeEventListener("mouseenter", onEnter)
      card.removeEventListener("mouseleave", onLeave)
      card.removeEventListener("focus", onFocus)
      card.removeEventListener("blur", onBlur)
    }
  }, [strip])

  return (
    <span ref={ref} className="intro-dialog-card-image filmstrip" aria-hidden="true"
      style={{
        backgroundImage: `url(${strip.src})`,
        backgroundSize: `100% ${strip.frames * 100}%`,
        backgroundPosition: `0 ${(frame / (strip.frames - 1)) * 100}%`
      }}
    />
  )
}

// one stand-in color per card across every tab (plus an unused slot per tab, where "See more" was): hues a golden
// angle apart, so neighbors never look alike
const kStandInColors: Record<string, string[]> = (() => {
  let n = 0
  const color = () => `hsl(${Math.round((n++ * 137.508) % 360)} 55% 80%)`
  return Object.fromEntries(kIntroCategories.map(c => [c.id, [...c.items.map(color), color()]]))
})()

function CardImage({ category, index, title }: { category: IIntroCategory, index: number, title?: string }) {
  const strip = title ? kCardFilmstrips[title] : undefined
  if (strip) return <FilmstripImage strip={strip}/>
  const src = title ? kCardImages[title] : undefined
  return src
    ? <span className="intro-dialog-card-image" aria-hidden="true"><img src={src} alt=""/></span>
    : <span className="intro-dialog-card-image stand-in" aria-hidden="true"
        style={{ backgroundColor: (category.standInColors ?? kStandInColors[category.id])[index] }}/>
}

function CategoryPanel({ category, onItemClick }: ICategoryPanelProps) {
  return (
    <div className="intro-dialog-panel" id="intro-dialog-panel" role="tabpanel"
      aria-labelledby={`intro-tab-${category.id}`} aria-describedby="intro-dialog-panel-description"
    >
      <ul className="intro-dialog-cards">
        {category.items.map((item, i) => {
          const body = (
            <>
              <CardImage category={category} index={i} title={item.title}/>
              <span className="intro-dialog-card-text">
                <span className="intro-dialog-card-title">{item.title}</span>
                {item.description &&
                  <span className="intro-dialog-card-description">{item.description}</span>
                }
              </span>
            </>
          )
          return (
            <li key={`${item.title}-${i}`}>
              {/* every card is an enabled button; "coming-soon" cards just don't go anywhere when clicked */}
              <button type="button" className="intro-dialog-card" onClick={() => onItemClick(item)}
                data-testid="intro-dialog-card"
              >
                {body}
              </button>
            </li>
          )
        })}
      </ul>
      {/* one line on every tab (Mike, 12/26): CODAP Help and the CODAP Resource Database together. It was "Need more
          help? Visit CODAP Help" on Getting Started and "Want more examples? Browse the CODAP Resource Database" on
          the others (12/23; before that a "See more" card at the end of every tab's cards). 581px of the palette's
          680px, measured. The database link still carries each tab's search keyword. */}
      <p className="intro-dialog-help">
        <strong>Need more?</strong> Visit{" "}
        <a href={kIntroHelpUrl} target="_blank" rel="noreferrer" data-testid="intro-dialog-help-link">
          <OpenLinkText text="CODAP Help" iconClassName="intro-dialog-open-link-icon"/>
          <span className="codap-visually-hidden"> (opens in a new tab)</span>
        </a>
        {" "}or browse the{" "}
        <a href={introSeeMoreUrl(category.seeMoreKeyword)} target="_blank" rel="noreferrer"
          data-testid="intro-dialog-see-more"
        >
          <OpenLinkText text="CODAP Resource Database" iconClassName="intro-dialog-open-link-icon"/>
          <span className="codap-visually-hidden"> (opens in a new tab)</span>
        </a>
      </p>
    </div>
  )
}

interface IOpenViewProps {
  onFileChosen: (file: File) => void
  onClose: () => void
}

interface IProviderChoice {
  key: string
  label: string
  description: string
  onChoose: () => void
}

// Opens the CFM's own Open dialog and switches it to the provider's tab. The CFM picks its first tab itself
// (or the provider of the current document), so the tab is clicked once it renders.
function openCfmDialogOnTab(cfm: ReturnType<typeof useCfmContext>, label: string) {
  cfm?.client.openFileDialog()
  let tries = 0
  const pick = () => {
    const tab = Array.from(document.querySelectorAll<HTMLElement>(".workspace-tab"))
      .find(el => el.textContent?.trim() === label)
    if (tab) tab.click()
    else if (++tries < 60) requestAnimationFrame(pick)
  }
  requestAnimationFrame(pick)
}

function OpenView({ onFileChosen, onClose }: IOpenViewProps) {
  const cfm = useCfmContext()
  const fileInputRef = useRef<HTMLInputElement>(null)

  const choices: IProviderChoice[] = [{
    key: "local",
    label: "This computer",
    description: "Open a CODAP document or a data file (.csv and more) from your computer",
    onChoose: () => fileInputRef.current?.click()
  }]
  // the CFM's other providers that can list files: Google Drive (when configured) and a partner's storage.
  // The examples provider is left out (examples live in "Explore Examples"), as is the deprecated Concord Cloud.
  const providers = cfm?.client.state.availableProviders ?? []
  providers.forEach(provider => {
    const isExamples = provider.name === "readOnly" && provider.urlDisplayName === "examples"
    if (provider.name === "localFile" || provider.name === "documentStore" || isExamples) return
    if (!provider.capabilities?.list) return
    const label = provider.displayName ?? provider.name
    choices.push({
      key: provider.name,
      label,
      description: provider.name === "googleDrive"
        ? "Open a CODAP document saved in your Google Drive"
        : `Open a document from ${label}`,
      onChoose: () => {
        onClose()
        openCfmDialogOnTab(cfm, label)
      }
    })
  })

  return (
    <div className="intro-dialog-open">
      <p className="intro-dialog-open-prompt">Where is your document?</p>
      <ul className="intro-dialog-providers">
        {choices.map(choice => (
          <li key={choice.key}>
            <button type="button" className="intro-dialog-card provider" onClick={choice.onChoose}
              data-testid={`intro-provider-${choice.key}`}
            >
              <span className="intro-dialog-card-text">
                <span className="intro-dialog-card-title">{choice.label}</span>
                <span className="intro-dialog-card-description">{choice.description}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      <p className="intro-dialog-drop-hint">You can also drag a file anywhere onto this window.</p>
      <input ref={fileInputRef} type="file" className="intro-dialog-file-input" tabIndex={-1} aria-hidden="true"
        onChange={e => {
          const file = e.target.files?.[0]
          if (file) onFileChosen(file)
          e.target.value = ""
        }}
      />
    </div>
  )
}
