import { PARAMETERS_SPEC } from '../contracts/registry.gen.js';

const ENGINE_STATE_MARKER = 'stateDomain';
const ENGINE_STATE_VALUE = 'engine';
export const REGISTRY_KEYS = new Set((PARAMETERS_SPEC?.parameters || []).map((p) => p.id));

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const BIPOLAR_UNIT_KEYS = new Set([
  'tvf.envDepth', 'tvf.velSens', 'tva.velSens', 'tva.panKeyfollow',
  'lfo.toTvf', 'lfo.toTva', 'part.balance', 'p1.pan', 'p2.pan', 'tone.pan', 'drum.padPan',
]);
const EXP_MAP = {
  'tvf.cutoff': [20, 1000], 'drum.padCutoff': [20, 1000], 'drum.padDecay': [10, 400], 'lfo.rate': [0.05, 400],
  'p1.pitchAttack': [0.5, 10000], 'p2.pitchAttack': [0.5, 10000], 'tvf.attack': [0.5, 20000], 'tva.attack': [0.5, 20000], 'tva.t1': [0.5, 20000],
  'p1.pitchDecay': [1, 10000], 'p2.pitchDecay': [1, 10000], 'tvf.decay': [1, 15000], 'tva.decay': [1, 15000], 'tva.t2': [1, 15000], 'tva.t3': [1, 15000],
  'tvf.release': [1, 20000], 'tva.release': [1, 20000], 'tva.t4': [1, 20000], 'fx.delayTime': [0.1, 10000],
};
const NORM_01_KEYS = new Set([
  'tvf.sustain', 'tva.sustain', 'tva.l1', 'tva.l2', 'tva.l3', 'p1.level', 'p2.level', 'tone.level', 'lfo.depth',
  'fx.reverbSend', 'fx.chorusSend', 'fx.delaySend', 'fx.reverbTime', 'fx.chorusRate', 'fx.delayFeedback',
  'drum.padLevel', 'drum.padReverb', 'drum.padChorus',
]);

export function parseStateObject(stateJson) {
  try { const o = typeof stateJson === 'string' ? JSON.parse(stateJson) : stateJson; return o && typeof o === 'object' && !Array.isArray(o) ? o : null; } catch { return null; }
}
export function stampEngineState(stateJson) {
  const o = parseStateObject(stateJson); if (!o) return stateJson; o[ENGINE_STATE_MARKER] = ENGINE_STATE_VALUE; return JSON.stringify(o);
}
export function splitEngineStateMarker(stateJson) {
  const o = parseStateObject(stateJson);
  if (!o || !(ENGINE_STATE_MARKER in o)) return { engineStateJson: stateJson, isEngineDomain: false };
  const isEngineDomain = o[ENGINE_STATE_MARKER] === ENGINE_STATE_VALUE; delete o[ENGINE_STATE_MARKER];
  return { engineStateJson: JSON.stringify(o), isEngineDomain };
}
export const wrapEngineParamForWasm = (key, value) => JSON.stringify({ [ENGINE_STATE_MARKER]: ENGINE_STATE_VALUE, params: { [key]: value } });
export function wrapEngineStateForWasm(stateJson) {
  const { engineStateJson, isEngineDomain } = splitEngineStateMarker(stateJson);
  return isEngineDomain ? stampEngineState(engineStateJson) : engineStateJson;
}

export function registryToEngineValue(key, raw) {
  const v = Number(raw);
  if (!Number.isFinite(v)) return 0;
  if (EXP_MAP[key]) { const [p0, span] = EXP_MAP[key]; return p0 * Math.pow(span, clamp(v, 0, 127) / 127); }
  if (key === 'tvf.resonance' || key === 'drum.padResonance') return clamp(v / 127, 0, 1) * 0.98;
  if (BIPOLAR_UNIT_KEYS.has(key)) return clamp((v - 64) / 63.5, -1, 1);
  if (key === 'tvf.keyfollow') return clamp((v - 64) / 32, -1, 2);
  if (key === 'tvf.p1CutoffOffset' || key === 'tvf.p2CutoffOffset') return clamp((v - 64) * (48 / 63), -48, 48);
  if (NORM_01_KEYS.has(key)) return clamp(v / 127, 0, 1);
  if (key === 'drum.padPitch') return clamp(v - 64, -64, 63);
  if (key === 'drum.padAttack') return clamp(v / 127, 0, 1) * 100;
  if (key === 'p1.coarse' || key === 'p2.coarse') return clamp(v - 64, -48, 48);
  if (key === 'p1.fine' || key === 'p2.fine') return clamp((v - 64) * (100 / 63), -100, 100);
  if (key === 'p1.pitchEnvDepth' || key === 'p2.pitchEnvDepth') return clamp((v - 64) * (12 / 63), -12, 12);
  if (key === 'lfo.delay' || key === 'voice.portaTime') return clamp(v / 127, 0, 1) * 5000;
  return v;
}

export function engineToRegistryValue(key, raw) {
  const e = Number(raw);
  if (!Number.isFinite(e)) return 0;
  if (EXP_MAP[key]) { const [p0, span] = EXP_MAP[key]; return clamp(127 * Math.log(Math.max(e, p0) / p0) / Math.log(span), 0, 127); }
  if (key === 'tvf.resonance' || key === 'drum.padResonance') return clamp((e / 0.98) * 127, 0, 127);
  if (BIPOLAR_UNIT_KEYS.has(key)) return clamp(64 + e * 63.5, 0, 127);
  if (key === 'tvf.keyfollow') return clamp(64 + e * 32, 0, 127);
  if (key === 'tvf.p1CutoffOffset' || key === 'tvf.p2CutoffOffset') return clamp(64 + e * (63 / 48), 0, 127);
  if (NORM_01_KEYS.has(key)) return clamp(e * 127, 0, 127);
  if (key === 'drum.padPitch') return clamp(64 + e, 0, 127);
  if (key === 'drum.padAttack') return clamp((e / 100) * 127, 0, 127);
  if (key === 'p1.coarse' || key === 'p2.coarse') return clamp(64 + e, 0, 127);
  if (key === 'p1.fine' || key === 'p2.fine') return clamp(64 + e * (63 / 100), 0, 127);
  if (key === 'p1.pitchEnvDepth' || key === 'p2.pitchEnvDepth') return clamp(64 + e * (63 / 12), 0, 127);
  if (key === 'lfo.delay' || key === 'voice.portaTime') return clamp((e / 5000) * 127, 0, 127);
  return e;
}

export function convertRegistryJsonToEngine(raw) {
  const obj = parseStateObject(raw); if (!obj) return raw;
  const src = obj.params && typeof obj.params === 'object' ? obj.params : obj;
  const out = {}; if (obj.preset !== undefined) out.preset = obj.preset;
  for (const [k, val] of Object.entries(src)) {
    if (k === 'preset' || k === 'params' || k === ENGINE_STATE_MARKER) continue;
    if (typeof val === 'number' && Number.isFinite(val)) out[k] = registryToEngineValue(k, val);
  }
  return out;
}
