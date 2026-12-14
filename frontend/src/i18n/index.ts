import i18n from 'i18next'
import LanguageDetector from 'i18next-browser-languagedetector'
import { initReactI18next } from 'react-i18next'
import ar from './locales/ar.json'
import en from './locales/en.json'
import { applyDocumentLocale, LOCALE_STORAGE_KEY, normalizeLocale, persistLocale } from './locale'

void i18n
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources: {
      en: { translation: en },
      ar: { translation: ar },
    },
    fallbackLng: 'en',
    supportedLngs: ['en', 'ar'],
    nonExplicitSupportedLngs: true,
    load: 'languageOnly',
    interpolation: { escapeValue: false },
    detection: {
      order: ['localStorage', 'navigator'],
      lookupLocalStorage: LOCALE_STORAGE_KEY,
      caches: ['localStorage'],
      convertDetectedLanguage: (lng) => normalizeLocale(lng),
    },
  })
  .then(() => {
    const locale = normalizeLocale(i18n.language)
    persistLocale(locale)
    applyDocumentLocale(locale)
  })

i18n.on('languageChanged', (lng) => {
  const locale = normalizeLocale(lng)
  persistLocale(locale)
  applyDocumentLocale(locale)
})

export default i18n
