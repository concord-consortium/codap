import { comparer, reaction } from "mobx"
import { addDisposer, onAction } from "mobx-state-tree"
import { sendNotice } from "../../data-interactive/notification-batch"
import { Logger } from "../../lib/logger"
import { dependentCasesNotification } from "../data/data-set-notifications"
import { createFormulaAdapters } from "../formula/formula-adapter-registry"
import { FormulaManager } from "../formula/formula-manager"
import { ISharedDataSet, SharedDataSet, kSharedDataSetType } from "../shared/shared-data-set"
import { ITileEnvironment } from "../tiles/tile-environment"
import { DocumentModel, IDocumentModelSnapshot } from "./document"
import { IDocumentEnvironment } from "./document-environment"
import { SharedModelDocumentManager } from "./shared-model-document-manager"
import { endUndoRedoAnswer, handleUndoHistoryChangeForAnswer } from "../../data-interactive/undo-redo-answer"
import { AppHistoryService } from "../history/app-history-service"
import { IHistoryServiceEnv } from "../history/history-service"

/**
 * Create a DocumentModel and add a new sharedModelManager into its environment
 *
 * @param snapshot
 * @returns
 */
export const createDocumentModel = (snapshot?: IDocumentModelSnapshot) => {
  const sharedModelManager = new SharedModelDocumentManager()
  const formulaManager = new FormulaManager()
  const adapterApi = formulaManager.getAdapterApi()
  const historyService = new AppHistoryService()
  const fullEnvironment: ITileEnvironment & IHistoryServiceEnv & {documentEnv: IDocumentEnvironment} = {
    sharedModelManager,
    formulaManager,
    historyService,
    documentEnv: {}
  }

  const document = DocumentModel.create(snapshot, fullEnvironment)

  // initialize formula adapters after the document has been created
  setTimeout(() => formulaManager.addAdapters(createFormulaAdapters(adapterApi)))

  addDisposer(document, onAction(document, (call) => {
    if (!document.content || !call.path?.match(/\/content\/tileMap\//)) {
      return
    }
    const tileTypeId = call.path?.match(/\/content\/tileMap\/([^/]*)/)?.[1]
    if (tileTypeId) {
      const tile = document.content.tileMap.get(tileTypeId)
      tile?.onTileAction(call)
    }
  }))
  if (document.content) {
    sharedModelManager.setDocument(document.content)
  }

  // Keep the formula manager's set of datasets synchronized with the document's shared
  // datasets. A reaction (rather than a one-time registration) is required because
  // datasets can be added to the document after creation by paths that bypass the
  // explicit formulaManager.addDataSet() calls -- notably applySnapshot() when a Story
  // Builder "moment" is restored, and undo of a dataset deletion. An unregistered dataset
  // is invisible to the formula adapters, so its formula attributes are never recomputed:
  // after a moment restore they come back empty (the values are not serialized), and after
  // an undo the formula is left stale (CODAP-1348). Dataset removal is handled by a
  // disposer installed by addDataSet().
  addDisposer(document, reaction(
    () => sharedModelManager.getSharedModelsByType<typeof SharedDataSet>(kSharedDataSetType)
            .map((model: ISharedDataSet) => model.dataSet),
    dataSets => dataSets.forEach(dataSet => formulaManager.addDataSet(dataSet)),
    { name: "createDocumentModel.syncFormulaManagerDataSets", equals: comparer.shallow, fireImmediately: true }
  ))

  // configure logging
  fullEnvironment.log = function({ message, args, category, formatStr, replaceArgs, topic }) {
    Logger.log(message, args, category, { details: { formatStr, replaceArgs, topic } })
  }

  // configure notifications
  fullEnvironment.notify = function(message, callback, targetTileId, excludeTileId) {
    document.content?.broadcastMessage(message, callback, targetTileId, excludeTileId)
  }

  // tell plugins when formula values change because something they depend on changed (see FormulaManager)
  formulaManager.setDependentCasesHandler(dataSet => {
    const { message, callback } = dependentCasesNotification(dataSet)
    fullEnvironment.notify && sendNotice(fullEnvironment.notify, message, callback)
  })
  addDisposer(document, () => formulaManager.setDependentCasesHandler(undefined))

  historyService.setDependencies(fullEnvironment)

  // clearRedo on each new entry and when a change that can't be undone clears the redo list, clearUndo and
  // clearRedo when the history is erased, and undo or redo on document, as in V2 (undo_history.js). They go out
  // after the notices of the change being undone or redone, which may still be held (see notification-batch.ts).
  // a plugin answering undoAction or redoAction in the previous document has nothing to answer in this one
  endUndoRedoAnswer()
  document.treeManagerAPI?.undoManager.setHistoryListener((change, entryId) => {
    handleUndoHistoryChangeForAnswer(change)
    if (change === "add" || change === "clearRedo" || change === "clearUndo") {
      // keep the notices of entries in the history and of those still being recorded
      const undoManager = document.treeManagerAPI?.undoManager
      historyService.pruneUndoRedoNotices(new Set(undoManager?.liveHistoryEntryIds ?? []))
    }
    const { canUndo, canRedo } = document
    const broadcast = (message: { action: string, resource: string, values: Record<string, unknown> }) =>
      fullEnvironment.notify && sendNotice(fullEnvironment.notify, message as any, () => {})
    if (change === "add" || change === "clearRedo") {
      broadcast({
        action: "notify",
        resource: "undoChangeNotice",
        values: { operation: "clearRedo", canUndo, canRedo }
      })
    } else if (change === "clearUndo") {
      broadcast({
        action: "notify",
        resource: "undoChangeNotice",
        values: { operation: "clearUndo", canUndo, canRedo }
      })
    } else if (change === "undo") {
      broadcast({
        action: "notify",
        resource: "document",
        values: { operation: "undo", canUndo, canRedo }
      })
      // then the change's own notice, e.g. deleting the component an undone create made. V2 sent only the
      // change's notice when it had one (undo_history.js:160-169); the document notice still goes out here.
      historyService.sendUndoRedoNotices(entryId, "undo")
    } else {
      broadcast({
        action: "notify",
        resource: "document",
        values: { operation: "redo", canUndo, canRedo }
      })
      historyService.sendUndoRedoNotices(entryId, "redo")
    }
  })

  // In CLUE we handled exceptions thrown by DocumentModel.create and returned a document
  // with a contentError property. This way the document object would be treated like any
  // other document and when it was rendered it would show the error message instead of
  // the document content

  // In CODAP we just let the exception be thrown. It is caught higher in the stack and
  // the user is informed of the error in a dialog. Details of the error will be available
  // in the console. In the future we might want to include the `e.message` in some details
  // of the error dialog. This will help with bug reports

  return document
}
