import React from "react"
import { render, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { tileNotification } from "../../../../models/tiles/tile-notifications"
import { DisplayConfigPalette } from "./display-config-palette"

// Mock InspectorPalette to just render children
jest.mock("../../../inspector-panel", () => ({
  InspectorPalette: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="inspector-palette">{children}</div>
  )
}))

// Mock SVG icon
jest.mock("../../../../assets/icons/inspector-panel/configuration-icon.svg", () => "ConfigurationIcon")

// Mock translation to return the key
jest.mock("../../../../utilities/translation/translate", () => ({
  t: (key: string) => key,
  translate: (key: string) => key
}))

// Mock mstReaction to be a no-op
jest.mock("../../../../utilities/mst-reaction", () => ({
  mstReaction: jest.fn()
}))

// Mock logMessageWithReplacement — capturing mock so tests can assert call args
const mockLogMessageWithReplacement = jest.fn()
jest.mock("../../../../lib/log-message", () => ({
  logMessageWithReplacement: (...args: unknown[]) => mockLogMessageWithReplacement(...args)
}))

// Mock tileNotification
jest.mock("../../../../models/tiles/tile-notifications", () => ({
  tileNotification: jest.fn()
}))

// Mock model type guards
const mockIsGraphContentModel = jest.fn()
const mockIsBinnedPlotModel = jest.fn()
const mockIsBarChartModel = jest.fn()

jest.mock("../../models/graph-content-model", () => ({
  isGraphContentModel: (...args: unknown[]) => mockIsGraphContentModel(...args)
}))
jest.mock("../../plots/histogram/histogram-model", () => ({
  isBinnedPlotModel: (...args: unknown[]) => mockIsBinnedPlotModel(...args)
}))
jest.mock("../../plots/bar-chart/bar-chart-model", () => ({
  isBarChartModel: (...args: unknown[]) => mockIsBarChartModel(...args)
}))

interface MockPlot {
  displayType: string
  isBinned: boolean
  showDisplayTypeSelection: boolean
  showFusePointsIntoBars: boolean
  showBreakdownTypes: boolean
  isUnivariateNumeric: boolean
}

const createMockPlot = (overrides?: Partial<MockPlot>): MockPlot => ({
  displayType: "points",
  isBinned: false,
  showDisplayTypeSelection: true,
  showFusePointsIntoBars: false,
  showBreakdownTypes: false,
  isUnivariateNumeric: true,
  ...overrides
})

const createMockGraphModel = (plotOverrides?: Partial<MockPlot>, extras?: Record<string, unknown>) => ({
  plot: createMockPlot(plotOverrides),
  dataConfiguration: { primaryAttributeType: "numeric" },
  pointsFusedIntoBars: false,
  applyModelChange: jest.fn((fn: () => void) => fn()),
  configureUnivariateNumericPlot: jest.fn(),
  fusePointsIntoBars: jest.fn(),
  pointDescription: { setPointStrokeSameAsFill: jest.fn() },
  ...extras
})

const createMockBinnedPlot = (overrides?: Partial<MockPlot>) => ({
  ...createMockPlot({ isBinned: true, ...overrides }),
  binWidth: 10,
  binAlignment: 0,
  binDetails: () => ({ binWidth: 10, binAlignment: 0 }),
  setBinWidth: jest.fn(),
  setBinAlignment: jest.fn(),
  setBinWidthUnit: jest.fn()
})

const createMockTile = (content: unknown) => ({
  content
} as any)

describe("DisplayConfigPalette", () => {
  const mockSetShowPalette = jest.fn()

  beforeEach(() => {
    jest.clearAllMocks()
    mockLogMessageWithReplacement.mockClear()
    mockIsGraphContentModel.mockReturnValue(false)
    mockIsBinnedPlotModel.mockReturnValue(false)
    mockIsBarChartModel.mockReturnValue(false)
  })

  it("renders nothing when tile has no graph content", () => {
    render(
      <DisplayConfigPalette setShowPalette={mockSetShowPalette} />
    )
    expect(screen.getByTestId("inspector-palette")).toBeInTheDocument()
    expect(screen.queryByTestId("points-radio-button")).not.toBeInTheDocument()
  })

  describe("with point display type selection", () => {
    beforeEach(() => {
      const graphModel = createMockGraphModel()
      mockIsGraphContentModel.mockReturnValue(true)
      // Make isGraphContentModel return the model when called, and also make the ternary work
      mockIsGraphContentModel.mockImplementation((content: unknown) => content === graphModel)
    })

    it("renders radio buttons for display types", () => {
      const graphModel = createMockGraphModel()
      mockIsGraphContentModel.mockImplementation(() => true)
      const tile = createMockTile(graphModel)

      render(
        <DisplayConfigPalette tile={tile} setShowPalette={mockSetShowPalette} />
      )

      expect(screen.getByTestId("points-radio-button")).toBeInTheDocument()
      expect(screen.getByTestId("bins-radio-button")).toBeInTheDocument()
      expect(screen.getByTestId("bars-radio-button")).toBeInTheDocument()
    })

    it("shows Bar for Each Point even when bins are selected", () => {
      const binnedPlot = createMockBinnedPlot({ showDisplayTypeSelection: true })
      const graphModel = createMockGraphModel(undefined, { plot: binnedPlot })
      mockIsGraphContentModel.mockReturnValue(true)
      mockIsBinnedPlotModel.mockReturnValue(true)
      const tile = createMockTile(graphModel)

      render(
        <DisplayConfigPalette tile={tile} setShowPalette={mockSetShowPalette} />
      )

      expect(screen.getByTestId("bars-radio-button")).toBeInTheDocument()
    })
  })

  describe("bin options", () => {
    it("shows bin width and alignment when bins are selected", () => {
      const binnedPlot = createMockBinnedPlot({ showDisplayTypeSelection: true })
      const graphModel = createMockGraphModel(undefined, { plot: binnedPlot })
      mockIsGraphContentModel.mockReturnValue(true)
      mockIsBinnedPlotModel.mockReturnValue(true)
      const tile = createMockTile(graphModel)

      render(
        <DisplayConfigPalette tile={tile} setShowPalette={mockSetShowPalette} />
      )

      expect(screen.getByTestId("graph-bin-width-setting")).toBeInTheDocument()
      expect(screen.getByTestId("graph-bin-alignment-setting")).toBeInTheDocument()
    })

    it("does not show bin options when points are selected", () => {
      const graphModel = createMockGraphModel()
      mockIsGraphContentModel.mockReturnValue(true)
      const tile = createMockTile(graphModel)

      render(
        <DisplayConfigPalette tile={tile} setShowPalette={mockSetShowPalette} />
      )

      expect(screen.queryByTestId("graph-bin-width-setting")).not.toBeInTheDocument()
    })

    it("commits bin width on Enter key", async () => {
      const user = userEvent.setup()
      const binnedPlot = createMockBinnedPlot({ showDisplayTypeSelection: true })
      const graphModel = createMockGraphModel(undefined, { plot: binnedPlot })
      mockIsGraphContentModel.mockReturnValue(true)
      mockIsBinnedPlotModel.mockReturnValue(true)
      const tile = createMockTile(graphModel)

      render(
        <DisplayConfigPalette tile={tile} setShowPalette={mockSetShowPalette} />
      )

      const binWidthInput = within(screen.getByTestId("graph-bin-width-setting")).getByRole("textbox")
      await user.clear(binWidthInput)
      await user.type(binWidthInput, "20{Enter}")
      expect(graphModel.applyModelChange).toHaveBeenCalled()
    })

    it("logs V2-compatible 'change %@ from %@ to %@' with stable arg keys on bin width change", async () => {
      const user = userEvent.setup()
      const binnedPlot = createMockBinnedPlot({ showDisplayTypeSelection: true })
      // binWidth starts at 10 (from createMockBinnedPlot)
      const graphModel = createMockGraphModel(undefined, { plot: binnedPlot })
      mockIsGraphContentModel.mockReturnValue(true)
      mockIsBinnedPlotModel.mockReturnValue(true)
      const tile = createMockTile(graphModel)

      render(
        <DisplayConfigPalette tile={tile} setShowPalette={mockSetShowPalette} />
      )

      const binWidthInput =
        within(screen.getByTestId("graph-bin-width-setting")).getByRole<HTMLInputElement>("textbox")
      // On mount the palette focuses this field and selects its text, two animation frames later.
      // Typing before that lands lets the select() swallow what was typed, leaving only the last
      // character. Wait for the selection, then type over it instead of clearing first.
      await waitFor(() => {
        expect(binWidthInput).toHaveFocus()
        expect(binWidthInput.selectionStart).toBe(0)
        expect(binWidthInput.selectionEnd).toBe(binWidthInput.value.length)
      })
      // type() clicks first, which collapses that selection, so state the replacement explicitly
      await user.type(binWidthInput, "20{Enter}", {
        initialSelectionStart: 0,
        initialSelectionEnd: binWidthInput.value.length
      })

      expect(mockLogMessageWithReplacement).toHaveBeenCalledWith(
        "change %@ from %@ to %@",
        { changedProperty: "binWidth", fromValue: 10, toValue: 20 }
      )
    })

    it("shows the model's width after a commit, even when the model keeps its width", async () => {
      // e.g. when the minimum bin width sets the width back to what it was
      const user = userEvent.setup()
      const binnedPlot = createMockBinnedPlot({ showDisplayTypeSelection: true })
      const graphModel = createMockGraphModel(undefined, { plot: binnedPlot })
      mockIsGraphContentModel.mockReturnValue(true)
      mockIsBinnedPlotModel.mockReturnValue(true)
      render(<DisplayConfigPalette tile={createMockTile(graphModel)} setShowPalette={mockSetShowPalette} />)

      const binWidthInput =
        within(screen.getByTestId("graph-bin-width-setting")).getByRole<HTMLInputElement>("textbox")
      await waitFor(() => {
        expect(binWidthInput).toHaveFocus()
        expect(binWidthInput.selectionEnd).toBe(binWidthInput.value.length)
      })
      await user.type(binWidthInput, "3{Enter}", {
        initialSelectionStart: 0,
        initialSelectionEnd: binWidthInput.value.length
      })
      expect(binnedPlot.setBinWidth).toHaveBeenCalledWith(3)
      // the mock's width stays 10
      expect(binWidthInput).toHaveValue("10")
    })

    it("doesn't commit a value the same as the one shown", async () => {
      const user = userEvent.setup()
      const binnedPlot = createMockBinnedPlot({ showDisplayTypeSelection: true })
      const graphModel = createMockGraphModel(undefined, { plot: binnedPlot })
      mockIsGraphContentModel.mockReturnValue(true)
      mockIsBinnedPlotModel.mockReturnValue(true)
      render(<DisplayConfigPalette tile={createMockTile(graphModel)} setShowPalette={mockSetShowPalette} />)

      const binWidthInput =
        within(screen.getByTestId("graph-bin-width-setting")).getByRole<HTMLInputElement>("textbox")
      // wait for the palette's on-mount selection of the field, which would otherwise swallow what's typed
      await waitFor(() => {
        expect(binWidthInput).toHaveFocus()
        expect(binWidthInput.selectionStart).toBe(0)
        expect(binWidthInput.selectionEnd).toBe(binWidthInput.value.length)
      })
      // the same width written differently, committed by Enter and then again by blur
      await user.type(binWidthInput, "10.0{Enter}", {
        initialSelectionStart: 0,
        initialSelectionEnd: binWidthInput.value.length
      })
      await user.tab()
      expect(graphModel.applyModelChange).not.toHaveBeenCalled()
      expect(binWidthInput).toHaveValue("10")
    })

    it("commits bin alignment on blur", async () => {
      const user = userEvent.setup()
      const binnedPlot = createMockBinnedPlot({ showDisplayTypeSelection: true })
      const graphModel = createMockGraphModel(undefined, { plot: binnedPlot })
      mockIsGraphContentModel.mockReturnValue(true)
      mockIsBinnedPlotModel.mockReturnValue(true)
      const tile = createMockTile(graphModel)

      render(
        <DisplayConfigPalette tile={tile} setShowPalette={mockSetShowPalette} />
      )

      const alignmentInput = within(screen.getByTestId("graph-bin-alignment-setting")).getByRole("textbox")
      await user.clear(alignmentInput)
      await user.type(alignmentInput, "5")
      await user.tab()
      expect(graphModel.applyModelChange).toHaveBeenCalled()
    })
  })

  describe("date bin width unit", () => {
    function renderDateBins() {
      const binnedPlot = {
        ...createMockBinnedPlot({ showDisplayTypeSelection: true }),
        binWidth: 7200,
        binWidthUnit: "hour",
        binDetails: () => ({ binWidth: 7200, binAlignment: 0 })
      }
      const graphModel = createMockGraphModel(undefined, {
        plot: binnedPlot, dataConfiguration: { primaryAttributeType: "date" }
      })
      mockIsGraphContentModel.mockReturnValue(true)
      mockIsBinnedPlotModel.mockReturnValue(true)
      render(<DisplayConfigPalette tile={createMockTile(graphModel)} setShowPalette={mockSetShowPalette} />)
      const widthInput =
        within(screen.getByTestId("graph-bin-width-setting")).getByRole<HTMLInputElement>("textbox")
      return { binnedPlot, graphModel, widthInput }
    }

    it("shows the width as a count of the unit", () => {
      const { widthInput } = renderDateBins()
      expect(widthInput).toHaveValue("2")
      expect(screen.getByTestId("graph-bin-width-unit")).toHaveTextContent("V3.dateUnit.hour.other")
    })

    it("has no unit menu for a numeric attribute", () => {
      const binnedPlot = createMockBinnedPlot({ showDisplayTypeSelection: true })
      const graphModel = createMockGraphModel(undefined, { plot: binnedPlot })
      mockIsGraphContentModel.mockReturnValue(true)
      mockIsBinnedPlotModel.mockReturnValue(true)
      render(<DisplayConfigPalette tile={createMockTile(graphModel)} setShowPalette={mockSetShowPalette} />)
      expect(screen.queryByTestId("graph-bin-width-unit")).not.toBeInTheDocument()
    })

    it("commits a typed count in the unit, logging the width in seconds", async () => {
      const user = userEvent.setup()
      const { binnedPlot, widthInput } = renderDateBins()
      // the palette focuses and selects the field two frames after mounting (see the bin width log test)
      await waitFor(() => {
        expect(widthInput).toHaveFocus()
        expect(widthInput.selectionEnd).toBe(widthInput.value.length)
      })
      await user.type(widthInput, "3{Enter}", { initialSelectionStart: 0, initialSelectionEnd: 1 })
      expect(binnedPlot.setBinWidth).toHaveBeenCalledWith(3 * 3600)
      expect(mockLogMessageWithReplacement).toHaveBeenCalledWith(
        "change %@ from %@ to %@", { changedProperty: "binWidth", fromValue: 7200, toValue: 10800 })
    })

    it("keeps the width when the unit changes", async () => {
      const user = userEvent.setup()
      const { binnedPlot, graphModel, widthInput } = renderDateBins()
      // wait for the palette's on-mount focus of the width field, which would otherwise close the menu
      await waitFor(() => expect(widthInput).toHaveFocus())
      await user.click(screen.getByTestId("graph-bin-width-unit"))
      await user.click(await screen.findByTestId("graph-bin-width-unit-minute"))
      expect(graphModel.applyModelChange).toHaveBeenCalled()
      expect(binnedPlot.setBinWidthUnit).toHaveBeenCalledWith("minute")
      // The width stays 7200 seconds; only the unit it's shown in changes. (Clicking the menu blurs the width
      // field, whose unchanged value isn't committed.)
      expect(binnedPlot.setBinWidth).not.toHaveBeenCalled()
    })
  })

  describe("fuse into bars checkbox", () => {
    it("shows checkbox when showFusePointsIntoBars is true", () => {
      const graphModel = createMockGraphModel({
        showDisplayTypeSelection: true,
        showFusePointsIntoBars: true
      })
      mockIsGraphContentModel.mockReturnValue(true)
      const tile = createMockTile(graphModel)

      render(
        <DisplayConfigPalette tile={tile} setShowPalette={mockSetShowPalette} />
      )

      expect(screen.getByTestId("bar-chart-checkbox")).toBeInTheDocument()
    })

    it("toggles fuse into bars on click", async () => {
      const user = userEvent.setup()
      const graphModel = createMockGraphModel({
        showDisplayTypeSelection: true,
        showFusePointsIntoBars: true
      })
      mockIsGraphContentModel.mockReturnValue(true)
      const tile = createMockTile(graphModel)

      render(
        <DisplayConfigPalette tile={tile} setShowPalette={mockSetShowPalette} />
      )

      await user.click(screen.getByTestId("bar-chart-checkbox"))
      expect(graphModel.applyModelChange).toHaveBeenCalled()
      // unbinned plot → "switch bar and dot" with to: "bars"
      expect(tileNotification).toHaveBeenCalledWith("switch bar and dot", { to: "bars" }, expect.anything())
    })

    it("emits toggle between histogram and dots notification for binned plot", async () => {
      const user = userEvent.setup()
      const binnedPlot = createMockBinnedPlot({
        showDisplayTypeSelection: true,
        showFusePointsIntoBars: true
      })
      const graphModel = createMockGraphModel(undefined, { plot: binnedPlot })
      mockIsGraphContentModel.mockReturnValue(true)
      mockIsBinnedPlotModel.mockReturnValue(true)
      const tile = createMockTile(graphModel)

      render(
        <DisplayConfigPalette tile={tile} setShowPalette={mockSetShowPalette} />
      )

      await user.click(screen.getByTestId("bar-chart-checkbox"))
      expect(graphModel.applyModelChange).toHaveBeenCalled()
      // binned plot → "toggle between histogram and dots" with to: "histogram"
      expect(tileNotification).toHaveBeenCalledWith(
        "toggle between histogram and dots", { to: "histogram" }, expect.anything()
      )
    })
  })

  describe("breakdown type radios", () => {
    it("shows breakdown types when showBreakdownTypes is true", () => {
      const graphModel = createMockGraphModel({
        showDisplayTypeSelection: true,
        showFusePointsIntoBars: true,
        showBreakdownTypes: true
      })
      mockIsGraphContentModel.mockReturnValue(true)
      mockIsBarChartModel.mockReturnValue(true)
      const tile = createMockTile(graphModel)

      render(
        <DisplayConfigPalette tile={tile} setShowPalette={mockSetShowPalette} />
      )

      expect(screen.getByTestId("count-radio-button")).toBeInTheDocument()
      expect(screen.getByTestId("percent-radio-button")).toBeInTheDocument()
      expect(screen.getByTestId("formula-radio-button")).toBeInTheDocument()
    })
  })
})
