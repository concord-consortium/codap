import { action, makeObservable, observable } from "mobx"
import { RefObject } from "react"
import { scrollTileIntoView } from "../utilities/dom-utils"
import { booleanParam, hasInteractiveApiContext, urlParams } from "../utilities/url-params"
import { partnerSettings } from "./partner-settings/partner-settings"
import { persistentState } from "./persistent-state"
import { ITileModel } from "./tiles/tile-model"
import { AboutDialogView, RulerState, RulerStateKey } from "./ui-state-types"

/*
  UIState represents globally accessible user-interface state that is not undoable, is not
  automatically saved, and doesn't dirty the document (and thus trigger an auto-save).
  It can be manually saved by copying it into the document during pre-serialization if desired.
 */
export class UIState {
  // support for standalone mode for data interactives/plugins
  @observable
  private _standaloneMode = false
  @observable
  private _standalonePlugin = ""
  // support for component mode (minimal chrome for embedding)
  @observable
  private _componentMode = false
  // support for embedded mode (like component mode, but with iframePhone communication)
  @observable
  private _embeddedMode = false
  // support for embedded server (iframePhone communication without UI changes)
  @observable
  private _embeddedServer = false
  // support for inbounds mode (components constrained to visible container with scaling)
  @observable
  private _inboundsMode = false
  @observable
  private _hideUndoRedoInComponent = false
  @observable
  private _suppressUnsavedWarning = false
  @observable
  private _hideSplashScreen = false
  @observable
  private _hideUserEntryModal = false
  private _suppressWelcome = false
  private _opensDocument = false
  // the About dialog is open whenever this is set; it's the view the dialog opened on
  // Undefined is required so the field exists when makeObservable() runs in CI Cypress tests.
  @observable
  private _initialAboutDialogView: Maybe<AboutDialogView> = undefined
  // Where focus goes when the About dialog closes. When undefined, Chakra decides what should have focus.
  // Not observable, since MobX shouldn't wrap a DOM element.
  private _aboutDialogReturnFocusRef: Maybe<RefObject<HTMLElement>>
  // the focused tile is a singleton; in theory there can be multiple selected tiles
  @observable
  private focusTileId = ""
  @observable
  private hoverTileId = ""
  // attribute id of the cell being edited
  @observable attrIdToEdit: Maybe<string>
  // rulerState is used by graph inspector to manage the visibility univariate measure groups
  @observable
  rulerState: RulerState = {
    measuresOfCenter: true,
    measuresOfSpread: false,
    boxPlotAndNormalCurve: false,
    otherValues: false
  }

  @observable
  isDraggingTile = false

  // Values used by the Collaborative plugin to ensure a shared table does not change while a user is editing it

  // True if the user is editing a cell in a table.
  @observable
  private _isEditingCell = false

  // While the user edits a cell, returns the tile id of the plugin whose requests wait so the table
  // doesn't change under the user: the edited data set's managing plugin, if it sets
  // blockAPIRequestsWhileEditing. A function, so the hold follows the data set if its plugin changes.
  @observable.ref
  private _getEditingBlockedPluginId: (() => string | undefined) | undefined = undefined

  // True if _isEditingCell was true before being interrupted (e.g. by API processing).
  @observable
  private _wasEditingCellBeforeInterruption = false

  // The number of editing interruptions (e.g. processing API requests) that have occurred.
  // This triggers refreshes to the selected cell after delayed API requests have been processed.
  @observable
  private _interruptionCount = 0

  // Id of attribute whose formula is being edited using the editor modal
  @observable private _editFormulaAttributeId = ""

  // Element to restore focus to when the formula editor closes (not observable — just a plain ref)
  editFormulaFinalFocusElement: HTMLElement | null = null

  // Support for busy indicator (indicateBusy/indicateIdle API)
  @observable
  private _isBusy = false
  @observable
  private _busyCursorMode = false
  private _busyTimeoutId: ReturnType<typeof setTimeout> | null = null

  constructor() {
    const {
      componentMode, dashboard, di, embeddedMode, embeddedServer, hideSplashScreen,
      hideUndoRedoInComponent, inbounds, noEntryModal, sample, standalone, suppressUnsavedWarning, url
    } = urlParams
    this._hideSplashScreen = booleanParam(hideSplashScreen)
    // Suppress the user entry modal whenever a document is known to be auto-opening at
    // startup, so it never appears in front of a still-loading document. `url` covers the
    // `?url=` document parameter; `hasInteractiveApiContext()` covers Activity Player / LARA
    // launches. CFM-initiated opens (e.g. `#shared=` links) are handled separately by hiding
    // the modal on the CFM `willOpenFile` event.
    this._hideUserEntryModal = !!sample || booleanParam(dashboard) || !!di ||
      booleanParam(noEntryModal) || !!url || hasInteractiveApiContext()
    // Suppress the welcome view for launches that go straight into a specific experience
    // (a data interactive, a sample data set, or the dashboard) as well as embedded contexts.
    this._suppressWelcome = !!sample || booleanParam(dashboard) || !!di ||
      booleanParam(noEntryModal) || hasInteractiveApiContext()
    // CODAP opens a `?url=` document; the cloud-file-manager opens these hash parameters' documents
    this._opensDocument = !!url || ["shared", "file", "copy"].some(name => !!getHashParam(name))

    // Initialize standalone mode
    this._standaloneMode = booleanParam(standalone)
    const standaloneParamLower = (standalone || "").toLowerCase()
    const kTrueStrings = ["true", "yes", "1"]
    // if standalone is a plugin name, then only that plugin is standalone
    this._standalonePlugin = standalone && this._standaloneMode && !kTrueStrings.includes(standaloneParamLower)
                              ? standalone
                              : ""

    // Initialize component mode
    this._componentMode = booleanParam(componentMode)
    this._hideUndoRedoInComponent = booleanParam(hideUndoRedoInComponent)
    this._suppressUnsavedWarning = booleanParam(suppressUnsavedWarning)

    // Initialize embedded mode
    this._embeddedMode = booleanParam(embeddedMode)
    // embeddedServer is active in embedded mode OR when explicitly enabled
    this._embeddedServer = this._embeddedMode || booleanParam(embeddedServer)

    // Initialize inbounds mode
    this._inboundsMode = booleanParam(inbounds)

    makeObservable(this)
  }

  get hideAppToolbar() {
    return this._standaloneMode
  }

  get standaloneMode() {
    return this._standaloneMode
  }

  // support for standalone mode for data interactives/plugins
  isStandaloneTile(tile?: ITileModel): boolean {
    const standalonePlugin = this._standalonePlugin.toLowerCase()
    const tileNameLower = (tile?.name || '').toLowerCase()
    const tileTitleLower = (tile?.title || '').toLowerCase()
    const tileType = tile?.content.type

    return this._standaloneMode &&
          tileType === 'CodapWebView' && // V3 equivalent of DG.GameView
          (!standalonePlugin || [tileNameLower, tileTitleLower].includes(standalonePlugin))
  }

  // Component mode getters
  get componentMode() {
    return this._componentMode
  }

  // Embedded mode getters
  get embeddedMode() {
    return this._embeddedMode
  }

  get embeddedServer() {
    return this._embeddedServer
  }

  // Inbounds mode getter
  get inboundsMode() {
    return this._inboundsMode
  }

  // Minimal chrome mode: true when either componentMode or embeddedMode is active
  // Used for UI chrome hiding, scrollbar disabling, and layout adjustments
  get minimalChrome() {
    return this._componentMode || this._embeddedMode
  }

  get shouldRenderMenuBar() {
    return !this.minimalChrome
  }

  get shouldRenderToolShelf() {
    return !this.minimalChrome && !this.standaloneMode
  }

  // Concord's announcements are for regular CODAP, not a partner's teachers and students
  get shouldRenderAnnouncementBanner() {
    return !this.minimalChrome && !hasInteractiveApiContext() && !partnerSettings.configId
  }

  // Component interaction restrictions apply ONLY to componentMode, NOT embeddedMode.
  // In embeddedMode, components should remain fully interactive (moveable, resizable, etc.)
  // This matches v2 behavior where kLockThingsDown is only set for componentMode.
  get allowComponentMove() {
    return !this._componentMode
  }

  get allowComponentResize() {
    return !this._componentMode
  }

  get allowComponentClose() {
    return !this._componentMode
  }

  get allowComponentMinimize() {
    return !this._componentMode
  }

  get shouldShowUndoRedoInComponentTitleBar() {
    return this.minimalChrome && !this._hideUndoRedoInComponent
  }

  get shouldSuppressUnsavedWarning() {
    return this._suppressUnsavedWarning || this.minimalChrome
  }

  get shouldUpdateBrowserTitleFromDocument() {
    return !this.minimalChrome
  }

  get shouldShowSplashScreen() {
    return !this.minimalChrome
  }

  get shouldAutoFocusInitialTile() {
    return this.minimalChrome
  }

  get hideSplashScreen() {
    return this._hideSplashScreen
  }

  @action
  setHideSplashScreen() {
    this._hideSplashScreen = true
  }

  get hideUserEntryModal() {
    return this._hideUserEntryModal || this.minimalChrome
  }

  // Whether the About dialog should open on its welcome view when CODAP loads. It still opens when a document
  // opens automatically, but not for di, sample, or dashboard launches, in embedded contexts, when startup dialogs
  // are suppressed, or when the user has asked not to see it again. Once a partner config is applied, it doesn't
  // open when a document opens automatically either. The config is applied before CODAP renders, so it is known
  // by the time this is read.
  get shouldShowWelcome() {
    if (this._opensDocument && partnerSettings.configId) return false
    return !persistentState.hideWelcome && !this.minimalChrome && !this.standaloneMode && !this._suppressWelcome
  }

  @action
  setHideUserEntryModal(hidden = true) {
    this._hideUserEntryModal = hidden
  }

  get initialAboutDialogView() {
    return this._initialAboutDialogView
  }

  get aboutDialogReturnFocusRef() {
    return this._aboutDialogReturnFocusRef
  }

  @action
  openAboutDialog(view: AboutDialogView, returnFocusTo?: HTMLElement | null) {
    this._initialAboutDialogView = view
    this._aboutDialogReturnFocusRef = returnFocusTo ? { current: returnFocusTo } : undefined
  }

  @action
  closeAboutDialog() {
    this._initialAboutDialogView = undefined
    this._aboutDialogReturnFocusRef = undefined
  }

  get focusedTile() {
    return this.focusTileId
  }

  get hoveredTile() {
    return this.hoverTileId
  }

  get isEditingCell() {
    return this._isEditingCell
  }

  // whether a cell edit is holding some plugin's requests
  get isEditingBlockingRequests() {
    return !!this._getEditingBlockedPluginId?.()
  }

  // whether the requests from the plugin in tile `tileId` wait for the cell edit to end
  isEditingBlockingRequestsFrom(tileId?: string) {
    return !!tileId && tileId === this._getEditingBlockedPluginId?.()
  }

  get wasEditingCellBeforeInterruption() {
    return this._wasEditingCellBeforeInterruption
  }

  get interruptionCount() {
    return this._interruptionCount
  }

  get editFormulaAttributeId() {
    return this._editFormulaAttributeId
  }

  get isBusy() {
    return this._isBusy
  }

  get busyCursorMode() {
    return this._busyCursorMode
  }

  isFocusedTile(tileId?: string) {
    return this.focusTileId === tileId
  }

  isHoveredTile(tileId?: string) {
    return this.hoverTileId === tileId
  }

  @action
  setFocusedTile(tileId = "") {
    // PROTOTYPE (Mike 12/29): scroll a tile into view only when focus MOVES to it. Every pointerdown inside a tile
    // re-focuses it, so clicking a control in its inspector palette (a Layers checkbox scrolled into view below the
    // fold) smooth-scrolled the workspace back up to the tile and the control slid out from under the pointer.
    const isNewFocus = tileId !== this.focusTileId
    this.focusTileId = tileId
    if (tileId && isNewFocus) {
      scrollTileIntoView(tileId)
    }
  }

  @action
  setHoveredTile(tileId = "") {
    this.hoverTileId = tileId
  }

  @action
  setIsDraggingTile(isDragging: boolean) {
    this.isDraggingTile = isDragging
  }

  @action
  setIsEditingCell(isEditing: boolean) {
    if (!isEditing) {
      this._getEditingBlockedPluginId = undefined
    }
    this._isEditingCell = isEditing
  }

  @action
  setIsEditingBlockingCell(getBlockedPluginId: () => string | undefined) {
    this._getEditingBlockedPluginId = getBlockedPluginId
  }

  @action
  captureEditingStateBeforeInterruption() {
    if (this.isEditingCell) {
      this._wasEditingCellBeforeInterruption = true
    }
  }

  @action
  clearEditingStateAfterInterruption() {
    this._wasEditingCellBeforeInterruption = false
  }

  @action
  incrementInterruptionCount() {
    this._interruptionCount += 1
  }

  @action setEditFormulaAttributeId(id?: string) {
    this._editFormulaAttributeId = id ?? ""
    if (!id) {
      this.editFormulaFinalFocusElement = null
    }
  }

  @action setAttrIdToEdit(attrId?: string) {
    this.attrIdToEdit = attrId
  }

  @action
  setBusy(busy: boolean, cursorMode = false) {
    if (this._busyTimeoutId != null) {
      clearTimeout(this._busyTimeoutId)
      this._busyTimeoutId = null
    }

    this._isBusy = busy
    this._busyCursorMode = busy && cursorMode

    if (busy) {
      const kBusyTimeout = 60000
      this._busyTimeoutId = setTimeout(() => {
        this.setBusy(false)
      }, kBusyTimeout)
    }
  }

  getRulerStateVisibility(key: RulerStateKey) {
    return this.rulerState[key]
  }

  @action
  setRulerStateVisibility(key: RulerStateKey, visible: boolean) {
    this.rulerState[key] = visible
  }

  @action
  toggleRulerStateVisibility(key: RulerStateKey) {
    this.rulerState[key] = !this.rulerState[key]
  }
}

/*
 * The raw (undecoded) value of a `#name=value` parameter, found as the cloud-file-manager finds it: the first
 * `&`-separated pair whose key is `name` and whose value isn't empty.
 */
function getHashParam(name: string) {
  for (const pair of window.location.hash.slice(1).split("&")) {
    const [key, value] = pair.split("=")
    if (key === name && value) return value
  }
}

export const uiState = new UIState()
