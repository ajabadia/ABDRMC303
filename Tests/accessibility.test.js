import { describe, expect, it } from 'vitest';
import fs from 'fs';
import path from 'path';

const WEBUI_SRC = path.resolve(process.cwd(), 'WebUI', 'src');

describe('ABDRMC303 WebUI accessibility and line limits', () => {
  it('enforces main.js < 150 lines and all WebUI files < 200 lines with 0 #hex/rgb', () => {
    const files = [];
    const walk = (dir) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          if (entry.name !== 'wasm' && entry.name !== 'contracts') walk(full);
        } else if (/\.(js|css)$/i.test(entry.name)) {
          files.push(full);
        }
      }
    };
    walk(WEBUI_SRC);
    for (const fp of files) {
      const text = fs.readFileSync(fp, 'utf8');
      const lines = text.split(/\r?\n/).length;
      const base = path.basename(fp);
      const limit = base === 'main.js' ? 150 : 200;
      expect(lines, `${base} has ${lines} lines`).toBeLessThan(limit);
      expect(text, `${base} must not contain #hex`).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
      expect(text, `${base} must not contain rgb/rgba()`).not.toMatch(/\brgba?\s*\(/i);
    }
  });

  it('imports keyboard.css before @abdsynths/shared/styles in main.js', () => {
    const mainText = fs.readFileSync(path.join(WEBUI_SRC, 'main.js'), 'utf8');
    const kbdIdx = mainText.indexOf('@abdsynths/midi-keyb/keyboard.css');
    const sharedIdx = mainText.indexOf('@abdsynths/shared/styles');
    expect(kbdIdx).toBeGreaterThanOrEqual(0);
    expect(sharedIdx).toBeGreaterThan(kbdIdx);
  });

  it('includes focus-visible outline, prefers-reduced-motion, 0 !important, and canonical modals', () => {
    const css = fs.readFileSync(path.join(WEBUI_SRC, 'styles', 'mc303-standalone.css'), 'utf8');
    const nav = fs.readFileSync(path.join(WEBUI_SRC, 'ui', 'navBarSetup.js'), 'utf8');
    const tools = fs.readFileSync(path.join(WEBUI_SRC, 'ui', 'toolsModals.js'), 'utf8');
    expect(css).toContain(':focus-visible');
    expect(css).toContain('prefers-reduced-motion');
    expect(css).not.toMatch(/!important/i);
    expect(tools).not.toMatch(/input.*range/i);
    expect(nav).toContain('aria-label');
    expect(nav).toContain('aria-pressed');
  });
});
