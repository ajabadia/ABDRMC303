"""Batch hardware capture runner for ABDRMC-303 using WinMM MIDI + ABDAudioLab_Cli."""
from __future__ import annotations

import argparse
import ctypes
import json
import subprocess
import sys
import time
from pathlib import Path

AUDIOLAB_CLI = Path(r"D:\desarrollos\ABDSynths\ABDAudioLab\build-dry\Release\ABDAudioLab_Cli.exe")

winmm = ctypes.WinDLL("winmm")


class MIDIOUTCAPS(ctypes.Structure):
    _fields_ = [
        ("wMid", ctypes.c_ushort),
        ("wPid", ctypes.c_ushort),
        ("vDriverVersion", ctypes.c_uint),
        ("szPname", ctypes.c_wchar * 32),
        ("wTechnology", ctypes.c_ushort),
        ("wVoices", ctypes.c_ushort),
        ("wNotes", ctypes.c_ushort),
        ("wChannelMask", ctypes.c_ushort),
        ("dwSupport", ctypes.c_uint),
    ]


def open_midi_out(port_filter: str) -> ctypes.c_void_p:
    n = winmm.midiOutGetNumDevs()
    caps = MIDIOUTCAPS()
    for i in range(n):
        if winmm.midiOutGetDevCapsW(i, ctypes.byref(caps), ctypes.sizeof(caps)) == 0:
            if port_filter.lower() in caps.szPname.lower():
                handle = ctypes.c_void_p()
                rc = winmm.midiOutOpen(ctypes.byref(handle), i, 0, 0, 0)
                if rc != 0:
                    raise RuntimeError(f"midiOutOpen failed: {rc}")
                return handle
    raise RuntimeError(f"MIDI output port not found: {port_filter}")


def send_short(h: ctypes.c_void_p, b0: int, b1: int = 0, b2: int = 0) -> None:
    msg = (b0 & 0xFF) | ((b1 & 0x7F) << 8) | ((b2 & 0x7F) << 16)
    winmm.midiOutShortMsg(h, msg)


def send_cc(h: ctypes.c_void_p, ch: int, cc: int, val: int) -> None:
    send_short(h, 0xB0 | ((ch - 1) & 0x0F), cc, val)


def send_pc(h: ctypes.c_void_p, ch: int, msb: int, lsb: int, pc: int) -> None:
    send_cc(h, ch, 0, msb)
    send_cc(h, ch, 32, lsb)
    send_short(h, 0xC0 | ((ch - 1) & 0x0F), pc, 0)


def send_nrpn(h: ctypes.c_void_p, ch: int, msb: int, lsb: int, val: int) -> None:
    send_cc(h, ch, 99, msb)
    send_cc(h, ch, 98, lsb)
    send_cc(h, ch, 6, val)


def neutralize_channel(h: ctypes.c_void_p, job: dict) -> None:
    ch = int(job.get("midiChannel", 1))
    send_cc(h, ch, 120, 0)  # All Sound Off
    time.sleep(0.02)
    send_pc(h, ch, int(job.get("bankMsb", 0)), int(job.get("bankLsb", 0)), int(job.get("programChange", 0)))
    time.sleep(0.04)
    # Neutralize FX, Filter, Env, LFO
    for cc, val in ((91, 0), (93, 0), (94, 0), (74, 127), (71, 0), (73, 0), (1, 0)):
        send_cc(h, ch, cc, val)
    send_nrpn(h, ch, 1, 9, 0)  # Vibrato / LFO Depth = 0
    if ch == 10:
        note = int(job["midiNote"])
        nrpn = job.get("nrpnNeutral", {})
        send_nrpn(h, ch, 24, note, int(nrpn.get("pitch", 64)))
        send_nrpn(h, ch, 26, note, int(nrpn.get("level", 127)))
        send_nrpn(h, ch, 28, note, int(nrpn.get("pan", 64)))
        send_nrpn(h, ch, 29, note, int(nrpn.get("reverb", 0)))
        send_nrpn(h, ch, 30, note, int(nrpn.get("chorus", 0)))
        send_nrpn(h, ch, 1, 99, 64)
        send_nrpn(h, ch, 1, 100, 64)
    time.sleep(0.02)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--manifest", required=True)
    ap.add_argument("--limit", type=int, default=0)
    ap.add_argument("--resume", action="store_true", default=True)
    args = ap.parse_args()

    data = json.loads(Path(args.manifest).read_text(encoding="utf-8-sig"))
    jobs = data.get("jobs", [])
    if args.limit > 0:
        jobs = jobs[: args.limit]

    total = len(jobs)
    ok = 0
    for idx, job in enumerate(jobs, 1):
        out_wav = Path(job["outWav"])
        out_wav.parent.mkdir(parents=True, exist_ok=True)
        if args.resume and out_wav.exists() and out_wav.stat().st_size > 1024:
            ok += 1
            continue

        h = open_midi_out(job.get("midiOut", "MX-1"))
        try:
            neutralize_channel(h, job)
        finally:
            winmm.midiOutClose(h)

        cmd = [
            str(AUDIOLAB_CLI),
            "record",
            "--device", job.get("device", "1-2 (MX-1)"),
            "--in-ch", str(job.get("inCh", 1)),
            "--midi-out", job.get("midiOut", "MX-1"),
            "--midi-ch", str(job.get("midiChannel", 1)),
            "--midi-note", str(job["midiNote"]),
            "--dur-sec", str(job.get("durSec", 2.0)),
            "--out", str(out_wav),
            "--skip-preflight",
        ]
        res = subprocess.run(cmd, capture_output=True, text=True)
        if res.returncode == 0 and out_wav.exists():
            ok += 1
            print(f"[{idx}/{total}] OK {out_wav.name}", flush=True)
        else:
            print(f"[{idx}/{total}] ERR {out_wav.name}: {res.stderr.strip()}", file=sys.stderr, flush=True)
    print(f"Done: {ok}/{total} captured.")
    return 0 if ok == total else 1


if __name__ == "__main__":
    raise SystemExit(main())
