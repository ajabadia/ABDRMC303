export function computeRolandChecksum(bytes) {
  let sum = 0;
  for (const b of bytes) sum += b & 0x7f;
  return (128 - (sum % 128)) & 0x7f;
}

export function buildMc303ModeSysEx(mode = 'sound_module', devId = 0x10) {
  const addrAndVal = [0x00, 0x40, 0x00, 0x7f, mode === 'groovebox' ? 0x01 : 0x00];
  return new Uint8Array([0xf0, 0x41, devId & 0x7f, 0x00, 0x03, 0x12, ...addrAndVal, computeRolandChecksum(addrAndVal), 0xf7]);
}

export const buildSoundModuleModeSysEx = (devId = 0x10) => buildMc303ModeSysEx('sound_module', devId);
