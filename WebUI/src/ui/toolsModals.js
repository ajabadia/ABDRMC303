import { createModalDialog } from '@abdsynths/shared/components';
import { MC303_ALL_PARAM_SPECS } from '@abdsynths/shared/components/synth-engines';
import { formatKitValue, kitNormToRaw, kitSpecToNorm } from '@abdsynths/shared/components/unit-kit';
import { t } from '../i18n/index.js';

const SPEC_BY_KEY = new Map(MC303_ALL_PARAM_SPECS.map((s) => [s.key, s]));

export function createMc303ToolsModals(bridge) {
  let probeDialog = null;
  let sysexDialog = null;
  let perfDialog = null;
  let syncPerf = null;
  let unsubPerf = null;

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
      bridge.onSysExTraffic?.((_entry, all) => render(all));
      render();
      sysexDialog.body.append(bar, logEl);
    }
    sysexDialog.open();
  }

  function openPerfDeck() {
    if (!perfDialog) {
      perfDialog = createModalDialog({ id: 'mc303-perf-dialog', badge: 'PERF', title: t('modals.perfTitle'), closeLabel: t('modals.close') });
      const xyPad = document.createElement('div');
      xyPad.className = 'mc303-xy-pad'; xyPad.setAttribute('role', 'application'); xyPad.setAttribute('aria-label', 'CUTOFF x RESO XY Pad');
      const xyDot = document.createElement('div'); xyDot.className = 'mc303-xy-dot';
      const xyLbl = document.createElement('div'); xyLbl.className = 'mc303-xy-labels'; xyLbl.textContent = 'X: CUTOFF · Y: RESO';
      xyPad.append(xyDot, xyLbl);
      const cutSp = SPEC_BY_KEY.get('tvf.cutoff'); const resSp = SPEC_BY_KEY.get('tvf.resonance');
      const applyXY = (ev) => {
        const r = xyPad.getBoundingClientRect();
        if (r.width <= 0 || r.height <= 0) return;
        const nx = Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width));
        const ny = Math.max(0, Math.min(1, 1 - (ev.clientY - r.top) / r.height));
        if (cutSp) bridge.setParam?.('tvf.cutoff', kitNormToRaw(cutSp, nx));
        if (resSp) bridge.setParam?.('tvf.resonance', kitNormToRaw(resSp, ny));
      };
      let dragging = false;
      xyPad.addEventListener('pointerdown', (e) => { dragging = true; xyPad.setPointerCapture?.(e.pointerId); applyXY(e); });
      xyPad.addEventListener('pointermove', (e) => { if (dragging) applyXY(e); });
      xyPad.addEventListener('pointerup', () => { dragging = false; });

      const grid = document.createElement('div');
      grid.className = 'mc303-modal-grid';
      const macros = [
        ['CUTOFF', 'tvf.cutoff'], ['RESO', 'tvf.resonance'], ['Attack', 'tva.attack'], ['Decay', 'tva.decay'],
        ['Release', 'tva.release'], ['Vibrato', 'lfo.depth'], ['Reverb', 'fx.reverbSend'], ['Delay', 'fx.delaySend'],
      ];
      const rows = macros.map(([label, key]) => {
        const sp = SPEC_BY_KEY.get(key) || { key, min: 0, max: 1, defaultValue: 0 };
        const wrap = document.createElement('label'); wrap.className = 'mc303-perf-row';
        const valEl = document.createElement('span');
        const sl = document.createElement('input');
        sl.type = 'range'; sl.min = '0'; sl.max = '1'; sl.step = '0.005';
        sl.addEventListener('input', () => bridge.setParam?.(key, kitNormToRaw(sp, Number(sl.value))));
        wrap.append(document.createTextNode(label), sl, valEl);
        grid.appendChild(wrap);
        return { key, sp, sl, valEl };
      });
      syncPerf = () => {
        rows.forEach(({ key, sp, sl, valEl }) => {
          const raw = bridge.getParam?.(key) ?? sp.defaultValue ?? 0;
          sl.value = String(kitSpecToNorm(sp, raw));
          valEl.textContent = formatKitValue(sp, raw);
        });
        if (cutSp && resSp) {
          const nx = kitSpecToNorm(cutSp, bridge.getParam?.('tvf.cutoff') ?? cutSp.defaultValue);
          const ny = kitSpecToNorm(resSp, bridge.getParam?.('tvf.resonance') ?? resSp.defaultValue);
          xyDot.style.left = `${(nx * 100).toFixed(1)}%`;
          xyDot.style.top = `${((1 - ny) * 100).toFixed(1)}%`;
        }
      };
      unsubPerf = bridge.onStateChange?.(() => syncPerf?.());
      perfDialog.body.append(xyPad, grid);
    }
    syncPerf?.();
    perfDialog.open();
  }

  return {
    openDiagnosticProbe, openSysExInspector, openPerfDeck,
    destroy() { unsubPerf?.(); probeDialog?.destroy?.(); sysexDialog?.destroy?.(); perfDialog?.destroy?.(); },
  };
}
