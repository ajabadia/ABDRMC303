import { describe, expect, it } from 'vitest';
import { encodeMc303ParamMidiMessages } from '../WebUI/src/bridge/mc303HardwareMidiOut.js';

describe('MC-303 contract-driven MIDI CC / NRPN / SysEx encoding', () => {
  it('encodes CC parameters (fx.reverbSend CC91, voice.portaOn CC65)', () => {
    const rev = encodeMc303ParamMidiMessages('fx.reverbSend', 0.5, 2);
    expect(rev).toHaveLength(1);
    expect(Array.from(rev[0])).toEqual([0xb1, 91, 64]);

    const porta = encodeMc303ParamMidiMessages('voice.portaOn', 1, 1);
    expect(Array.from(porta[0])).toEqual([0xb0, 65, 127]);
  });

  it('encodes Part NRPN (lfo.rate MSB=1 LSB=8) and Drum Pad NRPN on Ch 10', () => {
    const lfo = encodeMc303ParamMidiMessages('lfo.rate', 20, 1);
    expect(lfo.map((u) => Array.from(u))).toEqual([
      [0xb0, 99, 1], [0xb0, 98, 8], [0xb0, 6, 114],
    ]);
    const lfoMin = encodeMc303ParamMidiMessages('lfo.rate', 0.05, 1);
    expect(lfoMin[2][2]).toBe(14);

    const drum = encodeMc303ParamMidiMessages('drum.36.pitch', 0, 1);
    expect(drum.map((u) => Array.from(u))).toEqual([
      [0xb9, 99, 24], [0xb9, 98, 36], [0xb9, 6, 64],
    ]);
  });

  it('encodes Roland GS SysEx DT1 with valid 7-bit checksum for FX macros', () => {
    const syx = encodeMc303ParamMidiMessages('fx.reverbMacro', 4, 1);
    expect(syx).toHaveLength(1);
    const bytes = Array.from(syx[0]);
    expect(bytes.slice(0, 8)).toEqual([0xf0, 0x41, 0x10, 0x42, 0x12, 0x40, 0x01, 0x30]);
    expect(bytes[8]).toBe(4);
    const sum = (0x40 + 0x01 + 0x30 + 4) & 0x7f;
    expect(bytes[9]).toBe((128 - sum) & 0x7f);
    expect(bytes[10]).toBe(0xf7);
  });
});
