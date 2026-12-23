export function parseRpcResult(res) {
  if (typeof res !== 'string') return res;
  try { return JSON.parse(res); } catch { return null; }
}

export function isRpcOk(res) {
  return Boolean(parseRpcResult(res)?.ok);
}

// Accepts canonical getFactoryPresets ({ presets: [...] }) and legacy array payloads.
export function parsePresetList(res) {
  const obj = parseRpcResult(res);
  const list = Array.isArray(obj) ? obj : (Array.isArray(obj?.presets) ? obj.presets : []);
  return list.map((p, i) => (typeof p === 'string'
    ? { index: i, name: p, category: 0, categoryId: 0 }
    : { ...p, index: p.index ?? i, category: p.category ?? p.categoryId ?? 0, categoryId: p.categoryId ?? p.category ?? 0 }));
}

export async function ensureNativeBank(rpc) {
  const status = parseRpcResult(await Promise.resolve(rpc('getBankStatus', {})).catch(() => null));
  if (status?.bankMounted) return { ok: true };
  return parseRpcResult(await Promise.resolve(rpc('bootstrapWorkspace', {})).catch(() => null)) ?? { ok: false };
}
