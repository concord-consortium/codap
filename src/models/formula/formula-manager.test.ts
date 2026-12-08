import { observable, runInAction } from "mobx"
import { castToSnapshot, types } from "mobx-state-tree"
import { DataSet, IDataSet } from "../data/data-set"
import { createDataSet } from "../data/data-set-conversion"
import { GlobalValue } from "../global/global-value"
import { GlobalValueManager } from "../global/global-value-manager"
import { Formula, IFormula } from "./formula"
import { FormulaManager } from "./formula-manager"
import {
  CASE_INDEX_FAKE_ATTR_ID, globalValueIdToCanonical, idToCanonical, localAttrIdToCanonical
} from "./utils/name-mapping-utils"
import { AttributeFormulaAdapter } from "./attribute-formula-adapter"
import { countDateText } from "./utils/date-text-counter"

const formulaDisplay = "1 + 2 + foo"

const getFakeAdapter = (formula: IFormula, dataSet: IDataSet) => {
  const activeFormulas = observable.box([formula])
  return {
    type: "fakeAdapter",
    addContentModel: jest.fn(),
    removeContentModel: jest.fn(),
    getActiveFormulas: jest.fn(() => {
      return activeFormulas.get().map(f => ({ formula: f, extraMetadata: { dataSetId: dataSet.id } }))
    }),
    recalculateFormula: jest.fn(),
    setupFormulaObservers: jest.fn(),
    setFormulaError: jest.fn(),
    getFormulaError: jest.fn(),
    // Custom test helpers:
    setActiveFormulas: (formulas: IFormula[]) => {
      runInAction(() => activeFormulas.set(formulas))
    }
  }
}

const Container = types.model("Container", {
  dataSet: DataSet,
  formula: Formula
})

const getManagerWithFakeAdapter = (display = formulaDisplay) => {
  const formulaManager = new FormulaManager()
  const dataSet = createDataSet({ name: "Cases", attributes: [{ name: "foo" }] })
  const formula = Formula.create({ display })
  Container.create({
    dataSet: castToSnapshot(dataSet),
    formula
  }, {formulaManager})
  const adapter = getFakeAdapter(formula, dataSet)
  formulaManager.addDataSet(dataSet)
  formulaManager.addAdapters([adapter])
  return { manager: formulaManager, adapter, formula, dataSet }
}

describe("FormulaManager", () => {
  it("should create a formula manager", () => {
    const formulaManager = new FormulaManager()
    expect(formulaManager).toBeDefined()
  })

  it("should add dataset and adapter, get its active formulas, canonicalize them and trigger recalculation", () => {
    const { manager, adapter, formula, dataSet } = getManagerWithFakeAdapter()
    expect(manager.dataSets.size).toBe(1)
    expect(manager.adapters.length).toBe(1)
    expect(manager.adapters[0]).toBe(adapter)
    expect(adapter.getActiveFormulas).toHaveBeenCalled()
    expect(adapter.setupFormulaObservers).toHaveBeenCalled()
    expect(adapter.recalculateFormula).toHaveBeenCalled()
    expect(adapter.setFormulaError).not.toHaveBeenCalled()
    expect(manager.getFormulaMetadata(formula.id).isInitialized).toEqual(true)
    expect(formula.canonical).toEqual(`1 + 2 + ${localAttrIdToCanonical(dataSet.attrFromName("foo")?.id || "")}`)
  })

  describe("when formula has a syntax error", () => {
    it("should set formula error", () => {
      const { manager, adapter, formula } = getManagerWithFakeAdapter()
      formula.setDisplayExpression("1 + 2 +")
      expect(manager.getFormulaMetadata(formula.id).isInitialized).toEqual(false)
      expect(adapter.setFormulaError).toHaveBeenCalled()
      expect((adapter.setFormulaError).mock.calls[0][2]).toMatch(/Syntax error/)
    })
  })

  describe("when formula has adapter-specific error", () => {
    it("should set formula error", () => {
      const { adapter, formula } = getManagerWithFakeAdapter()
      adapter.getFormulaError.mockReturnValueOnce("Some error")
      formula.setDisplayExpression("1 + 2 + 3") // just to trigger re-registration and error check
      expect(adapter.setFormulaError).toHaveBeenCalled()
      expect((adapter.setFormulaError).mock.calls[0][2]).toEqual("Some error")
    })
  })

  describe("when formula has a circular dependency", () => {
    it("registers formulas in a way that lets circular detection algorithm to work correctly", () => {
      // This test is a bit specific to the attribute formula adapter, but it's pretty important as it ensures
      // that FormulaManager.registerAllFormulas is implemented in a way that delays error detection until all
      // the formulas are registered (necessary for circular dependency detection to work correctly).
      const formulaManager = new FormulaManager()
      const dataSet = createDataSet({
        attributes: [
          { name: "foo", formula: { display: "bar + 1" } },
          { name: "bar", formula: { display: "foo + 1" } }
        ]
      }, {formulaManager})
      dataSet.addCases([{ __id__: "1" }])
      const adapter = new AttributeFormulaAdapter(formulaManager.getAdapterApi())
      formulaManager.addDataSet(dataSet)
      formulaManager.addAdapters([adapter])

      expect(dataSet.getValueAtFullItemIndex(0, dataSet.attrFromName("foo")?.id || "")).toMatch(/Circular reference/)
      expect(dataSet.getValueAtFullItemIndex(0, dataSet.attrFromName("bar")?.id || "")).toMatch(/Circular reference/)
    })
  })

  describe("when two formulas reference each other only through prev() (CODAP-1357)", () => {
    it("recalculates without infinite recursion in the downstream cascade", () => {
      // Pre-PR, cycle detection rejected mutual prev() references. With CODAP-1357 they pass
      // validation, but recalculateDownstreamFormulas still walks the cycle-safe edges, so
      // without a re-entry guard the cascade recurses sunny -> rainy -> sunny -> ... and
      // stack-overflows (RangeError, caught by MobX and logged to console.error).
      const consoleErrSpy = jest.spyOn(console, "error").mockImplementation(() => undefined)
      try {
        const formulaManager = new FormulaManager()
        const dataSet = createDataSet({
          attributes: [
            { name: "sunny", formula: { display: "prev(rainy)" } },
            { name: "rainy", formula: { display: "prev(sunny)" } }
          ]
        }, {formulaManager})
        dataSet.addCases([{ __id__: "1" }])
        const adapter = new AttributeFormulaAdapter(formulaManager.getAdapterApi())
        formulaManager.addDataSet(dataSet)
        formulaManager.addAdapters([adapter])

        // No errors should have been reported by MobX (a stack overflow would be).
        expect(consoleErrSpy).not.toHaveBeenCalled()
        const sunnyValue = dataSet.getValueAtFullItemIndex(0, dataSet.attrFromName("sunny")?.id || "")
        const rainyValue = dataSet.getValueAtFullItemIndex(0, dataSet.attrFromName("rainy")?.id || "")
        expect(typeof sunnyValue === "string" ? sunnyValue : "").not.toMatch(/Circular reference/)
        expect(typeof rainyValue === "string" ? rainyValue : "").not.toMatch(/Circular reference/)
      } finally {
        consoleErrSpy.mockRestore()
      }
    })
  })

  describe("when formula becomes inactive or it's removed", () => {
    it("un-registers formula", () => {
      const { manager, adapter, formula } = getManagerWithFakeAdapter()
      expect(manager.getFormulaMetadata(formula.id)).toBeDefined()
      adapter.setActiveFormulas([])
      expect(() => manager.getFormulaMetadata(formula.id)).toThrow() // metadata is removed
    })
  })

  describe("formula observers", () => {
    // Note that formula observers are extracted to its own helpers that are tested separately. These tests just
    // roughly check the integration between formula manager and formula observers.
    describe("when one of the symbol value changes", () => {
      it("recalculates the formula", () => {
        const { adapter, dataSet } = getManagerWithFakeAdapter()
        const attr = dataSet.attrFromName("foo")
        expect(adapter.recalculateFormula).toHaveBeenCalledTimes(1)
        dataSet.setCaseValues([{ __id__: "1", [attr?.id || ""]: 3 }])
        expect(adapter.recalculateFormula).toHaveBeenCalledTimes(2)
      })
    })

    describe("when a formula without an output attribute recalculates", () => {
      it("doesn't build the attribute dependents index", () => {
        const { manager, adapter, dataSet } = getManagerWithFakeAdapter()
        adapter.recalculateFormula.mockClear()
        const indexSpy = jest.spyOn(manager, "getAttributeDependentsIndex")
        const attr = dataSet.attrFromName("foo")
        dataSet.setCaseValues([{ __id__: "1", [attr?.id || ""]: 3 }])
        expect(adapter.recalculateFormula).toHaveBeenCalled()
        expect(indexSpy).not.toHaveBeenCalled()
      })
    })

    describe("when one of the formula symbols is renamed", () => {
      it("updates formula display expression", () => {
        const { formula, dataSet } = getManagerWithFakeAdapter()
        const attr = dataSet.attrFromName("foo")
        dataSet.setAttributeName(attr!.id, "bar")
        expect(formula.display).toEqual("1 + 2 + bar")
        expect(formula.canonical).toEqual(`1 + 2 + ${localAttrIdToCanonical(attr?.id || "")}`)
      })

      it("updates only the renamed names and keeps the rest of the formula as typed", () => {
        const display = "2foo + (foo mod 3) < Infinity ? not foo : concat(foo, 'f\\noo')"
        const { formula, dataSet } = getManagerWithFakeAdapter(display)
        const attr = dataSet.attrFromName("foo")
        const canonicalBefore = formula.canonical
        dataSet.setAttributeName(attr!.id, "bar")
        expect(formula.display).toEqual("2bar + (bar mod 3) < Infinity ? not bar : concat(bar, 'f\\noo')")
        expect(formula.canonical).toEqual(canonicalBefore)
      })
    })

    describe("when one of the formula symbols is removed and re-added", () => {
      it("updates formula display and canonical expressions", () => {
        const { formula, dataSet, adapter } = getManagerWithFakeAdapter()
        expect(adapter.recalculateFormula).toHaveBeenCalledTimes(1)

        const attr = dataSet.attrFromName("foo")
        dataSet.removeAttribute(attr!.id)
        expect(formula.display).toEqual("1 + 2 + foo")
        expect(formula.canonical).toEqual("1 + 2 + foo")
        expect(adapter.recalculateFormula).toHaveBeenCalledTimes(2)

        // Re-add attribute
        dataSet.addAttribute({ name: "foo" })
        const newAttr = dataSet.attrFromName("foo")
        expect(formula.display).toEqual("1 + 2 + foo")
        expect(formula.canonical).toEqual(`1 + 2 + ${localAttrIdToCanonical(newAttr?.id || "")}`)
        expect(adapter.recalculateFormula).toHaveBeenCalledTimes(3)
      })
    })

    // CODAP-1290 follow-up: when a formula references a global by name and the global is created
    // afterward, the formula's canonical form is updated and a recalculation is triggered, but
    // subsequent global-value changes are missed because the formula's static dependency list was
    // captured at registration time when the global did not exist.
    describe("when a global value referenced by name is added after the formula", () => {
      it("recalculates the formula when the newly-added global's value subsequently changes", () => {
        const formulaManager = new FormulaManager()
        const dataSet = createDataSet({ name: "Cases", attributes: [{ name: "result" }] })
        const formula = Formula.create({ display: "slider1 + 1" })
        Container.create({
          dataSet: castToSnapshot(dataSet),
          formula
        }, { formulaManager })
        const adapter = getFakeAdapter(formula, dataSet)
        const globalValueManager = GlobalValueManager.create()
        formulaManager.addDataSet(dataSet)
        formulaManager.addGlobalValueManager(globalValueManager)
        formulaManager.addAdapters([adapter])

        // Slider doesn't exist yet — `slider1` is unresolved in the canonical form.
        expect(formula.canonical).toEqual("slider1 + 1")
        expect(adapter.recalculateFormula).toHaveBeenCalledTimes(1)

        // Add the slider as a global value. The formula's canonical form should be re-resolved
        // (this part already works) and the formula recalculates once.
        const slider = GlobalValue.create({ name: "slider1", _value: 5 })
        globalValueManager.addValue(slider)
        expect(formula.canonical).toEqual(`${globalValueIdToCanonical(slider.id)} + 1`)
        expect(adapter.recalculateFormula).toHaveBeenCalledTimes(2)

        // The bug: changing the slider's value should now trigger a recalculation, but the
        // formula's global-value observer was registered with no dependencies (the slider didn't
        // exist at registration time), so the change is silently missed.
        slider.setValue(10)
        expect(adapter.recalculateFormula).toHaveBeenCalledTimes(3)
      })
    })
  })

  describe("recalculateDownstreamFormulas", () => {
    it("recalculates downstream formula when upstream attribute changes", () => {
      const formulaManager = new FormulaManager()
      const dataSet = createDataSet({
        attributes: [
          { name: "x" },
          // "double" depends on "x" via formula
          { name: "double", formula: { display: "x * 2" } }
        ]
      }, { formulaManager })
      dataSet.addCases([{ __id__: "c1" }])
      const adapter = new AttributeFormulaAdapter(formulaManager.getAdapterApi())
      formulaManager.addDataSet(dataSet)
      formulaManager.addAdapters([adapter])

      const xId = dataSet.attrFromName("x")!.id
      const doubleId = dataSet.attrFromName("double")!.id

      // Set x to 5 — "double" should compute to 10 after recalculation
      dataSet.setCaseValues([{ __id__: "c1", [xId]: 5 }])
      expect(dataSet.getNumeric("c1", doubleId)).toBe(10)

      // Set x to 7 — "double" should update to 14
      dataSet.setCaseValues([{ __id__: "c1", [xId]: 7 }])
      expect(dataSet.getNumeric("c1", doubleId)).toBe(14)
    })

    it("cascades through multiple levels (A → B → C)", () => {
      const formulaManager = new FormulaManager()
      const dataSet = createDataSet({
        attributes: [
          { name: "x" },
          { name: "y", formula: { display: "x + 1" } },
          { name: "z", formula: { display: "y * 2" } }
        ]
      }, { formulaManager })
      dataSet.addCases([{ __id__: "c1" }])
      const adapter = new AttributeFormulaAdapter(formulaManager.getAdapterApi())
      formulaManager.addDataSet(dataSet)
      formulaManager.addAdapters([adapter])

      const xId = dataSet.attrFromName("x")!.id
      const yId = dataSet.attrFromName("y")!.id
      const zId = dataSet.attrFromName("z")!.id

      // x=3 → y=4 → z=8
      dataSet.setCaseValues([{ __id__: "c1", [xId]: 3 }])
      expect(dataSet.getNumeric("c1", yId)).toBe(4)
      expect(dataSet.getNumeric("c1", zId)).toBe(8)

      // x=10 → y=11 → z=22
      dataSet.setCaseValues([{ __id__: "c1", [xId]: 10 }])
      expect(dataSet.getNumeric("c1", yId)).toBe(11)
      expect(dataSet.getNumeric("c1", zId)).toBe(22)
    })

    it("recalculates when the date order of a referenced attribute changes", () => {
      const formulaManager = new FormulaManager()
      const dataSet = createDataSet({
        attributes: [
          { name: "d", userType: "date" },
          { name: "m", formula: { display: "month(d)" } }
        ]
      }, { formulaManager })
      dataSet.addCases([{ __id__: "c1" }])
      const adapter = new AttributeFormulaAdapter(formulaManager.getAdapterApi())
      formulaManager.addDataSet(dataSet)
      formulaManager.addAdapters([adapter])

      const d = dataSet.attrFromName("d")!
      const mId = dataSet.attrFromName("m")!.id
      dataSet.setCaseValues([{ __id__: "c1", [d.id]: "3/4/2026" }])
      expect(dataSet.getNumeric("c1", mId)).toBe(3)

      // changing only the assumption changes no values, so just the date order observer recalculates
      d.setAssumedDateOrder("dmy")
      expect(dataSet.getNumeric("c1", mId)).toBe(4)
    })

    it("does not recalculate non-dependent formulas", () => {
      const formulaManager = new FormulaManager()
      const dataSet = createDataSet({
        attributes: [
          { name: "x" },
          { name: "y" },
          { name: "fromX", formula: { display: "x + 1" } },
          { name: "fromY", formula: { display: "y + 1" } }
        ]
      }, { formulaManager })
      dataSet.addCases([{ __id__: "c1" }])
      const adapter = new AttributeFormulaAdapter(formulaManager.getAdapterApi())
      formulaManager.addDataSet(dataSet)
      formulaManager.addAdapters([adapter])

      const xId = dataSet.attrFromName("x")!.id
      const yId = dataSet.attrFromName("y")!.id
      const fromXId = dataSet.attrFromName("fromX")!.id
      const fromYId = dataSet.attrFromName("fromY")!.id

      // Set both base values
      dataSet.setCaseValues([{ __id__: "c1", [xId]: 5, [yId]: 10 }])
      expect(dataSet.getNumeric("c1", fromXId)).toBe(6)
      expect(dataSet.getNumeric("c1", fromYId)).toBe(11)

      // Change only x — fromY should remain 11
      dataSet.setCaseValues([{ __id__: "c1", [xId]: 20 }])
      expect(dataSet.getNumeric("c1", fromXId)).toBe(21)
      expect(dataSet.getNumeric("c1", fromYId)).toBe(11)
    })
  })

  describe("recalculateFormulasInOrder", () => {
    const formulaIdOf = (dataSet: IDataSet, name: string) => dataSet.attrFromName(name)!.formula!.id

    it("recalculates a mutual prev() cycle and then the formula that depends on it", () => {
      const formulaManager = new FormulaManager()
      const dataSet = createDataSet({
        attributes: [
          { name: "d", formula: { display: "sunny + 1" } },
          { name: "sunny", formula: { display: "prev(rainy, 0)" } },
          { name: "rainy", formula: { display: "prev(sunny, 1)" } }
        ]
      }, { formulaManager })
      dataSet.addCases([{ __id__: "c1" }, { __id__: "c2" }])
      const adapter = new AttributeFormulaAdapter(formulaManager.getAdapterApi())
      formulaManager.addDataSet(dataSet)
      formulaManager.addAdapters([adapter])

      const spy = jest.spyOn(adapter, "recalculateFormula")
      formulaManager.recalculateFormulasInOrder([
        { formulaId: formulaIdOf(dataSet, "sunny"), cases: "ALL_CASES", forceWrite: false },
        { formulaId: formulaIdOf(dataSet, "rainy"), cases: "ALL_CASES", forceWrite: false }
      ])
      const order = spy.mock.calls.map(([ctx]) => ctx.formula.id)
      spy.mockRestore()
      const [dIndex, sunnyIndex, rainyIndex] =
        ["d", "sunny", "rainy"].map(name => order.indexOf(formulaIdOf(dataSet, name)))
      // each formula runs once; the cycle is broken at its first-registered member, and d follows the cycle
      expect(order).toHaveLength(3)
      expect(sunnyIndex).toBe(0)
      expect(rainyIndex).toBeGreaterThan(sunnyIndex)
      expect(dIndex).toBeGreaterThan(rainyIndex)
    })

    it("runs cycle members in registration order even when only the later member is requested", () => {
      const formulaManager = new FormulaManager()
      const dataSet = createDataSet({
        attributes: [
          { name: "sunny", formula: { display: "prev(rainy, 0)" } },
          { name: "rainy", formula: { display: "prev(sunny, 1)" } }
        ]
      }, { formulaManager })
      dataSet.addCases([{ __id__: "c1" }, { __id__: "c2" }])
      const adapter = new AttributeFormulaAdapter(formulaManager.getAdapterApi())
      formulaManager.addDataSet(dataSet)
      formulaManager.addAdapters([adapter])

      const spy = jest.spyOn(adapter, "recalculateFormula")
      formulaManager.recalculateFormulasInOrder([
        { formulaId: formulaIdOf(dataSet, "rainy"), cases: "ALL_CASES", forceWrite: false }
      ])
      const order = spy.mock.calls.map(([ctx]) => ctx.formula.id)
      spy.mockRestore()
      expect(order).toEqual(["sunny", "rainy"].map(name => formulaIdOf(dataSet, name)))
    })

    it("recalculates a diamond once each in dependency order", () => {
      const formulaManager = new FormulaManager()
      const dataSet = createDataSet({
        attributes: [
          { name: "a" },
          { name: "b", formula: { display: "a + 1" } },
          { name: "c", formula: { display: "a * 2" } },
          { name: "d", formula: { display: "b + c" } }
        ]
      }, { formulaManager })
      dataSet.addCases([{ __id__: "c1" }])
      const adapter = new AttributeFormulaAdapter(formulaManager.getAdapterApi())
      formulaManager.addDataSet(dataSet)
      formulaManager.addAdapters([adapter])

      const aId = dataSet.attrFromName("a")!.id
      const dId = dataSet.attrFromName("d")!.id
      dataSet.setCaseValues([{ __id__: "c1", [aId]: 3 }])
      // make d's stored value stale so that only the batch can fix it
      dataSet.setCaseValues([{ __id__: "c1", [dId]: 0 }])

      const spy = jest.spyOn(adapter, "recalculateFormula")
      formulaManager.recalculateFormulasInOrder([
        { formulaId: formulaIdOf(dataSet, "b"), cases: "ALL_CASES", forceWrite: false },
        { formulaId: formulaIdOf(dataSet, "c"), cases: "ALL_CASES", forceWrite: false }
      ])
      const order = spy.mock.calls.map(([ctx]) => ctx.formula.id)
      spy.mockRestore()

      const bFormulaId = formulaIdOf(dataSet, "b")
      const cFormulaId = formulaIdOf(dataSet, "c")
      const dFormulaId = formulaIdOf(dataSet, "d")
      expect(order.filter(id => id === dFormulaId).length).toBe(1)
      expect(order.filter(id => id === bFormulaId).length).toBe(1)
      expect(order.filter(id => id === cFormulaId).length).toBe(1)
      expect(order.indexOf(dFormulaId)).toBeGreaterThan(order.indexOf(bFormulaId))
      expect(order.indexOf(dFormulaId)).toBeGreaterThan(order.indexOf(cFormulaId))
      // b = 4, c = 6
      expect(dataSet.getNumeric("c1", dId)).toBe(10)
    })

    it("passes case scope and forceWrite through to the adapter", () => {
      const formulaManager = new FormulaManager()
      const dataSet = createDataSet({
        attributes: [
          { name: "a" },
          { name: "b", formula: { display: "a + 1" } },
          { name: "c", formula: { display: "b + 1" } }
        ]
      }, { formulaManager })
      dataSet.addCases([{ __id__: "c1" }, { __id__: "c2" }])
      const adapter = new AttributeFormulaAdapter(formulaManager.getAdapterApi())
      formulaManager.addDataSet(dataSet)
      formulaManager.addAdapters([adapter])

      const bFormulaId = formulaIdOf(dataSet, "b")
      const cFormulaId = formulaIdOf(dataSet, "c")
      const spy = jest.spyOn(adapter, "recalculateFormula")
      formulaManager.recalculateFormulasInOrder([{ formulaId: bFormulaId, cases: ["c2"], forceWrite: true }])
      const calls = spy.mock.calls.map(([ctx, , cases, options]) => ({ id: ctx.formula.id, cases, options }))
      spy.mockRestore()

      expect(calls).toEqual([
        { id: bFormulaId, cases: [{ __id__: "c2" }], options: { forceWrite: true } },
        // added only as a downstream formula
        { id: cFormulaId, cases: "ALL_CASES", options: { forceWrite: false } }
      ])
    })

    it("skips uninitialized formulas", () => {
      const formulaManager = new FormulaManager()
      const dataSet = createDataSet({
        attributes: [
          { name: "a" },
          { name: "bad", formula: { display: "a +* 1" } },
          { name: "b", formula: { display: "a + 1" } }
        ]
      }, { formulaManager })
      dataSet.addCases([{ __id__: "c1" }])
      const adapter = new AttributeFormulaAdapter(formulaManager.getAdapterApi())
      formulaManager.addDataSet(dataSet)
      formulaManager.addAdapters([adapter])

      const aId = dataSet.attrFromName("a")!.id
      const bId = dataSet.attrFromName("b")!.id
      dataSet.setCaseValues([{ __id__: "c1", [aId]: 3 }])
      dataSet.setCaseValues([{ __id__: "c1", [bId]: 0 }])

      const badFormulaId = formulaIdOf(dataSet, "bad")
      expect(formulaManager.getFormulaMetadata(badFormulaId).isInitialized).toBe(false)
      const spy = jest.spyOn(adapter, "recalculateFormula")
      expect(() => formulaManager.recalculateFormulasInOrder([
        { formulaId: badFormulaId, cases: "ALL_CASES", forceWrite: false },
        { formulaId: formulaIdOf(dataSet, "b"), cases: "ALL_CASES", forceWrite: false }
      ])).not.toThrow()
      const recalculated = spy.mock.calls.map(([ctx]) => ctx.formula.id)
      spy.mockRestore()

      expect(recalculated).toEqual([formulaIdOf(dataSet, "b")])
      expect(dataSet.getNumeric("c1", bId)).toBe(4)
    })

    it("includes lookup dependents in other data sets", () => {
      const formulaManager = new FormulaManager()
      const dataSetA = createDataSet({
        name: "A",
        attributes: [{ name: "v", formula: { display: "1" } }]
      }, { formulaManager })
      dataSetA.addCases([{ __id__: "a1" }])
      const dataSetB = createDataSet({
        name: "B",
        attributes: [{ name: "w", formula: { display: `lookupByIndex("A", "v", 1)` } }]
      }, { formulaManager })
      dataSetB.addCases([{ __id__: "b1" }])
      const adapter = new AttributeFormulaAdapter(formulaManager.getAdapterApi())
      formulaManager.addDataSet(dataSetA)
      formulaManager.addDataSet(dataSetB)
      formulaManager.addAdapters([adapter])

      const wId = dataSetB.attrFromName("w")!.id
      expect(dataSetB.getNumeric("b1", wId)).toBe(1)

      dataSetA.attrFromName("v")!.setDisplayExpression("2")
      // make w's stored value stale so that only the batch can fix it
      dataSetB.setCaseValues([{ __id__: "b1", [wId]: 0 }])

      const spy = jest.spyOn(adapter, "recalculateFormula")
      formulaManager.recalculateFormulasInOrder([
        { formulaId: formulaIdOf(dataSetA, "v"), cases: "ALL_CASES", forceWrite: false }
      ])
      const recalculated = spy.mock.calls.map(([ctx]) => ctx.formula.id)
      spy.mockRestore()

      expect(recalculated).toEqual([formulaIdOf(dataSetA, "v"), formulaIdOf(dataSetB, "w")])
      expect(dataSetB.getNumeric("b1", wId)).toBe(2)
    })
  })

  describe("getAttributeDependentsIndex and getHierarchyFormulaInfos", () => {
    const setupTwoDataSets = () => {
      const formulaManager = new FormulaManager()
      const dataSetA = createDataSet({
        name: "A",
        attributes: [
          { name: "k" }, { name: "val" },
          { name: "p", formula: { display: "prev(val, 0)" } },
          { name: "q", formula: { display: "prev(val, 0) + val" } },
          { name: "n", formula: { display: "next(val, 0)" } },
          { name: "bad", formula: { display: "val +* 1" } }
        ]
      }, { formulaManager })
      dataSetA.addCases([{ __id__: "a1" }])
      const dataSetB = createDataSet({
        name: "B",
        attributes: [{ name: "w", formula: { display: `lookupByKey("A", "val", "k", 3)` } }]
      }, { formulaManager })
      dataSetB.addCases([{ __id__: "b1" }])
      formulaManager.addDataSet(dataSetA)
      formulaManager.addDataSet(dataSetB)
      formulaManager.addAdapters([new AttributeFormulaAdapter(formulaManager.getAdapterApi())])
      const formulaIdOf = (dataSet: IDataSet, name: string) => dataSet.attrFromName(name)!.formula!.id
      return { formulaManager, dataSetA, dataSetB, formulaIdOf }
    }

    it("indexes initialized formulas by dependency, flagging prev()/next()-only references", () => {
      const { formulaManager, dataSetA, dataSetB, formulaIdOf } = setupTwoDataSets()
      const index = formulaManager.getAttributeDependentsIndex()
      const dependentsOf = (name: string) =>
        Object.fromEntries(index.get(`${dataSetA.id}:${dataSetA.attrIDFromName(name)}`) ?? [])
      // the uninitialized formula (bad) is left out
      expect(dependentsOf("val")).toEqual({
        [formulaIdOf(dataSetA, "p")]: false,
        [formulaIdOf(dataSetA, "q")]: true,
        [formulaIdOf(dataSetA, "n")]: false,
        [formulaIdOf(dataSetB, "w")]: true
      })
      // lookupByKey()'s key attribute
      expect(dependentsOf("k")).toEqual({ [formulaIdOf(dataSetB, "w")]: true })
    })

    it("can exclude formulas that reference an attribute only inside prev() or next()", () => {
      const { formulaManager, dataSetA, dataSetB, formulaIdOf } = setupTwoDataSets()
      dataSetA.attrFromName("val")!.setDisplayExpression("1")
      const valFormulaId = formulaIdOf(dataSetA, "val")
      const [p, q, n, w] = [
        formulaIdOf(dataSetA, "p"), formulaIdOf(dataSetA, "q"), formulaIdOf(dataSetA, "n"), formulaIdOf(dataSetB, "w")
      ]
      expect(formulaManager.getDirectDownstreamFormulaIds(valFormulaId).sort()).toEqual([p, q, n, w].sort())
      // the prev()/next()-only dependents are dropped, while the direct and lookup dependents stay
      const options = { excludePrevNextOnly: true }
      expect(formulaManager.getDirectDownstreamFormulaIds(valFormulaId, undefined, options).sort())
        .toEqual([q, w].sort())
    })

    it("returns the initialized formulas of the given data set only", () => {
      const { formulaManager, dataSetA, dataSetB, formulaIdOf } = setupTwoDataSets()
      expect(formulaManager.getHierarchyFormulaInfos(dataSetA.id).map(info => info.formulaId))
        .toEqual([formulaIdOf(dataSetA, "p"), formulaIdOf(dataSetA, "q"), formulaIdOf(dataSetA, "n")])
      expect(formulaManager.getHierarchyFormulaInfos(dataSetB.id).map(info => info.formulaId))
        .toEqual([formulaIdOf(dataSetB, "w")])
    })
  })

  describe("getAdapterApi", () => {
    it("should return functional adapter api", () => {
      const { manager, adapter, formula, dataSet } = getManagerWithFakeAdapter()
      const api = manager.getAdapterApi()
      expect(api).toBeDefined()
      expect(api.getDatasets()).toEqual(manager.dataSets)
      expect(api.getBoundaryManager()).toEqual(manager.boundaryManager)
      expect(api.getGlobalValueManager()).toEqual(manager.globalValueManager)
      expect(api.getFormulaExtraMetadata(formula.id)).toEqual({
        dataSetId: dataSet.id
      })
      const context = api.getFormulaContext(formula.id)
      expect(context.formula).toEqual(formula)
      expect(context.adapter).toEqual(adapter)
      expect(context.dataSet).toEqual(dataSet)
      expect(context.isInitialized).toEqual(true)
      expect(context.registeredDisplay).toEqual(formulaDisplay)
    })
  })

  describe("getDisplayNameMap", () => {
    it("retrieves formula context and calculates display name map", () => {
      const { manager, formula, dataSet } = getManagerWithFakeAdapter()
      const attrId = dataSet.attrFromName("foo")?.id || ""
      expect(manager.getDisplayNameMap(formula.id)).toEqual({
        dataSet: {
          Cases: {
            attribute: {
              foo: idToCanonical(attrId)
            },
            id: idToCanonical(dataSet.id)
          }
        },
        localNames: {
          caseIndex: localAttrIdToCanonical(CASE_INDEX_FAKE_ATTR_ID),
          foo: localAttrIdToCanonical(attrId),
        }
      })
    })
  })

  describe("getCanonicalNameMap", () => {
    it("retrieves formula context and calculates canonical name map", () => {
      const { manager, formula, dataSet } = getManagerWithFakeAdapter()
      const attrId = dataSet.attrFromName("foo")?.id || ""
      expect(manager.getCanonicalNameMap(formula.id)).toEqual({
        [idToCanonical(attrId)]: "foo",
        [idToCanonical(dataSet.id)]: "Cases",
        [localAttrIdToCanonical(CASE_INDEX_FAKE_ATTR_ID)]: "caseIndex",
        [localAttrIdToCanonical(attrId)]: "foo"
      })
    })
  })

  it("tracks which formulas turn dates into text", () => {
    const manager = new FormulaManager()
    const formula = Formula.create({ display: "x" })
    manager.trackDateText(formula, "ALL_CASES", countDateText)
    expect(manager.formulasThatFormatDates.has(formula)).toBe(true)
    // the cases that weren't recalculated may still hold dates as text
    manager.trackDateText(formula, [{ __id__: "c1" }], () => undefined)
    expect(manager.formulasThatFormatDates.has(formula)).toBe(true)
    manager.trackDateText(formula, undefined, () => undefined)
    expect(manager.formulasThatFormatDates.has(formula)).toBe(false)
    manager.trackDateText(formula, [{ __id__: "c1" }], countDateText)
    expect(manager.formulasThatFormatDates.has(formula)).toBe(true)
  })
})
