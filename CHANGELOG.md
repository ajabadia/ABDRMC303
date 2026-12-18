# Changelog — ABDRMC-303

Todos los cambios notables de `ABDRMC303` se documentan en este archivo siguiendo [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) y [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]
- Pendiente de ejecución: `Track H` (`T0.1..T0.2` captura física con Roland MX-1 + empaquetado `roland_mc303.abdbank`) y `T8` (validación Hardware-vs-Plugin en `ABDAudioLab`).

### Added
- **Contratos `CDD v2.0` y Codegen (`T1`):** 86 parámetros en `roland_mc303_parameter_spec.json` (`SymBipolar`, `performanceDeck`), `ParameterRegistry.gen.h` (`ABDRMC303::Registry`) y `WebUI/src/contracts/registry.gen.js`.
- **Motor DSP C++20 `ABDShared::Mc303Synth` (`T2`):** 2 parciales × 12 *splits*, 28 voces (`VoiceAllocator<28>`), `RolandTc6116Tvf`, envolventes de 5 etapas, `DspRolandJvReverb`/`Chorus`/`DspRolandGsDelay`, NRPN sample-accurate, SysEx Roland GS/MC-303 DT1 y 8 presets VA de fallback.
- **Panel WebUI `UnitKit v2` (`T3`):** `Mc303EnginePanel`, `Mc303DrumMapView` (matriz + `MIDI Auto` + `Audition`), `Mc303DrumKitOverview`, temas `mc303`/`mc303-light` y consola LCD con D-pad 2×3.
- **Integración Dual-Host en `ABDMCX0X` (`T4`):** alta como `kMc303TypeIndex = 20`.
- **Binarios Nativos y WASM (`T5`..`T7`):** `ABDRMC303.clap`, `ABDRMC303.vst3`, `ABDRMC303.dll`, `ABDRMC303.exe` (icono `abdrmc303.rc`, `0 % JUCE`, `pluginval` Nivel 10 `SUCCESS`), `abdrmc303_dsp.wasm`, shell `100vh` (`vite` puerto `5350`), `build.bat`/`start.bat`, descubrimiento hardware MIDI (`WebMidiDiscovery`), `Performance Deck` con XY Pad y `Diagnostic Probe`.
- **Control Hardware y DAW completo:** codificación saliente CC/NRPN/SysEx DT1 dirigida por contrato (`mc303HardwareMidiOut.js`), recepción DT1 en tiempo real (`processSysEx`), escalado DAW completo para `drum.pad*` y `fx.*`, y batería de tests (`ABDShared_Mc303Engine_Tests`, `Mc303PluginAdapterTests`, `tests/midiMapping.test.js`).

### Fixed
- Silenciado estricto de colas Reverb/Chorus/Delay cuando los envíos están a `0`, mapeo unipolar de `fx.delayFeedback` en `DspRolandGsDelay`, escalado de envíos en modo Drum y deserialización completa de parámetros en WASM.
- Conexión DSP de `tva.panKeyfollow`, `lfo.bpmSync` (calculado por bloque), `p2.pitchAttack`/`p2.pitchDecay` y `drum.<n>.wave` en fallback VA.
- Ajustes de layout y estética compartida (`ABDShared/Assets/styles`): ancho completo, `P1+P2` como tercera pestaña en parciales, `Partial On` en avanzados, `VIBRATO LFO & VOICE` en fila superior, `CUTOFF`/`RESO` estándar, relieve de tarjetas/knobs y estilos de cajón lateral.

## [0.1.0] - 2026-12-14
### Added
- Especificación técnica maestra en `DEFINICION_SINTETIZADOR_MC303.md` (`mc303_synth`, `0 % JUCE`, `UnitKit v2`, Drum Maps en 2 fases, `UnifiedBankModal` Zero-Iframe, control hardware unidireccional + volcados `Send DT1`/`Fetch RQ1`, botón `Sound Module Mode`, tabla anti-regresión de 20 puntos).
- Requisitos y manifiestos de captura hardware en `REQUISITOS_MUESTREO_MC303.md`.
- Script `build_mc303_catalogs.py` y `generate_mc303_manifest.py` con extracción determinista desde `IC7 @ 0x22F76` × `Roland MC-303grv.ins` (**449/449** tonos válidos con `MSB/LSB/PC`).
- Catálogos generados: `mc303_preset_pcm_mapping.json`, `mc303_layered_waves_analysis.json` (22 ondas en capas, 18 aislables), `mc303_drum_kits_factory.json` (12 kits, 298 ondas únicas), `manifest_mc303_drums.json` y `manifest_mc303_melodic.json` (561 capturas).
- Portada oficial `ABDShared/Assets/models/roland-mc303.webp` (`512×288 px`, `14.7 KB`) y completado el contrato `ABDShared/Contracts/roland_mc303.json`.
- Documentación raíz de gobernanza Día 1 (`README.md`, `ROADMAP.md`, `CHANGELOG.md`, `HANDOFF.md`).
