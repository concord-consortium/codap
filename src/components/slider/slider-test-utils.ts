import { when as mobxWhen } from "mobx"
import { getSnapshot, Instance } from "mobx-state-tree"
import { DIComponentInfo } from "../../data-interactive/data-interactive-types"
import { diComponentHandler } from "../../data-interactive/handlers/component-handler"
import { Logger } from "../../lib/logger"
import { appState } from "../../models/app-state"
import { DataSet, IDataSet } from "../../models/data/data-set"
import { IDocumentContentModel } from "../../models/document/document-content"
import { TreeManager } from "../../models/history/tree-manager"
import { setupTestDataset } from "../../test/dataset-test-utils"
import { toV3Id } from "../../utilities/codap-utils"
import { ISliderModel, isSliderModel } from "./slider-model"
import { kSliderIdPrefix } from "./slider-registration"

// adds a copy of the dataset, values included, to the document and returns the copy
export function addDataSetCopy(content: IDocumentContentModel, source: IDataSet): IDataSet {
  // attribute values are only included in the snapshot while it's prepared
  source.prepareSnapshot()
  const snapshot = getSnapshot(source)
  source.completeSnapshot()
  return content.createDataSet(snapshot).sharedDataSet.dataSet
}

// adds a dataset of one date attribute, "when", holding the given dates
export function addDates(content: IDocumentContentModel, dates: string[]): IDataSet {
  const source = DataSet.create({ name: "dates", collections: [{ name: "Events" }] })
  source.addAttribute({ name: "when", userType: "date" })
  source.addCases(dates.map(when => ({ when })), { canonicalize: true })
  return addDataSetCopy(content, source)
}

// a fresh document containing the standard test dataset ("data") and a default variable slider
export async function setupSliderAndData() {
  Logger.initializeLogger(appState.document)
  await appState.setDocument({ type: "CODAP" })
  const content: IDocumentContentModel = appState.document.content!
  const { dataset: source } = setupTestDataset()
  const dataSet = addDataSetCopy(content, source)
  const result = diComponentHandler.create!({}, { type: "slider" })
  const tile = content.tileMap.get(toV3Id(kSliderIdPrefix, (result.values as DIComponentInfo).id!))!
  const slider = tile.content as ISliderModel
  if (!isSliderModel(slider)) throw new Error("expected a slider tile")
  return { content, dataSet, tile, slider }
}

export interface ILoggedSliderEntry {
  message: string
  args?: Record<string, unknown>
  formatStr?: string
}

// Records the log entries and the component notices (their `values`) sent from now on.
export function spySliderEvents(content: IDocumentContentModel) {
  const logSpy = jest.spyOn(Logger, "log")
  const noticeSpy = jest.spyOn(content, "broadcastMessage")
  // a spy already installed by an earlier call keeps that call's records
  logSpy.mockClear()
  noticeSpy.mockClear()
  return {
    logs: (): ILoggedSliderEntry[] => logSpy.mock.calls.map(([message, args, , options]) => ({
      message, args,
      formatStr: (options as any)?.details?.formatStr
    })),
    notices: (): any[] => noticeSpy.mock.calls.filter(([message]) => message.resource === "component")
                                             .map(([message]) => message.values),
    clear: () => {
      logSpy.mockClear()
      noticeSpy.mockClear()
    }
  }
}

// Runs the test with the undo history recording; `settle` waits until the changes so far are in the history.
export async function withSliderHistory(test: (settle: () => Promise<void>) => Promise<void>) {
  const manager = appState.document.treeManagerAPI as Instance<typeof TreeManager>
  const settle = () => mobxWhen(() => manager.activeHistoryEntries.length === 0, { timeout: 500 })
  appState.document.treeMonitor!.enableMonitoring()
  try {
    await settle()
    await test(settle)
  }
  finally {
    appState.document.treeMonitor!.disableMonitoring()
  }
}
