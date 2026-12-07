import { documentLinkFromInput, readShareLink, shareLinkReason } from "./share-links"

const kFileUrl = "https://cfm-shared.concord.org/Abc-123_x/file.json"
const kCodap = "https://codap.concord.org/app/?v=3"
// the links CODAP's Share dialog builds, as the cloud-file-manager writes them
const shareLink = (ref: string) => `${kCodap}#shared=${encodeURIComponent(ref)}`
const embed = (ref: string) => `<iframe width="398px" height="313px" frameborder="no" scrolling="no" ` +
  `allowfullscreen="true" src="${shareLink(ref)}"></iframe>`
const laraLink = (ref: string) => "https://cloud-file-manager.concord.org/autolaunch/autolaunch.html?documentId=" +
  `${encodeURIComponent(ref)}&server=${encodeURIComponent("https://codap.concord.org/app/?")}&scaling`
const interactiveApiLink = (ref: string) => `https://codap.concord.org/app/?interactiveApi&documentId=${
  encodeURIComponent(ref)}`
const wrappedLink = (ref: string) => "https://models-resources.concord.org/question-interactives/full-screen/" +
  `?wrappedInteractive=${encodeURIComponent(interactiveApiLink(ref))}`

describe("readShareLink", () => {
  it.each([
    ["a share link", shareLink(kFileUrl)],
    ["a share link with other hash parameters", `${kCodap}#app=is&shared=${encodeURIComponent(kFileUrl)}`],
    ["a share link with spaces around it", ` ${shareLink(kFileUrl)} `],
    ["the Embed tab's iframe", embed(kFileUrl)],
    ["the LARA link", laraLink(kFileUrl)],
    ["the Interactive API link", interactiveApiLink(kFileUrl)],
    ["the Interactive API link wrapped for full-screen scaling", wrappedLink(kFileUrl)]
  ])("gives the file address of %s", (_, link) => {
    expect(readShareLink(link)).toEqual({ url: kFileUrl })
  })

  it("decodes again while an encoded space or percent sign remains, as the cloud-file-manager does", () => {
    expect(readShareLink(shareLink("https://cfm-shared.concord.org/a%20b/file.json")))
      .toEqual({ url: "https://cfm-shared.concord.org/a b/file.json" })
  })

  it("keeps an undecoded + in the address, as the cloud-file-manager does", () => {
    expect(readShareLink(`${kCodap}#shared=https://cfm-shared.concord.org/a+b/file.json`))
      .toEqual({ url: "https://cfm-shared.concord.org/a+b/file.json" })
  })

  it.each([
    ["a share link", shareLink("12345")],
    ["the LARA link", laraLink("12345")]
  ])("gives the legacy document store's address for a numeric id in %s", (_, link) => {
    expect(readShareLink(link))
      .toEqual({ url: "https://models-resources.concord.org/legacy-document-store/12345" })
  })

  it.each([
    ["no document", `${kCodap}#shared=`],
    ["a document name", shareLink("Plate Tectonics")],
    ["an http address", shareLink("http://cfm-shared.concord.org/x/file.json")],
    ["another share link", shareLink(shareLink(kFileUrl))],
    ["a broken % code", `${kCodap}#shared=%E0%A4%A`],
    ["an iframe with no share link", `<iframe src="https://example.org/"></iframe>`]
  ])("explains a link from the Share dialog that names %s", (_, link) => {
    expect(readShareLink(link)?.reason).toMatch(/^This share link doesn't name a document/)
  })

  it.each([
    kFileUrl,
    "https://codap-resources.concord.org/example-documents/documents/mammals.codap",
    "https://codap.concord.org/app/",
    "https://example.org/doc.json#section=2",
    "https://codap.concord.org/app/#shar",
    "https://cfm-shared.concord.org/",
    "not a link",
    ""
  ])("passes over %p", value => {
    expect(readShareLink(value)).toBeUndefined()
  })
})

describe("documentLinkFromInput", () => {
  it("replaces a share link with its file address", () => {
    expect(documentLinkFromInput(shareLink(kFileUrl))).toBe(kFileUrl)
  })

  it.each([kFileUrl, "https://codap.concord.org/app/#shared=", `${kCodap}#shared=https%3A%2F%2F`, "https://cf"])(
    "leaves %p as typed", value => {
      expect(documentLinkFromInput(value)).toBe(value)
    })
})

describe("shareLinkReason", () => {
  it("names the file address to use in place of a share link", () => {
    expect(shareLinkReason(shareLink(kFileUrl))).toBe("This is a CODAP share link, which opens CODAP, not a " +
      `document. Use the document's file address: ${kFileUrl}`)
  })

  it("is undefined for a document's address", () => {
    expect(shareLinkReason(kFileUrl)).toBeUndefined()
  })
})
