import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { DateOrder } from "../../utilities/date-order"
import { gLocale } from "../../utilities/translation/locale"
import { MultiScale } from "../axis/models/multi-scale"
import { isDateAxisModel } from "../axis/models/numeric-axis-models"
import { EditableSliderValue } from "./editable-slider-value"
import { ISliderModel } from "./slider-model"
import { SliderRangeValues } from "./slider-range-values"
import { addDates, setupSliderAndData } from "./slider-test-utils"

let mockDisplayOrder: DateOrder = "mdy"
jest.mock("../../utilities/date-order", () => ({
  ...jest.requireActual("../../utilities/date-order"),
  getDisplayDateOrder: () => mockDisplayOrder
}))

// the range's ends as shown, e.g. ["5/1/2005", "6/14/2005"] from "visible value(s) = 5/1/2005 - 6/14/2005"
function renderRangeEnds(slider: ISliderModel) {
  // as the slider sets up its scale: linear, with dates as epoch seconds
  const multiScale = new MultiScale({ scaleType: "linear", orientation: "horizontal" })
  multiScale.setLength(300)
  multiScale.setNumericDomain(slider.axis.domain)
  render(<SliderRangeValues sliderModel={slider} multiScale={multiScale}/>)
  const text = screen.getByTestId("slider-range-values").textContent ?? ""
  return text.split("=")[1].trim().split(" - ")
}

describe("a range slider bound to a date attribute", () => {
  it("returns to a numeric axis when switched to a numeric attribute", async () => {
    const { content, dataSet, slider } = await setupSliderAndData()
    const dates = addDates(content, ["2020-01-01", "2026-01-01"])
    slider.configureFromAttribute(dates, dates.attrFromName("when")!.id)
    expect(isDateAxisModel(slider.axis)).toBe(true)
    slider.configureFromAttribute(dataSet, dataSet.attrFromName("a3")!.id)
    expect(slider.scaleType).toBe("numeric")
    expect(isDateAxisModel(slider.axis)).toBe(false)
  })

  // a new range is a tenth of the axis wide, starting at the first date
  it.each([
    ["minutes", "2026-01-01T00:00", "2026-01-01T00:05", ["1/1/2026, 12:00:00 AM", "1/1/2026, 12:00:30 AM"]],
    ["hours", "2026-01-01T00:00", "2026-01-01T05:00", ["1/1/2026, 12:00 AM", "1/1/2026, 12:30 AM"]],
    ["days", "2026-01-01", "2026-01-11", ["1/1/2026, 12:00 AM", "1/2/2026, 12:00 AM"]],
    ["months", "2005-05-01", "2005-12-31", ["5/1/2005", "5/25/2005"]],
    ["decades", "1950-01-01", "2020-01-01", ["1/1950", "12/1956"]]
  ])("shows its range ends to the precision a graph's date axis would, for a span of %s",
      async (_label, first, last, ends) => {
    const { content, slider } = await setupSliderAndData()
    const dates = addDates(content, [first, last])
    slider.configureFromAttribute(dates, dates.attrFromName("when")!.id)
    expect(renderRangeEnds(slider)).toEqual(ends)
  })
})

describe("a date slider's current-value field", () => {
  it("reads typed text in the displayed date order", async () => {
    mockDisplayOrder = "dmy"
    const { content, slider } = await setupSliderAndData()
    const dates = addDates(content, ["2020-01-01", "2026-12-31"])
    slider.configureFromAttribute(dates, dates.attrFromName("when")!.id)
    const multiScale = new MultiScale({ scaleType: "linear", orientation: "horizontal" })
    multiScale.setLength(300)
    multiScale.setNumericDomain(slider.axis.domain)
    render(<EditableSliderValue sliderModel={slider} multiScale={multiScale}/>)
    const input = screen.getByTestId("slider-variable-value-text-input")
    fireEvent.change(input, { target: { value: "14/3/2026" } })
    fireEvent.blur(input)
    await waitFor(() => expect(slider.value).toBe(new Date(2026, 2, 14).valueOf() / 1000))
    mockDisplayOrder = "mdy"
  })

  it.each([["04.2026"], ["4/2026"], ["2026-04"]])("reads a month and year as shown at month precision: %s",
    async (text) => {
      const { content, slider } = await setupSliderAndData()
      const dates = addDates(content, ["2020-01-01", "2026-12-31"])
      slider.configureFromAttribute(dates, dates.attrFromName("when")!.id)
      const multiScale = new MultiScale({ scaleType: "linear", orientation: "horizontal" })
      multiScale.setLength(300)
      multiScale.setNumericDomain(slider.axis.domain)
      render(<EditableSliderValue sliderModel={slider} multiScale={multiScale}/>)
      const input = screen.getByTestId("slider-variable-value-text-input")
      fireEvent.change(input, { target: { value: text } })
      fireEvent.blur(input)
      await waitFor(() => expect(slider.value).toBe(new Date(2026, 3, 1).valueOf() / 1000))
    })

  it("reads dates displayed with spaces after the dots in the displayed order", async () => {
    mockDisplayOrder = "dmy"
    const { content, slider } = await setupSliderAndData()
    const dates = addDates(content, ["2020-01-01", "2026-12-31"])
    slider.configureFromAttribute(dates, dates.attrFromName("when")!.id)
    const multiScale = new MultiScale({ scaleType: "linear", orientation: "horizontal" })
    multiScale.setLength(300)
    multiScale.setNumericDomain(slider.axis.domain)
    render(<EditableSliderValue sliderModel={slider} multiScale={multiScale}/>)
    const input = screen.getByTestId("slider-variable-value-text-input")
    fireEvent.change(input, { target: { value: "3. 4. 2026" } })
    fireEvent.blur(input)
    await waitFor(() => expect(slider.value).toBe(new Date(2026, 3, 3).valueOf() / 1000))
    mockDisplayOrder = "mdy"
  })

  it("leaves the value alone on a blur without edits, even when the displayed date doesn't read back", async () => {
    const { content, slider } = await setupSliderAndData()
    const dates = addDates(content, ["2020-01-01", "2026-12-31"])
    slider.configureFromAttribute(dates, dates.attrFromName("when")!.id)
    const before = slider.value
    const multiScale = new MultiScale({ scaleType: "linear", orientation: "horizontal" })
    multiScale.setLength(300)
    multiScale.setNumericDomain(slider.axis.domain)
    const original = gLocale.current
    // Thai displays Buddhist-era years, which read back 543 years later
    gLocale.setCurrent("th")
    const { unmount } = render(<EditableSliderValue sliderModel={slider} multiScale={multiScale}/>)
    try {
      const input = screen.getByTestId("slider-variable-value-text-input")
      fireEvent.focus(input)
      fireEvent.blur(input)
      expect(slider.value).toBe(before)
    } finally {
      unmount()
      gLocale.setCurrent(original)
    }
  })

  it("keeps its value when typed text isn't a date in the displayed order", async () => {
    mockDisplayOrder = "dmy"
    const { content, slider } = await setupSliderAndData()
    const dates = addDates(content, ["2020-01-01", "2026-12-31"])
    slider.configureFromAttribute(dates, dates.attrFromName("when")!.id)
    const before = slider.value
    const multiScale = new MultiScale({ scaleType: "linear", orientation: "horizontal" })
    multiScale.setLength(300)
    multiScale.setNumericDomain(slider.axis.domain)
    render(<EditableSliderValue sliderModel={slider} multiScale={multiScale}/>)
    const input = screen.getByTestId("slider-variable-value-text-input")
    fireEvent.change(input, { target: { value: "04/13/2026" } })
    fireEvent.blur(input)
    expect(slider.value).toBe(before)
    expect(slider.axis.domain[0]).toBeGreaterThan(0)
    mockDisplayOrder = "mdy"
  })
})
