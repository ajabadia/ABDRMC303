import { describe, expect, it } from 'vitest';
import es from '../WebUI/src/i18n/es.js';
import en from '../WebUI/src/i18n/en.js';
import { initI18n, t } from '../WebUI/src/i18n/index.js';

function flattenKeys(obj, prefix = '') {
  const keys = [];
  for (const [k, v] of Object.entries(obj)) {
    const next = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object') keys.push(...flattenKeys(v, next));
    else keys.push(next);
  }
  return keys.sort();
}

describe('ABDRMC303 i18n parity and G-02 glossary', () => {
  it('has identical keys in es and en dictionaries', () => {
    expect(flattenKeys(es)).toEqual(flattenKeys(en));
  });

  it('switches locales via initI18n and resolves keys cleanly', () => {
    initI18n('es');
    expect(t('navbar.file')).toBe('Archivo');
    initI18n('en');
    expect(t('navbar.file')).toBe('File');
  });

  it('preserves universal hardware/DSP terms without translation (G-02)', () => {
    expect(es.hud.soundModuleBtn).toBe('Sound Module Mode');
    expect(es.navbar.tabTone).toBe('Tone');
    expect(es.navbar.tabDrum).toBe('Drum Kit');
  });
});
