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

interface ICustomizeOptions {
  // the customizations to apply; all of them by default
  customizationTypes?: string[]
  // the function a ternary becomes
  ternaryFunctionName?: string
}

// the map's own entry for the text, so that a name such as toString or constructor isn't replaced with the
// method Object.prototype gives it
const ownReplacement = (replaceMap: Record<string, string>, nodeText: string) =>
  Object.prototype.hasOwnProperty.call(replaceMap, nodeText) ? replaceMap[nodeText] : undefined

type CustomizationFn = (formula: string, cursor: TreeCursor, options: ICustomizeOptions) => Maybe<IReplacement>

const customizations: Record<string, CustomizationFn> = {
  ArithOp: (formula, cursor) => {
    const nodeText = formula.substring(cursor.from, cursor.to)
    const replaceMap: Record<string, string> = {
      "×": "*",
      "÷": "/",
      "%": " mod "
    }
    const replacement = ownReplacement(replaceMap, nodeText)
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
    const replacement = ownReplacement(replaceMap, nodeText)
    return replacement ? { from: cursor.from, to: cursor.to, replacement } : undefined
  },
  // replace ternary operator with if() function
  ConditionalExpression: (formula, cursor, { ternaryFunctionName = "if" }) => {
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
      replacement: `${ternaryFunctionName}(${conditionText}, ${trueText}, ${falseText})`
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
      // != is a CompareOp token of its own, so it's unaffected
      "!": " not "
    }
    const replacement = ownReplacement(replaceMap, nodeText)
    return replacement ? { from: cursor.from, to: cursor.to, replacement } : undefined
  },
  VariableName: (formula, cursor) => {
    const nodeText = formula.substring(cursor.from, cursor.to)
    const replaceMap: Record<string, string> = {
      "π": "pi",
      "∞": "Infinity"
    }
    const replacement = ownReplacement(replaceMap, nodeText)
    return replacement ? { from: cursor.from, to: cursor.to, replacement } : undefined
  }
}

const parseFormulaForReplacements = (formula: string, options: ICustomizeOptions) => {
  const { customizationTypes } = options
  const expressionReplacements: IReplacement[] = []
  const symbolReplacements: IReplacement[] = []
  // use lezer parser to parse the formula for canonicalization
  const tree = parser.parse(formula)
  let hasNext = tree != null
  // identify required string replacements
  for (let cursor = tree.cursor(); hasNext; hasNext = cursor.next()) {
    const typeName = cursor.type.name
    if (customizationTypes && !customizationTypes.includes(typeName)) continue
    const replacement = customizations[typeName]?.(formula, cursor, options)
    if (replacement?.level === "expression") expressionReplacements.push(replacement)
    else if (replacement) symbolReplacements.push(replacement)
  }
  return [expressionReplacements, symbolReplacements]
}

export const customizeDisplayFormula = (formula: string, options: ICustomizeOptions = {}) => {
  let [expressionReplacements, symbolReplacements] = parseFormulaForReplacements(formula, options)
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
    ;[expressionReplacements, symbolReplacements] = parseFormulaForReplacements(formula, options)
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

// Stands in for the if() call a ternary becomes, so it can't be confused with an if() the user typed
const kTernaryFunctionName = "__ternary__"

// Customizes a display formula so mathjs can parse it without changing its names: operators and comments are
// customized and ternaries become kTernaryFunctionName calls, but π doesn't become pi.
const customizeDisplayFormulaForNames = (formula: string) => customizeDisplayFormula(formula, {
  customizationTypes: ["ArithOp", "BlockComment", "CompareOp", "ConditionalExpression", "LineComment", "LogicOp"],
  ternaryFunctionName: kTernaryFunctionName
})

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

interface IFormulaToken {
  from: number
  to: number
  kind: "identifier" | "string"
}

const kTokenRegex = new RegExp([
  /\/\*[\s\S]*?(?:\*\/|$)/.source,          // block comment, to the end of the formula if unterminated
  /\/\/[^\n]*/.source,                      // line comment
  /"(?:[^"\\]|\\[\s\S])*"?/.source,         // double-quoted string, to the end of the formula if unterminated
  /'(?:[^'\\]|\\[\s\S])*'?/.source,         // single-quoted string, to the end of the formula if unterminated
  // hexadecimal, binary or octal number, with an optional fraction and word size, as in 0x1.8 or 0xFFi8.
  // mathjs reads an uppercase prefix, as in 0B101, as 0 times a name.
  /0(?:x[\da-fA-F]+(?:\.[\da-fA-F]*)?|b[01]+(?:\.[01]*)?|o[0-7]+(?:\.[0-7]*)?)(?:i\d+)?/.source,
  /(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/.source, // decimal number
  /[\p{L}_$][\p{L}\p{N}_$]*/u.source        // identifier
].join("|"), "gu")

// Finds the identifiers and string literals in a formula, which are the only text a rename replaces. Text inside
// comments and numbers is skipped. This doesn't use the formula grammar, which rejects some syntax mathjs accepts,
// such as implicit multiplication.
const tokenizeFormula = (formula: string) => {
  const tokens: IFormulaToken[] = []
  for (const match of formula.matchAll(kTokenRegex)) {
    const text = match[0]
    const from = match.index ?? 0
    const to = from + text.length
    if (text[0] === '"' || text[0] === "'") tokens.push({ from, to, kind: "string" })
    else if (/^[\p{L}_$]/u.test(text)) tokens.push({ from, to, kind: "identifier" })
  }
  return tokens
}

interface IFormulaName {
  kind: "symbol" | "function" | "string" | "ternary"
  name: string
}

// Lists the names in a formula in mathjs traversal order: symbols, function names and string constants
const getFormulaNames = (formula: string) => {
  const names: IFormulaName[] = []
  parse(formula).traverse((node: MathNode, path: string, parent: MathNode) => {
    if (isNonFunctionSymbolNode(node, parent)) names.push({ kind: "symbol", name: node.name })
    if (isConstantStringNode(node)) names.push({ kind: "string", name: node.value })
    if (isFunctionNode(node)) {
      names.push({ kind: node.fn.name === kTernaryFunctionName ? "ternary" : "function", name: node.fn.name })
    }
  })
  return names
}

export const canonicalToDisplay = (canonical: string, originalDisplay: string, canonicalNameMap: CanonicalNameMap) => {
  // Algorithm is as follows:
  // 1. List the names in the original display formula and in the canonical formula. Both lists come from mathjs,
  //    so they pair up one to one, in order.
  // 2. Find each display name in the original text: it's the next identifier or string literal token that matches.
  //    Operator words, constants, comments and numbers are never names, so they're skipped.
  // 3. Replace each name that refers to an attribute, data set or global value with its current display name.
  // This keeps the rest of the formula, including white space, operators and string escapes, as the user typed it.
  originalDisplay = makeDisplayNamesSafe(originalDisplay) // so names in backticks become plain symbols
  const getDisplayNameFromSymbol = (name: string) => {
    if (!canonicalNameMap[name]) {
      // It'll happen when attribute has been deleted and it's no longer available.
      throw new Error("canonicalToDisplay: canonical name not found in canonicalNameMap")
    }
    return canonicalNameMap[name]
  }
  // Wrap in backticks if it's not a (MathJS) safe symbol name.
  const wrapInBackticksIfNecessary = (name: string) => name !== safeSymbolName(name) ? `\`${name}\`` : name

  // mathjs can't parse CODAP's operator spellings or nested ternaries, so the names are listed from a customized copy
  const displayNames = getFormulaNames(customizeDisplayFormulaForNames(originalDisplay))
  const canonicalNames = getFormulaNames(canonical)
  if (displayNames.length !== canonicalNames.length) {
    throw new Error("canonicalToDisplay: display and canonical formulas have different numbers of names")
  }

  const tokens = tokenizeFormula(originalDisplay)
  let tokenIndex = 0
  const findNextToken = (kind: IFormulaToken["kind"], text?: string) => {
    while (tokenIndex < tokens.length) {
      const token = tokens[tokenIndex++]
      if (token.kind === kind && (text == null || originalDisplay.substring(token.from, token.to) === text)) {
        return token
      }
    }
    throw new Error(`canonicalToDisplay: ${text ?? "string"} not found in formula`)
  }

  const replacements: Array<{ from: number, to: number, text: string }> = []
  displayNames.forEach((displayName, i) => {
    const { kind, name } = canonicalNames[i]
    const isRenamed = kind !== "function" && isCanonicalName(name)
    // A ternary pairs with the if() call it became, which has no counterpart in the display text. Function names
    // and strings that don't refer to attributes or data sets must be the same in both formulas. Other symbols
    // can differ, e.g. π becomes pi.
    const isSame = displayName.kind === "ternary"
                    ? kind === "function" && name === "if"
                    : displayName.kind === kind && (kind === "symbol" || isRenamed ||
                      displayName.name === (kind === "function" ? fnCanonicalToDisplay[name] ?? name : name))
    if (!isSame) {
      throw new Error("canonicalToDisplay: display and canonical formulas have different names")
    }
    if (displayName.kind === "ternary") return
    const token = kind === "string" ? findNextToken("string") : findNextToken("identifier", displayName.name)
    if (!isRenamed) return
    const newName = getDisplayNameFromSymbol(name)
    const isSingleQuoted = originalDisplay[token.from] === "'"
    const text = kind === "symbol"
                  ? wrapInBackticksIfNecessary(escapeBacktickString(newName))
                  : isSingleQuoted ? `'${escapeSingleQuoteString(newName)}'` : `"${escapeDoubleQuoteString(newName)}"`
    replacements.push({ from: token.from, to: token.to, text })
  })

  // replace back-to-front, so the positions of the names not yet replaced don't change
  return replacements.reduceRight((result, { from, to, text }) =>
    result.substring(0, from) + text + result.substring(to), originalDisplay)
}
