import {
  logMessageWithReplacement, logModelChangeFn, logStringifiedObjectMessage, usedReplaceArgs
} from "./log-message"

describe("log-message", () => {
  it("logMessageWithReplacement reports the format string and the values its placeholders use", () => {
    expect(logMessageWithReplacement("Moved %@ to %@", { from: "a", to: "b", extra: "c" }, "data")).toEqual({
      message: "Moved a to b", args: { from: "a", to: "b", extra: "c" }, category: "data",
      formatStr: "Moved %@ to %@", replaceArgs: ["a", "b"]
    })
    expect(logMessageWithReplacement("Done", {}).replaceArgs).toEqual([])
  })

  it("logStringifiedObjectMessage reports the stringified object as its one value", () => {
    expect(logStringifiedObjectMessage("dragEnd: %@", { lower: 1, upper: 2 })).toEqual({
      message: "dragEnd: { lower: 1, upper: 2 }", args: { lower: 1, upper: 2 }, category: undefined,
      formatStr: "dragEnd: %@", replaceArgs: ["{ lower: 1, upper: 2 }"]
    })
    expect(logStringifiedObjectMessage("Close calculator", { type: "Calculator" }).replaceArgs).toEqual([])
  })

  it("logModelChangeFn reports the initial and final values", () => {
    let state = { x: 1, y: 2 }
    const logFn = logModelChangeFn("Moved from (%@, %@) to (%@, %@)", () => state)
    state = { x: 3, y: 4 }
    expect(logFn()).toEqual({
      message: "Moved from (1, 2) to (3, 4)", args: { xInitial: 1, yInitial: 2, x: 3, y: 4 }, category: undefined,
      formatStr: "Moved from (%@, %@) to (%@, %@)", replaceArgs: [1, 2, 3, 4]
    })
  })

  it("usedReplaceArgs keeps the values that sequential and numbered placeholders use", () => {
    const values = ["a", "b", "c"]
    expect(usedReplaceArgs("no placeholders", values)).toEqual([])
    expect(usedReplaceArgs("%@ and %@", values)).toEqual(["a", "b"])
    expect(usedReplaceArgs("only %@2", values)).toEqual(["a", "b"])
    expect(usedReplaceArgs("%{name} then %@", values)).toEqual(["a", "b"])
    expect(usedReplaceArgs("%@ %@ %@ %@", values)).toEqual(values)
  })
})
