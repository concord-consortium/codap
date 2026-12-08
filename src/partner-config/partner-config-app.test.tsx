import { act, render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { kHeaderHeightProperty, PartnerConfigApp } from "./partner-config-app"

// the service as the page sees it, with every call but the public load first getting a token-service JWT, as the
// real one does
const mockService = {
  list: jest.fn(),
  load: jest.fn(),
  create: jest.fn(),
  rename: jest.fn(),
  saveSettings: jest.fn(),
  uploadLogo: jest.fn(),
  deleteFile: jest.fn(),
  duplicate: jest.fn(),
  remove: jest.fn()
}

jest.mock("./partner-config-service", () => {
  const actual = jest.requireActual("./partner-config-service")
  return {
    ...actual,
    PartnerConfigService: jest.fn((_environment: string, getJwt: () => Promise<string>) => {
      const withJwt = (fn: jest.Mock) => async (...args: unknown[]) => { await getJwt(); return fn(...args) }
      return Object.fromEntries(Object.entries(mockService)
        .map(([name, fn]) => [name, name === "load" ? fn : withJwt(fn)]))
    })
  }
})

const kStateKey = "partner-config-sign-in-state"
const kReturnConfigKey = "partner-config-return-config"
const kApple = { id: "AAAAAAAAAAAAAAAAAAAA", name: "Apple", description: "Apple's config" }
const kZebra = { id: "ZZZZZZZZZZZZZZZZZZZZ", name: "Zebra", description: "Zebra's config" }
const originalFetch = global.fetch

type PortalAnswer = { status?: number, body?: unknown, notJson?: boolean, fail?: boolean }
let userAnswer: PortalAnswer
let jwtAnswer: PortalAnswer

function answer({ status = 200, body, notJson, fail }: PortalAnswer) {
  if (fail) return Promise.reject(new TypeError("Failed to fetch"))
  return Promise.resolve({
    ok: status >= 200 && status < 300, status,
    json: () => notJson ? Promise.reject(new SyntaxError("Unexpected token <")) : Promise.resolve(body)
  })
}

// the address and its `assign`, which jsdom's own location won't let a test replace
let assign: jest.Mock
function pageLocation() {
  return {
    get href() { return window.location.href },
    get origin() { return window.location.origin },
    get hostname() { return window.location.hostname },
    get pathname() { return window.location.pathname },
    get search() { return window.location.search },
    get hash() { return window.location.hash },
    assign
  } as unknown as Location
}

function goTo(address: string) {
  window.history.replaceState(null, "", address)
}

// the address the portal returns to after a sign-in this tab started
function returnFromPortal(query = "") {
  sessionStorage.setItem(kStateKey, "s1")
  goTo(`/partner-config.html${query}#access_token=t1&token_type=bearer&state=s1`)
}

function renderApp() {
  return render(<PartnerConfigApp location={pageLocation()} />)
}

async function signedIn(list: unknown[] = [kApple, kZebra], query = "") {
  mockService.list.mockResolvedValue(list)
  returnFromPortal(query)
  renderApp()
  await screen.findByTestId("partner-config-picker")
}

const picker = () => screen.getByTestId("partner-config-picker")

async function travel(step: () => void) {
  await act(async () => {
    const popped = new Promise(resolve => window.addEventListener("popstate", resolve, { once: true }))
    step()
    await popped
  })
}
const goBack = () => travel(() => window.history.back())
const goForward = () => travel(() => window.history.forward())

beforeEach(() => {
  jest.clearAllMocks()
  sessionStorage.clear()
  goTo("/partner-config.html")
  assign = jest.fn()
  userAnswer = { body: { extra: { roles: ["admin"] } } }
  jwtAnswer = { body: { token: "header.e30.signature" } }
  global.fetch = jest.fn((url: string) => answer(url.includes("/auth/user") ? userAnswer : jwtAnswer)) as jest.Mock
  mockService.load.mockResolvedValue({ status: "ok", settings: {} })
  mockService.deleteFile.mockResolvedValue(undefined)
  window.ResizeObserver = jest.fn(() => ({ observe: jest.fn(), disconnect: jest.fn() })) as any
})

afterEach(() => {
  global.fetch = originalFetch
  jest.restoreAllMocks()
})

describe("PartnerConfigApp", () => {
  it("refuses to run with a token-service-url parameter", () => {
    goTo("/partner-config.html?token-service-url=https://evil.example.org")
    renderApp()
    expect(screen.getByRole("alert")).toHaveTextContent("This page doesn't run with a token-service-url parameter.")
    expect(screen.queryByTestId("partner-config-sign-in")).toBeNull()
    expect(global.fetch).not.toHaveBeenCalled()
  })

  it("keeps the header's height in a CSS variable for the sticky toolbar", () => {
    let resized: (entries: Array<{ target: Element }>) => void = () => undefined
    const observer = { observe: jest.fn(), disconnect: jest.fn() }
    window.ResizeObserver = jest.fn(callback => { resized = callback; return observer }) as any
    const { unmount } = renderApp()
    const header = screen.getByRole("banner")
    expect(observer.observe).toHaveBeenCalledWith(header)
    jest.spyOn(header, "getBoundingClientRect").mockReturnValue({ height: 80 } as DOMRect)
    resized([{ target: header }])
    expect(document.documentElement.style.getPropertyValue(kHeaderHeightProperty)).toBe("80px")
    unmount()
    expect(observer.disconnect).toHaveBeenCalled()
  })

  it("signs in through the environment's portal, keeping the picked config for the return", async () => {
    goTo(`/partner-config.html?config=${kZebra.id}`)
    renderApp()
    await userEvent.click(await screen.findByTestId("partner-config-sign-in"))
    const url = new URL(assign.mock.calls[0][0])
    expect(url.origin).toBe("https://learn.portal.staging.concord.org")
    const state = sessionStorage.getItem(kStateKey)
    expect(state).toBeTruthy()
    expect(url.searchParams.get("state")).toBe(state)
    expect(sessionStorage.getItem(kReturnConfigKey)).toBe(kZebra.id)
  })

  it("forgets a config kept from an earlier sign-in when signing in without one", async () => {
    sessionStorage.setItem(kReturnConfigKey, kZebra.id)
    renderApp()
    await userEvent.click(await screen.findByTestId("partner-config-sign-in"))
    expect(sessionStorage.getItem(kReturnConfigKey)).toBeNull()
  })

  it("reaches the picker for an admin, restores the picked config and clears the reply from the address", async () => {
    sessionStorage.setItem(kReturnConfigKey, kZebra.id)
    await signedIn()
    expect(window.location.hash).toBe("")
    expect(window.location.search).toBe(`?config=${kZebra.id}`)
    expect(picker()).toHaveValue(kZebra.id)
    expect(await screen.findByTestId("partner-config-id")).toHaveTextContent(kZebra.id)
    expect(sessionStorage.getItem(kReturnConfigKey)).toBeNull()
  })

  it("keeps the picked config in the address when the portal answers with an error", async () => {
    sessionStorage.setItem(kStateKey, "s1")
    sessionStorage.setItem(kReturnConfigKey, kZebra.id)
    goTo("/partner-config.html#error=access_denied&state=s1")
    renderApp()
    expect(await screen.findByRole("alert")).toHaveTextContent("The portal didn't sign you in (access_denied).")
    expect(window.location.search).toBe(`?config=${kZebra.id}`)
  })

  it("ignores a malformed config id", async () => {
    await signedIn([kApple], "?config=bad")
    expect(screen.queryByText(/isn't one of your configs/)).toBeNull()
    expect(screen.getByText("Pick a config from the list above, or make a new one.")).toBeInTheDocument()
  })

  it("tells a user who isn't an admin that the page is for admins", async () => {
    userAnswer = { body: { extra: { roles: ["author"] } } }
    returnFromPortal()
    renderApp()
    expect(await screen.findByText("This page is for Concord portal admins only.")).toBeInTheDocument()
    expect(screen.queryByTestId("partner-config-picker")).toBeNull()
  })

  it("refuses a reply to a sign-in this tab didn't start", async () => {
    sessionStorage.setItem(kStateKey, "other")
    goTo("/partner-config.html#access_token=t1&state=s1")
    renderApp()
    expect(await screen.findByRole("alert"))
      .toHaveTextContent("That sign-in wasn't started from this page. Please sign in again.")
    expect(screen.getByTestId("partner-config-sign-in")).toBeInTheDocument()
    expect(window.location.hash).toBe("")
  })

  it("says the sign-in expired when the portal answers the user check with its sign-in page", async () => {
    userAnswer = { notJson: true }
    returnFromPortal()
    renderApp()
    expect(await screen.findByRole("alert")).toHaveTextContent("Your sign-in has expired. Please sign in again.")
    expect(screen.getByTestId("partner-config-sign-in")).toBeInTheDocument()
  })

  it("signs the author out when the portal later refuses the access token", async () => {
    jwtAnswer = { status: 400 }
    mockService.list.mockResolvedValue([kApple])
    returnFromPortal()
    renderApp()
    expect(await screen.findByRole("alert")).toHaveTextContent("Your sign-in has expired. Please sign in again.")
    expect(screen.getByTestId("partner-config-sign-in")).toBeInTheDocument()
  })

  it("signs the author out when the portal refuses the access token while they work", async () => {
    mockService.rename.mockResolvedValue(undefined)
    mockService.saveSettings.mockResolvedValue(undefined)
    await signedIn()
    await userEvent.selectOptions(picker(), "Apple")
    await screen.findByTestId("partner-config-name")
    jwtAnswer = { status: 401 }
    await userEvent.type(screen.getByTestId("partner-config-name"), " 2")
    await userEvent.click(screen.getByTestId("partner-config-save"))
    expect(await screen.findByTestId("partner-config-sign-in")).toBeInTheDocument()
    expect(screen.getByRole("alert")).toHaveTextContent("Your sign-in has expired. Please sign in again.")
    expect(screen.getByRole("status")).toBeEmptyDOMElement()
  })

  it("shows only the expiry message when the portal refuses the access token loading the configs", async () => {
    jwtAnswer = { status: 400 }
    mockService.list.mockResolvedValue([kApple])
    returnFromPortal()
    renderApp()
    await screen.findByTestId("partner-config-sign-in")
    await waitFor(() => expect(screen.getByRole("status")).toBeEmptyDOMElement())
    expect(screen.queryByText(/Loading your configs failed/)).toBeNull()
  })

  it("signs the author out when the portal later answers with its sign-in page", async () => {
    jwtAnswer = { notJson: true }
    mockService.list.mockResolvedValue([kApple])
    returnFromPortal()
    renderApp()
    expect(await screen.findByRole("alert")).toHaveTextContent("Your sign-in has expired. Please sign in again.")
  })

  it("says the account check failed, not that the sign-in expired, when the portal answers 500", async () => {
    userAnswer = { status: 500 }
    returnFromPortal()
    renderApp()
    expect(await screen.findByRole("alert"))
      .toHaveTextContent("Checking your portal account failed: The portal answered 500.")
    expect(screen.getByTestId("partner-config-sign-in")).toBeInTheDocument()
  })

  it.each([
    ["a network error", { fail: true }, "Failed to fetch"],
    ["a 500", { status: 500 }, "The portal answered 500"]
  ])("keeps the author signed in when the JWT request fails with %s, failing only the action", async (
    _case, failure, text
  ) => {
    jwtAnswer = failure
    mockService.list.mockResolvedValue([kApple])
    returnFromPortal()
    renderApp()
    expect(await screen.findByText(`Loading your configs failed: ${text}.`)).toBeInTheDocument()
    expect(screen.queryByTestId("partner-config-sign-in")).toBeNull()
  })

  it("shows that the configs are loading, without a picker", async () => {
    mockService.list.mockReturnValue(new Promise(() => undefined))
    returnFromPortal()
    renderApp()
    expect(await screen.findByText("Loading your configs…")).toBeInTheDocument()
    expect(screen.queryByTestId("partner-config-picker")).toBeNull()
  })

  it("shows only the error when the configs fail to load", async () => {
    mockService.list.mockRejectedValue(new Error("The token service answered 500."))
    returnFromPortal()
    renderApp()
    expect(await screen.findByText("Loading your configs failed: The token service answered 500."))
      .toBeInTheDocument()
    expect(screen.queryByText("You don't have any partner configs yet.")).toBeNull()
    expect(screen.queryByText("Loading your configs…")).toBeNull()
  })

  it("offers New config when the author has no configs", async () => {
    await signedIn([])
    expect(screen.getByText("You don't have any partner configs yet.")).toBeInTheDocument()
    await userEvent.click(screen.getByTestId("partner-config-empty-new"))
    expect(screen.getByRole("heading", { name: "New config" })).toBeInTheDocument()
  })

  it("opens New config with nothing picked without adding a history entry", async () => {
    await signedIn([])
    const entries = window.history.length
    await userEvent.click(screen.getByTestId("partner-config-empty-new"))
    expect(screen.getByRole("heading", { name: "New config" })).toBeInTheDocument()
    expect(window.history.length).toBe(entries)
  })

  it("closes the New config form when Back reaches an entry with no config", async () => {
    window.history.pushState(null, "", "/partner-config.html")
    await signedIn([])
    await userEvent.click(screen.getByTestId("partner-config-empty-new"))
    await goBack()
    await waitFor(() => expect(screen.queryByRole("heading", { name: "New config" })).toBeNull())
    expect(screen.getByText("You don't have any partner configs yet.")).toBeInTheDocument()
  })

  it("asks the author to pick when there are configs and none is picked", async () => {
    await signedIn()
    expect(screen.getByText("Pick a config from the list above, or make a new one.")).toBeInTheDocument()
  })

  it("says so, and clears the address, for a config that isn't one of the author's", async () => {
    await signedIn([kApple], `?config=${kZebra.id}`)
    expect(screen.getByText(`Config ${kZebra.id} isn't one of your configs.`)).toBeInTheDocument()
    expect(window.location.search).toBe("")
  })

  it("records each pick in the address, and Back returns to the previous one", async () => {
    await signedIn()
    await userEvent.selectOptions(picker(), "Apple")
    expect(window.location.search).toBe(`?config=${kApple.id}`)
    await userEvent.selectOptions(picker(), "Zebra")
    expect(window.location.search).toBe(`?config=${kZebra.id}`)
    await goBack()
    await waitFor(() => expect(picker()).toHaveValue(kApple.id))
  })

  it("stays on a config with unsaved changes when the author cancels leaving it by Back", async () => {
    await signedIn()
    await userEvent.selectOptions(picker(), "Apple")
    await userEvent.selectOptions(picker(), "Zebra")
    await userEvent.click(await screen.findByTestId("partner-config-setting-hide-plugins"))
    jest.spyOn(window, "confirm").mockReturnValue(false)
    await goBack()
    await waitFor(() => expect(window.location.search).toBe(`?config=${kZebra.id}`))
    expect(window.confirm).toHaveBeenCalled()
    expect(picker()).toHaveValue(kZebra.id)
  })

  it("shows the config the address names when Forward comes while Back waits to discard an upload", async () => {
    let finishDelete: () => void = () => undefined
    mockService.uploadLogo.mockResolvedValue("pending.png")
    mockService.deleteFile.mockImplementation(() => new Promise<void>(resolve => { finishDelete = resolve }))
    jest.spyOn(window, "confirm").mockReturnValue(true)
    await signedIn()
    await userEvent.selectOptions(picker(), "Apple")
    await userEvent.selectOptions(picker(), "Zebra")
    await userEvent.upload(await screen.findByTestId("partner-config-setting-partner-logo-file"),
      new File(["x"], "logo.png", { type: "image/png" }))
    await screen.findByTestId("partner-config-setting-partner-logo-preview")
    await goBack()
    await goForward()
    expect(window.location.search).toBe(`?config=${kZebra.id}`)
    await act(async () => finishDelete())
    await waitFor(() => expect(picker()).toHaveValue(kApple.id))
    expect(window.location.search).toBe(`?config=${kApple.id}`)
  })

  it("offers to load the configs again after a failure", async () => {
    mockService.list.mockRejectedValueOnce(new Error("Service Unavailable")).mockResolvedValue([kApple])
    returnFromPortal()
    renderApp()
    expect(await screen.findByText("Loading your configs failed: Service Unavailable.")).toBeInTheDocument()
    await userEvent.click(screen.getByTestId("partner-config-retry-list"))
    expect(await screen.findByTestId("partner-config-picker")).toBeInTheDocument()
    expect(screen.getByTestId("partner-config-message")).toBeEmptyDOMElement()
    expect(screen.queryByTestId("partner-config-retry-list")).toBeNull()
  })

  it("says so when Back reaches a config deleted since", async () => {
    mockService.remove.mockResolvedValue(undefined)
    jest.spyOn(window, "confirm").mockReturnValue(true)
    await signedIn()
    await userEvent.selectOptions(picker(), "Zebra")
    await userEvent.selectOptions(picker(), "Apple")
    await userEvent.selectOptions(picker(), "Zebra")
    await userEvent.click(await screen.findByTestId("partner-config-delete"))
    expect(await screen.findByText("Deleted \"Zebra\".")).toBeInTheDocument()
    expect(window.location.search).toBe("")
    await goBack()
    await waitFor(() => expect(picker()).toHaveValue(kApple.id))
    await goBack()
    expect(await screen.findByText(`Config ${kZebra.id} isn't one of your configs.`)).toBeInTheDocument()
    expect(window.location.search).toBe("")
  })

  it("re-sorts the dropdown after a rename", async () => {
    mockService.rename.mockResolvedValue(undefined)
    mockService.saveSettings.mockResolvedValue(undefined)
    await signedIn()
    await userEvent.selectOptions(picker(), "Apple")
    const name = await screen.findByTestId("partner-config-name")
    await userEvent.clear(name)
    await userEvent.type(name, "Zulu")
    await userEvent.click(screen.getByTestId("partner-config-save"))
    await waitFor(() => expect(screen.getAllByRole("option").map(option => option.textContent))
      .toEqual(["Pick a config…", "Zebra", "Zulu"]))
  })

  it("stays on a config with unsaved changes when the author cancels picking another", async () => {
    await signedIn()
    await userEvent.selectOptions(picker(), "Apple")
    await userEvent.click(await screen.findByTestId("partner-config-setting-hide-plugins"))
    jest.spyOn(window, "confirm").mockReturnValue(false)
    await userEvent.selectOptions(picker(), "Zebra")
    expect(window.confirm).toHaveBeenCalled()
    expect(picker()).toHaveValue(kApple.id)
    expect(window.location.search).toBe(`?config=${kApple.id}`)
  })

  it("stays on a config with unsaved changes when the author cancels New config", async () => {
    await signedIn()
    await userEvent.selectOptions(picker(), "Apple")
    await userEvent.click(await screen.findByTestId("partner-config-setting-hide-plugins"))
    jest.spyOn(window, "confirm").mockReturnValue(false)
    await userEvent.click(screen.getByTestId("partner-config-new"))
    expect(window.confirm).toHaveBeenCalled()
    expect(screen.queryByTestId("partner-config-new-name")).toBeNull()
  })

  it("stays on the config the author moved to when a duplicate finishes", async () => {
    let finish: (value: unknown) => void = () => undefined
    mockService.duplicate.mockReturnValue(new Promise(resolve => { finish = resolve }))
    await signedIn()
    await userEvent.selectOptions(picker(), "Apple")
    await userEvent.click(await screen.findByTestId("partner-config-duplicate"))
    await userEvent.selectOptions(picker(), "Zebra")
    await userEvent.click(await screen.findByTestId("partner-config-setting-hide-plugins"))
    await act(async () => finish({ copy: { ...kApple, id: "CCCCCCCCCCCCCCCCCCCC", name: "Copy" }, logoFailed: false }))
    expect(picker()).toHaveValue(kZebra.id)
    expect(screen.getByTestId("partner-config-unsaved")).toBeInTheDocument()
    expect(screen.getAllByRole("option").map(option => option.textContent)).toContain("Copy")
  })

  it("stays on the config the author moved to when a delete finishes", async () => {
    let finish: () => void = () => undefined
    mockService.remove.mockReturnValue(new Promise<void>(resolve => { finish = resolve }))
    jest.spyOn(window, "confirm").mockReturnValue(true)
    await signedIn()
    await userEvent.selectOptions(picker(), "Apple")
    await userEvent.click(await screen.findByTestId("partner-config-delete"))
    await userEvent.selectOptions(picker(), "Zebra")
    await act(async () => finish())
    expect(picker()).toHaveValue(kZebra.id)
    expect(window.location.search).toBe(`?config=${kZebra.id}`)
    expect(screen.getAllByRole("option").map(option => option.textContent)).not.toContain("Apple")
  })

  it("stays on the config the author moved to when a rename finishes", async () => {
    let finish: () => void = () => undefined
    mockService.rename.mockReturnValue(new Promise<void>(resolve => { finish = resolve }))
    mockService.saveSettings.mockResolvedValue(undefined)
    await signedIn()
    await userEvent.selectOptions(picker(), "Apple")
    await userEvent.type(await screen.findByTestId("partner-config-name"), " 2")
    await userEvent.click(screen.getByTestId("partner-config-save"))
    jest.spyOn(window, "confirm").mockReturnValue(true)
    await userEvent.selectOptions(picker(), "Zebra")
    await act(async () => finish())
    expect(picker()).toHaveValue(kZebra.id)
    expect(screen.getAllByRole("option").map(option => option.textContent)).toContain("Apple 2")
  })

  it("stays where the author went when a create finishes after they left the form", async () => {
    let finish: (value: unknown) => void = () => undefined
    mockService.create.mockReturnValue(new Promise(resolve => { finish = resolve }))
    await signedIn()
    await userEvent.click(screen.getByTestId("partner-config-new"))
    await userEvent.type(screen.getByTestId("partner-config-new-name"), "Banana")
    await userEvent.type(screen.getByTestId("partner-config-new-description"), "Banana's config")
    await userEvent.click(screen.getByTestId("partner-config-create"))
    jest.spyOn(window, "confirm")
    await userEvent.selectOptions(picker(), "Zebra")
    expect(window.confirm).not.toHaveBeenCalled()
    await act(async () => finish({ id: "CCCCCCCCCCCCCCCCCCCC", name: "Banana", description: "Banana's config" }))
    expect(picker()).toHaveValue(kZebra.id)
    expect(screen.getAllByRole("option").map(option => option.textContent)).toContain("Banana")
  })

  it("reports a create that fails after the author left the form, naming it", async () => {
    let fail: (error: Error) => void = () => undefined
    mockService.create.mockReturnValue(new Promise((_, reject) => { fail = reject }))
    await signedIn()
    await userEvent.click(screen.getByTestId("partner-config-new"))
    await userEvent.type(screen.getByTestId("partner-config-new-name"), "Banana")
    await userEvent.type(screen.getByTestId("partner-config-new-description"), "Banana's config")
    await userEvent.click(screen.getByTestId("partner-config-create"))
    await userEvent.selectOptions(picker(), "Zebra")
    await act(async () => fail(new Error("The portal answered 500.")))
    expect(screen.getByTestId("partner-config-message")).toHaveTextContent(
      'Creating "Banana" failed: The portal answered 500. Reload the page before trying again, in case it was created.')
  })

  it("leaves a create failure on a form still showing to the form", async () => {
    mockService.create.mockRejectedValue(new Error("The portal answered 500."))
    await signedIn()
    await userEvent.click(screen.getByTestId("partner-config-new"))
    await userEvent.type(screen.getByTestId("partner-config-new-name"), "Banana")
    await userEvent.type(screen.getByTestId("partner-config-new-description"), "Banana's config")
    await userEvent.click(screen.getByTestId("partner-config-create"))
    expect(await screen.findByRole("alert")).toHaveTextContent("Creating the config failed")
    expect(screen.getByTestId("partner-config-message")).toBeEmptyDOMElement()
  })

  it("keeps a new New config form when a create from an earlier one finishes", async () => {
    let finish: (value: unknown) => void = () => undefined
    mockService.create.mockReturnValue(new Promise(resolve => { finish = resolve }))
    await signedIn()
    await userEvent.click(screen.getByTestId("partner-config-new"))
    await userEvent.type(screen.getByTestId("partner-config-new-name"), "Banana")
    await userEvent.type(screen.getByTestId("partner-config-new-description"), "Banana's config")
    await userEvent.click(screen.getByTestId("partner-config-create"))
    await userEvent.click(screen.getByTestId("partner-config-create-cancel"))
    await userEvent.click(screen.getByTestId("partner-config-new"))
    await userEvent.type(screen.getByTestId("partner-config-new-name"), "Cherry")
    await act(async () => finish({ id: "CCCCCCCCCCCCCCCCCCCC", name: "Banana", description: "Banana's config" }))
    expect(screen.getByTestId("partner-config-new-name")).toHaveValue("Cherry")
    expect(screen.getAllByRole("option").map(option => option.textContent)).toContain("Banana")
  })

  it("keeps the author's new changes when a duplicate started on an earlier visit to the config finishes",
    async () => {
      let finish: (value: unknown) => void = () => undefined
      mockService.duplicate.mockReturnValue(new Promise(resolve => { finish = resolve }))
      await signedIn()
      await userEvent.selectOptions(picker(), "Apple")
      await userEvent.click(await screen.findByTestId("partner-config-duplicate"))
      await userEvent.selectOptions(picker(), "Zebra")
      await screen.findByTestId("partner-config-id")
      await userEvent.selectOptions(picker(), "Apple")
      await userEvent.click(await screen.findByTestId("partner-config-setting-hide-plugins"))
      const copy = { ...kApple, id: "CCCCCCCCCCCCCCCCCCCC", name: "Copy" }
      await act(async () => finish({ copy, logoFailed: false }))
      expect(picker()).toHaveValue(kApple.id)
      expect(screen.getByTestId("partner-config-unsaved")).toBeInTheDocument()
    })

  it("loads a config only once a save from an earlier visit to it has finished", async () => {
    let finish: () => void = () => undefined
    mockService.saveSettings.mockReturnValueOnce(new Promise<void>(resolve => { finish = resolve }))
    jest.spyOn(window, "confirm").mockReturnValue(true)
    await signedIn()
    await userEvent.selectOptions(picker(), "Apple")
    await userEvent.click(await screen.findByTestId("partner-config-setting-hide-plugins"))
    await userEvent.click(screen.getByTestId("partner-config-save"))
    await userEvent.selectOptions(picker(), "Zebra")
    await screen.findByTestId("partner-config-id")
    mockService.load.mockClear()
    await userEvent.selectOptions(picker(), "Apple")
    expect(screen.getByText("Loading…")).toBeInTheDocument()
    expect(mockService.load).not.toHaveBeenCalled()
    await act(async () => finish())
    expect(await screen.findByTestId("partner-config-id")).toHaveTextContent(kApple.id)
    expect(mockService.load).toHaveBeenCalledWith(kApple.id)
  })

  it("records a duplicate as a new history entry", async () => {
    mockService.duplicate.mockResolvedValue({ copy: { ...kApple, id: "CCCCCCCCCCCCCCCCCCCC", name: "Copy" },
      logoFailed: false })
    await signedIn()
    await userEvent.selectOptions(picker(), "Apple")
    await userEvent.click(await screen.findByTestId("partner-config-duplicate"))
    await screen.findByText("Duplicated.")
    expect(window.location.search).toBe("?config=CCCCCCCCCCCCCCCCCCCC")
    await goBack()
    await waitFor(() => expect(picker()).toHaveValue(kApple.id))
  })

  it("keeps the Duplicated message when the copy is renamed", async () => {
    const copy = { ...kApple, id: "CCCCCCCCCCCCCCCCCCCC", name: "Copy of Apple" }
    mockService.duplicate.mockResolvedValue({ copy, logoFailed: false })
    mockService.rename.mockResolvedValue(undefined)
    mockService.saveSettings.mockResolvedValue(undefined)
    await signedIn()
    await userEvent.selectOptions(picker(), "Apple")
    await userEvent.click(await screen.findByTestId("partner-config-duplicate"))
    expect(await screen.findByText("Duplicated.")).toBeInTheDocument()
    expect(window.location.search).toBe(`?config=${copy.id}`)
    const name = await screen.findByTestId("partner-config-name")
    await waitFor(() => expect(name).toHaveValue("Copy of Apple"))
    await userEvent.type(name, " 2")
    await userEvent.click(screen.getByTestId("partner-config-save"))
    await waitFor(() => expect(screen.getAllByRole("option").map(option => option.textContent))
      .toContain("Copy of Apple 2"))
    expect(screen.getByText("Duplicated.")).toBeInTheDocument()
  })

  it("clears the Duplicate and Delete messages on the next pick", async () => {
    mockService.duplicate.mockResolvedValue({ copy: { ...kApple, id: "CCCCCCCCCCCCCCCCCCCC", name: "Copy" },
      logoFailed: true })
    await signedIn()
    await userEvent.selectOptions(picker(), "Apple")
    await userEvent.click(await screen.findByTestId("partner-config-duplicate"))
    expect(await screen.findByText("Duplicated, but the logo couldn't be copied.")).toBeInTheDocument()
    await userEvent.selectOptions(picker(), "Zebra")
    expect(screen.queryByText("Duplicated, but the logo couldn't be copied.")).toBeNull()

    mockService.remove.mockResolvedValue(undefined)
    jest.spyOn(window, "confirm").mockReturnValue(true)
    await userEvent.click(await screen.findByTestId("partner-config-delete"))
    expect(await screen.findByText("Deleted \"Zebra\".")).toBeInTheDocument()
    await userEvent.selectOptions(picker(), "Apple")
    expect(screen.queryByText("Deleted \"Zebra\".")).toBeNull()
  })

  it("deletes an unsaved upload when the author duplicates past the unsaved-changes prompt", async () => {
    mockService.uploadLogo.mockResolvedValue("pending.png")
    mockService.duplicate.mockResolvedValue({ copy: { ...kApple, id: "CCCCCCCCCCCCCCCCCCCC", name: "Copy" },
      logoFailed: false })
    jest.spyOn(window, "confirm").mockReturnValue(true)
    await signedIn()
    await userEvent.selectOptions(picker(), "Apple")
    await userEvent.upload(await screen.findByTestId("partner-config-setting-partner-logo-file"),
      new File(["x"], "logo.png", { type: "image/png" }))
    await screen.findByTestId("partner-config-setting-partner-logo-preview")
    await userEvent.click(screen.getByTestId("partner-config-duplicate"))
    await screen.findByText("Duplicated.")
    expect(mockService.deleteFile).toHaveBeenCalledWith(expect.objectContaining({ id: kApple.id }), "pending.png")
  })

  it("opens a config whose create was running when New config was pressed again", async () => {
    let finish: (value: unknown) => void = () => undefined
    mockService.create.mockReturnValue(new Promise(resolve => { finish = resolve }))
    const confirm = jest.spyOn(window, "confirm")
    await signedIn()
    await userEvent.click(screen.getByTestId("partner-config-new"))
    await userEvent.type(screen.getByTestId("partner-config-new-name"), "Banana")
    await userEvent.type(screen.getByTestId("partner-config-new-description"), "Banana's config")
    await userEvent.click(screen.getByTestId("partner-config-create"))
    await userEvent.click(screen.getByTestId("partner-config-new"))
    expect(confirm).not.toHaveBeenCalled()
    await act(async () => finish({ id: "CCCCCCCCCCCCCCCCCCCC", name: "Banana", description: "Banana's config" }))
    expect(await screen.findByTestId("partner-config-id")).toHaveTextContent("CCCCCCCCCCCCCCCCCCCC")
    expect(mockService.create).toHaveBeenCalledTimes(1)
  })

  it("asks before leaving text typed in the New config form, but not on Cancel", async () => {
    const confirm = jest.spyOn(window, "confirm").mockReturnValue(false)
    await signedIn()
    await userEvent.click(screen.getByTestId("partner-config-new"))
    await userEvent.type(screen.getByTestId("partner-config-new-name"), "Banana")
    await userEvent.selectOptions(picker(), "Zebra")
    expect(confirm).toHaveBeenCalledWith("Leave the new config without creating it?")
    expect(screen.getByTestId("partner-config-new-name")).toHaveValue("Banana")
    confirm.mockClear()
    await userEvent.click(screen.getByTestId("partner-config-create-cancel"))
    expect(confirm).not.toHaveBeenCalled()
    expect(screen.queryByTestId("partner-config-new-panel")).toBeNull()
    await userEvent.selectOptions(picker(), "Zebra")
    expect(confirm).not.toHaveBeenCalled()
  })

  it("forgets the New config form's text once it closes, so a later pick doesn't ask", async () => {
    const created = { id: "CCCCCCCCCCCCCCCCCCCC", name: "Banana", description: "Banana's config" }
    mockService.create.mockResolvedValue(created)
    const confirm = jest.spyOn(window, "confirm")
    await signedIn()
    await userEvent.click(screen.getByTestId("partner-config-new"))
    await userEvent.type(screen.getByTestId("partner-config-new-name"), "Banana")
    await userEvent.type(screen.getByTestId("partner-config-new-description"), "Banana's config")
    await userEvent.click(screen.getByTestId("partner-config-create"))
    await screen.findByTestId("partner-config-id")
    await userEvent.selectOptions(picker(), "Zebra")
    expect(confirm).not.toHaveBeenCalled()
  })

  it("puts focus on the picker when Delete, Duplicate, Create or Cancel replaces what had it", async () => {
    const created = { id: "CCCCCCCCCCCCCCCCCCCC", name: "Banana", description: "Banana's config" }
    mockService.create.mockResolvedValue(created)
    mockService.duplicate.mockResolvedValue({ copy: { ...kApple, id: "DDDDDDDDDDDDDDDDDDDD", name: "Copy" },
      logoFailed: false })
    mockService.remove.mockResolvedValue(undefined)
    jest.spyOn(window, "confirm").mockReturnValue(true)
    await signedIn()
    await userEvent.click(screen.getByTestId("partner-config-new"))
    await userEvent.click(screen.getByTestId("partner-config-create-cancel"))
    expect(picker()).toHaveFocus()
    await userEvent.click(screen.getByTestId("partner-config-new"))
    await userEvent.type(screen.getByTestId("partner-config-new-name"), "Banana")
    await userEvent.type(screen.getByTestId("partner-config-new-description"), "Banana's config")
    await userEvent.click(screen.getByTestId("partner-config-create"))
    await screen.findByTestId("partner-config-id")
    expect(picker()).toHaveFocus()
    await userEvent.click(await screen.findByTestId("partner-config-duplicate"))
    await screen.findByText("Duplicated.")
    expect(picker()).toHaveFocus()
    await userEvent.click(await screen.findByTestId("partner-config-delete"))
    await screen.findByText("Deleted \"Copy\".")
    expect(picker()).toHaveFocus()
  })

  it("reports a save that fails after the author has left the config, naming it", async () => {
    let fail: (error: Error) => void = () => undefined
    mockService.saveSettings.mockReturnValue(new Promise((_, reject) => { fail = reject }))
    jest.spyOn(window, "confirm").mockReturnValue(true)
    await signedIn()
    await userEvent.selectOptions(picker(), "Apple")
    await userEvent.click(await screen.findByTestId("partner-config-setting-hide-plugins"))
    await userEvent.click(screen.getByTestId("partner-config-save"))
    await userEvent.selectOptions(picker(), "Zebra")
    await act(async () => fail(new Error("Access Denied.")))
    expect(screen.getByTestId("partner-config-message")).toHaveTextContent('Saving "Apple" failed: Access Denied.')
    expect(picker()).toHaveValue(kZebra.id)
  })

  it("reports a duplicate that fails after the author has left the config, naming it", async () => {
    let fail: (error: Error) => void = () => undefined
    mockService.duplicate.mockReturnValue(new Promise((_, reject) => { fail = reject }))
    await signedIn()
    await userEvent.selectOptions(picker(), "Apple")
    await userEvent.click(await screen.findByTestId("partner-config-duplicate"))
    await userEvent.selectOptions(picker(), "Zebra")
    await act(async () => fail(new Error("The portal answered 500.")))
    expect(screen.getByTestId("partner-config-message")).toHaveTextContent(
      'Duplicating "Apple" failed: The portal answered 500. Reload the page before trying again')
  })

  it("creates a config and picks it", async () => {
    const created = { id: "CCCCCCCCCCCCCCCCCCCC", name: "Banana", description: "Banana's config" }
    mockService.create.mockResolvedValue(created)
    await signedIn()
    await userEvent.click(screen.getByTestId("partner-config-new"))
    await userEvent.type(screen.getByTestId("partner-config-new-name"), "Banana")
    await userEvent.type(screen.getByTestId("partner-config-new-description"), "Banana's config")
    await userEvent.click(screen.getByTestId("partner-config-create"))
    expect(await screen.findByTestId("partner-config-id")).toHaveTextContent(created.id)
    expect(window.location.search).toBe(`?config=${created.id}`)
    expect(screen.getAllByRole("option").map(option => option.textContent))
      .toEqual(["Pick a config…", "Apple", "Banana", "Zebra"])
    await goBack()
    expect(window.location.search).toBe("")
  })
})
