/**
 * ABDRMC303 — ui/mc303Randomize.js
 * Chromatic patch randomizer using MC303_ALL_PARAM_SPECS.
 */

import { kitNormToRaw, safeSetBridgeParam } from '@abdsynths/shared/components/unit-kit';
import { MC303_ALL_PARAM_SPECS } from '@abdsynths/shared/components/SynthEngines/Mc303/mc303Blocks.js';

const SKIP_PREFIXES = ['mode.', 'drum.', 'tone.level', 'tone.pan', 'master.', 'fx.bypassInternal'];
const SKIP_KEYS = new Set(['voice.octaveShift', 'voice.bendRange', 'p1.velLo', 'p1.velHi', 'p2.velLo', 'p2.velHi']);

function pickMusicalValue(sp) {
  if (sp.key === 'p1.on') return 1;
  if (sp.key === 'voice.mono') return Math.random() < 0.15 ? 1 : 0;
  if (sp.key === 'voice.portaOn') return Math.random() < 0.25 ? 1 : 0;
  if (sp.kind === 'toggle') return Math.random() < 0.5 ? 1 : 0;
  if (sp.kind === 'segmented' && Array.isArray(sp.choices) && sp.choices.length > 0) {
    return Math.floor(Math.random() * sp.choices.length);
  }
  const min = Number(sp.min ?? 0);
  const max = Number(sp.max ?? 1);
  if (sp.intStep) return Math.round(min + Math.random() * (max - min));
  let lo = 0; let hi = 1;
  if (sp.key === 'tvf.cutoff') { lo = 0.2; hi = 0.95; }
  else if (sp.key === 'tva.attack' || sp.key === 'tva.t1') { lo = 0; hi = 0.4; }
  else if (sp.key === 'p1.level') { lo = 0.55; hi = 1; }
  return kitNormToRaw(sp, lo + Math.random() * (hi - lo));
}

export function randomizeMc303ChromaticPatch(bridge, displayBus) {
  if (!bridge) return false;
  if ((bridge.getParam?.('mode.drum') ?? 0) >= 0.5) {
    displayBus?.showClipboard?.('RND', 'TONE ONLY');
    return false;
  }
  safeSetBridgeParam(bridge, 'p1.velLo', 1);
  safeSetBridgeParam(bridge, 'p1.velHi', 127);
  safeSetBridgeParam(bridge, 'p2.velLo', 1);
  safeSetBridgeParam(bridge, 'p2.velHi', 127);
  for (const sp of MC303_ALL_PARAM_SPECS) {
    if (SKIP_PREFIXES.some((p) => sp.key.startsWith(p)) || SKIP_KEYS.has(sp.key)) continue;
    safeSetBridgeParam(bridge, sp.key, pickMusicalValue(sp));
  }
  displayBus?.showClipboard?.('RND', 'PATCH');
  return true;
}