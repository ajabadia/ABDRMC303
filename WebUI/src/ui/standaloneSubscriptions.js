export function bindMc303StandaloneSubscriptions({ bridge, hud, topLcd, getPanel, blockDrawer, toolsModals, hwDiscovery, onHardwareChange, onDrumModeChange }) {
  let rafId = 0;
  let pendingTel = null;
  let lastDrum = null;
  const unsubs = [
    hwDiscovery.onStatus((st) => { hud.setHardwareStatus(st); hud.setHardwareMode(st.hardwareMode); onHardwareChange?.(Boolean(st?.connected && (st?.outPortIndex > 0 || st?.portName))); }),
    bridge.onStateChange?.(() => {
      topLcd?.sync(); getPanel()?.syncFromBridge?.(); blockDrawer.sync(); toolsModals.syncPads?.();
      const d = (bridge.getParam?.('mode.drum') ?? 0) >= 0.5;
      if (d !== lastDrum) { lastDrum = d; onDrumModeChange?.(d); }
    }),
    bridge.onPresetsChange?.(() => { getPanel()?.refreshBrowser?.(); topLcd?.sync(); }),
    bridge.onAudioStatus?.((st, d) => hud.setAudioStatus(st, d)),
    bridge.onMidiActivity?.(() => hud.pulseMidi()),
    bridge.onTelemetry?.((tel) => {
      hud.voicesPill.setValue(`${tel.activeVoices ?? 0}/28`);
      const mask = Number(tel.voiceMask) || 0;
      getPanel()?.voiceLedsApi?.setStates?.(Array.from({ length: 28 }, (_, i) => ((mask >>> i) & 1) !== 0));
      pendingTel = tel;
      if (!rafId && typeof requestAnimationFrame === 'function') rafId = requestAnimationFrame(() => {
        rafId = 0;
        if (pendingTel) hud.vuMeter.setLevels(pendingTel.peakL ?? 0, pendingTel.peakR ?? 0);
      });
    }),
  ];

  let unlockCleanup = null;
  if (!bridge.isNative && typeof window !== 'undefined') {
    const onFirstGesture = () => {
      unlockCleanup?.();
      void bridge.initAudio?.();
    };
    window.addEventListener('pointerdown', onFirstGesture, { passive: true });
    window.addEventListener('keydown', onFirstGesture, { passive: true });
    unlockCleanup = () => {
      window.removeEventListener('pointerdown', onFirstGesture);
      window.removeEventListener('keydown', onFirstGesture);
      unlockCleanup = null;
    };
  }

  if (typeof navigator !== 'undefined' && typeof navigator.requestMIDIAccess === 'function') void hwDiscovery.scan(260);
  return () => {
    unlockCleanup?.();
    if (rafId && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(rafId);
    rafId = 0; pendingTel = null;
    unsubs.forEach((u) => u?.());
  };
}