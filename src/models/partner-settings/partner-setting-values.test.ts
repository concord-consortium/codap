import getHashParam from "@concord-consortium/cloud-file-manager/dist/cjs/utils/get-hash-param"
import {
  isKeptPartnerDocumentItem, isPartnerLinkableName, isPartnerText, isValidPartnerImageFile, isValidPartnerUrl,
  kMaxPartnerFolderDepth, validatePartnerSetting, validatePartnerSettings
} from "./partner-setting-values"

const kDocUrl = "https://example.org/mammals.json"

function folderChain(depth: number): unknown[] {
  let items: unknown[] = [{ name: "leaf", url: kDocUrl }]
  for (let level = depth; level >= 1; level--) {
    items = [{ name: `level ${level}`, type: "folder", children: items }]
  }
  return items
}

function chainDepth(items: unknown): number {
  let depth = 0
  let current = items as any[] | undefined
  while (current?.[0]?.type === "folder") {
    depth++
    current = current[0].children
  }
  return depth
}

describe("isValidPartnerUrl", () => {
  it.each([
    "https://example.org/a.json",
    "HTTPS://example.org/a.json",
    // `=?` followed by something other than `&` or the end isn't a jsonp callback
    "https://example.org/a?b=?c"
  ])("accepts %s", url => {
    expect(isValidPartnerUrl(url)).toBe(true)
  })

  it.each([
    "http://example.org/a.json",
    "/a.json",
    "a.json",
    "//example.org/a.json",
    "javascript:alert(1)",
    // these parse as absolute on their own, but a page resolves them against its own host
    "https:example.org/a.json",
    "https:/example.org/a.json",
    // the parser strips the leading space, but the raw string doesn't start with `https://`
    " https://example.org/a.json",
    // credentials make the link read as one host while it goes to another
    "https://concord.org@example.com/terms",
    "https://user:secret@example.org/a.json",
    // these start with `https://` but don't parse
    "https://",
    "https://exa mple.org/a.json",
    // jQuery turns these into a <script> load
    "https://example.org/a.json?callback=?",
    "https://example.org/a.json?callback=?&x=1",
    "https://example.org/a.json#=?",
    "https://example.org/a.json??",
    ""
  ])("rejects %s", url => {
    expect(isValidPartnerUrl(url)).toBe(false)
  })

  it("rejects a value that isn't a string", () => {
    expect(isValidPartnerUrl(42)).toBe(false)
    expect(isValidPartnerUrl({ href: kDocUrl })).toBe(false)
  })
})

describe("isValidPartnerImageFile", () => {
  it.each(["logo-1.png", "Logo.JPG", "logo_2.jpeg", "a.gif", "b.webp"])("accepts %s", file => {
    expect(isValidPartnerImageFile(file)).toBe(true)
  })

  it.each([".", "..", "a/b.png", "../logo.png", ".png", "logo", "logo.svg", "logo.png.svg", "-logo.png", "logo.png\n"])(
    "rejects %j", file => {
      expect(isValidPartnerImageFile(file)).toBe(false)
    })
})

describe("isPartnerLinkableName", () => {
  const kLinkable = ["Mammals", "100%", "Fish & Chips", "x=y", "50%zz", "Ünïcødé"]
  const kNotLinkable = ["Unit 1: Mammals", "a:b", "50%25", "a%20%", "50%41", "a%u0041", "lone \ud800"]

  it.each(kLinkable)("accepts %j", name => {
    expect(isPartnerLinkableName(name)).toBe(true)
  })

  it.each(kNotLinkable)("rejects %j", name => {
    expect(isPartnerLinkableName(name)).toBe(false)
  })

  it("rejects a long nested percent sequence without decoding it level by level", () => {
    const start = performance.now()
    expect(isPartnerLinkableName(`%${"25".repeat(50000)}`)).toBe(false)
    expect(performance.now() - start).toBeLessThan(500)
  })

  // the cloud-file-manager's own hash reader, followed by the split and unescape its client and provider apply
  it.each([...kLinkable, ...kNotLinkable])("agrees with the cloud-file-manager reading a link to %j", name => {
    let opened: string | undefined
    try {
      window.location.hash = `#file=partner:${encodeURIComponent(name)}`
      const [, params] = (getHashParam("file") ?? "").split(":")
      opened = unescape(params)
    }
    catch {
      opened = undefined
    }
    finally {
      window.location.hash = ""
    }
    expect(opened === name).toBe(isPartnerLinkableName(name))
  })
})

describe("validatePartnerSettings", () => {
  it("keeps valid values of every type", () => {
    const settings = {
      hideShare: true,
      hidePlugins: false,
      partnerName: "Example Publisher",
      partnerTermsUrl: "https://example.org/terms",
      partnerLogo: { file: "logo-1.png", alt: "Example Publisher" },
      partnerDocuments: [{ name: "Mammals", url: kDocUrl, description: "Mammal data" }]
    }
    expect(validatePartnerSettings(settings)).toEqual(settings)
  })

  it("drops an invalid value on its own and keeps the rest", () => {
    expect(validatePartnerSettings({ hideShare: "on", partnerName: "Example Publisher" }))
      .toStrictEqual({ partnerName: "Example Publisher" })
  })

  it("ignores names that aren't partner settings, feature flag names included", () => {
    expect(validatePartnerSettings({ noSuchSetting: true, residualPlot: true, hideShare: true }))
      .toEqual({ hideShare: true })
  })

  it("ignores inherited object property names", () => {
    expect(validatePartnerSettings(JSON.parse('{ "__proto__": true, "constructor": "x", "hideShare": true }')))
      .toEqual({ hideShare: true })
  })

  it("returns no values for a payload that isn't an object", () => {
    expect(validatePartnerSettings(null)).toEqual({})
    expect(validatePartnerSettings([{ hideShare: true }])).toEqual({})
    expect(validatePartnerSettings("hideShare")).toEqual({})
  })

  it("accepts only JSON booleans for boolean settings", () => {
    expect(validatePartnerSettings({ hideShare: "on", hidePlugins: "true", hideLocalFile: 1 })).toEqual({})
  })

  it("treats empty and whitespace-only text as not set", () => {
    expect(validatePartnerSettings({ partnerStorageDemoLabel: "", partnerDocumentsLabel: "  ", partnerName: 7 }))
      .toEqual({})
  })

  it.each(["constructor", "toString", "valueOf", "hasOwnProperty", "__proto__", "__defineGetter__"])(
    "drops text equal to the built-in object property %j", text => {
      expect(validatePartnerSettings(
        { partnerName: text, partnerDocumentsLabel: text, partnerStorageDemoLabel: text,
          partnerLogo: { file: "logo-1.png", alt: text }, partnerDocuments: [{ name: text, url: kDocUrl }] }
      )).toEqual({})
    })

  it("keeps text that only contains a built-in object property's name", () => {
    expect(validatePartnerSettings({ partnerDocumentsLabel: "Constructor", partnerStorageDemoLabel: "toString()" }))
      .toEqual({ partnerDocumentsLabel: "Constructor", partnerStorageDemoLabel: "toString()" })
  })

  it("drops text containing < or >", () => {
    expect(validatePartnerSettings({ partnerName: "<img src=x onerror=alert(1)>", partnerDocumentsLabel: "a > b" }))
      .toEqual({})
  })

  it("keeps other markup characters in text", () => {
    expect(validatePartnerSettings({ partnerName: "Smith & Jones \"Data\" 'Co'" }))
      .toEqual({ partnerName: "Smith & Jones \"Data\" 'Co'" })
  })

  it("keeps text exactly as written", () => {
    expect(validatePartnerSettings({ partnerStorageDemoLabel: " Classroom " }))
      .toEqual({ partnerStorageDemoLabel: " Classroom " })
  })

  it("drops a terms link that fails the link checks", () => {
    expect(validatePartnerSettings({ partnerTermsUrl: "https://example.org/terms#=?" })).toEqual({})
  })

  describe("partnerLogo", () => {
    it("keeps only the file and alt text", () => {
      expect(validatePartnerSettings({ partnerLogo: { file: "logo-1.png", alt: "Logo", width: 9 } }))
        .toEqual({ partnerLogo: { file: "logo-1.png", alt: "Logo" } })
    })

    it.each([
      { file: "logo-1.png", alt: "" },
      { file: "logo-1.png", alt: "  " },
      { file: "logo-1.png", alt: "<b>Logo</b>" },
      { file: "logo-1.png" },
      { file: "logo.svg", alt: "Logo" },
      { file: "../logo.png", alt: "Logo" },
      "logo-1.png"
    ])("drops %j", partnerLogo => {
      expect(validatePartnerSettings({ partnerLogo })).toEqual({})
    })
  })

  describe("partnerDocuments", () => {
    it("rebuilds documents and folders from their allowed keys", () => {
      const partnerDocuments = [
        { name: "Mammals", url: kDocUrl, description: "Mammal data", content: { evil: true }, location: "x" },
        { name: "Unit 1", type: "folder", url: "https://example.org/list.json", children: [
          { name: "Roller Coasters", url: kDocUrl, type: "file", mimeType: "text/html" }
        ] }
      ]
      expect(validatePartnerSettings({ partnerDocuments })).toEqual({ partnerDocuments: [
        { name: "Mammals", url: kDocUrl, description: "Mammal data" },
        { name: "Unit 1", type: "folder", children: [{ name: "Roller Coasters", url: kDocUrl }] }
      ] })
    })

    it.each([3, "<script>"])("drops the description %j and keeps its document", description => {
      expect(validatePartnerSettings({ partnerDocuments: [{ name: "Mammals", url: kDocUrl, description }] }))
        .toEqual({ partnerDocuments: [{ name: "Mammals", url: kDocUrl }] })
    })

    it("drops items that fail their checks and keeps the rest", () => {
      const partnerDocuments = [
        { name: "Good", url: kDocUrl },
        { name: "Callback", url: "https://example.org/a.json?cb=?" },
        { name: "Insecure", url: "http://example.org/a.json" },
        // cloud-file-manager would load this by `location`, unchecked
        { name: "Location only", location: kDocUrl },
        // cloud-file-manager loops forever on a file with neither url nor content
        { name: "Content only", content: { type: "CODAP" } },
        { name: "", url: kDocUrl },
        { name: "  ", url: kDocUrl },
        // cloud-file-manager shows a name that fails to load in an alert rendered as HTML
        { name: "<img src=x onerror=alert(1)>", url: "https://nonexistent.invalid/x.json" },
        { name: "<b>Unit</b>", type: "folder", children: [] },
        { url: kDocUrl },
        // cloud-file-manager would fetch the folder's list from its url, unchecked
        { name: "Linked folder", type: "folder", url: "https://example.org/list.json" },
        { name: "Object children", type: "folder", children: { a: "b" } },
        null,
        "Mammals",
        [kDocUrl]
      ]
      expect(validatePartnerSettings({ partnerDocuments }))
        .toEqual({ partnerDocuments: [{ name: "Good", url: kDocUrl }] })
    })

    it("drops documents a partner link can't open by name", () => {
      const partnerDocuments = [
        { name: "Unit 1: Mammals", url: kDocUrl },
        { name: "50%25", url: kDocUrl },
        { name: "a%20%", url: kDocUrl },
        { name: "100%", url: kDocUrl },
        { name: "Fish & Chips", url: kDocUrl },
        { name: "x=y", url: kDocUrl },
        // only documents open from links, so a folder's name may hold a colon
        { name: "Unit 2: Fish", type: "folder", children: [{ name: "Trout", url: kDocUrl }] }
      ]
      expect(validatePartnerSettings({ partnerDocuments })).toEqual({ partnerDocuments: [
        { name: "100%", url: kDocUrl },
        { name: "Fish & Chips", url: kDocUrl },
        { name: "x=y", url: kDocUrl },
        { name: "Unit 2: Fish", type: "folder", children: [{ name: "Trout", url: kDocUrl }] }
      ] })
    })

    it("keeps the first document with a name, in the order a link searches, and drops later ones", () => {
      const otherUrl = "https://example.org/other.json"
      const partnerDocuments = [
        { name: "Unit 1", type: "folder", children: [{ name: "Mammals", url: kDocUrl }] },
        { name: "Mammals", url: otherUrl, description: "the second Mammals" },
        // a folder may share a document's name, since links only open documents
        { name: "Mammals", type: "folder", children: [] },
        // a document that fails its other checks doesn't claim its name
        { name: "Fish", url: "http://example.org/fish.json" },
        { name: "Fish", url: otherUrl }
      ]
      expect(validatePartnerSettings({ partnerDocuments })).toEqual({ partnerDocuments: [
        { name: "Unit 1", type: "folder", children: [{ name: "Mammals", url: kDocUrl }] },
        { name: "Mammals", type: "folder", children: [] },
        { name: "Fish", url: otherUrl }
      ] })
    })

    it("keeps a folder whose children were all dropped", () => {
      const partnerDocuments = [{ name: "Unit 1", type: "folder", children: [{ name: "Bad", url: "http://x.org/a" }] }]
      expect(validatePartnerSettings({ partnerDocuments }))
        .toEqual({ partnerDocuments: [{ name: "Unit 1", type: "folder", children: [] }] })
    })

    // cloud-file-manager reads a list that isn't an array as its older format, with inline content
    it("drops a list that isn't an array", () => {
      expect(validatePartnerSettings({ partnerDocuments: { "Mammals": "{}" } })).toEqual({})
    })

    it("treats a list left with no items as not set", () => {
      expect(validatePartnerSettings({ partnerDocuments: [] })).toEqual({})
      expect(validatePartnerSettings({ partnerDocuments: [{ name: "Bad", url: "http://x.org/a" }] })).toEqual({})
    })

    it(`keeps folders ${kMaxPartnerFolderDepth} levels deep and drops deeper ones`, () => {
      const kept = validatePartnerSettings({ partnerDocuments: folderChain(kMaxPartnerFolderDepth) })
      expect(chainDepth(kept.partnerDocuments)).toBe(kMaxPartnerFolderDepth)

      const trimmed = validatePartnerSettings({ partnerDocuments: folderChain(kMaxPartnerFolderDepth + 1) })
      expect(chainDepth(trimmed.partnerDocuments)).toBe(kMaxPartnerFolderDepth)
    })

    it("doesn't throw on extremely deep folders", () => {
      expect(chainDepth(validatePartnerSettings({ partnerDocuments: folderChain(20000) }).partnerDocuments))
        .toBe(kMaxPartnerFolderDepth)
    })
  })
})

describe("isPartnerText", () => {
  it("accepts text without markup characters, empty text included", () => {
    expect(isPartnerText("Concord Consortium")).toBe(true)
    expect(isPartnerText("")).toBe(true)
  })

  it.each(["a < b", "a > b", "<b>bold</b>"])("rejects %s", text => {
    expect(isPartnerText(text)).toBe(false)
  })

  it("rejects a value that isn't a string", () => {
    expect(isPartnerText(3)).toBe(false)
  })
})

describe("validatePartnerSetting", () => {
  it.each([
    ["hidePlugins", true],
    ["partnerName", "Concord"],
    ["partnerTermsUrl", "https://example.org/terms"],
    ["partnerLogo", { file: "logo.png", alt: "Concord" }],
    ["partnerDocuments", [{ name: "Mammals", url: kDocUrl }]]
  ] as const)("returns a valid %s value", (name, value) => {
    expect(validatePartnerSetting(name, value)).toEqual(value)
  })

  it.each([
    ["hidePlugins", "true"],
    ["partnerName", "<b>Concord</b>"],
    ["partnerTermsUrl", "http://example.org/terms"],
    ["partnerLogo", { file: "logo.svg", alt: "Concord" }],
    ["partnerDocuments", [{ name: "Mammals", url: "javascript:alert(1)" }]]
  ] as const)("returns undefined for an invalid %s value", (name, value) => {
    expect(validatePartnerSetting(name, value)).toBeUndefined()
  })
})

describe("isKeptPartnerDocumentItem", () => {
  it("keeps a valid document", () => {
    expect(isKeptPartnerDocumentItem({ name: "Mammals", url: kDocUrl }, 1)).toBe(true)
  })

  it("keeps a folder whose children are all invalid", () => {
    const folder = { name: "Unit 1", type: "folder", children: [{ name: "Bad", url: "http://x.org/a" }] }
    expect(isKeptPartnerDocumentItem(folder, 1)).toBe(true)
  })

  it("drops a document with a bad link", () => {
    expect(isKeptPartnerDocumentItem({ name: "Mammals", url: "http://example.org/a.json" }, 1)).toBe(false)
  })

  it("drops an item without a name", () => {
    expect(isKeptPartnerDocumentItem({ name: "  ", url: kDocUrl }, 1)).toBe(false)
    expect(isKeptPartnerDocumentItem({ url: kDocUrl }, 1)).toBe(false)
  })

  it(`keeps a folder at depth ${kMaxPartnerFolderDepth} and drops one deeper`, () => {
    const folder = { name: "Deep", type: "folder", children: [] }
    expect(isKeptPartnerDocumentItem(folder, kMaxPartnerFolderDepth)).toBe(true)
    expect(isKeptPartnerDocumentItem(folder, kMaxPartnerFolderDepth + 1)).toBe(false)
  })
})
