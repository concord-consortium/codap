import {
  CFMAppOptions, CFMProviderOptions, CloudFileManager, CloudFileManagerClientEvent
} from "@concord-consortium/cloud-file-manager"
import { reaction } from "mobx"
import { useEffect, useRef } from "react"
import { Root, createRoot } from "react-dom/client"
import { useMemo } from "use-memo-one"
import { codapResourcesUrl } from "../../constants"
import { appState } from "../../models/app-state"
import { isCodapDocument } from "../../models/codap/create-codap-document"
import { getPartnerLogo, getPartnerTerms } from "../../models/partner-settings/partner-branding"
import { getPartnerSetting } from "../../models/partner-settings/partner-settings"
import { persistentState } from "../../models/persistent-state"
import { uiState } from "../../models/ui-state"
import { gLocale } from "../../utilities/translation/locale"
import { t } from "../../utilities/translation/translate"
import { hasInteractiveApiContext } from "../../utilities/url-params"
import { DEBUG_CFM_LOCAL_STORAGE } from "../debug"
import { Logger } from "../logger"
import { handleLogLaraData } from "./cfm-log-utils"
import { clientConnect, createCloudFileManager, renderRoot } from "./cfm-utils"
import { handleCFMEvent, kCFMAutoSaveInterval } from "./handle-cfm-event"

import AboutIcon from "../../assets/cfm/about-icon.nosvgr.svg"
import CODAPLogo from "../../assets/cfm/codap-logo.nosvgr.svg"
import CODAPLogoFocus from "../../assets/cfm/codap-logo-focus.nosvgr.svg"
import CODAPProjectIcon from "../../assets/cfm/codap-project-icon.nosvgr.svg"
import LanguageMenuIcon from "../../assets/cfm/language-menu-icon.nosvgr.svg"
import FileMenuIcon from "../../assets/cfm/file-menu-icon.nosvgr.svg"
import FileCloseIcon from "../../assets/cfm/file-close-icon.nosvgr.svg"
import FileGetLinkToSharedViewIcon from "../../assets/cfm/file-get-link-to-shared-view-icon.nosvgr.svg"
import FileMakeACopyIcon from "../../assets/cfm/file-make-a-copy-icon.nosvgr.svg"
import FileNewIcon from "../../assets/cfm/file-new-icon.nosvgr.svg"
import FileOpenIcon from "../../assets/cfm/file-open-icon.nosvgr.svg"
// PROTOTYPE (intro dialog): File > "Explore examples…"
import FileExploreExamplesIcon from "../../assets/cfm/file-explore-examples-icon.nosvgr.svg"
import {
  canRevertDocument, closeDocument, introDialogMenuState, markShareUpdateAlert, newDocumentInPlace,
  openImportDialogState, renameDocument, renameExampleDocuments, revertDocument, saveDialogState, shareDialogState
} from "../../prototype/intro-dialog/intro-dialog-menu"
import FileRecentlyOpenedStateIcon from "../../assets/cfm/file-recently-opened-state-icon.nosvgr.svg"
import FileRenameIcon from "../../assets/cfm/file-rename-icon.nosvgr.svg"
import FileRevertIcon from "../../assets/cfm/file-revert-icon.nosvgr.svg"
import FileSaveIcon from "../../assets/cfm/file-save-icon.nosvgr.svg"
import FileShareIcon from "../../assets/cfm/file-share-icon.nosvgr.svg"
import FileSharedViewIcon from "../../assets/cfm/file-shared-view-icon.nosvgr.svg"
import FileUpdateSharedViewIcon from "../../assets/cfm/file-update-shared-view-icon.nosvgr.svg"
import GraphicsAccelOffIcon from "../../assets/cfm/graphics-acceleration-turn-off-icon.nosvgr.svg"
import GraphicsAccelOnIcon from "../../assets/cfm/graphics-acceleration-turn-on-icon.nosvgr.svg"
import HelpForumIcon from "../../assets/cfm/help-forum-icon.nosvgr.svg"
import HelpIcon from "../../assets/cfm/icon-help.nosvgr.svg"
import HelpPagesIcon from "../../assets/cfm/help-pages-and-videos-icon.nosvgr.svg"
import PrivacyPolicyIcon from "../../assets/cfm/web-policy-page-icon.nosvgr.svg"
import SettingsIcon from "../../assets/cfm/icon-settings.nosvgr.svg"
import SubMenuExpandIcon from "../../assets/cfm/dropdown-arrow-old.nosvgr.svg"
import ToolbarPositionLeftIcon from "../../assets/cfm/icon-toolbar-position-left.nosvgr.svg"
import ToolbarPositionTopIcon from "../../assets/cfm/icon-toolbar-position-top.nosvgr.svg"

const locales = [
  {
    langName: 'Deutsch',
    langCode: 'de',
    countryDigraph: 'DE',
    icon: 'flag flag-de'
  },
  {
    langName: 'English',
    langCode: 'en-US',
    countryDigraph: 'US',
    icon: 'flag flag-us'
  },
  {
    langName: 'Español',
    langCode: 'es',
    countryDigraph: 'ES',
    icon: 'flag flag-es'
  },
  {
    langName: 'فارسی',
    langCode: 'fa',
    countryDigraph: 'IR',
    icon: 'flag flag-ir'
  },
  {
    langName: 'Français',
    langCode: 'fr',
    countryDigraph: 'FR',
    icon: 'flag flag-fr'
  },
  {
    langName: 'Ελληνικά',
    langCode: 'el',
    countryDigraph: 'GR',
    icon: 'flag flag-gr'
  },
  {
    langName: 'עברית',
    langCode: 'he',
    countryDigraph: 'IL',
    icon: 'flag flag-il'
  },
  {
    langName: '日本語',
    langCode: 'ja',
    countryDigraph: 'JP',
    icon: 'flag flag-jp'
  },
  {
    langName: '한국어',
    langCode: 'ko',
    countryDigraph: 'KO',
    icon: 'flag flag-kr'
  },
  {
    langName: 'Bokmål',
    langCode: 'nb',
    countryDigraph: 'NO',
    icon: 'flag flag-no'
  },
  {
    langName: 'Nederlands',
    langCode: 'nl',
    countryDigraph: 'NL',
    icon: 'flag flag-nl'
  },
  {
    langName: 'Nynorsk',
    langCode: 'nn',
    countryDigraph: 'NO',
    icon: 'flag flag-no'
  },
  {
    langName: 'Polski',
    langCode: 'pl',
    countryDigraph: 'PL',
    icon: 'flag flag-pl'
  },
  {
    langName: 'Português do Brasil',
    langCode: 'pt-BR',
    countryDigraph: 'BR',
    icon: 'flag flag-br'
  },
  {
    langName: 'Slovenščina',
    langCode: 'sl',
    countryDigraph: 'SI',
    icon: 'flag flag-si'
  },
  {
    langName: 'ไทย',
    langCode: 'th',
    countryDigraph: 'TH',
    icon: 'flag flag-th'
  },
  {
    langName: 'Türkçe',
    langCode: 'tr',
    countryDigraph: 'TR',
    icon: 'flag flag-tr'
  },
  {
    langName: '简体中文',
    langCode: 'zh-Hans',
    countryDigraph: 'Hans',
    icon: 'flag flag-cn'
  },
  {
    langName: '繁体中文',
    langCode: 'zh-TW',
    countryDigraph: 'TW',
    icon: 'flag flag-tw'
  }
]

export function getFileMenuConfig(cfm: CloudFileManager) {
  const hideShare = getPartnerSetting("hideShare")
  return [
    // PROTOTYPE (Mike, 12/27): a blank document in this tab, not the CFM's 'newFileDialog' (a new browser tab)
    { name: t('DG.fileMenu.menuItem.newDocument'), action: () => newDocumentInPlace(cfm), icon: FileNewIcon },
    // PROTOTYPE (Mike, 12/27, from content design): one "Open/Import..." item opens the Open/Import dialog in place of
    // "Open..." (the CFM's Open dialog) and "Import..." (removed below); not translated
    { name: "Open/Import...", action: () => openImportDialogState.open(), icon: FileOpenIcon },
    // PROTOTYPE (intro dialog): reopens the welcome dialog (Mike, 12/23); not translated
    { name: "Explore examples...", action: () => introDialogMenuState.requestOpen(), icon: FileExploreExamplesIcon },
    // PROTOTYPE (Mike, 12/28): our "Discard unsaved changes?" confirm, as New's, in place of the CFM's closeFileDialog
    { name: t('DG.fileMenu.menuItem.closeDocument'), action: () => closeDocument(cfm), icon: FileCloseIcon },
    // PROTOTYPE (Mike, 12/28): each item enabled only when it can do something (canRevertDocument), as the CFM's own
    // items were, with rules that make sense
    {
      name: t('DG.fileMenu.menuItem.revertTo'), icon: FileRevertIcon,
      enabled: () => canRevertDocument(cfm, "opened") || (!hideShare && canRevertDocument(cfm, "shared")),
      items: [
        // PROTOTYPE (Mike, 12/28): our confirms in place of the CFM's revertToLastOpenedDialog/revertToSharedDialog
        { name: t('DG.fileMenu.menuItem.revertToOpened'), action: () => revertDocument(cfm, "opened"),
          enabled: () => canRevertDocument(cfm, "opened"), icon: FileRecentlyOpenedStateIcon },
        ...(hideShare
          ? []
          : [{ name: t('DG.fileMenu.menuItem.revertToShared'), action: () => revertDocument(cfm, "shared"),
              enabled: () => canRevertDocument(cfm, "shared"), icon: FileSharedViewIcon }])
      ]
    },
    'separator',
    // PROTOTYPE (Mike, 12/28): our Save dialog (save-dialog.tsx) in place of the CFM's 'saveFileAsDialog'
    { name: t('DG.fileMenu.menuItem.saveDocument'), action: () => saveDialogState.open(), icon: FileSaveIcon },
    { name: t('DG.fileMenu.menuItem.copyDocument'), action: 'createCopy', icon: FileMakeACopyIcon },
    ...(hideShare
      ? []
      : [{
          name: t('DG.fileMenu.menuItem.share'), icon: FileShareIcon,
          items: [
            // PROTOTYPE (Mike, 12/28): our Share dialog (share-dialog.tsx) in place of the CFM's 'shareGetLink'
            { name: t('DG.fileMenu.menuItem.shareGetLink'), action: () => shareDialogState.open(),
              icon: FileGetLinkToSharedViewIcon },
            { name: t('DG.fileMenu.menuItem.shareUpdate'), action: 'shareUpdate', icon: FileUpdateSharedViewIcon },
          ]
        }]),
    // PROTOTYPE (Mike, 12/28): the field starts with the document's name, selected, and says "Document name"
    { name: t('DG.fileMenu.menuItem.renameDocument'), action: () => renameDocument(cfm), icon: FileRenameIcon }
  ]
}

const helpURL = "https://codap.concord.org/help"
const helpForumURL = "https://codap.concord.org/forums/forum/test/"
const projectWebSiteURL = "https://codap.concord.org"
const privacyPolicyURL = "https://codap.concord.org/privacy"

const translatedHelpURLs: Record<string, string> = {
  "ja": "https://codap.concord.org/resources/latest/help-documents/CODAP解説書.pdf"
}

function getHelpUrl() {
  return translatedHelpURLs[gLocale.current] || helpURL
}

export function getMenuBar(cfm: CloudFileManager) {
  const isToolbarTop = persistentState.toolbarPosition === "Top"
  const isAccelOn = !persistentState.disableGraphicsAcceleration
  const partnerTerms = getPartnerTerms()
  return {
    onInfoClick() {
      window.open(projectWebSiteURL, "_blank")
    },
    subMenuExpandIcon: SubMenuExpandIcon,
    otherMenus: [
      {
        className: "help-menu",
        menuAnchorIcon: HelpIcon,
        menuAnchorName: t("DG.ToolButtonData.help.title"),
        menu: [
          {
            icon: HelpPagesIcon,
            name: t("DG.AppController.optionMenuItems.help"),
            action: () => window.open(getHelpUrl(), "_blank")
          },
          {
            icon: HelpForumIcon,
            name: t("DG.AppController.optionMenuItems.help-forum"),
            action: () => window.open(helpForumURL, "_blank")
          },
          {
            icon: CODAPProjectIcon,
            name: t("DG.AppController.optionMenuItems.toWebSite"),
            action: () => window.open(projectWebSiteURL, "_blank")
          },
          {
            icon: PrivacyPolicyIcon,
            name: t("DG.AppController.optionMenuItems.toPrivacyPage"),
            action: () => window.open(privacyPolicyURL, "_blank")
          },
          ...(partnerTerms
            ? [{
                icon: PrivacyPolicyIcon,
                name: partnerTerms.label,
                // without a testId the cloud-file-manager builds one from the label, which holds the partner's name
                testId: "partner-terms-of-use",
                action: () => window.open(partnerTerms.url, "_blank", "noopener,noreferrer")
              }]
            : []),
          { separator: true },
          {
            icon: AboutIcon,
            // PROTOTYPE (Mike, 12/24): matches the dialog's title and the intro dialog's button (was "About CODAP...",
            // DG.AppController.optionMenuItems.about); "..." like the other Help items
            name: "About & Terms of Use...",
            action: () => {
              // the menu item is gone once the menu closes, so return focus to the Help menu button
              uiState.openAboutDialog("about", document.querySelector<HTMLElement>(".help-menu .menu-anchor"))
            }
          }
        ]
      },
      {
        className: "settings-menu",
        menuAnchorIcon: SettingsIcon,
        menuAnchorName: t("DG.ToolButtonData.optionMenu.title"),
        menu: [
          {
            icon: isToolbarTop ? ToolbarPositionLeftIcon : ToolbarPositionTopIcon,
            name: t(`V3.AppController.optionMenuItems.positionToolShelf${persistentState.toolbarPosition}`),
            action() {
              // The refreshMenuBarOnPersistentStateChange reaction rebuilds the
              // menu bar as soon as toolbarPosition changes, so no explicit
              // updateMenuBar call is needed here.
              persistentState.setToolbarPosition(isToolbarTop ? "Left" : "Top")
            }
          },
          { separator: true },
          {
            icon: isAccelOn ? GraphicsAccelOffIcon : GraphicsAccelOnIcon,
            name: t(`V3.AppController.optionMenuItems.graphicsAcceleration${isAccelOn ? "On" : "Off"}`),
            action() {
              // If accel is currently on, this click disables it (true);
              // if currently off, this click re-enables it (false). The
              // reaction rebuilds the menu bar; no explicit update needed.
              persistentState.setDisableGraphicsAcceleration(isAccelOn)
            }
          }
        ]
      }
    ],
    languageMenu: {
      currentLang: gLocale.current,
      options: locales.map(function (locale) {
                        return {
                          label: locale.langName,
                          langCode: locale.langCode,
                        }
                      }),
      onLangChanged: (langCode: string) => {
        gLocale.setCurrent(langCode)
        cfm.client.replaceMenu({
          menuAnchorIcon: FileMenuIcon,
          menuAnchorName: t("V3.fileMenu.fileMenuName"),
          menu: getFileMenuConfig(cfm),
        })
      }
    },
    languageAnchorIcon: LanguageMenuIcon,
  }
}

function isGoogleDriveAvailable() {
  const { protocol, hostname } = document.location
  return !!process.env.GOOGLE_DRIVE_APP_ID &&
    (protocol === "https:" || hostname === "localhost" || hostname === "127.0.0.1")
}

// partner documents open from `#file=partner:<name>` links, so `#file=examples:` never reaches one
function getDocumentsProvider(): CFMProviderOptions {
  const partnerDocuments = getPartnerSetting("partnerDocuments")
  if (partnerDocuments) {
    return {
      name: "readOnly",
      displayName: getPartnerSetting("partnerDocumentsLabel") ?? t("V3.Partner.documentsLabel"),
      urlDisplayName: "partner",
      json: partnerDocuments
    }
  }
  return {
    name: "readOnly",
    displayName: t("DG.fileMenu.provider.examples.displayName"),
    urlDisplayName: "examples",
    src: codapResourcesUrl("example-documents/index.json"),
    alphabetize: false
  }
}

export function getProviders(): Array<CFMProviderOptions | string> {
  const partnerStorageDemoLabel = getPartnerSetting("partnerStorageDemoLabel")
  return [
    getDocumentsProvider(),
    ...(partnerStorageDemoLabel ? [{ name: "placeholderStorage", displayName: partnerStorageDemoLabel }] : []),
    ...(isGoogleDriveAvailable() && !getPartnerSetting("hideGoogleDrive")
      ? [{
          name: "googleDrive",
          mimeType: "application/json",
          clientId: process.env.GOOGLE_DRIVE_CLIENT_ID,
          apiKey: process.env.GOOGLE_DRIVE_API_KEY,
          appId: process.env.GOOGLE_DRIVE_APP_ID
        }]
      : []),
    {
      name: "lara",
      patch: true,
      patchObjectHash(obj) {
        return obj.guid || JSON.stringify(obj)
      },
      logLaraData(obj) {
        handleLogLaraData(obj as unknown as Record<string, unknown>)
      }
    },
    {
      name: "documentStore",
      displayName: "Concord Cloud",
      deprecationPhase: 3,
      patch: true,
      patchObjectHash(obj) {
        return obj.guid || JSON.stringify(obj)
      }
    },
    ...(getPartnerSetting("hideLocalFile") ? [] : ["localFile"]),
    ...(DEBUG_CFM_LOCAL_STORAGE ? ["localStorage"] : [])
  ]
}

export interface IImportedFile {
  name: string;
  contents: string;
  object: File;
}

export interface IUseCloudFileManagerHookOptions {
  onFileOpened?: () => void;
  onUrlImported?: (url: string) => void;
  onFileImported?: (file: IImportedFile) => void;
}

let laraForwardingRegistered = false

export function useCloudFileManager(optionsArg: CFMAppOptions, hookOptions?: IUseCloudFileManagerHookOptions) {
  const {onFileOpened, onUrlImported, onFileImported} = hookOptions || {}
  const options = useRef(optionsArg)
  const rootRef = useRef<Root | undefined>()
  const containerRef = useRef<HTMLElement | null>(null)
  const cfm = useMemo(() => createCloudFileManager(), [])
  const cfmReadyResolver = useRef<() => void>()
  const cfmReadyPromise = useMemo(() => new Promise<void>((resolve) => {
    cfmReadyResolver.current = resolve
  }), [])

  useEffect(function initCfm() {

    const _options: CFMAppOptions = {
      autoSaveInterval: kCFMAutoSaveInterval,
      // When running in the Activity Player or any other embedded-LARA context, hide the hamburger menu
      hideMenuBar: hasInteractiveApiContext(),
      ui: {
        menuBar: getMenuBar(cfm),
        menuAnchorIcon: FileMenuIcon,
        menuAnchorName: t("V3.fileMenu.fileMenuName"),
        menu: getFileMenuConfig(cfm),
        clientToolBarPosition: "top",
        // above Chakra's modals, so a CFM alert isn't hidden behind Welcome, and below its popovers,
        // toasts and tooltips. The Google Picker rule in index.scss (1470/1471) must stay above these.
        modalZIndex: { dialog: 1450, alert: 1460 },
        ...(getPartnerSetting("hideLocalFile") ? { importDialog: { hideLocalFile: true } } : {})
      },
      renderRoot(content: React.ReactNode, container: HTMLElement) {
        if (container && !rootRef.current) {
          rootRef.current = createRoot(container)
          containerRef.current = container
        }
        renderRoot(rootRef.current, content)
      },
      appSetsWindowTitle: true, // CODAP takes responsibility for the window title
      // CODAP v3 does not reload on language change, so the save-before-change behavior is unnecessary.
      saveOnLanguageChange: false,
      wrapFileContent: false,
      isClientContent(content: unknown) {
        if (!content || typeof content !== "object") return false
        // presumed format of CODAP v2 document
        if ("metadata" in content && !!content.metadata) return true
        // presumed format of CODAP v3 document
        return isCodapDocument(content)
      },
      mimeType: 'application/json',
      localFileMimeType: 'application/octet-stream',
      readableMimeTypes: ['application/x-codap-document'],
      extension: "codap",
      readableExtensions: ["json", "", "codap", "codap3"],
      enableLaraSharing: true,
      log(_event: string, _eventData: any) {
        // Intentionally empty. CODAP logs are forwarded to CFM via a Logger listener
        // that calls cfmClient.log(). Activating this callback would create an
        // infinite loop: Logger -> cfmClient.log() -> appOptions.log -> Logger.
      },
      providers: getProviders(),
      appIcon: CODAPLogo,
      appFocusRingIcon: CODAPLogoFocus,
      secondaryLogo: getPartnerLogo(),
      ...options.current
    }

    cfm.init(_options)
    // PROTOTYPE (Mike, 12/28): the "Shared View Updated" alert gets the menu item's icon in its header
    markShareUpdateAlert(cfm)
    // PROTOTYPE: our names for some example documents (intro-dialog-menu.ts)
    renameExampleDocuments(cfm)

    // Forward all CODAP log events to CFM for LARA/Activity Player forwarding.
    // CFM PR #419 adds a listener in InteractiveApiProvider that forwards
    // cfmClient.log() events to lara-interactive-api's log() function.
    // Guard: only register once (React StrictMode may re-run this effect).
    if (!laraForwardingRegistered) {
      laraForwardingRegistered = true
      Logger.registerLogListener((logMessage) => {
        // NOTE: we have to destructure the parameters back into a plain object which CFM/AP
        // will restructure back in its log message processing.  The rest of the CODAP log message
        // is not forwarded since CFM/AP will use its own values for the other fields.
        cfm.client?.log(logMessage.event, logMessage.parameters ?? {})
      })
    }

    clientConnect(cfm, function cfmEventCallback(event: CloudFileManagerClientEvent) {
      handleCFMEvent(cfm.client, event)
      if (event.type === "openedFile" && onFileOpened) {
        onFileOpened()
      }
      if (event.type === "importedData") {
        if (event.data.url && onUrlImported) {
          onUrlImported(event.data.url)
        } else if (event.data.file && onFileImported) {
          onFileImported(event.data.file)
        }
      }
      const cfmReadyEvents = ["fileOpened", "ready"]
      if (cfmReadyEvents.includes(event.type)) {
        cfmReadyResolver.current?.()
      }
    })

    appState.setCFM(cfm)
  }, [cfm, onFileOpened, onUrlImported, onFileImported])

  useEffect(function refreshMenuBarOnPersistentStateChange() {
    // Rebuild the menu bar whenever PersistentState fields read by getMenuBar
    // change (e.g., from cross-tab storage sync). Without this, this tab's
    // settings menu items display stale labels/icons and the action() closures
    // toggle the wrong direction.
    return reaction(
      () => [persistentState.toolbarPosition, persistentState.disableGraphicsAcceleration],
      () => cfm.client.updateMenuBar(getMenuBar(cfm))
    )
  }, [cfm])

  useEffect(() => {
    // Ideally, the CFM would be responsible for marking its images as non-draggable,
    // but since the code for rendering icons is scattered around, we do it here
    // for simplicity. If the CFM is ever updated to make its icons non-draggable,
    // this code can be removed.
    const container = containerRef.current
    if (!container) return

    // Set draggable="false" on all current images
    const setImagesNonDraggable = (root: HTMLElement) => {
      const images = root.querySelectorAll("img")
      images.forEach(img => {
        img.setAttribute("draggable", "false")
      })
    }

    setImagesNonDraggable(container)

    // Observe for dynamically added images
    const observer = new MutationObserver((mutations) => {
      mutations.forEach(mutation => {
        mutation.addedNodes.forEach(node => {
          if (node.nodeType === 1) { // ELEMENT_NODE
            const element = node as HTMLElement
            if (element.tagName === "IMG") {
              element.setAttribute("draggable", "false")
            } else {
              setImagesNonDraggable(element)
            }
          }
        })
      })
    })

    observer.observe(container, { childList: true, subtree: true })
    return () => observer.disconnect()
  }, [containerRef])

  return { cfm, cfmReadyPromise }
}
