import { ensureWorkspaceGate } from '@abdsynths/shared/components/BankManager/index.js';

export async function bootstrapAndRefreshWorkspace(bridge) {
  await bridge?.rpc?.('bootstrapWorkspace', {}).catch(() => {});
  await bridge?.refreshNativePresets?.().catch(() => {});
  await bridge?.refreshActiveDrumKit?.().catch(() => {});
}

export async function prepareNativeWorkspace({ bridge, storageDriver, locale = 'es', synthName = 'ABDRMC-303' } = {}) {
  if (!bridge?.isNative) return { configured: true, skipped: true };
  const gate = await ensureWorkspaceGate({ storageDriver, locale, synthName });
  if (gate?.configured !== true) return gate || { configured: false };
  await bootstrapAndRefreshWorkspace(bridge);
  bridge.startNativeSync?.();
  return gate;
}
