/**
 * ABDRMC303 — ui/mc303ToolsModals.js
 * Canonical ABDShared GrooveArpeggiatorModal + PianoRollModal controller.
 */

import '@abdsynths/shared/components/Arpeggiator/styles/groove-arpeggiator-modal.css';
import '@abdsynths/shared/assets/styles/components/mpc-pad-matrix.css';
import '@abdsynths/shared/assets/styles/components/mpc-pad-modal.css';
import { GrooveArpeggiatorModal, MidiMonitorModal, PianoRollModal } from '@abdsynths/shared/components';
import { MpcPadModal } from '@abdsynths/shared/components/Pads/MpcPadModal.js';
import { attachMc303ImportBar } from './mc303ImportBar.js';
import { createMc303ChordController } from './mc303ChordModal.js';

const MC303_ARP_RATES = ['1/2', '1/4', '1/8 D', '1/8', '1/8 S', '1/8 T', '1/16', '1/16 S', '1/16 T', '1/32']
  .map((id) => ({ id, label: id, stepsPerBeat: id.startsWith('1/32') ? 8 : id.startsWith('1/16') ? 4 : id.startsWith('1/8') ? 2 : 1 }));

export function createMc303ToolsController(bridge, getLocale, { onNoteSelect } = {}) {
  let arpModal = null;
  let pr = null;
  let padModal = null;
  let midiMon = null;
  const chordCtrl = createMc303ChordController(bridge, getLocale);
  let lastPadSig = '';
  let timer = null;
  let bpm = 120;
  const transpose = { mode: false, offset: 0 };
  const seqState = { bars: 1, ppq: 96, mode: 'chromatic', notes: [] };

  function stopPlayback() {
    if (timer) { clearInterval(timer); timer = null; }
    pr?.setPlaying?.(false);
    bridge.allNotesOff?.();
  }

  function startPlayback(seq) {
    stopPlayback();
    const notes = Array.isArray(seq?.notes) ? seq.notes : [];
    if (!notes.length) return;
    const ppq = seq.ppq || 96;
    const totalTicks = Math.max(ppq * 4, (seq.bars || 1) * ppq * 4);
    const msPerTick = 60000 / (bpm * ppq);
    let tick = 0;
    const activeOff = new Map();
    pr?.setPlaying?.(true);
    timer = setInterval(() => {
      const next = tick + 4;
      for (const [n, offTick] of activeOff.entries()) {
        if (tick >= offTick) { bridge.noteOff?.(n); activeOff.delete(n); }
      }
      for (const n of notes) {
        if (n.startTick >= tick && n.startTick < next) {
          const nn = Math.max(0, Math.min(127, n.midiNote + transpose.offset));
          bridge.noteOn?.(nn, (n.velocity || 100) / 127);
          activeOff.set(nn, n.startTick + n.durationTicks);
        }
      }
      tick = next >= totalTicks ? 0 : next;
      pr?.setPlayhead?.(tick);
    }, Math.max(8, Math.round(msPerTick * 4)));
  }

  const importCtx = () => ({
    pr, seqState, transpose, getBpm: () => bpm, setBpm: (v) => { bpm = v; },
    getLocale, startPlayback, stopPlayback,
  });

  function pushArpConfig() {
    const st = arpModal?.state;
    if (!st) return;
    const rateObj = MC303_ARP_RATES.find((r) => r.id === st.rate);
    void bridge.setArpConfig?.({
      ...st,
      stepsPerBeat: rateObj?.stepsPerBeat ?? 4,
    });
  }

  function openArpeggiator() {
    if (!arpModal) {
      arpModal = new GrooveArpeggiatorModal({
        partIndex: 0,
        locale: getLocale(),
        stepCount: 32,
        maxOctaves: 3,
        swingMin: 50,
        swingMax: 100,
        rates: MC303_ARP_RATES,
        initialState: { enabled: false, motif: 0, octaves: 1, rate: '1/16', gate: 50, swing: 50 },
        onParamChange: pushArpConfig,
        onStepChange: pushArpConfig,
      });
    }
    arpModal.open?.();
  }

  function openPianoRoll() {
    if (!pr) {
      pr = new PianoRollModal({
        title: getLocale() === 'es' ? 'ABDRMC-303 — Piano Roll' : 'ABDRMC-303 — Piano Roll',
        locale: getLocale(),
        bars: seqState.bars,
        ppq: seqState.ppq,
        mode: (bridge.getParam?.('mode.drum') ?? 0) >= 0.5 ? 'drum' : 'chromatic',
        notes: seqState.notes,
        onAuditionNote: (note, down) => (down ? bridge.noteOn?.(note, 0.85) : bridge.noteOff?.(note)),
        onClose: () => {
          stopPlayback();
          const cur = pr?.getSequence?.();
          if (cur) Object.assign(seqState, cur);
        },
      });
    }
    pr.open?.();
    attachMc303ImportBar(importCtx());
  }

  function buildPadPartState() {
    const isDrum = (bridge.getParam?.('mode.drum') ?? 0) >= 0.5;
    if (!isDrum) {
      return {
        kind: 'chromatic',
        name: bridge.getPresetName?.() || 'Tone',
        drumKitPads: [],
      };
    }
    const notes = bridge.getDrumKitNotes?.() || [];
    const drumKitPads = notes.map((note) => {
      const name = bridge.getDrumPadLabel?.(note) || `#${note}`;
      const choke = Math.round(Number(bridge.getParam?.(`drum.${note}.muteGroup`) ?? 0)) || 0;
      return { note, name, choke };
    });
    return {
      kind: 'drum_map',
      name: bridge.getActiveDrumKitName?.() || bridge.getPresetName?.() || 'Drum Kit',
      drumKitPads,
    };
  }

  function syncPads(force = false) {
    if (!padModal) return;
    const ps = buildPadPartState();
    const sig = `${ps.kind}|${ps.name}|${ps.drumKitPads.map((p) => `${p.note}:${p.name}:${p.choke}`).join(',')}`;
    if (!force && sig === lastPadSig) return;
    lastPadSig = sig;
    padModal.syncPart(0, ps);
  }

  function openMpcPads() {
    if (!padModal) {
      padModal = new MpcPadModal({
        partIndex: 0,
        locale: getLocale(),
        bpm,
        onPadTrigger: (_part, _idx, note, vel) => {
          bridge.noteOn?.(note, Math.max(0.01, Math.min(1, (vel ?? 100) / 127)));
          onNoteSelect?.(note);
        },
        onPadRelease: (_part, _idx, note) => {
          bridge.noteOff?.(note);
        },
      });
    }
    syncPads(true);
    padModal.open(0);
  }

  function openMidiMonitor() {
    if (!midiMon) {
      midiMon = new MidiMonitorModal({ id: 'mc303-midi-monitor', title: 'ABDRMC-303 — MIDI Monitor', locale: getLocale() });
      midiMon.wrapBridge(bridge, { dir: 'int', source: 'ABDRMC303' });
    }
    midiMon.toggle();
  }

  function setLocale(nextLoc) {
    chordCtrl.setLocale(nextLoc);
    midiMon?.setLocale?.(nextLoc);
    if (padModal) { padModal.setLocale(nextLoc); syncPads(true); }
  }

  function destroy() {
    stopPlayback();
    chordCtrl.destroy();
    arpModal?.destroy?.(); arpModal = null;
    pr?.destroy?.(); pr = null;
    padModal?.destroy?.(); padModal = null;
    midiMon?.destroy?.(); midiMon = null;
  }

  return {
    openArpeggiator, openChordMemory: () => chordCtrl.open(), recordChordNote: (n, on) => chordCtrl.recordNote(n, on),
    openPianoRoll, openMpcPads, openMidiMonitor, syncPads, setLocale, destroy,
  };
}
