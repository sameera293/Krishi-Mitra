import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import en from './locales/en.json';
import hi from './locales/hi.json';
import te from './locales/te.json';

const supported = ['en', 'hi', 'te'];
const stored = typeof localStorage === 'undefined' ? 'en' : localStorage.getItem('language');
const initialLanguage = supported.includes(stored) ? stored : 'en';

i18n.use(initReactI18next).init({
  resources: {
    en: { translation: en },
    hi: { translation: hi },
    te: { translation: te },
  },
  lng: initialLanguage,
  supportedLngs: supported,
  fallbackLng: false,
  interpolation: { escapeValue: false },
  returnEmptyString: false,
});

i18n.on('languageChanged', language => {
  if (typeof document !== 'undefined') document.documentElement.lang = language;
  if (typeof localStorage !== 'undefined' && supported.includes(language)) {
    localStorage.setItem('language', language);
  }
});

if (typeof document !== 'undefined') document.documentElement.lang = initialLanguage;

export const supportedLanguages = supported;
export default i18n;
