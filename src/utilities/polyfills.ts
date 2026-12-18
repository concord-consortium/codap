// Built-ins that dependencies call without checking for them, on browsers we support that lack them.
// Imported first by index.tsx.

// Safari added AbortSignal.timeout() in 16.0. react-aria calls it on touch devices while it waits for the
// on-screen keyboard to open or close, so without it an iPad on iPadOS 15 throws.
export function installAbortSignalTimeout() {
  if (typeof AbortSignal === "undefined" || typeof AbortSignal.timeout === "function") return
  AbortSignal.timeout = (milliseconds: number) => {
    const controller = new AbortController()
    setTimeout(() => controller.abort(new DOMException("The operation timed out.", "TimeoutError")), milliseconds)
    return controller.signal
  }
}

installAbortSignalTimeout()
