import {
  getLegacyUrl
} from "@concord-consortium/cloud-file-manager/dist/cjs/utils/s3-share-provider-token-service-helper"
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

  it("reads a wrapped link's document address with its spaces and query intact", () => {
    const fileUrl = "https://cfm-shared.concord.org/a%20b/file.json?token=one&other=two"
    expect(readShareLink(wrappedLink(fileUrl)))
      .toEqual({ url: "https://cfm-shared.concord.org/a b/file.json?token=one&other=two" })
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

  it("gives the same legacy address as the cloud-file-manager", () => {
    expect(readShareLink(shareLink("12345"))).toEqual({ url: getLegacyUrl("12345") })
  })

  it.each([
    ["no document", `${kCodap}#shared=`],
    ["a document name", shareLink("Plate Tectonics")],
    ["an http address", shareLink("http://cfm-shared.concord.org/x/file.json")],
    ["another share link", shareLink(shareLink(kFileUrl))],
    ["a broken % code", `${kCodap}#shared=%E0%A4%A`],
    ["an embedded share link with no document", `<iframe src="${kCodap}#shared="></iframe>`]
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
    "https://example.org/viewer?documentId=17",
    "https://example.org/doc.json#shared=x",
    "https://example.org/full-screen/?wrappedInteractive=https%3A%2F%2Fcodap.concord.org%2Fapp%2F%3FdocumentId%3D1",
    "https://notconcord.org/app/#shared=12",
    `<iframe width="560" height="315" src="https://www.youtube.com/embed/abc123"></iframe>`,
    `<iframe src="https://codap.concord.org/app/"></iframe>`,
    "not a link",
    ""
  ])("passes over %p", value => {
    expect(readShareLink(value)).toBeUndefined()
  })
})

describe("documentLinkFromInput", () => {
  it.each([
    ["pasted into an empty link", ""],
    ["pasted over another link", kFileUrl],
    ["pasted after the start of one", "https://"],
    ["pasted over a longer link", `https://cfm-shared.concord.org/${"x".repeat(100)}/file.json`]
  ])("replaces a share link %s with its file address", (_, previous) => {
    expect(documentLinkFromInput(shareLink(kFileUrl), previous)).toBe(kFileUrl)
  })

  it("leaves a share link being typed as typed, even when part of it names another document", () => {
    const typed = shareLink(kFileUrl)
    for (let length = 1; length <= typed.length; length++) {
      expect(documentLinkFromInput(typed.slice(0, length), typed.slice(0, length - 1))).toBe(typed.slice(0, length))
    }
    expect(readShareLink(`${kCodap}#shared=https%3A%2F%2Fc`)).toEqual({ url: "https://c" })
  })

  it("leaves a share link as edited when a character is deleted or typed over a selection", () => {
    const edited = `${kCodap}#shared=https%3A%2F%2Fc`
    expect(documentLinkFromInput(edited, `${edited}x`)).toBe(edited)
    expect(documentLinkFromInput(edited, `${kCodap}#shared=https%3A%2F%2Fxyz`)).toBe(edited)
  })

  it("replaces a pasted, dropped or autofilled share link one character from the link it replaces", () => {
    for (const inputType of ["insertFromPaste", "insertFromDrop", "insertReplacementText"]) {
      expect(documentLinkFromInput(shareLink("1235"), shareLink("1234"), inputType))
        .toBe("https://models-resources.concord.org/legacy-document-store/1235")
    }
  })

  it("leaves a share link as typed or deleted when the input event says so, however much changed", () => {
    expect(documentLinkFromInput(shareLink(kFileUrl), "", "insertText")).toBe(shareLink(kFileUrl))
    expect(documentLinkFromInput(shareLink(kFileUrl), `${shareLink(kFileUrl)}xyz`, "deleteWordBackward"))
      .toBe(shareLink(kFileUrl))
  })

  it.each([kFileUrl, "https://codap.concord.org/app/#shared=", `${kCodap}#shared=https%3A%2F%2F`])(
    "leaves %p, which names no other document, as pasted", value => {
      expect(documentLinkFromInput(value, "")).toBe(value)
    })
})

describe("shareLinkReason", () => {
  it("names the file address to use in place of a share link", () => {
    expect(shareLinkReason(shareLink(kFileUrl))).toBe("This is a CODAP share link, which opens CODAP, not a " +
      `document. Use the document's file address: ${kFileUrl}`)
  })

  it("is undefined for a file address", () => {
    expect(shareLinkReason(kFileUrl)).toBeUndefined()
  })
})
