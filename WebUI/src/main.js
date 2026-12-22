import '@abdsynths/midi-keyb/keyboard.css';
import '@abdsynths/shared/styles/core';
import './styles/mc303-shared-styles.css';
import './styles/mc303-standalone.css';

import { createNoticeService } from '@abdsynths/shared/components/NoticeService/index.js';
import { createThemeManager } from '@abdsynths/shared/components/Theme/ThemeManager.js';
import { getThemeFamily } from '@abdsynths/shared/components/Theme/themeCatalog.js';
import { openHardwareMidiModal } from '@abdsynths/shared/components/BankManager/index.js';
import rolandMc303Contract from '@abdsynths/shared/contracts/roland_mc303.json';
import { createWorkspaceStorageDriver } from '@abdsynths/shared/utils/BanksStorage/index.js';
import { createMc303EnginePanel } from '@abdsynths/shared/components/SynthEngines/Mc303/Mc303EnginePanel.js';
import { createDisplayStateBus, createStandaloneSynthShell } from '@abdsynths/shared/components/unit-kit';
import { createMc303Bridge } from './bridge/mc303Bridge.js';
import { createMc303HardwareDiscovery } from './bridge/mc303HardwareDiscovery.js';
import { getLocale, initI18n, t } from './i18n/index.js';
import { buildMc303NavMenus, createNavRightHud } from './ui/navBarSetup.js';
import { mountTopLcdBar } from './ui/topLcdBar.js';
import { MC303_STANDALONE_UNIT_ID, createMc303BlockDrawer } from './ui/drawerSetup.js';
import { openMc303UnifiedBankModal } from './ui/bankSetup.js';
import { createMc303ToolsController } from './ui/mc303ToolsModals.js';
import { createMc303FxRackController } from './ui/mc303FxRack.js';
import { createMc303ToolsModals } from './ui/toolsModals.js';
import { createMc303PatchHistory } from './ui/patchHistory.js';
import { createMc303SettingsController } from './ui/settingsWiring.js';
import { mountStandaloneKeyboard } from './ui/keyboardMount.js';
import { prepareNativeWorkspace } from './ui/workspaceFlow.js';
import { createMc303MenuActionHandler } from './ui/menuActions.js';
import { bindMc303StandaloneSubscriptions } from './ui/standaloneSubscriptions.js';

export async function mountStandaloneMc303(rootEl, options = {}) {
  const bridge = options.bridge || createMc303Bridge({ autoStart: false });
  let locale = initI18n(options.locale || getLocale());
  const storageDriver = createWorkspaceStorageDriver({});
  const workspaceGate = await prepareNativeWorkspace({ bridge, storageDriver, locale, synthName: 'ABDRMC303' });
  if (bridge.isNative && workspaceGate?.configured !== true) { document.body?.classList.add('is-ready'); return null; }
  const themeMgr = createThemeManager({ defaultFamily: 'mc303', familyStorageKey: 'abdrmc303.themeFamily', schemeStorageKey: 'abdrmc303.polarity' });
  let polarity = options.initialPolarity || 'dark';
  if (typeof localStorage !== 'undefined' && !localStorage.getItem('abdrmc303.polarity')) themeMgr.setScheme(polarity);
  else polarity = themeMgr.getRenderedScheme();
  let activeFamily = themeMgr.getFamily();
  let bulkOn = false, drumOn = (bridge.getParam?.('mode.drum') ?? 0) >= 0.5;

  const displayBus = createDisplayStateBus(); let panel = null, shell = null, kbd = null, topLcd = null, patchHistory = null;
  const blockDrawer = createMc303BlockDrawer(bridge, () => locale, () => panel?.syncFromBridge());
  const toolsModals = createMc303ToolsController(bridge, () => locale, {
    onNoteSelect: (n) => { if (panel?.drumView?.midiAuto && (bridge.getParam('mode.drum') ?? 0) >= 0.5) panel.drumView.selectNote(n, false); },
  });
  const fxRack = createMc303FxRackController(bridge, () => locale);
  const hwDiscovery = createMc303HardwareDiscovery(bridge);
  const tools = createMc303ToolsModals(bridge);
  const settings = createMc303SettingsController(bridge, {
    getLocale: () => locale, getPolarity: () => polarity, getFamily: () => activeFamily,
    isHardwareConnected: () => hwDiscovery.getStatus().connected,
    onMidiIn: (data, port) => toolsModals.handleMidiBytes?.(data, port?.name) === true,
    onLocaleChange: setLocaleAll, onSchemeChange: (sch) => applyThemeFamilyAndPolarity(activeFamily, sch),
    onThemeFamilyChange: (fam) => applyThemeFamilyAndPolarity(fam, polarity),
  });
  const hud = createNavRightHud(polarity, locale, {
    onUndo: () => patchHistory?.undo(), onRedo: () => patchHistory?.redo(),
    onInitAudio: () => { void bridge.initAudio(); }, onOpenAudioMidi: () => { void settings.open(); },
    onMidiChannel: (ch) => bridge.setMidiChannel?.(ch),
    onRouteMode: (mode) => { bridge.setRouteMode(mode); hud.setRouteMode(mode); },
    onScanHardware: () => {
      void openHardwareMidiModal({ contracts: [rolandMc303Contract], locale, onStatusChange: (st) => { hud.setHardwareStatus({ connected: Boolean(st?.connected), portName: st?.deviceName || '', hardwareMode: hwDiscovery.getHardwareMode() }); shell?.navBar?.setMenus?.(buildMc303NavMenus({ bulkEnabled: Boolean(st?.connected), isDrum: drumOn })); } });
      void hwDiscovery.scan();
    },
    onHardwareMode: (m) => { hwDiscovery.setHardwareMode(m); tools.openSysExInspector(); },
    onToggleTheme: () => applyThemeFamilyAndPolarity(activeFamily, polarity === 'dark' ? 'light' : 'dark'),
    onToggleLocale: () => setLocaleAll(locale === 'es' ? 'en' : 'es'),
  });
  patchHistory = createMc303PatchHistory(bridge, {
    onRestored: () => { panel?.syncFromBridge(); topLcd?.sync(); blockDrawer.sync(); },
    onStatus: (st) => hud.setHistoryStatus(st),
  });

  function applyThemeFamilyAndPolarity(nextFam, nextPol) {
    if (nextFam) themeMgr.setFamily(nextFam);
    if (nextPol === 'light' || nextPol === 'dark') themeMgr.setScheme(nextPol);
    activeFamily = themeMgr.getFamily(); polarity = themeMgr.getRenderedScheme();
    const id = themeMgr.apply(polarity);
    if (shell) { shell.themeFamily = activeFamily; shell.applyTheme(id); }
    hud.setPolarity(polarity);
    shell?.navBar?.setActiveValues?.({ ...(shell.navBar.options.activeValues || {}), setThemeFamily: activeFamily, switchLocale: locale });
  }

  function setLocaleAll(nextLoc) {
    locale = initI18n(nextLoc);
    hud.setLocale(locale); panel?.setLocale(locale); topLcd?.setLocale(locale); blockDrawer.setLocale(locale);
    kbd?.setLocale?.(locale); toolsModals.setLocale?.(locale); fxRack.setLocale?.(locale); tools.setLocale?.(locale);
    if (shell?.navBar) {
      shell.navBar.setLocale(locale); shell.navBar.setMenus(buildMc303NavMenus({ bulkEnabled: bulkOn, isDrum: drumOn }));
      shell.navBar.setActiveValues?.({ ...(shell.navBar.options.activeValues || {}), setThemeFamily: activeFamily, switchLocale: locale });
    }
  }

  const handleMenuAction = createMc303MenuActionHandler({
    bridge, getPanel: () => panel, getActiveFamily: () => activeFamily, getPolarity: () => polarity, getLocale: () => locale,
    applyThemeFamilyAndPolarity, setLocaleAll, hwDiscovery, tools, toolsModals, settings, patchHistory, openUnifiedBankModal: openMc303UnifiedBankModal,
  });

  const initFm = getThemeFamily(activeFamily) || getThemeFamily('mc303');
  shell = createStandaloneSynthShell(rootEl, {
    unitId: MC303_STANDALONE_UNIT_ID, themeFamily: activeFamily,
    initialTheme: polarity === 'light' ? initFm.lightId : initFm.darkId, initialPolarity: polarity, viewMode: 'unified',
    navBar: {
      brand: { title: 'ABDRMC-303', subtitle: 'ROLAND MC-303 SOUND MODULE' }, brandPosition: 'tabs', locale,
      menus: buildMc303NavMenus({ bulkEnabled: bulkOn, isDrum: drumOn }), rightSlot: hud.el, enableGlobalShortcuts: true,
      activeValues: { setThemeFamily: activeFamily, switchLocale: locale },
      aboutDialog: { appName: t('navbar.aboutTitle'), subtitle: t('navbar.aboutSubtitle'), version: '0.1.0', repo: 'ajabadia/ABDRMC303', imageSrc: './assets/models/roland-mc303.webp' },
      onAction: handleMenuAction,
    },
    onThemeChange: (id, pol) => { document.body?.setAttribute('data-theme', id); hud.setPolarity(pol); },
  });
  applyThemeFamilyAndPolarity(activeFamily, polarity);
  shell.bodyEl.classList.add('mc303-body', 'abd-theme-bg', 'abd-theme-bg--metallic');
  topLcd = mountTopLcdBar(shell.topStripEl, bridge, { onAction: handleMenuAction, displayBus });
  const notices = createNoticeService({ host: shell.topStripEl, t });
  panel = createMc303EnginePanel(shell.bodyEl, bridge, {
    unitId: MC303_STANDALONE_UNIT_ID, locale, showHeaderBar: false, showTabBar: false, externalTelemetry: true, displayBus,
    onOpenDrawer: (spec, api, inst) => blockDrawer.openBlock(spec, api, inst),
    onPlayableNotesChange: (notes) => kbd?.setPlayableNotes?.(notes),
  });
  topLcd?.mountTelemetry({ gateEl: panel?.gatePill?.pillEl, compareBtn: panel?.compareBtn });
  if (panel?.voiceLedsApi?.el) { const te = panel.el?.querySelector('[role="tablist"]'); if (te) { panel.voiceLedsApi.el.style.marginLeft = 'auto'; te.appendChild(panel.voiceLedsApi.el); } }
  topLcd?.sync(); toolsModals.startMidiLearn?.();
  if (!bridge.isNative) void bridge.refreshNativePresets?.();
  const fxHost = document.createElement('div'); fxHost.id = 'mc303-fx-rack-host';
  shell.keyboardEl?.parentElement?.insertBefore(fxHost, shell.keyboardEl); fxRack.mount(fxHost);
  kbd = mountStandaloneKeyboard(shell.keyboardEl, bridge, {
    locale,
    onNoteSelect: (n) => { if (panel?.drumView?.midiAuto && (bridge.getParam('mode.drum') ?? 0) >= 0.5) panel.drumView.selectNote(n, false); },
    onNoteInput: (n, on) => toolsModals.handleKeyboardNote?.(n, on),
  });
  const unsubFx = bridge.onStateChange?.(() => fxRack.sync());
  const syncMenus = () => shell?.navBar?.setMenus?.(buildMc303NavMenus({ bulkEnabled: bulkOn, isDrum: drumOn }));
  const cleanupSubscriptions = bindMc303StandaloneSubscriptions({ bridge, hud, topLcd, getPanel: () => panel, blockDrawer, toolsModals, hwDiscovery, onHardwareChange: (ok) => { bulkOn = ok; syncMenus(); }, onDrumModeChange: (d) => { drumOn = d; syncMenus(); } });
  shell.registerCleanup(() => {
    unsubFx?.(); cleanupSubscriptions(); topLcd?.destroy?.(); notices.destroy(); blockDrawer.destroy(); toolsModals.destroy(); fxRack.destroy(); tools.destroy();
    hwDiscovery.destroy(); patchHistory?.destroy(); settings.destroy(); panel?.destroy?.(); kbd?.destroy?.(); hud.destroy(); themeMgr.destroy();
    if (!options.bridge) bridge.destroy?.();
  });
  document.body?.classList.add('is-ready'); return { shell, panel, bridge, kbd, topLcd, blockDrawer, settings, destroy: () => shell.destroy() };
}
if (typeof document !== 'undefined' && document.getElementById('app')) void mountStandaloneMc303(document.getElementById('app'));
