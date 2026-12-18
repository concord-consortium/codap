import { V2Game, V2Guide, V2WebView } from "../../data-interactive/data-interactive-component-types"
import { DIComponentInfo } from "../../data-interactive/data-interactive-types"
import { diComponentHandler } from "../../data-interactive/handlers/component-handler"
import { testGetComponent } from "../../data-interactive/handlers/component-handler-test-utils"
import { appState } from "../../models/app-state"
import { isFreeTileRow } from "../../models/document/free-tile-row"
import { getTileComponentInfo } from "../../models/tiles/tile-component-info"
import { toV3Id } from "../../utilities/codap-utils"
import {
  kV2GameType, kV2GuideViewType, kV2ImageComponentViewType, kV2ImageType, kWebViewTileType
} from "./web-view-defs"
import { IWebViewModel, isWebViewModel } from "./web-view-model"
import {
  kDefaultWebViewHeight, kDefaultWebViewWidth, kWebViewIdPrefix
} from "./web-view-registration"

describe("DataInteractive ComponentHandler WebView and Game", () => {
  const handler = diComponentHandler
  const documentContent = appState.document.content!

  it("create, get, and update webView and game work", () => {
    // Create a blank webView
    expect(documentContent.tileMap.size).toBe(0)
    const result = handler.create!({}, { type: "webView" })
    expect(result.success).toBe(true)
    expect(documentContent.tileMap.size).toBe(1)
    const resultValues = result.values as DIComponentInfo
    const tile = documentContent.tileMap.get(toV3Id(kWebViewIdPrefix, resultValues.id!))!
    expect(tile).toBeDefined()
    expect(isWebViewModel(tile.content)).toBe(true)

    // Delete webView tile
    const deleteResult = handler.delete?.({ component: tile })
    expect(deleteResult?.success).toBe(true)
    expect(documentContent.tileMap.size).toBe(0)

    // Create webView with url
    const wikipediaUrl = "https://wikipedia.org"
    const result2 = handler.create!({}, { type: "webView", URL: wikipediaUrl })
    expect(result2.success).toBe(true)
    expect(documentContent.tileMap.size).toBe(1)
    const result2Values = result2.values as DIComponentInfo
    const tile2 = documentContent.tileMap.get(toV3Id(kWebViewIdPrefix, result2Values.id!))!
    expect(tile2).toBeDefined()
    expect(isWebViewModel(tile2.content)).toBe(true)
    expect((tile2.content as IWebViewModel).url).toBe(wikipediaUrl)

    // Get webView
    testGetComponent(tile2, handler, (webViewTile, values) => {
      const { URL } = values as V2WebView
      expect(URL).toBe((webViewTile.content as IWebViewModel).url)
    })

    // Update webView
    expect(tile2.cannotClose).toBeUndefined()
    expect(tile2.title).toBe("wikipedia")
    const row = appState.document.content?.findRowContainingTile(tile2.id)
    const freeTileRow = row && isFreeTileRow(row) ? row : undefined
    const tileLayout = freeTileRow?.getNode(tile2.id)
    expect(tileLayout?.x).toBe(100)
    expect(tileLayout?.y).toBe(100)
    expect(tileLayout?.height).toBe(kDefaultWebViewHeight)
    expect(tileLayout?.width).toBe(kDefaultWebViewWidth)
    const newValue = 50
    const title = "New Title"
    expect(handler.update?.({ component: tile2 }, {
      cannotClose: true,
      dimensions: { height: newValue, width: newValue },
      position: { left: newValue, top: newValue },
      title
    }).success).toBe(true)
    expect(tile2.cannotClose).toBe(true)
    expect(tile2.title).toBe(title)
    expect(tileLayout?.x).toBe(newValue)
    expect(tileLayout?.y).toBe(newValue)
    expect(tileLayout?.height).toBe(newValue)
    expect(tileLayout?.width).toBe(newValue)

    // Create game with url
    const multiDataUrl = "https://codap.concord.org/multidata-plugin/"
    const result3 = handler.create!({}, { type: "game", URL: multiDataUrl })
    expect(result3.success).toBe(true)
    expect(documentContent.tileMap.size).toBe(2)
    const result3Values = result3.values as DIComponentInfo
    const tile3 = documentContent.tileMap.get(toV3Id(kWebViewIdPrefix, result3Values.id!))!
    expect(tile3).toBeDefined()
    expect(isWebViewModel(tile3.content)).toBe(true)
    const gameModel = tile3.content as IWebViewModel
    expect(gameModel.url).toBe(multiDataUrl)

    // Get game
    gameModel.setSubType("plugin") // This would normally be set automatically when the plugin connects to codap
    testGetComponent(tile3, handler, (gameTile, values) => {
      const { URL } = values as V2Game
      expect(URL).toBe((gameTile.content as IWebViewModel).url)
      expect((gameTile.content as IWebViewModel).subType).toBe("plugin")
      // plugins should not show inspector
      expect(getTileComponentInfo(gameTile.content.type)?.hideInspector?.(gameTile)).toBe(true)
    }, { type: kV2GameType })

    // Test currentGameUrl alias for URL
    const newGameUrl = "https://codap.concord.org/other-plugin/"
    expect(handler.update?.({ component: tile3 }, { currentGameUrl: newGameUrl }).success).toBe(true)
    expect(gameModel.url).toBe(newGameUrl)

    // Test currentGameName alias for name
    expect(handler.update?.({ component: tile3 }, { currentGameName: "My Plugin" }).success).toBe(true)
    expect(tile3.name).toBe("My Plugin")

    // Test that name takes precedence over currentGameName when both are provided
    expect(handler.update?.({ component: tile3 }, { name: "Primary Name", currentGameName: "Alias Name" }).success)
      .toBe(true)
    expect(tile3.name).toBe("Primary Name")
  })

  it("create, get, and update imageComponentView work", () => {
    const imageUrl = "https://example.com/images/walkingrates-50-percent.png"
    const tileCountBefore = documentContent.tileMap.size

    // Create image tile with URL
    const result = handler.create!({}, {
      type: "imageComponentView",
      URL: imageUrl,
      name: "my-image",
      title: "Walking Rates"
    })
    expect(result.success).toBe(true)
    expect(documentContent.tileMap.size).toBe(tileCountBefore + 1)
    const resultValues = result.values as DIComponentInfo
    expect(resultValues.type).toBe("imageComponentView")
    const tile = documentContent.tileMap.get(toV3Id(kWebViewIdPrefix, resultValues.id!))!
    expect(tile).toBeDefined()
    expect(isWebViewModel(tile.content)).toBe(true)
    const content = tile.content as IWebViewModel
    expect(content.url).toBe(imageUrl)
    expect(tile.title).toBe("Walking Rates")
    expect(tile.name).toBe("my-image")

    // Get image tile — should return imageComponentView type when subType is "image"
    content.setSubType("image")
    testGetComponent(tile, handler, (_tile, values) => {
      const { URL, type } = values as V2WebView
      expect(URL).toBe(imageUrl)
      expect(type).toBe(kV2ImageComponentViewType)
    }, { type: kV2ImageComponentViewType })

    // Update URL
    const newUrl = "https://example.com/images/other-image.png"
    expect(handler.update?.({ component: tile }, { URL: newUrl }).success).toBe(true)
    expect(content.url).toBe(newUrl)

    // Update common properties (position, dimensions, cannotClose)
    const row = appState.document.content?.findRowContainingTile(tile.id)
    const freeTileRow = row && isFreeTileRow(row) ? row : undefined
    const tileLayout = freeTileRow?.getNode(tile.id)
    expect(handler.update?.({ component: tile }, {
      cannotClose: true,
      dimensions: { height: 200, width: 300 },
      position: { left: 75, top: 125 }
    }).success).toBe(true)
    expect(tile.cannotClose).toBe(true)
    expect(tileLayout?.height).toBe(200)
    expect(tileLayout?.width).toBe(300)
    expect(tileLayout?.x).toBe(75)
    expect(tileLayout?.y).toBe(125)
  })

  it("update and get guide view items and currentItemIndex work", () => {
    const guideResult = handler.create!({}, { type: "webView", URL: "https://example.com/page1" })
    expect(guideResult.success).toBe(true)
    const guideValues = guideResult.values as DIComponentInfo
    const guideTile = documentContent.tileMap.get(toV3Id(kWebViewIdPrefix, guideValues.id!))!
    expect(guideTile).toBeDefined()
    const guideModel = guideTile.content as IWebViewModel

    guideModel.setSubType("guide")
    guideModel.setGuidePages([
      { title: "Page 1", url: "https://example.com/page1" },
      { title: "Page 2", url: "https://example.com/page2" },
      { title: "Page 3", url: "https://example.com/page3" }
    ])

    expect(guideModel.isGuide).toBe(true)
    expect(guideModel.pages.length).toBe(3)
    expect(guideModel.pageIndex).toBe(0)
    expect(guideModel.url).toBe("https://example.com/page1")

    // Get guide - should return items and currentItemIndex
    testGetComponent(guideTile, handler, (tile, values) => {
      const guideVals = values as V2Guide
      expect(guideVals.items).toBeDefined()
      expect(guideVals.items?.length).toBe(3)
      expect(guideVals.items?.[0].itemTitle).toBe("Page 1")
      expect(guideVals.items?.[0].url).toBe("https://example.com/page1")
      expect(guideVals.currentItemIndex).toBe(0)
    }, { type: kV2GuideViewType })

    // Update currentItemIndex
    expect(handler.update?.({ component: guideTile }, { currentItemIndex: 2 }).success).toBe(true)
    expect(guideModel.pageIndex).toBe(2)
    expect(guideModel.url).toBe("https://example.com/page3")

    // Update items
    const newItems = [
      { itemTitle: "New Page 1", url: "https://example.com/new1" },
      { itemTitle: "New Page 2", url: "https://example.com/new2" }
    ]
    expect(handler.update?.({ component: guideTile }, { items: newItems }).success).toBe(true)
    expect(guideModel.pages.length).toBe(2)
    expect(guideModel.pages[0].title).toBe("New Page 1")
    expect(guideModel.pages[0].url).toBe("https://example.com/new1")
    // pageIndex should be clamped to valid range (was 2, now max is 1)
    expect(guideModel.pageIndex).toBe(1)
    expect(guideModel.url).toBe("https://example.com/new2")

    // Update both items and currentItemIndex together
    expect(handler.update?.({ component: guideTile }, {
      items: [
        { itemTitle: "A", url: "https://a.com" },
        { itemTitle: "B", url: "https://b.com" },
        { itemTitle: "C", url: "https://c.com" }
      ],
      currentItemIndex: 1
    }).success).toBe(true)
    expect(guideModel.pages.length).toBe(3)
    expect(guideModel.pageIndex).toBe(1)
    expect(guideModel.url).toBe("https://b.com")
  })

  it("create makes the kind of web view requested, as V2's separate components did", () => {
    const createWebView = (values: Record<string, unknown>) => {
      const result = handler.create!({}, values)
      expect(result.success).toBe(true)
      const tile = documentContent.tileMap.get(toV3Id(kWebViewIdPrefix, (result.values as DIComponentInfo).id!))!
      return { result, tile, model: tile.content as IWebViewModel }
    }
    const reportedType = (tile: ReturnType<typeof createWebView>["tile"]) =>
      (handler.get!({ component: tile }).values as V2WebView).type

    // a game is a plugin before it connects
    const game = createWebView({ type: kV2GameType, URL: "https://example.com/plugin/" })
    expect(game.model.subType).toBe("plugin")
    expect(reportedType(game.tile)).toBe(kV2GameType)

    // a plain web view has no kind
    const webView = createWebView({ type: "webView", URL: "https://example.com/page" })
    expect(webView.model.subType).toBeUndefined()
    expect(reportedType(webView.tile)).toBe("webView")

    // a guide gets its pages and shows the current one; closing it hides it
    const removeGuides = () => documentContent.getTilesOfType(kWebViewTileType)
      .filter(tile => isWebViewModel(tile.content) && tile.content.isGuide)
      .forEach(tile => documentContent.deleteTile(tile.id))
    removeGuides()
    const items = [
      { itemTitle: "One", url: "https://example.com/one" },
      { itemTitle: "Two", url: "https://example.com/two" }
    ]
    const guide = createWebView({ type: kV2GuideViewType, items, currentItemIndex: 1 })
    expect(guide.model.isGuide).toBe(true)
    expect(guide.model.pages.map(page => page.title)).toEqual(["One", "Two"])
    expect(guide.model.pageIndex).toBe(1)
    expect(guide.model.url).toBe("https://example.com/two")
    const guideValues = handler.get!({ component: guide.tile }).values as V2Guide
    expect(guideValues).toMatchObject({ type: kV2GuideViewType, currentItemIndex: 1, items })
    expect(handler.update!({ component: guide.tile }, { currentItemIndex: 0 }).success).toBe(true)
    expect(guide.model.url).toBe("https://example.com/one")
    expect(handler.delete!({ component: guide.tile }).success).toBe(true)
    expect(documentContent.tileMap.has(guide.tile.id)).toBe(true)
    expect(documentContent.isTileHidden(guide.tile.id)).toBe(true)

    // as in V2, a document has one guide: another create shows it, leaving its pages as they are
    const again = createWebView({ type: kV2GuideViewType, items: [{ itemTitle: "X", url: "https://x.com" }] })
    expect(again.tile).toBe(guide.tile)
    expect(documentContent.isTileHidden(guide.tile.id)).toBe(false)
    expect(guide.model.pages.map(page => page.title)).toEqual(["One", "Two"])

    // a guide with no items, or an index past the end
    removeGuides()
    const urlOnly = createWebView({ type: kV2GuideViewType, URL: "https://example.com/guide" })
    expect(urlOnly.model).toMatchObject({ subType: "guide", pageIndex: 0, url: "https://example.com/guide" })
    // sending its own values back keeps its URL
    const urlOnlyValues = handler.get!({ component: urlOnly.tile }).values as V2Guide
    expect(handler.update!({ component: urlOnly.tile },
      { URL: urlOnlyValues.URL, items: urlOnlyValues.items, currentItemIndex: urlOnlyValues.currentItemIndex })
      .success).toBe(true)
    expect(urlOnly.model.url).toBe("https://example.com/guide")
    // and so does an update without a URL
    expect(handler.update!({ component: urlOnly.tile }, { currentItemIndex: 0 }).success).toBe(true)
    expect(urlOnly.model.url).toBe("https://example.com/guide")
    expect(handler.update!({ component: urlOnly.tile }, { items: [] }).success).toBe(true)
    expect(urlOnly.model.url).toBe("https://example.com/guide")
    // with pages, the current page's URL wins
    expect(handler.update!({ component: urlOnly.tile }, { URL: "https://example.com/other", items }).success)
      .toBe(true)
    expect(urlOnly.model.url).toBe("https://example.com/one")
    expect(handler.update!({ component: urlOnly.tile }, { URL: "https://example.com/other" }).success).toBe(true)
    expect(urlOnly.model.url).toBe("https://example.com/one")
    // so does a page with no URL, as it does after an update
    removeGuides()
    const noUrlPage = createWebView({ type: kV2GuideViewType, items: [{ itemTitle: "One" }], URL: "https://x.com" })
    expect(noUrlPage.model.url).toBe("")
    removeGuides()
    expect(createWebView({ type: kV2GuideViewType, items, currentItemIndex: 5 }).model.pageIndex).toBe(1)
    // and an index that isn't a number shows the first page
    removeGuides()
    const badIndex = createWebView({ type: kV2GuideViewType, items, currentItemIndex: "abc" })
    expect(badIndex.model).toMatchObject({ pageIndex: 0, url: "https://example.com/one" })

    // items that aren't an array of objects with string titles and urls are refused; a null itemTitle or url is
    // allowed, as V2's documents write them
    removeGuides()
    for (const badItems of ["one", [1], [["a", "b"]], [{ itemTitle: 1, url: "https://x.com" }]]) {
      expect(handler.create!({}, { type: kV2GuideViewType, items: badItems })).toEqual({ success: false,
        values: { error: "items must be an array of objects whose itemTitle and url are strings" } })
    }
    expect(documentContent.getTilesOfType(kWebViewTileType).some(tile => (tile.content as IWebViewModel).isGuide))
      .toBe(false)
    const nullItems = createWebView({ type: kV2GuideViewType, items: [{ itemTitle: null, url: "https://x.com" }] })
    expect(nullItems.model.pages.map(page => [page.title, page.url])).toEqual([[undefined, "https://x.com"]])
    expect(handler.update!({ component: nullItems.tile }, { items: 5 }).success).toBe(false)
    expect(nullItems.model.pages.length).toBe(1)
    // the second create checks its items too, though it ignores them
    expect(handler.create!({}, { type: kV2GuideViewType, items: "one" }).success).toBe(false)

    // an image, by either name, reports as imageComponentView; the reply echoes the type sent, as V2's did
    const imageUrl = "https://example.com/images/picture.png"
    for (const type of [kV2ImageType, kV2ImageComponentViewType]) {
      const image = createWebView({ type, URL: imageUrl })
      expect((image.result.values as DIComponentInfo).type).toBe(type)
      expect(image.model.isImage).toBe(true)
      expect(image.model.url).toBe(imageUrl)
      expect(reportedType(image.tile)).toBe(kV2ImageComponentViewType)
    }
  })
})
