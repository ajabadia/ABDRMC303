"""Post-process captured MC-303 WAVs (trim, smpl loop points) and build roland_mc303.abdbank."""
from __future__ import annotations

import json
import math
import struct
import wave
import zipfile
from pathlib import Path

ROOT = Path(r"d:\desarrollos\ABDSynths\ABDRMC303")
COVER = Path(r"d:\desarrollos\ABDSynths\ABDShared\Assets\models\roland-mc303.webp")
OUT_BANK = ROOT / "roland_mc303.abdbank"


def read_wav_mono(path: Path) -> tuple[int, list[float]]:
    raw = path.read_bytes()
    if raw[:4] != b"RIFF" or raw[8:12] != b"WAVE":
        raise ValueError(f"Not a WAV: {path}")
    pos = 12
    sr = 48000
    ch = 1
    fmt_code = 1
    bits = 16
    data_bytes = b""
    while pos + 8 <= len(raw):
        cid = raw[pos : pos + 4]
        csz = struct.unpack_from("<I", raw, pos + 4)[0]
        body = raw[pos + 8 : pos + 8 + csz]
        if cid == b"fmt ":
            fmt_code, ch, sr, _, _, bits = struct.unpack_from("<HHIIHH", body, 0)
        elif cid == b"data":
            data_bytes = body
            break
        pos += 8 + csz + (csz & 1)
    if fmt_code == 3 and bits == 32:
        n = len(data_bytes) // 4
        vals = struct.unpack(f"<{n}f", data_bytes[: n * 4])
        mono = list(vals[::ch]) if ch > 1 else list(vals)
    elif bits == 16:
        n = len(data_bytes) // 2
        vals = struct.unpack(f"<{n}h", data_bytes[: n * 2])
        mono = [v / 32768.0 for v in (vals[::ch] if ch > 1 else vals)]
    elif bits == 24:
        step = 3 * ch
        mono = []
        for i in range(0, len(data_bytes) - step + 1, step):
            b = data_bytes[i : i + 3]
            v = int.from_bytes(b, "little", signed=True)
            mono.append(v / 8388608.0)
    else:
        raise ValueError(f"Unsupported WAV format {fmt_code}/{bits} in {path}")
    return sr, mono


def write_wav_pcm16(path: Path, sr: int, samples: list[float], root_key: int = 60, loop: tuple[int, int] | None = None) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    pcm = bytearray()
    for s in samples:
        v = max(-1.0, min(1.0, s))
        pcm += struct.pack("<h", int(round(v * 32767.0)))
    chunks = bytearray()
    chunks += b"fmt " + struct.pack("<IHHIIHH", 16, 1, 1, sr, sr * 2, 2, 16)
    chunks += b"data" + struct.pack("<I", len(pcm)) + pcm
    if loop is not None:
        ls, le = loop
        smpl = struct.pack("<9I", 0, 0, 0, int(1e9 / sr), root_key, 0, 0, 1, 0)
        smpl += struct.pack("<6I", 0, 0, ls, le, 0, 0)
        chunks += b"smpl" + struct.pack("<I", len(smpl)) + smpl
    riff = b"RIFF" + struct.pack("<I", 4 + len(chunks)) + b"WAVE" + chunks
    path.write_bytes(riff)


def trim_silence(samples: list[float], sr: int, start_db: float = -40.0, end_db: float = -54.0) -> list[float]:
    if not samples:
        return [0.0]
    start_thr = 10.0 ** (start_db / 20.0)
    end_thr = 10.0 ** (end_db / 20.0)
    s_idx = 0
    for i, x in enumerate(samples):
        if abs(x) >= start_thr:
            s_idx = max(0, i - int(0.002 * sr))
            break
    e_idx = len(samples) - 1
    while e_idx > s_idx + int(0.05 * sr) and abs(samples[e_idx]) < end_thr:
        e_idx -= 1
    out = samples[s_idx : e_idx + 1]
    fade = min(len(out) // 4, int(0.01 * sr))
    for k in range(fade):
        out[-1 - k] *= k / max(1, fade)
    return out


def find_loop(samples: list[float], sr: int) -> tuple[int, int] | None:
    if len(samples) < int(1.6 * sr):
        return None
    def rms(a: int, b: int) -> float:
        sl = samples[a:b]
        return math.sqrt(sum(x * x for x in sl) / max(1, len(sl)))
    early = rms(int(0.1 * sr), int(0.3 * sr))
    late = rms(int(1.2 * sr), min(len(samples), int(1.8 * sr)))
    if early <= 1e-5 or (late / early) < 0.12:
        return None  # One-Shot
    win = int(0.02 * sr)
    s_min, s_max = int(0.35 * sr), int(0.75 * sr)
    e_min, e_max = int(1.1 * sr), min(len(samples) - win - 1, int(1.7 * sr))
    if e_max <= e_min:
        return None
    # Rising zero-crossing near s_min
    ls = s_min
    for i in range(s_min, s_max):
        if samples[i] <= 0.0 < samples[i + 1]:
            ls = i + 1
            break
    best_le = e_min
    best_err = 1e18
    step = max(1, (e_max - e_min) // 180)
    for i in range(e_min, e_max, step):
        # snap to rising zero-crossing
        zc = i
        for j in range(i, min(e_max, i + 256)):
            if samples[j] <= 0.0 < samples[j + 1]:
                zc = j + 1
                break
        err = sum(abs(samples[ls + k] - samples[zc + k]) for k in range(0, win, 4))
        if err < best_err:
            best_err = err
            best_le = zc
    return (ls, best_le) if best_le > ls + int(0.2 * sr) else None


def main() -> int:
    drums_man = json.loads((ROOT / "manifest_mc303_drums.json").read_text(encoding="utf-8-sig"))
    mel_man = json.loads((ROOT / "manifest_mc303_melodic.json").read_text(encoding="utf-8-sig"))
    presets_map = json.loads((ROOT / "mc303_preset_pcm_mapping.json").read_text(encoding="utf-8"))
    kits_map = json.loads((ROOT / "mc303_drum_kits_factory.json").read_text(encoding="utf-8"))

    proc_dir = ROOT / "captures" / "processed"
    drum_entries = []
    for job in drums_man["jobs"]:
        src = Path(job["outWav"])
        if not src.exists():
            continue
        sr, samps = read_wav_mono(src)
        trimmed = trim_silence(samps, sr)
        rel = f"samples/drums/{src.name}"
        write_wav_pcm16(proc_dir / rel, sr, trimmed, root_key=int(job["midiNote"]), loop=None)
        drum_entries.append({"id": job["drumWaveId"], "name": job["drumName"], "file": rel, "note": int(job["midiNote"]), "loop": False})

    mel_entries = []
    loops_found = 0
    for idx_m, job in enumerate(mel_man["jobs"]):
        src = Path(job["outWav"])
        if not src.exists():
            continue
        sr, samps = read_wav_mono(src)
        trimmed = trim_silence(samps, sr)
        rk = int(job.get("rootKey", job.get("midiNote", 60)))
        lp = find_loop(trimmed, sr)
        if lp:
            loops_found += 1
        rel = f"samples/melodic/{src.name}"
        write_wav_pcm16(proc_dir / rel, sr, trimmed, root_key=rk, loop=lp)
        w_idx = int(job.get("waveIndex", job.get("waveId", job.get("wave", idx_m))))
        mel_entries.append({
            "id": job["id"], "waveIndex": w_idx, "rootKey": rk,
            "lowNote": int(job.get("lowNote", 0)), "highNote": int(job.get("highNote", 127)),
            "file": rel, "loopStart": lp[0] if lp else 0, "loopEnd": lp[1] if lp else 0, "isLooping": bool(lp),
        })

    presets_list = presets_map.get("presets", presets_map) if isinstance(presets_map, dict) else presets_map
    kits_list = kits_map.get("kits", kits_map) if isinstance(kits_map, dict) else kits_map
    bank_manifest = {
        "schemaVersion": "1.0.0",
        "formatId": "abd_structured_rompler",
        "engineId": "mc303_synth",
        "bankName": "Roland MC-303 Factory ROM",
        "name": "Roland MC-303 Factory ROM",
        "target": "roland_mc303",
        "sampleRate": 48000,
        "wavePool": drum_entries + mel_entries,
        "tones": presets_list,
        "drumKits": kits_list,
    }
    (proc_dir / "manifest.json").write_text(json.dumps(bank_manifest, indent=2), encoding="utf-8")

    with zipfile.ZipFile(OUT_BANK, "w", compression=zipfile.ZIP_STORED) as zf:
        zf.write(proc_dir / "manifest.json", "manifest.json")
        if COVER.exists():
            zf.write(COVER, "cover.webp")
        for e in drum_entries + mel_entries:
            zf.write(proc_dir / e["file"], e["file"])

    print(f"Built {OUT_BANK.name}: {len(drum_entries)} drums, {len(mel_entries)} melodic ({loops_found} looped), size={OUT_BANK.stat().st_size // (1024*1024)} MB")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
