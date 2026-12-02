import { types } from "mobx-state-tree"

/**
 * Generates a CODAP v2-compatible numeric id as a string.
 *
 * @returns the generated id
 */
export function v3Id(prefix: string) {
  // The maximum representable integer in JavaScript is ~9e15.
  // We lower the ceiling a bit and raise the floor to avoid conflicting with
  // generated SproutCore ids which auto-increment from 1.
  const kFactor = 1e15
  const kOffset = 1e10
  return `${prefix}${Math.floor(kFactor * Math.random()) + kOffset}`
}

export function toV3Id(prefix: string, v2Id: number | string) {
  // If it's a non-numeric string, just return it
  if (typeof v2Id === "string" && !isFinite(+v2Id)) return v2Id
  return `${prefix}${v2Id}`
}

export const kAttrIdPrefix = "ATTR"
export const kCaseIdPrefix = "CASE"
export const kCollectionIdPrefix = "COLL"
export const kDataSetIdPrefix = "DATA"
export const kGlobalIdPrefix = "GLOB"
export const kItemIdPrefix = "ITEM"
export const kTileIdPrefix = "TILE"

export const toV3AttrId = (v2Id: number | string) => toV3Id(kAttrIdPrefix, v2Id)
export const toV3CaseId = (v2Id: number | string) => toV3Id(kCaseIdPrefix, v2Id)
export const toV3CollectionId = (v2Id: number | string) => toV3Id(kCollectionIdPrefix, v2Id)
export const toV3DataSetId = (v2Id: number | string) => toV3Id(kDataSetIdPrefix, v2Id)
export const toV3GlobalId = (v2Id: number | string) => toV3Id(kGlobalIdPrefix, v2Id)
// A plugin's whole-number item id gets the prefix CODAP's own item ids have; any other id, such as "s9" or "007",
// is kept as given, as in v2 (data_set.js:173-176)
export function toV3ItemId(v2Id: number | string) {
  const id = String(v2Id)
  return /^(0|[1-9]\d*)$/.test(id) ? `${kItemIdPrefix}${id}` : id
}
export const toV3TileId = (v2Id: number | string) => toV3Id(kTileIdPrefix, v2Id)

export function toV2Id(_v3Id: string) {
  // strip any prefix and return the numeric value of the rest
  const result = /[A-Za-z]*(\d+)/.exec(_v3Id)
  return +(result?.[1] ?? NaN)
}

// An item's id as a plugin sees it: a whole number for an id CODAP assigned, and any other id, such as a plugin's
// "s9" or a v2 document's "id:MI6q06WKpTt1bAMq", as it is, as in v2 (data_set.js:173-176)
// A whole number too large to be exact as a number is reported as text. An id that earlier versions of v3 stored
// with the prefix, such as ITEM007 for a plugin's "007" or ITEM-5 for -5, is reported without it.
export function toV2ItemIdValue(itemId: string): number | string {
  const digits = /^(?:ITEM)?(0|[1-9]\d*)$/.exec(itemId)?.[1]
  if (digits != null) return Number.isSafeInteger(Number(digits)) ? Number(digits) : digits
  const legacyId = toLegacyV2ItemId(itemId)
  return legacyId ?? itemId
}

// the id an earlier version of v3 stored with the prefix, which it gave any finite id
function toLegacyV2ItemId(itemId: string) {
  const id = itemId.startsWith(kItemIdPrefix) ? itemId.slice(kItemIdPrefix.length) : undefined
  return id?.trim() && isFinite(Number(id)) ? id : undefined
}

// The ids an item a plugin names by `v2Id` can be stored under, the usual one first: the id toV3ItemId forms; the
// id as given, such as a whole number from a v2 document; and, for a finite id, the form earlier versions of v3
// stored, such as ITEM007 for "007".
export function v3ItemIdCandidates(v2Id: number | string) {
  const id = String(v2Id)
  const candidates = [toV3ItemId(id), id]
  if (id.trim() && isFinite(+id)) candidates.push(`${kItemIdPrefix}${id}`)
  return Array.from(new Set(candidates))
}

export function maybeToV2Id(_v3Id?: string) {
  if (!_v3Id) return
  return toV2Id(_v3Id)
}

/**
 * This creates the definition for an identifier field in MST, which generates
 * a CODAP v2-compatible numeric id as a string if an id is not provided.
 *
 * @returns the generated id
 */
export function typeV3Id(prefix: string) {
  return types.optional(types.identifier, () => v3Id(prefix))
}
