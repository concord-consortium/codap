import { t } from "../../utilities/translation/translate"
import { getPartnerEnvironment, partnerLogoUrl } from "./partner-environment"
import { getPartnerSetting, partnerSettings } from "./partner-settings"

export interface IPartnerLogo {
  url: string
  alt: string
}

/*
 * The applied partner config's logo, from the config's own folder in this page's environment, the
 * location the config itself was read from. Undefined without an applied config or a logo.
 */
export function getPartnerLogo(
  location: Pick<Location, "hostname" | "pathname"> = window.location
): IPartnerLogo | undefined {
  const logo = getPartnerSetting("partnerLogo")
  const id = partnerSettings.configId
  if (!logo || !id) return undefined
  const url = partnerLogoUrl(getPartnerEnvironment(location.hostname, location.pathname), id, logo.file)
  return url ? { url, alt: logo.alt } : undefined
}

export interface IPartnerTerms {
  url: string
  label: string
}

// the partner's terms link, labeled with the partner's name when the config sets one
export function getPartnerTerms(): IPartnerTerms | undefined {
  const url = getPartnerSetting("partnerTermsUrl")
  if (!url) return undefined
  const partnerName = getPartnerSetting("partnerName")
  const label = partnerName
    ? t("V3.Partner.termsOfUseNamed", { vars: { partnerName } })
    : t("V3.Partner.termsOfUse")
  return { url, label }
}
