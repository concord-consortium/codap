/*
 * The partner settings CODAP knows about: the branding and hidden features of one
 * partner's CODAP, set only by that partner's config. A name a partner config
 * uses that isn't here is ignored. See docs/partner-settings.md.
 */

/*
 * The kinds of value a partner setting holds. These names are also the type names
 * CODAP publishes for partner config authors, so they are part of the contract.
 */
export type PartnerSettingType = "boolean" | "string" | "url" | "image" | "documents"

// the sections the partner config authoring page groups settings into, in page order
export const kPartnerSettingGroups = {
  branding: "Branding",
  documents: "Documents",
  storage: "File storage",
  hidden: "Hidden features"
} as const

export type PartnerSettingGroup = keyof typeof kPartnerSettingGroups

export interface IPartnerSettingInfo {
  // what the setting controls, worded as its form label: "Hide …" for an on/off setting, a noun phrase otherwise
  description: string
  type: PartnerSettingType
  group: PartnerSettingGroup
}

// Keep entries alphabetical.
export const kPartnerSettings = {
  hideGoogleDrive: {
    description: "Hide Google Drive in the Open, Save and export dialogs",
    type: "boolean",
    group: "storage"
  },
  hideLocalFile: {
    description: "Hide local files in the file dialogs, the Import dialog and the graph's background image item",
    type: "boolean",
    group: "storage"
  },
  hidePlugins: {
    description: "Hide the Plugins button on the tool shelf",
    type: "boolean",
    group: "hidden"
  },
  hideShare: {
    description: "Hide the File menu's Share items and Revert to shared view",
    type: "boolean",
    group: "hidden"
  },
  partnerDocuments: {
    description: "Partner documents, listed in place of Example Documents",
    type: "documents",
    group: "documents"
  },
  partnerDocumentsLabel: {
    description: "Label for the Open dialog's partner documents tab",
    type: "string",
    group: "documents"
  },
  partnerLogo: {
    description: "Partner logo",
    type: "image",
    group: "branding"
  },
  partnerName: {
    description: "Partner name, shown in the About dialog",
    type: "string",
    group: "branding"
  },
  // an empty or missing label means no demo storage tab
  partnerStorageDemoLabel: {
    description: "Label for the demo storage tab in the file dialogs",
    type: "string",
    group: "storage"
  },
  partnerTermsUrl: {
    description: "Link to the partner's terms of use",
    type: "url",
    group: "branding"
  }
} as const satisfies Record<string, IPartnerSettingInfo>

export type PartnerSettingName = keyof typeof kPartnerSettings

export function isPartnerSettingName(name: string): name is PartnerSettingName {
  return Object.prototype.hasOwnProperty.call(kPartnerSettings, name)
}

export const kPartnerSettingNames = Object.keys(kPartnerSettings) as PartnerSettingName[]
