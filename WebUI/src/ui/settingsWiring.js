import { createGlobalSettingsModal } from '@abdsynths/shared/components/AudioMidiSettings/GlobalSettingsModal.js';
import { createWorkspaceStorageDriver } from '@abdsynths/shared/utils/BanksStorage/index.js';

export function createMc303SettingsController(bridge, hooks = {}) {
  const storageDriver = createWorkspaceStorageDriver({});
  let destroyed = false;
  let cachedMidi = { isStandalone: true, inputs: [], outputs: [] };
  let cachedAudio = {
    isStandalone: Boolean(bridge.isNative),
    audioDevices: [],
    currentAudioDevice: 0,
    sampleRates: [44100, 48000],
    currentSampleRate: 48000,
    bufferSizes: [128, 256, 512],
    currentBufferSize: 128,
  };
  let enabledInputs = new Set();
  let boundWebMidiInputs = [];
  const prevOpenAudioMidi = (typeof window !== 'undefined' && window.__ABD_BRIDGE__) ? window.__ABD_BRIDGE__.openAudioMidiSettings : undefined;

  function clearWebMidiListeners() {
    boundWebMidiInputs.forEach((inp) => { try { inp.onmidimessage = null; } catch { /* ignore */ } });
    boundWebMidiInputs = [];
  }

  async function refreshWebMidi() {
    if (destroyed || typeof navigator === 'undefined' || typeof navigator.requestMIDIAccess !== 'function') return;
    try {
      clearWebMidiListeners();
      const access = await navigator.requestMIDIAccess({ sysex: true });
      if (destroyed) return;
      const inputs = Array.from(access.inputs?.values?.() ?? []);
      const outputs = Array.from(access.outputs?.values?.() ?? []);
      if (enabledInputs.size === 0) inputs.forEach((p) => enabledInputs.add(p.name));
      inputs.forEach((inp) => {
        inp.onmidimessage = (ev) => {
          if (!enabledInputs.has(inp.name) || !ev?.data?.length) return;
          if (hooks.onMidiIn?.(ev.data, inp) === true) return;
          const [st, d1 = 0, d2 = 0] = ev.data;
          if (st === 0xf0) {
            bridge.recordSysEx?.('RX', Array.from(ev.data, (b) => b.toString(16).padStart(2, '0').toUpperCase()).join(' '));
            return;
          }
          const cmd = st & 0xf0;
          if (cmd === 0x90 && d2 > 0) bridge.noteOn?.(d1, d2 / 127);
          else if (cmd === 0x80 || (cmd === 0x90 && d2 === 0)) bridge.noteOff?.(d1);
          else if (cmd === 0xb0) {
            if (d1 === 1) bridge.setModWheel?.(d2 / 127);
            else if (d1 === 64) bridge.setSustainPedal?.(d2 >= 64);
            else if (d1 === 120 || d1 === 123) bridge.allNotesOff?.();
          } else if (cmd === 0xe0) bridge.setPitchBend?.((((d2 << 7) | d1) - 8192) / 8192);
          else if (cmd === 0xc0) void bridge.loadFactoryPreset?.(d1);
        };
        boundWebMidiInputs.push(inp);
      });
      const preferredOut = outputs.find((o) => /mc-?303/i.test(o.name || '')) || (!hooks.isHardwareConnected?.() ? outputs[0] : null);
      if (preferredOut) bridge.setMidiOutPort?.(preferredOut);
      cachedMidi = {
        isStandalone: true,
        inputs: inputs.map((p) => ({ id: p.id || p.name, name: p.name, enabled: enabledInputs.has(p.name) })),
        outputs: outputs.map((p) => ({ id: p.id || p.name, name: p.name, enabled: true })),
      };
    } catch { /* ignore */ }
  }

  const modal = createGlobalSettingsModal({
    id: 'mc303-settings-modal',
    initialState: {
      locale: hooks.getLocale?.() || 'es',
      colorScheme: hooks.getPolarity?.() || 'dark',
      themeFamily: hooks.getFamily?.() || 'mc303',
    },
    isNative: () => Boolean(bridge.isNative),
    sections: { workingDir: false, banksRoot: true },
    getBanksRootDir: () => storageDriver.getConfig?.(),
    pickBanksRootDir: async () => {
      const res = await storageDriver.pickBanksRootDir?.();
      if (res?.configured && res?.banksRootDir && res?.exists !== false) {
        await bridge.rpc?.('bootstrapWorkspace', {}).catch(() => {});
        await bridge.refreshNativePresets?.().catch(() => {});
        await bridge.refreshActiveDrumKit?.().catch(() => {});
      }
      return res;
    },
    getSampleRate: () => cachedAudio.currentSampleRate,
    getAudioConfig: () => ({ ...cachedAudio }),
    getMidiDevices: () => cachedMidi,
    onLocaleChange: (loc) => hooks.onLocaleChange?.(loc),
    onSchemeChange: (sch) => hooks.onSchemeChange?.(sch),
    onThemeFamilyChange: (fam) => hooks.onThemeFamilyChange?.(fam),
    onAudioConfigChange: (cfg = {}) => {
      if (cfg.audioDevice !== undefined) cachedAudio.currentAudioDevice = cfg.audioDevice;
      if (Number.isFinite(cfg.sampleRate)) cachedAudio.currentSampleRate = cfg.sampleRate;
      if (Number.isFinite(cfg.bufferSize)) cachedAudio.currentBufferSize = cfg.bufferSize;
      void bridge.setAudioMidiSettings?.({
        audioDeviceIndex: Number(cachedAudio.currentAudioDevice) || 0,
        audioDevice: cachedAudio.currentAudioDevice,
        sampleRate: cachedAudio.currentSampleRate,
        bufferSize: cachedAudio.currentBufferSize,
        enabledMidiInputs: Array.from(enabledInputs),
      });
      modal.render?.();
    },
    onSelectMidiInput: (portId) => {
      const t = cachedMidi.inputs.find((p) => p.id === portId || p.name === portId);
      if (t) {
        if (enabledInputs.has(t.name)) enabledInputs.delete(t.name);
        else enabledInputs.add(t.name);
        cachedMidi.inputs = cachedMidi.inputs.map((p) => ({ ...p, enabled: enabledInputs.has(p.name) }));
        void bridge.setAudioMidiSettings?.({
          audioDeviceIndex: Number(cachedAudio.currentAudioDevice) || 0, audioDevice: cachedAudio.currentAudioDevice,
          sampleRate: cachedAudio.currentSampleRate, bufferSize: cachedAudio.currentBufferSize,
          enabledMidiInputs: Array.from(enabledInputs),
        });
        modal.render?.();
      }
    },
    onRefreshMidi: () => { void refreshWebMidi().then(() => modal.render?.()); },
  });

  async function refreshNativeDevices() {
    if (destroyed) return;
    const dev = await bridge.getAudioMidiDevices?.().catch(() => null);
    if (!dev || destroyed) return;
    const devices = Array.isArray(dev.audioDevices) ? dev.audioDevices : [];
    const defIdx = devices.find((d) => d.isDefault)?.index ?? devices[0]?.index ?? 0;
    const curDev = Number.isFinite(Number(dev.currentAudioDevice)) && Number(dev.currentAudioDevice) >= 0 ? Number(dev.currentAudioDevice) : defIdx;
    cachedAudio = {
      isStandalone: dev.isStandalone !== false,
      audioDevices: devices,
      currentAudioDevice: curDev,
      sampleRates: Array.isArray(dev.sampleRates) && dev.sampleRates.length ? dev.sampleRates : cachedAudio.sampleRates,
      currentSampleRate: Number.isFinite(Number(dev.currentSampleRate)) ? Number(dev.currentSampleRate) : cachedAudio.currentSampleRate,
      bufferSizes: Array.isArray(dev.bufferSizes) && dev.bufferSizes.length ? dev.bufferSizes : cachedAudio.bufferSizes,
      currentBufferSize: Number.isFinite(Number(dev.currentBufferSize)) ? Number(dev.currentBufferSize) : cachedAudio.currentBufferSize,
    };
    const ports = Array.isArray(dev.midiInputs) ? dev.midiInputs : [];
    const enabled = Array.isArray(dev.enabledMidiInputs) ? dev.enabledMidiInputs : [];
    if (ports.length > 0) {
      enabledInputs = new Set(enabled.length ? enabled : ports.filter((p) => p.enabled !== false).map((p) => String(p.name || '')));
      cachedMidi = {
        isStandalone: dev.isStandalone !== false,
        inputs: ports.map((p) => ({
          id: String(p.name || p.index),
          name: String(p.name || `MIDI In ${p.index}`),
          enabled: enabledInputs.has(String(p.name || '')),
        })),
        outputs: cachedMidi.outputs || [],
      };
    }
  }

  async function open() {
    if (destroyed || modal.getDialogShell?.()?.isOpen?.()) return;
    await refreshNativeDevices();
    if (destroyed) return;
    if (!bridge.isNative || cachedMidi.inputs.length === 0) await refreshWebMidi();
    if (destroyed) return;
    modal.syncFromHost?.({
      locale: hooks.getLocale?.() || 'es',
      colorScheme: hooks.getPolarity?.() || 'dark',
      themeFamily: hooks.getFamily?.() || 'mc303',
    });
    modal.open();
  }

  if (typeof window !== 'undefined' && window.__ABD_BRIDGE__) {
    window.__ABD_BRIDGE__.openAudioMidiSettings = () => { void open(); };
    document.getElementById('abd-standalone-am-btn')?.remove();
  }

  return {
    open,
    sync: (p) => { if (!destroyed) modal.syncFromHost?.(p); },
    destroy: () => {
      if (destroyed) return;
      destroyed = true;
      clearWebMidiListeners();
      if (typeof window !== 'undefined' && window.__ABD_BRIDGE__) {
        if (prevOpenAudioMidi !== undefined) window.__ABD_BRIDGE__.openAudioMidiSettings = prevOpenAudioMidi;
        else delete window.__ABD_BRIDGE__.openAudioMidiSettings;
      }
      modal.destroy?.();
    },
  };
}
