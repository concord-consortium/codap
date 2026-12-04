import { Flex, Spacer } from "@chakra-ui/react"
import { observer } from "mobx-react-lite"
import React, { useCallback, useRef } from "react"
import { SetRequired } from "type-fest"
import { useRovingToolbarFocus } from "../../hooks/use-roving-toolbar-focus"
import { useRegisterSection } from "../../hooks/use-section-navigation"
import { getRedoStringKey, getUndoStringKey } from "../../models/history/codap-undo-types"
import {
  getTileComponentInfo, getTileComponentKeys, ITileComponentInfo
} from "../../models/tiles/tile-component-info"
import RedoIcon from "../../assets/icons/icon-redo.svg"
import UndoIcon from "../../assets/icons/icon-undo.svg"
import TileListIcon from "../../assets/icons/icon-tile-list.svg"
import GuideIcon from "../../assets/icons/icon-guide.svg"
import { DEBUG_UNDO } from "../../lib/debug"
import { IDocumentModel } from "../../models/document/document"
import { ITileModel } from "../../models/tiles/tile-model"
import {
  componentShowHideNotification, createTileNotification, deleteTileNotification
} from "../../models/tiles/tile-notifications"
import { getPartnerSetting } from "../../models/partner-settings/partner-settings"
import { persistentState } from "../../models/persistent-state"
import { uiState } from "../../models/ui-state"
import { t } from "../../utilities/translation/translate"
import { kWebViewTileType } from "../web-view/web-view-defs"
import { isWebViewModel } from "../web-view/web-view-model"
import { TilesListShelfButton } from "./tiles-list-button"
import { getCreateTileHistoryOptions } from "./tool-shelf-utilities"
import { PluginsButton } from "./plugins-button"
import { ToolShelfButton, ToolShelfTileButton } from "./tool-shelf-button"
import { GuideButton} from "./guide-button"

import "./tool-shelf.scss"

// Type for components known to have shelf properties
type IShelfTileComponentInfo = SetRequired<ITileComponentInfo, "shelf">
export function isShelfTileComponent(info?: ITileComponentInfo): info is IShelfTileComponentInfo {
  return !!info && "shelf" in info && info.shelf != null
}

function getGuideTileId(document: IDocumentModel) {
  const tiles = document?.content?.getTilesOfType(kWebViewTileType) ?? []
  const guideTile = tiles.find(tile => isWebViewModel(tile.content) && tile.content.isGuide)
  return guideTile?.id ?? ''
}

interface IRightButtonEntry {
  className?: string
  /** Required when the entry renders via `<ToolShelfButton>` (no `button` override).
   *  Entries that provide a `button` supply their own testid inside that component,
   *  so this is loosened to optional to allow those entries to omit it. */
  testId?: string
  icon: React.ReactElement
  labelKey: string
  hintKey: string
  button?: React.ReactElement
  isDisabled?: () => boolean
  onClick?: () => void
}

interface IProps {
  document: IDocumentModel
}
export const ToolShelf = observer(function ToolShelf({ document }: IProps) {
  const toolbarRef = useRef<HTMLDivElement>(null)
  useRegisterSection("toolshelf", toolbarRef, 1)
  const guideTileId = getGuideTileId(document)

  // Get all top-level toolbar buttons, excluding items inside dropdown menus
  const getToolbarButtons = useCallback(() => {
    if (!toolbarRef.current) return []
    const allButtons = toolbarRef.current.querySelectorAll<HTMLElement>("button")
    return Array.from(allButtons).filter(btn => !btn.closest(".tool-shelf-menu-list"))
  }, [])
  const { onFocusCapture, onKeyDownCapture } = useRovingToolbarFocus({
    dependencies: [guideTileId, persistentState.toolbarPosition],
    getItems: getToolbarButtons,
    orientation: persistentState.toolbarPosition === "Top" ? "horizontal" : "vertical"
  })

  if (uiState.standaloneMode) return null

  const undoManager = document?.treeManagerAPI?.undoManager
  const rightButtons: IRightButtonEntry[] = [
    {
      className: "undo-button",
      testId: "tool-shelf-button-undo",
      icon: <UndoIcon className="icon-undo"/>,
      labelKey: "DG.mainPage.mainPane.undoButton.title",
      hintKey: getUndoStringKey(undoManager),
      isDisabled: () => !document?.canUndo,
      onClick: () => {
        if (document?.canUndo) {
          document?.undoLastAction()
        }
      }
    },
    {
      className: "redo-button",
      testId: "tool-shelf-button-redo",
      icon: <RedoIcon className="icon-redo"/>,
      labelKey: "DG.mainPage.mainPane.redoButton.title",
      hintKey: getRedoStringKey(undoManager),
      isDisabled: () => !document?.canRedo,
      onClick: () => {
        if (document?.canRedo) {
          document.redoLastAction()
        }
      }
    },
    {
      icon: <TileListIcon className="icon-tile-list"/>,
      labelKey: "DG.ToolButtonData.tileListMenu.title",
      hintKey: "DG.ToolButtonData.tileListMenu.toolTip",
      button: <TilesListShelfButton key={t("DG.ToolButtonData.tileListMenu.title")} />
    },
    // only show the guide button if there is a guide tile in the document
    ...(
      guideTileId
        ? [{
          icon: <GuideIcon className="icon-guide"/>,
          labelKey: "DG.ToolButtonData.guideMenu.title",
          hintKey: "DG.ToolButtonData.guideMenu.toolTip",
          button: <GuideButton key={t("DG.ToolButtonData.guideMenu.title")} guideTileId={guideTileId} />
      }]
        : []
    )
  ]

  if (DEBUG_UNDO) {
    rightButtons.forEach(b => {
      if (b.className) {
        // eslint-disable-next-line no-console
        console.log(`ToolShelf Button "${b.className}": enabled: ${!b.isDisabled?.()} hint: ${t(b.hintKey)}`)
      }
    })
  }

  const keys = getTileComponentKeys()
  const tileComponentInfo = keys.map(key => getTileComponentInfo(key)).filter(info => isShelfTileComponent(info))
  tileComponentInfo.sort((a, b) => a.shelf.position - b.shelf.position)

  function handleTileButtonClick(tileType: string) {
    const tileInfo = getTileComponentInfo(tileType)
    const { showHide, undoStringKey, redoStringKey, log } = getCreateTileHistoryOptions(tileType, document?.content)

    let tile: Maybe<ITileModel>
    document?.content?.applyModelChange(() => {
      tile = document?.content?.createOrShowTile?.(tileType, { animateCreation: true })
      if (tile) tileInfo?.shelf?.afterCreate?.(tile.content)
    }, {
      notify: () => showHide ? componentShowHideNotification(tile, showHide) : createTileNotification(tile),
      // undoing removes the new component, or hides or shows the singleton again, as in V2
      // (document_controller.js:1113-1114 and :1644-1666); redoing repeats the original notice
      undoNotify: () => showHide
                          ? componentShowHideNotification(tile, showHide === "show" ? "hide" : "show")
                          : deleteTileNotification(tile),
      redoNotify: () => showHide ? componentShowHideNotification(tile, showHide) : createTileNotification(tile),
      undoStringKey,
      redoStringKey,
      log
    })
  }

  const tileButtons = tileComponentInfo.map((info, idx) => {
    if (!info) return null
    const { type, shelf: { ButtonComponent = ToolShelfTileButton, labelKey, hintKey } } = info
    return (
      ButtonComponent
        ? <ButtonComponent
            hint={t(hintKey)}
            key={`${type}-${idx}`}
            label={t(labelKey)}
            onClick={handleTileButtonClick}
            tileType={type}
          />
        : null
    )
  })

  return (
    <Flex
      ref={toolbarRef}
      className="tool-shelf"
      alignContent="center"
      data-testid="tool-shelf"
      role="toolbar"
      aria-label={t("V3.app.toolbar.ariaLabel")}
      aria-orientation={persistentState.toolbarPosition === "Top" ? "horizontal" : "vertical"}
      onFocusCapture={onFocusCapture}
      onKeyDownCapture={onKeyDownCapture}
    >
      <Flex className="tool-shelf-component-buttons">
        {tileButtons}
        {!getPartnerSetting("hidePlugins") && <PluginsButton />}
      </Flex>
      <Spacer />
      <Flex className="tool-shelf-right-buttons">
        {rightButtons.map(entry => {
          const { className, testId, icon, labelKey, hintKey, button } = entry
          return (
            button
              ? button
              : <ToolShelfButton
                  className={className}
                  disabled={entry.isDisabled?.()}
                  hint={t(hintKey)}
                  icon={icon}
                  key={labelKey}
                  label={t(labelKey)}
                  testId={testId ?? labelKey}
                  onClick={() => entry.onClick?.()}
                />
          )
        })}
      </Flex>
    </Flex>
  )
})
