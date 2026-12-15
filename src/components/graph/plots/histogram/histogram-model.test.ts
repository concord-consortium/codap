import { HistogramModel } from "./histogram-model"

describe("HistogramModel", () => {
  describe("a date attribute's fused bars", () => {
    const values: Record<string, string> = { c1: "6/25/2005", c2: "6/26/2005", c3: "7/30/2005" }
    const caseIDs = Object.keys(values)
    // bins of ten days, from local midnight on June 20, 2005: c1 and c2 share the first bin
    const kTenDays = 10 * 24 * 3600
    const kJune20 = new Date(2005, 5, 20).valueOf() / 1000

    function makeHistogram() {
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
      const histogram = HistogramModel.create({ _binWidth: kTenDays, _binAlignment: kJune20 })
      histogram.setGraphContext(dataConfig as any)
      return histogram
    }

    it("matches the cases in the same bin as a date's string value", () => {
      const matches = makeHistogram().matchingCasesForAttr("date", "6/25/2005")
      expect(matches.map(aCase => aCase.__id__)).toEqual(["c1", "c2"])
    })

    it("counts those cases in the bar's tip", () => {
      const histogram = makeHistogram()
      const tip = histogram.barTipText({
        primaryMatches: histogram.matchingCasesForAttr("date", "6/25/2005"),
        casesInSubPlot: caseIDs,
        casePrimaryValue: "6/25/2005"
      })
      expect(tip).toMatch(/^2 of 3 \(66\.7%\) are ≥ /)
    })
  })
})
