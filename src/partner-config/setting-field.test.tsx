import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { useState } from "react"
import { PartnerConfigId } from "../models/partner-settings/partner-environment"
import { PartnerSettingName } from "../models/partner-settings/partner-settings-registry"
import { kDemoStorageNote } from "./partner-config-form"
import { SettingField } from "./setting-field"
import { getFlag, queryFlag } from "../test/partner-config-flags"

// two settings only this test knows, each of a type the form already edits
jest.mock("../models/partner-settings/partner-settings-registry", () =>
  require("../test/mock-partner-settings-registry").mockRegistryWith({
    hideBanner: { description: "Hide the banner", type: "boolean", group: "hidden" },
    partnerMotto: { description: "Partner motto", type: "string", group: "branding" }
  }))

const kId = "QrXXPTPCttyaWzII6app" as PartnerConfigId
const kMarkup = "<img src=x onerror=alert(1)>Partner"

function Harness({ name, initial, onChange }: {
  name: PartnerSettingName, initial: unknown, onChange?: (value: unknown) => void
}) {
  const [value, setValue] = useState(initial)
  return <SettingField name={name} value={value} environment="staging" configId={kId}
    onUpload={() => Promise.resolve()}
    onChange={next => { setValue(next); onChange?.(next) }} />
}

describe("SettingField", () => {
  it("edits an on/off setting with a checkbox labeled by its description", async () => {
    const onChange = jest.fn()
    render(<Harness name="hidePlugins" initial={undefined} onChange={onChange} />)
    const box = screen.getByRole("checkbox", { name: "Hide the Plugins button on the tool shelf" })
    expect(box).toHaveAttribute("data-testid", "partner-config-setting-hide-plugins")
    await userEvent.click(box)
    expect(onChange).toHaveBeenLastCalledWith(true)
    await userEvent.click(box)
    expect(onChange).toHaveBeenLastCalledWith(false)
  })

  it("names each checkbox's label for its id, so the label names it for every screen reader", () => {
    render(<>
      <Harness name="hidePlugins" initial={undefined} />
      <Harness name="hideGoogleDrive" initial={undefined} />
           </>)
    const labels = [
      "Hide the Plugins button on the tool shelf", "Hide Google Drive in the Open, Save and export dialogs"
    ]
    const boxes = labels.map(name => screen.getByRole("checkbox", { name }))
    expect(boxes[0].id).not.toBe(boxes[1].id)
    labels.forEach((label, i) => {
      expect(boxes[i].id).not.toBe("")
      expect(screen.getByText(label, { selector: "label" })).toHaveAttribute("for", boxes[i].id)
    })
  })

  it("edits text and links with a text input labeled by the description", async () => {
    const onChange = jest.fn()
    render(<Harness name="partnerTermsUrl" initial={undefined} onChange={onChange} />)
    const input = screen.getByRole("textbox", { name: "Link to the partner's terms of use" })
    expect(input).toHaveAttribute("inputmode", "url")
    await userEvent.type(input, "https://x.org")
    expect(onChange).toHaveBeenLastCalledWith("https://x.org")
  })

  it("never shows a setting's name", () => {
    const { container } = render(<Harness name="partnerName" initial="Partner" />)
    expect(container.textContent).not.toContain("partnerName")
    expect(screen.getByRole("textbox", { name: "Partner name, shown in the About dialog" })).toHaveValue("Partner")
  })

  it("shows markup as literal text, with its flag tied to the input", () => {
    render(<Harness name="partnerName" initial={kMarkup} />)
    const input = screen.getByRole("textbox")
    expect(input).toHaveValue(kMarkup)
    expect(screen.queryByRole("img")).toBeNull()
    const flag = getFlag()
    expect(flag).toHaveTextContent("CODAP drops text containing < or >.")
    expect(input.getAttribute("aria-describedby")).toBe(flag.id)
    expect(input).toHaveAttribute("aria-invalid", "true")
  })

  it("marks a text input invalid only while its value is flagged", () => {
    render(<Harness name="partnerName" initial="Partner" />)
    expect(screen.getByRole("textbox")).toHaveAttribute("aria-invalid", "false")
  })

  it("offers only Clear for a value of the wrong JSON type, and Clear unsets it", async () => {
    const onChange = jest.fn()
    render(<Harness name="partnerName" initial={3} onChange={onChange} />)
    expect(screen.queryByRole("textbox")).toBeNull()
    const flag = getFlag()
    expect(flag).toHaveTextContent("Not text; CODAP drops it.")
    const clear = screen.getByRole("button", { name: "Clear Partner name, shown in the About dialog" })
    expect(clear).toHaveAttribute("aria-describedby", flag.id)
    await userEvent.click(screen.getByTestId("partner-config-clear-partner-name"))
    expect(onChange).toHaveBeenCalledWith(undefined)
    expect(queryFlag()).toBeNull()
  })

  it("offers only Clear for a document list that isn't a list", async () => {
    const onChange = jest.fn()
    render(<Harness name="partnerDocuments" initial="abc" onChange={onChange} />)
    expect(screen.queryByRole("button", { name: "Add document" })).toBeNull()
    await userEvent.click(screen.getByTestId("partner-config-clear-partner-documents"))
    expect(onChange).toHaveBeenCalledWith(undefined)
  })

  it.each<[PartnerSettingName, string, unknown]>([
    ["partnerLogo", "partner-config-clear-partner-logo", null],
    ["partnerLogo", "partner-config-clear-partner-logo", { alt: "Logo" }],
    ["partnerDocuments", "partner-config-clear-partner-documents", null]
  ])("offers Clear for a %s value with no usable shape: %p", async (name, clear, initial) => {
    const onChange = jest.fn()
    render(<Harness name={name} initial={initial} onChange={onChange} />)
    await userEvent.click(screen.getByTestId(clear))
    expect(onChange).toHaveBeenCalledWith(undefined)
  })

  it("always shows the demo storage note, tied to its input", () => {
    render(<Harness name="partnerStorageDemoLabel" initial={undefined} />)
    const note = screen.getByText(kDemoStorageNote)
    expect(screen.getByRole("textbox").getAttribute("aria-describedby")).toBe(note.id)
  })

  it("renders a new setting of an existing type with no field code", () => {
    const props = { environment: "staging" as const, configId: kId, onUpload: jest.fn(), onChange: jest.fn() }
    render(<>
      <SettingField {...props} name={"hideBanner" as PartnerSettingName} value={true} />
      <SettingField {...props} name={"partnerMotto" as PartnerSettingName} value="Data for all" />
           </>)
    expect(screen.getByRole("checkbox", { name: "Hide the banner" })).toBeChecked()
    expect(screen.getByTestId("partner-config-setting-hide-banner")).toBeChecked()
    expect(screen.getByRole("textbox", { name: "Partner motto" })).toHaveValue("Data for all")
  })
})
