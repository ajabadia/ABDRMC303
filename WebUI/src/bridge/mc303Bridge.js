import { createWebViewBridgeClient, detectHostKind } from '@abdsynths/shared/utils/WebViewBridgeClient.js';
import { BaseWasmAudioBridge } from '@abdsynths/shared/utils/wasm/BaseWasmAudioBridge.js';
import { MC303_FACTORY_PRESETS, MC303_ALL_PARAM_SPECS } from '@abdsynths/shared/components/synth-engines';
import { encodeMc303ParamMidiMessages } from './mc303HardwareMidiOut.js';

function computeRolandChecksum(bytes) {
  let sum = 0;
  for (const b of bytes) sum += b & 0x7f;
  return (128 - (sum % 128)) & 0x7f;
}
export function buildMc303ModeSysEx(mode = 'sound_module', devId = 0x10) {
  const addrAndVal = [0x00, 0x40, 0x00, 0x7f, mode === 'groovebox' ? 0x01 : 0x00];
  return new Uint8Array([0xf0, 0x41, devId & 0x7f, 0x00, 0x03, 0x12, ...addrAndVal, computeRolandChecksum(addrAndVal), 0xf7]);
}
export const buildSoundModuleModeSysEx = (devId = 0x10) => buildMc303ModeSysEx('sound_module', devId);

export function createMc303Bridge() {
  const win = typeof window !== 'undefined' ? window : null;
  const hostKind = detectHostKind(win);
  const isNative = hostKind !== 'wasm';
  const state = {};
  for (const sp of MC303_ALL_PARAM_SPECS) state[sp.key] = sp.defaultValue ?? 0;

  let presetIndex = 0;
  let routeMode = 'int';
  let midiChannel = 1;
  let midiOutPort = null;
  let hwDeviceId = 0x10;
  const sysexLog = [];
  const stateCbs = new Set();
  const telCbs = new Set();
  const audioCbs = new Set();
  const midiCbs = new Set();
  const sysexCbs = new Set();

  const wasmBridge = !isNative ? new BaseWasmAudioBridge({
    processorName: 'mc303-wasm-processor',
    workletUrls: ['/wasm/mc303Worklet.js', './wasm/mc303Worklet.js'],
    wasmUrls: ['/wasm/abdrmc303_dsp.wasm', './wasm/abdrmc303_dsp.wasm'],
  }) : null;
  const client = createWebViewBridgeClient({ wasmBridge });

  const getPresetName = () => MC303_FACTORY_PRESETS[presetIndex]?.name || `Preset ${presetIndex + 1}`;
  const emitState = () => stateCbs.forEach((cb) => cb({ ...state, presetIndex, presetName: getPresetName() }));
  const emitMidi = (dir) => midiCbs.forEach((cb) => cb(dir));
  const pushSysEx = (dir, bytesOrHex) => {
    const hex = typeof bytesOrHex === 'string'
      ? bytesOrHex
      : Array.from(bytesOrHex).map((b) => b.toString(16).padStart(2, '0').toUpperCase()).join(' ');
    const entry = { ts: new Date().toLocaleTimeString(), dir, hex };
    sysexLog.unshift(entry);
    if (sysexLog.length > 80) sysexLog.length = 80;
    sysexCbs.forEach((cb) => cb(entry, sysexLog));
  };

  const rpc = async (method, args = {}) => {
    if (isNative && win?.__ABD_BRIDGE__?.call) return win.__ABD_BRIDGE__.call(method, args);
    return client?.call?.(method, args);
  };

  const isDrumMode = () => (state['mode.drum'] ?? 0) >= 0.5;
  const targetMidiChannel = () => ((routeMode === 'ext' || routeMode === 'both') && isDrumMode()) ? 10 : midiChannel;
  const applyStateJson = (raw) => {
    try {
      const obj = typeof raw === 'string' ? JSON.parse(raw) : raw;
      const src = obj?.params && typeof obj.params === 'object' ? obj.params : obj;
      if (!src || typeof src !== 'object') return;
      for (const [k, v] of Object.entries(src)) { if (k !== 'preset' && typeof v === 'number' && Number.isFinite(v)) state[k] = v; }
      if (Number.isFinite(Number(obj?.preset))) presetIndex = Number(obj.preset);
      emitState();
    } catch { /* ignore */ }
  };

  const sendExternalMidi = (bytes) => {
    if (routeMode === 'int' || !midiOutPort?.send) return;
    midiOutPort.send(bytes); emitMidi('tx');
    if (bytes[0] === 0xf0) pushSysEx('TX', bytes);
  };
  let pollTimer = null;
  if (isNative && typeof setInterval === 'function') {
    pollTimer = setInterval(async () => {
      try { const res = await rpc('getTelemetryJson', {}); const tel = typeof res === 'string' ? JSON.parse(res) : res; if (tel) telCbs.forEach((cb) => cb(tel)); } catch { /* ignore */ }
    }, 60);
  } else if (wasmBridge) {
    wasmBridge.onTelemetry?.((tel) => telCbs.forEach((cb) => cb(tel)));
    wasmBridge.onMessage?.((m) => { if (m?.type === 'STATE_JSON' && m.stateJson) applyStateJson(m.stateJson); });
    wasmBridge.onReady?.(() => { wasmBridge.post({ type: 'GET_STATE_JSON' }); audioCbs.forEach((cb) => cb('ready', 'WASM')); });
  }

  return {
    hostKind, isNative, rpc,
    getRouteMode: () => routeMode,
    setRouteMode(mode) { routeMode = ['int', 'ext', 'both'].includes(mode) ? mode : 'int'; emitState(); },
    setMidiOutPort(port) { midiOutPort = port || null; },
    setHardwareDeviceId(id) { if (Number.isFinite(Number(id))) hwDeviceId = Number(id) & 0x7f; },
    setMidiChannel(ch) { midiChannel = Math.max(1, Math.min(16, Number(ch) || 1)); },
    getTargetMidiChannel: targetMidiChannel,
    getSysExLog: () => sysexLog.slice(),
    clearSysExLog() { sysexLog.length = 0; sysexCbs.forEach((cb) => cb(null, [])); },
    async initAudio() {
      if (wasmBridge) {
        const ok = await wasmBridge.initAudio?.();
        audioCbs.forEach((cb) => cb(ok ? 'ready' : 'error', ok ? 'WASM' : 'ERR'));
      } else audioCbs.forEach((cb) => cb('ready', 'Native'));
    },
    listFactoryPresets: () => MC303_FACTORY_PRESETS.map((p) => p.name),
    getPresetIndex: () => presetIndex,
    getPresetName,
    async loadFactoryPreset(idx) {
      const clamped = Math.max(0, Math.min(MC303_FACTORY_PRESETS.length - 1, Number(idx) || 0));
      presetIndex = clamped;
      state['mode.drum'] = MC303_FACTORY_PRESETS[clamped]?.isDrum ? 1 : 0;
      if (wasmBridge) { wasmBridge.post({ type: 'RAW_MIDI', bytes: [0xc0, clamped & 0x7f] }); wasmBridge.post({ type: 'GET_STATE_JSON' }); }
      else applyStateJson(await rpc('loadFactoryPreset', { index: clamped }));
      emitState();
    },
    setParam(key, value) {
      const num = Number(value);
      if (!Number.isFinite(num)) return;
      state[key] = num;
      if (wasmBridge) wasmBridge.post({ type: 'SET_STATE_JSON', stateJson: JSON.stringify({ params: { [key]: num } }) });
      else void rpc('setParamByKey', { key, value: num });
      if (routeMode !== 'int') for (const m of encodeMc303ParamMidiMessages(key, num, targetMidiChannel(), hwDeviceId)) sendExternalMidi(m);
      emitState();
    },
    getParam: (key) => state[key],
    getState: () => ({ ...state, presetIndex, presetName: getPresetName() }),
    async getStateJson() {
      const res = await rpc('getStateJson', {});
      return typeof res === 'string' ? res : JSON.stringify(state);
    },
    async setStateJson(stateJson) {
      if (wasmBridge) wasmBridge.post({ type: 'SET_STATE_JSON', stateJson });
      else await rpc('setStateJson', { stateJson });
      emitState();
    },
    noteOn(note, vel = 0.85) {
      const n = Math.max(0, Math.min(127, Number(note) || 0));
      const v = Math.max(0, Math.min(1, Number(vel) || 0.85));
      if (routeMode !== 'ext') {
        if (wasmBridge) wasmBridge.post({ type: 'NOTE_ON', note: n, velocity: v });
        else void rpc('noteOn', { note: n, velocity: v });
      }
      sendExternalMidi([0x90 | ((targetMidiChannel() - 1) & 0x0f), n, Math.round(v * 127)]);
      emitMidi('tx');
    },
    noteOff(note) {
      const n = Math.max(0, Math.min(127, Number(note) || 0));
      if (routeMode !== 'ext') {
        if (wasmBridge) wasmBridge.post({ type: 'NOTE_OFF', note: n });
        else void rpc('noteOff', { note: n });
      }
      sendExternalMidi([0x80 | ((targetMidiChannel() - 1) & 0x0f), n, 0]);
    },
    auditionNote(note, vel = 0.85, durMs = 180) {
      this.noteOn(note, vel);
      setTimeout(() => this.noteOff(note), durMs);
    },
    allNotesOff() {
      if (wasmBridge) wasmBridge.post({ type: 'ALL_NOTES_OFF' });
      else void rpc('allNotesOff', {});
      sendExternalMidi([0xb0 | ((targetMidiChannel() - 1) & 0x0f), 123, 0]);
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
    setDiagnosticProbe(opts = {}) {
      if (wasmBridge) { if (opts.enabled) void this.initAudio(); wasmBridge.post({ type: 'SET_PROBE', ...opts }); return Promise.resolve({ ok: true }); }
      return rpc('setDiagnosticProbe', opts);
    },
    sendSoundModuleModeSysEx(devId = hwDeviceId) { return this.sendHardwareSysEx(buildMc303ModeSysEx('sound_module', devId)); },
    sendHardwareSysEx(bytes) {
      const msg = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
      pushSysEx('TX', msg);
      if (midiOutPort?.send) midiOutPort.send(msg);
      emitMidi('tx');
      return msg;
    },
    recordSysEx: (dir, hex) => pushSysEx(dir, hex),
    onStateChange: (cb) => { stateCbs.add(cb); return () => stateCbs.delete(cb); },
    onTelemetry: (cb) => { telCbs.add(cb); return () => telCbs.delete(cb); },
    onAudioStatus: (cb) => { audioCbs.add(cb); return () => audioCbs.delete(cb); },
    onMidiActivity: (cb) => { midiCbs.add(cb); return () => midiCbs.delete(cb); },
    onSysExTraffic: (cb) => { sysexCbs.add(cb); return () => sysexCbs.delete(cb); },
    destroy() { if (pollTimer) clearInterval(pollTimer); client?.destroy?.(); wasmBridge?.dispose?.(); },
  };
}
