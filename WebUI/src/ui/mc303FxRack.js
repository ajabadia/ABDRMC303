import { FxFaceplateModal } from '@abdsynths/shared/components/fx-faceplates';
import { FxRackChassisPanel } from '@abdsynths/shared/components/MultiBusFxRack/FxRackChassisPanel.js';

const clamp01 = (v) => Math.max(0, Math.min(1, Number(v) || 0));
const delayMsToNorm = (ms) => clamp01(Math.log(Math.max(0.1, Number(ms) || 250) / 0.1) / Math.log(10000));
const normToDelayMs = (n) => 0.1 * Math.pow(10000, clamp01(n));

const MC303_BAYS = [
  { algoId: 'roland_jv_reverb', engine: 14, name: 'Roland JV-880 / GS Reverb', sendKey: 'fx.reverbSend', p1Key: 'fx.reverbTime', p2Key: 'fx.reverbMacro' },
  { algoId: 'roland_jv_chorus', engine: 15, name: 'Roland JV-880 / GS Chorus', sendKey: 'fx.chorusSend', p1Key: 'fx.chorusRate', p2Key: 'fx.chorusDepth' },
  { algoId: 'roland_gs_delay', engine: 16, name: 'Roland GS / MC-303 3-Tap Delay', sendKey: 'fx.delaySend', p1Key: 'fx.delayTime', p2Key: 'fx.delayFeedback' },
];

function readBayParamNorm(bridge, bayIdx, key, sendKey) {
  const g = (k, def) => {
    const v = bridge.getParam?.(k);
    return Number.isFinite(Number(v)) ? Number(v) : def;
  };
  if (key === 'mix' || key === 'level') return clamp01(g(sendKey, bayIdx === 0 ? 0.315 : 0));
  if (bayIdx === 0) {
    if (key === 'revType') return clamp01(g('fx.reverbMacro', 3) / 7);
    if (key === 'revTime') return clamp01(g('fx.reverbTime', 0.5));
  } else if (bayIdx === 1) {
    if (key === 'chorusType') return clamp01(g('fx.chorusMacro', 2) / 7);
    if (key === 'rate') return clamp01(g('fx.chorusRate', 0.35));
    if (key === 'depth') return clamp01(g('fx.chorusDepth', 0.5));
    if (key === 'feedback') return clamp01(g('fx.chorusFeedback', 0.25));
  } else if (bayIdx === 2) {
    if (key === 'delayMacro') return clamp01(g('fx.delayMacro', 0) / 9);
    if (key === 'time') return delayMsToNorm(g('fx.delayTime', 250));
    if (key === 'feedback') return clamp01(g('fx.delayFeedback', 0.38));
  }
  return 0.5;
}

function writeBayParamNorm(bridge, bayIdx, key, sendKey, normVal) {
  const n = clamp01(normVal);
  if (key === 'mix' || key === 'level') { bridge.setParam?.(sendKey, n); return; }
  if (bayIdx === 0) {
    if (key === 'revType') bridge.setParam?.('fx.reverbMacro', Math.round(n * 7));
    else if (key === 'revTime') bridge.setParam?.('fx.reverbTime', n);
  } else if (bayIdx === 1) {
    if (key === 'chorusType') bridge.setParam?.('fx.chorusMacro', Math.round(n * 7));
    else if (key === 'rate') bridge.setParam?.('fx.chorusRate', n);
    else if (key === 'depth') bridge.setParam?.('fx.chorusDepth', n);
    else if (key === 'feedback') bridge.setParam?.('fx.chorusFeedback', n);
  } else if (bayIdx === 2) {
    if (key === 'delayMacro') bridge.setParam?.('fx.delayMacro', Math.round(n * 9));
    else if (key === 'time') bridge.setParam?.('fx.delayTime', normToDelayMs(n));
    else if (key === 'feedback') bridge.setParam?.('fx.delayFeedback', n);
  }
}

export function createMc303FxRackController(bridge, getLocale) {
  let panel = null;
  let faceplate = null;
  const savedMix = [0.315, 0.25, 0.25];
  const bypassed = [false, false, false];

  const readSlots = () => MC303_BAYS.map((b, i) => {
    const mix = clamp01(bridge.getParam?.(b.sendKey) ?? (i === 0 ? 0.315 : 0));
    const p1 = i === 2 ? delayMsToNorm(bridge.getParam?.(b.p1Key) ?? 250) : clamp01(bridge.getParam?.(b.p1Key) ?? 0.5);
    const p2 = i === 0 ? clamp01((bridge.getParam?.(b.p2Key) ?? 3) / 7) : clamp01(bridge.getParam?.(b.p2Key) ?? 0.5);
    return { slot: i, engine: b.engine, algoId: b.algoId, name: b.name, bypass: bypassed[i], mix, p1, p2, chainTarget: -1, params: {} };
  });

  function mount(hostEl) {
    if (!hostEl) return;
    panel = new FxRackChassisPanel(hostEl, {
      orientation: 'horizontal', slotCount: 3, collapsible: true, initialCollapsed: true,
      collapsedLabel: 'MC-303 SYSTEM FX RACK', inputMode: 'single', lockedSlots: true, showTopology: false,
      locale: getLocale(), getSlots: readSlots,
      onOpenFaceplate: (bayIdx) => {
        const b = MC303_BAYS[bayIdx];
        if (!b) return;
        if (!faceplate) faceplate = new FxFaceplateModal({ locale: getLocale() });
        const slotBridge = {
          getDescriptor: () => ({ algoId: b.algoId, name: b.name }),
          getSlotAlgoId: () => b.algoId,
          getParam: (key) => readBayParamNorm(bridge, bayIdx, key, b.sendKey),
          setParam: (key, val) => writeBayParamNorm(bridge, bayIdx, key, b.sendKey, val),
          getSlotParam: (_idx, key) => readBayParamNorm(bridge, bayIdx, key, b.sendKey),
          setSlotParam: (_idx, key, val) => writeBayParamNorm(bridge, bayIdx, key, b.sendKey, val),
          isBypassed: () => bypassed[bayIdx],
          muteSendBus: (_idx, muted) => {
            bypassed[bayIdx] = Boolean(muted);
            bridge.setParam?.(b.sendKey, bypassed[bayIdx] ? 0 : (savedMix[bayIdx] > 0.01 ? savedMix[bayIdx] : 0.315));
            sync();
          },
        };
        faceplate.open(bayIdx, b.algoId, b.name, slotBridge);
      },
      onToggleBypass: (bayIdx, nextBypass) => {
        const b = MC303_BAYS[bayIdx];
        if (!b) return;
        bypassed[bayIdx] = Boolean(nextBypass);
        if (bypassed[bayIdx]) {
          const cur = Number(bridge.getParam?.(b.sendKey) ?? 0.315);
          if (cur > 0.01) savedMix[bayIdx] = cur;
          bridge.setParam?.(b.sendKey, 0);
        } else {
          bridge.setParam?.(b.sendKey, savedMix[bayIdx] > 0.01 ? savedMix[bayIdx] : 0.315);
        }
        sync();
      },
      onMixChange: (bayIdx, mix01) => {
        const b = MC303_BAYS[bayIdx];
        if (!b) return;
        bypassed[bayIdx] = false;
        const m = clamp01(mix01);
        if (m > 0.01) savedMix[bayIdx] = m;
        bridge.setParam?.(b.sendKey, m);
      },
    });
  }

  function sync() { panel?.setSlots?.(readSlots()); }
  function setLocale(loc) { panel?.setLocale?.(loc); faceplate?.setLocale?.(loc); }
  function destroy() { faceplate?.destroy?.(); faceplate = null; panel?.destroy?.(); panel = null; }

  return { mount, sync, setLocale, destroy };
}