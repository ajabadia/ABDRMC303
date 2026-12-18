/**
 * ABDRMC303 — bridge/mc303WasmArp.js
 * Lightweight JS arpeggiator fallback for WASM/browser mode (mirrors GrooveArpeggiator basics).
 */

export function createWasmArpRunner(sendNoteOn, sendNoteOff) {
  let cfg = { enabled: false, latch: 0, motif: 0, octaves: 1, gate: 50, bpm: 120, stepsPerBeat: 4, steps: [] };
  let held = [];
  let physHeld = new Set();
  let timer = null;
  let stepIdx = 0;
  let activeNote = null;
  let gateTimer = null;

  const stopNote = () => {
    if (gateTimer) { clearTimeout(gateTimer); gateTimer = null; }
    if (activeNote !== null) { sendNoteOff(activeNote); activeNote = null; }
  };

  const buildPool = () => {
    const base = [...held].sort((a, b) => a - b);
    if (!base.length) return [];
    const octs = Math.max(1, Math.min(3, Number(cfg.octaves) || 1));
    const pool = [];
    for (let o = 0; o < octs; ++o) for (const n of base) if (n + o * 12 <= 127) pool.push(n + o * 12);
    if (cfg.motif === 1) pool.reverse();
    else if (cfg.motif === 2 && pool.length > 1) pool.push(...pool.slice(0, -1).reverse());
    return pool;
  };

  const tick = () => {
    stopNote();
    const pool = buildPool();
    if (!cfg.enabled || !pool.length) { stopTimer(); return; }
    const steps = Array.isArray(cfg.steps) && cfg.steps.length ? cfg.steps : null;
    const isStepOn = !steps || Boolean(steps[stepIdx % steps.length]);
    const note = cfg.motif === 4
      ? pool[Math.floor(Math.random() * pool.length)]
      : pool[stepIdx % pool.length];
    stepIdx = (stepIdx + 1) % Math.max(1, steps ? steps.length : pool.length);
    if (!isStepOn) return;
    activeNote = note;
    sendNoteOn(note, 0.85);
    const spb = Math.max(0.25, Number(cfg.stepsPerBeat) || 4);
    const stepMs = 60000 / ((Number(cfg.bpm) || 120) * spb);
    const gateMs = Math.max(20, stepMs * Math.max(0.05, Math.min(0.95, (Number(cfg.gate) || 50) / 100)));
    gateTimer = setTimeout(stopNote, gateMs);
  };

  const stopTimer = () => {
    if (timer) { clearInterval(timer); timer = null; }
    stopNote();
  };

  const restartTimer = () => {
    stopTimer();
    if (!cfg.enabled || !held.length) return;
    const spb = Math.max(0.25, Number(cfg.stepsPerBeat) || 4);
    const stepMs = Math.max(30, Math.round(60000 / ((Number(cfg.bpm) || 120) * spb)));
    tick();
    timer = setInterval(tick, stepMs);
  };

  return {
    isEnabled: () => Boolean(cfg.enabled),
    setConfig(next = {}) {
      const wasEnabled = cfg.enabled;
      cfg = { ...cfg, ...next };
      if (!cfg.enabled) { held = []; physHeld.clear(); stopTimer(); return; }
      if (!wasEnabled) stepIdx = 0;
      if (held.length) restartTimer();
    },
    noteOn(n) {
      if (cfg.latch === 2 && physHeld.size === 0) held = [];
      physHeld.add(n);
      if (!held.includes(n)) held.push(n);
      if (!timer) restartTimer();
    },
    noteOff(n) {
      physHeld.delete(n);
      if (cfg.latch === 0) {
        held = held.filter((x) => x !== n);
        if (!held.length) stopTimer();
      }
    },
    allNotesOff() { held = []; physHeld.clear(); stopTimer(); },
  };
}
