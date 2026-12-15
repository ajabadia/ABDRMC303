# ABDRMC-303 (`mc303_synth` / `ABDRMC303`)

> Emulación *clean-room* del generador de tonos Roland MC-303 en **Sound Module Mode**, con despliegue Dual-Host Zero-Fork en `ABDMCX0X` y plugin/standalone/WASM monotimbral sobre `ABDShared::PluginWrapper` (`0 % JUCE`).

- **Versión:** `0.1.0`
- **Engine ID:** `mc303_synth` (`ABDShared::Mc303Synth`)
- **Banco dedicado:** `roland_mc303.abdbank` (separado del `structured_rompler` general)

## Documentación de Referencia
- [DEFINICION_SINTETIZADOR_MC303.md](DEFINICION_SINTETIZADOR_MC303.md) — Especificación técnica maestra (DSP, UI en 2 fases, Drum Maps, contratos `CDD v2.0`, control hardware y anti-regresión).
- [REQUISITOS_MUESTREO_MC303.md](REQUISITOS_MUESTREO_MC303.md) — Protocolo de captura hardware con Roland MX-1 y `ABDAudioLab`.
- [ROADMAP.md](ROADMAP.md) — Planificación por tracks (`Track S` Software y `Track H` Hardware) y tareas `T0.1`..`T8` con `DoD`.
- [CHANGELOG.md](CHANGELOG.md) — Historial de versiones (`Keep a Changelog` + `SemVer`).
- [HANDOFF.md](HANDOFF.md) — Estado actual y guía de arranque para el siguiente agente o desarrollador.

## Estado Actual de Plataformas (`v0.1.0` — Fase Previa)
| Formato / Host | Estado | Stack |
|---|---|---|
| `ABDMCX0X` (`kMc303TypeIndex = 20`) | 📋 Planificado (`T4`) | `ABDShared::Mc303Synth` + `UnitKit v2` (`skin: 'ms2000'`) |
| `CLAP` / `VST3` / `VST2` / `Standalone` | 📋 Planificado (`T5..T7`) | `ABDShared::PluginWrapper` (`CLAP` + `clap-wrapper` + `CHOC` + `miniaudio` + `libremidi`, `0 % JUCE`) |
| `AUv2` (macOS Universal) | 📋 Planificado (`T5`) | `clap-wrapper` (`x86_64;arm64`) |
| `WASM` (AudioWorklet) | 📋 Planificado (`T5..T6`) | `WasmWrapper.cmake` (`abd_add_wasm_plugin`) + `BaseWasmAudioBridge` |

## Build Objetivo (a partir de `T5`)
```powershell
# Nativo (CLAP, VST3, VST2, Standalone — 0 % JUCE)
cmake -S dry -B build-dry -DABD_AUTO_BUILD_WEBUI=ON
cmake --build build-dry --config Release --target ABDRMC303_CLAP ABDRMC303_VST3 ABDRMC303_VST2 ABDRMC303_Standalone

# WebAssembly AudioWorklet
wasm\build_wasm.bat
```
