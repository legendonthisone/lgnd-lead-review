export const STATUSES = ['drafted', 'sent', 'replied', 'won', 'dropped'] as const
export type Status = (typeof STATUSES)[number]

export function isStatus(value: unknown): value is Status {
  return typeof value === 'string' && (STATUSES as readonly string[]).includes(value)
}

export type StatusCounts = Record<Status, number> & { total: number }

/** Counts leads per status. A lead with no status row counts as drafted. */
export function countByStatus(statuses: ReadonlyArray<Status | null | undefined>): StatusCounts {
  const counts: StatusCounts = { drafted: 0, sent: 0, replied: 0, won: 0, dropped: 0, total: 0 }
  for (const s of statuses) {
    counts[s && isStatus(s) ? s : 'drafted']++
    counts.total++
  }
  return counts
}

/**
 * Reply rate = (replied + won) / (sent + replied + won), where those three are the leads
 * that were contacted. Shows an en dash when nothing has been sent, never 0% or NaN.
 */
export function replyRate(counts: StatusCounts): string {
  const sent = counts.sent + counts.replied + counts.won
  if (sent === 0) return '–'
  return `${Math.round(((counts.replied + counts.won) / sent) * 100)}%`
}

/** wa.me link that only opens WhatsApp with the draft filled in. The app never sends anything. */
export function waLink(number: string | null | undefined, draft: string | null | undefined): string | null {
  const digits = (number ?? '').replace(/\D/g, '')
  if (digits.length < 6) return null
  const text = draft ? `?text=${encodeURIComponent(draft)}` : ''
  return `https://wa.me/${digits}${text}`
}
