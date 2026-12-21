import { base64ToBytes, readZipEntriesAsync } from '@abdsynths/bank-manager-workspace';

export const MC303_SCOPE_MODELS = ['abd-rmc303', 'roland-mc303', 'abd-mcx0x'];
export const MC303_CATALOG = [
  { modelId: 'abd-rmc303', modelName: 'ABDRMC303', brand: 'ABDSynths' },
  { modelId: 'roland-mc303', modelName: 'Roland MC-303', brand: 'Roland' },
  { modelId: 'abd-mcx0x', modelName: 'ABDMCX0X', brand: 'ABDSynths' },
];

export async function readManifestFromZip(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length < 22) return null;
  try {
    const entries = await readZipEntriesAsync(bytes, { maxFiles: 256, maxTotalBytes: 16 * 1024 * 1024 });
    const key = Array.from(entries.keys()).find((n) => n === 'manifest.json' || n.endsWith('/manifest.json'));
    if (!key) return null;
    return JSON.parse(new TextDecoder().decode(entries.get(key)));
  } catch { return null; }
}

export const mc303Registry = {
  async decodeFile(bytes, hints) {
    const rel = String(hints?.relPath || '');
    const m = await readManifestFromZip(bytes);
    const isAbd = m?.modelId === 'abd-rmc303' || /ABDSynths\/ABDRMC303/i.test(rel);
    const toneCount = Array.isArray(m?.tones) ? m.tones.length : 0;
    const kitCount = Array.isArray(m?.drumKits) ? m.drumKits.length : 0;
    return {
      modelId: m?.modelId || hints?.folderModelId || (isAbd ? 'abd-rmc303' : 'roland-mc303'),
      confidence: m?.modelId || hints?.folderModelId || isAbd ? 'high' : 'medium',
      bankName: m?.bankName || rel.split('/').pop() || '',
      author: m?.author || 'ABDSynths',
      presetCount: toneCount + kitCount,
      formatId: m?.formatId || 'abd_structured_rompler',
    };
  },
};

export function buildMc303BuiltInBanks(meta = [], wsBanks = []) {
  if (!meta.length) return [];
  const vaCount = Math.min(8, meta.length);
  const romCount = Math.max(0, meta.length - vaCount);
  const hasWsRom = wsBanks.some((b) => /roland_mc303\.abdbank/i.test(String(b?.relPath || '')));
  const hasWsVa = wsBanks.some((b) => /mc303_va_synthetic\.abdbank/i.test(String(b?.relPath || '')));
  const banks = [];
  if (romCount > 0 && !hasWsRom) {
    banks.push({
      relPath: 'builtin:mc303_factory_rom',
      id: 'mc303-factory-rom',
      name: 'Roland MC-303 Factory ROM',
      bankName: 'Roland MC-303 Factory ROM',
      brand: 'ABDSynths',
      modelId: 'abd-rmc303',
      modelName: 'ABDRMC303',
      kind: 'Banks',
      origin: 'factory',
      author: 'Roland / ABDSynths',
      presetCount: romCount,
      presets: meta.slice(0, romCount).map((p, idx) => ({
        index: idx,
        programIndex: p.index ?? idx,
        name: p.name || `Preset ${idx + 1}`,
        category: p.isDrum ? 'Drums' : 'ROM',
      })),
    });
  }
  if (!hasWsVa) {
    banks.push({
      relPath: 'builtin:mc303_va_synthetic',
      id: 'mc303-va-synthetic',
      name: 'ABDRMC-303 VA Synthetic (Fallback)',
      bankName: 'ABDRMC-303 VA Synthetic (Fallback)',
      brand: 'ABDSynths',
      modelId: 'abd-rmc303',
      modelName: 'ABDRMC303',
      kind: 'Banks',
      origin: 'factory',
      author: 'ABDSynths',
      presetCount: vaCount,
      presets: meta.slice(romCount).map((p, i) => ({
        index: i,
        programIndex: p.index ?? (romCount + i),
        name: p.name || `Preset ${i + 1}`,
        category: p.isDrum ? 'Drums' : 'VA Synthetic',
      })),
    });
  }
  return banks;
}

export async function loadMc303BankPresets({ bank, meta = [], storageDriver }) {
  if (Array.isArray(bank?.presets) && bank.presets.length > 0) return bank.presets;
  const vaCount = Math.min(8, meta.length);
  const romOffset = Math.max(0, meta.length - vaCount);
  const rel = String(bank?.relPath || '');
  const isVaBank = bank?.id === 'mc303-va-synthetic' || /mc303_va_synthetic/i.test(rel);
  const isRomBank = bank?.id === 'mc303-factory-rom' || /roland_mc303\.abdbank/i.test(rel);
  if (isRomBank && romOffset > 0) {
    const list = meta.slice(0, romOffset).map((p, idx) => ({
      index: idx,
      programIndex: p.index ?? idx,
      name: p.name || `Preset ${idx + 1}`,
      category: p.isDrum ? 'Drums' : 'ROM',
    }));
    if (bank) bank.presets = list;
    return list;
  }
  if (isVaBank && vaCount > 0) {
    const list = meta.slice(romOffset).map((p, idx) => ({
      index: idx,
      programIndex: p.index ?? (romOffset + idx),
      name: p.name || `Preset ${idx + 1}`,
      category: p.isDrum ? 'Drums' : 'VA Synthetic',
    }));
    if (bank) bank.presets = list;
    return list;
  }
  if (rel && typeof storageDriver?.readFile === 'function') {
    const res = await storageDriver.readFile(rel, 'base64').catch(() => null);
    const rawB64 = typeof res === 'string' ? res : (res?.content || res?.data || '');
    const bytes = res instanceof Uint8Array ? res : (rawB64 ? base64ToBytes(rawB64) : null);
    const m = await readManifestFromZip(bytes);
    if (m) {
      const baseIdx = isVaBank ? romOffset : 0;
      const tones = (Array.isArray(m.tones) ? m.tones : []).map((tn, idx) => ({
        index: idx,
        programIndex: baseIdx + idx,
        name: tn.name || `Tone ${idx + 1}`,
        category: tn.category || (isVaBank ? 'VA Synthetic' : 'ROM'),
      }));
      const kits = (Array.isArray(m.drumKits) ? m.drumKits : []).map((kt, idx) => ({
        index: tones.length + idx,
        programIndex: baseIdx + tones.length + idx,
        name: kt.name || `Kit ${idx + 1}`,
        category: 'Drums',
      }));
      const list = [...tones, ...kits];
      if (bank) bank.presets = list;
      return list;
    }
  }
  return [];
}
