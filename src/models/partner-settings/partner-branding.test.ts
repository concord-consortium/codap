import { getPartnerLogo, getPartnerTerms } from "./partner-branding"
import { PartnerConfigId } from "./partner-environment"
import { partnerSettings } from "./partner-settings"

const kId = "QrXXPTPCttyaWzII6app" as PartnerConfigId
const kLogo = { file: "logo-1.png", alt: "Example Partner Learning logo" }
const kTermsUrl = "https://example.org/terms"

describe("partner branding", () => {
  afterEach(() => {
    partnerSettings.setSettings({})
  })

  describe("getPartnerLogo", () => {
    it("is undefined without a partner config", () => {
      expect(getPartnerLogo()).toBeUndefined()
    })

    it("is undefined when the applied config sets no logo", () => {
      partnerSettings.applyConfig(kId, { partnerName: "Example Partner Learning" })
      expect(getPartnerLogo()).toBeUndefined()
    })

    it("is undefined for a logo set without a config id", () => {
      partnerSettings.setSettings({ partnerLogo: kLogo })
      expect(getPartnerLogo()).toBeUndefined()
    })

    it("reads the logo from the config's folder in this page's environment", () => {
      partnerSettings.applyConfig(kId, { partnerLogo: kLogo })
      expect(getPartnerLogo({ hostname: "localhost", pathname: "/" })).toEqual({
        url: "https://token-service-files.s3.amazonaws.com/codap-partner-config/QrXXPTPCttyaWzII6app/logo-1.png",
        alt: "Example Partner Learning logo"
      })
      expect(getPartnerLogo({ hostname: "codap.concord.org", pathname: "/app/" })).toEqual({
        url: "https://cc-project-resources.s3.amazonaws.com/codap-partner-config/QrXXPTPCttyaWzII6app/logo-1.png",
        alt: "Example Partner Learning logo"
      })
    })
  })

  describe("getPartnerTerms", () => {
    it("is undefined when the config sets no terms link", () => {
      partnerSettings.applyConfig(kId, { partnerName: "Example Partner Learning" })
      expect(getPartnerTerms()).toBeUndefined()
    })

    it("is labeled with the partner's name when the config sets one", () => {
      partnerSettings.applyConfig(kId, { partnerName: "Example Partner Learning", partnerTermsUrl: kTermsUrl })
      expect(getPartnerTerms()).toEqual({ url: kTermsUrl, label: "Example Partner Learning Terms of Use" })
    })

    it("is labeled \"Partner Terms of Use\" without a partner name", () => {
      partnerSettings.applyConfig(kId, { partnerTermsUrl: kTermsUrl })
      expect(getPartnerTerms()).toEqual({ url: kTermsUrl, label: "Partner Terms of Use" })
    })
  })
})
