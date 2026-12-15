import { V2CaseTable } from "../../data-interactive/data-interactive-component-types"
import { CreateOrShowTileFn, DIComponentHandler } from "../../data-interactive/handlers/component-handler"
import { errorResult, fieldRequiredResult } from "../../data-interactive/handlers/di-results"
import { resolveDefaultDataContext } from "../../data-interactive/resource-parser"
import { appState } from "../../models/app-state"
import {
  getDataSetByNameOrId, getMetadataFromDataSet, getSharedDataSetFromDataSetId
} from "../../models/shared/shared-data-utils"
import { t } from "../../utilities/translation/translate"
import { kCaseCardTileType, kV2CaseCardType } from "../case-card/case-card-defs"
import { isCaseCardModel } from "../case-card/case-card-model"
import { kCaseTableTileType, kV2CaseTableType } from "../case-table/case-table-defs"
import { isCaseTableModel } from "../case-table/case-table-model"
import { createOrShowTableOrCardForDataset } from "./case-tile-utils"

export const caseTableCardComponentHandler: DIComponentHandler = {
  create({ type, values, resources }) {
    const { document } = appState
    const { dataContext, horizontalScrollOffset, isIndexHidden } = values as V2CaseTable
    const dataContextNotFound = fieldRequiredResult("Create", type, "dataContext")
    // A case table with no dataContext is for the plugin's default data context. V2 showed a table for every
    // data context then (document_controller.js openCaseTablesForEachContext); a plugin like Lab's, which
    // asks for one after sending its data, means its own
    const dataSet = dataContext
                      ? getDataSetByNameOrId(document, dataContext)
                      : type === kV2CaseTableType ? resolveDefaultDataContext(resources) : undefined
    if (!dataSet) return dataContextNotFound
    const sharedDataSet = getSharedDataSetFromDataSetId(document, dataSet.id)
    if (!sharedDataSet) return dataContextNotFound
    const sharedMetadata = getMetadataFromDataSet(dataSet)
    if (!sharedMetadata) {
      return errorResult(t("V3.DI.Error.dataSetMetadataNotFound", { vars: [dataContext ?? dataSet.name] }))
    }

    const createOrShow: CreateOrShowTileFn = (tileType, options) => {
      if (tileType !== kCaseCardTileType && tileType !== kCaseTableTileType) return undefined
      return createOrShowTableOrCardForDataset(sharedDataSet, tileType, options)
    }

    const scrollOffset = horizontalScrollOffset != null ? { horizontalScrollOffset } : undefined
    const indexHidden = isIndexHidden != null ? { isIndexHidden } : undefined
    return {
      content: {
        type: type === kV2CaseCardType ? kCaseCardTileType : kCaseTableTileType, ...scrollOffset, ...indexHidden
      },
      createOrShow
    }
  },
  get(content) {
    if (isCaseCardModel(content) || isCaseTableModel(content)) {
      const tableProps = isCaseTableModel(content)
                            ? {
                                horizontalScrollOffset: content._horizontalScrollOffset,
                                isIndexHidden: !!content.isIndexHidden
                              }
                            : undefined
      return { dataContext: content.data?.name, ...tableProps }
    }
  },
  update(content, values) {
    if (isCaseTableModel(content)) {
      const { horizontalScrollOffset, isIndexHidden } = values as V2CaseTable
      if (horizontalScrollOffset != null) content.setHorizontalScrollOffset(horizontalScrollOffset)
      if (isIndexHidden != null) content.setIndexHidden(isIndexHidden)
    }
    return { success: true }
  }
}
