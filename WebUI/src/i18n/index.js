import { DEFAULT_STORAGE_KEY, createSynthI18n } from '@abdsynths/shared/i18n';
import es from './es.js';
import en from './en.js';

const i18n = createSynthI18n({
  storageKey: DEFAULT_STORAGE_KEY,
  legacyStorageKeys: ['abdrmc303.locale'],
  defaultLocale: 'es',
  detectBrowserLocale: false,
  locales: { es, en },
});

export function getLocale() {
  return i18n.getLocale();
}

export function initI18n(locale) {
  if (locale) i18n.setLocale(locale);
  else i18n.initI18n();
  const next = i18n.getLocale();
  try { if (typeof localStorage !== 'undefined') localStorage.setItem(DEFAULT_STORAGE_KEY, next); } catch { /* ignore */ }
  if (typeof document !== 'undefined' && document.documentElement) {
    document.documentElement.lang = next;
  }
  return next;
}

export function t(key, vars = null) {
  return i18n.t(key, vars);
}

export { i18n };
