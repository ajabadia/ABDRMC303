import { openHardwareMidiModal } from '@abdsynths/shared/components/BankManager/index.js';
import rolandMc303Contract from '@abdsynths/shared/contracts/roland_mc303.json';
import { openMc303BulkFetch, openMc303BulkSend } from './mc303HardwareTransfer.js';
import { randomizeMc303ChromaticPatch } from './mc303Randomize.js';

export function createMc303MenuActionHandler(ctx) {
  const {
    bridge, getPanel, getActiveFamily, getPolarity, getLocale,
    applyThemeFamilyAndPolarity, setLocaleAll, hwDiscovery, tools, toolsModals,
    settings, patchHistory, openUnifiedBankModal,
  } = ctx;
  return function handleMenuAction(action, value) {
    const panel = getPanel();
    const tabMap = { tabTone: 'tone', tabDrum: 'drum', tabOverview: 'overview' };
    if (action === 'undo') patchHistory?.undo(); else if (action === 'redo') patchHistory?.redo();
    else if (action === 'initPatch' || action === 'factoryReset') void bridge.loadFactoryPreset(0);
    else if (action === 'panic') bridge.allNotesOff();
    else if (action === 'compare') (panel?.compareBtn || panel?.el?.querySelector('[data-el="compare-btn"]'))?.click();
    else if (action === 'randomize') randomizeMc303ChromaticPatch(bridge, panel?.displayBus);
    else if (action === 'tabDrum') {
      if ((bridge.getParam('mode.drum') ?? 0) < 0.5) {
        const firstDrum = bridge.getFactoryPresetMeta?.()?.find((p) => p.isDrum);
        if (firstDrum) void bridge.loadFactoryPreset(firstDrum.index);
        else bridge.setParam('mode.drum', 1);
      }
      panel?.shell?.selectTab?.('drum', false);
    }
    else if (action === 'tabTone') {
      if ((bridge.getParam('mode.drum') ?? 0) >= 0.5) {
        const firstTone = bridge.getFactoryPresetMeta?.()?.find((p) => !p.isDrum);
        if (firstTone) void bridge.loadFactoryPreset(firstTone.index);
        else bridge.setParam('mode.drum', 0);
      }
      panel?.shell?.selectTab?.('tone', false);
    }
    else if (tabMap[action]) panel?.shell?.selectTab?.(tabMap[action], false);
    else if (action === 'scanHardware') {
      void openHardwareMidiModal({ contracts: [rolandMc303Contract], locale: getLocale() });
      void hwDiscovery.scan();
    }
    else if (action === 'fetchBulkDump') { if (hwDiscovery.getStatus().connected) void openMc303BulkFetch({ locale: getLocale() }); }
    else if (action === 'sendBulkDump') { if (hwDiscovery.getStatus().connected) openMc303BulkSend({ locale: getLocale() }); }
    else if (action === 'soundModuleMode') { hwDiscovery.setHardwareMode('sound_module'); tools.openSysExInspector(); }
    else if (action === 'grooveboxMode') { hwDiscovery.setHardwareMode('groovebox'); tools.openSysExInspector(); }
    else if (action === 'diagnosticProbe') tools.openDiagnosticProbe();
    else if (action === 'sysexInspector') tools.openSysExInspector();
    else if (action === 'perfDeck') tools.openPerfDeck();
    else if (action === 'audioMidiSettings') void settings.open();
    else if (action === 'togglePolarity') applyThemeFamilyAndPolarity(getActiveFamily(), getPolarity() === 'dark' ? 'light' : 'dark');
    else if (action === 'setThemeFamily' && value) applyThemeFamilyAndPolarity(value, getPolarity());
    else if (action === 'switchLocale' && value) setLocaleAll(value);
    else if (action === 'toggleKeyboard') document.querySelector('#piano-keyboard .kbd-collapse-btn')?.click();
    else if (action === 'openUnifiedBankManager' || action === 'tabPresets') openUnifiedBankModal({ bridge, locale: getLocale() });
    else if (action === 'openArpeggiator') toolsModals.openArpeggiator();
    else if (action === 'openChordMemory') toolsModals.openChordMemory?.();
    else if (action === 'openPianoRoll') toolsModals.openPianoRoll();
    else if (action === 'openMpcPads') toolsModals.openMpcPads();
    else if (action === 'openMidiEffects') toolsModals.openMidiEffects?.();
    else if (action === 'openMidiLearn') toolsModals.openMidiLearn?.();
    else if (action === 'openMidiMonitor') toolsModals.openMidiMonitor?.();
  };
}
