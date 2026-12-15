import es from './es.js';
import en from './en.js';

const DICTS = { es, en };
let currentLocale = 'es';

export function getLocale() {
  if (typeof localStorage !== 'undefined') {
    const saved = localStorage.getItem('abdrmc303.locale');
    if (saved === 'es' || saved === 'en') return saved;
  }
  return currentLocale;
}

export function initI18n(locale = getLocale()) {
  currentLocale = locale === 'en' ? 'en' : 'es';
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem('abdrmc303.locale', currentLocale);
  }
  return currentLocale;
}

export function t(key, vars = null) {
  const parts = String(key).split('.');
  let node = DICTS[currentLocale] || DICTS.es;
  for (const p of parts) node = node?.[p];
  if (typeof node !== 'string') {
    node = DICTS.en;
    for (const p of parts) node = node?.[p];
  }
  let out = typeof node === 'string' ? node : key;
  if (vars && typeof vars === 'object') {
    for (const [k, v] of Object.entries(vars)) out = out.replaceAll(`{${k}}`, String(v));
  }
  return out;
}
