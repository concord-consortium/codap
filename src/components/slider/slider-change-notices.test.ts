import { appState } from "../../models/app-state"
import {
  changeSliderAttributeNotification, changeSliderTypeNotification, changeSliderValueNotification,
  resumeSliderSelectionNotification, sendSliderEvent, sliderAxisBoundsNotification, sliderChangeNotices,
  startSliderAnimationNotification, stopSliderAnimationNotification
} from "./slider-notifications"
import { ISliderModel } from "./slider-model"
import { getSliderState } from "./slider-state"
import { setupSliderAndData, spySliderEvents, withSliderHistory } from "./slider-test-utils"

describe("slider notices", () => {
  it("carry the slider's state, and `to` is always the slider's value", async () => {
    const { tile, slider } = await setupSliderAndData()
    slider.setAnimationRate(20)
    const values = changeSliderValueNotification(tile, getSliderState(slider), "animationRate")!.message.values
    expect(values).toMatchObject({
      operation: "change slider value", to: slider.value, setting: "animationRate", settingValue: 20,
      state: getSliderState(slider), type: "DG.SliderView"
    })
  })

  it("leave the setting out of a value change", async () => {
    const { tile, slider } = await setupSliderAndData()
    const values = changeSliderValueNotification(tile, getSliderState(slider))!.message.values
    expect("setting" in values).toBe(false)
  })

  it("describe type, attribute, axis bounds, animation and resume", async () => {
    const { dataSet, tile, slider } = await setupSliderAndData()
    slider.configureFromAttribute(dataSet, dataSet.attrFromName("a3")!.id)
    const state = getSliderState(slider)
    const values = (notice: any) => notice.message.values
    expect(values(changeSliderTypeNotification(tile, state, "variable")))
      .toMatchObject({ operation: "change slider type", from: "variable", to: "visibility", state })
    expect(values(changeSliderAttributeNotification(tile, state)))
      .toMatchObject({ operation: "change slider attribute", dataContext: dataSet.name, attribute: "a3", state })
    expect(values(sliderAxisBoundsNotification(tile, state))).toMatchObject({
      operation: "change axis bounds", newBounds: { lower: state.lowerBound, upper: state.upperBound }, state
    })
    expect(values(startSliderAnimationNotification(tile, state)))
      .toMatchObject({ operation: "start slider animation", state })
    expect(values(stopSliderAnimationNotification(tile, state, "end")))
      .toMatchObject({ operation: "stop slider animation", reason: "end", state })
    expect(values(resumeSliderSelectionNotification(tile, state)))
      .toMatchObject({ operation: "resume slider selection", state })
  })

  it("are sent when a change is made, and describe the restored state when it's undone or redone", async () => {
    const { content, tile, slider } = await setupSliderAndData()
    const events = spySliderEvents(content)
    await withSliderHistory(async settle => {
      slider.applyModelChange(() => slider.setSliderType("visibility"), {
        undoStringKey: "V3.Undo.slider.changeType", redoStringKey: "V3.Redo.slider.changeType",
        ...sliderChangeNotices(tile, (sliderTile, state) => changeSliderTypeNotification(
          sliderTile, state, state.sliderType === "visibility" ? "variable" : "visibility"))
      })
      await settle()
      expect(events.notices()).toEqual([expect.objectContaining({
        operation: "change slider type", from: "variable", to: "visibility",
        state: expect.objectContaining({ sliderType: "visibility" })
      })])

      events.clear()
      appState.document.undoLastAction()
      await settle()
      expect(events.notices()).toContainEqual(expect.objectContaining({
        operation: "change slider type", from: "visibility", to: "variable",
        state: expect.objectContaining({ sliderType: "variable" })
      }))

      events.clear()
      appState.document.redoLastAction()
      await settle()
      expect(events.notices()).toContainEqual(expect.objectContaining({
        operation: "change slider type", from: "variable", to: "visibility"
      }))
    })
  })

  it("describe the slider as the undo or redo left it, though playback moved its value since", async () => {
    const { content, tile, slider } = await setupSliderAndData()
    const events = spySliderEvents(content)
    slider.setValue(0)
    await withSliderHistory(async settle => {
      slider.applyModelChange(() => slider.setAnimationRate(30), {
        undoStringKey: "DG.Undo.slider.changeSpeed", redoStringKey: "DG.Redo.slider.changeSpeed",
        ...sliderChangeNotices(tile, (sliderTile, state) =>
          changeSliderValueNotification(sliderTile, state, "animationRate"))
      })
      await settle()
      // as playback moves the value, without undo
      slider.applyModelChange(() => slider.setValue(1), { noDirty: true })
      await settle()
      events.clear()
      appState.document.undoLastAction()
      await settle()
      expect(slider.value).toBe(1)
      expect(events.notices()).toEqual([expect.objectContaining({
        operation: "change slider value", to: 1, settingValue: 20,
        state: expect.objectContaining({ value: 1, animationRate: 20 })
      })])
      slider.applyModelChange(() => slider.setValue(2), { noDirty: true })
      await settle()
      events.clear()
      appState.document.redoLastAction()
      await settle()
      expect(events.notices()).toEqual([expect.objectContaining({
        to: 2, settingValue: 30, state: expect.objectContaining({ value: 2, animationRate: 30 })
      })])
    })
  })

  it("describe the restored slider when a change made before its close and the undone close is undone", async () => {
    const { content, tile, slider } = await setupSliderAndData()
    const tileId = tile.id
    const events = spySliderEvents(content)
    await withSliderHistory(async settle => {
      slider.applyModelChange(() => slider.setAnimationRate(30), {
        undoStringKey: "DG.Undo.slider.changeSpeed", redoStringKey: "DG.Redo.slider.changeSpeed",
        ...sliderChangeNotices(tile, (sliderTile, state) =>
          changeSliderValueNotification(sliderTile, state, "animationRate"))
      })
      await settle()
      content.applyModelChange(() => content.deleteTile(tileId), {
        undoStringKey: "DG.Undo.component.close", redoStringKey: "DG.Redo.component.close"
      })
      await settle()
      appState.document.undoLastAction()
      await settle()
      const restored = content.getTile(tileId)!
      expect(restored).not.toBe(tile)
      events.clear()
      appState.document.undoLastAction()
      await settle()
      expect((restored.content as ISliderModel).animationRate).toBe(20)
      expect(events.notices()).toEqual([expect.objectContaining({
        operation: "change slider value", setting: "animationRate", settingValue: 20,
        state: expect.objectContaining({ animationRate: 20 })
      })])
    })
  })

  it("send an event the model doesn't record, with its log entry", async () => {
    const { content, tile, slider } = await setupSliderAndData()
    const events = spySliderEvents(content)
    sendSliderEvent(slider, {
      log: { message: "sliderBeginAnimation: v1" },
      notify: () => startSliderAnimationNotification(tile, getSliderState(slider))
    })
    expect(events.logs().map(({ message }) => message)).toEqual(["sliderBeginAnimation: v1"])
    expect(events.notices()).toEqual([expect.objectContaining({ operation: "start slider animation" })])
    expect(appState.document.canUndo).toBe(false)
  })
})
