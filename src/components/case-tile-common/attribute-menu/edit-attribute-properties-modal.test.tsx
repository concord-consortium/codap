import { render, screen } from "@testing-library/react"
import { userEvent } from "@testing-library/user-event"
import { DataSetContext } from "../../../hooks/use-data-set-context"
import { DataSet } from "../../../models/data/data-set"
import { t } from "../../../utilities/translation/translate"
import { EditAttributePropertiesModal } from "./edit-attribute-properties-modal"

describe("EditAttributePropertiesModal date format", () => {
  const setup = (userType?: "date" | "numeric" | "categorical") => {
    const data = DataSet.create({ name: "data" })
    data.addAttribute({ id: "aId", name: "a", userType })
    data.addCases([{ __id__: "c1", aId: "2024-05-01" }])
    const attribute = data.attrFromID("aId")!
    const changeSpy = jest.spyOn(data, "applyModelChange").mockImplementation((fn: () => unknown) => fn())
    render(
      <DataSetContext.Provider value={data}>
        <EditAttributePropertiesModal attributeId="aId" isOpen={true} onClose={jest.fn()} />
      </DataSetContext.Provider>
    )
    return { attribute, changeSpy }
  }
  const apply = () => userEvent.click(screen.getByTestId("attr-properties-apply-button"))

  it("shows a Format menu and no Unit field for a date attribute", () => {
    setup("date")
    expect(screen.getByTestId("attr-date-style-select")).toBeInTheDocument()
    expect(screen.queryByTestId("attr-unit-input")).not.toBeInTheDocument()
  })

  it("sets the date style in a single editAttribute change", async () => {
    const { attribute, changeSpy } = setup("date")
    await userEvent.click(screen.getByTestId("attr-date-style-select"))
    await userEvent.click(screen.getByTestId("attr-date-style-option-long"))
    await apply()
    expect(attribute.dateStyle).toBe("long")
    expect(changeSpy).toHaveBeenCalledTimes(1)
    expect(changeSpy.mock.calls[0][1]).toMatchObject({ undoStringKey: "DG.Undo.caseTable.editAttribute" })
  })

  it("shows the Unit field and no Format menu after switching away from Date", async () => {
    setup("date")
    await userEvent.click(screen.getByTestId("attr-type-select"))
    const options = screen.getAllByTestId("attr-type-option")
    await userEvent.click(options.find(o => o.textContent === t("DG.CaseTable.attribute.type.numeric"))!)
    expect(screen.queryByTestId("attr-date-style-select")).not.toBeInTheDocument()
    expect(screen.getByTestId("attr-unit-input")).toBeInTheDocument()
  })

  it("applies the style when choosing no type makes the attribute an inferred date", async () => {
    const { attribute } = setup("categorical")
    expect(screen.queryByTestId("attr-date-style-select")).not.toBeInTheDocument()
    await userEvent.click(screen.getByTestId("attr-type-select"))
    const options = screen.getAllByTestId("attr-type-option")
    await userEvent.click(options.find(o => o.textContent === t("DG.CaseTable.attribute.type.none"))!)
    await userEvent.click(screen.getByTestId("attr-date-style-select"))
    await userEvent.click(screen.getByTestId("attr-date-style-option-long"))
    await apply()
    expect(attribute.userType).toBeUndefined()
    expect(attribute.type).toBe("date")
    expect(attribute.dateStyle).toBe("long")
  })

  it("shows no Format menu for a numeric attribute", () => {
    setup("numeric")
    expect(screen.queryByTestId("attr-date-style-select")).not.toBeInTheDocument()
    expect(screen.getByTestId("attr-unit-input")).toBeInTheDocument()
  })
})
