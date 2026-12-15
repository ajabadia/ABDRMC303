import '@abdsynths/midi-keyb/keyboard.css';
import '@abdsynths/shared/styles';
import './styles/mc303-standalone.css';

import { createNoticeService, createStandaloneSynthShell, createThemeManager, getThemeFamily } from '@abdsynths/shared/components';
import { createMc303EnginePanel } from '@abdsynths/shared/components/synth-engines';
import { createDisplayStateBus } from '@abdsynths/shared/components/unit-kit';
import { createMc303Bridge } from './bridge/mc303Bridge.js';
import { createMc303HardwareDiscovery } from './bridge/mc303HardwareDiscovery.js';
import { getLocale, initI18n, t } from './i18n/index.js';
import { buildMc303NavMenus, createNavRightHud } from './ui/navBarSetup.js';
import { mountTopLcdBar } from './ui/topLcdBar.js';
import { MC303_STANDALONE_UNIT_ID, createMc303BlockDrawer } from './ui/drawerSetup.js';
import { openMc303UnifiedBankModal } from './ui/bankSetup.js';
import { createMc303ToolsModals } from './ui/toolsModals.js';
import { createMc303PatchHistory } from './ui/patchHistory.js';
import { createMc303SettingsController } from './ui/settingsWiring.js';
import { mountStandaloneKeyboard } from './ui/keyboardMount.js';

export function mountStandaloneMc303(rootEl, options = {}) {
  const bridge = options.bridge || createMc303Bridge();
  let locale = initI18n(options.locale || getLocale());
  const themeMgr = createThemeManager({ defaultFamily: 'mc303', familyStorageKey: 'abdrmc303.themeFamily', schemeStorageKey: 'abdrmc303.polarity' });
  let polarity = options.initialPolarity || 'dark';
  if (typeof localStorage !== 'undefined' && !localStorage.getItem('abdrmc303.polarity')) themeMgr.setScheme(polarity);
  else polarity = themeMgr.getRenderedScheme();
  let activeFamily = themeMgr.getFamily();

  const displayBus = createDisplayStateBus();
  let panel = null; let shell = null; let kbd = null; let topLcd = null; let rafId = 0; let pendingTel = null;
  const blockDrawer = createMc303BlockDrawer(bridge, () => locale, () => panel?.syncFromBridge());
  const hwDiscovery = createMc303HardwareDiscovery(bridge);
  const tools = createMc303ToolsModals(bridge);
  const settings = createMc303SettingsController(bridge, {
    getLocale: () => locale, getPolarity: () => polarity, getFamily: () => activeFamily,
    onLocaleChange: setLocaleAll,
    onSchemeChange: (sch) => applyThemeFamilyAndPolarity(activeFamily, sch),
    onThemeFamilyChange: (fam) => applyThemeFamilyAndPolarity(fam, polarity),
  });
  let patchHistory = null;
  const hud = createNavRightHud(polarity, locale, {
    onUndo: () => patchHistory?.undo(),
    onRedo: () => patchHistory?.redo(),
    onInitAudio: () => { void bridge.initAudio(); },
    onOpenAudioMidi: () => { void settings.open(); },
    onRouteMode: (mode) => { bridge.setRouteMode(mode); hud.setRouteMode(mode); },
    onScanHardware: () => { void hwDiscovery.scan(); },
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
    if (shell?.navBar) {
      shell.navBar.setLocale(locale); shell.navBar.setMenus(buildMc303NavMenus());
      shell.navBar.setActiveValues?.({ ...(shell.navBar.options.activeValues || {}), setThemeFamily: activeFamily, switchLocale: locale });
    }
  }

  function handleMenuAction(action, value) {
    const tabMap = { tabPresets: 'presets', tabTone: 'tone', tabDrum: 'drum', tabOverview: 'overview' };
    if (action === 'undo') patchHistory?.undo(); else if (action === 'redo') patchHistory?.redo();
    else if (action === 'initPatch' || action === 'factoryReset') void bridge.loadFactoryPreset(0);
    else if (action === 'panic') bridge.allNotesOff();
    else if (action === 'compare') panel?.el?.querySelector('[data-el="compare-btn"]')?.click();
    else if (action === 'tabDrum') { if ((bridge.getParam('mode.drum') ?? 0) < 0.5) bridge.setParam('mode.drum', 1); panel?.shell?.selectTab?.('drum', false); }
    else if (action === 'tabTone') { if ((bridge.getParam('mode.drum') ?? 0) >= 0.5) bridge.setParam('mode.drum', 0); panel?.shell?.selectTab?.('tone', false); }
    else if (tabMap[action]) panel?.shell?.selectTab?.(tabMap[action], false);
    else if (action === 'scanHardware') void hwDiscovery.scan();
    else if (action === 'soundModuleMode') { hwDiscovery.setHardwareMode('sound_module'); tools.openSysExInspector(); }
    else if (action === 'grooveboxMode') { hwDiscovery.setHardwareMode('groovebox'); tools.openSysExInspector(); }
    else if (action === 'diagnosticProbe') tools.openDiagnosticProbe();
    else if (action === 'sysexInspector') tools.openSysExInspector();
    else if (action === 'perfDeck') tools.openPerfDeck();
    else if (action === 'audioMidiSettings') void settings.open();
    else if (action === 'togglePolarity') applyThemeFamilyAndPolarity(activeFamily, polarity === 'dark' ? 'light' : 'dark');
    else if (action === 'setThemeFamily' && value) applyThemeFamilyAndPolarity(value, polarity);
    else if (action === 'switchLocale' && value) setLocaleAll(value);
    else if (action === 'toggleKeyboard') document.querySelector('#piano-keyboard .kbd-collapse-btn')?.click();
    else if (action === 'openUnifiedBankManager') openMc303UnifiedBankModal({ bridge, locale });
  }

  const BRAND = { title: 'ABDRMC-303', subtitle: 'ROLAND MC-303 SOUND MODULE' };
  const initFm = getThemeFamily(activeFamily) || getThemeFamily('mc303');
  shell = createStandaloneSynthShell(rootEl, {
    unitId: MC303_STANDALONE_UNIT_ID, themeFamily: activeFamily,
    initialTheme: polarity === 'light' ? initFm.lightId : initFm.darkId, initialPolarity: polarity, viewMode: 'unified',
    navBar: {
      brand: BRAND, brandPosition: 'tabs', locale, menus: buildMc303NavMenus(), rightSlot: hud.el, enableGlobalShortcuts: true,
      activeValues: { setThemeFamily: activeFamily, switchLocale: locale },
      aboutDialog: { appName: t('navbar.aboutTitle'), subtitle: t('navbar.aboutSubtitle'), version: '0.1.0', repo: 'ajabadia/ABDRMC303' },
      onAction: handleMenuAction,
    },
    onThemeChange: (id, pol) => { document.body?.setAttribute('data-theme', id); hud.setPolarity(pol); },
  });
  applyThemeFamilyAndPolarity(activeFamily, polarity);
  shell.bodyEl.classList.add('mc303-body');
  topLcd = mountTopLcdBar(shell.topStripEl, bridge, { onAction: handleMenuAction, displayBus });
  const notices = createNoticeService({ host: shell.topStripEl, t });
  panel = createMc303EnginePanel(shell.bodyEl, bridge, {
    unitId: MC303_STANDALONE_UNIT_ID, locale, showHeaderBar: false, externalTelemetry: true, displayBus,
    onOpenDrawer: (spec, api, inst) => blockDrawer.openBlock(spec, api, inst),
    onPlayableNotesChange: (notes) => kbd?.setPlayableNotes?.(notes),
  });
  topLcd?.mountTelemetry({ gateEl: panel?.gatePill?.pillEl, compareBtn: panel?.compareBtn, voiceLedsEl: panel?.voiceLedsApi?.el });
  topLcd?.sync();
  kbd = mountStandaloneKeyboard(shell.keyboardEl, bridge, { onNoteSelect: (n) => { if (panel?.drumView?.midiAuto && (bridge.getParam('mode.drum') ?? 0) >= 0.5) panel.drumView.selectNote(n, false); } });
  const unsubs = [
    hwDiscovery.onStatus((st) => { hud.setHardwareStatus(st); hud.setHardwareMode(st.hardwareMode); }),
    bridge.onStateChange?.(() => { topLcd?.sync(); blockDrawer.sync(); }),
    bridge.onAudioStatus?.((st, d) => hud.setAudioStatus(st, d)),
    bridge.onMidiActivity?.(() => hud.pulseMidi()),
    bridge.onTelemetry?.((tel) => {
      hud.voicesPill.setValue(`${tel.activeVoices ?? 0}/28`);
      const mask = Number(tel.voiceMask) || 0;
      panel?.voiceLedsApi?.setStates?.(Array.from({ length: 28 }, (_, i) => ((mask >>> i) & 1) !== 0));
      pendingTel = tel;
      if (!rafId && typeof requestAnimationFrame === 'function') rafId = requestAnimationFrame(() => { rafId = 0; if (pendingTel) hud.vuMeter.setLevels(pendingTel.peakL ?? 0, pendingTel.peakR ?? 0); });
    }),
  ];
  if (typeof navigator !== 'undefined' && typeof navigator.requestMIDIAccess === 'function') void hwDiscovery.scan(260);
  shell.registerCleanup(() => {
    if (rafId && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(rafId);
    unsubs.forEach((u) => u?.()); topLcd?.destroy?.(); notices.destroy(); blockDrawer.destroy(); tools.destroy();
    hwDiscovery.destroy(); patchHistory?.destroy(); settings.destroy(); panel?.destroy?.(); kbd?.destroy?.(); hud.destroy(); themeMgr.destroy();
    if (!options.bridge) bridge.destroy?.();
  });
  return { shell, panel, bridge, kbd, topLcd, blockDrawer, settings, destroy: () => shell.destroy() };
}

if (typeof document !== 'undefined' && document.getElementById('app')) mountStandaloneMc303(document.getElementById('app'));
