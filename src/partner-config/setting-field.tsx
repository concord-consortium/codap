import { ReactElement } from "react"
import { PartnerEnvironment, PartnerConfigId } from "../models/partner-settings/partner-environment"
import { isObject } from "../models/partner-settings/partner-setting-values"
import {
  kPartnerSettings, PartnerSettingName, PartnerSettingType
} from "../models/partner-settings/partner-settings-registry"
import { DocumentsField } from "./documents-field"
import { getSettingFlag, kDemoStorageNote } from "./partner-config-form"
import { LogoField } from "./logo-field"
import { kDocumentLinkNote } from "./share-links"

export interface IFieldProps {
  name: PartnerSettingName
  value: unknown
  onChange: (value: unknown) => void
  describedBy?: string
  // the id of the setting's note, for a field whose inputs it describes too
  noteId?: string
  // whether the field's value is flagged
  invalid?: boolean
  // prefix of every test id in the field, unique to each setting
  testId: string
  environment: PartnerEnvironment
  configId: PartnerConfigId
  onUpload: (name: PartnerSettingName, file: File) => Promise<void>
  uploadsDisabled?: boolean
  // how many save attempts have shown every message; items the author adds after the last one wait again
  revealCount?: number
}

const testIdName = (name: PartnerSettingName) => name.replace(/[A-Z]/g, letter => `-${letter.toLowerCase()}`)
const fieldId = (name: PartnerSettingName) => `partner-config-setting-${name}`

function BooleanField({ name, value, onChange, describedBy, testId }: IFieldProps) {
  const id = fieldId(name)
  return (
    <label className="field-checkbox" htmlFor={id}>
      <input id={id} type="checkbox" checked={value === true} aria-describedby={describedBy}
        data-testid={testId} onChange={e => onChange(e.target.checked)} />
      {kPartnerSettings[name].description}
    </label>
  )
}

function TextField({ name, value, onChange, describedBy, invalid, testId }: IFieldProps) {
  const id = fieldId(name)
  return (
    <>
      <label htmlFor={id}>{kPartnerSettings[name].description}</label>
      <input id={id} type="text" inputMode={kPartnerSettings[name].type === "url" ? "url" : undefined}
        value={typeof value === "string" ? value : ""} aria-describedby={describedBy} aria-invalid={invalid}
        data-testid={testId} onChange={e => onChange(e.target.value)} />
    </>
  )
}

const kSettingNotes: Partial<Record<PartnerSettingName, string>> = {
  partnerDocuments: kDocumentLinkNote,
  partnerStorageDemoLabel: kDemoStorageNote
}

const kFieldComponents: Record<PartnerSettingType, (props: IFieldProps) => ReactElement> = {
  boolean: BooleanField,
  string: TextField,
  url: TextField,
  image: LogoField,
  documents: DocumentsField
}

// whether a value from a loaded config is of the JSON type its field edits; one that isn't can only be cleared
function hasFieldShape(type: PartnerSettingType, value: unknown) {
  if (type === "documents") return Array.isArray(value)
  if (type === "image") return isObject(value) && typeof value.file === "string" && value.file !== ""
  return typeof value === (type === "boolean" ? "boolean" : "string")
}

interface ISettingFieldProps extends Omit<IFieldProps, "describedBy" | "noteId" | "invalid" | "testId"> {
  // ids of config-wide rule messages that involve this setting
  ruleIds?: string[]
}

export function SettingField({ ruleIds = [], ...props }: ISettingFieldProps) {
  const { name, value, onChange } = props
  const { type } = kPartnerSettings[name]
  const flag = getSettingFlag(name, value)
  const note = kSettingNotes[name]
  const flagId = `partner-config-flag-${name}`
  const noteId = `partner-config-note-${name}`
  const describedBy = [flag && flagId, note && noteId, ...ruleIds].filter(Boolean).join(" ") || undefined
  const wrongShape = !!flag && !hasFieldShape(type, value)
  const Field = kFieldComponents[type]
  const testId = `partner-config-setting-${testIdName(name)}`
  return (
    <div className={`setting-field setting-${type}`} data-testid={`partner-config-field-${testIdName(name)}`}>
      {wrongShape
        ? <div className="field-label">{kPartnerSettings[name].description}
            <button type="button" data-testid={`partner-config-clear-${testIdName(name)}`}
              aria-label={`Clear ${kPartnerSettings[name].description}`} aria-describedby={describedBy}
              onClick={() => onChange(undefined)}>
              Clear
            </button>
          </div>
        : <Field {...props} describedBy={describedBy} noteId={note ? noteId : undefined} invalid={!!flag}
            testId={testId} />}
      {note && <p id={noteId} className="field-note">{note}</p>}
      {flag && <p id={flagId} className="field-flag">{flag}</p>}
    </div>
  )
}
