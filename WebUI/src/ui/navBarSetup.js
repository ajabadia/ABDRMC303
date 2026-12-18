import {
  CompactStereoVu,
  THEME_FAMILIES,
  createKitStatusPill,
  createMidiActivityLed,
} from '@abdsynths/shared/components';
import { t } from '../i18n/index.js';

const UNDO_SVG = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 14L4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5v0a5.5 5.5 0 0 1-5.5 5.5H11"/></svg>';
const REDO_SVG = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 14l5-5-5-5"/><path d="M20 9H9.5A5.5 5.5 0 0 0 4 14.5v0A5.5 5.5 0 0 0 9.5 20H13"/></svg>';

export function buildMc303NavMenus({ bulkEnabled = false, isDrum = false } = {}) {
  return [
    {
      name: 'File',
      nameEs: 'Archivo',
      items: [
        { label: 'Init Patch', labelEs: 'Inicializar Patch', action: 'initPatch', shortcut: 'Ctrl+N' },
        { label: 'Bank Manager (CAS)...', labelEs: 'Gestor de Bancos (CAS)...', action: 'openUnifiedBankManager', shortcut: 'Ctrl+B' },
        { separator: true },
        { label: 'Factory Reset', labelEs: 'Restaurar Fábrica', action: 'factoryReset' },
      ],
    },
    {
      name: 'Edit',
      nameEs: 'Editar',
      items: [
        { label: 'Undo', labelEs: 'Deshacer', action: 'undo', shortcut: 'Ctrl+Z' },
        { label: 'Redo', labelEs: 'Rehacer', action: 'redo', shortcut: 'Ctrl+Y' },
        ...(isDrum ? [
          { separator: true },
          { label: 'Drum Kit', labelEs: 'Drum Kit', action: 'tabDrum', shortcut: 'Ctrl+2' },
          { label: 'Kit Overview', labelEs: 'Kit Overview', action: 'tabOverview', shortcut: 'Ctrl+3' },
        ] : []),
        { separator: true },
        { label: 'Compare A/B', labelEs: 'Compare A/B', action: 'compare', shortcut: 'Ctrl+Shift+B' },
        { label: 'Randomize Patch', labelEs: 'Aleatorizar Sonido', action: 'randomize', shortcut: 'Ctrl+Shift+R' },
        { separator: true },
        { label: 'Panic (All Notes Off)', labelEs: 'Panic (All Notes Off)', action: 'panic', shortcut: 'Ctrl+Q' },
      ],
    },
    {
      name: 'Tools',
      nameEs: 'Herramientas',
      items: [
        { label: 'Hardware', labelEs: 'Hardware', submenu: [
          { label: 'Detect Hardware MC-303', labelEs: 'Detectar Hardware MC-303', action: 'scanHardware' },
          { label: 'MIDI Bulks', labelEs: 'MIDI Bulks', disabled: !bulkEnabled, submenu: [
            { label: 'Send Bulk Dump (.syx)...', labelEs: 'Enviar Bulk Dump (.syx)...', action: 'sendBulkDump', disabled: !bulkEnabled },
            { label: 'Receive Bulk Dump (.syx)...', labelEs: 'Recibir Bulk Dump (.syx)...', action: 'fetchBulkDump', disabled: !bulkEnabled },
          ] },
          { label: 'Device Modes', labelEs: 'Modo Dispositivo', submenu: [
            { label: 'Sound Module Mode (DT1)', labelEs: 'Modo Módulo Sonido (DT1)', action: 'soundModuleMode' },
            { label: 'Groovebox Mode (DT1)', labelEs: 'Modo Groovebox (DT1)', action: 'grooveboxMode' },
          ] },
        ] },
        { separator: true },
        { label: 'Arpeggiator (Groove)...', labelEs: 'Arpegiador (Groove)...', action: 'openArpeggiator', shortcut: 'Ctrl+Shift+A' },
        { label: 'Chord Memory...', labelEs: 'Memoria de Acordes (Chord)...', action: 'openChordMemory', shortcut: 'Ctrl+Shift+C' },
        { label: 'Piano Roll (Sequencer)...', labelEs: 'Piano Roll (Secuenciador)...', action: 'openPianoRoll', shortcut: 'Ctrl+P' },
        { label: '16 Pads (MPC 4x4)...', labelEs: 'Matriz 16 Pads (MPC 4x4)...', action: 'openMpcPads', shortcut: 'Ctrl+Shift+P' },
        { separator: true },
        { label: 'Diagnostic Probe', labelEs: 'Sonda de Diagnóstico', action: 'diagnosticProbe' },
        { label: 'Live SysEx Inspector', labelEs: 'Inspector SysEx en Vivo', action: 'sysexInspector' },
        { label: 'Performance Deck', labelEs: 'Performance Deck', action: 'perfDeck' },
        { separator: true },
        { label: 'Audio & MIDI Settings', labelEs: 'Ajustes Audio y MIDI', action: 'audioMidiSettings', shortcut: 'Ctrl+,' },
      ],
    },
    {
      name: 'View',
      nameEs: 'Vista',
      items: [
        { label: 'Theme', labelEs: 'Tema', submenu: [
          { label: 'Toggle Dark / Light', labelEs: 'Alternar Claro / Oscuro', action: 'togglePolarity' },
          { separator: true },
          ...THEME_FAMILIES.map((f) => ({ label: f.label, labelEs: f.label, action: 'setThemeFamily', value: f.family })),
        ] },
        { label: 'Language', labelEs: 'Idioma', submenu: [
          { label: 'Español', labelEs: 'Español', action: 'switchLocale', value: 'es' },
          { label: 'English', labelEs: 'English', action: 'switchLocale', value: 'en' },
        ] },
        { separator: true },
        { label: 'Toggle Keyboard', labelEs: 'Mostrar / Ocultar Teclado', action: 'toggleKeyboard' },
      ],
    },
    { name: 'Help', nameEs: 'Ayuda', items: [{ label: 'About ABDRMC-303...', labelEs: 'Acerca de ABDRMC-303...', action: 'about' }] },
  ];
}

export function createNavRightHud(polarity, locale, cb = {}) {
  const el = document.createElement('div');
  el.className = 'mc303-nav-hud';

  const hwPill = createKitStatusPill(el, { label: 'HW', value: 'Scan', hasLed: true, lit: false });
  hwPill.pillEl.classList.add('mc303-clickable-pill');
  hwPill.pillEl.setAttribute('role', 'button');
  hwPill.pillEl.setAttribute('tabindex', '0');
  hwPill.pillEl.dataset.el = 'hw-scan';
  hwPill.pillEl.dataset.navPriority = '5';
  hwPill.pillEl.title = 'Detectar Roland MC-303 (MIDI SysEx / Puertos)';
  hwPill.pillEl.addEventListener('click', () => cb.onScanHardware?.());

  const audioPill = createKitStatusPill(el, { label: 'WASM', value: t('hud.audioIdle'), hasLed: true, lit: false });
  audioPill.pillEl.classList.add('mc303-audio-pill', 'mc303-clickable-pill');
  audioPill.pillEl.setAttribute('role', 'button');
  audioPill.pillEl.setAttribute('tabindex', '0');
  audioPill.pillEl.dataset.el = 'audio-enable';
  audioPill.pillEl.dataset.navPriority = '6';
  audioPill.pillEl.addEventListener('click', () => cb.onInitAudio?.());
  audioPill.pillEl.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); cb.onInitAudio?.(); } });

  const voicesPill = createKitStatusPill(el, { label: t('hud.voices'), value: '0/28', hasLed: false, lit: true });
  voicesPill.pillEl.dataset.navPriority = '1';

  const vuHost = document.createElement('div');
  vuHost.className = 'mc303-hud-vu';
  vuHost.dataset.navPriority = '4';
  el.appendChild(vuHost);
  const vuMeter = new CompactStereoVu(vuHost, { showModal: true, title: 'Stereo VU' });

  const midiLed = createMidiActivityLed(el, { label: t('hud.midi'), holdMs: 90, ariaLabel: t('hud.midi') });
  midiLed.element.dataset.navPriority = '4';

  const routeGroup = document.createElement('div');
  routeGroup.className = 'mc303-route-group';
  routeGroup.setAttribute('role', 'group');
  routeGroup.setAttribute('aria-label', 'MIDI Route');
  routeGroup.dataset.navPriority = '3';
  const routeBtns = {};
  for (const mode of ['int', 'ext', 'both']) {
    const rb = document.createElement('button');
    rb.type = 'button'; rb.className = 'mc303-route-btn';
    rb.textContent = mode === 'int' ? 'INT' : (mode === 'ext' ? 'EXT' : 'A+B');
    rb.setAttribute('aria-pressed', mode === 'int' ? 'true' : 'false');
    rb.addEventListener('click', () => cb.onRouteMode?.(mode));
    routeBtns[mode] = rb;
    routeGroup.appendChild(rb);
  }
  el.appendChild(routeGroup);

  const makeBtn = (dataEl, priority, onClick) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'abd-engine-btn'; b.dataset.el = dataEl;
    b.dataset.navPriority = priority;
    b.addEventListener('click', onClick);
    return b;
  };
  const modeGroup = document.createElement('div');
  modeGroup.className = 'mc303-route-group';
  modeGroup.setAttribute('role', 'group');
  modeGroup.setAttribute('aria-label', 'MC-303 Hardware Mode');
  modeGroup.dataset.navPriority = '3';
  const hwModeBtns = {};
  for (const [m, lbl, tip] of [['sound_module', 'MOD', 'Sound Module Mode (DT1)'], ['groovebox', 'GBX', 'Groovebox Mode (DT1)']]) {
    const mb = document.createElement('button');
    mb.type = 'button'; mb.className = 'mc303-route-btn'; mb.textContent = lbl; mb.title = tip;
    mb.setAttribute('aria-pressed', m === 'sound_module' ? 'true' : 'false');
    mb.addEventListener('click', () => cb.onHardwareMode?.(m));
    hwModeBtns[m] = mb;
    modeGroup.appendChild(mb);
  }
  const undoBtn = makeBtn('undo-btn', '4', () => cb.onUndo?.());
  undoBtn.disabled = true; undoBtn.innerHTML = UNDO_SVG; undoBtn.setAttribute('aria-label', t('navbar.undo'));
  const redoBtn = makeBtn('redo-btn', '3', () => cb.onRedo?.());
  redoBtn.disabled = true; redoBtn.innerHTML = REDO_SVG; redoBtn.setAttribute('aria-label', t('navbar.redo'));
  const midiBtn = makeBtn('audio-midi-btn', '5', () => cb.onOpenAudioMidi?.());
  midiBtn.textContent = 'MIDI';
  const themeBtn = makeBtn('theme-toggle', '3', () => cb.onToggleTheme?.());
  themeBtn.textContent = polarity === 'dark' ? 'Claro' : 'Oscuro';
  const langBtn = makeBtn('locale-toggle', '2', () => cb.onToggleLocale?.());
  langBtn.textContent = String(locale || 'es').toUpperCase();
  el.append(modeGroup, undoBtn, redoBtn, midiBtn, themeBtn, langBtn);

  return {
    el, vuMeter, voicesPill, midiLed,
    setRouteMode(mode) { for (const [k, btn] of Object.entries(routeBtns)) btn.setAttribute('aria-pressed', k === mode ? 'true' : 'false'); },
    setHardwareStatus(st = {}) {
      hwPill.setLit(Boolean(st.connected));
      hwPill.setValue(st.scanning ? '...' : (st.connected ? (st.portName || 'MC-303').slice(0, 12) : 'Scan'));
    },
    setHardwareMode(mode) { for (const [k, btn] of Object.entries(hwModeBtns)) btn.setAttribute('aria-pressed', k === mode ? 'true' : 'false'); },
    setHistoryStatus(st = {}) { undoBtn.disabled = !st.canUndo; redoBtn.disabled = !st.canRedo; },
    pulseMidi() { midiLed.pulse?.('tx'); },
    setAudioStatus(status, detail) {
      const ready = status === 'ready';
      audioPill.setLit(ready);
      audioPill.setValue(ready ? (detail || t('hud.audioReady')) : t('hud.audioIdle'));
    },
    setPolarity(pol) { themeBtn.textContent = pol === 'dark' ? 'Claro' : 'Oscuro'; },
    setLocale(loc) { langBtn.textContent = String(loc || 'es').toUpperCase(); },
    destroy() { vuMeter.destroy?.(); midiLed.destroy?.(); el.remove(); },
  };
}
