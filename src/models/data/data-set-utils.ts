import { isAlive } from "mobx-state-tree"
import { singular } from "pluralize"
import { logMessageWithReplacement } from "../../lib/log-message"
import { t } from "../../utilities/translation/translate"
import { IDataSetMetadata } from "../shared/data-set-metadata"
import { getMetadataFromDataSet } from "../shared/shared-data-utils"
import { INotify } from "../history/history-service"
import { getTileEnvironment } from "../tiles/tile-environment"
import { IAttribute } from "./attribute"
import { ICollectionModel } from "./collection"
import { IDataSet } from "./data-set"
import {
  createCasesNotification, deleteCasesNotification, deleteCollectionNotification, dependentCasesNotification,
  moveAttributeNotification, removeAttributesNotification, selectCasesNotification, selectCasesNotificationForDelta
} from "./data-set-notifications"
import { IAttributeChangeResult, ICase, IMoveAttributeOptions } from "./data-set-types"
import { removeCasesWithCustomUndoRedo, withSetAsideUndoRedo } from "./data-set-undo"

export function getCollectionAttrs(collection: ICollectionModel, data?: IDataSet): IAttribute[] {
  if (collection && !isAlive(collection)) {
    console.warn("DataSetUtils.getCollectionAttrs called for defunct collection")
    return []
  }
  return Array.from(collection.attributes) as IAttribute[]
}

// The items to delete with the child-most collection, so each case of the collection above it keeps one
// item, its first, as V2 did (data_context.js:2072-2082, 2097-2100). Set-aside and filtered-out items stay;
// V2 deleted set-aside ones. Empty unless the collection is the child-most of several.
export function getItemsDeletedWithCollection(data: IDataSet, collection: ICollectionModel) {
  if (data.collections.length < 2 || collection.id !== data.childCollection.id) return []
  data.validateCases()
  const parentCollection = data.getParentCollection(collection.id)
  const keptItemIds = new Set<string>()
  data.getCasesForCollection(parentCollection?.id).forEach(aCase => {
    const firstItemId = data.caseInfoMap.get(aCase.__id__)?.childItemIds[0]
    if (firstItemId) keptItemIds.add(firstItemId)
  })
  return data.itemIds.filter(itemId => !keptItemIds.has(itemId))
}

// The items to delete with an attribute that is its collection's last, which deletes the collection too
export function getItemsDeletedWithAttribute(data: IDataSet, attributeId: string) {
  const collection = data.getCollectionForAttribute(attributeId)
  return collection?.attributes.length === 1 ? getItemsDeletedWithCollection(data, collection) : []
}

// The case table's and case card's Delete Attribute
export function deleteAttributeFromTable(data: IDataSet, attribute: IAttribute) {
  const attributeId = attribute.id
  let result: IAttributeChangeResult | undefined
  // Deleting the child-most collection's last attribute deletes the collection, and with it, as in V2
  // (data_context_utilities.js:367-372), the items that repeat a case of the collection above. They go first,
  // as an undo entry of their own, since an entry undoes either its custom patches or its standard ones, not
  // both (undo-store.ts), so a second Undo brings them back.
  const deletedItemIds = getItemsDeletedWithAttribute(data, attributeId)
  if (deletedItemIds.length) removeCasesWithCustomUndoRedo(data, deletedItemIds)
  // instantiate values so they're captured by undo/redo patches
  attribute.prepareSnapshot()
  // delete the attribute
  data.applyModelChange(() => {
    result = data.removeAttribute(attributeId)
  }, {
    notify: () => {
      const notifications = [removeAttributesNotification([attributeId], data)]
      if (result?.removedCollectionId) notifications.unshift(deleteCollectionNotification(data))
      return notifications
    },
    undoStringKey: "DG.Undo.caseTable.deleteAttribute",
    redoStringKey: "DG.Redo.caseTable.deleteAttribute",
    log: logMessageWithReplacement("Delete attribute %@", { name: attribute.name }, "data")
  })
}

export function collectionCaseIdFromIndex(index: number, data?: IDataSet, collectionId?: string) {
  if (!data) return undefined
  const cases = data.getCasesForCollection(collectionId)
  return cases[index]?.__id__
}

export function collectionCaseIndexFromId(caseId: string, data?: IDataSet, collectionId?: string) {
  if (!data) return undefined
  const cases = data.getCasesForCollection(collectionId)
  // for now, linear search through pseudo-cases; could index if performance becomes a problem.
  const found = cases.findIndex(aCase => aCase.__id__ === caseId)
  return found >= 0 ? found : undefined
}

export function getCaseNameForCount(
  metadata: Maybe<IDataSetMetadata>, collection: Maybe<ICollectionModel>, count: number
): string {
  // patterned after analogous v2 function
  const collectionMetadata = collection?.id ? metadata?.collections.get(collection.id) : undefined
  const collectionLabels = collectionMetadata?.labels
  const pluralName = collectionLabels?.pluralCase || collection?.title
  const singleName = collectionLabels?.singleCase || (pluralName ? singular(pluralName) : undefined)
  return count === 1
          ? singleName || t("DG.DataContext.singleCaseName")
          : pluralName || t("DG.DataContext.pluralCaseName")
}

export function isAnyChildSelected(data: IDataSet, caseId: string): boolean {
  const caseInfo = data.caseInfoMap.get(caseId)
  const { childCaseIds, childItemIds = [] } = caseInfo || {}
  return childCaseIds?.length
          ? childCaseIds.some(childCaseId => isAnyChildSelected(data, childCaseId))
          : childItemIds?.some(childItemId => data.isCaseSelected(childItemId))
}

// returns the ids of the given ancestor case's descendants in the specified collection
export function getDescendantCaseIds(data: IDataSet, ancestorCaseId: string, collectionId: string) {
  let caseIds = [ancestorCaseId]
  let currCollectionId = data.caseInfoMap.get(ancestorCaseId)?.collectionId
  while (currCollectionId && currCollectionId !== collectionId) {
    caseIds = caseIds.flatMap(caseId => data.caseInfoMap.get(caseId)?.childCaseIds ?? [])
    currCollectionId = data.getChildCollection(currCollectionId)?.id
  }
  return currCollectionId ? caseIds : []
}

/**
 * Returns the collection containing the attribute from the given array that is closest to the
 * root of the data set. If there is an attribute that is not in any collection, then we return undefined
 * indicating that the client should use the root as the source of cases.
 */
export function idOfChildmostCollectionForAttributes(attrIDs: string[], data?: IDataSet) {
  if (!data) return undefined
  const collections = data.collections,
    length = collections.length
  for (let i = length - 1; i >= 0; --i) {
    const collection = collections[i]
    if (collection.attributes.some(attr => attrIDs.includes(attr?.id ?? ""))) return collection.id
  }
  // If we didn't find one, return the id of the childmost collection
  return length > 0 ? collections[length - 1].id : undefined
}

export function firstVisibleParentAttribute(data?: IDataSet, collectionId?: string): IAttribute | undefined {
  if (!collectionId) return
  const metadata = data && getMetadataFromDataSet(data)
  const parentCollection = data?.getParentCollection(collectionId)
  return parentCollection?.attributes.find(attr => attr && !metadata?.isHidden(attr.id))
}

interface IMoveAttributeParameters {
  afterAttrId?: string
  attrId: string
  dataset: IDataSet
  includeNotifications?: boolean
  sourceCollection?: ICollectionModel
  targetCollection: ICollectionModel
}
export function moveAttribute({
  afterAttrId, attrId, dataset, includeNotifications, sourceCollection, targetCollection
}: IMoveAttributeParameters) {
  const firstAttr: IAttribute | undefined = getCollectionAttrs(targetCollection, dataset)[0]
  const options: IMoveAttributeOptions =
    afterAttrId ? { after: afterAttrId }: { before: firstAttr?.id }

  // bail if we're moving the attribute before/after itself
  if (attrId === options.after || attrId === options.before) return

  const notifications = includeNotifications ? moveAttributeNotification(dataset) : undefined
  const undoStringKey = "DG.Undo.dataContext.moveAttribute"
  const redoStringKey = "DG.Redo.dataContext.moveAttribute"
  const logMessage = logMessageWithReplacement("Moved attribute %@ to %@ collection",
                        { attrId, collection: targetCollection.name ?? "new" })
  const modelChangeOptions = { notify: notifications, undoStringKey, redoStringKey, log: logMessage }

  if (targetCollection.id === sourceCollection?.id) {
    // move the attribute within a collection
    dataset.applyModelChange(
      () => targetCollection.moveAttribute(attrId, options),
      modelChangeOptions
    )
  }
  else {
    // move the attribute to a new collection
    let result: IAttributeChangeResult | undefined
    const _notifications = includeNotifications && notifications
      ? () => result?.removedCollectionId
        ? [deleteCollectionNotification(dataset), notifications]
        : notifications
      : undefined

    dataset.applyModelChange(
      () => {
        result = dataset.moveAttribute(attrId, { collection: targetCollection?.id, ...options })
      },
      { notify: _notifications, undoStringKey, redoStringKey, log: logMessage }
    )
  }
}

// DataSet helper functions

export function rerandomizeAllAttributes(data?: IDataSet) {
  data?.applyModelChange(() => {
    data.attributes.forEach(attr => {
      if (attr.formula?.isRandomFunctionPresent) {
        attr.formula.rerandomize()
      }
    })
  }, {
    noDirty: true,
    notify: dependentCasesNotification(data),
  })
}

// Selection helper functions

function selectWithNotification(func: () => void, data?: IDataSet, extend?: boolean) {
  data?.applyModelChange(() => {
    func()
  }, {
    noDirty: true,
    notify: selectCasesNotification(data, extend)
  })
}

export function selectAllCases(data?: IDataSet, select = true) {
  selectWithNotification(() => data?.selectAll(select), data)
}

export function setSelectedCases(caseIds: string[], data?: IDataSet) {
  selectWithNotification(() => data?.setSelectedCases(caseIds), data)
}

export function selectCases(caseIds: string[], data?: IDataSet, select?: boolean) {
  selectWithNotification(() => data?.selectCases(caseIds, select), data, true)
}

export function setOrExtendSelection(caseIds: string[], data?: IDataSet, extend = false, select?: boolean) {
  if (extend) selectCases(caseIds, data, select)
  else setSelectedCases(caseIds, data)
}

// Marquee selection path: update the (volatile) selection via raw selectCases actions and notify
// plugins directly from the known delta, rather than wrapping in applyModelChange + the O(selection)
// before/after snapshot of selectCasesNotification. selectCases still mutates the Set, bumps
// selectionChanges, and fires onAnyAction, so graph and table reactivity are unchanged. Selection is
// volatile/not undoable and is serialized at save time, so no model "commit" is needed at drag end.
// The delta notification (childmost cases only) also matches V2's marquee selectCases notification.
export function selectAndDeselectCases(
  addCaseIds: string[], removeCaseIds: string[], data?: IDataSet
) {
  if (!data) return
  // Act only on cases whose selection state actually changes — an oscillating/overlapping marquee can
  // re-include already-selected (or already-deselected) ids. Filtering before mutating avoids
  // unnecessary selectionChanges bumps (and the reactions/refreshes they trigger) and spurious plugin
  // notifications for non-changes.
  const addedCaseIds = addCaseIds.filter(id => !data.isCaseSelected(id))
  const removedCaseIds = removeCaseIds.filter(id => data.isCaseSelected(id))
  if (addedCaseIds.length === 0 && removedCaseIds.length === 0) return
  addedCaseIds.length && data.selectCases(addedCaseIds)
  removedCaseIds.length && data.selectCases(removedCaseIds, false)
  const note = selectCasesNotificationForDelta(data, addedCaseIds, removedCaseIds)
  if (note) {
    getTileEnvironment(data)?.notify?.(note.message, note.callback ?? (() => null))
  }
}

// Set aside helper functions

// For case ids, returns the grouped case. For item ids, returns the childmost grouped case containing that item.
export function getGroupedCases(data: IDataSet, caseOrItemIds: string[]) {
  data.validateCases()
  return caseOrItemIds.map(caseId => data.caseInfoMap.get(caseId) ?? data.itemIdChildCaseMap.get(caseId))
    .filter(caseInfo => !!caseInfo).map(caseInfo => caseInfo.groupedCase)
}

// The shown cases, in every collection, whose shown items are all among the given items, so that removing
// the items removes the cases too. As in V2, whose deleteCases listed every case that regenerating the
// cases removed, a case that keeps only set-aside or filtered-out items counts, since those items have no cases.
export function getVanishingCases(data: IDataSet, itemIds: Iterable<string>) {
  data.validateCases()
  const removing = new Set(itemIds)
  const cases: ICase[] = []
  data.collections.forEach(collection => {
    collection.caseIds.forEach(caseId => {
      const caseInfo = data.caseInfoMap.get(caseId)
      if (caseInfo?.childItemIds.length && caseInfo.childItemIds.every(itemId => removing.has(itemId))) {
        cases.push(caseInfo.groupedCase)
      }
    })
  })
  return cases
}

export function addSetAsideCases(data: IDataSet, caseOrItemIds: string[], undoable = true) {
  if (caseOrItemIds.length) {
    data.validateCases()
    data.applyModelChange(() => {
      const setAside = () => data.hideCasesOrItems(caseOrItemIds)
      if (undoable) withSetAsideUndoRedo(data, setAside)
      else setAside()
      data.selectCases(caseOrItemIds, false)
    }, {
      notify:
        [selectCasesNotification(data, true), deleteCasesNotification(data, getGroupedCases(data, caseOrItemIds))],
      // a plugin's set-aside keeps what could be redone, as V2's (a deleteCases that didn't dirty the document,
      // data_interactive_phone_handler.js:823-828, data_context.js:520)
      keepRedo: !undoable,
      undoStringKey: undoable ? "V3.Undo.hideShowMenu.setAsideCases" : undefined,
      redoStringKey: undoable ? "V3.Redo.hideShowMenu.setAsideCases" : undefined
    })
  }
}

function createGuaranteedCasesNotification(data: IDataSet, caseOrItemIds: string[]) {
  const caseIds = caseOrItemIds
    .map(id => data.caseInfoMap.get(id) ? id : data.itemIdChildCaseMap.get(id)?.groupedCase.__id__)
    .filter(caseId => caseId != null)
  if (caseIds.length) return createCasesNotification(caseIds, data)
}

export function restoreSetAsideCases(data?: IDataSet, caseOrItemIds?: string[], undoable = true) {
  if (!data) return

  data.validateCases()
  const setAsideCaseOrItemIds =
    caseOrItemIds ? caseOrItemIds.filter(caseId => data.isCaseOrItemHidden(caseId)) : [...data.setAsideItemIds]
  const createNotification = createGuaranteedCasesNotification(data, setAsideCaseOrItemIds)
  const notifications: INotify = createNotification ? [createNotification] : []
  if (setAsideCaseOrItemIds.length) {
    data.applyModelChange(() => {
      const restore = () => data.showHiddenCasesAndItems(setAsideCaseOrItemIds)
      if (undoable) withSetAsideUndoRedo(data, restore)
      else restore()
      data.setSelectedCases(setAsideCaseOrItemIds)
    }, {
      notify: notifications.concat(selectCasesNotification(data)),
      // a plugin's restore keeps what could be redone, as V2's didn't dirty the document (data_context.js:3037-3051)
      keepRedo: !undoable,
      undoStringKey: undoable ? "V3.Undo.hideShowMenu.restoreSetAsideCases" : undefined,
      redoStringKey: undoable ? "V3.Redo.hideShowMenu.restoreSetAsideCases" : undefined,
      log: "Restore set aside cases"
    })
  }
}

export function replaceSetAsideCases(data: IDataSet, caseOrItemIds: string[]) {
  if (caseOrItemIds.length) {
    data.validateCases()
    const itemIds: string[] = []
    caseOrItemIds.forEach(caseOrItemId => {
      const aCase = data.caseInfoMap.get(caseOrItemId)
      if (aCase) {
        aCase.childItemIds.forEach(itemId => itemIds.push(itemId))
        aCase.hiddenChildItemIds.forEach(itemId => itemIds.push(itemId))
      } else {
        itemIds.push(caseOrItemId)
      }
    })
    const itemIdSet = new Set(itemIds)
    const restoredItemIds = data.setAsideItemIds.filter(itemId => !itemIdSet.has(itemId))
    const setAsideCaseOrItemIds = caseOrItemIds.filter(caseId => !data.isCaseOrItemHidden(caseId))
    const setAsideCases = getGroupedCases(data, setAsideCaseOrItemIds)

    const createNotification = createGuaranteedCasesNotification(data, restoredItemIds)
    let notifications: INotify = createNotification ? [createNotification] : []
    if (setAsideCases.length) notifications = notifications.concat(deleteCasesNotification(data, setAsideCases))

    data.applyModelChange(() => {
      data.showHiddenCasesAndItems()
      data.validateCases()
      data.hideCasesOrItems(caseOrItemIds)
      data.setSelectedCases(restoredItemIds)
    }, {
      notify: notifications.concat(selectCasesNotification(data, true)),
      // only plugins replace the set-aside cases; as V2's set-aside and restore, it keeps what could be redone
      keepRedo: true
    })
  }
}

// Functions used to scroll through cases in the case card

// Returns the next case of the given collection to select based on the current selection.
// caseId should be undefined if no case is selected, or multiple cases are selected.
// caseId could be determined by looking at the selection, but that's inefficient
// and it's already known where this function is called.
export function getNextCase(data: IDataSet, collection: ICollectionModel, caseId?: string) {
  const indexInCollection = caseId ? collection.getCaseIndex(caseId) : undefined

  const selectedCases = collection.cases.filter(c => data.isAnyChildItemSelected(c.__id__))
  if (selectedCases.length === 1) {
    // When one case is selected, just return the next case
    if (indexInCollection != null && indexInCollection < collection.cases.length - 1) {
      return collection.getCaseGroup(collection.caseIds[indexInCollection + 1])?.groupedCase
    }
  } else {
    // If no cases are selected, return the first case
    if (selectedCases.length === 0) return collection?.cases[0]

    // Otherwise return the first case that is selected
    const nextCaseId = collection.caseIds.find(id => data.isAnyChildItemSelected(id))
    if (nextCaseId) return collection.getCaseGroup(nextCaseId)?.groupedCase
  }
}

// Returns the previous case of the given collection to select based on the current selection.
// The same notes apply to caseId here as for getNextCase.
export function getPreviousCase(data: IDataSet, collection: ICollectionModel, caseId?: string) {
  const indexInCollection = caseId ? collection.getCaseIndex(caseId) : undefined

  const selectedCases = collection.cases.filter(c => data.isAnyChildItemSelected(c.__id__))
  if (selectedCases.length === 1) {
    // When one case is selected, just return the previous case
    if (indexInCollection != null && indexInCollection > 0) {
      return collection.getCaseGroup(collection.caseIds[indexInCollection - 1])?.groupedCase
    }
  } else {
    // If no cases are selected, return the last case
    const lastCaseId = collection.caseIds[collection.caseIds.length - 1]
    const lastCase = lastCaseId ? collection.getCaseGroup(lastCaseId)?.groupedCase : undefined
    if (selectedCases.length === 0) return lastCase

    // Otherwise return the case before the first one that's selected
    const selectedCaseIndices = selectedCases.map(({ __id__ }) => collection.getCaseIndex(__id__))
      .filter(index => index != null && index >= 0) as number[]
    const lowestIndex = Math.min(...selectedCaseIndices)
    if (lowestIndex > 0) {
      return collection.getCaseGroup(collection.caseIds[lowestIndex - 1])?.groupedCase
    } else {
      // If the lowest index is 0, return the last case in the collection
      return lastCase
    }
  }
}
