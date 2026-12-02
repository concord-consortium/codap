# Implementation Plan: Partner Branding in CODAP

**Jira**: https://concord-consortium.atlassian.net/browse/CODAP-1762
**Requirements Spec**: [requirements.md](requirements.md)
**Status**: **In Development**

## Implementation Plan

Six commits on CODAP-1759's branch. The dependency commit comes first and holds only `package.json` and `package-lock.json`. The header step passes CFM's `secondaryLogo`, which CFM 2.3.2's `CFMAppOptions` lacks, so that step compiles only on top of the pin; the helpers, About dialog, welcome and docs steps don't depend on CFM. Each step compiles and passes its tests with only the steps before it applied.

**Before CFM-25's prerelease is on npm.** `npm view @concord-consortium/cloud-file-manager dist-tags` shows whether `next` is `2.4.0-pre.1`. Until it is, `npm install` of the pin fails, so build and test the code steps against a yalc link of CFM-25's build (in CFM-25's checkout, `npm run build:library` then `yalc publish`; at the repo root, `yalc link @concord-consortium/cloud-file-manager`). `link` leaves `package.json` and the lockfile untouched, and `.yalc/` and `yalc.lock` are already in `.gitignore`. Commit the code steps on the link, and make the dependency commit once the prerelease is published, then move it to the front with a rebase. Never commit anything yalc made: before each commit, `git status` shows only the step's files. Don't push the branch before the dependency commit is in it: CI's `npm ci` installs CFM 2.3.2 from the lockfile, which has no `secondaryLogo`, so the header step fails the type check and its menu bar test.

### Pin CFM to CFM-25's prerelease

**Summary**: CODAP depends on CFM `2.4.0-pre.1` exactly, which adds `secondaryLogo` (and CFM-25's other options, used by CODAP-1763). Dependency files only (R16).

**Files affected**:
- `package.json`: `"@concord-consortium/cloud-file-manager": "~2.3.2"` becomes `"2.4.0-pre.1"`.
- `package-lock.json`: from `npm install @concord-consortium/cloud-file-manager@2.4.0-pre.1 --save-exact`.

**Estimated diff size**: ~10 lines.

`2.4.0-pre.1` differs from `2.3.2` only by CFM-25's commits, so nothing else in CFM changes for CODAP. After the install, `npm ls @concord-consortium/cloud-file-manager` shows `2.4.0-pre.1`, and `npm run build:tsc` and the existing Jest suites pass.

---

### Add partner logo and terms helpers

**Summary**: One module turns the applied config into what the UI shows: the logo's URL and alt text, and the terms link with its label. The header, the Help menu and the About dialog all read these, so the URL rule and the label rule live in one place (R1, R7).

**Files affected**:
- `src/models/partner-settings/partner-branding.ts` (new)
- `src/models/partner-settings/partner-branding.test.ts` (new)
- `src/utilities/translation/lang/en-US.json5`: two strings as their own group, set off by blank lines like the groups around them, between `V3.ExternalLink.opensInNewTab` and the `V3.AboutDialog` strings.

**Estimated diff size**: ~100 lines.

```ts
// src/models/partner-settings/partner-branding.ts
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
```

```json5
    "V3.Partner.termsOfUse": "Partner Terms of Use",
    "V3.Partner.termsOfUseNamed": "%{partnerName} Terms of Use",
```

The environment is derived from `window.location` with `getPartnerEnvironment`, the same call `startPartnerConfigLoad` makes, so the logo is read from the location the config came from. The module imports app code (`translate`, the MobX store), so it stays out of `partner-environment.ts`, which the mock and authoring pages import on their own.

Tests (`partner-branding.test.ts`, `afterEach` calls `partnerSettings.setSettings({})`):

```ts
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
```

---

### Show the partner logo in the header and the terms link in the Help menu

**Summary**: CODAP passes the logo to CFM's `secondaryLogo` and adds a Help menu item for the partner's terms after Privacy Page (R1, R6, R7, R8).

**Files affected**:
- `src/lib/cfm/use-cloud-file-manager.ts`
- `src/lib/cfm/use-cloud-file-manager.test.tsx`

**Estimated diff size**: ~75 lines.

```ts
// import, beside the other models imports
import { getPartnerLogo, getPartnerTerms } from "../../models/partner-settings/partner-branding"

// getMenuBar()
  const isAccelOn = !persistentState.disableGraphicsAcceleration
  const partnerTerms = getPartnerTerms()
  // ...
          {
            icon: PrivacyPolicyIcon,
            name: t("DG.AppController.optionMenuItems.toPrivacyPage"),
            action: () => window.open(privacyPolicyURL, "_blank")
          },
          ...(partnerTerms
            ? [{
                icon: PrivacyPolicyIcon,
                name: partnerTerms.label,
                testId: "partner-terms-of-use",
                action: () => window.open(partnerTerms.url, "_blank", "noopener")
              }]
            : []),
          { separator: true },

// useCloudFileManager(), in _options
      appIcon: CODAPLogo,
      appFocusRingIcon: CODAPLogoFocus,
      secondaryLogo: getPartnerLogo(),
      ...options.current
```

`secondaryLogo` is `undefined` without a logo, which CFM treats as unset. The Help item reuses Privacy Page's page icon. Its `testId` renders as `cfm-menuitem-custom-partner-terms-of-use`; without one CFM would derive the test id from the label, which holds the partner's name. `getMenuBar` is rebuilt when persistent state changes, and the item is rebuilt with it; the settings don't change after startup.

Tests, added to `use-cloud-file-manager.test.tsx` (imports `PartnerConfigId` and `partnerSettings`; each block's `afterEach` calls `partnerSettings.setSettings({})`). The new `describe` goes after `describe("useCloudFileManager")`: the hook registers its log listener only once per module (`laraForwardingRegistered`), and the existing "forwards Logger events" test needs to be the first to render the hook.

```tsx
describe("useCloudFileManager partner logo", () => {
  afterEach(() => {
    partnerSettings.setSettings({})
  })

  async function renderMenuBar() {
    render(<div id="container-div" data-testid="container-div"/>)
    renderHook(() => useCloudFileManager({ appOrMenuElemId: "container-div" }))
    // eslint-disable-next-line testing-library/no-node-access
    await waitFor(() => expect(document.querySelector(".menu-bar")).toBeInTheDocument())
  }

  it("shows the partner logo in the menu bar", async () => {
    partnerSettings.applyConfig("QrXXPTPCttyaWzII6app" as PartnerConfigId, {
      partnerLogo: { file: "logo-1.png", alt: "Example Partner Learning logo" }
    })
    await renderMenuBar()
    const logo = screen.getByTestId("cfm-menu-bar-secondary-logo")
    expect(logo).toHaveAttribute("alt", "Example Partner Learning logo")
    expect(logo).toHaveAttribute("src",
      "https://token-service-files.s3.amazonaws.com/codap-partner-config/QrXXPTPCttyaWzII6app/logo-1.png")
  })

  it("shows no partner logo without a partner config", async () => {
    await renderMenuBar()
    expect(screen.queryByTestId("cfm-menu-bar-secondary-logo")).not.toBeInTheDocument()
  })
})

// in describe("getMenuBar"), with partnerSettings.setSettings({}) added to its afterEach
  function getHelpMenuItems() {
    const menuBar = getMenuBar({} as CloudFileManager)
    return menuBar.otherMenus.find(menu => menu.className === "help-menu")!.menu as
      Array<{ name?: string, testId?: string, action?: () => void }>
  }

  it("has no partner terms item without a partner config", () => {
    expect(getHelpMenuItems().map(item => item.name)).toEqual([
      "Help Pages and Videos...", "Help Forum...", "The CODAP Project...", "Privacy Page...", undefined,
      "About CODAP..."
    ])
  })

  it("lists the partner's terms after the Privacy Policy item, opening them with noopener", () => {
    partnerSettings.applyConfig("QrXXPTPCttyaWzII6app" as PartnerConfigId, {
      partnerName: "Example Partner Learning", partnerTermsUrl: "https://example.org/terms"
    })
    const items = getHelpMenuItems()
    expect(items.map(item => item.name)).toEqual([
      "Help Pages and Videos...", "Help Forum...", "The CODAP Project...", "Privacy Page...",
      "Example Partner Learning Terms of Use", undefined, "About CODAP..."
    ])
    expect(items[4].testId).toBe("partner-terms-of-use")
    const spyOpen = jest.spyOn(window, "open").mockImplementation(() => null)
    items[4].action!()
    expect(spyOpen).toHaveBeenCalledWith("https://example.org/terms", "_blank", "noopener")
    spyOpen.mockRestore()
  })
```

The rendered menu bar test runs against the real CFM build, so it shows `secondaryLogo` reaching CFM's header rather than only being passed. Where CFM places the logo is CFM-25's to test.

---

### Show the partner logo, name and terms link in the About dialog

**Summary**: In both views the partner logo sits beside the CODAP logo, centered on it, with the partner name directly under it; the About view's links row gets the terms link after Concord's Terms of Use. A logo that fails to load is hidden (R2, R3, R4, R6, R7, R8, R12, R13).

**Files affected**:
- `src/components/about-dialog/about-dialog.tsx`
- `src/components/about-dialog/about-dialog.scss`
- `src/components/about-dialog/about-dialog.test.tsx`

**Estimated diff size**: ~160 lines.

```tsx
// imports
import { getPartnerLogo, getPartnerTerms } from "../../models/partner-settings/partner-branding"
import { getPartnerSetting } from "../../models/partner-settings/partner-settings"

// after CodapLogo()
interface IPartnerIdentityProps {
  showName?: boolean
}

function PartnerIdentity({ showName }: IPartnerIdentityProps) {
  const [logoFailed, setLogoFailed] = useState(false)
  const logo = logoFailed ? undefined : getPartnerLogo()
  const name = showName ? getPartnerSetting("partnerName") : undefined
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

interface ILogosProps {
  showPartnerName?: boolean
}

function Logos({ showPartnerName }: ILogosProps) {
  return (
    <div className="about-dialog-logos">
      <CodapLogo/>
      <PartnerIdentity showName={showPartnerName}/>
    </div>
  )
}

// AboutView: const partnerTerms = getPartnerTerms() after `year`; the identity block starts with
      <div className="about-dialog-identity">
        <Logos showPartnerName={true}/>
// and in the links row, directly after Concord's Terms of Use link
        {partnerTerms &&
          <ExternalLink href={partnerTerms.url} showArrow={true} data-testid="about-dialog-links-partner-terms-of-use">
            {partnerTerms.label}
          </ExternalLink>
        }

// WelcomeView
      <Logos showPartnerName={true}/>
      <p className="about-dialog-text welcome-dialog-margin">{t("V3.AboutDialog.welcome.intro")}</p>
```

```scss
  // in .about-dialog-body: .about-dialog-logo gains `flex-shrink: 0;` before its `width: 240px;`, then,
  // after .about-dialog-copyright
  .about-dialog-logos {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 16px;
  }

  .about-dialog-partner {
    display: grid;
    justify-items: center;
    max-width: 180px;
    overflow-wrap: anywhere;
    text-align: center;

    // the empty first row matches the name's height, so the logo stays centered on the CODAP logo
    &.with-name {
      grid-template-rows: 1fr auto 1fr;
      row-gap: 4px;

      .about-dialog-partner-logo {
        grid-row: 2;
      }

      .about-dialog-partner-name {
        grid-row: 3;
        align-self: start;
      }
    }
  }

  .about-dialog-partner-logo {
    max-height: 72px;
    max-width: 180px;
  }
```

Partner text reaches the page only as a React text child (`{name}`, `{partnerTerms.label}`) or an attribute (`alt`, `href`, `src`). `PartnerIdentity` isn't an observer: settings are fixed before CODAP renders. With a name under the logo, the partner block is a three-row grid whose empty first row matches the name's height, so the partner logo's center stays on the CODAP logo's while the name sits right under it. Both views pass `showPartnerName`; the prop stays so a view can leave the name out. Each view mounts its own `PartnerIdentity`, so a failed logo is retried when the view changes and hidden again by the same error. Without a partner config the logos row holds only the CODAP logo, centered as before. The CODAP logo (240 pixels) plus the gap and the 180-pixel partner block fit the dialog's 500-pixel body. With a terms link the links row holds four links and wraps to two lines.

Tests, a `describe("partner branding")` inside `describe("AboutDialog")` (imports `fireEvent`, `PartnerConfigId` and `partnerSettings`):

```tsx
  describe("partner branding", () => {
    const kId = "QrXXPTPCttyaWzII6app" as PartnerConfigId
    const kLogoUrl = "https://token-service-files.s3.amazonaws.com/codap-partner-config/QrXXPTPCttyaWzII6app/logo-1.png"
    const kSettings = {
      partnerName: "Example Partner Learning",
      partnerLogo: { file: "logo-1.png", alt: "Example Partner Learning logo" },
      partnerTermsUrl: "https://example.org/terms"
    }

    beforeEach(() => {
      persistentState.setHideWelcome(false)
    })

    afterEach(() => {
      jest.restoreAllMocks()
      partnerSettings.setSettings({})
    })

    it("shows nothing of a partner without a partner config", async () => {
      await setup()
      expect(screen.queryByTestId("about-dialog-partner")).not.toBeInTheDocument()
      expect(screen.queryByTestId("about-dialog-links-partner-terms-of-use")).not.toBeInTheDocument()
    })

    it("shows the partner's logo and name in the About view, the logo not focusable", async () => {
      partnerSettings.applyConfig(kId, kSettings)
      await setup()
      const logo = screen.getByRole("img", { name: "Example Partner Learning logo" })
      expect(logo).toHaveAttribute("src", kLogoUrl)
      expect(logo).not.toHaveAttribute("tabindex")
      expect(screen.getByTestId("about-dialog-partner-name")).toHaveTextContent("Example Partner Learning")
      expect(screen.getByTestId("about-dialog-partner")).toHaveClass("with-name")
      expect(screen.getByRole("img", { name: "CODAP, a product of The Concord Consortium" })).toBeInTheDocument()
    })

    it("shows the partner's name on its own without a logo", async () => {
      partnerSettings.applyConfig(kId, { partnerName: "Example Partner Learning" })
      await setup()
      expect(screen.getByTestId("about-dialog-partner-name")).toHaveTextContent("Example Partner Learning")
      expect(screen.queryByTestId("about-dialog-partner-logo")).not.toBeInTheDocument()
      expect(screen.getByTestId("about-dialog-partner")).not.toHaveClass("with-name")
    })

    it("shows the partner's logo and name in the welcome view", async () => {
      partnerSettings.applyConfig(kId, kSettings)
      await setup("welcome")
      expect(screen.getByRole("img", { name: "Example Partner Learning logo" })).toHaveAttribute("src", kLogoUrl)
      expect(screen.getByTestId("about-dialog-partner-name")).toHaveTextContent("Example Partner Learning")
      expect(screen.getByTestId("about-dialog-partner")).toHaveClass("with-name")
    })

    it("hides a partner logo that fails to load", async () => {
      partnerSettings.applyConfig(kId, { partnerLogo: kSettings.partnerLogo })
      await setup("welcome")
      fireEvent.error(screen.getByTestId("about-dialog-partner-logo"))
      expect(screen.queryByTestId("about-dialog-partner-logo")).not.toBeInTheDocument()
    })

    it("links the partner's terms after Concord's Terms of Use, labeled with the partner's name", async () => {
      partnerSettings.applyConfig(kId, kSettings)
      await setup()
      const link = screen.getByRole("link", { name: "Example Partner Learning Terms of Use (opens in a new tab)" })
      expect(link).toHaveAttribute("href", "https://example.org/terms")
      expect(link).toHaveAttribute("target", "_blank")
      expect(link).toHaveAttribute("rel", "noopener noreferrer")
      // eslint-disable-next-line testing-library/no-node-access
      expect(link.previousElementSibling).toBe(screen.getByTestId("about-dialog-links-terms-of-use"))
      expect(screen.getAllByRole("link", { name: "Terms of Use (opens in a new tab)" })).toHaveLength(2)
    })

    it("labels the partner's terms \"Partner Terms of Use\" without a partner name", async () => {
      partnerSettings.applyConfig(kId, { partnerTermsUrl: "https://example.org/terms" })
      await setup()
      expect(screen.getByRole("link", { name: "Partner Terms of Use (opens in a new tab)" }))
        .toHaveAttribute("href", "https://example.org/terms")
    })

    it("shows partner text as text, never as markup", async () => {
      const kMarkup = "<img src=x onerror=alert(1)>"
      partnerSettings.applyConfig(kId, {})
      // validation never lets markup through, so the store's reads are stubbed to return it
      const values: Record<string, unknown> = {
        partnerName: `${kMarkup}Example`,
        partnerLogo: { file: "logo-1.png", alt: `${kMarkup}Example logo` },
        partnerTermsUrl: "https://example.org/terms"
      }
      jest.spyOn(partnerSettings, "get").mockImplementation((name: string) => values[name] as any)
      const { container } = await setup()
      expect(screen.getByTestId("about-dialog-partner-name")).toHaveTextContent(`${kMarkup}Example`)
      expect(screen.getByTestId("about-dialog-partner-logo")).toHaveAttribute("alt", `${kMarkup}Example logo`)
      expect(screen.getByTestId("about-dialog-links-partner-terms-of-use"))
        .toHaveTextContent(`${kMarkup}Example Terms of Use`)
      // eslint-disable-next-line testing-library/no-node-access
      expect(container.ownerDocument.querySelectorAll('img[src="x"]')).toHaveLength(0)
    })
  })
```

The existing focus tests ("starts with focus on Get started", the view switches and returns) keep R13's order and focus claims; they run with no partner config, and the partner row adds no focusable element.

---

### Skip the welcome view when a partner link opens a document

**Summary**: `shouldShowWelcome` is false when a partner config is applied and CODAP opens straight into a document at startup: a `?url=`, or a non-empty `#shared=`, `#file=` or `#copy=` hash parameter, read as CFM reads them (R9, R10, R17's code comment).

**Files affected**:
- `src/models/ui-state.ts`
- `src/models/ui-state.test.ts`

**Estimated diff size**: ~75 lines.

```ts
// import
import { partnerSettings } from "./partner-settings/partner-settings"

// fields, after _suppressWelcome
  private _opensDocument = false

// constructor, after _suppressWelcome is set
    // CODAP opens a `?url=` document; the cloud-file-manager opens these hash parameters' documents
    this._opensDocument = !!url || ["shared", "file", "copy"].some(name => !!getHashParam(name))

// getter
  // Whether the About dialog should open on its welcome view when CODAP loads. It still opens when a document
  // opens automatically, but not for di, sample, or dashboard launches, in embedded contexts, when startup dialogs
  // are suppressed, or when the user has asked not to see it again. Once a partner config is applied, it doesn't
  // open when a document opens automatically either. The config is applied before CODAP renders, so it is known
  // by the time this is read.
  get shouldShowWelcome() {
    if (this._opensDocument && partnerSettings.configId) return false
    return !persistentState.hideWelcome && !this.minimalChrome && !this.standaloneMode && !this._suppressWelcome
  }

// module level, before `export const uiState`
/*
 * The raw (undecoded) value of a `#name=value` parameter, found as the cloud-file-manager finds it: the first
 * `&`-separated pair whose key is `name` and whose value isn't empty.
 */
function getHashParam(name: string) {
  for (const pair of window.location.hash.slice(1).split("&")) {
    const [key, value] = pair.split("=")
    if (key === name && value) return value
  }
}
```

`uiState` is created at module load, before the config is applied, so the hash is read in the constructor (the startup URL) but `configId` in the getter. `app.tsx` reads the getter in its mount effect, after `index.tsx` has waited for the config. `#newInFolder=` is left out: it starts an empty document. CFM decodes values before use; a non-empty encoded value is non-empty decoded, so the plain split is enough.

Tests, a `describe("on a partner link")` inside `describe("shouldShowWelcome")` (imports `PartnerConfigId` and `partnerSettings`; `setUrlParams` sets only the query, so the hash is set with `history.replaceState`):

```ts
    describe("on a partner link", () => {
      const kId = "QrXXPTPCttyaWzII6app" as PartnerConfigId

      afterEach(() => {
        partnerSettings.setSettings({})
        window.history.replaceState(null, "", "/")
      })

      it.each([
        ["?url=https://example.com/doc.codap", ""],
        ["", "#shared=abc123"],
        ["", "#file=examples:Mammals"],
        ["", "#file=https://example.com/doc.codap"],
        ["", "#copy=1234"],
        ["", "#foo=bar&file=examples:Mammals"],
        ["", "#file=&file=examples:Mammals"]
      ])("should be false when %s%s opens a document", (search, hash) => {
        setUrlParams(search)
        window.history.replaceState(null, "", `/${hash}`)
        partnerSettings.applyConfig(kId, { partnerName: "Example Partner Learning" })
        expect(new UIState().shouldShowWelcome).toBe(false)
      })

      it.each([
        ["?url=https://example.com/doc.codap", ""],
        ["", "#shared=abc123"],
        ["", "#file=examples:Mammals"],
        ["", "#copy=1234"]
      ])("should be true for %s%s when no partner config was applied", (search, hash) => {
        setUrlParams(search)
        window.history.replaceState(null, "", `/${hash}`)
        expect(new UIState().shouldShowWelcome).toBe(true)
      })

      it("should be false for an applied config that sets nothing", () => {
        window.history.replaceState(null, "", "/#file=examples:Mammals")
        partnerSettings.applyConfig(kId, {})
        expect(new UIState().shouldShowWelcome).toBe(false)
      })

      it.each(["", "#file=", "#newInFolder=examples:Unit", "#filename=x"])(
        "should be true when %s opens no document", hash => {
          window.history.replaceState(null, "", `/${hash}`)
          partnerSettings.applyConfig(kId, { partnerName: "Example Partner Learning" })
          expect(new UIState().shouldShowWelcome).toBe(true)
        })
    })
```

The existing "should be true when a document opens automatically" test is unchanged and still passes.

---

### Document where partner settings show

**Summary**: `docs/partner-settings.md` gets a section on the three settings this story shows and the partner-link welcome rule (R17).

**Files affected**:
- `docs/partner-settings.md`

**Estimated diff size**: ~25 lines.

A new section after "Partner configs" and its subsections, before "Not built yet", since it relies on partner links, applied configs and the config's folder, which "Partner configs" explains:

```markdown
## Where partner settings show

`partner-branding.ts` turns the applied config into what CODAP shows:
`getPartnerLogo()` gives the logo's address in the config's folder and its alt
text, and `getPartnerTerms()` gives the terms link and its label.

| Setting | Shown |
| --- | --- |
| `partnerLogo` | The header, after the CODAP logo (the cloud-file-manager's `secondaryLogo` option); the About dialog's About view and welcome view, beside CODAP's logo. Hidden wherever it fails to load. |
| `partnerName` | The About and welcome views, under the partner logo, and in the terms link's label. |
| `partnerTermsUrl` | The About view's links row, after Concord's Terms of Use, and the Help menu, after Privacy Page. Labeled "`<name>` Terms of Use", or "Partner Terms of Use" without a name. Opens in a new tab with no access to CODAP's. |

Partner text is rendered only as React text or attribute values.

On a partner link with an applied config, the welcome view doesn't open when
CODAP starts straight into a document (`?url=`, `#shared=`, `#file=` or
`#copy=`); on regular CODAP it still does. "Don't show this again" is one choice
per browser, shared by every partner link and regular CODAP.
```

## Open Questions

<!-- Implementation-focused questions only. Requirements questions go in requirements.md. -->

### RESOLVED: Judgment call: where the logo and terms rules live
**Options considered**:
- A) A new `partner-branding.ts` beside the store.
- B) Add them to `partner-environment.ts`.
- C) Compute them separately in the CFM hook and the About dialog.

**Decision**: A. `partner-environment.ts` must stay free of app imports for the mock and authoring pages, and the label needs `t`. C would build the URL and the label twice.

### RESOLVED: Judgment call: the Help item's icon
**Options considered**:
- A) Reuse Privacy Page's page icon.
- B) Add a new icon.

**Decision**: A. Every Help item has an icon, CFM uses it as the item's image, and a terms page is the same kind of page as the privacy policy. No new asset is needed.

### RESOLVED: Judgment call: read the hash in CODAP rather than wait for CFM
**Options considered**:
- A) Read `#shared=`, `#file=` and `#copy=` from `window.location.hash` in `UIState`'s constructor.
- B) Close the welcome view when CFM reports `willOpenFile`.

**Decision**: A, as Jira's notes direct. The welcome view opens in `app.tsx`'s mount effect, before CFM reports anything, so B would flash it open and then close it.

## Verification

The whole plan was built from these code blocks on CODAP-1759's branch, with CFM-25's build linked in, then removed.

- **Each step on its own:** with only the steps before it applied, each passed `npm run build:tsc` and its tests: helpers 7, header and Help menu 7, About dialog 40, welcome 95. Lint was clean on every changed file with both `eslint.config.mjs` and `eslint.build.config.mjs` (CI's `npm run lint:build`).
- **Whole suite:** Jest 454 suites passed (1 skipped), 5647 tests passed (15 skipped).
- **Mutations**, each failing at least one test: dropping `"copy"` from the hash list (1), dropping the `configId` condition from the welcome rule (5), dropping `secondaryLogo` (1), dropping `"noopener"` (1), rendering the name with `dangerouslySetInnerHTML` (1), dropping the logo's `onError` (1), and dropping the config-id check in `getPartnerLogo` (1).
- **Dev server,** with the test config: the header logo after the CODAP logo; the welcome and About views with the partner logo beside the CODAP logo (the About view's row 418 pixels wide in a 500-pixel body, the CODAP logo still 240), the name directly under the partner logo with the two logos' centers on one line, and "Example Partner Learning Terms of Use ↗" after Terms of Use, the links row wrapping to two lines; `#file=examples:Mammals` opening with no welcome view on the partner link and with it on regular CODAP.
- **No Cypress test:** a partner link fetches its config from the staging location, which CI's Cypress run would reach over the network. The unit tests cover the logic; the branch-build hand checks in requirements.md cover the browser. Existing Cypress tests don't use partner links, so they're unaffected.

## Self-Review

Roles: Commit Reviewer, Test Writer (mutation), Senior Engineer, Security Engineer, WCAG Accessibility Expert, Spec Consistency, Downstream (CODAP-1763).

### Commit Reviewer

#### RESOLVED: The plan said every step after the pin needs CFM's new type
Only the header step passes `secondaryLogo`; the helpers, About dialog, welcome and docs steps compile against CFM 2.3.2 too. The plan's opening now says which step depends on the pin, and each step was built and tested with only the earlier steps applied.

### Self-review round 1

Roles: Senior Engineer, Test Writer (mutation), Security Engineer, WCAG Accessibility Expert, Spec Consistency, Downstream (CODAP-1763, CODAP-1764).

#### Test Writer

##### RESOLVED: The About dialog step's test count was wrong
Verification gave 45 About dialog tests. Rebuilt from the code blocks, `about-dialog.test.tsx` runs 40 (32 existing, 8 new). Corrected; the other step counts and the whole-suite totals measured as stated.

#### Spec Consistency

##### RESOLVED: The docs section was wrapped wider than `partner-settings.md`
The planned prose wrapped near 100 columns; the rest of `partner-settings.md` wraps near 80. Rewrapped the block's paragraphs to match; the text is unchanged.

### Self-review round 2

Roles: Commit Reviewer, Implementer, Release/Operator, Product Manager, Teacher/Student.

#### Release/Operator

##### RESOLVED: Nothing said to hold the push until the pin exists
The plan builds the code steps on a yalc link and adds the pin later, but a branch pushed before then fails CI: `npm ci` installs CFM 2.3.2 from the lockfile, whose `CFMAppOptions` has no `secondaryLogo` and whose menu bar draws no second logo. The plan's opening now says not to push until the dependency commit is in the branch.

#### Implementer

##### RESOLVED: The new strings' place in `en-US.json5` was ambiguous
"After `V3.ExternalLink.opensInNewTab`" would put them inside that one-line group, while the file sets each group off with blank lines. The step now says they form their own group before the `V3.AboutDialog` strings.

#### Commit Reviewer

##### RESOLVED: A header test's name claimed an order it doesn't check
"shows the partner logo after the CODAP logo in the menu bar" asserts only the logo's `alt` and `src`; the position is CFM's markup, tested in CFM-25. Renamed it "shows the partner logo in the menu bar" and noted where placement is tested.

### Self-review round 3

Roles: Code Reviewer (CODAP conventions), Comment Auditor, Test Reliability, Documentation Reviewer, Edge-case hunter. The plan was rebuilt from the code blocks with CFM-25's linked build: `build:tsc` and lint clean, and the four test files passed 149 tests (7, 7, 40, 95) with no console output.

#### Code Reviewer

##### RESOLVED: The partner Help item's test id came from the partner's name
CFM derives a custom menu item's test id from its `key`, else its `name`, so the item would get `cfm-menuitem-custom-example-partner-learning-terms-of-use`, which changes with each partner and language. CLAUDE.md's testid rules call for a locale-independent id. The item now sets `testId: "partner-terms-of-use"` (a `CFMMenuItemObject` field), and the Help menu test asserts it.

#### Test Reliability

##### RESOLVED: The header tests' place in the file was unstated and mattered
`useCloudFileManager` registers its log listener only on the first render in the module (`laraForwardingRegistered`). With the new `describe` placed before `describe("useCloudFileManager")`, "forwards Logger events to cfm.client.log" failed; placed after it, all 7 tests pass. The step now says where the block goes.

#### Comment Auditor

##### RESOLVED: `getHashParam`'s comment said it reads values as CFM does
CFM decodes the value and this function doesn't. The comment now says it returns the raw value, found the way CFM finds it.

#### Documentation Reviewer

##### RESOLVED: `<name>` in the docs table rendered as an HTML tag
In markdown, `"<name> Terms of Use"` is raw HTML, so the rendered page shows `" Terms of Use"` (checked with markdown-it). Put `<name>` in backticks.

##### RESOLVED: The docs section came before the section it depends on
Placed after "Reading a setting", it spoke of partner links, applied configs and the config's folder before "Partner configs" explains them. Moved it to after "Partner configs", before "Not built yet".

### Self-review round 4

Roles: Implementer (verbatim build), Localization Reviewer, Future Maintainer (CODAP-1772). The six steps were applied in order exactly as written, with CFM-25's linked build standing in for the pin: each step passed `build:tsc`, lint and its tests (7, 7, 40, 95), the whole suite passed 454 suites (1 skipped) and 5647 tests (15 skipped), and no step needed a guess. The new strings follow `en-US.json5`'s `V3.` keys and `%{name}` placeholders, and moving to the final CFM release changes only the dependency commit.

#### Implementer

##### RESOLVED: The markup test's lint directive failed CI's lint
`eslint.build.config.mjs`, which CI's `npm run lint:build` uses, sets `reportUnusedDisableDirectives: "error"`, and `testing-library/no-container` isn't reported on `container.ownerDocument.querySelectorAll`, so the directive failed the lint job; the default config, used in earlier rounds, doesn't report it. The directive now names only `testing-library/no-node-access`, which the line does need.

#### Future Maintainer

##### RESOLVED: The welcome comment said "on a partner link"
A partner link whose config is missing, rejected or late still shows the welcome view (R10), so the comment on `shouldShowWelcome` now says "except once a partner config is applied", matching the code and the docs section.
