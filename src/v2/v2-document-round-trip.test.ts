import { createCodapDocument } from "../models/codap/create-codap-document"
import { DataBroker } from "../models/data/data-broker"
import { kDefaultPointShape, PointShape } from "../utilities/point-shape-utils"
import { createDataSet } from "../models/data/data-set-conversion"
import { serializeCodapV2Document } from "../models/document/serialize-document"
import { kSharedDataSetType, SharedDataSet } from "../models/shared/shared-data-set"
import { getMetadataFromDataSet } from "../models/shared/shared-data-utils"
import { getSharedModelManager } from "../models/tiles/tile-environment"
import { CodapV2Document } from "./codap-v2-document"
import { importV2Document } from "./import-v2-document"

// CODAP-1348: A Story Builder "moment" is a CODAP document serialized to v2 JSON; restoring
// a moment converts that JSON back to v3 via importV2Document (the data-bearing step of
// document-handler's asyncUpdate). This verifies the v2 save/import round-trip preserves raw
// (non-formula) attribute values -- so a blank restored formula column (e.g. NOAA Weather's
// `when`) is caused by the formula not being recomputed, not by the round-trip dropping the
// formula's input attributes.

describe("v2 document round-trip (CODAP-1348)", () => {
  it("preserves raw attribute values through a v2 save/import round-trip", async () => {
    // a document with a dataset: raw attr `x` with values + a formula attr `double`
    const document = createCodapDocument()
    const sharedModelManager = getSharedModelManager(document)!
    const data = createDataSet({
      attributes: [
        { name: "x" },
        { name: "double", formula: { display: "x * 2" } }
      ]
    })
    const xId = data.attrFromName("x")!.id
    data.addCases([{ __id__: "c1", [xId]: 3 }, { __id__: "c2", [xId]: 5 }])
    data.validateCases()
    const sharedDataSet = SharedDataSet.create()
    sharedDataSet.setDataSet(data)
    sharedModelManager.addSharedModel(sharedDataSet)

    // Save: serialize the document to v2 JSON (what Story Builder stores for a moment).
    const v2Json = await serializeCodapV2Document(document)

    // Restore: convert the v2 JSON back to a v3 document (the data-bearing step of
    // document-handler's asyncUpdate when a moment is restored).
    const v3Document = importV2Document(new CodapV2Document(v2Json))
    const restoredData = getSharedModelManager(v3Document)!
      .getSharedModelsByType<typeof SharedDataSet>(kSharedDataSetType)[0]?.dataSet
    expect(restoredData).toBeDefined()

    // the raw (non-formula) attribute values must survive the round-trip
    const xAttr = restoredData.attrFromName("x")
    expect(xAttr?.strValues).toEqual(["3", "5"])

    // the formula attribute's definition survives too (its values are recomputed, not stored)
    const doubleAttr = restoredData.attrFromName("double")
    expect(doubleAttr?.hasFormula).toBe(true)
    expect(doubleAttr?.formula?.display).toBe("x * 2")
  })
})

/*
 * Per-category point shapes travel in the attribute's v3 namespace, and the shape used when no
 * legend is assigned travels in the graph component's. This exercises the whole chain -- model to
 * v2 JSON and back -- rather than the export and import halves in isolation.
 */
describe("v2 document round-trip of point shapes", () => {
  async function roundTrip(document: ReturnType<typeof createCodapDocument>) {
    const v2Json = await serializeCodapV2Document(document)
    const v3Document = importV2Document(new CodapV2Document(v2Json))
    const restoredData = getSharedModelManager(v3Document)!
      .getSharedModelsByType<typeof SharedDataSet>(kSharedDataSetType)[0]?.dataSet
    return { v2Json, v3Document, restoredData }
  }

  function documentWithCategories() {
    const document = createCodapDocument()
    const sharedModelManager = getSharedModelManager(document)!
    // DataBroker rather than a bare SharedDataSet, so the dataset gets its DataSetMetadata --
    // that is where category sets, and therefore shapes, live.
    const dataBroker = new DataBroker({ sharedModelManager })
    const data = createDataSet({ attributes: [{ name: "habitat" }] })
    const attrId = data.attrFromName("habitat")!.id
    data.addCases([
      { __id__: "c1", [attrId]: "land" },
      { __id__: "c2", [attrId]: "water" },
      { __id__: "c3", [attrId]: "both" }
    ])
    data.validateCases()
    dataBroker.addDataSet(data)
    return { document, data, attrId }
  }

  it("preserves per-category shapes", async () => {
    const { document, data, attrId } = documentWithCategories()
    const shapeFor = (cat: string, shape: PointShape) =>
      getMetadataFromDataSet(data)!.getCategorySet(attrId)!.setShapeForCategory(cat, shape)
    shapeFor("land", "star")
    shapeFor("water", "diamond")

    const { restoredData } = await roundTrip(document)
    const restoredAttr = restoredData.attrFromName("habitat")!
    const restoredSet = getMetadataFromDataSet(restoredData)!.getCategorySet(restoredAttr.id)!

    expect(restoredSet.shapeForCategory("land")).toBe("star")
    expect(restoredSet.shapeForCategory("water")).toBe("diamond")
    // a category left at the default comes back at the default
    expect(restoredSet.shapeForCategory("both")).toBe(kDefaultPointShape)
  })

  it("preserves shapes alongside colors without either disturbing the other", async () => {
    const { document, data, attrId } = documentWithCategories()
    // re-read between mutations: the first one promotes the provisional set, replacing the instance
    getMetadataFromDataSet(data)!.getCategorySet(attrId)!.setColorForCategory("land", "#123456")
    getMetadataFromDataSet(data)!.getCategorySet(attrId)!.setShapeForCategory("land", "plus")

    const { restoredData } = await roundTrip(document)
    const restoredAttr = restoredData.attrFromName("habitat")!
    const restoredSet = getMetadataFromDataSet(restoredData)!.getCategorySet(restoredAttr.id)!

    expect(restoredSet.colorForCategory("land")).toBe("#123456")
    expect(restoredSet.shapeForCategory("land")).toBe("plus")
  })

  it("brings an explicitly chosen circle back through the round trip", async () => {
    /*
     * Absence means the category inherits the display's shape, so a circle has to survive as a
     * stored value rather than being treated as "nothing to save". Dropped anywhere along the way,
     * the category comes back inheriting -- showing the display's shape instead of the circle the
     * user picked. Asserted through the full trip because export and import each decide separately
     * what is worth keeping.
     */
    const { document, data, attrId } = documentWithCategories()
    // re-read between mutations: the first promotes the provisional set, replacing the instance
    getMetadataFromDataSet(data)!.getCategorySet(attrId)!.setShapeForCategory("water", "star")
    getMetadataFromDataSet(data)!.getCategorySet(attrId)!.setShapeForCategory("land", "circle")

    const { restoredData } = await roundTrip(document)
    const restoredAttr = restoredData.attrFromName("habitat")!
    const restoredSet = getMetadataFromDataSet(restoredData)!.getCategorySet(restoredAttr.id)!

    // asked for the inherited shape a star display would give it, so an entry that survived as
    // circle is distinguishable from one that was dropped
    expect(restoredSet.shapeForCategory("land", "star")).toBe("circle")
    expect(restoredSet.shapeForCategory("water", "star")).toBe("star")
    // never assigned, so it still inherits
    expect(restoredSet.shapeForCategory("both", "star")).toBe("star")
  })

  it("adds nothing to the v2 JSON when no shape is assigned", async () => {
    const { document, data, attrId } = documentWithCategories()
    getMetadataFromDataSet(data)!.getCategorySet(attrId)!.setColorForCategory("land", "#123456")

    const { v2Json } = await roundTrip(document)
    // documents that never used the feature are byte-for-byte unaffected by it
    expect(JSON.stringify(v2Json)).not.toContain("categoryShapes")
  })

  it("keeps shapes out of _categoryMap, which v2 reads as categories", async () => {
    const { document, data, attrId } = documentWithCategories()
    getMetadataFromDataSet(data)!.getCategorySet(attrId)!.setColorForCategory("land", "#123456")
    getMetadataFromDataSet(data)!.getCategorySet(attrId)!.setShapeForCategory("land", "star")

    const { v2Json } = await roundTrip(document)
    const v2Attr = (v2Json.contexts?.[0] as any)?.collections?.[0]?.attrs?.[0]
    expect(v2Attr).toBeDefined()
    expect(v2Attr.v3?.categoryShapes).toEqual({ land: "star" })

    expect(JSON.stringify(v2Attr._categoryMap)).not.toContain("star")
    expect(v2Attr._categoryMap.__order).toEqual(["both", "land", "water"])
  })
})

describe("v2 round-trip of the attribute date style", () => {
  async function roundTripStyle(style?: "iso" | "long") {
    const document = createCodapDocument()
    const sharedModelManager = getSharedModelManager(document)!
    const data = createDataSet({ attributes: [{ name: "when" }] })
    if (style) data.attrFromName("when")!.setDateStyle(style)
    const sharedDataSet = SharedDataSet.create()
    sharedDataSet.setDataSet(data)
    sharedModelManager.addSharedModel(sharedDataSet)
    const v2Json = await serializeCodapV2Document(document)
    const restored = getSharedModelManager(importV2Document(new CodapV2Document(v2Json)))!
      .getSharedModelsByType<typeof SharedDataSet>(kSharedDataSetType)[0].dataSet
    return { v2Json, restoredAttr: restored.attrFromName("when")! }
  }

  it("restores the style from the attribute's v3 block", async () => {
    const { v2Json, restoredAttr } = await roundTripStyle("iso")
    expect((v2Json.contexts?.[0] as any)?.collections?.[0]?.attrs?.[0]?.v3?.dateStyle).toBe("iso")
    expect(restoredAttr.dateStyle).toBe("iso")
  })

  it("imports an attribute without a style as numeric", async () => {
    const { v2Json, restoredAttr } = await roundTripStyle()
    expect(JSON.stringify(v2Json)).not.toContain("dateStyle")
    expect(restoredAttr.dateStyle).toBeUndefined()
  })

  it("stores nothing when a document says numeric", async () => {
    const { v2Json } = await roundTripStyle("iso")
    const attr = (v2Json.contexts?.[0] as any).collections[0].attrs[0]
    attr.v3.dateStyle = "numeric"
    const restored = getSharedModelManager(importV2Document(new CodapV2Document(v2Json)))!
      .getSharedModelsByType<typeof SharedDataSet>(kSharedDataSetType)[0].dataSet
    expect(restored.attrFromName("when")!.dateStyle).toBeUndefined()
  })

  it("ignores an unknown style in a document", async () => {
    const { v2Json } = await roundTripStyle("iso")
    const attr = (v2Json.contexts?.[0] as any).collections[0].attrs[0]
    attr.v3.dateStyle = "fancy"
    const restored = getSharedModelManager(importV2Document(new CodapV2Document(v2Json)))!
      .getSharedModelsByType<typeof SharedDataSet>(kSharedDataSetType)[0].dataSet
    expect(restored.attrFromName("when")!.dateStyle).toBeUndefined()
  })
})
