// separate function aids in tests
export const getSearchParams = () => location.search

export function removeSearchParams(paramsToRemove: string[]) {
  // Parse the current URL and its query string
  const url = new URL(window.location.href)
  const params = new URLSearchParams(url.search)

  // Remove specific parameters
  paramsToRemove.forEach(param => params.delete(param))

  // Rebuild the URL without the specific parameters
  const paramsStr = params.toString()
  const searchStr = paramsStr ? `?${paramsStr}` : ""
  const newUrl = `${url.protocol}//${url.host}${url.pathname}${searchStr}${url.hash}`

  // Update the URL in the address bar without reloading the page
  window.history.pushState({path: newUrl}, "", newUrl)
}

export interface UrlParams {
  /*
   * [V2] Specifies the application mode.
   * Possible values:
   * - "dg": Data Games mode
   * - "is": Inquiry Space mode (auto-enables parent visibility toggles in graphs)
   * value: app mode string
   */
  app?: string | null
  /*
   * [V2] Enables "component-only" / minimal-chrome mode.
   * V3 semantics: parsed via booleanParam(); absent defaults to false.
   * The values "false", "no", and "0" explicitly disable it; other values (including "yes") enable it.
   * value: boolean-like string
   */
  componentMode?: string | null
  /*
   * For testing -- when present brings up a default set of tiles (table, graph, calculator, slider, text).
   * value: ignored
   */
  dashboard?: string | null
  /*
   * [V2] Loads the specified url as a data interactive/plugin tile.
   * When combined with `di-override`, the specified url is used instead of the url
   * that matches the `di-override` value. This allows the `di` parameter to override
   * the default location of a plugin that is stored in a document.
   * value: url string
   */
  di?: string | null
  /*
   * [V2] Used in conjunction with the `di` parameter to override the default url of a plugin.
   * If the url of a plugin to be loaded matches this value, the url specified in the `di` parameter
   * (or `di-override-url` parameter) is used instead.
   * value: substring match for a plugin url
   */
  "di-override"?: string | null
  /*
   * [V2] Same as `di`, but can be used to override the `di` value as well.
   * value: url string
   */
  "di-override-url"?: string | null
  /*
   * [V2] Enables full embedded mode for running CODAP inside another application.
   * Hides UI chrome (like componentMode) AND establishes iframePhone communication
   * with the parent window.
   * value: boolean-like string (parsed via booleanParam)
   */
  embeddedMode?: string | null
  /*
   * [V2] Enables iframePhone communication with parent window without hiding UI.
   * When embeddedMode is enabled, embeddedServer is automatically enabled as well.
   * value: boolean-like string (parsed via booleanParam)
   */
  embeddedServer?: string | null
  /*
   * When present enables the error tester component.
   * value: which type of error the tester should throw.
   * Possible values:
   * - "render": throws an error on render
   * - "firstDisplay": throws errors on first display see react-render-errors.md
   * - "none" (default): only throws an error on click
   */
  errorTester?: string | null
  /*
   * Enables or disables in-development features for this session only; the setting
   * lives in the URL and nowhere else. Names are matched against the feature-flag
   * registry (src/models/feature-flags/) and ignored if unrecognized.
   * value: comma-separated flag names, each optionally prefixed with "-" to disable,
   *   e.g. "residualPlot,-someOtherFeature". The parameter may also be repeated,
   *   e.g. "?features=residualPlot&features=-someOtherFeature", in which case the
   *   parameter parses as an array of the individual occurrences. An occurrence
   *   written without a value is null, so the entries are nullable.
   */
  features?: string | (string | null)[] | null
  /*
   * Loads a partner config before CODAP starts; see docs/partner-settings.md.
   * value: partner config id
   */
  partner?: string | (string | null)[] | null
  /*
   * [V2] Enables the gaussian fit feature of the normal curve adornment.
   * V3 semantics: parsed via booleanParam(); absent defaults to false.
   * The values "false", "no", and "0" (any case) explicitly disable it; other values (including "yes") enable it.
   * A non-empty gaussianFitEnabled configuration value from a plugin takes the place of this parameter.
   * value: boolean-like string
   */
  gaussianFit?: string | (string | null)[] | null
  /*
   * [V2] Returns the index of a guide page, if set as a query parameter. This
   * is taken to designate the guide page that should be present when CODAP opens
   * the document. This value should override whichever guide page is current
   * in the document and if the parameter is present and the guide is closed
   * in the document, the guide should be opened.
   */
  guideIndex?: string | null
  /*
   * [V2] When present, disables the splash screen displayed on application startup.
   * value: ignored
   */
  hideSplashScreen?: string | null
  /*
   * [V2] When present in component mode or embedded mode, hides the undo/redo buttons
   * that would otherwise appear in the component title bar.
   * value: boolean-like string (parsed via booleanParam)
   */
  hideUndoRedoInComponent?: string | null
  /*
   * [V2] When present, disables the loading message displayed in web views while waiting for
   * a plugin to load or communicate.
   * value: ignored
   */
  hideWebViewLoading?: string | null
  /*
   * [V2] When present enables the informal confidence interval on the box plot adornment.
   * value: ignored
   */
  ICI?: string | null
  /*
   * [V2] Enables "in bounds" mode where components are constrained to the visible container.
   * When enabled:
   * - Scrollbars are hidden on the container
   * - Components cannot be dragged/resized outside container boundaries
   * - When container is too small to fit all components, they scale down uniformly
   * value: boolean-like string (parsed via booleanParam)
   */
  inbounds?: string | null
  /*
   * Indicates CODAP is running in the Activity Player. Used by the CFM and to configure
   * the CFM. Treated equivalently to `launchFromLara` and `lara` for the purpose of hiding
   * the CFM menu and keeping auto-save enabled (see `hasInteractiveApiContext()`).
   * value: presence in any form (with or without a value) is the signal — null, "", or a string.
   *        This differs from `launchFromLara` and `lara`, which require a truthy string value
   *        to trigger. All three mirror v2's hideCFMMenu logic (apps/dg/core.js:354-359).
   */
  interactiveApi?: string | null
  /*
   * When present enables the log monitor sidebar for real-time log event viewing.
   * value: boolean-like string (parsed via booleanParam)
   */
  logMonitor?: string | null
  /*
   * Specifies the numeric date format, overriding the user's saved preference.
   * value: auto | MM/DD/YYYY | DD/MM/YYYY | DD.MM.YYYY | YYYY-MM-DD
   */
  dateFormat?: string | null
  /*
   * [V2] Specifies the default locale, overriding the browser default.
   * value: locale string, e.g. `en-US` or `es`
   */
  lang?: string | null
  /*
   * [V2] Alternate means to specify default locale.
   * V2 comment: "Allow override of lang query param"(?)
   * value: locale string, e.g. `en-US` or `es`
   */
  "lang-override"?: string | null
  /*
   * [V2] Indicates CODAP is running embedded in LARA/Activity Player (legacy form).
   * Treated equivalently to `launchFromLara` and `interactiveApi` for the purpose
   * of hiding the CFM menu and keeping auto-save enabled for v2 documents.
   * value: typically a truthy string; presence-with-value is what triggers the signal
   *        (mirrors v2's `!!getUrlParameter('lara')` check)
   */
  lara?: string | null
  /*
   * [V2] Indicates CODAP is running embedded via the CFM autolaunch wrapper
   * (typical AP/LARA launch). Treated equivalently to `lara` and `interactiveApi`
   * for the purpose of hiding the CFM menu and keeping auto-save enabled.
   * value: base64-encoded launch payload from the autolaunch wrapper; presence-with-value
   *        is what triggers the signal (mirrors v2's `!!getUrlParameter('launchFromLara')`)
   */
  launchFromLara?: string | null
  /*
   * Specifies the type of tile container. Defaults to "free", which is the standard free layout used by CODAP.
   * Limited/provisional support for "mosaic" layout, in which tiles are connected and cannot overlap.
   * Experimental flag for possible future development direction.
   * value: "free" (default) | "mosaic"
   */
  layout?: string | null
  /*
   * [v3] Specifies a url that can be used to add additional items to the Plugins menu.
   * See useRemotePluginsConfig() hook for more details, including format of remote document.
   * value: url string
   */
  morePlugins?: string | null
  /*
   * For testing -- when present adds the DnDKit MouseSensor in addition to the PointerSensor for drag/drop.
   * The MouseSensor has proven more amenable for testing drag/drop in cypress tests.
   * value: ignored
   */
  mouseSensor?: string | null
  /*
   * For testing -- when present disables animation, which can be useful in automated tests.
   * value: ignored
   */
  noComponentAnimation?: string | null
  /*
   * For testing -- when present disables data tips, which can be useful in automated tests.
   * value: ignored
   */
  noDataTips?: string | null
  /*
  * Primarily for testing -- when present does not show the user entry modal on startup.
  * value: ignored
  */
  noEntryModal?: string | null
  /*
   * [V2/V3] Specifies the url of the folder from which to load plugins.
   * Useful for testing/debugging plugins from alternate locations.
   * value: url string
   */
  pluginURL?: string | null
  /*
   * Used to toggle certain features based on which version of CODAP is being run.
   * Currently supports "beta".
   */
  release?: string | null
  /*
   * Turns Rollbar error reporting on or off, overriding the default for the current url
   * (e.g. to test Rollbar on a branch build). Only honored on concord.org hosts and localhost.
   * Read by src/lib/rollbar/rollbar-settings.js, not via `urlParams`, because Rollbar starts
   * before the main bundle runs.
   * value: boolean-like string (same rules as booleanParam)
   */
  rollbar?: string | null
  /*
   * [V2] Provides anonymous read-write session tracking. When present, used as
   * the session identifier for log messages instead of a generated ID.
   * value: session key string
   */
  runKey?: string | null
  /*
   * For testing -- specifies a built-in sample document to be loaded on startup.
   * Useful for automated tests; often combined with `dashboard`.
   * value: "abalone" | "cats" | "coasters" | "colors" | "four" | "mammals"
   */
  sample?: string | null
  /*
   * Primarily for testing -- specifies whether scrolling should be "smooth" (default) or not.
   * Disable smooth scrolling by setting it to "auto", which can be useful in automated tests.
   * value: "auto" | "smooth" (default)
   */
  scrollBehavior?: string | null
  /*
   * [V2] Enables standalone mode for data interactives/plugins.
   * When set to 'true', enables full standalone mode.
   * When set to 'false', disables standalone mode (default).
   * When set to a plugin name, enables standalone mode only for that specific plugin.
   * value: 'true' | 'false' | plugin-name
   */
  standalone?: string | null
  /*
   * If a string value, the warning dialog triggered by reloading or navigating away from a document
   * with unsaved changes will not be shown.
   * Primarily used for cypress tests.
   */
  suppressUnsavedWarning?: string | null
  /*
   * For testing -- when present along with `dashboard`, only a single table will be created by default.
   * value: ignored
   */
  tableOnly?: string | null
  /*
   * [V2] Specifies the url of a document to load on application launch.
   * value: url string
   */
  url?: string | null
}

type UrlParamValue = string | null | (string | null)[]

// Decodes a name or value as form data does: "+" is a space, a "%" that doesn't start
// a valid escape is kept as written, and an escape that isn't valid UTF-8 becomes U+FFFD.
const decodeUrlParam = (text: string) => new URLSearchParams(`=${text}`).get("") ?? ""

/*
 * Parses a query string, with or without a leading "?", "#" or "&" and ignoring whitespace around it,
 * into an object keyed by name.
 * A parameter written without "=" is null, so "?dashboard" can be told apart from "?dashboard=",
 * which is "". A parameter that appears more than once is an array of its values in url order.
 * The object has no prototype, so a parameter named like an Object method ("?toString") is
 * just another parameter.
 */
export function parseUrlParams(search: string): Record<string, UrlParamValue> {
  const params: Record<string, UrlParamValue> = Object.create(null)
  search.trim().replace(/^[#&?]/, "").split("&").forEach(param => {
    if (!param) return
    const separator = param.indexOf("=")
    const name = decodeUrlParam(separator < 0 ? param : param.slice(0, separator))
    const value = separator < 0 ? null : decodeUrlParam(param.slice(separator + 1))
    const existing = params[name]
    params[name] = existing === undefined ? value : [existing, value].flat()
  })
  return params
}

export let urlParams: UrlParams = parseUrlParams(getSearchParams())

export const setUrlParams = (search: string) => urlParams = parseUrlParams(search)

export function booleanParam(param?: UrlParamValue): boolean {
  // undefined => param is absent, which is treated as false
  if (param === undefined) return false
  // a param that appears more than once is an array; the last occurrence wins,
  // so that appending to a url overrides what it already said
  if (Array.isArray(param)) return param.length > 0 && booleanParam(param[param.length - 1])
  // null => param is present without argument, which is treated as true
  if (param === null) return true
  // treat "false", "no", and "0" as false, everything else as true
  return !["false", "no", "0"].includes(param.toLowerCase())
}

// remove developer-convenience url params
export function removeDevUrlParams() {
  removeSearchParams(["dashboard", "sample", "tableOnly"])
}

export function isInquirySpaceMode() {
  return urlParams.app === "is"
}

/*
 * Returns true when any of the three URL params used to signal an embedded-LARA
 * launch is present. Mirrors v2's hideCFMMenu predicate (apps/dg/core.js):
 *   - interactiveApi is "present" if it appears in the query string in any form
 *     (matches v2's `!!interactiveApi || interactiveApi === null` check)
 *   - launchFromLara / lara are "present" only when their value is truthy
 *     (matches v2's `!!getUrlParameter(...)` check)
 * Use this anywhere V3 needs to know whether it is running embedded in LARA
 * or the CFM autolaunch wrapper.
 */
export function hasInteractiveApiContext(): boolean {
  if (urlParams.interactiveApi !== undefined) return true
  if (urlParams.launchFromLara) return true
  if (urlParams.lara) return true
  return false
}

export function getDataInteractiveUrl(url: string) {
  const diUrl = urlParams["di-override-url"] || urlParams.di
  const diOverride = urlParams["di-override"]

  if (diUrl && diOverride) {
    const hashIndex = url.indexOf('#')
    const urlNoHash = hashIndex >= 0 ? url.slice(0, hashIndex) : url
    const hash = hashIndex >= 0 ? url.slice(hashIndex) : ""
    return urlNoHash.includes(diOverride) ? diUrl + hash : url
  }

  return url
}

export function getGuideIndex(): number | undefined {
  const index = urlParams.guideIndex
  if (index == null || index === "") return undefined
  const parsed = Number(index)
  if (isNaN(parsed)) return undefined
  if (parsed !== Math.floor(parsed)) return undefined
  if (parsed < 0) return undefined
  return parsed
}
