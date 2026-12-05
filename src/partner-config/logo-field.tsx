import React, { useRef, useState } from "react"
import { partnerLogoUrl } from "../models/partner-settings/partner-environment"
import { isObject, isValidPartnerImageFile } from "../models/partner-settings/partner-setting-values"
import { kPartnerSettings } from "../models/partner-settings/partner-settings-registry"
import { errorText, getLogoExtension, kLogoAccept, kLogoTypeMessage } from "./partner-config-service"
import type { IFieldProps } from "./setting-field"

export function LogoField(
  { name, value, onChange, describedBy, invalid, testId, environment, configId, onUpload, uploadsDisabled }: IFieldProps
) {
  const [message, setMessage] = useState("")
  const fileInput = useRef<HTMLInputElement>(null)
  const uploadButton = useRef<HTMLButtonElement>(null)
  // only the latest file chosen reports how its upload went
  const latestChoice = useRef(0)
  const logo = isObject(value) ? value : undefined
  const file = typeof logo?.file === "string" ? logo.file : ""
  const alt = typeof logo?.alt === "string" ? logo.alt : ""
  const url = file ? partnerLogoUrl(environment, configId, file) : undefined
  const labelId = `partner-config-${name}-label`
  const altId = `partner-config-${name}-alt`

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const chosen = e.target.files?.[0]
    e.target.value = ""
    if (!chosen) return
    const choice = ++latestChoice.current
    if (!getLogoExtension(chosen.name)) {
      setMessage(kLogoTypeMessage)
      return
    }
    setMessage("Uploading…")
    try {
      await onUpload(name, chosen)
      if (choice === latestChoice.current) setMessage("")
    }
    catch (error) {
      if (choice === latestChoice.current) setMessage(`The upload failed: ${errorText(error)}.`)
    }
  }

  return (
    <div className="logo-field" role="group" aria-labelledby={labelId} aria-describedby={describedBy}>
      <p id={labelId} className="field-label">{kPartnerSettings[name].description}</p>
      {url && <img className="logo-preview" src={url} alt={alt} data-testid={`${testId}-preview`} />}
      <input ref={fileInput} type="file" accept={kLogoAccept} hidden
        data-testid={`${testId}-file`} onChange={handleFile} />
      <div className="logo-buttons">
        <button ref={uploadButton} type="button" disabled={uploadsDisabled} data-testid={`${testId}-upload`}
          onClick={() => fileInput.current?.click()}>
          {file ? "Replace logo…" : "Upload logo…"}
        </button>
        {file && <button type="button" data-testid={`${testId}-remove`}
          onClick={() => { onChange(undefined); uploadButton.current?.focus() }}>
          Remove logo
                 </button>}
      </div>
      {file && <>
        <label htmlFor={altId}>Alt text (required)</label>
        <input id={altId} type="text" value={alt} aria-describedby={describedBy}
          aria-invalid={invalid && isValidPartnerImageFile(file)} data-testid={`${testId}-alt`}
          onChange={e => onChange({ file, alt: e.target.value })} />
               </>}
      <p className="field-note" role="status">{message}</p>
    </div>
  )
}
