import { setUrlParams } from "../../utilities/url-params"
import { isFeatureEnabled } from "../feature-flags/feature-flag-manager"
import { loadPartnerConfig, startPartnerConfigLoad } from "./partner-config"
import { kPartnerConfigLocations, kPartnerConfigTimeout, PartnerConfigId } from "./partner-environment"
import { getPartnerSetting, partnerSettings } from "./partner-settings"

const kId = "QrXXPTPCttyaWzII6app" as PartnerConfigId
const kUrl = `${kPartnerConfigLocations.staging}${kId}/config.json`

const originalFetch = global.fetch
let fetchMock: jest.Mock

interface IResponseOptions {
  ok?: boolean
  status?: number
  delay?: number
}

/*
 * Installs a fetch that answers with `body` after `delay` ms, or rejects with an AbortError when the
 * request's signal aborts first, as a real fetch does. `json()` throws when `body` is an Error.
 */
function respondWith(body: unknown, { ok = true, status = 200, delay = 0 }: IResponseOptions = {}) {
  fetchMock = jest.fn((_url: string, init?: RequestInit) => new Promise((resolve, reject) => {
    const timer = setTimeout(() => resolve({
      ok,
      status,
      json: () => body instanceof Error ? Promise.reject(body) : Promise.resolve(body)
    }), delay)
    init?.signal?.addEventListener("abort", () => {
      clearTimeout(timer)
      reject(new DOMException("The operation was aborted.", "AbortError"))
    })
  }))
  global.fetch = fetchMock
}

function rejectWith(error: Error) {
  fetchMock = jest.fn(() => Promise.reject(error))
  global.fetch = fetchMock
}

let warnSpy: jest.SpyInstance

beforeEach(() => {
  warnSpy = jest.spyOn(console, "warn").mockImplementation(() => undefined)
})

afterEach(() => {
  global.fetch = originalFetch
  partnerSettings.setSettings({})
  warnSpy.mockRestore()
})

function expectWarning(reason: string) {
  expect(warnSpy).toHaveBeenCalledTimes(1)
  expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining(kId))
  expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining(reason))
}

describe("loadPartnerConfig", () => {
  beforeEach(() => {
    jest.useFakeTimers()
  })
  afterEach(() => {
    jest.useRealTimers()
  })

  async function load() {
    const loading = loadPartnerConfig(kId, kUrl)
    await jest.runAllTimersAsync()
    await loading
  }

  it("fetches the config without a cached copy and applies its valid settings with its id", async () => {
    respondWith({
      version: 1,
      settings: {
        partnerName: "Example", hideShare: "yes", hidePlugins: true, combineDateTime: true, notASetting: 1
      }
    })
    await load()

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledWith(kUrl, expect.objectContaining({ cache: "no-cache" }))
    expect(getPartnerSetting("partnerName")).toBe("Example")
    expect(getPartnerSetting("hidePlugins")).toBe(true)
    expect(getPartnerSetting("hideShare")).toBeUndefined()
    expect(isFeatureEnabled("combineDateTime")).toBe(false)
    expect(partnerSettings.configId).toBe(kId)
    expect(warnSpy).not.toHaveBeenCalled()
  })

  it.each([
    ["a 404", undefined, { ok: false, status: 404 }, "status 404"],
    ["a 403 with a valid config", { version: 1, settings: { hidePlugins: true } }, { ok: false, status: 403 },
      "status 403"],
    ["malformed JSON", new SyntaxError("Unexpected token"), {}, "Unexpected token"],
    ["version 2", { version: 2, settings: { hidePlugins: true } }, {}, "version"],
    ["a flags key in place of settings", { version: 1, flags: { hidePlugins: true } }, {}, "settings"]
  ])("applies nothing for %s, with a warning", async (_label, body, options, reason) => {
    respondWith(body, options)
    await load()
    expect(getPartnerSetting("hidePlugins")).toBeUndefined()
    expect(partnerSettings.configId).toBeUndefined()
    expectWarning(reason)
  })

  it("applies nothing for a network error", async () => {
    rejectWith(new TypeError("Failed to fetch"))
    await load()
    expect(partnerSettings.configId).toBeUndefined()
    expectWarning("Failed to fetch")
  })

  it("settles at the timeout and ignores a config that arrives later", async () => {
    respondWith({ version: 1, settings: { hidePlugins: true } }, { delay: kPartnerConfigTimeout + 1000 })
    let settled = false
    void loadPartnerConfig(kId, kUrl).then(() => { settled = true })

    await jest.advanceTimersByTimeAsync(kPartnerConfigTimeout - 1)
    expect(settled).toBe(false)
    await jest.advanceTimersByTimeAsync(1)
    expect(settled).toBe(true)
    await jest.runAllTimersAsync()
    expect(getPartnerSetting("hidePlugins")).toBeUndefined()
    expect(partnerSettings.configId).toBeUndefined()
    expectWarning(`no response within ${kPartnerConfigTimeout} ms`)
  })

  it("ignores a config whose body finishes reading after the deadline but before the abort runs", async () => {
    const start = performance.now()
    const now = jest.spyOn(performance, "now").mockReturnValue(start)
    fetchMock = jest.fn(() => Promise.resolve({
      ok: true,
      json: () => {
        now.mockReturnValue(start + kPartnerConfigTimeout)
        return Promise.resolve({ version: 1, settings: { hidePlugins: true } })
      }
    }))
    global.fetch = fetchMock

    await loadPartnerConfig(kId, kUrl)
    now.mockRestore()

    expect(getPartnerSetting("hidePlugins")).toBeUndefined()
    expect(partnerSettings.configId).toBeUndefined()
    expectWarning(`no response within ${kPartnerConfigTimeout} ms`)
  })
})

describe("startPartnerConfigLoad", () => {
  const kStaging = { hostname: "localhost", pathname: "/" }

  beforeEach(() => {
    respondWith({ version: 1, settings: { hidePlugins: true } })
  })

  it.each([
    ["absent", undefined],
    ["empty", ""],
    ["null", null],
    ["repeated", [kId, kId]],
    ["19 characters", kId.slice(1)],
    ["21 characters", `${kId}a`],
    ["a trailing -", `${kId.slice(1)}-`],
    ["a trailing /", `${kId.slice(1)}/`],
    ["a leading space", ` ${kId.slice(1)}`]
  ])("makes no request when partner is %s", (_label, partner) => {
    expect(startPartnerConfigLoad(partner, kStaging)).toBeUndefined()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it.each([
    ["production", "codap.concord.org", "/app/"],
    ["staging", "codap.concord.org", "/app/branch/main/"]
  ] as const)("reads the %s location for %s%s", async (environment, hostname, pathname) => {
    await startPartnerConfigLoad(kId, { hostname, pathname })
    expect(fetchMock).toHaveBeenCalledWith(
      `${kPartnerConfigLocations[environment]}${kId}/config.json`, expect.anything())
  })

  describe("with feature flags in the url", () => {
    afterEach(() => {
      setUrlParams("")
    })

    it("leaves url feature flags and partner settings each in force", async () => {
      setUrlParams(`?partner=${kId}&features=combineDateTime`)
      await startPartnerConfigLoad(undefined, kStaging)
      expect(isFeatureEnabled("combineDateTime")).toBe(true)
      expect(getPartnerSetting("hidePlugins")).toBe(true)
    })
  })
})
