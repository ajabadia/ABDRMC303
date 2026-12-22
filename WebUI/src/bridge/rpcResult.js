export function parseRpcResult(res) {
  if (typeof res !== 'string') return res;
  try { return JSON.parse(res); } catch { return null; }
}

export function isRpcOk(res) {
  return Boolean(parseRpcResult(res)?.ok);
}
