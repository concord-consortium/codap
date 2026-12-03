import { appState } from "../../models/app-state"
import { diConfigurationListHandler } from "./configuration-list-handler"

describe("DataInteractive ConfigurationListHandler", () => {
  const handler = diConfigurationListHandler
  const content = appState.document.content!

  afterEach(() => {
    content.setGaussianFitSetting("")
  })

  describe("get", () => {
    it("returns gaussianFitEnabled as 'yes' when enabled, without an interactiveFrame, as from the host page", () => {
      content.setGaussianFitSetting("yes")
      const result = handler.get?.({})
      expect(result).toEqual({ success: true, values: [{ name: "gaussianFitEnabled", value: "yes" }] })
    })

    it("returns gaussianFitEnabled as '' when nothing set it, without an interactiveFrame, as from the host", () => {
      const result = handler.get?.({})
      expect(result).toEqual({ success: true, values: [{ name: "gaussianFitEnabled", value: "" }] })
    })

    it("returns the value as a plugin set it", () => {
      content.setGaussianFitSetting("no")
      const result = handler.get?.({})
      expect(result).toEqual({ success: true, values: [{ name: "gaussianFitEnabled", value: "no" }] })
    })
  })
})
