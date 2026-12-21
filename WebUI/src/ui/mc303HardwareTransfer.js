/**
 * ABDRMC303 — ui/mc303HardwareTransfer.js
 * MC-303 Bulk Dump (patterns/songs/parameters .syx) via canonical ABDShared HardwareTransferModal.
 */

import { openHardwareTransferModal } from '@abdsynths/shared/components/BankManager/hardwareTransferModal.js';
import { createWorkspaceStorageDriver } from '@abdsynths/shared/utils/BanksStorage/index.js';
import { bytesToBase64 } from '@abdsynths/bank-manager-workspace';

const splitSysexFrames = (u) => {
  const out = []; let s = -1;
  for (let i = 0; i < u.length; ++i) { if (u[i] === 0xf0) s = i; else if (u[i] === 0xf7 && s >= 0) { out.push(u.subarray(s, i + 1)); s = -1; } }
  return out;
};

const rolandChecksum = (bytes) => (128 - (bytes.reduce((s, b) => s + (b & 0x7f), 0) & 0x7f)) & 0x7f;

const buildFrame = (cmd, payload) => {
  const sum = rolandChecksum(payload);
  return new Uint8Array([0xf0, 0x41, 0x10, 0x00, 0x03, cmd, ...payload, sum, 0xf7]);
};

export const MC303_SYSEX_CONTRACT = {
  modelId: 'roland-mc303',
  displayName: 'Roland MC-303 (Bulk Dump)',
  bankCapacity: 64,
  interMessageDelayMs: 25,
  dumpTimeoutMs: 3500,
  midi: { defaultChannel: 1 },
  buildDumpRequest(slot) {
    if (slot === 'all') return buildFrame(0x11, [0x01, 0x00, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00]);
    const s = Math.max(0, Math.min(127, Number(slot) || 0));
    return buildFrame(0x11, [0x01, 0x00, s, 0x00, 0x00, 0x00, 0x00, 0x40]);
  },
  buildPatchSysEx(rawData, slot) {
    if (rawData instanceof Uint8Array && rawData[0] === 0xf0 && rawData[rawData.length - 1] === 0xf7) return rawData;
    const s = Math.max(0, Math.min(127, Number(slot) || 0));
    return buildFrame(0x12, [0x01, 0x00, s, 0x00, ...(rawData || [])]);
  },
  parsePatchSysEx(frame) {
    if (!frame || frame.length < 12 || frame[0] !== 0xf0 || frame[1] !== 0x41 || frame[3] !== 0x00 || frame[4] !== 0x03 || frame[5] !== 0x12) return null;
    return { slot: frame[8] & 0x7f, name: `MC303_${String((frame[8] & 0x7f) + 1).padStart(3, '0')}`, rawData: frame };
  },
  parseDumpResponse(frame) {
    const p = this.parsePatchSysEx(frame);
    return p ? [p] : [];
  },
};

const MAX_BULK_FILE_BYTES = 4 * 1024 * 1024;

function sanitizeSyxFileName(rawName) {
  const base = String(rawName || '').split(/[\\/]/).pop() || '';
  const cleaned = base.replace(/\.\.+/g, '_').replace(/[^A-Za-z0-9._-]/g, '_').replace(/^\.+/, '');
  const stem = cleaned.replace(/\.syx$/i, '') || `mc303_bulk_${Date.now()}`;
  return `${stem.slice(0, 64)}.syx`;
}

export function openMc303BulkFetch({ locale = 'es' } = {}) {
  const storageDriver = createWorkspaceStorageDriver({});
  return openHardwareTransferModal({
    mode: 'fetch',
    contract: MC303_SYSEX_CONTRACT,
    allContracts: [MC303_SYSEX_CONTRACT],
    locale,
    onImportSysexBytes: async (sysexBytes, info) => {
      if (!storageDriver?.writeFileAtomic || !sysexBytes?.length) return;
      const name = sanitizeSyxFileName(info?.suggestedName);
      await storageDriver.writeFileAtomic(`Roland/MC-303/Dumps/${name}`, bytesToBase64(sysexBytes), 'base64');
    },
  });
}

export function openMc303BulkSend({ locale = 'es' } = {}) {
  const inp = document.createElement('input');
  inp.type = 'file';
  inp.accept = '.syx,.mid';
  inp.onchange = async () => {
    const file = inp.files?.[0];
    if (!file || file.size <= 0 || file.size > MAX_BULK_FILE_BYTES) return;
    const bytes = new Uint8Array(await file.arrayBuffer());
    const frames = splitSysexFrames(bytes);
    const presets = (frames.length ? frames : [bytes]).map((rawData, index) => ({
      index, name: `${file.name} #${index + 1}`, rawData,
    }));
    void openHardwareTransferModal({
      mode: 'send',
      bank: { name: file.name },
      presets,
      contract: MC303_SYSEX_CONTRACT,
      allContracts: [MC303_SYSEX_CONTRACT],
      locale,
    });
  };
  inp.click();
}
