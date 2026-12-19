import { describe, expect, it } from 'vitest'
import { CHUNK_SIZE, chunk, countImportedUpdated, parseCsv, parseCsvLeads, parseJsonLeads, parseLeadFile, toUpsertGroups } from './import'
import { countByStatus, replyRate, waLink } from './stats'

// Sample data only: invented names and 000 numbers.
const HEADER = 'lead_id,name,area,niche,gap,whatsapp_draft,whatsapp_number,run_tag'

describe('CSV import parser', () => {
  it('parses a valid file', () => {
    const csv = `${HEADER}\nS-1,Sample Spa One,Lekki,Spa,No site,Hello,+234 000 000 0001,run-a\nS-2,Sample Salon Two,Ikeja,Salon,Slow site,Hi,+234 000 000 0002,run-a\n`
    const r = parseCsvLeads(csv)
    expect(r.fileError).toBeUndefined()
    expect(r.rejected).toEqual([])
    expect(r.valid).toHaveLength(2)
    expect(r.valid[0]).toMatchObject({ lead_id: 'S-1', name: 'Sample Spa One', whatsapp_number: '+234 000 000 0001', run_tag: 'run-a' })
  })

  it('handles quotes, commas, escaped quotes, newlines inside quotes, CRLF and a BOM', () => {
    const csv = `\uFEFF${HEADER}\r\nS-1,"Sample, Spa ""One""",Lekki,Spa,"line one\nline two",Hello,+234 000 000 0001,run-a\r\n`
    const r = parseCsvLeads(csv)
    expect(r.valid).toHaveLength(1)
    expect(r.valid[0].name).toBe('Sample, Spa "One"')
    expect(r.valid[0].gap).toBe('line one\nline two')
  })

  it('rejects rows missing lead_id or name and reports the data row number', () => {
    const csv = `${HEADER}\n,No Id,Lekki,Spa,g,d,+2340000000001,r\nS-2,,Ikeja,Salon,g,d,+2340000000002,r\nS-3,Sample Three,Ikeja,Salon,g,d,+2340000000003,r\n`
    const r = parseCsvLeads(csv)
    expect(r.valid.map((l) => l.lead_id)).toEqual(['S-3'])
    expect(r.rejected).toEqual([
      { row: 1, reason: 'missing lead_id' },
      { row: 2, reason: 'missing name' },
    ])
  })

  it('rejects whitespace-only lead_id and name', () => {
    const r = parseCsvLeads(`${HEADER}\n   ,Sample,a,n,g,d,+2340000000001,r\nS-2,   ,a,n,g,d,+2340000000002,r\n`)
    expect(r.valid).toEqual([])
    expect(r.rejected).toHaveLength(2)
  })

  it('treats empty optional cells as null', () => {
    const r = parseCsvLeads(`lead_id,name\nS-1,Sample One\n`)
    expect(r.valid[0].area).toBeNull()
    expect(r.valid[0].whatsapp_number).toBeNull()
  })

  it('keeps the later row for a duplicate lead_id and rejects the earlier one', () => {
    const r = parseCsvLeads(`lead_id,name\nS-1,First\nS-2,Other\nS-1,Second\n`)
    expect(r.valid.map((l) => l.name)).toEqual(['Other', 'Second'])
    expect(r.rejected).toHaveLength(1)
    expect(r.rejected[0].row).toBe(1)
  })

  it('rejects the whole file for unknown or missing columns', () => {
    expect(parseCsvLeads('lead_id,name,owner_id\nS-1,A,x\n').fileError).toMatch(/Unknown column: owner_id/)
    expect(parseCsvLeads('lead_id,area\nS-1,Lekki\n').fileError).toMatch(/Missing required column: name/)
    expect(parseCsvLeads('').fileError).toMatch(/empty/)
  })

  it('matches header names case-insensitively', () => {
    expect(parseCsvLeads('Lead_ID, Name\nS-1,Sample\n').valid).toHaveLength(1)
  })

  it('parseCsv ignores blank lines', () => {
    expect(parseCsv('a,b\n\n1,2\n')).toEqual([['a', 'b'], ['1', '2']])
  })
})

describe('JSON import parser', () => {
  it('parses an array of objects and coerces numbers to text', () => {
    const r = parseJsonLeads(JSON.stringify([{ lead_id: 1, name: 'Sample One', whatsapp_number: 2340000000001 }]))
    expect(r.valid[0]).toMatchObject({ lead_id: '1', whatsapp_number: '2340000000001' })
  })

  it('rejects rows missing lead_id or name, and non-object items', () => {
    const r = parseJsonLeads(JSON.stringify([{ name: 'No id' }, { lead_id: 'S-2' }, 'text', { lead_id: 'S-3', name: 'Ok' }]))
    expect(r.valid.map((l) => l.lead_id)).toEqual(['S-3'])
    expect(r.rejected).toEqual([
      { row: 1, reason: 'missing lead_id' },
      { row: 2, reason: 'missing name' },
      { row: 3, reason: 'not an object' },
    ])
  })

  it('rejects bad JSON, non-arrays, unknown keys and empty arrays', () => {
    expect(parseJsonLeads('{oops').fileError).toMatch(/not valid JSON/)
    expect(parseJsonLeads('{"a":1}').fileError).toMatch(/array/)
    expect(parseJsonLeads('[{"lead_id":"1","name":"A","imported_at":"x"}]').fileError).toMatch(/Unknown column: imported_at/)
    expect(parseJsonLeads('[]').fileError).toMatch(/no rows/)
  })

  it('picks the parser by file extension', () => {
    expect(parseLeadFile('x.json', '[{"lead_id":"1","name":"A"}]').valid).toHaveLength(1)
    expect(parseLeadFile('x.CSV', 'lead_id,name\n1,A\n').valid).toHaveLength(1)
    expect(parseLeadFile('x.txt', '').fileError).toMatch(/\.csv or \.json/)
  })
})

describe('chunking and counts', () => {
  it('splits into chunks of CHUNK_SIZE', () => {
    const rows = Array.from({ length: CHUNK_SIZE * 2 + 1 }, (_, i) => i)
    expect(chunk(rows).map((c) => c.length)).toEqual([CHUNK_SIZE, CHUNK_SIZE, 1])
    expect(chunk([])).toEqual([])
  })

  it('counts imported vs updated by existing lead_id', () => {
    const r = parseCsvLeads('lead_id,name\nS-1,A\nS-2,B\nS-3,C\n')
    expect(countImportedUpdated(r.valid, new Set(['S-2']))).toEqual({ imported: 2, updated: 1 })
  })
})

describe('status counts and reply rate', () => {
  it('counts per status and treats a missing status as drafted', () => {
    const c = countByStatus(['drafted', 'sent', 'sent', 'replied', 'won', 'dropped', null, undefined])
    expect(c).toEqual({ drafted: 3, sent: 2, replied: 1, won: 1, dropped: 1, total: 8 })
  })

  it('shows an en dash at 0 sent, including an empty list', () => {
    expect(replyRate(countByStatus([]))).toBe('–')
    expect(replyRate(countByStatus(['drafted', 'dropped']))).toBe('–')
  })

  it('computes replied+won over contacted', () => {
    expect(replyRate(countByStatus(['sent', 'sent', 'replied', 'won']))).toBe('50%')
    expect(replyRate(countByStatus(['sent']))).toBe('0%')
  })
})

describe('wa.me link', () => {
  it('builds a tap-to-open link with the draft', () => {
    expect(waLink('+234 000 000 0001', 'Hello there & hi')).toBe('https://wa.me/2340000000001?text=Hello%20there%20%26%20hi')
  })

  it('returns null without a usable number and omits text without a draft', () => {
    expect(waLink(null, 'x')).toBeNull()
    expect(waLink('n/a', 'x')).toBeNull()
    expect(waLink('+2340000000001', null)).toBe('https://wa.me/2340000000001')
  })
})

describe('upsert payloads keep stored values', () => {
  it('drops empty cells so an update never writes null over existing data', () => {
    const r = parseCsvLeads(`${HEADER}\nS-1,Sample One,,Spa,,,,\n`)
    const [group] = toUpsertGroups(r.valid)
    expect(group).toEqual([{ lead_id: 'S-1', name: 'Sample One', niche: 'Spa' }])
    expect(Object.keys(group[0])).not.toContain('area')
    expect(JSON.stringify(group)).not.toContain('null')
  })

  it('groups rows by their set of columns so no payload mixes missing keys', () => {
    const r = parseCsvLeads(`lead_id,name,area\nS-1,One,Lekki\nS-2,Two,\nS-3,Three,Ikeja\n`)
    const groups = toUpsertGroups(r.valid)
    expect(groups).toHaveLength(2)
    for (const g of groups) {
      const keys = new Set(g.map((row) => Object.keys(row).sort().join(',')))
      expect(keys.size).toBe(1)
    }
    expect(groups.flat().map((x) => x.lead_id).sort()).toEqual(['S-1', 'S-2', 'S-3'])
  })

  it('always keeps lead_id and name, and still chunks large groups', () => {
    const csv = 'lead_id,name\n' + Array.from({ length: CHUNK_SIZE + 1 }, (_, i) => `S-${i},Sample ${i}`).join('\n')
    const groups = toUpsertGroups(parseCsvLeads(csv).valid)
    expect(groups.map((g) => g.length)).toEqual([CHUNK_SIZE, 1])
    expect(groups[0][0]).toEqual({ lead_id: 'S-0', name: 'Sample 0' })
  })
})
