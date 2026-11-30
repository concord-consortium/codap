import { TreeCursor } from "@lezer/common"
import { parse, isFunctionNode } from "mathjs/number"
import type { MathNode } from "mathjs"
import { DisplayNameMap, CanonicalNameMap } from "../formula-types"
import { typedFnRegistry } from "../functions/math"
import { parser } from "../lezer/parser"
import { isCanonicalName, safeSymbolName } from "./name-mapping-utils"
import { isConstantStringNode, isNonFunctionSymbolNode } from "./mathjs-utils"
import {
  escapeBacktickString, escapeDoubleQuoteString, escapeSingleQuoteString, unescapeBacktickString
} from "./string-utils"

export const safeSymbolNameFromDisplayFormula = (name: string) =>
  // Replace escaped backslash and backticks in user-generated string with a single character, so they're not replaced
  // by two underscores by safeSymbolName.
  safeSymbolName(unescapeBacktickString(name))

export const makeDisplayNamesSafe = (formula: string) => {
  // Names between `` are symbols that require special processing, as otherwise they could not be parsed by Mathjs,
  // eg. names with spaces or names that start with a number. Also, it's necessary to ignore escaped backticks.
  //
  // We scan linearly rather than using a regex with a negative lookbehind (`(?<!\\)`), because JavaScriptCore
  // (Safari < 16.4, including the system WebKit on iPad Air 2 / mini 4) throws a SyntaxError on lookbehind, which
  // crashes the formula engine on load. The scanner is also faster (no backtracking) and more correct than the
  // one-char lookbehind: an escaped backslash (`\\`) followed by a backtick correctly opens a delimited name,
  // whereas the lookbehind treated that backtick as escaped and left the name unprocessed.
  let result = ""
  let i = 0
  while (i < formula.length) {
    const char = formula[i]
    // Outside a delimited name, copy escape pairs (e.g. \\ or \`) untouched so the second char can't open a name.
    if (char === "\\" && i + 1 < formula.length) {
      result += char + formula[i + 1]
      i += 2
      continue
    }
    if (char === "`") {
      // Scan ahead for the matching unescaped closing backtick, copying escape pairs as part of the name.
      let inner = ""
      let j = i + 1
      let closed = false
      while (j < formula.length) {
        const innerChar = formula[j]
        if (innerChar === "\\" && j + 1 < formula.length) {
          inner += innerChar + formula[j + 1]
          j += 2
          continue
        }
        if (innerChar === "`") {
          closed = true
          break
        }
        inner += innerChar
        j += 1
      }
      // Only replace a non-empty, properly terminated name; otherwise emit the backtick unchanged.
      if (closed && inner.length > 0) {
        result += safeSymbolNameFromDisplayFormula(inner)
        i = j + 1
        continue
      }
    }
    result += char
    i += 1
  }
  return result
}

interface IReplacement {
  level?: "symbol" | "expression"
  from: number
  to: number
  replacement: string
}

type CustomizationFn = (formula: string, cursor: TreeCursor) => Maybe<IReplacement>

const customizations: Record<string, CustomizationFn> = {
  ArithOp: (formula, cursor) => {
    const nodeText = formula.substring(cursor.from, cursor.to)
    const replaceMap: Record<string, string> = {
      "×": "*",
      "÷": "/",
      "%": " mod "
    }
    const replacement = replaceMap[nodeText]
    return replacement ? { from: cursor.from, to: cursor.to, replacement } : undefined
  },
  BlockComment: (formula, cursor) => {
    // replace comments with a single space
    return { from: cursor.from, to: cursor.to, replacement: " " }
  },
  CompareOp: (formula, cursor) => {
    const nodeText = formula.substring(cursor.from, cursor.to)
    const replaceMap: Record<string, string> = {
      "=": "==",
      "≠": "!=",
      "≤": "<=",
      "≥": ">="
    }
    const replacement = replaceMap[nodeText]
    return replacement ? { from: cursor.from, to: cursor.to, replacement } : undefined
  },
  // replace ternary operator with if() function
  ConditionalExpression: (formula, cursor) => {
    // Move to the first child: condition
    if (!cursor.firstChild()) return undefined
    const conditionFrom = cursor.from
    const conditionTo = cursor.to
    const conditionText = formula.substring(conditionFrom, conditionTo)

    // Move to '?'
    if (!cursor.nextSibling()) return undefined
    // Move to true branch
    if (!cursor.nextSibling()) return undefined
    const trueFrom = cursor.from
    const trueTo = cursor.to
    const trueText = formula.substring(trueFrom, trueTo)

    // Move to ':'
    if (!cursor.nextSibling()) return undefined
    // Move to false branch
    if (!cursor.nextSibling()) return undefined
    const falseFrom = cursor.from
    const falseTo = cursor.to
    const falseText = formula.substring(falseFrom, falseTo)

    // Move back to parent node (the ConditionalExpression)
    cursor.parent()

    // Replace the entire ternary with if(condition, trueValue, falseValue)
    return {
      level: "expression",
      from: cursor.from,
      to: cursor.to,
      replacement: `if(${conditionText}, ${trueText}, ${falseText})`
    }
  },
  LineComment: (formula, cursor) => {
    // replace comments with a single space
    return { from: cursor.from, to: cursor.to, replacement: " " }
  },
  LogicOp: (formula, cursor) => {
    const nodeText = formula.substring(cursor.from, cursor.to)
    const replaceMap: Record<string, string> = {
      "&": " and ",
      "AND": "and",
      "|": " or ",
      "OR": "or",
      "XOR": "xor",
      "NOT": "not",
      // the grammar only matches ! as a prefix operator, so != is unaffected
      "!": " not "
    }
    const replacement = replaceMap[nodeText]
    return replacement ? { from: cursor.from, to: cursor.to, replacement } : undefined
  },
  VariableName: (formula, cursor) => {
    const nodeText = formula.substring(cursor.from, cursor.to)
    const replaceMap: Record<string, string> = {
      "π": "pi",
      "∞": "Infinity"
    }
    const replacement = replaceMap[nodeText]
    return replacement ? { from: cursor.from, to: cursor.to, replacement } : undefined
  }
}

const parseFormulaForReplacements = (formula: string) => {
  const expressionReplacements: IReplacement[] = []
  const symbolReplacements: IReplacement[] = []
  // use lezer parser to parse the formula for canonicalization
  const tree = parser.parse(formula)
  let hasNext = tree != null
  // identify required string replacements
  for (let cursor = tree.cursor(); hasNext; hasNext = cursor.next()) {
    const replacement = customizations[cursor.type.name]?.(formula, cursor)
    if (replacement?.level === "expression") expressionReplacements.push(replacement)
    else if (replacement) symbolReplacements.push(replacement)
  }
  return [expressionReplacements, symbolReplacements]
}

export const customizeDisplayFormula = (formula: string) => {
  let [expressionReplacements, symbolReplacements] = parseFormulaForReplacements(formula)
  // Expression-level replacements, e.g., ternary operators, are applied iteratively until no more replacements
  // remain. We have to re-parse the formula after each replacement because the indices will change.
  while (expressionReplacements.length > 0) {
    // apply replacements large-to-small, to handle nested ternary operators correctly
    const maxReplacement = expressionReplacements.reduce((max, curr) => {
      return (curr.to - curr.from > max.to - max.from ? curr : max)
    }, expressionReplacements[0])

    const { from, to, replacement } = maxReplacement
    formula = formula.substring(0, from) + replacement + formula.substring(to)
    // re-parse after replacing the expression
    ;[expressionReplacements, symbolReplacements] = parseFormulaForReplacements(formula)
  }

  // sort symbol replacements so they are applied back-to-front (they should not overlap)
  symbolReplacements.sort((a, b) => b.to - a.to)
  // apply replacements
  symbolReplacements.forEach(({ from, to, replacement }) => {
    formula = formula.substring(0, from) + replacement + formula.substring(to)
  })
  // replace EOL chars with spaces
  return formula.replace(/[\n\r]+/g, " ")
}

export const preprocessDisplayFormula = (formula: string) => customizeDisplayFormula(makeDisplayNamesSafe(formula))

// Maps user-facing function names to internal canonical names that avoid collisions with mathjs internals.
// For example, "number" collides with mathjs's internal number() used by the parser for numeric conversion.
export const fnDisplayToCanonical: Record<string, string> = { number: "_number_" }
const fnCanonicalToDisplay: Record<string, string> = { _number_: "number" }

// Function replaces all the symbol names typed by user (display names) with the symbol canonical names that
// can be resolved by formula context and do not rely on user-based display names.
export const displayToCanonical = (displayExpression: string, displayNameMap: DisplayNameMap) => {
  const formulaTree = parse(preprocessDisplayFormula(displayExpression))
  const visitNode = (node: MathNode, path: string, parent: MathNode) => {
    if (isNonFunctionSymbolNode(node, parent)) {
      const canonicalName = displayNameMap.localNames[node.name]
      if (canonicalName) {
        node.name = canonicalName
      }
    }
    if (isFunctionNode(node)) {
      const registryKey = fnDisplayToCanonical[node.fn.name] ?? node.fn.name
      // Some functions have special kind of dependencies that need to be canonicalized in a custom way
      // (eg. lookupByIndex, lookupByKey).
      if (typedFnRegistry[registryKey]) {
        typedFnRegistry[registryKey].canonicalize?.(node.args, displayNameMap)
      }
      // Rename function if it needs a canonical alias to avoid mathjs internal collisions
      if (fnDisplayToCanonical[node.fn.name]) {
        node.fn.name = fnDisplayToCanonical[node.fn.name]
      }
    }
  }
  formulaTree.traverse(visitNode)
  return formulaTree.toString()
}

interface IDisplayName {
  from: number
  to: number
  kind: "symbol" | "string" | "ternary"
}

// Finds the names in a display formula, with their positions, in the order mathjs traverses the canonical formula:
// each node before its children, left to right. Names are symbols, function names and string constants. A ternary
// becomes an if() call in the canonical formula, so it's listed too, to pair with that function name.
const getDisplayNames = (formula: string) => {
  const names: IDisplayName[] = []
  const tree = parser.parse(formula)
  let hasNext = tree != null
  for (const cursor = tree.cursor(); hasNext; hasNext = cursor.next()) {
    const { from, to } = cursor
    switch (cursor.type.name) {
      case "VariableName":
      case "FunctionName":
        names.push({ from, to, kind: "symbol" })
        break
      case "String":
        names.push({ from, to, kind: "string" })
        break
      case "ConditionalExpression":
        names.push({ from, to: from, kind: "ternary" })
        break
    }
  }
  return names
}

export const canonicalToDisplay = (canonical: string, originalDisplay: string, canonicalNameMap: CanonicalNameMap) => {
  // Algorithm is as follows:
  // 1. Parse original display formula and get the position of each name that needs to be replaced.
  // 2. Parse canonical formula and get all the names that will replace the original names, in the same order.
  // 3. Replace each name in the original formula at its position.
  // This will guarantee that we maintain white spaces and other formatting in the original formula, and that only
  // names are replaced, not matching text in operators, literals or comments.
  // Note that by names we mean symbols, constants and function names. Function names and constants are necessary, as
  // function names and constants might be identical to the symbol name. E.g. 'mean(mean) + "mean"' is a valid formula
  // if there's attribute called "mean". If we process function names and constants, it'll be handled correctly.
  originalDisplay = makeDisplayNamesSafe(originalDisplay) // so names in backticks become plain symbols
  const getDisplayNameFromSymbol = (name: string) => {
    if (isCanonicalName(name)) {
      if (!canonicalNameMap[name]) {
        // It'll happen when attribute has been deleted and it's no longer available.
        throw new Error("canonicalToDisplay: canonical name not found in canonicalNameMap")
      }
      return canonicalNameMap[name]
    }
    // Not a canonical symbol (e.g. regular string or math symbol like Pi).
    return name
  }
  // Wrap in backticks if it's not a (MathJS) safe symbol name.
  const wrapInBackticksIfNecessary = (name: string) => name !== safeSymbolName(name) ? `\`${name}\`` : name

  const displayNames = getDisplayNames(originalDisplay)
  const newNames: string[] = []
  parse(canonical).traverse((node: MathNode, path: string, parent: MathNode) => {
    // Symbol with nonstandard characters need to be wrapped in backticks, while constants don't (as they're already
    // wrapped in string quotes).
    isNonFunctionSymbolNode(node, parent) && newNames.push(
      wrapInBackticksIfNecessary(escapeBacktickString(getDisplayNameFromSymbol(node.name)))
    )
    isConstantStringNode(node) && newNames.push(getDisplayNameFromSymbol(node.value))
    isFunctionNode(node) && newNames.push(fnCanonicalToDisplay[node.fn.name] ?? node.fn.name)
  })
  if (displayNames.length !== newNames.length) {
    throw new Error("canonicalToDisplay: display and canonical formulas have different names")
  }

  // replace back-to-front, so the positions of the names not yet replaced don't change
  let result = originalDisplay
  for (let i = displayNames.length - 1; i >= 0; --i) {
    const { from, to, kind } = displayNames[i]
    // the if() function name a ternary became has no counterpart in the display formula
    if (kind === "ternary") continue
    let newName = newNames[i]
    if (kind === "string") {
      newName = originalDisplay[from] === "'"
                  ? `'${escapeSingleQuoteString(newName)}'`
                  : `"${escapeDoubleQuoteString(newName)}"`
    }
    result = result.substring(0, from) + newName + result.substring(to)
  }
  return result
}
