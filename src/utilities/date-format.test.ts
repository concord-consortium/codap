import { persistentState } from "../models/persistent-state"
import { getDisplayDateOrder } from "./date-order"
import { getBrowserLocale, getNumericDateFormat, kNumericDateFormats } from "./date-format"
import { gLocale } from "./translation/locale"
import { setUrlParams } from "./url-params"

describe("numeric date format", () => {
  afterEach(() => {
    jest.restoreAllMocks()
    persistentState.setDateFormat("auto")
    setUrlParams("")
    gLocale.setCurrent("en-US")
  })

  it("lists the formats in order", () => {
    expect(kNumericDateFormats).toEqual(["auto", "MM/DD/YYYY", "DD/MM/YYYY", "DD.MM.YYYY", "YYYY-MM-DD"])
  })

  it("gets the browser locale, falling back to en-US", () => {
    expect(getBrowserLocale()).toBe("en-US")
    jest.spyOn(navigator, "languages", "get").mockReturnValue(["fr-CA"])
    expect(getBrowserLocale()).toBe("fr-CA")
    jest.spyOn(navigator, "languages", "get").mockReturnValue([])
    expect(getBrowserLocale()).toBe("en-US")
  })

  it("skips locale tags Intl rejects, and uses navigator.language when navigator.languages is empty", () => {
    jest.spyOn(navigator, "languages", "get").mockReturnValue(["en_US", "de-DE"])
    expect(getBrowserLocale()).toBe("de-DE")
    jest.spyOn(navigator, "languages", "get").mockReturnValue([])
    jest.spyOn(navigator, "language", "get").mockReturnValue("fr-FR")
    expect(getBrowserLocale()).toBe("fr-FR")
    jest.spyOn(navigator, "languages", "get").mockReturnValue(["en_US"])
    jest.spyOn(navigator, "language", "get").mockReturnValue("en_US")
    expect(getBrowserLocale()).toBe("en-US")
  })

  it("prefers a valid URL parameter, then the saved choice", () => {
    persistentState.setDateFormat("DD.MM.YYYY")
    expect(getNumericDateFormat()).toBe("DD.MM.YYYY")
    setUrlParams("?dateFormat=YYYY-MM-DD")
    expect(getNumericDateFormat()).toBe("YYYY-MM-DD")
    setUrlParams("?dateFormat=garbage")
    expect(getNumericDateFormat()).toBe("DD.MM.YYYY")
  })

  it("derives the display order from the format, falling back to the browser locale", () => {
    jest.spyOn(navigator, "languages", "get").mockReturnValue(["en-GB"])
    persistentState.setDateFormat("auto")
    expect(getDisplayDateOrder()).toBe("dmy")
    persistentState.setDateFormat("MM/DD/YYYY")
    expect(getDisplayDateOrder()).toBe("mdy")
    persistentState.setDateFormat("DD/MM/YYYY")
    expect(getDisplayDateOrder()).toBe("dmy")
    persistentState.setDateFormat("DD.MM.YYYY")
    expect(getDisplayDateOrder()).toBe("dmy")
    persistentState.setDateFormat("YYYY-MM-DD")
    expect(getDisplayDateOrder()).toBe("dmy")
  })

  it("ignores the UI translation language", () => {
    gLocale.setCurrent("es")
    expect(getDisplayDateOrder()).toBe("mdy")
  })
})
