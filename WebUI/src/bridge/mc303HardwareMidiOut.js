import { MC303_ALL_PARAM_SPECS, buildMc303DrumPadBlock } from '@abdsynths/shared/components/SynthEngines/Mc303/mc303Blocks.js';
import rolandMc303Spec from '@abdsynths/shared/contracts/roland_mc303_parameter_spec.json' with { type: 'json' };
import { kitSpecToNorm } from '@abdsynths/shared/components/unit-kit';

const MC303_PARAMETER_SPEC = rolandMc303Spec;
const MC303_PARAM_LOOKUP = new Map(rolandMc303Spec.parameters.map((p) => [p.id, p]));

const UI_SPEC_MAP = new Map(MC303_ALL_PARAM_SPECS.map((s) => [s.key, s]));
const DRUM_UI_MAP = new Map(
  [...buildMc303DrumPadBlock(36).basic, ...buildMc303DrumPadBlock(36).expanded]
    .map((s) => [s.key.replace('drum.36.', ''), s]),
);

function rolandChecksum(bytes) {
  let sum = 0;
  for (const b of bytes) sum += b & 0x7f;
  return (128 - (sum % 128)) & 0x7f;
}

function toWireVal(contractParam, uiSpec, value) {
  if (contractParam.type === 'boolean' || uiSpec?.kind === 'toggle') return value >= 0.5 ? 127 : 0;
  if (contractParam.type === 'choice' || uiSpec?.kind === 'segmented') {
    return Math.max(contractParam.min ?? 0, Math.min(contractParam.max ?? 127, Math.round(value)));
  }
  const norm = uiSpec ? kitSpecToNorm(uiSpec, value) : Math.max(0, Math.min(1, Number(value) || 0));
  if (contractParam.wire === 'Nrpn' && contractParam.nrpnMsb === 1) {
    return Math.max(14, Math.min(114, Math.round(14 + norm * 100)));
  }
  return Math.max(0, Math.min(127, Math.round(norm * 127)));
}

export function encodeMc303ParamMidiMessages(key, value, channel1To16 = 1, devId = 0x10) {
  const num = Number(value);
  if (!key || !Number.isFinite(num)) return [];
  const ch = (Math.max(1, Math.min(16, Number(channel1To16) || 1)) - 1) & 0x0f;

  if (key.startsWith('drum.')) {
    const m = /^drum\.(\d+)\.([a-zA-Z]+)$/.exec(key);
    if (!m) return [];
    const note = Math.max(0, Math.min(127, Number(m[1])));
    const field = m[2];
    const contractId = `drum.pad${field[0].toUpperCase()}${field.slice(1)}`;
    const cp = MC303_PARAM_LOOKUP.get(contractId);
    if (!cp || cp.wire !== 'Nrpn') return [];
    const val7 = toWireVal(cp, DRUM_UI_MAP.get(field), num);
    return [
      new Uint8Array([0xb9, 99, cp.nrpnMsb & 0x7f]),
      new Uint8Array([0xb9, 98, note & 0x7f]),
      new Uint8Array([0xb9, 6, val7 & 0x7f]),
    ];
  }

  const cp = MC303_PARAM_LOOKUP.get(key);
  if (!cp || cp.wire === 'None') return [];
  const val7 = toWireVal(cp, UI_SPEC_MAP.get(key), num);

  if (cp.wire === 'CC' && Number.isInteger(cp.cc)) {
    return [new Uint8Array([0xb0 | ch, cp.cc & 0x7f, val7 & 0x7f])];
  }
  if (cp.wire === 'Nrpn' && Number.isInteger(cp.nrpnMsb) && Number.isInteger(cp.nrpnLsb)) {
    return [
      new Uint8Array([0xb0 | ch, 99, cp.nrpnMsb & 0x7f]),
      new Uint8Array([0xb0 | ch, 98, cp.nrpnLsb & 0x7f]),
      new Uint8Array([0xb0 | ch, 6, val7 & 0x7f]),
    ];
  }
  if (cp.wire === 'SysEx') {
    const addr = MC303_PARAMETER_SPEC.wireTopology?.sysex?.paramAddresses?.[key];
    if (!Array.isArray(addr) || addr.length !== 3) return [];
    const body = [addr[0] & 0x7f, addr[1] & 0x7f, addr[2] & 0x7f, val7 & 0x7f];
    return [new Uint8Array([0xf0, 0x41, devId & 0x7f, 0x42, 0x12, ...body, rolandChecksum(body), 0xf7])];
  }
  return [];
}
