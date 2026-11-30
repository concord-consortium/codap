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

// Customizations that change only operators and comments, so a formula has the same names, in the same order,
// before and after them. The ternary operator becomes an if() call and π becomes pi, which add or change names.
const kOperatorCustomizations = ["ArithOp", "BlockComment", "CompareOp", "LineComment", "LogicOp"]

const parseFormulaForReplacements = (formula: string, customizationTypes?: string[]) => {
  const expressionReplacements: IReplacement[] = []
  const symbolReplacements: IReplacement[] = []
  // use lezer parser to parse the formula for canonicalization
  const tree = parser.parse(formula)
  let hasNext = tree != null
  // identify required string replacements
  for (let cursor = tree.cursor(); hasNext; hasNext = cursor.next()) {
    const typeName = cursor.type.name
    if (customizationTypes && !customizationTypes.includes(typeName)) continue
    const replacement = customizations[typeName]?.(formula, cursor)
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

  return applySymbolReplacements(formula, symbolReplacements)
}

const applySymbolReplacements = (formula: string, symbolReplacements: IReplacement[]) => {
  // sort symbol replacements so they are applied back-to-front (they should not overlap)
  symbolReplacements.sort((a, b) => b.to - a.to)
  // apply replacements
  symbolReplacements.forEach(({ from, to, replacement }) => {
    formula = formula.substring(0, from) + replacement + formula.substring(to)
  })
  // replace EOL chars with spaces
  return formula.replace(/[\n\r]+/g, " ")
}

// Converts CODAP's operator spellings, such as `!`, `AND` and `÷`, to mathjs's, so mathjs can parse the formula
// without changing its names.
const customizeDisplayOperators = (formula: string) => {
  const [, symbolReplacements] = parseFormulaForReplacements(formula, kOperatorCustomizations)
  return applySymbolReplacements(formula, symbolReplacements)
}

export const preprocessDisplayFormula = (formula: string) => customizeDisplayFormula(makeDisplayNamesSafe(formula))

// "Names" in formula can refer to symbols, constants or function names. Symbols and function names are easy, nothing
// special to do there. String constants become tricky, as MathJS parser stores only string constant, but it doesn't
// store the string delimiter. So we need to determine the original string delimiter, as it affects necessary escaping.
// It'd be easier if MathJS stored the string delimiter / kind of string constant, but currently it doesn't
// See: https://github.com/josdejong/mathjs/issues/3073#issuecomment-1758267336
export const formulaIndexOf = (formula: string, name: string, isStringConstant: boolean) => {
  if (!isStringConstant) {
    return { stringDelimiter: null, nameIndex: formula.indexOf(name), finalName: name }
  }
  const doubleQuoteString = `"${escapeDoubleQuoteString(name)}"`
  const singleQuoteString = `'${escapeSingleQuoteString(name)}'`
  const dQuoteIndex = formula.indexOf(doubleQuoteString)
  const sQuoteIndex = formula.indexOf(singleQuoteString)

  // We need to check both indices, as formula can contain both "foobar" and 'foobar'. In such case, we need to
  // pick the first one.
  if (dQuoteIndex >= 0 && (sQuoteIndex < 0 || dQuoteIndex < sQuoteIndex)) {
    return { stringDelimiter: '"', nameIndex: dQuoteIndex, finalName: doubleQuoteString }
  }
  if (sQuoteIndex >= 0 && (dQuoteIndex < 0 || sQuoteIndex < dQuoteIndex)) {
    return { stringDelimiter: "'", nameIndex: sQuoteIndex, finalName: singleQuoteString }
  }
  return { stringDelimiter: null, nameIndex: -1, finalName: name }
}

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

export const canonicalToDisplay = (canonical: string, originalDisplay: string, canonicalNameMap: CanonicalNameMap) => {
  // Algorithm is as follows:
  // 1. Parse original display formula and get all the names that need to be replaced.
  // 2. Parse canonical formula and get all the names that will replace the original names.
  // 3. Replace the names in the original formula with the new names, one by one in order.
  // This will guarantee that we maintain white spaces and other formatting in the original formula.
  // Note that by names we mean symbols, constants and function names. Function names and constants are necessary, as
  // function names and constants might be identical to the symbol name. E.g. 'mean(mean) + "mean"' is a valid formula
  // if there's attribute called "mean". If we process function names and constants, it'll be handled correctly.
  originalDisplay = makeDisplayNamesSafe(originalDisplay) // so it can be parsed by MathJS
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

  const namesToReplace: string[] = []
  const newNames: string[] = []
  const isStringConstantNode: boolean[] = []

  // mathjs can't parse CODAP's operator spellings, so the names are found in a copy that uses mathjs's.
  // The replacements are made in the original, which keeps the operators as the user typed them.
  parse(customizeDisplayOperators(originalDisplay)).traverse((node: MathNode, path: string, parent: MathNode) => {
    if (isNonFunctionSymbolNode(node, parent)) {
      namesToReplace.push(node.name)
      isStringConstantNode.push(false)
    }
    if (isConstantStringNode(node)) {
      namesToReplace.push(node.value)
      isStringConstantNode.push(true)
    }
    if (isFunctionNode(node)) {
      namesToReplace.push(node.fn.name)
      isStringConstantNode.push(false)
    }
  })
  parse(canonical).traverse((node: MathNode, path: string, parent: MathNode) => {
    // Symbol with nonstandard characters need to be wrapped in backticks, while constants don't (as they're already
    // wrapped in string quotes).
    isNonFunctionSymbolNode(node, parent) && newNames.push(
      wrapInBackticksIfNecessary(escapeBacktickString(getDisplayNameFromSymbol(node.name)))
    )
    isConstantStringNode(node) && newNames.push(getDisplayNameFromSymbol(node.value))
    isFunctionNode(node) && newNames.push(fnCanonicalToDisplay[node.fn.name] ?? node.fn.name)
  })

  let result = ""
  let formulaToProcess = originalDisplay
  while (newNames.length > 0) {
    const name = namesToReplace.shift()!
    const isStringConstant = isStringConstantNode.shift()!
    const { nameIndex, stringDelimiter, finalName } = formulaIndexOf(formulaToProcess, name, isStringConstant)
    if (nameIndex < 0) {
      throw new Error(`canonicalToDisplay: name ${name} not found in formula`)
    }
    let newName = newNames.shift()!
    if (stringDelimiter === "'") {
      newName = `'${escapeSingleQuoteString(newName)}'`
    }
    if (stringDelimiter === '"') {
      newName = `"${escapeDoubleQuoteString(newName)}"`
    }
    result += formulaToProcess.substring(0, nameIndex) + newName
    formulaToProcess = formulaToProcess.substring(nameIndex + finalName.length)
  }
  return result + formulaToProcess
}
