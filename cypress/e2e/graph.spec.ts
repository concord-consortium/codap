import { GraphTileElements as graph } from "../support/elements/graph-tile"
import { TableTileElements as table } from "../support/elements/table-tile"
import { ComponentElements as c } from "../support/elements/component-elements"
import { ToolbarElements as toolbar } from "../support/elements/toolbar-elements"
import { CfmElements as cfm } from "../support/elements/cfm"
import { ColorPickerPaletteElements as cpp} from "../support/elements/color-picker-palette"
import { AxisHelper as ah } from "../support/helpers/axis-helper"
import graphRules from '../fixtures/graph-rules.json'

const collectionName = "Cases"
const newCollectionName = "Animals"
const plots = graphRules.plots

// Skipping because with these enabled the graph tests take 23+ minutes to run.
// For them to be useful, they would have to be much quicker, possibly by reloading
// the page less often and/or by waiting less. As written, each test takes ~75 sec.
context.skip("Test graph plot transitions", () => {
  beforeEach(function () {
    const queryParams = "?mouseSensor&suppressUnsavedWarning"
    const url = `${Cypress.config("index")}${queryParams}`
    cy.visit(url)
    cfm.openLocalDoc("cypress/fixtures/3TableGroups.codap")
    cy.wait(2500)
  })

  plots.forEach(test => {
    it(`${test.testName}`, () => {
      c.getIconFromToolShelf("graph").click()
      c.moveComponent("graph", 1000)
      test.axes.forEach(hash => {
        hash.checks.forEach(check => {
          cy.checkDragAttributeHighlights("table", hash.attribute, check.axis, check.active)
        })
        cy.dragAttributeToTarget("table", hash.attribute, hash.target)
        cy.wait(2000)
      })
    })
  })
})

context("Graph UI", () => {
  beforeEach(function () {
    const queryParams = "?sample=mammals&dashboard&mouseSensor&suppressUnsavedWarning"
    const url = `${Cypress.config("index")}${queryParams}`
    cy.visit(url)
    cy.wait(2500)
  })
  describe("graph view", () => {
    it("should update graph title", () => {
      c.getComponentTitle("graph").should("have.text", collectionName)
      c.changeComponentTitle("graph", newCollectionName)
      c.getComponentTitle("graph").should("have.text", newCollectionName)

      // test for undo/redo when updating graph title
      cy.log("checks for undo/redo when updating a graph title")
      toolbar.getUndoTool().click()
      c.getComponentTitle("graph").should("have.text", collectionName)

      // use force:true so we don't have to worry about redo disabling
      toolbar.getRedoTool().click({force: true})
      c.getComponentTitle("graph").should("have.text", newCollectionName)
    })
    it("should create multiple graphs with undo/redo", () => {
      // Function to count CODAP graphs and return the count
      const countCodapGraphs = () => {
        return cy.get('.codap-graph').its('length')
      }
      countCodapGraphs().then((initialCount: number) => {
        cy.log(`Initial CODAP Graph Count: ${initialCount}`)

        // perform an action that gets a new graph
        c.getIconFromToolShelf("graph").click()
        // cy.wait(1000)
        c.getComponentTitle("graph").should("contain", collectionName)
        c.getComponentTitle("graph", 1).should("contain", collectionName)
        // Assert the count increased by 1
        countCodapGraphs().should('eq', initialCount + 1)

        // tests for undo after creating a graph
        cy.log("checks for undo/redo when creating graph")
        toolbar.getUndoTool().click()
        countCodapGraphs().should('eq', initialCount)

        // tests for redo of creating a graph
        toolbar.getRedoTool().click()
        countCodapGraphs().should('eq', initialCount + 1)
      })
    })
    it("should create graphs with new collection names when existing ones are closed", () => {
      c.closeComponent("graph")
      c.checkComponentDoesNotExist("graph")
      c.getIconFromToolShelf("graph").click()
      c.getComponentTitle("graph").should("contain", collectionName)

      c.closeComponent("graph")
      c.checkComponentDoesNotExist("graph")
      c.getIconFromToolShelf("graph").click()
      c.getComponentTitle("graph").should("contain", collectionName)
    })
    it("should check all graph tooltips", () => {
      c.selectTile("graph", 0)
      toolbar.getToolShelfIcon("graph").then($element => {
        c.checkToolTip($element, c.tooltips.graphToolShelfIcon)
      })
      c.getMinimizeButton("graph").then($element => {
        c.checkToolTip($element, c.tooltips.minimizeComponent)
      })
      c.getCloseButton("graph").then($element => {
        c.checkToolTip($element, c.tooltips.closeComponent)
      })
      graph.getResizeIcon().then($element => {
        c.checkReactAriaToolTip($element, c.tooltips.graphResizeButton)
      })
      graph.getHideShowButton().then($element => {
        c.checkReactAriaToolTip($element, c.tooltips.graphHideShowButton)
      })
      graph.getDisplayValuesButton().then($element => {
        c.checkReactAriaToolTip($element, c.tooltips.graphDisplayValuesButton)
      })
      graph.getDisplayStylesButton().then($element => {
        c.checkReactAriaToolTip($element, c.tooltips.graphDisplayStylesButton)
      })
      graph.getCameraButton().then($element => {
        c.checkReactAriaToolTip($element, c.tooltips.graphCameraButton)
      })
      // The display config button should not appear until the graph is configured to have a univariate plot,
      // i.e. there is a single numeric attribute on either the bottom or left axis.
      graph.getDisplayConfigButton().should("not.exist")
      cy.dragAttributeToTarget("table", "Sleep", "bottom")
      cy.wait(500)
      graph.getDisplayConfigButton().should("exist")
      graph.getDisplayConfigButton().then($element => {
        c.checkReactAriaToolTip($element, c.tooltips.graphDisplayConfigButton)
      })
      cy.dragAttributeToTarget("table", "Speed", "left")
      cy.wait(500)
      graph.getDisplayConfigButton().should("not.exist")
    })
    it("should show tooltip when an inspector button receives keyboard focus", () => {
      c.selectTile("graph", 0)
      // Click the resize button to establish focus in the toolbar (no palette/menu opens)
      graph.getResizeIcon().click()
      // Move mouse away so the tooltip can only be triggered by focus, not hover
      cy.get(".document-container").realHover({ position: "bottom" })
      // Arrow key navigation triggers :focus-visible on the next button, showing its tooltip
      cy.realPress("ArrowDown")
      cy.get(".inspector-tooltip", { timeout: 2000 }).should("contain", c.tooltips.graphHideShowButton)
    })
    it("should dismiss tooltip when a menu button is opened via keyboard", () => {
      c.selectTile("graph", 0)
      // Click the resize button to establish focus, then arrow to the menu button
      graph.getResizeIcon().click()
      // Move mouse away so the tooltip can only be triggered by focus, not hover
      cy.get(".document-container").realHover({ position: "bottom" })
      cy.realPress("ArrowDown")
      cy.get(".inspector-tooltip", { timeout: 2000 }).should("contain", c.tooltips.graphHideShowButton)
      // Open the menu via Enter — tooltip should dismiss
      cy.realPress("Enter")
      cy.get(".inspector-tooltip").should("not.exist")
    })
    it("should dismiss tooltip when an inspector button is clicked and not block Escape", () => {
      c.selectTile("graph", 0)
      graph.getDisplayValuesButton().realHover()
      cy.get(".inspector-tooltip", { timeout: 2000 }).should("contain", c.tooltips.graphDisplayValuesButton)
      graph.getDisplayValuesButton().click()
      cy.get(".inspector-tooltip").should("not.exist")
      graph.getInspectorPalette().should("exist")
      // A single Escape should close the palette (not be consumed by the tooltip)
      cy.realPress("Escape")
      graph.getInspectorPalette().should("not.exist")
    })
  })
  describe("case card graph interaction", () => {
    it("should drag attributes from the case card to the graph", () => {
      table.getToggleCardView().click()
      table.getToggleCardMessage().click()
      cy.wait(500)
      cy.dragAttributeToTarget("card", "Speed", "left")
      cy.wait(500)
      cy.get('[data-testid="axis-legend-attribute-button-left"]').should("have.text", "Speed")
    })
  })
  describe("graph inspector panel", () => {
    // This test is broken because of PT-#188601882
    // Skipping for now
    it.skip("should change points in table and check for autoscale", () => {
      // create a graph with Lifespan (x-axis) and Height (y-axis)
      c.getComponentTitle("graph").should("have.text", collectionName)
      ah.openAxisAttributeMenu("bottom")
      ah.selectMenuAttribute("LifeSpan", "bottom") // LifeSpan => x-axis
      cy.dragAttributeToTarget("table", "Height", "left")

      // change values in table so that points need rescale
      table.getGridCell(2, 2).should("contain", "African Elephant")
      cy.log("double-clicking the cell")
      // double-click to initiate editing cell
      table.getGridCell(3, 4).dblclick()
      // Wait for the input to appear and then type
      table.getGridCell(3, 4).within(() => {
        cy.get('input').should('be.visible').type("700{enter}", {force: true})
      })

      table.getGridCell(2, 2).should("contain", "African Elephant")
      cy.log("double-clicking the cell")
      // double-click to initiate editing cell
      table.getGridCell(3, 5).click()
      cy.wait(10)
      table.getGridCell(3, 5).dblclick()
      // Wait for the input to appear and then type
      table.getGridCell(3, 5).within(() => {
        cy.get('input').should('be.visible').type("300{enter}", {force: true})
      })

      // get the rescale button
      c.getComponentTitle("graph").should("have.text", collectionName).click()
      graph.getResizeIcon().dblclick()

      // Checks for axis rescale
      // this check basically just counts the tick marks in the graph but I'm
      // wondering if there's a better way. E.g. if we added a data-testid further
      // in the graph axis it might be possible to check the axis labels or scale
      cy.get("[data-testid=codap-graph]").find("[data-testid=axis-bottom]").find(".tick").should("have.length", 29)
    })
    it("should hide and show selected/unselected cases", () => {
      ah.openAxisAttributeMenu("bottom")
      ah.selectMenuAttribute("Sleep", "bottom") // Sleep => x-axis
      cy.wait(500)

      graph.getGraphTile()
      graph.getHideShowButton().click()
      cy.get("[data-testid=hide-selected-cases]").should("have.attr", "aria-disabled", "true")
      cy.get("[data-testid=hide-unselected-cases]").should("not.have.attr", "aria-disabled")
      cy.get("[data-testid=show-all-cases]").should("have.attr", "aria-disabled", "true")
      cy.get("[data-testid=hide-unselected-cases]").click()
      cy.wait(500)
      graph.getHideShowButton().click()
      cy.get("[data-testid=hide-selected-cases]").should("have.attr", "aria-disabled", "true")
      cy.get("[data-testid=hide-unselected-cases]").should("have.attr", "aria-disabled", "true")
      cy.get("[data-testid=show-all-cases]").should("not.have.attr", "aria-disabled")
      cy.get("[data-testid=show-all-cases]").click()
      cy.wait(500)
      graph.getHideShowButton().click()
      cy.get("[data-testid=hide-selected-cases]").should("have.attr", "aria-disabled", "true")
      cy.get("[data-testid=hide-unselected-cases]").should("not.have.attr", "aria-disabled")
      cy.get("[data-testid=show-all-cases]").should("have.attr", "aria-disabled", "true")
    })
    it("should display only selected cases and adjusts axes when 'Display Only Selected Cases' is selected", () => {
      // TODO: Add more thorough checks to make sure cases are actually hidden and shown, and the axes adjust
      // once Cypress is configured to interact with the PixiJS canvas. For now, we just check that the buttons
      // are disabled and enabled as expected.
      ah.openAxisAttributeMenu("bottom")
      ah.selectMenuAttribute("Sleep", "bottom") // Sleep => x-axis
      cy.wait(500)
      graph.getHideShowButton().click()
      cy.get("[data-testid=display-selected-cases]").should("not.have.attr", "aria-disabled")
      cy.get("[data-testid=show-all-cases]").should("have.attr", "aria-disabled", "true")
      cy.get("[data-testid=display-selected-cases]").click()
      cy.wait(500)
      graph.getHideShowButton().click()
      cy.get("[data-testid=display-selected-cases]").should("have.attr", "aria-disabled", "true")
      cy.get("[data-testid=show-all-cases]").should("not.have.attr", "aria-disabled")
      cy.get("[data-testid=show-all-cases]").click()
      cy.wait(500)
      graph.getHideShowButton().click()
      cy.get("[data-testid=display-selected-cases]").should("not.have.attr", "aria-disabled")
      cy.get("[data-testid=show-all-cases]").should("have.attr", "aria-disabled", "true")
    })
    it("should show a warning when 'Display Only Selected Cases' is selected and no cases have been selected", () => {
      ah.openAxisAttributeMenu("bottom")
      ah.selectMenuAttribute("Sleep", "bottom") // Sleep => x-axis
      cy.wait(500)
      cy.get("[data-testid=display-only-selected-warning]").should("not.exist")
      graph.getHideShowButton().click()
      cy.get("[data-testid=display-selected-cases]").click()
      // The warning is made up of six individual strings rendered in their own separate text elements
      cy.get("[data-testid=display-only-selected-warning]").should("exist").and("have.length", 6)
      graph.getHideShowButton().click()
      // Resorting to using force: true because the option's parent is reported as hidden in CI but not locally.
      cy.get("[data-testid=show-all-cases]").click({force: true})
      cy.get("[data-testid=display-only-selected-warning]").should("not.exist")
    })
    it("should show parent visibility toggles when Show Parent Visibility Toggles option is selected", () => {
      ah.openAxisAttributeMenu("bottom")
      ah.selectMenuAttribute("Sleep", "bottom") // Sleep => x-axis
      cy.wait(500)
      cy.get("[data-testid=parent-toggles-container]").should("not.exist")
      graph.getHideShowButton().click()
      cy.wait(500)
      cy.get("[data-testid=show-parent-toggles]").should("exist").and("have.text", "Show Parent Visibility Toggles")
      cy.get("[data-testid=show-parent-toggles]").click()
      cy.wait(500)
      cy.get("[data-testid=parent-toggles-container]").should("exist")
      cy.get("[data-testid=parent-toggles-all]").should("exist").and("have.text", "Hide All –")
      cy.get("[data-testid=parent-toggles-case-buttons-list]").find("button").should("exist").and("have.length", 27)
      cy.get("[data-testid=parent-toggles-last]").should("exist").and("have.text", "☐ Last")
      cy.get("[data-testid=codap-graph]").click()
      cy.get("[data-testid=parent-toggles-case-buttons-list]")
        .find("button").contains("Spotted Hyena").should("exist").and("not.have.class", "case-hidden")
      cy.get("[data-testid=parent-toggles-case-buttons-list]")
        .find("button").contains("Spotted Hyena").click()
      cy.get("[data-testid=parent-toggles-case-buttons-list]")
        .find("button").contains("Spotted Hyena").should("have.class", "case-hidden")
      cy.get("[data-testid=parent-toggles-case-buttons-list]")
        .find("button").contains("Spotted Hyena").click()
      cy.get("[data-testid=parent-toggles-case-buttons-list]")
        .find("button").contains("Spotted Hyena").should("not.have.class", "case-hidden")
      cy.get("[data-testid=parent-toggles-case-buttons-list]")
        .find("button").contains("Red Fox").should("exist").and("be.visible")
      cy.get("[data-testid=parent-toggles-case-buttons-list]")
        .find("button").contains("Lion").should("exist").and("not.be.visible")
      cy.get("[data-testid=parent-toggles-case-buttons-left]").should("exist")
      cy.get("[data-testid=parent-toggles-case-buttons-right]").should("not.exist")
      cy.get("[data-testid=parent-toggles-case-buttons-left]").click()
      cy.wait(250)
      cy.get("[data-testid=parent-toggles-case-buttons-right]").should("exist")
      cy.get("[data-testid=parent-toggles-case-buttons-list]").find("button")
        .contains("Red Fox").should("exist").and("not.be.visible")
      cy.get("[data-testid=parent-toggles-case-buttons-list]")
        .find("button").contains("Owl Monkey").should("exist").and("be.visible")
      cy.get("[data-testid=parent-toggles-case-buttons-right]").click()
      cy.wait(250)
      cy.get("[data-testid=parent-toggles-case-buttons-list]")
        .find("button").contains("Red Fox").should("exist").and("be.visible")
      cy.get("[data-testid=parent-toggles-case-buttons-list]")
        .find("button").contains("Gray Wolf").should("exist").and("not.be.visible")
      cy.get("[data-testid=parent-toggles-last]").click()
      cy.wait(250)
      cy.get("[data-testid=parent-toggles-last]").should("have.text", "☒ Last")
      cy.get("[data-testid=parent-toggles-case-buttons-list]").find("button").then((buttons) => {
        const lastButtonIndex = buttons.length - 1
        buttons.each((i: number, button: HTMLButtonElement) => {
          if (i !== lastButtonIndex) {
            cy.wrap(button).should("have.class", "case-hidden")
          } else {
            cy.wrap(button).should("not.have.class", "case-hidden")
          }
        })
      })
      cy.get("[data-testid=parent-toggles-all]").should("have.text", "Show All –")
      cy.get("[data-testid=parent-toggles-all]").click()
      cy.wait(500)
      cy.get("[data-testid=parent-toggles-case-buttons-list]").find("button").each((button: HTMLButtonElement) => {
        cy.wrap(button).should("not.have.class", "case-hidden")
      })
      cy.get("[data-testid=parent-toggles-last]").should("have.text", "☐ Last")
      cy.get("[data-testid=parent-toggles-all]").should("have.text", "Hide All –")
      cy.get("[data-testid=parent-toggles-last]").click()
      cy.wait(250)
      cy.get("[data-testid=parent-toggles-last]").should("have.text", "☒ Last")
      cy.get("[data-testid=parent-toggles-case-buttons-list]").find("button").contains("Red Fox").click()
      cy.get("[data-testid=parent-toggles-last]").should("have.text", "☐ Last")
      // TODO: Figure out why the below doesn't work in Cypress -- some buttons aren't being set to 'case-hidden' when
      // Hide All is clicked. It seems to work fine in a web browser, though.
      // cy.get("[data-testid=parent-toggles-all]").should("have.text", "Show All –").click()
      // cy.get("[data-testid=parent-toggles-all]").should("have.text", "Hide All –").click()
      // cy.get("[data-testid=parent-toggles-case-buttons-list]").find("button").each((button: HTMLButtonElement) => {
      //   cy.wrap(button).should("have.class", "case-hidden")
      // })
      cy.get("[data-testid=parent-toggles-all]").should("have.text", "Show All –")
      cy.get("[data-testid=parent-toggles-all]").click()
      cy.get("[data-testid=parent-toggles-case-buttons-list]").find("button").each((button: HTMLButtonElement) => {
        cy.wrap(button).should("not.have.class", "case-hidden")
      })
      graph.getHideShowButton().click()
      cy.wait(500)
      cy.get("[data-testid=show-parent-toggles]").should("exist").and("have.text", "Hide Parent Visibility Toggles")
      cy.get("[data-testid=show-parent-toggles]").click()
      cy.get("[data-testid=parent-toggles]").should("not.exist")
      graph.getHideShowButton().click()
      cy.wait(500)
      cy.get("[data-testid=show-parent-toggles]").should("exist").and("have.text", "Show Parent Visibility Toggles")
    })

    it("should add a banner to the graph when Show Measures for Selection is activated", () => {
      ah.openAxisAttributeMenu("bottom")
      ah.selectMenuAttribute("Sleep", "bottom") // Sleep => x-axis
      cy.get("[data-testid=measures-for-selection-banner]").should("not.exist")
      graph.getHideShowButton().click()
      cy.get("[data-testid=show-selection-measures]").should("be.visible").click()
      cy.get("[data-testid=measures-for-selection-banner]")
        .should("exist").and("have.text", "Showing measures for 0 selected cases")
      graph.getHideShowButton().click()
      cy.get("[data-testid=show-selection-measures]").should("be.visible").click()
      cy.get("[data-testid=measures-for-selection-banner]").should("not.exist")
    })

    it("should apply `with-parent-toggles` class to adornment banners when parent toggles are shown", () => {
      ah.openAxisAttributeMenu("bottom")
      ah.selectMenuAttribute("Sleep", "bottom")
      graph.getHideShowButton().click()
      cy.get("[data-testid=show-parent-toggles]").should("be.visible").click()
      graph.getHideShowButton().click()
      cy.get("[data-testid=show-selection-measures]").should("be.visible").click()
      cy.get("[data-testid=graph-adornments-banners]")
        .should("exist")
        .and("have.class", "with-parent-toggles")
      graph.getHideShowButton().click()
      cy.get("[data-testid=show-parent-toggles]").should("be.visible").click()
      cy.get("[data-testid=graph-adornments-banners]")
        .should("exist")
        .and("not.have.class", "with-parent-toggles")
    })

    // NOTE:
    // - Adornments are covered in graph-adornments.spec.ts (including Show Measures)
    // - Legend colors and bins configuration is covered in graph-legend.spec.ts
    it("should format panel interactions", () => {
      cy.log("check point size change")

      // get rid of aria-valuenow div in the Slider component
      // by closing the Slider
      c.closeComponent("slider")
      c.checkComponentDoesNotExist("slider")

      // get the graph component and click to focus it (inspector panel only shows when tile is focused)
      c.getComponentTitle("graph").should("have.text", collectionName).click()
      graph.getDisplayStylesButton().click()

      // change point size
      // React Aria Slider uses a native input[type="range"] that's visually hidden
      cy.get('[data-testid=point-size-slider]')
        .find('input[type="range"]')
        .click({ force: true })
        .type('{downArrow}{downArrow}', { force: true })
        .wait(500) // wait for animation to finish
        .should($slider => {
          const value = parseFloat($slider.attr('aria-valuetext') || '0')
          expect(value).to.be.closeTo(0.98, 0.01)
        })

      cy.log("changes the stroke color value and verifies the change")
      // Row 0 is the point/fill color, row 1 is the stroke color

      cy.get('.color-picker-row').eq(1).find('.color-picker-thumb-swatch')
        .should($swatch => {
          const color = $swatch.css('--swatch-color')
          // Accept either hex or rgb format for white
          expect(color).to.match(/(rgb\(255,\s*255,\s*255\)|#ffffff|#fff|white)/i)
        })
        .then((colorPicker) => {
          // Change the value of the color picker
          cy.wrap(colorPicker).parent().click()
          cpp.getColorSettingSwatchCell().eq(0).click()
          // Close the popover by clicking outside (close = accept, keeps the selected color)
          cy.get("[data-testid=codap-inspector-palette-header]").click({force: true})

          // Verify the value has been updated
          cy.wrap(colorPicker).should($swatch => {
            const color = $swatch.css('--swatch-color')
            // Accept either hex or rgb format for black
            expect(color).to.match(/(rgb\(0,\s*0,\s*0\)|#000000|#000|black)/i)
          })
        })

      cy.log("changes the point color value and verifies the change")

      cy.get('.color-picker-row').eq(0).find('.color-picker-thumb-swatch')
        // Ensure point color initially has the expected value
        .should($swatch => {
          const color = $swatch.css('--swatch-color')
          // Accept either hex or rgb format - #e6805b = rgb(230, 128, 91)
          expect(color).to.match(/(rgb\(230,\s*128,\s*91\)|#e6805b)/i)
        })
        .then((colorPicker) => {
          // Change the value of the color picker
          cy.wrap(colorPicker).parent().click()
          cpp.getColorSettingSwatchCell().eq(1).click()
          // Close the popover by clicking outside (close = accept, keeps the selected color)
          cy.get("[data-testid=codap-inspector-palette-header]").click({force: true})

          // Verify the value has been updated
          cy.wrap(colorPicker).should($swatch => {
            const color = $swatch.css('--swatch-color')
            // Accept either hex or rgb format - #a9a9a9 = rgb(169, 169, 169)
            expect(color).to.match(/(rgb\(169,\s*169,\s*169\)|#a9a9a9)/i)
          })
        })

      cy.log("checks the box Stroke same color as fill and check it")
      // Get the checkbox and check it
      cy.get('[data-testid=stroke-same-as-fill-checkbox]')
        .eq(0)
        .click()

      // Verify the checkbox is checked
      cy.get('[data-testid=stroke-same-as-fill-checkbox]')
        .find('input[type="checkbox"]')
        .should('be.checked')

      // Use Cypress commands to get the first and second color picker elements
      cy.get('.color-picker-row').eq(0).find('.color-picker-thumb-swatch')
        .as('fillColorPicker')

      cy.get('.color-picker-row').eq(1).find('.color-picker-thumb-swatch')
        .as('strokeColorPicker')

      // Get the fill color value
      cy.get('@fillColorPicker').invoke('css', '--swatch-color').then((fillColor) => {
        // Get the stroke color value and compare it to the fill color
        cy.get('@strokeColorPicker')
        .should($swatch => {
          const color = $swatch.css('--swatch-color')
          expect(color).to.equal(fillColor)
        })
      })

      cy.log("changes the background color and verifies the change")
      // Use a more specific selector to find the background color input element
      cy.get('.color-picker-row').eq(2).find('.color-picker-thumb-swatch')
        // Ensure background initially has the expected value
        .should($swatch => {
          const color = $swatch.css('--swatch-color')
          expect(color).to.match(/(rgb\(255,\s*255,\s*255\)|#ffffff|#fff|white)/i)
        })
        .then((backgroundColorPicker) => {
          // Change the value of the background color picker
          cy.wrap(backgroundColorPicker).parent().click()
          cpp.getColorSettingSwatchCell().eq(4).click()
          // Close the popover by clicking outside (close = accept, keeps the selected color)
          cy.get("[data-testid=codap-inspector-palette-header]").click({force: true})

          // Verify the value has been updated
          cy.wrap(backgroundColorPicker).should($swatch => {
            const color = $swatch.css('--swatch-color')
            expect(color).to.match(/(rgb\(173,\s*35,\s*35\)|#ad2323)/i)
          })
        })

      cy.log("finds the Transparent checkbox and verifies it can be checked")
      cy.get('[data-testid=background-transparency-checkbox]')
        .click({ force: true })
        .find('input[type="checkbox"]')
        .should('be.checked')
    })
    it("should keep expanded color picker fully visible when graph is near viewport bottom", () => {
      // Move the graph tile near the bottom of the viewport so the color picker
      // popover would overflow if not offset-corrected.
      cy.window().then(win => {
        const targetY = win.innerHeight - 150
        cy.get(".Graph-title-bar")
          .trigger("mousedown", { button: 0 })
          .trigger("mousemove", { clientY: targetY })
          .trigger("mouseup")
      })

      // Select the graph to show the inspector panel, then open the Format panel
      c.selectTile("graph", 0)
      graph.getDisplayStylesButton().click()
      cy.get(".color-picker-row").eq(0).find(".color-picker-thumb").click()

      // Expand the color picker via the "More" button
      cpp.getColorPickerToggleButton().click()
      cpp.getColorPicker().should("be.visible")

      // Assert the popover is fully within the viewport
      cpp.getColorPickerPopover().then($popover => {
        const rect = $popover[0].getBoundingClientRect()
        cy.window().then(win => {
          expect(rect.top).to.be.at.least(0,
            "popover top edge should not be above the viewport")
          expect(rect.bottom).to.be.at.most(win.innerHeight,
            "popover bottom edge should not extend below the viewport")
        })
      })
    })
    it.skip("should lead to a file download when the 'Export PNG Image' button is clicked", () => {
      const fileName = "Untitled Document.png"
      const downloadsFolder = Cypress.config("downloadsFolder")
      graph.getCameraButton().click()
      cy.get("[data-testid=export-png-image]").should("be.visible")
      cy.get("[data-testid=export-png-image]").click()
      cy.get("[data-testid=export-png-image]").should("not.exist")
      cy.get("[data-testid=cfm-dialog-shell]").should("be.visible")
      cy.get("[data-testid=cfm-dialog-title]").should("have.text", "Export File As ...")
      cy.get("[data-testid=cfm-dialog-workspace]").find("li").contains("Local File").click()
      cy.get("[data-testid=cfm-dialog-workspace]").find(".buttons a[download]").contains("Download")
        .should("be.visible").click()
      cy.get("[data-testid=cfm-dialog-shell]").should("not.exist")

      cy.task("fileExists", `${downloadsFolder}/${fileName}`).then((exists) => {
        // eslint-disable-next-line @typescript-eslint/no-unused-expressions
        expect(exists).to.be.true
        cy.task("clearFolder", downloadsFolder)
      })
    })
  })
  describe("graph bin configuration", () => {
    it("should disable Point Size control when display type is bars", () => {
      ah.openAxisAttributeMenu("bottom")
      ah.selectMenuAttribute("Sleep", "bottom") // Sleep => x-axis
      cy.wait(500)
      graph.getDisplayStylesButton().click()
      cy.get("[data-testid=point-size-slider]").should("not.have.attr", "data-disabled")
      graph.getDisplayConfigButton().click()
      cy.wait(500)
      cy.get("[data-testid=bars-radio-button]").click()
      cy.wait(500)
      graph.getDisplayStylesButton().click()
      cy.get("[data-testid=point-size-slider]").should("have.attr", "data-disabled", "true")
    })
    it("should add bin boundaries to plot when 'Group into Bins' is selected", () => {
      ah.openAxisAttributeMenu("bottom")
      ah.selectMenuAttribute("Sleep", "bottom") // Sleep => x-axis
      cy.wait(500)
      cy.get("[data-testid=bin-ticks-graph-1]").should("not.exist")
      graph.getDisplayConfigButton().click()
      cy.wait(500)
      cy.get("[data-testid=bins-radio-button]").click()
      cy.wait(500)
      cy.get("[data-testid=bin-ticks-graph-1]").should("exist")
    })
    it("should enable bin width and alignment options when 'Group into Bins' is selected", () => {
      ah.openAxisAttributeMenu("bottom")
      ah.selectMenuAttribute("Sleep", "bottom") // Sleep => x-axis
      graph.getDisplayConfigButton().click()
      cy.get("[data-testid=graph-bin-width-setting]").should("not.exist")
      cy.get("[data-testid=graph-bin-alignment-setting]").should("not.exist")
      cy.get("[data-testid=bins-radio-button]").click()
      cy.wait(500)
      cy.get("[data-testid=graph-bin-width-setting]").should("exist")
      cy.get("[data-testid=graph-bin-width-setting]").find("label").should("exist").and("have.text", "Bin width")
      cy.get("[data-testid=graph-bin-width-setting]").find("input").should("exist").should("have.value", "2")
      cy.get("[data-testid=graph-bin-alignment-setting]").should("exist")
      cy.get("[data-testid=graph-bin-alignment-setting]").find("label").should("exist").and("have.text", "Alignment")
      cy.get("[data-testid=graph-bin-alignment-setting]").find("input").should("exist").should("have.value", "2")
    })
    it("should update bin configuration when bin width and bin alignment values are changed", () => {
      ah.openAxisAttributeMenu("bottom")
      ah.selectMenuAttribute("Sleep", "bottom") // Sleep => x-axis
      graph.getDisplayConfigButton().click()
      cy.get("[data-testid=bins-radio-button]").click()
      cy.wait(500)
      cy.get("[data-testid=bin-ticks-graph-1]").should("exist")
      cy.get("[data-testid=bin-ticks-graph-1]").find("path.draggable-bin-boundary").should("have.length", 9)
      cy.get("[data-testid=bin-ticks-graph-1]").find("path.draggable-bin-boundary-cover").should("have.length", 9)
      cy.get("[data-testid=graph-bin-width-setting]").find("input").should("exist").should("have.value", "2")
      cy.get("[data-testid=graph-bin-width-setting]").find("input").clear().type("5")
      cy.get("[data-testid=graph-bin-alignment-setting]").find("input").should("exist").should("have.value", "2")
      cy.get("[data-testid=graph-bin-alignment-setting]").find("input").clear().type("3")
      cy.get("[data-testid=graph-bin-alignment-setting]").find("input").type("{enter}")
      cy.get("[data-testid=bin-ticks-graph-1]").find("path.draggable-bin-boundary").should("have.length", 4)
      cy.get("[data-testid=bin-ticks-graph-1]").find("path.draggable-bin-boundary-cover").should("have.length", 4)
    })
    it("should dynamically adjust bin width and alignment input field widths based on content", () => {
      ah.openAxisAttributeMenu("bottom")
      ah.selectMenuAttribute("Sleep", "bottom")
      graph.getDisplayConfigButton().click()
      cy.get("[data-testid=bins-radio-button]").click()

      const widthsAfterTyping: Record<string, string> = {}
      const fields = [
        { testId: "graph-bin-width-setting", initialValue: "2", longValue: "12345" },
        { testId: "graph-bin-alignment-setting", initialValue: "2", longValue: "987654" }
      ]

      // Check that input fields expand when longer values are entered
      fields.forEach((field) => {
        cy.get(`[data-testid=${field.testId}]`).should("be.visible")
        cy.get(`[data-testid=${field.testId}]`).find("input").should("have.value", field.initialValue)
        cy.get(`[data-testid=${field.testId}]`).find("input").invoke("css", "width").then((initialWidth) => {
          cy.get(`[data-testid=${field.testId}]`).find("input").clear().type(field.longValue)
          cy.get(`[data-testid=${field.testId}]`).find("input").invoke("css", "width").then((longerWidth) => {
            expect(parseFloat(String(longerWidth))).to.be.greaterThan(parseFloat(String(initialWidth)))
            widthsAfterTyping[field.testId] = String(longerWidth)
          })
        })
      })

      // Close and reopen palette to verify widths persist
      cy.get(`[data-testid=${fields[1].testId}]`).find("input").type("{enter}")
      cy.get("[data-testid=codap-graph]").click()
      cy.get(`[data-testid=${fields[1].testId}]`).should("not.exist")
      graph.getDisplayConfigButton().click()

      fields.forEach((field) => {
        cy.get(`[data-testid=${field.testId}]`).should("be.visible")
        cy.get(`[data-testid=${field.testId}]`).find("input").should("have.value", field.longValue)
        cy.get(`[data-testid=${field.testId}]`).find("input").invoke("css", "width").then((width) => {
          expect(width).to.equal(widthsAfterTyping[field.testId])
        })
      })
    })
    it("should reset bin width and alignment to default for new value range when attribute changes", () => {
      ah.openAxisAttributeMenu("bottom")
      ah.selectMenuAttribute("Sleep", "bottom") // Sleep => x-axis
      graph.getDisplayConfigButton().click()
      cy.get("[data-testid=bins-radio-button]").click()
      cy.wait(500)
      cy.get("[data-testid=bin-ticks-graph-1]").should("exist")
      cy.get("[data-testid=graph-bin-width-setting]").find("input").clear().type("5")
      cy.get("[data-testid=graph-bin-alignment-setting]").find("input").clear().type("3")
      cy.get("[data-testid=graph-bin-alignment-setting]").find("input").type("{enter}")
      // Close the config panel by clicking elsewhere before changing attributes
      cy.get(".document-container").click({ force: true })
      cy.wait(500)
      // Select the graph before dragging to ensure it can receive the drop
      c.selectTile("graph", 0)
      cy.wait(500)
      cy.dragAttributeToTarget("table", "Speed", "bottom")
      cy.wait(2000)  // Wait longer for graph to fully process attribute change and reset bin settings
      // Verify the attribute actually changed
      cy.get('[data-testid="axis-legend-attribute-button-bottom"]').should("have.text", "Speed")
      c.selectTile("graph", 0)  // Re-select graph to ensure inspector panel is for graph
      cy.wait(1000)  // Wait for inspector panel to fully update after tile selection
      // Open config panel fresh to get updated bin settings for new attribute
      graph.getDisplayConfigButton().should("exist").click()
      cy.wait(1000)  // Wait for config panel values to fully update
      cy.get("[data-testid=graph-bin-width-setting]").find("input").should("have.value", "20")
      cy.get("[data-testid=graph-bin-alignment-setting]").find("input").should("have.value", "0")
    })
    // skipping because dragging the bin boundary lines is not working in the cypress test runner
    it.skip("allows user to change bin width and alignment values by dragging the bin boundary lines", () => {
      ah.openAxisAttributeMenu("bottom")
      ah.selectMenuAttribute("Sleep", "bottom") // Sleep => x-axis
      graph.getDisplayConfigButton().click()
      cy.get("[data-testid=bins-radio-button]").click()
      cy.wait(500)
      cy.get("[data-testid=bin-ticks-graph-1]").should("exist")
      cy.get("[data-testid=graph-bin-width-setting]").find("input").should("exist").should("have.value", "2")
      cy.get("[data-testid=graph-bin-alignment-setting]").find("input").should("exist").should("have.value", "2")
      // focus on the plot area
      cy.get("[data-testid=bin-ticks-graph-1]").click()

      cy.window().then((win: Window) => {
        cy.get("[data-testid=bin-ticks-graph-1]").find("path.draggable-bin-boundary-cover").eq(2)
          .trigger("mousedown", { which: 1, force: true, view: win })
        cy.get("[data-testid=bin-ticks-graph-1]").find("path.draggable-bin-boundary-cover").eq(2)
          .trigger("mousemove", 20, 0, { force: true })
        cy.get("[data-testid=bin-ticks-graph-1]").find("path.draggable-bin-boundary-cover").eq(2)
          .trigger("mouseup", { force: true, view: win })
      })
      graph.getDisplayConfigButton().click()
      cy.get("[data-testid=graph-bin-width-setting]").find("input").invoke("val").then((value) => {
        const valueNum = parseFloat(value as string)
        expect(valueNum).to.be.closeTo(2.75, 0.25)
      })
      cy.get("[data-testid=graph-bin-alignment-setting]").find("input").invoke("val").then((value) => {
        const valueNum = parseFloat(value as string)
        expect(valueNum).to.be.closeTo(4, 0.1)
      })
    })
    it("should show a bar graph for categorical attr on primary axis with 'Fuse Dots into Bars' checked", () => {
      ah.openAxisAttributeMenu("bottom")
      ah.selectMenuAttribute("Habitat", "bottom") // Habitat => x-axis
      cy.get("[data-testid=bar-cover]").should("not.exist")
      graph.getDisplayConfigButton().click()
      cy.get("[data-testid=bar-chart-checkbox]").find("input").should("exist").and("have.attr", "type", "checkbox")
        .and("not.be.checked")
      cy.get("[data-testid=bar-chart-checkbox]").click()
      cy.get("[data-testid=bar-chart-checkbox]").find("input").should("be.checked")
      // TODO: It would be better to check for the exact number of bars,
      // but the number seems to vary depending on whether
      // you're running the test locally or in CI for some mysterious reason.
      // cy.get("[data-testid=bar-cover]").should("exist").and("have.length", 3)
      cy.get("[data-testid=bar-cover]").should("exist")
      cy.get(".axis-wrapper.left").find("[data-testid=attribute-label]").should("exist").and("have.text", "Count")
      cy.get("[data-testid=codap-case-table]").find("[role=row][aria-selected=true]").should("not.exist")
      cy.get("[data-testid=bar-cover]").eq(1).click({ force: true })
      cy.get("[data-testid=codap-case-table]").find("[role=row][aria-selected=true]")
        .should("have.length.greaterThan", 0)
      // TODO: Enable these checks once the number of bars is consistent. See comment above.
      // cy.get("[data-testid=codap-case-table]").find("[role=row][aria-selected=true]").should("have.length", 2)
      // cy.get("[data-testid=bar-cover]").eq(2).click({ shiftKey: true })
      // cy.get("[data-testid=codap-case-table]").find("[role=row][aria-selected=true]").should("have.length", 3)
      cy.dragAttributeToTarget("table", "Diet", "top")
      // TODO: See comment above regarding number of bars.
      // cy.get("[data-testid=bar-cover]").should("exist").and("have.length", 9)
      cy.get("[data-testid=bar-cover]").should("exist")
      cy.get("[data-testid=axis-legend-attribute-button-top]").click()
      cy.get("[role=menuitem]").contains("Remove Side-by-side Layout by Diet").click()
      graph.getDisplayConfigButton().click()
      cy.get("[data-testid=bar-chart-checkbox]").click()
      cy.get("[data-testid=bar-chart-checkbox]").find("input").should("not.be.checked")
      cy.get("[data-testid=bar-cover]").should("not.exist")
      cy.get(".axis-wrapper.left").find("[data-testid=attribute-label]").should("not.exist")
      cy.get("[data-testid=bar-chart-checkbox]").click()
      cy.get(".axis-wrapper.left").find("[data-testid=attribute-label]").should("exist").and("have.text", "Count")
      // TODO: See comment above regarding number of bars.
      // cy.get("[data-testid=bar-cover]").should("exist").and("have.length", 3)
      cy.get("[data-testid=bar-cover]").should("exist")
      ah.openAxisAttributeMenu("left")
      ah.addAttributeToAxis("Sleep", "left")
      cy.get(".axis-wrapper.left").find("[data-testid=attribute-label]").should("exist").and("have.text", "Sleep")
      cy.get("[data-testid=bar-cover]").should("not.exist")
    })
  })
  it("should show a histogram when 'Group into Bins' and 'Fuse Dots into Bars' are both checked", () => {
    ah.openAxisAttributeMenu("bottom")
    ah.selectMenuAttribute("Height", "bottom") // Height => x-axis
    cy.get("[data-testid=bar-cover]").should("not.exist")
    graph.getDisplayConfigButton().click()
    cy.get("[data-testid=bins-radio-button]").click()
    cy.get("[data-testid=bar-chart-checkbox]").click()
    cy.get("[data-testid=bar-cover]").should("exist").and("have.length", 7)
    cy.get("[data-testid=graph-bin-width-setting]").find("input").clear().type("2").type("{enter}")
    cy.wait(500)
    cy.get("[data-testid=bar-cover]").should("exist").and("have.length", 4)
    cy.wait(500)
    ah.openAxisAttributeMenu("bottom")
    ah.selectMenuAttribute("Speed", "bottom") // Speed => x-axis
    cy.wait(500)
    cy.get("[data-testid=bar-cover]").should("exist").and("have.length", 6)
    graph.getDisplayConfigButton().click()
    cy.get("[data-testid=bar-chart-checkbox]").click()
    cy.get("[data-testid=bar-cover]").should("not.exist")
  })
})

context("Graph date bin width unit", () => {
  const widthInput = () => cy.get("[data-testid=graph-bin-width-setting]").find("input")
  const unitButton = () => cy.get("[data-testid=graph-bin-width-unit]")

  beforeEach(function () {
    // a small document whose Date attribute spans 1787–2017
    cy.visit(`${Cypress.config("index")}?suppressUnsavedWarning`)
    cy.contains("button", "Create New Document").should("be.visible")
    cfm.openLocalDocWithUserEntry("cypress/fixtures/attribute-types.codap")
    cy.get('.codap-case-table [data-testid^="codap-attribute-button-"][data-label="Date"]').should("be.visible")
    c.getIconFromToolShelf("graph").click()
    ah.openAxisAttributeMenu("bottom")
    ah.selectMenuAttribute("Date", "bottom")
    c.selectTile("graph", 0)
    graph.getDisplayConfigButton().click()
    cy.get("[data-testid=bins-radio-button]").click()
  })

  it("defaults to a number of hours and keeps the width when the unit changes", () => {
    // about 230 years / 4 is about 503,000 hours, rounded down to 500,000
    widthInput().should("have.value", "500000")
    unitButton().should("contain.text", "hours")
    cy.get(".bin-ticks").find("path.draggable-bin-boundary").its("length").then(boundaryCount => {
      unitButton().click()
      cy.get("[data-testid=graph-bin-width-unit-popover]").find('[role="option"]').should("have.length", 3)
      cy.get("[data-testid=graph-bin-width-unit-minute]").click()
      unitButton().should("contain.text", "minutes")
      // the same width, in minutes, and the same bins
      widthInput().should("have.value", "30000000")
      cy.get(".bin-ticks").find("path.draggable-bin-boundary").should("have.length", boundaryCount)
    })
  })

  it("adjusts a width that's too small to the same minimum every time", () => {
    widthInput().clear().type("1{enter}")
    widthInput().invoke("val").then(minimumWidth => {
      expect(Number(minimumWidth)).to.be.greaterThan(1)
      widthInput().clear().type("1{enter}")
      widthInput().should("have.value", minimumWidth)
    })
  })
})
