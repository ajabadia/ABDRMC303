import '@abdsynths/shared/components/PerformanceDeck/performanceDeck.css';
import { PerformanceDeck } from '@abdsynths/shared/components/PerformanceDeck/performanceDeck.js';
import { resolvePerformanceMap } from '@abdsynths/shared/components/performance-map';
import { createDiagnosticProbeModal } from '@abdsynths/shared/diagnostic-probe';
import { LiveSysExInspector } from '@abdsynths/shared/components/live-sysex-inspector';
import { getParameterSpec } from '@abdsynths/shared/contracts/parameter-catalog';
import { MC303_ALL_PARAM_SPECS } from '@abdsynths/shared/components/SynthEngines/Mc303/mc303Blocks.js';
import { kitNormToRaw, kitSpecToNorm } from '@abdsynths/shared/components/unit-kit';
import { getLocale, t } from '../i18n/index.js';

const SPEC_BY_KEY = new Map(MC303_ALL_PARAM_SPECS.map((s) => [s.key, s]));

function hexToBytes(hex = '') {
  const parts = String(hex).trim().split(/\s+/).filter(Boolean);
  return new Uint8Array(parts.map((h) => Number.parseInt(h, 16) & 0xff));
}

export function createMc303ToolsModals(bridge) {
  let probeModal = null;
  let sysexInspector = null;
  let perfDeck = null;
  let perfMap = null;
  let unsubPerf = null;
  let unsubSysEx = null;

  function openDiagnosticProbe() {
    if (!probeModal) {
      probeModal = createDiagnosticProbeModal({
        locale: getLocale(),
        modal: false,
        selectionMode: 'single',
        destinations: [{ id: 1, label: 'Post Master (440 Hz)', hint: 'RT signal injection' }],
        initialVolume: 0.25,
        frequencyHz: 440,
        onChange: (p) => {
          void bridge.setDiagnosticProbe?.({
            enabled: p.enabledIds.length > 0, freqHz: p.frequencyHz, level: p.volume, waveform: p.waveform,
          });
        },
        onClose: (p) => {
          if (p?.enabledIds?.length) probeModal?.disableAll?.();
          void bridge.setDiagnosticProbe?.({ enabled: false });
        },
      });
    }
    probeModal.open({ locale: getLocale() });
  }

  function ensureSysExInspector() {
    if (sysexInspector) return sysexInspector;
    sysexInspector = new LiveSysExInspector({ title: t('modals.sysexTitle'), floating: true });
    sysexInspector.hide();
    const log = bridge.getSysExLog?.() || [];
    if (log.length) sysexInspector.updateBuffer(hexToBytes(log[log.length - 1].hex));
    unsubSysEx = bridge.onSysExTraffic?.((entry) => {
      if (entry?.hex) sysexInspector?.updateBuffer(hexToBytes(entry.hex));
    }) || null;
    return sysexInspector;
  }

  function openSysExInspector() { ensureSysExInspector().show(); }

  const onKeyDown = (e) => {
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'i') {
      e.preventDefault();
      ensureSysExInspector().toggle();
    }
  };
  if (typeof window !== 'undefined') window.addEventListener('keydown', onKeyDown);

  function collectNormValues() {
    const out = {};
    for (const [key, sp] of SPEC_BY_KEY.entries()) {
      out[key] = kitSpecToNorm(sp, bridge.getParam?.(key) ?? sp.defaultValue ?? 0);
    }
    return out;
  }

  function openPerfDeck() {
    const spec = getParameterSpec('mc303_synth');
    if (!perfDeck) {
      perfMap = resolvePerformanceMap(spec);
      perfDeck = new PerformanceDeck(document.body, {
        layout: 'modeless',
        inlineEdit: true,
        hasPinToggle: true,
        onParamChange: (paramId, norm01) => {
          const sp = SPEC_BY_KEY.get(paramId);
          bridge.beginGesture?.(paramId);
          bridge.setParam?.(paramId, sp ? kitNormToRaw(sp, norm01) : norm01);
          bridge.endGesture?.(paramId);
        },
        onMapChange: (nextMap) => { perfMap = nextMap; },
      });
      unsubPerf = bridge.onStateChange?.(() => { if (perfDeck?.isOpen) perfDeck.setValues?.(collectNormValues()); });
    }
    perfDeck.setEngineContext({
      badge: 'MC-303', title: bridge.getPresetName?.() || 'ABDRMC-303',
      accentColorVar: 'var(--color-accent)', spec, map: perfMap, values: collectNormValues(),
    });
    perfDeck.open();
  }

  return {
    openDiagnosticProbe, openSysExInspector, openPerfDeck,
    setLocale(nextLoc) { probeModal?.setLocale?.(nextLoc); },
    destroy() {
      if (typeof window !== 'undefined') window.removeEventListener('keydown', onKeyDown);
      unsubPerf?.(); unsubSysEx?.();
      probeModal?.destroy?.(); sysexInspector?.destroy?.(); perfDeck?.destroy?.();
    },
  };
}
