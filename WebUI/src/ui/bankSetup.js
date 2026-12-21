import '@abdsynths/shared/components/BankManager/unifiedBank.css';
import { createWorkspacePropertiesSaver, ensureWorkspaceGate, openWorkspaceBackupModal, UnifiedBankModal } from '@abdsynths/shared/components/BankManager/index.js';
import { createWorkspaceStorageDriver } from '@abdsynths/shared/utils/BanksStorage/index.js';
import {
  applyWorkspaceBackup,
  createWorkspaceBackup,
  encodeCoverToWebpDataUrl,
  inspectBackupRestorePlan,
  scanWorkspace,
  storeCoverDataUrl,
} from '@abdsynths/bank-manager-workspace';
import { t } from '../i18n/index.js';
import { bootstrapAndRefreshWorkspace } from './workspaceFlow.js';
import {
  MC303_CATALOG, MC303_SCOPE_MODELS, buildMc303BuiltInBanks, loadMc303BankPresets, mc303Registry,
} from './mc303BankData.js';

export function openMc303UnifiedBankModal({ bridge, locale = 'es', onClose } = {}) {
  const storageDriver = createWorkspaceStorageDriver({});
  const folderLabel = locale === 'es' ? 'Carpeta...' : 'Folder...';
  let modal = null;
  let workspaceRoot = '';
  let mountedBankRel = '';
  let lastWsBanks = [];
  const setStatus = (msg) => { if (modal?.setStatus) modal.setStatus(msg); else modal?.view?.setStatus?.(msg); };
  const buildBuiltIns = (wsBanks = []) => buildMc303BuiltInBanks(bridge?.getFactoryPresetMeta?.() || [], wsBanks);

  const refreshWorkspace = async () => {
    let cfg = await storageDriver.getConfig?.().catch(() => null);
    const valid = cfg?.configured === true && Boolean(cfg?.banksRootDir) && cfg?.exists !== false;
    if (!valid) {
      const gate = await ensureWorkspaceGate({ storageDriver, locale, synthName: 'ABDRMC-303' });
      if (gate?.configured !== true) return;
      cfg = gate;
      mountedBankRel = '';
      await bootstrapAndRefreshWorkspace(bridge);
    } else {
      await bridge?.refreshNativePresets?.().catch(() => {});
      await bridge?.refreshActiveDrumKit?.().catch(() => {});
    }
    workspaceRoot = String(cfg?.banksRootDir || '').replace(/\\/g, '/').replace(/\/+$/, '');
    if (workspaceRoot) setStatus(`Workspace: ${workspaceRoot}`);
    const result = await scanWorkspace({
      driver: storageDriver,
      registry: mc303Registry,
      scopeModels: MC303_SCOPE_MODELS,
      modelCatalog: MC303_CATALOG,
    }).catch(() => ({ banks: [] }));
    const wsBanks = Array.isArray(result?.banks) ? result.banks : [];
    lastWsBanks = wsBanks;
    const builtIns = buildBuiltIns(wsBanks);
    if (modal?.options) modal.options.builtInBanks = builtIns;
    modal?.setWorkspaceData({ banks: wsBanks, builtInBanks: builtIns });
  };

  const initialBuiltIns = buildBuiltIns();

  const resolveBankFilePath = (bank) => {
    if (typeof bank?.filePath === 'string' && bank.filePath) return bank.filePath;
    const rel = String(bank?.relPath || '');
    if (!rel || rel.startsWith('builtin:') || !workspaceRoot) return '';
    return `${workspaceRoot}/${rel.replace(/\\/g, '/').replace(/^\/+/, '')}`;
  };
  const mountWorkspaceBank = async (bank) => {
    const rel = String(bank?.relPath || '');
    if (!bank || bank.isBuiltIn || !rel || rel.startsWith('builtin:')) return false;
    const filePath = resolveBankFilePath(bank);
    if (!filePath) {
      setStatus(locale === 'es' ? 'Carpeta de trabajo no disponible.' : 'Working folder unavailable.');
      return false;
    }
    const res = await bridge?.rpc?.('mountBankFromFile', { filePath }).catch(() => null);
    let obj = res;
    if (typeof res === 'string') { try { obj = JSON.parse(res); } catch { obj = null; } }
    if (!obj?.ok) {
      setStatus(locale === 'es' ? 'No se pudo montar el banco.' : 'Could not mount bank.');
      return false;
    }
    mountedBankRel = rel;
    await bridge?.refreshNativePresets?.().catch(() => {});
    await bridge?.refreshActiveDrumKit?.().catch(() => {});
    return true;
  };

  modal = new UnifiedBankModal({
    modelId: 'abd-rmc303',
    locale,
    badge: 'MC-303',
    title: t('modals.bankTitle'),
    size: 'xl',
    mode: 'modal',
    closedby: 'any',
    closeLabel: t('modals.close'),
    scopeModels: MC303_SCOPE_MODELS,
    modelCatalog: MC303_CATALOG,
    builtInBanks: initialBuiltIns,
    banks: [],
    renderToolbarExtra: () => `<button type="button" class="abd-ubm-btn" data-act="pick-folder">${folderLabel}</button>`,
    onPickFolder: async () => {
      const picked = await storageDriver.pickBanksRootDir?.().catch(() => null);
      if (picked?.configured !== true || !picked?.banksRootDir || picked?.exists === false) {
        setStatus(locale === 'es' ? 'Selecciona una carpeta válida.' : 'Select a valid folder.');
        return;
      }
      mountedBankRel = '';
      await bootstrapAndRefreshWorkspace(bridge);
      await refreshWorkspace();
    },
    onRefresh: async () => {
      await refreshWorkspace();
    },
    ...createWorkspacePropertiesSaver({
      storageDriver,
      defaultModelId: 'abd-rmc303',
      encodeCover: encodeCoverToWebpDataUrl,
      storeCoverDataUrl,
      onSaved: refreshWorkspace,
    }),
    getBankPresets: async (bank) => loadMc303BankPresets({
      bank,
      meta: bridge?.getFactoryPresetMeta?.() || [],
      storageDriver,
    }),
    onLoadSlot: async (slot, slotIdx, bank) => {
      if (!slot) return false;
      const rel = String(bank?.relPath || '');
      const isWorkspaceBank = Boolean(bank && !bank.isBuiltIn && rel && !rel.startsWith('builtin:'));
      if (isWorkspaceBank && mountedBankRel !== rel) {
        const mounted = await mountWorkspaceBank(bank);
        if (!mounted) return false;
      }
      const idx = Number.isFinite(Number(slot?.programIndex)) ? Number(slot.programIndex) : Number(slot?.index ?? slotIdx);
      if (Number.isFinite(idx)) {
        await bridge?.loadFactoryPreset?.(idx);
        return true;
      }
      if (slot?.stateJson) {
        await bridge?.setStateJson?.(slot.stateJson);
        return true;
      }
      return false;
    },
    onLoadBank: async (bank) => {
      if (!(await mountWorkspaceBank(bank))) return false;
      await bridge?.loadFactoryPreset?.(0);
      return true;
    },
    hardwareActions: [
      { id: 'send-dt1', label: t('modals.sendDt1'), onClick: () => bridge?.sendSoundModuleModeSysEx?.() },
    ],
    onOpenBackup: () => openWorkspaceBackupModal({
      banks: lastWsBanks,
      scopeModels: MC303_SCOPE_MODELS,
      models: MC303_CATALOG,
      locale,
      onCreateBackup: ({ selectedModels }) => createWorkspaceBackup({ driver: storageDriver, scopeModels: MC303_SCOPE_MODELS, selectedModels }),
      onInspectBackupPlan: (backupBytes) => inspectBackupRestorePlan({ driver: storageDriver, backupBytes, scopeModels: MC303_SCOPE_MODELS }),
      onApplyBackup: ({ backupBytes, selectedRelPaths, conflictStrategy }) => applyWorkspaceBackup({ driver: storageDriver, backupBytes, selectedRelPaths, conflictStrategy, scopeModels: MC303_SCOPE_MODELS }),
      onRestored: async () => { await refreshWorkspace(); },
    }),
    onClose: () => { onClose?.(); },
  });

  modal.open();
  void refreshWorkspace();
  return { modal, close: () => modal.close() };
}
