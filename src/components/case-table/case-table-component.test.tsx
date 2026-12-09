import { DndContext } from "@dnd-kit/core"
import { act, render, screen } from "@testing-library/react"
import { userEvent } from '@testing-library/user-event'
import { getSnapshot } from "mobx-state-tree"
import { CaseTableComponent } from "./case-table-component"
import { CaseTableModel } from "./case-table-model"
import { DataSetContext } from "../../hooks/use-data-set-context"
import { ITileSelection, TileSelectionContext } from "../../hooks/use-tile-selection-context"
import { useKeyStates } from "../../hooks/use-key-states"
import { DataBroker } from "../../models/data/data-broker"
import { DataSet, toCanonical } from "../../models/data/data-set"
import { ITileModel, TileModel } from "../../models/tiles/tile-model"
import { persistentState } from "../../models/persistent-state"
import "./case-table-registration"

jest.mock("./case-table-shared.scss", () => ({
  headerRowHeight: "30"
}))

const UseKeyStatesWrapper = () => {
  useKeyStates()
  return null
}

describe("Case Table", () => {
  let broker: DataBroker
  let tile: ITileModel

  const tileSelection: ITileSelection = {
    isTileSelected() {
      return false
    },
    selectTile() {
    },
    addFocusIgnoreFn() {
      return () => null
    }
  }

  beforeEach(() => {
    broker = new DataBroker()
    tile = TileModel.create({ content: getSnapshot(CaseTableModel.create()) })
  })

  it("renders nothing with no broker", () => {
    render(
      <DndContext>
        <TileSelectionContext.Provider value={tileSelection}>
          <CaseTableComponent tile={tile}/>
        </TileSelectionContext.Provider>
      </DndContext>)
    expect(screen.queryByTestId("case-table")).not.toBeInTheDocument()
  })

  it("renders nothing with empty broker", () => {
    render(
      <DndContext>
        <TileSelectionContext.Provider value={tileSelection}>
          <CaseTableComponent tile={tile}/>
        </TileSelectionContext.Provider>
      </DndContext>)
    expect(screen.queryByTestId("case-table")).not.toBeInTheDocument()
  })

  it("renders table with data", () => {
    const data = DataSet.create()
    data.addAttribute({ name: "a"})
    data.addAttribute({ name: "b" })
    data.addCases(toCanonical(data, [{ a: 1, b: 2 }, { a: 3, b: 4 }]))
    broker.addDataSet(data)
    render(
      <TileSelectionContext.Provider value={tileSelection}>
        <DndContext>
          <DataSetContext.Provider value={data}>
            <CaseTableComponent tile={tile}/>
          </DataSetContext.Provider>
        </DndContext>
      </TileSelectionContext.Provider>)
    expect(screen.getByTestId("case-table")).toBeInTheDocument()
  })

  // Attribute-button testids are indexed within a collection, so in a hierarchical table each
  // collection needs its own testid to tell, e.g., the parent's first attribute from the child's.
  it("gives each collection in a hierarchical table an indexed testid", () => {
    const data = DataSet.create()
    const aAttr = data.addAttribute({ name: "a"})
    data.addAttribute({ name: "b" })
    data.addCases(toCanonical(data, [{ a: 1, b: 2 }, { a: 3, b: 4 }]))
    data.moveAttributeToNewCollection(aAttr.id)
    broker.addDataSet(data)
    render(
      <TileSelectionContext.Provider value={tileSelection}>
        <DndContext>
          <DataSetContext.Provider value={data}>
            <CaseTableComponent tile={tile}/>
          </DataSetContext.Provider>
        </DndContext>
      </TileSelectionContext.Provider>)
    expect(screen.getByTestId("collection-table-0")).toHaveClass(`collection-${data.collections[0].id}`)
    expect(screen.getByTestId("collection-table-1")).toHaveClass(`collection-${data.collections[1].id}`)
  })

  // recent changes, e.g. debouncing some callbacks, prevent this test from succeeding
  it.skip("selects rows when index cell is clicked", async () => {
    const user = userEvent.setup()
    const data = DataSet.create()
    data.addAttribute({ name: "a"})
    data.addAttribute({ name: "b" })
    data.addCases(toCanonical(data, [{ a: 1, b: 2 }, { a: 3, b: 4 }]))
    broker.addDataSet(data)
    const { rerender } = render((
      <DndContext>
        <DataSetContext.Provider value={data}>
          <UseKeyStatesWrapper/>
          <CaseTableComponent tile={tile}/>
        </DataSetContext.Provider>
      </DndContext>
    ))
    expect(screen.getByTestId("case-table")).toBeInTheDocument()
    const indexCells = screen.getAllByRole("rowheader")
    expect(indexCells.length).toBe(2)
    const indexContents = screen.getAllByTestId("codap-index-content-button")
    expect(indexContents.length).toBe(2)
    expect(data.selection.size).toBe(0)
    await user.click(indexContents[0])
    rerender((
      <DndContext>
        <DataSetContext.Provider value={data}>
          <UseKeyStatesWrapper/>
          <CaseTableComponent tile={tile}/>
        </DataSetContext.Provider>
      </DndContext>
    ))
    expect(data.selection.size).toBe(1)
    await user.keyboard('[ShiftLeft>]') // Press Shift (without releasing it)
    await user.click(indexContents[1])
    expect(data.selection.size).toBe(2)
  }, 10000)
})

describe("Case Table date format", () => {
  // jsdom has no layout, so the grid would otherwise virtualize away every cell
  const kSize = { configurable: true, get: () => 1000 }
  beforeEach(() => {
    Object.defineProperty(HTMLElement.prototype, "clientWidth", kSize)
    Object.defineProperty(HTMLElement.prototype, "clientHeight", kSize)
  })
  afterEach(() => {
    delete (HTMLElement.prototype as any).clientWidth
    delete (HTMLElement.prototype as any).clientHeight
    // the table is still mounted when the format is reset
    act(() => persistentState.setDateFormat("auto"))
  })

  // the rows are rebuilt in a reaction, which can take longer than findByText's default second on a busy CI worker
  const kRerenderWait = { timeout: 5000 }

  it("re-renders date cells when the global date format changes", async () => {
    persistentState.setDateFormat("MM/DD/YYYY")
    const broker = new DataBroker()
    const tile = TileModel.create({ content: getSnapshot(CaseTableModel.create()) })
    const data = DataSet.create()
    data.addAttribute({ name: "when", userType: "date" })
    data.addCases(toCanonical(data, [{ when: "3/4/2026" }]))
    broker.addDataSet(data)
    render(
      <TileSelectionContext.Provider value={{
        isTileSelected: () => false, selectTile: () => null, addFocusIgnoreFn: () => () => null
      }}>
        <DndContext>
          <DataSetContext.Provider value={data}>
            <CaseTableComponent tile={tile}/>
          </DataSetContext.Provider>
        </DndContext>
      </TileSelectionContext.Provider>)
    expect(await screen.findByText("03/04/2026", {}, kRerenderWait)).toBeInTheDocument()
    act(() => persistentState.setDateFormat("DD.MM.YYYY"))
    expect(await screen.findByText("04.03.2026", {}, kRerenderWait)).toBeInTheDocument()
    expect(screen.queryByText("03/04/2026")).not.toBeInTheDocument()
  })

  it("re-renders date cells when the attribute's date style changes", async () => {
    persistentState.setDateFormat("MM/DD/YYYY")
    const broker = new DataBroker()
    const tile = TileModel.create({ content: getSnapshot(CaseTableModel.create()) })
    const data = DataSet.create()
    const attr = data.addAttribute({ name: "when", userType: "date" })
    data.addCases(toCanonical(data, [{ when: "3/4/2026" }]))
    broker.addDataSet(data)
    render(
      <TileSelectionContext.Provider value={{
        isTileSelected: () => false, selectTile: () => null, addFocusIgnoreFn: () => () => null
      }}>
        <DndContext>
          <DataSetContext.Provider value={data}>
            <CaseTableComponent tile={tile}/>
          </DataSetContext.Provider>
        </DndContext>
      </TileSelectionContext.Provider>)
    expect(await screen.findByText("03/04/2026", {}, kRerenderWait)).toBeInTheDocument()
    act(() => attr.setDateStyle("iso"))
    expect(await screen.findByText("2026-03-04", {}, kRerenderWait)).toBeInTheDocument()
    expect(screen.queryByText("03/04/2026")).not.toBeInTheDocument()
  })
})
