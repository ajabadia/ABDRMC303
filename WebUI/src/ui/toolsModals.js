import '@abdsynths/shared/components/PerformanceDeck/performanceDeck.css';
import { PerformanceDeck, createModalDialog } from '@abdsynths/shared/components';
import { resolvePerformanceMap } from '@abdsynths/shared/components/performance-map';
import { getParameterSpec } from '@abdsynths/shared/contracts/parameter-catalog';
import { MC303_ALL_PARAM_SPECS } from '@abdsynths/shared/components/synth-engines';
import { kitNormToRaw, kitSpecToNorm } from '@abdsynths/shared/components/unit-kit';
import { t } from '../i18n/index.js';

const SPEC_BY_KEY = new Map(MC303_ALL_PARAM_SPECS.map((s) => [s.key, s]));

export function createMc303ToolsModals(bridge) {
  let probeDialog = null;
  let sysexDialog = null;
  let perfDeck = null;
  let perfMap = null;
  let unsubPerf = null;
  let unsubSysEx = null;

  function openDiagnosticProbe() {
    if (!probeDialog) {
      probeDialog = createModalDialog({ id: 'mc303-probe-dialog', badge: 'PROBE', title: t('modals.probeTitle'), closeLabel: t('modals.close') });
      const body = document.createElement('div');
      body.className = 'mc303-modal-grid';
      let enabled = false; let freqHz = 440; let level = 0.25; let waveform = 0;
      const toggle = document.createElement('button');
      toggle.type = 'button'; toggle.className = 'abd-engine-btn';
      const wfGroup = document.createElement('div');
      wfGroup.className = 'mc303-route-group'; wfGroup.setAttribute('role', 'group'); wfGroup.setAttribute('aria-label', 'Waveform');
      const wfBtns = ['Sine', 'Saw', 'WhiteNoise', 'Impulse 1Hz'].map((name, idx) => {
        const b = document.createElement('button');
        b.type = 'button'; b.className = 'mc303-route-btn'; b.textContent = name;
        b.addEventListener('click', () => { waveform = idx; sync(); });
        wfGroup.appendChild(b);
        return b;
      });
      const freqIn = document.createElement('input');
      freqIn.type = 'number'; freqIn.min = '20'; freqIn.max = '20000'; freqIn.value = '440'; freqIn.setAttribute('aria-label', 'Frequency Hz');
      freqIn.addEventListener('change', () => { freqHz = Math.max(20, Math.min(20000, Number(freqIn.value) || 440)); sync(); });
      const lvlWrap = document.createElement('label');
      lvlWrap.className = 'mc303-perf-row';
      const lvlVal = document.createElement('span');
      const lvlSl = document.createElement('input');
      lvlSl.type = 'range'; lvlSl.min = '0'; lvlSl.max = '1'; lvlSl.step = '0.01'; lvlSl.value = '0.25';
      lvlSl.addEventListener('input', () => { level = Number(lvlSl.value) || 0; sync(); });
      lvlWrap.append(document.createTextNode('Level'), lvlSl, lvlVal);
      const sync = () => {
        toggle.textContent = `${t('modals.probeEnable')}: ${enabled ? 'ON' : 'OFF'}`;
        toggle.setAttribute('aria-pressed', String(enabled));
        wfBtns.forEach((b, i) => b.setAttribute('aria-pressed', String(i === waveform)));
        lvlVal.textContent = `${Math.round(level * 100)}%`;
        void bridge.setDiagnosticProbe?.({ enabled, freqHz, level, waveform });
      };
      toggle.addEventListener('click', () => { enabled = !enabled; sync(); });
      body.append(toggle, wfGroup, freqIn, lvlWrap);
      probeDialog.body.appendChild(body);
      sync();
    }
    probeDialog.open();
  }

  function openSysExInspector() {
    if (!sysexDialog) {
      sysexDialog = createModalDialog({ id: 'mc303-sysex-dialog', badge: 'SYSEX', title: t('modals.sysexTitle'), closeLabel: t('modals.close') });
      const bar = document.createElement('div');
      bar.className = 'mc303-lcd-actions';
      const sendBtn = document.createElement('button');
      sendBtn.type = 'button'; sendBtn.className = 'abd-engine-btn'; sendBtn.textContent = t('modals.sysexSendMode');
      sendBtn.addEventListener('click', () => { bridge.sendSoundModuleModeSysEx?.(); });
      const clrBtn = document.createElement('button');
      clrBtn.type = 'button'; clrBtn.className = 'abd-engine-btn'; clrBtn.textContent = t('modals.sysexClear');
      clrBtn.addEventListener('click', () => { bridge.clearSysExLog?.(); });
      bar.append(sendBtn, clrBtn);
      const logEl = document.createElement('pre');
      logEl.className = 'mc303-sysex-log';
      const render = (entries = bridge.getSysExLog?.() || []) => {
        logEl.textContent = entries.map((e) => `[${e.ts}] ${e.dir}: ${e.hex}`).join('\n') || '---';
      };
      unsubSysEx = bridge.onSysExTraffic?.((_entry, all) => render(all)) || null;
      render();
      sysexDialog.body.append(bar, logEl);
    }
    sysexDialog.open();
  }

  function collectNormValues() {
    const out = {};
    for (const [key, sp] of SPEC_BY_KEY.entries()) {
      const raw = bridge.getParam?.(key) ?? sp.defaultValue ?? 0;
      out[key] = kitSpecToNorm(sp, raw);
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
          if (sp) bridge.setParam?.(paramId, kitNormToRaw(sp, norm01));
          else bridge.setParam?.(paramId, norm01);
        },
        onMapChange: (nextMap) => { perfMap = nextMap; },
      });
      unsubPerf = bridge.onStateChange?.(() => {
        if (perfDeck?.isOpen) perfDeck.setValues?.(collectNormValues());
      });
    }
    perfDeck.setEngineContext({
      badge: 'MC-303',
      title: bridge.getPresetName?.() || 'ABDRMC-303',
      accentColorVar: 'var(--color-accent)',
      spec,
      map: perfMap,
      values: collectNormValues(),
    });
    perfDeck.open();
  }

  return {
    openDiagnosticProbe, openSysExInspector, openPerfDeck,
    destroy() { unsubPerf?.(); unsubSysEx?.(); probeDialog?.destroy?.(); sysexDialog?.destroy?.(); perfDeck?.destroy?.(); },
  };
}
