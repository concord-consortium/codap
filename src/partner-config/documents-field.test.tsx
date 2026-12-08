import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { useState } from "react"
import { PartnerConfigId } from "../models/partner-settings/partner-environment"
import { SettingField } from "./setting-field"
import { kDocumentLinkNote } from "./share-links"
import { getFlag, getFlags, queryFlag } from "../test/partner-config-flags"

const kId = "QrXXPTPCttyaWzII6app" as PartnerConfigId
const kDocUrl = "https://example.org/mammals.json"
const kPrefix = "partner-config-setting-partner-documents"
const kThree = [{ name: "A", url: kDocUrl }, { name: "B", url: kDocUrl }, { name: "C", url: kDocUrl }]

let latest: unknown

function Harness({ initial, revealCount }: { initial?: unknown, revealCount?: number }) {
  const [value, setValue] = useState(initial)
  return <>
    <SettingField name="partnerDocuments" value={value} environment="staging" configId={kId}
      revealCount={revealCount} onUpload={() => Promise.resolve()}
      onChange={next => { latest = next; setValue(next) }} />
    <button type="button">elsewhere</button>
         </>
}

const byTestId = (suffix: string) => screen.getByTestId(`${kPrefix}-${suffix}`)

beforeEach(() => { latest = undefined })

describe("DocumentsField", () => {
  it("builds documents, folders and folders in folders", async () => {
    render(<Harness />)
    await userEvent.click(byTestId("add-document"))
    await userEvent.type(byTestId("document-0-name"), "Mammals")
    await userEvent.type(byTestId("document-0-url"), kDocUrl)
    await userEvent.type(byTestId("document-0-description"), "Big ones")
    await userEvent.click(byTestId("add-folder"))
    await userEvent.type(byTestId("document-1-name"), "Unit 1")
    await userEvent.click(byTestId("document-1-add-document"))
    await userEvent.type(byTestId("document-1-0-name"), "Birds")
    await userEvent.type(byTestId("document-1-0-url"), kDocUrl)
    await userEvent.click(byTestId("document-1-add-folder"))
    await userEvent.type(byTestId("document-1-1-name"), "Part A")
    await userEvent.click(byTestId("document-1-1-add-document"))
    await userEvent.type(byTestId("document-1-1-0-name"), "Fish")
    await userEvent.type(byTestId("document-1-1-0-url"), kDocUrl)
    expect(latest).toEqual([
      { name: "Mammals", url: kDocUrl, description: "Big ones" },
      { name: "Unit 1", type: "folder", children: [
        { name: "Birds", url: kDocUrl },
        { name: "Part A", type: "folder", children: [{ name: "Fish", url: kDocUrl }] }
      ] }
    ])
  })

  it("adds to a folder written without a list of children", async () => {
    render(<Harness initial={[{ name: "Unit", type: "folder" }]} />)
    await userEvent.click(byTestId("document-0-add-document"))
    expect(latest).toEqual([{ name: "Unit", type: "folder", children: [{ name: "", url: "" }] }])
  })

  it("moves and removes items", async () => {
    render(<Harness initial={kThree} />)
    await userEvent.click(byTestId("document-0-down"))
    expect(latest).toEqual([{ name: "B", url: kDocUrl }, { name: "A", url: kDocUrl }, { name: "C", url: kDocUrl }])
    await userEvent.click(byTestId("document-2-up"))
    expect(latest).toEqual([{ name: "B", url: kDocUrl }, { name: "C", url: kDocUrl }, { name: "A", url: kDocUrl }])
    await userEvent.click(byTestId("document-1-remove"))
    expect(latest).toEqual([{ name: "B", url: kDocUrl }, { name: "A", url: kDocUrl }])
    expect(byTestId("document-0-up")).toBeDisabled()
    expect(byTestId("document-1-down")).toBeDisabled()
  })

  it("puts focus on the same button in the moved item's new row, or its other move button at the end", () => {
    jest.useFakeTimers()
    try {
      const press = (testId: string) => {
        const button = byTestId(testId)
        button.focus()
        fireEvent.click(button)
        // a browser can drop focus from a node React moves, which jsdom doesn't
        act(() => { button.blur(); jest.runAllTimers() })
      }
      render(<Harness initial={kThree} />)
      press("document-0-down")
      expect(byTestId("document-1-down")).toHaveFocus()
      press("document-1-down")
      expect(byTestId("document-2-up")).toHaveFocus()
      press("document-2-up")
      expect(byTestId("document-1-up")).toHaveFocus()
      press("document-1-up")
      expect(byTestId("document-0-down")).toHaveFocus()
    }
    finally {
      jest.useRealTimers()
    }
  })

  it("keeps a row with its item as it moves and as it is edited", async () => {
    render(<Harness initial={kThree} />)
    const rowA = byTestId("document-0")
    await userEvent.type(byTestId("document-0-name"), "!")
    expect(byTestId("document-0")).toBe(rowA)
    await userEvent.click(byTestId("document-0-down"))
    expect(byTestId("document-1")).toBe(rowA)
  })

  it("puts focus on the next row's Remove button when that row's item isn't a document or folder", () => {
    jest.useFakeTimers()
    try {
      render(<Harness initial={[{ name: "A", url: kDocUrl }, "not an item"]} />)
      const remove = byTestId("document-0-remove")
      remove.focus()
      fireEvent.click(remove)
      act(() => { jest.runAllTimers() })
      expect(byTestId("document-0-remove")).toHaveFocus()
    }
    finally {
      jest.useRealTimers()
    }
  })

  it("asks before removing a folder with something in it, and not an empty one", async () => {
    const confirm = jest.spyOn(window, "confirm").mockReturnValue(false)
    try {
      const full = { name: "Unit", type: "folder", children: [{ name: "D", url: kDocUrl }] }
      render(<Harness initial={[full, { name: "Empty", type: "folder", children: [] }]} />)
      await userEvent.click(byTestId("document-0-remove"))
      expect(confirm).toHaveBeenCalledWith("Remove Unit and everything in it?")
      expect(byTestId("document-0-name")).toHaveValue("Unit")
      confirm.mockClear()
      await userEvent.click(byTestId("document-1-remove"))
      expect(confirm).not.toHaveBeenCalled()
      expect(latest).toEqual([full])
      confirm.mockReturnValue(true)
      await userEvent.click(byTestId("document-0-remove"))
      expect(latest).toEqual([])
    }
    finally {
      confirm.mockRestore()
    }
  })

  it("puts focus on the next row's Remove button, the previous row's, or the list's add button",
    async () => {
      jest.useFakeTimers()
      try {
        const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime })
        const folder = { name: "Unit", type: "folder", children: [{ name: "D", url: kDocUrl }] }
        render(<Harness initial={[...kThree, folder]} />)
        await user.click(byTestId("document-3-0-remove"))
        act(() => { jest.runAllTimers() })
        expect(byTestId("document-3-add-document")).toHaveFocus()
        await user.click(byTestId("document-0-remove"))
        act(() => { jest.runAllTimers() })
        expect(byTestId("document-0-remove")).toHaveFocus()
        await user.click(byTestId("document-2-remove"))
        act(() => { jest.runAllTimers() })
        expect(byTestId("document-1-remove")).toHaveFocus()
        await user.click(byTestId("document-1-remove"))
        act(() => { jest.runAllTimers() })
        await user.click(byTestId("document-0-remove"))
        act(() => { jest.runAllTimers() })
        expect(byTestId("add-document")).toHaveFocus()
      }
      finally {
        jest.useRealTimers()
      }
    })

  it("leaves out a description that is cleared", async () => {
    render(<Harness initial={[{ name: "A", url: kDocUrl, description: "x" }]} />)
    await userEvent.clear(byTestId("document-0-description"))
    expect((latest as Record<string, unknown>[])[0]).not.toHaveProperty("description", "")
    expect((latest as Record<string, unknown>[])[0].description).toBeUndefined()
  })

  it("holds a new item's message until focus leaves its row", async () => {
    render(<Harness />)
    await userEvent.click(byTestId("add-document"))
    await userEvent.click(byTestId("document-0-name"))
    expect(queryFlag()).toBeNull()
    await userEvent.type(byTestId("document-0-url"), "h")
    expect(queryFlag()).toBeNull()
    await userEvent.click(byTestId("document-0-description"))
    expect(queryFlag()).toBeNull()
    await userEvent.click(screen.getByRole("button", { name: "elsewhere" }))
    expect(getFlag()).toHaveTextContent("A name is required.")
  })

  it("holds a new folder's message while the author adds to it", async () => {
    render(<Harness />)
    await userEvent.click(byTestId("add-folder"))
    await userEvent.click(byTestId("document-0-add-document"))
    await userEvent.click(byTestId("document-0-add-folder"))
    expect(queryFlag()).toBeNull()
    await userEvent.click(byTestId("document-0-name"))
    await userEvent.click(screen.getByRole("button", { name: "elsewhere" }))
    expect(getFlags(byTestId("document-0"))[0]).toHaveTextContent("A name is required.")
  })

  it("shows a new item's message once a save attempt reveals every message, and holds later ones again", async () => {
    const { rerender } = render(<Harness revealCount={0} />)
    await userEvent.click(byTestId("add-document"))
    expect(queryFlag()).toBeNull()
    rerender(<Harness revealCount={1} />)
    expect(getFlag()).toHaveTextContent("A name is required.")
    await userEvent.click(byTestId("add-document"))
    expect(getFlags()).toHaveLength(1)
    expect(queryFlag(byTestId("document-1"))).toBeNull()
  })

  it("ties each message to its inputs, with ids that include the setting's name", () => {
    render(<Harness initial={[{ name: "Mammals", url: "http://example.org/a.json", description: "<b>" }]} />)
    const [linkFlag, descriptionFlag] = getFlags()
    expect(linkFlag).toHaveTextContent("Links must be absolute and start with https://.")
    expect(descriptionFlag).toHaveTextContent("Description: CODAP drops text containing < or >.")
    expect(linkFlag.id).toContain("partnerDocuments")
    expect(descriptionFlag.id).toContain("partnerDocuments")
    expect(byTestId("document-0-url").getAttribute("aria-describedby")?.split(" ")).toContain(linkFlag.id)
    expect(byTestId("document-0-name")).toHaveAttribute("aria-describedby", linkFlag.id)
    expect(byTestId("document-0-description")).toHaveAttribute("aria-describedby", descriptionFlag.id)
    expect(byTestId("document-0-url")).toHaveAttribute("aria-invalid", "true")
    expect(byTestId("document-0-name")).toHaveAttribute("aria-invalid", "false")
    expect(byTestId("document-0-description")).toHaveAttribute("aria-invalid", "true")
    expect(screen.getByRole("group").getAttribute("aria-labelledby")).toContain("partnerDocuments")
  })

  it("replaces a pasted share link with its document's file address", async () => {
    const fileUrl = "https://cfm-shared.concord.org/abc/file.json"
    render(<Harness initial={[{ name: "Plate Tectonics", url: "" }]} />)
    await userEvent.click(byTestId("document-0-url"))
    await userEvent.paste(`https://codap.concord.org/app/?v=3#shared=${encodeURIComponent(fileUrl)}`)
    expect(latest).toEqual([{ name: "Plate Tectonics", url: fileUrl }])
    expect(byTestId("document-0-url")).toHaveValue(fileUrl)
    expect(queryFlag()).toBeNull()
  })

  it("replaces a share link pasted over a loaded share link that differs by one character", async () => {
    render(<Harness initial={[{ name: "Plate Tectonics", url: "https://codap.concord.org/app/?v=3#shared=1234" }]} />)
    await userEvent.tripleClick(byTestId("document-0-url"))
    await userEvent.paste("https://codap.concord.org/app/?v=3#shared=1235")
    expect(byTestId("document-0-url")).toHaveValue("https://models-resources.concord.org/legacy-document-store/1235")
  })

  it("leaves a share link typed a character at a time as typed, and flags it", async () => {
    const fileUrl = "https://cfm-shared.concord.org/a/file.json"
    const share = `https://codap.concord.org/app/?v=3#shared=${encodeURIComponent(fileUrl)}`
    render(<Harness initial={[{ name: "Plate Tectonics", url: "" }]} />)
    await userEvent.type(byTestId("document-0-url"), share)
    expect(byTestId("document-0-url")).toHaveValue(share)
    expect(getFlag()).toHaveTextContent("This is a CODAP share link")
    expect(byTestId("document-0-url")).toHaveAttribute("aria-invalid", "true")
    expect(screen.getByRole("status")).toBeEmptyDOMElement()
  })

  it("announces a share link it replaces, naming the document", async () => {
    const fileUrl = "https://cfm-shared.concord.org/abc/file.json"
    render(<Harness initial={[{ name: "Plate Tectonics", url: "" }]} />)
    expect(screen.getByRole("status")).toBeEmptyDOMElement()
    await userEvent.click(byTestId("document-0-url"))
    await userEvent.paste(`https://codap.concord.org/app/?v=3#shared=${encodeURIComponent(fileUrl)}`)
    await waitFor(() => expect(screen.getByRole("status"))
      .toHaveTextContent(`Replaced the share link of document 1 with its file address: ${fileUrl}`))
  })

  it("announces a share link pasted over itself that it replaces", async () => {
    render(<Harness initial={[{ name: "Plate Tectonics", url: "https://codap.concord.org/app/?v=3#shared=1234" }]} />)
    await userEvent.tripleClick(byTestId("document-0-url"))
    await userEvent.paste("https://codap.concord.org/app/?v=3#shared=1234")
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Replaced the share link of document 1 " +
      "with its file address: https://models-resources.concord.org/legacy-document-store/1234"))
  })

  it("announces each replacement, even one that repeats the last, and clears the status on the next edit",
  async () => {
    const share = "https://codap.concord.org/app/?v=3#shared=1234"
    const message = "Replaced the share link of document 1 with its file address: " +
      "https://models-resources.concord.org/legacy-document-store/1234"
    const statusTexts: string[] = []
    render(<Harness initial={[{ name: "A", url: "" }, { name: "B", url: "" }]} />)
    const status = screen.getByRole("status")
    const observer = new MutationObserver(() => statusTexts.push(status.textContent ?? ""))
    observer.observe(status, { childList: true, characterData: true, subtree: true })
    await userEvent.click(byTestId("document-0-url"))
    await userEvent.paste(share)
    await waitFor(() => expect(status).toHaveTextContent(message))
    // the same replacement again, in the same row
    await userEvent.tripleClick(byTestId("document-0-url"))
    await userEvent.paste(share)
    await waitFor(() => expect(statusTexts.filter(text => text === message)).toHaveLength(2))
    await userEvent.click(byTestId("document-1-url"))
    await userEvent.paste(share)
    await waitFor(() => expect(status).toHaveTextContent(message.replace("document 1", "document 2")))
    await userEvent.type(byTestId("document-1-name"), "x")
    expect(status).toBeEmptyDOMElement()
    observer.disconnect()
  })

  it("describes each link input, in folders too, with the note saying what a document link is", () => {
    render(<Harness initial={[{ name: "A", url: kDocUrl }, { name: "Unit", type: "folder", children: [
      { name: "B", url: "http://x.org/b.json" }
    ] }]} />)
    expect(byTestId("document-0-url")).toHaveAccessibleDescription(kDocumentLinkNote)
    expect(byTestId("document-1-0-url").getAttribute("aria-describedby")?.split(" ")).toHaveLength(2)
    expect(byTestId("document-1-0-url")).toHaveAccessibleDescription(
      `Links must be absolute and start with https://. ${kDocumentLinkNote}`)
  })

  it("replaces a loaded share link pasted over itself, which changes nothing the input reports", async () => {
    const share = "https://codap.concord.org/app/?v=3#shared=1234"
    render(<Harness initial={[{ name: "Plate Tectonics", url: share }]} />)
    await userEvent.tripleClick(byTestId("document-0-url"))
    await userEvent.paste(share)
    expect(byTestId("document-0-url")).toHaveValue("https://models-resources.concord.org/legacy-document-store/1234")
    expect(queryFlag()).toBeNull()
  })

  it("leaves a link pasted over itself alone when it isn't a share link", async () => {
    render(<Harness initial={[{ name: "Mammals", url: kDocUrl }]} />)
    await userEvent.tripleClick(byTestId("document-0-url"))
    await userEvent.paste(kDocUrl)
    expect(byTestId("document-0-url")).toHaveValue(kDocUrl)
    expect(latest).toBeUndefined()
  })

  it("flags a loaded share link at its link without changing it", () => {
    const share = "https://codap.concord.org/app/?v=3#shared=1234"
    render(<Harness initial={[{ name: "Plate Tectonics", url: share }]} />)
    expect(getFlag()).toHaveTextContent("This is a CODAP share link, which opens CODAP, not a document. Use the " +
      "document's file address: https://models-resources.concord.org/legacy-document-store/1234")
    expect(byTestId("document-0-url")).toHaveAttribute("aria-invalid", "true")
    expect(byTestId("document-0-url")).toHaveValue(share)
    expect(latest).toBeUndefined()
  })

  it("describes the list with a note saying what a document link is", () => {
    render(<Harness />)
    expect(screen.getByRole("group")).toHaveAccessibleDescription(kDocumentLinkNote)
  })

  it("marks only the name invalid for a name problem, even when the link is also wrong", () => {
    render(<Harness initial={[{ name: "A", url: kDocUrl }, { name: "A", url: kDocUrl }, { name: "", url: "http://x" }]} />)
    expect(byTestId("document-1-name")).toHaveAttribute("aria-invalid", "true")
    expect(byTestId("document-1-url")).toHaveAttribute("aria-invalid", "false")
    expect(byTestId("document-2-name")).toHaveAttribute("aria-invalid", "true")
    expect(byTestId("document-2-url")).toHaveAttribute("aria-invalid", "false")
  })

  it("marks a document's inputs valid when nothing in it is flagged", () => {
    render(<Harness initial={[{ name: "Mammals", url: kDocUrl, description: "Big ones" }]} />)
    for (const input of ["url", "name", "description"]) {
      expect(byTestId(`document-0-${input}`)).toHaveAttribute("aria-invalid", "false")
    }
  })

  it("offers only Remove for an item that isn't a document or folder", async () => {
    render(<Harness initial={["not an item", { name: "Mammals", url: kDocUrl }]} />)
    const row = byTestId("document-0")
    expect(getFlag(row)).toHaveTextContent("Not a document or folder; CODAP drops it.")
    expect(within(row).queryByRole("textbox")).toBeNull()
    await userEvent.click(byTestId("document-0-remove"))
    expect(latest).toEqual([{ name: "Mammals", url: kDocUrl }])
  })

  it("shows the column headings only when the list has items", async () => {
    render(<Harness />)
    expect(screen.queryByText("Link")).toBeNull()
    await userEvent.click(byTestId("add-document"))
    expect(screen.getByText("Link")).toBeInTheDocument()
  })

  it("starts every test id with the setting's name", async () => {
    render(<Harness initial={[{ name: "Unit", type: "folder", children: [] }]} />)
    await userEvent.click(byTestId("document-0-add-document"))
    const ids = screen.getAllByTestId(/./).map(el => el.getAttribute("data-testid"))
    expect(ids.length).toBeGreaterThan(5)
    ids.forEach(id => {
      expect(id).toMatch(/^partner-config-(setting|field)-partner-documents(-|$)/)
      expect(id).toMatch(/^[a-z][a-z0-9-]*$/)
    })
  })
})
