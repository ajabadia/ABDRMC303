import { createWebViewBridgeClient, detectHostKind } from '@abdsynths/shared/utils/WebViewBridgeClient.js';
import { createGestureTracker } from '@abdsynths/shared/components/paramGesture.js';
import { BaseWasmAudioBridge } from '@abdsynths/shared/utils/wasm/BaseWasmAudioBridge.js';
import { MC303_ALL_PARAM_SPECS } from '@abdsynths/shared/components/SynthEngines/Mc303/mc303Blocks.js';
import { MC303_FACTORY_PRESETS } from '@abdsynths/shared/components/SynthEngines/Mc303/mc303ParamSpecs.js';
import { encodeMc303ParamMidiMessages } from './mc303HardwareMidiOut.js';
import { createMc303BridgeState } from './mc303BridgeState.js';
import { createMc303MidiRouter } from './mc303BridgeMidi.js';
import { buildMc303ModeSysEx } from './mc303SysEx.js';
import {
  REGISTRY_KEYS, convertRegistryJsonToEngine, engineToRegistryValue, registryToEngineValue,
  splitEngineStateMarker, stampEngineState, wrapEngineParamForWasm, wrapEngineStateForWasm,
} from './mc303StateCodec.js';
import { createWasmArpRunner } from './mc303WasmArp.js';

export { buildMc303ModeSysEx, buildSoundModuleModeSysEx } from './mc303SysEx.js';
export { splitEngineStateMarker, stampEngineState } from './mc303StateCodec.js';

export function createMc303Bridge(options = {}) {
  const win = typeof window !== 'undefined' ? window : null;
  const hostKind = detectHostKind(win);
  const isNative = hostKind !== 'wasm';
  const stateCbs = new Set(), presetsCbs = new Set(), telCbs = new Set(), audioCbs = new Set(), midiCbs = new Set(), sysexCbs = new Set(), auditionTimers = new Set();
  const chordCfg = { enabled: false, intervals: [0] };
  let audioInitPromise = null;

  const wasmBridge = !isNative ? new BaseWasmAudioBridge({
    processorName: 'abd-universal-wasm-processor',
    workletUrls: ['/wasm/universalSynthWorklet.js', './wasm/universalSynthWorklet.js'],
    wasmUrls: ['/wasm/abdrmc303_dsp.wasm', './wasm/abdrmc303_dsp.wasm'],
  }) : null;
  const client = createWebViewBridgeClient({ wasmBridge });
  const rpc = async (method, args = {}) => (isNative && win?.__ABD_BRIDGE__?.call ? win.__ABD_BRIDGE__.call(method, args) : client?.call?.(method, args));

  const emitState = () => stateCbs.forEach((cb) => cb({ ...state, presetIndex: model.getPresetIndex(), presetName: model.getPresetName() }));
  const emitMidi = (dir) => midiCbs.forEach((cb) => cb(dir));
  const emitSysEx = (entry, log) => sysexCbs.forEach((cb) => cb(entry, log));
  const model = createMc303BridgeState({
    specs: MC303_ALL_PARAM_SPECS, initialPresets: MC303_FACTORY_PRESETS, rpc, isNative, wasmBridge,
    autoStart: options.autoStart, onState: (p) => stateCbs.forEach((cb) => cb(p)),
    onPresets: (list) => presetsCbs.forEach((cb) => cb(list)), onTelemetry: (tel) => telCbs.forEach((cb) => cb(tel)),
  });
  const state = model.state;
  const midi = createMc303MidiRouter({ onMidi: emitMidi, onSysEx: emitSysEx, isDrumMode: () => (state['mode.drum'] ?? 0) >= 0.5 });

  const sendRawNote = (n, on, v = 0) => {
    if (midi.getRouteMode() !== 'ext') {
      if (wasmBridge) wasmBridge.post({ type: on ? 'NOTE_ON' : 'NOTE_OFF', note: n, ...(on ? { velocity: v } : {}) });
      else void rpc(on ? 'noteOn' : 'noteOff', on ? { note: n, velocity: v } : { note: n });
    }
    midi.sendExternalMidi([(on ? 0x90 : 0x80) | ((midi.getTargetMidiChannel() - 1) & 0x0f), n, on ? Math.round(v * 127) : 0]);
    if (on) emitMidi('tx');
  };
  const wasmArp = !isNative ? createWasmArpRunner((n, v) => sendRawNote(n, true, v), (n) => sendRawNote(n, false)) : null;
  const expandChord = (n) => {
    if (!chordCfg.enabled || (state['mode.drum'] ?? 0) >= 0.5) return [n];
    const out = new Set();
    for (const iv of chordCfg.intervals) { const nn = n + Number(iv); if (nn >= 0 && nn <= 127) out.add(nn); }
    return out.size ? [...out] : [n];
  };
  if (!isNative && wasmBridge) {
    wasmBridge.onTelemetry?.((tel) => telCbs.forEach((cb) => cb(tel)));
    wasmBridge.onMessage?.((m) => { if (m?.type === 'STATE_JSON' && m.stateJson) model.applyStateJson(convertRegistryJsonToEngine(m.stateJson)); });
    wasmBridge.onReady?.(() => { wasmBridge.post({ type: 'GET_STATE_JSON' }); audioCbs.forEach((cb) => cb('ready', 'WASM')); });
  } else if (isNative) {
    client?.onMessage?.((ev) => {
      if ((ev?.type === 'onParamChanged' || ev?.type === 'onParameterChanged') && ev.payload?.key) {
        const k = String(ev.payload.key);
        if (Number.isFinite(Number(ev.payload.value))) { state[k] = registryToEngineValue(k, Number(ev.payload.value)); emitState(); }
      } else if (ev?.type === 'onStateRestored' && ev.payload) {
        model.applyStateJson(convertRegistryJsonToEngine(ev.payload));
      }
    });
  }

  const gestures = createGestureTracker({
    beginGesture: (key) => { if (isNative) client.beginGesture?.(key); },
    endGesture: (key) => { if (isNative) client.endGesture?.(key); },
  }, { win });

  return {
    hostKind, isNative, rpc, getRouteMode: midi.getRouteMode,
    setRouteMode(mode) { midi.setRouteMode(mode); emitState(); },
    setMidiOutPort: midi.setMidiOutPort, setHardwareDeviceId: midi.setHardwareDeviceId,
    setMidiChannel(ch) { midi.setMidiChannel(ch); if (isNative) void rpc('setMidiChannel', { channel: Math.max(0, Math.min(16, Math.round(Number(ch) || 0))) }); },
    getTargetMidiChannel: midi.getTargetMidiChannel, getSysExLog: midi.getSysExLog, clearSysExLog: midi.clearSysExLog,
    async initAudio() {
      if (!wasmBridge) { audioCbs.forEach((cb) => cb('ready', 'Native')); return true; }
      if (!audioInitPromise) {
        audioInitPromise = Promise.resolve(wasmBridge.initAudio?.()).then((ok) => {
          audioCbs.forEach((cb) => cb(ok ? 'ready' : 'error', ok ? 'WASM' : 'ERR'));
          if (!ok) audioInitPromise = null;
          return Boolean(ok);
        }).catch(() => { audioInitPromise = null; return false; });
      }
      return audioInitPromise;
    },
    listFactoryPresets: model.listFactoryPresets, getFactoryPresetMeta: model.getFactoryPresetMeta,
    getDrumPadLabel: model.getDrumPadLabel, getDrumKitNotes: model.getDrumKitNotes, getActiveDrumKitName: model.getActiveDrumKitName,
    refreshNativePresets: model.refreshNativePresets, refreshActiveDrumKit: model.refreshActiveDrumKit, startNativeSync: model.startNativeSync,
    onPresetsChange: (cb) => { presetsCbs.add(cb); return () => presetsCbs.delete(cb); },
    getPresetIndex: model.getPresetIndex, getPresetName: model.getPresetName, setPresetName: model.setPresetName, loadFactoryPreset: model.loadFactoryPreset,
    beginGesture: (key) => { if (REGISTRY_KEYS.has(key)) gestures.beginGesture(key); },
    endGesture: (key) => { if (REGISTRY_KEYS.has(key)) gestures.endGesture(key); },
    endAllGestures: () => gestures.endAllGestures(),
    setParam(key, value) {
      const num = Number(value);
      if (!Number.isFinite(num)) return;
      state[key] = num;
      if (wasmBridge) wasmBridge.post({ type: 'SET_STATE_JSON', stateJson: wrapEngineParamForWasm(key, num) });
      else {
        void rpc('setEngineParamByKey', { key, value: num });
        if (REGISTRY_KEYS.has(key)) client?.setParameter?.(key, engineToRegistryValue(key, num));
      }
      if (midi.getRouteMode() !== 'int') {
        for (const m of encodeMc303ParamMidiMessages(key, num, midi.getTargetMidiChannel(), midi.getHardwareDeviceId())) midi.sendExternalMidi(m);
      }
      emitState();
    },
    getParam: (key) => state[key],
    getState: () => ({ ...state, presetIndex: model.getPresetIndex(), presetName: model.getPresetName() }),
    getStateJson: () => (!isNative
      ? stampEngineState(JSON.stringify({ preset: model.getPresetIndex(), presetName: model.getPresetName(), params: state }))
      : rpc('getEngineStateJson', {}).then((res) => stampEngineState(typeof res === 'string' ? res : JSON.stringify(state)))),
    async setStateJson(stateJson) {
      if (wasmBridge) wasmBridge.post({ type: 'SET_STATE_JSON', stateJson: wrapEngineStateForWasm(stateJson) });
      else {
        const { engineStateJson, isEngineDomain } = splitEngineStateMarker(stateJson);
        await rpc(isEngineDomain ? 'setEngineStateJson' : 'setStateJson', { stateJson: engineStateJson });
      }
      emitState();
    },
    async getAudioMidiDevices() { return (win?.__ABD_BRIDGE__?.getAudioMidiDevices ? win.__ABD_BRIDGE__.getAudioMidiDevices() : rpc('getAudioMidiDevices', {})).catch(() => null); },
    async setAudioMidiSettings(cfg) { return win?.__ABD_BRIDGE__?.setAudioMidiSettings ? win.__ABD_BRIDGE__.setAudioMidiSettings(cfg) : rpc('setAudioMidiSettings', cfg); },
    noteOn(note, vel = 0.85) {
      const n = Math.max(0, Math.min(127, Number(note) || 0));
      const v = Math.max(0, Math.min(1, Number(vel) || 0.85));
      const useWasmArp = wasmArp?.isEnabled() && (state['mode.drum'] ?? 0) < 0.5;
      for (const nn of expandChord(n)) { if (useWasmArp) wasmArp.noteOn(nn); else sendRawNote(nn, true, v); }
    },
    noteOff(note) {
      const n = Math.max(0, Math.min(127, Number(note) || 0));
      const useWasmArp = wasmArp?.isEnabled() && (state['mode.drum'] ?? 0) < 0.5;
      for (const nn of expandChord(n)) { if (useWasmArp) wasmArp.noteOff(nn); else sendRawNote(nn, false); }
    },
    auditionNote(note, vel = 0.85, durMs = 180) {
      this.noteOn(note, vel);
      const id = setTimeout(() => { auditionTimers.delete(id); this.noteOff(note); }, durMs);
      auditionTimers.add(id);
    },
    allNotesOff() {
      wasmArp?.allNotesOff();
      if (wasmBridge) wasmBridge.post({ type: 'ALL_NOTES_OFF' });
      else void rpc('allNotesOff', {});
      midi.sendExternalMidi([0xb0 | ((midi.getTargetMidiChannel() - 1) & 0x0f), 123, 0]);
    },
    setPitchBend(v) {
      const v14 = Math.max(0, Math.min(16383, Math.round((Number(v) || 0) * 8191 + 8192)));
      if (wasmBridge) wasmBridge.post({ type: 'RAW_MIDI', bytes: [0xe0, v14 & 0x7f, (v14 >> 7) & 0x7f] });
      else void rpc('setPitchBend', { value: v });
    },
    setModWheel(v) {
      const val = Math.max(0, Math.min(127, Math.round((Number(v) || 0) * 127)));
      if (wasmBridge) wasmBridge.post({ type: 'RAW_MIDI', bytes: [0xb0, 1, val] });
      else void rpc('setModWheel', { value: v });
    },
    setSustainPedal(d) {
      if (wasmBridge) wasmBridge.post({ type: 'RAW_MIDI', bytes: [0xb0, 64, d ? 127 : 0] });
      else void rpc('setSustainPedal', { down: Boolean(d) });
    },
    setDiagnosticProbe(opts = {}) { if (wasmBridge) { if (opts.enabled) void this.initAudio(); wasmBridge.post({ type: 'SET_PROBE', ...opts }); return Promise.resolve({ ok: true }); } return rpc('setDiagnosticProbe', opts); },
    setArpConfig(cfg = {}) { if (!isNative) { wasmArp?.setConfig(cfg); return Promise.resolve({ ok: true }); } return rpc('setArpConfig', cfg); },
    setChordConfig(cfg = {}) {
      chordCfg.enabled = Boolean(cfg.enabled);
      chordCfg.intervals = Array.isArray(cfg.intervals) && cfg.intervals.length ? cfg.intervals.slice() : [0];
    },
    sendSoundModuleModeSysEx(devId = midi.getHardwareDeviceId()) { return midi.sendHardwareSysEx(buildMc303ModeSysEx('sound_module', devId)); },
    sendHardwareSysEx: midi.sendHardwareSysEx,
    recordSysEx: (dir, hex) => midi.pushSysEx(dir, hex),
    onStateChange: (cb) => { stateCbs.add(cb); return () => stateCbs.delete(cb); },
    onTelemetry: (cb) => { telCbs.add(cb); return () => telCbs.delete(cb); },
    onAudioStatus: (cb) => { audioCbs.add(cb); return () => audioCbs.delete(cb); },
    onMidiActivity: (cb) => { midiCbs.add(cb); return () => midiCbs.delete(cb); },
    onSysExTraffic: (cb) => { sysexCbs.add(cb); return () => sysexCbs.delete(cb); },
    destroy() {
      wasmArp?.allNotesOff();
      for (const id of auditionTimers) clearTimeout(id);
      auditionTimers.clear();
      gestures.destroy?.(); model.stop(); client?.destroy?.(); wasmBridge?.dispose?.();
    },
  };
}
