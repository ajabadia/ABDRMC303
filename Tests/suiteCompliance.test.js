import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { runStandaloneSynthCertification } from '@abdsynths/shared/standalone-host/certification';
import manifest from '../synth.manifest.json';
import { createMc303Bridge } from '../WebUI/src/bridge/mc303Bridge.js';
import { mountStandaloneMc303 } from '../WebUI/src/main.js';

const ROOT = path.resolve(import.meta.dirname, '..');

runStandaloneSynthCertification({
  synthRoot: ROOT,
  manifest,
  createBridge: () => createMc303Bridge({ autoStart: false }),
  mountApp: mountStandaloneMc303,
  sampleParamKey: 'tvf.cutoff',
  sampleParamValue: 1234,
  expectedMinParams: 20,
  requireWasmBinary: true,
});

describe('ABDRMC303 Domain Compliance', () => {
  it('enforces 0 color literals in standalone CSS', () => {
    const cssDir = path.join(ROOT, 'WebUI', 'src', 'styles');
    for (const name of fs.readdirSync(cssDir)) {
      if (!name.endsWith('.css')) continue;
      expect(fs.readFileSync(path.join(cssDir, name), 'utf8')).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/);
    }
  });

  it('includes boot splash and FxRackChassisPanel', () => {
    expect(fs.readFileSync(path.join(ROOT, 'WebUI/index.html'), 'utf8')).toContain('abd-boot-splash');
    expect(fs.readFileSync(path.join(ROOT, 'WebUI/src/ui/mc303FxRack.js'), 'utf8')).toContain('FxRackChassisPanel');
  });
});
