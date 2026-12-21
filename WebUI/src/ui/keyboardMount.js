import { createKeyboard } from '@abdsynths/midi-keyb';
import { UnitBindingScope, mountKeyboardMasterStrip } from '@abdsynths/shared/components/unit-kit';
import { MC303_ALL_PARAM_SPECS } from '@abdsynths/shared/components/SynthEngines/Mc303/mc303Blocks.js';
import { MC303_STANDALONE_UNIT_ID } from './drawerSetup.js';
import { t } from '../i18n/index.js';

const SPEC_BY_KEY = new Map(MC303_ALL_PARAM_SPECS.map((s) => [s.key, s]));

export function mountStandaloneKeyboard(keyboardEl, bridge, options = {}) {
  if (!keyboardEl) return null;
  keyboardEl.innerHTML = `
    <footer class="keyboard-container mc303-keyboard-footer" id="synth-keyboard-footer">
      <div class="keyboard-lower-section">
        <div class="wheels-block"><div id="pitch-wheel-container"></div><div id="mod-wheel-container"></div></div>
        <div class="kbd-octave-controls">
          <button id="oct-down" class="kbd-octave-btn" type="button"><span>OCT -</span><div class="kbd-octave-led" id="led-down"></div></button>
          <button id="oct-up" class="kbd-octave-btn" type="button"><span>OCT +</span><div class="kbd-octave-led" id="led-up"></div></button>
          <button type="button" id="kbd-transpose-btn" class="kbd-octave-btn kbd-transpose-btn" title="${t('keyboard.transposeTip')}" aria-pressed="false">
            <span>TR</span>
            <span class="kbd-transpose-val" id="kbd-transpose-val">0</span>
            <div class="kbd-octave-led" id="led-transpose"></div>
          </button>
        </div>
        <div id="piano-keyboard"></div>
        <div class="kbd-master-volume" id="kbd-master-volume"></div>
      </div>
    </footer>`;
  let transposeSt = 0;
  const shiftNote = (n) => Math.max(0, Math.min(127, n + transposeSt));
  const kbd = createKeyboard({
    containerId: 'piano-keyboard',
    wheelPitchId: 'pitch-wheel-container',
    wheelModId: 'mod-wheel-container',
    octUpId: 'oct-up',
    octDownId: 'oct-down',
    ledUpId: 'led-up',
    ledDownId: 'led-down',
    transposeBtnId: 'kbd-transpose-btn',
    transposeValId: 'kbd-transpose-val',
    transposeLedId: 'led-transpose',
    onTransposeChange: (st) => { transposeSt = Number(st) || 0; },
    onNoteOn: (n, v) => { const nn = shiftNote(n); options.onNoteInput?.(nn, true); bridge.noteOn(nn, v); options.onNoteSelect?.(nn); },
    onNoteOff: (n) => { const nn = shiftNote(n); options.onNoteInput?.(nn, false); bridge.noteOff(nn); },
    onPitchBend: (v) => bridge.setPitchBend?.(v),
    onModWheel: (v) => bridge.setModWheel?.(v),
    onSustainChange: (d) => bridge.setSustainPedal?.(d),
    onPanic: () => bridge.allNotesOff?.(),
    onCollapseChange: (c) => document.getElementById('synth-keyboard-footer')?.classList.toggle('collapsed', c),
    config: {
      numOctaves: 4,
      fixedOctaves: true,
      startNote: 36,
      maxOctaveShift: 3,
      velocitySource: 'yPosition',
      velocityCurve: 'normal',
      enableCollapse: true,
      enableIvoryTexture: true,
      enableQwerty: true,
      showQwertyLabels: true,
      enableHold: false,
      enableRetrig: false,
      enableTouch: true,
    },
  });

  const masterHost = keyboardEl.querySelector('#kbd-master-volume');
  const scope = new UnitBindingScope();
  let locale = options.locale === 'en' ? 'en' : 'es';
  const masterStrip = masterHost ? mountKeyboardMasterStrip(masterHost, {
    bridge,
    scope,
    unitId: MC303_STANDALONE_UNIT_ID,
    tuneSpec: SPEC_BY_KEY.get('p1.fine'),
    panSpec: SPEC_BY_KEY.get('tone.pan'),
    volumeSpec: SPEC_BY_KEY.get('tone.level'),
    getLocale: () => locale,
    size: 48,
    numLeds: 15,
  }) : null;
  scope.sync(bridge?.getState?.() || {}, bridge);
  const unsub = bridge?.onStateChange?.((st) => scope.sync(st, bridge));

  return {
    ...kbd,
    setLocale: (nextLoc) => {
      locale = nextLoc === 'en' ? 'en' : 'es';
      masterStrip?.setLocale?.(locale);
      const tr = keyboardEl.querySelector('#kbd-transpose-btn');
      if (tr) tr.title = t('keyboard.transposeTip');
    },
    destroy: () => { unsub?.(); masterStrip?.destroy?.(); scope.destroy(); kbd?.destroy?.(); },
  };
}
