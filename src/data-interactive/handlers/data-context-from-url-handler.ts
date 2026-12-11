import { initiateImportFromCsv } from "../../utilities/csv-import"
import { registerDIHandler } from "../data-interactive-handler"
import { DIHandler, DIResources, DIUrl, DIValues } from "../data-interactive-types"
import { fieldRequiredResult } from "./di-results"

// The name V2 gave a data set imported from a URL: the last part of the URL's path, without its extension,
// or the whole URL if that leaves nothing. A data: URL is named "data".
export function getDataSetNameFromUrl(url: string) {
  let parsedUrl: URL
  try {
    parsedUrl = new URL(url, window.location.href)
  } catch {
    return url
  }
  if (parsedUrl.protocol === "data:") return "data"
  return parsedUrl.pathname.replace(/\/$/, "").replace(/.*\//, "").replace(/\.[^.]*$/, "") || url
}

export const diDataContextFromURLHandler: DIHandler = {

  // As V2 did (data_interactive_phone_handler.js:857-864, app_controller.js:449-463), opens the Importer
  // plugin with the URL and the name and replies at once. The Importer downloads the file, makes the name
  // unique, sets the title and metadata, and asks the user whether to add to or replace a matching data set.
  create(_resources: DIResources, _values?: DIValues) {
    const values = _values as DIUrl | undefined
    if (!values || !(typeof values === "object") || !values.URL) {
      return fieldRequiredResult("create", "dataContextFromURL", "URL")
    }

    const url = values.URL
    initiateImportFromCsv({
      url, datasetName: getDataSetNameFromUrl(url), openCaseTable: values.showCaseTable !== false
    })
    return { success: true }
  }
}

registerDIHandler("dataContextFromURL", diDataContextFromURLHandler)
