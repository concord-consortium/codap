import {
  Badge, Button, Checkbox, Input, ModalBody, ModalFooter, ModalHeader, VisuallyHidden
} from "@chakra-ui/react"
import { clsx } from "clsx"
import { observer } from "mobx-react-lite"
import React, { RefObject, useEffect, useMemo, useRef, useState } from "react"
import build from "../../../build_number.json"
import pkg from "../../../package.json"
// PROTOTYPE (intro screens, Mike 12/23): the About dialog restyled to match the intro (Welcome) dialog: its logo,
// close button and open-link icon
import CloseModalIcon from "../../prototype/intro-dialog/close-modal-icon.svg"
import ChevronIcon from "../../assets/icons/arrow.svg"
import FormatCodeIcon from "../../assets/icons/inspector-panel/format-code-icon.svg"
import InfoIcon from "../../prototype/intro-dialog/info-icon.svg"
import { OpenLinkText } from "../../prototype/intro-dialog/open-link-text"
import ModalLogo from "../../prototype/intro-dialog/splash/modal-logo.nosvgo.svg"
import { introPartnerState } from "../../prototype/intro-dialog/intro-dialog-menu"
import { getPartnerLogo, getPartnerTerms } from "../../models/partner-settings/partner-branding"
import { getPartnerSetting } from "../../models/partner-settings/partner-settings"
import { persistentState } from "../../models/persistent-state"
import { AboutDialogView } from "../../models/ui-state-types"
import { t, translateToElements } from "../../utilities/translation/translate"
import { getBuildAssetUrl } from "../../utilities/urls"
import { displayVersion } from "../../utilities/version-utils"
import { CodapModal } from "../codap-modal"
import { ExternalLink } from "../common/external-link"
import {
  kLicensingEmail, kLicensingUrl, kMitLicenseFile, kSourceCodeUrl, kTermsOfUseUrl, kThirdPartyNoticesFile
} from "./about-dialog-constants"
import { IOssLibrary, OssLibrariesState, useOssLibraries } from "./use-oss-libraries"

import "../codap-modal-v3.scss"
import "./about-dialog.scss"

interface IProps {
  isOpen: boolean
  initialView: AboutDialogView
  returnFocusRef?: RefObject<HTMLElement>
  onClose: () => void
}

// PROTOTYPE: the intro dialog's height (kIntroDialogHeight in intro-dialog.tsx), and a width that fits the About
// view in it without scrolling
// 635px is the narrowest that keeps every line break of the About and Libraries text as it was at 640px (measured
// 1px at a time; at 634px "texts:" in the Libraries footnote wraps) (Mike, 12/23; was 680, 670, 660, then 640px)
const kAboutDialogWidth = "635px"
const kAboutDialogHeight = "589px"

export function AboutDialog({ isOpen, initialView, returnFocusRef, onClose }: IProps) {
  const [view, setView] = useState<AboutDialogView>(initialView)

  // Reset the view and save the focus ref when the dialog opens, rather than in an effect,
  // so the initial view is rendered before Chakra moves focus into the dialog.
  const [wasOpen, setWasOpen] = useState(isOpen)
  const [openedReturnFocusRef, setOpenedReturnFocusRef] = useState(returnFocusRef)
  if (isOpen !== wasOpen) {
    setWasOpen(isOpen)
    if (isOpen) {
      setView(initialView)
      setOpenedReturnFocusRef(returnFocusRef)
    }
  }

  const closeButtonRef = useRef<HTMLButtonElement>(null)
  const acknowledgementsButtonRef = useRef<HTMLButtonElement>(null)
  const getStartedButtonRef = useRef<HTMLButtonElement>(null)
  const pendingFocusRef = useRef<RefObject<HTMLElement>>()
  const librariesState = useOssLibraries(isOpen && view !== "welcome")

  // Move focus to the element `showView()` asked for once the new view has rendered.
  useEffect(() => {
    pendingFocusRef.current?.current?.focus()
    pendingFocusRef.current = undefined
  }, [view])

  function showView(newView: AboutDialogView, focusTarget: RefObject<HTMLElement>) {
    pendingFocusRef.current = focusTarget
    setView(newView)
  }

  const titles: Record<AboutDialogView, string> = {
    welcome: t("V3.AboutDialog.welcome.title"),
    // PROTOTYPE (Mike, 12/23): each title matches the button that opens it: the intro dialog's "About & Terms of
    // Use" (was "About CODAP", DG.AppController.showAboutTitle) and the Acknowledgments button's own label (was
    // "Open-source libraries", V3.AboutDialog.libraries.title)
    about: "About & Terms of Use",
    libraries: t("V3.AboutDialog.acknowledgementsButton")
  }

  return (
    <CodapModal
      closeOnOverlayClick={false}
      data-testid="about-dialog"
      isOpen={isOpen}
      onClose={onClose}
      isCentered={true}
      isDraggable={false}
      modalWidth={kAboutDialogWidth}
      modalHeight={kAboutDialogHeight}
      initialRef={initialView === "welcome" ? getStartedButtonRef : undefined}
      finalFocusRef={openedReturnFocusRef}
      // CodapModal passes returnFocusOnClose through even when it's undefined, which overrides Chakra's default
      // of true. Without a returnFocusRef, focus should return to whatever had it before the dialog opened.
      returnFocusOnClose={true}
    >
      {/* The row uses the same classes as other v3 modal headers so it gets the same styling. */}
      <div className="chakra-modal__header codap-modal-header-v3" data-testid="codap-modal-header">
        {/* PROTOTYPE: no Back button on the Libraries view (Mike, 12/23); the Close button and Escape close
            the dialog */}
        {/* PROTOTYPE (Mike, 12/23): each header starts with the icon of the button that opens it: the info icon (the
            intro dialog's "About & Terms of Use") and the </> icon (the Acknowledgments button) */}
        {view === "about" &&
          <InfoIcon className="about-dialog-header-icon" aria-hidden="true" focusable="false"/>
        }
        {view === "libraries" &&
          <FormatCodeIcon className="about-dialog-header-icon" aria-hidden="true" focusable="false"/>
        }
        {/* Chakra names the dialog with the full text of ModalHeader, so only the title goes in it. */}
        <ModalHeader as="h2" className={`codap-header-title-v3${view !== "welcome" ? " with-icon" : ""}`}
            p={0} flex="1" boxShadow="none">
          {titles[view]}
        </ModalHeader>
        {/* PROTOTYPE: the intro dialog's close button (44px, its icon and states) in place of ModalCloseButton */}
        <button type="button" ref={closeButtonRef} className="about-dialog-close" aria-label={t("V3.general.close")}
          onClick={onClose} data-testid="modal-close-button"
        >
          <CloseModalIcon aria-hidden="true" focusable="false"/>
        </button>
      </div>
      <ModalBody p={0}>
        <div className={`about-dialog-body about-dialog-body-${view}`}>
          {view === "welcome" && <WelcomeView/>}
          {view === "about" &&
            <AboutView
              acknowledgementsButtonRef={acknowledgementsButtonRef}
              librariesState={librariesState}
              onShowLibraries={() => showView("libraries", closeButtonRef)}
            />
          }
          {view === "libraries" && <LibrariesView librariesState={librariesState}/>}
        </div>
      </ModalBody>
      {/* PROTOTYPE (Mike, 12/23): no footer on the About view (the header's Close and Escape close the dialog); the
          Libraries view's footer has only Back, on the right, as the intro dialog's "Open a document" view. The
          welcome view keeps its footer for "Get started" and "Don't show this again". */}
      {view === "libraries" &&
        <ModalFooter className="about-dialog-footer about-dialog-footer-libraries">
          <Button className="about-dialog-action back" variant="v3Clear"
            onClick={() => showView("about", acknowledgementsButtonRef)} data-testid="about-dialog-footer-back"
          >
            <ChevronIcon className="about-dialog-chevron left" aria-hidden="true" focusable="false"/>
            {t("V3.general.back")}
          </Button>
        </ModalFooter>
      }
      {view === "welcome" &&
        <ModalFooter className="about-dialog-footer">
          <WelcomeFooter
            getStartedButtonRef={getStartedButtonRef}
            onShowAbout={() => showView("about", closeButtonRef)}
            onClose={onClose}
          />
        </ModalFooter>
      }
    </CodapModal>
  )
}

function projectCountText(count: number) {
  return count === 1
    ? t("V3.AboutDialog.projectCount")
    : t("V3.AboutDialog.projectCountPlural", { vars: { count } })
}

function resultCountText(count: number) {
  return count === 1
    ? t("V3.AboutDialog.libraries.resultCount")
    : t("V3.AboutDialog.libraries.resultCountPlural", { vars: { count } })
}

function matchesQuery(library: IOssLibrary, lowerCaseQuery: string) {
  return library.name.toLowerCase().includes(lowerCaseQuery) ||
    library.license.toLowerCase().includes(lowerCaseQuery)
}

function CodapLogo() {
  // PROTOTYPE: the intro dialog's logo (204×63) in place of the 240px PNG
  return <ModalLogo className="about-dialog-logo" role="img" aria-label={t("V3.AboutDialog.logoAlt")}/>
}

function PartnerIdentity() {
  const [logoFailed, setLogoFailed] = useState(false)
  const logo = logoFailed ? undefined : getPartnerLogo()
  const name = getPartnerSetting("partnerName")
  if (!logo && !name) return null
  return (
    <div className={`about-dialog-partner${logo && name ? " with-name" : ""}`} data-testid="about-dialog-partner">
      {logo &&
        <img className="about-dialog-partner-logo" src={logo.url} alt={logo.alt}
          onError={() => setLogoFailed(true)} data-testid="about-dialog-partner-logo"/>
      }
      {name && <span className="about-dialog-partner-name" data-testid="about-dialog-partner-name">{name}</span>}
    </div>
  )
}

// PROTOTYPE (Mike, 12/25): with the prototype panel's "Partner logo, examples, and about" switch on, the partner logo's
// stand-in sits 20px to the right of ours, our logo's size, as in the intro dialog
const Logos = observer(function Logos() {
  return (
    <div className={clsx("about-dialog-logos", { "with-partner-stand-in": introPartnerState.on })}>
      <CodapLogo/>
      {introPartnerState.on &&
        <div className="about-dialog-partner-stand-in" data-testid="about-dialog-partner-stand-in">Partner logo</div>
      }
      <PartnerIdentity/>
    </div>
  )
})

// PROTOTYPE (Mike, 12/25): with the prototype panel's partner switch on, a partner's terms link on its own line under
// ours. A stand-in: it goes nowhere when clicked
const PartnerTermsStandIn = observer(function PartnerTermsStandIn() {
  if (!introPartnerState.on) return null
  return (
    <div className="about-dialog-links-line">
      <a href="#" onClick={e => e.preventDefault()} data-testid="about-dialog-links-partner-terms-stand-in">
        <OpenLinkText text="Partner Learning Terms of Use" iconClassName="about-dialog-open-link-icon"/>
      </a>
    </div>
  )
})

interface IAboutViewProps {
  acknowledgementsButtonRef: React.RefObject<HTMLButtonElement>
  librariesState: OssLibrariesState
  onShowLibraries: () => void
}

function AboutView({ acknowledgementsButtonRef, librariesState, onShowLibraries }: IAboutViewProps) {
  const version = displayVersion(pkg.version)
  // PROTOTYPE (Mike, 12/23): the copyright reads 2027 now (was this year, 2026); the clock's year once it's later
  const year = Math.max(new Date().getFullYear(), 2027)
  const partnerTerms = getPartnerTerms()
  return (
    <>
      <div className="about-dialog-identity">
        <Logos/>
        {/* PROTOTYPE: grouped so they can sit beside the logo, as the intro dialog's tagline does */}
        <div className="about-dialog-identity-text">
          <div className="about-dialog-full-name">{t("V3.app.fullName")}</div>
          <div className="about-dialog-version">
            {t("V3.AboutDialog.version", { vars: { version, build: build.buildNumber } })}
          </div>
          <div className="about-dialog-copyright">{t("V3.AboutDialog.copyright", { vars: { year } })}</div>
        </div>
      </div>
      <hr className="about-dialog-divider"/>
      <h3 className="about-dialog-heading">{t("V3.AboutDialog.license.heading")}</h3>
      <p className="about-dialog-text">
        {translateToElements("V3.AboutDialog.license.p1", {
          freeOpenSource: <strong>{t("V3.AboutDialog.license.freeOpenSource")}</strong>,
          mitLicense:
            <ExternalLink href={getBuildAssetUrl(kMitLicenseFile)} data-testid="about-dialog-license-mit">
              <OpenLinkText text={t("V3.AboutDialog.license.mitLicense")} iconClassName="about-dialog-open-link-icon"/>
            </ExternalLink>
        })}
      </p>
      <p className="about-dialog-text">
        {translateToElements("V3.AboutDialog.license.p2", {
          yourUse: <strong>{t("V3.AboutDialog.license.yourUse")}</strong>,
          termsOfUse:
            <ExternalLink href={kTermsOfUseUrl} data-testid="about-dialog-license-terms-of-use">
              <OpenLinkText text={t("V3.AboutDialog.termsOfUse")} iconClassName="about-dialog-open-link-icon"/>
            </ExternalLink>,
          licensingPage:
            <ExternalLink href={kLicensingUrl} data-testid="about-dialog-license-licensing-page">
              <OpenLinkText text={t("V3.AboutDialog.license.licensingPage")}
                iconClassName="about-dialog-open-link-icon"/>
            </ExternalLink>,
          licensingEmail:
            <a href={`mailto:${kLicensingEmail}`} data-testid="about-dialog-license-email">{kLicensingEmail}</a>
        })}
      </p>
      <hr className="about-dialog-divider"/>
      <div className="about-dialog-links">
        <ExternalLink href={kTermsOfUseUrl} data-testid="about-dialog-links-terms-of-use">
          <OpenLinkText text={t("V3.AboutDialog.termsOfUse")} iconClassName="about-dialog-open-link-icon"/>
        </ExternalLink>
        {partnerTerms &&
          <ExternalLink href={partnerTerms.url} data-testid="about-dialog-links-partner-terms-of-use">
            <OpenLinkText text={partnerTerms.label} iconClassName="about-dialog-open-link-icon"/>
          </ExternalLink>
        }
        <ExternalLink href={kLicensingUrl} data-testid="about-dialog-links-licensing">
          <OpenLinkText text={t("V3.AboutDialog.links.licensingDetails")} iconClassName="about-dialog-open-link-icon"/>
        </ExternalLink>
        <ExternalLink href={kSourceCodeUrl} data-testid="about-dialog-links-source-code">
          <OpenLinkText text={t("V3.AboutDialog.links.sourceCode")} iconClassName="about-dialog-open-link-icon"/>
        </ExternalLink>
        <PartnerTermsStandIn/>
      </div>
      <Button ref={acknowledgementsButtonRef} className="about-dialog-action" variant="v3Clear" size="sm" width="100%"
          justifyContent="space-between" onClick={onShowLibraries} data-testid="about-dialog-acknowledgements">
        {/* PROTOTYPE (Mike, 12/23): CODAP's text-tile "Code" icon (</>) before the label */}
        <span className="about-dialog-acknowledgements-label">
          <FormatCodeIcon className="about-dialog-action-icon" aria-hidden="true" focusable="false"/>
          {t("V3.AboutDialog.acknowledgementsButton")}
        </span>{" "}
        {/* PROTOTYPE (Mike, 12/23): CODAP's 24px chevron icon, pointing right, in place of the "›" character */}
        <span className="about-dialog-acknowledgements-count">
          {librariesState.libraries && projectCountText(librariesState.libraries.length)}
          <ChevronIcon className="about-dialog-chevron right" aria-hidden="true" focusable="false"/>
        </span>
      </Button>
    </>
  )
}

function WelcomeView() {
  return (
    <div className="about-dialog-identity">
      <Logos/>
      <p className="about-dialog-text welcome-dialog-margin">{t("V3.AboutDialog.welcome.intro")}</p>
    </div>
  )
}

interface IWelcomeFooterProps {
  getStartedButtonRef: RefObject<HTMLButtonElement>
  onShowAbout: () => void
  onClose: () => void
}

const WelcomeFooter = observer(function WelcomeFooter({
  getStartedButtonRef, onShowAbout, onClose
}: IWelcomeFooterProps) {
  return (
    <>
      <Checkbox
        size="sm"
        mr="auto"
        isChecked={persistentState.hideWelcome}
        data-testid="about-dialog-hide-welcome"
        onChange={e => persistentState.setHideWelcome(e.target.checked)}
      >
        {t("V3.AboutDialog.welcome.dontShowAgain")}
      </Checkbox>
      <Button className="about-dialog-action" size="xs" variant="v3Clear" ml="3" onClick={onShowAbout}
          data-testid="about-dialog-show-about">
        {t("V3.AboutDialog.welcome.aboutButton")}
      </Button>
      <Button
        ref={getStartedButtonRef}
        className="about-dialog-action primary"
        size="xs"
        variant="v3Default"
        ml="3"
        onClick={onClose}
        data-testid="about-dialog-get-started"
      >
        {t("V3.AboutDialog.welcome.getStarted")}
      </Button>
    </>
  )
})

interface ILibrariesViewProps {
  librariesState: OssLibrariesState
}

function LibrariesView({ librariesState }: ILibrariesViewProps) {
  const [query, setQuery] = useState("")
  const lowerCaseQuery = query.trim().toLowerCase()
  const matches = useMemo(() => {
    const libraries = librariesState.libraries ?? []
    return libraries.filter(library => matchesQuery(library, lowerCaseQuery))
  }, [librariesState, lowerCaseQuery])

  function renderLibraries() {
    if (librariesState.status === "loading") {
      return <p className="about-dialog-library-status">{t("V3.AboutDialog.libraries.loading")}</p>
    }
    if (librariesState.status === "error") {
      return <p className="about-dialog-library-status">{t("V3.AboutDialog.libraries.loadError")}</p>
    }
    if (matches.length === 0) {
      return (
        <p className="about-dialog-library-status">
          {t("V3.AboutDialog.libraries.noMatches", { vars: { query: query.trim() } })}
        </p>
      )
    }
    return (
      <ul>
        {matches.map(({ name, version, license }) => (
          <li key={`${name}@${version}`} className="about-dialog-library">
            <span className="about-dialog-library-name">{name}</span>
            <span>{version}</span>
            <Badge>{license}</Badge>
          </li>
        ))}
      </ul>
    )
  }

  const searchLabel = t("V3.AboutDialog.libraries.searchLabel")
  return (
    <>
      <p>{t("V3.AboutDialog.libraries.intro")}</p>
      <Input
        className="about-dialog-library-search"
        size="sm"
        mt="3"
        value={query}
        onChange={e => setQuery(e.target.value)}
        placeholder={searchLabel}
        aria-label={searchLabel}
        data-testid="about-dialog-library-search"
      />
      {/* PROTOTYPE (Mike, 12/28): a frame around the list, so the list can be cropped to its corners */}
      <div className="about-dialog-library-list-frame">
        <div
          className="about-dialog-library-list"
          tabIndex={0}
          role="region"
          aria-label={t("V3.AboutDialog.libraries.title")}
        >
          {renderLibraries()}
        </div>
      </div>
      <VisuallyHidden aria-live="polite">
        {librariesState.status === "loaded" ? resultCountText(matches.length) : ""}
      </VisuallyHidden>
      {/* PROTOTYPE (Mike, 12/28): CODAP's sentence (V3.AboutDialog.libraries.footer), moved down so its link, on the
          second line, sits where the About view's "Terms of Use" is. The link in sentence case, as the About view's
          links (was THIRD-PARTY-NOTICES, the file's name); that link text isn't translated. */}
      <p className="about-dialog-libraries-footer">
        {translateToElements("V3.AboutDialog.libraries.footer", {
          noticesLink:
            <ExternalLink href={getBuildAssetUrl(kThirdPartyNoticesFile)}
              data-testid="about-dialog-libraries-notices">
              <OpenLinkText text="Third-party notices" iconClassName="about-dialog-open-link-icon"/>
            </ExternalLink>
        })}
      </p>
    </>
  )
}
