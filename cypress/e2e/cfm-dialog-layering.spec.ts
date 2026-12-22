import { CfmElements as cfm } from "../support/elements/cfm"

// Each check asks whether anything covers a CFM dialog: the elements at its center and near its corners must
// belong to it.
context("CFM dialog layering", () => {
  const kDialogTitle = "[data-testid=cfm-dialog-title], [data-testid=cfm-blocking-modal-title]"
  const kCenter = [0.5, 0.5]
  const kCorners = [[0.1, 0.1], [0.9, 0.1], [0.1, 0.9], [0.9, 0.9]]

  function visitCodap(params = "", hash = "") {
    cy.visit(`${Cypress.config("index")}?mouseSensor&suppressUnsavedWarning${params}${hash}`)
  }

  // The topmost elements at the given points of el's box, as fractions of its width and height
  function elementsAt(el: HTMLElement, fractions: number[][]) {
    const doc = el.ownerDocument
    // A modal dialog makes everything outside it inert, and hit testing skips inert elements, so whatever covers
    // the dialog would go unseen. Lift inert just while hit testing.
    const inertEls = Array.from(doc.querySelectorAll<HTMLElement>("[inert]"))
    inertEls.forEach(inertEl => { inertEl.inert = false })
    const rect = el.getBoundingClientRect()
    const hits = fractions.map(([fx, fy]) =>
      doc.elementFromPoint(rect.left + fx * rect.width, rect.top + fy * rect.height))
    inertEls.forEach(inertEl => { inertEl.inert = true })
    return hits
  }

  function checkUncovered(el: HTMLElement, what: string) {
    const fractions = [kCenter, ...kCorners]
    const hits = elementsAt(el, fractions)
    const covered = fractions.filter((_, i) => !hits[i] || !el.contains(hits[i]))
    expect(covered, `the points where ${what} is covered`).to.deep.equal([])
  }

  function checkCoveredBy(el: HTMLElement, coverEl: HTMLElement, what: string) {
    const hits = elementsAt(el, kCorners)
    const uncovered = kCorners.filter((_, i) => hits[i] !== coverEl)
    expect(uncovered, `the points where ${what} isn't covered`).to.deep.equal([])
  }

  // The most recently opened CFM dialog or alert is the last visible one in the document (CODAP's splash screen in
  // index.html also uses .modal-content, hidden once CODAP starts).
  function checkTopDialogUncovered(title: string) {
    cy.get(".modal-content:visible").last().find(kDialogTitle).should("contain.text", title)
      .closest(".modal-dialog-wrapper")
      .then($dialog => checkUncovered($dialog[0], `the "${title}" dialog`))
  }

  function chooseFileMenuItem(...path: string[]) {
    cfm.getHamburgerMenuButton().click()
    path.forEach(item => cy.get(".cfm-menu.menu-showing").last().contains(".menuItem", item).click())
  }

  function closeTopDialog() {
    cy.get(".modal-content:visible").last().find("[data-testid=cfm-dialog-close-button]").click()
  }

  it("shows each File menu dialog uncovered", () => {
    visitCodap("&noEntryModal")
    const dialogs = [
      { item: ["Open..."], title: "Open" },
      { item: ["Import..."], title: "Import" },
      { item: ["Save..."], title: "Save" },
      { item: ["Rename..."], title: "Rename" },
      { item: ["Share", "Get link to shared view..."], title: "Share" }
    ]
    dialogs.forEach(({ item, title }) => {
      cy.log(`File > ${item.join(" > ")}`)
      chooseFileMenuItem(...item)
      checkTopDialogUncovered(title)
      closeTopDialog()
      cy.get(".modal-content:visible").should("not.exist")
    })
  })

  it("shows the revert confirmation uncovered", () => {
    visitCodap("&noEntryModal", "#file=examples:Four%20Seals")
    cy.get(".codap-component.codap-case-table").should("exist")
    chooseFileMenuItem("Revert", "Recently opened state...")
    checkTopDialogUncovered("Are you sure?")
    cy.get("[data-testid=cfm-dialog-confirm-no-button]").click()
    cy.get(".modal-content:visible").should("not.exist")
  })

  it("shows the Open dialog uncovered when opened from the entry dialog", () => {
    visitCodap()
    cy.get("[data-testid=user-entry-modal]").should("be.visible")
    cy.get("[data-testid=open-document-button]").click()
    checkTopDialogUncovered("Open")
  })

  describe("with the Welcome dialog", () => {
    beforeEach(() => {
      Cypress.env("showWelcome", true)
    })

    afterEach(() => {
      Cypress.env("showWelcome", false)
    })

    it("shows a file-open error uncovered above the Welcome dialog", () => {
      const missingDocUrl = "https://codap-resources.concord.org/no-such-document.codap"
      cy.intercept("GET", missingDocUrl, { statusCode: 404 })
      visitCodap(`&url=${missingDocUrl}`)
      cy.contains("[role=dialog]", "Welcome to CODAP").should("be.visible")
      cy.get("[data-testid=cfm-dialog-alert]").should("be.visible")
      checkTopDialogUncovered("Error")
    })
  })

  it("shows Google Drive's file chooser above the CFM dialog that opened it", function() {
    visitCodap("&noEntryModal")
    chooseFileMenuItem("Save...")
    checkTopDialogUncovered("Save")

    // CFM raises the chooser only when it has a Google Drive provider, which needs the GOOGLE_DRIVE_* settings
    // in .env. Without them there's no Google Drive tab and the chooser can't open.
    cy.get(".modal-content:visible .workspace-tab").then($tabs => {
      if (!$tabs.toArray().some(tab => tab.textContent?.includes("Google Drive"))) this.skip()
    })

    // Stand-ins for the Google Picker's overlay, which it adds to <body> with an inline z-index
    cy.document().then(doc => {
      const pickerClasses = { "picker-dialog-bg": "1000", "picker-dialog": "1001" }
      Object.entries(pickerClasses).forEach(([className, zIndex]) => {
        const el = doc.createElement("div")
        el.className = `picker ${className}`
        Object.assign(el.style, { position: "fixed", zIndex })
        if (className === "picker-dialog") {
          Object.assign(el.style, { left: "40%", top: "40%", width: "20%", height: "20%" })
        } else {
          Object.assign(el.style, { left: "0", top: "0", width: "100%", height: "100%" })
        }
        doc.body.appendChild(el)
      })
    })
    cy.get("body > .picker-dialog").then($picker => checkUncovered($picker[0], "the Google Drive file chooser"))
    // the chooser's backdrop covers the Save dialog, so the dialog can't take clicks around the chooser
    cy.get(".modal-content:visible .modal-dialog-wrapper").then($dialog => {
      cy.get("body > .picker-dialog-bg").then($bg => checkCoveredBy($dialog[0], $bg[0], "the Save dialog"))
    })
  })
})
