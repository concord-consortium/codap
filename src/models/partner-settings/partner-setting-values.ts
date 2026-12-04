import {
  isPartnerSettingName, kPartnerSettings, PartnerSettingName, PartnerSettingType
} from "./partner-settings-registry"

export interface IPartnerImage {
  // a plain file name in the partner config's own folder
  file: string
  alt: string
}

export interface IPartnerDocument {
  name: string
  url: string
  description?: string
}

export interface IPartnerFolder {
  name: string
  type: "folder"
  children: PartnerDocumentItem[]
}

// the cloud-file-manager read-only provider's list format, restricted to inline folders
export type PartnerDocumentItem = IPartnerDocument | IPartnerFolder

interface IPartnerSettingValueTypes {
  boolean: boolean
  string: string
  url: string
  image: IPartnerImage
  documents: PartnerDocumentItem[]
}

export type PartnerSettingValue<N extends PartnerSettingName> =
  IPartnerSettingValueTypes[(typeof kPartnerSettings)[N]["type"]]

export type PartnerSettingValues = { [N in PartnerSettingName]?: PartnerSettingValue<N> }

/*
 * jQuery's own test for a JSONP request (jQuery 3.7.1, src/ajax/jsonp.js). The
 * cloud-file-manager loads document links with `$.ajax({ dataType: "json" })`,
 * which jQuery turns into a <script> load when the whole url, fragment included,
 * matches this. Keep it identical to jQuery's.
 */
const kJsonpUrlRegex = /(=)\?(?=&|$)|\?\?/

// a plain name that can't reach another folder, with a raster extension; svg can run script when opened directly
const kPartnerImageFileRegex = /^[A-Za-z0-9][A-Za-z0-9_-]*\.(png|jpg|jpeg|gif|webp)$/i

// without `<` or `>`, partner text can't form a tag even where a consumer renders it as HTML
const kMarkupCharRegex = /[<>]/

// folders nested deeper than this are dropped; cloud-file-manager's recursion overflows the stack on deep lists
export const kMaxPartnerFolderDepth = 10

export function isPartnerText(value: unknown): value is string {
  return typeof value === "string" && !kMarkupCharRegex.test(value)
}

/*
 * The cloud-file-manager looks labels up in its plain-object string tables and calls `replace` on what it
 * finds, so a label naming a built-in object property ("constructor", "__proto__") crashes its dialogs.
 */
export function isBuiltInPropertyName(value: string) {
  return value in Object.prototype
}

function isNonBlankPartnerText(value: unknown): value is string {
  return isPartnerText(value) && value.trim() !== "" && !isBuiltInPropertyName(value)
}

export function isObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value)
}

/*
 * The `https://` prefix test is on the raw string because the url parser alone
 * accepts `https:example.org`, which a page resolves as a path on its own host.
 */
export function isValidPartnerUrl(value: unknown): value is string {
  if (typeof value !== "string" || !/^https:\/\//i.test(value)) return false
  let url: URL
  try {
    url = new URL(value)
  }
  catch {
    return false
  }
  // credentials let a link read as one host and go to another, e.g. https://concord.org@example.com
  if (url.username || url.password) return false
  return !kJsonpUrlRegex.test(value)
}

export function isValidPartnerImageFile(value: unknown): value is string {
  return typeof value === "string" && kPartnerImageFileRegex.test(value)
}

function validateImage(value: unknown): IPartnerImage | undefined {
  if (!isObject(value)) return
  const { file, alt } = value
  if (!isValidPartnerImageFile(file) || !isNonBlankPartnerText(alt)) return
  return { file, alt }
}

/*
 * Whether a `#file=partner:<name>` link opens the document named `name`. The cloud-file-manager writes the
 * name with `encodeURIComponent` (which throws on a lone surrogate), decodes the hash again while it holds
 * `%20` or `%25`, keeps only the text between its first and second `:`, and looks the name up after
 * `unescape`. A name `unescape` leaves unchanged has no `%20` or `%25`, so it skips the extra decoding and
 * comes back as written; any other name comes back changed or not at all.
 */
export function isPartnerLinkableName(name: string) {
  try {
    encodeURIComponent(name)
  }
  catch {
    return false
  }
  return !name.includes(":") && unescape(name) === name
}

// `fileNames` collects the documents kept so far; a link opens the first document with its name
function validateItem(item: unknown, depth: number, fileNames: Set<string>): PartnerDocumentItem[] {
  if (!isObject(item) || !isNonBlankPartnerText(item.name)) return []
  const { name } = item
  if (item.type === "folder") {
    if (depth > kMaxPartnerFolderDepth) return []
    const children = validateItems(item.children, depth + 1, fileNames)
    return children ? [{ name, type: "folder", children }] : []
  }
  if (!isValidPartnerUrl(item.url) || !isPartnerLinkableName(name) || fileNames.has(name)) return []
  fileNames.add(name)
  const { url, description } = item
  return [isPartnerText(description) ? { name, url, description } : { name, url }]
}

// `depth` is the folder level the items sit in; the top-level list is level 1
function validateItems(value: unknown, depth: number, fileNames: Set<string>): PartnerDocumentItem[] | undefined {
  if (!Array.isArray(value)) return
  return value.flatMap(item => validateItem(item, depth, fileNames))
}

function validateDocuments(value: unknown): PartnerDocumentItem[] | undefined {
  const items = validateItems(value, 1, new Set())
  return items?.length ? items : undefined
}

const kPartnerSettingValidators:
  { [T in PartnerSettingType]: (value: unknown) => IPartnerSettingValueTypes[T] | undefined } = {
    boolean: value => typeof value === "boolean" ? value : undefined,
    string: value => isNonBlankPartnerText(value) ? value : undefined,
    url: value => isValidPartnerUrl(value) ? value : undefined,
    image: validateImage,
    documents: validateDocuments
  }

export function isPartnerSettingType(type: string): type is PartnerSettingType {
  return Object.prototype.hasOwnProperty.call(kPartnerSettingValidators, type)
}

// a value as CODAP would apply it to a setting of `type`, or undefined when CODAP drops it
export function validatePartnerValue<T extends PartnerSettingType>(type: T, value: unknown) {
  return kPartnerSettingValidators[type](value)
}

/*
 * Reduces a partner config's settings object to the values that pass their type's
 * checks. Each value stands alone: an invalid one is dropped and the rest still
 * apply. Names that aren't partner settings are ignored.
 */
export function validatePartnerSettings(settings: unknown): PartnerSettingValues {
  const values: PartnerSettingValues = {}
  if (!isObject(settings)) return values
  Object.entries(settings).forEach(([name, value]) => {
    if (!isPartnerSettingName(name)) return
    const valid = validatePartnerSetting(name, value)
    if (valid !== undefined) Object.assign(values, { [name]: valid })
  })
  return values
}

// one setting's value as CODAP would apply it, or undefined when CODAP drops it
export function validatePartnerSetting<N extends PartnerSettingName>(name: N, value: unknown) {
  return validatePartnerValue(kPartnerSettings[name].type, value) as PartnerSettingValue<N> | undefined
}

/*
 * Whether CODAP keeps a document list item (not its folder's contents) at `depth`, the top-level list being 1.
 * For a document, `fileNames` holds the names of the documents CODAP kept before it, and gains its name when
 * it is kept. A folder's check adds its contents' names too, so pass a folder none.
 */
export function isKeptPartnerDocumentItem(item: unknown, depth: number, fileNames = new Set<string>()) {
  return validateItem(item, depth, fileNames).length > 0
}
