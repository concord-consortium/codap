// PROTOTYPE (intro dialog): File > "Explore examples…" reopens the intro dialog (Mike, 12/23).
// The File menu is built outside React (lib/cfm/use-cloud-file-manager.ts), so it asks App to reopen the dialog
// through this observable; App (an observer) watches openCount.
import { action, makeObservable, observable } from "mobx"

class IntroDialogMenuState {
  openCount = 0

  constructor() {
    makeObservable(this, { openCount: observable, requestOpen: action })
  }

  requestOpen() {
    this.openCount++
  }
}

export const introDialogMenuState = new IntroDialogMenuState()

// PROTOTYPE SWITCH, "Partner logo, examples, and about" (Mike, 12/25; renamed 12/26): set from the prototype panel
// (intro-prototype-panel.tsx) and read by both the intro dialog and the About dialog, which shows the partner logo's
// stand-in and terms link too. Plain module state, so a reload puts it back to off.
class IntroPartnerState {
  on = false

  constructor() {
    makeObservable(this, { on: observable, setOn: action })
  }

  setOn(on: boolean) {
    this.on = on
  }
}

export const introPartnerState = new IntroPartnerState()
