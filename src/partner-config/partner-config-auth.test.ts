import {
  FirebaseJwtSource, getPortalAuthorizeUrl, isPortalAdmin, PortalRefusedError, startSignIn, takeSignInReply
} from "./partner-config-auth"

const kStateKey = "partner-config-sign-in-state"
const originalFetch = global.fetch

function respond(body: unknown, init: { ok?: boolean, status?: number, notJson?: boolean } = {}) {
  const { ok = true, status = 200, notJson = false } = init
  return jest.fn(() => Promise.resolve({
    ok, status,
    json: () => notJson ? Promise.reject(new SyntaxError("Unexpected token <")) : Promise.resolve(body)
  })) as jest.Mock
}

// a token whose payload carries `exp` (in seconds), as the portal's do
function jwtExpiringAt(expMs: number) {
  const encode = (value: unknown) => btoa(JSON.stringify(value)).replace(/\+/g, "-").replace(/\//g, "_")
    .replace(/=+$/, "")
  return `${encode({ alg: "RS256" })}.${encode({ exp: expMs / 1000, uid: "u" })}.signature`
}

afterEach(() => {
  global.fetch = originalFetch
  sessionStorage.clear()
})

describe("getPortalAuthorizeUrl", () => {
  const location = { origin: "https://codap.concord.org", pathname: "/app/partner-config/" }

  it.each([
    ["production", "https://learn.concord.org/auth/oauth_authorize"],
    ["staging", "https://learn.portal.staging.concord.org/auth/oauth_authorize"]
  ] as const)("asks the %s portal for a token", (environment, endpoint) => {
    const url = new URL(getPortalAuthorizeUrl(environment, location, "s1"))
    expect(`${url.origin}${url.pathname}`).toBe(endpoint)
    expect(Object.fromEntries(url.searchParams)).toEqual({
      client_id: "codap-partner-config",
      redirect_uri: "https://codap.concord.org/app/partner-config/",
      response_type: "token",
      state: "s1"
    })
  })
})

describe("startSignIn", () => {
  it("stores a state and goes to the portal with it, leaving the page's query out of the redirect", () => {
    const assign = jest.fn()
    const location = {
      origin: "http://localhost:8080", pathname: "/partner-config.html", search: "?config=x", assign
    } as unknown as Location
    startSignIn("staging", location, sessionStorage)
    const state = sessionStorage.getItem(kStateKey)
    expect(state).toBeTruthy()
    const url = new URL(assign.mock.calls[0][0])
    expect(url.searchParams.get("state")).toBe(state)
    expect(url.searchParams.get("redirect_uri")).toBe("http://localhost:8080/partner-config.html")
  })
})

describe("takeSignInReply", () => {
  const replaceState = jest.fn()
  const at = (hash: string) => ({ hash, pathname: "/partner-config.html", search: "?config=x" })

  beforeEach(() => replaceState.mockClear())

  it("returns nothing and leaves the address alone when there is no reply", () => {
    sessionStorage.setItem(kStateKey, "s1")
    expect(takeSignInReply(at(""), { replaceState }, sessionStorage)).toBeUndefined()
    expect(takeSignInReply(at("#section"), { replaceState }, sessionStorage)).toBeUndefined()
    expect(replaceState).not.toHaveBeenCalled()
    expect(sessionStorage.getItem(kStateKey)).toBe("s1")
  })

  it("returns the token of a reply to this tab's sign-in, and removes it from the address", () => {
    sessionStorage.setItem(kStateKey, "s1")
    const reply = takeSignInReply(at("#access_token=t1&token_type=bearer&state=s1"), { replaceState }, sessionStorage)
    expect(reply).toEqual({ accessToken: "t1" })
    expect(replaceState).toHaveBeenCalledWith(null, "", "/partner-config.html?config=x")
    expect(sessionStorage.getItem(kStateKey)).toBeNull()
  })

  it("refuses a reply whose state doesn't match, and still cleans the address", () => {
    sessionStorage.setItem(kStateKey, "s1")
    const reply = takeSignInReply(at("#access_token=t1&state=other"), { replaceState }, sessionStorage)
    expect(reply).toEqual({ error: "That sign-in wasn't started from this page. Please sign in again." })
    expect(replaceState).toHaveBeenCalledWith(null, "", "/partner-config.html?config=x")
    expect(sessionStorage.getItem(kStateKey)).toBeNull()
  })

  it("refuses a reply when this tab started no sign-in", () => {
    const reply = takeSignInReply(at("#access_token=t1&state=s1"), { replaceState }, sessionStorage)
    expect(reply).toEqual({ error: "That sign-in wasn't started from this page. Please sign in again." })
  })

  it("reports the portal's error", () => {
    sessionStorage.setItem(kStateKey, "s1")
    const reply = takeSignInReply(at("#error=access_denied&state=s1"), { replaceState }, sessionStorage)
    expect(reply).toEqual({ error: "The portal didn't sign you in (access_denied)." })
  })

  it("reports a reply without a token", () => {
    sessionStorage.setItem(kStateKey, "s1")
    const reply = takeSignInReply(at("#access_token=&state=s1"), { replaceState }, sessionStorage)
    expect(reply).toEqual({ error: "The portal's reply had no access token." })
  })
})

describe("isPortalAdmin", () => {
  it("asks the environment's portal with the access token", async () => {
    global.fetch = respond({ extra: { roles: ["admin"] } })
    await isPortalAdmin("staging", "t1")
    expect(global.fetch).toHaveBeenCalledWith("https://learn.portal.staging.concord.org/auth/user",
      { headers: { Authorization: "Bearer t1" }, redirect: "manual" })
  })

  it("is true for an admin", async () => {
    global.fetch = respond({ extra: { roles: ["author", "admin"] } })
    await expect(isPortalAdmin("production", "t1")).resolves.toBe(true)
  })

  it("is false for other roles and for a user with no roles", async () => {
    global.fetch = respond({ extra: { roles: ["author"] } })
    await expect(isPortalAdmin("production", "t1")).resolves.toBe(false)
    global.fetch = respond({ id: 1 })
    await expect(isPortalAdmin("production", "t1")).resolves.toBe(false)
  })

  it("rejects with PortalRefusedError for a 400, 401 or 403 and a plain Error for a 5xx", async () => {
    for (const status of [400, 401, 403]) {
      global.fetch = respond({}, { ok: false, status })
      await expect(isPortalAdmin("production", "t1")).rejects.toBeInstanceOf(PortalRefusedError)
    }
    global.fetch = respond({}, { ok: false, status: 500 })
    const failure = isPortalAdmin("production", "t1")
    await expect(failure).rejects.toThrow("The portal answered 500.")
    await expect(failure).rejects.not.toBeInstanceOf(PortalRefusedError)
  })

  it("rejects with a plain Error for a 404 or 429, which don't refuse the token", async () => {
    for (const status of [404, 429]) {
      global.fetch = respond({}, { ok: false, status })
      const failure = isPortalAdmin("production", "t1")
      await expect(failure).rejects.toThrow(`The portal answered ${status}.`)
      await expect(failure).rejects.not.toBeInstanceOf(PortalRefusedError)
    }
  })

  it("rejects with PortalRefusedError when the portal redirects to its sign-in page", async () => {
    global.fetch = jest.fn(() => Promise.resolve({ type: "opaqueredirect", ok: false, status: 0 })) as jest.Mock
    await expect(isPortalAdmin("production", "t1")).rejects.toBeInstanceOf(PortalRefusedError)
  })

  it("rejects for an HTML body, as an expired token's sign-in page", async () => {
    global.fetch = respond(undefined, { notJson: true })
    await expect(isPortalAdmin("production", "t1")).rejects.toBeInstanceOf(PortalRefusedError)
  })

  it("passes on a body that failed to arrive as an ordinary failure", async () => {
    global.fetch = jest.fn(() => Promise.resolve({
      ok: true, status: 200, json: () => Promise.reject(new TypeError("network error"))
    })) as jest.Mock
    const failure = isPortalAdmin("production", "t1")
    await expect(failure).rejects.toThrow("network error")
    await expect(failure).rejects.not.toBeInstanceOf(PortalRefusedError)
  })
})

describe("FirebaseJwtSource", () => {
  const kNow = 1_800_000_000_000
  const kHour = 60 * 60 * 1000

  it("asks the portal for a token-service JWT", async () => {
    const jwt = jwtExpiringAt(kNow + kHour)
    global.fetch = respond({ token: jwt })
    await expect(new FirebaseJwtSource("production", "t1", () => kNow).get()).resolves.toBe(jwt)
    expect(global.fetch).toHaveBeenCalledWith(
      "https://learn.concord.org/api/v1/jwt/firebase?firebase_app=token-service",
      { headers: { Authorization: "Bearer t1" }, redirect: "manual" })
  })

  it("reuses a JWT while it is fresh and gets another a minute before it expires", async () => {
    let now = kNow
    const first = jwtExpiringAt(kNow + kHour)
    const second = jwtExpiringAt(kNow + 2 * kHour)
    global.fetch = jest.fn()
      .mockImplementationOnce(respond({ token: first }))
      .mockImplementationOnce(respond({ token: second }))
    const source = new FirebaseJwtSource("staging", "t1", () => now)
    await expect(source.get()).resolves.toBe(first)
    now = kNow + kHour - 61 * 1000
    await expect(source.get()).resolves.toBe(first)
    expect(global.fetch).toHaveBeenCalledTimes(1)
    now = kNow + kHour - 59 * 1000
    await expect(source.get()).resolves.toBe(second)
    await expect(source.get()).resolves.toBe(second)
    expect(global.fetch).toHaveBeenCalledTimes(2)
  })

  it("rejects when the portal gives no token", async () => {
    global.fetch = respond({})
    await expect(new FirebaseJwtSource("staging", "t1").get())
      .rejects.toThrow("The portal gave no token-service token.")
  })

  it("rejects with PortalRefusedError when the portal answers with its sign-in page", async () => {
    global.fetch = respond(undefined, { notJson: true })
    await expect(new FirebaseJwtSource("staging", "t1").get()).rejects.toBeInstanceOf(PortalRefusedError)
  })

  it("rejects with PortalRefusedError when the portal refuses the access token", async () => {
    global.fetch = respond({}, { ok: false, status: 400 })
    await expect(new FirebaseJwtSource("staging", "t1").get()).rejects.toBeInstanceOf(PortalRefusedError)
  })
})
