import { createBlockDrawer, registerUnitOverride } from '@abdsynths/shared/components/unit-kit';
import { t } from '../i18n/index.js';

export const MC303_STANDALONE_UNIT_ID = 'abdrmc303_standalone';

registerUnitOverride(MC303_STANDALONE_UNIT_ID, {
  expandMode: 'drawer',
  instanceLayout: 'switcher',
});

export function createMc303BlockDrawer(bridge, getLocale = () => 'es', onParamChange = null) {
  return createBlockDrawer({
    id: 'mc303-block-drawer',
    unitId: MC303_STANDALONE_UNIT_ID,
    side: 'right',
    bridge,
    getLocale,
    t,
    onParamChange,
  });
}
