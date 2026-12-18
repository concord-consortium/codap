import { moveAttribute } from "../../models/data/data-set-utils"
import { registerDIHandler } from "../data-interactive-handler"
import { DIHandler, DIResources, DIValues } from "../data-interactive-types"
import { DIAttributeLocationValues } from "../data-interactive-data-set-types"
import { getCollection } from "../data-interactive-utils"
import { withNoticesToRequester } from "../notification-requester"
import { attributeNotFoundResult, collectionNotFoundResult, dataContextNotFoundResult } from "./di-results"

export const diAttributeLocationHandler: DIHandler = {
  update(resources: DIResources, values?: DIValues) {
    const { attributeLocation, dataContext } = resources
    if (!dataContext) return dataContextNotFoundResult
    if (!attributeLocation) return attributeNotFoundResult
    const sourceCollection = dataContext.getCollectionForAttribute(attributeLocation.id)

    const { collection, position } = (values ?? {}) as DIAttributeLocationValues
    // A destination collection that doesn't resolve moves nothing, as in V2 (document_helper.js:412-420)
    const targetCollection = collection === "parent"
      ? dataContext.getParentCollection(sourceCollection?.id)
      : collection != null ? getCollection(dataContext, `${collection}`) : sourceCollection
    if (!targetCollection) return collectionNotFoundResult

    const targetAttrs = dataContext.getCollection(targetCollection.id)?.attributes ?? []
    const numPos = position == null ? NaN : Number(position)

    // If the position isn't specified or isn't a number, make the attribute the right-most
    // Otherwise, round the position to an integer
    const pos = isNaN(numPos) ? targetAttrs.length : Math.round(numPos)

    // Snap the position to the left or right if it is negative or very large
    const _position = pos < 0 ? 0 : pos > targetAttrs.length ? targetAttrs.length : pos
    const afterAttrId = targetAttrs[_position - 1]?.id

    // V2 sent the requester its own moveAttribute, and the deleteCollection of a collection the move emptied,
    // since the change recorded no requester (document_helper.js:407-410, where `this` is the document helper,
    // which has no id)
    withNoticesToRequester(["moveAttribute", "deleteCollection"], () => {
      moveAttribute({
        afterAttrId,
        attrId: attributeLocation.id,
        dataset: dataContext,
        includeNotifications: true,
        sourceCollection,
        targetCollection
      })
    })

    return { success: true }
  }
}

registerDIHandler("attributeLocation", diAttributeLocationHandler)
