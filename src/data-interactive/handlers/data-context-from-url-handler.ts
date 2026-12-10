import { appState } from "../../models/app-state"
import { gDataBroker } from "../../models/data/data-broker"
import { dataContextCountChangedNotification } from "../../models/data/data-set-notifications"
import { getMetadataFromDataSet } from "../../models/shared/shared-data-utils"
import { convertParsedCsvToDataSet, CsvParseResult, downloadCsvFile } from "../../utilities/csv-import"
import { t } from "../../utilities/translation/translate"
import { registerDIHandler } from "../data-interactive-handler"
import { basicDataSetInfo } from "../data-interactive-type-utils"
import { DIAsyncHandler, DIResources, DIUrl, DIValues } from "../data-interactive-types"
import { errorResult, fieldRequiredResult } from "./di-results"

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

// As V2's importer did, adds or increments a numeric suffix until the name is unused: pets, pets_1, pets_2
export function uniqueImportName(name: string, existingNames: string[]) {
  let newName = name
  while (existingNames.includes(newName)) {
    const match = /^(.*)_([0-9]+)$/.exec(newName)
    newName = match ? `${match[1]}_${Number(match[2]) + 1}` : `${newName}_1`
  }
  return newName
}

export const diDataContextFromURLHandler: DIAsyncHandler = {

  // The API tester has a template for this under the dataContext section.
  // Because the download is async, this is an DIAsyncHandler which
  // resolves with the API response.
  async create(_resources: DIResources, _values?: DIValues) {
    const values = _values as DIUrl | undefined
    if (!values || !(typeof values === "object") || !values.URL) {
      return fieldRequiredResult("create", "dataContextFromURL", "URL")
    }

    const url = values.URL

    return new Promise((resolve) => {
      const downloadFailedResult =
        errorResult(t("V3.DI.Error.downloadCSV", {vars: {url}}))
      try {
        downloadCsvFile(url,
          (results: CsvParseResult) => {
            const existingNames = Array.from(gDataBroker.dataSets.values()).map(dataSet => dataSet.name)
            const name = uniqueImportName(getDataSetNameFromUrl(url), existingNames)
            const ds = convertParsedCsvToDataSet(results, name)
            if (ds) {
              // convertParsedCsvToDataSet drops anything that looks like an extension, as in "data.2024"
              ds.setName(name)
              // V2's importer titled the data set with its name
              ds.setTitle(values.title && typeof values.title === "string" ? values.title : name)
              const createDefaultTile = values.showCaseTable !== false
              appState.document.applyModelChange(() => {
                appState.document.content?.importDataSet(ds, { createDefaultTile })
                // V2's importer recorded where and when the data came from
                const metadata = getMetadataFromDataSet(ds)
                metadata?.setSource(url)
                metadata?.setImportDate(new Date().toISOString())
              }, { notify: dataContextCountChangedNotification })
              resolve({
                success: true,
                values: basicDataSetInfo(ds)
              })
            }
            else {
              resolve(downloadFailedResult)
            }
          },
          (error) => {
            // It seems the error object returned by papaparse does not include useful information for
            // the user.
            resolve(downloadFailedResult)
          }
        )
      } catch (e) {
        resolve(downloadFailedResult)
      }
    })
  }
}

registerDIHandler("dataContextFromURL", diDataContextFromURLHandler)
