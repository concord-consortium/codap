import { act, render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { useState } from "react"
import { PartnerConfigId } from "../models/partner-settings/partner-environment"
import { kLogoTypeMessage } from "./partner-config-service"
import { SettingField } from "./setting-field"
import { getFlag } from "../test/partner-config-flags"

const kId = "QrXXPTPCttyaWzII6app" as PartnerConfigId
const kPrefix = "partner-config-setting-partner-logo"

function Harness({ initial, onUpload, onChange }: {
  initial?: unknown, onUpload?: jest.Mock, onChange?: jest.Mock
}) {
  const [value, setValue] = useState(initial)
  return <SettingField name="partnerLogo" value={value} environment="staging" configId={kId}
    onUpload={onUpload ?? jest.fn(() => Promise.resolve())}
    onChange={next => { setValue(next); onChange?.(next) }} />
}

const byTestId = (suffix: string) => screen.getByTestId(`${kPrefix}-${suffix}`)

describe("LogoField", () => {
  it("offers an upload without a logo, and a replace with one", () => {
    const { unmount } = render(<Harness />)
    expect(byTestId("upload")).toHaveTextContent("Upload logo…")
    expect(screen.queryByTestId(`${kPrefix}-remove`)).toBeNull()
    unmount()
    render(<Harness initial={{ file: "a.png", alt: "Partner" }} />)
    expect(byTestId("upload")).toHaveTextContent("Replace logo…")
    expect(byTestId("preview")).toHaveAttribute("src",
      `https://token-service-files.s3.amazonaws.com/codap-partner-config/${kId}/a.png`)
    expect(byTestId("preview")).toHaveAttribute("alt", "Partner")
  })

  it("uploads a chosen file through onUpload with the setting's name", async () => {
    const onUpload = jest.fn(() => Promise.resolve())
    render(<Harness onUpload={onUpload} />)
    const file = new File(["x"], "logo.png", { type: "image/png" })
    await userEvent.upload(byTestId("file"), file)
    expect(onUpload).toHaveBeenCalledWith("partnerLogo", file)
    expect(screen.getByRole("status")).toBeEmptyDOMElement()
  })

  it("keeps saying Uploading… until the latest chosen file's upload finishes", async () => {
    const finishes: Array<() => void> = []
    const onUpload = jest.fn(() => new Promise<void>(resolve => { finishes.push(resolve) }))
    render(<Harness onUpload={onUpload} />)
    await userEvent.upload(byTestId("file"), new File(["x"], "a.png", { type: "image/png" }))
    await userEvent.upload(byTestId("file"), new File(["y"], "b.png", { type: "image/png" }))
    await act(async () => finishes[0]())
    expect(screen.getByRole("status")).toHaveTextContent("Uploading…")
    await act(async () => finishes[1]())
    expect(screen.getByRole("status")).toBeEmptyDOMElement()
  })

  it("refuses a file type CODAP can't show, without uploading", async () => {
    const onUpload = jest.fn(() => Promise.resolve())
    render(<Harness onUpload={onUpload} />)
    await userEvent.upload(byTestId("file"), new File(["<svg/>"], "logo.svg", { type: "image/svg+xml" }),
      { applyAccept: false })
    expect(onUpload).not.toHaveBeenCalled()
    expect(screen.getByRole("status")).toHaveTextContent(kLogoTypeMessage)
  })

  it("keeps the type message when an earlier upload finishes after a refused file", async () => {
    let finish: () => void = () => undefined
    render(<Harness onUpload={jest.fn(() => new Promise<void>(resolve => { finish = resolve }))} />)
    await userEvent.upload(byTestId("file"), new File(["x"], "logo.png", { type: "image/png" }))
    await userEvent.upload(byTestId("file"), new File(["<svg/>"], "logo.svg", { type: "image/svg+xml" }),
      { applyAccept: false })
    await act(async () => finish())
    expect(screen.getByRole("status")).toHaveTextContent(kLogoTypeMessage)
  })

  it("puts focus on Upload logo when the logo is removed", async () => {
    render(<Harness initial={{ file: "a.png", alt: "Partner" }} />)
    await userEvent.click(byTestId("remove"))
    expect(byTestId("upload")).toHaveFocus()
    expect(byTestId("upload")).toHaveTextContent("Upload logo…")
  })

  it("reports a failed upload", async () => {
    render(<Harness onUpload={jest.fn(() => Promise.reject(new Error("Access Denied.")))} />)
    await userEvent.upload(byTestId("file"), new File(["x"], "logo.png", { type: "image/png" }))
    expect(screen.getByRole("status")).toHaveTextContent("The upload failed: Access Denied.")
  })

  it("edits the alt text and removes the logo", async () => {
    const onChange = jest.fn()
    render(<Harness initial={{ file: "a.png", alt: "" }} onChange={onChange} />)
    await userEvent.type(byTestId("alt"), "P")
    expect(onChange).toHaveBeenLastCalledWith({ file: "a.png", alt: "P" })
    await userEvent.click(byTestId("remove"))
    expect(onChange).toHaveBeenLastCalledWith(undefined)
  })

  it("ties the alt text input to the field's flag, with ids that include the setting's name", () => {
    render(<Harness initial={{ file: "a.png", alt: "" }} />)
    const flag = getFlag()
    expect(flag).toHaveTextContent("The logo needs alt text.")
    expect(byTestId("alt")).toHaveAttribute("aria-describedby", flag.id)
    expect(byTestId("alt")).toHaveAttribute("aria-invalid", "true")
    expect(byTestId("alt").id).toContain("partnerLogo")
    expect(screen.getByRole("group").getAttribute("aria-labelledby")).toContain("partnerLogo")
  })

  it("marks the alt text valid when it is set, and when the flag is the file name's", () => {
    const { unmount } = render(<Harness initial={{ file: "a.png", alt: "Logo" }} />)
    expect(byTestId("alt")).not.toHaveAttribute("aria-invalid", "true")
    unmount()
    render(<Harness initial={{ file: "a.svg", alt: "Logo" }} />)
    expect(getFlag()).toHaveTextContent("CODAP drops this logo's file name.")
    expect(byTestId("alt")).not.toHaveAttribute("aria-invalid", "true")
  })
})
