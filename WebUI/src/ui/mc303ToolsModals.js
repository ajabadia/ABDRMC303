/**
 * ABDRMC303 — ui/mc303ToolsModals.js
 * Canonical ABDShared GrooveArpeggiatorModal + PianoRollModal controller.
 */

import '@abdsynths/shared/components/Arpeggiator/styles/groove-arpeggiator-modal.css';
import '@abdsynths/shared/assets/styles/components/mpc-pad-matrix.css';
import '@abdsynths/shared/assets/styles/components/mpc-pad-modal.css';
import { GrooveArpeggiatorModal } from '@abdsynths/shared/components/Arpeggiator/GrooveArpeggiatorModal.js';
import { MidiMonitorModal } from '@abdsynths/shared/components/MidiMonitor/index.js';
import { PianoRollModal } from '@abdsynths/shared/components/PianoRoll/pianoRollModal.js';
import { MpcPadModal } from '@abdsynths/shared/components/Pads/MpcPadModal.js';
import { attachMc303ImportBar } from './mc303ImportBar.js';
import { createMc303ChordController } from './mc303ChordModal.js';
import { createMc303MidiFx } from './mc303MidiFx.js';

const MC303_ARP_RATES = ['1/2', '1/4', '1/8 D', '1/8', '1/8 S', '1/8 T', '1/16', '1/16 S', '1/16 T', '1/32']
  .map((id) => ({ id, label: id, stepsPerBeat: id.startsWith('1/32') ? 8 : id.startsWith('1/16') ? 4 : id.startsWith('1/8') ? 2 : 1 }));

export function createMc303ToolsController(bridge, getLocale, { onNoteSelect } = {}) {
  let arpModal = null, pr = null, padModal = null, midiMon = null, lastPadSig = '', timer = null, bpm = 120;
  const chordCtrl = createMc303ChordController(bridge, getLocale);
  const midiFx = createMc303MidiFx(bridge, getLocale, { bpm });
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
      for (const [n, offTick] of activeOff.entries()) if (tick >= offTick) { midiFx.noteOff(n); activeOff.delete(n); }
      for (const n of notes) {
        if (n.startTick >= tick && n.startTick < next) {
          const nn = Math.max(0, Math.min(127, n.midiNote + transpose.offset));
          midiFx.noteOn(nn, (n.velocity || 100) / 127);
          activeOff.set(nn, n.startTick + n.durationTicks);
        }
      }
      tick = next >= totalTicks ? 0 : next;
      pr?.setPlayhead?.(tick);
    }, Math.max(8, Math.round(msPerTick * 4)));
  }

  const importCtx = () => ({ pr, seqState, transpose, getBpm: () => bpm, setBpm: (v) => { bpm = v; }, getLocale, startPlayback, stopPlayback });
  function pushArpConfig() {
    const st = arpModal?.state; if (!st) return;
    const rateObj = MC303_ARP_RATES.find((r) => r.id === st.rate);
    void bridge.setArpConfig?.({ ...st, stepsPerBeat: rateObj?.stepsPerBeat ?? 4 });
  }

  function openArpeggiator() {
    if (!arpModal) {
      arpModal = new GrooveArpeggiatorModal({
        partIndex: 0, locale: getLocale(), stepCount: 32, maxOctaves: 3, swingMin: 50, swingMax: 100, rates: MC303_ARP_RATES,
        initialState: { enabled: false, motif: 0, octaves: 1, rate: '1/16', gate: 50, swing: 50 },
        onParamChange: pushArpConfig, onStepChange: pushArpConfig,
      });
    }
    arpModal.open?.();
  }

  function openPianoRoll() {
    const mode = (bridge.getParam?.('mode.drum') ?? 0) >= 0.5 ? 'drum' : 'chromatic';
    if (!pr) {
      pr = new PianoRollModal({
        title: 'ABDRMC-303 — Piano Roll', locale: getLocale(), bars: seqState.bars, ppq: seqState.ppq, mode, notes: seqState.notes,
        onAuditionNote: (note, down) => {
          if (down && transpose.mode) {
            transpose.offset = note - 60; transpose.mode = false;
            const trBtn = pr.el?.querySelector?.('.abd-seq-lib-bar button[aria-pressed]');
            if (trBtn) { trBtn.setAttribute('aria-pressed', 'false'); trBtn.textContent = `TRANSPOSE ${transpose.offset >= 0 ? '+' : ''}${transpose.offset}`; }
            return;
          }
          if (down) midiFx.noteOn(note, 0.85); else midiFx.noteOff(note);
        },
        onClose: () => { stopPlayback(); const cur = pr?.getSequence?.(); if (cur) Object.assign(seqState, cur); },
      });
    } else pr.setMode?.(mode);
    pr.open?.();
    attachMc303ImportBar(importCtx());
  }

  function buildPadPartState() {
    const isDrum = (bridge.getParam?.('mode.drum') ?? 0) >= 0.5;
    if (!isDrum) return { kind: 'chromatic', allowedModes: ['chromatic', 'chords', '16_levels'], name: bridge.getPresetName?.() || 'Tone', drumKitPads: [] };
    const notes = bridge.getDrumKitNotes?.() || [];
    const drumKitPads = notes.map((note) => ({
      note, name: bridge.getDrumPadLabel?.(note) || `#${note}`,
      choke: Math.round(Number(bridge.getParam?.(`drum.${note}.muteGroup`) ?? 0)) || 0,
    }));
    return { kind: 'drum_map', allowedModes: ['drum', '16_levels'], name: bridge.getActiveDrumKitName?.() || bridge.getPresetName?.() || 'Drum Kit', drumKitPads };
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
        partIndex: 0, locale: getLocale(), bpm,
        onPadTrigger: (_part, _idx, note, vel) => { midiFx.noteOn(note, Math.max(0.01, Math.min(1, (vel ?? 100) / 127))); onNoteSelect?.(note); },
        onPadRelease: (_part, _idx, note) => { midiFx.noteOff(note); },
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
    chordCtrl.setLocale(nextLoc); midiFx.setLocale(nextLoc); arpModal?.setLocale?.(nextLoc); pr?.setLocale?.(nextLoc); midiMon?.setLocale?.(nextLoc);
    if (padModal) { padModal.setLocale(nextLoc); syncPads(true); }
  }

  function destroy() {
    stopPlayback(); chordCtrl.destroy(); midiFx.destroy();
    arpModal?.destroy?.(); arpModal = null; pr?.destroy?.(); pr = null;
    padModal?.destroy?.(); padModal = null; midiMon?.destroy?.(); midiMon = null;
  }

  return {
    openArpeggiator, openChordMemory: () => chordCtrl.open(), recordChordNote: (n, on) => chordCtrl.recordNote(n, on),
    handleKeyboardNote: (n, on, vel = 0.85) => { chordCtrl.recordNote(n, on); if (on) midiFx.noteOn(n, vel); else midiFx.noteOff(n); return true; },
    openMidiEffects: (algoId) => midiFx.openMidiEffects(algoId),
    openMidiLearn: () => midiFx.openMidiLearn(),
    startMidiLearn: () => midiFx.startMidiLearn(),
    handleMidiBytes: (data, portName) => midiFx.handleMidiBytes(data, portName),
    openPianoRoll, openMpcPads, openMidiMonitor, syncPads, setLocale, destroy,
  };
}
