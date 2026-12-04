import { ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react"
import { PartnerEnvironment } from "../models/partner-settings/partner-environment"
import { isObject } from "../models/partner-settings/partner-setting-values"
import {
  kPartnerSettingGroups, kPartnerSettingNames, kPartnerSettings, PartnerSettingGroup, PartnerSettingName
} from "../models/partner-settings/partner-settings-registry"
import { LinkActions } from "./link-actions"
import {
  canSave, draftFromConfig, getConfigRules, getImageFiles, getNameFlags, IConfigDraft, settingsFromDraft,
  stableStringify
} from "./partner-config-form"
import {
  ConfigFilesDeletedError, errorText, LoadedConfig, PartnerConfigResource, PartnerConfigService
} from "./partner-config-service"
import { SettingField } from "./setting-field"

type PageLocation = Pick<Location, "href" | "hostname" | "pathname">

// a save writes the name and description trimmed
const isRenamed = (draft: IConfigDraft, saved: IConfigDraft) =>
  draft.name.trim() !== saved.name.trim() || draft.description.trim() !== saved.description.trim()

interface IProps {
  service: PartnerConfigService
  environment: PartnerEnvironment
  location: PageLocation
  resource: PartnerConfigResource
  onDirtyChange: (dirty: boolean) => void
  onRenamed: (resource: PartnerConfigResource) => void
  onDuplicated: (copy: PartnerConfigResource, logoFailed: boolean) => void
  onDeleted: (resource: PartnerConfigResource) => void
  registerDiscard: (discard: () => Promise<void>) => void
  // a save, upload or delete of this config still running from an earlier visit, to finish before the config loads
  pendingWork?: Promise<unknown>
  onWork: (work: Promise<unknown>) => void
}

export function ConfigEditor(props: IProps) {
  const { service, environment, location, resource, onDirtyChange, onRenamed, onDuplicated, onDeleted,
    registerDiscard, onWork } = props
  const [loaded, setLoaded] = useState<LoadedConfig>()
  const [saved, setSaved] = useState<IConfigDraft>()
  const [draft, setDraft] = useState<IConfigDraft>()
  // uploads the saved config doesn't name yet, by the image setting each was chosen for; a ref, since uploads
  // and saves finish after renders that didn't see each other
  const pendingUploads = useRef<Partial<Record<PartnerSettingName, string>>>({})
  // while a save runs: the image files it writes, and uploads replaced or discarded meanwhile that it may be writing
  const saving = useRef<{ files: Set<string>, replaced: string[] }>()
  const [status, setStatus] = useState("")
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  // no upload starts while Delete runs, since one that landed after Delete listed the folder would stay public
  const [deleting, setDeleting] = useState(false)
  const [revealCount, setRevealCount] = useState(0)
  // uploads on their way; Delete is disabled until they finish, since it lists the folder's files before
  // deleting the record
  const [uploading, setUploading] = useState(0)
  // the latest choice of file for each image setting, so only that choice's upload is used
  const latestUploads = useRef<Partial<Record<PartnerSettingName, number>>>({})

  // the app keys the editor by config id, so this loads once, taking the name and description from the
  // resource as it is once the load finishes, after any rename still running from an earlier visit
  const latestResource = useRef(resource)
  latestResource.current = resource
  const pendingAtOpen = useRef(props.pendingWork)
  useEffect(() => {
    let current = true
    const { id } = latestResource.current
    Promise.resolve(pendingAtOpen.current).then(() => service.load(id)).then(result => {
      if (!current) return
      const { name, description } = latestResource.current
      setLoaded(result)
      const initial = draftFromConfig(name, description, result.status === "ok" ? result.settings : {})
      setDraft(initial)
      setSaved(initial)
    }).catch(e => { if (current) setError(`${errorText(e)}.`) })
    return () => { current = false }
  }, [service])

  // dirty when saving would write something new, so a change undone by hand isn't one; a config with no
  // config.json yet always is, so Save can write it
  const dirty = useMemo(() => !!draft && !!saved && (loaded?.status === "missing" || isRenamed(draft, saved) ||
    stableStringify(settingsFromDraft(draft)) !== stableStringify(settingsFromDraft(saved))), [draft, saved, loaded])
  useEffect(() => onDirtyChange(dirty), [dirty, onDirtyChange])
  useEffect(() => {
    if (!dirty) return
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault() }
    window.addEventListener("beforeunload", warn)
    return () => window.removeEventListener("beforeunload", warn)
  }, [dirty])

  // set once the author leaves, from the discard on: an upload that finishes after that is deleted, not kept
  const closed = useRef(false)
  const discard = useCallback(async () => {
    closed.current = true
    for (const file of Object.values(pendingUploads.current)) {
      if (!file) continue
      if (saving.current?.files.has(file)) saving.current.replaced.push(file)
      else await service.deleteFile(resource, file).catch(() => undefined)
    }
  }, [resource, service])
  useEffect(() => registerDiscard(discard), [discard, registerDiscard])
  // once the editor closes it has nothing left to confirm or discard, and an upload still on its way is deleted
  useEffect(() => () => {
    closed.current = true
    onDirtyChange(false)
    registerDiscard(() => Promise.resolve())
  }, [onDirtyChange, registerDiscard])

  // the toolbar gets a bottom border once it is stuck under the header, which is when this marker scrolls past
  // the toolbar's sticky top; that top follows the header's height, so it is read on every check
  const stickMarker = useRef<HTMLDivElement>(null)
  const toolbarRef = useRef<HTMLDivElement>(null)
  const [stuck, setStuck] = useState(false)
  const ready = !!loaded && !!draft
  useEffect(() => {
    const marker = stickMarker.current
    const toolbar = toolbarRef.current
    if (!marker || !toolbar) return
    const check = () => setStuck(marker.getBoundingClientRect().top < parseFloat(getComputedStyle(toolbar).top))
    check()
    window.addEventListener("scroll", check, { passive: true })
    window.addEventListener("resize", check)
    return () => {
      window.removeEventListener("scroll", check)
      window.removeEventListener("resize", check)
    }
  }, [ready])

  if (error && !draft) return <section className="config-editor"><p role="alert">{error}</p></section>
  if (!loaded || !draft || !saved) return <section className="config-editor"><p role="status">Loading…</p></section>

  // a new ticket for an image setting, so an upload started under an older one is deleted when it lands
  const nextUploadTicket = (name: PartnerSettingName) => {
    const ticket = (latestUploads.current[name] ?? 0) + 1
    latestUploads.current = { ...latestUploads.current, [name]: ticket }
    return ticket
  }
  const setValue = (name: PartnerSettingName, value: unknown) => {
    if (value === undefined && kPartnerSettings[name].type === "image") nextUploadTicket(name)
    setDraft(d => d && { ...d, values: { ...d.values, [name]: value } })
  }
  const nameFlags = getNameFlags(draft)
  const rules = getConfigRules(draft.values)
  const unknownNames = Object.keys(draft.unknown)
  const savedSettings = settingsFromDraft(saved)

  const upload = (name: PartnerSettingName, file: File) => {
    const work = uploadLogo(name, file)
    onWork(work)
    return work
  }

  const uploadLogo = async (name: PartnerSettingName, file: File) => {
    const ticket = nextUploadTicket(name)
    setUploading(n => n + 1)
    let stored: string
    try {
      stored = await service.uploadLogo(resource, file)
    }
    finally {
      setUploading(n => n - 1)
    }
    // an upload the author has since closed the config on, removed, or chosen another file over, is never used
    if (closed.current || latestUploads.current[name] !== ticket) {
      await service.deleteFile(resource, stored).catch(() => undefined)
      return
    }
    const replaced = pendingUploads.current[name]
    pendingUploads.current = { ...pendingUploads.current, [name]: stored }
    setDraft(d => {
      if (!d) return d
      const image = d.values[name]
      const alt = isObject(image) && typeof image.alt === "string" ? image.alt : ""
      return { ...d, values: { ...d.values, [name]: { file: stored, alt } } }
    })
    if (replaced && saving.current?.files.has(replaced)) saving.current.replaced.push(replaced)
    else if (replaced) await service.deleteFile(resource, replaced).catch(() => undefined)
  }

  const save = () => {
    const work = writeConfig()
    onWork(work)
    return work
  }

  const writeConfig = async () => {
    setBusy(true); setStatus("Saving…"); setError("")
    const handled = pendingUploads.current
    saving.current = { files: getImageFiles(draft.values), replaced: [] }
    try {
      if (isRenamed(draft, saved)) {
        const renamed = { name: draft.name.trim(), description: draft.description.trim() }
        await service.rename(resource, renamed.name, renamed.description)
        onRenamed({ ...resource, ...renamed })
        // the rename holds even if writing the settings then fails
        setSaved(s => s && { ...s, ...renamed })
      }
      await service.saveSettings(resource, settingsFromDraft(draft))
      // once the saved config no longer names them: the images it replaced and any uploads it dropped
      const kept = getImageFiles(draft.values)
      for (const file of new Set([...getImageFiles(saved.values), ...Object.values(handled)])) {
        if (file && !kept.has(file)) await service.deleteFile(resource, file).catch(() => undefined)
      }
      // an upload that finished during the save is still pending
      pendingUploads.current = Object.fromEntries(Object.entries(pendingUploads.current)
        .filter(([name, file]) => handled[name as PartnerSettingName] !== file))
      setSaved(draft)
      setLoaded({ status: "ok", settings: settingsFromDraft(draft) })
      setStatus("Saved.")
    }
    catch (e) {
      setStatus(""); setError(`Saving failed: ${errorText(e)}. Your changes are still here.`)
      // nothing names an upload replaced during a failed save
      for (const file of saving.current?.replaced ?? []) {
        await service.deleteFile(resource, file).catch(() => undefined)
      }
    }
    finally {
      saving.current = undefined
      setBusy(false)
    }
  }

  const duplicate = async () => {
    if (dirty && !window.confirm("You have unsaved changes. Duplicate the saved config anyway?")) return
    setBusy(true); setStatus("Duplicating…"); setError("")
    try {
      const { copy, logoFailed } = await service.duplicate(resource)
      onDuplicated(copy, logoFailed)
    }
    catch (e) {
      setStatus("")
      setError(`Duplicating failed: ${errorText(e)}. Reload the page before trying again, in case the copy was made.`)
    }
    finally {
      setBusy(false)
    }
  }

  const remove = () => {
    if (!window.confirm(`Delete "${resource.name}"? Its link will stop applying partner settings.`)) return
    const work = deleteConfig()
    onWork(work)
    return work
  }

  const deleteConfig = async () => {
    setBusy(true); setDeleting(true); setStatus("Deleting…"); setError("")
    try {
      await service.remove(resource)
      onDeleted(resource)
    }
    catch (e) {
      setStatus("")
      if (e instanceof ConfigFilesDeletedError) {
        // the saved settings are gone, so nothing is left to open or link, nor any image file Delete reached
        const gone = new Set(e.files)
        const withoutDeletedImages = (d: IConfigDraft) => ({ ...d, values: Object.fromEntries(Object.entries(d.values)
          .filter(([, value]) => !(isObject(value) && typeof value.file === "string" && gone.has(value.file)))) })
        pendingUploads.current = Object.fromEntries(Object.entries(pendingUploads.current)
          .filter(([, file]) => file && !gone.has(file)))
        setLoaded({ status: "missing" })
        setDraft(d => d && withoutDeletedImages(d))
        setSaved(s => s && withoutDeletedImages(s))
        setError(`Deleting failed partway: ${errorText(e)}. Its saved settings are already deleted, ` +
          "so its link no longer applies them; try Delete again.")
      }
      else {
        setError(`Deleting failed: ${errorText(e)}. The config is still here; try again.`)
      }
      setBusy(false); setDeleting(false)
    }
  }

  const renderToolbar = (linkActions: ReactNode) => (
    <div ref={toolbarRef} className={`editor-toolbar${stuck ? " stuck" : ""}`} data-testid="partner-config-toolbar">
      <p className="config-id">Config id <code data-testid="partner-config-id">{resource.id}</code></p>
      <button type="button" disabled={busy || uploading > 0} onClick={remove} className="danger"
        data-testid="partner-config-delete">
        Delete
      </button>
      <span className="toolbar-gap" aria-hidden="true" />
      <button type="button" disabled={busy} onClick={duplicate} data-testid="partner-config-duplicate">
        Duplicate
      </button>
      {linkActions}
      <div className="toolbar-notes">
        <p className="status" role="status">{status}</p>
        {error && <p className="field-flag" role="alert">{error}</p>}
      </div>
    </div>
  )

  if (loaded.status === "unreadable") {
    return (
      <section className="config-editor" aria-label={`Editing ${resource.name}`}>
        {renderToolbar(<LinkActions location={location} id={resource.id} dirty={false} />)}
        <h2>{resource.name}</h2>
        <p>{resource.description}</p>
        <p role="alert">
          {"This config's file isn't one this page can edit (it isn't JSON, or isn't a config version this " +
            "CODAP accepts). You can still open, duplicate or delete it."}
        </p>
      </section>
    )
  }

  const saveControls = (
    <>
      <span className="toolbar-gap" aria-hidden="true" />
      {dirty && <span className="unsaved-tag" data-testid="partner-config-unsaved">Unsaved changes</span>}
      <button type="submit" disabled={busy || !dirty} data-testid="partner-config-save">Save</button>
    </>
  )

  return (
    <section className="config-editor" aria-label={`Editing ${resource.name}`}>
      <form noValidate onSubmit={e => {
        e.preventDefault()
        if (!dirty) return
        if (canSave(draft)) { save() }
        else { setRevealCount(n => n + 1); setStatus(""); setError("Fix the flagged fields to save.") }
      }}>
        <div ref={stickMarker} className="stick-marker" aria-hidden="true" data-testid="partner-config-stick-marker" />
        {renderToolbar(<LinkActions location={location} id={resource.id} settings={savedSettings} dirty={dirty}
          after={saveControls} />)}
        <div className="editor-header">
          <label htmlFor="partner-config-name">Name</label>
          <input id="partner-config-name" value={draft.name} data-testid="partner-config-name"
            aria-describedby={nameFlags.name ? "partner-config-name-flag" : undefined}
            onChange={e => setDraft({ ...draft, name: e.target.value })} />
          {nameFlags.name && <p id="partner-config-name-flag" className="field-flag" role="alert">{nameFlags.name}</p>}
          <label htmlFor="partner-config-description">Description</label>
          <input id="partner-config-description" value={draft.description} data-testid="partner-config-description"
            aria-describedby={nameFlags.description ? "partner-config-description-flag" : undefined}
            onChange={e => setDraft({ ...draft, description: e.target.value })} />
          {nameFlags.description &&
            <p id="partner-config-description-flag" className="field-flag" role="alert">{nameFlags.description}</p>}
          {loaded.status === "missing" &&
            <p className="field-note">This config has no saved settings yet; saving writes them.</p>}
        </div>

        {(Object.keys(kPartnerSettingGroups) as PartnerSettingGroup[]).map(group => {
          // a document list editor is tall, so it comes after the section's simpler fields
          const isList = (name: PartnerSettingName) => Number(kPartnerSettings[name].type === "documents")
          const names = kPartnerSettingNames.filter(name => kPartnerSettings[name].group === group)
            .sort((a, b) => isList(a) - isList(b))
          if (!names.length) return null
          const storageErrors = group === "storage" ? rules.errors : []
          const storageErrorIds = storageErrors.map((_, i) => `partner-config-storage-error-${i}`)
          const documentWarnings = group === "documents" ? rules.warnings : []
          return (
            <section key={group} className="settings-group" aria-labelledby={`partner-config-group-${group}`}
              data-testid={`partner-config-group-${group}`}>
              <h3 id={`partner-config-group-${group}`}>{kPartnerSettingGroups[group]}</h3>
              {names.map(name =>
                <SettingField key={name} name={name} value={draft.values[name]} onChange={v => setValue(name, v)}
                  environment={environment} configId={resource.id} onUpload={upload} uploadsDisabled={deleting}
                  revealCount={revealCount} ruleIds={storageErrorIds} />)}
              {storageErrors.map((e, i) =>
                <p key={e} id={storageErrorIds[i]} className="field-flag" role="alert">{e}</p>)}
              {documentWarnings.map(w => <p key={w} className="field-warning">{w}</p>)}
            </section>
          )
        })}

        {unknownNames.length > 0 &&
          <p className="field-note">
            {unknownNames.length === 1
              ? "This config has 1 setting this CODAP version doesn't use; it's kept as is."
              : `This config has ${unknownNames.length} settings this CODAP version doesn't use; they're kept as is.`}
          </p>}

      </form>
    </section>
  )
}
