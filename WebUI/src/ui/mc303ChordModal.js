/**
 * ABDRMC303 — ui/mc303ChordModal.js
 * Floating ABDShared ChordModal wired to MC-303 bridge.
 */

import '@abdsynths/shared/assets/styles/components/chord-modal.css';
import { ChordModal, intervalsForChord } from '@abdsynths/shared/components/ChordMemory/index.js';

export function createMc303ChordController(bridge, getLocale) {
  let modal = null;
  let chordType = 1;
  let chordRoot = 0;
  let chordEnabled = false;
  let intervals = [0, 4, 7];

  const syncBridge = () => {
    bridge.setChordConfig?.({ enabled: chordEnabled, intervals });
  };

  function ensure() {
    if (modal) return modal;
    modal = new ChordModal({
      locale: getLocale(),
      showRootKey: false,
      showPolyTab: false,
      showHwButtons: false,
      showMemoryType: false,
      initialState: { chordEnabled, chordRoot, chordType, intervals },
      onParamChange: (key, value) => {
        if (key === 'chordEnabled') {
          chordEnabled = Boolean(value);
          syncBridge();
        } else if (key === 'chordRoot') {
          chordRoot = Number(value) || 0;
        } else if (key === 'chordType') {
          chordType = Number(value) || 0;
          intervals = intervalsForChord(chordType);
          modal?.setIntervals(intervals);
          syncBridge();
        }
      },
      onIntervalsChange: (next) => {
        intervals = Array.isArray(next) && next.length ? next.slice() : [0];
        syncBridge();
      },
    });
    return modal;
  }

  return {
    open: () => {
      const m = ensure();
      if (m.isOpen()) m.close();
      else m.open('chord');
    },
    recordNote: (note, on) => {
      if (!on || !modal?.state?.learnMode) return;
      modal.captureNote(note);
    },
    setLocale: (loc) => modal?.setLocale?.(loc),
    destroy: () => {
      chordEnabled = false;
      syncBridge();
      modal?.destroy?.();
      modal = null;
    },
  };
}
