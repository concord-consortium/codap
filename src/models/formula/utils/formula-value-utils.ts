import type { IDataSet } from "../../data/data-set"

/**
 * Returns the value of an attribute as formulas see it: a string in a date attribute is converted to its ISO form
 * (read in the attribute's own date order), and every other value is returned unchanged.
 */
export function getFormulaValue(dataSet: IDataSet, attrId: string, value: any) {
  if (typeof value === "string") {
    const attr = dataSet.getAttribute(attrId)
    if (attr?.type === "date") return attr.formulaDateValue(value)
  }
  return value
}
