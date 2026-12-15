"""
Generador de manifest.json para ABDAudioLab a partir de mc303_preset_pcm_mapping.json.
Prioriza las 119 waveforms expuestas en solitario (1 sola capa activa) y genera
una entrada de captura por cada zona de multisample (split) de la ROM.
"""
import json
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
MAPPING_PATH = BASE_DIR / "mc303_preset_pcm_mapping.json"
CONTRACT_PATH = Path(r"D:\desarrollos\ABDSynths\ABDShared\Contracts\roland_mc303.json")
OUT_DIR = BASE_DIR / "captures" / "melodic"
MANIFEST_PATH = BASE_DIR / "manifest_mc303_melodic.json"


def build_manifest(
    device: str = "MX-1",
    midi_out: str = "MX-1",
    in_ch: int = 1,
    dur_sec: float = 3.5,
) -> dict:
    data = json.loads(MAPPING_PATH.read_text(encoding="utf-8"))
    jobs = []

    for wave in data["waves"]:
        if not wave["solo_presets"]:
            continue

        with_midi = [p for p in wave["solo_presets"] if "msb" in p]
        preset = with_midi[0] if with_midi else wave["solo_presets"][0]
        splits = wave["splits"] or [60]
        safe_name = "".join(c if c.isalnum() or c in "-_" else "_" for c in wave["name"]).strip("_")

        for note in splits:
            # Usar la nota del split (acotada a rango MIDI seguro 24..108)
            target_note = max(24, min(108, int(note)))
            out_wav = OUT_DIR / f"W{wave['id']:03d}_{safe_name}_N{target_note:03d}.wav"
            jobs.append({
                "id": f"w{wave['id']:03d}_n{target_note:03d}",
                "action": "record",
                "contract": str(CONTRACT_PATH),
                "device": device,
                "midiOut": midi_out,
                "inCh": in_ch,
                "midiChannel": 1,
                "bankMsb": preset.get("msb"),
                "bankLsb": preset.get("lsb"),
                "programChange": preset.get("pc"),
                "insName": preset.get("ins_name"),
                "toneIndex": preset["tone_index"],
                "toneName": preset["name"],
                "waveId": wave["id"],
                "waveName": wave["name"],
                "midiNote": target_note,
                "neutralizeCc": {"cc74": 127, "cc71": 0, "cc73": 0, "cc91": 0, "cc93": 0},
                "durSec": dur_sec,
                "outWav": str(out_wav),
            })

    return {
        "schemaVersion": 1,
        "target": "roland_mc303",
        "contract": str(CONTRACT_PATH),
        "totalJobs": len(jobs),
        "jobs": jobs,
    }


if __name__ == "__main__":
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    manifest = build_manifest()
    MANIFEST_PATH.write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(f"Manifest generado: {MANIFEST_PATH} ({manifest['totalJobs']} capturas)")
