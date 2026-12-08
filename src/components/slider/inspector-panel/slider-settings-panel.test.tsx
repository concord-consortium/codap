import { act, render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { ISliderModel } from "../slider-model"
import { addDates, setupSliderAndData, spySliderEvents } from "../slider-test-utils"
import { SliderSettingsPalette } from "./slider-settings-panel"

function renderPalette(slider: ISliderModel) {
  return render(<SliderSettingsPalette sliderModel={slider} setShowPalette={jest.fn()}/>)
}

describe("SliderSettingsPalette", () => {
  it("shows a numeric attribute's units after the multiple restriction", async () => {
    const { dataSet, slider } = await setupSliderAndData()
    act(() => {
      slider.configureFromAttribute(dataSet, dataSet.attrFromName("a3")!.id)
      dataSet.attrFromName("a3")!.setUnits("cm")
    })
    renderPalette(slider)
    expect(screen.getByTestId("slider-multiples-units")).toHaveTextContent("cm")
    // and a screen reader hears them with the value
    expect(screen.getByTestId("slider-multiples-value-input")).toHaveAccessibleDescription("cm")
  })

  it("shows no units for an unbound slider", async () => {
    const { slider } = await setupSliderAndData()
    renderPalette(slider)
    expect(screen.queryByTestId("slider-multiples-units")).toBeNull()
  })

  it("shows no units for a date attribute, which has its unit menu", async () => {
    const { content, slider } = await setupSliderAndData()
    const dates = addDates(content, ["2020-03-15", "2025-06-10"])
    act(() => {
      slider.configureFromAttribute(dates, dates.attrFromName("when")!.id)
      dates.attrFromName("when")!.setUnits("cm")
    })
    renderPalette(slider)
    expect(screen.queryByTestId("slider-multiples-units")).toBeNull()
    expect(screen.getByTestId("slider-date-unit")).toBeInTheDocument()
  })
})

describe("SliderSettingsPalette logs and plugin notices", () => {
  // makes the change, returning the log messages and the component notices it sent
  async function changeSetting(change: () => Promise<void>, setup?: (slider: ISliderModel) => void) {
    const { content, slider } = await setupSliderAndData()
    setup?.(slider)
    renderPalette(slider)
    const events = spySliderEvents(content)
    await change()
    return { slider, logs: events.logs().map(entry => entry.message), notices: events.notices() }
  }
  // each setting sends V2's `change slider value`, naming the setting by its `get component` key
  const settingNotice = (slider: ISliderModel, setting: string, settingValue: unknown) => expect.objectContaining({
    operation: "change slider value", to: slider.value, setting, settingValue,
    state: expect.objectContaining({ [setting]: settingValue })
  })

  it("for the multiples restriction", async () => {
    const { slider, logs, notices } = await changeSetting(async () => {
      const input = screen.getByTestId("slider-multiples-value-input")
      await userEvent.clear(input)
      await userEvent.type(input, "0.5")
      await userEvent.tab()
    })
    expect(logs).toEqual([`sliderMultiplesOf: { "name": "${slider.name}", "restrictMultiplesOf to": "0.5" }`])
    expect(notices).toEqual([settingNotice(slider, "multipleOf", 0.5)])
  })

  it("for the speed", async () => {
    const { slider, logs, notices } = await changeSetting(async () => {
      const input = screen.getByTestId("slider-animation-rate-input")
      await userEvent.clear(input)
      await userEvent.type(input, "30")
      await userEvent.tab()
    })
    expect(logs).toEqual([`sliderMaxPerSecond: { "name": "${slider.name}", "maxPerSecond to": "30" }`])
    expect(notices).toEqual([settingNotice(slider, "animationRate", 30)])
  })

  it("for the direction, as its menu label and its index", async () => {
    const { slider, logs, notices } = await changeSetting(async () => {
      await userEvent.click(screen.getByTestId("slider-animation-direction"))
      await userEvent.click(screen.getByRole("option", { name: "High to Low" }))
    })
    expect(logs).toEqual([`sliderAnimationDirection: { "name": "${slider.name}", "to": "High to Low" }`])
    expect(notices).toEqual([settingNotice(slider, "animationDirection", 2)])
  })

  it("for the repetition, as its menu label and its index", async () => {
    const { slider, logs, notices } = await changeSetting(async () => {
      await userEvent.click(screen.getByTestId("slider-animation-repetition"))
      await userEvent.click(screen.getByRole("option", { name: "Nonstop" }))
    })
    expect(logs).toEqual([`sliderRepetitionMode: { "name": "${slider.name}", "to": "Nonstop" }`])
    expect(notices).toEqual([settingNotice(slider, "animationMode", 0)])
  })

  it("for a date slider's unit", async () => {
    const { slider, logs, notices } = await changeSetting(async () => {
      await userEvent.click(screen.getByTestId("slider-date-unit"))
      await userEvent.click(screen.getAllByRole("option")[0])
    }, aSlider => {
      aSlider.setScaleType("date")
      aSlider.setDateMultipleOfUnit("day")
      aSlider.setMultipleOf(1)
    })
    expect(logs).toEqual([`sliderDateMultipleOfUnit: { "name": "${slider.name}", "to": "year" }`])
    expect(notices).toEqual([settingNotice(slider, "dateMultipleOfUnit", "year")])
  })

  it("logs nothing for a speed left as it was", async () => {
    const { logs, notices } = await changeSetting(async () => {
      await userEvent.click(screen.getByTestId("slider-animation-rate-input"))
      await userEvent.tab()
    })
    expect(logs).toEqual([])
    expect(notices).toEqual([])
  })

  // what the model would store is compared, not what was typed: a multiple of 0 is none, and a negative multiple or
  // speed is taken as positive
  const typeInto = (testId: string, text: string) => async () => {
    const input = screen.getByTestId(testId)
    await userEvent.clear(input)
    await userEvent.type(input, text)
    await userEvent.tab()
  }

  it.each([
    ["a multiple of 0 with none set", "slider-multiples-value-input", "0", undefined],
    ["the negative of the multiple set", "slider-multiples-value-input", "-5", (slider: ISliderModel) =>
      slider.setMultipleOf(5)],
    ["the negative of the speed", "slider-animation-rate-input", "-20", undefined]
  ])("logs nothing for %s, which changes nothing", async (_, testId, text, setup) => {
    const { logs, notices } = await changeSetting(typeInto(testId, text), setup)
    expect(logs).toEqual([])
    expect(notices).toEqual([])
  })

  it("logs a negative multiple as the positive one the slider keeps", async () => {
    const { slider, logs, notices } = await changeSetting(typeInto("slider-multiples-value-input", "-0.5"))
    expect(logs).toEqual([`sliderMultiplesOf: { "name": "${slider.name}", "restrictMultiplesOf to": "0.5" }`])
    expect(notices).toEqual([settingNotice(slider, "multipleOf", 0.5)])
  })

  it("rejects a speed of 0, showing the speed again, and logs nothing", async () => {
    const { slider, logs, notices } = await changeSetting(typeInto("slider-animation-rate-input", "0"))
    expect(logs).toEqual([])
    expect(notices).toEqual([])
    expect(slider.animationRate).toBe(20)
    expect(screen.getByTestId("slider-animation-rate-input")).toHaveValue("20")
  })
})
