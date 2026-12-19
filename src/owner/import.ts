// Import parsing for the owner page. Pure functions only: no backend, no DOM.
// File format (CSV with a header row, or a JSON array of objects):
//   lead_id, name, area, niche, gap, whatsapp_draft, whatsapp_number, run_tag
// lead_id and name are required on every row. imported_at and owner_id are set by the database.

export const LEAD_COLUMNS = [
  'lead_id',
  'name',
  'area',
  'niche',
  'gap',
  'whatsapp_draft',
  'whatsapp_number',
  'run_tag',
] as const

export type LeadColumn = (typeof LEAD_COLUMNS)[number]
export type LeadRow = Record<LeadColumn, string | null> & { lead_id: string; name: string }

export type Rejection = { row: number; reason: string }

export type ParseResult = {
  valid: LeadRow[]
  rejected: Rejection[]
  /** Set when the whole file is unusable (bad format, missing or unknown columns). */
  fileError?: string
}

export const MAX_FILE_BYTES = 5 * 1024 * 1024
export const CHUNK_SIZE = 500

/** RFC 4180 CSV: quoted fields, "" escapes, CRLF or LF, newlines inside quotes. */
export function parseCsv(text: string): string[][] {
  const src = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let inQuotes = false
  let i = 0
  while (i < src.length) {
    const ch = src[i]
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"'
          i += 2
          continue
        }
        inQuotes = false
        i++
        continue
      }
      field += ch
      i++
      continue
    }
    if (ch === '"' && field === '') {
      inQuotes = true
      i++
    } else if (ch === ',') {
      row.push(field)
      field = ''
      i++
    } else if (ch === '\r' || ch === '\n') {
      row.push(field)
      field = ''
      rows.push(row)
      row = []
      i += ch === '\r' && src[i + 1] === '\n' ? 2 : 1
    } else {
      field += ch
      i++
    }
  }
  if (field !== '' || row.length > 0) {
    row.push(field)
    rows.push(row)
  }
  return rows.filter((r) => !(r.length === 1 && r[0].trim() === ''))
}

function cell(value: unknown): string | null {
  if (value === null || value === undefined) return null
  if (typeof value === 'object') return null
  const s = String(value).trim()
  return s === '' ? null : s
}

type RawRecord = { row: number; values: Record<string, unknown> }

function checkColumns(names: string[]): string | undefined {
  const unknown = names.filter((n) => !(LEAD_COLUMNS as readonly string[]).includes(n))
  if (unknown.length > 0) {
    return `Unknown column${unknown.length > 1 ? 's' : ''}: ${unknown.join(', ')}. Allowed: ${LEAD_COLUMNS.join(', ')}.`
  }
  const missing = ['lead_id', 'name'].filter((n) => !names.includes(n))
  if (missing.length > 0) return `Missing required column${missing.length > 1 ? 's' : ''}: ${missing.join(', ')}.`
  return undefined
}

/** Turns raw records into valid rows and rejections. Later duplicates of a lead_id win. */
export function validateRecords(records: RawRecord[]): { valid: LeadRow[]; rejected: Rejection[] } {
  const rejected: Rejection[] = []
  const byId = new Map<string, { row: number; lead: LeadRow }>()
  for (const { row, values } of records) {
    const leadId = cell(values.lead_id)
    const name = cell(values.name)
    if (!leadId) {
      rejected.push({ row, reason: 'missing lead_id' })
      continue
    }
    if (!name) {
      rejected.push({ row, reason: 'missing name' })
      continue
    }
    const lead = { lead_id: leadId, name } as LeadRow
    for (const col of LEAD_COLUMNS) {
      if (col !== 'lead_id' && col !== 'name') lead[col] = cell(values[col])
    }
    const earlier = byId.get(leadId)
    if (earlier) {
      rejected.push({ row: earlier.row, reason: `duplicate lead_id "${leadId}" (a later row is used)` })
    }
    byId.set(leadId, { row, lead })
  }
  rejected.sort((a, b) => a.row - b.row)
  return { valid: [...byId.values()].sort((a, b) => a.row - b.row).map((e) => e.lead), rejected }
}

export function parseCsvLeads(text: string): ParseResult {
  const table = parseCsv(text)
  if (table.length === 0) return { valid: [], rejected: [], fileError: 'The file is empty.' }
  const header = table[0].map((h) => h.trim().toLowerCase())
  const fileError = checkColumns(header)
  if (fileError) return { valid: [], rejected: [], fileError }
  const records: RawRecord[] = table.slice(1).map((cols, i) => {
    const values: Record<string, unknown> = {}
    header.forEach((h, idx) => {
      values[h] = cols[idx]
    })
    return { row: i + 1, values }
  })
  return validateRecords(records)
}

export function parseJsonLeads(text: string): ParseResult {
  let data: unknown
  try {
    data = JSON.parse(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text)
  } catch {
    return { valid: [], rejected: [], fileError: 'The file is not valid JSON.' }
  }
  if (!Array.isArray(data)) {
    return { valid: [], rejected: [], fileError: 'JSON must be an array of lead objects.' }
  }
  if (data.length === 0) return { valid: [], rejected: [], fileError: 'The file has no rows.' }
  const names = new Set<string>()
  const records: RawRecord[] = []
  const rejected: Rejection[] = []
  data.forEach((item, i) => {
    if (item === null || typeof item !== 'object' || Array.isArray(item)) {
      rejected.push({ row: i + 1, reason: 'not an object' })
      return
    }
    Object.keys(item).forEach((k) => names.add(k))
    records.push({ row: i + 1, values: item as Record<string, unknown> })
  })
  const unknown = [...names].filter((n) => !(LEAD_COLUMNS as readonly string[]).includes(n))
  if (unknown.length > 0) {
    return {
      valid: [],
      rejected: [],
      fileError: `Unknown column${unknown.length > 1 ? 's' : ''}: ${unknown.join(', ')}. Allowed: ${LEAD_COLUMNS.join(', ')}.`,
    }
  }
  const result = validateRecords(records)
  return { valid: result.valid, rejected: [...rejected, ...result.rejected].sort((a, b) => a.row - b.row) }
}

/** Picks the parser from the file name, falling back to the first character. */
export function parseLeadFile(fileName: string, text: string): ParseResult {
  const lower = fileName.toLowerCase()
  if (lower.endsWith('.json')) return parseJsonLeads(text)
  if (lower.endsWith('.csv')) return parseCsvLeads(text)
  return { valid: [], rejected: [], fileError: 'Choose a .csv or .json file.' }
}

export function chunk<T>(items: T[], size: number = CHUNK_SIZE): T[][] {
  const out: T[][] = []
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size))
  return out
}

/** Splits valid rows into new ones and ones that already exist (matched on lead_id). */
export function countImportedUpdated(valid: LeadRow[], existingIds: ReadonlySet<string>) {
  let updated = 0
  for (const row of valid) if (existingIds.has(row.lead_id)) updated++
  return { imported: valid.length - updated, updated }
}

/**
 * Builds upsert payloads that never overwrite stored data with an empty cell.
 * A bulk upsert fills any key missing from some rows with null, so rows are grouped by the
 * set of columns they actually have and each group is sent on its own: a column left out of
 * a payload is not touched on update. Empty cells are dropped; lead_id and name always stay.
 */
export function toUpsertGroups(valid: LeadRow[], size: number = CHUNK_SIZE): Array<Array<Partial<LeadRow>>> {
  const groups = new Map<string, Array<Partial<LeadRow>>>()
  for (const row of valid) {
    const payload: Partial<LeadRow> = {}
    for (const col of LEAD_COLUMNS) {
      if (row[col] !== null && row[col] !== undefined) payload[col] = row[col]
    }
    const key = Object.keys(payload).sort().join(',')
    const group = groups.get(key) ?? []
    group.push(payload)
    groups.set(key, group)
  }
  return [...groups.values()].flatMap((g) => chunk(g, size))
}
