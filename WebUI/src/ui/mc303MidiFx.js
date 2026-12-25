import '@abdsynths/shared/components/MidiFaceplates/styles/midi-faceplates.css';
import { MidiFaceplateModal } from '@abdsynths/shared/components/MidiFaceplates/MidiFaceplateModal.js';
import { createStandaloneMidiFxChain } from '@abdsynths/shared/components/MidiFaceplates/StandaloneMidiFxChain.js';
import { createStandaloneMidiLearn } from '@abdsynths/shared/components/midiLearn.js';
import { PARAMETERS_SPEC } from '../contracts/registry.gen.js';

export function createMc303MidiFx(bridge, getLocale, { bpm = 120 } = {}) {
  let midiModal = null;
  const midiFx = createStandaloneMidiFxChain({
    partCount: 1,
    bpm,
    emitNoteOn: (_p, n, v) => bridge.noteOn?.(n, v),
    emitNoteOff: (_p, n) => bridge.noteOff?.(n),
    isNativeChasePart: () => false,
  });
  const midiModalBridge = midiFx.createModalBridge(0);
  const unsubBridge = bridge.onStateChange?.(() => midiModal?.sync?.()) || null;

  const midiLearn = createStandaloneMidiLearn(bridge, {
    parameters: PARAMETERS_SPEC.parameters,
    synthName: 'ABDRMC303',
    storagePrefix: 'abdrmc303.midiLearn.',
    getLocale,
  });

  function openMidiEffects(algoId = 'chase') {
    if (!midiModal) {
      midiModal = new MidiFaceplateModal({
        partIndex: 0, partCount: 1, mode: 'fx_rack', algoId, locale: getLocale(), bridge: midiModalBridge,
      });
    }
    midiModal.toggle(0, algoId, midiModalBridge);
  }

  return {
    noteOn: (n, v) => midiFx.noteOn(0, n, v),
    noteOff: (n) => midiFx.noteOff(0, n),
    openMidiEffects,
    openMidiLearn: () => midiLearn.toggleDrawer(),
    startMidiLearn: () => midiLearn.start(),
    handleMidiBytes: (data, portName) => midiLearn.handleMidiBytes(data, portName),
    midiLearn,
    setLocale: (loc) => { midiModal?.setLocale?.(loc); },
    destroy() {
      unsubBridge?.();
      midiFx.destroy?.();
      midiModal?.destroy?.();
      midiModal = null;
      midiLearn.destroy();
    },
  };
}
