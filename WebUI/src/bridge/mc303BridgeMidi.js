export function createMc303MidiRouter({ onMidi, onSysEx, isDrumMode }) {
  let routeMode = 'int';
  let midiChannel = 1;
  let midiOutPort = null;
  let hwDeviceId = 0x10;
  const sysexLog = [];

  const pushSysEx = (dir, bytesOrHex) => {
    const hex = typeof bytesOrHex === 'string'
      ? bytesOrHex
      : Array.from(bytesOrHex).map((b) => b.toString(16).padStart(2, '0').toUpperCase()).join(' ');
    const entry = { ts: new Date().toLocaleTimeString(), dir, hex };
    sysexLog.unshift(entry);
    if (sysexLog.length > 80) sysexLog.length = 80;
    onSysEx(entry, sysexLog);
  };
  const targetMidiChannel = () => ((routeMode === 'ext' || routeMode === 'both') && isDrumMode()) ? 10 : midiChannel;
  const sendExternalMidi = (bytes) => {
    if (routeMode === 'int' || !midiOutPort?.send) return;
    midiOutPort.send(bytes);
    onMidi('tx');
    if (bytes[0] === 0xf0) pushSysEx('TX', bytes);
  };
  const sendHardwareSysEx = (bytes) => {
    const msg = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
    pushSysEx('TX', msg);
    if (midiOutPort?.send) midiOutPort.send(msg);
    onMidi('tx');
    return msg;
  };

  return {
    getRouteMode: () => routeMode,
    setRouteMode(mode) { routeMode = ['int', 'ext', 'both'].includes(mode) ? mode : 'int'; },
    setMidiOutPort(port) { midiOutPort = port || null; },
    setHardwareDeviceId(id) { if (Number.isFinite(Number(id))) hwDeviceId = Number(id) & 0x7f; },
    getHardwareDeviceId: () => hwDeviceId,
    setMidiChannel(ch) { midiChannel = Math.max(1, Math.min(16, Number(ch) || 1)); },
    getTargetMidiChannel: targetMidiChannel,
    getSysExLog: () => sysexLog.slice(),
    clearSysExLog() { sysexLog.length = 0; onSysEx(null, []); },
    pushSysEx, sendExternalMidi, sendHardwareSysEx,
  };
}
