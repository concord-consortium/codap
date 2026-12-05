import { CloudFileManager } from "@concord-consortium/cloud-file-manager"
import iframePhone from "iframe-phone"
import { reaction } from "mobx"
import { getSnapshot } from "mobx-state-tree"
import "../components/web-view/web-view-registration"
import { kWebViewTileType } from "../components/web-view/web-view-defs"
import { IWebViewModel } from "../components/web-view/web-view-model"
import { Logger } from "../lib/logger"
import { TreeManagerType } from "./history/tree-manager"
import { appState } from "./app-state"
import { isCodapDocument } from "./codap/create-codap-document"
import { DocumentModel } from "./document/document"
import { serializeDocument } from "./document/serialize-document"
import { featureFlagManager } from "./feature-flags/feature-flag-manager"

Logger.initializeLogger(appState.document)

describe("AppState", () => {
  it("works when performance mode enabled", () => {
    const performanceReaction = jest.fn()
    reaction(() => appState.isPerformanceMode, () => performanceReaction())
    expect(performanceReaction).not.toHaveBeenCalled()
    appState.beginPerformance()
    expect(performanceReaction).toHaveBeenCalledTimes(1)
    appState.endPerformance()
    expect(performanceReaction).toHaveBeenCalledTimes(2)
  })

  it("works when performance mode disabled", () => {
    const performanceReaction = jest.fn()
    appState.disablePerformance()
    reaction(() => appState.isPerformanceMode, () => performanceReaction())
    expect(performanceReaction).not.toHaveBeenCalled()
    appState.beginPerformance()
    expect(performanceReaction).not.toHaveBeenCalled()
    appState.endPerformance()
    expect(performanceReaction).not.toHaveBeenCalled()
    appState.enablePerformance()
    appState.beginPerformance()
    expect(performanceReaction).toHaveBeenCalledTimes(1)
    appState.endPerformance()
    expect(performanceReaction).toHaveBeenCalledTimes(2)
  })

  it("returns de-serializable document snapshots", async () => {
    const snap = await appState.getDocumentSnapshot()
    const docModel = DocumentModel.create(isCodapDocument(snap) ? snap : { type: "CODAP" })
    const docSnap = await serializeDocument(docModel, doc => getSnapshot(doc))
    expect(docSnap).toEqual(snap)
  })

  describe("isCurrentRevision", () => {
    // An unedited document's revisionId is "", which snapshots leave out, so give it one
    let treeManager: TreeManagerType
    let originalRevisionId: string
    beforeEach(() => {
      treeManager = appState.document.treeManagerAPI as TreeManagerType
      originalRevisionId = treeManager.revisionId
      treeManager.setRevisionId("saved-revision")
    })
    afterEach(() => {
      treeManager.setRevisionId(originalRevisionId)
    })

    it("is true for a snapshot when nothing has changed since it was taken", async () => {
      const snap = await appState.getDocumentSnapshot()
      expect(appState.isCurrentRevision(snap)).toBe(true)
    })

    it("is false when the document's revisionId has changed", () => {
      expect(appState.isCurrentRevision({ revisionId: "other-revision" })).toBe(false)
    })

    it("is true for a snapshot when storing a plugin's state while taking it changes revisionId", async () => {
      const tile = appState.document.content!.createOrShowTile(kWebViewTileType)!
      const webView = tile.content as IWebViewModel
      webView.setDataInteractiveController({
        call(message: unknown, callback: (result: unknown) => void) {
          callback({ values: { step: 1 } })
        }
      } as unknown as iframePhone.IframePhoneRpcEndpoint)
      // with monitoring on, as in the app, storing the plugin's state adds a history entry,
      // which changes revisionId
      appState.enableDocumentMonitoring()
      try {
        const snap = await appState.getDocumentSnapshot()
        expect(treeManager.revisionId).not.toBe("saved-revision")
        // revisionId is read after serializing, so the snapshot has the new one
        expect(snap.revisionId).toBe(treeManager.revisionId)
        expect(appState.isCurrentRevision(snap)).toBe(true)
      } finally {
        appState.disableDocumentMonitoring()
        webView.setDataInteractiveController(undefined)
        appState.document.content!.deleteTile(tile.id)
      }
    })

    it("is false when a plugin reported a change after the snapshot, without changing revisionId", async () => {
      const revisionId = treeManager.revisionId
      const snap = await appState.getDocumentSnapshot()

      appState.markDocumentDirty()
      expect(treeManager.revisionId).toBe(revisionId)
      expect(appState.isCurrentRevision(snap)).toBe(false)

      // a snapshot taken after the change is current
      expect(appState.isCurrentRevision(await appState.getDocumentSnapshot())).toBe(true)
    })

    it("tracks each snapshot separately, and checking one doesn't affect the others", async () => {
      const first = await appState.getDocumentSnapshot()
      const second = await appState.getDocumentSnapshot()
      appState.markDocumentDirty()
      const third = await appState.getDocumentSnapshot()

      // checking the first snapshot, as when its save completes, doesn't make the second look current
      expect(appState.isCurrentRevision(first)).toBe(false)
      expect(appState.isCurrentRevision(second)).toBe(false)
      expect(appState.isCurrentRevision(third)).toBe(true)
      // checking again gives the same answers
      expect(appState.isCurrentRevision(first)).toBe(false)
      expect(appState.isCurrentRevision(second)).toBe(false)
      expect(appState.isCurrentRevision(third)).toBe(true)
    })

    it("compares only the revisionId of a snapshot that didn't come from getDocumentSnapshot", async () => {
      const snap = await appState.getDocumentSnapshot()
      const copy = { ...snap }
      appState.markDocumentDirty()
      expect(appState.isCurrentRevision(snap)).toBe(false)
      expect(appState.isCurrentRevision(copy)).toBe(true)
    })

    it("is false for a snapshot when a plugin reported a change while it was being taken", async () => {
      const tile = appState.document.content!.createOrShowTile(kWebViewTileType)!
      const webView = tile.content as IWebViewModel
      // the plugin replies with its state, then reports a change before the snapshot completes
      webView.setDataInteractiveController({
        call(message: unknown, callback: (result: unknown) => void) {
          callback({ values: { step: 1 } })
          appState.markDocumentDirty()
        }
      } as unknown as iframePhone.IframePhoneRpcEndpoint)
      try {
        const snap = await appState.getDocumentSnapshot()
        expect(appState.isCurrentRevision(snap)).toBe(false)
        // the next snapshot is current
        webView.setDataInteractiveController(undefined)
        expect(appState.isCurrentRevision(await appState.getDocumentSnapshot())).toBe(true)
      } finally {
        webView.setDataInteractiveController(undefined)
        appState.document.content!.deleteTile(tile.id)
      }
    })
  })

  it("markDocumentDirty tells the CFM the document is dirty", () => {
    // cfm is private, and appState is shared, so read the current CFM to restore it afterwards
    const { cfm } = appState as unknown as { cfm: CloudFileManager }
    const dirty = jest.fn()
    appState.setCFM({ client: { dirty } } as unknown as CloudFileManager)
    try {
      appState.markDocumentDirty()
      expect(dirty).toHaveBeenCalledWith(true)
    } finally {
      appState.setCFM(cfm)
    }
  })

  describe("setDocument dirty-state cleanup", () => {
    // cfm is private, and appState is shared, so read the current CFM to restore it afterwards
    let originalCfm: CloudFileManager
    beforeEach(() => {
      originalCfm = (appState as unknown as { cfm: CloudFileManager }).cfm
    })

    afterEach(() => {
      jest.useRealTimers()
      appState.disableDocumentMonitoring()
      appState.setCFM(originalCfm)
    })

    it("clears the dirty state on the next tick after a load, even if post-load work mutates revisionId", async () => {
      jest.useFakeTimers()

      const dirty = jest.fn()
      const cfm = { client: { dirty } } as unknown as CloudFileManager
      appState.setCFM(cfm)

      await appState.setDocument({ type: "CODAP" })

      // Simulate post-load fixup work that changes revisionId — this is what
      // CODAP-1308 was reporting: the dirty reaction would interpret the
      // change as a user edit and mark the document "Unsaved".
      const treeManager = appState.document.treeManagerAPI as TreeManagerType
      treeManager.setRevisionId("post-load-id")
      expect(dirty).toHaveBeenCalledWith(true)

      // Run the deferred cleanup scheduled by setDocument's setTimeout(0).
      jest.runOnlyPendingTimers()

      // The baseline revisionId is restored and CFM is told the doc is clean.
      expect(treeManager.revisionId).toBe("")
      expect(dirty).toHaveBeenLastCalledWith(false)
    })
  })
})

describe("AppState feature flags", () => {
  afterEach(() => {
    // setDocument enables document monitoring; tear it down so its observers
    // don't leak into later tests
    appState.disableDocumentMonitoring()
  })

  it("grants the open document's feature flags", async () => {
    await appState.setDocument({
      type: "CODAP", key: "test-flags", content: { featureFlags: ["residualPlot"] }
    })
    expect(featureFlagManager.isFeatureEnabled("residualPlot")).toBe(true)
  })

  it("revokes grants when a document without them is opened", async () => {
    await appState.setDocument({
      type: "CODAP", key: "test-flags-2", content: { featureFlags: ["residualPlot"] }
    })
    await appState.setDocument({ type: "CODAP", key: "test-flags-3", content: {} })
    expect(featureFlagManager.isFeatureEnabled("residualPlot")).toBe(false)
  })
})
