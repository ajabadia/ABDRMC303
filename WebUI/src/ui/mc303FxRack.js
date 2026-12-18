import { FxFaceplateModal, FxRackChassisPanel } from '@abdsynths/shared/components';

const MC303_BAYS = [
  { algoId: 'roland_jv_reverb', engine: 14, name: 'Roland JV-880 / GS Reverb', sendKey: 'part.reverbSend', p1Key: 'fx.reverbTime', p2Key: 'fx.reverbLevel' },
  { algoId: 'roland_jv_chorus', engine: 15, name: 'Roland JV-880 / GS Chorus', sendKey: 'part.chorusSend', p1Key: 'fx.chorusRate', p2Key: 'fx.chorusDepth' },
  { algoId: 'roland_gs_delay', engine: 16, name: 'Roland GS / MC-303 3-Tap Delay', sendKey: 'part.delaySend', p1Key: 'fx.delayTime', p2Key: 'fx.delayFeedback' },
];

export function createMc303FxRackController(bridge, getLocale) {
  let panel = null;
  let faceplate = null;
  const savedMix = [0.32, 0.0, 0.0];
  const bypassed = [false, false, false];

  const readSlots = () => MC303_BAYS.map((b, i) => ({
    slot: i,
    engine: b.engine,
    algoId: b.algoId,
    name: b.name,
    bypass: bypassed[i],
    mix: Number(bridge.getParam?.(b.sendKey) ?? savedMix[i]) || 0,
    p1: Number(bridge.getParam?.(b.p1Key) ?? 0.5) || 0,
    p2: Number(bridge.getParam?.(b.p2Key) ?? 0.5) || 0,
    chainTarget: -1,
    params: {
      [b.p1Key]: Number(bridge.getParam?.(b.p1Key) ?? 0.5) || 0,
      [b.p2Key]: Number(bridge.getParam?.(b.p2Key) ?? 0.5) || 0,
    },
  }));

  function mount(hostEl) {
    if (!hostEl) return;
    panel = new FxRackChassisPanel(hostEl, {
      orientation: 'horizontal',
      slotCount: 3,
      collapsible: true,
      initialCollapsed: true,
      collapsedLabel: 'MC-303 SYSTEM FX RACK',
      inputMode: 'single',
      lockedSlots: true,
      showTopology: false,
      locale: getLocale(),
      getSlots: readSlots,
      onOpenFaceplate: (bayIdx) => {
        const b = MC303_BAYS[bayIdx];
        if (!b) return;
        if (!faceplate) faceplate = new FxFaceplateModal({ locale: getLocale() });
        const keyMap = {
          revType: 'fx.reverbMacro', revTime: 'fx.reverbTime', level: bayIdx === 0 ? 'fx.reverbLevel' : (bayIdx === 2 ? 'fx.delayLevel' : 'part.chorusSend'),
          chorusType: 'fx.chorusMacro', rate: 'fx.chorusRate', depth: 'fx.chorusDepth',
          delayMacro: 'fx.delayMacro', time: 'fx.delayTime', feedback: 'fx.delayFeedback',
          mix: b.sendKey,
        };
        const slotBridge = {
          getDescriptor: () => ({ algoId: b.algoId, name: b.name }),
          getSlotAlgoId: () => b.algoId,
          getParam: (key) => Number(bridge.getParam?.(keyMap[key] || key) ?? 0.5),
          setParam: (key, val) => bridge.setParam?.(keyMap[key] || key, Number(val)),
          getSlotParam: (_idx, key) => Number(bridge.getParam?.(keyMap[key] || key) ?? 0.5),
          setSlotParam: (_idx, key, val) => bridge.setParam?.(keyMap[key] || key, Number(val)),
          isBypassed: () => bypassed[bayIdx],
          muteSendBus: (_idx, muted) => {
            bypassed[bayIdx] = Boolean(muted);
            bridge.setParam?.(b.sendKey, bypassed[bayIdx] ? 0 : (savedMix[bayIdx] > 0.01 ? savedMix[bayIdx] : 0.32));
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
          savedMix[bayIdx] = Number(bridge.getParam?.(b.sendKey) ?? 0.32);
          bridge.setParam?.(b.sendKey, 0);
        } else {
          bridge.setParam?.(b.sendKey, savedMix[bayIdx] > 0.01 ? savedMix[bayIdx] : 0.32);
        }
        sync();
      },
      onMixChange: (bayIdx, mix01) => {
        const b = MC303_BAYS[bayIdx];
        if (!b) return;
        bypassed[bayIdx] = false;
        savedMix[bayIdx] = mix01;
        bridge.setParam?.(b.sendKey, mix01);
      },
    });
  }

  function sync() { panel?.setSlots?.(readSlots()); }
  function setLocale(loc) { panel?.setLocale?.(loc); faceplate?.setLocale?.(loc); }
  function destroy() { faceplate?.destroy?.(); faceplate = null; panel?.destroy?.(); panel = null; }

  return { mount, sync, setLocale, destroy };
}
