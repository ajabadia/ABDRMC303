import '@abdsynths/midi-keyb/keyboard.css';
import { createKeyboard } from '@abdsynths/midi-keyb';
import '@abdsynths/shared/styles/core';
import './styles/mc303-shared-styles.css';
import './styles/mc303-standalone.css';

import { mountStandaloneSynthApp } from '@abdsynths/shared/standalone-host';
import { createMc303EnginePanel } from '@abdsynths/shared/components/SynthEngines/Mc303/Mc303EnginePanel.js';
import rolandMc303Contract from '@abdsynths/shared/contracts/roland_mc303.json';
import manifest from '../../synth.manifest.json';
import { PARAMETERS_SPEC } from './contracts/registry.gen.js';
import { createMc303Bridge } from './bridge/mc303Bridge.js';
import * as i18n from './i18n/index.js';
import { createMc303FxRackController } from './ui/mc303FxRack.js';

export function mountStandaloneMc303(rootEl, options = {}) {
  return mountStandaloneSynthApp(rootEl, {
    manifest,
    createBridge: () => createMc303Bridge({ autoStart: false }),
    createPanel: (el, br, opts) => createMc303EnginePanel(el, br, opts),
    createFxRack: createMc303FxRackController,
    openBankModal: (opts) => import('./ui/bankSetup.js').then((m) => m.openMc303UnifiedBankModal(opts)),
    hardwareContract: rolandMc303Contract,
    parameters: PARAMETERS_SPEC.parameters,
    i18n,
    maxVoices: 28,
    aboutRepo: 'ajabadia/ABDRMC303',
    aboutVersion: '0.1.0',
    aboutImageSrc: './assets/models/roland-mc303.webp',
    keyboardSpecs: {
      createKeyboardFn: (opts) => createKeyboard(opts),
      tuneSpec: { key: 'osc.detune', label: 'Fine', labelEs: 'Afin.', min: -50, max: 50, defaultValue: 0, bipolar: true },
      panSpec: { key: 'amp.pan', label: 'Pan', labelEs: 'Pan', min: -1, max: 1, defaultValue: 0, bipolar: true },
      volumeSpec: { key: 'amp.level', label: 'Level', labelEs: 'Volumen', min: 0, max: 1.5, defaultValue: 0.85 },
    },
    randomizeParams: [
      { key: 'tvf.cutoff', min: 250, max: 12000, step: 1 },
      { key: 'tvf.resonance', min: 0, max: 0.8, step: 0.01 },
      { key: 'fx.reverbMix', min: 0, max: 0.6, step: 0.01 },
    ],
    extraActions: (action, _value, { panel }) => {
      if (action === 'tabTone') { panel?.shell?.selectTab?.('tone', false); return true; }
      if (action === 'tabDrum') { panel?.shell?.selectTab?.('drum', false); return true; }
      if (action === 'tabOverview') { panel?.shell?.selectTab?.('overview', false); return true; }
      return false;
    },
    options,
  });
}

if (typeof document !== 'undefined' && document.getElementById('app')) void mountStandaloneMc303(document.getElementById('app'));
