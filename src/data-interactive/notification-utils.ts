import { DEBUG_PLUGINS, debugLog } from "../lib/debug"

const action = "notify"

export const makeCallback = (operation: string, other?: any) => {
  return (response: any) =>
    debugLog(DEBUG_PLUGINS, `Reply to ${action} ${operation} ${other ?? ""}`, JSON.stringify(response))
}

export const notification = (resource: string, values: any, _callback?: (result: any) => void) => {
  const callback = _callback ?? makeCallback(values.operation)
  return { message: { action, resource, values }, callback }
}

const kDataContextChangeNotice = "dataContextChangeNotice"

export const dataContextChangeNoticeResource = (dataContextName: string) =>
  `${kDataContextChangeNotice}[${dataContextName}]`

export const isDataContextChangeNotice = (resource: string) => resource.startsWith(`${kDataContextChangeNotice}[`)

// whether a data context change notice's values (an array of { operation, result }) report only dependentCases
export const isDependentCasesNotice = (values: any) => {
  const list = Array.isArray(values) ? values : [values]
  return list.length > 0 && list.every(value => value?.operation === "dependentCases")
}
