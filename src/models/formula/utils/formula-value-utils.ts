import type { IAttribute } from "../../data/attribute"
import type { IDataSet } from "../../data/data-set"

/**
 * Returns a function that converts values of the attribute to the form formulas see: a string in a date attribute
 * is converted to its ISO form (read in the attribute's own date order), and every other value is returned
 * unchanged. The attribute's type is checked once, so the function suits loops over many values.
 */
export function formulaValueConverter(attr?: IAttribute) {
  if (attr?.type !== "date") return (value: any) => value
  return (value: any) => typeof value === "string" ? attr.formulaDateValue(value) : value
}

/**
 * Returns the value of an attribute as formulas see it (see `formulaValueConverter`).
 */
export function getFormulaValue(dataSet: IDataSet, attrId: string, value: any) {
  if (typeof value === "string") {
    const attr = dataSet.getAttribute(attrId)
    if (attr?.type === "date") return attr.formulaDateValue(value)
  }
  return value
}
