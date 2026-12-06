import { autorun, runInAction } from "mobx"
import { applySnapshot, destroy, getSnapshot, types } from "mobx-state-tree"
import { kellyColors } from "../../utilities/color-utils"
import { jestSpyConsole } from "../../test/jest-spy-console"
import { Attribute, IAttribute } from "./attribute"
import { CategorySet, ICategorySet, createProvisionalCategorySet, getProvisionalDataSet } from "./category-set"
import { DataSet } from "./data-set"

describe("CategorySet", () => {
  const Tree = types.model("Tree", {
    attribute: Attribute,
    categories: CategorySet
  })
  .actions(self => ({
    setAttribute(attr: IAttribute) {
      self.attribute = attr
    },
    setCategorySet(categorySet: ICategorySet) {
      applySnapshot(self.categories, getSnapshot(categorySet))
    },
    setCategorySetAttribute(attribute: IAttribute) {
      self.categories.attribute = attribute
    }
  }))

  it("sorts date values in the attribute's date order", () => {
    const values = ["1/5/2026", "3/4/2026", "2/4/2026"]
    const dmy = Attribute.create({ name: "d", values, assumedDateOrder: "dmy" })
    const dmyTree = Tree.create({ attribute: dmy, categories: { attribute: dmy.id } })
    expect(dmyTree.categories.valuesArray).toEqual(["2/4/2026", "3/4/2026", "1/5/2026"])
    const mdy = Attribute.create({ name: "d", values })
    const mdyTree = Tree.create({ attribute: mdy, categories: { attribute: mdy.id } })
    expect(mdyTree.categories.valuesArray).toEqual(["1/5/2026", "2/4/2026", "3/4/2026"])
  })

  it("constructs provisional CategorySets", () => {
    const data = DataSet.create()
    data.addAttribute({ id: "aId", name: "aFree" })
    // create a provisional CategorySet
    const categories = createProvisionalCategorySet(data, "aId")
    expect(getProvisionalDataSet(categories)).toBe(data)
    // attribute reference resolves to the free attribute
    expect(categories.attribute.name).toBe("aFree")

    // attribute value changes are picked up by provisional category sets
    expect(categories.valuesArray).toEqual([])
    data.attributes[0].addValue("a")
    expect(categories.valuesArray).toEqual(["a"])

    const tree = Tree.create({
      attribute: Attribute.create({ id: "aId", name: "aTree" }),
      categories: { attribute: "aId" }
    })
    // assign the free CategorySet to the tree
    tree.setCategorySet(categories)
    // attribute reference resolves to attribute in tree
    expect(tree.categories.attribute.name).toBe("aTree")

    // attribute value changes are picked up by attached category sets
    expect(tree.categories.valuesArray).toEqual([])
    tree.attribute.addValue("a")
    expect(tree.categories.valuesArray).toEqual(["a"])

    // assigning a new attribute sets the attribute id
    tree.setAttribute(Attribute.create({ id: "bId", name: "bTree" }))
    tree.setCategorySetAttribute(tree.attribute)
    expect(tree.categories.attribute.id).toBe("bId")

    // getProvisionalDataSet returns undefined for simple attributes and null
    const c = Attribute.create({ id: "cId", name: "c" }, undefined)
    expect(getProvisionalDataSet(c)).toBeUndefined()
    expect(getProvisionalDataSet(null)).toBeUndefined()
  })

  it("disposes its attribute-change reaction when its provisional DataSet is destroyed", async () => {
    const data = DataSet.create()
    data.addAttribute({ id: "aId", name: "aFree" })
    const categories = createProvisionalCategorySet(data, "aId")
    // accessing the attribute establishes the reaction's dependency on the (live) DataSet
    expect(categories.attribute.name).toBe("aFree")

    // Destroying the DataSet (as happens when a document is replaced on load) must dispose the
    // CategorySet's invalidate-on-change reaction. Otherwise the orphaned reaction fires during
    // teardown and resolves `attribute` through the now-dead DataSet, logging an MST
    // "no longer part of a state tree" use-after-free warning via console.warn.
    await jestSpyConsole("warn", spy => {
      destroy(data)
      expect(spy).not.toHaveBeenCalled()
    })
  })

  it("constructs categories, allows them to be moved, and responds to changes", () => {
    const a = Attribute.create({ name: "a", values: ["a", "b", "c", "a", "b", "c"] })
    expect(a.strValues).toEqual(["a", "b", "c", "a", "b", "c"])
    const tree = Tree.create({
      attribute: a,
      categories: { attribute: a.id }
    })
    const categories = tree.categories
    const catKellyColors = () => categories.values.map(cat => categories.colorForCategory(cat))
    const numKellyColors = (n: number) => kellyColors.slice(0, n)
    expect(categories).toBeDefined()
    expect(categories.values).toEqual(["a", "b", "c"])
    expect(categories.valuesArray).toEqual(["a", "b", "c"])
    expect(categories.index("foo")).toBeUndefined()
    expect(categories.colorForCategory("foo")).toBeUndefined()
    expect(catKellyColors()).toEqual(numKellyColors(3))
    categories.move("c", "b") // ["a", "c", "b"]
    expect(categories.lastMove)
      .toEqual({ value: "c", fromIndex: 2, toIndex: 1, length: 3, after: "a", before: "b" })
    expect(categories.values).toEqual(["a", "c", "b"])
    expect(categories.valuesArray).toEqual(["a", "c", "b"])
    expect(catKellyColors()).toEqual(numKellyColors(3))
    categories.move("b", "a") // ["b", "a", "c"]
    expect(categories.lastMove)
      .toEqual({ value: "b", fromIndex: 2, toIndex: 0, length: 3, after: undefined, before: "a" })
    expect(categories.values).toEqual(["b", "a", "c"])
    expect(categories.valuesArray).toEqual(["b", "a", "c"])
    expect(catKellyColors()).toEqual(numKellyColors(3))
    categories.move("a") // ["b", "c", "a"]
    expect(categories.lastMove)
      .toEqual({ value: "a", fromIndex: 1, toIndex: 2, length: 3, after: "c", before: undefined })
    expect(categories.values).toEqual(["b", "c", "a"])
    expect(categories.valuesArray).toEqual(["b", "c", "a"])
    expect(catKellyColors()).toEqual(numKellyColors(3))

    // remove "b", so the "natural" order is ["a", "c", "b"]
    a.removeValues(1, 1)
    expect(categories.values).toEqual(["b", "c", "a"])
    expect(categories.valuesArray).toEqual(["b", "c", "a"])
    expect(catKellyColors()).toEqual(numKellyColors(3))
    // remove the other "b", so the "natural" order is ["a", "c"]
    a.removeValues(3, 1)
    expect(categories.values).toEqual(["c", "a"])
    expect(categories.valuesArray).toEqual(["c", "a"])
    expect(catKellyColors()).toEqual(numKellyColors(2))
    // remove a's so the only category is "c"
    a.removeValues(2, 1)
    a.removeValues(0, 1)
    expect(categories.values).toEqual(["c"])
    expect(categories.valuesArray).toEqual(["c"])
    expect(catKellyColors()).toEqual(numKellyColors(1))

    // can't move a non-existent value
    categories.move("b", "a")
    expect(categories.moves.length).toBe(3)
    expect(categories.values).toEqual(["c"])
    expect(categories.valuesArray).toEqual(["c"])
    expect(catKellyColors()).toEqual(numKellyColors(1))

    // add values so the "natural" order is ["a", "x", "y", "z", "b", "c"]
    a.addValues(["a", "x", "y", "z", "b"], 0)
    expect(categories.values).toEqual(["b", "c", "a", "x", "y", "z"])
    expect(categories.valuesArray).toEqual(["b", "c", "a", "x", "y", "z"])
    expect(catKellyColors()).toEqual(numKellyColors(6))

    // specifying a bogus before value moves category to end
    categories.move("c", "bogus")
    expect(categories.values).toEqual(["b", "a", "x", "y", "z", "c"])
    expect(categories.valuesArray).toEqual(["b", "a", "x", "y", "z", "c"])
    expect(catKellyColors()).toEqual(numKellyColors(6))

    // moving to a position near the end works even if other values near the end are removed
    categories.move("b", "c")
    expect(categories.values).toEqual(["a", "x", "y", "z", "b", "c"])
    expect(categories.valuesArray).toEqual(["a", "x", "y", "z", "b", "c"])
    expect(catKellyColors()).toEqual(numKellyColors(6))
    // remove "c"s
    a.removeValues(5, 2)
    expect(categories.values).toEqual(["a", "x", "y", "z", "b"])
    expect(categories.valuesArray).toEqual(["a", "x", "y", "z", "b"])
    expect(catKellyColors()).toEqual(numKellyColors(5))
    categories.move("z", "a")
    expect(categories.values).toEqual(["z", "a", "x", "y", "b"])
    expect(categories.valuesArray).toEqual(["z", "a", "x", "y", "b"])
    expect(catKellyColors()).toEqual(numKellyColors(5))
    // remove "a"
    a.removeValues(0, 1)
    expect(categories.values).toEqual(["z", "x", "y", "b"])
    expect(categories.valuesArray).toEqual(["z", "x", "y", "b"])
    expect(catKellyColors()).toEqual(numKellyColors(4))
    categories.setColorForCategory("b", "red")
    expect(catKellyColors()).toEqual([...numKellyColors(3), "red"])
    categories.setColorForCategory("b", "")
    expect(catKellyColors()).toEqual(numKellyColors(4))
    // moving "b" before "z" combines moves
    const originalFromIndex = categories.lastMove?.fromIndex
    expect(categories.moves.length).toBe(6)
    categories.move("z", "b")
    expect(categories.values).toEqual(["x", "y", "z", "b"])
    expect(categories.valuesArray).toEqual(["x", "y", "z", "b"])
    expect(categories.moves.length).toBe(6)
    expect(categories.lastMove?.fromIndex).toBe(originalFromIndex)
  })

  // Documents move-to-end behavior. `move()` initializes the destination index to
  // `values.length - 1` only when no (or a non-existent) `beforeValue` is given, and the
  // `fromIndex < toIndex` decrement is in a mutually-exclusive `else if` branch — so the
  // end case is never decremented and a category reliably lands at the true end.
  it("moves a category to the end for an omitted or non-existent beforeValue", () => {
    // omitted beforeValue -> move to end
    const a = Attribute.create({ name: "a", values: ["a", "b", "c", "d"] })
    const treeA = Tree.create({ attribute: a, categories: { attribute: a.id } })
    expect(treeA.categories.valuesArray).toEqual(["a", "b", "c", "d"])
    treeA.categories.move("b") // no beforeValue
    expect(treeA.categories.valuesArray).toEqual(["a", "c", "d", "b"])
    expect(treeA.categories.lastMove)
      .toEqual({ value: "b", fromIndex: 1, toIndex: 3, length: 4, after: "d", before: undefined })

    // non-existent beforeValue -> also move to end
    const b = Attribute.create({ name: "b", values: ["a", "b", "c", "d"] })
    const treeB = Tree.create({ attribute: b, categories: { attribute: b.id } })
    treeB.categories.move("a", "bogus")
    expect(treeB.categories.valuesArray).toEqual(["b", "c", "d", "a"])
    expect(treeB.categories.lastMove?.toIndex).toBe(3)
  })

  // Regression test (CODAP-1280): formula-computed values are written via
  // Attribute.setComputedValues, which is a volatile method that doesn't fire its own MST
  // action — it bumps changeCount. The CategorySet's `values` view depends on changeCount,
  // so it must pick up the new categories. Otherwise categorical scales backed by formula
  // attributes are empty, points get NaN positions, and graphs render blank.
  it("re-derives when formula-computed values are written via setComputedValues", () => {
    const a = Attribute.create({ name: "a", values: ["a", "a", "a", "a"] })
    const tree = Tree.create({
      attribute: a,
      categories: { attribute: a.id }
    })
    const categories = tree.categories
    expect(categories.valuesArray).toEqual(["a"])

    // simulate a formula recomputing the values
    a.setComputedValues([0, 1, 2, 3], ["x", "y", "x", "y"])
    expect(categories.valuesArray).toEqual(["x", "y"])
  })

  // CODAP-1429 regression: the originating bug occurred when CategorySet construction, the
  // initial empty read, and the value-mutating setComputedValues all happened inside the SAME
  // outermost mobx batch (the document-load pattern: the case-table renderer creates a
  // provisional CategorySet for a formula attribute whose adapter hasn't run yet, reads its
  // categories while strValues is still empty, and then the deferred formula adapter recomputes
  // and bumps changeCount). The previous manual cache + mstReaction implementation failed here
  // because mobx defers a reaction's initial accessor invocation to the end of the batch, so the
  // deferred baseline captured the post-mutation changeCount and the invalidation never fired,
  // leaving the empty categories cached. The computed `values` view has no such batch-timing
  // window — it establishes its dependencies on whatever state is current at read time — so it
  // re-derives correctly even when everything happens in one batch.
  it("re-derives when creation, initial read, and setComputedValues happen in the same batch", () => {
    const a = Attribute.create({ name: "a", values: ["", "", "", ""] })
    let categories: ICategorySet | undefined
    runInAction(() => {
      const tree = Tree.create({
        attribute: a,
        categories: { attribute: a.id }
      })
      categories = tree.categories
      // initial read while strValues is still empty (the case-table renderer does this during load)
      expect(categories.valuesArray).toEqual([])
      // the deferred formula adapter populates the values within the same batch
      a.setComputedValues([0, 1, 2, 3], ["A", "B", "A", "B"])
    })

    expect(a.strValues).toEqual(["A", "B", "A", "B"])
    expect(categories?.valuesArray).toEqual(["A", "B"])
  })

  // The categories list is a MobX computed (an MST view). A computed only memoizes — and only
  // matters reactively — while it's observed; accessed imperatively it simply recomputes on every
  // read, so imperative `expect(categories.values)` assertions would pass even if the view weren't
  // reactive at all. This test observes `values` from an autorun and asserts the autorun re-runs
  // for each kind of dependency change, which is the actual guarantee the refactor relies on (and
  // the one that, if broken — e.g. by dropping the deliberate `attribute.changeCount` read — would
  // reintroduce the CODAP-1429 / CODAP-1280 class of stale-categories bugs).
  it("notifies observers when the derived categories change", () => {
    const a = Attribute.create({ name: "a", values: ["b", "a"] })
    const tree = Tree.create({
      attribute: a,
      categories: { attribute: a.id }
    })
    const categories = tree.categories

    const observed: string[][] = []
    const dispose = autorun(() => observed.push(Array.from(categories.values)))
    expect(observed).toEqual([["a", "b"]])

    // adding a value bumps changeCount and re-derives
    a.addValue("c")
    expect(observed).toHaveLength(2)
    expect(observed[1]).toEqual(["a", "b", "c"])

    // a formula recompute via the volatile setComputedValues (bumps changeCount) re-derives
    a.setComputedValues([0, 1, 2], ["x", "y", "z"])
    expect(observed).toHaveLength(3)
    expect(observed[2]).toEqual(["x", "y", "z"])

    // a user re-ordering re-derives
    categories.move("z", "x") // move z before x
    expect(observed).toHaveLength(4)
    expect(observed[3]).toEqual(["z", "x", "y"])

    // an in-flight drag re-derives
    categories.setDragCategory("y", 0)
    expect(observed).toHaveLength(5)
    expect(observed[4]).toEqual(["y", "z", "x"])

    dispose()
  })

  it("excludes blank values from the derived categories", () => {
    const a = Attribute.create({ name: "a", values: ["a", "", "b", "", "a"] })
    const tree = Tree.create({
      attribute: a,
      categories: { attribute: a.id }
    })
    expect(tree.categories.valuesArray).toEqual(["a", "b"])
  })

  it("handles volatile category drags", () => {
    const a = Attribute.create({ name: "a", values: ["a", "b", "c", "a", "b", "c"] })
    expect(a.strValues).toEqual(["a", "b", "c", "a", "b", "c"])
    const tree = Tree.create({
      attribute: a,
      categories: { attribute: a.id }
    })
    const categories = tree.categories
    categories.setDragCategory("a", 2)
    expect(categories.values).toEqual(["b", "c", "a"])
    categories.setDragCategory()
    expect(categories.values).toEqual(["a", "b", "c"])
  })

  it("tracks user color assignments", () => {
    const a = Attribute.create({ name: "a", values: ["a", "b", "c"] })
    const tree = Tree.create({
      attribute: a,
      categories: { attribute: a.id }
    })
    const categories = tree.categories
    expect(categories.values).toEqual(["a", "b", "c"])
    expect(categories.colors.size).toBe(0)
    categories.setColorForCategory("a", "red")
    expect(categories.colors.size).toBe(1)
    expect(categories.colorForCategory("a")).toBe("red")
  })

  it("supports callback on invalidation of attribute", () => {
    const handleAttributeInvalidated = jest.fn()

    // can destroy attribute without having set an invalidation handler
    const a = Attribute.create({ name: "a" })
    const aTree = Tree.create({ attribute: a, categories: { attribute: a.id } })
    aTree.setAttribute(Attribute.create({ name: "b" }))
    expect(handleAttributeInvalidated).not.toHaveBeenCalled()

    // handler is called on attribute destruction if one has been specified
    const c = Attribute.create({ name: "c" })
    const cId = c.id
    const cTree = Tree.create({ attribute: c, categories: { attribute: cId } })
    cTree.categories.onAttributeInvalidated((attrId: string) => handleAttributeInvalidated(attrId))
    cTree.setAttribute(Attribute.create({ name: "d" }))
    expect(handleAttributeInvalidated).toHaveBeenCalledTimes(1)
    expect(handleAttributeInvalidated).toHaveBeenCalledWith(cId)
  })

  describe("per-category point shapes", () => {
    const makeSet = (values: string[]) => {
      const tree = Tree.create({
        attribute: Attribute.create({ id: "aId", name: "a" }),
        categories: { attribute: "aId" }
      })
      values.forEach(v => tree.attribute.addValue(v))
      return tree.categories
    }

    it("defaults every category to circle", () => {
      const categories = makeSet(["a", "b"])
      expect(categories.shapeForCategory("a")).toBe("circle")
      expect(categories.shapeForCategory("b")).toBe("circle")
      // a category that does not exist still resolves rather than returning undefined
      expect(categories.shapeForCategory("nope")).toBe("circle")
    })

    it("stores an assigned shape", () => {
      const categories = makeSet(["a", "b"])
      runInAction(() => categories.setShapeForCategory("a", "star"))
      expect(categories.shapeForCategory("a")).toBe("star")
      // assigning one category leaves the others alone
      expect(categories.shapeForCategory("b")).toBe("circle")
    })

    it("carries nothing for a category whose shape was never chosen", () => {
      const categories = makeSet(["a"])
      expect(getSnapshot(categories).shapes).toEqual({})
      // absent means the category has none of its own, so it takes what it is given
      expect(categories.shapeForCategory("a", "star")).toBe("star")
    })

    it("stores an explicitly chosen circle, which absence does not stand for", () => {
      /*
       * Absence means "inherit the display's shape", so it cannot double as "circle". Dropping the
       * entry here would read back as the display's shape and leave circle unselectable for a
       * category whenever the display was set to anything else.
       */
      const categories = makeSet(["a"])
      runInAction(() => categories.setShapeForCategory("a", "star"))
      expect(getSnapshot(categories).shapes).toEqual({ a: "star" })

      runInAction(() => categories.setShapeForCategory("a", "circle"))
      expect(getSnapshot(categories).shapes).toEqual({ a: "circle" })
      expect(categories.shapeForCategory("a", "star")).toBe("circle")
    })

    it("resolves an unrecognized stored shape to the default", () => {
      const categories = makeSet(["a"])
      // simulates a document written by a build that knows a shape this one does not
      applySnapshot(categories, { ...getSnapshot(categories), shapes: { a: "hexagon" } })
      expect(categories.shapeForCategory("a")).toBe("circle")
    })

    it("exposes only explicitly assigned shapes via shapeMap", () => {
      const categories = makeSet(["a", "b", "c"])
      expect(categories.shapeMap).toEqual({})

      runInAction(() => categories.setShapeForCategory("b", "diamond"))
      // b only -- a and c are at the default and must not appear
      expect(categories.shapeMap).toEqual({ b: "diamond" })
    })


    it("is observable, so the renderer re-reads when a shape changes", () => {
      const categories = makeSet(["a"])
      const fn = jest.fn()
      const disposer = autorun(() => {
        categories.shapeForCategory("a")
        fn()
      })
      expect(fn).toHaveBeenCalledTimes(1)

      runInAction(() => categories.setShapeForCategory("a", "plus"))
      expect(fn).toHaveBeenCalledTimes(2)

      disposer()
    })
  })


  describe("category values that collide with object keys", () => {
    // Category values come from the data and can be any string, including ones that mean something
    // to a plain JavaScript object.
    const makeSet = (values: string[]) => {
      const tree = Tree.create({
        attribute: Attribute.create({ id: "aId", name: "a" }),
        categories: { attribute: "aId" }
      })
      values.forEach(v => tree.attribute.addValue(v))
      return tree.categories
    }

    it("keeps a color assigned to a category named __proto__", () => {
      const categories = makeSet(["__proto__", "b"])
      runInAction(() => categories.setColorForCategory("__proto__", "#ff0000"))

      expect(categories.colorForCategory("__proto__")).toBe("#ff0000")
      expect(Object.keys(categories.colorMap)).toContain("__proto__")
    })

    it("keeps a shape assigned to a category named __proto__", () => {
      const categories = makeSet(["__proto__", "b"])
      runInAction(() => {
        categories.setShapeForCategory("__proto__", "star")
        categories.setShapeForCategory("b", "plus")
      })

      expect(categories.shapeForCategory("__proto__")).toBe("star")
      expect(Object.keys(categories.shapeMap).sort()).toEqual(["__proto__", "b"])
      expect(categories.shapeMap.__proto__).toBe("star")
    })

    it("does not report an inherited member as a color", () => {
      // on a normal object, colorMap["constructor"] would return a function
      const categories = makeSet(["a"])
      expect(typeof categories.colorForCategory("constructor")).not.toBe("function")
      expect(categories.colorForCategory("constructor")).toBeUndefined()
    })

    it("assigns a color to a category named constructor like any other", () => {
      const categories = makeSet(["constructor", "b"])
      runInAction(() => categories.setColorForCategory("constructor", "#00ff00"))
      expect(categories.colorForCategory("constructor")).toBe("#00ff00")
    })
  })

})
