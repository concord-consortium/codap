import { urlParams } from "../../utilities/url-params"
import {
  getPartnerEnvironment, isValidPartnerConfigId, PartnerConfigId, partnerConfigUrl, parsePartnerConfig
} from "./partner-environment"
import { partnerSettings } from "./partner-settings"

// how long CODAP waits for a partner config before starting without it
export const kPartnerConfigTimeout = 5000

/*
 * Fetches the config and applies it, all or nothing. Never rejects, and settles at most `timeout` ms
 * after it is called: the abort ends the request and the reading of its body. The deadline is checked
 * again before applying, because a body can finish reading after the deadline but before the timer's
 * callback runs. For `no-cache`, see docs/partner-settings.md.
 */
export async function loadPartnerConfig(id: PartnerConfigId, url: string, timeout = kPartnerConfigTimeout) {
  const controller = new AbortController()
  const deadline = performance.now() + timeout
  const timer = setTimeout(() => controller.abort(), timeout)
  // CODAP starts without a partner config either way; the warning is for whoever is debugging a link
  const skip = (reason: string) => console.warn(`Partner config ${id} not applied: ${reason}`)
  try {
    const response = await fetch(url, { cache: "no-cache", signal: controller.signal })
    if (!response.ok) return skip(`status ${response.status}`)
    const config = parsePartnerConfig(await response.json())
    if (!config) return skip("not a config version this build accepts, or no settings object")
    if (performance.now() >= deadline) return skip(`no response within ${timeout} ms`)
    partnerSettings.applyConfig(id, config.settings)
  }
  catch (error) {
    skip(controller.signal.aborted ? `no response within ${timeout} ms` : String(error))
  }
  finally {
    clearTimeout(timer)
  }
}

/*
 * Starts loading the config named by `?partner=`, reading from this page's own environment's location.
 * Returns undefined, with no request made, unless `partner` is a single well-formed id.
 */
export function startPartnerConfigLoad(
  partner = urlParams.partner, location: Pick<Location, "hostname" | "pathname"> = window.location
): Promise<void> | undefined {
  if (!isValidPartnerConfigId(partner)) return undefined
  const environment = getPartnerEnvironment(location.hostname, location.pathname)
  return loadPartnerConfig(partner, partnerConfigUrl(environment, partner))
}
