import { reaction } from "mobx"
import {
  addCombinedDateTimeAttribute, combineDateTimeFormula, defaultCombinedAttributeName, getCombinedDatePrecision,
  getCombineDateTimePartners, getCombineDateTimePreview, getDateTimeRoles, hasTimeOfDay, isDateOrTimeAttribute,
  isTimeOnlyAttribute
} from "./combine-date-time"
import { formatDate } from "../../utilities/date-utils"
import { DataSet, IDataSet, toCanonical } from "./data-set"

function createData() {
  const data = DataSet.create({ name: "data" })
  data.addAttribute({ id: "name", name: "name" })
  data.addAttribute({ id: "day", name: "Obs Date" })
  data.addAttribute({ id: "time", name: "time" })
  data.addAttribute({ id: "stamp", name: "stamp" })
  data.addAttribute({ id: "clock", name: "clock" })
  data.addCases(toCanonical(data, [
    { name: "a", "Obs Date": "2026-10-27", time: "13:45", stamp: "2026-10-27 08:00", clock: "1:45 PM" },
    { name: "b", "Obs Date": "2026-10-28", time: "", stamp: "2026-10-28 09:00", clock: "2:00 am" }
  ]))
  return data
}

function attr(data: IDataSet, id: string) {
  return data.getAttribute(id)!
}

describe("combine date/time", () => {
  it("identifies time-only and date/time attributes", () => {
    const data = createData()
    expect(isTimeOnlyAttribute(attr(data, "time"))).toBe(true)
    expect(isTimeOnlyAttribute(attr(data, "clock"))).toBe(true)
    expect(isTimeOnlyAttribute(attr(data, "day"))).toBe(false)
    expect(isTimeOnlyAttribute(attr(data, "name"))).toBe(false)

    expect(isDateOrTimeAttribute(attr(data, "day"))).toBe(true)
    expect(isDateOrTimeAttribute(attr(data, "stamp"))).toBe(true)
    expect(isDateOrTimeAttribute(attr(data, "time"))).toBe(true)
    expect(isDateOrTimeAttribute(attr(data, "name"))).toBe(false)
  })

  it("treats an attribute with no values as neither", () => {
    const data = createData()
    data.addAttribute({ id: "empty", name: "empty" })
    expect(isTimeOnlyAttribute(attr(data, "empty"))).toBe(false)
    expect(isDateOrTimeAttribute(attr(data, "empty"))).toBe(false)
  })

  it("finds partners, excluding non-date attributes and time-only pairs", () => {
    const data = createData()
    const ids = (attrId: string) => getCombineDateTimePartners(data, attrId).map(a => a.id)
    expect(ids("day")).toEqual(["time", "stamp", "clock"])
    expect(ids("time")).toEqual(["day", "stamp"])
    expect(ids("name")).toEqual([])
    expect(ids("missing")).toEqual([])
  })

  it("excludes partners whose combined attribute would go in a rejected collection", () => {
    const data = createData()
    // move "Obs Date" to a new parent collection; pairs with it land in the child collection
    data.moveAttributeToNewCollection("day")
    const parentId = data.getCollectionForAttribute("day")!.id
    const childId = data.getCollectionForAttribute("time")!.id
    const ids = (attrId: string, rejectedId: string) =>
      getCombineDateTimePartners(data, attrId, {
        canAddToCollection: (collectionId: string) => collectionId !== rejectedId
      }).map(a => a.id)
    expect(ids("day", parentId)).toEqual(["time", "stamp", "clock"])
    expect(ids("day", childId)).toEqual([])
  })

  it("updates the time-only check when values change", () => {
    const data = createData()
    const time = attr(data, "time")
    expect(isTimeOnlyAttribute(time)).toBe(true)
    data.setCaseValues([{ __id__: data.items[0].__id__, time: "not a time" }])
    expect(isTimeOnlyAttribute(time)).toBe(false)
    data.setCaseValues([{ __id__: data.items[0].__id__, time: "13:45" }])
    expect(isTimeOnlyAttribute(time)).toBe(true)
  })

  it("has no partners when there is only one date/time attribute", () => {
    const data = DataSet.create({ name: "data" })
    data.addAttribute({ id: "day", name: "day" })
    data.addAttribute({ id: "name", name: "name" })
    data.addCases(toCanonical(data, [{ day: "2026-10-27", name: "a" }]))
    expect(getCombineDateTimePartners(data, "day")).toEqual([])
  })

  it("assigns the time role to a time-only attribute regardless of order", () => {
    const data = createData()
    const roles1 = getDateTimeRoles(attr(data, "time"), attr(data, "day"))
    expect(roles1.dateAttr.id).toBe("day")
    expect(roles1.timeAttr.id).toBe("time")
    const roles2 = getDateTimeRoles(attr(data, "day"), attr(data, "time"))
    expect(roles2.dateAttr.id).toBe("day")
    expect(roles2.timeAttr.id).toBe("time")
  })

  it("assigns the time role to the only attribute with a time of day", () => {
    const data = createData()
    // stamp has times, Obs Date doesn't, so stamp supplies the time whichever menu it's opened from
    for (const [first, second] of [["stamp", "day"], ["day", "stamp"]]) {
      const roles = getDateTimeRoles(attr(data, first), attr(data, second))
      expect(roles.dateAttr.id).toBe("day")
      expect(roles.timeAttr.id).toBe("stamp")
    }
  })

  it("lets the first attribute supply the date when both have times of day", () => {
    const data = createData()
    data.addAttribute({ id: "stamp2", name: "stamp2" })
    data.setCaseValues([{ __id__: data.items[0].__id__, stamp2: "2026-11-01 10:30" }])
    const roles = getDateTimeRoles(attr(data, "stamp2"), attr(data, "stamp"))
    expect(roles.dateAttr.id).toBe("stamp2")
    expect(roles.timeAttr.id).toBe("stamp")
  })

  it("identifies attributes with a time of day", () => {
    const data = createData()
    expect(hasTimeOfDay(attr(data, "time"))).toBe(true)
    expect(hasTimeOfDay(attr(data, "stamp"))).toBe(true)
    expect(hasTimeOfDay(attr(data, "day"))).toBe(false)
    expect(hasTimeOfDay(attr(data, "name"))).toBe(false)
  })

  it("updates whether an attribute has a time of day when its type changes", () => {
    const data = createData()
    const stamp = attr(data, "stamp")
    stamp.setUserType("categorical")
    expect(hasTimeOfDay(stamp)).toBe(false)

    // a type change doesn't change the values, so observers must be notified through the type
    const results: boolean[] = []
    const dispose = reaction(() => hasTimeOfDay(stamp), result => results.push(result))
    stamp.setUserType("date")
    expect(hasTimeOfDay(stamp)).toBe(true)
    expect(results).toEqual([true])
    dispose()
  })

  it("doesn't treat a Numeric attribute as time-only", () => {
    const data = createData()
    const time = attr(data, "time")
    // formulas read the number extracted from a Numeric value ("13:45" becomes 1345), not the time
    time.setUserType("numeric")
    expect(isTimeOnlyAttribute(time)).toBe(false)
    expect(hasTimeOfDay(time)).toBe(false)
    expect(getCombineDateTimePartners(data, "day").map(a => a.id)).toEqual(["stamp", "clock"])

    time.setUserType(undefined)
    expect(isTimeOnlyAttribute(time)).toBe(true)
  })

  it("excludes pairs in which neither attribute has a time of day", () => {
    const data = createData()
    data.addAttribute({ id: "end", name: "End" })
    data.setCaseValues(data.items.map(item => ({ __id__: item.__id__, end: "2026-10-30" })))
    const ids = (attrId: string) => getCombineDateTimePartners(data, attrId).map(a => a.id)
    expect(ids("day")).toEqual(["time", "stamp", "clock"])
    expect(ids("end")).toEqual(["time", "stamp", "clock"])
    // from stamp, the date-only attributes are offered, since stamp supplies the time
    expect(ids("stamp")).toEqual(["day", "time", "clock", "end"])
  })

  it("excludes hidden attributes", () => {
    const data = createData()
    const ids = getCombineDateTimePartners(data, "day", { isHidden: attrId => attrId === "clock" }).map(a => a.id)
    expect(ids).toEqual(["time", "stamp"])
  })

  it("builds a formula, escaping names that aren't valid identifiers", () => {
    expect(combineDateTimeFormula("Obs Date", "time")).toBe(
      "date(year(`Obs Date`), month(`Obs Date`), dayOfMonth(`Obs Date`), hours(time), minutes(time), seconds(time))"
    )
  })

  it("suggests a unique default name", () => {
    const data = createData()
    const roles = getDateTimeRoles(attr(data, "day"), attr(data, "time"))
    expect(defaultCombinedAttributeName(data, roles)).toBe("Obs Date_time")
    data.addAttribute({ name: "Obs Date_time" })
    expect(defaultCombinedAttributeName(data, roles)).toBe("Obs Date_time2")
  })

  it("adds a formula attribute after the last source attribute", () => {
    const data = createData()
    const roles = getDateTimeRoles(attr(data, "day"), attr(data, "time"))
    const newAttr = addCombinedDateTimeAttribute(data, roles, "when")!
    expect(newAttr.name).toBe("when")
    expect(newAttr.formula?.display).toBe(combineDateTimeFormula("Obs Date", "time"))
    expect(newAttr.datePrecision).toBe("minute")
    expect(data.attributes.map(a => a?.name)).toEqual(["name", "Obs Date", "time", "when", "stamp", "clock"])
  })

  it("makes the requested name unique and falls back to a default for a blank name", () => {
    const data = createData()
    const roles = getDateTimeRoles(attr(data, "day"), attr(data, "time"))
    expect(addCombinedDateTimeAttribute(data, roles, "name")?.name).toBe("name2")
    expect(addCombinedDateTimeAttribute(data, roles, "  ")?.name).toBe("Obs Date_time")
  })

  it("adds the attribute to the more deeply nested source collection", () => {
    const data = createData()
    // move "Obs Date" to a new parent collection
    data.moveAttributeToNewCollection("day")
    const childCollection = data.getCollectionForAttribute("time")!
    const roles = getDateTimeRoles(attr(data, "day"), attr(data, "time"))
    const newAttr = addCombinedDateTimeAttribute(data, roles, "when")!
    expect(data.getCollectionForAttribute(newAttr.id)?.id).toBe(childCollection.id)
    expect(childCollection.attributes.map(a => a?.name)).toEqual(["name", "time", "when", "stamp", "clock"])
  })

  it("uses second precision only when some time has seconds", () => {
    const data = createData()
    expect(getCombinedDatePrecision(attr(data, "time"))).toBe("minute")
    data.setCaseValues([{ __id__: data.items[1].__id__, time: "08:05:30" }])
    expect(getCombinedDatePrecision(attr(data, "time"))).toBe("second")
    expect(getCombinedDatePrecision(attr(data, "stamp"))).toBe("minute")
    data.setCaseValues([{ __id__: data.items[0].__id__, stamp: "2026-10-27 08:00:15" }])
    expect(getCombinedDatePrecision(attr(data, "stamp"))).toBe("second")
    const roles = getDateTimeRoles(attr(data, "day"), attr(data, "time"))
    expect(addCombinedDateTimeAttribute(data, roles, "when")?.datePrecision).toBe("second")
  })

  describe("getCombineDateTimePreview", () => {
    it("previews the first case that has both a date and a time", () => {
      const data = createData()
      const preview = getCombineDateTimePreview(getDateTimeRoles(attr(data, "day"), attr(data, "clock")))
      expect(preview).toEqual({ dateValue: "2026-10-27", timeValue: "1:45 PM", result: "10/27/2026, 1:45 PM" })
    })

    it("shows the time at midnight, as the combined attribute's minute precision does", () => {
      const data = createData()
      data.setCaseValues([{ __id__: data.items[0].__id__, clock: "12:00 AM" }])
      const preview = getCombineDateTimePreview(getDateTimeRoles(attr(data, "day"), attr(data, "clock")))
      expect(preview?.result).toBe("10/27/2026, 12:00 AM")
    })

    it("skips cases with a missing time", () => {
      const data = createData()
      data.setCaseValues([{ __id__: data.items[0].__id__, time: "" }])
      data.setCaseValues([{ __id__: data.items[1].__id__, time: "08:05:30" }])
      const preview = getCombineDateTimePreview(getDateTimeRoles(attr(data, "day"), attr(data, "time")))
      expect(preview).toEqual({ dateValue: "2026-10-28", timeValue: "08:05:30", result: "10/28/2026, 8:05:30 AM" })
    })

    it("returns undefined when no case has both values", () => {
      const data = createData()
      data.setCaseValues(data.items.map(item => ({ __id__: item.__id__, time: "" })))
      expect(getCombineDateTimePreview(getDateTimeRoles(attr(data, "day"), attr(data, "time")))).toBeUndefined()
    })
  })
})

describe("combine date/time with a day-first attribute", () => {
  it("previews the date part in the attribute's date order", () => {
    const data = DataSet.create({ name: "data" })
    data.addAttribute({ id: "day", name: "day", assumedDateOrder: "dmy" })
    data.addAttribute({ id: "time", name: "time" })
    data.addCases(toCanonical(data, [{ day: "3/4/2026", time: "13:45" }]))
    const preview = getCombineDateTimePreview({ dateAttr: attr(data, "day"), timeAttr: attr(data, "time") })
    expect(preview?.result).toBe(formatDate(new Date(2026, 3, 3, 13, 45), "minute"))
  })

  it("reads seconds from values that only parse in the attribute's order", () => {
    const data = DataSet.create({ name: "data" })
    data.addAttribute({ id: "stamp", name: "stamp", assumedDateOrder: "dmy" })
    data.addCases(toCanonical(data, [{ stamp: "13/4/2026 08:30:15" }]))
    expect(hasTimeOfDay(attr(data, "stamp"))).toBe(true)
    expect(getCombinedDatePrecision(attr(data, "stamp"))).toBe("second")
  })

  it("updates the seconds when an assumption change flips the order", () => {
    const data = DataSet.create({ name: "data" })
    // tied evidence, so the assumption decides the order
    data.addAttribute({ id: "stamp", name: "stamp", assumedDateOrder: "dmy" })
    data.addCases(toCanonical(data, [{ stamp: "13/4/2026 08:30:15" }, { stamp: "4/13/2026" }]))
    expect(getCombinedDatePrecision(attr(data, "stamp"))).toBe("second")
    attr(data, "stamp").setAssumedDateOrder("mdy")
    expect(getCombinedDatePrecision(attr(data, "stamp"))).not.toBe("second")
  })

  it("shows no preview for a date that isn't a date in the attribute's order", () => {
    const data = DataSet.create({ name: "data" })
    data.addAttribute({ id: "day", name: "day" })
    data.addAttribute({ id: "time", name: "time" })
    data.addCases(toCanonical(data, [
      { day: "3/16/2026", time: "13:45" }, { day: "14/3/2026", time: "" }, { day: "15/3/2026", time: "" }
    ]))
    expect(attr(data, "day").dateOrder).toBe("dmy")
    expect(getCombineDateTimePreview({ dateAttr: attr(data, "day"), timeAttr: attr(data, "time") })).toBeUndefined()
  })

  it("previews the first case whose date is a date in the attribute's order", () => {
    const data = DataSet.create({ name: "data" })
    data.addAttribute({ id: "day", name: "day" })
    data.addAttribute({ id: "time", name: "time" })
    data.addCases(toCanonical(data, [
      { day: "3/16/2026", time: "13:45" }, { day: "14/3/2026", time: "13:45" }, { day: "15/3/2026", time: "13:45" }
    ]))
    const preview = getCombineDateTimePreview({ dateAttr: attr(data, "day"), timeAttr: attr(data, "time") })
    expect(preview?.dateValue).toBe("14/3/2026")
    expect(preview?.result).toBe(formatDate(new Date(2026, 2, 14, 13, 45), "minute"))
  })
})
