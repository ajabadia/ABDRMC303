import { describe, expect, it, vi, afterEach } from 'vitest';
import { createMc303Bridge } from '../WebUI/src/bridge/mc303Bridge.js';

describe('MC-303 native keyboard bridge', () => {
  afterEach(() => {
    delete window.__ABD_BRIDGE__;
  });

  it('routes UI noteOn/noteOff through native RPC handlers', () => {
    const call = vi.fn(async () => ({ ok: true }));
    window.__ABD_BRIDGE__ = { isNative: true, call };
    const bridge = createMc303Bridge({ autoStart: false });

    expect(bridge.isNative).toBe(true);
    bridge.noteOn(60, 0.8);
    expect(call).toHaveBeenCalledWith('noteOn', { note: 60, velocity: 0.8 });
    bridge.noteOff(60);
    expect(call).toHaveBeenCalledWith('noteOff', { note: 60 });
    bridge.allNotesOff();
    expect(call).toHaveBeenCalledWith('allNotesOff', {});

    bridge.destroy();
  });
});
