/*
  The Attribute model is part of the data model originally designed for CLUE updated for CODAP 3,
  which represents a "column" of data. It is a MobX State Tree model in which the metadata
  properties are MST properties (and hence are observable) but the data values are stored in a
  "frozen" array, which means that individual data values are not observable. This is to avoid
  the memory and performance overhead of wrapping each individual value in MST proxies and event
  handlers for potentially tens of thousands of values in a large data set (cf.
  https://github.com/mobxjs/mobx-state-tree/issues/1683).

  Note that due to a limitation of MST's `frozen` type, namely that frozen values are made
  immutable at runtime in development mode (literally by calling `Object.freeze()`), we must
  do a bit of sleight-of-hand to allow Attribute values to be modifiable in development mode.
  To enable mutability, we move the values into `volatile` storage at creation time and then
  move it back to its `frozen` location for serialization. For this to work, clients must
  call the `preSerialize()` and `postSerialize()` functions before and after serialization.

  Like Fathom and and CODAP 2, we need to be able to store heterogeneous values, e.g. strings,
  numbers, boolean values, eventually possibly things like image URLs, etc. Unlike those prior
  implementations, rather than making the native or underlying representation heterogeneous,
  the Attribute model represents all values natively as strings. All values must be representable
  as strings for serialization purposes, and even most numeric values enter the system as strings
  via user input or CSV import, etc. Conversion functions make it easy to retrieve other
  representations and converted numeric values are cached at runtime so that those conversions
  can be minimized. In addition to simplifying the code this should have performance benefits as
  JavaScript engines can optimize operations on homogeneous arrays more than heterogeneous ones.
 */

import { reaction } from "mobx"
import { addDisposer, Instance, SnapshotIn, types } from "mobx-state-tree"
import { kAttrIdPrefix, typeV3Id } from "../../utilities/codap-utils"
import { parseColor } from "../../utilities/color-utils"
import { formatStdISODateString, isStdISODateString } from "../../utilities/date-iso-utils"
import {
  hasNumericDatePrefix, inferDateOrder, isDateString, isNumericDateString, isNumericDateValue, parseDate,
  reorderNumericDate
} from "../../utilities/date-parser"
import { DateStyle, kDateStyles, storedDateStyle } from "../../utilities/date-format"
import { DateOrder, getDisplayDateOrder } from "../../utilities/date-order"
import { DatePrecision, datePrecisions } from "../../utilities/date-utils"
import { hashString } from "../../utilities/js-utils"
import { extractNumeric } from "../../utilities/math-utils"
import { cachedFnFactory } from "../../utilities/mst-utils"
import { isDevelopment, isProduction } from "../../utilities/environment-utils"
import { isBoundaryString, kPolygonNames } from "../boundaries/boundary-types"
import { Formula, IFormula } from "../formula/formula"
import { applyModelChange } from "../history/apply-model-change"
import { withoutUndo } from "../history/without-undo"
import {
  AttributeType, attributeTypes, importValueToString, IValueType, kDefaultNumPrecision
} from "./attribute-types"
import { V2Model } from "./v2-model"

export interface ISetValueOptions {
  noInvalidate?: boolean
}

export const kHashMapSizeThreshold = 64
const kHashMapEntryOverhead = 20 // estimated overhead per hash map entry in chars

function hashKey(value: string): string {
  return `${value.length}:${hashString(value)}`
}
function hashKeyString(key: string): string {
  return `__hash__${key}__`
}
function hashKeyFromString(value: string) {
  const result = /^__hash__(.+:.+)__$/.exec(value)
  return result?.[1]
}

export const Attribute = V2Model.named("Attribute").props({
  id: typeV3Id(kAttrIdPrefix),
  _cid: types.maybe(types.string), // cid was a v2 property that is used by some plugins (Collaborative)
  clientKey: "",
  sourceID: types.maybe(types.string),
  description: types.maybe(types.string),
  userType: types.maybe(types.enumeration([...attributeTypes])),
  // userFormat: types.maybe(types.string),
  units: types.maybe(types.string),
  // stored precision value; number for numeric attributes, DatePrecision string for date attributes.
  // Clients should generally use `numPrecision`, `datePrecision`, or `effectivePrecision` instead,
  // which apply defaults (e.g. numeric attributes default to kDefaultNumPrecision).
  precision: types.maybe(types.union(types.number, types.enumeration(datePrecisions))),
  // the day/month order assumed for ambiguous numeric dates when the values give no evidence
  assumedDateOrder: types.maybe(types.enumeration<DateOrder>(["mdy", "dmy"])),
  // how a date attribute's values are displayed; undefined means numeric
  dateStyle: types.maybe(types.enumeration<DateStyle>(kDateStyles)),
  formula: types.maybe(Formula),
  // simple array -- _not_ MST all the way down to the array elements
  // due to its frozen nature, clients should _not_ use `values` directly
  // volatile `strValues` and `numValues` can be accessed directly, but
  // should not be modified directly.
  values: types.maybe(types.frozen<string[]>()),
  // for serialization, large values are stored in a hash map to eliminate redundancy
  hashMap: types.maybe(types.frozen<Record<string, string>>())
})
  .preProcessSnapshot(snapshot => {
    const {
      formula: inFormula, values: inValues, hashMap, precision: inPrecision, dateStyle: inDateStyle, ...others
    } = snapshot
    // early development versions of v3 had a `title` property
    const _title = snapshot._title ?? ((snapshot as any).title || undefined)
    // don't import empty formulas
    const formula = inFormula?.display?.length ? inFormula : undefined
    // map all non-string values to strings
    let values = (inValues || []).map(v => importValueToString(v))
    // reconstruct large values from hash map
    if (hashMap) {
      values = values.map(value => {
        const key = hashKeyFromString(value)
        return key ? hashMap[key] || value : value
      })
    }
    // convert null precision to undefined (null can occur from JSON serialization)
    const precision = inPrecision === null ? undefined : inPrecision
    const dateStyle = storedDateStyle(inDateStyle)
    return {formula, values, precision, dateStyle, ...others, _title}
  })
  .postProcessSnapshot(snapshot => {
    const {values: inValues = [], hashMap = {}, ...others} = snapshot
    let charsSaved = 0
    const values = inValues.map(value => {
      if (value.length >= kHashMapSizeThreshold) {
        const key = hashKey(value)
        if (!hashMap[key]) {
          hashMap[key] = value
        }
        else if (hashMap[key] !== value) {
          /* istanbul ignore next */
          console.error(`Hash collision detected for attribute value: "${value}"`)
        }
        else {
          charsSaved += value.length
        }
        return hashKeyString(key)
      }
      return value
    })
    // only include the hash map if it actually saves space
    const hashMapSize = Object.keys(hashMap).length
    return hashMapSize > 0 && charsSaved > hashMapSize * kHashMapEntryOverhead
            ? {...others, values, hashMap}
            : snapshot
  })
  .volatile(self => ({
    strValues: [] as string[],
    numValues: [] as number[],
    changeCount: 0
  }))
  .views(self => {
    const baseMatchNameOrId = self.matchNameOrId
    return {
      matchNameOrId(nameOrId: string | number) {
        return self.id === nameOrId || baseMatchNameOrId(nameOrId)
      }
    }
  })
  .views(self => ({
    // the order implied by the values themselves (undefined if there is no clear evidence)
    inferredDateOrder: cachedFnFactory<DateOrder | undefined>(() => inferDateOrder(self.strValues))
  }))
  .views(self => ({
    get effectiveDateStyle(): DateStyle {
      return self.dateStyle ?? "numeric"
    },
    // evidence from the values beats the stored assumption; without either, numeric dates read month-first
    get dateOrder(): DateOrder {
      // this is a MobX computed value, so like `type` it depends on changeCount to know when the values changed
      void self.changeCount
      return self.inferredDateOrder() ?? self.assumedDateOrder ?? "mdy"
    }
  }))
  .volatile(() => ({
    // memoized results of formulaDateValue for each date order; cleared whenever the values change
    formulaDateCaches: { mdy: new Map<string, string>(), dmy: new Map<string, string>() }
  }))
  .views(self => ({
    // The ISO form of a value that reads as a date in this attribute's order, otherwise the value unchanged. A value
    // that starts with a numeric date is read as leniently as the table reads it (e.g. "3/4/2026 10:00 GMT"); other
    // text is read strictly, so the built-in parser doesn't turn text like "Room 5" into a date. Values already in
    // CODAP's ISO form are returned as they are.
    formulaDateValue(value: string): string {
      if (isStdISODateString(value)) return value
      const order = self.dateOrder
      const cache = self.formulaDateCaches[order]
      const cached = cache.get(value)
      if (cached != null) return cached
      const date = parseDate(value, hasNumericDatePrefix(value), order)
      const result = date && isFinite(date.getTime()) ? formatStdISODateString(date) : value
      cache.set(value, result)
      return result
    }
  }))
  .views(self => ({
    importValue(value: IValueType) {
      // may eventually want to do something more sophisticated here, like convert
      // numeric values using an attribute-specific number of decimal places
      return importValueToString(value)
    },
    get isNumeric() {
      // Values live in a volatile array whose contents aren't observable, so like `length` and
      // `type` this depends on changeCount to know when they've changed.
      void self.changeCount
      // An attribute is considered numeric if any of its values is a number.
      return self.numValues.some(value => !isNaN(value))
    },
    toNumeric(value: string) {
      if (value == null || value === "") return NaN
      if (self.userType === "numeric") return extractNumeric(value) ?? NaN
      return Number(value)
    },
    // Returns the numeric precision for display/formatting. Defaults to kDefaultNumPrecision
    // for numeric attributes when no explicit precision has been stored.
    get numPrecision() {
      return typeof self.precision === "number"
        ? self.precision
        : self.userType === "numeric" ? kDefaultNumPrecision : undefined
    },
    // Returns the date precision (e.g. "year", "month") if one has been stored.
    get datePrecision() {
      return typeof self.precision === "string" ? self.precision : undefined
    },
    // Returns the effective precision regardless of type — numeric (with default) or date.
    // Use this when you need a single precision value without knowing the attribute type,
    // e.g. for UI display or v2 export.
    get effectivePrecision(): number | DatePrecision | undefined {
      return typeof self.precision === "number"
        ? self.precision
        : typeof self.precision === "string"
          ? self.precision
          : self.userType === "numeric" ? kDefaultNumPrecision : undefined
    },
    isInferredNumericType: cachedFnFactory<boolean>(() => {
      let numCount = 0
      const isEveryValueNumericOrEmpty = self.strValues.every((strValue, index) => {
        if (strValue == null || strValue === "") return true
        if (isFinite(self.numValues[index])) {
          ++numCount
          return true
        }
        return false
      })
      return numCount > 0 && isEveryValueNumericOrEmpty
    }),
    // tracks whether every non-empty value could be a year (1000-2999)
    isInferredYearType: cachedFnFactory<boolean>(() => {
      let potentialYearCount = 0
      const isEveryValuePotentialYearOrEmpty = self.strValues.every((strValue, index) => {
        if (strValue == null || strValue === "") return true
        const num = self.numValues[index]
        if (isFinite(num) && Number.isInteger(num) && 1000 <= num && num < 3000) {
          ++potentialYearCount
          return true
        }
        return false
      })
      return potentialYearCount > 0 && isEveryValuePotentialYearOrEmpty
    }),
    isInferredColorType: cachedFnFactory<boolean>(() => {
      let colorCount = 0
      const isEveryValueColorOrEmpty = self.strValues.every((strValue, index) => {
        if (strValue == null || strValue === "") return true
        if (parseColor(strValue)) {
          ++colorCount
          return true
        }
        return false
      })
      return colorCount > 0 && isEveryValueColorOrEmpty
    }),
    // A numeric date that reads as a date in either order counts, so a value that doesn't fit the column's
    // order leaves it a date column (where that value is shown in quotes). The type doesn't depend on the order.
    isInferredDateType: cachedFnFactory<boolean>(() => {
      let dateCount = 0
      const isEveryValueDateOrEmpty = self.strValues.every((strValue, index) => {
        if (strValue == null || strValue === "") return true
        if (isNumericDateString(strValue) || isDateString(strValue)) {
          ++dateCount
          return true
        }
        return false
      })
      return dateCount > 0 && isEveryValueDateOrEmpty
    }),
    isInferredBoundaryType: cachedFnFactory<boolean>(() => {
      let boundaryCount = 0
      const isEveryValueBoundaryOrEmpty = self.strValues.every((strValue, index) => {
        if (strValue == null || strValue === "") return true
        if (isBoundaryString(strValue)) {
          ++boundaryCount
          return true
        }
        return false
      })
      return boundaryCount > 0 && isEveryValueBoundaryOrEmpty
    }),
    get hasFormula() {
      return !!self.formula && !self.formula.empty
    },
    get hasValidFormula() {
      return !!self.formula?.valid
    },
    get shouldSerializeValues() {
      return !this.hasFormula
    },
    get cid() {
      return self._cid ?? self.id
    }
  }))
  .actions(self => ({
    incChangeCount() {
      self.isInferredNumericType.invalidate()
      self.isInferredYearType.invalidate()
      self.isInferredColorType.invalidate()
      self.isInferredBoundaryType.invalidate()
      self.inferredDateOrder.invalidate()
      self.isInferredDateType.invalidate()
      self.formulaDateCaches.mdy.clear()
      self.formulaDateCaches.dmy.clear()
      ++self.changeCount
    },
    setCid(cid?: string) {
      self._cid = cid
    },
    updateNumValues() {
      // cache the numeric conversion of each value in volatile `numValues`
      self.numValues = self.strValues.map(v => self.toNumeric(v))
      self.isInferredNumericType.invalidate()
      self.isInferredYearType.invalidate()
    }
  }))
  .volatile(self => ({
    // This in a volatile section instead of an action section so that when it is called by afterCreate it doesn't
    // show up as a change in the history. Changes made in afterCreate directly are ignored by the history system.
    initializeVolatileState() {
      // frozen properties are not modifiable in development (because MST freezes them with Object.freeze),
      // so we copy the data to volatile properties during runtime. Clients must call prepareSnapshot() before
      // and completeSnapshot() after serialization for this to work under these conditions. MST doesn't
      // actually freeze the values in production, so prepareSnapshot()/completeSnapshot() are NOPs in production.
      if (isDevelopment()) {
        // copy the frozen values into volatile `strValues`
        self.strValues = [...(self.values || [])]
        // clear frozen `values` so clients aren't tempted to access them and
        // so we're not maintaining a triplicate copy of the data in memory.
        self.values = undefined
      }
      else {
        // in production mode, `strValues` can share the `values` array since it isn't frozen
        if (!self.values) self.values = []
        self.strValues = self.values
      }

      // Update the numeric values cache
      self.updateNumValues()

      // NOTE: we don't need to increment changeCount here. We are replacing the entire value
      // of strValues. And the volatile object itself is observable (but by default not its contents). So
      // any view that is reading strValues will be updated.
    },

    // Write a computed/formula value directly to the volatile arrays without MST action overhead.
    // Formula values are deterministic and recomputable, so they don't need undo/redo tracking
    // or MST action middleware. Callers must call incChangeCount() once after all values are set.
    setComputedValue(index: number, value: IValueType) {
      if (index >= 0 && index < self.strValues.length) {
        if (typeof value === "number") {
          self.strValues[index] = value.toString()
          self.numValues[index] = value
        } else if (typeof value === "string") {
          const trimmedValue = value.trim()
          self.strValues[index] = trimmedValue
          self.numValues[index] = self.toNumeric(trimmedValue)
        } else {
          self.strValues[index] = self.importValue(value)
          self.numValues[index] = self.toNumeric(self.strValues[index])
        }
      }
    },

    // Batch version of setComputedValue. Writes multiple computed/formula values directly to the
    // volatile arrays without MST action overhead and calls incChangeCount() once at the end.
    setComputedValues(indices: number[], values: IValueType[]) {
      const length = Math.min(indices.length, values.length)
      for (let i = 0; i < length; i++) {
        this.setComputedValue(indices[i], values[i])
      }
      self.incChangeCount()
    }

  }))
  .actions(self => ({
    afterCreate() {
      self.initializeVolatileState()
      addDisposer(self, reaction(
        () => self.userType === "numeric",
        () => self.updateNumValues(),
        { name: "Attribute.userType.reaction" })
      )
    },
    // should be called before retrieving snapshot (i.e. before serialization)
    prepareSnapshot() {
      if (isDevelopment() && self.shouldSerializeValues) {
        // In development, values is undefined (see .afterCreate()). If the attribute values should be serialized
        // (no formula), we need to temporarily update it to the current values.
        withoutUndo({ noDirty: true, suppressWarning: true })
        self.values = [...self.strValues]
      }
      if (isProduction() && !self.shouldSerializeValues) {
        // In development, values is set to the volatile strValues (see .afterCreate()). If the attribute values should
        // NOT be serialized (non-empty formula) we need to temporarily set it to undefined.
        withoutUndo({ noDirty: true, suppressWarning: true })
        self.values = undefined
      }
    },
    // should be called after retrieving snapshot (i.e. after serialization)
    completeSnapshot() {
      if (isDevelopment() && self.shouldSerializeValues) {
        // values should be set back to undefined in development mode.
        withoutUndo({ noDirty: true, suppressWarning: true })
        self.values = undefined
      }
      if (isProduction() && !self.shouldSerializeValues) {
        // values should be set back to the volatile strValues in production mode.
        withoutUndo({ noDirty: true, suppressWarning: true })
        self.values = self.strValues
      }
    },
    afterApplySnapshot() {
      self.initializeVolatileState()
      // the values may have changed, so invalidate the inferred types and date order and notify observers
      self.incChangeCount()
    }
  }))
  .views(self => ({
    /**
     * Returns a value typed where no stored text was in view (a new case, an empty cell), so written in the display
     * order, rewritten in the order this attribute reads numeric dates in when the two differ. Other values are
     * returned unchanged.
     */
    typedValueInAttributeOrder(value: string) {
      const displayOrder = getDisplayDateOrder()
      const order = this.orderForTypedDates
      return order === displayOrder ? value : reorderNumericDate(value, displayOrder, order) ?? value
    },
    // The order numeric dates typed into this attribute are read in: its current order once it has an assumption
    // or holds numeric dates, otherwise the display order, which typing one records (see assumeDateOrderFor).
    get orderForTypedDates(): DateOrder {
      const hasOrder = !!self.assumedDateOrder || self.strValues.some(value => isNumericDateValue(value))
      return hasOrder ? self.dateOrder : getDisplayDateOrder()
    },
    get length() {
      self.changeCount  // eslint-disable-line @typescript-eslint/no-unused-expressions
      return self.strValues.length
    },
    get type() {
      return self.userType ?? this.inferredType
    },
    // the type the values imply, ignoring any type the user set (the attribute's name can still make it a boundary)
    get inferredType(): AttributeType | undefined {
      self.changeCount  // eslint-disable-line @typescript-eslint/no-unused-expressions
      if (this.length === 0) return

      // Only infer numeric if all non-empty values are numeric (CODAP2). With the numeric type set, the numeric
      // values come from extractNumeric, which reads "2024-05-01" as 2024, so the inference reads the text instead.
      const isNumeric = self.userType === "numeric"
        ? self.strValues.some(value => value !== "") &&
          self.strValues.every(value => value === "" || isFinite(Number(value)))
        : self.isInferredNumericType()
      if (isNumeric) return "numeric"

      // only infer date if all non-empty values are dates
      if (self.isInferredDateType()) return "date"

      // only infer color if all non-empty values are strict colors
      if (self.isInferredColorType()) return "color"

      // only infer boundary if all non-empty values are boundaries or if the attribute has a special name
      if (kPolygonNames.includes(self.title) || self.isInferredBoundaryType()) {
        return "boundary"
      }

      return "categorical"
    },
    value(index: number) {
      const numValue = self.numValues[index]
      return !isNaN(numValue) ? numValue : self.strValues[index]
    },
    isValueNumeric(index: number) {
      return !isNaN(self.numValues[index])
    },
    numValue(index: number) {
      return self.numValues[index]
    },
    strValue(index: number) {
      return self.strValues[index]
    },
    boolean(index: number) {
      return ["true", "yes"].includes(self.strValues[index].toLowerCase()) ||
        (!isNaN(this.numValue(index)) ? this.numValue(index) !== 0 : false)
    },
    derive(name?: string) {
      return {id: self.id, name: name || self.name, values: []}
    }
  }))
  .actions(self => ({
    setName(newName: string) {
      self.name = newName.trim()
    },
    setUnits(units?: string) {
      self.units = units
    },
    setDescription(description?: string) {
      self.description = description
    },
    setDateStyle(style?: DateStyle) {
      self.dateStyle = storedDateStyle(style)
    },
    setAssumedDateOrder(order?: DateOrder) {
      self.assumedDateOrder = order
    },
    /**
     * Records the order assumed for numeric dates about to be added, if the attribute has no assumption yet:
     * the order the attribute already reads in if it holds numeric dates, otherwise the display order.
     * Returns the recorded order, or undefined if nothing was recorded.
     */
    assumeDateOrderFor(newValues: readonly unknown[]): DateOrder | undefined {
      if (self.assumedDateOrder) return
      if (!newValues.some(value => typeof value === "string" && isNumericDateValue(value))) return
      const order = self.orderForTypedDates
      self.assumedDateOrder = order
      return order
    },
    setUserType(type?: AttributeType) {
      self.userType = type
    },
    // setUserFormat(precision: string) {
    //   self.userFormat = `.${precision}~f`
    // },
    // Sets the stored precision. Pass undefined to clear and revert to the default
    // (e.g. kDefaultNumPrecision for numeric attributes via the numPrecision accessor).
    setPrecision(precision?: number | DatePrecision) {
      self.precision = precision
    },
    clearFormula() {
      self.formula = undefined
    },
    setDisplayExpression(displayFormula: string) {
      if (displayFormula) {
        if (!self.formula) {
          self.formula = Formula.create({display: displayFormula})
        } else {
          self.formula.setDisplayExpression(displayFormula)
        }
      } else {
        this.clearFormula()
      }
    },
    addValue(value: IValueType = "", beforeIndex?: number) {
      const strValue = self.importValue(value)
      const numValue = self.toNumeric(strValue)
      if ((beforeIndex != null) && (beforeIndex < self.strValues.length)) {
        self.strValues.splice(beforeIndex, 0, strValue)
        self.numValues.splice(beforeIndex, 0, numValue)
      } else {
        self.strValues.push(strValue)
        self.numValues.push(numValue)
      }
      self.incChangeCount()
    },
    addValues(values: IValueType[], beforeIndex?: number) {
      const strValues = values.map(v => self.importValue(v))
      const numValues = strValues.map(s => self.toNumeric(s))
      if ((beforeIndex != null) && (beforeIndex < self.strValues.length)) {
        self.strValues.splice(beforeIndex, 0, ...strValues)
        self.numValues.splice(beforeIndex, 0, ...numValues)
      } else {
        self.strValues.push(...strValues)
        self.numValues.push(...numValues)
      }
      self.incChangeCount()
    },
    setValue(index: number, value: IValueType, options?: ISetValueOptions) {
      if ((index >= 0) && (index < self.strValues.length)) {
        if (typeof value === "string") {
          const trimmedValue = value.trim()
          self.strValues[index] = trimmedValue
          self.numValues[index] = self.toNumeric(trimmedValue)
        } else if (typeof value === "number") {
          self.strValues[index] = value.toString()
          self.numValues[index] = value
        } else {
          self.strValues[index] = self.importValue(value)
          self.numValues[index] = self.toNumeric(self.strValues[index])
        }
        if (!options?.noInvalidate) self.incChangeCount()
      }
    },
    setValues(indices: number[], values: IValueType[]) {
      const length = indices.length <= values.length ? indices.length : values.length
      for (let i = 0; i < length; ++i) {
        const index = indices[i]
        if ((index >= 0) && (index < self.strValues.length)) {
          self.strValues[index] = self.importValue(values[i])
          self.numValues[index] = self.toNumeric(self.strValues[index])
        }
      }
      self.incChangeCount()
    },
    // Grows in place rather than building a replacement array. Appending items calls this for
    // every attribute, so reallocating would make each append cost the full attribute length.
    // Growing in place also keeps `strValues` and `values` the same array in production, where
    // they're shared (in development `values` is frozen and cleared during initialization).
    // Because the arrays are volatile, mutating their contents is not itself observable — only
    // changeCount is — so growing them has to report the change explicitly. Note that growth is
    // therefore visible only to views that read changeCount, as `length`, `type` and `isNumeric`
    // do; the per-index accessors don't, and so don't react to it.
    setLength(length: number) {
      const didGrow = self.strValues.length < length || self.numValues.length < length
      for (let i = self.strValues.length; i < length; ++i) {
        self.strValues.push("")
      }
      for (let i = self.numValues.length; i < length; ++i) {
        self.numValues.push(NaN)
      }
      if (didGrow) self.incChangeCount()
    },
    removeValues(index: number, count = 1) {
      if ((index != null) && (index < self.strValues.length) && (count > 0)) {
        self.strValues.splice(index, count)
        self.numValues.splice(index, count)
        self.incChangeCount()
      }
    },
    // order the values of the attribute according to the provided indices
    orderValues(indices: number[]) {
      const _strValues = self.strValues.slice()
      const _numValues = self.numValues.slice()
      for (let i = 0; i < _strValues.length; ++i) {
        self.strValues[i] = _strValues[indices[i]]
        self.numValues[i] = _numValues[indices[i]]
      }
      self.incChangeCount()
    },
    clearValues() {
      for (let i = self.strValues.length - 1; i >= 0; --i) {
        self.strValues[i] = ""
        self.numValues[i] = self.toNumeric(self.strValues[i])
      }
      self.incChangeCount()
    }
  }))
  .actions(applyModelChange)

export interface IAttribute extends Instance<typeof Attribute> {
}

export interface IAttributeSnapshot extends SnapshotIn<typeof Attribute> {
}

export interface IAttributeWithFormula extends IAttribute {
  formula: IFormula
}

export function isFormulaAttr(attr?: IAttribute): attr is IAttributeWithFormula {
  return !!attr?.hasFormula
}

export function isValidFormulaAttr(attr?: IAttribute): attr is IAttributeWithFormula {
  return !!attr?.hasValidFormula
}
