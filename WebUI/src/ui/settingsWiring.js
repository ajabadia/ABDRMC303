import { createGlobalSettingsModal } from '@abdsynths/shared/components';

export function createMc303SettingsController(bridge, hooks = {}) {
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

  async function refreshWebMidi() {
    if (typeof navigator === 'undefined' || typeof navigator.requestMIDIAccess !== 'function') return;
    try {
      const access = await navigator.requestMIDIAccess({ sysex: true });
      const inputs = Array.from(access.inputs?.values?.() ?? []);
      const outputs = Array.from(access.outputs?.values?.() ?? []);
      if (enabledInputs.size === 0) inputs.forEach((p) => enabledInputs.add(p.name));
      inputs.forEach((inp) => {
        inp.onmidimessage = (ev) => {
          if (!enabledInputs.has(inp.name) || !ev?.data?.length) return;
          const [st, d1 = 0, d2 = 0] = ev.data;
          const cmd = st & 0xf0;
          if (cmd === 0x90 && d2 > 0) bridge.noteOn?.(d1, d2 / 127);
          else if (cmd === 0x80 || (cmd === 0x90 && d2 === 0)) bridge.noteOff?.(d1);
        };
      });
      if (outputs[0]) bridge.setMidiOutPort?.(outputs[0]);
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
    getSampleRate: () => cachedAudio.currentSampleRate,
    getAudioConfig: () => ({ ...cachedAudio }),
    getMidiDevices: () => cachedMidi,
    onLocaleChange: (loc) => hooks.onLocaleChange?.(loc),
    onSchemeChange: (sch) => hooks.onSchemeChange?.(sch),
    onThemeFamilyChange: (fam) => hooks.onThemeFamilyChange?.(fam),
    onSelectMidiInput: (portId) => {
      const t = cachedMidi.inputs.find((p) => p.id === portId || p.name === portId);
      if (t) {
        if (enabledInputs.has(t.name)) enabledInputs.delete(t.name);
        else enabledInputs.add(t.name);
        cachedMidi.inputs = cachedMidi.inputs.map((p) => ({ ...p, enabled: enabledInputs.has(p.name) }));
        modal.render?.();
      }
    },
    onRefreshMidi: () => { void refreshWebMidi().then(() => modal.render?.()); },
  });

  async function open() {
    if (typeof window !== 'undefined' && typeof window.__ABD_BRIDGE__?.openAudioMidiSettings === 'function') {
      window.__ABD_BRIDGE__.openAudioMidiSettings();
      return;
    }
    await refreshWebMidi();
    modal.syncFromHost?.({
      locale: hooks.getLocale?.() || 'es',
      colorScheme: hooks.getPolarity?.() || 'dark',
      themeFamily: hooks.getFamily?.() || 'mc303',
    });
    modal.open();
  }

  return { open, sync: (p) => modal.syncFromHost?.(p), destroy: () => modal.destroy?.() };
}
