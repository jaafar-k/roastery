export const LOCALE_STORAGE_KEY = 'roastery.locale'

export type AppLocale = 'en' | 'ar'

export function isRtlLocale(locale: string): boolean {
  return locale.toLowerCase().startsWith('ar')
}

export function normalizeLocale(locale: string | null | undefined): AppLocale {
  if (!locale) return 'en'
  return isRtlLocale(locale) ? 'ar' : 'en'
}

export function applyDocumentLocale(locale: AppLocale) {
  const root = document.documentElement
  root.lang = locale
  root.dir = isRtlLocale(locale) ? 'rtl' : 'ltr'
  root.dataset.locale = locale
}

export function readStoredLocale(): AppLocale | null {
  try {
    const raw = localStorage.getItem(LOCALE_STORAGE_KEY)
    if (!raw) return null
    return normalizeLocale(raw)
  } catch {
    return null
  }
}

export function persistLocale(locale: AppLocale) {
  try {
    localStorage.setItem(LOCALE_STORAGE_KEY, locale)
  } catch {
    // ignore quota / private mode
  }
}

export function formatDateTime(value: string | Date, locale: string) {
  const date = typeof value === 'string' ? new Date(value) : value
  return new Intl.DateTimeFormat(isRtlLocale(locale) ? 'ar' : 'en', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date)
}

export function formatNumber(value: number, locale: string, options?: Intl.NumberFormatOptions) {
  return new Intl.NumberFormat(isRtlLocale(locale) ? 'ar' : 'en', options).format(value)
}

export function formatMoney(value: number, locale: string) {
  return formatNumber(value, locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}
