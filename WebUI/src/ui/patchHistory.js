import { createHistoryManager } from '@abdsynths/shared/utils/HistoryManager.js';
import { safeSetBridgeParam } from '@abdsynths/shared/components/unit-kit';

const stripTransient = (raw = {}) => {
  const out = {};
  for (const [k, v] of Object.entries(raw)) {
    if (k !== 'gate' && k !== 'sounding' && k !== 'presetName') out[k] = v;
  }
  return out;
};

export function createMc303PatchHistory(bridge, { onRestored, onStatus } = {}) {
  const history = createHistoryManager({ maxSteps: 50, coalesceMs: 350 });
  const capture = () => ({
    presetIndex: bridge.getPresetIndex?.() ?? 0,
    params: stripTransient(bridge.getState?.() || {}),
  });

  let applying = false;
  let lastSnap = capture();
  history.init(lastSnap);

  const unsubStatus = history.onChange((st) => onStatus?.(st));
  const unsubBridge = bridge.onStateChange?.(() => {
    if (applying) return;
    const next = capture();
    const changed = Object.keys(next.params).filter((k) => next.params[k] !== lastSnap.params[k]);
    if (!changed.length && next.presetIndex === lastSnap.presetIndex) return;
    const label = changed.length === 1 ? changed[0] : `preset-${next.presetIndex}`;
    history.push(next, label, { coalesceKey: changed.length === 1 ? changed[0] : null });
    lastSnap = next;
  });

  const applySnapshot = (snap) => {
    if (!snap) return false;
    applying = true;
    try {
      if (Number.isFinite(snap.presetIndex) && snap.presetIndex !== bridge.getPresetIndex?.()) {
        void bridge.loadFactoryPreset?.(snap.presetIndex);
      }
      for (const [k, v] of Object.entries(snap.params || {})) {
        if (bridge.getParam?.(k) !== v) safeSetBridgeParam(bridge, k, v);
      }
      lastSnap = capture();
    } finally {
      applying = false;
    }
    onRestored?.();
    return true;
  };

  const onKeyDown = (e) => {
    const tag = e.target?.tagName?.toUpperCase();
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target?.isContentEditable) return;
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toUpperCase() === 'Z') {
      e.preventDefault();
      const res = history.redo();
      if (res) applySnapshot(res.state);
    }
  };
  if (typeof document !== 'undefined') document.addEventListener('keydown', onKeyDown);

  return {
    undo: () => { const r = history.undo(); return r ? applySnapshot(r.state) : false; },
    redo: () => { const r = history.redo(); return r ? applySnapshot(r.state) : false; },
    getStatus: () => history.getStatus(),
    destroy: () => {
      unsubStatus?.();
      unsubBridge?.();
      if (typeof document !== 'undefined') document.removeEventListener('keydown', onKeyDown);
    },
  };
}
