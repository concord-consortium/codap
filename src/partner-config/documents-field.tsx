import React, { useState } from "react"
import { isObject } from "../models/partner-settings/partner-setting-values"
import { kPartnerSettings } from "../models/partner-settings/partner-settings-registry"
import { getDocumentFlagInput, getDocumentFlags } from "./partner-config-form"
import type { IFieldProps } from "./setting-field"
import { documentLinkFromInput, readShareLink } from "./share-links"

type Item = Record<string, unknown>
type Update = (path: number[], fn: (list: unknown[], index: number) => unknown[]) => void

// items the author has just added and not yet left, each with the reveal count when it was added; their
// messages wait until focus leaves the row, or until a later save attempt shows every message
const freshItems = new WeakMap<object, number>()
// each item's row key, so a row stays with its item as items move
const itemKeys = new WeakMap<object, number>()
let lastItemKey = 0
const itemKey = (item: object) => {
  if (!itemKeys.has(item)) itemKeys.set(item, ++lastItemKey)
  return itemKeys.get(item) as number
}
// an edit makes a new object for an item, which keeps the item's row and freshness
const keepItem = <T extends object>(from: object, to: T) => {
  const added = freshItems.get(from)
  if (added !== undefined) freshItems.set(to, added)
  itemKeys.set(to, itemKey(from))
  return to
}
const fresh = <T extends object>(item: T, revealCount: number) => { freshItems.set(item, revealCount); return item }

function updateAt(items: unknown[], path: number[], fn: (list: unknown[], index: number) => unknown[]): unknown[] {
  const [head, ...rest] = path
  if (!rest.length) return fn(items, head)
  return items.map((item, i) => {
    if (i !== head || !isObject(item) || item.type !== "folder") return item
    // a folder written without a list of children gets one, so adding to it can fix it
    const children = Array.isArray(item.children) ? item.children : []
    return keepItem(item, { ...item, children: updateAt(children, rest, fn) })
  })
}
// whether a list holds a document, whose link input the setting's note describes
function hasDocument(items: unknown[]): boolean {
  return items.some(item => isObject(item) &&
    (item.type === "folder" ? Array.isArray(item.children) && hasDocument(item.children) : true))
}

const newDocument = (revealCount: number) => fresh({ name: "", url: "" }, revealCount)
const newFolder = (revealCount: number) => fresh({ name: "", type: "folder", children: [] }, revealCount)

interface IItemProps {
  // start the DOM ids of the item's messages and its test ids, so each documents setting has its own
  idPrefix: string
  testIdPrefix: string
  item: unknown
  path: number[]
  parentLabel: string
  count: number
  flags: Map<string, string>
  update: Update
  revealCount: number
  onSettled: () => void
  // the id of the setting's note, which says what a document link is
  noteId?: string
  onLinkReplaced: (label: string, url: string) => void
}

function ItemEditor(props: IItemProps) {
  const {
    idPrefix, testIdPrefix, item, path, parentLabel, count, flags, update, revealCount, onSettled, noteId,
    onLinkReplaced
  } = props
  const key = path.join(".")
  // test ids are kebab-case, so their path uses dashes
  const testKey = path.join("-")
  const index = path[path.length - 1]
  const isFolder = isObject(item) && item.type === "folder"
  const text = (field: string) => isObject(item) && typeof item[field] === "string" ? item[field] : ""
  const label = `${isFolder ? "folder" : "document"} ${index + 1}${parentLabel}`
  const folderName = text("name") || label
  const children = isFolder && Array.isArray((item as Item).children) ? (item as Item).children as unknown[] : []
  const added = isObject(item) ? freshItems.get(item) : undefined
  const held = added !== undefined && added >= revealCount
  const flag = held ? undefined : flags.get(key)
  const descriptionFlag = held ? undefined : flags.get(`${key}.description`)
  const flagInput = flag ? getDocumentFlagInput(item) : undefined
  const set = (changes: Item) => update(path, (list, i) => list.map((x, j) => {
    if (j !== i) return x
    const changed = { ...(x as Item), ...changes }
    return isObject(x) ? keepItem(x, changed) : changed
  }))
  const flagId = `${idPrefix}-${key}-flag`
  const descriptionFlagId = `${idPrefix}-${key}-description-flag`
  const handleRowBlur = (e: React.FocusEvent<HTMLDivElement>) => {
    if (e.currentTarget.contains(e.relatedTarget) || !isObject(item) || !freshItems.has(item)) return
    freshItems.delete(item)
    onSettled()
  }
  const move = (by: number, button: HTMLButtonElement) => {
    update(path, (list, i) => {
      const copy = [...list]
      const [moved] = copy.splice(i, 1)
      copy.splice(i + by, 0, moved)
      return copy
    })
    // the pressed button moves with its row, but moving a node can drop its focus; once the item reaches the end
    // of its list, focus goes to the other arrow
    setTimeout(() => {
      const target = button.disabled ? button.parentElement?.querySelector<HTMLButtonElement>("button:not(:disabled)")
        : button
      target?.focus()
    })
  }
  const remove = (button: HTMLButtonElement) => {
    if (isFolder && children.length > 0 && !window.confirm(`Remove ${folderName} and everything in it?`)) return
    // focus goes to the Remove button of the row now at this position, else the previous row's, else an add button
    const row = button.closest("li")
    const rowList = row?.parentElement
    const owner = rowList?.parentElement
    update(path, (list, i) => list.filter((_, j) => j !== i))
    setTimeout(() => {
      const rows = rowList?.isConnected ? Array.from(rowList.children) : []
      const target = rows[index] ?? rows[index - 1]
      const next = target?.querySelector<HTMLButtonElement>(":scope > .doc-row button[data-testid$='-remove']") ??
        owner?.querySelector<HTMLButtonElement>(":scope > .doc-row .doc-folder-add button, :scope > .doc-add button")
      next?.focus()
    })
  }
  const addChild = (child: unknown) => update([...path, children.length], list => [...list, child])

  return (
    <li className={isFolder ? "doc-folder" : "doc-document"} data-testid={`${testIdPrefix}-${testKey}`}>
      {isObject(item)
        ? <div className="doc-row" style={{ ["--depth" as string]: path.length - 1 }} onBlur={handleRowBlur}>
            <span className="doc-kind" aria-hidden="true">{isFolder ? "📁" : "📄"}</span>
            <input type="text" className="doc-name" placeholder="Name" aria-label={`Name of ${label}`}
              aria-describedby={flag ? flagId : undefined} aria-invalid={flagInput === "name"} value={text("name")}
              data-testid={`${testIdPrefix}-${testKey}-name`}
              onChange={e => set({ name: e.target.value })} />
            {isFolder
              ? <span className="doc-folder-add">
                  <button type="button" className="small" aria-label={`Add a document to ${folderName}`}
                    data-testid={`${testIdPrefix}-${testKey}-add-document`}
                    onClick={() => addChild(newDocument(revealCount))}>
                    + document
                  </button>
                  <button type="button" className="small" aria-label={`Add a folder to ${folderName}`}
                    data-testid={`${testIdPrefix}-${testKey}-add-folder`}
                    onClick={() => addChild(newFolder(revealCount))}>
                    + folder
                  </button>
                </span>
              : <>
                  <input type="text" inputMode="url" placeholder="https://…" aria-label={`Link of ${label}`}
                    aria-describedby={[flag && flagId, noteId].filter(Boolean).join(" ") || undefined}
                    aria-invalid={flagInput === "url"} value={text("url")}
                    data-testid={`${testIdPrefix}-${testKey}-url`}
                    onChange={e => {
                      const { value } = e.target
                      const url = documentLinkFromInput(value, text("url"), (e.nativeEvent as InputEvent).inputType)
                      set({ url })
                      if (url !== value) onLinkReplaced(label, url)
                    }}
                    onPaste={e => {
                      // a paste that leaves the link as it was fires no change, so a share link pasted over itself
                      // is replaced here
                      const { selectionStart, selectionEnd, value } = e.currentTarget
                      const pasted = value.slice(0, selectionStart ?? value.length) +
                        e.clipboardData.getData("text/plain") + value.slice(selectionEnd ?? value.length)
                      const url = pasted === value ? readShareLink(value)?.url : undefined
                      if (url) {
                        e.preventDefault()
                        set({ url })
                        onLinkReplaced(label, url)
                      }
                    }} />
                  <input type="text" placeholder="Optional" aria-label={`Description of ${label}`}
                    aria-describedby={descriptionFlag ? descriptionFlagId : undefined}
                    aria-invalid={!!descriptionFlag} value={text("description")}
                    data-testid={`${testIdPrefix}-${testKey}-description`}
                    onChange={e => set({ description: e.target.value || undefined })} />
                </>}
            <span className="doc-buttons">
              <button type="button" aria-label={`Move ${label} up`} disabled={index === 0}
                data-testid={`${testIdPrefix}-${testKey}-up`} onClick={e => move(-1, e.currentTarget)}>
                ↑
              </button>
              <button type="button" aria-label={`Move ${label} down`} disabled={index === count - 1}
                data-testid={`${testIdPrefix}-${testKey}-down`} onClick={e => move(1, e.currentTarget)}>
                ↓
              </button>
              <button type="button" aria-label={`Remove ${label}`}
                data-testid={`${testIdPrefix}-${testKey}-remove`} onClick={e => remove(e.currentTarget)}>
                ✕
              </button>
            </span>
          </div>
        : <div className="doc-row">Not a document or folder
            <button type="button" data-testid={`${testIdPrefix}-${testKey}-remove`}
              onClick={e => remove(e.currentTarget)}>
              Remove
            </button>
          </div>}
      {flag && <p id={flagId} className="field-flag">{flag}</p>}
      {descriptionFlag &&
        <p id={descriptionFlagId} className="field-flag">Description: {descriptionFlag}</p>}
      {isFolder && children.length > 0 &&
        <ItemList idPrefix={idPrefix} testIdPrefix={testIdPrefix} items={children} path={path}
          parentLabel={` in ${folderName}`} flags={flags} update={update} revealCount={revealCount}
          onSettled={onSettled} noteId={noteId} onLinkReplaced={onLinkReplaced} />}
    </li>
  )
}

interface IListProps {
  idPrefix: string
  testIdPrefix: string
  items: unknown[]
  path: number[]
  parentLabel: string
  flags: Map<string, string>
  update: Update
  revealCount: number
  onSettled: () => void
  noteId?: string
  onLinkReplaced: (label: string, url: string) => void
}

function ItemList(props: IListProps) {
  const {
    idPrefix, testIdPrefix, items, path, parentLabel, flags, update, revealCount, onSettled, noteId, onLinkReplaced
  } = props
  return (
    <ul className="doc-list">
      {items.map((item, i) =>
        <ItemEditor key={isObject(item) ? itemKey(item) : `index-${i}`} idPrefix={idPrefix} testIdPrefix={testIdPrefix}
          item={item} path={[...path, i]} parentLabel={parentLabel} count={items.length} flags={flags}
          update={update} revealCount={revealCount} onSettled={onSettled} noteId={noteId}
          onLinkReplaced={onLinkReplaced} />)}
    </ul>
  )
}

export function DocumentsField(
  { name, value, onChange, describedBy, noteId, testId, revealCount = 0 }: IFieldProps
) {
  const [, setSettled] = useState(0)
  const [status, setStatus] = useState("")
  // any edit clears the status; a replacement then sets it on the next tick, so a repeated message is announced
  const onLinkReplaced = (label: string, url: string) => {
    setTimeout(() => setStatus(`Replaced the share link of ${label} with its file address: ${url}`))
  }
  const onSettled = () => setSettled(n => n + 1)
  const items = Array.isArray(value) ? value : []
  const flags = getDocumentFlags(items)
  const update: Update = (path, fn) => {
    setStatus("")
    onChange(updateAt(items, path, fn))
  }
  const append = (child: unknown) => update([items.length], list => [...list, child])
  const labelId = `partner-config-${name}-label`
  // the note describes the link inputs once there are any, so it isn't read twice on entering one
  const groupDescribedBy = hasDocument(items)
    ? describedBy?.split(" ").filter(id => id !== noteId).join(" ") || undefined
    : describedBy
  return (
    <div className="documents-field" role="group" aria-labelledby={labelId} aria-describedby={groupDescribedBy}>
      <p id={labelId} className="field-label">{kPartnerSettings[name].description}</p>
      {items.length > 0 && <div className="doc-row doc-header" aria-hidden="true">
        <span className="doc-kind" />
        <span className="doc-name">Name</span>
        <span>Link</span>
        <span>Description</span>
        <span className="doc-buttons" />
                           </div>}
      <ItemList idPrefix={`partner-config-${name}-document`} testIdPrefix={`${testId}-document`} items={items}
        path={[]} parentLabel="" flags={flags} update={update} revealCount={revealCount} onSettled={onSettled}
        noteId={noteId} onLinkReplaced={onLinkReplaced} />
      <div className="doc-add">
        <button type="button" data-testid={`${testId}-add-document`}
          onClick={() => append(newDocument(revealCount))}>
          Add document
        </button>
        <button type="button" data-testid={`${testId}-add-folder`}
          onClick={() => append(newFolder(revealCount))}>
          Add folder
        </button>
      </div>
      <p className="field-note" role="status">{status}</p>
    </div>
  )
}
