import iframePhone from "iframe-phone"
import { reaction } from "mobx"
import React, { useEffect, useState } from "react"
import { setupRequestQueueProcessor } from "../../data-interactive/data-interactive-request-processor"
import { DIRequest, DIRequestCallback } from "../../data-interactive/data-interactive-types"
import { logMonitorManager } from "../../data-interactive/log-monitor-manager"
import { uiNotificationMonitorManager } from "../../data-interactive/ui-notifications/ui-notification-monitor-manager"
import { useCfmContext } from "../../hooks/use-cfm-context"
import { DEBUG_PLUGINS, debugLog } from "../../lib/debug"
import { tourManager } from "../../lib/tour/tour-manager"
import { ITileModel } from "../../models/tiles/tile-model"
import { gLocale } from "../../utilities/translation/locale"
import { safeParseUrl } from "../../utilities/urls"
import { RequestQueue } from "./request-queue"
import { isWebViewModel } from "./web-view-model"

export function extractOrigin(url?: string) {
  if (!url) return
  const parsed = safeParseUrl(url)
  if (parsed) return parsed.origin
  debugLog(DEBUG_PLUGINS, `Could not determine origin from illegal url:`, url)
}

export function useDataInteractiveController(iframeRef: React.RefObject<HTMLIFrameElement>, tile?: ITileModel) {
  const tileContentModel = tile?.content
  const webViewModel = isWebViewModel(tileContentModel) ? tileContentModel : undefined
  const url = webViewModel?.url
  // The iframe loads `iframeSrc` (see web-view.tsx), which appends locale params when
  // `needsLocaleReload` is true. That flag can flip from false to true at runtime when a
  // generic web view (e.g. an interactive added by drag/drop or URL import) is promoted to a
  // plugin after its handshake — which mutates the iframe src and forces a reload WITHOUT
  // changing `url`. Tracking it here re-runs the effect below so the connection is
  // re-established and `codap-present` is re-sent to the reloaded iframe; otherwise the
  // reloaded plugin never learns it is embedded in CODAP. (CODAP-1424)
  const needsLocaleReload = webViewModel?.needsLocaleReload
  const cfm = useCfmContext()

  // Counter incremented when a localized plugin needs to reload due to a locale change.
  // Included in the useEffect deps so the iframePhone connection is torn down and
  // re-established after the iframe reloads, without mutating the persisted model URL.
  const [localeVersion, setLocaleVersion] = useState(0)

  // React to locale changes outside the main useEffect so that:
  // - Localized plugins: bump localeVersion to trigger useEffect re-run (the iframe src
  //   is recomputed by the observer in web-view.tsx using gLocale.currentBaseLanguage,
  //   the 2-letter base language for V2 plugin compatibility).
  // - Other plugins: send a localeChanged notification via the existing controller.
  useEffect(() => {
    // Track the full locale so region/script-only changes (e.g. zh-Hans → zh-TW) propagate.
    // The notification carries both `lang` (2-letter base, for V2 plugin compatibility — see
    // web-view.tsx) and `locale` (full BCP-47) so plugins can read either.
    const localeDisposer = reaction(
      () => gLocale.current,
      (locale) => {
        if (webViewModel?.needsLocaleReload) {
          setLocaleVersion(v => v + 1)
        } else if (webViewModel?.isPlugin) {
          webViewModel.broadcastMessage(
            { action: "notify", resource: "global",
              values: { operation: "localeChanged", lang: gLocale.currentBaseLanguage, locale } },
            () => debugLog(DEBUG_PLUGINS, "Reply to localeChanged notification")
          )
        }
      },
      { name: "DataInteractiveController locale change reaction" }
    )
    return () => localeDisposer()
  }, [webViewModel])

  useEffect(() => {
    debugLog(DEBUG_PLUGINS, `Establishing connection to ${iframeRef.current}`)
    if (iframeRef.current) {
      const requestQueue = new RequestQueue()
      const tileId = tile?.id
      const originUrl = extractOrigin(url) ?? ""
      const phone = new iframePhone.ParentEndpoint(iframeRef.current, originUrl,
        () => {
          // Called on every handshake, including when the plugin reloads its own page at the same url,
          // which doesn't re-run this effect. A new page starts clean: drop what the previous page left,
          // including requests still queued, which would otherwise run after this cleanup.
          requestQueue.clear()
          if (tile) {
            tourManager.cleanupForTile(tile)
            uiNotificationMonitorManager.unregisterOwner(tile.id)
            logMonitorManager.unregisterOwner(tile.id)
          }
          webViewModel?.setPluginIsCommunicating()
          debugLog(DEBUG_PLUGINS, "connection with iframe established")
        })
      const handler: iframePhone.IframePhoneRpcEndpointHandlerFn =
        (request: DIRequest, callback: DIRequestCallback) =>
      {
        debugLog(DEBUG_PLUGINS, `Received data-interactive: ${JSON.stringify(request)}`)
        requestQueue.push({ request, callback })
      }
      const rpcEndpoint = new iframePhone.IframePhoneRpcEndpoint(handler,
        "data-interactive", iframeRef.current, originUrl, phone)
      rpcEndpoint.call({message: "codap-present"},
        reply => debugLog(DEBUG_PLUGINS, `Reply to codap-present: `, JSON.stringify(reply)))
      webViewModel?.setDataInteractiveController(rpcEndpoint)
      webViewModel?.applyModelChange(() => {}, {
                                      log: {message: "WebView initialized", args:{ url }, category: "plugin"},
                                      noDirty: true
                                    })

      // Set up request queue processor using shared module
      const disposer = setupRequestQueueProcessor(requestQueue, {
        tile,
        cfm,
        name: "DataInteractiveController request processor"
      })

      return () => {
        if (tile) {
          tourManager.cleanupForTile(tile)
        }
        if (tileId) {
          uiNotificationMonitorManager.unregisterOwner(tileId)
          logMonitorManager.unregisterOwner(tileId)
        }
        disposer()
        rpcEndpoint.disconnect()
        phone.disconnect()
      }
    }
  }, [cfm, iframeRef, localeVersion, needsLocaleReload, tile, url, webViewModel])
}
