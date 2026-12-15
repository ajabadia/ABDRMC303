import '@abdsynths/shared/components/BankManager/unifiedBank.css';
import { openWorkspaceBackupModal, UnifiedBankModal } from '@abdsynths/shared/components/BankManager/index.js';
import { createWorkspaceStorageDriver } from '@abdsynths/shared/utils/BanksStorage/index.js';
import {
  applyWorkspaceBackup,
  createWorkspaceBackup,
  inspectBackupRestorePlan,
} from '@abdsynths/bank-manager-workspace';
import { t } from '../i18n/index.js';

const MC303_SCOPE_MODELS = ['roland-mc303'];

export function openMc303UnifiedBankModal({ bridge, locale = 'es', onClose } = {}) {
  const storageDriver = createWorkspaceStorageDriver({});
  const modal = new UnifiedBankModal({
    modelId: 'roland-mc303',
    locale,
    badge: 'MC-303',
    title: t('modals.bankTitle'),
    size: 'xl',
    mode: 'modal',
    closedby: 'any',
    closeLabel: t('modals.close'),
    scopeModels: MC303_SCOPE_MODELS,
    modelCatalog: [{ modelId: 'roland-mc303', modelName: 'Roland MC-303', brand: 'Roland' }],
    banks: [],
    onLoadSlot: async (slot) => {
      if (Number.isFinite(Number(slot?.programIndex))) {
        await bridge?.loadFactoryPreset?.(Number(slot.programIndex));
      } else if (slot?.stateJson) {
        await bridge?.setStateJson?.(slot.stateJson);
      }
    },
    onLoadBank: async (bank) => {
      if (bank?.filePath) await bridge?.rpc?.('mountBankFromFile', { filePath: bank.filePath });
    },
    hardwareActions: [
      {
        id: 'send-dt1',
        label: t('modals.sendDt1'),
        onClick: () => bridge?.sendSoundModuleModeSysEx?.(),
      },
      {
        id: 'fetch-rq1',
        label: t('modals.fetchRq1'),
        onClick: () => bridge?.sendSoundModuleModeSysEx?.(),
      },
    ],
    onOpenBackup: () => openWorkspaceBackupModal({
      banks: [],
      scopeModels: MC303_SCOPE_MODELS,
      models: [{ modelId: 'roland-mc303', modelName: 'Roland MC-303', brand: 'Roland' }],
      locale,
      onCreateBackup: ({ selectedModels }) => createWorkspaceBackup({
        driver: storageDriver,
        scopeModels: MC303_SCOPE_MODELS,
        selectedModels,
      }),
      onInspectBackupPlan: (backupBytes) => inspectBackupRestorePlan({
        driver: storageDriver,
        backupBytes,
        scopeModels: MC303_SCOPE_MODELS,
      }),
      onApplyBackup: ({ backupBytes, selectedRelPaths, conflictStrategy }) => applyWorkspaceBackup({
        driver: storageDriver,
        backupBytes,
        selectedRelPaths,
        conflictStrategy,
        scopeModels: MC303_SCOPE_MODELS,
      }),
    }),
    onClose: () => { onClose?.(); },
  });

  storageDriver.listBanks?.(MC303_SCOPE_MODELS)
    ?.then((b) => modal.setWorkspaceData({ banks: Array.isArray(b) ? b : [] }))
    ?.catch(() => modal.setWorkspaceData({ banks: [] }));

  modal.open();
  return { modal, close: () => modal.close() };
}
