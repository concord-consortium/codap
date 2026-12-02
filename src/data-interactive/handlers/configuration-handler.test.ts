import { DIResources, DIUpdateConfigurationValue } from "../data-interactive-types"
import { diConfigurationHandler } from "./configuration-handler"

let mockDocumentContent: any
jest.mock("../../models/app-state", () => ({
  appState: { document: { get content() { return mockDocumentContent } } }
}))

describe("DataInteractive ConfigurationHandler", () => {
  const handler = diConfigurationHandler

  beforeEach(() => {
    mockDocumentContent = {
      gaussianFitSetting: "",
      setGaussianFitSetting: jest.fn()
    }
  })

  describe("get", () => {
    it("returns success false when configuration is not provided", () => {
      const resources: DIResources = { interactiveFrame: {} as any }
      const result = handler.get?.(resources)
      expect(result).toEqual({ success: false, values: { error: 'unknown configuration "undefined"' } })
    })

    it("returns success false for unknown configuration", () => {
      const resources: DIResources = {
        interactiveFrame: {} as any,
        configuration: "unknownConfig"
      }
      const result = handler.get?.(resources)
      expect(result).toEqual({ success: false, values: { error: 'unknown configuration "unknownConfig"' } })
    })

    it("gets the configuration without an interactiveFrame, as from the host page", () => {
      mockDocumentContent.gaussianFitSetting = "yes"
      const resources: DIResources = { configuration: "gaussianFitEnabled" }
      const result = handler.get?.(resources)
      expect(result).toEqual({ success: true, values: { name: "gaussianFitEnabled", value: "yes" } })
    })

    it("gets gaussianFitEnabled configuration when enabled", () => {
      mockDocumentContent.gaussianFitSetting = "yes"

      const resources: DIResources = {
        interactiveFrame: {} as any,
        configuration: "gaussianFitEnabled"
      }
      const result = handler.get?.(resources)
      expect(result).toEqual({ success: true, values: { name: "gaussianFitEnabled", value: "yes" } })
    })

    it("gets gaussianFitEnabled configuration when disabled", () => {
      mockDocumentContent.gaussianFitSetting = ""

      const resources: DIResources = {
        interactiveFrame: {} as any,
        configuration: "gaussianFitEnabled"
      }
      const result = handler.get?.(resources)
      expect(result).toEqual({ success: true, values: { name: "gaussianFitEnabled", value: "" } })
    })

    it("returns the value as it is stored", () => {
      const resources: DIResources = { configuration: "gaussianFitEnabled" }
      for (const value of ["no", "true"]) {
        mockDocumentContent.gaussianFitSetting = value
        expect(handler.get?.(resources)).toEqual({ success: true, values: { name: "gaussianFitEnabled", value } })
      }
    })

    it("returns name in the result values", () => {
      mockDocumentContent.gaussianFitSetting = "yes"

      const resources: DIResources = {
        interactiveFrame: {} as any,
        configuration: "gaussianFitEnabled"
      }
      const result = handler.get?.(resources)
      expect(result).toEqual({ success: true, values: { name: "gaussianFitEnabled", value: "yes" } })
    })
  })

  describe("update", () => {
    it("returns valuesRequired error when values are not provided", () => {
      const resources: DIResources = {
        interactiveFrame: {} as any,
        configuration: "gaussianFitEnabled"
      }
      const result = handler.update?.(resources)
      expect(result?.success).toBe(false)
      expect(result?.values).toHaveProperty("error")
    })

    it("returns valuesRequired error when values are undefined", () => {
      const resources: DIResources = {
        interactiveFrame: {} as any,
        configuration: "gaussianFitEnabled"
      }
      const result = handler.update?.(resources, undefined)
      expect(result?.success).toBe(false)
      expect(result?.values).toHaveProperty("error")
    })

    it("returns success false for unknown configuration", () => {
      const resources: DIResources = {
        interactiveFrame: {} as any,
        configuration: "unknownConfig"
      }
      const values: DIUpdateConfigurationValue = { value: "yes" }
      const result = handler.update?.(resources, values)
      expect(result).toEqual({ success: false, values: { error: 'unknown configuration "unknownConfig"' } })
    })

    it("stores 'yes', which turns gaussianFitEnabled on", () => {
      mockDocumentContent.gaussianFitSetting = ""

      const resources: DIResources = {
        interactiveFrame: {} as any,
        configuration: "gaussianFitEnabled"
      }
      const values: DIUpdateConfigurationValue = { value: "yes" }
      const result = handler.update?.(resources, values)
      expect(result).toEqual({ success: true })
      expect(mockDocumentContent.setGaussianFitSetting).toHaveBeenCalledWith("yes")
    })

    it("stores any other value as given", () => {
      mockDocumentContent.gaussianFitSetting = "yes"

      const resources: DIResources = {
        interactiveFrame: {} as any,
        configuration: "gaussianFitEnabled"
      }
      const values: DIUpdateConfigurationValue = { value: "no" }
      const result = handler.update?.(resources, values)
      expect(result).toEqual({ success: true })
      expect(mockDocumentContent.setGaussianFitSetting).toHaveBeenCalledWith("no")
    })

    it("returns an error and leaves gaussianFitEnabled alone when value is missing", () => {
      mockDocumentContent.gaussianFitSetting = "yes"

      const resources: DIResources = {
        interactiveFrame: {} as any,
        configuration: "gaussianFitEnabled"
      }
      for (const values of [{ value: undefined }, { value: null }, {}] as DIUpdateConfigurationValue[]) {
        const result = handler.update?.(resources, values)
        expect(result).toEqual({ success: false, values: { error: "Update configuration: value required" } })
      }
      expect(mockDocumentContent.setGaussianFitSetting).not.toHaveBeenCalled()
    })

    it("updates the configuration without an interactiveFrame, as from the host page", () => {
      const resources: DIResources = { configuration: "gaussianFitEnabled" }
      const values: DIUpdateConfigurationValue = { value: "yes" }
      const result = handler.update?.(resources, values)
      expect(result).toEqual({ success: true })
      expect(mockDocumentContent.setGaussianFitSetting).toHaveBeenCalledWith("yes")
    })
  })

  describe("integration", () => {
    it("get and update work together correctly", () => {
      const resources: DIResources = {
        interactiveFrame: {} as any,
        configuration: "gaussianFitEnabled"
      }

      // Initially disabled
      mockDocumentContent.gaussianFitSetting = ""
      let result = handler.get?.(resources)
      expect(result).toEqual({ success: true, values: { name: "gaussianFitEnabled", value: "" } })

      // Update to enabled
      let updateResult = handler.update?.(resources, { value: "yes" })
      expect(updateResult).toEqual({ success: true })
      expect(mockDocumentContent.setGaussianFitSetting).toHaveBeenCalledWith("yes")

      // Verify state change
      mockDocumentContent.gaussianFitSetting = "yes"
      result = handler.get?.(resources)
      expect(result).toEqual({ success: true, values: { name: "gaussianFitEnabled", value: "yes" } })

      // Update to disabled
      updateResult = handler.update?.(resources, { value: "no" })
      expect(updateResult).toEqual({ success: true })
      expect(mockDocumentContent.setGaussianFitSetting).toHaveBeenCalledWith("no")

      // Verify state change
      mockDocumentContent.gaussianFitSetting = "no"
      result = handler.get?.(resources)
      expect(result).toEqual({ success: true, values: { name: "gaussianFitEnabled", value: "no" } })
    })
  })
})
