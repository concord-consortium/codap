import { action, makeObservable, observable } from "mobx"
import { PartnerConfigId } from "./partner-environment"
import { PartnerSettingValue, PartnerSettingValues, validatePartnerSettings } from "./partner-setting-values"
import { PartnerSettingName } from "./partner-settings-registry"

export class PartnerSettings {
  @observable.ref
  private values: PartnerSettingValues = {}

  constructor() {
    makeObservable(this)
  }

  // the id of the partner config applied at startup, if any
  @observable.ref
  private _configId: PartnerConfigId | undefined = undefined

  get configId() {
    return this._configId
  }

  // Replaces every setting with the valid values in `settings`, with no config id; tests use it to set and clear.
  @action
  setSettings(settings: unknown) {
    this.values = validatePartnerSettings(settings)
    this._configId = undefined
  }

  // Applies an accepted partner config: its settings, validated, and its id, for logging and asset urls.
  @action
  applyConfig(id: PartnerConfigId, settings: unknown) {
    this.setSettings(settings)
    this._configId = id
  }

  get<N extends PartnerSettingName>(name: N): PartnerSettingValue<N> | undefined {
    return this.values[name]
  }
}

export const partnerSettings = new PartnerSettings()

/*
 * The way code reads a partner setting; `undefined` means the partner config
 * doesn't set it. Never read one at module scope. See docs/partner-settings.md.
 */
export function getPartnerSetting<N extends PartnerSettingName>(name: N): PartnerSettingValue<N> | undefined {
  return partnerSettings.get(name)
}
