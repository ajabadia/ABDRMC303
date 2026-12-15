"""
Construye los catálogos completos de ABDRMC-303 cruzando:
  1) mc303_preset_pcm_mapping.json (IC7) <-> Roland MC-303grv.ins (MSB/LSB/PC + controladores)
  2) Análisis de las 22 waveforms solo-en-capas en IC7 (mc303_layered_waves_analysis.json)
  3) Roland MC-303drm.ins -> mc303_drum_kits_factory.json (12 kits deduplicados) + manifest_mc303_drums.json
"""
import json
import re
import struct
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
RES_DIR = Path(r"D:\desarrollos\ABDSynths\_RESOURCES\roland\mc303")
GRV_INS = RES_DIR / "LCSCakewalkIns" / "Roland MC-303grv.ins"
DRM_INS = RES_DIR / "LCSCakewalkIns" / "Roland MC-303drm.ins"
IC7_ROM = RES_DIR / "Roland MC-303 v1.03" / "1.03 [27C4096][37OD][Program OS][IC 7].BIN"
CONTRACT_PATH = Path(r"D:\desarrollos\ABDSynths\ABDShared\Contracts\roland_mc303.json")

MAPPING_PATH = BASE_DIR / "mc303_preset_pcm_mapping.json"
LAYERED_PATH = BASE_DIR / "mc303_layered_waves_analysis.json"
DRUMS_FACTORY_PATH = BASE_DIR / "mc303_drum_kits_factory.json"
DRUMS_MANIFEST_PATH = BASE_DIR / "manifest_mc303_drums.json"

MUTE_GROUPS_BY_NOTE = {
    42: 1, 44: 1, 46: 1,  # Hi-Hats
    71: 2, 72: 2,         # Whistle
    73: 3, 74: 3,         # Guiro
    78: 4, 79: 4,         # Cuica
    80: 5, 81: 5,         # Triangle
    86: 6, 87: 6,         # Surdo
}


def norm_name(s: str) -> str:
    return re.sub(r"[^a-z0-9]+", "", s.lower())


def parse_ins_sections(path: Path) -> dict[str, list[tuple[int, str]]]:
    sections: dict[str, list[tuple[int, str]]] = {}
    current: str | None = None
    for raw in path.read_text(encoding="latin-1").splitlines():
        line = raw.strip()
        if not line or line.startswith(";"):
            continue
        if line.startswith("[") and line.endswith("]"):
            current = line[1:-1].strip()
            sections.setdefault(current, [])
        elif current and "=" in line:
            k, v = line.split("=", 1)
            k = k.strip()
            if k.isdigit():
                sections[current].append((int(k), v.strip()))
    return sections


def cross_grv_ins(mapping: dict) -> dict:
    sections = parse_ins_sections(GRV_INS)
    ins_by_key: dict[tuple[int, int], str] = {}
    ins_count = 0
    for bank_num in range(1, 12):
        sec_name = f"Roland MC-303 Bank {bank_num}"
        msb = 63 + bank_num  # Bank 1 -> MSB 64 .. Bank 11 -> MSB 74
        for pc, name in sections.get(sec_name, []):
            ins_by_key[(msb, pc)] = name
            ins_count += 1

    controllers = [{"cc": cc, "name": name} for cc, name in sections.get("Roland MC-303 Controllers", [])]

    # Tabla oficial IC7 @ 0x22F76: 128 entradas u16 BE (PC 0..127), 0xFFFF = vacío.
    # start_idx = (v >> 8) * 100 + (v & 0xFF) sobre los 449 tonos válidos (excluyendo idx 224 cola).
    rom = IC7_ROM.read_bytes()
    tbl = struct.unpack(">128H", rom[0x22F76:0x22F76 + 256])
    valid_tones = [t for t in mapping["tones"] if t["tone_index"] != 224]
    valid_pcs = [(pc, (v >> 8) * 100 + (v & 0xFF)) for pc, v in enumerate(tbl) if v != 0xFFFF]

    tone_midi_by_idx: dict[int, dict] = {}
    matched = 0
    for pos, (pc, start) in enumerate(valid_pcs):
        end = valid_pcs[pos + 1][1] if pos + 1 < len(valid_pcs) else len(valid_tones) - 1
        if start >= end or end > len(valid_tones) - 1:
            raise ValueError(f"Rango invalido en IC7 @ 0x22F76 para PC={pc}: {start}..{end}")
        for k, idx in enumerate(range(start, end)):
            t = valid_tones[idx]
            msb = 64 + k
            raw_ins = ins_by_key.get((msb, pc), "")
            ins_name = raw_ins if (raw_ins and not raw_ins.isdigit()) else t["name"]
            info = {
                "msb": msb,
                "lsb": 0,
                "pc": pc,
                "ins_name": ins_name,
                "match_source": "ic7_0x22F76_exact",
            }
            t.update(info)
            tone_midi_by_idx[t["tone_index"]] = info
            matched += 1

    # Último tono válido (idx 448 -> tone_index 449 'GUN_SHOT'): GM PC 127
    last_t = valid_tones[-1]
    last_info = {
        "msb": 64,
        "lsb": 0,
        "pc": 127,
        "ins_name": ins_by_key.get((64, 127), "Gunshot"),
        "match_source": "gm_pc127",
    }
    last_t.update(last_info)
    tone_midi_by_idx[last_t["tone_index"]] = last_info
    matched += 1

    # Limpiar posibles campos obsoletos en registro cola 224
    for t in mapping["tones"]:
        if t["tone_index"] == 224:
            for k_del in ("msb", "lsb", "pc", "ins_name", "match_score", "match_source"):
                t.pop(k_del, None)

    for wave in mapping["waves"]:
        for lst_key in ("solo_presets", "layered_presets"):
            for entry in wave[lst_key]:
                for k_del in ("match_score",):
                    entry.pop(k_del, None)
                info = tone_midi_by_idx.get(entry["tone_index"])
                if info:
                    entry.update(info)

    mapping["controllers"] = controllers
    mapping["ins_stats"] = {
        "grv_ins_presets": ins_count,
        "ic7_valid_tones": len(valid_tones),
        "matched_tones": matched,
        "rom_table_offset": "0x22F76",
    }
    return mapping


def analyze_layered_waves(mapping: dict) -> dict:
    rom = IC7_ROM.read_bytes()
    waves_by_id = {w["id"]: w for w in mapping["waves"]}
    solo_ids = {w["id"] for w in mapping["waves"] if w["solo_presets"]}

    items = []
    isolatable_via_partner = 0
    for w in mapping["waves"]:
        if w["solo_presets"]:
            continue
        presets_detail = []
        has_solo_partner = False
        for lp in w["layered_presets"]:
            tidx = lp["tone_index"]
            base = 0x40000 if tidx < 225 else 0x50000
            off = base + (tidx % 225) * 0xD8
            rec = rom[off:off + 0xD8]
            w1, w2 = rec[0x23], rec[0x7F]
            partner_id = w2 if lp["partial"] == 1 else w1
            partner_name = waves_by_id[partner_id]["name"] if partner_id < 141 else f"unk_{partner_id}"
            partner_solo = partner_id in solo_ids
            if partner_solo:
                has_solo_partner = True
            presets_detail.append({
                **lp,
                "partner_wave_id": partner_id,
                "partner_wave_name": partner_name,
                "partner_is_solo": partner_solo,
                "p1_header_hex": rec[0x20:0x2C].hex(" "),
                "p2_header_hex": rec[0x7C:0x88].hex(" "),
            })
        if has_solo_partner:
            isolatable_via_partner += 1
        items.append({
            "id": w["id"],
            "name": w["name"],
            "splits": w["splits"],
            "has_solo_partner": has_solo_partner,
            "layered_presets": presets_detail,
        })

    return {
        "total_layered_only": len(items),
        "isolatable_via_solo_partner": isolatable_via_partner,
        "waves": items,
    }


def build_drum_catalogs(device: str = "MX-1", midi_out: str = "MX-1", in_ch: int = 1) -> tuple[dict, dict]:
    sections = parse_ins_sections(DRM_INS)
    kit_banks = sections.get("MC-303 Drum Banks", [])

    unique_by_norm: dict[str, dict] = {}
    unique_waves: list[dict] = []
    kits: list[dict] = []
    total_slots = 0

    for pc, kit_name in kit_banks:
        sec_key = f"MC-303 {kit_name}"
        notes_raw = sections.get(sec_key, [])
        slots = []
        for note, inst_name in notes_raw:
            total_slots += 1
            nkey = norm_name(inst_name)
            if nkey not in unique_by_norm:
                wid = f"D{len(unique_waves) + 1:03d}"
                entry = {
                    "drumWaveId": wid,
                    "name": inst_name,
                    "sourceKitPc": pc,
                    "sourceKitName": kit_name,
                    "sourceNote": note,
                }
                unique_by_norm[nkey] = entry
                unique_waves.append(entry)
            else:
                wid = unique_by_norm[nkey]["drumWaveId"]

            slots.append({
                "note": note,
                "name": inst_name,
                "drumWaveId": wid,
                "muteGroup": MUTE_GROUPS_BY_NOTE.get(note, 0),
                "factoryDefaults": {
                    "pitchCoarse": 64,
                    "level": 127,
                    "pan": 64,
                    "reverbSend": 0,
                    "chorusSend": 0,
                },
            })

        kits.append({
            "msb": 0, "lsb": 0, "pc": pc, "name": kit_name,
            "noteCount": len(slots), "slots": slots,
        })

    factory = {
        "schemaVersion": "1.0.0",
        "source": str(DRM_INS),
        "totalKits": len(kits),
        "totalNoteSlots": total_slots,
        "uniqueDrumWaves": len(unique_waves),
        "uniqueWaves": unique_waves,
        "kits": kits,
    }

    jobs = []
    for uw in unique_waves:
        safe = "".join(c if c.isalnum() or c in "-_" else "_" for c in uw["name"]).strip("_")
        jobs.append({
            "id": f"{uw['drumWaveId'].lower()}_n{uw['sourceNote']:03d}",
            "action": "record",
            "contract": str(CONTRACT_PATH),
            "device": device,
            "midiOut": midi_out,
            "inCh": in_ch,
            "midiChannel": 10,
            "bankMsb": 0,
            "bankLsb": 0,
            "programChange": uw["sourceKitPc"],
            "kitName": uw["sourceKitName"],
            "midiNote": uw["sourceNote"],
            "drumWaveId": uw["drumWaveId"],
            "drumName": uw["name"],
            "nrpnNeutral": {"pitch": 64, "level": 127, "pan": 64, "reverb": 0, "chorus": 0},
            "durSec": 2.0,
            "outWav": str(BASE_DIR / "captures" / "drums" / f"{uw['drumWaveId']}_{safe}.wav"),
        })

    drum_manifest = {
        "schemaVersion": 1,
        "target": "roland_mc303",
        "mode": "drum_kit_deduplicated",
        "contract": str(CONTRACT_PATH),
        "totalJobs": len(jobs),
        "jobs": jobs,
    }
    return factory, drum_manifest


def main() -> None:
    mapping = json.loads(MAPPING_PATH.read_text(encoding="utf-8"))
    mapping = cross_grv_ins(mapping)
    MAPPING_PATH.write_text(json.dumps(mapping, indent=2), encoding="utf-8")

    layered = analyze_layered_waves(mapping)
    LAYERED_PATH.write_text(json.dumps(layered, indent=2), encoding="utf-8")

    factory, drum_manifest = build_drum_catalogs()
    DRUMS_FACTORY_PATH.write_text(json.dumps(factory, indent=2), encoding="utf-8")
    DRUMS_MANIFEST_PATH.write_text(json.dumps(drum_manifest, indent=2), encoding="utf-8")

    st = mapping["ins_stats"]
    print(f"GRV INS: {st['grv_ins_presets']} presets | IC7 valid tones: {st['ic7_valid_tones']} | Matched: {st['matched_tones']}")
    print(f"Layered-only waves: {layered['total_layered_only']} | Isolatable via solo partner: {layered['isolatable_via_solo_partner']}")
    print(f"Drum Kits: {factory['totalKits']} | Total slots: {factory['totalNoteSlots']} | Unique waves to record: {factory['uniqueDrumWaves']}")


if __name__ == "__main__":
    main()
