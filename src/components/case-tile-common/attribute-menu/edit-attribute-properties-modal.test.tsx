import { render, screen } from "@testing-library/react"
import { userEvent } from "@testing-library/user-event"
import { DataSetContext } from "../../../hooks/use-data-set-context"
import { DataSet } from "../../../models/data/data-set"
import { setDataSetNotificationAdapter } from "../../../models/data/data-set-notification-adapter"
import { V2DataSetNotificationAdapter } from "../../../models/data/data-set-notification-adapter-v2"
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

  it("shows a Format menu, named for its label, and the Unit field for a date attribute", () => {
    setup("date")
    expect(screen.getByRole("button", { name: /^Format Numeric$/ })).toBe(screen.getByTestId("attr-date-style-select"))
    expect(screen.getByTestId("attr-unit-input")).toBeInTheDocument()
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

  it("reports the new date style to plugins", async () => {
    setDataSetNotificationAdapter(V2DataSetNotificationAdapter)
    const { changeSpy } = setup("date")
    await userEvent.click(screen.getByTestId("attr-date-style-select"))
    await userEvent.click(screen.getByTestId("attr-date-style-option-iso"))
    await apply()
    const notify = changeSpy.mock.calls[0][1]?.notify as unknown as () => { message: { values: any[] } }
    expect(notify().message.values[0].result.attrs[0].v3).toEqual({ dateStyle: "iso" })
  })

  it("shows no Format menu after switching away from Date", async () => {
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

  it("shows the Format menu when choosing no type makes a numeric attribute holding dates a date", async () => {
    setup("numeric")
    expect(screen.queryByTestId("attr-date-style-select")).not.toBeInTheDocument()
    await userEvent.click(screen.getByTestId("attr-type-select"))
    const options = screen.getAllByTestId("attr-type-option")
    await userEvent.click(options.find(o => o.textContent === t("DG.CaseTable.attribute.type.none"))!)
    expect(screen.getByTestId("attr-date-style-select")).toBeInTheDocument()
  })

  it("shows no Format menu for a numeric attribute", () => {
    setup("numeric")
    expect(screen.queryByTestId("attr-date-style-select")).not.toBeInTheDocument()
    expect(screen.getByTestId("attr-unit-input")).toBeInTheDocument()
  })
})
