import type { SeverityCounts } from '@vercio/shared'

/** « 2 critiques · 5 hautes » (corrigeables), rien s'il n'y a rien. */
export function countsLabel(counts: SeverityCounts, short = false): string | null {
  const parts: string[] = []
  if (counts.critical) parts.push(`${counts.critical} critique${counts.critical > 1 ? 's' : ''}`)
  if (counts.high) parts.push(`${counts.high} haute${counts.high > 1 ? 's' : ''}`)
  if (!short) {
    if (counts.medium) parts.push(`${counts.medium} moyenne${counts.medium > 1 ? 's' : ''}`)
    if (counts.low) parts.push(`${counts.low} faible${counts.low > 1 ? 's' : ''}`)
  }
  return parts.length ? parts.join(' · ') : null
}
