import { Attribute } from "../../models/data/attribute"
import { diAttributeHandler } from "./attribute-handler"
import { DIResultAttributes } from "../data-interactive-data-set-types"
import { DataSet } from "../../models/data/data-set"
import { setupTestDataset } from "../../test/dataset-test-utils"
import { AppHistoryService } from "../../models/history/app-history-service"
import * as SharedDataUtils from "../../models/shared/shared-data-utils"

describe("DataInteractive AttributeHandler", () => {
  const handler = diAttributeHandler

  it("get works as expected", () => {
    expect(handler.get?.({}).success).toBe(false)

    const attribute = Attribute.create({ name: "test" })
    const result = handler.get?.({ attribute })
    expect(result?.success).toBe(true)
    expect((result?.values as any)?.name).toBe("test")
  })

  it("create works as expected", () => {
    const { dataset: dataContext, c1 } = setupTestDataset()
    const resources = { dataContext, collection: c1 }
    const create = handler.create!

    expect(create(resources).success).toEqual(false)
    expect(create({ dataContext }, { name: "noCollection" }).success).toEqual(false)

    expect(dataContext.attributes.length).toBe(4)
    expect(c1.attributes.length).toBe(1)
    const name1 = "test"
    expect(create(resources, { name: name1 }).success).toEqual(true)
    expect(dataContext.attributes.length).toBe(5)
    expect(c1.attributes.length).toBe(2)
    const testAttr = c1.attributes[1]!
    expect(testAttr.name).toBe(name1)

    expect(testAttr.description).toBeUndefined()
    const description = "Test Description"
    expect(create(resources, { name: name1, description }).success).toBe(true)
    expect(c1.attributes.length).toBe(2)
    expect(testAttr.description).toBe(description)

    const name2 = "test2"
    expect(create(resources, [{ name: name2 }, {}]).success).toEqual(false)
    expect(dataContext.attributes.length).toBe(5)

    const name3 = "test3"
    const results = create(resources, [{ name: name2 }, { name: name3 }])
    expect(results.success).toEqual(true)
    expect((results.values as DIResultAttributes).attrs.length).toBe(2)
    expect(dataContext.attributes.length).toBe(7)
    expect(c1.attributes[2]!.name).toBe(name2)
    expect(c1.attributes[3]!.name).toBe(name3)
  })

  it("update works as expected", () => {
    const { dataset: dataContext, a1 } = setupTestDataset()
    const cid = "new cid"
    const name = "new name"
    const title = "new title"
    const description = "new description"
    const unit = "new unit"
    const formula = "new formula"
    const editable = false
    const type = "qualitative"
    const precision = 10
    const result = handler.update?.({ attribute: a1, dataContext },
      { cid, name, title, description, unit, formula, editable, type, precision })
    expect(result?.success).toBe(true)
    const values = result?.values as DIResultAttributes
    const resultAttr = values.attrs?.[0]
    expect(resultAttr?.cid).toBe(cid)
    expect(a1.cid).toBe(cid)
    expect(resultAttr?.name).toBe(name)
    expect(a1.name).toBe(name)
    expect(resultAttr?.title).toBe(title)
    expect(a1.title).toBe(title)
    expect(resultAttr?.description).toBe(description)
    expect(a1.description).toBe(description)
    expect(resultAttr?.unit).toBe(unit)
    expect(a1.units).toBe(unit)
    expect(resultAttr?.formula).toBe(formula)
    expect(a1.formula?.display).toBe(formula)
    expect(resultAttr?.type).toBe(type)
    expect(a1.type).toBe(type)
    expect(resultAttr?.precision).toBe(precision)
    expect(a1.precision).toBe(precision)

    const result2 = handler.update?.({ attribute: a1, dataContext }, { type: "fake type" })
    const values2 = result2?.values as DIResultAttributes
    const resultAttr2 = values2.attrs?.[0]
    expect(resultAttr2?.type).toBe(type)
  })

  it("update sets editable to the value it is given", () => {
    const { dataset: dataContext, metadata, a1 } = setupTestDataset()
    const spy = jest.spyOn(SharedDataUtils, "getMetadataFromDataSet").mockReturnValue(metadata)
    const editableResult = (editable: boolean) => {
      const result = handler.update?.({ attribute: a1, dataContext }, { editable })
      expect(result?.success).toBe(true)
      return (result?.values as DIResultAttributes).attrs?.[0]?.editable
    }

    expect(editableResult(false)).toBe(false)
    expect(metadata.isEditProtected(a1.id)).toBe(true)

    expect(editableResult(true)).toBe(true)
    expect(metadata.isEditProtected(a1.id)).toBe(false)

    // an update that leaves out editable leaves it unchanged
    expect(handler.update?.({ attribute: a1, dataContext }, { description: "no editable" })?.success).toBe(true)
    expect(metadata.isEditProtected(a1.id)).toBe(false)
    spy.mockRestore()
  })

  it("create and update set the date style from v3.dateStyle", () => {
    const { dataset: dataContext, c1, a1 } = setupTestDataset()
    const create = handler.create!
    expect(create({ dataContext, collection: c1 }, { name: "when", type: "date", v3: { dateStyle: "iso" } }).success)
      .toBe(true)
    expect(dataContext.getAttributeByName("when")?.dateStyle).toBe("iso")
    create({ dataContext, collection: c1 }, { name: "when2", type: "date", v3: { dateStyle: "numeric" } })
    expect(dataContext.getAttributeByName("when2")?.dateStyle).toBeUndefined()

    const update = (v3: Record<string, unknown>) =>
      handler.update?.({ attribute: a1, dataContext }, { v3 } as any)
    update({ dateStyle: "long" })
    expect(a1.dateStyle).toBe("long")
    // an unknown style, or v3 without dateStyle, leaves the style alone
    update({ dateStyle: "fancy" })
    update({ categoryShapes: {} })
    expect(a1.dateStyle).toBe("long")
    // numeric and null restore the default
    update({ dateStyle: "numeric" })
    expect(a1.dateStyle).toBeUndefined()
    update({ dateStyle: "medium" })
    update({ dateStyle: null })
    expect(a1.dateStyle).toBeUndefined()
    // the style round-trips through get
    update({ dateStyle: "iso" })
    expect((handler.get?.({ attribute: a1 })?.values as any)?.v3?.dateStyle).toBe("iso")
  })

  it("update handles invalid precision values correctly", () => {
    const { dataset: dataContext, a1 } = setupTestDataset()

    // Set a valid precision first
    handler.update?.({ attribute: a1, dataContext }, { precision: 5 })
    expect(a1.precision).toBe(5)

    // Update with null precision should set it to undefined
    handler.update?.({ attribute: a1, dataContext }, { precision: null })
    expect(a1.precision).toBeUndefined()

    // Set precision again
    handler.update?.({ attribute: a1, dataContext }, { precision: 3 })
    expect(a1.precision).toBe(3)

    // Update with empty string precision should set it to undefined
    handler.update?.({ attribute: a1, dataContext }, { precision: "" })
    expect(a1.precision).toBeUndefined()

    // Set precision again
    handler.update?.({ attribute: a1, dataContext }, { precision: 2 })
    expect(a1.precision).toBe(2)

    // Update with invalid string should set it to undefined (not NaN)
    // This prevents NaN from being stored, which would become null in JSON
    handler.update?.({ attribute: a1, dataContext }, { precision: "invalid" })
    expect(a1.precision).toBeUndefined()

    // Verify that string numbers work
    handler.update?.({ attribute: a1, dataContext }, { precision: "4" })
    expect(a1.precision).toBe(4)
  })

  it("create with numeric type uses default precision via accessor", () => {
    const { dataset: dataContext, c1 } = setupTestDataset()
    const resources = { dataContext, collection: c1 }
    const create = handler.create!

    // Numeric type without precision: stored precision is undefined, accessor returns 2
    const result = create(resources, { name: "numAttr", type: "numeric" })
    expect(result.success).toBe(true)
    const numAttr = dataContext.getAttributeByName("numAttr")
    expect(numAttr?.precision).toBeUndefined()
    expect(numAttr?.numPrecision).toBe(2)

    // Numeric type with explicit precision should use that value
    const result2 = create(resources, { name: "numAttr2", type: "numeric", precision: 5 })
    expect(result2.success).toBe(true)
    const numAttr2 = dataContext.getAttributeByName("numAttr2")
    expect(numAttr2?.precision).toBe(5)
    expect(numAttr2?.numPrecision).toBe(5)

    // Non-numeric type without precision should not get default precision
    const result3 = create(resources, { name: "catAttr", type: "categorical" })
    expect(result3.success).toBe(true)
    const catAttr = dataContext.getAttributeByName("catAttr")
    expect(catAttr?.precision).toBeUndefined()
    expect(catAttr?.numPrecision).toBeUndefined()
  })

  it("update to numeric type provides default precision via accessor", () => {
    const { dataset: dataContext, a1 } = setupTestDataset()
    expect(a1.precision).toBeUndefined()

    // Updating type to numeric: stored precision stays undefined, accessor returns 2
    handler.update?.({ attribute: a1, dataContext }, { type: "numeric" })
    expect(a1.precision).toBeUndefined()
    expect(a1.numPrecision).toBe(2)
  })

  it("delete works as expected", () => {
    const attribute = Attribute.create({ name: "name" })
    const dataContext = DataSet.create({}, {historyService: new AppHistoryService()})
    dataContext.addAttribute(attribute)
    expect(dataContext.attributes.length).toBe(1)
    expect(handler.delete?.({ dataContext }).success).toEqual(false)
    expect(dataContext.attributes.length).toBe(1)
    expect(handler.delete?.({ dataContext, attribute }).success).toEqual(true)
    expect(dataContext.attributes.length).toBe(0)
  })

  it("get includes _categoryMap only once the attribute's categories have been used, as in V2", () => {
    const { dataset: dataContext, metadata, a1 } = setupTestDataset()
    const spy = jest.spyOn(SharedDataUtils, "getMetadataFromDataSet").mockReturnValue(metadata)
    const attrResult = () => (handler.get?.({ dataContext, attribute: a1 })?.values as any)
    expect(attrResult()._categoryMap).toBeUndefined()
    // reading the attribute creates no category set
    expect(metadata.provisionalCategories.size).toBe(0)
    metadata.getCategorySet(a1.id)
    expect(attrResult()._categoryMap?.__order).toEqual(["a", "b"])
    spy.mockRestore()
  })

  it("get includes _categoryMap with an attribute's assigned colors even without a category set, as in V2", () => {
    const { dataset: dataContext, metadata, a1 } = setupTestDataset()
    const spy = jest.spyOn(SharedDataUtils, "getMetadataFromDataSet").mockReturnValue(metadata)
    metadata.setAttributeColor(a1.id, "#123456", "low")
    const categoryMap = (handler.get?.({ dataContext, attribute: a1 })?.values as any)._categoryMap
    expect(categoryMap?.["low-attribute-color"]).toBe("#123456")
    expect(categoryMap?.__order).toEqual([])
    expect(metadata.provisionalCategories.size).toBe(0)
    spy.mockRestore()
  })
})
