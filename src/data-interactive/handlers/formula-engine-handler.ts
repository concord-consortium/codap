import type { EvalFunction } from "mathjs"
import { functionCategoryInfoArray } from "../../lib/functions"
import { math } from "../../models/formula/functions/math"
import { preprocessDisplayFormula } from "../../models/formula/utils/canonicalization-utils"
import { safeSymbolName } from "../../models/formula/utils/name-mapping-utils"
import { t } from "../../utilities/translation/translate"
import { registerDIHandler } from "../data-interactive-handler"
import { DIFunctionCategories, DIFunctionCategory, DIHandler } from "../data-interactive-types"
import { errorResult, fieldRequiredResult, valuesRequiredResult } from "./di-results"

export const diFormulaEngineHandler: DIHandler = {
  get: (_resources) => {
    const values: DIFunctionCategories = {}
    functionCategoryInfoArray.forEach(category => {
      const categoryName = `${category.displayName} Functions`
      const diCategory: DIFunctionCategory = {}
      category.functions.forEach(func => {
        let minArgs = func.minArgs ?? 0
        const args = func.args.map(arg => {
          const required = !arg.optional
          if (func.minArgs == null && required) minArgs++
          return { ...arg, required }
        })

        diCategory[func.displayName] = {
          ...func,
          category: categoryName,
          name: func.displayName,
          minArgs,
          maxArgs: func.maxArgs ?? func.args.length,
          args
        }
      })
      values[categoryName] = diCategory
    })

    return { success: true, values }
  },

  notify: (_resources, values) => {
    if (!values || typeof values !== "object") {
      return valuesRequiredResult
    }
    if (!("request" in values) || values.request !== "evalExpression") {
      return fieldRequiredResult("notify", "formulaEngine", "values.request")
    }

    const formula = "source" in values && typeof values.source === "string" ? values.source : ""
    if (!formula) return fieldRequiredResult("notify", "formulaEngine", "values.source")

    let compiledFormula: EvalFunction
    try {
      const canonicalFormula = preprocessDisplayFormula(formula)
      compiledFormula = math.compile(canonicalFormula)
    }
    catch (e) {
      return errorResult(String(e))
    }

    const records = "records" in values && Array.isArray(values.records) ? values.records : undefined
    if (!records) return fieldRequiredResult("notify", "formulaEngine", "values.records")

    // as in v2 (data_interactive_phone_handler.js:2458-2485), a record that can't be evaluated fails the whole
    // request
    const resultValues: ReturnType<EvalFunction["evaluate"]>[] = []
    for (const record of records) {
      if (record == null || typeof record !== "object") {
        return errorResult(t("V3.DI.Error.invalidEvaluationRecord"))
      }
      // own properties only; a key Object.prototype has, such as __proto__ or constructor, would change the
      // scope's prototype or break mathjs's lookup of every name, and mathjs refuses those names anyway
      const entries = Object.entries(record).filter(([key]) => !(key in Object.prototype))
      const scope: Record<string, unknown> = Object.fromEntries(entries)
      // "e", "pi" are already defined in mathjs
      if (!Object.prototype.hasOwnProperty.call(scope, "π")) scope["π"] = Math.PI
      // a key is a name as written, so it's also given the symbol a backtick-quoted name becomes in the formula,
      // unless another key already is that symbol
      entries.forEach(([key, value]) => {
        const symbol = safeSymbolName(key)
        if (!Object.prototype.hasOwnProperty.call(scope, symbol)) scope[symbol] = value
      })
      try {
        resultValues.push(compiledFormula.evaluate(scope))
      }
      catch (e) {
        return errorResult(String(e))
      }
    }
    return { success: true, values: resultValues }
  }
}

registerDIHandler("formulaEngine", diFormulaEngineHandler)
