import {
  dataContextChangeNoticeResource, makeCallback, notification
} from "../../data-interactive/notification-utils"
import { toV2Id, toV2ItemIdValue } from "../../utilities/codap-utils"
import { getMetadataFromDataSet } from "../shared/shared-data-utils"
import { IAttribute } from "./attribute"
import { ICollectionModel } from "./collection"
import { IDataSet } from "./data-set"
import { getDataSetNotificationAdapter } from "./data-set-notification-adapter"
import { ICase } from "./data-set-types"

// The operations of the data context change notices CODAP sends (dataContextChangeNotice[<context>], plus the
// documentChangeNotice ones a data context's creation and deletion send)
export type DataContextChangeOperation =
  "dataContextCountChanged" | "dataContextDeleted" | "updateDataContext" |
  "createCollection" | "deleteCollection" | "updateCollection" |
  "createAttributes" | "deleteAttributes" | "updateAttributes" | "moveAttribute" |
  "hideAttributes" | "unhideAttributes" | "showAttributes" |
  "createCases" | "updateCases" | "deleteCases" | "moveCases" | "selectCases" | "dependentCases" |
  "createItems" | "updateItems" | "deleteItems"

function dataSetNotification(
  operation: DataContextChangeOperation, result?: any, dataSet?: IDataSet, callback?: (result: any) => void,
  extraValues?: Record<string, any>
) {
  const resource = dataSet ? dataContextChangeNoticeResource(dataSet.name) : `documentChangeNotice`
  const values = { operation, result, ...extraValues }

  // as in V2, the values of a data context change notice are an array of { operation, result }
  return notification(resource, dataSet ? [values] : values, callback ?? makeCallback(operation))
}

export const dataContextCountChangedNotification = dataSetNotification("dataContextCountChanged")

export function dataContextDeletedNotification(dataSet: IDataSet) {
  return dataSetNotification("dataContextDeleted", undefined, undefined, undefined, { deletedContext: dataSet.name })
}

export function updateDataContextNotification(dataSet: IDataSet) {
  const metadata = getMetadataFromDataSet(dataSet)
  const result = {
    success: true,
    properties: {
      description: metadata?.description ?? "",
      importDate: metadata?.importDate ?? "",
      name: dataSet.name,
      sourceName: metadata?.source ?? "",
      title: dataSet._title
    }
  }
  return dataSetNotification("updateDataContext", result, dataSet)
}

export function createCollectionNotification(collection: ICollectionModel, dataSet?: IDataSet) {
  const result = {
    success: true,
    collection: toV2Id(collection.id),
    name: collection.name,
    attribute: collection.attributes[0]?.name
  }
  return dataSetNotification("createCollection", result, dataSet)
}

export function deleteCollectionNotification(dataSet?: IDataSet) {
  const result = { success: true }
  return dataSetNotification("deleteCollection", result, dataSet)
}

export function updateCollectionNotification(collection?: ICollectionModel, dataSet?: IDataSet) {
  const result = { success: true, properties: { name: collection?.name, title: collection?.title } }
  return dataSetNotification("updateCollection", result, dataSet)
}

function attributeNotification(
  operation: DataContextChangeOperation, data?: IDataSet, attrIDs?: string[], attrs?: IAttribute[]
) {
  const adapter = getDataSetNotificationAdapter()
  const result = {
    success: true,
    attrs: attrs?.map(attr => adapter.convertAttribute(attr, data)),
    attrIDs: attrIDs?.map(attrID => toV2Id(attrID))
  }
  return dataSetNotification(operation, result, data, makeCallback(operation, attrIDs))
}

export function createAttributesNotification(attrs: IAttribute[], data?: IDataSet) {
  return attributeNotification("createAttributes", data, attrs.map(attr => attr.id), attrs)
}

export function hideAttributeNotification(
  attrIDs: string[], data?: IDataSet,
  operation: "hideAttributes" | "unhideAttributes" | "showAttributes" = "hideAttributes"
) {
  return attributeNotification(operation, data, attrIDs)
}

export function moveAttributeNotification(data?: IDataSet) {
  return attributeNotification("moveAttribute", data)
}

export function removeAttributesNotification(attrIDs: string[], data?: IDataSet) {
  return attributeNotification("deleteAttributes", data, attrIDs)
}

export function updateAttributesNotification(attrs: IAttribute[], data?: IDataSet) {
  return attributeNotification("updateAttributes", data, attrs.map(attr => attr.id), attrs)
}

export function createCasesNotification(caseIDs: string[], data?: IDataSet) {
  const caseID = caseIDs.length > 0 ? toV2Id(caseIDs[0]) : undefined
  let itemIDs: Array<number | string> = []
  caseIDs.forEach(caseId => {
    const aCase = data?.caseInfoMap.get(caseId)
    if (aCase) {
      itemIDs = itemIDs.concat(aCase.childItemIds.concat(aCase.hiddenChildItemIds).map(toV2ItemIdValue))
    }
  })
  const itemID = itemIDs.length > 0 ? itemIDs[0] : undefined
  const result = {
    success: true,
    caseIDs: caseIDs ? caseIDs.map(caseId => toV2Id(caseId)) : [],
    itemIDs,
    caseID,
    itemID
  }
  return dataSetNotification("createCases", result, data)
}

// V2 sends `createItems` after the `createCases` notices for a plugin's `create item`
// (data_context.js:785-795): `caseIDs` are the cases the items created, and `itemIDs`, parallel to it,
// the item each case was built from (so an item can appear more than once)
export function createItemsNotification(data: IDataSet, caseIDs: number[], itemIDs: Array<number | string>) {
  return dataSetNotification("createItems", { success: true, caseIDs, itemIDs }, data)
}

// V2 sends `updateItems` after the `updateCases` for a plugin's item update (data_context.js:804-843),
// carrying only `success`. V3 additionally carries the updated items' ids.
export function updateItemsNotification(data: IDataSet, itemIds: string[]) {
  return dataSetNotification("updateItems", { success: true, itemIDs: itemIds.map(id => toV2ItemIdValue(id)) }, data)
}

// New in V3: `deleteItems` after the `deleteCases` for a plugin's item delete, with the deleted items'
// ids. V2 had a deleteItems change but never forwarded it to plugins (data_context.js:919-945 returns
// no `success`), so a plugin that tracks items had to map the deleted cases back to items.
export function deleteItemsNotification(data: IDataSet, itemIds: string[]) {
  return dataSetNotification("deleteItems", { success: true, itemIDs: itemIds.map(id => toV2ItemIdValue(id)) }, data)
}

// As in V2, the moved cases are listed in full as well when there are any: V2's `notify caseByID` and `caseByIndex`
// passed `cases` (data_interactive_phone_handler.js:1258-1264), which the notification manager sent with each case's
// id, parent, context, collection and values (notification_manager.js:189-218). The undo and `itemSearch` moves pass
// none, as V2's itemSearch move carried none.
export function moveCasesNotification(data: IDataSet, cases: ICase[] = []) {
  const adapter = getDataSetNotificationAdapter()
  const result = {
    success: true,
    caseIDs: cases.map(aCase => toV2Id(aCase.__id__)),
    ...(cases.length > 0 ? { cases: cases.map(aCase => adapter.convertCase(aCase, data)) } : {})
  }
  return dataSetNotification("moveCases", result, data)
}

export function updateCasesNotification(data: IDataSet, cases?: ICase[]) {
  const adapter = getDataSetNotificationAdapter()
  const caseIDs = cases?.map(c => toV2Id(c.__id__))
  const result = {
    success: true,
    caseIDs,
    cases: cases?.map(c => adapter.convertCase(c, data))
  }
  return dataSetNotification("updateCases", result, data)
}

export function dependentCasesNotification(data: IDataSet) {
  const result = {
    success: true,
  }
  return dataSetNotification("dependentCases", result, data)
}

export function updateCasesNotificationFromIds(data: IDataSet, caseIds?: string[]) {
  data.validateCases()
  const cases = caseIds?.map(caseId => data.caseInfoMap.get(caseId))
    .filter(caseGroup => !!caseGroup)
    .map(caseGroup => caseGroup.groupedCase)
  return updateCasesNotification(data, cases)
}

// withCaseIds adds the cases' ids as caseIDs, the field V2's item deletes sent (data_context.js:919-945)
export function deleteCasesNotification(data: IDataSet, cases?: ICase[], withCaseIds = false) {
  const adapter = getDataSetNotificationAdapter()
  const result = {
    success: true,
    cases: cases?.map(c => adapter.convertCase(c, data)),
    ...(withCaseIds && { caseIDs: cases?.map(c => toV2Id(c.__id__)) ?? [] })
  }
  return dataSetNotification("deleteCases", result, data)
}

// selectCasesNotification returns a function that will later be called to determine if the selection
// actually changed and a notification is necessary to broadcast
function convertCaseIdsToV2FullCases(dataset: IDataSet, caseIds: string[]) {
  const adapter = getDataSetNotificationAdapter()
  const caseGroups = caseIds.map(caseId => dataset.caseInfoMap.get(caseId)?.groupedCase).filter(c => !!c)
  return caseGroups.map(groupedCase => adapter.convertCase(groupedCase, dataset))
}

export function selectCasesNotification(dataset: IDataSet, extend?: boolean) {
  const getSelectedCaseIds = (selectedItemIds: Set<string>) => {
    const caseIds: string[] = []
    Array.from(dataset.caseInfoMap.values()).forEach(aCase => {
      if (aCase.childItemIds.length && aCase.childItemIds.every(itemId => selectedItemIds.has(itemId))) {
        caseIds.push(aCase.groupedCase.__id__)
      }
    })
    return caseIds
  }
  const oldSelectedItemIds = Array.from(dataset.selection)
  const oldSelectedItemIdSet = new Set(oldSelectedItemIds)
  const oldSelectedCaseIds = getSelectedCaseIds(oldSelectedItemIdSet)
  const oldSelectedCaseIdSet = new Set(oldSelectedCaseIds)

  return () => {
    const newSelectedItemIds = Array.from(dataset.selection)
    const newSelectedItemIdSet = new Set(newSelectedItemIds)
    const newSelectedCaseIds = getSelectedCaseIds(newSelectedItemIdSet)
    const newSelectedCaseIdSet = new Set(newSelectedCaseIds)
    const addedCaseIds = newSelectedCaseIds.filter(caseId => !oldSelectedCaseIdSet.has(caseId))
    const removedCaseIds = oldSelectedCaseIds.filter(caseId => !newSelectedCaseIdSet.has(caseId))

    // Only send a notification if the selection has actually changed
    if (addedCaseIds.length === 0 && removedCaseIds.length === 0) return

    const caseIds = extend ? addedCaseIds : newSelectedCaseIds
    const _cases = convertCaseIdsToV2FullCases(dataset, caseIds)
    // V2 expects cases to be undefined (not an empty array) if there are no cases selected
    const cases = _cases.length > 0 ? _cases : undefined
    const removedCases = extend && removedCaseIds.length > 0
      ? convertCaseIdsToV2FullCases(dataset, removedCaseIds) : []
    const result = { success: true, cases, removedCases, extend: !!extend }
    return dataSetNotification("selectCases", result, dataset)
  }
}

// Builds a selectCases notification from an explicit delta of case ids (extend semantics), avoiding
// selectCasesNotification's O(selection) before/after snapshot. Used by the performance-mode marquee
// path, which already knows exactly which cases were added/removed each move.
export function selectCasesNotificationForDelta(
  dataset: IDataSet, addedCaseIds: string[], removedCaseIds: string[]
) {
  if (addedCaseIds.length === 0 && removedCaseIds.length === 0) return undefined
  const _cases = convertCaseIdsToV2FullCases(dataset, addedCaseIds)
  // V2 expects cases to be undefined (not an empty array) if there are no cases selected
  const cases = _cases.length > 0 ? _cases : undefined
  const removedCases = removedCaseIds.length > 0 ? convertCaseIdsToV2FullCases(dataset, removedCaseIds) : []
  const result = { success: true, cases, removedCases, extend: true }
  return dataSetNotification("selectCases", result, dataset)
}
