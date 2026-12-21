import { encodeNotesToMidiBytes, openMidiTrackPicker, parseMidiFileToTracks } from '@abdsynths/shared/components/PianoRoll/pianoRollMidiImport.js';

export function attachMc303ImportBar(ctx) {
  const { pr, seqState, transpose, getBpm, setBpm, getLocale, startPlayback, stopPlayback } = ctx;
  if (!pr?.el) return;
  const host = pr.el.querySelector?.('.abd-pianoroll-mode-bar') ?? pr.el;
  if (!host || host.querySelector('.abd-seq-lib-bar')) return;
  const bar = document.createElement('div');
  bar.className = 'abd-seq-lib-bar';
  const inp = document.createElement('input');
  inp.type = 'file'; inp.accept = '.mid,.midi,.abdseq'; inp.hidden = true;
  const mkBtn = (txt, fn) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'abd-pr-btn'; b.textContent = txt;
    b.addEventListener('click', fn);
    return b;
  };
  const loc = getLocale();
  const impBtn = mkBtn(loc === 'es' ? 'Importar MIDI' : 'Import MIDI', () => inp.click());
  const expBtn = mkBtn(loc === 'es' ? 'Exportar MIDI' : 'Export MIDI', () => {
    const seq = pr.getSequence?.() || seqState;
    const bytes = encodeNotesToMidiBytes(seq.notes || [], { ppq: seq.ppq || 96, bpm: getBpm() });
    const url = URL.createObjectURL(new Blob([bytes], { type: 'audio/midi' }));
    const a = document.createElement('a'); a.href = url; a.download = 'mc303_pattern.mid'; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  const playBtn = mkBtn('Play', () => startPlayback(pr.getSequence?.()));
  const stopBtn = mkBtn('Stop', () => stopPlayback());
  const trBtn = mkBtn(`TRANSPOSE ${transpose.offset >= 0 ? '+' : ''}${transpose.offset}`, () => {
    transpose.mode = !transpose.mode;
    trBtn.setAttribute('aria-pressed', String(transpose.mode));
    if (!transpose.mode) {
      transpose.offset = 0;
      trBtn.textContent = 'TRANSPOSE +0';
    }
  });
  trBtn.setAttribute('aria-pressed', 'false');
  inp.addEventListener('change', async () => {
    const f = inp.files?.[0]; inp.value = '';
    if (!f) return;
    const parsed = parseMidiFileToTracks(new Uint8Array(await f.arrayBuffer()));
    if (parsed.bpm) setBpm(parsed.bpm);
    openMidiTrackPicker(host, parsed, getLocale(), (tr) => {
      pr.loadSequence({ bars: tr.bars, ppq: 96, mode: 'chromatic', notes: tr.notes });
      attachMc303ImportBar(ctx);
    });
  });
  bar.append(playBtn, stopBtn, trBtn, impBtn, expBtn, inp);
  host.appendChild(bar);
}
