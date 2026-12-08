import { act, render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { PartnerConfigId } from "../models/partner-settings/partner-environment"
import { buildPartnerSettingsManifest } from "../models/partner-settings/partner-settings-manifest"
import { LinkActions } from "./link-actions"
import { getFlag } from "../test/partner-config-flags"

const kId = "QrXXPTPCttyaWzII6app" as PartnerConfigId
const originalFetch = global.fetch

function pageAt(href: string) {
  const { hostname, pathname } = new URL(href)
  return { href, hostname, pathname }
}

const kProduction = pageAt("https://codap.concord.org/app/partner-config/")
const kStaging = pageAt("https://codap.concord.org/app/partner-config-staging/")
const kSettings = { hidePlugins: true }

function manifestWithout(...names: string[]) {
  const manifest = buildPartnerSettingsManifest()
  const settings: Record<string, string> = { ...manifest.settings }
  names.forEach(name => delete settings[name])
  return { ...manifest, settings }
}

function serveManifest(manifest: unknown) {
  global.fetch = jest.fn(() => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(manifest) })) as
    jest.Mock
}

let writeText: jest.Mock

beforeEach(() => {
  writeText = jest.fn(() => Promise.resolve())
  // jsdom has no clipboard
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true })
})

afterEach(() => {
  global.fetch = originalFetch
})

const copyLink = () => screen.getByRole("button", { name: "Copy link" })
const versionField = () => screen.getByRole("textbox", { name: "CODAP version" })

describe("LinkActions", () => {
  it("on a staging page offers no version, and copies Open in CODAP's address", async () => {
    render(<LinkActions location={kStaging} id={kId} settings={kSettings} dirty={false} />)
    expect(screen.queryByRole("textbox", { name: "CODAP version" })).toBeNull()
    expect(screen.getByRole("link", { name: "Open in CODAP" }))
      .toHaveAttribute("href", `https://codap.concord.org/app/staging?partner=${kId}`)
    await userEvent.click(copyLink())
    expect(writeText).toHaveBeenCalledWith(`https://codap.concord.org/app/staging?partner=${kId}`)
    expect(screen.getByRole("status"))
      .toHaveTextContent(`Link copied: https://codap.concord.org/app/staging?partner=${kId}`)
  })

  it("keeps its status region in the page so screen readers announce what it says", async () => {
    render(<LinkActions location={kStaging} id={kId} settings={kSettings} dirty={false} />)
    const region = screen.getByRole("status")
    expect(region).toBeEmptyDOMElement()
    await userEvent.click(copyLink())
    expect(screen.getByRole("status")).toBe(region)
    expect(region).toHaveTextContent("Link copied:")
  })

  it("shows the link when the clipboard refuses it", async () => {
    writeText.mockRejectedValueOnce(new Error("denied"))
    render(<LinkActions location={kStaging} id={kId} settings={kSettings} dirty={false} />)
    await userEvent.click(copyLink())
    expect(screen.getByRole("status"))
      .toHaveTextContent(`Couldn't copy. The link is https://codap.concord.org/app/staging?partner=${kId}`)
  })

  it("copies the latest CODAP's link on the production page without checking a version", async () => {
    global.fetch = jest.fn()
    render(<LinkActions location={kProduction} id={kId} settings={kSettings} dirty={false} />)
    await userEvent.click(copyLink())
    expect(global.fetch).not.toHaveBeenCalled()
    expect(writeText).toHaveBeenCalledWith(`https://codap.concord.org/app/?partner=${kId}`)
  })

  it("copies a pinned link once the version's manifest knows every setting", async () => {
    serveManifest(buildPartnerSettingsManifest())
    render(<LinkActions location={kProduction} id={kId} settings={kSettings} dirty={false} />)
    await userEvent.type(versionField(), "3.3.0")
    await userEvent.click(copyLink())
    expect(writeText).toHaveBeenCalledWith(`https://codap.concord.org/app/version/3.3.0/?partner=${kId}`)
  })

  it("warns before copying a pinned link that would lose a setting, and Copy anyway copies it", async () => {
    serveManifest(manifestWithout("hidePlugins"))
    render(<LinkActions location={kProduction} id={kId} settings={kSettings} dirty={false} />)
    await userEvent.type(versionField(), "3.2.5")
    await userEvent.click(copyLink())
    const box = await screen.findByRole("alert")
    expect(box).toHaveTextContent("CODAP 3.2.5 can't show all of this config:")
    expect(box).toHaveTextContent(
      "This CODAP version doesn't support \"Hide the Plugins button on the tool shelf\", so it's ignored.")
    expect(writeText).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole("button", { name: "Copy anyway" }))
    expect(writeText).toHaveBeenCalledWith(`https://codap.concord.org/app/version/3.2.5/?partner=${kId}`)
    expect(screen.queryByRole("alert")).toBeNull()
  })

  it.each([
    ["a version without partner configs", {},
      "Couldn't check this CODAP version's partner config support; it may predate partner configs."],
    ["a config version it doesn't accept", { ...buildPartnerSettingsManifest(), configVersions: [2] },
      "This CODAP version doesn't accept config version 1."],
    ["a setting it types differently",
      { ...buildPartnerSettingsManifest(), settings: { ...manifestWithout().settings, hidePlugins: "string" } },
      "This CODAP version reads \"Hide the Plugins button on the tool shelf\" differently, so it's ignored."]
  ])("warns about %s", async (_case, manifest, warning) => {
    serveManifest(manifest)
    render(<LinkActions location={kProduction} id={kId} settings={kSettings} dirty={false} />)
    await userEvent.type(versionField(), "3.2.5")
    await userEvent.click(copyLink())
    expect(await screen.findByRole("listitem")).toHaveTextContent(warning)
  })

  it("warns about a setting this build doesn't know whose value the version drops", async () => {
    const manifest = buildPartnerSettingsManifest()
    serveManifest({ ...manifest, settings: { ...manifest.settings, futureSetting: "string" } })
    render(<LinkActions location={kProduction} id={kId} settings={{ futureSetting: 1 }} dirty={false} />)
    await userEvent.type(versionField(), "3.2.5")
    await userEvent.click(copyLink())
    expect(await screen.findByRole("listitem"))
      .toHaveTextContent("This CODAP version can't use the value of one of this config's settings, so it's ignored.")
  })

  it("closes the warning on Cancel without copying", async () => {
    serveManifest(manifestWithout("hidePlugins"))
    render(<LinkActions location={kProduction} id={kId} settings={kSettings} dirty={false} />)
    await userEvent.type(versionField(), "3.2.5")
    await userEvent.click(copyLink())
    await userEvent.click(await screen.findByRole("button", { name: "Cancel" }))
    expect(screen.queryByRole("alert")).toBeNull()
    expect(writeText).not.toHaveBeenCalled()
  })

  it("lists two unknown settings the version lacks on two lines, without a duplicate-key error", async () => {
    const consoleError = jest.spyOn(console, "error").mockImplementation(() => null)
    serveManifest(buildPartnerSettingsManifest())
    render(<LinkActions location={kProduction} id={kId} settings={{ futureA: 1, futureB: 2 }} dirty={false} />)
    await userEvent.type(versionField(), "3.3.0")
    await userEvent.click(copyLink())
    const items = await screen.findAllByRole("listitem")
    expect(items.map(item => item.textContent)).toEqual([
      "This CODAP version doesn't support one of this config's settings, so it's ignored.",
      "This CODAP version doesn't support one of this config's settings, so it's ignored."
    ])
    expect(consoleError).not.toHaveBeenCalled()
    consoleError.mockRestore()
  })

  it("disables Copy link for an invalid version and says why", async () => {
    render(<LinkActions location={kProduction} id={kId} settings={kSettings} dirty={false} />)
    await userEvent.type(versionField(), "../x")
    expect(copyLink()).toBeDisabled()
    const flag = screen.getByText("A version starts with a letter or digit and has only letters, digits, . and -.")
    expect(getFlag()).toBe(flag)
    expect(versionField()).toHaveAttribute("aria-describedby", flag.id)
  })

  it("opens the saved config in the mock partner LMS page beside the authoring page", () => {
    render(<LinkActions location={kStaging} id={kId} settings={kSettings} dirty={false} />)
    const open = screen.getByRole("link", { name: "Open in mock LMS page" })
    expect(open).toHaveAttribute("href", `https://codap.concord.org/app/partner-lms-demo-staging/?partner=${kId}`)
    expect(open).toHaveAttribute("target", "_blank")
    expect(open).toHaveAttribute("rel", "noopener noreferrer")
  })

  it.each(["Open in CODAP", "Open in mock LMS page"])("disables %s and Copy link while there are unsaved changes",
  name => {
    render(<LinkActions location={kProduction} id={kId} settings={kSettings} dirty={true} />)
    const open = screen.getByRole("link", { name })
    expect(open).not.toHaveAttribute("href")
    expect(open).toHaveAttribute("aria-disabled", "true")
    expect(open).toHaveAttribute("tabindex", "0")
    expect(open).toHaveAccessibleDescription("Save to open or copy the latest changes.")
    expect(copyLink()).toBeDisabled()
    expect(copyLink()).toHaveAccessibleDescription("Save to open or copy the latest changes.")
  })

  it("puts focus on Copy link when Copy anyway or Cancel closes the warning", async () => {
    serveManifest(manifestWithout("hidePlugins"))
    render(<LinkActions location={kProduction} id={kId} settings={kSettings} dirty={false} />)
    await userEvent.type(versionField(), "3.2.5")
    await userEvent.click(copyLink())
    await userEvent.click(await screen.findByRole("button", { name: "Copy anyway" }))
    expect(copyLink()).toHaveFocus()
    await userEvent.click(versionField())
    await userEvent.click(copyLink())
    await userEvent.click(await screen.findByRole("button", { name: "Cancel" }))
    expect(screen.queryByRole("alert")).toBeNull()
    expect(copyLink()).toHaveFocus()
  })

  it("hides a warning and its Copy anyway once the tag or saved settings change or the form is dirty", async () => {
    serveManifest(manifestWithout("hidePlugins"))
    const props = { location: kProduction, id: kId, settings: kSettings, dirty: false }
    const { rerender } = render(<LinkActions {...props} />)
    await userEvent.type(versionField(), "3.2.5")
    await userEvent.click(copyLink())
    await screen.findByRole("alert")

    rerender(<LinkActions {...props} dirty={true} />)
    expect(screen.queryByRole("alert")).toBeNull()
    rerender(<LinkActions {...props} />)
    expect(screen.getByRole("alert")).toBeInTheDocument()

    rerender(<LinkActions {...props} settings={{ hidePlugins: true, partnerName: "Partner" }} />)
    expect(screen.queryByRole("alert")).toBeNull()
    rerender(<LinkActions {...props} />)
    expect(screen.getByRole("alert")).toBeInTheDocument()

    await userEvent.type(versionField(), "1")
    expect(screen.queryByRole("alert")).toBeNull()
    expect(screen.queryByRole("button", { name: "Copy anyway" })).toBeNull()
  })

  it("neither warns nor copies when the check finishes after the tag changed", async () => {
    let answer: (value: unknown) => void = () => undefined
    global.fetch = jest.fn(() => new Promise(resolve => { answer = resolve })) as jest.Mock
    render(<LinkActions location={kProduction} id={kId} settings={kSettings} dirty={false} />)
    await userEvent.type(versionField(), "3.2.5")
    await userEvent.click(copyLink())
    expect(screen.getByRole("status")).toHaveTextContent("Checking that version…")
    await userEvent.type(versionField(), "1")
    await act(async () => {
      answer({ ok: true, status: 200, json: () => Promise.resolve(buildPartnerSettingsManifest()) })
    })
    expect(writeText).not.toHaveBeenCalled()
    expect(screen.queryByRole("alert")).toBeNull()
    expect(screen.getByRole("status")).toBeEmptyDOMElement()
  })

  it("without the saved settings offers no version or mock LMS page, and copies Open in CODAP's address", async () => {
    render(<LinkActions location={kProduction} id={kId} dirty={false} />)
    expect(screen.queryByRole("textbox", { name: "CODAP version" })).toBeNull()
    expect(screen.getByRole("link", { name: "Open in CODAP" })).toBeInTheDocument()
    expect(screen.queryByRole("link", { name: "Open in mock LMS page" })).toBeNull()
    await userEvent.click(copyLink())
    expect(writeText).toHaveBeenCalledWith(`https://codap.concord.org/app/?partner=${kId}`)
  })

  it("places the controls it is given after Copy link", () => {
    render(<LinkActions location={kStaging} id={kId} settings={kSettings} dirty={false}
      after={<button type="button">Save</button>} />)
    const buttons = screen.getAllByRole("button").map(button => button.textContent)
    expect(buttons.indexOf("Save")).toBe(buttons.indexOf("Copy link") + 1)
  })
})
