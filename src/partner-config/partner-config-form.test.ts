import { kMaxPartnerFolderDepth, validatePartnerSettings } from "../models/partner-settings/partner-setting-values"
import {
  canSave, draftFromConfig, getConfigRules, getDocumentFlagInput, getDocumentFlags, getImageFiles, getNameFlags,
  getSettingFlag, IConfigDraft, settingsFromDraft, stableStringify
} from "./partner-config-form"

const kMarkup = "<img src=x onerror=alert(1)>Partner"
const kDocUrl = "https://example.org/mammals.json"
const kLogo = { file: "logo.png", alt: "Partner logo" }

function draft(values: IConfigDraft["values"], unknown: Record<string, unknown> = {}): IConfigDraft {
  return { name: "Partner", description: "A partner", values, unknown }
}

function folderChain(depth: number): unknown[] {
  let items: unknown[] = [{ name: "leaf", url: kDocUrl }]
  for (let level = depth; level >= 1; level--) {
    items = [{ name: `level ${level}`, type: "folder", children: items }]
  }
  return items
}

describe("draftFromConfig", () => {
  it("splits known settings from ones this build doesn't know", () => {
    expect(draftFromConfig("Partner", "A partner", { hidePlugins: true, futureSetting: { a: 1 } })).toEqual({
      name: "Partner", description: "A partner", values: { hidePlugins: true }, unknown: { futureSetting: { a: 1 } }
    })
  })

  it("keeps an unknown setting named __proto__ through a save", () => {
    const loaded = JSON.parse('{ "__proto__": { "a": 1 }, "hidePlugins": true }')
    expect(stableStringify(settingsFromDraft(draftFromConfig("Partner", "A partner", loaded))))
      .toBe('{"__proto__":{"a":1},"hidePlugins":true}')
  })
})

describe("stableStringify", () => {
  it("writes the same text whatever order an object's keys are in, at any depth", () => {
    expect(stableStringify({ b: 1, a: { d: [{ y: 1, x: 2 }], c: 3 } }))
      .toBe(stableStringify({ a: { c: 3, d: [{ x: 2, y: 1 }] }, b: 1 }))
    expect(stableStringify({ a: 1 })).not.toBe(stableStringify({ a: 2 }))
  })
})

describe("settingsFromDraft", () => {
  it("leaves out unset values and keeps set ones and unknown settings", () => {
    const documents = [{ name: "Unit 1", type: "folder", children: [{ name: "Mammals", url: kDocUrl }] }]
    const settings = settingsFromDraft(draft({
      hideGoogleDrive: false,
      hideLocalFile: undefined,
      hidePlugins: true,
      hideShare: false,
      partnerDocuments: documents,
      partnerDocumentsLabel: "  ",
      partnerLogo: kLogo,
      partnerName: "Partner",
      partnerStorageDemoLabel: "",
      partnerTermsUrl: "https://example.org/terms"
    }, { futureSetting: 1 }))
    expect(settings).toStrictEqual({
      futureSetting: 1,
      hidePlugins: true,
      partnerDocuments: documents,
      partnerLogo: kLogo,
      partnerName: "Partner",
      partnerTermsUrl: "https://example.org/terms"
    })
  })

  it("leaves out an empty document list", () => {
    expect(settingsFromDraft(draft({ partnerDocuments: [] }))).toStrictEqual({})
  })
})

describe("getSettingFlag", () => {
  it("flags nothing for a valid or unset value", () => {
    expect(getSettingFlag("partnerName", "Partner")).toBeUndefined()
    expect(getSettingFlag("partnerName", "")).toBeUndefined()
    expect(getSettingFlag("partnerLogo", undefined)).toBeUndefined()
  })

  it.each([
    ["partnerName", kMarkup, "CODAP drops text containing < or >."],
    ["partnerName", 3, "Not text; CODAP drops it."],
    ["partnerTermsUrl", "http://example.org/terms", "Links must be absolute and start with https://."],
    ["partnerTermsUrl", "javascript:alert(1)", "Links must be absolute and start with https://."],
    ["partnerTermsUrl", "https://concord.org@example.com/", "Links can't hold a user name or password."],
    ["partnerTermsUrl", "https://x.org/a.json#=?", "CODAP refuses script-style callback links (=? or ??)."],
    ["partnerTermsUrl", "https://", "This isn't a valid link."],
    ["partnerTermsUrl", 3, "Not a link; CODAP drops it."],
    ["partnerLogo", "logo.png", "Not a logo; CODAP drops it."],
    ["partnerLogo", { file: "logo.svg", alt: "Partner" }, "CODAP drops this logo's file name."],
    ["partnerLogo", { file: "logo.png", alt: " " }, "The logo needs alt text."],
    ["partnerLogo", { file: "logo.png", alt: kMarkup }, "CODAP drops text containing < or >."],
    ["partnerName", "constructor", "CODAP can't use this word as a label."],
    ["partnerStorageDemoLabel", "__proto__", "CODAP can't use this word as a label."],
    ["partnerLogo", { file: "logo.png", alt: "toString" }, "CODAP can't use this word as a label."],
    ["partnerDocuments", { Mammals: "{}" }, "Not a document list; CODAP drops it."],
    ["hidePlugins", "yes", "Not on or off; CODAP drops it."]
  ] as const)("flags %s = %p", (name, value, flag) => {
    expect(getSettingFlag(name, value)).toBe(flag)
  })
})

describe("getDocumentFlags", () => {
  it("keys each flag by its dotted path", () => {
    const flags = getDocumentFlags([
      { name: kMarkup, url: kDocUrl },
      { name: "Bad link", url: "http://example.org/a.json" },
      "not an item",
      { name: "Mammals", url: kDocUrl, description: kMarkup },
      { name: "", url: kDocUrl },
      { name: "No link", url: "" },
      { name: "Unit", type: "folder", children: "x" },
      { name: "Numbered", url: kDocUrl, description: 3 }
    ])
    expect(Object.fromEntries(flags)).toEqual({
      "0": "CODAP drops text containing < or >.",
      "1": "Links must be absolute and start with https://.",
      "2": "Not a document or folder; CODAP drops it.",
      "3.description": "CODAP drops text containing < or >.",
      "4": "A name is required.",
      "5": "A link is required.",
      "6": "CODAP drops this folder.",
      "7.description": "Not text; CODAP drops it."
    })
  })

  it.each([
    ["a colon", "Lesson 1: Intro"],
    ["an encoded space", "Rates in %20"],
    ["an encoded percent sign", "50%25 sample"],
    ["a %u code", "Caf%u00e9"]
  ])("says a lesson link can't open a document whose name has %s", (_case, name) => {
    expect(Object.fromEntries(getDocumentFlags([{ name, url: kDocUrl }, { name: "100% sample", url: kDocUrl }])))
      .toEqual({ "0": "A lesson link can't open a document with this name: leave out \":\" and % codes such as %20." })
  })

  it("flags each later document with an earlier document's name, looking inside folders in order", () => {
    const flags = getDocumentFlags([
      { name: "Unit", type: "folder", children: [{ name: "Mammals", url: kDocUrl }] },
      { name: "Mammals", url: kDocUrl },
      { name: "Unit", type: "folder", children: [{ name: "Mammals", url: kDocUrl }, { name: "Birds", url: kDocUrl }] },
      { name: "Birds", url: kDocUrl }
    ])
    const duplicate = "CODAP keeps only the first document with this name."
    expect(Object.fromEntries(flags)).toEqual({ "1": duplicate, "2.0": duplicate, "3": duplicate })
    expect(canSave(draft({ partnerDocuments: [{ name: "A", url: kDocUrl }, { name: "A", url: kDocUrl }] })))
      .toBe(false)
  })

  it("flags a share link CODAP would keep, at its link, and still counts its name", () => {
    const fileUrl = "https://cfm-shared.concord.org/abc/file.json"
    const share = `https://codap.concord.org/app/?v=3#shared=${encodeURIComponent(fileUrl)}`
    const item = { name: "Plate Tectonics", url: share }
    const flags = getDocumentFlags([item, { name: "Plate Tectonics", url: kDocUrl }])
    expect(Object.fromEntries(flags)).toEqual({
      "0": `This is a CODAP share link, which opens CODAP, not a document. Use the document's file address: ${fileUrl}`,
      "1": "CODAP keeps only the first document with this name."
    })
    expect(getDocumentFlagInput(item)).toBe("url")
    expect(canSave(draft({ partnerDocuments: [item] }))).toBe(false)
  })

  it("gives embed code for another page the ordinary message for a link that isn't one", () => {
    const embed = `<iframe width="560" height="315" src="https://www.youtube.com/embed/abc123"></iframe>`
    expect(Object.fromEntries(getDocumentFlags([{ name: "Video", url: embed }])))
      .toEqual({ "0": "Links must be absolute and start with https://." })
  })

  it("explains the Share dialog's embed code, which CODAP drops, as a share link", () => {
    const embed = `<iframe src="https://codap.concord.org/app/?v=3#shared=1234"></iframe>`
    expect(Object.fromEntries(getDocumentFlags([{ name: "Plate Tectonics", url: embed }]))).toEqual({
      "0": "This is a CODAP share link, which opens CODAP, not a document. Use the document's file address: " +
        "https://models-resources.concord.org/legacy-document-store/1234"
    })
  })

  it("doesn't count the names of documents in a folder CODAP drops", () => {
    const flags = getDocumentFlags([
      { name: kMarkup, type: "folder", children: [{ name: "Mammals", url: kDocUrl }] },
      { name: "Mammals", url: kDocUrl }
    ])
    expect(Object.fromEntries(flags)).toEqual({ "0": "CODAP drops text containing < or >." })
  })

  it("says CODAP can't use a built-in word as a document or folder name, but takes it as a description", () => {
    const flags = getDocumentFlags([
      { name: "constructor", url: kDocUrl },
      { name: "__proto__", type: "folder", children: [] },
      { name: "Mammals", url: kDocUrl, description: "constructor" }
    ])
    expect(Object.fromEntries(flags)).toEqual({
      "0": "CODAP can't use this word as a label.",
      "1": "CODAP can't use this word as a label."
    })
  })

  it("flags a valid folder's children on their own", () => {
    const flags = getDocumentFlags([{ name: "Unit 1", type: "folder", children: [
      { name: "Mammals", url: kDocUrl }, { name: "Bad", url: "http://example.org/a.json" }
    ] }])
    expect(Object.fromEntries(flags)).toEqual({ "0.1": "Links must be absolute and start with https://." })
  })

  it("doesn't look inside a document's stray children, and still checks its description", () => {
    const flags = getDocumentFlags([
      { name: "A", url: kDocUrl, children: [{ name: "Bad", url: "http://example.org/a.json" }], description: "<b>" }
    ])
    expect(Object.fromEntries(flags)).toEqual({ "0.description": "CODAP drops text containing < or >." })
    expect(canSave(draft({ partnerDocuments: [{ name: "A", url: kDocUrl, children: [{ name: "Bad", url: "x" }] }] })))
      .toBe(true)
  })

  it("ties each document flag to the input it is about", () => {
    expect(getDocumentFlagInput({ name: "Mammals", url: "http://example.org/a.json" })).toBe("url")
    expect(getDocumentFlagInput({ name: "Mammals" })).toBe("url")
    expect(getDocumentFlagInput({ name: "", url: "http://example.org/a.json" })).toBe("name")
    expect(getDocumentFlagInput({ name: "a:b", url: "https://example.org/a.json" })).toBe("name")
    expect(getDocumentFlagInput({ name: "Unit", type: "folder", url: "http://x" })).toBe("name")
    expect(getDocumentFlagInput("not an item")).toBeUndefined()
  })

  it("flags a folder deeper than CODAP keeps", () => {
    const deepest = Array.from({ length: kMaxPartnerFolderDepth + 1 }, () => "0").join(".")
    const flags = getDocumentFlags(folderChain(kMaxPartnerFolderDepth + 1))
    expect(Object.fromEntries(flags)).toEqual({
      [deepest]: `Folders can be at most ${kMaxPartnerFolderDepth} levels deep.`
    })
  })
})

describe("canSave", () => {
  it("refuses a flagged setting, a flagged document and a blank name or description", () => {
    expect(canSave(draft({ partnerName: kMarkup }))).toBe(false)
    expect(canSave(draft({ partnerDocuments: [{ name: "Bad", url: "http://example.org/a.json" }] }))).toBe(false)
    expect(canSave({ ...draft({}), name: "  " })).toBe(false)
    expect(canSave({ ...draft({}), description: "" })).toBe(false)
  })

  it("refuses a config that hides both storage options without a demo label", () => {
    expect(canSave(draft({ hideGoogleDrive: true, hideLocalFile: true }))).toBe(false)
    expect(canSave(draft({ hideGoogleDrive: true, hideLocalFile: true, partnerStorageDemoLabel: "Demo" }))).toBe(true)
  })

  it("passes only drafts that CODAP applies unchanged", () => {
    const passing = draft({
      hideGoogleDrive: true,
      hidePlugins: true,
      partnerDocuments: [{ name: "Unit 1", type: "folder", children: [
        { name: "Mammals", url: kDocUrl, description: "Big ones" }
      ] }],
      partnerDocumentsLabel: "Partner",
      partnerLogo: kLogo,
      partnerName: "Partner",
      partnerTermsUrl: "https://example.org/terms"
    })
    expect(canSave(passing)).toBe(true)
    const settings = settingsFromDraft(passing)
    expect(validatePartnerSettings(settings)).toStrictEqual(settings)
  })
})

describe("canSave with a second documents setting", () => {
  it("refuses flagged items in any documents setting", () => {
    jest.isolateModules(() => {
      jest.doMock("../models/partner-settings/partner-settings-registry", () =>
        require("../test/mock-partner-settings-registry").mockRegistryWith({
          partnerReadings: { description: "Partner readings", type: "documents", group: "documents" }
        }))
      const form = require("./partner-config-form") as typeof import("./partner-config-form")
      const bad = [{ name: "Bad", url: "http://example.org/a.json" }]
      expect(form.canSave(draft({ partnerReadings: bad } as IConfigDraft["values"]))).toBe(false)
      expect(form.canSave(draft({ partnerReadings: [{ name: "Good", url: kDocUrl }] } as IConfigDraft["values"])))
        .toBe(true)
    })
  })
})

describe("getConfigRules", () => {
  it("errs when both storage options are hidden without a demo label", () => {
    expect(getConfigRules({ hideGoogleDrive: true, hideLocalFile: true }).errors).toEqual([
      "Hiding both Google Drive and local files leaves the file dialogs with no tabs: " +
      "leave one of them on, or set a demo storage label for a demonstration link."
    ])
    expect(getConfigRules({ hideGoogleDrive: true, hideLocalFile: true, partnerStorageDemoLabel: "<b>" }).errors)
      .toHaveLength(1)
    expect(getConfigRules({ hideGoogleDrive: true }).errors).toEqual([])
    expect(getConfigRules({ hideLocalFile: true }).errors).toEqual([])
  })

  it("warns about a documents label without documents, and documents without a label", () => {
    expect(getConfigRules({ partnerDocumentsLabel: "Partner" }).warnings).toEqual([
      "A documents label without documents is ignored: CODAP keeps Example Documents unchanged."
    ])
    expect(getConfigRules({ partnerDocuments: [{ name: "Mammals", url: kDocUrl }] }).warnings).toEqual([
      "Documents without a label are shown under \"Partner Documents\"."
    ])
  })

  it("warns about nothing when both are set", () => {
    const documents = [{ name: "Mammals", url: kDocUrl }]
    expect(getConfigRules({ partnerDocumentsLabel: "Partner", partnerDocuments: documents }))
      .toEqual({ errors: [], warnings: [] })
  })
})

describe("getNameFlags", () => {
  it("requires a name and a description", () => {
    expect(getNameFlags({ ...draft({}), name: "", description: "   " })).toEqual({
      name: "A name is required.", description: "A description is required."
    })
    expect(getNameFlags(draft({}))).toEqual({ name: undefined, description: undefined })
  })
})

describe("getImageFiles", () => {
  it("names the logo's file", () => {
    const files = getImageFiles({ partnerLogo: kLogo, partnerName: { file: "logo2.png", alt: "x" } })
    expect([...files]).toEqual(["logo.png"])
  })

  it("leaves out a name CODAP's image rule refuses, and a value that isn't an image", () => {
    expect(getImageFiles({ partnerLogo: { file: "config.json", alt: "x" } }).size).toBe(0)
    expect(getImageFiles({ partnerLogo: "logo.png" }).size).toBe(0)
    expect(getImageFiles(undefined).size).toBe(0)
  })

  it("names the file of every image setting", () => {
    jest.isolateModules(() => {
      jest.doMock("../models/partner-settings/partner-settings-registry", () =>
        require("../test/mock-partner-settings-registry").mockRegistryWith({
          partnerBanner: { description: "Partner banner", type: "image", group: "branding" }
        }))
      const form = require("./partner-config-form") as typeof import("./partner-config-form")
      const files = form.getImageFiles({ partnerLogo: kLogo, partnerBanner: { file: "banner.webp", alt: "x" } })
      expect([...files].sort()).toEqual(["banner.webp", "logo.png"])
    })
  })
})
