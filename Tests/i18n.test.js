import { describe, expect, it } from 'vitest';
import { collectLocaleKeys } from '@abdsynths/shared/i18n';
import es from '../WebUI/src/i18n/es.js';
import en from '../WebUI/src/i18n/en.js';
import { initI18n, t } from '../WebUI/src/i18n/index.js';

describe('ABDRMC303 i18n parity and G-02 glossary', () => {
  it('has identical keys in es and en dictionaries', () => {
    expect(collectLocaleKeys(es)).toEqual(collectLocaleKeys(en));
  });

  it('switches locales via initI18n, persists abdsynths.locale, and sets documentElement.lang', () => {
    initI18n('es');
    expect(t('navbar.file')).toBe('Archivo');
    expect(document.documentElement.lang).toBe('es');
    expect(localStorage.getItem('abdsynths.locale')).toBe('es');
    initI18n('en');
    expect(t('navbar.file')).toBe('File');
    expect(document.documentElement.lang).toBe('en');
    expect(localStorage.getItem('abdsynths.locale')).toBe('en');
  });

  it('preserves universal hardware/DSP terms without translation (G-02)', () => {
    expect(es.hud.soundModuleBtn).toBe('Sound Module Mode');
    expect(es.navbar.tabTone).toBe('Tone');
    expect(es.navbar.tabDrum).toBe('Drum Kit');
  });
});
