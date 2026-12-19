import { useCallback, useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import '../App.css'
import './owner.css'
import { backend, isBackendConfigured } from './backend'
import {
  toUpsertGroups,
  countImportedUpdated,
  MAX_FILE_BYTES,
  parseLeadFile,
  type LeadRow,
  type ParseResult,
} from './import'
import { STATUSES, countByStatus, isStatus, replyRate, waLink, type Status } from './stats'

type DbLead = {
  lead_id: string
  name: string | null
  area: string | null
  niche: string | null
  gap: string | null
  whatsapp_draft: string | null
  whatsapp_number: string | null
  run_tag: string | null
  imported_at: string
}
type Lead = DbLead & { status: Status }

const PAGE = 1000 // the Data API returns at most 1,000 rows per read

function unique(values: Array<string | null>): string[] {
  return [...new Set(values.filter((v): v is string => !!v))].sort()
}

function authMessage(error: { code?: string; status?: number; message?: string }): string {
  if (error.status === 0) return "Can't reach the server. Check your connection and try again."
  if (error.code === 'INVALID_EMAIL_OR_PASSWORD') return 'Wrong email or password.'
  if (error.code === 'PASSWORD_TOO_SHORT') return 'That password is too short.'
  if (error.code === 'over_request_rate_limit') return 'Too many attempts. Wait a minute and try again.'
  return 'Something went wrong. Try again.'
}

export default function OwnerApp() {
  const [phase, setPhase] = useState<'checking' | 'out' | 'in'>('checking')

  useEffect(() => {
    if (!isBackendConfigured()) return
    let live = true
    backend()
      .auth.getSession()
      .then(({ data }) => {
        if (live) setPhase(data?.session?.user ? 'in' : 'out')
      })
      .catch(() => {
        if (live) setPhase('out')
      })
    return () => {
      live = false
    }
  }, [])

  if (!isBackendConfigured()) {
    return (
      <Shell>
        <main className="main">
          <p className="notice">
            The owner area is not connected to a backend in this build, so sign-in is unavailable.
          </p>
        </main>
      </Shell>
    )
  }
  if (phase === 'checking') {
    return (
      <Shell>
        <main className="main">
          <p className="count">Checking sign-in…</p>
        </main>
      </Shell>
    )
  }
  if (phase === 'out') {
    return (
      <Shell>
        <SignIn onSignedIn={() => setPhase('in')} />
      </Shell>
    )
  }
  return (
    <Shell
      right={
        <button
          type="button"
          className="signout"
          onClick={async () => {
            await backend().auth.signOut()
            setPhase('out')
          }}
        >
          Sign out
        </button>
      }
    >
      <Leads />
    </Shell>
  )
}

function Shell({ children, right }: { children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <>
      <div className="banner banner-real" role="note">
        REAL DATA
      </div>
      <header className="header header-row">
        <h1>LGND Lead Review</h1>
        {right}
      </header>
      {children}
    </>
  )
}

function SignIn({ onSignedIn }: { onSignedIn: () => void }) {
  const resetToken = useMemo(() => new URLSearchParams(window.location.search).get('token'), [])
  const [mode, setMode] = useState<'signin' | 'request' | 'reset'>(resetToken ? 'reset' : 'signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ kind: 'error' | 'info'; text: string } | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setMessage(null)
    if (mode === 'signin') {
      const { data, error } = await backend().auth.signIn.email({ email: email.trim(), password })
      if (error || !data?.session) {
        setMessage({ kind: 'error', text: error ? authMessage(error) : 'Sign-in failed.' })
      } else {
        setPassword('')
        onSignedIn()
      }
    } else if (mode === 'request') {
      const { error } = await backend().auth.requestPasswordReset({
        email: email.trim(),
        redirectTo: `${window.location.origin}/owner`,
      })
      setMessage(
        error
          ? { kind: 'error', text: authMessage(error) }
          : { kind: 'info', text: 'If that address has an account, a reset link is on its way.' },
      )
    } else {
      const { error } = await backend().auth.resetPassword({ token: resetToken ?? '', newPassword: password })
      if (error) {
        setMessage({ kind: 'error', text: authMessage(error) })
      } else {
        window.history.replaceState(null, '', '/owner')
        setPassword('')
        setMode('signin')
        setMessage({ kind: 'info', text: 'Password set. Sign in with it.' })
      }
    }
    setBusy(false)
  }

  return (
    <main className="main">
      <form className="signin" onSubmit={submit}>
        <h2>{mode === 'signin' ? 'Owner sign-in' : mode === 'request' ? 'Set or reset password' : 'Choose a new password'}</h2>
        {mode !== 'reset' && (
          <label>
            Email
            <input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
        )}
        {mode !== 'request' && (
          <label>
            {mode === 'reset' ? 'New password' : 'Password'}
            <input
              type="password"
              autoComplete={mode === 'reset' ? 'new-password' : 'current-password'}
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
        )}
        {message && (
          <p className={message.kind === 'error' ? 'notice error' : 'notice'} role="status">
            {message.text}
          </p>
        )}
        <button type="submit" className="primary" disabled={busy}>
          {busy ? 'Please wait…' : mode === 'signin' ? 'Sign in' : mode === 'request' ? 'Email me a link' : 'Set password'}
        </button>
        {mode === 'signin' && (
          <button type="button" className="linklike" onClick={() => { setMessage(null); setMode('request') }}>
            Set or reset password
          </button>
        )}
        {mode === 'request' && (
          <button type="button" className="linklike" onClick={() => { setMessage(null); setMode('signin') }}>
            Back to sign-in
          </button>
        )}
      </form>
    </main>
  )
}

async function fetchAllLeads(): Promise<{ leads: DbLead[]; error?: string }> {
  const leads: DbLead[] = []
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await backend()
      .from('leads')
      .select('*')
      .order('imported_at', { ascending: false })
      .order('lead_id')
      .range(from, from + PAGE - 1)
    if (error) return { leads, error: error.message }
    leads.push(...(data as DbLead[]))
    if (!data || data.length < PAGE) break
  }
  return { leads }
}

async function fetchAllStatuses(): Promise<{ map: Map<string, Status>; error?: string }> {
  const map = new Map<string, Status>()
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await backend()
      .from('lead_status')
      .select('lead_id,status')
      .order('lead_id')
      .range(from, from + PAGE - 1)
    if (error) return { map, error: error.message }
    for (const r of data as Array<{ lead_id: string; status: string }>) {
      if (isStatus(r.status)) map.set(r.lead_id, r.status)
    }
    if (!data || data.length < PAGE) break
  }
  return { map }
}

function Leads() {
  const [leads, setLeads] = useState<Lead[] | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [area, setArea] = useState('')
  const [niche, setNiche] = useState('')
  const [openId, setOpenId] = useState<string | null>(null)

  const load = useCallback(async () => {
    const [l, s] = await Promise.all([fetchAllLeads(), fetchAllStatuses()])
    const error = l.error ?? s.error
    if (error) setLoadError(error)
    else setLeads(l.leads.map((lead) => ({ ...lead, status: s.map.get(lead.lead_id) ?? 'drafted' })))
  }, [])

  useEffect(() => {
    load().catch(() => setLoadError('The server could not be reached.'))
  }, [load])
  async function setStatus(leadId: string, status: Status) {
    const previous = leads?.find((l) => l.lead_id === leadId)?.status
    setSaveError(null)
    setLeads((prev) => prev && prev.map((l) => (l.lead_id === leadId ? { ...l, status } : l)))
    const { error } = await backend()
      .from('lead_status')
      .upsert({ lead_id: leadId, status, updated_at: new Date().toISOString() }, { onConflict: 'lead_id' })
    if (error) {
      setSaveError('Could not save that status. It was put back.')
      if (previous) setLeads((prev) => prev && prev.map((l) => (l.lead_id === leadId ? { ...l, status: previous } : l)))
    }
  }

  const areas = useMemo(() => unique((leads ?? []).map((l) => l.area)), [leads])
  const niches = useMemo(() => unique((leads ?? []).map((l) => l.niche)), [leads])
  const counts = useMemo(() => countByStatus((leads ?? []).map((l) => l.status)), [leads])

  if (loadError) {
    return (
      <main className="main">
        <p className="notice error">Could not load leads: {loadError}</p>
        <button type="button" className="primary" onClick={() => {
            setLoadError(null)
            void load()
          }}>
          Try again
        </button>
      </main>
    )
  }
  if (!leads) {
    return (
      <main className="main">
        <p className="count">Loading leads…</p>
      </main>
    )
  }

  const visible = leads.filter((l) => (!area || l.area === area) && (!niche || l.niche === niche))

  return (
    <main className="main">
      <dl className="stats" aria-label="Lead stats">
        <Stat label="Total" value={counts.total} />
        {STATUSES.map((s) => (
          <Stat key={s} label={s} value={counts[s]} />
        ))}
        <Stat label="Reply rate" value={replyRate(counts)} />
      </dl>

      <ImportPanel existingIds={new Set(leads.map((l) => l.lead_id))} onDone={load} />

      <div className="filters">
        <label>
          Area
          <select value={area} onChange={(e) => setArea(e.target.value)}>
            <option value="">All areas</option>
            {areas.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>
        </label>
        <label>
          Niche
          <select value={niche} onChange={(e) => setNiche(e.target.value)}>
            <option value="">All niches</option>
            {niches.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
      </div>
      {saveError && (
        <p className="notice error" role="alert">
          {saveError}
        </p>
      )}
      <p className="count">
        {visible.length} of {leads.length} leads
      </p>
      <ul className="list">
        {visible.map((lead) => {
          const open = openId === lead.lead_id
          const link = waLink(lead.whatsapp_number, lead.whatsapp_draft)
          return (
            <li key={lead.lead_id} className="card">
              <button
                type="button"
                className="card-head"
                aria-expanded={open}
                onClick={() => setOpenId(open ? null : lead.lead_id)}
              >
                <span className="name">{lead.name}</span>
                <span className="meta">
                  {[lead.area, lead.niche].filter(Boolean).join(' · ')}
                </span>
                {lead.gap && <span className="gap">{lead.gap}</span>}
              </button>
              <div className="chips" role="group" aria-label="Status">
                {STATUSES.map((s) => (
                  <button
                    key={s}
                    type="button"
                    className={`chip chip-${s}${lead.status === s ? ' active' : ''}`}
                    aria-pressed={lead.status === s}
                    onClick={() => void setStatus(lead.lead_id, s)}
                  >
                    {s}
                  </button>
                ))}
              </div>
              {open && (
                <div className="draft">
                  <p className="draft-label">Draft message</p>
                  <p>{lead.whatsapp_draft ?? 'No draft.'}</p>
                  <p className="phone">WhatsApp: {lead.whatsapp_number ?? 'no number'}</p>
                  {/* Opens WhatsApp on tap with the draft filled in. The app sends nothing. */}
                  {link && (
                    <a className="wa" href={link} target="_blank" rel="noopener noreferrer">
                      Open in WhatsApp
                    </a>
                  )}
                </div>
              )}
            </li>
          )
        })}
        {visible.length === 0 && (
          <li className="empty">{leads.length === 0 ? 'No leads yet. Import a file above.' : 'No leads match these filters.'}</li>
        )}
      </ul>
    </main>
  )
}

function Stat({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="stat">
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  )
}

type ImportResult = { imported: number; updated: number; rejected: number; failed?: string; total: number }

function ImportPanel({ existingIds, onDone }: { existingIds: ReadonlySet<string>; onDone: () => Promise<void> }) {
  const [fileName, setFileName] = useState('')
  const [parsed, setParsed] = useState<ParseResult | null>(null)
  const [running, setRunning] = useState(false)
  const [result, setResult] = useState<ImportResult | null>(null)

  async function pick(file: File | undefined) {
    setResult(null)
    setParsed(null)
    if (!file) return
    setFileName(file.name)
    if (file.size > MAX_FILE_BYTES) {
      setParsed({ valid: [], rejected: [], fileError: 'That file is over 5 MB. Split it into smaller files.' })
      return
    }
    setParsed(parseLeadFile(file.name, await file.text()))
  }

  async function confirm() {
    if (!parsed) return
    setRunning(true)
    let imported = 0
    let updated = 0
    let failed: string | undefined
    for (const rows of toUpsertGroups(parsed.valid)) {
      const { error } = await backend().from('leads').upsert(rows, { onConflict: 'lead_id' })
      if (error) {
        failed = error.message
        break
      }
      const c = countImportedUpdated(rows as LeadRow[], existingIds)
      imported += c.imported
      updated += c.updated
    }
    setResult({ imported, updated, rejected: parsed.rejected.length, failed, total: parsed.valid.length })
    setParsed(null)
    setRunning(false)
    await onDone()
  }

  const preview = parsed && !parsed.fileError ? countImportedUpdated(parsed.valid, existingIds) : null

  return (
    <details className="import">
      <summary>Import leads</summary>
      <p className="hint">
        CSV or JSON with columns lead_id, name (both required), area, niche, gap, whatsapp_draft,
        whatsapp_number, run_tag. A lead_id already in the database is updated; an empty cell keeps the stored value.
      </p>
      <input
        type="file"
        accept=".csv,.json,text/csv,application/json"
        aria-label="Choose a CSV or JSON file"
        disabled={running}
        onChange={(e) => {
          const input = e.target
          void pick(input.files?.[0]).then(() => {
            input.value = ''
          })
        }}
      />
      {parsed?.fileError && <p className="notice error">{parsed.fileError}</p>}
      {parsed && !parsed.fileError && preview && (
        <div className="preview">
          <p>
            <strong>{fileName}</strong>: {parsed.valid.length} valid ({preview.imported} new, {preview.updated} to
            update), {parsed.rejected.length} rejected.
          </p>
          {parsed.valid.length > 0 && (
            <ul className="preview-rows">
              {parsed.valid.slice(0, 5).map((r) => (
                <li key={r.lead_id}>
                  {r.name} · {[r.area, r.niche].filter(Boolean).join(' · ') || 'no area or niche'}
                </li>
              ))}
              {parsed.valid.length > 5 && <li>…and {parsed.valid.length - 5} more</li>}
            </ul>
          )}
          {parsed.rejected.length > 0 && (
            <details>
              <summary>Rejected rows</summary>
              <ul className="preview-rows">
                {parsed.rejected.slice(0, 20).map((r, i) => (
                  <li key={i}>
                    Row {r.row}: {r.reason}
                  </li>
                ))}
                {parsed.rejected.length > 20 && <li>…and {parsed.rejected.length - 20} more</li>}
              </ul>
            </details>
          )}
          <button type="button" className="primary" disabled={running || parsed.valid.length === 0} onClick={() => void confirm()}>
            {running ? 'Importing…' : `Import ${parsed.valid.length} lead${parsed.valid.length === 1 ? '' : 's'}`}
          </button>
        </div>
      )}
      {result && (
        <p className={result.failed ? 'notice error' : 'notice'} role="status">
          {result.failed
            ? `Stopped early: ${result.failed}. Imported ${result.imported}, updated ${result.updated} of ${result.total} so far; running the same file again is safe. `
            : 'Done. '}
          Imported {result.imported}, updated {result.updated}, rejected {result.rejected}.
        </p>
      )}
    </details>
  )
}
