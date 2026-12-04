import type { MathNode } from "mathjs"
import { getDisplayDateOrder } from "../../../utilities/date-order"
import { checkDate } from "../../../utilities/date-utils"
import { isValueEmpty, isValueNonEmpty } from "../../../utilities/math-utils"
import { FormulaMathJsScope } from "../formula-mathjs-scope"
import { CurrentScope, MathJSPartitionedMap } from "../formula-types"
export { isNumber, isValueNonEmpty } from "../../../utilities/math-utils"

export const UNDEF_RESULT = ""

// Decides which values `count(expression)` counts. Like V2, it counts every non-empty value except boolean false,
// so 0 and strings such as "false" are counted. Unlike V2, it doesn't count NaN, which V3 uses to mark empty values
// and which relational operators return when an operand is empty. Filter arguments use `passesFilter()`.
export const isValueCountable = (value: any) => isValueNonEmpty(value) && value !== false && !Number.isNaN(value)

// Converts a formula value to a boolean for `boolean()`, `if()`, the logical operators, and filter formulas.
// Empty values return undefined so each caller decides how to treat them.
// Deliberate differences from V2, whose `boolean()` and `if()` disagree with each other:
// - "true"/"false" match in any case (V2's `if()` matched only lowercase and uppercase)
// - "0" is false, like the number 0 (V2's `if()` treated it as true)
// - NaN is false, so `if(0/0 < 0, …)` takes the false branch (V2's `boolean()` treated it as true)
// - strings that convert to 0, such as " " and "0.0", are false (V2 treated them as true)
export const toBoolean = (value: any): boolean | undefined => {
  if (isValueEmpty(value)) return undefined
  if (Number.isNaN(value)) return false
  if (value === true || value === false) return value
  if (typeof value === "string") {
    const lowerValue = value.toLowerCase()
    if (lowerValue === "true") return true
    if (lowerValue === "false") return false
  }
  if (typeof value === "object") return true
  return Number(value) !== 0
}

// Decides whether a case passes a filter argument, as in `mean(height, isAdult)`, or a filter formula.
// Empty values don't pass.
export const passesFilter = (value: any) => toBoolean(value) ?? false

export const
equal = (a: any, b: any): boolean => {
  // Date objects are compared numerically as seconds
    const [isADate, aDate] = checkDate(a, getDisplayDateOrder())
    const [isBDate, bDate] = checkDate(b, getDisplayDateOrder())
    if (isADate) a = aDate.valueOf() / 1000
    if (isBDate) b = bDate.valueOf() / 1000
  // Checks below might seem redundant once the data set cases start using typed values, but they are not.
  // Note that user might still compare a string with a number unintentionally, and it makes sense to try to cast
  // values when possible, so that the comparison can be performed without forcing users to think about types.
  // Also, there's more ifs than needed, but it lets us avoid unnecessary casts.
  if (typeof a === "boolean" && typeof b !== "boolean") {
    return a === (b === "true")
  }
  if (typeof a !== "boolean" && typeof b === "boolean") {
    return (a === "true") === b
  }
  if (typeof a === "number" && typeof b !== "number") {
    return a === Number(b)
  }
  if (typeof a !== "number" && typeof b === "number") {
    return Number(a) === b
  }
  return a === b
}

export const evaluateNode = (node: MathNode, scope?: FormulaMathJsScope) => {
  return node.compile().evaluate(scope)
}

// This function is used to get the root scope (an instance of our FormulaMathJSScope) within custom MathJS functions.
// When the formula expression is executed, the initially passed scope can be wrapped in MathJS's PartitionedMap, which
// is used to store temporary values. This function retrieves the root scope from the PartitionedMap.
// This approach has been recommended by the MathJS maintainer. For more details, see:
// https://github.com/josdejong/mathjs/pull/3150#issuecomment-2248101774
export const getRootScope = (currentScope: CurrentScope): FormulaMathJsScope => {
  return isPartitionedMap(currentScope) ? getRootScope(currentScope.a) : currentScope
}

export const isPartitionedMap = (map: any): map is MathJSPartitionedMap => {
  // We could also check isMap(map.a), but that makes tests and mocking more difficult.
  // The current check is probably specific enough to be safe.
  return map && typeof map.a === "object" && isMap(map.b)
}

export const isMap = (map: any) => {
  const requiredMapMethods = ['get', 'set', 'has', 'delete', 'entries']
  return map && typeof map === 'object' && requiredMapMethods.every(method => typeof map[method] === 'function')
}
