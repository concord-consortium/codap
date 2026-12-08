import { displayToCanonical } from "../utils/canonicalization-utils"
import { math } from "./math"
import { persistentState } from "../../persistent-state"

describe("= operator", () => {
  it("compares dates for equality", () => {
    const fn1 = math.compile(`today() == today()`)
    expect(fn1.evaluate()).toBe(true)
    const fn2 = math.compile(`today() == today() + 24 * 3600`)
    expect(fn2.evaluate()).toBe(false)
  })
  it("compares dates for inequality", () => {
    const fn1 = math.compile(`today() != today()`)
    expect(fn1.evaluate()).toBe(false)
    const fn2 = math.compile(`today() != today() + 24 * 3600`)
    expect(fn2.evaluate()).toBe(true)
  })
})

describe("< operator", () => {
  it("compares numbers", () => {
    const f1 = math.compile("1 < 2")
    expect(f1.evaluate()).toBe(true)
    const f2 = math.compile("1 < 1")
    expect(f2.evaluate()).toBe(false)
    const f3 = math.compile("2 < 1")
    expect(f3.evaluate()).toBe(false)
    // NaN propagates as NaN
    const f4 = math.compile("0/0 < 0")
    expect(f4.evaluate()).toBeNaN()
    const f5 = math.compile("0 < 0/0")
    expect(f5.evaluate()).toBeNaN()
  })
  it("propagates empty values", () => {
    expect(math.compile("'' < 30").evaluate()).toEqual("")
    expect(math.compile("30 < ''").evaluate()).toEqual("")
    expect(math.compile("'' < ''").evaluate()).toEqual("")
    // empty paired with a non-numeric string falls through to lexical comparison (V2 parity)
    expect(math.compile("'' < 'abc'").evaluate()).toBe(true)
    // null/undefined operands normalize to "" for the lexical comparison rather than
    // stringifying as "null"/"undefined"
    expect(math.compile("x < 'abc'").evaluate({ x: null })).toBe(true)
    expect(math.compile("x < 'abc'").evaluate({ x: undefined })).toBe(true)
  })
  it("compares dates numerically", () => {
    const f1 = math.compile("today() < today()")
    expect(f1.evaluate()).toBe(false)
    const f2 = math.compile("today() + 24 * 3600 < today()")
    expect(f2.evaluate()).toBe(false)
    const f3 = math.compile("today() < today() + 24 * 3600")
    expect(f3.evaluate()).toBe(true)
  })
  it("compares numeric strings", () => {
    const f1 = math.compile("'1' < '2'")
    expect(f1.evaluate()).toBe(true)
    const f2 = math.compile("'1' < '1'")
    expect(f2.evaluate()).toBe(false)
    const f3 = math.compile("'2' < '1'")
    expect(f3.evaluate()).toBe(false)
    const f4 = math.compile("'1' < '12'")
    expect(f4.evaluate()).toBe(true)
  })
  it("compares strings", () => {
    const f1 = math.compile("'abc' < 'def'")
    expect(f1.evaluate()).toBe(true)
    const f2 = math.compile("'abc' < 'abc'")
    expect(f2.evaluate()).toBe(false)
    const f3 = math.compile("'def' < 'abc'")
    expect(f3.evaluate()).toBe(false)
  })
})

describe("<= operator", () => {
  it("compares numbers", () => {
    const f1 = math.compile("1 <= 2")
    expect(f1.evaluate()).toBe(true)
    const f2 = math.compile("1 <= 1")
    expect(f2.evaluate()).toBe(true)
    const f3 = math.compile("2 <= 1")
    expect(f3.evaluate()).toBe(false)
    // NaN propagates as NaN
    const f4 = math.compile("0/0 <= 0")
    expect(f4.evaluate()).toBeNaN()
    const f5 = math.compile("0 <= 0/0")
    expect(f5.evaluate()).toBeNaN()
  })
  it("propagates empty values", () => {
    expect(math.compile("'' <= 30").evaluate()).toEqual("")
    expect(math.compile("30 <= ''").evaluate()).toEqual("")
    expect(math.compile("'' <= ''").evaluate()).toEqual("")
    // empty paired with a non-numeric string falls through to lexical comparison (V2 parity)
    expect(math.compile("'' <= 'abc'").evaluate()).toBe(true)
  })
  it("compares dates numerically", () => {
    const f1 = math.compile("today() <= today()")
    expect(f1.evaluate()).toBe(true)
    const f2 = math.compile("today() + 24 * 3600 <= today()")
    expect(f2.evaluate()).toBe(false)
    const f3 = math.compile("today() <= today() + 24 * 3600")
    expect(f3.evaluate()).toBe(true)
  })
  it("compares numeric strings", () => {
    const f1 = math.compile("'1' <= '2'")
    expect(f1.evaluate()).toBe(true)
    const f2 = math.compile("'1' <= '1'")
    expect(f2.evaluate()).toBe(true)
    const f3 = math.compile("'2' <= '1'")
    expect(f3.evaluate()).toBe(false)
    const f4 = math.compile("'1' <= '12'")
    expect(f4.evaluate()).toBe(true)
  })
  it("compares strings", () => {
    const f1 = math.compile("'abc' <= 'def'")
    expect(f1.evaluate()).toBe(true)
    const f2 = math.compile("'abc' <= 'abc'")
    expect(f2.evaluate()).toBe(true)
    const f3 = math.compile("'def' <= 'abc'")
    expect(f3.evaluate()).toBe(false)
  })
})

describe("> operator", () => {
  it("compares numbers", () => {
    const f1 = math.compile("1 > 2")
    expect(f1.evaluate()).toBe(false)
    const f2 = math.compile("1 > 1")
    expect(f2.evaluate()).toBe(false)
    const f3 = math.compile("2 > 1")
    expect(f3.evaluate()).toBe(true)
    // NaN propagates as NaN
    const f4 = math.compile("0/0 > 0")
    expect(f4.evaluate()).toBeNaN()
    const f5 = math.compile("0 > 0/0")
    expect(f5.evaluate()).toBeNaN()
  })
  it("propagates empty values", () => {
    expect(math.compile("'' > 30").evaluate()).toEqual("")
    expect(math.compile("30 > ''").evaluate()).toEqual("")
    expect(math.compile("'' > ''").evaluate()).toEqual("")
    // empty paired with a non-numeric string falls through to lexical comparison (V2 parity)
    expect(math.compile("'abc' > ''").evaluate()).toBe(true)
  })
  it("compares dates numerically", () => {
    const f1 = math.compile("today() > today()")
    expect(f1.evaluate()).toBe(false)
    const f2 = math.compile("today() + 24 * 3600 > today()")
    expect(f2.evaluate()).toBe(true)
    const f3 = math.compile("today() > today() + 24 * 3600")
    expect(f3.evaluate()).toBe(false)
  })
  it("compares numeric strings", () => {
    const f1 = math.compile("'1' > '2'")
    expect(f1.evaluate()).toBe(false)
    const f2 = math.compile("'1' > '1'")
    expect(f2.evaluate()).toBe(false)
    const f3 = math.compile("'2' > '1'")
    expect(f3.evaluate()).toBe(true)
    const f4 = math.compile("'1' > '12'")
    expect(f4.evaluate()).toBe(false)
  })
  it("compares strings", () => {
    const f1 = math.compile("'abc' > 'def'")
    expect(f1.evaluate()).toBe(false)
    const f2 = math.compile("'abc' > 'abc'")
    expect(f2.evaluate()).toBe(false)
    const f3 = math.compile("'def' > 'abc'")
    expect(f3.evaluate()).toBe(true)
  })
})

describe(">= operator", () => {
  it("compares numbers", () => {
    const f1 = math.compile("1 >= 2")
    expect(f1.evaluate()).toBe(false)
    const f2 = math.compile("1 >= 1")
    expect(f2.evaluate()).toBe(true)
    const f3 = math.compile("2 >= 1")
    expect(f3.evaluate()).toBe(true)
    // NaN propagates as NaN
    const f4 = math.compile("0/0 >= 0")
    expect(f4.evaluate()).toBeNaN()
    const f5 = math.compile("0 >= 0/0")
    expect(f5.evaluate()).toBeNaN()
  })
  it("propagates empty values", () => {
    expect(math.compile("'' >= 30").evaluate()).toEqual("")
    expect(math.compile("30 >= ''").evaluate()).toEqual("")
    expect(math.compile("'' >= ''").evaluate()).toEqual("")
    // empty paired with a non-numeric string falls through to lexical comparison (V2 parity)
    expect(math.compile("'abc' >= ''").evaluate()).toBe(true)
  })
  it("compares dates numerically", () => {
    const f1 = math.compile("today() >= today()")
    expect(f1.evaluate()).toBe(true)
    const f2 = math.compile("today() + 24 * 3600 >= today()")
    expect(f2.evaluate()).toBe(true)
    const f3 = math.compile("today() >= today() + 24 * 3600")
    expect(f3.evaluate()).toBe(false)
  })
  it("compares numeric strings", () => {
    const f1 = math.compile("'1' >= '2'")
    expect(f1.evaluate()).toBe(false)
    const f2 = math.compile("'1' >= '1'")
    expect(f2.evaluate()).toBe(true)
    const f3 = math.compile("'2' >= '1'")
    expect(f3.evaluate()).toBe(true)
    const f4 = math.compile("'1' >= '12'")
    expect(f4.evaluate()).toBe(false)
  })
  it("compares strings", () => {
    const f1 = math.compile("'abc' >= 'def'")
    expect(f1.evaluate()).toBe(false)
    const f2 = math.compile("'abc' >= 'abc'")
    expect(f2.evaluate()).toBe(true)
    const f3 = math.compile("'def' >= 'abc'")
    expect(f3.evaluate()).toBe(true)
  })
})

describe("+ operator", () => {
  it("adding empty string to number returns empty string", () => {
    const f1 = math.compile("'' + 1")
    expect(f1.evaluate()).toEqual("")
    const f2 = math.compile("1 + ''")
    expect(f2.evaluate()).toEqual("")
  })

  it("adding empty string to string concatenates", () => {
    const f1 = math.compile("'' + 'a'")
    expect(f1.evaluate()).toEqual("a")
    const f2 = math.compile("'a' + ''")
    expect(f2.evaluate()).toEqual("a")
  })

  it("adds two numbers", () => {
    const fn = math.compile("1 + 2")
    expect(fn.evaluate()).toEqual(3)
  })

  it("adds two numeric strings", () => {
    const fn = math.compile("'1' + '2'")
    expect(fn.evaluate()).toEqual(3)
  })

  it("adds a number and a numeric string", () => {
    const fn = math.compile("1 + '2'")
    expect(fn.evaluate()).toEqual(3)
  })

  it("concatenates a number and a non-numeric string", () => {
    const fn = math.compile("1 + 'a'")
    expect(fn.evaluate()).toBe("1a")
  })

  it("throws an exception when adding dates", () => {
    const fn = math.compile("'1/1/2020' + '1/1/2020'")
    expect(() => fn.evaluate()).toThrow()
  })

  it("adds seconds to dates", () => {
    const fn = math.compile("'1/1/2020' + 60 * 60") // + 1 hour
    expect(fn.evaluate()).toEqual(new Date(2020, 0, 1, 1))
    const fn2 = math.compile("'1/1/2020' + 60 * 60 * 24") // + 1 day
    expect(fn2.evaluate()).toEqual(new Date(2020, 0, 2))

    const fn3 = math.compile("60 * 60 + '1/1/2020'") // + 1 hour
    expect(fn3.evaluate()).toEqual(new Date(2020, 0, 1, 1))
    const fn4 = math.compile("60 * 60 * 24 + '1/1/2020'") // + 1 day
    expect(fn4.evaluate()).toEqual(new Date(2020, 0, 2))
  })

  afterEach(() => persistentState.setDateFormat("auto"))

  it("concatenates dates and strings, writing the date as ISO whatever the reader's date format", () => {
    persistentState.setDateFormat("DD/MM/YYYY")
    const fn = math.compile("'1/2/2020' + ' is a date'")
    expect(fn.evaluate()).toEqual("2020-01-02 is a date")
    const fn1 = math.compile("'Date: ' + '1/2/2020 13:05'")
    expect(fn1.evaluate()).toEqual("Date: 2020-01-02 13:05")
  })

  it("keeps the seconds and milliseconds a date has when joining it with text", () => {
    expect(math.compile("'1/2/2020 00:00:30' + ''").evaluate()).toEqual("2020-01-02 00:00:30")
    expect(math.compile("'1/2/2020 03:04:05.678' + ''").evaluate()).toEqual("2020-01-02 03:04:05.678")
  })

  it("concatenates strings", () => {
    const fn = math.compile("'foo' + 'bar'")
    expect(fn.evaluate()).toEqual("foobar")
  })
})

describe("- operator", () => {
  it("subtracts two numbers", () => {
    const fn = math.compile("2 - 1")
    expect(fn.evaluate()).toEqual(1)
  })

  it("subtracts two numeric strings", () => {
    const fn = math.compile("'2' - '1'")
    expect(fn.evaluate()).toEqual(1)
  })

  it("subtracts a number and a numeric string", () => {
    const fn = math.compile("2 - '1'")
    expect(fn.evaluate()).toEqual(1)
  })

  it("subtracts dates", () => {
    const fn = math.compile("'1/2/2020' - '1/1/2020'") // 1 day
    const val1 = new Date(2020, 0, 2).valueOf()
    const val2 = new Date(2020, 0, 1).valueOf()
    expect(fn.evaluate()).toEqual((val1 - val2) / 1000)
  })

  it("subtracts a number from a date", () => {
    const fn = math.compile("'1/2/2020' - 86400") // 1 day
    expect(fn.evaluate()).toEqual(new Date(2020, 0, 1))
  })

  it("returns an empty string when either argument is an empty string", () => {
    const fn1 = math.compile("10 - ''")
    expect(fn1.evaluate()).toEqual("")
    const fn2 = math.compile("'' - 10")
    expect(fn2.evaluate()).toEqual("")
    const fn3 = math.compile("'' - ''")
    expect(fn3.evaluate()).toEqual("")
  })

  it("throws an error when subtracting a date from a number", () => {
    const fn = math.compile("86400 - '1/2/2020'") // 1 day
    expect(() => fn.evaluate()).toThrow()
  })

  it("throws an error when subtracting strings", () => {
    const fn = math.compile("'foo' - 'bar'")
    expect(() => fn.evaluate()).toThrow("Invalid arguments for subtract operator: foo, bar")
  })
})

describe("* operator", () => {
  it("multiplies two numbers", () => {
    const fn = math.compile("2 * 10")
    expect(fn.evaluate()).toEqual(20)
  })

  it("multiplies two numeric strings", () => {
    const fn = math.compile("'2' * '10'")
    expect(fn.evaluate()).toEqual(20)
  })

  it("multiplies a number and a numeric string", () => {
    const fn = math.compile("2 * '10'")
    expect(fn.evaluate()).toEqual(20)
  })

  it("returns an empty string when either argument is an empty string", () => {
    const fn1 = math.compile("10 * ''")
    expect(fn1.evaluate()).toEqual("")
    const fn2 = math.compile("'' * 10")
    expect(fn2.evaluate()).toEqual("")
    const fn3 = math.compile("'' * ''")
    expect(fn3.evaluate()).toEqual("")
  })

  it("throws an error when multiplying a date by a number", () => {
    const fn = math.compile("86400 * '1/2/2020'")
    expect(() => fn.evaluate()).toThrow()
  })

  it("throws an error when multiplying strings", () => {
    const fn = math.compile("'foo' * 'bar'")
    expect(() => fn.evaluate()).toThrow("Invalid arguments for multiply operator: foo, bar")
  })
})

describe("/ operator", () => {
  it("divides two numbers", () => {
    const fn = math.compile("2 / 10")
    expect(fn.evaluate()).toEqual(0.2)
  })

  it("divides two numeric strings", () => {
    const fn = math.compile("'2' / '10'")
    expect(fn.evaluate()).toEqual(0.2)
  })

  it("divides a number and a numeric string", () => {
    const fn = math.compile("2 / '10'")
    expect(fn.evaluate()).toEqual(0.2)
  })

  it("returns an empty string when either argument is an empty string", () => {
    const fn1 = math.compile("10 / ''")
    expect(fn1.evaluate()).toEqual("")
    const fn2 = math.compile("'' / 10")
    expect(fn2.evaluate()).toEqual("")
    const fn3 = math.compile("'' / ''")
    expect(fn3.evaluate()).toEqual("")
  })

  it("throws an error when dividing a date by a number", () => {
    const fn = math.compile("86400 / '1/2/2020'")
    expect(() => fn.evaluate()).toThrow()
  })

  it("throws an error when dividing strings", () => {
    const fn = math.compile("'foo' / 'bar'")
    expect(() => fn.evaluate()).toThrow("Invalid arguments for divide operator: foo, bar")
  })
})

describe("% (mod) operator", () => {
  it("propagates empty values", () => {
    const fn1 = math.compile("10 mod ''")
    expect(fn1.evaluate()).toEqual("")
    const fn2 = math.compile("'' mod 10")
    expect(fn2.evaluate()).toEqual("")
    const fn3 = math.compile("'' mod ''")
    expect(fn3.evaluate()).toEqual("")
  })
  it("computes modulus of two numbers", () => {
    const fn = math.compile("15 % 7")
    expect(fn.evaluate()).toEqual(1)
    const fn1 = math.compile("15 mod 7")
    expect(fn1.evaluate()).toEqual(1)
  })
  it("throws an error when computing modulus of strings", () => {
    const fn = math.compile("'foo' mod 'bar'")
    expect(() => fn.evaluate()).toThrow("Invalid arguments for mod operator: foo, bar")
  })
})

// The following operators and constants come from mathjs's built-in factories (not overridden by CODAP).
// They must be explicitly included in the minimal create() call in math.ts.

describe("^ (pow) operator", () => {
  it("raises a number to a power", () => {
    expect(math.evaluate("2 ^ 3")).toBe(8)
    expect(math.evaluate("9 ^ 0.5")).toBe(3)
    expect(math.evaluate("5 ^ 0")).toBe(1)
  })
})

describe("unary - operator", () => {
  it("negates a number", () => {
    expect(math.evaluate("-5")).toBe(-5)
    expect(math.evaluate("-(3 + 2)")).toBe(-5)
    expect(math.evaluate("--5")).toBe(5)
  })
})

describe("unary + operator", () => {
  it("returns the number unchanged", () => {
    expect(math.evaluate("+5")).toBe(5)
    expect(math.evaluate("+(3 + 2)")).toBe(5)
  })
})

// Evaluates a formula as it's typed, so symbol operators such as ! go through canonicalization.
const evaluateDisplay = (formula: string, scope: Record<string, any> = {}) =>
  math.evaluate(displayToCanonical(formula, { localNames: {}, dataSet: {} }), scope)

describe("and operator", () => {
  it("returns logical AND of two values", () => {
    expect(math.evaluate("true and true")).toBe(true)
    expect(math.evaluate("true and false")).toBe(false)
    expect(math.evaluate("false and true")).toBe(false)
    expect(math.evaluate("false and false")).toBe(false)
  })
  it("works in compound expressions", () => {
    expect(math.evaluate("1 < 2 and 3 < 4")).toBe(true)
    expect(math.evaluate("1 < 2 and 3 > 4")).toBe(false)
  })
  it("treats the text true and false as booleans", () => {
    expect(math.evaluate("x and true", { x: "false" })).toBe(false)
    expect(math.evaluate("x and true", { x: "FALSE" })).toBe(false)
    expect(math.evaluate("x and true", { x: "true" })).toBe(true)
    expect(math.evaluate("true and x", { x: "TRUE" })).toBe(true)
  })
  it("converts other values as boolean() does", () => {
    expect(math.evaluate("'abc' and true")).toBe(true)
    expect(math.evaluate("1 and true")).toBe(true)
    expect(math.evaluate("0 and true")).toBe(false)
    expect(math.evaluate("'0' and true")).toBe(false)
    expect(math.evaluate("true and 'false'")).toBe(false)
    expect(math.evaluate("true and '0.0'")).toBe(false)
  })
  it("returns empty for an empty operand unless the other operand is false", () => {
    expect(math.evaluate("'' and true")).toBe("")
    expect(math.evaluate("true and ''")).toBe("")
    expect(math.evaluate("'' and ''")).toBe("")
    expect(math.evaluate("x and true", { x: undefined })).toBe("")
    expect(math.evaluate("'' and false")).toBe(false)
    expect(math.evaluate("false and ''")).toBe(false)
  })
})

describe("or operator", () => {
  it("returns logical OR of two values", () => {
    expect(math.evaluate("true or true")).toBe(true)
    expect(math.evaluate("true or false")).toBe(true)
    expect(math.evaluate("false or true")).toBe(true)
    expect(math.evaluate("false or false")).toBe(false)
  })
  it("works in compound expressions", () => {
    expect(math.evaluate("1 > 2 or 3 < 4")).toBe(true)
    expect(math.evaluate("1 > 2 or 3 > 4")).toBe(false)
  })
  it("treats the text true and false as booleans", () => {
    expect(math.evaluate("x or false", { x: "false" })).toBe(false)
    expect(math.evaluate("x or false", { x: "true" })).toBe(true)
    expect(math.evaluate("false or x", { x: "FALSE" })).toBe(false)
  })
  it("converts other values as boolean() does", () => {
    expect(math.evaluate("'abc' or false")).toBe(true)
    expect(math.evaluate("0 or false")).toBe(false)
    expect(math.evaluate("'0' or false")).toBe(false)
  })
  it("returns empty for an empty operand unless the other operand is true", () => {
    expect(math.evaluate("'' or false")).toBe("")
    expect(math.evaluate("false or ''")).toBe("")
    expect(math.evaluate("'' or ''")).toBe("")
    expect(math.evaluate("'' or true")).toBe(true)
    expect(math.evaluate("true or ''")).toBe(true)
  })
})

describe("not operator", () => {
  it("returns logical NOT of a value", () => {
    expect(math.evaluate("not true")).toBe(false)
    expect(math.evaluate("not false")).toBe(true)
    expect(math.evaluate("not(1 > 2)")).toBe(true)
  })
  it("treats the text true and false as booleans", () => {
    expect(math.evaluate("not(x)", { x: "false" })).toBe(true)
    expect(math.evaluate("not(x)", { x: "TRUE" })).toBe(false)
  })
  it("converts other values as boolean() does", () => {
    expect(math.evaluate("not('abc')")).toBe(false)
    expect(math.evaluate("not(0)")).toBe(true)
    expect(math.evaluate("not('0')")).toBe(true)
  })
  it("returns empty for an empty operand", () => {
    expect(math.evaluate("not('')")).toBe("")
    expect(math.evaluate("not(x)", { x: undefined })).toBe("")
  })
})

describe("! operator", () => {
  it("returns logical NOT of a value", () => {
    expect(evaluateDisplay("!true")).toBe(false)
    expect(evaluateDisplay("!(1 > 2)")).toBe(true)
    expect(evaluateDisplay("!!(1 > 2)")).toBe(false)
    expect(evaluateDisplay("!x", { x: "false" })).toBe(true)
    expect(evaluateDisplay("!x", { x: "" })).toBe("")
  })
  it("binds more tightly than and/or", () => {
    expect(evaluateDisplay("!x & y", { x: false, y: false })).toBe(false)
    expect(evaluateDisplay("!x | y", { x: true, y: true })).toBe(true)
  })
  it("doesn't affect the != operator", () => {
    expect(evaluateDisplay("1 != 2")).toBe(true)
    expect(evaluateDisplay("1 != 1")).toBe(false)
    expect(evaluateDisplay("!(1 != 1)")).toBe(true)
  })
})

describe("xor operator", () => {
  it("returns logical XOR of two values", () => {
    expect(math.evaluate("true xor true")).toBe(false)
    expect(math.evaluate("true xor false")).toBe(true)
    expect(math.evaluate("false xor true")).toBe(true)
    expect(math.evaluate("false xor false")).toBe(false)
  })
  it("treats the text true and false as booleans", () => {
    expect(math.evaluate("x xor true", { x: "false" })).toBe(true)
    expect(math.evaluate("x xor true", { x: "TRUE" })).toBe(false)
  })
  it("converts other values as boolean() does", () => {
    expect(math.evaluate("'abc' xor false")).toBe(true)
    expect(math.evaluate("'0' xor true")).toBe(true)
    expect(math.evaluate("0 xor false")).toBe(false)
    expect(math.evaluate("true xor 'FALSE'")).toBe(true)
    expect(math.evaluate("true xor '0.0'")).toBe(true)
  })
  it("returns empty for an empty operand, since the result always depends on both", () => {
    expect(math.evaluate("'' xor true")).toBe("")
    expect(math.evaluate("false xor ''")).toBe("")
    expect(math.evaluate("x xor true", { x: undefined })).toBe("")
  })
  it("works as typed, in uppercase", () => {
    expect(evaluateDisplay("x XOR y", { x: "true", y: false })).toBe(true)
  })
})

describe("math constants", () => {
  it("provides pi and PI", () => {
    expect(math.evaluate("pi")).toBeCloseTo(Math.PI)
    expect(math.evaluate("PI")).toBeCloseTo(Math.PI)
  })
  it("provides e and E", () => {
    expect(math.evaluate("e")).toBeCloseTo(Math.E)
    expect(math.evaluate("E")).toBeCloseTo(Math.E)
  })
  it("provides true and false", () => {
    expect(math.evaluate("true")).toBe(true)
    expect(math.evaluate("false")).toBe(false)
  })
  it("provides Infinity", () => {
    expect(math.evaluate("Infinity")).toBe(Infinity)
  })
  it("provides NaN", () => {
    expect(math.evaluate("NaN")).toBeNaN()
  })
  it("provides phi and tau", () => {
    expect(math.evaluate("phi")).toBeCloseTo((1 + Math.sqrt(5)) / 2)
    expect(math.evaluate("tau")).toBeCloseTo(2 * Math.PI)
  })
  it("provides logarithmic constants", () => {
    expect(math.evaluate("LN10")).toBeCloseTo(Math.LN10)
    expect(math.evaluate("LN2")).toBeCloseTo(Math.LN2)
    expect(math.evaluate("LOG10E")).toBeCloseTo(Math.LOG10E)
    expect(math.evaluate("LOG2E")).toBeCloseTo(Math.LOG2E)
  })
  it("provides square root constants", () => {
    expect(math.evaluate("SQRT1_2")).toBeCloseTo(Math.SQRT1_2)
    expect(math.evaluate("SQRT2")).toBeCloseTo(Math.SQRT2)
  })
})
