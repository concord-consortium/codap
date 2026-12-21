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
import { Button, Modal, ModalBody, ModalContent, ModalFooter, ModalHeader, ModalOverlay } from "@chakra-ui/react"
import { clsx } from "clsx"
import React, { RefObject, useEffect, useLayoutEffect, useRef, useState } from "react"
import ReactDOM from "react-dom"
import AboutScreenLogo from "../../assets/codap-about-screen.png"
// CODAP's File-menu icons (the CFM menu uses the same files)
import FileNewIcon from "../../assets/cfm/file-new-icon.nosvgr.svg"
import FileOpenIcon from "../../assets/cfm/file-open-icon.nosvgr.svg"
import ArrowRightIcon from "../../assets/icons/arrow-right.svg"
import GuideIcon from "../../assets/icons/icon-guide.svg"
import GraphIcon from "../../assets/icons/icon-graph.svg"
import MapIcon from "../../assets/icons/icon-map.svg"
import PluginsIcon from "../../assets/icons/icon-plugins.svg"
import SliderIcon from "../../assets/icons/icon-slider.svg"
import ChoosyIcon from "../../assets/plugins/plugin-choosy-icon.svg"
import MicrodataPortalIcon from "../../assets/plugins/plugin-microdata-portal-icon.svg"
import NasaEarthAirAndWaterIcon from "../../assets/plugins/plugin-nasa-earth-air-and-water-icon.svg"
import ScramblerIcon from "../../assets/plugins/plugin-scrambler-icon.svg"
import SimmerIcon from "../../assets/plugins/plugin-simmer-icon.svg"
import SonifyIcon from "../../assets/plugins/plugin-sonify-icon.svg"
import StoryBuilderIcon from "../../assets/plugins/plugin-story-builder-icon.svg"
import TestimateIcon from "../../assets/plugins/plugin-testimate-icon.svg"
import TransformersIcon from "../../assets/plugins/plugin-transformers-icon.svg"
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
  IIntroCategory, IIntroItem, IntroCategoryId, kIntroCategories, kIntroHelpUrl, kIntroPrototypeVersion,
  kIntroPrototypeUpdated, introSeeMoreUrl
} from "./intro-dialog-content"

import "../../components/codap-modal-v3.scss"
import "./intro-dialog.scss"

type SvgIcon = React.FC<React.SVGProps<SVGSVGElement>>

const kCategoryIcons: Record<IntroCategoryId, SvgIcon> = {
  "getting-started": GuideIcon,
  "data-on-maps": MapIcon,
  "statistics-math": GraphIcon,
  "science-simulations": SliderIcon,
  "extending-codap": PluginsIcon
}

const kPluginIcons: Record<string, SvgIcon> = {
  "Choosy": ChoosyIcon,
  "Microdata Portal": MicrodataPortalIcon,
  "NASA: Earth, Air, and Water": NasaEarthAirAndWaterIcon,
  "Scrambler": ScramblerIcon,
  "Simmer": SimmerIcon,
  "Sonify": SonifyIcon,
  "Story Builder": StoryBuilderIcon,
  "Testimate": TestimateIcon,
  "Transformers": TransformersIcon
}

const standardPlugins = (_standardPlugins as PluginMenuConfig).flatMap(group => group.plugins)

interface IProps {
  isOpen: boolean
  onClose: () => void
  onFileChosen: (file: File) => void
  containerRef?: RefObject<HTMLElement>
}

type IntroView = "home" | "open"

// PROTOTYPE SWITCH (Mike, 12/20): how "Explore Examples" is laid out.
//   "tabs":    the category description sits above the cards, and the cards sit loose beside the tabs
//   "palette": the cards sit in a panel styled like CODAP's inspector palettes (inspector-panel.scss), with the
//              category in its header and a pointer aimed at the selected tab
// Palette is the default (Mike, 12/21). Chosen with the prototype panel's switch; Tabs is kept in the URL
// (?introLayout=tabs) so a refresh keeps it.
type IntroLayout = "tabs" | "palette"
const kIntroLayoutParam = "introLayout"
function initialLayout(): IntroLayout {
  return new URLSearchParams(window.location.search).get(kIntroLayoutParam) === "tabs" ? "tabs" : "palette"
}

// the dialog's total height (Mike, 12/18): fits a school Chromebook's 609px viewport with 10px above and below
const kIntroDialogHeight = 589

export const IntroDialog = ({ isOpen, onClose, onFileChosen, containerRef }: IProps) => {
  const cfm = useCfmContext()
  const documentContent = useDocumentContent()
  const [view, setView] = useState<IntroView>("home")
  const [categoryId, setCategoryId] = useState<IntroCategoryId>("getting-started")
  const [layout, setLayout] = useState<IntroLayout>(initialLayout)
  const openButtonRef = useRef<HTMLButtonElement>(null)
  const backButtonRef = useRef<HTMLButtonElement>(null)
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
      const logo = content?.querySelector<HTMLImageElement>(".intro-dialog-logo")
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
    if (!item.file) return
    cfm?.client.openUrlFile(codapResourcesUrl(`example-documents/documents/${item.file}`))
    onClose()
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

  function changeLayout(newLayout: IntroLayout) {
    setLayout(newLayout)
    const url = new URL(window.location.href)
    if (newLayout === "tabs") url.searchParams.set(kIntroLayoutParam, "tabs")
    else url.searchParams.delete(kIntroLayoutParam)
    window.history.replaceState(window.history.state, "", url.toString())
  }

  const title = view === "home" ? "Welcome to CODAP" : "Open a document"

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
          {view === "open" &&
            <Button ref={backButtonRef} className="text-button intro-dialog-back" size="xs" variant="v3Clear"
              ml="2" onClick={() => showView("home", openButtonRef)} data-testid="intro-dialog-back"
            >
              <span aria-hidden="true">‹&nbsp;</span>Back
            </Button>
          }
          <ModalHeader as="h2" className="codap-header-title-v3" p={0} flex="1" boxShadow="none">
            {title}
          </ModalHeader>
          <button type="button" className="intro-dialog-close" aria-label="Close" onClick={onClose}
            data-testid="intro-dialog-close"
          >
            <span aria-hidden="true">✕</span>
          </button>
        </div>
        <ModalBody className="intro-dialog-body" p={0}>
          {/* The home view stays in the layout (hidden) under the open view, so the dialog keeps its size. */}
          <div className={clsx("intro-dialog-home", { hidden: view !== "home" })}>
            <HomeView
              layout={layout}
              categoryId={categoryId}
              onCategoryChange={setCategoryId}
              onNewDocument={onClose}
              onShowOpen={() => showView("open", backButtonRef)}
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
        <ModalFooter className="intro-dialog-footer">
          <button type="button" className="intro-dialog-link-button" data-testid="intro-dialog-about"
            onClick={() => uiState.openAboutDialog("about")}
          >
            About &amp; Terms of Use
          </button>
        </ModalFooter>
      </ModalContent>
    </Modal>
    {/* prototype-only controls, off the dialog (Mike, 12/20): fixed at the window's top right, in the annotation
        red like the Chromebook label. Always shown, so it labels the whole prototype. */}
    {ReactDOM.createPortal(
      <div className="intro-prototype-panel" data-testid="intro-prototype-panel">
        {/* four lines (Mike, 12/20): version / updated: date / Layout: / the two buttons */}
        <div className="intro-prototype-version">
          <span className="intro-prototype-name">{kIntroPrototypeVersion}</span>
          <span className="intro-prototype-updated">updated: {kIntroPrototypeUpdated}</span>
        </div>
        <span id="intro-prototype-layout-label" className="intro-prototype-layout-label">Layout:</span>
        <div className="intro-prototype-layout-switch" role="group" aria-labelledby="intro-prototype-layout-label">
          {(["tabs", "palette"] as const).map(l =>
            <button key={l} type="button" aria-pressed={layout === l} onClick={() => changeLayout(l)}
              data-testid={`intro-layout-${l}`}
            >
              <span className="intro-prototype-switch-label" data-label={l === "tabs" ? "Tabs" : "Palette"}>
                {l === "tabs" ? "Tabs" : "Palette"}
              </span>
            </button>
          )}
        </div>
      </div>,
      document.body
    )}
    </>
  )
}

interface IHomeViewProps {
  layout: IntroLayout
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
  layout, categoryId, onCategoryChange, onNewDocument, onShowOpen, onItemClick, openButtonRef, newButtonRef,
  hideNewButtonRing, onNewButtonBlur,
  tabListRef
}: IHomeViewProps) {
  const category = kIntroCategories.find(c => c.id === categoryId) ?? kIntroCategories[0]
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
        <img className="intro-dialog-logo" src={AboutScreenLogo} alt="CODAP"/>
        <p className="intro-dialog-intro">Explore, analyze, and visualize data right in your browser.</p>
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
        <h3 id="intro-dialog-explore-heading" className="intro-dialog-explore-heading">Explore Examples</h3>
        {!isPalette &&
          <p id="intro-dialog-panel-description" className="intro-dialog-panel-description">
            {category.description}
          </p>
        }
        <CategoryTabs categoryId={categoryId} onChange={onCategoryChange} selectedTabRef={tabListRef}/>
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
      </section>
    </>
  )
}

interface ICategoryTabsProps {
  categoryId: IntroCategoryId
  onChange: (id: IntroCategoryId) => void
  selectedTabRef: RefObject<HTMLDivElement>
}

// a vertical tab list (WAI-ARIA tabs pattern, selection follows focus)
function CategoryTabs({ categoryId, onChange, selectedTabRef }: ICategoryTabsProps) {
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([])

  function handleKeyDown(e: React.KeyboardEvent, index: number) {
    const count = kIntroCategories.length
    let next: number | undefined
    switch (e.key) {
      case "ArrowDown": next = (index + 1) % count; break
      case "ArrowUp": next = (index - 1 + count) % count; break
      case "Home": next = 0; break
      case "End": next = count - 1; break
    }
    if (next != null) {
      e.preventDefault()
      onChange(kIntroCategories[next].id)
      tabRefs.current[next]?.focus()
    }
  }

  return (
    <div className="intro-dialog-tabs" role="tablist" aria-orientation="vertical" aria-label="Example categories">
      {kIntroCategories.map((c, i) => {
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

function CategoryPanel({ category, onItemClick }: ICategoryPanelProps) {
  const CategoryIcon = kCategoryIcons[category.id]
  return (
    <div className="intro-dialog-panel" id="intro-dialog-panel" role="tabpanel"
      aria-labelledby={`intro-tab-${category.id}`} aria-describedby="intro-dialog-panel-description"
    >
      <ul className="intro-dialog-cards">
        {category.items.map((item, i) => {
          const Icon = (item.plugin && kPluginIcons[item.plugin]) || CategoryIcon
          const body = (
            <>
              <span className="intro-dialog-card-icon" aria-hidden="true"><Icon/></span>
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
        <li>
          {/* a card, not a bare link, so it reads as one more thing to explore (Mike, 12/20) */}
          <a className="intro-dialog-card" href={introSeeMoreUrl(category.seeMoreKeyword)} target="_blank"
            rel="noreferrer" data-testid="intro-dialog-see-more"
          >
            <span className="intro-dialog-card-icon" aria-hidden="true"><ArrowRightIcon/></span>
            <span className="intro-dialog-card-text">
              <span className="intro-dialog-card-title">See more {category.title} examples</span>
              <span className="intro-dialog-card-description">
                Browse the CODAP Resource Database<span className="codap-visually-hidden"> (opens in a new tab)</span>
              </span>
            </span>
          </a>
        </li>
      </ul>
      {category.helpLink &&
        <p className="intro-dialog-help">
          Need more help?{" "}
          <a href={kIntroHelpUrl} target="_blank" rel="noreferrer">
            Visit CODAP Help<span className="codap-visually-hidden"> (opens in a new tab)</span>
          </a>
        </p>
      }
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
