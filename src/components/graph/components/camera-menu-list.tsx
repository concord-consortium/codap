import { observer } from "mobx-react-lite"
import { MenuItem } from "react-aria-components"
import { useCfmContext } from "../../../hooks/use-cfm-context"
import { useTileModelContext } from "../../../hooks/use-tile-model-context"
import { logMessageWithReplacement } from "../../../lib/log-message"
import { appState } from "../../../models/app-state"
import { getPartnerSetting } from "../../../models/partner-settings/partner-settings"
import { updateTileNotification } from "../../../models/tiles/tile-notifications"
import { parseImageDataUri } from "../../../utilities/image-utils"
import { t } from "../../../utilities/translation/translate"
import { openInDrawTool } from "../../data-display/data-display-image-utils"
import { InspectorMenuContent } from "../../inspector-panel"
import { isGraphContentModel } from "../models/graph-content-model"

export const CameraMenuList = observer(function CameraMenuList() {
  const tile = useTileModelContext().tile
  const graphModel = isGraphContentModel(tile?.content) ? tile?.content : undefined
  const cfm = useCfmContext()
  const backgroundImage = graphModel?.plotBackgroundImage
  const backgroundImageIsLocked = graphModel?.plotBackgroundImageLockInfo?.locked ?? false
  const xAndOrYIsNumeric = graphModel?.getNumericAxis('bottom') ||
    graphModel?.getNumericAxis('left')

  const addBackgroundImage = () => {
    const handleAbnormal = () => {
      console.error("Abort or error on file read.")
    }

    const handleRead = function (this: FileReader) {
      if (!graphModel) return
      const result = this.result as string | null
      if (result) {
        graphModel?.applyModelChange(
          () => graphModel.setBackgroundImage(result),
          {
            undoStringKey: "DG.Undo.graph.addBackgroundImage",
            redoStringKey: "DG.Redo.graph.addBackgroundImage",
            log: logMessageWithReplacement(`added background image`, {}),
            notify: updateTileNotification("backgroundImage", { to: "added" }, tile)
          }
        )
      }
    }

    // a URL import has `url` rather than `file`; the dialog leaves out its URL tab, so this is a backstop
    const parseData = (data?: { file?: { object?: Blob }, url?: string }) => {
      const file = data?.file?.object
      if (file) {
        const tReader = new FileReader()
        tReader.onabort = handleAbnormal
        tReader.onerror = handleAbnormal
        tReader.onload = handleRead
        tReader.readAsDataURL(file)
      }
    }

    return cfm?.client._ui.importDataDialog(parseData, { hideUrl: true })
  }

  const removeBackgroundImage = () => {
    graphModel?.applyModelChange(
      () => graphModel.removeBackgroundImage(),
      {
        undoStringKey: "DG.Undo.graph.removeBackgroundImage",
        redoStringKey: "DG.Redo.graph.removeBackgroundImage",
        log: logMessageWithReplacement(`removed background image`, {}),
        notify: updateTileNotification("backgroundImage", { to: "removed" }, tile)
      }
    )
  }

  const toggleBackgroundImageLock = () => {
    if (!graphModel) return
    const lockInfo = graphModel.plotBackgroundImageLockInfo
    const isLocked = lockInfo?.locked ?? false
    const undoKey = isLocked ? "DG.Undo.graph.unlockBackgroundImage" : "DG.Undo.graph.lockBackgroundImage"
    const redoKey = isLocked ? "DG.Redo.graph.unlockBackgroundImage" : "DG.Redo.graph.lockBackgroundImage"
    graphModel.applyModelChange(
      () => graphModel.setBackgroundImageLock(!isLocked),
      {
        undoStringKey: undoKey,
        redoStringKey: redoKey,
        log: logMessageWithReplacement(`${isLocked ? "unlocked" : "locked"} background image from axes`, {}),
        notify: updateTileNotification(
          isLocked ? "unlockBackgroundImage" : "lockBackgroundImage", {}, tile)
      }
    )
  }

  const getImageSnapshot = async (dpr?: number) => {
    if (!graphModel?.renderState) return
    const title = tile?.title
    return graphModel.renderState.updateSnapshot(dpr, title)
  }

  const handleOpenInDrawTool = async () => {
    if (tile) {
      // Use dpr=1 so the image dimensions match the graph's logical size
      const snapshot = await getImageSnapshot(1)
      if (snapshot) {
        const { dataUri, width, height } = snapshot
        await openInDrawTool(tile, dataUri, { width, height })
      }
    }
  }

  const handleExportPNG = async () => {
    const snapshot = await getImageSnapshot()
    const imageString = parseImageDataUri(snapshot?.dataUri ?? "")?.content
    if (imageString) {
      appState.saveSecondaryFile(imageString, "png", "image/png")
    } else {
      console.error("Error exporting PNG image.")
    }
  }

  // TODO: SVG export to be implemented in the 3.0 timeframe. Will need a new approach that
  // composites SVG layers and embeds the points canvas as an <image> element.
  const handleExportSVG = () => {
  }

  return (
    <InspectorMenuContent data-testid="graph-camera-menu-list">
      {
        backgroundImage !== undefined
        ? <>
            <MenuItem data-testid="remove-background-image" onAction={removeBackgroundImage}>
              {t("DG.DataDisplayMenu.removeBackgroundImage")}
            </MenuItem>
            {xAndOrYIsNumeric ?
              (backgroundImageIsLocked
              ? <MenuItem data-testid="unlock-image" onAction={toggleBackgroundImageLock}>
                  {t("DG.DataDisplayMenu.unlockImageFromAxes")}
                </MenuItem>
              : <MenuItem data-testid="lock-image" onAction={toggleBackgroundImageLock}>
                  {t("DG.DataDisplayMenu.lockImageToAxes")}
                </MenuItem>)
        : null
            }
          </>
        // this dialog offers only local files, so without them it has nothing to offer
        : getPartnerSetting("hideLocalFile")
          ? null
          : <MenuItem data-testid="add-background-image" onAction={addBackgroundImage}>
              {t("DG.DataDisplayMenu.addBackgroundImage")}
            </MenuItem>
      }

      <MenuItem data-testid="open-in-draw-tool"
                onAction={handleOpenInDrawTool}>
        {t("DG.DataDisplayMenu.copyAsImage")}
      </MenuItem>
      <MenuItem data-testid="export-png-image"
                onAction={handleExportPNG}>
        {t("DG.DataDisplayMenu.exportPngImage")}
      </MenuItem>
      <MenuItem data-testid="export-svg-image"
                onAction={handleExportSVG}
                isDisabled={true}>
        {t("DG.DataDisplayMenu.exportSvgImage")}<span aria-hidden="true"> 🚧</span>
      </MenuItem>
    </InspectorMenuContent>
  )
})
