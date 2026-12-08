import { cloneDeep } from "lodash"
import { reaction } from "mobx"
import { applyPatch, applySnapshot, getSnapshot } from "mobx-state-tree"
import { FormulaManager } from "../formula/formula-manager"
import { Attribute, IAttributeSnapshot, isFormulaAttr, isValidFormulaAttr, kHashMapSizeThreshold } from "./attribute"
import { isAttributeType, importValueToString } from "./attribute-types"
import { formatStdISODateString } from "../../utilities/date-iso-utils"
import * as dateParser from "../../utilities/date-parser"
import { persistentState } from "../persistent-state"

describe("Attribute", () => {

  const origNodeEnv = process.env.NODE_ENV

  afterEach(() => {
    process.env.NODE_ENV = origNodeEnv
  })

  test("isAttributeType", () => {
    expect(isAttributeType()).toBe(false)
    expect(isAttributeType("")).toBe(false)
    expect(isAttributeType("foo")).toBe(false)
    expect(isAttributeType("nominal")).toBe(false)
    expect(isAttributeType("categorical")).toBe(true)
    expect(isAttributeType("numeric")).toBe(true)
    expect(isAttributeType("color")).toBe(true)
  })

  test("matchNameOrId and cid", () => {
    const a = Attribute.create({ id: "ATTR1", name: "name", _title: "title" })
    expect(a.matchNameOrId("")).toBe(false)
    expect(a.matchNameOrId(1)).toBe(true)
    expect(a.matchNameOrId("ATTR1")).toBe(true)
    expect(a.matchNameOrId("name")).toBe(true)
    expect(a.matchNameOrId("title")).toBe(false)

    expect(a._cid).toBeUndefined()
    expect(a.cid).toBe(a.id)
    a.setCid("cid")
    expect(a._cid).toBe("cid")
    expect(a.cid).toBe("cid")
  })

  test("Value conversions", () => {
    expect(importValueToString(null as any)).toBe("")
    expect(importValueToString(undefined)).toBe("")
    expect(importValueToString(0)).toBe("0")
    expect(importValueToString(3.1415926)).toBe("3.1415926")
    expect(importValueToString(1e6)).toBe("1000000")
    expect(importValueToString(1e-6)).toBe("0.000001")
    expect(importValueToString(true)).toBe("true")
    expect(importValueToString(false)).toBe("false")
    expect(importValueToString({ foo: "bar" })).toBe(`{"foo":"bar"}`)
    expect(importValueToString(new Date(2020, 5, 14, 10, 13, 34, 123))).toBe("2020-06-14T10:13:34.123Z")

    const attr = Attribute.create({ name: "a" })
    expect(attr.toNumeric(null as any)).toBeNaN()
    expect(attr.toNumeric(undefined as any)).toBeNaN()
    expect(attr.toNumeric("")).toBeNaN()
    expect(attr.toNumeric("0")).toBe(0)
    expect(attr.toNumeric("3.1415926")).toBe(3.1415926)
    expect(attr.toNumeric({} as any)).toBeNaN()
    expect(attr.toNumeric(true as any)).toBe(1)
    expect(attr.toNumeric(false as any)).toBe(0)

    attr.addValue("true")
    expect(attr.boolean(0)).toBe(true)
    attr.setValue(0, "TRUE")
    expect(attr.boolean(0)).toBe(true)
    attr.setValue(0, "yes")
    expect(attr.boolean(0)).toBe(true)
    attr.setValue(0, "YES")
    expect(attr.boolean(0)).toBe(true)
    // all other non-numeric strings are considered false
    attr.setValue(0, "")
    expect(attr.boolean(0)).toBe(false)
    attr.setValue(0, "f")
    expect(attr.boolean(0)).toBe(false)
    attr.setValue(0, "false")
    expect(attr.boolean(0)).toBe(false)
    attr.setValue(0, "FALSE")
    expect(attr.boolean(0)).toBe(false)
    attr.setValue(0, "no")
    expect(attr.boolean(0)).toBe(false)
    attr.setValue(0, "NO")
    expect(attr.boolean(0)).toBe(false)
    // non-zero numeric strings are true
    attr.setValue(0, "1")
    expect(attr.boolean(0)).toBe(true)
    attr.setValue(0, "-1")
    expect(attr.boolean(0)).toBe(true)
    attr.setValue(0, String(Infinity))
    expect(attr.boolean(0)).toBe(true)
    // 0 strings are false
    attr.setValue(0, "0")
    expect(attr.boolean(0)).toBe(false)
    attr.setValue(0, "-0")
    expect(attr.boolean(0)).toBe(false)
  })

  test("Basic Attribute functionality", () => {
    const attribute = Attribute.create({ name: "foo" })
    expect(attribute.id).toBeDefined()
    expect(attribute.name).toBe("foo")
    expect(attribute.length).toBe(0)

    const copy = cloneDeep(attribute)
    expect(copy.id).toBe(attribute.id)
    expect(copy.name).toBe(attribute.name)

    attribute.setName("bar")
    expect(attribute.name).toBe("bar")

    attribute.setUnits("m")
    expect(attribute.units).toBe("m")
    expect(attribute.isInferredNumericType()).toBe(false)
    expect(attribute.type).toBeUndefined()

    attribute.addValue("1")
    expect(attribute.length).toBe(1)
    expect(attribute.value(0)).toBe(1)
    expect(attribute.numValue(0)).toBe(1)

    attribute.addValues([2, 3])
    expect(attribute.length).toBe(3)
    expect(attribute.value(1)).toBe(2)
    expect(attribute.value(2)).toBe(3)
    expect(attribute.numValue(1)).toBe(2)
    expect(attribute.numValue(2)).toBe(3)
    expect(attribute.isInferredNumericType()).toBe(true)

    attribute.addValue(0, 0)
    expect(attribute.length).toBe(4)
    expect(attribute.value(0)).toBe(0)
    expect(attribute.value(3)).toBe(3)
    expect(attribute.isValueNumeric(0)).toBe(true)
    expect(attribute.isValueNumeric(3)).toBe(true)
    expect(attribute.numValue(0)).toBe(0)
    expect(attribute.numValue(3)).toBe(3)

    attribute.addValues(["-2", "-1"], 0)
    expect(attribute.length).toBe(6)
    expect(attribute.value(0)).toBe(-2)
    expect(attribute.value(1)).toBe(-1)
    expect(attribute.value(5)).toBe(3)
    expect(attribute.numValue(0)).toBe(-2)
    expect(attribute.numValue(1)).toBe(-1)
    expect(attribute.numValue(5)).toBe(3)

    attribute.setValue(2, 3)
    expect(attribute.value(2)).toBe(3)
    expect(attribute.numValue(2)).toBe(3)
    attribute.setValue(10, 10)

    attribute.setValues([0, 1], ["1", "2"])
    expect(attribute.value(0)).toBe(1)
    expect(attribute.value(1)).toBe(2)
    expect(attribute.numValue(0)).toBe(1)
    expect(attribute.numValue(1)).toBe(2)
    attribute.setValues([10, 11], [10, 11])

    attribute.setValues([0, 1], [0])
    expect(attribute.value(0)).toBe(0)
    expect(attribute.value(1)).toBe(2)
    expect(attribute.numValue(0)).toBe(0)
    expect(attribute.numValue(1)).toBe(2)
    expect(attribute.isInferredNumericType()).toBe(true)
    expect(attribute.type).toBe("numeric")

    // undefined/empty values are ignored when determining type
    attribute.setValue(2, undefined)
    expect(attribute.type).toBe("numeric")

    attribute.removeValues(2)
    expect(attribute.length).toBe(5)
    expect(attribute.value(2)).toBe(1)
    expect(attribute.numValue(2)).toBe(1)

    attribute.removeValues(0, 2)
    expect(attribute.length).toBe(3)
    expect(attribute.value(0)).toBe(1)
    expect(attribute.numValue(0)).toBe(1)
    attribute.removeValues(0, 0)
    expect(attribute.length).toBe(3)
    expect(attribute.value(0)).toBe(1)
    expect(attribute.numValue(0)).toBe(1)

    attribute.addValues(["a", "b"])
    expect(attribute.value(3)).toBe("a")
    expect(attribute.isValueNumeric(3)).toBe(false)
    expect(attribute.numValue(3)).toBeNaN()
    expect(attribute.type).toBe("categorical")

    attribute.setUserType("numeric")
    expect(attribute.type).toBe("numeric")

    attribute.addValue()
    expect(attribute.value(5)).toBe("")
    expect(attribute.isValueNumeric(5)).toBe(false)
    expect(attribute.numValue(5)).toBeNaN()

    attribute.clearValues()
    expect(attribute.strValues.length).toBe(6)
    expect(attribute.numValues.length).toBe(6)
    expect(attribute.strValues).toEqual(["", "", "", "", "", ""])
    expect(attribute.numValues).toEqual([NaN, NaN, NaN, NaN, NaN, NaN])

    expect(attribute.description).toBeUndefined()
    attribute.setDescription("description")
    expect(attribute.description).toBe("description")
  })

  test("caching/invalidation of views based on data values works as expected", () => {
    const a = Attribute.create({ id: "aId", name: "a", values: ["1", "2", "3"] })

    // value changes should trigger length reevaluation
    const lengthListener = jest.fn()
    const lengthDisposer = reaction(() => a.length, () => lengthListener())
    expect(a.length).toBe(3)
    expect(lengthListener).toHaveBeenCalledTimes(0)
    a.addValue("4")
    expect(a.length).toBe(4)
    expect(lengthListener).toHaveBeenCalledTimes(1)
    lengthDisposer()

    // value changes should not trigger type reevaluation
    const numericTypeListener = jest.fn()
    const numericTypeDisposer = reaction(() => a.isInferredNumericType(), () => numericTypeListener())
    expect(a.isInferredNumericType()).toBe(true)
    expect(numericTypeListener).toHaveBeenCalledTimes(0)
    a.setValue(2, "3")
    expect(a.isInferredNumericType()).toBe(true)
    expect(numericTypeListener).toHaveBeenCalledTimes(0)
    numericTypeDisposer()

    const colorTypeListener = jest.fn()
    const colorTypeDisposer = reaction(() => a.isInferredColorType(), () => colorTypeListener())
    const typeListener = jest.fn()
    const typeDisposer = reaction(() => a.type, () => typeListener())
    expect(a.type).toBe("numeric")
    expect(typeListener).toHaveBeenCalledTimes(0)
    a.setValue(2, "a")
    expect(a.type).toBe("categorical")
    expect(typeListener).toHaveBeenCalledTimes(1)
    // color type
    expect(a.isInferredColorType()).toBe(false)
    a.setValue(0, "#ff0000")
    expect(a.isInferredColorType()).toBe(false)
    a.setValue(1, "#00f")
    expect(a.isInferredColorType()).toBe(false)
    expect(a.type).toBe("categorical")
    a.setValue(2, "rgb(0, 255, 0)")
    expect(a.isInferredColorType()).toBe(false)
    expect(a.type).toBe("categorical")
    a.setValue(3, "rgba(0, 255, 0, 0.5)")
    expect(a.isInferredColorType()).toBe(true)
    expect(a.type).toBe("color")
    expect(typeListener).toHaveBeenCalledTimes(2)
    typeDisposer()
    colorTypeDisposer()
  })

  test("Serialization (development)", () => {
    process.env.NODE_ENV = "development"
    const x = Attribute.create({ name: "x", values: ["1", "2", "3"] })
    expect(x.values).toBeUndefined()
    expect(x.strValues).toEqual(["1", "2", "3"])
    expect(x.numValues).toEqual([1, 2, 3])
    expect(getSnapshot(x).values).toBeUndefined()
    x.prepareSnapshot()
    const xSnapshot = getSnapshot(x)
    expect(Object.isFrozen(x.values)).toBe(true)
    expect(xSnapshot.values).toEqual(["1", "2", "3"])
    x.completeSnapshot()
    expect(getSnapshot(x).values).toBeUndefined()

    const x2 = Attribute.create(xSnapshot)
    expect(x2.strValues).toEqual(["1", "2", "3"])
    expect(x2.numValues).toEqual([1, 2, 3])

    const y = Attribute.create({ name: "y" })
    expect(y.values).toBeUndefined()
    expect(y.strValues.length).toBe(0)
    expect(getSnapshot(y).values).toBeUndefined()
    x.prepareSnapshot()
    expect(Object.isFrozen(y.values)).toBe(true)
    expect(getSnapshot(y).values).toBeUndefined()
    x.completeSnapshot()
    expect(getSnapshot(y).values).toBeUndefined()
  })

  test("Serialization (production)", () => {
    process.env.NODE_ENV = "production"
    const x = Attribute.create({ name: "x", values: ["1", "2", "3"] })
    expect(x.values).toBe(x.strValues)
    expect(x.strValues).toEqual(["1", "2", "3"])
    expect(x.numValues).toEqual([1, 2, 3])
    expect(Object.isFrozen(x.values)).toBe(false)
    expect(getSnapshot(x).values).toEqual(["1", "2", "3"])
    x.prepareSnapshot()
    const xSnapshot = getSnapshot(x)
    expect(xSnapshot.values).toEqual(["1", "2", "3"])
    x.completeSnapshot()
    expect(getSnapshot(x).values).toEqual(["1", "2", "3"])

    const x2 = Attribute.create(xSnapshot)
    expect(x2.strValues).toEqual(["1", "2", "3"])
    expect(x2.numValues).toEqual([1, 2, 3])

    const y = Attribute.create({ name: "y", values: undefined })
    expect(y.values).toEqual([])
    expect(y.strValues).toEqual([])
    expect(getSnapshot(y).values).toEqual([])
    x.prepareSnapshot()
    expect(Object.isFrozen(y.values)).toBe(false)
    expect(getSnapshot(y).values).toEqual([])
    x.completeSnapshot()
    expect(getSnapshot(y).values).toEqual([])
  })

  test("Serialization of an attribute with formula (development)", () => {
    process.env.NODE_ENV = "development"
    const x = Attribute.create({ name: "x", values: ["2", "4", "6"] })
    x.setDisplayExpression("caseIndex * 2")
    expect(x.values).toBeUndefined()
    expect(x.strValues).toEqual(["2", "4", "6"])
    expect(x.numValues).toEqual([2, 4, 6])
    expect(getSnapshot(x).values).toBeUndefined()
    x.prepareSnapshot()
    const xSnapshot = getSnapshot(x)
    expect(Object.isFrozen(x.values)).toBe(true)
    expect(xSnapshot.values).toEqual(undefined)
    x.completeSnapshot()
    expect(getSnapshot(x).values).toBeUndefined()

    const x2 = Attribute.create(xSnapshot)
    expect(x2.formula!.display).toBe("caseIndex * 2")
    expect(x2.values).toBeUndefined()
    expect(x2.strValues).toEqual([])
    expect(x2.numValues).toEqual([])

    // after attributes with formulas restore without values, setLength initializes the values
    // so that formula evaluation can fill them in later.
    x2.setLength(3)
    expect(x2.values).toBeUndefined()
    expect(x2.strValues).toEqual(["", "", ""])
    expect(x2.numValues).toEqual([NaN, NaN, NaN])
  })

  test("Serialization of an attribute with formula (production)", () => {
    process.env.NODE_ENV = "production"
    const x = Attribute.create({ name: "x", values: ["2", "4", "6"] })
    x.setDisplayExpression("caseIndex * 2")
    expect(x.values).toBe(x.strValues)
    expect(x.strValues).toEqual(["2", "4", "6"])
    expect(x.numValues).toEqual([2, 4, 6])
    expect(Object.isFrozen(x.values)).toBe(false)
    expect(getSnapshot(x).values).toEqual(["2", "4", "6"])
    x.prepareSnapshot()
    const xSnapshot = getSnapshot(x)
    expect(xSnapshot.values).toEqual(undefined)
    x.completeSnapshot()
    expect(getSnapshot(x).values).toEqual(["2", "4", "6"])

    const x2 = Attribute.create(xSnapshot)
    expect(x2.formula!.display).toBe("caseIndex * 2")
    expect(x2.values).toEqual([])
    expect(x2.strValues).toEqual([])
    expect(x2.numValues).toEqual([])

    // after attributes with formulas restore without values, setLength initializes the values
    // so that formula evaluation can fill them in later.
    x2.setLength(3)
    expect(x2.values).toEqual(["", "", ""])
    expect(x2.strValues).toEqual(["", "", ""])
    expect(x2.numValues).toEqual([NaN, NaN, NaN])
  })

  test("Attribute formulas", () => {
    const attr = Attribute.create({ name: "foo" })
    expect(attr.formula).toBeUndefined()
    attr.setDisplayExpression("2 * x")
    expect(attr.formula!.display).toBe("2 * x")
    attr.clearFormula()
    expect(attr.formula).toBeUndefined()
  })

  test("isFormulaAttr and isValidFormulaAttr", () => {
    expect(isFormulaAttr(undefined)).toBe(false)
    expect(isValidFormulaAttr(undefined)).toBe(false)

    const formulaManager = new FormulaManager()
    const attr = Attribute.create({ name: "foo" }, {formulaManager})
    expect(isFormulaAttr(attr)).toBe(false)
    expect(isValidFormulaAttr(attr)).toBe(false)

    attr.setDisplayExpression("1 + * 2")
    expect(isFormulaAttr(attr)).toBe(true)
    expect(isValidFormulaAttr(attr)).toBe(false)

    attr.setDisplayExpression("1 + 2")
    expect(isFormulaAttr(attr)).toBe(true)
    expect(isValidFormulaAttr(attr)).toBe(true)

    attr.setDisplayExpression("")
    expect(isFormulaAttr(attr)).toBe(false)
    expect(isValidFormulaAttr(attr)).toBe(false)
  })

  test("orderValues", () => {
    const a = Attribute.create({ id: "aId", name: "a", values: ["a", "b", "c"] })
    // no order change
    a.orderValues([0, 1, 2])
    a.prepareSnapshot()
    expect(a.values).toEqual(["a", "b", "c"])
    a.completeSnapshot()
    // reverse order
    a.orderValues([2, 1, 0])
    a.prepareSnapshot()
    expect(a.values).toEqual(["c", "b", "a"])
    a.completeSnapshot()
  })

  it("notifies observers when setLength grows the attribute", () => {
    const a = Attribute.create({ name: "a", values: ["1"] })
    const observed: number[] = []
    const dispose = reaction(() => a.length, length => observed.push(length), { fireImmediately: true })
    expect(observed).toEqual([1])

    a.setLength(3)
    expect(a.strValues).toEqual(["1", "", ""])
    expect(observed).toEqual([1, 3])

    // no growth, so nothing to report
    a.setLength(3)
    expect(observed).toEqual([1, 3])
    dispose()
  })

  describe("string hashing for serialization", () => {
    const shortValue = "a".repeat(kHashMapSizeThreshold - 1) // 63 chars, below threshold
    const longValue = "b".repeat(kHashMapSizeThreshold) // 64 chars, at threshold
    const longValue2 = "c".repeat(kHashMapSizeThreshold + 10) // 74 chars, above threshold

    test("short values (< 64 chars) are not hashed", () => {
      const attr = Attribute.create({ name: "test", values: [shortValue, shortValue, shortValue] })
      attr.prepareSnapshot()
      const snapshot = getSnapshot(attr)
      attr.completeSnapshot()

      // hashMap should not exist for short values
      expect(snapshot.hashMap).toBeUndefined()
      expect(snapshot.values).toEqual([shortValue, shortValue, shortValue])
    })

    test("long values (>= 64 chars) are hashed when duplicated", () => {
      // Create attribute with duplicate long values
      const attr = Attribute.create({ name: "test", values: [longValue, longValue, longValue] })
      attr.prepareSnapshot()
      const snapshot = getSnapshot(attr)
      attr.completeSnapshot()

      // hashMap should exist and contain the long value
      expect(snapshot.hashMap).toBeDefined()
      expect(Object.values(snapshot.hashMap!)).toContain(longValue)

      // values should be replaced with hash keys
      expect(snapshot.values).toBeDefined()
      snapshot.values!.forEach(value => {
        expect(value).toMatch(/^__hash__.+__$/)
      })
    })

    test("hashMap is only included when it saves space", () => {
      // Single long value - no duplicates, so no space saved
      const attr = Attribute.create({ name: "test", values: [longValue] })
      attr.prepareSnapshot()
      const snapshot = getSnapshot(attr)
      attr.completeSnapshot()

      // hashMap should not be included since there's no space savings with just one value
      expect(snapshot.hashMap).toBeUndefined()
      expect(snapshot.values).toEqual([longValue])
    })

    test("deserialization correctly restores hashed values", () => {
      // Create and serialize an attribute with duplicate long values
      const attr = Attribute.create({ name: "test", values: [longValue, longValue2, longValue, longValue2] })
      attr.prepareSnapshot()
      const snapshot = getSnapshot(attr)
      attr.completeSnapshot()

      // Create a new attribute from the snapshot
      const restored = Attribute.create(snapshot)

      // Values should be fully restored
      expect(restored.strValues).toEqual([longValue, longValue2, longValue, longValue2])
    })

    test("mixed short and long values are handled correctly", () => {
      const values = [shortValue, longValue, "short", longValue, longValue2, longValue2]
      const attr = Attribute.create({ name: "test", values })
      attr.prepareSnapshot()
      const snapshot = getSnapshot(attr)
      attr.completeSnapshot()

      // Restore and verify
      const restored = Attribute.create(snapshot)
      expect(restored.strValues).toEqual(values)
    })

    test("hash keys in values are correctly identified and restored", () => {
      // Manually create a snapshot with hashMap (simulating loading from serialized data)
      const hashKey = "64:12345678"
      const hashKeyString = `__hash__${hashKey}__`
      const snapshotWithHash = {
        name: "test",
        values: [hashKeyString, "normal", hashKeyString],
        hashMap: { [hashKey]: longValue }
      }

      const attr = Attribute.create(snapshotWithHash)
      expect(attr.strValues).toEqual([longValue, "normal", longValue])
    })

    test("values that look like hash keys but aren't in hashMap are preserved", () => {
      // Edge case: value looks like a hash key but isn't in the hashMap
      const fakeHashKey = "__hash__99:fakehash__"
      const snapshot = {
        name: "test",
        values: [fakeHashKey, "normal"],
        hashMap: {} // empty hashMap
      }

      const attr = Attribute.create(snapshot)
      // The fake hash key should be preserved as-is since it's not in the hashMap
      expect(attr.strValues).toEqual([fakeHashKey, "normal"])
    })
  })

  test("Attribute derivation", () => {
    const bar = Attribute.create({ name: "bar", values: ["0", "1", "2"] })
    expect(bar.name).toBe("bar")
    expect(bar.length).toBe(3)

    const bazSnap: IAttributeSnapshot = bar.derive("baz")
    expect(bazSnap.id).toBe(bar.id)
    expect(bazSnap.name).toBe("baz")
    expect(bazSnap.values?.length).toBe(0)

    const barSnap: IAttributeSnapshot = bar.derive()
    expect(barSnap.id).toBe(bar.id)
    expect(barSnap.name).toBe(bar.name)
    expect(barSnap.values?.length).toBe(0)
  })

  test("preProcessSnapshot converts null precision to undefined", () => {
    // NaN precision values get converted to null by JSON.stringify, and MST's types.maybe()
    // doesn't accept null. The preProcessSnapshot should convert null back to undefined.
    // This can happen when:
    // 1. A plugin sends an invalid precision value that converts to NaN
    // 2. MST accepts NaN (types.number accepts NaN)
    // 3. JSON.stringify converts NaN to null
    // 4. On document reload, JSON.parse produces null
    const snapshotWithNullPrecision = {
      name: "test",
      values: ["1", "2", "3"],
      precision: null as any // simulating what comes from JSON.parse after NaN was serialized
    }

    // This should not throw - null precision should be converted to undefined
    const attr = Attribute.create(snapshotWithNullPrecision)
    expect(attr.name).toBe("test")
    expect(attr.precision).toBeUndefined()
    expect(attr.strValues).toEqual(["1", "2", "3"])

    // Verify that valid precision values still work
    const attrWithNumericPrecision = Attribute.create({ name: "num", precision: 2 })
    expect(attrWithNumericPrecision.precision).toBe(2)

    const attrWithDatePrecision = Attribute.create({ name: "date", precision: "day" })
    expect(attrWithDatePrecision.precision).toBe("day")

    // Verify undefined precision works
    const attrWithUndefinedPrecision = Attribute.create({ name: "undef", precision: undefined })
    expect(attrWithUndefinedPrecision.precision).toBeUndefined()
  })

  test("numPrecision returns default for numeric type without stored precision", () => {
    // numPrecision returns default when type is numeric and no stored precision
    const attr = Attribute.create({ name: "test" })
    expect(attr.numPrecision).toBeUndefined()
    attr.setUserType("numeric")
    expect(attr.precision).toBeUndefined()
    expect(attr.numPrecision).toBe(2)

    // numPrecision returns stored precision when explicitly set
    const attr2 = Attribute.create({ name: "test2", precision: 5 })
    attr2.setUserType("numeric")
    expect(attr2.numPrecision).toBe(5)

    // Non-numeric type returns undefined
    const attr3 = Attribute.create({ name: "test3" })
    attr3.setUserType("categorical")
    expect(attr3.numPrecision).toBeUndefined()

    // Clearing precision on a numeric attribute falls back to default
    const attr4 = Attribute.create({ name: "test4", userType: "numeric", precision: 3 })
    expect(attr4.numPrecision).toBe(3)
    attr4.setPrecision(undefined)
    expect(attr4.numPrecision).toBe(2)
  })

  test("numeric attributes interpret an unambiguous comma as a decimal separator", () => {
    const attr = Attribute.create({ name: "latitude" })
    attr.addValues(["38,7223", "-9,1393", "1,234"])
    // without a user type, comma values are not numeric
    expect(attr.numValue(0)).toBeNaN()
    attr.setUserType("numeric")
    expect(attr.numValue(0)).toBe(38.7223)
    expect(attr.numValue(1)).toBe(-9.1393)
    // ambiguous values are treated as thousands
    expect(attr.numValue(2)).toBe(1234)
  })

  test("effectivePrecision returns the right value for all types", () => {
    // Numeric with no stored precision returns default
    const numAttr = Attribute.create({ name: "num", userType: "numeric" })
    expect(numAttr.effectivePrecision).toBe(2)

    // Numeric with stored precision returns stored
    const numAttr2 = Attribute.create({ name: "num2", userType: "numeric", precision: 5 })
    expect(numAttr2.effectivePrecision).toBe(5)

    // Date type returns date precision
    const dateAttr = Attribute.create({ name: "date", userType: "date", precision: "year" })
    expect(dateAttr.effectivePrecision).toBe("year")

    // No type, no precision returns undefined
    const plainAttr = Attribute.create({ name: "plain" })
    expect(plainAttr.effectivePrecision).toBeUndefined()
  })

  describe("setComputedValue and setComputedValues", () => {
    test("setComputedValue writes numeric values correctly", () => {
      const a = Attribute.create({ name: "a", values: ["0", "0", "0"] })
      a.setComputedValue(0, 42)
      expect(a.strValues[0]).toBe("42")
      expect(a.numValues[0]).toBe(42)
      a.setComputedValue(1, 3.14)
      expect(a.strValues[1]).toBe("3.14")
      expect(a.numValues[1]).toBe(3.14)
    })

    test("setComputedValue writes string values correctly", () => {
      const a = Attribute.create({ name: "a", values: ["0", "0", "0"] })
      a.setComputedValue(0, "hello")
      expect(a.strValues[0]).toBe("hello")
      expect(a.numValues[0]).toBeNaN()
      a.setComputedValue(1, " trimmed ")
      expect(a.strValues[1]).toBe("trimmed")
    })

    test("setComputedValue writes other value types correctly", () => {
      const a = Attribute.create({ name: "a", values: ["0", "0"] })
      a.setComputedValue(0, true)
      expect(a.strValues[0]).toBe("true")
      a.setComputedValue(1, undefined)
      expect(a.strValues[1]).toBe("")
    })

    test("setComputedValue ignores out-of-range indices", () => {
      const a = Attribute.create({ name: "a", values: ["x", "y"] })
      a.setComputedValue(-1, "bad")
      a.setComputedValue(2, "bad")
      expect(a.strValues).toEqual(["x", "y"])
    })

    test("setComputedValue does not increment changeCount", () => {
      const a = Attribute.create({ name: "a", values: ["0", "0"] })
      const initialChangeCount = a.changeCount
      a.setComputedValue(0, 99)
      expect(a.changeCount).toBe(initialChangeCount)
    })

    test("setComputedValue produces same results as setValue for equivalent inputs", () => {
      const a = Attribute.create({ name: "a", values: ["0", "0", "0", "0", "0", "0"] })
      const b = Attribute.create({ name: "b", values: ["0", "0", "0", "0", "0", "0"] })

      // numeric
      a.setValue(0, 42)
      b.setComputedValue(0, 42)
      expect(b.strValues[0]).toBe(a.strValues[0])
      expect(b.numValues[0]).toBe(a.numValues[0])

      // string
      a.setValue(1, "hello")
      b.setComputedValue(1, "hello")
      expect(b.strValues[1]).toBe(a.strValues[1])
      expect(b.numValues[1]).toBe(a.numValues[1])

      // undefined
      a.setValue(2, undefined)
      b.setComputedValue(2, undefined)
      expect(b.strValues[2]).toBe(a.strValues[2])

      // numeric string
      a.setValue(3, "3.14")
      b.setComputedValue(3, "3.14")
      expect(b.strValues[3]).toBe(a.strValues[3])
      expect(b.numValues[3]).toBe(a.numValues[3])
    })

    test("setComputedValues writes multiple values and increments changeCount once", () => {
      const a = Attribute.create({ name: "a", values: ["0", "0", "0"] })
      const initialChangeCount = a.changeCount
      a.setComputedValues([0, 1, 2], [10, 20, 30])
      expect(a.strValues).toEqual(["10", "20", "30"])
      expect(a.numValues).toEqual([10, 20, 30])
      expect(a.changeCount).toBe(initialChangeCount + 1)
    })

    test("setComputedValues handles mismatched array lengths", () => {
      const a = Attribute.create({ name: "a", values: ["0", "0", "0"] })
      // fewer values than indices
      a.setComputedValues([0, 1, 2], [10, 20])
      expect(a.strValues).toEqual(["10", "20", "0"])
      // fewer indices than values
      const b = Attribute.create({ name: "b", values: ["0", "0", "0"] })
      b.setComputedValues([0], [10, 20, 30])
      expect(b.strValues).toEqual(["10", "0", "0"])
    })

    test("setComputedValues skips out-of-range indices", () => {
      const a = Attribute.create({ name: "a", values: ["x", "y"] })
      a.setComputedValues([-1, 0, 2], ["bad", "good", "bad"])
      expect(a.strValues).toEqual(["good", "y"])
    })

    test("setComputedValues with mixed value types", () => {
      const a = Attribute.create({ name: "a", values: ["0", "0", "0"] })
      a.setComputedValues([0, 1, 2], [42, "hello", 3.14])
      expect(a.strValues).toEqual(["42", "hello", "3.14"])
      expect(a.numValues[0]).toBe(42)
      expect(a.numValues[1]).toBeNaN()
      expect(a.numValues[2]).toBe(3.14)
    })
  })

  test.skip("performance of value.toString() vs. JSON.stringify(value)", () => {
    const values: number[] = []
    for (let i = 0; i < 5000; ++i) {
      const factor = Math.pow(10, Math.floor(6 * Math.random()))
      const decimals = Math.pow(10, Math.floor(4 * Math.random()))
      values.push(Math.round(factor * decimals * Math.random()) / decimals)
    }
    const start0 = performance.now()
    const converted0 = values.map(value => JSON.stringify(value))
    const elapsed0 = performance.now() - start0

    const start1 = performance.now()
    const converted1 = values.map(value => value.toString())
    const elapsed1 = performance.now() - start1

    expect(converted0).toEqual(converted1)
    expect(elapsed0).toBeGreaterThan(elapsed1)
    // eslint-disable-next-line no-console
    console.log("JSON.stringify:", `${elapsed0.toFixed(3)}ms,`,
                "value.toString:", `${elapsed1.toFixed(3)}ms,`,
                "% diff:", `${(100 * (elapsed0 - elapsed1) / elapsed0).toFixed(1)}%`)
  })

  describe("date order", () => {
    it("defaults to mdy without evidence or assumption", () => {
      const attr = Attribute.create({ name: "d", values: ["3/4/2026", "5/6/2026"] })
      expect(attr.dateOrder).toBe("mdy")
    })

    it("uses a persisted assumption when there is no evidence", () => {
      const attr = Attribute.create({ name: "d", values: ["3/4/2026", "5/6/2026"] })
      attr.setAssumedDateOrder("dmy")
      expect(attr.dateOrder).toBe("dmy")
      expect(Attribute.create(getSnapshot(attr)).dateOrder).toBe("dmy")
      attr.setAssumedDateOrder(undefined)
      expect(attr.dateOrder).toBe("mdy")
    })

    it("lets evidence beat the assumption", () => {
      const attr = Attribute.create({ name: "d", values: ["3/4/2026", "13/4/2026"], assumedDateOrder: "mdy" })
      expect(attr.dateOrder).toBe("dmy")
    })

    it("infers day-first columns as dates and keeps values that don't fit the column's order in date columns", () => {
      expect(Attribute.create({ name: "d", values: ["14.03.2026", "15.03.2026"] }).type).toBe("date")
      const dayFirst = Attribute.create({ name: "d", values: ["14/3/2026", "15/3/2026", "3/16/2026"] })
      expect(dayFirst.type).toBe("date")
      expect(dayFirst.dateOrder).toBe("dmy")
      const monthFirst = Attribute.create({ name: "d", values: ["3/14/2026", "3/15/2026", "13/1/2026"] })
      expect(monthFirst.type).toBe("date")
      expect(monthFirst.dateOrder).toBe("mdy")
    })

    it("doesn't infer a date type from values that aren't dates in either order", () => {
      expect(Attribute.create({ name: "d", values: ["3/14/2026", "13/14/2026"] }).type).toBe("categorical")
      expect(Attribute.create({ name: "d", values: ["3/14/2026", "1.2.10"] }).type).toBe("categorical")
    })

    it("follows a change to the assumption that decides the order without changing the type", () => {
      // tied evidence, so the assumption decides the order
      const attr = Attribute.create({ name: "d", values: ["3/14/2026", "13/1/2026"], assumedDateOrder: "mdy" })
      const types: Array<string | undefined> = []
      const orders: string[] = []
      const disposeType = reaction(() => attr.type, type => types.push(type))
      const disposeOrder = reaction(() => attr.dateOrder, order => orders.push(order))
      expect(attr.type).toBe("date")
      expect(attr.formulaDateValue("3/14/2026")).toMatch(/^2026-03-14/)
      attr.setAssumedDateOrder("dmy")
      expect(orders).toEqual(["dmy"])
      expect(types).toEqual([])
      expect(attr.type).toBe("date")
      expect(attr.formulaDateValue("13/1/2026")).toMatch(/^2026-01-13/)
      expect(attr.formulaDateValue("3/14/2026")).toBe("3/14/2026")
      disposeType()
      disposeOrder()
    })

    it("updates the inferred order when values change", () => {
      const attr = Attribute.create({ name: "d", values: ["1/2/2003", ""] })
      expect(attr.dateOrder).toBe("mdy")
      attr.setValue(1, "15/2/2003")
      expect(attr.dateOrder).toBe("dmy")
    })
  })

  describe("formulaDateValue", () => {
    it("returns the ISO form of dates in the attribute's order and other values unchanged", () => {
      const attr = Attribute.create({ name: "d", values: ["14/03/2026", "3/4/2026", "abc"] })
      expect(attr.formulaDateValue("14/03/2026")).toBe("2026-03-14T00:00:00.000Z")
      expect(attr.formulaDateValue("3/4/2026").startsWith("2026-04-03")).toBe(true)
      expect(attr.formulaDateValue("abc")).toBe("abc")
    })

    it("follows a change to the assumed order", () => {
      const attr = Attribute.create({ name: "d", values: ["3/4/2026"] })
      expect(attr.formulaDateValue("3/4/2026").startsWith("2026-03-04")).toBe(true)
      attr.setAssumedDateOrder("dmy")
      expect(attr.formulaDateValue("3/4/2026").startsWith("2026-04-03")).toBe(true)
    })

    it("reads values as leniently as the table, in the attribute's order", () => {
      const attr = Attribute.create({ name: "d", values: ["14/3/2026", "3/4/2026 10:00 GMT"] })
      expect(attr.formulaDateValue("3/4/2026 10:00 GMT"))
        .toBe(formatStdISODateString(new Date("4/3/2026 10:00 GMT")))
    })

    it("reads text that doesn't start with a numeric date strictly", () => {
      const attr = Attribute.create({ name: "d", userType: "date", values: ["Room 5", "12", "3/4/2026"] })
      expect(attr.formulaDateValue("Room 5")).toBe("Room 5")
      expect(attr.formulaDateValue("12")).toBe("12")
      expect(attr.formulaDateValue("3/4/2026").startsWith("2026-03-04")).toBe(true)
    })

    it("doesn't parse values already in CODAP's ISO form", () => {
      const spy = jest.spyOn(dateParser, "parseDate")
      const attr = Attribute.create({ name: "d", values: ["2026-03-08T03:30:00.000Z"] })
      expect(attr.formulaDateValue("2026-03-08T03:30:00.000Z")).toBe("2026-03-08T03:30:00.000Z")
      expect(spy).not.toHaveBeenCalled()
      spy.mockRestore()
    })

    it("returns values in CODAP's ISO form and values that aren't valid dates unchanged", () => {
      const attr = Attribute.create({ name: "d", values: ["2026-03-08T03:30:00.000Z", "2026-19-01T00:00:00.000Z"] })
      expect(attr.formulaDateValue("2026-03-08T03:30:00.000Z")).toBe("2026-03-08T03:30:00.000Z")
      expect(attr.formulaDateValue("2026-19-01T00:00:00.000Z")).toBe("2026-19-01T00:00:00.000Z")
    })

    it("follows an assumed order changed by a patch, as undo and redo apply it", () => {
      const attr = Attribute.create({ name: "d", values: ["3/4/2026"] })
      expect(attr.formulaDateValue("3/4/2026").startsWith("2026-03-04")).toBe(true)
      applyPatch(attr, { op: "replace", path: "/assumedDateOrder", value: "dmy" })
      expect(attr.formulaDateValue("3/4/2026").startsWith("2026-04-03")).toBe(true)
    })

    it("clears its memo when new values change the inferred order", () => {
      const attr = Attribute.create({ name: "d", values: ["3/4/2026"] })
      expect(attr.formulaDateValue("3/4/2026").startsWith("2026-03-04")).toBe(true)
      attr.addValue("14/3/2026")
      expect(attr.dateOrder).toBe("dmy")
      expect(attr.formulaDateValue("3/4/2026").startsWith("2026-04-03")).toBe(true)
    })
  })

  describe("inferredType", () => {
    it("infers from the text when the numeric type is set", () => {
      const attr = Attribute.create({ name: "d", userType: "numeric", values: ["2024-05-01", "2024-06-01"] })
      expect(attr.type).toBe("numeric")
      expect(attr.inferredType).toBe("date")
      const numbers = Attribute.create({ name: "n", userType: "numeric", values: ["1", "", "2.5"] })
      expect(numbers.inferredType).toBe("numeric")
    })
  })

  describe("typedValueInAttributeOrder", () => {
    afterEach(() => persistentState.setDateFormat("auto"))

    it("reads a typed date in the reader's chosen format and rewrites it in the attribute's order", () => {
      persistentState.setDateFormat("DD/MM/YYYY")
      const attr = Attribute.create({ name: "d", values: ["3/14/2026"] })
      expect(attr.typedValueInAttributeOrder("5/3/2026")).toBe("3/5/2026")
      persistentState.setDateFormat("MM/DD/YYYY")
      expect(attr.typedValueInAttributeOrder("5/3/2026")).toBe("5/3/2026")
    })
  })

  describe("assumeDateOrderFor", () => {
    it("assumes the display order for the first numeric dates", () => {
      const attr = Attribute.create({ name: "d", values: ["", "abc"] })
      expect(attr.assumeDateOrderFor(["abc", 2])).toBeUndefined()
      expect(attr.assumedDateOrder).toBeUndefined()
      expect(attr.assumeDateOrderFor(["3/4/2026"])).toBe("mdy")
      expect(attr.assumedDateOrder).toBe("mdy")
    })

    it("assumes the order the attribute already reads in when it holds numeric dates", () => {
      const attr = Attribute.create({ name: "d", values: ["14/3/2026", "3/4/2026"] })
      expect(attr.assumeDateOrderFor(["5/6/2026"])).toBe("dmy")
    })

    it("assumes an order for numeric dates followed by a time or zone, but not for other text", () => {
      const attr = Attribute.create({ name: "d", values: [] })
      expect(attr.assumeDateOrderFor(["Room 5", "5/6 is a ratio"])).toBeUndefined()
      expect(attr.assumeDateOrderFor(["3/4/2026 10:00 GMT"])).toBe("mdy")
      // existing values with a suffix give their order too
      const dmyAttr = Attribute.create({ name: "d", values: ["14/3/2026 10:00 GMT"] })
      expect(dmyAttr.assumeDateOrderFor(["5/6/2026"])).toBe("dmy")
    })

    it("keeps an existing assumption", () => {
      const attr = Attribute.create({ name: "d", values: [], assumedDateOrder: "dmy" })
      expect(attr.assumeDateOrderFor(["3/4/2026"])).toBeUndefined()
      expect(attr.assumedDateOrder).toBe("dmy")
    })
  })

  describe("dateOrder reactivity", () => {
    it("follows values replaced by applying a snapshot, as a document update does", () => {
      const attr = Attribute.create({ name: "d", values: ["3/4/2026", "14/3/2026"] })
      expect(attr.dateOrder).toBe("dmy")
      expect(attr.formulaDateValue("3/4/2026").startsWith("2026-04-03")).toBe(true)
      const orders: string[] = []
      const dispose = reaction(() => attr.dateOrder, order => orders.push(order))
      attr.prepareSnapshot()
      const snapshot = getSnapshot(attr)
      attr.completeSnapshot()
      applySnapshot(attr, { ...snapshot, values: ["3/4/2026"] })
      attr.afterApplySnapshot()
      expect(attr.strValues).toEqual(["3/4/2026"])
      expect(attr.dateOrder).toBe("mdy")
      expect(orders).toEqual(["mdy"])
      expect(attr.formulaDateValue("3/4/2026").startsWith("2026-03-04")).toBe(true)
      dispose()
    })

    it("notifies observers when new values change the inferred order", () => {
      const attr = Attribute.create({ name: "d", values: ["3/4/2026", "5/6/2026"] })
      const orders: string[] = []
      const dispose = reaction(() => attr.dateOrder, order => orders.push(order))
      attr.addValue("14/3/2026")
      expect(orders).toEqual(["dmy"])
      dispose()
    })
  })

  describe("date style", () => {
    it("is numeric by default", () => {
      const attr = Attribute.create({ name: "d" })
      expect(attr.dateStyle).toBeUndefined()
      expect(attr.effectiveDateStyle).toBe("numeric")
    })

    it("round-trips through a snapshot", () => {
      const attr = Attribute.create({ name: "d" })
      attr.setDateStyle("long")
      expect(attr.effectiveDateStyle).toBe("long")
      const copy = Attribute.create(getSnapshot(attr))
      expect(copy.dateStyle).toBe("long")
    })

    it("stores nothing for numeric", () => {
      const attr = Attribute.create({ name: "d", dateStyle: "iso" })
      attr.setDateStyle("numeric")
      expect(attr.dateStyle).toBeUndefined()
      attr.setDateStyle("medium")
      attr.setDateStyle()
      expect(attr.dateStyle).toBeUndefined()
    })

    it("doesn't keep a stored numeric style, the default", () => {
      expect(Attribute.create({ name: "d", dateStyle: "numeric" }).dateStyle).toBeUndefined()
    })

    it("loads a snapshot with an unknown style as numeric", () => {
      const attr = Attribute.create({ name: "d", dateStyle: "fancy" } as any)
      expect(attr.dateStyle).toBeUndefined()
      expect(attr.effectiveDateStyle).toBe("numeric")
    })
  })

})
