import { parseRpcResult as parse, parsePresetList } from './rpcResult.js';

export function createMc303BridgeState({ specs, initialPresets, rpc, isNative, wasmBridge, autoStart, onState, onPresets, onTelemetry }) {
  const state = {};
  for (const sp of specs) state[sp.key] = sp.defaultValue ?? 0;
  let presetIndex = 0;
  let customPresetName = '';
  let factoryPresets = initialPresets.slice();
  let activeDrumKit = { kitName: '', slotsByNote: new Map(), notes: [] };
  let pollTimer = null;

  const getPresetName = () => customPresetName || factoryPresets[presetIndex]?.name || `Preset ${presetIndex + 1}`;
  const setPresetName = (name) => { customPresetName = String(name || '').trim(); emitState(); };
  const emitState = () => onState({ ...state, presetIndex, presetName: getPresetName() });
  const emitPresets = () => onPresets(factoryPresets);

  const applyStateJson = (raw) => {
    try {
      const obj = parse(raw);
      const src = obj?.params && typeof obj.params === 'object' ? obj.params : obj;
      if (!src || typeof src !== 'object') return;
      for (const key of Object.keys(state)) {
        if (/^drum\.\d+\./.test(key) && !(key in src)) delete state[key];
      }
      for (const [k, v] of Object.entries(src)) { if (k !== 'preset' && typeof v === 'number' && Number.isFinite(v)) state[k] = v; }
      if (Number.isFinite(Number(obj?.preset))) presetIndex = Number(obj.preset);
      emitState();
    } catch { /* ignore */ }
  };

  const refreshActiveDrumKit = async () => {
    if (!isNative) return;
    try {
      const obj = parse(await rpc('getActiveDrumKitMeta', {}));
      const map = new Map();
      const notes = [];
      for (const s of (Array.isArray(obj?.slots) ? obj.slots : [])) {
        const n = Number(s?.note);
        if (!Number.isFinite(n)) continue;
        map.set(n, String(s.name || `#${n}`));
        notes.push(n);
      }
      activeDrumKit = { kitName: String(obj?.kitName || ''), slotsByNote: map, notes };
      emitState();
    } catch { /* ignore */ }
  };

  const refreshNativePresets = async () => {
    if (!isNative) return;
    try {
      const list = parsePresetList(await rpc('getFactoryPresets', {}));
      if (list.length > 0) {
        factoryPresets = list;
        emitPresets();
        emitState();
      }
    } catch { /* ignore */ }
  };

  const startNativeSync = () => {
    if (!isNative || pollTimer || typeof setInterval !== 'function') return;
    void refreshNativePresets();
    pollTimer = setInterval(async () => {
      try {
        const tel = parse(await rpc('getTelemetryJson', {}));
        if (tel) onTelemetry(tel);
      } catch { /* ignore */ }
    }, 60);
  };

  if (isNative && autoStart !== false) startNativeSync();

  const loadFactoryPreset = async (idx) => {
    const clamped = Math.max(0, Math.min(factoryPresets.length - 1, Number(idx) || 0));
    presetIndex = clamped;
    customPresetName = '';
    const isDrum = Boolean(factoryPresets[clamped]?.isDrum);
    state['mode.drum'] = isDrum ? 1 : 0;
    if (wasmBridge) {
      wasmBridge.post({ type: 'RAW_MIDI', bytes: [0xc0, clamped & 0x7f] });
      wasmBridge.post({ type: 'GET_STATE_JSON' });
    } else {
      await rpc('loadFactoryPreset', { index: clamped });
      applyStateJson(await rpc('getEngineStateJson', {}));
      if (isDrum) await refreshActiveDrumKit();
      else activeDrumKit = { kitName: '', slotsByNote: new Map(), notes: [] };
    }
    emitState();
  };

  const stop = () => {
    if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
  };

  return {
    state,
    getPresetIndex: () => presetIndex,
    getPresetName,
    setPresetName,
    getFactoryPresetMeta: () => factoryPresets.slice(),
    listFactoryPresets: () => factoryPresets.map((p) => p.name),
    getDrumPadLabel: (note) => activeDrumKit.slotsByNote.get(Number(note)) || null,
    getDrumKitNotes: () => (activeDrumKit.notes.length ? activeDrumKit.notes.slice() : null),
    getActiveDrumKitName: () => activeDrumKit.kitName || '',
    applyStateJson, refreshNativePresets, refreshActiveDrumKit, startNativeSync,
    loadFactoryPreset, stop,
  };
}
