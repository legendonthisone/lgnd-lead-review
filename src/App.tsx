import { useMemo, useState } from 'react'
import leadsData from './sample-leads.json'
import './App.css'

const STATUSES = ['drafted', 'sent', 'replied', 'won', 'dropped'] as const
type Status = (typeof STATUSES)[number]

type Lead = {
  id: number
  business_name: string
  area: string
  niche: string
  gap: string
  draft_message: string
  whatsapp: string
  status: Status
}

const initialLeads = leadsData as Lead[]

function unique(values: string[]): string[] {
  return [...new Set(values)].sort()
}

export default function App() {
  const [leads, setLeads] = useState<Lead[]>(initialLeads)
  const [area, setArea] = useState('')
  const [niche, setNiche] = useState('')
  const [openId, setOpenId] = useState<number | null>(null)

  const areas = useMemo(() => unique(initialLeads.map((l) => l.area)), [])
  const niches = useMemo(() => unique(initialLeads.map((l) => l.niche)), [])

  const visible = leads.filter(
    (l) => (!area || l.area === area) && (!niche || l.niche === niche),
  )

  function setStatus(id: number, status: Status) {
    setLeads((prev) => prev.map((l) => (l.id === id ? { ...l, status } : l)))
  }

  return (
    <>
      <div className="banner" role="note">
        SAMPLE DATA
      </div>
      <header className="header">
        <h1>LGND Lead Review</h1>
      </header>

      <main className="main">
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

        <p className="count">
          {visible.length} of {leads.length} leads
        </p>

        <ul className="list">
          {visible.map((lead) => {
            const open = openId === lead.id
            return (
              <li key={lead.id} className="card">
                <button
                  type="button"
                  className="card-head"
                  aria-expanded={open}
                  onClick={() => setOpenId(open ? null : lead.id)}
                >
                  <span className="name">{lead.business_name}</span>
                  <span className="meta">
                    {lead.area} · {lead.niche}
                  </span>
                  <span className="gap">{lead.gap}</span>
                </button>

                <div className="chips" role="group" aria-label="Status">
                  {STATUSES.map((s) => (
                    <button
                      key={s}
                      type="button"
                      className={`chip chip-${s}${lead.status === s ? ' active' : ''}`}
                      aria-pressed={lead.status === s}
                      onClick={() => setStatus(lead.id, s)}
                    >
                      {s}
                    </button>
                  ))}
                </div>

                {open && (
                  <div className="draft">
                    <p className="draft-label">Draft message</p>
                    <p>{lead.draft_message}</p>
                    <p className="phone">WhatsApp: {lead.whatsapp}</p>
                  </div>
                )}
              </li>
            )
          })}
          {visible.length === 0 && <li className="empty">No leads match these filters.</li>}
        </ul>
      </main>
    </>
  )
}
