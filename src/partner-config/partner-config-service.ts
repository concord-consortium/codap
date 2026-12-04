import {
  DeleteObjectCommand, ListObjectsV2Command, PutObjectCommand, S3Client
} from "@aws-sdk/client-s3"
import { S3Resource, TokenServiceClient } from "@concord-consortium/token-service"
import {
  IPartnerConfig, isValidPartnerConfigId, parsePartnerConfig, PartnerConfigId, partnerConfigUrl, PartnerEnvironment,
  partnerLogoUrl
} from "../models/partner-settings/partner-environment"
import { getImageFiles } from "./partner-config-form"

export const kPartnerConfigTool = "codap-partner-config"
export const kSavedConfigVersion = 1
const kConfigFile = "config.json"
// how many times Delete empties the config's folder before giving up on files that keep appearing
const kDeletePasses = 3
const kConfigCacheControl = "no-cache"
// a logo's name is never reused, so it can be cached for good
const kLogoCacheControl = "public, max-age=31536000, immutable"
// the logo types CODAP accepts, by extension, with the type each is stored as
const kLogoTypes: Record<string, string> = {
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp"
}
const kLogoExtensions = Object.keys(kLogoTypes)
const kLogoSuffixes = kLogoExtensions.map(extension => `.${extension}`)
export const kLogoAccept = kLogoSuffixes.join(",")
export const kLogoTypeMessage =
  `A logo must be a ${kLogoSuffixes.slice(0, -1).join(", ")} or ${kLogoSuffixes[kLogoSuffixes.length - 1]} file.`

export type PartnerConfigResource = S3Resource & { id: PartnerConfigId }

export const byName = (a: PartnerConfigResource, b: PartnerConfigResource) => a.name.localeCompare(b.name)

export type LoadedConfig =
  | { status: "ok", settings: Record<string, unknown> }
  // no config.json, as when a create's first write failed: edit it as the empty config
  | { status: "missing" }
  // not JSON, or a version this page can't write back without changing it
  | { status: "unreadable" }

// a logo file's extension, lower case, when it's one CODAP accepts
export function getLogoExtension(fileName: string) {
  const extension = /\.([^.]+)$/.exec(fileName)?.[1].toLowerCase()
  return extension && kLogoExtensions.includes(extension) ? extension : undefined
}

export function getLogoContentType(fileName: string) {
  const extension = getLogoExtension(fileName)
  return extension ? kLogoTypes[extension] : undefined
}

// Delete failed after removing some of the config's files, so its saved settings may be gone while it remains.
// a Delete that failed after deleting `files` (names in the config's folder), config.json first among them
export class ConfigFilesDeletedError extends Error {
  constructor(message: string, readonly files: string[]) {
    super(message)
  }
}

// an error's message, without a closing period, for a sentence the page writes around it
export function errorText(error: unknown) {
  return (error instanceof Error ? error.message : String(error)).replace(/\.$/, "")
}

export class PartnerConfigService {
  constructor(private environment: PartnerEnvironment, private getJwt: () => Promise<string>) {}

  private async client() {
    // env is explicit because the client takes any concord.org host for production; the environment names match
    return new TokenServiceClient({ jwt: await this.getJwt(), env: this.environment })
  }

  private async storage(resource: PartnerConfigResource) {
    const client = await this.client()
    const { accessKeyId, secretAccessKey, sessionToken } = await client.getCredentials(resource.id)
    const s3 = new S3Client({ region: resource.region, credentials: { accessKeyId, secretAccessKey, sessionToken } })
    return { s3, key: (file = "") => client.getPublicS3Path(resource, file) }
  }

  private async put(resource: PartnerConfigResource, file: string, body: string | Uint8Array,
    contentType: string, cacheControl: string) {
    const { s3, key } = await this.storage(resource)
    await s3.send(new PutObjectCommand({
      Bucket: resource.bucket, Key: key(file), Body: body, ContentType: contentType, CacheControl: cacheControl
    }))
  }

  async list(): Promise<PartnerConfigResource[]> {
    const client = await this.client()
    const resources = await client.listResources({ type: "s3Folder", tool: kPartnerConfigTool, amOwner: "true" })
    return (resources as PartnerConfigResource[])
      .filter(resource => isValidPartnerConfigId(resource.id))
      .sort(byName)
  }

  async create(name: string, description: string) {
    const client = await this.client()
    const resource = await client.createResource({
      name, description, type: "s3Folder", tool: kPartnerConfigTool, accessRuleType: "user"
    }) as PartnerConfigResource
    if (!isValidPartnerConfigId(resource.id)) throw new Error("The token service gave a malformed config id.")
    await this.saveSettings(resource, {})
    return resource
  }

  async rename(resource: PartnerConfigResource, name: string, description: string) {
    const client = await this.client()
    await client.updateResource(resource.id, { name, description })
  }

  // read fresh from the environment's config location, never the token service's publicUrl
  async loadText(id: PartnerConfigId): Promise<string | undefined> {
    const response = await fetch(partnerConfigUrl(this.environment, id), { cache: "no-cache" })
    // a missing production config answers 403, since that location can't be listed publicly
    if (response.status === 403 || response.status === 404) return undefined
    if (!response.ok) throw new Error(`Loading the config failed (${response.status}).`)
    return response.text()
  }

  async load(id: PartnerConfigId): Promise<LoadedConfig> {
    const text = await this.loadText(id)
    if (text === undefined) return { status: "missing" }
    let config: IPartnerConfig | undefined
    try {
      config = parsePartnerConfig(JSON.parse(text))
    }
    catch {
      return { status: "unreadable" }
    }
    return config ? { status: "ok", settings: config.settings } : { status: "unreadable" }
  }

  async saveSettings(resource: PartnerConfigResource, settings: Record<string, unknown>) {
    const text = JSON.stringify({ version: kSavedConfigVersion, settings }, null, 2)
    await this.put(resource, kConfigFile, text, "application/json", kConfigCacheControl)
  }

  async uploadLogo(resource: PartnerConfigResource, file: File) {
    const extension = getLogoExtension(file.name)
    if (!extension) throw new Error(kLogoTypeMessage)
    const name = `${crypto.randomUUID()}.${extension}`
    await this.put(resource, name, new Uint8Array(await file.arrayBuffer()), kLogoTypes[extension], kLogoCacheControl)
    return name
  }

  async deleteFile(resource: PartnerConfigResource, file: string) {
    const { s3, key } = await this.storage(resource)
    await s3.send(new DeleteObjectCommand({ Bucket: resource.bucket, Key: key(file) }))
  }

  /*
   * A new config holding copies of the source's config.json and of every image file it names. A source with no
   * config.json gets the empty config. Returns the copy, and whether any image couldn't be copied.
   */
  async duplicate(source: PartnerConfigResource) {
    const text = await this.loadText(source.id)
    const copy = await this.create(`Copy of ${source.name}`, source.description)
    let logoFailed = false
    for (const file of this.getImageFiles(text)) {
      try {
        const response = await fetch(partnerLogoUrl(this.environment, source.id, file) as string,
          { cache: "no-cache" })
        if (!response.ok) throw new Error()
        const bytes = new Uint8Array(await response.arrayBuffer())
        await this.put(copy, file, bytes, getLogoContentType(file) as string, kLogoCacheControl)
      }
      catch {
        logoFailed = true
      }
    }
    if (text !== undefined) await this.put(copy, kConfigFile, text, "application/json", kConfigCacheControl)
    return { copy, logoFailed }
  }

  private getImageFiles(text: string | undefined) {
    try {
      return getImageFiles(text && JSON.parse(text)?.settings)
    }
    catch {
      return new Set<string>()
    }
  }

  /*
   * Deletes every file in the config's folder, then its record. The token service deletes only the record,
   * and refuses credentials afterward, so files left then would stay public for good. config.json goes first,
   * so once any file is gone the link no longer applies the config's settings. A save from another tab can
   * write files meanwhile, so the folder is listed again until it is empty, and the record is deleted only then.
   */
  async remove(resource: PartnerConfigResource) {
    const { s3, key } = await this.storage(resource)
    const deleted = new Set<string>()
    const deleteObject = async (objectKey: string) => {
      await s3.send(new DeleteObjectCommand({ Bucket: resource.bucket, Key: objectKey }))
      deleted.add(objectKey.slice(key().length))
    }
    const listKeys = async () => {
      const keys: string[] = []
      let token: string | undefined
      do {
        const page = await s3.send(new ListObjectsV2Command({
          Bucket: resource.bucket, Prefix: key(), ContinuationToken: token
        }))
        for (const object of page.Contents ?? []) if (object.Key) keys.push(object.Key)
        token = page.IsTruncated ? page.NextContinuationToken : undefined
      } while (token)
      return keys
    }
    try {
      await deleteObject(key(kConfigFile))
      for (let pass = 1; ; pass++) {
        const keys = await listKeys()
        if (!keys.length) break
        if (pass > kDeletePasses) throw new Error("Files kept appearing in the config's folder")
        for (const objectKey of keys) await deleteObject(objectKey)
      }
      const client = await this.client()
      await client.deleteResource(resource.id)
    }
    catch (e) {
      throw deleted.size ? new ConfigFilesDeletedError(errorText(e), [...deleted]) : e
    }
  }
}
