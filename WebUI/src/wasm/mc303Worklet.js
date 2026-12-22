class Mc303WorkletProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.isReady = false;
    this.wasm = null;
    this.handle = 0;
    this.HEAPU8 = null;
    this.HEAPF32 = null;
    this.outLPtr = 0;
    this.outRPtr = 0;
    this.midiPtr = 0;
    this.jsonPtr = 0;
    this.telCounter = 0;
    this.probeEnabled = false;
    this.probeFreqHz = 440;
    this.probeLevel = 0.25;
    this.probeWaveform = 0;
    this.probePhase = 0;
    this.probeSampleCounter = 0;
    this.sr = 48000;
    this.heldNotes = new Set();
    this.port.onmessage = (ev) => this.handleMessage(ev.data);
  }

  _syncViews() {
    const b = this.wasm.memory.buffer;
    this.HEAPU8 = new Uint8Array(b);
    this.HEAPF32 = new Float32Array(b);
  }

  _readCStr(ptr) {
    if (!ptr) return '';
    if (this.HEAPU8.buffer !== this.wasm.memory.buffer) this._syncViews();
    let end = ptr;
    while (end < this.HEAPU8.length && this.HEAPU8[end] !== 0) ++end;
    const slice = this.HEAPU8.subarray(ptr, end);
    let out = '';
    for (let i = 0; i < slice.length; ++i) out += String.fromCharCode(slice[i]);
    return out;
  }

  _writeText(ptr, maxBytes, txt) {
    if (!ptr) return 0;
    if (this.HEAPU8.buffer !== this.wasm.memory.buffer) this._syncViews();
    const s = String(txt || '');
    const len = Math.min(maxBytes - 1, s.length);
    for (let i = 0; i < len; ++i) this.HEAPU8[ptr + i] = s.charCodeAt(i) & 0xff;
    this.HEAPU8[ptr + len] = 0;
    return ptr;
  }

  async initWasm(wasmBinary, sr) {
    try {
      const sampleRate = sr || 48000;
      this.sr = sampleRate;
      const base = {
        __cxa_throw: (p) => console.error('[Mc303Worklet] C++ exception ptr=' + p),
        _abort_js: () => console.error('[Mc303Worklet] WASM abort'),
        abort: () => console.error('[Mc303Worklet] WASM abort()'),
        emscripten_notify_memory_growth: () => this._syncViews(),
        emscripten_resize_heap: (r) => {
          const o = this.HEAPU8 ? this.HEAPU8.length : 0;
          const p = Math.max(1, ((r - o + 65535) / 65536) | 0);
          try { this.wasm.memory.grow(p); this._syncViews(); return 1; } catch { return 0; }
        },
        clock_time_get: (_c, _p, pt) => {
          if (this.wasm?.memory && pt) {
            new DataView(this.wasm.memory.buffer).setBigUint64(pt, BigInt(Math.floor((currentTime || 0) * 1e9)), true);
          }
          return 0;
        },
      };
      const proxy = new Proxy(base, { get: (t, p) => (p in t ? t[p] : () => 0) });
      const compiled = await WebAssembly.compile(wasmBinary);
      const importObj = { env: proxy, wasi_snapshot_preview1: proxy, a: proxy };
      for (const imp of WebAssembly.Module.imports(compiled)) {
        if (!(imp.module in importObj)) importObj[imp.module] = proxy;
      }
      const instance = await WebAssembly.instantiate(compiled, importObj);
      this.wasm = instance.exports;
      if (!this.wasm?.memory || typeof this.wasm.abd_wasm_create !== 'function') {
        throw new Error('WASM missing abd_wasm_create');
      }
      if (this.wasm.__wasm_call_ctors) this.wasm.__wasm_call_ctors();
      else this.wasm._initialize?.();
      this._syncViews();
      this.handle = this.wasm.abd_wasm_create(sampleRate, 128);
      this.outLPtr = this.wasm.malloc(2048);
      this.outRPtr = this.wasm.malloc(2048);
      this.midiPtr = this.wasm.malloc(16);
      this.jsonPtr = this.wasm.malloc(8192);
      this._syncViews();
      this.isReady = true;
      this.port.postMessage({ type: 'WASM_READY', sampleRate });
    } catch (err) {
      this.port.postMessage({ type: 'WASM_ERROR', error: String(err?.message || err) });
    }
  }

  handleMessage(d) {
    if (!d) return;
    if (d.type === 'INIT_WASM') { void this.initWasm(d.binary, d.sampleRate); return; }
    const w = this.wasm;
    if (!this.isReady || !w || !this.handle) return;
    if (d.type === 'NOTE_ON') { this.heldNotes.add(d.note | 0); w.abd_wasm_note_on(this.handle, d.note | 0, Number(d.velocity) || 0.85); }
    else if (d.type === 'NOTE_OFF') { this.heldNotes.delete(d.note | 0); w.abd_wasm_note_off(this.handle, d.note | 0); }
    else if (d.type === 'ALL_NOTES_OFF') { this.heldNotes.clear(); w.abd_wasm_all_notes_off(this.handle); }
    else if (d.type === 'SET_PARAM_INDEX') w.abd_wasm_set_param(this.handle, d.index >>> 0, Number(d.value) || 0);
    else if (d.type === 'RAW_MIDI' && Array.isArray(d.bytes) && d.bytes.length > 0 && d.bytes.length <= 16) {
      if (this.HEAPU8.buffer !== w.memory.buffer) this._syncViews();
      for (let i = 0; i < d.bytes.length; ++i) this.HEAPU8[this.midiPtr + i] = d.bytes[i] & 0xff;
      w.abd_wasm_handle_raw_midi(this.handle, this.midiPtr, d.bytes.length >>> 0);
    } else if (d.type === 'SET_PROBE') {
      this.probeEnabled = Boolean(d.enabled);
      this.probeFreqHz = Math.max(20, Math.min(20000, Number(d.freqHz) || 440));
      this.probeLevel = Math.max(0, Math.min(1, Number(d.level) || 0.25));
      this.probeWaveform = Math.max(0, Math.min(3, Number(d.waveform) | 0));
    } else if (d.type === 'GET_STATE_JSON') {
      const stateJson = this._readCStr(w.abd_wasm_get_state_json(this.handle));
      this.port.postMessage({ type: 'STATE_JSON', stateJson });
    } else if (d.type === 'SET_STATE_JSON') {
      const txt = String(d.stateJson || '');
      const ptr = txt.length >= 8192 ? w.malloc(txt.length + 1) : this.jsonPtr;
      if (ptr) {
        w.abd_wasm_set_state_json(this.handle, this._writeText(ptr, txt.length + 1, txt));
        if (ptr !== this.jsonPtr) w.free(ptr);
      }
    }
  }

  process(_inputs, outputs) {
    const out = outputs?.[0];
    if (!this.isReady || !this.wasm || !this.handle || !out || out.length === 0) return true;
    const outL = out[0];
    const outR = out.length > 1 ? out[1] : null;
    const n = outL.length;
    if (n <= 0 || n > 512) return true;
    this.wasm.abd_wasm_process(this.handle, this.outLPtr, this.outRPtr, n);
    if (this.HEAPF32.buffer !== this.wasm.memory.buffer) this._syncViews();
    const oL = this.outLPtr >> 2;
    const oR = this.outRPtr >> 2;
    const f32 = this.HEAPF32;
    let pkL = 0;
    let pkR = 0;
    for (let i = 0; i < n; ++i) {
      let p = 0;
      if (this.probeEnabled) {
        if (this.probeWaveform === 0) p = Math.sin(this.probePhase * 6.283185307);
        else if (this.probeWaveform === 1) p = 2 * this.probePhase - 1;
        else if (this.probeWaveform === 2) p = Math.random() * 2 - 1;
        else p = (this.probeSampleCounter++ % Math.max(1, this.sr | 0)) === 0 ? 1 : 0;
        p *= this.probeLevel;
        this.probePhase = (this.probePhase + this.probeFreqHz / this.sr) % 1;
      }
      const l = f32[oL + i] + p;
      const r = f32[oR + i] + p;
      outL[i] = l;
      if (outR) outR[i] = r;
      if (Math.abs(l) > pkL) pkL = Math.abs(l);
      if (Math.abs(r) > pkR) pkR = Math.abs(r);
    }
    if (++this.telCounter >= 10) {
      this.telCounter = 0;
      let activeVoices = this.heldNotes.size;
      if (typeof this.wasm.abd_wasm_get_telemetry_json === 'function') {
        const tJson = this._readCStr(this.wasm.abd_wasm_get_telemetry_json(this.handle));
        const m = /"activeVoices":(\d+)/.exec(tJson);
        if (m) activeVoices = Number(m[1]) || 0;
      }
      const scope = [];
      const step = Math.max(1, (n / 64) | 0);
      for (let i = 0; i < n && scope.length < 64; i += step) scope.push(outL[i]);
      this.port.postMessage({ type: 'TELEMETRY', peakL: pkL, peakR: pkR, activeVoices, scope });
    }
    return true;
  }
}

registerProcessor('mc303-wasm-processor', Mc303WorkletProcessor);
