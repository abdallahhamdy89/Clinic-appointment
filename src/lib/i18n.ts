import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import ar from '../locales/ar.json'
import en from '../locales/en.json'

export type AppLocale = 'ar' | 'en'
const stored = (typeof localStorage !== 'undefined' && localStorage.getItem('clinic.locale')) as AppLocale | null

i18n.use(initReactI18next).init({
  resources: { ar: { translation: ar }, en: { translation: en } },
  lng: stored === 'en' ? 'en' : 'ar',
  fallbackLng: 'ar',
  interpolation: { escapeValue: false },
})

export function applyDirection(lng: string) {
  const dir = lng === 'ar' ? 'rtl' : 'ltr'
  document.documentElement.setAttribute('dir', dir)
  document.documentElement.setAttribute('lang', lng)
}
applyDirection(i18n.language)
i18n.on('languageChanged', (lng) => {
  applyDirection(lng)
  localStorage.setItem('clinic.locale', lng)
})

export default i18n
