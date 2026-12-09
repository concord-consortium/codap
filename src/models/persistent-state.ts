import { applySnapshot, getSnapshot, types } from "mobx-state-tree"

const kPersistentStateKey = "persistentState"

// defined here (and re-exported by date-format.ts) so this model doesn't import from a module that imports it
export type NumericDateFormat = "auto" | "MM/DD/YYYY" | "DD/MM/YYYY" | "DD.MM.YYYY" | "YYYY-MM-DD"
export const kNumericDateFormats: readonly NumericDateFormat[] =
  ["auto", "MM/DD/YYYY", "DD/MM/YYYY", "DD.MM.YYYY", "YYYY-MM-DD"]

/*
  PersistentState represents globally accessible state that is not undoable and doesn't dirty the document
  (and thus trigger an auto-save), but is saved to local storage between sessions and shared between tabs.
 */
export const PersistentState = types.model("PersistentState", {
  toolbarPosition: types.optional(types.enumeration(["Top", "Left"]), "Top"),
  disableGraphicsAcceleration: types.maybe(types.boolean),
  hideWelcome: types.maybe(types.boolean),
  dateFormat: types.optional(types.enumeration<NumericDateFormat>("NumericDateFormat", [...kNumericDateFormats]),
    "auto")
})
.actions(self => ({
  save() {
    try {
      localStorage.setItem(kPersistentStateKey, JSON.stringify(getSnapshot(self)))
    } catch (e) {
      //
    }
  }
}))
.actions(self => ({
  setToolbarPosition(position: "Top" | "Left") {
    self.toolbarPosition = position
    self.save()
  },
  // Signature is `boolean`, not `boolean | undefined`: on re-enable we write
  // `false` explicitly rather than clearing to `undefined`, so the change
  // fires MobX reactions and the cross-tab `storage` event propagates.
  setDisableGraphicsAcceleration(disabled: boolean) {
    self.disableGraphicsAcceleration = disabled
    self.save()
  },
  setHideWelcome(hide: boolean) {
    self.hideWelcome = hide
    self.save()
  },
  setDateFormat(format: NumericDateFormat) {
    self.dateFormat = format
    self.save()
  }
}))

function getSavedSnapshot() {
  let storedState: string | null = null
  try {
    storedState = localStorage.getItem(kPersistentStateKey)
  } catch (e) {
    //
  }
  let saved: unknown = {}
  try {
    saved = storedState ? JSON.parse(storedState) : {}
  } catch (e) {
    //
  }
  // Keep only values this build accepts: browser storage is shared by every build served from the same origin, so a
  // value saved by another one (e.g. a date format added later) must not stop CODAP from loading.
  const properties: Record<string, { is(value: unknown): boolean }> = PersistentState.properties
  return Object.fromEntries(Object.entries(saved && typeof saved === "object" ? saved : {})
    .filter(([key, value]) => properties[key]?.is(value)))
}

export const persistentState = PersistentState.create(getSavedSnapshot())

export function updatePersistentStateFromStorage() {
  applySnapshot(persistentState, getSavedSnapshot())
}

// Updates persistentState whenever another tab changes the stored value
window.addEventListener("storage", e => {
  if (e.key === kPersistentStateKey) {
    updatePersistentStateFromStorage()
  }
})
