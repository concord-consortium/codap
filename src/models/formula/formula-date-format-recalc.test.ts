import { when } from "mobx"
import { getSnapshot, Instance } from "mobx-state-tree"
import { Logger } from "../../lib/logger"
import { appState } from "../app-state"
import { DataSet } from "../data/data-set"
import { TreeManager } from "../history/tree-manager"
import { persistentState } from "../persistent-state"
import { AttributeFormulaAdapter } from "./attribute-formula-adapter"

// formula results are volatile rather than observable, so poll for them
async function waitFor(predicate: () => boolean) {
  for (let i = 0; i < 50 && !predicate(); ++i) {
    await new Promise(resolve => setTimeout(resolve, 10))
  }
  expect(predicate()).toBe(true)
}

describe("formulas that join a date with text", () => {
  beforeAll(() => AttributeFormulaAdapter.register())
  afterEach(() => persistentState.setDateFormat("auto"))

  async function setup() {
    persistentState.setDateFormat("MM/DD/YYYY")
    Logger.initializeLogger(appState.document)
    await appState.setDocument({ type: "CODAP" })
    const source = DataSet.create({ name: "dates", collections: [{ name: "Events" }] })
    source.addAttribute({ name: "when", userType: "date" })
    source.addAttribute({ name: "label", formula: { display: `when + " x"` } })
    source.addCases([{ when: "2026-03-14" }], { canonicalize: true })
    source.prepareSnapshot()
    const snapshot = getSnapshot(source)
    source.completeSnapshot()
    const dataSet = appState.document.content!.createDataSet(snapshot).sharedDataSet.dataSet
    const manager = appState.document.treeManagerAPI as Instance<typeof TreeManager>
    const settle = () => when(() => manager.activeHistoryEntries.length === 0, { timeout: 500 })
    const label = () => dataSet.getStrValueAtFullItemIndex(0, dataSet.attrIDFromName("label")!)
    await waitFor(() => label() !== "")
    return { dataSet, manager, settle, label }
  }

  it("are recalculated in the new format without an undo step, a document change or losing redo", async () => {
    const { dataSet, manager, settle, label } = await setup()
    expect(label()).toBe("03/14/2026 x")
    appState.document.treeMonitor!.enableMonitoring()
    try {
      await settle()
      // leave something to redo
      dataSet.applyModelChange(() => dataSet.setAttributeName(dataSet.attrIDFromName("when")!, "date"),
        { undoStringKey: "DG.Undo.caseTable.editAttribute", redoStringKey: "DG.Redo.caseTable.editAttribute" })
      await settle()
      manager.undoManager?.undo()
      await settle()
      expect(manager.undoStore.redoLevels).toBe(1)
      const { undoLevels } = manager.undoStore
      const { revisionId } = manager

      persistentState.setDateFormat("DD.MM.YYYY")
      await waitFor(() => label() === "14.03.2026 x")
      await settle()
      expect(manager.undoStore.undoLevels).toBe(undoLevels)
      expect(manager.undoStore.redoLevels).toBe(1)
      expect(manager.revisionId).toBe(revisionId)
    }
    finally {
      appState.document.treeMonitor!.disableMonitoring()
    }
  })
})
