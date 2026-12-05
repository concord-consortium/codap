import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { PartnerConfigId } from "../models/partner-settings/partner-environment"
import { readFileSync } from "fs"
import { join } from "path"
import { ConfigEditor, kToolbarHeightProperty } from "./config-editor"
import { kHeaderHeightProperty } from "./partner-config-app"
import {
  ConfigFilesDeletedError, LoadedConfig, PartnerConfigResource, PartnerConfigService
} from "./partner-config-service"
import { getFlag, getFlags } from "../test/partner-config-flags"

// a second image setting only this test knows, to check that image handling isn't the logo's alone
jest.mock("../models/partner-settings/partner-settings-registry", () =>
  require("../test/mock-partner-settings-registry").mockRegistryWith({
    partnerBanner: { description: "Partner banner", type: "image", group: "branding" }
  }))

const kId = "QrXXPTPCttyaWzII6app" as PartnerConfigId
const kResource = {
  id: kId, name: "Partner", description: "A partner", bucket: "token-service-files", region: "us-east-1"
} as unknown as PartnerConfigResource
const kStaging = {
  href: "https://codap.concord.org/app/partner-config-staging/", hostname: "codap.concord.org",
  pathname: "/app/partner-config-staging/"
}
const kProduction = {
  href: "https://codap.concord.org/app/partner-config/", hostname: "codap.concord.org",
  pathname: "/app/partner-config/"
}
const kMarkup = "<img src=x onerror=alert(1)>Partner"

function makeService(loaded: LoadedConfig = { status: "ok", settings: {} }) {
  let uploads = 0
  return {
    load: jest.fn(() => Promise.resolve(loaded)),
    rename: jest.fn(() => Promise.resolve()),
    saveSettings: jest.fn(() => Promise.resolve()),
    uploadLogo: jest.fn(() => Promise.resolve(`upload${++uploads}.png`)),
    deleteFile: jest.fn<Promise<void>, [PartnerConfigResource, string]>(() => Promise.resolve()),
    duplicate: jest.fn(() => Promise.resolve({ copy: { ...kResource, name: "Copy of Partner" }, logoFailed: false })),
    remove: jest.fn(() => Promise.resolve())
  }
}

type Service = ReturnType<typeof makeService>

function renderEditor(service: Service, resource = kResource, location = kStaging, pendingWork?: Promise<unknown>) {
  const props = {
    onDirtyChange: jest.fn(), onRenamed: jest.fn(), onDuplicated: jest.fn(), onDeleted: jest.fn(),
    registerDiscard: jest.fn(), onWork: jest.fn(), onClosedFailure: jest.fn()
  }
  const editor = (shown: PartnerConfigResource) =>
    <ConfigEditor service={service as unknown as PartnerConfigService} environment="staging"
      location={location} resource={shown} pendingWork={pendingWork} {...props} />
  const view = render(editor(resource))
  return { ...view, props, rerenderWith: (shown: PartnerConfigResource) => view.rerender(editor(shown)) }
}

async function renderLoaded(service: Service, resource = kResource, location = kStaging) {
  const view = renderEditor(service, resource, location)
  await screen.findByTestId("partner-config-id")
  return view
}

const save = () => userEvent.click(screen.getByTestId("partner-config-save"))
const field = (testId: string) => screen.getByTestId(`partner-config-setting-${testId}`)
const pngFile = (name = "logo.png") => new File(["x"], name, { type: "image/png" })

async function chooseImage(setting: string, file = pngFile()) {
  await userEvent.upload(field(`${setting}-file`), file)
}

let confirm: jest.SpyInstance

beforeEach(() => {
  confirm = jest.spyOn(window, "confirm").mockReturnValue(true)
})

afterEach(() => {
  confirm.mockRestore()
})

describe("ConfigEditor", () => {
  it("loads the picked config and shows its id, name and description", async () => {
    const service = makeService()
    await renderLoaded(service)
    expect(service.load).toHaveBeenCalledWith(kId)
    expect(screen.getByTestId("partner-config-id")).toHaveTextContent(kId)
    expect(screen.getByTestId("partner-config-name")).toHaveValue("Partner")
    expect(screen.getByTestId("partner-config-description")).toHaveValue("A partner")
  })

  it("loads after a save still running from an earlier visit, with the name and description it gave", async () => {
    const service = makeService()
    let finish: () => void = () => undefined
    const { rerenderWith } = renderEditor(service, kResource, kStaging, new Promise<void>(r => { finish = r }))
    expect(service.load).not.toHaveBeenCalled()
    rerenderWith({ ...kResource, name: "Renamed", description: "Renamed partner" })
    await act(async () => finish())
    expect(await screen.findByTestId("partner-config-name")).toHaveValue("Renamed")
    expect(screen.getByTestId("partner-config-description")).toHaveValue("Renamed partner")
    expect(screen.getByTestId("partner-config-save")).toBeDisabled()
  })

  it("shows the settings in their sections, in page order, with the documents list after its label", async () => {
    await renderLoaded(makeService())
    expect(screen.getAllByRole("heading", { level: 3 }).map(heading => heading.textContent))
      .toEqual(["Branding", "Documents", "File storage", "Hidden features"])
    const documents = screen.getByTestId("partner-config-group-documents")
    const fields = within(documents).getAllByTestId(/^partner-config-field-/).map(el => el.dataset.testid)
    expect(fields).toEqual(["partner-config-field-partner-documents-label", "partner-config-field-partner-documents"])
  })

  it("shows a markup name literally", async () => {
    await renderLoaded(makeService(), { ...kResource, name: kMarkup })
    expect(screen.getByTestId("partner-config-name")).toHaveValue(kMarkup)
    expect(screen.getByRole("region", { name: `Editing ${kMarkup}` })).toBeInTheDocument()
  })

  it("enables Save only when there are changes", async () => {
    await renderLoaded(makeService())
    expect(screen.getByTestId("partner-config-save")).toBeDisabled()
    await userEvent.click(field("hide-plugins"))
    expect(screen.getByTestId("partner-config-save")).toBeEnabled()
  })

  it("refuses to save a flagged value, revealing every held message", async () => {
    const service = makeService()
    await renderLoaded(service)
    await userEvent.click(field("partner-documents-add-document"))
    expect(screen.queryByText("A name is required.")).toBeNull()
    await save()
    expect(screen.getByText("Fix the flagged fields to save.")).toBeInTheDocument()
    expect(screen.getByText("A name is required.")).toBeInTheDocument()
    expect(service.saveSettings).not.toHaveBeenCalled()
  })

  it("shows the storage rule in File storage, and saves once a demo label is set", async () => {
    const service = makeService()
    await renderLoaded(service)
    await userEvent.click(field("hide-google-drive"))
    await userEvent.click(field("hide-local-file"))
    const storage = screen.getByTestId("partner-config-group-storage")
    const error = getFlag(storage)
    expect(error).toHaveTextContent("Hiding both Google Drive and local files")
    for (const setting of ["hide-google-drive", "hide-local-file", "partner-storage-demo-label"]) {
      expect(field(setting).getAttribute("aria-describedby")?.split(" ")).toContain(error.id)
    }
    await save()
    expect(service.saveSettings).not.toHaveBeenCalled()
    await userEvent.type(field("partner-storage-demo-label"), "Demo")
    await save()
    expect(service.saveSettings).toHaveBeenCalledWith(kResource,
      { hideGoogleDrive: true, hideLocalFile: true, partnerStorageDemoLabel: "Demo" })
  })

  it("shows the documents warnings in Documents without blocking a save", async () => {
    const service = makeService()
    await renderLoaded(service)
    await userEvent.type(field("partner-documents-label"), "Partner")
    expect(within(screen.getByTestId("partner-config-group-documents"))
      .getByText("A documents label without documents is ignored: CODAP keeps Example Documents unchanged."))
      .toBeInTheDocument()
    await save()
    expect(service.saveSettings).toHaveBeenCalledWith(kResource, { partnerDocumentsLabel: "Partner" })
  })

  it("saves exactly the set settings, keeping unknown ones, and renames only when the name changed", async () => {
    const service = makeService({ status: "ok", settings: { futureSetting: { a: 1 }, partnerName: "Partner" } })
    const { props } = await renderLoaded(service)
    await userEvent.click(field("hide-plugins"))
    await userEvent.clear(field("partner-name"))
    await save()
    expect(service.rename).not.toHaveBeenCalled()
    expect(service.saveSettings).toHaveBeenLastCalledWith(kResource, { futureSetting: { a: 1 }, hidePlugins: true })
    expect(await screen.findByText("Saved.")).toBeInTheDocument()

    await userEvent.type(screen.getByTestId("partner-config-name"), " 2 ")
    await save()
    expect(service.rename).toHaveBeenCalledWith(kResource, "Partner 2", "A partner")
    expect(props.onRenamed).toHaveBeenCalledWith({ ...kResource, name: "Partner 2" })

    await userEvent.type(screen.getByTestId("partner-config-description"), " more")
    await save()
    expect(service.rename).toHaveBeenLastCalledWith(kResource, "Partner 2", "A partner more")
    expect(props.onRenamed).toHaveBeenLastCalledWith({ ...kResource, name: "Partner 2", description: "A partner more" })
  })

  it("replaces a logo by uploading, then saving, then deleting the old file", async () => {
    const order: string[] = []
    const service = makeService({ status: "ok", settings: { partnerLogo: { file: "old.png", alt: "Partner" } } })
    service.uploadLogo.mockImplementation(() => { order.push("upload"); return Promise.resolve("new.png") })
    service.saveSettings.mockImplementation(() => { order.push("save"); return Promise.resolve() })
    service.deleteFile.mockImplementation((_r: unknown, file: string) => {
      order.push(`delete ${file}`)
      return Promise.resolve()
    })
    await renderLoaded(service)
    await chooseImage("partner-logo")
    await waitFor(() => expect(field("partner-logo-preview"))
      .toHaveAttribute("src", expect.stringContaining("new.png")))
    await save()
    await screen.findByText("Saved.")
    expect(order).toEqual(["upload", "save", "delete old.png"])
    expect(service.saveSettings).toHaveBeenCalledWith(kResource, { partnerLogo: { file: "new.png", alt: "Partner" } })
  })

  it("keeps the old file and the new upload when the save fails", async () => {
    const service = makeService({ status: "ok", settings: { partnerLogo: { file: "old.png", alt: "Partner" } } })
    service.saveSettings.mockRejectedValueOnce(new Error("The portal answered 500."))
    await renderLoaded(service)
    await chooseImage("partner-logo")
    await waitFor(() => expect(field("partner-logo-preview"))
      .toHaveAttribute("src", expect.stringContaining("upload1.png")))
    await save()
    expect(await screen.findByText("Saving failed: The portal answered 500. Your changes are still here."))
      .toBeInTheDocument()
    expect(service.deleteFile).not.toHaveBeenCalled()
    expect(field("partner-logo-preview")).toHaveAttribute("src", expect.stringContaining("upload1.png"))
    await save()
    expect(service.saveSettings).toHaveBeenLastCalledWith(kResource,
      { partnerLogo: { file: "upload1.png", alt: "Partner" } })
    expect(service.deleteFile).toHaveBeenCalledWith(kResource, "old.png")
  })

  it("deletes an upload removed before saving, along with the saved logo", async () => {
    const service = makeService({ status: "ok", settings: { partnerLogo: { file: "old.png", alt: "Partner" } } })
    await renderLoaded(service)
    await chooseImage("partner-logo")
    await waitFor(() => expect(field("partner-logo-preview"))
      .toHaveAttribute("src", expect.stringContaining("upload1.png")))
    await userEvent.click(field("partner-logo-remove"))
    await save()
    await screen.findByText("Saved.")
    expect(service.saveSettings).toHaveBeenCalledWith(kResource, {})
    expect(service.deleteFile.mock.calls.map(([, file]) => file).sort()).toEqual(["old.png", "upload1.png"])
  })

  it("deletes an upload still on its way when the logo is removed, and keeps it removed", async () => {
    const service = makeService({ status: "ok", settings: { partnerLogo: { file: "old.png", alt: "Partner" } } })
    let finish: (name: string) => void = () => undefined
    service.uploadLogo.mockImplementation(() => new Promise(resolve => { finish = resolve }))
    await renderLoaded(service)
    await chooseImage("partner-logo")
    await userEvent.click(field("partner-logo-remove"))
    await act(async () => finish("late.png"))
    expect(service.deleteFile).toHaveBeenCalledWith(kResource, "late.png")
    expect(screen.queryByTestId("partner-config-setting-partner-logo-preview")).toBeNull()
  })

  it("never deletes a loaded logo whose file name CODAP refuses when it is removed", async () => {
    const service = makeService({ status: "ok", settings: { partnerLogo: { file: "config.json", alt: "Partner" } } })
    await renderLoaded(service)
    await userEvent.click(field("partner-logo-remove"))
    await save()
    await screen.findByText("Saved.")
    expect(service.saveSettings).toHaveBeenCalledWith(kResource, {})
    expect(service.deleteFile).not.toHaveBeenCalled()
  })

  it("never deletes a loaded logo whose file name CODAP refuses when it is replaced", async () => {
    const service = makeService({ status: "ok", settings: { partnerLogo: { file: "config.json", alt: "Partner" } } })
    await renderLoaded(service)
    await chooseImage("partner-logo")
    await waitFor(() => expect(field("partner-logo-preview"))
      .toHaveAttribute("src", expect.stringContaining("upload1.png")))
    await save()
    await screen.findByText("Saved.")
    expect(service.saveSettings)
      .toHaveBeenCalledWith(kResource, { partnerLogo: { file: "upload1.png", alt: "Partner" } })
    expect(service.deleteFile).not.toHaveBeenCalled()
  })

  it("handles a second image setting on its own", async () => {
    const service = makeService({ status: "ok", settings: {
      partnerLogo: { file: "logo.png", alt: "Logo" }, partnerBanner: { file: "banner.png", alt: "Banner" }
    } })
    await renderLoaded(service)
    await chooseImage("partner-banner")
    await waitFor(() => expect(field("partner-banner-preview"))
      .toHaveAttribute("src", expect.stringContaining("upload1.png")))
    expect(service.uploadLogo).toHaveBeenCalledTimes(1)
    expect(field("partner-logo-preview")).toHaveAttribute("src", expect.stringContaining("logo.png"))
    await chooseImage("partner-banner")
    await waitFor(() => expect(field("partner-banner-preview"))
      .toHaveAttribute("src", expect.stringContaining("upload2.png")))
    expect(service.deleteFile).toHaveBeenCalledWith(kResource, "upload1.png")
    await save()
    await screen.findByText("Saved.")
    expect(service.saveSettings).toHaveBeenCalledWith(kResource, {
      partnerLogo: { file: "logo.png", alt: "Logo" }, partnerBanner: { file: "upload2.png", alt: "Banner" }
    })
    expect(service.deleteFile.mock.calls.map(([, file]) => file)).toEqual(["upload1.png", "banner.png"])
  })

  it("counts as unsaved only what a save would write, so a change undone by hand isn't one", async () => {
    const { props } = await renderLoaded(makeService())
    await userEvent.click(field("hide-plugins"))
    expect(screen.getByTestId("partner-config-unsaved")).toHaveTextContent("Unsaved changes")
    expect(props.onDirtyChange).toHaveBeenLastCalledWith(true)
    await userEvent.click(field("hide-plugins"))
    expect(screen.queryByTestId("partner-config-unsaved")).toBeNull()
    expect(props.onDirtyChange).toHaveBeenLastCalledWith(false)
    await userEvent.type(field("partner-name"), "x")
    expect(screen.getByTestId("partner-config-unsaved")).toBeInTheDocument()
    await userEvent.clear(field("partner-name"))
    expect(screen.queryByTestId("partner-config-unsaved")).toBeNull()
  })

  it("doesn't count a logo whose keys were written in another order as a change", async () => {
    await renderLoaded(makeService({ status: "ok", settings: { partnerLogo: { alt: "Logo", file: "logo.png" } } }))
    await userEvent.type(field("partner-logo-alt"), "x")
    expect(screen.getByTestId("partner-config-unsaved")).toBeInTheDocument()
    await userEvent.type(field("partner-logo-alt"), "{Backspace}")
    expect(screen.queryByTestId("partner-config-unsaved")).toBeNull()
  })

  it("deletes pending uploads when the editor's changes are discarded", async () => {
    const service = makeService()
    const { props } = await renderLoaded(service)
    await chooseImage("partner-logo")
    await waitFor(() => expect(service.uploadLogo).toHaveBeenCalled())
    await waitFor(() => expect(field("partner-logo-preview")).toBeInTheDocument())
    const discard = props.registerDiscard.mock.calls.at(-1)[0]
    await act(() => discard())
    expect(service.deleteFile).toHaveBeenCalledWith(kResource, "upload1.png")
  })

  it("reports itself clean and leaves nothing to discard once closed", async () => {
    const service = makeService()
    const { props, unmount } = await renderLoaded(service)
    await chooseImage("partner-logo")
    await waitFor(() => expect(field("partner-logo-preview"))
      .toHaveAttribute("src", expect.stringContaining("upload1.png")))
    unmount()
    expect(props.onDirtyChange).toHaveBeenLastCalledWith(false)
    await props.registerDiscard.mock.calls.at(-1)[0]()
    expect(service.deleteFile).not.toHaveBeenCalled()
  })

  it("deletes an upload that finishes after the editor closed", async () => {
    const service = makeService()
    let finish: (name: string) => void = () => undefined
    service.uploadLogo.mockImplementation(() => new Promise(resolve => { finish = resolve }))
    const { unmount } = await renderLoaded(service)
    await chooseImage("partner-logo")
    unmount()
    await act(async () => finish("late.png"))
    expect(service.deleteFile).toHaveBeenCalledWith(kResource, "late.png")
  })

  it("deletes the earlier of two overlapping uploads to the same setting", async () => {
    const service = makeService()
    const finishes: Array<(name: string) => void> = []
    service.uploadLogo.mockImplementation(() => new Promise(resolve => { finishes.push(resolve) }))
    await renderLoaded(service)
    await chooseImage("partner-logo")
    await chooseImage("partner-logo")
    await act(async () => finishes[0]("first.png"))
    await act(async () => finishes[1]("second.png"))
    expect(service.deleteFile).toHaveBeenCalledWith(kResource, "first.png")
    expect(field("partner-logo-preview")).toHaveAttribute("src", expect.stringContaining("second.png"))
  })

  it("keeps the file chosen last when overlapping uploads finish out of order", async () => {
    const service = makeService()
    const finishes: Array<(name: string) => void> = []
    service.uploadLogo.mockImplementation(() => new Promise(resolve => { finishes.push(resolve) }))
    await renderLoaded(service)
    await chooseImage("partner-logo")
    await chooseImage("partner-logo")
    await act(async () => finishes[1]("second.png"))
    await act(async () => finishes[0]("first.png"))
    expect(service.deleteFile).toHaveBeenCalledWith(kResource, "first.png")
    expect(service.deleteFile).not.toHaveBeenCalledWith(kResource, "second.png")
    expect(field("partner-logo-preview")).toHaveAttribute("src", expect.stringContaining("second.png"))
  })

  it("keeps alt text typed while a replacement uploads", async () => {
    const service = makeService({ status: "ok", settings: { partnerLogo: { file: "old.png", alt: "Old" } } })
    let finish: (name: string) => void = () => undefined
    service.uploadLogo.mockImplementation(() => new Promise(resolve => { finish = resolve }))
    await renderLoaded(service)
    await chooseImage("partner-logo")
    await userEvent.type(field("partner-logo-alt"), " logo")
    await act(async () => finish("new.png"))
    expect(field("partner-logo-alt")).toHaveValue("Old logo")
    expect(field("partner-logo-preview")).toHaveAttribute("src", expect.stringContaining("new.png"))
  })

  it("still discards an upload that finished during a save", async () => {
    const service = makeService()
    let finishSave: () => void = () => undefined
    let finishUpload: (name: string) => void = () => undefined
    service.saveSettings.mockImplementation(() => new Promise<void>(resolve => { finishSave = resolve }))
    service.uploadLogo.mockImplementation(() => new Promise(resolve => { finishUpload = resolve }))
    const { props } = await renderLoaded(service)
    await userEvent.click(field("hide-plugins"))
    await chooseImage("partner-logo")
    await save()
    await act(async () => finishUpload("during.png"))
    await act(async () => finishSave())
    await screen.findByText("Saved.")
    expect(service.deleteFile).not.toHaveBeenCalled()
    await act(() => props.registerDiscard.mock.calls.at(-1)[0]())
    expect(service.deleteFile).toHaveBeenCalledWith(kResource, "during.png")
  })

  it("keeps an upload replaced while a save writes it, as the saved file until the next save", async () => {
    const service = makeService()
    let finishSave: () => void = () => undefined
    await renderLoaded(service)
    await chooseImage("partner-logo")
    await waitFor(() => expect(field("partner-logo-preview"))
      .toHaveAttribute("src", expect.stringContaining("upload1.png")))
    await userEvent.type(field("partner-logo-alt"), "Logo")
    service.saveSettings.mockImplementationOnce(() => new Promise<void>(resolve => { finishSave = resolve }))
    await save()
    await chooseImage("partner-logo")
    await waitFor(() => expect(field("partner-logo-preview"))
      .toHaveAttribute("src", expect.stringContaining("upload2.png")))
    expect(service.deleteFile).not.toHaveBeenCalled()
    await act(async () => finishSave())
    await screen.findByText("Saved.")
    expect(service.deleteFile).not.toHaveBeenCalled()
    await save()
    await waitFor(() => expect(service.deleteFile).toHaveBeenCalledWith(kResource, "upload1.png"))
    expect(service.saveSettings).toHaveBeenLastCalledWith(kResource,
      { partnerLogo: { file: "upload2.png", alt: "Logo" } })
  })

  it("deletes an upload replaced while a save that then fails was writing it", async () => {
    const service = makeService()
    let failSave: (error: Error) => void = () => undefined
    await renderLoaded(service)
    await chooseImage("partner-logo")
    await waitFor(() => expect(field("partner-logo-preview"))
      .toHaveAttribute("src", expect.stringContaining("upload1.png")))
    await userEvent.type(field("partner-logo-alt"), "Logo")
    service.saveSettings.mockImplementationOnce(() => new Promise<void>((_resolve, reject) => { failSave = reject }))
    await save()
    await chooseImage("partner-logo")
    await waitFor(() => expect(field("partner-logo-preview"))
      .toHaveAttribute("src", expect.stringContaining("upload2.png")))
    await act(async () => failSave(new Error("The portal answered 500.")))
    await screen.findByText("Saving failed: The portal answered 500. Your changes are still here.")
    expect(service.deleteFile.mock.calls.map(([, file]) => file)).toEqual(["upload1.png"])
  })

  it("stops tracking an upload once a save writes it", async () => {
    const service = makeService()
    const { props } = await renderLoaded(service)
    await chooseImage("partner-logo")
    await waitFor(() => expect(field("partner-logo-preview"))
      .toHaveAttribute("src", expect.stringContaining("upload1.png")))
    await userEvent.type(field("partner-logo-alt"), "Logo")
    await save()
    await screen.findByText("Saved.")
    await userEvent.click(field("hide-plugins"))
    await act(() => props.registerDiscard.mock.calls.at(-1)[0]())
    expect(service.deleteFile).not.toHaveBeenCalled()
  })

  it.each([
    ["keeps", "succeeds", () => Promise.resolve(), []],
    ["deletes", "fails", () => Promise.reject(new Error("The portal answered 500.")), ["upload1.png"]]
  ])("%s an upload discarded while a save writing it runs, when the save %s", async (_keeps, _outcome, settle,
    deleted) => {
    const service = makeService()
    let finishSave: () => void = () => undefined
    const { props } = await renderLoaded(service)
    await chooseImage("partner-logo")
    await waitFor(() => expect(field("partner-logo-preview"))
      .toHaveAttribute("src", expect.stringContaining("upload1.png")))
    await userEvent.type(field("partner-logo-alt"), "Logo")
    service.saveSettings.mockImplementationOnce(() => new Promise<void>(resolve => { finishSave = resolve })
      .then(settle))
    await save()
    await act(() => props.registerDiscard.mock.calls.at(-1)[0]())
    expect(service.deleteFile).not.toHaveBeenCalled()
    await act(async () => finishSave())
    await waitFor(() => expect(screen.queryByText("Saving…")).toBeNull())
    expect(service.deleteFile.mock.calls.map(([, file]) => file)).toEqual(deleted)
  })

  it("asks the browser to confirm leaving the page only while there are unsaved changes", async () => {
    await renderLoaded(makeService())
    const leave = () => {
      const event = new Event("beforeunload", { cancelable: true })
      window.dispatchEvent(event)
      return event.defaultPrevented
    }
    expect(leave()).toBe(false)
    await userEvent.click(field("hide-plugins"))
    expect(leave()).toBe(true)
    await userEvent.click(field("hide-plugins"))
    expect(leave()).toBe(false)
  })

  it("keeps a rename that succeeded when writing the settings then fails", async () => {
    const service = makeService()
    service.saveSettings.mockRejectedValueOnce(new Error("Access Denied"))
    await renderLoaded(service)
    await userEvent.clear(screen.getByTestId("partner-config-name"))
    await userEvent.type(screen.getByTestId("partner-config-name"), "Renamed")
    await save()
    expect(await screen.findByText("Saving failed: Access Denied. Your changes are still here.")).toBeInTheDocument()
    await userEvent.clear(screen.getByTestId("partner-config-name"))
    await userEvent.type(screen.getByTestId("partner-config-name"), "Partner")
    expect(screen.getByTestId("partner-config-save")).toBeEnabled()
    await save()
    expect(service.rename).toHaveBeenLastCalledWith(kResource, "Partner", "A partner")
  })

  it("doesn't count spaces around the name or description as a change", async () => {
    await renderLoaded(makeService())
    await userEvent.type(screen.getByTestId("partner-config-name"), " ")
    await userEvent.type(screen.getByTestId("partner-config-description"), "  ")
    expect(screen.queryByTestId("partner-config-unsaved")).toBeNull()
    expect(screen.getByTestId("partner-config-save")).toBeDisabled()
  })

  it("disables Save while a save runs", async () => {
    const service = makeService()
    let finishSave: () => void = () => undefined
    service.saveSettings.mockImplementationOnce(() => new Promise<void>(resolve => { finishSave = resolve }))
    await renderLoaded(service)
    await userEvent.click(field("hide-plugins"))
    await save()
    expect(screen.getByTestId("partner-config-save")).toBeDisabled()
    await save()
    expect(service.saveSettings).toHaveBeenCalledTimes(1)
    await act(async () => finishSave())
    await screen.findByText("Saved.")
  })

  it("marks the name and description invalid only while they are flagged", async () => {
    await renderLoaded(makeService())
    expect(screen.getByTestId("partner-config-name")).toHaveAttribute("aria-invalid", "false")
    await userEvent.clear(screen.getByTestId("partner-config-name"))
    expect(screen.getByTestId("partner-config-name")).toHaveAttribute("aria-invalid", "true")
    expect(screen.getByTestId("partner-config-description")).toHaveAttribute("aria-invalid", "false")
    await userEvent.clear(screen.getByTestId("partner-config-description"))
    expect(screen.getByTestId("partner-config-description")).toHaveAttribute("aria-invalid", "true")
  })

  it("heads the form with the saved name, not the one being typed", async () => {
    await renderLoaded(makeService())
    await userEvent.type(screen.getByTestId("partner-config-name"), " 2")
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent(/^Partner$/)
  })

  it("moves focus to the first flagged control when a save is refused", async () => {
    await renderLoaded(makeService())
    await userEvent.type(field("partner-name"), "<b>")
    await userEvent.clear(screen.getByTestId("partner-config-description"))
    await save()
    expect(screen.getByTestId("partner-config-description")).toHaveFocus()
  })

  it("moves focus to the first control a storage rule describes when a save is refused", async () => {
    await renderLoaded(makeService())
    await userEvent.click(field("hide-google-drive"))
    await userEvent.click(field("hide-local-file"))
    await save()
    expect(field("hide-google-drive")).toHaveFocus()
  })

  it("moves focus past the toolbar's version field to the storage rule's control when a save is refused",
    async () => {
      await renderLoaded(makeService(), kResource, kProduction)
      await userEvent.type(screen.getByTestId("partner-config-version"), "../x")
      await userEvent.click(field("hide-google-drive"))
      await userEvent.click(field("hide-local-file"))
      await save()
      expect(field("hide-google-drive")).toHaveFocus()
    })

  it("sets the height properties partner-config.scss reads", () => {
    const scss = readFileSync(join(__dirname, "partner-config.scss"), "utf8")
    for (const property of [kToolbarHeightProperty, kHeaderHeightProperty]) {
      expect(scss).toContain(`var(${property}`)
    }
  })

  it.each(["name", "description"])("keeps a logo that lands just before a keystroke in the %s", async input => {
    const service = makeService()
    let finish: (name: string) => void = () => undefined
    service.uploadLogo.mockImplementation(() => new Promise(resolve => { finish = resolve }))
    await renderLoaded(service)
    await chooseImage("partner-logo")
    const typed = screen.getByTestId(`partner-config-${input}`)
    // one act, so the keystroke lands before React renders the upload's change to the draft
    // eslint-disable-next-line testing-library/no-unnecessary-act
    await act(async () => {
      finish("late.png")
      await Promise.resolve()
      fireEvent.change(typed, { target: { value: "Typed" } })
    })
    expect(field("partner-logo-preview")).toHaveAttribute("src", expect.stringContaining("late.png"))
    expect(typed).toHaveValue("Typed")
  })

  it("keeps the toolbar's height in a CSS variable while the editor shows", async () => {
    let resized: (entries: Array<{ target: Element }>) => void = () => undefined
    const observer = { observe: jest.fn(), disconnect: jest.fn() }
    const original = window.ResizeObserver
    window.ResizeObserver = jest.fn(callback => { resized = callback; return observer }) as any
    try {
      const { unmount } = await renderLoaded(makeService())
      const toolbar = screen.getByTestId("partner-config-toolbar")
      expect(observer.observe).toHaveBeenCalledWith(toolbar)
      jest.spyOn(toolbar, "getBoundingClientRect").mockReturnValue({ height: 90 } as DOMRect)
      resized([{ target: toolbar }])
      expect(document.documentElement.style.getPropertyValue(kToolbarHeightProperty)).toBe("90px")
      unmount()
      expect(observer.disconnect).toHaveBeenCalled()
      expect(document.documentElement.style.getPropertyValue(kToolbarHeightProperty)).toBe("")
    }
    finally {
      window.ResizeObserver = original
    }
  })

  it("flags an empty name and description at their fields and doesn't save", async () => {
    const service = makeService()
    await renderLoaded(service)
    await userEvent.clear(screen.getByTestId("partner-config-name"))
    await userEvent.clear(screen.getByTestId("partner-config-description"))
    expect(screen.getByText("A name is required.")).toHaveAttribute("id", "partner-config-name-flag")
    expect(screen.getByTestId("partner-config-name")).toHaveAttribute("aria-describedby", "partner-config-name-flag")
    expect(screen.getByTestId("partner-config-description"))
      .toHaveAttribute("aria-describedby", "partner-config-description-flag")
    expect(screen.getByText("A description is required.")).toBeInTheDocument()
    expect(getFlags().map(flag => flag.textContent)).toEqual(["A name is required.", "A description is required."])
    await save()
    expect(service.rename).not.toHaveBeenCalled()
    expect(service.saveSettings).not.toHaveBeenCalled()
  })

  it("saves the newer upload when Save is pressed while the older one is being deleted", async () => {
    const service = makeService()
    let finishDelete: () => void = () => undefined
    service.deleteFile.mockImplementationOnce(() => new Promise<void>(resolve => { finishDelete = resolve }))
    await renderLoaded(service)
    await chooseImage("partner-logo")
    await waitFor(() => expect(field("partner-logo-preview"))
      .toHaveAttribute("src", expect.stringContaining("upload1.png")))
    await userEvent.type(field("partner-logo-alt"), "Logo")
    await chooseImage("partner-logo")
    await waitFor(() => expect(service.deleteFile).toHaveBeenCalledWith(kResource, "upload1.png"))
    await save()
    await act(async () => finishDelete())
    await screen.findByText("Saved.")
    expect(service.saveSettings).toHaveBeenCalledWith(kResource, { partnerLogo: { file: "upload2.png", alt: "Logo" } })
    expect(service.deleteFile).not.toHaveBeenCalledWith(kResource, "upload2.png")
  })

  it("clears an earlier error when Delete starts", async () => {
    const service = makeService()
    service.duplicate.mockRejectedValueOnce(new Error("Access Denied"))
    service.remove.mockReturnValue(new Promise(() => undefined))
    await renderLoaded(service)
    await userEvent.click(screen.getByTestId("partner-config-duplicate"))
    expect(await screen.findByText(/^Duplicating failed: Access Denied\./)).toBeInTheDocument()
    await userEvent.click(screen.getByTestId("partner-config-delete"))
    expect(screen.getByText("Deleting…")).toBeInTheDocument()
    expect(screen.queryByText(/^Duplicating failed/)).toBeNull()
  })

  it("names one unknown setting in the singular", async () => {
    await renderLoaded(makeService({ status: "ok", settings: { futureA: 1 } }))
    expect(screen.getByText("This config has 1 setting this CODAP version doesn't use; it's kept as is."))
      .toBeInTheDocument()
  })

  it("holds the message of a document added after a refused save until focus leaves its row", async () => {
    const service = makeService()
    await renderLoaded(service)
    await userEvent.click(field("hide-google-drive"))
    await userEvent.click(field("hide-local-file"))
    await save()
    expect(screen.getByText("Fix the flagged fields to save.")).toBeInTheDocument()
    await userEvent.type(field("partner-storage-demo-label"), "Demo")
    await userEvent.click(field("partner-documents-add-document"))
    expect(screen.queryByText("A name is required.")).toBeNull()
  })

  it("starts no upload while Delete runs, and allows one again if Delete fails", async () => {
    const service = makeService()
    let fail: (error: Error) => void = () => undefined
    service.remove.mockImplementation(() => new Promise((_resolve, reject) => { fail = reject }))
    await renderLoaded(service)
    await userEvent.click(screen.getByTestId("partner-config-delete"))
    expect(field("partner-logo-upload")).toBeDisabled()
    await act(async () => fail(new Error("Access Denied")))
    expect(field("partner-logo-upload")).toBeEnabled()
  })

  it("deletes an upload that finishes while the editor's changes are being discarded", async () => {
    const service = makeService()
    let finish: (name: string) => void = () => undefined
    let deleted: () => void = () => undefined
    const { props } = await renderLoaded(service)
    await chooseImage("partner-logo")
    await waitFor(() => expect(field("partner-logo-preview")).toBeInTheDocument())
    service.uploadLogo.mockImplementation(() => new Promise(resolve => { finish = resolve }))
    await chooseImage("partner-banner")
    service.deleteFile.mockImplementationOnce(() => new Promise(resolve => { deleted = resolve }))
    const discarding = props.registerDiscard.mock.calls.at(-1)[0]()
    await act(async () => finish("late.png"))
    await act(async () => { deleted(); await discarding })
    expect(service.deleteFile).toHaveBeenCalledWith(kResource, "upload1.png")
    expect(service.deleteFile).toHaveBeenCalledWith(kResource, "late.png")
  })

  it("keeps Delete disabled while an upload is on its way", async () => {
    const service = makeService()
    let finish: (name: string) => void = () => undefined
    service.uploadLogo.mockImplementation(() => new Promise(resolve => { finish = resolve }))
    await renderLoaded(service)
    await chooseImage("partner-logo")
    expect(screen.getByTestId("partner-config-delete")).toBeDisabled()
    await act(async () => finish("upload1.png"))
    expect(screen.getByTestId("partner-config-delete")).toBeEnabled()
  })

  it("enables Delete again when an upload fails", async () => {
    const service = makeService()
    service.uploadLogo.mockRejectedValue(new Error("Access Denied"))
    await renderLoaded(service)
    await chooseImage("partner-logo")
    expect(await screen.findByText("The upload failed: Access Denied.")).toBeInTheDocument()
    expect(screen.getByTestId("partner-config-delete")).toBeEnabled()
  })

  it("marks the toolbar stuck once the content above it scrolls under the header", async () => {
    await renderLoaded(makeService())
    const toolbar = screen.getByTestId("partner-config-toolbar")
    const marker = screen.getByTestId("partner-config-stick-marker")
    toolbar.style.top = "60px"
    const markerAt = (top: number) => jest.spyOn(marker, "getBoundingClientRect").mockReturnValue({ top } as DOMRect)
    markerAt(100)
    act(() => { window.dispatchEvent(new Event("scroll")) })
    expect(toolbar).not.toHaveClass("stuck")
    markerAt(40)
    act(() => { window.dispatchEvent(new Event("scroll")) })
    expect(toolbar).toHaveClass("stuck")
    toolbar.style.top = "30px"
    act(() => { window.dispatchEvent(new Event("resize")) })
    expect(toolbar).not.toHaveClass("stuck")
  })

  it("reports a config that fails to load", async () => {
    const service = makeService()
    service.load.mockRejectedValue(new Error("Access Denied"))
    renderEditor(service)
    expect(await screen.findByRole("alert")).toHaveTextContent("Access Denied.")
    expect(screen.queryByTestId("partner-config-save")).toBeNull()
  })

  it("offers to load a config again after a failure", async () => {
    const service = makeService()
    service.load.mockRejectedValueOnce(new Error("Access Denied"))
    renderEditor(service)
    await userEvent.click(await screen.findByTestId("partner-config-retry-load"))
    expect(await screen.findByTestId("partner-config-name")).toHaveValue("Partner")
    expect(service.load).toHaveBeenCalledTimes(2)
    expect(screen.getByTestId("partner-config-name")).toHaveFocus()
    expect(screen.queryByRole("alert")).toBeNull()
  })

  it("reports a failure to the app, naming the config, only once the editor has unmounted", async () => {
    const service = makeService()
    let fail: (error: Error) => void = () => undefined
    service.saveSettings.mockImplementation(() => new Promise((_, reject) => { fail = reject }))
    const { props, unmount } = await renderLoaded(service)
    await userEvent.click(field("hide-plugins"))
    await save()
    await act(() => props.registerDiscard.mock.calls.at(-1)[0]())
    await act(async () => fail(new Error("Access Denied")))
    expect(props.onClosedFailure).not.toHaveBeenCalled()
    expect(screen.queryByText(/Saving failed/)).toBeNull()
    unmount()
    expect(props.onClosedFailure).toHaveBeenCalledTimes(1)
    expect(props.onClosedFailure).toHaveBeenCalledWith('Saving "Partner" failed: Access Denied.')
  })

  it.each([
    [new Error("Access Denied"),
      'Deleting "Partner" failed: Access Denied. The config is still here; open it and try again.'],
    [new ConfigFilesDeletedError("Access Denied", ["config.json"]),
      'Deleting "Partner" failed partway: Access Denied. Its saved settings are already deleted, so its link no ' +
      "longer applies them; open it and try Delete again."]
  ])("reports a delete that fails after the editor closed to the app", async (error, message) => {
    const service = makeService()
    let fail: (e: Error) => void = () => undefined
    service.remove.mockImplementation(() => new Promise((_, reject) => { fail = reject }))
    const { props, unmount } = await renderLoaded(service)
    await userEvent.click(screen.getByTestId("partner-config-delete"))
    unmount()
    await act(async () => fail(error))
    expect(props.onClosedFailure).toHaveBeenCalledWith(message)
  })

  it("reports a failure while open in the editor only", async () => {
    const service = makeService()
    service.saveSettings.mockRejectedValue(new Error("Access Denied"))
    const { props } = await renderLoaded(service)
    await userEvent.click(field("hide-plugins"))
    await save()
    expect(await screen.findByText("Saving failed: Access Denied. Your changes are still here.")).toBeInTheDocument()
    expect(props.onClosedFailure).not.toHaveBeenCalled()
  })

  it("reports a failed duplicate and stays on the config", async () => {
    const service = makeService()
    service.duplicate.mockRejectedValue(new Error("Access Denied"))
    const { props } = await renderLoaded(service)
    await userEvent.click(screen.getByTestId("partner-config-duplicate"))
    expect(await screen.findByText(
      "Duplicating failed: Access Denied. Reload the page before trying again, in case the copy was made."))
      .toBeInTheDocument()
    expect(props.onDuplicated).not.toHaveBeenCalled()
  })

  it("asks before duplicating over unsaved changes", async () => {
    const service = makeService()
    const { props } = await renderLoaded(service)
    await userEvent.click(field("hide-plugins"))
    confirm.mockReturnValueOnce(false)
    await userEvent.click(screen.getByTestId("partner-config-duplicate"))
    expect(confirm).toHaveBeenCalledWith("Duplicate the saved config and discard your unsaved changes?")
    expect(service.duplicate).not.toHaveBeenCalled()
    service.duplicate.mockResolvedValueOnce({ copy: { ...kResource, name: "Copy of Partner" }, logoFailed: true })
    await userEvent.click(screen.getByTestId("partner-config-duplicate"))
    expect(service.duplicate).toHaveBeenCalledWith(kResource)
    expect(props.onDuplicated).toHaveBeenCalledWith({ ...kResource, name: "Copy of Partner" }, true)
  })

  it("duplicates without asking when there are no changes", async () => {
    const service = makeService()
    await renderLoaded(service)
    await userEvent.click(screen.getByTestId("partner-config-duplicate"))
    expect(confirm).not.toHaveBeenCalled()
    expect(service.duplicate).toHaveBeenCalled()
  })

  it("deletes only after confirming, and keeps the config when deleting fails", async () => {
    const service = makeService()
    const { props } = await renderLoaded(service)
    confirm.mockReturnValueOnce(false)
    await userEvent.click(screen.getByTestId("partner-config-delete"))
    expect(service.remove).not.toHaveBeenCalled()
    service.remove.mockRejectedValueOnce(new Error("Access Denied"))
    await userEvent.click(screen.getByTestId("partner-config-delete"))
    expect(await screen.findByText("Deleting failed: Access Denied. The config is still here; try again."))
      .toBeInTheDocument()
    expect(props.onDeleted).not.toHaveBeenCalled()
    await userEvent.click(screen.getByTestId("partner-config-delete"))
    expect(props.onDeleted).toHaveBeenCalledWith(kResource)
  })

  it("says when Delete failed after deleting the saved settings, dropping only the images it deleted", async () => {
    const service = makeService({ status: "ok", settings: {
      partnerLogo: { file: "logo.png", alt: "Logo" }, partnerBanner: { file: "banner.png", alt: "Banner" }
    } })
    service.remove.mockRejectedValueOnce(new ConfigFilesDeletedError("Access Denied", ["config.json", "logo.png"]))
    const { props } = await renderLoaded(service)
    await userEvent.click(screen.getByTestId("partner-config-delete"))
    expect(await screen.findByText("Deleting failed partway: Access Denied. Its saved settings are already " +
      "deleted, so its link no longer applies them; try Delete again.")).toBeInTheDocument()
    expect(screen.getByText("This config has no saved settings yet; saving writes them.")).toBeInTheDocument()
    expect(screen.getByTestId("partner-config-copy-link")).toBeDisabled()
    expect(screen.queryByTestId("partner-config-setting-partner-logo-preview")).toBeNull()
    expect(field("partner-banner-preview")).toHaveAttribute("src", expect.stringContaining("banner.png"))
    expect(props.onDeleted).not.toHaveBeenCalled()
  })

  it("hands each save, upload and delete to the app as it starts", async () => {
    const service = makeService()
    const { props } = await renderLoaded(service)
    await userEvent.click(field("hide-plugins"))
    await save()
    await chooseImage("partner-logo")
    await waitFor(() => expect(field("partner-logo-preview")).toBeInTheDocument())
    await userEvent.click(screen.getByTestId("partner-config-delete"))
    expect(props.onWork).toHaveBeenCalledTimes(3)
  })

  it("lets Save write a config with no saved settings", async () => {
    const service = makeService({ status: "missing" })
    await renderLoaded(service)
    expect(screen.getByTestId("partner-config-save")).toBeEnabled()
    await save()
    expect(service.saveSettings).toHaveBeenCalledWith(kResource, {})
    await screen.findByText("Saved.")
    expect(screen.getByTestId("partner-config-save")).toBeDisabled()
  })

  it("notes a config with no saved settings", async () => {
    await renderLoaded(makeService({ status: "missing" }))
    expect(screen.getByText("This config has no saved settings yet; saving writes them.")).toBeInTheDocument()
  })

  it("offers only open, duplicate and delete for a config it can't read, with the toolbar first", async () => {
    const service = makeService({ status: "unreadable" })
    await renderLoaded(service)
    const region = screen.getByRole("region", { name: "Editing Partner" })
    const heading = within(region).getByRole("heading", { name: "Partner" })
    expect(screen.getByTestId("partner-config-delete").compareDocumentPosition(heading))
      .toBe(Node.DOCUMENT_POSITION_FOLLOWING)
    expect(within(region).getByText("A partner")).toBeInTheDocument()
    expect(within(region).getByText(/isn't one this page can edit/)).toBeInTheDocument()
    expect(screen.queryByTestId("partner-config-save")).toBeNull()
    service.remove.mockRejectedValueOnce(new Error("Access Denied"))
    await userEvent.click(screen.getByTestId("partner-config-delete"))
    expect(await screen.findByText("Deleting failed: Access Denied. The config is still here; try again."))
      .toBeInTheDocument()
  })

  it("offers a CODAP version on the production page only for a config it can read", async () => {
    const { unmount } = await renderLoaded(makeService(), kResource, kProduction)
    expect(screen.getByTestId("partner-config-version")).toBeInTheDocument()
    unmount()
    await renderLoaded(makeService({ status: "unreadable" }), kResource, kProduction)
    expect(screen.queryByTestId("partner-config-version")).toBeNull()
  })

  it("shows a markup name literally in the view of a config it can't read", async () => {
    await renderLoaded(makeService({ status: "unreadable" }), { ...kResource, name: kMarkup })
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe(kMarkup)
    expect(screen.queryByRole("img")).toBeNull()
  })

  it("clears an earlier error when Duplicate starts", async () => {
    const service = makeService()
    service.remove.mockRejectedValueOnce(new Error("Access Denied"))
    service.duplicate.mockReturnValue(new Promise(() => undefined))
    await renderLoaded(service)
    await userEvent.click(screen.getByTestId("partner-config-delete"))
    expect(await screen.findByText("Deleting failed: Access Denied. The config is still here; try again."))
      .toBeInTheDocument()
    await userEvent.click(screen.getByTestId("partner-config-duplicate"))
    expect(screen.getByText("Duplicating…")).toBeInTheDocument()
    expect(screen.queryByText("Deleting failed: Access Denied. The config is still here; try again.")).toBeNull()
  })

  it("counts the settings it doesn't know without naming them", async () => {
    await renderLoaded(makeService({ status: "ok", settings: { futureA: 1, futureB: 2 } }))
    expect(screen.getByText("This config has 2 settings this CODAP version doesn't use; they're kept as is."))
      .toBeInTheDocument()
    expect(screen.queryByText(/futureA/)).toBeNull()
  })
})
