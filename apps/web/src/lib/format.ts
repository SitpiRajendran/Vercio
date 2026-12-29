import { LOCALE, language } from '@/lib/i18n'
const units = language === 'fr' ? ['o', 'Ko', 'Mo', 'Go', 'To'] : ['B', 'KB', 'MB', 'GB', 'TB']

export function formatBytes(bytes: number, digits = 1): string {
  let value = bytes
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit++
  }
  return `${value.toLocaleString(LOCALE, { maximumFractionDigits: digits })} ${units[unit]}`
}

const relative = new Intl.RelativeTimeFormat(LOCALE, { numeric: 'auto' })
const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ['year', 365 * 86_400],
  ['month', 30 * 86_400],
  ['week', 7 * 86_400],
  ['day', 86_400],
  ['hour', 3_600],
  ['minute', 60],
]

/** « il y a 3 heures », « hier »… */
export function formatRelative(date: string | Date, now = Date.now()): string {
  const seconds = Math.round((new Date(date).getTime() - now) / 1000)
  for (const [unit, size] of UNITS) {
    if (Math.abs(seconds) >= size) return relative.format(Math.round(seconds / size), unit)
  }
  return 'à l’instant'
}

/** Durée écoulée, au plus court : « 3h », « 12j ». */
export function formatElapsed(date: string | Date, now = Date.now()): string {
  const seconds = Math.max(0, now - new Date(date).getTime()) / 1000
  const [unit, size] = UNITS.find(([, length]) => seconds >= length) ?? ['minute', 60]
  return new Intl.NumberFormat(LOCALE, { style: 'unit', unit, unitDisplay: 'narrow' }).format(
    Math.floor(seconds / size),
  )
}

export function formatDateTime(date: string | Date): string {
  return new Date(date).toLocaleString(LOCALE, { dateStyle: 'medium', timeStyle: 'short' })
}

export const plural = (count: number) => (count > 1 ? 's' : '')

/** « 20 nov. 2026 » */
export function formatDate(date: string | Date): string {
  return new Date(date).toLocaleDateString(LOCALE, { dateStyle: 'medium' })
}
