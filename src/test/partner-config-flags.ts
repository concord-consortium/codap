/*
 * The partner config page's field flags: plain text tied to their inputs by `aria-describedby`, never
 * alerts, so a flag that changes as the author types doesn't interrupt a screen reader. Every query checks that.
 */
export function getFlags(container: ParentNode = document) {
  const flags = Array.from(container.querySelectorAll<HTMLElement>(".field-flag"))
  flags.forEach(flag => expect(flag).not.toHaveAttribute("role"))
  return flags
}

export function queryFlag(container: ParentNode = document) {
  const flags = getFlags(container)
  expect(flags.length).toBeLessThanOrEqual(1)
  return flags[0] ?? null
}

export function getFlag(container: ParentNode = document) {
  const flags = getFlags(container)
  expect(flags).toHaveLength(1)
  return flags[0]
}
