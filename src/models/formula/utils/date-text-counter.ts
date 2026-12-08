// Counts the dates that formulas turn into text in the reader's numeric date format, so the formula manager can tell
// which formulas to recalculate when that format changes.
let dateTextCount = 0

export function countDateText() {
  ++dateTextCount
}

export function getDateTextCount() {
  return dateTextCount
}
