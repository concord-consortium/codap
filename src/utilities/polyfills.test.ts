import { installAbortSignalTimeout } from "./polyfills"

describe("installAbortSignalTimeout", () => {
  const nativeTimeout = AbortSignal.timeout

  beforeEach(() => {
    jest.useFakeTimers()
  })

  afterEach(() => {
    AbortSignal.timeout = nativeTimeout
    jest.useRealTimers()
  })

  it("leaves a native AbortSignal.timeout alone", () => {
    const native = jest.fn()
    AbortSignal.timeout = native
    installAbortSignalTimeout()
    expect(AbortSignal.timeout).toBe(native)
  })

  it("adds AbortSignal.timeout when the browser lacks it, aborting with a TimeoutError", () => {
    // simulate Safari 15, which has AbortSignal but not its timeout method
    delete (AbortSignal as Partial<typeof AbortSignal>).timeout
    installAbortSignalTimeout()

    const signal = AbortSignal.timeout(600)
    expect(signal.aborted).toBe(false)
    jest.advanceTimersByTime(599)
    expect(signal.aborted).toBe(false)
    jest.advanceTimersByTime(1)
    expect(signal.aborted).toBe(true)
    expect(signal.reason).toBeInstanceOf(DOMException)
    expect(signal.reason.name).toBe("TimeoutError")
  })
})
