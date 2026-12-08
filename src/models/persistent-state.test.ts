import { applySnapshot } from "mobx-state-tree"
import { persistentState, updatePersistentStateFromStorage } from "./persistent-state"

describe("PersistentState", () => {
  it("can toggle toolbarPosition", () => {
    expect(persistentState.toolbarPosition).toBe("Top")
    persistentState.setToolbarPosition("Left")
    expect(persistentState.toolbarPosition).toBe("Left")
    persistentState.setToolbarPosition("Top")
    expect(persistentState.toolbarPosition).toBe("Top")
  })
  it("can toggle disableGraphicsAcceleration", () => {
    // persistentState is a module-level singleton, so a watch-mode re-run
    // can leave disableGraphicsAcceleration at `false` from the previous
    // run. Reset to the documented default (undefined) so the assertion
    // verifies the actual default rather than just any falsy value.
    applySnapshot(persistentState, { toolbarPosition: persistentState.toolbarPosition })
    expect(persistentState.disableGraphicsAcceleration).toBeUndefined()
    persistentState.setDisableGraphicsAcceleration(true)
    expect(persistentState.disableGraphicsAcceleration).toBe(true)
    persistentState.setDisableGraphicsAcceleration(false)
    expect(persistentState.disableGraphicsAcceleration).toBe(false)
  })
  it("can toggle hideWelcome and saves it", () => {
    applySnapshot(persistentState, { toolbarPosition: persistentState.toolbarPosition })
    expect(persistentState.hideWelcome).toBeUndefined()
    persistentState.setHideWelcome(true)
    expect(persistentState.hideWelcome).toBe(true)
    expect(JSON.parse(localStorage.getItem("persistentState")!).hideWelcome).toBe(true)
    persistentState.setHideWelcome(false)
    expect(persistentState.hideWelcome).toBe(false)
  })
  it("saves the date format", () => {
    persistentState.setDateFormat("DD.MM.YYYY")
    expect(JSON.parse(localStorage.getItem("persistentState")!).dateFormat).toBe("DD.MM.YYYY")
    persistentState.setDateFormat("auto")
  })
  it("ignores saved values it doesn't accept, such as a date format from another build", () => {
    const saved = { toolbarPosition: "Left", dateFormat: "QQ/QQ", hideWelcome: "yes", unknown: 1 }
    localStorage.setItem("persistentState", JSON.stringify(saved))
    // when another tab saves
    updatePersistentStateFromStorage()
    expect(persistentState.toolbarPosition).toBe("Left")
    expect(persistentState.dateFormat).toBe("auto")
    expect(persistentState.hideWelcome).toBeUndefined()
    // when CODAP starts
    jest.isolateModules(() => {
      const { persistentState: loaded } = jest.requireActual("./persistent-state")
      expect(loaded.toolbarPosition).toBe("Left")
      expect(loaded.dateFormat).toBe("auto")
    })
    localStorage.setItem("persistentState", "not json")
    expect(() => updatePersistentStateFromStorage()).not.toThrow()
    localStorage.removeItem("persistentState")
    updatePersistentStateFromStorage()
  })
})
