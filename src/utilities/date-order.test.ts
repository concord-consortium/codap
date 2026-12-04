import { gLocale } from "./translation/locale"
import { dateOrderForLocale, getDefaultDateOrder, getDisplayDateOrder } from "./date-order"

describe("date order", () => {
  it("determines the order from a locale", () => {
    expect(dateOrderForLocale("en-US")).toBe("mdy")
    expect(dateOrderForLocale("en-GB")).toBe("dmy")
    expect(dateOrderForLocale("de")).toBe("dmy")
    expect(dateOrderForLocale("es")).toBe("dmy")
    expect(dateOrderForLocale("ja")).toBe("mdy")
  })

  it("falls back to month-first for an invalid locale", () => {
    expect(dateOrderForLocale("not a locale!")).toBe("mdy")
  })

  it("gets the default order from the browser language", () => {
    const spy = jest.spyOn(navigator, "languages", "get")
    spy.mockReturnValue(["de-DE", "en-US"])
    expect(getDefaultDateOrder()).toBe("dmy")
    spy.mockReturnValue([])
    expect(getDefaultDateOrder()).toBe("mdy")
    spy.mockRestore()
  })

  it("gets the display order from the current locale", () => {
    const original = gLocale.current
    try {
      gLocale.current = "de"
      expect(getDisplayDateOrder()).toBe("dmy")
      gLocale.current = "en-US"
      expect(getDisplayDateOrder()).toBe("mdy")
    } finally {
      gLocale.current = original
    }
  })
})
