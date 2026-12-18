import { ICollectionModel } from "../../models/data/collection"
import { IAttribute } from "../../models/data/attribute"
import {
  createAttributesNotification, createCollectionNotification, deleteCollectionNotification,
  updateAttributesNotification, updateCollectionNotification
} from "../../models/data/data-set-notifications"
import { getItemsDeletedWithCollection } from "../../models/data/data-set-utils"
import { isNonEmptyCollectionLabels } from "../../models/shared/data-set-metadata"
import { getMetadataFromDataSet } from "../../models/shared/shared-data-utils"
import { toV2Id } from "../../utilities/codap-utils"
import { registerDIHandler } from "../data-interactive-handler"
import { DIHandler, DIResources, DIValues} from "../data-interactive-types"
import {
  DIAttribute, DICollection, DICreateCollection, DIUpdateCollection
} from "../data-interactive-data-set-types"
import { convertCollectionToV2 } from "../data-interactive-type-utils"
import { getCollection } from "../data-interactive-utils"
import { createAttribute, updateAttribute } from "./di-handler-utils"
import {
  cannotDeleteOnlyCollectionResult, collectionNotFoundResult, dataContextNotFoundResult, valuesRequiredResult
} from "./di-results"

export const diCollectionHandler: DIHandler = {
  create(resources: DIResources, values?: DIValues) {
    const { dataContext } = resources
    if (!dataContext) return dataContextNotFoundResult
    if (!values) return valuesRequiredResult

    const metadata = getMetadataFromDataSet(dataContext)
    const collections = Array.isArray(values) ? values : [values]
    const returnValues: DICollection[] = []

    const newCollections: ICollectionModel[] = []
    const createdAttributes: IAttribute[] = []
    const updatedAttributes: IAttribute[] = []
    dataContext.applyModelChange(() => {
      // Find the empty default collection if it exists. It will be removed if any collections are added.
      const oldCollection = dataContext.collections.length === 1 && dataContext.collections[0]
      const emptyCollection = oldCollection && oldCollection.attributes.length === 0 ? oldCollection : undefined

      collections.forEach(collection => {
        const { labels, name, title, parent, attributes, attrs } = collection as DICreateCollection
        // Collections require a name, so bail if one isn't included
        if (!name) return

        // Attributes can be specified in both attributes and attrs
        const _attributes = Array.isArray(attributes) ? attributes : []
        const _attrs = Array.isArray(attrs) ? attrs : []
        const newAttributes = [..._attributes, ..._attrs]

        // A collection that already has the name gets the attributes instead (see updateCollectionAttributes)
        const existingCollection = dataContext.getCollectionByName(name)
        if (existingCollection) {
          updateCollectionAttributes(existingCollection, newAttributes)
          returnValues.push({ id: toV2Id(existingCollection.id), name: existingCollection.name })
          return
        }

        // The default is to add the collection as the right-most
        let beforeCollectionId: string | undefined
        if (parent && dataContext.collections.length > 0) {
          const parentCollection = getCollection(dataContext, parent)
          if (parentCollection) {
            // If a parent collection is specified,
            // place the new collection before the parent collection's immediate child
            const parentIndex = dataContext.getCollectionIndex(parentCollection.id)
            if (parentIndex < dataContext.collections.length - 1) {
              beforeCollectionId = dataContext.collections[parentIndex + 1].id
            }
          } else {
            // If a parent is specified but it doesn't exist, add the collection as the left-most.
            // The documentation says "root" should be used for this, but any non-collection will work in v2,
            // and "root" will NOT work if there's a collection named "root".
            beforeCollectionId = dataContext.collections[0].id
          }
        }

        // If no before collection is specified, we have to explicitly put the new collection after the
        // child-most collection
        const options = beforeCollectionId ? { before: beforeCollectionId }
          : { after: dataContext.collectionIds[dataContext.collectionIds.length - 1] }
        const newCollection = dataContext.addCollection({ name, _title: title }, options)
        if (isNonEmptyCollectionLabels(labels)) {
          metadata?.setCollectionLabels(newCollection.id, labels)
        }
        newCollections.push(newCollection)

        newAttributes.forEach(newAttribute => {
          // Each attribute must have a unique name
          if (newAttribute.name && !dataContext.getAttributeByName(newAttribute.name)) {
            createAttribute(newAttribute, dataContext, newCollection, metadata)
          }
        })

        returnValues.push({ id: toV2Id(newCollection.id), name: newCollection.name })
      })

      // Remove the empty default collection if any collections were added
      // (unless the request added attributes to it)
      if (emptyCollection?.attributes.length === 0 && dataContext.collections.length > 1) {
        dataContext.removeCollection(emptyCollection)
      }
    }, {
      notify: () => [
        ...newCollections.map(newCollection => createCollectionNotification(newCollection, dataContext)),
        ...(createdAttributes.length ? [createAttributesNotification(createdAttributes, dataContext)] : []),
        ...(updatedAttributes.length ? [updateAttributesNotification(updatedAttributes, dataContext)] : [])
      ]
    })

    // As V2 did (data_context.js:589-600; collection_client.js:187-196, 320-357), creates the attributes the
    // collection lacks, updates the ones it has, and puts them first, in the order given, ahead of its others
    function updateCollectionAttributes(collection: ICollectionModel, attributeValues: DIAttribute[]) {
      const orderedAttributes: IAttribute[] = []
      attributeValues.forEach(attributeValue => {
        const { name: attributeName, ...properties } = attributeValue
        if (!attributeName) return
        const attribute = collection.getAttributeByName(attributeName)
        if (attribute) {
          // an entry with only a name changes nothing, so sends no notice
          if (Object.keys(properties).length) {
            updateAttribute(attribute, properties, dataContext)
            if (!updatedAttributes.includes(attribute)) updatedAttributes.push(attribute)
          }
          if (!orderedAttributes.includes(attribute)) orderedAttributes.push(attribute)
        }
        // Each attribute must have a unique name
        else if (!dataContext!.getAttributeByName(attributeName)) {
          const newAttribute = createAttribute(attributeValue, dataContext!, collection, metadata)
          if (newAttribute) {
            createdAttributes.push(newAttribute)
            orderedAttributes.push(newAttribute)
          }
        }
      })
      orderedAttributes.forEach((attribute, index) => {
        const attributeAtIndex = collection.attributes[index]
        if (attributeAtIndex && attributeAtIndex.id !== attribute.id) {
          collection.moveAttribute(attribute.id, { before: attributeAtIndex.id })
        }
      })
    }

    return { success: true, values: returnValues }
  },

  delete(resources: DIResources) {
    const { collection: _collection, dataContext } = resources
    if (!dataContext) return dataContextNotFoundResult
    if (!_collection) return collectionNotFoundResult
    const collectionId = _collection.id
    const collection = dataContext.getCollection(collectionId)
    if (!collection) return collectionNotFoundResult
    // As V2 did (data_context.js:2094-2096), a data context keeps at least one collection
    if (dataContext.collections.length === 1) return cannotDeleteOnlyCollectionResult

    // As in V2 (data_context.js:1745-1758), plugins hear of the deleted items only through deleteCollection.
    // The case table's Delete Attribute sends deleteCases for them too (see deleteAttributeFromTable).
    const deletedItemIds = getItemsDeletedWithCollection(dataContext, collection)
    dataContext.applyModelChange(() => {
      if (deletedItemIds.length) dataContext.removeCases(deletedItemIds)
      dataContext.removeCollectionWithAttributes(collection)
    }, {
      notify: deleteCollectionNotification(dataContext)
    })

    return { success: true, values: { collections: [toV2Id(collectionId)] } }
  },

  get(resources: DIResources) {
    const { collection, dataContext } = resources
    if (!dataContext) return dataContextNotFoundResult
    if (!collection) return collectionNotFoundResult

    const v2Collection = convertCollectionToV2(collection, { dataSet: dataContext })
    return {
      success: true,
      values: v2Collection
    }
  },

  update(resources: DIResources, values?: DIValues) {
    const { collection, dataContext } = resources
    if (!dataContext) return dataContextNotFoundResult
    if (!collection) return collectionNotFoundResult

    if (values) {
      const { name, title, labels } = values as DIUpdateCollection

      // As V2 did (data_context.js:620-641), name renames the collection. As in the case table, the name is
      // trimmed, and an empty or unchanged one is ignored.
      const newName = typeof name === "string" ? name.trim() : ""
      const setsName = !!newName && newName !== collection.name
      const setsTitle = !!title
      const setsLabels = isNonEmptyCollectionLabels(labels)
      dataContext.applyModelChange(() => {
        const metadata = getMetadataFromDataSet(dataContext)
        if (setsName) collection.setName(newName)
        if (setsTitle) collection.setTitle(title)
        if (setsLabels) {
          metadata?.setCollectionLabels(collection.id, labels)
        }
      }, {
        notify: setsName || setsTitle || setsLabels
          ? () => updateCollectionNotification(collection, dataContext)
          : undefined
      })
    }

    return { success: true }
  }
}

registerDIHandler("collection", diCollectionHandler)
