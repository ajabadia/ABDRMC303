import { describe, expect, it, vi, afterEach } from 'vitest';
import { createMc303Bridge, splitEngineStateMarker, stampEngineState } from '../WebUI/src/bridge/mc303Bridge.js';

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

  it('sends setParam on the engine domain (Hz), not registry 0..127', () => {
    const call = vi.fn(async () => ({ ok: true }));
    window.__ABD_BRIDGE__ = { isNative: true, call };
    const bridge = createMc303Bridge({ autoStart: false });

    bridge.setParam('tvf.cutoff', 1234);
    expect(call).toHaveBeenCalledWith('setEngineParamByKey', { key: 'tvf.cutoff', value: 1234 });
    expect(call).not.toHaveBeenCalledWith('setParamByKey', expect.anything());

    bridge.destroy();
  });

  it('reads state from the engine domain', async () => {
    const call = vi.fn(async (m) => (m === 'getEngineStateJson' ? '{"tvf.cutoff":1234}' : { ok: true }));
    window.__ABD_BRIDGE__ = { isNative: true, call };
    const bridge = createMc303Bridge({ autoStart: false });

    const json = await bridge.getStateJson();
    expect(call).toHaveBeenCalledWith('getEngineStateJson', {});
    expect(JSON.parse(json)['tvf.cutoff']).toBe(1234);
    expect(JSON.parse(json).stateDomain).toBe('engine');

    bridge.destroy();
  });

  it('loads an old registry-unit state through the registry RPC', async () => {
    const call = vi.fn(async () => ({ ok: true }));
    window.__ABD_BRIDGE__ = { isNative: true, call };
    const bridge = createMc303Bridge({ autoStart: false });

    await bridge.setStateJson('{"tvf.cutoff":108,"drum.padPitch":70}');
    expect(call).toHaveBeenCalledWith('setStateJson', { stateJson: '{"tvf.cutoff":108,"drum.padPitch":70}' });
    expect(call).not.toHaveBeenCalledWith('setEngineStateJson', expect.anything());

    bridge.destroy();
  });

  it('loads a new engine-unit state through the engine RPC without the marker', async () => {
    const call = vi.fn(async () => ({ ok: true }));
    window.__ABD_BRIDGE__ = { isNative: true, call };
    const bridge = createMc303Bridge({ autoStart: false });

    await bridge.setStateJson('{"tvf.cutoff":1234,"stateDomain":"engine"}');
    expect(call).toHaveBeenCalledWith('setEngineStateJson', { stateJson: '{"tvf.cutoff":1234}' });

    bridge.destroy();
  });
});

describe('MC-303 state domain marker', () => {
  it('stamps engine state and splits the marker back out', () => {
    const stamped = stampEngineState('{"tvf.cutoff":1234}');
    expect(JSON.parse(stamped).stateDomain).toBe('engine');
    expect(splitEngineStateMarker(stamped)).toEqual({ engineStateJson: '{"tvf.cutoff":1234}', isEngineDomain: true });
  });

  it('treats a state without the marker as registry units', () => {
    expect(splitEngineStateMarker('{"tvf.cutoff":108}')).toEqual({ engineStateJson: '{"tvf.cutoff":108}', isEngineDomain: false });
  });
});
