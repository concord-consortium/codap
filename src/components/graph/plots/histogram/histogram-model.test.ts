import { HistogramModel } from "./histogram-model"

describe("HistogramModel", () => {
  describe("a date attribute's fused bars", () => {
    const values: Record<string, string> = { c1: "6/25/2005", c2: "6/26/2005", c3: "7/30/2005" }
    const caseIDs = Object.keys(values)
    // bins of ten days, from local midnight on June 20, 2005: c1 and c2 share the first bin
    const kTenDays = 10 * 24 * 3600
    const kJune20 = new Date(2005, 5, 20).valueOf() / 1000

    function makeHistogram(binAlignment = kJune20) {
      const dataset = {
        items: caseIDs.map(__id__ => ({ __id__ })),
        getAttribute: () => ({ type: "date" }),
        getStrValue: (caseID: string) => values[caseID]
      }
      const dataConfig = {
        dataset,
        primaryAttributeID: "date",
        primaryAttributeType: "date",
        getCaseDataArray: () => caseIDs.map(caseID => ({ caseID }))
      }
      const histogram = HistogramModel.create({ _binWidth: kTenDays, _binAlignment: binAlignment })
      histogram.setGraphContext(dataConfig as any)
      return histogram
    }

    it("matches the cases in the same bin as a date's string value", () => {
      const matches = makeHistogram().matchingCasesForAttr("date", "6/25/2005")
      expect(matches.map(aCase => aCase.__id__)).toEqual(["c1", "c2"])
    })

    function tipFor(binAlignment?: number) {
      const histogram = makeHistogram(binAlignment)
      return histogram.barTipText({
        primaryMatches: histogram.matchingCasesForAttr("date", "6/25/2005"),
        casesInSubPlot: caseIDs,
        casePrimaryValue: "6/25/2005"
      })
    }

    it("counts those cases in the bar's tip, between the bin's edges as dates", () => {
      expect(tipFor()).toBe("2 of 3 (66.7%) are between 6/20/2005 and 6/30/2005")
    })

    it("shows the edges' time when the bins don't start at midnight", () => {
      const june19At3PM = new Date(2005, 5, 19, 15).valueOf() / 1000
      expect(tipFor(june19At3PM)).toBe("2 of 3 (66.7%) are between 6/19/2005, 3 PM and 6/29/2005, 3 PM")
    })
  })
})
