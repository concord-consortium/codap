import { PartnerEnvironment } from "../models/partner-settings/partner-environment"
import { kPortalUrls } from "./partner-config-environment"

const kClientId = "codap-partner-config"
const kStateKey = "partner-config-sign-in-state"
// get a new token-service JWT this long before the current one expires
const kJwtMargin = 60 * 1000

/*
 * The portal matches the redirect address exactly, query included, so it is the page's origin and path
 * only: a stray query parameter can't break sign-in.
 */
export function getPortalAuthorizeUrl(
  environment: PartnerEnvironment, location: Pick<Location, "origin" | "pathname">, state: string
) {
  const url = new URL("/auth/oauth_authorize", kPortalUrls[environment])
  url.search = new URLSearchParams({
    client_id: kClientId, redirect_uri: location.origin + location.pathname, response_type: "token", state
  }).toString()
  return url.href
}

export function startSignIn(environment: PartnerEnvironment, location: Location = window.location,
  storage: Storage = window.sessionStorage) {
  const state = crypto.randomUUID()
  storage.setItem(kStateKey, state)
  location.assign(getPortalAuthorizeUrl(environment, location, state))
}

export type SignInReply = { accessToken: string } | { error: string }

/*
 * Reads the portal's reply from the address, if there is one, and removes it from the address and its
 * history entry. A reply counts only for a sign-in this tab started, so a crafted link can't sign the
 * author in as someone else.
 */
export function takeSignInReply(location: Pick<Location, "hash" | "pathname" | "search"> = window.location,
  history: Pick<History, "replaceState"> = window.history, storage: Storage = window.sessionStorage
): SignInReply | undefined {
  const params = new URLSearchParams(location.hash.slice(1))
  if (!params.has("access_token") && !params.has("error")) return undefined
  const expectedState = storage.getItem(kStateKey)
  storage.removeItem(kStateKey)
  history.replaceState(null, "", location.pathname + location.search)
  if (!expectedState || params.get("state") !== expectedState) {
    return { error: "That sign-in wasn't started from this page. Please sign in again." }
  }
  const error = params.get("error")
  if (error) return { error: `The portal didn't sign you in (${error}).` }
  const accessToken = params.get("access_token")
  return accessToken ? { accessToken } : { error: "The portal's reply had no access token." }
}

// The portal refused the access token; docs/partner-settings.md ("Signing in") lists the replies that count.
export class PortalRefusedError extends Error {}

const kRefusedStatuses = [400, 401, 403]

async function fetchPortalJson(environment: PartnerEnvironment, path: string, accessToken: string) {
  // The portal redirects a token it doesn't accept to its sign-in page, which sends no CORS headers, so a
  // followed redirect would fail as a network error; unfollowed, it arrives as an opaque redirect.
  const response = await fetch(`${kPortalUrls[environment]}${path}`,
    { headers: { Authorization: `Bearer ${accessToken}` }, redirect: "manual" })
  if (response.type === "opaqueredirect") throw new PortalRefusedError("The portal sent its sign-in page.")
  if (!response.ok) {
    const message = `The portal answered ${response.status}.`
    throw kRefusedStatuses.includes(response.status) ? new PortalRefusedError(message) : new Error(message)
  }
  try {
    return await response.json()
  }
  catch (e) {
    // a page in place of JSON, such as the portal's sign-in page; a body that failed to arrive is no refusal
    if (e instanceof SyntaxError) throw new PortalRefusedError("The portal didn't answer with JSON.")
    throw e
  }
}

// A convenience, not a lock: the token service lets any portal user create configs.
export async function isPortalAdmin(environment: PartnerEnvironment, accessToken: string) {
  const user = await fetchPortalJson(environment, "/auth/user", accessToken)
  const roles = user?.extra?.roles
  return Array.isArray(roles) && roles.includes("admin")
}

function jwtExpiry(jwt: string) {
  try {
    const payload = JSON.parse(atob(jwt.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")))
    return typeof payload.exp === "number" ? payload.exp * 1000 : 0
  }
  catch {
    return 0
  }
}

// The token-service JWT lasts an hour; the portal access token, a week. This keeps a JWT current.
export class FirebaseJwtSource {
  private jwt: string | undefined
  constructor(private environment: PartnerEnvironment, private accessToken: string, private now = Date.now) {}

  async get() {
    if (!this.jwt || jwtExpiry(this.jwt) - kJwtMargin < this.now()) {
      const json = await fetchPortalJson(this.environment, "/api/v1/jwt/firebase?firebase_app=token-service",
        this.accessToken)
      if (typeof json?.token !== "string") throw new Error("The portal gave no token-service token.")
      this.jwt = json.token
    }
    return this.jwt as string
  }
}
