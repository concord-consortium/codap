import { CodapV2ColorMap, ICodapV2CategoryMap } from "../../v2/codap-v2-data-context-types"
import { Attribute } from "./attribute"
import { importV2CategorySet } from "./v2-category-set-importer"

function createCategoryMap(order: string[], colorMap: CodapV2ColorMap): ICodapV2CategoryMap {
  return {
    ...colorMap,
    __order: order
  } as ICodapV2CategoryMap
}

describe("importV2CategorySet", () => {
  it("compares dates in the attribute's date order", () => {
    // day-first evidence: 1 February, 2 January, 13 January
    const attribute = Attribute.create({ id: "dates", name: "Dates", values: ["1/2/2026", "2/1/2026", "13/1/2026"] })
    expect(attribute.dateOrder).toBe("dmy")
    const _categoryMap = createCategoryMap(["2/1/2026", "13/1/2026", "1/2/2026"], {})
    const result = importV2CategorySet(attribute, _categoryMap)
    expect(result?.moves ?? []).toEqual([])
  })

  it("works with Age_Group attribute from roller coasters", () => {
    const attribute = Attribute.create({
      id: "age_group",
      name: "Age_Group",
      values: ["newest", "newest", "newest", "older", "older", "older", "recent", "recent", "recent"],
    })
    const _categoryMap = createCategoryMap(
      ["older", "recent", "newest"],
      {
        "older": "#FFB300",
        "recent": "#803E75",
        "newest": "#FF6800"
      }
    )
    const result = importV2CategorySet(attribute, _categoryMap)
    expect(result?.moves).toEqual([
      {
        "value": "newest",
        "fromIndex": 0,
        "toIndex": 2,
        "length": 3,
        "after": "recent"
      }
    ])
  })

  it("handles disjoint values", () => {
    const attribute = Attribute.create({
      id: "disjoint",
      name: "Disjoint",
      values: ["a", "b", "c", "d", "e"]
    })
    const _categoryMap = createCategoryMap(
      ["f", "e", "d", "c", "b"],
      {
        "a": "#FFB300",
        "b": "#803E75",
        "c": "#FF6800",
        "d": "#5D69B1",
        "e": "#F6BF00",
        "f": "#F15A24"
      }
    )
    const result = importV2CategorySet(attribute, _categoryMap)
    expect(result?.moves).toEqual([
      { value: "c", fromIndex: 1, toIndex: 0, before: "b", length: 4 },
      { value: "d", fromIndex: 2, toIndex: 0, before: "c", length: 4 },
      { value: "e", fromIndex: 3, toIndex: 0, before: "d", length: 4 }
    ])
  })

  describe("point shapes", () => {
    const makeAttribute = () => Attribute.create({
      id: "aId", name: "a", values: ["land", "water", "land"]
    })

    it("does not invent a color for a category named after an inherited member", () => {
      // colorMap comes from a v2 document, so a bare `colorMap["constructor"]` returns the
      // inherited function -- truthy, and not a color -- for a category the map has no entry for
      const attribute = Attribute.create({ id: "aId", name: "a", values: ["constructor", "land"] })
      const result = importV2CategorySet(attribute, createCategoryMap(["constructor", "land"], {}))

      // own keys, not toHaveProperty: that would find the inherited constructor and fail whatever
      // the code does -- the same hazard this test is about
      expect(Object.keys(result?.colors ?? {})).not.toContain("constructor")
    })

    it("imports assigned shapes, which alone justify a category set", () => {
      // no colors and no order here, so nothing but the shapes could have created the set
      const result = importV2CategorySet(makeAttribute(), undefined, { land: "star", water: "diamond" })
      expect(result?.shapes).toEqual({ land: "star", water: "diamond" })
    })

    it("returns nothing when there is no shape, color or move to restore", () => {
      expect(importV2CategorySet(makeAttribute(), undefined, {})).toBeUndefined()
      expect(importV2CategorySet(makeAttribute(), undefined, undefined)).toBeUndefined()
    })

    it("keeps an explicitly chosen circle, which absence does not stand for", () => {
      /*
       * Absence means the category inherits the display's shape, so a circle in the document is a
       * choice the user made and not a value to age out. Dropping it here would reinstate the
       * inherited shape on reload -- a category deliberately set to circle would come back as star
       * on a display whose shape is star, which is the whole reason the setter stores it.
       */
      const result = importV2CategorySet(makeAttribute(), undefined, { land: "circle", water: "star" })
      expect(result?.shapes).toEqual({ land: "circle", water: "star" })
    })

    it("drops a shape this build does not recognize", () => {
      // a document written by a newer build must not inject an unknown value into the model
      const result = importV2CategorySet(makeAttribute(), undefined, { land: "hexagon", water: "star" })
      expect(result?.shapes).toEqual({ water: "star" })
    })

    it("restores a category whose value is a reserved object key", () => {
      // assignment into a plain object would set the prototype instead of an own property, so the
      // shape for such a category would be dropped on import
      const attribute = Attribute.create({ id: "aId", name: "a", values: ["__proto__", "land"] })
      // built by parsing, as it would be arriving from a v2 document: an object literal with a
      // `__proto__` key sets the prototype instead, so it would not exercise the case at all
      const categoryShapes = JSON.parse('{"__proto__":"star","land":"plus"}')
      const result = importV2CategorySet(attribute, undefined, categoryShapes)

      expect(Object.keys(result?.shapes ?? {}).sort()).toEqual(["__proto__", "land"])
      expect(result?.shapes?.__proto__).toBe("star")
    })

    it("keeps a shape for a category not currently in the data", () => {
      /*
       * Deliberate, and deliberately unlike colors: every shape entry is a user assignment, so
       * there is no auto-generated noise to age out. A category whose cases are deleted and later
       * restored -- a sampler re-run, say -- gets the shape its user chose back. v2 keeps its own
       * assignments for absent categories for the same reason.
       */
      const result = importV2CategorySet(makeAttribute(), undefined, { land: "star", lava: "plus" })
      expect(result?.shapes).toEqual({ land: "star", lava: "plus" })
    })
  })

})
