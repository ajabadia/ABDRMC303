import { createLcdPanel } from '@abdsynths/shared/components/lcdPanel.js';
import { formatDisplayLines } from '@abdsynths/shared/components/LcdDisplay/displayStateBus.js';
import { MC303_ALL_PARAM_SPECS } from '@abdsynths/shared/components/SynthEngines/Mc303/mc303Blocks.js';
import { formatKitValue, kitNormToRaw, kitSpecToNorm } from '@abdsynths/shared/components/unit-kit';
import { t } from '../i18n/index.js';

const SPEC_BY_KEY = new Map(MC303_ALL_PARAM_SPECS.map((s) => [s.key, s]));

function buildLcdMenu(bridge) {
  const presets = bridge?.listFactoryPresets?.() || [];
  return [
    { label: 'PRESETS', sub: presets.map((name, idx) => ({ label: name.slice(0, 16), type: 'action', paramId: `PRESET:${idx}` })) },
    { label: 'TVF', sub: [{ label: 'CUTOFF', paramId: 'tvf.cutoff' }, { label: 'RESO', paramId: 'tvf.resonance' }, { label: 'ENV DEPTH', paramId: 'tvf.envDepth' }] },
    { label: 'TVA', sub: [{ label: 'Attack', paramId: 'tva.attack' }, { label: 'Decay', paramId: 'tva.decay' }, { label: 'Sustain', paramId: 'tva.sustain' }, { label: 'Release', paramId: 'tva.release' }] },
    { label: 'LFO & FX', sub: [{ label: 'LFO Rate', paramId: 'lfo.rate' }, { label: 'Reverb', paramId: 'fx.reverbSend' }, { label: 'Delay', paramId: 'fx.delaySend' }] },
    { label: 'PANIC (ALL OFF)', type: 'action', paramId: 'PANIC' },
  ];
}

export function mountTopLcdBar(hostEl, bridge, callbacks = {}) {
  if (!hostEl) return null;
  const bar = document.createElement('div');
  bar.className = 'mc303-top-lcd-bar';
  const leftSlot = document.createElement('div'); leftSlot.className = 'mc303-lcd-left';
  const lcdHost = document.createElement('div'); lcdHost.className = 'mc303-lcd-console'; lcdHost.setAttribute('aria-live', 'polite');
  const actionsStack = document.createElement('div'); actionsStack.className = 'mc303-lcd-actions-stack';
  const voicesSlot = document.createElement('div'); voicesSlot.className = 'mc303-lcd-voices';
  const centerGroup = document.createElement('div'); centerGroup.className = 'mc303-lcd-center';
  centerGroup.append(lcdHost, actionsStack, voicesSlot);
  const navGroup = document.createElement('div'); navGroup.className = 'mc303-lcd-ops';
  bar.append(leftSlot, centerGroup, navGroup);
  hostEl.appendChild(bar);

  const menuModel = buildLcdMenu(bridge);
  let lastMenuPresetCount = (bridge.listFactoryPresets?.() || []).length;
  let busSnap = null;
  const syncMenuPresets = () => {
    const curPresets = bridge.listFactoryPresets?.() || [];
    if (curPresets.length !== lastMenuPresetCount) {
      lastMenuPresetCount = curPresets.length;
      menuModel[0].sub = curPresets.map((name, idx) => ({ label: name.slice(0, 16), type: 'action', paramId: `PRESET:${idx}` }));
    }
  };
  const lcd = createLcdPanel(lcdHost, {
    menu: menuModel, lines: 2, widthChars: 20,
    idle: () => {
      if (busSnap && busSnap.kind !== 'idle') {
        const lines = formatDisplayLines(busSnap);
        return [String(lines.line1 || '').slice(0, 20), String(lines.line2 || '').slice(0, 20)];
      }
      const curPresets = bridge.listFactoryPresets?.() || [];
      const idx = bridge.getPresetIndex?.() ?? 0;
      const total = Math.max(1, curPresets.length);
      return [`MC-303 P${String(idx + 1).padStart(3, '0')}/${String(total).padStart(3, '0')}`, (bridge.getPresetName?.() || 'Init Acid Saw').slice(0, 20)];
    },
    editValue: (item) => {
      const sp = SPEC_BY_KEY.get(item?.paramId);
      const val = bridge.getParam?.(item?.paramId) ?? sp?.defaultValue ?? 0;
      return sp ? formatKitValue(sp, val) : String(Math.round(val * 100) / 100);
    },
    hooks: {
      onEdit: (paramId, delta) => {
        const sp = SPEC_BY_KEY.get(paramId);
        if (!sp || !delta) return;
        const cur = bridge.getParam?.(paramId) ?? sp.defaultValue ?? 0;
        const next = sp.intStep
          ? Math.max(sp.min ?? 0, Math.min(sp.max ?? 127, Math.round(cur + delta)))
          : kitNormToRaw(sp, Math.max(0, Math.min(1, kitSpecToNorm(sp, cur) + delta * 0.02)));
        bridge.beginGesture?.(paramId);
        bridge.setParam?.(paramId, next);
        bridge.endGesture?.(paramId);
        callbacks.displayBus?.showParam?.('LCD', sp.label, formatKitValue(sp, next));
        lcd.repaint?.();
      },
      onAction: (item) => {
        const pid = String(item?.paramId || item || '');
        if (pid === 'PANIC') bridge.allNotesOff?.();
        else if (pid.startsWith('PRESET:')) void bridge.loadFactoryPreset?.(Number(pid.split(':')[1]) || 0);
      },
    },
  });

  const unsubBus = callbacks.displayBus?.subscribe?.((snap) => { busSnap = snap; lcd?.repaint?.(); }) || null;
  const stepPreset = (delta) => {
    const curPresets = bridge.listFactoryPresets?.() || [];
    if (!curPresets.length) return;
    const cur = bridge.getPresetIndex?.() ?? 0;
    void bridge.loadFactoryPreset?.((cur + delta + curPresets.length) % curPresets.length);
    lcd.repaint?.();
  };
  const mkBtn = (label, ariaLabel, onClick) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'abd-engine-btn'; b.textContent = label;
    if (ariaLabel) { b.title = ariaLabel; b.setAttribute('aria-label', ariaLabel); }
    b.addEventListener('click', onClick);
    navGroup.appendChild(b);
    return b;
  };
  const prevBtn = mkBtn('<', t('lcd.prev'), () => stepPreset(-1));
  const nextBtn = mkBtn('>', t('lcd.next'), () => stepPreset(1));
  const initBtn = mkBtn(t('lcd.init'), 'Init', () => callbacks.onAction?.('initPatch'));
  const toneBtn = mkBtn('TONE', 'Tone', () => callbacks.onAction?.('tabTone'));
  const drumBtn = mkBtn('DRUM', 'Drum Kit', () => callbacks.onAction?.('tabDrum'));
  mkBtn('SYX', 'Bank Manager (CAS)', () => callbacks.onAction?.('openUnifiedBankManager'));
  const panicBtn = mkBtn(t('lcd.panic'), 'Panic', () => bridge.allNotesOff?.());
  mkBtn('RND', 'Randomize Patch (Tone)', () => callbacks.onAction?.('randomize'));

  const syncModeButtons = () => {
    const isDrum = (bridge.getParam?.('mode.drum') ?? 0) >= 0.5;
    toneBtn.setAttribute('aria-pressed', String(!isDrum));
    drumBtn.setAttribute('aria-pressed', String(isDrum));
  };
  syncModeButtons();

  return {
    el: bar, lcd,
    mountTelemetry({ gateEl, compareBtn, voiceLedsEl } = {}) {
      if (gateEl) leftSlot.appendChild(gateEl);
      actionsStack.replaceChildren(...[compareBtn].filter(Boolean));
      voicesSlot.replaceChildren(...[voiceLedsEl].filter(Boolean));
    },
    sync() { syncMenuPresets(); syncModeButtons(); lcd?.repaint?.(); },
    setLocale() {
      prevBtn.title = t('lcd.prev'); prevBtn.setAttribute('aria-label', t('lcd.prev'));
      nextBtn.title = t('lcd.next'); nextBtn.setAttribute('aria-label', t('lcd.next'));
      initBtn.textContent = t('lcd.init'); panicBtn.textContent = t('lcd.panic');
      lcd?.repaint?.();
    },
    destroy() { unsubBus?.(); lcd?.destroy?.(); bar.remove(); },
  };
}
