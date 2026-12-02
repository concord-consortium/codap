import { DisplayNameMap } from "../formula-types"
import {
  displayToCanonical, safeSymbolNameFromDisplayFormula,
  makeDisplayNamesSafe, customizeDisplayFormula, canonicalToDisplay
} from "./canonicalization-utils"
import { reverseDisplayNameMap, safeSymbolName } from "./name-mapping-utils"

const displayNameMapExample: DisplayNameMap = {
  "localNames": {
    "LifeSpan": "__CANONICAL_NAME__LOCAL_ATTR_ATTR_LIFE_SPAN",
    "Order": "__CANONICAL_NAME__LOCAL_ATTR_ATTR_ORDER",
    "caseIndex": "__CANONICAL_NAME__LOCAL_ATTR_CASE_INDEX",
    "v1": "__CANONICAL_NAME__GLOBAL_VALUE_GLOB_V1"
  },
  "dataSet": {
    "Mammals": {
      "id": "__CANONICAL_NAME__DATA_MAMMALS",
      "attribute": {
        "LifeSpan": "__CANONICAL_NAME__ATTR_LIFE_SPAN",
        "Order": "__CANONICAL_NAME__ATTR_ORDER",
      }
    },
    "Roller Coaster": {
      "id": "__CANONICAL_NAME__DATA_ROLLER_COASTER",
      "attribute": {
        // \, ', and " are added to test characters escaping
        "Park\"": "__CANONICAL_NAME__ATTR_PARK",
        "Top\\Speed'": "__CANONICAL_NAME__ATTR_TOP_SPEED",
      }
    }
  }
}

describe("safeSymbolNameFromDisplayFormula", () => {
  it("unescapes special characters and converts strings that are not parsable by Mathjs to valid symbol names", () => {
    // \\ and \` treated as one character
    expect(safeSymbolNameFromDisplayFormula("Attribute\\Test")).toEqual("Attribute_u5c_Test")
    expect(safeSymbolNameFromDisplayFormula("Attribute\\\\Test")).toEqual("Attribute_u5c_Test")
    expect(safeSymbolNameFromDisplayFormula("Attribute\\`Test")).toEqual("Attribute_u60_Test")
    expect(safeSymbolNameFromDisplayFormula("Attribute\\\\\\`Test")).toEqual("Attribute_u5c__u60_Test")
  })
})

describe("makeDisplayNamesSafe", () => {
  it("replaces all the symbols enclosed between `` with safe symbol names", () => {
    expect(makeDisplayNamesSafe("mean(`Attribute Name`)")).toEqual("mean(Attribute_u20_Name)")
    // \` and \\ treated as one symbol - unescaping is done in safeSymbolNameFromDisplayFormula
    expect(makeDisplayNamesSafe("`Attr\\\\Name` + `Attr\\`Name 2`")).toEqual("Attr_u5c_Name + Attr_u60_Name_u20_2")
  })
  it("handles a backtick-delimited name at the very start of the formula", () => {
    expect(makeDisplayNamesSafe("`Attribute Name` + 1")).toEqual("Attribute_u20_Name + 1")
  })
  it("handles adjacent backtick-delimited names", () => {
    expect(makeDisplayNamesSafe("`A`+`B`")).toEqual("A+B")
  })
  it("ignores an escaped backtick so it does not open a delimited name", () => {
    // a lone escaped backtick is not a delimiter; the text is left untouched
    expect(makeDisplayNamesSafe("a + \\` + b")).toEqual("a + \\` + b")
  })
  it("leaves an unterminated backtick untouched", () => {
    expect(makeDisplayNamesSafe("a + `unterminated")).toEqual("a + `unterminated")
  })
  it("leaves an empty backtick pair untouched", () => {
    expect(makeDisplayNamesSafe("a + `` + b")).toEqual("a + `` + b")
  })
  it("processes delimited names while leaving a lone escaped backtick untouched", () => {
    expect(makeDisplayNamesSafe("`My Attr` + \\` + `Other`")).toEqual("My_u20_Attr + \\` + Other")
  })
  it("treats an escaped backslash followed by a backtick as an opening delimiter", () => {
    // `\\` is an escaped (literal) backslash, so the following backtick DOES open a delimited name.
    // The old one-char lookbehind regex incorrectly treated this backtick as escaped and left it unprocessed.
    expect(makeDisplayNamesSafe("\\\\`Name`")).toEqual("\\\\Name")
  })
})

describe("customizeDisplayFormula", () => {
  it("leaves names that Object.prototype has alone", () => {
    for (const name of [
      "toString", "valueOf", "constructor", "hasOwnProperty", "isPrototypeOf", "propertyIsEnumerable", "__proto__"
    ]) {
      expect(customizeDisplayFormula(`${name} + 1`)).toEqual(`${name} + 1`)
    }
  })

  it("replaces all the assignment operators with equality operators", () => {
    expect(customizeDisplayFormula("a = 1")).toEqual("a == 1")
    expect(customizeDisplayFormula("a = b")).toEqual("a == b")
    expect(customizeDisplayFormula("a = b = c")).toEqual("a == b == c")
  })
  it("doesn't replace double equality operator", () => {
    expect(customizeDisplayFormula("a == 1")).toEqual("a == 1")
    expect(customizeDisplayFormula("a == b")).toEqual("a == b")
    expect(customizeDisplayFormula("a == b = c = d == e")).toEqual("a == b == c == d == e")
  })
  it("doesn't replace inequality operators", () => {
    expect(customizeDisplayFormula("a != 1")).toEqual("a != 1")
    expect(customizeDisplayFormula("a != b")).toEqual("a != b")
    expect(customizeDisplayFormula("a != b = c = d != e")).toEqual("a != b == c == d != e")

    expect(customizeDisplayFormula("a <= 1")).toEqual("a <= 1")
    expect(customizeDisplayFormula("a <= b")).toEqual("a <= b")
    expect(customizeDisplayFormula("a <= b = c = d <= e")).toEqual("a <= b == c == d <= e")

    expect(customizeDisplayFormula("a >= 1")).toEqual("a >= 1")
    expect(customizeDisplayFormula("a >= b")).toEqual("a >= b")
    expect(customizeDisplayFormula("a >= b = c = d >= e")).toEqual("a >= b == c == d >= e")
  })
  it("replaces unicode characters with MathJS supported characters", () => {
    expect(customizeDisplayFormula("a ≠ 1")).toEqual("a != 1")
    expect(customizeDisplayFormula("a ≠ b")).toEqual("a != b")
    expect(customizeDisplayFormula("a ≠ b = c = d ≠ e")).toEqual("a != b == c == d != e")

    expect(customizeDisplayFormula("a ≥ 1")).toEqual("a >= 1")
    expect(customizeDisplayFormula("a ≥ b")).toEqual("a >= b")
    expect(customizeDisplayFormula("a ≥ b = c = d ≥ e")).toEqual("a >= b == c == d >= e")

    expect(customizeDisplayFormula("a ≤ 1")).toEqual("a <= 1")
    expect(customizeDisplayFormula("a ≤ b")).toEqual("a <= b")
    expect(customizeDisplayFormula("a ≤ b = c = d ≤ e")).toEqual("a <= b == c == d <= e")

    expect(customizeDisplayFormula("a × 1")).toEqual("a * 1")
    expect(customizeDisplayFormula("a × b")).toEqual("a * b")
    expect(customizeDisplayFormula("a × b = c = d × e")).toEqual("a * b == c == d * e")

    expect(customizeDisplayFormula("a ÷ 1")).toEqual("a / 1")
    expect(customizeDisplayFormula("a ÷ b")).toEqual("a / b")
    expect(customizeDisplayFormula("a ÷ b = c = d ÷ e")).toEqual("a / b == c == d / e")

    expect(customizeDisplayFormula("π")).toEqual("pi")
    expect(customizeDisplayFormula("∞")).toEqual("Infinity")
  })
  it("replaces % with mod", () => {
    expect(customizeDisplayFormula("a % 1")).toEqual("a  mod  1")
    expect(customizeDisplayFormula("a%1")).toEqual("a mod 1")
    expect(customizeDisplayFormula("a % -1")).toEqual("a  mod  -1")
    expect(customizeDisplayFormula("a%-1")).toEqual("a mod -1")
  })
  it("replaces & with and", () => {
    expect(customizeDisplayFormula("a & b")).toEqual("a  and  b")
    expect(customizeDisplayFormula("a&b")).toEqual("a and b")
  })
  it("replaces | with or", () => {
    expect(customizeDisplayFormula("a | b")).toEqual("a  or  b")
    expect(customizeDisplayFormula("a|b")).toEqual("a or b")
  })
  it("replaces ! with not", () => {
    expect(customizeDisplayFormula("!a")).toEqual(" not a")
    expect(customizeDisplayFormula("a != b")).toEqual("a != b")
  })
  it("lowercases the XOR operator", () => {
    expect(customizeDisplayFormula("a XOR b")).toEqual("a xor b")
  })
  it("leaves NOT alone, so it can be the name of an attribute", () => {
    expect(customizeDisplayFormula("NOT + 1")).toEqual("NOT + 1")
    expect(customizeDisplayFormula("x and NOT")).toEqual("x and NOT")
  })
  it("replaces comments with spaces", () => {
    expect(customizeDisplayFormula("a + /* comment */ b")).toEqual("a +   b")
    expect(customizeDisplayFormula("a + b // comment")).toEqual("a + b  ")
  })
  it("replaces ternary operator with if() function", () => {
    expect(customizeDisplayFormula("a ? b : c")).toEqual("if(a, b, c)")
    // test other substitutions within ternary operator
    expect(customizeDisplayFormula("a = b ? c % 2 : d & e")).toEqual("if(a == b, c  mod  2, d  and  e)")
    // test nested ternary operators
    expect(customizeDisplayFormula("a ? b ? c : d : e")).toEqual("if(a, if(b, c, d), e)")
    expect(customizeDisplayFormula("a ? b : c ? d : e")).toEqual("if(a, b, if(c, d, e))")
  })
})

describe("displayToCanonical", () => {
  it("converts display formula to canonical formula", () => {
    expect(displayToCanonical(
      "mean(LifeSpan) * v1", displayNameMapExample
    )).toEqual("mean(__CANONICAL_NAME__LOCAL_ATTR_ATTR_LIFE_SPAN) * __CANONICAL_NAME__GLOBAL_VALUE_GLOB_V1")
  })
  it("treats NOT as the name of an attribute, with or without backticks", () => {
    const displayMap: DisplayNameMap = { localNames: { NOT: "__CANONICAL_NAME__LOCAL_ATTR_NOT" }, dataSet: {} }
    expect(displayToCanonical("NOT + 1", displayMap)).toEqual("__CANONICAL_NAME__LOCAL_ATTR_NOT + 1")
    expect(displayToCanonical("`NOT` + 1", displayMap)).toEqual("__CANONICAL_NAME__LOCAL_ATTR_NOT + 1")
  })
  describe("when function name or constant is equal to attribute name", () => {
    const displayMap: DisplayNameMap = {
      localNames: {
        mean: "__CANONICAL_NAME__LOCAL_ATTR_ATTR_MEAN",
      },
      dataSet: {}
    }
    it("still converts display formula to canonical formula correctly", () => {
      expect(displayToCanonical(
        "mean(mean) + 'mean'", displayMap
      )).toEqual('mean(__CANONICAL_NAME__LOCAL_ATTR_ATTR_MEAN) + "mean"')
    })
  })
  describe("when attribute name includes special characters", () => {
    const testDisplayMap: DisplayNameMap = {
      localNames: {
        [safeSymbolName("mean`attribute\\🙃")]: "__CANONICAL_NAME__LOCAL_ATTR_ATTR_MEAN",
      },
      dataSet: {}
    }
    it("works as long as it's enclosed in backticks", () => {
      expect(displayToCanonical(
        "mean(`mean\\`attribute\\\\🙃`) + 'mean'", testDisplayMap
      )).toEqual('mean(__CANONICAL_NAME__LOCAL_ATTR_ATTR_MEAN) + "mean"')
    })
  })
  describe("when two attribute names differ only in non-ASCII characters", () => {
    // The two Chinese names differ only in their first character (男 vs 女). Each must resolve to its own
    // attribute; previously both mangled to the same safe symbol and collided in the name map, so a formula
    // referencing one attribute was evaluated against the other.
    const testDisplayMap: DisplayNameMap = {
      localNames: {
        [safeSymbolName("男且喜欢")]: "__CANONICAL_NAME__LOCAL_ATTR_ATTR_MALE",
        [safeSymbolName("女且喜欢")]: "__CANONICAL_NAME__LOCAL_ATTR_ATTR_FEMALE",
      },
      dataSet: {}
    }
    it("resolves each name to its own attribute", () => {
      expect(displayToCanonical("count(`男且喜欢` = 'true')", testDisplayMap))
        .toEqual('count(__CANONICAL_NAME__LOCAL_ATTR_ATTR_MALE == "true")')
      expect(displayToCanonical("count(`女且喜欢` = 'true')", testDisplayMap))
        .toEqual('count(__CANONICAL_NAME__LOCAL_ATTR_ATTR_FEMALE == "true")')
    })
  })
  describe("when string constant includes special characters", () => {
    it("is converted and escaped correctly", () => {
      expect(displayToCanonical(
        `if(1 < 2, 'ok\\'ay', "not\\"okay")`, displayNameMapExample
      )).toEqual(`if(1 < 2, "ok'ay", "not\\"okay")`)
      // MathJS always uses double quotes for string constants.
      // This is fine, as the reverse function, canonicalToDisplay, will convert them back to single quotes.
    })
  })
  describe("when function name has a canonical alias (e.g. number → _number_)", () => {
    it("maps number to _number_ in canonical form", () => {
      expect(displayToCanonical(
        "number(LifeSpan)", displayNameMapExample
      )).toEqual("_number_(__CANONICAL_NAME__LOCAL_ATTR_ATTR_LIFE_SPAN)")
    })
  })
  describe("when attribute name is provided as string constant (e.g. lookup functions)", () => {
    it("is still converted correctly", () => {
      expect(displayToCanonical(
        'lookupByKey("Roller Coaster", "Park\\"", "Top\\\\Speed\'", Order) * 2', displayNameMapExample
      )).toEqual(
        'lookupByKey("__CANONICAL_NAME__DATA_ROLLER_COASTER", "__CANONICAL_NAME__ATTR_PARK", ' +
        '"__CANONICAL_NAME__ATTR_TOP_SPEED", __CANONICAL_NAME__LOCAL_ATTR_ATTR_ORDER) * 2'
      )
    })
  })
})

describe("reverseDisplayNameMap", () => {
  it("reverses the display name map", () => {
    expect(reverseDisplayNameMap(displayNameMapExample)).toEqual({
      __CANONICAL_NAME__LOCAL_ATTR_ATTR_LIFE_SPAN: "LifeSpan",
      __CANONICAL_NAME__LOCAL_ATTR_ATTR_ORDER: "Order",
      __CANONICAL_NAME__LOCAL_ATTR_CASE_INDEX: "caseIndex",
      __CANONICAL_NAME__GLOBAL_VALUE_GLOB_V1: "v1",
      __CANONICAL_NAME__DATA_MAMMALS: "Mammals",
      __CANONICAL_NAME__ATTR_LIFE_SPAN: "LifeSpan",
      __CANONICAL_NAME__ATTR_ORDER: "Order",
      __CANONICAL_NAME__DATA_ROLLER_COASTER: "Roller Coaster",
      __CANONICAL_NAME__ATTR_PARK: "Park\"",
      __CANONICAL_NAME__ATTR_TOP_SPEED: "Top\\Speed'",
    })
  })
})

describe("canonicalToDisplay", () => {
  // canonicalizes a display formula with the old names, then converts it back with the new ones, as a rename does
  const renameWith = (oldMap: DisplayNameMap, newMap: DisplayNameMap) => (display: string) =>
    canonicalToDisplay(displayToCanonical(display, oldMap), display, reverseDisplayNameMap(newMap))

  it("converts canonical formula to display formula maintaining whitespace characters", () => {
    expect(canonicalToDisplay(
      "mean(__CANONICAL_NAME__LOCAL_ATTR_ATTR_LIFE_SPAN) +__CANONICAL_NAME__GLOBAL_VALUE_GLOB_V1",
      "mean (\nLifeSpan\n) + v1 ", reverseDisplayNameMap(displayNameMapExample)
    )).toEqual("mean (\nLifeSpan\n) + v1 ")
    expect(canonicalToDisplay(
      "mean(__CANONICAL_NAME__LOCAL_ATTR_ATTR_LIFE_SPAN) + __CANONICAL_NAME__LOCAL_ATTR_ATTR_ORDER" +
      " * __CANONICAL_NAME__GLOBAL_VALUE_GLOB_V1",
      "mean (\nOldLifeSpan\n) + OldOrder * OldV1", reverseDisplayNameMap(displayNameMapExample)
    )).toEqual("mean (\nLifeSpan\n) + Order * v1")
  })
  it("throws an error if canonical formula contains unresolved canonical names", () => {
    expect(() => canonicalToDisplay(
      "mean(__CANONICAL_NAME__LOCAL_ATTR_ATTR_REMOVED_ATTRIBUTE)",
      "mean(RemovedAttribute)", reverseDisplayNameMap(displayNameMapExample)
    )).toThrow("canonicalToDisplay: canonical name not found in canonicalNameMap")
  })

  describe("when function name or constant is equal to attribute name", () => {
    const displayMap: DisplayNameMap = {
      localNames: {
        NewMeanAttr: "__CANONICAL_NAME__LOCAL_ATTR_ATTR_MEAN",
      },
      dataSet: {}
    }
    it("still converts canonical formula to display formula correctly", () => {
      expect(canonicalToDisplay(
        "mean(__CANONICAL_NAME__LOCAL_ATTR_ATTR_MEAN) + 'mean'",
        "mean ( mean ) + 'mean'", reverseDisplayNameMap(displayMap)
      )).toEqual("mean ( NewMeanAttr ) + 'mean'")
    })
  })
  describe("when the formula uses operators that mathjs spells differently", () => {
    const oldDisplayMap: DisplayNameMap = {
      localNames: {
        OldLifeSpan: "__CANONICAL_NAME__LOCAL_ATTR_ATTR_LIFE_SPAN",
        OldOrder: "__CANONICAL_NAME__LOCAL_ATTR_ATTR_ORDER"
      },
      dataSet: {}
    }
    // renames OldLifeSpan to LifeSpan and OldOrder to Order
    const rename = renameWith(oldDisplayMap, displayNameMapExample)
    it("renames attributes and keeps the operators as typed", () => {
      expect(rename("!OldLifeSpan")).toEqual("!LifeSpan")
      expect(rename("OldLifeSpan & !OldOrder")).toEqual("LifeSpan & !Order")
      expect(rename("OldLifeSpan XOR OldOrder")).toEqual("LifeSpan XOR Order")
      expect(rename("NOT OldLifeSpan")).toEqual("NOT LifeSpan")
      expect(rename("OldLifeSpan AND OldOrder OR OldLifeSpan")).toEqual("LifeSpan AND Order OR LifeSpan")
      expect(rename("OldLifeSpan ÷ OldOrder ≤ 2 // comment")).toEqual("LifeSpan ÷ Order ≤ 2 // comment")
    })
  })
  describe("when a short name also appears inside other text", () => {
    const oldMap: DisplayNameMap = {
      localNames: {
        N: "__CANONICAL_NAME__LOCAL_ATTR_N", a: "__CANONICAL_NAME__LOCAL_ATTR_A",
        e: "__CANONICAL_NAME__LOCAL_ATTR_E", x: "__CANONICAL_NAME__LOCAL_ATTR_X",
        orbit: "__CANONICAL_NAME__LOCAL_ATTR_ORBIT"
      },
      dataSet: {}
    }
    const newMap: DisplayNameMap = {
      localNames: {
        Count: "__CANONICAL_NAME__LOCAL_ATTR_N", Apple: "__CANONICAL_NAME__LOCAL_ATTR_A",
        Egg: "__CANONICAL_NAME__LOCAL_ATTR_E", Xray: "__CANONICAL_NAME__LOCAL_ATTR_X",
        NewOrbit: "__CANONICAL_NAME__LOCAL_ATTR_ORBIT"
      },
      dataSet: {}
    }
    const rename = renameWith(oldMap, newMap)
    it("renames only the names, not matching text in operators, literals or comments", () => {
      expect(rename("NOT N")).toEqual("NOT Count")
      expect(rename("x AND N")).toEqual("Xray AND Count")
      expect(rename("x and a")).toEqual("Xray and Apple")
      expect(rename("true + e")).toEqual("true + Egg")
      expect(rename("1e3 + e")).toEqual("1e3 + Egg")
      expect(rename("x /* a */ + a")).toEqual("Xray /* a */ + Apple")
      expect(rename("x // a\n+ a")).toEqual("Xray // a\n+ Apple")
      expect(rename("concat('a', a, \"e\")")).toEqual("concat('a', Apple, \"e\")")
    })
    it("renames names in syntax the formula editor's grammar doesn't parse", () => {
      expect(rename("2x + a")).toEqual("2Xray + Apple")
      expect(rename("2 orbit")).toEqual("2 NewOrbit")
      expect(rename("a mod 2")).toEqual("Apple mod 2")
      expect(rename("a! + x")).toEqual("Apple! + Xray")
      expect(rename("x[1] + a")).toEqual("Xray[1] + Apple")
    })
    it("leaves hexadecimal, binary and octal numbers alone", () => {
      const renameNonDecimal = renameWith(
        {
          localNames: {
            xff: "__CANONICAL_NAME__LOCAL_ATTR_XFF", b101: "__CANONICAL_NAME__LOCAL_ATTR_B101",
            o17: "__CANONICAL_NAME__LOCAL_ATTR_O17", i8: "__CANONICAL_NAME__LOCAL_ATTR_I8"
          },
          dataSet: {}
        },
        {
          localNames: {
            Hex: "__CANONICAL_NAME__LOCAL_ATTR_XFF", Bin: "__CANONICAL_NAME__LOCAL_ATTR_B101",
            Oct: "__CANONICAL_NAME__LOCAL_ATTR_O17", Size: "__CANONICAL_NAME__LOCAL_ATTR_I8"
          },
          dataSet: {}
        })
      expect(renameNonDecimal("0xff + xff")).toEqual("0xff + Hex")
      expect(renameNonDecimal("0b101 + b101 + 0o17 + o17")).toEqual("0b101 + Bin + 0o17 + Oct")
      // with a fraction and a word size
      expect(renameNonDecimal("0x1.8 + 0xFFi8 + i8")).toEqual("0x1.8 + 0xFFi8 + Size")
    })
    it("leaves constants alone", () => {
      expect(rename("x < Infinity")).toEqual("Xray < Infinity")
      expect(rename("x + NaN + 2a")).toEqual("Xray + NaN + 2Apple")
      expect(rename("if(x = null, undefined, a)")).toEqual("if(Xray = null, undefined, Apple)")
      expect(rename("x + pi + π")).toEqual("Xray + pi + π")
    })
    it("keeps string constants as typed", () => {
      expect(rename('concat(a, "\\n", x)')).toEqual('concat(Apple, "\\n", Xray)')
      expect(rename("a + 'x\\ty' + \"\\\"a\\\"\"")).toEqual("Apple + 'x\\ty' + \"\\\"a\\\"\"")
    })
    it("throws rather than guess when the display formula doesn't match the canonical formula", () => {
      expect(() => canonicalToDisplay("mean(__CANONICAL_NAME__LOCAL_ATTR_A)", "sum(a)", reverseDisplayNameMap(newMap)))
        .toThrow()
      expect(() => canonicalToDisplay("__CANONICAL_NAME__LOCAL_ATTR_A + 1", "a + b + 1", reverseDisplayNameMap(newMap)))
        .toThrow()
    })
    it("renames names in ternary expressions", () => {
      expect(rename("x ? a : 1")).toEqual("Xray ? Apple : 1")
      expect(rename("x ? a ? e : N : 2")).toEqual("Xray ? Apple ? Egg : Count : 2")
      expect(rename("x ? a : e ? N : 2")).toEqual("Xray ? Apple : Egg ? Count : 2")
      expect(rename("mean(x > 1 ? a : e)")).toEqual("mean(Xray > 1 ? Apple : Egg)")
      expect(rename("if(x, a, e) + (N ? 1 : 2)")).toEqual("if(Xray, Apple, Egg) + (Count ? 1 : 2)")
    })
  })
  describe("when attribute name includes special characters", () => {
    const testDisplayMap: DisplayNameMap = {
      localNames: {
        "new\\mean`attribute 🙃": "__CANONICAL_NAME__LOCAL_ATTR_ATTR_MEAN",
      },
      dataSet: {}
    }
    it("is enclosed in backticks and special characters are escaped", () => {
      expect(canonicalToDisplay(
        "mean(__CANONICAL_NAME__LOCAL_ATTR_ATTR_MEAN) + 'mean'",
        "mean ( mean ) + 'mean'", reverseDisplayNameMap(testDisplayMap)
      )).toEqual("mean ( `new\\\\mean\\`attribute 🙃` ) + 'mean'")
    })
  })
  describe("when string constant includes special characters", () => {
    it("is maintained and escaped correctly", () => {
      expect(canonicalToDisplay(
        `if(1 < 50, "ok'ay", "not\\"okay")`,
        `if(1 < 2, 'ok\\'ay', "not\\"okay")`, reverseDisplayNameMap(displayNameMapExample)
      )).toEqual(`if(1 < 2, 'ok\\'ay', "not\\"okay")`)
    })
  })
  describe("when attribute name is provided as a double quote string constant (e.g. lookup functions)", () => {
    it("is still converted correctly and is NOT enclosed in backticks", () => {
      expect(canonicalToDisplay(
        'lookupByKey("__CANONICAL_NAME__DATA_ROLLER_COASTER", "__CANONICAL_NAME__ATTR_PARK",' +
        ' "__CANONICAL_NAME__ATTR_TOP_SPEED", __CANONICAL_NAME__LOCAL_ATTR_ATTR_ORDER) * 2',
        'lookupByKey("Old Roller Coaster", "Old\\"Park", "Old\\"Top\'Speed", OldOrder) * 2',
        reverseDisplayNameMap(displayNameMapExample)
      )).toEqual('lookupByKey("Roller Coaster", "Park\\"", "Top\\\\Speed\'", Order) * 2')
    })
  })
  describe("when function name has a canonical alias (e.g. number → _number_)", () => {
    it("maps _number_ back to number in display form", () => {
      expect(canonicalToDisplay(
        "_number_(__CANONICAL_NAME__LOCAL_ATTR_ATTR_LIFE_SPAN)",
        "number(LifeSpan)", reverseDisplayNameMap(displayNameMapExample)
      )).toEqual("number(LifeSpan)")
    })
  })
  describe("when attribute name is provided as a single quote string constant (e.g. lookup functions)", () => {
    it("is still converted correctly and is NOT enclosed in backticks", () => {
      expect(canonicalToDisplay(
        "lookupByKey('__CANONICAL_NAME__DATA_ROLLER_COASTER', '__CANONICAL_NAME__ATTR_PARK'," +
        " '__CANONICAL_NAME__ATTR_TOP_SPEED', __CANONICAL_NAME__LOCAL_ATTR_ATTR_ORDER) * 2",
        "lookupByKey('Old Roller Coaster', 'Old\"Park', 'Old\"Top\\'Speed', OldOrder) * 2",
        reverseDisplayNameMap(displayNameMapExample)
      )).toEqual("lookupByKey('Roller Coaster', 'Park\"', 'Top\\\\Speed\\'', Order) * 2")
    })
  })
})
