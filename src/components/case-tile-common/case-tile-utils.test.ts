import { getSnapshot } from "mobx-state-tree"
import { appState } from "../../models/app-state"
import { IFreeTileLayout, isFreeTileLayout } from "../../models/document/free-tile-row"
import { ISharedDataSet } from "../../models/shared/shared-data-set"
import { getMetadataFromDataSet } from "../../models/shared/shared-data-utils"
import { uiState } from "../../models/ui-state"
import { setupTestDataset } from "../../test/dataset-test-utils"
import { convertToDate } from "../../utilities/date-utils"
import { kCaseCardTileType } from "../case-card/case-card-defs"
import "../case-card/case-card-registration"
import { kCaseTableTileType } from "../case-table/case-table-defs"
import "../case-table/case-table-registration"
import { onAnyAction } from "../../utilities/mst-utils"
import {
  applyCaseValueChanges, createOrShowTableOrCardForDataset, toggleCardTable, typedDatesInAttributeOrder,
  typedMonthYearsAsDates
} from "./case-tile-utils"

let mockDisplayDateOrder: "mdy" | "dmy" = "mdy"
jest.mock("../../utilities/date-order", () => ({
  ...jest.requireActual("../../utilities/date-order"),
  getDisplayDateOrder: () => mockDisplayDateOrder
}))

describe("createOrShowTableOrCardForDataset", () => {
  const documentContent = appState.document.content!
  // appState.document is a singleton that persists across tests, so datasets created here accumulate.
  // Capture the dataset created for *this* test (a pristine one with no tiles yet) instead of reaching
  // for getSharedDataSets(...)[0], which would target the first dataset created in the whole file.
  let sharedDataSet: ISharedDataSet

  beforeEach(() => {
    const { dataset } = setupTestDataset()
    sharedDataSet = documentContent.createDataSet(getSnapshot(dataset)).sharedDataSet
  })

  it("does not hide an already-visible table when called again", () => {
    const tile = createOrShowTableOrCardForDataset(sharedDataSet, kCaseTableTileType)!
    expect(tile).toBeDefined()
    expect(documentContent.isTileHidden(tile.id)).toBe(false)

    // Call again — should keep the table visible, not toggle it hidden
    const tile2 = createOrShowTableOrCardForDataset(sharedDataSet, kCaseTableTileType)!
    expect(tile2.id).toBe(tile.id)
    expect(documentContent.isTileHidden(tile.id)).toBe(false)
    expect(uiState.focusedTile).toBe(tile.id)
  })

  it("finds existing table via caseTableTileId when lastShownTableOrCardTileId is not set", () => {
    const tile = createOrShowTableOrCardForDataset(sharedDataSet, kCaseTableTileType)!
    expect(tile).toBeDefined()

    // Clear lastShownTableOrCardTileId to simulate import scenario
    const metadata = getMetadataFromDataSet(sharedDataSet.dataSet)!
    metadata.setLastShownTableOrCardTileId("")

    // Should still find and focus the existing table via caseTableTileId
    const tile2 = createOrShowTableOrCardForDataset(sharedDataSet, kCaseTableTileType)!
    expect(tile2.id).toBe(tile.id)
    expect(documentContent.isTileHidden(tile.id)).toBe(false)
    expect(uiState.focusedTile).toBe(tile.id)
  })

  it("unminimizes a minimized table when selected from the menu", () => {
    const tile = createOrShowTableOrCardForDataset(sharedDataSet, kCaseTableTileType)!
    expect(tile).toBeDefined()

    // Minimize the tile
    const tileLayout = documentContent.getTileLayoutById(tile.id)!
    expect(isFreeTileLayout(tileLayout)).toBe(true)
    ;(tileLayout as IFreeTileLayout).setMinimized(true)
    expect((tileLayout as IFreeTileLayout).isMinimized).toBe(true)

    // Call again — should restore the tile
    createOrShowTableOrCardForDataset(sharedDataSet, kCaseTableTileType)
    expect((tileLayout as IFreeTileLayout).isMinimized).toBeFalsy()
    expect(uiState.focusedTile).toBe(tile.id)
  })

  it("re-opens the last-shown card view when called with no tileType (CODAP-1370)", () => {
    const table = createOrShowTableOrCardForDataset(sharedDataSet, kCaseTableTileType)!
    // Toggle to case card view: hides the table, shows/creates the card, lastShown = card
    const card = toggleCardTable(documentContent, table.id)!
    expect(card.content.type).toBe(kCaseCardTileType)
    expect(documentContent.isTileHidden(table.id)).toBe(true)

    // Close (hide) the card, as the title-bar close button does (non-destructive)
    documentContent.toggleNonDestroyableTileVisibility(card.id)
    expect(documentContent.isTileHidden(card.id)).toBe(true)

    // Re-open from the tool-shelf menu (no explicit tileType): should restore the CARD, not the table
    const reopened = createOrShowTableOrCardForDataset(sharedDataSet)!
    expect(reopened.id).toBe(card.id)
    expect(reopened.content.type).toBe(kCaseCardTileType)
    expect(documentContent.isTileHidden(card.id)).toBe(false)
    expect(documentContent.isTileHidden(table.id)).toBe(true)
    expect(uiState.focusedTile).toBe(card.id)
  })

  it("shows the explicitly requested type, ignoring the last-shown view (plugin path)", () => {
    const table = createOrShowTableOrCardForDataset(sharedDataSet, kCaseTableTileType)!
    // Toggle to card view so lastShownTableOrCardTileId points at the card
    const card = toggleCardTable(documentContent, table.id)!
    expect(card.content.type).toBe(kCaseCardTileType)

    // A plugin that explicitly requests a case table should get the table, not the last-shown card
    const result = createOrShowTableOrCardForDataset(sharedDataSet, kCaseTableTileType)!
    expect(result.id).toBe(table.id)
    expect(result.content.type).toBe(kCaseTableTileType)
    expect(documentContent.isTileHidden(table.id)).toBe(false)
  })
})

describe("applyCaseValueChanges", () => {
  it("creates an undo entry and updates the value when a value changes", () => {
    const { dataset, a3 } = setupTestDataset()
    const itemId = dataset.getItemAtIndex(0)!.__id__
    const spy = jest.spyOn(dataset, "applyModelChange")

    applyCaseValueChanges(dataset, [{ __id__: itemId, [a3.id]: 99 }], undefined, [a3.id])

    expect(spy).toHaveBeenCalledTimes(1)
    expect(dataset.getStrValue(itemId, a3.id)).toBe("99")
  })

  it("skips no-op changes when values match current (the CODAP-1277 regression)", () => {
    const { dataset, a3 } = setupTestDataset()
    const itemId = dataset.getItemAtIndex(0)!.__id__
    const currentValue = dataset.getStrValue(itemId, a3.id)
    const spy = jest.spyOn(dataset, "applyModelChange")

    applyCaseValueChanges(dataset, [{ __id__: itemId, [a3.id]: currentValue }], undefined, [a3.id])

    expect(spy).not.toHaveBeenCalled()
  })

  it("only checks attributes listed in affectedAttributes", () => {
    const { dataset, a3, a4 } = setupTestDataset()
    const itemId = dataset.getItemAtIndex(0)!.__id__
    const a3Current = dataset.getStrValue(itemId, a3.id)
    const spy = jest.spyOn(dataset, "applyModelChange")

    // a4 carries a different value, but affectedAttributes restricts the check to a3 (matches),
    // so the call is treated as a no-op and skipped.
    applyCaseValueChanges(
      dataset,
      [{ __id__: itemId, [a3.id]: a3Current, [a4.id]: 999 }],
      undefined,
      [a3.id]
    )

    expect(spy).not.toHaveBeenCalled()
  })

  it("checks all attributes in the case when affectedAttributes is omitted", () => {
    const { dataset, a4 } = setupTestDataset()
    const itemId = dataset.getItemAtIndex(0)!.__id__
    const spy = jest.spyOn(dataset, "applyModelChange")

    applyCaseValueChanges(dataset, [{ __id__: itemId, [a4.id]: 999 }])

    expect(spy).toHaveBeenCalledTimes(1)
    expect(dataset.getStrValue(itemId, a4.id)).toBe("999")
  })
})

describe("applyCaseValueChanges date order", () => {
  afterEach(() => {
    mockDisplayDateOrder = "mdy"
  })

  it("records the display order when the first numeric date is entered", () => {
    mockDisplayDateOrder = "dmy"
    const { dataset, a3 } = setupTestDataset()
    const itemId = dataset.getItemAtIndex(0)!.__id__
    expect(a3.assumedDateOrder).toBeUndefined()
    applyCaseValueChanges(dataset, [{ __id__: itemId, [a3.id]: "1/2/2003" }], undefined, [a3.id])
    expect(a3.assumedDateOrder).toBe("dmy")
  })

  it("records the order before the values are written, so formulas recalculated by the write see it", () => {
    mockDisplayDateOrder = "dmy"
    const { dataset, a3 } = setupTestDataset()
    const itemId = dataset.getItemAtIndex(0)!.__id__
    const orderSeenAfterWrite: Array<string | undefined> = []
    const dispose = onAnyAction(dataset, () => { orderSeenAfterWrite.push(a3.assumedDateOrder) })
    applyCaseValueChanges(dataset, [{ __id__: itemId, [a3.id]: "1/2/2003" }], undefined, [a3.id])
    dispose()
    expect(orderSeenAfterWrite.length).toBeGreaterThan(0)
    expect(orderSeenAfterWrite.every(order => order === "dmy")).toBe(true)
  })

  it("keeps month-first when the attribute already holds numeric dates that were read that way", () => {
    mockDisplayDateOrder = "dmy"
    const { dataset, a3 } = setupTestDataset()
    const [id0, id1, id2] = [0, 1, 2].map(index => dataset.getItemAtIndex(index)!.__id__)
    dataset.setCaseValues([{ __id__: id0, [a3.id]: "3/4/2026" }, { __id__: id1, [a3.id]: "5/6/2026" }])
    expect(a3.assumedDateOrder).toBeUndefined()
    expect(a3.formulaDateValue("3/4/2026")).toMatch(/^2026-03-04/)
    applyCaseValueChanges(dataset, [{ __id__: id2, [a3.id]: "7/8/2026" }], undefined, [a3.id])
    expect(a3.dateOrder).toBe("mdy")
    expect(a3.formulaDateValue(a3.strValue(0))).toMatch(/^2026-03-04/)
  })

  it("keeps an existing assumption", () => {
    mockDisplayDateOrder = "dmy"
    const { dataset, a3 } = setupTestDataset()
    const itemId = dataset.getItemAtIndex(0)!.__id__
    a3.setAssumedDateOrder("mdy")
    applyCaseValueChanges(dataset, [{ __id__: itemId, [a3.id]: "1/2/2003" }], undefined, [a3.id])
    expect(a3.assumedDateOrder).toBe("mdy")
  })

  it("records nothing for values that are not numeric dates", () => {
    mockDisplayDateOrder = "dmy"
    const { dataset, a3 } = setupTestDataset()
    const itemId = dataset.getItemAtIndex(0)!.__id__
    applyCaseValueChanges(dataset, [{ __id__: itemId, [a3.id]: "hello" }], undefined, [a3.id])
    applyCaseValueChanges(dataset, [{ __id__: itemId, [a3.id]: "2003-02-01" }], undefined, [a3.id])
    expect(a3.assumedDateOrder).toBeUndefined()
  })
})

describe("dates typed with no stored text in view", () => {
  afterEach(() => {
    mockDisplayDateOrder = "mdy"
  })

  // a3 holds month-first dates in its first two items; the rest are emptied
  const setup = () => {
    const { dataset, a3 } = setupTestDataset()
    const ids = dataset.items.map(item => item.__id__)
    dataset.setCaseValues(ids.map((id, index) =>
      ({ __id__: id, [a3.id]: ["3/4/2026", "3/14/2026"][index] ?? "" })))
    return { dataset, a3, ids }
  }

  it("are read in the display order and stored in the attribute's order", () => {
    mockDisplayDateOrder = "dmy"
    const { dataset, a3, ids } = setup()
    applyCaseValueChanges(dataset, [{ __id__: ids[2], [a3.id]: "5/3/2026" }], undefined, [a3.id])
    expect(dataset.getStrValue(ids[2], a3.id)).toBe("3/5/2026")
    // a dotted date reads day-first, so it's stored with slashes; a time is kept
    applyCaseValueChanges(dataset, [{ __id__: ids[3], [a3.id]: "14.3.2026 10:00" }], undefined, [a3.id])
    expect(dataset.getStrValue(ids[3], a3.id)).toBe("3/14/2026 10:00")
    expect(a3.dateOrder).toBe("mdy")
    expect(a3.formulaDateValue(dataset.getStrValue(ids[2], a3.id)!)).toMatch(/^2026-03-05/)
  })

  it("keep a date that is only valid in the attribute's order as typed", () => {
    mockDisplayDateOrder = "dmy"
    const { dataset, a3, ids } = setup()
    applyCaseValueChanges(dataset, [{ __id__: ids[2], [a3.id]: "3/15/2026" }], undefined, [a3.id])
    expect(dataset.getStrValue(ids[2], a3.id)).toBe("3/15/2026")
  })

  it("aren't rewritten when the stored text was being edited", () => {
    mockDisplayDateOrder = "dmy"
    const { dataset, a3, ids } = setup()
    applyCaseValueChanges(dataset, [{ __id__: ids[0], [a3.id]: "3/5/2026" }], undefined, [a3.id])
    expect(dataset.getStrValue(ids[0], a3.id)).toBe("3/5/2026")
    expect(a3.formulaDateValue("3/5/2026")).toMatch(/^2026-03-05/)
  })

  it("aren't rewritten when the attribute takes the display order", () => {
    mockDisplayDateOrder = "dmy"
    const { dataset, a3 } = setupTestDataset()
    const ids = dataset.items.map(item => item.__id__)
    dataset.setCaseValues(ids.map(id => ({ __id__: id, [a3.id]: "" })))
    applyCaseValueChanges(dataset, [{ __id__: ids[0], [a3.id]: "5/3/2026" }], undefined, [a3.id])
    expect(dataset.getStrValue(ids[0], a3.id)).toBe("5/3/2026")
    expect(a3.assumedDateOrder).toBe("dmy")
  })

  it("follow an assumption recorded in another display order", () => {
    mockDisplayDateOrder = "dmy"
    const { dataset, a3 } = setupTestDataset()
    const ids = dataset.items.map(item => item.__id__)
    dataset.setCaseValues(ids.map(id => ({ __id__: id, [a3.id]: "" })))
    a3.setAssumedDateOrder("mdy")
    expect(typedDatesInAttributeOrder(dataset, { [a3.id]: "5/3/2026", other: 1 }, () => true))
      .toEqual({ [a3.id]: "3/5/2026", other: 1 })
    expect(typedDatesInAttributeOrder(dataset, { [a3.id]: "5/3/2026" }, () => false)).toEqual({ [a3.id]: "5/3/2026" })
  })
})

describe("typed month and year", () => {
  it("stores a dotted month and year typed into a date attribute as that month", () => {
    const { dataset, a3 } = setupTestDataset()
    a3.setUserType("date")
    const itemId = dataset.getItemAtIndex(0)!.__id__
    applyCaseValueChanges(dataset, [{ __id__: itemId, [a3.id]: "04.2026" }], undefined, [a3.id])
    expect(a3.strValue(0)).toBe("04/2026")
    expect(convertToDate(a3.strValue(0))).toEqual(new Date(2026, 3, 1))
  })

  it("leaves a dotted number typed into an attribute that isn't a date alone", () => {
    const { dataset, a3 } = setupTestDataset()
    const itemId = dataset.getItemAtIndex(0)!.__id__
    applyCaseValueChanges(dataset, [{ __id__: itemId, [a3.id]: "04.2026" }], undefined, [a3.id])
    expect(a3.strValue(0)).toBe("04.2026")
    expect(typedMonthYearsAsDates(dataset, { [a3.id]: "04.2026", other: 1 })).toEqual({ [a3.id]: "04.2026", other: 1 })
  })

  it("leaves a cell's stored text alone when it is committed unchanged", () => {
    const { dataset, a3 } = setupTestDataset()
    a3.setUserType("date")
    const itemId = dataset.getItemAtIndex(0)!.__id__
    dataset.setCaseValues([{ __id__: itemId, [a3.id]: "04.2026" }])
    expect(typedMonthYearsAsDates(dataset, { __id__: itemId, [a3.id]: "04.2026" }))
      .toEqual({ __id__: itemId, [a3.id]: "04.2026" })
    expect(typedMonthYearsAsDates(dataset, { __id__: itemId, [a3.id]: "05.2026" }))
      .toEqual({ __id__: itemId, [a3.id]: "05/2026" })
  })

  it("keeps a column inferred as dates a date column", () => {
    const { dataset, a3 } = setupTestDataset()
    const ids = dataset.items.map(item => item.__id__)
    dataset.setCaseValues(ids.map(id => ({ __id__: id, [a3.id]: "2026-01-15" })))
    expect(a3.userType).toBeUndefined()
    expect(a3.type).toBe("date")
    applyCaseValueChanges(dataset, [{ __id__: ids[0], [a3.id]: "04.2026" }], undefined, [a3.id])
    applyCaseValueChanges(dataset, [{ __id__: ids[1], [a3.id]: "5/2026" }], undefined, [a3.id])
    expect([a3.strValue(0), a3.strValue(1)]).toEqual(["04/2026", "5/2026"])
    expect(a3.type).toBe("date")
  })

  it("converts only month and year values", () => {
    const { dataset, a3 } = setupTestDataset()
    a3.setUserType("date")
    expect(typedMonthYearsAsDates(dataset, { [a3.id]: "4.2026" })).toEqual({ [a3.id]: "4/2026" })
    expect(typedMonthYearsAsDates(dataset, { [a3.id]: "14.3.2026" })).toEqual({ [a3.id]: "14.3.2026" })
  })
})
