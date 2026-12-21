import { WebMidiDiscovery } from '@abdsynths/shared/utils/Midi/webMidiDiscovery.js';
import rolandMc303Contract from '@abdsynths/shared/contracts/roland_mc303.json';
import { buildMc303ModeSysEx } from './mc303Bridge.js';

export function createMc303HardwareDiscovery(bridge) {
  let status = { connected: false, scanning: false, displayName: 'MC-303', portName: '', deviceId: 0x10, outPortIndex: 0 };
  let hardwareMode = 'sound_module';
  const listeners = new Set();
  const discovery = new WebMidiDiscovery({
    contracts: [rolandMc303Contract],
    preferredIds: ['roland_mc303'],
    onTrace: (dir, _port, hex) => bridge?.recordSysEx?.(dir.toUpperCase(), hex),
  });

  const emit = () => {
    const snap = { ...status, hardwareMode };
    listeners.forEach((cb) => cb(snap));
  };

  async function scan(timeoutMs = 360) {
    status = { ...status, scanning: true };
    emit();
    try {
      const results = await discovery.scan(timeoutMs);
      const found = results.find((r) => r.hardwareId === 'roland_mc303') || results[0] || null;
      if (found) {
        status = {
          connected: true,
          scanning: false,
          displayName: found.displayName || 'Roland MC-303',
          portName: found.portName || '',
          deviceId: Number.isFinite(Number(found.deviceId)) ? Number(found.deviceId) : 0x10,
          outPortIndex: Number(found.outPortIndex) || 1,
        };
        bridge?.setHardwareDeviceId?.(status.deviceId);
        if (status.outPortIndex > 0) bridge?.setMidiOutPort?.({ send: (bytes) => discovery.sendRaw(status.outPortIndex, bytes) });
      } else {
        status = { ...status, connected: false, scanning: false, portName: '', outPortIndex: 0 };
      }
    } catch {
      status = { ...status, connected: false, scanning: false };
    }
    emit();
    return status;
  }

  function setHardwareMode(mode) {
    hardwareMode = mode === 'groovebox' ? 'groovebox' : 'sound_module';
    const msg = buildMc303ModeSysEx(hardwareMode, status.deviceId || 0x10);
    if (status.outPortIndex > 0) bridge?.sendHardwareSysEx?.(msg);
    else bridge?.recordSysEx?.('TX', Array.from(msg, (b) => b.toString(16).padStart(2, '0').toUpperCase()).join(' '));
    emit();
    return msg;
  }

  return {
    scan,
    setHardwareMode,
    getStatus: () => ({ ...status, hardwareMode }),
    getHardwareMode: () => hardwareMode,
    onStatus: (cb) => { listeners.add(cb); return () => listeners.delete(cb); },
    destroy: () => { discovery.dispose?.(); listeners.clear(); },
  };
}
