import { DndContext } from "@dnd-kit/core"
import { act, render, screen } from "@testing-library/react"
import { userEvent } from "@testing-library/user-event"
import React from "react"
import { DataSetContext } from "../../hooks/use-data-set-context"
import { ITileSelection, TileSelectionContext } from "../../hooks/use-tile-selection-context"
import { DataSet, toCanonical } from "../../models/data/data-set"
import { persistentState } from "../../models/persistent-state"
import { AttributeHeader } from "./attribute-header"

const tileSelection: ITileSelection = {
  isTileSelected: () => false,
  selectTile: () => undefined,
  addFocusIgnoreFn: () => () => null
}

function renderAttributeHeader(props: Partial<React.ComponentProps<typeof AttributeHeader>> = {}) {
  const data = DataSet.create()
  data.addAttribute({ name: "Species" })
  data.addCases(toCanonical(data, [{ Species: "Dog" }, { Species: "Cat" }]))
  const attribute = data.attributes[0]

  return {
    data,
    attribute,
    // dnd-kit's pointer sensor activates a drag on a synthetic click, which closes the menu
    // before it can open, so these tests exercise the non-draggable header.
    ...render(
      <DndContext>
        <TileSelectionContext.Provider value={tileSelection}>
          <DataSetContext.Provider value={data}>
            <AttributeHeader attributeId={attribute.id} draggable={false} {...props} />
          </DataSetContext.Provider>
        </TileSelectionContext.Provider>
      </DndContext>
    )
  }
}

describe("AttributeHeader", () => {
  // React warns about render-phase updates only once per rendering component per module
  // registry, so this must precede any other test in this file that opens the menu.
  it("opens and closes the attribute menu without triggering a render-phase state update", async () => {
    const user = userEvent.setup()
    const consoleErrorSpy = jest.spyOn(console, "error").mockImplementation(() => null)

    try {
      renderAttributeHeader()
      const button = screen.getByTestId("codap-attribute-button-0")
      await user.click(button)
      expect(button).toHaveAttribute("aria-expanded", "true")

      await user.keyboard("{Escape}")
      expect(button).toHaveAttribute("aria-expanded", "false")

      const renderPhaseWarnings = consoleErrorSpy.mock.calls
        .filter(args => String(args[0]).includes("Cannot update a component"))
      expect(renderPhaseWarnings).toEqual([])
    } finally {
      consoleErrorSpy.mockRestore()
    }
  })

  it("notifies the parent when the menu opens and closes", async () => {
    const user = userEvent.setup()
    const onOpenMenu = jest.fn()
    const onCloseMenu = jest.fn()

    renderAttributeHeader({ onOpenMenu, onCloseMenu })
    // no spurious notification on mount
    expect(onOpenMenu).not.toHaveBeenCalled()
    expect(onCloseMenu).not.toHaveBeenCalled()

    const button = screen.getByTestId("codap-attribute-button-0")
    await user.click(button)
    expect(onOpenMenu).toHaveBeenCalledTimes(1)
    expect(onCloseMenu).not.toHaveBeenCalled()

    await user.keyboard("{Escape}")
    expect(onCloseMenu).toHaveBeenCalledTimes(1)
    expect(onOpenMenu).toHaveBeenCalledTimes(1)
  })
})

describe("AttributeHeader suffix", () => {
  const dateValues = ["3/14/2026", "3/15/2026"]

  function renderHeader(attrProps: Record<string, unknown>,
                        props: Partial<React.ComponentProps<typeof AttributeHeader>> = {}) {
    const data = DataSet.create()
    data.addAttribute({ name: "When", ...attrProps })
    const attribute = data.attributes[0]
    render(
      <DndContext>
        <TileSelectionContext.Provider value={tileSelection}>
          <DataSetContext.Provider value={data}>
            <AttributeHeader attributeId={attribute.id} draggable={false} {...props} />
          </DataSetContext.Provider>
        </TileSelectionContext.Provider>
      </DndContext>
    )
    return { attribute }
  }
  const buttonText = () => screen.getByTestId("codap-attribute-button-0").textContent

  beforeEach(() => {
    persistentState.setDateFormat("MM/DD/YYYY")
  })
  afterEach(() => {
    // the header is still mounted when the format is reset
    act(() => persistentState.setDateFormat("auto"))
  })

  it("shows the date format of a numeric-style date attribute where units would go", () => {
    renderHeader({ values: dateValues })
    expect(buttonText()).toBe("When (mm/dd/yyyy)")
  })

  it("updates the hint when the global format changes", () => {
    renderHeader({ values: dateValues })
    act(() => persistentState.setDateFormat("DD.MM.YYYY"))
    expect(buttonText()).toBe("When (dd.mm.yyyy)")
  })

  it("shows no hint for an ISO-style date attribute", () => {
    renderHeader({ values: dateValues, dateStyle: "iso" })
    expect(buttonText()).toBe("When")
  })

  it("shows the hint and then the units of a date attribute, including to screen readers", () => {
    renderHeader({ values: dateValues, units: "UTC" })
    expect(buttonText()).toBe("When (mm/dd/yyyy, UTC)")
    expect(screen.getByRole("button", { name: "Attribute When (mm/dd/yyyy, UTC), open menu" })).toBeInTheDocument()
  })

  it("shows only the units of a date attribute in another style", () => {
    renderHeader({ values: dateValues, units: "UTC", dateStyle: "long" })
    expect(buttonText()).toBe("When (UTC)")
  })

  it("still shows the hint when a value is not a valid date", () => {
    renderHeader({ values: ["3/14/2026", "3/15/2026", "13/1/2026"] })
    expect(buttonText()).toBe("When (mm/dd/yyyy)")
  })

  it("shows the units of a numeric attribute", () => {
    renderHeader({ values: ["1", "2"], units: "kg" })
    expect(buttonText()).toBe("When (kg)")
  })

  it("shows no hint when units are hidden", () => {
    renderHeader({ values: dateValues }, { showUnits: false })
    expect(buttonText()).toBe("When")
  })
})
