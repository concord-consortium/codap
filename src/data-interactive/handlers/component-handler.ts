import { isCaseTableModel } from "../../components/case-table/case-table-model"
import {
  closeCaseTableNotification, openCaseTableNotification, reopenCaseTableNotification, resizeColumnsNotification
} from "../../components/case-table/case-table-notifications"
import { resizeAllColumns } from "../../components/case-table/case-table-utils"
import { isGraphContentModel } from "../../components/graph/models/graph-content-model"
import { isMapContentModel } from "../../components/map/models/map-content-model"
import { getCreateTileHistoryOptions } from "../../components/tool-shelf/tool-shelf-utilities"
import { isWebViewModel } from "../../components/web-view/web-view-model"
import { logMessageWithReplacement } from "../../lib/log-message"
import { appState } from "../../models/app-state"
import { INewTileOptions } from "../../models/codap/create-tile"
import { isFreeTileLayout, isFreeTileRow } from "../../models/document/free-tile-row"
import { getTileInfo } from "../../models/document/tile-utils"
import { getTileComponentInfo } from "../../models/tiles/tile-component-info"
import { ITileContentModel, ITileContentSnapshotWithType } from "../../models/tiles/tile-content"
import { getTileContentInfo } from "../../models/tiles/tile-content-info"
import { ITileModel } from "../../models/tiles/tile-model"
import {
  componentShowHideNotification, createTileNotification, deleteTileNotification, updateTileNotification
} from "../../models/tiles/tile-notifications"
import { uiState } from "../../models/ui-state"
import { toV2Id } from "../../utilities/codap-utils"
import { t } from "../../utilities/translation/translate"
import {
  kComponentTypeV2ToV3Map, kComponentTypeV3ToV2Map, V2Component, V2SpecificComponent
} from "../data-interactive-component-types"
import { registerDIHandler } from "../data-interactive-handler"
import {
  DIErrorResult, DIHandler, DIHandlerFnResult, DINotification, DIResources, DIValues, isErrorResult
} from "../data-interactive-types"
import { tileDimensionsFromContent, validDimensions } from "../data-interactive-utils"
import {
  componentNotFoundResult, errorResult, valuesRequiredResult
} from "./di-results"

export type CreateOrShowTileFn = (type: string, options?: INewTileOptions) => Maybe<ITileModel>

interface ICreateArgs {
  type: string  // v2 type
  values?: DIValues
  resources: DIResources
}

// An existing tile that a create shows instead of making another (the guide; see showExistingTile)
interface IShowExistingTile {
  tile: ITileModel
  // V2's undo strings (without their DG.Undo./DG.Redo. prefixes) and log message for showing it
  undoStrings: string
  log: string
}

interface ICreateResult {
  content?: ITileContentSnapshotWithType
  createOrShow?: CreateOrShowTileFn
  options?: INewTileOptions
  showExisting?: IShowExistingTile
}
export interface DIComponentHandler {
  create: (args: ICreateArgs) => ICreateResult | DIErrorResult,
  get: (content: ITileContentModel) => Maybe<Record<string, any>>
  update?: (content: ITileContentModel, values: DIValues) => DIHandlerFnResult
  // Checks an update before any of it, the component's generic properties included, is applied; an error
  // refuses the whole request
  validateUpdate?: (content: ITileContentModel, values: DIValues) => Maybe<DIErrorResult>
}

// registry of tile component handlers -- key is v2 tile type
const diComponentHandlers = new Map<string, DIComponentHandler>()

export function registerComponentHandler(type: string, handler: DIComponentHandler) {
  diComponentHandlers.set(type, handler)
}

// V2's undo strings by the component type a plugin sends. As in V2, case tables and case cards for a data
// context add no entry, and neither does a guideView's first create (a second shows the guide; see showExisting).
// The toolbar's strings are V2's for these types
const kShelfUndoTypes = new Set(["calculator", "graph", "map", "slider", "text"])
// and these types aren't on the toolbar, or its strings differ from V2's
const kCreateUndoStrings: Record<string, string> = {
  game: "game.add",
  image: "imageComponent.show",
  imageComponentView: "imageComponent.show",
  webView: "webView.show"
}

// As V2's addGuideView did for its one guide (document_controller.js:1493-1508): shows the tile, with an undo entry
// but no notice, and leaves its contents as they are. Unlike V2, which added an entry and logged even then, one
// already showing changes nothing to undo or log
function showExistingTile({ tile, undoStrings, log }: IShowExistingTile, type: string) {
  const { document } = appState
  const tileLayout = document.content?.getTileLayoutById(tile.id)
  const isHidden = isFreeTileLayout(tileLayout) && tileLayout.isHidden
  return document.applyModelChange(() => {
    if (isHidden) tileLayout.setHidden(false)
    return { success: true as const, values: { id: toV2Id(tile.id), title: tile.title, type } }
  }, {
    undoStringKey: `DG.Undo.${undoStrings}`,
    redoStringKey: `DG.Redo.${undoStrings}`,
    log: isHidden ? log : undefined
  })
}

export const diComponentHandler: DIHandler = {
  create(resources: DIResources, values?: DIValues) {
    if (!values) return valuesRequiredResult

    const { type, cannotClose, contentDimensions, dimensions, position, name, title: _title } = values as V2Component
    const { document } = appState

    // check if there's a registered handler for this type
    const handler = diComponentHandlers.get(type)
    if (handler) {
      const result = handler?.create({ type, values, resources })
      if (isErrorResult(result)) return result
      if (result.showExisting) return showExistingTile(result.showExisting, type)

      // Create the tile
      const { content, createOrShow, options } = result
      const defaultCreateOrShow: CreateOrShowTileFn =
        (_type, createOrShowOptions) => document.content?.createOrShowTile(_type, createOrShowOptions)
      const _createOrShow = createOrShow ?? defaultCreateOrShow
      const _options = options ?? {}
      const isPositionObject = position && typeof position !== "string"
      const x = isPositionObject ? position.left : undefined
      const y = isPositionObject ? position.top : undefined
      let tile: Maybe<ITileModel>
      // As the toolbar does: a singleton (the calculator) that isn't there or is hidden is shown, with V2's label
      const historyOptions = getCreateTileHistoryOptions(kComponentTypeV2ToV3Map[type], document.content)
      const { undoStringKey, redoStringKey } = historyOptions
      // The toolbar would hide a singleton already showing, but a plugin's create leaves it as it is, its title
      // included, so there is nothing to undo, announce or log, and the redo list is kept. The calculator is the
      // only singleton with a V2 type, and its handler always asks not to hide it. For it, anything but "show"
      // means it's showing: "hide", or undefined for one in a layout that can't hide it
      const isUnchanged = _options.setSingletonHidden === false && historyOptions.showHide !== "show"
      const showHide = isUnchanged ? undefined : historyOptions.showHide
      const log = isUnchanged ? undefined : historyOptions.log
      const undoStrings = kCreateUndoStrings[type]
      const undoOptions = isUnchanged ? {} : kShelfUndoTypes.has(type)
        ? { undoStringKey, redoStringKey }
        : undoStrings ? { undoStringKey: `DG.Undo.${undoStrings}`, redoStringKey: `DG.Redo.${undoStrings}` } : {}
      return document.applyModelChange(() => {
        const title = isUnchanged ? undefined : _title ?? name
        const _cannotClose = cannotClose != null ? !!cannotClose : undefined
        // as in V2, dimensions is the whole tile, title bar included; contentDimensions is the plugin's own area,
        // to which CODAP adds its title bar, and wins side by side
        const tileSize = {
          ...validDimensions(dimensions), ...tileDimensionsFromContent(validDimensions(contentDimensions))
        }
        const newTileOptions = {
          cannotClose: _cannotClose, content, ...tileSize, position, x, y, name: isUnchanged ? undefined : name,
          title, ..._options
        }
        tile = _createOrShow(kComponentTypeV2ToV3Map[type], newTileOptions)
        if (!tile) return errorResult(t("V3.DI.Error.componentNotCreated"))

        return {
          success: true,
          values: {
            id: toV2Id(tile.id),
            title: tile.title,
            type
          }
        }
      }, {
        // Wrap each helper in a function so it runs AFTER applyModelChange's actionFn assigns
        // `tile`. Evaluating notifications inline would call them with tile=undefined,
        // producing no notification (the helpers return undefined for falsy tile).
        // openCaseTableNotification no-ops for non-case-table tiles, so it's safe to call
        // unconditionally here (V2-plugin compat for the case-table create path, CODAP-1353).
        notify: isUnchanged ? undefined : [() => createTileNotification(tile), () => openCaseTableNotification(tile)],
        // undoing removes the component, or hides the calculator it showed, as the toolbar does;
        // redoing repeats the original
        undoNotify: isUnchanged ? undefined : () => showHide
                            ? componentShowHideNotification(tile, showHide === "show" ? "hide" : "show")
                            : deleteTileNotification(tile),
        redoNotify: isUnchanged
                      ? undefined
                      : () => showHide ? componentShowHideNotification(tile, showHide) : createTileNotification(tile),
        ...undoOptions,
        keepRedo: isUnchanged,
        log,
        // Don't echo the create back to the requesting plugin — Story Builder otherwise treats
        // notifications about its own DI-API actions as document edits and marks the current
        // moment as unsaved (CODAP-1307).
        excludeTileId: resources.interactiveFrame?.id
      })
    }

    return errorResult(t("V3.DI.Error.unsupportedComponent", { vars: [type] }))
  },

  delete(resources: DIResources) {
    const { component } = resources
    if (!component) return componentNotFoundResult

    // The Importer closes itself once it has imported the data. Opening it isn't an undoable step,
    // so closing it isn't either; otherwise Undo would reopen it.
    const isImporterClosingItself = resources.interactiveFrame?.id === component.id &&
      isWebViewModel(component.content) && component.content.isImporter
    const { document } = appState
    document.applyModelChange(() => {
      document.content?.deleteOrHideTile(component.id)
    }, {
      notify: closeCaseTableNotification(component) ?? deleteTileNotification(component),
      // undoing brings the component back; redoing closes it again
      undoNotify: reopenCaseTableNotification(component) ?? createTileNotification(component),
      redoNotify: closeCaseTableNotification(component) ?? deleteTileNotification(component),
      // as in V2, closing a component is undoable and logged, as it is from its close box
      log: logMessageWithReplacement("Close component: %@", {tileType: component.content.type}, "component"),
      ...(isImporterClosingItself ? {} : {
        undoStringKey: "DG.Undo.component.close",
        redoStringKey: "DG.Redo.component.close"
      }),
      excludeTileId: resources.interactiveFrame?.id
    })

    return { success: true }
  },

  get(resources: DIResources) {
    const { component } = resources
    if (!component) return componentNotFoundResult

    const { cannotClose, content, id, _isResizable, name: _name, _title } = component
    const v2Id = toV2Id(id)
    const name = _name || undefined
    const { dimensions, position } = getTileInfo(id)
    const generalValues = {
      cannotClose,
      dimensions,
      id: v2Id,
      isResizable: _isResizable,
      name,
      position,
      title: _title,
      type: kComponentTypeV3ToV2Map[content.type]
    }

    let values: Maybe<V2SpecificComponent>

    // check if there's a registered handler for this type
    const v2Type = getTileContentInfo(content.type)?.getV2Type?.(content) ?? kComponentTypeV3ToV2Map[content.type]
    const handler = diComponentHandlers.get(v2Type)
    if (handler) {
      values = { ...generalValues, ...handler?.get(content) } as V2SpecificComponent
    }

    if (values) return { success: true, values }
    return { success: false, values: { error: "Unsupported component type"} }
  },

  notify(resources: DIResources, values?: DIValues) {
    const { component } = resources
    if (!component) return componentNotFoundResult

    if (!values) return valuesRequiredResult

    const { request } = values as DINotification
    switch (request) {
      case "select":
        uiState.setFocusedTile(component.id)
        break
      case "autoScale": {
        const { content } = component
        if (isGraphContentModel(content)) {
          // as in V2 (graph_controller.js:500-508) and the inspector's rescale button: a labeled,
          // logged undo entry that sends rescaleGraph
          content.applyModelChange(() => content.rescale(), {
            notify: () => updateTileNotification("rescaleGraph", {}, component),
            excludeTileId: resources.interactiveFrame?.id,
            undoStringKey: "DG.Undo.axisDilate",
            redoStringKey: "DG.Redo.axisDilate",
            log: { message: "Rescale axes from data", args: {}, category: "plot" }
          })
        } else if (isMapContentModel(content)) {
          // as the inspector's rescale button does, and as in V2, where fitting the map's bounds was an
          // undoable map.fitBounds that sent `change map coordinates` (map_controller.js:893-895,
          // map_view.js:532-575). The map records the entry once leaflet has finished moving.
          content.rescale("DG.Undo.map.fitBounds", "DG.Redo.map.fitBounds")
        } else if (isCaseTableModel(content)) {
          // V2's resize-all path (case_table_controller.js:1136) is undoable and emits
          // `resize columns`. Mirror that here so plugin-initiated rescales are also
          // undoable and visible to V2 plugins (CODAP-1353).
          //
          // Don't echo the notification back to the requesting plugin — Story Builder
          // otherwise treats notifications about its own DI-API actions as document edits
          // and marks the current moment as unsaved (CODAP-1307), matching the pattern
          // used by the create/update/delete handlers in this file.
          content.applyModelChange(() => {
            resizeAllColumns(content)
          }, {
            notify: () => resizeColumnsNotification(component),
            excludeTileId: resources.interactiveFrame?.id,
            log: {message: "Resize all columns", args:{}, category: "table"},
            undoStringKey: "DG.Undo.caseTable.resizeColumns",
            redoStringKey: "DG.Redo.caseTable.resizeColumns"
          })
        } else {
          return errorResult(t("V3.DI.Error.componentDoesNotSupportRescale"))
        }
        break
      }
    }

    return { success: true }
  },

  update(resources: DIResources, values?: DIValues) {
    const { component } = resources
    if (!component) return componentNotFoundResult
    const { content } = component

    if (!values) return valuesRequiredResult

    const v2Type = getTileContentInfo(content.type)?.getV2Type?.(content) ?? kComponentTypeV3ToV2Map[content.type]
    const handler = diComponentHandlers.get(v2Type)
    if (typeof values === "object" && !Array.isArray(values)) {
      const error = handler?.validateUpdate?.(content, values)
      if (error) return error
    }

    // We don't want to notify if the request to update is coming from the component itself. Doing so causes
    // Story Builder to mark the selected moment as changed.
    // Also exclude the requesting plugin from cross-component updates (e.g. Story Builder updating its
    // narrative text box) so it doesn't receive an echo of its own action — same root cause as
    // CODAP-1307.
    const options = resources.interactiveFrame?.id === component.id ? { }
      : {
          notify: updateTileNotification("update", values, component),
          excludeTileId: resources.interactiveFrame?.id
        }
    let result: DIHandlerFnResult | undefined
    component.applyModelChange(() => {
      if (!values || typeof values !== "object" || Array.isArray(values)) return

      // Handle updating generic component features
      const { cannotClose, dimensions, isResizable, isVisible, name, position, title } = values as Partial<V2Component>
      // Support currentGameName as V2 alias for name (used by game/plugin components)
      const currentGameName = "currentGameName" in values && typeof values.currentGameName === "string"
        ? values.currentGameName : undefined
      if (cannotClose != null) component.setCannotClose(!!cannotClose)
      if (isResizable != null) component.setIsResizable(isResizable)
      if (name != null) component.setName(name)
      else if (currentGameName != null) component.setName(currentGameName)
      // An empty title clears it, so the tile falls back to its name or default title. As in V2, a number is used
      // as the title; other values are ignored.
      if (typeof title === "string" || typeof title === "number") component.setTitle(String(title) || undefined)
      // TODO Handle string positions?
      const _position = position && typeof position !== "string" ? position : undefined
      if (dimensions || _position || isVisible != null) {
        const row = appState.document.content?.findRowContainingTile(component.id)
        const freeTileRow = row && isFreeTileRow(row) ? row : undefined

        if (dimensions) {
          const currentDimensions = freeTileRow?.getTileDimensions(component.id) ?? {}
          const tileType = component.content.type
          const { constrainApiDimensions } = getTileComponentInfo(tileType) || {}
          // as in update interactiveFrame, a side that isn't a positive number keeps its current value
          const size = validDimensions(dimensions)
          const newDimensions = constrainApiDimensions?.(component, size) ?? size
          freeTileRow?.setTileDimensions(component.id, { ...currentDimensions, ...newDimensions })
        }

        const currentPosition = freeTileRow?.getTilePosition(component.id) ?? {}
        const newPosition = { ...currentPosition, ..._position }
        if (_position) freeTileRow?.setTilePosition(component.id, { x: newPosition.left, y: newPosition.top })

        if (isVisible != null) {
          freeTileRow?.setTileHidden(component.id, !isVisible)
        }
      }

      // Handle updating type specific features
      if (handler) {
        result = handler.update?.(content, values) ?? { success: true }
      }
    }, options)

    return result ?? errorResult(t("V3.DI.Error.unsupportedComponent", { vars: [content.type] }))
  }
}

registerDIHandler("component", diComponentHandler)
