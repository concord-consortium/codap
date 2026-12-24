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
