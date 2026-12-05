import { act, render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { ConfigPicker, CreateConfigForm } from "./config-list"
import { PartnerConfigResource } from "./partner-config-service"
import { getFlags } from "../test/partner-config-flags"

function resource(id: string, name: string) {
  return { id, name, description: `${name} description` } as unknown as PartnerConfigResource
}

const kApple = resource("AAAAAAAAAAAAAAAAAAAA", "Apple")
const kZebra = resource("ZZZZZZZZZZZZZZZZZZZZ", "Zebra")

describe("ConfigPicker", () => {
  it("lists the configs in the order given, with a prompt to pick one", () => {
    render(<ConfigPicker configs={[kApple, kZebra]} onSelect={jest.fn()} onStartCreate={jest.fn()} />)
    expect(screen.getAllByRole("option").map(option => option.textContent))
      .toEqual(["Pick a config…", "Apple", "Zebra"])
    expect(screen.getByRole("combobox", { name: "Config" })).toHaveValue("")
  })

  it("says when there are no configs", () => {
    render(<ConfigPicker configs={[]} onSelect={jest.fn()} onStartCreate={jest.fn()} />)
    expect(screen.getByRole("option")).toHaveTextContent("No configs yet")
  })

  it("shows the picked config and reports a new pick", async () => {
    const onSelect = jest.fn()
    render(<ConfigPicker configs={[kApple, kZebra]} selectedId={kApple.id} onSelect={onSelect}
      onStartCreate={jest.fn()} />)
    expect(screen.getByRole("combobox")).toHaveValue(kApple.id)
    await userEvent.selectOptions(screen.getByRole("combobox"), "Zebra")
    expect(onSelect).toHaveBeenCalledWith(kZebra)
  })

  it("starts a new config", async () => {
    const onStartCreate = jest.fn()
    render(<ConfigPicker configs={[]} onSelect={jest.fn()} onStartCreate={onStartCreate} />)
    await userEvent.click(screen.getByRole("button", { name: "New config" }))
    expect(onStartCreate).toHaveBeenCalled()
  })
})

describe("CreateConfigForm", () => {
  it("focuses the name", () => {
    render(<CreateConfigForm onCreate={jest.fn()} onCancel={jest.fn()} />)
    expect(screen.getByRole("textbox", { name: "Name" })).toHaveFocus()
  })

  it("refuses blank or whitespace-only fields, with each flag tied to its input", async () => {
    const onCreate = jest.fn()
    render(<CreateConfigForm onCreate={onCreate} onCancel={jest.fn()} />)
    await userEvent.type(screen.getByRole("textbox", { name: "Description" }), "   ")
    await userEvent.click(screen.getByRole("button", { name: "Create" }))
    expect(onCreate).not.toHaveBeenCalled()
    const [nameFlag, descriptionFlag] = getFlags()
    expect(nameFlag).toHaveTextContent("A name is required.")
    expect(descriptionFlag).toHaveTextContent("A description is required.")
    expect(screen.getByRole("textbox", { name: "Name" })).toHaveAttribute("aria-describedby", nameFlag.id)
    expect(screen.getByRole("textbox", { name: "Description" }))
      .toHaveAttribute("aria-describedby", descriptionFlag.id)
    expect(screen.getByRole("textbox", { name: "Name" })).toHaveAttribute("aria-invalid", "true")
    expect(screen.getByRole("textbox", { name: "Description" })).toHaveAttribute("aria-invalid", "true")
  })

  it("reports typed text as unsaved until it is created or the form closes, and guards the page meanwhile",
    async () => {
      const onDirtyChange = jest.fn()
      const addListener = jest.spyOn(window, "addEventListener")
      const { unmount } = render(<CreateConfigForm onCreate={() => Promise.resolve()} onCancel={jest.fn()}
        onDirtyChange={onDirtyChange} />)
      expect(onDirtyChange).toHaveBeenLastCalledWith(false)
      await userEvent.type(screen.getByRole("textbox", { name: "Name" }), "P")
      expect(onDirtyChange).toHaveBeenLastCalledWith(true)
      expect(addListener).toHaveBeenCalledWith("beforeunload", expect.any(Function))
      await userEvent.type(screen.getByRole("textbox", { name: "Description" }), "D")
      await userEvent.click(screen.getByRole("button", { name: "Create" }))
      expect(onDirtyChange).toHaveBeenLastCalledWith(false)
      onDirtyChange.mockClear()
      unmount()
      expect(onDirtyChange).toHaveBeenCalledWith(false)
      addListener.mockRestore()
    })

  it("sends the trimmed name and description", async () => {
    const onCreate = jest.fn(() => Promise.resolve())
    render(<CreateConfigForm onCreate={onCreate} onCancel={jest.fn()} />)
    await userEvent.type(screen.getByRole("textbox", { name: "Name" }), "  Partner ")
    await userEvent.type(screen.getByRole("textbox", { name: "Description" }), " A partner  ")
    await userEvent.click(screen.getByRole("button", { name: "Create" }))
    expect(onCreate).toHaveBeenCalledWith("Partner", "A partner")
    expect(screen.queryByRole("alert")).toBeNull()
  })

  it("reports nothing unsaved while a create runs, and the text again if it fails", async () => {
    let fail: (error: Error) => void = () => undefined
    const onDirtyChange = jest.fn()
    render(<CreateConfigForm onCreate={() => new Promise<void>((_, reject) => { fail = reject })}
      onCancel={jest.fn()} onDirtyChange={onDirtyChange} />)
    await userEvent.type(screen.getByRole("textbox", { name: "Name" }), "Partner")
    await userEvent.type(screen.getByRole("textbox", { name: "Description" }), "A partner")
    expect(onDirtyChange).toHaveBeenLastCalledWith(true)
    await userEvent.click(screen.getByRole("button", { name: "Create" }))
    expect(onDirtyChange).toHaveBeenLastCalledWith(false)
    await act(async () => fail(new Error("The portal answered 500.")))
    expect(onDirtyChange).toHaveBeenLastCalledWith(true)
  })

  it("disables Create while the config is being created", async () => {
    let finish: () => void = () => undefined
    render(<CreateConfigForm onCreate={() => new Promise<void>(resolve => { finish = resolve })}
      onCancel={jest.fn()} />)
    await userEvent.type(screen.getByRole("textbox", { name: "Name" }), "Partner")
    await userEvent.type(screen.getByRole("textbox", { name: "Description" }), "A partner")
    await userEvent.click(screen.getByRole("button", { name: "Create" }))
    expect(screen.getByRole("button", { name: "Create" })).toBeDisabled()
    await act(async () => finish())
    expect(screen.getByRole("button", { name: "Create" })).toBeEnabled()
  })

  it("shows an alert when creating fails", async () => {
    render(<CreateConfigForm onCreate={() => Promise.reject(new Error("The portal answered 500."))}
      onCancel={jest.fn()} />)
    await userEvent.type(screen.getByRole("textbox", { name: "Name" }), "Partner")
    await userEvent.type(screen.getByRole("textbox", { name: "Description" }), "A partner")
    await userEvent.click(screen.getByRole("button", { name: "Create" }))
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Creating the config failed: The portal answered 500. Reload the page before trying again, in case it " +
      "was created.")
    expect(screen.getByRole("button", { name: "Create" })).toBeEnabled()
  })

  it("cancels", async () => {
    const onCancel = jest.fn()
    render(<CreateConfigForm onCreate={jest.fn()} onCancel={onCancel} />)
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }))
    expect(onCancel).toHaveBeenCalled()
  })
})
