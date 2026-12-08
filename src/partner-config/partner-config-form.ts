import {
  isBuiltInPropertyName, isKeptPartnerDocumentItem, isObject, isPartnerText, isValidPartnerImageFile, isValidPartnerUrl,
  kMaxPartnerFolderDepth, validatePartnerSetting
} from "../models/partner-settings/partner-setting-values"
import {
  isPartnerSettingName, kPartnerSettingNames, kPartnerSettings, PartnerSettingName
} from "../models/partner-settings/partner-settings-registry"
import { shareLinkReason } from "./share-links"

// What the form edits: the known settings' values as found or typed, unchecked, and any settings this
// build doesn't know, kept as they were.
export interface IConfigDraft {
  name: string
  description: string
  values: Partial<Record<PartnerSettingName, unknown>>
  unknown: Record<string, unknown>
}

export function draftFromConfig(name: string, description: string, settings: Record<string, unknown>): IConfigDraft {
  const values: IConfigDraft["values"] = {}
  Object.entries(settings).forEach(([key, value]) => {
    if (isPartnerSettingName(key)) values[key] = value
  })
  // built as own properties, so a setting named "__proto__" is kept like any other
  const unknown = Object.fromEntries(Object.entries(settings).filter(([key]) => !isPartnerSettingName(key)))
  return { name, description, values, unknown }
}

// JSON with every object's keys sorted, so two values compare equal whatever order their keys were written in
export function stableStringify(value: unknown): string {
  return JSON.stringify(value, (_key, v) => isObject(v)
    ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) : v)
}

// a value the author hasn't set: left out of the saved config
export function isUnset(value: unknown) {
  return value === undefined || value === false || (typeof value === "string" && value.trim() === "") ||
    (Array.isArray(value) && value.length === 0)
}

export function settingsFromDraft(draft: IConfigDraft): Record<string, unknown> {
  const settings: Record<string, unknown> = { ...draft.unknown }
  kPartnerSettingNames.forEach(name => {
    const value = draft.values[name]
    if (!isUnset(value)) settings[name] = value
  })
  return settings
}

const kTextReason = "CODAP drops text containing < or >."
const kBuiltInNameReason = "CODAP can't use this word as a label."

// why CODAP drops text that isn't blank
function textReason(value: string) {
  return isPartnerText(value) ? kBuiltInNameReason : kTextReason
}

function urlReason(value: string) {
  if (!/^https:\/\//i.test(value)) return "Links must be absolute and start with https://."
  try {
    const url = new URL(value)
    if (url.username || url.password) return "Links can't hold a user name or password."
  }
  catch {
    return "This isn't a valid link."
  }
  return "CODAP refuses script-style callback links (=? or ??)."
}

export function getSettingFlag(name: PartnerSettingName, value: unknown): string | undefined {
  if (isUnset(value) || validatePartnerSetting(name, value) !== undefined) return undefined
  const { type } = kPartnerSettings[name]
  switch (type) {
    case "string":
      return typeof value === "string" ? textReason(value) : "Not text; CODAP drops it."
    case "url":
      return typeof value === "string" ? urlReason(value) : "Not a link; CODAP drops it."
    case "image": {
      if (!isObject(value)) return "Not a logo; CODAP drops it."
      if (!isValidPartnerImageFile(value.file)) return "CODAP drops this logo's file name."
      const { alt } = value
      return typeof alt === "string" && alt.trim() !== "" ? textReason(alt) : "The logo needs alt text."
    }
    case "documents":
      return Array.isArray(value) ? undefined : "Not a document list; CODAP drops it."
    case "boolean":
      return "Not on or off; CODAP drops it."
    default:
      return `Not a ${type}; CODAP drops it.`
  }
}

function nameReason(item: Record<string, unknown>) {
  if (typeof item.name !== "string" || !item.name.trim()) return "A name is required."
  if (!isPartnerText(item.name)) return kTextReason
  if (isBuiltInPropertyName(item.name)) return kBuiltInNameReason
}

function linkReason(item: Record<string, unknown>) {
  if (typeof item.url !== "string" || !item.url) return "A link is required."
  return shareLinkReason(item.url) ?? (isValidPartnerUrl(item.url) ? undefined : urlReason(item.url))
}

function itemReason(item: unknown, depth: number) {
  if (!isObject(item)) return "Not a document or folder; CODAP drops it."
  const name = nameReason(item)
  if (name) return name
  if (item.type === "folder") {
    return depth > kMaxPartnerFolderDepth
      ? `Folders can be at most ${kMaxPartnerFolderDepth} levels deep.` : "CODAP drops this folder."
  }
  return linkReason(item) ??
    "A lesson link can't open a document with this name: leave out \":\" and % codes such as %20."
}

// the input a flagged document or folder's message is about: its link only when its name passes
export function getDocumentFlagInput(item: unknown): "name" | "url" | undefined {
  if (!isObject(item)) return undefined
  return item.type !== "folder" && !nameReason(item) && linkReason(item) ? "url" : "name"
}

// `fileNames` holds the documents CODAP kept so far, walking the list in its order: folders' contents first
export function getDocumentFlags(
  items: unknown[], depth = 1, prefix = "", flags = new Map<string, string>(), fileNames = new Set<string>()
) {
  items.forEach((item, index) => {
    const path = prefix ? `${prefix}.${index}` : `${index}`
    const isFolder = isObject(item) && item.type === "folder"
    const isKept = isKeptPartnerDocumentItem(item, depth)
    if (!isKept) {
      flags.set(path, itemReason(item, depth))
    }
    else if (!isFolder) {
      // called for every kept document, since it adds the document's name to `fileNames`
      const isFirst = isKeptPartnerDocumentItem(item, depth, fileNames)
      const reason = linkReason(item as Record<string, unknown>) ??
        (isFirst ? undefined : "CODAP keeps only the first document with this name.")
      if (reason) flags.set(path, reason)
    }
    if (isFolder) {
      // CODAP keeps nothing in a dropped folder, so its documents' names don't count
      const children = item.children
      if (Array.isArray(children)) {
        getDocumentFlags(children, depth + 1, path, flags, isKept ? fileNames : new Set(fileNames))
      }
    }
    else if (isObject(item) && item.description !== undefined && !isPartnerText(item.description)) {
      flags.set(`${path}.description`, typeof item.description === "string" ? kTextReason : "Not text; CODAP drops it.")
    }
  })
  return flags
}

export function getConfigRules(values: IConfigDraft["values"]) {
  const errors: string[] = []
  const warnings: string[] = []
  if (values.hideGoogleDrive === true && values.hideLocalFile === true &&
      validatePartnerSetting("partnerStorageDemoLabel", values.partnerStorageDemoLabel) === undefined) {
    errors.push("Hiding both Google Drive and local files leaves the file dialogs with no tabs: " +
      "leave one of them on, or set a demo storage label for a demonstration link.")
  }
  const hasLabel = validatePartnerSetting("partnerDocumentsLabel", values.partnerDocumentsLabel) !== undefined
  const hasDocuments = validatePartnerSetting("partnerDocuments", values.partnerDocuments) !== undefined
  if (hasLabel && !hasDocuments) {
    warnings.push("A documents label without documents is ignored: CODAP keeps Example Documents unchanged.")
  }
  if (hasDocuments && !hasLabel) warnings.push("Documents without a label are shown under \"Partner Documents\".")
  return { errors, warnings }
}

// the files a config's `image` settings name, each one a name the page could have stored
export function getImageFiles(settings: unknown) {
  const files = new Set<string>()
  if (!isObject(settings)) return files
  kPartnerSettingNames.forEach(name => {
    const value = settings[name]
    if (kPartnerSettings[name].type === "image" && isObject(value) && isValidPartnerImageFile(value.file)) {
      files.add(value.file)
    }
  })
  return files
}

export function getNameFlags(draft: IConfigDraft) {
  return {
    name: draft.name.trim() ? undefined : "A name is required.",
    description: draft.description.trim() ? undefined : "A description is required."
  }
}

export function canSave(draft: IConfigDraft) {
  const nameFlags = getNameFlags(draft)
  if (nameFlags.name || nameFlags.description) return false
  if (kPartnerSettingNames.some(name => getSettingFlag(name, draft.values[name]))) return false
  if (kPartnerSettingNames.some(name => {
    const value = draft.values[name]
    return kPartnerSettings[name].type === "documents" && Array.isArray(value) && getDocumentFlags(value).size > 0
  })) return false
  return !getConfigRules(draft.values).errors.length
}

export const kDemoStorageNote = "Leave it empty for no demo storage tab. For demonstrations only: students " +
  "using a link with demo storage can't save their work. A link for real classes needs Google Drive or local " +
  "files left on."
