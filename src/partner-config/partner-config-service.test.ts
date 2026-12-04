import { DeleteObjectCommand, ListObjectsV2Command, PutObjectCommand, S3Client } from "@aws-sdk/client-s3"
import { TokenServiceClient } from "@concord-consortium/token-service"
import { isValidPartnerImageFile } from "../models/partner-settings/partner-setting-values"
import {
  ConfigFilesDeletedError, errorText, getLogoContentType, kLogoAccept, kLogoTypeMessage, PartnerConfigResource,
  PartnerConfigService
} from "./partner-config-service"

jest.mock("@concord-consortium/token-service", () => ({ TokenServiceClient: jest.fn() }))

const kId = "QrXXPTPCttyaWzII6app"
const kCopyId = "ZzYYPTPCttyaWzII6abc"
const kFolder = "https://token-service-files.s3.amazonaws.com/codap-partner-config/"
const originalFetch = global.fetch

function resource(id = kId, name = "Partner", description = "A partner"): PartnerConfigResource {
  return {
    id, name, description, type: "s3Folder", tool: "codap-partner-config", accessRules: [],
    bucket: "token-service-files", folder: "codap-partner-config", region: "us-east-1",
    publicPath: `codap-partner-config/${id}/`, publicUrl: `${kFolder}${id}/`
  } as unknown as PartnerConfigResource
}

const client = {
  listResources: jest.fn(),
  createResource: jest.fn(),
  updateResource: jest.fn(),
  deleteResource: jest.fn(),
  getCredentials: jest.fn(),
  getPublicS3Path: jest.fn((res: PartnerConfigResource, file = "") => `codap-partner-config/${res.id}/${file}`)
}

let send: jest.SpyInstance
let service: PartnerConfigService

function serve(files: Record<string, { status?: number, text?: string, bytes?: number[] }>) {
  global.fetch = jest.fn((url: string) => {
    const file = files[url]
    const status = file ? file.status ?? 200 : 404
    return Promise.resolve({
      ok: status >= 200 && status < 300, status,
      text: () => Promise.resolve(file?.text ?? ""),
      arrayBuffer: () => Promise.resolve(new Uint8Array(file?.bytes ?? []).buffer)
    })
  }) as jest.Mock
}

function sentInputs(command: unknown) {
  return send.mock.calls.filter(([sent]) => sent instanceof (command as any)).map(([sent]) => sent.input)
}

function logoFile(name: string, type = "") {
  const file = new File([new Uint8Array([1, 2, 3])], name, { type })
  // jsdom's File lacks arrayBuffer(), which browsers have
  Object.defineProperty(file, "arrayBuffer", { value: () => Promise.resolve(new Uint8Array([1, 2, 3]).buffer) })
  return file
}

beforeEach(() => {
  jest.clearAllMocks()
  ;(TokenServiceClient as unknown as jest.Mock).mockImplementation(() => client)
  client.getCredentials.mockResolvedValue({ accessKeyId: "a", secretAccessKey: "s", sessionToken: "t" })
  send = jest.spyOn(S3Client.prototype, "send").mockImplementation(() => Promise.resolve({}))
  service = new PartnerConfigService("staging", () => Promise.resolve("jwt"))
})

afterEach(() => {
  send.mockRestore()
  global.fetch = originalFetch
})

describe("PartnerConfigService", () => {
  it("gives the token service the JWT and the page's environment", async () => {
    client.listResources.mockResolvedValue([])
    await service.list()
    expect(TokenServiceClient).toHaveBeenCalledWith({ jwt: "jwt", env: "staging" })
  })

  describe("list", () => {
    it("asks for the author's configs, sorted by name, without malformed ids", async () => {
      client.listResources.mockResolvedValue([
        resource(kId, "Zebra"), resource("bad/id", "Bad"), resource(kCopyId, "Apple")
      ])
      const list = await service.list()
      expect(client.listResources).toHaveBeenCalledWith(
        { type: "s3Folder", tool: "codap-partner-config", amOwner: "true" })
      expect(list.map(({ name }) => name)).toEqual(["Apple", "Zebra"])
    })
  })

  describe("create", () => {
    it("makes a user-owned resource and writes the empty config", async () => {
      client.createResource.mockResolvedValue(resource())
      await expect(service.create("Partner", "A partner")).resolves.toEqual(resource())
      expect(client.createResource).toHaveBeenCalledWith({
        name: "Partner", description: "A partner", type: "s3Folder", tool: "codap-partner-config",
        accessRuleType: "user"
      })
      expect(sentInputs(PutObjectCommand)).toEqual([{
        Bucket: "token-service-files", Key: `codap-partner-config/${kId}/config.json`,
        Body: JSON.stringify({ version: 1, settings: {} }, null, 2),
        ContentType: "application/json", CacheControl: "no-cache"
      }])
    })

    it("rejects a malformed id from the token service without writing anything", async () => {
      client.createResource.mockResolvedValue(resource("../other"))
      await expect(service.create("Partner", "A partner"))
        .rejects.toThrow("The token service gave a malformed config id.")
      expect(send).not.toHaveBeenCalled()
    })
  })

  describe("rename", () => {
    it("sends both the name and the description", async () => {
      await service.rename(resource(), "New name", "New description")
      expect(client.updateResource).toHaveBeenCalledWith(kId, { name: "New name", description: "New description" })
    })
  })

  describe("load", () => {
    it("reads the environment's config location without the cache", async () => {
      const text = JSON.stringify({ version: 1, settings: { hidePlugins: true } })
      serve({ [`${kFolder}${kId}/config.json`]: { text } })
      await expect(service.load(kId as any)).resolves.toEqual({ status: "ok", settings: { hidePlugins: true } })
      expect(global.fetch).toHaveBeenCalledWith(`${kFolder}${kId}/config.json`, { cache: "no-cache" })
    })

    it.each([403, 404])("treats a %i as a missing config", async status => {
      serve({ [`${kFolder}${kId}/config.json`]: { status } })
      await expect(service.load(kId as any)).resolves.toEqual({ status: "missing" })
    })

    it("throws for another failure", async () => {
      serve({ [`${kFolder}${kId}/config.json`]: { status: 500 } })
      await expect(service.load(kId as any)).rejects.toThrow("Loading the config failed (500).")
    })

    it.each([
      ["text that isn't JSON", "{"],
      ["a version this page can't write", JSON.stringify({ version: 2, settings: {} })],
      ["no settings", JSON.stringify({ version: 1 })]
    ])("treats %s as unreadable", async (_case, text) => {
      serve({ [`${kFolder}${kId}/config.json`]: { text } })
      await expect(service.load(kId as any)).resolves.toEqual({ status: "unreadable" })
    })
  })

  describe("saveSettings", () => {
    it("writes the settings as the current config version", async () => {
      await service.saveSettings(resource(), { hidePlugins: true })
      expect(sentInputs(PutObjectCommand)).toEqual([{
        Bucket: "token-service-files", Key: `codap-partner-config/${kId}/config.json`,
        Body: JSON.stringify({ version: 1, settings: { hidePlugins: true } }, null, 2),
        ContentType: "application/json", CacheControl: "no-cache"
      }])
    })
  })

  describe("uploadLogo", () => {
    it("stores the file under a new name, with its extension's type rather than the browser's", async () => {
      const name = await service.uploadLogo(resource(), logoFile("Logo.PNG", "image/svg+xml"))
      expect(name).toMatch(/^[0-9a-f-]{36}\.png$/)
      const [input] = sentInputs(PutObjectCommand)
      expect(input).toEqual({
        Bucket: "token-service-files", Key: `codap-partner-config/${kId}/${name}`, Body: new Uint8Array([1, 2, 3]),
        ContentType: "image/png", CacheControl: "public, max-age=31536000, immutable"
      })
    })

    it("gives each upload its own name", async () => {
      const first = await service.uploadLogo(resource(), logoFile("logo.png"))
      const second = await service.uploadLogo(resource(), logoFile("logo.png"))
      expect(first).not.toBe(second)
      expect([first, second]).not.toContain("logo.png")
    })

    it.each(["logo.svg", "logo.png.svg", "logo.constructor", "logo"])("refuses %s without a request", async name => {
      await expect(service.uploadLogo(resource(), logoFile(name))).rejects.toThrow(kLogoTypeMessage)
      expect(send).not.toHaveBeenCalled()
      expect(client.getCredentials).not.toHaveBeenCalled()
    })
  })

  describe("deleteFile", () => {
    it("deletes the file in the config's folder", async () => {
      await service.deleteFile(resource(), "a.png")
      expect(sentInputs(DeleteObjectCommand)).toEqual([
        { Bucket: "token-service-files", Key: `codap-partner-config/${kId}/a.png` }
      ])
    })
  })

  describe("duplicate", () => {
    const sourceText = JSON.stringify({ version: 1, settings: { partnerLogo: { file: "a.png", alt: "A" } } })

    beforeEach(() => {
      client.createResource.mockResolvedValue(resource(kCopyId, "Copy of Partner"))
    })

    it("copies the config text and its logo under the same name", async () => {
      serve({
        [`${kFolder}${kId}/config.json`]: { text: sourceText },
        [`${kFolder}${kId}/a.png`]: { bytes: [9] }
      })
      const { copy, logoFailed } = await service.duplicate(resource())
      expect(copy.id).toBe(kCopyId)
      expect(logoFailed).toBe(false)
      expect(client.createResource).toHaveBeenCalledWith(expect.objectContaining(
        { name: "Copy of Partner", description: "A partner" }))
      const puts = sentInputs(PutObjectCommand)
      expect(puts.map(({ Key }) => Key)).toEqual([
        `codap-partner-config/${kCopyId}/config.json`,
        `codap-partner-config/${kCopyId}/a.png`,
        `codap-partner-config/${kCopyId}/config.json`
      ])
      expect(puts[1]).toEqual({
        Bucket: "token-service-files", Key: `codap-partner-config/${kCopyId}/a.png`, Body: new Uint8Array([9]),
        ContentType: "image/png", CacheControl: "public, max-age=31536000, immutable"
      })
      expect(puts[2]).toEqual({
        Bucket: "token-service-files", Key: `codap-partner-config/${kCopyId}/config.json`, Body: sourceText,
        ContentType: "application/json", CacheControl: "no-cache"
      })
      expect(global.fetch).toHaveBeenCalledWith(`${kFolder}${kId}/a.png`, { cache: "no-cache" })
    })

    it("copies the file of every image setting", async () => {
      const text = JSON.stringify({ version: 1, settings: {
        partnerLogo: { file: "a.png", alt: "A" }, partnerBanner: { file: "b.webp", alt: "B" }
      } })
      serve({
        [`${kFolder}${kId}/config.json`]: { text },
        [`${kFolder}${kId}/a.png`]: { bytes: [1] },
        [`${kFolder}${kId}/b.webp`]: { bytes: [2] }
      })
      let written: string[] = []
      await jest.isolateModulesAsync(async () => {
        jest.doMock("../models/partner-settings/partner-settings-registry", () =>
          require("../test/mock-partner-settings-registry").mockRegistryWith({
            partnerBanner: { description: "Partner banner", type: "image", group: "branding" }
          }))
        const s3 = await import("@aws-sdk/client-s3")
        const tokenService = await import("@concord-consortium/token-service")
        ;(tokenService.TokenServiceClient as unknown as jest.Mock).mockImplementation(() => client)
        const isolatedSend = jest.spyOn(s3.S3Client.prototype, "send").mockImplementation(() => Promise.resolve({}))
        const { PartnerConfigService: IsolatedService } = await import("./partner-config-service")
        await new IsolatedService("staging", () => Promise.resolve("jwt")).duplicate(resource())
        written = isolatedSend.mock.calls.map(([command]: any[]) => `${command.input.Key} ${command.input.ContentType}`)
        isolatedSend.mockRestore()
      })
      expect(written).toEqual([
        `codap-partner-config/${kCopyId}/config.json application/json`,
        `codap-partner-config/${kCopyId}/a.png image/png`,
        `codap-partner-config/${kCopyId}/b.webp image/webp`,
        `codap-partner-config/${kCopyId}/config.json application/json`
      ])
    })

    it("writes the empty config for a source with none", async () => {
      serve({})
      const { logoFailed } = await service.duplicate(resource())
      expect(logoFailed).toBe(false)
      expect(sentInputs(PutObjectCommand).map(({ Body }) => Body))
        .toEqual([JSON.stringify({ version: 1, settings: {} }, null, 2)])
    })

    it("skips a logo whose name CODAP refuses", async () => {
      serve({
        [`${kFolder}${kId}/config.json`]: {
          text: JSON.stringify({ version: 1, settings: { partnerLogo: { file: "logo.svg", alt: "A" } } })
        },
        [`${kFolder}${kId}/logo.svg`]: { bytes: [1] }
      })
      const { logoFailed } = await service.duplicate(resource())
      expect(logoFailed).toBe(false)
      expect(sentInputs(PutObjectCommand).map(({ Key }) => Key)).toEqual([
        `codap-partner-config/${kCopyId}/config.json`, `codap-partner-config/${kCopyId}/config.json`
      ])
    })

    it("copies a config file it can't read unchanged, with no images", async () => {
      serve({ [`${kFolder}${kId}/config.json`]: { text: "not json" } })
      const { copy, logoFailed } = await service.duplicate(resource())
      expect(copy.id).toBe(kCopyId)
      expect(logoFailed).toBe(false)
      expect(global.fetch).toHaveBeenCalledTimes(1)
      expect(sentInputs(PutObjectCommand).at(-1)?.Body).toBe("not json")
    })

    it("keeps the copy and reports a logo that couldn't be copied", async () => {
      serve({ [`${kFolder}${kId}/config.json`]: { text: sourceText } })
      const { copy, logoFailed } = await service.duplicate(resource())
      expect(copy.id).toBe(kCopyId)
      expect(logoFailed).toBe(true)
      expect(sentInputs(PutObjectCommand).at(-1)?.Body).toBe(sourceText)
    })
  })

  describe("remove", () => {
    // a config's folder in S3, listed `pageSize` files at a time; `onDelete` runs after each delete
    function fakeFolder(names: string[], pageSize = 2, onDelete: (files: Set<string>, key: string) => void = () => {}) {
      const files = new Set(names.map(name => `codap-partner-config/${kId}/${name}`))
      const order: string[] = []
      send.mockImplementation((command: unknown) => {
        if (command instanceof ListObjectsV2Command) {
          const start = Number(command.input.ContinuationToken ?? 0)
          const all = [...files].sort()
          const next = start + pageSize
          return Promise.resolve({ Contents: all.slice(start, next).map(Key => ({ Key })),
            IsTruncated: next < all.length, NextContinuationToken: String(next) })
        }
        if (command instanceof DeleteObjectCommand) {
          const key = command.input.Key as string
          order.push(`file ${key.split("/").pop()}`)
          files.delete(key)
          onDelete(files, key)
        }
        return Promise.resolve({})
      })
      client.deleteResource.mockImplementation(() => { order.push("resource"); return Promise.resolve() })
      return { files, order }
    }

    it("deletes config.json, then every other file in the folder across pages, then the resource", async () => {
      const { order } = fakeFolder(["a.png", "b.png", "config.json"], 1)
      await service.remove(resource())
      expect(sentInputs(ListObjectsV2Command)[0]).toMatchObject(
        { Bucket: "token-service-files", Prefix: `codap-partner-config/${kId}/` })
      expect(order).toEqual(["file config.json", "file a.png", "file b.png", "resource"])
      expect(client.deleteResource).toHaveBeenCalledWith(kId)
    })

    it("deletes a config.json saved again while it runs before deleting the resource", async () => {
      let saved = false
      const { files, order } = fakeFolder(["a.png", "config.json"], 2, (folder, key) => {
        if (key.endsWith("a.png") && !saved) { saved = true; folder.add(`codap-partner-config/${kId}/config.json`) }
      })
      await service.remove(resource())
      expect(order).toEqual(["file config.json", "file a.png", "file config.json", "resource"])
      expect(files.size).toBe(0)
    })

    it("keeps the resource while files keep appearing in the folder", async () => {
      let count = 0
      fakeFolder(["a.png"], 2, folder => { folder.add(`codap-partner-config/${kId}/late${++count}.png`) })
      const failed = service.remove(resource())
      await expect(failed).rejects.toBeInstanceOf(ConfigFilesDeletedError)
      await expect(failed).rejects.toThrow("Files kept appearing in the config's folder")
      expect(client.deleteResource).not.toHaveBeenCalled()
    })

    it("keeps the resource when deleting a file fails", async () => {
      send.mockImplementation((command: unknown) => command instanceof ListObjectsV2Command
        ? Promise.resolve({ Contents: [{ Key: `codap-partner-config/${kId}/config.json` }] })
        : Promise.reject(new Error("Access Denied")))
      const failed = service.remove(resource())
      await expect(failed).rejects.toThrow("Access Denied")
      await expect(failed).rejects.not.toBeInstanceOf(ConfigFilesDeletedError)
      expect(client.deleteResource).not.toHaveBeenCalled()
    })

    it("names the files it deleted when deleting a later one fails", async () => {
      send.mockImplementation((command: unknown) => {
        if (command instanceof ListObjectsV2Command) {
          return Promise.resolve({ Contents: [{ Key: `codap-partner-config/${kId}/a.png` },
            { Key: `codap-partner-config/${kId}/b.png` }] })
        }
        const key = (command as DeleteObjectCommand).input.Key
        return key?.endsWith("b.png") ? Promise.reject(new Error("Access Denied")) : Promise.resolve({})
      })
      const failed = service.remove(resource())
      await expect(failed).rejects.toBeInstanceOf(ConfigFilesDeletedError)
      await expect(failed).rejects.toMatchObject({ files: ["config.json", "a.png"] })
      expect(client.deleteResource).not.toHaveBeenCalled()
    })

    it("says the files are gone when deleting the resource fails after deleting them", async () => {
      fakeFolder(["config.json"])
      client.deleteResource.mockRejectedValueOnce(new Error("Service Unavailable."))
      const failed = service.remove(resource())
      await expect(failed).rejects.toBeInstanceOf(ConfigFilesDeletedError)
      await expect(failed).rejects.toThrow("Service Unavailable")
    })
  })
})

describe("logo types", () => {
  it("makes names CODAP's image rule accepts for every accepted extension", () => {
    expect(kLogoAccept.split(",")).toHaveLength(5)
    kLogoAccept.split(",").forEach(suffix => {
      expect(isValidPartnerImageFile(`0f8fad5b-d9cb-469f-a165-70867728950e${suffix}`)).toBe(true)
    })
  })

  it.each([
    ["png", "image/png"], ["jpg", "image/jpeg"], ["jpeg", "image/jpeg"], ["gif", "image/gif"], ["webp", "image/webp"]
  ])("stores a .%s logo as %s", (extension, type) => {
    expect(getLogoContentType(`logo.${extension}`)).toBe(type)
    expect(getLogoContentType(`LOGO.${extension.toUpperCase()}`)).toBe(type)
  })

  it("reads as a sentence", () => {
    expect(kLogoTypeMessage).toBe("A logo must be a .png, .jpg, .jpeg, .gif or .webp file.")
  })
})

describe("errorText", () => {
  it("gives an Error's message without its closing period", () => {
    expect(errorText(new Error("The portal answered 500."))).toBe("The portal answered 500")
  })

  it("gives anything else as a string", () => {
    expect(errorText("Access Denied")).toBe("Access Denied")
    expect(errorText(42)).toBe("42")
  })
})
