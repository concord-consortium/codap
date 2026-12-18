import { CloudFileManager } from "@concord-consortium/cloud-file-manager"
import { when } from "mobx"
import { getSnapshot, Instance } from "mobx-state-tree"
import { kDefaultWebViewHeight, kDefaultWebViewWidth } from "../../components/web-view/web-view-registration"
import { kWebViewTileType } from "../../components/web-view/web-view-defs"
import {
  IWebViewModel, kDefaultAllowEmptyAttributeDeletion, kDefaultPreventAttributeDeletion,
  kDefaultPreventBringToFront, kDefaultPreventDataContextReorg, kDefaultPreventTopLevelReorg,
  kDefaultRespectEditableItemAttribute, kDefaultWebViewVersion
} from "../../components/web-view/web-view-model"
import { appState } from "../../models/app-state"
import { TreeManager } from "../../models/history/tree-manager"
import { uiState } from "../../models/ui-state"
import { toV2Id } from "../../utilities/codap-utils"
import { gLocale } from "../../utilities/translation/locale"
import { DIInteractiveFrame } from "../data-interactive-types"
import { diInteractiveFrameHandler } from "./interactive-frame-handler"

describe("DataInteractive InteractiveFrameHandler", () => {
  const handler = diInteractiveFrameHandler

  // Pin the locale so lang/locale assertions are deterministic regardless of
  // any other test that may have called gLocale.setCurrent.
  beforeEach(() => {
    gLocale.setCurrent("en-US")
  })

  it("get works", () => {
    expect(handler.get?.({}).success).toBe(false)

    const interactiveFrame = appState.document.content!.createOrShowTile(kWebViewTileType)!
    const webView = interactiveFrame.content as IWebViewModel
    const result = handler.get!({ interactiveFrame })
    expect(result.success).toBe(true)
    const {
      allowEmptyAttributeDeletion, dimensions, id, name, preventAttributeDeletion, preventBringToFront,
      preventDataContextReorg, preventTopLevelReorg, respectEditableItemAttribute, savedState, title, version
    } = result.values as DIInteractiveFrame
    expect(allowEmptyAttributeDeletion).toBe(kDefaultAllowEmptyAttributeDeletion)
    expect(dimensions?.height).toBe(kDefaultWebViewHeight)
    expect(dimensions?.width).toBe(kDefaultWebViewWidth)
    expect(id).toBe(toV2Id(interactiveFrame.id))
    expect(name).toBe(interactiveFrame.title)
    expect(preventAttributeDeletion).toBe(webView.preventAttributeDeletion)
    expect(preventBringToFront).toBe(webView.preventBringToFront)
    expect(preventDataContextReorg).toBe(webView.preventDataContextReorg)
    expect(preventTopLevelReorg).toBe(webView.preventTopLevelReorg)
    expect(respectEditableItemAttribute).toBe(webView.respectEditableItemAttribute)
    expect(savedState).toBe(webView.state)
    expect(title).toBe(interactiveFrame.title)
    expect(version).toBe(webView.version)
    // `lang` must be the 2-letter base language for V2 plugin compatibility (CODAP-1219).
    // `locale` carries the full BCP-47 locale for plugins that need region/script info.
    expect((result.values as DIInteractiveFrame).lang).toBe(gLocale.currentBaseLanguage)
    expect((result.values as DIInteractiveFrame).locale).toBe(gLocale.current)
  })

  it("update works", () => {
    const tile = appState.document.content!.createOrShowTile(kWebViewTileType)!
    const webViewContent = tile.content as IWebViewModel

    const allowEmptyAttributeDeletion = !kDefaultAllowEmptyAttributeDeletion
    const cannotClose = true
    const dimensions = { height: 10, width: 20 }
    const name = "New name"
    const preventAttributeDeletion = !kDefaultPreventAttributeDeletion
    const preventBringToFront = !kDefaultPreventBringToFront
    const preventDataContextReorg = !kDefaultPreventDataContextReorg
    const preventTopLevelReorg = !kDefaultPreventTopLevelReorg
    const respectEditableItemAttribute = !kDefaultRespectEditableItemAttribute
    const version = "v2.0"
    const values = {
      allowEmptyAttributeDeletion, cannotClose, dimensions, name, preventAttributeDeletion, preventBringToFront,
      preventDataContextReorg, preventTopLevelReorg, respectEditableItemAttribute, version
    }

    expect(handler.update?.({}, values).success).toBe(false)

    expect(webViewContent.allowEmptyAttributeDeletion).toBe(kDefaultAllowEmptyAttributeDeletion)
    expect(tile.cannotClose).toBeUndefined()
    expect(webViewContent.preventAttributeDeletion).toBe(kDefaultPreventAttributeDeletion)
    expect(webViewContent.preventBringToFront).toBe(kDefaultPreventBringToFront)
    expect(webViewContent.preventDataContextReorg).toBe(kDefaultPreventDataContextReorg)
    expect(webViewContent.preventTopLevelReorg).toBe(kDefaultPreventTopLevelReorg)
    expect(webViewContent.respectEditableItemAttribute).toBe(kDefaultRespectEditableItemAttribute)
    expect(webViewContent.version).toBe(kDefaultWebViewVersion)
    expect(handler.update?.({ interactiveFrame: tile }, values).success).toBe(true)
    expect(webViewContent.allowEmptyAttributeDeletion).toBe(allowEmptyAttributeDeletion)
    expect(tile.cannotClose).toBe(cannotClose)
    expect(handler.update?.({ interactiveFrame: tile }, { cannotClose: false }).success).toBe(true)
    expect(tile.cannotClose).toBe(false)
    expect(handler.update?.({ interactiveFrame: tile }, { cannotClose: 1 } as any).success).toBe(true)
    expect(tile.cannotClose).toBe(true)
    // an update without cannotClose leaves it alone
    expect(handler.update?.({ interactiveFrame: tile }, { version }).success).toBe(true)
    expect(tile.cannotClose).toBe(true)
    expect(handler.update?.({ interactiveFrame: tile }, { cannotClose: 0 } as any).success).toBe(true)
    expect(tile.cannotClose).toBe(false)
    const newDimensions =
      appState.document.content?.getTileDimensions(tile.id) as unknown as { height: number, width: number }
    expect(newDimensions.height).toBe(10)
    expect(newDimensions.width).toBe(20)
    expect(webViewContent.preventAttributeDeletion).toBe(preventAttributeDeletion)
    expect(webViewContent.preventBringToFront).toBe(preventBringToFront)
    expect(webViewContent.preventDataContextReorg).toBe(preventDataContextReorg)
    expect(webViewContent.preventTopLevelReorg).toBe(preventTopLevelReorg)
    expect(webViewContent.respectEditableItemAttribute).toBe(respectEditableItemAttribute)
    expect(tile.title).toBe(name)
    expect(webViewContent.version).toBe(version)
  })

  it("update respects userSetTitle flag when updating title", () => {
    const tile = appState.document.content!.createOrShowTile(kWebViewTileType)!
    tile.setUserTitle("Custom Title")
    expect(tile.title).toBe("Custom Title")
    expect(tile.userSetTitle).toBe(true)

    const result = handler.update?.({ interactiveFrame: tile }, {
      name: "Plugin Default Name",
      title: "Plugin Default Title"
    })

    expect(result?.success).toBe(true)
    expect(tile.title).toBe("Custom Title")
    expect(tile.userSetTitle).toBe(true)
  })

  it("update allows title change when userSetTitle is false", () => {
    const tile = appState.document.content!.createOrShowTile(kWebViewTileType)!
    expect(tile.userSetTitle).toBeUndefined()

    const result = handler.update?.({ interactiveFrame: tile }, {
      name: "Plugin Name",
      title: "Plugin Title"
    })

    expect(result?.success).toBe(true)
    expect(tile.title).toBe("Plugin Title")

    // a number is used as the title, as in V2
    expect(handler.update?.({ interactiveFrame: tile }, { title: 42 } as any).success).toBe(true)
    expect(tile.title).toBe("42")
  })

  it("update clears the title with an empty title or name, and a non-empty title beats name, as in V2", () => {
    const tile = appState.document.content!.createOrShowTile(kWebViewTileType)!
    tile.setName("Sampler")
    const update = (values: DIInteractiveFrame) => {
      expect(handler.update?.({ interactiveFrame: tile }, { title: "Before" }).success).toBe(true)
      expect(handler.update?.({ interactiveFrame: tile }, values).success).toBe(true)
      return tile.title
    }
    // a cleared title falls back to the tile's name, as with update component
    expect(update({ title: "" })).toBe("Sampler")
    expect(update({ name: "" })).toBe("Sampler")
    expect(update({ title: "", name: "" })).toBe("Sampler")
    // as in V2, a falsy name clears the title, but a falsy title alone is ignored
    expect(update({ name: 0 } as any)).toBe("Sampler")
    expect(update({ name: false } as any)).toBe("Sampler")
    expect(update({ title: false, name: 0 } as any)).toBe("Sampler")
    expect(update({ title: 0 } as any)).toBe("Before")
    expect(update({ title: false } as any)).toBe("Before")
    expect(update({ title: 0, name: null } as any)).toBe("Before")
    expect(update({ title: "", name: "Name" })).toBe("Name")
    expect(update({ title: "Title", name: "Name" })).toBe("Title")
    expect(update({ name: "Name" })).toBe("Name")
    expect(update({ cannotClose: true })).toBe("Before")
  })

  it("update requires values", () => {
    const tile = appState.document.content!.createOrShowTile(kWebViewTileType)!
    expect(handler.update?.({ interactiveFrame: tile }))
      .toEqual({ success: false, values: { error: "A values object is required for this request." } })
  })

  it("update sets handlesLocaleChange", () => {
    const tile = appState.document.content!.createOrShowTile(kWebViewTileType)!
    const webViewContent = tile.content as IWebViewModel
    expect(webViewContent.handlesLocaleChange).toBe(false)

    const result = handler.update?.({ interactiveFrame: tile }, { handlesLocaleChange: true })
    expect(result?.success).toBe(true)
    expect(webViewContent.handlesLocaleChange).toBe(true)
  })

  describe("notify", () => {
    afterEach(() => {
      uiState.setBusy(false)
    })

    it("returns error when interactiveFrame is missing", () => {
      const result = handler.notify?.({}, { request: "indicateBusy" })
      expect(result?.success).toBe(false)
    })

    it("returns error when values are missing", () => {
      const tile = appState.document.content!.createOrShowTile(kWebViewTileType)!
      const result = handler.notify?.({ interactiveFrame: tile })
      expect(result?.success).toBe(false)
    })

    it("indicateBusy sets busy state", () => {
      const tile = appState.document.content!.createOrShowTile(kWebViewTileType)!
      expect(uiState.isBusy).toBe(false)
      const result = handler.notify?.({ interactiveFrame: tile }, { request: "indicateBusy" })
      expect(result?.success).toBe(true)
      expect(uiState.isBusy).toBe(true)
      expect(uiState.busyCursorMode).toBe(false)
    })

    it("indicateBusy with cursorMode sets cursorMode", () => {
      const tile = appState.document.content!.createOrShowTile(kWebViewTileType)!
      const result = handler.notify?.({ interactiveFrame: tile }, { request: "indicateBusy", cursorMode: true })
      expect(result?.success).toBe(true)
      expect(uiState.isBusy).toBe(true)
      expect(uiState.busyCursorMode).toBe(true)
    })

    it("indicateBusy with string cursorMode sets cursorMode", () => {
      const tile = appState.document.content!.createOrShowTile(kWebViewTileType)!
      const result = handler.notify?.({ interactiveFrame: tile }, { request: "indicateBusy", cursorMode: "true" })
      expect(result?.success).toBe(true)
      expect(uiState.isBusy).toBe(true)
      expect(uiState.busyCursorMode).toBe(true)
    })

    it("indicateIdle clears busy state", () => {
      uiState.setBusy(true, true)
      expect(uiState.isBusy).toBe(true)
      const tile = appState.document.content!.createOrShowTile(kWebViewTileType)!
      const result = handler.notify?.({ interactiveFrame: tile }, { request: "indicateIdle" })
      expect(result?.success).toBe(true)
      expect(uiState.isBusy).toBe(false)
    })

    describe("dirty", () => {
      const dirty = jest.fn()

      beforeEach(() => {
        dirty.mockClear()
        appState.setCFM({ client: { dirty } } as unknown as CloudFileManager)
      })

      afterEach(() => {
        appState.setCFM(undefined as unknown as CloudFileManager)
      })

      it("dirty: true marks the document dirty", () => {
        const tile = appState.document.content!.createOrShowTile(kWebViewTileType)!
        const result = handler.notify?.({ interactiveFrame: tile }, { dirty: true })
        expect(result?.success).toBe(true)
        expect(dirty).toHaveBeenCalledTimes(1)
        expect(dirty).toHaveBeenCalledWith(true)
      })

      it("dirty: false or a missing dirty doesn't change the dirty state", () => {
        const tile = appState.document.content!.createOrShowTile(kWebViewTileType)!
        expect(handler.notify?.({ interactiveFrame: tile }, { dirty: false }).success).toBe(true)
        expect(handler.notify?.({ interactiveFrame: tile }, { request: "unknownRequest" }).success).toBe(true)
        expect(dirty).not.toHaveBeenCalled()
      })

      it("dirty is handled along with a request", () => {
        const tile = appState.document.content!.createOrShowTile(kWebViewTileType)!
        const result = handler.notify?.({ interactiveFrame: tile }, { dirty: true, request: "indicateBusy" })
        expect(result?.success).toBe(true)
        expect(dirty).toHaveBeenCalledWith(true)
        expect(uiState.isBusy).toBe(true)
      })

      it("dirty doesn't change the document or add to its undo history", async () => {
        const { document } = appState
        const treeManager = document.treeManagerAPI as Instance<typeof TreeManager>
        const historySettled = () => when(() => treeManager.activeHistoryEntries.length === 0, { timeout: 2000 })
        const tile = document.content!.createOrShowTile(kWebViewTileType)!
        document.treeMonitor!.enableMonitoring()
        try {
          await historySettled()
          const undoLevels = treeManager.undoManager.undoLevels
          const redoLevels = treeManager.undoManager.redoLevels
          const historyLength = treeManager.document.history.length
          const revisionId = treeManager.revisionId
          const snapshot = JSON.stringify(getSnapshot(document))

          expect(handler.notify?.({ interactiveFrame: tile }, { dirty: true }).success).toBe(true)
          await historySettled()

          expect(dirty).toHaveBeenCalledWith(true)
          expect(treeManager.undoManager.undoLevels).toBe(undoLevels)
          expect(treeManager.undoManager.redoLevels).toBe(redoLevels)
          expect(treeManager.document.history.length).toBe(historyLength)
          expect(treeManager.revisionId).toBe(revisionId)
          expect(JSON.stringify(getSnapshot(document))).toBe(snapshot)
        } finally {
          document.treeMonitor!.disableMonitoring()
        }
      })

      it("dirty doesn't mark the document dirty without an interactiveFrame", () => {
        expect(handler.notify?.({}, { dirty: true }).success).toBe(false)
        expect(dirty).not.toHaveBeenCalled()
      })

      it("dirty succeeds when there is no CFM", () => {
        appState.setCFM(undefined as unknown as CloudFileManager)
        const tile = appState.document.content!.createOrShowTile(kWebViewTileType)!
        expect(handler.notify?.({ interactiveFrame: tile }, { dirty: true }).success).toBe(true)
        expect(dirty).not.toHaveBeenCalled()
      })
    })

    describe("image", () => {
      // 16x16 red PNG and 1x1 transparent GIF
      const pngContent = "iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAAFklEQVR4nGO4o6FBEmIY1TCqYfhqAAAy" +
        "BCwQhvh37QAAAABJRU5ErkJggg=="
      const gifContent = "R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"
      const dirty = jest.fn()
      const saveSecondaryFileAsDialog = jest.fn()

      beforeEach(() => {
        dirty.mockClear()
        saveSecondaryFileAsDialog.mockClear()
        appState.setCFM({ client: { dirty, saveSecondaryFileAsDialog } } as unknown as CloudFileManager)
      })

      afterEach(() => {
        appState.setCFM(undefined as unknown as CloudFileManager)
      })

      it.each([
        ["PNG", `data:image/png;base64,${pngContent}`, pngContent, "png", "image/png"],
        ["GIF", `data:image/gif;base64,${gifContent}`, gifContent, "gif", "image/gif"],
        ["URL-safe GIF", `data:image/gif;base64,${gifContent.replace(/\//g, "_")}`, gifContent, "gif", "image/gif"]
      ])("a %s opens the save dialog with its base64 content, extension and MIME type",
      (_type, image, content, extension, mimeType) => {
        const tile = appState.document.content!.createOrShowTile(kWebViewTileType)!
        const result = handler.notify?.({ interactiveFrame: tile }, { image })
        expect(result?.success).toBe(true)
        expect(saveSecondaryFileAsDialog).toHaveBeenCalledTimes(1)
        expect(saveSecondaryFileAsDialog).toHaveBeenCalledWith(content, extension, mimeType, expect.any(Function))
        expect(dirty).not.toHaveBeenCalled()
      })

      it.each([
        ["an unsupported image type", `data:image/jpeg;base64,${pngContent}`],
        ["a non-image type", `data:text/plain;base64,${pngContent}`],
        ["a data URI that isn't base64", "data:image/png,abc"],
        ["a data URI with no content", "data:image/png;base64,"],
        ["a data URI whose content isn't valid base64", "data:image/png;base64,not*base64!"],
        ["a string that isn't a data URI", pngContent],
        ["an empty string", ""],
        ["a number", 42],
        ["an object", { image: "data:image/png;base64,abc" }]
      ])("%s returns an error and doesn't open the save dialog", (_desc, image) => {
        const tile = appState.document.content!.createOrShowTile(kWebViewTileType)!
        const result = handler.notify?.({ interactiveFrame: tile }, { image } as any)
        expect(result).toEqual({
          success: false,
          values: { error: `Failed to parse image data uri: ${String(image).slice(0, 20)}` }
        })
        expect(saveSecondaryFileAsDialog).not.toHaveBeenCalled()
      })

      it("dirty, image and indicateBusy in one message all take effect", () => {
        const tile = appState.document.content!.createOrShowTile(kWebViewTileType)!
        expect(uiState.isBusy).toBe(false)
        const result = handler.notify?.({ interactiveFrame: tile }, {
          dirty: true, image: `data:image/png;base64,${pngContent}`, request: "indicateBusy"
        })
        expect(result?.success).toBe(true)
        expect(dirty).toHaveBeenCalledWith(true)
        expect(saveSecondaryFileAsDialog).toHaveBeenCalledWith(pngContent, "png", "image/png", expect.any(Function))
        expect(uiState.isBusy).toBe(true)
      })

      it("an invalid image prevents dirty and the request from taking effect", () => {
        const tile = appState.document.content!.createOrShowTile(kWebViewTileType)!
        expect(uiState.isBusy).toBe(false)
        const image = `data:image/jpeg;base64,${pngContent}`
        const result = handler.notify?.({ interactiveFrame: tile }, { dirty: true, image, request: "indicateBusy" })
        expect(result).toEqual({
          success: false,
          values: { error: `Failed to parse image data uri: ${image.slice(0, 20)}` }
        })
        expect(dirty).not.toHaveBeenCalled()
        expect(saveSecondaryFileAsDialog).not.toHaveBeenCalled()
        expect(uiState.isBusy).toBe(false)
      })

      it("an image succeeds when there is no CFM", () => {
        appState.setCFM(undefined as unknown as CloudFileManager)
        const tile = appState.document.content!.createOrShowTile(kWebViewTileType)!
        const result = handler.notify?.({ interactiveFrame: tile }, { image: `data:image/png;base64,${pngContent}` })
        expect(result?.success).toBe(true)
        expect(saveSecondaryFileAsDialog).not.toHaveBeenCalled()
      })
    })

    // Unrecognized requests return success to avoid breaking plugins.
    it("returns success for unrecognized requests", () => {
      const tile = appState.document.content!.createOrShowTile(kWebViewTileType)!
      const result = handler.notify?.({ interactiveFrame: tile }, { request: "unknownRequest" })
      expect(result?.success).toBe(true)
    })
  })
})
