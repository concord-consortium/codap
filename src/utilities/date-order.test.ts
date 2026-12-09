import { dateOrderForLocale } from "./date-order"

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

  it("builds the formatter once per locale", () => {
    const spy = jest.spyOn(Intl, "DateTimeFormat")
    try {
      dateOrderForLocale("fr-CA-x-cache-test")
      const callsAfterFirst = spy.mock.calls.length
      dateOrderForLocale("fr-CA-x-cache-test")
      expect(spy.mock.calls.length).toBe(callsAfterFirst)
    } finally {
      spy.mockRestore()
    }
  })
})
