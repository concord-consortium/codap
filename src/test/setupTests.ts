import "@testing-library/jest-dom"
import "jest-canvas-mock"
import { enableFetchMocks } from "jest-fetch-mock"
import "jest-webgl-canvas-mock"
import { isEqual, isEqualWith } from "lodash"
import ResizeObserverPolyfill from "resize-observer-polyfill"
global.ResizeObserver = ResizeObserverPolyfill
// polyfill `TextEncoder` since it's not provided by JSDOM
// https://github.com/jsdom/jsdom/issues/2524
// https://github.com/inrupt/solid-client-authn-js/issues/1676#issuecomment-917016646
import { format, TextEncoder } from "util"
global.TextEncoder = TextEncoder
import { assertIsDefined } from "./assert-is-defined"
import { ConsoleMethod, IJestSpyConsoleOptions, jestSpyConsole, JestSpyConsoleFn } from "./jest-spy-console"

// mock DOM APIs not supported by JSDOM
Element.prototype.scrollIntoView = jest.fn()
// jsdom's Range has no layout methods, which CodeMirror calls when it measures text in an animation frame
Range.prototype.getClientRects = () => [] as unknown as DOMRectList
Range.prototype.getBoundingClientRect = () => document.createElement("div").getBoundingClientRect()

// jsdom does not provide window.matchMedia; coachmarks' reduced-motion hook depends on it
Object.defineProperty(window, "matchMedia", {
  writable: true,
  value: (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: jest.fn(),
    removeEventListener: jest.fn(),
    addListener: jest.fn(),
    removeListener: jest.fn(),
    dispatchEvent: jest.fn(),
  }),
})

// enable fetch mocking
enableFetchMocks()

declare global {
  function assertIsDefined<T>(value: T): asserts value is NonNullable<T>
  function jestSpyConsole(method: ConsoleMethod, fn: JestSpyConsoleFn,
                          options?: IJestSpyConsoleOptions): Promise<jest.SpyInstance>
}
global.assertIsDefined = assertIsDefined
global.jestSpyConsole = jestSpyConsole

let message = () => ""

function removeIdsReplacer(key: string, value: any) {
  return key === "id" ? undefined : value
}

// for use with lodash's isEqualWith function to implement toEqualWithoutIds custom jest matcher
const withoutIdsCustomizer = (rec: any, exp: any) => {
  if (Array.isArray(rec) && Array.isArray(exp) && (rec?.length !== exp?.length)) {
    message = () =>
      `array lengths must be equal\n` +
      `  Expected: ${exp.length}\n` +
      `  Received: ${rec.length}`
    return false
  }
  const _rec = JSON.parse(JSON.stringify(rec, removeIdsReplacer))
  const _exp = JSON.parse(JSON.stringify(exp, removeIdsReplacer))
  if (!isEqual(_rec, _exp)) {
    message = () =>
      `object values must match:\n` +
      `  Expected: ${JSON.stringify(_exp)}\n` +
      `  Received: ${JSON.stringify(_rec)}`
  }
  return true
}

// custom jest matcher for testing that copied objects are identical to the originals
// except for the object ids which should all be different.
expect.extend({
  toEqualWithoutIds(received: any, expected: any) {
    message = () => ""
    const pass = isEqualWith(received, expected, withoutIdsCustomizer)
    if (!pass && !message()) {
      message = () => "values differed even with ids ignored"
    }
    return { pass, message }
  }
})
declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace jest {
    interface Matchers<R> {
      toEqualWithoutIds(expected: any): R
    }
  }
}

// Fail a test that writes to console.warn or console.error; a test that expects one spies on the method (e.g. with
// jestSpyConsole). A late message fails the next test, or the file after its last test. Output from a test file's
// own top-level afterAll comes after the final check and isn't reported.
const unexpectedConsoleMessages: string[] = []
const recordUnexpected = (method: string, original: (...args: any[]) => void) => (...args: any[]) => {
  unexpectedConsoleMessages.push(`console.${method}: ${format(...args)}`)
  original(...args)
}
console.warn = recordUnexpected("warn", console.warn)
console.error = recordUnexpected("error", console.error)
function checkConsoleMessages() {
  if (unexpectedConsoleMessages.length) {
    const messages = unexpectedConsoleMessages.splice(0)
    const summary = messages.map(msg => `  ${msg.split("\n")[0]}`).join("\n")
    throw new Error(`Unexpected console output (spy on the console method if it's expected):\n${summary}`)
  }
}
afterEach(checkConsoleMessages)
afterAll(checkConsoleMessages)
