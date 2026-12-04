import type { IPartnerSettingInfo } from "../models/partner-settings/partner-settings-registry"

/*
 * The partner settings registry with extra settings added, for a `jest.mock` or `jest.doMock` factory:
 * `jest.mock(registryPath, () => require("../test/mock-partner-settings-registry").mockRegistryWith({ ... }))`.
 * Tests use it to show that a new setting of an existing type needs no page code.
 */
export function mockRegistryWith(extra: Record<string, IPartnerSettingInfo>) {
  const actual = jest.requireActual("../models/partner-settings/partner-settings-registry")
  const kPartnerSettings = { ...actual.kPartnerSettings, ...extra }
  return {
    ...actual,
    kPartnerSettings,
    kPartnerSettingNames: Object.keys(kPartnerSettings),
    isPartnerSettingName: (name: string) => Object.prototype.hasOwnProperty.call(kPartnerSettings, name)
  }
}
