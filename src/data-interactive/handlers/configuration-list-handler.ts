import { registerDIHandler } from "../data-interactive-handler"
import { DIHandler } from "../data-interactive-types"
import { appState } from "../../models/app-state"

export const diConfigurationListHandler: DIHandler = {
  get() {
    // the value as it is stored, as in V2 (data_interactive_phone_handler.js:2436-2443)
    const content = appState.document.content
    const gaussianFitSetting = content ? content.gaussianFitSetting : ""
    return {
      success: true,
      values: [
        {
          name: "gaussianFitEnabled",
          value: gaussianFitSetting
        }
      ]
    }
  }
}

registerDIHandler("configurationList", diConfigurationListHandler)
