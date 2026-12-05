/*
  AppState

  AppState is for application state that is not intended for serialization.
  It is currently used to support an `appMode` property which can be used to alter behavior
  in performance-critical contexts, e.g. during a drag. The properties of this class will
  generally be MobX-observable.
 */
import { CloudFileManager } from "@concord-consortium/cloud-file-manager"
import { action, autorun, computed, makeObservable, observable, reaction, flow } from "mobx"
import { destroy, getSnapshot } from "mobx-state-tree"
import { nanoid } from "nanoid"
import { DEBUG_DOCUMENT } from "../lib/debug"
import { Logger } from "../lib/logger"
import { t } from "../utilities/translation/translate"
import { CodapV2Document } from "../v2/codap-v2-document"
import { isCodapV2Document } from "../v2/codap-v2-types"
import { importV2Document } from "../v2/import-v2-document"
import { createCodapDocument } from "./codap/create-codap-document"
import { gDataBroker } from "./data/data-broker"
import { IDocumentModel } from "./document/document"
import {
  ISerializedDocument, ISerializedV3Document, serializeCodapDocument, serializeDocument
} from "./document/serialize-document"
import { addFeatureFlagGrants } from "./feature-flags/feature-flag-document"
import { featureFlagManager } from "./feature-flags/feature-flag-manager"
import { TreeManagerType } from "./history/tree-manager"
import { ISharedDataSet, kSharedDataSetType, SharedDataSet } from "./shared/shared-data-set"
import { getSharedModelManager } from "./tiles/tile-environment"
import { uiState } from "./ui-state"

const kAppName = "CODAP"

type AppMode = "normal" | "performance"

class AppState {
  @observable
  private currentDocument: IDocumentModel

  @observable
  private appModeCount = 0

  // enables/disables performance mode globally, e.g. for a/b testing
  @observable
  private isPerformanceEnabled = true

  private version = ""
  private cfm: CloudFileManager | undefined
  private dirtyMonitorDisposer: (() => void) | undefined
  private titleMonitorDisposer: (() => void) | undefined
  private featureFlagMonitorDisposer: (() => void) | undefined
  private pendingDirtyResetTimeout: ReturnType<typeof setTimeout> | undefined
  // Counts changes to plugin state that plugins report with notify interactiveFrame { dirty: true }.
  private pluginRevisionId = 0
  // pluginRevisionId when each snapshot from getDocumentSnapshot was taken. It is kept here rather than
  // in the snapshot so it isn't saved with the document.
  private snapshotPluginRevisionIds = new WeakMap<object, number>()

  constructor() {
    this.currentDocument = createCodapDocument()
    if (DEBUG_DOCUMENT) {
      (window as any).currentDocument = this.currentDocument
    }

    makeObservable(this)
  }

  @computed
  get document() {
    return this.currentDocument
  }

  @computed
  private get treeManager() {
    // Internally we know our treeManagerAPI is really an instance of TreeManager.
    // And we don't have need to expose the revisionId to tiles.
    return this.document.treeManagerAPI as TreeManagerType | undefined
  }

  alert(message: string, title: string | undefined, callback?: () => void) {
    this.cfm?.client.alert(message, title, callback)
  }

  /**
   * Check if this snapshot's revisionId is the same as the current document's revisionId, and, for a
   * snapshot from getDocumentSnapshot, that no plugin has reported a change to its state since it was taken
   *
   * @param snapshot its revisionId is required but can be undefined
   * @returns
   */
  isCurrentRevision(snapshot: { revisionId?: string }) {
    const pluginRevisionId = this.snapshotPluginRevisionIds.get(snapshot)
    return snapshot.revisionId === this.treeManager?.revisionId &&
      (pluginRevisionId == null || pluginRevisionId === this.pluginRevisionId)
  }

  /**
   * Marks the document as changed for a change that records no history, such as a plugin's log message.
   * A new revisionId dirties the document as a history entry's id does (see TreeManager.completeHistoryEntry).
   */
  dirtyDocument() {
    this.treeManager?.setRevisionId(nanoid())
  }

  async getDocumentSnapshot(): Promise<ISerializedDocument> {
    // Read pluginRevisionId before serializing, since serializing asks plugins for their state,
    // which can change while CODAP waits. Such a change then makes the snapshot out of date.
    const pluginRevisionId = this.pluginRevisionId
    const snapshot = await serializeCodapDocument(this.currentDocument)
    const revisionId = this.treeManager?.revisionId
    if (revisionId) {
      snapshot.revisionId = revisionId
    }
    addFeatureFlagGrants(snapshot)
    this.snapshotPluginRevisionIds.set(snapshot, pluginRevisionId)

    return snapshot
  }

  setCFM(cfm: CloudFileManager) {
    this.cfm = cfm
  }

  @flow
  *setDocument(snap: ISerializedDocument, metadata?: Record<string, any>) {
    // stop monitoring changes for undo/redo on the existing document
    this.disableDocumentMonitoring()

    // Cancel any pending dirty-state reset from a prior load. The V2 path
    // yields before swapping currentDocument, so an earlier setTimeout could
    // otherwise fire while this load is in progress.
    if (this.pendingDirtyResetTimeout != null) {
      clearTimeout(this.pendingDirtyResetTimeout)
      this.pendingDirtyResetTimeout = undefined
    }

    let content: ISerializedV3Document
    if (isCodapV2Document(snap)) {
      const v2Document = new CodapV2Document(snap, metadata)
      const v3Document = importV2Document(v2Document)

      // We serialize the v3 document to enforce the idea that the conversion process
      // needs to result in a basic javascript object. This prevents the import process
      // from accidentally setting up something in the v3 document that doesn't serialize.
      content = yield serializeDocument(v3Document, doc => getSnapshot(doc))
      // Destroy the document once we've retrieved the snapshot
      // This cleans up many of the reactions coming from the managers
      // that were created along with the document.
      destroy(v3Document)
    } else {
      content = snap
    }

    const document = createCodapDocument(content)
    if (document) {
      this.currentDocument = document
      if (DEBUG_DOCUMENT) {
        (window as any).currentDocument = document
      }
      if (metadata) {
        const metadataEntries = Object.entries(metadata)
        metadataEntries.forEach(([key, value]) => {
          if (value == null) return

          if (key === "filename") {
            // We don't save the filename because it is redundant with the filename in the actual
            // filesystem.
            // However we need the extension-less name for the window title.
            // The CFM also expects the document to have a name field when the document
            // is loaded from a filesystem that doesn't use filenames.
            this.currentDocument.setTitleFromFilename(value)
          } else {
            this.currentDocument.setProperty(key, value)
          }
        })
      }
      if (snap.revisionId && this.treeManager) {
        // Restore the revisionId from the stored document
        // This will allow us to consistently compare the local document
        // to the stored document.
        this.treeManager.setRevisionId(snap.revisionId)
      }

      // monitor document changes for undo/redo
      this.enableDocumentMonitoring()

      // After load, post-load fixup actions (reactions, plugin handshakes, etc.)
      // can run between enableDocumentMonitoring() and the first user edit, which
      // would mark the document "Unsaved" before the user has changed anything.
      // Defer to the next tick so synchronous post-load actions complete first,
      // then reset the revisionId baseline and tell CFM the document is clean.
      const loadedDocument = this.currentDocument
      this.pendingDirtyResetTimeout = setTimeout(() => {
        this.pendingDirtyResetTimeout = undefined
        if (this.currentDocument !== loadedDocument) return
        this.treeManager?.markDocumentClean(snap.revisionId)
        this.cfm?.client.dirty(false)
      }, 0)

      // update data broker with the new data sets
      const manager = getSharedModelManager(document)
      manager && gDataBroker.setSharedModelManager(manager)
      manager?.getSharedModelsByType<typeof SharedDataSet>(kSharedDataSetType).forEach((model: ISharedDataSet) => {
        gDataBroker.addSharedDataSet(model)
      })
      Logger.updateDocument(document)
    }
  }

  @action
  enableDocumentMonitoring() {
    if (!this.currentDocument) return

    this.currentDocument.treeMonitor?.enableMonitoring()
    if (!this.dirtyMonitorDisposer) {
      this.dirtyMonitorDisposer = reaction(
        () => this.treeManager?.revisionId,
        () => {
          this.cfm?.client.dirty(true)
        }
      )
    }

    // Push the open document's feature-flag grants into the flag manager. The
    // manager deliberately imports nothing from app-state or document-content so
    // that it stays a leaf in the dependency graph, so the grants come to it
    // rather than it reaching for them.
    if (!this.featureFlagMonitorDisposer) {
      this.featureFlagMonitorDisposer = autorun(() => {
        featureFlagManager.setDocumentFlags(this.currentDocument?.content?.featureFlags ?? [])
      })
    }

    // TODO: look for tests of opening documents so we can update them to check
    // the title
    if (!this.titleMonitorDisposer) {
      this.titleMonitorDisposer = autorun(() => {
        if (!uiState.shouldUpdateBrowserTitleFromDocument) {
          return
        }

        const { title } = this.currentDocument
        const titleString = t("DG.main.page.title", {vars: [title, kAppName]})
        window.document.title = titleString
      })
    }
  }

  @action
  disableDocumentMonitoring() {
    this.currentDocument?.treeMonitor?.disableMonitoring()
    this.dirtyMonitorDisposer?.()
    this.dirtyMonitorDisposer = undefined
    this.titleMonitorDisposer?.()
    this.titleMonitorDisposer = undefined
    this.featureFlagMonitorDisposer?.()
    this.featureFlagMonitorDisposer = undefined
  }

  @action
  enablePerformance() {
    this.isPerformanceEnabled = true
  }

  @action
  disablePerformance() {
    this.isPerformanceEnabled = false
  }

  setVersion(version: string) {
    this.version = version
  }

  getVersion() {
    return this.version
  }

  markDocumentDirty() {
    this.pluginRevisionId++
    this.cfm?.client.dirty(true)
  }

  // Shows the CFM's dialog for saving a file that isn't the document, such as an exported image.
  // content is the file's contents, e.g. base64-encoded image data without the "data:...;base64," prefix.
  saveSecondaryFile(content: string, extension: string, mimeType: string) {
    this.cfm?.client.saveSecondaryFileAsDialog(content, extension, mimeType, () => null)
  }

  @computed
  get appMode(): AppMode {
    return this.isPerformanceEnabled && (this.appModeCount > 0) ? "performance" : "normal"
  }

  @computed
  get isPerformanceMode() {
    return this.appMode === "performance"
  }

  @action
  beginPerformance() {
    ++this.appModeCount
  }

  @action
  endPerformance() {
    --this.appModeCount
  }
}

export const appState = new AppState()
