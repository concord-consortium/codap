import React, { useEffect, useState } from "react"
import { getNameFlags } from "./partner-config-form"
import { errorText, PartnerConfigResource } from "./partner-config-service"

interface IProps {
  configs: PartnerConfigResource[]
  selectedId?: string
  onSelect: (resource: PartnerConfigResource) => void
  onStartCreate: () => void
}

export function ConfigPicker({ configs, selectedId, onSelect, onStartCreate }: IProps) {
  return (
    <div className="config-picker">
      <label htmlFor="partner-config-picker">Config</label>
      <select id="partner-config-picker" value={selectedId ?? ""} data-testid="partner-config-picker"
        onChange={e => {
          const picked = configs.find(c => c.id === e.target.value)
          if (picked) onSelect(picked)
        }}>
        <option value="" disabled>{configs.length ? "Pick a config…" : "No configs yet"}</option>
        {configs.map(config => <option key={config.id} value={config.id}>{config.name}</option>)}
      </select>
      <button type="button" data-testid="partner-config-new" onClick={onStartCreate}>New config</button>
    </div>
  )
}

export const kCreateRetryAdvice = "Reload the page before trying again, in case it was created."

interface ICreateProps {
  onCreate: (name: string, description: string) => Promise<void>
  onCancel: () => void
  // whether there is typed text that leaving the form would lose, which there isn't while a create of it runs;
  // Cancel discards it without asking
  onDirtyChange?: (dirty: boolean) => void
}

export function CreateConfigForm({ onCreate, onCancel, onDirtyChange }: ICreateProps) {
  const [name, setName] = useState("")
  const [description, setDescription] = useState("")
  const [tried, setTried] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [created, setCreated] = useState(false)
  const dirty = !busy && !created && (name !== "" || description !== "")
  useEffect(() => onDirtyChange?.(dirty), [dirty, onDirtyChange])
  useEffect(() => () => onDirtyChange?.(false), [onDirtyChange])
  useEffect(() => {
    if (!dirty) return
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault() }
    window.addEventListener("beforeunload", warn)
    return () => window.removeEventListener("beforeunload", warn)
  }, [dirty])

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setTried(true)
    if (required.name || required.description) return
    setBusy(true); setError("")
    try {
      await onCreate(name.trim(), description.trim())
      setCreated(true)
    }
    catch (err) {
      setError(`Creating the config failed: ${errorText(err)}. ${kCreateRetryAdvice}`)
    }
    finally {
      setBusy(false)
    }
  }

  const required = getNameFlags({ name, description, values: {}, unknown: {} })
  const flags = tried ? required : { name: undefined, description: undefined }

  return (
    <section className="config-editor" data-testid="partner-config-new-panel">
      <h2>New config</h2>
      <form className="create-form" noValidate onSubmit={submit}>
        <label htmlFor="partner-config-new-name">Name</label>
        <input id="partner-config-new-name" value={name} data-testid="partner-config-new-name" autoFocus
          aria-describedby={flags.name ? "partner-config-new-name-flag" : undefined} aria-invalid={!!flags.name}
          onChange={e => setName(e.target.value)} />
        {flags.name && <p id="partner-config-new-name-flag" className="field-flag">{flags.name}</p>}
        <label htmlFor="partner-config-new-description">Description</label>
        <input id="partner-config-new-description" value={description}
          aria-describedby={flags.description ? "partner-config-new-description-flag" : undefined}
          aria-invalid={!!flags.description} data-testid="partner-config-new-description"
          onChange={e => setDescription(e.target.value)} />
        {flags.description &&
          <p id="partner-config-new-description-flag" className="field-flag">{flags.description}</p>}
        <div className="actions">
          <button type="submit" disabled={busy} data-testid="partner-config-create">Create</button>
          <button type="button" data-testid="partner-config-create-cancel" onClick={onCancel}>Cancel</button>
        </div>
        {error && <p className="action-error" role="alert">{error}</p>}
      </form>
    </section>
  )
}
