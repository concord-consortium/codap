import { isWebViewModel } from "../../components/web-view/web-view-model"
import { tourManager } from "../../lib/tour/tour-manager"
import { pickNumber, pickString, sanitizeHighlightValues, sanitizeTourValues } from "../../lib/tour/tour-sanitize"
import { appState } from "../../models/app-state"
import { uiState } from "../../models/ui-state"
import { toV2Id } from "../../utilities/codap-utils"
import { parseImageDataUri } from "../../utilities/image-utils"
import { gLocale } from "../../utilities/translation/locale"
import { t } from "../../utilities/translation/translate"
import { registerDIHandler } from "../data-interactive-handler"
import { contentDimensionsFromTile, tileDimensionsFromContent, validDimensions } from "../data-interactive-utils"
import { DIHandler, DINotification, DIResources, DIValues, DIInteractiveFrame } from "../data-interactive-types"
import { errorResult, noInteractiveFrameResult, valuesRequiredResult } from "./di-results"

export const diInteractiveFrameHandler: DIHandler = {
  get(resources: DIResources) {
    const { interactiveFrame } = resources
    if (!interactiveFrame) return noInteractiveFrameResult

    const dimensions = appState.document.content?.getTileDimensions(interactiveFrame.id)
    const webViewContent = isWebViewModel(interactiveFrame.content) ? interactiveFrame.content : undefined
    const {
      allowEmptyAttributeDeletion, blockAPIRequestsWhileEditing, preventAttributeDeletion, preventBringToFront,
      preventDataContextReorg, preventTopLevelReorg, respectEditableItemAttribute, state: savedState,
      subscribeToDocuments, version
    } = webViewContent ?? {}
    const values: DIInteractiveFrame = {
      allowEmptyAttributeDeletion,
      blockAPIRequestsWhileEditing,
      codapVersion: appState.getVersion(),
      contentDimensions: dimensions && contentDimensionsFromTile(dimensions),
      dimensions,
      externalUndoAvailable: !uiState.standaloneMode,
      id: toV2Id(interactiveFrame.id),
      name: interactiveFrame.title,
      preventAttributeDeletion,
      preventBringToFront,
      preventDataContextReorg,
      preventTopLevelReorg,
      respectEditableItemAttribute,
      savedState,
      standaloneUndoModeAvailable: uiState.standaloneMode,
      subscribeToDocuments,
      title: interactiveFrame.title,
      version,
      // 2-letter base language for V2 plugin compatibility; full locale in `locale`.
      // See web-view.tsx for context.
      lang: gLocale.currentBaseLanguage,
      locale: gLocale.current
    }
    return { success: true, values }
  },
  // TODO: also handle openGuideConfiguration
  notify(resources: DIResources, values?: DIValues) {
    const { interactiveFrame } = resources
    if (!interactiveFrame) return noInteractiveFrameResult

    if (!values) return valuesRequiredResult

    const { cursorMode, dirty, image, request } = values as DINotification

    if (image != null) {
      const imageData = typeof image === "string" ? parseImageDataUri(image) : undefined

      // An invalid image fails the whole request, so neither dirty nor request takes effect.
      if (!imageData) return errorResult(t("V3.DI.Error.invalidImageDataUri", { vars: [String(image).slice(0, 20)] }))

      const { content, extension, mimeType } = imageData
      appState.saveSecondaryFile(content, extension, mimeType)
    }

    if (dirty) appState.markDocumentDirty()

    switch (request) {
      case "indicateBusy": {
        // cursorMode may arrive as a boolean or string from the plugin API
        const isCursorMode = cursorMode === true || cursorMode === "true"
        uiState.setBusy(true, isCursorMode)
        break
      }
      case "indicateIdle":
        uiState.setBusy(false)
        break
      case "highlight":
        return tourManager.highlight(interactiveFrame, sanitizeHighlightValues(values as Record<string, unknown>))
      case "clearHighlight":
        return tourManager.clearHighlight(interactiveFrame)
      case "startTour":
        return tourManager.startTour(interactiveFrame, sanitizeTourValues(values as Record<string, unknown>))
      case "endTour":
        return tourManager.endTour(interactiveFrame, pickString((values as Record<string, unknown>)?.tourId))
      case "tourNext":
        return tourManager.tourNext(interactiveFrame)
      case "tourPrevious":
        return tourManager.tourPrevious(interactiveFrame)
      case "tourMoveTo":
        return tourManager.tourMoveTo(interactiveFrame, pickNumber((values as Record<string, unknown>)?.stepIndex))
      case "tourRefresh":
        return tourManager.tourRefresh(interactiveFrame)
    }

    // Unrecognized requests return success to avoid breaking plugins (matches V2 behavior)
    return { success: true }
  },
  update(resources: DIResources, values?: DIValues) {
    const { interactiveFrame } = resources
    if (!interactiveFrame) return noInteractiveFrameResult
    const webViewContent = isWebViewModel(interactiveFrame.content) ? interactiveFrame.content : undefined
    if (!values) return valuesRequiredResult
    // CODAP v2 seems to ignore interactiveFrame updates when an array is passed for values
    if (Array.isArray(values)) return { success: true }

    const {
      allowEmptyAttributeDeletion, blockAPIRequestsWhileEditing, cannotClose, contentDimensions, dimensions,
      handlesLocaleChange, name, preventAttributeDeletion, preventBringToFront,
      preventDataContextReorg, preventTopLevelReorg, respectEditableItemAttribute,
      subscribeToDocuments, title, version
    } = values as DIInteractiveFrame
    interactiveFrame.applyModelChange(() => {
      if (allowEmptyAttributeDeletion != null) {
        webViewContent?.setAllowEmptyAttributeDeletion(allowEmptyAttributeDeletion)
      }
      if (cannotClose != null) interactiveFrame.setCannotClose(!!cannotClose)
      // dimensions is the whole tile, as in V2 (component_view.js:490-500); contentDimensions, which wins side by
      // side, is the plugin's own area, to which CODAP adds its title bar. As in V2, a side not given is left as it is.
      const tileDimensions = {
        ...validDimensions(dimensions), ...tileDimensionsFromContent(validDimensions(contentDimensions))
      }
      if (Object.keys(tileDimensions).length) {
        const { content } = appState.document
        const currentDimensions = content?.getTileDimensions(interactiveFrame.id) ?? {}
        content?.setTileDimensions(interactiveFrame.id, { ...currentDimensions, ...tileDimensions })
      }
      if (blockAPIRequestsWhileEditing != null) {
        webViewContent?.setBlockAPIRequestsWhileEditing(blockAPIRequestsWhileEditing)
      }
      if (preventAttributeDeletion != null) webViewContent?.setPreventAttributeDeletion(preventAttributeDeletion)
      if (preventBringToFront != null) webViewContent?.setPreventBringToFront(preventBringToFront)
      if (preventDataContextReorg != null) webViewContent?.setPreventDataContextReorg(preventDataContextReorg)
      if (preventTopLevelReorg != null) webViewContent?.setPreventTopLevelReorg(preventTopLevelReorg)
      if (respectEditableItemAttribute != null) {
        webViewContent?.setRespectEditableItemAttribute(respectEditableItemAttribute)
      }
      if (subscribeToDocuments != null) {
        webViewContent?.setSubscribeToDocuments(subscribeToDocuments)
      }
      // As in V2 (title || name), any name that isn't null clears the title when title is falsy; an empty title
      // also clears it, as it does for update component, where V2 ignored it
      const newTitle = title || name || (title === "" || name != null ? "" : undefined)
      if (newTitle != null && !interactiveFrame.userSetTitle) {
        interactiveFrame.setTitle(String(newTitle) || undefined)
      }
      if (version) webViewContent?.setVersion(version)
      if (handlesLocaleChange != null) webViewContent?.setHandlesLocaleChange(handlesLocaleChange)
    }, {
      // as in V2, whose update interactiveFrame didn't touch the undo history
      // (data_interactive_phone_handler.js:525-561)
      keepRedo: true
    })
    return { success: true }
  }
}

registerDIHandler("interactiveFrame", diInteractiveFrameHandler)
