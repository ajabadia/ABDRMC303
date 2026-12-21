import { describe, expect, it, vi, afterEach } from 'vitest';
import { createMc303Bridge, splitEngineStateMarker, stampEngineState } from '../WebUI/src/bridge/mc303Bridge.js';
import { convertRegistryJsonToEngine, wrapEngineParamForWasm } from '../WebUI/src/bridge/mc303StateCodec.js';
import { createMc303FxRackController } from '../WebUI/src/ui/mc303FxRack.js';
import { randomizeMc303ChromaticPatch } from '../WebUI/src/ui/mc303Randomize.js';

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

  it('wraps WASM param writes with stateDomain=engine and converts registry JSON to engine units', () => {
    const wrapped = JSON.parse(wrapEngineParamForWasm('tvf.cutoff', 1234));
    expect(wrapped.stateDomain).toBe('engine');
    expect(wrapped.params['tvf.cutoff']).toBe(1234);

    const eng = convertRegistryJsonToEngine('{"preset":0,"tvf.cutoff":127,"tvf.resonance":64,"tone.level":127}');
    expect(eng['tvf.cutoff']).toBeCloseTo(20000, 0);
    expect(eng['tvf.resonance']).toBeCloseTo(0.4938, 2);
    expect(eng['tone.level']).toBeCloseTo(1, 2);
  });
});

describe('MC-303 FX Rack & Randomizer (Ola 1)', () => {
  it('writes real fx.* keys when toggling FX rack bypass and mix', () => {
    const values = { 'fx.reverbSend': 0.4, 'fx.chorusSend': 0, 'fx.delaySend': 0, 'fx.delayTime': 250 };
    const setParam = vi.fn((k, v) => { values[k] = v; });
    const bridge = { getParam: (k) => values[k], setParam };
    const rack = createMc303FxRackController(bridge, () => 'en');
    const host = document.createElement('div');
    rack.mount(host);
    host.querySelector('[data-act="collapse"]')?.click();
    const mixInput = host.querySelector('input[type="range"]');
    expect(mixInput).not.toBeNull();
    mixInput.value = '75';
    mixInput.dispatchEvent(new Event('input', { bubbles: true }));
    const bypassBtn = host.querySelector('[data-act="bypass"]');
    expect(bypassBtn).not.toBeNull();
    bypassBtn.click();
    expect(setParam).toHaveBeenCalledWith('fx.reverbSend', expect.any(Number));
    expect(setParam).not.toHaveBeenCalledWith('part.reverbSend', expect.anything());
    rack.destroy();
  });

  it('randomizes chromatic patch with valid non-binary continuous values and p1.on=1', () => {
    const state = { 'mode.drum': 0 };
    const bridge = {
      getParam: (k) => state[k],
      setParam: (k, v) => { state[k] = v; },
    };
    const ok = randomizeMc303ChromaticPatch(bridge, null);
    expect(ok).toBe(true);
    expect(state['p1.on']).toBe(1);
    expect(state['p1.level']).toBeGreaterThanOrEqual(0.55);
    expect(state['p1.level']).toBeLessThanOrEqual(1);
    expect(state['tvf.cutoff']).toBeGreaterThanOrEqual(20);
    expect(state['tvf.cutoff']).toBeLessThanOrEqual(20000);
  });

  it('forwards DAW gestures, setParameter in registry units, incoming onParamChanged, and setMidiChannel (Ola 2/3)', () => {
    const call = vi.fn(async () => ({ ok: true }));
    const setParameter = vi.fn();
    const beginGesture = vi.fn();
    const endGesture = vi.fn();
    const handlers = {};
    window.__ABD_BRIDGE__ = {
      isNative: true, call, setParameter, beginGesture, endGesture,
      on: (name, fn) => { handlers[name] = fn; return () => { delete handlers[name]; }; },
    };
    const bridge = createMc303Bridge({ autoStart: false });
    bridge.beginGesture('tvf.cutoff');
    bridge.setParam('tvf.cutoff', 20000);
    bridge.endGesture('tvf.cutoff');
    expect(beginGesture).toHaveBeenCalledWith('tvf.cutoff');
    expect(setParameter).toHaveBeenCalledWith('tvf.cutoff', 127);
    expect(endGesture).toHaveBeenCalledWith('tvf.cutoff');

    bridge.setMidiChannel(5);
    expect(call).toHaveBeenCalledWith('setMidiChannel', { channel: 5 });

    handlers.onParamChanged?.({ key: 'tvf.cutoff', value: 0 });
    expect(bridge.getParam('tvf.cutoff')).toBeCloseTo(20, 1);
    bridge.destroy();
  });
});
