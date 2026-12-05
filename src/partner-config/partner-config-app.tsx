import { ReactNode, useCallback, useEffect, useRef, useState } from "react"
import CODAPLogo from "../assets/cfm/codap-logo.nosvgr.svg"
import { isValidPartnerConfigId, PartnerEnvironment } from "../models/partner-settings/partner-environment"
import { ConfigEditor } from "./config-editor"
import { ConfigPicker, CreateConfigForm } from "./config-list"
import {
  FirebaseJwtSource, isPortalAdmin, PortalRefusedError, startSignIn, takeSignInReply
} from "./partner-config-auth"
import { getPageEnvironment, hasTokenServiceUrlParam } from "./partner-config-environment"
import { byName, errorText, PartnerConfigResource, PartnerConfigService } from "./partner-config-service"

type AppState =
  | { kind: "refused" }
  | { kind: "signedOut", error?: string }
  | { kind: "checking" }
  | { kind: "notAdmin" }
  | { kind: "ready", service: PartnerConfigService }

// the picked config, in the page's address so a reload or a bookmark returns to it
const kConfigParam = "config"
// sign-in drops the address's query (the portal matches the return address exactly), so the picked config waits here
const kReturnConfigKey = "partner-config-return-config"

function getConfigParam(search: string) {
  const id = new URLSearchParams(search).get(kConfigParam)
  return isValidPartnerConfigId(id) ? id : undefined
}

function configAddress(location: Pick<Location, "pathname">, id?: string) {
  return id ? `${location.pathname}?${kConfigParam}=${id}` : location.pathname
}


// set on the page's root, for partner-config.scss
export const kHeaderHeightProperty = "--partner-config-header-height"

const kExpiredMessage = "Your sign-in has expired. Please sign in again."
// the picker stays put while the editor or the New config form under it is replaced, so focus goes there
const focusPicker = () => document.getElementById("partner-config-picker")?.focus()
const notYoursMessage = (id: string) => `Config ${id} isn't one of your configs.`

/*
 * Reads the portal's reply to a sign-in, if the address holds one, and checks that the author is an admin.
 * `onExpired` runs when the portal later refuses the access token, while the author is working.
 */
async function startSession(environment: PartnerEnvironment, location: Location, onExpired: () => void
): Promise<AppState> {
  const reply = takeSignInReply(location)
  if (!reply) return { kind: "signedOut" }
  const returnConfig = sessionStorage.getItem(kReturnConfigKey)
  sessionStorage.removeItem(kReturnConfigKey)
  if (isValidPartnerConfigId(returnConfig)) {
    window.history.replaceState(null, "", configAddress(location, returnConfig))
  }
  if ("error" in reply) return { kind: "signedOut", error: reply.error }
  try {
    if (!await isPortalAdmin(environment, reply.accessToken)) return { kind: "notAdmin" }
  }
  catch (e) {
    const error = e instanceof PortalRefusedError
      ? kExpiredMessage : `Checking your portal account failed: ${errorText(e)}.`
    return { kind: "signedOut", error }
  }
  const jwt = new FirebaseJwtSource(environment, reply.accessToken)
  const getJwt = () => jwt.get().catch(error => {
    if (error instanceof PortalRefusedError) onExpired()
    throw error
  })
  return { kind: "ready", service: new PartnerConfigService(environment, getJwt) }
}

interface IProps {
  location?: Location
}

export function PartnerConfigApp({ location = window.location }: IProps) {
  const environment = getPageEnvironment(location)
  const refused = hasTokenServiceUrlParam(location.search)
  const [state, setState] = useState<AppState>(refused ? { kind: "refused" } : { kind: "checking" })
  // undefined until the author's configs have loaded
  const [configs, setConfigs] = useState<PartnerConfigResource[]>()
  const [selected, setSelected] = useState<PartnerConfigResource>()
  const [message, setMessage] = useState("")
  const [creating, setCreating] = useState(false)
  const dirty = useRef(false)
  const discard = useRef<() => Promise<void>>(() => Promise.resolve())
  const configsRef = useRef(configs)
  configsRef.current = configs
  // what is shown now, for requests that finish after the author may have moved on
  const selectedRef = useRef(selected)
  selectedRef.current = selected
  const creatingRef = useRef(creating)
  creatingRef.current = creating
  // counts what the author has opened (a config, or the New config form), so a request that finishes late
  // acts only if the author is still where they started it, not back again after leaving
  const visit = useRef(0)
  // each config's saves, uploads and deletes still running, so an editor opened on it waits for them before loading
  const work = useRef(new Map<string, Promise<unknown>>())
  const trackWork = useCallback((id: string, next: Promise<unknown>) => {
    const all = Promise.allSettled([work.current.get(id), next])
    work.current.set(id, all)
    all.then(() => { if (work.current.get(id) === all) work.current.delete(id) })
  }, [])

  // the editor's toolbar sticks just under the header, whose height changes as it wraps
  const header = useRef<HTMLElement>(null)
  useEffect(() => {
    if (!header.current) return
    const observer = new ResizeObserver(([entry]) => document.documentElement.style
      .setProperty(kHeaderHeightProperty, `${entry.target.getBoundingClientRect().height}px`))
    observer.observe(header.current)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    if (refused) return
    let current = true
    const onExpired = () => {
      if (!current) return
      setMessage("")
      setState({ kind: "signedOut", error: kExpiredMessage })
    }
    startSession(environment, location, onExpired).then(next => { if (current) setState(next) })
    return () => { current = false }
  }, [environment, location, refused])

  const pick = useCallback((resource?: PartnerConfigResource, history: "push" | "replace" | "none" = "push") => {
    visit.current++
    setSelected(resource)
    setCreating(false)
    setMessage("")
    const address = configAddress(location, resource?.id)
    if (history === "push") window.history.pushState(null, "", address)
    if (history === "replace") window.history.replaceState(null, "", address)
  }, [location])

  const confirmLeave = useCallback(async () => {
    const question = creatingRef.current
      ? "Leave the new config without creating it?" : "You have unsaved changes. Leave this config without saving?"
    if (dirty.current && !window.confirm(question)) return false
    await discard.current()
    return true
  }, [])

  // a failed load of the configs list, and how many times the author has asked to try again
  const [listFailed, setListFailed] = useState(false)
  const [listTries, setListTries] = useState(0)
  useEffect(() => {
    if (state.kind !== "ready") return
    state.service.list().then(list => {
      setConfigs(list)
      const id = getConfigParam(location.search)
      if (!id) return
      const found = list.find(c => c.id === id)
      if (found) {
        pick(found, "none")
      }
      else {
        setMessage(notYoursMessage(id))
        window.history.replaceState(null, "", configAddress(location))
      }
    }).catch(e => {
      // a refused access token has already signed the author out
      if (e instanceof PortalRefusedError) return
      setMessage(`Loading your configs failed: ${errorText(e)}.`)
      setListFailed(true)
    })
  }, [state, location, pick, listTries])

  useEffect(() => {
    if (state.kind !== "ready") return
    const onPopState = async () => {
      const id = getConfigParam(location.search)
      // a bare entry closes the New config form; otherwise an entry for what is shown changes nothing
      if (id === selectedRef.current?.id && !(id === undefined && creatingRef.current)) return
      if (!await confirmLeave()) {
        window.history.pushState(null, "", configAddress(location, selectedRef.current?.id))
        return
      }
      const found = configsRef.current?.find(c => c.id === id)
      // the address is set again, since a Back or Forward made while this one waited may have moved it
      pick(found, "replace")
      // an entry for a config since deleted
      if (id && configsRef.current && !found) {
        setMessage(notYoursMessage(id))
        window.history.replaceState(null, "", configAddress(location))
      }
    }
    window.addEventListener("popstate", onPopState)
    return () => window.removeEventListener("popstate", onPopState)
  }, [state, location, pick, confirmLeave])

  const onDirtyChange = useCallback((value: boolean) => { dirty.current = value }, [])
  const registerDiscard = useCallback((fn: () => Promise<void>) => { discard.current = fn }, [])
  const onClosedFailure = useCallback((text: string) => setMessage(text), [])
  // the form has no address of its own, so it adds a history entry only when leaving a picked config; pressed
  // again while the form shows, it changes nothing, so a create on its way still opens the new config
  const startCreating = async () => {
    if (creatingRef.current || !await confirmLeave()) return
    pick(undefined, selectedRef.current ? "push" : "none")
    setCreating(true)
  }

  let body: ReactNode
  let picker: ReactNode
  switch (state.kind) {
    case "refused":
      body = (
        <p role="alert">{"This page doesn't run with a token-service-url parameter. Remove it from the address."}</p>
      )
      break
    case "signedOut":
      body = (
        <>
          <button type="button" className="primary" data-testid="partner-config-sign-in"
            onClick={() => {
              const id = getConfigParam(location.search)
              if (id) sessionStorage.setItem(kReturnConfigKey, id)
              else sessionStorage.removeItem(kReturnConfigKey)
              startSignIn(environment, location)
            }}>
            Sign in with the Learn Portal
          </button>
          {state.error && <p className="action-error" role="alert">{state.error}</p>}
        </>
      )
      break
    case "checking":
      body = <p role="status">Checking your portal account…</p>
      break
    case "notAdmin":
      body = <p role="alert">This page is for Concord portal admins only.</p>
      break
    case "ready": {
      const { service } = state
      picker = configs && (
        <ConfigPicker configs={configs} selectedId={creating ? undefined : selected?.id}
          onSelect={async r => { if (r.id !== selected?.id && await confirmLeave()) pick(r) }}
          onStartCreate={startCreating} />
      )
      if (creating) {
        body = (
          <CreateConfigForm onDirtyChange={onDirtyChange}
            onCancel={() => { visit.current++; setCreating(false); focusPicker() }}
            onCreate={async (name, description) => {
              const started = visit.current
              const isStillShown = () => creatingRef.current && visit.current === started
              let created: PartnerConfigResource
              try {
                created = await service.create(name, description)
              }
              catch (e) {
                // the form reports its own failure; one the author has left is reported here
                if (!isStillShown()) {
                  setMessage(`Creating "${name}" failed: ${errorText(e)}. Reload the page before trying again, ` +
                    "in case it was created.")
                }
                throw e
              }
              setConfigs(list => [...list ?? [], created].sort(byName))
              if (isStillShown()) {
                pick(created)
                focusPicker()
              }
            }} />
        )
      }
      else if (selected) {
        const source = selected
        const isStillShown = () => selectedRef.current?.id === source.id
        const shownVisit = visit.current
        body = (
          <ConfigEditor key={selected.id} service={service} environment={environment} location={location}
            resource={selected} onDirtyChange={onDirtyChange} registerDiscard={registerDiscard}
            onClosedFailure={onClosedFailure}
            pendingWork={work.current.get(selected.id)} onWork={next => trackWork(source.id, next)}
            onRenamed={r => {
              setConfigs(list => list?.map(c => c.id === r.id ? r : c).sort(byName))
              setSelected(s => s?.id === r.id ? r : s)
            }}
            onDuplicated={(copy, logoFailed) => {
              setConfigs(list => [...list ?? [], copy].sort(byName))
              if (visit.current !== shownVisit) return
              dirty.current = false
              discard.current()
              pick(copy)
              setMessage(logoFailed ? "Duplicated, but the logo couldn't be copied." : "Duplicated.")
              focusPicker()
            }}
            onDeleted={r => {
              setConfigs(list => list?.filter(c => c.id !== r.id))
              if (!isStillShown()) return
              pick(undefined, "replace")
              setMessage(`Deleted "${r.name}".`)
              focusPicker()
            }} />
        )
      }
      else if (!configs) {
        // a failed load says so in the message line
        body = listFailed
          ? <button type="button" data-testid="partner-config-retry-list"
              onClick={() => { setMessage(""); setListFailed(false); setListTries(n => n + 1) }}>
              Try again
            </button>
          : <p role="status">Loading your configs…</p>
      }
      else {
        body = (
          <section className="config-editor">
            {configs.length
              ? <p>Pick a config from the list above, or make a new one.</p>
              : <>
                <p>{"You don't have any partner configs yet."}</p>
                <button type="button" className="primary" data-testid="partner-config-empty-new"
                  onClick={startCreating}>
                  New config
                </button>
                </>}
          </section>
        )
      }
      break
    }
  }

  return (
    <main className="partner-config-page">
      <header ref={header}>
        <img className="codap-logo" src={CODAPLogo} alt="CODAP" />
        <h1>Partner Configurations</h1>
        <span className={`environment ${environment}`}>{environment}</span>
        {picker}
      </header>
      <p className="status" role="status" data-testid="partner-config-message">{message}</p>
      {body}
    </main>
  )
}
