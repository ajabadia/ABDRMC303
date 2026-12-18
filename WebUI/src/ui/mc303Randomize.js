/**
 * ABDRMC303 — ui/mc303Randomize.js
 * Chromatic patch randomizer using MC303_ALL_PARAM_SPECS.
 */

import { MC303_ALL_PARAM_SPECS } from '@abdsynths/shared/components/synth-engines';

const SKIP_PREFIXES = ['mode.', 'drum.', 'tone.level', 'tone.pan', 'master.'];

export function randomizeMc303ChromaticPatch(bridge, displayBus) {
  if (!bridge) return false;
  if ((bridge.getParam?.('mode.drum') ?? 0) >= 0.5) {
    displayBus?.showClipboard?.('RND', 'TONE ONLY');
    return false;
  }
  for (const sp of MC303_ALL_PARAM_SPECS) {
    if (SKIP_PREFIXES.some((p) => sp.key.startsWith(p))) continue;
    const min = Number(sp.min ?? 0);
    const max = Number(sp.max ?? 127);
    const val = Math.round(min + Math.random() * (max - min));
    bridge.setParam?.(sp.key, val);
  }
  displayBus?.showClipboard?.('RND', 'PATCH');
  return true;
}
