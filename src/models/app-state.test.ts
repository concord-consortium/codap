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

  // This must run before any test that calls markDocumentDirty, since appState is shared and
  // pluginRevisionId only increases
  it("leaves pluginRevisionId out of snapshots until a plugin reports a change", async () => {
    const snap = await appState.getDocumentSnapshot()
    expect("pluginRevisionId" in snap).toBe(false)
    expect(appState.isCurrentSnapshot(snap)).toBe(true)
  })

  it("markDocumentDirty makes earlier snapshots out of date without changing revisionId", async () => {
    const treeManager = appState.document.treeManagerAPI as TreeManagerType
    const revisionId = treeManager.revisionId
    const before = await appState.getDocumentSnapshot()
    expect(appState.isCurrentSnapshot(before)).toBe(true)

    appState.markDocumentDirty()
    expect(treeManager.revisionId).toBe(revisionId)
    expect(appState.isCurrentSnapshot(before)).toBe(false)

    const after = await appState.getDocumentSnapshot()
    expect(after.pluginRevisionId).toBeGreaterThan(0)
    expect(appState.isCurrentSnapshot(after)).toBe(true)
  })

  it("isCurrentSnapshot compares both revisionId and pluginRevisionId", async () => {
    const snap = await appState.getDocumentSnapshot()
    expect(appState.isCurrentSnapshot(snap)).toBe(true)
    expect(appState.isCurrentSnapshot({ ...snap, revisionId: "other-revision" })).toBe(false)
    expect(appState.isCurrentSnapshot({ ...snap, pluginRevisionId: (snap.pluginRevisionId ?? 0) + 1 })).toBe(false)
  })

  it("a plugin change reported while a snapshot is being taken makes that snapshot out of date", async () => {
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
      expect(appState.isCurrentSnapshot(snap)).toBe(false)
      // the next snapshot is current
      webView.setDataInteractiveController(undefined)
      expect(appState.isCurrentSnapshot(await appState.getDocumentSnapshot())).toBe(true)
    } finally {
      webView.setDataInteractiveController(undefined)
      appState.document.content!.deleteTile(tile.id)
    }
  })

  it("markDocumentDirty tells the CFM the document is dirty", () => {
    const dirty = jest.fn()
    appState.setCFM({ client: { dirty } } as unknown as CloudFileManager)
    appState.markDocumentDirty()
    expect(dirty).toHaveBeenCalledWith(true)
  })

  describe("setDocument dirty-state cleanup", () => {
    afterEach(() => {
      jest.useRealTimers()
      appState.disableDocumentMonitoring()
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
