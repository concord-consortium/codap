import { types } from "mobx-state-tree"
import {
  kAttrIdPrefix, kCaseIdPrefix, kCollectionIdPrefix, kDataSetIdPrefix, kGlobalIdPrefix,
  kItemIdPrefix, toV2Id, toV2ItemIdValue, toV3AttrId, toV3CaseId, toV3CollectionId, toV3DataSetId, toV3GlobalId,
  toV3Id, toV3ItemId, typeV3Id, v3Id, v3ItemIdCandidates
} from "./codap-utils"

const kPrefix = "PFIX"

describe("codap-utils", () => {
  it("toV3Id generates strings ids with a prefix and a numeric value and converts them appropriately", () => {
    for (let i = 0; i < 10; ++i) {
      const id = v3Id(kPrefix)
      expect(id.startsWith(kPrefix)).toBe(true)
      const idNum = toV2Id(id)
      expect(`${kPrefix}${idNum}`).toBe(id)
      expect(toV3Id(kPrefix, idNum)).toBe(id)
      expect(toV3Id(kPrefix, `${idNum}`)).toBe(id)
    }
  })

  it("provides prefix-specific conversion functions", () => {
    expect(toV3AttrId(1234)).toBe(`${kAttrIdPrefix}1234`)
    expect(toV3CaseId(1234)).toBe(`${kCaseIdPrefix}1234`)
    expect(toV3CollectionId(1234)).toBe(`${kCollectionIdPrefix}1234`)
    expect(toV3DataSetId(1234)).toBe(`${kDataSetIdPrefix}1234`)
    expect(toV3GlobalId(1234)).toBe(`${kGlobalIdPrefix}1234`)
  })

  it("converts item ids so that a plugin's own ids round-trip as given", () => {
    expect(toV3ItemId(12)).toBe(`${kItemIdPrefix}12`)
    expect(toV3ItemId("12")).toBe(`${kItemIdPrefix}12`)
    expect(toV2ItemIdValue(`${kItemIdPrefix}12`)).toBe(12)
    // a v2 document's ids are kept as they are
    expect(toV2ItemIdValue("id:MI6q06WKpTt1bAMq")).toBe("id:MI6q06WKpTt1bAMq")
    // a whole number too large to be exact stays text
    expect(toV2ItemIdValue("99999999999999999999")).toBe("99999999999999999999")
    expect(toV2ItemIdValue(toV3ItemId("99999999999999999999"))).toBe("99999999999999999999")
    // an id earlier versions of v3 stored with the prefix is reported without it
    expect(toV2ItemIdValue(`${kItemIdPrefix}007`)).toBe("007")
    expect(toV2ItemIdValue(`${kItemIdPrefix}-5`)).toBe("-5")
    expect(toV2ItemIdValue(kItemIdPrefix)).toBe(kItemIdPrefix)
    expect(v3ItemIdCandidates("007")).toEqual(["007", `${kItemIdPrefix}007`])
    expect(v3ItemIdCandidates(12)).toEqual([`${kItemIdPrefix}12`, "12"])
    expect(v3ItemIdCandidates("s9")).toEqual(["s9"])
    for (const id of ["s9", "007", "7.5", "-3", "1e3", "ITEMfoo", "id:MI6q06WKpTt1bAMq"]) {
      expect(toV3ItemId(id)).toBe(id)
      expect(toV2ItemIdValue(toV3ItemId(id))).toBe(id)
    }
  })

  it("toV3Id converts v2 ids to v3 ids appropriately", () => {
    expect(toV3Id(kPrefix, 1234)).toBe(`${kPrefix}1234`)
    expect(toV3Id(kPrefix, "1234")).toBe(`${kPrefix}1234`)
    expect(toV3Id(kPrefix, `${kPrefix}1234`)).toBe(`${kPrefix}1234`)
  })

  it("toV2Id converts v3 ids to v2 numeric format appropriately", () => {
    expect(toV2Id(`${kPrefix}1234`)).toBe(1234)
    expect(toV2Id(`1234`)).toBe(1234)
    expect(toV2Id(kPrefix)).toBe(NaN)
  })

  it("typeV3Id can be used for an MST property", () => {
    const Model = types.model("Model", {
      id: typeV3Id(kPrefix)
    })

    const m = Model.create()
    expect(m.id.startsWith(kPrefix)).toBe(true)
  })
})
